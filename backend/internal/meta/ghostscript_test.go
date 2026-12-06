package meta

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func haveGhostscript(t *testing.T) string {
	t.Helper()
	gs := Ghostscript()
	if gs == "" {
		t.Skip("Ghostscript is not installed: put gs on the PATH or point CC_GS at it")
	}
	return gs
}

// withoutGhostscript makes s behave as on a server without Ghostscript.
func withoutGhostscript(s *Service) *Service {
	s.ghostscript = func() string { return "" }
	return s
}

// filledEPS is an EPS without a preview whose box is filled with one colour.
func filledEPS(w, h int, rgb string) string {
	return fmt.Sprintf("%%!PS-Adobe-3.0 EPSF-3.0\n%%%%BoundingBox: 0 0 %d %d\n%s setrgbcolor 0 0 %d %d rectfill\n%%%%EOF\n", w, h, rgb, w, h)
}

// twoPagePS is a PostScript document with a red first and a blue second
// page, the page count and size in its header.
const twoPagePS = "%!PS-Adobe-3.0\n%%Pages: 2\n%%DocumentMedia: Streifen 200 100 0 () ()\n%%EndComments\n" +
	"<< /PageSize [200 100] >> setpagedevice\n" +
	"%%Page: 1 1\n1 0 0 setrgbcolor 0 0 200 100 rectfill showpage\n" +
	"%%Page: 2 2\n0 0 1 setrgbcolor 0 0 200 100 rectfill showpage\n%%EOF\n"

func TestGhostscriptDrawsAnEPSWithoutAPreviewCroppedToItsBox(t *testing.T) {
	haveGhostscript(t)
	s := newService(t)
	p := writeFile(t, filepath.Join(t.TempDir(), "Logo Entwurf.eps"), []byte(filledEPS(40, 20, "1 0 0")))
	data, pages, err := s.Page(context.Background(), p, 1, 400)
	if err != nil {
		t.Fatal(err)
	}
	if pages != 1 {
		t.Errorf("%d pages, want 1", pages)
	}
	img := decoded(t, data)
	if b := img.Bounds(); b.Dx() != 400 || b.Dy() != 200 {
		t.Errorf("picture is %dx%d, want 400x200", b.Dx(), b.Dy())
	}
	if r, g, b := rgb(img.At(200, 100)); r < 200 || g > 60 || b > 60 {
		t.Errorf("the middle is not red: %v", img.At(200, 100))
	}
}

func TestGhostscriptDrawsAnOldIllustratorFileOnItsPage(t *testing.T) {
	haveGhostscript(t)
	s := newService(t)
	ai := "%!PS-Adobe-3.0 \n%%Creator: Adobe Illustrator(R) 8.0\n%%BoundingBox: 0 0 40 20\n%%EndComments\n" +
		"1 0 0 setrgbcolor 0 0 40 20 rectfill\n%%PageTrailer\nshowpage\n%%EOF\n"
	p := writeFile(t, filepath.Join(t.TempDir(), "alt.ai"), []byte(ai))
	data, pages, err := s.Page(context.Background(), p, 1, 400)
	if err != nil || pages != 1 {
		t.Fatalf("%d pages, %v", pages, err)
	}
	img := decoded(t, data)
	b := img.Bounds()
	if b.Dx() < 380 || b.Dx() > 420 || b.Dy() <= b.Dx() {
		t.Errorf("picture is %v, want an upright page about 400 wide", b)
	}
	if r, g, _ := rgb(img.At(5, b.Dy()-5)); r < 200 || g > 60 {
		t.Errorf("the drawing is not in the lower left corner: %v", img.At(5, b.Dy()-5))
	}
}

func TestGhostscriptDrawsTheAskedPageOfAPostScriptFile(t *testing.T) {
	haveGhostscript(t)
	s := newService(t)
	p := writeFile(t, filepath.Join(t.TempDir(), "brief.ps"), []byte(twoPagePS))
	data, pages, err := s.Page(context.Background(), p, 2, 200)
	if err != nil {
		t.Fatal(err)
	}
	if pages != 2 {
		t.Errorf("%d pages, want 2", pages)
	}
	if r, _, b := rgb(decoded(t, data).At(100, 50)); r > 60 || b < 200 {
		t.Errorf("page 2 is not the blue one")
	}
	if _, _, err := s.Page(context.Background(), p, 3, 200); !errors.Is(err, ErrNoPage) {
		t.Errorf("page 3 of 2: %v", err)
	}
}

func TestGhostscriptDrawsTheRealPictureAheadOfTheEmbeddedPreview(t *testing.T) {
	haveGhostscript(t)
	s := newService(t)
	blue := filledEPS(40, 20, "0 0 1")
	p := writeFile(t, filepath.Join(t.TempDir(), "windows.eps"), dosEPS(t, blue, redPicture(40, 20)))
	data, _, err := s.Page(context.Background(), p, 1, 400)
	if err != nil {
		t.Fatal(err)
	}
	img := decoded(t, data)
	if img.Bounds().Dx() != 400 {
		t.Errorf("picture is %v wide, want 400 as asked", img.Bounds().Dx())
	}
	if r, _, b := rgb(img.At(200, 100)); r > 60 || b < 200 {
		t.Errorf("got the red preview instead of the blue drawing")
	}
}

func TestGhostscriptKeepsAFileFromReadingOtherFiles(t *testing.T) {
	gs := haveGhostscript(t)
	s := newService(t)
	secret := writeFile(t, filepath.Join(t.TempDir(), "geheim.txt"), []byte("das Passwort"))
	hostile := "%!PS\n(" + filepath.ToSlash(secret) + ") (r) file 100 string readstring pop print\n0 0 moveto 10 10 lineto stroke showpage\n"
	p := writeFile(t, filepath.Join(t.TempDir(), "neugierig.ps"), []byte(hostile))
	_, _, err := s.ghostscriptPage(context.Background(), gs, p, 1, 200)
	if err == nil || !strings.Contains(err.Error(), "invalidfileaccess") {
		t.Fatalf("got %v, want Ghostscript to refuse the file access", err)
	}
	if strings.Contains(err.Error(), "Passwort") {
		t.Errorf("the secret came through: %v", err)
	}
}

func TestGhostscriptRunsSafeAndDrawsOnlyTheAskedPage(t *testing.T) {
	args := ghostscriptArgs("/mnt/user/docs/-x.eps", 3, 144, true)
	for _, want := range []string{"-dSAFER", "-dBATCH", "-dNOPAUSE", "-dFirstPage=3", "-dLastPage=3", "-r144", "-dEPSCrop", "-sOutputFile=-"} {
		if !slices.Contains(args, want) {
			t.Errorf("%v lacks %s", args, want)
		}
	}
	if last := args[len(args)-1]; last != "-f/mnt/user/docs/-x.eps" {
		t.Errorf("the file is passed as %q, want it behind -f", last)
	}
	if slices.Contains(ghostscriptArgs("/a.ps", 1, 72, false), "-dEPSCrop") {
		t.Error("a PostScript page is cropped to its bounding box")
	}
}

func TestTheResolutionMakesThePageAsWideAsAsked(t *testing.T) {
	cases := []struct {
		head  string
		width int
		want  int
	}{
		{"%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 40 20\n", 400, 720},
		{"%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 100 100 244 200\n", 200, 100},
		{"\xc5\xd0\xd3\xc6 header\n%!PS-Adobe-3.0 EPSF-3.0\r%%BoundingBox: 0 0 100 50\r", 100, 72},
		{"%!PS-Adobe-3.0\n%%BoundingBox: 0 0 40 20\n", 595, 72},
		{"%!PS-Adobe-3.0\n%%DocumentMedia: Streifen 200 100 0 () ()\n", 200, 72},
		{"%!PS-Adobe-3.0\n", 1190, 144},
		{"%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 1 1\n", 4096, maxGhostscriptDPI},
	}
	for _, c := range cases {
		if got := ghostscriptDPI([]byte(c.head), c.width); got != c.want {
			t.Errorf("%q at %d px: %d dpi, want %d", c.head, c.width, got, c.want)
		}
	}
}

func TestThePageCountComesFromTheDocumentStructureComments(t *testing.T) {
	dir := t.TempDir()
	cases := map[string]int{
		"%!PS-Adobe-3.0\n%%Pages: 7\n%%EndComments\n":                              7,
		"%!PS-Adobe-3.0\n%%Pages: (atend)\n%%EndComments\n%%Trailer\n%%Pages: 4\n": 4,
		"%!PS-Adobe-3.0\n%%EndComments\n":                                          1,
		"%!PS-Adobe-3.0\n%%Pages: 0\n":                                             1,
	}
	for ps, want := range cases {
		p := writeFile(t, filepath.Join(dir, "d.ps"), []byte(ps))
		if got := postScriptPages(p, []byte(ps)); got != want {
			t.Errorf("%q: %d pages, want %d", ps, got, want)
		}
	}
}

func TestWithoutGhostscriptTheEmbeddedPreviewStillShows(t *testing.T) {
	s := withoutGhostscript(newService(t))
	p := writeFile(t, filepath.Join(t.TempDir(), "windows.eps"), dosEPS(t, plainEPS, redPicture(40, 20)))
	data, _, err := s.Page(context.Background(), p, 1, 400)
	if err != nil {
		t.Fatal(err)
	}
	if b := decoded(t, data).Bounds(); b.Dx() != 40 {
		t.Errorf("picture is %v, want the 40 pixel preview", b)
	}
}

func TestABrokenGhostscriptFallsBackToTheEmbeddedPreview(t *testing.T) {
	s := newService(t)
	missing := filepath.Join(t.TempDir(), "gs")
	s.ghostscript = func() string { return missing }
	p := writeFile(t, filepath.Join(t.TempDir(), "windows.eps"), dosEPS(t, plainEPS, redPicture(40, 20)))
	data, pages, err := s.Page(context.Background(), p, 1, 400)
	if err != nil || pages != 1 {
		t.Fatalf("%d pages, %v", pages, err)
	}
	if b := decoded(t, data).Bounds(); b.Dx() != 40 {
		t.Errorf("picture is %v, want the 40 pixel preview", b)
	}
}

func TestGhostscriptLeavesPDFIllustratorFilesToMuPDF(t *testing.T) {
	dir := t.TempDir()
	pdf := writeFile(t, filepath.Join(dir, "neu.ai"), twoPagePDF())
	ps := writeFile(t, filepath.Join(dir, "alt.ai"), []byte(plainEPS))
	if drawsInGhostscript(pdf) {
		t.Error("a PDF Illustrator file goes to Ghostscript")
	}
	if !drawsInGhostscript(ps) {
		t.Error("a PostScript Illustrator file does not go to Ghostscript")
	}
}
