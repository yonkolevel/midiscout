package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"midiscout/devices"
	"os"
	"os/signal"
	"syscall"
	"time"

	driver "gitlab.com/gomidi/midi/v2/drivers/rtmididrv"
)

func runSpy(args []string) {
	fs := flag.NewFlagSet("spy", flag.ExitOnError)
	listOutputs := fs.Bool("list", false, "List available output ports")
	duration := fs.Duration("duration", 0, "Stop after this duration. 0=run forever")
	maxMessages := fs.Int("max", 0, "Stop after receiving this many messages. 0=unlimited")
	includeClock := fs.Bool("include-clock", false, "Include TimingClock messages")
	includeActiveSense := fs.Bool("include-active-sensing", false, "Include ActiveSensing messages")
	fs.Parse(args)

	if *listOutputs {
		listAvailableOutputs()
		return
	}

	outputName := fs.Arg(0)
	if outputName == "" {
		fmt.Fprintln(os.Stderr, "Usage: midiscout-cli spy [--list] <output-name> [flags]")
		os.Exit(1)
	}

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

	err = scout.SpyOnOutput(outputName)
	if err != nil {
		emitter.LogError(fmt.Sprintf("failed to spy on output: %v", err))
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

func listAvailableOutputs() {
	drv, err := driver.New()
	if err != nil {
		fmt.Fprintf(os.Stderr, `{"level":"error","message":"failed to init MIDI driver: %s"}`+"\n", err)
		os.Exit(1)
	}
	defer drv.Close()

	type OutputInfo struct {
		Name string `json:"name"`
	}

	var outputs []OutputInfo
	outs, err := drv.Outs()
	if err == nil {
		for _, out := range outs {
			outputs = append(outputs, OutputInfo{Name: out.String()})
		}
	}

	if outputs == nil {
		outputs = []OutputInfo{}
	}

	out, _ := json.MarshalIndent(outputs, "", "  ")
	fmt.Println(string(out))
}
