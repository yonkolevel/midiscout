import { useState, useCallback, useMemo, useEffect } from 'react';

// Generic selection hook that works with any ID type
export function useSelection<T = number>(retainedIds?: T[]) {
  const [selectedIds, setSelectedIds] = useState<T[]>([]);

  useEffect(() => {
    if (!retainedIds) return;
    const retained = new Set(retainedIds);
    setSelectedIds((prev) => {
      const next = prev.filter((id) => retained.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [retainedIds]);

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

  const removeIds = useCallback((ids: T[]) => {
    const removed = new Set(ids);
    setSelectedIds((prev) => prev.filter((id) => !removed.has(id)));
  }, []);

  const isSelected = useCallback(
    (id: T) => selectedIds.includes(id),
    [selectedIds]
  );

  const hasSelection = useMemo(() => selectedIds.length > 0, [selectedIds]);

  return {
    selectedIds,
    removeIds,
    setSelectedIds,
    toggleSelection,
    selectAll,
    clearSelection,
    isSelected,
    hasSelection,
  };
}
