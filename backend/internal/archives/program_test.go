package archives

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestFindTakesThePathAndThenTheInstalledPrograms(t *testing.T) {
	dir := t.TempDir()
	exe := filepath.Join(dir, "7z")
	if runtime.GOOS == "windows" {
		exe += ".exe"
	}
	if err := os.WriteFile(exe, []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	old := installed
	t.Cleanup(func() { installed = old })
	installed = func(n string) string {
		if n == "7z" {
			return exe
		}
		return ""
	}
	t.Setenv("PATH", t.TempDir())
	if got := Find("7zz", "7z"); got != exe {
		t.Errorf("Find = %q, want the installed %q", got, exe)
	}
	if got := Find("rar"); got != "" {
		t.Errorf("Find(rar) = %q without any rar", got)
	}
	t.Setenv("PATH", dir)
	if got := Find("7zz", "7z"); got == "" {
		t.Error("the program on the PATH is not found")
	}
}

func TestSevenZipFollowsCC7ZZSetWhileRunning(t *testing.T) {
	want := filepath.Join(t.TempDir(), "7za")
	t.Setenv("CC_7ZZ", want)
	if got := SevenZip(); got != want {
		t.Errorf("SevenZip = %q, want %q from CC_7ZZ", got, want)
	}
}

func TestMemoryLimitReadsTheLimitOfTheContainer(t *testing.T) {
	for content, want := range map[string]int64{"3221225472\n": 3221225472, "max\n": 0} {
		file := filepath.Join(t.TempDir(), "memory.max")
		if err := os.WriteFile(file, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
		if got := memoryLimit(file); got != want {
			t.Errorf("%q reads as %d", content, got)
		}
	}
	if got := memoryLimit(filepath.Join(t.TempDir(), "missing")); got != 0 {
		t.Errorf("without the file the limit is %d", got)
	}
}
