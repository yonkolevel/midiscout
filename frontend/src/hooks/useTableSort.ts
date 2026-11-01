import { useState, useMemo, useCallback } from 'react';

export type SortDirection = 'asc' | 'desc';

export interface SortState<T extends string> {
  column: T | null;
  direction: SortDirection;
}

export function useTableSort<T extends string, R>(
  data: R[],
  defaultColumn: T | null = null,
  defaultDirection: SortDirection = 'asc'
) {
  const [sortState, setSortState] = useState<SortState<T>>({
    column: defaultColumn,
    direction: defaultDirection,
  });

  const toggleSort = useCallback((column: T) => {
    setSortState((prev) => {
      if (prev.column === column) {
        return {
          column,
          direction: prev.direction === 'asc' ? 'desc' : 'asc',
        };
      }
      return { column, direction: 'asc' };
    });
  }, []);

  const sortedData = useMemo(() => {
    if (!sortState.column) return data;

    return [...data].sort((a, b) => {
      const aValue = (a as Record<string, unknown>)[sortState.column as string];
      const bValue = (b as Record<string, unknown>)[sortState.column as string];

      if (aValue === bValue) return 0;
      if (aValue === null || aValue === undefined) return 1;
      if (bValue === null || bValue === undefined) return -1;

      const comparison = aValue < bValue ? -1 : 1;
      return sortState.direction === 'asc' ? comparison : -comparison;
    });
  }, [data, sortState]);

  return {
    sortedData,
    sortState,
    toggleSort,
    setSortState,
  };
}
