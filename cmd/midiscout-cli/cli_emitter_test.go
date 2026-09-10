package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"midiscout/devices"
	"strings"
	"sync"
	"testing"
)

func TestCLIEventEmitter_EmitWritesJSONL(t *testing.T) {
	var stdout bytes.Buffer
	var stderr bytes.Buffer
	emitter := NewCLIEventEmitter(&stdout, &stderr)

	msg := devices.MIDIMessage{
		Type:     devices.NoteOn,
		Channel:  1,
		DeviceID: "TestDevice",
		Note:     60,
		Velocity: 100,
		ID:       1,
	}
	emitter.Emit("midi_message", &msg)

	line := strings.TrimSpace(stdout.String())
	var envelope struct {
		Event string          `json:"event"`
		Data  json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal([]byte(line), &envelope); err != nil {
		t.Fatalf("invalid JSON: %v\nline: %s", err, line)
	}
	if envelope.Event != "midi_message" {
		t.Errorf("expected event 'midi_message', got %q", envelope.Event)
	}
}

func TestCLIEventEmitter_EmitMultipleData(t *testing.T) {
	var stdout bytes.Buffer
	var stderr bytes.Buffer
	emitter := NewCLIEventEmitter(&stdout, &stderr)

	emitter.Emit("connected_devices", map[string]bool{"Device1": true})

	line := strings.TrimSpace(stdout.String())
	var envelope struct {
		Event string          `json:"event"`
		Data  json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal([]byte(line), &envelope); err != nil {
		t.Fatalf("invalid JSON: %v\nline: %s", err, line)
	}
	if envelope.Event != "connected_devices" {
		t.Errorf("expected event 'connected_devices', got %q", envelope.Event)
	}
}

func TestCLIEventEmitter_LogErrorWritesToStderr(t *testing.T) {
	var stdout bytes.Buffer
	var stderr bytes.Buffer
	emitter := NewCLIEventEmitter(&stdout, &stderr)

	emitter.LogError("something went wrong")

	if stdout.Len() != 0 {
		t.Error("expected no stdout output for LogError")
	}

	line := strings.TrimSpace(stderr.String())
	var logEntry struct {
		Level   string `json:"level"`
		Message string `json:"message"`
	}
	if err := json.Unmarshal([]byte(line), &logEntry); err != nil {
		t.Fatalf("invalid JSON: %v\nline: %s", err, line)
	}
	if logEntry.Level != "error" {
		t.Errorf("expected level 'error', got %q", logEntry.Level)
	}
	if logEntry.Message != "something went wrong" {
		t.Errorf("expected message 'something went wrong', got %q", logEntry.Message)
	}
}

func TestCLIEventEmitter_LogInfoWritesToStderr(t *testing.T) {
	var stdout bytes.Buffer
	var stderr bytes.Buffer
	emitter := NewCLIEventEmitter(&stdout, &stderr)

	emitter.LogInfo("device connected")

	if stdout.Len() != 0 {
		t.Error("expected no stdout output for LogInfo")
	}

	line := strings.TrimSpace(stderr.String())
	var logEntry struct {
		Level   string `json:"level"`
		Message string `json:"message"`
	}
	if err := json.Unmarshal([]byte(line), &logEntry); err != nil {
		t.Fatalf("invalid JSON: %v\nline: %s", err, line)
	}
	if logEntry.Level != "info" {
		t.Errorf("expected level 'info', got %q", logEntry.Level)
	}
}

func TestCLIEventEmitter_ConcurrentEmit(t *testing.T) {
	var stdout bytes.Buffer
	var stderr bytes.Buffer
	emitter := NewCLIEventEmitter(&stdout, &stderr)

	var wg sync.WaitGroup
	const n = 100
	wg.Add(n)
	for i := 0; i < n; i++ {
		go func(id int) {
			defer wg.Done()
			emitter.Emit("midi_message", &devices.MIDIMessage{ID: id, Type: devices.NoteOn})
		}(i)
	}
	wg.Wait()

	lines := strings.Split(strings.TrimSpace(stdout.String()), "\n")
	if len(lines) != n {
		t.Fatalf("expected %d lines, got %d", n, len(lines))
	}

	// Every line should be valid JSON
	for i, line := range lines {
		var envelope struct {
			Event string          `json:"event"`
			Data  json.RawMessage `json:"data"`
		}
		if err := json.Unmarshal([]byte(line), &envelope); err != nil {
			t.Errorf("line %d invalid JSON: %v\nline: %s", i, err, line)
		}
	}
}

// Verify CLIEventEmitter satisfies EventEmitter at compile time.
var _ devices.EventEmitter = (*CLIEventEmitter)(nil)

func TestCLIEventEmitterOriginalPacketDoesNotChangeJSONL(t *testing.T) {
	var stdout, stderr bytes.Buffer
	emitter := NewCLIEventEmitter(&stdout, &stderr)
	msg := devices.MIDIMessage{Type: devices.NoteOff, Channel: 1, DeviceID: "Input", Note: 60, ID: 1, Timestamp: 123, OriginalPacket: string([]byte{0x80, 0x3C, 0x45})}
	emitter.Emit("midi_message", &msg)
	const want = "{\"event\":\"midi_message\",\"data\":{\"Type\":\"NoteOff\",\"Channel\":1,\"DeviceID\":\"Input\",\"Note\":60,\"Velocity\":0,\"ID\":1,\"Data\":null,\"Value\":0,\"Timestamp\":123}}\n"
	if stdout.String() != want || stderr.Len() != 0 {
		t.Fatalf("CLI contract changed: stdout=%q stderr=%q", stdout.String(), stderr.String())
	}
}

func TestCLIEventEmitterPreservesGroupedEndJSON(t *testing.T) {
	var stdout, stderr bytes.Buffer
	store := devices.NewEventStore(NewCLIEventEmitter(&stdout, &stderr))
	defer store.Stop()
	store.ProcessMessage(devices.MIDIMessage{Type: devices.NoteOn, ID: 1, Timestamp: 100, Velocity: 64})
	store.ProcessMessage(devices.MIDIMessage{Type: devices.Aftertouch, ID: 2, Timestamp: 150, Velocity: 127})
	store.ProcessMessage(devices.MIDIMessage{Type: devices.NoteOff, ID: 3, Timestamp: 200})
	lines := strings.Split(strings.TrimSpace(stdout.String()), "\n")
	want := `{"event":"midi_event_end","data":{"eventId":"Note-0-0--1","endTime":200,"endValue":0,"duration":100}}`
	if len(lines) != 3 || lines[2] != want {
		t.Fatalf("CLI grouped JSON changed: %s", stdout.String())
	}
	if stderr.Len() != 0 {
		t.Fatalf("unexpected stderr: %s", stderr.String())
	}
}

func TestCLIEventEmitterFailureStopsOutput(t *testing.T) {
	for _, failure := range []string{"encoding", "writer", "short write"} {
		t.Run(failure, func(t *testing.T) {
			var stdout, stderr bytes.Buffer
			var writer io.Writer = &stdout
			if failure != "encoding" {
				writer = &failingCLIWriter{short: failure == "short write"}
			}
			e := NewCLIEventEmitter(writer, &stderr)
			if failure == "encoding" {
				e.Emit("bad", make(chan int))
			} else {
				e.Emit("bad", "data")
			}
			e.Emit("must_not_write", "later")
			if stdout.Len() != 0 {
				t.Fatalf("output continued after failure: %s", &stdout)
			}
			var entry logEntry
			if err := json.Unmarshal(bytes.TrimSpace(stderr.Bytes()), &entry); err != nil {
				t.Fatalf("want one structured error: %v; %s", err, &stderr)
			}
			if entry.Level != "error" {
				t.Fatalf("not error: %+v", entry)
			}
		})
	}
}

type failingCLIWriter struct{ short bool }

func (w *failingCLIWriter) Write(p []byte) (int, error) {
	if w.short {
		return len(p) - 1, nil
	}
	return 0, errors.New("writer \"unavailable\"\nfailed")
}
