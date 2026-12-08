package preview

import (
	"bytes"
	"context"
	"encoding/binary"
	"image"
	"image/color"
	"image/jpeg"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"testing"
	"time"

	goffmpeg "github.com/gtsteffaniak/go-ffmpeg"
	"github.com/stretchr/testify/require"
	"golang.org/x/image/tiff"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/ffmpeg"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/indexing/iteminfo"
)

var ffmpegOnce struct {
	sync.Once
	err error
}

func withFFmpeg(t *testing.T) {
	t.Helper()
	if _, err := exec.LookPath("ffmpeg"); err != nil {
		t.Skip("ffmpeg not available")
	}
	ffmpegOnce.Do(func() {
		ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
		defer cancel()
		ffmpegOnce.err = ffmpeg.Initialize(ctx, ffmpeg.InitOptions{
			Concurrency: goffmpeg.Concurrency{MaxProbe: 2, MaxDecode: 2, MaxEncode: 1},
			CacheDir:    os.TempDir(),
			SkipHWTests: true,
		})
	})
	require.NoError(t, ffmpegOnce.err)
}

// tiffDeclaring is an RGB TIFF that states a size in its header and has no pixels.
func tiffDeclaring(width, height uint32) []byte {
	type entry struct {
		tag, kind uint16
		count, value uint32
	}
	const short, long = 3, 4
	entries := []entry{
		{256, long, 1, width},
		{257, long, 1, height},
		{258, short, 3, 0},
		{259, short, 1, 1},
		{262, short, 1, 2},
		{273, long, 1, 0},
		{277, short, 1, 3},
		{278, long, 1, height},
		{279, long, 1, 0},
	}
	ifd := uint32(8)
	bits := ifd + 2 + uint32(len(entries))*12 + 4
	out := []byte("II*\x00")
	out = binary.LittleEndian.AppendUint32(out, ifd)
	out = binary.LittleEndian.AppendUint16(out, uint16(len(entries)))
	for _, e := range entries {
		if e.tag == 258 {
			e.value = bits
		}
		out = binary.LittleEndian.AppendUint16(out, e.tag)
		out = binary.LittleEndian.AppendUint16(out, e.kind)
		out = binary.LittleEndian.AppendUint32(out, e.count)
		if e.kind == short && e.count == 1 {
			out = binary.LittleEndian.AppendUint16(out, uint16(e.value))
			out = append(out, 0, 0)
		} else {
			out = binary.LittleEndian.AppendUint32(out, e.value)
		}
	}
	out = binary.LittleEndian.AppendUint32(out, 0)
	for range 3 {
		out = binary.LittleEndian.AppendUint16(out, 8)
	}
	return out
}

func TestTiffDeclaringStatesItsSize(t *testing.T) {
	cfg, format, err := image.DecodeConfig(bytes.NewReader(tiffDeclaring(24474, 7298)))
	require.NoError(t, err)
	require.Equal(t, "tiff", format)
	require.Equal(t, image.Config{ColorModel: cfg.ColorModel, Width: 24474, Height: 7298}, cfg)
}

func TestFitsAStitchedPanoramaTIFFWhenFFmpegDrawsIt(t *testing.T) {
	path := filepath.Join(t.TempDir(), "Panorama.tif")
	require.NoError(t, os.WriteFile(path, tiffDeclaring(24474, 7298), 0o644))
	const size = 659 << 20
	require.False(t, Fits(path, size), "without ffmpeg")
	withFFmpeg(t)
	require.True(t, Fits(path, size))
	require.NoError(t, os.WriteFile(path, tiffDeclaring(30000, 10000), 0o644))
	require.False(t, Fits(path, size), "beyond what ffmpeg is given")
}

func TestATIFFWithTooManyPixelsForGoComesFromFFmpeg(t *testing.T) {
	withFFmpeg(t)
	img := image.NewRGBA(image.Rect(0, 0, 320, 120))
	for i := range img.Pix {
		img.Pix[i] = uint8(i)
	}
	img.Set(0, 0, color.White)
	var buf bytes.Buffer
	require.NoError(t, tiff.Encode(&buf, img, nil))
	file := iteminfo.ExtendedFileInfo{RealPath: filepath.Join(t.TempDir(), "Panorama.tif")}
	require.NoError(t, os.WriteFile(file.RealPath, buf.Bytes(), 0o644))
	out, err := tiffWithFFmpeg(context.Background(), &Service{}, file, "large", ErrTooManyPixels)
	require.NoError(t, err)
	_, err = jpeg.Decode(bytes.NewReader(out))
	require.NoError(t, err)
}
