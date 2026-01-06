import * as React from 'react';
import { useState, useCallback } from 'react';
import { MIDIMessage, MessageType } from '../types';
import DecodedView from './detail/DecodedView';
import RawView from './detail/RawView';
import ResizeHandle from './detail/ResizeHandle';

interface DetailPanelProps {
  message: MIDIMessage | null;
  height: number;
  onHeightChange: (height: number) => void;
  onClose: () => void;
}

type Tab = 'decoded' | 'raw';

const ColorsByNoteType: Record<MessageType, string> = {
  // Channel Voice Messages
  NoteOn: 'bg-success',
  NoteOff: 'bg-success',
  ControlChange: 'bg-primary',
  ProgramChange: 'bg-accent',
  PitchBend: 'bg-secondary',
  Aftertouch: 'bg-secondary',
  ChannelPressure: 'bg-secondary',
  // System Exclusive
  SysEx: 'bg-info',
  // System Common
  SongPosition: 'bg-warning',
  SongSelect: 'bg-warning',
  TuneRequest: 'bg-warning',
  QuarterFrame: 'bg-warning',
  // System Real-Time
  TimingClock: 'bg-base-content/40',
  Start: 'bg-success',
  Continue: 'bg-success',
  Stop: 'bg-error',
  ActiveSensing: 'bg-base-content/30',
  Reset: 'bg-error',
};

const ChevronDownIcon = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

const DetailPanel: React.FC<DetailPanelProps> = ({
  message,
  height,
  onHeightChange,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<Tab>('decoded');
  const minHeight = 150;
  const maxHeight = 500;

  const handleResize = useCallback(
    (delta: number) => {
      const newHeight = Math.min(maxHeight, Math.max(minHeight, height + delta));
      onHeightChange(newHeight);
    },
    [height, onHeightChange]
  );

  if (!message) {
    return null;
  }

  return (
    <div className="flex flex-col border-t border-subtle bg-base-100" style={{ height }}>
      <ResizeHandle onResize={handleResize} />

      {/* Header */}
      <div className="panel-header">
        <div className="flex items-center gap-3">
          <span className={`status-dot-lg ${ColorsByNoteType[message.Type]}`} />
          <div className="tab-container">
            <button
              className={`tab-pill ${activeTab === 'decoded' ? 'tab-pill-active' : 'tab-pill-inactive'}`}
              onClick={() => setActiveTab('decoded')}
            >
              Decoded
            </button>
            <button
              className={`tab-pill ${activeTab === 'raw' ? 'tab-pill-active' : 'tab-pill-inactive'}`}
              onClick={() => setActiveTab('raw')}
            >
              Raw
            </button>
          </div>
        </div>
        <button
          className="p-1 hover:bg-subtle rounded transition-colors"
          onClick={onClose}
          title="Close panel"
        >
          <ChevronDownIcon />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto">
        {activeTab === 'decoded' ? (
          <DecodedView message={message} />
        ) : (
          <RawView message={message} />
        )}
      </div>
    </div>
  );
};

export default DetailPanel;
