// Note names
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function midiNoteToName(noteNumber: number): string {
  if (noteNumber < 0 || noteNumber > 127) return `${noteNumber}`;
  const octave = Math.floor(noteNumber / 12) - 1;
  const note = NOTE_NAMES[noteNumber % 12];
  return `${note}${octave}`;
}

export function velocityToPercent(velocity: number): number {
  return Math.round((velocity / 127) * 100);
}

// Standard MIDI CC names
export const CC_NAMES: { [key: number]: string } = {
  0: 'Bank Select MSB',
  1: 'Modulation',
  2: 'Breath Controller',
  4: 'Foot Controller',
  5: 'Portamento Time',
  6: 'Data Entry MSB',
  7: 'Volume',
  8: 'Balance',
  10: 'Pan',
  11: 'Expression',
  12: 'Effect Control 1',
  13: 'Effect Control 2',
  32: 'Bank Select LSB',
  38: 'Data Entry LSB',
  64: 'Sustain Pedal',
  65: 'Portamento',
  66: 'Sostenuto',
  67: 'Soft Pedal',
  68: 'Legato Footswitch',
  69: 'Hold 2',
  70: 'Sound Variation',
  71: 'Resonance',
  72: 'Release Time',
  73: 'Attack Time',
  74: 'Cutoff',
  75: 'Decay Time',
  76: 'Vibrato Rate',
  77: 'Vibrato Depth',
  78: 'Vibrato Delay',
  84: 'Portamento Control',
  91: 'Reverb',
  92: 'Tremolo',
  93: 'Chorus',
  94: 'Detune',
  95: 'Phaser',
  96: 'Data Increment',
  97: 'Data Decrement',
  98: 'NRPN LSB',
  99: 'NRPN MSB',
  100: 'RPN LSB',
  101: 'RPN MSB',
  120: 'All Sound Off',
  121: 'Reset Controllers',
  122: 'Local Control',
  123: 'All Notes Off',
  124: 'Omni Off',
  125: 'Omni On',
  126: 'Mono On',
  127: 'Poly On',
};

export function getCCName(ccNumber: number): string {
  return CC_NAMES[ccNumber] || `CC ${ccNumber}`;
}

// Convert data to hex string
export function toHex(value: number, pad = 2): string {
  return value.toString(16).toUpperCase().padStart(pad, '0');
}

// Convert data to binary string
export function toBinary(value: number, pad = 8): string {
  return value.toString(2).padStart(pad, '0');
}

// Message type descriptions
export const MESSAGE_TYPE_DESCRIPTIONS: { [key: string]: string } = {
  NoteOn: 'Note On - Starts playing a note',
  NoteOff: 'Note Off - Stops playing a note',
  ControlChange: 'Control Change - Modifies a controller value',
  ProgramChange: 'Program Change - Selects an instrument/patch',
  PitchBend: 'Pitch Bend - Bends the pitch up or down',
  Aftertouch: 'Aftertouch - Pressure applied after note-on',
  SysEx: 'System Exclusive - Device-specific messages',
  ChannelPressure: 'Channel Pressure - Global aftertouch',
};

export function getMessageDescription(type: string): string {
  return MESSAGE_TYPE_DESCRIPTIONS[type] || type;
}
