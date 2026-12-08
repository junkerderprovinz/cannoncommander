package meta

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"io"
	"strings"
)

const flacComment = 4

// flacHead writes the stars into the Vorbis comment block of a FLAC file and
// gives the file such a block where it has none. The other blocks, the
// picture among them, stay byte for byte. An ID3 tag in front gets the stars
// as well, or loses its ratings for 0, since the players read that before the
// comments.
func flacHead(r *bufio.Reader, stars float64) (old, head []byte, err error) {
	var lead, front []byte
	if hdr, _ := r.Peek(10); bytes.HasPrefix(hdr, []byte("ID3")) && len(hdr) == 10 {
		t, err := readID3(r)
		if err != nil {
			return nil, nil, err
		}
		lead = t.raw
		if stars > 0 {
			front = t.rated(stars)
		} else {
			front = t.unrated()
		}
	}
	magic := make([]byte, 4)
	if _, err := io.ReadFull(r, magic); err != nil || string(magic) != "fLaC" {
		return nil, nil, errDamaged
	}
	old = append(append(lead, magic...), readFLACBlocks(r)...)
	blocks, err := flacBlocks(old[len(lead)+4:])
	if err != nil {
		return nil, nil, err
	}
	at := -1
	for i, b := range blocks {
		if b[0]&0x7f == flacComment {
			at = i
			break
		}
	}
	if at < 0 {
		if stars == 0 {
			return old, append(append([]byte{}, front...), old[len(lead):]...), nil
		}
		blocks = append(blocks[:1], append([][]byte{{flacComment, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}}, blocks[1:]...)...)
		at = 1
	}
	vc, err := withRating(blocks[at][4:], stars)
	if err != nil {
		return nil, nil, err
	}
	n := len(vc)
	if n >= 1<<24 {
		return nil, nil, errDamaged
	}
	blocks[at] = append([]byte{flacComment, byte(n >> 16), byte(n >> 8), byte(n)}, vc...)
	head = append(append([]byte{}, front...), magic...)
	for i, b := range blocks {
		b[0] &^= 0x80
		if i == len(blocks)-1 {
			b[0] |= 0x80
		}
		head = append(head, b...)
	}
	return old, head, nil
}

// readFLACBlocks reads the metadata blocks up to the one marked last, or as
// far as the file goes.
func readFLACBlocks(r io.Reader) []byte {
	var out []byte
	for {
		hdr := make([]byte, 4)
		if _, err := io.ReadFull(r, hdr); err != nil {
			return out
		}
		data := make([]byte, int(hdr[1])<<16|int(hdr[2])<<8|int(hdr[3]))
		n, _ := io.ReadFull(r, data)
		out = append(append(out, hdr...), data[:n]...)
		if hdr[0]&0x80 != 0 || n < len(data) {
			return out
		}
	}
}

func flacBlocks(b []byte) ([][]byte, error) {
	var out [][]byte
	for len(b) > 0 {
		if len(b) < 4 {
			return nil, errDamaged
		}
		n := 4 + (int(b[1])<<16 | int(b[2])<<8 | int(b[3]))
		if n > len(b) {
			return nil, errDamaged
		}
		out = append(out, bytes.Clone(b[:n]))
		b = b[n:]
	}
	if len(out) == 0 || out[0][0]&0x7f != 0 || out[len(out)-1][0]&0x80 == 0 {
		return nil, errDamaged
	}
	return out, nil
}

// withRating rewrites a Vorbis comment with RATING set to the stars, and
// FMPS_RATING too where the file has one, or both left out for 0 stars.
// Each takes the place its first copy held.
func withRating(vc []byte, stars float64) ([]byte, error) {
	vendor, comments, rest, err := splitComment(vc)
	if err != nil {
		return nil, err
	}
	var kept []string
	rating, fmps := false, false
	for _, c := range comments {
		key, _, _ := strings.Cut(c, "=")
		switch strings.ToUpper(key) {
		case "RATING":
			if !rating && stars > 0 {
				kept = append(kept, "RATING="+vorbisRating(stars))
			}
			rating = true
		case "FMPS_RATING":
			if !fmps && stars > 0 {
				kept = append(kept, "FMPS_RATING="+fmpsRating(stars))
			}
			fmps = true
		default:
			kept = append(kept, c)
		}
	}
	if !rating && stars > 0 {
		kept = append(kept, "RATING="+vorbisRating(stars))
	}
	out := binary.LittleEndian.AppendUint32(nil, uint32(len(vendor)))
	out = append(out, vendor...)
	out = binary.LittleEndian.AppendUint32(out, uint32(len(kept)))
	for _, c := range kept {
		out = binary.LittleEndian.AppendUint32(out, uint32(len(c)))
		out = append(out, c...)
	}
	return append(out, rest...), nil
}

func splitComment(vc []byte) (vendor []byte, comments []string, rest []byte, err error) {
	field := func() ([]byte, bool) {
		if len(vc) < 4 {
			return nil, false
		}
		n := int(binary.LittleEndian.Uint32(vc))
		if n > len(vc)-4 {
			return nil, false
		}
		f := vc[4 : 4+n]
		vc = vc[4+n:]
		return f, true
	}
	vendor, ok := field()
	if !ok || len(vc) < 4 {
		return nil, nil, nil, errDamaged
	}
	count := int(binary.LittleEndian.Uint32(vc))
	vc = vc[4:]
	for range count {
		c, ok := field()
		if !ok {
			return nil, nil, nil, errDamaged
		}
		comments = append(comments, string(c))
	}
	return vendor, comments, vc, nil
}
