package fileops

import (
	"context"
	"errors"
	"os"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/unraid"
)

// SweepParts runs the cleanup of part files.
func (s *Service) SweepParts(ctx context.Context) { s.sweepParts(ctx) }

// UseUnraid points the Unraid jobs at s until the returned func is called.
func UseUnraid(s *unraid.Service) (restore func()) {
	old := unraidService
	unraidService = func() *unraid.Service { return s }
	return func() { unraidService = old }
}

// CloneFile makes a copy that shares its blocks.
var CloneFile = cloneFile

// CopyInChunks switches clones off until the returned func is called, for tests
// that need a copy to take a while.
func CopyInChunks() (restore func()) {
	clone = func(*os.File, string) error { return errors.ErrUnsupported }
	return func() { clone = cloneFile }
}

// TimesRefused reports whether a copy goes on when the target cannot take a file's times.
var TimesRefused = timesRefused
