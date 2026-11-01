package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"gitlab.com/gomidi/midi/v2/drivers"
)

// fakeDevicePort satisfies both drivers.In and drivers.Out; only String() is
// observed by the devices command.
type fakeDevicePort struct{ name string }

func (p fakeDevicePort) Open() error             { return nil }
func (p fakeDevicePort) Close() error            { return nil }
func (p fakeDevicePort) IsOpen() bool            { return true }
func (p fakeDevicePort) Number() int             { return 0 }
func (p fakeDevicePort) String() string          { return p.name }
func (p fakeDevicePort) Underlying() interface{} { return nil }
func (p fakeDevicePort) Listen(func([]byte, int32), drivers.ListenConfig) (func(), error) {
	return func() {}, nil
}
func (p fakeDevicePort) Send([]byte) error { return nil }

type fakeDeviceDriver struct {
	ins     []drivers.In
	outs    []drivers.Out
	insErr  error
	outsErr error
}

func (d *fakeDeviceDriver) Ins() ([]drivers.In, error)  { return d.ins, d.insErr }
func (d *fakeDeviceDriver) Outs() ([]drivers.Out, error) { return d.outs, d.outsErr }
func (d *fakeDeviceDriver) Close() error                { return nil }

type failingWriter struct{ err error }

func (w failingWriter) Write([]byte) (int, error) { return 0, w.err }

func TestWriteDevicesDistinguishesFailureFromEmpty(t *testing.T) {
	enumFailure := errors.New("cannot enumerate ports")

	t.Run("empty list is valid JSON", func(t *testing.T) {
		var stdout bytes.Buffer
		err := writeDevices(&stdout, func() ([]drivers.In, error) { return nil, nil }, func() ([]drivers.Out, error) { return nil, nil })
		if err != nil || stdout.String() != "[]\n" {
			t.Fatalf("empty list changed: err=%v stdout=%q", err, stdout.String())
		}
	})

	t.Run("input enumeration failure is not empty success", func(t *testing.T) {
		var stdout bytes.Buffer
		err := writeDevices(&stdout, func() ([]drivers.In, error) { return nil, enumFailure }, func() ([]drivers.Out, error) { return nil, nil })
		if !errors.Is(err, enumFailure) || stdout.Len() != 0 {
			t.Fatalf("failed read became empty success: err=%v stdout=%q", err, stdout.String())
		}
	})

	t.Run("output enumeration failure is not empty success", func(t *testing.T) {
		var stdout bytes.Buffer
		err := writeDevices(&stdout, func() ([]drivers.In, error) { return nil, nil }, func() ([]drivers.Out, error) { return nil, enumFailure })
		if !errors.Is(err, enumFailure) || stdout.Len() != 0 {
			t.Fatalf("failed read became empty success: err=%v stdout=%q", err, stdout.String())
		}
	})

	t.Run("lists input and output devices", func(t *testing.T) {
		var stdout bytes.Buffer
		err := writeDevices(&stdout,
			func() ([]drivers.In, error) { return []drivers.In{fakeDevicePort{name: "Keyboard"}}, nil },
			func() ([]drivers.Out, error) { return []drivers.Out{fakeDevicePort{name: "Synth"}}, nil })
		if err != nil {
			t.Fatal(err)
		}
		var devices []struct {
			Name      string `json:"name"`
			Direction string `json:"direction"`
		}
		if err := json.Unmarshal(stdout.Bytes(), &devices); err != nil {
			t.Fatalf("invalid JSON: %v", err)
		}
		if len(devices) != 2 || devices[0].Name != "Keyboard" || devices[0].Direction != "input" || devices[1].Name != "Synth" || devices[1].Direction != "output" {
			t.Fatalf("unexpected devices: %+v", devices)
		}
	})

	t.Run("stdout write failure is reported", func(t *testing.T) {
		writeErr := errors.New("broken pipe")
		err := writeDevices(failingWriter{err: writeErr}, func() ([]drivers.In, error) { return nil, nil }, func() ([]drivers.Out, error) { return nil, nil })
		if !errors.Is(err, writeErr) {
			t.Fatalf("write failure not reported: err=%v", err)
		}
	})
}

func TestRunDevicesCommandExitContract(t *testing.T) {
	newDriver := func() (deviceEnumerator, error) {
		return &fakeDeviceDriver{
			ins:  []drivers.In{fakeDevicePort{name: "Keyboard"}},
			outs: []drivers.Out{fakeDevicePort{name: "Synth"}},
		}, nil
	}

	t.Run("success writes JSON to stdout and exits zero", func(t *testing.T) {
		var stdout, stderr bytes.Buffer
		if code := runDevicesCommand(nil, &stdout, &stderr, newDriver); code != 0 {
			t.Fatalf("exit=%d stderr=%q", code, stderr.String())
		}
		if !json.Valid(stdout.Bytes()) {
			t.Fatalf("stdout is not JSON: %q", stdout.String())
		}
	})

	t.Run("driver init failure exits nonzero with structured stderr", func(t *testing.T) {
		var stdout, stderr bytes.Buffer
		code := runDevicesCommand(nil, &stdout, &stderr, func() (deviceEnumerator, error) {
			return nil, errors.New(`driver "broken" unavailable`)
		})
		if code == 0 || stdout.Len() != 0 {
			t.Fatalf("init failure became success: exit=%d stdout=%q", code, stdout.String())
		}
		assertStructuredError(t, stderr.String())
	})

	t.Run("enumeration failure exits nonzero with structured stderr", func(t *testing.T) {
		var stdout, stderr bytes.Buffer
		code := runDevicesCommand(nil, &stdout, &stderr, func() (deviceEnumerator, error) {
			return &fakeDeviceDriver{insErr: errors.New(`bad "device"`)}, nil
		})
		if code == 0 || stdout.Len() != 0 {
			t.Fatalf("enumeration failure became success: exit=%d stdout=%q", code, stdout.String())
		}
		assertStructuredError(t, stderr.String())
	})
}

func assertStructuredError(t *testing.T, stderr string) {
	t.Helper()
	if !json.Valid([]byte(stderr)) {
		t.Fatalf("stderr is not a structured log: %q", stderr)
	}
	var entry struct {
		Level   string `json:"level"`
		Message string `json:"message"`
	}
	if err := json.Unmarshal([]byte(strings.TrimSpace(stderr)), &entry); err != nil {
		t.Fatalf("bad log entry: %v", err)
	}
	if entry.Level != "error" || entry.Message == "" {
		t.Fatalf("unexpected log entry: %+v", entry)
	}
}
