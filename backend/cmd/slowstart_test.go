package cmd

import (
	"strings"
	"testing"
	"time"
)

func hangForever(release chan struct{}) { <-release }

func TestSlowStartReportsWhereItWaits(t *testing.T) {
	release := make(chan struct{})
	defer close(release)
	go hangForever(release)

	got := make(chan string, 1)
	stop := watchStart(20*time.Millisecond, func(s string) { got <- s })
	defer stop()

	select {
	case s := <-got:
		if !strings.Contains(s, "hangForever") {
			t.Fatalf("report does not name the waiting function:\n%s", s)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("no report for a slow start")
	}
}

func TestQuickStartReportsNothing(t *testing.T) {
	got := make(chan string, 1)
	watchStart(50*time.Millisecond, func(s string) { got <- s })()

	select {
	case s := <-got:
		t.Fatalf("a start that finished in time was reported:\n%s", s)
	case <-time.After(150 * time.Millisecond):
	}
}
