package main

import (
	"encoding/json"
	"fmt"
	"io"
	"sync"
)

// CLIEventEmitter serializes JSONL data and structured logs. Its first output
// failure is terminal so commands can stop capture and report a nonzero exit.
type CLIEventEmitter struct {
	stdout io.Writer
	stderr io.Writer
	mu     sync.Mutex
	err    error
	failed chan struct{}
}

func NewCLIEventEmitter(stdout, stderr io.Writer) *CLIEventEmitter {
	return &CLIEventEmitter{stdout: stdout, stderr: stderr, failed: make(chan struct{})}
}

type eventEnvelope struct {
	Event string `json:"event"`
	Data  any    `json:"data"`
}

type logEntry struct {
	Level   string `json:"level"`
	Message string `json:"message"`
}

func (e *CLIEventEmitter) Emit(eventName string, data ...any) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.err != nil {
		return
	}
	var payload any
	if len(data) == 1 {
		payload = data[0]
	} else if len(data) > 1 {
		payload = data
	}
	b, err := json.Marshal(eventEnvelope{Event: eventName, Data: payload})
	if err != nil {
		e.failLocked(fmt.Errorf("failed to marshal event: %w", err))
		return
	}
	if err := writeLine(e.stdout, b); err != nil {
		e.failLocked(fmt.Errorf("failed to write event: %w", err))
	}
}

func writeLine(w io.Writer, b []byte) error {
	b = append(b, '\n')
	n, err := w.Write(b)
	if err == nil && n != len(b) {
		err = io.ErrShortWrite
	}
	return err
}

func (e *CLIEventEmitter) failLocked(err error) {
	if e.err != nil {
		return
	}
	e.err = err
	close(e.failed)
	b, _ := json.Marshal(logEntry{Level: "error", Message: err.Error()})
	// If stderr itself is broken, retain the original error without recursion.
	_ = writeLine(e.stderr, b)
}

func (e *CLIEventEmitter) log(level, message string) {
	e.mu.Lock()
	defer e.mu.Unlock()
	b, _ := json.Marshal(logEntry{Level: level, Message: message})
	if err := writeLine(e.stderr, b); err != nil {
		e.failLocked(fmt.Errorf("failed to write log: %w", err))
	}
}

func (e *CLIEventEmitter) LogError(message string) { e.log("error", message) }
func (e *CLIEventEmitter) LogInfo(message string)  { e.log("info", message) }
func (e *CLIEventEmitter) Failed() <-chan struct{} { return e.failed }
func (e *CLIEventEmitter) Err() error {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.err
}
