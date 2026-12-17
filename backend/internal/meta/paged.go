package meta

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
)

// infoScript asks MuPDF for the page count, the document information and
// the size of one page in points. MuPDF decodes the PDF string encodings,
// which a hand-written parser would get wrong for half the files around.
const infoScript = `var D = typeof mupdf !== "undefined" ? mupdf.Document : Document;
var doc = D.openDocument(scriptArgs[0]);
var out = { locked: doc.needsPassword() };
if (!out.locked) {
	out.pages = doc.countPages();
	var n = Number(scriptArgs[1]) - 1;
	if (n >= 0 && n < out.pages) {
		var page = doc.loadPage(n);
		var b = page.getBounds ? page.getBounds() : page.bound();
		out.width = b[2] - b[0];
		out.height = b[3] - b[1];
	}
	out.title = doc.getMetaData("info:Title");
	out.author = doc.getMetaData("info:Author");
	out.subject = doc.getMetaData("info:Subject");
	out.creator = doc.getMetaData("info:Creator");
	out.producer = doc.getMetaData("info:Producer");
	out.keywords = doc.getMetaData("info:Keywords");
	out.created = doc.getMetaData("info:CreationDate");
	out.modified = doc.getMetaData("info:ModDate");
	out.encryption = doc.getMetaData("encryption");
}
print(JSON.stringify(out));
`

var scriptFile = sync.OnceValues(func() (string, error) {
	dir, err := os.MkdirTemp("", "cannoncommander-meta-")
	if err != nil {
		return "", err
	}
	p := filepath.Join(dir, "info.js")
	return p, os.WriteFile(p, []byte(infoScript), 0o600)
})

type docInfo struct {
	Locked     bool    `json:"locked"`
	Pages      int64   `json:"pages"`
	Title      string  `json:"title"`
	Author     string  `json:"author"`
	Subject    string  `json:"subject"`
	Creator    string  `json:"creator"`
	Producer   string  `json:"producer"`
	Keywords   string  `json:"keywords"`
	Created    string  `json:"created"`
	Modified   string  `json:"modified"`
	Encryption string  `json:"encryption"`
	Width      float64 `json:"width"`
	Height     float64 `json:"height"`
}

// docInfo tells about the document and the size of its page with the given
// number, counted from 1.
func (s *Service) docInfo(ctx context.Context, real string, page int) (docInfo, error) {
	var d docInfo
	mutool, ok := s.tools.find("mutool")
	if !ok {
		return d, errNoTool
	}
	script, err := scriptFile()
	if err != nil {
		return d, err
	}
	out, err := run(ctx, mutool, "run", script, real, strconv.Itoa(page))
	if err != nil && len(out) == 0 {
		return d, err
	}
	// MuPDF prints warnings about damaged files before the answer.
	text := strings.TrimSpace(string(out))
	if i := strings.LastIndexByte(text, '\n'); i >= 0 {
		text = text[i+1:]
	}
	if err := json.Unmarshal([]byte(text), &d); err != nil {
		return d, fmt.Errorf("mutool output: %w", err)
	}
	return d, nil
}

func readPaged(ctx context.Context, s *Service, f File, rec Record) error {
	d, err := s.docInfo(ctx, f.Real, 0)
	if err != nil {
		return err
	}
	rec["encrypted"] = d.Locked || (d.Encryption != "" && d.Encryption != "None")
	if d.Pages > 0 {
		rec["pages"] = d.Pages
	}
	rec["doctitle"] = strings.TrimSpace(d.Title)
	rec["author"] = strings.TrimSpace(d.Author)
	rec["subject"] = strings.TrimSpace(d.Subject)
	rec["app"] = strings.TrimSpace(d.Creator)
	if rec["app"] == "" {
		rec["app"] = strings.TrimSpace(d.Producer)
	}
	rec["keywords"] = strings.TrimSpace(d.Keywords)
	if ms := pdfDate(d.Created); ms != 0 {
		rec["contentcreated"] = ms
	}
	if ms := pdfDate(d.Modified); ms != 0 {
		rec["lastsaved"] = ms
	}
	return nil
}

// pdfDate reads a date of a PDF's information dictionary, D:YYYYMMDDHHmmSS
// followed by Z or an offset such as +01'00', where everything after the
// year may be left out. Without an offset it is the local time.
func pdfDate(s string) int64 {
	const layout = "20060102150405"
	s = strings.TrimPrefix(strings.TrimSpace(s), "D:")
	digits := len(s) - len(strings.TrimLeft(s, "0123456789"))
	if digits < 4 || digits > len(layout) || digits%2 != 0 {
		return 0
	}
	loc := time.Local
	if rest := strings.ReplaceAll(s[digits:], "'", ""); rest != "" && strings.ContainsRune("Z+-", rune(rest[0])) {
		hh, _ := strconv.Atoi(rest[min(1, len(rest)):min(3, len(rest))])
		mm, _ := strconv.Atoi(rest[min(3, len(rest)):min(5, len(rest))])
		offset := hh*3600 + mm*60
		if rest[0] == '-' {
			offset = -offset
		}
		loc = time.FixedZone("", offset)
	}
	t, err := time.ParseInLocation(layout[:digits], s[:digits], loc)
	if err != nil {
		return 0
	}
	return t.UnixMilli()
}
