package indexing

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	dbsql "github.com/junkerderprovinz/cannoncommander/backend/internal/database/sql"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/indexing/iteminfo"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/settings"
)

// TestCheckFolderModtime_unchangedPreservesHasPreviewAndHidden verifies quick-scan touch updates
// do not clobber has_preview/hidden when folder modtime is unchanged.
func TestCheckFolderModtime_unchangedPreservesHasPreviewAndHidden(t *testing.T) {
	if indexDB == nil {
		var err error
		indexDB, _, err = dbsql.NewIndexDB("test_scanner_modtime", "OFF", 1000, 32, false)
		if err != nil {
			t.Fatalf("Failed to create test database: %v", err)
		}
	}

	root := t.TempDir()
	photosDir := root + "/photos"
	if err := os.Mkdir(photosDir, 0o755); err != nil {
		t.Fatalf("mkdir photos: %v", err)
	}

	idx := &Index{
		ReducedIndex: ReducedIndex{},
		Source: settings.Source{
			Name: "test_modtime",
			Path: root,
		},
		db:               indexDB,
		scanUpdatedPaths: make(map[string]bool),
		folderSizes:      newFolderSizes(),
	}

	folderPath := "/photos/"
	info, err := os.Stat(photosDir)
	if err != nil {
		t.Fatal(err)
	}
	stored := &iteminfo.FileInfo{
		Path: folderPath,
		ItemInfo: iteminfo.ItemInfo{
			Name:       "photos",
			Type:       "directory",
			Size:       42,
			ModTime:    info.ModTime(),
			Hidden:     true,
			HasPreview: true,
		},
	}
	if err := idx.db.InsertItem("test_modtime", folderPath, stored); err != nil {
		t.Fatalf("InsertItem: %v", err)
	}
	idx.SetFolderSize(folderPath, 42)

	s := &Scanner{
		scanPath: "/",
		idx:      idx,
	}
	s.withStatsLock(func() {
		s.lastScanned = time.Now()
	})
	s.batchItems = make([]*iteminfo.FileInfo, 0, idx.db.BatchSize)

	changed, err := s.checkFolderModtime(folderPath)
	if err != nil {
		t.Fatalf("checkFolderModtime: %v", err)
	}
	if changed {
		t.Fatal("expected unchanged folder")
	}
	s.flushBatch()

	got, ok := idx.GetReducedMetadata(folderPath, true)
	if !ok || got == nil {
		t.Fatal("expected folder metadata after touch update")
	}
	if !got.HasPreview {
		t.Error("HasPreview should be preserved on unchanged modtime touch update")
	}
	if !got.Hidden {
		t.Error("Hidden should be preserved on unchanged modtime touch update")
	}
}

// quickScanIndex reads a tree with a full pass of the scanner for /cloud/
// and dates every folder back, so a quick scan sees only what changes next.
func quickScanIndex(t *testing.T, folders ...string) (*Index, *Scanner) {
	t.Helper()
	root := t.TempDir()
	for _, f := range folders {
		put(t, root, "cloud/"+f+"/file.txt")
	}
	idx := benchIndex(t, root)
	s := idx.createScanner("/cloud/")
	if err := s.runFullScanChild(); err != nil {
		t.Fatal(err)
	}
	past := time.Now().Add(-2 * time.Hour)
	err := filepath.WalkDir(root, func(p string, d os.DirEntry, err error) error {
		if err == nil && d.IsDir() {
			err = os.Chtimes(p, past, past)
		}
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	s.lastScanned = time.Now().Add(-time.Hour)
	return idx, s
}

func TestAQuickScanReadsAChangedFolderDeepDown(t *testing.T) {
	idx, s := quickScanIndex(t, "a/b/c", "d")
	put(t, idx.Path, "cloud/a/b/c/new.txt")
	if err := s.runQuickScanChild(); err != nil {
		t.Fatal(err)
	}
	for _, p := range []string{"/cloud/a/b/c/new.txt", "/cloud/a/b/c/file.txt", "/cloud/d/file.txt"} {
		if got, err := idx.db.GetItem(idx.Name, p); err != nil || got == nil {
			t.Errorf("%s after the quick scan: %+v, %v", p, got, err)
		}
	}
	if size, ok := idx.GetFolderSize("/cloud/a/b/c/"); !ok || size != 8 {
		t.Errorf("size of the changed folder %d (known %v), want 8", size, ok)
	}
}

func TestAQuickScanReadsANewFolderWithItsFiles(t *testing.T) {
	idx, s := quickScanIndex(t, "d")
	put(t, idx.Path, "cloud/d/S01E01/episode.mkv")
	if err := s.runQuickScanChild(); err != nil {
		t.Fatal(err)
	}
	if got, err := idx.db.GetItem(idx.Name, "/cloud/d/S01E01/episode.mkv"); err != nil || got == nil {
		t.Errorf("file in the new folder after the quick scan: %+v, %v", got, err)
	}
	if size, ok := idx.GetFolderSize("/cloud/d/S01E01/"); !ok || size != 4 {
		t.Errorf("size of the new folder %d (known %v), want 4", size, ok)
	}
}

func TestAQuickScanAfterARestartReadsAFolderTheIndexHeldEmpty(t *testing.T) {
	idx, _ := quickScanIndex(t, "d")
	put(t, idx.Path, "cloud/d/S01E01/episode.mkv")
	past := time.Now().Add(-2 * time.Hour)
	for _, dir := range []string{"cloud/d/S01E01", "cloud/d"} {
		if err := os.Chtimes(filepath.Join(idx.Path, dir), past, past); err != nil {
			t.Fatal(err)
		}
	}
	// A read of d listed S01E01 before the downloader filled it.
	listed := &iteminfo.FileInfo{Path: "/cloud/d/S01E01/", ItemInfo: iteminfo.ItemInfo{Name: "S01E01", Type: "directory", ModTime: past}}
	if err := idx.db.InsertItem(idx.Name, "/cloud/d/S01E01/", listed); err != nil {
		t.Fatal(err)
	}

	again := &Index{Source: idx.Source, db: idx.db, mock: true, folderSizes: newFolderSizes(), scanUpdatedPaths: map[string]bool{}}
	if !again.restoreFolderSizes() {
		t.Fatal("nothing restored")
	}
	s := again.createScanner("/cloud/")
	s.lastScanned = time.Now().Add(-time.Hour)
	if err := s.runQuickScanChild(); err != nil {
		t.Fatal(err)
	}
	if got, err := again.db.GetItem(again.Name, "/cloud/d/S01E01/episode.mkv"); err != nil || got == nil {
		t.Errorf("file in the folder after the quick scan: %+v, %v", got, err)
	}
}

func TestAQuickScanReadsAFolderThatChangedWhileTheLastScanRan(t *testing.T) {
	folders := []string{"d"}
	for i := range 200 {
		folders = append(folders, fmt.Sprintf("n%03d", i))
	}
	idx, s := quickScanIndex(t, folders...)
	now := time.Now()
	for _, f := range folders {
		if err := os.Chtimes(filepath.Join(idx.Path, "cloud", f), now, now); err != nil {
			t.Fatal(err)
		}
	}
	began := time.Now()
	if err := s.runChildScan(true); err != nil {
		t.Fatal(err)
	}
	ended := time.Now()

	// An unpacker writes into d after the scan read it, before the scan ends.
	put(t, idx.Path, "cloud/d/S01E01/episode.mkv")
	during := began.Add(ended.Sub(began) / 2)
	for _, dir := range []string{"cloud/d/S01E01", "cloud/d"} {
		if err := os.Chtimes(filepath.Join(idx.Path, dir), during, during); err != nil {
			t.Fatal(err)
		}
	}

	if err := s.runChildScan(true); err != nil {
		t.Fatal(err)
	}
	if got, err := idx.db.GetItem(idx.Name, "/cloud/d/S01E01/episode.mkv"); err != nil || got == nil {
		t.Errorf("file written during the previous scan: %+v, %v", got, err)
	}
}

func TestAQuickScanReadsAFolderWhoseTimeDiffersFromTheIndex(t *testing.T) {
	idx, s := quickScanIndex(t, "d")
	if err := s.runQuickScanChild(); err != nil {
		t.Fatal(err)
	}

	// A change the last scan missed: d is newer than its row, yet older
	// than the start of that scan.
	put(t, idx.Path, "cloud/d/S01E01/episode.mkv")
	missed := s.lastScanned.Add(-30 * time.Minute)
	for _, dir := range []string{"cloud/d/S01E01", "cloud/d"} {
		if err := os.Chtimes(filepath.Join(idx.Path, dir), missed, missed); err != nil {
			t.Fatal(err)
		}
	}

	for range 2 {
		if err := s.runQuickScanChild(); err != nil {
			t.Fatal(err)
		}
	}
	if got, err := idx.db.GetItem(idx.Name, "/cloud/d/S01E01/episode.mkv"); err != nil || got == nil {
		t.Errorf("file in a folder newer than its row: %+v, %v", got, err)
	}
}

func TestReadingAFolderLeavesTheTimeOfTheFoldersInside(t *testing.T) {
	idx, s := quickScanIndex(t, "d/S01")
	if err := s.runQuickScanChild(); err != nil {
		t.Fatal(err)
	}

	put(t, idx.Path, "cloud/d/S01/episode.mkv")
	missed := s.lastScanned.Add(-30 * time.Minute)
	if err := os.Chtimes(filepath.Join(idx.Path, "cloud/d/S01"), missed, missed); err != nil {
		t.Fatal(err)
	}
	if err := idx.RefreshDirectory("/cloud/d/", false); err != nil {
		t.Fatal(err)
	}

	if err := s.runQuickScanChild(); err != nil {
		t.Fatal(err)
	}
	if got, err := idx.db.GetItem(idx.Name, "/cloud/d/S01/episode.mkv"); err != nil || got == nil {
		t.Errorf("file in a folder only its parent was read for: %+v, %v", got, err)
	}
}

func TestTheIndexKeepsAFileAtItsLengthWhenCountingDiskUsage(t *testing.T) {
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "cloud"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "cloud", "notes.txt"), make([]byte, 1000), 0o644); err != nil {
		t.Fatal(err)
	}
	idx := benchIndex(t, root)
	idx.Config.UseLogicalSize = false
	if err := idx.createScanner("/cloud/").runFullScanChild(); err != nil {
		t.Fatal(err)
	}
	got, err := idx.db.GetItem(idx.Name, "/cloud/notes.txt")
	if err != nil || got == nil {
		t.Fatalf("notes.txt after the scan: %+v, %v", got, err)
	}
	if got.Size != 1000 {
		t.Errorf("notes.txt holds %d bytes in the index, want 1000", got.Size)
	}
	if size, ok := idx.GetFolderSize("/cloud/"); !ok || size < 4096 {
		t.Errorf("size of the folder %d (known %v), want the space it takes on disk", size, ok)
	}
}

func TestTheRootQuickScanReadsTheFoldersInTheRoot(t *testing.T) {
	idx, _ := quickScanIndex(t, "a")
	s := idx.createScanner("/")
	s.lastScanned = time.Now().Add(-time.Hour)
	put(t, idx.Path, "cloud/new.txt")
	if err := s.runQuickScanRoot(); err != nil {
		t.Fatal(err)
	}
	if got, err := idx.db.GetItem(idx.Name, "/cloud/new.txt"); err != nil || got == nil {
		t.Errorf("new file after the quick scan: %+v, %v", got, err)
	}
}

// A full pass leaves the folder sizes behind and nothing else per folder,
// so a server that has been scanning for a day holds no more than one that
// just started and loaded the sizes back.
func TestAFullPassKeepsNoMoreThanARestart(t *testing.T) {
	const dirs = 8192
	root := benchTree(t, dirs)
	// The first scan of the process also sets up what the packages below
	// keep for good, such as the MIME tables.
	if err := benchIndex(t, root).createScanner("/cloud/").runFullScanChild(); err != nil {
		t.Fatal(err)
	}
	idx := benchIndex(t, root)
	base := liveHeap()
	if err := idx.createScanner("/cloud/").runFullScanChild(); err != nil {
		t.Fatal(err)
	}
	scanned := liveHeap() - base
	runtime.KeepAlive(idx)

	again := &Index{Source: idx.Source, db: idx.db, mock: true}
	idx = nil
	base = liveHeap()
	if !again.restoreFolderSizes() {
		t.Fatal("nothing restored")
	}
	restored := liveHeap() - base
	runtime.KeepAlive(again)
	if scanned > restored*5/4 {
		t.Errorf("a full pass keeps %d bytes per folder, a restart %d", scanned/dirs, restored/dirs)
	}
}
