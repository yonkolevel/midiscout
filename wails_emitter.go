package main

import (
	"context"
	"midiscout/devices"
	"sync"

	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

// WailsEventEmitter implements devices.EventEmitter using the Wails runtime.
type WailsEventEmitter struct {
	ctx               context.Context
	callbackMu        sync.RWMutex
	onMidiMessage     func(msg *devices.MIDIMessage)
	onInputSourceLost func(devices.InputSource)
	emitEvent         func(context.Context, string, ...any) // nil uses the native Wails runtime
}

func (e *WailsEventEmitter) SetOnMidiMessage(callback func(msg *devices.MIDIMessage)) {
	e.callbackMu.Lock()
	defer e.callbackMu.Unlock()
	e.onMidiMessage = callback
}

func (e *WailsEventEmitter) SetOnInputSourceLost(callback func(devices.InputSource)) {
	e.callbackMu.Lock()
	defer e.callbackMu.Unlock()
	e.onInputSourceLost = callback
}

func (e *WailsEventEmitter) InputSourceLost(source devices.InputSource) {
	e.callbackMu.RLock()
	callback := e.onInputSourceLost
	e.callbackMu.RUnlock()
	if callback != nil {
		callback(source)
	}
}

// MIDIAdmission snapshots the recording session before Scout emits grouped or
// raw GUI events. Emit itself must never reattribute an already-admitted packet.
func (e *WailsEventEmitter) MIDIAdmission() func(*devices.MIDIMessage) {
	e.callbackMu.RLock()
	defer e.callbackMu.RUnlock()
	return e.onMidiMessage
}

func (e *WailsEventEmitter) Emit(eventName string, data ...any) {
	emit := e.emitEvent
	if emit == nil {
		emit = wailsRuntime.EventsEmit
	}
	guiData := data
	if eventName == "midi_message" && len(data) > 0 {
		if msg, ok := data[0].(*devices.MIDIMessage); ok && msg != nil {
			guiData = append([]any(nil), data...)
			guiData[0] = struct {
				*devices.MIDIMessage
				ExactHex string `json:"ExactHex,omitempty"`
			}{msg, msg.ExactHex()}
		}
	}
	if eventName == "midi_event_end" && len(data) > 0 {
		if end, ok := data[0].(devices.EventEndPayload); ok {
			guiData = append([]any(nil), data...)
			guiData[0] = struct {
				devices.EventEndPayload
				PeakValue           int                       `json:"peakValue"`
				MinValue            int                       `json:"minValue"`
				DataPoints          []devices.DataPoint       `json:"dataPoints"`
				MessageIDs          []int                     `json:"messageIds"`
				TerminalObservation *devices.EventObservation `json:"terminalObservation,omitempty"`
				MessageCount        int                       `json:"messageCount"`
				SamplesComplete     bool                      `json:"samplesComplete"`
				MembersComplete     bool                      `json:"membersComplete"`
			}{end, end.PeakValue, end.MinValue, end.DataPoints, end.MessageIDs, end.TerminalObservation, end.MessageCount, end.SamplesComplete, end.MembersComplete}
		}
	}
	emit(e.ctx, eventName, guiData...)

}

func (e *WailsEventEmitter) LogError(message string) {
	wailsRuntime.LogError(e.ctx, message)
}

func (e *WailsEventEmitter) LogInfo(message string) {
	wailsRuntime.LogInfo(e.ctx, message)
}
