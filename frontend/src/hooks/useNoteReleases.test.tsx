import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../App';
import { createWailsBridge } from '../test/wailsBridge';
vi.mock('posthog-js', () => ({ default: { init:vi.fn(), capture:vi.fn(), setPersonProperties:vi.fn() } }));
let bridge: ReturnType<typeof createWailsBridge>;
beforeEach(() => {
  localStorage.clear(); localStorage.setItem('midiscout-app-mode','"emulate"');
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  bridge = createWailsBridge(); bridge.install();
  bridge.app.GetDevices.mockResolvedValue([{ Name:'Keyboard', DeviceID:'Keyboard', Manufacturer:'' }]);
  bridge.app.ReadProfileLibrary.mockResolvedValue({profiles:[{id:'p',name:'Keys',controls:[{id:'pad',name:'Pad',controlType:'Note',channel:2,number:60,defaultValue:100}]}],warnings:[]});
});
afterEach(async () => { await act(async () => cleanup()); vi.unstubAllGlobals(); vi.restoreAllMocks(); localStorage.clear(); });
async function enabledPad() {
  bridge.app.IsVirtualOutputEnabled.mockResolvedValue(true);
  bridge.app.GetMIDIOutputRoute.mockResolvedValue('current-route');
  render(<App />);
  fireEvent.click(await screen.findByRole('button',{name:'Keys'}));
  await waitFor(() => expect(screen.getByRole('button',{name:'Pad'})).toBeEnabled());
  return screen.getByRole('button',{name:'Pad'});
}
it('a delayed no-event enable route read cannot replace newer acknowledged routing', async () => {
  bridge.app.GetMIDIOutputRoute.mockResolvedValue('');
  render(<App />);
  fireEvent.click(await screen.findByRole('button',{name:'Keys'}));
  await waitFor(() => expect(screen.getByRole('button',{name:'Enable MIDI Output'})).toBeEnabled());
  let oldRoute!: (route:string) => void;
  bridge.app.GetMIDIOutputRoute.mockImplementationOnce(() => new Promise(resolve => { oldRoute=resolve; }));
  await act(async () => fireEvent.click(screen.getByRole('button',{name:'Enable MIDI Output'})));
  expect(oldRoute).toBeTypeOf('function');
  bridge.app.GetMIDIOutputRoute.mockResolvedValue('replacement-route');
  await act(async () => { bridge.emit('virtual_output_enabled',false); bridge.emit('virtual_output_enabled',true); });
  await waitFor(() => expect(screen.getByRole('button',{name:'Pad'})).toBeEnabled());
  await act(async () => oldRoute('old-route'));
  await act(async () => fireEvent.pointerDown(screen.getByRole('button',{name:'Pad'})));
  expect(bridge.app.BeginHeldNote).toHaveBeenCalledWith('replacement-route',2,60,100);
});
it('a failed NoteOff after changing mode remains visible and recoverable', async () => {
  bridge.app.BeginHeldNote.mockResolvedValue('held-old');
  bridge.app.EndHeldNote.mockRejectedValueOnce(new Error('owned receiver release failed'));
  const pad = await enabledPad();
  await act(async () => fireEvent.pointerDown(pad));
  await act(async () => fireEvent.click(screen.getByRole('button',{name:'Monitor'})));
  expect(bridge.app.EndHeldNote).toHaveBeenCalledWith('held-old');
  expect(screen.getByRole('alert')).toHaveTextContent('owned receiver release failed');
  expect(screen.getByRole('button',{name:/Retry NoteOff/i})).toBeEnabled();
});
it('an older successful release cannot erase a newer failed release retry', async () => {
  bridge.app.BeginHeldNote.mockResolvedValueOnce('first').mockResolvedValueOnce('second');
  let finishFirst!: () => void;
  bridge.app.EndHeldNote.mockImplementationOnce(() => new Promise<void>(resolve => { finishFirst=resolve; })).mockRejectedValueOnce(new Error('second release failed'));
  const pad = await enabledPad();
  await act(async () => fireEvent.pointerDown(pad));
  await act(async () => fireEvent.pointerUp(pad));
  await act(async () => fireEvent.pointerDown(pad));
  await act(async () => fireEvent.pointerUp(pad));
  expect(screen.getByRole('alert')).toHaveTextContent('second release failed');
  await act(async () => finishFirst());
  expect(screen.getByRole('alert')).toHaveTextContent('second release failed');
  await act(async () => fireEvent.click(screen.getByRole('button',{name:/Retry NoteOff/i})));
  expect(bridge.app.EndHeldNote).toHaveBeenLastCalledWith('second');
});

it.each(['profile', 'mode', 'output'] as const)('keeps a failed token release retryable through %s changes and retries exactly that token', async (change) => {
  bridge.app.BeginHeldNote.mockResolvedValue('owned-before-change');
  bridge.app.EndHeldNote.mockRejectedValueOnce(new Error('release still owned'));
  const pad = await enabledPad();
  await act(async () => fireEvent.pointerDown(pad));
  if (change === 'profile') await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Keys' })));
  if (change === 'mode') await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Monitor' })));
  if (change === 'output') await act(async () => bridge.emit('virtual_output_enabled', false));
  expect(screen.getByRole('alert')).toHaveTextContent('release still owned');
  fireEvent.click(screen.getByRole('button', { name: 'Monitor' }));
  let finish!: () => void;
  bridge.app.EndHeldNote.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /Retry NoteOff/ })));
  expect(screen.getByText(/Releasing MIDI note/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Retry NoteOff/ })).not.toBeInTheDocument();
  expect(bridge.app.EndHeldNote.mock.calls).toEqual([['owned-before-change'], ['owned-before-change']]);
  await act(async () => finish());
  expect(screen.queryByRole('region', { name: 'MIDI note releases' })).not.toBeInTheDocument();
});

it('retains timed test-note release failures for safe retry after changing mode', async () => {
  await enabledPad();
  bridge.app.BeginHeldNote.mockResolvedValue('test-note-token');
  bridge.app.EndHeldNote.mockRejectedValueOnce(new Error('test note release failed'));
  vi.useFakeTimers();
  try {
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Send Test Note (C4)' })));
    await act(async () => vi.advanceTimersByTimeAsync(300));
  } finally { vi.useRealTimers(); }
  fireEvent.click(screen.getByRole('button', { name: 'Monitor' }));
  expect(screen.getByRole('alert')).toHaveTextContent('test note release failed');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /Retry NoteOff/ })));
  expect(bridge.app.EndHeldNote.mock.calls).toEqual([['test-note-token'], ['test-note-token']]);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('preserves no-event output enable recovery when reading the acknowledged route fails', async () => {
  bridge.app.GetMIDIOutputRoute.mockResolvedValue('');
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Keys' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Enable MIDI Output' })).toBeEnabled());
  bridge.app.GetMIDIOutputRoute.mockRejectedValueOnce(new Error('route read failed'));
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Enable MIDI Output' })));
  expect(screen.getByRole('alert')).toHaveTextContent('route read failed');
  expect(screen.getByRole('button', { name: 'Pad' })).toBeDisabled();
  bridge.app.GetMIDIOutputRoute.mockResolvedValue('recovered-route');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Retry routing action' })));
  await act(async () => fireEvent.pointerDown(screen.getByRole('button', { name: 'Pad' })));
  expect(bridge.app.BeginHeldNote).toHaveBeenCalledWith('recovered-route', 2, 60, 100);
});

it('ignores stale route read rejection after a newer enabled-output acknowledgement', async () => {
  const pad = await enabledPad();
  let rejectOld!: (error: Error) => void;
  bridge.app.GetMIDIOutputRoute.mockImplementationOnce(() => new Promise((_, reject) => { rejectOld = reject; }));
  act(() => bridge.emit('virtual_output_enabled', true));
  bridge.app.GetMIDIOutputRoute.mockResolvedValue('new-route');
  await act(async () => { bridge.emit('virtual_output_enabled', false); bridge.emit('virtual_output_enabled', true); });
  await act(async () => rejectOld(new Error('obsolete route read')));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await act(async () => fireEvent.pointerDown(pad));
  expect(bridge.app.BeginHeldNote).toHaveBeenCalledWith('new-route', 2, 60, 100);
});

it('does not hide a current enumeration failure behind a newer route acknowledgement and permits read-only recovery', async () => {
  let failPorts!: (error: Error) => void;
  bridge.app.ReadOutputPorts.mockImplementationOnce(() => new Promise<string[]>((_, reject) => { failPorts = reject; }));
  render(<App />);
  await waitFor(() => expect(bridge.app.ReadOutputPorts).toHaveBeenCalled());
  await act(async () => bridge.emit('virtual_output_enabled', true));
  await act(async () => failPorts(new Error('output enumeration failed')));
  expect(screen.getByRole('alert')).toHaveTextContent('output enumeration failed');
  expect(screen.getByRole('button', { name: 'Retry MIDI routing' })).toBeEnabled();
  bridge.app.IsVirtualOutputEnabled.mockResolvedValue(true);
  bridge.app.ReadOutputPorts.mockResolvedValue(['Recovered destination']);
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Retry MIDI routing' })));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.queryByText('Loading MIDI routing…')).not.toBeInTheDocument();
  expect(bridge.app.EnableVirtualOutput).not.toHaveBeenCalled();
});
