import { useState, useCallback } from 'react';
import { ReleaseNote } from '../../hooks/useNoteReleases';
import { Profile } from '../../types/profiles';
import ControlGrid from './ControlGrid';
import EmulationLog, { LogEntry } from './EmulationLog';

interface EmulationViewProps {
  releaseNote: ReleaseNote;
  outputRoute?: string;
  onEnableOutput?: () => void;
  outputPending?: boolean;
  profile: Profile | null;
  isVirtualOutputEnabled: boolean;
}

const MAX_LOG_ENTRIES = 50;

const EmulationView: React.FC<EmulationViewProps> = ({
  releaseNote, outputRoute = '', onEnableOutput, outputPending = false,
  profile,
  isVirtualOutputEnabled,
}) => {
  const [logEntries, setLogEntries] = useState<LogEntry[]>([]);

  const handleSend = useCallback((type: string, channel: number, number: number, value: number) => {
    setLogEntries((prev) => {
      const entry: LogEntry = { type, channel, number, value, timestamp: Date.now() };
      const next = [...prev, entry];
      if (next.length > MAX_LOG_ENTRIES) {
        return next.slice(-MAX_LOG_ENTRIES);
      }
      return next;
    });
  }, []);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-auto">
      <div className="px-4 py-2 border-b border-subtle text-xs flex items-center gap-2 flex-wrap">
        {isVirtualOutputEnabled ? <span role="status">MIDI Output enabled</span> : <>
          <span>Virtual output is disabled. Enable MIDI Output to let other programs receive MIDI from MIDIScout.</span>
          <button className="btn btn-sm btn-primary" disabled={outputPending} onClick={onEnableOutput}>Enable MIDI Output</button>
        </>}
      </div>
      {!profile ? <div className="flex-1 flex items-center justify-center p-4 text-base-content/60 text-sm">Select a profile to start emulating. Record a new profile from a connected device.</div> : <>
      <div className="px-4 py-2 border-b border-subtle bg-base-200">
        <div className="text-sm font-medium">{profile.name}</div>
        {profile.description && (
          <div className="text-xs text-base-content/50">{profile.description}</div>
        )}
        <div className="text-xs text-base-content/40 mt-0.5">
          {profile.controls.length} controls &middot; {profile.deviceId}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <ControlGrid
          key={profile.id}
          releaseNote={releaseNote}
          outputRoute={outputRoute}
          controls={profile.controls}
          disabled={!isVirtualOutputEnabled || !outputRoute}
          onSend={handleSend}
        />
      </div>

      <EmulationLog entries={logEntries} />
      </>}
    </div>
  );
};

export default EmulationView;
