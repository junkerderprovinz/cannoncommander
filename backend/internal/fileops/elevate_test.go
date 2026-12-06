//go:build desktop

package fileops_test

import (
	"net/http"
	"testing"
	"time"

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
