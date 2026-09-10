import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../App';
import { createWailsBridge } from '../test/wailsBridge';
import notePackets from '../test/fixtures/grouped-note.json';

vi.mock('posthog-js', () => ({ default: {
  init: vi.fn(), capture: vi.fn(), setPersonProperties: vi.fn(),
} }));

let bridge: ReturnType<typeof createWailsBridge>;
let frames: Map<number, FrameRequestCallback>;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  localStorage.clear();
  localStorage.setItem('midiscout-view-mode', JSON.stringify('grouped'));
  bridge = createWailsBridge();
  bridge.install();
  frames = new Map();
  let nextFrame = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});
const emit = (index: number) => act(() => {
  const packet = notePackets[index];
  bridge.emit(packet.name, packet.payload);
});
const flush = () => act(() => {
  const queued = [...frames.values()];
  frames.clear();
  queued.forEach((callback) => callback(0));
});
async function mount() {
  const result = render(<StrictMode><App /></StrictMode>);
  await waitFor(() => expect(bridge.app.ReadProfileLibrary).toHaveBeenCalled());
  return result;
}

it.each([false, true])('retains the complete Wails note sequence when start already rendered: %s', async (renderStart) => {
  await mount();
  emit(0);
  if (renderStart) flush();
  emit(1);
  emit(2);
  flush();
  const row = screen.getByText('C4').closest('tr')!;
  expect(within(row).getByText('100ms')).toBeInTheDocument();
  expect(within(row).getByText('3')).toBeInTheDocument();
  expect(within(row).getByText('Vel 64 → 0')).toBeInTheDocument();
  fireEvent.doubleClick(row);
  expect(screen.getByText('Data Points (3)')).toBeInTheDocument();
  expect(screen.getByTitle('Time: 150ms')).toHaveTextContent('127');
  expect(screen.getByTitle('Time: 200ms')).toHaveTextContent('0');
  expect(screen.getByText('#1')).toBeInTheDocument();
  expect(screen.getByText('#2')).toBeInTheDocument();
  expect(screen.getByText('#3')).toBeInTheDocument();
  expect(screen.getByText('Peak').parentElement).toHaveTextContent('127');
  expect(screen.getByText('Min').parentElement).toHaveTextContent('0');
});

it('merges a queued controller update before a compatible legacy end payload', async () => {
  await mount();
  act(() => bridge.emit('midi_event_start', {
    ...notePackets[0].payload, id: 'cc', eventType: 'ControlChange', ccNumber: 7,
  }));
  flush();
  act(() => {
    bridge.emit('midi_event_update', { ...notePackets[1].payload, eventId: 'cc' });
    bridge.emit('midi_event_end', { eventId: 'cc', endTime: 150, duration: 50 });
  });
  flush();
  expect(screen.getByText('64 - 127')).toBeInTheDocument();
  const row = screen.getByText('64 - 127').closest('tr')!;
  expect(within(row).getByText('50ms')).toBeInTheDocument();
  expect(within(row).getByText('2')).toBeInTheDocument();
  fireEvent.doubleClick(row);
  expect(screen.getByTitle('Time: 150ms')).toHaveTextContent('127');
  expect(screen.getByText('#2')).toBeInTheDocument();
});

it('invalidates a queued frame on clear and ignores late completion from the old epoch', async () => {
  await mount();
  emit(0);
  emit(1);
  const staleFrame = [...frames.values()][0];
  fireEvent.click(screen.getByTitle('Clear all messages'));
  expect(frames.size).toBe(1); // Opening confirmation must not clear capture.
  fireEvent.click(screen.getByRole('button', { name: 'Clear capture history' }));
  expect(frames.size).toBe(0);
  emit(2); // Completion for a removed subject must not recreate it.
  act(() => bridge.emit('midi_event_start', { ...notePackets[0].payload, id: 'new-note', note: 62 }));
  // Model already-dispatched work even if cancellation cannot retract it.
  act(() => staleFrame(0));
  expect(screen.queryByText('C4')).not.toBeInTheDocument();
  expect(screen.queryByText('D4')).not.toBeInTheDocument();
  expect(frames.size).toBe(1);
  flush();
  expect(screen.getByText('D4')).toBeInTheDocument();
  expect(screen.queryByText('C4')).not.toBeInTheDocument();
});

it('drops queued observations on unmount and does not leak them into a remount', async () => {
  const { unmount } = await mount();
  emit(0);
  emit(1);
  const staleFrame = [...frames.values()][0];
  unmount();
  expect(frames.size).toBe(0);
  expect(bridge.listenerCount('midi_event_end')).toBe(0);
  await mount();
  emit(2);
  act(() => staleFrame(0));
  flush();
  expect(screen.queryByText('C4')).not.toBeInTheDocument();
});

it('renders end-only changes after the start frame and rejects updates after completion', async () => {
  await mount();
  emit(0);
  flush();
  emit(2);
  flush();
  const row = screen.getByText('C4').closest('tr')!;
  expect(within(row).getByText('100ms')).toBeInTheDocument();
  expect(within(row).getByText('3')).toBeInTheDocument();
  emit(1);
  flush();
  expect(within(screen.getByText('C4').closest('tr')!).getByText('3')).toBeInTheDocument();
});

it.each([false, true])('retains all samples beyond the backend cap; terminal already observed: %s', async (terminalAlreadyObserved) => {
  await mount();
  emit(0);
  const points = [{ timestamp: 100, value: 64 }];
  act(() => {
    for (let id = 2; id <= 105; id++) {
      const point = { timestamp: 150, value: id === 105 ? 127 : 0 };
      points.push(point);
      bridge.emit('midi_event_update', { eventId: notePackets[0].payload.id,
        newDataPoint: point, peakValue: id === 105 ? 127 : 64, minValue: 0, duration: 50, messageId: id });
    }
    if (terminalAlreadyObserved) {
      bridge.emit('midi_event_update', { eventId: notePackets[0].payload.id,
        newDataPoint: { timestamp: 150, value: 0 }, peakValue: 127, minValue: 0, duration: 50, messageId: 106 });
    }
    // The existing backend cap retains a reduced series; it must not erase UI history.
    const end = { ...notePackets[2].payload,
      dataPoints: [...points.filter((_, i) => i % 2 === 0), { timestamp: 150, value: 0 }],
      messageIds: Array.from({ length: 106 }, (_, i) => i + 1),
      terminalObservation: { dataPoint: { timestamp: 150, value: 0 }, messageId: 106 },
    };
    bridge.emit('midi_event_end', end);
    bridge.emit('midi_event_end', end);
  });
  flush();
  const row = screen.getByText('C4').closest('tr')!;
  expect(within(row).getByText('106')).toBeInTheDocument();
  fireEvent.doubleClick(row);
  expect(screen.getByText('Data Points (106)')).toBeInTheDocument();
  expect(screen.getByText('Peak').parentElement).toHaveTextContent('127');
  expect(screen.getByText('Min').parentElement).toHaveTextContent('0');
});

it('inspects a keyboard-focused Event and keeps raw deletion unavailable', async () => {
  await mount();
  emit(0);
  flush();
  const row = screen.getByText('C4').closest('tr')!;
  fireEvent.click(row);
  fireEvent.keyDown(row, { key: 'a', metaKey: true });
  expect(row).toHaveAttribute('aria-selected', 'true');
  fireEvent.keyDown(row, { key: 'Enter' });
  expect(screen.getByRole('button', { name: 'Event Details' })).toBeInTheDocument();
  fireEvent.keyDown(row, { key: 'Delete' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(bridge.runtime.EventsEmit).not.toHaveBeenCalledWith('delete_messages', expect.anything());
  emit(1);
  flush();
  expect(row).toHaveFocus();
  expect(row).toHaveAttribute('aria-selected', 'true');
});
