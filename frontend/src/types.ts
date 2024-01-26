export type MIDIMessage = {
  Type: MessageType;
  Channel: number;
  DeviceID: string;
  Note: number;
  Velocity: number;
  ID: number;
};

export type Filter = MessageType | 'all' | undefined;

export type MIDIDevice = {
  Name: string;
  Manufacturer: string;
  DeviceID: string;
};

export enum MessageType {
  NoteOn = 'NoteOn',
  NoteOff = 'NoteOff',
  ProgramChange = 'ProgramChange',
  ControlChange = 'ControlChange',
  Aftertouch = 'Aftertouch',
  PitchBend = 'PitchBend',
  ChannelPressure = 'ChannelPressure',
  SysEx = 'SysEx',
}
