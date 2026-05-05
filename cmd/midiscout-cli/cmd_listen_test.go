package main

import (
	"bytes"
	"encoding/json"
	"midiscout/devices"
	"strings"
	"testing"
)

func TestFilteredEmitter_FiltersMessages(t *testing.T) {
	var stdout bytes.Buffer
	var stderr bytes.Buffer
	inner := NewCLIEventEmitter(&stdout, &stderr)

	filter := &CLIFilter{MessageType: "NoteOn"}
	fe := &FilteredEmitter{inner: inner, filter: filter}

	// Should pass through NoteOn
	fe.Emit("midi_message", &devices.MIDIMessage{Type: devices.NoteOn, ID: 1, Channel: 1})
	// Should be filtered out (NoteOff)
	fe.Emit("midi_message", &devices.MIDIMessage{Type: devices.NoteOff, ID: 2, Channel: 1})

	lines := strings.Split(strings.TrimSpace(stdout.String()), "\n")
	if len(lines) != 1 {
		t.Fatalf("expected 1 line (NoteOn only), got %d: %v", len(lines), lines)
	}
}

func TestFilteredEmitter_PassesThroughNonMessageEvents(t *testing.T) {
	var stdout bytes.Buffer
	var stderr bytes.Buffer
	inner := NewCLIEventEmitter(&stdout, &stderr)

	filter := &CLIFilter{MessageType: "NoteOn"}
	fe := &FilteredEmitter{inner: inner, filter: filter}

	// Non-message events should always pass through
	fe.Emit("connected_devices", map[string]bool{"Device1": true})

	lines := strings.Split(strings.TrimSpace(stdout.String()), "\n")
	if len(lines) != 1 {
		t.Fatalf("expected 1 line, got %d", len(lines))
	}
}

func TestFilteredEmitter_MaxMessages(t *testing.T) {
	var stdout bytes.Buffer
	var stderr bytes.Buffer
	inner := NewCLIEventEmitter(&stdout, &stderr)

	filter := &CLIFilter{}
	fe := &FilteredEmitter{inner: inner, filter: filter}
	fe.SetMaxMessages(2)

	fe.Emit("midi_message", &devices.MIDIMessage{Type: devices.NoteOn, ID: 1, Channel: 1})
	fe.Emit("midi_message", &devices.MIDIMessage{Type: devices.NoteOn, ID: 2, Channel: 1})

	// Done channel should be closed
	select {
	case <-fe.Done():
		// Good
	default:
		t.Error("expected Done channel to be closed after max messages reached")
	}

	lines := strings.Split(strings.TrimSpace(stdout.String()), "\n")
	if len(lines) != 2 {
		t.Fatalf("expected 2 lines, got %d", len(lines))
	}
}

func TestFilteredEmitter_DoneNeverFiresWithoutMax(t *testing.T) {
	var stdout bytes.Buffer
	var stderr bytes.Buffer
	inner := NewCLIEventEmitter(&stdout, &stderr)

	filter := &CLIFilter{}
	fe := &FilteredEmitter{inner: inner, filter: filter}

	select {
	case <-fe.Done():
		t.Error("expected Done channel to never fire without max")
	default:
		// Good
	}
}

func TestFilteredEmitter_LogMethodsDelegateToInner(t *testing.T) {
	var stdout bytes.Buffer
	var stderr bytes.Buffer
	inner := NewCLIEventEmitter(&stdout, &stderr)

	filter := &CLIFilter{}
	fe := &FilteredEmitter{inner: inner, filter: filter}

	fe.LogError("err msg")
	fe.LogInfo("info msg")

	lines := strings.Split(strings.TrimSpace(stderr.String()), "\n")
	if len(lines) != 2 {
		t.Fatalf("expected 2 stderr lines, got %d", len(lines))
	}

	var entry struct {
		Level   string `json:"level"`
		Message string `json:"message"`
	}
	json.Unmarshal([]byte(lines[0]), &entry)
	if entry.Level != "error" || entry.Message != "err msg" {
		t.Errorf("unexpected error entry: %+v", entry)
	}
}
