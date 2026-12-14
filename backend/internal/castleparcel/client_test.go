package castleparcel

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"testing"
)

const apiToken = "cp_test_token"

// fakeServer answers the routes a CastleParcel server offers an uploader:
// its config, the sign-in's me, tus at /files/ and finalize.
type fakeServer struct {
	*httptest.Server
	baseURL   string
	maxExpiry string
	protected bool
	open      bool
	scopes    []string
	// breakPatch makes the first PATCH store half its body and fail.
	breakPatch bool

	mu        sync.Mutex
	length    int64
	data      []byte
	patches   int
	unauthed  []string
	created   bool
	deleted   bool
	finalized map[string]any
	revoked   string
}

func newFakeServer(t *testing.T) *fakeServer {
	s := &fakeServer{scopes: []string{"all"}}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/config", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"baseUrl": s.baseURL, "uploadProtected": s.protected, "maxExpiry": s.maxExpiry, "defaultExpiry": "7d",
		})
	})
	mux.HandleFunc("GET /api/signin/v1/me", func(w http.ResponseWriter, r *http.Request) {
		switch {
		case s.open:
			writeJSON(w, http.StatusOK, map[string]any{"role": "admin", "via": "open"})
		case !s.authorized(r):
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "signInFirst"})
		default:
			writeJSON(w, http.StatusOK, map[string]any{"account": "a1", "role": "admin", "via": "token", "scopes": s.scopes})
		}
	})
	mux.HandleFunc("POST /files/", s.guard(func(w http.ResponseWriter, r *http.Request) {
		n, err := strconv.ParseInt(r.Header.Get("Upload-Length"), 10, 64)
		if err != nil || r.Header.Get("Tus-Resumable") != "1.0.0" || r.Header.Get("Upload-Metadata") != "" {
			http.Error(w, "bad create", http.StatusBadRequest)
			return
		}
		s.length, s.created = n, true
		w.Header().Set("Location", s.URL+"/files/UPLOAD123")
		w.WriteHeader(http.StatusCreated)
	}))
	mux.HandleFunc("HEAD /files/UPLOAD123", s.guard(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Upload-Offset", strconv.Itoa(len(s.data)))
		w.Header().Set("Upload-Length", strconv.FormatInt(s.length, 10))
	}))
	mux.HandleFunc("PATCH /files/UPLOAD123", s.guard(func(w http.ResponseWriter, r *http.Request) {
		off, _ := strconv.ParseInt(r.Header.Get("Upload-Offset"), 10, 64)
		if off != int64(len(s.data)) || r.Header.Get("Content-Type") != "application/offset+octet-stream" {
			http.Error(w, "offset mismatch", http.StatusConflict)
			return
		}
		body, err := io.ReadAll(r.Body)
		if err != nil || int64(len(body)) != r.ContentLength {
			http.Error(w, "short body", http.StatusBadRequest)
			return
		}
		s.patches++
		if s.breakPatch && s.patches == 1 {
			s.data = append(s.data, body[:len(body)/2]...)
			http.Error(w, "gateway hiccup", http.StatusBadGateway)
			return
		}
		s.data = append(s.data, body...)
		w.Header().Set("Upload-Offset", strconv.Itoa(len(s.data)))
		w.WriteHeader(http.StatusNoContent)
	}))
	mux.HandleFunc("DELETE /files/UPLOAD123", s.guard(func(w http.ResponseWriter, _ *http.Request) {
		s.deleted = true
		w.WriteHeader(http.StatusNoContent)
	}))
	mux.HandleFunc("POST /api/finalize", s.guard(func(w http.ResponseWriter, r *http.Request) {
		if err := json.NewDecoder(r.Body).Decode(&s.finalized); err != nil {
			http.Error(w, "invalid JSON", http.StatusBadRequest)
			return
		}
		if s.finalized["uploadId"] != "UPLOAD123" || int64(len(s.data)) != s.length {
			writeJSON(w, http.StatusConflict, map[string]string{"error": "upload not complete"})
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"slug": "Xk3pQ9"})
	}))
	mux.HandleFunc("DELETE /api/m/{slug}", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		if r.PathValue("slug") != "Xk3pQ9" || s.revoked != "" || s.finalized["manageTokenHash"] != manageHash(r.Header.Get("x-fd-manage-token")) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "not found"})
			return
		}
		s.revoked = r.PathValue("slug")
		w.WriteHeader(http.StatusNoContent)
	})
	s.Server = httptest.NewServer(mux)
	t.Cleanup(s.Close)
	return s
}

func (s *fakeServer) authorized(r *http.Request) bool {
	return r.Header.Get("Authorization") == "Bearer "+apiToken
}

func (s *fakeServer) guard(h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		defer s.mu.Unlock()
		if !s.authorized(r) {
			s.unauthed = append(s.unauthed, r.Method+" "+r.URL.Path)
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "signInFirst"})
			return
		}
		h(w, r)
	}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func smallPatches(t *testing.T) {
	old := patchBytes
	patchBytes = 50_000
	t.Cleanup(func() { patchBytes = old })
}

var linkShape = regexp.MustCompile(`^(.+)/d/([^/#]+)#k=([A-Za-z0-9_-]{46})$`)

func TestShareUploadsCiphertextThatOpensWithTheLink(t *testing.T) {
	smallPatches(t)
	srv := newFakeServer(t)
	srv.breakPatch = true
	files := []File{
		memFile("Urlaub/strand.jpg", "image/jpeg", randomBytes(7, 3*defaultChunk+5)),
		memFile("liste.txt", "text/plain", []byte("Sonnencreme\n")),
	}
	var done, total int64
	c := &Client{Base: srv.URL + "/", Token: apiToken}
	sh, err := c.Share(context.Background(), files, Options{Expiry: "1d", DownloadLimit: 3, Password: "zweiter Faktor"},
		func(d, tot int64) { done, total = d, tot })
	if err != nil {
		t.Fatal(err)
	}
	link := sh.Link
	srv.Close()

	m := linkShape.FindStringSubmatch(link)
	if m == nil || m[1] != srv.URL || m[2] != "Xk3pQ9" {
		t.Fatalf("link %q is not %s/d/Xk3pQ9#k=<token>", link, srv.URL)
	}
	if len(srv.unauthed) > 0 {
		t.Errorf("sent without the token: %v", srv.unauthed)
	}
	if srv.patches < 3 {
		t.Errorf("%d PATCH requests, want the blob split over several", srv.patches)
	}
	if done != total || total != int64(len(srv.data)) {
		t.Errorf("progress ended at %d of %d for %d bytes", done, total, len(srv.data))
	}

	got := openBlob(t, m[3], "zweiter Faktor", srv.data)
	if got.kind != "bundle" || len(got.files) != 2 {
		t.Fatalf("opened a %s of %d files", got.kind, len(got.files))
	}
	for i, f := range files {
		want := readAll(t, must(f.Open()))
		if got.files[i].Name != f.Name || got.files[i].Type != f.Type || string(got.files[i].Data) != string(want) {
			t.Errorf("file %d came back as %q, %d bytes", i, got.files[i].Name, len(got.files[i].Data))
		}
	}

	mode, secret := parseToken(t, m[3])
	want := map[string]any{
		"uploadId":     "UPLOAD123",
		"expiry":       "1d",
		"maxDownloads": float64(3),
		"format":       float64(4),
		"keyVerifier":     deriveKeys(mode, secret, "zweiter Faktor").verifier,
		"manageTokenHash": manageHash(sh.Manage),
	}
	if len(srv.finalized) != len(want) {
		t.Errorf("finalize sent %v, want exactly %v", srv.finalized, want)
	}
	for k, v := range want {
		if srv.finalized[k] != v {
			t.Errorf("finalize %s = %v, want %v", k, srv.finalized[k], v)
		}
	}
}

func TestShareLeavesTheDownloadLimitAndExpiryToTheServerWhenUnset(t *testing.T) {
	srv := newFakeServer(t)
	c := &Client{Base: srv.URL, Token: apiToken}
	if _, err := c.Share(context.Background(), []File{memFile("a.txt", "", []byte("a"))}, Options{}, nil); err != nil {
		t.Fatal(err)
	}
	srv.Close()
	if v, ok := srv.finalized["maxDownloads"]; !ok || v != nil {
		t.Errorf("maxDownloads = %v, want null", v)
	}
	if srv.finalized["expiry"] != "" {
		t.Errorf("expiry = %v, want empty", srv.finalized["expiry"])
	}
}

func TestShareLinksToTheServersPublicAddress(t *testing.T) {
	srv := newFakeServer(t)
	srv.baseURL = "https://parcel.example.org"
	c := &Client{Base: srv.URL, Token: apiToken}
	sh, err := c.Share(context.Background(), []File{memFile("a.txt", "", []byte("a"))}, Options{}, nil)
	link := sh.Link
	if err != nil {
		t.Fatal(err)
	}
	if m := linkShape.FindStringSubmatch(link); m == nil || m[1] != "https://parcel.example.org" {
		t.Errorf("link %q does not use the server's base URL", link)
	}
}

func TestShareRefusesAnExpiryBeforeUploading(t *testing.T) {
	srv := newFakeServer(t)
	srv.maxExpiry = "7d"
	c := &Client{Base: srv.URL, Token: apiToken}
	files := []File{memFile("a.txt", "", []byte("a"))}

	_, err := c.Share(context.Background(), files, Options{Expiry: "30d"}, nil)
	if !errors.Is(err, ErrExpiryTooLong) {
		t.Errorf("30d against a 7d cap gave %v", err)
	}
	_, err = c.Share(context.Background(), files, Options{Expiry: "never"}, nil)
	if !errors.Is(err, ErrExpiryTooLong) {
		t.Errorf("never against a 7d cap gave %v", err)
	}
	if _, err = c.Share(context.Background(), files, Options{Expiry: "2w"}, nil); err == nil {
		t.Error("an unknown expiry went through")
	}
	srv.Close()
	if srv.created {
		t.Error("an upload started anyway")
	}
}

func TestShareNamesARejectedToken(t *testing.T) {
	srv := newFakeServer(t)
	c := &Client{Base: srv.URL, Token: "cp_wrong"}
	_, err := c.Share(context.Background(), []File{memFile("a.txt", "", []byte("a"))}, Options{}, nil)
	if !errors.Is(err, ErrTokenRejected) {
		t.Fatalf("got %v, want ErrTokenRejected", err)
	}
}

func TestShareDropsTheUploadWhenAFileFails(t *testing.T) {
	srv := newFakeServer(t)
	f := memFile("a.txt", "", []byte("abc"))
	f.Size = 10
	c := &Client{Base: srv.URL, Token: apiToken}
	_, err := c.Share(context.Background(), []File{f}, Options{}, nil)
	if err == nil || !strings.Contains(err.Error(), "got shorter") {
		t.Fatalf("got %v, want the file's error", err)
	}
	srv.Close()
	if srv.patches != 0 || !srv.deleted || srv.finalized != nil {
		t.Errorf("patches %d, deleted %v, finalized %v", srv.patches, srv.deleted, srv.finalized)
	}
}

func TestCheckNamesWhyUploadsWouldFail(t *testing.T) {
	cases := []struct {
		name  string
		setup func(*fakeServer, *Client)
		want  error
	}{
		{"a token that may upload", func(*fakeServer, *Client) {}, nil},
		{"a wrong token", func(_ *fakeServer, c *Client) { c.Token = "cp_wrong" }, ErrTokenRejected},
		{"no token", func(_ *fakeServer, c *Client) { c.Token = "" }, ErrTokenRejected},
		{"a token that may only read", func(s *fakeServer, _ *Client) { s.scopes = []string{"read"} }, ErrTokenRejected},
		{"an open server", func(s *fakeServer, _ *Client) { s.open = true }, nil},
		{"an open server with an upload password", func(s *fakeServer, _ *Client) { s.open, s.protected = true, true }, ErrTokenRejected},
		{"a server that is gone", func(s *fakeServer, _ *Client) { s.Close() }, ErrUnreachable},
		{"something else at the address", func(s *fakeServer, c *Client) { c.Base = s.URL + "/nothing" }, ErrUnreachable},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			srv := newFakeServer(t)
			c := &Client{Base: srv.URL, Token: apiToken}
			tc.setup(srv, c)
			err := c.Check(context.Background())
			if tc.want == nil && err != nil || !errors.Is(err, tc.want) {
				t.Errorf("got %v, want %v", err, tc.want)
			}
		})
	}
}

func TestDeleteTakesTheShareDownWithItsManageToken(t *testing.T) {
	srv := newFakeServer(t)
	c := &Client{Base: srv.URL, Token: apiToken}
	sh, err := c.Share(context.Background(), []File{memFile("a.txt", "", []byte("a"))}, Options{}, nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := c.Delete(context.Background(), sh.Link, sh.Manage); err != nil {
		t.Fatal(err)
	}
	if srv.revoked != "Xk3pQ9" {
		t.Fatalf("revoked %q, want Xk3pQ9", srv.revoked)
	}
	if err := c.Delete(context.Background(), sh.Link, sh.Manage); err != nil {
		t.Errorf("deleting a share that is gone already: %v", err)
	}
}
