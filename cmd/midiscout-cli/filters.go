package main

import (
	"midiscout/devices"
	"strings"
)

// CLIFilter defines criteria for filtering MIDI messages in CLI output.
type CLIFilter struct {
	Device             string
	MessageType        string
	Channel            int // 0 means match all
	IncludeClock       bool
	IncludeActiveSense bool
}

// Matches returns true if the message passes all filter criteria.
func (f *CLIFilter) Matches(msg devices.MIDIMessage) bool {
	// Exclude noisy messages by default
	if !f.IncludeClock && msg.Type == devices.TimingClock {
		return false
	}
	if !f.IncludeActiveSense && msg.Type == devices.ActiveSensing {
		return false
	}

	// Device filter (substring match)
	if f.Device != "" && !strings.Contains(msg.DeviceID, f.Device) {
		return false
	}

	// Message type filter (exact match, case-insensitive)
	if f.MessageType != "" && !strings.EqualFold(msg.Type, f.MessageType) {
		return false
	}

	// Channel filter
	if f.Channel > 0 && msg.Channel != f.Channel {
		return false
	}

	return true
}
