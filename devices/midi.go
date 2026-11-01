package devices

import (
	"fmt"
	"github.com/google/uuid"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"gitlab.com/gomidi/midi/v2"
	"gitlab.com/gomidi/midi/v2/drivers"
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

// maxSysExBytes bounds the driver reader's SysEx buffer. gomidi v2.0.30
// indexes a fixed-size buffer without bounds checks, so any SysEx past the
// configured size panics the whole process. 1 MiB far exceeds any real MIDI
// SysEx (the wire carries ~3,125 bytes/sec), so the panic is unreachable for
// valid traffic while keeping the per-message allocation transient and small.
const maxSysExBytes = 1 << 20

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
	VirtualIn  drivers.In
	RealOut    drivers.Out
	Name       string
	stopFunc   func()
	ownsOutput bool
	sendLock   sync.Mutex
	closed     bool
}

type Scout struct {
	lifecycle        scoutLifecycle
	watchTicks       <-chan time.Time
	In               *midi.InPorts
	Out              *midi.OutPorts
	Driver           MIDIDriver
	NotesState       notesState
	ConnectedDevices []string
	emitter          EventEmitter
	DataStore        *MidiDataStore
	EventStore       *EventStore
	listening        atomic.Bool
	messageID        atomic.Int64
	eventID          atomic.Int64

	// Virtual destination
	VirtualIn        drivers.In
	IsVirtualEnabled bool

	// Virtual output
	VirtualOut          drivers.Out
	virtualOutSendFunc  func(midi.Message) error
	IsVirtualOutEnabled bool
	virtualOutputRoute  string
	heldOutputNotes     map[string]heldNote

	// Output spies
	OutputSpies map[string]*OutputSpy
}

// NewScout returns a new instance of Scout
func NewScout(emitter EventEmitter) *Scout {
	scout := &Scout{
		DataStore:   NewMidiDataStore(),
		lifecycle:   scoutLifecycle{cancel: make(chan struct{})},
		OutputSpies: make(map[string]*OutputSpy),
		emitter:     emitter,
	}
	scout.StartListen()
	return scout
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

// listenToInput preserves complete message bytes from the driver's Reader. Its
// documented padding is removed, but unlike midi.ListenTo, data is not rebuilt
// (gomidi v2.0.30 rebuilds SPP with its bytes swapped). Native ignore defaults stay
// unchanged. Forwarding is independent of capture admission, including Pause.
func (s *Scout) listenToInput(in drivers.In, deviceID string, forward func([]byte) error) (func(), error) {
	opened := !in.IsOpen()
	if opened {
		if err := in.Open(); err != nil {
			return nil, err
		}
	}
	var active atomic.Bool
	active.Store(true)
	handler := s.createMessageHandler(deviceID)
	sessionCancel := s.lifecycle.cancel
	stop, err := in.Listen(func(packet []byte, timestamp int32) {
		if !active.Load() {
			return
		}
		select {
		case <-sessionCancel:
			return
		default:
		}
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
	}, drivers.ListenConfig{SysEx: true, SysExBufferSize: maxSysExBytes})
	if err != nil {
		active.Store(false)
		if stop != nil {
			stop()
		}
		if opened {
			in.Close()
		}
		return nil, err
	}
	var once sync.Once
	return func() {
		once.Do(func() {
			active.Store(false)
			if stop != nil {
				stop()
			}
		})
	}, nil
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
	// A callback retains its session store even if Scout is restarted.
	eventStore := s.EventStore
	sessionCancel := s.lifecycle.cancel
	return func(msg midi.Message, timestampms int32) {
		select {
		case <-sessionCancel:
			return
		default:
		}
		if !s.IsListening() || !validMIDIPacket(msg) {
			return
		}

		// Snapshot desktop recording ownership at admission, before any store/group
		// emission can delay this packet. Public MIDI/group delivery order is unchanged.
		var record func(*MIDIMessage)
		if observer, ok := s.emitter.(interface{ MIDIAdmission() func(*MIDIMessage) }); ok {
			record = observer.MIDIAdmission()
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
		if record != nil {
			record(&midiMsg)
		}
		eventStore.ProcessMessage(midiMsg)
		s.emitter.Emit("midi_message", &midiMsg)

		if len(trimmedIDs) > 0 {
			s.emitter.Emit("midi_messages_trimmed", trimmedIDs)
		}
	}
}

// EnableVirtualDestination creates a virtual MIDI input port that other apps can send to
func (s *Scout) EnableVirtualDestination() (err error) {
	var notice deviceNotice
	s.lifecycle.resources.Lock()
	defer func() {
		s.lifecycle.resources.Unlock()
		if err != nil {
			s.emitter.LogError("Enable virtual MIDI destination: " + err.Error())
		}
		if notice.event != "" {
			s.emitter.LogInfo("Virtual MIDI destination enabled: MIDIScout")
			s.notifyDevices([]deviceNotice{notice})
		}
	}()
	if s.IsVirtualEnabled {
		return nil
	}
	if s.Driver == nil || s.lifecycle.stopped || s.lifecycle.startFailed {
		return fmt.Errorf("MIDI session is not running")
	}
	virtualIn, err := s.Driver.OpenVirtualIn("MIDIScout")
	if err != nil {
		return err
	}
	stop, err := s.listenToInput(virtualIn, "MIDIScout (Virtual)", nil)
	if err != nil {
		virtualIn.Close()
		return err
	}
	s.VirtualIn = virtualIn
	s.IsVirtualEnabled = true
	s.lifecycle.virtualStop = stop
	s.reconcileInputSources()
	notice = s.resourceStateNotice("destination", "virtual_enabled", true)
	return nil
}

// DisableVirtualDestination releases only this Scout's virtual listener and port.
func (s *Scout) DisableVirtualDestination() {
	s.lifecycle.resources.Lock()
	notices := s.disableVirtualDestination()
	s.lifecycle.resources.Unlock()
	s.notifyDevices(notices)
}

// Resource cleanup helpers require lifecycle.resources; notifications are returned
// to the caller so no session/resource lock spans an arbitrary emitter call.
func (s *Scout) disableVirtualDestination() []deviceNotice {
	if s.VirtualIn == nil {
		return nil
	}
	if s.lifecycle.virtualStop != nil {
		s.lifecycle.virtualStop()
		s.lifecycle.virtualStop = nil
	}
	err := s.VirtualIn.Close()
	s.VirtualIn = nil
	s.IsVirtualEnabled = false
	notices := []deviceNotice{{info: "Virtual MIDI destination disabled"}, s.resourceStateNotice("destination", "virtual_enabled", false)}
	if err != nil {
		notices = append(notices, deviceNotice{err: fmt.Errorf("close virtual MIDI destination: %w", err)})
	}
	return append(notices, s.reconcileInputSources()...)
}

// GetOutputPorts preserves the legacy log-and-empty failure contract.
func (s *Scout) GetOutputPorts() []string {
	names, err := s.ReadOutputPorts()
	if err != nil {
		s.emitter.LogError("Failed to get output ports: " + err.Error())
		return []string{}
	}
	return names
}

// ReadOutputPorts reports unavailable/enumeration failures to recoverable GUI reads.
func (s *Scout) ReadOutputPorts() ([]string, error) {
	s.lifecycle.resources.Lock()
	defer s.lifecycle.resources.Unlock()
	if s.Driver == nil || s.lifecycle.stopped || s.lifecycle.startFailed {
		return nil, fmt.Errorf("MIDI session is not running")
	}
	outs, err := s.Driver.Outs()
	if err != nil {
		return nil, fmt.Errorf("enumerating MIDI outputs: %w", err)
	}
	names := []string{}
	for _, out := range outs {
		name := out.String()
		if !strings.HasPrefix(name, "MIDIScout") {
			names = append(names, name)
		}
	}
	return names, nil
}

// SpyOnOutput creates a virtual input that forwards MIDI to the specified output while logging
func (s *Scout) SpyOnOutput(outputName string) (err error) {
	s.lifecycle.resources.Lock()
	var notice deviceNotice
	defer func() {
		s.lifecycle.resources.Unlock()
		if err != nil {
			s.emitter.LogError("Spy on MIDI output " + outputName + ": " + err.Error())
		}
		if notice.event != "" {
			s.emitter.LogInfo(fmt.Sprintf("Started spying on output: %s (use 'MIDIScout Spy: %s' as destination)", outputName, outputName))
			s.notifyDevices([]deviceNotice{notice})
		}
	}()
	if _, exists := s.OutputSpies[outputName]; exists {
		return nil
	}
	out, err := s.findOutputPort(outputName)
	if err != nil {
		return err
	}
	ownsOutput := !out.IsOpen()
	if ownsOutput {
		if err = out.Open(); err != nil {
			return err
		}
	}
	defer func() {
		if err != nil && ownsOutput {
			out.Close()
		}
	}()
	virtualName := "MIDIScout Spy: " + outputName
	virtualIn, err := s.Driver.OpenVirtualIn(virtualName)
	if err != nil {
		return err
	}
	spy := &OutputSpy{VirtualIn: virtualIn, RealOut: out, Name: outputName, ownsOutput: ownsOutput}
	stop, err := s.listenToInput(virtualIn, virtualName, func(packet []byte) error {
		spy.sendLock.Lock()
		defer spy.sendLock.Unlock()
		if spy.closed {
			return nil
		}
		return out.Send(packet)
	})
	if err != nil {
		virtualIn.Close()
		return err
	}
	spy.stopFunc = stop
	s.OutputSpies[outputName] = spy
	s.reconcileInputSources()
	notice = s.resourceStateNotice("spy:"+outputName, "spy_started", outputName)
	return nil
}

// UnspyOutput stops the owned listener before closing its input and any output
// handle opened by this spy. Borrowed output handles remain open.
func (s *Scout) UnspyOutput(outputName string) {
	s.lifecycle.resources.Lock()
	notices := s.unspyOutput(outputName)
	s.lifecycle.resources.Unlock()
	s.notifyDevices(notices)
}

func (s *Scout) unspyOutput(outputName string) []deviceNotice {
	spy, exists := s.OutputSpies[outputName]
	if !exists {
		return nil
	}
	if spy.stopFunc != nil {
		spy.stopFunc()
	}
	spy.sendLock.Lock()
	spy.closed = true
	var notices []deviceNotice
	if spy.VirtualIn != nil {
		if err := spy.VirtualIn.Close(); err != nil {
			notices = append(notices, deviceNotice{err: err})
		}
	}
	if spy.RealOut != nil && spy.ownsOutput {
		if err := spy.RealOut.Close(); err != nil {
			notices = append(notices, deviceNotice{err: err})
		}
	}
	spy.sendLock.Unlock()
	delete(s.OutputSpies, outputName)
	notices = append(notices, deviceNotice{info: "Stopped spying on output: " + outputName}, s.resourceStateNotice("spy:"+outputName, "spy_stopped", outputName))
	return append(notices, s.reconcileInputSources()...)
}

// GetSpyingOutputs returns the list of outputs currently being spied on.
func (s *Scout) GetSpyingOutputs() []string {
	s.lifecycle.resources.Lock()
	defer s.lifecycle.resources.Unlock()
	var names []string
	for name := range s.OutputSpies {
		names = append(names, name)
	}
	return names
}

// IsVirtualDestinationEnabled returns whether the virtual destination is enabled
func (s *Scout) IsVirtualDestinationEnabled() bool {
	s.lifecycle.resources.Lock()
	defer s.lifecycle.resources.Unlock()
	return s.IsVirtualEnabled
}

// EnableVirtualOutput creates a virtual MIDI output port that appears as a MIDI input source in other apps
func (s *Scout) EnableVirtualOutput() (err error) {
	s.lifecycle.resources.Lock()
	var notice deviceNotice
	defer func() {
		s.lifecycle.resources.Unlock()
		if err != nil {
			s.emitter.LogError("Enable virtual MIDI output: " + err.Error())
		}
		if notice.event != "" {
			s.emitter.LogInfo("Virtual MIDI output enabled: MIDIScout Output")
			s.notifyDevices([]deviceNotice{notice})
		}
	}()
	if s.IsVirtualOutEnabled {
		return nil
	}
	if s.Driver == nil || s.lifecycle.stopped || s.lifecycle.startFailed {
		return fmt.Errorf("MIDI session is not running")
	}
	virtualOut, err := s.Driver.OpenVirtualOut("MIDIScout Output")
	if err != nil {
		return err
	}
	sendFunc, err := midi.SendTo(virtualOut)
	if err != nil {
		virtualOut.Close()
		return err
	}
	s.VirtualOut = virtualOut
	s.virtualOutSendFunc = sendFunc
	s.virtualOutputRoute = uuid.NewString()
	s.heldOutputNotes = make(map[string]heldNote)
	s.IsVirtualOutEnabled = true
	notice = s.resourceStateNotice("output", "virtual_output_enabled", true)
	return nil
}

// DisableVirtualOutput closes only this Scout's virtual output.
func (s *Scout) DisableVirtualOutput() {
	s.lifecycle.resources.Lock()
	notices := s.disableVirtualOutput()
	s.lifecycle.resources.Unlock()
	s.notifyDevices(notices)
}

func (s *Scout) disableVirtualOutput() []deviceNotice {
	if s.VirtualOut == nil {
		return nil
	}
	notices := s.flushHeldOutputNotes()
	err := s.VirtualOut.Close()
	s.virtualOutputRoute = ""
	s.VirtualOut = nil
	s.virtualOutSendFunc = nil
	s.IsVirtualOutEnabled = false
	notices = append(notices, deviceNotice{info: "Virtual MIDI output disabled"}, s.resourceStateNotice("output", "virtual_output_enabled", false))
	if err != nil {
		notices = append(notices, deviceNotice{err: fmt.Errorf("close virtual MIDI output: %w", err)})
	}
	return notices
}

func (s *Scout) IsVirtualOutputEnabled() bool {
	s.lifecycle.resources.Lock()
	defer s.lifecycle.resources.Unlock()
	return s.IsVirtualOutEnabled
}

// sendVirtualOut sends a MIDI message through the virtual output port
func (s *Scout) sendVirtualOut(msg midi.Message) error {
	s.lifecycle.resources.Lock()
	defer s.lifecycle.resources.Unlock()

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
