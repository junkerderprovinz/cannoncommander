package shortcut

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// windowsReads is what Windows finds under property in the shortcut at p.
func windowsReads(t *testing.T, p, property string) string {
	t.Helper()
	script := "[Console]::OutputEncoding = [Text.Encoding]::UTF8; (New-Object -ComObject WScript.Shell).CreateShortcut($env:CC_LNK)." + property
	cmd := exec.Command("powershell", "-NoProfile", "-NonInteractive", "-Command", script)
	cmd.Env = append(os.Environ(), "CC_LNK="+p)
	out, err := cmd.Output()
	if err != nil {
		t.Skipf("PowerShell cannot read shortcuts here: %v", err)
	}
	return strings.TrimSpace(string(out))
}

func TestAWrittenShortcutStartsAProgramInItsFolder(t *testing.T) {
	dir := t.TempDir()
	target := filepath.Join(dir, "Grüße.exe")
	if err := os.WriteFile(target, nil, 0o644); err != nil {
		t.Fatal(err)
	}
	p := filepath.Join(dir, "Grüße.lnk")
	if err := Write(p, target, false); err != nil {
		t.Fatal(err)
	}
	if got := windowsReads(t, p, "WorkingDirectory"); !strings.EqualFold(got, dir) {
		t.Errorf("starts in %q, want %q", got, dir)
	}
	if got := windowsReads(t, p, "TargetPath"); !strings.EqualFold(got, target) {
		t.Errorf("starts %q, want %q", got, target)
	}
}

func TestWindowsFindsTheTargetOfAWrittenShortcut(t *testing.T) {
	dir := t.TempDir()
	target := filepath.Join(dir, "Grüße")
	if err := os.Mkdir(target, 0o755); err != nil {
		t.Fatal(err)
	}
	p := filepath.Join(dir, "Grüße - Verknüpfung.lnk")
	if err := Write(p, target, true); err != nil {
		t.Fatal(err)
	}
	if got := windowsReads(t, p, "TargetPath"); !strings.EqualFold(got, target) {
		t.Errorf("Windows reads %q, want %q", got, target)
	}
}
