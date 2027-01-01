package fsindex_test

import (
	"context"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/fsindex"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/fsindex/fsindextest"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/testutil"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/settings"
)

func tree(t *testing.T) (string, *ccfs.Resolver) {
	t.Helper()
	root := t.TempDir()
	for _, p := range []string{"filme/A/a.mkv", "filme/A b/b.mkv", "filme/.versteckt/c.mkv", "filme/z.txt", "musik/m.flac"} {
		full := filepath.Join(root, filepath.FromSlash(p))
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(full, []byte("1234"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	testutil.Hide(t, filepath.Join(root, "filme", ".versteckt"))
	r, err := ccfs.New(nil, ccfs.Source{Name: "Shares", Mount: "/mnt/user", Root: root})
	if err != nil {
		t.Fatal(err)
	}
	return root, r
}

func walk(t *testing.T, r *ccfs.Resolver, dir string, skipHidden bool) ([]string, bool) {
	t.Helper()
	loc, err := r.Resolve(dir)
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	indexed, err := fsindex.Walk(context.Background(), loc, func(e fsindex.Entry) error {
		if skipHidden && e.Hidden {
			return fs.SkipDir
		}
		got = append(got, e.Path)
		if !e.Dir && e.Size != 4 {
			t.Errorf("%s has size %d", e.Path, e.Size)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return got, indexed
}

func TestWalkReadsTheDiskWithoutAnIndex(t *testing.T) {
	_, r := tree(t)
	got, indexed := walk(t, r, "/mnt/user/filme", true)
	want := []string{"/mnt/user/filme/A", "/mnt/user/filme/A/a.mkv", "/mnt/user/filme/A b", "/mnt/user/filme/A b/b.mkv", "/mnt/user/filme/z.txt"}
	if indexed || !slices.Equal(got, want) {
		t.Errorf("got %v (indexed %v), want %v", got, indexed, want)
	}
}

func TestWalkKeepsTheOrderAcrossManyFolders(t *testing.T) {
	root, r := tree(t)
	for i := range 30 {
		dir := filepath.Join(root, "serien", fmt.Sprintf("s%02d", i), "extras")
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
		for _, p := range []string{filepath.Join(dir, "x.txt"), filepath.Join(filepath.Dir(dir), "zz.txt")} {
			if err := os.WriteFile(p, []byte("1234"), 0o644); err != nil {
				t.Fatal(err)
			}
		}
	}
	got, _ := walk(t, r, "/mnt/user/serien", false)
	var want []string
	err := filepath.WalkDir(filepath.Join(root, "serien"), func(p string, _ fs.DirEntry, err error) error {
		rel, _ := filepath.Rel(root, p)
		want = append(want, "/mnt/user/"+filepath.ToSlash(rel))
		return err
	})
	if err != nil || !slices.Equal(got, want[1:]) {
		t.Errorf("got %v, want %v, err %v", got, want[1:], err)
	}
}

func TestWalkReadsTheIndexWhenItHoldsTheFolder(t *testing.T) {
	root, r := tree(t)
	db := fsindextest.New(t)
	fsindextest.Scan(t, db, "Shares", root)
	// A file the index has not seen yet shows the walk did not look at the disk.
	if err := os.WriteFile(filepath.Join(root, "filme", "neu.txt"), nil, 0o644); err != nil {
		t.Fatal(err)
	}
	got, indexed := walk(t, r, "/mnt/user/filme", true)
	if !indexed {
		t.Fatal("the walk went to the disk")
	}
	slices.Sort(got)
	want := []string{"/mnt/user/filme/A", "/mnt/user/filme/A b", "/mnt/user/filme/A b/b.mkv", "/mnt/user/filme/A/a.mkv", "/mnt/user/filme/z.txt"}
	if !slices.Equal(got, want) {
		t.Errorf("got %v, want %v", got, want)
	}
	all, _ := walk(t, r, "/mnt/user", false)
	if !slices.Contains(all, "/mnt/user/filme/.versteckt/c.mkv") || !slices.Contains(all, "/mnt/user/musik/m.flac") {
		t.Errorf("whole share: %v", all)
	}
}

func TestWalkFallsBackForAFolderTheIndexLacks(t *testing.T) {
	root, r := tree(t)
	db := fsindextest.New(t)
	fsindextest.Scan(t, db, "Shares", filepath.Join(root, "musik"))
	if got, indexed := walk(t, r, "/mnt/user/filme/A", false); indexed || len(got) != 1 {
		t.Errorf("got %v (indexed %v)", got, indexed)
	}
}

func walkAll(t *testing.T, r *ccfs.Resolver, dir string) []string {
	t.Helper()
	loc, err := r.Resolve(dir)
	if err != nil {
		t.Fatal(err)
	}
	var got []string
	if _, err := fsindex.WalkAll(context.Background(), loc, func(e fsindex.Entry) error {
		got = append(got, e.Path)
		return nil
	}); err != nil {
		t.Fatal(err)
	}
	return got
}

func TestWalkAllReadsAViewableFolderTheIndexLeavesOut(t *testing.T) {
	root, r := tree(t)
	db := fsindextest.New(t)
	fsindextest.Scan(t, db, "Shares", root, settings.ConditionalRule{FolderPath: "/musik", Viewable: true})
	got := walkAll(t, r, "/mnt/user")
	for _, p := range []string{"/mnt/user/filme/A/a.mkv", "/mnt/user/musik", "/mnt/user/musik/m.flac"} {
		if !slices.Contains(got, p) {
			t.Errorf("%s is missing from %v", p, got)
		}
	}
	if plain, _ := walk(t, r, "/mnt/user", false); slices.Contains(plain, "/mnt/user/musik") {
		t.Errorf("a plain walk went to the disk: %v", plain)
	}
}

func TestWalkAllLeavesOutAFolderNobodyMayView(t *testing.T) {
	root, r := tree(t)
	db := fsindextest.New(t)
	fsindextest.Scan(t, db, "Shares", root, settings.ConditionalRule{FolderPath: "/musik"})
	if got := walkAll(t, r, "/mnt/user"); slices.Contains(got, "/mnt/user/musik") {
		t.Errorf("got %v", got)
	}
}
