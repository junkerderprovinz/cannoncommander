package ccfs

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/database/users"
)

func programAdmin() *users.User {
	u := &users.User{}
	u.Username = "jdp"
	u.Permissions.Admin = true
	return u
}

func TestTheFoldersOfTheImageCanOnlyBeRead(t *testing.T) {
	root := t.TempDir()
	writeAll(t, root, "usr/bin/rclone", "app/cannoncommander", "app/files/a.txt", "srv/a.txt")
	links := os.Symlink(filepath.Join(root, "usr", "bin"), filepath.Join(root, "srv", "link")) == nil
	r, err := New(nil, Source{Name: "All", Mount: "/", Root: root})
	if err != nil {
		t.Fatal(err)
	}
	r = r.withHeld(held{
		files:   []string{filepath.Join(root, "usr", "bin", "rclone")},
		folders: []string{filepath.Join(root, "usr"), filepath.Join(root, "app")},
		mapped:  []string{filepath.Join(root, "app", "files")},
	})
	u := programAdmin()
	closed := []string{"/usr", "/usr/bin/rclone", "/usr/bin/new", "/app/cannoncommander"}
	if links {
		closed = append(closed, "/srv/link/rclone", "/srv/link/new")
	}
	for _, p := range closed {
		if _, err := r.Reach(u, p, View|Download); err != nil {
			t.Errorf("reading %s: %v", p, err)
		}
		for _, perm := range []Perm{Create, Modify, Delete} {
			if _, err := r.Reach(u, p, perm); !errors.Is(err, ErrReadOnly) {
				t.Errorf("%s with %d: %v", p, perm, err)
			}
		}
	}
	for _, p := range []string{"/srv/a.txt", "/srv/new", "/app/files", "/app/files/a.txt"} {
		if _, err := r.Reach(u, p, Modify); err != nil {
			t.Errorf("%s: %v", p, err)
		}
	}
}

func TestAProgramIsKeptWhileItsFolderStaysOpen(t *testing.T) {
	root := t.TempDir()
	writeAll(t, root, "Downloads/tools/cannoncommander", "Downloads/a.txt")
	roots := []string{root}
	if link := filepath.Join(t.TempDir(), "link"); os.Symlink(root, link) == nil {
		roots = append(roots, link)
	}
	for _, at := range roots {
		r, err := New(nil, Source{Name: "Home", Mount: "/home", Root: at})
		if err != nil {
			t.Fatal(err)
		}
		r = r.WithPrograms([]string{filepath.Join(root, "Downloads", "tools", "cannoncommander")}, nil)
		u := programAdmin()
		if _, err := r.Check(u, "/home/Downloads/tools/cannoncommander", Modify); !errors.Is(err, ErrReadOnly) {
			t.Errorf("the program in %s: %v", at, err)
		}
		for _, p := range []string{"/home/Downloads/a.txt", "/home/Downloads/tools/new"} {
			if _, err := r.Check(u, p, Modify); err != nil {
				t.Errorf("%s in %s: %v", p, at, err)
			}
		}
		dir, err := r.Check(u, "/home/Downloads", View)
		if err != nil {
			t.Fatal(err)
		}
		if err := r.Carry(context.Background(), u, dir, Delete); !errors.Is(err, ErrProtected) {
			t.Errorf("taking the folder in %s away: %v", at, err)
		}
		if err := r.Whole(context.Background(), u, dir, View|Download); err != nil {
			t.Errorf("reading the folder in %s: %v", at, err)
		}
	}
}

func TestProgramsAreFoundOnDisk(t *testing.T) {
	root := t.TempDir()
	writeAll(t, root, "usr/bin/rclone", "app/files/a.txt", "tools/cannoncommander", "srv/a.txt")
	r, err := New(nil)
	if err != nil {
		t.Fatal(err)
	}
	at := func(p string) string { return filepath.Join(root, filepath.FromSlash(p)) }
	r = r.withHeld(held{files: []string{at("tools/cannoncommander")}, folders: []string{at("usr"), at("app")}, mapped: []string{at("app/files")}})
	for _, c := range []struct {
		dir       string
		in, holds bool
	}{
		{"usr", true, true},
		{"usr/bin", true, true},
		{"app", true, true},
		{"app/files", false, false},
		{"tools", false, true},
		{"srv", false, false},
		{"", false, true},
	} {
		if in, holds := r.InImage(at(c.dir)), r.HoldsPrograms(at(c.dir)); in != c.in || holds != c.holds {
			t.Errorf("%q: in %v, holds %v", c.dir, in, holds)
		}
	}
}

func TestMountsInTheImageBelongToTheUser(t *testing.T) {
	const table = `600 500 0:50 / / rw - overlay overlay rw
601 600 0:51 / /proc rw - proc proc rw
602 601 0:51 /sys /proc/sys ro - proc proc rw
603 600 0:52 / /dev rw - tmpfs tmpfs rw
604 603 0:53 / /dev/shm rw - tmpfs shm rw
605 600 8:1 /data /app/files rw - ext4 /dev/sda1 rw
606 600 8:1 /mnt /mnt rw - ext4 /dev/sda1 rw`
	got := mountsIn(table, []string{"/app", "/usr", "/proc", "/dev"})
	if !slices.Equal(got, []string{"/app/files"}) {
		t.Errorf("got %q", got)
	}
}
