package system

import (
	"context"
	"encoding/json"
	"net/http"
	"net/netip"
	"regexp"
	"strconv"
	"strings"
	"sync"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/logring"
)

// diagFile is one part of the bug report: a name, what it holds and the bytes
// behind it.
type diagFile struct {
	Name  string
	About string
	Data  []byte
}

// Report is a part another package adds to the bug report, as the
// remotes package adds the state of its mounts. Collect must leave out every
// credential, and an error it returns becomes the part's content.
type Report struct {
	Name    string
	About   string
	Collect func(ctx context.Context) (any, error)
}

var reports struct {
	mu   sync.Mutex
	list []Report
}

// RegisterReport adds a part to the report. Packages call it from their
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

// diagAbout says in one sentence what each part holds.
var diagAbout = map[string]string{
	"system.json":    "The operating system, kernel, processor, memory, container limits, network interfaces and mounts with their free space.",
	"process.json":   "The process: uptime, CPU time, threads, open files, memory, the names of the environment variables, Go runtime and GC figures and the build.",
	"cpu-top.txt":    "The functions a short CPU profile found busiest.",
	"goroutines.txt": "Every goroutine with its stack, grouped and counted.",
	"heap.txt":       "Where the live memory was allocated.",
	"tools.json":     "The versions of ffmpeg, 7-Zip, MuPDF, Ghostscript, rclone and the libraries, and whether Docker answers.",
	"state.json":     "How the server runs: the build, the sources with their index and free space, sign in, Unraid and the update check.",
	"settings.json":  "The settings file with every secret removed: the sources, the app settings and the remotes.",
	"jobs.json":      "The open and recent jobs with their errors scrubbed.",
	"log.txt":        "The recent log of this process, scrubbed.",
}

// diagRemoved is what the report leaves out on purpose, said at its top so
// nobody takes it for a settings backup.
var diagRemoved = []string{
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
}

// getDiagnostics answers with the bug report as one text to paste into an
// issue.
func (s *service) getDiagnostics(w http.ResponseWriter, r *http.Request) error {
	summary, parts := s.buildDiagnostics(r.Context())
	return v1.WriteJSON(w, r, http.StatusOK, map[string]string{"report": reportText(summary, parts)})
}

// buildDiagnostics gathers the summary and the parts. A read that fails
// becomes the content of its part, since a report that gives up over one
// error is worthless exactly when it is needed.
func (s *service) buildDiagnostics(ctx context.Context) (string, []diagFile) {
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

	text("log.txt", scrub(logring.Default.String()))

	for i, f := range files {
		files[i].About = diagAbout[f.Name]
		if files[i].About == "" {
			files[i].About = about[f.Name]
		}
	}
	return facts.summaryText(), files
}

// scrubbedJSON passes v through JSON and scrubs every string in it, for the
// parts a package other than this one fills.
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
