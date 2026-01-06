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
  NoteOn: 'text-green',
  NoteOff: 'text-green',
  ControlChange: 'text-orange',
  ProgramChange: 'text-pink',
  PitchBend: 'text-blue',
  Aftertouch: 'text-blue',
  ChannelPressure: 'text-blue',
  // System Exclusive
  SysEx: 'text-purple',
  // System Common
  SongPosition: 'text-yellow',
  SongSelect: 'text-yellow',
  TuneRequest: 'text-yellow',
  QuarterFrame: 'text-yellow',
  // System Real-Time
  TimingClock: 'text-base-content/60',
  Start: 'text-green',
  Continue: 'text-green',
  Stop: 'text-red',
  ActiveSensing: 'text-base-content/40',
  Reset: 'text-red',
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
            <span className='text-base-content/60'>ID</span>
            <span className='font-mono'>{message.ID}</span>
          </div>

          <div className='flex justify-between border-b border-base-300 pb-2'>
            <span className='text-base-content/60'>Type</span>
            <span className={`font-semibold ${ColorsByNoteType[message.Type]}`}>
              {message.Type}
            </span>
          </div>

          <div className='flex justify-between border-b border-base-300 pb-2'>
            <span className='text-base-content/60'>Channel</span>
            <span className='font-mono'>{message.Channel}</span>
          </div>

          <div className='flex justify-between border-b border-base-300 pb-2'>
            <span className='text-base-content/60'>Device ID</span>
            <span className='font-mono text-sm truncate max-w-[200px]'>
              {message.DeviceID}
            </span>
          </div>

          <div className='flex justify-between border-b border-base-300 pb-2'>
            <span className='text-base-content/60'>Note</span>
            <span className='font-mono'>{message.Note}</span>
          </div>

          <div className='flex justify-between pb-2'>
            <span className='text-base-content/60'>Velocity</span>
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
