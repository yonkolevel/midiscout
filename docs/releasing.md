# Releasing MIDIScout

MIDIScout desktop releases are produced by the GitHub Actions workflow at `.github/workflows/ci.yml`.

## Pull request build

Every pull request runs the desktop build matrix automatically for Linux, Windows, and macOS. Pull requests build **unsigned**; they never access signing/notarization secrets. Only tag and manual (`workflow_dispatch`) builds run the signed/notarized macOS path.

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

## Profile and emulation checks

Before a release containing profile/emulation changes, run these commands from
the repository root. Install frontend dependencies from the lockfile and build
the frontend first: `main.go` embeds the ignored `frontend/dist` directory, which
does not exist on a fresh checkout.

```bash
(cd frontend && npm ci && npm run test:run && npm run build)
go test ./...
go test -race ./...
# macOS/Linux only: creates a virtual MIDI port, never targets physical hardware.
# Close any running MIDIScout virtual output first.
MIDISCOUT_MIDI_SMOKE=1 go test ./devices -run TestProfileVirtualMIDIRoundTrip -count=2
# Regenerates Wails bindings and packages the already-built frontend locally.
wails build -m -nosyncgomod -s
```

The opt-in round trip checks actual OS MIDI delivery of notes, CC, pitch bend,
centering, and channel pressure, then records, saves, reloads, and deletes the
resulting profile in a temporary directory. It is not a physical-device or
full desktop UI test. The frontend tests cover save failure/retry, edited names,
trailing slider values, disabled output, note release, and pitch-bend centering.

Before publishing, also test with a connected controller and a receiving MIDI
app:

- Record all supported controls; rename one, discover another, stop, save, and
  reopen the profile. Confirm the edited name and ranges survived.
- Cancel a recording, then record again; verify normal Monitor filtering,
  grouped events, selection, and export still work.
- In Emulate mode, confirm note press/release, CC and pressure final values,
  pitch-bend return to center, sent-message feedback, and the disabled-output
  warning. Confirm the receiving app gets the values shown by MIDIScout.
- Record the tested commit, OS, controller, and receiving app in the PR. An
  unavailable controller is an outstanding check, not a passing result.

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

The workflow verifies each file exists before uploading it as an Actions artifact or attaching it to the release. Go and Node setup actions are pinned to specific commits, and the Wails CLI is installed at `v2.11.0`. The build runs directly rather than through a wrapper with mutable nested action references.

## Required GitHub secrets

The workflow currently requires these secrets for macOS signing and notarization:

- `APPLE_DEVELOPER_CERTIFICATE_P12_BASE64` — base64-encoded Developer ID Application certificate.
- `APPLE_DEVELOPER_CERTIFICATE_PASSWORD` — password for the `.p12` certificate.
- `APPLE_USERNAME` — Apple ID used for notarization.
- `APPLE_PASSWORD` — app-specific password for notarization.
- `APPLE_SIGNING_IDENTITY` — optional Developer ID Application identity used by `codesign`; when omitted, the workflow discovers the imported Developer ID Application identity from the CI keychain.
- `APPLE_TEAM_ID` — optional Apple team identifier used by `notarytool`; when omitted, the workflow derives it from the imported Developer ID Application certificate when possible.

Analytics were removed on 2026-09-11; frontend builds require no analytics key.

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

Full platform validation happens in GitHub Actions because Linux AppImage packaging, macOS notarization, and Windows desktop builds require hosted platform runners and secrets. Pull request builds, manual builds, and tag builds run the signed macOS release path. The Linux workflow currently validates that the AppImage file is created and executable; full GUI launch testing remains a later confidence-gate slice.
