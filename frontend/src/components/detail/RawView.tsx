import * as React from 'react';
import { MIDIMessage, MessageType } from '../../types';
import { toHex, toBinary } from '../../utils/midiNames';

interface RawViewProps {
  message: MIDIMessage;
}

// MIDI status bytes for each message type
const STATUS_BYTES: { [key: string]: number } = {
  NoteOff: 0x80,
  NoteOn: 0x90,
  Aftertouch: 0xa0,
  ControlChange: 0xb0,
  ProgramChange: 0xc0,
  ChannelPressure: 0xd0,
  PitchBend: 0xe0,
  SysEx: 0xf0,
};

const DataRow: React.FC<{ label: string; hex: string; binary: string; decimal: number }> = ({
  label,
  hex,
  binary,
  decimal,
}) => (
  <tr className="border-b border-subtle">
    <td className="py-2 pr-4 text-xs text-base-content/50">{label}</td>
    <td className="py-2 pr-4 font-mono text-sm text-primary">{hex}</td>
    <td className="py-2 pr-4 font-mono text-xs text-base-content/70">{binary}</td>
    <td className="py-2 font-mono text-sm">{decimal}</td>
  </tr>
);

const RawView: React.FC<RawViewProps> = ({ message }) => {
  // System messages (Channel=0) don't add channel offset to status byte
  const isSystemMessage = message.Channel === 0;
  const statusByte = isSystemMessage
    ? STATUS_BYTES[message.Type] || 0xf0
    : (STATUS_BYTES[message.Type] || 0x80) + (message.Channel - 1);

  const getDataBytes = (): { label: string; value: number }[] => {
    switch (message.Type) {
      case MessageType.NoteOn:
      case MessageType.NoteOff:
      case MessageType.ControlChange:
      case MessageType.Aftertouch:
        return [
          { label: 'Data 1', value: message.Note },
          { label: 'Data 2', value: message.Velocity || 0 },
        ];
      case MessageType.ProgramChange:
      case MessageType.ChannelPressure:
        return [{ label: 'Data 1', value: message.Note }];
      case MessageType.PitchBend:
        // Pitch bend uses two 7-bit values (LSB and MSB)
        return [
          { label: 'LSB', value: message.Note & 0x7f },
          { label: 'MSB', value: (message.Note >> 7) & 0x7f },
        ];
      case MessageType.SysEx:
        // SysEx data is variable length, show all bytes from Data array
        if (message.Data && message.Data.length > 0) {
          return message.Data.map((b, i) => ({
            label: `Byte ${i + 1}`,
            value: b,
          }));
        }
        return [];
      default:
        return [{ label: 'Data', value: message.Note }];
    }
  };

  const dataBytes = getDataBytes();

  // Generate full message hex string
  const fullHex = [
    toHex(statusByte),
    ...dataBytes.map((b) => toHex(b.value)),
  ].join(' ');

  return (
    <div className="p-4">
      {/* Full message hex display */}
      <div className="mb-4 p-3 bg-base-200 rounded-lg">
        <div className="text-xs text-base-content/50 mb-1">Raw MIDI Bytes</div>
        <div className="font-mono text-lg tracking-wider text-primary">
          {fullHex}
        </div>
      </div>

      {/* Byte breakdown table */}
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-medium">
            <th className="py-2 pr-4 text-xs font-semibold text-base-content/60">Byte</th>
            <th className="py-2 pr-4 text-xs font-semibold text-base-content/60">Hex</th>
            <th className="py-2 pr-4 text-xs font-semibold text-base-content/60">Binary</th>
            <th className="py-2 text-xs font-semibold text-base-content/60">Decimal</th>
          </tr>
        </thead>
        <tbody>
          <DataRow
            label="Status"
            hex={toHex(statusByte)}
            binary={toBinary(statusByte)}
            decimal={statusByte}
          />
          {dataBytes.map((byte, i) => (
            <DataRow
              key={i}
              label={byte.label}
              hex={toHex(byte.value)}
              binary={toBinary(byte.value)}
              decimal={byte.value}
            />
          ))}
        </tbody>
      </table>

      {/* Message ID */}
      <div className="mt-4 pt-4 border-t border-subtle">
        <div className="flex items-center gap-4">
          <span className="text-xs text-base-content/50">Message ID</span>
          <span className="font-mono text-sm">{message.ID}</span>
        </div>
      </div>
    </div>
  );
};

export default RawView;
