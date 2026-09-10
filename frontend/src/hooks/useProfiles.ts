import { useState, useCallback, useEffect, useRef } from 'react';
import { Profile, ProfileControl } from '../types/profiles';
import {
  GetCaptureState,
  RetryCaptureStartup,
  SetCapture,
  ReadProfileLibrary,
  SaveProfile,
  DeleteProfile,
  BeginRecordingProfile,
  StopRecordingSession,
} from '../../wailsjs/go/main/App';
import { main } from '../../wailsjs/go/models';
import { EventsOn } from '../../wailsjs/runtime';

// Convert Wails model types to our app types
function toProfile(p: any): Profile {
  return {
    ...p,
    controls: (p.controls || []).map(toProfileControl),
  };
}

function toProfileControl(c: any): ProfileControl {
  return { ...c };
}

export function useProfiles() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [captureState, setCaptureState] = useState<main.CaptureState | null>(null);
  const captureRef = useRef<main.CaptureState | null>(null);
  const [capturePending, setCapturePending] = useState(false);
  const [captureError, setCaptureError] = useState('');
  const acknowledgeCapture = useCallback((state: main.CaptureState) => {
    if (!captureRef.current || state.revision > captureRef.current.revision) {
      const previous = captureRef.current;
      captureRef.current = state;
      setCaptureState(state);
      setCaptureError(state.error);
      if (state.recordingError && (state.recordingSession !== previous?.recordingSession ||
        state.recordingError !== previous?.recordingError)) {
        setRecordingControls((state.recordedControls || []).map(toProfileControl));
      }
    }
  }, []);
  const refreshCapture = useCallback(async () => {
    try { acknowledgeCapture(await GetCaptureState()); }
    catch (error) { setCaptureError(`Failed to load capture state: ${String(error)}`); }
  }, [acknowledgeCapture]);
  const retryCapture = useCallback(async () => {
    setCapturePending(true);
    try {
      acknowledgeCapture(captureRef.current && !captureRef.current.available
        ? await RetryCaptureStartup() : await GetCaptureState());
    } catch (error) { setCaptureError(`Failed to load capture state: ${String(error)}`); }
    finally { setCapturePending(false); }
  }, [acknowledgeCapture]);
  const setCapturing = useCallback(async (capturing: boolean) => {
    setCapturePending(true);
    setCaptureError('');
    try { acknowledgeCapture(await SetCapture(capturing)); }
    catch (error) { setCaptureError(`Failed to change capture: ${String(error)}`); }
    finally { setCapturePending(false); }
  }, [acknowledgeCapture]);
  const [recordingControls, setRecordingControls] = useState<ProfileControl[]>([]);

  const [libraryStatus, setLibraryStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [libraryError, setLibraryError] = useState('');
  const [libraryWarnings, setLibraryWarnings] = useState<string[]>([]);
  const [profileOperation, setProfileOperation] = useState('');
  const libraryRevision = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; libraryRevision.current++; };
  }, []);

  const loadProfiles = useCallback(async (completedOperation = '') => {
    const revision = ++libraryRevision.current;
    setLibraryStatus('loading');
    setLibraryError('');
    try {
      const library = await ReadProfileLibrary();
      if (!mounted.current || revision !== libraryRevision.current) return;
      setProfiles((library.profiles || []).map(toProfile));
      setLibraryWarnings(library.warnings || []);
      setLibraryStatus('ready');
    } catch (error) {
      if (!mounted.current || revision !== libraryRevision.current) return;
      setLibraryStatus('error');
      setLibraryError(`${completedOperation ? completedOperation + '. ' : ''}Failed to read profile library: ${String(error)}. Previously loaded profiles may be stale.`);
    }
  }, []);

  const saveProfile = useCallback(async (profile: Profile) => {
    await SaveProfile(profile as any);
    if (!mounted.current) return;
    setProfileOperation('Profile saved');
    // The new read invalidates older hydration only after the mutation succeeds.
    await loadProfiles('Profile saved'); // Refresh failure is not a failed save.
  }, [loadProfiles]);

  const deleteProfile = useCallback(async (id: string) => {
    await DeleteProfile(id); // Preserve the confirmation/target on mutation failure.
    if (!mounted.current) return;
    setSelectedProfileId((selected) => selected === id ? null : selected);
    setProfiles((previous) => previous.filter((profile) => profile.id !== id));
    setProfileOperation('Profile deleted');
    await loadProfiles('Profile deleted');
  }, [loadProfiles]);

  const startRecording = useCallback(async (deviceId: string) => {
    setRecordingControls([]);
    const state = await BeginRecordingProfile(deviceId);
    acknowledgeCapture(state);
    return state.recordingSession;
  }, [acknowledgeCapture]);

  const stopRecording = useCallback(async (session?: number): Promise<ProfileControl[]> => {
    const controls = await StopRecordingSession(session ?? captureRef.current?.recordingSession ?? 0);
    await refreshCapture();
    return (controls || []).map(toProfileControl);
  }, [refreshCapture]);

  useEffect(() => {
    if (captureState?.initialized) loadProfiles();
  }, [loadProfiles, captureState?.initialized]);

  useEffect(() => {
    let active = true;
    const cancelCapture = EventsOn('capture_state', acknowledgeCapture);
    GetCaptureState().then((state) => {
      if (active) acknowledgeCapture(state);
    }).catch((error) => {
      if (active) setCaptureError(`Failed to load capture state: ${String(error)}`);
    });
    const cancelControls = EventsOn('recording_control_added', (controls: any[], session: number) => {
      // Ignore discoveries queued by a recording which has already ended.
      if (captureRef.current && (session < captureRef.current.recordingSession ||
        (session === captureRef.current.recordingSession && !captureRef.current.recording))) return;
      setRecordingControls((controls || []).map(toProfileControl));
    });
    return () => { active = false; cancelCapture(); cancelControls(); };
  }, [acknowledgeCapture]);

  const selectedProfile = profiles.find((p) => p.id === selectedProfileId) || null;

  return {
    profiles,
    libraryStatus, libraryError, libraryWarnings, profileOperation,
    selectedProfileId,
    selectedProfile,
    isRecording: captureState?.recording ?? false,
    captureState, capturePending, captureError, setCapturing, retryCapture,
    recordingControls,
    loadProfiles,
    saveProfile,
    deleteProfile,
    startRecording,
    stopRecording,
    setSelectedProfileId,
    setRecordingControls,
  };
}
