# Open-Source Readiness Audit

**Issue:** [GitHub #4 — Audit MIDI Scout for open-source readiness](https://github.com/yonkolevel/midiscout/issues/4) (Linear YON-50)
**Date:** 2026-11-01
**Scope:** Assessment only — this document records findings and recommended actions. It does not pick a license, make the repository public, or publish artifacts.

## Verdict

MIDIScout is **technically close to open-source ready** — no leaked secrets, no
internal/proprietary references, permissive-compatible dependency licenses, a real
README, and an enforced test/CI gate. The blockers are **legal and process gaps**,
not code defects: there is no license, the repository is private, and the release
workflow runs code-signing on pull requests (a secret-isolation risk once public).

## Findings

| # | Severity | Finding | Owner decision? | Recommended action |
|---|---|---|---|---|
| 1 | **Blocker** | No `LICENSE` file. Open source is not legally usable/distributable without one. | **Yes — pick a license** | Add `LICENSE` (see below), update README badge/link. |
| 2 | **Blocker** | Repository is private. | **Yes — make public** | Flip visibility in repo settings after license is in place. |
| 3 | **Blocker** | README references a non-existent image: `assets/screenshot.png` (404). | No | Add the real screenshot asset or remove the image reference. |
| 4 | **High** | `docs/releasing.md` states PR builds run the signed/notarized macOS path with repository secrets. Fork/PR workflows reaching signing secrets is a supply-chain risk (plan R23). | No (implementation) | Gate signing/notarization + release jobs to trusted events (tag push / `workflow_dispatch` on `main`), not `pull_request`. |
| 5 | **High** | README claims "macOS and Windows" but Linux AppImage is also built (`ci.yml`). Doc drift. | No | State macOS/Windows/Linux. |
| 6 | **Medium** | Missing `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`, `CHANGELOG.md`. | No (content) | Add these (issue #5). |
| 7 | **Low** | `go.mod` contains a commented-out local `replace` directive. | No | Remove the dead line. |
| 8 | **Low** | `.DS_Store` present in the working tree (untracked). | No | Add `.DS_Store` to `.gitignore`. |

## Dependency license assessment

| Dependency | License | Compatible? |
|---|---|---|
| `gitlab.com/gomidi/midi/v2` | MIT | Yes |
| `github.com/wailsapp/wails/v2` | MIT | Yes |
| `github.com/google/uuid` | BSD-3-Clause | Yes |

No copyleft (GPL/AGPL) or source-unavailable dependencies are in the direct
dependency set. Frontend dependencies were not individually enumerated in this
pass; `npm` package licensing is standard to check via `license-checker` before
publication.

## Secret / PII scan

- No hardcoded API keys, tokens, passwords, or private keys in tracked files.
- No internal Linear/private URLs or "internal/proprietary" markers in code.
- Support diagnostics already avoid raw user-agent, device names, MIDI content,
  and filesystem secrets (verified in the hardening work).

## Recommended action plan

1. **Owner decisions (blocking):** pick an OSI license (see below) and confirm
   making the repo public. These gate everything else.
2. **Issue #5** — add `LICENSE`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`,
   `SECURITY.md`, `CHANGELOG.md`; fix README drift and the screenshot reference.
3. **Issue #6** — fix the release-workflow secret isolation (sign only on trusted
   events), then publish GitHub Releases. Confirm CI billing is unblocked (macOS
   runners still consume billed minutes for signing).
4. **Issue #7** — publish download links on the Yonkolevel website.

## License options (for owner decision)

- **MIT** — most permissive; maximizes adoption; one short file. Common default for
  developer tools like MIDIScout.
- **Apache-2.0** — permissive + explicit patent grant; more text, preferred by some
  companies.
- **GPL-3.0** — copyleft; requires derivative distributions to share source. Likely
  over-restrictive for a desktop tool you want broadly adopted.

Dependencies are all MIT/BSD-compatible, so any of the above is compatible.
