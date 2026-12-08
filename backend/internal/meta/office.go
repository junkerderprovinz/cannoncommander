package meta

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/xml"
	"io"
	"math"
	"os"
	"path"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// oleMagic starts a compound file. An Office file in that shape instead of
// a zip is one that was saved with a password.
var oleMagic = []byte{0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1}

type ooxmlCore struct {
	Title          string `xml:"title"`
	Subject        string `xml:"subject"`
	Creator        string `xml:"creator"`
	LastModifiedBy string `xml:"lastModifiedBy"`
	Category       string `xml:"category"`
	Keywords       string `xml:"keywords"`
	Description    string `xml:"description"`
	Language       string `xml:"language"`
	Revision       string `xml:"revision"`
	Created        string `xml:"created"`
	Modified       string `xml:"modified"`
	LastPrinted    string `xml:"lastPrinted"`
}

type ooxmlApp struct {
	Application string `xml:"Application"`
	Pages       int64  `xml:"Pages"`
	Slides      int64  `xml:"Slides"`
	Words       int64  `xml:"Words"`
	Company     string `xml:"Company"`
	Manager     string `xml:"Manager"`
	Template    string `xml:"Template"`
	// TotalTime counts minutes.
	TotalTime int64 `xml:"TotalTime"`
}

type odfMeta struct {
	Meta struct {
		Generator      string   `xml:"generator"`
		Title          string   `xml:"title"`
		Subject        string   `xml:"subject"`
		InitialCreator string   `xml:"initial-creator"`
		Creator        string   `xml:"creator"`
		Keywords       []string `xml:"keyword"`
		Description    string   `xml:"description"`
		Language       string   `xml:"language"`
		Created        string   `xml:"creation-date"`
		Date           string   `xml:"date"`
		Printed        string   `xml:"print-date"`
		Editing        string   `xml:"editing-duration"`
		Cycles         int64    `xml:"editing-cycles"`
		Template       struct {
			Href  string `xml:"href,attr"`
			Title string `xml:"title,attr"`
		} `xml:"template"`
		Statistic struct {
			Pages int64 `xml:"page-count,attr"`
			Words int64 `xml:"word-count,attr"`
		} `xml:"document-statistic"`
	} `xml:"meta"`
}

// maxXML caps one XML part, the parts read here are a few kilobytes.
const maxXML = 4 << 20

func readOffice(_ context.Context, _ *Service, f File, rec Record) error {
	fh, err := os.Open(f.Real)
	if err != nil {
		return err
	}
	defer fh.Close()
	head := make([]byte, len(oleMagic))
	if _, err := io.ReadFull(fh, head); err != nil {
		return err
	}
	if bytes.Equal(head, oleMagic) {
		rec["encrypted"] = true
		return nil
	}
	zr, err := zip.NewReader(fh, f.Size)
	if err != nil {
		return err
	}
	parts := map[string]*zip.File{}
	for _, zf := range zr.File {
		parts[zf.Name] = zf
	}
	if p := parts["meta.xml"]; p != nil {
		var m odfMeta
		if err := decodePart(p, &m); err != nil {
			return err
		}
		rec["doctitle"] = strings.TrimSpace(m.Meta.Title)
		rec["subject"] = strings.TrimSpace(m.Meta.Subject)
		rec["author"] = strings.TrimSpace(m.Meta.InitialCreator)
		rec["lastauthor"] = strings.TrimSpace(m.Meta.Creator)
		if rec["author"] == "" {
			rec["author"] = rec["lastauthor"]
		}
		rec["app"] = generator(m.Meta.Generator)
		if n := m.Meta.Statistic.Pages; n > 0 {
			rec["pages"] = n
		}
		if n := m.Meta.Statistic.Words; n > 0 {
			rec["words"] = n
		}
		var keywords []string
		for _, k := range m.Meta.Keywords {
			if k = strings.TrimSpace(k); k != "" {
				keywords = append(keywords, k)
			}
		}
		rec["keywords"] = strings.Join(keywords, "; ")
		rec["comment"] = strings.TrimSpace(m.Meta.Description)
		rec["language"] = strings.TrimSpace(m.Meta.Language)
		putStamp(rec, "contentcreated", m.Meta.Created)
		putStamp(rec, "lastsaved", m.Meta.Date)
		putStamp(rec, "printed", m.Meta.Printed)
		if d := isoDuration(m.Meta.Editing); d > 0 {
			rec["edittime"] = d
		}
		if m.Meta.Cycles > 0 {
			rec["revision"] = m.Meta.Cycles
		}
		if href := m.Meta.Template.Href; href != "" {
			rec["template"] = firstOf(strings.TrimSpace(m.Meta.Template.Title), path.Base(href))
		}
		rec["encrypted"] = false
		if mf := parts["META-INF/manifest.xml"]; mf != nil {
			if raw, err := readPart(mf); err == nil && bytes.Contains(raw, []byte("encryption-data")) {
				rec["encrypted"] = true
			}
		}
		return nil
	}
	if p := parts["docProps/core.xml"]; p != nil {
		var c ooxmlCore
		if err := decodePart(p, &c); err == nil {
			rec["doctitle"] = strings.TrimSpace(c.Title)
			rec["subject"] = strings.TrimSpace(c.Subject)
			rec["author"] = strings.TrimSpace(c.Creator)
			rec["lastauthor"] = strings.TrimSpace(c.LastModifiedBy)
			rec["categories"] = strings.TrimSpace(c.Category)
			rec["keywords"] = strings.TrimSpace(c.Keywords)
			rec["comment"] = strings.TrimSpace(c.Description)
			rec["language"] = strings.TrimSpace(c.Language)
			if n, _ := strconv.ParseInt(strings.TrimSpace(c.Revision), 10, 64); n > 0 {
				rec["revision"] = n
			}
			putStamp(rec, "contentcreated", c.Created)
			putStamp(rec, "lastsaved", c.Modified)
			putStamp(rec, "printed", c.LastPrinted)
		}
	}
	if p := parts["docProps/app.xml"]; p != nil {
		var a ooxmlApp
		if err := decodePart(p, &a); err == nil {
			rec["app"] = generator(a.Application)
			if n := max(a.Pages, a.Slides); n > 0 {
				rec["pages"] = n
			}
			if a.Words > 0 {
				rec["words"] = a.Words
			}
			if a.Slides > 0 {
				rec["slides"] = a.Slides
			}
			if a.TotalTime > 0 {
				rec["edittime"] = a.TotalTime * 60
			}
			rec["company"] = strings.TrimSpace(a.Company)
			rec["manager"] = strings.TrimSpace(a.Manager)
			rec["template"] = strings.TrimSpace(a.Template)
		}
	}
	rec["encrypted"] = false
	return nil
}

func readPart(zf *zip.File) ([]byte, error) {
	rc, err := zf.Open()
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	return io.ReadAll(io.LimitReader(rc, maxXML))
}

func decodePart(zf *zip.File, v any) error {
	raw, err := readPart(zf)
	if err != nil {
		return err
	}
	return xml.Unmarshal(raw, v)
}

func putStamp(rec Record, field, s string) {
	if ms := stamp(s); ms != 0 {
		rec[field] = ms
	}
}

// stamp reads the times Office writes in UTC and the ones LibreOffice
// writes without a zone, which mean the clock of the computer.
func stamp(s string) int64 {
	s = strings.TrimSpace(s)
	if t, err := time.Parse(time.RFC3339Nano, s); err == nil {
		return t.UnixMilli()
	}
	if t, err := time.ParseInLocation("2006-01-02T15:04:05.999999999", s, time.Local); err == nil {
		return t.UnixMilli()
	}
	return 0
}

var isoSpan = regexp.MustCompile(`^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:[.,]\d+)?)S)?)?$`)

// isoDuration reads the seconds of an ISO 8601 span such as PT1H2M3S.
func isoDuration(s string) int64 {
	m := isoSpan.FindStringSubmatch(strings.ToUpper(strings.TrimSpace(s)))
	if m == nil {
		return 0
	}
	var total float64
	for i, scale := range []float64{86400, 3600, 60, 1} {
		v, _ := strconv.ParseFloat(strings.Replace(m[i+1], ",", ".", 1), 64)
		total += v * scale
	}
	return int64(math.Round(total))
}

// generator shortens what LibreOffice writes about itself, such as
// "LibreOffice/7.6.4.1$Linux_X86_64 LibreOffice_project/...", to its name
// and version.
func generator(s string) string {
	s, _, _ = strings.Cut(strings.TrimSpace(s), "$")
	return strings.Replace(s, "/", " ", 1)
}
