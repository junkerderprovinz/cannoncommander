package meta

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path"
	"strconv"
	"time"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/database/users"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/fschange"
)

// Limits of one fs/meta request. The list asks for the rows on screen, a
// sort by a metadata column for the whole folder.
const (
	maxMetaPaths   = 5000
	maxMetaColumns = 200
	metaBudget     = 25 * time.Second
	maxRatePaths   = 1000
)

// Routes binds fs/meta, fs/page and fs/rating, whose contract is part of
// the fs package.
func Routes(r *v1.Router, s *Service) {
	h := handlers{fs: r.Deps().FS, s: s}
	r.Handle("POST /fs/meta", h.meta)
	r.Handle("GET /fs/page", h.page)
	r.Handle("POST /fs/rating", h.rate)
}

type handlers struct {
	fs *ccfs.Resolver
	s  *Service
}

type metaRequest struct {
	Paths   []string `json:"paths"`
	Columns []string `json:"columns"`
}

type metaResponse struct {
	Items map[string]Values `json:"items"`
}

func (h handlers) meta(w http.ResponseWriter, r *http.Request) error {
	var req metaRequest
	if err := v1.DecodeJSON(r, &req); err != nil {
		return err
	}
	if len(req.Paths) > maxMetaPaths || len(req.Columns) > maxMetaColumns {
		return v1.Errorf(http.StatusBadRequest, fmt.Sprintf("ask for at most %d paths and %d columns at once", maxMetaPaths, maxMetaColumns))
	}
	var cols []string
	for _, c := range req.Columns {
		if Known(c) && !containsField(cols, c) {
			cols = append(cols, c)
		}
	}
	out := metaResponse{Items: map[string]Values{}}
	if len(cols) == 0 {
		return v1.WriteJSON(w, r, http.StatusOK, out)
	}
	u := v1.UserFrom(r)
	files := make([]File, 0, len(req.Paths))
	asked := map[string]string{}
	for _, p := range req.Paths {
		f, ok := h.file(u, p)
		if !ok {
			continue
		}
		if _, dup := asked[f.Path]; dup {
			continue
		}
		asked[f.Path] = p
		files = append(files, f)
	}
	ctx, cancel := context.WithTimeout(r.Context(), metaBudget)
	defer cancel()
	for p, v := range h.s.Columns(ctx, files, cols) {
		if len(v) > 0 {
			out.Items[asked[p]] = v
		}
	}
	return v1.WriteJSON(w, r, http.StatusOK, out)
}

// file looks a path up for fs/meta. Paths the user may not see, that are
// gone or that are not real files and folders are skipped without a word,
// the list asks for whole screens at once.
func (h handlers) file(u *users.User, p string) (File, bool) {
	loc, err := h.fs.Check(u, p, ccfs.View)
	if err != nil || loc.Virtual() || loc.InArchive() || h.fs.Follows(u, loc, ccfs.View) != nil {
		return File{}, false
	}
	info, err := os.Stat(loc.Real)
	if err != nil {
		return File{}, false
	}
	return File{Path: loc.Path, Real: loc.Real, Size: info.Size(), MTime: info.ModTime(), Dir: info.IsDir()}, true
}

type rateRequest struct {
	Paths []string `json:"paths"`
	Stars float64  `json:"stars"`
}

// rateFailure is a file that kept its rating, with a code and its params
// for the interface to say why in its own language.
type rateFailure struct {
	Path   string         `json:"path"`
	Code   string         `json:"code,omitempty"`
	Detail string         `json:"detail"`
	Params map[string]any `json:"params,omitempty"`
}

type rateResponse struct {
	Rated  []string      `json:"rated"`
	Failed []rateFailure `json:"failed"`
}

func (h handlers) rate(w http.ResponseWriter, r *http.Request) error {
	var req rateRequest
	if err := v1.DecodeJSON(r, &req); err != nil {
		return err
	}
	if len(req.Paths) == 0 || len(req.Paths) > maxRatePaths {
		return v1.Errorf(http.StatusBadRequest, fmt.Sprintf("rate from 1 to %d paths at once", maxRatePaths))
	}
	if !validStars(req.Stars) {
		return v1.Errorf(http.StatusBadRequest, "stars go from 0, which takes the rating away, to 5 in half steps")
	}
	u := v1.UserFrom(r)
	out := rateResponse{Rated: []string{}, Failed: []rateFailure{}}
	for _, p := range req.Paths {
		f, err := h.writable(u, p)
		if err == nil {
			err = h.s.Rate(r.Context(), f, req.Stars)
		}
		if err == nil {
			err = h.fs.Settle(f.Real)
		}
		if err != nil {
			fail := failure(p, err)
			if c, ok := fail.Params["copy"].(string); ok {
				fschange.Created(c)
			}
			out.Failed = append(out.Failed, fail)
			continue
		}
		fschange.Created(f.Path)
		out.Rated = append(out.Rated, p)
	}
	return v1.WriteJSON(w, r, http.StatusOK, out)
}

// writable looks a path up for fs/rating, which changes the file.
func (h handlers) writable(u *users.User, p string) (File, error) {
	loc, err := h.fs.Check(u, p, ccfs.Modify)
	if err != nil {
		return File{}, err
	}
	if loc.Virtual() || loc.InArchive() {
		return File{}, ErrNotRateable
	}
	if err := h.fs.Follows(u, loc, ccfs.Modify); err != nil {
		return File{}, err
	}
	info, err := os.Stat(loc.Real)
	if err != nil {
		return File{}, err
	}
	if !info.Mode().IsRegular() {
		return File{}, ErrNotRateable
	}
	return File{Path: loc.Path, Real: loc.Real, Size: info.Size(), MTime: info.ModTime()}, nil
}

func failure(p string, err error) rateFailure {
	var torn *tornError
	switch {
	case errors.As(err, &torn):
		at := path.Join(path.Dir(p), torn.copy)
		return rateFailure{Path: p, Code: "mayBeDamaged", Detail: "the file may be damaged, a whole copy with the new rating is " + at, Params: map[string]any{"copy": at}}
	case errors.Is(err, ErrNotRateable):
		return rateFailure{Path: p, Code: "notRateable", Detail: err.Error()}
	case errors.Is(err, ErrOggCover):
		return rateFailure{Path: p, Code: "oggCover", Detail: err.Error()}
	case errors.Is(err, ErrHalfStar):
		return rateFailure{Path: p, Code: "wholeStars", Detail: err.Error()}
	case errors.Is(err, errNoTool):
		return rateFailure{Path: p, Code: "noFFmpeg", Detail: "ffmpeg is not installed"}
	case errors.Is(err, errDamaged):
		return rateFailure{Path: p, Code: "tagsUnreadable", Detail: err.Error()}
	}
	// Other errors may name the real path or a program's output, which
	// stays on the server.
	pr := v1.ProblemFor(err)
	if pr.Code == "" {
		pr.Code, _ = v1.CodeOf(err)
	}
	return rateFailure{Path: p, Code: pr.Code, Detail: cmp.Or(pr.Detail, "the rating could not be written")}
}

func (h handlers) page(w http.ResponseWriter, r *http.Request) error {
	q := r.URL.Query()
	if q.Get("path") == "" {
		return v1.Errorf(http.StatusBadRequest, "path is required")
	}
	page, err := intParam(q.Get("page"), 1, 1, 100000)
	if err != nil {
		return v1.Errorf(http.StatusBadRequest, "page is a number from 1")
	}
	width, err := intParam(q.Get("width"), DefaultPageWidth, 64, MaxPageWidth)
	if err != nil {
		return v1.Errorf(http.StatusBadRequest, fmt.Sprintf("width is a number from 64 to %d", MaxPageWidth))
	}
	u := v1.UserFrom(r)
	loc, err := h.fs.Check(u, q.Get("path"), ccfs.Download)
	if err != nil {
		return err
	}
	if loc.Virtual() || loc.InArchive() {
		return v1.Coded(http.StatusUnsupportedMediaType, "noPages", "this has no pages to show")
	}
	if err := h.fs.Follows(u, loc, ccfs.Download); err != nil {
		return err
	}
	info, err := os.Stat(loc.Real)
	if err != nil {
		return err
	}
	ext := extOf(path.Base(loc.Path))
	if !info.Mode().IsRegular() || !(mupdfExts[ext] || pictureExts[ext]) {
		return v1.Coded(http.StatusUnsupportedMediaType, "noPages", "this file has no pages to show")
	}
	etag := fmt.Sprintf(`"%x-%x-p%d-w%d"`, info.Size(), info.ModTime().UnixNano(), page, width)
	hdr := w.Header()
	hdr.Set("ETag", etag)
	// With the file's mtime in v the URL changes whenever the page might,
	// so the browser may keep it.
	if q.Get("v") != "" {
		hdr.Set("Cache-Control", "private, max-age=31536000, immutable")
	} else {
		hdr.Set("Cache-Control", "private, no-cache")
	}
	if r.Header.Get("If-None-Match") == etag {
		w.WriteHeader(http.StatusNotModified)
		return nil
	}
	d, err := h.s.Page(r.Context(), loc.Real, page, width)
	if err != nil {
		hdr.Del("ETag")
		hdr.Del("Cache-Control")
		switch {
		case errors.Is(err, ErrNoRenderer):
			return v1.Coded(http.StatusServiceUnavailable, "noMupdf", "pages can not be drawn because MuPDF is missing")
		case errors.Is(err, ErrNoPage):
			return v1.Coded(http.StatusNotFound, "noPage", "this page does not exist or can not be drawn")
		}
		return err
	}
	hdr.Set("Content-Type", http.DetectContentType(d.Data))
	hdr.Set("X-Page-Count", strconv.Itoa(d.Pages))
	if d.Width > 0 && d.Height > 0 {
		hdr.Set("X-Page-Size", fmt.Sprintf("%.0fx%.0f", d.Width, d.Height))
	}
	hdr.Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(http.StatusOK)
	_, err = w.Write(d.Data)
	return err
}

func intParam(s string, def, lo, hi int) (int, error) {
	if s == "" {
		return def, nil
	}
	n, err := strconv.Atoi(s)
	if err != nil || n < lo || n > hi {
		return 0, errors.New("out of range")
	}
	return n, nil
}
