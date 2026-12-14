package targets

import (
	"archive/zip"
	"bytes"
	"errors"
	"io"
	"strings"
	"testing"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
)

func memFile(name, content string) File {
	return File{Name: name, Size: int64(len(content)), Open: func() (io.ReadCloser, error) {
		return io.NopCloser(strings.NewReader(content)), nil
	}}
}

func wantCode(t *testing.T, err error, code string) *v1.Problem {
	t.Helper()
	var p *v1.Problem
	if !errors.As(err, &p) || p.Code != code {
		t.Fatalf("got %v, want the code %s", err, code)
	}
	return p
}

// unzip reads an archive into its names and contents.
func unzip(t *testing.T, b []byte) map[string]string {
	t.Helper()
	zr, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
	if err != nil {
		t.Fatal(err)
	}
	out := map[string]string{}
	for _, f := range zr.File {
		r, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		c, _ := io.ReadAll(r)
		r.Close()
		out[f.Name] = string(c)
	}
	return out
}
