package devices

import (
	"testing"
)

func TestScout_VirtualOutput_InitialState(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)

	if scout.IsVirtualOutputEnabled() {
		t.Error("expected virtual output to be disabled by default")
	}
}

func TestScout_SendNoteOn_FailsWhenDisabled(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)

	err := scout.SendNoteOn(1, 60, 127)
	if err == nil {
		t.Error("expected error when sending NoteOn with virtual output disabled")
	}
}

func TestScout_SendNoteOff_FailsWhenDisabled(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)

	err := scout.SendNoteOff(1, 60)
	if err == nil {
		t.Error("expected error when sending NoteOff with virtual output disabled")
	}
}

func TestScout_SendControlChange_FailsWhenDisabled(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)

	err := scout.SendControlChange(1, 7, 100)
	if err == nil {
		t.Error("expected error when sending ControlChange with virtual output disabled")
	}
}

func TestScout_SendProgramChange_FailsWhenDisabled(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)

	err := scout.SendProgramChange(1, 0)
	if err == nil {
		t.Error("expected error when sending ProgramChange with virtual output disabled")
	}
}

func TestScout_SendPitchBend_FailsWhenDisabled(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)

	err := scout.SendPitchBend(1, 0)
	if err == nil {
		t.Error("expected error when sending PitchBend with virtual output disabled")
	}
}

func TestScout_SendAfterTouch_FailsWhenDisabled(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)

	err := scout.SendAfterTouch(1, 64)
	if err == nil {
		t.Error("expected error when sending AfterTouch with virtual output disabled")
	}
}

func TestScout_SendPolyAfterTouch_FailsWhenDisabled(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)

	err := scout.SendPolyAfterTouch(1, 60, 64)
	if err == nil {
		t.Error("expected error when sending PolyAfterTouch with virtual output disabled")
	}
}

func TestScout_SendSysEx_FailsWhenDisabled(t *testing.T) {
	emitter := &MockEventEmitter{}
	scout := NewScout(emitter)

	err := scout.SendSysEx([]byte{0x7E, 0x7F, 0x09, 0x01})
	if err == nil {
		t.Error("expected error when sending SysEx with virtual output disabled")
	}
}
