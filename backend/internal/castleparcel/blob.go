package castleparcel

import (
	"bytes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"

	"golang.org/x/crypto/chacha20poly1305"
)

const (
	defaultChunk  = 64 << 10
	prefixLen     = 5
	tagLen        = chacha20poly1305.Overhead
	maxSealed     = 16 << 20
	minHeaderPad  = 1024
	minContentPad = 4096
)

var errTooManyFiles = errors.New("castleparcel: too many files for one share")

// header is the sealed JSON header. The field order is the one the browser
// client writes.
type header struct {
	V     int        `json:"v"`
	Kind  string     `json:"kind"`
	Mode  string     `json:"mode"`
	KDF   *kdfParams `json:"kdf"`
	Chunk int        `json:"chunk"`
	Pad   string     `json:"pad"`
	Nonce string     `json:"nonce"`
	Size  int64      `json:"size"`
	Files []entry    `json:"files"`
}

type kdfParams struct {
	Alg string `json:"alg"`
	Ops int    `json:"ops"`
	Mem int    `json:"mem"`
}

type entry struct {
	Name string `json:"name"`
	Type string `json:"type"`
	Size int64  `json:"size"`
}

// blob is a format 4 container whose bytes are sealed from the files as they
// are read, so its exact length is known before any file is opened.
type blob struct {
	prefix    []byte
	aead      cipher.AEAD
	baseNonce []byte
	files     []File
	chunk     int64
	size      int64
	padded    int64
	n         int64
}

// sealFiles starts a share of files with a fresh link token. It returns the
// token for the link, the verifier for the server and the blob.
func sealFiles(files []File, password string) (token, verifier string, b *blob, err error) {
	mode := byte(modeLink)
	if password != "" {
		mode = modeLinkPassword
	}
	secret := newSecret()
	headerNonce := make([]byte, chacha20poly1305.NonceSizeX)
	baseNonce := make([]byte, chacha20poly1305.NonceSizeX)
	rand.Read(headerNonce)
	rand.Read(baseNonce)
	k := deriveKeys(mode, secret, password)
	if b, err = newBlob(k, files, defaultChunk, headerNonce, baseNonce); err != nil {
		return "", "", nil, err
	}
	return encodeToken(mode, secret), k.verifier, b, nil
}

func newBlob(k keys, files []File, chunk int, headerNonce, baseNonce []byte) (*blob, error) {
	h := header{
		V:     2,
		Kind:  "single",
		Mode:  "link",
		Chunk: chunk,
		Pad:   "padme",
		Nonce: base64.StdEncoding.EncodeToString(baseNonce),
		Files: make([]entry, len(files)),
	}
	if len(files) > 1 {
		h.Kind = "bundle"
	}
	if k.mode == modeLinkPassword {
		h.Mode = "link+password"
		h.KDF = &kdfParams{Alg: "argon2id13", Ops: argonOps, Mem: argonMem}
	}
	for i, f := range files {
		h.Files[i] = entry{Name: f.Name, Type: f.Type, Size: f.Size}
		h.Size += f.Size
	}

	// JSON.stringify leaves <, > and & alone, and so does this.
	var js bytes.Buffer
	enc := json.NewEncoder(&js)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(h); err != nil {
		return nil, err
	}
	raw := bytes.TrimSuffix(js.Bytes(), []byte("\n"))
	plain := make([]byte, padme(max(int64(4+len(raw)), minHeaderPad)))
	binary.BigEndian.PutUint32(plain, uint32(len(raw)))
	copy(plain[4:], raw)

	sealedLen := len(headerNonce) + len(plain) + tagLen
	if sealedLen > maxSealed {
		return nil, errTooManyFiles
	}
	prefix := make([]byte, prefixLen, prefixLen+sealedLen)
	prefix[0] = formatVersion
	binary.BigEndian.PutUint32(prefix[1:], uint32(sealedLen))
	prefix = append(prefix, headerNonce...)
	headerAEAD, _ := chacha20poly1305.NewX(k.header)
	prefix = headerAEAD.Seal(prefix, headerNonce, plain, prefix[:prefixLen])

	contentAEAD, _ := chacha20poly1305.NewX(k.content)
	b := &blob{
		prefix:    prefix,
		aead:      contentAEAD,
		baseNonce: baseNonce,
		files:     files,
		chunk:     int64(chunk),
		size:      h.Size,
		padded:    padme(max(h.Size, minContentPad)),
	}
	b.n = (b.padded + b.chunk - 1) / b.chunk
	return b, nil
}

func (b *blob) length() int64 {
	return int64(len(b.prefix)) + b.padded + b.n*tagLen
}

// open reads the blob from byte off on. A chunk depends only on the content
// key, the base nonce and its index, so a resumed upload sends the same bytes
// the broken one would have.
func (b *blob) open(off int64) io.ReadCloser {
	var head []byte
	var first, skip int64
	if off < int64(len(b.prefix)) {
		head = b.prefix[off:]
	} else {
		full := b.chunk + tagLen
		first, skip = (off-int64(len(b.prefix)))/full, (off-int64(len(b.prefix)))%full
	}
	s := &sealer{
		b:      b,
		plain:  b.plain(first * b.chunk),
		i:      first,
		skip:   skip,
		buf:    make([]byte, b.chunk),
		sealed: make([]byte, 0, b.chunk+tagLen),
	}
	return struct {
		io.Reader
		io.Closer
	}{io.MultiReader(bytes.NewReader(head), s), s.plain}
}

// sealer turns the plaintext into chunks, one at a time.
type sealer struct {
	b      *blob
	plain  *concat
	i      int64
	skip   int64
	buf    []byte
	sealed []byte
	out    []byte
}

func (s *sealer) Read(p []byte) (int, error) {
	for len(s.out) == 0 {
		if s.i == s.b.n {
			return 0, io.EOF
		}
		if err := s.next(); err != nil {
			return 0, err
		}
	}
	n := copy(p, s.out)
	s.out = s.out[n:]
	return n, nil
}

func (s *sealer) next() error {
	b := s.b
	start := s.i * b.chunk
	plain := s.buf[:min(b.chunk, b.padded-start)]
	real := min(int64(len(plain)), max(0, b.size-start))
	if _, err := io.ReadFull(s.plain, plain[:real]); err != nil {
		return err
	}
	if s.i == b.n-1 {
		if err := s.plain.end(); err != nil {
			return err
		}
	}
	clear(plain[real:])

	nonce := bytes.Clone(b.baseNonce)
	binary.BigEndian.PutUint64(nonce[16:], binary.BigEndian.Uint64(nonce[16:])^uint64(s.i))
	ad := binary.BigEndian.AppendUint64(make([]byte, 0, 9), uint64(s.i))
	if s.i == b.n-1 {
		ad = append(ad, 1)
	} else {
		ad = append(ad, 0)
	}
	s.out = b.aead.Seal(s.sealed[:0], nonce, plain, ad)[s.skip:]
	s.skip = 0
	s.i++
	return nil
}

// plain reads the files laid end to end from plaintext offset off on.
func (b *blob) plain(off int64) *concat {
	c := &concat{files: b.files}
	for c.next < len(c.files) && off > 0 && off >= c.files[c.next].Size {
		off -= c.files[c.next].Size
		c.next++
	}
	c.skip = off
	return c
}

// concat opens each file only when its bytes are due, so a large share never
// holds more than one file open.
type concat struct {
	files []File
	next  int
	skip  int64
	cur   io.ReadCloser
	name  string
	left  int64
}

func (c *concat) Read(p []byte) (int, error) {
	for c.left == 0 {
		if err := c.advance(); err != nil {
			return 0, err
		}
	}
	n, err := c.cur.Read(p[:min(int64(len(p)), c.left)])
	c.left -= int64(n)
	if err == io.EOF {
		if c.left > 0 {
			return n, fmt.Errorf("castleparcel: %s got shorter while it was read", c.name)
		}
		err = nil
	}
	return n, err
}

func (c *concat) advance() error {
	if c.cur != nil {
		// The header already holds the size, so a file that grew would arrive
		// cut short without a word.
		var one [1]byte
		n, _ := io.ReadFull(c.cur, one[:])
		c.cur.Close()
		c.cur = nil
		if n > 0 {
			return fmt.Errorf("castleparcel: %s grew while it was read", c.name)
		}
	}
	if c.next == len(c.files) {
		return io.EOF
	}
	f := c.files[c.next]
	c.next++
	r, err := f.Open()
	if err != nil {
		return err
	}
	if err := skipTo(r, c.skip); err != nil {
		r.Close()
		return err
	}
	c.cur, c.name, c.left, c.skip = r, f.Name, f.Size-c.skip, 0
	return nil
}

// skipTo moves r forward by n bytes, by seeking where r can.
func skipTo(r io.Reader, n int64) error {
	if n == 0 {
		return nil
	}
	if s, ok := r.(io.Seeker); ok {
		_, err := s.Seek(n, io.SeekStart)
		return err
	}
	_, err := io.CopyN(io.Discard, r, n)
	return err
}

// end checks that no file holds more than its size.
func (c *concat) end() error {
	for {
		switch err := c.advance(); err {
		case nil:
		case io.EOF:
			return nil
		default:
			return err
		}
	}
}

func (c *concat) Close() error {
	if c.cur == nil {
		return nil
	}
	return c.cur.Close()
}
