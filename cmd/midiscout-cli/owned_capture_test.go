package main

import (
	"testing"
	"time"
)

func TestWaitForOwnedCaptureCompletionAndDuration(t *testing.T) {
	for _, duration := range []time.Duration{0, time.Hour} {
		done := make(chan struct{})
		close(done)
		returned := make(chan struct{})
		go func() { waitForOwnedCapture(done, duration); close(returned) }()
		select {
		case <-returned:
		case <-time.After(time.Second):
			t.Fatal("completion did not stop waiting")
		}
	}
	returned := make(chan struct{})
	go func() { waitForOwnedCapture(make(chan struct{}), time.Millisecond); close(returned) }()
	select {
	case <-returned:
	case <-time.After(time.Second):
		t.Fatal("duration did not stop waiting")
	}
}
