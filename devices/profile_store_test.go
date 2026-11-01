package devices

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestNewProfileStore(t *testing.T) {
	dir := t.TempDir()
	store := NewProfileStore(dir)
	if store == nil {
		t.Fatal("expected non-nil ProfileStore")
	}
}

func TestSaveAndGetProfile(t *testing.T) {
	dir := t.TempDir()
	store := NewProfileStore(dir)

	profile := &Profile{
		Name:        "Test Profile",
		Description: "A test profile",
		DeviceID:    "Test Device",
		Controls: []ProfileControl{
			{
				ID:           "ctrl-1",
				Name:         "Note C4",
				ControlType:  ControlTypeNote,
				Channel:      1,
				Number:       60,
				MinValue:     0,
				MaxValue:     127,
				DefaultValue: 100,
			},
		},
	}

	// Save should auto-generate ID and timestamps
	err := store.SaveProfile(profile)
	if err != nil {
		t.Fatalf("SaveProfile failed: %v", err)
	}

	if profile.ID == "" {
		t.Fatal("expected auto-generated ID")
	}
	if profile.CreatedAt.IsZero() {
		t.Fatal("expected CreatedAt to be set")
	}
	if profile.UpdatedAt.IsZero() {
		t.Fatal("expected UpdatedAt to be set")
	}

	// File should exist on disk
	filePath := filepath.Join(dir, profile.ID+".json")
	if _, err := os.Stat(filePath); os.IsNotExist(err) {
		t.Fatal("expected profile file to exist on disk")
	}

	// Get the profile back
	got, err := store.GetProfile(profile.ID)
	if err != nil {
		t.Fatalf("GetProfile failed: %v", err)
	}
	if got.Name != "Test Profile" {
		t.Errorf("expected name 'Test Profile', got %q", got.Name)
	}
	if got.DeviceID != "Test Device" {
		t.Errorf("expected deviceID 'Test Device', got %q", got.DeviceID)
	}
	if len(got.Controls) != 1 {
		t.Fatalf("expected 1 control, got %d", len(got.Controls))
	}
	if got.Controls[0].Name != "Note C4" {
		t.Errorf("expected control name 'Note C4', got %q", got.Controls[0].Name)
	}
}

func TestSaveProfileUpdatesTimestamps(t *testing.T) {
	dir := t.TempDir()
	store := NewProfileStore(dir)

	profile := &Profile{
		Name:     "Test",
		DeviceID: "Device",
	}

	err := store.SaveProfile(profile)
	if err != nil {
		t.Fatalf("first save failed: %v", err)
	}

	createdAt := profile.CreatedAt

	// Save again — should update UpdatedAt but not CreatedAt
	time.Sleep(1 * time.Millisecond)
	profile.Name = "Updated"
	err = store.SaveProfile(profile)
	if err != nil {
		t.Fatalf("second save failed: %v", err)
	}

	if !profile.CreatedAt.Equal(createdAt) {
		t.Error("expected CreatedAt to remain unchanged on update")
	}
	if !profile.UpdatedAt.After(createdAt) {
		t.Error("expected UpdatedAt to advance on update")
	}

	got, _ := store.GetProfile(profile.ID)
	if got.Name != "Updated" {
		t.Errorf("expected updated name, got %q", got.Name)
	}
}

func TestListProfiles(t *testing.T) {
	dir := t.TempDir()
	store := NewProfileStore(dir)

	// Empty list initially
	profiles, err := store.ListProfiles()
	if err != nil {
		t.Fatalf("ListProfiles failed: %v", err)
	}
	if len(profiles) != 0 {
		t.Fatalf("expected 0 profiles, got %d", len(profiles))
	}

	// Save two profiles
	p1 := &Profile{Name: "Profile 1", DeviceID: "D1"}
	p2 := &Profile{Name: "Profile 2", DeviceID: "D2"}
	store.SaveProfile(p1)
	store.SaveProfile(p2)

	profiles, err = store.ListProfiles()
	if err != nil {
		t.Fatalf("ListProfiles failed: %v", err)
	}
	if len(profiles) != 2 {
		t.Fatalf("expected 2 profiles, got %d", len(profiles))
	}
}

func TestListProfilesSkipsCorruptFiles(t *testing.T) {
	dir := t.TempDir()
	store := NewProfileStore(dir)

	// Save a valid profile
	p := &Profile{Name: "Valid", DeviceID: "D"}
	store.SaveProfile(p)

	// Write a corrupt file
	os.WriteFile(filepath.Join(dir, "corrupt.json"), []byte("not json{{{"), 0644)

	profiles, err := store.ListProfiles()
	if err != nil {
		t.Fatalf("ListProfiles failed: %v", err)
	}
	if len(profiles) != 1 {
		t.Fatalf("expected 1 valid profile, got %d", len(profiles))
	}
}

func TestListProfilesReadFailureOmitsPath(t *testing.T) {
	dir := t.TempDir()
	store := NewProfileStore(dir)
	if err := os.WriteFile(filepath.Join(dir, "locked.json"), []byte(`{"id":"x"}`), 0000); err != nil {
		t.Fatal(err)
	}
	library, err := store.ReadProfileLibrary()
	if err != nil {
		t.Fatalf("ReadProfileLibrary failed: %v", err)
	}
	if len(library.Warnings) != 1 {
		// Root or a filesystem without enforced modes may still read the file.
		t.Skipf("read failure not reproducible here (warnings=%d)", len(library.Warnings))
	}
	warning := library.Warnings[0]
	if strings.Contains(warning, dir) {
		t.Fatalf("warning leaks absolute path: %q", warning)
	}
	if !strings.Contains(warning, "locked.json") {
		t.Fatalf("warning missing filename: %q", warning)
	}
}

func TestListProfilesSortsNewestFirst(t *testing.T) {
	dir := t.TempDir()
	store := NewProfileStore(dir)

	older := Profile{ID: "a-older", Name: "Older", DeviceID: "D1", UpdatedAt: time.Date(2024, 1, 1, 0, 0, 0, 0, time.UTC)}
	newer := Profile{ID: "z-newer", Name: "Newer", DeviceID: "D2", UpdatedAt: time.Date(2024, 1, 2, 0, 0, 0, 0, time.UTC)}

	for _, profile := range []Profile{older, newer} {
		data, err := json.Marshal(profile)
		if err != nil {
			t.Fatalf("marshal profile: %v", err)
		}
		if err := os.WriteFile(filepath.Join(dir, profile.ID+".json"), data, 0644); err != nil {
			t.Fatalf("write profile: %v", err)
		}
	}

	profiles, err := store.ListProfiles()
	if err != nil {
		t.Fatalf("ListProfiles failed: %v", err)
	}
	if len(profiles) != 2 {
		t.Fatalf("expected 2 profiles, got %d", len(profiles))
	}
	if profiles[0].ID != "z-newer" {
		t.Fatalf("expected newest profile first, got %q", profiles[0].ID)
	}
}

func TestDeleteProfile(t *testing.T) {
	dir := t.TempDir()
	store := NewProfileStore(dir)

	profile := &Profile{Name: "To Delete", DeviceID: "D"}
	store.SaveProfile(profile)

	err := store.DeleteProfile(profile.ID)
	if err != nil {
		t.Fatalf("DeleteProfile failed: %v", err)
	}

	// Should no longer exist
	_, err = store.GetProfile(profile.ID)
	if err == nil {
		t.Fatal("expected error getting deleted profile")
	}

	profiles, _ := store.ListProfiles()
	if len(profiles) != 0 {
		t.Fatalf("expected 0 profiles after delete, got %d", len(profiles))
	}
}

func TestDeleteProfileNotFound(t *testing.T) {
	dir := t.TempDir()
	store := NewProfileStore(dir)

	err := store.DeleteProfile("nonexistent")
	if err == nil {
		t.Fatal("expected error deleting nonexistent profile")
	}
}

func TestGetProfileNotFound(t *testing.T) {
	dir := t.TempDir()
	store := NewProfileStore(dir)

	_, err := store.GetProfile("nonexistent")
	if err == nil {
		t.Fatal("expected error for nonexistent profile")
	}
}

func TestSaveProfileCreatesDirectory(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "nested", "dir")
	store := NewProfileStore(dir)

	profile := &Profile{Name: "Test", DeviceID: "D"}
	err := store.SaveProfile(profile)
	if err != nil {
		t.Fatalf("SaveProfile failed: %v", err)
	}

	// Directory should have been created
	if _, err := os.Stat(dir); os.IsNotExist(err) {
		t.Fatal("expected directory to be created")
	}
}

func TestListProfilesPreservesLegacyJSONEmptyShapes(t *testing.T) {
	for _, scenario := range []struct {
		name, want string
		readError  bool
	}{
		{name: "missing", want: "[]"},
		{name: "existing empty", want: "null"},
		{name: "all corrupt", want: "null"},
		{name: "read error", want: "null", readError: true},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			dir := t.TempDir()
			switch scenario.name {
			case "missing":
				dir = filepath.Join(dir, "missing")
			case "all corrupt":
				if err := os.WriteFile(filepath.Join(dir, "broken.json"), []byte("not JSON"), 0600); err != nil {
					t.Fatal(err)
				}
			case "read error":
				dir = filepath.Join(dir, "not-a-directory")
				if err := os.WriteFile(dir, []byte("file"), 0600); err != nil {
					t.Fatal(err)
				}
			}
			store := NewProfileStore(dir)
			profiles, err := store.ListProfiles()
			if (err != nil) != scenario.readError {
				t.Fatalf("read error = %v", err)
			}
			encoded, err := json.Marshal(profiles)
			if err != nil || string(encoded) != scenario.want {
				t.Fatalf("legacy list JSON = %s, want %s (err %v)", encoded, scenario.want, err)
			}
			if !scenario.readError {
				library, err := store.ReadProfileLibrary()
				if err != nil || library.Profiles == nil || library.Warnings == nil {
					t.Fatalf("GUI read does not normalize arrays: %+v, %v", library, err)
				}
				if scenario.name == "all corrupt" && len(library.Warnings) != 1 {
					t.Fatalf("missing GUI diagnostic: %+v", library)
				}
			}
		})
	}
}
