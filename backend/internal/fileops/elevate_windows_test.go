//go:build desktop && windows

package fileops_test

import (
	"os"
	"os/exec"
	"testing"

	"golang.org/x/sys/windows"
)

// unlisted denies this account the right to list a folder, and returns the
// function that gives it back.
func unlisted(t *testing.T, e *env, api string) func() {
	t.Helper()
	user, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		t.Fatal(err)
	}
	sid := "*" + user.User.Sid.String()
	dir := e.real(api)
	if out, err := exec.Command("icacls", dir, "/deny", sid+":(RD)").CombinedOutput(); err != nil {
		t.Fatalf("%v: %s", err, out)
	}
	grant := func() { exec.Command("icacls", dir, "/remove:d", sid).Run() }
	t.Cleanup(grant)
	if _, err := os.ReadDir(dir); err == nil {
		t.Skip("this process lists folders past their rights, as an elevated one with the backup privilege does")
	}
	return grant
}
