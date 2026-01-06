# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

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
```

## Architecture

MIDIScout is a Wails v2 desktop app with Go backend and React frontend communicating via Wails event system.

### Backend (Go)

- **main.go** - Entry point, Wails app initialization, menu setup
- **app.go** - App struct with lifecycle methods (startup/shutdown), Wails context binding
- **devices/** - Core MIDI logic:
  - `midi.go` - Scout struct: device watching (500ms polling), MIDI message listeners
  - `store.go` - MidiDataStore: thread-safe message storage with RWMutex
  - `devices.go` - MIDIDevice model

### Frontend (React/TypeScript)

- **src/App.tsx** - Root component, state management, Wails event subscriptions
- **src/components/** - SideNav (device list), Toolbar (play/pause/clear), FiltersBar, MessagesTable
- **src/types.ts** - TypeScript type definitions

### Communication

Backend emits events to frontend:
- `"connected_devices"` - Device topology changes
- `"midi_message"` - Real-time MIDI messages

Frontend emits events to backend:
- `"start_listen"` / `"stop_listen"` - Control message capture
- `"clear_messages"` - Clear message store

### Data Flow

MIDI Device → Scout (listener) → MidiDataStore → EventsEmit("midi_message") → React state → MessagesTable

## Key Dependencies

- **Wails v2.8.0** - Desktop framework (embeds frontend in Go binary)
- **gitlab.com/gomidi/midi/v2** - MIDI device interface (rtmididrv)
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
