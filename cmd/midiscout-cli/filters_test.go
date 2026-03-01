package main

import (
	"midiscout/devices"
	"testing"
)

func TestCLIFilter_MatchesByDevice(t *testing.T) {
	f := &CLIFilter{Device: "Keyboard"}
	msg := devices.MIDIMessage{Type: devices.NoteOn, DeviceID: "USB Keyboard", Channel: 1}

	if !f.Matches(msg) {
		t.Error("expected filter to match device containing 'Keyboard'")
	}

	msg2 := devices.MIDIMessage{Type: devices.NoteOn, DeviceID: "Drum Pad", Channel: 1}
	if f.Matches(msg2) {
		t.Error("expected filter to NOT match device 'Drum Pad'")
	}
}

func TestCLIFilter_MatchesByMessageType(t *testing.T) {
	f := &CLIFilter{MessageType: "NoteOn"}
	msg := devices.MIDIMessage{Type: devices.NoteOn, DeviceID: "Dev", Channel: 1}

	if !f.Matches(msg) {
		t.Error("expected filter to match NoteOn")
	}

	msg2 := devices.MIDIMessage{Type: devices.ControlChange, DeviceID: "Dev", Channel: 1}
	if f.Matches(msg2) {
		t.Error("expected filter to NOT match ControlChange")
	}
}

func TestCLIFilter_MatchesByMessageType_CaseInsensitive(t *testing.T) {
	f := &CLIFilter{MessageType: "noteon"}
	msg := devices.MIDIMessage{Type: devices.NoteOn, DeviceID: "Dev", Channel: 1}

	if !f.Matches(msg) {
		t.Error("expected case-insensitive match for 'noteon' vs 'NoteOn'")
	}
}

func TestCLIFilter_MatchesByChannel(t *testing.T) {
	f := &CLIFilter{Channel: 3}
	msg := devices.MIDIMessage{Type: devices.NoteOn, DeviceID: "Dev", Channel: 3}

	if !f.Matches(msg) {
		t.Error("expected filter to match channel 3")
	}

	msg2 := devices.MIDIMessage{Type: devices.NoteOn, DeviceID: "Dev", Channel: 5}
	if f.Matches(msg2) {
		t.Error("expected filter to NOT match channel 5")
	}
}

func TestCLIFilter_DefaultExcludesTimingClock(t *testing.T) {
	f := &CLIFilter{}
	msg := devices.MIDIMessage{Type: devices.TimingClock, DeviceID: "Dev"}

	if f.Matches(msg) {
		t.Error("expected default filter to exclude TimingClock")
	}
}

func TestCLIFilter_DefaultExcludesActiveSensing(t *testing.T) {
	f := &CLIFilter{}
	msg := devices.MIDIMessage{Type: devices.ActiveSensing, DeviceID: "Dev"}

	if f.Matches(msg) {
		t.Error("expected default filter to exclude ActiveSensing")
	}
}

func TestCLIFilter_IncludeClockOverride(t *testing.T) {
	f := &CLIFilter{IncludeClock: true}
	msg := devices.MIDIMessage{Type: devices.TimingClock, DeviceID: "Dev"}

	if !f.Matches(msg) {
		t.Error("expected IncludeClock to include TimingClock messages")
	}
}

func TestCLIFilter_IncludeActiveSenseOverride(t *testing.T) {
	f := &CLIFilter{IncludeActiveSense: true}
	msg := devices.MIDIMessage{Type: devices.ActiveSensing, DeviceID: "Dev"}

	if !f.Matches(msg) {
		t.Error("expected IncludeActiveSense to include ActiveSensing messages")
	}
}

func TestCLIFilter_EmptyMatchesEverything(t *testing.T) {
	f := &CLIFilter{}
	msg := devices.MIDIMessage{Type: devices.NoteOn, DeviceID: "Any Device", Channel: 10}

	if !f.Matches(msg) {
		t.Error("expected empty filter to match any non-clock/non-activesense message")
	}
}

func TestCLIFilter_CombinedFilters(t *testing.T) {
	f := &CLIFilter{Device: "Keyboard", MessageType: "NoteOn", Channel: 1}

	// Matches all criteria
	msg := devices.MIDIMessage{Type: devices.NoteOn, DeviceID: "USB Keyboard", Channel: 1}
	if !f.Matches(msg) {
		t.Error("expected combined filter to match")
	}

	// Wrong device
	msg2 := devices.MIDIMessage{Type: devices.NoteOn, DeviceID: "Drum Pad", Channel: 1}
	if f.Matches(msg2) {
		t.Error("expected combined filter to NOT match wrong device")
	}

	// Wrong type
	msg3 := devices.MIDIMessage{Type: devices.NoteOff, DeviceID: "USB Keyboard", Channel: 1}
	if f.Matches(msg3) {
		t.Error("expected combined filter to NOT match wrong type")
	}

	// Wrong channel
	msg4 := devices.MIDIMessage{Type: devices.NoteOn, DeviceID: "USB Keyboard", Channel: 2}
	if f.Matches(msg4) {
		t.Error("expected combined filter to NOT match wrong channel")
	}
}
