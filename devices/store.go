package devices

import (
	"sync"
)

// MidiDataStore holds MIDI messages organized by device.
type MidiDataStore struct {
	messages []MIDIMessage // Key is device ID
	mu       sync.RWMutex  // Mutex for concurrent access
}

type Filters struct {
	Type     *string
	Channel  *int
	DeviceID *string
	Note     *int
	Velocity *int
	ID       *int
}

// NewMidiDataStore creates a new MIDI data store.
func NewMidiDataStore() *MidiDataStore {
	return &MidiDataStore{
		messages: []MIDIMessage{},
	}
}

// AddMessage adds a new MIDI message to the store.
func (store *MidiDataStore) AddMessage(message MIDIMessage) {
	store.mu.Lock()
	defer store.mu.Unlock()

	store.messages = append(store.messages, message)
}

// GetMessagesByType returns all messages of a given type for a specific device.
func (store *MidiDataStore) GetMessagesByType(deviceID, messageType string) []MIDIMessage {
	store.mu.RLock()
	defer store.mu.RUnlock()

	var filteredMessages []MIDIMessage
	for _, msg := range store.messages {
		if msg.Type == messageType {
			filteredMessages = append(filteredMessages, msg)
		}
	}
	return filteredMessages
}

// GetMessages function that takes as params filters for: messagetype, channel, deviceid, velocity, deviceID, ...
func (store *MidiDataStore) GetMessages(filters *Filters) []MIDIMessage {

	store.mu.RLock()
	defer store.mu.RUnlock()

	if filters == nil {
		return store.messages
	}

	var filteredMessages []MIDIMessage

	if filters.Type != nil {
		for _, msg := range store.messages {
			if msg.Type == *filters.Type {
				filteredMessages = append(filteredMessages, msg)
			}

			if filters.Channel != nil {
				if msg.Channel == *filters.Channel {
					filteredMessages = append(filteredMessages, msg)
				}
			}

			if filters.DeviceID != nil {
				if msg.DeviceID == *filters.DeviceID {
					filteredMessages = append(filteredMessages, msg)
				}
			}

			if filters.Note != nil {
				if msg.Note == *filters.Note {
					filteredMessages = append(filteredMessages, msg)
				}
			}

			if filters.Velocity != nil {
				if msg.Velocity == *filters.Velocity {
					filteredMessages = append(filteredMessages, msg)
				}
			}

			if filters.ID != nil {
				if msg.ID == *filters.ID {
					filteredMessages = append(filteredMessages, msg)
				}
			}
		}
	}

	return filteredMessages
}

func (store *MidiDataStore) ClearAllMessages() {
	store.mu.Lock()
	defer store.mu.Unlock()

	store.messages = []MIDIMessage{}
}

// GetAllMessages returns a copy of all messages in the store
func (store *MidiDataStore) GetAllMessages() []MIDIMessage {
	store.mu.RLock()
	defer store.mu.RUnlock()

	// Return a copy to avoid race conditions
	result := make([]MIDIMessage, len(store.messages))
	copy(result, store.messages)
	return result
}

func (store *MidiDataStore) DeleteMessages(ids []int) int {
	store.mu.Lock()
	defer store.mu.Unlock()

	if len(ids) == 0 {
		return 0
	}

	idSet := make(map[int]bool, len(ids))
	for _, id := range ids {
		idSet[id] = true
	}

	deleted := 0
	remaining := make([]MIDIMessage, 0, len(store.messages))
	for _, msg := range store.messages {
		if idSet[msg.ID] {
			deleted++
		} else {
			remaining = append(remaining, msg)
		}
	}

	store.messages = remaining
	return deleted
}
