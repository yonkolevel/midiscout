import { useCallback, useState } from 'react';
import TrashFill from './icons/TrashFill';

interface IToolbarProps {
  onTogglePlay?: (boolean: boolean) => void;
  onClearMessages?: () => void;
  onDeleteSelected?: () => void;
  hasSelection?: boolean;
  selectionCount?: number;
}

const PauseICon = (props = {}) => (
  <svg
    xmlns='http://www.w3.org/2000/svg'
    width={15.311}
    height={19.465}
    {...props}
    className='text-orange-400'
  >
    <path
      fill='currentColor'
      fillOpacity={0.85}
      d='M1.675 19.465h2.75c1.1 0 1.672-.573 1.672-1.682V1.673C6.097.544 5.524.007 4.425 0h-2.75C.575 0 0 .573 0 1.673v16.11c-.006 1.11.567 1.682 1.675 1.682Zm8.87 0h2.74c1.109 0 1.674-.573 1.674-1.682V1.673C14.96.544 14.394 0 13.285 0h-2.74C9.434 0 8.86.573 8.86 1.673v16.11c0 1.11.569 1.682 1.684 1.682Z'
    />
  </svg>
);

const PlayIcon = (props: {}) => (
  <svg
    xmlns='http://www.w3.org/2000/svg'
    width={20.643}
    height={20.505}
    {...props}
    className='text-orange-400'
  >
    <path
      fill='currentColor'
      fillOpacity={0.85}
      d='M3.951 20.505c.496 0 .929-.186 1.46-.491l13.81-7.99c1.009-.595 1.422-1.041 1.422-1.766 0-.724-.413-1.171-1.422-1.755L5.411.505C4.88.197 4.448.023 3.952.023 3 .023 2.334.745 2.334 1.902v16.715c0 1.156.666 1.887 1.617 1.887Z'
    />
  </svg>
);

const Toolbar: React.FunctionComponent<IToolbarProps> = ({
  onTogglePlay,
  onClearMessages,
  onDeleteSelected,
  hasSelection,
  selectionCount,
}) => {
  const [isActive, setIsActive] = useState(true);
  const toggle = useCallback(() => {
    setIsActive(!isActive);
    onTogglePlay?.(!isActive);
  }, [isActive]);
  return (
    <div className='flex items-center p-4'>
      <label className='swap pr-4'>
        <input type='checkbox' />
        <span className='btn swap-on' onClick={toggle}>
          <PlayIcon />
        </span>
        <span className='btn swap-off' onClick={toggle}>
          <PauseICon />
        </span>
      </label>

      <button className='btn btn-ghost' onClick={onClearMessages}>
        <TrashFill className='text-base-500' />
      </button>

      {hasSelection && (
        <button
          className='btn btn-ghost text-error ml-2'
          onClick={onDeleteSelected}
        >
          <TrashFill className='text-error' />
          <span className='text-xs'>Delete ({selectionCount})</span>
        </button>
      )}
    </div>
  );
};

export default Toolbar;
