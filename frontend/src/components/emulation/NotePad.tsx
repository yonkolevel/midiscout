import { useState, useCallback, useEffect, useRef } from 'react';
import { ReleaseNote } from '../../hooks/useNoteReleases';
import { ProfileControl } from '../../types/profiles';
import { BeginHeldNote } from '../../../wailsjs/go/main/App';

interface NotePadProps {
  releaseNote: ReleaseNote;
  outputRoute: string;
  control: ProfileControl;
  disabled?: boolean;
  onSend?: (type: string, channel: number, note: number, velocity: number) => void;
}

const NotePad: React.FC<NotePadProps> = ({ releaseNote, outputRoute, control, disabled = false, onSend }) => {
  const [pressed, setPressed] = useState(false);
  const [error, setError] = useState('');
  // Ownership is synchronous: a release can arrive before Wails acknowledges NoteOn.
  const owned = useRef<{ release: () => void } | null>(null);
  const release = useCallback(() => {
    owned.current?.release();
    owned.current = null;
    setPressed(false);
  }, []);
  const press = () => {
    if (disabled || !outputRoute || owned.current) return;
    setError('');
    setPressed(true);
    const { channel, number, defaultValue } = control;
    let released = false;
    const sent = BeginHeldNote(outputRoute, channel, number, defaultValue);
    const note = { release: () => {
      if (released) return;
      released = true;
      // Only release this note after its own successful admission, not a new profile's note.
      void sent.then(async (token) => {
        if (await releaseNote(token, channel, number)) onSend?.('NoteOff', channel, number, 0);
      }, () => {});
    } };
    owned.current = note;
    void sent.then(() => onSend?.('NoteOn', channel, number, defaultValue), (cause) => {
      if (owned.current === note) { owned.current = null; setPressed(false); }
      setError(`NoteOn failed: ${String(cause)}`);
    });
  };
  useEffect(() => {
    window.addEventListener('blur', release);
    return () => { window.removeEventListener('blur', release); release(); };
  }, [release, control.channel, control.number, outputRoute]);
  useEffect(() => { if (disabled) release(); }, [disabled, release]);

  return (
    <div className="flex flex-col items-center gap-1">
      <button
        className={`w-full h-16 rounded-lg border-2 transition-all text-xs font-medium select-none touch-none
          ${pressed ? 'bg-success/30 border-success text-success' : 'bg-base-200 border-subtle hover:border-base-content/30 text-base-content/70'}
          ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        disabled={disabled}
        aria-pressed={pressed}
        onPointerDown={(event) => {
          if (event.button !== undefined && event.button !== 0) return;
          event.currentTarget.setPointerCapture?.(event.pointerId);
          press();
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onKeyDown={(event) => {
          if (event.key === ' ' || event.key === 'Enter') {
            event.preventDefault();
            if (!event.repeat) press();
          }
        }}
        onKeyUp={(event) => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); release(); } }}
        onBlur={release}
      >
        {control.name}
      </button>
      <span className="text-xxs text-base-content/40">Ch {control.channel}</span>
      {error && <p role="alert" className="text-xs text-error">{error}</p>}
    </div>
  );
};

export default NotePad;
