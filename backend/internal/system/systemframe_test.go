//go:build desktop

package system

import (
	"testing"

	"github.com/junkerderprovinz/cannoncommander/backend/pkg/desktop"
)

func TestThePageLearnsThatTheWindowManagerDrawsTheTitleBar(t *testing.T) {
	f := newFixture(t)
	t.Cleanup(func() { desktop.Use(nil, desktop.Options{}) })
	for _, drawn := range []bool{false, true} {
		desktop.Use(desktopApp{}, desktop.Options{SystemFrame: drawn})
		var in Info
		if code := f.call("jdp", "GET", "/system", "", &in); code != 200 || in.SystemFrame != drawn {
			t.Errorf("drawn %v: %d, the page hears %v", drawn, code, in.SystemFrame)
		}
	}
}
