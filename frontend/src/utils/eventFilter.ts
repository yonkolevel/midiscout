import { Filter } from '../types';
import { EventFilter } from '../types/events';

// null means Messages is required; never broaden an unsupported type to all groups.
export function eventFilterFor(filter: Filter = 'all'): EventFilter | null {
  switch (filter) {
    case 'all': return 'all';
    case 'NoteOn':
    case 'NoteOff':
    case 'Aftertouch': return 'Note';
    case 'ControlChange': return 'ControlChange';
    case 'PitchBend': return 'PitchBend';
    case 'ChannelPressure': return 'ChannelPressure';
    default: return null;
  }
}
