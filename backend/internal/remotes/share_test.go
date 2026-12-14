package remotes

import (
	"context"
	"errors"
	"path"
	"strings"
	"testing"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
)

// withRemote adds a remote straight to rclone.conf and the table, the way
// tidy takes one in.
func (f *fixture) withRemote(name, typ string) {
	f.t.Helper()
	f.rc.mu.Lock()
	f.rc.sections[name] = map[string]string{"type": typ}
	f.rc.mu.Unlock()
	if err := f.s.db.insert(context.Background(), row{Name: name, Type: typ, Mount: f.root + "/" + name}); err != nil {
		f.t.Fatal(err)
	}
}

func wantProblem(t *testing.T, err error, code string) {
	t.Helper()
	var p *v1.Problem
	if !errors.As(err, &p) || p.Code != code {
		t.Fatalf("got %v, want the code %s", err, code)
	}
}

func TestOnlyARemoteWithPublicLinksCanShare(t *testing.T) {
	f := newFixture(t)
	f.withRemote("gdrive", "drive")
	f.withRemote("nas", "sftp")
	ctx := context.Background()
	if err := f.s.CheckPublicLinks(ctx, "gdrive"); err != nil {
		t.Fatal(err)
	}
	wantProblem(t, f.s.CheckPublicLinks(ctx, "nas"), "noPublicLinks")
	wantProblem(t, f.s.CheckPublicLinks(ctx, "weg"), "noRemote")
}

func TestAnUploadLandsOnTheRemoteAndGetsALink(t *testing.T) {
	f := newFixture(t)
	f.withRemote("gdrive", "drive")
	ctx := context.Background()
	if err := f.s.Upload(ctx, "gdrive", "CannonCommander/Geteilt/Urlaub", "strand.jpg", strings.NewReader("sonne")); err != nil {
		t.Fatal(err)
	}
	if got := f.rc.file("gdrive:CannonCommander/Geteilt/Urlaub/strand.jpg"); got != "sonne" {
		t.Errorf("stored %q", got)
	}
	for p, want := range map[string]bool{"CannonCommander/Geteilt/Urlaub": true, "CannonCommander/Geteilt/Urlaub/strand.jpg": true, "CannonCommander/Geteilt/Ferien": false} {
		if got, err := f.s.Exists(ctx, "gdrive", p); err != nil || got != want {
			t.Errorf("%s exists %v, %v", p, got, err)
		}
	}
	link, err := f.s.PublicLink(ctx, "gdrive", "CannonCommander/Geteilt/Urlaub")
	if err != nil || link != "https://drive.example.org/gdrive:CannonCommander/Geteilt/Urlaub" {
		t.Errorf("link %q, %v", link, err)
	}
}

func TestRemoveTakesAFolderOrAFileAway(t *testing.T) {
	f := newFixture(t)
	f.withRemote("gdrive", "drive")
	ctx := context.Background()
	for _, p := range [][2]string{{"Urlaub", "strand.jpg"}, {"Urlaub/2025", "meer.jpg"}, {"", "bericht.pdf"}} {
		if err := f.s.Upload(ctx, "gdrive", path.Join("CannonCommander/Geteilt", p[0]), p[1], strings.NewReader("x")); err != nil {
			t.Fatal(err)
		}
	}
	if err := f.s.Remove(ctx, "gdrive", "CannonCommander/Geteilt/Urlaub"); err != nil {
		t.Fatal(err)
	}
	if err := f.s.Remove(ctx, "gdrive", "CannonCommander/Geteilt/bericht.pdf"); err != nil {
		t.Fatal(err)
	}
	if err := f.s.Remove(ctx, "gdrive", "CannonCommander/Geteilt/weg"); err != nil {
		t.Errorf("removing what is gone: %v", err)
	}
	if n := f.rc.count(); n != 0 {
		t.Errorf("%d files left", n)
	}
}
