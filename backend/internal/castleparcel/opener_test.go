package castleparcel

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"testing"

	"golang.org/x/crypto/chacha20poly1305"
)

// openedFile is one file as the recipient gets it.
type openedFile struct {
	Name, Type string
	Data       []byte
}

type opened struct {
	headerJSON string
	kind, mode string
	files      []openedFile
}

// openBlob decrypts a whole blob the way docs/encryption-format.md tells a
// recipient to, and fails the test on anything the doc says to reject.
func openBlob(t *testing.T, token, password string, blob []byte) opened {
	t.Helper()
	mode, secret := parseToken(t, token)
	k := deriveKeys(mode, secret, password)

	if len(blob) < 5 || blob[0] != 0x02 {
		t.Fatal("blob does not start with version 2")
	}
	sealedLen := int(binary.BigEndian.Uint32(blob[1:5]))
	if sealedLen < 24+1024+16 || sealedLen > 16<<20 || len(blob) < 5+sealedLen {
		t.Fatalf("header length %d out of range", sealedLen)
	}
	headerAEAD, _ := chacha20poly1305.NewX(k.header)
	plain, err := headerAEAD.Open(nil, blob[5:29], blob[29:5+sealedLen], blob[:5])
	if err != nil {
		t.Fatal("header does not open")
	}
	jsonLen := int(binary.BigEndian.Uint32(plain))
	if int64(len(plain)) != padme(max(int64(4+jsonLen), 1024)) {
		t.Fatalf("header plaintext is %d bytes, not padded from %d", len(plain), 4+jsonLen)
	}
	if len(bytes.TrimLeft(plain[4+jsonLen:], "\x00")) > 0 {
		t.Fatal("header padding is not zero")
	}
	raw := plain[4 : 4+jsonLen]

	var fields map[string]json.RawMessage
	if json.Unmarshal(raw, &fields) != nil || len(fields) != 9 {
		t.Fatalf("header is not an object of nine fields: %s", raw)
	}
	var h struct {
		V    int
		Kind string
		Mode string
		KDF  *struct {
			Alg      string
			Ops, Mem int
		}
		Chunk int
		Pad   string
		Nonce string
		Size  int64
		Files []struct {
			Name, Type string
			Size       int64
		}
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err = dec.Decode(&h); err != nil {
		t.Fatal(err)
	}
	wantMode := map[byte]string{0x01: "link", 0x02: "link+password"}[mode]
	if h.V != 2 || h.Mode != wantMode || h.Pad != "padme" {
		t.Fatalf("header v=%d mode=%s pad=%s for a %s token", h.V, h.Mode, h.Pad, wantMode)
	}
	if (h.KDF == nil) != (mode == 0x01) {
		t.Fatalf("header kdf %v for a %s token", h.KDF, wantMode)
	}
	if h.KDF != nil && (h.KDF.Alg != "argon2id13" || h.KDF.Ops != 3 || h.KDF.Mem != 67108864) {
		t.Fatalf("header kdf %+v", *h.KDF)
	}
	if h.Chunk < 4096 || h.Chunk > 16<<20 || h.Chunk&(h.Chunk-1) != 0 {
		t.Fatalf("chunk size %d", h.Chunk)
	}
	if h.Kind == "single" && len(h.Files) != 1 || h.Kind != "single" && h.Kind != "bundle" {
		t.Fatalf("kind %s with %d files", h.Kind, len(h.Files))
	}
	var total int64
	for _, f := range h.Files {
		total += f.Size
	}
	if total != h.Size {
		t.Fatalf("size %d is not the sum %d of the files", h.Size, total)
	}

	baseNonce, err := base64.StdEncoding.DecodeString(h.Nonce)
	if err != nil || len(baseNonce) != 24 {
		t.Fatal("base nonce is not 24 bytes of base64")
	}
	padded := padme(max(h.Size, 4096))
	chunk := int64(h.Chunk)
	n := (padded + chunk - 1) / chunk
	content := blob[5+sealedLen:]
	if int64(len(content)) != padded+16*n {
		t.Fatalf("content is %d bytes, want %d", len(content), padded+16*n)
	}
	contentAEAD, _ := chacha20poly1305.NewX(k.content)
	var out []byte
	for i := range n {
		size := min(chunk, padded-i*chunk) + 16
		nonce := bytes.Clone(baseNonce)
		binary.BigEndian.PutUint64(nonce[16:], binary.BigEndian.Uint64(nonce[16:])^uint64(i))
		ad := binary.BigEndian.AppendUint64(nil, uint64(i))
		if i == n-1 {
			ad = append(ad, 1)
		} else {
			ad = append(ad, 0)
		}
		p, err := contentAEAD.Open(nil, nonce, content[:size], ad)
		if err != nil {
			t.Fatalf("chunk %d does not open", i)
		}
		out = append(out, p...)
		content = content[size:]
	}
	if len(bytes.TrimLeft(out[h.Size:], "\x00")) > 0 {
		t.Fatal("content padding is not zero")
	}

	o := opened{headerJSON: string(raw), kind: h.Kind, mode: h.Mode}
	for _, f := range h.Files {
		o.files = append(o.files, openedFile{Name: f.Name, Type: f.Type, Data: out[:f.Size]})
		out = out[f.Size:]
	}
	return o
}
