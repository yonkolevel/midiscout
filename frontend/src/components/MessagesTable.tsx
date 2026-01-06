import * as React from 'react';
import { Filter, MIDIMessage, MessageType } from '../types';
import ChevronDown from './icons/ChevronDown';
import Container from './Container';
import CircleFill from './icons/Circle';

interface IMessagesTableProps {
  messages: MIDIMessage[];
  selectedDevice?: string;
  filter?: Filter;
  selectedIds: number[];
  onToggleSelection: (id: number) => void;
  onRowDoubleClick?: (message: MIDIMessage) => void;
}

interface IFiltersProps {}

const ColorsByNoteType: { [key in MessageType]: string } = {
  NoteOn: 'text-green',
  NoteOff: 'text-green',
  ControlChange: 'text-orange',
  ProgramChange: 'text-pink',
  PitchBend: 'text-blue',
  Aftertouch: 'text-blue',
  SysEx: 'text-purple',
  ChannelPressure: '',
};

const Filters: React.FunctionComponent<IFiltersProps> = (props) => {
  return (
    <div className='flex flex-row justify-even w-full'>
      <div className='dropdown dropdown-bottom'>
        <div tabIndex={0} role='button' className='btn m-1'>
          Note
          <ChevronDown />
        </div>
        <ul
          tabIndex={0}
          className='dropdown-content z-[1] menu p-2 shadow bg-base-300 rounded-box w-52'
        >
          <li>
            <a>Note</a>
          </li>
          <li>
            <a>Type</a>
          </li>
        </ul>
      </div>

      <div className='dropdown dropdown-bottom'>
        <div tabIndex={0} role='button' className='btn m-1'>
          Contains
          <ChevronDown />
        </div>
        <ul
          tabIndex={0}
          className='dropdown-content z-[1] menu p-2 shadow bg-base-300 rounded-box w-52'
        >
          <li>
            <a>Contains</a>
          </li>
          <li>
            <a>Not contains</a>
          </li>
        </ul>
      </div>
    </div>
  );
};

const MessagesTable: React.FunctionComponent<IMessagesTableProps> = ({
  messages: tableData,
  selectedDevice,
  filter,
  selectedIds,
  onToggleSelection,
  onRowDoubleClick,
}) => {
  console.log(selectedDevice);
  if (selectedDevice) {
    tableData = tableData.filter(
      (message) => message.DeviceID === selectedDevice
    );
  }

  if (filter == MessageType.NoteOn) {
    tableData = tableData.filter(
      (message) => message.Type === MessageType.NoteOn
    );
  }

  if (filter == MessageType.NoteOff) {
    tableData = tableData.filter(
      (message) => message.Type === MessageType.NoteOff
    );
  }

  if (filter == MessageType.ControlChange) {
    tableData = tableData.filter(
      (message) => message.Type === MessageType.ControlChange
    );
  }

  if (filter == MessageType.ProgramChange) {
    tableData = tableData.filter(
      (message) => message.Type === MessageType.ProgramChange
    );
  }

  if (filter == MessageType.PitchBend) {
    tableData = tableData.filter(
      (message) => message.Type === MessageType.PitchBend
    );
  }

  if (filter == MessageType.Aftertouch) {
    tableData = tableData.filter(
      (message) => message.Type === MessageType.Aftertouch
    );
  }

  if (filter == MessageType.SysEx) {
    tableData = tableData.filter(
      (message) => message.Type === MessageType.SysEx
    );
  }

  return (
    <Container>
      <div className='relative w-full'>
        {/* TODO: implement dynamic filters */}
        {/* <div className='z-10 bg-base-100'>
          <Filters />
          <div className='divider before:bg-slate-800 after:bg-slate-800'></div>
        </div> */}
        <div className='pr-4 flex-none overflow-hidden lg:overflow-auto max-h-96'>
          <table className='table px-8'>
            <thead>
              <tr>
                <th className="w-4">
                  <label></label>
                </th>
                <th scope='col' className='py-3 px-6'>
                  ID
                </th>
                <th scope='col' className='py-3 px-6'>
                  Type
                </th>
                <th scope='col' className='py-3 px-6'>
                  Channel
                </th>
                <th scope='col' className='py-3 px-6'>
                  Data
                </th>
              </tr>
            </thead>
            <tbody>
              {tableData.map((row) => {
                const isSelected = selectedIds.includes(row.ID);
                return (
                  <tr
                    key={row.ID}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-600/40 hover:bg-blue-600/50'
                        : 'hover:bg-base-300'
                    }`}
                    style={isSelected ? { background: 'rgba(59, 130, 246, 0.35)' } : {}}
                    onClick={() => onToggleSelection(row.ID)}
                    onDoubleClick={() => onRowDoubleClick?.(row)}
                  >
                    <th>
                      <label>
                        <CircleFill className={ColorsByNoteType[row.Type]} />
                      </label>
                    </th>
                    <td className='py-4 px-6'>{row.ID}</td>
                    <td className='py-4 px-6'>{row.Type}</td>
                    <td className='py-4 px-6'>{row.Channel}</td>
                    <td className='py-4 px-6'>{row.Note}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Container>
  );
};

export default MessagesTable;
