import { expect, it } from 'vitest';
import { eventFilterFor } from './eventFilter';
import { MessageType } from '../types';

it('maps groupable filters without silently broadening other supported MIDI types', () => {
  expect(eventFilterFor()).toBe('all');
  expect(eventFilterFor(MessageType.NoteOn)).toBe('Note');
  expect(eventFilterFor(MessageType.NoteOff)).toBe('Note');
  expect(eventFilterFor(MessageType.Aftertouch)).toBe('Note');
  expect(eventFilterFor(MessageType.ControlChange)).toBe('ControlChange');
  expect(eventFilterFor(MessageType.PitchBend)).toBe('PitchBend');
  expect(eventFilterFor(MessageType.ChannelPressure)).toBe('ChannelPressure');
  for (const type of [MessageType.SysEx, MessageType.ProgramChange, MessageType.TimingClock, MessageType.Start, MessageType.Stop, MessageType.Continue, MessageType.SongPosition, MessageType.SongSelect, MessageType.TuneRequest, MessageType.QuarterFrame, MessageType.ActiveSensing, MessageType.Reset]) {
    expect(eventFilterFor(type)).toBeNull();
  }
});
