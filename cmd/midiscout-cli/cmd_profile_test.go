package main

import (
	"bytes"
	"encoding/json"
	"midiscout/devices"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestProfileList_Empty(t *testing.T) {
	dir := t.TempDir()
	store := devices.NewProfileStore(dir)

	profiles, err := store.ListProfiles()
	if err != nil {
		t.Fatalf("ListProfiles failed: %v", err)
	}
	if len(profiles) != 0 {
		t.Fatalf("expected 0 profiles, got %d", len(profiles))
	}
}

func TestProfileList_WithProfiles(t *testing.T) {
	dir := t.TempDir()
	store := devices.NewProfileStore(dir)

	p1 := &devices.Profile{
		Name:     "Test Profile 1",
		DeviceID: "Device A",
		Controls: []devices.ProfileControl{
			{
				ID:          "c1",
				Name:        "Note C4",
				ControlType: devices.ControlTypeNote,
				Channel:     1,
				Number:      60,
			},
		},
	}
	p2 := &devices.Profile{
		Name:     "Test Profile 2",
		DeviceID: "Device B",
	}

	store.SaveProfile(p1)
	store.SaveProfile(p2)

	profiles, err := store.ListProfiles()
	if err != nil {
		t.Fatalf("ListProfiles failed: %v", err)
	}
	if len(profiles) != 2 {
		t.Fatalf("expected 2 profiles, got %d", len(profiles))
	}
}

func TestProfileRecordOutput(t *testing.T) {
	dir := t.TempDir()
	outputFile := filepath.Join(dir, "test-profile.json")

	recorder := devices.NewProfileRecorder("TestDevice")

	// Simulate some messages
	recorder.ProcessMessage(devices.MIDIMessage{Type: devices.NoteOn, Channel: 1, Note: 60, Velocity: 100})
	recorder.ProcessMessage(devices.MIDIMessage{Type: devices.ControlChange, Channel: 1, Note: 7, Velocity: 64})
	recorder.ProcessMessage(devices.MIDIMessage{Type: devices.PitchBend, Channel: 1, Value: 8192})

	profile := recorder.BuildProfile("Test Profile")

	// Write to file
	data, err := json.MarshalIndent(profile, "", "  ")
	if err != nil {
		t.Fatalf("Failed to marshal profile: %v", err)
	}
	if err := os.WriteFile(outputFile, data, 0644); err != nil {
		t.Fatalf("Failed to write file: %v", err)
	}

	// Read it back
	readData, err := os.ReadFile(outputFile)
	if err != nil {
		t.Fatalf("Failed to read file: %v", err)
	}

	var readProfile devices.Profile
	if err := json.Unmarshal(readData, &readProfile); err != nil {
		t.Fatalf("Failed to unmarshal profile: %v", err)
	}

	if readProfile.Name != "Test Profile" {
		t.Errorf("expected name 'Test Profile', got %q", readProfile.Name)
	}
	if len(readProfile.Controls) != 3 {
		t.Fatalf("expected 3 controls, got %d", len(readProfile.Controls))
	}
	if readProfile.DeviceID != "TestDevice" {
		t.Errorf("expected deviceID 'TestDevice', got %q", readProfile.DeviceID)
	}
}

func TestProfileDir(t *testing.T) {
	dir := profileDir()
	if dir == "" {
		t.Fatal("expected non-empty profile directory")
	}
	// Should end with "MIDIScout/profiles"
	if filepath.Base(dir) != "profiles" {
		t.Errorf("expected dir to end with 'profiles', got %q", filepath.Base(dir))
	}
}

func TestRecordingEmitterUsesSubstringDeviceFilter(t *testing.T) {
	var stdout, stderr bytes.Buffer
	emitter := NewCLIEventEmitter(&stdout, &stderr)
	recorder := devices.NewProfileRecorder("Controller")
	recEmitter := &recordingEmitter{
		inner:    emitter,
		recorder: recorder,
		device:   "Controller",
	}

	recEmitter.Emit("midi_message", &devices.MIDIMessage{
		Type:     devices.ControlChange,
		DeviceID: "USB Controller Port 1",
		Channel:  1,
		Note:     7,
		Velocity: 64,
	})

	controls := recorder.GetControls()
	if len(controls) != 1 {
		t.Fatalf("expected substring-matched device to record 1 control, got %d", len(controls))
	}
	if !strings.Contains(stderr.String(), "New control") {
		t.Fatalf("expected new control log, got stderr %q", stderr.String())
	}
}
