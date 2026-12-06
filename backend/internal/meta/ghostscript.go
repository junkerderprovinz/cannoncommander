package meta

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/archives"
)

// Ghostscript returns the Ghostscript program, CC_GS first, else gswin64c,
// as its Windows build is called, or gs. It returns "" when there is none.
func Ghostscript() string {
	if p := os.Getenv("CC_GS"); p != "" {
		return p
	}
	return archives.Find("gswin64c", "gs")
}

// The resolutions a page is drawn at. A tiny bounding box asks for a huge
// one, and the page of a PostScript file may be larger than it claims.
const (
	minGhostscriptDPI = 1
	maxGhostscriptDPI = 1200
)

// a4Width is the width of the page Ghostscript draws on when a file sets
// none, in points. -sPAPERSIZE makes it the same everywhere.
const a4Width = 595.0

// headSize is how much of a file is read for its structure comments, which
// come first.
const headSize = 64 << 10

var errTooLarge = errors.New("the picture is too large")

// drawsInGhostscript says whether Ghostscript draws the file: EPS,
// PostScript and Illustrator files older than version 9.
func drawsInGhostscript(real string) bool {
	switch extOf(filepath.Base(real)) {
	case "eps", "ps":
		return true
	case "ai":
		return !startsWith(real, []byte("%PDF"))
	}
	return false
}

// ghostscriptPage draws one page of a PostScript file with the program gs.
// The file is a program Ghostscript runs, so -dSAFER keeps it from touching
// any other file, and a timeout and a cap on the output keep it from running
// or writing without end.
func (s *Service) ghostscriptPage(ctx context.Context, gs, real string, page, width int) ([]byte, int, error) {
	head, err := readHead(real)
	if err != nil {
		return nil, 0, err
	}
	ext := extOf(filepath.Base(real))
	pages := 1
	if ext == "ps" {
		pages = postScriptPages(real, head)
	}
	if page > pages {
		return nil, 0, ErrNoPage
	}
	select {
	case s.slots <- struct{}{}:
	case <-ctx.Done():
		return nil, 0, ctx.Err()
	}
	defer func() { <-s.slots }()
	data, err := runGhostscript(ctx, gs, ghostscriptArgs(real, page, ghostscriptDPI(head, width), isEPS(head)))
	if err != nil {
		return nil, 0, err
	}
	if !isPicture(data) {
		return nil, 0, ErrNoPage
	}
	return data, pages, nil
}

// ghostscriptArgs asks for page at dpi as a PNG on standard output. What the
// file prints goes to standard error, so it cannot spoil the picture. The
// file is named behind -f, which takes it as a file even if it starts with
// a dash or an @.
func ghostscriptArgs(real string, page, dpi int, crop bool) []string {
	args := []string{
		"-dSAFER", "-dBATCH", "-dNOPAUSE", "-dQUIET", "-sDEVICE=png16m",
		"-dTextAlphaBits=4", "-dGraphicsAlphaBits=4",
		"-dFirstPage=" + strconv.Itoa(page), "-dLastPage=" + strconv.Itoa(page),
		"-r" + strconv.Itoa(dpi), "-sPAPERSIZE=a4", "-sstdout=%stderr", "-sOutputFile=-",
	}
	if crop {
		args = append(args, "-dEPSCrop")
	}
	return append(args, "-f"+real)
}

// ghostscriptDPI picks the resolution that draws the page width pixels
// wide. An EPS is cropped to its bounding box, other files fill the page
// their %%DocumentMedia names, else an A4 page.
func ghostscriptDPI(head []byte, width int) int {
	points, ok := mediaWidth(head)
	if isEPS(head) {
		points, ok = boxWidth(head)
	}
	if !ok {
		points = a4Width
	}
	dpi := int(math.Round(float64(width) * 72 / points))
	return min(max(dpi, minGhostscriptDPI), maxGhostscriptDPI)
}

// isEPS says whether the header announces an EPS, which -dEPSCrop crops to
// its bounding box. An EPS saved for Windows has a binary header first.
func isEPS(head []byte) bool {
	i := bytes.Index(head, []byte("%!PS-Adobe-"))
	if i < 0 {
		return false
	}
	line := head[i:]
	if j := bytes.IndexAny(line, "\r\n"); j >= 0 {
		line = line[:j]
	}
	return bytes.Contains(line, []byte("EPSF"))
}

func boxWidth(head []byte) (float64, bool) {
	for _, line := range comments(head, "%%BoundingBox:") {
		var llx, lly, urx, ury float64
		if n, _ := fmt.Sscan(line, &llx, &lly, &urx, &ury); n == 4 && urx > llx {
			return urx - llx, true
		}
	}
	return 0, false
}

// mediaWidth reads the width of the first medium %%DocumentMedia names
// after its name.
func mediaWidth(head []byte) (float64, bool) {
	for _, line := range comments(head, "%%DocumentMedia:") {
		var name string
		var w float64
		if n, _ := fmt.Sscan(line, &name, &w); n == 2 && w > 0 {
			return w, true
		}
	}
	return 0, false
}

// postScriptPages reads the page count from the %%Pages comment, which a
// document may defer to its trailer. Without one it has a single page.
func postScriptPages(real string, head []byte) int {
	found := comments(head, "%%Pages:")
	if len(found) > 0 && strings.HasPrefix(found[0], "(atend)") {
		found = nil
		if tail, err := readTail(real); err == nil {
			if all := comments(tail, "%%Pages:"); len(all) > 0 {
				found = all[len(all)-1:]
			}
		}
	}
	if len(found) == 0 {
		return 1
	}
	var n int
	if _, err := fmt.Sscan(found[0], &n); err != nil || n < 1 {
		return 1
	}
	return n
}

// comments returns what follows key on every line of data that starts with
// it. Files from old Macs end their lines with a carriage return alone.
func comments(data []byte, key string) []string {
	var found []string
	lines := bytes.FieldsFunc(data, func(r rune) bool { return r == '\n' || r == '\r' })
	for _, line := range lines {
		if rest, ok := bytes.CutPrefix(line, []byte(key)); ok {
			found = append(found, strings.TrimSpace(string(rest)))
		}
	}
	return found
}

func readHead(real string) ([]byte, error) {
	f, err := os.Open(real)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	head := make([]byte, headSize)
	n, err := io.ReadFull(f, head)
	if errors.Is(err, io.ErrUnexpectedEOF) || errors.Is(err, io.EOF) {
		err = nil
	}
	return head[:n], err
}

func readTail(real string) ([]byte, error) {
	f, err := os.Open(real)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return nil, err
	}
	at := max(info.Size()-headSize, 0)
	return io.ReadAll(io.NewSectionReader(f, at, info.Size()-at))
}

// runGhostscript runs gs and returns the picture it wrote, at most
// maxPreview bytes of it.
func runGhostscript(ctx context.Context, gs string, args []string) ([]byte, error) {
	ctx, cancel := context.WithTimeout(ctx, toolTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, gs, args...)
	out := &capped{max: maxPreview}
	var errOut bytes.Buffer
	cmd.Stdout, cmd.Stderr = out, &errOut
	err := cmd.Run()
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if out.over {
		return nil, errTooLarge
	}
	if err != nil {
		msg := strings.TrimSpace(errOut.String())
		if len(msg) > 300 {
			msg = msg[:300]
		}
		return nil, fmt.Errorf("%s: %w: %s", filepath.Base(gs), err, msg)
	}
	return out.Bytes(), nil
}

// capped keeps what is written up to max bytes and fails a write past that,
// which ends the program writing.
type capped struct {
	bytes.Buffer
	max  int
	over bool
}

func (c *capped) Write(p []byte) (int, error) {
	if c.Len()+len(p) > c.max {
		c.over = true
		return 0, errTooLarge
	}
	return c.Buffer.Write(p)
}
