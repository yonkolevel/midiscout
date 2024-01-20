export type MIDIMessage = {
  Type: string;
  Channel: number;
  DeviceName: string;
  Note: number;
  Velocity: number;
  ID: number
};

export type MIDIDevice = {
  Name: string;
  Manufacturer: string;
  DeviceID: string;
};
