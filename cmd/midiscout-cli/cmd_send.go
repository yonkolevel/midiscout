package main

import (
	"encoding/hex"
	"flag"
	"fmt"
	"midiscout/devices"
	"os"
	"strconv"
	"strings"
)

func parseHexBytes(args []string) ([]byte, error) {
	result := make([]byte, 0, len(args))
	for _, s := range args {
		b, err := hex.DecodeString(s)
		if err != nil {
			return nil, fmt.Errorf("invalid hex byte %q: %w", s, err)
		}
		result = append(result, b...)
	}
	return result, nil
}

func runSend(args []string) {
	fs := flag.NewFlagSet("send", flag.ExitOnError)
	channel := fs.Int("channel", 1, "MIDI channel (1-16)")
	fs.Usage = func() {
		fmt.Fprintf(os.Stderr, `Send a MIDI message via virtual output port.

Usage:
  midiscout-cli send [--channel N] <type> [params...]

Types:
  noteon <key> <velocity>     Send NoteOn (key: 0-127, velocity: 0-127)
  noteoff <key>               Send NoteOff (key: 0-127)
  cc <controller> <value>     Send ControlChange (controller: 0-127, value: 0-127)
  pc <program>                Send ProgramChange (program: 0-127)
  pitchbend <value>           Send PitchBend (value: -8192 to 8191)
  aftertouch <pressure>       Send ChannelPressure (pressure: 0-127)
  polyat <key> <pressure>     Send PolyAfterTouch (key: 0-127, pressure: 0-127)
  sysex <hex bytes...>        Send SysEx (hex bytes without F0/F7 framing)

Examples:
  midiscout-cli send noteon 60 127
  midiscout-cli send --channel 2 cc 7 100
  midiscout-cli send sysex 7E 7F 09 01

Flags:
`)
		fs.PrintDefaults()
	}
	fs.Parse(args)

	remaining := fs.Args()
	if len(remaining) == 0 {
		fs.Usage()
		os.Exit(1)
	}

	msgType := strings.ToLower(remaining[0])
	params := remaining[1:]
	ch := uint8(*channel)

	emitter := NewCLIEventEmitter(os.Stdout, os.Stderr)
	scout := devices.NewScout(emitter)
	err := scout.Start()
	if err != nil {
		emitter.LogError(fmt.Sprintf("failed to start: %v", err))
		os.Exit(1)
	}
	defer scout.Stop()

	err = scout.EnableVirtualOutput()
	if err != nil {
		emitter.LogError(fmt.Sprintf("failed to enable virtual output: %v", err))
		os.Exit(1)
	}

	switch msgType {
	case "noteon":
		if len(params) < 2 {
			fmt.Fprintf(os.Stderr, "noteon requires <key> <velocity>\n")
			os.Exit(1)
		}
		key, err1 := strconv.Atoi(params[0])
		vel, err2 := strconv.Atoi(params[1])
		if err1 != nil || err2 != nil {
			fmt.Fprintf(os.Stderr, "invalid noteon parameters\n")
			os.Exit(1)
		}
		err = scout.SendNoteOn(ch, uint8(key), uint8(vel))

	case "noteoff":
		if len(params) < 1 {
			fmt.Fprintf(os.Stderr, "noteoff requires <key>\n")
			os.Exit(1)
		}
		key, err1 := strconv.Atoi(params[0])
		if err1 != nil {
			fmt.Fprintf(os.Stderr, "invalid noteoff parameters\n")
			os.Exit(1)
		}
		err = scout.SendNoteOff(ch, uint8(key))

	case "cc":
		if len(params) < 2 {
			fmt.Fprintf(os.Stderr, "cc requires <controller> <value>\n")
			os.Exit(1)
		}
		ctrl, err1 := strconv.Atoi(params[0])
		val, err2 := strconv.Atoi(params[1])
		if err1 != nil || err2 != nil {
			fmt.Fprintf(os.Stderr, "invalid cc parameters\n")
			os.Exit(1)
		}
		err = scout.SendControlChange(ch, uint8(ctrl), uint8(val))

	case "pc":
		if len(params) < 1 {
			fmt.Fprintf(os.Stderr, "pc requires <program>\n")
			os.Exit(1)
		}
		prog, err1 := strconv.Atoi(params[0])
		if err1 != nil {
			fmt.Fprintf(os.Stderr, "invalid pc parameters\n")
			os.Exit(1)
		}
		err = scout.SendProgramChange(ch, uint8(prog))

	case "pitchbend":
		if len(params) < 1 {
			fmt.Fprintf(os.Stderr, "pitchbend requires <value>\n")
			os.Exit(1)
		}
		val, err1 := strconv.Atoi(params[0])
		if err1 != nil {
			fmt.Fprintf(os.Stderr, "invalid pitchbend parameters\n")
			os.Exit(1)
		}
		err = scout.SendPitchBend(ch, int16(val))

	case "aftertouch":
		if len(params) < 1 {
			fmt.Fprintf(os.Stderr, "aftertouch requires <pressure>\n")
			os.Exit(1)
		}
		pressure, err1 := strconv.Atoi(params[0])
		if err1 != nil {
			fmt.Fprintf(os.Stderr, "invalid aftertouch parameters\n")
			os.Exit(1)
		}
		err = scout.SendAfterTouch(ch, uint8(pressure))

	case "polyat":
		if len(params) < 2 {
			fmt.Fprintf(os.Stderr, "polyat requires <key> <pressure>\n")
			os.Exit(1)
		}
		key, err1 := strconv.Atoi(params[0])
		pressure, err2 := strconv.Atoi(params[1])
		if err1 != nil || err2 != nil {
			fmt.Fprintf(os.Stderr, "invalid polyat parameters\n")
			os.Exit(1)
		}
		err = scout.SendPolyAfterTouch(ch, uint8(key), uint8(pressure))

	case "sysex":
		data, parseErr := parseHexBytes(params)
		if parseErr != nil {
			fmt.Fprintf(os.Stderr, "invalid sysex data: %v\n", parseErr)
			os.Exit(1)
		}
		err = scout.SendSysEx(data)

	default:
		fmt.Fprintf(os.Stderr, "unknown message type: %s\n", msgType)
		fs.Usage()
		os.Exit(1)
	}

	if err != nil {
		emitter.LogError(fmt.Sprintf("failed to send message: %v", err))
		os.Exit(1)
	}

	fmt.Fprintf(os.Stderr, "{\"level\":\"info\",\"message\":\"sent %s on channel %d\"}\n", msgType, ch)
}
