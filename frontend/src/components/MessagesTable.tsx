import * as React from 'react';
import { useMemo } from 'react';
import { Filter, MIDIMessage, MessageType } from '../types';
import { useTableSort } from '../hooks/useTableSort';
import SortableHeader from './table/SortableHeader';

interface IMessagesTableProps {
  messages: MIDIMessage[];
  selectedDevice?: string;
  filter?: Filter;
  selectedIds: number[];
  onToggleSelection: (id: number) => void;
  onRowDoubleClick?: (message: MIDIMessage) => void;
}

const ColorsByNoteType: { [key in MessageType]: string } = {
  NoteOn: 'bg-success',
  NoteOff: 'bg-success',
  ControlChange: 'bg-primary',
  ProgramChange: 'bg-accent',
  PitchBend: 'bg-secondary',
  Aftertouch: 'bg-secondary',
  SysEx: 'bg-info',
  ChannelPressure: 'bg-base-content/50',
};

type SortColumn = 'ID' | 'Type' | 'Channel' | 'Note';

const MessagesTable: React.FunctionComponent<IMessagesTableProps> = ({
  messages,
  selectedDevice,
  filter,
  selectedIds,
  onToggleSelection,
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

  return (
    <div className="flex-1 overflow-hidden">
      <div className="h-full overflow-auto">
        <table className="w-full">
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
                  className={`table-row-tight cursor-pointer ${
                    isSelected ? 'table-row-selected' : ''
                  }`}
                  onClick={() => onToggleSelection(row.ID)}
                  onDoubleClick={() => onRowDoubleClick?.(row)}
                >
                  <td className="table-cell w-8">
                    <span className={`status-dot ${ColorsByNoteType[row.Type]}`} />
                  </td>
                  <td className="table-cell text-base-content/60 font-mono text-xs">
                    {row.ID}
                  </td>
                  <td className="table-cell">{row.Type}</td>
                  <td className="table-cell text-base-content/80">{row.Channel}</td>
                  <td className="table-cell font-mono">{row.Note}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {sortedData.length === 0 && (
          <div className="flex items-center justify-center h-32 text-base-content/50 text-sm">
            No messages to display
          </div>
        )}
      </div>
    </div>
  );
};

export default MessagesTable;
