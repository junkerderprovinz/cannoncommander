package meta

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"fmt"
	"io"
	"math"
	"os"
	"regexp"
	"strconv"
)

const xmpID = "http://ns.adobe.com/xap/1.0/\x00"

var (
	xmpNS   = regexp.MustCompile(`xmlns:([\w.-]+)\s*=\s*["']http://ns\.adobe\.com/xap/1\.0/["']`)
	photoNS = regexp.MustCompile(`xmlns:([\w.-]+)\s*=\s*["']http://ns\.microsoft\.com/photo/1\.0/?["']`)
	rdfNS   = regexp.MustCompile(`xmlns:([\w.-]+)\s*=\s*["']http://www\.w3\.org/1999/02/22-rdf-syntax-ns#["']`)
)

// percentStars are the values Windows writes into MicrosoftPhoto:Rating,
// which it reads before xmp:Rating.
var percentStars = [6]int{0, 1, 25, 50, 75, 99}

// xmpHead writes the stars into the XMP packet of a JPEG as xmp:Rating, and
// into MicrosoftPhoto:Rating where Windows left one. A photo without XMP gets
// a packet of its own behind the EXIF block. EXIF and the other segments
// stay byte for byte: an XMP rating, 0 included, outweighs the EXIF one for
// Windows as for the reader here.
func xmpHead(r *bufio.Reader, stars int) (old, head []byte, err error) {
	segs, err := jpegSegments(r)
	if err != nil {
		return nil, nil, err
	}
	old = append([]byte{0xFF, 0xD8}, bytes.Join(segs, nil)...)
	at := -1
	var packet []byte
	for i, s := range segs {
		if p, ok := xmpPacket(s); ok {
			at, packet = i, p
			break
		}
	}
	if at < 0 {
		if stars == 0 && exifStars(segs) == 0 {
			return old, old, nil
		}
		at = 0
		for at < len(segs) && (segs[at][1] == 0xE0 || segs[at][1] == 0xE1) {
			at++
		}
		segs = append(segs[:at], append([][]byte{nil}, segs[at:]...)...)
		packet = fmt.Appendf(nil, `<?xpacket begin="%s" id="W5M0MpCehiHzreSzNTczkc9d"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:Rating="%d"/></rdf:RDF></x:xmpmeta><?xpacket end="w"?>`, "\xef\xbb\xbf", stars)
	} else if packet, err = setXMPRating(packet, stars); err != nil {
		return nil, nil, err
	}
	n := 2 + len(xmpID) + len(packet)
	if n > 0xFFFF {
		return nil, nil, errDamaged
	}
	seg := append([]byte{0xFF, 0xE1, byte(n >> 8), byte(n)}, xmpID...)
	segs[at] = append(seg, packet...)
	return old, append([]byte{0xFF, 0xD8}, bytes.Join(segs, nil)...), nil
}

// jpegSegments reads the segments of a JPEG between its start and the scan
// of the picture, each with its marker.
func jpegSegments(r *bufio.Reader) ([][]byte, error) {
	soi := make([]byte, 2)
	if _, err := io.ReadFull(r, soi); err != nil || soi[0] != 0xFF || soi[1] != 0xD8 {
		return nil, errDamaged
	}
	var segs [][]byte
	for {
		m, err := r.Peek(4)
		if err != nil || m[0] != 0xFF {
			return nil, errDamaged
		}
		if m[1] == 0xDA {
			return segs, nil
		}
		n := 2
		if m[1] != 0x01 && (m[1] < 0xD0 || m[1] > 0xD7) {
			n += int(binary.BigEndian.Uint16(m[2:]))
		}
		s := make([]byte, n)
		if _, err := io.ReadFull(r, s); err != nil {
			return nil, errDamaged
		}
		segs = append(segs, s)
	}
}

func xmpPacket(seg []byte) ([]byte, bool) {
	if len(seg) < 4 || seg[1] != 0xE1 || !bytes.HasPrefix(seg[4:], []byte(xmpID)) {
		return nil, false
	}
	return seg[4+len(xmpID):], true
}

func setXMPRating(packet []byte, stars int) ([]byte, error) {
	packet, found := setProperty(packet, xmpNS, strconv.Itoa(stars))
	packet, _ = setProperty(packet, photoNS, strconv.Itoa(percentStars[stars]))
	if found {
		return packet, nil
	}
	m := rdfNS.FindSubmatch(packet)
	if m == nil {
		return nil, errDamaged
	}
	rdf := string(m[1])
	end := bytes.LastIndex(packet, []byte("</"+rdf+":RDF>"))
	if end < 0 {
		return nil, errDamaged
	}
	desc := fmt.Sprintf(`<%s:Description %s:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:Rating="%d"/>`, rdf, rdf, stars)
	return append(append(append([]byte{}, packet[:end]...), desc...), packet[end:]...), nil
}

// properties finds Rating, as element or attribute, under every prefix the
// packet binds to the namespace ns.
func properties(packet []byte, ns *regexp.Regexp) []*regexp.Regexp {
	var out []*regexp.Regexp
	seen := map[string]bool{}
	for _, m := range ns.FindAllSubmatch(packet, -1) {
		p := regexp.QuoteMeta(string(m[1]))
		if seen[p] {
			continue
		}
		seen[p] = true
		out = append(out,
			regexp.MustCompile(`(<`+p+`:Rating\s*>)([^<]*)(</`+p+`:Rating\s*>)`),
			regexp.MustCompile(`(\s`+p+`:Rating\s*=\s*)("[^"]*"|'[^']*')()`))
	}
	return out
}

func setProperty(packet []byte, ns *regexp.Regexp, value string) ([]byte, bool) {
	found := false
	for _, re := range properties(packet, ns) {
		packet = re.ReplaceAllFunc(packet, func(m []byte) []byte {
			found = true
			sub := re.FindSubmatch(m)
			out := bytes.Clone(sub[1])
			if out[len(out)-1] != '>' {
				return append(out, `"`+value+`"`...)
			}
			return append(append(out, value...), sub[3]...)
		})
	}
	return packet, found
}

// xmpStars reads xmp:Rating, where -1 rejects a photo and 0 leaves it
// unrated. ok tells whether the packet has one at all.
func xmpStars(packet []byte) (stars int, ok bool) {
	for _, re := range properties(packet, xmpNS) {
		if m := re.FindSubmatch(packet); m != nil {
			v := string(bytes.Trim(m[2], "\"' \t\r\n"))
			f, err := strconv.ParseFloat(v, 64)
			if err != nil {
				continue
			}
			return clampStars(math.Round(f)), true
		}
	}
	return 0, false
}

func exifStars(segs [][]byte) int {
	for _, s := range segs {
		if len(s) > 10 && s[1] == 0xE1 && bytes.HasPrefix(s[4:], []byte("Exif\x00\x00")) {
			stars, _ := tiffStars(bytes.NewReader(s[10:]))
			return stars
		}
	}
	return 0
}

// tiffStars reads the rating from the first IFD of a TIFF block: the XMP
// packet Adobe keeps in tag 700, else the Rating tag of Windows.
func tiffStars(r io.ReaderAt) (stars int, ok bool) {
	hdr := make([]byte, 8)
	if _, err := r.ReadAt(hdr, 0); err != nil {
		return 0, false
	}
	var order binary.ByteOrder
	switch string(hdr[:2]) {
	case "II":
		order = binary.LittleEndian
	case "MM":
		order = binary.BigEndian
	default:
		return 0, false
	}
	at := int64(order.Uint32(hdr[4:]))
	count := make([]byte, 2)
	if _, err := r.ReadAt(count, at); err != nil {
		return 0, false
	}
	entries := make([]byte, 12*int(order.Uint16(count)))
	if _, err := r.ReadAt(entries, at+2); err != nil {
		return 0, false
	}
	exif, found := 0, false
	for e := entries; len(e) >= 12; e = e[12:] {
		switch order.Uint16(e) {
		case 0x02BC:
			n := order.Uint32(e[4:])
			if n > 1<<20 {
				continue
			}
			packet := e[8:12:12]
			if n > 4 {
				packet = make([]byte, n)
				if _, err := r.ReadAt(packet, int64(order.Uint32(e[8:]))); err != nil {
					continue
				}
			}
			if s, ok := xmpStars(packet); ok {
				return s, true
			}
		case 0x4746:
			if order.Uint16(e[2:]) == 3 {
				exif, found = clampStars(float64(order.Uint16(e[8:]))), true
			}
		}
	}
	return exif, found
}

// photoRating reads the stars of a JPEG or a TIFF based picture. XMP comes
// before EXIF, as in Windows.
func photoRating(f *os.File, ext string) int {
	if _, err := f.Seek(0, io.SeekStart); err != nil {
		return 0
	}
	if ext != "jpg" && ext != "jpeg" {
		stars, _ := tiffStars(f)
		return stars
	}
	segs, err := jpegSegments(bufio.NewReader(f))
	if err != nil {
		return 0
	}
	for _, s := range segs {
		if p, ok := xmpPacket(s); ok {
			if stars, ok := xmpStars(p); ok {
				return stars
			}
		}
	}
	return exifStars(segs)
}
