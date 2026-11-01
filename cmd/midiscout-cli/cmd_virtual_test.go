package main

import (
	"bytes"
	"errors"
	"midiscout/devices"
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

func testCommandReleasesOwnedSession(t *testing.T, kind string) {
	for _, scenario := range []string{"success", "startup failure", "enable failure"} {
		t.Run(scenario, func(t *testing.T) {
			var stdout, stderr bytes.Buffer
			session := &ownedSessionFixture{}
			if scenario == "startup failure" {
				session.startErr = errors.New("fixture startup")
			}
			if scenario == "enable failure" {
				session.enableErr = errors.New("fixture enable")
			}
			args := []string{"--duration", "1ms"}
			if kind == "spy" {
				args = append(args, "fixture output")
			}
			code := runCaptureCommand(kind, args, &stdout, &stderr, func(devices.EventEmitter) captureSession { return session })
			want := 0
			if scenario != "success" {
				want = 1
			}
			if code != want || session.starts != 1 || session.stops != 1 {
				t.Fatalf("code=%d session=%+v stderr=%s", code, session, &stderr)
			}
			enables := 1
			if scenario == "startup failure" {
				enables = 0
			}
			if session.enables != enables {
				t.Fatalf("enables=%d", session.enables)
			}
			if kind == "spy" && enables == 1 && session.output != "fixture output" {
				t.Fatalf("target=%q", session.output)
			}
		})
	}
}

func TestVirtualCommandReleasesPartialAndCompletedSession(t *testing.T) {
	testCommandReleasesOwnedSession(t, "virtual")
}
