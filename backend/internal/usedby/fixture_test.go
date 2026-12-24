package usedby

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/dockerengine"
)

// engine is a docker engine in memory that lists its containers.
type engine struct{ containers []container }

func (e *engine) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet || r.URL.Path != "/containers/json" || r.URL.Query().Get("all") != "1" {
		w.WriteHeader(http.StatusNotImplemented)
		return
	}
	_ = json.NewEncoder(w).Encode(e.containers)
}

// box is a server with an engine in memory and libvirt's folders on disk.
type box struct {
	t      *testing.T
	engine *engine
	svc    *Service
}

func newBox(t *testing.T) *box {
	t.Helper()
	root := t.TempDir()
	b := &box{t: t, engine: &engine{}}
	srv := httptest.NewServer(b.engine)
	t.Cleanup(srv.Close)
	b.svc = New(Config{
		VMs: filepath.Join(root, "qemu"), Running: filepath.Join(root, "run"),
		Mnt: "/mnt", Views: func() []string { return tower.views },
	})
	b.svc.docker = dockerengine.New(srv.Client(), srv.URL)
	return b
}

// ctr is a container with bind mounts given as pairs of source and
// destination.
func ctr(id, name, state string, binds ...string) container {
	c := container{ID: id, Names: []string{"/" + name}, State: state}
	for i := 0; i+1 < len(binds); i += 2 {
		c.Mounts = append(c.Mounts, mount{Type: "bind", Source: binds[i], Destination: binds[i+1]})
	}
	return c
}

func (b *box) write(path, body string) {
	b.t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		b.t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		b.t.Fatal(err)
	}
}

// vm keeps a domain as Unraid's VM manager does, running or not.
func (b *box) vm(name string, running bool, devices string) {
	body := "<domain type='kvm'>\n  <name>" + name + "</name>\n  <devices>\n" + devices + "  </devices>\n</domain>\n"
	b.write(filepath.Join(b.svc.cfg.VMs, name+".xml"), body)
	if running {
		b.write(filepath.Join(b.svc.cfg.Running, name+".xml"), body)
	}
}

func (b *box) users(paths ...string) map[string][]User {
	return b.svc.Users(b.t.Context(), paths)
}
