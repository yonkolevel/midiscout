import { useState, useCallback } from 'react';
import { ProfileControl } from '../../types/profiles';
import { SendNoteOn, SendNoteOff } from '../../../wailsjs/go/main/App';

interface NotePadProps {
  control: ProfileControl;
  disabled?: boolean;
  onSend?: (type: string, channel: number, note: number, velocity: number) => void;
}

const NotePad: React.FC<NotePadProps> = ({ control, disabled = false, onSend }) => {
  const [pressed, setPressed] = useState(false);

  const handlePress = useCallback(async () => {
    if (disabled) return;
    setPressed(true);
    try {
      await SendNoteOn(control.channel, control.number, control.defaultValue);
      onSend?.('NoteOn', control.channel, control.number, control.defaultValue);
    } catch (error) {
      console.error(error);
      setPressed(false);
    }
  }, [control, disabled, onSend]);

  const handleRelease = useCallback(async () => {
    if (disabled || !pressed) return;
    setPressed(false);
    try {
      await SendNoteOff(control.channel, control.number);
      onSend?.('NoteOff', control.channel, control.number, 0);
    } catch (error) {
      console.error(error);
    }
  }, [control, disabled, pressed, onSend]);

  return (
    <div className="flex flex-col items-center gap-1">
      <button
        className={`w-full h-16 rounded-lg border-2 transition-all text-xs font-medium select-none
          ${pressed
            ? 'bg-success/30 border-success text-success shadow-[0_0_8px_rgba(0,255,100,0.3)]'
            : 'bg-base-200 border-subtle hover:border-base-content/30 text-base-content/70'
          }
          ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        disabled={disabled}
        onMouseDown={handlePress}
        onMouseUp={handleRelease}
        onMouseLeave={handleRelease}
        onTouchStart={handlePress}
        onTouchEnd={handleRelease}
      >
        {control.name}
      </button>
      <span className="text-xxs text-base-content/40">Ch {control.channel}</span>
    </div>
  );
};

export default NotePad;
