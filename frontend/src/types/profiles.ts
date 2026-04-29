export type ControlType = 'Note' | 'CC' | 'PitchBend' | 'ChannelPressure';

export type AppMode = 'monitor' | 'emulate';

export interface ProfileControl {
  id: string;
  name: string;
  controlType: ControlType;
  channel: number;
  number: number;
  minValue: number;
  maxValue: number;
  defaultValue: number;
}

export interface Profile {
  id: string;
  name: string;
  description: string;
  deviceId: string;
  createdAt: string;
  updatedAt: string;
  controls: ProfileControl[];
}
