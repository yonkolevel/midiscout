package main

import (
	"github.com/wailsapp/wails/v2/pkg/menu"
	"testing"
)

func TestDesktopMenuRoutesThroughWorkspaceCommands(t *testing.T) {
	var received []string
	m := desktopMenu(func(command string) { received = append(received, command) }, func() { received = append(received, "quit") })
	want := map[string]string{"Preferences…": "preferences", "About MIDIScout": "about", "Pause / Resume Capture": "capture", "Events": "events", "Messages": "messages", "Follow Live": "follow", "Export…": "export", "Quit": "quit"}
	var visit func(*menu.Menu)
	visit = func(m *menu.Menu) {
		for _, item := range m.Items {
			if item.SubMenu != nil {
				visit(item.SubMenu)
				continue
			}
			command, ok := want[item.Label]
			if !ok {
				continue
			}
			before := len(received)
			item.Click(nil)
			if len(received) != before+1 || received[before] != command {
				t.Fatalf("%s dispatched %v", item.Label, received)
			}
			if command == "preferences" && item.Accelerator == nil {
				t.Fatal("Preferences needs keyboard access")
			}
			delete(want, item.Label)
		}
	}
	visit(m)
	if len(want) != 0 {
		t.Fatalf("missing menu actions: %v", want)
	}
}
