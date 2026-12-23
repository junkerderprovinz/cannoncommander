package remotes

import (
	"context"
	"encoding/csv"
	"maps"
	"net/http"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
)

// wrapping are the options that name other remotes or folders.
var wrapping = []string{"remote", "upstreams", "remotes", "tmp_upload_path"}

// maxWraps ends a circle of remotes. What is wrapped deeper counts as the
// whole disk.
const maxWraps = 8

const inlineValue = `(?:"(?:[^"]|"")*"|'(?:[^']|'')*'|[^:,"'][^:,]*|)`

var (
	// remoteHead splits name: or :type,option=value: from the path behind it.
	remoteHead   = regexp.MustCompile(`^(:?[^:,/\\]+)((?:,[\w.]+(?:=` + inlineValue + `)?)*):`)
	inlineOption = regexp.MustCompile(`,([\w.]+)(?:=(` + inlineValue + `))?`)
	// unionMode is what a union allows for the upstream it ends.
	unionMode = regexp.MustCompile(`:(ro|nc|writeback)$`)
)

// checkFolder refuses a remote that opens the app's own data or programs, which
// the file manager protects by their path and would hand out below the mount
// folder. A saved remote may keep the folder it opens already.
func (s *Service) checkFolder(ctx context.Context, r, was row, set, stored map[string]string) error {
	changed := slices.ContainsFunc(wrapping, func(k string) bool {
		v, given := set[k]
		return given && v != stored[k]
	})
	if r.Type == was.Type && r.Path == was.Path && !changed {
		return nil
	}
	params := map[string]string{}
	maps.Copy(params, stored)
	maps.Copy(params, set)
	for _, dir := range s.folders(ctx, r.Type, r.Path, params, 0) {
		if s.fs.HoldsData(dir, s.cfg.Dir) {
			return v1.Errorf(http.StatusBadRequest, dir+" holds CannonCommander's own data, so a remote cannot open it")
		}
		if s.fs.HoldsPrograms(dir) {
			return v1.Errorf(http.StatusBadRequest, dir+" holds programs CannonCommander runs, so a remote cannot open it")
		}
	}
	return nil
}

// folders lists the folders on this server that a remote of type typ opens at
// dir, through all the remotes it wraps.
func (s *Service) folders(ctx context.Context, typ, dir string, params map[string]string, depth int) []string {
	if typ == "local" {
		return []string{dir}
	}
	if depth == maxWraps {
		return []string{"/"}
	}
	if typ == "combine" {
		_, dir, _ = strings.Cut(strings.Trim(dir, "/"), "/")
	}
	var out []string
	for _, k := range wrapping {
		if params[k] == "" {
			continue
		}
		for _, fs := range wrapped(typ, k, params[k]) {
			out = append(out, s.opened(ctx, fs, dir, depth)...)
		}
	}
	return out
}

// wrapped splits an option of a wrapping remote into the remotes it names.
func wrapped(typ, option, value string) []string {
	if option != "upstreams" && option != "remotes" {
		return []string{value}
	}
	r := csv.NewReader(strings.NewReader(value))
	r.Comma = ' '
	list, _ := r.Read()
	for i, fs := range list {
		if typ == "combine" {
			_, list[i], _ = strings.Cut(fs, "=")
		} else {
			list[i] = unionMode.ReplaceAllString(fs, "")
		}
	}
	return list
}

// opened lists the folders on this server behind dir in fs, which is a
// folder, a saved remote or one written out.
func (s *Service) opened(ctx context.Context, fs, dir string, depth int) []string {
	head := remoteHead.FindStringSubmatch(fs)
	if head == nil || filepath.IsAbs(fs) {
		return []string{below(fs, dir)}
	}
	dir = below(fs[len(head[0]):], dir)
	typ, inline := strings.CutPrefix(head[1], ":")
	params := map[string]string{}
	if !inline {
		if sec, err := s.section(ctx, head[1]); err == nil {
			params = sec
		}
	}
	for _, o := range inlineOption.FindAllStringSubmatch(head[2], -1) {
		params[o[1]] = unquote(o[2])
	}
	if !inline {
		typ = params["type"]
	}
	// A remote nobody saved yet may turn out to be a folder here.
	if typ == "" {
		return []string{dir}
	}
	return s.folders(ctx, typ, dir, params, depth+1)
}

// below joins dir to root as rclone does, where .. ends at root and a dir
// without a slash stays relative when root is empty.
func below(root, dir string) string {
	clean := path.Clean("/" + dir)
	if !strings.HasPrefix(dir, "/") {
		clean = clean[1:]
	}
	return path.Join(root, clean)
}

func unquote(v string) string {
	if v == "" || v[0] != '"' && v[0] != '\'' {
		return v
	}
	q := v[:1]
	return strings.ReplaceAll(v[1:len(v)-1], q+q, q)
}
