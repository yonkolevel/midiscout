package devices

import (
	"testing"
	"time"
)

func TestNewEventStore_UsesEmitter(t *testing.T) {
	emitter := &MockEventEmitter{}
	store := NewEventStore(emitter)
	defer store.Stop()

	if store == nil {
		t.Fatal("expected non-nil EventStore")
	}
}

func TestEventStore_NoteOnEmitsStart(t *testing.T) {
	emitter := &MockEventEmitter{}
	store := NewEventStore(emitter)
	defer store.Stop()

	msg := MIDIMessage{
		Type:      NoteOn,
		Channel:   1,
		DeviceID:  "TestDevice",
		Note:      60,
		Velocity:  100,
		ID:        1,
		Timestamp: 1000,
	}
	store.ProcessMessage(msg)

	events := emitter.EventsByName("midi_event_start")
	if len(events) != 1 {
		t.Fatalf("expected 1 midi_event_start event, got %d", len(events))
	}
}

func TestEventStore_AftertouchEmitsUpdate(t *testing.T) {
	emitter := &MockEventEmitter{}
	store := NewEventStore(emitter)
	defer store.Stop()

	// Start a note first
	noteOn := MIDIMessage{
		Type:      NoteOn,
		Channel:   1,
		DeviceID:  "TestDevice",
		Note:      60,
		Velocity:  100,
		ID:        1,
		Timestamp: 1000,
	}
	store.ProcessMessage(noteOn)

	// Send aftertouch update
	aftertouch := MIDIMessage{
		Type:      Aftertouch,
		Channel:   1,
		DeviceID:  "TestDevice",
		Note:      60,
		Velocity:  80,
		ID:        2,
		Timestamp: 1100,
	}
	store.ProcessMessage(aftertouch)

	events := emitter.EventsByName("midi_event_update")
	if len(events) != 1 {
		t.Fatalf("expected 1 midi_event_update event, got %d", len(events))
	}
}

func TestEventStore_NoteOffEmitsEnd(t *testing.T) {
	emitter := &MockEventEmitter{}
	store := NewEventStore(emitter)
	defer store.Stop()

	// Start a note
	noteOn := MIDIMessage{
		Type:      NoteOn,
		Channel:   1,
		DeviceID:  "TestDevice",
		Note:      60,
		Velocity:  100,
		ID:        1,
		Timestamp: 1000,
	}
	store.ProcessMessage(noteOn)

	// End the note
	noteOff := MIDIMessage{
		Type:      NoteOff,
		Channel:   1,
		DeviceID:  "TestDevice",
		Note:      60,
		Velocity:  0,
		ID:        2,
		Timestamp: 1500,
	}
	store.ProcessMessage(noteOff)

	events := emitter.EventsByName("midi_event_end")
	if len(events) != 1 {
		t.Fatalf("expected 1 midi_event_end event, got %d", len(events))
	}
}

func TestEventStore_CCTimeoutEmitsEnd(t *testing.T) {
	emitter := &MockEventEmitter{}
	store := NewEventStore(emitter)
	defer store.Stop()

	// Send CC message
	cc := MIDIMessage{
		Type:      ControlChange,
		Channel:   1,
		DeviceID:  "TestDevice",
		Note:      7, // CC number stored in Note
		Velocity:  64,
		ID:        1,
		Timestamp: int32(time.Now().UnixMilli()),
	}
	store.ProcessMessage(cc)

	// Wait for timeout
	time.Sleep(CCTimeout + 200*time.Millisecond)

	events := emitter.EventsByName("midi_event_end")
	if len(events) < 1 {
		t.Fatalf("expected at least 1 midi_event_end from CC timeout, got %d", len(events))
	}
}
