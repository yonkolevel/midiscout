import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EventsOn } from '../wailsjs/runtime';
import App from './App';
import { MIDIMessage, MessageType } from './types';
import { createWailsBridge } from './test/wailsBridge';

vi.mock('posthog-js', () => ({ default: {
  init: vi.fn(), capture: vi.fn(), setPersonProperties: vi.fn(),
} }));

let bridge: ReturnType<typeof createWailsBridge>;
const subscriptions = [
  'connected_devices', 'midi_message', 'midi_messages_trimmed',
  'virtual_enabled', 'virtual_output_enabled', 'spy_started', 'spy_stopped',
  'midi_event_start', 'midi_event_update', 'midi_event_end',
  'recording_started', 'recording_stopped', 'recording_control_added',
];

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('midiscout-view-mode', JSON.stringify('flat'));
  bridge = createWailsBridge();
  bridge.install();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

function receiveNote() {
  act(() => {
    bridge.emit('connected_devices', { 'Fixture Keyboard': 'Fixture Keyboard' });
    bridge.emit('midi_message', {
      ID: 42, Type: 'NoteOn', Channel: 1, Note: 60, Velocity: 100,
      Value: 0, DeviceID: 'Fixture Keyboard', Timestamp: 123,
    });
  });
}

it('receives MIDI after StrictMode remount and releases only its own subscriptions', async () => {
  const unrelated = vi.fn();
  const cancelUnrelated = subscriptions.map((name) => EventsOn(name, unrelated));
  const { unmount } = render(<StrictMode><App /></StrictMode>);
  receiveNote();
  expect(await screen.findByTitle('Export messages')).toBeInTheDocument();
  expect(screen.getAllByText('Fixture Keyboard').length).toBeGreaterThan(0);
  for (const name of subscriptions) expect(bridge.listenerCount(name), name).toBe(2);

  act(() => bridge.emit('midi_messages_trimmed', [42]));
  expect(screen.getByTitle('No messages to export')).toBeInTheDocument();
  unmount();
  for (const name of subscriptions) {
    expect(bridge.listenerCount(name), name).toBe(1);
  }
  unrelated.mockClear();
  bridge.emit('midi_message', { ID: 43 });
  expect(unrelated).toHaveBeenCalledWith({ ID: 43 });
  cancelUnrelated.forEach((cancel) => cancel());
});

it('keeps queued grouped events through React updates and cancels the frame on unmount', async () => {
  localStorage.setItem('midiscout-view-mode', JSON.stringify('grouped'));
  let nextFrame = 0;
  const frames = new Map<number, FrameRequestCallback>();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  const flushFrame = () => act(() => {
    const queued = [...frames.values()];
    frames.clear();
    queued.forEach((callback) => callback(0));
  });
  const { unmount } = render(<StrictMode><App /></StrictMode>);
  await waitFor(() => expect(bridge.app.ListProfiles).toHaveBeenCalled());
  const start = (id: string, note: number) => act(() => bridge.emit('midi_event_start', {
    id, eventType: 'Note', state: 'active', deviceId: 'Fixture Keyboard',
    channel: 1, startTime: 123, endTime: null, duration: 0, note,
    startValue: 100, peakValue: 100, minValue: 100,
    dataPoints: [{ timestamp: 123, value: 100 }], messageIds: [42],
  }));
  start('note-60', 60);
  receiveNote(); // An unrelated render must not cancel the queued group.
  flushFrame();
  expect(screen.getByText('C4')).toBeInTheDocument();
  start('note-62', 62);
  flushFrame();
  expect(screen.getByText('D4')).toBeInTheDocument();
  start('note-64', 64);
  expect(frames.size).toBe(1);
  unmount();
  expect(frames.size).toBe(0);
  expect(bridge.listenerCount('midi_event_start')).toBe(0);
});

it('exposes a rejected native export to the App error path and can retry', async () => {
  const failure = new Error('Native save failed');
  bridge.app.ExportMessagesJSON.mockRejectedValueOnce(failure);
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  render(<App />);
  receiveNote();
  fireEvent.click(screen.getByTitle('Export messages'));
  fireEvent.mouseDown(screen.getByText('Export as JSON'));
  await waitFor(() => expect(error).toHaveBeenCalledWith('Export failed:', failure));
  // Current cancellation contract is an empty path, not an exception.
  fireEvent.click(screen.getByTitle('Export messages'));
  fireEvent.mouseDown(screen.getByText('Export as JSON'));
  await waitFor(() => expect(bridge.app.ExportMessagesJSON).toHaveBeenCalledTimes(2));
  expect(error).toHaveBeenCalledTimes(1);
  expect(screen.getByTitle('Export messages')).toBeInTheDocument();
});

// GUI metadata is additive: historical/public packets without it still work.
it.each([undefined, '80 3C 45'])('accepts GUI packet metadata %s without changing normalized MIDI', async (ExactHex) => {
  render(<App />);
  const message: MIDIMessage = {
    ID: 44, Type: MessageType.NoteOff, Channel: 1, Note: 60, Velocity: 0,
    Value: 0, DeviceID: 'Fixture Keyboard', Timestamp: 123, ExactHex,
  };
  act(() => bridge.emit('midi_message', message));
  expect(await screen.findByText('Note 60, Vel 0')).toBeInTheDocument();
  expect(screen.getByTitle('Export messages')).toBeInTheDocument();
  act(() => bridge.emit('midi_messages_trimmed', [44]));
  expect(screen.queryByText('Note 60, Vel 0')).not.toBeInTheDocument();
});

it('hydrates topology emitted before the frontend subscribed', async () => {
  bridge.emit('connected_devices', { 'Before Mount Keyboard': true });
  bridge.app.GetDevices.mockResolvedValue([{ Name: 'Before Mount Keyboard', Manufacturer: '', DeviceID: 0 }]);
  render(<App />);
  expect(await screen.findByText('Before Mount Keyboard')).toBeInTheDocument();
});

it('does not let a pending initial snapshot overwrite a live same-count replacement', async () => {
  let resolveSnapshot!: (devices: unknown[]) => void;
  bridge.app.GetDevices.mockImplementation(() => new Promise((resolve) => { resolveSnapshot = resolve; }));
  render(<App />);
  await waitFor(() => expect(bridge.app.GetDevices).toHaveBeenCalledOnce());
  act(() => bridge.emit('connected_devices', { 'Live Replacement': true }));
  await act(async () => resolveSnapshot([{ Name: 'Old Snapshot', Manufacturer: '', DeviceID: 0 }]));
  expect(screen.getByText('Live Replacement')).toBeInTheDocument();
  expect(screen.queryByText('Old Snapshot')).not.toBeInTheDocument();
});

it('ignores hydration from a cleaned-up StrictMode subscription', async () => {
  let resolveOld!: (devices: unknown[]) => void;
  bridge.app.GetDevices.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
  bridge.app.GetDevices.mockResolvedValueOnce([{ Name: 'Current Snapshot', Manufacturer: '', DeviceID: 0 }]);
  const { unmount } = render(<StrictMode><App /></StrictMode>);
  expect(await screen.findByText('Current Snapshot')).toBeInTheDocument();
  await act(async () => resolveOld([{ Name: 'Discarded Snapshot', Manufacturer: '', DeviceID: 0 }]));
  expect(screen.queryByText('Discarded Snapshot')).not.toBeInTheDocument();
  expect(bridge.listenerCount('connected_devices')).toBe(1);
  unmount();
  expect(bridge.listenerCount('connected_devices')).toBe(0);
});

it('keeps the topology subscription useful after failed hydration', async () => {
  const failure = new Error('snapshot unavailable');
  bridge.app.GetDevices.mockRejectedValueOnce(failure);
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  render(<App />);
  await waitFor(() => expect(error).toHaveBeenCalledWith('Failed to load connected devices:', failure));
  act(() => bridge.emit('connected_devices', { 'Recovered Keyboard': true }));
  expect(screen.getByText('Recovered Keyboard')).toBeInTheDocument();
  act(() => bridge.emit('connected_devices', {}));
  expect(screen.queryByText('Recovered Keyboard')).not.toBeInTheDocument();
});
