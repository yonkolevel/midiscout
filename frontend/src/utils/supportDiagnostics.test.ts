import { afterEach, expect, it, vi } from 'vitest';
import { supportDiagnostics } from './supportDiagnostics';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); localStorage.clear(); });

it.each([['MacIntel', 'macOS'], ['Win32', 'Windows'], ['Linux x86_64', 'Linux'], ['private-device', 'Unknown']])('copies only coarse platform information from %s', (platform, expected) => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);
  vi.stubEnv('DEV', false);
  localStorage.setItem('private-profile', 'Secret Keyboard /Users/private api-secret 90 3C 7F');
  expect(supportDiagnostics()).toBe(`MIDIScout\nBuild identity unavailable\nPlatform: ${expected}`);
});

it('labels development only when the build is known to be development', () => {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue('');
  vi.stubEnv('DEV', true);
  expect(supportDiagnostics()).toBe('MIDIScout\nDevelopment build (version unavailable)\nPlatform: Unknown');
});
