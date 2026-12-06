package main

import (
	"testing"

	"github.com/wailsapp/wails/v3/pkg/w32"
)

func TestPullingTheQuickLookKeepsThePicturesShape(t *testing.T) {
	for name, c := range map[string]struct {
		edge     uintptr
		from, to w32.RECT
	}{
		"right edge":          {wmszRight, w32.RECT{Left: 0, Top: 0, Right: 400, Bottom: 300}, w32.RECT{Left: 0, Top: 50, Right: 400, Bottom: 250}},
		"bottom right corner": {wmszBottomRight, w32.RECT{Left: 0, Top: 0, Right: 600, Bottom: 200}, w32.RECT{Left: 0, Top: 0, Right: 600, Bottom: 300}},
		"top left corner":     {wmszTopLeft, w32.RECT{Left: 100, Top: 100, Right: 500, Bottom: 500}, w32.RECT{Left: -300, Top: 100, Right: 500, Bottom: 500}},
		"bottom edge":         {wmszBottom, w32.RECT{Left: 0, Top: 0, Right: 400, Bottom: 400}, w32.RECT{Left: -200, Top: 0, Right: 600, Bottom: 400}},
	} {
		r := c.from
		keepRatio(c.edge, &r, 2)
		if r != c.to {
			t.Errorf("%s: got %+v", name, r)
		}
	}
}
