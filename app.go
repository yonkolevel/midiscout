package main

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"midiscout/devices"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// App struct
type App struct {
	saveExportDialog        func(context.Context, wailsRuntime.SaveDialogOptions) (string, error)
	writeExportFile         func(string, []byte, os.FileMode) error
	ctx                     context.Context
	scout                   *devices.Scout
	emitter                 *WailsEventEmitter
	profileStore            *devices.ProfileStore
	recorder                *devices.ProfileRecorder
	recorderMu              sync.Mutex // Capture lifecycle and Scout/emitter publication.
	recordingRestoreCapture bool
	completedRecording      []devices.ProfileControl
	recordingError          string
	captureRevision         uint64
	recordingSession        uint64
	recordingDeviceID       string
	shuttingDown            bool
	captureAvailable        bool
	captureStarting         bool
	captureError            string
}

// NewApp creates a new App application struct
func NewApp() *App {
	return &App{}
}

// BuildInfo identifies the running binary for support information. It is derived
// once from ldflags and never fabricated.
type BuildInfo struct {
	Version string `json:"version"`
	Commit  string `json:"commit"`
}

// GetBuildInfo returns the stamped build identity. Unstamped builds report the
// truthful "dev"/"unknown" defaults so the UI can disclose unavailable identity.
func (a *App) GetBuildInfo() BuildInfo {
	return BuildInfo{Version: version, Commit: commit}
}

// startup is called when the app starts. The context is saved
// so we can call the runtime methods
func (a *App) startup(ctx context.Context) {
	// Prepare independent services before publishing any of them to bindings.
	configDir, err := os.UserConfigDir()
	if err != nil {
		configDir = os.TempDir()
	}
	profileDir := filepath.Join(configDir, "MIDIScout", "profiles")
	a.initializeServices(ctx, &WailsEventEmitter{ctx: ctx}, devices.NewProfileStore(profileDir))

	wailsRuntime.EventsOn(ctx, "start_listen", func(data ...interface{}) {
		wailsRuntime.LogDebug(ctx, "Starting to listen")
		a.SetCapture(true)
	})

	wailsRuntime.EventsOn(ctx, "stop_listen", func(data ...interface{}) {
		wailsRuntime.LogDebug(ctx, "Stopping to listen")
		a.SetCapture(false)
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

	a.RetryCaptureStartup()
}

func (a *App) initializeServices(ctx context.Context, emitter *WailsEventEmitter, profiles *devices.ProfileStore) {
	a.recorderMu.Lock()
	defer a.recorderMu.Unlock()
	a.ctx = ctx
	a.emitter = emitter
	a.scout = devices.NewScout(emitter)
	a.profileStore = profiles
}

func (a *App) readyScout() *devices.Scout {
	a.recorderMu.Lock()
	defer a.recorderMu.Unlock()
	if !a.captureAvailable || a.shuttingDown {
		return nil
	}
	return a.scout
}

func (a *App) shutdown(ctx context.Context) {
	a.recorderMu.Lock()
	a.shuttingDown = true
	a.captureAvailable = false
	a.recorder = nil
	if a.emitter != nil {
		a.emitter.SetOnMidiMessage(nil)
		a.emitter.SetOnInputSourceLost(nil)
	}
	scout := a.scout
	if scout != nil {
		scout.StopListen()
	}
	a.captureRevision++
	a.recorderMu.Unlock()
	if scout != nil {
		scout.Stop()
	}
}

// GetDevices hydrates frontends that subscribed after the initial topology event.
func (a *App) GetDevices() []*devices.MIDIDevice {
	a.recorderMu.Lock()
	scout := a.scout
	pending := a.captureStarting
	a.recorderMu.Unlock()
	if scout == nil || pending {
		return []*devices.MIDIDevice{}
	}
	return scout.GetConnectedDevices()
}

// ExportMessagesJSON preserves the all-retained binding for existing callers.
func (a *App) ExportMessagesJSON() (string, error) {
	return a.exportMessages("json", nil, false)
}

// ExportMessagesCSV preserves the all-retained binding for existing callers.
func (a *App) ExportMessagesCSV() (string, error) {
	return a.exportMessages("csv", nil, false)
}

// ExportMessagesScoped resolves explicit retained IDs before opening the native
// dialog. An empty or stale scope never falls back to all captured messages.
func (a *App) ExportMessagesScoped(format string, ids []int) (string, error) {
	return a.exportMessages(format, ids, true)
}

func (a *App) exportMessages(format string, ids []int, scoped bool) (string, error) {
	if format != "json" && format != "csv" {
		return "", fmt.Errorf("unsupported export format: %s", format)
	}
	a.recorderMu.Lock()
	scout := a.scout
	a.recorderMu.Unlock()
	if scout == nil {
		return "", fmt.Errorf("capture is initializing")
	}
	messages := scout.DataStore.GetAllMessages()
	if scoped {
		requested := make(map[int]bool, len(ids))
		for _, id := range ids {
			requested[id] = true
		}
		selected := make([]devices.MIDIMessage, 0, len(requested))
		for _, message := range messages {
			if requested[message.ID] {
				selected = append(selected, message)
				delete(requested, message.ID)
			}
		}
		if len(requested) > 0 {
			return "", fmt.Errorf("export scope changed: %d requested messages are no longer retained; choose a fresh export scope", len(requested))
		}
		messages = selected
	}
	if len(messages) == 0 {
		return "", fmt.Errorf("no messages to export")
	}
	// Encode before the dialog, so both metadata and payload are one immutable snapshot.
	var data []byte
	if format == "json" {
		export := struct {
			ExportedAt string                `json:"exportedAt"`
			Count      int                   `json:"count"`
			Messages   []devices.MIDIMessage `json:"messages"`
		}{time.Now().Format(time.RFC3339), len(messages), messages}
		var err error
		data, err = json.MarshalIndent(export, "", "  ")
		if err != nil {
			return "", err
		}
	} else {
		var buffer bytes.Buffer
		writer := csv.NewWriter(&buffer)
		if err := writer.Write([]string{"ID", "Type", "Channel", "Note", "Velocity", "Value", "DeviceID", "Timestamp", "Data"}); err != nil {
			return "", err
		}
		for _, msg := range messages {
			values := make([]string, len(msg.Data))
			for i, b := range msg.Data {
				values[i] = fmt.Sprintf("%02X", b)
			}
			if err := writer.Write([]string{strconv.Itoa(msg.ID), msg.Type, strconv.Itoa(msg.Channel), strconv.Itoa(msg.Note), strconv.Itoa(msg.Velocity), strconv.Itoa(msg.Value), msg.DeviceID, strconv.FormatInt(int64(msg.Timestamp), 10), strings.Join(values, " ")}); err != nil {
				return "", err
			}
		}
		writer.Flush()
		if err := writer.Error(); err != nil {
			return "", err
		}
		data = buffer.Bytes()
	}
	dialog := a.saveExportDialog
	if dialog == nil {
		dialog = wailsRuntime.SaveFileDialog
	}
	path, err := dialog(a.ctx, wailsRuntime.SaveDialogOptions{
		DefaultFilename: fmt.Sprintf("midi-messages-%s.%s", time.Now().Format("2006-01-02-150405"), format),
		Title:           "Export MIDI Messages as " + strings.ToUpper(format),
		Filters:         []wailsRuntime.FileFilter{{DisplayName: strings.ToUpper(format) + " Files", Pattern: "*." + format}},
	})
	if err != nil || path == "" {
		return "", err
	}
	write := a.writeExportFile
	if write == nil {
		write = os.WriteFile
	}
	if err := write(path, data, 0644); err != nil {
		return "", err
	}
	return path, nil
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
	scout := a.readyScout()
	if scout == nil {
		return false
	}
	return scout.IsVirtualDestinationEnabled()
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
	scout := a.readyScout()
	if scout == nil {
		return false
	}
	return scout.IsVirtualOutputEnabled()
}

// GetMIDIOutputRoute returns the identity required for explicitly owned GUI notes.
func (a *App) GetMIDIOutputRoute() string {
	scout := a.readyScout()
	if scout == nil {
		return ""
	}
	return scout.GetMIDIOutputRoute()
}

func (a *App) BeginHeldNote(route string, channel, key, velocity uint8) (string, error) {
	scout := a.readyScout()
	if scout == nil {
		return "", fmt.Errorf("MIDI output unavailable")
	}
	return scout.BeginHeldNote(route, channel, key, velocity)
}

func (a *App) EndHeldNote(token string) error {
	// Shutdown already flushes all owned notes before closing the output.
	scout := a.readyScout()
	if scout == nil {
		return nil
	}
	return scout.EndHeldNote(token)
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
	scout := a.readyScout()
	if scout == nil {
		return []string{}
	}
	return scout.GetOutputPorts()
}

// ReadOutputPorts is the error-reporting GUI counterpart of GetOutputPorts.
func (a *App) ReadOutputPorts() ([]string, error) {
	scout := a.readyScout()
	if scout == nil {
		return nil, fmt.Errorf("MIDI routing is unavailable; retry capture initialization")
	}
	return scout.ReadOutputPorts()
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
	scout := a.readyScout()
	if scout == nil {
		return []string{}
	}
	return scout.GetSpyingOutputs()
}

// ListProfiles returns all saved profiles
func (a *App) ListProfiles() ([]devices.Profile, error) {
	a.recorderMu.Lock()
	store := a.profileStore
	a.recorderMu.Unlock()
	if store == nil {
		return nil, fmt.Errorf("profiles are initializing")
	}
	return store.ListProfiles()
}

// ReadProfileLibrary does not depend on MIDI startup succeeding.
func (a *App) ReadProfileLibrary() (devices.ProfileLibrary, error) {
	a.recorderMu.Lock()
	store := a.profileStore
	a.recorderMu.Unlock()
	if store == nil {
		return devices.ProfileLibrary{}, fmt.Errorf("profiles are initializing")
	}
	return store.ReadProfileLibrary()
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

// CaptureState is the acknowledged GUI projection. Revision orders concurrent
// responses/events without holding the recording lock across the Wails boundary.
type CaptureState struct {
	RecordingDeviceID string                   `json:"recordingDeviceId"`
	Initialized       bool                     `json:"initialized"`
	RecordingSession  uint64                   `json:"recordingSession"`
	RecordingError    string                   `json:"recordingError"`
	RecordedControls  []devices.ProfileControl `json:"recordedControls,omitempty"`
	Available         bool                     `json:"available"`
	Error             string                   `json:"error"`
	Capturing         bool                     `json:"capturing"`
	Recording         bool                     `json:"recording"`
	Revision          uint64                   `json:"revision"`
}

func (a *App) captureStateLocked() CaptureState {
	return CaptureState{
		Initialized:       a.profileStore != nil && a.scout != nil,
		RecordingSession:  a.recordingSession,
		RecordingDeviceID: a.recordingDeviceID,
		RecordingError:    a.recordingError,
		RecordedControls:  append([]devices.ProfileControl(nil), a.completedRecording...),
		Available:         a.captureAvailable,
		Error:             a.captureError,
		Capturing:         a.captureAvailable && a.scout != nil && a.scout.IsListening(),
		Recording:         a.recorder != nil,
		Revision:          a.captureRevision,
	}
}

func (a *App) GetCaptureState() CaptureState {
	a.recorderMu.Lock()
	defer a.recorderMu.Unlock()
	return a.captureStateLocked()
}

func (a *App) GetRecordingSources() ([]string, error) {
	a.recorderMu.Lock()
	defer a.recorderMu.Unlock()
	if !a.captureAvailable || a.shuttingDown || a.scout == nil {
		return nil, fmt.Errorf("capture is unavailable")
	}
	return a.scout.GetInputSources(), nil
}

// RetryCaptureStartup also performs initial startup. A published Scout is not
// available until enumeration/listener setup has succeeded. Binding calls can
// observe loading/failure safely while that work runs outside the App lock.
func (a *App) RetryCaptureStartup() (CaptureState, error) {
	a.recorderMu.Lock()
	if a.shuttingDown || a.scout == nil || a.captureStarting {
		state := a.captureStateLocked()
		a.recorderMu.Unlock()
		return state, fmt.Errorf("capture startup is unavailable or already pending")
	}
	if a.captureAvailable {
		state := a.captureStateLocked()
		a.recorderMu.Unlock()
		return state, nil
	}
	a.captureStarting = true
	a.captureError = ""
	a.captureRevision++
	scout, emitter := a.scout, a.emitter
	scout.StopListen()
	loading := a.captureStateLocked()
	a.recorderMu.Unlock()
	if emitter != nil {
		emitter.Emit("capture_state", loading)
	}
	err := scout.Start()
	a.recorderMu.Lock()
	a.captureStarting = false
	stopped := a.shuttingDown
	if stopped {
		err = fmt.Errorf("capture shut down during startup")
	} else if err != nil {
		a.captureError = err.Error()
	} else {
		a.captureAvailable = true
		scout.StartListen()
	}
	a.captureRevision++
	state := a.captureStateLocked()
	a.recorderMu.Unlock()
	if stopped {
		scout.Stop()
	} else if emitter != nil {
		emitter.Emit("capture_state", state)
	}
	return state, err
}

// SetCapture owns all GUI/native capture changes. A recording can only be
// interrupted by ending its session, never by silently rejecting its input.
func (a *App) SetCapture(capturing bool) (CaptureState, error) {
	a.recorderMu.Lock()
	var err error
	switch {
	case a.shuttingDown || !a.captureAvailable || a.scout == nil:
		err = fmt.Errorf("capture is unavailable")
	case !capturing && a.recorder != nil:
		err = fmt.Errorf("finish or cancel profile recording before pausing capture")
	default:
		if capturing {
			a.scout.StartListen()
		} else {
			a.scout.StopListen()
		}
		a.captureRevision++
	}
	state := a.captureStateLocked()
	emitter := a.emitter
	a.recorderMu.Unlock()
	if emitter != nil {
		emitter.Emit("capture_state", state)
	}
	return state, err
}

// StartRecordingProfile is the explicit Record / Resume & Record action.
func (a *App) StartRecordingProfile(deviceID string) error {
	_, err := a.BeginRecordingProfile(deviceID)
	return err
}

// BeginRecordingProfile acknowledges the exact session acquired by this caller.
func (a *App) BeginRecordingProfile(deviceID string) (CaptureState, error) {
	a.recorderMu.Lock()
	if a.shuttingDown || !a.captureAvailable || a.scout == nil || a.emitter == nil {
		a.recorderMu.Unlock()
		return CaptureState{}, fmt.Errorf("recording is unavailable")
	}
	if a.recorder != nil {
		a.recorderMu.Unlock()
		return CaptureState{}, fmt.Errorf("already recording")
	}
	if strings.TrimSpace(deviceID) == "" {
		a.recorderMu.Unlock()
		return CaptureState{}, fmt.Errorf("select a device to record")
	}
	source := a.scout.GetInputSource(deviceID)
	if source.Session == 0 {
		a.recorderMu.Unlock()
		return CaptureState{}, fmt.Errorf("no active input listener for %s", deviceID)
	}
	a.recordingRestoreCapture = a.scout.IsListening()
	rec := devices.NewProfileRecorder(deviceID)
	a.recorder = rec
	a.recordingSession = a.captureRevision + 1
	a.recordingDeviceID = deviceID
	a.completedRecording = nil
	a.recordingError = ""
	a.emitter.SetOnInputSourceLost(func(lost devices.InputSource) {
		a.recorderMu.Lock()
		if a.recorder != rec || lost != source {
			a.recorderMu.Unlock()
			return
		}
		a.finishRecordingLocked()
		a.recordingError = "Recording ended: input source disconnected. Review the collected controls or cancel and reconnect."
		state := a.captureStateLocked()
		a.recorderMu.Unlock()
		a.emitter.Emit("recording_stopped", true)
		a.emitter.Emit("capture_state", state)
	})
	a.emitter.SetOnMidiMessage(func(msg *devices.MIDIMessage) {
		a.recorderMu.Lock()
		// A callback admitted before Stop must never feed a later recording.
		if a.recorder != rec || msg.DeviceID != deviceID {
			a.recorderMu.Unlock()
			return
		}
		added := rec.ProcessMessage(*msg)
		var controls []devices.ProfileControl
		if added {
			controls = rec.GetControls()
		}
		session := a.recordingSession
		a.recorderMu.Unlock()
		if added {
			a.emitter.Emit("recording_control_added", controls, session)
		}
	})
	// Close the query/subscription race: loss before subscription was installed
	// is detected here; loss afterwards is tied to this recorder and source token.
	if a.scout.GetInputSource(deviceID) != source {
		a.finishRecordingLocked()
		state := a.captureStateLocked()
		a.recorderMu.Unlock()
		a.emitter.Emit("capture_state", state)
		return CaptureState{}, fmt.Errorf("input source disconnected before recording started")
	}
	a.scout.StartListen()
	a.captureRevision++
	state := a.captureStateLocked()
	a.recorderMu.Unlock()
	a.emitter.Emit("recording_started", deviceID)
	a.emitter.Emit("capture_state", state)
	return state, nil
}

// StopRecordingProfile ends ownership exactly once, independently of saving.
// Done, Cancel and recoverable frontend closure use this same boundary.
func (a *App) StopRecordingProfile() []devices.ProfileControl {
	return a.stopRecordingSession(0)
}

// StopRecordingSession prevents delayed modal cleanup from ending a newer session.
func (a *App) StopRecordingSession(session uint64) []devices.ProfileControl {
	if session == 0 {
		return []devices.ProfileControl{}
	}
	return a.stopRecordingSession(session)
}

func (a *App) stopRecordingSession(session uint64) []devices.ProfileControl {
	a.recorderMu.Lock()
	if session != 0 && session != a.recordingSession {
		a.recorderMu.Unlock()
		return []devices.ProfileControl{}
	}
	if a.recorder == nil {
		controls := append([]devices.ProfileControl{}, a.completedRecording...)
		a.recorderMu.Unlock()
		return controls
	}
	a.finishRecordingLocked()
	controls := append([]devices.ProfileControl{}, a.completedRecording...)
	state := a.captureStateLocked()
	a.recorderMu.Unlock()
	a.emitter.Emit("recording_stopped", true)
	a.emitter.Emit("capture_state", state)
	return controls
}

// Caller holds recorderMu; both explicit termination and matching source loss
// use this transition. Shutdown deliberately does not call it.
func (a *App) finishRecordingLocked() {
	a.completedRecording = a.recorder.GetControls()
	a.recorder = nil
	a.emitter.SetOnMidiMessage(nil)
	a.emitter.SetOnInputSourceLost(nil)
	if !a.shuttingDown && a.recordingRestoreCapture {
		a.scout.StartListen()
	} else {
		a.scout.StopListen()
	}
	a.captureRevision++
}

// GetRecordingControls returns the current controls discovered during recording
func (a *App) GetRecordingControls() []devices.ProfileControl {
	a.recorderMu.Lock()
	defer a.recorderMu.Unlock()
	if a.recorder == nil {
		return append([]devices.ProfileControl{}, a.completedRecording...)
	}
	return a.recorder.GetControls()
}

// IsRecording returns whether a profile recording session is active
func (a *App) IsRecording() bool {
	a.recorderMu.Lock()
	defer a.recorderMu.Unlock()
	return a.recorder != nil
}
