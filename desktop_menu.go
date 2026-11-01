package main

import (
	"github.com/wailsapp/wails/v2/pkg/menu"
	"github.com/wailsapp/wails/v2/pkg/menu/keys"
)

// Native commands are requests, not a second capture/workspace state owner.
// The frontend applies the same availability and modal/editing rules as buttons.
func desktopMenu(dispatch func(string), quit func()) *menu.Menu {
	m := menu.NewMenu()
	file := m.AddSubmenu("File")
	file.AddText("Preferences…", keys.CmdOrCtrl(","), func(_ *menu.CallbackData) { dispatch("preferences") })
	file.AddText("Export…", keys.CmdOrCtrl("e"), func(_ *menu.CallbackData) { dispatch("export") })
	file.AddSeparator()
	file.AddText("Quit", keys.CmdOrCtrl("q"), func(_ *menu.CallbackData) { quit() })
	monitor := m.AddSubmenu("Monitor")
	monitor.AddText("Pause / Resume Capture", nil, func(_ *menu.CallbackData) { dispatch("capture") })
	monitor.AddText("Events", nil, func(_ *menu.CallbackData) { dispatch("events") })
	monitor.AddText("Messages", nil, func(_ *menu.CallbackData) { dispatch("messages") })
	monitor.AddText("Follow Live", nil, func(_ *menu.CallbackData) { dispatch("follow") })
	help := m.AddSubmenu("Help")
	help.AddText("About MIDIScout", nil, func(_ *menu.CallbackData) { dispatch("about") })
	return m
}
