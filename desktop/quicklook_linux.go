//go:build gtk3

package main

/*
#cgo pkg-config: gtk+-3.0
#include <gtk/gtk.h>

static void look_quiet(void *win, void *owner) {
	GtkWindow *w = GTK_WINDOW(win);
	gtk_window_set_transient_for(w, GTK_WINDOW(owner));
	gtk_window_set_focus_on_map(w, FALSE);
	gtk_window_set_skip_taskbar_hint(w, TRUE);
	gtk_window_set_skip_pager_hint(w, TRUE);
}

static void look_ratio(void *win, double ratio, int least) {
	GdkGeometry g = {0};
	GdkWindowHints hints = GDK_HINT_MIN_SIZE;
	g.min_width = least;
	g.min_height = least;
	if (ratio > 0) {
		g.min_aspect = ratio;
		g.max_aspect = ratio;
		hints |= GDK_HINT_ASPECT;
	}
	gtk_window_set_geometry_hints(GTK_WINDOW(win), NULL, &g, hints);
}
*/
import "C"

import (
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

var lookInterceptor func(uintptr, uint32, uintptr, uintptr) (uintptr, bool)

// showQuiet shows w above the main window and asks the window manager to
// leave the keyboard where it is and the window out of the taskbar. On
// Wayland the compositor decides about the keyboard.
func showQuiet(w, owner *application.WebviewWindow) {
	application.InvokeSync(func() { C.look_quiet(w.NativeWindow(), owner.NativeWindow()) })
	w.Show()
}

// keepShape asks the window manager to keep the shape of a picture or a film
// while an edge is pulled. Wails keeps the smallest size in the same hints.
func keepShape(w *application.WebviewWindow, ratio float64) {
	application.InvokeSync(func() { C.look_ratio(w.NativeWindow(), C.double(ratio), C.int(lookMin)) })
}

// forgetWindow has nothing to let go of, since GTK keeps the shape on the
// window itself.
func forgetWindow(*application.WebviewWindow) {}

// followSettling calls settle once the window has stopped moving, since GTK
// does not say when somebody lets go of it.
func followSettling(w *application.WebviewWindow, settle func()) {
	later := time.AfterFunc(time.Hour, settle)
	later.Stop()
	soon := func(*application.WindowEvent) { later.Reset(400 * time.Millisecond) }
	w.OnWindowEvent(events.Common.WindowDidMove, soon)
	w.OnWindowEvent(events.Common.WindowDidResize, soon)
}
