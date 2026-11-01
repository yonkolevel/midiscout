import React, { memo } from 'react';
import { GroupedEvent, ViewMode } from '../../types/events';
import { MIDIMessage, Filter } from '../../types';
import { GroupedEventsTable } from './GroupedEventsTable';
import { eventFilterFor } from '../../utils/eventFilter';
import MessagesTable from '../MessagesTable';

interface EventsDisplayProps {
  followLive: boolean;
  onFollowLiveChange: (enabled: boolean) => void;
  viewMode: ViewMode;
  emptyCaptureMessage: string;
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
    followLive, onFollowLiveChange,
    viewMode,
    emptyCaptureMessage,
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
    const eventFilter = eventFilterFor(filter);

    if (viewMode === 'grouped' && eventFilter !== null) {
      return (
        <GroupedEventsTable
          followLive={followLive}
          onFollowLiveChange={onFollowLiveChange}
          events={groupedEvents}
          emptyMessage={groupedEvents.length > 0 || (messages.length > 0 && (selectedDevice || filter !== 'all'))
            ? 'No events match the current filters.'
            : messages.length > 0
            ? messages.every((message) => eventFilterFor(message.Type) === null)
              ? 'Retained messages have no grouped representation. Choose Messages to inspect them.'
              : 'No grouped events retained. Choose Messages to inspect retained messages.'
            : emptyCaptureMessage}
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
        followLive={followLive}
        onFollowLiveChange={onFollowLiveChange}
        messages={messages}
        emptyMessage={messages.length > 0 ? 'No messages match the current filters.' : emptyCaptureMessage}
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
