package meta

import (
	"bytes"
	"encoding/binary"
	"path/filepath"
	"testing"

	audiotag "github.com/dhowden/tag"
)

// id3 is an MP3 holding nothing but an ID3v2.3 tag with the given frames.
func id3(frames ...[]byte) []byte {
	body := bytes.Join(frames, nil)
	n := len(body)
	return append([]byte{'I', 'D', '3', 3, 0, 0, byte(n >> 21 & 0x7f), byte(n >> 14 & 0x7f), byte(n >> 7 & 0x7f), byte(n & 0x7f)}, body...)
}

func frame(id string, data []byte) []byte {
	out := []byte(id)
	out = binary.BigEndian.AppendUint32(out, uint32(len(data)))
	return append(append(out, 0, 0), data...)
}

func popm(email string, rating byte) []byte {
	return frame("POPM", append([]byte(email+"\x00"), rating, 0, 0, 0, 1))
}

func txxx(desc, value string) []byte {
	return frame("TXXX", []byte("\x00"+desc+"\x00"+value))
}

func title(s string) []byte { return frame("TIT2", []byte("\x00"+s)) }

// flac is a FLAC file whose only metadata block is a Vorbis comment.
func flac(comments ...string) []byte {
	var vc []byte
	vc = binary.LittleEndian.AppendUint32(vc, 3)
	vc = append(vc, "abc"...)
	vc = binary.LittleEndian.AppendUint32(vc, uint32(len(comments)))
	for _, c := range comments {
		vc = binary.LittleEndian.AppendUint32(vc, uint32(len(c)))
		vc = append(vc, c...)
	}
	n := len(vc)
	return append([]byte{'f', 'L', 'a', 'C', 0x84, byte(n >> 16), byte(n >> 8), byte(n)}, vc...)
}

func TestSongsTellTheirRatingInStars(t *testing.T) {
	s := newService(t)
	dir := t.TempDir()
	cases := []struct {
		name string
		body []byte
		want any
	}{
		{"explorer-1.mp3", id3(title("a"), popm("Windows Media Player 9 Series", 1)), float64(1)},
		{"explorer-2.mp3", id3(title("a"), popm("Windows Media Player 9 Series", 64)), float64(2)},
		{"explorer-3.mp3", id3(title("a"), popm("Windows Media Player 9 Series", 128)), float64(3)},
		{"explorer-4.mp3", id3(title("a"), popm("Windows Media Player 9 Series", 196)), float64(4)},
		{"explorer-5.mp3", id3(title("a"), popm("Windows Media Player 9 Series", 255)), float64(5)},
		{"mediamonkey.mp3", id3(title("a"), popm("no@email", 242)), 4.5},
		{"musicbee-half.mp3", id3(title("a"), popm("MusicBee", 13)), 0.5},
		{"between.mp3", id3(title("a"), popm("no@email", 200)), float64(4)},
		{"txxx.mp3", id3(title("a"), txxx("RATING", "4")), float64(4)},
		{"stars.flac", flac("TITLE=a", "RATING=3"), float64(3)},
		{"percent.flac", flac("TITLE=a", "RATING=80"), float64(4)},
		{"fmps.flac", flac("TITLE=a", "FMPS_RATING=0.4"), float64(2)},
		{"half.flac", flac("TITLE=a", "RATING=3.5"), 3.5},
		{"half-percent.flac", flac("TITLE=a", "RATING=90"), 4.5},
		{"near-half.flac", flac("TITLE=a", "RATING=47"), 2.5},
		{"half-fmps.flac", flac("TITLE=a", "FMPS_RATING=0.9"), 4.5},
		{"half-txxx.mp3", id3(title("a"), txxx("RATING", "30")), 1.5},
	}
	for _, c := range cases {
		got := valuesOf(t, s, writeFile(t, filepath.Join(dir, c.name), c.body), "rating")
		if got["rating"] != c.want {
			t.Errorf("%s: rating = %#v, want %#v", c.name, got["rating"], c.want)
		}
	}
}

func TestAnUnratedSongHasNoRating(t *testing.T) {
	s := newService(t)
	dir := t.TempDir()
	for name, body := range map[string][]byte{
		"none.mp3":  id3(title("a")),
		"zero.mp3":  id3(title("a"), popm("Windows Media Player 9 Series", 0)),
		"none.flac": flac("TITLE=a"),
	} {
		if v, ok := valuesOf(t, s, writeFile(t, filepath.Join(dir, name), body), "rating")["rating"]; ok && v != nil {
			t.Errorf("%s: rating = %#v, want none", name, v)
		}
	}
}

func text(id, s string) []byte { return frame(id, []byte("\x00"+s)) }

func comm(desc, s string) []byte { return frame("COMM", []byte("\x00eng"+desc+"\x00"+s)) }

var songDetails = []string{"disc", "bpm", "conductor", "lyricist", "label", "compilation", "comment", "copyright", "initialkey", "mood", "encodedby"}

func TestSongsTellWhatExplorerShowsOfThem(t *testing.T) {
	s := newService(t)
	dir := t.TempDir()
	mp3 := id3(title("Candle"), text("TPOS", "1/2"), text("TBPM", "128"), text("TPE3", "Herbert von Karajan"),
		text("TEXT", "Bernie Taupin"), text("TPUB", "Rocket"), text("TCMP", "1"), comm("iTunNORM", " 00000A1B 00000B2C"),
		comm("", "Live in Wien"), text("TCOP", "1973 Rocket Records"), text("TKEY", "Am"), text("TMOO", "Ruhig"), text("TENC", "jdp"))
	expect(t, valuesOf(t, s, writeFile(t, filepath.Join(dir, "candle.mp3"), mp3), songDetails...), Values{
		"disc": "1/2", "bpm": int64(128), "conductor": "Herbert von Karajan", "lyricist": "Bernie Taupin", "label": "Rocket",
		"compilation": true, "comment": "Live in Wien", "copyright": "1973 Rocket Records", "initialkey": "Am", "mood": "Ruhig",
		"encodedby": "jdp",
	})
	vorbis := flac("TITLE=a", "DISCNUMBER=2", "DISCTOTAL=3", "BPM=90", "CONDUCTOR=Anna", "LYRICIST=Ben", "LABEL=Ninja Tune",
		"COMPILATION=0", "COMMENT=Vinyl rip", "COPYRIGHT=CC BY", "INITIALKEY=F#m", "MOOD=Dark", "ENCODEDBY=Carla")
	expect(t, valuesOf(t, s, writeFile(t, filepath.Join(dir, "tune.flac"), vorbis), songDetails...), Values{
		"disc": "2/3", "bpm": int64(90), "conductor": "Anna", "lyricist": "Ben", "label": "Ninja Tune", "compilation": false,
		"comment": "Vinyl rip", "copyright": "CC BY", "initialkey": "F#m", "mood": "Dark", "encodedby": "Carla",
	})
}

func TestASongWithoutTheseTagsLeavesTheColumnsEmpty(t *testing.T) {
	s := newService(t)
	got := valuesOf(t, s, writeFile(t, filepath.Join(t.TempDir(), "plain.mp3"), id3(title("a"), comm("iTunNORM", " 0000"))), songDetails...)
	if len(got) != 0 {
		t.Errorf("got %v", got)
	}
}

func TestRatingsOfTheSameRankAlwaysGiveTheSameStars(t *testing.T) {
	raw := map[string]any{
		"POPM_no@email": []byte("no@email\x00\xc4\x00\x00\x00\x01"),
		"TXXX":          &audiotag.Comm{Description: "RATING", Text: "40"},
	}
	want := rating(raw)
	for range 200 {
		if got := rating(raw); got != want {
			t.Fatalf("rating gave %g and %g for the same tag", want, got)
		}
	}
}
