package main

import (
	"context"

	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// WailsEventEmitter implements devices.EventEmitter using the Wails runtime.
type WailsEventEmitter struct {
	ctx context.Context
}

func (e *WailsEventEmitter) Emit(eventName string, data ...any) {
	wailsRuntime.EventsEmit(e.ctx, eventName, data...)
}

func (e *WailsEventEmitter) LogError(message string) {
	wailsRuntime.LogError(e.ctx, message)
}

func (e *WailsEventEmitter) LogInfo(message string) {
	wailsRuntime.LogInfo(e.ctx, message)
}
