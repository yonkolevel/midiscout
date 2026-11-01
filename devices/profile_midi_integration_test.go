package devices

import (
	"fmt"
	"os"
	"reflect"
	"testing"
	"time"

	"gitlab.com/gomidi/midi/v2"
	"gitlab.com/gomidi/midi/v2/drivers"
	driver "gitlab.com/gomidi/midi/v2/drivers/rtmididrv"
)

// Opt in: this creates an OS MIDI port, but never sends to physical hardware.
// MIDISCOUT_MIDI_SMOKE=1 go test ./devices -run TestProfileVirtualMIDIRoundTrip -count=1
func TestProfileVirtualMIDIRoundTrip(t *testing.T) {
	if os.Getenv("MIDISCOUT_MIDI_SMOKE") != "1" {
		t.Skip("set MIDISCOUT_MIDI_SMOKE=1 to exercise OS virtual MIDI ports")
	}
	drv, err := driver.New()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { drv.Close() })
	inputs, err := drv.Ins()
	if err != nil {
		t.Fatal(err)
	}
	for _, in := range inputs {
		if in.String() == "MIDIScout Output" {
			t.Fatal("close the existing MIDIScout output before running this smoke test")
		}
	}

	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)
	scout.Driver = drv
	scout.EventStore = NewEventStore(emitter)
	t.Cleanup(scout.EventStore.Stop)
	if err := scout.EnableVirtualOutput(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(scout.DisableVirtualOutput)

	var input drivers.In
	deadline := time.Now().Add(3 * time.Second)
	for input == nil && time.Now().Before(deadline) {
		inputs, err = drv.Ins()
		if err != nil {
			t.Fatal(err)
		}
		for _, in := range inputs {
			if in.String() == "MIDIScout Output" {
				input = in
			}
		}
		if input == nil {
			time.Sleep(10 * time.Millisecond)
		}
	}
	if input == nil {
		t.Fatal("virtual output did not appear as an input source")
	}
	defer input.Close()
	received := make(chan struct{}, 16)
	ready := make(chan struct{}, 1)
	// Observe completion through the adapter's optional forwarding sink; it never
	// sends to another port. Capture itself uses the production input path.
	stop, err := scout.listenToInput(input, input.String(), func(msg []byte) error {
		if msg[0] == 0xF6 {
			select {
			case ready <- struct{}{}:
			default:
			}
			return nil
		}
		received <- struct{}{}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	defer stop()

	// rtmididrv installs its callback asynchronously. Establish readiness before
	// sending the asserted messages; do not hide lost messages with retries.
	deadline = time.Now().Add(3 * time.Second)
	for {
		if err := scout.sendVirtualOut(midi.Message{0xF6}); err != nil {
			t.Fatal(err)
		}
		select {
		case <-ready:
			goto listening
		case <-time.After(10 * time.Millisecond):
			if time.Now().After(deadline) {
				t.Fatal("virtual input callback never became ready")
			}
		}
	}

listening:
	scout.DataStore.ClearAllMessages() // Discard readiness probes before asserting capture.
	messages := []struct {
		send        func() error
		messageType string
		note, value int
	}{
		{func() error { return scout.SendNoteOn(2, 60, 100) }, NoteOn, 60, 100},
		{func() error { return scout.SendNoteOff(2, 60) }, NoteOff, 60, 0},
		{func() error { return scout.SendControlChange(2, 1, 20) }, ControlChange, 1, 20},
		{func() error { return scout.SendControlChange(2, 1, 100) }, ControlChange, 1, 100},
		{func() error { return scout.SendPitchBend(2, 4096) }, PitchBend, 0, 12288},
		{func() error { return scout.SendPitchBend(2, 0) }, PitchBend, 0, 8192},
		{func() error { return scout.SendAfterTouch(2, 90) }, ChannelPressure, 0, 90},
	}
	recorder := NewProfileRecorder(input.String())
	for i, tc := range messages {
		if err := tc.send(); err != nil {
			t.Fatal(err)
		}
		select {
		case <-received:
		case <-time.After(3 * time.Second):
			t.Fatalf("timed out receiving %s", tc.messageType)
		}
		msg := scout.DataStore.GetAllMessages()[i]
		value := msg.Velocity
		if msg.Type == PitchBend {
			value = msg.Value
		}
		if msg.Type != tc.messageType || msg.Channel != 2 || msg.Note != tc.note || value != tc.value {
			t.Fatalf("unexpected round-trip message: %+v", msg)
		}
		recorder.ProcessMessage(msg)
	}

	// Exact-packet checks use only this test's owned virtual output, never hardware.
	for _, packet := range []midi.Message{{0x80, 0x3C, 0x45}, {0xF2, 1, 2}, {0xC0, 12}, {0xD0, 42}, {0xF0, 0x7D, 1, 0xF7}} {
		before := len(scout.DataStore.GetAllMessages())
		if err := scout.sendVirtualOut(packet); err != nil {
			t.Fatal(err)
		}
		select {
		case <-received:
		case <-time.After(3 * time.Second):
			t.Fatalf("timed out receiving % X", []byte(packet))
		}
		got := scout.DataStore.GetAllMessages()[before]
		if got.ExactHex() != fmt.Sprintf("% X", []byte(packet)) {
			t.Fatalf("native packet changed: %s", got.ExactHex())
		}
		if packet[0] == 0xF2 && got.Value != 257 {
			t.Fatalf("native SPP normalization changed: %+v", got)
		}
	}

	profile := recorder.BuildProfile("Virtual round trip")
	if len(profile.Controls) != 4 {
		t.Fatalf("expected four unique controls, got %+v", profile.Controls)
	}
	store := NewProfileStore(t.TempDir())
	if err := store.SaveProfile(profile); err != nil {
		t.Fatal(err)
	}
	loaded, err := store.GetProfile(profile.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(loaded.Controls, profile.Controls) {
		t.Fatalf("saved controls changed: %+v", loaded.Controls)
	}
	if err := store.DeleteProfile(profile.ID); err != nil {
		t.Fatal(err)
	}
}
