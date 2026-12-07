//go:build desktop

package system

import (
	"context"
	"strings"
	"testing"

	"github.com/junkerderprovinz/cannoncommander/backend/pkg/desktop"
)

type switchApp struct {
	desktopApp
	on bool
}

func (a *switchApp) AutoUpdate() bool { return a.on }

func (a *switchApp) SetAutoUpdate(on bool) error {
	a.on = on
	return nil
}

func savedWith(t *testing.T, f *fixture, raw string) {
	t.Helper()
	if _, err := f.svc.store.db.Exec(`INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, 0)`, appKey, raw); err != nil {
		t.Fatal(err)
	}
}

func stored(t *testing.T, f *fixture) string {
	t.Helper()
	var raw string
	if err := f.svc.store.db.QueryRow(`SELECT value FROM app_settings WHERE key = ?`, appKey).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	return raw
}

// Whoever turned off the automatic look for updates wanted none fetched
// either, so the one switch that does both starts off for them.
func TestAnAutoCheckTurnedOffTurnsOffUpdatingAutomatically(t *testing.T) {
	for _, tc := range []struct {
		saved   string
		was, is bool
	}{
		{`{"updates":{"autoCheck":false},"logLevel":"info"}`, true, false},
		{`{"updates":{"autoCheck":true},"logLevel":"info"}`, true, true},
		{`{"updates":{"autoCheck":true},"logLevel":"info"}`, false, false},
		{`{"logLevel":"info"}`, true, true},
	} {
		f := newFixture(t)
		app := &switchApp{on: tc.was}
		desktop.Use(app, desktop.Options{})
		t.Cleanup(func() { desktop.Use(nil, desktop.Options{}) })
		savedWith(t, f, tc.saved)

		var doc map[string]any
		if code := f.call("jdp", "GET", "/admin/app", "", &doc); code != 200 {
			t.Fatalf("%s: %d", tc.saved, code)
		}
		if app.on != tc.is || doc["updates"].(map[string]any)["autoUpdate"] != tc.is {
			t.Fatalf("%s with the switch at %v: app %v, page %v", tc.saved, tc.was, app.on, doc["updates"])
		}
		if raw := stored(t, f); strings.Contains(raw, "autoCheck") {
			t.Fatalf("%s is kept as %s", tc.saved, raw)
		}
	}
}

// The fold happens once: a switch turned on afterwards stays on through the
// next start.
func TestTheFoldedSwitchStaysAsItIsSetAfterwards(t *testing.T) {
	f := newFixture(t)
	app := &switchApp{on: true}
	desktop.Use(app, desktop.Options{})
	t.Cleanup(func() { desktop.Use(nil, desktop.Options{}) })
	savedWith(t, f, `{"updates":{"autoCheck":false},"logLevel":"info"}`)

	if _, err := f.svc.store.get(context.Background()); err != nil || app.on {
		t.Fatalf("folded to %v, %v", app.on, err)
	}
	if code := f.call("jdp", "PUT", "/admin/app", `{"updates":{"autoUpdate":true}}`, nil); code != 200 || !app.on {
		t.Fatalf("turning it on: %d, %v", code, app.on)
	}
	again := &store{db: f.svc.store.db}
	if _, err := again.get(context.Background()); err != nil || !app.on {
		t.Fatalf("after the next start the switch is %v, %v", app.on, err)
	}
}
