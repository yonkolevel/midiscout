# Go dependency security assessment (issue #11)

Snapshot: 2026-12-18. GitHub reported 34 open Dependabot alerts for `go.mod` (#116–149) against the default branch. Alert status and advisory metadata can change; upgrading a branch does not itself close or dismiss alerts. This assessment does not cover frontend dependency alerts.

| Dependency | Selected version | Assessment of the snapshot |
| --- | --- | --- |
| Wails v2 | 2.13.0 | #139 / GHSA-47hv-j4px-h3c9 lists 2.13.0 as the fix for a `BindingsAllowedOrigins` wildcard bypass. MIDIScout does not configure that option, but does bind Go methods; keep Wails patched. |
| Echo v4 | 4.16.6 | #135–138, #141–149 list fixes through 4.16.3; the selected version exceeds them. #140 / GHSA-99jh-6h7p-pp36 lists affected versions through 4.16.2 **but no patched version**. Although 4.16.6 is outside that recorded range, do not assume it fixes the reverse-proxy behavior; monitor the advisory and upstream. |
| x/crypto | 0.60.0 | #117, #119–120, #122–134 list fixes through 0.52.0. |
| x/net | 0.64.0 | #116, #118, #121 list fixes through 0.55.0. Later Go vulnerability database findings also required 0.64.0 for the dev-tag scan. |

Echo is an indirect Wails development-server dependency (`go mod why -m github.com/labstack/echo/v4`). Wails 2.13.0's dev server creates an Echo server but does not configure Echo's `Proxy`, `RateLimiter`, `Decompress`, or `BodyDump` middleware; its optional frontend WebSocket proxy uses Go's `httputil` instead. This limits the apparent exposure of those middleware-specific advisories, not proof that every development-server path is safe. Do not expose a development server to untrusted networks. The application does not configure `BindingsAllowedOrigins`. The `x/crypto` alerts concern SSH/agent functionality; the observed module dependency path is through Echo's ACME support, not an application SSH feature. These observations are not a substitute for reviewing future code or transitive dependency changes.

Go 1.26.12 is pinned in `.go-version` for local and CI builds; `go.mod` requires at least Go 1.26.0. Echo 4.16.6 requires Go 1.26. The old pinned Go 1.25.4 produced standard-library vulnerability findings. Builds using a different Go toolchain can have different exposure and should use a current patched release.

With Go 1.26.12, `govulncheck ./...`, `govulncheck -tags dev ./...`, and `govulncheck -tags production ./...` reported no vulnerabilities on this macOS arm64 checkout. A source scan is platform-, tag-, database-, and call-graph-dependent; it is not proof of safety on other platforms or in other build tools. Re-run scans and review GitHub alerts after dependency or toolchain updates.
