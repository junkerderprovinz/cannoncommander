package meta

import (
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strconv"
)

// Page widths in pixels. The viewer asks for the width it shows, a phone
// for less, a 4K screen for more.
const (
	DefaultPageWidth = 1200
	MaxPageWidth     = 4096
)

// maxSystemWidth caps what the computer's thumbnail handlers are asked
// for. Windows keeps nothing larger in its thumbnail cache.
const maxSystemWidth = 2560

// ErrNoPage means the document has no page with that number or cannot be
// drawn at all.
var ErrNoPage = errors.New("the document has no such page")

// ErrNoRenderer means MuPDF is not installed.
var ErrNoRenderer = errors.New("MuPDF is not installed")

// Drawn is a page as a PNG or JPEG with the number of pages its document
// has. Where MuPDF drew it, it also carries the page's own size in points.
type Drawn struct {
	Data          []byte
	Pages         int
	Width, Height float64
}

// Page draws one page of a document, counted from 1. MuPDF draws PDF and its
// kin, Ghostscript draws PostScript. Files neither can draw show the preview
// they carry, or the computer's own thumbnail, as their single page.
func (s *Service) Page(ctx context.Context, real string, page, width int) (Drawn, error) {
	var drawErr error
	if opensInMuPDF(real) {
		d, err := s.mupdfPage(ctx, real, page, width)
		// A PDF keeps MuPDF's answer, as the browser reads PDFs itself.
		if err == nil || page > 1 || ctx.Err() != nil || extOf(filepath.Base(real)) == "pdf" {
			return d, err
		}
		drawErr = err
	} else if gs := s.ghostscript(); gs != "" && drawsInGhostscript(real) {
		data, pages, err := s.ghostscriptPage(ctx, gs, real, page, width)
		if err == nil || ctx.Err() != nil {
			return Drawn{Data: data, Pages: pages}, err
		}
		drawErr = err
	}
	if page > 1 {
		return Drawn{}, ErrNoPage
	}
	if data, err := embeddedPicture(ctx, real, width); err == nil {
		return Drawn{Data: data, Pages: 1}, nil
	} else if ctx.Err() != nil {
		return Drawn{}, ctx.Err()
	}
	if s.system != nil {
		if data, err := s.system(ctx, real, min(width, maxSystemWidth)); err == nil {
			return Drawn{Data: data, Pages: 1}, nil
		}
	}
	if errors.Is(drawErr, ErrNoRenderer) {
		return Drawn{}, ErrNoRenderer
	}
	return Drawn{}, errors.Join(ErrNoPage, drawErr)
}

// opensInMuPDF says whether MuPDF reads the file. An Illustrator file is a
// PDF inside since version 9, older ones are PostScript.
func opensInMuPDF(real string) bool {
	ext := extOf(filepath.Base(real))
	if ext == "ai" {
		return startsWith(real, []byte("%PDF"))
	}
	return mupdfExts[ext]
}

func startsWith(real string, magic []byte) bool {
	f, err := os.Open(real)
	if err != nil {
		return false
	}
	defer f.Close()
	head := make([]byte, len(magic))
	_, err = io.ReadFull(f, head)
	return err == nil && bytes.Equal(head, magic)
}

func (s *Service) mupdfPage(ctx context.Context, real string, page, width int) (Drawn, error) {
	mutool, ok := s.tools.find("mutool")
	if !ok {
		return Drawn{}, ErrNoRenderer
	}
	// MuPDF draws the last page for a number past the end instead of
	// failing, so the count is checked first.
	info, err := s.docInfo(ctx, real, page)
	if err != nil {
		return Drawn{}, errors.Join(ErrNoPage, err)
	}
	if info.Locked || page > int(info.Pages) {
		return Drawn{}, ErrNoPage
	}
	dir, err := os.MkdirTemp("", "cannoncommander-page-")
	if err != nil {
		return Drawn{}, err
	}
	defer os.RemoveAll(dir)
	out := filepath.Join(dir, "page.png")
	select {
	case s.slots <- struct{}{}:
	case <-ctx.Done():
		return Drawn{}, ctx.Err()
	}
	defer func() { <-s.slots }()
	_, err = run(ctx, mutool, "draw", "-F", "png", "-w", strconv.Itoa(width), "-o", out, real, strconv.Itoa(page))
	if ctx.Err() != nil {
		return Drawn{}, ctx.Err()
	}
	data, readErr := os.ReadFile(out)
	if readErr != nil || len(data) == 0 {
		if err == nil {
			err = readErr
		}
		return Drawn{}, errors.Join(ErrNoPage, err)
	}
	return Drawn{Data: data, Pages: int(info.Pages), Width: info.Width, Height: info.Height}, nil
}
