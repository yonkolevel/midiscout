# Changelog

All notable changes to MIDIScout are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added

- Linux AppImage build (`linux/amd64`).
- Open-source readiness: MIT license, contribution, code-of-conduct, security,
  and changelog docs.

### Fixed

- Large SysEx packets no longer panic the MIDI reader.
- Grouped-event history and correlation IDs are bounded during long sessions.
- `devices` CLI preserves structured errors and a failing exit status.
- Support information reports the build version and commit.
- Profile read-failure warnings no longer leak the absolute filesystem path.
- Desktop command subscriptions no longer churn on every MIDI message.

### Removed

- Analytics (PostHog) and all survey/telemetry collection.

### Security

- macOS code-signing/notarization now runs only on tag and manual release
  builds, never on pull requests.

<!-- Historical releases (v0.1.x–v0.3.x) predate this changelog and are not yet
     backfilled. Add them as needed before the next tagged release. -->
