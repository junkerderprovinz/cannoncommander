package remotes

import (
	"context"
	"crypto/ed25519"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"

	"golang.org/x/crypto/ssh"
	_ "modernc.org/sqlite"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/database/migrate"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/database/users"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/system"
)

const fakeProviders = `{"providers":[
 {"Name":"sftp","Description":"SSH/SFTP","Options":[
  {"Name":"host","Required":true,"Help":"SSH host to connect to."},
  {"Name":"user","Help":"SSH username."},
  {"Name":"port","DefaultStr":"22","Help":"SSH port number."},
  {"Name":"pass","IsPassword":true,"Help":"SSH password."},
  {"Name":"key_file","Advanced":true,"Help":"Path to PEM-encoded private key file."},
  {"Name":"host_keys","Advanced":true,"Help":"Pinned host keys for this remote."},
  {"Name":"ssh","Advanced":true,"Help":"Path and arguments to external ssh binary."}]},
 {"Name":"smb","Description":"SMB / CIFS","Options":[
  {"Name":"host","Required":true},{"Name":"user"},{"Name":"pass","IsPassword":true},{"Name":"domain","DefaultStr":"WORKGROUP"}]},
 {"Name":"webdav","Description":"WebDAV","Options":[
  {"Name":"url","Required":true,"Help":"URL of http host to connect to.\nE.g. https://example.com."},
  {"Name":"vendor","Help":"Name of the WebDAV site/service/software you are using.","Examples":[{"Value":"nextcloud","Help":"Nextcloud"},{"Value":"other","Help":"Other site/service or software"}]},
  {"Name":"user"},{"Name":"pass","IsPassword":true},{"Name":"bearer_token","Sensitive":true},{"Name":"bearer_token_command","Advanced":true}]},
 {"Name":"alias","Description":"Alias for an existing remote","Options":[{"Name":"remote","Required":true}]},
 {"Name":"azureblob","Description":"Microsoft Azure Blob Storage","Options":[
  {"Name":"account","Sensitive":true},{"Name":"sas_url","Sensitive":true}]},
 {"Name":"zzz","Description":"Something new","Options":[]},
 {"Name":"drive","Description":"Google Drive","Options":[
  {"Name":"client_id"},{"Name":"client_secret"},{"Name":"token","Advanced":true},{"Name":"scope"}]},
 {"Name":"memory","Description":"In memory object storage system.","Options":[]},
 {"Name":"tardigrade","Description":"Storj (old name)","Hide":true,"Options":[]},
 {"Name":"local","Description":"Local Disk","Hide":true,"Options":[]},
 {"Name":"combine","Description":"Combine several remotes into one","Hide":true,"Options":[{"Name":"upstreams"}]},
 {"Name":"crypt","Hide":true,"Options":[{"Name":"remote"},{"Name":"password","IsPassword":true}]},
 {"Name":"cache","Hide":true,"Options":[{"Name":"remote"}]},
 {"Name":"compress","Hide":true,"Options":[{"Name":"remote"}]},
 {"Name":"union","Description":"Union merges the contents of several upstream fs","Hide":true,"Options":[{"Name":"upstreams"}]}
]}`

// fakeKey is the host key every SSH server of the tests shows.
var fakeKey = func() HostKey {
	pub, err := ssh.NewPublicKey(ed25519.NewKeyFromSeed(make([]byte, ed25519.SeedSize)).Public())
	if err != nil {
		panic(err)
	}
	return HostKey{Pin: pub.Type() + " " + base64.StdEncoding.EncodeToString(pub.Marshal()), Fingerprint: ssh.FingerprintSHA256(pub)}
}()

// fakeRC answers like rclone rcd with a config in memory. Google Drive asks
// its questions after the token the way rclone does.
type fakeRC struct {
	t *testing.T

	mu            sync.Mutex
	sections      map[string]map[string]string
	mounts        map[string]string
	vfs           map[string]map[string]any
	opts          map[string]map[string]any
	calls         []string
	lists         []string
	unmountRefuse bool
	// queue are the files still to be written, and expired says what happens to
	// one that is due.
	queue   []upload
	expired func(id int)
	// stored holds what was uploaded, by fs and path, as gdrive:a/b.txt.
	stored map[string]string
}

// remoteOf reads the parameters and the path of an fs, a section name or a
// connection string such as :sftp,host=nas,pass="x":path.
func (f *fakeRC) remoteOf(fs string) (map[string]string, string) {
	if !strings.HasPrefix(fs, ":") {
		name, path, _ := strings.Cut(fs, ":")
		return f.sections[name], path
	}
	body := fs[1:]
	end := strings.LastIndex(body, ":")
	params := map[string]string{}
	parts := strings.Split(body[:end], ",")
	params["type"] = parts[0]
	for _, kv := range parts[1:] {
		k, v, _ := strings.Cut(kv, "=")
		params[k] = strings.ReplaceAll(strings.Trim(v, `"`), `""`, `"`)
	}
	return params, body[end+1:]
}

func newFakeRC(t *testing.T) (*fakeRC, *rcClient) {
	f := &fakeRC{t: t, sections: map[string]map[string]string{}, mounts: map[string]string{}, vfs: map[string]map[string]any{}, opts: map[string]map[string]any{},
		stored: map[string]string{}}
	srv := httptest.NewServer(f)
	t.Cleanup(srv.Close)
	return f, &rcClient{http: srv.Client(), base: srv.URL + "/"}
}

type rcIn struct {
	Name       string          `json:"name"`
	Type       string          `json:"type"`
	Parameters json.RawMessage `json:"parameters"`
	Opt        map[string]any  `json:"opt"`
	Fs         string          `json:"fs"`
	MountPoint string          `json:"mountPoint"`
	VfsOpt     map[string]any  `json:"vfsOpt"`
	MountOpt   map[string]any  `json:"mountOpt"`
	Clear      string          `json:"clear"`
	Remote     string          `json:"remote"`
	Arg        []string        `json:"arg"`
	Id         int             `json:"id"`
}

func (f *fakeRC) fail(w http.ResponseWriter, msg string) {
	w.WriteHeader(http.StatusInternalServerError)
	_ = json.NewEncoder(w).Encode(map[string]any{"error": msg, "status": 500})
}

func (f *fakeRC) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	method := strings.TrimPrefix(r.URL.Path, "/")
	f.calls = append(f.calls, method)
	if method == "operations/uploadfile" {
		f.upload(w, r)
		return
	}
	var in rcIn
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]any{"error": "failed to read input JSON: " + err.Error()})
		return
	}
	reply := func(v any) { _ = json.NewEncoder(w).Encode(v) }
	switch method {
	case "config/providers":
		_, _ = w.Write([]byte(fakeProviders))
	case "core/obscure":
		reply(map[string]string{"obscured": "obs(" + in.Clear + ")"})
	case "config/create", "config/update":
		if method == "config/create" {
			if _, ok := f.sections[in.Name]; ok {
				f.fail(w, "remote already exists")
				return
			}
			f.sections[in.Name] = map[string]string{"type": in.Type}
		}
		sec, ok := f.sections[in.Name]
		if !ok {
			f.fail(w, "didn't find section in config file")
			return
		}
		if in.Opt["noObscure"] != true || in.Opt["nonInteractive"] != true {
			f.t.Errorf("%s without noObscure and nonInteractive: %v", method, in.Opt)
		}
		var params map[string]string
		_ = json.Unmarshal(in.Parameters, &params)
		maps.Copy(sec, params)
		if sec["type"] != "drive" {
			reply(map[string]string{"State": ""})
			return
		}
		reply(f.driveQuestions(sec, in))
	case "config/get":
		sec, ok := f.sections[in.Name]
		if !ok {
			f.fail(w, "didn't find section in config file")
			return
		}
		reply(sec)
	case "config/dump":
		reply(f.sections)
	case "config/listremotes":
		reply(map[string][]string{"remotes": slices.Sorted(maps.Keys(f.sections))})
	case "config/delete":
		delete(f.sections, in.Name)
		reply(map[string]any{})
	case "config/unset":
		var keys []string
		_ = json.Unmarshal(in.Parameters, &keys)
		for _, k := range keys {
			delete(f.sections[in.Name], k)
		}
		reply(map[string]any{})
	case "fscache/clear":
		reply(map[string]any{})
	case "mount/mount":
		name, _, _ := strings.Cut(in.Fs, ":")
		if _, ok := f.sections[name]; !ok {
			f.fail(w, "didn't find section in config file")
			return
		}
		f.mounts[in.MountPoint] = in.Fs
		f.vfs[in.MountPoint] = in.VfsOpt
		f.opts[in.MountPoint] = in.MountOpt
		reply(map[string]any{})
	case "mount/unmount":
		if f.unmountRefuse {
			f.fail(w, "device or resource busy")
			return
		}
		delete(f.mounts, in.MountPoint)
		reply(map[string]any{})
	case "mount/listmounts":
		var out []map[string]string
		for p, fs := range f.mounts {
			out = append(out, map[string]string{"Fs": fs, "MountPoint": p})
		}
		reply(map[string]any{"mountPoints": out})
	case "operations/list":
		f.lists = append(f.lists, in.Fs)
		params, path := f.remoteOf(in.Fs)
		switch {
		case params == nil:
			f.fail(w, "didn't find section in config file")
		case params["host"] == "down":
			f.fail(w, "couldn't connect SSH: dial tcp: connection refused")
		case params["host"] == "moved" && params[hostKeysKey] != fakeKey.Pin:
			f.fail(w, "couldn't connect SSH: ssh: handshake failed: host key mismatch")
		case path == "nope" || (params["type"] == "webdav" && strings.HasSuffix(params["url"], "/wrong")):
			f.fail(w, "error listing \"\": directory not found")
		case params["type"] == "smb" && path == "":
			reply(map[string]any{"list": []map[string]any{{"Name": "archiv", "IsDir": true}, {"Name": "fotos", "IsDir": true}, {"Name": "readme.txt"}}})
		default:
			reply(map[string]any{"list": []map[string]any{{"Name": "a"}, {"Name": "b"}}})
		}
	case "vfs/queue":
		reply(map[string]any{"queue": f.queue})
	case "vfs/queue-set-expiry":
		f.expired(in.Id)
		reply(map[string]any{})
	case "backend/command":
		// Encrypted names are the plain ones backwards.
		var out []string
		for _, p := range in.Arg {
			parts := strings.Split(p, "/")
			for i, name := range parts {
				b := []byte(name)
				slices.Reverse(b)
				parts[i] = string(b)
			}
			out = append(out, strings.Join(parts, "/"))
		}
		reply(map[string]any{"result": out})
	case "operations/about":
		reply(map[string]int64{"total": 100, "used": 40, "free": 60})
	case "operations/fsinfo":
		params, root := f.remoteOf(in.Fs)
		if params == nil {
			f.fail(w, "didn't find section in config file")
			return
		}
		name, _, _ := strings.Cut(in.Fs, ":")
		reply(map[string]any{"Name": name, "Root": path.Base(root), "Features": map[string]bool{"About": true, "PublicLink": params["type"] == "drive"}})
	case "operations/stat":
		key := in.Fs + in.Remote
		var item any
		if _, ok := f.stored[key]; ok {
			item = map[string]any{"Path": in.Remote, "IsDir": false, "Size": len(f.stored[key])}
		}
		for k := range f.stored {
			if strings.HasPrefix(k, key+"/") {
				item = map[string]any{"Path": in.Remote, "IsDir": true}
			}
		}
		reply(map[string]any{"item": item})
	case "operations/publiclink":
		reply(map[string]string{"url": "https://drive.example.org/" + in.Fs + in.Remote})
	case "operations/deletefile":
		if _, ok := f.stored[in.Fs+in.Remote]; !ok {
			f.fail(w, "object not found")
			return
		}
		delete(f.stored, in.Fs+in.Remote)
		reply(map[string]any{})
	case "operations/purge":
		for k := range f.stored {
			if strings.HasPrefix(k, in.Fs+in.Remote+"/") {
				delete(f.stored, k)
			}
		}
		reply(map[string]any{})
	default:
		f.t.Errorf("unexpected call %s", method)
		f.fail(w, "unknown method")
	}
}

// upload takes the files of a multipart form the way operations/uploadfile
// does, into the folder remote of fs.
func (f *fakeRC) upload(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	mr, err := r.MultipartReader()
	if err != nil {
		f.fail(w, "expecting multipart form: "+err.Error())
		return
	}
	for {
		part, err := mr.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			f.fail(w, err.Error())
			return
		}
		b, _ := io.ReadAll(part)
		f.stored[q.Get("fs")+strings.TrimPrefix(q.Get("remote")+"/"+part.FileName(), "/")] = string(b)
	}
	_ = json.NewEncoder(w).Encode(map[string]any{})
}

func (f *fakeRC) count() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.stored)
}

func (f *fakeRC) file(key string) string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.stored[key]
}

// driveQuestions plays rclone's Google Drive config: confirm the token,
// then the shared drive question.
func (f *fakeRC) driveQuestions(sec map[string]string, in rcIn) map[string]any {
	ask := func(state, name string, def string, required bool) map[string]any {
		return map[string]any{"State": state, "Option": map[string]any{"Name": name, "DefaultStr": def, "ValueStr": def, "Required": required, "Help": name + " help"}}
	}
	if in.Opt["continue"] != true {
		if sec["token"] != "" {
			return ask("*oauth-confirm", "config_refresh_token", "true", false)
		}
		return ask("*oauth-islocal", "config_is_local", "true", false)
	}
	result, _ := in.Opt["result"].(string)
	switch in.Opt["state"] {
	case "*oauth-confirm", "*oauth-islocal":
		if result != "false" {
			f.t.Errorf("%v answered %q, which would open a browser", in.Opt["state"], result)
		}
		if sec["token"] == "" {
			return ask("*oauth-token", "config_token", "", true)
		}
	case "*oauth-token":
		sec["token"] = result
	case "choose_drive":
		sec["drive_id"] = result
		return ask("teamdrive", "config_change_team_drive", "false", false)
	case "teamdrive":
		return map[string]any{"State": ""}
	}
	if strings.Contains(sec["token"], "two-drives") && sec["drive_id"] == "" {
		q := ask("choose_drive", "config_driveid", "mine", false)
		q["Option"].(map[string]any)["Examples"] = []map[string]string{{"Value": "mine", "Help": "My Drive"}, {"Value": "team", "Help": "Team Drive"}}
		return q
	}
	return ask("teamdrive", "config_change_team_drive", "false", false)
}

func (f *fakeRC) section(name string) map[string]string {
	f.mu.Lock()
	defer f.mu.Unlock()
	return maps.Clone(f.sections[name])
}

func (f *fakeRC) mounted(p string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	_, ok := f.mounts[p]
	return ok
}

// remotesBeside resolves the paths below the mount folder and closes the data
// folder that holds rclone's.
func remotesBeside(t *testing.T, cfg Config) *ccfs.Resolver {
	t.Helper()
	if err := os.MkdirAll(cfg.Dir, 0o755); err != nil {
		t.Fatal(err)
	}
	fs, err := ccfs.New(nil, ccfs.Source{Name: "Remotes", Mount: "/remotes", Root: cfg.Root})
	if err != nil {
		t.Fatal(err)
	}
	return fs.WithDataFolder(filepath.Dir(cfg.Dir))
}

type fixture struct {
	t    *testing.T
	h    http.Handler
	s    *Service
	rc   *fakeRC
	root string
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	base := t.TempDir()
	db, err := sql.Open("sqlite", filepath.Join(base, "main.sqlite"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	if _, err := migrate.Apply(context.Background(), db, migrate.Main); err != nil {
		t.Fatal(err)
	}
	cfg := Config{Root: filepath.Join(base, "remotes"), Dir: filepath.Join(base, "config", "rclone")}
	mounting := func(context.Context) (system.Mounting, error) {
		return system.Mounting{Automount: true, Cache: system.CacheWrites, CacheSize: 10}, nil
	}
	s := newService(cfg, store{db}, mounting)
	s.fs = remotesBeside(t, cfg)
	fake, client := newFakeRC(t)
	s.rc = client
	s.readKey = func(_ context.Context, host, _ string) (HostKey, error) {
		if host == "down" {
			return HostKey{}, errors.New("dial tcp: connection refused")
		}
		return fakeKey, nil
	}

	people := map[string]*users.User{"jdp": {ID: 1}, "anna": {ID: 2}}
	for name, u := range people {
		u.Username = name
	}
	people["jdp"].Permissions.Admin = true
	auth := func(_ http.ResponseWriter, r *http.Request) (*users.User, error) {
		if u, ok := people[r.Header.Get("X-User")]; ok {
			return u, nil
		}
		return nil, v1.Errorf(http.StatusUnauthorized, "login required")
	}
	router := v1.NewRouter(v1.Deps{DB: db}, auth)
	router.Contract("remotes", contract)
	bind(router, s)
	h, err := router.Handler()
	if err != nil {
		t.Fatal(err)
	}
	return &fixture{t: t, h: h, s: s, rc: fake, root: cfg.Root}
}

func (f *fixture) call(who, method, target string, body any, out any) int {
	f.t.Helper()
	var rd *strings.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			f.t.Fatal(err)
		}
		rd = strings.NewReader(string(b))
	} else {
		rd = strings.NewReader("")
	}
	req := httptest.NewRequest(method, target, rd)
	req.Header.Set("X-User", who)
	rec := httptest.NewRecorder()
	f.h.ServeHTTP(rec, req)
	if out != nil && rec.Code < 300 {
		if err := json.Unmarshal(rec.Body.Bytes(), out); err != nil {
			f.t.Fatalf("%s %s: %v in %s", method, target, err, rec.Body)
		}
	}
	if rec.Code >= 400 {
		f.t.Logf("%s %s: %d %s", method, target, rec.Code, strings.TrimSpace(rec.Body.String()))
	}
	return rec.Code
}
