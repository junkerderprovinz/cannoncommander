package archives

import (
	"errors"
	"fmt"
	"hash"
	"hash/crc32"
	"io"
	"io/fs"
	"os/exec"

	"github.com/bodgit/sevenzip"
)

type sevenArchive struct {
	r *sevenzip.ReadCloser
	// out holds the content of all files in a row when 7-Zip unpacks them.
	out *output
}

func open7z(file string, o Options) (Archive, error) {
	r, err := sevenzip.OpenReaderWithPassword(file, o.Password)
	if err != nil {
		if pw := sevenError(err); pw == ErrPassword {
			return nil, pw
		}
		return nil, fmt.Errorf("%w: %v", ErrUnsupported, err)
	}
	a := &sevenArchive{r: r}
	if program, err := exec.LookPath(SevenZip()); o.All && err == nil {
		// Without a password the archive may still need one, and an empty -p
		// keeps 7-Zip from asking for it.
		a.out, err = startOutput(nil, program, "x", "-so", "-bd", "-p"+o.Password, "--", file)
		if err != nil {
			r.Close()
			return nil, err
		}
	}
	return a, nil
}

func (a *sevenArchive) Close() error {
	if a.out != nil {
		a.out.Close()
	}
	return a.r.Close()
}

func (a *sevenArchive) Walk(fn func(Entry, Opener) error) error {
	for _, f := range a.r.File {
		if a.out == nil {
			open := func() (io.ReadCloser, error) {
				rc, err := f.Open()
				if err != nil {
					return nil, sevenError(err)
				}
				return sevenErrors{rc}, nil
			}
			if err := sevenEntry(f, open, fn); err != nil {
				return err
			}
			continue
		}
		err := a.out.member(int64(f.UncompressedSize), func(r io.Reader) error {
			open := func() (io.ReadCloser, error) {
				return io.NopCloser(&summed{r: r, sum: crc32.NewIEEE(), want: f.CRC32}), nil
			}
			return sevenEntry(f, open, fn)
		})
		if err != nil {
			return err
		}
	}
	if a.out != nil {
		return a.out.rest()
	}
	return nil
}

func sevenEntry(f *sevenzip.File, open Opener, fn func(Entry, Opener) error) error {
	mode := f.Mode()
	link := ""
	if mode&fs.ModeSymlink != 0 {
		var err error
		if link, err = readLink(open); err != nil {
			return err
		}
	}
	e, err := entryFor(f.Name, mode, int64(f.UncompressedSize), f.Modified, link)
	if err != nil {
		return err
	}
	return fn(e, open)
}

var errChecksum = errors.New("the checksum does not match")

// summed checks the content of a file against the checksum in the archive.
// 7-Zip goes on after a damaged file and reports it only at the end.
type summed struct {
	r    io.Reader
	sum  hash.Hash32
	want uint32
}

func (s *summed) Read(p []byte) (int, error) {
	n, err := s.r.Read(p)
	s.sum.Write(p[:n])
	if errors.Is(err, io.EOF) && s.want != 0 && s.sum.Sum32() != s.want {
		err = errChecksum
	}
	return n, err
}

type sevenErrors struct{ io.ReadCloser }

func (s sevenErrors) Read(p []byte) (int, error) {
	n, err := s.ReadCloser.Read(p)
	return n, sevenError(err)
}

// sevenError reports a read error inside an encrypted stream as a password
// problem, since a wrong key is by far the most likely cause.
func sevenError(err error) error {
	var re *sevenzip.ReadError
	if errors.As(err, &re) && re.Encrypted {
		return ErrPassword
	}
	return err
}
