package main

import (
	"fmt"
	"os"
)

var version = "dev"

func main() {
	if len(os.Args) < 2 {
		printUsage()
		os.Exit(1)
	}

	switch os.Args[1] {
	case "devices":
		runDevices(os.Args[2:])
	case "listen":
		runListen(os.Args[2:])
	case "export":
		runExport(os.Args[2:])
	case "virtual":
		runVirtual(os.Args[2:])
	case "send":
		runSend(os.Args[2:])
	case "spy":
		runSpy(os.Args[2:])
	case "profile":
		runProfile(os.Args[2:])
	case "version":
		runVersion()
	case "help", "--help", "-h":
		printUsage()
	default:
		fmt.Fprintf(os.Stderr, "Unknown command: %s\n\n", os.Args[1])
		printUsage()
		os.Exit(1)
	}
}

func printUsage() {
	fmt.Fprintf(os.Stderr, `midiscout-cli - MIDI device inspection tool

Usage:
  midiscout-cli <command> [flags]

Commands:
  devices     List connected MIDI devices (JSON)
  listen      Stream MIDI messages as JSONL (long-running, until Ctrl+C)
  export      Capture messages for a duration, then output as JSON or CSV
  virtual     Enable virtual MIDI destination and stream messages
  send        Send a MIDI message via virtual output port
  spy         Spy on output ports / list available outputs
  profile     List or record device profiles
  version     Print version

Use "midiscout-cli <command> --help" for more information about a command.
`)
}
