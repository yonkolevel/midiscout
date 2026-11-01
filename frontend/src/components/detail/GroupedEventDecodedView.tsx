import React from 'react';
import { GroupedEvent } from '../../types/events';
import { midiNoteToName, getCCName, formatPitchBend } from '../../utils/midiNames';
import { EventSparkline } from '../events/EventSparkline';
import CopyButton from './CopyButton';
import { EventHeatBar } from '../events/EventHeatBar';

interface GroupedEventDecodedViewProps {
  event: GroupedEvent;
}

const formatDuration = (ms: number): string => {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(3)}s`;
  return `${(ms / 60000).toFixed(2)}m`;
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

const GroupedEventDecodedView: React.FC<GroupedEventDecodedViewProps> = ({ event }) => {
  const color = getEventColor(event.eventType);
  const messageCount = event.messageCount ?? event.messageIds.length;

  const getEventTitle = (): string => {
    switch (event.eventType) {
      case 'Note':
        return event.note !== undefined ? `Note: ${midiNoteToName(event.note)}` : 'Note Event';
      case 'ControlChange':
        return event.ccNumber !== undefined ? `CC: ${getCCName(event.ccNumber)}` : 'Control Change';
      case 'PitchBend':
        return 'Pitch Bend';
      case 'ChannelPressure':
        return 'Channel Pressure';
      default:
        return event.eventType;
    }
  };

  const getValueLabel = (): string => {
    switch (event.eventType) {
      case 'Note':
        return 'Velocity';
      case 'ControlChange':
        return 'CC Value';
      case 'PitchBend':
        return 'Bend';
      case 'ChannelPressure':
        return 'Pressure';
      default:
        return 'Value';
    }
  };

  const formatValue = (value: number): string => {
    if (event.eventType === 'PitchBend') {
      return formatPitchBend(value);
    }
    return value.toString();
  };

  const currentValue = event.endValue ?? event.dataPoints[event.dataPoints.length - 1]?.value ?? event.startValue;

  return (
    <div className="p-4 space-y-4">
      {/* Title and basic info */}
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-lg font-medium">{getEventTitle()}
            {event.eventType === 'Note' && event.note !== undefined && <CopyButton value={midiNoteToName(event.note)} subject="note" />}
          </h3>
          <div className="text-sm text-muted mt-1">
            Device: {event.deviceId} | Channel: {event.channel}
          </div>
        </div>
        <div className="text-right">
          <div className="text-lg font-mono">{formatDuration(event.duration)}</div>
          <div className="text-xs text-muted">
            {messageCount} message{messageCount !== 1 ? 's' : ''}
          </div>
        </div>
      </div>

      {/* Visualization */}
      <div className="bg-base-200 rounded-lg p-4">
        <div className="mb-2">
          <EventHeatBar
            dataPoints={event.dataPoints}
            peakValue={event.peakValue}
            width={400}
            height={8}
          />
        </div>
        <EventSparkline
          dataPoints={event.dataPoints}
          width={400}
          height={80}
          color={color}
          showArea={true}
        />
        <div className="flex justify-between text-xs text-muted mt-1">
          <span>0ms</span>
          <span>{formatDuration(event.duration)}</span>
        </div>
      </div>

      <div className="text-sm">
        {event.state === 'active' ? 'Current' : 'Final'} {getValueLabel()}: <span className="font-mono">{formatValue(currentValue)}</span>
        <CopyButton value={formatValue(currentValue)} subject="value" />
      </div>

      {/* Value statistics */}
      <div className="grid grid-cols-4 gap-4">
        <div className="bg-base-200 rounded-lg p-3">
          <div className="text-xs text-muted mb-1">Start {getValueLabel()}</div>
          <div className="text-xl font-mono">{formatValue(event.startValue)}</div>
        </div>
        <div className="bg-base-200 rounded-lg p-3">
          <div className="text-xs text-muted mb-1">End {getValueLabel()}</div>
          <div className="text-xl font-mono">
            {event.endValue !== undefined ? formatValue(event.endValue) : '-'}
          </div>
        </div>
        <div className="bg-base-200 rounded-lg p-3">
          <div className="text-xs text-muted mb-1">Peak</div>
          <div className="text-xl font-mono">{formatValue(event.peakValue)}</div>
        </div>
        <div className="bg-base-200 rounded-lg p-3">
          <div className="text-xs text-muted mb-1">Min</div>
          <div className="text-xl font-mono">{formatValue(event.minValue)}</div>
        </div>
      </div>

      {/* Timing information */}
      <div className="bg-base-200 rounded-lg p-3">
        <div className="text-xs text-muted mb-2">Timing</div>
        <div className="grid grid-cols-3 gap-4 text-sm">
          <div>
            <span className="text-muted">Start: </span>
            <span className="font-mono">{event.startTime}ms</span>
          </div>
          <div>
            <span className="text-muted">End: </span>
            <span className="font-mono">{event.endTime !== null ? `${event.endTime}ms` : 'Active'}</span>
          </div>
          <div>
            <span className="text-muted">Duration: </span>
            <span className="font-mono">{formatDuration(event.duration)}</span>
          </div>
        </div>
      </div>

      {event.samplesComplete === false && <p className="text-xs text-muted">Visual samples reduced; endpoints and extrema retained.</p>}
      {event.membersComplete === false && <p className="text-xs text-muted">Available correlation IDs: {event.messageIds.length} of {messageCount}.</p>}

      {/* Data points summary */}
      <div className="bg-base-200 rounded-lg p-3">
        <div className="text-xs text-muted mb-2">
          Data Points ({event.dataPoints.length})
        </div>
        <div className="max-h-32 overflow-auto">
          <div className="flex flex-wrap gap-1">
            {event.dataPoints.slice(0, 50).map((point, idx) => (
              <span
                key={idx}
                className="text-xs font-mono px-1.5 py-0.5 bg-base-300 rounded"
                title={`Time: ${point.timestamp}ms`}
              >
                {formatValue(point.value)}
              </span>
            ))}
            {event.dataPoints.length > 50 && (
              <span className="text-xs text-muted px-1.5 py-0.5">
                +{event.dataPoints.length - 50} more
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Message IDs */}
      <div className="bg-base-200 rounded-lg p-3">
        <div className="text-xs text-muted mb-2">Related Message IDs</div>
        <div className="flex flex-wrap gap-1">
          {event.messageIds.slice(0, 30).map((id) => (
            <span key={id} className="text-xs font-mono px-1.5 py-0.5 bg-base-300 rounded">
              #{id}
            </span>
          ))}
          {event.messageIds.length > 30 && (
            <span className="text-xs text-muted px-1.5 py-0.5">
              +{event.messageIds.length - 30} more
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export default GroupedEventDecodedView;
