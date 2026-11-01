package devices

import (
	"reflect"
	"testing"

	"gitlab.com/gomidi/midi/v2"
)

type profileStreamEmitter struct {
	streamCounter
	recorder *ProfileRecorder
}

func (e *profileStreamEmitter) MIDIAdmission() func(*MIDIMessage) {
	count := e.streamCounter.MIDIAdmission()
	return func(message *MIDIMessage) { count(message); e.recorder.ProcessMessage(*message) }
}

// Recording receives every admitted packet, not the reduced event visualization.
// Output is a byte sink, never an OS or physical MIDI destination.
func TestBoundedStreamPreservesProfileCaptureSaveAndSend(t *testing.T) {
	emitter := &profileStreamEmitter{streamCounter: streamCounter{seen: make([]bool, 12001)}, recorder: NewProfileRecorder("Fixture")}
	scout := NewScout(emitter)
	scout.EventStore = NewEventStore(emitter)
	defer scout.EventStore.Stop()
	handler := scout.createMessageHandler("Fixture")
	for id := 1; id <= 12000; id++ {
		value := byte(64)
		if id == 2 {
			value = 1
		}
		if id == 4 {
			value = 127
		}
		if id == 12000 {
			value = 42
		}
		handler(midi.Message{0xB0, 7, value}, int32(id))
	}
	scout.EventStore.ClearEvents()
	if emitter.admitted != 12000 || emitter.emitted != 12000 || emitter.members != 5000 || emitter.samples > 100 {
		t.Fatalf("unexpected capture/projection: admitted=%d emitted=%d members=%d samples=%d", emitter.admitted, emitter.emitted, emitter.members, emitter.samples)
	}
	profile := emitter.recorder.BuildProfile("Full fidelity")
	store := NewProfileStore(t.TempDir())
	if err := store.SaveProfile(profile); err != nil {
		t.Fatal(err)
	}
	loaded, err := store.GetProfile(profile.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(loaded.Controls) != 1 {
		t.Fatalf("controls: %+v", loaded.Controls)
	}
	control := loaded.Controls[0]
	if control.ControlType != ControlTypeCC || control.Channel != 1 || control.Number != 7 || control.DefaultValue != 64 || control.MinValue != 1 || control.MaxValue != 127 {
		t.Fatalf("profile changed: %+v", control)
	}
	output := &heldOutput{}
	scout.Driver = &heldDriver{output: output}
	if err := scout.EnableVirtualOutput(); err != nil {
		t.Fatal(err)
	}
	defer scout.DisableVirtualOutput()
	for _, value := range []int{control.DefaultValue, control.MinValue, control.MaxValue, 42} {
		if err := scout.SendControlChange(uint8(control.Channel), uint8(control.Number), uint8(value)); err != nil {
			t.Fatal(err)
		}
	}
	if !reflect.DeepEqual(output.packets, [][]byte{{0xB0, 7, 64}, {0xB0, 7, 1}, {0xB0, 7, 127}, {0xB0, 7, 42}}) {
		t.Fatalf("output bytes changed: %v", output.packets)
	}
}
