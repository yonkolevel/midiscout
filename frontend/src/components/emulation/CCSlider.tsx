import { useState, useCallback, useRef } from 'react';
import { ProfileControl } from '../../types/profiles';
import { SendControlChange, SendAfterTouch } from '../../../wailsjs/go/main/App';

interface CCSliderProps {
  control: ProfileControl;
  disabled?: boolean;
  onSend?: (type: string, channel: number, number: number, value: number) => void;
}

const CCSlider: React.FC<CCSliderProps> = ({ control, disabled = false, onSend }) => {
  const [value, setValue] = useState(control.defaultValue);
  const lastSendTime = useRef(0);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled) return;
    const newValue = parseInt(e.target.value, 10);
    setValue(newValue);

    const now = Date.now();
    if (now - lastSendTime.current < 30) return;
    lastSendTime.current = now;

    const send = control.controlType === 'ChannelPressure'
      ? SendAfterTouch(control.channel, newValue).then(() => onSend?.('ChannelPressure', control.channel, -1, newValue))
      : SendControlChange(control.channel, control.number, newValue).then(() => onSend?.('ControlChange', control.channel, control.number, newValue));

    send.catch(console.error);
  }, [control, disabled, onSend]);

  const isChannelPressure = control.controlType === 'ChannelPressure';
  const max = isChannelPressure ? 127 : (control.maxValue <= 127 ? 127 : control.maxValue);

  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-xxs text-base-content/60 truncate w-full text-center" title={control.name}>
        {control.name}
      </span>
      <div className="flex flex-col items-center h-24 justify-center">
        <input
          type="range"
          min={0}
          max={max}
          value={value}
          onChange={handleChange}
          disabled={disabled}
          className="range range-xs range-primary"
          style={{
            writingMode: 'vertical-lr',
            direction: 'rtl',
            height: '80px',
            width: '24px',
          }}
        />
      </div>
      <span className="text-xxs text-base-content/40 font-mono">{value}</span>
      <span className="text-xxs text-base-content/40">Ch {control.channel}</span>
    </div>
  );
};

export default CCSlider;
