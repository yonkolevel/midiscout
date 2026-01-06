import * as React from 'react';
import { Filter, MessageType } from '../types';

interface Props {
  onFilterChange?: (filter: Filter) => void;
}

type FilterOption = {
  label: string;
  shortLabel?: string;
  value: Filter;
};

const filters: FilterOption[] = [
  { label: 'All', value: 'all' },
  // Channel Voice
  { label: 'Note On', shortLabel: 'On', value: MessageType.NoteOn },
  { label: 'Note Off', shortLabel: 'Off', value: MessageType.NoteOff },
  { label: 'Control Change', shortLabel: 'CC', value: MessageType.ControlChange },
  { label: 'Program Change', shortLabel: 'PC', value: MessageType.ProgramChange },
  { label: 'Pitch Bend', shortLabel: 'Pitch', value: MessageType.PitchBend },
  { label: 'Aftertouch', shortLabel: 'AT', value: MessageType.Aftertouch },
  { label: 'Channel Pressure', shortLabel: 'CP', value: MessageType.ChannelPressure },
  // System
  { label: 'SysEx', value: MessageType.SysEx },
  { label: 'Clock', value: MessageType.TimingClock },
  { label: 'Start', value: MessageType.Start },
  { label: 'Stop', value: MessageType.Stop },
  { label: 'Continue', shortLabel: 'Cont', value: MessageType.Continue },
];

const FiltersBar: React.FunctionComponent<Props> = ({ onFilterChange }) => {
  const [filter, setFilter] = React.useState<Filter>('all');

  const handleFilterClick = (option: FilterOption) => {
    setFilter(option.value);
    onFilterChange?.(option.value);
  };

  return (
    <div className="px-4 py-2 border-b border-subtle">
      <div className="tab-container">
        {filters.map((option) => (
          <button
            key={option.label}
            className={`tab-pill ${
              filter === option.value ? 'tab-pill-active' : 'tab-pill-inactive'
            }`}
            onClick={() => handleFilterClick(option)}
            title={option.label}
          >
            <span className="hidden sm:inline">{option.label}</span>
            <span className="sm:hidden">{option.shortLabel || option.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
};

export default FiltersBar;
