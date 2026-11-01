package main

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
	"gitlab.com/gomidi/midi/v2/drivers"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"midiscout/devices"
)

func TestAppExportEmptyCaptureDoesNotRequireNativeDialog(t *testing.T) {
	app := NewApp()
	app.scout = devices.NewScout(nil)
	for name, export := range map[string]func() (string, error){
		"JSON": app.ExportMessagesJSON,
		"CSV":  app.ExportMessagesCSV,
	} {
		t.Run(name, func(t *testing.T) {
			// No Wails context: an accidental native dialog call cannot silently pass.
			path, err := export()
			if err == nil || err.Error() != "no messages to export" || path != "" {
				t.Fatalf("expected empty-capture error and no path, got %q, %v", path, err)
			}
		})
	}
}

// This driver enumerates synthetic output names only. No native driver or MIDI send is used.
type appTopologyDriver struct {
	names []string
	err   error
}

func (d *appTopologyDriver) Ins() ([]drivers.In, error) { return nil, nil }
func (d *appTopologyDriver) Outs() ([]drivers.Out, error) {
	var ports []drivers.Out
	for _, name := range d.names {
		ports = append(ports, &appTopologyOutput{name: name})
	}
	return ports, d.err
}
func (d *appTopologyDriver) OpenVirtualIn(string) (drivers.In, error) {
	return nil, errors.New("not used")
}
func (d *appTopologyDriver) OpenVirtualOut(string) (drivers.Out, error) {
	return nil, errors.New("not used")
}

type appTopologyOutput struct{ name string }

func (p *appTopologyOutput) String() string          { return p.name }
func (p *appTopologyOutput) Number() int             { return 0 }
func (p *appTopologyOutput) IsOpen() bool            { return false }
func (p *appTopologyOutput) Open() error             { return errors.New("must not open enumeration-only output") }
func (p *appTopologyOutput) Close() error            { return errors.New("must not close unowned output") }
func (p *appTopologyOutput) Underlying() interface{} { return nil }
func (p *appTopologyOutput) Send([]byte) error       { return errors.New("must not send MIDI") }

type appTopologyEmitter struct{}

func (appTopologyEmitter) Emit(string, ...any) {}
func (appTopologyEmitter) LogInfo(string)      {}
func (appTopologyEmitter) LogError(string)     {}

func TestAppGetDevicesHydratesFromScoutSnapshot(t *testing.T) {
	app := NewApp()
	app.scout = devices.NewScout(appTopologyEmitter{})
	drv := &appTopologyDriver{names: []string{"B", "A"}}
	app.scout.Driver = drv
	if err := app.scout.Start(); err != nil {
		t.Fatal(err)
	}
	defer app.scout.Stop()
	snapshot := app.GetDevices()
	if len(snapshot) != 2 || snapshot[0].Name != "A" || snapshot[1].Name != "B" {
		t.Fatalf("initial topology is not available to a late frontend: %+v", snapshot)
	}
	snapshot[0].Name = "mutated by caller"
	if app.GetDevices()[0].Name != "A" {
		t.Fatal("snapshot shared mutable state")
	}
	app.scout.Stop()
	drv.err = errors.New("enumeration unavailable")
	if err := app.scout.Start(); err == nil {
		t.Fatal("expected enumeration failure")
	}
	if len(app.GetDevices()) != 2 {
		t.Fatal("failed read masqueraded as empty snapshot")
	}
	drv.err = nil
	drv.names = nil
	if err := app.scout.Start(); err != nil {
		t.Fatal(err)
	}
	if snapshot = app.GetDevices(); snapshot == nil || len(snapshot) != 0 {
		t.Fatalf("successful empty topology = %+v", snapshot)
	}
}

func TestAppGetDevicesBeforeStartupIsEmpty(t *testing.T) {
	if snapshot := NewApp().GetDevices(); snapshot == nil || len(snapshot) != 0 {
		t.Fatalf("pre-startup snapshot = %+v", snapshot)
	}
}

// This fixture supplies bytes to the real Scout input callback, decoder, store,
// Wails adapter and App recorder. It never opens a native MIDI port.
type appRecordingInput struct {
	number      int
	open        bool
	callback    func([]byte, int32)
	name        string
	openError   error
	listenError error
}

func (p *appRecordingInput) String() string {
	if p.name != "" {
		return p.name
	}
	return "Keyboard"
}
func (p *appRecordingInput) Number() int  { return p.number }
func (p *appRecordingInput) IsOpen() bool { return p.open }
func (p *appRecordingInput) Open() error {
	if p.openError != nil {
		return p.openError
	}
	p.open = true
	return nil
}
func (p *appRecordingInput) Close() error            { p.open = false; return nil }
func (p *appRecordingInput) Underlying() interface{} { return nil }
func (p *appRecordingInput) Listen(cb func([]byte, int32), _ drivers.ListenConfig) (func(), error) {
	if p.listenError != nil {
		return nil, p.listenError
	}
	p.callback = cb
	return func() {}, nil
}

type appRecordingDriver struct {
	listenFailedInput *appRecordingInput
	spyOutput         *appRecordingOutput
	appTopologyDriver
	input        *appRecordingInput
	failedInput  *appRecordingInput
	mu           sync.Mutex
	inputError   error
	virtualInput *appRecordingInput
}

func (d *appRecordingDriver) Ins() ([]drivers.In, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	var inputs []drivers.In
	if d.input != nil {
		inputs = append(inputs, d.input)
	}
	if d.failedInput != nil {
		inputs = append(inputs, d.failedInput)
	}
	if d.listenFailedInput != nil {
		inputs = append(inputs, d.listenFailedInput)
	}
	return inputs, d.inputError
}
func (d *appRecordingDriver) OpenVirtualIn(string) (drivers.In, error) {
	d.virtualInput = &appRecordingInput{}
	return d.virtualInput, nil
}

type appRecordingEmitter struct{ *WailsEventEmitter }

func (appRecordingEmitter) LogInfo(string)  {}
func (appRecordingEmitter) LogError(string) {}

func newRecordingApp(t *testing.T, emit ...func(context.Context, string, ...any)) (*App, *appRecordingInput) {
	t.Helper()
	app := NewApp()
	app.emitter = &WailsEventEmitter{emitEvent: func(context.Context, string, ...any) {}}
	if len(emit) > 0 {
		app.emitter.emitEvent = emit[0]
	}
	app.scout = devices.NewScout(appRecordingEmitter{app.emitter})
	input := &appRecordingInput{}
	app.scout.Driver = &appRecordingDriver{appTopologyDriver: appTopologyDriver{names: []string{"output-only"}}, input: input, failedInput: &appRecordingInput{name: "open-failed", openError: errors.New("open failed")}, listenFailedInput: &appRecordingInput{name: "listen-failed", listenError: errors.New("listen failed")}}
	if _, err := app.RetryCaptureStartup(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { app.shutdown(context.Background()) })
	return app, input
}

func TestAppRecordingResumesActualInputAndRestoresCapture(t *testing.T) {
	for _, capturing := range []bool{false, true} {
		t.Run(fmt.Sprint(capturing), func(t *testing.T) {
			app, input := newRecordingApp(t)
			if !capturing {
				app.scout.StopListen()
			}
			if err := app.StartRecordingProfile("Keyboard"); err != nil {
				t.Fatal(err)
			}
			input.callback([]byte{0xB0, 1, 10}, 0)
			input.callback([]byte{0xB0, 1, 120}, 1)
			controls := app.StopRecordingProfile()
			if len(controls) != 1 || controls[0].Number != 1 || controls[0].MinValue != 10 || controls[0].MaxValue != 120 {
				t.Fatalf("actual input was not recorded: %+v", controls)
			}
			if len(app.scout.DataStore.GetAllMessages()) != 2 {
				t.Fatal("handler did not store both messages")
			}
			if app.scout.IsListening() != capturing || app.IsRecording() {
				t.Fatal("prior capture state not restored")
			}
		})
	}
}

func TestAppRecordingOwnsCaptureUntilDoneOrCancel(t *testing.T) {
	app, input := newRecordingApp(t)
	if _, err := app.SetCapture(false); err != nil {
		t.Fatal(err)
	}
	if err := app.StartRecordingProfile("Keyboard"); err != nil {
		t.Fatal(err)
	}
	if _, err := app.SetCapture(false); err == nil {
		t.Fatal("pause must explain that recording must end first")
	}
	input.callback([]byte{0x90, 60, 90}, 0)
	if len(app.GetRecordingControls()) != 1 {
		t.Fatal("pause starved the recorder")
	}
	if err := app.StartRecordingProfile("Keyboard"); err == nil {
		t.Fatal("duplicate start must fail")
	}
	app.StopRecordingProfile() // Cancel uses the same termination boundary as Done.
	if state := app.GetCaptureState(); state.Capturing || state.Recording {
		t.Fatalf("cancel state: %+v", state)
	}
	app.SetCapture(true)
	app.StopRecordingProfile()
	if !app.GetCaptureState().Capturing {
		t.Fatal("duplicate stop restored prior state twice")
	}
}

func TestAppRecordingShutdownDoesNotRestoreAndRejectsNewSessions(t *testing.T) {
	app, _ := newRecordingApp(t)
	if err := app.StartRecordingProfile("Keyboard"); err != nil {
		t.Fatal(err)
	}
	app.shutdown(context.Background())
	app.StopRecordingProfile()
	if state := app.GetCaptureState(); state.Capturing || state.Recording {
		t.Fatalf("shutdown retained or restored recording: %+v", state)
	}
	if err := app.StartRecordingProfile("Keyboard"); err == nil {
		t.Fatal("recording after shutdown succeeded")
	}
	if _, err := app.SetCapture(true); err == nil {
		t.Fatal("capture after shutdown succeeded")
	}
}

func TestAppRecordingStartFailureDoesNotChangeCapture(t *testing.T) {
	app, _ := newRecordingApp(t)
	app.SetCapture(false)
	if err := app.StartRecordingProfile(""); err == nil {
		t.Fatal("empty recording source succeeded")
	}
	if state := app.GetCaptureState(); state.Capturing || state.Recording {
		t.Fatalf("failed start changed capture: %+v", state)
	}
	if err := NewApp().StartRecordingProfile("Keyboard"); err == nil {
		t.Fatal("uninitialized recording succeeded")
	}
}

func TestAppCaptureUnavailableUntilSuccessfulStartupAndRetry(t *testing.T) {
	app := NewApp()
	app.emitter = &WailsEventEmitter{emitEvent: func(context.Context, string, ...any) {}}
	app.scout = devices.NewScout(appRecordingEmitter{app.emitter})
	drv := &appTopologyDriver{err: errors.New("enumeration unavailable")}
	app.scout.Driver = drv
	t.Cleanup(func() { app.shutdown(context.Background()) })
	if state := app.GetCaptureState(); state.Capturing || state.Available {
		t.Fatalf("published Scout falsely acknowledged capture: %+v", state)
	}
	if _, err := app.SetCapture(true); err == nil {
		t.Fatal("early binding acknowledged capture")
	}
	if err := app.StartRecordingProfile("Keyboard"); err == nil {
		t.Fatal("early binding acknowledged recording")
	}
	if _, err := app.RetryCaptureStartup(); err == nil {
		t.Fatal("startup failure was not reported")
	}
	if state := app.GetCaptureState(); state.Capturing || state.Available || state.Error == "" {
		t.Fatalf("failed startup state: %+v", state)
	}
	if err := app.StartRecordingProfile("Keyboard"); err == nil {
		t.Fatal("failed startup allowed recording")
	}
	drv.err = nil
	state, err := app.RetryCaptureStartup()
	if err != nil || !state.Available || !state.Capturing || state.Error != "" {
		t.Fatalf("retry did not recover: %+v, %v", state, err)
	}
}

func TestAppRecordingRejectsSourcesWithoutOwnedListenerBeforeResume(t *testing.T) {
	for _, name := range []string{"missing", "output-only", "open-failed", "listen-failed"} {
		t.Run(name, func(t *testing.T) {
			app, _ := newRecordingApp(t)
			app.SetCapture(false)
			if err := app.StartRecordingProfile(name); err == nil {
				t.Fatal("source without active listener reported recording")
			}
			if app.GetCaptureState().Capturing || app.IsRecording() {
				t.Fatal("failed source changed capture ownership")
			}
		})
	}
}

func TestAppRecordingSourceLossRestoresAndPreservesControls(t *testing.T) {
	app, input := newRecordingApp(t)
	app.SetCapture(false)
	if err := app.StartRecordingProfile("Keyboard"); err != nil {
		t.Fatal(err)
	}
	input.callback([]byte{0xB0, 1, 64}, 0)
	source := app.scout.GetInputSource("Keyboard")
	// Native lifecycle notification boundary; real reconciliation is covered below.
	app.emitter.InputSourceLost(source)
	if state := app.GetCaptureState(); state.Capturing || state.Recording || state.RecordingError == "" {
		t.Fatalf("source loss was not terminal: %+v", state)
	}
	if controls := app.GetRecordingControls(); len(controls) != 1 || controls[0].Number != 1 {
		t.Fatalf("source loss discarded controls: %+v", controls)
	}
	app.SetCapture(true)
	app.emitter.InputSourceLost(source)
	app.StopRecordingProfile()
	if !app.GetCaptureState().Capturing {
		t.Fatal("duplicate loss/stop restored twice")
	}
}

func TestAppRecordingConfirmedDisconnectButNotEnumerationErrorEndsSession(t *testing.T) {
	app, input := newRecordingApp(t)
	app.SetCapture(false)
	if err := app.StartRecordingProfile("Keyboard"); err != nil {
		t.Fatal(err)
	}
	input.callback([]byte{0xB0, 1, 64}, 0)
	drv := app.scout.Driver.(*appRecordingDriver)
	drv.mu.Lock()
	drv.inputError = errors.New("transient enumeration error")
	drv.input = nil
	drv.mu.Unlock()
	// Polling is synthetic; no native driver. Allow a complete 500ms poll.
	time.Sleep(650 * time.Millisecond)
	if !app.IsRecording() {
		t.Fatal("unknown topology ended a valid listener")
	}
	drv.mu.Lock()
	drv.inputError = nil
	drv.mu.Unlock()
	deadline := time.Now().Add(2 * time.Second)
	for app.IsRecording() && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	state := app.GetCaptureState()
	if state.Recording || state.Capturing || len(state.RecordedControls) != 1 {
		t.Fatalf("confirmed disconnect lost recording: %+v", state)
	}
}

func TestAppRecordingOwnedVirtualCanonicalIDAndDisable(t *testing.T) {
	app, _ := newRecordingApp(t)
	if err := app.scout.EnableVirtualDestination(); err != nil {
		t.Fatal(err)
	}
	app.SetCapture(false)
	if err := app.StartRecordingProfile("MIDIScout"); err == nil {
		t.Fatal("native port name is not canonical captured DeviceID")
	}
	if err := app.StartRecordingProfile("MIDIScout (Virtual)"); err != nil {
		t.Fatal(err)
	}
	drv := app.scout.Driver.(*appRecordingDriver)
	drv.virtualInput.callback([]byte{0xB0, 1, 64}, 0)
	app.scout.DisableVirtualDestination()
	state := app.GetCaptureState()
	if state.Recording || state.Capturing || len(state.RecordedControls) != 1 {
		t.Fatalf("virtual disable did not preserve/restored recording: %+v", state)
	}
}

func TestAppRecordingConcurrentTerminalPathsNeverRestoreDuringShutdown(t *testing.T) {
	for i := 0; i < 25; i++ {
		app, input := newRecordingApp(t)
		if err := app.StartRecordingProfile("Keyboard"); err != nil {
			t.Fatal(err)
		}
		source := app.scout.GetInputSource("Keyboard")
		var wg sync.WaitGroup
		for _, operation := range []func(){
			func() { input.callback([]byte{0x90, 60, 90}, 0) },
			func() { app.StopRecordingProfile() },
			func() { app.emitter.InputSourceLost(source) },
			func() { app.shutdown(context.Background()) },
		} {
			wg.Add(1)
			go func(f func()) { defer wg.Done(); f() }(operation)
		}
		wg.Wait()
		if state := app.GetCaptureState(); state.Capturing || state.Recording || state.Available {
			t.Fatalf("terminal race resurrected capture: %+v", state)
		}
	}
}

type appRecordingOutput struct {
	appTopologyOutput
	open bool
}

func (p *appRecordingOutput) IsOpen() bool      { return p.open }
func (p *appRecordingOutput) Open() error       { p.open = true; return nil }
func (p *appRecordingOutput) Close() error      { p.open = false; return nil }
func (p *appRecordingOutput) Send([]byte) error { return nil } // Synthetic sink only.
func (d *appRecordingDriver) Outs() ([]drivers.Out, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	outs, err := d.appTopologyDriver.Outs()
	if d.spyOutput != nil {
		outs = append(outs, d.spyOutput)
	}
	return outs, err
}

func TestAppRecordingSpyCanonicalIDAndStaleVirtualLoss(t *testing.T) {
	app, _ := newRecordingApp(t)
	drv := app.scout.Driver.(*appRecordingDriver)
	// Stop polling before adding this synthetic output fixture.
	app.scout.Stop()
	drv.spyOutput = &appRecordingOutput{appTopologyOutput: appTopologyOutput{name: "Target"}}
	if err := app.scout.Start(); err != nil {
		t.Fatal(err)
	}
	if err := app.scout.SpyOnOutput("Target"); err != nil {
		t.Fatal(err)
	}
	app.SetCapture(false)
	if err := app.StartRecordingProfile("Target"); err == nil {
		t.Fatal("output-only target accepted without its canonical spy DeviceID")
	}
	if err := app.StartRecordingProfile("MIDIScout Spy: Target"); err != nil {
		t.Fatal(err)
	}
	old := app.scout.GetInputSource("MIDIScout Spy: Target")
	drv.virtualInput.callback([]byte{0xB0, 1, 64}, 0)
	app.scout.UnspyOutput("Target")
	if state := app.GetCaptureState(); state.Capturing || state.Recording || len(state.RecordedControls) != 1 {
		t.Fatalf("spy loss state: %+v", state)
	}
	if err := app.scout.SpyOnOutput("Target"); err != nil {
		t.Fatal(err)
	}
	if err := app.StartRecordingProfile("MIDIScout Spy: Target"); err != nil {
		t.Fatal(err)
	}
	app.emitter.InputSourceLost(old)
	if !app.IsRecording() {
		t.Fatal("delayed old source loss terminated the replacement recording")
	}
	app.StopRecordingProfile()
	if app.GetCaptureState().Capturing {
		t.Fatal("replacement recording did not restore Paused")
	}
}

func TestAppRecordingSameNameListenerReplacementIsTerminal(t *testing.T) {
	app, input := newRecordingApp(t)
	app.SetCapture(false)
	if err := app.StartRecordingProfile("Keyboard"); err != nil {
		t.Fatal(err)
	}
	input.callback([]byte{0xB0, 1, 64}, 0)
	drv := app.scout.Driver.(*appRecordingDriver)
	drv.mu.Lock()
	drv.input = &appRecordingInput{number: 1}
	drv.mu.Unlock()
	deadline := time.Now().Add(2 * time.Second)
	for app.IsRecording() && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	if state := app.GetCaptureState(); state.Recording || state.Capturing {
		t.Fatalf("replacement silently continued recording: %+v", state)
	}
}

type appPendingDriver struct {
	appTopologyDriver
	entered, release chan struct{}
	once             sync.Once
}

func (d *appPendingDriver) Ins() ([]drivers.In, error) {
	d.once.Do(func() { close(d.entered); <-d.release })
	return nil, nil
}
func TestAppCaptureBindingsDuringStartupAndShutdown(t *testing.T) {
	app := NewApp()
	app.emitter = &WailsEventEmitter{emitEvent: func(context.Context, string, ...any) {}}
	app.scout = devices.NewScout(appRecordingEmitter{app.emitter})
	drv := &appPendingDriver{entered: make(chan struct{}), release: make(chan struct{})}
	app.scout.Driver = drv
	started := make(chan error, 1)
	go func() { _, err := app.RetryCaptureStartup(); started <- err }()
	<-drv.entered
	if state := app.GetCaptureState(); state.Available || state.Capturing {
		t.Fatalf("pending startup acknowledged readiness: %+v", state)
	}
	if _, err := app.SetCapture(true); err == nil {
		t.Fatal("capture allowed during pending initialization")
	}
	if err := app.StartRecordingProfile("Keyboard"); err == nil {
		t.Fatal("recording allowed during pending initialization")
	}
	if _, err := app.RetryCaptureStartup(); err == nil {
		t.Fatal("duplicate initialization was allowed")
	}
	stopped := make(chan struct{})
	go func() { app.shutdown(context.Background()); close(stopped) }()
	deadline := time.Now().Add(time.Second)
	for app.GetCaptureState().Revision < 2 && time.Now().Before(deadline) {
		time.Sleep(time.Millisecond)
	}
	close(drv.release)
	if err := <-started; err == nil {
		t.Fatal("late initialization succeeded after shutdown")
	}
	<-stopped
	if state := app.GetCaptureState(); state.Available || state.Capturing || state.Recording {
		t.Fatalf("startup resurrected shutdown: %+v", state)
	}
}

func TestAppRecordingOldPacketBlockedInGroupEmissionCannotEnterLaterSession(t *testing.T) {
	entered, release, done := make(chan struct{}), make(chan struct{}), make(chan struct{})
	app, input := newRecordingApp(t, func(_ context.Context, event string, _ ...any) {
		if event == "midi_event_start" {
			close(entered)
			<-release
		}
	})
	if err := app.StartRecordingProfile("Keyboard"); err != nil {
		t.Fatal(err)
	}
	go func() { input.callback([]byte{0x90, 60, 90}, 0); close(done) }()
	<-entered
	first := app.StopRecordingProfile()
	if err := app.StartRecordingProfile("Keyboard"); err != nil {
		close(release)
		t.Fatal(err)
	}
	close(release)
	<-done
	if got := app.GetRecordingControls(); len(got) != 0 {
		t.Fatalf("old admitted packet entered later session: %+v", got)
	}
	if len(first) != 1 || first[0].Number != 60 {
		t.Fatalf("first recording was delayed by group GUI emission: %+v", first)
	}
}

func TestAppRecordingTokenScopedCleanupCannotStopNewSession(t *testing.T) {
	app, input := newRecordingApp(t)
	app.SetCapture(false)
	first, err := app.BeginRecordingProfile("Keyboard")
	if err != nil {
		t.Fatal(err)
	}
	if first.RecordingDeviceID != "Keyboard" {
		t.Fatalf("acknowledged source identity: %+v", first)
	}
	app.StopRecordingSession(first.RecordingSession)
	second, err := app.BeginRecordingProfile("Keyboard")
	if err != nil {
		t.Fatal(err)
	}
	app.StopRecordingSession(first.RecordingSession)
	if !app.IsRecording() {
		t.Fatal("stale modal cleanup ended a newer session")
	}
	input.callback([]byte{0xB0, 1, 64}, 0)
	if controls := app.StopRecordingSession(second.RecordingSession); len(controls) != 1 {
		t.Fatalf("scoped Done lost controls: %+v", controls)
	}
	if app.GetCaptureState().Capturing {
		t.Fatal("scoped Done failed to restore paused state")
	}
}

func TestAppRecordingSourcesOnlyIncludeOwnedCanonicalInputs(t *testing.T) {
	app, _ := newRecordingApp(t)
	if err := app.scout.EnableVirtualDestination(); err != nil {
		t.Fatal(err)
	}
	sources, err := app.GetRecordingSources()
	if err != nil || !reflect.DeepEqual(sources, []string{"Keyboard", "MIDIScout (Virtual)"}) {
		t.Fatalf("recording options contain unowned/noncanonical endpoints: %v, %v", sources, err)
	}
	app.shutdown(context.Background())
	if _, err := app.GetRecordingSources(); err == nil {
		t.Fatal("shutdown masqueraded as an available empty input list")
	}
}

func TestAppMountTimeReadsBeforeServicePublicationAreSafe(t *testing.T) {
	app := NewApp()
	if app.IsVirtualDestinationEnabled() || app.IsVirtualOutputEnabled() {
		t.Fatal("unpublished sources reported enabled")
	}
	if len(app.GetOutputPorts()) != 0 || len(app.GetSpyingOutputs()) != 0 || len(app.GetDevices()) != 0 {
		t.Fatal("unpublished sources reported devices")
	}
	if _, err := app.ListProfiles(); err == nil {
		t.Fatal("unpublished profile store masqueraded as an empty library")
	}
}

func TestAppMountReadsAcrossServicePublicationAndPendingStartup(t *testing.T) {
	app := NewApp()
	emitter := &WailsEventEmitter{emitEvent: func(context.Context, string, ...any) {}}
	profiles := devices.NewProfileStore(t.TempDir())
	if err := profiles.SaveProfile(&devices.Profile{Name: "Saved profile"}); err != nil {
		t.Fatal(err)
	}
	readsDone := make(chan struct{})
	go func() {
		defer close(readsDone)
		for i := 0; i < 100; i++ {
			app.GetCaptureState()
			app.GetDevices()
			app.IsVirtualDestinationEnabled()
			app.IsVirtualOutputEnabled()
			app.GetOutputPorts()
			app.GetSpyingOutputs()
			app.ListProfiles()
		}
	}()
	app.initializeServices(context.Background(), emitter, profiles)
	<-readsDone
	drv := &appPendingDriver{appTopologyDriver: appTopologyDriver{names: []string{"Ready output"}}, entered: make(chan struct{}), release: make(chan struct{})}
	app.scout.Driver = drv
	started := make(chan error, 1)
	go func() { _, err := app.RetryCaptureStartup(); started <- err }()
	<-drv.entered
	if app.IsVirtualDestinationEnabled() || app.IsVirtualOutputEnabled() || len(app.GetOutputPorts()) != 0 || len(app.GetSpyingOutputs()) != 0 || len(app.GetDevices()) != 0 {
		t.Fatal("pending startup advertised routing")
	}
	list, err := app.ListProfiles()
	if err != nil || len(list) != 1 || list[0].Name != "Saved profile" {
		t.Fatalf("independent profile service unavailable while MIDI initializes: %+v, %v", list, err)
	}
	close(drv.release)
	if err := <-started; err != nil {
		t.Fatal(err)
	}
	defer app.shutdown(context.Background())
	if !app.GetCaptureState().Initialized || !reflect.DeepEqual(app.GetOutputPorts(), []string{"Ready output"}) {
		t.Fatal("early guarded reads became permanent empty routing")
	}
}

func TestAppExportSnapshotsRequestedIDsBeforeDialog(t *testing.T) {
	for _, format := range []string{"json", "csv"} {
		t.Run(format, func(t *testing.T) {
			app := NewApp()
			app.scout = devices.NewScout(nil)
			for id := 1; id <= 3; id++ {
				app.scout.DataStore.AddMessage(devices.MIDIMessage{ID: id, Type: "NoteOn"})
			}
			path := filepath.Join(t.TempDir(), "capture."+format)
			app.saveExportDialog = func(context.Context, wailsRuntime.SaveDialogOptions) (string, error) {
				app.scout.DataStore.ClearAllMessages()
				app.scout.DataStore.AddMessage(devices.MIDIMessage{ID: 4})
				return path, nil
			}
			got, err := app.ExportMessagesScoped(format, []int{1, 3, 1})
			if err != nil || got != path {
				t.Fatalf("export: %q, %v", got, err)
			}
			data, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			if format == "json" {
				var capture struct {
					Count    int
					Messages []devices.MIDIMessage
				}
				if err := json.Unmarshal(data, &capture); err != nil {
					t.Fatal(err)
				}
				if capture.Count != 2 || len(capture.Messages) != 2 || capture.Messages[0].ID != 1 || capture.Messages[1].ID != 3 {
					t.Fatalf("wrong snapshot: %s", data)
				}
			} else {
				rows, err := csv.NewReader(strings.NewReader(string(data))).ReadAll()
				if err != nil || len(rows) != 3 || rows[1][0] != "1" || rows[2][0] != "3" {
					t.Fatalf("wrong snapshot: %s, %v", data, err)
				}
			}
		})
	}
}

func TestAppExportScopeMismatchEmptyCancelAndFileFailure(t *testing.T) {
	for _, format := range []string{"json", "csv"} {
		t.Run(format, func(t *testing.T) {
			app := NewApp()
			app.scout = devices.NewScout(nil)
			app.scout.DataStore.AddMessage(devices.MIDIMessage{ID: 2})
			dialogs := 0
			app.saveExportDialog = func(context.Context, wailsRuntime.SaveDialogOptions) (string, error) { dialogs++; return "", nil }
			for _, ids := range [][]int{nil, {}, {1, 2}} {
				path, err := app.ExportMessagesScoped(format, ids)
				if path != "" || err == nil || dialogs != 0 {
					t.Fatalf("invalid scope opened dialog or succeeded: %q %v", path, err)
				}
				if len(ids) > 0 && !strings.Contains(err.Error(), "choose a fresh export scope") {
					t.Fatal(err)
				}
			}
			app.writeExportFile = func(string, []byte, os.FileMode) error { t.Fatal("cancel wrote a file"); return nil }
			if path, err := app.ExportMessagesScoped(format, []int{2}); path != "" || err != nil {
				t.Fatalf("cancel: %q %v", path, err)
			}
			app.writeExportFile = nil
			path := filepath.Join(t.TempDir(), "missing-directory", "capture."+format)
			app.saveExportDialog = func(context.Context, wailsRuntime.SaveDialogOptions) (string, error) { return path, nil }
			if got, err := app.ExportMessagesScoped(format, []int{2}); got != "" || err == nil {
				t.Fatalf("file failure: %q %v", got, err)
			}
			if err := os.Mkdir(filepath.Dir(path), 0700); err != nil {
				t.Fatal(err)
			}
			if got, err := app.ExportMessagesScoped(format, []int{2}); got != path || err != nil {
				t.Fatalf("retry: %q %v", got, err)
			}
			app.saveExportDialog = func(context.Context, wailsRuntime.SaveDialogOptions) (string, error) {
				return "", errors.New("native failure")
			}
			if _, err := app.ExportMessagesScoped(format, []int{2}); err == nil || err.Error() != "native failure" {
				t.Fatalf("dialog failure: %v", err)
			}
		})
	}
}

func TestAppLegacyExportAllSnapshot(t *testing.T) {
	for _, format := range []string{"json", "csv"} {
		t.Run(format, func(t *testing.T) {
			app := NewApp()
			app.scout = devices.NewScout(nil)
			app.scout.DataStore.AddMessage(devices.MIDIMessage{ID: 1})
			app.saveExportDialog = func(context.Context, wailsRuntime.SaveDialogOptions) (string, error) {
				app.scout.DataStore.AddMessage(devices.MIDIMessage{ID: 2})
				return "capture", nil
			}
			app.writeExportFile = func(_ string, data []byte, _ os.FileMode) error {
				if format == "json" && (!strings.Contains(string(data), `"count": 1`) || strings.Contains(string(data), `"ID": 2`)) {
					t.Fatalf("wrong snapshot: %s", data)
				}
				if format == "csv" && strings.Count(string(data), "\n") != 2 {
					t.Fatalf("wrong snapshot: %s", data)
				}
				return errors.New("write denied")
			}
			export := app.ExportMessagesJSON
			if format == "csv" {
				export = app.ExportMessagesCSV
			}
			if path, err := export(); path != "" || err == nil || err.Error() != "write denied" {
				t.Fatalf("write error swallowed: %q %v", path, err)
			}
		})
	}
}

func TestAppProfileLibraryReportsPartialFailureWithoutLosingValidProfiles(t *testing.T) {
	app := NewApp()
	if _, err := app.ReadProfileLibrary(); err == nil {
		t.Fatal("initializing library appeared empty")
	}
	dir := t.TempDir()
	app.profileStore = devices.NewProfileStore(dir)
	if err := app.SaveProfile(&devices.Profile{ID: "valid", Name: "Keyboard"}); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "broken.json"), []byte("not JSON"), 0600); err != nil {
		t.Fatal(err)
	}
	library, err := app.ReadProfileLibrary()
	if err != nil || len(library.Profiles) != 1 || library.Profiles[0].Name != "Keyboard" || len(library.Warnings) != 1 || !strings.Contains(library.Warnings[0], "broken.json") {
		t.Fatalf("partial library: %+v %v", library, err)
	}
	if err := app.DeleteProfile("valid"); err != nil {
		t.Fatal(err)
	}
	library, err = app.ReadProfileLibrary()
	if err != nil || len(library.Profiles) != 0 || len(library.Warnings) != 1 {
		t.Fatalf("all corrupt appeared empty: %+v %v", library, err)
	}
	legacy, err := app.ListProfiles()
	if err != nil || len(legacy) != 0 {
		t.Fatalf("legacy skip-corrupt contract changed: %+v %v", legacy, err)
	}
	app.profileStore = devices.NewProfileStore(filepath.Join(dir, "missing"))
	library, err = app.ReadProfileLibrary()
	if err != nil || len(library.Profiles) != 0 || len(library.Warnings) != 0 {
		t.Fatalf("new library: %+v %v", library, err)
	}
	app.profileStore = devices.NewProfileStore(filepath.Join(dir, "broken.json"))
	if _, err := app.ReadProfileLibrary(); err == nil {
		t.Fatal("failed directory read appeared empty")
	}
}

func TestAppReadOutputPortsReportsUnavailableAndEnumerationFailure(t *testing.T) {
	app := NewApp()
	if _, err := app.ReadOutputPorts(); err == nil {
		t.Fatal("initializing outputs appeared empty")
	}
	app, _ = newRecordingApp(t)
	ports, err := app.ReadOutputPorts()
	if err != nil || !reflect.DeepEqual(ports, []string{"output-only"}) {
		t.Fatalf("outputs: %v %v", ports, err)
	}
	drv := app.scout.Driver.(*appRecordingDriver)
	drv.mu.Lock()
	drv.appTopologyDriver.err = errors.New("enumeration denied")
	drv.mu.Unlock()
	if _, err := app.ReadOutputPorts(); err == nil || !strings.Contains(err.Error(), "enumeration denied") {
		t.Fatalf("enumeration error: %v", err)
	}
	drv.mu.Lock()
	drv.appTopologyDriver.err = nil
	drv.appTopologyDriver.names = nil
	drv.mu.Unlock()
	if ports, err := app.ReadOutputPorts(); err != nil || len(ports) != 0 {
		t.Fatalf("empty retry: %v %v", ports, err)
	}
	app.scout.Stop()
	if _, err := app.ReadOutputPorts(); err == nil {
		t.Fatal("stopped outputs appeared empty")
	}
}

func TestAppExportRejectsUnsupportedEncodingBeforeDialog(t *testing.T) {
	app := NewApp()
	app.scout = devices.NewScout(nil)
	app.scout.DataStore.AddMessage(devices.MIDIMessage{ID: 1})
	app.saveExportDialog = func(context.Context, wailsRuntime.SaveDialogOptions) (string, error) {
		t.Fatal("invalid format opened a dialog")
		return "", nil
	}
	if path, err := app.ExportMessagesScoped("xml", []int{1}); path != "" || err == nil {
		t.Fatalf("unsupported encoding: %q %v", path, err)
	}
}
