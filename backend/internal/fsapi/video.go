package fsapi

import (
	"errors"
	"math"
	"net/http"
	"strconv"

	"github.com/gtsteffaniak/go-logger/logger"
	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/ffmpeg"
)

// findFFmpeg waits for the desktop app's look for ffmpeg. Tests replace it.
var findFFmpeg = ffmpeg.Wait

var (
	errNoFFmpeg   = v1.Coded(http.StatusServiceUnavailable, "noFFmpeg", "ffmpeg is not installed")
	errNoEncoder  = v1.Coded(http.StatusServiceUnavailable, "noEncoder", "ffmpeg has no H.264 encoder")
	errUnplayable = v1.Coded(http.StatusUnprocessableEntity, "unplayable", "ffmpeg cannot read the video")
	errBadStart   = v1.Errorf(http.StatusBadRequest, "t is a number of seconds from 0")
)

// VideoPlan is the answer of GET /fs/video.
type VideoPlan struct {
	// Play is direct, remux, transcode, or none when the video would need
	// encoding and ffmpeg has no encoder for it.
	Play     string  `json:"play"`
	Duration float64 `json:"duration,omitempty"`
}

var playDirectly = VideoPlan{Play: string(ffmpeg.PlayDirect)}

func (h handlers) video(w http.ResponseWriter, r *http.Request) error {
	q := r.URL.Query()
	loc, _, err := h.file(v1.UserFrom(r), q.Get("path"), ccfs.Download)
	if errors.Is(err, errArchived) {
		return v1.WriteJSON(w, r, http.StatusOK, playDirectly)
	}
	if err != nil {
		return err
	}
	svc := findFFmpeg(r.Context())
	if svc == nil {
		return v1.WriteJSON(w, r, http.StatusOK, playDirectly)
	}
	// What ffprobe cannot read, ffmpeg cannot play either, and the browser
	// may still manage.
	m, err := svc.Media(r.Context(), loc.Real)
	if err != nil {
		return v1.WriteJSON(w, r, http.StatusOK, playDirectly)
	}
	play := string(ffmpeg.PlayFor(m, flag(q.Get("hevc"))))
	if play == string(ffmpeg.PlayTranscode) && svc.H264Encoder() == "" {
		play = "none"
	}
	return v1.WriteJSON(w, r, http.StatusOK, VideoPlan{Play: play, Duration: m.Duration})
}

func (h handlers) videoStream(w http.ResponseWriter, r *http.Request) error {
	q := r.URL.Query()
	start := 0.0
	if s := q.Get("t"); s != "" {
		var err error
		start, err = strconv.ParseFloat(s, 64)
		if err != nil || start < 0 || math.IsNaN(start) || math.IsInf(start, 0) {
			return errBadStart
		}
	}
	loc, _, err := h.file(v1.UserFrom(r), q.Get("path"), ccfs.Download)
	if errors.Is(err, errArchived) {
		return v1.Coded(http.StatusBadRequest, "inArchive", "videos inside archives play as they are")
	}
	if err != nil {
		return err
	}
	svc := findFFmpeg(r.Context())
	if svc == nil {
		return errNoFFmpeg
	}
	m, err := svc.Media(r.Context(), loc.Real)
	if err != nil {
		return errUnplayable
	}
	play := ffmpeg.PlayFor(m, flag(q.Get("hevc")))
	// Only another client asks to stream a video the browser plays as it is,
	// and encoding works for every video.
	if play == ffmpeg.PlayDirect {
		play = ffmpeg.PlayTranscode
	}

	hdr := w.Header()
	hdr.Set("Content-Type", "video/mp4")
	hdr.Set("X-Content-Type-Options", "nosniff")
	hdr.Set("Cache-Control", "no-store")
	hdr.Set("Accept-Ranges", "none")
	out := &flushWriter{w: w, rc: http.NewResponseController(w)}
	err = svc.Stream(r.Context(), out, loc.Real, m, play, start)
	switch {
	case err == nil || r.Context().Err() != nil:
		return nil
	case errors.Is(err, ffmpeg.ErrNoEncoder):
		return errNoEncoder
	case !out.wrote:
		logger.Debugf("video stream of %s: %v", loc.Real, err)
		return errUnplayable
	}
	logger.Debugf("video stream of %s broke off: %v", loc.Real, err)
	return nil
}

// flushWriter sends every piece ffmpeg writes at once, so playing starts with
// the first fragment instead of a full buffer.
type flushWriter struct {
	w     http.ResponseWriter
	rc    *http.ResponseController
	wrote bool
}

func (f *flushWriter) Write(p []byte) (int, error) {
	f.wrote = true
	n, err := f.w.Write(p)
	if err == nil {
		err = f.rc.Flush()
	}
	return n, err
}
