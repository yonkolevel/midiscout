# Releasing MIDIScout

MIDIScout desktop releases are produced by the GitHub Actions workflow at `.github/workflows/ci.yml`.

## Pull request build

Every pull request runs the desktop build matrix automatically for Linux, Windows, and macOS. Same-repository PR builds use repository secrets and produce the same signed/notarized macOS ZIP as manual/tag release builds. Fork PR builds skip macOS Developer ID signing and notarization because GitHub does not expose release-only Apple secrets to untrusted forks; those fork artifacts are unsigned packaging checks only.

## Release candidate build

1. Open **Actions → Wails build** in GitHub.
2. Run the workflow manually with **Run workflow**.
3. Wait for all current platform jobs to finish:
   - `linux/amd64` on `ubuntu-latest`
   - `windows/amd64` on `windows-latest`
   - `darwin/universal` on `macos-15-intel`
4. Download and inspect the workflow artifacts:
   - `MIDIScout-Linux` → `MIDIScout-Linux-x86_64.AppImage`
   - `MIDIScout-macOS` → `MIDIScout.app.zip`
   - `MIDIScout-Windows` → `MIDIScout.exe`

This manual run is the release-candidate confidence check. It does not publish a GitHub Release.

## Tag release

Push a version tag to publish release assets:

```bash
git tag vX.Y.Z
git push origin vX.Y.Z
```

On tag builds, each platform job attaches its own artifact to the GitHub Release:

- Linux job attaches `build/bin/MIDIScout-Linux-x86_64.AppImage`
- macOS job attaches `build/bin/MIDIScout.app.zip`
- Windows job attaches `build/bin/MIDIScout.exe`

The workflow verifies each file exists before uploading it as an Actions artifact or attaching it to the release. The Wails build action is pinned to a specific commit so release builds do not change when the upstream action's default branch changes.

## Required GitHub secrets

The workflow currently requires these secrets for macOS signing and notarization:

- `APPLE_DEVELOPER_CERTIFICATE_P12_BASE64` — base64-encoded Developer ID Application certificate.
- `APPLE_DEVELOPER_CERTIFICATE_PASSWORD` — password for the `.p12` certificate.
- `APPLE_USERNAME` — Apple ID used for notarization.
- `APPLE_PASSWORD` — app-specific password for notarization.
- `APPLE_SIGNING_IDENTITY` — optional Developer ID Application identity used by `codesign`; when omitted, the workflow discovers the imported Developer ID Application identity from the CI keychain.
- `APPLE_TEAM_ID` — optional Apple team identifier used by `notarytool`; when omitted, the workflow derives it from the imported Developer ID Application certificate when possible.
- `VITE_POSTHOG_API_KEY` — frontend build-time PostHog key written to `frontend/.env`.

Keep Apple account, team, and certificate details in GitHub Secrets instead of committing them to the repository.

## Current artifact guarantees

- Linux is packaged as an executable AppImage at `MIDIScout-Linux-x86_64.AppImage`.
- macOS is signed, submitted to Apple notarization, stapled, re-zipped, and uploaded as `MIDIScout.app.zip`.
- Windows is built and renamed to `MIDIScout.exe`.
- Windows signing and installer packaging are not enabled yet.
- Linux `.deb` and `.rpm` packages are not enabled yet.

## Local validation

Before pushing workflow changes, run a YAML parse check:

```bash
ruby -e 'require "yaml"; YAML.load_file(".github/workflows/ci.yml"); puts "workflow yaml ok"'
```

Full platform validation happens in GitHub Actions because Linux AppImage packaging, macOS notarization, and Windows desktop builds require hosted platform runners and secrets. Same-repository pull request builds, manual builds, and tag builds run the signed macOS release path; fork pull request builds skip macOS signing/notarization. The Linux workflow currently validates that the AppImage file is created and executable; full GUI launch testing remains a later confidence-gate slice.
