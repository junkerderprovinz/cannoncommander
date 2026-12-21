package system

import (
	"archive/zip"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime/pprof"
	"strings"
	"testing"
	"time"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/database/users"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/jobs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/logring"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/state"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/settings"
)

func init() {
	diagCPUWindow = 100 * time.Millisecond
	diagSummaryWindow = 100 * time.Millisecond
	jobs.RegisterKind("diagnostics-test", jobs.Kind{Run: func(context.Context, *jobs.Run) error {
		return errors.New("mount failed: sftp://anna:PLANTED-JOB-PASSWORD@nas.lan:22/backups")
	}})
}

// readable is what a person sees of a member: a profile is gzipped, so it is
// unpacked before it is searched.
func readable(t *testing.T, name string, data []byte) string {
	t.Helper()
	if !strings.HasSuffix(name, ".pprof") {
		return string(data)
	}
	zr, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		t.Fatalf("%s is not gzipped: %v", name, err)
	}
	b, err := io.ReadAll(zr)
	if err != nil {
		t.Fatalf("unpack %s: %v", name, err)
	}
	return string(b)
}

// download fetches the report as who and returns its members in order.
func (f *fixture) download(who string) ([]string, map[string]string) {
	f.t.Helper()
	req := httptest.NewRequest(http.MethodGet, "/admin/diagnostics", nil)
	req.Header.Set("X-User", who)
	rec := httptest.NewRecorder()
	f.h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		f.t.Fatalf("download: %d %s", rec.Code, rec.Body)
	}
	if cd := rec.Header().Get("Content-Disposition"); !strings.Contains(cd, "cannoncommander-diagnostics-") {
		f.t.Fatalf("no file name: %q", cd)
	}
	zr, err := zip.NewReader(bytes.NewReader(rec.Body.Bytes()), int64(rec.Body.Len()))
	if err != nil {
		f.t.Fatal(err)
	}
	var names []string
	members := map[string]string{}
	for _, zf := range zr.File {
		rc, err := zf.Open()
		if err != nil {
			f.t.Fatal(err)
		}
		data, err := io.ReadAll(rc)
		rc.Close()
		if err != nil {
			f.t.Fatal(err)
		}
		names = append(names, zf.Name)
		members[zf.Name] = readable(f.t, zf.Name, data)
	}
	return names, members
}

// withState opens the user store in a temporary folder, as the server does
// at its start.
func withState(t *testing.T) {
	t.Helper()
	saved := settings.Config
	t.Cleanup(func() { settings.Config = saved })
	settings.Config.Auth.Methods.NoAuth = false
	settings.Config.Auth.Methods.PasswordAuth.Enabled = true
	settings.Config.Auth.AuthMethods = []string{"password", "passkey"}
	if _, err := state.Initialize(filepath.Join(t.TempDir(), "state.db")); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = state.Close() })
}

func TestTheReportCarriesNoPlantedSecret(t *testing.T) {
	const (
		officeSecret   = "PLANTED-OFFICE-SECRET"
		arrowloopToken = "PLANTED-ARROWLOOP-TOKEN"
		signingKey     = "PLANTED-SIGNING-KEY-PLANTED-SIGNING-KEY-PLANTED"
		totpKey        = "PLANTED-TOTP-KEY-PLANTED-TOTP-KEY-PLANTED-TOTP"
		adminPassword  = "PLANTED-ADMIN-PASSWORD"
		oidcSecret     = "PLANTED-OIDC-SECRET"
		configOffice   = "PLANTED-CONFIG-OFFICE-SECRET"
		userPassword   = "PLANTED-USER-PASSWORD"
		totpSecret     = "PLANTEDTOTPSECRETBASE32AAAA"
		apiToken       = "PLANTED-API-TOKEN"
		passkeyKey     = "PLANTED-PASSKEY-PUBLIC-KEY"
		envValue       = "PLANTED-ENV-VALUE"
		jobPassword    = "PLANTED-JOB-PASSWORD"
		logPassword    = "PLANTED-LOG-PASSWORD"
		logQuery       = "PLANTED-LOG-QUERY-TOKEN"
		logBearer      = "PLANTED-LOG-BEARER"
		shareSlug      = "PLANTEDSHARESLUG42"
	)
	withState(t)
	settings.Config.Auth.Key = signingKey
	settings.Config.Auth.TotpSecret = totpKey
	settings.Config.Auth.Methods.PasswordAuth.AdminPassword = adminPassword
	settings.Config.Auth.Methods.OidcAuth.ClientSecret = oidcSecret
	settings.Config.Integrations.OnlyOffice.Secret = configOffice

	f := newFixture(t)
	if code := f.call("jdp", http.MethodPut, "/admin/app", `{"office":{"kind":"onlyoffice","url":"http://office.lan","secret":"`+officeSecret+`"},"arrowloop":{"url":"http://arrowloop.lan:8080","token":"`+arrowloopToken+`"}}`, nil); code != http.StatusOK {
		t.Fatalf("save app settings: %d", code)
	}

	anna := &users.User{}
	anna.Username = "anna"
	anna.TOTPSecret = totpSecret
	anna.PasskeyCredentials = []users.WebAuthnCredential{{ID: "anna-key", PublicKey: passkeyKey, Name: "Phone"}}
	if err := state.CreateUser(anna, userPassword); err != nil {
		t.Fatal(err)
	}
	token := users.AuthToken{Token: apiToken, Name: "backup script", IssuedAt: time.Now().Unix(), ExpiresAt: time.Now().Add(time.Hour).Unix()}
	if err := state.AddUserToken("anna", token); err != nil {
		t.Fatal(err)
	}

	m := jobs.For(f.svc.deps)
	job, err := m.Submit("jdp", "diagnostics-test", &jobs.Plan{Name: "mount", Items: []jobs.Item{{Path: "/remotes/nas", Name: "nas"}}}, 0, false)
	if err != nil {
		t.Fatal(err)
	}
	for deadline := time.Now().Add(5 * time.Second); ; time.Sleep(20 * time.Millisecond) {
		if j, _ := m.Get(job.ID, false); j.State == jobs.Failed {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("the planted job did not fail")
		}
	}

	t.Setenv("CC_PLANTED_TOKEN", envValue)
	logring.Default.Write([]byte("2026/12/21 10:00:00 [ERROR] webdav: https://jdp:" + logPassword + "@cloud.lan/remote.php/dav refused\n" +
		"2026/12/21 10:00:01 GET     | 200 | 192.168.10.5    | N/A          | 3ms          | \"/api/v1/s/" + shareSlug + "/raw?path=/a.jpg&token=" + logQuery + "\"\n" +
		"2026/12/21 10:00:02 [DEBUG] rclone: Authorization: Bearer " + logBearer + "\n"))

	names, members := f.download("jdp")
	planted := []string{
		officeSecret, arrowloopToken, signingKey, totpKey, adminPassword, oidcSecret, configOffice,
		userPassword, totpSecret, apiToken, passkeyKey, envValue, jobPassword, logPassword, logQuery,
		logBearer, shareSlug,
	}
	for _, name := range names {
		for _, s := range planted {
			if strings.Contains(members[name], s) {
				t.Errorf("%s carries the planted %q", name, s)
			}
		}
	}
	// The report has to see what it hides, or this test is green because the
	// members are empty.
	for member, want := range map[string]string{
		"process.json":  "CC_PLANTED_TOKEN",
		"log.txt":       "webdav: https://",
		"jobs.json":     "mount failed",
		"settings.json": "arrowloop.lan:8080",
		"state.json":    `"twoFactor": 1`,
	} {
		if !strings.Contains(members[member], want) {
			t.Errorf("%s does not carry %q, so it proves nothing: %s", member, want, members[member])
		}
	}
}

func TestTheReportListsItsMembersInOrder(t *testing.T) {
	f := newFixture(t)
	names, members := f.download("jdp")
	want := []string{
		"summary.md", "manifest.json", "system.json", "process.json", "cpu.pprof", "cpu-top.txt",
		"goroutines.txt", "heap.txt", "tools.json", "state.json", "settings.json", "jobs.json", "log.txt",
	}
	if strings.Join(names, " ") != strings.Join(want, " ") {
		t.Fatalf("members %v, want %v", names, want)
	}
	var manifest struct {
		Product  string   `json:"product"`
		Redacted bool     `json:"redacted"`
		Removed  []string `json:"removedOnPurpose"`
		Files    []struct {
			Name  string `json:"name"`
			About string `json:"about"`
		} `json:"files"`
	}
	if err := json.Unmarshal([]byte(members["manifest.json"]), &manifest); err != nil {
		t.Fatal(err)
	}
	if manifest.Product != "CannonCommander" || !manifest.Redacted || len(manifest.Removed) == 0 {
		t.Errorf("manifest %+v", manifest)
	}
	if len(manifest.Files) != len(want) {
		t.Fatalf("the manifest lists %d members, the report holds %d", len(manifest.Files), len(want))
	}
	for i, f := range manifest.Files {
		if f.Name != want[i] || f.About == "" {
			t.Errorf("manifest entry %d: %+v", i, f)
		}
	}
	if !strings.HasPrefix(members["summary.md"], "## CannonCommander diagnostics") {
		t.Errorf("summary.md: %s", members["summary.md"])
	}
}

func TestAReportOfAnotherPackageJoinsTheBundle(t *testing.T) {
	saved := reports.list
	t.Cleanup(func() { reports.list = saved })
	RegisterReport(Report{Name: "remotes.json", About: "The remotes.", Collect: func(context.Context) (any, error) {
		return map[string]int{"mounted": 2}, nil
	}})
	f := newFixture(t)
	names, members := f.download("jdp")
	if names[len(names)-2] != "remotes.json" || !strings.Contains(members["remotes.json"], `"mounted": 2`) {
		t.Fatalf("members %v, remotes.json %q", names, members["remotes.json"])
	}
	if !strings.Contains(members["manifest.json"], "The remotes.") {
		t.Errorf("the manifest does not describe remotes.json: %s", members["manifest.json"])
	}
}

func TestOnlyAdminsGetTheReportOrItsSummary(t *testing.T) {
	f := newFixture(t)
	for _, target := range []string{"/admin/diagnostics", "/admin/diagnostics/summary"} {
		if code := f.call("anna", http.MethodGet, target, "", nil); code != http.StatusForbidden {
			t.Errorf("%s as a user: %d", target, code)
		}
		if code := f.call("", http.MethodGet, target, "", nil); code != http.StatusUnauthorized {
			t.Errorf("%s signed out: %d", target, code)
		}
	}
}

func TestTheSummaryComesAlone(t *testing.T) {
	f := newFixture(t)
	var out struct {
		Summary string `json:"summary"`
	}
	if code := f.call("jdp", http.MethodGet, "/admin/diagnostics/summary", "", &out); code != http.StatusOK {
		t.Fatalf("summary: %d", code)
	}
	for _, want := range []string{"## CannonCommander diagnostics", "### Where the CPU time goes", "### What looks wrong"} {
		if !strings.Contains(out.Summary, want) {
			t.Errorf("the summary lacks %q:\n%s", want, out.Summary)
		}
	}
}

func TestAPublicAddressIsHidden(t *testing.T) {
	for in, want := range map[string]string{
		"192.168.10.10/24": "192.168.10.10/24",
		"172.17.0.3/16":    "172.17.0.3/16",
		"fe80::1/64":       "fe80::1/64",
		"fd00::5/64":       "fd00::5/64",
		"203.0.113.7/24":   "public IPv4/24",
		"2001:db8::7/64":   "public IPv6/64",
	} {
		if got := shownAddress(in); got != want {
			t.Errorf("shownAddress(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestTheScrubberKeepsTheSentenceAndDropsTheSecret(t *testing.T) {
	for in, want := range map[string]string{
		"dial https://bob:hunter2@nas.lan/dav: refused":   "dial https://[redacted]@nas.lan/dav: refused",
		`GET "/api/v1/s/AbC123xyz/raw?path=/x&token=abc"`: `GET "/api/v1/s/[link]/raw?path=/x&token=[redacted]"`,
		"Authorization: Bearer eyJhbGciOi.x.y":            "Authorization: Bearer [redacted]",
		"from 203.0.113.9 and 192.168.1.4":                "from [public IPv4] and 192.168.1.4",
		"copy /mnt/user/Filme/a.mkv done":                 "copy /mnt/user/Filme/a.mkv done",
		"secret=abc password: hunter2 key=xyz":            "secret=[redacted] password: [redacted] key=[redacted]",
	} {
		if got := scrub(in); got != want {
			t.Errorf("scrub(%q)\n got %q\nwant %q", in, got, want)
		}
	}
}

func TestTheTopListCountsFlatAndCumulativeTime(t *testing.T) {
	top := topFunctions([]profileSample{
		{stack: []string{"main.spin", "main.run"}, nanos: 300},
		{stack: []string{"main.spin", "main.run"}, nanos: 100},
		{stack: []string{"runtime.gcBgMarkWorker"}, nanos: 100},
		{stack: []string{"main.run"}, nanos: 0},
	}, 30)
	if len(top) != 3 || top[0].name != "main.spin" || top[0].flat != 400 || top[0].cum != 400 {
		t.Fatalf("top = %+v, want main.spin first with 400 flat", top)
	}
	var run topFunc
	for _, f := range top {
		if f.name == "main.run" {
			run = f
		}
	}
	if run.flat != 0 || run.cum != 400 {
		t.Errorf("main.run = %+v, want 0 flat and 400 cumulative", run)
	}
}

//go:noinline
func burnTheCPU(until time.Time) int {
	n := 0
	for time.Now().Before(until) {
		for i := range 10000 {
			n += i * i
		}
	}
	return n
}

func TestARealProfileReadsBackIntoItsBusiestFunction(t *testing.T) {
	var buf bytes.Buffer
	if err := pprof.StartCPUProfile(&buf); err != nil {
		t.Skip("profiling is busy: " + err.Error())
	}
	_ = burnTheCPU(time.Now().Add(400 * time.Millisecond))
	pprof.StopCPUProfile()
	top, sampled, problem := topOfProfile(buf.Bytes())
	if problem != "" || sampled == 0 || len(top) == 0 {
		t.Fatalf("top %+v, %d sampled, %q", top, sampled, problem)
	}
	for _, f := range top {
		if strings.HasSuffix(f.name, ".burnTheCPU") && f.cum > 0 {
			return
		}
	}
	t.Errorf("burnTheCPU is not in the top list: %+v", top)
}

func TestTheProcessFileReadsTheKernelsCounters(t *testing.T) {
	if _, err := os.Stat("/proc/self/stat"); err != nil {
		t.Skip("no /proc on this system")
	}
	p := readProcSelf()
	if p.threads == 0 || p.rssBytes == 0 {
		t.Errorf("readProcSelf = %+v, want threads and resident memory", p)
	}
}
