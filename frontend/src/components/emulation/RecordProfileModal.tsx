import { useState, useCallback, useRef, useEffect } from 'react';
import { ProfileControl, Profile } from '../../types/profiles';
import { Device } from '../SideNav';

interface RecordProfileModalProps {
  devices: Device[];
  sourcesLoading?: boolean;
  sourcesError?: string;
  onRetrySources?: () => void;
  isRecording: boolean;
  isCapturing: boolean | null;
  recordingError?: string;
  recordingSession?: number;
  recordingDeviceId?: string;
  recordingControls: ProfileControl[];
  onStartRecording: (deviceId: string) => Promise<number>;
  onStopRecording: (session?: number) => Promise<ProfileControl[]>;
  onSaveProfile: (profile: Profile) => Promise<void>;
  onClose: () => void;
}

const RecordProfileModal: React.FC<RecordProfileModalProps> = ({
  devices,
  sourcesLoading = false,
  sourcesError = '',
  onRetrySources,
  isRecording,
  isCapturing,
  recordingError,
  recordingSession,
  recordingDeviceId,
  recordingControls,
  onStartRecording,
  onStopRecording,
  onSaveProfile,
  onClose,
}) => {
  const priorSession = useRef(isRecording ? null : recordingSession);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [acquiredSource, setAcquiredSource] = useState<string | null>(isRecording ? recordingDeviceId || null : null);
  const profileDeviceId = acquiredSource || recordingDeviceId || '';
  const [deviceChoice, setSelectedDeviceId] = useState('');
  const selectedDeviceId = deviceChoice || devices[0]?.id || '';
  const [profileName, setProfileName] = useState('');
  const [completedControls, setCompletedControls] = useState<ProfileControl[] | null>(null);
  const editableControls = completedControls ?? recordingControls;
  const [controlNames, setControlNames] = useState<Record<string, string>>({});
  const showNameInput = completedControls !== null;
  const [isTransitioning, setIsTransitioning] = useState(false);
  const operationPending = useRef(false);
  const sessionStarted = useRef<number | null>(null);
  const mounted = useRef(true);
  const nativeCloseRequested = useRef(false);
  const recordingRef = useRef({ isRecording, recordingSession });
  recordingRef.current = { isRecording, recordingSession };
  const closed = useRef(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    mounted.current = true;
    dialogRef.current?.showModal();
    return () => {
      mounted.current = false;
      if (closed.current || operationPending.current) return;
      const session = sessionStarted.current ?? (recordingRef.current.isRecording ? recordingRef.current.recordingSession : undefined);
      // StrictMode immediately sets the same effect up again; only a real
      // unmount releases ownership. The captured token cannot stop a new session.
      queueMicrotask(() => {
        if (!mounted.current && session) void onStopRecording(session).catch((error) => console.error('Failed to release recording on close:', error));
      });
    };
  }, [onStopRecording]);

  useEffect(() => {
    // Adopt an already acknowledged session by its canonical source, never by
    // whichever live input currently happens to sort first.
    if (isRecording && recordingDeviceId) setAcquiredSource((source) => source ?? recordingDeviceId);
  }, [isRecording, recordingDeviceId]);

  useEffect(() => {
    if (recordingError && recordingSession !== priorSession.current) {
      setCompletedControls(recordingControls);
      setError(recordingError);
    }
  }, [recordingError, recordingSession, recordingControls]);

  const handleStartRecording = useCallback(async () => {
    if (!selectedDeviceId || operationPending.current || isCapturing === null || sourcesLoading || sourcesError) return;
    operationPending.current = true;
    setSelectedDeviceId(selectedDeviceId);
    setAcquiredSource(selectedDeviceId);
    setIsTransitioning(true);
    setError('');
    try {
      const session = await onStartRecording(selectedDeviceId);
      sessionStarted.current = session;
      if (!mounted.current || nativeCloseRequested.current) {
        await onStopRecording(session);
        sessionStarted.current = null;
        closed.current = true;
        if (mounted.current) onClose();
      }
    } catch (error) {
      if (sessionStarted.current === null) setAcquiredSource(null);
      if (mounted.current) {
        setError(`Failed to start or release recording: ${String(error)}`);
        if (nativeCloseRequested.current && !dialogRef.current?.open) dialogRef.current?.showModal();
      } else { console.error('Failed to release pending recording on close:', error); }
    } finally {
      operationPending.current = false;
      setIsTransitioning(false);
    }
  }, [selectedDeviceId, onStartRecording, onStopRecording, onClose, isCapturing, sourcesLoading, sourcesError]);

  const handleStopAndShowName = useCallback(async () => {
    if (operationPending.current) return;
    operationPending.current = true;
    setIsTransitioning(true);
    setError('');
    try {
      const controls = await onStopRecording(sessionStarted.current ?? recordingSession);
      sessionStarted.current = null;
      setCompletedControls(controls);
    } catch (error) { setError(`Failed to stop recording: ${String(error)}`); }
    finally { operationPending.current = false; setIsTransitioning(false); }
  }, [onStopRecording, recordingSession]);

  const handleSave = useCallback(async () => {
    if (!profileName.trim() || !profileDeviceId || editableControls.length === 0 || operationPending.current) return;
    operationPending.current = true;
    setIsSaving(true);
    setError('');
    const profile: Profile = {
      id: '',
      name: profileName.trim(),
      description: '',
      deviceId: profileDeviceId,
      createdAt: '',
      updatedAt: '',
      controls: editableControls.map((control) => ({
        ...control, name: controlNames[control.id] ?? control.name,
      })),
    };
    try {
      await onSaveProfile(profile);
      closed.current = true;
      onClose();
    } catch (error) {
      setError(`Failed to save profile: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      operationPending.current = false;
      setIsSaving(false);
    }
  }, [profileName, profileDeviceId, editableControls, controlNames, onSaveProfile, onClose]);

  const handleCancel = useCallback(async () => {
    if (operationPending.current || closed.current) return;
    operationPending.current = true;
    setIsTransitioning(true);
    try {
      if (isRecording || sessionStarted.current) await onStopRecording(sessionStarted.current ?? recordingSession);
      sessionStarted.current = null;
      closed.current = true;
      onClose();
    } catch (error) {
      setError(`Failed to stop recording: ${String(error)}`);
      if (!dialogRef.current?.open) dialogRef.current?.showModal();
    } finally { operationPending.current = false; setIsTransitioning(false); }
  }, [isRecording, recordingSession, onStopRecording, onClose]);

  const handleControlNameChange = useCallback((id: string, newName: string) => {
    setControlNames((prev) => ({ ...prev, [id]: newName }));
  }, []);

  const controlTypeBadge = (type: string) => {
    const colors: Record<string, string> = {
      Note: 'badge-primary',
      CC: 'badge-secondary',
      PitchBend: 'badge-accent',
      ChannelPressure: 'badge-info',
    };
    return colors[type] || 'badge-ghost';
  };

  return (
    <dialog ref={dialogRef} className="modal" onClose={() => { nativeCloseRequested.current = true; void handleCancel(); }}
      onCancel={(event) => { event.preventDefault(); void handleCancel(); }}>
      <div className="modal-box max-w-lg">
        <h3 className="font-bold text-lg mb-4">Record Profile</h3>
        {sourcesError && !isRecording && !showNameInput && <p role="alert" className="text-error text-sm mb-4">
          {sourcesError} <button className="btn btn-xs" onClick={onRetrySources}>Retry inputs</button>
        </p>}
        {error && <p role="alert" className="text-error text-sm mb-4">{error}</p>}

        {!isRecording && !showNameInput && (
          <div className="space-y-4">
            <div className="form-control">
              <label className="label">
                <span className="label-text">Device</span>
              </label>
              <select
                className="select select-bordered select-sm w-full"
                value={selectedDeviceId}
                disabled={isTransitioning || sourcesLoading}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
              >
                {deviceChoice && !devices.some((device) => device.id === deviceChoice) && (
                  <option value={deviceChoice}>{deviceChoice} (unavailable)</option>
                )}
                {devices.length === 0 && !deviceChoice && (
                  <option value="">{sourcesLoading ? 'Loading recording inputs…' : sourcesError ? 'Recording inputs unavailable' : 'No recording inputs available'}</option>
                )}
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-xs text-base-content/50">
              Move controls on your device to record them. Notes, CCs, pitch bend, and channel pressure will be captured.
            </p>
            {isCapturing === false && <p className="text-xs">Capture is paused. Resume &amp; Record temporarily resumes capture; Done or Cancel restores Paused.</p>}
            {isCapturing === null && <p className="text-xs">Capture is unavailable. Retry capture initialization before recording.</p>}
            <div className="modal-action">
              <button className="btn btn-sm" onClick={handleCancel} disabled={isSaving || isTransitioning}>
                Cancel
              </button>
              <button
                className="btn btn-sm btn-primary"
                onClick={handleStartRecording}
                disabled={!selectedDeviceId || isCapturing === null || isTransitioning || sourcesLoading || !!sourcesError}
              >
                {isTransitioning ? 'Starting…' : isCapturing === false ? 'Resume & Record' : 'Start Recording'}
              </button>
            </div>
          </div>
        )}

        {isRecording && !showNameInput && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm">
              <span className="w-3 h-3 rounded-full bg-error animate-pulse" />
              Recording from <span className="font-medium">{profileDeviceId || 'Recording source unavailable'}</span>
            </div>

            {editableControls.length === 0 ? (
              <div className="text-center py-8 text-base-content/40 text-sm">
                Move controls on your device...
              </div>
            ) : (
              <div className="max-h-60 overflow-y-auto">
                <table className="table table-xs">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Type</th>
                      <th>Ch</th>
                      <th>#</th>
                    </tr>
                  </thead>
                  <tbody>
                    {editableControls.map((ctrl) => (
                      <tr key={ctrl.id}>
                        <td>
                          <input
                            type="text"
                            className="input input-xs input-bordered w-full max-w-[150px]"
                            value={controlNames[ctrl.id] ?? ctrl.name}
                            onChange={(e) => handleControlNameChange(ctrl.id, e.target.value)}
                          />
                        </td>
                        <td>
                          <span className={`badge badge-xs ${controlTypeBadge(ctrl.controlType)}`}>
                            {ctrl.controlType}
                          </span>
                        </td>
                        <td>{ctrl.channel}</td>
                        <td>{ctrl.number >= 0 ? ctrl.number : '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="text-xs">Capture stays on while recording. Use Done Recording or Cancel to restore the previous capture state.</p>
            <div className="text-xs text-base-content/40">
              {editableControls.length} controls discovered
            </div>

            <div className="modal-action">
              <button className="btn btn-sm" onClick={handleCancel} disabled={isSaving || isTransitioning}>
                Cancel
              </button>
              <button
                className="btn btn-sm btn-primary"
                onClick={handleStopAndShowName}
                disabled={editableControls.length === 0 || isTransitioning}
              >
                Done Recording
              </button>
            </div>
          </div>
        )}

        {showNameInput && (
          <div className="space-y-4">
            <div className="text-sm text-base-content/60">
              {editableControls.length} controls recorded
            </div>
            <div className="form-control">
              <label className="label">
                <span className="label-text">Profile Name</span>
              </label>
              <input
                type="text"
                className="input input-bordered input-sm w-full"
                placeholder="e.g. My MIDI Controller"
                value={profileName}
                disabled={isSaving}
                onChange={(e) => setProfileName(e.target.value)}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSave();
                }}
              />
            </div>
            <div className="modal-action">
              <button className="btn btn-sm" onClick={handleCancel} disabled={isSaving || isTransitioning}>
                Cancel
              </button>
              <button
                className="btn btn-sm btn-primary"
                onClick={handleSave}
                disabled={!profileName.trim() || !profileDeviceId || editableControls.length === 0 || isSaving || isTransitioning}
              >
                {isSaving ? 'Saving…' : 'Save Profile'}
              </button>
            </div>
          </div>
        )}
      </div>
      <div className="modal-backdrop">
        <button type="button" onClick={handleCancel} disabled={isSaving || isTransitioning}>close</button>
      </div>
    </dialog>
  );
};

export default RecordProfileModal;
