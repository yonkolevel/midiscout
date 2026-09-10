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
      return '#22c55e'; // green-500
    case 'ControlChange':
      return '#3b82f6'; // blue-500
    case 'PitchBend':
      return '#a855f7'; // purple-500
    case 'ChannelPressure':
      return '#ec4899'; // pink-500
    default:
      return '#6b7280'; // gray-500
  }
};

const getEventBgClass = (eventType: string): string => {
  switch (eventType) {
    case 'Note':
      return 'bg-success/10';
    case 'ControlChange':
      return 'bg-primary/10';
    case 'PitchBend':
      return 'bg-secondary/10';
    case 'ChannelPressure':
      return 'bg-accent/10';
    default:
      return 'bg-base-200';
  }
};

const getEventTextClass = (eventType: string): string => {
  switch (eventType) {
    case 'Note':
      return 'text-success';
    case 'ControlChange':
      return 'text-primary';
    case 'PitchBend':
      return 'text-secondary';
    case 'ChannelPressure':
      return 'text-accent';
    default:
      return 'text-base-content';
  }
};

export const GroupedEventRow: React.FC<GroupedEventRowProps> = memo(
  ({ event, isSelected, rowProps, onInspect }) => {
    const [isExpanded, setIsExpanded] = useState(false);
    const isActive = event.state === 'active';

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
              <span className="text-base-content/60 text-xs">{getEventLabel()}</span>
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
          <td className="px-2 py-1 font-mono text-xs text-base-content/60 w-20 text-right">
            {isActive ? (
              <span className="text-success">{formatDuration(event.duration)}+</span>
            ) : (
              formatDuration(event.duration)
            )}
          </td>

          {/* Value range */}
          <td className="px-2 py-1 font-mono text-xs w-24 text-right">{getValueDisplay()}</td>

          {/* Message count */}
          <td className="px-2 py-1 text-xs text-base-content/50 w-16 text-center">
            {event.messageIds.length}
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
                <div className="text-base-content/50 mb-1">
                  {event.messageIds.length} message{event.messageIds.length !== 1 ? 's' : ''}
                </div>
                <div className="flex flex-wrap gap-1">
                  {event.messageIds.slice(0, 20).map((id) => (
                    <span key={id} className="px-1.5 py-0.5 bg-base-300 rounded text-xs font-mono">
                      #{id}
                    </span>
                  ))}
                  {event.messageIds.length > 20 && (
                    <span className="px-1.5 py-0.5 text-base-content/50">
                      +{event.messageIds.length - 20} more
                    </span>
                  )}
                </div>
                <div className="mt-2 text-base-content/50">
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
