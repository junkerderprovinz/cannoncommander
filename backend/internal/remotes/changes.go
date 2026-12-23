package remotes

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/gtsteffaniak/go-logger/logger"
	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/system"
)

// Create adds a remote and mounts it.
func (s *Service) Create(ctx context.Context, in Input) (Remote, error) {
	return s.create(ctx, in, true)
}

// create adds a remote, mounted right away or left for later.
func (s *Service) create(ctx context.Context, in Input, mount bool) (Remote, error) {
	if err := s.ready(ctx, readyWait); err != nil {
		return Remote{}, err
	}
	ctx, cancel := detached(ctx)
	defer cancel()
	s.mu.Lock()
	defer s.mu.Unlock()

	name := strings.TrimSpace(in.Name)
	if err := s.checkName(name); err != nil {
		return Remote{}, err
	}
	rows, err := s.db.all(ctx)
	if err != nil {
		return Remote{}, err
	}
	if slices.ContainsFunc(rows, func(r row) bool { return r.Name == name }) {
		return Remote{}, v1.Errorf(http.StatusConflict, "there is already a remote called "+name)
	}
	p, err := s.provider(ctx, in.Type)
	if err != nil {
		return Remote{}, err
	}
	r := row{Name: name, Type: in.Type, Mount: strings.TrimSpace(in.Mount), MountOnStart: mount}
	if in.Path != nil {
		r.Path = strings.TrimSpace(*in.Path)
	}
	if r.Mount == "" {
		r.Mount = filepath.Join(s.cfg.Root, name)
	}
	r.Mount = filepath.Clean(r.Mount)
	if err := s.checkMount(r.Mount, "", rows); err != nil {
		return Remote{}, err
	}
	set, _, token, picked, err := s.params(ctx, p, in.Params, nil)
	if err != nil {
		return Remote{}, err
	}
	if err := s.checkFolder(ctx, r.Type, r.Path, set); err != nil {
		return Remote{}, err
	}
	if err := s.createSection(ctx, name, r.Type, set, token, withSetupAnswers(r.Type, picked)); err != nil {
		s.forget(name)
		return Remote{}, asked(err)
	}
	if err := s.db.insert(ctx, r); err != nil {
		s.forget(name)
		return Remote{}, err
	}
	if mount {
		if err := s.mountRow(ctx, r, append(rows, r)); err != nil {
			logger.Errorf("remotes: mount %s on %s: %v", name, r.Mount, err)
		}
	}
	s.refreshLabels(ctx)
	return s.Get(ctx, name, true)
}

// Update changes a remote. A mounted remote is unmounted for the change
// and mounted again afterwards.
func (s *Service) Update(ctx context.Context, name string, in Input) (Remote, error) {
	if err := s.ready(ctx, readyWait); err != nil {
		return Remote{}, err
	}
	ctx, cancel := detached(ctx)
	defer cancel()
	s.mu.Lock()
	defer s.mu.Unlock()

	old, err := s.row(ctx, name)
	if err != nil {
		return Remote{}, err
	}
	if in.Type != "" && in.Type != old.Type {
		return Remote{}, v1.Errorf(http.StatusBadRequest, "the type of a remote stays, add a new remote for another type")
	}
	next := old
	if n := strings.TrimSpace(in.Name); n != "" && n != name {
		if err := s.checkName(n); err != nil {
			return Remote{}, err
		}
		_, taken, err := s.db.get(ctx, n)
		if err != nil {
			return Remote{}, err
		}
		if taken {
			return Remote{}, v1.Errorf(http.StatusConflict, "there is already a remote called "+n)
		}
		next.Name = n
	}
	if in.Path != nil {
		next.Path = strings.TrimSpace(*in.Path)
	}
	if m := strings.TrimSpace(in.Mount); m != "" {
		next.Mount = filepath.Clean(m)
	}
	rows, err := s.db.all(ctx)
	if err != nil {
		return Remote{}, err
	}
	if err := s.checkMount(next.Mount, name, rows); err != nil {
		return Remote{}, err
	}
	p, err := s.provider(ctx, old.Type)
	if err != nil {
		return Remote{}, err
	}
	stored, err := s.section(ctx, name)
	if err != nil {
		return Remote{}, err
	}
	set, unset, token, picked, err := s.params(ctx, p, in.Params, stored)
	if err != nil {
		return Remote{}, err
	}
	full := maps.Clone(stored)
	delete(full, "type")
	for _, k := range unset {
		delete(full, k)
	}
	maps.Copy(full, set)
	if err := s.checkFolder(ctx, next.Type, next.Path, full); err != nil {
		return Remote{}, err
	}
	picked = withSetupAnswers(old.Type, picked)
	if token == "" {
		token = stored["token"]
	}

	wasMounted := s.mountedPoints(ctx)[old.Mount]
	if wasMounted {
		if err := s.unmountRow(ctx, old); err != nil {
			return Remote{}, err
		}
	}
	if next.Name != name {
		if err := s.createSection(ctx, next.Name, next.Type, full, token, picked); err != nil {
			s.forget(next.Name)
			return Remote{}, asked(err)
		}
		s.forget(name)
	} else if err := s.updateSection(ctx, name, set, unset, token, picked); err != nil {
		return Remote{}, asked(err)
	}
	if err := s.db.replace(ctx, name, next); err != nil {
		return Remote{}, err
	}
	s.noteError(name, nil)
	if next.Mount != old.Mount {
		_ = os.Remove(old.Mount)
	}
	if wasMounted {
		if err := s.mountRow(ctx, next, rows); err != nil {
			logger.Errorf("remotes: mount %s on %s: %v", next.Name, next.Mount, err)
		}
	}
	s.refreshLabels(ctx)
	return s.Get(ctx, next.Name, true)
}

// Delete unmounts a remote and forgets it with its credentials. The files
// at the remote stay where they are.
func (s *Service) Delete(ctx context.Context, name string) error {
	if err := s.ready(ctx, readyWait); err != nil {
		return err
	}
	ctx, cancel := detached(ctx)
	defer cancel()
	s.mu.Lock()
	defer s.mu.Unlock()
	r, err := s.row(ctx, name)
	if err != nil {
		return err
	}
	if s.mountedPoints(ctx)[r.Mount] {
		if err := s.unmountRow(ctx, r); err != nil {
			return err
		}
	}
	if err := s.rc.call(ctx, "config/delete", map[string]string{"name": name}, nil); err != nil {
		return err
	}
	if err := s.db.remove(ctx, name); err != nil {
		return err
	}
	s.noteError(name, nil)
	// Only an empty folder goes, so files someone put there stay.
	_ = os.Remove(r.Mount)
	s.refreshLabels(ctx)
	return nil
}

// Mount mounts a remote and keeps it mounted across restarts.
func (s *Service) Mount(ctx context.Context, name string) (Remote, error) {
	if err := s.ready(ctx, readyWait); err != nil {
		return Remote{}, err
	}
	ctx, cancel := detached(ctx)
	defer cancel()
	s.mu.Lock()
	defer s.mu.Unlock()
	r, err := s.row(ctx, name)
	if err != nil {
		return Remote{}, err
	}
	if !s.mountedPoints(ctx)[r.Mount] {
		rows, err := s.db.all(ctx)
		if err != nil {
			return Remote{}, err
		}
		if err := s.mountRow(ctx, r, rows); err != nil {
			refused := v1.Errorf(http.StatusConflict, "could not mount "+name+": "+mountMessage(err))
			refused.Code, refused.Params = v1.CodeOf(err)
			return Remote{}, refused
		}
	}
	if err := s.db.setMountOnStart(ctx, name, true); err != nil {
		return Remote{}, err
	}
	return s.Get(ctx, name, true)
}

// Unmount unmounts a remote and leaves it unmounted across restarts.
func (s *Service) Unmount(ctx context.Context, name string) (Remote, error) {
	if err := s.ready(ctx, readyWait); err != nil {
		return Remote{}, err
	}
	ctx, cancel := detached(ctx)
	defer cancel()
	s.mu.Lock()
	defer s.mu.Unlock()
	r, err := s.row(ctx, name)
	if err != nil {
		return Remote{}, err
	}
	if s.mountedPoints(ctx)[r.Mount] {
		if err := s.unmountRow(ctx, r); err != nil {
			return Remote{}, err
		}
	}
	if err := s.db.setMountOnStart(ctx, name, false); err != nil {
		return Remote{}, err
	}
	s.noteError(name, nil)
	return s.Get(ctx, name, true)
}

// asked turns a question of rclone's setup into an answer the interface
// knows to meet with a test, which shows the question.
func asked(err error) error {
	if q, ok := errors.AsType[errAsks](err); ok {
		return v1.Coded(http.StatusConflict, "setupQuestion", "rclone's setup asks "+q.q.Name+" first, test the remote to answer it")
	}
	return err
}

func mountMessage(err error) string {
	var rc *rcError
	if errors.As(err, &rc) {
		return rc.Msg
	}
	return err.Error()
}

// cacheShare splits the cache cap over the remotes that are meant to be
// mounted, in MiB. rclone caps each mount on its own.
func cacheShare(gb int, rows []row) int {
	n := 0
	for _, r := range rows {
		if r.MountOnStart {
			n++
		}
	}
	return gb * 1024 / max(n, 1)
}

func (s *Service) mountRow(ctx context.Context, r row, rows []row) error {
	err := s.mountOn(ctx, r, rows)
	s.noteError(r.Name, err)
	return err
}

func (s *Service) mountOn(ctx context.Context, r row, rows []row) error {
	clearStale(r.Mount)
	params, err := s.section(ctx, r.Name)
	if err != nil {
		return err
	}
	if err = s.checkFolder(ctx, r.Type, r.Path, params); err != nil {
		return err
	}
	if err := s.pinSaved(ctx, r.Name); err != nil {
		return err
	}
	if err := os.MkdirAll(r.Mount, 0o777); err != nil {
		return err
	}
	if entries, err := os.ReadDir(r.Mount); err != nil {
		return err
	} else if len(entries) > 0 {
		return v1.Coded(http.StatusConflict, "mountNotEmpty", r.Mount+" is not empty, rclone mounts on an empty folder only").With("path", r.Mount)
	}
	m, err := s.mounting(ctx)
	if err != nil {
		return err
	}
	to, err := s.behind(ctx, r.Type, params, 0)
	if err != nil {
		return err
	}
	vfs := map[string]any{"CacheMode": m.Cache}
	if m.Cache != system.CacheOff {
		vfs["CacheMaxSize"] = fmt.Sprintf("%dM", cacheShare(m.CacheSize, rows))
	}
	in := map[string]any{"fs": r.fs(), "mountPoint": r.Mount, "vfsOpt": vfs, "mountOpt": map[string]any{"VolumeName": r.Name}}
	if to != nil {
		// A name in another Unicode form would reach a file that was not checked.
		in["_config"] = map[string]any{"NoUnicodeNormalization": true}
		s.fs.SetBehind(r.Mount, func(p string) ([]string, error) { return to(below(r.Path, p)) }, func(p string) error { return s.settle(r, p) })
	}
	if err := s.rc.call(ctx, "mount/mount", in, nil); err != nil {
		s.fs.SetBehind(r.Mount, nil, nil)
		return err
	}
	return nil
}

// settle waits until rclone has written the closed file p of the mounted remote r
// to its folder, which it would otherwise put off for some seconds.
func (s *Service) settle(r row, p string) error {
	info, err := os.Stat(filepath.Join(r.Mount, filepath.FromSlash(p)))
	if err != nil {
		return err
	}
	ctx := context.Background()
	pushed := -1
	began := time.Now()
	for wait := time.Millisecond; ; wait = min(2*wait, 100*time.Millisecond) {
		up, err := s.pending(ctx, r, p)
		switch {
		case err != nil:
			return err
		case up == nil:
			var st struct {
				Item *struct{ Size int64 } `json:"item"`
			}
			if err := s.rc.call(ctx, "operations/stat", map[string]string{"fs": r.fs(), "remote": p}, &st); err != nil {
				return err
			}
			if st.Item != nil && st.Item.Size == info.Size() {
				return nil
			}
			// rclone queues the file a moment after it was closed.
			if time.Since(began) > 10*time.Second {
				return errNotWritten
			}
		case up.Uploading:
		case pushed < 0:
			// It may be gone from the queue by now, which the next look shows.
			_ = s.rc.call(ctx, "vfs/queue-set-expiry", map[string]any{"fs": r.fs(), "id": up.ID, "expiry": -1}, nil)
			pushed = up.Tries
		case up.Tries > pushed:
			return errNotWritten
		}
		time.Sleep(wait)
	}
}

var errNotWritten = v1.Coded(http.StatusInternalServerError, "remoteNotWritten", "rclone could not write the file to the folder of the remote")

// upload is a file rclone has yet to write to a remote.
type upload struct {
	Name      string `json:"name"`
	ID        int    `json:"id"`
	Tries     int    `json:"tries"`
	Uploading bool   `json:"uploading"`
}

// pending finds p among the files rclone has yet to write to r.
func (s *Service) pending(ctx context.Context, r row, p string) (*upload, error) {
	var out struct {
		Queue []upload `json:"queue"`
	}
	if err := s.rc.call(ctx, "vfs/queue", map[string]string{"fs": r.fs()}, &out); err != nil {
		return nil, err
	}
	for _, up := range out.Queue {
		if up.Name == p {
			return &up, nil
		}
	}
	return nil, nil
}

func (s *Service) unmountRow(ctx context.Context, r row) error {
	if err := s.rc.call(ctx, "mount/unmount", map[string]string{"mountPoint": r.Mount}, nil); err != nil {
		return v1.Errorf(http.StatusConflict, "could not unmount "+r.Name+", a program may still have files open there: "+mountMessage(err))
	}
	s.fs.SetBehind(r.Mount, nil, nil)
	return nil
}
