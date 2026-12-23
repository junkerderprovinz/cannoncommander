package ccfs

import (
	"errors"
	"io/fs"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"strings"
)

// Behind names the places on this server that p, a path below a mounted remote,
// leads to. It fails when it cannot tell.
type Behind func(p string) ([]string, error)

// mounted is a mounted remote that opens folders of this server.
type mounted struct {
	places Behind
	settle func(p string) error
}

// maxMounts ends a circle of remotes that lead into each other.
const maxMounts = 8

// SetBehind tells where the remote mounted at the folder mount leads on this
// server, nil for a remote that is somewhere else or gone. rclone follows links
// itself, so the paths below its mount do not show them. settle waits until a
// file written below the mount has reached its place.
func (r *Resolver) SetBehind(mount string, to Behind, settle func(p string) error) {
	r.update(func(cur *sourceSet) *sourceSet {
		next := *cur
		next.behind = map[string]mounted{}
		maps.Copy(next.behind, cur.behind)
		if to == nil {
			delete(next.behind, mount)
		} else {
			next.behind[mount] = mounted{to, settle}
		}
		return &next
	})
}

// LeadsBack reports whether real on disk lies in the mount of a remote that
// opens a folder of this server, or holds one.
func (r *Resolver) LeadsBack(real string) bool {
	for mount := range r.current().behind {
		if inside(mount, real) || inside(real, mount) {
			return true
		}
	}
	return false
}

// CheckBehind refuses the file real on a mounted remote when it is one of the
// app's own on this server, by the same rules as Check.
func (r *Resolver) CheckBehind(real string, perm Perm) error {
	return r.checkBehind(real, perm, 0)
}

func (r *Resolver) checkBehind(real string, perm Perm, depth int) error {
	for mount, m := range r.current().behind {
		if !inside(mount, real) {
			continue
		}
		places, err := m.places(relTo(mount, real))
		if err != nil {
			return err
		}
		for _, p := range places {
			if err := r.checkPlace(p, perm, depth); err != nil {
				return err
			}
		}
	}
	return nil
}

func (r *Resolver) checkPlace(p string, perm Perm, depth int) error {
	real, err := followed(p)
	if err != nil {
		return err
	}
	cur := r.current()
	paths := cur.placesOf([]string{real})
	if inData(real, cur.data) || slices.ContainsFunc(paths, r.isClosed) {
		if perm&writePerms != 0 {
			return ErrForbidden
		}
		return ErrNotFound
	}
	if perm&writePerms != 0 && (cur.held.has(real, onDisk) || slices.ContainsFunc(paths, r.isHeld)) {
		return ErrReadOnly
	}
	if depth == maxMounts {
		return ErrForbidden
	}
	return r.checkBehind(real, perm, depth+1)
}

// relTo is real below mount with slashes, "" for mount itself.
func relTo(mount, real string) string {
	return strings.TrimPrefix(filepath.ToSlash(strings.TrimPrefix(real, mount)), "/")
}

// Settle waits until the file real, once written and closed, has reached its
// place. On a mounted remote rclone keeps it for some seconds and then writes it
// to wherever its path leads by then.
func (r *Resolver) Settle(real string) error {
	for mount, m := range r.current().behind {
		if inside(mount, real) {
			return m.settle(relTo(mount, real))
		}
	}
	return nil
}

// Place gives the finished part file its name. Writing it took a while, and on a
// mounted remote the folder may have become a link to somewhere else.
func (r *Resolver) Place(part, real string) error {
	err := r.CheckBehind(real, Create|Modify)
	if err == nil {
		err = r.Settle(part)
	}
	if err == nil {
		err = r.CheckBehind(real, Create|Modify)
	}
	if err != nil {
		return err
	}
	return os.Rename(part, real)
}

// RemoveAll is os.RemoveAll, which on a mounted remote would go through links
// into the app's own files.
func (r *Resolver) RemoveAll(real string) error {
	if !r.LeadsBack(real) {
		return os.RemoveAll(real)
	}
	var found []string
	err := filepath.WalkDir(real, func(p string, _ fs.DirEntry, err error) error {
		if err == nil {
			err = r.CheckBehind(p, Delete)
		}
		found = append(found, p)
		return err
	})
	if errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	for _, p := range slices.Backward(found) {
		if err := os.Remove(p); err != nil && !errors.Is(err, fs.ErrNotExist) {
			return err
		}
	}
	return nil
}
