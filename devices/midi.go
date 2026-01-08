package devices

import (
	"context"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
	"gitlab.com/gomidi/midi/v2"
	driver "gitlab.com/gomidi/midi/v2/drivers/rtmididrv"

	"fmt"
)

var messageID = 0

type MidiDevicer interface {
	closeSession() error
	Start() error
	Stop()
}

// Channel Voice Messages
const (
	NoteOn          = "NoteOn"
	NoteOff         = "NoteOff"
	ControlChange   = "ControlChange"
	ProgramChange   = "ProgramChange"
	Aftertouch      = "Aftertouch"      // Polyphonic Key Pressure
	ChannelPressure = "ChannelPressure" // Channel Aftertouch
	PitchBend       = "PitchBend"
)

// System Messages
const (
	SysEx         = "SysEx"
	SongPosition  = "SongPosition"
	SongSelect    = "SongSelect"
	TuneRequest   = "TuneRequest"
	TimingClock   = "TimingClock"
	Start         = "Start"
	Continue      = "Continue"
	Stop          = "Stop"
	ActiveSensing = "ActiveSensing"
	Reset         = "Reset"
	QuarterFrame  = "QuarterFrame" // MTC Quarter Frame
)

// MIDIMessage represents a captured MIDI message with all relevant data
type MIDIMessage struct {
	Type      string  `json:"Type"`
	Channel   int     `json:"Channel"`   // 1-16 for channel messages, 0 for system messages
	DeviceID  string  `json:"DeviceID"`  // Input port name
	Note      int     `json:"Note"`      // Note number, CC number, program number, etc.
	Velocity  int     `json:"Velocity"`  // Velocity, CC value, pressure, etc.
	ID        int     `json:"ID"`        // Sequential message ID
	Data      []int   `json:"Data"`      // Raw data for SysEx (as int array for JSON compatibility)
	Value     int     `json:"Value"`     // Generic value field (pitch bend, song position, etc.)
	Timestamp int32   `json:"Timestamp"` // Timestamp in milliseconds
}

// type noteEventFunc func(p *reader.Position, channel, key, vel uint8)
// type sysexEventFunc func(p *reader.Position, data []byte)

type notesState map[uint8]uint8

// DeviceEvent represents a MIDI device event
type DeviceEvent struct {
	Device string
}

type Scout struct {
	In               *midi.InPorts
	Out              *midi.OutPorts
	Driver           *driver.Driver
	NotesState       notesState
	ConnectedDevices []string
	ctx              context.Context
	DataStore        *MidiDataStore
	EventStore       *EventStore
	IsListening      bool
}

func must(err error) {
	if err != nil {
		panic(err.Error())
	}
}

func (s *Scout) closeSession() error {
	return s.Driver.Close()
}

// NewScout returns a new instance of Scout
func NewScout() *Scout {
	return &Scout{
		DataStore:   NewMidiDataStore(),
		IsListening: true,
	}
}

func (s *Scout) Start(ctx context.Context) error {
	s.ctx = ctx
	s.EventStore = NewEventStore(ctx)

	connected := make(chan DeviceEvent)
	disconnected := make(chan DeviceEvent)
	drv, err := driver.New()
	s.Driver = drv

	must(err)

	go func() {
		time.Sleep(1 * time.Second)
		s.watchDevices(drv, 500*time.Millisecond, connected, disconnected)
	}()

	go func() {
		for {
			select {
			case event := <-connected:
				fmt.Println("Device connected:", event.Device)
				// Add logic to start listening to the connected device

				in, err := midi.FindInPort(event.Device)
				if err != nil {
					runtime.LogError(s.ctx, err.Error())
					continue
				}

				_, err = midi.ListenTo(in, func(msg midi.Message, timestampms int32) {
					if s.IsListening == false {
						return
					}

					var bt []byte
					var ch, key, vel, pressure uint8
					var relative int16
					var absolute uint16
					var spp uint16
					var songNum uint8
					var mtc uint8

					messageID = messageID + 1
					deviceID := in.String()

					var midiMsg MIDIMessage

					switch {
					// Channel Voice Messages
					case msg.GetNoteStart(&ch, &key, &vel):
						midiMsg = MIDIMessage{Type: NoteOn, Channel: int(ch) + 1, DeviceID: deviceID, Note: int(key), Velocity: int(vel), ID: messageID, Timestamp: timestampms}
					case msg.GetNoteEnd(&ch, &key):
						midiMsg = MIDIMessage{Type: NoteOff, Channel: int(ch) + 1, DeviceID: deviceID, Note: int(key), Velocity: 0, ID: messageID, Timestamp: timestampms}
					case msg.GetControlChange(&ch, &key, &vel):
						midiMsg = MIDIMessage{Type: ControlChange, Channel: int(ch) + 1, DeviceID: deviceID, Note: int(key), Velocity: int(vel), ID: messageID, Timestamp: timestampms}
					case msg.GetProgramChange(&ch, &key):
						midiMsg = MIDIMessage{Type: ProgramChange, Channel: int(ch) + 1, DeviceID: deviceID, Note: int(key), Velocity: 0, ID: messageID, Timestamp: timestampms}
					case msg.GetPolyAfterTouch(&ch, &key, &pressure):
						midiMsg = MIDIMessage{Type: Aftertouch, Channel: int(ch) + 1, DeviceID: deviceID, Note: int(key), Velocity: int(pressure), ID: messageID, Timestamp: timestampms}
					case msg.GetAfterTouch(&ch, &pressure):
						midiMsg = MIDIMessage{Type: ChannelPressure, Channel: int(ch) + 1, DeviceID: deviceID, Note: 0, Velocity: int(pressure), ID: messageID, Timestamp: timestampms}
					case msg.GetPitchBend(&ch, &relative, &absolute):
						midiMsg = MIDIMessage{Type: PitchBend, Channel: int(ch) + 1, DeviceID: deviceID, Note: 0, Velocity: 0, Value: int(absolute), ID: messageID, Timestamp: timestampms}

					// System Exclusive
					case msg.GetSysEx(&bt):
						// Convert []byte to []int for JSON serialization (Go's []byte becomes base64 in JSON)
						intData := make([]int, len(bt))
						for i, b := range bt {
							intData[i] = int(b)
						}
						midiMsg = MIDIMessage{Type: SysEx, Channel: 0, DeviceID: deviceID, Note: 0, Velocity: 0, ID: messageID, Data: intData, Timestamp: timestampms}

					// System Common Messages
					case msg.GetSPP(&spp):
						midiMsg = MIDIMessage{Type: SongPosition, Channel: 0, DeviceID: deviceID, Note: 0, Velocity: 0, Value: int(spp), ID: messageID, Timestamp: timestampms}
					case msg.GetSongSelect(&songNum):
						midiMsg = MIDIMessage{Type: SongSelect, Channel: 0, DeviceID: deviceID, Note: int(songNum), Velocity: 0, ID: messageID, Timestamp: timestampms}
					case msg.GetMTC(&mtc):
						midiMsg = MIDIMessage{Type: QuarterFrame, Channel: 0, DeviceID: deviceID, Note: 0, Velocity: 0, Value: int(mtc), ID: messageID, Timestamp: timestampms}
					case msg.Is(midi.TuneMsg):
						midiMsg = MIDIMessage{Type: TuneRequest, Channel: 0, DeviceID: deviceID, Note: 0, Velocity: 0, ID: messageID, Timestamp: timestampms}

					// System Real-Time Messages
					case msg.Is(midi.TimingClockMsg):
						midiMsg = MIDIMessage{Type: TimingClock, Channel: 0, DeviceID: deviceID, Note: 0, Velocity: 0, ID: messageID, Timestamp: timestampms}
					case msg.Is(midi.StartMsg):
						midiMsg = MIDIMessage{Type: Start, Channel: 0, DeviceID: deviceID, Note: 0, Velocity: 0, ID: messageID, Timestamp: timestampms}
					case msg.Is(midi.ContinueMsg):
						midiMsg = MIDIMessage{Type: Continue, Channel: 0, DeviceID: deviceID, Note: 0, Velocity: 0, ID: messageID, Timestamp: timestampms}
					case msg.Is(midi.StopMsg):
						midiMsg = MIDIMessage{Type: Stop, Channel: 0, DeviceID: deviceID, Note: 0, Velocity: 0, ID: messageID, Timestamp: timestampms}
					case msg.Is(midi.ActiveSenseMsg):
						midiMsg = MIDIMessage{Type: ActiveSensing, Channel: 0, DeviceID: deviceID, Note: 0, Velocity: 0, ID: messageID, Timestamp: timestampms}
					case msg.Is(midi.ResetMsg):
						midiMsg = MIDIMessage{Type: Reset, Channel: 0, DeviceID: deviceID, Note: 0, Velocity: 0, ID: messageID, Timestamp: timestampms}

					default:
						// Unknown message type, skip
						return
					}

					trimmedIDs := s.DataStore.AddMessage(midiMsg)
					s.EventStore.ProcessMessage(midiMsg)
					runtime.EventsEmit(s.ctx, "midi_message", &midiMsg)

					// Notify frontend if messages were trimmed due to limit
					if len(trimmedIDs) > 0 {
						runtime.EventsEmit(s.ctx, "midi_messages_trimmed", trimmedIDs)
					}
				}, midi.UseSysEx())

			case event := <-disconnected:
				in, err := midi.FindInPort(event.Device)
				if err != nil {
					runtime.LogError(s.ctx, err.Error())
					continue
				}
				in.Close()
			}
		}
	}()

	return nil
}

func (p *Scout) Stop() {
	if p.EventStore != nil {
		p.EventStore.Stop()
	}
	p.closeSession()
}

func (s *Scout) StartListen() {
	s.IsListening = true
}

func (s *Scout) StopListen() {
	s.IsListening = false
}

func listDevices(drv *driver.Driver) (map[string]bool, error) {
	devices := make(map[string]bool)

	ins, err := drv.Ins()

	must(err)

	for _, in := range ins {
		devices[in.String()] = true
	}

	outs, err := drv.Outs()

	must(err)

	for _, out := range outs {
		devices[out.String()] = true
	}

	return devices, nil
}

func (s *Scout) watchDevices(drv *driver.Driver, interval time.Duration, connected chan<- DeviceEvent, disconnected chan<- DeviceEvent) {
	lastDevices := make(map[string]bool)

	for {
		currentDevices, err := listDevices(drv)

		if err != nil {
			fmt.Println("Error listing devices:", err)
			continue
		}

		// Check for new connections
		for device := range currentDevices {
			if _, exists := lastDevices[device]; !exists {
				connected <- DeviceEvent{Device: device}
			}
		}

		// Check for disconnections
		for device := range lastDevices {
			if _, exists := currentDevices[device]; !exists {
				disconnected <- DeviceEvent{Device: device}
			}
		}

		if len(currentDevices) != len(lastDevices) {
			runtime.EventsEmit(s.ctx, "connected_devices", currentDevices)
			lastDevices = currentDevices
		}

		time.Sleep(interval)
	}
}
