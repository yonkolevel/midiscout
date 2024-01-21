export type MIDIMessage = {
  Type: string;
  Channel: number;
  DeviceName: string;
  Note: number;
  Velocity: number;
  ID: number;
};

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
