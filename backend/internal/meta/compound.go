package meta

import (
	"bytes"
	"encoding/binary"
	"errors"
	"io"
	"unicode/utf16"
)

// compound reads the streams of an OLE compound file, the container
// Outlook saves its messages in: a little file system of sectors chained
// through a FAT, with the small streams packed into a mini stream of their
// own.
type compound struct {
	r       io.ReaderAt
	sector  int64
	fat     []uint32
	miniFat []uint32
	mini    []byte
	cutoff  uint64
	entries []compoundEntry
}

type compoundEntry struct {
	name               string
	kind               byte
	left, right, child uint32
	start              uint32
	size               uint64
}

const (
	endOfChain = 0xFFFFFFFE
	noEntry    = 0xFFFFFFFF
	entryRoot  = 5
)

var errCompound = errors.New("broken compound file")

func openCompound(r io.ReaderAt, size int64) (*compound, error) {
	head := make([]byte, 512)
	if _, err := r.ReadAt(head, 0); err != nil {
		return nil, err
	}
	if !bytes.Equal(head[:8], oleMagic) {
		return nil, errCompound
	}
	le := binary.LittleEndian
	shift := le.Uint16(head[0x1E:])
	if shift != 9 && shift != 12 {
		return nil, errCompound
	}
	c := &compound{r: r, sector: 1 << shift, cutoff: uint64(le.Uint32(head[0x38:]))}
	// A file cannot hold more sectors than its size allows, which bounds
	// every table read below.
	limit := int(size/c.sector) + 1

	var fatSectors []uint32
	for i := range min(int(le.Uint32(head[0x2C:])), 109) {
		fatSectors = append(fatSectors, le.Uint32(head[0x4C+4*i:]))
	}
	next := le.Uint32(head[0x44:])
	for n := le.Uint32(head[0x48:]); n > 0 && next < endOfChain && len(fatSectors) < limit; n-- {
		b, err := c.sectorAt(next)
		if err != nil {
			return nil, err
		}
		per := len(b)/4 - 1
		for i := range per {
			fatSectors = append(fatSectors, le.Uint32(b[4*i:]))
		}
		next = le.Uint32(b[4*per:])
	}
	for _, s := range fatSectors {
		if s >= endOfChain {
			continue
		}
		b, err := c.sectorAt(s)
		if err != nil {
			return nil, err
		}
		c.fat = append(c.fat, words(b)...)
	}

	dir, err := c.chain(le.Uint32(head[0x30:]), 0)
	if err != nil {
		return nil, err
	}
	for at := 0; at+128 <= len(dir); at += 128 {
		e := dir[at : at+128]
		n := min(int(le.Uint16(e[0x40:])), 64)
		units := make([]uint16, 0, n/2)
		for i := 0; i+1 < n; i += 2 {
			if u := le.Uint16(e[i:]); u != 0 {
				units = append(units, u)
			}
		}
		size := le.Uint64(e[0x78:])
		if c.sector == 512 {
			size &= 0xFFFFFFFF
		}
		c.entries = append(c.entries, compoundEntry{
			name: string(utf16.Decode(units)), kind: e[0x42],
			left: le.Uint32(e[0x44:]), right: le.Uint32(e[0x48:]), child: le.Uint32(e[0x4C:]),
			start: le.Uint32(e[0x74:]), size: size,
		})
	}
	if len(c.entries) == 0 || c.entries[0].kind != entryRoot {
		return nil, errCompound
	}
	if c.miniFat, err = c.table(le.Uint32(head[0x3C:])); err != nil {
		return nil, err
	}
	root := c.entries[0]
	if c.mini, err = c.chain(root.start, root.size); err != nil {
		return nil, err
	}
	return c, nil
}

func words(b []byte) []uint32 {
	out := make([]uint32, len(b)/4)
	for i := range out {
		out[i] = binary.LittleEndian.Uint32(b[4*i:])
	}
	return out
}

func (c *compound) table(start uint32) ([]uint32, error) {
	if start >= endOfChain {
		return nil, nil
	}
	b, err := c.chain(start, 0)
	return words(b), err
}

func (c *compound) sectorAt(n uint32) ([]byte, error) {
	b := make([]byte, c.sector)
	if _, err := c.r.ReadAt(b, (int64(n)+1)*c.sector); err != nil && !errors.Is(err, io.EOF) {
		return nil, err
	}
	return b, nil
}

// chain reads the sectors from start on as the FAT links them, cut to size
// when it is not 0.
func (c *compound) chain(start uint32, size uint64) ([]byte, error) {
	var out []byte
	for s, steps := start, 0; s < endOfChain; s, steps = c.fat[s], steps+1 {
		if int(s) >= len(c.fat) || steps > len(c.fat) {
			return nil, errCompound
		}
		b, err := c.sectorAt(s)
		if err != nil {
			return nil, err
		}
		out = append(out, b...)
		if size > 0 && uint64(len(out)) >= size {
			return out[:size], nil
		}
	}
	if size > uint64(len(out)) {
		return nil, errCompound
	}
	return out, nil
}

func (c *compound) read(i int) ([]byte, error) {
	e := c.entries[i]
	if e.size >= c.cutoff {
		return c.chain(e.start, e.size)
	}
	var out []byte
	for s, steps := e.start, 0; s < endOfChain && uint64(len(out)) < e.size; steps++ {
		at := int(s) * 64
		if int(s) >= len(c.miniFat) || at+64 > len(c.mini) || steps > len(c.miniFat) {
			return nil, errCompound
		}
		out = append(out, c.mini[at:at+64]...)
		s = c.miniFat[s]
	}
	if uint64(len(out)) < e.size {
		return nil, errCompound
	}
	return out[:e.size], nil
}

// children returns the entries of storage i by name. A storage keeps them
// as a tree of siblings below its child.
func (c *compound) children(i int) map[string]int {
	out := map[string]int{}
	seen := map[uint32]bool{}
	stack := []uint32{c.entries[i].child}
	for len(stack) > 0 {
		n := stack[len(stack)-1]
		stack = stack[:len(stack)-1]
		if n == noEntry || int(n) >= len(c.entries) || seen[n] {
			continue
		}
		seen[n] = true
		e := c.entries[n]
		out[e.name] = int(n)
		stack = append(stack, e.left, e.right)
	}
	return out
}
