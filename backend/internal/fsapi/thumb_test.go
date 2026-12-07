package fsapi

import (
	"bytes"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"math/rand/v2"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"

	"golang.org/x/image/tiff"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/adapters/fs/fileutils"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/preview"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/indexing/iteminfo"
)

var startPreviews sync.Once

func withPreviews(t *testing.T) {
	t.Helper()
	startPreviews.Do(func() {
		dir, err := os.MkdirTemp("", "cc-thumbs-")
		if err != nil {
			t.Fatal(err)
		}
		fileutils.SetFsPermissions(0o644, 0o755)
		_ = preview.StartPreviewGenerator(1, dir)
	})
}

// noise draws a picture that does not compress well, so it is large
// enough for the preview service to keep.
func noise(w, h int) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	r := rand.New(rand.NewPCG(1, 2))
	for y := range h {
		for x := range w {
			img.Set(x, y, color.RGBA{uint8(r.IntN(256)), uint8(r.IntN(256)), uint8(r.IntN(256)), 255})
		}
	}
	return img
}

func encode(t *testing.T, p string, enc func(*bytes.Buffer) error) {
	t.Helper()
	var buf bytes.Buffer
	if err := enc(&buf); err != nil {
		t.Fatal(err)
	}
	put(t, p, buf.Bytes())
}

func TestThumbOfAnImage(t *testing.T) {
	withPreviews(t)
	f := newFixture(t)
	encode(t, filepath.Join(f.share, "fotos", "2025", "bunt.png"), func(b *bytes.Buffer) error { return png.Encode(b, noise(64, 64)) })
	rec := f.get(t, "jdp", "/fs/thumb", "/mnt/user/fotos/2025/bunt.png")
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "image/png" || rec.Body.Len() == 0 {
		t.Fatalf("thumb: %d %q %s", rec.Code, rec.Header().Get("Content-Type"), rec.Body)
	}
	tag := rec.Header().Get("ETag")
	if again := f.request(t, "jdp", "/fs/thumb", "/mnt/user/fotos/2025/bunt.png", http.Header{"If-None-Match": {tag}}); again.Code != http.StatusNotModified {
		t.Errorf("unchanged: %d", again.Code)
	}
	if cc := f.get(t, "jdp", "/fs/thumb", "/mnt/user/fotos/2025/bunt.png", "v", "123").Header().Get("Cache-Control"); !strings.Contains(cc, "immutable") {
		t.Errorf("versioned cache control %q", cc)
	}
	if rec := f.get(t, "jdp", "/fs/thumb", "/mnt/user/fotos/2025/bunt.png", "size", "huge"); rec.Code != http.StatusBadRequest {
		t.Errorf("unknown size: %d", rec.Code)
	}
}

// Browsers draw no TIFF, so its preview has to come back in a format they do.
func TestThumbOfATIFFIsAPictureBrowsersDraw(t *testing.T) {
	withPreviews(t)
	f := newFixture(t)
	for name, img := range map[string]*image.RGBA{"klein.tif": noise(64, 48), "gross.tiff": noise(900, 600)} {
		encode(t, filepath.Join(f.share, "fotos", name), func(b *bytes.Buffer) error { return tiff.Encode(b, img, nil) })
		rec := f.get(t, "jdp", "/fs/thumb", "/mnt/user/fotos/"+name, "size", "large")
		if rec.Code != http.StatusOK {
			t.Fatalf("%s: %d %s", name, rec.Code, rec.Body)
		}
		if ct := rec.Header().Get("Content-Type"); ct != "image/jpeg" && ct != "image/png" {
			t.Errorf("%s: content type %q", name, ct)
		}
	}
}

// The pixels a picture states decide whether it gets drawn, not the bytes its file takes on disk.
func TestThumbOfABigFileWithFewPixels(t *testing.T) {
	withPreviews(t)
	f := newFixture(t)
	var buf bytes.Buffer
	if err := tiff.Encode(&buf, noise(64, 48), nil); err != nil {
		t.Fatal(err)
	}
	buf.Write(make([]byte, iteminfo.LargeFileSizeThreshold))
	put(t, filepath.Join(f.share, "fotos", "kamera.tif"), buf.Bytes())
	rec := f.get(t, "jdp", "/fs/thumb", "/mnt/user/fotos/kamera.tif", "size", "large")
	if rec.Code != http.StatusOK {
		t.Fatalf("%d %s", rec.Code, rec.Body)
	}
}

func TestThumbOfAFolderShowsItsPoster(t *testing.T) {
	withPreviews(t)
	f := newFixture(t)
	encode(t, filepath.Join(f.share, "filme", "Sintel (2010)", "poster.jpg"), func(b *bytes.Buffer) error {
		return jpeg.Encode(b, noise(40, 60), &jpeg.Options{Quality: 95})
	})
	rec := f.get(t, "jdp", "/fs/thumb", "/mnt/user/filme/Sintel (2010)")
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "image/jpeg" {
		t.Fatalf("folder thumb: %d %q", rec.Code, rec.Header().Get("Content-Type"))
	}
	if rec := f.get(t, "jdp", "/fs/thumb", "/mnt/user/musik/Podcasts"); rec.Code != http.StatusNotFound {
		t.Errorf("folder without a picture: %d", rec.Code)
	}
}

func TestThumbIsMissingForPlainFiles(t *testing.T) {
	withPreviews(t)
	f := newFixture(t)
	for _, p := range []string{"/mnt/user/downloads/setup-notes.md", "/mnt", "/mnt/user/fehlt.jpg"} {
		if rec := f.get(t, "jdp", "/fs/thumb", p); rec.Code != http.StatusNotFound {
			t.Errorf("%s: %d", p, rec.Code)
		}
	}
	if rec := f.get(t, "anna", "/fs/thumb", "/mnt/user/filme/Sintel (2010)/poster.jpg"); rec.Code != http.StatusForbidden {
		t.Errorf("outside the scope: %d", rec.Code)
	}
}

func TestThumbOfAPageNamedLikeAPictureIsMissing(t *testing.T) {
	withPreviews(t)
	f := newFixture(t)
	page := []byte("<!doctype html><html><body><script>alert(document.domain)</script></body></html>" + strings.Repeat(" ", 200))
	put(t, filepath.Join(f.share, "fotos", "seite.png"), page)
	rec := f.get(t, "jdp", "/fs/thumb", "/mnt/user/fotos/seite.png")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("thumb: %d %q", rec.Code, rec.Header().Get("Content-Type"))
	}
	if rec.Header().Get("ETag") != "" || rec.Header().Get("Cache-Control") != "no-store" {
		t.Errorf("a missing thumbnail may be cached: %v", rec.Header())
	}
}

func TestThumbOfADrawingIsMissing(t *testing.T) {
	withPreviews(t)
	f := newFixture(t)
	drawing := `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script>` + strings.Repeat(" ", 200) + `</svg>`
	put(t, filepath.Join(f.share, "fotos", "bild.svg"), []byte(drawing))
	if rec := f.get(t, "jdp", "/fs/thumb", "/mnt/user/fotos/bild.svg"); rec.Code != http.StatusNotFound {
		t.Fatalf("thumb: %d %q", rec.Code, rec.Header().Get("Content-Type"))
	}
}

func TestThumbCannotRunAsAPage(t *testing.T) {
	withPreviews(t)
	f := newFixture(t)
	encode(t, filepath.Join(f.share, "fotos", "bunt.png"), func(b *bytes.Buffer) error { return png.Encode(b, noise(64, 64)) })
	rec := f.get(t, "jdp", "/fs/thumb", "/mnt/user/fotos/bunt.png")
	if rec.Code != http.StatusOK || rec.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatalf("thumb: %d %v", rec.Code, rec.Header())
	}
	if csp := rec.Header().Get("Content-Security-Policy"); !strings.Contains(csp, "sandbox") {
		t.Errorf("csp %q", csp)
	}
}

func TestThumbOfASmallAVIFKeepsItsType(t *testing.T) {
	withPreviews(t)
	f := newFixture(t)
	data := append([]byte("\x00\x00\x00\x1cftypavif\x00\x00\x00\x00avifmif1miaf"), make([]byte, 200)...)
	put(t, filepath.Join(f.share, "fotos", "klein.avif"), data)
	rec := f.get(t, "jdp", "/fs/thumb", "/mnt/user/fotos/klein.avif")
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "image/avif" {
		t.Fatalf("thumb: %d %q", rec.Code, rec.Header().Get("Content-Type"))
	}
}

func TestThumbOfAnImageDeclaringTooManyPixelsIsMissing(t *testing.T) {
	withPreviews(t)
	f := newFixture(t)
	ihdr := []byte("\x00\x00\x00\x0dIHDR\x00\x00\x4e\x20\x00\x00\x4e\x20\x08\x06\x00\x00\x00\xe3\x70\x46\x39")
	data := append([]byte("\x89PNG\r\n\x1a\n"), ihdr...)
	data = append(data, make([]byte, 300<<10)...)
	put(t, filepath.Join(f.share, "fotos", "riesig.png"), data)
	if rec := f.get(t, "jdp", "/fs/thumb", "/mnt/user/fotos/riesig.png"); rec.Code != http.StatusNotFound {
		t.Fatalf("thumb: %d %s", rec.Code, rec.Body)
	}
}
