package main

import (
	"context"
	"midiscout/devices"
	"sync"

	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// WailsEventEmitter implements devices.EventEmitter using the Wails runtime.
type WailsEventEmitter struct {
	ctx           context.Context
	callbackMu    sync.RWMutex
	onMidiMessage func(msg *devices.MIDIMessage)
}

func (e *WailsEventEmitter) SetOnMidiMessage(callback func(msg *devices.MIDIMessage)) {
	e.callbackMu.Lock()
	defer e.callbackMu.Unlock()
	e.onMidiMessage = callback
}

func (e *WailsEventEmitter) Emit(eventName string, data ...any) {
	wailsRuntime.EventsEmit(e.ctx, eventName, data...)

	if eventName != "midi_message" || len(data) == 0 {
		return
	}

	msg, ok := data[0].(*devices.MIDIMessage)
	if !ok {
		return
	}

	e.callbackMu.RLock()
	callback := e.onMidiMessage
	e.callbackMu.RUnlock()
	if callback != nil {
		callback(msg)
	}
}

func (e *WailsEventEmitter) LogError(message string) {
	wailsRuntime.LogError(e.ctx, message)
}

func (e *WailsEventEmitter) LogInfo(message string) {
	wailsRuntime.LogInfo(e.ctx, message)
}
