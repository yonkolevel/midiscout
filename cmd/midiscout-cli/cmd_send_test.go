package main

import (
	"testing"
)

func TestParseHexBytes_Valid(t *testing.T) {
	result, err := parseHexBytes([]string{"7E", "7F", "09", "01"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	expected := []byte{0x7E, 0x7F, 0x09, 0x01}
	if len(result) != len(expected) {
		t.Fatalf("expected %d bytes, got %d", len(expected), len(result))
	}
	for i, b := range result {
		if b != expected[i] {
			t.Errorf("byte %d: expected 0x%02X, got 0x%02X", i, expected[i], b)
		}
	}
}

func TestParseHexBytes_Lowercase(t *testing.T) {
	result, err := parseHexBytes([]string{"ff", "00", "ab"})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	expected := []byte{0xFF, 0x00, 0xAB}
	if len(result) != len(expected) {
		t.Fatalf("expected %d bytes, got %d", len(expected), len(result))
	}
	for i, b := range result {
		if b != expected[i] {
			t.Errorf("byte %d: expected 0x%02X, got 0x%02X", i, expected[i], b)
		}
	}
}

func TestParseHexBytes_InvalidHex(t *testing.T) {
	_, err := parseHexBytes([]string{"7E", "ZZ", "09"})
	if err == nil {
		t.Error("expected error for invalid hex string 'ZZ'")
	}
}

func TestParseHexBytes_Empty(t *testing.T) {
	result, err := parseHexBytes([]string{})
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if len(result) != 0 {
		t.Errorf("expected empty result, got %d bytes", len(result))
	}
}
