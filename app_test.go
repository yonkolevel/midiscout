package main

import (
	"testing"

	"midiscout/devices"
)

func TestAppExportEmptyCaptureDoesNotRequireNativeDialog(t *testing.T) {
	app := NewApp()
	app.scout = devices.NewScout(nil)
	for name, export := range map[string]func() (string, error){
		"JSON": app.ExportMessagesJSON,
		"CSV":  app.ExportMessagesCSV,
	} {
		t.Run(name, func(t *testing.T) {
			// No Wails context: an accidental native dialog call cannot silently pass.
			path, err := export()
			if err == nil || err.Error() != "no messages to export" || path != "" {
				t.Fatalf("expected empty-capture error and no path, got %q, %v", path, err)
			}
		})
	}
}
