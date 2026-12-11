package main

import (
	"io"
	"log"
	"maps"
	"os"
	"path/filepath"
	"runtime"
	"testing"

	"github.com/junkerderprovinz/cannoncommander/desktop/update"
)

// An AppImage's program runs from a mount that is gone once it quits, so the
// restart, the folder entry, the modules and the update all name the AppImage.
func TestAnAppImageKeepsWhatOutlivesTheRunBesideItsFile(t *testing.T) {
	if runtime.GOOS == "darwin" {
		t.Skip("a Mac bundle carries its modules")
	}
	dir := t.TempDir()
	image := filepath.Join(dir, "CannonCommander.AppImage")
	t.Setenv("APPIMAGE", image)

	if exe, err := executable(); err != nil || exe != image {
		t.Errorf("the program starts as %q, %v", exe, err)
	}
	if folder, err := moduleFolder(); err != nil || folder != filepath.Join(dir, "modules") {
		t.Errorf("the modules live in %q, %v", folder, err)
	}
	up := newUpdater(log.New(io.Discard, "", 0))
	if up.u.Path != image || !maps.Equal(up.u.Assets, update.AppImages) {
		t.Errorf("the update replaces %q from %v", up.u.Path, up.u.Assets)
	}
}

// GTK in an AppImage has to load images through the loaders the AppImage
// carries: the system's are built against a newer librsvg than the bundled one,
// and GTK aborts on the first SVG icon it cannot load.
func TestAnAppImageLoadsImagesThroughItsOwnLoaders(t *testing.T) {
	t.Setenv("APPDIR", "/tmp/.mount_CannonA1b2c3")
	t.Setenv("GDK_PIXBUF_MODULE_FILE", "/usr/lib/x86_64-linux-gnu/gdk-pixbuf-2.0/2.10.0/loaders.cache")

	useAppImageLoaders()

	const want = "/tmp/.mount_CannonA1b2c3/usr/lib/gdk-pixbuf-2.0/2.10.0/loaders.cache"
	if got := os.Getenv("GDK_PIXBUF_MODULE_FILE"); got != want {
		t.Errorf("GTK loads images through %q, want %q", got, want)
	}
}

func TestOutsideAnAppImageGTKKeepsTheSystemLoaders(t *testing.T) {
	t.Setenv("APPDIR", "")
	t.Setenv("GDK_PIXBUF_MODULE_FILE", "")

	useAppImageLoaders()

	if got := os.Getenv("GDK_PIXBUF_MODULE_FILE"); got != "" {
		t.Errorf("GTK loads images through %q, want the system's loaders", got)
	}
}
