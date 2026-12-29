package jobs

import (
	"context"
	"os"
	"path/filepath"
)

// The kinds of an AdminOp.
const (
	AdminMove  = "move"
	AdminCopy  = "copy"
	AdminMkdir = "mkdir"
)

// AdminOp is one change AsAdmin makes to paths of the file system. It never
// replaces what is at To.
type AdminOp struct{ Kind, From, To string }

// PlaceAsAdmin puts the file that write makes at to with administrator
// rights. The helper takes paths only, so the file is written to a folder of
// the person's own first and copied from there, which gives it the rights of
// its new folder.
func PlaceAsAdmin(ctx context.Context, to string, write func(file string) error) error {
	dir, err := os.MkdirTemp("", "cannoncommander-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	file := filepath.Join(dir, filepath.Base(to))
	if err := write(file); err != nil {
		return err
	}
	return AsAdmin(ctx, AdminOp{Kind: AdminCopy, From: file, To: to})[0]
}
