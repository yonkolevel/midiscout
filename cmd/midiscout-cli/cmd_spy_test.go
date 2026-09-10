package main

import (
	"errors"
	"testing"
)

func TestCaptureSpyReleasesPartialAndCompletedSession(t *testing.T) {
	failure := errors.New("fixture failure")
	for _, scenario := range []string{"success", "startup failure", "spy failure"} {
		t.Run(scenario, func(t *testing.T) {
			session := &ownedSessionFixture{}
			if scenario == "startup failure" {
				session.startErr = failure
			}
			if scenario == "spy failure" {
				session.enableErr = failure
			}
			waited := false
			err := captureSpy(session, "fixture output", func() { waited = true })
			if (scenario == "success" && err != nil) || (scenario != "success" && !errors.Is(err, failure)) {
				t.Fatalf("error = %v", err)
			}
			if session.starts != 1 || session.stops != 1 || waited != (scenario == "success") {
				t.Fatalf("session leaked or wait after failure: %+v waited=%v", session, waited)
			}
			if scenario != "startup failure" && session.output != "fixture output" {
				t.Fatal("spy target changed")
			}
		})
	}
}
