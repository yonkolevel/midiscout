import { describe, it, expect } from 'vitest';
import { supportDiagnostics } from './supportDiagnostics';

describe('supportDiagnostics', () => {
  it('reports a stamped version and commit', () => {
    expect(supportDiagnostics({ version: '0.1.3', commit: 'abc1234' })).toContain('Version 0.1.3 (abc1234)');
  });

  it('reports a stamped version without a known commit', () => {
    const out = supportDiagnostics({ version: '1.2.0', commit: 'unknown' });
    expect(out).toContain('Version 1.2.0');
    expect(out).not.toContain('(');
  });

  it('does not fabricate identity for unstamped builds', () => {
    expect(supportDiagnostics({ version: 'dev', commit: 'unknown' })).not.toContain('Version dev');
  });

  it('labels a development build truthfully when no identity is available', () => {
    expect(supportDiagnostics(null)).toContain('Development build');
  });

  it('never reports a fabricated version when identity is missing', () => {
    expect(supportDiagnostics(undefined)).not.toMatch(/Version (dev|unknown)/);
  });
});
