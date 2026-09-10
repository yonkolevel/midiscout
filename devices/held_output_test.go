package devices

import (
	"errors"
	"reflect"
	"testing"

	"gitlab.com/gomidi/midi/v2/drivers"
)

type heldOutput struct {
	lifecycleOutput
	sendErr, closeErr error
	operations        []string
}

func (p *heldOutput) Send(packet []byte) error {
	p.operations = append(p.operations, "send")
	if p.sendErr != nil {
		return p.sendErr
	}
	return p.lifecycleOutput.Send(packet)
}
func (p *heldOutput) Close() error {
	p.operations = append(p.operations, "close")
	p.lifecycleOutput.Close()
	return p.closeErr
}

type heldDriver struct {
	lifecycleDriver
	output *heldOutput
}

func (d *heldDriver) OpenVirtualOut(string) (drivers.Out, error) {
	d.output.open = true
	return d.output, nil
}

func TestHeldOutputPinsAdmissionAndReleaseAcrossReplacement(t *testing.T) {
	old := &heldOutput{}
	driver := &heldDriver{output: old}
	s := NewScout(&MockEventEmitter{})
	s.Driver = driver
	if err := s.EnableVirtualOutput(); err != nil {
		t.Fatal(err)
	}
	route := s.GetMIDIOutputRoute()
	token, err := s.BeginHeldNote(route, 2, 60, 100)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.BeginHeldNote(route, 2, 60, 100); err == nil {
		t.Fatal("overlapping same-key ownership must be rejected")
	}
	s.DisableVirtualOutput()
	if !reflect.DeepEqual(old.packets, [][]byte{{0x91, 60, 100}, {0x81, 60, 0}}) || !reflect.DeepEqual(old.operations, []string{"send", "send", "close"}) {
		t.Fatalf("release before close: %v %v", old.packets, old.operations)
	}
	next := &heldOutput{}
	driver.output = next
	if err := s.EnableVirtualOutput(); err != nil {
		t.Fatal(err)
	}
	if _, err := s.BeginHeldNote(route, 2, 60, 100); err == nil {
		t.Fatal("a delayed Begin must not enter replacement output")
	}
	newer, err := s.BeginHeldNote(s.GetMIDIOutputRoute(), 2, 60, 90)
	if err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 2; i++ {
		if err := s.EndHeldNote(token); err != nil {
			t.Fatal(err)
		}
	}
	if len(next.packets) != 1 {
		t.Fatalf("stale End touched replacement: %v", next.packets)
	}
	if err := s.EndHeldNote(newer); err != nil {
		t.Fatal(err)
	}
	if err := s.EndHeldNote(newer); err != nil {
		t.Fatal(err)
	}
	if len(next.packets) != 2 {
		t.Fatalf("duplicate End sent again: %v", next.packets)
	}
	s.Stop()
}

func TestHeldOutputReleaseFailureRetainsRetryAndShutdownAttemptsAllNotes(t *testing.T) {
	out := &heldOutput{}
	emitter := &MockEventEmitter{}
	s := NewScout(emitter)
	s.Driver = &heldDriver{output: out}
	if err := s.EnableVirtualOutput(); err != nil {
		t.Fatal(err)
	}
	route := s.GetMIDIOutputRoute()
	out.sendErr = errors.New("send failed")
	if _, err := s.BeginHeldNote(route, 1, 60, 100); err == nil {
		t.Fatal("lost Begin failure")
	}
	out.sendErr = nil
	token, err := s.BeginHeldNote(route, 1, 60, 100)
	if err != nil {
		t.Fatal(err)
	}
	out.sendErr = errors.New("release failed")
	if err := s.EndHeldNote(token); err == nil {
		t.Fatal("lost release failure")
	}
	out.sendErr = nil
	if err := s.EndHeldNote(token); err != nil {
		t.Fatal(err)
	}
	for _, key := range []uint8{61, 62} {
		if _, err := s.BeginHeldNote(route, 1, key, 100); err != nil {
			t.Fatal(err)
		}
	}
	out.sendErr = errors.New("release failed")
	out.closeErr = errors.New("close failed")
	before := len(out.operations)
	s.Stop()
	if !reflect.DeepEqual(out.operations[before:], []string{"send", "send", "close"}) {
		t.Fatalf("cleanup abandoned releases: %v", out.operations)
	}
	if len(emitter.Errors) < 3 {
		t.Fatalf("failure disclosure: %v", emitter.Errors)
	}
	if s.GetMIDIOutputRoute() != "" {
		t.Fatal("closed route still advertised")
	}
}

func TestHeldOutputDuplicateReleaseDoesNotSilenceNextGestureOnSameRoute(t *testing.T) {
	out := &heldOutput{}
	s := NewScout(&MockEventEmitter{})
	s.Driver = &heldDriver{output: out}
	if err := s.EnableVirtualOutput(); err != nil {
		t.Fatal(err)
	}
	defer s.Stop()
	route := s.GetMIDIOutputRoute()
	first, err := s.BeginHeldNote(route, 1, 60, 100)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.EndHeldNote(first); err != nil {
		t.Fatal(err)
	}
	second, err := s.BeginHeldNote(route, 1, 60, 90)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.EndHeldNote(first); err != nil {
		t.Fatal(err)
	}
	if len(out.packets) != 3 {
		t.Fatalf("old gesture silenced next: %v", out.packets)
	}
	if err := s.EndHeldNote(second); err != nil {
		t.Fatal(err)
	}
	if len(out.packets) != 4 {
		t.Fatalf("new gesture did not release: %v", out.packets)
	}
	for _, note := range [][3]uint8{{0, 60, 100}, {17, 60, 100}, {1, 128, 100}, {1, 60, 128}} {
		if _, err := s.BeginHeldNote(route, note[0], note[1], note[2]); err == nil {
			t.Fatalf("invalid note admitted: %v", note)
		}
	}
	if len(out.packets) != 4 {
		t.Fatal("invalid MIDI reached output")
	}
}
