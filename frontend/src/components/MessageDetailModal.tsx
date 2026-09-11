import * as React from 'react';
import { MIDIMessage, MessageType } from '../types';
import XmarkFill from './icons/XmarkFill';
import CircleFill from './icons/Circle';

interface IMessageDetailModalProps {
  message: MIDIMessage | null;
  onClose: () => void;
}

const ColorsByNoteType: Record<MessageType, string> = {
  // Channel Voice Messages
  NoteOn: 'text-signal-note',
  NoteOff: 'text-signal-note',
  ControlChange: 'text-signal-cc',
  ProgramChange: 'text-signal-pressure',
  PitchBend: 'text-signal-pitch',
  Aftertouch: 'text-signal-pressure',
  ChannelPressure: 'text-signal-pressure',
  // System Exclusive
  SysEx: 'text-signal-system',
  // System Common
  SongPosition: 'text-signal-system',
  SongSelect: 'text-signal-system',
  TuneRequest: 'text-signal-system',
  QuarterFrame: 'text-signal-system',
  // System Real-Time
  TimingClock: 'text-muted',
  Start: 'text-signal-note',
  Continue: 'text-signal-note',
  Stop: 'text-error',
  ActiveSensing: 'text-muted',
  Reset: 'text-error',
};

const MessageDetailModal: React.FunctionComponent<IMessageDetailModalProps> = ({
  message,
  onClose,
}) => {
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && message) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [message, onClose]);

  if (!message) return null;

  return (
    <dialog id='message_detail_modal' className='modal modal-open'>
      <div className='modal-box'>
        <div className='flex items-center justify-between mb-4'>
          <h3 className='font-bold text-lg flex items-center gap-2'>
            <CircleFill className={ColorsByNoteType[message.Type]} />
            Message Details
          </h3>
          <button className='btn btn-ghost btn-sm' onClick={onClose}>
            <XmarkFill />
          </button>
        </div>

        <div className='space-y-3'>
          <div className='flex justify-between border-b border-base-300 pb-2'>
            <span className='text-muted'>ID</span>
            <span className='font-mono'>{message.ID}</span>
          </div>

          <div className='flex justify-between border-b border-base-300 pb-2'>
            <span className='text-muted'>Type</span>
            <span className={`font-semibold ${ColorsByNoteType[message.Type]}`}>
              {message.Type}
            </span>
          </div>

          <div className='flex justify-between border-b border-base-300 pb-2'>
            <span className='text-muted'>Channel</span>
            <span className='font-mono'>{message.Channel}</span>
          </div>

          <div className='flex justify-between border-b border-base-300 pb-2'>
            <span className='text-muted'>Device ID</span>
            <span className='font-mono text-sm truncate max-w-[200px]'>
              {message.DeviceID}
            </span>
          </div>

          <div className='flex justify-between border-b border-base-300 pb-2'>
            <span className='text-muted'>Note</span>
            <span className='font-mono'>{message.Note}</span>
          </div>

          <div className='flex justify-between pb-2'>
            <span className='text-muted'>Velocity</span>
            <span className='font-mono'>{message.Velocity}</span>
          </div>
        </div>

        <div className='modal-action'>
          <button className='btn btn-primary' onClick={onClose}>
            Close
          </button>
        </div>
      </div>
      <form method='dialog' className='modal-backdrop'>
        <button onClick={onClose}>close</button>
      </form>
    </dialog>
  );
};

export default MessageDetailModal;
