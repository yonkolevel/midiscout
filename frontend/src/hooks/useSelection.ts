import { useState, useCallback, useMemo } from 'react';
import { MIDIMessage } from '../types';

// Generic selection hook that works with any ID type
export function useSelection<T = number>() {
  const [selectedIds, setSelectedIds] = useState<T[]>([]);

  const toggleSelection = useCallback((id: T, event?: React.MouseEvent) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((selectedId) => selectedId !== id);
      }
      return [...prev, id];
    });
  }, []);

  const selectAll = useCallback((items: { ID: T }[] | { id: T }[]) => {
    // Support both ID and id property names
    setSelectedIds(items.map((item) => ('ID' in item ? item.ID : item.id)));
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds([]);
  }, []);

  const isSelected = useCallback(
    (id: T) => selectedIds.includes(id),
    [selectedIds]
  );

  const hasSelection = useMemo(() => selectedIds.length > 0, [selectedIds]);

  return {
    selectedIds,
    toggleSelection,
    selectAll,
    clearSelection,
    isSelected,
    hasSelection,
  };
}
