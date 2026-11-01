import React, { useMemo, useCallback, memo, useRef, useEffect } from 'react';
import { GroupedEvent, EventType, EventFilter } from '../../types/events';
import { useRowNavigation } from '../../hooks/useRowNavigation';
import { GroupedEventRow } from './GroupedEventRow';

interface GroupedEventsTableProps {
  followLive?: boolean;
  onFollowLiveChange?: (enabled: boolean) => void;
  events: GroupedEvent[];
  emptyMessage?: string;
  selectedDevice?: string;
  filter?: EventFilter;
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
  onRowDoubleClick: (event: GroupedEvent) => void;
}

type SortKey = 'startTime' | 'eventType' | 'channel' | 'duration';
type SortDirection = 'asc' | 'desc';

export const GroupedEventsTable: React.FC<GroupedEventsTableProps> = memo(
  ({ followLive = true, onFollowLiveChange, events, emptyMessage = 'No events captured yet', selectedDevice, filter, selectedIds, onSelectionChange, onRowDoubleClick }) => {
    const [sortKey, setSortKey] = React.useState<SortKey>('startTime');
    const [sortDirection, setSortDirection] = React.useState<SortDirection>('desc');
    const tableRef = useRef<HTMLDivElement>(null);
    const selected = useMemo(() => new Set(selectedIds), [selectedIds]);

    useEffect(() => {
      if (followLive) { setSortKey('startTime'); setSortDirection('desc'); }
    }, [followLive]);
    useEffect(() => {
      if (followLive && tableRef.current) tableRef.current.scrollTop = 0;
    }, [followLive, events, selectedDevice, filter]);
    const handleScroll = () => {
      if (tableRef.current && tableRef.current.scrollTop > 0) onFollowLiveChange?.(false);
    };

    // Filter events
    const filteredEvents = useMemo(() => {
      let result = events;

      // Filter by device
      if (selectedDevice) {
        result = result.filter((e) => e.deviceId === selectedDevice);
      }

      // Filter by event type
      if (filter && filter !== 'all') {
        result = result.filter((e) => e.eventType === filter);
      }

      return result;
    }, [events, selectedDevice, filter]);

    // Sort events
    const sortedEvents = useMemo(() => {
      const sorted = [...filteredEvents].sort((a, b) => {
        let comparison = 0;

        switch (sortKey) {
          case 'startTime':
            comparison = a.startTime - b.startTime;
            break;
          case 'eventType':
            comparison = a.eventType.localeCompare(b.eventType);
            break;
          case 'channel':
            comparison = a.channel - b.channel;
            break;
          case 'duration':
            comparison = a.duration - b.duration;
            break;
        }

        return sortDirection === 'asc' ? comparison : -comparison;
      });

      return sorted;
    }, [filteredEvents, sortKey, sortDirection]);

    const rowProps = useRowNavigation(sortedEvents.map((event) => event.id), selectedIds, (ids) => {
      onFollowLiveChange?.(false);
      onSelectionChange(ids);
    }, (id) => {
      onFollowLiveChange?.(false);
      const event = sortedEvents.find((event) => event.id === id);
      if (event) onRowDoubleClick(event);
    });

    const stopFollowing = useCallback(() => onFollowLiveChange?.(false), [onFollowLiveChange]);

    const handleSort = useCallback(
      (key: SortKey) => {
        onFollowLiveChange?.(false);
        if (sortKey === key) {
          setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
        } else {
          setSortKey(key);
          setSortDirection('desc');
        }
      },
      [sortKey, onFollowLiveChange]
    );

    const SortIcon: React.FC<{ active: boolean; direction: SortDirection }> = ({
      active,
      direction,
    }) => (
      <svg
        className={`w-3 h-3 ml-1 inline-block transition-opacity ${
          active ? 'opacity-100' : 'opacity-30'
        }`}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
      >
        {direction === 'asc' ? (
          <polyline points="18 15 12 9 6 15" />
        ) : (
          <polyline points="6 9 12 15 18 9" />
        )}
      </svg>
    );

    if (sortedEvents.length === 0) {
      return (
        <div className="flex-1 flex items-center justify-center text-muted">
          <div className="text-center">
            <svg
              className="w-12 h-12 mx-auto mb-2 opacity-30"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1}
            >
              <path d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2z" />
            </svg>
            <p role="status">{emptyMessage}</p>
          </div>
        </div>
      );
    }

    return (
      <div
        ref={tableRef}
        className="flex-1 min-h-0 overflow-auto"
        onScroll={handleScroll}
      >
        <table role="grid" aria-label="Events" aria-multiselectable="true" className="table table-xs w-full">
          <thead className="sticky top-0 bg-base-200 text-muted z-10">
            <tr>
              <th className="w-8"></th>
              <th
                className="cursor-pointer hover:bg-base-300 transition-colors"
                aria-sort={sortKey === 'eventType' ? sortDirection === 'asc' ? 'ascending' : 'descending' : 'none'}
              >
                <button className="focus-visible:outline focus-visible:outline-primary" onClick={() => handleSort('eventType')}>
                  Type
                  <SortIcon active={sortKey === 'eventType'} direction={sortDirection} />
                </button>
              </th>
              <th
                className="cursor-pointer hover:bg-base-300 transition-colors text-center w-16"
                aria-sort={sortKey === 'channel' ? sortDirection === 'asc' ? 'ascending' : 'descending' : 'none'}
              >
                <button className="focus-visible:outline focus-visible:outline-primary" onClick={() => handleSort('channel')}>
                  Ch
                  <SortIcon active={sortKey === 'channel'} direction={sortDirection} />
                </button>
              </th>
              <th>Visualization</th>
              <th
                className="cursor-pointer hover:bg-base-300 transition-colors text-right w-20"
                aria-sort={sortKey === 'duration' ? sortDirection === 'asc' ? 'ascending' : 'descending' : 'none'}
              >
                <button className="focus-visible:outline focus-visible:outline-primary" onClick={() => handleSort('duration')}>
                  Duration
                  <SortIcon active={sortKey === 'duration'} direction={sortDirection} />
                </button>
              </th>
              <th className="text-right w-24">Values</th>
              <th className="text-center w-16">Msgs</th>
              <th className="w-8"></th>
            </tr>
          </thead>
          <tbody>
            {sortedEvents.map((event) => (
              <GroupedEventRow
                key={event.id}
                onInspect={stopFollowing}
                event={event}
                isSelected={selected.has(event.id)}
                rowProps={rowProps(event.id)}
              />
            ))}
          </tbody>
        </table>
      </div>
    );
  }
);

GroupedEventsTable.displayName = 'GroupedEventsTable';

export default GroupedEventsTable;
