package remotes

import (
	"context"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

func TestADaemonThatExitsBeforeItAnswersIsReported(t *testing.T) {
	// go knows no rcd and exits at once.
	binary, err := exec.LookPath("go")
	if err != nil {
		t.Skip("needs go in the path")
	}
	base := t.TempDir()
	cfg := Config{Binary: binary, Dir: filepath.Join(base, "rclone"), Socket: filepath.Join(base, "run", "rc.sock")}
	d := newDaemon(cfg, socketClient(cfg.Socket))
	done := make(chan error, 1)
	go func() { done <- d.once(context.Background(), true) }()
	select {
	case err := <-done:
		if err == nil {
			t.Error("the exit was not reported")
		}
	case <-time.After(20 * time.Second):
		t.Fatal("once still waits for a process that is gone")
	}
}
