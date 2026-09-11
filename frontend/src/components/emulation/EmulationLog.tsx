import { useRef, useEffect } from 'react';

export interface LogEntry {
  type: string;
  channel: number;
  number: number;
  value: number;
  timestamp: number;
}

interface EmulationLogProps {
  entries: LogEntry[];
}

const EmulationLog: React.FC<EmulationLogProps> = ({ entries }) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [entries]);

  return (
    <div className="border-t border-subtle">
      <div className="px-3 py-1.5 text-xxs font-semibold text-muted uppercase tracking-wider bg-base-200">
        Sent Messages
      </div>
      <div
        ref={scrollRef}
        className="h-32 overflow-y-auto bg-base-100 font-mono text-xs"
      >
        {entries.length === 0 ? (
          <div className="px-3 py-4 text-muted text-center">
            No messages sent yet
          </div>
        ) : (
          entries.map((entry, i) => (
            <div
              key={i}
              className="px-3 py-0.5 flex gap-3 hover:bg-subtle text-muted"
            >
              <span className="text-muted w-16">
                {new Date(entry.timestamp).toLocaleTimeString()}
              </span>
              <span className="text-primary w-24">{entry.type}</span>
              <span>Ch {entry.channel}</span>
              {entry.number >= 0 && <span>#{entry.number}</span>}
              <span className="text-muted">val={entry.value}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default EmulationLog;
