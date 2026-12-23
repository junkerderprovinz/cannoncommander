package remotes

import (
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"testing"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/database/users"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/system"
)

func symlink(t *testing.T, target, link string) {
	t.Helper()
	if err := os.Symlink(filepath.FromSlash(target), filepath.FromSlash(link)); err != nil {
		t.Skip("needs symlinks")
	}
}

func (f *fixture) allowed(p string, perm ccfs.Perm) error {
	u := &users.User{}
	u.Permissions.Admin = true
	_, err := f.s.fs.Check(u, "/remotes/"+p, perm)
	return err
}

func TestALinkInTheFolderOfAMountedRemoteStaysShut(t *testing.T) {
	f, base := newDataFixture(t)
	docs := base + "/docs"
	for name, c := range map[string]struct {
		in   Input
		link string
		path string
	}{
		"local":    {Input{Type: "local", Path: &docs, Params: map[string]string{"copy_links": "true"}}, "cfg", "cfg/rclone/rclone.conf"},
		"alias":    {Input{Type: "alias", Path: ptr("docs"), Params: map[string]string{"remote": base}}, "cfg", "cfg/main.sqlite"},
		"combine":  {Input{Type: "combine", Params: map[string]string{"upstreams": "a=" + docs}}, "cfg", "a/cfg/main.sqlite"},
		"union":    {Input{Type: "union", Params: map[string]string{"upstreams": base + "/other " + docs}}, "cfg", "cfg/main.sqlite"},
		"crypt":    {Input{Type: "crypt", Params: map[string]string{"remote": docs}}, "gfc", "cfg/main.sqlite"},
		"compress": {Input{Type: "compress", Params: map[string]string{"remote": docs}}, "x.bin", "x"},
		"nested":   {Input{Type: "crypt", Params: map[string]string{"remote": ":combine,upstreams='b=" + docs + "':b"}}, "gfc", "cfg/main.sqlite"},
	} {
		t.Run(name, func(t *testing.T) {
			c.in.Name = "new"
			if code := f.call("jdp", "POST", "/remotes", c.in, nil); code != 201 {
				t.Fatalf("created with %d", code)
			}
			defer f.call("jdp", "DELETE", "/remotes/new", nil, nil)
			p := "new/" + c.path
			if err := f.allowed(p, ccfs.Modify); err != nil {
				t.Errorf("before the link: %v", err)
			}
			symlink(t, base+"/config", docs+"/"+c.link)
			defer os.Remove(docs + "/" + c.link)
			if err := f.allowed(p, ccfs.View); !errors.Is(err, ccfs.ErrNotFound) {
				t.Errorf("reading: %v", err)
			}
			if err := f.allowed(p, ccfs.Modify); !errors.Is(err, ccfs.ErrForbidden) {
				t.Errorf("writing: %v", err)
			}
		})
	}
}

func TestTheFolderOfAMountedRemoteBecomesALink(t *testing.T) {
	f, base := newDataFixture(t)
	docs := base + "/docs"
	f.call("jdp", "POST", "/remotes", Input{Name: "new", Type: "local", Path: &docs}, nil)
	if err := os.Remove(docs); err != nil {
		t.Fatal(err)
	}
	symlink(t, base+"/config", docs)
	if err := f.allowed("new/rclone/rclone.conf", ccfs.Modify); !errors.Is(err, ccfs.ErrForbidden) {
		t.Errorf("writing: %v", err)
	}
	if code := f.call("jdp", "POST", "/remotes/new/unmount", nil, nil); code != 200 {
		t.Fatalf("unmount: %d", code)
	}
	if err := f.allowed("new", ccfs.View); err != nil {
		t.Errorf("the empty folder after the unmount: %v", err)
	}
}

func TestAWrittenFileIsPushedOutOfTheCache(t *testing.T) {
	f, base := newDataFixture(t)
	f.call("jdp", "POST", "/remotes", Input{Name: "new", Type: "local", Path: ptr(base + "/docs")}, nil)
	real := filepath.Join(f.root, "new", "a.txt")
	if err := os.WriteFile(real, []byte("hallo"), 0o644); err != nil {
		t.Fatal(err)
	}
	f.rc.queue = []upload{{Name: "b.txt", ID: 3}, {Name: "a.txt", ID: 4}}
	var pushed []int
	f.rc.expired = func(id int) {
		pushed = append(pushed, id)
		f.rc.queue = f.rc.queue[:1]
		f.rc.stored["new:"+base+"/docsa.txt"] = "hallo"
	}
	if err := f.s.fs.Settle(real); err != nil || !slices.Equal(pushed, []int{4}) {
		t.Errorf("pushed %v: %v", pushed, err)
	}
	f.rc.queue = []upload{{Name: "a.txt", ID: 5}}
	f.rc.expired = func(int) { f.rc.queue[0].Tries++ }
	if err := f.s.fs.Settle(real); !errors.Is(err, errNotWritten) {
		t.Errorf("a write that fails: %v", err)
	}
}

func TestOptionsThatHideWhereAFileGoes(t *testing.T) {
	f, base := newDataFixture(t)
	docs := base + "/docs"
	for name, c := range map[string]struct {
		in   Input
		code int
	}{
		"encoding":           {Input{Type: "local", Path: &docs, Params: map[string]string{"encoding": "Slash,Colon"}}, 400},
		"encoding below":     {aliasOf(":local,encoding='Slash,Colon':" + docs), 400},
		"late uploads":       {Input{Type: "cache", Params: map[string]string{"remote": docs, "tmp_upload_path": base + "/tmp"}}, 400},
		"late uploads there": {Input{Type: "cache", Params: map[string]string{"remote": ":sftp,host=nas:", "tmp_upload_path": base + "/tmp"}}, 201},
	} {
		c.in.Name = "new"
		if code := f.call("jdp", "POST", "/remotes", c.in, nil); code != c.code {
			t.Errorf("%s: %d", name, code)
		}
		f.call("jdp", "DELETE", "/remotes/new", nil, nil)
	}
}

var diskNames = map[string]string{
	"a.txt":          "a.txt",
	"Icon\u240d":     "Icon\r",
	"a\u2421":        "a\x7f",
	"\u201b\u240d":   "\u240d",
	"\u201bx":        "\u201b\u201bx",
	"\u201b\u201bx":  "\u201b\u201bx",
	"d\u2409/\u240a": "d\t/\n",
}

func TestNamesWithSymbols(t *testing.T) {
	for shown, want := range diskNames {
		if got := nameOnDisk(shown); got != want {
			t.Errorf("%q is %q on disk, want %q", shown, got, want)
		}
	}
}

func TestRcloneUsesTheSameNames(t *testing.T) {
	bin := system.RcloneBinary()
	if bin == "" || !canMount() {
		t.Skip("needs rclone on Linux")
	}
	for shown, want := range diskNames {
		dir := t.TempDir()
		if out, err := exec.Command(bin, "touch", dir+"/"+shown).CombinedOutput(); err != nil {
			t.Fatalf("%s: %v", out, err)
		}
		if _, err := os.Lstat(filepath.Join(dir, want)); err != nil {
			t.Errorf("%q: %v", shown, err)
		}
	}
}
