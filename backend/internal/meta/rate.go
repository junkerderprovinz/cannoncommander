package meta

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"path"
	"path/filepath"
	"strconv"

	audiotag "github.com/dhowden/tag"
	"github.com/gtsteffaniak/go-logger/logger"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	media "github.com/junkerderprovinz/cannoncommander/backend/internal/ffmpeg"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/fileops"
)

// ErrNotRateable means the file's format has no place for stars.
var ErrNotRateable = errors.New("this kind of file holds no rating")

// ErrOggCover means an Ogg song carries its cover in a comment, which
// ffmpeg would drop while it copies the song.
var ErrOggCover = errors.New("ffmpeg can not keep the cover of an Ogg song")

var errDamaged = errors.New("the tags of this file can not be read")

// headFunc reads the start of a file that holds its tags and returns those
// bytes together with what takes their place for the stars. The rest of the
// file stays as it is.
type headFunc func(r *bufio.Reader, stars int) (old, head []byte, err error)

var raters = map[string]func(ctx context.Context, s *Service, real string, stars int) error{
	"mp3":  rewritten(popmHead),
	"flac": rewritten(flacHead),
	"jpg":  rewritten(xmpHead),
	"jpeg": rewritten(xmpHead),
	"ogg":  rateOgg,
	"opus": rateOgg,
}

// Rateable reports whether a file of this name can be given stars.
func Rateable(name string) bool {
	_, ok := raters[extOf(name)]
	return ok
}

// Rate gives the file one to five stars, or takes its rating away for 0,
// where Windows Explorer and the music players look for them.
func (s *Service) Rate(ctx context.Context, f File, stars int) error {
	write, ok := raters[extOf(path.Base(f.Path))]
	if !ok {
		return ErrNotRateable
	}
	if err := write(ctx, s, f.Real, stars); err != nil {
		return err
	}
	// The cache goes by size and the second of the modification time, which a
	// new rating may both leave as they were.
	if err := s.cache.drop(context.WithoutCancel(ctx), f.Path); err != nil {
		logger.Debugf("meta cache: %v", err)
	}
	return nil
}

func rewritten(fn headFunc) func(context.Context, *Service, string, int) error {
	return func(_ context.Context, _ *Service, real string, stars int) error {
		f, err := os.Open(real)
		if err != nil {
			return err
		}
		defer f.Close()
		old, head, err := fn(bufio.NewReader(f), stars)
		if err != nil || bytes.Equal(old, head) {
			return err
		}
		return replace(real, func(part *os.File) error {
			if _, err := part.Write(head); err != nil {
				return err
			}
			if _, err := f.Seek(int64(len(old)), io.SeekStart); err != nil {
				return err
			}
			if _, err := io.Copy(part, f); err != nil {
				return err
			}
			// Windows renames over a file only once nobody has it open.
			return f.Close()
		})
	}
}

// replace writes a file anew through a part file beside it that takes the
// name only once it is complete, so a crash leaves the old file whole. The
// new file keeps the rights and the owner of the old one.
func replace(real string, write func(part *os.File) error) error {
	info, err := os.Stat(real)
	if err != nil {
		return err
	}
	part := filepath.Join(filepath.Dir(real), "."+filepath.Base(real)+ccfs.PartSuffix)
	f, err := os.OpenFile(part, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o666)
	if err != nil {
		return err
	}
	err = write(f)
	if err == nil {
		err = f.Sync()
	}
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err == nil {
		err = os.Chmod(part, info.Mode().Perm())
		fileops.Chown(part, info)
	}
	if err == nil {
		err = os.Rename(part, real)
	}
	if err != nil {
		_ = os.Remove(part)
	}
	return err
}

// vorbisRating is a rating as Vorbis comments hold it, out of a hundred as
// MusicBee and MediaMonkey write it.
func vorbisRating(stars int) string { return strconv.Itoa(stars * 20) }

// fmpsRating is the same as a fraction of one, for the players that read
// FMPS_RATING.
func fmpsRating(stars int) string { return strconv.FormatFloat(float64(stars)/5, 'f', -1, 64) }

// rateOgg has ffmpeg copy the song with new comments, since an Ogg file
// would have to be paged anew around them.
func rateOgg(ctx context.Context, s *Service, real string, stars int) error {
	prog, ok := s.ffmpegProgram()
	if !ok {
		return errNoTool
	}
	fh, err := os.Open(real)
	if err != nil {
		return err
	}
	m, err := audiotag.ReadFrom(fh)
	fh.Close()
	if err != nil && !errors.Is(err, audiotag.ErrNoTagsFound) {
		return err
	}
	value, fmps := "", ""
	if stars > 0 {
		value, fmps = vorbisRating(stars), fmpsRating(stars)
	}
	args := []string{"-v", "error", "-nostdin", "-y", "-i", real, "-map", "0", "-c", "copy", "-map_metadata", "0", "-metadata:s:a", "RATING=" + value}
	if m != nil {
		raw := m.Raw()
		if _, ok := raw["metadata_block_picture"]; ok {
			return ErrOggCover
		}
		if _, ok := raw["fmps_rating"]; ok {
			args = append(args, "-metadata:s:a", "FMPS_RATING="+fmps)
		}
	}
	return replace(real, func(part *os.File) error {
		_, err := run(ctx, prog, append(args, "-f", "ogg", part.Name())...)
		return err
	})
}

// ffmpegProgram is the ffmpeg the app was set up with, else the one on the
// PATH.
func (s *Service) ffmpegProgram() (string, bool) {
	if p := media.Get().FFmpegPath(); p != "" {
		return p, true
	}
	return s.tools.find("ffmpeg")
}
