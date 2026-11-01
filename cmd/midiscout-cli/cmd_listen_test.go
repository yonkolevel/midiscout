package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"midiscout/devices"
	"strings"
	"sync"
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

func TestFilteredEmitterConcurrentAdmission(t *testing.T) {
	for _, max := range []int{10, 0} {
		t.Run(fmt.Sprint(max), func(t *testing.T) {
			var stdout, stderr bytes.Buffer
			fe := &FilteredEmitter{inner: NewCLIEventEmitter(&stdout, &stderr), filter: &CLIFilter{MessageType: "NoteOn", Channel: 2, Device: "Keys"}}
			fe.SetMaxMessages(max)
			done := fe.Done()
			var wg sync.WaitGroup
			for i := 0; i < 100; i++ {
				wg.Add(1)
				go func(id int) {
					defer wg.Done()
					for _, msg := range []devices.MIDIMessage{
						{Type: devices.NoteOff, Channel: 2, DeviceID: "Keys"},
						{Type: devices.NoteOn, Channel: 1, DeviceID: "Keys"},
						{Type: devices.NoteOn, Channel: 2, DeviceID: "Other"},
						{Type: devices.NoteOn, Channel: 2, DeviceID: "Keys", ID: id},
					} {
						fe.Emit("midi_message", &msg)
					}
				}(i)
			}
			wg.Wait()
			want := 10
			if max == 0 {
				want = 100
			}
			dec := json.NewDecoder(&stdout)
			ids := map[int]bool{}
			for dec.More() {
				var row struct {
					Event string
					Data  devices.MIDIMessage
				}
				if err := dec.Decode(&row); err != nil {
					t.Fatal(err)
				}
				if row.Event != "midi_message" || row.Data.Channel != 2 || row.Data.DeviceID != "Keys" || row.Data.Type != devices.NoteOn || ids[row.Data.ID] {
					t.Fatalf("invalid row: %+v", row)
				}
				ids[row.Data.ID] = true
			}
			if len(ids) != want {
				t.Fatalf("admitted %d; want %d", len(ids), want)
			}
			if fe.Done() != done {
				t.Fatal("completion channel changed")
			}
			select {
			case <-done:
				if max == 0 {
					t.Fatal("unlimited completed")
				}
			default:
				if max != 0 {
					t.Fatal("limit did not complete")
				}
			}
		})
	}
}

func TestFilteredEmitterRepeatedStopRejectsLateCallbacks(t *testing.T) {
	var stdout, stderr bytes.Buffer
	f := &FilteredEmitter{inner: NewCLIEventEmitter(&stdout, &stderr), filter: &CLIFilter{}}
	done := f.Done()
	f.Stop()
	f.Stop()
	f.SetMaxMessages(10)
	f.Emit("midi_message", &devices.MIDIMessage{Type: devices.NoteOn})
	f.Emit("connected_devices", map[string]bool{})
	if stdout.Len() != 0 {
		t.Fatal("late output after stop")
	}
	if f.Done() != done {
		t.Fatal("completion reset")
	}
	select {
	case <-done:
	default:
		t.Fatal("stop did not complete")
	}
}
