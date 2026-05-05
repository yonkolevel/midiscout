package main

import (
	"encoding/csv"
	"encoding/json"
	"flag"
	"fmt"
	"midiscout/devices"
	"os"
	"os/signal"
	"strconv"
	"sync"
	"syscall"
	"time"
)

func runExport(args []string) {
	fs := flag.NewFlagSet("export", flag.ExitOnError)
	deviceFilter := fs.String("device", "", "Filter by device name (substring match)")
	typeFilter := fs.String("type", "", "Filter by message type")
	channelFilter := fs.Int("channel", 0, "Filter by MIDI channel (1-16, 0=all)")
	duration := fs.Duration("duration", 5*time.Second, "Capture duration (e.g., 5s, 1m)")
	maxMessages := fs.Int("max", 0, "Stop after receiving this many messages. 0=unlimited")
	format := fs.String("format", "json", "Output format: json or csv")
	output := fs.String("output", "", "Output file path (default: stdout)")
	includeClock := fs.Bool("include-clock", false, "Include TimingClock messages")
	includeActiveSense := fs.Bool("include-active-sensing", false, "Include ActiveSensing messages")
	fs.Parse(args)

	filter := &CLIFilter{
		Device:             *deviceFilter,
		MessageType:        *typeFilter,
		Channel:            *channelFilter,
		IncludeClock:       *includeClock,
		IncludeActiveSense: *includeActiveSense,
	}

	// Use a collecting emitter that stores messages
	collector := &CollectingEmitter{
		filter:   filter,
		stderr:   NewCLIEventEmitter(os.Stdout, os.Stderr),
		messages: make([]devices.MIDIMessage, 0),
	}

	scout := devices.NewScout(collector)
	err := scout.Start()
	if err != nil {
		collector.stderr.LogError(fmt.Sprintf("failed to start: %v", err))
		os.Exit(1)
	}
	defer scout.Stop()

	// Handle shutdown signals
	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, syscall.SIGINT, syscall.SIGTERM)

	var timer *time.Timer
	if *duration > 0 {
		timer = time.NewTimer(*duration)
	}

	if *maxMessages > 0 {
		collector.SetMaxMessages(*maxMessages)
	}

	// Wait for capture to complete
	select {
	case <-sigChan:
	case <-collector.Done():
	case <-func() <-chan time.Time {
		if timer != nil {
			return timer.C
		}
		return make(chan time.Time)
	}():
	}

	// Output collected messages
	messages := collector.GetMessages()
	writer := os.Stdout
	if *output != "" {
		f, err := os.Create(*output)
		if err != nil {
			fmt.Fprintf(os.Stderr, `{"level":"error","message":"failed to create output file: %s"}`+"\n", err)
			os.Exit(1)
		}
		defer f.Close()
		writer = f
	}

	switch *format {
	case "csv":
		writeCSV(writer, messages)
	default:
		writeJSON(writer, messages)
	}
}

func writeJSON(w *os.File, messages []devices.MIDIMessage) {
	export := struct {
		ExportedAt string                `json:"exportedAt"`
		Count      int                   `json:"count"`
		Messages   []devices.MIDIMessage `json:"messages"`
	}{
		ExportedAt: time.Now().Format(time.RFC3339),
		Count:      len(messages),
		Messages:   messages,
	}

	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	enc.Encode(export)
}

func writeCSV(w *os.File, messages []devices.MIDIMessage) {
	writer := csv.NewWriter(w)
	defer writer.Flush()

	header := []string{"ID", "Type", "Channel", "Note", "Velocity", "Value", "DeviceID", "Timestamp", "Data"}
	writer.Write(header)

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
		writer.Write(record)
	}
}

// CollectingEmitter collects MIDI messages for batch output.
type CollectingEmitter struct {
	filter      *CLIFilter
	stderr      *CLIEventEmitter
	messages    []devices.MIDIMessage
	mu          sync.Mutex
	msgCount    int
	maxMessages int
	done        chan struct{}
	doneOnce    sync.Once
}

func (c *CollectingEmitter) Emit(eventName string, data ...any) {
	if eventName == "midi_message" && len(data) > 0 {
		if msg, ok := data[0].(*devices.MIDIMessage); ok {
			if !c.filter.Matches(*msg) {
				return
			}
			c.mu.Lock()
			c.messages = append(c.messages, *msg)
			c.msgCount++
			shouldClose := c.maxMessages > 0 && c.msgCount >= c.maxMessages
			c.mu.Unlock()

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
	c.maxMessages = max
	c.done = make(chan struct{})
}

func (c *CollectingEmitter) Done() <-chan struct{} {
	if c.done == nil {
		return make(chan struct{})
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
