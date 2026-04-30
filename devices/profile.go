package devices

import (
	"encoding/json"
	"fmt"
	"time"
)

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

// UnmarshalJSON accepts empty strings for createdAt/updatedAt (sent by the
// frontend when creating new profiles) and treats them as zero time. The
// store overwrites these fields on save, so empty inputs are valid.
func (p *Profile) UnmarshalJSON(data []byte) error {
	type alias Profile
	aux := &struct {
		CreatedAt string `json:"createdAt"`
		UpdatedAt string `json:"updatedAt"`
		*alias
	}{alias: (*alias)(p)}

	if err := json.Unmarshal(data, aux); err != nil {
		return err
	}

	if aux.CreatedAt != "" {
		t, err := time.Parse(time.RFC3339, aux.CreatedAt)
		if err != nil {
			return fmt.Errorf("createdAt: %w", err)
		}
		p.CreatedAt = t
	}
	if aux.UpdatedAt != "" {
		t, err := time.Parse(time.RFC3339, aux.UpdatedAt)
		if err != nil {
			return fmt.Errorf("updatedAt: %w", err)
		}
		p.UpdatedAt = t
	}
	return nil
}
