import { useState, useCallback, useEffect, useRef } from 'react';
import { Profile, ProfileControl } from '../types/profiles';
import {
  ListProfiles,
  SaveProfile,
  DeleteProfile,
  StartRecordingProfile,
  StopRecordingProfile,
} from '../../wailsjs/go/main/App';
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
  const [isRecording, setIsRecording] = useState(false);
  const [recordingControls, setRecordingControls] = useState<ProfileControl[]>([]);
  const [recordingDeviceId, setRecordingDeviceId] = useState<string | null>(null);
  const eventsRegistered = useRef(false);

  const loadProfiles = useCallback(async () => {
    try {
      const list = await ListProfiles();
      setProfiles((list || []).map(toProfile));
    } catch (error) {
      console.error('Failed to load profiles:', error);
    }
  }, []);

  const saveProfile = useCallback(async (profile: Profile) => {
    try {
      await SaveProfile(profile as any);
      await loadProfiles();
    } catch (error) {
      console.error('Failed to save profile:', error);
    }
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
    try {
      await StartRecordingProfile(deviceId);
      setIsRecording(true);
      setRecordingDeviceId(deviceId);
      setRecordingControls([]);
    } catch (error) {
      console.error('Failed to start recording:', error);
    }
  }, []);

  const stopRecording = useCallback(async (): Promise<ProfileControl[]> => {
    try {
      const controls = await StopRecordingProfile();
      const mapped = (controls || []).map(toProfileControl);
      setIsRecording(false);
      setRecordingDeviceId(null);
      return mapped;
    } catch (error) {
      console.error('Failed to stop recording:', error);
      setIsRecording(false);
      setRecordingDeviceId(null);
      return [];
    }
  }, []);

  // Load profiles on mount
  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  // Listen for recording events
  // No cleanup — matches App.tsx pattern to survive React StrictMode double-mount
  useEffect(() => {
    if (eventsRegistered.current) return;
    eventsRegistered.current = true;

    EventsOn('recording_started', (deviceId: string) => {
      setIsRecording(true);
      setRecordingDeviceId(deviceId);
    });

    EventsOn('recording_stopped', () => {
      setIsRecording(false);
      setRecordingDeviceId(null);
    });

    EventsOn('recording_control_added', (controls: any[]) => {
      setRecordingControls((controls || []).map(toProfileControl));
    });
  }, []);

  const selectedProfile = profiles.find((p) => p.id === selectedProfileId) || null;

  return {
    profiles,
    selectedProfileId,
    selectedProfile,
    isRecording,
    recordingControls,
    recordingDeviceId,
    loadProfiles,
    saveProfile,
    deleteProfile,
    startRecording,
    stopRecording,
    setSelectedProfileId,
    setRecordingControls,
  };
}
