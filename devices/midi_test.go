package devices

import (
	"encoding/json"
	"errors"
	"fmt"
	"gitlab.com/gomidi/midi/v2/drivers"
	"reflect"
	"sync"
	"testing"
	"time"

	"gitlab.com/gomidi/midi/v2"
)

func captureScout(t *testing.T) (*Scout, *MockEventEmitter) {
	t.Helper()
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)
	scout.EventStore = NewEventStore(emitter)
	t.Cleanup(scout.EventStore.Stop)
	return scout, emitter
}

func TestCaptureConcurrentInputsHaveUniqueIDs(t *testing.T) {
	scout, emitter := captureScout(t)
	var wg sync.WaitGroup
	start := make(chan struct{})
	for _, name := range []string{"Physical fixture", "Virtual fixture"} {
		handler := scout.createMessageHandler(name)
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			for i := 0; i < 200; i++ {
				handler(midi.Message{0xC0, 12}, int32(i))
			}
		}()
	}
	close(start)
	wg.Wait()
	stored := scout.DataStore.GetAllMessages()
	emitted := emitter.EventsByName("midi_message")
	if len(stored) != 400 || len(emitted) != 400 {
		t.Fatalf("stored=%d emitted=%d; want 400 each", len(stored), len(emitted))
	}
	ids := map[int]bool{}
	for _, msg := range stored {
		if msg.ID <= 0 || ids[msg.ID] {
			t.Fatalf("duplicate/nonpositive ID %d", msg.ID)
		}
		ids[msg.ID] = true
	}
	for _, event := range emitted {
		id := event.Data[0].(*MIDIMessage).ID
		if !ids[id] {
			t.Fatalf("emitted duplicate or unstored ID %d", id)
		}
		delete(ids, id)
	}
}

func TestCapturePauseResumeConcurrentCallbacks(t *testing.T) {
	scout, _ := captureScout(t)
	handler := scout.createMessageHandler("Input")
	var wg sync.WaitGroup
	wg.Add(2)
	go func() {
		defer wg.Done()
		for i := 0; i < 1000; i++ {
			scout.StopListen()
			scout.StartListen()
		}
	}()
	go func() {
		defer wg.Done()
		for i := 0; i < 1000; i++ {
			handler(midi.Message{0xC0, 12}, int32(i))
		}
	}()
	wg.Wait()
	scout.StopListen()
	before := len(scout.DataStore.GetAllMessages())
	handler(midi.Message{0xC0, 12}, 1001)
	if len(scout.DataStore.GetAllMessages()) != before {
		t.Fatal("paused capture admitted a new message")
	}
	scout.StartListen()
	handler(midi.Message{0xC0, 12}, 1002)
	if len(scout.DataStore.GetAllMessages()) != before+1 {
		t.Fatal("resume did not admit message")
	}
}

// readerInput uses the same Reader as rtmididrv, without OS ports or physical MIDI.
// It characterizes packet reconstruction/padding at Reader -> Scout input adapter (formerly Reader -> ListenTo -> Scout).
type readerInput struct {
	name      string
	open      bool
	reader    *drivers.Reader
	config    drivers.ListenConfig
	openErr   error
	listenErr error
	callback  func([]byte, int32)
}

func (p *readerInput) Open() error {
	if p.openErr != nil {
		return p.openErr
	}
	p.open = true
	return nil
}
func (p *readerInput) Close() error            { p.open = false; return nil }
func (p *readerInput) IsOpen() bool            { return p.open }
func (p *readerInput) Number() int             { return 0 }
func (p *readerInput) String() string          { return p.name }
func (p *readerInput) Underlying() interface{} { return nil }
func (p *readerInput) Listen(callback func([]byte, int32), config drivers.ListenConfig) (func(), error) {
	if p.listenErr != nil {
		return nil, p.listenErr
	}
	p.callback = callback
	p.config = config
	p.reader = drivers.NewReader(config, callback)
	return func() {}, nil
}

func TestCaptureReaderDecoderParity(t *testing.T) {
	cases := []struct {
		name   string
		packet []byte
		want   MIDIMessage
	}{
		{"note on", []byte{0x91, 60, 100}, MIDIMessage{Type: NoteOn, Channel: 2, Note: 60, Velocity: 100}},
		{"note off release", []byte{0x80, 60, 69}, MIDIMessage{Type: NoteOff, Channel: 1, Note: 60}},
		{"zero velocity note on", []byte{0x90, 60, 0}, MIDIMessage{Type: NoteOff, Channel: 1, Note: 60}},
		{"CC", []byte{0xBF, 1, 127}, MIDIMessage{Type: ControlChange, Channel: 16, Note: 1, Velocity: 127}},
		{"program", []byte{0xC0, 12}, MIDIMessage{Type: ProgramChange, Channel: 1, Note: 12}},
		{"poly pressure", []byte{0xA0, 60, 42}, MIDIMessage{Type: Aftertouch, Channel: 1, Note: 60, Velocity: 42}},
		{"channel pressure", []byte{0xD0, 42}, MIDIMessage{Type: ChannelPressure, Channel: 1, Velocity: 42}},
		{"pitch minimum", []byte{0xE0, 0, 0}, MIDIMessage{Type: PitchBend, Channel: 1, Value: 0}},
		{"pitch center", []byte{0xE0, 0, 64}, MIDIMessage{Type: PitchBend, Channel: 1, Value: 8192}},
		{"pitch maximum", []byte{0xE0, 127, 127}, MIDIMessage{Type: PitchBend, Channel: 1, Value: 16383}},
		{"SysEx", []byte{0xF0, 0x7D, 1, 0xF7}, MIDIMessage{Type: SysEx, Data: []int{125, 1}}},
		{"song position", []byte{0xF2, 1, 2}, MIDIMessage{Type: SongPosition, Value: 257}},
		{"song select", []byte{0xF3, 5}, MIDIMessage{Type: SongSelect, Note: 5}},
		{"quarter frame", []byte{0xF1, 0x35}, MIDIMessage{Type: QuarterFrame, Value: 53}},
		{"tune", []byte{0xF6}, MIDIMessage{Type: TuneRequest}},
		{"clock", []byte{0xF8}, MIDIMessage{Type: TimingClock}},
		{"start", []byte{0xFA}, MIDIMessage{Type: Start}},
		{"continue", []byte{0xFB}, MIDIMessage{Type: Continue}},
		{"stop", []byte{0xFC}, MIDIMessage{Type: Stop}},
		{"active sensing", []byte{0xFE}, MIDIMessage{Type: ActiveSensing}},
		{"reset", []byte{0xFF}, MIDIMessage{Type: Reset}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var firstJSON string
			for _, name := range []string{"Physical fixture", "MIDIScout (Virtual)"} {
				scout, emitter := captureScout(t)
				port := &readerInput{name: name}
				stop, err := scout.listenToInput(port, name, nil)
				if err != nil {
					t.Fatal(err)
				}
				defer stop()
				if !port.config.SysEx || port.config.TimeCode || port.config.ActiveSense {
					t.Fatalf("listener defaults changed: %+v", port.config)
				}
				buffer := append([]byte(nil), tc.packet...)
				port.reader.EachMessage(buffer, 123)
				for i := range buffer {
					buffer[i] = 0
				}

				stored := scout.DataStore.GetAllMessages()
				if len(stored) != 1 || len(emitter.EventsByName("midi_message")) != 1 {
					t.Fatalf("expected one captured packet: %+v", stored)
				}
				if stored[0].ExactHex() != fmt.Sprintf("% X", tc.packet) {
					t.Fatalf("original packet=%s want=% X", stored[0].ExactHex(), tc.packet)
				}
				want := tc.want
				want.DeviceID, want.Timestamp, want.ID = name, 123, stored[0].ID
				// Compare public JSON, not private preservation metadata.
				gotJSON, _ := json.Marshal(stored[0])
				wantJSON, _ := json.Marshal(want)
				if string(gotJSON) != string(wantJSON) {
					t.Fatalf("got %s want %s", gotJSON, wantJSON)
				}
				parity := stored[0]
				parity.DeviceID, parity.ID = "", 0
				parityJSON, _ := json.Marshal(parity)
				if firstJSON != "" && firstJSON != string(parityJSON) {
					t.Fatalf("physical/virtual differ: %s / %s", firstJSON, parityJSON)
				}
				firstJSON = string(parityJSON)
			}
		})
	}
}

func TestCaptureMalformedPacketsAreRejected(t *testing.T) {
	for _, packet := range []midi.Message{nil, {}, {0x90}, {0x90, 60}, {0xC0}, {0xF2, 1}, {0xF0, 1}, {0xF0, 0x80, 0xF7}, {0x90, 0x80, 1}, {0x90, 60, 100, 1}, {0xF8, 1}, {0x01, 2, 3}, {0xF4}, {0xF5}, {0xF7}, {0xF9}, {0xFD}} {
		t.Run(fmt.Sprintf("% X", []byte(packet)), func(t *testing.T) {
			scout, emitter := captureScout(t)
			scout.createMessageHandler("Input")(packet, 1)
			if len(scout.DataStore.GetAllMessages()) != 0 || len(emitter.EventsByName("midi_message")) != 0 {
				t.Fatal("malformed packet was captured")
			}
		})
	}
}

func TestCapturePreservesOriginalPacketOutsidePublicJSON(t *testing.T) {
	scout, emitter := captureScout(t)
	packet := midi.Message{0x80, 0x3C, 0x45}
	scout.createMessageHandler("Input")(packet, 123)
	packet[2] = 0
	stored := scout.DataStore.GetAllMessages()[0]
	emitted := emitter.EventsByName("midi_message")[0].Data[0].(*MIDIMessage)
	if stored.ExactHex() != "80 3C 45" || emitted.ExactHex() != "80 3C 45" {
		t.Fatal("release bytes lost after buffer reuse")
	}
	public, err := json.Marshal(stored)
	if err != nil {
		t.Fatal(err)
	}
	const want = `{"Type":"NoteOff","Channel":1,"DeviceID":"Input","Note":60,"Velocity":0,"ID":1,"Data":null,"Value":0,"Timestamp":123}`
	if string(public) != want {
		t.Fatalf("public CLI/export JSON changed: %s", public)
	}
	emitted.OriginalPacket = ""
	if scout.DataStore.GetAllMessages()[0].ExactHex() != "80 3C 45" {
		t.Fatal("emitted value changed retained bytes")
	}
	snapshot := scout.DataStore.GetMessages(nil)
	snapshot[0].OriginalPacket = ""
	if scout.DataStore.GetAllMessages()[0].ExactHex() != "80 3C 45" {
		t.Fatal("snapshot changed retained bytes")
	}
}

func TestCaptureIDsSurvivePauseClearAndTrimmingAndAreScoutOwned(t *testing.T) {
	first, _ := captureScout(t)
	second, _ := captureScout(t)
	first.DataStore.SetMaxMessages(1)
	a := first.createMessageHandler("A")
	b := second.createMessageHandler("B")
	a(midi.Message{0xC0, 1}, 1)
	first.StopListen()
	a(midi.Message{0xC0, 2}, 2)
	b(midi.Message{0xC0, 3}, 3)
	if first.IsListening() || !second.IsListening() {
		t.Fatal("Scouts share capture state")
	}
	if second.DataStore.GetAllMessages()[0].ID != 1 {
		t.Fatal("Scouts share ID allocation")
	}
	first.StartListen()
	a(midi.Message{0xC0, 4}, 4)
	if first.DataStore.GetAllMessages()[0].ID != 2 {
		t.Fatal("pause or trimming reused ID")
	}
	first.DataStore.ClearAllMessages()
	a(midi.Message{0xC0, 5}, 5)
	if first.DataStore.GetAllMessages()[0].ID != 3 {
		t.Fatal("clear reused ID")
	}
}

func TestCaptureAdapterForwardingPreservesBytesWhilePaused(t *testing.T) {
	scout, emitter := captureScout(t)
	port := &readerInput{name: "Spy fixture"}
	var forwarded []string
	stop, err := scout.listenToInput(port, port.name, func(packet []byte) error {
		forwarded = append(forwarded, fmt.Sprintf("% X", packet))
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	defer stop()
	for _, paused := range []bool{false, true} {
		if paused {
			scout.StopListen()
		}
		for _, packet := range [][]byte{{0x80, 0x3C, 0x45}, {0xF2, 1, 2}, {0xC0, 12}, {0xD0, 42}, {0xF1, 53}, {0xF3, 5}, {0xF6}, {0xF0, 0x7D, 1, 0xF7}} {
			port.reader.EachMessage(packet, 1)
		}
	}
	want := []string{"80 3C 45", "F2 01 02", "C0 0C", "D0 2A", "F1 35", "F3 05", "F6", "F0 7D 01 F7"}
	want = append(want, want...)
	if !reflect.DeepEqual(forwarded, want) {
		t.Fatalf("forwarded %v want %v", forwarded, want)
	}
	if len(scout.DataStore.GetAllMessages()) != 8 || len(emitter.EventsByName("midi_message")) != 8 {
		t.Fatal("paused forwarding should not capture")
	}
}

func TestCaptureAdapterRejectsMalformedDriverPackets(t *testing.T) {
	scout, _ := captureScout(t)
	port := &readerInput{}
	forwarded := 0
	stop, err := scout.listenToInput(port, "Input", func([]byte) error { forwarded++; return nil })
	if err != nil {
		t.Fatal(err)
	}
	defer stop()
	for _, packet := range [][]byte{nil, {0x90}, {0x90, 60}, {0xC0, 1, 2}, {0xF6, 0, 1}, {0xF6, 1, 0}, {0xF0, 1}, {0xF2, 1}, {0xF4}, {0x90, 0x80, 1}} {
		port.callback(packet, 0)
	}
	if forwarded != 0 || len(scout.DataStore.GetAllMessages()) != 0 {
		t.Fatal("invalid packets admitted/forwarded")
	}
	// The driver's padded short-message buffer can be reused immediately.
	packet := []byte{0xC0, 12, 0}
	port.callback(packet, 1)
	packet[1] = 99
	if got := scout.DataStore.GetAllMessages()[0].ExactHex(); got != "C0 0C" {
		t.Fatalf("padded original: %s", got)
	}
}

func TestCaptureAdapterReportsOpenListenAndForwardFailures(t *testing.T) {
	failure := errors.New("fixture failure")
	for _, port := range []*readerInput{{openErr: failure}, {listenErr: failure}} {
		scout, _ := captureScout(t)
		stop, err := scout.listenToInput(port, "Input", nil)
		if stop != nil || !errors.Is(err, failure) {
			t.Fatalf("hasStop=%t err=%v", stop != nil, err)
		}
	}
	scout, emitter := captureScout(t)
	port := &readerInput{}
	stop, err := scout.listenToInput(port, "Input", func([]byte) error { return failure })
	if err != nil {
		t.Fatal(err)
	}
	defer stop()
	port.reader.EachMessage([]byte{0xC0, 1}, 1)
	if len(emitter.Errors) != 1 || emitter.Errors[0] != "Failed to forward MIDI message: fixture failure" {
		t.Fatalf("forward error lost: %v", emitter.Errors)
	}
	if len(scout.DataStore.GetAllMessages()) != 1 {
		t.Fatal("forward failure lost captured packet")
	}
}

type blockingCaptureEmitter struct {
	MockEventEmitter
	entered chan struct{}
	release chan struct{}
}

func (e *blockingCaptureEmitter) Emit(name string, data ...any) {
	if name == "midi_message" {
		close(e.entered)
		<-e.release
	}
	e.MockEventEmitter.Emit(name, data...)
}

func TestCapturePauseDoesNotWaitForAdmittedEmitter(t *testing.T) {
	emitter := &blockingCaptureEmitter{entered: make(chan struct{}), release: make(chan struct{})}
	scout := NewScout(emitter)
	scout.EventStore = NewEventStore(emitter)
	defer scout.EventStore.Stop()
	done := make(chan struct{})
	go func() { scout.createMessageHandler("Input")(midi.Message{0xC0, 1}, 1); close(done) }()
	<-emitter.entered
	paused := make(chan struct{})
	go func() { scout.StopListen(); close(paused) }()
	select {
	case <-paused:
	case <-time.After(time.Second):
		close(emitter.release)
		<-done
		t.Fatal("pause waited on arbitrary emitter")
	}
	scout.createMessageHandler("Input")(midi.Message{0xC0, 2}, 2)
	close(emitter.release)
	<-done
	if len(scout.DataStore.GetAllMessages()) != 1 || len(emitter.EventsByName("midi_message")) != 1 {
		t.Fatal("admitted callback must finish; new paused callback must not")
	}
}
