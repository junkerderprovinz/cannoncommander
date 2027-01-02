package archives

import (
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os/exec"
	"runtime"
	"slices"

	"github.com/nwaples/rardecode/v2"
)

// Redirection types of RAR 5.
const (
	rarUnixLink    = 1
	rarWindowsLink = 2
	// A junction always points at an absolute path on the machine that made
	// the archive, so it is left out.
	rarJunction = 3
	rarHardLink = 4
	rarFileCopy = 5
)

type rarArchive struct {
	r *rardecode.ReadCloser
}

func openRar(file string, o Options) (Archive, error) {
	if o.All {
		if files, err := rardecode.List(file, rarOptions(o)...); err == nil {
			program, err := exec.LookPath(RarProgram)
			if rarSplits(files, err != nil) {
				return &rarFiles{files}, nil
			}
			if err == nil && rarPlain(files) {
				return rarThrough(program, file, files, o)
			}
		}
	}
	r, err := rardecode.OpenReader(file, rarOptions(o)...)
	if err != nil {
		if rarError(err) == ErrPassword {
			return nil, ErrPassword
		}
		return nil, fmt.Errorf("%w: %v", ErrUnsupported, err)
	}
	return &rarArchive{r: r}, nil
}

func rarOptions(o Options) []rardecode.Option {
	if o.Password == "" {
		return nil
	}
	return []rardecode.Option{rardecode.Password(o.Password)}
}

func (a *rarArchive) Close() error { return a.r.Close() }

func (a *rarArchive) Walk(fn func(Entry, Opener) error) error {
	for {
		h, err := a.r.Next()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return rarError(err)
		}
		if h.LinkType == rarJunction {
			continue
		}
		e, err := rarEntry(h)
		if err != nil {
			return err
		}
		open := func() (io.ReadCloser, error) { return io.NopCloser(rarReader{a.r}), nil }
		if err := fn(e, open); err != nil {
			return err
		}
	}
}

func rarEntry(h *rardecode.FileHeader) (Entry, error) {
	mode, link := h.Mode(), ""
	if h.LinkType == rarUnixLink || h.LinkType == rarWindowsLink {
		mode, link = fs.ModeSymlink|0o777, h.LinkTarget
	}
	e, err := entryFor(h.Name, mode, h.UnPackedSize, h.ModificationTime, link)
	if err != nil {
		return Entry{}, err
	}
	if h.LinkType == rarHardLink || h.LinkType == rarFileCopy {
		if e.HardLink, err = CleanName(h.LinkTarget); err != nil {
			return Entry{}, err
		}
		e.Size = 0
	}
	e.Encrypted = h.Encrypted
	return e, nil
}

// rarFiles is an archive whose files unpack side by side.
type rarFiles struct{ files []*rardecode.File }

// rarSplits says whether that is the fastest way. In a solid archive every
// file needs the ones before it, and the Go reader takes more than three times
// as long as rar for a single file.
func rarSplits(files []*rardecode.File, alone bool) bool {
	var largest, total int64
	for _, f := range files {
		if f.Solid {
			return false
		}
		largest = max(largest, f.UnPackedSize)
		total += f.UnPackedSize
	}
	return alone || runtime.GOMAXPROCS(0) >= aheadMax && largest <= total/aheadMax
}

func (a *rarFiles) Close() error { return nil }

func (a *rarFiles) Walk(fn func(Entry, Opener) error) error {
	open := func(i int) Opener {
		return func() (io.ReadCloser, error) {
			rc, err := a.files[i].Open()
			if err != nil {
				return nil, rarError(err)
			}
			return rarCloser{rarReader{rc}, rc}, nil
		}
	}
	return walkAhead(len(a.files), func(i int) Opener {
		if f := a.files[i]; f.IsDir || f.LinkType != 0 || f.UnPackedSize == 0 {
			return nil
		}
		return open(i)
	}, func(fn func(int, Entry, Opener) error) error {
		for i, f := range a.files {
			if f.LinkType == rarJunction {
				continue
			}
			e, err := rarEntry(&f.FileHeader)
			if err != nil {
				return err
			}
			if err := fn(i, e, open(i)); err != nil {
				return err
			}
		}
		return nil
	}, fn)
}

type rarCloser struct {
	io.Reader
	io.Closer
}

// rarOutput is an archive whose content the program rar unpacks.
type rarOutput struct {
	file  string
	o     Options
	files []*rardecode.File
	out   *output
}

// rarPlain reports an archive of nothing but files and folders of a known
// size. What rar prints for a link depends on the version of the format.
func rarPlain(files []*rardecode.File) bool {
	return !slices.ContainsFunc(files, func(f *rardecode.File) bool {
		return f.LinkType != 0 || f.UnKnownSize || f.Mode()&fs.ModeSymlink != 0
	})
}

func rarThrough(program, file string, files []*rardecode.File, o Options) (Archive, error) {
	password := "-p-"
	if o.Password != "" {
		password = "-p" + o.Password
	}
	out, err := startOutput(nil, program, "p", "-inul", "-c-", password, "--", file)
	if err != nil {
		return nil, err
	}
	return &rarOutput{file: file, o: o, files: files, out: out}, nil
}

func (a *rarOutput) Close() error {
	a.out.Close()
	return nil
}

func (a *rarOutput) Walk(fn func(Entry, Opener) error) error {
	for _, f := range a.files {
		e, err := rarEntry(&f.FileHeader)
		if err != nil {
			return err
		}
		if err := a.out.member(e.Size, func(r io.Reader) error {
			return fn(e, func() (io.ReadCloser, error) { return io.NopCloser(r), nil })
		}); err != nil {
			return a.verdict(err)
		}
	}
	return a.verdict(a.out.rest())
}

// verdict names the damaged member. rar goes on after one and reports it
// only at the end, without a name, so the archive is read once more.
func (a *rarOutput) verdict(err error) error {
	if err == nil || a.out.end == nil || errors.Is(a.out.end, io.EOF) || errors.Is(a.out.end, ErrPassword) {
		return err
	}
	if _, damage := Test(a.file, Options{Password: a.o.Password}, nil); damage != nil {
		return damage
	}
	return err
}

type rarReader struct{ r io.Reader }

func (r rarReader) Read(p []byte) (int, error) {
	n, err := r.r.Read(p)
	return n, rarError(err)
}

func rarError(err error) error {
	if errors.Is(err, rardecode.ErrArchiveEncrypted) || errors.Is(err, rardecode.ErrArchivedFileEncrypted) || errors.Is(err, rardecode.ErrBadPassword) {
		return ErrPassword
	}
	return err
}
