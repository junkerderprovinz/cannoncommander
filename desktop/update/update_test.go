package update

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"testing"
)

const assetName = "prog-test-asset.zip"

type fakeRelease struct {
	tag        string
	prerelease bool
	files      map[string][]byte
}

// withSums adds a checksums.txt holding the real hash of every file, applies
// edit to it and signs the result.
func (r fakeRelease) withSums(edit func(string) string) fakeRelease {
	var b strings.Builder
	for name, data := range r.files {
		sum := sha256.Sum256(data)
		fmt.Fprintf(&b, "%s  %s\n", hex.EncodeToString(sum[:]), name)
	}
	r.files[ChecksumsFile] = []byte(edit(b.String()))
	return r.signedAs(r.tag, testKey)
}

func keep(s string) string { return s }

// serve stands in for GitHub: the latest-release endpoint and the downloads it
// points at.
func serve(t *testing.T, rel fakeRelease) *httptest.Server {
	t.Helper()
	var srv *httptest.Server
	mux := http.NewServeMux()
	describe := func(w http.ResponseWriter, r *http.Request) {
		type asset struct {
			Name string `json:"name"`
			URL  string `json:"browser_download_url"`
		}
		body := struct {
			TagName    string  `json:"tag_name"`
			HTMLURL    string  `json:"html_url"`
			Prerelease bool    `json:"prerelease"`
			Assets     []asset `json:"assets"`
		}{TagName: rel.tag, HTMLURL: srv.URL + "/releases/" + rel.tag, Prerelease: rel.prerelease, Assets: []asset{}}
		for name := range rel.files {
			body.Assets = append(body.Assets, asset{name, srv.URL + "/download/" + name})
		}
		json.NewEncoder(w).Encode(body)
	}
	mux.HandleFunc("GET /repos/owner/prog/releases/latest", describe)
	mux.HandleFunc("GET /repos/owner/prog/releases/tags/{tag}", func(w http.ResponseWriter, r *http.Request) {
		if r.PathValue("tag") != rel.tag {
			http.NotFound(w, r)
			return
		}
		describe(w, r)
	})
	mux.HandleFunc("GET /download/{name}", func(w http.ResponseWriter, r *http.Request) {
		data, ok := rel.files[r.PathValue("name")]
		if !ok {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Length", strconv.Itoa(len(data)))
		w.Write(data)
	})
	srv = httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return srv
}

// newUpdater points at srv and at a program file in a fresh folder.
func newUpdater(t *testing.T, srv *httptest.Server, version string) *Updater {
	t.Helper()
	dir := t.TempDir()
	prog := filepath.Join(dir, "prog")
	if err := os.WriteFile(prog, []byte("old program"), 0o755); err != nil {
		t.Fatal(err)
	}
	return &Updater{
		Repo:    "owner/prog",
		Version: version,
		Assets:  map[string]string{runtime.GOOS + "/" + runtime.GOARCH: assetName},
		Keys:    []string{publicKey(testKey)},
		API:     srv.URL,
		Client:  srv.Client(),
		Path:    prog,
		Logf:    t.Logf,
	}
}

// programZip is a release zip as desktop.yml packs one: the program alone at
// the top level, under the name the build gave it.
func programZip(t *testing.T, body string) []byte {
	t.Helper()
	var buf bytes.Buffer
	w := zip.NewWriter(&buf)
	h := &zip.FileHeader{Name: "CannonCommander", Method: zip.Deflate}
	h.SetMode(0o755)
	fw, err := w.CreateHeader(h)
	if err != nil {
		t.Fatal(err)
	}
	fw.Write([]byte(body))
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func release(t *testing.T, tag string) fakeRelease {
	return fakeRelease{tag: tag, files: map[string][]byte{assetName: programZip(t, "new program "+tag)}}
}

func dirEntries(t *testing.T, dir string) []string {
	t.Helper()
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, e := range entries {
		names = append(names, e.Name())
	}
	return names
}

func TestCheckOffersANewerRelease(t *testing.T) {
	srv := serve(t, release(t, "v1.4.0").withSums(keep))
	rel, err := newUpdater(t, srv, "v1.3.0").Check(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if rel == nil || rel.Version != "1.4.0" {
		t.Fatalf("got %+v, want release 1.4.0", rel)
	}
}

func TestCheckIgnoresTheSameOrAnOlderRelease(t *testing.T) {
	for _, tag := range []string{"v1.3.0", "v1.2.9", "v0.9.0"} {
		srv := serve(t, release(t, tag).withSums(keep))
		rel, err := newUpdater(t, srv, "v1.3.0").Check(context.Background())
		if err != nil || rel != nil {
			t.Errorf("%s: got %+v, %v; want nothing", tag, rel, err)
		}
	}
}

func TestCheckIgnoresPreReleases(t *testing.T) {
	flagged := release(t, "v2.0.0").withSums(keep)
	flagged.prerelease = true
	for _, rel := range []fakeRelease{flagged, release(t, "v2.0.0-rc1").withSums(keep)} {
		srv := serve(t, rel)
		got, err := newUpdater(t, srv, "v1.3.0").Check(context.Background())
		if err != nil || got != nil {
			t.Errorf("%s: got %+v, %v; want nothing", rel.tag, got, err)
		}
	}
}

func TestCheckFindsNothingWhileTheRepositoryHasNoRelease(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	t.Cleanup(srv.Close)
	rel, err := newUpdater(t, srv, "v1.3.0").Check(context.Background())
	if err != nil || rel != nil {
		t.Fatalf("got %v, %v", rel, err)
	}
}

func TestCheckRefusesADevBuild(t *testing.T) {
	srv := serve(t, release(t, "v1.4.0").withSums(keep))
	for _, v := range []string{"", "dev"} {
		if _, err := newUpdater(t, srv, v).Check(context.Background()); err == nil {
			t.Errorf("a build with version %q checked for updates", v)
		}
	}
}

func TestCheckFailsWithoutAFileForThisPlatform(t *testing.T) {
	srv := serve(t, release(t, "v1.4.0").withSums(keep))
	u := newUpdater(t, srv, "v1.3.0")
	u.Assets = map[string]string{"plan9/mips": assetName}
	if _, err := u.Check(context.Background()); err == nil {
		t.Error("checked for a platform the program has no file for")
	}

	missing := fakeRelease{tag: "v1.4.0", files: map[string][]byte{"other": []byte("x")}}
	srv = serve(t, missing.withSums(keep))
	if _, err := newUpdater(t, srv, "v1.3.0").Check(context.Background()); err == nil {
		t.Error("offered a release that lacks this platform's file")
	}
}

func TestFetchVerifiesTheChecksum(t *testing.T) {
	cases := []struct {
		name string
		rel  fakeRelease
		ok   bool
	}{
		{"right", release(t, "v1.4.0").withSums(keep), true},
		{"wrong", release(t, "v1.4.0").withSums(func(s string) string {
			return strings.Replace(s, s[:8], "00000000", 1)
		}), false},
		{"not listed", release(t, "v1.4.0").withSums(func(string) string { return "" }), false},
		{"no checksums.txt", release(t, "v1.4.0"), false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			u := newUpdater(t, serve(t, c.rel), "v1.3.0")
			rel, err := u.Check(context.Background())
			if err != nil || rel == nil {
				t.Fatalf("check: %+v, %v", rel, err)
			}
			download, err := u.Fetch(context.Background(), rel)
			if !c.ok {
				if err == nil {
					t.Fatal("fetched a file that does not match its checksum")
				}
				if got := dirEntries(t, filepath.Dir(u.Path)); len(got) != 1 {
					t.Fatalf("left %v behind", got)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			data, err := os.ReadFile(download)
			if err != nil || !bytes.Equal(data, c.rel.files[assetName]) {
				t.Fatalf("download differs from the release file: %v", err)
			}
			if filepath.Dir(download) != filepath.Dir(u.Path) {
				t.Errorf("downloaded to %s, away from the program", download)
			}
		})
	}
}

func TestFetchTellsHowFarTheDownloadHasCome(t *testing.T) {
	rel := release(t, "v1.4.0").withSums(keep)
	u := newUpdater(t, serve(t, rel), "v1.3.0")
	var done, total int64
	u.Progress = func(d, t int64) { done, total = d, t }
	found, err := u.Check(context.Background())
	if err != nil || found == nil {
		t.Fatalf("check: %+v, %v", found, err)
	}
	download, err := u.Fetch(context.Background(), found)
	if err != nil {
		t.Fatal(err)
	}
	os.Remove(download)
	if size := int64(len(rel.files[assetName])); done != size || total != size {
		t.Errorf("heard %d of %d bytes, want all %d", done, total, size)
	}
}

func TestAnUpdateReplacesTheProgramAndIsNotFetchedTwice(t *testing.T) {
	u := newUpdater(t, serve(t, release(t, "v1.4.0").withSums(keep)), "v1.3.0")
	ctx := context.Background()
	rel, err := u.Check(ctx)
	if err != nil {
		t.Fatal(err)
	}
	download, err := u.Fetch(ctx, rel)
	if err != nil {
		t.Fatal(err)
	}
	if err := u.Swap(download, rel); err != nil {
		t.Fatal(err)
	}
	os.Remove(download)
	if data, _ := os.ReadFile(u.Path); string(data) != "new program v1.4.0" {
		t.Fatalf("program holds %q after the swap", data)
	}
	if again, err := u.Check(ctx); err != nil || again != nil {
		t.Errorf("after staging 1.4.0, check offered %+v, %v", again, err)
	}

	u.Cleanup()
	if got := dirEntries(t, filepath.Dir(u.Path)); len(got) != 1 {
		t.Errorf("cleanup left %v", got)
	}
}

func TestAnUpdateTellsTheShellThatTheProgramChanged(t *testing.T) {
	var told []string
	was := ShellChanged
	ShellChanged = func(path string) { told = append(told, path) }
	t.Cleanup(func() { ShellChanged = was })
	u := newUpdater(t, serve(t, release(t, "v1.4.0").withSums(keep)), "v1.3.0")
	ctx := context.Background()
	rel, err := u.Check(ctx)
	if err != nil {
		t.Fatal(err)
	}
	download, err := u.Fetch(ctx, rel)
	if err != nil {
		t.Fatal(err)
	}
	if err := u.Swap(download, rel); err != nil {
		t.Fatal(err)
	}
	if len(told) != 1 || told[0] != u.Path {
		t.Errorf("told the shell about %v, want %s", told, u.Path)
	}
}

func TestAnUpdateOfTheInstalledCopyBringsTheNewUninstaller(t *testing.T) {
	rel := release(t, "v1.4.0")
	rel.files["prog-installer.exe"] = []byte("installer v1.4.0")
	u := newUpdater(t, serve(t, rel.withSums(keep)), "v1.3.0")
	u.Uninstaller = "prog-installer.exe"
	un := filepath.Join(filepath.Dir(u.Path), "uninstall.exe")
	if err := os.WriteFile(un, []byte("installer v1.0.0"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := u.ReplaceUninstaller(context.Background(), "v1.4.0"); err != nil {
		t.Fatal(err)
	}
	if got := readFile(t, un); got != "installer v1.4.0" {
		t.Errorf("uninstall.exe holds %q", got)
	}
	if got := dirEntries(t, filepath.Dir(u.Path)); len(got) != 2 {
		t.Errorf("left %v", got)
	}
}

func TestACopyWithoutAnUninstallerGetsNone(t *testing.T) {
	rel := release(t, "v1.4.0")
	rel.files["prog-installer.exe"] = []byte("installer v1.4.0")
	u := newUpdater(t, serve(t, rel.withSums(keep)), "v1.3.0")
	u.Uninstaller = "prog-installer.exe"
	if err := u.ReplaceUninstaller(context.Background(), "v1.4.0"); err != nil {
		t.Fatal(err)
	}
	if got := dirEntries(t, filepath.Dir(u.Path)); len(got) != 1 {
		t.Errorf("a portable copy got %v", got)
	}
}

func TestTheReleasePublishesTheInstallersTheUpdateBrings(t *testing.T) {
	yml, err := os.ReadFile(filepath.Join("..", "..", ".github", "workflows", "release.yml"))
	if err != nil {
		t.Fatal(err)
	}
	for target, name := range Uninstallers {
		if !strings.Contains(string(yml), "bundles/"+name) {
			t.Errorf("Uninstallers maps %s to %s, which release.yml does not publish", target, name)
		}
	}
}

func TestSwapRefusesAZipThatIsNotTheProgramAlone(t *testing.T) {
	cases := map[string][]zipEntry{
		"empty":     nil,
		"two files": {{"CannonCommander", "a", 0o755}, {"README", "b", 0o644}},
		"a folder":  {{"CannonCommander/", "", os.ModeDir | 0o755}, {"CannonCommander/CannonCommander", "a", 0o755}},
	}
	for name, entries := range cases {
		t.Run(name, func(t *testing.T) {
			u := newUpdater(t, serve(t, release(t, "v1.4.0")), "v1.3.0")
			download := filepath.Join(filepath.Dir(u.Path), downloadPrefix(u.Path)+"zip")
			writeZip(t, download, entries)
			if err := u.Swap(download, &Release{Version: "1.4.0", asset: assetName}); err == nil {
				t.Fatal("swapped in a zip that does not hold the program alone")
			}
			if got := readFile(t, u.Path); got != "old program" {
				t.Errorf("program holds %q", got)
			}
		})
	}
}

func TestCleanupRemovesTheOldProgramAndStrayDownloads(t *testing.T) {
	dir := t.TempDir()
	prog := filepath.Join(dir, "prog")
	for _, p := range []string{prog, prog + ".old", filepath.Join(dir, downloadPrefix(prog)+"123")} {
		if err := os.WriteFile(p, []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	(&Updater{Path: prog, Logf: t.Logf}).Cleanup()
	if got := dirEntries(t, dir); len(got) != 1 || got[0] != "prog" {
		t.Errorf("left %v, want only prog", got)
	}
}

func TestParseVersion(t *testing.T) {
	for s, want := range map[string]bool{
		"1.3.0": true, "v1.3.0": true, "10.20.30": true,
		"": false, "dev": false, "1.3": false, "1.3.0-rc1": false, "1.3.0.1": false, "v1.x.0": false,
	} {
		if _, ok := parseVersion(s); ok != want {
			t.Errorf("parseVersion(%q) ok = %v, want %v", s, ok, want)
		}
	}
	a, _ := parseVersion("1.10.0")
	b, _ := parseVersion("1.9.9")
	if compare(a, b) <= 0 {
		t.Error("1.10.0 is not newer than 1.9.9")
	}
}

func TestNewerNeedsTwoReleaseVersions(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want bool
	}{
		{"1.3.0", "v1.2.9", true},
		{"1.2.0", "v1.2.0", false},
		{"1.1.0", "1.2.0", false},
		{"1.3.0", "dev", false},
		{"", "1.2.0", false},
	} {
		if got := Newer(c.a, c.b); got != c.want {
			t.Errorf("Newer(%q, %q) = %v, want %v", c.a, c.b, got, c.want)
		}
	}
}

func TestLookupSumReadsSha256sumOutput(t *testing.T) {
	sums := []byte("ABCDEF  one.exe\n123456 *two.zip\n")
	if got, ok := lookupSum(sums, "one.exe"); !ok || got != "abcdef" {
		t.Errorf("one.exe: %q, %v", got, ok)
	}
	if got, ok := lookupSum(sums, "two.zip"); !ok || got != "123456" {
		t.Errorf("two.zip: %q, %v", got, ok)
	}
	if _, ok := lookupSum(sums, "one"); ok {
		t.Error("matched a name only by its prefix")
	}
}

// An asset desktop.yml does not build is an update that never downloads, and a
// bundle or AppImage it builds without an entry here is one no copy updates to.
func TestAssetsMatchTheDesktopWorkflow(t *testing.T) {
	yml, err := os.ReadFile(filepath.Join("..", "..", ".github", "workflows", "desktop.yml"))
	if err != nil {
		t.Fatal(err)
	}
	// A checkout on Windows may carry CRLF.
	text := strings.ReplaceAll(string(yml), "\r\n", "\n")
	built := regexp.MustCompile(`(?m)^\s+platform: (\S+)\n\s+slug: (\S+)$`).FindAllStringSubmatch(text, -1)
	if len(built) == 0 {
		t.Fatal("desktop.yml: no platform line followed by a slug line in the matrix")
	}
	published := map[string]bool{}
	images := map[string]bool{}
	for _, m := range built {
		if base, ok := strings.CutSuffix(m[2], "-appimage"); ok {
			images[m[1]] = true
			if got := AppImages[m[1]]; got != "cannoncommander-"+base+".AppImage" {
				t.Errorf("desktop.yml builds %s, but AppImages[%q] = %q", m[2], m[1], got)
			}
			continue
		}
		platform, name := m[1], "cannoncommander-"+m[2]+".zip"
		published[name] = true
		targets := []string{platform}
		if platform == "darwin/universal" {
			targets = []string{"darwin/amd64", "darwin/arm64"}
		}
		for _, target := range targets {
			if got := Assets[target]; got != name {
				t.Errorf("desktop.yml builds %s into %s, but Assets[%q] = %q", platform, name, target, got)
			}
		}
	}
	for target, name := range Assets {
		if !published[name] {
			t.Errorf("Assets maps %s to %s, which desktop.yml does not build", target, name)
		}
	}
	for target := range AppImages {
		if !images[target] {
			t.Errorf("AppImages has %s, which desktop.yml does not build", target)
		}
	}
}

// The updater asks for the zip and the AppImage without a version in their
// names, so the release has to publish them under those names and list them in
// checksums.txt.
func TestTheReleasePublishesTheUnversionedFilesWithTheirChecksums(t *testing.T) {
	yml, err := os.ReadFile(filepath.Join("..", "..", ".github", "workflows", "release.yml"))
	if err != nil {
		t.Fatal(err)
	}
	want := []string{
		`"dist/cannoncommander-${slug}.zip"`,
		"sha256sum *.zip",
		"*.AppImage > " + ChecksumsFile,
		"dist/*.AppImage",
		"dist/" + ChecksumsFile,
	}
	for _, name := range AppImages {
		want = append(want, "bundles/"+name)
	}
	for _, want := range want {
		if !strings.Contains(string(yml), want) {
			t.Errorf("release.yml does not contain %s", want)
		}
	}
}

func TestFetchFileGetsANamedFileOfATaggedReleaseAndChecksIt(t *testing.T) {
	rel := fakeRelease{tag: "v1.4.0", files: map[string][]byte{"extra.zip": []byte("the extra file")}}.withSums(keep)
	u := newUpdater(t, serve(t, rel), "v1.3.0")
	dir := t.TempDir()
	var done, total int64
	got, err := u.FetchFile(context.Background(), "v1.4.0", "extra.zip", dir, func(d, t int64) { done, total = d, t })
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Dir(got) != dir {
		t.Errorf("downloaded to %s, want a file in %s", got, dir)
	}
	if data, _ := os.ReadFile(got); string(data) != "the extra file" {
		t.Errorf("downloaded %q", data)
	}
	if done != int64(len("the extra file")) || total != done {
		t.Errorf("progress ended at %d of %d", done, total)
	}
}

func TestFetchFileRefusesAFileThatDoesNotMatchItsChecksum(t *testing.T) {
	rel := fakeRelease{tag: "v1.4.0", files: map[string][]byte{"extra.zip": []byte("the extra file")}}.withSums(func(s string) string {
		return strings.Replace(s, s[:4], "0000", 1)
	})
	u := newUpdater(t, serve(t, rel), "v1.3.0")
	dir := t.TempDir()
	if _, err := u.FetchFile(context.Background(), "v1.4.0", "extra.zip", dir, nil); err == nil || !strings.Contains(err.Error(), "checksum") {
		t.Fatalf("got %v, want a checksum mismatch", err)
	}
	if left, _ := os.ReadDir(dir); len(left) != 0 {
		t.Errorf("left %d files behind", len(left))
	}
}

func TestFetchFileTakesOnlyASignedRelease(t *testing.T) {
	signed := func() fakeRelease {
		return fakeRelease{tag: "v1.4.0", files: map[string][]byte{"extra.zip": []byte("the extra file")}}.withSums(keep)
	}
	for name, rel := range map[string]fakeRelease{
		"no signature":               signed().without(SignatureFile),
		"signed with an unknown key": signed().signedAs("v1.4.0", otherKey),
		"signed for another version": signed().signedAs("v1.3.5", testKey),
	} {
		t.Run(name, func(t *testing.T) {
			dir := t.TempDir()
			u := newUpdater(t, serve(t, rel), "v1.3.0")
			if _, err := u.FetchFile(t.Context(), "v1.4.0", "extra.zip", dir, nil); !errors.Is(err, ErrSignature) {
				t.Errorf("got %v, want ErrSignature", err)
			}
			if got := dirEntries(t, dir); len(got) != 0 {
				t.Errorf("left %v behind", got)
			}
		})
	}
}

func TestVouchLooksAtTheSignatureAlone(t *testing.T) {
	for _, c := range []struct {
		name string
		rel  fakeRelease
		want error
	}{
		{"signed", release(t, "v1.4.0").withSums(keep), nil},
		{"not signed", release(t, "v1.4.0").withSums(keep).without(SignatureFile), ErrSignature},
	} {
		u := newUpdater(t, serve(t, c.rel), "v1.3.0")
		rel, err := u.Check(t.Context())
		if err != nil || rel == nil {
			t.Fatalf("check: %+v, %v", rel, err)
		}
		if err := u.Vouch(t.Context(), rel); !errors.Is(err, c.want) {
			t.Errorf("%s: got %v, want %v", c.name, err, c.want)
		}
	}
}

func TestFetchFileNeedsTheTaggedRelease(t *testing.T) {
	rel := fakeRelease{tag: "v1.4.0", files: map[string][]byte{"extra.zip": []byte("x")}}.withSums(keep)
	u := newUpdater(t, serve(t, rel), "v1.3.0")
	if _, err := u.FetchFile(context.Background(), "v1.5.0", "extra.zip", t.TempDir(), nil); err == nil {
		t.Fatal("a release that does not exist gave a file")
	}
	if _, err := u.FetchFile(context.Background(), "v1.4.0", "other.zip", t.TempDir(), nil); err == nil {
		t.Fatal("a file the release lacks was downloaded")
	}
}
