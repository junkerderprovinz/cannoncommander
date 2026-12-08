package meta

import (
	"bytes"
	"context"
	"math"
	"os"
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
	if r := rating(m.Raw()); r > 0 {
		rec["rating"] = int64(r)
	}
	return nil
}

// rating gives a song's stars from one to five, or 0 when it has none.
// Players write it in different places and on different scales.
func rating(raw map[string]any) int {
	for k, v := range raw {
		switch {
		case k == "POPM" || strings.HasPrefix(k, "POPM_") || k == "POP" || strings.HasPrefix(k, "POP_"):
			if r := popularimeter(v); r > 0 {
				return r
			}
		case k == "TXXX" || strings.HasPrefix(k, "TXXX_"):
			if c, ok := v.(*audiotag.Comm); ok && strings.EqualFold(c.Description, "RATING") {
				return scaled(c.Text)
			}
		case k == "rating":
			if s, ok := v.(string); ok {
				return scaled(s)
			}
		case k == "fmps_rating":
			if s, ok := v.(string); ok {
				f, _ := strconv.ParseFloat(strings.TrimSpace(s), 64)
				return clampStars(math.Round(f * 5))
			}
		}
	}
	return 0
}

// popularimeter reads the byte after the e-mail address of an ID3 POPM
// frame. Its 255 steps fall to the stars the way Windows and most players
// split them.
func popularimeter(v any) int {
	b, ok := v.([]byte)
	if !ok {
		return 0
	}
	i := bytes.IndexByte(b, 0)
	if i < 0 || i+1 >= len(b) || b[i+1] == 0 {
		return 0
	}
	return (int(b[i+1])+32)/64 + 1
}

// scaled reads a rating written as stars or as a percentage.
func scaled(s string) int {
	f, err := strconv.ParseFloat(strings.TrimSpace(s), 64)
	if err != nil || f <= 0 {
		return 0
	}
	if f > 5 {
		f = math.Round(f / 20)
	}
	return clampStars(f)
}

func clampStars(f float64) int {
	return int(min(max(f, 0), 5))
}
