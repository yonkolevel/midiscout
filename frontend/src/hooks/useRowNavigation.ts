import { useRef, useState } from 'react';
import { blocksStreamKeyboard } from '../utils/keyboardScope';

export type RowNavigationProps = React.HTMLAttributes<HTMLTableRowElement> & { ref: (row: HTMLTableRowElement | null) => void };

// Rows own focus and the range anchor; the workspace owns selected identities.
export function useRowNavigation<T extends string | number>(ids: T[], selectedIds: T[], onSelectionChange: (ids: T[]) => void, onInspect: (id: T) => void) {
  const [focusedId, setFocusedId] = useState<T | undefined>();
  const anchor = useRef<T>();
  const rows = useRef(new Map<T, HTMLTableRowElement>());
  const props = useRef(new Map<T, RowNavigationProps>());
  // Stable row handlers still read the current displayed order, selection and
  // workspace callbacks. Completed rows can then actually benefit from memo.
  const latest = useRef({ ids, selectedIds, onSelectionChange, onInspect });
  latest.current = { ids, selectedIds, onSelectionChange, onInspect };
  const retained = new Set(ids);
  const selected = new Set(selectedIds);
  const tabStop = focusedId !== undefined && retained.has(focusedId) ? focusedId : ids[0];
  for (const id of props.current.keys()) {
    if (!retained.has(id)) props.current.delete(id);
  }

  const select = (id: T, modifiers: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => {
    const { ids, selectedIds, onSelectionChange } = latest.current;
    const start = anchor.current === undefined ? -1 : ids.indexOf(anchor.current);
    if (modifiers.shiftKey && start !== -1) {
      const end = ids.indexOf(id);
      const range = ids.slice(Math.min(start, end), Math.max(start, end) + 1);
      onSelectionChange(modifiers.ctrlKey || modifiers.metaKey ? Array.from(new Set([...selectedIds, ...range])) : range);
    } else {
      anchor.current = id;
      onSelectionChange(modifiers.ctrlKey || modifiers.metaKey
        ? selectedIds.includes(id) ? selectedIds.filter((selected) => selected !== id) : [...selectedIds, id]
        : [id]);
    }
  };

  return (id: T): RowNavigationProps => {
    let rowProps = props.current.get(id);
    if (!rowProps) {
      rowProps = {
        ref: (row) => { if (row) rows.current.set(id, row); else rows.current.delete(id); },
        onFocus: (event) => { if (event.target === event.currentTarget) setFocusedId(id); },
        onClick: (event) => {
          if ((event.target as Element).closest('button, input, select, a[href]')) return;
          event.currentTarget.focus();
          select(id, event);
        },
        onDoubleClick: (event) => {
          if (!(event.target as Element).closest('button, input, select, a[href]')) latest.current.onInspect(id);
        },
        onKeyDown: (event) => {
          if (blocksStreamKeyboard(event.nativeEvent)) return;
          const { ids, onInspect, onSelectionChange } = latest.current;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const next = ids[Math.max(0, Math.min(ids.length - 1, ids.indexOf(id) + (event.key === 'ArrowDown' ? 1 : -1)))];
            rows.current.get(next)?.focus();
            if (event.shiftKey || !(event.ctrlKey || event.metaKey)) select(next, event);
          } else if (event.key === 'Enter') {
            event.preventDefault();
            onInspect(id);
          } else if (event.key === ' ') {
            event.preventDefault();
            select(id, { ...event, ctrlKey: true });
          } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
            event.preventDefault();
            onSelectionChange(ids);
          }
        },
      };
    }
    const tabIndex = id === tabStop ? 0 : -1;
    const isSelected = selected.has(id);
    if (rowProps.tabIndex !== tabIndex || rowProps['aria-selected'] !== isSelected) {
      rowProps = { ...rowProps, tabIndex, 'aria-selected': isSelected };
    }
    props.current.set(id, rowProps);
    return rowProps;
  };
}
