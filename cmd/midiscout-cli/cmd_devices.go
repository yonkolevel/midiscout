package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"

	driver "gitlab.com/gomidi/midi/v2/drivers/rtmididrv"
)

func runDevices(args []string) {
	fs := flag.NewFlagSet("devices", flag.ExitOnError)
	fs.Parse(args)

	drv, err := driver.New()
	if err != nil {
		fmt.Fprintf(os.Stderr, `{"level":"error","message":"failed to init MIDI driver: %s"}`+"\n", err)
		os.Exit(1)
	}
	defer drv.Close()

	type DeviceInfo struct {
		Name      string `json:"name"`
		Direction string `json:"direction"`
	}

	var deviceList []DeviceInfo

	ins, err := drv.Ins()
	if err == nil {
		for _, in := range ins {
			deviceList = append(deviceList, DeviceInfo{Name: in.String(), Direction: "input"})
		}
	}

	outs, err := drv.Outs()
	if err == nil {
		for _, out := range outs {
			deviceList = append(deviceList, DeviceInfo{Name: out.String(), Direction: "output"})
		}
	}

	if deviceList == nil {
		deviceList = []DeviceInfo{}
	}

	out, err := json.MarshalIndent(deviceList, "", "  ")
	if err != nil {
		fmt.Fprintf(os.Stderr, `{"level":"error","message":"failed to marshal devices: %s"}`+"\n", err)
		os.Exit(1)
	}
	fmt.Println(string(out))
}
