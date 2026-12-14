package castleparcel

import (
	"bytes"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"io"
	"os"
	"testing"
)

// The vectors come from CastleParcel's test/fixtures/encryption-v2-vectors.json,
// which its own browser client is checked against.
type vectors struct {
	Padme [][2]int64 `json:"padme"`
	Keys  []struct {
		Name       string  `json:"name"`
		Token      string  `json:"token"`
		Password   *string `json:"password"`
		Salt       *string `json:"salt"`
		Root       string  `json:"root"`
		HeaderKey  string  `json:"header_key"`
		ContentKey string  `json:"content_key"`
		Verifier   string  `json:"verifier"`
	} `json:"keys"`
	Blobs []struct {
		Name        string  `json:"name"`
		Token       string  `json:"token"`
		Password    *string `json:"password"`
		Kind        string  `json:"kind"`
		Chunk       int     `json:"chunk"`
		HeaderNonce string  `json:"header_nonce"`
		BaseNonce   string  `json:"base_nonce"`
		Files       []struct {
			Name string `json:"name"`
			Type string `json:"type"`
			Size int64  `json:"size"`
		} `json:"files"`
		HeaderJSON string `json:"header_json"`
		Plaintext  string `json:"plaintext"`
		Blob       string `json:"blob"`
	} `json:"blobs"`
}

func loadVectors(t *testing.T) vectors {
	t.Helper()
	data, err := os.ReadFile("testdata/encryption-v2-vectors.json")
	if err != nil {
		t.Fatal(err)
	}
	var v vectors
	if err := json.Unmarshal(data, &v); err != nil {
		t.Fatal(err)
	}
	return v
}

func unhex(t *testing.T, s string) []byte {
	t.Helper()
	b, err := hex.DecodeString(s)
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// parseToken splits a link token into its mode byte and secret, as a
// recipient's browser reads the fragment.
func parseToken(t *testing.T, token string) (byte, []byte) {
	t.Helper()
	raw, err := base64.RawURLEncoding.DecodeString(token)
	if err != nil || len(raw) != 34 || raw[0] != formatVersion {
		t.Fatalf("token %q does not decode as a v2 link token", token)
	}
	return raw[1], raw[2:]
}

func passwordOf(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

func memFile(name, typ string, data []byte) File {
	return File{
		Name: name,
		Type: typ,
		Size: int64(len(data)),
		Open: func() (io.ReadCloser, error) { return io.NopCloser(bytes.NewReader(data)), nil },
	}
}

func TestPadmeMatchesVectors(t *testing.T) {
	for _, p := range loadVectors(t).Padme {
		if got := padme(p[0]); got != p[1] {
			t.Errorf("padme(%d) = %d, want %d", p[0], got, p[1])
		}
	}
}

func TestKeyScheduleMatchesVectors(t *testing.T) {
	for _, v := range loadVectors(t).Keys {
		t.Run(v.Name, func(t *testing.T) {
			mode, secret := parseToken(t, v.Token)
			if encodeToken(mode, secret) != v.Token {
				t.Errorf("token does not encode back to %s", v.Token)
			}
			if v.Salt != nil {
				if got := hex.EncodeToString(passwordSalt(secret)); got != *v.Salt {
					t.Errorf("salt = %s, want %s", got, *v.Salt)
				}
			}
			root := rootKey(mode, secret, passwordOf(v.Password))
			if got := hex.EncodeToString(root); got != v.Root {
				t.Fatalf("root = %s, want %s", got, v.Root)
			}
			k := workingKeys(mode, root)
			if got := hex.EncodeToString(k.header); got != v.HeaderKey {
				t.Errorf("header key = %s, want %s", got, v.HeaderKey)
			}
			if got := hex.EncodeToString(k.content); got != v.ContentKey {
				t.Errorf("content key = %s, want %s", got, v.ContentKey)
			}
			if k.verifier != v.Verifier {
				t.Errorf("verifier = %s, want %s", k.verifier, v.Verifier)
			}
		})
	}
}

func TestBlobsMatchVectors(t *testing.T) {
	for _, v := range loadVectors(t).Blobs {
		t.Run(v.Name, func(t *testing.T) {
			mode, secret := parseToken(t, v.Token)
			plain := unhex(t, v.Plaintext)
			var files []File
			for _, f := range v.Files {
				files = append(files, memFile(f.Name, f.Type, plain[:f.Size]))
				plain = plain[f.Size:]
			}
			b, err := newBlob(deriveKeys(mode, secret, passwordOf(v.Password)), files, v.Chunk,
				unhex(t, v.HeaderNonce), unhex(t, v.BaseNonce))
			if err != nil {
				t.Fatal(err)
			}
			want := unhex(t, v.Blob)
			if b.length() != int64(len(want)) {
				t.Fatalf("declared length %d, want %d", b.length(), len(want))
			}
			got := readAll(t, b.open(0))
			if !bytes.Equal(got, want) {
				t.Fatalf("blob differs from the vector at byte %d", firstDiff(got, want))
			}
			if h := openBlob(t, v.Token, passwordOf(v.Password), got).headerJSON; h != v.HeaderJSON {
				t.Errorf("header json = %s, want %s", h, v.HeaderJSON)
			}
		})
	}
}

func TestBlobReadFromAnyOffsetGivesTheSameBytes(t *testing.T) {
	v := loadVectors(t).Blobs[1]
	mode, secret := parseToken(t, v.Token)
	plain := unhex(t, v.Plaintext)
	b, err := newBlob(deriveKeys(mode, secret, ""), []File{memFile(v.Files[0].Name, v.Files[0].Type, plain)},
		v.Chunk, unhex(t, v.HeaderNonce), unhex(t, v.BaseNonce))
	if err != nil {
		t.Fatal(err)
	}
	want := unhex(t, v.Blob)
	for _, off := range []int64{1, 1300, int64(len(b.prefix)), int64(len(b.prefix)) + 4112, int64(len(b.prefix)) + 5000, b.length() - 1} {
		if got := readAll(t, b.open(off)); !bytes.Equal(got, want[off:]) {
			t.Errorf("reading from %d differs at byte %d", off, firstDiff(got, want[off:]))
		}
	}
}

func readAll(t *testing.T, r io.ReadCloser) []byte {
	t.Helper()
	defer r.Close()
	data, err := io.ReadAll(r)
	if err != nil {
		t.Fatal(err)
	}
	return data
}

func firstDiff(a, b []byte) int {
	for i := range min(len(a), len(b)) {
		if a[i] != b[i] {
			return i
		}
	}
	return min(len(a), len(b))
}
