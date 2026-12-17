package main

import (
	"math"
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"

	"github.com/junkerderprovinz/cannoncommander/backend/pkg/desktop"
)

var (
	left  = &application.Screen{WorkArea: application.Rect{X: 0, Y: 0, Width: 1920, Height: 1040}}
	right = &application.Screen{WorkArea: application.Rect{X: 1920, Y: 0, Width: 1280, Height: 984}}
	home  = application.Rect{X: 100, Y: 80, Width: 1280, Height: 820}
)

func TestTheQuickLookFirstOpensInTheMiddleOfTheMainWindow(t *testing.T) {
	chosen, box := lookBox([]*application.Screen{left, right}, Bounds{}, home, desktop.Shape{})
	if chosen != box || box.Width != 896 || box.Height != 672 {
		t.Fatalf("opened at %+v", box)
	}
	if mid := box.X + box.Width/2; mid != home.X+home.Width/2 {
		t.Errorf("middle at %d", mid)
	}
}

func TestTheQuickLookComesBackWhereItWasOnTheSecondScreen(t *testing.T) {
	kept := Bounds{X: 2200, Y: 100, Width: 600, Height: 400}
	_, box := lookBox([]*application.Screen{left, right}, kept, home, desktop.Shape{})
	if box != (application.Rect{X: 2200, Y: 100, Width: 600, Height: 400}) {
		t.Fatalf("opened at %+v", box)
	}
}

func TestTheQuickLookFromAScreenSinceUnpluggedOpensBesideTheMainWindow(t *testing.T) {
	kept := Bounds{X: 2200, Y: 100, Width: 600, Height: 400}
	_, box := lookBox([]*application.Screen{left}, kept, home, desktop.Shape{})
	if box.X+box.Width/2 != home.X+home.Width/2 {
		t.Fatalf("opened at %+v", box)
	}
}

func TestTheQuickLookShrinksToTheScreenItIsOn(t *testing.T) {
	kept := Bounds{X: 2000, Y: 50, Width: 1800, Height: 1200}
	_, box := lookBox([]*application.Screen{left, right}, kept, home, desktop.Shape{})
	if box != right.WorkArea {
		t.Fatalf("opened at %+v", box)
	}
}

func TestTheQuickLookTakesThePicturesShapeAtTheChosenSize(t *testing.T) {
	kept := Bounds{X: 400, Y: 200, Width: 600, Height: 600}
	_, box := lookBox([]*application.Screen{left}, kept, home, desktop.Shape{Ratio: 2})
	if r := float64(box.Width) / float64(box.Height); math.Abs(r-2) > 0.01 {
		t.Errorf("ratio %.3f", r)
	}
	if a := box.Width * box.Height; math.Abs(float64(a)-360000) > 2000 {
		t.Errorf("area %d", a)
	}
	if mid := box.X + box.Width/2; math.Abs(float64(mid-700)) > 1 {
		t.Errorf("middle at %d", mid)
	}
}

func TestTheQuickLookGrowsTowardALargePicturesOwnSize(t *testing.T) {
	kept := Bounds{X: 400, Y: 200, Width: 600, Height: 600}
	_, box := lookBox([]*application.Screen{left}, kept, home, desktop.Shape{Ratio: 2, Width: 4000, Height: 2000})
	if box.Width != 1728 || box.Height != 864 {
		t.Fatalf("opened at %+v, want nine tenths of the screen", box)
	}
}

func TestTheQuickLookGrowsNoFurtherThanThePicture(t *testing.T) {
	kept := Bounds{X: 400, Y: 200, Width: 600, Height: 600}
	_, box := lookBox([]*application.Screen{left}, kept, home, desktop.Shape{Ratio: 2, Width: 1000, Height: 500})
	if box.Width != 1000 || box.Height != 500 {
		t.Fatalf("opened at %+v", box)
	}
}

func TestTheQuickLookTakesTheHeightATextNeeds(t *testing.T) {
	kept := Bounds{X: 100, Y: 300, Width: 400, Height: 300}
	_, box := lookBox([]*application.Screen{left}, kept, home, desktop.Shape{Need: 520})
	if box != (application.Rect{X: 100, Y: 190, Width: 400, Height: 520}) {
		t.Fatalf("got %+v", box)
	}
	_, box = lookBox([]*application.Screen{left}, kept, home, desktop.Shape{Need: 40})
	if box.Height != lookMin {
		t.Fatalf("a short text got %d", box.Height)
	}
}

func TestASongsWindowIsAsNarrowAsItsCoverAtTheChosenHeight(t *testing.T) {
	kept := Bounds{X: 400, Y: 200, Width: 900, Height: 600}
	_, box := lookBox([]*application.Screen{left}, kept, home, desktop.Shape{Need: 1100, Beside: 30, Below: 200})
	if box != (application.Rect{X: 635, Y: 200, Width: 430, Height: 600}) {
		t.Fatalf("got %+v", box)
	}
}

func TestASongsWindowKeepsToTheScreen(t *testing.T) {
	kept := Bounds{X: 400, Y: 0, Width: 900, Height: 1200}
	_, box := lookBox([]*application.Screen{left}, kept, home, desktop.Shape{Need: 1100, Beside: 30, Below: 200})
	if box != (application.Rect{X: 415, Y: 0, Width: 870, Height: 1040}) {
		t.Fatalf("got %+v", box)
	}
}

func TestMovingTheQuickLookKeepsTheSizeChosenForIt(t *testing.T) {
	chosen := application.Rect{X: 100, Y: 100, Width: 600, Height: 600}
	placed := application.Rect{X: 100, Y: 250, Width: 600, Height: 300}
	got, changed := settled(chosen, placed, application.Rect{X: 900, Y: 450, Width: 600, Height: 300}, desktop.Shape{})
	if !changed || got != (application.Rect{X: 900, Y: 300, Width: 600, Height: 600}) {
		t.Fatalf("got %+v %v", got, changed)
	}
}

func TestResizingTheQuickLookChoosesItsNewSize(t *testing.T) {
	chosen := application.Rect{X: 100, Y: 100, Width: 600, Height: 600}
	placed := application.Rect{X: 100, Y: 250, Width: 600, Height: 300}
	now := application.Rect{X: 100, Y: 250, Width: 800, Height: 400}
	if got, changed := settled(chosen, placed, now, desktop.Shape{}); !changed || got != now {
		t.Fatalf("got %+v %v", got, changed)
	}
}

// A song's width follows from its height, so the next picture keeps the width chosen for it.
func TestPullingASongChoosesOnlyItsHeight(t *testing.T) {
	chosen := application.Rect{X: 100, Y: 100, Width: 900, Height: 600}
	placed := application.Rect{X: 335, Y: 100, Width: 430, Height: 600}
	now := application.Rect{X: 335, Y: 100, Width: 430, Height: 700}
	got, changed := settled(chosen, placed, now, desktop.Shape{Beside: 30, Below: 200})
	if !changed || got != (application.Rect{X: 100, Y: 100, Width: 900, Height: 700}) {
		t.Fatalf("got %+v %v", got, changed)
	}
}

func TestPullingATextToAnotherHeightIsKeptOverItsContentsHeight(t *testing.T) {
	placed := application.Rect{X: 100, Y: 250, Width: 600, Height: 520}
	text, page := desktop.Shape{Need: 520}, desktop.Shape{Ratio: 0.7}
	if !pulledTo(placed, application.Rect{X: 100, Y: 250, Width: 600, Height: 300}, text) {
		t.Error("a text pulled shorter takes its content's height again")
	}
	if pulledTo(placed, application.Rect{X: 100, Y: 250, Width: 800, Height: 521}, text) {
		t.Error("a text pulled only wider keeps a height of its own")
	}
	if pulledTo(placed, application.Rect{X: 100, Y: 250, Width: 300, Height: 430}, page) {
		t.Error("a page pulled to another size loses its shape")
	}
	if pulledTo(placed, application.Rect{X: 100, Y: 250, Width: 420, Height: 400}, desktop.Shape{Need: 520, Beside: 30, Below: 200}) {
		t.Error("a song pulled to another height makes the next text keep it")
	}
}

func TestAPicturePulledToAnotherSizeKeepsItInsteadOfGrowingToItsOwn(t *testing.T) {
	placed := application.Rect{X: 100, Y: 100, Width: 1600, Height: 900}
	photo := desktop.Shape{Ratio: 16.0 / 9, Width: 4000, Height: 2250}
	if !resizedTo(placed, application.Rect{X: 100, Y: 100, Width: 800, Height: 450}, photo) {
		t.Error("a picture pulled smaller grows back to its own size")
	}
	if resizedTo(placed, application.Rect{X: 300, Y: 200, Width: 1601, Height: 899}, photo) {
		t.Error("a picture only moved stops growing to its own size")
	}
	if resizedTo(placed, application.Rect{X: 100, Y: 100, Width: 1600, Height: 600}, desktop.Shape{Need: 520}) {
		t.Error("a text pulled to another height counts as a sized picture")
	}
}

// Scaled screens turn the box the app sets into one a pixel off.
func TestTheQuickLooksOwnPlacingChangesNothing(t *testing.T) {
	chosen := application.Rect{X: 100, Y: 100, Width: 600, Height: 600}
	placed := application.Rect{X: 100, Y: 250, Width: 600, Height: 300}
	if got, changed := settled(chosen, placed, application.Rect{X: 101, Y: 249, Width: 601, Height: 300}, desktop.Shape{}); changed || got != chosen {
		t.Fatalf("got %+v %v", got, changed)
	}
}

func TestTheQuickLooksWindowStaysOutOfTheTaskbarAndCannotFillTheScreen(t *testing.T) {
	o := lookOptions("http://127.0.0.1:1/desktop/enter?key=k&view=quicklook")
	if !o.Frameless || !o.Hidden || !o.Windows.HiddenOnTaskbar {
		t.Errorf("frameless %v, hidden %v, off the taskbar %v", o.Frameless, o.Hidden, o.Windows.HiddenOnTaskbar)
	}
	if o.MaximiseButtonState != application.ButtonHidden || o.MinimiseButtonState != application.ButtonHidden {
		t.Error("it can be maximised or minimised on its own")
	}
	if o.MinWidth != lookMin || o.MinHeight != lookMin || o.Name == "main" {
		t.Errorf("got %+v", o)
	}
}

func TestAQuickLooksPageAsksItsOwnWindowToStayOnTopOrClose(t *testing.T) {
	for msg, want := range map[string]lookOrder{
		"quicklook:top:on":  orderOnTop,
		"quicklook:top:off": orderNotOnTop,
		"quicklook:close":   orderClose,
		"quicklook:unpin":   orderUnpin,
		"quicklook:top":     noOrder,
		"something else":    noOrder,
	} {
		if got := lookOrderOf(msg); got != want {
			t.Errorf("%q: got %v", msg, got)
		}
	}
}
