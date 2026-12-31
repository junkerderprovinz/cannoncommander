package main

import (
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"sync/atomic"
	"testing"
	"time"

	"github.com/junkerderprovinz/cannoncommander/backend/pkg/desktop"
	"github.com/junkerderprovinz/cannoncommander/desktop/schedtask"
	"github.com/junkerderprovinz/cannoncommander/desktop/update"
)

// fakeTask stands in for the scheduled task: it runs for a few looks and may
// leave a new version in the uninstall entry.
type fakeTask struct {
	startErr  error
	looks     atomic.Int32
	started   atomic.Int32
	installed atomic.Pointer[string]
	after     string
	requested bool
}

func useTask(t *testing.T, task *fakeTask, switchFile string) {
	t.Helper()
	before := "1.6.5"
	task.installed.Store(&before)
	oldStart, oldRunning, oldInstalled := startTask, taskRunning, installedVersion
	oldPoll, oldGrace := taskPoll, taskGrace
	startTask = func() error {
		task.requested = requested(switchFile, time.Now())
		if task.startErr != nil {
			return task.startErr
		}
		task.started.Add(1)
		return nil
	}
	taskRunning = func() (bool, error) {
		if task.looks.Add(1) < 3 {
			return true, nil
		}
		if task.after != "" {
			task.installed.Store(&task.after)
		}
		return false, nil
	}
	installedVersion = func() string { return *task.installed.Load() }
	taskPoll, taskGrace = time.Millisecond, 50*time.Millisecond
	t.Cleanup(func() {
		startTask, taskRunning, installedVersion = oldStart, oldRunning, oldInstalled
		taskPoll, taskGrace = oldPoll, oldGrace
	})
}

func testUpdater(t *testing.T) *updater {
	t.Helper()
	up := newUpdater(log.New(io.Discard, "", 0))
	up.u.Version = "v1.6.5"
	up.u.API = releases(t, "")
	return up
}

// releases stands in for GitHub with the release tagged tag, which carries no
// signature, or with none where tag is "".
func releases(t *testing.T, tag string) string {
	t.Helper()
	mux := http.NewServeMux()
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	if tag != "" {
		mux.HandleFunc("GET /repos/"+update.Repo+"/releases/latest", func(w http.ResponseWriter, r *http.Request) {
			fmt.Fprintf(w, `{"tag_name":%q,"assets":[{"name":%q,"browser_download_url":"%[3]s/zip"},{"name":%q,"browser_download_url":"%[3]s/sums"}]}`,
				tag, update.Assets[runtime.GOOS+"/"+runtime.GOARCH], srv.URL, update.ChecksumsFile)
		})
	}
	return srv.URL
}

// outcome waits for the request to end and returns how it went.
func outcome(t *testing.T, up *updater) desktop.UpdateState {
	t.Helper()
	deadline := time.Now().Add(10 * time.Second)
	for time.Now().Before(deadline) {
		if s := up.state(); !s.Running {
			return s
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("the update did not end")
	return desktop.UpdateState{}
}

func TestUpdateNowOnTheInstalledCopyRunsTheTaskAndOffersTheNewVersion(t *testing.T) {
	t.Setenv("FLATPAK_ID", "")
	switchFile := filepath.Join(t.TempDir(), machineSettingsFile)
	if err := writeAutoUpdate(switchFile, false); err != nil {
		t.Fatal(err)
	}
	task := &fakeTask{after: "1.7.0"}
	useTask(t, task, switchFile)
	up := testUpdater(t)

	if err := up.request(switchFile); err != nil {
		t.Fatal(err)
	}
	if s := up.state(); !s.Running || s.Fraction != -1 {
		t.Errorf("while the task runs the card hears %+v", s)
	}
	got := outcome(t, up)
	if got.Ready != "1.7.0" || got.Failed != "" || up.readyVersion() != "1.7.0" {
		t.Fatalf("after the task: %+v, ready %q", got, up.readyVersion())
	}
	if task.started.Load() != 1 || !task.requested {
		t.Errorf("started the task %d times, the switch file held a request: %v", task.started.Load(), task.requested)
	}
}

func TestUpdateNowNamesWhyTheTaskDidNotStart(t *testing.T) {
	t.Setenv("FLATPAK_ID", "")
	for _, tc := range []struct {
		err  error
		want string
	}{
		{fmt.Errorf("%w: 0x80070002", schedtask.ErrNoTask), "noTask"},
		{fmt.Errorf("%w: 0x80070005", schedtask.ErrDenied), "denied"},
		{errors.New("the Task Scheduler is not running"), "failed"},
	} {
		switchFile := filepath.Join(t.TempDir(), machineSettingsFile)
		useTask(t, &fakeTask{startErr: tc.err}, switchFile)
		up := testUpdater(t)
		if err := up.request(switchFile); err != nil {
			t.Fatal(err)
		}
		if got := outcome(t, up); got.Failed != tc.want || got.Ready != "" {
			t.Errorf("%v: the card hears %+v, want %s", tc.err, got, tc.want)
		}
	}
}

func TestATaskThatPutsNoNewVersionInPlaceFails(t *testing.T) {
	t.Setenv("FLATPAK_ID", "")
	switchFile := filepath.Join(t.TempDir(), machineSettingsFile)
	useTask(t, &fakeTask{}, switchFile)
	up := testUpdater(t)
	if err := up.request(switchFile); err != nil {
		t.Fatal(err)
	}
	if got := outcome(t, up); got.Failed != "failed" || got.Ready != "" {
		t.Errorf("the card hears %+v", got)
	}
}

func TestUpdateNowSaysThatANewReleaseIsNotSigned(t *testing.T) {
	t.Setenv("FLATPAK_ID", "")
	for name, switchFile := range map[string]string{
		"portable copy":  "",
		"installed copy": filepath.Join(t.TempDir(), machineSettingsFile),
	} {
		t.Run(name, func(t *testing.T) {
			useTask(t, &fakeTask{}, switchFile)
			up := testUpdater(t)
			up.u.Path = filepath.Join(t.TempDir(), "prog")
			up.u.API = releases(t, "v1.7.0")
			if err := up.request(switchFile); err != nil {
				t.Fatal(err)
			}
			if got := outcome(t, up); got.Failed != "unsigned" || got.Ready != "" {
				t.Errorf("the card hears %+v", got)
			}
		})
	}
}

func TestTheUpdaterKnowsTheReleaseKeys(t *testing.T) {
	if got := testUpdater(t).u.Keys; len(got) == 0 || !slices.Equal(got, update.ReleaseKeys) {
		t.Errorf("the updater takes the keys %v, want %v", got, update.ReleaseKeys)
	}
}

// The daily run of the task may have been first, and the version it put in
// place needs only a restart.
func TestAVersionTheTaskAlreadyPutInPlaceIsReadyWithoutAnotherRun(t *testing.T) {
	t.Setenv("FLATPAK_ID", "")
	switchFile := filepath.Join(t.TempDir(), machineSettingsFile)
	task := &fakeTask{}
	useTask(t, task, switchFile)
	newer := "1.7.0"
	task.installed.Store(&newer)
	up := testUpdater(t)
	if err := up.request(switchFile); err != nil {
		t.Fatal(err)
	}
	if got := outcome(t, up); got.Ready != "1.7.0" || task.started.Load() != 0 {
		t.Errorf("the card hears %+v after %d runs of the task", got, task.started.Load())
	}
}

// A portable copy and an AppImage replace themselves, so they check at once
// instead of waiting for the daily look, whatever the switch says.
func TestUpdateNowOnAPortableCopyChecksAtOnce(t *testing.T) {
	t.Setenv("FLATPAK_ID", "")
	var asked atomic.Int32
	release := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		<-release
		asked.Add(1)
		http.NotFound(w, r)
	}))
	t.Cleanup(srv.Close)
	task := &fakeTask{}
	useTask(t, task, "")
	up := testUpdater(t)
	up.u.API = srv.URL

	if err := up.request(""); err != nil {
		t.Fatal(err)
	}
	if s := up.state(); !s.Running || s.Fraction != 0 {
		t.Errorf("while it checks the card hears %+v", s)
	}
	close(release)
	if got := outcome(t, up); got.Failed != "nothingNewer" || asked.Load() != 1 || task.started.Load() != 0 {
		t.Errorf("the card hears %+v after %d looks and %d runs of the task", got, asked.Load(), task.started.Load())
	}
}

func TestAFlatpakLeavesUpdateNowToTheSoftwareCentre(t *testing.T) {
	t.Setenv("FLATPAK_ID", flatpakID)
	up := testUpdater(t)
	if err := up.request(""); !errors.Is(err, errors.ErrUnsupported) {
		t.Fatalf("Update now in a Flatpak: %v", err)
	}
	if s := up.state(); s.Running {
		t.Errorf("the card hears %+v", s)
	}
}

// The task obeys the switch, except for a request from the window that is
// fresh enough to have come from a click there.
func TestTheTaskHonoursAFreshRequestPastTheSwitch(t *testing.T) {
	path := filepath.Join(t.TempDir(), machineSettingsFile)
	if err := os.WriteFile(path, []byte(`{"autoUpdate":false,"language":"de"}`), 0o644); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	if requested(path, now) {
		t.Fatal("a file without a request reads as one")
	}
	for _, tc := range []struct {
		at   time.Time
		want bool
	}{
		{now.Add(-time.Minute), true},
		{now.Add(-requestLasts - time.Minute), false},
		{now.Add(5 * time.Minute), false},
	} {
		if err := requestUpdate(path, tc.at); err != nil {
			t.Fatal(err)
		}
		if got := requested(path, now); got != tc.want {
			t.Errorf("a request from %v reads %v", now.Sub(tc.at), got)
		}
	}
	if err := requestUpdate(path, time.Time{}); err != nil {
		t.Fatal(err)
	}
	if requested(path, now) || readAutoUpdate(path) {
		t.Error("the answered request stays, or the switch turned on")
	}
	body, _ := os.ReadFile(path)
	if want := `{"autoUpdate":false,"language":"de"}` + "\n"; string(body) != want {
		t.Errorf("the installer's file holds %s", body)
	}
}
