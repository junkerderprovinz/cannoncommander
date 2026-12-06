package ccfs

import "errors"

// ErrInUse refuses to move or delete something another program holds open,
// which no rights on the file itself can lift.
var ErrInUse = errors.New("another program has it open")
