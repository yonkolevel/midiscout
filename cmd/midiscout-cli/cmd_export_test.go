package main

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"midiscout/devices"
	"os"
	"sync"
	"testing"
)

func TestCollectingEmitter_CollectsMessages(t *testing.T) {
	var stdout bytes.Buffer
	var stderr bytes.Buffer
	stderrEmitter := NewCLIEventEmitter(&stdout, &stderr)

	filter := &CLIFilter{}
	collector := &CollectingEmitter{
		filter:   filter,
		stderr:   stderrEmitter,
		messages: make([]devices.MIDIMessage, 0),
	}

	collector.Emit("midi_message", &devices.MIDIMessage{Type: devices.NoteOn, ID: 1, Channel: 1})
	collector.Emit("midi_message", &devices.MIDIMessage{Type: devices.NoteOff, ID: 2, Channel: 1})

	msgs := collector.GetMessages()
	if len(msgs) != 2 {
		t.Fatalf("expected 2 messages, got %d", len(msgs))
	}
	if msgs[0].Type != devices.NoteOn {
		t.Errorf("expected first message NoteOn, got %s", msgs[0].Type)
	}
}

func TestCollectingEmitter_FiltersMessages(t *testing.T) {
	var stdout bytes.Buffer
	var stderr bytes.Buffer
	stderrEmitter := NewCLIEventEmitter(&stdout, &stderr)

	filter := &CLIFilter{MessageType: "NoteOn"}
	collector := &CollectingEmitter{
		filter:   filter,
		stderr:   stderrEmitter,
		messages: make([]devices.MIDIMessage, 0),
	}

	collector.Emit("midi_message", &devices.MIDIMessage{Type: devices.NoteOn, ID: 1, Channel: 1})
	collector.Emit("midi_message", &devices.MIDIMessage{Type: devices.NoteOff, ID: 2, Channel: 1})

	msgs := collector.GetMessages()
	if len(msgs) != 1 {
		t.Fatalf("expected 1 message (NoteOn only), got %d", len(msgs))
	}
}

func TestCollectingEmitter_MaxMessages(t *testing.T) {
	var stdout bytes.Buffer
	var stderr bytes.Buffer
	stderrEmitter := NewCLIEventEmitter(&stdout, &stderr)

	filter := &CLIFilter{}
	collector := &CollectingEmitter{
		filter:   filter,
		stderr:   stderrEmitter,
		messages: make([]devices.MIDIMessage, 0),
	}
	collector.SetMaxMessages(2)

	collector.Emit("midi_message", &devices.MIDIMessage{Type: devices.NoteOn, ID: 1, Channel: 1})
	collector.Emit("midi_message", &devices.MIDIMessage{Type: devices.NoteOn, ID: 2, Channel: 1})

	select {
	case <-collector.Done():
		// Good
	default:
		t.Error("expected Done channel to be closed after max messages")
	}

	msgs := collector.GetMessages()
	if len(msgs) != 2 {
		t.Fatalf("expected 2 messages, got %d", len(msgs))
	}
}

func TestWriteJSON(t *testing.T) {
	messages := []devices.MIDIMessage{
		{Type: devices.NoteOn, ID: 1, Channel: 1, Note: 60, Velocity: 100, DeviceID: "Dev"},
		{Type: devices.NoteOff, ID: 2, Channel: 1, Note: 60, Velocity: 0, DeviceID: "Dev"},
	}

	tmpFile, err := os.CreateTemp("", "export-*.json")
	if err != nil {
		t.Fatal(err)
	}
	defer os.Remove(tmpFile.Name())

	writeJSON(tmpFile, messages)
	tmpFile.Close()

	data, err := os.ReadFile(tmpFile.Name())
	if err != nil {
		t.Fatal(err)
	}

	var export struct {
		ExportedAt string                `json:"exportedAt"`
		Count      int                   `json:"count"`
		Messages   []devices.MIDIMessage `json:"messages"`
	}
	if err := json.Unmarshal(data, &export); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if export.Count != 2 {
		t.Errorf("expected count 2, got %d", export.Count)
	}
	if len(export.Messages) != 2 {
		t.Errorf("expected 2 messages, got %d", len(export.Messages))
	}
}

func TestWriteCSV(t *testing.T) {
	messages := []devices.MIDIMessage{
		{Type: devices.NoteOn, ID: 1, Channel: 1, Note: 60, Velocity: 100, DeviceID: "Dev"},
	}

	tmpFile, err := os.CreateTemp("", "export-*.csv")
	if err != nil {
		t.Fatal(err)
	}
	defer os.Remove(tmpFile.Name())

	writeCSV(tmpFile, messages)
	tmpFile.Close()

	f, err := os.Open(tmpFile.Name())
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()

	reader := csv.NewReader(f)
	records, err := reader.ReadAll()
	if err != nil {
		t.Fatal(err)
	}

	// Header + 1 data row
	if len(records) != 2 {
		t.Fatalf("expected 2 rows (header + 1 data), got %d", len(records))
	}
	if records[0][0] != "ID" {
		t.Errorf("expected first header 'ID', got %q", records[0][0])
	}
	if records[1][1] != "NoteOn" {
		t.Errorf("expected Type 'NoteOn', got %q", records[1][1])
	}
}

func TestCollectingEmitterConcurrentAdmission(t *testing.T) {
	for _, max := range []int{10, 0} {
		t.Run(fmt.Sprint(max), func(t *testing.T) {
			c := &CollectingEmitter{filter: &CLIFilter{MessageType: "SysEx"}}
			c.SetMaxMessages(max)
			done := c.Done()
			var wg sync.WaitGroup
			for i := 0; i < 100; i++ {
				wg.Add(1)
				go func(id int) {
					defer wg.Done()
					c.Emit("midi_message", &devices.MIDIMessage{Type: devices.NoteOn})
					c.Emit("midi_message", &devices.MIDIMessage{Type: devices.SysEx, ID: id, DeviceID: "Keys, \"A\"\nUSB", Data: []int{0x7D, 0x01}})
				}(i)
			}
			wg.Wait()
			want := 10
			if max == 0 {
				want = 100
			}
			msgs := c.GetMessages()
			if len(msgs) != want {
				t.Fatalf("admitted %d; want %d", len(msgs), want)
			}
			if c.Done() != done {
				t.Fatal("completion changed")
			}
			select {
			case <-done:
				if max == 0 {
					t.Fatal("unlimited completed")
				}
			default:
				if max > 0 {
					t.Fatal("limit did not complete")
				}
			}
			f, err := os.CreateTemp(t.TempDir(), "export.csv")
			if err != nil {
				t.Fatal(err)
			}
			defer f.Close()
			writeCSV(f, msgs)
			if _, err := f.Seek(0, 0); err != nil {
				t.Fatal(err)
			}
			rows, err := csv.NewReader(f).ReadAll()
			if err != nil {
				t.Fatal(err)
			}
			if len(rows) != want+1 {
				t.Fatalf("rows=%d", len(rows))
			}
			for _, row := range rows[1:] {
				if row[1] != "SysEx" || row[6] != "Keys, \"A\"\nUSB" || row[8] != "7D 01" {
					t.Fatalf("row=%q", row)
				}
			}
		})
	}
}

func TestCollectingEmitterRepeatedStopFreezesSnapshot(t *testing.T) {
	c := &CollectingEmitter{filter: &CLIFilter{}}
	done := c.Done()
	c.Emit("midi_message", &devices.MIDIMessage{Type: devices.NoteOn, ID: 1})
	c.Stop()
	c.Stop()
	c.SetMaxMessages(10)
	c.Emit("midi_message", &devices.MIDIMessage{Type: devices.NoteOn, ID: 2})
	if msgs := c.GetMessages(); len(msgs) != 1 || msgs[0].ID != 1 {
		t.Fatalf("snapshot changed: %+v", msgs)
	}
	if c.Done() != done {
		t.Fatal("completion reset")
	}
	select {
	case <-done:
	default:
		t.Fatal("stop did not complete")
	}
}
