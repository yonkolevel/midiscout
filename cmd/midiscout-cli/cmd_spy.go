package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"midiscout/devices"
	"os"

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
	err := captureSpy(scout, outputName, func() {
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

type spyCaptureSession interface {
	Start() error
	Stop()
	SpyOnOutput(string) error
}

func captureSpy(scout spyCaptureSession, outputName string, wait func()) error {
	defer scout.Stop()
	if err := scout.Start(); err != nil {
		return fmt.Errorf("failed to start: %w", err)
	}
	if err := scout.SpyOnOutput(outputName); err != nil {
		return fmt.Errorf("failed to spy on output: %w", err)
	}
	wait()
	return nil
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
