//go:build desktop

package shellapi

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/shortcut"
)

const setup = "/mnt/user/work/setup.exe"

func withStartMenu(t *testing.T) *env {
	t.Helper()
	if runtime.GOOS != "windows" {
		t.Skip("the Start menu belongs to Windows")
	}
	e := newEnv(t, true)
	e.pc.startMenu = t.TempDir()
	return e
}

func (e *env) startMenu(method string, body any) []string {
	e.t.Helper()
	resp, code, raw := e.do(method, "/shell/startmenu", body)
	if resp.StatusCode != http.StatusOK {
		e.t.Fatalf("%s: got %d %s", method, resp.StatusCode, code)
	}
	var out struct{ Programs []string }
	if err := json.Unmarshal(raw, &out); err != nil {
		e.t.Fatal(err)
	}
	return out.Programs
}

func put(p string, there bool) map[string]any { return map[string]any{"path": p, "there": there} }

func TestAProgramGoesIntoTheStartMenuAndOutAgain(t *testing.T) {
	e := withStartMenu(t)
	if got := e.startMenu(http.MethodGet, nil); len(got) != 0 {
		t.Fatalf("starts with %v", got)
	}
	for range 2 {
		if got := e.startMenu(http.MethodPut, put(setup, true)); !slices.Equal(got, []string{setup}) {
			t.Fatalf("got %v", got)
		}
	}
	made, err := os.ReadDir(e.pc.startMenu)
	if err != nil || len(made) != 1 || made[0].Name() != "setup.lnk" {
		t.Fatalf("made %v, %v", made, err)
	}
	sc, err := shortcut.Read(filepath.Join(e.pc.startMenu, "setup.lnk"))
	if err != nil || !strings.EqualFold(sc.Target, filepath.Join(e.root, "work", "setup.exe")) {
		t.Fatalf("leads to %+v, %v", sc, err)
	}
	if got := e.startMenu(http.MethodPut, put(setup, false)); len(got) != 0 {
		t.Fatalf("still there: %v", got)
	}
	if left, _ := os.ReadDir(e.pc.startMenu); len(left) != 0 {
		t.Fatalf("left %v", left)
	}
}

func TestTheStartMenuKeepsTheEntriesOfOtherPrograms(t *testing.T) {
	e := withStartMenu(t)
	if err := shortcut.Write(filepath.Join(e.pc.startMenu, "setup.lnk"), filepath.Join(e.root, "other", "setup.exe"), false); err != nil {
		t.Fatal(err)
	}
	if got := e.startMenu(http.MethodGet, nil); slices.Contains(got, setup) {
		t.Fatalf("got %v", got)
	}
	e.startMenu(http.MethodPut, put(setup, true))
	if _, err := os.Stat(filepath.Join(e.pc.startMenu, "setup (2).lnk")); err != nil {
		t.Fatal(err)
	}
	e.startMenu(http.MethodPut, put(setup, false))
	left, _ := os.ReadDir(e.pc.startMenu)
	if len(left) != 1 || left[0].Name() != "setup.lnk" {
		t.Fatalf("left %v", left)
	}
}

func TestOnlyAProgramGoesIntoTheStartMenu(t *testing.T) {
	e := withStartMenu(t)
	for _, p := range []string{"/mnt/user/work/notes.txt", "/mnt/user/work"} {
		if resp, code, _ := e.do(http.MethodPut, "/shell/startmenu", put(p, true)); resp.StatusCode != http.StatusBadRequest || code != "notAProgram" {
			t.Errorf("%s: got %d %s", p, resp.StatusCode, code)
		}
	}
}

func TestAComputerWithoutAStartMenuOffersNone(t *testing.T) {
	e := newEnv(t, false)
	var got offersJSON
	_, _, body := e.do(http.MethodGet, "/shell", nil)
	if err := json.Unmarshal(body, &got); err != nil || got.StartMenu == nil || len(got.StartMenu) != 0 {
		t.Fatalf("offers %v, %v", got.StartMenu, err)
	}
	if resp, code, _ := e.do(http.MethodGet, "/shell/startmenu", nil); resp.StatusCode != http.StatusNotFound || code != "noStartMenu" {
		t.Fatalf("got %d %s", resp.StatusCode, code)
	}
	e.pc.startMenu = t.TempDir()
	_, _, body = e.do(http.MethodGet, "/shell", nil)
	if err := json.Unmarshal(body, &got); err != nil || !slices.Contains(got.StartMenu, ".exe") {
		t.Fatalf("offers %v, %v", got.StartMenu, err)
	}
}
