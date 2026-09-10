import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SendAfterTouch, SendControlChange, EndHeldNote, BeginHeldNote, SendPitchBend } from '../../../wailsjs/go/main/App';
import { Profile } from '../../types/profiles';
import EmulationViewComponent from './EmulationView';
import { useNoteReleases } from '../../hooks/useNoteReleases';
import NoteReleaseStatus from '../NoteReleaseStatus';
function EmulationView(props: Omit<React.ComponentProps<typeof EmulationViewComponent>, 'releaseNote'>) {
  const { releases, releaseNote } = useNoteReleases();
  return <><NoteReleaseStatus releases={releases} releaseNote={releaseNote} /><EmulationViewComponent {...props} releaseNote={releaseNote} /></>;
}

vi.mock('../../../wailsjs/go/main/App', () => ({
  SendAfterTouch: vi.fn(), SendControlChange: vi.fn(), EndHeldNote: vi.fn(),
  BeginHeldNote: vi.fn(), SendPitchBend: vi.fn(),
}));

const profile: Profile = {
  id: 'profile', name: 'Keyboard', description: '', deviceId: 'Keyboard', createdAt: '', updatedAt: '',
  controls: [
    { id: 'note', name: 'Pad', controlType: 'Note', channel: 2, number: 60, minValue: 0, maxValue: 127, defaultValue: 100 },
    { id: 'cc', name: 'Mod wheel', controlType: 'CC', channel: 2, number: 1, minValue: 0, maxValue: 127, defaultValue: 0 },
    { id: 'bend', name: 'Bend', controlType: 'PitchBend', channel: 2, number: -1, minValue: 0, maxValue: 16383, defaultValue: 8192 },
    { id: 'pressure', name: 'Pressure', controlType: 'ChannelPressure', channel: 2, number: -1, minValue: 0, maxValue: 127, defaultValue: 0 },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  for (const send of [SendAfterTouch, SendControlChange, EndHeldNote, SendPitchBend]) {
    vi.mocked(send).mockResolvedValue(undefined);
  }
  vi.mocked(BeginHeldNote).mockResolvedValue('held-token');
});

describe('profile emulation', () => {
  it('renders every control and disables output with a visible warning', () => {
    render(<EmulationView profile={profile} outputRoute="fixture-route" isVirtualOutputEnabled={false} />);
    expect(screen.getByText(/Virtual output is disabled/)).toBeInTheDocument();
    const pad = screen.getByRole('button', { name: 'Pad' });
    expect(pad).toBeDisabled();
    const sliders = screen.getAllByRole('slider');
    expect(sliders).toHaveLength(3);
    sliders.forEach((slider) => {
      expect(slider).toBeDisabled();
      fireEvent.change(slider, { target: { value: '100' } });
    });
    fireEvent.pointerDown(pad);
    for (const send of [SendAfterTouch, SendControlChange, BeginHeldNote, SendPitchBend]) {
      expect(send).not.toHaveBeenCalled();
    }
  });

  it('sends note press/release and relative pitch bend with immediate centering', async () => {
    render(<EmulationView profile={profile} outputRoute="fixture-route" isVirtualOutputEnabled />);
    const pad = screen.getByRole('button', { name: 'Pad' });
    await act(async () => fireEvent.pointerDown(pad));
    expect(BeginHeldNote).toHaveBeenCalledWith('fixture-route', 2, 60, 100);
    await act(async () => fireEvent.pointerUp(pad));
    expect(EndHeldNote).toHaveBeenCalledWith('held-token');

    const bend = screen.getAllByRole('slider')[1];
    await act(async () => fireEvent.change(bend, { target: { value: '16383' } }));
    expect(SendPitchBend).toHaveBeenLastCalledWith(2, 8191);
    await act(async () => fireEvent.mouseUp(bend));
    expect(SendPitchBend).toHaveBeenLastCalledWith(2, 0);
    expect(bend).toHaveValue('8192');
    expect(screen.getByText('NoteOn')).toBeInTheDocument();
    expect(screen.getByText('NoteOff')).toBeInTheDocument();
  });
});

it.each(['pointerUp', 'pointerCancel', 'lostPointerCapture', 'keyUp', 'blur', 'windowBlur', 'unmount', 'disable'] as const)('releases an owned note on %s even while NoteOn is pending', async (end) => {
  let acknowledge!: (token: string) => void;
  vi.mocked(BeginHeldNote).mockImplementationOnce(() => new Promise((resolve) => { acknowledge = resolve; }));
  const { unmount, rerender } = render(<EmulationView profile={profile} outputRoute="fixture-route" isVirtualOutputEnabled />);
  const pad = screen.getByRole('button', { name: 'Pad' });
  if (end === 'keyUp') {
    fireEvent.keyDown(pad, { key: ' ' });
    fireEvent.keyDown(pad, { key: ' ', repeat: true });
  } else fireEvent.pointerDown(pad, { pointerId: 1, button: 0 });
  expect(BeginHeldNote).toHaveBeenCalledTimes(1);
  if (end === 'unmount') unmount();
  else if (end === 'disable') rerender(<EmulationView profile={profile} outputRoute="fixture-route" isVirtualOutputEnabled={false} />);
  else if (end === 'windowBlur') fireEvent(window, new Event('blur'));
  else fireEvent[end](pad, { key: ' ', pointerId: 1 });
  await act(async () => acknowledge('held-token'));
  expect(EndHeldNote).toHaveBeenCalledExactlyOnceWith('held-token');
  fireEvent.pointerUp(pad);
  expect(EndHeldNote).toHaveBeenCalledTimes(1);
});

it('reports send failure and allows a deliberate retry without sending on render', async () => {
  vi.mocked(BeginHeldNote).mockRejectedValueOnce(new Error('output unavailable'));
  render(<EmulationView profile={profile} outputRoute="fixture-route" isVirtualOutputEnabled />);
  expect(BeginHeldNote).not.toHaveBeenCalled();
  await act(async () => fireEvent.pointerDown(screen.getByRole('button', { name: 'Pad' }), { button: 0 }));
  expect(screen.getByRole('alert')).toHaveTextContent('output unavailable');
  await act(async () => fireEvent.pointerDown(screen.getByRole('button', { name: 'Pad' }), { button: 0 }));
  await act(async () => fireEvent.pointerCancel(screen.getByRole('button', { name: 'Pad' })));
  expect(EndHeldNote).toHaveBeenCalledWith('held-token');
});

it('discloses a failed NoteOff and retries only its held token', async () => {
  vi.mocked(EndHeldNote).mockRejectedValueOnce(new Error('receiver unavailable'));
  render(<EmulationView profile={profile} outputRoute="fixture-route" isVirtualOutputEnabled />);
  const pad = screen.getByRole('button', { name: 'Pad' });
  await act(async () => fireEvent.pointerDown(pad));
  await act(async () => fireEvent.pointerUp(pad));
  expect(screen.getByRole('alert')).toHaveTextContent('receiver unavailable');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: /Retry NoteOff/ })));
  expect(EndHeldNote).toHaveBeenNthCalledWith(2, 'held-token');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
