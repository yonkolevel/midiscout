import * as React from 'react';
import { useMemo } from 'react';
import { Filter, MIDIMessage, MessageType } from '../types';
import { useRowNavigation } from '../hooks/useRowNavigation';
import { useTableSort } from '../hooks/useTableSort';
import SortableHeader from './table/SortableHeader';

interface IMessagesTableProps {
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
  NoteOn: 'bg-success',
  NoteOff: 'bg-success',
  ControlChange: 'bg-primary',
  ProgramChange: 'bg-accent',
  PitchBend: 'bg-secondary',
  Aftertouch: 'bg-secondary',
  ChannelPressure: 'bg-secondary',
  // System Exclusive
  SysEx: 'bg-info',
  // System Common
  SongPosition: 'bg-warning',
  SongSelect: 'bg-warning',
  TuneRequest: 'bg-warning',
  QuarterFrame: 'bg-warning',
  // System Real-Time
  TimingClock: 'bg-base-content/40',
  Start: 'bg-success',
  Continue: 'bg-success',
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
  const { sortedData, sortState, toggleSort } = useTableSort<SortColumn, MIDIMessage>(
    filteredData,
    'ID',
    'desc'
  );

  const rowProps = useRowNavigation(sortedData.map((row) => row.ID), selectedIds, onSelectionChange, (id) => {
    const message = sortedData.find((row) => row.ID === id);
    if (message) onRowDoubleClick?.(message);
  });

  return (
    <div className="flex-1 overflow-hidden">
      <div className="h-full overflow-auto">
        <table role="grid" aria-label="Messages" aria-multiselectable="true" className="w-full">
          <thead className="sticky top-0 bg-base-100 z-10">
            <tr className="border-b border-subtle">
              <th className="table-header-cell w-8"></th>
              <SortableHeader
                label="ID"
                column="ID"
                currentColumn={sortState.column}
                direction={sortState.direction}
                onSort={(col) => toggleSort(col as SortColumn)}
                className="w-20"
              />
              <SortableHeader
                label="Type"
                column="Type"
                currentColumn={sortState.column}
                direction={sortState.direction}
                onSort={(col) => toggleSort(col as SortColumn)}
              />
              <SortableHeader
                label="Channel"
                column="Channel"
                currentColumn={sortState.column}
                direction={sortState.direction}
                onSort={(col) => toggleSort(col as SortColumn)}
                className="w-24"
              />
              <SortableHeader
                label="Data"
                column="Note"
                currentColumn={sortState.column}
                direction={sortState.direction}
                onSort={(col) => toggleSort(col as SortColumn)}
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
                  <td className="table-cell text-base-content/60 font-mono text-xs">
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
          <div role="status" className="flex items-center justify-center h-32 text-base-content/50 text-sm">
            {emptyMessage}
          </div>
        )}
      </div>
    </div>
  );
};

export default MessagesTable;
