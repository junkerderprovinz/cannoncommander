package usedby

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/database/users"
)

type hiddenRules struct{ path string }

func (r hiddenRules) Effect(_ *users.User, p string) ccfs.Effect {
	if p == r.path || strings.HasPrefix(p, r.path+"/") {
		return ccfs.Hidden
	}
	return ccfs.Open
}

func TestAUserLearnsOnlyAboutPathsTheyCanSee(t *testing.T) {
	b := newBox(t)
	root := t.TempDir()
	for _, d := range []string{"appdata/plex", "private/vault"} {
		if err := os.MkdirAll(filepath.Join(root, d), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	real := func(rel string) string { return filepath.ToSlash(filepath.Join(root, rel)) }
	b.engine.containers = []container{
		ctr("a1", "plex", "running", real("appdata/plex"), "/config"),
		ctr("a2", "vault", "running", real("private/vault"), "/data"),
	}
	fsys, err := ccfs.New(hiddenRules{"/mnt/user/private"}, ccfs.Source{Name: "user", Mount: "/mnt/user", Root: root})
	if err != nil {
		t.Fatal(err)
	}
	anna := &users.User{Username: "anna", BackendScopes: []users.BackendScope{{Path: root, Scope: "/", Permissions: users.SourceFilePermissions{View: true}}}}
	r := v1.NewRouter(v1.Deps{FS: fsys}, func(http.ResponseWriter, *http.Request) (*users.User, error) { return anna, nil })
	r.Contract("usedby", contract)
	bind(r, b.svc)
	h, err := r.Handler()
	if err != nil {
		t.Fatal(err)
	}

	body := `{"paths":["/mnt/user/appdata","/mnt/user/private","/mnt/user/private/vault","/mnt/user/../etc"]}`
	req := httptest.NewRequest(http.MethodPost, "/usedby", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	var out struct{ Users map[string][]User }
	if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil || rec.Code != http.StatusOK {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
	if len(out.Users) != 1 || len(out.Users["/mnt/user/appdata"]) != 1 || out.Users["/mnt/user/appdata"][0].Name != "plex" {
		t.Errorf("got %s", rec.Body)
	}
}
