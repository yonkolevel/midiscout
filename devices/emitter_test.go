package devices

import "testing"

func TestMockEventEmitter_Emit(t *testing.T) {
	m := &MockEventEmitter{}

	m.Emit("midi_message", "hello", 42)

	if len(m.Events) != 1 {
		t.Fatalf("expected 1 event, got %d", len(m.Events))
	}
	if m.Events[0].Name != "midi_message" {
		t.Errorf("expected event name midi_message, got %s", m.Events[0].Name)
	}
	if len(m.Events[0].Data) != 2 {
		t.Fatalf("expected 2 data args, got %d", len(m.Events[0].Data))
	}
}

func TestMockEventEmitter_LogError(t *testing.T) {
	m := &MockEventEmitter{}

	m.LogError("something broke")

	if len(m.Errors) != 1 {
		t.Fatalf("expected 1 error, got %d", len(m.Errors))
	}
	if m.Errors[0] != "something broke" {
		t.Errorf("expected 'something broke', got %q", m.Errors[0])
	}
}

func TestMockEventEmitter_LogInfo(t *testing.T) {
	m := &MockEventEmitter{}

	m.LogInfo("info msg")

	if len(m.Infos) != 1 {
		t.Fatalf("expected 1 info, got %d", len(m.Infos))
	}
	if m.Infos[0] != "info msg" {
		t.Errorf("expected 'info msg', got %q", m.Infos[0])
	}
}

func TestMockEventEmitter_Reset(t *testing.T) {
	m := &MockEventEmitter{}
	m.Emit("a")
	m.LogError("b")
	m.LogInfo("c")

	m.Reset()

	if len(m.Events) != 0 || len(m.Errors) != 0 || len(m.Infos) != 0 {
		t.Error("expected all slices to be empty after Reset")
	}
}

func TestMockEventEmitter_EventsByName(t *testing.T) {
	m := &MockEventEmitter{}
	m.Emit("midi_message", "a")
	m.Emit("connected_devices", "b")
	m.Emit("midi_message", "c")

	msgs := m.EventsByName("midi_message")
	if len(msgs) != 2 {
		t.Fatalf("expected 2 midi_message events, got %d", len(msgs))
	}
}

// Verify MockEventEmitter satisfies EventEmitter at compile time.
var _ EventEmitter = (*MockEventEmitter)(nil)
