package main

import (
	"context"
	"reflect"
	"testing"

	"gitlab.com/gomidi/midi/v2/drivers"
	"midiscout/devices"
)

type appHeldOutput struct {
	appRecordingOutput
	packets [][]byte
}

func (p *appHeldOutput) Send(packet []byte) error {
	p.packets = append(p.packets, append([]byte(nil), packet...))
	return nil
}

type appHeldDriver struct {
	appTopologyDriver
	output *appHeldOutput
}

func (d *appHeldDriver) OpenVirtualOut(string) (drivers.Out, error) {
	d.output.open = true
	return d.output, nil
}

func TestAppHeldOutputBindingsKeepRouteOwnershipThroughShutdown(t *testing.T) {
	app := NewApp()
	if app.GetMIDIOutputRoute() != "" {
		t.Fatal("unavailable output advertised")
	}
	if _, err := app.BeginHeldNote("unknown", 1, 60, 100); err == nil {
		t.Fatal("unavailable Begin succeeded")
	}
	if err := app.EndHeldNote("stale"); err != nil {
		t.Fatal(err)
	}
	out := &appHeldOutput{}
	app.scout = devices.NewScout(appTopologyEmitter{})
	app.scout.Driver = &appHeldDriver{output: out}
	app.captureAvailable = true
	if err := app.EnableVirtualOutput(); err != nil {
		t.Fatal(err)
	}
	route := app.GetMIDIOutputRoute()
	if route == "" {
		t.Fatal("enabled output missing route")
	}
	token, err := app.BeginHeldNote(route, 2, 60, 100)
	if err != nil {
		t.Fatal(err)
	}
	app.shutdown(context.Background())
	if err := app.EndHeldNote(token); err != nil {
		t.Fatal(err)
	}
	if _, err := app.BeginHeldNote(route, 2, 60, 100); err == nil {
		t.Fatal("post-shutdown Begin admitted")
	}
	if !reflect.DeepEqual(out.packets, [][]byte{{0x91, 60, 100}, {0x81, 60, 0}}) {
		t.Fatalf("held note not released exactly once: %v", out.packets)
	}
}
