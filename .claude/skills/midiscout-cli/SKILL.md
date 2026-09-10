---
name: midiscout-cli
description: Use the MIDIScout CLI to interact with MIDI devices — list devices, capture messages, stream JSONL, create virtual ports, and spy on outputs. Use when the user asks about MIDI devices, wants to capture or inspect MIDI data, or needs MIDI information from the system.
---

# MIDIScout CLI

## When to use this skill

Use this skill when you need to:
- List connected MIDI input/output devices
- Capture or stream MIDI messages (NoteOn, CC, SysEx, etc.)
- Inspect what a MIDI device is sending in real time
- Create a virtual MIDI destination to receive messages from other apps
- Spy on MIDI output ports (intercept + forward)
- Export captured MIDI data as JSON or CSV

## Prerequisites

Build the CLI binary before first use:

```bash
go build -o build/bin/midiscout-cli ./cmd/midiscout-cli/
```

The binary is at `./build/bin/midiscout-cli`. All commands output structured JSON or JSONL to stdout. Log messages go to stderr as JSON.

## Commands

### `devices` — List connected MIDI devices

Returns a JSON array of all connected MIDI input and output ports.

```bash
./build/bin/midiscout-cli devices
```

**Output format:**
```json
[
  {"name": "USB Keyboard", "direction": "input"},
  {"name": "IAC Driver Bus 1", "direction": "output"}
]
```

Use this to discover device names for filtering in other commands.

### `listen` — Stream MIDI messages as JSONL

Long-running command that streams every incoming MIDI message as one JSON line per message. Runs until Ctrl+C, `--duration`, or `--max` is reached.

```bash
# Stream all messages indefinitely
./build/bin/midiscout-cli listen

# Stream for 10 seconds
./build/bin/midiscout-cli listen --duration 10s

# Capture exactly 5 messages then stop
./build/bin/midiscout-cli listen --max 5

# Filter by device name (substring match)
./build/bin/midiscout-cli listen --device "Keyboard"

# Filter by message type (case-insensitive)
./build/bin/midiscout-cli listen --type NoteOn

# Filter by MIDI channel (1-16)
./build/bin/midiscout-cli listen --channel 1

# Include normally-excluded noisy messages
./build/bin/midiscout-cli listen --include-clock --include-active-sensing
```

**Flags:**
| Flag | Default | Description |
|------|---------|-------------|
| `--device` | `""` | Filter by device name (substring match) |
| `--type` | `""` | Filter by message type (e.g., NoteOn, ControlChange, SysEx) |
| `--channel` | `0` | Filter by MIDI channel (1-16, 0=all) |
| `--duration` | `0` | Stop after duration (e.g., 5s, 1m). 0=forever |
| `--max` | `0` | Stop after N messages. 0=unlimited |
| `--include-clock` | `false` | Include TimingClock messages (excluded by default) |
| `--include-active-sensing` | `false` | Include ActiveSensing messages (excluded by default) |

**Output format (one JSON line per message):**
```json
{"event":"midi_message","data":{"Type":"NoteOn","Channel":1,"DeviceID":"USB Keyboard","Note":60,"Velocity":100,"ID":1,"Data":null,"Value":0,"Timestamp":12345}}
```

**MIDI message types:** NoteOn, NoteOff, ControlChange, ProgramChange, Aftertouch, ChannelPressure, PitchBend, SysEx, SongPosition, SongSelect, TuneRequest, QuarterFrame, TimingClock, Start, Continue, Stop, ActiveSensing, Reset

### `export` — Batch capture to JSON or CSV

Captures messages for a duration then outputs all at once (not streaming). Useful for getting a complete dataset.

```bash
# Capture for 5 seconds, output JSON to stdout
./build/bin/midiscout-cli export --duration 5s

# Capture 20 messages, output CSV to file
./build/bin/midiscout-cli export --max 20 --format csv --output capture.csv

# Capture NoteOn messages for 10 seconds to JSON file
./build/bin/midiscout-cli export --duration 10s --type NoteOn --output notes.json
```

**Flags:** Same as `listen`, except `--duration` defaults to `5s` (`0` remains unlimited), plus:
| Flag | Default | Description |
|------|---------|-------------|
| `--format` | `json` | Output format: `json` or `csv` |
| `--output` | `""` | Output file path (default: stdout) |

**JSON output format:**
```json
{
  "exportedAt": "2026-03-01T12:00:00Z",
  "count": 5,
  "messages": [...]
}
```

### `virtual` — Create virtual MIDI destination

Creates a virtual MIDI input port named "MIDIScout" that other apps (DAWs, synths) can send to. Streams received messages as JSONL.

```bash
# Create virtual port and stream indefinitely
./build/bin/midiscout-cli virtual

# Create virtual port, capture for 30 seconds
./build/bin/midiscout-cli virtual --duration 30s
```

**Flags:** `--duration`, `--max`, `--include-clock`, `--include-active-sensing`

### `spy` — Spy on MIDI output ports

Intercepts MIDI going to an output port by creating a virtual pass-through. Messages are logged as JSONL AND forwarded to the real output.

```bash
# List available output ports
./build/bin/midiscout-cli spy --list

# Spy on a specific output (streams JSONL)
./build/bin/midiscout-cli spy "IAC Driver Bus 1"

# Spy with duration limit
./build/bin/midiscout-cli spy "IAC Driver Bus 1" --duration 30s
```

**Flags:** `--list`, `--duration`, `--max`, `--include-clock`, `--include-active-sensing`

### `version` — Print version

```bash
./build/bin/midiscout-cli version
# Output: {"version":"dev"}
```

## Common patterns for agents

### Check if any MIDI devices are connected

```bash
./build/bin/midiscout-cli devices
```

Parse the JSON array. Empty array `[]` means no devices.

### Capture a few MIDI messages to understand what a device sends

```bash
./build/bin/midiscout-cli listen --max 10 --duration 30s
```

This captures up to 10 messages or stops after 30 seconds, whichever comes first.

### Get all Note messages from a specific device

```bash
./build/bin/midiscout-cli listen --device "Keyboard" --type NoteOn --max 20
```

### Export a MIDI capture for analysis

```bash
./build/bin/midiscout-cli export --duration 10s --output /tmp/midi-capture.json
```

Then read the output file for analysis.

## Output conventions

- **stdout**: Structured data only (JSON for one-shot commands, JSONL for streaming commands)
- **stderr**: Log messages as JSON lines: `{"level":"error","message":"..."}` or `{"level":"info","message":"..."}`
- **Exit codes**: 0 on success (including help, duration expiry, and handled Ctrl+C/SIGTERM), 1 on error. Capture commands (`listen`, `export`, `virtual`, `spy`) reject invalid flags, negative limits/durations, channels outside 0–16, unknown message types, and unknown export formats before starting capture.
- **Capture limits**: Positive `--max N` admits at most N matching MIDI messages, even during concurrent bursts; nonmatching messages do not consume the budget. `--max 0` and `--duration 0` are unlimited. With no devices or no matching messages, capture waits for its configured duration or a signal; an empty export is successful.
- **Failures and cleanup**: Capture stops before export serialization. Output encoding, write, flush, or file-close errors produce a nonzero exit after owned MIDI resources are released. Errors are JSON-encoded on stderr when that writer is available; partial output from a failed writer is not a successful capture. Help/usage text is the intentional human-readable stderr exception.
- **TimingClock and ActiveSensing** are excluded by default (very noisy — hundreds per second). Use `--include-clock` / `--include-active-sensing` to include them.

## Keywords

midi, midiscout, cli, devices, listen, capture, stream, jsonl, virtual, spy, export, notes, control-change, sysex
