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
  // Channel Voice Messages
  NoteOn: 'Note On - Starts playing a note',
  NoteOff: 'Note Off - Stops playing a note',
  ControlChange: 'Control Change - Modifies a controller value',
  ProgramChange: 'Program Change - Selects an instrument/patch',
  PitchBend: 'Pitch Bend - Bends the pitch up or down',
  Aftertouch: 'Polyphonic Aftertouch - Per-note pressure',
  ChannelPressure: 'Channel Pressure - Global channel aftertouch',
  // System Exclusive
  SysEx: 'System Exclusive - Device-specific messages',
  // System Common
  SongPosition: 'Song Position Pointer - Position in song (MIDI beats)',
  SongSelect: 'Song Select - Selects a song or sequence',
  TuneRequest: 'Tune Request - Requests analog synth tuning',
  QuarterFrame: 'MTC Quarter Frame - MIDI Time Code sync',
  // System Real-Time
  TimingClock: 'Timing Clock - 24 clocks per quarter note',
  Start: 'Start - Starts sequence playback',
  Continue: 'Continue - Resumes sequence playback',
  Stop: 'Stop - Stops sequence playback',
  ActiveSensing: 'Active Sensing - Connection keep-alive',
  Reset: 'System Reset - Returns device to power-up state',
};

export function getMessageDescription(type: string): string {
  return MESSAGE_TYPE_DESCRIPTIONS[type] || type;
}

// Format pitch bend value to signed range
export function formatPitchBend(absoluteValue: number): string {
  // Pitch bend is 0-16383, center is 8192
  const centered = absoluteValue - 8192;
  const percent = Math.round((centered / 8192) * 100);
  const sign = centered >= 0 ? '+' : '';
  return `${sign}${percent}%`;
}

// Format song position pointer to bars/beats
export function formatSongPosition(spp: number): string {
  // SPP is in MIDI beats (1/16 notes)
  const beats = Math.floor(spp / 4);
  const sixteenths = spp % 4;
  const bars = Math.floor(beats / 4);
  const beat = (beats % 4) + 1;
  return `Bar ${bars + 1}, Beat ${beat}${sixteenths > 0 ? `.${sixteenths}` : ''}`;
}

// Format MTC quarter frame
export function formatMTC(value: number): string {
  const messageType = (value >> 4) & 0x07;
  const nibble = value & 0x0f;
  const types = ['Frame LSB', 'Frame MSB', 'Sec LSB', 'Sec MSB', 'Min LSB', 'Min MSB', 'Hour LSB', 'Hour MSB'];
  return `${types[messageType]}: ${nibble}`;
}
