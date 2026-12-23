package system

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/settings"
)

// Sources is what the sources page reads and saves. RestartNeeded is set
// while the saved sources differ from the ones the server runs with.
// Devices are the disks and pools Unraid reports, which admins see next to
// the sources without an index.
type Sources struct {
	Sources       []settings.StoredSource `json:"sources"`
	Devices       []Device                `json:"devices"`
	RestartNeeded bool                    `json:"restartNeeded"`
}

// Device is a disk or pool as the sources page lists it.
type Device struct {
	Name string `json:"name"`
	Path string `json:"path"`
}

func (s *service) sources() (Sources, error) {
	out, err := s.configured()
	if err != nil {
		return Sources{}, err
	}
	out.Devices = []Device{}
	for _, src := range s.deps.FS.Sources() {
		if src.Device {
			out.Devices = append(out.Devices, Device{Name: src.Name, Path: src.Mount})
		}
	}
	return out, nil
}

func (s *service) configured() (Sources, error) {
	running := make([]settings.StoredSource, 0, len(s.running()))
	for _, src := range s.running() {
		running = append(running, settings.DescribeSource(src))
	}
	file := s.sourcesFile()
	if file == "" {
		return Sources{Sources: running}, nil
	}
	saved, ok, err := settings.ReadStoredSources(file)
	if err != nil {
		return Sources{}, err
	}
	if !ok {
		return Sources{Sources: running}, nil
	}
	for i := range saved {
		if saved[i].Exclude == nil {
			saved[i].Exclude = []string{}
		}
	}
	return Sources{Sources: saved, RestartNeeded: !settings.SameSources(saved, running)}, nil
}

func (s *service) saveSources(list []settings.StoredSource) (Sources, error) {
	if err := cleanSources(list); err != nil {
		return Sources{}, err
	}
	// A source saved earlier may stay, since the resolver protects what it
	// shows and the page sends the whole list.
	old, _ := s.configured()
	for _, src := range list {
		saved := slices.ContainsFunc(old.Sources, func(o settings.StoredSource) bool { return filepath.Clean(o.Path) == src.Path })
		if info, err := os.Stat(src.Path); err != nil || !info.IsDir() {
			// The sentence for noFolder names no path, so it only fits the
			// folder being added.
			code := "sourceGone"
			if !saved {
				code = "noFolder"
			}
			return Sources{}, v1.Coded(http.StatusBadRequest, code, src.Path+" is not a folder on the server").With("path", src.Path)
		}
		if why := s.ownFolder(src.Path); why != nil && !saved {
			return Sources{}, why
		}
	}
	file := s.sourcesFile()
	if file == "" {
		return Sources{}, fmt.Errorf("the place for saved sources is unknown")
	}
	if err := settings.WriteStoredSources(file, list); err != nil {
		return Sources{}, err
	}
	return s.sources()
}

// ownFolder says why the folder dir belongs to the app itself, or returns nil.
func (s *service) ownFolder(dir string) *v1.Problem {
	switch {
	case s.deps.FS.InData(dir):
		return v1.Coded(http.StatusBadRequest, "ownFolder", dir+" holds CannonCommander's own data, so it cannot be a source").With("path", dir)
	case s.deps.FS.InImage(dir):
		return v1.Coded(http.StatusBadRequest, "programFolder", dir+" is part of the system CannonCommander runs on, so it cannot be a source").With("path", dir)
	}
	return nil
}

// cleanSources checks the list the way the settings page does and tidies
// paths and patterns, so saving twice gives the same file.
func cleanSources(list []settings.StoredSource) error {
	if len(list) == 0 {
		return v1.Coded(http.StatusBadRequest, "lastSource", "keep at least one source")
	}
	names := map[string]bool{}
	paths := map[string]bool{}
	for i := range list {
		s := &list[i]
		s.Name = strings.TrimSpace(s.Name)
		if s.Name == "" {
			return v1.Errorf(http.StatusBadRequest, "give every source a name")
		}
		if names[strings.ToLower(s.Name)] {
			return v1.Errorf(http.StatusBadRequest, "there is already a source called "+s.Name)
		}
		names[strings.ToLower(s.Name)] = true

		p := strings.TrimSpace(s.Path)
		if !filepath.IsAbs(p) {
			return v1.Coded(http.StatusBadRequest, "sourcePath", s.Name+": the folder needs a full path such as /mnt/user").With("name", s.Name)
		}
		s.Path = filepath.Clean(p)
		if paths[s.Path] {
			return v1.Errorf(http.StatusBadRequest, s.Path+" is already a source")
		}
		paths[s.Path] = true

		exclude := []string{}
		for _, raw := range s.Exclude {
			pat := strings.Trim(strings.TrimSpace(raw), "/")
			if pat == "" || slices.Contains(exclude, pat) {
				continue
			}
			if _, err := settings.ExcludeRule(pat); err != nil {
				return v1.Errorf(http.StatusBadRequest, err.Error())
			}
			exclude = append(exclude, pat)
		}
		s.Exclude = exclude
	}
	return nil
}
