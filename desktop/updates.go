package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/junkerderprovinz/cannoncommander/backend/cmd"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/appimage"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/desktop"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/flatpak"
	"github.com/junkerderprovinz/cannoncommander/desktop/schedtask"
	"github.com/junkerderprovinz/cannoncommander/desktop/update"
)

// The first check waits for the window and the server to settle; one a day
// follows. An installed copy looks every followEvery for a version the
// scheduled task has put in place.
var (
	updateAPI   = "https://api.github.com"
	firstCheck  = time.Minute
	followEvery = 10 * time.Minute
)

const checkEvery = 24 * time.Hour

// Update now on the installed copy starts the scheduled task as the person
// signed in and follows it every taskPoll. The task has taskGrace to show up
// as running. The tests stand in for the task.
var (
	startTask        = func() error { return schedtask.Run(updateTask) }
	taskRunning      = func() (bool, error) { return schedtask.Running(updateTask) }
	installedVersion = func() string { return update.InstalledVersion(product) }
	taskPoll         = 2 * time.Second
	taskGrace        = 15 * time.Second
)

// requestLasts is how long the task honours a request from Update now. One
// the task never saw is past by its next daily run.
const requestLasts = 10 * time.Minute

var (
	errNothingNewer = errors.New("there is no newer release to install")
	errTaskEnded    = errors.New("the update task ended without a new version in place, see update.log in the installation's folder under ProgramData")
)

// updater keeps the desktop app current. It is the only caller of
// update.Updater in its process, and busy keeps the daily check and Update
// now from running at the same time.
type updater struct {
	u    *update.Updater
	log  *log.Logger
	busy atomic.Bool
	// ready is the version waiting for the next start, which the Info page
	// offers a restart for.
	ready atomic.Pointer[string]
	// asked is how the last Update now went.
	mu    sync.Mutex
	asked desktop.UpdateState
	// swapping is held while the program is being replaced, and by stop for
	// good, so the process never exits halfway through a swap.
	swapping sync.Mutex
}

func newUpdater(logger *log.Logger) *updater {
	u := &update.Updater{
		Repo:    update.Repo,
		Version: cmd.Version(),
		Assets:  update.Assets,
		Keys:    update.ReleaseKeys,
		API:     updateAPI,
		// Long enough for the zip on a slow line, short enough that a
		// connection that stalls does not hold up every later check.
		Client: &http.Client{Timeout: 30 * time.Minute},
		Logf:   logger.Printf,
	}
	if image := appimage.Path(); image != "" {
		u.ForAppImage(image)
	}
	up := &updater{log: logger, u: u}
	u.Progress = up.downloaded
	return up
}

// openUpdateLog appends to the log at path, since a windowed program on
// Windows has no console to say why an update did not happen. A log grown past
// 256 KiB starts over.
func openUpdateLog(path string) *log.Logger {
	var w io.Writer = os.Stderr
	if os.MkdirAll(filepath.Dir(path), 0o755) == nil {
		flags := os.O_CREATE | os.O_WRONLY | os.O_APPEND
		if info, err := os.Stat(path); err == nil && info.Size() > 256<<10 {
			flags |= os.O_TRUNC
		}
		if f, err := os.OpenFile(path, flags, 0o644); err == nil {
			w = f
		}
	}
	return log.New(w, "", log.LstdFlags)
}

// run removes what the last update left and then checks for updates until ctx
// ends, whenever autoUpdate allows. A build that does not know which release
// it is never checks, and a Flatpak leaves updates to the software centre,
// which owns its files.
func (up *updater) run(ctx context.Context, autoUpdate func() bool) {
	if flatpak.ID() != "" {
		up.log.Printf("update: the software centre keeps this Flatpak current")
		return
	}
	up.u.Cleanup()
	if !update.IsRelease(cmd.Version()) {
		up.log.Printf("update: %s is not a release build, so it does not update itself", cmd.Version())
		return
	}
	timer := time.NewTimer(firstCheck)
	defer timer.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
		}
		if autoUpdate() {
			up.once(ctx)
		}
		timer.Reset(checkEvery)
	}
}

// follow is run for the installed copy, which cannot replace itself. It waits
// for the scheduled task to record a newer version in the uninstall entry and
// says once that it starts next time.
func (up *updater) follow(ctx context.Context) {
	tick := time.NewTicker(followEvery)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		}
		if v := installedVersion(); update.Newer(v, cmd.Version()) {
			up.ready.Store(&v)
			return
		}
	}
}

func (up *updater) once(ctx context.Context) {
	if !up.busy.CompareAndSwap(false, true) {
		return
	}
	defer up.busy.Store(false)
	if v, err := up.swap(ctx); err != nil {
		up.log.Printf("update: %v", err)
	} else if v == "" {
		up.log.Printf("update: no newer release")
	}
}

// swap downloads the newest release and puts it in place for the next start.
// It returns the version it put there, or "" when none is newer.
func (up *updater) swap(ctx context.Context) (string, error) {
	rel, err := up.u.Check(ctx)
	if err != nil || rel == nil {
		return "", err
	}
	download, err := up.u.Fetch(ctx, rel)
	if err != nil {
		return "", fmt.Errorf("not updating to %s: %w", rel.Version, err)
	}
	defer os.Remove(download)

	up.swapping.Lock()
	err = up.u.Swap(download, rel)
	up.swapping.Unlock()
	if err != nil {
		return "", fmt.Errorf("not updating to %s: %w", rel.Version, err)
	}
	up.log.Printf("update: %s is in place and starts next time", rel.Version)
	up.ready.Store(&rel.Version)
	return rel.Version, nil
}

// request is the Info page's Update now, which goes past the switch. It
// returns at once and puts the newest release in place in the background:
// through the scheduled task for the copy installed for all users, whose
// switch file is switchFile, and as the daily check does for any other copy,
// for which switchFile is "". One already under way goes on.
func (up *updater) request(switchFile string) error {
	if flatpak.ID() != "" {
		return errors.ErrUnsupported
	}
	if !up.busy.CompareAndSwap(false, true) {
		return nil
	}
	start := desktop.UpdateState{}
	if switchFile != "" {
		start.Fraction = -1
	}
	up.setAsked(start)
	go func() {
		defer up.busy.Store(false)
		ctx, cancel := context.WithTimeout(context.Background(), time.Hour)
		defer cancel()
		var v string
		var err error
		if switchFile != "" {
			v, err = up.throughTask(ctx, switchFile)
		} else {
			v, err = up.swap(ctx)
		}
		if err == nil && v == "" {
			err = errNothingNewer
		}
		if err != nil {
			up.log.Printf("update: %v", err)
			up.setAsked(desktop.UpdateState{Failed: failure(err)})
			return
		}
		up.setAsked(desktop.UpdateState{})
	}()
	return nil
}

// throughTask leaves the request where the task reads its switch, starts the
// task and waits for it to end. It returns the version the task put in
// place.
func (up *updater) throughTask(ctx context.Context, switchFile string) (string, error) {
	// The daily run may have been first, and the task would then find
	// nothing newer than the program it put in place.
	if v := up.installedNewer(); v != "" {
		return v, nil
	}
	if err := requestUpdate(switchFile, time.Now()); err != nil {
		return "", err
	}
	started := time.Now()
	if err := startTask(); err != nil {
		return "", err
	}
	for seen := false; ; {
		select {
		case <-ctx.Done():
			return "", ctx.Err()
		case <-time.After(taskPoll):
		}
		running, err := taskRunning()
		if err != nil {
			return "", err
		}
		if running {
			seen = true
		} else if seen || time.Since(started) >= taskGrace {
			break
		}
	}
	if v := up.installedNewer(); v != "" {
		return v, nil
	}
	// Why the task gave up is only in its log, but a release nobody signed
	// can be told from here.
	if rel, err := up.u.Check(ctx); err == nil && rel != nil {
		if err := up.u.Vouch(ctx, rel); errors.Is(err, update.ErrSignature) {
			return "", err
		}
	}
	return "", errTaskEnded
}

// installedNewer is a newer version the task put in place of the installed
// copy, or "".
func (up *updater) installedNewer() string {
	v := installedVersion()
	if !update.Newer(v, up.u.Version) {
		return ""
	}
	up.ready.Store(&v)
	return v
}

// failure is the word the Info page puts a failed Update now in.
func failure(err error) string {
	switch {
	case errors.Is(err, schedtask.ErrNoTask):
		return "noTask"
	case errors.Is(err, schedtask.ErrDenied):
		return "denied"
	case errors.Is(err, errNothingNewer):
		return "nothingNewer"
	case errors.Is(err, update.ErrSignature):
		return "unsigned"
	}
	return "failed"
}

// state is how Update now goes, for the Info page.
func (up *updater) state() desktop.UpdateState {
	up.mu.Lock()
	s := up.asked
	up.mu.Unlock()
	s.Running = up.busy.Load()
	if s.Ready = up.readyVersion(); s.Ready != "" {
		s.Failed = ""
	}
	return s
}

func (up *updater) setAsked(s desktop.UpdateState) {
	up.mu.Lock()
	up.asked = s
	up.mu.Unlock()
}

// downloaded keeps how far a download has come.
func (up *updater) downloaded(done, total int64) {
	if total <= 0 {
		return
	}
	up.mu.Lock()
	up.asked.Fraction = float64(done) / float64(total)
	up.mu.Unlock()
}

// readyVersion is the version waiting for the next start, or "".
func (up *updater) readyVersion() string {
	if v := up.ready.Load(); v != nil {
		return *v
	}
	return ""
}

// stop takes the swap lock and keeps it, so a swap under way finishes and none
// starts while the program exits.
func (up *updater) stop() {
	up.swapping.Lock()
}

// shellKnows tells the shell once per version, from the person's own session,
// that the program changed, so shortcuts drop the icon they cached for an
// earlier one. The scheduled task that updates the installed copy runs as the
// system account, and what it tells the shell never reaches the desktop. mark
// keeps the version last told.
func shellKnows(mark string) {
	if data, err := os.ReadFile(mark); err == nil && strings.TrimSpace(string(data)) == cmd.Version() {
		return
	}
	exe, err := os.Executable()
	if err != nil {
		return
	}
	update.ShellChanged(exe)
	_ = os.WriteFile(mark, []byte(cmd.Version()), 0o644)
}
