import { vi } from 'vitest';

type Callback = (...args: any[]) => void;

// Only the native boundary is replaced; generated bindings and React stay real.
export function createWailsBridge() {
  const listeners = new Map<string, Set<Callback>>();
  const app = {
    GetMIDIOutputRoute: vi.fn().mockResolvedValue('fixture-output-route'),
    BeginHeldNote: vi.fn().mockResolvedValue('fixture-held-note'),
    EndHeldNote: vi.fn().mockResolvedValue(undefined),
    ReadProfileLibrary: vi.fn().mockResolvedValue({ profiles: [], warnings: [] }),
    ReadOutputPorts: vi.fn().mockResolvedValue([]),
    DeleteProfile: vi.fn().mockResolvedValue(undefined),
    EnableVirtualDestination: vi.fn().mockResolvedValue(undefined),
    DisableVirtualDestination: vi.fn().mockResolvedValue(undefined),
    EnableVirtualOutput: vi.fn().mockResolvedValue(undefined),
    DisableVirtualOutput: vi.fn().mockResolvedValue(undefined),
    SpyOnOutput: vi.fn().mockResolvedValue(undefined),
    UnspyOutput: vi.fn().mockResolvedValue(undefined),
    ListProfiles: vi.fn().mockResolvedValue([]),
    GetRecordingSources: vi.fn().mockResolvedValue(['Keyboard']),
    GetDevices: vi.fn().mockResolvedValue([]),
    GetBuildInfo: vi.fn().mockResolvedValue({ version: 'dev', commit: 'unknown' }),
    GetCaptureState: vi.fn().mockResolvedValue({ initialized: true, available: true, error: '', recordingError: '', capturing: true, recording: false, revision: 0 }),
    RetryCaptureStartup: vi.fn(),
    BeginRecordingProfile: vi.fn(),
    StopRecordingSession: vi.fn().mockResolvedValue([]),
    SaveProfile: vi.fn(),
    SetCapture: vi.fn().mockResolvedValue({ initialized: true, available: true, error: '', recordingError: '', capturing: false, recording: false, revision: 1 }),
    IsVirtualDestinationEnabled: vi.fn().mockResolvedValue(false),
    IsVirtualOutputEnabled: vi.fn().mockResolvedValue(false),
    GetOutputPorts: vi.fn().mockResolvedValue([]),
    GetSpyingOutputs: vi.fn().mockResolvedValue([]),
    ExportMessagesScoped: vi.fn().mockResolvedValue(''),
    ExportMessagesJSON: vi.fn().mockResolvedValue(''),
    ExportMessagesCSV: vi.fn().mockResolvedValue(''),
  };
  const runtime = {
    EventsOnMultiple(name: string, callback: Callback, maxCallbacks: number) {
      const callbacks = listeners.get(name) ?? new Set<Callback>();
      listeners.set(name, callbacks);
      let remaining = maxCallbacks;
      const listener: Callback = (...args) => {
        if (remaining > 0 && --remaining === 0) callbacks.delete(listener);
        callback(...args);
      };
      callbacks.add(listener);
      return () => { callbacks.delete(listener); };
    },
    EventsOff(...names: string[]) {
      names.forEach((name) => listeners.delete(name));
    },
    EventsEmit: vi.fn(),
    BrowserOpenURL: vi.fn(),
  };
  return {
    app,
    runtime,
    install() {
      vi.stubGlobal('runtime', runtime);
      vi.stubGlobal('go', { main: { App: app } });
    },
    emit(name: string, ...args: any[]) {
      [...(listeners.get(name) ?? [])].forEach((callback) => callback(...args));
    },
    listenerCount(name: string) { return listeners.get(name)?.size ?? 0; },
  };
}
