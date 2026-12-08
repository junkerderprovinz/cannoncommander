package meta

import (
	"bufio"
	"bytes"
	"encoding/binary"
	"io"
)

// explorerEmail is the address Windows writes into its POPM frame. Other
// players keep frames of their own beside it.
const explorerEmail = "Windows Media Player 9 Series"

// popmBytes are the values Explorer writes for one to five stars.
var popmBytes = [6]byte{0, 1, 64, 128, 196, 255}

// popmHead puts Explorer's POPM frame into the ID3v2 tag at the start of an
// MP3, or takes it out for 0 stars. The other frames stay byte for byte, and
// a file without a tag gets one of version 2.3, as Windows writes.
func popmHead(r *bufio.Reader, stars int) (old, head []byte, err error) {
	hdr, _ := r.Peek(10)
	if !bytes.HasPrefix(hdr, []byte("ID3")) || len(hdr) < 10 {
		if stars == 0 {
			return nil, nil, nil
		}
		return nil, id3Tag(3, 0, popmFrame(3, false, stars, nil), 0), nil
	}
	t, err := readID3(r)
	if err != nil {
		return nil, nil, err
	}
	frames := make([][]byte, 0, len(t.frames)+1)
	at, counter := -1, []byte(nil)
	for _, f := range t.frames {
		if string(f[:t.idLen()]) == t.popmID() && bytes.HasPrefix(f[t.headerLen():], []byte(explorerEmail+"\x00")) {
			if at < 0 {
				at = len(frames)
				if rest := f[t.headerLen()+len(explorerEmail)+1:]; len(rest) > 1 {
					counter = rest[1:]
				}
			}
			continue
		}
		frames = append(frames, f)
	}
	if stars > 0 {
		if at < 0 {
			at = len(frames)
		}
		frames = append(frames[:at], append([][]byte{popmFrame(t.version, t.unsynced(), stars, counter)}, frames[at:]...)...)
	}
	return t.raw, id3Tag(t.version, t.flags, bytes.Join(frames, nil), t.size), nil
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
	t.raw = make([]byte, total)
	copy(t.raw, hdr)
	if _, err := io.ReadFull(r, t.raw[10:]); err != nil {
		return id3v2{}, errDamaged
	}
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

// popmFrame is Explorer's POPM frame with the play counter a player kept in
// it before.
func popmFrame(version byte, unsynced bool, stars int, counter []byte) []byte {
	body := append([]byte(explorerEmail+"\x00"), popmBytes[stars])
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
