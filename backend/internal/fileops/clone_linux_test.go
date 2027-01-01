package fileops_test

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"unsafe"

	"golang.org/x/sys/unix"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/fileops"
)

// needsClones skips the test where dir lies on a file system without reflinks.
func needsClones(t *testing.T, dir string) {
	t.Helper()
	a, err := os.Create(filepath.Join(dir, ".probe-a"))
	if err != nil {
		t.Fatal(err)
	}
	defer os.Remove(a.Name())
	defer a.Close()
	b, err := os.Create(filepath.Join(dir, ".probe-b"))
	if err != nil {
		t.Fatal(err)
	}
	defer os.Remove(b.Name())
	defer b.Close()
	if _, err := a.WriteString("x"); err != nil {
		t.Fatal(err)
	}
	if err := unix.IoctlFileClone(int(b.Fd()), int(a.Fd())); err != nil {
		t.Skipf("no clones in %s: %v", dir, err)
	}
}

// sharesBlocks asks the file system whether the first extent of p belongs to
// another file as well (FS_IOC_FIEMAP, see linux/fiemap.h).
func sharesBlocks(t *testing.T, p string) bool {
	t.Helper()
	f, err := os.Open(p)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	var m struct {
		start, length                         uint64
		flags, mapped, count, _               uint32
		logical, physical, extentLength, _, _ uint64
		extentFlags, _, _, _                  uint32
	}
	m.length = ^uint64(0)
	m.flags = 1 // FIEMAP_FLAG_SYNC
	m.count = 1
	if _, _, errno := unix.Syscall(unix.SYS_IOCTL, f.Fd(), 0xC020660B, uintptr(unsafe.Pointer(&m))); errno != 0 {
		t.Fatal(errno)
	}
	return m.mapped == 1 && m.extentFlags&0x2000 != 0
}

func TestACopyInTheSameFileSystemSharesItsBlocks(t *testing.T) {
	e := newEnv(t)
	needsClones(t, e.root)
	film := strings.Repeat("film", 1<<20)
	e.write("/mnt/user/fotos/film.mkv", film, old)

	j := e.run(fileops.KindCopy, fileops.TransferParams{Sources: []string{"/mnt/user/fotos/film.mkv"}, Dest: "/mnt/user/backups"})

	target := filepath.Join(e.root, "backups", "film.mkv")
	if !sharesBlocks(t, target) {
		t.Error("the copy has blocks of its own")
	}
	if e.read("/mnt/user/backups/film.mkv") != film {
		t.Error("the copy differs")
	}
	if info, err := os.Stat(target); err != nil || !info.ModTime().Equal(old) {
		t.Errorf("modification time: %v, %v", info.ModTime(), err)
	}
	if j.DoneBytes != int64(len(film)) {
		t.Errorf("%d of %d bytes counted", j.DoneBytes, len(film))
	}
}
