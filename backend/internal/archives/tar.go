package archives

import (
	"archive/tar"
	"bufio"
	"compress/bzip2"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"

	"github.com/klauspost/compress/gzip"
	"github.com/klauspost/compress/zstd"
	"github.com/ulikunitz/xz"
)

type tarArchive struct {
	f     *os.File
	r     io.Reader
	size  int64
	close func()
	// out is set when 7-Zip does the unpacking.
	out *output
}

func openTar(file string, f Format, all bool) (Archive, error) {
	fh, err := os.Open(file)
	if err != nil {
		return nil, err
	}
	st, err := fh.Stat()
	if err != nil {
		fh.Close()
		return nil, err
	}
	a := &tarArchive{f: fh, size: st.Size(), close: func() {}}
	src := bufio.NewReaderSize(fh, 1<<20)
	switch f {
	case Tar:
		a.r = src
	case TarGz:
		zr, err := gzip.NewReader(src)
		if err != nil {
			fh.Close()
			return nil, fmt.Errorf("%w: %v", ErrUnsupported, err)
		}
		a.r = zr
		if all {
			r := startAhead(func() (io.ReadCloser, error) { return zr, nil })
			a.r, a.close = r, func() { r.Close() }
		}
	case TarZst:
		zr, err := zstd.NewReader(src, zstd.WithDecoderMaxWindow(1<<31))
		if err != nil {
			fh.Close()
			return nil, err
		}
		a.r, a.close = zr, zr.Close
	case TarXz:
		zr, err := xz.NewReader(src)
		if err != nil {
			fh.Close()
			return nil, fmt.Errorf("%w: %v", ErrUnsupported, err)
		}
		a.r = zr
	case TarBz2:
		a.r = bzip2.NewReader(src)
	}
	if program, err := exec.LookPath(SevenZip()); all && err == nil && (f == TarXz || f == TarBz2) {
		kind := "-txz"
		if f == TarBz2 {
			kind = "-tbzip2"
		}
		if err := a.through(program, kind); err != nil {
			fh.Close()
			return nil, err
		}
	}
	return a, nil
}

// through lets 7-Zip do the decompressing. It reads the open file itself,
// so the offset of the file still says how far it got.
func (a *tarArchive) through(program, kind string) error {
	if _, err := a.f.Seek(0, io.SeekStart); err != nil {
		return err
	}
	out, err := startOutput(a.f, program, "x", "-si", "-so", "-bd", kind)
	if err != nil {
		return err
	}
	a.r, a.out, a.close = out, out, out.Close
	return nil
}

func (a *tarArchive) Position() (read, size int64) {
	at, err := a.f.Seek(0, io.SeekCurrent)
	if err != nil {
		return a.size, a.size
	}
	return at, a.size
}

func (a *tarArchive) Close() error {
	a.close()
	return a.f.Close()
}

func (a *tarArchive) Walk(fn func(Entry, Opener) error) error {
	tr := tar.NewReader(a.r)
	for {
		h, err := tr.Next()
		if errors.Is(err, io.EOF) {
			if a.out != nil {
				return a.out.rest()
			}
			return nil
		}
		if err != nil {
			return err
		}
		var mode fs.FileMode
		switch h.Typeflag {
		case tar.TypeReg, tar.TypeLink:
			mode = fs.FileMode(h.Mode).Perm()
		case tar.TypeDir:
			mode = fs.ModeDir | fs.FileMode(h.Mode).Perm()
		case tar.TypeSymlink:
			mode = fs.ModeSymlink | 0o777
		default:
			// Devices, pipes and global headers are nothing a file manager
			// unpacks.
			continue
		}
		e, err := entryFor(h.Name, mode, h.Size, h.ModTime, h.Linkname)
		if err != nil {
			return err
		}
		if h.Typeflag == tar.TypeLink {
			if e.HardLink, err = CleanName(h.Linkname); err != nil {
				return err
			}
			e.Size = 0
		}
		open := func() (io.ReadCloser, error) { return io.NopCloser(tr), nil }
		if err := fn(e, open); err != nil {
			return err
		}
	}
}
