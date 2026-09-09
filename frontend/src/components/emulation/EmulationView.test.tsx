import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SendAfterTouch, SendControlChange, SendNoteOff, SendNoteOn, SendPitchBend } from '../../../wailsjs/go/main/App';
import { Profile } from '../../types/profiles';
import EmulationView from './EmulationView';

vi.mock('../../../wailsjs/go/main/App', () => ({
  SendAfterTouch: vi.fn(), SendControlChange: vi.fn(), SendNoteOff: vi.fn(),
  SendNoteOn: vi.fn(), SendPitchBend: vi.fn(),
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
  for (const send of [SendAfterTouch, SendControlChange, SendNoteOff, SendNoteOn, SendPitchBend]) {
    vi.mocked(send).mockResolvedValue(undefined);
  }
});

describe('profile emulation', () => {
  it('renders every control and disables output with a visible warning', () => {
    render(<EmulationView profile={profile} isVirtualOutputEnabled={false} />);
    expect(screen.getByText(/Virtual output is disabled/)).toBeInTheDocument();
    const pad = screen.getByRole('button', { name: 'Pad' });
    expect(pad).toBeDisabled();
    const sliders = screen.getAllByRole('slider');
    expect(sliders).toHaveLength(3);
    sliders.forEach((slider) => {
      expect(slider).toBeDisabled();
      fireEvent.change(slider, { target: { value: '100' } });
    });
    fireEvent.mouseDown(pad);
    for (const send of [SendAfterTouch, SendControlChange, SendNoteOn, SendPitchBend]) {
      expect(send).not.toHaveBeenCalled();
    }
  });

  it('sends note press/release and relative pitch bend with immediate centering', async () => {
    render(<EmulationView profile={profile} isVirtualOutputEnabled />);
    const pad = screen.getByRole('button', { name: 'Pad' });
    await act(async () => fireEvent.mouseDown(pad));
    expect(SendNoteOn).toHaveBeenCalledWith(2, 60, 100);
    await act(async () => fireEvent.mouseUp(pad));
    expect(SendNoteOff).toHaveBeenCalledWith(2, 60);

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
