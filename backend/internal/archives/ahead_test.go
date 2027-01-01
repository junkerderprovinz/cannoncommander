package archives

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"fmt"
	"math/rand"
	"os"
	"path/filepath"
	"testing"
)

// manyFiles packs files of very different sizes, half of them compressible.
func manyFiles(t *testing.T) (base, file string) {
	t.Helper()
	base = t.TempDir()
	dir := filepath.Join(base, "viele")
	if err := os.Mkdir(dir, 0o777); err != nil {
		t.Fatal(err)
	}
	rnd := rand.New(rand.NewSource(7))
	for i, size := range []int{0, 1, 300, aheadPart - 1, aheadPart, aheadPart + 1, 3 << 20, 0, 9 << 20, 17, 2 << 20, 5000} {
		for half, body := range [][]byte{make([]byte, size), bytes.Repeat([]byte("Kanone "), size/7)} {
			if half == 0 {
				rnd.Read(body)
			}
			p := filepath.Join(dir, fmt.Sprintf("%02d-%d.bin", i, half))
			if err := os.WriteFile(p, body, 0o666); err != nil {
				t.Fatal(err)
			}
			if err := os.Chtimes(p, fixedTime, fixedTime); err != nil {
				t.Fatal(err)
			}
		}
	}
	file = filepath.Join(t.TempDir(), "viele.zip")
	if err := Pack(context.Background(), file, base, []string{"viele"}, PackOptions{Format: Zip, Level: 1}); err != nil {
		t.Fatal(err)
	}
	return base, file
}

func TestAZipReadAheadUnpacksTheSameTree(t *testing.T) {
	base, file := manyFiles(t)
	dest, res, err := unpackAll(t, file, "")
	if err != nil || res.Files != 24 {
		t.Fatalf("%d files, %v", res.Files, err)
	}
	sameTree(t, filepath.Join(base, "viele"), filepath.Join(dest, "viele"))
}

func TestAZipReadAheadStopsWhenTheCallerDoes(t *testing.T) {
	_, file := manyFiles(t)
	a, err := Open(file, Options{All: true})
	if err != nil {
		t.Fatal(err)
	}
	stop := errors.New("genug")
	seen := 0
	err = a.Walk(func(e Entry, _ Opener) error {
		if seen++; seen == 4 {
			return stop
		}
		return nil
	})
	if !errors.Is(err, stop) {
		t.Fatalf("the walk ended with %v", err)
	}
	if err := a.Close(); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(file); err != nil {
		t.Errorf("the archive is still open: %v", err)
	}
}

func TestADamagedFileInAZipReadAheadIsNotKept(t *testing.T) {
	_, file := manyFiles(t)
	r, err := zip.OpenReader(file)
	if err != nil {
		t.Fatal(err)
	}
	var at int64
	for _, f := range r.File {
		if f.Name == "viele/08-0.bin" {
			at, err = f.DataOffset()
		}
	}
	r.Close()
	if err != nil || at == 0 {
		t.Fatalf("the file starts at %d, %v", at, err)
	}
	b, err := os.ReadFile(file)
	if err != nil {
		t.Fatal(err)
	}
	b[at+5<<20] ^= 0xff
	if err := os.WriteFile(file, b, 0o666); err != nil {
		t.Fatal(err)
	}
	dest, _, err := unpackAll(t, file, "")
	if err == nil {
		t.Fatal("the damage went unnoticed")
	}
	if _, err := os.Stat(filepath.Join(dest, "viele", "08-0.bin")); !errors.Is(err, os.ErrNotExist) {
		t.Errorf("the damaged file is still there: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dest, "viele", "07-1.bin")); err != nil {
		t.Errorf("the file before it is missing: %v", err)
	}
}

func TestZipAndTarGzShrinkTextWithoutRepetitions(t *testing.T) {
	base := t.TempDir()
	rnd := rand.New(rand.NewSource(3))
	body := make([]byte, 2<<20)
	for i := range body {
		body[i] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"[rnd.Intn(64)]
	}
	if err := os.WriteFile(filepath.Join(base, "a.txt"), body, 0o666); err != nil {
		t.Fatal(err)
	}
	for _, f := range []Format{Zip, TarGz} {
		out := filepath.Join(t.TempDir(), "a."+string(f))
		if err := Pack(context.Background(), out, base, []string{"a.txt"}, PackOptions{Format: f, Level: 6}); err != nil {
			t.Fatal(err)
		}
		if st, err := os.Stat(out); err != nil || st.Size() > int64(len(body))*4/5 {
			t.Errorf("%s: %d of %d bytes, %v", f, st.Size(), len(body), err)
		}
	}
}
