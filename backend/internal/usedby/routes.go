package usedby

import (
	_ "embed"
	"net/http"
	"os"
	"path/filepath"
	"sync"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/dockerengine"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/unraid"
)

//go:embed openapi.yaml
var contract []byte

// ConfigFromEnv returns the places of a stock Unraid server with CC_VMS and
// CC_VMS_RUNNING applied. The views of the user shares follow the pools and
// disks Unraid has mounted, and there are none off Unraid.
func ConfigFromEnv() Config {
	svc := unraid.Default()
	c := Config{
		VMs: "/etc/libvirt/qemu", Running: "/var/run/libvirt/qemu",
		Mnt: filepath.ToSlash(filepath.Dir(svc.UserShares())),
		Views: func() []string {
			st, err := svc.State()
			if err != nil {
				return nil
			}
			return append([]string{"user", "user0"}, st.Devices()...)
		},
	}
	if _, err := os.Stat(dockerengine.Socket); err == nil {
		c.Docker = dockerengine.Socket
	}
	for env, dst := range map[string]*string{
		"CC_VMS":         &c.VMs,
		"CC_VMS_RUNNING": &c.Running,
	} {
		if v := os.Getenv(env); v != "" {
			*dst = v
		}
	}
	return c
}

var (
	defaultOnce sync.Once
	defaultSvc  *Service
)

// Default returns the service for the environment.
func Default() *Service {
	defaultOnce.Do(func() { defaultSvc = New(ConfigFromEnv()) })
	return defaultSvc
}

// Routes registers the contract and, when there is a resolver, the handler.
func Routes(r *v1.Router) {
	r.Contract("usedby", contract)
	if r.Deps().FS == nil {
		return
	}
	bind(r, Default())
}

func bind(r *v1.Router, svc *Service) {
	fsys := r.Deps().FS
	r.Handle("POST /usedby", func(w http.ResponseWriter, req *http.Request) error {
		var in struct {
			Paths []string `json:"paths"`
		}
		if err := v1.DecodeJSON(req, &in); err != nil {
			return err
		}
		u := v1.UserFrom(req)
		byReal := map[string]string{}
		var reals []string
		for _, p := range in.Paths {
			loc, err := fsys.Entry(u, p, ccfs.View)
			if err != nil || loc.Virtual() || loc.InArchive() {
				continue
			}
			real := filepath.ToSlash(loc.Real)
			byReal[real] = p
			reals = append(reals, real)
		}
		out := map[string][]User{}
		for real, users := range svc.Users(req.Context(), reals) {
			out[byReal[real]] = users
		}
		return v1.WriteJSON(w, req, http.StatusOK, map[string]any{"users": out})
	})
}
