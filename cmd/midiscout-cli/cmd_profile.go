package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"midiscout/devices"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"
)

func profileDir() string {
	configDir, err := os.UserConfigDir()
	if err != nil {
		configDir = os.TempDir()
	}
	return filepath.Join(configDir, "MIDIScout", "profiles")
}

func runProfile(args []string) {
	if len(args) < 1 {
		printProfileUsage()
		os.Exit(1)
	}

	switch args[0] {
	case "list":
		runProfileList(args[1:])
	case "record":
		runProfileRecord(args[1:])
	case "help", "--help", "-h":
		printProfileUsage()
	default:
		fmt.Fprintf(os.Stderr, "Unknown profile subcommand: %s\n\n", args[0])
		printProfileUsage()
		os.Exit(1)
	}
}

func printProfileUsage() {
	fmt.Fprintf(os.Stderr, `Usage:
  midiscout-cli profile <subcommand> [flags]

Subcommands:
  list       List saved profiles (JSON)
  record     Record a device profile from MIDI input

Use "midiscout-cli profile <subcommand> --help" for more information.
`)
}

func runProfileList(args []string) {
	fs := flag.NewFlagSet("profile list", flag.ExitOnError)
	fs.Parse(args)

	store := devices.NewProfileStore(profileDir())
	profiles, err := store.ListProfiles()
	if err != nil {
		fmt.Fprintf(os.Stderr, `{"level":"error","message":"failed to list profiles: %s"}`+"\n", err)
		os.Exit(1)
	}

	out, err := json.MarshalIndent(profiles, "", "  ")
	if err != nil {
		fmt.Fprintf(os.Stderr, `{"level":"error","message":"failed to marshal profiles: %s"}`+"\n", err)
		os.Exit(1)
	}
	fmt.Println(string(out))
}

func runProfileRecord(args []string) {
	fs := flag.NewFlagSet("profile record", flag.ExitOnError)
	deviceFilter := fs.String("device", "", "Device name to record from (substring match)")
	duration := fs.Duration("duration", 30*time.Second, "Recording duration (e.g., 30s, 1m)")
	output := fs.String("output", "", "Output file path for the profile JSON")
	name := fs.String("name", "", "Profile name (default: device name)")
	fs.Parse(args)

	if *deviceFilter == "" {
		fmt.Fprintf(os.Stderr, `{"level":"error","message":"--device is required"}`+"\n")
		os.Exit(1)
	}

	emitter := NewCLIEventEmitter(os.Stdout, os.Stderr)
	recorder := devices.NewProfileRecorder(*deviceFilter)

	// Create a recording emitter that captures controls
	recEmitter := &recordingEmitter{
		inner:    emitter,
		recorder: recorder,
		device:   *deviceFilter,
	}

	scout := devices.NewScout(recEmitter)
	err := scout.Start()
	if err != nil {
		emitter.LogError(fmt.Sprintf("failed to start: %v", err))
		os.Exit(1)
	}
	defer scout.Stop()

	emitter.LogInfo(fmt.Sprintf("Recording from device %q for %v...", *deviceFilter, *duration))

	// Handle shutdown signals
	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, syscall.SIGINT, syscall.SIGTERM)

	timer := time.NewTimer(*duration)

	select {
	case <-sigChan:
		emitter.LogInfo("Recording stopped by signal")
	case <-timer.C:
		emitter.LogInfo("Recording duration reached")
	}

	profileName := *name
	if profileName == "" {
		profileName = *deviceFilter
	}

	profile := recorder.BuildProfile(profileName)

	// Save to file or store
	if *output != "" {
		data, err := json.MarshalIndent(profile, "", "  ")
		if err != nil {
			emitter.LogError(fmt.Sprintf("failed to marshal profile: %v", err))
			os.Exit(1)
		}
		if err := os.WriteFile(*output, data, 0644); err != nil {
			emitter.LogError(fmt.Sprintf("failed to write file: %v", err))
			os.Exit(1)
		}
		emitter.LogInfo(fmt.Sprintf("Profile saved to %s (%d controls)", *output, len(profile.Controls)))
	} else {
		// Save to default profile store
		store := devices.NewProfileStore(profileDir())
		if err := store.SaveProfile(profile); err != nil {
			emitter.LogError(fmt.Sprintf("failed to save profile: %v", err))
			os.Exit(1)
		}
		emitter.LogInfo(fmt.Sprintf("Profile %q saved (%d controls)", profile.Name, len(profile.Controls)))
	}

	// Output profile JSON to stdout
	out, _ := json.MarshalIndent(profile, "", "  ")
	fmt.Println(string(out))
}

// recordingEmitter wraps a CLIEventEmitter and feeds messages to a ProfileRecorder.
type recordingEmitter struct {
	inner    *CLIEventEmitter
	recorder *devices.ProfileRecorder
	device   string
}

func (e *recordingEmitter) Emit(eventName string, data ...any) {
	if eventName == "midi_message" && len(data) > 0 {
		if msg, ok := data[0].(*devices.MIDIMessage); ok {
			// Filter by device using the same substring behavior as other CLI commands.
			if e.device != "" && !strings.Contains(msg.DeviceID, e.device) {
				return
			}
			if e.recorder.ProcessMessage(*msg) {
				controls := e.recorder.GetControls()
				e.inner.LogInfo(fmt.Sprintf("New control: %s (%d total)", controls[len(controls)-1].Name, len(controls)))
			}
		}
	}
	// Don't emit to stdout for non-recording events
}

func (e *recordingEmitter) LogError(message string) {
	e.inner.LogError(message)
}

func (e *recordingEmitter) LogInfo(message string) {
	e.inner.LogInfo(message)
}
