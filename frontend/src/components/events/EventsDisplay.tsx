import React, { memo, useCallback } from 'react';
import { GroupedEvent, ViewMode, EventFilter } from '../../types/events';
import { MIDIMessage, Filter } from '../../types';
import { GroupedEventsTable } from './GroupedEventsTable';
import MessagesTable from '../MessagesTable';

interface EventsDisplayProps {
  viewMode: ViewMode;
  // Grouped events props
  groupedEvents: GroupedEvent[];
  selectedEventIds: string[];
  onToggleEventSelection: (id: string, event?: React.MouseEvent) => void;
  onEventDoubleClick: (event: GroupedEvent) => void;
  // Messages props
  messages: MIDIMessage[];
  selectedDevice?: string;
  filter?: Filter;
  selectedMessageIds: number[];
  onToggleMessageSelection: (id: number, event?: React.MouseEvent) => void;
  onMessageDoubleClick: (message: MIDIMessage) => void;
}

export const EventsDisplay: React.FC<EventsDisplayProps> = memo(
  ({
    viewMode,
    groupedEvents,
    selectedEventIds,
    onToggleEventSelection,
    onEventDoubleClick,
    messages,
    selectedDevice,
    filter,
    selectedMessageIds,
    onToggleMessageSelection,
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

    // Wrap the message selection callback to match expected signature
    const handleMessageToggle = useCallback(
      (id: number) => onToggleMessageSelection(id),
      [onToggleMessageSelection]
    );

    if (viewMode === 'grouped') {
      return (
        <GroupedEventsTable
          events={groupedEvents}
          selectedDevice={selectedDevice}
          filter={eventFilter}
          selectedIds={selectedEventIds}
          onToggleSelection={onToggleEventSelection}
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
        onToggleSelection={handleMessageToggle}
        onRowDoubleClick={onMessageDoubleClick}
      />
    );
  }
);

EventsDisplay.displayName = 'EventsDisplay';

export default EventsDisplay;
