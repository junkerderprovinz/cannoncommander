package ffmpeg

import (
	"bufio"
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"math"
	"os/exec"
	"strconv"
	"strings"
	"time"

	goffmpeg "github.com/gtsteffaniak/go-ffmpeg"
)

// peakRate is the rate a song is read at for its wave: plenty for one peak
// per pixel of a short song, and quick to decode for an hour-long one.
const peakRate = 8000

// peakStep is how many samples go into one fine peak, 10 ms at peakRate, so
// even a long mix keeps few of them in memory before they are spread.
const peakStep = 80

var errSilent = errors.New("the file has no sound to read")

// Peaks reads the loudest point of each of n equal stretches of the first
// audio track in file, scaled so the loudest of all is 1.
func (s *Service) Peaks(ctx context.Context, file string, n int) ([]float64, error) {
	if err := s.inner.Acquire(ctx, goffmpeg.SlotDecode); err != nil {
		return nil, err
	}
	defer s.inner.Release(goffmpeg.SlotDecode)

	cmd := exec.CommandContext(ctx, s.FFmpegPath(), "-v", "error", "-nostdin", "-i", file,
		"-map", "0:a:0", "-ac", "1", "-ar", strconv.Itoa(peakRate), "-f", "s16le", "pipe:1")
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	cmd.WaitDelay = 2 * time.Second
	out, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	peaks, readErr := peaksOf(out, n, peakStep)
	if err := cmd.Wait(); err != nil {
		return nil, fmt.Errorf("ffmpeg: %w: %s", err, strings.TrimSpace(stderr.String()))
	}
	return peaks, readErr
}

// peaksOf reads 16-bit little-endian samples, keeps the loudest of every
// step of them, and spreads those over n peaks.
func peaksOf(r io.Reader, n, step int) ([]float64, error) {
	br := bufio.NewReaderSize(r, 64<<10)
	var fine []int32
	var buf [2]byte
	loudest, k := int32(0), 0
	for {
		if _, err := io.ReadFull(br, buf[:]); err != nil {
			break
		}
		v := int32(int16(binary.LittleEndian.Uint16(buf[:])))
		loudest = max(loudest, v, -v)
		if k++; k == step {
			fine, loudest, k = append(fine, loudest), 0, 0
		}
	}
	if k > 0 {
		fine = append(fine, loudest)
	}
	if len(fine) == 0 {
		return nil, errSilent
	}
	top := int32(0)
	peaks := make([]float64, n)
	for i := range peaks {
		from := i * len(fine) / n
		to := max(from+1, (i+1)*len(fine)/n)
		for _, v := range fine[from:to] {
			peaks[i] = max(peaks[i], float64(v))
		}
		top = max(top, int32(peaks[i]))
	}
	if top == 0 {
		return peaks, nil
	}
	for i, v := range peaks {
		peaks[i] = math.Round(v/float64(top)*1000) / 1000
	}
	return peaks, nil
}
