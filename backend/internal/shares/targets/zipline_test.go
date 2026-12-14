package targets

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

type ziplineUpload struct {
	name    string
	body    []byte
	headers http.Header
}

// fakeZipline answers like Zipline v4 for the token tok.
type fakeZipline struct {
	mu      sync.Mutex
	uploads map[string]ziplineUpload
}

func newFakeZipline(t *testing.T) (*fakeZipline, *httptest.Server) {
	f := &fakeZipline{uploads: map[string]ziplineUpload{}}
	srv := httptest.NewServer(f)
	t.Cleanup(srv.Close)
	return f, srv
}

func (f *fakeZipline) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if r.Header.Get("Authorization") != "tok" {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":"E2001: Invalid token","code":2001,"statusCode":401}`))
		return
	}
	switch {
	case r.Method == http.MethodGet && r.URL.Path == "/api/user":
		_ = json.NewEncoder(w).Encode(map[string]any{"user": map[string]any{"id": "u1", "username": "anna"}})
	case r.Method == http.MethodPost && r.URL.Path == "/api/upload":
		file, hdr, err := r.FormFile("file")
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		b, _ := io.ReadAll(file)
		id := "f" + string(rune('1'+len(f.uploads)))
		f.uploads[id] = ziplineUpload{name: hdr.Filename, body: b, headers: r.Header.Clone()}
		_ = json.NewEncoder(w).Encode(map[string]any{"files": []map[string]any{{"id": id, "type": "application/zip", "url": "https://zip.example.org/u/" + id}}})
	case r.Method == http.MethodDelete && strings.HasPrefix(r.URL.Path, "/api/user/files/"):
		id := strings.TrimPrefix(r.URL.Path, "/api/user/files/")
		if _, ok := f.uploads[id]; !ok {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		delete(f.uploads, id)
		_ = json.NewEncoder(w).Encode(map[string]any{"id": id})
	default:
		w.WriteHeader(http.StatusNotFound)
	}
}

func openZipline(t *testing.T, base, token string) Target {
	t.Helper()
	tg, err := Dialer{Client: http.DefaultClient}.Open(Account{Kind: Zipline, Address: base, Token: token})
	if err != nil {
		t.Fatal(err)
	}
	return tg
}

func TestZiplineCheckNamesAWrongToken(t *testing.T) {
	_, srv := newFakeZipline(t)
	if err := openZipline(t, srv.URL, "tok").Check(context.Background()); err != nil {
		t.Fatal(err)
	}
	wantCode(t, openZipline(t, srv.URL, "falsch").Check(context.Background()), "tokenRejected")
}

func TestZiplineUploadsOneFileWithItsOptions(t *testing.T) {
	f, srv := newFakeZipline(t)
	link, err := openZipline(t, srv.URL, "tok").Share(context.Background(), "bericht.pdf", []File{memFile("bericht.pdf", "%PDF")},
		Options{Expiry: time.Hour, DownloadLimit: 3, Password: "geheim"})
	if err != nil {
		t.Fatal(err)
	}
	if link.URL != "https://zip.example.org/u/f1" {
		t.Errorf("link %q", link.URL)
	}
	up := f.uploads["f1"]
	if up.name != "bericht.pdf" || string(up.body) != "%PDF" {
		t.Errorf("upload %q: %q", up.name, up.body)
	}
	deletes, err := time.Parse(time.RFC3339, strings.TrimPrefix(up.headers.Get("X-Zipline-Deletes-At"), "date="))
	if err != nil || deletes.Sub(time.Now().Add(time.Hour)).Abs() > time.Minute {
		t.Errorf("deletes at %q", up.headers.Get("X-Zipline-Deletes-At"))
	}
	if up.headers.Get("X-Zipline-Max-Views") != "3" || up.headers.Get("X-Zipline-Password") != "geheim" {
		t.Errorf("headers %v", up.headers)
	}
}

func TestZiplineLeavesOutOptionsNobodyAskedFor(t *testing.T) {
	f, srv := newFakeZipline(t)
	if _, err := openZipline(t, srv.URL, "tok").Share(context.Background(), "a.txt", []File{memFile("a.txt", "a")}, Options{}); err != nil {
		t.Fatal(err)
	}
	h := f.uploads["f1"].headers
	for _, k := range []string{"X-Zipline-Deletes-At", "X-Zipline-Max-Views", "X-Zipline-Password"} {
		if v, ok := h[k]; ok {
			t.Errorf("%s: %v", k, v)
		}
	}
}

func TestZiplineGetsSeveralFilesAsOneZip(t *testing.T) {
	f, srv := newFakeZipline(t)
	files := []File{memFile("strand.jpg", "sonne"), memFile("2025/meer.jpg", "wellen")}
	if _, err := openZipline(t, srv.URL, "tok").Share(context.Background(), "Urlaub", files, Options{}); err != nil {
		t.Fatal(err)
	}
	up := f.uploads["f1"]
	if up.name != "Urlaub.zip" {
		t.Errorf("name %q", up.name)
	}
	got := unzip(t, up.body)
	if len(got) != 2 || got["strand.jpg"] != "sonne" || got["2025/meer.jpg"] != "wellen" {
		t.Errorf("zip holds %v", got)
	}
}

func TestZiplineRevokeDeletesTheFile(t *testing.T) {
	f, srv := newFakeZipline(t)
	tg := openZipline(t, srv.URL, "tok")
	link, err := tg.Share(context.Background(), "a.txt", []File{memFile("a.txt", "a")}, Options{})
	if err != nil {
		t.Fatal(err)
	}
	if err := tg.Revoke(context.Background(), link); err != nil {
		t.Fatal(err)
	}
	if len(f.uploads) != 0 {
		t.Errorf("left %v", f.uploads)
	}
	if err := tg.Revoke(context.Background(), link); err != nil {
		t.Errorf("a second revoke: %v", err)
	}
}
