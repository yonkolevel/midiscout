# Bugs and missing functionality

**Updated 2026-11-01.** The owner re-authorized resolving these findings on
`fix/full-audit-hardening`. This document records functional findings and their
resolution status. The earlier 2026-09-11 scope reset (documentation only) is
superseded; the existing UI direction remains as committed, and resolution of the
concrete findings below does not constitute a new design or roadmap.

Status refers to branch `fix/full-audit-hardening`. Findings B1, B2, B4, and M1 are
resolved by commits on this branch. B3's fix is implemented and unit-tested; its
browser/native latency budget has not been re-measured in-repo.

## Resolved findings

### B1. Valid large SysEx messages panic in the MIDI reader
- **Impact:** Large messages could not reliably reach capture/inspection.
- **Evidence:** The installed `gomidi/midi/v2` v2.0.30 reader accepted 1,023/1,024-byte
  packets but panicked on valid 1,025/2,048-byte packets (index out of range at
  `drivers/reader.go:250`). Neither the message callback nor error callback ran.
- **Fix:** `devices/midi.go` now configures the driver listener with a 1 MiB
  `SysExBufferSize` (`maxSysExBytes`), far beyond any real MIDI SysEx, so the fixed-buffer
  panic is unreachable for valid traffic. Regression: `devices/sysex_overflow_test.go`
  drives 1,024/2,048/65,536-data-byte SysEx through the reader and asserts intact delivery.
- **Status:** Resolved. The upstream fixed-size reader still lacks a bounds check in
  v2.3.x; MIDIScout's bound exceeds the wire's practical limit (~3,125 bytes/sec).

### B2. Long-running groups accumulate unbounded history
- **Impact:** Memory and rendering cost grew while notes/controllers remained active,
  despite bounded raw-message retention.
- **Evidence:** A ten-minute backend workload previously retained all 300,002 correlation
  IDs and settled heap grew +49.81% between minutes five and ten.
- **Fix:** Bounded per-event samples (100) and correlation IDs (5,000 =
  `DefaultMaxMessages`) with extrema-preserving reduction, plus a lifetime `MessageCount`
  and explicit `SamplesComplete`/`MembersComplete` disclosure metadata across the Wails
  contract. Regression tests: `devices/event_store_test.go`,
  `frontend/src/utils/eventRetention.test.ts`, `useGroupedEvents.test.tsx`.
- **Status:** Resolved. The full ten-minute workload now retains 4,913 raw messages,
  caps correlation IDs, and settled heap growth minute 5→10 was **-1.07%** (budget ≤10%),
  with generated/admitted/emitted totals all reconciling at 300,002 and zero duplicates.

### B4. `devices` CLI can report failure as successful output
- **Impact:** Automation could not distinguish an empty device list from enumeration
  failure; output errors could be silently ignored.
- **Evidence:** `runDevices` ignored `Ins()`/`Outs()` errors, ignored the final stdout
  write result, used `flag.ExitOnError`, and interpolated driver errors into JSON without
  escaping.
- **Fix:** `cmd/midiscout-cli/cmd_devices.go` now uses `flag.ContinueOnError`, an injected
  `deviceEnumerator` seam, structured error logs via `CLIEventEmitter`, and
  `writeDevices` returns enumeration/write failures for a nonzero exit. Regression:
  `cmd_devices_test.go`.
- **Status:** Resolved.

### M1. Production support information cannot identify the build
- **Impact:** A bug report could not reliably identify the running version/commit.
- **Evidence:** `frontend/src/utils/supportDiagnostics.ts` always reported
  `Build identity unavailable` in production.
- **Fix:** GUI `main.go` declares `version`/`commit` ldflags vars; `App.GetBuildInfo()`
  exposes them; `supportDiagnostics` reports a stamped version/commit and otherwise keeps
  the truthful `Build identity unavailable`/development labels. CI stamps
  `-X main.version`/`-X main.commit` on `wails build` (tag name or `dev`, plus SHA).
  Regression: `frontend/src/utils/supportDiagnostics.test.ts`.
- **Status:** Resolved.

## Open evidence gap

### B3. The grouped stream becomes substantially delayed under load
- **Impact:** Displayed MIDI activity and input responses could fall behind live traffic.
- **Evidence:** In a 60-second browser workload (60,000 messages), grouped-view
  click-to-presentation p95 was 264 ms and visible-event age p95 was at least 698 ms.
- **Fix implemented:** Bounded grouped data (B2 above) plus row-level memoization
  (`useRowNavigation` stable row props, `MessageRow`/`GroupedEventRow` memo, set-based
  selection) so rows skip re-render when their identity/selection is unchanged.
- **Status:** Fix implemented and unit-tested; the browser/native latency budget has not
  been re-measured. The prior browser harness was non-portable scratch, so re-measurement
  requires rebuilding a browser/native fixture. Backend reconciliation (B2) is verified;
  native WebView rendering remains unverified.

## Functional findings already addressed in committed branch changes

These are recorded fixes, **not approval of their surrounding UI changes**. Commits may
contain mixed work and should not be treated as a ready-made selective-apply list.

| Finding | Recorded fix |
|---|---|
| Concurrent capture could reuse IDs or race with pause; original packet details were lost and Song Position bytes were reversed. | `ed984e0` — synchronized admission, preserved exact bytes, corrected decoding/forwarding. |
| Group timeout depended on device timestamps; final updates/NoteOff observations could be lost or reappear after clear. | `27ff809` — receipt-time expiry and lossless completion/clear handling. |
| Same-count device changes were missed; resource cleanup and delayed topology notices could affect the wrong session. | `515bef2` — owned resources, identity-based reconciliation, current topology hydration. |
| Recording could appear active while capture was paused; stale cleanup or source loss could corrupt another recording session. | `a61421b` — acknowledged, source-owned recording and restoration of prior capture state. |
| Text editing/composition/dialog shortcuts could select or delete unrelated stream data. | `5309777` — shortcut scoping and explicit destructive-action scope. |
| Filter highlight and actual rows could disagree; inspectors/copy operations could show stale values or fabricated raw bytes. | `eb6f614` — consistent filtering, identity-based live inspection, exact-byte and recoverable copy behavior. |
| Concurrent CLI capture could exceed `--max`; trailing spy flags were ignored; broken pipes and output failures violated error contracts. | `0f38928` — exact admission limits, argument handling, and owned error exits. |
| Filtered/selected export was missing or ambiguous; profile/output read failures could appear empty or overwrite newer state. | `c3dbfc9` — explicit retained export scopes and recoverable, ordered operation results. |
| Interrupted note interactions or output changes could lose a pending/failed NoteOff release. | Functional portion of `a211936` — output-bound note ownership and durable release retry. Native receiver silence remains unverified. |
| Analytics initialized without a safe consent boundary; remote surveys made support dependent on network/SDK state. | `5c21d31` — owner-requested PostHog removal, no replacement analytics, explicit support and local diagnostic copy. |

## Evidence limits

- Browser fixtures do not certify native WebView rendering, OS clipboard/dialog/menu
  behavior, or physical MIDI receivers.
- The B2 backend workload was verified on this machine (darwin/arm64, go1.25.4); B3's
  browser/native latency budget remains an unmeasured acceptance gap.
- Missing platform/signing/security evidence and dependency advisories are not
  automatically confirmed application bugs; no additional modernization or release work
  is proposed here.
