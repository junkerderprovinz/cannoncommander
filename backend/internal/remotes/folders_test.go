package remotes

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
)

// newDataFixture has the app's data in base/config and a folder of the user
// in base/docs.
func newDataFixture(t *testing.T) (f *fixture, base string) {
	t.Helper()
	f = newFixture(t)
	base = filepath.ToSlash(filepath.Dir(f.root))
	if err := os.Mkdir(base+"/docs", 0o755); err != nil {
		t.Fatal(err)
	}
	return f, base
}

func aliasOf(remote string) Input {
	return Input{Type: "alias", Params: map[string]string{"remote": remote}}
}

// nested wraps dir in that many aliases written out.
func nested(dir string, times int) string {
	for range times {
		dir = ":alias,remote=" + quoteValue(dir) + ":"
	}
	return dir
}

func TestARemoteOnTheDataFolderIsRefused(t *testing.T) {
	f, base := newDataFixture(t)
	f.call("jdp", "POST", "/remotes", Input{Name: "disk", Type: "local", Path: ptr(base + "/docs")}, nil)
	f.call("jdp", "POST", "/remotes", Input{Name: "docs", Type: "alias", Params: map[string]string{"remote": base + "/docs"}}, nil)
	data := base + "/config"
	for name, in := range map[string]Input{
		"local":              {Type: "local", Path: &data},
		"local below":        {Type: "local", Path: ptr(data + "/rclone")},
		"local above":        {Type: "local", Path: &base},
		"alias":              aliasOf(data),
		"alias and path":     {Type: "alias", Path: ptr("config/rclone"), Params: map[string]string{"remote": base}},
		"inline":             aliasOf(":local:" + data),
		"inline with option": aliasOf(":local,copy_links,encoding='a,b:':" + data),
		"nested":             aliasOf(`:alias,remote=":alias,remote=""` + data + `"":":`),
		"saved local":        aliasOf("disk:" + data),
		"saved with option":  aliasOf(`docs,remote="` + data + `":`),
		"not saved yet":      aliasOf("later:" + data),
		"nested deep":        aliasOf(nested(data, 12)),
		"combine":            {Type: "combine", Params: map[string]string{"upstreams": "a=" + base + `/docs "b=` + data + `"`}},
		"combine and path":   {Type: "combine", Path: ptr("b/config"), Params: map[string]string{"upstreams": "b=" + base}},
		"union":              {Type: "union", Params: map[string]string{"upstreams": base + "/docs " + data + ":nc"}},
	} {
		in.Name = "new"
		if code := f.call("jdp", "POST", "/remotes", in, nil); code != 400 || f.rc.section("new") != nil {
			t.Errorf("create %s: %d", name, code)
			f.call("jdp", "DELETE", "/remotes/new", nil, nil)
		}
		if code := f.call("jdp", "POST", "/remotes/test", in, nil); code != 400 {
			t.Errorf("test %s: %d", name, code)
		}
	}
}

func TestARemoteOnTheDataFolderIsRefusedThroughALink(t *testing.T) {
	f, base := newDataFixture(t)
	link := filepath.Join(filepath.FromSlash(base), "docs", "link")
	if err := os.Symlink(filepath.Join(filepath.FromSlash(base), "config"), link); err != nil {
		t.Skip("needs symlinks")
	}
	for _, in := range []Input{
		{Name: "new", Type: "local", Path: &link},
		{Name: "new", Type: "alias", Path: ptr("link/rclone"), Params: map[string]string{"remote": base + "/docs"}},
	} {
		if code := f.call("jdp", "POST", "/remotes", in, nil); code != 400 {
			t.Errorf("%s: %d", in.Type, code)
		}
	}
}

func TestOtherFoldersStayOpenToRemotes(t *testing.T) {
	f, base := newDataFixture(t)
	f.call("jdp", "POST", "/remotes", Input{Name: "nas", Type: "sftp", Params: map[string]string{"host": "nas.lan"}}, nil)
	for name, in := range map[string]Input{
		"local":          {Type: "local", Path: ptr(base + "/docs")},
		"alias":          aliasOf(base + "/docs"),
		"not saved yet":  aliasOf("later:"),
		"other server":   aliasOf("nas:" + base + "/config"),
		"other inline":   aliasOf(":sftp,host=nas.lan:" + base + "/config"),
		"combine":        {Type: "combine", Params: map[string]string{"upstreams": "a=" + base + "/docs b=nas:/"}},
		"cloud and path": {Type: "sftp", Path: ptr(base + "/config"), Params: map[string]string{"host": "nas.lan"}},
	} {
		in.Name = "new"
		if code := f.call("jdp", "POST", "/remotes", in, nil); code != 201 {
			t.Errorf("%s: %d", name, code)
		}
		f.call("jdp", "DELETE", "/remotes/new", nil, nil)
	}
}

func TestASavedRemoteOnTheDataFolderCanStillBeEdited(t *testing.T) {
	f, base := newDataFixture(t)
	f.call("jdp", "POST", "/remotes", Input{Name: "docs", Type: "alias", Params: map[string]string{"remote": base + "/docs"}}, nil)
	f.rc.mu.Lock()
	f.rc.sections["docs"]["remote"] = base
	f.rc.mu.Unlock()
	same := map[string]string{"remote": base, "description": "All"}
	if code := f.call("jdp", "PUT", "/remotes/docs", Input{Name: "all", Path: ptr(""), Params: same}, nil); code != 200 {
		t.Errorf("same folder: %d", code)
	}
	if code := f.call("jdp", "POST", "/remotes/test", Input{Name: "all", Type: "alias", Params: same}, nil); code != 200 {
		t.Errorf("test of the same folder: %d", code)
	}
	if code := f.call("jdp", "PUT", "/remotes/all", Input{Path: ptr("config")}, nil); code != 400 {
		t.Errorf("another path: %d", code)
	}
	if code := f.call("jdp", "PUT", "/remotes/all", Input{Params: map[string]string{"remote": base + "/config"}}, nil); code != 400 {
		t.Errorf("another folder: %d", code)
	}
}

func TestImportLeavesOutARemoteOnTheDataFolder(t *testing.T) {
	f, base := newDataFixture(t)
	raw, _ := json.Marshal([]exported{{Name: "conf", Type: "local", Path: base + "/config"}})
	notes, err := f.s.exportSection().Import(context.Background(), v1.Deps{}, raw)
	if err != nil || len(notes) != 1 || !strings.Contains(notes[0], "left out") || f.rc.section("conf") != nil {
		t.Fatalf("notes %q %v", notes, err)
	}
}

func TestARemoteOnTheProgramsIsRefused(t *testing.T) {
	f, base := newDataFixture(t)
	for _, name := range []string{"/tools/rclone", "/docs/a.txt"} {
		if err := os.MkdirAll(filepath.Dir(base+name), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(base+name, nil, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	f.s.fs = f.s.fs.WithPrograms([]string{base + "/tools/rclone"}, nil)
	for name, in := range map[string]Input{
		"local":  {Name: "new", Type: "local", Path: ptr(base + "/tools")},
		"inline": {Name: "new", Type: "alias", Params: map[string]string{"remote": ":local:" + base + "/tools"}},
	} {
		if code := f.call("jdp", "POST", "/remotes", in, nil); code != 400 {
			t.Errorf("%s: created with %d", name, code)
		}
		if code := f.call("jdp", "POST", "/remotes/test", in, nil); code != 400 {
			t.Errorf("%s: tested with %d", name, code)
		}
	}
	if code := f.call("jdp", "POST", "/remotes", Input{Name: "docs", Type: "local", Path: ptr(base + "/docs")}, nil); code != 201 {
		t.Errorf("a folder without a program: %d", code)
	}
}
