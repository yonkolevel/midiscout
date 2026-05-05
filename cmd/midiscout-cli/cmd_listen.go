package main

import (
	"flag"
	"fmt"
	"midiscout/devices"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"
)

func runListen(args []string) {
	fs := flag.NewFlagSet("listen", flag.ExitOnError)
	deviceFilter := fs.String("device", "", "Filter by device name (substring match)")
	typeFilter := fs.String("type", "", "Filter by message type (e.g., NoteOn, ControlChange)")
	channelFilter := fs.Int("channel", 0, "Filter by MIDI channel (1-16, 0=all)")
	duration := fs.Duration("duration", 0, "Stop after this duration (e.g., 5s, 1m). 0=run forever")
	maxMessages := fs.Int("max", 0, "Stop after receiving this many messages. 0=unlimited")
	includeClock := fs.Bool("include-clock", false, "Include TimingClock messages (excluded by default)")
	includeActiveSense := fs.Bool("include-active-sensing", false, "Include ActiveSensing messages (excluded by default)")
	fs.Parse(args)

	filter := &CLIFilter{
		Device:             *deviceFilter,
		MessageType:        *typeFilter,
		Channel:            *channelFilter,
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

	// Handle shutdown signals
	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, syscall.SIGINT, syscall.SIGTERM)

	// Handle duration
	var timer *time.Timer
	if *duration > 0 {
		timer = time.NewTimer(*duration)
	}

	// Handle max messages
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
		return make(chan time.Time) // never fires
	}():
	}
}

// FilteredEmitter wraps a CLIEventEmitter and applies filters before emitting.
type FilteredEmitter struct {
	inner        *CLIEventEmitter
	filter       *CLIFilter
	msgCount     int
	maxMessages  int
	done         chan struct{}
	doneOnce     sync.Once
}

func (f *FilteredEmitter) Emit(eventName string, data ...any) {
	if eventName == "midi_message" && len(data) > 0 {
		if msg, ok := data[0].(*devices.MIDIMessage); ok {
			if !f.filter.Matches(*msg) {
				return
			}
			f.msgCount++
			if f.maxMessages > 0 && f.msgCount >= f.maxMessages {
				f.inner.Emit(eventName, data...)
				f.doneOnce.Do(func() { close(f.done) })
				return
			}
		}
	}
	f.inner.Emit(eventName, data...)
}

func (f *FilteredEmitter) LogError(message string) {
	f.inner.LogError(message)
}

func (f *FilteredEmitter) LogInfo(message string) {
	f.inner.LogInfo(message)
}

func (f *FilteredEmitter) SetMaxMessages(max int) {
	f.maxMessages = max
	f.done = make(chan struct{})
}

func (f *FilteredEmitter) Done() <-chan struct{} {
	if f.done == nil {
		return make(chan struct{})
	}
	return f.done
}
