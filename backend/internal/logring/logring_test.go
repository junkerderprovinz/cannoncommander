package logring

import (
	"fmt"
	"os"
	"strings"
	"testing"
	"time"
)

func TestARingKeepsTheNewestWholeLines(t *testing.T) {
	r := New(64)
	for i := range 20 {
		fmt.Fprintf(r, "line %02d\n", i)
	}
	got := r.String()
	if !strings.HasSuffix(got, "line 19\n") {
		t.Fatalf("the newest line is missing: %q", got)
	}
	if !strings.HasPrefix(got, "line ") || len(got) > 64 {
		t.Fatalf("the ring does not start on a whole line or holds too much: %q", got)
	}
	if strings.Contains(got, "line 00") {
		t.Fatalf("the oldest line is still there: %q", got)
	}
}

func TestARingThatHasNotGoneRoundHoldsEverything(t *testing.T) {
	r := New(64)
	fmt.Fprint(r, "one\ntwo\n")
	if got := r.String(); got != "one\ntwo\n" {
		t.Fatalf("got %q", got)
	}
}

func TestAWriteLargerThanTheRingKeepsItsEnd(t *testing.T) {
	r := New(8)
	fmt.Fprint(r, "aaaaaaaa\nbbbbbbb\n")
	if got := r.String(); !strings.HasSuffix("bbbbbbb\n", got) {
		t.Fatalf("got %q", got)
	}
}

func TestWhatGoesToStdoutWhileOpeningReachesTheRing(t *testing.T) {
	r := New(1024)
	var out *os.File
	if err := r.Open(func() error { out = os.Stdout; return nil }); err != nil {
		t.Fatal(err)
	}
	if out == os.Stdout {
		t.Fatal("os.Stdout was not put back")
	}
	fmt.Fprintln(out, "hello ring")
	deadline := time.Now().Add(2 * time.Second)
	for !strings.Contains(r.String(), "hello ring") {
		if time.Now().After(deadline) {
			t.Fatalf("the line did not arrive: %q", r.String())
		}
		time.Sleep(10 * time.Millisecond)
	}
}
