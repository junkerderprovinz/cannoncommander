package fsapi

import (
	"context"
	"net/http"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	goffmpeg "github.com/gtsteffaniak/go-ffmpeg"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/ffmpeg"
)

func TestPeaksFollowTheLoudnessOfASong(t *testing.T) {
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg not available")
	}
	f := newFixture(t)
	song := filepath.Join(f.share, "musik", "ton.flac")
	gen := exec.Command("ffmpeg", "-hide_banner", "-loglevel", "error",
		"-f", "lavfi", "-i", "sine=frequency=440:duration=2",
		"-af", "volume='if(lt(t,1),1,0)':eval=frame", "-y", song)
	if out, err := gen.CombinedOutput(); err != nil {
		t.Skipf("could not make the song: %v %s", err, out)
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
	got := decode[Peaks](t, f.get(t, "jdp", "/fs/peaks", "/mnt/user/musik/ton.flac", "n", "4"))
	if len(got.Peaks) != 4 || got.Peaks[0] < 0.9 || got.Peaks[3] > 0.05 {
		t.Fatalf("peaks %v", got.Peaks)
	}
}

func TestPeaksTakeACountTheWaveCanShow(t *testing.T) {
	withoutFFmpeg(t)
	f := newFixture(t)
	for _, n := range []string{"", "0", "-3", "x", "100000"} {
		if rec := f.get(t, "jdp", "/fs/peaks", "/mnt/user/musik/ton.flac", "n", n); rec.Code != http.StatusBadRequest {
			t.Errorf("n=%q: %d", n, rec.Code)
		}
	}
}
