//go:build desktop

// Package window lets the page work the desktop app's main window from the
// title bar it draws itself on Windows and Linux.
package window

import (
	_ "embed"
	"net/http"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/desktop"
)

//go:embed openapi.yaml
var contract []byte

var errNotOffered = v1.Coded(http.StatusNotFound, "desktopOnly", "only the desktop app has a window")

// Routes registers the contract and the handlers.
func Routes(r *v1.Router) {
	r.Contract("window", contract)
	r.Handle("GET /window", get)
	r.Handle("PUT /window", put)
	r.Handle("POST /window/minimise", minimise)
	r.Handle("POST /window/close", closeWindow)
	r.Handle("GET /window/accent", accent)
	r.Handle("GET /window/quicklook", lookOffered)
	r.Handle("PUT /window/quicklook", openLook)
	r.Handle("PUT /window/quicklook/shape", shapeLook)
	r.Handle("POST /window/quicklook/reset", resetLook)
	r.Handle("POST /window/quicklook/pin", pinLook)
}

type state struct {
	Maximised bool `json:"maximised"`
}

func app() (desktop.Window, error) {
	w, ok := desktop.Current().(desktop.Window)
	if !ok {
		return nil, errNotOffered
	}
	return w, nil
}

// get is GET /window.
func get(w http.ResponseWriter, r *http.Request) error {
	win, err := app()
	if err != nil {
		return err
	}
	return v1.WriteJSON(w, r, http.StatusOK, state{Maximised: win.WindowMaximised()})
}

// put is PUT /window.
func put(w http.ResponseWriter, r *http.Request) error {
	win, err := app()
	if err != nil {
		return err
	}
	var in state
	if err := v1.DecodeJSON(r, &in); err != nil {
		return err
	}
	win.MaximiseWindow(in.Maximised)
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// minimise is POST /window/minimise.
func minimise(w http.ResponseWriter, r *http.Request) error {
	win, err := app()
	if err != nil {
		return err
	}
	win.MinimiseWindow()
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// closeWindow is POST /window/close.
func closeWindow(w http.ResponseWriter, r *http.Request) error {
	win, err := app()
	if err != nil {
		return err
	}
	win.CloseWindow()
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// accent is GET /window/accent.
func accent(w http.ResponseWriter, r *http.Request) error {
	a, ok := desktop.Current().(desktop.Accent)
	if !ok {
		return errNotOffered
	}
	return v1.WriteJSON(w, r, http.StatusOK, map[string]string{"accent": a.SystemAccent()})
}

func quickLook() (desktop.QuickLook, error) {
	q, ok := desktop.Current().(desktop.QuickLook)
	if !ok {
		return nil, errNotOffered
	}
	return q, nil
}

// lookOffered is GET /window/quicklook.
func lookOffered(w http.ResponseWriter, r *http.Request) error {
	if _, err := quickLook(); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// openLook is PUT /window/quicklook.
func openLook(w http.ResponseWriter, r *http.Request) error {
	q, err := quickLook()
	if err != nil {
		return err
	}
	var in struct {
		Open bool `json:"open"`
	}
	if err := v1.DecodeJSON(r, &in); err != nil {
		return err
	}
	q.OpenQuickLook(in.Open)
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// shapeLook is PUT /window/quicklook/shape.
func shapeLook(w http.ResponseWriter, r *http.Request) error {
	q, err := quickLook()
	if err != nil {
		return err
	}
	var in desktop.Shape
	if err := v1.DecodeJSON(r, &in); err != nil {
		return err
	}
	q.ShapeQuickLook(in)
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// resetLook is POST /window/quicklook/reset.
func resetLook(w http.ResponseWriter, r *http.Request) error {
	q, err := quickLook()
	if err != nil {
		return err
	}
	q.ResetQuickLook()
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// pinLook is POST /window/quicklook/pin.
func pinLook(w http.ResponseWriter, r *http.Request) error {
	q, err := quickLook()
	if err != nil {
		return err
	}
	q.PinQuickLook()
	w.WriteHeader(http.StatusNoContent)
	return nil
}
