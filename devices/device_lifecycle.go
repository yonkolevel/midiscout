package devices

import (
	"fmt"
	"reflect"
	"sort"
	"strings"
	"sync"
	"time"

	"gitlab.com/gomidi/midi/v2/drivers"
	driver "gitlab.com/gomidi/midi/v2/drivers/rtmididrv"
)

// MIDIDriver is the enumeration/port-creation boundary. Scout closes the handles
// it owns, never Driver.Close (which also closes other sessions' handles).
type MIDIDriver interface {
	Ins() ([]drivers.In, error)
	Outs() ([]drivers.Out, error)
	OpenVirtualIn(string) (drivers.In, error)
	OpenVirtualOut(string) (drivers.Out, error)
}

type endpointID struct {
	name   string
	number int
	output bool
}
type ownedInput struct {
	port drivers.In
	stop func()
}
type scoutLifecycle struct {
	session          sync.Mutex
	resources        sync.Mutex
	running          bool
	stopped          bool
	startFailed      bool
	ticker           *time.Ticker
	cancel           chan struct{}
	done             chan struct{}
	inputs           map[endpointID]ownedInput
	topology         map[endpointID]bool
	virtualStop      func()
	nextNoticeID     uint64
	nextInputSession uint64
	inputSources     map[string]uint64
	inputIdentities  map[string]map[endpointID]bool
	resourceNotices  map[string]uint64
}

type deviceNotice struct {
	event      string
	data       any
	err        error
	info       string
	resource   string
	revision   uint64
	session    <-chan struct{}
	sourceLost *InputSource
}

func (s *Scout) notifyDevices(notices []deviceNotice) {
	for _, n := range notices {
		if n.sourceLost != nil {
			// Optional desktop recording boundary; do not add events to CLI JSONL.
			if observer, ok := s.emitter.(interface{ InputSourceLost(InputSource) }); ok {
				observer.InputSourceLost(*n.sourceLost)
			}
			continue
		}
		if n.info != "" {
			s.emitter.LogInfo(n.info)
		}
		if n.err != nil {
			s.emitter.LogError(n.err.Error())
		} else if n.event != "" {
			if n.resource != "" && !s.admitResourceNotice(n) {
				continue
			}
			s.emitter.Emit(n.event, n.data)
		}
	}
}

// Called with resources locked when the represented state actually changes.
func (s *Scout) resourceStateNotice(resource, event string, data any) deviceNotice {
	s.lifecycle.nextNoticeID++
	if s.lifecycle.resourceNotices == nil {
		s.lifecycle.resourceNotices = make(map[string]uint64)
	}
	s.lifecycle.resourceNotices[resource] = s.lifecycle.nextNoticeID
	return deviceNotice{resource: resource, revision: s.lifecycle.nextNoticeID, session: s.lifecycle.cancel, event: event, data: data}
}

// Admission linearizes at this version/session check, immediately before Emit.
// Logging is NOT admission: if it blocks, an opposite operation can supersede
// the pending notice. Once admitted, delivery is non-draining and may finish
// after a later operation, without holding any internal lock across the emitter.
func (s *Scout) admitResourceNotice(notice deviceNotice) bool {
	s.lifecycle.resources.Lock()
	defer s.lifecycle.resources.Unlock()
	if notice.session != s.lifecycle.cancel || s.lifecycle.resourceNotices[notice.resource] != notice.revision {
		return false
	}
	delete(s.lifecycle.resourceNotices, notice.resource)
	return true
}

// Notification admission is non-draining, like MIDI callback admission: after
// cancellation, undispatched notices are discarded. A call already inside Emit
// may finish after Stop; the watcher exits as soon as that emitter returns.
func (s *Scout) notifySessionDevices(cancel <-chan struct{}, notices []deviceNotice) {
	for _, notice := range notices {
		select {
		case <-cancel:
			return
		default:
		}
		s.notifyDevices([]deviceNotice{notice})
	}
}

func (s *Scout) Start() error {
	s.lifecycle.session.Lock()
	s.lifecycle.resources.Lock()
	if s.lifecycle.running {
		s.lifecycle.resources.Unlock()
		s.lifecycle.session.Unlock()
		return nil
	}
	if s.Driver == nil {
		drv, err := driver.New()
		if err != nil {
			s.lifecycle.startFailed = true
			s.lifecycle.resources.Unlock()
			s.lifecycle.session.Unlock()
			return fmt.Errorf("initialize MIDI driver: %w", err)
		}
		s.Driver = drv
	}
	// Fail startup without starting a timer or discarding a prior topology.
	ins, outs, err := s.enumerateDevices()
	if err != nil {
		s.lifecycle.startFailed = true
		s.lifecycle.resources.Unlock()
		s.lifecycle.session.Unlock()
		return err
	}
	// Store state is session-local; group IDs, like message IDs, span Scout's lifetime.
	s.EventStore = newEventStore(s.emitter, time.Now)
	s.EventStore.eventCounter = &s.eventID
	go s.EventStore.runTimeoutChecker()
	s.lifecycle.stopped = false
	s.lifecycle.startFailed = false
	s.lifecycle.running = true
	s.lifecycle.inputs = make(map[endpointID]ownedInput)
	s.lifecycle.topology = nil
	s.lifecycle.cancel = make(chan struct{})
	s.lifecycle.resourceNotices = nil
	s.lifecycle.done = make(chan struct{})
	notices := s.reconcileDevices(ins, outs)
	cancel, done := s.lifecycle.cancel, s.lifecycle.done
	ticks := s.watchTicks
	if ticks == nil {
		s.lifecycle.ticker = time.NewTicker(500 * time.Millisecond)
		ticks = s.lifecycle.ticker.C
	}
	s.lifecycle.resources.Unlock()
	// Start the watcher before notifying arbitrary emitters, which may stop Scout.
	go s.watchDevices(ticks, cancel, done)
	s.lifecycle.session.Unlock()
	s.notifySessionDevices(cancel, notices)
	return nil
}

func (s *Scout) enumerateDevices() ([]drivers.In, []drivers.Out, error) {
	ins, err := s.Driver.Ins()
	if err != nil {
		return nil, nil, fmt.Errorf("list MIDI inputs (will retry): %w", err)
	}
	outs, err := s.Driver.Outs()
	if err != nil {
		return nil, nil, fmt.Errorf("list MIDI outputs (will retry): %w", err)
	}
	return ins, outs, nil
}

// Called with resources locked. Port numbers are only meaningful with direction
// and name; preserve the public name-keyed topology payload for existing clients.
func (s *Scout) reconcileDevices(ins []drivers.In, outs []drivers.Out) []deviceNotice {
	topology := make(map[endpointID]bool)
	names := make(map[string]bool)
	for _, in := range ins {
		topology[endpointID{in.String(), in.Number(), false}] = true
		names[in.String()] = true
	}
	for _, out := range outs {
		topology[endpointID{out.String(), out.Number(), true}] = true
		names[out.String()] = true
	}
	var notices []deviceNotice
	for id, owned := range s.lifecycle.inputs {
		if !topology[id] {
			owned.stop()
			if err := owned.port.Close(); err != nil {
				notices = append(notices, deviceNotice{err: fmt.Errorf("close MIDI input %q: %w", id.name, err)})
			}
			delete(s.lifecycle.inputs, id)
		}
	}
	for _, in := range ins {
		id := endpointID{in.String(), in.Number(), false}
		if _, exists := s.lifecycle.inputs[id]; exists {
			continue
		}
		// An already-open handle belongs to another owner. Do not replace its listener.
		if in.IsOpen() {
			continue
		}
		stop, err := s.listenToInput(in, in.String(), nil)
		if err != nil {
			notices = append(notices, deviceNotice{err: fmt.Errorf("listen to MIDI input %q (will retry): %w", id.name, err)})
			continue
		}
		s.lifecycle.inputs[id] = ownedInput{in, stop}
		notices = append(notices, deviceNotice{info: "Device connected: " + in.String()})
	}
	if !reflect.DeepEqual(topology, s.lifecycle.topology) {
		notices = append(notices, s.resourceStateNotice("topology", "connected_devices", names))
		s.lifecycle.topology = topology
	}
	return append(notices, s.reconcileInputSources()...)
}

func (s *Scout) watchDevices(ticks <-chan time.Time, cancel <-chan struct{}, done chan<- struct{}) {
	defer close(done)
	for {
		select {
		case <-cancel:
			return
		case _, ok := <-ticks:
			if !ok {
				return
			}
		}
		s.lifecycle.resources.Lock()
		// A canceled watcher must never reconcile a restarted Scout's resources.
		select {
		case <-cancel:
			s.lifecycle.resources.Unlock()
			return
		default:
		}
		ins, outs, err := s.enumerateDevices()
		var notices []deviceNotice
		if err != nil {
			notices = []deviceNotice{{err: err}}
		} else {
			notices = s.reconcileDevices(ins, outs)
		}
		s.lifecycle.resources.Unlock()
		s.notifySessionDevices(cancel, notices)
	}
}

func (s *Scout) Stop() {
	s.lifecycle.session.Lock()
	s.lifecycle.resources.Lock()
	if s.lifecycle.stopped {
		s.lifecycle.resources.Unlock()
		s.lifecycle.session.Unlock()
		return
	}
	s.lifecycle.stopped = true
	close(s.lifecycle.cancel)
	if s.lifecycle.ticker != nil {
		s.lifecycle.ticker.Stop()
		s.lifecycle.ticker = nil
	}
	// Do not join the watcher: it may be inside an emitter calling Stop itself.
	// Cancellation plus the resource lock synchronously revoke polling/admission.
	var notices []deviceNotice
	for id, owned := range s.lifecycle.inputs {
		owned.stop()
		if err := owned.port.Close(); err != nil {
			notices = append(notices, deviceNotice{err: fmt.Errorf("close MIDI input %q: %w", id.name, err)})
		}
		delete(s.lifecycle.inputs, id)
	}
	s.lifecycle.running = false
	notices = append(notices, s.disableVirtualDestination()...)
	notices = append(notices, s.disableVirtualOutput()...)
	for name := range s.OutputSpies {
		notices = append(notices, s.unspyOutput(name)...)
	}
	notices = append(notices, s.reconcileInputSources()...)
	s.lifecycle.resources.Unlock()
	if s.EventStore != nil {
		s.EventStore.Stop()
	}
	s.lifecycle.session.Unlock()
	s.notifyDevices(notices)
}

func (s *Scout) closeSession() error { s.Stop(); return nil }

func (s *Scout) findOutputPort(name string) (drivers.Out, error) {
	if s.Driver == nil || s.lifecycle.stopped || s.lifecycle.startFailed {
		return nil, fmt.Errorf("MIDI session is not running")
	}
	outs, err := s.Driver.Outs()
	if err != nil {
		return nil, fmt.Errorf("list MIDI outputs: %w", err)
	}
	for _, out := range outs {
		if strings.Contains(out.String(), name) {
			return out, nil
		}
	}
	return nil, fmt.Errorf("MIDI output %q not found; refresh the output list and retry", name)
}

// GetConnectedDevices returns a defensive snapshot of the last successful
// enumeration. Failed reads retain that topology; a successful empty read clears it.
func (s *Scout) GetConnectedDevices() []*MIDIDevice {
	s.lifecycle.resources.Lock()
	defer s.lifecycle.resources.Unlock()
	names := make(map[string]bool)
	for endpoint := range s.lifecycle.topology {
		names[endpoint.name] = true
	}
	sorted := make([]string, 0, len(names))
	for name := range names {
		sorted = append(sorted, name)
	}
	sort.Strings(sorted)
	snapshot := make([]*MIDIDevice, 0, len(sorted))
	for _, name := range sorted {
		snapshot = append(snapshot, &MIDIDevice{Name: name})
	}
	return snapshot
}

// InputSource identifies a successfully owned listener by canonical message
// DeviceID and lifetime. A delayed loss cannot terminate a replacement source.
type InputSource struct {
	DeviceID string
	Session  uint64
}

func (s *Scout) GetInputSource(deviceID string) InputSource {
	s.lifecycle.resources.Lock()
	defer s.lifecycle.resources.Unlock()
	return InputSource{DeviceID: deviceID, Session: s.lifecycle.inputSources[deviceID]}
}

// GetInputSources lists only successfully owned listeners, using the exact
// DeviceID assigned by the decoder (not the topology's input/output union).
func (s *Scout) GetInputSources() []string {
	s.lifecycle.resources.Lock()
	defer s.lifecycle.resources.Unlock()
	sources := make([]string, 0, len(s.lifecycle.inputSources))
	for name := range s.lifecycle.inputSources {
		sources = append(sources, name)
	}
	sort.Strings(sources)
	return sources
}

// Called with resources locked after successful reconciliation or explicit
// listener changes, never after an enumeration error. Notify outside locks.
func (s *Scout) reconcileInputSources() []deviceNotice {
	active := make(map[string]map[endpointID]bool)
	add := func(name string, id endpointID) {
		if active[name] == nil {
			active[name] = make(map[endpointID]bool)
		}
		active[name][id] = true
	}
	for id := range s.lifecycle.inputs {
		add(id.name, id)
	}
	if s.VirtualIn != nil {
		add("MIDIScout (Virtual)", endpointID{name: "destination", output: true})
	}
	for name := range s.OutputSpies {
		add("MIDIScout Spy: "+name, endpointID{name: name, output: true})
	}
	if s.lifecycle.inputSources == nil {
		s.lifecycle.inputSources = make(map[string]uint64)
	}
	var notices []deviceNotice
	for name, session := range s.lifecycle.inputSources {
		lost := active[name] == nil
		for id := range s.lifecycle.inputIdentities[name] {
			if !active[name][id] {
				lost = true
			}
		}
		if lost {
			notices = append(notices, deviceNotice{sourceLost: &InputSource{DeviceID: name, Session: session}})
			delete(s.lifecycle.inputSources, name)
		}
	}
	for name := range active {
		if s.lifecycle.inputSources[name] == 0 {
			s.lifecycle.nextInputSession++
			s.lifecycle.inputSources[name] = s.lifecycle.nextInputSession
		}
	}
	s.lifecycle.inputIdentities = active
	return notices
}
