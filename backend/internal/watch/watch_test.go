package watch

import (
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/fsindex"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/hub"
)

type recorder struct {
	mu    sync.Mutex
	moves [][2]string
}

func (r *recorder) Moved(from, to string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.moves = append(r.moves, [2]string{from, to})
}

func (r *recorder) seen() [][2]string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return slices.Clone(r.moves)
}

// indexLog writes down what the watcher asks of the index, in order.
type indexLog struct {
	mu    sync.Mutex
	calls []string
}

func (x *indexLog) add(call string) {
	x.mu.Lock()
	defer x.mu.Unlock()
	x.calls = append(x.calls, call)
}

func (x *indexLog) seen() []string {
	x.mu.Lock()
	defer x.mu.Unlock()
	return slices.Clone(x.calls)
}

func (x *indexLog) Folders(*ccfs.Source, []string) map[string]fsindex.Folder { return nil }
func (x *indexLog) FolderSize(*ccfs.Source, string) (int64, bool)            { return 0, false }
func (x *indexLog) Totals(*ccfs.Source, string) (int64, int64, bool)         { return 0, 0, false }
func (x *indexLog) Refresh(_ *ccfs.Source, dir string)                       { x.add("refresh " + dir) }
func (x *indexLog) Created(_ *ccfs.Source, p string)                         { x.add("created " + p) }
func (x *indexLog) Removed(_ *ccfs.Source, p string)                         { x.add("removed " + p) }
func (x *indexLog) Moved(_ *ccfs.Source, from, to string)                    { x.add("moved " + from + " " + to) }

type rig struct {
	root   string
	hub    *hub.Hub
	w      *Watcher
	rec    *recorder
	ix     *indexLog
	client *hub.Client
}

// modes runs a test against the poller everywhere and against what the
// system tells, inotify or ReadDirectoryChangesW, where it has that.
func modes(t *testing.T, run func(t *testing.T, opts Options)) {
	t.Run("poll", func(t *testing.T) {
		run(t, Options{PollOnly: true, Poll: 40 * time.Millisecond, Delay: 30 * time.Millisecond})
	})
	if runtime.GOOS == "linux" || runtime.GOOS == "windows" {
		t.Run("notify", func(t *testing.T) { run(t, Options{Delay: 30 * time.Millisecond}) })
	}
}

func newRig(t *testing.T, opts Options, folders ...string) *rig {
	t.Helper()
	root := t.TempDir()
	for _, d := range []string{"downloads/unfertig", "filme"} {
		if err := os.MkdirAll(filepath.Join(root, filepath.FromSlash(d)), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	fs, err := ccfs.New(nil, ccfs.Source{Name: "Shares", Mount: "/mnt/user", Root: root})
	if err != nil {
		t.Fatal(err)
	}
	r := &rig{root: root, rec: &recorder{}, ix: &indexLog{}}
	r.w = New(opts)
	r.hub = hub.New(hub.Options{OnTopic: r.w.Topic})
	r.w.Start(r.hub, fs, r.ix, r.rec)
	t.Cleanup(r.w.Close)
	r.client, _, _ = r.hub.Connect("tab", "jdp", 0)
	topics := make([]string, len(folders))
	for i, f := range folders {
		topics[i] = hub.FolderTopic(f)
	}
	r.hub.SetTopics("tab", "jdp", topics)
	// The poller needs one read as its baseline before it can see a change.
	if opts.PollOnly {
		waitFor(t, func() bool {
			r.w.mu.Lock()
			defer r.w.mu.Unlock()
			for _, f := range r.w.folders {
				if f.snap == nil {
					return false
				}
			}
			return true
		})
	}
	return r
}

func (r *rig) file(t *testing.T, rel string) string {
	t.Helper()
	p := filepath.Join(r.root, filepath.FromSlash(rel))
	if err := os.WriteFile(p, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	return p
}

func (r *rig) next(t *testing.T) Change {
	t.Helper()
	select {
	case e := <-r.client.Events:
		var c Change
		if err := json.Unmarshal(e.Data, &c); err != nil {
			t.Fatal(err)
		}
		return c
	// The poller waits twenty times as long as its last read took, so one
	// stalled read on a busy machine puts the next event off by seconds.
	case <-time.After(30 * time.Second):
		t.Fatal("no fs.changed event")
	}
	return Change{}
}

func (r *rig) quiet(t *testing.T, d time.Duration) {
	t.Helper()
	select {
	case e := <-r.client.Events:
		t.Fatalf("unexpected event %s %s", e.Topic, e.Data)
	case <-time.After(d):
	}
}

func TestNewFilesShowUp(t *testing.T) {
	modes(t, func(t *testing.T, opts Options) {
		r := newRig(t, opts, "/mnt/user/downloads")
		r.file(t, "downloads/film.mkv.part")
		c := r.next(t)
		if c.Path != "/mnt/user/downloads" || !slices.Contains(c.Names, "film.mkv.part") || c.Paths[0] != "/mnt/user/downloads" {
			t.Fatalf("change = %+v", c)
		}
		waitFor(t, func() bool { return slices.Contains(r.ix.seen(), "refresh /downloads") })
	})
}

func TestChangesAreBundled(t *testing.T) {
	modes(t, func(t *testing.T, opts Options) {
		opts.Delay = 200 * time.Millisecond
		r := newRig(t, opts, "/mnt/user/downloads")
		for _, n := range []string{"a", "b", "c", "d", "e", "f", "g", "h"} {
			r.file(t, "downloads/"+n+".txt")
		}
		got := map[string]bool{}
		events := 0
		for len(got) < 8 && events < 3 {
			for _, n := range r.next(t).Names {
				got[n] = true
			}
			events++
		}
		if len(got) != 8 || events > 2 {
			t.Fatalf("%d names in %d events", len(got), events)
		}
	})
}

func TestRenamesAreReportedAndFollowed(t *testing.T) {
	modes(t, func(t *testing.T, opts Options) {
		r := newRig(t, opts, "/mnt/user/downloads")
		from := r.file(t, "downloads/film.mkv.part")
		r.next(t)
		if err := os.Rename(from, filepath.Join(r.root, "downloads", "film.mkv")); err != nil {
			t.Fatal(err)
		}
		c := r.next(t)
		if runtime.GOOS == "windows" && opts.PollOnly {
			// Without inodes the poller sees a file go and another come.
			if !slices.Equal(c.Removed, []string{"film.mkv.part"}) || !slices.Equal(c.Names, []string{"film.mkv"}) {
				t.Fatalf("change = %+v", c)
			}
			return
		}
		if len(c.Renamed) != 1 || c.Renamed[0] != (Rename{From: "film.mkv.part", To: "film.mkv"}) || len(c.Removed) != 0 {
			t.Fatalf("change = %+v", c)
		}
		moves := r.rec.seen()
		if opts.PollOnly {
			if len(moves) != 0 {
				t.Fatalf("the poller told movers %v", moves)
			}
			return
		}
		if !slices.Contains(moves, [2]string{"/mnt/user/downloads/film.mkv.part", "/mnt/user/downloads/film.mkv"}) {
			t.Fatalf("moves = %v", moves)
		}
	})
}

func TestRemovedFoldersMarkTheirListingStale(t *testing.T) {
	modes(t, func(t *testing.T, opts Options) {
		r := newRig(t, opts, "/mnt/user/downloads")
		if err := os.Remove(filepath.Join(r.root, "downloads", "unfertig")); err != nil {
			t.Fatal(err)
		}
		c := r.next(t)
		if !slices.Equal(c.Removed, []string{"unfertig"}) || !slices.Equal(c.Paths, []string{"/mnt/user/downloads", "/mnt/user/downloads/unfertig"}) {
			t.Fatalf("change = %+v", c)
		}
	})
}

func TestAWatchedFolderThatGoesAwayIsReported(t *testing.T) {
	modes(t, func(t *testing.T, opts Options) {
		r := newRig(t, opts, "/mnt/user/downloads/unfertig")
		if err := os.Remove(filepath.Join(r.root, "downloads", "unfertig")); err != nil {
			t.Fatal(err)
		}
		if c := r.next(t); !c.Gone || c.Path != "/mnt/user/downloads/unfertig" {
			t.Fatalf("change = %+v", c)
		}
		waitFor(t, func() bool { return slices.Contains(r.ix.seen(), "removed /downloads/unfertig") })
	})
}

func TestRenamedFoldersTakeTheirIndexRowsAlong(t *testing.T) {
	if runtime.GOOS != "linux" && runtime.GOOS != "windows" {
		t.Skip("pairing a rename needs the system to tell of it")
	}
	r := newRig(t, Options{Delay: 30 * time.Millisecond}, "/mnt/user/downloads")
	if err := os.Rename(filepath.Join(r.root, "downloads", "unfertig"), filepath.Join(r.root, "downloads", "fertig")); err != nil {
		t.Fatal(err)
	}
	r.next(t)
	waitFor(t, func() bool { return len(r.ix.seen()) >= 2 })
	want := []string{"moved /downloads/unfertig /downloads/fertig", "refresh /downloads"}
	if got := r.ix.seen(); !slices.Equal(got, want) {
		t.Fatalf("index heard %q, want %q", got, want)
	}
}

func TestMovesBetweenWatchedFolders(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("pairing a move across folders needs inotify")
	}
	r := newRig(t, Options{Delay: 30 * time.Millisecond}, "/mnt/user/downloads", "/mnt/user/filme")
	from := r.file(t, "downloads/Sintel.mkv")
	r.next(t)
	if err := os.Rename(from, filepath.Join(r.root, "filme", "Sintel.mkv")); err != nil {
		t.Fatal(err)
	}
	seen := map[string]Change{}
	for len(seen) < 2 {
		c := r.next(t)
		seen[c.Path] = c
	}
	if !slices.Equal(seen["/mnt/user/downloads"].Removed, []string{"Sintel.mkv"}) || !slices.Equal(seen["/mnt/user/filme"].Names, []string{"Sintel.mkv"}) {
		t.Fatalf("changes = %+v", seen)
	}
	moves := r.rec.seen()
	if !slices.Contains(moves, [2]string{"/mnt/user/downloads/Sintel.mkv", "/mnt/user/filme/Sintel.mkv"}) {
		t.Fatalf("moves = %v", moves)
	}
}

func TestFoldersAreWatchedOnlyWhileSubscribed(t *testing.T) {
	modes(t, func(t *testing.T, opts Options) {
		r := newRig(t, opts, "/mnt/user/downloads", "/mnt", "/mnt/user/nichts")
		if got := r.w.Watching(); !slices.Equal(got, []string{"/mnt/user/downloads"}) {
			t.Fatalf("watching %v", got)
		}
		r.hub.SetTopics("tab", "jdp", nil)
		if got := r.w.Watching(); len(got) != 0 {
			t.Fatalf("still watching %v", got)
		}
		r.file(t, "downloads/spaeter.txt")
		r.quiet(t, 300*time.Millisecond)
	})
}

func TestTopicsBeforeStartAreWatchedOnStart(t *testing.T) {
	root := t.TempDir()
	fs, err := ccfs.New(nil, ccfs.Source{Name: "Shares", Mount: "/mnt/user", Root: root})
	if err != nil {
		t.Fatal(err)
	}
	w := New(Options{PollOnly: true})
	h := hub.New(hub.Options{OnTopic: w.Topic})
	h.Subscribe("tab", "jdp", hub.FolderTopic("/mnt/user"), "labels")
	w.Start(h, fs, nil)
	defer w.Close()
	if got := w.Watching(); !slices.Equal(got, []string{"/mnt/user"}) {
		t.Fatalf("watching %v", got)
	}
}

func waitFor(t *testing.T, ok func() bool) {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	for !ok() {
		if time.Now().After(deadline) {
			t.Fatal("condition not met in time")
		}
		time.Sleep(10 * time.Millisecond)
	}
}
