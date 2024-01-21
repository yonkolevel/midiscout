import * as React from 'react';
import { MessageType } from '../types';

interface Props {
  onFilterChange?: (filter: Filter) => void;
}

type Filter = MessageType | 'all' | undefined;

type FilterOption = {
  label: string;
  value: Filter;
};

const filters: FilterOption[] = [
  {
    label: 'All',
    value: 'all',
  },
  {
    label: 'Note On',
    value: MessageType.NoteOn,
  },
  {
    label: 'Note Off',
    value: MessageType.NoteOff,
  },
  {
    label: 'Control Change',
    value: MessageType.ControlChange,
  },
  {
    label: 'Program Change',
    value: MessageType.ProgramChange,
  },
  {
    label: 'Pitch Bend',
    value: MessageType.PitchBend,
  },
  {
    label: 'Aftertouch',
    value: MessageType.Aftertouch,
  },
  {
    label: 'Sysex',
    value: MessageType.SysEx,
  },
];

const buttonClassName = (currentFilter: Filter, option: FilterOption) => {
  return `btn  btn-sm ${
    currentFilter === option.value ? 'btn-active' : 'btn-ghost'
  }`;
};

const FiltersBar: React.FunctionComponent<Props> = (props) => {
  const [filter, setFilter] = React.useState<Filter>('all');

  return (
    <div className='flex justify-between items-center p-4  overflow-hidden lg:overflow-auto'>
      {filters.map((option) => {
        return (
          <button
            key={option.label}
            className={buttonClassName(filter, option)}
            onClick={() => {
              setFilter(option.value);
              if (props.onFilterChange) {
                props.onFilterChange(option.value);
              }
            }}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
};

export default FiltersBar;
