package devices

// EventEmitter abstracts event emission so the MIDI logic can be used
// by both the Wails GUI (which emits to the frontend) and the CLI
// (which writes JSON to stdout/stderr).
type EventEmitter interface {
	Emit(eventName string, data ...any)
	LogError(message string)
	LogInfo(message string)
}
