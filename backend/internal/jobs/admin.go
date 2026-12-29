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
	AdminWrite = "write"
)

// AdminOp is one change AsAdmin makes to paths of the file system. Only
// AdminWrite touches what is at To.
type AdminOp struct{ Kind, From, To string }

// PlaceAsAdmin puts the file that write makes at to with administrator
// rights. The helper takes paths only, so the file is written to a folder of
// the person's own first and copied from there, which gives it the rights of
// its new folder.
func PlaceAsAdmin(ctx context.Context, to string, write func(file string) error) error {
	return fromOwnFolder(ctx, AdminCopy, to, write)
}

// SaveAsAdmin gives the file at to new content with administrator rights,
// and leaves it its owner and its rights.
func SaveAsAdmin(ctx context.Context, to string, data []byte) error {
	return fromOwnFolder(ctx, AdminWrite, to, func(file string) error { return os.WriteFile(file, data, 0o600) })
}

func fromOwnFolder(ctx context.Context, kind, to string, write func(file string) error) error {
	dir, err := os.MkdirTemp("", "cannoncommander-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	file := filepath.Join(dir, filepath.Base(to))
	if err := write(file); err != nil {
		return err
	}
	return AsAdmin(ctx, AdminOp{Kind: kind, From: file, To: to})[0]
}
