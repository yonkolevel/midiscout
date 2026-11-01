// Event types for grouped MIDI events

export type EventType = 'Note' | 'ControlChange' | 'PitchBend' | 'ChannelPressure';
export type EventState = 'active' | 'completed';

export interface DataPoint {
  timestamp: number;
  value: number;
}

export interface GroupedEvent {
  id: string;
  eventType: EventType;
  state: EventState;
  deviceId: string;
  channel: number;

  // Timing
  startTime: number;
  endTime: number | null;
  duration: number;

  // Type-specific identifiers
  note?: number;
  ccNumber?: number;

  // Value tracking
  startValue: number;
  endValue?: number;
  peakValue: number;
  minValue: number;

  // Time series data for visualization
  dataPoints: DataPoint[];

  // Related message IDs; lifetime count is not the retained array length.
  messageIds: number[];
  messageCount?: number;
  samplesComplete?: boolean;
  membersComplete?: boolean;
}

// Event payloads from backend
export interface EventStartPayload {
  id: string;
  eventType: EventType;
  state: EventState;
  deviceId: string;
  channel: number;
  startTime: number;
  endTime: number | null;
  duration: number;
  note?: number;
  ccNumber?: number;
  startValue: number;
  endValue?: number;
  peakValue: number;
  minValue: number;
  dataPoints: DataPoint[];
  messageIds: number[];
}

export interface EventUpdatePayload {
  eventId: string;
  newDataPoint: DataPoint;
  peakValue: number;
  minValue: number;
  duration: number;
  messageId: number;
}

export interface EventEndPayload {
  eventId: string;
  endTime: number;
  endValue?: number;
  duration: number;
  // Authoritative final observations; optional for older event producers.
  peakValue?: number;
  minValue?: number;
  dataPoints?: DataPoint[];
  messageIds?: number[];
  terminalObservation?: { dataPoint: DataPoint; messageId: number };
  messageCount?: number;
  samplesComplete?: boolean;
  membersComplete?: boolean;
}

// View mode for switching between grouped and flat view
export type ViewMode = 'grouped' | 'flat';

// Event filter for grouped events
export type EventFilter = EventType | 'all';
