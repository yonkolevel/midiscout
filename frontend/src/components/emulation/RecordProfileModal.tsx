import { useState, useCallback, useRef, useEffect } from 'react';
import { ProfileControl, Profile } from '../../types/profiles';
import { Device } from '../SideNav';

interface RecordProfileModalProps {
  devices: Device[];
  isRecording: boolean;
  recordingControls: ProfileControl[];
  onStartRecording: (deviceId: string) => void;
  onStopRecording: () => Promise<ProfileControl[]>;
  onSaveProfile: (profile: Profile) => Promise<void>;
  onClose: () => void;
}

const RecordProfileModal: React.FC<RecordProfileModalProps> = ({
  devices,
  isRecording,
  recordingControls,
  onStartRecording,
  onStopRecording,
  onSaveProfile,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [selectedDeviceId, setSelectedDeviceId] = useState(devices[0]?.id || '');
  const [profileName, setProfileName] = useState('');
  const [editableControls, setEditableControls] = useState<ProfileControl[]>([]);
  const [controlNames, setControlNames] = useState<Record<string, string>>({});
  const [showNameInput, setShowNameInput] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  useEffect(() => {
    setEditableControls(recordingControls);
  }, [recordingControls]);

  const handleStartRecording = useCallback(() => {
    if (!selectedDeviceId) return;
    onStartRecording(selectedDeviceId);
  }, [selectedDeviceId, onStartRecording]);

  const handleStopAndShowName = useCallback(async () => {
    const controls = await onStopRecording();
    setEditableControls(controls);
    setShowNameInput(true);
  }, [onStopRecording]);

  const handleSave = useCallback(async () => {
    if (!profileName.trim() || isSaving) return;
    setIsSaving(true);
    setError('');
    const profile: Profile = {
      id: '',
      name: profileName.trim(),
      description: '',
      deviceId: selectedDeviceId,
      createdAt: '',
      updatedAt: '',
      controls: editableControls.map((control) => ({
        ...control, name: controlNames[control.id] ?? control.name,
      })),
    };
    try {
      await onSaveProfile(profile);
      onClose();
    } catch (error) {
      setError(`Failed to save profile: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setIsSaving(false);
    }
  }, [profileName, selectedDeviceId, editableControls, controlNames, onSaveProfile, onClose, isSaving]);

  const handleCancel = useCallback(async () => {
    if (isSaving) return;
    if (isRecording) {
      await onStopRecording();
    }
    onClose();
  }, [isRecording, onStopRecording, onClose, isSaving]);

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
    <dialog ref={dialogRef} className="modal" onClose={handleCancel}
      onCancel={(event) => { if (isSaving) event.preventDefault(); }}>
      <div className="modal-box max-w-lg">
        <h3 className="font-bold text-lg mb-4">Record Profile</h3>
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
                onChange={(e) => setSelectedDeviceId(e.target.value)}
              >
                {devices.length === 0 && (
                  <option value="">No devices connected</option>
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
            <div className="modal-action">
              <button className="btn btn-sm" onClick={handleCancel}>
                Cancel
              </button>
              <button
                className="btn btn-sm btn-primary"
                onClick={handleStartRecording}
                disabled={!selectedDeviceId}
              >
                Start Recording
              </button>
            </div>
          </div>
        )}

        {isRecording && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm">
              <span className="w-3 h-3 rounded-full bg-error animate-pulse" />
              Recording from <span className="font-medium">{selectedDeviceId}</span>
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

            <div className="text-xs text-base-content/40">
              {editableControls.length} controls discovered
            </div>

            <div className="modal-action">
              <button className="btn btn-sm" onClick={handleCancel}>
                Cancel
              </button>
              <button
                className="btn btn-sm btn-primary"
                onClick={handleStopAndShowName}
                disabled={editableControls.length === 0}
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
              <button className="btn btn-sm" onClick={handleCancel} disabled={isSaving}>
                Cancel
              </button>
              <button
                className="btn btn-sm btn-primary"
                onClick={handleSave}
                disabled={!profileName.trim() || isSaving}
              >
                {isSaving ? 'Saving…' : 'Save Profile'}
              </button>
            </div>
          </div>
        )}
      </div>
      <form method="dialog" className="modal-backdrop">
        <button onClick={handleCancel} disabled={isSaving}>close</button>
      </form>
    </dialog>
  );
};

export default RecordProfileModal;
