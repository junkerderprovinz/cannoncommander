package fileops

import (
	"os"

	"golang.org/x/sys/unix"
)

// cloneFile makes part a copy of in that shares its blocks, which APFS can do
// within one volume. It refuses a part that exists.
func cloneFile(in *os.File, part string) error {
	return unix.Clonefile(in.Name(), part, 0)
}
