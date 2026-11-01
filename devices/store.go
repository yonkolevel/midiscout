package devices

import (
	"sync"
)

const (
	// DefaultMaxMessages is the default maximum number of messages to keep
	DefaultMaxMessages = 5000
)

// MidiDataStore holds MIDI messages organized by device.
type MidiDataStore struct {
	messages    []MIDIMessage // All stored messages
	mu          sync.RWMutex  // Mutex for concurrent access
	maxMessages int           // Maximum number of messages to keep (0 = unlimited)
}

type Filters struct {
	Type     *string
	Channel  *int
	DeviceID *string
	Note     *int
	Velocity *int
	ID       *int
}

// NewMidiDataStore creates a new MIDI data store with default limits.
func NewMidiDataStore() *MidiDataStore {
	return &MidiDataStore{
		messages:    []MIDIMessage{},
		maxMessages: DefaultMaxMessages,
	}
}

// SetMaxMessages sets the maximum number of messages to keep.
// Set to 0 for unlimited (not recommended).
func (store *MidiDataStore) SetMaxMessages(max int) {
	store.mu.Lock()
	defer store.mu.Unlock()
	store.maxMessages = max
}

// AddMessage adds a new MIDI message to the store.
// Returns the IDs of any messages that were trimmed due to the max limit.
func (store *MidiDataStore) AddMessage(message MIDIMessage) []int {
	store.mu.Lock()
	defer store.mu.Unlock()

	store.messages = append(store.messages, message)

	// Trim oldest messages if we exceed the limit
	var trimmedIDs []int
	if store.maxMessages > 0 && len(store.messages) > store.maxMessages {
		// Calculate how many to remove (remove 10% extra to avoid frequent trimming)
		removeCount := len(store.messages) - store.maxMessages + (store.maxMessages / 10)
		if removeCount > len(store.messages) {
			removeCount = len(store.messages) - store.maxMessages
		}

		// Collect IDs of messages being removed
		trimmedIDs = make([]int, removeCount)
		for i := 0; i < removeCount; i++ {
			trimmedIDs[i] = store.messages[i].ID
		}

		// Remove oldest messages
		store.messages = store.messages[removeCount:]
	}

	return trimmedIDs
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
		return append([]MIDIMessage{}, store.messages...)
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
