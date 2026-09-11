import { StrictMode, ReactElement } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import App from '../App';
import { createWailsBridge } from '../test/wailsBridge';

vi.mock('posthog-js', () => ({ default: { init: vi.fn(), capture: vi.fn(), setPersonProperties: vi.fn() } }));

let media: EventTarget & { matches: boolean };
beforeEach(() => {
  localStorage.clear();
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  createWailsBridge().install();
  media = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal('matchMedia', () => media);
});
afterEach(async () => {
  await act(async () => cleanup());
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});
async function mount(app: ReactElement) {
  let mounted!: ReturnType<typeof render>;
  await act(async () => { mounted = render(app); });
  return mounted;
}
function systemDark(matches: boolean) {
  act(() => { media.matches = matches; media.dispatchEvent(new Event('change')); });
}
function choose(value: string) {
  fireEvent.change(screen.getByRole('combobox', { name: 'Appearance' }), { target: { value } });
}

it('follows system on first run, persists explicit appearance, and preserves workspace preferences across remount', async () => {
  localStorage.setItem('midiscout-sidebar-collapsed', 'true');
  localStorage.setItem('midiscout-detail-height', '310');
  const mounted = await mount(<StrictMode><App /></StrictMode>);
  expect(document.documentElement).toHaveAttribute('data-theme', 'scout-dark');
  fireEvent.click(screen.getByRole('button', { name: 'Preferences' }));
  expect(screen.getByRole('combobox', { name: 'Appearance' })).toHaveValue('system');
  systemDark(false);
  expect(document.documentElement).toHaveAttribute('data-theme', 'scout-light');
  choose('dark');
  expect(document.documentElement).toHaveAttribute('data-theme', 'scout-dark');
  systemDark(true);
  systemDark(false);
  expect(document.documentElement).toHaveAttribute('data-theme', 'scout-dark');
  mounted.unmount();
  await mount(<App />);
  expect(document.documentElement).toHaveAttribute('data-theme', 'scout-dark');
  fireEvent.click(screen.getByRole('button', { name: 'Preferences' }));
  expect(screen.getByRole('combobox', { name: 'Appearance' })).toHaveValue('dark');
  choose('light');
  systemDark(true);
  expect(document.documentElement).toHaveAttribute('data-theme', 'scout-light');
  expect(JSON.parse(localStorage.getItem('midiscout-appearance')!)).toEqual({ version: 1, mode: 'light' });
  choose('system');
  expect(document.documentElement).toHaveAttribute('data-theme', 'scout-dark');
  expect(localStorage.getItem('midiscout-sidebar-collapsed')).toBe('true');
  expect(localStorage.getItem('midiscout-detail-height')).toBe('310');
});

it.each(['{broken', 'null', '[]', '{"version":2,"mode":"dark"}', '{"version":1,"mode":"sepia"}'])('recovers malformed or unsupported appearance %s without overwriting other preferences', async (saved) => {
  localStorage.setItem('midiscout-appearance', saved);
  localStorage.setItem('midiscout-favorites', '["Saved keyboard"]');
  await mount(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Preferences' }));
  expect(screen.getByRole('combobox', { name: 'Appearance' })).toHaveValue('system');
  expect(document.documentElement).toHaveAttribute('data-theme', 'scout-dark');
  choose('light');
  expect(localStorage.getItem('midiscout-favorites')).toBe('["Saved keyboard"]');
  expect(JSON.parse(localStorage.getItem('midiscout-appearance')!)).toEqual({ version: 1, mode: 'light' });
});

it('keeps appearance usable when storage fails and lets the user retry saving', async () => {
  const read = Storage.prototype.getItem;
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key) {
    if (key === 'midiscout-appearance') throw new Error('Storage unavailable');
    return read.call(this, key);
  });
  const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota exceeded'); });
  await mount(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Preferences' }));
  choose('light');
  expect(document.documentElement).toHaveAttribute('data-theme', 'scout-light');
  expect(screen.getByRole('alert')).toHaveTextContent('could not be saved');
  write.mockRestore();
  fireEvent.click(screen.getByRole('button', { name: 'Retry saving appearance' }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(JSON.parse(read.call(localStorage, 'midiscout-appearance')!)).toEqual({ version: 1, mode: 'light' });
});

it('uses a readable fallback without matchMedia and removes OS listeners after unmount', async () => {
  vi.stubGlobal('matchMedia', undefined);
  const mounted = await mount(<App />);
  expect(document.documentElement).toHaveAttribute('data-theme', 'scout-light');
  mounted.unmount();
  vi.stubGlobal('matchMedia', () => media);
  const system = await mount(<StrictMode><App /></StrictMode>);
  expect(document.documentElement).toHaveAttribute('data-theme', 'scout-dark');
  system.unmount();
  systemDark(false);
  expect(document.documentElement).toHaveAttribute('data-theme', 'scout-dark');
});

it('follows system appearance in older WebViews with legacy media listeners', async () => {
  const legacy = {
    get matches() { return media.matches; },
    addListener: (listener: EventListener) => media.addEventListener('change', listener),
    removeListener: (listener: EventListener) => media.removeEventListener('change', listener),
  };
  vi.stubGlobal('matchMedia', () => legacy);
  const mounted = await mount(<StrictMode><App /></StrictMode>);
  expect(document.documentElement).toHaveAttribute('data-theme', 'scout-dark');
  systemDark(false);
  expect(document.documentElement).toHaveAttribute('data-theme', 'scout-light');
  mounted.unmount();
  systemDark(true);
  expect(document.documentElement).toHaveAttribute('data-theme', 'scout-light');
});
