package meta

import (
	"path/filepath"
	"testing"
	"time"
)

var documentDetails = []string{
	"categories", "keywords", "comment", "company", "manager", "contentcreated", "lastsaved", "printed", "edittime", "slides",
	"revision", "language", "template",
}

func TestOfficeFilesTellWhatExplorerShowsOfThem(t *testing.T) {
	s := newService(t)
	dir := t.TempDir()
	pptx := zipOf(t, map[string]string{
		"ppt/presentation.xml": "<p:presentation/>",
		"docProps/core.xml": `<?xml version="1.0" encoding="UTF-8"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"
 xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>Quartal</dc:title><cp:category>Berichte</cp:category><cp:keywords>Umsatz; Q3</cp:keywords><dc:description>Entwurf</dc:description>
<dc:language>de-AT</dc:language><cp:revision>7</cp:revision><cp:lastPrinted>2026-10-01T08:00:00Z</cp:lastPrinted>
<dcterms:created xsi:type="dcterms:W3CDTF">2026-09-01T07:30:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">2026-10-02T16:45:00Z</dcterms:modified>
</cp:coreProperties>`,
		"docProps/app.xml": `<?xml version="1.0" encoding="UTF-8"?>
<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Template>Firmenvorlage</Template>
<TotalTime>95</TotalTime><Application>Microsoft Office PowerPoint</Application><Slides>14</Slides><Company>Braethoria</Company><Manager>Carla</Manager></Properties>`,
	})
	expect(t, valuesOf(t, s, writeFile(t, filepath.Join(dir, "quartal.pptx"), pptx), documentDetails...), Values{
		"categories": "Berichte", "keywords": "Umsatz; Q3", "comment": "Entwurf", "company": "Braethoria", "manager": "Carla",
		"contentcreated": time.Date(2026, 9, 1, 7, 30, 0, 0, time.UTC).UnixMilli(),
		"lastsaved":      time.Date(2026, 10, 2, 16, 45, 0, 0, time.UTC).UnixMilli(),
		"printed":        time.Date(2026, 10, 1, 8, 0, 0, 0, time.UTC).UnixMilli(),
		"edittime":       int64(95 * 60), "slides": int64(14), "revision": int64(7), "language": "de-AT", "template": "Firmenvorlage",
	})

	odt := zipOf(t, map[string]string{
		"mimetype": "application/vnd.oasis.opendocument.text",
		"meta.xml": `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0"
 xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:xlink="http://www.w3.org/1999/xlink">
<office:meta><dc:title>Brief</dc:title><meta:keyword>Miete</meta:keyword><meta:keyword>2026</meta:keyword><dc:description>Kopie</dc:description>
<meta:creation-date>2026-03-04T09:15:00.123456789</meta:creation-date><dc:date>2026-03-05T18:00:00</dc:date><meta:print-date>2026-03-06T07:00:00</meta:print-date>
<meta:editing-duration>PT1H2M3S</meta:editing-duration><meta:editing-cycles>3</meta:editing-cycles><dc:language>de-DE</dc:language>
<meta:template xlink:type="simple" xlink:href="../Vorlagen/Brief.ott" xlink:title="Geschäftsbrief"/></office:meta></office:document-meta>`,
	})
	expect(t, valuesOf(t, s, writeFile(t, filepath.Join(dir, "brief.odt"), odt), documentDetails...), Values{
		"keywords": "Miete; 2026", "comment": "Kopie",
		"contentcreated": time.Date(2026, 3, 4, 9, 15, 0, 123456789, time.Local).UnixMilli(),
		"lastsaved":      time.Date(2026, 3, 5, 18, 0, 0, 0, time.Local).UnixMilli(),
		"printed":        time.Date(2026, 3, 6, 7, 0, 0, 0, time.Local).UnixMilli(),
		"edittime":       int64(3723), "revision": int64(3), "language": "de-DE", "template": "Geschäftsbrief",
	})
}

func TestPDFDatesBecomeTimes(t *testing.T) {
	for in, want := range map[string]time.Time{
		"D:20260115103000+01'00'": time.Date(2026, 1, 15, 9, 30, 0, 0, time.UTC),
		"D:20260115103000Z":       time.Date(2026, 1, 15, 10, 30, 0, 0, time.UTC),
		"D:20260115103000-05'30":  time.Date(2026, 1, 15, 16, 0, 0, 0, time.UTC),
		"20260115":                time.Date(2026, 1, 15, 0, 0, 0, 0, time.Local),
		"D:2026":                  time.Date(2026, 1, 1, 0, 0, 0, 0, time.Local),
	} {
		if got := pdfDate(in); got != want.UnixMilli() {
			t.Errorf("%s = %v, want %v", in, time.UnixMilli(got), want)
		}
	}
	for _, bad := range []string{"gestern", "D:2026011510300012345", "D:20261"} {
		if got := pdfDate(bad); got != 0 {
			t.Errorf("%s = %d", bad, got)
		}
	}
}
