package devices

import (
	"encoding/json"
	"os"
	"runtime"
	"sync"
	"testing"
	"time"

	"gitlab.com/gomidi/midi/v2"
)

// This boundary sink counts admission and emission independently without retaining
// event payloads (a recording test double would itself create unbounded heap).
type streamCounter struct {
	mu                                    sync.Mutex
	admitted, emitted, evicted, duplicate int
	seen                                  []bool
	samples, members                      int
}

func (e *streamCounter) MIDIAdmission() func(*MIDIMessage) {
	return func(*MIDIMessage) { e.mu.Lock(); e.admitted++; e.mu.Unlock() }
}
func (e *streamCounter) Emit(name string, data ...any) {
	e.mu.Lock()
	defer e.mu.Unlock()
	switch name {
	case "midi_message":
		id := data[0].(*MIDIMessage).ID
		e.emitted++
		if id <= 0 || id >= len(e.seen) || e.seen[id] {
			e.duplicate++
		} else {
			e.seen[id] = true
		}
	case "midi_messages_trimmed":
		e.evicted += len(data[0].([]int))
	case "midi_event_end":
		end := data[0].(EventEndPayload)
		e.samples += len(end.DataPoints)
		e.members += len(end.MessageIDs)
	}
}
func (*streamCounter) LogError(string) {}
func (*streamCounter) LogInfo(string)  {}

// Opt-in, real elapsed workloads. No physical MIDI or shortened timing proxy.
// MIDISCOUT_STREAM_PERF=1 go test ./devices -run TestStreamPerformance -count=1 -timeout=15m -v
func TestStreamPerformance(t *testing.T) {
	if os.Getenv("MIDISCOUT_STREAM_PERF") != "1" {
		t.Skip("full 11-minute workload: set MIDISCOUT_STREAM_PERF=1")
	}
	host, _ := os.Hostname()
	t.Logf("host=%s os=%s arch=%s go=%s build=go-test-default physical=false browser=false", host, runtime.GOOS, runtime.GOARCH, runtime.Version())
	for _, workload := range []struct {
		name          string
		seconds, rate int
	}{{"two-device", 60, 1000}, {"held-note-controller", 600, 500}} {
		t.Run(workload.name, func(t *testing.T) {
			setup := 0
			if workload.seconds == 600 {
				setup = 2
			}
			total := workload.seconds*workload.rate + setup
			sink := &streamCounter{seen: make([]bool, total+1)}
			scout := NewScout(sink)
			scout.EventStore = NewEventStore(sink)
			defer scout.EventStore.Stop()
			handlers := []func(midi.Message, int32){scout.createMessageHandler("Fixture A"), scout.createMessageHandler("Fixture B")}
			if setup > 0 {
				for _, h := range handlers {
					h(midi.Message{0x90, 60, 64}, 0)
				}
			}
			generated := setup
			start := time.Now()
			heaps := map[int]uint64{}
			maxLag := time.Duration(0)
			// Absolute deadlines avoid dropped ticker ticks. Catch-up is visible as lag,
			// never interpreted as a successful rate when the consumer is overloaded.
			for tick := 0; tick < workload.seconds*100; tick++ {
				deadline := start.Add(time.Duration(tick+1) * 10 * time.Millisecond)
				time.Sleep(time.Until(deadline))
				if lag := time.Since(deadline); lag > maxLag {
					maxLag = lag
				}
				for j := 0; j < workload.rate/100; j++ {
					n := tick*(workload.rate/100) + j
					packet := midi.Message{0xB0, 7, byte(n % 128)}
					if setup > 0 {
						if (n/2)%2 == 0 {
							packet = midi.Message{0xA0, 60, byte(n % 128)}
						}
					} else {
						switch (n / 2) % 3 {
						case 0:
							packet = midi.Message{0x90, 60, 64}
						case 1:
							packet = midi.Message{0xA0, 60, byte(n % 128)}
						case 2:
							packet = midi.Message{0x80, 60, 0}
						}
					}
					handlers[n%2](packet, int32(tick*10))
					generated++
				}
				if tick+1 == 30000 || tick+1 == 60000 {
					runtime.GC()
					var memory runtime.MemStats
					runtime.ReadMemStats(&memory)
					heaps[(tick+1)/100] = memory.HeapAlloc
					t.Logf("settled second=%d heap_bytes=%d", (tick+1)/100, memory.HeapAlloc)
				}
			}
			elapsed := time.Since(start)
			scout.EventStore.ClearEvents()
			retained := len(scout.DataStore.GetAllMessages())
			sink.mu.Lock()
			defer sink.mu.Unlock()
			report := map[string]any{"workload": workload.name, "generated": generated, "admitted": sink.admitted, "emitted": sink.emitted, "duplicate_or_invalid_ids": sink.duplicate, "disabled_generated": 0, "retention_evicted": sink.evicted, "raw_retained": retained, "completed_samples": sink.samples, "completed_members": sink.members, "elapsed_seconds": elapsed.Seconds(), "max_generator_lag_ms": float64(maxLag) / float64(time.Millisecond), "settled_heap_bytes": heaps}
			encoded, _ := json.Marshal(report)
			t.Log(string(encoded))
			if generated != total || sink.admitted != total || sink.emitted != total || sink.duplicate != 0 || retained+sink.evicted != total {
				t.Fatalf("capture reconciliation failed: %s", encoded)
			}
			if retained > DefaultMaxMessages {
				t.Fatal("raw history exceeded default retention")
			}
			t.Logf("visual_samples_reduced=%d correlation_ids_evicted=%d", total-sink.samples, total-sink.members)
			// Opt-in acceptance on the named host; baseline characterization remains
			// runnable before a fix and never claims a heap/paint budget passed.
			if heaps[300] > 0 {
				growth := 100 * (float64(heaps[600])/float64(heaps[300]) - 1)
				t.Logf("minute5_to_10_heap_growth_percent=%.2f", growth)
				if os.Getenv("MIDISCOUT_STREAM_PERF_ACCEPTANCE") == "1" {
					if growth > 10 {
						t.Errorf("settled heap growth %.2f%% exceeds 10%%", growth)
					}
					if sink.members > 4*MaxEventMessageIDs || sink.samples > 4*MaxDataPoints {
						t.Error("held note/controller projection is not bounded")
					}
				}
			}
		})
	}
}
