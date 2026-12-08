package meta

import (
	"bytes"
	"context"
	"maps"
	"math"
	"os"
	"slices"
	"strconv"
	"strings"

	audiotag "github.com/dhowden/tag"
)

func readTags(_ context.Context, _ *Service, f File, rec Record) error {
	fh, err := os.Open(f.Real)
	if err != nil {
		return err
	}
	defer fh.Close()
	m, err := audiotag.ReadFrom(fh)
	if err != nil {
		if err == audiotag.ErrNoTagsFound {
			return nil
		}
		return err
	}
	rec["artist"] = strings.TrimSpace(m.Artist())
	rec["album"] = strings.TrimSpace(m.Album())
	rec["title"] = strings.TrimSpace(m.Title())
	rec["albumartist"] = strings.TrimSpace(m.AlbumArtist())
	rec["genre"] = strings.TrimSpace(m.Genre())
	rec["composer"] = strings.TrimSpace(m.Composer())
	if n, _ := m.Track(); n > 0 {
		rec["track"] = int64(n)
	}
	if y := m.Year(); y > 0 {
		rec["year"] = int64(y)
	}
	raw := m.Raw()
	if r := rating(raw); r > 0 {
		rec["rating"] = r
	}
	rec["disc"] = disc(m)
	if n, _ := strconv.Atoi(rawText(raw, "TBPM", "TBP", "bpm", "tmpo")); n > 0 {
		rec["bpm"] = int64(n)
	}
	rec["conductor"] = rawText(raw, "TPE3", "TP3", "conductor")
	rec["lyricist"] = rawText(raw, "TEXT", "TXT", "lyricist")
	rec["label"] = rawText(raw, "TPUB", "TPB", "label", "organization", "publisher")
	if c := rawText(raw, "TCMP", "TCP", "compilation", "cpil"); c != "" {
		rec["compilation"] = c != "0"
	}
	rec["comment"] = comment(m)
	rec["copyright"] = rawText(raw, "TCOP", "TCR", "copyright", "cprt")
	rec["initialkey"] = rawText(raw, "TKEY", "TKE", "initialkey", "key")
	rec["mood"] = rawText(raw, "TMOO", "mood")
	rec["encodedby"] = rawText(raw, "TENC", "TEN", "encodedby", "encoded-by")
	return nil
}

// rawText reads the first of keys that a tag holds. ID3 frames, Vorbis
// comments and MP4 atoms each name the same detail their own way.
func rawText(raw map[string]any, keys ...string) string {
	for _, k := range keys {
		switch v := raw[k].(type) {
		case string:
			if s := strings.TrimSpace(v); s != "" {
				return s
			}
		case int:
			if v > 0 {
				return strconv.Itoa(v)
			}
		}
	}
	return ""
}

func disc(m audiotag.Metadata) string {
	n, total := m.Disc()
	if n == 0 {
		a, b, _ := strings.Cut(rawText(m.Raw(), "discnumber"), "/")
		n, _ = strconv.Atoi(a)
		total, _ = strconv.Atoi(b)
	}
	switch {
	case n <= 0:
		return ""
	case total > 0:
		return strconv.Itoa(n) + "/" + strconv.Itoa(total)
	}
	return strconv.Itoa(n)
}

// comment passes over the COMM frames iTunes fills with its loudness and
// gapless figures, which the library would otherwise hand back.
func comment(m audiotag.Metadata) string {
	switch m.Format() {
	case audiotag.ID3v2_2, audiotag.ID3v2_3, audiotag.ID3v2_4:
	default:
		return strings.TrimSpace(m.Comment())
	}
	best := ""
	for k, v := range m.Raw() {
		c, ok := v.(*audiotag.Comm)
		if !ok || !(k == "COMM" || k == "COM" || strings.HasPrefix(k, "COMM_") || strings.HasPrefix(k, "COM_")) || strings.HasPrefix(c.Description, "iTun") {
			continue
		}
		if s := strings.TrimSpace(c.Text); s != "" && (best == "" || c.Description == "") {
			best = s
		}
	}
	return best
}

// rating gives a song's stars from half a star to five, or 0 when it has
// none. Players write it in different places and on different scales. Where
// a song holds several, Explorer's POPM frame wins, then the other players'
// frames and the RATING comment, then FMPS_RATING. Between two of the same
// rank the first by name wins, so a song always shows the same stars.
func rating(raw map[string]any) float64 {
	best, rank := 0.0, 0
	for _, k := range slices.Sorted(maps.Keys(raw)) {
		v := raw[k]
		stars, at := 0.0, 0
		switch {
		case k == "POPM" || strings.HasPrefix(k, "POPM_") || k == "POP" || strings.HasPrefix(k, "POP_"):
			var explorer bool
			stars, explorer = popularimeter(v)
			at = 2
			if explorer {
				at = 3
			}
		case k == "TXXX" || strings.HasPrefix(k, "TXXX_"):
			if c, ok := v.(*audiotag.Comm); ok && strings.EqualFold(c.Description, "RATING") {
				stars, at = scaled(c.Text), 2
			}
		case k == "rating":
			if s, ok := v.(string); ok {
				stars, at = scaled(s), 2
			}
		case k == "fmps_rating":
			if s, ok := v.(string); ok {
				f, _ := strconv.ParseFloat(strings.TrimSpace(s), 64)
				stars, at = halfStars(f*5), 1
			}
		}
		if stars > 0 && at > rank {
			best, rank = stars, at
		}
	}
	return best
}

// popularimeter reads the byte after the e-mail address of an ID3 POPM
// frame. A value Rate writes gives its stars, halves included, and the rest
// of the 255 steps fall to whole stars the way Windows and most players
// split them.
func popularimeter(v any) (stars float64, explorer bool) {
	b, ok := v.([]byte)
	if !ok {
		return 0, false
	}
	i := bytes.IndexByte(b, 0)
	if i < 0 || i+1 >= len(b) || b[i+1] == 0 {
		return 0, false
	}
	explorer = string(b[:i]) == explorerEmail
	if halves := slices.Index(popmBytes[:], b[i+1]); halves > 0 {
		return float64(halves) / 2, explorer
	}
	return float64((int(b[i+1])+32)/64 + 1), explorer
}

// scaled reads a rating written as stars or as a percentage.
func scaled(s string) float64 {
	f, err := strconv.ParseFloat(strings.TrimSpace(s), 64)
	if err != nil || f <= 0 {
		return 0
	}
	if f > 5 {
		f /= 20
	}
	return halfStars(f)
}

// halfStars rounds f to the nearest half star from 0 to 5.
func halfStars(f float64) float64 {
	return min(max(math.Round(f*2)/2, 0), 5)
}

func clampStars(f float64) int {
	return int(min(max(f, 0), 5))
}
