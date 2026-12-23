package remotes

import (
	"context"
	"encoding/csv"
	"io/fs"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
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

var (
	errEncoding = v1.Coded(http.StatusBadRequest, "optionLocal", "a remote on a folder of this server cannot set its own encoding").With("option", "encoding")
	errName     = v1.Coded(http.StatusBadRequest, "badName", "this file name is not valid UTF-8")
	errUploads  = v1.Coded(http.StatusBadRequest, "optionLocal", "a cache over a folder of this server cannot use tmp_upload_path").With("option", "tmp_upload_path")
)

// checkFolder refuses a remote that opens the app's own data or programs, which
// the file manager protects by their path and would hand out below the mount
// folder.
func (s *Service) checkFolder(ctx context.Context, typ, dir string, params map[string]string) error {
	to, err := s.behind(ctx, typ, params, 0)
	if err != nil || to == nil {
		return err
	}
	dirs, err := to(dir)
	if err != nil {
		return err
	}
	for _, dir := range dirs {
		shown := dir
		if shown == "" {
			shown, _ = os.Getwd()
		}
		if s.fs.HoldsData(dir, s.cfg.Dir) {
			return v1.Coded(http.StatusBadRequest, "ownFolder", shown+" holds CannonCommander's own data, so a remote cannot open it").With("path", shown)
		}
		if s.fs.HoldsPrograms(dir) {
			return v1.Coded(http.StatusBadRequest, "programFolder", shown+" holds programs CannonCommander runs, so a remote cannot open it").With("path", shown)
		}
	}
	return nil
}

// behind tells where the paths on a remote of type typ lead on this server,
// through all the remotes it wraps. It is nil for a remote that opens no folder
// here.
func (s *Service) behind(ctx context.Context, typ string, params map[string]string, depth int) (ccfs.Behind, error) {
	if typ == "local" {
		if params["encoding"] != "" {
			return nil, errEncoding
		}
		return func(p string) ([]string, error) { return slices.Compact([]string{p, nameOnDisk(p)}), nil }, nil
	}
	if depth >= maxWraps {
		return func(string) ([]string, error) { return []string{"/"}, nil }, nil
	}
	var wraps []ccfs.Behind
	for _, k := range wrapping {
		if params[k] == "" {
			continue
		}
		for _, fs := range wrapped(k, params[k]) {
			name := ""
			switch typ {
			case "combine":
				name, fs, _ = strings.Cut(fs, "=")
			case "union":
				fs = unionMode.ReplaceAllString(fs, "")
			}
			to, err := s.opened(ctx, fs, depth)
			if err != nil {
				return nil, err
			}
			if to == nil {
				continue
			}
			if typ == "combine" {
				to = under(name, to)
			}
			if k == "remote" && params["tmp_upload_path"] != "" {
				return nil, errUploads
			}
			wraps = append(wraps, to)
		}
	}
	if len(wraps) == 0 {
		return nil, nil
	}
	to := all(wraps)
	switch typ {
	case "alias", "archive", "cache", "combine", "hasher", "union":
		return to, nil
	case "crypt":
		return s.encrypted(params, to), nil
	}
	return withLinks(to), nil
}

func all(wraps []ccfs.Behind) ccfs.Behind {
	return func(p string) ([]string, error) {
		var out []string
		for _, to := range wraps {
			places, err := to(p)
			if err != nil {
				return nil, err
			}
			out = append(out, places...)
		}
		return out, nil
	}
}

// under is what a combine shows of one upstream, in a folder called name.
func under(name string, to ccfs.Behind) ccfs.Behind {
	return func(p string) ([]string, error) {
		top, rest, _ := strings.Cut(strings.Trim(p, "/"), "/")
		if top != "" && top != name {
			return nil, nil
		}
		return to(rest)
	}
}

// encrypted adds the names a crypt remote uses. rclone works them out from the
// parameters alone, so the call opens nothing but an empty remote in memory.
func (s *Service) encrypted(params map[string]string, to ccfs.Behind) ccfs.Behind {
	fs := ":crypt,remote=':memory:'"
	for _, k := range []string{"directory_name_encryption", "filename_encoding", "filename_encryption", "password", "password2", "suffix"} {
		if params[k] != "" {
			fs += "," + k + "=" + quoteValue(params[k])
		}
	}
	fs += ":"
	var mu sync.Mutex
	known := map[string]string{}
	return func(p string) ([]string, error) {
		places, err := to(p)
		if err != nil || strings.Trim(p, "/") == "" {
			return places, err
		}
		if !utf8.ValidString(p) {
			return nil, errName
		}
		mu.Lock()
		name, ok := known[p]
		mu.Unlock()
		if !ok {
			if name, err = s.encode(fs, p); err != nil {
				return nil, err
			}
			mu.Lock()
			if len(known) == maxNames {
				clear(known)
			}
			known[p] = name
			mu.Unlock()
		}
		hidden, err := to(name)
		return append(places, hidden...), err
	}
}

// maxNames is how many encrypted names are kept for each remote.
const maxNames = 10000

// encode is the name the crypt remote fs gives p.
func (s *Service) encode(fs, p string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	var out struct {
		Result []string `json:"result"`
	}
	err := s.rc.call(ctx, "backend/command", map[string]any{"command": "encode", "fs": fs, "arg": []string{p}}, &out)
	if err != nil {
		return "", scrub(err, fs)
	}
	return out.Result[0], nil
}

// withLinks is for remotes that keep a file under names of their own beside the
// one they show, any of which could be a link.
func withLinks(to ccfs.Behind) ccfs.Behind {
	return func(p string) ([]string, error) {
		places, err := to(p)
		if err != nil || strings.Trim(p, "/") == "" {
			return places, err
		}
		for _, file := range places {
			dir := filepath.Dir(file)
			entries, _ := os.ReadDir(dir)
			for _, e := range entries {
				if e.Type()&fs.ModeSymlink != 0 {
					places = append(places, filepath.Join(dir, e.Name()))
				}
			}
		}
		return places, nil
	}
}

// nameOnDisk is the name rclone's local remote gives a file it shows as p. rclone
// shows control characters as symbols, and marks a real symbol with a quote rune.
func nameOnDisk(p string) string {
	if !strings.ContainsFunc(p, func(r rune) bool { return r == quoteRune || controlSymbol(r) }) {
		return p
	}
	var b strings.Builder
	runes := []rune(p)
	for i := 0; i < len(runes); i++ {
		r, next := runes[i], rune(0)
		if i+1 < len(runes) {
			next = runes[i+1]
		}
		switch {
		case r == quoteRune && controlSymbol(next):
			b.WriteRune(next)
			i++
		case r == quoteRune:
			b.WriteString(string([]rune{quoteRune, quoteRune}))
			if next == quoteRune {
				i++
			}
		case r == '␡':
			b.WriteRune(0x7f)
		case controlSymbol(r):
			b.WriteRune(r - '␀')
		default:
			b.WriteRune(r)
		}
	}
	return b.String()
}

// quoteRune is what rclone puts before a symbol that is part of a name.
const quoteRune = '‛'

func controlSymbol(r rune) bool { return r > '␀' && r < '␠' || r == '␡' }

// wrapped splits an option of a wrapping remote into the remotes it names.
func wrapped(option, value string) []string {
	if option != "upstreams" && option != "remotes" {
		return []string{value}
	}
	r := csv.NewReader(strings.NewReader(value))
	r.Comma = ' '
	list, _ := r.Read()
	return list
}

// opened is behind for fs, which is a folder, a saved remote or one written out.
func (s *Service) opened(ctx context.Context, fs string, depth int) (ccfs.Behind, error) {
	head := remoteHead.FindStringSubmatch(fs)
	typ, root := "local", fs
	params := map[string]string{}
	if head != nil && !filepath.IsAbs(fs) {
		root = fs[len(head[0]):]
		var inline bool
		typ, inline = strings.CutPrefix(head[1], ":")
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
			typ = "local"
		}
	}
	to, err := s.behind(ctx, typ, params, depth+1)
	if err != nil || to == nil {
		return nil, err
	}
	return func(p string) ([]string, error) { return to(below(root, p)) }, nil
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
