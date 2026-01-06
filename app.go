package main

import (
	"midiscout/devices"
	"context"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// App struct
type App struct {
	ctx   context.Context
	scout *devices.Scout
}

// NewApp creates a new App application struct
func NewApp() *App {
	return &App{
		scout: devices.NewScout(),
	}
}

// startup is called when the app starts. The context is saved
// so we can call the runtime methods
func (a *App) startup(ctx context.Context) {
	a.ctx = ctx

	if a.scout == nil {
		panic("Scout is nil")
	}

	runtime.EventsOn(ctx, "start_listen", func(data ...interface{}) {
		runtime.LogDebug(ctx, "Starting to listen")
		a.scout.StartListen()
	})

	runtime.EventsOn(ctx, "stop_listen", func(data ...interface{}) {
		runtime.LogDebug(ctx, "Stopping to listen")
		a.scout.StopListen()
	})

	runtime.EventsOn(ctx, "clear_messages", func(data ...interface{}) {
		runtime.LogDebug(ctx, "Clearing messages")
		a.scout.DataStore.ClearAllMessages()
	})

	runtime.EventsOn(ctx, "delete_messages", func(data ...interface{}) {
		runtime.LogDebug(ctx, "Deleting messages")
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

	err := a.scout.Start(ctx)

	if err != nil {
		panic(err)
	}
}

func (a *App) shutdown(ctx context.Context) {
	a.scout.Stop()
}

// Greet returns a greeting for the given name
func (a *App) GetDevices() []*devices.MIDIDevice {
	var connectedDevices []*devices.MIDIDevice

	for _, device := range a.scout.ConnectedDevices {
		connectedDevices = append(connectedDevices, &devices.MIDIDevice{Name: device})
	}
	return connectedDevices
}
