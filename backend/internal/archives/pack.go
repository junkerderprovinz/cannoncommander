package archives

import (
	"archive/tar"
	"archive/zip"
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/klauspost/compress/flate"
	"github.com/klauspost/compress/gzip"
	"github.com/klauspost/compress/zstd"
	yzip "github.com/yeka/zip"
)

// PackFormats are the formats Pack can write, given the programs it needs.
var PackFormats = []Format{Zip, TarGz, TarZst, SevenZ, Rar}

// PackOptions describe the archive Pack writes.
type PackOptions struct {
	Format Format
	// Level runs from 0, which stores without compression, to 9.
	Level    int
	Password string
	// Total is the size of everything packed, for the progress of the
	// external programs, which report a percentage.
	Total int64
	// Wrote is called with the bytes read from the sources since the last
	// call. An error stops the packing.
	Wrote func(n int) error
	// Next is called before every entry with its name in the archive.
	Next func(name string) error
	// Skip leaves an entry out by its name in the archive, a folder with all
	// it holds. The external programs read the folders themselves, so callers
	// have to rule out what they would need to leave out there.
	Skip func(name string, link bool) bool
}

// ErrNoProgram means a format needs a program that is not installed.
var ErrNoProgram = errors.New("the program for this format is not installed")

// RarProgram names the program for rar. The x86-64 image carries rar, and
// CC_RAR points at another copy where there is none.
var RarProgram = program("CC_RAR", "rar")

// SevenZip names the program for 7z. It looks again on every call, since the
// desktop app points CC_7ZZ at the 7-Zip it brings after this package has
// started, and may fetch that 7-Zip while it runs.
func SevenZip() string { return program("CC_7ZZ", "7zz", "7z") }

// CanPack reports whether f can be written on this server.
func CanPack(f Format) bool {
	switch f {
	case Zip, TarGz, TarZst:
		return true
	case SevenZ:
		_, err := exec.LookPath(SevenZip())
		return err == nil
	case Rar:
		_, err := exec.LookPath(RarProgram)
		return err == nil
	}
	return false
}

// Pack writes the entries names, which lie in the folder base, into the
// archive file out, an absolute path. Folders go in with everything below
// them, symlinks as links.
func Pack(ctx context.Context, out, base string, names []string, o PackOptions) error {
	if o.Level < 0 || o.Level > 9 {
		return fmt.Errorf("level %d is not between 0 and 9", o.Level)
	}
	switch o.Format {
	case SevenZ:
		return packTool(ctx, SevenZip(), sevenArgs(out, names, o), base, o)
	case Rar:
		return packTool(ctx, RarProgram, rarArgs(out, names, o), base, o)
	case Zip, TarGz, TarZst:
	default:
		return fmt.Errorf("%w: %s", ErrUnsupported, o.Format)
	}
	f, err := os.OpenFile(out, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o666)
	if err != nil {
		return err
	}
	w := bufio.NewWriterSize(f, 1<<20)
	switch o.Format {
	case Zip:
		err = packZip(ctx, w, base, names, o)
	default:
		err = packTar(ctx, w, base, names, o)
	}
	if err == nil {
		err = w.Flush()
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		os.Remove(out)
	}
	return err
}

// walk visits every entry below base/names in a stable order and hands
// fn its name in the archive.
func walk(ctx context.Context, base string, names []string, skip func(string, bool) bool, fn func(rel, full string, d fs.DirEntry) error) error {
	for _, name := range names {
		root := filepath.Join(base, name)
		err := filepath.WalkDir(root, func(p string, d fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if ctx.Err() != nil {
				return ctx.Err()
			}
			rel, err := filepath.Rel(base, p)
			if err != nil {
				return err
			}
			if skip != nil && skip(filepath.ToSlash(rel), d.Type()&fs.ModeSymlink != 0) {
				if d.IsDir() {
					return filepath.SkipDir
				}
				return nil
			}
			return fn(filepath.ToSlash(rel), p, d)
		})
		if err != nil {
			return err
		}
	}
	return nil
}

func (o PackOptions) next(name string) error {
	if o.Next == nil {
		return nil
	}
	return o.Next(name)
}

// copyFrom copies the file at p into w and reports the progress.
func (o PackOptions) copyFrom(w io.Writer, p string) error {
	f, err := os.Open(p)
	if err != nil {
		return err
	}
	defer f.Close()
	buf := make([]byte, 1<<20)
	for {
		n, rerr := f.Read(buf)
		if n > 0 {
			if _, err := w.Write(buf[:n]); err != nil {
				return err
			}
			if o.Wrote != nil {
				if err := o.Wrote(n); err != nil {
					return err
				}
			}
		}
		if errors.Is(rerr, io.EOF) {
			return nil
		}
		if rerr != nil {
			return rerr
		}
	}
}

func packZip(ctx context.Context, w io.Writer, base string, names []string, o PackOptions) error {
	if o.Password != "" {
		return packZipAES(ctx, w, base, names, o)
	}
	zw := zip.NewWriter(w)
	zw.RegisterCompressor(zip.Deflate, func(out io.Writer) (io.WriteCloser, error) {
		return flate.NewWriter(out, deflateLevel(o.Level))
	})
	err := walk(ctx, base, names, o.Skip, func(rel, full string, d fs.DirEntry) error {
		if err := o.next(rel); err != nil {
			return err
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		h, err := zip.FileInfoHeader(info)
		if err != nil {
			return err
		}
		h.Name = rel
		switch {
		case info.IsDir():
			h.Name += "/"
			h.Method = zip.Store
			_, err = zw.CreateHeader(h)
			return err
		case info.Mode()&fs.ModeSymlink != 0:
			target, err := os.Readlink(full)
			if err != nil {
				return err
			}
			h.Method = zip.Store
			fw, err := zw.CreateHeader(h)
			if err != nil {
				return err
			}
			_, err = io.WriteString(fw, target)
			return err
		case !info.Mode().IsRegular():
			return nil
		}
		h.Method = zip.Deflate
		if o.Level == 0 {
			h.Method = zip.Store
		}
		fw, err := zw.CreateHeader(h)
		if err != nil {
			return err
		}
		return o.copyFrom(fw, full)
	})
	if err != nil {
		return err
	}
	return zw.Close()
}

// deflateLevel maps the levels people know from zip to those of the Go
// packer. Up to 6 that one leaves text without repetitions, such as base64,
// almost as large as it was, and only from 7 on packs like zlib does.
func deflateLevel(level int) int {
	if level < 6 {
		return level
	}
	return min(level+1, 9)
}

// packZipAES writes a zip with every file encrypted with AES-256, which
// 7-Zip, WinRAR and the macOS and Windows archive tools open. Links go in
// as the files they point to, since an encrypted link would be unreadable
// anywhere else.
func packZipAES(ctx context.Context, w io.Writer, base string, names []string, o PackOptions) error {
	zw := yzip.NewWriter(w)
	err := walk(ctx, base, names, o.Skip, func(rel, full string, d fs.DirEntry) error {
		if err := o.next(rel); err != nil {
			return err
		}
		info, err := os.Stat(full)
		if err != nil {
			return err
		}
		if info.IsDir() {
			h := &yzip.FileHeader{Name: rel + "/", Method: yzip.Store}
			h.SetModTime(info.ModTime())
			h.SetMode(info.Mode())
			_, err := zw.CreateHeader(h)
			return err
		}
		if !info.Mode().IsRegular() {
			return nil
		}
		h := &yzip.FileHeader{Name: rel, Method: yzip.Deflate}
		if o.Level == 0 {
			h.Method = yzip.Store
		}
		h.SetModTime(info.ModTime())
		h.SetMode(info.Mode())
		h.SetPassword(o.Password)
		h.SetEncryptionMethod(yzip.AES256Encryption)
		fw, err := zw.CreateHeader(h)
		if err != nil {
			return err
		}
		return o.copyFrom(fw, full)
	})
	if err != nil {
		return err
	}
	return zw.Close()
}

func packTar(ctx context.Context, w io.Writer, base string, names []string, o PackOptions) error {
	var cw io.WriteCloser
	var err error
	if o.Format == TarGz {
		cw, err = gzip.NewWriterLevel(w, deflateLevel(o.Level))
	} else {
		cw, err = zstd.NewWriter(w, zstd.WithEncoderLevel(zstd.EncoderLevelFromZstd(max(1, o.Level*2))))
	}
	if err != nil {
		return err
	}
	tw := tar.NewWriter(cw)
	err = walk(ctx, base, names, o.Skip, func(rel, full string, d fs.DirEntry) error {
		if err := o.next(rel); err != nil {
			return err
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		link := ""
		if info.Mode()&fs.ModeSymlink != 0 {
			if link, err = os.Readlink(full); err != nil {
				return err
			}
		} else if !info.IsDir() && !info.Mode().IsRegular() {
			return nil
		}
		h, err := tar.FileInfoHeader(info, link)
		if err != nil {
			return err
		}
		h.Name = rel
		if info.IsDir() {
			h.Name += "/"
		}
		h.Format = tar.FormatPAX
		if err := tw.WriteHeader(h); err != nil {
			return err
		}
		if info.Mode().IsRegular() {
			return o.copyFrom(tw, full)
		}
		return nil
	})
	if err != nil {
		return err
	}
	if err := tw.Close(); err != nil {
		return err
	}
	return cw.Close()
}

const cgroupLimit = "/sys/fs/cgroup/memory.max"

// memoryLimit is the limit of the container in bytes, or 0 for none.
func memoryLimit(file string) int64 {
	b, err := os.ReadFile(file)
	if err != nil {
		return 0
	}
	n, err := strconv.ParseInt(strings.TrimSpace(string(b)), 10, 64)
	if err != nil {
		return 0
	}
	return n
}

func sevenArgs(out string, names []string, o PackOptions) []string {
	args := []string{"a", "-t7z", "-mx=" + strconv.Itoa(o.Level), "-snl", "-bsp1", "-bso0", "-y"}
	if o.Level == 6 {
		// The 64 MB dictionary of this level makes the blocks so large that
		// few cores get one. A quarter of it takes half as long as the default of
		// 7-Zip and packs programs 2 % larger.
		args = append(args, "-m0=lzma2:d=16m")
	}
	// 7-Zip sizes itself by the memory of the machine. In a container with a
	// limit of its own that ends in the kernel killing the server with it.
	if limit := memoryLimit(cgroupLimit); limit > 0 {
		args = append(args, fmt.Sprintf("-mmemuse=%dm", limit/4*3>>20))
	}
	if o.Password != "" {
		// The password shows in the process list of the container, which
		// only its own processes can read.
		args = append(args, "-p"+o.Password, "-mhe=on")
	}
	return append(append(args, "--", out), names...)
}

func rarArgs(out string, names []string, o PackOptions) []string {
	args := []string{"a", "-m" + strconv.Itoa(o.Level*5/9), "-r", "-ol", "-y", "-idcd"}
	if o.Password != "" {
		args = append(args, "-hp"+o.Password)
	}
	return append(append(args, "--", out), names...)
}

var percent = regexp.MustCompile(`(\d{1,3})%`)

// packTool runs an external packer in base and turns the percentages it
// prints into progress.
func packTool(ctx context.Context, program string, args []string, base string, o PackOptions) error {
	if _, err := exec.LookPath(program); err != nil {
		return ErrNoProgram
	}
	out := args[len(args)-1]
	for i, a := range args {
		if a == "--" {
			out = args[i+1]
			break
		}
	}
	cmd := exec.CommandContext(ctx, program, args...)
	cmd.Dir = base
	// Without a UTF-8 locale both packers mangle names such as Grüße.txt.
	cmd.Env = append(os.Environ(), "LC_ALL=C.UTF-8")
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return err
	}
	var stderr strings.Builder
	cmd.Stderr = &stderr
	if err := cmd.Start(); err != nil {
		return err
	}
	var done int64
	sc := bufio.NewScanner(stdout)
	sc.Split(splitProgress)
	var werr error
	for sc.Scan() {
		m := percent.FindStringSubmatch(sc.Text())
		if m == nil || o.Wrote == nil || werr != nil {
			continue
		}
		pct, _ := strconv.ParseInt(m[1], 10, 64)
		if now := o.Total * min(pct, 100) / 100; now > done {
			werr = o.Wrote(int(now - done))
			done = now
			if werr != nil {
				_ = cmd.Process.Kill()
			}
		}
	}
	err = cmd.Wait()
	if werr != nil {
		err = werr
	} else if err != nil && ctx.Err() == nil {
		err = fmt.Errorf("%s failed: %s", filepath.Base(program), lastLine(stderr.String()))
	}
	if err != nil {
		os.Remove(out)
	}
	return err
}

// splitProgress splits on newlines and on the backspaces and carriage
// returns the packers use to redraw their percentage.
func splitProgress(data []byte, atEOF bool) (int, []byte, error) {
	for i, b := range data {
		if b == '\n' || b == '\r' || b == '\b' {
			return i + 1, data[:i], nil
		}
	}
	if atEOF && len(data) > 0 {
		return len(data), data, nil
	}
	return 0, nil, nil
}

func lastLine(s string) string {
	lines := strings.Split(strings.TrimSpace(s), "\n")
	return strings.TrimSpace(lines[len(lines)-1])
}
