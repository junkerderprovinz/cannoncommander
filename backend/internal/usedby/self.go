package usedby

import (
	"regexp"
	"strings"
)

var (
	hostnameMount = regexp.MustCompile(`/containers/([0-9a-f]{64})/hostname `)
	shortID       = regexp.MustCompile(`^[0-9a-f]{12,64}$`)
)

// selfIDs are the IDs the engine may know the app's own container by. The
// engine mounts /etc/hostname from a folder named after the container, and
// unless told otherwise it names the host after the start of that ID.
func selfIDs(mountinfo, hostname string) []string {
	var out []string
	for line := range strings.SplitSeq(mountinfo, "\n") {
		if m := hostnameMount.FindStringSubmatch(line); m != nil && strings.Contains(line, " /etc/hostname ") {
			out = append(out, m[1])
		}
	}
	if shortID.MatchString(hostname) {
		out = append(out, hostname)
	}
	return out
}
