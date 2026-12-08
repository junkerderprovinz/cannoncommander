package meta

import (
	"bytes"
	"encoding/binary"
	"image"
	"image/jpeg"
	"path/filepath"
	"testing"
)

func raw(tag, typ uint16, data []byte) ifdEntry {
	return ifdEntry{tag: tag, typ: typ, count: uint32(len(data)), data: data, next: -1}
}

// xp is one of the tags Explorer writes in UTF-16 for title, comment,
// author, keywords and subject.
func xp(tag uint16, s string) ifdEntry { return raw(tag, 1, utf16le(s+"\x00")) }

func srational(tag uint16, n, d int32) ifdEntry {
	b := make([]byte, 8)
	binary.LittleEndian.PutUint32(b, uint32(n))
	binary.LittleEndian.PutUint32(b[4:], uint32(d))
	return ifdEntry{tag: tag, typ: 10, count: 1, data: b, next: -1}
}

// tinyJPEG is a 16 x 8 JPEG with the given APP1 segments after its start.
func tinyJPEG(t *testing.T, segments ...[]byte) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := jpeg.Encode(&buf, image.NewGray(image.Rect(0, 0, 16, 8)), nil); err != nil {
		t.Fatal(err)
	}
	jpg := buf.Bytes()
	out := append([]byte{}, jpg[:2]...)
	for _, s := range segments {
		head := []byte{0xFF, 0xE1, 0, 0}
		binary.BigEndian.PutUint16(head[2:], uint16(len(s)+2))
		out = append(append(out, head...), s...)
	}
	return append(out, jpg[2:]...)
}

func exifSegment(tb tiffBuilder) []byte { return append([]byte("Exif\x00\x00"), tb.bytes()...) }

func xmpSegment(packet string) []byte {
	return append([]byte("http://ns.adobe.com/xap/1.0/\x00"), packet...)
}

var photoDetails = []string{
	"title", "subject", "author", "comment", "copyright", "keywords", "app", "rating", "exposurebias", "exposureprogram",
	"metering", "whitebalance", "focal35", "lensmake", "maxaperture", "distance", "lightsource", "exifversion",
}

func TestPhotosTellWhatExplorerShowsOfThem(t *testing.T) {
	s := newService(t)
	tb := tiffBuilder{ifds: [][]ifdEntry{
		{
			ascii(0x010E, "OLYMPUS DIGITAL CAMERA"), ascii(0x0110, "X100VI"), ascii(0x0131, "Darktable 4.8"),
			ascii(0x013B, "Anna Fotografin"), short(0x4746, 4), ascii(0x8298, "CC BY 4.0"), pointer(0x8769, 1),
			xp(0x9C9B, "Sonnenuntergang"), xp(0x9C9C, "Vom Balkon"), xp(0x9C9E, "Wien;Abend"), xp(0x9C9F, "Himmel"),
		},
		{
			raw(0x9000, 7, []byte("0232")), srational(0x9204, -2, 3), short(0x8822, 3), short(0x9207, 5),
			short(0x9208, 10), short(0xA403, 1), short(0xA405, 35), ascii(0xA433, "SIGMA"), rational(0x9205, 17, 10),
			rational(0x9206, 25, 10),
		},
	}}
	p := writeFile(t, filepath.Join(t.TempDir(), "DSCF0002.jpg"), tinyJPEG(t, exifSegment(tb)))
	expect(t, valuesOf(t, s, p, photoDetails...), Values{
		"title": "Sonnenuntergang", "subject": "Himmel", "author": "Anna Fotografin", "comment": "Vom Balkon",
		"copyright": "CC BY 4.0", "keywords": "Wien; Abend", "app": "Darktable 4.8", "rating": float64(4),
		"exposurebias": "-0.7 EV", "exposureprogram": "aperture", "metering": "pattern", "whitebalance": "manual",
		"focal35": "35 mm", "lensmake": "Sigma", "maxaperture": "f/1.8", "distance": "2.5 m", "lightsource": "cloudy",
		"exifversion": "2.32",
	})
}

func TestPhotosTellTheirXMPDetails(t *testing.T) {
	s := newService(t)
	packet := `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/"
 xmlns:exif="http://ns.adobe.com/exif/1.0/" xmp:Rating="5" xmp:CreatorTool="Adobe Lightroom">
<dc:title><rdf:Alt><rdf:li xml:lang="x-default">Hafen</rdf:li></rdf:Alt></dc:title>
<dc:description><rdf:Alt><rdf:li xml:lang="x-default">Boote am Morgen</rdf:li></rdf:Alt></dc:description>
<dc:creator><rdf:Seq><rdf:li>Ben</rdf:li><rdf:li>Carla</rdf:li></rdf:Seq></dc:creator>
<dc:rights><rdf:Alt><rdf:li xml:lang="x-default">Alle Rechte vorbehalten</rdf:li></rdf:Alt></dc:rights>
<dc:subject><rdf:Bag><rdf:li>Hafen</rdf:li><rdf:li>Boot</rdf:li></rdf:Bag></dc:subject>
<exif:UserComment><rdf:Alt><rdf:li xml:lang="x-default">Erster Versuch</rdf:li></rdf:Alt></exif:UserComment>
</rdf:Description></rdf:RDF></x:xmpmeta>
<?xpacket end="w"?>`
	p := writeFile(t, filepath.Join(t.TempDir(), "hafen.jpg"), tinyJPEG(t, xmpSegment(packet)))
	expect(t, valuesOf(t, s, p, photoDetails...), Values{
		"title": "Hafen", "subject": "Boote am Morgen", "author": "Ben; Carla", "comment": "Erster Versuch",
		"copyright": "Alle Rechte vorbehalten", "keywords": "Hafen; Boot", "app": "Adobe Lightroom", "rating": float64(5),
	})
}

func TestARejectedPhotoHasNoStars(t *testing.T) {
	s := newService(t)
	packet := `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
<rdf:Description xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:Rating>-1</xmp:Rating></rdf:Description></rdf:RDF></x:xmpmeta>`
	p := writeFile(t, filepath.Join(t.TempDir(), "weg.jpg"), tinyJPEG(t, xmpSegment(packet)))
	if v := valuesOf(t, s, p, "rating")["rating"]; v != nil {
		t.Errorf("rating = %#v", v)
	}
}
