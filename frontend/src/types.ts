export type MIDIMessage = {
  Type: MessageType;
  Channel: number;
  DeviceID: string;
  Note: number;
  Velocity: number;
  ID: number;
  Data?: number[];    // Raw data for SysEx
  Value?: number;     // Generic value (pitch bend, song position, etc.)
  Timestamp?: number; // Timestamp in milliseconds
  ExactHex?: string;  // GUI-only original MIDI packet; absent means unavailable
};

export type Filter = MessageType | 'all' | undefined;

export type MIDIDevice = {
  Name: string;
  Manufacturer: string;
  DeviceID: string;
};

// Channel Voice Messages
export enum MessageType {
  NoteOn = 'NoteOn',
  NoteOff = 'NoteOff',
  ControlChange = 'ControlChange',
  ProgramChange = 'ProgramChange',
  Aftertouch = 'Aftertouch',      // Polyphonic Key Pressure
  ChannelPressure = 'ChannelPressure', // Channel Aftertouch
  PitchBend = 'PitchBend',
  // System Exclusive
  SysEx = 'SysEx',
  // System Common
  SongPosition = 'SongPosition',
  SongSelect = 'SongSelect',
  TuneRequest = 'TuneRequest',
  QuarterFrame = 'QuarterFrame',  // MTC Quarter Frame
  // System Real-Time
  TimingClock = 'TimingClock',
  Start = 'Start',
  Continue = 'Continue',
  Stop = 'Stop',
  ActiveSensing = 'ActiveSensing',
  Reset = 'Reset',
}

// Message type categories for filtering
export const ChannelVoiceTypes: MessageType[] = [
  MessageType.NoteOn,
  MessageType.NoteOff,
  MessageType.ControlChange,
  MessageType.ProgramChange,
  MessageType.Aftertouch,
  MessageType.ChannelPressure,
  MessageType.PitchBend,
];

export const SystemTypes: MessageType[] = [
  MessageType.SysEx,
  MessageType.SongPosition,
  MessageType.SongSelect,
  MessageType.TuneRequest,
  MessageType.QuarterFrame,
  MessageType.TimingClock,
  MessageType.Start,
  MessageType.Continue,
  MessageType.Stop,
  MessageType.ActiveSensing,
  MessageType.Reset,
];
