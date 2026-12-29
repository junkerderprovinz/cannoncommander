//go:build desktop

package shellapi

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/gtsteffaniak/go-logger/logger"
	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/shortcut"
)

var (
	errNoStartMenu  = v1.Coded(http.StatusNotFound, "noStartMenu", "this computer has no Start menu")
	errNotStartable = v1.Coded(http.StatusBadRequest, "notAProgram", "only a program goes into the Start menu")
)

// startable are the types of programs that go into the Start menu.
var startable = []string{".exe", ".com", ".bat", ".cmd", ".msc"}

type startEntry struct{ file, target string }

// startEntries are the shortcuts right in the person's part of the Start
// menu. The folders in it belong to the programs that made them.
func startEntries(dir string) ([]startEntry, error) {
	files, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	var out []startEntry
	for _, f := range files {
		if f.IsDir() || shortcut.KindOf(f.Name()) != shortcut.Lnk {
			continue
		}
		file := filepath.Join(dir, f.Name())
		if sc, err := shortcut.Read(file); err == nil && !sc.Dir {
			out = append(out, startEntry{file, sc.Target})
		}
	}
	return out, nil
}

// startMenu is GET /shell/startmenu.
func (h *handlers) startMenu(w http.ResponseWriter, r *http.Request) error {
	dir := h.sys.startMenu()
	if dir == "" {
		return errNoStartMenu
	}
	return h.listStartMenu(w, r, dir)
}

func (h *handlers) listStartMenu(w http.ResponseWriter, r *http.Request, dir string) error {
	entries, err := startEntries(dir)
	if err != nil {
		return failure("reading the Start menu", err)
	}
	programs := []string{}
	for _, e := range entries {
		p := h.deps.FS.PathOf(e.target)
		if p == "" || slices.Contains(programs, p) {
			continue
		}
		if _, err := h.deps.FS.Check(v1.UserFrom(r), p, ccfs.View); err == nil {
			programs = append(programs, p)
		}
	}
	return v1.WriteJSON(w, r, http.StatusOK, map[string]any{"programs": programs})
}

// setStartMenu is PUT /shell/startmenu.
func (h *handlers) setStartMenu(w http.ResponseWriter, r *http.Request) error {
	dir := h.sys.startMenu()
	if dir == "" {
		return errNoStartMenu
	}
	var in struct {
		Path  string `json:"path"`
		There bool   `json:"there"`
	}
	if err := v1.DecodeJSON(r, &in); err != nil {
		return err
	}
	files, err := h.items(v1.UserFrom(r), []string{in.Path})
	if err != nil {
		return err
	}
	program := files[0]
	if info, err := os.Stat(program); err != nil || !info.Mode().IsRegular() || !slices.Contains(startable, strings.ToLower(filepath.Ext(program))) {
		return errNotStartable
	}
	entries, err := startEntries(dir)
	if err != nil {
		return failure("reading the Start menu", err)
	}
	entries = slices.DeleteFunc(entries, func(e startEntry) bool { return !strings.EqualFold(e.target, program) })
	if in.There && len(entries) == 0 {
		if err := shortcut.Write(freeEntry(dir, program), program, false); err != nil {
			return failure("adding "+program+" to the Start menu", err)
		}
		logger.Infof("added %s to the Start menu", program)
	}
	if !in.There {
		for _, e := range entries {
			if err := os.Remove(e.file); err != nil {
				return failure("taking "+program+" out of the Start menu", err)
			}
		}
		logger.Infof("took %s out of the Start menu", program)
	}
	return h.listStartMenu(w, r, dir)
}

// freeEntry names the shortcut after the program, with a number while
// another program has the name.
func freeEntry(dir, program string) string {
	name := strings.TrimSuffix(filepath.Base(program), filepath.Ext(program))
	file := filepath.Join(dir, name+".lnk")
	for n := 2; ; n++ {
		if _, err := os.Lstat(file); err != nil {
			return file
		}
		file = filepath.Join(dir, fmt.Sprintf("%s (%d).lnk", name, n))
	}
}
