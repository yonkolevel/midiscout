import { useCallback, useState } from 'react';
import TrashFill from './icons/TrashFill';
import StatusIndicator from './toolbar/StatusIndicator';

interface IToolbarProps {
  onTogglePlay?: (isPlaying: boolean) => void;
  onClearMessages?: () => void;
  onDeleteSelected?: () => void;
  hasSelection?: boolean;
  selectionCount?: number;
  connectedDevices?: number;
  totalDevices?: number;
}

const PauseIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={20}
    height={20}
    viewBox="0 0 16 20"
    className="text-primary"
  >
    <path
      fill="currentColor"
      d="M1.675 19.465h2.75c1.1 0 1.672-.573 1.672-1.682V1.673C6.097.544 5.524.007 4.425 0h-2.75C.575 0 0 .573 0 1.673v16.11c-.006 1.11.567 1.682 1.675 1.682Zm8.87 0h2.74c1.109 0 1.674-.573 1.674-1.682V1.673C14.96.544 14.394 0 13.285 0h-2.74C9.434 0 8.86.573 8.86 1.673v16.11c0 1.11.569 1.682 1.684 1.682Z"
    />
  </svg>
);

const PlayIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={20}
    height={20}
    viewBox="0 0 21 21"
    className="text-base-content/60"
  >
    <path
      fill="currentColor"
      d="M3.951 20.505c.496 0 .929-.186 1.46-.491l13.81-7.99c1.009-.595 1.422-1.041 1.422-1.766 0-.724-.413-1.171-1.422-1.755L5.411.505C4.88.197 4.448.023 3.952.023 3 .023 2.334.745 2.334 1.902v16.715c0 1.156.666 1.887 1.617 1.887Z"
    />
  </svg>
);

const ClearIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width={18}
    height={18}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <circle cx="12" cy="12" r="10" />
    <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
  </svg>
);

const Toolbar: React.FunctionComponent<IToolbarProps> = ({
  onTogglePlay,
  onClearMessages,
  onDeleteSelected,
  hasSelection,
  selectionCount,
  connectedDevices = 0,
  totalDevices = 0,
}) => {
  const [isPlaying, setIsPlaying] = useState(true);

  const toggle = useCallback(() => {
    const newState = !isPlaying;
    setIsPlaying(newState);
    onTogglePlay?.(newState);
  }, [isPlaying, onTogglePlay]);

  return (
    <div className="flex items-center justify-between px-4 py-2 border-b border-subtle">
      <div className="flex items-center">
        {/* Play/Pause button group */}
        <div className="flex items-center rounded-md border border-subtle bg-base-200">
          <button
            className={`toolbar-btn ${isPlaying ? 'toolbar-btn-active' : ''}`}
            onClick={toggle}
            title={isPlaying ? 'Pause recording' : 'Start recording'}
          >
            {isPlaying ? <PauseIcon /> : <PlayIcon />}
          </button>
        </div>

        <div className="toolbar-divider" />

        {/* Clear button */}
        <button
          className="toolbar-btn"
          onClick={onClearMessages}
          title="Clear all messages"
        >
          <ClearIcon />
        </button>

        {/* Delete selected button */}
        {hasSelection && (
          <>
            <div className="toolbar-divider" />
            <button
              className="toolbar-btn text-error hover:bg-error/10"
              onClick={onDeleteSelected}
              title={`Delete ${selectionCount} selected`}
            >
              <TrashFill className="w-4 h-4" />
            </button>
            <span className="text-xs text-error ml-1">({selectionCount})</span>
          </>
        )}
      </div>

      {/* Status indicator on the right */}
      <StatusIndicator
        connectedCount={connectedDevices}
        totalCount={totalDevices}
      />
    </div>
  );
};

export default Toolbar;
