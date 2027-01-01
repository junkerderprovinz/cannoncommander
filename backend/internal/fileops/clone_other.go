//go:build !linux && !darwin

package fileops

import (
	"errors"
	"os"
)

func cloneFile(*os.File, string) error { return errors.ErrUnsupported }
