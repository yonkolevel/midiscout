import { afterEach, expect, it, vi } from 'vitest';
import { EventsOn } from '../../wailsjs/runtime';
import { ExportMessagesJSON } from '../../wailsjs/go/main/App';
import { createWailsBridge } from './wailsBridge';

afterEach(() => vi.unstubAllGlobals());

it('delivers generated runtime subscriptions and cancels only the owning registration', () => {
  const bridge = createWailsBridge();
  bridge.install();
  const first = vi.fn();
  const second = vi.fn();
  const cancel = EventsOn('midi_message', first);
  EventsOn('midi_message', second);
  bridge.emit('midi_message', { ID: 1 });
  expect(first).toHaveBeenCalledWith({ ID: 1 });
  cancel();
  bridge.emit('midi_message', { ID: 2 });
  expect(first).toHaveBeenCalledTimes(1);
  expect(second).toHaveBeenLastCalledWith({ ID: 2 });
});

it('propagates native binding rejection instead of silently succeeding', async () => {
  const bridge = createWailsBridge();
  bridge.install();
  bridge.app.ExportMessagesJSON.mockRejectedValueOnce(new Error('Disk full'));
  await expect(ExportMessagesJSON()).rejects.toThrow('Disk full');
});
