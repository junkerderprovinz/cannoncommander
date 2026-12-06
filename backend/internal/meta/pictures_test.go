package meta

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"path/filepath"
	"strings"
	"testing"

	"golang.org/x/image/tiff"
)

func decoded(t *testing.T, data []byte) image.Image {
	t.Helper()
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("not a picture: %v (% x)", err, data[:min(8, len(data))])
	}
	return img
}

func redPicture(w, h int) *image.RGBA {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for i := 0; i < len(img.Pix); i += 4 {
		img.Pix[i], img.Pix[i+3] = 0xff, 0xff
	}
	return img
}

func jpegOf(t *testing.T, img image.Image) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := jpeg.Encode(&b, img, nil); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func pngOf(t *testing.T, img image.Image) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// xmpWithThumbnail is an XMP packet as Adobe's programs write it, with the
// thumbnail's base64 broken into lines by &#xA; entities.
func xmpWithThumbnail(pic []byte) string {
	enc := base64.StdEncoding.EncodeToString(pic)
	var lines []string
	for len(enc) > 76 {
		lines, enc = append(lines, enc[:76]), enc[76:]
	}
	lines = append(lines, enc)
	return `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">` +
		`<rdf:Description xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:xmpGImg="http://ns.adobe.com/xap/1.0/g/img/"><xmp:Thumbnails><rdf:Alt><rdf:li rdf:parseType="Resource">` +
		`<xmpGImg:width>40</xmpGImg:width><xmpGImg:height>20</xmpGImg:height><xmpGImg:format>JPEG</xmpGImg:format><xmpGImg:image>` +
		strings.Join(lines, "&#xA;") + `</xmpGImg:image></rdf:li></rdf:Alt></xmp:Thumbnails></rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`
}

const plainEPS = "%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 40 20\nnewpath 0 0 moveto 40 20 lineto stroke\nshowpage\n%%EOF\n"

// dosEPS wraps PostScript in the binary header of an EPS saved for
// Windows, with a TIFF preview behind the PostScript.
func dosEPS(t *testing.T, ps string, preview image.Image) []byte {
	t.Helper()
	var pic bytes.Buffer
	if err := tiff.Encode(&pic, preview, nil); err != nil {
		t.Fatal(err)
	}
	head := make([]byte, 30)
	copy(head, []byte{0xC5, 0xD0, 0xD3, 0xC6})
	binary.LittleEndian.PutUint32(head[4:], 30)
	binary.LittleEndian.PutUint32(head[8:], uint32(len(ps)))
	binary.LittleEndian.PutUint32(head[20:], uint32(30+len(ps)))
	binary.LittleEndian.PutUint32(head[24:], uint32(pic.Len()))
	binary.LittleEndian.PutUint16(head[28:], 0xFFFF)
	return append(append(head, ps...), pic.Bytes()...)
}

// epsiPreview is the device independent preview of EPSI: hex rows in
// comments, where a set bit is black.
func epsiPreview() string {
	return "%!PS-Adobe-3.0 EPSF-3.0\n%%BoundingBox: 0 0 16 2\n%%BeginPreview: 16 2 1 2\n% FF00\n% 00FF\n%%EndPreview\nshowpage\n"
}

// psdFile lays out a Photoshop file of the given version, 1 for PSD and 2
// for PSB, with an RGB composite of one colour, packed with RLE when rle is
// set.
func psdFile(version uint16, w, h int, rgb [3]byte, rle bool) []byte {
	var b bytes.Buffer
	put := func(v any) { binary.Write(&b, binary.BigEndian, v) }
	b.WriteString("8BPS")
	put(version)
	b.Write(make([]byte, 6))
	put(uint16(3))
	put(uint32(h))
	put(uint32(w))
	put(uint16(8))
	put(uint16(3))
	put(uint32(0))
	put(uint32(0))
	if version == 2 {
		put(uint64(0))
	} else {
		put(uint32(0))
	}
	if !rle {
		put(uint16(0))
		for c := 0; c < 3; c++ {
			b.Write(bytes.Repeat([]byte{rgb[c]}, w*h))
		}
		return b.Bytes()
	}
	put(uint16(1))
	for c := 0; c < 3; c++ {
		for y := 0; y < h; y++ {
			n := len(packBits(w, rgb[c]))
			if version == 2 {
				put(uint32(n))
			} else {
				put(uint16(n))
			}
		}
	}
	for c := 0; c < 3; c++ {
		for y := 0; y < h; y++ {
			b.Write(packBits(w, rgb[c]))
		}
	}
	return b.Bytes()
}

// packBits writes n copies of v as PackBits runs of up to 128 bytes.
func packBits(n int, v byte) []byte {
	var out []byte
	for n > 0 {
		k := min(n, 128)
		out = append(out, byte(257-k), v)
		n -= k
	}
	return out
}

func TestAnIllustratorFileOpensAsItsPDF(t *testing.T) {
	haveTools(t, "mutool")
	s := newService(t)
	p := writeFile(t, filepath.Join(t.TempDir(), "logo.ai"), twoPagePDF())
	data, pages, err := s.Page(context.Background(), p, 2, 200)
	if err != nil {
		t.Fatal(err)
	}
	if pages != 2 {
		t.Errorf("%d pages, want 2", pages)
	}
	decoded(t, data)
}

func TestAPhotoshopFileOpensInMuPDF(t *testing.T) {
	haveTools(t, "mutool")
	s := newService(t)
	p := writeFile(t, filepath.Join(t.TempDir(), "plakat.psd"), psdFile(1, 6, 4, [3]byte{0, 0, 0xff}, false))
	data, pages, err := s.Page(context.Background(), p, 1, 200)
	if err != nil {
		t.Fatal(err)
	}
	if pages != 1 {
		t.Errorf("%d pages, want 1", pages)
	}
	decoded(t, data)
}

func TestWordTemplatesAndMacroFilesOpenInMuPDF(t *testing.T) {
	haveTools(t, "mutool")
	s := newService(t)
	dir := t.TempDir()
	for _, name := range []string{"vorlage.dotx", "makro.docm"} {
		p := writeFile(t, filepath.Join(dir, name), wordWithText(t, "Hallo"))
		if _, pages, err := s.Page(context.Background(), p, 1, 200); err != nil || pages != 1 {
			t.Errorf("%s: %d pages, %v", name, pages, err)
		}
	}
}

func wordWithText(t *testing.T, text string) []byte {
	return zipOf(t, map[string]string{
		"[Content_Types].xml":          `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
		"_rels/.rels":                  `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
		"word/_rels/document.xml.rels": `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>`,
		"word/document.xml":            `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>` + text + `</w:t></w:r></w:p></w:body></w:document>`,
	})
}

func TestPicturesInsideAdobeFiles(t *testing.T) {
	thumb := jpegOf(t, redPicture(40, 20))
	cases := []struct {
		name string
		data func(t *testing.T) []byte
		w, h int
	}{
		{"windows.eps", func(t *testing.T) []byte { return dosEPS(t, plainEPS, redPicture(40, 20)) }, 40, 20},
		{"illustrator.eps", func(*testing.T) []byte { return []byte(plainEPS[:40] + xmpWithThumbnail(thumb) + plainEPS[40:]) }, 40, 20},
		{"alt.ai", func(*testing.T) []byte {
			return []byte("%!PS-Adobe-3.0\n%%Creator: Adobe Illustrator(R) 8.0\n" + xmpWithThumbnail(thumb) + "\n%%EOF\n")
		}, 40, 20},
		{"skizze.eps", func(*testing.T) []byte { return []byte(epsiPreview()) }, 16, 2},
		{"broschuere.indd", func(*testing.T) []byte {
			return append(append([]byte("\x06\x06\xed\xf5\xd8\x1d\x46\xe5\xbd\x31\xef\xe7\xfe\x74\xb7\x1d"), bytes.Repeat([]byte{0}, 5000)...), xmpWithThumbnail(thumb)...)
		}, 40, 20},
		{"app.xd", func(t *testing.T) []byte {
			return zipOf(t, map[string]string{"mimetype": "application/vnd.adobe.sparkler.project+dcxucf", "manifest": "{}", "preview.png": string(pngOf(t, redPicture(30, 10)))})
		}, 30, 10},
		{"layout.idml", func(t *testing.T) []byte {
			return zipOf(t, map[string]string{"mimetype": "application/vnd.adobe.indesign-idml-package", "designmap.xml": "<Document/>", "META-INF/metadata.xml": xmpWithThumbnail(thumb)})
		}, 40, 20},
		{"riesig.psb", func(*testing.T) []byte { return psdFile(2, 6, 4, [3]byte{0xff, 0, 0}, true) }, 6, 4},
		{"flach.psb", func(*testing.T) []byte { return psdFile(2, 6, 4, [3]byte{0xff, 0, 0}, false) }, 6, 4},
	}
	s := withoutGhostscript(newService(t))
	dir := t.TempDir()
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			p := writeFile(t, filepath.Join(dir, c.name), c.data(t))
			data, pages, err := s.Page(context.Background(), p, 1, 1200)
			if err != nil {
				t.Fatal(err)
			}
			if pages != 1 {
				t.Errorf("%d pages, want 1", pages)
			}
			img := decoded(t, data)
			if b := img.Bounds(); b.Dx() != c.w || b.Dy() != c.h {
				t.Errorf("picture is %dx%d, want %dx%d", b.Dx(), b.Dy(), c.w, c.h)
			}
			if c.name == "skizze.eps" {
				if black, white := gray(img.At(0, 0)), gray(img.At(8, 0)); black > 10 || white < 245 {
					t.Errorf("preview bits drawn as %d and %d", black, white)
				}
			} else if r, g, _ := rgb(img.At(c.w/2, c.h/2)); r < 200 || g > 60 {
				t.Errorf("the middle is not red: %v", img.At(c.w/2, c.h/2))
			}
		})
	}
}

func gray(c color.Color) uint8 { return color.GrayModel.Convert(c).(color.Gray).Y }

func rgb(c color.Color) (uint8, uint8, uint8) {
	r, g, b, _ := c.RGBA()
	return uint8(r >> 8), uint8(g >> 8), uint8(b >> 8)
}

func TestALargePhotoshopPictureIsDrawnAtTheAskedWidth(t *testing.T) {
	s := newService(t)
	p := writeFile(t, filepath.Join(t.TempDir(), "panorama.psb"), psdFile(2, 3000, 1000, [3]byte{0xff, 0, 0}, true))
	data, _, err := s.Page(context.Background(), p, 1, 600)
	if err != nil {
		t.Fatal(err)
	}
	if b := decoded(t, data).Bounds(); b.Dx() != 600 || b.Dy() != 200 {
		t.Errorf("picture is %v, want 600x200", b)
	}
}

func TestAFileWithoutAnyPictureHasNoPage(t *testing.T) {
	s := withoutGhostscript(newService(t))
	p := writeFile(t, filepath.Join(t.TempDir(), "leer.eps"), []byte(plainEPS))
	if _, _, err := s.Page(context.Background(), p, 1, 600); !errors.Is(err, ErrNoPage) {
		t.Fatalf("got %v, want ErrNoPage", err)
	}
}

func TestAPictureHasOnlyOnePage(t *testing.T) {
	s := withoutGhostscript(newService(t))
	p := writeFile(t, filepath.Join(t.TempDir(), "skizze.eps"), []byte(epsiPreview()))
	if _, _, err := s.Page(context.Background(), p, 2, 600); !errors.Is(err, ErrNoPage) {
		t.Fatalf("got %v, want ErrNoPage", err)
	}
}

func TestTheSystemsPictureIsTheLastResort(t *testing.T) {
	s := withoutGhostscript(newService(t))
	var asked []string
	s.system = func(_ context.Context, real string, px int) ([]byte, error) {
		asked = append(asked, fmt.Sprintf("%s@%d", filepath.Base(real), px))
		if filepath.Ext(real) == ".vsd" {
			return nil, errors.New("no handler")
		}
		return pngOf(t, redPicture(8, 8)), nil
	}
	dir := t.TempDir()
	doc := writeFile(t, filepath.Join(dir, "brief.doc"), append(append([]byte{}, oleMagic...), make([]byte, 504)...))
	data, pages, err := s.Page(context.Background(), doc, 1, 900)
	if err != nil || pages != 1 {
		t.Fatalf("%d pages, %v", pages, err)
	}
	decoded(t, data)
	eps := writeFile(t, filepath.Join(dir, "skizze.eps"), []byte(epsiPreview()))
	if _, _, err := s.Page(context.Background(), eps, 1, 900); err != nil {
		t.Fatal(err)
	}
	vsd := writeFile(t, filepath.Join(dir, "plan.vsd"), oleMagic)
	if _, _, err := s.Page(context.Background(), vsd, 1, 900); !errors.Is(err, ErrNoPage) {
		t.Errorf("a file the system cannot draw either: %v", err)
	}
	if got := strings.Join(asked, " "); got != "brief.doc@900 plan.vsd@900" {
		t.Errorf("asked the system for %s", got)
	}
}

func TestThePageRouteAnswersWithThePicturesOwnType(t *testing.T) {
	h, share := router(t)
	thumb := jpegOf(t, redPicture(40, 20))
	writeFile(t, filepath.Join(share, "docs", "broschuere.indd"), []byte(xmpWithThumbnail(thumb)))
	rec := call(t, h, "jdp", http.MethodGet, "/fs/page?path=/mnt/user/docs/broschuere.indd&page=1", nil)
	if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "image/jpeg" || rec.Header().Get("X-Page-Count") != "1" {
		t.Fatalf("status %d %s %s: %s", rec.Code, rec.Header().Get("Content-Type"), rec.Header().Get("X-Page-Count"), rec.Body)
	}
}

func TestThePageRouteTakesTheFormatsMuPDFOpens(t *testing.T) {
	haveTools(t, "mutool")
	h, share := router(t)
	writeFile(t, filepath.Join(share, "docs", "logo.ai"), twoPagePDF())
	writeFile(t, filepath.Join(share, "docs", "plakat.psd"), psdFile(1, 6, 4, [3]byte{0, 0, 0xff}, false))
	writeFile(t, filepath.Join(share, "docs", "vorlage.dotx"), wordWithText(t, "Hallo"))
	writeFile(t, filepath.Join(share, "docs", "plan.oxps"), []byte("kaputt"))
	for name, want := range map[string]int{"logo.ai": http.StatusOK, "plakat.psd": http.StatusOK, "vorlage.dotx": http.StatusOK, "plan.oxps": http.StatusNotFound} {
		if rec := call(t, h, "jdp", http.MethodGet, "/fs/page?path=/mnt/user/docs/"+name, nil); rec.Code != want {
			t.Errorf("%s: status %d, want %d: %s", name, rec.Code, want, rec.Body)
		}
	}
}
