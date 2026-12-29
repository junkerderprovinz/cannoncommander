package indexing

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/gtsteffaniak/go-logger/logger"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/utils"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/indexing/iteminfo"
)

// errScanStopped breaks off a scan when the scheduler stops. What the scan
// read so far is kept, but nothing counts it as done.
var errScanStopped = errors.New("scan stopped")

type Scanner struct {
	scanPath string

	// Adaptive scheduling (see Index.useAdaptiveScheduling)
	currentSchedule int
	calendarSlotSec int64     // UTC unix second in idx.scheduleSlots; 0 if not enrolled
	nextRun         time.Time // next slot time; zero if not scheduled / due immediately
	fullScanCounter int       // quick vs full cadence per folder
	filesChanged    bool

	// Stats (API and persistence)
	complexity    uint
	lastScanned   time.Time
	quickScanTime int
	fullScanTime  int
	numDirs       uint64
	numFiles      uint64
	statsMu       sync.RWMutex

	// Active scan session
	scanStartTime int64

	// Per-scanner state (not shared with other scanners)
	processedInodes map[uint64]struct{}  // Track inodes to detect hardlinks
	foundHardLinks  map[string]uint64    // Path -> size for hardlinks found
	batchItems      []*iteminfo.FileInfo // Accumulates items for bulk insert

	idx *Index
}

func (s *Scanner) withStatsLock(fn func()) {
	s.statsMu.Lock()
	defer s.statsMu.Unlock()
	fn()
}

func (s *Scanner) withStatsRLock(fn func()) {
	s.statsMu.RLock()
	defer s.statsMu.RUnlock()
	fn()
}

// executeScan runs one scan for this scanner (invoked only from the per-index scheduler).
func (s *Scanner) executeScan() {
	stopped := false
	defer func() {
		if r := recover(); r != nil {
			logger.Errorf("[%s] Scanner panic recovered: %v", s.scanPath, r)
		}
		s.idx.mu.Lock()
		s.idx.activeScannerPath = ""
		batch := s.idx.schedulerBatch > 0
		s.idx.mu.Unlock()
		if !batch && !stopped {
			err := s.idx.PostScan()
			if err != nil {
				logger.Errorf("Failed to post scan: %v", err)
			}
		}
	}()

	if s.scanPath != "/" && !s.directoryExists() {
		s.handlePathGone("pre-scan check")
		return
	}

	s.prepareScanState()

	s.idx.mu.Lock()
	s.idx.activeScannerPath = s.scanPath
	s.idx.mu.Unlock()

	// Cadence per scanner path: full when counter==0, then four quick scans, then wrap (5 runs per cycle).
	var pre int
	var quick bool
	s.withStatsLock(func() {
		pre = s.fullScanCounter
		quick = pre > 0 && pre < 5
		s.fullScanCounter++
		if s.fullScanCounter >= 5 {
			s.fullScanCounter = 0
		}
	})
	if err := s.runIndexing(quick); err != nil {
		// The scan that broke off runs again in full or quick, as planned.
		stopped = true
		s.withStatsLock(func() {
			s.fullScanCounter = pre
		})
		return
	}
	s.updateSchedule()
}

// runIndexing performs the actual indexing work
func (s *Scanner) runIndexing(quick bool) error {
	if s.scanPath == "/" {
		return s.runRootScan(quick)
	}
	return s.runChildScan(quick)
}

func (s *Scanner) runRootScan(quick bool) error {
	startTime := time.Now()

	if quick {
		if err := s.runQuickScanRoot(); err != nil {
			return err
		}
		s.statsMu.Lock()
		s.quickScanTime = int(time.Since(startTime).Seconds())
		s.statsMu.Unlock()
	} else {
		if err := s.runFullScanRoot(); err != nil {
			return err
		}
		s.statsMu.Lock()
		s.fullScanTime = int(time.Since(startTime).Seconds())
		s.statsMu.Unlock()
		s.updateComplexity()
	}

	// The start, not the end: a folder that changes after the scan read it
	// must still look changed to the next one.
	s.statsMu.Lock()
	s.lastScanned = startTime
	s.statsMu.Unlock()
	s.checkForNewChildDirectories()
	if err := s.idx.db.ShrinkMemory(); err != nil {
		logger.Errorf("Failed to shrink memory: %v", err)
	}
	return nil
}

func (s *Scanner) runFullScanRoot() error {
	config := Options{
		Recursive:     false,
		IsRoutineScan: true,
	}

	// Reset counters and initialize state for full scan
	s.withStatsLock(func() {
		s.numDirs = 0
		s.numFiles = 0
	})
	s.scanStartTime = time.Now().Unix()
	s.idx.mu.Lock()
	if s.idx.scanSessionStartTime == 0 {
		s.idx.scanSessionStartTime = s.scanStartTime
	}
	s.idx.mu.Unlock()

	s.processedInodes = make(map[uint64]struct{})
	s.foundHardLinks = make(map[string]uint64)

	batchSize := s.idx.db.BatchSize
	s.batchItems = make([]*iteminfo.FileInfo, 0, batchSize)
	s.withStatsLock(func() {
		s.filesChanged = false
	})

	_, _, err := s.idx.indexDirectory("/", config, s)
	if errors.Is(err, errScanStopped) {
		return err
	}
	if err != nil {
		logger.Errorf("Root scanner error: %v", err)
	}

	s.flushBatch()
	s.purgeStaleEntries(true, false) // isRoot=true, isQuickScan=false
	s.syncStatsWithDB()

	s.resetHardlinkTracking()

	s.idx.mu.Lock()
	if s.idx.scanUpdatedPaths == nil {
		s.idx.scanUpdatedPaths = make(map[string]bool)
	} else {
		clear(s.idx.scanUpdatedPaths)
	}
	s.idx.mu.Unlock()
	return nil
}

func (s *Scanner) runQuickScanRoot() error {
	s.scanStartTime = time.Now().Unix()
	s.withStatsLock(func() {
		s.filesChanged = false
	})

	// The root scanner checks the folders directly inside the root.
	s.idx.folderSizesMu.RLock()
	sizes := s.idx.folderSizes
	var foldersToCheck []uint32
	sizes.each(func(id uint32) {
		if id != 0 && sizes.nodes[id].parent == 0 {
			foldersToCheck = append(foldersToCheck, id)
		}
	})
	s.idx.folderSizesMu.RUnlock()

	batchSize := s.idx.db.BatchSize
	s.batchItems = make([]*iteminfo.FileInfo, 0, batchSize)
	if err := s.checkFolders(sizes, foldersToCheck); err != nil {
		return err
	}

	s.flushBatch()
	s.purgeStaleEntries(true, true) // isRoot=true, isQuickScan=true
	s.syncStatsWithDB()
	return nil
}

func (s *Scanner) runChildScan(quick bool) error {
	startTime := time.Now()

	if quick {
		// Quick scan: iterate folderSizes, check modtimes only (257x faster!)
		if err := s.runQuickScanChild(); err != nil {
			return err
		}
		s.withStatsLock(func() {
			s.quickScanTime = int(time.Since(startTime).Seconds())
		})
	} else {
		// Full scan: walk filesystem recursively, read all directory contents
		if err := s.runFullScanChild(); err != nil {
			return err
		}
		s.withStatsLock(func() {
			s.fullScanTime = int(time.Since(startTime).Seconds())
		})
		s.updateComplexity()
	}

	s.withStatsLock(func() {
		s.lastScanned = startTime
	})
	return nil
}

func (s *Scanner) runFullScanChild() error {
	config := Options{
		Recursive:     true,
		IsRoutineScan: true,
	}

	// Reset counters and initialize state for full scan
	s.withStatsLock(func() {
		s.numDirs = 0
		s.numFiles = 0
	})
	s.scanStartTime = time.Now().Unix()
	s.idx.mu.Lock()
	if s.idx.scanSessionStartTime == 0 {
		s.idx.scanSessionStartTime = s.scanStartTime
	}
	s.idx.mu.Unlock()

	s.processedInodes = make(map[uint64]struct{})
	s.foundHardLinks = make(map[string]uint64)
	s.withStatsLock(func() {
		s.filesChanged = false
	})

	batchSize := s.idx.db.BatchSize
	s.batchItems = make([]*iteminfo.FileInfo, 0, batchSize)

	_, _, err := s.idx.indexDirectory(s.scanPath, config, s)
	if errors.Is(err, errScanStopped) {
		return err
	}
	if err != nil {
		if isPathGone(err) {
			s.handlePathGone("full scan")
			return nil
		}
		logger.Errorf("Scanner [%s] error: %v", s.scanPath, err)
	} else if config.Recursive && config.IsRoutineScan {
		s.idx.mu.Lock()
		s.idx.incrementScannerDirsUnlocked()
		s.idx.mu.Unlock()
	}

	s.flushBatch()
	s.purgeStaleEntries(false, false) // isRoot=false, isQuickScan=false
	s.syncStatsWithDB()

	if s.scanPath != "/" {
		if err := s.idx.SyncFolderSizesToDB(); err != nil {
			logger.Errorf("[%s] Failed to sync folder sizes: %v", s.scanPath, err)
		}
	}

	s.resetHardlinkTracking()

	s.idx.mu.Lock()
	for path := range s.idx.scanUpdatedPaths {
		if strings.HasPrefix(path, s.scanPath) {
			delete(s.idx.scanUpdatedPaths, path)
		}
	}
	s.idx.mu.Unlock()
	return nil
}

func (s *Scanner) runQuickScanChild() error {
	s.scanStartTime = time.Now().Unix()
	s.withStatsLock(func() {
		s.filesChanged = false
	})

	// The scanner's own folder is checked even without a size, since only
	// checkFolderModtime finds the new folders inside it.
	s.idx.folderSizesMu.RLock()
	sizes := s.idx.folderSizes
	top, _ := sizes.lookup(s.scanPath)
	var foldersBelow []uint32
	sizes.eachBelow([]string{s.scanPath}, func(id uint32) {
		if id != top {
			foldersBelow = append(foldersBelow, id)
		}
	})
	s.idx.folderSizesMu.RUnlock()

	batchSize := s.idx.db.BatchSize
	s.batchItems = make([]*iteminfo.FileInfo, 0, batchSize)
	if _, err := s.checkFolderModtime(s.scanPath); errors.Is(err, errScanStopped) {
		return err
	}
	if err := s.checkFolders(sizes, foldersBelow); err != nil {
		return err
	}

	s.flushBatch()
	s.purgeStaleEntries(false, true) // isRoot=false, isQuickScan=true
	s.syncStatsWithDB()
	return nil
}

// checkFolders checks the folders a quick scan picked from sizes and passes
// over those that lost their size since.
func (s *Scanner) checkFolders(sizes *folderSizes, ids []uint32) error {
	for _, id := range ids {
		folderPath, ok := s.idx.folderPath(sizes, id)
		if !ok {
			continue
		}
		if _, err := s.checkFolderModtime(folderPath); errors.Is(err, errScanStopped) {
			return err
		}
	}
	return nil
}

// checkForNewChildDirectories detects new top-level directories and creates scanners for them
// Also detects deleted directories and signals their scanners to stop
func (s *Scanner) checkForNewChildDirectories() {
	if s.scanPath != "/" {
		return
	}

	// Get current top-level directories from filesystem (already filtered by exclusion rules)
	currentDirs := s.getTopLevelDirs()
	currentDirsMap := make(map[string]bool)
	for _, dir := range currentDirs {
		currentDirsMap[dir] = true
	}

	// Check which scanners already exist
	s.idx.mu.RLock()
	existingScanners := make(map[string]*Scanner)
	for path, scanner := range s.idx.scanners {
		if path != "/" { // Don't check root scanner
			existingScanners[path] = scanner
		}
	}
	s.idx.mu.RUnlock()

	for path := range existingScanners {
		if !currentDirsMap[path] {
			logger.Debugf("Directory [%s] no longer exists, removing scanner", path)
			s.idx.mu.Lock()
			delete(s.idx.scanners, path)
			s.idx.mu.Unlock()
		}
	}

	// Create scanner for any new directories (getTopLevelDirs already filtered excluded dirs)
	for _, dirPath := range currentDirs {
		_, exists := existingScanners[dirPath]
		if !exists && dirPath != "/" {
			logger.Debugf("Detected new directory, creating scanner: [%s]", dirPath)
			newScanner := s.idx.createScanner(dirPath)

			s.idx.mu.Lock()
			s.idx.scanners[dirPath] = newScanner
			s.idx.mu.Unlock()
		}
	}
}

// getTopLevelDirs returns a list of top-level directory paths in the root
func (s *Scanner) getTopLevelDirs() []string {
	dirs := []string{}
	dir, err := os.Open(s.idx.Path)
	if err != nil {
		logger.Errorf("Failed to open root directory: %v", err)
		return dirs
	}
	defer dir.Close()

	files, err := dir.Readdir(-1)
	if err != nil {
		logger.Errorf("Failed to read root directory: %v", err)
		return dirs
	}

	for _, file := range files {
		file = s.idx.atRoot(file)
		baseName := file.Name()
		realPath := utils.JoinPathAsUnix(s.idx.Path, baseName)
		indexPath := "/" + baseName + "/"
		if !file.IsDir() {
			continue
		}
		if omitList[baseName] {
			logger.Debugf("Skipping scanner creation for omitted directory: %s", realPath)
			continue
		}
		if !s.idx.shouldInclude("/", baseName) {
			logger.Debugf("Skipping scanner creation for non-included directory: %s", realPath)
			continue
		}
		hidden := IsHidden(realPath)
		isSymlink := file.Mode()&os.ModeSymlink != 0
		if s.idx.ShouldSkip(true, indexPath, hidden, isSymlink, true) {
			logger.Debugf("Skipping scanner creation for excluded directory: %s", realPath)
			continue
		}
		dirs = append(dirs, indexPath)
	}

	return dirs
}

// updateSchedule adjusts the scanner's schedule based on whether files changed (adaptive mode only).
func (s *Scanner) updateSchedule() {
	if !s.idx.useAdaptiveScheduling() {
		return
	}

	s.statsMu.Lock()

	// Adjust schedule based on file changes
	if s.filesChanged {
		logger.Debugf("Scanner [%s] detected changes, adjusting schedule", s.scanPath)
		// Floor at 40-minute tier (index 3)
		if s.currentSchedule > 3 {
			s.currentSchedule = 3
		} else if s.currentSchedule > 0 {
			s.currentSchedule--
		}
	} else {
		if s.currentSchedule < len(scanScheduleTiers)-1 {
			s.currentSchedule++
		}
	}

	minTier, maxTier := scheduleTierBoundsForComplexity(s.complexity)
	s.currentSchedule = utils.Clamp(s.currentSchedule, minTier, maxTier)
	// Next slot must use the tier *after* adjustment; using the pre-change interval ignored
	// speed-ups on filesChanged and could schedule the next run in the far future.
	intervalForNext := scanScheduleDuration(s.currentSchedule)
	lastScanned := s.lastScanned
	s.statsMu.Unlock()

	now := time.Now()
	nextRun := computeNextSlotTime(lastScanned, now, intervalForNext)

	s.statsMu.Lock()
	s.nextRun = nextRun
	s.statsMu.Unlock()

	s.idx.registerScannerNextRun(s, nextRun)
}

// updateComplexity calculates the complexity level (1-10) for this scanner's directory
// 0: unknown
func (s *Scanner) updateComplexity() {
	s.statsMu.Lock()
	s.complexity = calculateComplexity(s.fullScanTime, s.numDirs)
	s.statsMu.Unlock()

	// Persist after full scans — release statsMu before Save (same ordering as updateSchedule).
	if err := s.idx.Save(); err != nil {
		logger.Errorf("Failed to save index after complexity update: %v", err)
	}
}

// ensureScanUpdatedPaths initializes scan path tracking for the current scan session.
func (idx *Index) ensureScanUpdatedPaths() {
	idx.mu.Lock()
	defer idx.mu.Unlock()
	if idx.scanUpdatedPaths == nil {
		idx.scanUpdatedPaths = make(map[string]bool)
	}
}

// prepareScanState initializes per-scan maps. Quick scans previously skipped this and could
// panic with "assignment to entry in nil map" when writing scanUpdatedPaths or hardlink tracking.
func (s *Scanner) prepareScanState() {
	s.idx.ensureScanUpdatedPaths()
	if s.processedInodes == nil {
		s.processedInodes = make(map[uint64]struct{})
	}
	if s.foundHardLinks == nil {
		s.foundHardLinks = make(map[string]uint64)
	}
}

func (s *Scanner) resetHardlinkTracking() {
	s.processedInodes = nil
	s.foundHardLinks = nil
}

func isPathGone(err error) bool {
	return err != nil && (os.IsNotExist(err) || errors.Is(err, os.ErrNotExist))
}

// handlePathGone removes a child scanner whose root directory was deleted.
func (s *Scanner) handlePathGone(context string) {
	if s.scanPath == "/" {
		return
	}
	logger.Infof("Scanner [%s] stopping (%s): directory no longer exists", s.scanPath, context)
	s.removeSelf()
}

// directoryExists checks if the scanner's directory still exists
func (s *Scanner) directoryExists() bool {
	realPath := strings.TrimRight(s.idx.Path, "/") + s.scanPath
	realPath = strings.TrimSuffix(realPath, "/")

	_, err := os.Stat(realPath)
	return err == nil
}

// removeSelf removes this scanner from the index's scanner map
func (s *Scanner) removeSelf() {
	s.idx.scheduleSlotsMu.Lock()
	s.idx.removeScannerFromSlotLocked(s)
	s.idx.scheduleSlotsMu.Unlock()

	s.idx.mu.Lock()
	defer s.idx.mu.Unlock()

	delete(s.idx.scanners, s.scanPath)
	logger.Infof("Removed scanner [%s] from active scanners", s.scanPath)
}

func (s *Scanner) syncStatsWithDB() {
	var dirs, files uint64
	var err error

	if s.scanPath == "/" {
		// Root scanner never counts directories (those are handled by child scanners)
		dirs = 0
		files, err = s.idx.db.GetDirectFileCount(s.idx.Name, "/")
	} else {
		// Child scanner: count directories and files recursively
		dirs, files, err = s.idx.db.GetRecursiveCount(s.idx.Name, s.scanPath)
	}

	if err != nil {
		logger.Errorf("Failed to get count for %s: %v", s.scanPath, err)
		return
	}

	s.withStatsLock(func() {
		s.numDirs = dirs
		s.numFiles = files
	})
}

// readChanged reads the folder at folderPath without the folders inside it.
func (s *Scanner) readChanged(realPath, folderPath string, info os.FileInfo) (*iteminfo.FileInfo, error) {
	dir, err := os.Open(realPath)
	if err != nil {
		logger.Errorf("[QUICK_SCAN] Error opening %s: %v", folderPath, err)
		return nil, err
	}
	defer dir.Close()
	dirInfo, err := s.idx.GetDirInfo(dir, info, folderPath, Options{IsRoutineScan: true}, s)
	if err != nil && !errors.Is(err, errScanStopped) {
		logger.Errorf("[QUICK_SCAN] Error getting dir info for %s: %v", folderPath, err)
	}
	return dirInfo, err
}

// unsizedFolders lists the folders in dirInfo the index holds no size for.
func (idx *Index) unsizedFolders(dirInfo *iteminfo.FileInfo) []string {
	var out []string
	for _, f := range dirInfo.Folders {
		p := utils.AddTrailingSlashIfNotExists(dirInfo.Path + f.Name)
		if _, ok := idx.GetFolderSize(p); !ok {
			out = append(out, p)
		}
	}
	return out
}

// takeUnread reports whether the first quick scan after a start still has
// to read folderPath, since it came back from the database empty.
func (idx *Index) takeUnread(folderPath string) bool {
	idx.folderSizesMu.Lock()
	defer idx.folderSizesMu.Unlock()
	return idx.folderSizes.takeUnread(folderPath)
}

// checkFolderModtime reads the folder at folderPath again when its modtime is
// newer than the last scan or differs from its index row, and reports whether
// it did.
func (s *Scanner) checkFolderModtime(folderPath string) (bool, error) {
	if s.idx.stopping() {
		return false, errScanStopped
	}
	realPath := strings.TrimRight(s.idx.Path, "/") + folderPath
	realPath = strings.TrimSuffix(realPath, "/")

	info, err := os.Stat(realPath)
	if err != nil {
		if os.IsNotExist(err) {
			if folderPath == s.scanPath {
				s.handlePathGone("quick scan")
			}
			// Subfolder deleted — stale entries are removed by purge
			return false, nil
		}
		logger.Errorf("[QUICK_SCAN] Error stating %s: %v", folderPath, err)
		return false, err
	}

	// A row holds the time its folder had when it was read, in whole seconds.
	existing, indexed := s.idx.GetReducedMetadata(folderPath, true)
	moved := indexed && existing.ModTime.Unix() != info.ModTime().Unix()
	unread := s.idx.takeUnread(folderPath)
	modtimeChanged := moved || unread || info.ModTime().After(s.lastScanned)

	if modtimeChanged {
		// Modtime changed - read directory contents and update database
		s.withStatsLock(func() {
			s.filesChanged = true
		})

		dirInfo, err := s.readChanged(realPath, folderPath, info)
		if err != nil {
			return true, err
		}
		// Quick scans check only the folders they hold a size for, so a
		// folder another program made here would wait for the next full
		// scan before anything inside it could be found. Such folders are
		// read whole, and this one again so their sizes count.
		if fresh := s.idx.unsizedFolders(dirInfo); len(fresh) > 0 {
			for _, p := range fresh {
				_, _, err := s.idx.readDirectory(p, Options{Recursive: true, IsRoutineScan: true}, s)
				if errors.Is(err, errScanStopped) {
					return true, err
				}
				if err != nil {
					logger.Debugf("[QUICK_SCAN] Failed to read new folder %s: %v", p, err)
				}
			}
			if dirInfo, err = s.readChanged(realPath, folderPath, info); err != nil {
				return true, err
			}
		}

		// Update metadata (will be batched)
		s.idx.UpdateMetadata(dirInfo, s, true)

		// Propagate the freshly computed folder size to ancestors so parent
		// directories reflect changes below this directory.
		s.idx.updateFolderSizeDelta(folderPath, uint64(dirInfo.Size))

		// Track this directory as having been updated (for file purge logic)
		s.idx.mu.Lock()
		if s.idx.scanUpdatedPaths == nil {
			s.idx.scanUpdatedPaths = make(map[string]bool)
		}
		s.idx.scanUpdatedPaths[folderPath] = true
		s.idx.mu.Unlock()

		return true, nil
	}

	// Modtime unchanged - update last_updated to prevent folder from being purged
	// Note: we DON'T add this folder to scanUpdatedPaths, so Phase 2 won't check its files
	// BulkInsertItems overwrites all columns — preserve size/hasPreview/hidden from cache/DB, not hardcoded defaults.
	var sizeForDB int64
	if cached, ok := s.idx.GetFolderSize(folderPath); ok {
		sizeForDB = int64(cached)
	}
	hasPreview := false
	hidden := IsHidden(realPath)
	if indexed {
		hasPreview = existing.HasPreview
		hidden = existing.Hidden
	}
	fileInfo := &iteminfo.FileInfo{
		Path: folderPath,
		ItemInfo: iteminfo.ItemInfo{
			Name:       filepath.Base(strings.TrimSuffix(folderPath, "/")),
			Size:       sizeForDB,
			Created:    getCreatedTime(info, realPath),
			Unix:       unixAttrsOf(info),
			ModTime:    info.ModTime(),
			Type:       "directory",
			Hidden:     hidden,
			HasPreview: hasPreview,
		},
	}

	// Add to batch for bulk update
	s.batchItems = append(s.batchItems, fileInfo)
	if len(s.batchItems) >= s.idx.db.BatchSize {
		s.flushBatch()
	}

	return false, nil
}

func (s *Scanner) purgeStaleEntries(isRoot bool, isQuickScan bool) {
	if s.scanStartTime == 0 {
		return
	}

	var deletedCount int
	var err error

	if isQuickScan {
		// Quick scan cleanup (two-phase):
		// Phase 1: Delete folders that weren't updated (they were deleted from filesystem)
		deletedCount, err = s.idx.db.DeleteStaleFolders(s.idx.Name, s.scanPath, s.scanStartTime, isRoot)
		if err != nil {
			logger.Errorf("[DB_MAINTENANCE] Failed to purge stale folders for %s: %v", s.scanPath, err)
			return
		}

		// Phase 2: Delete files in directories that had modtime changes
		// Collect list of updated directories from this scan
		var updatedDirs []string
		s.idx.mu.RLock()
		for path := range s.idx.scanUpdatedPaths {
			// Only include paths within this scanner's scope
			if s.scanPath == "/" {
				// Root scanner: only direct children (no nested paths)
				if strings.Count(path, "/") == 2 && strings.HasPrefix(path, "/") {
					updatedDirs = append(updatedDirs, path)
				}
			} else {
				// Child scanner: all paths under this scanner's path
				if strings.HasPrefix(path, s.scanPath) {
					updatedDirs = append(updatedDirs, path)
				}
			}
		}
		s.idx.mu.RUnlock()

		if len(updatedDirs) > 0 {
			deletedCount, err = s.idx.db.DeleteStaleFilesInDirs(s.idx.Name, updatedDirs, s.scanStartTime)
			if err != nil {
				logger.Errorf("[DB_MAINTENANCE] Failed to purge stale files in updated dirs for %s: %v", s.scanPath, err)
			}
		}

		err = nil // Reset err since we handled errors separately above
	} else {
		// Full scan cleanup: delete all items not updated in scanner scope
		deletedCount, err = s.idx.db.DeleteStaleEntries(s.idx.Name, s.scanPath, s.scanStartTime, isRoot)
	}

	if err != nil {
		logger.Errorf("[DB_MAINTENANCE] Failed to purge stale entries for %s: %v", s.scanPath, err)
		return
	}
	if deletedCount >= 10000 {
		logger.Warningf("[DB_MAINTENANCE] high purge count (%d) for %s", deletedCount, s.scanPath)
	}
}
