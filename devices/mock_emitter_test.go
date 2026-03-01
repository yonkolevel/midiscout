package devices

import "sync"

// MockEvent records a single Emit call.
type MockEvent struct {
	Name string
	Data []any
}

// MockEventEmitter is a test double that records all calls.
type MockEventEmitter struct {
	mu     sync.Mutex
	Events []MockEvent
	Errors []string
	Infos  []string
}

func (m *MockEventEmitter) Emit(eventName string, data ...any) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.Events = append(m.Events, MockEvent{Name: eventName, Data: data})
}

func (m *MockEventEmitter) LogError(message string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.Errors = append(m.Errors, message)
}

func (m *MockEventEmitter) LogInfo(message string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.Infos = append(m.Infos, message)
}

// Reset clears all recorded data.
func (m *MockEventEmitter) Reset() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.Events = nil
	m.Errors = nil
	m.Infos = nil
}

// EventsByName returns all events with the given name.
func (m *MockEventEmitter) EventsByName(name string) []MockEvent {
	m.mu.Lock()
	defer m.mu.Unlock()
	var result []MockEvent
	for _, e := range m.Events {
		if e.Name == name {
			result = append(result, e)
		}
	}
	return result
}
