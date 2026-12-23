package remotes

import (
	"context"
	"encoding/json"
	"maps"
	"os"
	"path/filepath"
	"slices"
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

// savedOnTheData puts remotes that open the data folder straight into
// rclone.conf and the table, as an older version could have saved them.
func (f *fixture) savedOnTheData(data string) []string {
	f.t.Helper()
	saved := map[string]struct {
		path    string
		section map[string]string
	}{
		"disk":   {data, map[string]string{"type": "local"}},
		"alias":  {"", map[string]string{"type": "alias", "remote": data}},
		"inline": {"", map[string]string{"type": "alias", "remote": ":local:" + data}},
		"crypt":  {"", map[string]string{"type": "crypt", "remote": "alias:rclone"}},
		"combi":  {"", map[string]string{"type": "combine", "upstreams": "a=alias:"}},
	}
	for name, r := range saved {
		f.rc.mu.Lock()
		f.rc.sections[name] = r.section
		f.rc.mu.Unlock()
		in := row{Name: name, Type: r.section["type"], Path: r.path, Mount: filepath.Join(f.root, name), MountOnStart: true}
		if err := f.s.db.insert(context.Background(), in); err != nil {
			f.t.Fatal(err)
		}
	}
	return slices.Sorted(maps.Keys(saved))
}

func TestASavedRemoteOnTheDataFolderIsNotMounted(t *testing.T) {
	f, base := newDataFixture(t)
	names := f.savedOnTheData(base + "/config")
	f.call("jdp", "POST", "/remotes", Input{Name: "docs", Type: "local", Path: ptr(base + "/docs")}, nil)
	f.rc.mu.Lock()
	f.rc.mounts = map[string]string{}
	f.rc.mu.Unlock()
	f.s.up(context.Background(), true)
	if !f.rc.mounted(filepath.Join(f.root, "docs")) {
		t.Error("the remote beside the data is not mounted")
	}
	for _, name := range names {
		if code := f.call("jdp", "POST", "/remotes/"+name+"/mount", nil, nil); code != 409 {
			t.Errorf("mount %s: %d", name, code)
		}
		dir := filepath.Join(f.root, name)
		if f.rc.mounted(dir) {
			t.Errorf("%s is mounted", name)
		}
		if _, err := os.Stat(dir); !os.IsNotExist(err) {
			t.Errorf("%s has a folder: %v", name, err)
		}
	}
}

func TestARefusalNamesItsReason(t *testing.T) {
	f, base := newDataFixture(t)
	bin := base + "/bin"
	if err := os.Mkdir(bin, 0o755); err != nil {
		t.Fatal(err)
	}
	f.s.fs = f.s.fs.WithPrograms([]string{bin + "/rclone"}, nil)
	data := base + "/config"
	for _, c := range []struct {
		in         Input
		code, name string
		value      string
	}{
		{Input{Type: "local", Path: &data}, "ownFolder", "path", data},
		{Input{Type: "local", Path: &bin}, "programFolder", "path", bin},
		{Input{Type: "local", Path: ptr(base + "/docs"), Params: map[string]string{"encoding": "None"}}, "optionLocal", "option", "encoding"},
		{Input{Type: "cache", Params: map[string]string{"remote": base + "/docs", "tmp_upload_path": base + "/docs"}}, "optionLocal", "option", "tmp_upload_path"},
		{Input{Type: "sftp", Params: map[string]string{"ssh": "true"}}, "optionProgram", "option", "ssh"},
	} {
		_, err := f.s.Test(t.Context(), c.in)
		if code, params := v1.CodeOf(err); code != c.code || params[c.name] != c.value {
			t.Errorf("%v: %v is %q with %v", c.in, err, code, params)
		}
	}
}

func TestTheListSaysWhyARemoteIsRefused(t *testing.T) {
	f, base := newDataFixture(t)
	names := f.savedOnTheData(base + "/config")
	var list List
	f.call("jdp", "GET", "/remotes", nil, &list)
	if len(list.Remotes) != len(names) {
		t.Fatalf("listed %+v", list.Remotes)
	}
	for _, r := range list.Remotes {
		if !strings.Contains(r.Error, "CannonCommander's own data") || r.ErrorCode != "ownFolder" || r.ErrorParams["path"] == nil {
			t.Errorf("%s: %q, %q with %v", r.Name, r.Error, r.ErrorCode, r.ErrorParams)
		}
	}
}

func TestARefusedRemoteCanBeMovedOrRemoved(t *testing.T) {
	f, base := newDataFixture(t)
	f.savedOnTheData(base + "/config")
	f.s.up(context.Background(), true)
	same := map[string]string{"remote": base + "/config", "description": "All"}
	if code := f.call("jdp", "PUT", "/remotes/alias", Input{Name: "all", Params: same}, nil); code != 400 {
		t.Errorf("saved with the same folder: %d", code)
	}
	if code := f.call("jdp", "POST", "/remotes/test", Input{Name: "alias", Type: "alias", Params: same}, nil); code != 400 {
		t.Errorf("tested with the same folder: %d", code)
	}
	var r Remote
	if code := f.call("jdp", "PUT", "/remotes/alias", Input{Params: map[string]string{"remote": base + "/docs"}}, &r); code != 200 || r.Error != "" {
		t.Errorf("moved to another folder: %d %q", code, r.Error)
	}
	if code := f.call("jdp", "POST", "/remotes/alias/mount", nil, &r); code != 200 || !r.Mounted {
		t.Errorf("mounted after the move: %d", code)
	}
	if code := f.call("jdp", "DELETE", "/remotes/disk", nil, nil); code != 204 || f.rc.section("disk") != nil {
		t.Errorf("removed: %d", code)
	}
}

func TestShareLinksDoNotReachTheDataFolder(t *testing.T) {
	f, base := newDataFixture(t)
	ctx := context.Background()
	for _, name := range f.savedOnTheData(base + "/config") {
		if err := f.s.CheckPublicLinks(ctx, name); err == nil {
			t.Errorf("%s may share", name)
		}
		if _, err := f.s.Exists(ctx, name, "main.sqlite"); err == nil {
			t.Errorf("%s answers what the data folder holds", name)
		}
		if err := f.s.Upload(ctx, name, "", "a.txt", strings.NewReader("x")); err == nil {
			t.Errorf("%s takes an upload", name)
		}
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
