import * as React from 'react';

interface ProfileTreeNodeProps {
  name: string;
  id: string;
  controlCount: number;
  isSelected: boolean;
  onClick: () => void;
  onDelete: () => void;
}

const ProfileIcon = () => (
  <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <rect x="4" y="2" width="16" height="20" rx="2" />
    <line x1="8" y1="6" x2="16" y2="6" />
    <line x1="8" y1="10" x2="16" y2="10" />
    <line x1="8" y1="14" x2="12" y2="14" />
  </svg>
);

const TrashIcon = () => (
  <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <polyline points="3 6 5 6 21 6" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </svg>
);

const ProfileTreeNode: React.FC<ProfileTreeNodeProps> = ({
  name,
  controlCount,
  isSelected,
  onClick,
  onDelete,
}) => {
  return (
    <div
      className={`tree-node group ${isSelected ? 'tree-node-selected' : ''}`}
    >
      <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={onClick} aria-pressed={isSelected} aria-label={name}>
      <span className="tree-node-icon text-base-content/60">
        <ProfileIcon />
      </span>
      <span className="flex-1 truncate text-sm">{name}</span>
      <span className="badge badge-xs badge-ghost text-base-content/40">{controlCount}</span>
      </button>
      <button
        className="opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100 transition-opacity p-1 hover:bg-error/10 hover:text-error rounded"
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        title="Delete profile"
      >
        <TrashIcon />
      </button>
    </div>
  );
};

export default ProfileTreeNode;
