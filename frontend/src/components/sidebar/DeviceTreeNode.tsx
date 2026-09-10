import * as React from 'react';

interface DeviceTreeNodeProps {
  name: string;
  id: string;
  isSelected: boolean;
  isFavorite: boolean;
  isConnected?: boolean;
  onClick: () => void;
  onToggleFavorite: () => void;
}

const MidiIcon = () => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
  </svg>
);

const StarIcon: React.FC<{ filled: boolean }> = ({ filled }) => (
  <svg
    width={12}
    height={12}
    viewBox="0 0 24 24"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth={2}
    className={filled ? 'text-primary' : 'text-base-content/30'}
  >
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
  </svg>
);

const DeviceTreeNode: React.FC<DeviceTreeNodeProps> = ({
  name,
  isSelected,
  isFavorite,
  isConnected = true,
  onClick,
  onToggleFavorite,
}) => {
  return (
    <div
      className={`tree-node group ${isSelected ? 'tree-node-selected' : ''}`}
    >
      <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={onClick} aria-pressed={isSelected} aria-label={name}>
      <span
        className={`status-dot ${isConnected ? 'bg-success' : 'bg-error'}`}
      />
      <span className="tree-node-icon text-base-content/60">
        <MidiIcon />
      </span>
      <span className="flex-1 truncate text-sm">{name}</span>
      </button>
      <button
        className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 transition-opacity p-1 hover:bg-subtle rounded"
        onClick={(e) => {
          e.stopPropagation();
          onToggleFavorite();
        }}
        title={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
      >
        <StarIcon filled={isFavorite} />
      </button>
    </div>
  );
};

export default DeviceTreeNode;
