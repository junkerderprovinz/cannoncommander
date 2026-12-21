package system

import (
	"context"
	"errors"
	"io/fs"
	"os"
	"runtime/debug"
	"slices"
	"strings"
	"time"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/dockerengine"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/jobs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/search"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/state"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/settings"
)

// diagAskTimeout bounds a question to Docker or a source's folder.
var diagAskTimeout = 2 * time.Second

// diagLibraries are the modules whose version says the most about a bug:
// the ones that read archives, documents and media or hold the databases.
var diagLibraries = []string{
	"github.com/bodgit/sevenzip",
	"github.com/gen2brain/go-fitz",
	"github.com/gtsteffaniak/go-ffmpeg",
	"github.com/junkerderprovinz/parleyport",
	"github.com/mattn/go-sqlite3",
	"github.com/modelcontextprotocol/go-sdk",
	"github.com/nwaples/rardecode/v2",
	"modernc.org/sqlite",
}

// diagTools is tools.json.
type diagTools struct {
	Programs  map[string]Tool `json:"programs"`
	Libraries []string        `json:"libraries"`
	Docker    diagDocker      `json:"docker"`
}

type diagDocker struct {
	// Socket says the engine's socket is mounted, which only the container
	// needs, for the office servers and the storeroom.
	Socket    bool   `json:"socket"`
	Reachable bool   `json:"reachable"`
	Version   string `json:"version,omitempty"`
	Error     string `json:"error,omitempty"`
}

func (s *service) toolsDiagnostics(ctx context.Context) diagTools {
	out := diagTools{Programs: s.tools.get(), Libraries: []string{}}
	if info, ok := debug.ReadBuildInfo(); ok {
		for _, d := range info.Deps {
			if slices.Contains(diagLibraries, d.Path) {
				out.Libraries = append(out.Libraries, d.Path+"@"+d.Version)
			}
		}
	}
	if !fileExists(dockerengine.Socket) {
		return out
	}
	out.Docker.Socket = true
	dctx, cancel := context.WithTimeout(ctx, diagAskTimeout)
	defer cancel()
	var v struct{ Version string }
	if err := dockerengine.Dial(dockerengine.Socket).Do(dctx, "GET", "/version", nil, &v); err != nil {
		out.Docker.Error = scrub(err.Error())
		return out
	}
	out.Docker.Reachable, out.Docker.Version = true, v.Version
	return out
}

// diagState is state.json: how the server runs.
type diagState struct {
	Version       string          `json:"version"`
	Commit        string          `json:"commit,omitempty"`
	Release       bool            `json:"release"`
	Deployment    string          `json:"deployment"`
	Flatpak       bool            `json:"flatpak,omitempty"`
	Features      Features        `json:"features"`
	Unraid        UnraidInfo      `json:"unraid"`
	LogLevel      string          `json:"logLevel"`
	Sources       []diagSource    `json:"sources"`
	RestartNeeded bool            `json:"restartNeeded"`
	Auth          diagAuth        `json:"auth"`
	Update        *UpdateCheck    `json:"update,omitempty"`
	Error         string          `json:"error,omitempty"`
	Remotes       Mounting        `json:"remotes"`
	Index         []diagIndexNote `json:"index"`
}

// diagSource is a source with what the server finds at its folder.
type diagSource struct {
	Name      string `json:"name"`
	Path      string `json:"path"`
	Folder    string `json:"folder"`
	ReadOnly  bool   `json:"readOnly,omitempty"`
	AdminOnly bool   `json:"adminOnly,omitempty"`
	Device    bool   `json:"device,omitempty"`
	// Problem says why the folder cannot be read, empty when it can.
	Problem    string `json:"problem,omitempty"`
	TotalBytes uint64 `json:"totalBytes,omitempty"`
	FreeBytes  uint64 `json:"freeBytes,omitempty"`
}

// diagIndexNote is one source's index.
type diagIndexNote struct {
	Source      string `json:"source"`
	Status      string `json:"status"`
	Dirs        uint64 `json:"dirs"`
	Files       uint64 `json:"files"`
	LastIndexed string `json:"lastIndexed,omitempty"`
	Scanning    string `json:"scanning,omitempty"`
	QuickScan   int    `json:"quickScanSeconds"`
	FullScan    int    `json:"fullScanSeconds"`
}

// diagAuth counts the accounts and what guards them. Names, hashes, keys
// and tokens stay out.
type diagAuth struct {
	Methods   []string `json:"methods"`
	NoAuth    bool     `json:"noAuth"`
	Accounts  int      `json:"accounts"`
	Admins    int      `json:"admins"`
	TwoFactor int      `json:"twoFactor"`
	Passkeys  int      `json:"passkeys"`
	APITokens int      `json:"apiTokens"`
	Error     string   `json:"error,omitempty"`
}

func (s *service) stateDiagnostics(ctx context.Context) diagState {
	out := diagState{Sources: []diagSource{}, Index: []diagIndexNote{}, Auth: authDiagnostics()}
	in, err := s.info(ctx)
	if err != nil {
		out.Error = scrub(err.Error())
	}
	out.Version, out.Commit, out.Release = in.Version, in.Commit, in.Release
	out.Deployment, out.Flatpak, out.Features, out.Unraid = in.Deployment, in.Flatpak, in.Feature, in.Unraid
	if app, err := s.store.get(ctx); err == nil {
		out.LogLevel, out.Remotes = app.LogLevel, app.Remotes
	}
	if src, err := s.configured(); err == nil {
		out.RestartNeeded = src.RestartNeeded
	}
	s.updates.mu.Lock()
	if !s.updates.at.IsZero() {
		got := s.updates.got
		out.Update = &got
	}
	s.updates.mu.Unlock()

	if s.deps.FS == nil {
		return out
	}
	for _, src := range s.deps.FS.Sources() {
		row := diagSource{Name: src.Name, Path: src.Mount, Folder: src.Root, ReadOnly: src.ReadOnly, AdminOnly: src.AdminOnly, Device: src.Device}
		if err := folderWithin(src.Root, diagAskTimeout); err != nil {
			row.Problem = scrub(err.Error())
		} else if total, free, err := roomWithin(src.Root, diagAskTimeout); err == nil {
			row.TotalBytes, row.FreeBytes = total, free
		}
		out.Sources = append(out.Sources, row)
	}
	for _, ix := range search.States(ctx, s.deps) {
		out.Index = append(out.Index, diagIndexNote{
			Source: ix.Source, Status: ix.Status, Dirs: ix.Dirs, Files: ix.Files, LastIndexed: ix.LastIndexed,
			Scanning: ix.Scanning, QuickScan: ix.QuickScan, FullScan: ix.FullScan,
		})
	}
	return out
}

func authDiagnostics() diagAuth {
	a := settings.Config.Auth
	out := diagAuth{Methods: append([]string{}, a.AuthMethods...), NoAuth: a.Methods.NoAuth}
	if state.MainDB() == nil {
		return out
	}
	all, err := state.GetAllUsers()
	if err != nil {
		out.Error = scrub(err.Error())
		return out
	}
	for _, u := range all {
		out.Accounts++
		if u.Permissions.Admin {
			out.Admins++
		}
		if u.TOTPSecret != "" {
			out.TwoFactor++
		}
		out.Passkeys += len(u.PasskeyCredentials)
		out.APITokens += len(u.Tokens)
	}
	return out
}

var (
	errNoFolder   = errors.New("the folder does not exist")
	errNotAFolder = errors.New("not a folder")
)

// folderWithin checks that a source's folder is there, within wait, since
// it may sit on a share whose server is gone.
func folderWithin(path string, wait time.Duration) error {
	done := make(chan error, 1)
	go func() {
		info, err := os.Stat(path)
		switch {
		case errors.Is(err, fs.ErrNotExist):
			err = errNoFolder
		case err == nil && !info.IsDir():
			err = errNotAFolder
		}
		done <- err
	}()
	select {
	case err := <-done:
		return err
	case <-time.After(wait):
		return errMountSilent
	}
}

// diagJob is one job of jobs.json. Who started it stays out, and so does
// the name of the MCP key behind it.
type diagJob struct {
	ID          string    `json:"id"`
	Kind        string    `json:"kind"`
	State       string    `json:"state"`
	Reason      string    `json:"reason,omitempty"`
	ViaMCP      bool      `json:"viaMcp,omitempty"`
	Name        string    `json:"name"`
	Dest        string    `json:"dest,omitempty"`
	Count       int       `json:"count"`
	TotalBytes  int64     `json:"totalBytes"`
	DoneBytes   int64     `json:"doneBytes"`
	TotalFiles  int64     `json:"totalFiles"`
	DoneFiles   int64     `json:"doneFiles"`
	FailedItems int       `json:"failedItems"`
	Error       string    `json:"error,omitempty"`
	ErrorCode   string    `json:"errorCode,omitempty"`
	CreatedAt   time.Time `json:"createdAt"`
	StartedAt   time.Time `json:"startedAt,omitzero"`
	FinishedAt  time.Time `json:"finishedAt,omitzero"`
}

// jobsDiagnostics lists every job the manager keeps, open ones first.
func (s *service) jobsDiagnostics() []diagJob {
	out := []diagJob{}
	m := jobs.For(s.deps)
	if m == nil {
		return out
	}
	for _, j := range m.List("") {
		out = append(out, diagJob{
			ID: j.ID, Kind: j.Kind, State: string(j.State), Reason: j.Reason, ViaMCP: j.Via != "",
			Name: j.Name, Dest: j.Dest, Count: j.Count, TotalBytes: j.TotalBytes, DoneBytes: j.DoneBytes,
			TotalFiles: j.TotalFiles, DoneFiles: j.DoneFiles, FailedItems: j.FailedItems,
			Error: scrub(j.Error), ErrorCode: j.ErrorCode, CreatedAt: j.CreatedAt, StartedAt: j.StartedAt, FinishedAt: j.FinishedAt,
		})
	}
	return out
}

// sourceFolders are the folders of the sources, for a system without a
// mount table.
func (s *service) sourceFolders() []string {
	var out []string
	if s.deps.FS == nil {
		return out
	}
	for _, src := range s.deps.FS.Sources() {
		if !slices.Contains(out, src.Root) && strings.TrimSpace(src.Root) != "" {
			out = append(out, src.Root)
		}
	}
	return out
}
