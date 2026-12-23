package fileops_test

import (
	"path/filepath"
	"testing"
	"time"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/fileops"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/jobs"
)

func TestAProgramTheServerRunsIsNeitherReplacedNorTakenAway(t *testing.T) {
	const program = "/mnt/user/tools/bin/rclone"
	e := newEnvWith(t, func(r *ccfs.Resolver) *ccfs.Resolver {
		src := r.Sources()[0]
		return r.WithPrograms([]string{filepath.Join(src.Root, "tools", "bin", "rclone")}, nil)
	})
	e.write(program, "program", time.Time{})
	e.write("/mnt/user/fotos/rclone", "other", time.Time{})
	e.write("/mnt/user/fotos/bin/rclone", "other", time.Time{})
	for _, op := range []struct {
		kind   string
		params map[string]any
	}{
		{fileops.KindCopy, map[string]any{"sources": []string{"/mnt/user/fotos/rclone"}, "dest": "/mnt/user/tools/bin", "rule": jobs.Replace}},
		{fileops.KindCopy, map[string]any{"sources": []string{"/mnt/user/fotos/bin"}, "dest": "/mnt/user/tools", "rule": jobs.Replace}},
		{fileops.KindMove, map[string]any{"sources": []string{program}, "dest": "/mnt/user/backups"}},
		{fileops.KindMove, map[string]any{"sources": []string{"/mnt/user/tools"}, "dest": "/mnt/user/backups"}},
		{fileops.KindDelete, map[string]any{"paths": []string{"/mnt/user/tools"}}},
	} {
		var j jobs.Job
		if code := e.call("anna", "POST", "/jobs", map[string]any{"kind": op.kind, "params": op.params}, &j); code < 300 {
			e.wait(j.ID)
		}
		if e.gone(program) || e.read(program) != "program" {
			t.Fatalf("%s %v changed the program", op.kind, op.params)
		}
	}
	e.write("/mnt/user/fotos/new", "new", time.Time{})
	e.wait(e.start(fileops.KindCopy, map[string]any{"sources": []string{"/mnt/user/fotos/new"}, "dest": "/mnt/user/tools/bin"}).ID)
	if e.gone("/mnt/user/tools/bin/new") {
		t.Error("the folder of the program is closed")
	}
}
