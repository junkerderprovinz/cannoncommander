// Package update keeps the desktop app current from CannonCommander's GitHub
// releases. It finds a newer published release, downloads this platform's zip,
// checks it against the release's signed checksums.txt and puts the program
// inside it where the next start picks it up, leaving the running program
// alone.
package update

import (
	"bufio"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
)

// Repo is where CannonCommander's releases are published.
const Repo = "junkerderprovinz/cannoncommander"

// ChecksumsFile is the release file listing the SHA-256 of every other file,
// in the format sha256sum writes.
const ChecksumsFile = "checksums.txt"

// Assets names the zip of each platform desktop.yml builds, as release.yml
// publishes it without the version in its name. Both Macs take the universal
// bundle. People download Windows as an installer, but the installed copy
// updates from the zip, and copies already out there ask for it by this name.
var Assets = map[string]string{
	"windows/amd64": "cannoncommander-windows-amd64.zip",
	"windows/arm64": "cannoncommander-windows-arm64.zip",
	"darwin/amd64":  "cannoncommander-macos-universal.zip",
	"darwin/arm64":  "cannoncommander-macos-universal.zip",
	"linux/amd64":   "cannoncommander-linux-amd64.zip",
	"linux/arm64":   "cannoncommander-linux-arm64.zip",
}

// AppImages names the AppImage release.yml publishes for each Linux machine.
var AppImages = map[string]string{
	"linux/amd64": "cannoncommander-linux-amd64.AppImage",
	"linux/arm64": "cannoncommander-linux-arm64.AppImage",
}

// Uninstallers names the installer release.yml publishes for each Windows
// machine. The installer copies itself into the installation as
// uninstall.exe, so an update of the installed copy puts the new one there.
var Uninstallers = map[string]string{
	"windows/amd64": "cannoncommander-windows-amd64-installer.exe",
	"windows/arm64": "cannoncommander-windows-arm64-installer.exe",
}

// Updater holds what an update needs to know about the program. API, Client
// and Path fall back to GitHub, http.DefaultClient and the running program.
type Updater struct {
	// Repo is "owner/name" on GitHub.
	Repo string
	// Version is the running version, such as "v1.3.0".
	Version string
	// Assets maps "GOOS/GOARCH" to the name of that platform's release zip.
	// A platform without an entry is never updated.
	Assets map[string]string
	// UninstallKey names the entry under
	// HKLM\Software\Microsoft\Windows\CurrentVersion\Uninstall whose
	// DisplayVersion follows an update of the installed copy.
	UninstallKey string
	// Uninstaller names the release file that takes the place of
	// uninstall.exe beside the program, where an installer left one.
	Uninstaller string
	// Keys are the public keys a release may be signed with, in base64.
	// Without one no release is taken.
	Keys []string

	API    string
	Client *http.Client
	// Path is the file, or on macOS the .app bundle, that an update replaces.
	Path string
	// Logf receives what Cleanup and Swap could not do but did not fail on.
	Logf func(format string, args ...any)
	// Progress, when set, hears how far Fetch has come, as FetchFile's
	// progress does.
	Progress func(done, total int64)

	// staged is the version Swap put in place during this run, so a later
	// Check does not fetch it again.
	staged string
}

// ForAppImage points u at the AppImage at path, the file the AppImage runtime
// names in APPIMAGE. The program itself runs from a read-only mount of that
// file, so an update downloads the release's AppImage and puts it in place of
// the file.
func (u *Updater) ForAppImage(path string) {
	u.Path = path
	u.Assets = AppImages
}

// Release is a newer release with a file for this platform.
type Release struct {
	Version string
	asset   string
	url     string
	sumsURL string
	sigURL  string
}

type githubRelease struct {
	TagName    string `json:"tag_name"`
	Prerelease bool   `json:"prerelease"`
	Assets     []struct {
		Name string `json:"name"`
		URL  string `json:"browser_download_url"`
	} `json:"assets"`
}

// release picks the file name, the checksums and their signature out of gr.
func (gr githubRelease) release(name string) *Release {
	rel := &Release{Version: strings.TrimPrefix(gr.TagName, "v"), asset: name}
	for _, a := range gr.Assets {
		switch a.Name {
		case name:
			rel.url = a.URL
		case ChecksumsFile:
			rel.sumsURL = a.URL
		case SignatureFile:
			rel.sigURL = a.URL
		}
	}
	return rel
}

// IsRelease reports whether version names a release an update can start from.
// A build from an untagged or edited tree carries git describe's suffix and is
// not one.
func IsRelease(version string) bool {
	_, ok := parseVersion(version)
	return ok
}

// Newer reports whether a and b are both release versions and a is the newer.
func Newer(a, b string) bool {
	va, ok := parseVersion(a)
	if !ok {
		return false
	}
	vb, ok := parseVersion(b)
	return ok && compare(va, vb) > 0
}

// Check asks GitHub for the newest published release. It returns nil when that
// release is no newer than the running version or than one already staged.
func (u *Updater) Check(ctx context.Context) (*Release, error) {
	current, ok := parseVersion(u.Version)
	if !ok {
		return nil, fmt.Errorf("running version %q is not a release version", u.Version)
	}
	if staged, ok := parseVersion(u.staged); ok {
		current = staged
	}
	name := u.Assets[runtime.GOOS+"/"+runtime.GOARCH]
	if name == "" {
		return nil, fmt.Errorf("no release file for %s/%s", runtime.GOOS, runtime.GOARCH)
	}

	gr, err := u.latest(ctx)
	if err != nil || gr == nil {
		return nil, err
	}
	latest, ok := releaseVersion(*gr)
	if !ok || compare(latest, current) <= 0 {
		return nil, nil
	}

	rel := gr.release(name)
	if rel.url == "" {
		return nil, fmt.Errorf("release %s has no %s", gr.TagName, name)
	}
	return rel, nil
}

// Fetch downloads the release's file into the folder the program sits in, so
// Swap can move the program with a rename, and verifies it against the signed
// checksums.txt. A folder the user cannot write to, as under Program Files or
// on a read-only mount, fails here before anything is downloaded.
func (u *Updater) Fetch(ctx context.Context, rel *Release) (string, error) {
	target, err := u.target()
	if err != nil {
		return "", err
	}
	dir := filepath.Dir(target)
	f, err := os.CreateTemp(dir, downloadPrefix(target)+"*"+filepath.Ext(rel.asset))
	if err != nil {
		return "", fmt.Errorf("cannot write to %s: %w", dir, err)
	}
	keep := false
	defer func() {
		f.Close()
		if !keep {
			os.Remove(f.Name())
		}
	}()

	sums, err := u.signedSums(ctx, rel)
	if err != nil {
		return "", err
	}
	want, ok := lookupSum(sums, rel.asset)
	if !ok {
		return "", fmt.Errorf("%s of release %s lists no checksum for %s", ChecksumsFile, rel.Version, rel.asset)
	}

	if err := u.download(ctx, f, rel.url, rel.asset, want, u.Progress); err != nil {
		return "", err
	}
	if err := f.Close(); err != nil {
		return "", err
	}
	keep = true
	return f.Name(), nil
}

// Vouch checks the signature of rel and downloads nothing else of it.
func (u *Updater) Vouch(ctx context.Context, rel *Release) error {
	_, err := u.signedSums(ctx, rel)
	return err
}

// signedSums is the release's checksums.txt, once one of Keys vouches for it.
func (u *Updater) signedSums(ctx context.Context, rel *Release) ([]byte, error) {
	if rel.sumsURL == "" {
		return nil, fmt.Errorf("release %s has no %s", rel.Version, ChecksumsFile)
	}
	if rel.sigURL == "" {
		return nil, fmt.Errorf("release %s has no %s: %w", rel.Version, SignatureFile, ErrSignature)
	}
	sums, err := u.get(ctx, rel.sumsURL, 1<<20)
	if err != nil {
		return nil, err
	}
	sig, err := u.get(ctx, rel.sigURL, 1<<16)
	if err != nil {
		return nil, err
	}
	return sums, VerifySignature(u.Keys, u.Repo, rel.Version, sums, sig)
}

// FetchFile downloads the file name of the release tagged tag into a
// temporary file in dir and verifies it against that release's signed
// checksums.txt. progress, when set, hears how many bytes have come of how
// many, total being -1 while unknown.
func (u *Updater) FetchFile(ctx context.Context, tag, name, dir string, progress func(done, total int64)) (string, error) {
	resp, err := u.request(ctx, u.api()+"/repos/"+u.Repo+"/releases/tags/"+url.PathEscape(tag))
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("GET %s: %s", resp.Request.URL, resp.Status)
	}
	var gr githubRelease
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&gr); err != nil {
		return "", fmt.Errorf("reading release %s: %w", tag, err)
	}
	rel := gr.release(name)
	if rel.url == "" {
		return "", fmt.Errorf("release %s has no %s", tag, name)
	}
	sums, err := u.signedSums(ctx, rel)
	if err != nil {
		return "", err
	}
	want, ok := lookupSum(sums, name)
	if !ok {
		return "", fmt.Errorf("%s of release %s lists no checksum for %s", ChecksumsFile, tag, name)
	}

	f, err := os.CreateTemp(dir, "."+name+".download-*")
	if err != nil {
		return "", fmt.Errorf("cannot write to %s: %w", dir, err)
	}
	err = u.download(ctx, f, rel.url, name, want, progress)
	if cerr := f.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		os.Remove(f.Name())
		return "", err
	}
	return f.Name(), nil
}

// download writes the file at from into f and fails unless its SHA-256 is
// want.
func (u *Updater) download(ctx context.Context, f *os.File, from, name, want string, progress func(done, total int64)) error {
	resp, err := u.open(ctx, from)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	h := sha256.New()
	var w io.Writer = io.MultiWriter(f, h)
	if progress != nil {
		w = &counter{w: w, total: resp.ContentLength, report: progress}
	}
	if _, err := io.Copy(w, resp.Body); err != nil {
		return fmt.Errorf("downloading %s: %w", name, err)
	}
	if got := hex.EncodeToString(h.Sum(nil)); got != want {
		return fmt.Errorf("%s has checksum %s, but %s says %s", name, got, ChecksumsFile, want)
	}
	return nil
}

// counter tells report how far a download has come.
type counter struct {
	w           io.Writer
	done, total int64
	report      func(done, total int64)
}

func (c *counter) Write(p []byte) (int, error) {
	n, err := c.w.Write(p)
	c.done += int64(n)
	c.report(c.done, c.total)
	return n, err
}

// latest returns the newest published release, or nil while the repository
// has none, which GitHub answers with 404.
func (u *Updater) latest(ctx context.Context) (*githubRelease, error) {
	resp, err := u.request(ctx, u.api()+"/repos/"+u.Repo+"/releases/latest")
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil, nil
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("GET %s: %s", resp.Request.URL, resp.Status)
	}
	var gr githubRelease
	if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&gr); err != nil {
		return nil, fmt.Errorf("reading the latest release: %w", err)
	}
	return &gr, nil
}

// releaseVersion is the version of gr, unless gr is flagged as a pre-release
// or tagged like one (1.4.0-rc1), which an update never goes to.
func releaseVersion(gr githubRelease) (version, bool) {
	if gr.Prerelease {
		return version{}, false
	}
	return parseVersion(gr.TagName)
}

func (u *Updater) api() string {
	if u.API != "" {
		return strings.TrimSuffix(u.API, "/")
	}
	return "https://api.github.com"
}

func (u *Updater) open(ctx context.Context, url string) (*http.Response, error) {
	resp, err := u.request(ctx, url)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		resp.Body.Close()
		return nil, fmt.Errorf("GET %s: %s", url, resp.Status)
	}
	return resp, nil
}

func (u *Updater) request(ctx context.Context, url string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", path.Base(u.Repo)+"/"+u.Version)
	req.Header.Set("Accept", "application/vnd.github+json, application/octet-stream")
	client := u.Client
	if client == nil {
		client = http.DefaultClient
	}
	return client.Do(req)
}

func (u *Updater) get(ctx context.Context, url string, limit int64) ([]byte, error) {
	resp, err := u.open(ctx, url)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	return io.ReadAll(io.LimitReader(resp.Body, limit))
}

func (u *Updater) logf(format string, args ...any) {
	if u.Logf != nil {
		u.Logf(format, args...)
	}
}

// lookupSum finds name in the output of sha256sum, where a "*" before the name
// marks binary mode.
func lookupSum(sums []byte, name string) (string, bool) {
	sc := bufio.NewScanner(bytes.NewReader(sums))
	for sc.Scan() {
		fields := strings.Fields(sc.Text())
		if len(fields) == 2 && strings.TrimPrefix(fields[1], "*") == name {
			return strings.ToLower(fields[0]), true
		}
	}
	return "", false
}

type version [3]int

// parseVersion reads "1.2.3" or "v1.2.3". Anything else, "dev", a commit hash
// and a git describe suffix included, is not a version an update may go to or
// start from.
func parseVersion(s string) (version, bool) {
	parts := strings.Split(strings.TrimPrefix(s, "v"), ".")
	if len(parts) != 3 {
		return version{}, false
	}
	var v version
	for i, p := range parts {
		n, err := strconv.Atoi(p)
		if err != nil || n < 0 {
			return version{}, false
		}
		v[i] = n
	}
	return v, true
}

func compare(a, b version) int {
	return slices.Compare(a[:], b[:])
}
