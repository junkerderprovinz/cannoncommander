package fileops

import (
	"os"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	"golang.org/x/sys/unix"
)

// cloneFile makes part a copy of in that shares its blocks, which Btrfs, XFS and
// ZFS can do within one file system.
func cloneFile(in *os.File, part string) error {
	out, err := ccfs.OpenPart(part, os.O_WRONLY|os.O_CREATE|os.O_TRUNC)
	if err != nil {
		return err
	}
	defer out.Close()
	return unix.IoctlFileClone(int(out.Fd()), int(in.Fd()))
}
