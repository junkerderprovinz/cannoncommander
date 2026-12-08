package meta

import (
	"bufio"
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"testing"
	"time"

	audiotag "github.com/dhowden/tag"
)

const wmp = "Windows Media Player 9 Series"

// mpegAudio stands in for the audio behind a tag, which a rating must leave
// as it is.
var mpegAudio = bytes.Repeat([]byte{0xFF, 0xFB, 0x90, 0x64, 0x00, 0x0F, 0xF0, 0x55}, 64)

func give(t *testing.T, s *Service, p string, stars float64) {
	t.Helper()
	if err := s.Rate(context.Background(), fileOf(t, p), stars); err != nil {
		t.Fatal(err)
	}
}

func contents(t *testing.T, p string) []byte {
	t.Helper()
	b, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

func ratingOf(t *testing.T, s *Service, p string) any {
	t.Helper()
	return valuesOf(t, s, p, "rating")["rating"]
}

func explorerPOPM(b byte) []byte { return frame("POPM", append([]byte(wmp+"\x00"), b)) }

// pictureData is a cover the way FLAC blocks and Ogg comments carry it.
func pictureData(t *testing.T) []byte {
	t.Helper()
	img := photoJPEG(t)
	out := binary.BigEndian.AppendUint32(nil, 3)
	out = binary.BigEndian.AppendUint32(out, 10)
	out = append(out, "image/jpeg"...)
	out = binary.BigEndian.AppendUint32(out, 0)
	for _, v := range []uint32{64, 48, 24, 0, uint32(len(img))} {
		out = binary.BigEndian.AppendUint32(out, v)
	}
	return append(out, img...)
}

// id3v24 is an ID3v2.4 tag, whose frame sizes are synchsafe like the tag's.
func id3v24(frames ...[]byte) []byte {
	tag := id3(frames...)
	tag[3] = 4
	return tag
}

func frame4(id string, data []byte) []byte {
	n := len(data)
	return append([]byte{id[0], id[1], id[2], id[3], byte(n >> 21 & 0x7f), byte(n >> 14 & 0x7f), byte(n >> 7 & 0x7f), byte(n & 0x7f), 0, 0}, data...)
}

func TestRatingAnMP3WritesThePopularimeterOfExplorer(t *testing.T) {
	s := newService(t)
	dir := t.TempDir()
	for stars, b := range map[float64]byte{1: 1, 2: 64, 3: 128, 4: 196, 5: 255} {
		p := writeFile(t, filepath.Join(dir, fmt.Sprintf("%g.mp3", stars)), append(id3(title("a")), mpegAudio...))
		give(t, s, p, stars)
		if got := contents(t, p); !bytes.Contains(got, explorerPOPM(b)) {
			t.Errorf("%g stars: no POPM frame with %d in % x", stars, b, got[:64])
		}
		if got := ratingOf(t, s, p); got != stars {
			t.Errorf("%g stars read back as %#v", stars, got)
		}
	}
}

func TestHalfStarsOnAnMP3TakeTheValuesOfMusicBee(t *testing.T) {
	s := newService(t)
	dir := t.TempDir()
	for stars, b := range map[float64]byte{0.5: 13, 1.5: 54, 2.5: 118, 3.5: 186, 4.5: 242} {
		p := writeFile(t, filepath.Join(dir, fmt.Sprintf("%g.mp3", stars)), append(id3(title("a")), mpegAudio...))
		give(t, s, p, stars)
		if got := contents(t, p); !bytes.Contains(got, explorerPOPM(b)) {
			t.Errorf("%g stars: no POPM frame with %d in % x", stars, b, got[:64])
		}
		if got := ratingOf(t, s, p); got != stars {
			t.Errorf("%g stars read back as %#v", stars, got)
		}
		if got := ratingOf(t, s, p); got != stars {
			t.Errorf("%g stars came out of the cache as %#v", stars, got)
		}
	}
}

func TestRatingAnMP3KeepsItsOtherFramesAndTheAudio(t *testing.T) {
	s := newService(t)
	art := frame("APIC", []byte("\x00image/png\x00\x03\x00\x89PNG\r\n\x1a\nbild"))
	comment := frame("COMM", []byte("\x00deu\x00sch\xf6n"))
	p := writeFile(t, filepath.Join(t.TempDir(), "lied.mp3"), append(id3(title("Lied"), art, comment), mpegAudio...))
	for _, stars := range []float64{2, 5, 0} {
		give(t, s, p, stars)
		got := contents(t, p)
		if got[3] != 3 {
			t.Fatalf("%g stars: the tag became version 2.%d", stars, got[3])
		}
		for _, f := range [][]byte{title("Lied"), art, comment} {
			if !bytes.Contains(got, f) {
				t.Errorf("%g stars: lost frame %q", stars, f[:4])
			}
		}
		if !bytes.HasSuffix(got, mpegAudio) {
			t.Errorf("%g stars: the audio changed", stars)
		}
	}
	if bytes.Contains(contents(t, p), []byte(wmp)) {
		t.Error("removing the rating left Explorer's POPM frame behind")
	}
	if v := ratingOf(t, s, p); v != nil {
		t.Errorf("rating after removing = %#v", v)
	}
	if got := valuesOf(t, s, p, "title")["title"]; got != "Lied" {
		t.Errorf("title = %#v", got)
	}
}

func TestRatingAnMP3KeepsAVersion4Tag(t *testing.T) {
	s := newService(t)
	artist := frame4("TPE1", append([]byte{3}, bytes.Repeat([]byte("x"), 300)...))
	p := writeFile(t, filepath.Join(t.TempDir(), "lied.mp3"), append(id3v24(frame4("TIT2", []byte("\x03Lied")), artist), mpegAudio...))
	give(t, s, p, 4)
	got := contents(t, p)
	if got[3] != 4 || !bytes.Contains(got, artist) || !bytes.HasSuffix(got, mpegAudio) {
		t.Fatalf("the tag did not stay a whole version 2.4 tag: % x", got[:32])
	}
	if !bytes.Contains(got, frame4("POPM", []byte(wmp+"\x00\xc4"))) {
		t.Error("no POPM frame with a synchsafe size")
	}
	if v := ratingOf(t, s, p); v != float64(4) {
		t.Errorf("rating = %#v", v)
	}
}

func TestRatingAnMP3WithoutATagGivesItOne(t *testing.T) {
	s := newService(t)
	p := writeFile(t, filepath.Join(t.TempDir(), "lied.mp3"), mpegAudio)
	give(t, s, p, 3)
	got := contents(t, p)
	if !bytes.HasPrefix(got, []byte("ID3\x03\x00")) || !bytes.HasSuffix(got, mpegAudio) {
		t.Fatalf("got % x", got[:16])
	}
	if v := ratingOf(t, s, p); v != float64(3) {
		t.Errorf("rating = %#v", v)
	}
}

func TestExplorersRatingOutranksOtherPlayers(t *testing.T) {
	s := newService(t)
	other := popm("no@email", 242)
	p := writeFile(t, filepath.Join(t.TempDir(), "lied.mp3"), append(id3(title("a"), other), mpegAudio...))
	give(t, s, p, 2)
	if !bytes.Contains(contents(t, p), other) {
		t.Error("the other player's POPM frame changed")
	}
	if v := ratingOf(t, s, p); v != float64(2) {
		t.Errorf("rating = %#v, want Explorer's 2", v)
	}
}

func TestRemovingARatingThatIsNotThereLeavesTheFileAlone(t *testing.T) {
	s := newService(t)
	body := append(id3(title("a")), mpegAudio...)
	p := writeFile(t, filepath.Join(t.TempDir(), "lied.mp3"), body)
	old := time.Now().Add(-time.Hour).Truncate(time.Second)
	if err := os.Chtimes(p, old, old); err != nil {
		t.Fatal(err)
	}
	give(t, s, p, 0)
	info, err := os.Stat(p)
	if err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(contents(t, p), body) || !info.ModTime().Equal(old) {
		t.Error("the file was written")
	}
}

func TestANewRatingShowsEvenWithinTheSameSecond(t *testing.T) {
	s := newService(t)
	p := writeFile(t, filepath.Join(t.TempDir(), "lied.mp3"), append(id3(title("a")), mpegAudio...))
	give(t, s, p, 3)
	if v := ratingOf(t, s, p); v != float64(3) {
		t.Fatalf("rating = %#v", v)
	}
	first, err := os.Stat(p)
	if err != nil {
		t.Fatal(err)
	}
	give(t, s, p, 4)
	if err := os.Chtimes(p, first.ModTime(), first.ModTime()); err != nil {
		t.Fatal(err)
	}
	if v := ratingOf(t, s, p); v != float64(4) {
		t.Errorf("rating = %#v, want the new 4 rather than the cached 3", v)
	}
}

func TestOnlySongsAndJPEGPhotosTakeARating(t *testing.T) {
	s := newService(t)
	dir := t.TempDir()
	for _, name := range []string{"lied.wav", "bild.png", "notes.txt"} {
		p := writeFile(t, filepath.Join(dir, name), []byte("data"))
		if err := s.Rate(context.Background(), fileOf(t, p), 3); !errors.Is(err, ErrNotRateable) {
			t.Errorf("%s: err = %v", name, err)
		}
	}
}

func flacBlock(typ byte, data []byte) []byte {
	n := len(data)
	return append([]byte{typ, byte(n >> 16), byte(n >> 8), byte(n)}, data...)
}

func vorbisComment(comments ...string) []byte {
	return flac(comments...)[8:]
}

// flacAudio stands in for the frames behind the metadata.
var flacAudio = bytes.Repeat([]byte{0xFF, 0xF8, 0x69, 0x08, 0x00, 0x12}, 64)

// flacFile is a FLAC file of the given blocks, the last of them marked as
// such, and some audio.
func flacFile(blocks ...[]byte) []byte {
	out := []byte("fLaC")
	for i, b := range blocks {
		b = slices.Clone(b)
		if i == len(blocks)-1 {
			b[0] |= 0x80
		}
		out = append(out, b...)
	}
	return append(out, flacAudio...)
}

func TestRatingAFLACWritesRatingOutOfAHundred(t *testing.T) {
	s := newService(t)
	info := flacBlock(0, bytes.Repeat([]byte{7}, 34))
	picture := flacBlock(6, pictureData(t))
	padding := flacBlock(1, make([]byte, 64))
	p := writeFile(t, filepath.Join(t.TempDir(), "lied.flac"), flacFile(info, flacBlock(4, vorbisComment("TITLE=Lied", "rating=2", "FMPS_RATING=0.4")), picture, padding))
	for _, c := range []struct {
		stars      float64
		want, fmps string
	}{{1, "20", "0.2"}, {4, "80", "0.8"}, {4.5, "90", "0.9"}, {0.5, "10", "0.1"}, {5, "100", "1"}} {
		give(t, s, p, c.stars)
		got := contents(t, p)
		if !bytes.Contains(got, []byte("RATING="+c.want)) || bytes.Contains(got, []byte("rating=2")) {
			t.Errorf("%g stars: comments are %q", c.stars, got[42:120])
		}
		if !bytes.Contains(got, []byte("FMPS_RATING="+c.fmps)) {
			t.Errorf("%g stars: FMPS_RATING was not kept in step", c.stars)
		}
		if !bytes.HasPrefix(got, append([]byte("fLaC"), info...)) || !bytes.Contains(got, picture[1:]) || !bytes.HasSuffix(got, flacAudio) {
			t.Errorf("%g stars: lost a block or the audio", c.stars)
		}
		if v := ratingOf(t, s, p); v != c.stars {
			t.Errorf("%g stars read back as %#v", c.stars, v)
		}
	}
	give(t, s, p, 0)
	got := contents(t, p)
	if bytes.Contains(bytes.ToUpper(got), []byte("RATING=")) || !bytes.Contains(got, []byte("TITLE=Lied")) {
		t.Errorf("after removing: %q", got[42:120])
	}
	if v := ratingOf(t, s, p); v != nil {
		t.Errorf("rating after removing = %#v", v)
	}
}

func TestRatingAFLACWithoutCommentsGivesItSome(t *testing.T) {
	s := newService(t)
	tag := id3(title("vorne"))
	info := flacBlock(0, bytes.Repeat([]byte{7}, 34))
	p := writeFile(t, filepath.Join(t.TempDir(), "lied.flac"), append(slices.Clone(tag), flacFile(info)...))
	give(t, s, p, 3)
	got := contents(t, p)
	if !bytes.HasPrefix(got, []byte("ID3")) || !bytes.Contains(got, title("vorne")) || !bytes.HasSuffix(got, flacAudio) {
		t.Fatalf("got %q", got[:40])
	}
	if !bytes.Contains(got, []byte("RATING=60")) {
		t.Error("no RATING comment")
	}
	if v := ratingOf(t, s, p); v != float64(3) {
		t.Errorf("rating = %#v", v)
	}
}

// app1 is a JPEG APP1 segment around payload.
func app1(payload []byte) []byte {
	return append([]byte{0xFF, 0xE1, byte((len(payload) + 2) >> 8), byte(len(payload) + 2)}, payload...)
}

// withXMP puts an XMP packet right behind the start of a JPEG.
func withXMP(jpg []byte, packet string) []byte {
	out := slices.Clone(jpg[:2])
	out = append(out, app1(append([]byte("http://ns.adobe.com/xap/1.0/\x00"), packet...))...)
	return append(out, jpg[2:]...)
}

// explorerXMP is the packet Windows writes when a photo gets stars.
func explorerXMP(stars, percent int) string {
	return fmt.Sprintf(`<?xpacket begin='`+string(rune(0xfeff))+`' id='W5M0MpCehiHzreSzNTczkc9d'?>`+
		`<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">`+
		`<rdf:Description rdf:about="uuid:faf5bdd5-ba3d-11da-ad31-d33d75182f1b" xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:Rating>%d</xmp:Rating></rdf:Description>`+
		`<rdf:Description rdf:about="uuid:faf5bdd5-ba3d-11da-ad31-d33d75182f1b" xmlns:MicrosoftPhoto="http://ns.microsoft.com/photo/1.0/"><MicrosoftPhoto:Rating>%d</MicrosoftPhoto:Rating></rdf:Description>`+
		`</rdf:RDF></x:xmpmeta>`+"\n"+`<?xpacket end='w'?>`, stars, percent)
}

// exifJPEG is a small JPEG whose EXIF block has the given IFD0 entries.
func exifJPEG(t *testing.T, ifd0 ...ifdEntry) []byte {
	t.Helper()
	jpg := photoJPEG(t)
	start := 4 + int(binary.BigEndian.Uint16(jpg[4:]))
	tb := tiffBuilder{ifds: [][]ifdEntry{ifd0}}
	out := slices.Clone(jpg[:2])
	out = append(out, app1(append([]byte("Exif\x00\x00"), tb.bytes()...))...)
	return append(out, jpg[start:]...)
}

// scan is where the compressed picture of a JPEG starts.
func scan(t *testing.T, jpg []byte) []byte {
	t.Helper()
	i := bytes.Index(jpg, []byte{0xFF, 0xDA})
	if i < 0 {
		t.Fatal("no SOS marker")
	}
	return jpg[i:]
}

func TestRatingAJPEGAddsXMPAndLeavesExifAlone(t *testing.T) {
	s := newService(t)
	orig := photoJPEG(t)
	exif := orig[2 : 4+int(binary.BigEndian.Uint16(orig[4:]))]
	p := writeFile(t, filepath.Join(t.TempDir(), "DSCF0001.jpg"), orig)
	give(t, s, p, 3)
	got := contents(t, p)
	if !bytes.Contains(got, exif) {
		t.Error("the EXIF segment changed")
	}
	if !bytes.Equal(scan(t, got), scan(t, orig)) {
		t.Error("the picture changed")
	}
	if !bytes.Contains(got, []byte("http://ns.adobe.com/xap/1.0/\x00")) {
		t.Error("no XMP segment")
	}
	expect(t, valuesOf(t, s, p, "rating", "camera", "dimensions"), Values{"rating": float64(3), "camera": "X100VI", "dimensions": "64 × 48"})
}

func TestRatingAJPEGChangesTheRatingExplorerWrote(t *testing.T) {
	s := newService(t)
	p := writeFile(t, filepath.Join(t.TempDir(), "bild.jpg"), withXMP(photoJPEG(t), explorerXMP(4, 75)))
	give(t, s, p, 5)
	got := contents(t, p)
	if !bytes.Contains(got, []byte("<xmp:Rating>5</xmp:Rating>")) || !bytes.Contains(got, []byte("<MicrosoftPhoto:Rating>99</MicrosoftPhoto:Rating>")) {
		t.Errorf("packet = %s", got[bytes.Index(got, []byte("<x:xmpmeta")):bytes.Index(got, []byte("</x:xmpmeta>"))])
	}
	if bytes.Count(got, []byte("http://ns.adobe.com/xap/1.0/\x00")) != 1 {
		t.Error("a second XMP segment appeared")
	}
	if v := ratingOf(t, s, p); v != float64(5) {
		t.Errorf("rating = %#v", v)
	}
	give(t, s, p, 0)
	got = contents(t, p)
	if !bytes.Contains(got, []byte("<xmp:Rating>0</xmp:Rating>")) || !bytes.Contains(got, []byte("<MicrosoftPhoto:Rating>0</MicrosoftPhoto:Rating>")) {
		t.Error("removing did not set both ratings to 0")
	}
	if v := ratingOf(t, s, p); v != nil {
		t.Errorf("rating after removing = %#v", v)
	}
}

func TestAPhotoTakesWholeStarsOnly(t *testing.T) {
	s := newService(t)
	p := writeFile(t, filepath.Join(t.TempDir(), "bild.jpg"), withXMP(photoJPEG(t), explorerXMP(4, 75)))
	before := contents(t, p)
	if err := s.Rate(context.Background(), fileOf(t, p), 3.5); !errors.Is(err, ErrHalfStar) {
		t.Errorf("err = %v", err)
	}
	if !bytes.Equal(contents(t, p), before) {
		t.Error("the photo changed")
	}
}

func TestRemovingAPhotosRatingOutweighsItsExif(t *testing.T) {
	s := newService(t)
	orig := exifJPEG(t, short(0x4746, 4))
	p := writeFile(t, filepath.Join(t.TempDir(), "bild.jpg"), orig)
	if v := ratingOf(t, s, p); v != float64(4) {
		t.Fatalf("rating from EXIF = %#v", v)
	}
	give(t, s, p, 0)
	got := contents(t, p)
	if !bytes.Contains(got, orig[2:4+int(binary.BigEndian.Uint16(orig[4:]))]) {
		t.Error("the EXIF segment changed")
	}
	if v := ratingOf(t, s, p); v != nil {
		t.Errorf("rating after removing = %#v", v)
	}
}

func TestPhotosTellTheirRating(t *testing.T) {
	s := newService(t)
	dir := t.TempDir()
	attr := `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:Rating="2"/></rdf:RDF></x:xmpmeta>`
	xap := `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:xap="http://ns.adobe.com/xap/1.0/"><xap:Rating>3</xap:Rating></rdf:Description></rdf:RDF></x:xmpmeta>`
	rejected := `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:Rating="-1"/></rdf:RDF></x:xmpmeta>`
	tiff := tiffBuilder{ifds: [][]ifdEntry{{short(0x0100, 8), short(0x0101, 8), short(0x4746, 5)}}}
	cases := []struct {
		name string
		body []byte
		want any
	}{
		{"exif.jpg", exifJPEG(t, short(0x4746, 4)), float64(4)},
		{"attribute.jpg", withXMP(photoJPEG(t), attr), float64(2)},
		{"xap.jpg", withXMP(photoJPEG(t), xap), float64(3)},
		{"explorer.jpg", withXMP(exifJPEG(t, short(0x4746, 1)), explorerXMP(4, 75)), float64(4)},
		{"rejected.jpg", withXMP(photoJPEG(t), rejected), nil},
		{"unrated.jpg", photoJPEG(t), nil},
		{"rated.tif", tiff.bytes(), float64(5)},
	}
	for _, c := range cases {
		if got := ratingOf(t, s, writeFile(t, filepath.Join(dir, c.name), c.body)); got != c.want {
			t.Errorf("%s: rating = %#v, want %#v", c.name, got, c.want)
		}
	}
}

func withFFmpeg(t *testing.T) string {
	t.Helper()
	p, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg not available")
	}
	return p
}

// encoded makes a short song with ffmpeg, or skips when this ffmpeg lacks
// the codec.
func encoded(t *testing.T, name, codec string, args ...string) string {
	t.Helper()
	ff := withFFmpeg(t)
	p := filepath.Join(t.TempDir(), name)
	cmd := append([]string{"-v", "error", "-nostdin", "-f", "lavfi", "-i", "sine=d=0.5", "-c:a", codec, "-metadata:s:a", "TITLE=Lied"}, args...)
	if out, err := exec.Command(ff, append(cmd, p)...).CombinedOutput(); err != nil {
		t.Skipf("ffmpeg can not encode %s: %s", codec, out)
	}
	return p
}

// audioHash is a checksum of the audio packets, which a rating must not
// touch.
func audioHash(t *testing.T, p string) string {
	t.Helper()
	out, err := exec.Command(withFFmpeg(t), "-v", "error", "-nostdin", "-i", p, "-map", "0:a", "-c", "copy", "-f", "streamhash", "-hash", "md5", "-").Output()
	if err != nil {
		t.Fatal(err)
	}
	return string(out)
}

func TestRatingAnOggSongGoesThroughFFmpeg(t *testing.T) {
	for _, c := range []struct{ name, codec string }{{"lied.ogg", "libvorbis"}, {"lied.opus", "libopus"}} {
		t.Run(c.name, func(t *testing.T) {
			s := newService(t)
			p := encoded(t, c.name, c.codec)
			before := audioHash(t, p)
			give(t, s, p, 4)
			expect(t, valuesOf(t, s, p, "rating", "title"), Values{"rating": float64(4), "title": "Lied"})
			if audioHash(t, p) != before {
				t.Error("the audio changed")
			}
			give(t, s, p, 0)
			if v := ratingOf(t, s, p); v != nil {
				t.Errorf("rating after removing = %#v", v)
			}
			if entries, _ := os.ReadDir(filepath.Dir(p)); len(entries) != 1 {
				t.Errorf("left behind: %v", entries)
			}
		})
	}
}

func TestAnOggSongWithACoverKeepsItsRating(t *testing.T) {
	s := newService(t)
	picture := base64.StdEncoding.EncodeToString(pictureData(t))
	p := encoded(t, "lied.ogg", "libvorbis", "-metadata:s:a", "METADATA_BLOCK_PICTURE="+picture)
	before := contents(t, p)
	if err := s.Rate(context.Background(), fileOf(t, p), 3); !errors.Is(err, ErrOggCover) {
		t.Errorf("err = %v", err)
	}
	if !bytes.Equal(contents(t, p), before) {
		t.Error("the file changed")
	}
}

func TestTheRatingRouteSaysWhichFilesKeptTheirRating(t *testing.T) {
	h, share := router(t)
	song := writeFile(t, filepath.Join(share, "musik", "lied.mp3"), append(id3(title("Lied")), mpegAudio...))
	rec := call(t, h, "jdp", http.MethodPost, "/fs/rating", rateRequest{
		Paths: []string{"/mnt/user/musik/lied.mp3", "/mnt/user/filme/notes.txt", "/mnt/user/gibts/nicht.mp3"},
		Stars: 4,
	})
	if rec.Code != http.StatusOK {
		t.Fatalf("status %d: %s", rec.Code, rec.Body)
	}
	var got rateResponse
	if err := json.NewDecoder(rec.Body).Decode(&got); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(got.Rated, []string{"/mnt/user/musik/lied.mp3"}) {
		t.Errorf("rated = %v", got.Rated)
	}
	codes := map[string]string{}
	for _, f := range got.Failed {
		codes[f.Path] = f.Code
	}
	if codes["/mnt/user/filme/notes.txt"] != "notRateable" || codes["/mnt/user/gibts/nicht.mp3"] != "notFound" || len(codes) != 2 {
		t.Errorf("failed = %+v", got.Failed)
	}
	if !bytes.Contains(contents(t, song), explorerPOPM(196)) {
		t.Error("the song has no rating")
	}

	rec = call(t, h, "gast", http.MethodPost, "/fs/rating", rateRequest{Paths: []string{"/mnt/user/musik/lied.mp3"}, Stars: 1})
	got = rateResponse{}
	if err := json.NewDecoder(rec.Body).Decode(&got); err != nil {
		t.Fatal(err)
	}
	if len(got.Failed) != 1 || got.Failed[0].Code != "denied" {
		t.Errorf("a guest without the right to change files: %+v", got)
	}
	if !bytes.Contains(contents(t, song), explorerPOPM(196)) {
		t.Error("the guest changed the rating")
	}

	for _, stars := range []float64{6, -0.5, 2.3} {
		if rec := call(t, h, "jdp", http.MethodPost, "/fs/rating", rateRequest{Paths: []string{"/mnt/user/musik/lied.mp3"}, Stars: stars}); rec.Code != http.StatusBadRequest {
			t.Errorf("%g stars: status %d", stars, rec.Code)
		}
	}
}

func TestTheRatingRouteTakesHalfStarsForSongsButNotForPhotos(t *testing.T) {
	h, share := router(t)
	song := writeFile(t, filepath.Join(share, "musik", "lied.mp3"), append(id3(title("Lied")), mpegAudio...))
	writeFile(t, filepath.Join(share, "musik", "bild.jpg"), photoJPEG(t))
	rec := call(t, h, "jdp", http.MethodPost, "/fs/rating", rateRequest{Paths: []string{"/mnt/user/musik/lied.mp3", "/mnt/user/musik/bild.jpg"}, Stars: 4.5})
	var got rateResponse
	if err := json.NewDecoder(rec.Body).Decode(&got); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(got.Rated, []string{"/mnt/user/musik/lied.mp3"}) {
		t.Errorf("rated = %v", got.Rated)
	}
	if len(got.Failed) != 1 || got.Failed[0].Code != "wholeStars" {
		t.Errorf("failed = %+v", got.Failed)
	}
	if !bytes.Contains(contents(t, song), explorerPOPM(242)) {
		t.Error("the song did not get four and a half stars")
	}
}

func TestRemovingAnMP3sRatingClearsWhatEveryPlayerWrote(t *testing.T) {
	s := newService(t)
	p := writeFile(t, filepath.Join(t.TempDir(), "lied.mp3"), append(id3(title("Lied"), explorerPOPM(196), popm("no@email", 242), txxx("RATING", "80"), txxx("FMPS_Rating", "0.8")), mpegAudio...))
	give(t, s, p, 0)
	if v := ratingOf(t, s, p); v != nil {
		t.Errorf("rating after removing = %#v", v)
	}
	got := contents(t, p)
	if !bytes.Contains(got, popm("no@email", 0)) {
		t.Error("the other player's POPM frame did not keep its address and play count")
	}
	if bytes.Contains(got, []byte(wmp)) || bytes.Contains(bytes.ToUpper(got), []byte("RATING")) {
		t.Error("a rating was left behind")
	}
	if !bytes.Contains(got, title("Lied")) || !bytes.HasSuffix(got, mpegAudio) {
		t.Error("lost the title or the audio")
	}
}

func TestRemovingARatingClearsAnUnsynchronisedFrameOfAVersion4Tag(t *testing.T) {
	s := newService(t)
	data := []byte("no@email\x00\xFF\x00\x00\x00\x00\x05")
	other := append([]byte{'P', 'O', 'P', 'M', 0, 0, 0, byte(len(data)), 0, 0x02}, data...)
	p := writeFile(t, filepath.Join(t.TempDir(), "lied.mp3"), append(id3v24(frame4("TIT2", []byte("\x03Lied")), other), mpegAudio...))
	if v := ratingOf(t, s, p); v != float64(5) {
		t.Fatalf("rating before = %#v", v)
	}
	give(t, s, p, 0)
	if v := ratingOf(t, s, p); v != nil {
		t.Errorf("rating after removing = %#v", v)
	}
	if got := contents(t, p); !bytes.Contains(got, []byte("no@email\x00\x00\x00\x00\x00\x05")) {
		t.Error("the play count of the other player changed")
	}
}

func TestRemovingAFLACsRatingClearsTheID3TagInFrontOfIt(t *testing.T) {
	s := newService(t)
	info := flacBlock(0, bytes.Repeat([]byte{7}, 34))
	p := writeFile(t, filepath.Join(t.TempDir(), "lied.flac"), append(id3(title("vorne"), popm("no@email", 196)), flacFile(info, flacBlock(4, vorbisComment("TITLE=Lied")))...))
	if v := ratingOf(t, s, p); v != float64(4) {
		t.Fatalf("rating before = %#v", v)
	}
	give(t, s, p, 0)
	if v := ratingOf(t, s, p); v != nil {
		t.Errorf("rating after removing = %#v", v)
	}
	if got := contents(t, p); !bytes.Contains(got, title("vorne")) || !bytes.HasSuffix(got, flacAudio) {
		t.Error("lost the title or the audio")
	}
}

func TestRatingAFLACWithAnID3TagInFrontReadsBack(t *testing.T) {
	s := newService(t)
	info := flacBlock(0, bytes.Repeat([]byte{7}, 34))
	p := writeFile(t, filepath.Join(t.TempDir(), "lied.flac"), append(id3(title("vorne")), flacFile(info, flacBlock(4, vorbisComment("TITLE=Lied")))...))
	give(t, s, p, 4)
	if v := ratingOf(t, s, p); v != float64(4) {
		t.Errorf("rating = %#v", v)
	}
	got := contents(t, p)
	if !bytes.Contains(got, title("vorne")) || !bytes.Contains(got, []byte("RATING=80")) || !bytes.HasSuffix(got, flacAudio) {
		t.Error("lost the title, the comment or the audio")
	}
}

// statOpen tells which file a path names now. Windows looks up the file of an
// os.Stat result only once it is compared.
func statOpen(t *testing.T, p string) os.FileInfo {
	t.Helper()
	f, err := os.Open(p)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		t.Fatal(err)
	}
	return info
}

func TestRatingAHardLinkedSongKeepsTheLink(t *testing.T) {
	s := newService(t)
	dir := t.TempDir()
	p := writeFile(t, filepath.Join(dir, "lied.mp3"), append(id3(title("a")), mpegAudio...))
	twin := filepath.Join(dir, "auch.mp3")
	if err := os.Link(p, twin); err != nil {
		t.Skip(err)
	}
	before := statOpen(t, p)
	give(t, s, p, 4)
	if !os.SameFile(before, statOpen(t, p)) {
		t.Error("the song became a new file")
	}
	if !bytes.Contains(contents(t, twin), explorerPOPM(196)) {
		t.Error("the other name of the song did not get the rating")
	}
}

func TestRatingThroughASymlinkRatesTheSongItPointsTo(t *testing.T) {
	s := newService(t)
	dir := t.TempDir()
	p := writeFile(t, filepath.Join(dir, "lied.mp3"), append(id3(title("a")), mpegAudio...))
	link := filepath.Join(dir, "link.mp3")
	if err := os.Symlink(p, link); err != nil {
		t.Skip(err)
	}
	give(t, s, link, 3)
	if info, err := os.Lstat(link); err != nil || info.Mode()&os.ModeSymlink == 0 {
		t.Errorf("the link became a file of its own: %v", err)
	}
	if !bytes.Contains(contents(t, p), explorerPOPM(128)) {
		t.Error("the song the link points to has no rating")
	}
}

// failHalfway stands in for a copy over the song that stops after a few
// bytes.
func failHalfway(t *testing.T) {
	t.Helper()
	was := overwrite
	overwrite = func(dst, _ *os.File) error {
		_, _ = dst.Write([]byte("kaputt"))
		return errors.New("the disk went away")
	}
	t.Cleanup(func() { overwrite = was })
}

func TestAFailedCopyKeepsTheRatedSongBesideTheOriginal(t *testing.T) {
	s := newService(t)
	dir := t.TempDir()
	p := writeFile(t, filepath.Join(dir, "lied.mp3"), append(id3(title("a")), mpegAudio...))
	give(t, s, p, 2)
	first, err := os.Stat(p)
	if err != nil {
		t.Fatal(err)
	}
	failHalfway(t)
	err = s.Rate(context.Background(), fileOf(t, p), 4)
	var torn *tornError
	if !errors.As(err, &torn) {
		t.Fatalf("err = %v", err)
	}
	if torn.copy != "lied (1).mp3" {
		t.Errorf("copy = %q", torn.copy)
	}
	saved := contents(t, filepath.Join(dir, torn.copy))
	if !bytes.Contains(saved, explorerPOPM(196)) || !bytes.HasSuffix(saved, mpegAudio) {
		t.Error("the copy is not the whole rated song")
	}
	if entries, _ := os.ReadDir(dir); len(entries) != 2 {
		t.Errorf("left behind: %v", entries)
	}
	if err := os.Chtimes(p, first.ModTime(), first.ModTime()); err != nil {
		t.Fatal(err)
	}
	if v := ratingOf(t, s, p); v == float64(2) {
		t.Error("the cache still holds the rating from before")
	}
}

func TestTheRatingRouteSaysWhereTheRatedCopyIsAfterAFailedCopy(t *testing.T) {
	h, share := router(t)
	writeFile(t, filepath.Join(share, "musik", "lied.mp3"), append(id3(title("Lied")), mpegAudio...))
	failHalfway(t)
	rec := call(t, h, "jdp", http.MethodPost, "/fs/rating", rateRequest{Paths: []string{"/mnt/user/musik/lied.mp3"}, Stars: 4})
	var got rateResponse
	if err := json.NewDecoder(rec.Body).Decode(&got); err != nil {
		t.Fatal(err)
	}
	if len(got.Failed) != 1 || got.Failed[0].Code != "mayBeDamaged" || got.Failed[0].Params["copy"] != "/mnt/user/musik/lied (1).mp3" {
		t.Errorf("failed = %+v", got.Failed)
	}
}

func TestRemovingTheRatingOfAnUnratedOggSongLeavesItAlone(t *testing.T) {
	s := newService(t)
	p := encoded(t, "lied.ogg", "libvorbis")
	before := contents(t, p)
	give(t, s, p, 0)
	if !bytes.Equal(contents(t, p), before) {
		t.Error("the file was written")
	}
}

func TestRatingAnOggSongKeepsItsEncoder(t *testing.T) {
	s := newService(t)
	p := encoded(t, "lied.ogg", "libvorbis", "-metadata:s:a", "ENCODER=Eigenbau 1.0")
	give(t, s, p, 3)
	fh, err := os.Open(p)
	if err != nil {
		t.Fatal(err)
	}
	defer fh.Close()
	m, err := audiotag.ReadFrom(fh)
	if err != nil {
		t.Fatal(err)
	}
	if got := m.Raw()["encoder"]; got != "Eigenbau 1.0" {
		t.Errorf("encoder = %#v", got)
	}
}

func TestAnOggFileWithVideoKeepsItsRating(t *testing.T) {
	s := newService(t)
	ff := withFFmpeg(t)
	p := filepath.Join(t.TempDir(), "film.ogg")
	if out, err := exec.Command(ff, "-v", "error", "-nostdin", "-f", "lavfi", "-i", "sine=d=0.5", "-f", "lavfi", "-i", "testsrc=d=0.5:s=64x48", "-c:a", "libvorbis", "-c:v", "libtheora", p).CombinedOutput(); err != nil {
		t.Skipf("ffmpeg can not encode Theora: %s", out)
	}
	before := contents(t, p)
	if err := s.Rate(context.Background(), fileOf(t, p), 3); !errors.Is(err, ErrNotRateable) {
		t.Errorf("err = %v", err)
	}
	if !bytes.Equal(contents(t, p), before) {
		t.Error("the file changed")
	}
}

func TestADamagedTagSizeDoesNotMakeTheRatingAllocateIt(t *testing.T) {
	body := append([]byte{'I', 'D', '3', 3, 0, 0, 0x7f, 0x7f, 0x7f, 0x7f}, mpegAudio...)
	var before, after runtime.MemStats
	runtime.ReadMemStats(&before)
	_, _, err := popmHead(bufio.NewReader(bytes.NewReader(body)), 3)
	runtime.ReadMemStats(&after)
	if err == nil {
		t.Error("a tag longer than the file was taken")
	}
	if n := after.TotalAlloc - before.TotalAlloc; n > 1<<20 {
		t.Errorf("allocated %d bytes for a file of %d", n, len(body))
	}
}

// tsSet reads the extensions of a Set constant in frontend/src/files/rating.ts.
func tsSet(t *testing.T, name string) []string {
	t.Helper()
	src, err := os.ReadFile("../../../frontend/src/files/rating.ts")
	if err != nil {
		t.Fatal(err)
	}
	m := regexp.MustCompile(`const ` + name + ` = new Set\(\[([^\]]*)\]\)`).FindSubmatch(src)
	if m == nil {
		t.Fatalf("no %s in rating.ts", name)
	}
	var out []string
	for _, q := range regexp.MustCompile(`'([^']+)'`).FindAllSubmatch(m[1], -1) {
		out = append(out, string(q[1]))
	}
	slices.Sort(out)
	return out
}

func TestTheInterfaceOffersStarsForEveryFormatTheServerRates(t *testing.T) {
	if shown, rated := tsSet(t, "RATEABLE"), slices.Sorted(maps.Keys(raters)); !slices.Equal(shown, rated) {
		t.Errorf("the interface offers stars for %v, the server rates %v", shown, rated)
	}
	if shown, whole := tsSet(t, "WHOLE_STARS"), slices.Sorted(maps.Keys(wholeStars)); !slices.Equal(shown, whole) {
		t.Errorf("the interface offers only whole stars for %v, the server for %v", shown, whole)
	}
}
