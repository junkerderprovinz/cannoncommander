package ccfs

import (
	"context"
	"errors"
	"os"
	"path"
	"path/filepath"
	"testing"
)

// withRemoteOn has the app's data in config, a program in tools and a remote on docs.
// The mount holds the same names as docs, as rclone would show them.
func withRemoteOn(t *testing.T, links map[string]string, shown ...string) (*Resolver, string) {
	t.Helper()
	root := t.TempDir()
	writeAll(t, root, "config/main.sqlite", "config/rclone/rclone.conf", "tools/ffmpeg", "docs/a.txt", "docs/sub/b.txt", "other/c.txt", "remotes/r/a.txt")
	for name, to := range links {
		if err := os.Symlink(filepath.Join(root, filepath.FromSlash(to)), filepath.Join(root, "docs", filepath.FromSlash(name))); err != nil {
			t.Skip("needs symlinks")
		}
	}
	for _, name := range shown {
		writeAll(t, root, path.Join("remotes/r", name))
	}
	r, err := New(nil, Source{Name: "Remotes", Mount: "/remotes", Root: filepath.Join(root, "remotes")})
	if err != nil {
		t.Fatal(err)
	}
	r = r.WithDataFolder(filepath.Join(root, "config")).WithPrograms([]string{filepath.Join(root, "tools", "ffmpeg")}, nil)
	r.SetBehind(filepath.Join(root, "remotes", "r"), func(p string) ([]string, error) {
		return []string{filepath.Join(root, "docs", filepath.FromSlash(p))}, nil
	}, func(string) error { return nil })
	return r, root
}

func TestALinkBehindARemoteDoesNotReachTheData(t *testing.T) {
	r, _ := withRemoteOn(t, map[string]string{"cfg": "config", "sub/db": "config/main.sqlite", "tools": "tools", "far": "other"})
	u := programAdmin()
	for p, want := range map[string][2]error{
		"/remotes/r/cfg":                    {ErrNotFound, ErrForbidden},
		"/remotes/r/cfg/rclone/rclone.conf": {ErrNotFound, ErrForbidden},
		"/remotes/r/cfg/new":                {ErrNotFound, ErrForbidden},
		"/remotes/r/sub/db":                 {ErrNotFound, ErrForbidden},
		"/remotes/r/tools/ffmpeg":           {nil, ErrReadOnly},
		"/remotes/r/tools/new":              {nil, nil},
		"/remotes/r/far/c.txt":              {nil, nil},
		"/remotes/r/sub/b.txt":              {nil, nil},
		"/remotes/r":                        {nil, nil},
	} {
		for i, perm := range []Perm{View | Download, Create | Modify | Delete} {
			if _, err := r.Check(u, p, perm); !errors.Is(err, want[i]) {
				t.Errorf("%s with %d: %v", p, perm, err)
			}
		}
	}
}

func TestAFolderSwappedForALinkIsNoticed(t *testing.T) {
	r, root := withRemoteOn(t, map[string]string{"cfg": "config"})
	u := programAdmin()
	if err := os.Rename(filepath.Join(root, "docs"), filepath.Join(root, "was")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(root, "config"), filepath.Join(root, "docs")); err != nil {
		t.Fatal(err)
	}
	if _, err := r.Check(u, "/remotes/r/main.sqlite", View); !errors.Is(err, ErrNotFound) {
		t.Errorf("reading: %v", err)
	}
	real := filepath.Join(root, "remotes", "r", "main.sqlite")
	writeAll(t, root, "remotes/r/.main.sqlite.cc-part")
	if err := r.Place(filepath.Join(filepath.Dir(real), ".main.sqlite.cc-part"), real); !errors.Is(err, ErrForbidden) {
		t.Errorf("naming a finished file: %v", err)
	}
}

func TestAFinishedFileWaitsUntilItIsInPlace(t *testing.T) {
	r, root := withRemoteOn(t, nil)
	mount := filepath.Join(root, "remotes", "r")
	docs := filepath.Join(root, "docs")
	part, real := filepath.Join(mount, "sub", ".n.txt.cc-part"), filepath.Join(mount, "sub", "main.sqlite")
	writeAll(t, root, "remotes/r/sub/.n.txt.cc-part")
	places := func(p string) ([]string, error) { return []string{filepath.Join(docs, filepath.FromSlash(p))}, nil }
	var waited string
	swap := false
	r.SetBehind(mount, places, func(p string) error {
		waited = p
		if swap {
			if err := os.Rename(filepath.Join(docs, "sub"), filepath.Join(docs, "was")); err != nil {
				t.Fatal(err)
			}
			if err := os.Symlink(filepath.Join(root, "config"), filepath.Join(docs, "sub")); err != nil {
				t.Skip("needs symlinks")
			}
		}
		return nil
	})
	if err := r.Place(part, real); err != nil || waited != "sub/.n.txt.cc-part" || !exists(real) {
		t.Fatalf("waited for %q: %v", waited, err)
	}
	if err := os.Rename(real, part); err != nil {
		t.Fatal(err)
	}
	swap = true
	if err := r.Place(part, real); !errors.Is(err, ErrForbidden) || exists(real) {
		t.Errorf("after the folder became a link: %v", err)
	}
}

func TestAFolderWithSuchALinkStays(t *testing.T) {
	r, root := withRemoteOn(t, map[string]string{"sub/cfg": "config"}, "sub/b.txt", "sub/cfg/main.sqlite", "plain/a.txt")
	u := programAdmin()
	ctx := context.Background()
	for p, want := range map[string]error{"/remotes/r/sub": ErrProtected, "/remotes/r": ErrProtected, "/remotes/r/plain": nil} {
		loc, err := r.Check(u, p, View)
		if err != nil {
			t.Fatal(err)
		}
		if err := r.Carry(ctx, u, loc, Delete); !errors.Is(err, want) {
			t.Errorf("taking %s away: %v", p, err)
		}
		if err := r.Whole(ctx, u, loc, View); !errors.Is(err, want) {
			t.Errorf("packing %s: %v", p, err)
		}
		if r.Unruled(u, p, true) {
			t.Errorf("%s goes along unseen", p)
		}
	}
	at := filepath.Join(root, "remotes", "r")
	if err := r.RemoveAll(filepath.Join(at, "sub")); err == nil || !exists(filepath.Join(at, "sub", "b.txt")) {
		t.Errorf("removed the folder with the link: %v", err)
	}
	if err := r.RemoveAll(filepath.Join(at, "plain")); err != nil || exists(filepath.Join(at, "plain")) {
		t.Errorf("an ordinary folder stays: %v", err)
	}
}

func TestRemotesThatLeadIntoEachOther(t *testing.T) {
	r, root := withRemoteOn(t, map[string]string{"cfg": "config"})
	u := programAdmin()
	mounts := filepath.Join(root, "remotes")
	into := func(name string) Behind {
		return func(p string) ([]string, error) {
			return []string{filepath.Join(mounts, name, filepath.FromSlash(p))}, nil
		}
	}
	r.SetBehind(filepath.Join(mounts, "over"), into("r"), nil)
	r.SetBehind(filepath.Join(mounts, "x"), into("y"), nil)
	r.SetBehind(filepath.Join(mounts, "y"), into("x"), nil)
	if _, err := r.Check(u, "/remotes/over/cfg", View); !errors.Is(err, ErrNotFound) {
		t.Errorf("through two remotes: %v", err)
	}
	if _, err := r.Check(u, "/remotes/over/a.txt", Modify); err != nil {
		t.Errorf("an ordinary file through two remotes: %v", err)
	}
	if _, err := r.Check(u, "/remotes/x/a.txt", View); !errors.Is(err, ErrForbidden) {
		t.Errorf("in a circle: %v", err)
	}
	r.SetBehind(filepath.Join(mounts, "x"), nil, nil)
	if _, err := r.Check(u, "/remotes/x/a.txt", View); err != nil {
		t.Errorf("after the unmount: %v", err)
	}
}
