// Local, previewable support text; never read workspace data or raw user-agent strings.
export function supportDiagnostics(): string {
  const platform = navigator.platform;
  const family = /^Mac/.test(platform) ? 'macOS' : /^Win/.test(platform) ? 'Windows' : /^Linux/.test(platform) ? 'Linux' : 'Unknown';
  const build = import.meta.env.DEV ? 'Development build (version unavailable)' : 'Build identity unavailable';
  return `MIDIScout\n${build}\nPlatform: ${family}`;
}
