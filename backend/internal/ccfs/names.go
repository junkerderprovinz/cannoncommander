package ccfs

import (
	"os"
	"path"
	"path/filepath"
	"slices"
	"strconv"
	"strings"

	"github.com/gtsteffaniak/go-logger/logger"
)

// BinName is the trash folder of a share, PartSuffix marks a file that is still
// being written.
const (
	BinName    = ".cc-trash"
	PartSuffix = ".cc-part"
)

// Reserved reports the names the app keeps for itself. Nobody gets at them
// through a path, because a bin holds other people's files and a part file is
// written to without another look at its rights.
func Reserved(name string) bool {
	return name == BinName || strings.HasPrefix(name, ".") && strings.HasSuffix(name, PartSuffix)
}

// dataMarker marks the folder of the app's data, so the folder can be told apart
// when a source shows it under another path than the app knows it by.
const dataMarker = ".cc-data"

// WithDataFolder returns a copy of r that keeps everybody out of dir, the folder
// that holds the database and the config. Whoever could read it would have the
// API tokens and two factor secrets of all users, and could write in a config
// that turns the sign in off. A container sees this folder as /config, while a
// share on the same disk usually shows it under appdata, so the places a source
// usually has it are searched for the marker, and the mounts of the container
// tell where else it shows up. A configured source in the folder is left out.
func (r *Resolver) WithDataFolder(dir string) *Resolver {
	if abs, err := filepath.Abs(dir); err == nil {
		dir = abs
	}
	if err := os.WriteFile(filepath.Join(dir, dataMarker), nil, 0o600); err != nil {
		logger.Warningf("cannot mark the data folder: %v", err)
	}
	places := []string{dir}
	if data, err := os.ReadFile("/proc/self/mountinfo"); err == nil {
		places = append(places, mountedElsewhere(string(data), dir)...)
	}
	next := *r.current()
	next.data = withFollowed(places)
	next.configured = slices.DeleteFunc(slices.Clone(next.configured), func(s *Source) bool {
		if remoteRoot(s.Root) {
			return false
		}
		if root, err := followed(s.Root); err != nil || !inData(root, next.data) {
			return false
		}
		logger.Warningf("source %s is left out: %s holds CannonCommander's own data", s.Name, s.Root)
		return true
	})
	next.marked = nil
	next = *next.laidOut()
	for _, s := range next.sources {
		// Looking into a disk for the marker would wake it. A disk or pool
		// holds the folder where the user shares have it. A network drive
		// answers each folder slowly while its cache is cold, and only the
		// data of another instance could lie there.
		if s.Device || remoteRoot(s.Root) {
			continue
		}
		for _, rel := range markedFolders(s.Root) {
			next.marked = append(next.marked, path.Join(s.Mount, rel))
		}
		if root, err := followed(s.Root); err == nil {
			next.marked = append(next.marked, placesIn(s.Mount, root, next.data)...)
		}
	}
	next.close()
	return r.withSet(&next)
}

// close finds the closed paths: the marked ones, those where a source holds the
// data, and those of them that lie in the user shares or on a disk or pool also
// on all the others.
func (s *sourceSet) close() {
	paths := slices.Clone(s.marked)
	for _, src := range s.sources {
		paths = append(paths, placesIn(src.Mount, src.Root, s.data)...)
	}
	s.closed = append(paths, s.onEveryVolume(paths)...)
	slices.Sort(s.closed)
	s.closed = slices.Compact(s.closed)
}

// placesIn returns the API paths of those folders in data that lie in root, the
// folder on disk that shows up at mount. A root inside one is closed as a whole.
func placesIn(mount, root string, data []string) []string {
	var out []string
	for _, d := range data {
		if inside(d, root) {
			out = append(out, mount)
		} else if rel, err := filepath.Rel(root, d); err == nil && inside(root, d) {
			out = append(out, path.Join(mount, filepath.ToSlash(rel)))
		}
	}
	return out
}

// onEveryVolume returns the paths in the user shares and on each disk and pool
// for those of paths that lie in one of them, since a share folder has the
// same path on all of them.
func (s *sourceSet) onEveryVolume(paths []string) []string {
	var volumes []string
	for _, src := range s.sources {
		if src.Device || src.Mount == "/mnt/user" {
			volumes = append(volumes, src.Mount)
		}
	}
	var out []string
	for _, p := range paths {
		for _, v := range volumes {
			rest, ok := strings.CutPrefix(p, v+"/")
			if !ok {
				continue
			}
			for _, w := range volumes {
				out = append(out, path.Join(w, rest))
			}
		}
	}
	return out
}

// mountedElsewhere reads the mount table in mountinfo and returns the other
// paths where the folder dir can be reached, such as /mnt/cache/appdata/x for a
// /config that the container got from that folder.
func mountedElsewhere(mountinfo, dir string) []string {
	type mount struct{ dev, root, at string }
	var mounts []mount
	for line := range strings.SplitSeq(mountinfo, "\n") {
		f := strings.Fields(line)
		if len(f) < 5 {
			continue
		}
		mounts = append(mounts, mount{dev: f[2], root: unescapeMount(f[3]), at: unescapeMount(f[4])})
	}
	var home *mount
	for i, m := range mounts {
		if within(dir, m.at) && (home == nil || len(m.at) >= len(home.at)) {
			home = &mounts[i]
		}
	}
	if home == nil {
		return nil
	}
	inFs := path.Join(home.root, strings.TrimPrefix(dir, home.at))
	var out []string
	for _, m := range mounts {
		if m.dev != home.dev || m.at == home.at || !within(inFs, m.root) {
			continue
		}
		p := path.Join(m.at, strings.TrimPrefix(inFs, m.root))
		if !slices.Contains(out, p) {
			out = append(out, p)
		}
	}
	return out
}

// unescapeMount undoes the octal escapes mountinfo writes for spaces, tabs,
// newlines and backslashes in a path.
func unescapeMount(s string) string {
	if !strings.Contains(s, `\`) {
		return s
	}
	var b strings.Builder
	for i := 0; i < len(s); i++ {
		if s[i] == '\\' && i+3 < len(s) {
			if n, err := strconv.ParseUint(s[i+1:i+4], 8, 8); err == nil {
				b.WriteByte(byte(n))
				i += 3
				continue
			}
		}
		b.WriteByte(s[i])
	}
	return b.String()
}

// markedFolders looks in the folders directly in root and in those of its
// appdata, where a container's data lives on Unraid.
func markedFolders(root string) []string {
	var found []string
	for _, parent := range []string{"", "appdata"} {
		entries, err := os.ReadDir(filepath.Join(root, parent))
		if err != nil {
			continue
		}
		for _, e := range entries {
			if _, err := os.Stat(filepath.Join(root, parent, e.Name(), dataMarker)); err == nil {
				found = append(found, path.Join(parent, e.Name()))
			}
		}
	}
	return found
}

// isClosed reports whether p lies in the app's data.
func (r *Resolver) isClosed(p string) bool {
	closed := r.current().closed
	if len(closed) == 0 {
		return false
	}
	outer, _, _ := strings.Cut(p, ArchiveSep)
	return slices.ContainsFunc(closed, func(c string) bool { return within(outer, c) })
}

// holdsClosed reports whether the app's data lies below p.
func (r *Resolver) holdsClosed(p string) bool {
	return slices.ContainsFunc(r.current().closed, func(c string) bool { return within(c, p) })
}

// HoldsData reports whether the folder dir on disk, with its links followed,
// lies in the app's data or in one of the folders in also, or holds one of
// them. A link to nowhere counts, since what it names can still appear there.
func (r *Resolver) HoldsData(dir string, also ...string) bool {
	real, err := followed(dir)
	if err != nil {
		return true
	}
	folders := append(r.dataFolders(), withFollowed(also)...)
	return inData(real, folders) || slices.ContainsFunc(folders, func(f string) bool { return inside(real, f) })
}

// InData reports whether the folder dir on disk, with its links followed, is
// the app's data folder or lies in it.
func (r *Resolver) InData(dir string) bool {
	real, err := followed(dir)
	return err == nil && inData(real, r.dataFolders())
}

// dataFolders are the folders on disk that hold the app's data, by the paths
// the app knows and by those the sources show.
func (r *Resolver) dataFolders() []string {
	cur := r.current()
	folders := slices.Clone(cur.data)
	for _, c := range cur.closed {
		if loc, err := r.Resolve(c); err == nil {
			folders = append(folders, filepath.Join(loc.Source.Root, filepath.FromSlash(loc.Index)))
		}
	}
	return withFollowed(folders)
}

// inData reports whether dir lies in one of folders or below a marker.
func inData(dir string, folders []string) bool {
	if slices.ContainsFunc(folders, func(f string) bool { return inside(f, dir) }) {
		return true
	}
	for {
		if exists(filepath.Join(dir, dataMarker)) {
			return true
		}
		up := filepath.Dir(dir)
		if up == dir {
			return false
		}
		dir = up
	}
}

// withFollowed returns dirs and the folders their links lead to.
func withFollowed(dirs []string) []string {
	out := slices.Clone(dirs)
	for _, d := range dirs {
		if real, err := followed(d); err == nil && real != d {
			out = append(out, real)
		}
	}
	return out
}

func followed(dir string) (string, error) {
	abs, err := filepath.Abs(dir)
	if err != nil {
		return "", err
	}
	return evalExisting(abs)
}

func reservedPath(p string) bool {
	if !strings.Contains(p, ".cc-") {
		return false
	}
	outer, _, _ := strings.Cut(p, ArchiveSep)
	for seg := range strings.SplitSeq(outer, "/") {
		if Reserved(seg) {
			return true
		}
	}
	return false
}

// FreeName returns name, or when dir already holds an entry by that name
// the first free "name (n).ext", as the prototype names a second copy.
func FreeName(dir, name string) string {
	if !exists(filepath.Join(dir, name)) {
		return name
	}
	base, ext := name, ""
	if dot := strings.LastIndex(name, "."); dot > 0 {
		base, ext = name[:dot], name[dot:]
	}
	for n := 1; ; n++ {
		c := base + " (" + strconv.Itoa(n) + ")" + ext
		if !exists(filepath.Join(dir, c)) {
			return c
		}
	}
}

func exists(p string) bool {
	_, err := os.Lstat(p)
	return err == nil
}

// ValidName reports whether name can be one entry in a folder.
func ValidName(name string) bool {
	return name != "" && name != "." && name != ".." && len(name) <= 255 &&
		!strings.ContainsAny(name, "/\x00") && !strings.Contains(name, ArchiveSep)
}

// OpenRegular opens a file for reading if it is a plain file, for walks over
// what the index knows, where a link could be anything by now.
func OpenRegular(name string) (*os.File, error) {
	f, err := os.OpenFile(name, os.O_RDONLY|noFollow, 0)
	if err != nil {
		return nil, err
	}
	info, err := f.Stat()
	if err == nil && !info.Mode().IsRegular() {
		err = ErrEscape
	}
	if err != nil {
		f.Close()
		return nil, err
	}
	return f, nil
}

// OpenPart opens a part file for writing. A part file gets written without a
// new check of the path, so a link in its place would pass the bytes on to
// whatever it points at.
func OpenPart(name string, flag int) (*os.File, error) {
	f, err := os.OpenFile(name, flag|noFollow, 0o666)
	if err != nil {
		return nil, err
	}
	info, err := f.Stat()
	if err == nil && (!info.Mode().IsRegular() || !singleLink(info)) {
		err = ErrEscape
	}
	if err != nil {
		f.Close()
		return nil, err
	}
	return f, nil
}
