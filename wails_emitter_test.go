package main

import (
	"context"
	"encoding/json"
	"os"
	"reflect"
	"testing"

	"midiscout/devices"
)

func TestWailsEmitterAddsExactHexOnlyToGUIPayload(t *testing.T) {
	for _, packet := range []string{string([]byte{0x80, 0x3C, 0x45}), ""} {
		t.Run(packet, func(t *testing.T) {
			msg := &devices.MIDIMessage{Type: devices.NoteOff, Channel: 1, DeviceID: "Input", Note: 60, ID: 1, Timestamp: 123, OriginalPacket: packet}
			var gui []byte
			emitter := &WailsEventEmitter{emitEvent: func(_ context.Context, name string, data ...any) {
				if name != "midi_message" {
					t.Fatalf("unexpected event %s", name)
				}
				var err error
				gui, err = json.Marshal(data[0])
				if err != nil {
					t.Fatal(err)
				}
			}}
			var recorded *devices.MIDIMessage
			emitter.SetOnMidiMessage(func(m *devices.MIDIMessage) { recorded = m; emitter.SetOnMidiMessage(nil) })
			emitter.MIDIAdmission()(msg)
			emitter.Emit("midi_message", msg)
			if recorded != msg {
				t.Fatal("recording callback must receive original normalized message")
			}
			var fields map[string]any
			if err := json.Unmarshal(gui, &fields); err != nil {
				t.Fatal(err)
			}
			exact, present := fields["ExactHex"]
			if packet == "" {
				if present {
					t.Fatal("missing original bytes must not be reconstructed")
				}
			} else if exact != "80 3C 45" {
				t.Fatalf("GUI exact bytes: %v", exact)
			}
			delete(fields, "ExactHex")
			public, _ := json.Marshal(msg)
			var normalized map[string]any
			json.Unmarshal(public, &normalized)
			if len(normalized) != 9 || !reflect.DeepEqual(fields, normalized) {
				t.Fatalf("normalized JSON changed: GUI=%s public=%s", gui, public)
			}
			if msg.Velocity != 0 {
				t.Fatal("historical NoteOff normalization changed")
			}
		})
	}
}

func TestWailsEmitterLeavesOtherEventsUnchanged(t *testing.T) {
	payload := map[string]bool{"Input": true}
	emitter := &WailsEventEmitter{emitEvent: func(_ context.Context, name string, data ...any) {
		if name != "connected_devices" || !reflect.DeepEqual(data, []any{payload}) {
			t.Fatal("non-MIDI event changed")
		}
	}}
	emitter.SetOnMidiMessage(func(*devices.MIDIMessage) { t.Fatal("non-MIDI event reached recorder") })
	emitter.Emit("connected_devices", payload)
}

// The same wire fixture is consumed by the real App/Wails controlled-RAF test.
func TestWailsGroupedNotePayloadMatchesDOMFixture(t *testing.T) {
	fixture, err := os.ReadFile("frontend/src/test/fixtures/grouped-note.json")
	if err != nil {
		t.Fatal(err)
	}
	var want any
	if err := json.Unmarshal(fixture, &want); err != nil {
		t.Fatal(err)
	}
	var got []any
	emitter := &WailsEventEmitter{emitEvent: func(_ context.Context, name string, data ...any) {
		encoded, err := json.Marshal(map[string]any{"name": name, "payload": data[0]})
		if err != nil {
			t.Fatal(err)
		}
		var event any
		if err := json.Unmarshal(encoded, &event); err != nil {
			t.Fatal(err)
		}
		got = append(got, event)
	}}
	store := devices.NewEventStore(emitter)
	defer store.Stop()
	for i, kind := range []string{devices.NoteOn, devices.Aftertouch, devices.NoteOff} {
		store.ProcessMessage(devices.MIDIMessage{Type: kind, DeviceID: "Fixture Keyboard", Channel: 1, Note: 60, ID: i + 1, Timestamp: []int32{100, 150, 200}[i], Velocity: []int{64, 127, 0}[i]})
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("Wails grouped payload differs from shared DOM fixture:\ngot %#v\nwant %#v", got, want)
	}
}

func TestWailsGroupedCompletionExplicitlyDescribesReducedHistory(t *testing.T) {
	var final map[string]any
	emitter := &WailsEventEmitter{emitEvent: func(_ context.Context, name string, data ...any) {
		if name != "midi_event_end" {
			return
		}
		encoded, err := json.Marshal(data[0])
		if err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal(encoded, &final); err != nil {
			t.Fatal(err)
		}
	}}
	store := devices.NewEventStore(emitter)
	defer store.Stop()
	for id := 1; id <= 6000; id++ {
		store.ProcessMessage(devices.MIDIMessage{Type: devices.ControlChange, ID: id, Timestamp: int32(id), Velocity: id % 128})
	}
	store.ClearEvents()
	if final["messageCount"] != float64(6000) || final["samplesComplete"] != false || final["membersComplete"] != false {
		t.Fatalf("missing explicit lifetime/completeness metadata: count=%v samples=%v members=%v", final["messageCount"], final["samplesComplete"], final["membersComplete"])
	}
	if len(final["messageIds"].([]any)) != 5000 {
		t.Fatal("unbounded GUI correlation snapshot")
	}
	// Internal metadata must not extend the historical CLI end JSON.
	encoded, err := json.Marshal(devices.EventEndPayload{EventID: "cc", EndTime: 6000, Duration: 5999})
	if err != nil {
		t.Fatal(err)
	}
	if string(encoded) != `{"eventId":"cc","endTime":6000,"duration":5999}` {
		t.Fatalf("CLI JSON changed: %s", encoded)
	}
}
