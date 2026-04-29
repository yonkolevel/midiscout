import { useState, useCallback, useRef } from 'react';
import { ProfileControl } from '../../types/profiles';
import { SendPitchBend } from '../../../wailsjs/go/main/App';

interface PitchBendSliderProps {
  control: ProfileControl;
  disabled?: boolean;
  onSend?: (type: string, channel: number, number: number, value: number) => void;
}

const CENTER = 8192;
const MAX = 16383;

const PitchBendSlider: React.FC<PitchBendSliderProps> = ({ control, disabled = false, onSend }) => {
  const [value, setValue] = useState(CENTER);
  const lastSendTime = useRef(0);

  const sendValue = useCallback((val: number) => {
    if (disabled) return;
    const now = Date.now();
    if (now - lastSendTime.current < 30) return;
    lastSendTime.current = now;

    // Convert absolute (0-16383) to relative (int16: -8192 to 8191)
    const relative = val - CENTER;
    SendPitchBend(control.channel, relative)
      .then(() => onSend?.('PitchBend', control.channel, -1, val))
      .catch(console.error);
  }, [control, disabled, onSend]);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled) return;
    const newValue = parseInt(e.target.value, 10);
    setValue(newValue);
    sendValue(newValue);
  }, [sendValue]);

  const handleRelease = useCallback(() => {
    if (disabled) return;
    setValue(CENTER);
    // Send center value immediately on release
    lastSendTime.current = 0;
    sendValue(CENTER);
  }, [sendValue]);

  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-xxs text-base-content/60 truncate w-full text-center">
        {control.name}
      </span>
      <div className="flex flex-col items-center h-24 justify-center relative">
        {/* Center line indicator */}
        <div className="absolute left-1/2 -translate-x-1/2 top-1/2 w-6 h-px bg-base-content/20" />
        <input
          type="range"
          min={0}
          max={MAX}
          value={value}
          onChange={handleChange}
          onMouseUp={handleRelease}
          onTouchEnd={handleRelease}
          disabled={disabled}
          className="range range-xs range-secondary"
          style={{
            writingMode: 'vertical-lr',
            direction: 'rtl',
            height: '80px',
            width: '24px',
          }}
        />
      </div>
      <span className="text-xxs text-base-content/40 font-mono">{value - CENTER}</span>
      <span className="text-xxs text-base-content/40">Ch {control.channel}</span>
    </div>
  );
};

export default PitchBendSlider;
