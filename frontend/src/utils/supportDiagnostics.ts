// Local, previewable support text; never read workspace data or raw user-agent strings.
export interface BuildIdentity {
  version: string;
  commit: string;
}

function isStamped(build: BuildIdentity | null | undefined): build is BuildIdentity {
  return !!build
    && typeof build.version === 'string'
    && build.version !== ''
    && build.version !== 'dev'
    && build.version !== 'unknown';
}

export function supportDiagnostics(build?: BuildIdentity | null): string {
  const platform = navigator.platform;
  const family = /^Mac/.test(platform) ? 'macOS' : /^Win/.test(platform) ? 'Windows' : /^Linux/.test(platform) ? 'Linux' : 'Unknown';
  let buildLine: string;
  if (isStamped(build)) {
    const commit = build.commit && build.commit !== '' && build.commit !== 'unknown' ? ` (${build.commit})` : '';
    buildLine = `Version ${build.version}${commit}`;
  } else if (import.meta.env.DEV) {
    buildLine = 'Development build (version unavailable)';
  } else {
    buildLine = 'Build identity unavailable';
  }
  return `MIDIScout\n${buildLine}\nPlatform: ${family}`;
}
