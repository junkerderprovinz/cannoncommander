package main

import (
	"log"
	"runtime"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

// openWindow opens the main window where it was left. systemFrame says the
// window manager draws its title bar.
func openWindow(app *application.App, state *stateStore, systemFrame bool) *application.WebviewWindow {
	b := state.get().Window
	opts := application.WebviewWindowOptions{
		Name:             "main",
		Title:            "CannonCommander",
		Width:            1280,
		Height:           820,
		MinWidth:         800,
		MinHeight:        520,
		BackgroundColour: application.NewRGB(0x16, 0x16, 0x16),
		URL:              "/",
		// Files dropped from other programs reach the page with their paths.
		EnableFileDrop: true,
		// On Windows and Linux the page draws the title bar in the house style
		// (frontend/src/shell/WindowControls.vue) and does the dragging and the
		// edge resizing. Windows keeps the frame's shadow, rounded corners and
		// snapping. macOS keeps its own title bar and the traffic lights people
		// expect, and so does a Linux desktop whose window manager draws one
		// regardless.
		Frameless: runtime.GOOS != "darwin" && !systemFrame,
	}
	if b.Width > 0 && b.Height > 0 {
		opts.Width, opts.Height = b.Width, b.Height
		opts.InitialPosition, opts.X, opts.Y = application.WindowXY, b.X, b.Y
		if runtime.GOOS == "linux" {
			// Without a screen Wails counts from the corner of the current
			// monitor, and the saved place counts from the whole desktop's.
			opts.Screen = &application.Screen{}
		}
	}
	// Elsewhere Wails moves a window that starts maximised off its place, so
	// bringBack does it.
	if b.Maximised && runtime.GOOS == "linux" {
		opts.StartState = application.WindowStateMaximised
	}
	w := app.Window.NewWithOptions(opts)
	dropPlaceholdersOnLoad(w)
	if runtime.GOOS == "linux" {
		// The screens are not known yet when the program reports its start.
		var once sync.Once
		w.OnWindowEvent(events.Linux.WindowLoadFinished, func(*application.WindowEvent) {
			once.Do(func() { bringBack(w, b, app.Screen.GetAll()) })
		})
	} else {
		app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(*application.ApplicationEvent) {
			bringBack(w, b, app.Screen.GetAll())
		})
	}
	// The place is kept as the window moves, since a restart or a shutdown of
	// the computer ends the program without closing the window first.
	const settles = 500 * time.Millisecond
	settle := time.AfterFunc(settles, func() { keepPlace(w, state) })
	for _, e := range []events.WindowEventType{
		events.Common.WindowDidMove, events.Common.WindowDidResize,
		events.Common.WindowMaximise, events.Common.WindowUnMaximise,
	} {
		w.OnWindowEvent(e, func(*application.WindowEvent) { settle.Reset(settles) })
	}
	w.RegisterHook(events.Common.WindowClosing, func(*application.WindowEvent) { keepPlace(w, state) })
	return w
}

// bringBack finishes what the options cannot do before the program runs: it
// fits the window to the screens and maximises it on Windows and macOS.
func bringBack(w *application.WebviewWindow, b Bounds, screens []*application.Screen) {
	if b.Maximised && runtime.GOOS == "linux" {
		return
	}
	areas := make([]application.Rect, 0, len(screens))
	for _, s := range screens {
		areas = append(areas, s.WorkArea)
	}
	if b.Width == 0 || b.Height == 0 {
		r := w.Bounds()
		b.X, b.Y, b.Width, b.Height = r.X, r.Y, r.Width, r.Height
	} else if runtime.GOOS == "darwin" {
		// A new window gets its title bar on top of the height asked for.
		w.SetSize(b.Width, b.Height)
		w.SetPosition(b.X, b.Y)
	}
	if fit := b.fitted(areas); fit != b {
		w.SetSize(fit.Width, fit.Height)
		w.SetPosition(fit.X, fit.Y)
	}
	if b.Maximised {
		w.Maximise()
	}
}

// fitted is b on the screens there are. A window too large for its screen is
// made smaller and centred, and so is one without enough title bar on any
// screen to drag it by.
func (b Bounds) fitted(areas []application.Rect) Bounds {
	// A window snapped to the edge reaches past it with its invisible frame.
	const bar, grip, frame = 40, 120, 20
	if len(areas) == 0 {
		return b
	}
	home, found := areas[0], false
	for _, a := range areas {
		across := min(b.X+b.Width, a.X+a.Width) - max(b.X, a.X)
		if across >= grip && b.Y > a.Y-frame && b.Y+bar <= a.Y+a.Height {
			home, found = a, true
			break
		}
	}
	if found && b.Width <= home.Width+frame && b.Height <= home.Height+frame {
		return b
	}
	b.Width, b.Height = min(b.Width, home.Width), min(b.Height, home.Height)
	b.X, b.Y = home.X+(home.Width-b.Width)/2, home.Y+(home.Height-b.Height)/2
	return b
}

// left is b after the window was left at r. A maximised window keeps the place
// it goes back to.
func (b Bounds) left(r application.Rect, maximised bool) Bounds {
	if maximised {
		b.Maximised = true
		return b
	}
	return Bounds{X: r.X, Y: r.Y, Width: r.Width, Height: r.Height}
}

// keepPlace saves where the window is.
func keepPlace(w *application.WebviewWindow, state *stateStore) {
	if !w.IsVisible() || w.IsMinimised() || w.IsFullscreen() {
		return
	}
	before := state.get().Window
	at := before.left(w.Bounds(), w.IsMaximised())
	if at == before {
		return
	}
	if err := state.update(func(s *State) { s.Window = at }); err != nil {
		log.Printf("could not keep the window's place: %v", err)
	}
}
