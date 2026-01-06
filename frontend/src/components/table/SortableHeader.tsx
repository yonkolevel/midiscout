import * as React from 'react';
import { SortDirection } from '../../hooks/useTableSort';

interface SortableHeaderProps {
  label: string;
  column: string;
  currentColumn: string | null;
  direction: SortDirection;
  onSort: (column: string) => void;
  className?: string;
}

const SortIcon: React.FC<{ direction: SortDirection; active: boolean }> = ({
  direction,
  active,
}) => (
  <svg
    width={10}
    height={10}
    viewBox="0 0 10 10"
    className={`ml-1 transition-opacity ${active ? 'opacity-100' : 'opacity-0'}`}
  >
    {direction === 'asc' ? (
      <path
        fill="currentColor"
        d="M5 2L9 8H1L5 2Z"
      />
    ) : (
      <path
        fill="currentColor"
        d="M5 8L1 2H9L5 8Z"
      />
    )}
  </svg>
);

const SortableHeader: React.FC<SortableHeaderProps> = ({
  label,
  column,
  currentColumn,
  direction,
  onSort,
  className = '',
}) => {
  const isActive = currentColumn === column;

  return (
    <th
      className={`table-header-cell ${className}`}
      onClick={() => onSort(column)}
    >
      <div className="flex items-center">
        {label}
        <SortIcon direction={direction} active={isActive} />
      </div>
    </th>
  );
};

export default SortableHeader;
