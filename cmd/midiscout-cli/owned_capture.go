package main

import (
	"os"
	"os/signal"
	"syscall"
	"time"
)

// Wait resources belong to this command invocation, including early completion.
func waitForOwnedCapture(done <-chan struct{}, duration time.Duration) {
	signals := make(chan os.Signal, 1)
	signal.Notify(signals, syscall.SIGINT, syscall.SIGTERM)
	defer signal.Stop(signals)
	var deadline <-chan time.Time
	if duration > 0 {
		timer := time.NewTimer(duration)
		defer timer.Stop()
		deadline = timer.C
	}
	select {
	case <-signals:
	case <-done:
	case <-deadline:
	}
}
