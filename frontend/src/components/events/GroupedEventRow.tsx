import React, { useState, memo } from 'react';
import { GroupedEvent } from '../../types/events';
import { EventSparkline } from './EventSparkline';
import { EventHeatBar } from './EventHeatBar';
import { midiNoteToName, getCCName } from '../../utils/midiNames';

interface GroupedEventRowProps {
  onInspect: () => void;
  event: GroupedEvent;
  isSelected: boolean;
  rowProps: React.HTMLAttributes<HTMLTableRowElement> & { ref: (row: HTMLTableRowElement | null) => void };
}

const formatDuration = (ms: number): string => {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(2)}s`;
  return `${(ms / 60000).toFixed(1)}m`;
};

const getEventColor = (eventType: string): string => {
  switch (eventType) {
    case 'Note':
      return 'rgb(var(--signal-note))';
    case 'ControlChange':
      return 'rgb(var(--signal-cc))';
    case 'PitchBend':
      return 'rgb(var(--signal-pitch))';
    case 'ChannelPressure':
      return 'rgb(var(--signal-pressure))';
    default:
      return 'rgb(var(--muted))';
  }
};

const getEventBgClass = (eventType: string): string => {
  switch (eventType) {
    case 'Note':
      return 'bg-signal-note/10';
    case 'ControlChange':
      return 'bg-signal-cc/10';
    case 'PitchBend':
      return 'bg-signal-pitch/10';
    case 'ChannelPressure':
      return 'bg-signal-pressure/10';
    default:
      return 'bg-base-200';
  }
};

const getEventTextClass = (eventType: string): string => {
  switch (eventType) {
    case 'Note':
      return 'text-signal-note';
    case 'ControlChange':
      return 'text-signal-cc';
    case 'PitchBend':
      return 'text-signal-pitch';
    case 'ChannelPressure':
      return 'text-signal-pressure';
    default:
      return 'text-base-content';
  }
};

export const GroupedEventRow: React.FC<GroupedEventRowProps> = memo(
  ({ event, isSelected, rowProps, onInspect }) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const isActive = event.state === 'active';
    const messageCount = event.messageCount ?? event.messageIds.length;

    const getEventLabel = (): string => {
      switch (event.eventType) {
        case 'Note':
          return event.note !== undefined ? midiNoteToName(event.note) : 'Note';
        case 'ControlChange':
          return event.ccNumber !== undefined ? getCCName(event.ccNumber) : 'CC';
        case 'PitchBend':
          return 'Pitch Bend';
        case 'ChannelPressure':
          return 'Ch. Pressure';
        default:
          return event.eventType;
      }
    };

    const getValueDisplay = (): string => {
      if (event.eventType === 'Note') {
        const start = `Vel ${event.startValue}`;
        const end = event.endValue !== undefined ? ` → ${event.endValue}` : '';
        return start + end;
      }
      return `${event.minValue} - ${event.peakValue}`;
    };

    const color = getEventColor(event.eventType);

    return (
      <>
        <tr
          {...rowProps}
          className={`cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2 transition-colors hover:bg-base-200/50 ${
            isSelected ? 'bg-primary/20' : ''
          } ${isActive ? getEventBgClass(event.eventType) : ''}`}
        >
          {/* Status indicator */}
          <td className="w-8 px-2">
            <span
              className={`inline-block w-2 h-2 rounded-full ${
                isActive ? 'animate-pulse' : ''
              }`}
              style={{ backgroundColor: color }}
            />
          </td>

          {/* Event type and label */}
          <td className="px-2 py-1">
            <div className="flex items-center gap-2">
              <span className={`font-medium text-sm ${getEventTextClass(event.eventType)}`}>
                {event.eventType}
              </span>
              <span className="text-muted text-xs">{getEventLabel()}</span>
            </div>
          </td>

          {/* Channel */}
          <td className="px-2 py-1 text-center text-sm text-base-content/80 w-16">
            {event.channel}
          </td>

          {/* Visualization - Heat bar + Sparkline */}
          <td className="px-2 py-1">
            <div className="flex flex-col gap-0.5">
              <EventHeatBar
                dataPoints={event.dataPoints}
                peakValue={event.peakValue}
                width={100}
                height={3}
              />
              <EventSparkline
                dataPoints={event.dataPoints}
                width={100}
                height={18}
                color={color}
              />
            </div>
          </td>

          {/* Duration */}
          <td className="px-2 py-1 font-mono text-xs text-muted w-20 text-right">
            {isActive ? (
              <span className="text-signal-note">{formatDuration(event.duration)}+</span>
            ) : (
              formatDuration(event.duration)
            )}
          </td>

          {/* Value range */}
          <td className="px-2 py-1 font-mono text-xs w-24 text-right">{getValueDisplay()}</td>

          {/* Message count */}
          <td className="px-2 py-1 text-xs text-muted w-16 text-center">
            {messageCount}
          </td>

          {/* Expand toggle */}
          <td className="w-8 px-2">
            <button
              aria-label={isExpanded ? 'Collapse event details' : 'Expand event details'}
              aria-expanded={isExpanded}
              aria-controls={`event-details-${event.id}`}
              className="p-1 hover:bg-base-300 rounded transition-colors"
              onClick={(e) => {
                e.stopPropagation();
                onInspect();
                setIsExpanded(!isExpanded);
              }}
            >
              <svg
                className={`w-4 h-4 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
          </td>
        </tr>

        {/* Expanded row showing individual message IDs */}
        {isExpanded && (
          <tr className="bg-base-200/30">
            <td colSpan={8} className="p-0">
              <div id={`event-details-${event.id}`} className="px-4 py-2 pl-10 text-xs">
                <div className="text-muted mb-1">
                  {messageCount} message{messageCount !== 1 ? 's' : ''}
                  {event.membersComplete === false && ` · ${event.messageIds.length} correlation IDs available`}
                </div>
                <div className="flex flex-wrap gap-1">
                  {event.messageIds.slice(0, 20).map((id) => (
                    <span key={id} className="px-1.5 py-0.5 bg-base-300 rounded text-xs font-mono">
                      #{id}
                    </span>
                  ))}
                  {event.messageIds.length > 20 && (
                    <span className="px-1.5 py-0.5 text-muted">
                      +{event.messageIds.length - 20} more
                    </span>
                  )}
                </div>
                <div className="mt-2 text-muted">
                  <span className="mr-4">Device: {event.deviceId}</span>
                  <span className="mr-4">Start: {event.startTime}ms</span>
                  {event.endTime && <span>End: {event.endTime}ms</span>}
                </div>
              </div>
            </td>
          </tr>
        )}
      </>
    );
  }
);

GroupedEventRow.displayName = 'GroupedEventRow';

export default GroupedEventRow;
