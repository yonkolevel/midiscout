import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GetCaptureState, ReadProfileLibrary, SaveProfile, BeginRecordingProfile, StopRecordingSession } from '../../../wailsjs/go/main/App';
import { main } from '../../../wailsjs/go/models';
import { EventsOn } from '../../../wailsjs/runtime';
import { useProfiles } from '../../hooks/useProfiles';
import { ProfileControl } from '../../types/profiles';
import RecordProfileModal from './RecordProfileModal';

vi.mock('../../../wailsjs/go/main/App', () => ({
  GetCaptureState: vi.fn(), RetryCaptureStartup: vi.fn(), SetCapture: vi.fn(),
  ReadProfileLibrary: vi.fn(), SaveProfile: vi.fn(), DeleteProfile: vi.fn(),
  BeginRecordingProfile: vi.fn(), StopRecordingSession: vi.fn(),
}));
vi.mock('../../../wailsjs/runtime', () => ({ EventsOn: vi.fn() }));

const control: ProfileControl = {
  id: 'cc-1', name: 'CC #1 Modulation', controlType: 'CC', channel: 1,
  number: 1, minValue: 0, maxValue: 127, defaultValue: 0,
};

function RecordingApp() {
  const profiles = useProfiles();
  const [open, setOpen] = useState(true);
  return open ? (
    <RecordProfileModal
      devices={[{ id: 'Keyboard', name: 'Keyboard', isConnected: true }]}
      isCapturing={profiles.captureState?.capturing ?? null}
      recordingError={profiles.captureState?.recordingError}
      recordingSession={profiles.captureState?.recordingSession}
      isRecording={profiles.isRecording}
      recordingControls={profiles.recordingControls}
      onStartRecording={profiles.startRecording}
      onStopRecording={profiles.stopRecording}
      onSaveProfile={profiles.saveProfile}
      onClose={() => setOpen(false)}
    />
  ) : <p>Recording closed</p>;
}

function discover(controls: ProfileControl[]) {
  const callback = vi.mocked(EventsOn).mock.calls.find(([name]) => name === 'recording_control_added')![1];
  act(() => callback(controls, 1));
}

async function startRecording() {
  render(<RecordingApp />);
  fireEvent.click(await screen.findByRole('button', { name: 'Start Recording' }));
  await screen.findByRole('button', { name: 'Done Recording' });
  discover([control]);
}

async function finishRecording() {
  fireEvent.click(screen.getByRole('button', { name: 'Done Recording' }));
  const name = await screen.findByPlaceholderText('e.g. My MIDI Controller');
  fireEvent.change(name, { target: { value: 'My controller' } });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(EventsOn).mockReturnValue(() => {});
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  vi.mocked(ReadProfileLibrary).mockResolvedValue({ profiles: [], warnings: [] } as any);
  const initial = { initialized: true, available: true, error: '', recordingError: '', recordingSession: 0, capturing: true, recording: false, revision: 0 };
  vi.mocked(GetCaptureState).mockResolvedValue(new main.CaptureState(initial));
  vi.mocked(BeginRecordingProfile).mockImplementation(async () => {
    const state = new main.CaptureState({ ...initial, recording: true, recordingSession: 1, revision: 1 });
    vi.mocked(GetCaptureState).mockResolvedValue(state);
    return state;
  });
  vi.mocked(StopRecordingSession).mockImplementation(async () => {
    vi.mocked(GetCaptureState).mockResolvedValue(new main.CaptureState({ ...initial, revision: 2 }));
    return [control];
  });
});

describe('profile recording', () => {
  it('preserves edited names through discovery and stop, with the final recorded ranges', async () => {
    await startRecording();
    fireEvent.change(screen.getByDisplayValue('CC #1 Modulation'), { target: { value: 'Mod wheel' } });
    const second: ProfileControl = { ...control, id: 'cc-7', number: 7, name: 'CC #7 Volume' };
    discover([control, second]);
    expect(screen.getByDisplayValue('Mod wheel')).toBeInTheDocument();

    vi.mocked(StopRecordingSession).mockResolvedValueOnce([{ ...control, minValue: 10, maxValue: 120 }, second]);
    await finishRecording();
    vi.mocked(SaveProfile).mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Save Profile' }));
    await screen.findByText('Recording closed');
    expect(SaveProfile).toHaveBeenCalledWith(expect.objectContaining({ controls: [
      { ...control, name: 'Mod wheel', minValue: 10, maxValue: 120 }, second,
    ] }));
  });

  it('keeps the recording while saving, shows a write failure, and allows retry', async () => {
    let rejectSave!: (reason: string) => void;
    vi.mocked(SaveProfile).mockReturnValueOnce(new Promise((_, reject) => { rejectSave = reject; }));
    await startRecording();
    await finishRecording();

    fireEvent.click(screen.getByRole('button', { name: 'Save Profile' }));
    expect(screen.queryByText('Recording closed')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /sav/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'close' })).toBeDisabled();

    // JSDOM does not implement native dialog dismissal; test the cancel-event contract.
    const dialog = screen.getByRole('dialog');
    const pendingCancel = new Event('cancel', { cancelable: true });
    fireEvent(dialog, pendingCancel);
    expect(pendingCancel.defaultPrevented).toBe(true);
    expect(dialog).toBeInTheDocument();

    fireEvent.keyDown(screen.getByPlaceholderText('e.g. My MIDI Controller'), { key: 'Enter' });
    expect(SaveProfile).toHaveBeenCalledTimes(1);

    await act(async () => rejectSave('Disk full'));
    expect(screen.getByRole('alert')).toHaveTextContent('Disk full');
    expect(screen.getByPlaceholderText('e.g. My MIDI Controller')).toHaveValue('My controller');
    expect(screen.queryByText('Recording closed')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();

    vi.mocked(SaveProfile).mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Save Profile' }));
    await screen.findByText('Recording closed');
    expect(SaveProfile).toHaveBeenLastCalledWith(expect.objectContaining({
      name: 'My controller', controls: [control],
    }));
    await waitFor(() => expect(ReadProfileLibrary).toHaveBeenCalledTimes(2));
  });
});


it('shows a failed start, keeps device choice, and supports retry', async () => {
  vi.mocked(BeginRecordingProfile).mockRejectedValueOnce('Input unavailable');
  render(<RecordingApp />);
  fireEvent.click(await screen.findByRole('button', { name: 'Start Recording' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Input unavailable');
  expect(screen.queryByRole('button', { name: 'Done Recording' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Start Recording' }));
  expect(await screen.findByRole('button', { name: 'Done Recording' })).toBeInTheDocument();
});

it('does not close while start acknowledgement is pending, and retains the first discovery', async () => {
  let acknowledge!: () => void;
  vi.mocked(BeginRecordingProfile).mockImplementationOnce(() => new Promise((resolve) => { acknowledge = () => resolve(new main.CaptureState({ initialized: true, available: true, error: '', recordingError: '', recordingSession: 1, capturing: true, recording: true, revision: 1 })); }));
  render(<RecordingApp />);
  fireEvent.click(await screen.findByRole('button', { name: 'Start Recording' }));
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
  expect(screen.getByRole('combobox')).toBeDisabled();
  discover([control]);
  const cancel = new Event('cancel', { cancelable: true });
  fireEvent(screen.getByRole('dialog'), cancel);
  expect(cancel.defaultPrevented).toBe(true);
  vi.mocked(GetCaptureState).mockResolvedValue(new main.CaptureState({ initialized: true, available: true, error: '', recordingError: '', recordingSession: 1, capturing: true, recording: true, revision: 1 }));
  await act(async () => acknowledge());
  expect(screen.getByDisplayValue(control.name)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Done Recording' })).toBeEnabled();
});

it('does not discard controls or close on stop failure and can cancel again', async () => {
  await startRecording();
  vi.mocked(StopRecordingSession).mockRejectedValueOnce('Stop unavailable');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Stop unavailable');
  expect(screen.getByDisplayValue(control.name)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(await screen.findByText('Recording closed')).toBeInTheDocument();
});

it.each(['unmount', 'native close'])('releases recording when %s happens during pending start', async (closure) => {
  let acknowledge!: () => void;
  vi.mocked(BeginRecordingProfile).mockImplementationOnce(() => new Promise((resolve) => { acknowledge = () => resolve(new main.CaptureState({ initialized: true, available: true, error: '', recordingError: '', recordingSession: 1, capturing: true, recording: true, revision: 1 })); }));
  const { unmount } = render(<RecordingApp />);
  fireEvent.click(await screen.findByRole('button', { name: 'Start Recording' }));
  if (closure === 'unmount') unmount();
  else fireEvent(screen.getByRole('dialog'), new Event('close'));
  vi.mocked(GetCaptureState).mockResolvedValue(new main.CaptureState({ initialized: true, available: true, error: '', recordingError: '', recordingSession: 1, capturing: true, recording: true, revision: 1 }));
  await act(async () => acknowledge());
  await waitFor(() => expect(StopRecordingSession).toHaveBeenCalledOnce());
  if (closure === 'native close') expect(await screen.findByText('Recording closed')).toBeInTheDocument();
});

it('releases an active recording on unexpected modal unmount', async () => {
  const { unmount } = render(<RecordingApp />);
  fireEvent.click(await screen.findByRole('button', { name: 'Start Recording' }));
  await screen.findByRole('button', { name: 'Done Recording' });
  unmount();
  await waitFor(() => expect(StopRecordingSession).toHaveBeenCalledOnce());
});
