package system

import (
	"os"
	"os/exec"
	"slices"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/archives"
)

// Programs returns the programs the server runs, itself first, and in the
// container the folders its image keeps them and their libraries in.
func Programs() (files, folders []string) {
	exe, _ := os.Executable()
	files = []string{exe}
	for _, p := range probes {
		if p.path != nil {
			files = append(files, onPath(p.path()))
		}
		files = append(files, onPath(p.name))
	}
	for _, name := range []string{
		archives.RarProgram, "7z", "sh", "bash", "setpriv", "fusermount3", "fusermount", "umount",
		"zpool", "zfs", "gio", "pkexec",
	} {
		files = append(files, onPath(name))
	}
	files = append(files, "/bin/sh", "/bin/bash")
	return slices.DeleteFunc(files, func(f string) bool { return f == "" }), imageFolders(exe)
}

func onPath(name string) string {
	p, _ := exec.LookPath(name)
	return p
}

// imageFolders returns the folders that belong to the container's image, which
// has the server in /app. Outside of it a program may lie among the user's own
// files, and the system folders are theirs to change.
func imageFolders(exe string) []string {
	if exe != "/app/cannoncommander" {
		return nil
	}
	return []string{"/app", "/bin", "/dev", "/etc", "/lib", "/lib64", "/proc", "/sbin", "/sys", "/usr"}
}
