package main

import (
	"midiscout/devices"
	"sync"
)

func runListen(args []string) { runOwnedCaptureCommand("listen", args) }

// FilteredEmitter wraps a CLIEventEmitter and applies filters before emitting.
type FilteredEmitter struct {
	mu          sync.Mutex
	inner       *CLIEventEmitter
	filter      *CLIFilter
	stopped     bool
	msgCount    int
	maxMessages int
	done        chan struct{}
	doneOnce    sync.Once
}

func (f *FilteredEmitter) Emit(eventName string, data ...any) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.stopped || f.inner.Err() != nil || (f.maxMessages > 0 && f.msgCount >= f.maxMessages) {
		return
	}
	if eventName == "midi_message" && len(data) > 0 {
		if msg, ok := data[0].(*devices.MIDIMessage); ok && msg != nil {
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
	f.mu.Lock()
	defer f.mu.Unlock()
	f.maxMessages = max
	if f.done == nil {
		f.done = make(chan struct{})
	}
}

func (f *FilteredEmitter) Done() <-chan struct{} {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.done == nil {
		f.done = make(chan struct{})
	}
	return f.done
}

// Stop rejects callbacks before session shutdown and is safe to repeat.
func (f *FilteredEmitter) Stop() {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.stopped = true
	if f.done == nil {
		f.done = make(chan struct{})
	}
	f.doneOnce.Do(func() { close(f.done) })
}
