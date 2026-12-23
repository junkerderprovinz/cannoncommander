package ccfs

import (
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
)

// held is what can be read but not changed: the programs the server runs and,
// in the container, the folders of its image. mapped are the folders of the
// host inside those, which belong to the user. The paths are all on disk or all
// of the API.
type held struct{ files, folders, mapped []string }

// has reports whether p is held. in tells whether its first path is the second
// or lies below it.
func (h held) has(p string, in func(p, base string) bool) bool {
	covers := func(base string) bool { return in(p, base) }
	return slices.ContainsFunc(h.files, covers) ||
		slices.ContainsFunc(h.folders, covers) && !slices.ContainsFunc(h.mapped, covers)
}

// below reports whether something held lies below p.
func (h held) below(p string, in func(p, base string) bool) bool {
	lies := func(f string) bool { return in(f, p) }
	return slices.ContainsFunc(h.files, lies) || slices.ContainsFunc(h.folders, lies)
}

func onDisk(p, base string) bool { return inside(base, p) }

// WithPrograms returns a copy of r that lets nobody change files, the programs
// the server runs, or anything in folders, those of the container's image. An
// admin who could would run any program with the server's rights, past the
// switch of the terminal.
func (r *Resolver) WithPrograms(files, folders []string) *Resolver {
	h := held{files: withFollowed(files), folders: withFollowed(folders)}
	if table, err := os.ReadFile("/proc/self/mountinfo"); err == nil {
		h.mapped = mountsIn(string(table), h.folders)
	}
	return r.withHeld(h)
}

func (r *Resolver) withHeld(h held) *Resolver {
	next := *r.current()
	next.held = h
	next.linked = linkedRoots(next.configured)
	next.close()
	return r.withSet(&next)
}

// mountsIn reads the mount table in mountinfo and returns the mounts below
// folders, apart from the kernel's own.
func mountsIn(mountinfo string, folders []string) []string {
	var out []string
	for line := range strings.SplitSeq(mountinfo, "\n") {
		f := strings.Fields(line)
		if len(f) < 5 {
			continue
		}
		at := unescapeMount(f[4])
		below := func(base string) bool { return at != base && within(at, base) }
		if slices.ContainsFunc(folders, below) && !slices.ContainsFunc([]string{"/dev", "/proc", "/sys"}, below) {
			out = append(out, at)
		}
	}
	return out
}

// isHeld reports whether p is a program of the server or lies in its image.
func (r *Resolver) isHeld(p string) bool {
	outer, _, _ := strings.Cut(p, ArchiveSep)
	return r.current().heldAt.has(outer, within)
}

// holdsHeld reports whether a program of the server or its image lies below p.
func (r *Resolver) holdsHeld(p string) bool { return r.current().heldAt.below(p, within) }

// InImage reports whether the folder dir on disk, with its links followed, lies
// in the container's image.
func (r *Resolver) InImage(dir string) bool {
	real, err := followed(dir)
	return err == nil && r.current().held.has(real, onDisk)
}

// HoldsPrograms reports whether changes in the folder dir on disk, with its
// links followed, could reach a program the server runs. A link to nowhere
// counts, since what it names can still appear there.
func (r *Resolver) HoldsPrograms(dir string) bool {
	real, err := followed(dir)
	h := r.current().held
	return err != nil || h.has(real, onDisk) || h.below(real, onDisk)
}

// linkedRoots maps the root of each source that is reached through a link to
// the folder it leads to. A network drive may take long to answer.
func linkedRoots(sources []*Source) map[string]string {
	out := map[string]string{}
	for _, s := range sources {
		if remoteRoot(s.Root) {
			continue
		}
		if real, err := followed(s.Root); err == nil && real != s.Root {
			out[s.Root] = real
		}
	}
	return out
}

// placesOf returns the API paths where the sources show the paths in disk.
func (s *sourceSet) placesOf(disk []string) []string {
	var out []string
	for _, src := range s.sources {
		out = append(out, placesIn(src.Mount, src.Root, disk)...)
		if real, ok := s.linked[src.Root]; ok {
			out = append(out, placesIn(src.Mount, real, disk)...)
		}
	}
	return out
}

// placesIn returns the API paths of those paths in disk that lie in root, the
// folder that shows up at mount. When root lies in one of them, that is mount.
func placesIn(mount, root string, disk []string) []string {
	var out []string
	for _, d := range disk {
		if inside(d, root) {
			out = append(out, mount)
		} else if rel, err := filepath.Rel(root, d); err == nil && inside(root, d) {
			out = append(out, path.Join(mount, filepath.ToSlash(rel)))
		}
	}
	return out
}
