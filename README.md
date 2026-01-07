# MIDIScout

A modern MIDI message inspector and debugger for macOS and Windows. Monitor, analyze, and debug MIDI data from all your connected devices in real-time.

![MIDIScout Screenshot](https://github.com/yonkolevel/midiscout/assets/screenshot.png)

## Features

### Real-Time MIDI Monitoring
- Capture MIDI messages from all connected devices simultaneously
- Support for all MIDI message types: Notes, Control Change, Program Change, Pitch Bend, Aftertouch, SysEx, and System Real-Time messages
- Play/Pause recording with a single click

### Grouped Events View (New in v0.3.0)
- **Proxyman-style event grouping**: Related MIDI events displayed together (NoteOn + Aftertouch + NoteOff as a single row)
- **Heat gradient visualization**: See intensity changes over the event duration
- **Sparkline graphs**: Visualize value changes during note/CC events
- **Live updating**: Active events pulse and update in real-time
- **Expandable rows**: Click to see all related message IDs
- Toggle between grouped and flat (individual messages) views

### Message Analysis
- Color-coded messages by type for quick identification
- Detailed decoded view with human-readable values (note names, CC names, etc.)
- Raw MIDI byte view with hex, binary, and decimal representations
- Filter messages by type or device

### Device Management
- Automatic device detection with hot-plug support
- Favorite devices for quick access
- Collapsible sidebar for more screen space

### Export & Memory Management
- Export captured messages to JSON or CSV
- Automatic memory management with 5000-item rolling window
- Delete individual messages or clear all

## Installation

### macOS
Download the latest `.dmg` from the [Releases](https://github.com/yonkolevel/midiscout/releases) page.

The app is signed and notarized for macOS security.

### Windows
Download the latest `.exe` from the [Releases](https://github.com/yonkolevel/midiscout/releases) page.

## Development

MIDIScout is built with [Wails](https://wails.io/) - a Go backend with a React/TypeScript frontend.

### Prerequisites
- Go 1.21+
- Node.js 18+
- Wails CLI: `go install github.com/wailsapp/wails/v2/cmd/wails@latest`

### Running in Development
```bash
wails dev
```

### Building for Production
```bash
# macOS Universal
wails build -platform darwin/universal

# Windows
wails build -platform windows/amd64
```

## Architecture

```
├── main.go              # Entry point, Wails app initialization
├── app.go               # App lifecycle, event handlers, export functions
├── devices/
│   ├── midi.go          # MIDI device watching and message capture
│   ├── store.go         # Thread-safe message storage
│   ├── events.go        # Grouped event types
│   └── event_store.go   # Event correlation logic
└── frontend/
    ├── src/
    │   ├── App.tsx              # Main React component
    │   ├── components/
    │   │   ├── events/          # Grouped events display
    │   │   ├── detail/          # Message detail views
    │   │   └── ...
    │   ├── hooks/               # React hooks
    │   └── types/               # TypeScript types
    └── wailsjs/                 # Auto-generated Go bindings
```

## Supported MIDI Messages

| Category | Messages |
|----------|----------|
| Channel Voice | NoteOn, NoteOff, Control Change, Program Change, Pitch Bend, Polyphonic Aftertouch, Channel Pressure |
| System Exclusive | SysEx |
| System Common | Song Position, Song Select, Tune Request, MTC Quarter Frame |
| System Real-Time | Timing Clock, Start, Continue, Stop, Active Sensing, Reset |
