package devices

import (
	"fmt"
	"sync"
	"sync/atomic"
	"time"
)

const (
	// MaxDataPoints is the maximum number of data points to keep per event
	MaxDataPoints = 100
	// Keep enough recent group members to cover every default-retained raw message.
	MaxEventMessageIDs = DefaultMaxMessages
	// CCTimeout is the timeout for CC/PitchBend/ChannelPressure events
	CCTimeout = 500 * time.Millisecond
)

// EventStore manages grouped events and correlates MIDI messages
type EventStore struct {
	activeEvents map[EventKey]*GroupedEvent
	mu           sync.RWMutex
	emitter      EventEmitter
	eventCounter *atomic.Int64
	stopChan     chan struct{}
	now          func() time.Time
}

// NewEventStore creates a new EventStore
func NewEventStore(emitter EventEmitter) *EventStore {
	store := newEventStore(emitter, time.Now)
	go store.runTimeoutChecker()
	return store
}

// newEventStore allows deterministic receipt-clock checks without a background ticker.
func newEventStore(emitter EventEmitter, now func() time.Time) *EventStore {
	store := &EventStore{
		activeEvents: make(map[EventKey]*GroupedEvent),
		emitter:      emitter,
		eventCounter: new(atomic.Int64),
		stopChan:     make(chan struct{}),
		now:          now,
	}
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
			s.closeEventLocked(existingEvent, msg.Timestamp, nil, nil)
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
			s.appendObservationLocked(existingEvent, msg)
			endValue := s.getEndValue(msg)
			s.closeEventLocked(existingEvent, msg.Timestamp, endValue, &EventObservation{
				DataPoint: DataPoint{Timestamp: msg.Timestamp, Value: s.getValue(msg)},
				MessageID: msg.ID,
			})
			delete(s.activeEvents, *key)
		}
	}
}

// ClearEvents clears all active events
func (s *EventStore) ClearEvents() {
	s.mu.Lock()
	defer s.mu.Unlock()

	// Close all active events
	for key, event := range s.activeEvents {
		lastTimestamp := event.DataPoints[len(event.DataPoints)-1].Timestamp
		s.closeEventLocked(event, lastTimestamp, nil, nil)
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
		ID:           fmt.Sprintf("%s-%d-%d-%s-%d", key.Type, key.Channel, key.Note, key.DeviceID, id),
		EventType:    key.Type,
		State:        EventStateActive,
		DeviceID:     msg.DeviceID,
		Channel:      msg.Channel,
		StartTime:    msg.Timestamp,
		Duration:     0,
		StartValue:   value,
		PeakValue:    value,
		MinValue:     value,
		DataPoints:   []DataPoint{{Timestamp: msg.Timestamp, Value: value}},
		MessageIDs:   []int{msg.ID},
		MessageCount: 1,
		lastReceipt:  s.now(),
	}

	if key.Type == EventTypeNote {
		event.Note = &key.Note
	} else if key.Type == EventTypeControlChange {
		event.CCNumber = &key.CCNumber
	}

	s.activeEvents[key] = event
	s.emitter.Emit("midi_event_start", event)
}

// updateEventLocked updates an existing event and emits update (must hold lock)
func (s *EventStore) updateEventLocked(event *GroupedEvent, msg MIDIMessage) {
	s.appendObservationLocked(event, msg)
	s.emitter.Emit("midi_event_update", EventUpdatePayload{
		EventID:      event.ID,
		NewDataPoint: DataPoint{Timestamp: msg.Timestamp, Value: s.getValue(msg)},
		PeakValue:    event.PeakValue,
		MinValue:     event.MinValue,
		Duration:     event.Duration,
		MessageID:    msg.ID,
	})
}

// appendObservationLocked includes terminal packets in membership and samples too.
func (s *EventStore) appendObservationLocked(event *GroupedEvent, msg MIDIMessage) {
	value := s.getValue(msg)
	event.lastReceipt = s.now()

	event.DataPoints = append(event.DataPoints, DataPoint{
		Timestamp: msg.Timestamp,
		Value:     value,
	})
	if len(event.DataPoints) > MaxDataPoints {
		// Reduce interior samples, never the endpoints or global extrema.
		minIndex, maxIndex := 0, 0
		for i, point := range event.DataPoints {
			if point.Value < event.DataPoints[minIndex].Value {
				minIndex = i
			}
			if point.Value > event.DataPoints[maxIndex].Value {
				maxIndex = i
			}
		}
		points := make([]DataPoint, 0, MaxDataPoints)
		for i, point := range event.DataPoints {
			if i%2 == 0 || i == minIndex || i == maxIndex || i == len(event.DataPoints)-1 {
				points = append(points, point)
			}
		}
		event.DataPoints = points
	}
	event.MessageIDs = append(event.MessageIDs, msg.ID)
	if len(event.MessageIDs) > MaxEventMessageIDs {
		event.MessageIDs = event.MessageIDs[len(event.MessageIDs)-MaxEventMessageIDs:]
	}
	event.MessageCount++
	event.Duration = msg.Timestamp - event.StartTime

	if value > event.PeakValue {
		event.PeakValue = value
	}
	if value < event.MinValue {
		event.MinValue = value
	}
}

// closeEventLocked closes an event and emits end (must hold lock)
func (s *EventStore) closeEventLocked(event *GroupedEvent, endTime int32, endValue *int, terminal *EventObservation) {
	event.State = EventStateCompleted
	event.EndTime = &endTime
	event.EndValue = endValue
	event.Duration = endTime - event.StartTime

	s.emitter.Emit("midi_event_end", EventEndPayload{
		EventID:             event.ID,
		EndTime:             endTime,
		EndValue:            endValue,
		Duration:            event.Duration,
		PeakValue:           event.PeakValue,
		MinValue:            event.MinValue,
		DataPoints:          append([]DataPoint(nil), event.DataPoints...),
		MessageIDs:          append([]int(nil), event.MessageIDs...),
		TerminalObservation: terminal,
		MessageCount:        event.MessageCount,
		SamplesComplete:     event.MessageCount == len(event.DataPoints),
		MembersComplete:     event.MessageCount == len(event.MessageIDs),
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

	now := s.now()

	for key, event := range s.activeEvents {
		// Only timeout continuous controllers, not notes
		if event.EventType == EventTypeNote {
			continue
		}

		if len(event.DataPoints) == 0 {
			continue
		}

		lastUpdate := event.DataPoints[len(event.DataPoints)-1].Timestamp
		if now.Sub(event.lastReceipt) >= CCTimeout {
			s.closeEventLocked(event, lastUpdate, nil, nil)
			delete(s.activeEvents, key)
		}
	}
}
