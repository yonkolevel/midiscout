import { NoteRelease, ReleaseNote } from '../hooks/useNoteReleases';

export default function NoteReleaseStatus({ releases, releaseNote }: { releases: NoteRelease[]; releaseNote: ReleaseNote }) {
  if (!releases.length) return null;
  return <section aria-label="MIDI note releases" className="px-4 text-sm">
    {releases.map((release) => <div key={release.token} role={release.error ? 'alert' : 'status'} className={release.error ? 'text-error' : ''}>
      Channel {release.channel}, note {release.key}: {release.pending ? 'Releasing MIDI note…' : release.error}
      {!release.pending && <button className="btn btn-xs ml-2" aria-label={`Retry NoteOff, channel ${release.channel} note ${release.key}`} onClick={() => releaseNote(release.token, release.channel, release.key)}>Retry NoteOff</button>}
    </div>)}
  </section>;
}
