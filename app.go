package main

import (
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"midiscout/devices"
	"os"
	"path/filepath"
	"strconv"
	"sync"
	"time"

	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// App struct
type App struct {
	ctx          context.Context
	scout        *devices.Scout
	scoutMu      sync.RWMutex // Publishes Scout to initial topology hydration.
	emitter      *WailsEventEmitter
	profileStore *devices.ProfileStore
	recorder     *devices.ProfileRecorder
	recorderMu   sync.Mutex
}

// NewApp creates a new App application struct
func NewApp() *App {
	return &App{}
}

// startup is called when the app starts. The context is saved
// so we can call the runtime methods
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx

	emitter := &WailsEventEmitter{ctx: ctx}
	a.emitter = emitter
	a.scoutMu.Lock()
	a.scout = devices.NewScout(emitter)
	a.scoutMu.Unlock()

	// Initialize profile store
	configDir, err := os.UserConfigDir()
	if err != nil {
		configDir = os.TempDir()
	}
	profileDir := filepath.Join(configDir, "MIDIScout", "profiles")
	a.profileStore = devices.NewProfileStore(profileDir)

	wailsRuntime.EventsOn(ctx, "start_listen", func(data ...interface{}) {
		wailsRuntime.LogDebug(ctx, "Starting to listen")
		a.scout.StartListen()
	})

	wailsRuntime.EventsOn(ctx, "stop_listen", func(data ...interface{}) {
		wailsRuntime.LogDebug(ctx, "Stopping to listen")
		a.scout.StopListen()
	})

	wailsRuntime.EventsOn(ctx, "clear_messages", func(data ...interface{}) {
		wailsRuntime.LogDebug(ctx, "Clearing messages")
		a.scout.DataStore.ClearAllMessages()
		if a.scout.EventStore != nil {
			a.scout.EventStore.ClearEvents()
		}
	})

	wailsRuntime.EventsOn(ctx, "delete_messages", func(data ...interface{}) {
		wailsRuntime.LogDebug(ctx, "Deleting messages")
		if len(data) > 0 {
			// Convert interface{} slice to []int
			if rawIds, ok := data[0].([]interface{}); ok {
				ids := make([]int, 0, len(rawIds))
				for _, rawId := range rawIds {
					if id, ok := rawId.(float64); ok {
						ids = append(ids, int(id))
					}
				}
				a.scout.DataStore.DeleteMessages(ids)
			}
		}
	})

	if err := a.scout.Start(); err != nil {
		panic(err)
	}
}

func (a *App) shutdown(ctx context.Context) {
	a.scout.Stop()
}

// GetDevices hydrates frontends that subscribed after the initial topology event.
func (a *App) GetDevices() []*devices.MIDIDevice {
	a.scoutMu.RLock()
	scout := a.scout
	a.scoutMu.RUnlock()
	if scout == nil {
		return []*devices.MIDIDevice{}
	}
	return scout.GetConnectedDevices()
}

// ExportMessagesJSON exports all messages to a JSON file
func (a *App) ExportMessagesJSON() (string, error) {
	messages := a.scout.DataStore.GetAllMessages()

	if len(messages) == 0 {
		return "", fmt.Errorf("no messages to export")
	}

	// Generate default filename with timestamp
	defaultFilename := fmt.Sprintf("midi-messages-%s.json", time.Now().Format("2006-01-02-150405"))

	filepath, err := wailsRuntime.SaveFileDialog(a.ctx, wailsRuntime.SaveDialogOptions{
		DefaultFilename: defaultFilename,
		Title:           "Export MIDI Messages as JSON",
		Filters: []wailsRuntime.FileFilter{
			{DisplayName: "JSON Files", Pattern: "*.json"},
		},
	})

	if err != nil {
		return "", err
	}

	if filepath == "" {
		return "", nil // User cancelled
	}

	// Create export structure with metadata
	export := struct {
		ExportedAt string                `json:"exportedAt"`
		Count      int                   `json:"count"`
		Messages   []devices.MIDIMessage `json:"messages"`
	}{
		ExportedAt: time.Now().Format(time.RFC3339),
		Count:      len(messages),
		Messages:   messages,
	}

	jsonData, err := json.MarshalIndent(export, "", "  ")
	if err != nil {
		return "", err
	}

	err = os.WriteFile(filepath, jsonData, 0644)
	if err != nil {
		return "", err
	}

	return filepath, nil
}

// ExportMessagesCSV exports all messages to a CSV file
func (a *App) ExportMessagesCSV() (string, error) {
	messages := a.scout.DataStore.GetAllMessages()

	if len(messages) == 0 {
		return "", fmt.Errorf("no messages to export")
	}

	// Generate default filename with timestamp
	defaultFilename := fmt.Sprintf("midi-messages-%s.csv", time.Now().Format("2006-01-02-150405"))

	filepath, err := wailsRuntime.SaveFileDialog(a.ctx, wailsRuntime.SaveDialogOptions{
		DefaultFilename: defaultFilename,
		Title:           "Export MIDI Messages as CSV",
		Filters: []wailsRuntime.FileFilter{
			{DisplayName: "CSV Files", Pattern: "*.csv"},
		},
	})

	if err != nil {
		return "", err
	}

	if filepath == "" {
		return "", nil // User cancelled
	}

	file, err := os.Create(filepath)
	if err != nil {
		return "", err
	}
	defer file.Close()

	writer := csv.NewWriter(file)
	defer writer.Flush()

	// Write header
	header := []string{"ID", "Type", "Channel", "Note", "Velocity", "Value", "DeviceID", "Timestamp", "Data"}
	if err := writer.Write(header); err != nil {
		return "", err
	}

	// Write messages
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
			return "", err
		}
	}

	return filepath, nil
}

// EnableVirtualDestination creates a virtual MIDI port that other apps can send to
func (a *App) EnableVirtualDestination() error {
	return a.scout.EnableVirtualDestination()
}

// DisableVirtualDestination closes the virtual MIDI port
func (a *App) DisableVirtualDestination() {
	a.scout.DisableVirtualDestination()
}

// IsVirtualDestinationEnabled returns whether the virtual destination is enabled
func (a *App) IsVirtualDestinationEnabled() bool {
	return a.scout.IsVirtualDestinationEnabled()
}

// EnableVirtualOutput creates a virtual MIDI output port that other apps see as an input source
func (a *App) EnableVirtualOutput() error {
	return a.scout.EnableVirtualOutput()
}

// DisableVirtualOutput closes the virtual MIDI output port
func (a *App) DisableVirtualOutput() {
	a.scout.DisableVirtualOutput()
}

// IsVirtualOutputEnabled returns whether the virtual output is enabled
func (a *App) IsVirtualOutputEnabled() bool {
	return a.scout.IsVirtualOutputEnabled()
}

// SendNoteOn sends a NoteOn message through the virtual output (channel is 1-based)
func (a *App) SendNoteOn(channel, key, velocity uint8) error {
	return a.scout.SendNoteOn(channel, key, velocity)
}

// SendNoteOff sends a NoteOff message through the virtual output (channel is 1-based)
func (a *App) SendNoteOff(channel, key uint8) error {
	return a.scout.SendNoteOff(channel, key)
}

// SendControlChange sends a CC message through the virtual output (channel is 1-based)
func (a *App) SendControlChange(channel, controller, value uint8) error {
	return a.scout.SendControlChange(channel, controller, value)
}

// SendProgramChange sends a ProgramChange message through the virtual output (channel is 1-based)
func (a *App) SendProgramChange(channel, program uint8) error {
	return a.scout.SendProgramChange(channel, program)
}

// SendPitchBend sends a PitchBend message through the virtual output (channel is 1-based)
func (a *App) SendPitchBend(channel uint8, value int16) error {
	return a.scout.SendPitchBend(channel, value)
}

// SendAfterTouch sends a ChannelPressure message through the virtual output (channel is 1-based)
func (a *App) SendAfterTouch(channel, pressure uint8) error {
	return a.scout.SendAfterTouch(channel, pressure)
}

// SendPolyAfterTouch sends a PolyAfterTouch message through the virtual output (channel is 1-based)
func (a *App) SendPolyAfterTouch(channel, key, pressure uint8) error {
	return a.scout.SendPolyAfterTouch(channel, key, pressure)
}

// SendSysEx sends a SysEx message through the virtual output (data excludes F0/F7 framing)
func (a *App) SendSysEx(data []byte) error {
	return a.scout.SendSysEx(data)
}

// GetOutputPorts returns a list of available MIDI output port names
func (a *App) GetOutputPorts() []string {
	return a.scout.GetOutputPorts()
}

// SpyOnOutput starts monitoring MIDI sent to an output port
func (a *App) SpyOnOutput(outputName string) error {
	return a.scout.SpyOnOutput(outputName)
}

// UnspyOutput stops monitoring an output port
func (a *App) UnspyOutput(outputName string) {
	a.scout.UnspyOutput(outputName)
}

// GetSpyingOutputs returns the list of outputs currently being monitored
func (a *App) GetSpyingOutputs() []string {
	return a.scout.GetSpyingOutputs()
}

// ListProfiles returns all saved profiles
func (a *App) ListProfiles() ([]devices.Profile, error) {
	return a.profileStore.ListProfiles()
}

// GetProfile returns a single profile by ID
func (a *App) GetProfile(id string) (*devices.Profile, error) {
	return a.profileStore.GetProfile(id)
}

// SaveProfile saves a profile (creates or updates)
func (a *App) SaveProfile(profile *devices.Profile) error {
	return a.profileStore.SaveProfile(profile)
}

// DeleteProfile removes a profile by ID
func (a *App) DeleteProfile(id string) error {
	return a.profileStore.DeleteProfile(id)
}

// StartRecordingProfile begins recording MIDI controls from the specified device
func (a *App) StartRecordingProfile(deviceID string) error {
	a.recorderMu.Lock()
	defer a.recorderMu.Unlock()

	if a.recorder != nil {
		return fmt.Errorf("already recording")
	}

	a.recorder = devices.NewProfileRecorder(deviceID)

	a.emitter.SetOnMidiMessage(func(msg *devices.MIDIMessage) {
		if msg.DeviceID != deviceID {
			return
		}
		a.recorderMu.Lock()
		rec := a.recorder
		a.recorderMu.Unlock()
		if rec == nil {
			return
		}
		if rec.ProcessMessage(*msg) {
			wailsRuntime.EventsEmit(a.ctx, "recording_control_added", rec.GetControls())
		}
	})

	wailsRuntime.EventsEmit(a.ctx, "recording_started", deviceID)
	return nil
}

// StopRecordingProfile stops recording and returns the discovered controls
func (a *App) StopRecordingProfile() []devices.ProfileControl {
	a.recorderMu.Lock()
	defer a.recorderMu.Unlock()

	if a.recorder == nil {
		return []devices.ProfileControl{}
	}

	controls := a.recorder.GetControls()
	a.recorder = nil
	a.emitter.SetOnMidiMessage(nil)

	wailsRuntime.EventsEmit(a.ctx, "recording_stopped", true)
	return controls
}

// GetRecordingControls returns the current controls discovered during recording
func (a *App) GetRecordingControls() []devices.ProfileControl {
	a.recorderMu.Lock()
	rec := a.recorder
	a.recorderMu.Unlock()

	if rec == nil {
		return []devices.ProfileControl{}
	}
	return rec.GetControls()
}

// IsRecording returns whether a profile recording session is active
func (a *App) IsRecording() bool {
	a.recorderMu.Lock()
	defer a.recorderMu.Unlock()
	return a.recorder != nil
}
