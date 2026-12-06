package meta

import (
	"archive/zip"
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	"golang.org/x/image/tiff"
)

var errNoPicture = errors.New("the file carries no preview picture")

const (
	// maxScan bounds how far into a file a preview is looked for. InDesign
	// keeps its XMP far behind the start of a large document.
	maxScan = 512 << 20
	// maxPreview bounds one preview picture, packed or unpacked.
	maxPreview = 64 << 20
	// maxPreviewPixels bounds a preview drawn from raw samples.
	maxPreviewPixels = 64 << 20
)

// zipPreviews are the pictures packages keep of themselves, best first:
// Krita's full size picture and small preview, Adobe XD's preview, Sketch's,
// the thumbnail of OpenDocument and of Office Open XML.
var zipPreviews = []string{
	"mergedimage.png", "preview.png", "previews/preview.png", "Thumbnails/thumbnail.png",
	"docProps/thumbnail.jpeg", "docProps/thumbnail.jpg", "thumbnail.png",
}

// embeddedPicture returns the preview picture a file carries, as a PNG or a
// JPEG. A Photoshop file is drawn from its composite image at about width
// pixels.
func embeddedPicture(ctx context.Context, real string, width int) ([]byte, error) {
	switch extOf(filepath.Base(real)) {
	case "eps", "ps", "ai":
		return epsPicture(ctx, real)
	case "indd":
		return fileXMPThumbnail(ctx, real)
	case "psd", "psb":
		return photoshopPicture(real, width)
	}
	if startsWith(real, []byte("PK\x03\x04")) {
		return zipPicture(real)
	}
	return nil, errNoPicture
}

func zipPicture(real string) ([]byte, error) {
	zr, err := zip.OpenReader(real)
	if err != nil {
		return nil, err
	}
	defer zr.Close()
	entries := map[string]*zip.File{}
	for _, f := range zr.File {
		entries[f.Name] = f
	}
	for _, name := range zipPreviews {
		if f := entries[name]; f != nil {
			if data, err := readEntry(f); err == nil && isPicture(data) {
				return data, nil
			}
		}
	}
	// An IDML package keeps InDesign's thumbnail in its XMP.
	if f := entries["META-INF/metadata.xml"]; f != nil {
		if data, err := readEntry(f); err == nil {
			return xmpThumbnail(bytes.NewReader(data))
		}
	}
	return nil, errNoPicture
}

func readEntry(f *zip.File) ([]byte, error) {
	if f.UncompressedSize64 > maxPreview {
		return nil, errNoPicture
	}
	rc, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	return io.ReadAll(io.LimitReader(rc, maxPreview))
}

func isPicture(data []byte) bool {
	t := http.DetectContentType(data)
	return t == "image/png" || t == "image/jpeg"
}

// dosEPSMagic starts an EPS saved for Windows, whose header points at the
// PostScript and at a TIFF or WMF preview.
var dosEPSMagic = []byte{0xC5, 0xD0, 0xD3, 0xC6}

// epsPicture finds the preview of an EPS or a PostScript Illustrator file:
// the TIFF of an EPS saved for Windows, the XMP thumbnail Adobe's programs
// add, or the bitmap of EPSI.
func epsPicture(ctx context.Context, real string) ([]byte, error) {
	f, err := os.Open(real)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		return nil, err
	}
	ps := io.NewSectionReader(f, 0, info.Size())
	head := make([]byte, 30)
	if _, err := io.ReadFull(f, head); err == nil && bytes.Equal(head[:4], dosEPSMagic) {
		le := binary.LittleEndian
		psAt, psLen := int64(le.Uint32(head[4:])), int64(le.Uint32(head[8:]))
		tiffAt, tiffLen := int64(le.Uint32(head[20:])), int64(le.Uint32(head[24:]))
		if tiffLen > 0 && tiffLen <= maxPreview {
			if img, err := tiff.Decode(io.NewSectionReader(f, tiffAt, tiffLen)); err == nil {
				return encodePNG(img)
			}
		}
		ps = io.NewSectionReader(f, psAt, psLen)
	}
	if data, err := xmpThumbnail(ps); err == nil {
		return data, nil
	}
	if ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if _, err := ps.Seek(0, io.SeekStart); err != nil {
		return nil, err
	}
	return epsiPicture(ps)
}

func fileXMPThumbnail(ctx context.Context, real string) ([]byte, error) {
	f, err := os.Open(real)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	stop := context.AfterFunc(ctx, func() { f.Close() })
	defer stop()
	return xmpThumbnail(f)
}

// xmpThumbnail returns the JPEG of the first xmp:Thumbnails entry in r. Old
// files name the namespace xapGImg instead of xmpGImg.
func xmpThumbnail(r io.Reader) ([]byte, error) {
	rest, ok := seek(r, []byte("GImg:image"), maxScan)
	if !ok {
		return nil, errNoPicture
	}
	br := bufio.NewReader(io.LimitReader(rest, maxPreview))
	first, err := br.ReadByte()
	if err != nil {
		return nil, errNoPicture
	}
	end := byte('<')
	switch first {
	case '>':
	case '=':
		q, _ := br.ReadByte()
		if q != '"' && q != '\'' {
			return nil, errNoPicture
		}
		end = q
	default:
		return nil, errNoPicture
	}
	raw, err := br.ReadBytes(end)
	if err != nil {
		return nil, errNoPicture
	}
	text := strings.NewReplacer("&#xA;", "", "&#xa;", "", "&#10;", "", "&#xD;", "", "&#13;", "").Replace(string(raw[:len(raw)-1]))
	text = strings.Join(strings.Fields(text), "")
	data, err := base64.StdEncoding.DecodeString(text)
	if err != nil || http.DetectContentType(data) != "image/jpeg" {
		return nil, errNoPicture
	}
	return data, nil
}

// seek reads r until marker and returns a reader of what follows it. It
// gives up after limit bytes.
func seek(r io.Reader, marker []byte, limit int64) (io.Reader, bool) {
	const chunk = 1 << 20
	buf := make([]byte, 0, chunk+len(marker))
	var read int64
	for read < limit {
		n, err := io.ReadFull(r, buf[len(buf):cap(buf)])
		buf = buf[:len(buf)+n]
		read += int64(n)
		if i := bytes.Index(buf, marker); i >= 0 {
			return io.MultiReader(bytes.NewReader(buf[i+len(marker):]), r), true
		}
		if err != nil {
			return nil, false
		}
		keep := len(marker) - 1
		copy(buf, buf[len(buf)-keep:])
		buf = buf[:keep]
	}
	return nil, false
}

// epsiPicture draws the preview of EPSI: rows of hex digits in comments
// between %%BeginPreview and %%EndPreview, with bits set where it is dark.
func epsiPicture(r io.Reader) ([]byte, error) {
	rest, ok := seek(r, []byte("%%BeginPreview:"), 4<<20)
	if !ok {
		return nil, errNoPicture
	}
	br := bufio.NewReader(io.LimitReader(rest, maxScan))
	line, err := br.ReadString('\n')
	if err != nil {
		return nil, errNoPicture
	}
	var w, h, depth int
	if n, _ := fmt.Sscan(line, &w, &h, &depth); n != 3 || w <= 0 || h <= 0 || w*h > maxPreviewPixels {
		return nil, errNoPicture
	}
	if depth != 1 && depth != 2 && depth != 4 && depth != 8 {
		return nil, errNoPicture
	}
	stride := (w*depth + 7) / 8
	want := stride * h
	data := make([]byte, 0, want)
	for len(data) < want {
		line, err := br.ReadString('\n')
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "%%EndPreview") || (err != nil && line == "") {
			break
		}
		for _, field := range strings.Fields(strings.TrimPrefix(line, "%")) {
			for i := 0; i+1 < len(field) && len(data) < want; i += 2 {
				b, perr := strconv.ParseUint(field[i:i+2], 16, 8)
				if perr != nil {
					return nil, errNoPicture
				}
				data = append(data, byte(b))
			}
		}
	}
	if len(data) < want {
		return nil, errNoPicture
	}
	img := image.NewGray(image.Rect(0, 0, w, h))
	top := 1<<depth - 1
	for y := 0; y < h; y++ {
		row := data[y*stride:]
		for x := 0; x < w; x++ {
			bit := x * depth
			v := int(row[bit/8]>>(8-depth-bit%8)) & top
			img.SetGray(x, y, color.Gray{Y: uint8(255 - v*255/top)})
		}
	}
	return encodePNG(img)
}

func encodePNG(img image.Image) ([]byte, error) {
	var b bytes.Buffer
	enc := png.Encoder{CompressionLevel: png.BestSpeed}
	if err := enc.Encode(&b, img); err != nil {
		return nil, err
	}
	return b.Bytes(), nil
}
