package search

import (
	"math"
	"slices"
	"testing"
	"time"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/fsindex"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/meta"
)

var now = time.Date(2026, 11, 2, 9, 30, 0, 0, time.Local)

func entry(name string, size int64, mtime time.Time, values meta.Values) *row {
	return &row{Entry: fsindex.Entry{Path: "/mnt/user/x/" + name, Name: name, Size: size, MTime: mtime, Mode: 0o664}, At: "/mnt/user/x", meta: values}
}

func matches(t *testing.T, line string, r *row) bool {
	t.Helper()
	q := Parse(line, now)
	if len(q.Unknown) > 0 {
		t.Fatalf("%q: unknown %v", line, q.Unknown)
	}
	return q.matchName(r) && q.matchFields(r)
}

func TestNameWordsFollowTheListFilter(t *testing.T) {
	film := entry("Sintel (2010).mkv", 0, now, nil)
	cases := map[string]bool{
		"*.mkv": true, "*.MKV": true, "sintel": true, "SINTEL": true, "*.mp4": false,
		"*.mp4 sintel": true, "Sintel*": true, "intel*": false, "Sintel (????).mkv": true,
		`"(2010).mkv"`: true, "*.iso;*.mkv": true, "": true,
	}
	for line, want := range cases {
		if got := matches(t, line, film); got != want {
			t.Errorf("%q matches %v, want %v", line, got, want)
		}
	}
}

func TestFieldsCompareLikeThePrototype(t *testing.T) {
	uhd := entry("Film.mkv", 30<<30, now.Add(-3*day), meta.Values{
		"dimensions": "3840 × 2160", "vcodec": "HEVC", "duration": int64(7200), "year": int64(2010), "framerate": "23.976 fps",
		"released": time.Date(2010, 9, 27, 0, 0, 0, 0, time.Local).UnixMilli(), "bitrate": int64(18250), "chapters": true,
		"videotracks": int64(2), "director": "Colin Levy",
	})
	song := entry("Queen - Bohemian.flac", 40<<20, now.Add(-400*day), meta.Values{
		"artist": "Queen", "duration": int64(355), "rating": int64(4), "bpm": int64(72), "compilation": false, "bitdepth": "24 Bit",
		"initialkey": "Bb", "conductor": "Freddie",
	})
	photo := entry("IMG_0001.jpg", 5<<20, now, meta.Values{
		"camera": "X100VI", "aperture": "f/2.8", "taken": time.Date(2026, 6, 21, 18, 30, 0, 0, time.Local).UnixMilli(), "place": "Wien",
		"keywords": "Wien; Abend", "lightsource": "cloudy", "exposurebias": "-0.7 EV", "rating": int64(5),
	})
	deck := entry("Quartal.pptx", 2<<20, now, meta.Values{
		"slides": int64(14), "edittime": int64(5700), "company": "Braethoria", "keywords": "Umsatz; Q3",
		"lastsaved": time.Date(2026, 10, 2, 16, 45, 0, 0, time.Local).UnixMilli(),
	})
	letter := entry("Rechnung.eml", 40<<10, now, meta.Values{
		"sender": "Jürgen Müller", "recipients": "Anna; Ben", "subject": "Rechnung", "attachments": int64(1), "importance": "high",
		"sent": time.Date(2026, 11, 1, 10, 14, 0, 0, time.Local).UnixMilli(),
	})
	player := entry("vlc.exe", 40<<20, now, meta.Values{
		"product": "VLC media player", "description": "VLC media player", "productversion": "3.0.21.0", "origname": "vlc.exe",
		"copyright": "Copyright VideoLAN",
	})
	cases := []struct {
		line string
		r    *row
		want bool
	}{
		{"breite:>=3840 codec:hevc", uhd, true},
		{"breite:>=3840", song, false},
		{"höhe:2160", uhd, true},
		{"codec:h.264", uhd, false},
		{"codec:!=h.264", uhd, true},
		{"codec:=hevc", uhd, true},
		{`interpret:"Queen"`, song, true},
		{"künstler:queen", song, true},
		{"kamera:X100", photo, true},
		{"ort:wien", photo, true},
		{"größe:>1GB", uhd, true},
		{"groesse:>1GB", song, false},
		{"Größe:<50", song, true},
		{"geändert:<7d", uhd, true},
		{"geändert:<7d", song, false},
		{"geändert:>1y", song, true},
		{"geändert:2026-10-30", uhd, true},
		{"datum:2026", uhd, true},
		{"datum:2025", song, true},
		{"aufgenommen:2026-06", photo, true},
		{"aufgenommen:<30d", photo, false},
		{"dauer:>90", uhd, true},
		{"dauer:>90", song, false},
		{"dauer:<6min", song, true},
		{"jahr:2010", uhd, true},
		{"bewertung:>=4", song, true},
		{"sterne:5", song, false},
		{"rating:<3", song, false},
		{"bpm:>70", song, true},
		{"bpm:>100", song, false},
		{"kompilation:nein", song, false},
		{"kompilation:no", song, true},
		{"bittiefe:24", song, true},
		{"tonart:bb", song, true},
		{"dirigent:freddie", song, true},
		{"länge:<6min", song, true},
		{"stichwörter:abend", photo, true},
		{"lichtquelle:cloudy", photo, true},
		{"lichtwert:-0,7", photo, true},
		{"bewertung:5", photo, true},
		{"erscheinungsdatum:2010-09", uhd, true},
		{"erscheinungsdatum:<1y", uhd, false},
		{"gesamtbitrate:>18000", uhd, true},
		{"kapitel:yes", uhd, true},
		{"videospuren:>1", uhd, true},
		{"regie:levy", uhd, true},
		{"folien:>10", deck, true},
		{"firma:braethoria", deck, true},
		{"zuletztgespeichertam:2026-10", deck, true},
		{"zuletztgespeichertam:<7d", deck, false},
		{"stichwörter:q3", deck, true},
		{"bearbeitungszeit:>1h", deck, true},
		{"bearbeitungszeit:>2h", deck, false},
		{"von:jürgen", letter, true},
		{"an:ben", letter, true},
		{"betreff:rechnung", letter, true},
		{"anhänge:>0", letter, true},
		{"gesendet:2026-11-01", letter, true},
		{"wichtigkeit:high", letter, true},
		{"wichtigkeit:low", letter, false},
		{"produktname:vlc", player, true},
		{"beschreibung:media", player, true},
		{"produktversion:3.0.21", player, true},
		{"ursprünglicherdateiname:vlc.exe", player, true},
		{"copyright:videolan", player, true},
		{"jahr:>2000", uhd, true},
		{"bildrate:<24", uhd, true},
		{"bildrate:23,976", uhd, true},
		{"blende:f/2,8", photo, true},
		{"blende:=f/2.8", photo, true},
		{"endung:flac", song, true},
		{"art:music", song, true},
		{"art:musik", song, false},
		{"typ:audio", song, true},
		{"rechte:rw-rw-r", photo, true},
		{"oktal:664", photo, true},
		{"breite:", song, true},
	}
	for _, c := range cases {
		if got := matches(t, c.line, c.r); got != c.want {
			t.Errorf("%q on %s = %v, want %v", c.line, c.r.Name, got, c.want)
		}
	}
}

func TestWordsAreComparedAsCodes(t *testing.T) {
	photo := entry("IMG_0001.jpg", 5<<20, now, nil)
	report := entry("Bericht.pdf", 1<<20, now, meta.Values{"encrypted": true, "words": int64(1234)})
	folder := entry("Urlaub", 0, now, nil)
	folder.Dir = true
	cases := []struct {
		line string
		r    *row
		want bool
	}{
		{"type:img", photo, true},
		{"type:=img", photo, true},
		{"type:bild", photo, false},
		{"type:pdf", report, true},
		{"type:folder", folder, true},
		{"kind:image", photo, true},
		{"kind:document", report, true},
		{"kind:folder", folder, true},
		{"kind:other", entry("x.bin", 1, now, nil), true},
		{"encrypted:yes", report, true},
		{"encrypted:no", report, false},
		{"encrypted:ja", report, false},
		{"words:1234", report, true},
		{"words:>1000", report, true},
	}
	for _, c := range cases {
		if got := matches(t, c.line, c.r); got != c.want {
			t.Errorf("%q on %s = %v, want %v", c.line, c.r.Name, got, c.want)
		}
	}
}

func TestSizeColumnsCompareInBytes(t *testing.T) {
	zip := entry("fotos.zip", 300<<20, now, meta.Values{"unpacked": int64(3 << 30)})
	cases := map[string]bool{
		"unpacked:>2.5GB": true, "unpacked:<2.5GB": false, "unpacked:>4GB": false,
		"disksize:>200MB": true, "disksize:<1GB": true, "disksize:>1GB": false,
	}
	for line, want := range cases {
		if got := matches(t, line, zip); got != want {
			t.Errorf("%q = %v, want %v", line, got, want)
		}
	}
}

func TestDatesAreReadInISOOnly(t *testing.T) {
	r := entry("a.txt", 1, time.Date(2026, 10, 30, 12, 0, 0, 0, time.Local), nil)
	if !matches(t, "modified:2026-10-30", r) || matches(t, "modified:30.10.2026", r) {
		t.Error("a date is read some other way than as ISO")
	}
}

func TestUnknownFieldsAreNamed(t *testing.T) {
	q := Parse("*.mkv farbe:rot breite:>100 xyz:1", now)
	if !slices.Equal(q.Unknown, []string{"farbe", "xyz"}) {
		t.Errorf("unknown = %v", q.Unknown)
	}
	if !slices.Contains(q.Meta, "dimensions") {
		t.Errorf("meta = %v", q.Meta)
	}
}

func TestSizesReadLikeTheWindow(t *testing.T) {
	cases := map[string]float64{"300 KB": 300 * kb, "2,5 GB": 2.5 * gb, "1": mb, "12mb": 12 * mb, "1t": tb, "7 b": 7}
	for s, want := range cases {
		if got := Bytes(s); got != want {
			t.Errorf("Bytes(%q) = %v, want %v", s, got, want)
		}
	}
	if !math.IsNaN(Bytes("viel")) {
		t.Error("a word reads as a size")
	}
}

func TestTagsMatchByWord(t *testing.T) {
	r := entry("beleg.pdf", 1, now, nil)
	r.tagged = func(p, tag string) bool { return p == r.Path && tag == "steuer" }
	if !matches(t, "#Steuer", r) || matches(t, "#urlaub", r) {
		t.Error("tag matching is off")
	}
}
