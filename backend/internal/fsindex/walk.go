package fsindex

import (
	"context"
	"database/sql"
	"errors"
	"io/fs"
	"os"
	"path"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/database/sqlitebusy"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/indexing"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/settings"
)

// Entry is one file or folder below the folder a walk started in.
type Entry struct {
	// Path is the API path, Real the path on disk.
	Path string
	Real string
	Name string
	Dir  bool
	Size int64
	// MTime has whole seconds when it comes from the index. Created is
	// zero where the file system keeps no birth time.
	MTime   time.Time
	Created time.Time
	Hidden  bool
	// Mode holds the permission bits as chmod takes them, 0 when the
	// index does not know them.
	Mode uint32
}

// walkPage is how many index rows one query reads. Between two pages the
// index database is free for the scanner, which shares its connection.
const walkPage = 2000

// Walk calls fn for everything below the folder loc, a folder before what
// it holds. It reads the index when the index holds the folder, and the
// disk otherwise, and reports which one it was. When fn returns
// fs.SkipDir for a folder its contents are left out, any other error ends
// the walk.
func Walk(ctx context.Context, loc ccfs.Location, fn func(Entry) error) (indexed bool, err error) {
	if loc.Source == nil {
		return false, errors.New("walk needs a folder inside a source")
	}
	if db := indexing.GetIndexDB(); db != nil && indexing.Lookup(loc.Source.Name) != nil {
		known, err := walkIndex(ctx, db.DB(), loc, fn)
		if known || err != nil {
			return true, err
		}
	}
	return false, walkDisk(ctx, loc.Real, loc.Path, fn)
}

// WalkAll is Walk that also reads, from the disk, the folders below loc a
// rule keeps out of the index but leaves open to view. Measuring disk usage
// needs them, a search does not.
func WalkAll(ctx context.Context, loc ccfs.Location, fn func(Entry) error) (indexed bool, err error) {
	if loc.Source == nil {
		return false, errors.New("walk needs a folder inside a source")
	}
	db, idx := indexing.GetIndexDB(), indexing.Lookup(loc.Source.Name)
	if db == nil || idx == nil {
		return false, walkDisk(ctx, loc.Real, loc.Path, fn)
	}
	var skipped []string
	known, err := walkIndex(ctx, db.DB(), loc, func(e Entry) error {
		err := fn(e)
		if e.Dir && errors.Is(err, fs.SkipDir) {
			skipped = append(skipped, e.Path+"/")
		}
		return err
	})
	if err != nil {
		return true, err
	}
	if !known {
		return false, walkDisk(ctx, loc.Real, loc.Path, fn)
	}
	for _, p := range viewableUnindexed(idx.Config.ResolvedRules.FolderPaths, slashed(loc.Index)) {
		api := path.Join(loc.Source.Mount, p)
		if slices.ContainsFunc(skipped, func(s string) bool { return strings.HasPrefix(api+"/", s) }) {
			continue
		}
		if err := walkUnindexed(ctx, db.DB(), loc.Source, p, api, fn); err != nil {
			return true, err
		}
	}
	return true, nil
}

// viewableUnindexed lists the folders below dir that a viewable folderPath
// rule keeps out of the index. A folder inside another ruled folder is
// left out, reading the outer one covers it.
func viewableUnindexed(rules map[string]settings.ConditionalRule, dir string) []string {
	var out []string
	for p, rule := range rules {
		if !rule.Viewable || p+"/" == dir || !strings.HasPrefix(p+"/", dir) {
			continue
		}
		nested := false
		for q := range rules {
			if q != p && strings.HasPrefix(p, q+"/") {
				nested = true
				break
			}
		}
		if !nested {
			out = append(out, p)
		}
	}
	slices.Sort(out)
	return out
}

// walkUnindexed hands fn the ruled folder at index path p and everything
// on disk below it. An index that still holds the folder from before the
// rule has given it to fn already.
func walkUnindexed(ctx context.Context, db *sql.DB, src *ccfs.Source, p, api string, fn func(Entry) error) error {
	var one int
	err := db.QueryRowContext(ctx, `SELECT 1 FROM index_items WHERE source = ? AND path = ?`, src.Name, p+"/").Scan(&one)
	if err == nil {
		return nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return sqlitebusy.Wrap(err)
	}
	real := filepath.Join(src.Root, filepath.FromSlash(p))
	info, err := os.Lstat(real)
	if err != nil || !info.IsDir() {
		return nil
	}
	err = fn(Entry{
		Path: api, Real: real, Name: info.Name(), Dir: true, MTime: info.ModTime(),
		Hidden: ccfs.HiddenEntry(fs.FileInfoToDirEntry(info)), Mode: modeBits(info.Mode()),
	})
	if errors.Is(err, fs.SkipDir) {
		return nil
	}
	if err != nil {
		return err
	}
	if err := walkDisk(ctx, real, api, fn); err != nil && !isReadError(err) {
		return err
	}
	return nil
}

func walkIndex(ctx context.Context, db *sql.DB, loc ccfs.Location, fn func(Entry) error) (bool, error) {
	src := loc.Source
	dir := slashed(loc.Index)
	var one int
	err := db.QueryRowContext(ctx, `SELECT 1 FROM index_items WHERE source = ? AND path = ?`, src.Name, dir).Scan(&one)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, sqlitebusy.Wrap(err)
	}
	end := nextPrefix(dir)
	from, inclusive := dir, false
	for {
		op := ">"
		if inclusive {
			op = ">="
		}
		rows, err := db.QueryContext(ctx, `SELECT path, name, size, mod_time, created_time, is_dir, is_hidden, COALESCE(mode, 0)
			FROM index_items WHERE source = ? AND path `+op+` ? AND path < ? ORDER BY path LIMIT ?`,
			src.Name, from, end, walkPage)
		if err != nil {
			return true, sqlitebusy.Wrap(err)
		}
		var page []Entry
		var keys []string
		for rows.Next() {
			var e Entry
			var key string
			var mtime, created int64
			if err := rows.Scan(&key, &e.Name, &e.Size, &mtime, &created, &e.Dir, &e.Hidden, &e.Mode); err != nil {
				rows.Close()
				return true, err
			}
			e.MTime = time.Unix(mtime, 0)
			if created > 0 {
				e.Created = time.Unix(created, 0)
			}
			rel := strings.TrimSuffix(key, "/")
			e.Path = path.Join(src.Mount, rel)
			e.Real = filepath.Join(src.Root, filepath.FromSlash(rel))
			page = append(page, e)
			keys = append(keys, key)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return true, err
		}
		if len(page) == 0 {
			return true, nil
		}
		from, inclusive = keys[len(keys)-1], false
		for i, e := range page {
			if err := ctx.Err(); err != nil {
				return true, err
			}
			err := fn(e)
			if errors.Is(err, fs.SkipDir) && e.Dir {
				from, inclusive = nextPrefix(keys[i]), true
				break
			}
			if err != nil && !errors.Is(err, fs.SkipDir) {
				return true, err
			}
		}
		if len(page) < walkPage && !inclusive {
			return true, nil
		}
	}
}

// nextPrefix is the first key after every key that starts with p, for
// range scans over the primary key.
func nextPrefix(p string) string {
	r := []rune(p)
	r[len(r)-1]++
	return string(r)
}

// walkDisk reads the folders itself. A subfolder that cannot be read is
// passed over, the walk goes on with the rest.
// readAhead is how many folders a walk reads before it gets to them.
const readAhead = 8

// found is one entry of a folder on disk.
type found struct {
	Entry
	link bool
}

type listing struct {
	entries []found
	err     error
}

func walkDisk(ctx context.Context, real, api string, fn func(Entry) error) error {
	return walkListing(ctx, readFolder(ctx, real, api), fn)
}

func walkListing(ctx context.Context, l listing, fn func(Entry) error) error {
	if l.err != nil {
		return l.err
	}
	var folders []int
	for i, e := range l.entries {
		// A link to a folder is listed but not entered, so a walk cannot
		// run in circles or out of its source.
		if e.Dir && !e.link {
			folders = append(folders, i)
		}
	}
	ahead := make(map[int]chan listing, readAhead)
	for i, e := range l.entries {
		if err := ctx.Err(); err != nil {
			return err
		}
		folder := len(folders) > 0 && folders[0] == i
		if folder {
			for _, k := range folders[:min(len(folders), readAhead)] {
				if ahead[k] == nil {
					ch := make(chan listing, 1)
					ahead[k] = ch
					go func() { ch <- readFolder(ctx, l.entries[k].Real, l.entries[k].Path) }()
				}
			}
			folders = folders[1:]
		}
		err := fn(e.Entry)
		if errors.Is(err, fs.SkipDir) {
			delete(ahead, i)
			continue
		}
		if err != nil {
			return err
		}
		if !folder {
			continue
		}
		inside := <-ahead[i]
		delete(ahead, i)
		if err := walkListing(ctx, inside, fn); err != nil && !isReadError(err) {
			return err
		}
	}
	return nil
}

// readFolder lists a folder by name, with what a walk says about each entry.
func readFolder(ctx context.Context, real, api string) listing {
	dirents, err := os.ReadDir(real)
	if err != nil {
		return listing{err: err}
	}
	out := make([]found, 0, len(dirents))
	for _, d := range dirents {
		if err := ctx.Err(); err != nil {
			return listing{err: err}
		}
		p := filepath.Join(real, d.Name())
		info, err := d.Info()
		if err != nil {
			continue
		}
		e := found{link: info.Mode()&fs.ModeSymlink != 0, Entry: Entry{
			Path: path.Join(api, d.Name()), Real: p, Name: d.Name(), Dir: info.IsDir(),
			MTime: info.ModTime(), Hidden: ccfs.HiddenEntry(d), Mode: modeBits(info.Mode()),
		}}
		if e.link {
			if t, err := os.Stat(p); err == nil {
				e.Dir, info = t.IsDir(), t
			}
		}
		if !e.Dir {
			e.Size = info.Size()
		}
		out = append(out, e)
	}
	return listing{entries: out}
}

func isReadError(err error) bool {
	var pe *fs.PathError
	return errors.As(err, &pe)
}

func modeBits(m fs.FileMode) uint32 {
	bits := uint32(m.Perm())
	if m&fs.ModeSetuid != 0 {
		bits |= 0o4000
	}
	if m&fs.ModeSetgid != 0 {
		bits |= 0o2000
	}
	if m&fs.ModeSticky != 0 {
		bits |= 0o1000
	}
	return bits
}
