//go:build desktop

package desktop

// Window is the app's main window, for the title bar the page draws where
// the window has no frame of its own. The server finds it on Current.
type Window interface {
	WindowMaximised() bool
	MaximiseWindow(on bool)
	MinimiseWindow()
	// CloseWindow asks as the frame's close button does, so a window that
	// waits in the tray hides instead.
	CloseWindow()
}

// Accent reads the accent colour the computer's settings name, which the
// page offers beside its own colours. The server finds it on Current.
type Accent interface {
	// SystemAccent is "#RRGGBB", or "" where the system names no colour.
	SystemAccent() string
}

// QuickLook is the quick look's own window, which the page fills and which
// floats beside the main window where the system lets a frameless window do
// so. The server finds it on Current.
type QuickLook interface {
	// OpenQuickLook shows the window, once its page has told the shape of
	// what it shows, without taking the keyboard from the main window, or
	// hides it.
	OpenQuickLook(open bool)
	// ShapeQuickLook fits the window to what it shows.
	ShapeQuickLook(s Shape)
	// ResetQuickLook forgets the size and place someone gave the window, so
	// it shows as it first did, in the middle of the main window.
	ResetQuickLook()
	// PinQuickLook leaves the window open with the file it shows, and the
	// next look opens in a window of its own.
	PinQuickLook()
}

// Shape is what the quick look fits its window to: Ratio is width over
// height for a picture or a film, Need the height in pixels a song or a
// document takes, and both are 0 for anything else. Beside and Below are
// the width and the height a song takes besides its square cover, which
// grows to fill the height chosen for the window, and 0 for anything else.
// Width and Height are the file's own size in pixels, which the window may
// grow to, and 0 where it has none.
type Shape struct {
	Ratio  float64 `json:"ratio"`
	Need   int     `json:"need"`
	Beside int     `json:"beside"`
	Below  int     `json:"below"`
	Width  int     `json:"width"`
	Height int     `json:"height"`
}
