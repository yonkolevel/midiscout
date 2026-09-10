package main

import (
	"context"
	"fmt"
	"os"
	"testing"
	"time"

	"gitlab.com/gomidi/midi/v2/drivers"
	rtmidi "gitlab.com/gomidi/midi/v2/drivers/rtmididrv"
	"midiscout/devices"
)

// Run explicitly on a host supporting OS virtual MIDI:
// MIDISCOUT_MIDI_SMOKE=1 go test -race -count=2 -run '^TestNativeRecordingCaptureOwnership$' .
//
// The ONLY input exposed to Scout is the uniquely named OS virtual source
// created below. All sends use that directly owned output handle, never an
// enumerated physical destination. Wails delivery is an in-memory sink: this
// proves native MIDI/App recording, NOT native desktop rendering or signing.
type ownedRecordingDriver struct {
	*rtmidi.Driver
	name string
}

func (d *ownedRecordingDriver) Ins() ([]drivers.In, error) {
	ins, err := d.Driver.Ins()
	if err != nil {
		return nil, err
	}
	owned := make([]drivers.In, 0, 1)
	for _, input := range ins {
		if input.String() == d.name {
			owned = append(owned, input)
		}
	}
	return owned, nil
}
func (*ownedRecordingDriver) Outs() ([]drivers.Out, error) { return nil, nil }

type nativeRecordingEmitter struct{ *WailsEventEmitter }

func (nativeRecordingEmitter) LogInfo(string)  {}
func (nativeRecordingEmitter) LogError(string) {}

func TestNativeRecordingCaptureOwnership(t *testing.T) {
	if os.Getenv("MIDISCOUT_MIDI_SMOKE") != "1" {
		t.Skip("owned OS virtual MIDI opt-in required")
	}
	drv, err := rtmidi.New()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := drv.Close(); err != nil {
			t.Error(err)
		}
	})
	name := fmt.Sprintf("MIDIScout U5 owned %d %d", os.Getpid(), time.Now().UnixNano())
	sender, err := drv.OpenVirtualOut(name)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := sender.Close(); err != nil {
			t.Error(err)
		}
	})
	onlyOwned := &ownedRecordingDriver{Driver: drv, name: name}
	deadline := time.Now().Add(3 * time.Second)
	for {
		ins, err := onlyOwned.Ins()
		if err != nil {
			t.Fatal(err)
		}
		if len(ins) == 1 {
			break
		}
		if len(ins) > 1 {
			t.Fatal("ambiguous owned virtual source; refusing to listen")
		}
		if time.Now().After(deadline) {
			t.Fatal("owned virtual source did not appear")
		}
		time.Sleep(10 * time.Millisecond)
	}
	ready := make(chan struct{}, 32)
	received := make(chan int, 16)
	app := NewApp()
	app.emitter = &WailsEventEmitter{emitEvent: func(_ context.Context, event string, data ...any) {
		if event != "midi_message" {
			return
		}
		// GUI projection wraps the normalized packet; no private Go side channel.
		message, ok := data[0].(struct {
			*devices.MIDIMessage
			ExactHex string `json:"ExactHex,omitempty"`
		})
		if !ok {
			return
		}
		if message.Type == devices.TuneRequest {
			select {
			case ready <- struct{}{}:
			default:
			}
		}
		if message.Type == devices.ControlChange {
			received <- message.Velocity
		}
	}}
	app.scout = devices.NewScout(nativeRecordingEmitter{app.emitter})
	app.scout.Driver = onlyOwned
	app.profileStore = devices.NewProfileStore(t.TempDir())
	t.Cleanup(func() { app.shutdown(context.Background()) })
	if _, err := app.RetryCaptureStartup(); err != nil {
		t.Fatal(err)
	}
	// Native callback installation is asynchronous; readiness probes are not
	// asserted workload messages, and no asserted control is ever retried.
	deadline = time.Now().Add(3 * time.Second)
readyLoop:
	for {
		if err := sender.Send([]byte{0xF6}); err != nil {
			t.Fatal(err)
		}
		select {
		case <-ready:
			break readyLoop
		case <-time.After(10 * time.Millisecond):
			if time.Now().After(deadline) {
				t.Fatal("native callback did not become ready")
			}
		}
	}
	app.scout.DataStore.ClearAllMessages()
	sendControl := func(value byte) {
		t.Helper()
		if err := sender.Send([]byte{0xB0, 1, value}); err != nil {
			t.Fatal(err)
		}
		select {
		case got := <-received:
			if got != int(value) {
				t.Fatalf("native control = %d, want %d", got, value)
			}
		case <-time.After(3 * time.Second):
			t.Fatalf("native control %d was not emitted", value)
		}
	}
	for _, prior := range []bool{false, true} {
		if _, err := app.SetCapture(prior); err != nil {
			t.Fatal(err)
		}
		state, err := app.BeginRecordingProfile(name)
		if err != nil || !state.Recording || !state.Capturing {
			t.Fatalf("start: %+v %v", state, err)
		}
		sendControl(10)
		sendControl(120)
		controls := app.StopRecordingSession(state.RecordingSession)
		if len(controls) != 1 || controls[0].Number != 1 || controls[0].MinValue != 10 || controls[0].MaxValue != 120 {
			t.Fatalf("native recording lost its control/range: %+v", controls)
		}
		stopped := app.GetCaptureState()
		if stopped.Recording || stopped.Capturing != prior {
			t.Fatalf("prior capture %v not restored: %+v", prior, stopped)
		}
		app.StopRecordingSession(state.RecordingSession)
		if app.GetCaptureState().Revision != stopped.Revision {
			t.Fatal("duplicate stop restored again")
		}
		t.Logf("native App recording restored Capturing=%v and retained CC1 range 10..120", prior)
	}
	if _, err := app.SetCapture(false); err != nil {
		t.Fatal(err)
	}
	if _, err := app.BeginRecordingProfile(name); err != nil {
		t.Fatal(err)
	}
	sendControl(64)
	if err := sender.Close(); err != nil {
		t.Fatal(err)
	}
	deadline = time.Now().Add(3 * time.Second)
	for app.IsRecording() && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	lost := app.GetCaptureState()
	if lost.Recording || lost.Capturing || lost.RecordingError == "" || len(lost.RecordedControls) != 1 || lost.RecordedControls[0].MinValue != 64 {
		t.Fatalf("native owned source loss did not terminate/preserve/restore: %+v", lost)
	}
	t.Log("native owned-source disappearance ended recording, restored Paused and retained its control")
}
