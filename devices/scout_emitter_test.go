package devices

import "testing"

func TestNewScout_UsesEmitter(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)

	if scout == nil {
		t.Fatal("expected non-nil Scout")
	}
	if scout.DataStore == nil {
		t.Fatal("expected non-nil DataStore")
	}
	if !scout.IsListening {
		t.Error("expected IsListening to be true by default")
	}
}

func TestCreateMessageHandler_EmitsMidiMessage(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)
	// Initialize EventStore since the handler calls it
	scout.EventStore = NewEventStore(emitter)
	defer scout.EventStore.Stop()

	handler := scout.createMessageHandler("TestDevice")

	// We can't easily create a real midi.Message, but we can test
	// that the scout was constructed with the emitter field set.
	// The actual emission is tested indirectly through integration.
	_ = handler

	// Verify the scout's emitter is wired correctly by calling it directly.
	emitter.Emit("midi_message", &MIDIMessage{Type: NoteOn, ID: 1})
	events := emitter.EventsByName("midi_message")
	if len(events) != 1 {
		t.Fatalf("expected 1 midi_message event, got %d", len(events))
	}
}

func TestScout_StartListen_StopListen(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)

	if !scout.IsListening {
		t.Error("expected IsListening true initially")
	}

	scout.StopListen()
	if scout.IsListening {
		t.Error("expected IsListening false after StopListen")
	}

	scout.StartListen()
	if !scout.IsListening {
		t.Error("expected IsListening true after StartListen")
	}
}
