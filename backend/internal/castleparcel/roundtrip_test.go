package castleparcel

import (
	"bytes"
	"io"
	"math/rand/v2"
	"strings"
	"testing"
)

func randomBytes(seed uint64, n int) []byte {
	r := rand.New(rand.NewPCG(seed, seed))
	b := make([]byte, n)
	for i := range b {
		b[i] = byte(r.Uint32())
	}
	return b
}

func TestSealedFilesOpenWithTheLinkToken(t *testing.T) {
	cases := []struct {
		name     string
		password string
		files    []File
		kind     string
	}{
		{"single file", "", []File{memFile("bericht.pdf", "application/pdf", randomBytes(1, 3*defaultChunk+17))}, "single"},
		{"single file with password", "Grüße aus Wien", []File{memFile("notiz.txt", "", randomBytes(2, 10))}, "single"},
		{"bundle", "", []File{
			memFile("a/eins.bin", "", randomBytes(3, defaultChunk)),
			memFile("leer", "", nil),
			memFile("<zwei> & drei.jpg", "image/jpeg", randomBytes(4, 2*defaultChunk+1)),
		}, "bundle"},
		{"bundle with password", "correct horse battery staple", []File{
			memFile("erste.bin", "", randomBytes(5, 100)),
			memFile("zweite.bin", "", randomBytes(6, 200)),
		}, "bundle"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			token, _, b, err := sealFiles(c.files, c.password)
			if err != nil {
				t.Fatal(err)
			}
			data := readAll(t, b.open(0))
			if int64(len(data)) != b.length() {
				t.Fatalf("read %d bytes, declared %d", len(data), b.length())
			}
			got := openBlob(t, token, c.password, data)
			if got.kind != c.kind {
				t.Errorf("kind %s, want %s", got.kind, c.kind)
			}
			if wantMode := map[bool]string{false: "link", true: "link+password"}[c.password != ""]; got.mode != wantMode {
				t.Errorf("mode %s, want %s", got.mode, wantMode)
			}
			if len(got.files) != len(c.files) {
				t.Fatalf("%d files, want %d", len(got.files), len(c.files))
			}
			for i, f := range c.files {
				want := readAll(t, must(f.Open()))
				if got.files[i].Name != f.Name || got.files[i].Type != f.Type || !bytes.Equal(got.files[i].Data, want) {
					t.Errorf("file %d came back as %q (%s), %d bytes", i, got.files[i].Name, got.files[i].Type, len(got.files[i].Data))
				}
				if len(f.Name) >= 8 && bytes.Contains(data, []byte(f.Name)) {
					t.Errorf("the name %q shows in the ciphertext", f.Name)
				}
			}
		})
	}
}

func TestEveryShareGetsAFreshToken(t *testing.T) {
	files := []File{memFile("a", "", []byte("same"))}
	first, _, _, _ := sealFiles(files, "")
	second, _, _, _ := sealFiles(files, "")
	if first == second || len(first) != 46 {
		t.Fatalf("tokens %q and %q", first, second)
	}
}

func TestAFileThatChangesSizeFailsTheShare(t *testing.T) {
	for _, c := range []struct {
		name   string
		actual string
		want   string
	}{
		{"shorter", "abc", "got shorter"},
		{"longer", "abcdefgh", "grew"},
	} {
		t.Run(c.name, func(t *testing.T) {
			f := memFile("datei.txt", "", []byte(c.actual))
			f.Size = 5
			_, _, b, err := sealFiles([]File{f}, "")
			if err != nil {
				t.Fatal(err)
			}
			_, err = io.ReadAll(b.open(0))
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Fatalf("got %v, want an error saying it %s", err, c.want)
			}
		})
	}
}

func must[T any](v T, err error) T {
	if err != nil {
		panic(err)
	}
	return v
}
