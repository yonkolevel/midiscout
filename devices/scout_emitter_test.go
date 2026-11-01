package devices

import (
	"reflect"
	"testing"

	"gitlab.com/gomidi/midi/v2"
)

func TestNewScout_UsesEmitter(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)

	if scout == nil {
		t.Fatal("expected non-nil Scout")
	}
	if scout.DataStore == nil {
		t.Fatal("expected non-nil DataStore")
	}
	if !scout.IsListening() {
		t.Error("expected IsListening to be true by default")
	}
}

func TestCreateMessageHandler_EmitsMidiMessage(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)
	scout.EventStore = NewEventStore(emitter)
	t.Cleanup(scout.EventStore.Stop)

	handler := scout.createMessageHandler("TestDevice")
	// Real MIDI packets enter the same callback used by virtual inputs and spies.
	handler(midi.Message{0x91, 60, 100}, 123)
	handler(midi.Message{0x81, 60, 64}, 456)

	events := emitter.EventsByName("midi_message")
	if len(events) != 2 {
		t.Fatalf("expected 2 midi_message events, got %d", len(events))
	}
	stored := scout.DataStore.GetAllMessages()
	if len(stored) != 2 {
		t.Fatalf("expected 2 stored messages, got %d", len(stored))
	}
	for i, want := range []MIDIMessage{
		{Type: NoteOn, Channel: 2, Note: 60, Velocity: 100, DeviceID: "TestDevice", Timestamp: 123},
		// Preserve the established normalized NoteOff velocity contract.
		{Type: NoteOff, Channel: 2, Note: 60, Velocity: 0, DeviceID: "TestDevice", Timestamp: 456},
	} {
		got, ok := events[i].Data[0].(*MIDIMessage)
		if !ok {
			t.Fatalf("expected *MIDIMessage, got %T", events[i].Data[0])
		}
		if got.ID <= 0 || (i > 0 && got.ID == stored[i-1].ID) {
			t.Fatalf("expected distinct positive message IDs, got %d", got.ID)
		}
		if !reflect.DeepEqual(*got, stored[i]) {
			t.Fatalf("emitted message differs from stored message: %+v / %+v", got, stored[i])
		}
		normalized := *got
		normalized.ID = 0
		normalized.OriginalPacket = ""
		if !reflect.DeepEqual(normalized, want) {
			t.Errorf("decoded message: got %+v, want %+v", normalized, want)
		}
	}
	if len(emitter.EventsByName("midi_event_start")) != 1 || len(emitter.EventsByName("midi_event_end")) != 1 {
		t.Fatal("expected real EventStore note start/end correlation")
	}
}

func TestCreateMessageHandler_PausedAndUnknownPacketsAreNotCaptured(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)
	scout.EventStore = NewEventStore(emitter)
	t.Cleanup(scout.EventStore.Stop)
	handler := scout.createMessageHandler("TestDevice")

	scout.StopListen()
	handler(midi.Message{0x90, 60, 100}, 123)
	scout.StartListen()
	handler(midi.Message{0xF4}, 124) // Undefined system status
	if len(scout.DataStore.GetAllMessages()) != 0 || len(emitter.EventsByName("midi_message")) != 0 {
		t.Fatal("paused and unknown packets must not be stored or emitted")
	}
	handler(midi.Message{0x90, 60, 100}, 125)
	if len(scout.DataStore.GetAllMessages()) != 1 || len(emitter.EventsByName("midi_message")) != 1 {
		t.Fatal("resumed capture must reach store and emitter")
	}
}

func TestScout_StartListen_StopListen(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)

	if !scout.IsListening() {
		t.Error("expected IsListening true initially")
	}

	scout.StopListen()
	if scout.IsListening() {
		t.Error("expected IsListening false after StopListen")
	}

	scout.StartListen()
	if !scout.IsListening() {
		t.Error("expected IsListening true after StartListen")
	}
}
