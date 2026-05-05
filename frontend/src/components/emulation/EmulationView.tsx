import { useState, useCallback } from 'react';
import { Profile } from '../../types/profiles';
import ControlGrid from './ControlGrid';
import EmulationLog, { LogEntry } from './EmulationLog';

interface EmulationViewProps {
  profile: Profile | null;
  isVirtualOutputEnabled: boolean;
}

const MAX_LOG_ENTRIES = 50;

const EmulationView: React.FC<EmulationViewProps> = ({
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

  if (!profile) {
    return (
      <div className="flex-1 flex items-center justify-center text-base-content/40">
        <div className="text-center">
          <div className="text-4xl mb-2">🎛</div>
          <div className="text-sm">Select a profile to start emulating</div>
          <div className="text-xs mt-1">Record a new profile from a connected device</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col overflow-hidden">
      {!isVirtualOutputEnabled && (
        <div className="px-4 py-2 bg-warning/10 border-b border-warning/30 text-warning text-xs flex items-center gap-2">
          <svg width={14} height={14} viewBox="0 0 24 24" fill="currentColor">
            <path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z" />
          </svg>
          Virtual output is disabled. Enable "Act as MIDI source" in Sources to send MIDI.
        </div>
      )}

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
          controls={profile.controls}
          disabled={!isVirtualOutputEnabled}
          onSend={handleSend}
        />
      </div>

      <EmulationLog entries={logEntries} />
    </div>
  );
};

export default EmulationView;
