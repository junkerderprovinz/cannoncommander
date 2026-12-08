package meta

import (
	"bytes"
	"encoding/binary"
	"encoding/xml"
	"math"
	"strconv"
	"strings"
	"unicode/utf16"
)

// photoHead is how much of a picture is searched for its EXIF block and its
// XMP packet. Both sit near the start, behind at most a thumbnail and a
// colour profile.
const photoHead = 512 << 10

const (
	nsDC   = "http://purl.org/dc/elements/1.1/"
	nsXMP  = "http://ns.adobe.com/xap/1.0/"
	nsEXIF = "http://ns.adobe.com/exif/1.0/"
	nsRDF  = "http://www.w3.org/1999/02/22-rdf-syntax-ns#"
)

// The tags Explorer writes in UTF-16 when somebody fills in a picture's
// details, and the EXIF strings it shows where those are missing.
const (
	tagDescription = 0x010E
	tagSoftware    = 0x0131
	tagArtist      = 0x013B
	tagRating      = 0x4746
	tagCopyright   = 0x8298
	tagXPTitle     = 0x9C9B
	tagXPComment   = 0x9C9C
	tagXPAuthor    = 0x9C9D
	tagXPKeywords  = 0x9C9E
	tagXPSubject   = 0x9C9F
)

// describe fills the words a picture carries about itself, the way Explorer
// reads them: its own tags first, then XMP, then the plain EXIF strings.
// For the rating XMP comes first, and an XMP 0 outweighs the EXIF stars.
func describe(head []byte, p photo, rec Record) {
	tags, stars := ifd0(tiffIn(head))
	x := readXMP(head)
	rec["title"] = firstOf(tags[tagXPTitle], x.first(nsDC, "title"), tags[tagDescription])
	rec["subject"] = firstOf(tags[tagXPSubject], x.first(nsDC, "description"))
	rec["author"] = firstOf(tags[tagXPAuthor], x.joined(nsDC, "creator"), tags[tagArtist])
	rec["comment"] = firstOf(tags[tagXPComment], strings.TrimSpace(p.userComment), x.first(nsEXIF, "UserComment"))
	rec["copyright"] = firstOf(tags[tagCopyright], x.first(nsDC, "rights"))
	rec["keywords"] = firstOf(keywords(tags[tagXPKeywords]), x.joined(nsDC, "subject"))
	rec["app"] = firstOf(tags[tagSoftware], x.first(nsXMP, "CreatorTool"))
	if r, err := strconv.ParseFloat(x.first(nsXMP, "Rating"), 64); err == nil {
		stars = clampStars(math.Round(r))
	}
	if stars > 0 {
		rec["rating"] = float64(stars)
	}
}

func keywords(s string) string {
	var out []string
	for k := range strings.SplitSeq(s, ";") {
		if k = strings.TrimSpace(k); k != "" {
			out = append(out, k)
		}
	}
	return strings.Join(out, "; ")
}

// tiffIn finds the EXIF block of a JPEG, PNG, WebP or HEIC picture, or
// the picture itself where it is a TIFF, as raw camera files are.
func tiffIn(head []byte) []byte {
	if bytes.HasPrefix(head, []byte("II*\x00")) || bytes.HasPrefix(head, []byte("MM\x00*")) {
		return head
	}
	if i := bytes.Index(head, []byte("Exif\x00\x00")); i >= 0 {
		return head[i+6:]
	}
	if i := bytes.Index(head, []byte("eXIf")); i >= 0 {
		return head[i+4:]
	}
	return nil
}

// ifd0 reads the text entries of a TIFF block's first directory and the
// stars Windows keeps beside them.
func ifd0(b []byte) (map[uint16]string, int) {
	if len(b) < 8 {
		return nil, 0
	}
	var bo binary.ByteOrder = binary.LittleEndian
	switch string(b[:4]) {
	case "II*\x00":
	case "MM\x00*":
		bo = binary.BigEndian
	default:
		return nil, 0
	}
	at := int(bo.Uint32(b[4:]))
	if at < 8 || at > len(b)-2 {
		return nil, 0
	}
	out := map[uint16]string{}
	stars := 0
	for i := range int(bo.Uint16(b[at:])) {
		e := at + 2 + 12*i
		if e > len(b)-12 {
			break
		}
		tag, typ, count := bo.Uint16(b[e:]), bo.Uint16(b[e+2:]), int(bo.Uint32(b[e+4:]))
		if tag == tagRating && typ == 3 {
			stars = clampStars(float64(bo.Uint16(b[e+8:])))
			continue
		}
		xp := typ == 1 && tag >= tagXPTitle && tag <= tagXPSubject
		if typ != 2 && !xp {
			continue
		}
		v := b[e+8 : e+12]
		if count > 4 {
			off := int(bo.Uint32(b[e+8:]))
			if off < 0 || count > len(b) || off > len(b)-count {
				continue
			}
			v = b[off : off+count]
		}
		v = v[:min(count, len(v))]
		if xp {
			out[tag] = utf16Text(v)
		} else {
			out[tag] = strings.TrimSpace(strings.TrimRight(string(v), "\x00"))
		}
	}
	return out, stars
}

// utf16Text reads the little-endian UTF-16 Windows writes into its XP
// tags, whatever byte order the rest of the block has.
func utf16Text(b []byte) string {
	units := make([]uint16, 0, len(b)/2)
	for i := 0; i+1 < len(b); i += 2 {
		u := binary.LittleEndian.Uint16(b[i:])
		if u == 0 {
			break
		}
		units = append(units, u)
	}
	return strings.TrimSpace(string(utf16.Decode(units)))
}

// xmpValues are the properties of an XMP packet, each with its values in
// the order the packet lists them.
type xmpValues map[xml.Name][]string

func (x xmpValues) first(space, local string) string {
	if v := x[xml.Name{Space: space, Local: local}]; len(v) > 0 {
		return v[0]
	}
	return ""
}

func (x xmpValues) joined(space, local string) string {
	return strings.Join(x[xml.Name{Space: space, Local: local}], "; ")
}

// readXMP reads the properties of the XMP packet in head. A property is
// written either as an attribute of rdf:Description or as an element in
// it, whose text may stand in rdf:li items of a list.
func readXMP(head []byte) xmpValues {
	start := bytes.Index(head, []byte("<x:xmpmeta"))
	if start < 0 {
		return nil
	}
	end := bytes.Index(head[start:], []byte("</x:xmpmeta>"))
	if end < 0 {
		return nil
	}
	out := xmpValues{}
	description := xml.Name{Space: nsRDF, Local: "Description"}
	var stack []xml.Name
	var prop xml.Name
	var text strings.Builder
	keep := func() {
		if s := strings.TrimSpace(text.String()); s != "" {
			out[prop] = append(out[prop], s)
		}
		text.Reset()
	}
	d := xml.NewDecoder(bytes.NewReader(head[start : start+end+len("</x:xmpmeta>")]))
	for {
		tok, err := d.Token()
		if err != nil {
			return out
		}
		switch t := tok.(type) {
		case xml.StartElement:
			if t.Name == description {
				for _, a := range t.Attr {
					if a.Name.Space != nsRDF && a.Name.Space != "xmlns" && a.Name.Space != "" {
						out[a.Name] = append(out[a.Name], strings.TrimSpace(a.Value))
					}
				}
			} else if len(stack) > 0 && stack[len(stack)-1] == description {
				prop = t.Name
				text.Reset()
			}
			stack = append(stack, t.Name)
		case xml.CharData:
			if prop.Local != "" {
				text.Write(t)
			}
		case xml.EndElement:
			if prop.Local != "" && (t.Name == prop || t.Name == xml.Name{Space: nsRDF, Local: "li"}) {
				keep()
			}
			if t.Name == prop {
				prop = xml.Name{}
			}
			if len(stack) > 0 {
				stack = stack[:len(stack)-1]
			}
		}
	}
}
