package ccfs

import (
	"path/filepath"

	"golang.org/x/sys/windows"
)

// remoteRoot reports whether root lies on a network drive.
var remoteRoot = func(root string) bool {
	vol := filepath.VolumeName(root)
	if vol == "" {
		return false
	}
	if len(vol) > 2 {
		return true
	}
	p, err := windows.UTF16PtrFromString(vol + `\`)
	return err == nil && windows.GetDriveType(p) == windows.DRIVE_REMOTE
}
