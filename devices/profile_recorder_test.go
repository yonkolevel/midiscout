package devices

import (
	"testing"
)

func TestNewProfileRecorder(t *testing.T) {
	r := NewProfileRecorder("TestDevice")
	if r == nil {
		t.Fatal("expected non-nil ProfileRecorder")
	}
	controls := r.GetControls()
	if len(controls) != 0 {
		t.Fatalf("expected 0 controls initially, got %d", len(controls))
	}
}

func TestProcessMessageNoteOn(t *testing.T) {
	r := NewProfileRecorder("TestDevice")

	msg := MIDIMessage{Type: NoteOn, Channel: 1, Note: 60, Velocity: 100}
	isNew := r.ProcessMessage(msg)
	if !isNew {
		t.Fatal("expected first NoteOn to be a new control")
	}

	controls := r.GetControls()
	if len(controls) != 1 {
		t.Fatalf("expected 1 control, got %d", len(controls))
	}
	if controls[0].ControlType != ControlTypeNote {
		t.Errorf("expected ControlTypeNote, got %v", controls[0].ControlType)
	}
	if controls[0].Channel != 1 {
		t.Errorf("expected channel 1, got %d", controls[0].Channel)
	}
	if controls[0].Number != 60 {
		t.Errorf("expected number 60, got %d", controls[0].Number)
	}
}

func TestProcessMessageNoteOff(t *testing.T) {
	r := NewProfileRecorder("TestDevice")

	msg := MIDIMessage{Type: NoteOff, Channel: 1, Note: 60, Velocity: 0}
	isNew := r.ProcessMessage(msg)
	if !isNew {
		t.Fatal("expected NoteOff to create a new control")
	}

	controls := r.GetControls()
	if len(controls) != 1 {
		t.Fatalf("expected 1 control, got %d", len(controls))
	}
	if controls[0].ControlType != ControlTypeNote {
		t.Errorf("expected ControlTypeNote, got %v", controls[0].ControlType)
	}
}

func TestProcessMessageDuplicateNote(t *testing.T) {
	r := NewProfileRecorder("TestDevice")

	r.ProcessMessage(MIDIMessage{Type: NoteOn, Channel: 1, Note: 60, Velocity: 100})
	isNew := r.ProcessMessage(MIDIMessage{Type: NoteOn, Channel: 1, Note: 60, Velocity: 80})
	if isNew {
		t.Fatal("expected duplicate note to NOT be a new control")
	}

	controls := r.GetControls()
	if len(controls) != 1 {
		t.Fatalf("expected 1 control for duplicate note, got %d", len(controls))
	}
}

func TestProcessMessageDifferentNotes(t *testing.T) {
	r := NewProfileRecorder("TestDevice")

	r.ProcessMessage(MIDIMessage{Type: NoteOn, Channel: 1, Note: 60, Velocity: 100})
	r.ProcessMessage(MIDIMessage{Type: NoteOn, Channel: 1, Note: 64, Velocity: 90})

	controls := r.GetControls()
	if len(controls) != 2 {
		t.Fatalf("expected 2 controls for different notes, got %d", len(controls))
	}
}

func TestProcessMessageControlChange(t *testing.T) {
	r := NewProfileRecorder("TestDevice")

	msg := MIDIMessage{Type: ControlChange, Channel: 1, Note: 7, Velocity: 64}
	isNew := r.ProcessMessage(msg)
	if !isNew {
		t.Fatal("expected CC to be a new control")
	}

	controls := r.GetControls()
	if len(controls) != 1 {
		t.Fatalf("expected 1 control, got %d", len(controls))
	}
	if controls[0].ControlType != ControlTypeCC {
		t.Errorf("expected ControlTypeCC, got %v", controls[0].ControlType)
	}
	if controls[0].Number != 7 {
		t.Errorf("expected CC number 7, got %d", controls[0].Number)
	}
}

func TestProcessMessageCCUpdatesMinMax(t *testing.T) {
	r := NewProfileRecorder("TestDevice")

	r.ProcessMessage(MIDIMessage{Type: ControlChange, Channel: 1, Note: 7, Velocity: 64})
	r.ProcessMessage(MIDIMessage{Type: ControlChange, Channel: 1, Note: 7, Velocity: 20})
	r.ProcessMessage(MIDIMessage{Type: ControlChange, Channel: 1, Note: 7, Velocity: 120})

	controls := r.GetControls()
	if controls[0].MinValue != 20 {
		t.Errorf("expected min 20, got %d", controls[0].MinValue)
	}
	if controls[0].MaxValue != 120 {
		t.Errorf("expected max 120, got %d", controls[0].MaxValue)
	}
}

func TestProcessMessagePitchBend(t *testing.T) {
	r := NewProfileRecorder("TestDevice")

	msg := MIDIMessage{Type: PitchBend, Channel: 1, Value: 8192}
	isNew := r.ProcessMessage(msg)
	if !isNew {
		t.Fatal("expected PitchBend to be a new control")
	}

	controls := r.GetControls()
	if len(controls) != 1 {
		t.Fatalf("expected 1 control, got %d", len(controls))
	}
	if controls[0].ControlType != ControlTypePitchBend {
		t.Errorf("expected ControlTypePitchBend, got %v", controls[0].ControlType)
	}
	if controls[0].Number != -1 {
		t.Errorf("expected number -1 for PitchBend, got %d", controls[0].Number)
	}
}

func TestProcessMessagePitchBendDuplicate(t *testing.T) {
	r := NewProfileRecorder("TestDevice")

	r.ProcessMessage(MIDIMessage{Type: PitchBend, Channel: 1, Value: 8192})
	isNew := r.ProcessMessage(MIDIMessage{Type: PitchBend, Channel: 1, Value: 4000})
	if isNew {
		t.Fatal("expected duplicate PitchBend to NOT be new")
	}
}

func TestProcessMessageChannelPressure(t *testing.T) {
	r := NewProfileRecorder("TestDevice")

	msg := MIDIMessage{Type: ChannelPressure, Channel: 1, Velocity: 80}
	isNew := r.ProcessMessage(msg)
	if !isNew {
		t.Fatal("expected ChannelPressure to be a new control")
	}

	controls := r.GetControls()
	if len(controls) != 1 {
		t.Fatalf("expected 1 control, got %d", len(controls))
	}
	if controls[0].ControlType != ControlTypeChannelPressure {
		t.Errorf("expected ControlTypeChannelPressure, got %v", controls[0].ControlType)
	}
	if controls[0].Number != -1 {
		t.Errorf("expected number -1 for ChannelPressure, got %d", controls[0].Number)
	}
}

func TestProcessMessageIgnoresNonProfileable(t *testing.T) {
	r := NewProfileRecorder("TestDevice")

	types := []string{SysEx, TimingClock, Start, Continue, Stop, ActiveSensing, Reset, SongPosition, SongSelect, TuneRequest, QuarterFrame, ProgramChange}
	for _, msgType := range types {
		isNew := r.ProcessMessage(MIDIMessage{Type: msgType, Channel: 1, Note: 1, Velocity: 1})
		if isNew {
			t.Errorf("expected %s to be ignored, but it was reported as new", msgType)
		}
	}

	controls := r.GetControls()
	if len(controls) != 0 {
		t.Fatalf("expected 0 controls for non-profileable types, got %d", len(controls))
	}
}

func TestProcessMessageDifferentChannels(t *testing.T) {
	r := NewProfileRecorder("TestDevice")

	r.ProcessMessage(MIDIMessage{Type: NoteOn, Channel: 1, Note: 60, Velocity: 100})
	r.ProcessMessage(MIDIMessage{Type: NoteOn, Channel: 2, Note: 60, Velocity: 100})

	controls := r.GetControls()
	if len(controls) != 2 {
		t.Fatalf("expected 2 controls for same note on different channels, got %d", len(controls))
	}
}

func TestBuildProfile(t *testing.T) {
	r := NewProfileRecorder("TestDevice")

	r.ProcessMessage(MIDIMessage{Type: NoteOn, Channel: 1, Note: 60, Velocity: 100})
	r.ProcessMessage(MIDIMessage{Type: ControlChange, Channel: 1, Note: 7, Velocity: 64})
	r.ProcessMessage(MIDIMessage{Type: PitchBend, Channel: 1, Value: 8192})

	profile := r.BuildProfile("My Profile")
	if profile.Name != "My Profile" {
		t.Errorf("expected name 'My Profile', got %q", profile.Name)
	}
	if profile.DeviceID != "TestDevice" {
		t.Errorf("expected deviceID 'TestDevice', got %q", profile.DeviceID)
	}
	if len(profile.Controls) != 3 {
		t.Fatalf("expected 3 controls, got %d", len(profile.Controls))
	}
}

func TestAutoNaming(t *testing.T) {
	r := NewProfileRecorder("TestDevice")

	// Note C4 should get name "Note C4"
	r.ProcessMessage(MIDIMessage{Type: NoteOn, Channel: 1, Note: 60, Velocity: 100})

	// CC 7 should get "CC #7 Volume"
	r.ProcessMessage(MIDIMessage{Type: ControlChange, Channel: 1, Note: 7, Velocity: 64})

	// PitchBend should get "Pitch Bend"
	r.ProcessMessage(MIDIMessage{Type: PitchBend, Channel: 1, Value: 8192})

	// ChannelPressure should get "Channel Pressure"
	r.ProcessMessage(MIDIMessage{Type: ChannelPressure, Channel: 2, Velocity: 80})

	controls := r.GetControls()

	nameMap := make(map[ControlType]string)
	for _, c := range controls {
		nameMap[c.ControlType] = c.Name
	}

	if nameMap[ControlTypeNote] != "Note C4" {
		t.Errorf("expected 'Note C4', got %q", nameMap[ControlTypeNote])
	}
	if nameMap[ControlTypeCC] != "CC #7 Volume" {
		t.Errorf("expected 'CC #7 Volume', got %q", nameMap[ControlTypeCC])
	}
	if nameMap[ControlTypePitchBend] != "Pitch Bend" {
		t.Errorf("expected 'Pitch Bend', got %q", nameMap[ControlTypePitchBend])
	}
	if nameMap[ControlTypeChannelPressure] != "Channel Pressure" {
		t.Errorf("expected 'Channel Pressure', got %q", nameMap[ControlTypeChannelPressure])
	}
}

func TestNoteDefaultValue(t *testing.T) {
	r := NewProfileRecorder("TestDevice")

	r.ProcessMessage(MIDIMessage{Type: NoteOn, Channel: 1, Note: 60, Velocity: 100})

	controls := r.GetControls()
	if controls[0].DefaultValue != 100 {
		t.Errorf("expected default value 100 (first velocity), got %d", controls[0].DefaultValue)
	}
}

func TestCCDefaultValue(t *testing.T) {
	r := NewProfileRecorder("TestDevice")

	r.ProcessMessage(MIDIMessage{Type: ControlChange, Channel: 1, Note: 7, Velocity: 64})

	controls := r.GetControls()
	if controls[0].DefaultValue != 64 {
		t.Errorf("expected default value 64, got %d", controls[0].DefaultValue)
	}
}
