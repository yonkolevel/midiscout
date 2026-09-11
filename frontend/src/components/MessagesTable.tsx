import * as React from 'react';
import { useMemo, useRef, useEffect } from 'react';
import { Filter, MIDIMessage, MessageType } from '../types';
import { useRowNavigation } from '../hooks/useRowNavigation';
import { useTableSort } from '../hooks/useTableSort';
import SortableHeader from './table/SortableHeader';

interface IMessagesTableProps {
  followLive?: boolean;
  onFollowLiveChange?: (enabled: boolean) => void;
  messages: MIDIMessage[];
  emptyMessage?: string;
  selectedDevice?: string;
  filter?: Filter;
  selectedIds: number[];
  onSelectionChange: (ids: number[]) => void;
  onRowDoubleClick?: (message: MIDIMessage) => void;
}

const ColorsByNoteType: Record<MessageType, string> = {
  // Channel Voice Messages
  NoteOn: 'bg-signal-note',
  NoteOff: 'bg-signal-note',
  ControlChange: 'bg-signal-cc',
  ProgramChange: 'bg-signal-pressure',
  PitchBend: 'bg-signal-pitch',
  Aftertouch: 'bg-signal-pressure',
  ChannelPressure: 'bg-signal-pressure',
  // System Exclusive
  SysEx: 'bg-signal-system',
  // System Common
  SongPosition: 'bg-signal-system',
  SongSelect: 'bg-signal-system',
  TuneRequest: 'bg-signal-system',
  QuarterFrame: 'bg-signal-system',
  // System Real-Time
  TimingClock: 'bg-base-content/40',
  Start: 'bg-signal-note',
  Continue: 'bg-signal-note',
  Stop: 'bg-error',
  ActiveSensing: 'bg-base-content/30',
  Reset: 'bg-error',
};

// Helper to format the data column based on message type
const formatData = (msg: MIDIMessage): string => {
  switch (msg.Type) {
    case MessageType.NoteOn:
    case MessageType.NoteOff:
      return `Note ${msg.Note}, Vel ${msg.Velocity}`;
    case MessageType.ControlChange:
      return `CC ${msg.Note} = ${msg.Velocity}`;
    case MessageType.ProgramChange:
      return `Program ${msg.Note}`;
    case MessageType.Aftertouch:
      return `Note ${msg.Note}, Pressure ${msg.Velocity}`;
    case MessageType.ChannelPressure:
      return `Pressure ${msg.Velocity}`;
    case MessageType.PitchBend:
      return `Value ${msg.Value ?? 0}`;
    case MessageType.SysEx:
      return msg.Data ? `${msg.Data.length} bytes` : '';
    case MessageType.SongPosition:
      return `Beat ${msg.Value ?? 0}`;
    case MessageType.SongSelect:
      return `Song ${msg.Note}`;
    case MessageType.QuarterFrame:
      return `MTC ${msg.Value ?? 0}`;
    case MessageType.TimingClock:
    case MessageType.Start:
    case MessageType.Continue:
    case MessageType.Stop:
    case MessageType.ActiveSensing:
    case MessageType.Reset:
    case MessageType.TuneRequest:
      return ''; // No data for these
    default:
      return '';
  }
};

// Format channel - show dash for system messages (channel 0)
const formatChannel = (channel: number): string => {
  return channel === 0 ? '-' : String(channel);
};

type SortColumn = 'ID' | 'Type' | 'Channel' | 'Note';

const MessagesTable: React.FunctionComponent<IMessagesTableProps> = ({
  followLive = true, onFollowLiveChange,
  messages,
  emptyMessage = 'No messages to display',
  selectedDevice,
  filter,
  selectedIds,
  onSelectionChange,
  onRowDoubleClick,
}) => {
  // Filter messages
  const filteredData = useMemo(() => {
    let data = messages;

    if (selectedDevice) {
      data = data.filter((msg) => msg.DeviceID === selectedDevice);
    }

    if (filter && filter !== 'all') {
      data = data.filter((msg) => msg.Type === filter);
    }

    return data;
  }, [messages, selectedDevice, filter]);

  // Sort messages
  const { sortedData, sortState, toggleSort, setSortState } = useTableSort<SortColumn, MIDIMessage>(
    filteredData,
    'ID',
    'desc'
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (followLive) setSortState({ column: 'ID', direction: 'desc' });
  }, [followLive, setSortState]);
  useEffect(() => {
    if (followLive && scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [followLive, sortedData]);
  const sort = (column: SortColumn) => {
    if (column !== 'ID' || sortState.column !== 'ID' || sortState.direction === 'desc') onFollowLiveChange?.(false);
    toggleSort(column);
  };

  const rowProps = useRowNavigation(sortedData.map((row) => row.ID), selectedIds, onSelectionChange, (id) => {
    const message = sortedData.find((row) => row.ID === id);
    if (message) onRowDoubleClick?.(message);
  });

  return (
    <div className="flex-1 min-h-0 overflow-hidden">
      <div ref={scrollRef} className="h-full overflow-auto" onScroll={(event) => { if (event.currentTarget.scrollTop > 0) onFollowLiveChange?.(false); }}>
        <table role="grid" aria-label="Messages" aria-multiselectable="true" className="w-full">
          <thead className="sticky top-0 bg-base-100 z-10">
            <tr className="border-b border-subtle">
              <th className="table-header-cell w-8"></th>
              <SortableHeader
                label="ID"
                column="ID"
                currentColumn={sortState.column}
                direction={sortState.direction}
                onSort={(col) => sort(col as SortColumn)}
                className="w-20"
              />
              <SortableHeader
                label="Type"
                column="Type"
                currentColumn={sortState.column}
                direction={sortState.direction}
                onSort={(col) => sort(col as SortColumn)}
              />
              <SortableHeader
                label="Channel"
                column="Channel"
                currentColumn={sortState.column}
                direction={sortState.direction}
                onSort={(col) => sort(col as SortColumn)}
                className="w-24"
              />
              <SortableHeader
                label="Data"
                column="Note"
                currentColumn={sortState.column}
                direction={sortState.direction}
                onSort={(col) => sort(col as SortColumn)}
              />
            </tr>
          </thead>
          <tbody>
            {sortedData.map((row) => {
              const isSelected = selectedIds.includes(row.ID);
              return (
                <tr
                  key={row.ID}
                  {...rowProps(row.ID)}
                  className={`table-row-tight cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2 ${
                    isSelected ? 'table-row-selected' : ''
                  }`}
                >
                  <td className="table-cell w-8">
                    <span className={`status-dot ${ColorsByNoteType[row.Type]}`} />
                  </td>
                  <td className="table-cell text-muted font-mono text-xs">
                    {row.ID}
                  </td>
                  <td className="table-cell">{row.Type}</td>
                  <td className="table-cell text-base-content/80">{formatChannel(row.Channel)}</td>
                  <td className="table-cell font-mono">{formatData(row)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {sortedData.length === 0 && (
          <div role="status" className="flex items-center justify-center h-32 text-muted text-sm">
            {emptyMessage}
          </div>
        )}
      </div>
    </div>
  );
};

export default MessagesTable;
