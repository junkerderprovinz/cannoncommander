package meta

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"image"
	"image/color"
	"io"
	"os"
)

// Photoshop colour modes the composite is drawn for.
const (
	psdGray    = 1
	psdIndexed = 2
	psdRGB     = 3
	psdCMYK    = 4
)

type psdHeader struct {
	Signature [4]byte
	Version   uint16
	_         [6]byte
	Channels  uint16
	Height    uint32
	Width     uint32
	Depth     uint16
	Mode      uint16
}

// photoshopPicture draws the composite image a PSD or PSB keeps behind its
// layers, at about width pixels. Where the composite is in a form it does
// not read, the thumbnail among the image resources stands in.
func photoshopPicture(real string, width int) ([]byte, error) {
	f, err := os.Open(real)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	r := bufio.NewReaderSize(f, 1<<20)
	var h psdHeader
	if err := binary.Read(r, binary.BigEndian, &h); err != nil || string(h.Signature[:]) != "8BPS" || (h.Version != 1 && h.Version != 2) {
		return nil, errNoPicture
	}
	palette, err := psdSection(r, 4, maxPreview)
	if err != nil {
		return nil, errNoPicture
	}
	resources, err := psdSection(r, 4, maxPreview)
	if err != nil {
		return nil, errNoPicture
	}
	thumb := psdThumbnail(resources)
	if img, err := psdComposite(r, h, palette, width); err == nil {
		return encodePNG(img)
	}
	if thumb != nil {
		return thumb, nil
	}
	return nil, errNoPicture
}

// psdSection reads a section that starts with its length in size bytes.
// One longer than keep is skipped and comes back empty.
func psdSection(r *bufio.Reader, size int, keep int64) ([]byte, error) {
	var n int64
	if size == 8 {
		var v uint64
		if err := binary.Read(r, binary.BigEndian, &v); err != nil {
			return nil, err
		}
		n = int64(v)
	} else {
		var v uint32
		if err := binary.Read(r, binary.BigEndian, &v); err != nil {
			return nil, err
		}
		n = int64(v)
	}
	if n > keep {
		_, err := io.CopyN(io.Discard, r, n)
		return nil, err
	}
	b := make([]byte, n)
	_, err := io.ReadFull(r, b)
	return b, err
}

// psdThumbnail returns the JPEG of resource 1036, or of 1033 in files
// from Photoshop 4. Each block is 8BIM, an id, a padded Pascal name and the
// padded data with its length.
func psdThumbnail(res []byte) []byte {
	for len(res) >= 12 && string(res[:4]) == "8BIM" {
		id := binary.BigEndian.Uint16(res[4:])
		name := int(res[6]) + 1
		name += name % 2
		at := 6 + name
		if at+4 > len(res) {
			return nil
		}
		n := int(binary.BigEndian.Uint32(res[at:]))
		data := res[at+4:]
		if n > len(data) {
			return nil
		}
		// The thumbnail data opens with 28 bytes about its format.
		if (id == 1036 || id == 1033) && n > 28 && bytes.HasPrefix(data[28:], []byte{0xFF, 0xD8}) {
			return data[28:n]
		}
		res = data[n+n%2:]
	}
	return nil
}

func psdComposite(r *bufio.Reader, h psdHeader, palette []byte, width int) (image.Image, error) {
	planes := map[uint16]int{psdGray: 1, psdIndexed: 1, psdRGB: 3, psdCMYK: 4}[h.Mode]
	w, ht := int(h.Width), int(h.Height)
	if planes == 0 || int(h.Channels) < planes || (h.Depth != 8 && h.Depth != 16) || w <= 0 || ht <= 0 {
		return nil, errNoPicture
	}
	if h.Mode == psdIndexed && len(palette) < 768 {
		return nil, errNoPicture
	}
	lenSize := 4
	if h.Version == 2 {
		lenSize = 8
	}
	if _, err := psdSection(r, lenSize, 0); err != nil {
		return nil, err
	}
	var compression uint16
	if err := binary.Read(r, binary.BigEndian, &compression); err != nil {
		return nil, err
	}
	if compression > 1 {
		return nil, errNoPicture
	}
	tw := min(w, max(width, 1))
	th := max(1, ht*tw/w)
	if tw*th > maxPreviewPixels {
		return nil, errNoPicture
	}
	sample := int(h.Depth / 8)
	var counts []int
	if compression == 1 {
		counts = make([]int, int(h.Channels)*ht)
		for i := range counts {
			if h.Version == 2 {
				var v uint32
				if err := binary.Read(r, binary.BigEndian, &v); err != nil {
					return nil, err
				}
				counts[i] = int(v)
			} else {
				var v uint16
				if err := binary.Read(r, binary.BigEndian, &v); err != nil {
					return nil, err
				}
				counts[i] = int(v)
			}
		}
	}
	out := make([][]byte, planes)
	row := make([]byte, w*sample)
	var packed []byte
	for c := 0; c < planes; c++ {
		out[c] = make([]byte, tw*th)
		ty := 0
		for y := 0; y < ht; y++ {
			if compression == 1 {
				n := counts[c*ht+y]
				if cap(packed) < n {
					packed = make([]byte, n)
				}
				packed = packed[:n]
				if _, err := io.ReadFull(r, packed); err != nil {
					return nil, err
				}
				if !unpackBits(packed, row) {
					return nil, errNoPicture
				}
			} else if _, err := io.ReadFull(r, row); err != nil {
				return nil, err
			}
			// The rows and columns kept are those nearest to the smaller
			// picture's own.
			for ty < th && ty*ht/th == y {
				for tx := 0; tx < tw; tx++ {
					out[c][ty*tw+tx] = row[(tx*w/tw)*sample]
				}
				ty++
			}
		}
	}
	rect := image.Rect(0, 0, tw, th)
	switch h.Mode {
	case psdGray:
		return &image.Gray{Pix: out[0], Stride: tw, Rect: rect}, nil
	case psdIndexed:
		pal := make(color.Palette, 256)
		for i := range pal {
			pal[i] = color.RGBA{palette[i], palette[256+i], palette[512+i], 0xff}
		}
		return &image.Paletted{Pix: out[0], Stride: tw, Rect: rect, Palette: pal}, nil
	}
	img := image.NewRGBA(rect)
	for i := 0; i < tw*th; i++ {
		px := img.Pix[i*4 : i*4+4]
		if h.Mode == psdRGB {
			px[0], px[1], px[2] = out[0][i], out[1][i], out[2][i]
		} else {
			// Photoshop keeps CMYK inverted, 255 meaning no ink.
			k := uint16(out[3][i])
			px[0], px[1], px[2] = uint8(uint16(out[0][i])*k/255), uint8(uint16(out[1][i])*k/255), uint8(uint16(out[2][i])*k/255)
		}
		px[3] = 0xff
	}
	return img, nil
}

// unpackBits expands PackBits into out and says whether it filled it.
func unpackBits(in, out []byte) bool {
	o := 0
	for i := 0; i < len(in) && o < len(out); {
		n := int(int8(in[i]))
		i++
		switch {
		case n >= 0:
			if i+n+1 > len(in) || o+n+1 > len(out) {
				return false
			}
			o += copy(out[o:], in[i:i+n+1])
			i += n + 1
		case n != -128:
			if i >= len(in) || o+1-n > len(out) {
				return false
			}
			for k := 0; k < 1-n; k++ {
				out[o+k] = in[i]
			}
			o += 1 - n
			i++
		}
	}
	return o == len(out)
}
