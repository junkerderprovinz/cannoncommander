//go:build !windows

package iteminfo

import (
	"path/filepath"
	"syscall"
	"testing"
	"time"
)

func TestDetectTypeDoesNotWaitForAPipe(t *testing.T) {
	pipe := filepath.Join(t.TempDir(), "control")
	if err := syscall.Mkfifo(pipe, 0o600); err != nil {
		t.Fatal(err)
	}
	got := make(chan string, 1)
	go func() {
		item := ItemInfo{Name: "control"}
		item.DetectType(pipe, false)
		got <- item.Type
	}()
	select {
	case typ := <-got:
		if typ != "blob" {
			t.Errorf("type of a pipe = %q, want blob", typ)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("still waiting for a writer")
	}
}
