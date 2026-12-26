package usedby

import (
	"path"
	"slices"
	"strings"
)

// layout names the folders below mnt that each show the user shares: on
// Unraid the user share, the array without the pools, each pool and each
// disk. Without views every path compares as it is.
type layout struct {
	mnt   string
	views []string
}

// view returns p the way every view of the user shares sees it, so that
// /mnt/<view>/<share>/x becomes share:/<share>/x.
func (l layout) view(p string) string {
	p = path.Clean(p)
	rest, ok := strings.CutPrefix(p, strings.TrimSuffix(l.mnt, "/")+"/")
	if !ok || l.mnt == "" {
		return p
	}
	top, sub, _ := strings.Cut(rest, "/")
	if !slices.Contains(l.views, top) {
		return p
	}
	return "share:/" + sub
}

func inside(p, dir string) bool {
	return p == dir || strings.HasPrefix(p, strings.TrimSuffix(dir, "/")+"/")
}

// hit reports whether changing p gets in the way of whatever uses src: src is
// p or lies inside it, or p lies inside src and rel is its path there. A src at
// share level or above, such as a file manager's mount, counts only as the
// first.
func (l layout) hit(p, src string) (rel string, ok bool) {
	vp, vs := l.view(p), l.view(src)
	if inside(vs, vp) {
		return "", true
	}
	if !inside(vp, vs) || strings.Count(path.Clean(src), "/") < 4 {
		return "", false
	}
	return strings.TrimPrefix(vp, strings.TrimSuffix(vs, "/")+"/"), true
}
