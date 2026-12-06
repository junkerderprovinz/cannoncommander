//go:build !desktop

package meta

import "context"

// systemPicture is nil in the container, which has no desktop to ask.
var systemPicture func(ctx context.Context, real string, px int) ([]byte, error)
