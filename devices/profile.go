package devices

import "time"

// ControlType represents the type of MIDI control in a profile.
type ControlType string

const (
	ControlTypeNote            ControlType = "Note"
	ControlTypeCC              ControlType = "CC"
	ControlTypePitchBend       ControlType = "PitchBend"
	ControlTypeChannelPressure ControlType = "ChannelPressure"
)

// ProfileControl represents a single MIDI control discovered during profile recording.
type ProfileControl struct {
	ID           string      `json:"id"`
	Name         string      `json:"name"`
	ControlType  ControlType `json:"controlType"`
	Channel      int         `json:"channel"`
	Number       int         `json:"number"`
	MinValue     int         `json:"minValue"`
	MaxValue     int         `json:"maxValue"`
	DefaultValue int         `json:"defaultValue"`
}

// Profile represents a saved device profile with its control mappings.
type Profile struct {
	ID          string           `json:"id"`
	Name        string           `json:"name"`
	Description string           `json:"description"`
	DeviceID    string           `json:"deviceId"`
	CreatedAt   time.Time        `json:"createdAt"`
	UpdatedAt   time.Time        `json:"updatedAt"`
	Controls    []ProfileControl `json:"controls"`
}
