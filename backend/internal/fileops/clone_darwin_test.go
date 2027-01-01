package fileops_test

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/fileops"
)

func TestACloneHoldsTheSameBytes(t *testing.T) {
	dir := t.TempDir()
	film, part := filepath.Join(dir, "film.mkv"), filepath.Join(dir, ".film.mkv.cc-part")
	if err := os.WriteFile(film, []byte("film"), 0o644); err != nil {
		t.Fatal(err)
	}
	in, err := os.Open(film)
	if err != nil {
		t.Fatal(err)
	}
	defer in.Close()

	if err := fileops.CloneFile(in, part); err != nil {
		t.Fatal(err)
	}
	if b, err := os.ReadFile(part); err != nil || string(b) != "film" {
		t.Errorf("%q, %v", b, err)
	}
	if err := fileops.CloneFile(in, part); err == nil {
		t.Error("a clone wrote over a file")
	}
}
