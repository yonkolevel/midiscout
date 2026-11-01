package devices

import (
	"fmt"
	"testing"
)

// A valid SysEx larger than the driver's historical 1024-byte buffer must be
// delivered intact, not panic the reader (gomidi v2.0.30 indexes a fixed buffer).
func TestCaptureLargeSysExDoesNotPanic(t *testing.T) {
	for _, dataLen := range []int{1024, 2048, 65536} {
		t.Run(fmt.Sprintf("%d-data-bytes", dataLen), func(t *testing.T) {
			packet := make([]byte, 0, dataLen+2)
			packet = append(packet, 0xF0)
			for i := 0; i < dataLen; i++ {
				packet = append(packet, byte(i%128)) // SysEx data must stay below 0x80
			}
			packet = append(packet, 0xF7)

			scout, emitter := captureScout(t)
			port := &readerInput{name: "Physical fixture"}
			stop, err := scout.listenToInput(port, "Physical fixture", nil)
			if err != nil {
				t.Fatal(err)
			}
			defer stop()

			// The old fixed 1024-byte buffer panics here on the 2048/65536 cases.
			port.reader.EachMessage(packet, 123)

			stored := scout.DataStore.GetAllMessages()
			if len(stored) != 1 || len(emitter.EventsByName("midi_message")) != 1 {
				t.Fatalf("expected one captured SysEx packet: %+v", stored)
			}
			if stored[0].ExactHex() != fmt.Sprintf("% X", packet) {
				t.Fatalf("large SysEx bytes changed: got %d bytes, want %d", len(stored[0].ExactHex())/3, len(packet))
			}
			if len(stored[0].Data) != dataLen {
				t.Fatalf("large SysEx data truncated: got %d, want %d", len(stored[0].Data), dataLen)
			}
		})
	}
}
