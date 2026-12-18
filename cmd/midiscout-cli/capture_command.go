package main

import (
	"bytes"
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"midiscout/devices"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

// captureSession is the command's owned MIDI boundary. Tests inject synthetic
// sessions, including callbacks delivered synchronously during Start.
type captureSession interface {
	Start() error
	Stop()
	EnableVirtualDestination() error
	SpyOnOutput(string) error
}

type captureOptions struct {
	filter                 CLIFilter
	duration               time.Duration
	max                    int
	format, output, target string
	list                   bool
}

func parseCaptureOptions(kind string, args []string, help io.Writer) (captureOptions, error) {
	var o captureOptions
	fs := flag.NewFlagSet(kind, flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	fs.Usage = func() {}
	duration := time.Duration(0)
	if kind == "export" {
		duration = 5 * time.Second
	}
	fs.DurationVar(&o.duration, "duration", duration, "Stop after duration. 0=run forever")
	fs.IntVar(&o.max, "max", 0, "Stop after this many matching messages. 0=unlimited")
	fs.BoolVar(&o.filter.IncludeClock, "include-clock", false, "Include TimingClock messages")
	fs.BoolVar(&o.filter.IncludeActiveSense, "include-active-sensing", false, "Include ActiveSensing messages")
	if kind == "listen" || kind == "export" {
		fs.StringVar(&o.filter.Device, "device", "", "Filter by device name (substring match)")
		fs.StringVar(&o.filter.MessageType, "type", "", "Filter by message type (case-insensitive)")
		fs.IntVar(&o.filter.Channel, "channel", 0, "Filter by MIDI channel (1-16, 0=all)")
	}
	if kind == "export" {
		fs.StringVar(&o.format, "format", "json", "Output format: json or csv")
		fs.StringVar(&o.output, "output", "", "Output file path (default: stdout)")
	}
	if kind == "spy" {
		fs.BoolVar(&o.list, "list", false, "List available output ports")
	}
	// Go flags stop at a positional argument. Parse subsequent flag segments too
	// for the documented `spy name --duration ...` form, without moving flag values.
	for {
		if err := fs.Parse(args); err != nil {
			if errors.Is(err, flag.ErrHelp) {
				fmt.Fprintf(help, "Usage of %s:\n", kind)
				fs.SetOutput(help)
				fs.PrintDefaults()
			}
			return o, err
		}
		rest := fs.Args()
		if len(rest) == 0 {
			break
		}
		if kind != "spy" || o.target != "" {
			return o, fmt.Errorf("unexpected argument: %s", rest[0])
		}
		o.target = rest[0]
		args = rest[1:]
	}
	if o.max < 0 {
		return o, errors.New("max must be nonnegative (0=unlimited)")
	}
	if o.duration < 0 {
		return o, errors.New("duration must be nonnegative (0=unlimited)")
	}
	if err := o.filter.Validate(); err != nil {
		return o, err
	}
	if kind == "export" && o.format != "json" && o.format != "csv" {
		return o, errors.New("format must be json or csv")
	}
	if kind == "spy" && !o.list && o.target == "" {
		return o, errors.New("spy requires an output name or --list")
	}
	return o, nil
}

func runCaptureCommand(kind string, args []string, stdout, stderr io.Writer, newSession func(devices.EventEmitter) captureSession) int {
	return runCaptureCommandWithOutputs(kind, args, stdout, stderr, newSession, listAvailableOutputs)
}

func runCaptureCommandWithOutputs(kind string, args []string, stdout, stderr io.Writer, newSession func(devices.EventEmitter) captureSession, listOutputs func(io.Writer) error) int {
	// Go normally exits immediately on fd1/fd2 EPIPE. Subscribe for this
	// invocation so writes return errors and owned cleanup runs; Stop restores
	// the prior signal policy, unlike a process-wide signal.Ignore.
	pipeSignals := make(chan os.Signal, 1)
	signal.Notify(pipeSignals, syscall.SIGPIPE)
	defer signal.Stop(pipeSignals)
	logger := NewCLIEventEmitter(stdout, stderr)
	var help bytes.Buffer
	o, err := parseCaptureOptions(kind, args, &help)
	if errors.Is(err, flag.ErrHelp) {
		if err := writeLine(stderr, bytes.TrimSuffix(help.Bytes(), []byte("\n"))); err != nil {
			return 1
		}
		return 0
	}
	if err != nil {
		logger.LogError(err.Error())
		return 1
	}
	if o.list {
		if err := listOutputs(stdout); err != nil {
			logger.LogError(err.Error())
			return 1
		}
		return 0
	}
	// Register signals before starting listeners; an interrupt during setup must
	// still run the same owned cleanup as duration/limit/error completion.
	ctx, cancel := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer cancel()
	err = captureAndWrite(ctx, kind, o, logger, newSession)
	if err != nil {
		if logger.Err() == nil {
			logger.LogError(err.Error())
		}
		return 1
	}
	if logger.Err() != nil {
		return 1
	}
	return 0
}

func captureAndWrite(ctx context.Context, kind string, o captureOptions, logger *CLIEventEmitter, newSession func(devices.EventEmitter) captureSession) error {
	var emitter devices.EventEmitter
	var done <-chan struct{}
	var stopAdmission func()
	var collector *CollectingEmitter
	if kind == "export" {
		collector = &CollectingEmitter{filter: &o.filter, stderr: logger, messages: make([]devices.MIDIMessage, 0)}
		collector.SetMaxMessages(o.max)
		emitter = collector
		done = collector.Done()
		stopAdmission = collector.Stop
	} else {
		filtered := &FilteredEmitter{inner: logger, filter: &o.filter}
		filtered.SetMaxMessages(o.max)
		emitter = filtered
		done = filtered.Done()
		stopAdmission = filtered.Stop
	}
	scout := newSession(emitter)
	// Admission closes before owned resources stop, including failed partial setup.
	err := func() error {
		defer scout.Stop()
		defer stopAdmission()
		if err := scout.Start(); err != nil {
			return fmt.Errorf("failed to start: %w", err)
		}
		if logger.Err() != nil {
			return logger.Err()
		}
		switch kind {
		case "virtual":
			if err := scout.EnableVirtualDestination(); err != nil {
				return fmt.Errorf("failed to enable virtual destination: %w", err)
			}
		case "spy":
			if err := scout.SpyOnOutput(o.target); err != nil {
				return fmt.Errorf("failed to spy on output: %w", err)
			}
		}
		var deadline <-chan time.Time
		if o.duration > 0 {
			timer := time.NewTimer(o.duration)
			defer timer.Stop()
			deadline = timer.C
		}
		select {
		case <-ctx.Done():
		case <-done:
		case <-logger.Failed():
		case <-deadline:
		}
		return nil
	}()
	if err != nil {
		return err
	}
	if logger.Err() != nil {
		return logger.Err()
	}
	if collector != nil {
		return writeCaptureOutput(o, logger.stdout, collector.GetMessages(), func(path string) (io.WriteCloser, error) { return os.Create(path) })
	}
	return nil
}

func writeCaptureOutput(o captureOptions, stdout io.Writer, messages []devices.MIDIMessage, openOutput func(string) (io.WriteCloser, error)) (err error) {
	writer := stdout
	if o.output != "" {
		f, createErr := openOutput(o.output)
		if createErr != nil {
			return fmt.Errorf("failed to create output file: %w", createErr)
		}
		defer func() {
			if closeErr := f.Close(); closeErr != nil {
				err = errors.Join(err, fmt.Errorf("failed to close output file: %w", closeErr))
			}
		}()
		writer = f
	}
	if o.format == "csv" {
		err = writeCSV(writer, messages)
	} else {
		err = writeJSON(writer, messages)
	}
	if err != nil {
		return fmt.Errorf("failed to write %s export: %w", strings.ToUpper(o.format), err)
	}
	return nil
}

func runOwnedCaptureCommand(kind string, args []string) {
	code := runCaptureCommand(kind, args, os.Stdout, os.Stderr, func(e devices.EventEmitter) captureSession { return devices.NewScout(e) })
	if code != 0 {
		os.Exit(code)
	}
}
