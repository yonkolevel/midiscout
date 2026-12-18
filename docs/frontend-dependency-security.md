# Frontend dependency security review

Snapshot: 2026-12-18, issue #12. Recheck the registry and GitHub alerts when
updating dependencies; this is not a guarantee against future advisories.

On the original lockfile, `npm audit` reported 25 vulnerable packages (1 low,
8 moderate, 12 high, 4 critical); `npm audit --omit=dev` reported three:
Axios, follow-redirects and form-data. Axios is a declared production dependency,
but a source search found no imports in `frontend/src` or `frontend/wailsjs`.
The latter two are Axios dependencies associated with its Node adapter, so the
production dependency classification alone does not establish exposure in the
Wails WebView. No individual exploitability assessment is claimed.

Vite, Vitest and their tooling dependencies are development/build dependencies,
not application servers shipped for normal use. Development servers can still
expose developer machines, and build tooling can affect generated artifacts;
being a dev dependency does not mean every advisory is irrelevant.

The lockfile refresh updates Axios to 1.22.0, Vite to 7.3.8,
@vitejs/plugin-react to 5.2.0, Vitest to 4.1.12 and compatible transitive
packages. With Node 22.19.0 and npm 11.6.2, both `npm audit` and
`npm audit --omit=dev` reported zero vulnerabilities after a clean install.

At review time GitHub reported 96 open alerts for `frontend/package-lock.json`
on the default branch. Comparing their package names and vulnerable version
ranges against every package in this candidate lockfile found no matches. This
is a version-range comparison, not a change to GitHub alert state: alerts remain
open on the default branch until GitHub reevaluates a merged lockfile, and its
results may differ or change. Go dependency alerts are outside this review and
remain unaddressed. There are no known unresolved frontend advisories in this
snapshot from these checks; continue monitoring both sources.

Validation covered a clean npm install, 233 frontend tests, a production frontend
build, and a macOS arm64 Wails build. The app was not interactively exercised
with a MIDI device, nor were Windows or other architectures tested. The local
Wails CLI was 2.13.0 while go.mod uses 2.11.0; the build succeeded with that
version mismatch and compiler/linker warnings.
