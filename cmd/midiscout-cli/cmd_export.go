package main

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"midiscout/devices"
	"strconv"
	"sync"
	"time"
)

func runExport(args []string) { runOwnedCaptureCommand("export", args) }

func writeJSON(w io.Writer, messages []devices.MIDIMessage) error {
	export := struct {
		ExportedAt string                `json:"exportedAt"`
		Count      int                   `json:"count"`
		Messages   []devices.MIDIMessage `json:"messages"`
	}{
		ExportedAt: time.Now().Format(time.RFC3339),
		Count:      len(messages),
		Messages:   messages,
	}

	b, err := json.MarshalIndent(export, "", "  ")
	if err != nil {
		return err
	}
	return writeLine(w, b)
}

func writeCSV(w io.Writer, messages []devices.MIDIMessage) error {
	writer := csv.NewWriter(w)

	header := []string{"ID", "Type", "Channel", "Note", "Velocity", "Value", "DeviceID", "Timestamp", "Data"}
	if err := writer.Write(header); err != nil {
		return err
	}

	for _, msg := range messages {
		dataStr := ""
		if msg.Data != nil {
			for i, b := range msg.Data {
				if i > 0 {
					dataStr += " "
				}
				dataStr += fmt.Sprintf("%02X", b)
			}
		}

		record := []string{
			strconv.Itoa(msg.ID),
			msg.Type,
			strconv.Itoa(msg.Channel),
			strconv.Itoa(msg.Note),
			strconv.Itoa(msg.Velocity),
			strconv.Itoa(msg.Value),
			msg.DeviceID,
			strconv.Itoa(int(msg.Timestamp)),
			dataStr,
		}
		if err := writer.Write(record); err != nil {
			return err
		}
	}
	writer.Flush()
	return writer.Error()
}

// CollectingEmitter collects MIDI messages for batch output.
type CollectingEmitter struct {
	filter      *CLIFilter
	stderr      *CLIEventEmitter
	messages    []devices.MIDIMessage
	mu          sync.Mutex
	stopped     bool
	msgCount    int
	maxMessages int
	done        chan struct{}
	doneOnce    sync.Once
}

func (c *CollectingEmitter) Emit(eventName string, data ...any) {
	if eventName == "midi_message" && len(data) > 0 {
		if msg, ok := data[0].(*devices.MIDIMessage); ok && msg != nil {
			if !c.filter.Matches(*msg) {
				return
			}
			c.mu.Lock()
			defer c.mu.Unlock()
			if c.stopped || (c.maxMessages > 0 && c.msgCount >= c.maxMessages) {
				return
			}
			c.messages = append(c.messages, *msg)
			c.msgCount++
			shouldClose := c.maxMessages > 0 && c.msgCount >= c.maxMessages

			if shouldClose {
				c.doneOnce.Do(func() { close(c.done) })
			}
			return
		}
	}
	// Non-message events are silently ignored in export mode
}

func (c *CollectingEmitter) LogError(message string) {
	c.stderr.LogError(message)
}

func (c *CollectingEmitter) LogInfo(message string) {
	c.stderr.LogInfo(message)
}

func (c *CollectingEmitter) SetMaxMessages(max int) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.maxMessages = max
	if c.done == nil {
		c.done = make(chan struct{})
	}
}

func (c *CollectingEmitter) Done() <-chan struct{} {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.done == nil {
		c.done = make(chan struct{})
	}
	return c.done
}

func (c *CollectingEmitter) GetMessages() []devices.MIDIMessage {
	c.mu.Lock()
	defer c.mu.Unlock()
	result := make([]devices.MIDIMessage, len(c.messages))
	copy(result, c.messages)
	return result
}

// Stop freezes the export snapshot before owned listeners are released.
func (c *CollectingEmitter) Stop() {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.stopped = true
	if c.done == nil {
		c.done = make(chan struct{})
	}
	c.doneOnce.Do(func() { close(c.done) })
}
