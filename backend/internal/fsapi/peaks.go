package fsapi

import (
	"errors"
	"net/http"
	"strconv"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
)

// maxPeaks is more peaks than any screen has pixels for a wave.
const maxPeaks = 8000

var (
	errPeakCount = v1.Errorf(http.StatusBadRequest, "n is a count of peaks from 1 to 8000")
	errNoSound   = v1.Coded(http.StatusUnprocessableEntity, "noSound", "ffmpeg finds no sound in the file")
)

// Peaks is the answer of GET /fs/peaks.
type Peaks struct {
	// Peaks holds the loudest point of each stretch of the song, from 0 to
	// 1 for the loudest of all.
	Peaks []float64 `json:"peaks"`
}

func (h handlers) peaks(w http.ResponseWriter, r *http.Request) error {
	q := r.URL.Query()
	n, err := strconv.Atoi(q.Get("n"))
	if err != nil || n < 1 || n > maxPeaks {
		return errPeakCount
	}
	loc, _, err := h.file(v1.UserFrom(r), q.Get("path"), ccfs.Download)
	if errors.Is(err, errArchived) {
		return v1.Coded(http.StatusBadRequest, "inArchive", "a song inside an archive gets its wave in the browser")
	}
	if err != nil {
		return err
	}
	svc := findFFmpeg(r.Context())
	if svc == nil {
		return errNoFFmpeg
	}
	p, err := svc.Peaks(r.Context(), loc.Real, n)
	if err != nil {
		if r.Context().Err() != nil {
			return r.Context().Err()
		}
		return errNoSound
	}
	return v1.WriteJSON(w, r, http.StatusOK, Peaks{Peaks: p})
}
