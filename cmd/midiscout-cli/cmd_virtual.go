package main

import (
	"flag"
	"fmt"
	"midiscout/devices"
	"os"
)

func runVirtual(args []string) {
	fs := flag.NewFlagSet("virtual", flag.ExitOnError)
	duration := fs.Duration("duration", 0, "Stop after this duration (e.g., 5s, 1m). 0=run forever")
	maxMessages := fs.Int("max", 0, "Stop after receiving this many messages. 0=unlimited")
	includeClock := fs.Bool("include-clock", false, "Include TimingClock messages")
	includeActiveSense := fs.Bool("include-active-sensing", false, "Include ActiveSensing messages")
	fs.Parse(args)

	filter := &CLIFilter{
		IncludeClock:       *includeClock,
		IncludeActiveSense: *includeActiveSense,
	}

	emitter := NewCLIEventEmitter(os.Stdout, os.Stderr)
	filteredEmitter := &FilteredEmitter{
		inner:  emitter,
		filter: filter,
	}

	scout := devices.NewScout(filteredEmitter)
	err := captureVirtual(scout, func() {
		if *maxMessages > 0 {
			filteredEmitter.SetMaxMessages(*maxMessages)
		}
		waitForOwnedCapture(filteredEmitter.Done(), *duration)
	})
	if err != nil {
		emitter.LogError(err.Error())
		os.Exit(1) // All session cleanup has completed before process exit.
	}
}

type virtualCaptureSession interface {
	Start() error
	Stop()
	EnableVirtualDestination() error
}

func captureVirtual(scout virtualCaptureSession, wait func()) error {
	defer scout.Stop()
	if err := scout.Start(); err != nil {
		return fmt.Errorf("failed to start: %w", err)
	}
	if err := scout.EnableVirtualDestination(); err != nil {
		return fmt.Errorf("failed to enable virtual destination: %w", err)
	}
	wait()
	return nil
}
