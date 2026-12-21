package system

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/netip"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/logring"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/version"
)

// diagFile is one member of the report.
type diagFile struct {
	Name string
	Data []byte
}

// Report is a member another package adds to the diagnostics report, as the
// remotes package adds the state of its mounts. Collect must leave out every
// credential, and an error it returns becomes the member's content.
type Report struct {
	Name    string
	About   string
	Collect func(ctx context.Context) (any, error)
}

var reports struct {
	mu   sync.Mutex
	list []Report
}

// RegisterReport adds a member to the report. Packages call it from their
// Routes.
func RegisterReport(r Report) {
	reports.mu.Lock()
	defer reports.mu.Unlock()
	for i, o := range reports.list {
		if o.Name == r.Name {
			reports.list[i] = r
			return
		}
	}
	reports.list = append(reports.list, r)
}

func registeredReports() []Report {
	reports.mu.Lock()
	defer reports.mu.Unlock()
	return append([]Report(nil), reports.list...)
}

// diagAbout says in one sentence what each member holds.
var diagAbout = map[string]string{
	"summary.md":     "A short summary to paste into a GitHub issue, with what looks wrong.",
	"manifest.json":  "What this file is, what was left out and what each member holds.",
	"system.json":    "The operating system, kernel, processor, memory, container limits, network interfaces and mounts with their free space.",
	"process.json":   "The process: uptime, CPU time, threads, open files, memory, Go runtime and GC figures, build and the names of the environment variables.",
	"cpu.pprof":      "A CPU profile of the process, for go tool pprof.",
	"cpu-top.txt":    "The functions the CPU profile found busiest.",
	"goroutines.txt": "Every goroutine with its stack, grouped and counted.",
	"heap.txt":       "Where the live memory was allocated.",
	"tools.json":     "The versions of ffmpeg, 7-Zip, MuPDF, Ghostscript, rclone and the libraries, and whether Docker answers.",
	"state.json":     "How the server runs: the build, the sources with their index and free space, sign in, Unraid and the update check.",
	"settings.json":  "The settings file with every secret removed: the sources, the app settings and the remotes.",
	"jobs.json":      "The open and recent jobs with their errors scrubbed.",
	"log.txt":        "The recent log of this process, scrubbed.",
}

// diagManifest is the report's cover sheet. It says above all that the file
// is redacted, so nobody mistakes it for a settings backup.
type diagManifest struct {
	Product   string         `json:"product"`
	Version   string         `json:"version"`
	CreatedAt string         `json:"createdAt"`
	Redacted  bool           `json:"redacted"`
	RemovedOn []string       `json:"removedOnPurpose"`
	Notes     []string       `json:"notes"`
	Files     []diagFileNote `json:"files"`
}

type diagFileNote struct {
	Name  string `json:"name"`
	About string `json:"about"`
}

// diagLogCap bounds log.txt at the size of the ring.
const diagLogCap = logring.Size

// getDiagnostics answers with the report as a ZIP. It is built in memory, so
// a failure halfway answers with a problem instead of a broken file.
func (s *service) getDiagnostics(w http.ResponseWriter, r *http.Request) error {
	files := s.buildDiagnostics(r.Context())
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for _, f := range files {
		fw, err := zw.Create(f.Name)
		if err != nil {
			return fmt.Errorf("building the report: %w", err)
		}
		if _, err := fw.Write(f.Data); err != nil {
			return fmt.Errorf("building the report: %w", err)
		}
	}
	if err := zw.Close(); err != nil {
		return fmt.Errorf("building the report: %w", err)
	}
	name := "cannoncommander-diagnostics-" + time.Now().Format("2006-01-02") + ".zip"
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", `attachment; filename="`+name+`"`)
	w.Header().Set("Content-Length", strconv.Itoa(buf.Len()))
	_, _ = w.Write(buf.Bytes())
	return nil
}

// getDiagnosticsSummary answers with summary.md alone, over a shorter CPU
// window, for the copy button beside the download.
func (s *service) getDiagnosticsSummary(w http.ResponseWriter, r *http.Request) error {
	f := s.gatherFacts(r.Context(), diagSummaryWindow)
	return v1.WriteJSON(w, r, http.StatusOK, map[string]string{"summary": f.summaryText()})
}

// buildDiagnostics assembles the members. A read that fails becomes the
// content of its member, since a report that gives up over one error is
// worthless exactly when it is needed.
func (s *service) buildDiagnostics(ctx context.Context) []diagFile {
	var files []diagFile
	about := map[string]string{}
	add := func(name string, v any, err error) {
		if err != nil {
			files = append(files, diagFile{Name: name, Data: []byte(`{"error":` + strconv.Quote(scrub(err.Error())) + `}`)})
			return
		}
		b, mErr := json.MarshalIndent(v, "", "  ")
		if mErr != nil {
			b = []byte(`{"error":` + strconv.Quote(mErr.Error()) + `}`)
		}
		files = append(files, diagFile{Name: name, Data: b})
	}
	text := func(name, body string) {
		files = append(files, diagFile{Name: name, Data: []byte(body)})
	}

	// The profile runs first, so it watches the server at rest rather than
	// the report being put together.
	facts := s.gatherFacts(ctx, diagCPUWindow)
	add("system.json", facts.system, nil)
	add("process.json", facts.process, nil)
	files = append(files, diagFile{Name: "cpu.pprof", Data: facts.cpu.Profile})
	text("cpu-top.txt", cpuTopText(facts.cpu))
	text("goroutines.txt", pprofText("goroutine"))
	text("heap.txt", pprofText("heap"))
	add("tools.json", facts.tools, nil)
	add("state.json", facts.state, nil)

	settingsFile, err := s.export(ctx, false)
	add("settings.json", scrubbedJSON(settingsFile), err)
	add("jobs.json", facts.jobs, nil)
	for _, rep := range registeredReports() {
		v, err := rep.Collect(ctx)
		add(rep.Name, scrubbedJSON(v), err)
		about[rep.Name] = rep.About
	}

	log := scrub(logring.Default.String())
	if len(log) > diagLogCap {
		log = "[older lines dropped]\n" + log[len(log)-diagLogCap:]
	}
	text("log.txt", log)

	body := files
	files = []diagFile{{Name: "summary.md", Data: []byte(facts.summaryText())}}
	add("manifest.json", diagnosticsManifest(append([]diagFile{{Name: "summary.md"}, {Name: "manifest.json"}}, body...), about), nil)
	return append(files, body...)
}

func diagnosticsManifest(members []diagFile, about map[string]string) diagManifest {
	notes := make([]diagFileNote, 0, len(members))
	for _, f := range members {
		text := diagAbout[f.Name]
		if text == "" {
			text = about[f.Name]
		}
		notes = append(notes, diagFileNote{Name: f.Name, About: text})
	}
	return diagManifest{
		Product:   "CannonCommander",
		Version:   version.Version,
		CreatedAt: time.Now().Format(time.RFC3339),
		Redacted:  true,
		RemovedOn: []string{
			"passwords, their hashes and the two-factor secrets of every account",
			"passkeys, API tokens and sessions (only counts are included)",
			"the key that signs sign-ins and the key that encrypts two-factor secrets",
			"the office server's secret and the ArrowLoop token",
			"the credentials of every remote",
			"the OIDC client secret and the admin password of the config file",
			"share links and the passwords behind them",
			"MCP keys and what each key did",
			"the values of environment variables",
			"credentials, tokens and public addresses inside log lines and errors",
		},
		Notes: []string{
			"This is a support file, not a settings backup. Do not import it.",
			"Paths and file names stay in, since most bugs of a file manager are about one. Look through log.txt and jobs.json before you attach the file if a name is private.",
			"log.txt holds this process's recent output. After a restart it starts empty; use docker logs for the run that failed.",
		},
		Files: notes,
	}
}

// scrubbedJSON passes v through JSON and scrubs every string in it, for the
// members a package other than this one fills.
func scrubbedJSON(v any) any {
	b, err := json.Marshal(v)
	if err != nil {
		return v
	}
	var tree any
	if err := json.Unmarshal(b, &tree); err != nil {
		return v
	}
	return scrubTree(tree)
}

func scrubTree(v any) any {
	switch t := v.(type) {
	case string:
		return scrub(t)
	case []any:
		for i := range t {
			t[i] = scrubTree(t[i])
		}
	case map[string]any:
		for k := range t {
			t[k] = scrubTree(t[k])
		}
	}
	return v
}

var (
	// urlUserinfo is the user and password in front of a host, in any scheme.
	urlUserinfo = regexp.MustCompile(`\b([a-zA-Z][a-zA-Z0-9+.-]*://)[^/\s@"'<>]*@`)
	// shareSlug is the part of a share link that opens it, in the page's
	// address and in the API's.
	shareSlug = regexp.MustCompile(`((?:^|["'\s(=])(?:https?://[^/\s"']+)?(?:/[\w.-]+)?(?:/api/v1)?/s/)[^/\s"'?#&]+`)
	// secretQuery is a query parameter that carries a credential.
	secretQuery = regexp.MustCompile(`(?i)([?&](?:token|access_token|refresh_token|code|state|auth|key|signature|sig|password|pass|secret)=)[^&\s"'#]*`)
	// authHeader is the credential of an Authorization header.
	authHeader = regexp.MustCompile(`(?i)\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}`)
	// secretPair is a credential written as name=value or name: value. A
	// value already redacted starts with a bracket and is left alone.
	secretPair = regexp.MustCompile(`(?i)\b((?:password|passwd|pass|secret|client_secret|token|api_key|apikey|key)\s*[=:]\s*)[^\s,;&"'\[\]]+`)
	ipv4       = regexp.MustCompile(`\b\d{1,3}(?:\.\d{1,3}){3}\b`)
	ipv6       = regexp.MustCompile(`[0-9a-fA-F]{0,4}(?::[0-9a-fA-F]{0,4}){2,7}`)
)

// scrub takes credentials, share links and public addresses out of a line of
// text and leaves the rest as it was, so an error still reads as one.
func scrub(s string) string {
	s = urlUserinfo.ReplaceAllString(s, "${1}[redacted]@")
	s = shareSlug.ReplaceAllString(s, "${1}[link]")
	s = secretQuery.ReplaceAllString(s, "${1}[redacted]")
	s = authHeader.ReplaceAllString(s, "${1} [redacted]")
	s = secretPair.ReplaceAllString(s, "${1}[redacted]")
	s = ipv4.ReplaceAllStringFunc(s, publicAddress)
	return ipv6.ReplaceAllStringFunc(s, func(m string) string {
		if strings.Count(m, ":") < 7 && !strings.Contains(m, "::") {
			return m
		}
		return publicAddress(m)
	})
}

// publicAddress hides an address that is reachable from the internet, since
// it says whose machine the report comes from.
func publicAddress(m string) string {
	a, err := netip.ParseAddr(m)
	if err != nil || a.IsPrivate() || a.IsLoopback() || a.IsLinkLocalUnicast() || a.IsUnspecified() || a.IsMulticast() {
		return m
	}
	if a.Is4() {
		return "[public IPv4]"
	}
	return "[public IPv6]"
}

// shownAddress keeps an address of the local network as it is and hides a
// public one behind its family and prefix length.
func shownAddress(cidr string) string {
	p, err := netip.ParsePrefix(cidr)
	if err != nil {
		return "unreadable"
	}
	a := p.Addr()
	if a.IsPrivate() || a.IsLoopback() || a.IsLinkLocalUnicast() || a.IsUnspecified() {
		return cidr
	}
	family := "public IPv6"
	if a.Is4() || a.Is4In6() {
		family = "public IPv4"
	}
	return family + "/" + strconv.Itoa(p.Bits())
}
