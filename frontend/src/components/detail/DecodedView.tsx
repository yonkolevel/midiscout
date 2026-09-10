import * as React from 'react';
import { MIDIMessage, MessageType } from '../../types';
import {
  midiNoteToName,
  velocityToPercent,
  getCCName,
  getMessageDescription,
  formatPitchBend,
  formatSongPosition,
  formatMTC,
  toHex,
} from '../../utils/midiNames';
import CopyButton from './CopyButton';
import { decodeSysEx } from '../../utils/sysexDecoder';

interface DecodedViewProps {
  message: MIDIMessage;
}

const InfoRow: React.FC<{ label: string; value: React.ReactNode }> = ({
  label,
  value,
}) => (
  <div className="flex items-baseline gap-4 py-1.5">
    <span className="text-xs text-base-content/50 w-24 flex-shrink-0">{label}</span>
    <span className="text-sm">{value}</span>
  </div>
);

const VelocityBar: React.FC<{ velocity: number }> = ({ velocity }) => {
  const percent = velocityToPercent(velocity);
  return (
    <div className="flex items-center gap-2">
      <div className="w-24 h-2 bg-base-200 rounded-full overflow-hidden">
        <div
          className="h-full bg-primary rounded-full transition-all"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="text-xs text-base-content/60">{velocity} ({percent}%)</span>
      <CopyButton value={String(velocity)} subject="value" />
    </div>
  );
};

const DecodedView: React.FC<DecodedViewProps> = ({ message }) => {
  const isSystemMessage = message.Channel === 0;

  const renderTypeSpecificInfo = () => {
    switch (message.Type) {
      case MessageType.NoteOn:
      case MessageType.NoteOff:
        return (
          <>
            <InfoRow
              label="Note"
              value={
                <span className="font-mono">
                  {midiNoteToName(message.Note)} ({message.Note})
                  <CopyButton value={`${midiNoteToName(message.Note)} (${message.Note})`} subject="note" />
                </span>
              }
            />
            <InfoRow
              label="Velocity"
              value={<VelocityBar velocity={message.Velocity || 0} />}
            />
          </>
        );

      case MessageType.ControlChange:
        return (
          <>
            <InfoRow
              label="Controller"
              value={
                <span>
                  <span className="font-mono">{message.Note}</span>
                  <span className="text-base-content/50 ml-2">
                    ({getCCName(message.Note)})
                  </span>
                </span>
              }
            />
            <InfoRow
              label="Value"
              value={<VelocityBar velocity={message.Velocity || 0} />}
            />
          </>
        );

      case MessageType.ProgramChange:
        return (
          <InfoRow
            label="Program"
            value={<span className="font-mono">{message.Note}<CopyButton value={String(message.Note)} subject="value" /></span>}
          />
        );

      case MessageType.PitchBend:
        return (
          <>
            <InfoRow
              label="Bend Value"
              value={
                <span className="font-mono">
                  {formatPitchBend(message.Value ?? 8192)} ({message.Value ?? 0})
                  <CopyButton value={String(message.Value ?? 0)} subject="value" />
                </span>
              }
            />
          </>
        );

      case MessageType.Aftertouch:
        return (
          <>
            <InfoRow
              label="Note"
              value={
                <span className="font-mono">
                  {midiNoteToName(message.Note)} ({message.Note})
                  <CopyButton value={`${midiNoteToName(message.Note)} (${message.Note})`} subject="note" />
                </span>
              }
            />
            <InfoRow
              label="Pressure"
              value={<VelocityBar velocity={message.Velocity || 0} />}
            />
          </>
        );

      case MessageType.ChannelPressure:
        return (
          <InfoRow
            label="Pressure"
            value={<VelocityBar velocity={message.Velocity || 0} />}
          />
        );

      case MessageType.SysEx: {
        const decoded = decodeSysEx(message.Data);
        return (
          <>
            <InfoRow
              label="Manufacturer"
              value={
                <span>
                  <span className="font-medium">{decoded.manufacturer}</span>
                  <span className="text-base-content/50 ml-2 font-mono text-xs">
                    ({decoded.manufacturerId})
                  </span>
                </span>
              }
            />
            {decoded.deviceId !== undefined && (
              <InfoRow
                label="Device ID"
                value={<span className="font-mono">{decoded.deviceId}</span>}
              />
            )}
            <InfoRow
              label="Message"
              value={
                <span>
                  <span className="font-medium">{decoded.messageType}</span>
                  {decoded.messageCategory === 'universal' && (
                    <span className="ml-2 px-1.5 py-0.5 text-xs bg-primary/10 text-primary rounded">
                      Universal
                    </span>
                  )}
                </span>
              }
            />
            {decoded.details && decoded.details.map((detail, i) => (
              <InfoRow
                key={i}
                label={detail.label}
                value={<span className="font-mono text-sm">{detail.value}</span>}
              />
            ))}
            <InfoRow
              label="Raw Data"
              value={
                <div className="font-mono text-xs text-base-content/70">
                  {message.Data
                    ? `${message.Data.length} bytes: ${message.Data.slice(0, 12).map((b) => toHex(b)).join(' ')}${message.Data.length > 12 ? '...' : ''}`
                    : 'No data'}
                </div>
              }
            />
          </>
        );
      }

      case MessageType.SongPosition:
        return (
          <InfoRow
            label="Position"
            value={
              <span className="font-mono">
                {formatSongPosition(message.Value ?? 0)} ({message.Value ?? 0} beats)
                <CopyButton value={String(message.Value ?? 0)} subject="value" />
              </span>
            }
          />
        );

      case MessageType.SongSelect:
        return (
          <InfoRow
            label="Song"
            value={<span className="font-mono">{message.Note}<CopyButton value={String(message.Note)} subject="value" /></span>}
          />
        );

      case MessageType.QuarterFrame:
        return (
          <InfoRow
            label="MTC Data"
            value={
              <span className="font-mono">
                {formatMTC(message.Value ?? 0)}
                <CopyButton value={formatMTC(message.Value ?? 0)} subject="value" />
              </span>
            }
          />
        );

      case MessageType.TimingClock:
      case MessageType.Start:
      case MessageType.Continue:
      case MessageType.Stop:
      case MessageType.ActiveSensing:
      case MessageType.Reset:
      case MessageType.TuneRequest:
        // These messages have no additional data
        return null;

      default:
        return message.Note ? (
          <InfoRow
            label="Data"
            value={<span className="font-mono">{message.Note}<CopyButton value={String(message.Note)} subject="value" /></span>}
          />
        ) : null;
    }
  };

  return (
    <div className="p-4 space-y-1">
      <InfoRow
        label="Type"
        value={
          <div>
            <span className="font-medium">{message.Type}</span>
            <p className="text-xs text-base-content/50 mt-0.5">
              {getMessageDescription(message.Type)}
            </p>
          </div>
        }
      />
      {!isSystemMessage && (
        <InfoRow
          label="Channel"
          value={<span className="font-mono">{message.Channel}</span>}
        />
      )}
      {renderTypeSpecificInfo()}
      <InfoRow
        label="Device"
        value={
          <span className="text-xs text-base-content/70">{message.DeviceID}</span>
        }
      />
      {message.Timestamp !== undefined && (
        <InfoRow
          label="Timestamp"
          value={
            <span className="text-xs text-base-content/60 font-mono">
              {message.Timestamp}ms
            </span>
          }
        />
      )}
    </div>
  );
};

export default DecodedView;
