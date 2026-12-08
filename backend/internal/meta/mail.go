package meta

import (
	"bufio"
	"context"
	"encoding/binary"
	"fmt"
	"io"
	"mime"
	"mime/multipart"
	"net/mail"
	"os"
	"strings"
	"time"

	"golang.org/x/net/html/charset"
)

func readMail(_ context.Context, _ *Service, f File, rec Record) error {
	fh, err := os.Open(f.Real)
	if err != nil {
		return err
	}
	defer fh.Close()
	if extOf(f.Path) == "msg" {
		return readMSG(fh, f.Size, rec)
	}
	return readEML(fh, rec)
}

// headerWords decodes the encoded words of mail headers, such as
// =?iso-8859-15?Q?J=FCrgen?=, in whatever character set they name.
var headerWords = &mime.WordDecoder{CharsetReader: charset.NewReaderLabel}

func readEML(r io.Reader, rec Record) error {
	m, err := mail.ReadMessage(bufio.NewReader(r))
	if err != nil {
		return err
	}
	h := m.Header
	rec["sender"] = people(h.Get("From"))
	rec["recipients"] = people(h.Get("To"))
	rec["cc"] = people(h.Get("Cc"))
	if s, err := headerWords.DecodeHeader(h.Get("Subject")); err == nil {
		rec["subject"] = strings.TrimSpace(s)
	}
	if t, err := h.Date(); err == nil {
		rec["sent"] = t.UnixMilli()
	}
	// The topmost Received line is the last server's, the one that handed
	// the mail over, and its date follows the last semicolon.
	if got := h["Received"]; len(got) > 0 {
		if i := strings.LastIndexByte(got[0], ';'); i >= 0 {
			if t, err := mail.ParseDate(strings.TrimSpace(got[0][i+1:])); err == nil {
				rec["received"] = t.UnixMilli()
			}
		}
	}
	rec["importance"] = importance(h)
	rec["attachments"] = int64(attachments(h.Get("Content-Type"), m.Body, 0))
	return nil
}

// people names the senders or recipients of a header by name, or by
// address where they have none.
func people(s string) string {
	if strings.TrimSpace(s) == "" {
		return ""
	}
	list, err := (&mail.AddressParser{WordDecoder: headerWords}).ParseList(s)
	if err != nil {
		if d, err := headerWords.DecodeHeader(s); err == nil {
			s = d
		}
		return strings.TrimSpace(s)
	}
	names := make([]string, len(list))
	for i, a := range list {
		names[i] = firstOf(strings.TrimSpace(a.Name), a.Address)
	}
	return strings.Join(names, "; ")
}

func importance(h mail.Header) string {
	switch strings.ToLower(strings.TrimSpace(h.Get("Importance"))) {
	case "high":
		return "high"
	case "low":
		return "low"
	case "normal":
		return "normal"
	}
	if p := strings.TrimSpace(h.Get("X-Priority")); p != "" {
		switch p[0] {
		case '1', '2':
			return "high"
		case '3':
			return "normal"
		case '4', '5':
			return "low"
		}
	}
	return ""
}

// attachments counts the parts a mail program offers as attachments:
// those marked so, and parts with a file name that are not shown in the
// text.
func attachments(contentType string, body io.Reader, depth int) int {
	media, params, err := mime.ParseMediaType(contentType)
	if err != nil || !strings.HasPrefix(media, "multipart/") || params["boundary"] == "" || depth > 8 {
		return 0
	}
	n := 0
	mr := multipart.NewReader(body, params["boundary"])
	for {
		p, err := mr.NextRawPart()
		if err != nil {
			return n
		}
		ct := p.Header.Get("Content-Type")
		if strings.HasPrefix(strings.ToLower(ct), "multipart/") {
			n += attachments(ct, p, depth+1)
			continue
		}
		disposition, dp, _ := mime.ParseMediaType(p.Header.Get("Content-Disposition"))
		_, tp, _ := mime.ParseMediaType(ct)
		if disposition == "attachment" || disposition != "inline" && firstOf(dp["filename"], tp["name"]) != "" {
			n++
		}
	}
}

// The properties of an Outlook message that the columns show. Strings
// stand in streams of their own, named after the property and its type;
// times and numbers stand together in one stream of fixed records.
const (
	propSubject    = 0x0037
	propImportance = 0x0017
	propSent       = 0x0039
	propSenderName = 0x0C1A
	propSenderMail = 0x0C1F
	propCc         = 0x0E03
	propTo         = 0x0E04
	propDelivered  = 0x0E06
)

func readMSG(r io.ReaderAt, size int64, rec Record) error {
	c, err := openCompound(r, size)
	if err != nil {
		return err
	}
	kids := c.children(0)
	text := func(id uint16) string {
		if i, ok := kids[fmt.Sprintf("__substg1.0_%04X001F", id)]; ok {
			if b, err := c.read(i); err == nil {
				return utf16Text(b)
			}
		}
		if i, ok := kids[fmt.Sprintf("__substg1.0_%04X001E", id)]; ok {
			if b, err := c.read(i); err == nil {
				return strings.TrimSpace(strings.TrimRight(string(b), "\x00"))
			}
		}
		return ""
	}
	rec["subject"] = text(propSubject)
	rec["sender"] = firstOf(text(propSenderName), text(propSenderMail))
	rec["recipients"] = text(propTo)
	rec["cc"] = text(propCc)
	n := int64(0)
	for name := range kids {
		if strings.HasPrefix(name, "__attach_version1.0_#") {
			n++
		}
	}
	rec["attachments"] = n
	i, ok := kids["__properties_version1.0"]
	if !ok {
		return nil
	}
	props, err := c.read(i)
	if err != nil {
		return err
	}
	// The message's own stream starts with 32 bytes of counts, then one
	// record of 16 bytes per property: its tag, flags and value.
	for at := 32; at+16 <= len(props); at += 16 {
		tag := binary.LittleEndian.Uint32(props[at:])
		id, typ := uint16(tag>>16), uint16(tag)
		v := binary.LittleEndian.Uint64(props[at+8:])
		switch {
		case id == propSent && typ == 0x0040:
			rec["sent"] = fileTime(v)
		case id == propDelivered && typ == 0x0040:
			rec["received"] = fileTime(v)
		case id == propImportance && typ == 0x0003:
			rec["importance"] = map[uint32]string{0: "low", 1: "normal", 2: "high"}[uint32(v)]
		}
	}
	return nil
}

// fileTime turns the hundreds of nanoseconds since 1601 Windows counts in
// into milliseconds since 1970.
func fileTime(v uint64) int64 {
	return time.Date(1601, 1, 1, 0, 0, 0, 0, time.UTC).UnixMilli() + int64(v/10000)
}
