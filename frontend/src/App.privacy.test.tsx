import { StrictMode } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from './App';
import { createWailsBridge } from './test/wailsBridge';

let bridge: ReturnType<typeof createWailsBridge>;
let fetchRequest: ReturnType<typeof vi.fn>;
let beacon: ReturnType<typeof vi.fn>;
let xhrSend: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.clear();
  vi.stubEnv('VITE_POSTHOG_API_KEY', 'fixture-key-not-a-credential');
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  fetchRequest = vi.fn().mockRejectedValue(new Error('Offline'));
  vi.stubGlobal('fetch', fetchRequest);
  beacon = vi.fn(() => false);
  Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: beacon });
  xhrSend = vi.spyOn(XMLHttpRequest.prototype, 'send').mockImplementation(() => {});
  bridge = createWailsBridge(); bridge.install();
});
afterEach(async () => {
  await act(async () => cleanup());
  vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); localStorage.clear();
  Reflect.deleteProperty(navigator, 'sendBeacon');
  Reflect.deleteProperty(navigator, 'clipboard');
});

// Observe the real App at transport boundaries: no SDK/module replacements.
it.each(['first run', 'legacy SDK', 'saved off', 'saved on'])('makes no requests across startup, remount and both workspaces with %s', async (state) => {
  if (state === 'legacy SDK') localStorage.setItem('ph_legacy_posthog', '{"distinct_id":"private-person","devices":["Private Keyboard"]}');
  if (state.startsWith('saved')) localStorage.setItem('midiscout-analytics-consent', JSON.stringify({ version: 1, enabled: state === 'saved on' }));
  localStorage.setItem('midiscout-favorites', '["Private Keyboard"]');
  localStorage.setItem('midiscout-appearance', '{"version":1,"mode":"dark"}');
  const saved = Object.fromEntries(Object.entries(localStorage));
  const mount = () => render(<StrictMode><App /></StrictMode>);
  const first = mount();
  await act(async () => {
    bridge.emit('connected_devices', { 'Private Keyboard': true });
    bridge.emit('midi_message', { ID: 1, Type: 'NoteOn', Note: 60, Channel: 1, Velocity: 100, Value: 0, DeviceID: 'Private Keyboard', Timestamp: 123 });
  });
  for (const mode of [/Emulate/, /Monitor/]) {
    fireEvent.click(screen.getByRole('button', { name: mode }));
    fireEvent.click(screen.getByRole('button', { name: 'Preferences' }));
    expect(screen.getByRole('region', { name: 'Privacy' })).toHaveTextContent('does not collect analytics');
    fireEvent.click(screen.getByRole('button', { name: 'Close Preferences' }));
    fireEvent.click(screen.getByRole('button', { name: 'Share feedback' }));
    expect(screen.getByRole('dialog', { name: 'Support and feedback' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close support' }));
  }
  first.unmount();
  const second = mount();
  await act(async () => {});
  second.unmount();
  window.dispatchEvent(new Event('pagehide'));
  window.dispatchEvent(new Event('online'));
  expect(xhrSend).not.toHaveBeenCalled();
  expect(fetchRequest).not.toHaveBeenCalled();
  expect(beacon).not.toHaveBeenCalled();
  expect(document.querySelectorAll('script[src], iframe')).toHaveLength(0);
  for (const [key, value] of Object.entries(saved)) expect(localStorage.getItem(key)).toBe(value);
});

it.each(['monitor', 'emulate'])('offers offline support and explicit previewed diagnostics with clipboard failure/retry in %s', async (mode) => {
  vi.stubEnv('VITE_POSTHOG_API_KEY', '');
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('MacIntel');
  localStorage.setItem('midiscout-app-mode', JSON.stringify(mode));
  localStorage.setItem('midiscout-sidebar-collapsed', 'true');
  const writeText = vi.fn().mockRejectedValueOnce(new Error('denied')).mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  render(<App />);
  await act(async () => {});
  const invoker = screen.getByRole('button', { name: 'Share feedback' });
  invoker.focus(); fireEvent.click(invoker);
  expect(screen.getByRole('dialog', { name: 'Support and feedback' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Open support issues on GitHub' })).toHaveAttribute('href', 'https://github.com/yonkolevel/midiscout/issues');
  expect(screen.getByText('Development build (version unavailable)', { exact: false })).toBeInTheDocument();
  expect(writeText).not.toHaveBeenCalled();
  expect(bridge.runtime.BrowserOpenURL).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('link', { name: 'Open support issues on GitHub' }));
  expect(bridge.runtime.BrowserOpenURL).toHaveBeenCalledWith('https://github.com/yonkolevel/midiscout/issues');
  const copy = screen.getByRole('button', { name: 'Copy local diagnostics' });
  copy.focus(); fireEvent.click(copy);
  expect(await screen.findByRole('alert')).toHaveTextContent('Could not copy local diagnostics. Try again.');
  expect(screen.queryByText('Copied local diagnostics')).not.toBeInTheDocument();
  expect(copy).toHaveFocus();
  fireEvent.click(copy);
  expect(await screen.findByText('Copied local diagnostics')).toBeInTheDocument();
  expect(writeText.mock.calls).toEqual([
    ['MIDIScout\nDevelopment build (version unavailable)\nPlatform: macOS'],
    ['MIDIScout\nDevelopment build (version unavailable)\nPlatform: macOS'],
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Close support' }));
  expect(invoker).toHaveFocus();
  expect(xhrSend).not.toHaveBeenCalled(); expect(fetchRequest).not.toHaveBeenCalled(); expect(beacon).not.toHaveBeenCalled();
  Reflect.deleteProperty(navigator, 'clipboard');
});

it.each(['monitor', 'emulate'])('routes About to the same Preferences Privacy section and restores original focus in %s', async (mode) => {
  localStorage.setItem('midiscout-app-mode', JSON.stringify(mode));
  localStorage.setItem('midiscout-sidebar-collapsed', 'true');
  render(<App />);
  await act(async () => {});
  const invoker = screen.getByRole('button', { name: 'Preferences' });
  invoker.focus(); fireEvent.click(invoker);
  const original = screen.getByRole('region', { name: 'Privacy' }).textContent;
  expect(original).toContain('MIDIScout does not collect analytics');
  expect(screen.queryByRole('checkbox', { name: /analytics/i })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Close Preferences' }));
  expect(invoker).toHaveFocus();
  act(() => bridge.emit('desktop_command', 'about'));
  fireEvent.click(screen.getByRole('button', { name: 'Privacy preferences' }));
  expect(screen.getByRole('dialog', { name: 'Preferences' })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'Privacy' }).textContent).toBe(original);
  expect(screen.getByRole('heading', { name: 'Privacy' })).toHaveFocus();
  fireEvent.keyDown(window, { key: ',', metaKey: true });
  expect(screen.getAllByRole('dialog')).toHaveLength(1);
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  expect(invoker).toHaveFocus();
  expect(xhrSend).not.toHaveBeenCalled(); expect(fetchRequest).not.toHaveBeenCalled(); expect(beacon).not.toHaveBeenCalled();
});

it('keeps diagnostic copy pending without duplicates, and ignores completion after support was closed', async () => {
  let resolve!: () => void;
  const writeText = vi.fn(() => new Promise<void>((done) => { resolve = done; }));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  render(<App />);
  await act(async () => {});
  const invoker = screen.getByRole('button', { name: 'Share feedback' });
  invoker.focus(); fireEvent.click(invoker);
  const copy = screen.getByRole('button', { name: 'Copy local diagnostics' });
  copy.focus(); fireEvent.click(copy); fireEvent.click(copy);
  expect(copy).toHaveAttribute('aria-disabled', 'true');
  expect(within(screen.getByRole('dialog')).getByRole('status')).toHaveTextContent('Copying local diagnostics');
  expect(writeText).toHaveBeenCalledTimes(1);
  expect(copy).toHaveFocus();
  fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
  expect(invoker).toHaveFocus();
  fireEvent.click(invoker);
  await act(async () => resolve());
  expect(screen.queryByText('Copied local diagnostics')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Copy local diagnostics' })).toHaveAttribute('aria-disabled', 'false');
  Reflect.deleteProperty(navigator, 'clipboard');
});
