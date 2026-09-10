import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSelection } from './useSelection';
import { MIDIMessage, MessageType } from '../types';

const createMessage = (id: number): MIDIMessage => ({
  ID: id,
  Type: MessageType.NoteOn,
  Channel: 1,
  DeviceID: 'test-device',
  Note: 60,
  Velocity: 100,
});

describe('useSelection', () => {
  describe('initial state', () => {
    it('should start with empty selection', () => {
      const { result } = renderHook(() => useSelection());
      expect(result.current.selectedIds).toEqual([]);
    });
  });

  describe('toggleSelection', () => {
    it('should add message ID when not selected', () => {
      const { result } = renderHook(() => useSelection());

      act(() => {
        result.current.toggleSelection(1);
      });

      expect(result.current.selectedIds).toEqual([1]);
    });

    it('should remove message ID when already selected', () => {
      const { result } = renderHook(() => useSelection());

      act(() => {
        result.current.toggleSelection(1);
        result.current.toggleSelection(1);
      });

      expect(result.current.selectedIds).toEqual([]);
    });

    it('should support multiple selections', () => {
      const { result } = renderHook(() => useSelection());

      act(() => {
        result.current.toggleSelection(1);
        result.current.toggleSelection(2);
        result.current.toggleSelection(3);
      });

      expect(result.current.selectedIds).toEqual([1, 2, 3]);
    });
  });

  describe('selectAll', () => {
    it('should select all message IDs from provided messages', () => {
      const messages = [createMessage(1), createMessage(2), createMessage(3)];
      const { result } = renderHook(() => useSelection());

      act(() => {
        result.current.selectAll(messages);
      });

      expect(result.current.selectedIds).toEqual([1, 2, 3]);
    });

    it('should replace existing selection', () => {
      const { result } = renderHook(() => useSelection());

      act(() => {
        result.current.toggleSelection(99);
        result.current.selectAll([createMessage(1), createMessage(2)]);
      });

      expect(result.current.selectedIds).toEqual([1, 2]);
    });

    it('should handle empty messages array', () => {
      const { result } = renderHook(() => useSelection());

      act(() => {
        result.current.toggleSelection(1);
        result.current.selectAll([]);
      });

      expect(result.current.selectedIds).toEqual([]);
    });
  });

  describe('clearSelection', () => {
    it('should clear all selections', () => {
      const { result } = renderHook(() => useSelection());

      act(() => {
        result.current.toggleSelection(1);
        result.current.toggleSelection(2);
        result.current.clearSelection();
      });

      expect(result.current.selectedIds).toEqual([]);
    });
  });

  describe('isSelected', () => {
    it('should return true for selected IDs', () => {
      const { result } = renderHook(() => useSelection());

      act(() => {
        result.current.toggleSelection(1);
      });

      expect(result.current.isSelected(1)).toBe(true);
    });

    it('should return false for unselected IDs', () => {
      const { result } = renderHook(() => useSelection());

      expect(result.current.isSelected(1)).toBe(false);
    });
  });

  describe('hasSelection', () => {
    it('should return false when nothing selected', () => {
      const { result } = renderHook(() => useSelection());
      expect(result.current.hasSelection).toBe(false);
    });

    it('should return true when something is selected', () => {
      const { result } = renderHook(() => useSelection());

      act(() => {
        result.current.toggleSelection(1);
      });

      expect(result.current.hasSelection).toBe(true);
    });
  });
});

it('drops unavailable group identities without disturbing retained selections or resurrecting removed IDs', () => {
  const { result, rerender } = renderHook(({ retained }) => useSelection<string>(retained), { initialProps: { retained: ['first', 'second'] } });
  act(() => result.current.selectAll([{ id: 'first' }, { id: 'second' }]));
  rerender({ retained: ['second', 'new'] });
  expect(result.current.selectedIds).toEqual(['second']);
  rerender({ retained: ['first', 'second', 'new'] });
  expect(result.current.selectedIds).toEqual(['second']);
  rerender({ retained: [] });
  expect(result.current.selectedIds).toEqual([]);
});
