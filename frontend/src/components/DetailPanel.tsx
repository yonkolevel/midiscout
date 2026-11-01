import * as React from 'react';
import { useState, useCallback, useRef } from 'react';
import { MIDIMessage, MessageType } from '../types';
import { GroupedEvent, EventType } from '../types/events';
import DecodedView from './detail/DecodedView';
import RawView from './detail/RawView';
import ResizeHandle from './detail/ResizeHandle';
import GroupedEventDecodedView from './detail/GroupedEventDecodedView';

interface DetailPanelProps {
  message?: MIDIMessage | null;
  event?: GroupedEvent | null;
  unavailable?: boolean;
  height: number;
  onHeightChange: (height: number) => void;
  onClose: () => void;
}

type Tab = 'decoded' | 'raw';

const ColorsByNoteType: Record<MessageType, string> = {
  // Channel Voice Messages
  NoteOn: 'bg-signal-note',
  NoteOff: 'bg-signal-note',
  ControlChange: 'bg-signal-cc',
  ProgramChange: 'bg-signal-pressure',
  PitchBend: 'bg-signal-pitch',
  Aftertouch: 'bg-signal-pressure',
  ChannelPressure: 'bg-signal-pressure',
  // System Exclusive
  SysEx: 'bg-signal-system',
  // System Common
  SongPosition: 'bg-signal-system',
  SongSelect: 'bg-signal-system',
  TuneRequest: 'bg-signal-system',
  QuarterFrame: 'bg-signal-system',
  // System Real-Time
  TimingClock: 'bg-base-content/40',
  Start: 'bg-signal-note',
  Continue: 'bg-signal-note',
  Stop: 'bg-error',
  ActiveSensing: 'bg-base-content/30',
  Reset: 'bg-error',
};

const ColorsByEventType: Record<EventType, string> = {
  Note: 'bg-signal-note',
  ControlChange: 'bg-signal-cc',
  PitchBend: 'bg-signal-pitch',
  ChannelPressure: 'bg-signal-pressure',
};

const ChevronDownIcon = () => (
  <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <polyline points="6 9 12 15 18 9" />
  </svg>
);

const DetailPanel: React.FC<DetailPanelProps> = ({
  message,
  event,
  unavailable = false,
  height,
  onHeightChange,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<Tab>('decoded');
  const panelRef = useRef<HTMLElement>(null);
  const minHeight = 100;

  const handleResize = useCallback(
    (delta: number) => {
      const available = panelRef.current?.parentElement?.clientHeight ?? 0;
      const maxHeight = available > 0 ? Math.max(0, Math.min(500, available - 120, available * 0.55)) : 500;
      const currentHeight = panelRef.current?.clientHeight || height;
      const newHeight = Math.min(maxHeight, Math.max(minHeight, currentHeight + delta));
      onHeightChange(newHeight);
    },
    [height, onHeightChange]
  );

  // Show nothing if neither message nor event is provided
  if (!message && !event && !unavailable) {
    return null;
  }

  // Determine which color to use based on whether we have a message or event
  const statusColor = message
    ? ColorsByNoteType[message.Type]
    : event
    ? ColorsByEventType[event.eventType]
    : 'bg-base-content/40';

  // For grouped events, we don't have raw data, so hide the raw tab
  const showRawTab = !!message;

  return (
    <section ref={panelRef} aria-label="Inspector" className="flex shrink-0 min-h-0 flex-col border-t border-subtle bg-base-100" style={{ height, maxHeight: 'min(55%, calc(100% - 120px))' }}>
      <ResizeHandle onResize={handleResize} />

      {/* Header */}
      <div className="panel-header">
        <div className="flex items-center gap-3">
          <span className={`status-dot-lg ${statusColor}`} />
          <div className="tab-container">
            <button
              className={`tab-pill ${activeTab === 'decoded' ? 'tab-pill-active' : 'tab-pill-inactive'}`}
              onClick={() => setActiveTab('decoded')}
            >
              {unavailable ? 'Entry unavailable' : event ? 'Event Details' : 'Decoded'}
            </button>
            {showRawTab && (
              <button
                className={`tab-pill ${activeTab === 'raw' ? 'tab-pill-active' : 'tab-pill-inactive'}`}
                onClick={() => setActiveTab('raw')}
              >
                Raw
              </button>
            )}
          </div>
          {event && (
            <span className={`text-xs px-2 py-0.5 rounded ${event.state === 'active' ? 'bg-success/20 text-success' : 'bg-base-300'}`}>
              {event.state === 'active' ? 'Active' : 'Completed'}
            </span>
          )}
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
        {unavailable ? (
          <p role="status" className="p-4">This entry is no longer retained.</p>
        ) : message ? (
          activeTab === 'decoded' ? (
            <DecodedView message={message} />
          ) : (
            <RawView message={message} />
          )
        ) : event ? (
          <GroupedEventDecodedView event={event} />
        ) : null}
      </div>
    </section>
  );
};

export default DetailPanel;
