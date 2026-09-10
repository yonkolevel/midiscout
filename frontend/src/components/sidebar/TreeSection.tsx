import * as React from 'react';
import { useState } from 'react';

interface TreeSectionProps {
  title: string;
  icon?: React.ReactNode;
  defaultExpanded?: boolean;
  children: React.ReactNode;
  count?: number;
  nested?: boolean;
}

const ChevronIcon: React.FC<{ expanded: boolean }> = ({ expanded }) => (
  <svg
    width={12}
    height={12}
    viewBox="0 0 12 12"
    className={`transition-transform duration-200 ${expanded ? 'rotate-90' : ''}`}
  >
    <path
      fill="currentColor"
      d="M4.5 2L9 6L4.5 10V2Z"
    />
  </svg>
);

const TreeSection: React.FC<TreeSectionProps> = ({
  title,
  icon,
  defaultExpanded = true,
  children,
  count,
  nested = false,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);

  return (
    <div className={nested ? 'ml-2' : 'mb-1'}>
      <button
        className={`tree-section-header w-full ${nested ? 'py-1' : ''}`}
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
      >
        <ChevronIcon expanded={expanded} />
        {icon && <span className="tree-node-icon text-base-content/60">{icon}</span>}
        <span className={`flex-1 text-left ${nested ? 'text-xs' : ''}`}>{title}</span>
        {count !== undefined && (
          <span className="text-base-content/40">{count}</span>
        )}
      </button>
      {expanded && <div className={nested ? 'ml-2' : 'ml-2'}>{children}</div>}
    </div>
  );
};

export default TreeSection;
