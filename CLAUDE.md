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
```

## Architecture

MIDIScout is a Wails v2 desktop app with Go backend and React frontend communicating via Wails event system.

### Backend (Go)

- **main.go** - Entry point, Wails app initialization, menu setup
- **app.go** - App struct with lifecycle methods (startup/shutdown), Wails context binding, export functions
- **devices/** - Core MIDI logic:
  - `midi.go` - Scout struct: device watching (500ms polling), MIDI message listeners for all message types
  - `store.go` - MidiDataStore: thread-safe message storage with RWMutex
  - `devices.go` - MIDIDevice and MIDIMessage models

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

MIDI Device → Scout (listener) → MidiDataStore → EventsEmit("midi_message") → React state → MessagesTable

### MIDI Message Types Supported

Channel Voice: NoteOn, NoteOff, ControlChange, ProgramChange, Aftertouch (poly), ChannelPressure, PitchBend
System: SysEx, SongPosition, SongSelect, TuneRequest, QuarterFrame (MTC), TimingClock, Start, Continue, Stop, Reset

Note: Active Sensing is disabled by default (too noisy). Enable via `midi.UseActiveSense()` in midi.go if needed.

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
- Windows AMD64 (signed)

Required secrets: `VITE_POSTHOG_API_KEY`, Apple/Windows signing credentials
