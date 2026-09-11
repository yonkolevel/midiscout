import * as React from 'react';
import { eventFilterFor } from '../utils/eventFilter';
import { Filter, MessageType } from '../types';

interface Props {
  filter: Filter;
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

const FiltersBar: React.FunctionComponent<Props> = ({ filter, onFilterChange }) => {

  const handleFilterClick = (option: FilterOption) => {
    onFilterChange?.(option.value);
  };

  return (
    <div role="region" aria-label="Message filters" tabIndex={0} className="px-3 py-2 border-b border-subtle shrink-0 max-h-[16vh] overflow-y-auto">
      <div className="tab-container flex-wrap">
        {filters.map((option) => (
          <button
            key={option.label}
            className={`tab-pill ${
              filter === option.value ? 'tab-pill-active' : 'tab-pill-inactive'
            }`}
            onClick={() => handleFilterClick(option)}
            title={option.label}
            aria-pressed={filter === option.value}
          >
            <span className="hidden sm:inline">{option.label}</span>
            <span className="sm:hidden">{option.shortLabel || option.label}</span>
          </button>
        ))}
      </div>
      {eventFilterFor(filter) === null && <p role="status" className="text-xs text-muted mt-1">
        This filter requires Messages. Choose All or a groupable type to use Events.
      </p>}
    </div>
  );
};

export default FiltersBar;
