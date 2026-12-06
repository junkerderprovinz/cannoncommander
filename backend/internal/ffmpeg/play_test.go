package ffmpeg

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	goffmpeg "github.com/gtsteffaniak/go-ffmpeg"
)

const mp4Format = "mov,mp4,m4a,3gp,3g2,mj2"

func TestPlayFor(t *testing.T) {
	tests := []struct {
		name string
		m    Media
		hevc bool
		want Play
	}{
		{"mp4 with h264 and aac", Media{Format: mp4Format, Ext: ".mp4", Video: "h264", PixFmt: "yuv420p", Audio: "aac"}, false, PlayDirect},
		{"mov with h264 and mp3", Media{Format: mp4Format, Ext: ".mov", Video: "h264", PixFmt: "yuvj420p", Audio: "mp3"}, false, PlayDirect},
		{"m4v with h264 and opus", Media{Format: mp4Format, Ext: ".m4v", Video: "h264", PixFmt: "yuv420p", Audio: "opus"}, false, PlayDirect},
		{"mp4 without sound", Media{Format: mp4Format, Ext: ".mp4", Video: "h264", PixFmt: "yuv420p"}, false, PlayDirect},
		{"mp4 with 10 bit h264", Media{Format: mp4Format, Ext: ".mp4", Video: "h264", PixFmt: "yuv420p10le", Audio: "aac"}, false, PlayTranscode},
		{"mp4 with h264 and ac3", Media{Format: mp4Format, Ext: ".mp4", Video: "h264", PixFmt: "yuv420p", Audio: "ac3"}, false, PlayRemux},
		{"mp4 with hevc the browser plays", Media{Format: mp4Format, Ext: ".mp4", Video: "hevc", PixFmt: "yuv420p10le", Audio: "aac"}, true, PlayDirect},
		{"mp4 with hevc the browser lacks", Media{Format: mp4Format, Ext: ".mp4", Video: "hevc", PixFmt: "yuv420p", Audio: "aac"}, false, PlayTranscode},
		{"mp4 with mpeg-4 part 2", Media{Format: mp4Format, Ext: ".mp4", Video: "mpeg4", PixFmt: "yuv420p", Audio: "aac"}, false, PlayTranscode},
		{"webm with vp9 and opus", Media{Format: "matroska,webm", Ext: ".webm", Video: "vp9", PixFmt: "yuv420p", Audio: "opus"}, false, PlayDirect},
		{"webm with vp8 and vorbis", Media{Format: "matroska,webm", Ext: ".webm", Video: "vp8", PixFmt: "yuv420p", Audio: "vorbis"}, false, PlayDirect},
		{"webm with av1", Media{Format: "matroska,webm", Ext: ".webm", Video: "av1", PixFmt: "yuv420p10le", Audio: "opus"}, false, PlayDirect},
		{"webm with aac", Media{Format: "matroska,webm", Ext: ".webm", Video: "vp9", PixFmt: "yuv420p", Audio: "aac"}, false, PlayTranscode},
		{"mkv with h264 and aac", Media{Format: "matroska,webm", Ext: ".mkv", Video: "h264", PixFmt: "yuv420p", Audio: "aac"}, false, PlayRemux},
		{"mkv with h264 and dts", Media{Format: "matroska,webm", Ext: ".mkv", Video: "h264", PixFmt: "yuv420p", Audio: "dts"}, false, PlayRemux},
		{"mkv with vp9", Media{Format: "matroska,webm", Ext: ".mkv", Video: "vp9", PixFmt: "yuv420p", Audio: "opus"}, false, PlayTranscode},
		{"mkv with hevc the browser plays", Media{Format: "matroska,webm", Ext: ".mkv", Video: "hevc", PixFmt: "yuv420p", Audio: "eac3"}, true, PlayRemux},
		{"mkv with hevc the browser lacks", Media{Format: "matroska,webm", Ext: ".mkv", Video: "hevc", PixFmt: "yuv420p", Audio: "aac"}, false, PlayTranscode},
		{"avi with msmpeg4v2 and mp3", Media{Format: "avi", Ext: ".avi", Video: "msmpeg4v2", PixFmt: "yuv420p", Audio: "mp3"}, false, PlayTranscode},
		{"avi with h264", Media{Format: "avi", Ext: ".avi", Video: "h264", PixFmt: "yuv420p", Audio: "mp3"}, false, PlayTranscode},
		{"avi with xvid", Media{Format: "avi", Ext: ".avi", Video: "mpeg4", PixFmt: "yuv420p", Audio: "mp3"}, false, PlayTranscode},
		{"wmv", Media{Format: "asf", Ext: ".wmv", Video: "wmv3", PixFmt: "yuv420p", Audio: "wmav2"}, false, PlayTranscode},
		{"flv", Media{Format: "flv", Ext: ".flv", Video: "flv1", PixFmt: "yuv420p", Audio: "mp3"}, false, PlayTranscode},
		{"mpeg-2", Media{Format: "mpeg", Ext: ".mpg", Video: "mpeg2video", PixFmt: "yuv420p", Audio: "mp2"}, false, PlayTranscode},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := PlayFor(tt.m, tt.hevc); got != tt.want {
				t.Fatalf("PlayFor() = %s, want %s", got, tt.want)
			}
		})
	}
}

// after returns what follows flag in args, or "" when flag is missing.
func after(args []string, flag string) string {
	i := slices.Index(args, flag)
	if i < 0 || i+1 >= len(args) {
		return ""
	}
	return args[i+1]
}

func TestStreamArgsSeekTheInputToTheStart(t *testing.T) {
	m := Media{Format: "avi", Video: "msmpeg4v2", Audio: "mp3"}
	args := streamArgs("/films/old.avi", m, PlayTranscode, 83.25, "libx264")
	ss, in := slices.Index(args, "-ss"), slices.Index(args, "-i")
	if ss < 0 || ss > in {
		t.Fatalf("-ss missing or after -i: %q", args)
	}
	if got := after(args, "-ss"); got != "83.250" {
		t.Fatalf("-ss %s, want 83.250", got)
	}
	if got := after(args, "-i"); got != "/films/old.avi" {
		t.Fatalf("-i %s", got)
	}
	if slices.Contains(streamArgs("/films/old.avi", m, PlayTranscode, 0, "libx264"), "-ss") {
		t.Fatal("-ss for a stream from the beginning")
	}
}

func TestStreamArgsWriteFragmentedMP4(t *testing.T) {
	args := streamArgs("/a.avi", Media{Video: "mpeg4", Audio: "mp3"}, PlayTranscode, 0, "libx264")
	if got := after(args, "-movflags"); got != "frag_keyframe+empty_moov+default_base_moof" {
		t.Fatalf("-movflags %s", got)
	}
	if after(args, "-f") != "mp4" || args[len(args)-1] != "pipe:1" {
		t.Fatalf("not mp4 on standard output: %q", args)
	}
	if !slices.Contains(args, "-nostdin") {
		t.Fatal("ffmpeg would read the console")
	}
}

func TestStreamArgsTranscode(t *testing.T) {
	args := streamArgs("/a.avi", Media{Video: "msmpeg4v2", Audio: "mp3"}, PlayTranscode, 0, "libx264")
	if after(args, "-c:v") != "libx264" || after(args, "-preset") != "veryfast" {
		t.Fatalf("not a fast libx264 encode: %q", args)
	}
	if after(args, "-pix_fmt") != "yuv420p" {
		t.Fatalf("no 4:2:0 output: %q", args)
	}
	if after(args, "-c:a") != "aac" {
		t.Fatalf("sound not encoded to aac: %q", args)
	}
	if after(args, "-map") != "0:v:0" || !slices.Contains(args, "0:a:0?") {
		t.Fatalf("not the first video and sound stream: %q", args)
	}
}

func TestStreamArgsTranscodeWithOpenH264(t *testing.T) {
	args := streamArgs("/a.avi", Media{Video: "wmv3", Audio: "wmav2"}, PlayTranscode, 0, "libopenh264")
	if after(args, "-c:v") != "libopenh264" || slices.Contains(args, "-preset") {
		t.Fatalf("libx264 options for openh264: %q", args)
	}
	if after(args, "-b:v") == "" {
		t.Fatalf("no bit rate for openh264: %q", args)
	}
}

func TestStreamArgsRemuxCopiesTheVideo(t *testing.T) {
	args := streamArgs("/a.mkv", Media{Format: "matroska,webm", Video: "h264", Audio: "aac"}, PlayRemux, 10, "")
	if after(args, "-c:v") != "copy" || after(args, "-c:a") != "copy" {
		t.Fatalf("remux re-encodes: %q", args)
	}
	if slices.Contains(args, "-vf") || slices.Contains(args, "-preset") {
		t.Fatalf("encoder options on a copy: %q", args)
	}
	args = streamArgs("/a.mkv", Media{Format: "matroska,webm", Video: "h264", Audio: "dts"}, PlayRemux, 0, "")
	if after(args, "-c:v") != "copy" || after(args, "-c:a") != "aac" {
		t.Fatalf("dts not encoded to aac: %q", args)
	}
	args = streamArgs("/a.mkv", Media{Format: "matroska,webm", Video: "hevc", Audio: "aac"}, PlayRemux, 0, "")
	if after(args, "-tag:v") != "hvc1" {
		t.Fatalf("hevc without the hvc1 tag browsers want: %q", args)
	}
}

const encoderList = ` Encoders:
 V..... = Video
 A..... = Audio
 ------
 V....D libopenh264          OpenH264 H.264 / AVC / MPEG-4 AVC / MPEG-4 part 10 (codec h264)
 V....D h264_mf              H264 via MediaFoundation (codec h264)
 V....D h264_nvenc           NVIDIA NVENC H.264 encoder (codec h264)
 A....D aac                  AAC (Advanced Audio Coding)
`

func TestPickEncoder(t *testing.T) {
	if got := pickEncoder(encoderList); got != "libopenh264" {
		t.Fatalf("pickEncoder() = %q, want libopenh264", got)
	}
	withX264 := strings.Replace(encoderList, " ------\n", " ------\n V....D libx264              libx264 H.264 (codec h264)\n", 1)
	if got := pickEncoder(withX264); got != "libx264" {
		t.Fatalf("pickEncoder() = %q, want libx264", got)
	}
	if got := pickEncoder(" ------\n A....D aac   AAC\n V....D h264_nvenc  NVENC\n"); got != "" {
		t.Fatalf("pickEncoder() = %q for a build without a software encoder", got)
	}
}

var shared struct {
	once sync.Once
	svc  *Service
	err  error
}

// testService starts the service once for every test that streams, because
// its look at the encoders takes half a minute on some computers.
func testService(t *testing.T) *Service {
	t.Helper()
	requireFFmpegBinaries(t)
	shared.once.Do(func() {
		ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
		defer cancel()
		shared.err = Initialize(ctx, InitOptions{
			Concurrency: goffmpeg.Concurrency{MaxProbe: 2, MaxDecode: 2, MaxEncode: 1},
			CacheDir:    os.TempDir(),
			SkipHWTests: true,
		})
		shared.svc = Get()
		global.Store(nil)
	})
	if shared.err != nil {
		t.Fatalf("Initialize() error = %v", shared.err)
	}
	return shared.svc
}

func generate(t *testing.T, name string, codecs ...string) string {
	t.Helper()
	out := filepath.Join(t.TempDir(), name)
	args := append([]string{"-hide_banner", "-loglevel", "error",
		"-f", "lavfi", "-i", "testsrc=size=320x240:rate=25:duration=4",
		"-f", "lavfi", "-i", "sine=frequency=440:duration=4"}, codecs...)
	if err := exec.Command("ffmpeg", append(args, "-y", out)...).Run(); err != nil {
		t.Skipf("could not generate %s: %v", name, err)
	}
	return out
}

type probed struct {
	Streams []struct {
		CodecType string `json:"codec_type"`
		CodecName string `json:"codec_name"`
	} `json:"streams"`
	Format struct {
		FormatName string `json:"format_name"`
	} `json:"format"`
}

func probeBytes(t *testing.T, data []byte) probed {
	t.Helper()
	file := filepath.Join(t.TempDir(), "out.mp4")
	if err := os.WriteFile(file, data, 0o644); err != nil {
		t.Fatal(err)
	}
	out, err := exec.Command("ffprobe", "-v", "error", "-print_format", "json", "-show_streams", "-show_format", file).Output()
	if err != nil {
		t.Fatalf("ffprobe of the stream: %v", err)
	}
	var p probed
	if err := json.Unmarshal(out, &p); err != nil {
		t.Fatal(err)
	}
	return p
}

func codecs(p probed) map[string]string {
	got := map[string]string{}
	for _, s := range p.Streams {
		got[s.CodecType] = s.CodecName
	}
	return got
}

func TestStreamTranscodesAnOldAVI(t *testing.T) {
	svc := testService(t)
	avi := generate(t, "old.avi", "-c:v", "msmpeg4v2", "-c:a", "libmp3lame")
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()

	m, err := svc.Media(ctx, avi)
	if err != nil {
		t.Fatal(err)
	}
	if m.Video != "msmpeg4v2" || m.Audio != "mp3" || m.Duration < 3.9 {
		t.Fatalf("Media() = %+v", m)
	}
	if got := PlayFor(m, false); got != PlayTranscode {
		t.Fatalf("PlayFor() = %s", got)
	}
	var out bytes.Buffer
	if err := svc.Stream(ctx, &out, avi, m, PlayTranscode, 1.5); err != nil {
		t.Fatal(err)
	}
	if !bytes.Contains(out.Bytes(), []byte("moof")) {
		t.Fatal("the stream has no movie fragments")
	}
	p := probeBytes(t, out.Bytes())
	if !strings.Contains(p.Format.FormatName, "mp4") {
		t.Fatalf("format %s", p.Format.FormatName)
	}
	if c := codecs(p); c["video"] != "h264" || c["audio"] != "aac" {
		t.Fatalf("codecs %v", c)
	}
}

func TestStreamRemuxesMatroskaWithoutEncoding(t *testing.T) {
	svc := testService(t)
	mkv := generate(t, "film.mkv", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac")
	ctx, cancel := context.WithTimeout(context.Background(), time.Minute)
	defer cancel()

	m, err := svc.Media(ctx, mkv)
	if err != nil {
		t.Fatal(err)
	}
	if got := PlayFor(m, false); got != PlayRemux {
		t.Fatalf("PlayFor() = %s for %+v", got, m)
	}
	var out bytes.Buffer
	if err := svc.Stream(ctx, &out, mkv, m, PlayRemux, 0); err != nil {
		t.Fatal(err)
	}
	if c := codecs(probeBytes(t, out.Bytes())); c["video"] != "h264" || c["audio"] != "aac" {
		t.Fatalf("codecs %v", c)
	}
}

func TestStreamEndsFFmpegWithItsContext(t *testing.T) {
	svc := testService(t)
	avi := generate(t, "old.avi", "-c:v", "msmpeg4v2", "-c:a", "libmp3lame")
	m, err := svc.Media(context.Background(), avi)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- svc.Stream(ctx, blockingWriter{ctx}, avi, m, PlayTranscode, 0) }()
	time.Sleep(200 * time.Millisecond)
	cancel()
	select {
	case <-done:
	case <-time.After(10 * time.Second):
		t.Fatal("Stream still runs after its context ended")
	}
	// The slot is free again, so the next stream starts.
	ctx2, cancel2 := context.WithTimeout(context.Background(), time.Minute)
	defer cancel2()
	if err := svc.Stream(ctx2, &bytes.Buffer{}, avi, m, PlayTranscode, 3); err != nil {
		t.Fatal(err)
	}
}

// blockingWriter stands for a client that stopped reading.
type blockingWriter struct{ ctx context.Context }

func (b blockingWriter) Write(p []byte) (int, error) {
	<-b.ctx.Done()
	return 0, b.ctx.Err()
}
