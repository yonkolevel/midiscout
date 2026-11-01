package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"

	"gitlab.com/gomidi/midi/v2/drivers"
	driver "gitlab.com/gomidi/midi/v2/drivers/rtmididrv"
)

// deviceEnumerator is the driver seam the devices command depends on. rtmididrv's
// Driver satisfies it; tests inject a fake to verify the exit/output contract.
type deviceEnumerator interface {
	Ins() ([]drivers.In, error)
	Outs() ([]drivers.Out, error)
	Close() error
}

func runDevices(args []string) {
	if code := runDevicesCommand(args, os.Stdout, os.Stderr, func() (deviceEnumerator, error) { return driver.New() }); code != 0 {
		os.Exit(code)
	}
}

// runDevicesCommand preserves structured errors and a failing exit status for
// enumeration, argument, and output failures. stdout carries only the device
// JSON array; stderr carries structured error logs.
func runDevicesCommand(args []string, stdout, stderr io.Writer, newDriver func() (deviceEnumerator, error)) int {
	logger := NewCLIEventEmitter(stdout, stderr)
	fs := flag.NewFlagSet("devices", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	fs.Usage = func() {}
	if err := fs.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			if werr := writeLine(stderr, []byte("Usage: midiscout-cli devices")); werr != nil {
				return 1
			}
			return 0
		}
		logger.LogError(err.Error())
		return 1
	}
	drv, err := newDriver()
	if err != nil {
		logger.LogError(fmt.Sprintf("failed to init MIDI driver: %s", err))
		return 1
	}
	defer drv.Close()
	if err := writeDevices(stdout, drv.Ins, drv.Outs); err != nil {
		logger.LogError(err.Error())
		return 1
	}
	return 0
}

// writeDevices enumerates inputs then outputs, and writes a single JSON array.
// Enumeration and write failures are returned rather than silently swallowed.
func writeDevices(stdout io.Writer, enumerateIns func() ([]drivers.In, error), enumerateOuts func() ([]drivers.Out, error)) error {
	type DeviceInfo struct {
		Name      string `json:"name"`
		Direction string `json:"direction"`
	}
	var deviceList []DeviceInfo
	ins, err := enumerateIns()
	if err != nil {
		return fmt.Errorf("failed to list input ports: %w", err)
	}
	for _, in := range ins {
		deviceList = append(deviceList, DeviceInfo{Name: in.String(), Direction: "input"})
	}
	outs, err := enumerateOuts()
	if err != nil {
		return fmt.Errorf("failed to list output ports: %w", err)
	}
	for _, out := range outs {
		deviceList = append(deviceList, DeviceInfo{Name: out.String(), Direction: "output"})
	}
	if deviceList == nil {
		deviceList = []DeviceInfo{}
	}
	out, err := json.MarshalIndent(deviceList, "", "  ")
	if err != nil {
		return fmt.Errorf("failed to marshal devices: %w", err)
	}
	return writeLine(stdout, out)
}
