package meta

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"io"
	"slices"
	"strings"
	"unicode/utf16"
)

// explorerEmail is the address Windows writes into its POPM frame. Other
// players keep frames of their own beside it.
const explorerEmail = "Windows Media Player 9 Series"

// popmBytes are the values for 0 to 5 stars in half steps: Explorer's for
// whole stars and MusicBee's for the halves, which Explorer has none of.
var popmBytes = [11]byte{0, 13, 1, 54, 64, 118, 128, 186, 196, 242, 255}

func popmByte(stars float64) byte { return popmBytes[int(stars*2)] }

// popmHead puts Explorer's POPM frame into the ID3v2 tag at the start of an
// MP3, or for 0 stars takes out every rating a player could read there. The
// other frames stay byte for byte, and a file without a tag gets one of
// version 2.3, as Windows writes.
func popmHead(r *bufio.Reader, stars float64) (old, head []byte, err error) {
	hdr, _ := r.Peek(10)
	if !bytes.HasPrefix(hdr, []byte("ID3")) || len(hdr) < 10 {
		if stars == 0 {
			return nil, nil, nil
		}
		return nil, id3Tag(3, 0, popmFrame(3, false, explorerEmail, popmByte(stars), nil), 0), nil
	}
	t, err := readID3(r)
	if err != nil {
		return nil, nil, err
	}
	if stars == 0 {
		return t.raw, t.unrated(), nil
	}
	return t.raw, t.rated(stars), nil
}

// rated is the tag with Explorer's POPM frame at the stars given, where an
// earlier one of its frames stood. The play count that frame kept stays.
func (t id3v2) rated(stars float64) []byte {
	frames := make([][]byte, 0, len(t.frames)+1)
	at, counter := -1, []byte(nil)
	for _, f := range t.frames {
		data, ok := t.data(f)
		if email, rest, _ := bytes.Cut(data, []byte{0}); ok && string(f[:t.idLen()]) == t.popmID() && string(email) == explorerEmail {
			if at < 0 {
				at = len(frames)
				if len(rest) > 1 {
					counter = rest[1:]
				}
			}
			continue
		}
		frames = append(frames, f)
	}
	if at < 0 {
		at = len(frames)
	}
	frames = slices.Insert(frames, at, popmFrame(t.version, t.unsynced(), explorerEmail, popmByte(stars), counter))
	return id3Tag(t.version, t.flags, bytes.Join(frames, nil), t.size)
}

// unrated is the tag without a rating any player could read from it.
// Explorer's POPM frame and the RATING and FMPS_RATING texts go, the other
// players' POPM frames keep their play counts at no stars. A tag without a
// rating comes back as it was.
func (t id3v2) unrated() []byte {
	frames := make([][]byte, 0, len(t.frames))
	changed := false
	for _, f := range t.frames {
		data, ok := t.data(f)
		switch string(f[:t.idLen()]) {
		case "POPM", "POP":
			email, rest, _ := bytes.Cut(data, []byte{0})
			switch {
			case ok && string(email) != explorerEmail && (len(rest) == 0 || rest[0] == 0):
			case ok && string(email) != explorerEmail:
				f = popmFrame(t.version, t.version == 4 && f[9]&0x02 != 0, string(email), 0, rest[1:])
				changed = true
			default:
				changed = true
				continue
			}
		case "TXXX", "TXX":
			if name := txxxName(data); ok && (strings.EqualFold(name, "RATING") || strings.EqualFold(name, "FMPS_RATING")) {
				changed = true
				continue
			}
		}
		frames = append(frames, f)
	}
	if !changed {
		return t.raw
	}
	return id3Tag(t.version, t.flags, bytes.Join(frames, nil), t.size)
}

// id3v2 is a tag taken apart into its frames, each with its header.
type id3v2 struct {
	version, flags byte
	// size is what the header says the tag holds behind it, padding and all.
	size   int
	frames [][]byte
	raw    []byte
}

func (t id3v2) idLen() int {
	if t.version == 2 {
		return 3
	}
	return 4
}

func (t id3v2) headerLen() int {
	if t.version == 2 {
		return 6
	}
	return 10
}

func (t id3v2) popmID() string {
	if t.version == 2 {
		return "POP"
	}
	return "POPM"
}

// data is what a frame holds, without what its flags put before it and
// without unsynchronisation. ok is false for a frame that is compressed or
// encrypted.
func (t id3v2) data(f []byte) (data []byte, ok bool) {
	data = f[t.headerLen():]
	if t.version == 2 {
		return data, true
	}
	flags, skip := f[9], 0
	if t.version == 3 {
		if flags&0xC0 != 0 {
			return nil, false
		}
		if flags&0x20 != 0 {
			skip = 1
		}
	} else {
		if flags&0x0C != 0 {
			return nil, false
		}
		if flags&0x40 != 0 {
			skip++
		}
		if flags&0x01 != 0 {
			skip += 4
		}
	}
	if skip > len(data) {
		return nil, false
	}
	data = data[skip:]
	if t.version == 4 && flags&0x02 != 0 {
		data = bytes.ReplaceAll(data, []byte{0xFF, 0}, []byte{0xFF})
	}
	return data, true
}

// txxxName is the description of a TXXX frame, which names the text it
// holds.
func txxxName(data []byte) string {
	if len(data) == 0 {
		return ""
	}
	enc, b := data[0], data[1:]
	if enc == 0 || enc == 3 {
		name, _, _ := bytes.Cut(b, []byte{0})
		return string(name)
	}
	big := enc == 2
	if len(b) >= 2 && (b[0] == 0xFE && b[1] == 0xFF || b[0] == 0xFF && b[1] == 0xFE) {
		big, b = b[0] == 0xFE, b[2:]
	}
	var units []uint16
	for ; len(b) >= 2; b = b[2:] {
		u := binary.LittleEndian.Uint16(b)
		if big {
			u = binary.BigEndian.Uint16(b)
		}
		if u == 0 {
			break
		}
		units = append(units, u)
	}
	return string(utf16.Decode(units))
}

// unsynced tells whether every frame of a version 2.4 tag is unsynchronised,
// which a new frame has to follow. Older tags are written without it.
func (t id3v2) unsynced() bool { return t.version == 4 && t.flags&0x80 != 0 }

func readID3(r io.Reader) (id3v2, error) {
	hdr := make([]byte, 10)
	if _, err := io.ReadFull(r, hdr); err != nil {
		return id3v2{}, err
	}
	t := id3v2{version: hdr[3], flags: hdr[5], size: synchsafe(hdr[6:10])}
	if t.version < 2 || t.version > 4 || t.version == 2 && t.flags&0x40 != 0 {
		return id3v2{}, ErrNotRateable
	}
	total := 10 + t.size
	if t.version == 4 && t.flags&0x10 != 0 {
		total += 10
	}
	// A damaged header can claim up to 256 MB, so the tag grows only as far
	// as the file goes.
	buf := bytes.NewBuffer(hdr)
	if _, err := buf.ReadFrom(io.LimitReader(r, int64(total-10))); err != nil || buf.Len() < total {
		return id3v2{}, errDamaged
	}
	t.raw = buf.Bytes()
	body := t.raw[10 : 10+t.size]
	if t.flags&0x80 != 0 && t.version < 4 {
		body = bytes.ReplaceAll(body, []byte{0xFF, 0}, []byte{0xFF})
	}
	if t.version > 2 && t.flags&0x40 != 0 {
		if len(body) < 4 {
			return id3v2{}, errDamaged
		}
		n := 4 + int(binary.BigEndian.Uint32(body))
		if t.version == 4 {
			n = synchsafe(body[:4])
		}
		if n > len(body) {
			return id3v2{}, errDamaged
		}
		body = body[n:]
	}
	for len(body) >= t.headerLen() && body[0] != 0 {
		n := t.headerLen() + frameSize(t.version, body[t.idLen():])
		if n > len(body) {
			return id3v2{}, errDamaged
		}
		t.frames = append(t.frames, body[:n])
		body = body[n:]
	}
	return t, nil
}

func synchsafe(b []byte) int {
	return int(b[0])<<21 | int(b[1])<<14 | int(b[2])<<7 | int(b[3])
}

func frameSize(version byte, b []byte) int {
	switch {
	case version == 2:
		return int(b[0])<<16 | int(b[1])<<8 | int(b[2])
	// Some writers put plain sizes into version 2.4 tags, which shows in a
	// byte above 127.
	case version == 4 && (b[0]|b[1]|b[2]|b[3])&0x80 == 0:
		return synchsafe(b)
	}
	return int(binary.BigEndian.Uint32(b))
}

func sizeBytes(version byte, n int) []byte {
	switch version {
	case 2:
		return []byte{byte(n >> 16), byte(n >> 8), byte(n)}
	case 4:
		return []byte{byte(n >> 21 & 0x7f), byte(n >> 14 & 0x7f), byte(n >> 7 & 0x7f), byte(n & 0x7f)}
	}
	return binary.BigEndian.AppendUint32(nil, uint32(n))
}

// popmFrame is a POPM frame of the player with this address, with the play
// counter it kept before.
func popmFrame(version byte, unsynced bool, email string, rating byte, counter []byte) []byte {
	body := append([]byte(email+"\x00"), rating)
	body = append(body, counter...)
	id := []byte("POPM")
	if version == 2 {
		id = []byte("POP")
	}
	var flags []byte
	switch {
	case unsynced:
		body = unsync(body)
		flags = []byte{0, 0x02}
	case version > 2:
		flags = []byte{0, 0}
	}
	out := append(id, sizeBytes(version, len(body))...)
	return append(append(out, flags...), body...)
}

// unsync breaks up every 0xFF that an old player would take for the start
// of an MPEG frame.
func unsync(b []byte) []byte {
	out := make([]byte, 0, len(b)+4)
	for i, c := range b {
		out = append(out, c)
		if c == 0xFF && (i+1 == len(b) || b[i+1] == 0 || b[i+1] >= 0xE0) {
			out = append(out, 0)
		}
	}
	return out
}

// id3Tag lays out a tag around its frames. It keeps at least the size the
// old tag had, so the audio does not move for a rating alone. An extended
// header and a footer are left out, and unsynchronisation stays only where
// the frames carry it themselves.
func id3Tag(version, flags byte, frames []byte, size int) []byte {
	flags &^= 0x40 | 0x10
	if version < 4 {
		flags &^= 0x80
	}
	size = max(size, len(frames))
	out := append([]byte{'I', 'D', '3', version, 0, flags}, sizeBytes(4, size)...)
	out = append(out, frames...)
	return append(out, make([]byte, size-len(frames))...)
}
