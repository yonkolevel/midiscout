package main

import (
	"errors"
	"testing"
)

type ownedSessionFixture struct {
	startErr, enableErr    error
	starts, stops, enables int
	output                 string
}

func (s *ownedSessionFixture) Start() error                    { s.starts++; return s.startErr }
func (s *ownedSessionFixture) Stop()                           { s.stops++ }
func (s *ownedSessionFixture) EnableVirtualDestination() error { s.enables++; return s.enableErr }
func (s *ownedSessionFixture) SpyOnOutput(name string) error {
	s.output = name
	s.enables++
	return s.enableErr
}

func TestCaptureVirtualReleasesPartialAndCompletedSession(t *testing.T) {
	failure := errors.New("fixture failure")
	for _, scenario := range []string{"success", "startup failure", "virtual failure"} {
		t.Run(scenario, func(t *testing.T) {
			session := &ownedSessionFixture{}
			if scenario == "startup failure" {
				session.startErr = failure
			}
			if scenario == "virtual failure" {
				session.enableErr = failure
			}
			waited := false
			err := captureVirtual(session, func() { waited = true })
			if (scenario == "success" && err != nil) || (scenario != "success" && !errors.Is(err, failure)) {
				t.Fatalf("error = %v", err)
			}
			if session.starts != 1 || session.stops != 1 || waited != (scenario == "success") {
				t.Fatalf("session leaked or wait after failure: %+v waited=%v", session, waited)
			}
			if scenario == "startup failure" && session.enables != 0 {
				t.Fatal("enabled after failed startup")
			}
		})
	}
}
