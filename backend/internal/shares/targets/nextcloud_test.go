package targets

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// fakeNextcloud answers like a Nextcloud server for the account anna with
// the login name anna@example.org and the app password secret.
type fakeNextcloud struct {
	t *testing.T

	mu          sync.Mutex
	files       map[string]string
	dirs        map[string]bool
	shares      map[string]url.Values
	publicLinks bool
}

func newFakeNextcloud(t *testing.T) (*fakeNextcloud, *httptest.Server) {
	f := &fakeNextcloud{t: t, files: map[string]string{}, dirs: map[string]bool{"/": true}, shares: map[string]url.Values{}, publicLinks: true}
	srv := httptest.NewServer(f)
	t.Cleanup(srv.Close)
	return f, srv
}

func (f *fakeNextcloud) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if user, pass, _ := r.BasicAuth(); user != "anna@example.org" || pass != "secret" {
		w.WriteHeader(http.StatusUnauthorized)
		return
	}
	ocs := func(status int, data any) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(map[string]any{"ocs": map[string]any{"meta": map[string]any{"statuscode": status, "message": "OK"}, "data": data}})
	}
	if strings.HasPrefix(r.URL.Path, "/ocs/") && r.Header.Get("OCS-APIRequest") != "true" {
		f.t.Errorf("%s %s without OCS-APIRequest", r.Method, r.URL.Path)
	}
	const dav = "/remote.php/dav/files/anna"
	switch {
	case r.URL.Path == "/ocs/v2.php/cloud/user":
		ocs(http.StatusOK, map[string]any{"id": "anna", "display-name": "Anna"})
	case r.URL.Path == "/ocs/v2.php/cloud/capabilities":
		ocs(http.StatusOK, map[string]any{"capabilities": map[string]any{"files_sharing": map[string]any{"public": map[string]any{"enabled": f.publicLinks}}}})
	case r.URL.Path == "/ocs/v2.php/apps/files_sharing/api/v1/shares" && r.Method == http.MethodPost:
		_ = r.ParseForm()
		if r.PostForm.Get("password") == "kurz" {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusForbidden)
			_ = json.NewEncoder(w).Encode(map[string]any{"ocs": map[string]any{"meta": map[string]any{"statuscode": 403, "message": "Password needs to be at least 10 characters long"}, "data": []any{}}})
			return
		}
		id := strconv.Itoa(len(f.shares) + 7)
		f.shares[id] = r.PostForm
		ocs(http.StatusOK, map[string]any{"id": id, "url": "https://cloud.example.org/s/tok" + id, "token": "tok" + id})
	case strings.HasPrefix(r.URL.Path, "/ocs/v2.php/apps/files_sharing/api/v1/shares/") && r.Method == http.MethodDelete:
		id := strings.TrimPrefix(r.URL.Path, "/ocs/v2.php/apps/files_sharing/api/v1/shares/")
		if _, ok := f.shares[id]; !ok {
			ocs(http.StatusNotFound, []any{})
			return
		}
		delete(f.shares, id)
		ocs(http.StatusOK, []any{})
	case strings.HasPrefix(r.URL.Path, dav):
		f.dav(w, r, "/"+strings.Trim(strings.TrimPrefix(r.URL.Path, dav), "/"))
	default:
		w.WriteHeader(http.StatusNotFound)
	}
}

func (f *fakeNextcloud) dav(w http.ResponseWriter, r *http.Request, p string) {
	parent := p[:strings.LastIndex(p, "/")]
	if parent == "" {
		parent = "/"
	}
	switch r.Method {
	case "PROPFIND":
		if _, file := f.files[p]; !file && !f.dirs[p] {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		w.WriteHeader(http.StatusMultiStatus)
	case "MKCOL":
		switch {
		case f.dirs[p]:
			w.WriteHeader(http.StatusMethodNotAllowed)
		case !f.dirs[parent]:
			w.WriteHeader(http.StatusConflict)
		default:
			f.dirs[p] = true
			w.WriteHeader(http.StatusCreated)
		}
	case http.MethodPut:
		if !f.dirs[parent] {
			w.WriteHeader(http.StatusConflict)
			return
		}
		b, _ := io.ReadAll(r.Body)
		if r.ContentLength != int64(len(b)) {
			f.t.Errorf("PUT %s said %d bytes and sent %d", p, r.ContentLength, len(b))
		}
		f.files[p] = string(b)
		w.WriteHeader(http.StatusCreated)
	case http.MethodDelete:
		for k := range f.files {
			if k == p || strings.HasPrefix(k, p+"/") {
				delete(f.files, k)
			}
		}
		for k := range f.dirs {
			if k == p || strings.HasPrefix(k, p+"/") {
				delete(f.dirs, k)
			}
		}
		w.WriteHeader(http.StatusNoContent)
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
}

func openNextcloud(t *testing.T, base, pass string) Target {
	t.Helper()
	tg, err := Dialer{Client: http.DefaultClient}.Open(Account{Kind: Nextcloud, Address: base + "/", User: "anna@example.org", Token: pass})
	if err != nil {
		t.Fatal(err)
	}
	return tg
}

func TestNextcloudCheckPassesWithAnAppPassword(t *testing.T) {
	_, srv := newFakeNextcloud(t)
	if err := openNextcloud(t, srv.URL, "secret").Check(context.Background()); err != nil {
		t.Fatal(err)
	}
}

func TestNextcloudCheckNamesAWrongPassword(t *testing.T) {
	_, srv := newFakeNextcloud(t)
	wantCode(t, openNextcloud(t, srv.URL, "falsch").Check(context.Background()), "tokenRejected")
}

func TestNextcloudCheckNamesAServerWithoutPublicLinks(t *testing.T) {
	f, srv := newFakeNextcloud(t)
	f.publicLinks = false
	wantCode(t, openNextcloud(t, srv.URL, "secret").Check(context.Background()), "noPublicLinks")
}

func TestNextcloudCheckNamesAnAddressNobodyAnswers(t *testing.T) {
	_, srv := newFakeNextcloud(t)
	srv.Close()
	wantCode(t, openNextcloud(t, srv.URL, "secret").Check(context.Background()), "unreachable")
}

func TestNextcloudSharesAFolderWithItsTree(t *testing.T) {
	f, srv := newFakeNextcloud(t)
	tg := openNextcloud(t, srv.URL, "secret")
	files := []File{memFile("strand.jpg", "sonne"), memFile("2025/meer.jpg", "wellen")}
	link, err := tg.Share(context.Background(), "Urlaub", files, Options{Expiry: 48 * time.Hour, Password: "lang genug"})
	if err != nil {
		t.Fatal(err)
	}
	if link.URL != "https://cloud.example.org/s/tok7" {
		t.Errorf("link %q", link.URL)
	}
	if got := f.files["/CannonCommander/Geteilt/Urlaub/2025/meer.jpg"]; got != "wellen" {
		t.Errorf("meer.jpg holds %q, files %v", got, f.files)
	}
	share := f.shares["7"]
	if share.Get("path") != "/CannonCommander/Geteilt/Urlaub" || share.Get("shareType") != "3" || share.Get("permissions") != "1" {
		t.Errorf("share %v", share)
	}
	if share.Get("password") != "lang genug" || share.Get("expireDate") != time.Now().Add(48*time.Hour).UTC().Format("2006-01-02") {
		t.Errorf("share %v", share)
	}
}

func TestNextcloudGivesASecondShareOfTheSameNameItsOwnFolder(t *testing.T) {
	f, srv := newFakeNextcloud(t)
	tg := openNextcloud(t, srv.URL, "secret")
	for _, content := range []string{"eins", "zwei"} {
		if _, err := tg.Share(context.Background(), "bericht.pdf", []File{memFile("bericht.pdf", content)}, Options{}); err != nil {
			t.Fatal(err)
		}
	}
	if f.files["/CannonCommander/Geteilt/bericht.pdf"] != "eins" || f.files["/CannonCommander/Geteilt/bericht (1).pdf"] != "zwei" {
		t.Errorf("files %v", f.files)
	}
	if f.shares["8"].Get("path") != "/CannonCommander/Geteilt/bericht (1).pdf" {
		t.Errorf("second share %v", f.shares["8"])
	}
}

func TestNextcloudPassesOnWhyItRefusesAShare(t *testing.T) {
	_, srv := newFakeNextcloud(t)
	_, err := openNextcloud(t, srv.URL, "secret").Share(context.Background(), "a.txt", []File{memFile("a.txt", "a")}, Options{Password: "kurz"})
	p := wantCode(t, err, "targetRefused")
	if p.Params["reason"] != "Password needs to be at least 10 characters long" {
		t.Errorf("params %v", p.Params)
	}
}

func TestNextcloudRevokeTakesTheShareAndTheFilesDown(t *testing.T) {
	f, srv := newFakeNextcloud(t)
	tg := openNextcloud(t, srv.URL, "secret")
	link, err := tg.Share(context.Background(), "Urlaub", []File{memFile("strand.jpg", "sonne")}, Options{})
	if err != nil {
		t.Fatal(err)
	}
	if err := tg.Revoke(context.Background(), link); err != nil {
		t.Fatal(err)
	}
	if len(f.shares) != 0 || f.dirs["/CannonCommander/Geteilt/Urlaub"] || len(f.files) != 0 {
		t.Errorf("left shares %v, files %v", f.shares, f.files)
	}
	if err := tg.Revoke(context.Background(), link); err != nil {
		t.Errorf("a second revoke: %v", err)
	}
}
