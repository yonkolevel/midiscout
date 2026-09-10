package main

import (
	"fmt"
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

// Validate rejects impossible filters before the command opens MIDI resources.
func (f *CLIFilter) Validate() error {
	if f.Channel < 0 || f.Channel > 16 {
		return fmt.Errorf("channel must be 0 (all) or 1-16")
	}
	if f.MessageType == "" {
		return nil
	}
	for _, kind := range []string{devices.NoteOn, devices.NoteOff, devices.ControlChange, devices.ProgramChange, devices.Aftertouch, devices.ChannelPressure, devices.PitchBend, devices.SysEx, devices.SongPosition, devices.SongSelect, devices.TuneRequest, devices.QuarterFrame, devices.TimingClock, devices.Start, devices.Continue, devices.Stop, devices.ActiveSensing, devices.Reset} {
		if strings.EqualFold(f.MessageType, kind) {
			return nil
		}
	}
	return fmt.Errorf("unknown MIDI message type: %s", f.MessageType)
}
