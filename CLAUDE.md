# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Workflow

Always follow TDG (Test-Driven Development) principles when implementing features or fixing bugs. Use the `/skills tdg` skill at the start of development tasks.

**Testing:**
- Write tests before or alongside implementation code
- Run `npm run test` (frontend) to verify changes
- All new utilities should have corresponding `.test.ts` files

## Build & Development Commands

```bash
# Development (live reload)
wails dev

# Production build
wails build

# Platform-specific builds
wails build -platform darwin/universal -clean   # macOS Universal
wails build -platform darwin/amd64 -clean       # macOS Intel
wails build -platform darwin/arm64 -clean       # macOS Apple Silicon
wails build -platform windows/amd64             # Windows

# Frontend only (from frontend/ directory)
npm install          # Install dependencies
npm run dev          # Vite dev server
npm run build        # TypeScript check + production build

# Go backend only
go build ./...       # Check Go compilation
go test ./devices/... # Run device package tests
go test ./cmd/midiscout-cli/... # Run CLI tests

# CLI binary
go build -o build/bin/midiscout-cli ./cmd/midiscout-cli/  # Build CLI
```

## Architecture

MIDIScout is a Wails v2 desktop app with Go backend and React frontend communicating via Wails event system.

### Backend (Go)

- **main.go** - Entry point, Wails app initialization, menu setup
- **app.go** - App struct with lifecycle methods (startup/shutdown), Wails context binding, export functions
- **wails_emitter.go** - WailsEventEmitter: adapts EventEmitter interface to Wails runtime
- **devices/** - Core MIDI logic (Wails-independent via EventEmitter interface):
  - `emitter.go` - EventEmitter interface (Emit, LogError, LogInfo)
  - `midi.go` - Scout struct: device watching (500ms polling), MIDI message listeners for all message types
  - `event_store.go` - EventStore: grouped event correlation (notes, CC, pitch bend)
  - `store.go` - MidiDataStore: thread-safe message storage with RWMutex
  - `devices.go` - MIDIDevice model
  - `events.go` - GroupedEvent, EventKey, EventType models

### CLI (`cmd/midiscout-cli/`)

- **main.go** - Entry point, subcommand routing
- **cli_emitter.go** - CLIEventEmitter: writes JSONL to stdout, log JSON to stderr
- **filters.go** - CLIFilter: device/type/channel filtering with clock/active-sensing exclusion
- **cmd_devices.go** - `devices` command: list MIDI devices as JSON
- **cmd_listen.go** - `listen` command: stream MIDI as JSONL with filters, duration, max
- **cmd_export.go** - `export` command: batch capture to JSON/CSV
- **cmd_virtual.go** - `virtual` command: create virtual MIDI port, stream JSONL
- **cmd_spy.go** - `spy` command: spy on output ports, stream JSONL
- **cmd_version.go** - `version` command: print version JSON

### Frontend (React/TypeScript)

- **src/App.tsx** - Root component, state management, Wails event subscriptions
- **src/components/** - SideNav (collapsible device tree), Toolbar (play/pause/clear/export), FiltersBar, MessagesTable, DetailPanel
- **src/types.ts** - TypeScript types including all MIDI message types
- **src/utils/midiNames.ts** - MIDI note/CC name mappings and formatting utilities

### Frontend-Backend Bindings

Wails generates TypeScript bindings in `frontend/wailsjs/`:
- `go/main/App.js` - Auto-generated bindings for Go methods (ExportMessagesJSON, ExportMessagesCSV, etc.)
- `runtime/` - Wails runtime APIs (EventsOn, EventsEmit, SaveFileDialog, etc.)

### Communication

Backend emits events to frontend:
- `"connected_devices"` - Device topology changes (map of device names)
- `"midi_message"` - Real-time MIDI messages

Frontend emits events to backend:
- `"start_listen"` / `"stop_listen"` - Control message capture
- `"clear_messages"` - Clear message store
- `"delete_messages"` - Delete specific messages by ID

### Data Flow

**GUI**: MIDI Device → Scout (listener) → MidiDataStore → WailsEventEmitter → React state → MessagesTable
**CLI**: MIDI Device → Scout (listener) → MidiDataStore → CLIEventEmitter → JSONL stdout

### MIDI Message Types Supported

Channel Voice: NoteOn, NoteOff, ControlChange, ProgramChange, Aftertouch (poly), ChannelPressure, PitchBend
System: SysEx, SongPosition, SongSelect, TuneRequest, QuarterFrame (MTC), TimingClock, Start, Continue, Stop, Reset

Note: Active Sensing is disabled by default (too noisy). Enable via `midi.UseActiveSense()` in midi.go if needed.

## MIDIScout CLI (for agents)

The CLI binary at `./build/bin/midiscout-cli` exposes MIDI features as structured JSON, making it callable by agents and LLMs. If the binary doesn't exist, build it first: `go build -o build/bin/midiscout-cli ./cmd/midiscout-cli/`

**Quick reference:**

```bash
# List connected MIDI devices (JSON array)
./build/bin/midiscout-cli devices

# Stream MIDI messages as JSONL (stops after 10 messages or 30s)
./build/bin/midiscout-cli listen --max 10 --duration 30s

# Filter by device, type, or channel
./build/bin/midiscout-cli listen --device "Keyboard" --type NoteOn --channel 1

# Batch capture to JSON file
./build/bin/midiscout-cli export --duration 5s --output /tmp/capture.json

# Batch capture to CSV
./build/bin/midiscout-cli export --duration 5s --format csv --output /tmp/capture.csv

# Create virtual MIDI port (other apps can send to "MIDIScout")
./build/bin/midiscout-cli virtual

# List available output ports
./build/bin/midiscout-cli spy --list

# Spy on an output port (intercept + forward + log as JSONL)
./build/bin/midiscout-cli spy "IAC Driver Bus 1"
```

**Output conventions:** stdout = structured data (JSON or JSONL), stderr = log lines as `{"level":"error|info","message":"..."}`. TimingClock and ActiveSensing are excluded by default (use `--include-clock` / `--include-active-sensing`).

For full flag reference and examples, see `.claude/skills/midiscout-cli/SKILL.md`.

## Key Dependencies

- **Wails v2** - Desktop framework (embeds frontend in Go binary)
- **gitlab.com/gomidi/midi/v2** - MIDI device interface (rtmididrv driver)
- **React 18 + TypeScript** - Frontend UI
- **Tailwind CSS + DaisyUI** - Styling with custom "scout" theme

## Configuration

- `wails.json` - Wails project config
- `frontend/tailwind.config.js` - Custom theme colors and DaisyUI setup
- `frontend/tsconfig.json` - Strict TypeScript enabled
- `build/darwin/` - macOS code signing and notarization configs

## CI/CD

GitHub Actions (`.github/workflows/ci.yml`) builds on tag push:
- macOS Universal binary (signed + notarized)
- Windows AMD64 (unsigned — built and uploaded without a signing step)

Required secrets: Apple signing credentials (macOS signing + notarization). Windows builds are unsigned. No analytics API key is required; MIDIScout does not collect analytics.
