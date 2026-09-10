import { StrictMode } from 'react';
import userEvent from '@testing-library/user-event';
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
  'capture_state', 'recording_control_added',
];

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  localStorage.clear();
  localStorage.setItem('midiscout-view-mode', JSON.stringify('flat'));
  bridge = createWailsBridge();
  bridge.install();
});

afterEach(async () => {
  await act(async () => cleanup());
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
  await waitFor(() => expect(bridge.app.ReadProfileLibrary).toHaveBeenCalled());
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

it('exports a selected retained snapshot, reports native failure, and retries the same IDs', async () => {
  bridge.app.ExportMessagesScoped.mockRejectedValueOnce(new Error('Native save failed'));
  render(<App />);
  receiveNote();
  fireEvent.click(screen.getByRole('row', { name: /NoteOn.*Note 60/ }));
  fireEvent.click(screen.getByTitle('Export messages'));
  fireEvent.change(screen.getByLabelText('Export scope'), { target: { value: 'selected' } });
  expect(screen.getByText('1 retained message')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Export as JSON'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Native save failed');
  act(() => bridge.emit('midi_message', { ID: 43, Type: 'NoteOn', Channel: 1, Note: 62, Velocity: 80, Value: 0, DeviceID: 'Fixture Keyboard', Timestamp: 124 }));
  fireEvent.click(screen.getByRole('button', { name: 'Retry export' }));
  await waitFor(() => expect(bridge.app.ExportMessagesScoped).toHaveBeenCalledTimes(2));
  expect(bridge.app.ExportMessagesScoped.mock.calls).toEqual([['json', [42]], ['json', [42]]]);
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(screen.getByText('Export cancelled')).toBeInTheDocument();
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
  render(<App />);
  expect(await screen.findByRole('alert')).toHaveTextContent('snapshot unavailable');
  expect(screen.getByText('Input discovery unavailable. Waiting for a device update or Virtual Input.')).toBeInTheDocument();
  expect(screen.queryByText('No input devices connected. Connect a MIDI input or enable Virtual Input.')).not.toBeInTheDocument();
  act(() => bridge.emit('connected_devices', { 'Recovered Keyboard': true }));
  expect(screen.getByText('Recovered Keyboard')).toBeInTheDocument();
  await act(async () => bridge.emit('connected_devices', {}));
  expect(screen.queryByText('Recovered Keyboard')).not.toBeInTheDocument();
});

it('shows only acknowledged capture state and does not let hydration overwrite a live change', async () => {
  let resolveSnapshot!: (state: unknown) => void;
  bridge.app.GetCaptureState.mockImplementation(() => new Promise((resolve) => { resolveSnapshot = resolve; }));
  render(<App />);
  expect(screen.getByTitle('Loading capture state')).toBeDisabled();
  act(() => bridge.emit('capture_state', { initialized: true, available: true, error: '', recordingError: '', recordingSession: 0, capturing: false, recording: false, revision: 2 }));
  expect(screen.getByRole('button', { name: 'Resume capture' })).toBeEnabled();
  await act(async () => resolveSnapshot({ initialized: true, available: true, error: '', recordingError: '', recordingSession: 0, capturing: true, recording: false, revision: 1 }));
  expect(screen.getByText('Paused')).toBeInTheDocument();

  let resolveToggle!: (state: unknown) => void;
  bridge.app.SetCapture.mockImplementation(() => new Promise((resolve) => { resolveToggle = resolve; }));
  fireEvent.click(screen.getByRole('button', { name: 'Resume capture' }));
  expect(screen.getByText('Paused')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Resume capture' })).toBeDisabled();
  await act(async () => resolveToggle({ initialized: true, available: true, error: '', recordingError: '', recordingSession: 0, capturing: true, recording: false, revision: 3 }));
  expect(screen.getByText('Capturing')).toBeInTheDocument();
  act(() => bridge.emit('capture_state', { initialized: true, available: true, error: '', recordingError: '', recordingSession: 0, capturing: false, recording: false, revision: 2 }));
  expect(screen.getByText('Capturing')).toBeInTheDocument();
});

it('recovers a failed MIDI startup without claiming capture or recording is available', async () => {
  bridge.app.GetCaptureState.mockResolvedValue({ initialized: true, available: false, error: 'MIDI initialization failed', capturing: false, recording: false, revision: 2 });
  bridge.app.RetryCaptureStartup.mockResolvedValue({ initialized: true, available: true, error: '', recordingError: '', recordingSession: 0, capturing: true, recording: false, revision: 4 });
  render(<App />);
  expect(await screen.findByRole('alert')).toHaveTextContent('MIDI initialization failed');
  expect(screen.getByRole('button', { name: 'Resume capture' })).toBeDisabled();
  expect(screen.queryByText('Paused')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry capture state' }));
  expect(await screen.findByText('Capturing')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});


it('resumes explicitly, retains discovery before acknowledgement, and preserves a source-lost recording through save retry', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const paused = { initialized: true, available: true, error: '', recordingError: '', recordingSession: 0, capturing: false, recording: false, revision: 4 };
  bridge.app.GetCaptureState.mockResolvedValue(paused);
  bridge.app.GetDevices.mockResolvedValue([{ Name: 'Keyboard', DeviceID: 0 }]);
  let startAck!: () => void;
  bridge.app.BeginRecordingProfile.mockImplementation(() => new Promise((resolve) => { startAck = () => resolve({ ...paused, capturing: true, recording: true, recordingSession: 5, revision: 5 }); }));
  render(<App />);
  await screen.findByText('Keyboard');
  fireEvent.click(screen.getByTitle('Record a device profile'));
  fireEvent.click(await screen.findByRole('button', { name: 'Resume & Record' }));
  const control = { id: 'cc-1', name: 'CC #1 Modulation', controlType: 'CC', channel: 1, number: 1, minValue: 10, maxValue: 120, defaultValue: 10 };
  // First control arrives before both the start Promise and state event.
  act(() => bridge.emit('recording_control_added', [control], 5));
  bridge.app.GetRecordingSources.mockResolvedValue(['First new source', 'Keyboard']);
  act(() => bridge.emit('connected_devices', { 'First new source': true, Keyboard: true }));
  await screen.findByRole('option', { name: 'First new source' });
  expect(screen.getByRole('combobox')).toHaveValue('Keyboard');
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  expect(screen.getByText('Paused')).toBeInTheDocument();
  bridge.app.GetCaptureState.mockResolvedValue({ ...paused, capturing: true, recording: true, revision: 5, recordingSession: 5 });
  await act(async () => startAck());
  expect(screen.getByDisplayValue(control.name)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Pause capture' })).toBeDisabled();
  expect(screen.getByText(/Use Done Recording or Cancel/)).toBeInTheDocument();
  fireEvent.change(screen.getByDisplayValue(control.name), { target: { value: 'Mod wheel' } });

  const finalControl = { ...control, minValue: 5, maxValue: 127 };
  const failure = { ...paused, revision: 6, recordingSession: 5, recordingError: 'Recording ended: input source disconnected.', recordedControls: [finalControl] };
  act(() => bridge.emit('capture_state', failure));
  expect(screen.getByText('Paused')).toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent('input source disconnected');
  fireEvent.change(screen.getByPlaceholderText('e.g. My MIDI Controller'), { target: { value: 'My controller' } });
  bridge.app.SaveProfile.mockRejectedValueOnce('Disk full');
  fireEvent.click(screen.getByRole('button', { name: 'Save Profile' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Disk full');
  act(() => bridge.emit('capture_state', { ...failure, revision: 7 }));
  expect(screen.getByRole('alert')).toHaveTextContent('Disk full');
  act(() => bridge.emit('recording_control_added', [], 5));
  expect(screen.getByText('1 controls recorded')).toBeInTheDocument();
  expect(screen.getByPlaceholderText('e.g. My MIDI Controller')).toHaveValue('My controller');
  bridge.app.SaveProfile.mockResolvedValueOnce(undefined);
  fireEvent.click(screen.getByRole('button', { name: 'Save Profile' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(bridge.app.SaveProfile).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'My controller', deviceId: 'Keyboard', controls: [{ ...finalControl, name: 'Mod wheel' }] }));
  expect(bridge.app.BeginRecordingProfile).toHaveBeenCalledOnce();
  expect(bridge.app.SetCapture).not.toHaveBeenCalled();
  expect(screen.getByText('Paused')).toBeInTheDocument();
});

it('ends a paused recording once through native dialog cancellation and keeps restored state', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const paused = { initialized: true, available: true, error: '', recordingError: '', recordingSession: 0, capturing: false, recording: false, revision: 0 };
  bridge.app.GetCaptureState.mockResolvedValue(paused);
  bridge.app.GetDevices.mockResolvedValue([{ Name: 'Keyboard', DeviceID: 0 }]);
  bridge.app.BeginRecordingProfile.mockImplementation(async () => {
    const state = { ...paused, capturing: true, recording: true, recordingSession: 1, revision: 1 };
    bridge.app.GetCaptureState.mockResolvedValue(state);
    bridge.emit('capture_state', state);
    return state;
  });
  bridge.app.StopRecordingSession.mockImplementation(async () => {
    const state = { ...paused, revision: 2 };
    bridge.app.GetCaptureState.mockResolvedValue(state);
    bridge.emit('capture_state', state);
    return [];
  });
  render(<App />);
  await screen.findByText('Keyboard');
  fireEvent.click(screen.getByTitle('Record a device profile'));
  fireEvent.click(await screen.findByRole('button', { name: 'Resume & Record' }));
  await screen.findByRole('button', { name: 'Done Recording' });
  const dialog = screen.getByRole('dialog');
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  fireEvent(dialog, new Event('close')); // Some native dialog sequences can also deliver close.
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(bridge.app.StopRecordingSession).toHaveBeenCalledOnce();
  expect(screen.getByText('Paused')).toBeInTheDocument();
});

it('opens a fresh recording after a prior source-loss session was dismissed', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  bridge.app.GetCaptureState.mockResolvedValue({ initialized: true, available: true, error: '', recordingError: 'Recording ended: input source disconnected.', recordedControls: [], capturing: false, recording: false, revision: 6, recordingSession: 5 });
  bridge.app.GetDevices.mockResolvedValue([{ Name: 'Keyboard', DeviceID: 0 }]);
  render(<App />);
  await screen.findByText('Keyboard');
  fireEvent.click(screen.getByTitle('Record a device profile'));
  expect(await screen.findByRole('button', { name: 'Resume & Record' })).toBeEnabled();
  expect(screen.queryByPlaceholderText('e.g. My MIDI Controller')).not.toBeInTheDocument();
});


it('offers already-owned virtual and spy inputs by their canonical capture IDs', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  bridge.app.GetDevices.mockResolvedValue([{ Name: 'MIDIScout', DeviceID: 0 }, { Name: 'Output only', DeviceID: 1 }]);
  bridge.app.GetRecordingSources.mockResolvedValue(['MIDIScout (Virtual)', 'MIDIScout Spy: Target']);
  bridge.app.BeginRecordingProfile.mockRejectedValueOnce('Fixture stops before recording');
  bridge.app.IsVirtualDestinationEnabled.mockResolvedValue(true);
  bridge.app.GetSpyingOutputs.mockResolvedValue(['Target']);
  render(<App />);
  await waitFor(() => expect(bridge.app.GetSpyingOutputs).toHaveBeenCalled());
  fireEvent.click(screen.getByTitle('Record a device profile'));
  expect(await screen.findByRole('option', { name: 'MIDIScout (Virtual)' })).toHaveValue('MIDIScout (Virtual)');
  expect(screen.getByRole('option', { name: 'MIDIScout Spy: Target' })).toHaveValue('MIDIScout Spy: Target');
  expect(screen.queryByRole('option', { name: 'MIDIScout' })).not.toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Output only' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Start Recording' }));
  await screen.findByRole('alert');
  expect(bridge.app.BeginRecordingProfile).toHaveBeenCalledWith('MIDIScout (Virtual)');
});


it('does not terminate an acknowledged active session during StrictMode modal setup', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  bridge.app.GetCaptureState.mockResolvedValue({ initialized: true, available: true, error: '', recordingError: '', recordingSession: 1, capturing: true, recording: true, revision: 1 });
  render(<StrictMode><App /></StrictMode>);
  await screen.findByText('Capturing');
  fireEvent.click(screen.getByTitle('Record a device profile'));
  await screen.findByRole('button', { name: 'Done Recording' });
  expect(bridge.app.StopRecordingSession).not.toHaveBeenCalled();
});


it('distinguishes failed recording-input reads from a confirmed empty list and retries', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  bridge.app.GetRecordingSources.mockRejectedValueOnce('Input query unavailable');
  bridge.app.GetRecordingSources.mockResolvedValueOnce([]);
  render(<App />);
  await screen.findByText('Capturing');
  fireEvent.click(screen.getByTitle('Record a device profile'));
  expect(await screen.findByRole('alert')).toHaveTextContent('Input query unavailable');
  expect(screen.getByRole('button', { name: 'Start Recording' })).toBeDisabled();
  expect(screen.queryByText('No recording inputs available')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry inputs' }));
  expect(await screen.findByText('No recording inputs available')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Start Recording' })).toBeDisabled();
});

it('hydrates profiles and routing after acknowledged initialization rather than retaining early empty reads', async () => {
  localStorage.setItem('midiscout-app-mode', JSON.stringify('emulate'));
  const pending = { initialized: false, available: false, error: '', recordingError: '', recordingSession: 0, capturing: false, recording: false, revision: 0 };
  bridge.app.GetCaptureState.mockResolvedValue(pending);
  bridge.app.ReadProfileLibrary.mockResolvedValue({ profiles: [{ id: 'saved', name: 'Saved profile', controls: [] }], warnings: [] });
  bridge.app.IsVirtualDestinationEnabled.mockResolvedValue(true);
  bridge.app.IsVirtualOutputEnabled.mockResolvedValue(true);
  bridge.app.ReadOutputPorts.mockResolvedValue(['Ready output']);
  bridge.app.GetSpyingOutputs.mockResolvedValue(['Ready output']);
  render(<App />);
  await screen.findByText('Capture unknown');
  expect(bridge.app.ReadProfileLibrary).not.toHaveBeenCalled();
  expect(bridge.app.ReadOutputPorts).not.toHaveBeenCalled();
  // Profile service is ready independently of MIDI enumeration.
  act(() => bridge.emit('capture_state', { ...pending, initialized: true, revision: 1 }));
  expect(await screen.findByText('Saved profile')).toBeInTheDocument();
  expect(bridge.app.ReadOutputPorts).not.toHaveBeenCalled();
  act(() => bridge.emit('capture_state', { ...pending, initialized: true, available: true, capturing: true, revision: 2 }));
  expect(await screen.findByText('Capturing')).toBeInTheDocument();
  await waitFor(() => expect(bridge.app.GetSpyingOutputs).toHaveBeenCalled());
  expect(bridge.app.IsVirtualDestinationEnabled).toHaveBeenCalled();
  expect(bridge.app.IsVirtualOutputEnabled).toHaveBeenCalled();
  expect(bridge.app.ReadOutputPorts).toHaveBeenCalled();
});

it('does not overwrite a live routing acknowledgement with an older startup snapshot', async () => {
  let resolveSnapshot!: (enabled: boolean) => void;
  bridge.app.IsVirtualDestinationEnabled.mockImplementationOnce(() => new Promise((resolve) => { resolveSnapshot = resolve; }));
  render(<App />);
  await waitFor(() => expect(bridge.app.IsVirtualDestinationEnabled).toHaveBeenCalledOnce());
  act(() => bridge.emit('virtual_enabled', true));
  await act(async () => resolveSnapshot(false));
  expect(screen.getByLabelText('Act as destination for other programs')).toBeChecked();
});

it.each(['flat', 'grouped'])('keeps the actual recording source after source loss and refreshed options in %s view', async (view) => {
  localStorage.setItem('midiscout-view-mode', JSON.stringify(view));
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const initial = { initialized: true, available: true, error: '', recordingError: '', recordingSession: 0, capturing: false, recording: false, revision: 0 };
  bridge.app.GetCaptureState.mockResolvedValue(initial);
  bridge.app.GetDevices.mockResolvedValue([{ Name: 'Keyboard', DeviceID: 0 }]);
  bridge.app.GetRecordingSources.mockResolvedValue(['Keyboard', 'Replacement']);
  bridge.app.BeginRecordingProfile.mockResolvedValue({ ...initial, capturing: true, recording: true, recordingSession: 1, revision: 1 });
  bridge.app.SaveProfile.mockResolvedValue(undefined);
  render(<App />);
  await screen.findByText('Paused');
  fireEvent.click(screen.getByTitle('Record a device profile'));
  fireEvent.click(await screen.findByRole('button', { name: 'Resume & Record' }));
  await screen.findByRole('button', { name: 'Done Recording' });
  expect(bridge.app.BeginRecordingProfile).toHaveBeenCalledWith('Keyboard');
  const control = { id: 'cc-1', name: 'Modulation', controlType: 'CC', channel: 1, number: 1, minValue: 10, maxValue: 120, defaultValue: 10 };
  bridge.app.GetRecordingSources.mockResolvedValue(['Replacement']);
  await act(async () => {
    bridge.emit('connected_devices', { Replacement: true });
    bridge.emit('capture_state', { ...initial, recordingSession: 1, revision: 2, recordingError: 'Input source disconnected', recordedControls: [control] });
  });
  await waitFor(() => expect(bridge.app.GetRecordingSources.mock.calls.length).toBeGreaterThanOrEqual(2));
  fireEvent.change(await screen.findByPlaceholderText('e.g. My MIDI Controller'), { target: { value: 'Original keyboard' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Profile' }));
  await waitFor(() => expect(bridge.app.SaveProfile).toHaveBeenCalledOnce());
  expect(bridge.app.SaveProfile).toHaveBeenCalledWith(expect.objectContaining({ deviceId: 'Keyboard', controls: [control] }));
});

it('hydrates devices after an early guarded empty read during startup', async () => {
  const initial = { initialized: true, available: true, error: '', recordingError: '', recordingSession: 0, capturing: false, recording: false, revision: 0 };
  let ready = false;
  const pending = { ...initial, available: false, revision: 1 };
  bridge.app.GetCaptureState.mockResolvedValue(pending);
  bridge.app.GetDevices.mockImplementation(async () => ready ? [{ Name: 'Startup Keyboard', DeviceID: 0 }] : []);
  // Scout has already emitted topology, but RetryCaptureStartup has not yet
  // published Available. GetDevices currently returns [] while captureStarting.
  bridge.emit('connected_devices', { 'Startup Keyboard': true });
  render(<App />);
  await screen.findByText('Capture unknown');
  await waitFor(() => expect(bridge.app.GetDevices).toHaveBeenCalledOnce());
  ready = true;
  act(() => bridge.emit('capture_state', { ...initial, capturing: true, revision: 2 }));
  await screen.findByText('Capturing');
  expect(await screen.findByText('Startup Keyboard')).toBeInTheDocument();
});


it('adopts an active recording by its acknowledged source instead of the first available option', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  const active = { initialized: true, available: true, error: '', recordingError: '', recordingSession: 9, recordingDeviceId: 'Actual Keyboard', capturing: true, recording: true, revision: 9 };
  bridge.app.GetCaptureState.mockResolvedValue(active);
  bridge.app.GetRecordingSources.mockResolvedValue(['Arbitrary first option', 'Actual Keyboard']);
  const control = { id: 'cc-1', name: 'Modulation', controlType: 'CC', channel: 1, number: 1, minValue: 10, maxValue: 120, defaultValue: 10 };
  bridge.app.StopRecordingSession.mockImplementation(async () => {
    bridge.app.GetCaptureState.mockResolvedValue({ ...active, recording: false, revision: 10 });
    return [control];
  });
  bridge.app.SaveProfile.mockResolvedValue(undefined);
  render(<App />);
  await screen.findByText('Capturing');
  fireEvent.click(screen.getByTitle('Record a device profile'));
  expect(await screen.findByText('Actual Keyboard', { selector: 'span.font-medium' })).toBeInTheDocument();
  act(() => bridge.emit('recording_control_added', [control], 9));
  fireEvent.click(screen.getByRole('button', { name: 'Done Recording' }));
  fireEvent.change(await screen.findByPlaceholderText('e.g. My MIDI Controller'), { target: { value: 'Adopted session' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save Profile' }));
  await waitFor(() => expect(bridge.app.SaveProfile).toHaveBeenCalledWith(expect.objectContaining({ deviceId: 'Actual Keyboard' })));
  expect(bridge.app.StopRecordingSession).toHaveBeenCalledWith(9);
});

it('lets live topology supersede a readiness retry even when the first empty read resolves late', async () => {
  const initial = { initialized: true, available: false, error: '', recordingError: '', recordingSession: 0, capturing: false, recording: false, revision: 1 };
  bridge.app.GetCaptureState.mockResolvedValue(initial);
  let first!: (devices: unknown[]) => void;
  let second!: (devices: unknown[]) => void;
  bridge.app.GetDevices.mockImplementationOnce(() => new Promise((resolve) => { first = resolve; }));
  bridge.app.GetDevices.mockImplementationOnce(() => new Promise((resolve) => { second = resolve; }));
  render(<App />);
  await screen.findByText('Capture unknown');
  act(() => bridge.emit('capture_state', { ...initial, available: true, capturing: true, revision: 2 }));
  await act(async () => first([]));
  await waitFor(() => expect(bridge.app.GetDevices).toHaveBeenCalledTimes(2));
  act(() => bridge.emit('connected_devices', { 'Live Keyboard': true }));
  await act(async () => second([{ Name: 'Stale startup keyboard', DeviceID: 0 }]));
  expect(screen.getByText('Live Keyboard')).toBeInTheDocument();
  expect(screen.queryByText('Stale startup keyboard')).not.toBeInTheDocument();
});

it.each(['input', 'textarea', 'select', 'contenteditable', 'composition', 'prevented', 'modal'])('leaves native %s keyboard events alone with a selected message', async (scope) => {
  const { container } = render(<App />);
  receiveNote();
  await screen.findByText('Capturing');
  fireEvent.click(screen.getByText('Note 60, Vel 100'));
  const host = document.createElement(scope === 'modal' ? 'dialog' : 'div');
  if (scope === 'modal') host.setAttribute('open', '');
  if (scope === 'contenteditable') host.setAttribute('contenteditable', 'true');
  const target = document.createElement(['input', 'textarea', 'select'].includes(scope) ? scope : 'span');
  host.append(target);
  container.append(host);
  for (const init of [{ key: 'a', metaKey: true }, { key: 'a', ctrlKey: true }, { key: 'Backspace' }, { key: 'Delete' }, { key: 'Escape' }, { key: 'Enter' }]) {
    const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true, isComposing: scope === 'composition' });
    if (scope === 'prevented') event.preventDefault();
    fireEvent(target, event);
    expect(event.defaultPrevented).toBe(scope === 'prevented');
  }
  expect(bridge.runtime.EventsEmit).not.toHaveBeenCalledWith('delete_messages', expect.anything());
  expect(screen.getByTitle('Delete 1 selected')).toBeInTheDocument();
  host.remove();
});

it.each(['Grouped view - Shows related MIDI events together', 'Emulate - Send MIDI using device profiles'])('does not act on hidden raw selection in %s', async (title) => {
  render(<App />);
  receiveNote();
  await screen.findByText('Capturing');
  fireEvent.click(screen.getByText('Note 60, Vel 100'));
  fireEvent.click(screen.getByTitle(title));
  fireEvent.keyDown(window, { key: 'Delete' });
  fireEvent.keyDown(window, { key: 'a', metaKey: true });
  expect(bridge.runtime.EventsEmit).not.toHaveBeenCalledWith('delete_messages', expect.anything());
  expect(screen.queryByTitle('Delete 1 selected')).not.toBeInTheDocument();
});

it('confirms selected retained Messages, cancels without mutation and restores invoking focus', async () => {
  render(<App />);
  receiveNote();
  await screen.findByText('Capturing');
  fireEvent.click(screen.getByText('Note 60, Vel 100'));
  const trigger = screen.getByTitle('Delete 1 selected');
  trigger.focus();
  fireEvent.click(trigger);
  expect(screen.getByRole('dialog', { name: 'Delete selected messages?' })).toHaveTextContent('1 selected retained message in Monitor / Messages');
  expect(bridge.runtime.EventsEmit).not.toHaveBeenCalledWith('delete_messages', expect.anything());
  expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('button', { name: 'Cancel' }), { key: 'Backspace' });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(trigger).toHaveFocus();
  expect(bridge.runtime.EventsEmit).not.toHaveBeenCalledWith('delete_messages', expect.anything());
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('button', { name: 'Delete messages' }));
  expect(bridge.runtime.EventsEmit).toHaveBeenCalledWith('delete_messages', [42]);
  expect(screen.queryByText('Note 60, Vel 100')).not.toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('main')).toHaveFocus();
});

it('confirms clearing all capture history separately from saved profiles and disables it in Emulate', async () => {
  render(<App />);
  receiveNote();
  await screen.findByText('Capturing');
  const trigger = screen.getByTitle('Clear all messages');
  trigger.focus();
  fireEvent.click(trigger);
  expect(screen.getByRole('dialog', { name: 'Clear capture history?' })).toHaveTextContent('1 retained message');
  expect(screen.getByRole('dialog')).toHaveTextContent('Saved profiles are not affected');
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  expect(trigger).toHaveFocus();
  expect(bridge.runtime.EventsEmit).not.toHaveBeenCalledWith('clear_messages');
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('button', { name: 'Clear capture history' }));
  expect(bridge.runtime.EventsEmit).toHaveBeenCalledWith('clear_messages');
  fireEvent.click(screen.getByTitle('Emulate - Send MIDI using device profiles'));
  expect(screen.getByTitle('Clear all messages')).toBeDisabled();
});

it('prunes only unavailable IDs and never deletes a message arriving after confirmation opened', async () => {
  render(<App />);
  receiveNote();
  await screen.findByText('Capturing');
  fireEvent.click(screen.getByText('Note 60, Vel 100'));
  act(() => bridge.emit('midi_messages_trimmed', [99]));
  expect(screen.getByTitle('Delete 1 selected')).toBeInTheDocument();
  fireEvent.click(screen.getByTitle('Delete 1 selected'));
  act(() => {
    bridge.emit('midi_messages_trimmed', [42]);
    bridge.emit('midi_message', { ID: 43, Type: 'NoteOn', Channel: 1, Note: 62, Velocity: 80, DeviceID: 'Fixture Keyboard' });
  });
  expect(screen.getByRole('dialog')).toHaveTextContent('0 selected retained messages');
  expect(screen.getByRole('button', { name: 'Delete messages' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  fireEvent.keyDown(window, { key: 'Delete' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(bridge.runtime.EventsEmit).not.toHaveBeenCalledWith('delete_messages', expect.anything());
  expect(screen.getByText('Note 62, Vel 80')).toBeInTheDocument();
});

it('routes real row range selection and inspection through App without selecting incoming traffic', async () => {
  render(<App />);
  receiveNote();
  await screen.findByText('Capturing');
  act(() => bridge.emit('midi_message', { ID: 43, Type: 'NoteOn', Channel: 1, Note: 62, Velocity: 80, DeviceID: 'Fixture Keyboard' }));
  const newer = screen.getByText('Note 62, Vel 80').closest('tr')!;
  const older = screen.getByText('Note 60, Vel 100').closest('tr')!;
  fireEvent.click(newer);
  fireEvent.keyDown(newer, { key: 'ArrowDown', shiftKey: true });
  expect(older).toHaveFocus();
  expect(screen.getByTitle('Delete 2 selected')).toBeInTheDocument();
  fireEvent.keyDown(older, { key: 'Enter' });
  expect(screen.getByText('C4 (60)')).toBeInTheDocument();
  act(() => bridge.emit('midi_message', { ID: 44, Type: 'NoteOn', Channel: 1, Note: 64, Velocity: 90, DeviceID: 'Fixture Keyboard' }));
  expect(older).toHaveFocus();
  fireEvent.keyDown(older, { key: 'Backspace' });
  expect(screen.getByRole('dialog')).toHaveTextContent('2 selected retained messages');
  fireEvent.click(screen.getByRole('button', { name: 'Delete messages' }));
  expect(bridge.runtime.EventsEmit).toHaveBeenCalledWith('delete_messages', [43, 42]);
  expect(screen.getByText('Note 64, Vel 90')).toBeInTheDocument();
});

it('does not offer or intercept deletion for a selection hidden by the active filter', async () => {
  render(<App />);
  receiveNote();
  await screen.findByText('Capturing');
  fireEvent.click(screen.getByText('Note 60, Vel 100'));
  fireEvent.click(screen.getByTitle('SysEx'));
  expect(screen.queryByTitle('Delete 1 selected')).not.toBeInTheDocument();
  const event = new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true });
  fireEvent(window, event);
  expect(event.defaultPrevented).toBe(false);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(bridge.runtime.EventsEmit).not.toHaveBeenCalledWith('delete_messages', expect.anything());
  fireEvent.click(screen.getByTitle('All'));
  expect(screen.getByTitle('Delete 1 selected')).toBeInTheDocument();
});

it('edits the actual recorded control name with native select-all and Backspace rather than deleting the stream (AE5)', async () => {
  const user = userEvent.setup();
  bridge.app.BeginRecordingProfile.mockResolvedValue({ initialized: true, available: true, error: '', recordingError: '', recordingSession: 1, recordingDeviceId: 'Keyboard', capturing: true, recording: true, revision: 1 });
  render(<App />);
  receiveNote();
  await screen.findByText('Capturing');
  fireEvent.click(screen.getByText('Note 60, Vel 100'));
  fireEvent.click(screen.getByTitle('Record a device profile'));
  fireEvent.click(await screen.findByRole('button', { name: 'Start Recording' }));
  await screen.findByRole('button', { name: 'Done Recording' });
  act(() => bridge.emit('recording_control_added', [{ id: 'cc-1', name: 'Mod wheel', controlType: 'CC', channel: 1, number: 1, minValue: 0, maxValue: 127, defaultValue: 0 }], 1));
  const input = await screen.findByDisplayValue('Mod wheel');
  await user.click(input);
  await user.keyboard('{Control>}a{/Control}{Backspace}');
  expect(input).toHaveValue('');
  expect(screen.getByTitle('Delete 1 selected')).toBeInTheDocument();
  expect(bridge.runtime.EventsEmit).not.toHaveBeenCalledWith('delete_messages', expect.anything());
});

it.each([
  ['SysEx', 'SysEx'], ['Program Change', 'ProgramChange'], ['Clock', 'TimingClock'],
  ['Start', 'Start'], ['Stop', 'Stop'], ['Continue', 'Continue'],
])('selects Messages for %s and preserves the controlled filter across modes (AE6)', async (label, type) => {
  localStorage.setItem('midiscout-view-mode', JSON.stringify('grouped'));
  render(<App />);
  receiveNote();
  await screen.findByText('Capturing');
  act(() => bridge.emit('midi_message', { ID: 43, Type: type, Channel: 0, Note: 7, Data: [1, 2], DeviceID: 'Fixture Keyboard' }));
  fireEvent.click(screen.getByTitle(label));
  expect(screen.getByRole('grid', { name: 'Messages' })).toHaveTextContent(type);
  expect(screen.queryByText('Note 60, Vel 100')).not.toBeInTheDocument();
  expect(screen.getByTitle(label)).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByTitle('Grouped view - Shows related MIDI events together'));
  expect(screen.getByRole('grid', { name: 'Messages' })).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('midiscout-view-mode')!)).toBe('flat');
  expect(screen.getByText('This filter requires Messages. Choose All or a groupable type to use Events.')).toBeInTheDocument();
  fireEvent.click(screen.getByTitle('Emulate - Send MIDI using device profiles'));
  expect(screen.queryByTitle(label)).not.toBeInTheDocument();
  fireEvent.click(screen.getByTitle('Monitor - View incoming MIDI messages'));
  expect(screen.getByTitle(label)).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('grid', { name: 'Messages' })).toHaveTextContent(type);
});

function groupFixture(id = 'note-60') {
  return { id, eventType: 'Note', state: 'active', deviceId: 'Fixture Keyboard', channel: 1,
    startTime: 123, endTime: null, duration: 0, note: 60, startValue: 100, peakValue: 100, minValue: 100,
    dataPoints: [{ timestamp: 123, value: 100 }], messageIds: [42] };
}

function frameHarness() {
  let next = 0;
  const frames = new Map<number, FrameRequestCallback>();
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { frames.set(++next, callback); return next; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  return () => act(() => {
    const pending = [...frames.values()]; frames.clear(); pending.forEach((callback) => callback(0));
  });
}

it('keeps an inspected identity live through update, completion and clear (AE7)', async () => {
  localStorage.setItem('midiscout-view-mode', JSON.stringify('grouped'));
  const flush = frameHarness();
  render(<App />);
  await screen.findByText('Capturing');
  act(() => bridge.emit('midi_event_start', groupFixture())); flush();
  fireEvent.doubleClick(screen.getByText('C4'));
  act(() => bridge.emit('midi_event_update', { eventId: 'note-60', newDataPoint: { timestamp: 150, value: 73 }, peakValue: 100, minValue: 73, duration: 27, messageId: 43 })); flush();
  expect(screen.getByText('Data Points (2)')).toBeInTheDocument();
  act(() => bridge.emit('midi_event_end', { eventId: 'note-60', endTime: 200, endValue: 0, duration: 77 })); flush();
  expect(screen.getByText('Completed')).toBeInTheDocument();
  expect(screen.queryByText('Active')).not.toBeInTheDocument();
  fireEvent.click(screen.getByTitle('Clear all messages'));
  fireEvent.click(screen.getByRole('button', { name: 'Clear capture history' }));
  expect(screen.getByText('This entry is no longer retained.')).toBeInTheDocument();
  expect(screen.queryByText('Completed')).not.toBeInTheDocument();
});

it.each(['trim', 'delete', 'clear'])('shows unavailable instead of a message snapshot after %s', async (removal) => {
  render(<App />); receiveNote(); await screen.findByText('Capturing');
  fireEvent.doubleClick(screen.getByText('Note 60, Vel 100'));
  expect(screen.getByText('C4 (60)')).toBeInTheDocument();
  if (removal === 'trim') act(() => bridge.emit('midi_messages_trimmed', [42]));
  if (removal === 'delete') {
    fireEvent.click(screen.getByText('Note 60, Vel 100'));
    fireEvent.click(screen.getByTitle('Delete 1 selected'));
    fireEvent.click(screen.getByRole('button', { name: 'Delete messages' }));
  }
  if (removal === 'clear') {
    fireEvent.click(screen.getByTitle('Clear all messages'));
    fireEvent.click(screen.getByRole('button', { name: 'Clear capture history' }));
  }
  expect(screen.getByText('This entry is no longer retained.')).toBeInTheDocument();
  expect(screen.queryByText('C4 (60)')).not.toBeInTheDocument();
  fireEvent.click(screen.getByTitle('Close panel'));
  expect(screen.queryByText('This entry is no longer retained.')).not.toBeInTheDocument();
});

it('shows unavailable when the inspected completed group is trimmed, even behind another filter', async () => {
  localStorage.setItem('midiscout-view-mode', JSON.stringify('grouped'));
  const flush = frameHarness();
  render(<App />); await screen.findByText('Capturing');
  act(() => bridge.emit('midi_event_start', { ...groupFixture(), state: 'completed', endTime: 150 })); flush();
  fireEvent.doubleClick(screen.getByText('C4'));
  fireEvent.click(screen.getByTitle('Control Change'));
  act(() => {
    for (let i = 0; i < 5000; i++) bridge.emit('midi_event_start', { ...groupFixture(`new-${i}`), state: 'completed', startTime: 200 + i, endTime: 300 + i });
  }); flush();
  expect(screen.getByText('This entry is no longer retained.')).toBeInTheDocument();
  expect(screen.queryByText('Note: C4')).not.toBeInTheDocument();
});

it.each([
  ['NoteOff', '80 3C 45'], ['NoteOff', '90 3C 00'], ['ChannelPressure', 'D0 37'],
  ['PitchBend', 'E0 01 41'], ['SysEx', 'F0 7D 01 F7'], ['TimingClock', 'F8'],
  ['SongPosition', 'F2 01 02'], ['QuarterFrame', 'F1 21'],
])('copies preserved exact %s bytes, not normalized fields', async (type, ExactHex) => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  render(<App />); await screen.findByText('Capturing');
  act(() => bridge.emit('midi_message', { ID: 44, Type: type, Channel: 1, Note: 60, Velocity: 0, Value: 0, DeviceID: 'Fixture Keyboard', ExactHex }));
  fireEvent.doubleClick(screen.getByRole('grid').querySelector('tbody tr')!);
  fireEvent.click(screen.getByRole('button', { name: 'Raw' }));
  expect(screen.getAllByText(ExactHex).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole('button', { name: 'Copy raw bytes' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(ExactHex));
  expect(await screen.findByText('Copied raw bytes')).toHaveAttribute('role', 'status');
});

it('discloses unavailable original bytes rather than reconstructing them', async () => {
  render(<App />); receiveNote(); await screen.findByText('Capturing');
  fireEvent.doubleClick(screen.getByText('Note 60, Vel 100'));
  fireEvent.click(screen.getByRole('button', { name: 'Raw' }));
  expect(screen.getByText('Original packet unavailable. Exact bytes cannot be displayed or copied.')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Copy raw bytes' })).not.toBeInTheDocument();
  expect(screen.queryByText('90 3C 64')).not.toBeInTheDocument();
});

it('copies a decoded note and value, reports clipboard rejection and supports retry', async () => {
  const writeText = vi.fn().mockRejectedValueOnce(new Error('Clipboard denied')).mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  render(<App />); receiveNote(); await screen.findByText('Capturing');
  fireEvent.doubleClick(screen.getByText('Note 60, Vel 100'));
  fireEvent.click(screen.getByRole('button', { name: 'Copy note' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not copy note. Try again.');
  expect(screen.queryByText('Copied note')).not.toBeInTheDocument();
  expect(writeText).toHaveBeenCalledWith('C4 (60)');
  fireEvent.click(screen.getByRole('button', { name: 'Copy note' }));
  expect(await screen.findByText('Copied note')).toHaveAttribute('role', 'status');
  fireEvent.click(screen.getByRole('button', { name: 'Copy value' }));
  expect(await screen.findByText('Copied value')).toBeInTheDocument();
  expect(writeText).toHaveBeenLastCalledWith('100');
});

it('copies the currently inspected event value through updates and completion', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  localStorage.setItem('midiscout-view-mode', JSON.stringify('grouped'));
  const flush = frameHarness();
  render(<App />); await screen.findByText('Capturing');
  act(() => bridge.emit('midi_event_start', groupFixture())); flush();
  fireEvent.doubleClick(screen.getByText('C4'));
  fireEvent.click(screen.getByRole('button', { name: 'Copy value' }));
  await screen.findByText('Copied value');
  expect(writeText).toHaveBeenLastCalledWith('100');
  act(() => bridge.emit('midi_event_update', { eventId: 'note-60', newDataPoint: { timestamp: 150, value: 73 }, peakValue: 100, minValue: 73, duration: 27, messageId: 43 })); flush();
  expect(screen.queryByText('Copied value')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Copy value' }));
  await screen.findByText('Copied value');
  expect(writeText).toHaveBeenLastCalledWith('73');
  act(() => bridge.emit('midi_event_end', { eventId: 'note-60', endTime: 200, endValue: 0, duration: 77 })); flush();
  fireEvent.click(screen.getByRole('button', { name: 'Copy value' }));
  await screen.findByText('Copied value');
  expect(writeText).toHaveBeenLastCalledWith('0');
  fireEvent.click(screen.getByRole('button', { name: 'Copy note' }));
  await screen.findByText('Copied note');
  expect(writeText).toHaveBeenLastCalledWith('C4');
});

it.each(['flat', 'grouped'])('distinguishes no input and paused empty capture in %s', async (view) => {
  localStorage.setItem('midiscout-view-mode', JSON.stringify(view));
  render(<App />); await screen.findByText('Capturing');
  expect(screen.getByText('No input devices connected. Connect a MIDI input or enable Virtual Input.')).toBeInTheDocument();
  await act(async () => bridge.emit('connected_devices', { Keyboard: true }));
  expect(screen.getByText('Waiting for MIDI input.')).toBeInTheDocument();
  act(() => bridge.emit('capture_state', { initialized: true, available: true, capturing: false, recording: false, revision: 2 }));
  expect(screen.getByText('Capture is paused. Resume capture to receive MIDI.')).toBeInTheDocument();
});

it('distinguishes unmatched raw filters from unsupported grouped representation', async () => {
  localStorage.setItem('midiscout-view-mode', JSON.stringify('grouped'));
  render(<App />); await screen.findByText('Capturing');
  act(() => bridge.emit('midi_message', { ID: 1, Type: 'SysEx', Channel: 0, Data: [0x7d, 1], DeviceID: 'Fixture Keyboard' }));
  expect(screen.getByText('Retained messages have no grouped representation. Choose Messages to inspect them.')).toBeInTheDocument();
  fireEvent.click(screen.getByTitle('Control Change'));
  expect(screen.getByText('No events match the current filters.')).toBeInTheDocument();
  fireEvent.click(screen.getByTitle('Flat view - Shows individual MIDI messages'));
  expect(screen.getByText('No messages match the current filters.')).toBeInTheDocument();
});

it.each(['rejected', 'unavailable'])('reports a %s raw clipboard without claiming success', async (failure) => {
  const writeText = vi.fn().mockRejectedValue(new Error('Denied'));
  vi.stubGlobal('navigator', failure === 'rejected' ? { clipboard: { writeText } } : {});
  render(<App />); await screen.findByText('Capturing');
  act(() => bridge.emit('midi_message', { ID: 44, Type: 'TimingClock', Channel: 0, DeviceID: 'Keyboard', ExactHex: 'F8' }));
  fireEvent.doubleClick(screen.getByRole('grid').querySelector('tbody tr')!);
  fireEvent.click(screen.getByRole('button', { name: 'Raw' }));
  fireEvent.click(screen.getByRole('button', { name: 'Copy raw bytes' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not copy raw bytes. Try again.');
  expect(screen.queryByText('Copied raw bytes')).not.toBeInTheDocument();
});

it.each(['success', 'failure'])('does not attribute a pending copy %s to a newer live value', async (outcome) => {
  let finish!: () => void;
  const writeText = vi.fn(() => new Promise<void>((resolve, reject) => { finish = outcome === 'success' ? resolve : () => reject(new Error('Denied')); }));
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  localStorage.setItem('midiscout-view-mode', JSON.stringify('grouped'));
  const flush = frameHarness();
  render(<App />); await screen.findByText('Capturing');
  act(() => bridge.emit('midi_event_start', groupFixture())); flush();
  fireEvent.doubleClick(screen.getByText('C4'));
  fireEvent.click(screen.getByRole('button', { name: 'Copy value' }));
  expect(screen.getByRole('button', { name: 'Copy value' })).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Copy value' }));
  expect(writeText).toHaveBeenCalledOnce();
  act(() => bridge.emit('midi_event_update', { eventId: 'note-60', newDataPoint: { timestamp: 150, value: 73 }, peakValue: 100, minValue: 73, duration: 27, messageId: 43 })); flush();
  await act(async () => finish());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.queryByText('Copied value')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Copy value' })).toHaveAttribute('aria-disabled', 'false');
});

it.each([
  ['Note On', 'Note'], ['Note Off', 'Note'], ['Aftertouch', 'Note'],
  ['Control Change', 'ControlChange'], ['Pitch Bend', 'PitchBend'], ['Channel Pressure', 'ChannelPressure'],
])('keeps groupable %s filtering and highlight in Events across modes', async (label, eventType) => {
  localStorage.setItem('midiscout-view-mode', JSON.stringify('grouped'));
  const flush = frameHarness();
  render(<App />); await screen.findByText('Capturing');
  act(() => {
    for (const type of ['Note', 'ControlChange', 'PitchBend', 'ChannelPressure']) {
      bridge.emit('midi_event_start', { ...groupFixture(type), eventType: type });
    }
  }); flush();
  fireEvent.click(screen.getByTitle(label));
  const rows = screen.getByRole('grid', { name: 'Events' }).querySelectorAll('tbody > tr');
  expect(rows).toHaveLength(1);
  expect(rows[0]).toHaveTextContent(eventType);
  fireEvent.click(screen.getByTitle('Emulate - Send MIDI using device profiles'));
  fireEvent.click(screen.getByTitle('Monitor - View incoming MIDI messages'));
  expect(screen.getByTitle(label)).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('grid', { name: 'Events' }).querySelectorAll('tbody > tr')).toHaveLength(1);
});

it('retains keyboard copy focus through live inspector updates and completion', async () => {
  const user = userEvent.setup();
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  localStorage.setItem('midiscout-view-mode', JSON.stringify('grouped'));
  const flush = frameHarness();
  render(<App />); await screen.findByText('Capturing');
  act(() => bridge.emit('midi_event_start', groupFixture())); flush();
  fireEvent.doubleClick(screen.getByText('C4'));
  screen.getByRole('button', { name: 'Copy value' }).focus();
  act(() => bridge.emit('midi_event_update', { eventId: 'note-60', newDataPoint: { timestamp: 150, value: 73 }, peakValue: 100, minValue: 73, duration: 27, messageId: 43 })); flush();
  expect(screen.getByRole('button', { name: 'Copy value' })).toHaveFocus();
  await user.keyboard('{Enter}');
  await screen.findByText('Copied value');
  expect(writeText).toHaveBeenLastCalledWith('73');
  act(() => bridge.emit('midi_event_end', { eventId: 'note-60', endTime: 200, endValue: 0, duration: 77 })); flush();
  expect(screen.getByRole('button', { name: 'Copy value' })).toHaveFocus();
  await user.keyboard(' ');
  await screen.findByText('Copied value');
  expect(writeText).toHaveBeenLastCalledWith('0');
});

it.each(['filtered', 'selected'])('exports %s Events as retained raw group members, with incomplete history (AE9)', async (scope) => {
  localStorage.setItem('midiscout-view-mode', JSON.stringify('grouped'));
  const flush = frameHarness();
  render(<App />);
  act(() => {
    ['NoteOn', 'Aftertouch', 'NoteOff'].forEach((Type, index) => bridge.emit('midi_message', {
      ID: index + 1, Type, Channel: 1, Note: 60, Velocity: 100, Value: 0, DeviceID: 'Fixture Keyboard', Timestamp: 123 + index,
    }));
    bridge.emit('midi_event_start', { ...groupFixture(), messageIds: [1, 2, 3, 2], state: 'completed', endTime: 125 });
  });
  flush();
  fireEvent.click(screen.getByTitle('Note On'));
  fireEvent.click(screen.getByRole('row', { name: /Note.*C4/ }));
  fireEvent.click(screen.getByTitle('Export messages'));
  fireEvent.change(screen.getByLabelText('Export scope'), { target: { value: scope } });
  expect(screen.getByText('1 group / 3 retained messages')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Export as JSON'));
  await waitFor(() => expect(bridge.app.ExportMessagesScoped).toHaveBeenLastCalledWith('json', [1, 2, 3]));
  await screen.findByText('Export cancelled');
  act(() => bridge.emit('midi_messages_trimmed', [1]));
  fireEvent.click(screen.getByTitle('Export messages'));
  expect(screen.getByText('1 group / 2 retained messages')).toBeInTheDocument();
  expect(screen.getByText(/Incomplete history:/)).toBeInTheDocument();
  fireEvent.click(screen.getByText('Export as CSV'));
  await waitFor(() => expect(bridge.app.ExportMessagesScoped).toHaveBeenLastCalledWith('csv', [2, 3]));
});

it('exports filtered Messages as raw rows only and requires fresh scope after disappearance', async () => {
  bridge.app.ExportMessagesScoped.mockRejectedValueOnce(new Error('export scope changed: 1 requested messages are no longer retained; choose a fresh export scope'));
  render(<App />);
  act(() => ['NoteOn', 'Aftertouch', 'NoteOff'].forEach((Type, index) => bridge.emit('midi_message', {
    ID: index + 1, Type, Channel: 1, Note: 60, Velocity: 100, Value: 0, DeviceID: 'Fixture Keyboard', Timestamp: 123 + index,
  })));
  fireEvent.click(screen.getByTitle('Note On'));
  fireEvent.click(screen.getByTitle('Export messages'));
  fireEvent.change(screen.getByLabelText('Export scope'), { target: { value: 'filtered' } });
  expect(screen.getByText('1 retained message')).toBeInTheDocument();
  fireEvent.click(screen.getByText('Export as JSON'));
  expect(await screen.findByRole('alert')).toHaveTextContent('choose a fresh export scope');
  expect(bridge.app.ExportMessagesScoped).toHaveBeenCalledExactlyOnceWith('json', [1]);
  expect(screen.queryByRole('button', { name: 'Retry export' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByTitle('Export messages'));
  fireEvent.change(screen.getByLabelText('Export scope'), { target: { value: 'all' } });
  fireEvent.click(screen.getByText('Export as CSV'));
  await waitFor(() => expect(bridge.app.ExportMessagesScoped).toHaveBeenLastCalledWith('csv', [1, 2, 3]));
});

it('distinguishes failed profile reads from empty libraries and retries without MIDI availability', async () => {
  localStorage.setItem('midiscout-app-mode', JSON.stringify('emulate'));
  bridge.app.GetCaptureState.mockResolvedValue({ initialized: true, available: false, error: '', recordingError: '', capturing: false, recording: false, revision: 1 });
  bridge.app.ReadProfileLibrary.mockRejectedValueOnce(new Error('directory unreadable'));
  render(<App />);
  expect(await screen.findByText(/directory unreadable/)).toBeInTheDocument();
  expect(screen.queryByText('No profiles saved yet')).not.toBeInTheDocument();
  bridge.app.ReadProfileLibrary.mockResolvedValue({ profiles: [{ id: 'p1', name: 'Saved Keyboard', controls: [] }], warnings: ['bad.json: invalid profile JSON'] });
  fireEvent.click(screen.getByRole('button', { name: 'Retry profile library' }));
  expect(await screen.findByText('Saved Keyboard')).toBeInTheDocument();
  expect(screen.getByText(/bad.json: invalid profile JSON/)).toBeInTheDocument();
  bridge.app.ReadProfileLibrary.mockRejectedValueOnce(new Error('read denied'));
  fireEvent.click(screen.getByRole('button', { name: 'Retry profile library' }));
  expect(await screen.findByText(/read denied/)).toBeInTheDocument();
  expect(screen.getByText('Saved Keyboard')).toBeInTheDocument();
});

it('confirms profile deletion separately, preserves failed retry, and does not repeat a successful deletion after refresh failure', async () => {
  localStorage.setItem('midiscout-app-mode', JSON.stringify('emulate'));
  bridge.app.ReadProfileLibrary.mockResolvedValue({ profiles: [{ id: 'p1', name: 'Saved Keyboard', controls: [] }], warnings: [] });
  bridge.app.DeleteProfile.mockRejectedValueOnce(new Error('delete denied'));
  render(<App />); receiveNote();
  fireEvent.click(await screen.findByTitle('Delete profile'));
  expect(screen.getByRole('dialog')).toHaveTextContent('Saved Keyboard');
  expect(screen.getByRole('dialog')).toHaveTextContent('Capture history is not affected');
  fireEvent.click(screen.getByRole('button', { name: 'Delete saved profile' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('delete denied');
  expect(screen.getByText('Saved Keyboard')).toBeInTheDocument();
  bridge.app.ReadProfileLibrary.mockRejectedValueOnce(new Error('refresh denied'));
  fireEvent.click(screen.getByRole('button', { name: 'Delete saved profile' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByRole('alert')).toHaveTextContent(/Profile deleted.*refresh denied/);
  expect(screen.queryByText('Saved Keyboard')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Retry profile library' }));
  await waitFor(() => expect(bridge.app.ReadProfileLibrary).toHaveBeenCalledTimes(3));
  expect(bridge.app.DeleteProfile).toHaveBeenCalledTimes(2);
  expect(bridge.runtime.EventsEmit).not.toHaveBeenCalledWith('clear_messages');
  fireEvent.click(screen.getByTitle('Monitor - View incoming MIDI messages'));
  expect(screen.getByRole('row', { name: /NoteOn.*Note 60/ })).toBeInTheDocument();
});

it('keeps routing target and acknowledged state through a failed action and retry', async () => {
  bridge.app.ReadOutputPorts.mockResolvedValue(['Synth']);
  bridge.app.SpyOnOutput.mockRejectedValueOnce(new Error('port busy'));
  render(<App />);
  const target = await screen.findByRole('checkbox', { name: 'Synth' });
  fireEvent.click(target);
  expect(await screen.findByRole('alert')).toHaveTextContent('port busy');
  expect(target).not.toBeChecked();
  let resolve!: () => void;
  bridge.app.SpyOnOutput.mockImplementationOnce(() => new Promise<void>((done) => { resolve = done; }));
  fireEvent.click(screen.getByRole('button', { name: 'Retry routing action' }));
  expect(target).toBeDisabled();
  expect(screen.getByText(/Updating spy: Synth/)).toBeInTheDocument();
  await act(async () => resolve());
  expect(target).toBeChecked();
  expect(bridge.app.SpyOnOutput.mock.calls).toEqual([['Synth'], ['Synth']]);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('reports failed output reads with stale retained outputs, then a genuinely empty retry', async () => {
  bridge.app.ReadOutputPorts.mockResolvedValue(['Synth']);
  render(<App />);
  expect(await screen.findByRole('checkbox', { name: 'Synth' })).toBeInTheDocument();
  bridge.app.ReadOutputPorts.mockRejectedValueOnce(new Error('enumeration failed'));
  act(() => bridge.emit('connected_devices', { Keyboard: true }));
  expect(await screen.findByRole('alert')).toHaveTextContent('enumeration failed');
  expect(screen.getByRole('checkbox', { name: 'Synth' })).toBeInTheDocument();
  bridge.app.ReadOutputPorts.mockResolvedValue([]);
  fireEvent.click(screen.getByRole('button', { name: 'Retry MIDI routing' }));
  expect(await screen.findByText('No output destinations available')).toBeInTheDocument();
  expect(screen.queryByRole('checkbox', { name: 'Synth' })).not.toBeInTheDocument();
});

it('does not resurrect a deleted profile from a stale library retry', async () => {
  localStorage.setItem('midiscout-app-mode', JSON.stringify('emulate'));
  bridge.app.ReadProfileLibrary.mockResolvedValue({ profiles: [{ id: 'p1', name: 'Saved Keyboard', controls: [] }], warnings: ['bad.json: invalid profile JSON'] });
  render(<App />);
  await screen.findByText('Saved Keyboard');
  let resolve!: (library: unknown) => void;
  bridge.app.ReadProfileLibrary.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  fireEvent.click(screen.getByRole('button', { name: 'Retry profile library' }));
  fireEvent.click(screen.getByTitle('Delete profile'));
  bridge.app.ReadProfileLibrary.mockResolvedValue({ profiles: [], warnings: [] });
  fireEvent.click(screen.getByRole('button', { name: 'Delete saved profile' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  await act(async () => resolve({ profiles: [{ id: 'p1', name: 'Saved Keyboard', controls: [] }], warnings: [] }));
  expect(screen.queryByText('Saved Keyboard')).not.toBeInTheDocument();
  expect(screen.getByText('No profiles saved yet')).toBeInTheDocument();
});

it('treats successful profile save followed by refresh failure as read-only recovery', async () => {
  const initial = { initialized: true, available: true, error: '', recordingError: '', recordingSession: 0, capturing: true, recording: false, revision: 0 };
  bridge.app.BeginRecordingProfile.mockResolvedValue({ ...initial, recording: true, recordingSession: 1, revision: 1 });
  const control = { id: 'cc1', name: 'Mod wheel', controlType: 'CC', channel: 1, number: 1, minValue: 0, maxValue: 127, defaultValue: 0 };
  bridge.app.StopRecordingSession.mockResolvedValue([control]);
  render(<App />);
  await screen.findByText('Capturing');
  fireEvent.click(screen.getByTitle('Record a device profile'));
  fireEvent.click(await screen.findByRole('button', { name: 'Start Recording' }));
  await screen.findByRole('button', { name: 'Done Recording' });
  act(() => bridge.emit('recording_control_added', [control], 1));
  fireEvent.click(screen.getByRole('button', { name: 'Done Recording' }));
  fireEvent.change(await screen.findByPlaceholderText('e.g. My MIDI Controller'), { target: { value: 'My keyboard' } });
  bridge.app.ReadProfileLibrary.mockRejectedValueOnce(new Error('refresh denied'));
  fireEvent.click(screen.getByRole('button', { name: 'Save Profile' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(screen.getByRole('alert')).toHaveTextContent(/Profile saved.*refresh denied/);
  bridge.app.ReadProfileLibrary.mockResolvedValue({ profiles: [{ id: 'saved', name: 'My keyboard', controls: [control] }], warnings: [] });
  fireEvent.click(screen.getByRole('button', { name: 'Retry profile library' }));
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  expect(bridge.app.SaveProfile).toHaveBeenCalledOnce();
});

it('makes device discovery failure visible and retries without erasing live topology', async () => {
  bridge.app.GetDevices.mockRejectedValueOnce(new Error('input enumeration denied'));
  render(<App />);
  expect(await screen.findByText(/input enumeration denied/)).toBeInTheDocument();
  let resolve!: (devices: unknown[]) => void;
  bridge.app.GetDevices.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  fireEvent.click(screen.getByRole('button', { name: 'Retry input devices' }));
  act(() => bridge.emit('connected_devices', { 'Live Keyboard': true }));
  await act(async () => resolve([]));
  expect(screen.getByText('Live Keyboard')).toBeInTheDocument();
  expect(screen.queryByText(/input enumeration denied/)).not.toBeInTheDocument();
});

it.each([
  ['Act as destination for other programs', 'EnableVirtualDestination', 'virtual_enabled'],
  ['Act as MIDI source for other programs', 'EnableVirtualOutput', 'virtual_output_enabled'],
] as const)('preserves latest %s acknowledgement over an older mutation response', async (name, method, event) => {
  let resolve!: () => void;
  bridge.app[method].mockImplementationOnce(() => new Promise<void>((done) => { resolve = done; }));
  render(<App />);
  const target = await screen.findByRole('checkbox', { name });
  await waitFor(() => expect(target).toBeEnabled());
  fireEvent.click(target);
  expect(target).toBeDisabled();
  act(() => { bridge.emit(event, true); bridge.emit(event, false); });
  expect(target).not.toBeChecked();
  await act(async () => resolve());
  expect(target).not.toBeChecked();
  expect(screen.getByText(/showing latest acknowledged state/)).toBeInTheDocument();
});

it('preserves a later spy-stopped acknowledgement over an older enable response', async () => {
  bridge.app.ReadOutputPorts.mockResolvedValue(['Synth']);
  let resolve!: () => void;
  bridge.app.SpyOnOutput.mockImplementationOnce(() => new Promise<void>((done) => { resolve = done; }));
  render(<App />);
  const target = await screen.findByRole('checkbox', { name: 'Synth' });
  await waitFor(() => expect(target).toBeEnabled());
  fireEvent.click(target);
  act(() => { bridge.emit('spy_started', 'Synth'); bridge.emit('spy_stopped', 'Synth'); });
  expect(target).not.toBeChecked();
  await act(async () => resolve());
  expect(target).not.toBeChecked();
  expect(screen.getByText(/showing latest acknowledged state/)).toBeInTheDocument();
});

it.each([
  ['Act as destination for other programs', 'EnableVirtualDestination'],
  ['Act as MIDI source for other programs', 'EnableVirtualOutput'],
] as const)('retries %s with no-event success fallback', async (name, method) => {
  bridge.app[method].mockRejectedValueOnce(new Error('port busy'));
  render(<App />);
  const target = await screen.findByRole('checkbox', { name });
  await waitFor(() => expect(target).toBeEnabled());
  fireEvent.click(target);
  expect(await screen.findByRole('alert')).toHaveTextContent('port busy');
  expect(target).not.toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Retry routing action' }));
  await waitFor(() => expect(target).toBeChecked());
  expect(bridge.app[method]).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it.each([
  ['Act as destination for other programs', 'DisableVirtualDestination', 'virtual_enabled', 'IsVirtualDestinationEnabled'],
  ['Act as MIDI source for other programs', 'DisableVirtualOutput', 'virtual_output_enabled', 'IsVirtualOutputEnabled'],
] as const)('preserves a newer enabled acknowledgement during pending %s disable', async (name, method, event, read) => {
  bridge.app[read].mockResolvedValue(true);
  let resolve!: () => void;
  bridge.app[method].mockImplementationOnce(() => new Promise<void>((done) => { resolve = done; }));
  render(<App />);
  const target = await screen.findByRole('checkbox', { name });
  await waitFor(() => expect(target).toBeChecked());
  fireEvent.click(target);
  act(() => { bridge.emit(event, false); bridge.emit(event, true); });
  await act(async () => resolve());
  expect(target).toBeChecked();
  expect(screen.getByText(/showing latest acknowledged state/)).toBeInTheDocument();
});

it('preserves a restarted spy during pending disable and scopes enable acknowledgements to the requested port', async () => {
  bridge.app.ReadOutputPorts.mockResolvedValue(['Synth', 'Other']);
  bridge.app.GetSpyingOutputs.mockResolvedValue(['Synth']);
  let resolve!: () => void;
  bridge.app.UnspyOutput.mockImplementationOnce(() => new Promise<void>((done) => { resolve = done; }));
  render(<App />);
  const synth = await screen.findByRole('checkbox', { name: 'Synth' });
  await waitFor(() => expect(synth).toBeChecked());
  fireEvent.click(synth);
  act(() => { bridge.emit('spy_stopped', 'Synth'); bridge.emit('spy_started', 'Synth'); });
  await act(async () => resolve());
  expect(synth).toBeChecked();

  bridge.app.SpyOnOutput.mockImplementationOnce(() => new Promise<void>((done) => { resolve = done; }));
  const other = screen.getByRole('checkbox', { name: 'Other' });
  fireEvent.click(other);
  act(() => bridge.emit('spy_stopped', 'Synth'));
  await act(async () => resolve());
  expect(synth).not.toBeChecked();
  expect(other).toBeChecked();
});
