package system

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime/pprof"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/database/users"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/jobs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/logring"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/state"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/settings"
)

func init() {
	diagCPUWindow = 100 * time.Millisecond
	jobs.RegisterKind("diagnostics-test", jobs.Kind{Run: func(context.Context, *jobs.Run) error {
		return errors.New("mount failed: sftp://anna:PLANTED-JOB-PASSWORD@nas.lan:22/backups")
	}})
}

// download fetches the bug report as who and returns its parts in order, the
// summary at its top under the name "summary", and the report itself.
func (f *fixture) download(who string) ([]string, map[string]string, string) {
	f.t.Helper()
	req := httptest.NewRequest(http.MethodGet, "/admin/diagnostics", nil)
	req.Header.Set("X-User", who)
	rec := httptest.NewRecorder()
	f.h.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		f.t.Fatalf("download: %d %s", rec.Code, rec.Body)
	}
	var got struct {
		Report string `json:"report"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		f.t.Fatal(err)
	}
	chunks := strings.Split(got.Report, "<details><summary>")
	names := []string{"summary"}
	members := map[string]string{"summary": chunks[0]}
	for _, c := range chunks[1:] {
		title, rest, ok := strings.Cut(c, "</summary>\n\n")
		name, about, _ := strings.Cut(title, ": ")
		fence, rest, ok2 := strings.Cut(rest, "\n")
		fence = strings.TrimRight(fence, "abcdefghijklmnopqrstuvwxyz")
		body, _, ok3 := strings.Cut(rest, "\n"+fence+"\n\n</details>")
		if !ok || !ok2 || !ok3 || !strings.HasPrefix(fence, "```") || about == "" {
			f.t.Fatalf("a part of the report is not folded as expected:\n%s", c)
		}
		names = append(names, name)
		members[name] = body
	}
	return names, members, got.Report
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

	names, members, _ := f.download("jdp")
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

func TestTheReportHoldsItsPartsInTheirOrder(t *testing.T) {
	f := newFixture(t)
	names, members, report := f.download("jdp")
	want := []string{
		"summary", "system.json", "process.json", "cpu-top.txt", "goroutines.txt", "heap.txt",
		"tools.json", "state.json", "settings.json", "jobs.json", "log.txt",
	}
	if strings.Join(names, " ") != strings.Join(want, " ") {
		t.Fatalf("parts %v, want %v", names, want)
	}
	for _, want := range []string{
		"## CannonCommander diagnostics", "### Where the CPU time goes", "### What looks wrong",
		"This is a bug report, not a settings backup.",
		"the values of environment variables",
	} {
		if !strings.Contains(members["summary"], want) {
			t.Errorf("the top of the report lacks %q:\n%s", want, members["summary"])
		}
	}
	if strings.Contains(report, "cpu.pprof") {
		t.Errorf("the report names the binary profile, which a text cannot carry")
	}
}

func TestAReportOfAnotherPackageJoinsTheBundle(t *testing.T) {
	saved := reports.list
	t.Cleanup(func() { reports.list = saved })
	RegisterReport(Report{Name: "remotes.json", About: "The remotes.", Collect: func(context.Context) (any, error) {
		return map[string]int{"mounted": 2}, nil
	}})
	f := newFixture(t)
	names, members, _ := f.download("jdp")
	if names[len(names)-2] != "remotes.json" || !strings.Contains(members["remotes.json"], `"mounted": 2`) {
		t.Fatalf("members %v, remotes.json %q", names, members["remotes.json"])
	}
	if _, _, report := f.download("jdp"); !strings.Contains(report, "<details><summary>remotes.json: The remotes.</summary>") {
		t.Errorf("the report does not describe remotes.json")
	}
}

func TestOnlyAdminsGetTheReport(t *testing.T) {
	f := newFixture(t)
	for _, target := range []string{"/admin/diagnostics"} {
		if code := f.call("anna", http.MethodGet, target, "", nil); code != http.StatusForbidden {
			t.Errorf("%s as a user: %d", target, code)
		}
		if code := f.call("", http.MethodGet, target, "", nil); code != http.StatusUnauthorized {
			t.Errorf("%s signed out: %d", target, code)
		}
	}
}

func TestTheReportFitsAnIssueAndKeepsTheNewestLog(t *testing.T) {
	f := newFixture(t)
	var log strings.Builder
	for i := range 2000 {
		fmt.Fprintf(&log, "2026/12/21 10:00:00 line %04d %s\n", i, strings.Repeat("x", 490))
	}
	logring.Default.Write([]byte(log.String()))
	_, members, report := f.download("jdp")
	if n := len(report); n > 50_000 {
		t.Errorf("the report is %d characters, more than an issue takes beside its form", n)
	}
	got := members["log.txt"]
	if !strings.Contains(got, "line 1999 ") || strings.Contains(got, "line 0000 ") {
		t.Errorf("the log does not keep its newest lines and leave out the oldest:\n%.200s", got)
	}
	if !strings.HasPrefix(got, "[older lines left out]") {
		t.Errorf("the log does not say lines were left out:\n%.200s", got)
	}
}

func TestEveryPartStaysWhenAllOfThemAreLong(t *testing.T) {
	var parts []diagFile
	for _, name := range []string{"system.json", "process.json", "cpu-top.txt", "goroutines.txt", "heap.txt", "tools.json", "state.json", "settings.json", "jobs.json", "remotes.json", "log.txt"} {
		parts = append(parts, diagFile{Name: name, About: "About " + name + ".", Data: []byte(strings.Repeat("ünïcödé "+name+" ```\n", 20000))})
	}
	text := reportText("## CannonCommander diagnostics\n", parts)
	if len(text) > reportBudget {
		t.Errorf("the report is %d characters, over its budget of %d", len(text), reportBudget)
	}
	if !utf8.ValidString(text) {
		t.Errorf("a cut split a character")
	}
	for _, p := range parts {
		if !strings.Contains(text, "<details><summary>"+p.Name) {
			t.Errorf("%s was crowded out", p.Name)
		}
	}
	if !strings.Contains(text, "````text\n") {
		t.Errorf("a part holding a fence is not fenced around it")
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
