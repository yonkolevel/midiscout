package main

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"midiscout/devices"
	"os"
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
