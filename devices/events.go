package devices

import "time"

// EventType represents the category of grouped event
type EventType string

const (
	EventTypeNote            EventType = "Note"
	EventTypeControlChange   EventType = "ControlChange"
	EventTypePitchBend       EventType = "PitchBend"
	EventTypeChannelPressure EventType = "ChannelPressure"
)

// EventState represents the lifecycle state of a grouped event
type EventState string

const (
	EventStateActive    EventState = "active"
	EventStateCompleted EventState = "completed"
)

// DataPoint represents a value at a point in time (for sparklines)
type DataPoint struct {
	Timestamp int32 `json:"timestamp"`
	Value     int   `json:"value"`
}

// GroupedEvent represents a correlated group of MIDI messages
type GroupedEvent struct {
	// Receipt time is monotonic bookkeeping, never a transport/display timestamp.
	lastReceipt time.Time

	ID        string     `json:"id"`
	EventType EventType  `json:"eventType"`
	State     EventState `json:"state"`
	DeviceID  string     `json:"deviceId"`
	Channel   int        `json:"channel"`

	// Timing
	StartTime int32  `json:"startTime"`
	EndTime   *int32 `json:"endTime,omitempty"`
	Duration  int32  `json:"duration"`

	// Type-specific identifiers
	Note     *int `json:"note,omitempty"`
	CCNumber *int `json:"ccNumber,omitempty"`

	// Value tracking
	StartValue int  `json:"startValue"`
	EndValue   *int `json:"endValue,omitempty"`
	PeakValue  int  `json:"peakValue"`
	MinValue   int  `json:"minValue"`

	// Time series data for visualization
	DataPoints []DataPoint `json:"dataPoints"`

	// Related message IDs
	MessageIDs []int `json:"messageIds"`

	// Lifetime count is independent of the bounded visual/correlation projection.
	MessageCount int `json:"-"`
}

// EventKey is used to correlate messages to events
type EventKey struct {
	DeviceID string
	Channel  int
	Note     int // For Note/Aftertouch, -1 for channel-wide events
	CCNumber int // For CC events, -1 otherwise
	Type     EventType
}

// EventUpdatePayload is the payload for midi_event_update events
type EventUpdatePayload struct {
	EventID      string    `json:"eventId"`
	NewDataPoint DataPoint `json:"newDataPoint"`
	PeakValue    int       `json:"peakValue"`
	MinValue     int       `json:"minValue"`
	Duration     int32     `json:"duration"`
	MessageID    int       `json:"messageId"`
}

// EventEndPayload is the payload for midi_event_end events
type EventEndPayload struct {
	EventID  string `json:"eventId"`
	EndTime  int32  `json:"endTime"`
	EndValue *int   `json:"endValue,omitempty"`
	Duration int32  `json:"duration"`
	// GUI-only metadata: Wails exposes it additively without changing CLI JSON.
	PeakValue           int               `json:"-"`
	MinValue            int               `json:"-"`
	DataPoints          []DataPoint       `json:"-"`
	MessageIDs          []int             `json:"-"`
	TerminalObservation *EventObservation `json:"-"`
	MessageCount        int               `json:"-"`
	SamplesComplete     bool              `json:"-"`
	MembersComplete     bool              `json:"-"`
}

// EventObservation identifies a sample by message, not by potentially repeated time/value.
type EventObservation struct {
	DataPoint DataPoint `json:"dataPoint"`
	MessageID int       `json:"messageId"`
}
