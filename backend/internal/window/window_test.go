//go:build desktop

package window

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/database/users"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/desktop"
)

type plainApp struct{}

func (plainApp) AutoUpdate() bool         { return true }
func (plainApp) SetAutoUpdate(bool) error { return nil }
func (plainApp) UpdateReady() string      { return "" }
func (plainApp) Restart()                 {}

type windowApp struct {
	plainApp
	maximised, minimised, closed bool
}

func (a *windowApp) WindowMaximised() bool  { return a.maximised }
func (a *windowApp) MaximiseWindow(on bool) { a.maximised = on }
func (a *windowApp) MinimiseWindow()        { a.minimised = true }
func (a *windowApp) CloseWindow()           { a.closed = true }

type lookApp struct {
	windowApp
	open  []bool
	shape desktop.Shape
	reset bool
	pins  int
}

func (a *lookApp) OpenQuickLook(open bool)        { a.open = append(a.open, open) }
func (a *lookApp) ShapeQuickLook(s desktop.Shape) { a.shape = s }
func (a *lookApp) ResetQuickLook()                { a.reset = true }
func (a *lookApp) PinQuickLook()                  { a.pins++ }

type accentApp struct {
	plainApp
	accent string
}

func (a *accentApp) SystemAccent() string { return a.accent }

func server(t *testing.T, app desktop.App) *httptest.Server {
	t.Helper()
	desktop.Use(app, desktop.Options{})
	t.Cleanup(func() { desktop.Use(nil, desktop.Options{}) })
	r := v1.NewRouter(v1.Deps{}, func(http.ResponseWriter, *http.Request) (*users.User, error) {
		return &users.User{Username: "jdp"}, nil
	})
	Routes(r)
	h, err := r.Handler()
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return srv
}

func call(t *testing.T, srv *httptest.Server, method, path string, body any) (int, map[string]any) {
	t.Helper()
	var in bytes.Buffer
	if body != nil {
		_ = json.NewEncoder(&in).Encode(body)
	}
	req, _ := http.NewRequest(method, srv.URL+path, &in)
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var out map[string]any
	_ = json.NewDecoder(resp.Body).Decode(&out)
	return resp.StatusCode, out
}

func TestTheButtonsWorkTheWindow(t *testing.T) {
	app := &windowApp{}
	srv := server(t, app)
	if status, _ := call(t, srv, http.MethodPut, "/window", state{Maximised: true}); status != http.StatusNoContent || !app.maximised {
		t.Fatalf("maximise: %d %+v", status, app)
	}
	if status, got := call(t, srv, http.MethodGet, "/window", nil); status != http.StatusOK || got["maximised"] != true {
		t.Fatalf("state: %d %v", status, got)
	}
	if status, _ := call(t, srv, http.MethodPut, "/window", state{}); status != http.StatusNoContent || app.maximised {
		t.Fatalf("restore: %d %+v", status, app)
	}
	if status, _ := call(t, srv, http.MethodPost, "/window/minimise", nil); status != http.StatusNoContent || !app.minimised {
		t.Fatalf("minimise: %d %+v", status, app)
	}
	if status, _ := call(t, srv, http.MethodPost, "/window/close", nil); status != http.StatusNoContent || !app.closed {
		t.Fatalf("close: %d %+v", status, app)
	}
}

func TestWithoutAWindowTheButtonsAreDesktopOnly(t *testing.T) {
	for name, app := range map[string]desktop.App{"no app": nil, "older app": plainApp{}} {
		srv := server(t, app)
		for _, op := range []struct{ method, path string }{
			{http.MethodGet, "/window"},
			{http.MethodPut, "/window"},
			{http.MethodPost, "/window/minimise"},
			{http.MethodPost, "/window/close"},
		} {
			if status, got := call(t, srv, op.method, op.path, state{}); status != http.StatusNotFound || got["code"] != "desktopOnly" {
				t.Errorf("%s %s %s: %d %v", name, op.method, op.path, status, got)
			}
		}
	}
}

func TestTheQuickLookOpensAndTakesTheShapeOfItsFile(t *testing.T) {
	app := &lookApp{}
	srv := server(t, app)
	if status, _ := call(t, srv, http.MethodGet, "/window/quicklook", nil); status != http.StatusNoContent {
		t.Fatalf("offered: %d", status)
	}
	if status, _ := call(t, srv, http.MethodPut, "/window/quicklook", map[string]bool{"open": true}); status != http.StatusNoContent {
		t.Fatalf("open: %d", status)
	}
	if status, _ := call(t, srv, http.MethodPut, "/window/quicklook/shape", desktop.Shape{Ratio: 1.5}); status != http.StatusNoContent || app.shape.Ratio != 1.5 {
		t.Fatalf("shape: %d %+v", status, app.shape)
	}
	song := map[string]any{"ratio": 0, "need": 640, "beside": 30, "below": 200}
	if status, _ := call(t, srv, http.MethodPut, "/window/quicklook/shape", song); status != http.StatusNoContent || app.shape != (desktop.Shape{Need: 640, Beside: 30, Below: 200}) {
		t.Fatalf("song: %d %+v", status, app.shape)
	}
	if status, _ := call(t, srv, http.MethodPut, "/window/quicklook", map[string]bool{"open": false}); status != http.StatusNoContent {
		t.Fatalf("close: %d", status)
	}
	if want := []bool{true, false}; len(app.open) != 2 || app.open[0] != want[0] || app.open[1] != want[1] {
		t.Fatalf("opened %v", app.open)
	}
}

func TestTheQuickLookGoesBackToItsFirstSizeAndPlace(t *testing.T) {
	app := &lookApp{}
	srv := server(t, app)
	if status, _ := call(t, srv, http.MethodPost, "/window/quicklook/reset", nil); status != http.StatusNoContent || !app.reset {
		t.Fatalf("reset: %d %v", status, app.reset)
	}
}

func TestAPinnedQuickLookStaysOpenAndTheNextOneGetsAWindowOfItsOwn(t *testing.T) {
	app := &lookApp{}
	srv := server(t, app)
	if status, _ := call(t, srv, http.MethodPost, "/window/quicklook/pin", nil); status != http.StatusNoContent || app.pins != 1 {
		t.Fatalf("pin: %d %d", status, app.pins)
	}
}

// A desktop app without a window for the quick look, as on macOS, keeps it in
// the page.
func TestWithoutItsOwnWindowTheQuickLookStaysInThePage(t *testing.T) {
	srv := server(t, &windowApp{})
	for _, op := range []struct{ method, path string }{
		{http.MethodGet, "/window/quicklook"},
		{http.MethodPut, "/window/quicklook"},
		{http.MethodPut, "/window/quicklook/shape"},
		{http.MethodPost, "/window/quicklook/reset"},
		{http.MethodPost, "/window/quicklook/pin"},
	} {
		if status, got := call(t, srv, op.method, op.path, map[string]any{}); status != http.StatusNotFound || got["code"] != "desktopOnly" {
			t.Errorf("%s %s: %d %v", op.method, op.path, status, got)
		}
	}
}

func TestTheWindowTellsTheSystemsAccent(t *testing.T) {
	app := &accentApp{accent: "#0078D7"}
	srv := server(t, app)
	if status, got := call(t, srv, http.MethodGet, "/window/accent", nil); status != http.StatusOK || got["accent"] != "#0078D7" {
		t.Fatalf("accent: %d %v", status, got)
	}
	app.accent = ""
	if status, got := call(t, srv, http.MethodGet, "/window/accent", nil); status != http.StatusOK || got["accent"] != "" {
		t.Fatalf("no accent: %d %v", status, got)
	}
}

func TestAnAppThatCannotReadTheAccentHasNone(t *testing.T) {
	for name, app := range map[string]desktop.App{"no app": nil, "older app": plainApp{}} {
		srv := server(t, app)
		if status, got := call(t, srv, http.MethodGet, "/window/accent", nil); status != http.StatusNotFound || got["code"] != "desktopOnly" {
			t.Errorf("%s: %d %v", name, status, got)
		}
	}
}
