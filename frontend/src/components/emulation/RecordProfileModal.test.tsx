import { useState } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ListProfiles, SaveProfile, StartRecordingProfile, StopRecordingProfile } from '../../../wailsjs/go/main/App';
import { EventsOn } from '../../../wailsjs/runtime';
import { useProfiles } from '../../hooks/useProfiles';
import { ProfileControl } from '../../types/profiles';
import RecordProfileModal from './RecordProfileModal';

vi.mock('../../../wailsjs/go/main/App', () => ({
  ListProfiles: vi.fn(), SaveProfile: vi.fn(), DeleteProfile: vi.fn(),
  StartRecordingProfile: vi.fn(), StopRecordingProfile: vi.fn(),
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
  act(() => callback(controls));
}

async function startRecording() {
  render(<RecordingApp />);
  fireEvent.click(screen.getByRole('button', { name: 'Start Recording' }));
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
  vi.mocked(ListProfiles).mockResolvedValue([]);
  vi.mocked(StartRecordingProfile).mockResolvedValue(undefined);
  vi.mocked(StopRecordingProfile).mockResolvedValue([control]);
});

describe('profile recording', () => {
  it('preserves edited names through discovery and stop, with the final recorded ranges', async () => {
    await startRecording();
    fireEvent.change(screen.getByDisplayValue('CC #1 Modulation'), { target: { value: 'Mod wheel' } });
    const second: ProfileControl = { ...control, id: 'cc-7', number: 7, name: 'CC #7 Volume' };
    discover([control, second]);
    expect(screen.getByDisplayValue('Mod wheel')).toBeInTheDocument();

    vi.mocked(StopRecordingProfile).mockResolvedValueOnce([{ ...control, minValue: 10, maxValue: 120 }, second]);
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
    const failedCancel = new Event('cancel', { cancelable: true });
    fireEvent(dialog, failedCancel);
    expect(failedCancel.defaultPrevented).toBe(false);

    vi.mocked(SaveProfile).mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Save Profile' }));
    await screen.findByText('Recording closed');
    expect(SaveProfile).toHaveBeenLastCalledWith(expect.objectContaining({
      name: 'My controller', controls: [control],
    }));
    await waitFor(() => expect(ListProfiles).toHaveBeenCalledTimes(2));
  });
});
