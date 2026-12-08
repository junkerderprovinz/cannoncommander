//go:build windows || (linux && gtk3)

package main

import (
	"log"
	"sync"
	"sync/atomic"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"github.com/junkerderprovinz/cannoncommander/backend/pkg/desktop"
)

// lookWait is how long an opening quick look waits for its page to tell the
// shape of the file before it shows anyway.
const lookWait = 300 * time.Millisecond

// quickLook is the quick look's own window, made once and then hidden and
// shown again, so a look opens at once. The main window's page opens and
// closes it, and the window's own page tells the shape of what it shows; see
// frontend/src/features/quicklook/desktop.ts.
type quickLook struct {
	app   *application.App
	main  *application.WebviewWindow
	state *stateStore
	url   string

	mu     sync.Mutex
	win    *application.WebviewWindow
	wanted bool
	shown  bool
	shape  desktop.Shape
	// fresh says the page told the shape since the window last hid.
	fresh bool
	// pulled says someone gave the window a height of their own, which a
	// text keeps until a file with a shape of its own comes.
	pulled bool
	chosen application.Rect
	placed application.Rect
}

type looks struct{ look atomic.Pointer[quickLook] }

var _ desktop.QuickLook = (*shell)(nil)

func (s *shell) OpenQuickLook(open bool) { s.look.Load().open(open) }

func (s *shell) ShapeQuickLook(sh desktop.Shape) { s.look.Load().reshape(sh) }

func (s *shell) ResetQuickLook() { s.look.Load().reset() }

// followQuickLook gives the main window its quick look. It hides while the
// main window waits in the tray. A hidden window still keeps a Wails app
// running, so the app ends itself when the main window closes for good. Call
// it before followWindow, whose hook stops a close that only hides.
func (s *shell) followQuickLook(main *application.WebviewWindow, url string) {
	q := &quickLook{app: s.app, main: main, state: s.state, url: url}
	s.look.Store(q)
	main.RegisterHook(events.Common.WindowClosing, func(*application.WindowEvent) {
		if s.app.Context().Err() != nil {
			return
		}
		if s.keep.Load() {
			q.dismiss()
			return
		}
		s.app.Quit()
	})
}

// window makes the window on first use, which comes from the main window's
// page once it runs, so the server answers and the cookie is set.
func (q *quickLook) window() *application.WebviewWindow {
	if q.win != nil {
		return q.win
	}
	w := q.app.Window.NewWithOptions(lookOptions(q.url))
	dropPlaceholdersOnLoad(w)
	w.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		if q.app.Context().Err() != nil {
			return
		}
		e.Cancel()
		q.dismiss()
	})
	followSettling(w, q.settle)
	q.win = w
	return w
}

func (q *quickLook) open(on bool) {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.window()
	q.wanted = on
	if !on {
		q.hide()
		return
	}
	if q.shown {
		return
	}
	if q.fresh {
		q.show()
		return
	}
	time.AfterFunc(lookWait, func() {
		q.mu.Lock()
		defer q.mu.Unlock()
		if q.wanted && !q.shown {
			q.show()
		}
	})
}

func (q *quickLook) reshape(s desktop.Shape) {
	q.mu.Lock()
	defer q.mu.Unlock()
	q.shape, q.fresh = s, true
	if s.Ratio > 0 {
		q.pulled = false
	}
	if q.wanted {
		q.show()
	}
}

// reset forgets the box someone chose, so lookBox places the window as it
// first did.
func (q *quickLook) reset() {
	q.mu.Lock()
	defer q.mu.Unlock()
	if err := q.state.update(func(s *State) { s.QuickLook = Bounds{} }); err != nil {
		log.Printf("could not forget the quick look's place: %v", err)
	}
	q.pulled = false
	if q.shown {
		q.show()
	}
}

// show places the window in the shape of its file and shows it without
// taking the keyboard from the main window. The caller holds q.mu.
func (q *quickLook) show() {
	s := q.shape
	if q.pulled {
		s.Need = 0
	}
	var box application.Rect
	q.chosen, box = lookBox(q.app.Screen.GetAll(), q.state.get().QuickLook, q.main.Bounds(), s)
	keepShape(q.win, q.shape.Ratio)
	if box != q.placed || !q.shown {
		q.win.SetBounds(box)
		q.placed = box
	}
	if !q.shown {
		showQuiet(q.win, q.main)
		q.shown = true
	}
}

// hide hides the window. The caller holds q.mu.
func (q *quickLook) hide() {
	if q.shown {
		q.win.Hide()
	}
	q.shown, q.fresh = false, false
}

// dismiss hides the window for the system, as on Alt+F4 or when the main
// window goes to the tray, and tells the main window's page.
func (q *quickLook) dismiss() {
	q.mu.Lock()
	q.wanted = false
	q.hide()
	q.mu.Unlock()
	desktop.Emit("quicklookClosed", nil)
}

// settle keeps what somebody made of the window by moving or pulling it,
// and fits the file into it again.
func (q *quickLook) settle() {
	q.mu.Lock()
	defer q.mu.Unlock()
	if !q.shown {
		return
	}
	now := q.win.Bounds()
	chosen, changed := settled(q.chosen, q.placed, now, q.shape)
	if !changed {
		return
	}
	q.pulled = q.pulled || pulledTo(q.placed, now, q.shape)
	err := q.state.update(func(s *State) {
		s.QuickLook = Bounds{X: chosen.X, Y: chosen.Y, Width: chosen.Width, Height: chosen.Height}
	})
	if err != nil {
		log.Printf("could not keep the quick look's place: %v", err)
	}
	q.placed = now
	q.show()
}
