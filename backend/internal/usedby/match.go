package usedby

import (
	"path"
	"strings"
)

// apart are the folders below /mnt that hold something other than the user
// shares, so their paths compare as they are.
var apart = map[string]bool{"disks": true, "remotes": true, "addons": true, "rootshare": true}

// view returns p the way every Unraid view of the user shares sees it. The
// user share, the array without the pools, each pool and each disk all show
// /mnt/<view>/<share>/x, which becomes share:/<share>/x.
func view(p string) string {
	p = path.Clean(p)
	rest, ok := strings.CutPrefix(p, "/mnt/")
	if !ok {
		return p
	}
	top, sub, _ := strings.Cut(rest, "/")
	if apart[top] {
		return p
	}
	return "share:/" + sub
}

func inside(p, dir string) bool {
	return p == dir || strings.HasPrefix(p, strings.TrimSuffix(dir, "/")+"/")
}

// hit reports whether changing p gets in the way of whatever uses src. That
// is so when src is p or lies inside it, and when p lies inside src, then rel
// is the path of p inside src. A src at share level or above holds every
// folder of a share, as a file manager's container does, and counts only
// when it is p or inside it.
func hit(p, src string) (rel string, ok bool) {
	vp, vs := view(p), view(src)
	if inside(vs, vp) {
		return "", true
	}
	if !inside(vp, vs) || strings.Count(path.Clean(src), "/") < 4 {
		return "", false
	}
	return strings.TrimPrefix(vp, strings.TrimSuffix(vs, "/")+"/"), true
}
