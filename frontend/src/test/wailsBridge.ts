import { vi } from 'vitest';

type Callback = (...args: any[]) => void;

// Only the native boundary is replaced; generated bindings and React stay real.
export function createWailsBridge() {
  const listeners = new Map<string, Set<Callback>>();
  const app = {
    ListProfiles: vi.fn().mockResolvedValue([]),
    GetDevices: vi.fn().mockResolvedValue([]),
    IsVirtualDestinationEnabled: vi.fn().mockResolvedValue(false),
    IsVirtualOutputEnabled: vi.fn().mockResolvedValue(false),
    GetOutputPorts: vi.fn().mockResolvedValue([]),
    GetSpyingOutputs: vi.fn().mockResolvedValue([]),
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
