package devices

import (
	"encoding/json"
	"testing"
	"time"
)

func TestProfileUnmarshalEmptyTimestamps(t *testing.T) {
	raw := `{
		"id": "",
		"name": "Push 3",
		"description": "",
		"deviceId": "Ableton Push 3",
		"createdAt": "",
		"updatedAt": "",
		"controls": []
	}`

	var p Profile
	if err := json.Unmarshal([]byte(raw), &p); err != nil {
		t.Fatalf("unmarshal failed: %v", err)
	}

	if !p.CreatedAt.IsZero() {
		t.Errorf("expected zero CreatedAt, got %v", p.CreatedAt)
	}
	if !p.UpdatedAt.IsZero() {
		t.Errorf("expected zero UpdatedAt, got %v", p.UpdatedAt)
	}
	if p.Name != "Push 3" {
		t.Errorf("expected name Push 3, got %q", p.Name)
	}
}

func TestProfileUnmarshalValidTimestamps(t *testing.T) {
	raw := `{
		"id": "abc",
		"name": "Push 3",
		"deviceId": "Ableton Push 3",
		"createdAt": "2026-04-30T12:00:00Z",
		"updatedAt": "2026-04-30T13:00:00Z",
		"controls": []
	}`

	var p Profile
	if err := json.Unmarshal([]byte(raw), &p); err != nil {
		t.Fatalf("unmarshal failed: %v", err)
	}

	want := time.Date(2026, 4, 30, 12, 0, 0, 0, time.UTC)
	if !p.CreatedAt.Equal(want) {
		t.Errorf("CreatedAt = %v, want %v", p.CreatedAt, want)
	}
}

func TestProfileUnmarshalInvalidTimestamp(t *testing.T) {
	raw := `{"name":"x","createdAt":"not-a-time"}`
	var p Profile
	if err := json.Unmarshal([]byte(raw), &p); err == nil {
		t.Fatal("expected error for invalid timestamp")
	}
}
