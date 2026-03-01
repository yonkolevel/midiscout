package main

import (
	"encoding/json"
	"io"
	"sync"
)

// CLIEventEmitter implements devices.EventEmitter by writing JSONL to stdout
// and log messages to stderr.
type CLIEventEmitter struct {
	stdout io.Writer
	stderr io.Writer
	mu     sync.Mutex
}

// NewCLIEventEmitter creates a new CLIEventEmitter.
func NewCLIEventEmitter(stdout, stderr io.Writer) *CLIEventEmitter {
	return &CLIEventEmitter{
		stdout: stdout,
		stderr: stderr,
	}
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
	var payload any
	if len(data) == 1 {
		payload = data[0]
	} else if len(data) > 1 {
		payload = data
	}

	env := eventEnvelope{
		Event: eventName,
		Data:  payload,
	}

	b, err := json.Marshal(env)
	if err != nil {
		e.LogError("failed to marshal event: " + err.Error())
		return
	}
	b = append(b, '\n')

	e.mu.Lock()
	defer e.mu.Unlock()
	e.stdout.Write(b)
}

func (e *CLIEventEmitter) LogError(message string) {
	entry := logEntry{Level: "error", Message: message}
	b, _ := json.Marshal(entry)
	b = append(b, '\n')

	e.mu.Lock()
	defer e.mu.Unlock()
	e.stderr.Write(b)
}

func (e *CLIEventEmitter) LogInfo(message string) {
	entry := logEntry{Level: "info", Message: message}
	b, _ := json.Marshal(entry)
	b = append(b, '\n')

	e.mu.Lock()
	defer e.mu.Unlock()
	e.stderr.Write(b)
}
