package remotes

import (
	"context"
	"encoding/json"
	"maps"
	"slices"
	"strings"
	"testing"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
)

var programs = []Input{
	{Type: "sftp", Params: map[string]string{"ssh": "true"}},
	{Type: "sftp", Params: map[string]string{" SSH ": "true"}},
	{Type: "sftp", Params: map[string]string{`"ssh"`: "true"}},
	{Type: "memory", Params: map[string]string{"ssh": "true"}},
	{Type: "webdav", Params: map[string]string{"bearer_token_command": "true"}},
	{Type: "memory", Params: map[string]string{"shared_credentials_file": "/mnt/user/aws"}},
	{Type: "memory", Params: map[string]string{"global.password_command": "true"}},
	{Type: "memory", Params: map[string]string{"override.metadata_mapper": "true"}},
	{Type: "alias", Params: map[string]string{"remote": `:sftp,ssh="true":`}},
	{Type: "alias", Params: map[string]string{"remote": "nas,ssh=true:"}},
	{Type: "alias", Params: map[string]string{"remote": `:webdav,url="https://x",Bearer_Token_Command=true:`}},
	{Type: "alias", Params: map[string]string{"remote": ":s3,env_auth,shared_credentials_file=/mnt/user/aws:bucket"}},
	{Type: "alias", Params: map[string]string{"remote": ":memory,global.password_command=true:"}},
	{Type: "alias", Params: map[string]string{"remote": `:alias,remote=":sftp,ssh=""true"":":`}},
	{Type: "alias", Params: map[string]string{"remote": ":sftp%(description)s:", "description": "x"}},
	{Type: "memory", Params: map[string]string{"upstreams": `nas: ":sftp,ssh=""true"":"`}},
}

func TestParametersThatStartAProgramAreRefused(t *testing.T) {
	for _, in := range programs {
		f := newFixture(t)
		in.Name = "new"
		if code := f.call("jdp", "POST", "/remotes", in, nil); code != 400 || f.rc.section("new") != nil {
			t.Errorf("create %v: %d, section %v", in.Params, code, f.rc.section("new"))
		}
		if code := f.call("jdp", "POST", "/remotes/test", in, nil); code != 400 {
			t.Errorf("test %v: %d", in.Params, code)
		}
		f.call("jdp", "POST", "/remotes", Input{Name: "saved", Type: in.Type}, nil)
		before := f.rc.section("saved")
		if code := f.call("jdp", "PUT", "/remotes/saved", Input{Params: in.Params}, nil); code != 400 || !maps.Equal(f.rc.section("saved"), before) {
			t.Errorf("update %v: %d, section %v", in.Params, code, f.rc.section("saved"))
		}
	}
}

func TestOrdinaryPathsWithCommasStayAllowed(t *testing.T) {
	f := newFixture(t)
	for name, remote := range map[string]string{"a": "nas:keys,ssh notes/old", "b": `:sftp,host=nas.lan,user=jdp:docs`, "c": "/mnt/user/50%(x)"} {
		if code := f.call("jdp", "POST", "/remotes", Input{Name: name, Type: "alias", Params: map[string]string{"remote": remote}}, nil); code != 201 {
			t.Errorf("%s: %d", remote, code)
		}
	}
}

func TestASavedCommandStaysUntilItIsCleared(t *testing.T) {
	f := newFixture(t)
	f.call("jdp", "POST", "/remotes", Input{Name: "nas", Type: "sftp", Params: map[string]string{"host": "nas.lan"}}, nil)
	f.rc.mu.Lock()
	f.rc.sections["nas"]["ssh"] = "ssh jdp@nas.lan"
	f.rc.mu.Unlock()

	same := map[string]string{"host": "nas.lan", "user": "jdp", "ssh": "ssh jdp@nas.lan"}
	if res := f.test(Input{Name: "nas", Type: "sftp", Params: same}); !res.OK || !strings.Contains(f.lastList(), "ssh=") {
		t.Fatalf("test %+v through %s", res, f.lastList())
	}
	if code := f.call("jdp", "PUT", "/remotes/nas", Input{Name: "keller", Params: same}, nil); code != 200 {
		t.Fatalf("save with the same command: %d", code)
	}
	if sec := f.rc.section("keller"); sec["ssh"] != same["ssh"] || sec["user"] != "jdp" {
		t.Fatalf("section %v", sec)
	}
	other := map[string]string{"ssh": "true"}
	if code := f.call("jdp", "PUT", "/remotes/keller", Input{Params: other}, nil); code != 400 {
		t.Fatalf("another command: %d", code)
	}
	if code := f.call("jdp", "POST", "/remotes/test", Input{Name: "keller", Type: "sftp", Params: other}, nil); code != 400 {
		t.Fatalf("test of another command: %d", code)
	}
	if code := f.call("jdp", "PUT", "/remotes/keller", Input{Params: map[string]string{"ssh": ""}}, nil); code != 200 {
		t.Fatalf("clear: %d", code)
	}
	if _, ok := f.rc.section("keller")["ssh"]; ok {
		t.Fatal("the cleared command stayed")
	}
}

func TestImportLeavesOutWhatStartsAProgram(t *testing.T) {
	f := newFixture(t)
	raw, _ := json.Marshal([]exported{
		{Name: "nas", Type: "sftp", Params: map[string]string{"host": "nas.lan", "SSH": "true", "global.password_command": "true", "shared_credentials_file": "/mnt/user/aws"}},
		{Name: "docs", Type: "alias", Params: map[string]string{"remote": ":sftp,ssh=true:", "description": "Docs"}},
	})
	notes, err := f.s.exportSection().Import(context.Background(), v1.Deps{}, raw)
	if err != nil {
		t.Fatal(err)
	}
	if sec := f.rc.section("nas"); !maps.Equal(sec, map[string]string{"type": "sftp", "host": "nas.lan"}) {
		t.Errorf("nas %v", sec)
	}
	if sec := f.rc.section("docs"); !maps.Equal(sec, map[string]string{"type": "alias", "description": "Docs"}) {
		t.Errorf("docs %v", sec)
	}
	if !strings.Contains(strings.Join(notes, "\n"), "SSH, global.password_command, shared_credentials_file") {
		t.Errorf("notes %q", notes)
	}
}

func TestTheFormDoesNotOfferCommands(t *testing.T) {
	offered := types([]provider{{Name: "any", Options: []option{
		{Name: "host"}, {Name: "ssh"}, {Name: "bearer_token_command"}, {Name: "shared_credentials_file"},
	}}}, true)[0].Options
	if len(offered) != 1 || offered[0].Name != "host" {
		t.Errorf("offers %+v", offered)
	}
}

func TestTheListNamesTheOptionsThatStartAProgram(t *testing.T) {
	f := newFixture(t)
	for name, sec := range map[string]map[string]string{
		"plain":  {"type": "sftp", "host": "nas.lan", "ssh": ""},
		"both":   {"type": "webdav", "url": "https://nas.lan", "ssh": "ssh nas", "bearer_token_command": "token"},
		"inline": {"type": "alias", "remote": ":sftp,ssh=true:"},
		"global": {"type": "alias", "remote": ":sftp,global.password_command=true:"},
	} {
		f.withRemote(name, sec["type"])
		f.rc.mu.Lock()
		f.rc.sections[name] = sec
		f.rc.mu.Unlock()
	}
	want := map[string][]string{"both": {"bearer_token_command", "ssh"}, "inline": {"ssh"}, "global": {"remote"}}
	var list List
	f.call("jdp", "GET", "/remotes", nil, &list)
	for _, r := range list.Remotes {
		if !slices.Equal(r.Programs, want[r.Name]) {
			t.Errorf("%s starts %v", r.Name, r.Programs)
		}
	}
	list = List{}
	f.call("anna", "GET", "/remotes", nil, &list)
	for _, r := range list.Remotes {
		if r.Programs != nil {
			t.Errorf("%s tells everybody about %v", r.Name, r.Programs)
		}
	}
}
