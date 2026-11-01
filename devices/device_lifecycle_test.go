package devices

import (
	"errors"
	"fmt"
	"reflect"
	"strings"
	"sync"
	"testing"
	"time"

	"gitlab.com/gomidi/midi/v2/drivers"
)

// All ports and ticks here are synthetic; packets still enter Scout's real decoder/store.
type lifecycleInput struct {
	readerInput
	opens, closes, stops int
}

func (p *lifecycleInput) Open() error  { p.opens++; return p.readerInput.Open() }
func (p *lifecycleInput) Close() error { p.closes++; return p.readerInput.Close() }
func (p *lifecycleInput) Listen(cb func([]byte, int32), cfg drivers.ListenConfig) (func(), error) {
	stop, err := p.readerInput.Listen(cb, cfg)
	if err != nil {
		return nil, err
	}
	return func() { p.stops++; stop() }, nil
}

type lifecycleDriver struct {
	ins           []drivers.In
	outs          []drivers.Out
	inErr, outErr error
	virtualIn     *lifecycleInput
	virtualOut    *lifecycleOutput
	virtualErr    error
}

func (d *lifecycleDriver) Ins() ([]drivers.In, error)   { return d.ins, d.inErr }
func (d *lifecycleDriver) Outs() ([]drivers.Out, error) { return d.outs, d.outErr }
func (d *lifecycleDriver) OpenVirtualIn(string) (drivers.In, error) {
	if d.virtualErr != nil {
		return nil, d.virtualErr
	}
	d.virtualIn.open = true
	return d.virtualIn, nil
}
func (d *lifecycleDriver) OpenVirtualOut(string) (drivers.Out, error) {
	if d.virtualErr != nil {
		return nil, d.virtualErr
	}
	d.virtualOut.open = true
	return d.virtualOut, nil
}

func TestScoutDeviceIdentityReplacement(t *testing.T) {
	a := &lifecycleInput{readerInput: readerInput{name: "A"}}
	b := &lifecycleInput{readerInput: readerInput{name: "B"}}
	drv := &lifecycleDriver{ins: []drivers.In{a}}
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)
	scout.Driver = drv
	ticks := make(chan time.Time)
	scout.watchTicks = ticks
	if err := scout.Start(); err != nil {
		t.Fatal(err)
	}
	defer scout.Stop()
	if a.opens != 1 {
		t.Fatalf("initial input opens = %d", a.opens)
	}
	a.callback([]byte{0x90, 60, 100}, 1)
	// Each following tick is a barrier: the watcher finished the preceding poll.
	drv.ins = []drivers.In{b}
	ticks <- time.Now()
	ticks <- time.Now()
	ticks <- time.Now()
	scout.Stop()
	events := emitter.EventsByName("connected_devices")
	if len(events) != 2 || !reflect.DeepEqual(events[1].Data[0], map[string]bool{"B": true}) {
		t.Fatalf("want exactly A then B topology, got %+v", events)
	}
	if a.opens != 1 || a.closes != 1 || a.stops != 1 || b.opens != 1 || b.closes != 1 || b.stops != 1 {
		t.Fatalf("ownership: A=%+v B=%+v", a, b)
	}
	if got := scout.DataStore.GetAllMessages(); len(got) != 1 || got[0].DeviceID != "A" {
		t.Fatalf("capture did not reach store: %+v", got)
	}
}

func TestScoutStartupFailureAndRetry(t *testing.T) {
	for _, outputFailure := range []bool{false, true} {
		t.Run(fmt.Sprint("outputs=", outputFailure), func(t *testing.T) {
			failure := errors.New("enumeration unavailable")
			drv := &lifecycleDriver{}
			if outputFailure {
				drv.outErr = failure
			} else {
				drv.inErr = failure
			}
			scout := NewScout(&MockEventEmitter{})
			scout.Driver = drv
			scout.watchTicks = make(chan time.Time)
			if err := scout.Start(); !errors.Is(err, failure) {
				t.Fatalf("startup error = %v", err)
			}
			scout.Stop()
			scout.Stop()
			drv.inErr, drv.outErr = nil, nil
			if err := scout.Start(); err != nil {
				t.Fatal(err)
			}
			if err := scout.Start(); err != nil {
				t.Fatal(err)
			}
			scout.Stop()
		})
	}
}

func TestScoutFailedListenerSetupClosesOwnedInput(t *testing.T) {
	port := &lifecycleInput{readerInput: readerInput{name: "A", listenErr: errors.New("listener unavailable")}}
	drv := &lifecycleDriver{ins: []drivers.In{port}}
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)
	scout.Driver = drv
	scout.watchTicks = make(chan time.Time)
	if err := scout.Start(); err != nil {
		t.Fatal(err)
	}
	scout.Stop()
	if port.open || port.opens != 1 || port.closes != 1 {
		t.Fatalf("failed input leaked: %+v", port)
	}
	if len(emitter.Errors) != 1 || !strings.Contains(emitter.Errors[0], "A") {
		t.Fatalf("input error missing: %v", emitter.Errors)
	}
	events := emitter.EventsByName("connected_devices")
	if len(events) != 1 || !reflect.DeepEqual(events[0].Data[0], map[string]bool{"A": true}) {
		t.Fatalf("enumerated device must remain visible: %+v", events)
	}
}

type lifecycleOutput struct {
	name          string
	open          bool
	opens, closes int
	openErr       error
	packets       [][]byte
}

func (p *lifecycleOutput) Open() error {
	p.opens++
	if p.openErr != nil {
		return p.openErr
	}
	p.open = true
	return nil
}
func (p *lifecycleOutput) Close() error            { p.closes++; p.open = false; return nil }
func (p *lifecycleOutput) IsOpen() bool            { return p.open }
func (p *lifecycleOutput) Number() int             { return 0 }
func (p *lifecycleOutput) String() string          { return p.name }
func (p *lifecycleOutput) Underlying() interface{} { return nil }
func (p *lifecycleOutput) Send(packet []byte) error {
	p.packets = append(p.packets, append([]byte(nil), packet...))
	return nil
}

func TestScoutVirtualDestinationOwnsItsListener(t *testing.T) {
	in := &lifecycleInput{readerInput: readerInput{name: "virtual"}}
	unrelated := &lifecycleInput{readerInput: readerInput{name: "other", open: true}}
	out := &lifecycleOutput{name: "other out", open: true}
	drv := &lifecycleDriver{ins: []drivers.In{unrelated}, outs: []drivers.Out{out}, virtualIn: in}
	scout, _ := captureScout(t)
	scout.Driver = drv
	if err := scout.EnableVirtualDestination(); err != nil {
		t.Fatal(err)
	}
	if err := scout.EnableVirtualDestination(); err != nil {
		t.Fatal(err)
	}
	in.callback([]byte{0x90, 60, 100}, 1)
	scout.DisableVirtualDestination()
	scout.DisableVirtualDestination()
	in.callback([]byte{0x90, 61, 100}, 2) // late native callback must be rejected
	if in.stops != 1 || in.closes != 1 {
		t.Fatalf("virtual listener was not released once: stops=%d closes=%d", in.stops, in.closes)
	}
	if !unrelated.open || !out.open || unrelated.closes != 0 || out.closes != 0 {
		t.Fatal("unrelated handles closed")
	}
	if len(scout.DataStore.GetAllMessages()) != 1 {
		t.Fatal("disabled virtual listener admitted a late packet")
	}
}

func TestScoutSpyPartialCreationReleasesOnlyOwnedOutput(t *testing.T) {
	for _, alreadyOpen := range []bool{false, true} {
		t.Run(fmt.Sprint("borrowed=", alreadyOpen), func(t *testing.T) {
			out := &lifecycleOutput{name: "fixture output", open: alreadyOpen}
			unrelated := &lifecycleOutput{name: "unrelated", open: true}
			failure := errors.New("virtual creation failed")
			drv := &lifecycleDriver{outs: []drivers.Out{out, unrelated}, virtualErr: failure}
			scout, _ := captureScout(t)
			scout.Driver = drv
			if err := scout.SpyOnOutput("fixture output"); !errors.Is(err, failure) {
				t.Fatalf("spy error = %v", err)
			}
			if out.open != alreadyOpen || (!alreadyOpen && out.closes != 1) || (alreadyOpen && out.closes != 0) {
				t.Fatalf("output ownership lost: %+v", out)
			}
			if !unrelated.open || unrelated.closes != 0 {
				t.Fatal("unrelated output closed")
			}
			if len(scout.GetSpyingOutputs()) != 0 {
				t.Fatal("failed spy reported active")
			}
		})
	}
}

func TestScoutStoppedSessionRejectsResourceCreation(t *testing.T) {
	scout := NewScout(&MockEventEmitter{})
	scout.Driver = &lifecycleDriver{virtualOut: &lifecycleOutput{}}
	scout.Stop()
	if err := scout.EnableVirtualOutput(); err == nil {
		t.Fatal("stopped session recreated a virtual output")
	}
	if err := scout.EnableVirtualDestination(); err == nil {
		t.Fatal("stopped session recreated a virtual input")
	}
	if err := scout.SpyOnOutput("output"); err == nil {
		t.Fatal("stopped session recreated a spy")
	}
}

type topologyStep struct {
	ins           []drivers.In
	outs          []drivers.Out
	inErr, outErr error
}
type steppedDriver struct {
	lifecycleDriver
	steps []topologyStep
	index int
}

func (d *steppedDriver) Ins() ([]drivers.In, error) {
	step := d.steps[d.index]
	if step.inErr != nil {
		d.index++
		return nil, step.inErr
	}
	return step.ins, nil
}
func (d *steppedDriver) Outs() ([]drivers.Out, error) {
	step := d.steps[d.index]
	d.index++
	return step.outs, step.outErr
}

func TestScoutTopologyFailureDisconnectReconnectAndOpenRetry(t *testing.T) {
	a := &lifecycleInput{readerInput: readerInput{name: "A"}}
	unavailable := &lifecycleInput{readerInput: readerInput{name: "A", openErr: errors.New("access denied")}}
	reconnected := &lifecycleInput{readerInput: readerInput{name: "A"}}
	duplicate := &lifecycleInput{readerInput: readerInput{name: "A"}}
	failure := errors.New("enumeration unavailable")
	drv := &steppedDriver{steps: []topologyStep{
		{ins: []drivers.In{a}},
		{inErr: failure},
		{outErr: failure},
		{}, // empty is a successful disconnect, unlike failed enumeration
		{ins: []drivers.In{unavailable}},
		{ins: []drivers.In{reconnected}},
		{ins: []drivers.In{duplicate}},
	}}
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)
	scout.Driver = drv
	ticks := make(chan time.Time)
	scout.watchTicks = ticks
	if err := scout.Start(); err != nil {
		t.Fatal(err)
	}
	for i := 1; i < len(drv.steps); i++ {
		ticks <- time.Now()
	}
	scout.Stop()
	events := emitter.EventsByName("connected_devices")
	if len(events) != 3 {
		t.Fatalf("want A, empty, A; failed reads must retain topology: %+v", events)
	}
	if !reflect.DeepEqual(events[1].Data[0], map[string]bool{}) {
		t.Fatalf("disconnect = %+v", events[1])
	}
	if a.stops != 1 || a.closes != 1 || reconnected.opens != 1 || reconnected.stops != 1 || reconnected.closes != 1 || duplicate.opens != 0 {
		t.Fatalf("reconnect ownership wrong: A=%#v reconnected=%#v duplicate=%#v", a, reconnected, duplicate)
	}
	if unavailable.opens != 1 || unavailable.closes != 0 {
		t.Fatal("failed open should not transfer ownership")
	}
	if len(emitter.Errors) != 3 {
		t.Fatalf("missing enumeration/open failures: %v", emitter.Errors)
	}
}

func TestScoutSpyForwardsAndReleasesOwnedResources(t *testing.T) {
	for _, borrowed := range []bool{false, true} {
		t.Run(fmt.Sprint("borrowed=", borrowed), func(t *testing.T) {
			in := &lifecycleInput{readerInput: readerInput{name: "spy"}}
			out := &lifecycleOutput{name: "fixture output", open: borrowed}
			scout, _ := captureScout(t)
			scout.Driver = &lifecycleDriver{outs: []drivers.Out{out}, virtualIn: in}
			if err := scout.SpyOnOutput(out.name); err != nil {
				t.Fatal(err)
			}
			if err := scout.SpyOnOutput(out.name); err != nil {
				t.Fatal(err)
			}
			in.callback([]byte{0x90, 60, 100}, 1)
			scout.StopListen()
			in.callback([]byte{0x80, 60, 64}, 2)
			scout.UnspyOutput(out.name)
			scout.UnspyOutput(out.name)
			in.callback([]byte{0x90, 61, 100}, 3)
			if len(out.packets) != 2 || !reflect.DeepEqual(out.packets[1], []byte{0x80, 60, 64}) || len(scout.DataStore.GetAllMessages()) != 1 {
				t.Fatal("spy forwarding/capture boundary changed")
			}
			if in.stops != 1 || in.closes != 1 || out.open != borrowed {
				t.Fatal("spy did not release exactly its owned resources")
			}
		})
	}
}

func TestScoutConcurrentShutdownAndVirtualOperations(t *testing.T) {
	for _, kind := range []string{"destination", "output", "spy"} {
		t.Run(kind, func(t *testing.T) {
			scout := NewScout(&MockEventEmitter{})
			scout.Driver = &lifecycleDriver{virtualIn: &lifecycleInput{}, virtualOut: &lifecycleOutput{}, outs: []drivers.Out{&lifecycleOutput{name: "fixture"}}}
			scout.watchTicks = make(chan time.Time)
			if err := scout.Start(); err != nil {
				t.Fatal(err)
			}
			var wg sync.WaitGroup
			for i := 0; i < 8; i++ {
				wg.Add(1)
				go func() {
					defer wg.Done()
					for j := 0; j < 10; j++ {
						switch kind {
						case "destination":
							scout.EnableVirtualDestination()
							scout.IsVirtualDestinationEnabled()
							scout.DisableVirtualDestination()
						case "output":
							scout.EnableVirtualOutput()
							scout.IsVirtualOutputEnabled()
							scout.SendNoteOn(1, 60, 100)
							scout.DisableVirtualOutput()
						case "spy":
							scout.SpyOnOutput("fixture")
							scout.GetSpyingOutputs()
							scout.UnspyOutput("fixture")
						}
					}
					scout.Stop()
				}()
			}
			wg.Wait()
			if scout.IsVirtualDestinationEnabled() || scout.IsVirtualOutputEnabled() || len(scout.GetSpyingOutputs()) != 0 {
				t.Fatal("shutdown retained owned resources")
			}
		})
	}
}

type stoppingDeviceEmitter struct {
	MockEventEmitter
	scout   *Scout
	stopped chan struct{}
	once    sync.Once
}

func (e *stoppingDeviceEmitter) Emit(name string, data ...any) {
	e.MockEventEmitter.Emit(name, data...)
	if name == "virtual_output_enabled" && data[0] == false {
		e.once.Do(func() { e.scout.Stop(); close(e.stopped) })
	}
}

func TestScoutShutdownNotificationCanRepeatStop(t *testing.T) {
	emitter := &stoppingDeviceEmitter{stopped: make(chan struct{})}
	scout := NewScout(emitter)
	emitter.scout = scout
	scout.Driver = &lifecycleDriver{virtualOut: &lifecycleOutput{}}
	if err := scout.EnableVirtualOutput(); err != nil {
		t.Fatal(err)
	}
	go scout.Stop()
	select {
	case <-emitter.stopped:
	case <-time.After(time.Second):
		t.Fatal("shutdown notification deadlocked repeating Stop")
	}
}

type stopOnReplacementEmitter struct {
	MockEventEmitter
	scout   *Scout
	stopped chan struct{}
}

func (e *stopOnReplacementEmitter) Emit(name string, data ...any) {
	e.MockEventEmitter.Emit(name, data...)
	if name == "connected_devices" && data[0].(map[string]bool)["B"] {
		e.scout.Stop()
		close(e.stopped)
	}
}
func TestScoutTopologyNotificationCanStopSession(t *testing.T) {
	emitter := &stopOnReplacementEmitter{stopped: make(chan struct{})}
	scout := NewScout(emitter)
	emitter.scout = scout
	scout.Driver = &steppedDriver{steps: []topologyStep{{}, {ins: []drivers.In{&lifecycleInput{readerInput: readerInput{name: "B"}}}}}}
	ticks := make(chan time.Time)
	scout.watchTicks = ticks
	if err := scout.Start(); err != nil {
		t.Fatal(err)
	}
	ticks <- time.Now()
	select {
	case <-emitter.stopped:
	case <-time.After(time.Second):
		t.Fatal("topology notification deadlocked stopping session")
	}
}

func TestScoutRestartRejectsOldCallbacksAndPreservesGroupIdentity(t *testing.T) {
	in := &lifecycleInput{readerInput: readerInput{name: "A"}}
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)
	scout.Driver = &lifecycleDriver{ins: []drivers.In{in}}
	scout.watchTicks = make(chan time.Time)
	if err := scout.Start(); err != nil {
		t.Fatal(err)
	}
	oldCallback := in.callback
	oldCallback([]byte{0x90, 60, 100}, 1)
	scout.Stop()
	if err := scout.Start(); err != nil {
		t.Fatal(err)
	}
	defer scout.Stop()
	oldCallback([]byte{0x80, 60, 64}, 2)
	oldCallback([]byte{0x90, 61, 100}, 3)
	in.callback([]byte{0x90, 60, 100}, 4)
	in.callback([]byte{0x80, 60, 64}, 5)
	messages := scout.DataStore.GetAllMessages()
	if len(messages) != 3 || messages[0].ID == messages[1].ID {
		t.Fatalf("old callback crossed restart or IDs reused: %+v", messages)
	}
	starts := emitter.EventsByName("midi_event_start")
	ends := emitter.EventsByName("midi_event_end")
	if len(starts) != 2 || len(ends) != 1 {
		t.Fatalf("old group state crossed restart: starts=%d ends=%d", len(starts), len(ends))
	}
	first := starts[0].Data[0].(*GroupedEvent)
	second := starts[1].Data[0].(*GroupedEvent)
	if first.ID == second.ID {
		t.Fatalf("restart reused group identity %s", first.ID)
	}
	if ends[0].Data[0].(EventEndPayload).EventID != second.ID {
		t.Fatal("new note ended old session group")
	}
}

func TestScoutFailedStartupRejectsResourcesUntilRetry(t *testing.T) {
	drv := &lifecycleDriver{inErr: errors.New("enumeration failed"), virtualIn: &lifecycleInput{}, virtualOut: &lifecycleOutput{}, outs: []drivers.Out{&lifecycleOutput{name: "fixture"}}}
	scout := NewScout(&MockEventEmitter{})
	scout.Driver = drv
	scout.watchTicks = make(chan time.Time)
	if err := scout.Start(); err == nil {
		t.Fatal("expected startup failure")
	}
	if err := scout.EnableVirtualDestination(); err == nil {
		t.Fatal("created input after failed startup")
	}
	if err := scout.EnableVirtualOutput(); err == nil {
		t.Fatal("created output after failed startup")
	}
	if err := scout.SpyOnOutput("fixture"); err == nil {
		t.Fatal("created spy after failed startup")
	}
	drv.inErr = nil
	if err := scout.Start(); err != nil {
		t.Fatal(err)
	}
	defer scout.Stop()
	if err := scout.EnableVirtualDestination(); err != nil {
		t.Fatal(err)
	}
}

type blockedTopologyErrorEmitter struct {
	MockEventEmitter
	entered, release chan struct{}
}

func (e *blockedTopologyErrorEmitter) LogError(message string) {
	close(e.entered)
	<-e.release
	e.MockEventEmitter.LogError(message)
}

func TestScoutCanceledWatcherDiscardsQueuedNoticesAfterRestart(t *testing.T) {
	a := &lifecycleInput{readerInput: readerInput{name: "A"}}
	b := &lifecycleInput{readerInput: readerInput{name: "B", openErr: errors.New("access denied")}}
	c := &lifecycleInput{readerInput: readerInput{name: "C"}}
	emitter := &blockedTopologyErrorEmitter{entered: make(chan struct{}), release: make(chan struct{})}
	scout := NewScout(emitter)
	scout.Driver = &steppedDriver{steps: []topologyStep{{ins: []drivers.In{a}}, {ins: []drivers.In{b}}, {ins: []drivers.In{c}}}}
	oldTicks := make(chan time.Time, 1)
	scout.watchTicks = oldTicks
	if err := scout.Start(); err != nil {
		t.Fatal(err)
	}
	oldDone := scout.lifecycle.done // Completion evidence for the owned watcher, not a sleep/goroutine-count heuristic.
	oldTicks <- time.Now()
	select {
	case <-emitter.entered:
	case <-time.After(time.Second):
		t.Fatal("missing failure notification")
	}
	stopped := make(chan struct{})
	go func() { scout.Stop(); close(stopped) }()
	select {
	case <-stopped:
	case <-time.After(time.Second):
		t.Fatal("Stop waited on arbitrary emitter")
	}
	scout.watchTicks = make(chan time.Time)
	if err := scout.Start(); err != nil {
		t.Fatal(err)
	}
	oldTicks <- time.Now() // Even a ready old tick cannot enumerate the new session.
	close(emitter.release)
	select {
	case <-oldDone:
	case <-time.After(time.Second):
		t.Fatal("canceled watcher did not exit after emitter returned")
	}
	a.callback([]byte{0x90, 60, 100}, 1)
	c.callback([]byte{0x90, 61, 100}, 2)
	scout.Stop()
	events := emitter.EventsByName("connected_devices")
	if len(events) != 2 || !reflect.DeepEqual(events[1].Data[0], map[string]bool{"C": true}) {
		t.Fatalf("old queued topology crossed restart: %+v", events)
	}
	if messages := scout.DataStore.GetAllMessages(); len(messages) != 1 || messages[0].DeviceID != "C" {
		t.Fatalf("old callback crossed restart: %+v", messages)
	}
}

func TestScoutShutdownDoesNotCloseBorrowedPorts(t *testing.T) {
	in := &lifecycleInput{readerInput: readerInput{name: "borrowed input", open: true}}
	out := &lifecycleOutput{name: "borrowed output", open: true}
	scout := NewScout(&MockEventEmitter{})
	scout.Driver = &lifecycleDriver{ins: []drivers.In{in}, outs: []drivers.Out{out}}
	scout.watchTicks = make(chan time.Time)
	if err := scout.Start(); err != nil {
		t.Fatal(err)
	}
	scout.Stop()
	scout.Stop()
	if !in.open || !out.open || in.opens != 0 || in.closes != 0 || in.stops != 0 || out.closes != 0 {
		t.Fatal("Scout touched another owner's handles/listener")
	}
}

func TestScoutVirtualAndSpyListenFailuresReleaseCreatedPorts(t *testing.T) {
	for _, spy := range []bool{false, true} {
		t.Run(fmt.Sprint("spy=", spy), func(t *testing.T) {
			failure := errors.New("listen failed")
			in := &lifecycleInput{readerInput: readerInput{listenErr: failure}}
			out := &lifecycleOutput{name: "fixture"}
			scout, _ := captureScout(t)
			scout.Driver = &lifecycleDriver{virtualIn: in, outs: []drivers.Out{out}}
			var err error
			if spy {
				err = scout.SpyOnOutput("fixture")
			} else {
				err = scout.EnableVirtualDestination()
			}
			if !errors.Is(err, failure) {
				t.Fatalf("listen error = %v", err)
			}
			if in.open || in.closes != 1 || out.open || scout.IsVirtualDestinationEnabled() || len(scout.GetSpyingOutputs()) != 0 {
				t.Fatal("partial setup leaked resources or reported enabled")
			}
		})
	}
}

type blockedResourceInfoEmitter struct {
	MockEventEmitter
	prefix           string
	entered, release chan struct{}
	once             sync.Once
}

func (e *blockedResourceInfoEmitter) LogInfo(message string) {
	if strings.HasPrefix(message, e.prefix) {
		e.once.Do(func() { close(e.entered); <-e.release })
	}
	e.MockEventEmitter.LogInfo(message)
}
func TestScoutSupersededResourceNoticesAreDiscarded(t *testing.T) {
	for _, kind := range []string{"destination", "output", "spy"} {
		for _, terminal := range []string{"disable", "restart"} {
			t.Run(kind+"/"+terminal, func(t *testing.T) {
				emitter := &blockedResourceInfoEmitter{entered: make(chan struct{}), release: make(chan struct{})}
				scout := NewScout(emitter)
				scout.Driver = &lifecycleDriver{virtualIn: &lifecycleInput{}, virtualOut: &lifecycleOutput{}, outs: []drivers.Out{&lifecycleOutput{name: "fixture"}}}
				scout.watchTicks = make(chan time.Time)
				if err := scout.Start(); err != nil {
					t.Fatal(err)
				}
				defer scout.Stop()
				var enable func() error
				var disable func()
				var event string
				switch kind {
				case "destination":
					emitter.prefix = "Virtual MIDI destination enabled"
					enable = scout.EnableVirtualDestination
					disable = scout.DisableVirtualDestination
					event = "virtual_enabled"
				case "output":
					emitter.prefix = "Virtual MIDI output enabled"
					enable = scout.EnableVirtualOutput
					disable = scout.DisableVirtualOutput
					event = "virtual_output_enabled"
				case "spy":
					emitter.prefix = "Started spying"
					enable = func() error { return scout.SpyOnOutput("fixture") }
					disable = func() { scout.UnspyOutput("fixture") }
					event = "spy_started"
				}
				enabled := make(chan error, 1)
				go func() { enabled <- enable() }()
				select {
				case <-emitter.entered:
				case <-time.After(time.Second):
					t.Fatal("enable did not reach notification")
				}
				if terminal == "restart" {
					scout.Stop()
					if err := scout.Start(); err != nil {
						t.Fatal(err)
					}
				} else {
					disable()
				}
				close(emitter.release)
				if err := <-enabled; err != nil {
					t.Fatal(err)
				}
				events := emitter.EventsByName(event)
				want := 1
				if kind == "spy" {
					want = 0
				}
				if len(events) != want || (want == 1 && events[0].Data[0] != false) {
					t.Fatalf("superseded enabled notice escaped: %+v", events)
				}
			})
		}
	}
}

func TestScoutSupersededDisableNoticesAreDiscarded(t *testing.T) {
	for _, kind := range []string{"destination", "output", "spy"} {
		for _, restart := range []bool{false, true} {
			t.Run(fmt.Sprint(kind, "/restart=", restart), func(t *testing.T) {
				emitter := &blockedResourceInfoEmitter{entered: make(chan struct{}), release: make(chan struct{})}
				scout := NewScout(emitter)
				scout.Driver = &lifecycleDriver{virtualIn: &lifecycleInput{}, virtualOut: &lifecycleOutput{}, outs: []drivers.Out{&lifecycleOutput{name: "fixture"}}}
				scout.watchTicks = make(chan time.Time)
				if err := scout.Start(); err != nil {
					t.Fatal(err)
				}
				defer scout.Stop()
				var enable func() error
				var disable func()
				var event string
				switch kind {
				case "destination":
					emitter.prefix = "Virtual MIDI destination disabled"
					enable = scout.EnableVirtualDestination
					disable = scout.DisableVirtualDestination
					event = "virtual_enabled"
				case "output":
					emitter.prefix = "Virtual MIDI output disabled"
					enable = scout.EnableVirtualOutput
					disable = scout.DisableVirtualOutput
					event = "virtual_output_enabled"
				case "spy":
					emitter.prefix = "Stopped spying"
					enable = func() error { return scout.SpyOnOutput("fixture") }
					disable = func() { scout.UnspyOutput("fixture") }
					event = "spy_stopped"
				}
				if err := enable(); err != nil {
					t.Fatal(err)
				}
				disabled := make(chan struct{})
				go func() { disable(); close(disabled) }()
				select {
				case <-emitter.entered:
				case <-time.After(time.Second):
					t.Fatal("disable did not reach notification")
				}
				if restart {
					scout.Stop()
					if err := scout.Start(); err != nil {
						t.Fatal(err)
					}
				}
				if err := enable(); err != nil {
					t.Fatal(err)
				}
				close(emitter.release)
				<-disabled
				events := emitter.EventsByName(event)
				want := 2
				if kind == "spy" {
					want = 0
				}
				if len(events) != want {
					t.Fatalf("superseded disabled notice escaped: %+v", events)
				}
				for _, event := range events {
					if event.Data[0] != true {
						t.Fatalf("superseded disabled notice escaped: %+v", event)
					}
				}
			})
		}
	}
}

type blockedResourceStateEmitter struct {
	MockEventEmitter
	entered, release chan struct{}
}

func (e *blockedResourceStateEmitter) Emit(name string, data ...any) {
	if name == "virtual_output_enabled" && data[0] == true {
		close(e.entered)
		<-e.release
	}
	e.MockEventEmitter.Emit(name, data...)
}
func TestScoutAlreadyAdmittedResourceNotificationDoesNotBlockShutdown(t *testing.T) {
	emitter := &blockedResourceStateEmitter{entered: make(chan struct{}), release: make(chan struct{})}
	scout := NewScout(emitter)
	scout.Driver = &lifecycleDriver{virtualOut: &lifecycleOutput{}}
	enabled := make(chan error, 1)
	go func() { enabled <- scout.EnableVirtualOutput() }()
	select {
	case <-emitter.entered:
	case <-time.After(time.Second):
		t.Fatal("state notification did not enter Emit")
	}
	stopped := make(chan struct{})
	go func() { scout.Stop(); close(stopped) }()
	select {
	case <-stopped:
	case <-time.After(time.Second):
		t.Fatal("Stop waited on an already-admitted notification")
	}
	if scout.IsVirtualOutputEnabled() {
		t.Fatal("shutdown retained output")
	}
	close(emitter.release)
	if err := <-enabled; err != nil {
		t.Fatal(err)
	}
	// Unlike blocked pre-dispatch logging, an Emit already entered may finish late.
	events := emitter.EventsByName("virtual_output_enabled")
	if len(events) != 2 || events[0].Data[0] != false || events[1].Data[0] != true {
		t.Fatalf("non-draining notification contract changed: %+v", events)
	}
}

type initialTopologyEmitter struct {
	blockedResourceInfoEmitter
	replacement chan struct{}
}

func (e *initialTopologyEmitter) Emit(name string, data ...any) {
	e.MockEventEmitter.Emit(name, data...)
	if name == "connected_devices" && data[0].(map[string]bool)["B"] {
		e.replacement <- struct{}{}
	}
}
func TestScoutInitialTopologyCannotReviveAfterWatcherReplacement(t *testing.T) {
	a := &lifecycleInput{readerInput: readerInput{name: "A"}}
	b := &lifecycleInput{readerInput: readerInput{name: "B"}}
	emitter := &initialTopologyEmitter{
		blockedResourceInfoEmitter: blockedResourceInfoEmitter{prefix: "Device connected: A", entered: make(chan struct{}), release: make(chan struct{})},
		replacement:                make(chan struct{}, 4),
	}
	scout := NewScout(emitter)
	scout.Driver = &steppedDriver{steps: []topologyStep{{ins: []drivers.In{a}}, {ins: []drivers.In{b}}, {ins: []drivers.In{b}}, {ins: []drivers.In{b}}}}
	ticks := make(chan time.Time)
	scout.watchTicks = ticks
	started := make(chan error, 1)
	go func() { started <- scout.Start() }()
	select {
	case <-emitter.entered:
	case <-time.After(time.Second):
		t.Fatal("initial topology did not reach logging")
	}
	ticks <- time.Now()
	select {
	case <-emitter.replacement:
	case <-time.After(time.Second):
		t.Fatal("watcher replacement did not arrive")
	}
	close(emitter.release)
	if err := <-started; err != nil {
		t.Fatal(err)
	}
	ticks <- time.Now()
	ticks <- time.Now() // The previous unchanged poll completed before this tick was accepted.
	scout.Stop()
	events := emitter.EventsByName("connected_devices")
	if len(events) != 1 || !reflect.DeepEqual(events[0].Data[0], map[string]bool{"B": true}) {
		t.Fatalf("initial topology revived after replacement: %+v", events)
	}
	snapshot := scout.GetConnectedDevices()
	if len(snapshot) != 1 || snapshot[0].Name != "B" {
		t.Fatalf("delivered topology and snapshot disagree: %+v", snapshot)
	}
	if a.closes != 1 || b.opens != 1 {
		t.Fatal("replacement ownership changed")
	}
}
