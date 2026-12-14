package targets

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync"
	"testing"
	"time"
)

type gokapiUpload struct {
	name   string
	body   []byte
	fields url.Values
}

// fakeGokapi answers like Gokapi for the API key key, which may upload but
// not delete unless canDelete is set.
type fakeGokapi struct {
	mu        sync.Mutex
	uploads   map[string]gokapiUpload
	canDelete bool
}

func newFakeGokapi(t *testing.T) (*fakeGokapi, *httptest.Server) {
	f := &fakeGokapi{uploads: map[string]gokapiUpload{}, canDelete: true}
	srv := httptest.NewServer(f)
	t.Cleanup(srv.Close)
	return f, srv
}

func (f *fakeGokapi) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if r.Header.Get("apikey") != "key" {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"Result":"error","ErrorMessage":"Unauthorized"}`))
		return
	}
	switch {
	case r.Method == http.MethodGet && r.URL.Path == "/api/info/config":
		_ = json.NewEncoder(w).Encode(map[string]any{"MaxFilesize": 102400, "MaxChunksize": 45})
	case r.Method == http.MethodPost && r.URL.Path == "/api/files/add":
		if err := r.ParseMultipartForm(1 << 20); err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		file, hdr, err := r.FormFile("file")
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		b, _ := io.ReadAll(file)
		id := "g" + string(rune('1'+len(f.uploads)))
		f.uploads[id] = gokapiUpload{name: hdr.Filename, body: b, fields: url.Values(r.MultipartForm.Value)}
		_ = json.NewEncoder(w).Encode(map[string]any{"Result": "OK", "FileInfo": map[string]any{"Id": id, "Name": hdr.Filename,
			"UrlDownload": "https://gokapi.example.org/d?id=" + id}, "IncludeFilename": false})
	case r.Method == http.MethodDelete && r.URL.Path == "/api/files/delete":
		if !f.canDelete {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		id := r.Header.Get("id")
		if _, ok := f.uploads[id]; !ok {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		delete(f.uploads, id)
	default:
		w.WriteHeader(http.StatusNotFound)
	}
}

func openGokapi(t *testing.T, base, key string) Target {
	t.Helper()
	tg, err := Dialer{Client: http.DefaultClient}.Open(Account{Kind: Gokapi, Address: base, Token: key})
	if err != nil {
		t.Fatal(err)
	}
	return tg
}

func TestGokapiCheckNamesAWrongKey(t *testing.T) {
	_, srv := newFakeGokapi(t)
	if err := openGokapi(t, srv.URL, "key").Check(context.Background()); err != nil {
		t.Fatal(err)
	}
	wantCode(t, openGokapi(t, srv.URL, "falsch").Check(context.Background()), "tokenRejected")
}

func TestGokapiUploadsWithDaysDownloadsAndPassword(t *testing.T) {
	f, srv := newFakeGokapi(t)
	link, err := openGokapi(t, srv.URL, "key").Share(context.Background(), "bericht.pdf", []File{memFile("bericht.pdf", "%PDF")},
		Options{Expiry: 36 * time.Hour, DownloadLimit: 2, Password: "geheim"})
	if err != nil {
		t.Fatal(err)
	}
	if link.URL != "https://gokapi.example.org/d?id=g1" {
		t.Errorf("link %q", link.URL)
	}
	up := f.uploads["g1"]
	if up.name != "bericht.pdf" || string(up.body) != "%PDF" {
		t.Errorf("upload %q: %q", up.name, up.body)
	}
	if up.fields.Get("expiryDays") != "2" || up.fields.Get("allowedDownloads") != "2" || up.fields.Get("password") != "geheim" {
		t.Errorf("fields %v", up.fields)
	}
}

func TestGokapiKeepsALinkWithoutOptionsForever(t *testing.T) {
	f, srv := newFakeGokapi(t)
	if _, err := openGokapi(t, srv.URL, "key").Share(context.Background(), "a.txt", []File{memFile("a.txt", "a")}, Options{}); err != nil {
		t.Fatal(err)
	}
	if fields := f.uploads["g1"].fields; fields.Get("expiryDays") != "0" || fields.Get("allowedDownloads") != "0" {
		t.Errorf("fields %v", fields)
	}
}

func TestGokapiGetsAFolderAsOneZip(t *testing.T) {
	f, srv := newFakeGokapi(t)
	files := []File{memFile("strand.jpg", "sonne"), memFile("2025/meer.jpg", "wellen")}
	if _, err := openGokapi(t, srv.URL, "key").Share(context.Background(), "Urlaub", files, Options{}); err != nil {
		t.Fatal(err)
	}
	up := f.uploads["g1"]
	if got := unzip(t, up.body); up.name != "Urlaub.zip" || got["2025/meer.jpg"] != "wellen" {
		t.Errorf("%s holds %v", up.name, got)
	}
}

func TestGokapiRevokeNeedsTheDeleteRight(t *testing.T) {
	f, srv := newFakeGokapi(t)
	tg := openGokapi(t, srv.URL, "key")
	link, err := tg.Share(context.Background(), "a.txt", []File{memFile("a.txt", "a")}, Options{})
	if err != nil {
		t.Fatal(err)
	}
	f.canDelete = false
	wantCode(t, tg.Revoke(context.Background(), link), "notAllowed")
	f.canDelete = true
	if err := tg.Revoke(context.Background(), link); err != nil {
		t.Fatal(err)
	}
	if len(f.uploads) != 0 {
		t.Errorf("left %v", f.uploads)
	}
}
