//go:build desktop

package meta

import "github.com/junkerderprovinz/cannoncommander/backend/internal/nativeshell"

// systemPicture asks the desktop's thumbnail handlers, which draw the
// Office and Adobe files of the programs installed.
var systemPicture = nativeshell.Thumbnail
