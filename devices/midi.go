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

const (
	NoteOn          = "NoteOn"
	NoteOff         = "NoteOff"
	ProgramChange   = "ProgramChange"
	ControlChange   = "ControlChange"
	Aftertouch      = "Aftertouch"
	PitchBend       = "PitchBend"
	ChannelPressure = "ChannelPressure"
	SysEx           = "SysEx"
) // MIDI message types

type MIDIMessage struct {
	Type     string
	Channel  int
	DeviceID string
	Note     int
	Velocity int
	ID       int
	Data     []byte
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

					messageID = messageID + 1

					switch {
					case msg.GetSysEx(&bt):
						fmt.Printf("got sysex: % X\n", bt)
					case msg.GetNoteStart(&ch, &key, &vel):
						s.DataStore.AddMessage(MIDIMessage{Type: NoteOn, Channel: int(ch), DeviceID: in.String(), Note: int(key), Velocity: int(vel), ID: messageID})
						runtime.EventsEmit(s.ctx, "midi_message", &MIDIMessage{Type: NoteOn, Channel: int(ch), DeviceID: in.String(), Note: int(key), Velocity: int(vel), ID: messageID})
					case msg.GetNoteEnd(&ch, &key):
						s.DataStore.AddMessage(MIDIMessage{Type: NoteOff, Channel: int(ch), DeviceID: in.String(), Note: int(key), Velocity: int(vel), ID: messageID})
						runtime.EventsEmit(s.ctx, "midi_message", &MIDIMessage{Type: NoteOff, Channel: int(ch), DeviceID: in.String(), Note: int(key), Velocity: int(vel), ID: messageID})
					case msg.GetControlChange(&ch, &key, &vel):
						s.DataStore.AddMessage(MIDIMessage{Type: ControlChange, Channel: int(ch), DeviceID: in.String(), Note: int(key), Velocity: int(vel), ID: messageID})
					case msg.GetProgramChange(&ch, &key):
						s.DataStore.AddMessage(MIDIMessage{Type: ProgramChange, Channel: int(ch), DeviceID: in.String(), Note: int(key), Velocity: int(vel), ID: messageID})
					case msg.GetAfterTouch(&ch, &pressure):
						s.DataStore.AddMessage(MIDIMessage{Type: Aftertouch, Channel: int(ch), DeviceID: in.String(), Note: int(key), Velocity: int(vel), ID: messageID})
					case msg.GetPitchBend(&ch, &relative, &absolute):
						s.DataStore.AddMessage(MIDIMessage{Type: PitchBend, Channel: int(ch), DeviceID: in.String(), Note: int(key), Velocity: int(vel), ID: messageID})
					case msg.GetSysEx(&bt):
						s.DataStore.AddMessage(MIDIMessage{Type: SysEx, Channel: int(ch), DeviceID: in.String(), Note: int(key), Velocity: int(vel), ID: messageID, Data: bt})
					default:
						// ignore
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
