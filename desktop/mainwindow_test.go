package main

import (
	"testing"

	"github.com/wailsapp/wails/v3/pkg/application"
)

func TestTheMainWindowOpensOnTheScreensThereAre(t *testing.T) {
	left := application.Rect{Width: 1920, Height: 1040}
	right := application.Rect{X: 1920, Width: 1920, Height: 1040}
	small := application.Rect{Width: 1024, Height: 728}
	centred := Bounds{X: 320, Y: 110, Width: 1280, Height: 820}
	for name, tc := range map[string]struct {
		left  Bounds
		areas []application.Rect
		want  Bounds
	}{
		"the only screen":             {Bounds{X: 100, Y: 100, Width: 1280, Height: 820}, []application.Rect{left}, Bounds{X: 100, Y: 100, Width: 1280, Height: 820}},
		"the second screen":           {Bounds{X: 2000, Y: 100, Width: 1280, Height: 820}, []application.Rect{left, right}, Bounds{X: 2000, Y: 100, Width: 1280, Height: 820}},
		"the second screen unplugged": {Bounds{X: 2000, Y: 100, Width: 1280, Height: 820}, []application.Rect{left}, centred},
		"snapped to the left half":    {Bounds{X: -7, Width: 974, Height: 1047}, []application.Rect{left}, Bounds{X: -7, Width: 974, Height: 1047}},
		"title bar above the screen":  {Bounds{X: 100, Y: -200, Width: 1280, Height: 820}, []application.Rect{left}, centred},
		"only a sliver to grab":       {Bounds{X: 1900, Y: 100, Width: 1280, Height: 820}, []application.Rect{left}, centred},
		"larger than the screen":      {Bounds{Width: 1900, Height: 1000}, []application.Rect{small}, Bounds{Width: 1024, Height: 728}},
		"left maximised":              {Bounds{X: 2000, Y: 100, Width: 1280, Height: 820, Maximised: true}, []application.Rect{left}, Bounds{X: 320, Y: 110, Width: 1280, Height: 820, Maximised: true}},
		"no screen named":             {Bounds{X: 2000, Y: 100, Width: 1280, Height: 820}, nil, Bounds{X: 2000, Y: 100, Width: 1280, Height: 820}},
	} {
		if got := tc.left.fitted(tc.areas); got != tc.want {
			t.Errorf("%s: %+v, want %+v", name, got, tc.want)
		}
	}
}

func TestAMaximisedWindowKeepsThePlaceItGoesBackTo(t *testing.T) {
	b := Bounds{X: 40, Y: 60, Width: 1400, Height: 900}
	b = b.left(application.Rect{X: -8, Y: -8, Width: 2576, Height: 1416}, true)
	if want := (Bounds{X: 40, Y: 60, Width: 1400, Height: 900, Maximised: true}); b != want {
		t.Fatalf("maximised: %+v, want %+v", b, want)
	}
	b = b.left(application.Rect{X: 10, Y: 20, Width: 1000, Height: 700}, false)
	if want := (Bounds{X: 10, Y: 20, Width: 1000, Height: 700}); b != want {
		t.Fatalf("moved: %+v, want %+v", b, want)
	}
}
