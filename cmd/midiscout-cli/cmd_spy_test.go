package main

import (
	"bytes"
	"errors"
	"gitlab.com/gomidi/midi/v2/drivers"
	"testing"
)

func TestSpyCommandReleasesPartialAndCompletedSession(t *testing.T) {
	testCommandReleasesOwnedSession(t, "spy")
}

func TestSpyOutputEnumerationDistinguishesFailureFromEmpty(t *testing.T) {
	failure := errors.New("cannot enumerate outputs")
	for _, enumerationErr := range []error{nil, failure} {
		var stdout bytes.Buffer
		err := writeAvailableOutputs(&stdout, func() ([]drivers.Out, error) { return nil, enumerationErr })
		if enumerationErr != nil {
			if !errors.Is(err, failure) || stdout.Len() != 0 {
				t.Fatalf("failed read became empty success: err=%v stdout=%q", err, &stdout)
			}
		} else if err != nil || stdout.String() != "[]\n" {
			t.Fatalf("empty list changed: err=%v stdout=%q", err, &stdout)
		}
	}
}
