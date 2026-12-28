//go:build desktop

package system

import (
	"errors"
	"testing"

	"github.com/junkerderprovinz/cannoncommander/backend/pkg/desktop"
)

type updatingApp struct {
	desktopApp
	state desktop.UpdateState
	asked int
	err   error
}

func (a *updatingApp) UpdateState() desktop.UpdateState { return a.state }

func (a *updatingApp) UpdateNow() error {
	if a.err != nil {
		return a.err
	}
	a.asked++
	a.state = desktop.UpdateState{Running: true, Fraction: -1}
	return nil
}

func TestUpdateNowStartsTheAppsUpdateAndReportsHowItGoes(t *testing.T) {
	f := newFixture(t)
	app := &updatingApp{}
	desktop.Use(app, desktop.Options{})
	t.Cleanup(func() { desktop.Use(nil, desktop.Options{}) })

	var got desktop.UpdateState
	if code := f.call("jdp", "POST", "/admin/app/update", "", &got); code != 202 || app.asked != 1 || !got.Running || got.Fraction != -1 {
		t.Fatalf("asking: %d, asked %d times, %+v", code, app.asked, got)
	}
	app.state = desktop.UpdateState{Ready: "1.7.0"}
	got = desktop.UpdateState{}
	if code := f.call("jdp", "GET", "/admin/app/update", "", &got); code != 200 || got.Ready != "1.7.0" || got.Running {
		t.Fatalf("following: %d, %+v", code, got)
	}
}

func TestUpdateNowIsForAdmins(t *testing.T) {
	f := newFixture(t)
	app := &updatingApp{}
	desktop.Use(app, desktop.Options{})
	t.Cleanup(func() { desktop.Use(nil, desktop.Options{}) })

	if code := f.call("anna", "POST", "/admin/app/update", "", nil); code != 403 || app.asked != 0 {
		t.Fatalf("a user who is no admin: %d, asked %d times", code, app.asked)
	}
}

// The container is updated on Unraid's Docker tab and a Flatpak by the
// software centre, so neither offers Update now.
func TestUpdateNowIsOnlyForADesktopAppThatReplacesItself(t *testing.T) {
	for _, tc := range []struct {
		name   string
		app    desktop.App
		follow int
	}{
		{"the container", nil, 404},
		{"a desktop app without it", desktopApp{}, 404},
		{"a Flatpak", &updatingApp{err: errors.ErrUnsupported}, 200},
	} {
		f := newFixture(t)
		desktop.Use(tc.app, desktop.Options{})
		t.Cleanup(func() { desktop.Use(nil, desktop.Options{}) })
		if code := f.call("jdp", "POST", "/admin/app/update", "", nil); code != 404 {
			t.Errorf("%s: asking answered %d", tc.name, code)
		}
		if code := f.call("jdp", "GET", "/admin/app/update", "", nil); code != tc.follow {
			t.Errorf("%s: following answered %d", tc.name, code)
		}
	}
}
