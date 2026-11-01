package devices

import (
	"fmt"
	"reflect"
	"testing"
	"time"
)

func TestEventStoreReceiptClockTimeout(t *testing.T) {
	for _, kind := range []string{ControlChange, PitchBend, ChannelPressure} {
		for _, timestamp := range []int32{0, -2147483648, 2147483000} {
			t.Run(string(kind)+"/"+time.Duration(timestamp).String(), func(t *testing.T) {
				now := time.Unix(1800000000, 0)
				emitter := &MockEventEmitter{}
				store := newEventStore(emitter, func() time.Time { return now })
				msg := MIDIMessage{Type: kind, ID: 1, Timestamp: timestamp, Velocity: 64, Value: 64}
				store.ProcessMessage(msg)
				now = now.Add(499 * time.Millisecond)
				store.checkTimeouts()
				if got := len(emitter.EventsByName("midi_event_end")); got != 0 {
					t.Fatalf("active at 499ms: got %d ends", got)
				}
				// Even unrelated device time does not change the renewed receipt deadline.
				msg.ID, msg.Timestamp = 2, timestamp+10
				store.ProcessMessage(msg)
				now = now.Add(499 * time.Millisecond)
				store.checkTimeouts()
				if got := len(emitter.EventsByName("midi_event_end")); got != 0 {
					t.Fatalf("active 499ms after update: got %d ends", got)
				}
				now = now.Add(time.Millisecond)
				store.checkTimeouts()
				ends := emitter.EventsByName("midi_event_end")
				if len(ends) != 1 {
					t.Fatalf("eligible at 500ms: got %d ends", len(ends))
				}
				end := ends[0].Data[0].(EventEndPayload)
				if end.EndTime != timestamp+10 || end.Duration != 10 {
					t.Fatalf("display time changed: %+v", end)
				}
				now = now.Add(time.Millisecond)
				store.checkTimeouts()
				if len(emitter.EventsByName("midi_event_end")) != 1 {
					t.Fatal("duplicate completion at 501ms")
				}
			})
		}
	}
}

func TestEventStoreClearUsesLastTransportTimeAndResetsReceiptDeadline(t *testing.T) {
	now := time.Unix(1800000000, 0)
	emitter := &MockEventEmitter{}
	store := newEventStore(emitter, func() time.Time { return now })
	msg := MIDIMessage{Type: ControlChange, ID: 1, Timestamp: 123, Velocity: 64}
	store.ProcessMessage(msg)
	now = now.Add(400 * time.Millisecond)
	store.ClearEvents()
	ends := emitter.EventsByName("midi_event_end")
	if len(ends) != 1 {
		t.Fatalf("clear ends: %d", len(ends))
	}
	end := ends[0].Data[0].(EventEndPayload)
	if end.EndTime != 123 || end.Duration != 0 {
		t.Fatalf("clear mixed clock domains: %+v", end)
	}
	store.ProcessMessage(msg)
	now = now.Add(499 * time.Millisecond)
	store.checkTimeouts()
	if len(emitter.EventsByName("midi_event_end")) != 1 {
		t.Fatal("new epoch expired early")
	}
	now = now.Add(time.Millisecond)
	store.checkTimeouts()
	if len(emitter.EventsByName("midi_event_end")) != 2 {
		t.Fatal("new epoch did not expire")
	}
	store.ClearEvents()
	store.checkTimeouts()
	if len(emitter.EventsByName("midi_event_end")) != 2 {
		t.Fatal("ghost completion after clear")
	}
}

func TestEventStoreFinalPayloadRetainsNoteOffAndExtrema(t *testing.T) {
	for _, ending := range []string{NoteOff, NoteOn} {
		t.Run(ending, func(t *testing.T) {
			emitter := &MockEventEmitter{}
			store := newEventStore(emitter, time.Now)
			msg := MIDIMessage{Type: NoteOn, DeviceID: "Fixture Keyboard", Channel: 1, Note: 60, ID: 1, Timestamp: 100, Velocity: 64}
			store.ProcessMessage(msg)
			msg.Type, msg.ID, msg.Timestamp, msg.Velocity = Aftertouch, 2, 150, 127
			store.ProcessMessage(msg)
			msg.Type, msg.ID, msg.Timestamp, msg.Velocity = ending, 3, 200, 0
			store.ProcessMessage(msg)
			ends := emitter.EventsByName("midi_event_end")
			if len(ends) != 1 {
				t.Fatalf("ends: %d", len(ends))
			}
			// Assert the emitted boundary value, not the mutable active-event object.
			final := ends[0].Data[0].(EventEndPayload)
			if !reflect.DeepEqual(final.MessageIDs, []int{1, 2, 3}) || !reflect.DeepEqual(final.DataPoints, []DataPoint{{100, 64}, {150, 127}, {200, 0}}) || final.PeakValue != 127 || final.MinValue != 0 || final.EndTime != 200 || final.Duration != 100 || final.EndValue == nil || *final.EndValue != 0 {
				t.Fatalf("incomplete final payload: %+v", final)
			}
			if final.TerminalObservation == nil || *final.TerminalObservation != (EventObservation{DataPoint{200, 0}, 3}) {
				t.Fatalf("missing terminal observation: %+v", final.TerminalObservation)
			}
			store.ProcessMessage(msg) // an orphan end cannot complete twice
			if len(emitter.EventsByName("midi_event_end")) != 1 {
				t.Fatal("ghost note completion")
			}
		})
	}
}

func TestEventStoreControllerBurstFinalSnapshot(t *testing.T) {
	for _, kind := range []string{ControlChange, PitchBend, ChannelPressure} {
		t.Run(kind, func(t *testing.T) {
			now := time.Unix(1800000000, 0)
			emitter := &MockEventEmitter{}
			store := newEventStore(emitter, func() time.Time { return now })
			for i := 1; i <= 105; i++ {
				value := 64
				if i == 2 {
					value = 1
				}
				if i == 105 {
					value = 127
				}
				store.ProcessMessage(MIDIMessage{Type: kind, ID: i, Timestamp: int32(i), Velocity: value, Value: value})
				now = now.Add(time.Millisecond)
			}
			now = now.Add(500 * time.Millisecond)
			store.checkTimeouts()
			ends := emitter.EventsByName("midi_event_end")
			if len(ends) != 1 {
				t.Fatalf("ends: %d", len(ends))
			}
			end := ends[0].Data[0].(EventEndPayload)
			if len(end.MessageIDs) != 105 || end.PeakValue != 127 || end.MinValue != 1 || end.EndTime != 105 || end.Duration != 104 {
				t.Fatalf("lost burst observations: %+v", end)
			}
			for i, id := range end.MessageIDs {
				if id != i+1 {
					t.Fatalf("member %d: %d", i, id)
				}
			}
			if len(end.DataPoints) > MaxDataPoints || end.DataPoints[len(end.DataPoints)-1] != (DataPoint{105, 127}) {
				t.Fatalf("lost final sampled point: %+v", end.DataPoints)
			}
			// A subsequent capture and clear must not mutate the completed wire snapshot.
			snapshot := fmt.Sprintf("%+v", end)
			store.ProcessMessage(MIDIMessage{Type: kind, ID: 106, Timestamp: -100, Velocity: 0, Value: 0})
			store.ClearEvents()
			after := fmt.Sprintf("%+v", ends[0].Data[0])
			if snapshot != after {
				t.Fatal("completed snapshot mutated")
			}
		})
	}
}

func TestEventStoreNotesDoNotIdleTimeoutAndOverlapHasDistinctIdentity(t *testing.T) {
	now := time.Unix(1800000000, 0)
	emitter := &MockEventEmitter{}
	store := newEventStore(emitter, func() time.Time { return now })
	msg := MIDIMessage{Type: NoteOn, ID: 1, Timestamp: 100, Velocity: 64}
	store.ProcessMessage(msg)
	now = now.Add(time.Hour)
	store.checkTimeouts()
	if len(emitter.EventsByName("midi_event_end")) != 0 {
		t.Fatal("held note timed out")
	}
	msg.ID, msg.Timestamp = 2, 200
	store.ProcessMessage(msg)
	ends := emitter.EventsByName("midi_event_end")
	if len(ends) != 1 {
		t.Fatal("overlap did not finish old note")
	}
	end := ends[0].Data[0].(EventEndPayload)
	if !reflect.DeepEqual(end.MessageIDs, []int{1}) {
		t.Fatal("new NoteOn belongs only to its new group")
	}
	starts := emitter.EventsByName("midi_event_start")
	if starts[1].Data[0].(*GroupedEvent).ID == end.EventID {
		t.Fatal("overlap reused identity")
	}
	store.ClearEvents()
	store.ClearEvents()
	if len(emitter.EventsByName("midi_event_end")) != 2 {
		t.Fatal("clear produced ghost completion")
	}
}

// Long active events retain raw-export membership within the default history
// window, while visual reduction must keep real extrema samples and endpoints.
func TestEventStoreLongSessionRetainsBoundedCorrelationsAndExtrema(t *testing.T) {
	for _, kind := range []string{ControlChange, PitchBend, ChannelPressure, Aftertouch} {
		t.Run(kind, func(t *testing.T) {
			emitter := &MockEventEmitter{}
			store := newEventStore(emitter, time.Now)
			for id := 1; id <= 12000; id++ {
				value := 64
				if id == 2 {
					value = 1
				}
				if id == 4 {
					value = 127
				}
				if id == 12000 {
					value = 42
				}
				messageType := kind
				if kind == Aftertouch && id == 1 {
					messageType = NoteOn
				}
				store.ProcessMessage(MIDIMessage{Type: messageType, ID: id, Timestamp: int32(id), Velocity: value, Value: value})
			}
			store.ClearEvents()
			ends := emitter.EventsByName("midi_event_end")
			if len(ends) != 1 {
				t.Fatalf("ends=%d", len(ends))
			}
			end := ends[0].Data[0].(EventEndPayload)
			if len(end.MessageIDs) != 5000 || end.MessageIDs[0] != 7001 || end.MessageIDs[4999] != 12000 {
				t.Fatalf("unbounded or missing retained raw membership: count=%d first=%d last=%d", len(end.MessageIDs), end.MessageIDs[0], end.MessageIDs[len(end.MessageIDs)-1])
			}
			if len(end.DataPoints) > 100 {
				t.Fatalf("unbounded samples: %d", len(end.DataPoints))
			}
			for _, want := range []DataPoint{{1, 64}, {2, 1}, {4, 127}, {12000, 42}} {
				found := false
				for _, point := range end.DataPoints {
					if point == want {
						found = true
					}
				}
				if !found {
					t.Errorf("lost endpoint/extremum sample %+v", want)
				}
			}
			if end.Duration != 11999 || end.EndTime != 12000 || end.MinValue != 1 || end.PeakValue != 127 {
				t.Fatalf("lost lifetime statistics: %+v", end)
			}
		})
	}
}
