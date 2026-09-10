package devices

import (
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"gitlab.com/gomidi/midi/v2"
	"gitlab.com/gomidi/midi/v2/drivers"
	driver "gitlab.com/gomidi/midi/v2/drivers/rtmididrv"
)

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
	// OriginalPacket is an immutable binary-string copy of the complete MIDI message
	// after driver framing, not OS/DIN transport framing. Never part of CLI/export JSON.
	OriginalPacket string `json:"-"`

	Type      string `json:"Type"`
	Channel   int    `json:"Channel"`   // 1-16 for channel messages, 0 for system messages
	DeviceID  string `json:"DeviceID"`  // Input port name
	Note      int    `json:"Note"`      // Note number, CC number, program number, etc.
	Velocity  int    `json:"Velocity"`  // Velocity, CC value, pressure, etc.
	ID        int    `json:"ID"`        // Sequential message ID
	Data      []int  `json:"Data"`      // Raw data for SysEx (as int array for JSON compatibility)
	Value     int    `json:"Value"`     // Generic value field (pitch bend, song position, etc.)
	Timestamp int32  `json:"Timestamp"` // Timestamp in milliseconds
}

// ExactHex is empty when original packet data is unavailable; never reconstruct it
// from normalized fields (notably NoteOff's historical zero velocity).
func (m MIDIMessage) ExactHex() string { return fmt.Sprintf("% X", m.OriginalPacket) }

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
	emitter          EventEmitter
	DataStore        *MidiDataStore
	EventStore       *EventStore
	listening        atomic.Bool
	messageID        atomic.Int64

	// Virtual destination
	VirtualIn        drivers.In
	IsVirtualEnabled bool

	// Virtual output
	VirtualOut          drivers.Out
	virtualOutSendFunc  func(midi.Message) error
	IsVirtualOutEnabled bool
	virtualOutLock      sync.Mutex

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

	// Clean up virtual output
	s.DisableVirtualOutput()

	// Clean up all output spies
	for name := range s.OutputSpies {
		s.UnspyOutput(name)
	}

	return s.Driver.Close()
}

// NewScout returns a new instance of Scout
func NewScout(emitter EventEmitter) *Scout {
	scout := &Scout{
		DataStore:   NewMidiDataStore(),
		OutputSpies: make(map[string]*OutputSpy),
		emitter:     emitter,
	}
	scout.StartListen()
	return scout
}

func (s *Scout) Start() error {
	s.EventStore = NewEventStore(s.emitter)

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
				s.emitter.LogInfo("Device connected: " + event.Device)

				in, err := midi.FindInPort(event.Device)
				if err != nil {
					s.emitter.LogError(err.Error())
					continue
				}

				_, err = s.listenToInput(in, in.String(), nil)

			case event := <-disconnected:
				in, err := midi.FindInPort(event.Device)
				if err != nil {
					s.emitter.LogError(err.Error())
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
	s.listening.Store(true)
}

// StopListen rejects new admissions. Already admitted callbacks may finish
// storing and emitting after it returns; no capture lock spans emitter calls.
func (s *Scout) StopListen() {
	s.listening.Store(false)
}

func (s *Scout) IsListening() bool {
	return s.listening.Load()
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
			s.emitter.LogError(fmt.Sprintf("Error listing devices: %v", err))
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
			s.emitter.Emit("connected_devices", currentDevices)
			lastDevices = currentDevices
		}

		time.Sleep(interval)
	}
}

// listenToInput preserves complete message bytes from the driver's Reader. Its
// documented padding is removed, but unlike midi.ListenTo, data is not rebuilt
// (gomidi v2.0.30 rebuilds SPP with its bytes swapped). Native ignore defaults stay
// unchanged. Forwarding is independent of capture admission, including Pause.
func (s *Scout) listenToInput(in drivers.In, deviceID string, forward func([]byte) error) (func(), error) {
	if !in.IsOpen() {
		if err := in.Open(); err != nil {
			return nil, err
		}
	}
	handler := s.createMessageHandler(deviceID)
	return in.Listen(func(packet []byte, timestamp int32) {
		if len(packet) == 3 {
			switch {
			case packet[0]>>4 == 0xC || packet[0]>>4 == 0xD || packet[0] == 0xF1 || packet[0] == 0xF3:
				if packet[2] == 0 {
					packet = packet[:2]
				}
			case packet[0] == 0xF6:
				if packet[1] == 0 && packet[2] == 0 {
					packet = packet[:1]
				}
			}
		}
		if !validMIDIPacket(packet) {
			return
		}
		handler(packet, timestamp)
		if forward != nil {
			if err := forward(packet); err != nil {
				s.emitter.LogError("Failed to forward MIDI message: " + err.Error())
			}
		}
	}, drivers.ListenConfig{SysEx: true})
}

// validMIDIPacket validates complete MIDI messages before gomidi getters index them.
func validMIDIPacket(msg midi.Message) bool {
	if len(msg) == 0 {
		return false
	}
	size := 0
	switch {
	case msg[0] >= 0x80 && msg[0] <= 0xEF:
		size = 3
		if msg[0]>>4 == 0xC || msg[0]>>4 == 0xD {
			size = 2
		}
	case msg[0] == 0xF0:
		if len(msg) < 3 || msg[len(msg)-1] != 0xF7 {
			return false
		}
		for _, b := range msg[1 : len(msg)-1] {
			if b >= 0x80 {
				return false
			}
		}
		return true
	case msg[0] == 0xF1 || msg[0] == 0xF3:
		size = 2
	case msg[0] == 0xF2:
		size = 3
	case msg[0] == 0xF6 || msg[0] == 0xF8 || msg[0] == 0xFA || msg[0] == 0xFB || msg[0] == 0xFC || msg[0] == 0xFE || msg[0] == 0xFF:
		size = 1
	default:
		return false
	}
	if len(msg) != size {
		return false
	}
	for _, b := range msg[1:] {
		if b >= 0x80 {
			return false
		}
	}
	return true
}

// createMessageHandler creates a MIDI message handler for a given device ID
func (s *Scout) createMessageHandler(deviceID string) func(msg midi.Message, timestampms int32) {
	return func(msg midi.Message, timestampms int32) {
		if !s.IsListening() || !validMIDIPacket(msg) {
			return
		}

		var bt []byte
		var ch, key, vel, pressure uint8
		var relative int16
		var absolute uint16
		var songNum uint8
		var mtc uint8

		messageID := int(s.messageID.Add(1))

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
		case msg[0] == 0xF2:
			// gomidi v2.0.30 swaps SPP bytes in both ListenTo and GetSPP.
			// Decode the original low-byte-first packet without that round trip.
			spp := uint16(msg[1]) | uint16(msg[2])<<7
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

		midiMsg.OriginalPacket = string(msg)
		trimmedIDs := s.DataStore.AddMessage(midiMsg)
		s.EventStore.ProcessMessage(midiMsg)
		s.emitter.Emit("midi_message", &midiMsg)

		if len(trimmedIDs) > 0 {
			s.emitter.Emit("midi_messages_trimmed", trimmedIDs)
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
		s.emitter.LogError("Failed to create virtual MIDI port: " + err.Error())
		return err
	}

	s.VirtualIn = virtualIn
	s.IsVirtualEnabled = true

	_, err = s.listenToInput(virtualIn, "MIDIScout (Virtual)", nil)
	if err != nil {
		s.VirtualIn.Close()
		s.VirtualIn = nil
		s.IsVirtualEnabled = false
		return err
	}

	s.emitter.LogInfo("Virtual MIDI destination enabled: MIDIScout")
	s.emitter.Emit("virtual_enabled", true)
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

	s.emitter.LogInfo("Virtual MIDI destination disabled")
	s.emitter.Emit("virtual_enabled", false)
}

// GetOutputPorts returns a list of available MIDI output port names (excluding our own virtual ports)
func (s *Scout) GetOutputPorts() []string {
	outs, err := s.Driver.Outs()
	if err != nil {
		s.emitter.LogError("Failed to get output ports: " + err.Error())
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
		s.emitter.LogError("Failed to find output port: " + err.Error())
		return err
	}

	// Open the real output for sending
	err = out.Open()
	if err != nil {
		s.emitter.LogError("Failed to open output port: " + err.Error())
		return err
	}

	// Create virtual input with spy name
	virtualName := "MIDIScout Spy: " + outputName
	virtualIn, err := s.Driver.OpenVirtualIn(virtualName)
	if err != nil {
		s.emitter.LogError("Failed to create spy port: " + err.Error())
		return err
	}

	// Create message handler that logs and forwards
	deviceID := virtualName
	stopFunc, err := s.listenToInput(virtualIn, deviceID, out.Send)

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

	s.emitter.LogInfo(fmt.Sprintf("Started spying on output: %s (use '%s' as destination)", outputName, virtualName))
	s.emitter.Emit("spy_started", outputName)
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

	s.emitter.LogInfo(fmt.Sprintf("Stopped spying on output: %s", outputName))
	s.emitter.Emit("spy_stopped", outputName)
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

// EnableVirtualOutput creates a virtual MIDI output port that appears as a MIDI input source in other apps
func (s *Scout) EnableVirtualOutput() error {
	s.virtualOutLock.Lock()
	defer s.virtualOutLock.Unlock()

	if s.IsVirtualOutEnabled {
		return nil // Already enabled
	}

	virtualOut, err := s.Driver.OpenVirtualOut("MIDIScout Output")
	if err != nil {
		s.emitter.LogError("Failed to create virtual MIDI output port: " + err.Error())
		return err
	}

	sendFunc, err2 := midi.SendTo(virtualOut)
	if err2 != nil {
		virtualOut.Close()
		s.emitter.LogError("Failed to initialize MIDI output sender: " + err2.Error())
		return err2
	}

	s.VirtualOut = virtualOut
	s.virtualOutSendFunc = sendFunc
	s.IsVirtualOutEnabled = true

	s.emitter.LogInfo("Virtual MIDI output enabled: MIDIScout Output")
	s.emitter.Emit("virtual_output_enabled", true)
	return nil
}

// DisableVirtualOutput closes the virtual MIDI output port
func (s *Scout) DisableVirtualOutput() {
	s.virtualOutLock.Lock()
	defer s.virtualOutLock.Unlock()

	if !s.IsVirtualOutEnabled || s.VirtualOut == nil {
		return
	}

	s.VirtualOut.Close()
	s.VirtualOut = nil
	s.virtualOutSendFunc = nil
	s.IsVirtualOutEnabled = false

	s.emitter.LogInfo("Virtual MIDI output disabled")
	s.emitter.Emit("virtual_output_enabled", false)
}

// IsVirtualOutputEnabled returns whether the virtual output is enabled
func (s *Scout) IsVirtualOutputEnabled() bool {
	return s.IsVirtualOutEnabled
}

// sendVirtualOut sends a MIDI message through the virtual output port
func (s *Scout) sendVirtualOut(msg midi.Message) error {
	s.virtualOutLock.Lock()
	defer s.virtualOutLock.Unlock()

	if !s.IsVirtualOutEnabled || s.virtualOutSendFunc == nil {
		return fmt.Errorf("virtual output is not enabled")
	}

	return s.virtualOutSendFunc(msg)
}

// SendNoteOn sends a NoteOn message through the virtual output (channel is 1-based)
func (s *Scout) SendNoteOn(channel, key, velocity uint8) error {
	return s.sendVirtualOut(midi.NoteOn(channel-1, key, velocity))
}

// SendNoteOff sends a NoteOff message through the virtual output (channel is 1-based)
func (s *Scout) SendNoteOff(channel, key uint8) error {
	return s.sendVirtualOut(midi.NoteOff(channel-1, key))
}

// SendControlChange sends a ControlChange message through the virtual output (channel is 1-based)
func (s *Scout) SendControlChange(channel, controller, value uint8) error {
	return s.sendVirtualOut(midi.ControlChange(channel-1, controller, value))
}

// SendProgramChange sends a ProgramChange message through the virtual output (channel is 1-based)
func (s *Scout) SendProgramChange(channel, program uint8) error {
	return s.sendVirtualOut(midi.ProgramChange(channel-1, program))
}

// SendPitchBend sends a PitchBend message through the virtual output (channel is 1-based)
func (s *Scout) SendPitchBend(channel uint8, value int16) error {
	return s.sendVirtualOut(midi.Pitchbend(channel-1, value))
}

// SendAfterTouch sends a ChannelPressure/AfterTouch message through the virtual output (channel is 1-based)
func (s *Scout) SendAfterTouch(channel, pressure uint8) error {
	return s.sendVirtualOut(midi.AfterTouch(channel-1, pressure))
}

// SendPolyAfterTouch sends a PolyAfterTouch message through the virtual output (channel is 1-based)
func (s *Scout) SendPolyAfterTouch(channel, key, pressure uint8) error {
	return s.sendVirtualOut(midi.PolyAfterTouch(channel-1, key, pressure))
}

// SendSysEx sends a SysEx message through the virtual output (data should NOT include F0/F7 framing)
func (s *Scout) SendSysEx(data []byte) error {
	return s.sendVirtualOut(midi.SysEx(data))
}
