//go:build desktop

package fsapi

import (
	"net/http"
	"os"
	"path/filepath"
	"testing"

	"github.com/junkerderprovinz/cannoncommander/backend/pkg/elevate"
)

func TestTheEditorSavesWithAdministratorRights(t *testing.T) {
	f := newFixture(t)
	asDesktop(t)
	n := 0
	t.Cleanup(elevate.InProcess(func() { n++ }))
	file := filepath.Join(f.share, "fotos", "hosts")
	if err := os.WriteFile(file, []byte("alt\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	before, err := os.Stat(file)
	if err != nil {
		t.Fatal(err)
	}
	tag := f.get(t, "jdp", "/fs/file", "/mnt/user/fotos/hosts").Header().Get("ETag")
	body := map[string]any{"text": "neu\n", "elevate": true}

	if rec := f.save(t, "jdp", "/mnt/user/fotos/hosts", body, "If-Match", `"other"`); rec.Code != http.StatusPreconditionFailed || n != 0 {
		t.Fatalf("over a change made meanwhile: %d after %d runs of the helper", rec.Code, n)
	}
	rec := f.save(t, "jdp", "/mnt/user/fotos/hosts", body, "If-Match", tag)
	if rec.Code != http.StatusOK || n != 1 {
		t.Fatalf("%d after %d runs of the helper: %s", rec.Code, n, rec.Body)
	}
	got, _ := os.ReadFile(file)
	after, err := os.Stat(file)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != "neu\n" || !os.SameFile(before, after) {
		t.Fatalf("%q in the same file: %v", got, os.SameFile(before, after))
	}
	if rec.Header().Get("ETag") != contentTag(got) {
		t.Fatal("the answer names another content")
	}

	if rec := f.save(t, "jdp", "/mnt/user/fotos/neu.txt", body); rec.Code != http.StatusCreated {
		t.Fatalf("new file: %d %s", rec.Code, rec.Body)
	}
	if got, _ := os.ReadFile(filepath.Join(f.share, "fotos", "neu.txt")); string(got) != "neu\n" {
		t.Fatalf("new file: %q", got)
	}
}

func TestTheServerSavesNothingWithAdministratorRights(t *testing.T) {
	f := newFixture(t)
	file := filepath.Join(f.share, "fotos", "hosts")
	if err := os.WriteFile(file, []byte("alt\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	if rec := f.save(t, "jdp", "/mnt/user/fotos/hosts", map[string]any{"text": "neu\n", "elevate": true}); rec.Code != http.StatusConflict {
		t.Fatalf("got %d", rec.Code)
	}
	if got, _ := os.ReadFile(file); string(got) != "alt\n" {
		t.Fatalf("saved %q", got)
	}
}
