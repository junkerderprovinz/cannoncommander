// Package usedby finds the containers and virtual machines that use a
// folder or file, so that nobody moves, renames or deletes it from under a
// running app without knowing.
package usedby

import (
	"cmp"
	"context"
	"net/http"
	"os"
	"path"
	"slices"
	"strings"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/dockerengine"
)

// Config says where the Docker engine and libvirt keep what they know. An
// empty field leaves that kind of user out.
type Config struct {
	Docker string
	// VMs holds a domain XML for each virtual machine, Running a copy of it
	// while the machine runs.
	VMs     string
	Running string
	// Mnt holds the user shares, and Views returns the folders below it that
	// each show them. Without Views no two paths mean the same folder.
	Mnt   string
	Views func() []string
}

// User is a container or a virtual machine that uses a path. At is where a
// container sees the path, or the disk, image or shared folder of a VM.
// Holds says the path is what the user uses or holds all of it, rather than
// lying inside it.
type User struct {
	Kind  string `json:"kind"`
	Name  string `json:"name"`
	State string `json:"state,omitempty"`
	At    string `json:"at"`
	Holds bool   `json:"holds,omitempty"`
}

// Service answers which users a path has.
type Service struct {
	cfg    Config
	docker *dockerengine.Engine
	// self are the IDs the app's own container may go by.
	self []string
}

// New returns the service for cfg.
func New(cfg Config) *Service {
	s := &Service{cfg: cfg}
	if cfg.Docker != "" {
		s.docker = dockerengine.Dial(cfg.Docker)
	}
	mountinfo, _ := os.ReadFile("/proc/self/mountinfo")
	host, _ := os.Hostname()
	s.self = selfIDs(string(mountinfo), host)
	return s
}

// use is one thing a user holds: a container's bind mount or a VM's disk or
// shared folder. dest is the path inside the container.
type use struct {
	user User
	src  string
	dest string
}

// Users returns the users of each path that has any. The paths are paths
// on the server. A Docker engine or libvirt that cannot be asked counts as
// one without users.
func (s *Service) Users(ctx context.Context, paths []string) map[string][]User {
	uses := append(s.containerUses(ctx), s.vmUses()...)
	l := layout{mnt: s.cfg.Mnt}
	if s.cfg.Views != nil {
		l.views = s.cfg.Views()
	}
	out := map[string][]User{}
	for _, p := range paths {
		var found []User
		for _, u := range uses {
			rel, ok := l.hit(p, u.src)
			if !ok {
				continue
			}
			user := u.user
			user.Holds = rel == ""
			if u.user.Kind == "container" {
				user.At = path.Join(u.dest, rel)
			}
			if !slices.Contains(found, user) {
				found = append(found, user)
			}
		}
		if len(found) > 0 {
			slices.SortStableFunc(found, func(a, b User) int {
				return cmp.Or(cmp.Compare(a.Kind, b.Kind), strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name)))
			})
			out[p] = found
		}
	}
	return out
}

type mount struct {
	Type        string
	Source      string
	Destination string
}

type container struct {
	ID     string `json:"Id"`
	Names  []string
	State  string
	Mounts []mount
}

func (s *Service) containerUses(ctx context.Context) []use {
	if s.docker == nil {
		return nil
	}
	var list []container
	if err := s.docker.Do(ctx, http.MethodGet, "/containers/json?all=1", nil, &list); err != nil {
		return nil
	}
	var out []use
	for _, c := range list {
		if s.isSelf(c.ID) || len(c.Names) == 0 {
			continue
		}
		name := strings.TrimPrefix(c.Names[0], "/")
		for _, m := range c.Mounts {
			if m.Type == "bind" {
				out = append(out, use{user: User{Kind: "container", Name: name, State: c.State}, src: m.Source, dest: m.Destination})
			}
		}
	}
	return out
}

func (s *Service) isSelf(id string) bool {
	for _, self := range s.self {
		if strings.HasPrefix(id, self) {
			return true
		}
	}
	return false
}
