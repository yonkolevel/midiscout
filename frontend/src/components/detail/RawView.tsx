import * as React from 'react';
import { MIDIMessage } from '../../types';
import CopyButton from './CopyButton';
import { toHex, toBinary } from '../../utils/midiNames';

interface RawViewProps {
  message: MIDIMessage;
}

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
  if (!message.ExactHex) {
    return <p role="status" className="p-4">Original packet unavailable. Exact bytes cannot be displayed or copied.</p>;
  }
  const bytes = message.ExactHex.split(' ').map((hex) => parseInt(hex, 16));

  return (
    <div className="p-4">
      {/* Full message hex display */}
      <div className="mb-4 p-3 bg-base-200 rounded-lg">
        <div className="text-xs text-base-content/50 mb-1">Raw MIDI Bytes</div>
        <div className="font-mono text-lg tracking-wider text-primary">
          {message.ExactHex}
        </div>
      </div>

      <CopyButton value={message.ExactHex} subject="raw bytes" />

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
          {bytes.map((byte, i) => (
            <DataRow
              key={i}
              label={i === 0 ? 'Status' : `Byte ${i + 1}`}
              hex={toHex(byte)}
              binary={toBinary(byte)}
              decimal={byte}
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
