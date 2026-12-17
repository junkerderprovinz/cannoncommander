package main

import (
	"math"
	"sync"
	"unsafe"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
	"github.com/wailsapp/wails/v3/pkg/w32"
)

const (
	dwmwaWindowCornerPreference w32.DWMWINDOWATTRIBUTE = 33
	dwmwcpRound                 uint32                 = 2
)

// The edges WM_SIZING names in its wParam.
const (
	wmszLeft = iota + 1
	wmszRight
	wmszTop
	wmszTopLeft
	wmszTopRight
	wmszBottom
	wmszBottomLeft
	wmszBottomRight
)

// The window procedure runs on the UI thread, which must not wait for the
// quick look's lock, so the shape of each quick look's window reaches it
// here, by the window's handle.
var lookRatios sync.Map

var lookInterceptor = keepLookShape

// showQuiet shows w without activating it, so the keyboard stays in the main
// window's list. Owned by the main window, it stays above it, minimises with
// it and is left out of Alt+Tab. Windows 11 rounds its corners.
func showQuiet(w, owner *application.WebviewWindow) {
	hwnd := uintptr(w.NativeWindow())
	application.InvokeSync(func() {
		w32.SetWindowLongPtr(hwnd, w32.GWLP_HWNDPARENT, uintptr(owner.NativeWindow()))
		corner := dwmwcpRound
		w32.DwmSetWindowAttribute(hwnd, dwmwaWindowCornerPreference, unsafe.Pointer(&corner), unsafe.Sizeof(corner))
		w32.ShowWindow(hwnd, w32.SW_SHOWNOACTIVATE)
		// A new owner does not lift the window, which was made before the main
		// window came up and so lies below it until the owner is activated again.
		w32.SetWindowPos(w32.HWND(hwnd), w32.HWND_TOP, 0, 0, 0, 0, w32.SWP_NOMOVE|w32.SWP_NOSIZE|w32.SWP_NOACTIVATE)
	})
	// Wails also shows its web view. Its own ShowWindow would activate the
	// window, but does nothing to one that shows already.
	w.Show()
}

// keepShape makes pulling an edge keep the shape of a picture or a film.
func keepShape(w *application.WebviewWindow, ratio float64) {
	keepShapeOf(uintptr(w.NativeWindow()), ratio)
}

func keepShapeOf(hwnd uintptr, ratio float64) { lookRatios.Store(hwnd, ratio) }

func forgetShape(hwnd uintptr) { lookRatios.Delete(hwnd) }

// forgetWindow lets go of a pinned window that closes.
func forgetWindow(w *application.WebviewWindow) { forgetShape(uintptr(w.NativeWindow())) }

func followSettling(w *application.WebviewWindow, settle func()) {
	w.OnWindowEvent(events.Windows.WindowEndMove, func(*application.WindowEvent) { settle() })
	w.OnWindowEvent(events.Windows.WindowEndResize, func(*application.WindowEvent) { settle() })
}

func keepLookShape(hwnd uintptr, msg uint32, wParam, lParam uintptr) (uintptr, bool) {
	kept, _ := lookRatios.Load(hwnd)
	ratio, _ := kept.(float64)
	if msg != w32.WM_SIZING || ratio == 0 {
		return 0, false
	}
	keepRatio(wParam, *(**w32.RECT)(unsafe.Pointer(&lParam)), ratio)
	return 1, true
}

// keepRatio turns the box r being pulled at edge into one of the ratio. An
// edge leads, and the sides it moves stay around their middle; at a corner
// the axis pulled further leads and the opposite corner stays.
func keepRatio(edge uintptr, r *w32.RECT, ratio float64) {
	w, h := float64(r.Right-r.Left), float64(r.Bottom-r.Top)
	switch edge {
	case wmszLeft, wmszRight:
		h = w / ratio
	case wmszTop, wmszBottom:
		w = h * ratio
	default:
		if w/ratio >= h {
			h = w / ratio
		} else {
			w = h * ratio
		}
	}
	width, height := int32(math.Round(w)), int32(math.Round(h))
	switch edge {
	case wmszLeft, wmszRight:
		r.Top = (r.Top+r.Bottom)/2 - height/2
		r.Bottom = r.Top + height
	case wmszTop, wmszBottom:
		r.Left = (r.Left+r.Right)/2 - width/2
		r.Right = r.Left + width
	default:
		if edge == wmszTopLeft || edge == wmszBottomLeft {
			r.Left = r.Right - width
		} else {
			r.Right = r.Left + width
		}
		if edge == wmszTopLeft || edge == wmszTopRight {
			r.Top = r.Bottom - height
		} else {
			r.Bottom = r.Top + height
		}
	}
}
