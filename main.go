package main

import (
	"embed"
	"runtime"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/menu"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/mac"
	wailsRuntime "github.com/wailsapp/wails/v2/pkg/runtime"
)

//go:embed all:frontend/dist
var assets embed.FS

// Build identity, stamped at build time via
// -ldflags "-X main.version=... -X main.commit=...".
// Unstamped builds keep the truthful "dev"/"unknown" defaults.
var (
	version = "dev"
	commit  = "unknown"
)

func main() {
	// Create an instance of the app structure
	app := NewApp()

	// create menu
	AppMenu := desktopMenu(func(command string) {
		wailsRuntime.EventsEmit(app.ctx, "desktop_command", command)
	}, func() { wailsRuntime.Quit(app.ctx) })

	if runtime.GOOS == "darwin" {
		AppMenu.Append(menu.EditMenu()) // on macos platform, we should append EditMenu to enable Cmd+C,Cmd+V,Cmd+Z... shortcut
	}

	// Create application with options
	err := wails.Run(&options.App{
		Title:  "midiscout",
		Width:  1024,
		Height: 768,
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		BackgroundColour: &options.RGBA{R: 27, G: 38, B: 54, A: 1},
		OnStartup:        app.startup,
		OnShutdown:       app.shutdown,
		Bind: []interface{}{
			app,
		},
		Menu: AppMenu,
		Mac: &mac.Options{
			TitleBar: &mac.TitleBar{
				TitlebarAppearsTransparent: false,
				HideTitle:                  false,
				HideTitleBar:               false,
				FullSizeContent:            true,
				UseToolbar:                 true,
				HideToolbarSeparator:       false,
				// OnFileOpen:                 app.onFileOpen,
				// OnUrlOpen:                  app.onUrlOpen,
			},
			WindowIsTranslucent: true,
		},
		MinWidth:  768,
		MinHeight: 590,
	})

	if err != nil {
		println("Error:", err.Error())
	}
}
