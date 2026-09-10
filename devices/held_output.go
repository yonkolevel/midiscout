package devices

import (
	"fmt"
	"github.com/google/uuid"
	"gitlab.com/gomidi/midi/v2"
)

type heldNote struct{ channel, key uint8 }

// GetMIDIOutputRoute returns an opaque identity for this owned port, never a
// physical destination name. Empty means output is disabled.
func (s *Scout) GetMIDIOutputRoute() string {
	s.lifecycle.resources.Lock()
	defer s.lifecycle.resources.Unlock()
	return s.virtualOutputRoute
}

// BeginHeldNote pins admission to the route the GUI actually acknowledged.
// One owner per channel/key bounds the registry to 16*128 entries and prevents
// a release from silencing another overlapping gesture on the same MIDI key.
func (s *Scout) BeginHeldNote(route string, channel, key, velocity uint8) (string, error) {
	s.lifecycle.resources.Lock()
	defer s.lifecycle.resources.Unlock()
	if route == "" || route != s.virtualOutputRoute || !s.IsVirtualOutEnabled || s.virtualOutSendFunc == nil {
		return "", fmt.Errorf("MIDI output changed; enable or reselect the current output before sending")
	}
	if channel < 1 || channel > 16 || key > 127 || velocity > 127 {
		return "", fmt.Errorf("invalid MIDI note")
	}
	note := heldNote{channel, key}
	for _, owned := range s.heldOutputNotes {
		if owned == note {
			return "", fmt.Errorf("this MIDI note is already held")
		}
	}
	token := uuid.NewString()
	if err := s.virtualOutSendFunc(midi.NoteOn(channel-1, key, velocity)); err != nil {
		return "", err
	}
	s.heldOutputNotes[token] = note
	return token, nil
}

// EndHeldNote is idempotent and can never address a replacement port. A failed
// release keeps ownership for an explicit retry or the final close-time flush.
func (s *Scout) EndHeldNote(token string) error {
	s.lifecycle.resources.Lock()
	defer s.lifecycle.resources.Unlock()
	note, ok := s.heldOutputNotes[token]
	if !ok {
		return nil
	}
	if err := s.virtualOutSendFunc(midi.NoteOff(note.channel-1, note.key)); err != nil {
		return err
	}
	delete(s.heldOutputNotes, token)
	return nil
}

// Caller holds resources. Return notices so arbitrary log callbacks run only
// after unlocking. Failure of one release must not abandon the other notes.
func (s *Scout) flushHeldOutputNotes() []deviceNotice {
	var notices []deviceNotice
	for token, note := range s.heldOutputNotes {
		if err := s.virtualOutSendFunc(midi.NoteOff(note.channel-1, note.key)); err != nil {
			notices = append(notices, deviceNotice{err: fmt.Errorf("release MIDI note channel %d key %d before output close: %w", note.channel, note.key, err)})
		}
		delete(s.heldOutputNotes, token)
	}
	return notices
}
