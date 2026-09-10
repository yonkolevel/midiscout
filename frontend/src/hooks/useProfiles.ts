import { useState, useCallback, useEffect, useRef } from 'react';
import { Profile, ProfileControl } from '../types/profiles';
import {
  GetCaptureState,
  RetryCaptureStartup,
  SetCapture,
  ListProfiles,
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

  const loadProfiles = useCallback(async () => {
    try {
      const list = await ListProfiles();
      setProfiles((list || []).map(toProfile));
    } catch (error) {
      console.error('Failed to load profiles:', error);
    }
  }, []);

  const saveProfile = useCallback(async (profile: Profile) => {
    await SaveProfile(profile as any);
    await loadProfiles();
  }, [loadProfiles]);

  const deleteProfile = useCallback(async (id: string) => {
    try {
      await DeleteProfile(id);
      if (selectedProfileId === id) {
        setSelectedProfileId(null);
      }
      await loadProfiles();
    } catch (error) {
      console.error('Failed to delete profile:', error);
    }
  }, [selectedProfileId, loadProfiles]);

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
