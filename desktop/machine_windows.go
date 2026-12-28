package main

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"golang.org/x/sys/windows"

	"github.com/junkerderprovinz/cannoncommander/backend/cmd"
	"github.com/junkerderprovinz/cannoncommander/desktop/schedtask"
	"github.com/junkerderprovinz/cannoncommander/desktop/update"
)

// isInstalled reports whether this program is the copy the installer put in
// place for all users. A portable copy anywhere else updates itself.
func isInstalled() bool {
	loc := update.InstallLocation(product)
	if loc == "" {
		return false
	}
	exe, err := os.Executable()
	if err != nil {
		return false
	}
	if resolved, err := filepath.EvalSymlinks(exe); err == nil {
		exe = resolved
	}
	return strings.EqualFold(filepath.Dir(exe), filepath.Clean(loc))
}

// machineData returns the installation's folder under ProgramData.
func machineData() (string, error) {
	base, err := windows.KnownFolderPath(windows.FOLDERID_ProgramData, 0)
	if err != nil {
		return "", err
	}
	return filepath.Join(base, product), nil
}

// updateInstalled is what the scheduled task runs as the system account, which
// may write to Program Files: one update of the installed copy, without a
// window, logged beside the switch it obeys. A request from Update now goes
// past the switch once.
func updateInstalled() error {
	dir, err := machineData()
	if err != nil {
		return err
	}
	logger := openUpdateLog(filepath.Join(dir, "update.log"))
	if !isInstalled() {
		logger.Printf("update: this is not the copy installed for all users, so --update leaves it alone")
		return errors.New("not the installed copy")
	}
	// The installer lets only the administrators and the system start the
	// task, and Update now starts it as the person signed in.
	if opened, err := schedtask.AllowSignedIn(updateTask); err != nil {
		logger.Printf("update: signed-in users cannot start %s: %v", updateTask, err)
	} else if opened {
		logger.Printf("update: signed-in users may start %s from here on", updateTask)
	}
	up := newUpdater(logger)
	up.u.UninstallKey = product
	up.u.Uninstaller = update.Uninstallers[runtime.GOOS+"/"+runtime.GOARCH]
	up.u.Cleanup()
	if !update.IsRelease(cmd.Version()) {
		logger.Printf("update: %s is not a release build, so it does not update itself", cmd.Version())
		return nil
	}
	switchFile := filepath.Join(dir, machineSettingsFile)
	if requested(switchFile, time.Now()) {
		logger.Printf("update: Update now asked for this run")
		if err := requestUpdate(switchFile, time.Time{}); err != nil {
			logger.Printf("update: the request stays in %s: %v", switchFile, err)
		}
	} else if !readAutoUpdate(switchFile) {
		logger.Printf("update: Update automatically is off, so this run does nothing")
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Hour)
	defer cancel()
	up.once(ctx)
	version := cmd.Version()
	if v := up.readyVersion(); v != "" {
		version = "v" + v
		if err := up.u.ReplaceUninstaller(ctx, version); err != nil {
			logger.Printf("update: the uninstaller of %s: %v", version, err)
		}
	}
	refreshInstalled(ctx, logger, up.u, version)
	return nil
}
