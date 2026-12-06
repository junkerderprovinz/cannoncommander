package ffmpeg

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	goffmpeg "github.com/gtsteffaniak/go-ffmpeg"
)

// Play is how a browser gets to see a video.
type Play string

const (
	// PlayDirect sends the file as it is.
	PlayDirect Play = "direct"
	// PlayRemux copies the video into fragmented MP4 and encodes the sound
	// only when it is no AAC.
	PlayRemux Play = "remux"
	// PlayTranscode encodes the video to H.264 and the sound to AAC.
	PlayTranscode Play = "transcode"
)

// ErrNoEncoder means this ffmpeg has no H.264 encoder that transcoding can use.
var ErrNoEncoder = errors.New("ffmpeg has no H.264 encoder")

// Media is what ffprobe tells about a video, as far as playing it goes.
type Media struct {
	// Format is ffprobe's format_name, such as "mov,mp4,m4a,3gp,3g2,mj2".
	Format string
	// Ext is the lower case extension, which tells WebM from Matroska.
	Ext      string
	Video    string
	PixFmt   string
	Audio    string
	Duration float64
}

func (m Media) mp4() bool      { return strings.Contains(m.Format, "mp4") }
func (m Media) matroska() bool { return strings.HasPrefix(m.Format, "matroska") }

// PlayFor says how a browser plays m. hevc tells whether the browser decodes
// HEVC, which depends on the system and its graphics card.
func PlayFor(m Media, hevc bool) Play {
	video := browserVideo(m, hevc)
	switch {
	case m.mp4() && video && slices.Contains([]string{"", "aac", "mp3", "opus"}, m.Audio):
		return PlayDirect
	case m.Ext == ".webm" && slices.Contains([]string{"vp8", "vp9", "av1"}, m.Video) && slices.Contains([]string{"", "vorbis", "opus"}, m.Audio):
		return PlayDirect
	case video && (m.mp4() || m.matroska()):
		return PlayRemux
	}
	return PlayTranscode
}

// browserVideo reports whether a browser decodes the video of m inside MP4.
// Browsers decode H.264 in 8 bit 4:2:0 only.
func browserVideo(m Media, hevc bool) bool {
	switch m.Video {
	case "h264":
		return m.PixFmt == "yuv420p" || m.PixFmt == "yuvj420p"
	case "hevc":
		return hevc && (m.PixFmt == "yuv420p" || m.PixFmt == "yuv420p10le")
	}
	return false
}

// h264Encoders are the encoders transcoding takes, best first. LGPL builds
// such as the desktop app's lack libx264 but bring OpenH264 and the
// encoders of the system.
var h264Encoders = []string{"libx264", "libopenh264", "h264_mf", "h264_videotoolbox"}

var encoderOptions = map[string][]string{
	"libx264": {"-preset", "veryfast", "-crf", "23"},
}

// pickEncoder takes the best of h264Encoders from the output of ffmpeg
// -encoders.
func pickEncoder(list string) string {
	have := map[string]bool{}
	for line := range strings.Lines(list) {
		if f := strings.Fields(line); len(f) >= 2 && strings.HasPrefix(f[0], "V") {
			have[f[1]] = true
		}
	}
	for _, name := range h264Encoders {
		if have[name] {
			return name
		}
	}
	return ""
}

// streamArgs returns the arguments that make ffmpeg write file from start
// seconds on to its standard output as fragmented MP4.
func streamArgs(file string, m Media, play Play, start float64, encoder string) []string {
	args := []string{"-hide_banner", "-nostdin", "-nostats", "-loglevel", "error"}
	if start > 0 {
		args = append(args, "-ss", strconv.FormatFloat(start, 'f', 3, 64))
	}
	args = append(args, "-i", file, "-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn")
	if play == PlayRemux {
		args = append(args, "-c:v", "copy")
		if m.Video == "hevc" {
			args = append(args, "-tag:v", "hvc1")
		}
	} else {
		// A preview needs no more than 1080 lines, and 4:2:0 needs even sizes.
		args = append(args, "-vf", "scale=-2:'min(1080,trunc(ih/2)*2)'", "-pix_fmt", "yuv420p", "-c:v", encoder)
		opts, ok := encoderOptions[encoder]
		if !ok {
			opts = []string{"-b:v", "4M"}
		}
		args = append(args, opts...)
	}
	if play == PlayRemux && m.Audio == "aac" {
		args = append(args, "-c:a", "copy")
	} else {
		args = append(args, "-c:a", "aac", "-ac", "2", "-b:a", "160k")
	}
	return append(args,
		"-movflags", "frag_keyframe+empty_moov+default_base_moof",
		"-frag_duration", "1000000",
		"-f", "mp4", "pipe:1")
}

// Media probes the video at file.
func (s *Service) Media(ctx context.Context, file string) (Media, error) {
	info, err := s.ProbeFile(ctx, file)
	if err != nil {
		return Media{}, err
	}
	return Media{
		Format:   info.FormatName,
		Ext:      strings.ToLower(filepath.Ext(file)),
		Video:    info.VideoCodec,
		PixFmt:   info.PixelFormat,
		Audio:    info.AudioCodec,
		Duration: info.Duration,
	}, nil
}

// H264Encoder names the encoder PlayTranscode uses, or "" when this ffmpeg
// has none.
func (s *Service) H264Encoder() string {
	s.encoderOnce.Do(func() {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if out, err := exec.CommandContext(ctx, s.FFmpegPath(), "-hide_banner", "-encoders").Output(); err == nil {
			s.encoder = pickEncoder(string(out))
		}
	})
	return s.encoder
}

// Stream writes file from start seconds on to w as fragmented MP4, played as
// play says. It holds a slot of the service while ffmpeg runs and ends
// ffmpeg when ctx ends.
func (s *Service) Stream(ctx context.Context, w io.Writer, file string, m Media, play Play, start float64) error {
	encoder, slot := "", goffmpeg.SlotDecode
	if play != PlayRemux {
		if encoder = s.H264Encoder(); encoder == "" {
			return ErrNoEncoder
		}
		slot = goffmpeg.SlotEncode
	}
	if err := s.inner.Acquire(ctx, slot); err != nil {
		return err
	}
	defer s.inner.Release(slot)

	cmd := exec.CommandContext(ctx, s.FFmpegPath(), streamArgs(file, m, play, start, encoder)...)
	var stderr bytes.Buffer
	cmd.Stdout, cmd.Stderr = w, &stderr
	cmd.WaitDelay = 2 * time.Second
	if err := cmd.Run(); err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return fmt.Errorf("ffmpeg: %w: %s", err, strings.TrimSpace(stderr.String()))
	}
	return nil
}
