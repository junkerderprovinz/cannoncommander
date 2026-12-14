package targets

import (
	"context"
	"io"
	"net/http"
	"path"
	"strings"
	"testing"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
)

// fakeRemotes keeps the files of the remote drive in memory.
type fakeRemotes struct {
	files map[string]string
	links map[string]string
}

func newFakeRemotes() *fakeRemotes {
	return &fakeRemotes{files: map[string]string{}, links: map[string]string{}}
}

func (f *fakeRemotes) CheckPublicLinks(_ context.Context, remote string) error {
	switch remote {
	case "drive":
		return nil
	case "nas":
		return v1.Coded(http.StatusBadRequest, "noPublicLinks", "sftp hands out no public links")
	}
	return v1.Coded(http.StatusBadRequest, "noRemote", "there is no such remote")
}

func (f *fakeRemotes) Exists(_ context.Context, remote, p string) (bool, error) {
	for k := range f.files {
		if k == remote+":"+p || strings.HasPrefix(k, remote+":"+p+"/") {
			return true, nil
		}
	}
	return false, nil
}

func (f *fakeRemotes) Upload(_ context.Context, remote, dir, name string, r io.Reader) error {
	b, err := io.ReadAll(r)
	f.files[remote+":"+path.Join(dir, name)] = string(b)
	return err
}

func (f *fakeRemotes) PublicLink(_ context.Context, remote, p string) (string, error) {
	link := "https://drive.example.org/" + strings.ReplaceAll(p, " ", "_")
	f.links[remote+":"+p] = link
	return link, nil
}

func (f *fakeRemotes) Remove(_ context.Context, remote, p string) error {
	for k := range f.files {
		if k == remote+":"+p || strings.HasPrefix(k, remote+":"+p+"/") {
			delete(f.files, k)
		}
	}
	return nil
}

func openRclone(t *testing.T, f *fakeRemotes, remote string) Target {
	t.Helper()
	tg, err := Dialer{Remotes: f}.Open(Account{Kind: Rclone, Remote: remote})
	if err != nil {
		t.Fatal(err)
	}
	return tg
}

func TestRcloneCheckNeedsARemoteWithPublicLinks(t *testing.T) {
	f := newFakeRemotes()
	if err := openRclone(t, f, "drive").Check(context.Background()); err != nil {
		t.Fatal(err)
	}
	wantCode(t, openRclone(t, f, "nas").Check(context.Background()), "noPublicLinks")
}

func TestRcloneWithoutRcloneIsUnavailable(t *testing.T) {
	_, err := Dialer{}.Open(Account{Kind: Rclone, Remote: "drive"})
	wantCode(t, err, "unavailable")
}

func TestRcloneCopiesAFolderAndLinksIt(t *testing.T) {
	f := newFakeRemotes()
	files := []File{memFile("strand.jpg", "sonne"), memFile("2025/meer.jpg", "wellen")}
	link, err := openRclone(t, f, "drive").Share(context.Background(), "Urlaub", files, Options{})
	if err != nil {
		t.Fatal(err)
	}
	if f.files["drive:CannonCommander/Geteilt/Urlaub/2025/meer.jpg"] != "wellen" || f.files["drive:CannonCommander/Geteilt/Urlaub/strand.jpg"] != "sonne" {
		t.Errorf("files %v", f.files)
	}
	if link.URL != "https://drive.example.org/CannonCommander/Geteilt/Urlaub" {
		t.Errorf("link %q", link.URL)
	}
}

func TestRcloneLinksASingleFileItself(t *testing.T) {
	f := newFakeRemotes()
	tg := openRclone(t, f, "drive")
	for range 2 {
		if _, err := tg.Share(context.Background(), "bericht.pdf", []File{memFile("bericht.pdf", "%PDF")}, Options{}); err != nil {
			t.Fatal(err)
		}
	}
	if f.links["drive:CannonCommander/Geteilt/bericht.pdf"] == "" || f.links["drive:CannonCommander/Geteilt/bericht (1).pdf"] == "" {
		t.Errorf("links %v", f.links)
	}
}

func TestRcloneRevokeRemovesTheCopy(t *testing.T) {
	f := newFakeRemotes()
	tg := openRclone(t, f, "drive")
	link, err := tg.Share(context.Background(), "Urlaub", []File{memFile("strand.jpg", "sonne")}, Options{})
	if err != nil {
		t.Fatal(err)
	}
	if err := tg.Revoke(context.Background(), link); err != nil {
		t.Fatal(err)
	}
	if len(f.files) != 0 {
		t.Errorf("left %v", f.files)
	}
}
