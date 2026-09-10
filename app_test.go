package main

import (
	"errors"
	"gitlab.com/gomidi/midi/v2/drivers"
	"testing"

	"midiscout/devices"
)

func TestAppExportEmptyCaptureDoesNotRequireNativeDialog(t *testing.T) {
	app := NewApp()
	app.scout = devices.NewScout(nil)
	for name, export := range map[string]func() (string, error){
		"JSON": app.ExportMessagesJSON,
		"CSV":  app.ExportMessagesCSV,
	} {
		t.Run(name, func(t *testing.T) {
			// No Wails context: an accidental native dialog call cannot silently pass.
			path, err := export()
			if err == nil || err.Error() != "no messages to export" || path != "" {
				t.Fatalf("expected empty-capture error and no path, got %q, %v", path, err)
			}
		})
	}
}

// This driver enumerates synthetic output names only. No native driver or MIDI send is used.
type appTopologyDriver struct {
	names []string
	err   error
}

func (d *appTopologyDriver) Ins() ([]drivers.In, error) { return nil, nil }
func (d *appTopologyDriver) Outs() ([]drivers.Out, error) {
	var ports []drivers.Out
	for _, name := range d.names {
		ports = append(ports, &appTopologyOutput{name: name})
	}
	return ports, d.err
}
func (d *appTopologyDriver) OpenVirtualIn(string) (drivers.In, error) {
	return nil, errors.New("not used")
}
func (d *appTopologyDriver) OpenVirtualOut(string) (drivers.Out, error) {
	return nil, errors.New("not used")
}

type appTopologyOutput struct{ name string }

func (p *appTopologyOutput) String() string          { return p.name }
func (p *appTopologyOutput) Number() int             { return 0 }
func (p *appTopologyOutput) IsOpen() bool            { return false }
func (p *appTopologyOutput) Open() error             { return errors.New("must not open enumeration-only output") }
func (p *appTopologyOutput) Close() error            { return errors.New("must not close unowned output") }
func (p *appTopologyOutput) Underlying() interface{} { return nil }
func (p *appTopologyOutput) Send([]byte) error       { return errors.New("must not send MIDI") }

type appTopologyEmitter struct{}

func (appTopologyEmitter) Emit(string, ...any) {}
func (appTopologyEmitter) LogInfo(string)      {}
func (appTopologyEmitter) LogError(string)     {}

func TestAppGetDevicesHydratesFromScoutSnapshot(t *testing.T) {
	app := NewApp()
	app.scout = devices.NewScout(appTopologyEmitter{})
	drv := &appTopologyDriver{names: []string{"B", "A"}}
	app.scout.Driver = drv
	if err := app.scout.Start(); err != nil {
		t.Fatal(err)
	}
	defer app.scout.Stop()
	snapshot := app.GetDevices()
	if len(snapshot) != 2 || snapshot[0].Name != "A" || snapshot[1].Name != "B" {
		t.Fatalf("initial topology is not available to a late frontend: %+v", snapshot)
	}
	snapshot[0].Name = "mutated by caller"
	if app.GetDevices()[0].Name != "A" {
		t.Fatal("snapshot shared mutable state")
	}
	app.scout.Stop()
	drv.err = errors.New("enumeration unavailable")
	if err := app.scout.Start(); err == nil {
		t.Fatal("expected enumeration failure")
	}
	if len(app.GetDevices()) != 2 {
		t.Fatal("failed read masqueraded as empty snapshot")
	}
	drv.err = nil
	drv.names = nil
	if err := app.scout.Start(); err != nil {
		t.Fatal(err)
	}
	if snapshot = app.GetDevices(); snapshot == nil || len(snapshot) != 0 {
		t.Fatalf("successful empty topology = %+v", snapshot)
	}
}

func TestAppGetDevicesBeforeStartupIsEmpty(t *testing.T) {
	if snapshot := NewApp().GetDevices(); snapshot == nil || len(snapshot) != 0 {
		t.Fatalf("pre-startup snapshot = %+v", snapshot)
	}
}
