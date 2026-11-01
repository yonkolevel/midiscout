package main

import (
	"encoding/json"
	"fmt"
	"io"

	"gitlab.com/gomidi/midi/v2/drivers"
	driver "gitlab.com/gomidi/midi/v2/drivers/rtmididrv"
)

func runSpy(args []string) { runOwnedCaptureCommand("spy", args) }

func listAvailableOutputs(stdout io.Writer) error {
	drv, err := driver.New()
	if err != nil {
		return fmt.Errorf("failed to init MIDI driver: %w", err)
	}
	defer drv.Close()
	return writeAvailableOutputs(stdout, drv.Outs)
}

func writeAvailableOutputs(stdout io.Writer, enumerate func() ([]drivers.Out, error)) error {
	type OutputInfo struct {
		Name string `json:"name"`
	}

	var outputs []OutputInfo
	outs, err := enumerate()
	if err != nil {
		return fmt.Errorf("failed to list output ports: %w", err)
	}
	for _, out := range outs {
		outputs = append(outputs, OutputInfo{Name: out.String()})
	}

	if outputs == nil {
		outputs = []OutputInfo{}
	}

	out, err := json.MarshalIndent(outputs, "", "  ")
	if err != nil {
		return err
	}
	return writeLine(stdout, out)
}
