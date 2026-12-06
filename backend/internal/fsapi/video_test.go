package fsapi

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	goffmpeg "github.com/gtsteffaniak/go-ffmpeg"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/ffmpeg"
)

const film = "/mnt/user/filme/Sintel (2010)/Sintel (2010).mkv"

func withoutFFmpeg(t *testing.T) {
	t.Helper()
	was := findFFmpeg
	findFFmpeg = func(context.Context) *ffmpeg.Service { return nil }
	t.Cleanup(func() { findFFmpeg = was })
}

func problemCode(t *testing.T, rec *httptest.ResponseRecorder) string {
	t.Helper()
	var p struct {
		Code string `json:"code"`
	}
	if err := json.NewDecoder(rec.Body).Decode(&p); err != nil {
		t.Fatal(err)
	}
	return p.Code
}

func TestVideoPlaysDirectlyWithoutFFmpeg(t *testing.T) {
	withoutFFmpeg(t)
	f := newFixture(t)
	got := decode[VideoPlan](t, f.get(t, "jdp", "/fs/video", film))
	if got.Play != "direct" {
		t.Fatalf("play %q, want direct", got.Play)
	}
}

func TestVideoNeedsTheDownloadRight(t *testing.T) {
	withoutFFmpeg(t)
	f := newFixture(t)
	for _, endpoint := range []string{"/fs/video", "/fs/video/stream"} {
		if rec := f.get(t, "gast", endpoint, film); rec.Code != http.StatusForbidden {
			t.Errorf("%s for a guest: %d", endpoint, rec.Code)
		}
	}
}

func TestVideoStreamWithoutFFmpegIsAProblem(t *testing.T) {
	withoutFFmpeg(t)
	f := newFixture(t)
	rec := f.get(t, "jdp", "/fs/video/stream", film)
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	if code := problemCode(t, rec); code != "noFFmpeg" {
		t.Fatalf("code %q", code)
	}
}

func TestVideoStreamTakesTheStartInSeconds(t *testing.T) {
	withoutFFmpeg(t)
	f := newFixture(t)
	for _, start := range []string{"-1", "abc", "NaN", "Inf"} {
		if rec := f.get(t, "jdp", "/fs/video/stream", film, "t", start); rec.Code != http.StatusBadRequest {
			t.Errorf("t=%s: %d", start, rec.Code)
		}
	}
}

func TestVideoStreamTranscodesAnOldAVI(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg not available")
	}
	f := newFixture(t)
	avi := filepath.Join(f.share, "filme", "alt.avi")
	gen := exec.Command("ffmpeg", "-hide_banner", "-loglevel", "error",
		"-f", "lavfi", "-i", "testsrc=size=320x240:rate=25:duration=4",
		"-f", "lavfi", "-i", "sine=frequency=440:duration=4",
		"-c:v", "msmpeg4v2", "-c:a", "libmp3lame", "-y", avi)
	if err := gen.Run(); err != nil {
		t.Skipf("could not generate the AVI: %v", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()
	if err := ffmpeg.Initialize(ctx, ffmpeg.InitOptions{
		Concurrency: goffmpeg.Concurrency{MaxProbe: 2, MaxDecode: 2, MaxEncode: 1},
		CacheDir:    t.TempDir(),
		SkipHWTests: true,
	}); err != nil {
		t.Fatal(err)
	}

	plan := decode[VideoPlan](t, f.get(t, "jdp", "/fs/video", "/mnt/user/filme/alt.avi"))
	if plan.Play != "transcode" || plan.Duration < 3.9 || plan.Duration > 4.1 {
		t.Fatalf("plan %+v", plan)
	}
	rec := f.get(t, "jdp", "/fs/video/stream", "/mnt/user/filme/alt.avi", "t", "2")
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "video/mp4" {
		t.Fatalf("stream: %d %q %s", rec.Code, rec.Header().Get("Content-Type"), rec.Body)
	}
	out := filepath.Join(t.TempDir(), "out.mp4")
	if err := os.WriteFile(out, rec.Body.Bytes(), 0o644); err != nil {
		t.Fatal(err)
	}
	probe, err := exec.Command("ffprobe", "-v", "error", "-show_entries", "stream=codec_name", "-of", "csv=p=0", out).Output()
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Contains(probe, []byte("h264")) || !bytes.Contains(probe, []byte("aac")) {
		t.Fatalf("ffprobe of the stream: %s", probe)
	}
}
