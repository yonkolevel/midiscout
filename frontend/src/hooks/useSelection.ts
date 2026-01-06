import { useState, useCallback, useMemo } from 'react';
import { MIDIMessage } from '../types';

export function useSelection() {
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const toggleSelection = useCallback((id: number) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((selectedId) => selectedId !== id);
      }
      return [...prev, id];
    });
  }, []);

  const selectAll = useCallback((messages: MIDIMessage[]) => {
    setSelectedIds(messages.map((m) => m.ID));
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds([]);
  }, []);

  const isSelected = useCallback(
    (id: number) => selectedIds.includes(id),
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
