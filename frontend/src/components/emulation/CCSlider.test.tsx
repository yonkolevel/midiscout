import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SendAfterTouch, SendControlChange } from '../../../wailsjs/go/main/App';
import { ProfileControl } from '../../types/profiles';
import CCSlider from './CCSlider';

vi.mock('../../../wailsjs/go/main/App', () => ({
  SendAfterTouch: vi.fn(), SendControlChange: vi.fn(),
}));

const control: ProfileControl = {
  id: 'cc-1', name: 'Modulation', controlType: 'CC', channel: 2,
  number: 1, minValue: 0, maxValue: 127, defaultValue: 0,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(1000);
  vi.mocked(SendControlChange).mockResolvedValue(undefined);
  vi.mocked(SendAfterTouch).mockResolvedValue(undefined);
});
afterEach(() => vi.useRealTimers());

describe.each(['CC', 'ChannelPressure'] as const)('%s slider', (controlType) => {
  const send = controlType === 'CC' ? SendControlChange : SendAfterTouch;
  const args = (value: number) => controlType === 'CC' ? [2, 1, value] : [2, value];

  it.each(['pointerUp', 'pointerCancel', 'keyUp', 'blur'] as const)('flushes the last value on %s without a later duplicate', (event) => {
    render(<CCSlider control={{ ...control, controlType }} />);
    const slider = screen.getByRole('slider');
    fireEvent.change(slider, { target: { value: '10' } });
    act(() => vi.advanceTimersByTime(10));
    fireEvent.change(slider, { target: { value: '100' } });
    fireEvent[event](slider);
    expect(send).toHaveBeenLastCalledWith(...args(100));
    act(() => vi.advanceTimersByTime(100));
    expect(send).toHaveBeenCalledTimes(2);
  });

  it.each(['disable', 'unmount'] as const)('cancels pending output on %s', (action) => {
    const { rerender, unmount } = render(<CCSlider control={{ ...control, controlType }} />);
    const slider = screen.getByRole('slider');
    fireEvent.change(slider, { target: { value: '10' } });
    fireEvent.change(slider, { target: { value: '100' } });
    if (action === 'disable') {
      rerender(<CCSlider control={{ ...control, controlType }} disabled />);
      fireEvent.change(slider, { target: { value: '120' } });
    } else {
      unmount();
    }
    act(() => vi.advanceTimersByTime(100));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenLastCalledWith(...args(10));
  });

  it('throttles bursts but delivers the latest value when movement stops', () => {
    render(<CCSlider control={{ ...control, controlType }} />);
    const slider = screen.getByRole('slider');
    fireEvent.change(slider, { target: { value: '10' } });
    act(() => vi.advanceTimersByTime(10));
    fireEvent.change(slider, { target: { value: '20' } });
    act(() => vi.advanceTimersByTime(10));
    fireEvent.change(slider, { target: { value: '30' } });
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenLastCalledWith(...args(10));
    act(() => vi.advanceTimersByTime(10));
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith(...args(30));
  });
});
