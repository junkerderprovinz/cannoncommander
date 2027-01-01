package archives

import (
	"bytes"
	"context"
	"errors"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func needsSevenZip(t *testing.T) string {
	t.Helper()
	p, err := exec.LookPath(SevenZip())
	if err != nil {
		t.Skip("7-Zip is not installed")
	}
	return p
}

func unpackAll(t *testing.T, file, password string) (string, ExtractResult, error) {
	t.Helper()
	a, err := Open(file, Options{Password: password, All: true})
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	switch a := a.(type) {
	case *sevenArchive:
		if a.out == nil {
			t.Fatal("7-Zip did not unpack the archive")
		}
	case *tarArchive:
		if a.out == nil && (FormatOf(file) == TarXz || FormatOf(file) == TarBz2) {
			t.Fatal("7-Zip did not unpack the archive")
		}
	}
	dest := t.TempDir()
	res, err := Extract(a, dest, ExtractOptions{})
	return dest, res, err
}

func TestTheProgramsUnpackTheSameTree(t *testing.T) {
	needsSevenZip(t)
	base := makeTree(t)
	for _, f := range packFormats(t) {
		t.Run(string(f), func(t *testing.T) {
			out := filepath.Join(t.TempDir(), "set."+string(f))
			if err := Pack(context.Background(), out, base, []string{"set"}, PackOptions{Format: f, Level: 6}); err != nil {
				t.Fatal(err)
			}
			dest, _, err := unpackAll(t, out, "")
			if err != nil {
				t.Fatal(err)
			}
			sameTree(t, filepath.Join(base, "set"), filepath.Join(dest, "set"))
		})
	}
}

// tarThrough packs the tree as a tar that 7-Zip then compresses, since Pack
// writes neither xz nor bzip2.
func tarThrough(t *testing.T, base string, f Format) string {
	t.Helper()
	dir := t.TempDir()
	gz := filepath.Join(dir, "set.tar.gz")
	if err := Pack(context.Background(), gz, base, []string{"set"}, PackOptions{Format: TarGz, Level: 1}); err != nil {
		t.Fatal(err)
	}
	out := filepath.Join(dir, "set."+string(f))
	for _, args := range [][]string{{"x", "-y", "-o" + dir, gz}, {"a", "-y", out, filepath.Join(dir, "set.tar")}} {
		if b, err := exec.Command(needsSevenZip(t), args...).CombinedOutput(); err != nil {
			t.Fatalf("%v: %s", err, b)
		}
	}
	return out
}

func TestSevenZipUnpacksCompressedTars(t *testing.T) {
	needsSevenZip(t)
	base := makeTree(t)
	for _, f := range []Format{TarXz, TarBz2} {
		t.Run(string(f), func(t *testing.T) {
			dest, _, err := unpackAll(t, tarThrough(t, base, f), "")
			if err != nil {
				t.Fatal(err)
			}
			sameTree(t, filepath.Join(base, "set"), filepath.Join(dest, "set"))
		})
	}
}

func TestACutCompressedTarFails(t *testing.T) {
	needsSevenZip(t)
	base := makeTree(t)
	for _, f := range []Format{TarXz, TarBz2} {
		file := tarThrough(t, base, f)
		b, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(file, b[:len(b)-len(b)/3], 0o644); err != nil {
			t.Fatal(err)
		}
		if _, _, err := unpackAll(t, file, ""); err == nil {
			t.Errorf("a cut %s unpacked without an error", f)
		}
	}
}

func TestTheProgramsAskForThePassword(t *testing.T) {
	needsSevenZip(t)
	for _, name := range []string{"set-geheim.7z", "set-geheim.rar"} {
		file := filepath.Join("testdata", "fixtures", name)
		if _, _, err := unpackAll(t, file, fixturePassword); err != nil {
			t.Errorf("%s with its password: %v", name, err)
		}
		a, err := Open(file, Options{Password: "falsch", All: true})
		if err == nil {
			_, err = Extract(a, t.TempDir(), ExtractOptions{})
			a.Close()
		}
		if !errors.Is(err, ErrPassword) {
			t.Errorf("%s with a wrong password: %v", name, err)
		}
	}
}

func TestADamagedFileLeavesNothingUnderItsName(t *testing.T) {
	needsSevenZip(t)
	base := makeTree(t)
	for _, f := range []Format{SevenZ, Rar} {
		if !CanPack(f) {
			continue
		}
		out := filepath.Join(t.TempDir(), "set."+string(f))
		if err := Pack(context.Background(), out, base, []string{"set"}, PackOptions{Format: f, Level: 0}); err != nil {
			t.Fatal(err)
		}
		b, _ := os.ReadFile(out)
		i := bytes.Index(b, []byte("Servus aus Wien"))
		b[i] = 'X'
		if err := os.WriteFile(out, b, 0o644); err != nil {
			t.Fatal(err)
		}
		dest, _, err := unpackAll(t, out, "")
		if err == nil {
			t.Errorf("a damaged %s unpacked without an error", f)
		}
		if _, err := os.Stat(filepath.Join(dest, "set", "docs", "Grüße.txt")); err == nil {
			t.Errorf("the damaged file of the %s is there", f)
		}
	}
}

func TestATarKnowsHowFarItWasRead(t *testing.T) {
	needsSevenZip(t)
	base := makeTree(t)
	if err := os.WriteFile(filepath.Join(base, "set", "gross.txt"), []byte(strings.Repeat("0123456789abcdef", 1<<16)), 0o644); err != nil {
		t.Fatal(err)
	}
	for _, f := range []Format{TarGz, TarXz} {
		file := filepath.Join(t.TempDir(), "set."+string(f))
		if f == TarGz {
			if err := Pack(context.Background(), file, base, []string{"set"}, PackOptions{Format: f, Level: 6}); err != nil {
				t.Fatal(err)
			}
		} else {
			file = tarThrough(t, base, f)
		}
		a, err := Open(file, Options{All: true})
		if err != nil {
			t.Fatal(err)
		}
		defer a.Close()
		if err := a.Walk(func(Entry, Opener) error { return nil }); err != nil {
			t.Fatal(err)
		}
		if read, size := a.(Positioned).Position(); read != size || size == 0 {
			t.Errorf("%s: read %d of %d at the end", f, read, size)
		}
	}
}

func TestClosingAnArchiveEndsItsProgram(t *testing.T) {
	needsSevenZip(t)
	a, err := Open(tarThrough(t, makeTree(t), TarXz), Options{All: true})
	if err != nil {
		t.Fatal(err)
	}
	if err := a.Close(); err != nil {
		t.Fatal(err)
	}
	if _, err := a.(*tarArchive).out.Read(make([]byte, 1)); err == nil || errors.Is(err, io.EOF) {
		t.Errorf("reading on gave %v", err)
	}
}
