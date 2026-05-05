package main

import (
	"flag"
	"fmt"
	"midiscout/devices"
	"os"
	"os/signal"
	"syscall"
	"time"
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
	err := scout.Start()
	if err != nil {
		emitter.LogError(fmt.Sprintf("failed to start: %v", err))
		os.Exit(1)
	}
	defer scout.Stop()

	err = scout.EnableVirtualDestination()
	if err != nil {
		emitter.LogError(fmt.Sprintf("failed to enable virtual destination: %v", err))
		os.Exit(1)
	}

	// Handle shutdown signals
	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, syscall.SIGINT, syscall.SIGTERM)

	var timer *time.Timer
	if *duration > 0 {
		timer = time.NewTimer(*duration)
	}

	if *maxMessages > 0 {
		filteredEmitter.SetMaxMessages(*maxMessages)
	}

	select {
	case <-sigChan:
	case <-filteredEmitter.Done():
	case <-func() <-chan time.Time {
		if timer != nil {
			return timer.C
		}
		return make(chan time.Time)
	}():
	}
}
