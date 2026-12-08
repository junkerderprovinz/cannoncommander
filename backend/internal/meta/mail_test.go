package meta

import (
	"bytes"
	"encoding/binary"
	"maps"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

var mailDetails = []string{"sender", "recipients", "cc", "subject", "sent", "received", "attachments", "importance"}

func TestSavedMailsTellWhatExplorerShowsOfThem(t *testing.T) {
	s := newService(t)
	eml := strings.ReplaceAll(`Received: from mx.example.org by mail.example.net; Tue, 3 Nov 2026 10:15:02 +0100
Received: from laptop by mx.example.org; Tue, 3 Nov 2026 10:15:00 +0100
From: =?UTF-8?Q?J=C3=BCrgen_M=C3=BCller?= <juergen@example.org>
To: Anna <anna@example.net>, ben@example.net
Cc: "Carla" <carla@example.net>, =?iso-8859-15?Q?D=F6rte?= <doerte@example.net>
Subject: =?UTF-8?B?UmVjaG51bmcgZsO8ciBPa3RvYmVy?=
Date: Tue, 3 Nov 2026 10:14:00 +0100
X-Priority: 1 (Highest)
MIME-Version: 1.0
Content-Type: multipart/mixed; boundary="b1"

--b1
Content-Type: text/plain; charset=utf-8

Hallo Anna
--b1
Content-Type: application/pdf; name="rechnung.pdf"
Content-Disposition: attachment; filename="rechnung.pdf"

JVBERi0=
--b1
Content-Type: image/png; name="logo.png"
Content-Disposition: inline; filename="logo.png"

iVBORw0=
--b1--
`, "\n", "\r\n")
	expect(t, valuesOf(t, s, writeFile(t, filepath.Join(t.TempDir(), "rechnung.eml"), []byte(eml)), mailDetails...), Values{
		"sender": "Jürgen Müller", "recipients": "Anna; ben@example.net", "cc": "Carla; Dörte", "subject": "Rechnung für Oktober",
		"sent":        time.Date(2026, 11, 3, 9, 14, 0, 0, time.UTC).UnixMilli(),
		"received":    time.Date(2026, 11, 3, 9, 15, 2, 0, time.UTC).UnixMilli(),
		"attachments": int64(1), "importance": "high",
	})
}

func TestOutlookMessagesTellWhatExplorerShowsOfThem(t *testing.T) {
	s := newService(t)
	sent := time.Date(2026, 11, 3, 9, 14, 0, 0, time.UTC)
	received := sent.Add(2 * time.Minute)
	// Enough fixed properties that their stream no longer fits the mini
	// stream, as in most real messages.
	props := make([]byte, 32)
	props = appendProp(props, 0x0039, 0x0040, filetime(sent))
	props = appendProp(props, 0x0E06, 0x0040, filetime(received))
	props = appendProp(props, 0x0017, 0x0003, 2)
	for id := uint16(0x6000); len(props) < 5000; id++ {
		props = appendProp(props, id, 0x0003, 7)
	}
	msg := compoundFile(t, map[string][]byte{
		"__substg1.0_0037001F":    utf16le("Angebot Dachboden"),
		"__substg1.0_0C1A001F":    utf16le("Jürgen Müller"),
		"__substg1.0_0E04001F":    utf16le("Anna; Ben"),
		"__substg1.0_0E03001F":    utf16le("Carla"),
		"__properties_version1.0": props,
	}, map[string]map[string][]byte{
		"__attach_version1.0_#00000000": {"__substg1.0_3707001F": utf16le("plan.pdf")},
		"__attach_version1.0_#00000001": {"__substg1.0_3707001F": utf16le("foto.jpg")},
		"__recip_version1.0_#00000000":  {"__substg1.0_3001001F": utf16le("Anna")},
	})
	expect(t, valuesOf(t, s, writeFile(t, filepath.Join(t.TempDir(), "angebot.msg"), msg), mailDetails...), Values{
		"sender": "Jürgen Müller", "recipients": "Anna; Ben", "cc": "Carla", "subject": "Angebot Dachboden",
		"sent": sent.UnixMilli(), "received": received.UnixMilli(), "attachments": int64(2), "importance": "high",
	})
}

func appendProp(b []byte, id, typ uint16, v uint64) []byte {
	b = binary.LittleEndian.AppendUint32(b, uint32(id)<<16|uint32(typ))
	b = binary.LittleEndian.AppendUint32(b, 6)
	return binary.LittleEndian.AppendUint64(b, v)
}

func filetime(t time.Time) uint64 { return uint64(t.UnixMilli()+11644473600000) * 10000 }

// compoundFile lays out an OLE compound file with 512 byte sectors: the
// FAT, the directory, the mini FAT and the mini stream, then the streams
// too big for the mini stream. Every storage lists its children as a chain
// of right siblings.
func compoundFile(t *testing.T, streams map[string][]byte, storages map[string]map[string][]byte) []byte {
	t.Helper()
	const (
		sector  = 512
		free    = 0xFFFFFFFF
		end     = 0xFFFFFFFE
		fatSect = 0xFFFFFFFD
		none    = 0xFFFFFFFF
	)
	type node struct {
		name     string
		kind     byte
		data     []byte
		children []int
		start    uint32
	}
	nodes := []node{{name: "Root Entry", kind: 5}}
	add := func(parent int, m map[string][]byte) {
		for _, name := range slices.Sorted(maps.Keys(m)) {
			nodes = append(nodes, node{name: name, kind: 2, data: m[name]})
			nodes[parent].children = append(nodes[parent].children, len(nodes)-1)
		}
	}
	add(0, streams)
	for _, name := range slices.Sorted(maps.Keys(storages)) {
		nodes = append(nodes, node{name: name, kind: 1})
		at := len(nodes) - 1
		nodes[0].children = append(nodes[0].children, at)
		add(at, storages[name])
	}

	var mini, big []byte
	var miniFat []uint32
	var bigStarts []int
	for i := range nodes {
		n := &nodes[i]
		switch {
		case n.kind != 2:
		case len(n.data) < 4096:
			n.start = uint32(len(mini) / 64)
			count := (len(n.data) + 63) / 64
			for k := range count {
				next := uint32(end)
				if k < count-1 {
					next = n.start + uint32(k) + 1
				}
				miniFat = append(miniFat, next)
			}
			mini = append(mini, n.data...)
			mini = append(mini, make([]byte, count*64-len(n.data))...)
		default:
			bigStarts = append(bigStarts, i)
		}
	}
	pad := func(b []byte) []byte { return append(b, make([]byte, (sector-len(b)%sector)%sector)...) }
	var dir []byte
	for _, n := range nodes {
		e := make([]byte, 128)
		name := utf16le(n.name + "\x00")
		copy(e, name)
		binary.LittleEndian.PutUint16(e[0x40:], uint16(len(name)))
		e[0x42], e[0x43] = n.kind, 1
		binary.LittleEndian.PutUint32(e[0x44:], none)
		binary.LittleEndian.PutUint32(e[0x48:], none)
		binary.LittleEndian.PutUint32(e[0x4C:], none)
		dir = append(dir, e...)
	}
	for i, n := range nodes {
		for k, c := range n.children {
			next := uint32(none)
			if k+1 < len(n.children) {
				next = uint32(n.children[k+1])
			}
			binary.LittleEndian.PutUint32(dir[c*128+0x48:], next)
		}
		if len(n.children) > 0 {
			binary.LittleEndian.PutUint32(dir[i*128+0x4C:], uint32(n.children[0]))
		}
	}
	dir = pad(dir)
	var miniFatBytes []byte
	for _, v := range miniFat {
		miniFatBytes = binary.LittleEndian.AppendUint32(miniFatBytes, v)
	}
	for len(miniFatBytes)%sector != 0 {
		miniFatBytes = binary.LittleEndian.AppendUint32(miniFatBytes, free)
	}
	mini = pad(mini)

	fat := []uint32{fatSect}
	chain := func(n int) uint32 {
		first := uint32(len(fat))
		for k := range n {
			if k < n-1 {
				fat = append(fat, first+uint32(k)+1)
			} else {
				fat = append(fat, end)
			}
		}
		return first
	}
	dirStart := chain(len(dir) / sector)
	miniFatStart := chain(len(miniFatBytes) / sector)
	miniStart := chain(len(mini) / sector)
	for _, i := range bigStarts {
		data := pad(append([]byte{}, nodes[i].data...))
		nodes[i].start = chain(len(data) / sector)
		big = append(big, data...)
	}
	for _, i := range append(bigStarts, 0) {
		size, start := len(nodes[i].data), nodes[i].start
		if i == 0 {
			size, start = len(mini), miniStart
		}
		binary.LittleEndian.PutUint32(dir[i*128+0x74:], start)
		binary.LittleEndian.PutUint32(dir[i*128+0x78:], uint32(size))
	}
	for i, n := range nodes {
		if n.kind == 2 && len(n.data) < 4096 {
			binary.LittleEndian.PutUint32(dir[i*128+0x74:], n.start)
			binary.LittleEndian.PutUint32(dir[i*128+0x78:], uint32(len(n.data)))
		}
	}
	if len(fat) > sector/4 {
		t.Fatalf("%d sectors do not fit one FAT sector", len(fat))
	}
	var fatBytes []byte
	for _, v := range fat {
		fatBytes = binary.LittleEndian.AppendUint32(fatBytes, v)
	}
	for len(fatBytes) < sector {
		fatBytes = binary.LittleEndian.AppendUint32(fatBytes, free)
	}

	head := make([]byte, sector)
	copy(head, oleMagic)
	binary.LittleEndian.PutUint16(head[0x18:], 0x3E)
	binary.LittleEndian.PutUint16(head[0x1A:], 3)
	binary.LittleEndian.PutUint16(head[0x1C:], 0xFFFE)
	binary.LittleEndian.PutUint16(head[0x1E:], 9)
	binary.LittleEndian.PutUint16(head[0x20:], 6)
	binary.LittleEndian.PutUint32(head[0x2C:], 1)
	binary.LittleEndian.PutUint32(head[0x30:], dirStart)
	binary.LittleEndian.PutUint32(head[0x38:], 4096)
	binary.LittleEndian.PutUint32(head[0x3C:], miniFatStart)
	binary.LittleEndian.PutUint32(head[0x40:], uint32(len(miniFatBytes)/sector))
	binary.LittleEndian.PutUint32(head[0x44:], end)
	for i := range 109 {
		binary.LittleEndian.PutUint32(head[0x4C+4*i:], free)
	}
	binary.LittleEndian.PutUint32(head[0x4C:], 0)
	return bytes.Join([][]byte{head, fatBytes, dir, miniFatBytes, mini, big}, nil)
}
