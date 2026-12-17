package main

import (
	"math"
	"net/url"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/junkerderprovinz/cannoncommander/backend/pkg/desktop"
)

// lookMin is the smallest the quick look gets, as in the page.
const lookMin = 160

// lookOptions is the quick look's window: frameless like the main window,
// hidden until the page asks for it, and kept out of the taskbar. It cannot
// be maximised, so dragging it to the top of a screen leaves it as it is.
func lookOptions(url string) application.WebviewWindowOptions {
	return application.WebviewWindowOptions{
		Name:                "quicklook",
		Title:               "CannonCommander",
		URL:                 url,
		Width:               896,
		Height:              672,
		MinWidth:            lookMin,
		MinHeight:           lookMin,
		Frameless:           true,
		Hidden:              true,
		BackgroundColour:    application.NewRGB(0x16, 0x16, 0x16),
		MinimiseButtonState: application.ButtonHidden,
		MaximiseButtonState: application.ButtonHidden,
		Windows:             application.WindowsWindow{HiddenOnTaskbar: true},
	}
}

// lookOrder is what a quick look's page asks of its own window. It comes over
// the web view's message channel, which tells which window sent it, so a
// pinned window and the one beside it each answer for themselves.
type lookOrder int

const (
	noOrder lookOrder = iota
	orderOnTop
	orderNotOnTop
	orderClose
	orderUnpin
)

func lookOrderOf(msg string) lookOrder {
	switch msg {
	case "quicklook:top:on":
		return orderOnTop
	case "quicklook:top:off":
		return orderNotOnTop
	case "quicklook:close":
		return orderClose
	case "quicklook:unpin":
		return orderUnpin
	}
	return noOrder
}

// lookURL starts the quick look's page the way the main window starts, so
// the page gets the cookie on a navigation of its own server.
func lookURL(base, key string) string {
	return base + desktop.EnterPath + "?" + url.Values{"key": {key}, "view": {"quicklook"}}.Encode()
}

// lookBox is where the quick look opens: the box chosen for it, kept from
// last time while it is on a screen and in the middle of the main window
// otherwise, and the box it shows in the shape of its file.
func lookBox(screens []*application.Screen, kept Bounds, home application.Rect, s desktop.Shape) (chosen, box application.Rect) {
	chosen = application.Rect{X: kept.X, Y: kept.Y, Width: kept.Width, Height: kept.Height}
	room, ok := screenAt(screens, chosen)
	if kept.Width <= 0 || kept.Height <= 0 || !ok {
		room, ok = screenAt(screens, home)
		if !ok {
			room = home
		}
		w := min(896, home.Width-32)
		h := min(w*3/4, home.Height-32)
		chosen = application.Rect{X: home.X + (home.Width-w)/2, Y: home.Y + (home.Height-h)/2, Width: w, Height: h}
	}
	return chosen, shaped(chosen, s, room)
}

// screenAt is the work area of the screen under the middle of b.
func screenAt(screens []*application.Screen, b application.Rect) (application.Rect, bool) {
	x, y := b.X+b.Width/2, b.Y+b.Height/2
	for _, s := range screens {
		a := s.WorkArea
		if x >= a.X && x < a.X+a.Width && y >= a.Y && y < a.Y+a.Height {
			return a, true
		}
	}
	return application.Rect{}, false
}

// lookRoom is the share of the screen a large file takes by itself.
const lookRoom = 0.9

// shaped fits a picture or a film into the chosen box in its own shape,
// around the same middle and with the same area, so a tall picture does not
// shrink every wide one after it. One larger than that grows toward its own
// size, as far as most of the screen. A song takes the chosen height and
// only the width its cover needs, and a document the height it needs.
func shaped(b application.Rect, s desktop.Shape, room application.Rect) application.Rect {
	switch {
	case s.Ratio > 0:
		area := math.Sqrt(float64(b.Width * b.Height))
		w, h := area*math.Sqrt(s.Ratio), area/math.Sqrt(s.Ratio)
		grow := 1.0
		if s.Width > 0 {
			grow = max(1, min(float64(s.Width)/w, float64(room.Width)*lookRoom/w, float64(room.Height)*lookRoom/h))
		}
		k := min(grow, float64(room.Width)/w, float64(room.Height)/h)
		w, h = w*k, h*k
		return onRoom(application.Rect{
			X: b.X + int(math.Round((float64(b.Width)-w)/2)), Y: b.Y + int(math.Round((float64(b.Height)-h)/2)),
			Width: int(math.Round(w)), Height: int(math.Round(h)),
		}, room)
	case s.Below > 0:
		side := max(lookMin-s.Beside, min(b.Height, room.Height)-s.Below)
		side = min(side, room.Width-s.Beside)
		w, h := side+s.Beside, side+s.Below
		return onRoom(application.Rect{X: b.X + (b.Width-w)/2, Y: b.Y + (b.Height-h)/2, Width: w, Height: h}, room)
	case s.Need > 0:
		h := max(lookMin, s.Need)
		return onRoom(application.Rect{X: b.X, Y: b.Y + (b.Height-h)/2, Width: b.Width, Height: h}, room)
	}
	return onRoom(b, room)
}

func onRoom(b, room application.Rect) application.Rect {
	w, h := min(b.Width, room.Width), min(b.Height, room.Height)
	return application.Rect{
		X: max(room.X, min(b.X, room.X+room.Width-w)), Y: max(room.Y, min(b.Y, room.Y+room.Height-h)),
		Width: w, Height: h,
	}
}

// near says a and b differ by no more than a scaled screen rounds a box the
// app sets.
func near(a, b int) bool { return a-b <= 2 && b-a <= 2 }

// settled is the chosen box after the window ended at now, where the app
// last placed it at placed. A resize chooses the new size; a move takes the
// chosen size along, so the next picture fits into it around the new middle.
// A song's width follows from its height, so resizing one chooses only the
// height.
func settled(chosen, placed, now application.Rect, s desktop.Shape) (application.Rect, bool) {
	sized := near(now.Width, placed.Width) && near(now.Height, placed.Height)
	if sized && near(now.X, placed.X) && near(now.Y, placed.Y) {
		return chosen, false
	}
	if !sized && s.Below > 0 {
		return application.Rect{X: now.X + (now.Width-chosen.Width)/2, Y: now.Y, Width: chosen.Width, Height: now.Height}, true
	}
	if !sized {
		return now, true
	}
	return application.Rect{
		X: now.X + (now.Width-chosen.Width)/2, Y: now.Y + (now.Height-chosen.Height)/2,
		Width: chosen.Width, Height: chosen.Height,
	}, true
}

// resizedTo reports whether someone pulled a picture, a film or a page to
// another size, which it then keeps instead of growing toward its own.
func resizedTo(placed, now application.Rect, s desktop.Shape) bool {
	return s.Ratio > 0 && !(near(now.Width, placed.Width) && near(now.Height, placed.Height))
}

// pulledTo reports whether someone pulled a text or the like to another
// height, which then wins over the height its content needs.
func pulledTo(placed, now application.Rect, s desktop.Shape) bool {
	return s.Ratio == 0 && s.Below == 0 && !near(now.Height, placed.Height)
}
