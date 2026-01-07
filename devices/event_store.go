package devices

import (
	"context"
	"fmt"
	"sync"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

const (
	// MaxDataPoints is the maximum number of data points to keep per event
	MaxDataPoints = 100
	// CCTimeout is the timeout for CC/PitchBend/ChannelPressure events
	CCTimeout = 500 * time.Millisecond
)

// EventStore manages grouped events and correlates MIDI messages
type EventStore struct {
	activeEvents map[EventKey]*GroupedEvent
	mu           sync.RWMutex
	ctx          context.Context
	eventCounter atomic.Int64
	stopChan     chan struct{}
}

// NewEventStore creates a new EventStore
func NewEventStore(ctx context.Context) *EventStore {
	store := &EventStore{
		activeEvents: make(map[EventKey]*GroupedEvent),
		ctx:          ctx,
		stopChan:     make(chan struct{}),
	}
	go store.runTimeoutChecker()
	return store
}

// Stop stops the timeout checker goroutine
func (s *EventStore) Stop() {
	close(s.stopChan)
}

// ProcessMessage processes a MIDI message and correlates it with events
func (s *EventStore) ProcessMessage(msg MIDIMessage) {
	key := s.getEventKey(msg)
	if key == nil {
		return // Message type not groupable
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	existingEvent, exists := s.activeEvents[*key]

	switch {
	case s.isEventStart(msg):
		if exists && key.Type == EventTypeNote {
			// Close existing note event (overlapping note - rare but possible)
			s.closeEventLocked(existingEvent, msg.Timestamp, nil)
			delete(s.activeEvents, *key)
		}
		s.startNewEventLocked(*key, msg)

	case s.isEventUpdate(msg):
		if exists {
			s.updateEventLocked(existingEvent, msg)
		} else if key.Type == EventTypeNote {
			// Aftertouch without active note - ignore
			return
		} else {
			// CC/PitchBend/ChannelPressure - start new event
			s.startNewEventLocked(*key, msg)
		}

	case s.isEventEnd(msg):
		if exists {
			endValue := s.getEndValue(msg)
			s.closeEventLocked(existingEvent, msg.Timestamp, endValue)
			delete(s.activeEvents, *key)
		}
	}
}

// ClearEvents clears all active events
func (s *EventStore) ClearEvents() {
	s.mu.Lock()
	defer s.mu.Unlock()

	// Close all active events
	now := int32(time.Now().UnixMilli())
	for key, event := range s.activeEvents {
		s.closeEventLocked(event, now, nil)
		delete(s.activeEvents, key)
	}
}

// getEventKey returns the event key for a message, or nil if not groupable
func (s *EventStore) getEventKey(msg MIDIMessage) *EventKey {
	switch msg.Type {
	case NoteOn, NoteOff, Aftertouch:
		return &EventKey{
			DeviceID: msg.DeviceID,
			Channel:  msg.Channel,
			Note:     msg.Note,
			CCNumber: -1,
			Type:     EventTypeNote,
		}
	case ControlChange:
		return &EventKey{
			DeviceID: msg.DeviceID,
			Channel:  msg.Channel,
			Note:     -1,
			CCNumber: msg.Note, // CC number is stored in Note field
			Type:     EventTypeControlChange,
		}
	case PitchBend:
		return &EventKey{
			DeviceID: msg.DeviceID,
			Channel:  msg.Channel,
			Note:     -1,
			CCNumber: -1,
			Type:     EventTypePitchBend,
		}
	case ChannelPressure:
		return &EventKey{
			DeviceID: msg.DeviceID,
			Channel:  msg.Channel,
			Note:     -1,
			CCNumber: -1,
			Type:     EventTypeChannelPressure,
		}
	default:
		return nil
	}
}

// isEventStart returns true if the message starts a new event
func (s *EventStore) isEventStart(msg MIDIMessage) bool {
	switch msg.Type {
	case NoteOn:
		return msg.Velocity > 0
	default:
		return false
	}
}

// isEventUpdate returns true if the message updates an existing event
func (s *EventStore) isEventUpdate(msg MIDIMessage) bool {
	switch msg.Type {
	case Aftertouch:
		return true
	case ControlChange, PitchBend, ChannelPressure:
		return true
	default:
		return false
	}
}

// isEventEnd returns true if the message ends an event
func (s *EventStore) isEventEnd(msg MIDIMessage) bool {
	switch msg.Type {
	case NoteOff:
		return true
	case NoteOn:
		return msg.Velocity == 0 // Note On with velocity 0 = Note Off
	default:
		return false
	}
}

// getValue extracts the value from a message based on its type
func (s *EventStore) getValue(msg MIDIMessage) int {
	switch msg.Type {
	case NoteOn, NoteOff:
		return msg.Velocity
	case Aftertouch:
		return msg.Velocity // Pressure is stored in Velocity
	case ControlChange:
		return msg.Velocity // CC value is stored in Velocity
	case PitchBend:
		return msg.Value
	case ChannelPressure:
		return msg.Velocity // Pressure is stored in Velocity
	default:
		return 0
	}
}

// getEndValue extracts the end value (release velocity) from a message
func (s *EventStore) getEndValue(msg MIDIMessage) *int {
	switch msg.Type {
	case NoteOff:
		v := msg.Velocity
		return &v
	case NoteOn:
		if msg.Velocity == 0 {
			v := 0
			return &v
		}
		return nil
	default:
		return nil
	}
}

// startNewEventLocked creates and emits a new event (must hold lock)
func (s *EventStore) startNewEventLocked(key EventKey, msg MIDIMessage) {
	id := s.eventCounter.Add(1)
	value := s.getValue(msg)

	event := &GroupedEvent{
		ID:         fmt.Sprintf("%s-%d-%d-%s-%d", key.Type, key.Channel, key.Note, key.DeviceID, id),
		EventType:  key.Type,
		State:      EventStateActive,
		DeviceID:   msg.DeviceID,
		Channel:    msg.Channel,
		StartTime:  msg.Timestamp,
		Duration:   0,
		StartValue: value,
		PeakValue:  value,
		MinValue:   value,
		DataPoints: []DataPoint{{Timestamp: msg.Timestamp, Value: value}},
		MessageIDs: []int{msg.ID},
	}

	if key.Type == EventTypeNote {
		event.Note = &key.Note
	} else if key.Type == EventTypeControlChange {
		event.CCNumber = &key.CCNumber
	}

	s.activeEvents[key] = event
	runtime.EventsEmit(s.ctx, "midi_event_start", event)
}

// updateEventLocked updates an existing event and emits update (must hold lock)
func (s *EventStore) updateEventLocked(event *GroupedEvent, msg MIDIMessage) {
	value := s.getValue(msg)

	// Add data point (with downsampling if needed)
	if len(event.DataPoints) >= MaxDataPoints {
		// Simple downsampling: keep every other point
		newPoints := make([]DataPoint, 0, MaxDataPoints/2+1)
		for i := 0; i < len(event.DataPoints); i += 2 {
			newPoints = append(newPoints, event.DataPoints[i])
		}
		event.DataPoints = newPoints
	}

	event.DataPoints = append(event.DataPoints, DataPoint{
		Timestamp: msg.Timestamp,
		Value:     value,
	})
	event.MessageIDs = append(event.MessageIDs, msg.ID)
	event.Duration = msg.Timestamp - event.StartTime

	if value > event.PeakValue {
		event.PeakValue = value
	}
	if value < event.MinValue {
		event.MinValue = value
	}

	runtime.EventsEmit(s.ctx, "midi_event_update", EventUpdatePayload{
		EventID:      event.ID,
		NewDataPoint: DataPoint{Timestamp: msg.Timestamp, Value: value},
		PeakValue:    event.PeakValue,
		MinValue:     event.MinValue,
		Duration:     event.Duration,
		MessageID:    msg.ID,
	})
}

// closeEventLocked closes an event and emits end (must hold lock)
func (s *EventStore) closeEventLocked(event *GroupedEvent, endTime int32, endValue *int) {
	event.State = EventStateCompleted
	event.EndTime = &endTime
	event.EndValue = endValue
	event.Duration = endTime - event.StartTime

	runtime.EventsEmit(s.ctx, "midi_event_end", EventEndPayload{
		EventID:  event.ID,
		EndTime:  endTime,
		EndValue: endValue,
		Duration: event.Duration,
	})
}

// runTimeoutChecker periodically checks for timed-out CC/PitchBend events
func (s *EventStore) runTimeoutChecker() {
	ticker := time.NewTicker(100 * time.Millisecond)
	defer ticker.Stop()

	for {
		select {
		case <-ticker.C:
			s.checkTimeouts()
		case <-s.stopChan:
			return
		}
	}
}

// checkTimeouts closes events that have timed out
func (s *EventStore) checkTimeouts() {
	s.mu.Lock()
	defer s.mu.Unlock()

	now := time.Now().UnixMilli()

	for key, event := range s.activeEvents {
		// Only timeout continuous controllers, not notes
		if event.EventType == EventTypeNote {
			continue
		}

		if len(event.DataPoints) == 0 {
			continue
		}

		lastUpdate := int64(event.DataPoints[len(event.DataPoints)-1].Timestamp)
		if now-lastUpdate > int64(CCTimeout.Milliseconds()) {
			s.closeEventLocked(event, int32(lastUpdate), nil)
			delete(s.activeEvents, key)
		}
	}
}
