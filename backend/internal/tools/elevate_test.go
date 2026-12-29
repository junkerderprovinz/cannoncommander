//go:build desktop

package tools

import (
	"net/http"
	"runtime"
	"testing"

	"github.com/junkerderprovinz/cannoncommander/backend/pkg/desktop"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/elevate"
)

type window struct{ desktop.App }

// asked runs the helper with administrator rights in this process and counts
// how often it started.
func asked(t *testing.T) *int {
	t.Helper()
	n := new(int)
	t.Cleanup(elevate.InProcess(func() { *n++ }))
	desktop.Use(window{}, desktop.Options{})
	t.Cleanup(func() { desktop.Use(nil, desktop.Options{}) })
	return n
}

func TestNamesTradePlacesWithAdministratorRights(t *testing.T) {
	e := newEnv(t)
	n := asked(t)
	e.write("/mnt/user/fotos/a.txt", "a")
	e.write("/mnt/user/fotos/b.txt", "b")
	e.write("/mnt/user/fotos/c.txt", "c")
	var out BatchResult
	req := BatchRequest{
		Paths:   []string{"/mnt/user/fotos/a.txt", "/mnt/user/fotos/b.txt", "/mnt/user/fotos/c.txt"},
		Names:   []string{"b.txt", "a.txt", "C.txt"},
		Elevate: true,
	}
	if code := e.call("anna", "POST", "/fs/rename/batch", req, &out); code != http.StatusOK || !out.Done || out.Undo != "" {
		t.Fatalf("%d %+v", code, out)
	}
	if *n != 1 || e.read("/mnt/user/fotos/a.txt") != "b" || e.read("/mnt/user/fotos/b.txt") != "a" || e.read("/mnt/user/fotos/C.txt") != "c" {
		t.Fatalf("the helper ran %d times", *n)
	}
}

func TestAShortcutIsMadeWithAdministratorRights(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("shortcut files belong to Windows")
	}
	e := newEnv(t)
	n := asked(t)
	e.write("/mnt/user/fotos/a.txt", "a")
	req := LinkRequest{Target: "/mnt/user/fotos/a.txt", Path: "/mnt/user/backups/a.lnk", Shortcut: true, Elevate: true}
	if code := e.call("anna", "POST", "/fs/link", req, nil); code != http.StatusCreated || *n != 1 || !e.exists(req.Path) {
		t.Fatalf("%d after %d runs of the helper", code, *n)
	}
}
