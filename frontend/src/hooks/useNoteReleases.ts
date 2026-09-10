import { useCallback, useRef, useState } from 'react';
import { EndHeldNote } from '../../wailsjs/go/main/App';

export type ReleaseNote = (token: string, channel: number, key: number) => Promise<boolean>;
export interface NoteRelease {
  token: string;
  channel: number;
  key: number;
  pending: boolean;
  error: string;
}

// Workspace ownership outlives pads, profiles and modes. Only the matching token
// can settle its release; failed releases remain explicitly retryable.
export function useNoteReleases() {
  const operations = useRef(new Map<string, NoteRelease & { promise: Promise<boolean> }>());
  const [releases, setReleases] = useState<NoteRelease[]>([]);
  const releaseNote: ReleaseNote = useCallback((token, channel, key) => {
    const previous = operations.current.get(token);
    if (previous?.pending) return previous.promise;
    const operation = { token, channel, key, pending: true, error: '', promise: Promise.resolve(false) };
    const publish = () => setReleases([...operations.current.values()]);
    operations.current.set(token, operation);
    publish();
    operation.promise = Promise.resolve().then(() => EndHeldNote(token)).then(() => {
      if (operations.current.get(token) === operation) operations.current.delete(token);
      publish();
      return true;
    }, (cause) => {
      if (operations.current.get(token) === operation) {
        operation.pending = false;
        operation.error = `NoteOff failed: ${String(cause)}`;
      }
      publish();
      return false;
    });
    return operation.promise;
  }, []);
  return { releases, releaseNote };
}
