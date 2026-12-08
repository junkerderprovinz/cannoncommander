package meta

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"path"
	"path/filepath"
	"strconv"

	audiotag "github.com/dhowden/tag"
	"github.com/gtsteffaniak/go-logger/logger"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	media "github.com/junkerderprovinz/cannoncommander/backend/internal/ffmpeg"
)

// ErrNotRateable means the file's format has no place for stars.
var ErrNotRateable = errors.New("this kind of file holds no rating")

// ErrOggCover means an Ogg song carries its cover in a comment, which
// ffmpeg would drop while it copies the song.
var ErrOggCover = errors.New("ffmpeg can not keep the cover of an Ogg song")

// ErrHalfStar means a photo was to get half a star, which Explorer and
// Lightroom do not show.
var ErrHalfStar = errors.New("a photo takes whole stars only")

var errDamaged = errors.New("the tags of this file can not be read")

// tornError means the new content could not be copied over a file, which
// may be damaged now. A whole copy with the new rating lies beside it under
// the name copy.
type tornError struct {
	copy string
	err  error
}

func (e *tornError) Error() string {
	return fmt.Sprintf("%v, so the file may be damaged and its rated copy is %s", e.err, e.copy)
}

func (e *tornError) Unwrap() error { return e.err }

// headFunc reads the start of a file that holds its tags and returns those
// bytes together with what takes their place for the stars. The rest of the
// file stays as it is.
type headFunc func(r *bufio.Reader, stars float64) (old, head []byte, err error)

// raters are the formats the interface offers stars for, which a test keeps
// in step with RATEABLE in frontend/src/files/rating.ts.
var raters = map[string]func(ctx context.Context, s *Service, real string, stars float64) error{
	"mp3":  rewritten(popmHead),
	"flac": rewritten(flacHead),
	"jpg":  rewritten(xmpHead),
	"jpeg": rewritten(xmpHead),
	"ogg":  rateOgg,
	"opus": rateOgg,
}

// wholeStars are the formats whose readers show whole stars only, as
// Explorer and Lightroom do for photos. RATEABLE and WHOLE_STARS in
// frontend/src/files/rating.ts follow raters and this.
var wholeStars = map[string]bool{"jpg": true, "jpeg": true}

// validStars tells whether stars is a rating Rate takes: 0, or half a star
// to five in half steps.
func validStars(stars float64) bool {
	halves := stars * 2
	return halves == math.Trunc(halves) && halves >= 0 && halves <= 10
}

// Rate gives the file the stars, which validStars allows, or takes its
// rating away for 0, where Windows Explorer and the music players look for
// them.
func (s *Service) Rate(ctx context.Context, f File, stars float64) error {
	ext := extOf(path.Base(f.Path))
	write, ok := raters[ext]
	if !ok {
		return ErrNotRateable
	}
	if wholeStars[ext] && stars != math.Trunc(stars) {
		return ErrHalfStar
	}
	err := write(ctx, s, f.Real, stars)
	// The cache goes by size and the second of the modification time, which a
	// new rating may both leave as they were. A copy that broke off has
	// changed the file all the same.
	if derr := s.cache.drop(context.WithoutCancel(ctx), f.Path); derr != nil {
		logger.Debugf("meta cache: %v", derr)
	}
	return err
}

func rewritten(fn headFunc) func(context.Context, *Service, string, float64) error {
	return func(_ context.Context, _ *Service, real string, stars float64) error {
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
			_, err := io.Copy(part, f)
			return err
		})
	}
}

// replace writes a file anew into a part file beside it and then copies that
// over the old content in place. The file stays the file it was: a link still
// leads to it, an Unraid share keeps it on its disk, and it keeps its owner,
// rights and attributes. Until the copy starts a crash leaves the old file
// whole.
func replace(real string, write func(part *os.File) error) error {
	dst, err := os.OpenFile(real, os.O_WRONLY, 0)
	if err != nil {
		return err
	}
	defer dst.Close()
	name := filepath.Join(filepath.Dir(real), "."+filepath.Base(real)+ccfs.PartSuffix)
	part, err := os.OpenFile(name, os.O_RDWR|os.O_CREATE|os.O_EXCL, 0o600)
	if err != nil {
		return err
	}
	err = write(part)
	if err == nil {
		err = part.Sync()
	}
	if err == nil {
		_, err = part.Seek(0, io.SeekStart)
	}
	if err == nil {
		if err = overwrite(dst, part); err != nil {
			part.Close()
			return keepCopy(real, name, err)
		}
	}
	part.Close()
	if rerr := os.Remove(name); rerr != nil && err == nil {
		logger.Errorf("rating: %v", rerr)
	}
	return err
}

// overwrite copies src over the content of dst. Tests swap it for one that
// breaks off halfway.
var overwrite = func(dst, src *os.File) error {
	n, err := io.Copy(dst, src)
	if err == nil {
		err = dst.Truncate(n)
	}
	if err == nil {
		err = dst.Sync()
	}
	return err
}

// keepCopy gives the part file a name of its own beside the file, since part
// files stay hidden and are swept away.
func keepCopy(real, part string, err error) error {
	dir := filepath.Dir(real)
	name := ccfs.FreeName(dir, filepath.Base(real))
	if rerr := os.Rename(part, filepath.Join(dir, name)); rerr != nil {
		logger.Errorf("rating: %v", rerr)
		name = filepath.Base(part)
	}
	return &tornError{copy: name, err: err}
}

// vorbisRating is a rating as Vorbis comments hold it, out of a hundred as
// MusicBee and MediaMonkey write it.
func vorbisRating(stars float64) string { return strconv.FormatFloat(stars*20, 'f', -1, 64) }

// fmpsRating is the same as a fraction of one, for the players that read
// FMPS_RATING.
func fmpsRating(stars float64) string { return strconv.FormatFloat(stars/5, 'f', -1, 64) }

// rateOgg has ffmpeg copy the song with new comments, since an Ogg file
// would have to be paged anew around them. ffmpeg takes only the audio
// along, so a file with other streams keeps its rating.
func rateOgg(ctx context.Context, s *Service, real string, stars float64) error {
	fh, err := os.Open(real)
	if err != nil {
		return err
	}
	audio := onlyAudio(fh)
	var m audiotag.Metadata
	if _, err = fh.Seek(0, io.SeekStart); err == nil {
		m, err = audiotag.ReadFrom(fh)
	}
	fh.Close()
	if err != nil && !errors.Is(err, audiotag.ErrNoTagsFound) {
		return err
	}
	if !audio {
		return ErrNotRateable
	}
	var raw map[string]any
	if m != nil {
		raw = m.Raw()
	}
	_, rated := raw["rating"]
	_, fmps := raw["fmps_rating"]
	if stars == 0 && !rated && !fmps {
		return nil
	}
	if _, ok := raw["metadata_block_picture"]; ok {
		return ErrOggCover
	}
	prog, ok := s.ffmpegProgram()
	if !ok {
		return errNoTool
	}
	value, fmpsValue := "", ""
	if stars > 0 {
		value, fmpsValue = vorbisRating(stars), fmpsRating(stars)
	}
	// bitexact keeps ffmpeg from putting its own name into the file.
	args := []string{"-v", "error", "-nostdin", "-y", "-i", real, "-map", "0:a", "-c", "copy", "-map_metadata", "0", "-fflags", "+bitexact", "-metadata:s:a", "RATING=" + value}
	if fmps {
		args = append(args, "-metadata:s:a", "FMPS_RATING="+fmpsValue)
	}
	return replace(real, func(part *os.File) error {
		_, err := run(ctx, prog, append(args, "-f", "ogg", part.Name())...)
		return err
	})
}

// onlyAudio tells whether every stream of an Ogg file is audio. Each stream
// starts with a page of its own, and those pages come before all others.
func onlyAudio(r io.Reader) bool {
	br := bufio.NewReader(r)
	hdr := make([]byte, 27)
	for {
		if _, err := io.ReadFull(br, hdr); err != nil || string(hdr[:4]) != "OggS" {
			return false
		}
		if hdr[5]&0x02 == 0 {
			return true
		}
		segs := make([]byte, hdr[26])
		if _, err := io.ReadFull(br, segs); err != nil {
			return false
		}
		n := 0
		for _, s := range segs {
			n += int(s)
		}
		packet := make([]byte, n)
		if _, err := io.ReadFull(br, packet); err != nil {
			return false
		}
		if !soundStream(packet) {
			return false
		}
	}
}

// soundStream tells an Ogg stream of sound, or the skeleton that only
// describes the others, by its first packet.
func soundStream(packet []byte) bool {
	for _, magic := range []string{"\x01vorbis", "OpusHead", "\x7fFLAC", "Speex   ", "fishead\x00"} {
		if bytes.HasPrefix(packet, []byte(magic)) {
			return true
		}
	}
	return false
}

// ffmpegProgram is the ffmpeg the app was set up with, else the one on the
// PATH.
func (s *Service) ffmpegProgram() (string, bool) {
	if p := media.Get().FFmpegPath(); p != "" {
		return p, true
	}
	return s.tools.find("ffmpeg")
}
