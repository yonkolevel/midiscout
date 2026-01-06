package devices

import (
	"testing"
)

func TestDeleteMessages(t *testing.T) {
	t.Run("deletes messages with matching IDs", func(t *testing.T) {
		store := NewMidiDataStore()
		store.AddMessage(MIDIMessage{ID: 1, Type: "NoteOn"})
		store.AddMessage(MIDIMessage{ID: 2, Type: "NoteOff"})
		store.AddMessage(MIDIMessage{ID: 3, Type: "NoteOn"})

		deleted := store.DeleteMessages([]int{1, 3})

		if deleted != 2 {
			t.Errorf("expected 2 deleted, got %d", deleted)
		}

		messages := store.GetMessages(nil)
		if len(messages) != 1 {
			t.Errorf("expected 1 message remaining, got %d", len(messages))
		}
		if messages[0].ID != 2 {
			t.Errorf("expected message ID 2 to remain, got %d", messages[0].ID)
		}
	})

	t.Run("returns 0 when no matching IDs", func(t *testing.T) {
		store := NewMidiDataStore()
		store.AddMessage(MIDIMessage{ID: 1, Type: "NoteOn"})
		store.AddMessage(MIDIMessage{ID: 2, Type: "NoteOff"})

		deleted := store.DeleteMessages([]int{99, 100})

		if deleted != 0 {
			t.Errorf("expected 0 deleted, got %d", deleted)
		}

		messages := store.GetMessages(nil)
		if len(messages) != 2 {
			t.Errorf("expected 2 messages remaining, got %d", len(messages))
		}
	})

	t.Run("handles empty ID list", func(t *testing.T) {
		store := NewMidiDataStore()
		store.AddMessage(MIDIMessage{ID: 1, Type: "NoteOn"})

		deleted := store.DeleteMessages([]int{})

		if deleted != 0 {
			t.Errorf("expected 0 deleted, got %d", deleted)
		}

		messages := store.GetMessages(nil)
		if len(messages) != 1 {
			t.Errorf("expected 1 message remaining, got %d", len(messages))
		}
	})

	t.Run("handles empty store", func(t *testing.T) {
		store := NewMidiDataStore()

		deleted := store.DeleteMessages([]int{1, 2, 3})

		if deleted != 0 {
			t.Errorf("expected 0 deleted, got %d", deleted)
		}
	})

	t.Run("deletes all messages when all IDs provided", func(t *testing.T) {
		store := NewMidiDataStore()
		store.AddMessage(MIDIMessage{ID: 1, Type: "NoteOn"})
		store.AddMessage(MIDIMessage{ID: 2, Type: "NoteOff"})

		deleted := store.DeleteMessages([]int{1, 2})

		if deleted != 2 {
			t.Errorf("expected 2 deleted, got %d", deleted)
		}

		messages := store.GetMessages(nil)
		if len(messages) != 0 {
			t.Errorf("expected 0 messages remaining, got %d", len(messages))
		}
	})
}
