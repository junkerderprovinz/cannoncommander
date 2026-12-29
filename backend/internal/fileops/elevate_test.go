//go:build desktop

package fileops_test

import (
	"net/http"
	"testing"
	"time"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/fileops"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/jobs"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/desktop"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/elevate"
)

type window struct{ desktop.App }

// elevated starts the desktop app's way of going on with administrator
// rights, with the helper in this process. grant runs as the helper starts.
func elevated(t *testing.T, grant ...func()) {
	t.Cleanup(elevate.InProcess(grant...))
	desktop.Use(window{}, desktop.Options{})
	t.Cleanup(func() { desktop.Use(nil, desktop.Options{}) })
}

func (e *env) goOnElevated(j jobs.Job) jobs.Job {
	e.t.Helper()
	if j.State != jobs.Failed || j.Items[0].ErrorCode != "denied" {
		e.t.Fatalf("the job did not fail for lack of rights: %+v", j)
	}
	if code := e.call("anna", "POST", "/jobs/"+j.ID+"/elevate", nil, nil); code != http.StatusOK {
		e.t.Fatalf("elevate: %d", code)
	}
	return e.ended(j.ID)
}

func TestAnElevatedCopyTakesAlongAFolderTheAppCannotList(t *testing.T) {
	e := newEnv(t)
	e.write("/mnt/user/fotos/album/bild.jpg", "bild", time.Time{})
	e.write("/mnt/user/fotos/album/privat/a.jpg", "a", time.Time{})
	elevated(t, unlisted(t, e, "/mnt/user/fotos/album/privat"))
	j := e.wait(e.start("copy", map[string]any{"sources": []string{"/mnt/user/fotos/album"}, "dest": "/mnt/user/backups"}).ID)
	if j = e.goOnElevated(j); j.State != jobs.Done {
		t.Fatalf("ended %s: %+v", j.State, j.Items)
	}
	if e.read("/mnt/user/backups/album/privat/a.jpg") != "a" || e.read("/mnt/user/backups/album/bild.jpg") != "bild" {
		t.Fatal("not copied")
	}
}

func TestAnElevatedCopyTakesAlongASourceTheAppCannotList(t *testing.T) {
	e := newEnv(t)
	e.write("/mnt/user/fotos/privat/a.jpg", "a", time.Time{})
	elevated(t, unlisted(t, e, "/mnt/user/fotos/privat"))
	j := e.wait(e.start("copy", map[string]any{"sources": []string{"/mnt/user/fotos/privat"}, "dest": "/mnt/user/backups"}).ID)
	if j = e.goOnElevated(j); j.State != jobs.Done {
		t.Fatalf("ended %s: %+v", j.State, j.Items)
	}
	if e.read("/mnt/user/backups/privat/a.jpg") != "a" {
		t.Fatal("not copied")
	}
}

func TestAnElevatedCopyKeepsAFolderTheAppCannotListWhereARuleCouldHideSomething(t *testing.T) {
	e := newEnv(t)
	e.rules.hideName("Thumbs.db")
	e.write("/mnt/user/fotos/album/privat/a.jpg", "a", time.Time{})
	elevated(t, unlisted(t, e, "/mnt/user/fotos/album/privat"))
	j := e.wait(e.start("copy", map[string]any{"sources": []string{"/mnt/user/fotos/album"}, "dest": "/mnt/user/backups"}).ID)
	if j = e.goOnElevated(j); j.State != jobs.Failed || j.Items[0].ErrorCode != "protected" {
		t.Fatalf("ended %s: %+v", j.State, j.Items)
	}
	if !e.gone("/mnt/user/backups/album/privat/a.jpg") {
		t.Fatal("copied what the rules could not see")
	}
}

// asked is elevated with a count of how often the helper started.
func asked(t *testing.T) *int {
	t.Helper()
	n := new(int)
	elevated(t, func() { *n++ })
	return n
}

func TestARenameGoesOnWithAdministratorRights(t *testing.T) {
	e := newEnv(t)
	n := asked(t)
	e.write("/mnt/user/fotos/a.jpg", "a", time.Time{})
	var out fileops.Changed
	body := map[string]any{"path": "/mnt/user/fotos/a.jpg", "name": "b.jpg", "elevate": true}
	if code := e.call("anna", "POST", "/fs/rename", body, &out); code != http.StatusOK || out.Path != "/mnt/user/fotos/b.jpg" || out.Undo != "" {
		t.Fatalf("%d %+v", code, out)
	}
	if *n != 1 || e.read("/mnt/user/fotos/b.jpg") != "a" || !e.gone("/mnt/user/fotos/a.jpg") {
		t.Fatalf("the helper ran %d times", *n)
	}
}

func TestAnElevatedRenameKeepsWhatHasTheName(t *testing.T) {
	e := newEnv(t)
	n := asked(t)
	e.write("/mnt/user/fotos/a.jpg", "a", time.Time{})
	e.write("/mnt/user/fotos/b.jpg", "b", time.Time{})
	body := map[string]any{"path": "/mnt/user/fotos/a.jpg", "name": "b.jpg", "elevate": true}
	if code := e.call("anna", "POST", "/fs/rename", body, nil); code != http.StatusConflict || *n != 0 || e.read("/mnt/user/fotos/b.jpg") != "b" {
		t.Fatalf("%d after %d runs of the helper", code, *n)
	}
}

func TestAFolderAndAFileAreMadeWithAdministratorRights(t *testing.T) {
	e := newEnv(t)
	n := asked(t)
	if code := e.call("anna", "POST", "/fs/mkdir", map[string]any{"path": "/mnt/user/fotos/neu", "elevate": true}, nil); code != http.StatusCreated {
		t.Fatalf("mkdir %d", code)
	}
	if code := e.call("anna", "POST", "/fs/touch", map[string]any{"path": "/mnt/user/fotos/neu/leer.txt", "elevate": true}, nil); code != http.StatusCreated {
		t.Fatalf("touch %d", code)
	}
	if *n != 2 || e.read("/mnt/user/fotos/neu/leer.txt") != "" {
		t.Fatalf("the helper ran %d times", *n)
	}
}

func TestTheServerAsksForNoAdministratorRights(t *testing.T) {
	e := newEnv(t)
	e.write("/mnt/user/fotos/a.jpg", "a", time.Time{})
	for route, body := range map[string]map[string]any{
		"/fs/rename": {"path": "/mnt/user/fotos/a.jpg", "name": "b.jpg", "elevate": true},
		"/fs/mkdir":  {"path": "/mnt/user/fotos/neu", "elevate": true},
		"/fs/touch":  {"path": "/mnt/user/fotos/neu.txt", "elevate": true},
	} {
		if code := e.call("anna", "POST", route, body, nil); code != http.StatusConflict {
			t.Errorf("%s: %d", route, code)
		}
	}
	if e.read("/mnt/user/fotos/a.jpg") != "a" || !e.gone("/mnt/user/fotos/neu") || !e.gone("/mnt/user/fotos/neu.txt") {
		t.Fatal("changed all the same")
	}
}
