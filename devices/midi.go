package devices

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"
	"gitlab.com/gomidi/midi/v2"
	"gitlab.com/gomidi/midi/v2/drivers"
	driver "gitlab.com/gomidi/midi/v2/drivers/rtmididrv"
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

// OutputSpy represents a spy on an output port (MIDI thru)
type OutputSpy struct {
	VirtualIn drivers.In
	RealOut   drivers.Out
	Name      string
	stopFunc  func()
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

	// Virtual destination
	VirtualIn        drivers.In
	IsVirtualEnabled bool

	// Output spies
	OutputSpies   map[string]*OutputSpy
	outputSpyLock sync.RWMutex
}

func must(err error) {
	if err != nil {
		panic(err.Error())
	}
}

func (s *Scout) closeSession() error {
	// Clean up virtual destination
	s.DisableVirtualDestination()

	// Clean up all output spies
	for name := range s.OutputSpies {
		s.UnspyOutput(name)
	}

	return s.Driver.Close()
}

// NewScout returns a new instance of Scout
func NewScout() *Scout {
	return &Scout{
		DataStore:   NewMidiDataStore(),
		IsListening: true,
		OutputSpies: make(map[string]*OutputSpy),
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

// createMessageHandler creates a MIDI message handler for a given device ID
func (s *Scout) createMessageHandler(deviceID string) func(msg midi.Message, timestampms int32) {
	return func(msg midi.Message, timestampms int32) {
		if !s.IsListening {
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
			return
		}

		trimmedIDs := s.DataStore.AddMessage(midiMsg)
		s.EventStore.ProcessMessage(midiMsg)
		runtime.EventsEmit(s.ctx, "midi_message", &midiMsg)

		if len(trimmedIDs) > 0 {
			runtime.EventsEmit(s.ctx, "midi_messages_trimmed", trimmedIDs)
		}
	}
}

// EnableVirtualDestination creates a virtual MIDI input port that other apps can send to
func (s *Scout) EnableVirtualDestination() error {
	if s.IsVirtualEnabled {
		return nil // Already enabled
	}

	virtualIn, err := s.Driver.OpenVirtualIn("MIDIScout")
	if err != nil {
		runtime.LogError(s.ctx, "Failed to create virtual MIDI port: "+err.Error())
		return err
	}

	s.VirtualIn = virtualIn
	s.IsVirtualEnabled = true

	_, err = midi.ListenTo(virtualIn, s.createMessageHandler("MIDIScout (Virtual)"), midi.UseSysEx())
	if err != nil {
		s.VirtualIn.Close()
		s.VirtualIn = nil
		s.IsVirtualEnabled = false
		return err
	}

	fmt.Println("Virtual MIDI destination enabled: MIDIScout")
	runtime.EventsEmit(s.ctx, "virtual_enabled", true)
	return nil
}

// DisableVirtualDestination closes the virtual MIDI input port
func (s *Scout) DisableVirtualDestination() {
	if !s.IsVirtualEnabled || s.VirtualIn == nil {
		return
	}

	s.VirtualIn.Close()
	s.VirtualIn = nil
	s.IsVirtualEnabled = false

	fmt.Println("Virtual MIDI destination disabled")
	runtime.EventsEmit(s.ctx, "virtual_enabled", false)
}

// GetOutputPorts returns a list of available MIDI output port names (excluding our own virtual ports)
func (s *Scout) GetOutputPorts() []string {
	outs, err := s.Driver.Outs()
	if err != nil {
		runtime.LogError(s.ctx, "Failed to get output ports: "+err.Error())
		return []string{}
	}

	var names []string
	for _, out := range outs {
		name := out.String()
		// Filter out our own virtual ports
		if !strings.HasPrefix(name, "MIDIScout") {
			names = append(names, name)
		}
	}
	return names
}

// SpyOnOutput creates a virtual input that forwards MIDI to the specified output while logging
func (s *Scout) SpyOnOutput(outputName string) error {
	s.outputSpyLock.Lock()
	defer s.outputSpyLock.Unlock()

	// Check if already spying
	if _, exists := s.OutputSpies[outputName]; exists {
		return nil
	}

	// Find the real output port
	out, err := midi.FindOutPort(outputName)
	if err != nil {
		runtime.LogError(s.ctx, "Failed to find output port: "+err.Error())
		return err
	}

	// Open the real output for sending
	err = out.Open()
	if err != nil {
		runtime.LogError(s.ctx, "Failed to open output port: "+err.Error())
		return err
	}

	// Create virtual input with spy name
	virtualName := "MIDIScout Spy: " + outputName
	virtualIn, err := s.Driver.OpenVirtualIn(virtualName)
	if err != nil {
		runtime.LogError(s.ctx, "Failed to create spy port: "+err.Error())
		return err
	}

	// Create message handler that logs and forwards
	deviceID := virtualName
	stopFunc, err := midi.ListenTo(virtualIn, func(msg midi.Message, timestampms int32) {
		// Log the message
		s.createMessageHandler(deviceID)(msg, timestampms)

		// Forward to real output
		out.Send(msg)
	}, midi.UseSysEx())

	if err != nil {
		virtualIn.Close()
		out.Close()
		return err
	}

	spy := &OutputSpy{
		VirtualIn: virtualIn,
		RealOut:   out,
		Name:      outputName,
		stopFunc:  stopFunc,
	}
	s.OutputSpies[outputName] = spy

	fmt.Printf("Started spying on output: %s (use '%s' as destination)\n", outputName, virtualName)
	runtime.EventsEmit(s.ctx, "spy_started", outputName)
	return nil
}

// UnspyOutput stops spying on an output port
func (s *Scout) UnspyOutput(outputName string) {
	s.outputSpyLock.Lock()
	defer s.outputSpyLock.Unlock()

	spy, exists := s.OutputSpies[outputName]
	if !exists {
		return
	}

	if spy.stopFunc != nil {
		spy.stopFunc()
	}
	if spy.VirtualIn != nil {
		spy.VirtualIn.Close()
	}
	if spy.RealOut != nil {
		spy.RealOut.Close()
	}

	delete(s.OutputSpies, outputName)

	fmt.Printf("Stopped spying on output: %s\n", outputName)
	runtime.EventsEmit(s.ctx, "spy_stopped", outputName)
}

// GetSpyingOutputs returns the list of outputs currently being spied on
func (s *Scout) GetSpyingOutputs() []string {
	s.outputSpyLock.RLock()
	defer s.outputSpyLock.RUnlock()

	var names []string
	for name := range s.OutputSpies {
		names = append(names, name)
	}
	return names
}

// IsVirtualDestinationEnabled returns whether the virtual destination is enabled
func (s *Scout) IsVirtualDestinationEnabled() bool {
	return s.IsVirtualEnabled
}
