package devices

import (
	"fmt"
	"sync"

	"github.com/google/uuid"
)

// controlKey uniquely identifies a control by type, channel, and number.
type controlKey struct {
	Type    ControlType
	Channel int
	Number  int
}

// ProfileRecorder captures unique MIDI controls from a message stream.
type ProfileRecorder struct {
	deviceID string
	controls map[controlKey]*ProfileControl
	order    []controlKey // preserves insertion order
	mu       sync.Mutex
}

// NewProfileRecorder creates a recorder for the given device.
func NewProfileRecorder(deviceID string) *ProfileRecorder {
	return &ProfileRecorder{
		deviceID: deviceID,
		controls: make(map[controlKey]*ProfileControl),
	}
}

// ProcessMessage processes a MIDI message and returns true if a new control was discovered.
func (r *ProfileRecorder) ProcessMessage(msg MIDIMessage) bool {
	r.mu.Lock()
	defer r.mu.Unlock()

	var ct ControlType
	var number int
	var value int

	switch msg.Type {
	case NoteOn, NoteOff:
		ct = ControlTypeNote
		number = msg.Note
		value = msg.Velocity
	case ControlChange:
		ct = ControlTypeCC
		number = msg.Note // CC number is stored in Note field
		value = msg.Velocity
	case PitchBend:
		ct = ControlTypePitchBend
		number = -1
		value = msg.Value
	case ChannelPressure:
		ct = ControlTypeChannelPressure
		number = -1
		value = msg.Velocity
	default:
		return false // not profileable
	}

	key := controlKey{Type: ct, Channel: msg.Channel, Number: number}

	if existing, ok := r.controls[key]; ok {
		// Update min/max
		if value < existing.MinValue {
			existing.MinValue = value
		}
		if value > existing.MaxValue {
			existing.MaxValue = value
		}
		return false
	}

	// New control
	ctrl := &ProfileControl{
		ID:           uuid.New().String(),
		Name:         autoName(ct, number),
		ControlType:  ct,
		Channel:      msg.Channel,
		Number:       number,
		MinValue:     value,
		MaxValue:     value,
		DefaultValue: value,
	}

	r.controls[key] = ctrl
	r.order = append(r.order, key)
	return true
}

// GetControls returns a snapshot of all discovered controls in insertion order.
func (r *ProfileRecorder) GetControls() []ProfileControl {
	r.mu.Lock()
	defer r.mu.Unlock()

	result := make([]ProfileControl, 0, len(r.order))
	for _, key := range r.order {
		if ctrl, ok := r.controls[key]; ok {
			result = append(result, *ctrl)
		}
	}
	return result
}

// BuildProfile creates a Profile from the recorded controls.
func (r *ProfileRecorder) BuildProfile(name string) *Profile {
	return &Profile{
		Name:     name,
		DeviceID: r.deviceID,
		Controls: r.GetControls(),
	}
}

// autoName generates a human-readable name for a control.
func autoName(ct ControlType, number int) string {
	switch ct {
	case ControlTypeNote:
		return "Note " + noteName(number)
	case ControlTypeCC:
		if name, ok := ccNames[number]; ok {
			return fmt.Sprintf("CC #%d %s", number, name)
		}
		return fmt.Sprintf("CC #%d", number)
	case ControlTypePitchBend:
		return "Pitch Bend"
	case ControlTypeChannelPressure:
		return "Channel Pressure"
	default:
		return "Unknown"
	}
}

// noteName converts a MIDI note number to a name like "C4".
func noteName(note int) string {
	names := []string{"C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"}
	octave := (note / 12) - 1
	name := names[note%12]
	return fmt.Sprintf("%s%d", name, octave)
}

// ccNames maps common CC numbers to human-readable names.
var ccNames = map[int]string{
	0:   "Bank Select",
	1:   "Modulation",
	2:   "Breath Controller",
	4:   "Foot Controller",
	5:   "Portamento Time",
	6:   "Data Entry MSB",
	7:   "Volume",
	8:   "Balance",
	10:  "Pan",
	11:  "Expression",
	12:  "Effect Control 1",
	13:  "Effect Control 2",
	64:  "Sustain Pedal",
	65:  "Portamento",
	66:  "Sostenuto",
	67:  "Soft Pedal",
	68:  "Legato Footswitch",
	69:  "Hold 2",
	70:  "Sound Variation",
	71:  "Resonance",
	72:  "Release Time",
	73:  "Attack Time",
	74:  "Cutoff",
	75:  "Decay Time",
	76:  "Vibrato Rate",
	77:  "Vibrato Depth",
	78:  "Vibrato Delay",
	84:  "Portamento Control",
	91:  "Reverb",
	92:  "Tremolo",
	93:  "Chorus",
	94:  "Detune",
	95:  "Phaser",
	120: "All Sound Off",
	121: "Reset All Controllers",
	123: "All Notes Off",
}
