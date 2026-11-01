---
title: "MIDIScout Hardening and Desktop Refinement - Plan"
type: "fix"
date: "2026-09-09"
artifact_contract: "ce-unified-plan/v1"
artifact_readiness: "implementation-ready"
product_contract_source: "ce-plan-bootstrap"
execution: "code"
---

# MIDIScout Hardening and Desktop Refinement - Plan

> **Stopped by the owner — 2026-09-11; findings re-authorized 2026-11-01.** The broad implementation, UI refinement, and shipping workflow below were paused. The owner later re-authorized resolving the concrete bugs and missing functionality recorded in [functional findings](../bugs-and-missing-functionality.md); those resolutions do not re-authorize the broader UI refinement or shipping workflow. Existing code changes have not been reverted; prior technical checks do not constitute owner approval of the UI. The remainder of this plan is historical, not an active work queue.

## Goal Capsule

**Objective:** Musicians and developers can trust MIDIScout to capture, inspect, emulate, and export MIDI in a comfortable desktop workspace, and maintainers can verify and distribute the resulting app with confidence.

**Means:** Regression-first hardening and refinement of the existing Go/Wails/React application (KTD1).

**Authority:** Current user instructions and repository instructions take precedence over this plan. Requirements own product behavior; KTDs own implementation choices within those requirements. Units and examples do not override either. The audited source is `27c71d85155c9e8c338ef46dedca6204a1438a74` on `origin/main`.

**Execution profile:** Full audit, including UI refinement, on one coherent implementation branch and PR. The receiving user authorized execution, review, commits, push, and an open PR, then explicitly selected “Proceed with recommendations” for the six review resolutions, defaults, and test boundaries.

**Readiness gate:** Resolved. Exact-byte preservation, Follow live transitions, grouped-filter export membership, Preferences navigation, zero-loss performance acceptance, and release-secret isolation are incorporated in their owning requirements and units below. Q1–Q3 remain bounded external acceptance gates; readiness does not claim those checks passed.

**Product Contract preservation:** Clarified R2/R9, R11, R16–R19, and R23 and their acceptance examples with the user-approved review resolutions; no narrowing of R1–R30 or change to stable IDs.

**Tail ownership:** The receiving implementer owns branching, regression tests, implementation, independent review, commits, push, and PR creation after the user authorizes execution. Merging, creating release tags, publishing a release, provisioning credentials, and changing repository security settings require separate authority.

**Stop conditions:** Stop the affected unit if it requires destructive worktree changes, a breaking public-data migration, unapproved external access, or unresolved owner input. Continue independent low-risk units. Missing signing credentials or platform evidence must remain visible blockers, not fabricated passes. Subagent infrastructure failure is not permission to switch execution protocols.

## Product Contract

### Summary

Fix capture integrity and misleading UI behavior first. Make tests and reproducible builds prerequisites for packaging. Refine the desktop workspace around clear capture state, contextual controls, keyboard access, and visible recovery. Harden versioning and release publication without changing the application framework.

### Problem Frame

The existing feature set is useful, but concurrency and clock defects can corrupt its account of MIDI activity. UI state sometimes contradicts the applied filter or recording state, and shortcuts can delete data while a user edits text. The supported minimum window clips controls. Builds pass without running the test suites, while release trust boundaries and artifact identity need work.

### Key Decisions

- **Implement the full audit, including UI refinement.** The user chose this over release-blocker-only or concrete-fixes-only work. Governs R1–R30. (session-settled: user-directed — chosen over narrower fixes: the requested scope includes the broader desktop, dependency, and release recommendations.)
- **Retain the current product and framework.** A rewrite does not solve the observed reliability problems. This is the audit's recommendation, not permission for a new architecture. Governs R30.
- **Remove PostHog entirely; do not replace analytics.** On 2026-09-11 the owner answered “just remove posthog” after reviewing the SDK-revocation evidence and alternatives. This supersedes the earlier minimal opt-in analytics default. Static support links and explicitly copied local diagnostics remain; no remote surveys, rating/free-text telemetry, substitute transport, or nonfunctional consent switch. Preferences explains the no-analytics behavior and About reaches that same Privacy section with focus restoration. Governs R17–R18/U12. (session-settled: user-directed — chosen over retaining either the SDK or a direct capture API.)
- **Use a quiet, warm instrument-panel direction.** Precision and reduced uncertainty take precedence over decoration. This is the user-approved direction for this audit, not an existing Yonko Level design specification. Governs R14–R18. (session-settled: user-approved — chosen over a new visual identity: retain the existing warm orange and refine usability.)

### Requirements

#### Capture and data truth

- R1. Every admitted MIDI message has a unique, stable ID under concurrent callbacks and capture-state changes. Pause, clear, and trimming must not reuse IDs within a Scout lifetime.
- R2. Physical and virtual inputs produce equivalent decoded messages for the same bytes. Preserve supported channel/system messages and existing clock/active-sensing defaults. Retain an immutable copy of the original packet at admission for exact GUI inspection, without changing normalized fields or established CLI/export JSON.
- R3. Group inactivity uses elapsed receipt time and a 500 ms idle threshold. Device timestamps remain separate from timeout bookkeeping.
- R4. Completed groups retain the final observed values, extrema, samples, and available correlated message IDs, including updates received in the same animation frame as completion. Clear or removal must not resurrect a stale group.
- R5. Device topology reflects identity changes even when device counts stay equal. Removed listeners, owned ports, timers, and goroutines are cleaned up without shutting down unrelated devices.
- R6. Profile recording never reports success while capture is discarding its input. From Paused, it offers an explicit **Resume & Record** action and restores the prior capture state when that session ends or is cancelled.
- R7. Editing text, using IME composition, operating a dialog, or switching modes cannot invoke unrelated selection or destructive shortcuts. Native text editing remains intact.
- R8. The highlighted filter, visible rows, and active view agree across mode changes. A filter for an ungroupable MIDI type switches to Messages rather than silently showing all groups.
- R9. An open inspector follows the current identity of its subject through updates and completion. Removal or trimming produces an explicit unavailable state rather than stale details. Exact-byte copying uses the preserved original packet, never reconstructed normalized fields; unavailable packet data is disclosed rather than fabricated.
- R10. For positive N, CLI `--max N` admits at most N matching messages under concurrent bursts; `--max 0` retains unlimited capture. Completion, signals, encoding failures, and shutdown preserve the documented stdout/stderr contracts.

#### Desktop workflows and trust

- R11. Export offers all retained, filtered retained, or selected retained messages, with a truthful scope and count. Messages filtered export includes visible raw rows; Events filtered export includes deduplicated retained raw members of visible groups, with group/message counts and incomplete-history disclosure. Cancellation is neutral, and errors are visible and recoverable.
- R12. Destructive actions target only the active context and require deliberate confirmation showing their scope. Deleting saved profiles is distinct from clearing capture history.
- R13. Device, routing, export, profile-load, and profile-save operations distinguish pending, success, empty, and failure states. Failed reads do not masquerade as empty libraries, and retry preserves useful user input.
- R14. All controls remain reachable at the supported 768×590 minimum and at 1024×768. Toolbar overflow, sidebar collapse, and inspector sizing adapt without clipping or hiding the remaining stream workspace.
- R15. Rows and controls support keyboard operation, semantic selection/expansion, visible focus, and relevant native menu commands. Emulation sends remain explicit and must not leave notes sounding after an interrupted interaction.
- R16. Monitor and Emulate expose contextual controls, truthful Capturing/Paused state, and explicit Follow live behavior. Follow live starts On; scrolling away, selecting/inspecting a row, or choosing a non-chronological sort switches it Off without pausing capture. Explicit On restores newest-first chronological order and reveals the newest matching row without clearing selection or inspection. Preserve On/Off across mode/view changes, stable selection under traffic, and existing persisted workspace preferences.
- R17. Appearance supports system/light/dark, local typography, tabular numeric alignment, legible density, and reduced motion. A persistent keyboard-reachable Preferences entry and matching native command work in both modes with the sidebar collapsed; Preferences owns appearance and truthful Privacy information. Status meaning does not rely on color alone.
- R18. Remove PostHog and all analytics/survey collection, dependencies, initialization, device/person-property reporting, and build-key requirements; introduce no replacement analytics. Existing analytics settings cannot re-enable collection. Preferences explains this behavior and About opens/focuses that same Privacy section; closing restores invoking focus. Static support links and explicitly copied local diagnostics remain useful offline, with no automatic send or remote survey dependency.
- R19. Retention and rendering remain bounded during sustained streams and long active events. Zero capture loss is a correctness prerequisite for both full performance workloads: reconcile generated, admitted, and emitted supported-message totals, accounting separately for disabled-message defaults, retention eviction, and visual sample reduction. Counts remain truthful, and performance meets the budgets in Success Criteria.

#### Contributor and release confidence

- R20. A clean checkout has one documented verification entry point and one locked frontend package-manager contract. Local and CI toolchain versions are declared and aligned.
- R21. Dependencies are modernized and advisories are triaged by reachability, with scheduled update/security checks. Known tooling findings are not misrepresented as exploitable packaged-app vulnerabilities.
- R22. GUI, CLI, native metadata, artifact names, and About/support information identify the same validated version and commit. Existing distributed identity is preserved unless an approved migration is supplied.
- R23. PR validation is unsigned and read-only, with no signing credentials or publication capability. Privileged release jobs run only for trusted, validated release inputs. Owner evidence must verify that signing/notarization credentials exist exclusively in the protected release environment, with no repository/organization copies accessible to PR workflows, including a modified same-repository workflow. Read-only token permissions alone do not establish secret isolation.
- R24. Publication requires all supported platform artifacts and checks to succeed. A single publisher verifies the complete draft before making it public, with explicit prerelease handling.
- R25. Actions and downloaded executable build tools are pinned and verified. Final signed/package bytes have checksums and attributable build provenance.
- R26. Windows distribution has Authenticode signing and timestamp verification through an owner-approved provider. Portable artifacts are not described as installers.
- R27. Downloaded macOS, clean Windows/WebView2, and AppImage launch checks support the advertised compatibility claims. Native MIDI and physical receiver checks are recorded separately from browser fixtures.
- R28. Installation, contributor, support, and release documentation match the actual artifacts and prerequisites. Local packaging stops on signing or notarization failure.
- R29. Frontend tests, meaningful Go tests, CLI validation, and applicable race checks are enforced before release publication. New regressions are proven at real behavior boundaries rather than by testing mocks alone.
- R30. Preserve Go/Wails/React, existing profile files, established CLI/JSON contracts, saved workspace preferences, grouped visualizations, and native save dialogs. Keep the recently fixed profile-save retry/name preservation and CC trailing-value behavior covered.

### Approved Defaults and Deferred Questions

The receiving user explicitly approved these defaults and the six review resolutions after their trade-offs were presented; the 2026-09-11 removal decision above supersedes the original opt-in analytics default. They do not authorize inventing credentials, weakening protection, or claiming an established design system. (session-settled: user-approved — chosen over unresolved implementation choices: use explicit recording, no analytics, truthful data, predictable navigation, and fail-closed release gates. Governs R2, R6, R9, R11–R19, R22–R27.)

| Topic | Proposed default / bounded decision | Gate |
|---|---|---|
| Recording from Paused | Apply R6 through an explicit user action. Backend session ownership controls restoration; pause is unavailable during an active recording except by ending that session. | No launch blocker. Surface the behavior in the recording UI and tests. |
| Analytics | Remove PostHog entirely with no replacement collection, including for legacy installations with saved consent. Keep truthful Privacy information and static support/local diagnostics. | Owner-directed 2026-09-11; supersedes the earlier opt-in default. SDK/transport/revocation implementation is no longer required. |
| Destructive actions | Use accessible confirmation rather than a new undo/history subsystem. Raw-message deletion operates in Messages; it is not inferred from hidden selections in Events or Emulate. | No launch blocker. |
| Bundle identifier | Retain `com.wails.MIDIScout` while fixing visible branding/version metadata. Assess preference, profile-path, signing, and OS identity effects before proposing a replacement. | Deferred owner decision Q1; blocks identifier migration only. |
| Signing and release protection | Use existing authorized facilities only with owner evidence of exclusive protected-environment credential scope; repository/organization copies accessible to PR workflows are incompatible. Do not buy certificates, extract credentials, create secrets, or weaken protection. | Deferred owner gate Q2; missing provider, environment approval, or secret-isolation evidence blocks signed-distribution acceptance. Remediation requires separate owner authorization. |
| Supported OS baselines | Preserve published claims until tested, but do not certify them from a modern-runner build. Propose a tested support table with evidence. | Deferred owner decision Q3 if the oldest advertised baseline cannot be supported or tested. Do not silently raise it. |
| Suite visual identity | Preserve warm orange, use local system UI/monospace fonts, neutral surfaces, and signal-specific colors. | No launch blocker. A subsequently supplied Yonko Level specification requires reconciling this approved direction with the owner. |
| Dependency versions | Select maintained, mutually compatible versions from official sources at execution time. Retain React 18 unless a required upgrade is independently justified. | Deferred technical selection, not permission to perform a framework rewrite. |

Q1–Q3 do not independently block planning the regression-first core units; they are bounded gates on the named operations. The Goal Capsule's review-readiness gate applies before execution. An unresolved external gate remains blocked even if an implementation PR is opened.

### Acceptance Examples

- AE1. Concurrent real handler callbacks from two synthetic inputs produce 400 stored/emitted messages with 400 distinct IDs; racing pause/resume has no Go race report. Covers R1, R2.
- AE2. A controller update at receipt time T is active at T+499 ms and eligible to end at T+500 ms. A new update resets that deadline regardless of the device timestamp value. Covers R3.
- AE3. Start, update, and end delivered before the next RAF produce one completed group with the final value, both observed message IDs, and correct extrema. Clearing before RAF leaves no resurrected entry. Covers R4.
- AE4. While capture is paused, recording presents Resume & Record. Accepting it captures a control; Done or Cancel restores Paused, while saving can be retried without losing the recording or name. Covers R6, R13, R30.
- AE5. Backspace in a control-name input edits the text and emits no `delete_messages`. Cmd/Ctrl+A selects its text rather than the stream. The same safety holds for contenteditable, composition, and modal focus. Covers R7, R12.
- AE6. Choosing SysEx from Events opens Messages with only SysEx rows. Monitor → Emulate → Monitor preserves the selected filter and matching highlight. Covers R8, R16.
- AE7. An inspected live event becomes completed without closing the inspector. Trimming its subject shows that the entry is no longer retained. Covers R9.
- AE8. At 768×590, Export, filters, capture control, and routing remain reachable by keyboard and pointer. Emulate provides Profiles/Output and an inline Enable MIDI Output action, without creating a connection until requested. Covers R14–R16.
- AE9. Export selected snapshots only the selected retained IDs even if new traffic arrives during the native save dialog. For one visible note group containing NoteOn ID 1, aftertouch ID 2, and NoteOff ID 3, Events filtered export reports one group/three messages and includes IDs 1, 2, 3 once each; Messages filtered to NoteOn reports one message and includes only ID 1. If ID 1 was already evicted, Events discloses incomplete history and offers only retained IDs 2, 3; further disappearance before backend snapshot requires a fresh scope choice. A cancelled dialog creates no file and no error toast. Covers R11.
- AE10. A failed Windows job leaves no public release. A fork PR runs tests/builds without signing secrets; an untrusted dispatch or malformed tag cannot reach the publisher. Covers R23, R24.

### Success Criteria

In addition to satisfying R1–R30:

- All nine concrete audit regressions have permanent behavior tests, and the four P1 behavior defects fail before their fixes and pass afterwards.
- Both full workloads below require exact reconciliation of generated, admitted, and emitted supported-message totals with zero capture loss before speed/heap results may pass. Account separately for disabled-message defaults, retention eviction, and intentional visual sample reduction; none is evidence of missing admitted MIDI being acceptable.
- On the same named machine and build configuration, a 60-second synthetic stream at 1,000 messages/second across two devices keeps p95 interaction-to-paint latency below 100 ms and p95 visible-event age below 200 ms. Record baseline and final measurements; browser and native results are separate.
- A ten-minute held-note/controller workload at 500 updates/second has bounded retained records and samples. After warm-up, comparable settled heap samples at minutes 5 and 10 differ by no more than 10%; investigate native RSS separately rather than treating GC noise as data loss.
- The supported-window and keyboard checks pass for both views and modes in light/dark appearance, with system/reduced-motion behavior covered.
- A cold reader can identify which acceptance checks are automated, native/manual, blocked, or not performed from the PR evidence. An unperformed check is never counted as passing.

The performance budgets are approved acceptance targets, not measured baseline results. Record any justified change to the workload or budget with owner approval instead of moving the target after measurement.

### Scope Boundaries

Included: every concrete finding and recommendation in the full audit, through the requirements and units below. Add only refactors needed to expose these behavior seams or remove demonstrated performance bottlenecks.

Not included: a framework rewrite, decorative glass-heavy redesign, cloud sync, monetization implementation, a new installer format, or a complex auto-updater. A Releases/Check for Updates link is sufficient for this iteration. Do not merge, tag, or publish as part of implementation.

### Deferred to Follow-Up Work

A bundle-ID migration or changed OS support promise requires Q1/Q3 resolution. Signing setup and platform/hardware checks may need owner participation under Q2/Q3. These remain tracked audit acceptance gaps, not silent deletions from scope; they may prevent claiming the full audit complete. Any unrelated defects discovered during implementation should be reported separately unless necessary for an owning R-ID.

## Planning Contract

### Key Technical Decisions

- KTD1. Keep Go/Wails v2, React, and the EventEmitter boundary under R30. Use narrow injected seams for clock, device enumeration, file/dialog I/O, and output writers; avoid a general service-framework rewrite.
- KTD2. Own ID allocation and capture state in Scout under R1–R2. Retain each atomic allocation result locally, share physical/virtual decoding, and define callback admission/stop behavior without holding internal locks across arbitrary emitter calls. Store a defensive original-packet copy outside the public JSON representation; the GUI adapter exposes an additive exact hexadecimal packet field. Preserve existing CLI/export JSON keys and normalized MIDI fields, including historical NoteOff normalization. Uniqueness does not imply globally ordered arrival across independent ports.
- KTD3. Use an injectable receipt clock with monotonic elapsed-time semantics under R3. Keep transport/display timestamps unchanged unless a separate compatibility migration is approved; clear/reset operations use the same receipt-time domain.
- KTD4. Make event completion a lossless merge boundary under R4. Flush pending UI patches before finalization, reject stale queued work after clear/unmount, and carry enough final data through the Wails event contract to avoid losing the last observation.
- KTD5. Keep capture state authoritative in Go under R6/R16. A recording session remembers and restores its prior state exactly once on non-shutdown terminal paths. Shutdown releases recording ownership and owned resources without restoring a running session. UI state is an acknowledged projection, not an optimistic second source of truth.
- KTD6. Use one controlled workspace model for mode, view, filters, selection, inspected identity, and Follow live under R7–R9/R16. Scope keyboard and native commands through the same applicability rules, and derive current rows/details rather than storing snapshots.
- KTD7. Resolve GUI export IDs to one backend snapshot before opening the save dialog under R11. Reuse encoding helpers with CLI where useful; keep existing binding compatibility or regenerate all affected Wails callers together. Never fall back from a requested scope to all messages.
- KTD8. Use existing React/Tailwind/DaisyUI structure with a small shared token layer under R14–R18. Add components only around real ownership boundaries, especially to avoid further growth of `App.tsx`.
- KTD9. Measure before choosing batching, virtualization, or downsampling under R19. Bound raw history, completed groups, per-group samples, and retained correlation IDs while keeping lifetime message counts distinct from retained data. Preserve first/last values, extrema, duration, and the final CC value.
- KTD10. Use npm with `package-lock.json`, locked installs, and a documented root verification wrapper under R20/R29. Run the frontend build before root Go build/test commands that embed `frontend/dist`.
- KTD11. Derive build identity once from a validated version and source commit under R22. Generate platform-compatible numeric metadata without dropping the display prerelease identity; no hand-edited release constants or generated-binding hacks.
- KTD12. Separate untrusted validation, trusted platform packaging/signing, and single-point publication under R23–R25. Publisher inputs are the exact successful build artifacts plus a version/commit/platform manifest, not new binaries rebuilt in the publishing job.

### High-Level Technical Design

These sketches express the contracts above; their owning R/KTD entries resolve any discrepancy.

**Capture and projection topology — KTD1–KTD7:**

```mermaid
flowchart LR
  P[Physical inputs] --> C[Scout admission and shared decoding]
  V[Virtual inputs] --> C
  C --> S[Bounded raw store]
  C --> G[Grouped event store and receipt clock]
  C --> E[EventEmitter boundary]
  G --> E
  E --> R[Profile recorder]
  E --> W[Wails bridge]
  W --> UI[Controlled workspace projection]
  S --> X[Scoped export snapshot]
  UI --> X
```

**Recording lifecycle — R6/KTD5:**

```mermaid
stateDiagram-v2
  Paused --> RecordingRestorePaused: Resume & Record
  Capturing --> RecordingRestoreCapturing: Record
  RecordingRestorePaused --> Paused: Done / Cancel / terminal failure
  RecordingRestoreCapturing --> Capturing: Done / Cancel / terminal failure
  Paused --> Capturing: Resume
  Capturing --> Paused: Pause
```

Saving the completed recording is a separate retryable operation. A save failure must not restart capture or discard the completed recording. Shutdown releases recording ownership and owned resources without trying to restore a running session.

**Same-frame completion protocol — R4/KTD4:**

```mermaid
sequenceDiagram
  participant B as Backend
  participant Q as Pending UI updates
  participant E as Event projection
  B->>E: Start
  B->>Q: Update
  B->>Q: End received
  Q->>E: Merge queued update
  Q->>E: Apply final completion data
  Note over Q,E: Clear/unmount invalidates old queued work
```

**Mode and filter applicability — R7–R8/R15–R16:**

| Context | Stream controls | Filter behavior | Selection/commands |
|---|---|---|---|
| Monitor / Events | Capture, view, Follow live, scoped export | Groupable types remain here; other types choose Messages | Event selection/inspection; no hidden raw-message deletion |
| Monitor / Messages | Capture, view, Follow live, scoped export | Exact supported message-type filter | Raw-row selection, inspection, confirmed deletion |
| Emulate | Profiles, output, recording, send controls | Monitor filter preserved but not misleadingly displayed | No monitor selection shortcuts or accidental capture deletion |
| Editable/dialog/composition | Context's own controls | No global keyboard mutation | Native editing and modal focus win |

**Release trust and complete-set gate — KTD12:**

```mermaid
flowchart TD
  PR[PR or ordinary branch input] --> UV[Unsigned read-only tests and builds]
  TAG[Trusted release tag] --> TV[Validate version and approved source]
  TV --> VG[Verification gate]
  VG --> ENV[Owner-protected release authorization]
  ENV --> MAC[macOS sign notarize staple repackage]
  ENV --> WIN[Windows sign and timestamp]
  ENV --> LIN[Linux pinned packaging and smoke]
  MAC --> SET[Verify complete manifest hashes and checks]
  WIN --> SET
  LIN --> SET
  SET --> DRAFT[Assemble and verify draft]
  DRAFT --> PUB[Single publication step]
```

No path from unsigned PR artifacts leads to the privileged publisher. Any missing or failed required input prevents publication.

### Sequencing and Integration Constraints

Use the dependency index below, not multiple independent edits to shared files. U1–U5 establish trustworthy capture. U6–U12 refine the desktop and its data model. U13 measures the completed stream paths. U14–U17 complete the build/release contract. U18 integrates evidence and documentation.

The CLI and dependency units can be developed independently after their prerequisites. `App.tsx`, `Toolbar.tsx`, event payload types, generated bindings, and CI workflows are integration choke points: one writer owns each cwd/worktree. Parallel writers require isolated worktrees and an explicit integration owner. Managed worktree allocation requires a clean source checkout; preserve the plan on the implementation branch before allocating, rather than stashing or discarding unrelated files.

At execution, inspect `git status`, `git worktree list`, and remote state first. Create a new branch from current `origin/main` without switching or resetting the dirty worktree that owns local `main`. If main has advanced beyond the audit, revalidate affected findings and adjust stale units rather than reintroducing already-fixed behavior.

### System-Wide Risks

- ID and capture synchronization touch callbacks, recorder delivery, deletion, and shutdown. Test those together; do not fix only the global counter.
- Retention changes affect inspector availability, grouped counts, export scope, and profile fidelity. Sample reduction must never alter recorded/sent MIDI values.
- Additive Wails fields require matching Go/frontend tests and regenerated bindings. Preserve existing profile JSON and CLI output contracts.
- Appearance and menu changes need native WebView/accessibility evidence; Chromium screenshots prove only the fixture environment.
- Modernizing tooling can change the browser/OS baseline. Resolve Q3 rather than quietly narrowing compatibility.
- Signing/provider and release-environment configuration cannot be inferred from the existence of secret names in YAML.

## Implementation Units

### Unit Index

| Unit | Title | Primary files | Depends on |
|---|---|---|---|
| U1 | Enforced behavior verification | `frontend/src/test/`, `scripts/`, `.github/workflows/ci.yml` | — |
| U2 | Race-free capture and decoding | `devices/midi.go`, `devices/store.go` | U1 |
| U3 | Correct timing and group finalization | `devices/event_store.go`, `frontend/src/hooks/useGroupedEvents.ts` | U2 |
| U4 | Topology and resource lifecycle | `devices/midi.go`, `devices/virtual.go` if present | U2 |
| U5 | Recording and authoritative capture | `app.go`, `wails_emitter.go`, recording UI | U2, U3 |
| U6 | Safe keyboard and selection | `frontend/src/App.tsx`, both tables | U1 |
| U7 | Truthful filters and live inspector | `FiltersBar.tsx`, `EventsDisplay.tsx`, `App.tsx` | U3, U6 |
| U8 | Exact CLI admission and exits | `cmd/midiscout-cli/` | U2 |
| U9 | Scoped export and recoverable operations | `app.go`, `Toolbar.tsx`, `useProfiles.ts` | U5, U7, U8 |
| U10 | Contextual adaptive desktop shell | `SideNav.tsx`, `Toolbar.tsx`, `main.go` | U5, U6, U7, U9 |
| U11 | Appearance and typography | `style.css`, `tailwind.config.js`, `index.html` | U10 |
| U12 | No analytics and offline support | `App.tsx`, PostHog removal, `FeedbackModal.tsx`, Privacy/support, dependency/build-key references | U10 |
| U13 | Bounded stream performance | stores, grouped hook, both tables | U3, U7, U9, U10 |
| U14 | Toolchain and dependency modernization | package manifests/locks, `go.mod`, `wails.json` | U1 |
| U15 | Build identity and About | native metadata, CLI version, About UI | U14 |
| U16 | Release trust and atomic publication | `.github/workflows/`, release helper tests | U1, U14, U15 |
| U17 | Signed packages and compatibility checks | packaging scripts, release jobs, smoke harnesses | U16 |
| U18 | Integration evidence and accurate docs | `README.md`, `CLAUDE.md`, `docs/releasing.md`, QA docs | U1–U17 |

### U1. Establish enforced behavior verification

**Goal:** Make existing and new user-contract tests an enforced, discoverable prerequisite.

**Requirements:** R20, R29, R30. **Dependencies:** None.

**Files:** `frontend/package.json`, `frontend/src/test/setup.ts`, `frontend/src/test/` bridge fixtures, `frontend/src/App.test.tsx` (new), `devices/scout_emitter_test.go`, `app_test.go` (new), `scripts/verify.sh` (new), `.github/workflows/ci.yml`, `README.md`.

**Approach:** Establish the seams in KTD1/KTD10 without changing behavior to make tests pass. Add an unsigned CI verification job and wire it as a required packaging dependency; U16 owns the wider privilege split. Replace the mock-emits-to-itself assertion with actual handler characterization. Keep fixtures deterministic and disposable.

**Execution note:** First prove the harness reaches real handlers and App/Wails subscriptions, then add each regression in its owning unit. Do not commit a permanently failing mainline suite.

**Test scenarios:**
- A clean checkout installs the locked frontend, tests/builds it, then runs Go tests/vet and compiles the CLI despite initially absent `frontend/dist`.
- A deliberately failing frontend or Go test makes verification/CI fail before packaging publication is eligible.
- App mount/unmount subscribes and cleans up only its own listeners; mocked bridge failures reach the UI test rather than being swallowed.

**Verification:** Existing 53 frontend tests still pass, real handler characterization is meaningful, and the documented wrapper and unsigned job run the same checks.

### U2. Make concurrent capture reliable

**Goal:** Eliminate duplicate IDs and listening-state races without changing MIDI decoding semantics.

**Requirements:** R1, R2, R29, R30; AE1. **Dependencies:** U1.

**Files:** `devices/midi.go`, `devices/store.go`, `wails_emitter.go`, frontend raw-message type, existing virtual-input handler location, `devices/midi_test.go`, `devices/scout_emitter_test.go`, and GUI/CLI payload compatibility tests (extend/create as appropriate).

**Approach:** Apply KTD2, including original-packet preservation and additive exact-hex GUI delivery before U7. Extract only the common decoding/admission path needed by physical and virtual listeners; preserve the EventEmitter boundary.

**Execution note:** Capture the duplicate-ID and pause races with failing tests before replacing synchronization.

**Test scenarios:**
- Covers AE1. Concurrent callbacks have exact count and unique IDs under `-race`; separate Scout instances do not share capture state.
- Raw MIDI tables cover NoteOn/NoteOff, zero-velocity NoteOn, CC, program, poly/channel pressure, pitch boundaries, SysEx, and supported system/transport messages.
- Original bytes `80 3C 45` remain exact after callback-buffer reuse; the inspector receives release velocity `45` rather than synthesized zero. Physical/virtual payloads agree, and existing normalized fields and CLI/export JSON shapes are unchanged.
- Pause rejects new admissions; resume works; clear and retention trimming never reuse an allocated ID.
- Malformed/unsupported bytes do not panic, and physical/virtual input fixtures produce equivalent supported payloads.

**Verification:** Race-enabled real-handler tests pass repeatedly, payload characterization remains compatible, and no copied physical/virtual decoder is left behind.

### U3. Correct group clocks and finalization

**Goal:** Make grouped observations temporally correct and lossless at completion.

**Requirements:** R3, R4, R9, R30; AE2, AE3. **Dependencies:** U2.

**Files:** `devices/event_store.go`, `devices/events.go`, `devices/event_store_test.go`, `frontend/src/hooks/useGroupedEvents.ts`, `frontend/src/hooks/useGroupedEvents.test.ts`, `frontend/src/types/events.ts`.

**Approach:** Apply KTD3/KTD4 across backend payloads and frontend scheduling. Characterize whether terminating MIDI messages contribute IDs/counts; preserve the complete observed sequence when fixing that seam.

**Test scenarios:**
- Covers AE2. Fake-clock 499/500/501 ms boundaries, refreshed activity, unrelated int32 device times, and clear/reset all obey receipt-time inactivity.
- Covers AE3. Start/update/end before RAF preserves the final point, IDs, min/max, duration, and completion status; update followed by clear/unmount cannot reappear.
- NoteOn/aftertouch/NoteOff and controller bursts preserve every observed member represented by the contract, including a final value outside the previous extrema.
- A completion for an already removed subject does not create a ghost event; late scheduled work cannot mutate a new capture epoch.

**Verification:** Backend clock tests use no wall-clock sleeps, controlled-RAF tests fail on the old behavior, and Wails payload integration proves the end-to-end final value.

### U4. Reconcile device identities and resource ownership

**Goal:** Keep topology current and release only resources owned by this Scout/session.

**Requirements:** R5, R13, R29. **Dependencies:** U2.

**Files:** `devices/midi.go`, device/virtual-port lifecycle implementation located from `devices/`, `devices/device_lifecycle_test.go` (new), relevant CLI virtual/spy tests.

**Approach:** Inject enumeration and port-lifecycle seams under KTD1. Compare actual endpoint identities rather than map lengths; make startup/shutdown and failed partial setup idempotent.

**Test scenarios:**
- Enumeration `{A} → {B} → {B}` emits one replacement update, closes A once, and does not reopen B repeatedly.
- Disconnect/reconnect, enumeration failure, open failure, and empty topology preserve truthful state and expose an actionable error.
- Repeated shutdown and partially initialized sessions stop timers/listeners without races or goroutine leaks.
- Closing an owned virtual port does not close an unrelated input or output; no physical device is used by automated tests.

**Verification:** Deterministic lifecycle tests and race checks pass; the existing OS virtual-MIDI round trip still cleans up its own resources.

### U5. Make recording and capture state authoritative

**Goal:** Fulfil recording from both Capturing and Paused without losing retryable recordings.

**Requirements:** R6, R13, R16, R30; AE4. **Dependencies:** U2, U3.

**Files:** `app.go`, `wails_emitter.go`, `app_test.go`, `frontend/src/App.tsx`, `frontend/src/hooks/useProfiles.ts`, `frontend/src/components/emulation/RecordProfileModal.tsx`, corresponding `.test.tsx` files, generated Wails bindings.

**Approach:** Apply KTD5. Separate recording termination from profile persistence and reconcile initial capture state with backend acknowledgement.

**Test scenarios:**
- Covers AE4. Resume & Record captures actual handler events, then restores Paused on Done and Cancel; a session started Capturing restores Capturing.
- Start failure, duplicate stop/cancel, modal closure, and shutdown release recording ownership exactly once.
- Save failure retains completed controls and name; retry succeeds without recapturing or changing restored capture state.
- Attempts to pause through another UI/native command during active recording cannot silently starve the recorder; the UI explains the available stop action.

**Verification:** App-to-handler-to-recorder integration tests pass, existing profile persistence regressions remain green, and native smoke distinguishes recording from capture state.

### U6. Scope keyboard actions and selection

**Goal:** Make text editing and stream navigation safe in every workspace context.

**Requirements:** R7, R12, R15, R16; AE5. **Dependencies:** U1.

**Files:** `frontend/src/App.tsx`, `frontend/src/components/MessagesTable.tsx`, `frontend/src/components/events/GroupedEventsTable.tsx`, `frontend/src/utils/keyboardScope.ts` and `.test.ts` (new if needed), component/App tests.

**Approach:** Apply KTD6. Use accessible row semantics and a bounded focus model; keep message and group selection identities distinct. Route destructive operations through R12 confirmation rather than global key side effects.

**Test scenarios:**
- Covers AE5. Input, textarea, select, contenteditable ancestors, composition, prevented events, and modal focus never trigger stream deletion or select-all.
- Arrow keys navigate rows, Enter inspects, Cmd/Ctrl-click toggles, Shift selects a range, and Space/Enter operate focused controls.
- Hidden selections cannot delete messages in Events or Emulate; trim/clear removes unavailable IDs and leaves no unrelated selection target.
- Confirmation names the intended count/scope, Cancel emits no mutation, and focus returns to the invoking control.

**Verification:** Real DOM keyboard events and Wails-spy assertions cover both allowed and forbidden actions; selection remains stable while new messages arrive.

### U7. Unify filters and live inspection

**Goal:** Keep displayed filter state and inspected data truthful through updates and mode changes.

**Requirements:** R8, R9, R16; AE6, AE7. **Dependencies:** U3, U6.

**Files:** `frontend/src/App.tsx`, `frontend/src/components/FiltersBar.tsx`, `frontend/src/components/events/EventsDisplay.tsx`, inspector/detail components, related `.test.tsx` files.

**Approach:** Apply KTD6. Drive filter options and highlight from controlled state, and resolve the inspector from the current retained ID. Add copy-value/note/raw-byte affordances with accessible success/failure feedback.

**Test scenarios:**
- Covers AE6. SysEx, program, clock, and transport filters never map silently to all groups; mode switching preserves the filter/highlight pair.
- Covers AE7. Update/end changes the open inspector immediately; trimming, clear, and deletion show unavailable data rather than a stale Active label.
- Empty states distinguish no device, paused capture, no matches, and unsupported group representation.
- Copy uses the displayed current value or exact raw bytes; clipboard rejection is visible and does not claim success.

**Verification:** App-level fixtures prove filtering, selection, inspector lifecycle, and copy behavior across both views.

### U8. Enforce CLI bounds and exit contracts

**Goal:** Make automation receive exact, well-formed bounded captures and reliable termination.

**Requirements:** R10, R29, R30. **Dependencies:** U2.

**Files:** `cmd/midiscout-cli/cmd_listen.go`, `cmd_export.go`, `cli_emitter.go`, `filters.go`, corresponding `_test.go` files.

**Approach:** Configure limits before listeners start. Serialize matching-message admission, counters, and writer access; reject admission after completion rather than relying on asynchronous shutdown.

**Test scenarios:**
- A concurrent burst with `--max 10` produces exactly ten matching JSONL rows and one completion signal; nonmatching rows consume no budget.
- Export caps, duration expiry, and the documented zero/unlimited or invalid-limit semantics hold without changing established flags accidentally.
- No devices, invalid filters, writer/encoding failure, interrupt, and repeated shutdown have deterministic exit/error behavior.
- JSON/CSV round trips cover quoting, device names, system messages, and stdout data versus stderr structured logs.

**Verification:** Race-enabled CLI tests prove admission bounds and parse the emitted output; a built CLI `version`/device-list smoke remains valid.

### U9. Add scoped exports and recoverable operations

**Goal:** Make data operations match their labels and give users a usable recovery path.

**Requirements:** R11–R13, R30; AE9. **Dependencies:** U5, U7, U8.

**Files:** `app.go`, `app_test.go`, export encoding helpers and tests if extracted, `frontend/src/App.tsx`, `Toolbar.tsx`, `useProfiles.ts`, profile/routing components and tests, regenerated Wails bindings.

**Approach:** Apply KTD7 and R11's view-specific membership. Snapshot selected/filtered retained IDs and expose that count. Both selected and filtered groups export their deduplicated retained raw members, with group/message counts and missing older members disclosed instead of promising a complete historical group. Use accessible operation status/errors and preserved retry inputs.

**Test scenarios:**
- Covers AE9. All/filtered/selected scopes serialize only their snapshot while new messages arrive; dialog cancellation creates no output.
- If requested IDs disappear before snapshot resolution, show the mismatch and require a fresh explicit scope choice rather than silently exporting a partial or all-data result.
- File permission/encoding failure, failed profile load, and failed routing action are visible; retry can succeed without losing prior valid data or naming input.
- Capture clear, raw deletion, and profile deletion confirm different scopes; deleting a profile never clears captured MIDI.

**Verification:** Root/App I/O tests exercise real encoding with injected dialogs/files, UI tests cover retry, and native save-dialog smoke checks cancel and error handling.

### U10. Refine the contextual desktop shell

**Goal:** Make the minimum-size workspace coherent, navigable, and useful without extra routing knowledge.

**Requirements:** R14–R18; AE8. **Dependencies:** U5, U6, U7, U9.

**Files:** `frontend/src/App.tsx`, `SideNav.tsx`, `Toolbar.tsx`, `DeviceTreeNode.tsx`, `ProfileTreeNode.tsx`, emulation components, `main.go`, UI/command tests, browser fixture scenarios.

**Approach:** Apply KTD8. Put Devices before advanced Virtual Input/Output in Monitor and Profiles/Output first in Emulate. Use contextual overflow rather than shrinking all controls. Bound inspector resize against available workspace. Both tables share R16's Follow live transitions: initial On; scroll-away/selection/inspection/non-chronological sort → Off; explicit On → newest-first and newest matching row, retaining selection/inspection; mode/view changes → preserve. Add R17–R18's persistent Preferences entry/native command and shared About privacy destination, with focus restoration. Wire native actions through the same command applicability rules as UI actions.

**Test scenarios:**
- Covers AE8. Both supported sizes expose every action, with and without inspector/sidebar; no horizontal page overflow or off-screen toolbar actions.
- Keyboard reaches device/profile rows, disclosure controls, export choices, and contextual menus with visible focus and semantic selected/expanded state.
- Both tables test every R16 Follow live transition, including non-chronological sorting, re-enabling while inspection remains open, and mode/view changes; selecting an older event does not lose it to incoming traffic, and workspace preferences survive restart.
- Preferences opens from keyboard/native menu in either mode with sidebar collapsed; appearance changes work, About opens/focuses the same truthful Privacy section, and closing restores invoking focus. There is no consent switch for removed analytics.
- Enable MIDI Output is an explicit inline action with pending/error/retry behavior; pointer cancellation, keyboard release, blur, and unmount send any required NoteOff without routing to an unknown target.
- Native menu capture/view/export commands match button behavior and respect modal/editable context.

**Verification:** Screenshot/keyboard scenarios pass in browser fixtures; macOS WebView/menu and receiver checks are recorded separately.

### U11. Establish appearance and typographic consistency

**Goal:** Make the workspace readable, offline-reliable, and comfortable across system appearance settings.

**Requirements:** R14, R17, R30. **Dependencies:** U10.

**Files:** `frontend/index.html`, `frontend/src/style.css`, `App.css`, `frontend/tailwind.config.js`, theme/preference UI and `.test.ts(x)` files, table/detail components.

**Approach:** Apply KTD8 with semantic tokens, local system fonts, and tabular/monospace data alignment. Keep orange for intentional actions and separate MIDI signal meaning. Preserve existing persisted preferences while adding a versioned, resilient appearance preference.

**Test scenarios:**
- First run follows system appearance; explicit light/dark persists; system changes affect only System mode; malformed stored preferences recover safely.
- At both supported sizes and increased text/zoom, labels remain legible and focus is visible without depending solely on color.
- Reduced-motion preference suppresses nonessential motion without hiding state changes.
- Offline launch issues no remote font requests; text contrast meets WCAG AA and meaningful non-text/focus indicators meet applicable contrast guidance.

**Verification:** Preference tests, light/dark screenshot checks, contrast audit, and native font/WebView inspection support the changed tokens.

### U12. Make privacy and feedback trustworthy

**Goal:** Remove analytics while preserving truthful Privacy information and useful offline support.

**Requirements:** R18, R30. **Dependencies:** U10.

**Files:** `frontend/src/App.tsx`, actual PostHog initialization/capture/import sites, `frontend/src/components/FeedbackModal.tsx`, preference/support components and tests, frontend manifests/lockfile, build-key and related documentation references.

**Approach:** Remove the browser SDK and all analytics/survey paths without a replacement transport. Keep a static support/issue link and previewable, explicitly copied local diagnostics; send nothing automatically. Preferences contains truthful Privacy information, not a dummy consent toggle, and About reaches/focuses the same section. Preserve unrelated workspace/profile/appearance preferences; never clear storage indiscriminately.

**Test scenarios:**
- First run, legacy SDK storage, and saved analytics choices (including formerly enabled) make no analytics/survey requests through startup, MIDI/topology traffic, both workspaces, Privacy, and support interactions; no replay/autocapture SDK initializes.
- The lockfile/production bundle/build inputs have no active PostHog dependency, imports, endpoint, or API-key requirement. Historical audit evidence and narrowly identified legacy-storage fixtures are not active integration references.
- Offline and absent API key expose usable support links and local diagnostic preview/copy; failed clipboard operations show truthful failure and retry without automatic send.
- Diagnostics include only verified build identity and coarse platform; absent identity says “Build identity unavailable,” and development is labeled only when known. No raw user-agent, device names, MIDI, profile contents, filesystem secrets, or credentials.
- About and Preferences reach the same Privacy information in both modes with collapsed sidebar, through keyboard/native routes, and closing restores focus.

**Verification:** Actual transport-boundary observation and production-bundle/dependency inspection prove absence of collection without replacing an SDK in the privacy fixture. Real offline UI/clipboard-failure recovery proves support is usable. Former opt-in/revocation and remote-survey fetch cases are removed/N/A by the owner decision, not reported as passing implemented features.

### U13. Bound long-session memory and rendering

**Goal:** Preserve responsiveness and truthful retention under the Success Criteria workloads.

**Requirements:** R4, R9, R11, R16, R19, R30. **Dependencies:** U3, U7, U9, U10.

**Files:** `devices/store.go`, `devices/event_store.go`, their tests/benchmarks, `useGroupedEvents.ts`, both tables, performance fixtures/benchmarks and related tests.

**Approach:** Apply KTD9 and R19's zero-loss precondition. Reconcile generated/admitted/emitted supported-message totals for the entire 60-second and ten-minute workloads before accepting latency/heap budgets; account separately for disabled-message defaults, retention eviction, and display sample reduction. Preserve the current raw/completed retention defaults unless measurement justifies a documented change. Bound active-event samples and retained correlations, separating lifetime count from available samples/IDs. Measure row rendering first; use virtualization only if required, preserving keyboard/focus/selection behavior.

**Execution note:** Save reproducible baseline traces and heap/count measurements before optimizing. Do not treat an optimization hypothesis as a diagnosed bottleneck.

**Test scenarios:**
- Full-retention streams and long held-note/aftertouch sessions meet Success Criteria with bounded retained structures and truthful aggregate counts.
- Reducing samples preserves endpoints, extrema, final CC value, duration, and profile capture/send fidelity.
- Trim during selection, inspection, or export follows R9/R11 rather than exporting missing data silently or jumping focus.
- Follow live, off-screen keyboard navigation, resize, and mode switch remain correct under load; overload/loss, if any, is visible rather than concealed.

**Verification:** Before/after traces name host/build/workload, automated retention tests prove bounds, and native versus browser performance is reported independently.

### U14. Modernize and lock the toolchain

**Goal:** Remove avoidable dependency risk and make build reproduction routine.

**Requirements:** R20, R21, R28–R30. **Dependencies:** U1.

**Files:** `frontend/package.json`, `frontend/package-lock.json`, `frontend/yarn.lock` (remove after confirming npm ownership), Vite/TypeScript config, `go.mod`, `go.sum`, `wails.json`, CI setup, version-manager files as appropriate, dependency-update/security configuration, verification script tests.

**Approach:** Apply KTD10. Select compatible maintained Go/Node/npm/Wails and frontend tooling versions from current official documentation. Upgrade Vite/plugin/Vitest/TypeScript together in reviewable steps; confirm Axios is unused before removal. Use locked installation in Wails and CI, bind development servers to loopback, and classify residual advisories with mitigations/owners.

**Test scenarios:**
- Fresh locked install and frontend production/test builds succeed without generating an alternative lockfile.
- Clean frontend-first Go/root/CLI/Wails builds use declared toolchain versions; CI does not silently use a different major.
- Removed dependencies have no active source/runtime references; packaged/offline UI and static support still function after upgrades, which must not reintroduce analytics.
- Security/update automation has least privileges, excludes secrets on untrusted events, and reports actionable dependency findings.

**Verification:** Compare dependency audit before/after by affected path, rerun the complete verification matrix, and document any Q3 compatibility impact rather than claiming advisory counts alone prove security.

### U15. Stamp artifacts and expose support identity

**Goal:** Make every distribution identify its version, source, and product correctly.

**Requirements:** R22, R28, R30. **Dependencies:** U14.

**Files:** `wails.json`, `build/darwin/Info.plist`, `build/windows/info.json`, `main.go`/`app.go` build-info surface, `cmd/midiscout-cli/main.go`, `cmd_version.go`, build metadata helper/tests, About/support UI tests and bindings.

**Approach:** Apply KTD11. Support development identity, validated stable tags, and prereleases. Fix product/company/copyright placeholders using verified owner information; retain bundle ID per Q1. Add About with version/commit, privacy/support access, and Releases/Check for Updates link, not a background updater.

**Test scenarios:**
- Development, stable, and prerelease inputs generate matching GUI/CLI/display metadata and valid native numeric fields.
- Invalid or mismatched release identity fails before packaging; filename/manifest identity matches embedded metadata.
- Existing profile locations and workspace preferences survive an in-place update with the retained bundle identity.
- About works offline; link-opening failure is visible and exposes a copyable destination.

**Verification:** Inspect a built app's plist/version resources, parse built CLI version output, and compare both with the manifest; record Q1 assessment.

### U16. Separate CI trust and single-point publication

**Goal:** Eliminate secret-dependent PR builds and partial public releases.

**Requirements:** R23–R25, R29; AE10. **Dependencies:** U1, U14, U15.

**Files:** `.github/workflows/ci.yml`, separate validation/release workflows if clearer, release manifest/version/checksum helpers and corresponding tests, `.github/dependabot.yml` or existing updater configuration.

**Approach:** Apply KTD12. Default permissions to read-only and grant write/attestation permissions only to the jobs that need them. Validate event, repository, tag/version, and source commit before protected signing. Require Q2 owner evidence of exclusively protected-environment signing/notarization credentials; absence of repository/organization copies cannot be inferred from workflow YAML or token permissions. Missing evidence keeps release acceptance blocked, and remediation requires separate authorization. Pin actions by full commit SHA and downloads by immutable version plus independently obtained digest. Use a release-keyed concurrency group and explicit rerun behavior.

**Test scenarios:**
- Covers AE10. PR/fork/Dependabot inputs can test/build unsigned without secrets; malformed tags, untrusted manual inputs, and ordinary branch runs cannot sign or publish.
- A same-repository PR changing workflow YAML cannot access signing/notarization credentials under owner-verified secret scope. Policy fixtures cover that negative case, but fixtures do not substitute for live owner evidence of environment-only scope.
- Missing/failed platform builds, failed checks, mismatched commit/version, missing asset, extra unexpected asset, and digest mismatch prevent public release.
- All valid inputs produce one complete draft, validate uploaded bytes/metadata, then publish exactly once; prerelease tags become prereleases.
- Rerun after a partial draft is idempotent or fails visibly; it never overwrites an existing public release or turns a previously failed subset into publication.
- Workflow/helper failures return nonzero; checksum/provenance statements refer to final signed/repackaged bytes, not unsigned precursors.

**Verification:** Workflow lint/policy assertions and fixture-driven release orchestration tests prove the gates. Use nonpublishing/draft simulations only; do not exercise public release permissions during this implementation task.

### U17. Harden packaging and validate supported platforms

**Goal:** Make signed distribution and compatibility claims evidence-backed.

**Requirements:** R25–R28, R30. **Dependencies:** U16; Q2/Q3 for their gated acceptance.

**Files:** `scripts/build-macos.sh`, `scripts/verify-appimage.sh` or actual Linux packaging verifier, platform build configuration, trusted release jobs, packaging smoke scripts/tests, `docs/releasing.md`.

**Approach:** Retire the unsafe local macOS script or make it share a fail-closed sign/notarize/staple/repackage path. Preserve CI's already-correct macOS sequencing. Integrate the verified owner-approved Windows signing facility, and verify timestamp/signature after signing. Pin/checksum Linux packaging tools and exercise the declared oldest supported environments.

**Execution note:** Prefer artifact inspection and clean-machine launch checks over unit tests that only assert command strings. Signing infrastructure and physical/native evidence remain explicitly gated.

**Test scenarios:**
- Injected signing/notarization failure stops packaging without deleting the recoverable source bundle; successful packaging verifies the stapled final archive.
- A downloaded macOS artifact passes signature, Gatekeeper, and staple checks on supported targets; its actual architecture/OS baseline matches the support table.
- Windows final EXE has a valid trusted Authenticode signature/timestamp and launches in a clean supported environment, including the documented missing-WebView2 path.
- AppImage launches under the declared Linux baseline with documented FUSE/extraction behavior; missing runtime dependencies produce actionable instructions.
- Packaged native capture/virtual-port smoke and an owner-operated controller → MIDIScout → receiver checklist distinguish tested platforms, permissions, and unavailable hardware.

**Verification:** Record actual artifact hashes, version, OS/architecture, commands, and outcomes. Without required credentials or platform access, mark the relevant acceptance blocked and carry it into the PR; never substitute file-exists checks for launch validation.

### U18. Integrate evidence, documentation, and independent review

**Goal:** Present a coherent full-audit change with an honest completion and distribution record.

**Requirements:** R1–R30. **Dependencies:** U1–U17; blocked external checks stay visibly blocked.

**Files:** `README.md`, `CLAUDE.md`, `docs/releasing.md`, a repo-relative QA checklist/evidence summary under `docs/`, affected tests and small review-driven fixes only.

**Approach:** Align docs with actual ZIP/AppImage/portable EXE outputs, supported OS claims, extraction/Applications steps, Linux/WebView2 dependencies, contributor verification, privacy, shortcuts, retention, export scope, and support identity. Reconcile independent correctness, desktop-accessibility, and release/security review against the final integrated diff.

**Test scenarios:**
- A fresh-checkout contributor can follow the documented verification/build route without an undocumented frontend-embed failure.
- Installation instructions name actual artifacts and do not describe historical v0.3.0 as having Linux or a DMG.
- End-to-end capture → filter → inspect → export and paused recording → save/retry → explicit output → emulate preserve R30 across the refined UI.
- PR evidence maps every requirement to passing, blocked, or not-performed checks with exact reasons and required follow-up, without contradictory completion claims.

**Verification:** Final checks below pass where available, independent actionable findings are resolved, and documentation/evidence describes the final reviewed commit rather than an earlier working tree.

## Verification Contract

### Behavioral Seams

Use real decoder callbacks and stores with fake clocks/enumerators; App/Wails event-bus integration with real React interactions; CLI command admission with injected writers; and tested packaging/release helpers with fake external services. Do not test only private helpers or manually emit a mock and call that handler coverage. New frontend utilities require adjacent `.test.ts` files under `CLAUDE.md`.

For each regression, show failure before the fix and success after it, preferably in the owning commit or retained test log. Preserve the existing profile-save retry/name and CC trailing-value tests. New root/App tests must cover recording state, dialog cancellation, scoped export, and failure recovery; raising global coverage to an arbitrary percentage is not a substitute.

### Commands

Until U1/U14 establish the root wrapper, the following are the baseline commands. Run from the repository root unless noted; native platform prerequisites still apply.

| Gate | Command / evidence |
|---|---|
| Locked frontend install | `npm --prefix frontend ci` |
| Frontend tests | `npm --prefix frontend run test -- --run` |
| Frontend typecheck/build | `npm --prefix frontend run build` |
| Go behavior/races | `go test -race -count=1 ./...` after frontend assets exist; use a supported race-enabled native runner |
| Go static/build | `go vet ./...` and `go build ./...` after frontend assets exist |
| CLI | `go test -race -count=1 ./cmd/midiscout-cli/...` and `go build -o build/bin/midiscout-cli ./cmd/midiscout-cli/`; parse built `version` output |
| Native build | `wails build -platform darwin/arm64 -clean` locally; supported macOS Universal, Windows AMD64, and Linux builds in CI |
| Virtual MIDI | Use the opt-in command and prerequisites documented in `devices/profile_midi_integration_test.go`; target only owned virtual ports |
| Dependency security | `npm --prefix frontend audit --json` plus the selected Go vulnerability check; classify residual findings, never blind `audit fix --force` |
| Workflow/shell validation | Pin/install the chosen YAML/workflow and shell validators through the toolchain contract; test helper exit paths and event/permission gates |
| Integrated entry point | U1 creates `scripts/verify.sh`; it must perform the frontend-before-Go sequence, CLI checks, and platform-appropriate race validation and be exercised in CI |

A clean snapshot/worktree is required for reproducibility checks. Generated assets, binaries, credentials, and temporary probes must not enter the PR. Generated Wails binding changes must correspond to actual APIs or documented regeneration, not unrelated whitespace churn.

### UI and Native Matrix

- Browser fixture: production frontend with synthetic Wails/MIDI data; test 768×590 and 1024×768, both views/modes, inspector open/closed, light/dark, keyboard-only, empty/error states, no-analytics behavior, and offline support.
- Accessibility: focus order and restoration, row semantics, selected/expanded state, keyboard menus, text/non-text contrast, reduced motion, and native VoiceOver/platform accessibility where available.
- macOS native: Wails WebView rendering, menu commands, save dialog/cancellation, clipboard/link handling, virtual capture, recording-state restoration, and explicit output/NoteOff behavior.
- Packaged platforms: signed/downloaded macOS, signed Windows with clean WebView2 scenarios, and Linux on the declared baseline under R27. Record exact artifact and host; compilation is not launch validation.
- Physical MIDI: with explicit owner participation, capture notes/CC/pitch/pressure, hotplug, pause/resume, recording, emulation, and receiver verification. No automated test sends to a physical device without authorization.
- Performance: both workloads and budgets from Success Criteria, with before/after evidence and retained-count assertions. Mocked browser results are not native throughput claims.

### Review and Shipping Gates

Before commit/push/PR, inspect the integrated diff and run independent review covering concurrency/behavior, desktop accessibility/state, and supply-chain/release trust. Reviewers must distinguish observed defects from hypotheses. Fix actionable regressions and rerun affected checks.

Branch and PR creation belong to the receiving implementation workflow and are now authorized by the current user. Open one PR with reviewable commits, the plan, concise before/after screenshots, validation evidence, residual advisories, and blocked owner checks. If a required full-audit acceptance gate remains blocked, open a draft PR and say the full audit is not complete. Do not merge, create a tag, or publish a release.

## Definition of Done

### Per Unit

An owning requirement has an implemented behavior, a meaningful regression/acceptance test or specified artifact check, and a passing local result where the environment supports it. Existing behavior remains compatible under R30. Documentation and generated bindings match any changed interface. Abandoned experiments, temporary probes, and unused alternate paths are removed.

External checks are either performed with recorded evidence or explicitly blocked; blocked is not done. A unit may have implemented code while its signed/native acceptance remains outstanding.

### Full Audit

- R1–R30 have traceable final evidence and no unresolved required acceptance gate.
- Tests and appropriate race/static/build checks pass locally and in the PR's supported matrix.
- The four P1 defects and all other reproduced/source-confirmed audit defects have regression coverage; no mock-only replacement weakens that coverage.
- UI acceptance, privacy negative paths, retention/performance budgets, artifact identity, trust boundaries, and complete-set release failure paths are verified.
- Required native, signing, compatibility, and physical checks are performed or the work is explicitly reported incomplete under the draft-PR rule.
- Independent review has no unresolved actionable release-blocking findings; remaining lower-risk advisories are documented with their actual exposure and disposition.
- The implementation is committed, pushed, and linked from an open PR on the final reviewed head. No release, merge, or unrelated worktree mutation was performed.

## Appendix

### Audit Grounding and Evidence Limits

Audit source: `origin/main` at `27c71d85155c9e8c338ef46dedca6204a1438a74`, inspected on 2026-09-09. The full machine-local report and disposable probes are indexed in the companion handoff; this plan contains the complete actionable scope and does not require those temporary files to exist.

Baseline: 53 frontend tests in 5 files passed; frontend typecheck/build, clean `npm ci`, macOS ARM64 Wails build, Go/race/vet/build, explicit CLI build, and owned OS virtual-MIDI round trip passed. Root/App coverage was 0%, CLI 21.5%, devices 40.1%, total 27.3%. Local versions were Go 1.25.4 darwin/arm64, Node 22.19.0, npm 11.6.2, Wails 2.11.0; project/CI still declared older Go/Node baselines.

Disposable regression probes nevertheless reproduced 97 duplicate IDs among 400 messages in one concurrent run, a premature fresh-controller timeout, editable-field shortcut deletion, misleading filters, same-frame update loss, and toolbar clipping. These probes are evidence, not a proposed source patch. Paused recording, stale inspector/topology, and CLI overshoot were source-confirmed and still need permanent reproductions.

The dependency audit reported 23 affected entries (2 critical, 13 high, 7 moderate, 1 low), including development/transitive paths. It was not a reachability assessment of the packaged app.

The successful three-platform build run was `https://github.com/yonkolevel/midiscout/actions/runs/34363641593`; its tested PR tree matched the audited main tree `bc8c1a8547a69e1a55f9069d21ec9dc7238a5ab2`. Historical release `https://github.com/yonkolevel/midiscout/releases/tag/v0.3.0` supplied ZIP/EXE, not Linux. Those facts do not prove the new plan's tests or native checks pass.

### Finding-to-Unit Trace

| Audit concern | Requirements | Owning units |
|---|---|---|
| Duplicate IDs, listening race, duplicated handlers | R1, R2 | U2 |
| Mixed clock domains, immediate grouped timeout | R3 | U3 |
| Lost queued update/end, stale inspector | R4, R9 | U3, U7 |
| Same-count device replacement and cleanup | R5 | U4 |
| Recording from Paused | R6 | U5 |
| Editable/modal shortcuts and destructive scope | R7, R12 | U6, U9 |
| Grouped filter fallback and mode/highlight drift | R8 | U7 |
| CLI cap/counter race and exit contracts | R10 | U8 |
| All-only exports, hidden errors, profile retry/library truth | R11, R13 | U9 |
| Window clipping, sidebar/toolbar hierarchy, keyboard/native menus | R14, R15 | U6, U10 |
| Follow live, capture state, contextual mode/output actions | R16 | U5, U10 |
| Local typography, density, appearance, contrast, reduced motion | R17 | U11 |
| No analytics, truthful Privacy, and offline support | R18 | U12 |
| Unbounded active-event data and mounted-row cost | R19 | U13 |
| Deterministic tooling, single lockfile, clean-checkout verification | R20 | U1, U14 |
| Dependency modernization and ongoing security checks | R21 | U14 |
| Boilerplate metadata, version/commit, About/update link | R22 | U15 |
| PR permissions/secrets, trusted signing separation | R23 | U16 |
| Per-matrix publication and arbitrary tag eligibility | R24 | U16 |
| Mutable linuxdeploy/actions, checksums/provenance | R25 | U16, U17 |
| Unsigned Windows and portable labeling | R26 | U17, U18 |
| Native package launches and honest compatibility baseline | R27 | U17 |
| Unsafe local macOS script and inaccurate distribution docs | R28 | U17, U18 |
| Missing CI tests, mock-only tests, weak App coverage | R29 | U1–U9, U16, U18 |
| Preserve architecture, profiles, preferences, recent fixes | R30 | All units |

### Code Landmarks

- Capture: `devices/midi.go` handler paths and `StartListen`/`StopListen`; `devices/store.go`; `devices/event_store.go` timeout/clear/update logic.
- Profile bridge: `app.go` recording/export methods; `wails_emitter.go`; `devices/profile_midi_integration_test.go`.
- UI truth: `frontend/src/App.tsx`; `frontend/src/hooks/useGroupedEvents.ts`; `FiltersBar.tsx`; `components/events/EventsDisplay.tsx`; both stream tables and inspectors.
- Desktop: `SideNav.tsx`, `Toolbar.tsx`, device/profile tree nodes, emulation controls, `main.go`, `frontend/src/style.css`.
- Distribution: `.github/workflows/ci.yml`, `wails.json`, native metadata under `build/`, `scripts/build-macos.sh`, `docs/releasing.md`.

Resolve exact helper/new-test filenames against the current tree before editing. The units specify behavioral boundaries, not permission to manufacture a parallel architecture when an existing seam suffices.
