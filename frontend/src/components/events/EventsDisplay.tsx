import React, { memo } from 'react';
import { GroupedEvent, ViewMode, EventFilter } from '../../types/events';
import { MIDIMessage, Filter } from '../../types';
import { GroupedEventsTable } from './GroupedEventsTable';
import MessagesTable from '../MessagesTable';

interface EventsDisplayProps {
  viewMode: ViewMode;
  // Grouped events props
  groupedEvents: GroupedEvent[];
  selectedEventIds: string[];
  onEventSelectionChange: (ids: string[]) => void;
  onEventDoubleClick: (event: GroupedEvent) => void;
  // Messages props
  messages: MIDIMessage[];
  selectedDevice?: string;
  filter?: Filter;
  selectedMessageIds: number[];
  onMessageSelectionChange: (ids: number[]) => void;
  onMessageDoubleClick: (message: MIDIMessage) => void;
}

export const EventsDisplay: React.FC<EventsDisplayProps> = memo(
  ({
    viewMode,
    groupedEvents,
    selectedEventIds,
    onEventSelectionChange,
    onEventDoubleClick,
    messages,
    selectedDevice,
    filter,
    selectedMessageIds,
    onMessageSelectionChange,
    onMessageDoubleClick,
  }) => {
    // Convert Filter to EventFilter for grouped events
    const eventFilter: EventFilter | undefined = (() => {
      if (!filter || filter === 'all') return 'all';
      // Map message types to event types
      switch (filter) {
        case 'NoteOn':
        case 'NoteOff':
        case 'Aftertouch':
          return 'Note';
        case 'ControlChange':
          return 'ControlChange';
        case 'PitchBend':
          return 'PitchBend';
        case 'ChannelPressure':
          return 'ChannelPressure';
        default:
          return 'all'; // Other types don't have grouped events
      }
    })();

    if (viewMode === 'grouped') {
      return (
        <GroupedEventsTable
          events={groupedEvents}
          selectedDevice={selectedDevice}
          filter={eventFilter}
          selectedIds={selectedEventIds}
          onSelectionChange={onEventSelectionChange}
          onRowDoubleClick={onEventDoubleClick}
        />
      );
    }

    return (
      <MessagesTable
        messages={messages}
        selectedDevice={selectedDevice}
        filter={filter}
        selectedIds={selectedMessageIds}
        onSelectionChange={onMessageSelectionChange}
        onRowDoubleClick={onMessageDoubleClick}
      />
    );
  }
);

EventsDisplay.displayName = 'EventsDisplay';

export default EventsDisplay;
