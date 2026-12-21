package system

import (
	"bytes"
	"cmp"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"runtime/debug"
	"runtime/metrics"
	"runtime/pprof"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

// diagCPUWindow is how long the report profiles the server, and
// diagSummaryWindow how long the summary alone does: a copy button has to
// answer while the browser still counts the click.
var (
	diagCPUWindow     = 5 * time.Second
	diagSummaryWindow = 2 * time.Second
)

// The kernel's files, fixed so the tests of other systems read nothing.
const (
	procDir   = "/proc"
	cgroupDir = "/sys/fs/cgroup"
)

// cpuProfileMu lets one profile run at a time, which is all the runtime allows.
var cpuProfileMu sync.Mutex

// diagTopCount is how many functions cpu-top.txt lists.
const diagTopCount = 30

// cpuReading is what the server, its container and the host did while the
// profile ran.
type cpuReading struct {
	Window time.Duration
	// Profile is the pprof file, empty when profiling was refused.
	Profile    []byte
	ProfileErr string
	Top        []topFunc
	// SampledNanos is the CPU time the profile saw.
	SampledNanos int64
	// ProcessPercent is the server's CPU over the window, 100 for one core,
	// and ContainerPercent its container's, children such as rclone and
	// ffmpeg included, which is the figure docker stats shows.
	// HostBusyPercent is the whole machine's share. Each is nil where the
	// kernel has no counter for it.
	ProcessPercent   *float64
	ContainerPercent *float64
	HostBusyPercent  *float64
	// CPULimit is how many CPUs the container may use, 0 without a limit.
	CPULimit float64
}

// cpuCounters are the kernel's running CPU totals at one moment.
type cpuCounters struct {
	hostBusy, hostTotal int64
	cgroupUsec          int64
}

func readCPUCounters() cpuCounters {
	var c cpuCounters
	if line, _, _ := strings.Cut(readTrimmed(filepath.Join(procDir, "stat")), "\n"); strings.HasPrefix(line, "cpu ") {
		for i, f := range strings.Fields(line)[1:] {
			n, _ := strconv.ParseInt(f, 10, 64)
			c.hostTotal += n
			// idle and iowait are the time the CPUs had nothing to do.
			if i != 3 && i != 4 {
				c.hostBusy += n
			}
		}
	}
	for _, line := range strings.Split(readTrimmed(filepath.Join(cgroupDir, "cpu.stat")), "\n") {
		if v, ok := strings.CutPrefix(line, "usage_usec "); ok {
			c.cgroupUsec, _ = strconv.ParseInt(v, 10, 64)
		}
	}
	if c.cgroupUsec == 0 {
		if ns, err := strconv.ParseInt(readTrimmed(filepath.Join(cgroupDir, "cpuacct", "cpuacct.usage")), 10, 64); err == nil {
			c.cgroupUsec = ns / 1000
		}
	}
	return c
}

// cpuLimit is how many CPUs the cgroup allows, 0 without a limit.
func cpuLimit() float64 {
	quota, period := "", ""
	if max := readTrimmed(filepath.Join(cgroupDir, "cpu.max")); max != "" {
		quota, period, _ = strings.Cut(max, " ")
	} else {
		quota = readTrimmed(filepath.Join(cgroupDir, "cpu", "cpu.cfs_quota_us"))
		period = readTrimmed(filepath.Join(cgroupDir, "cpu", "cpu.cfs_period_us"))
	}
	q, qErr := strconv.ParseFloat(quota, 64)
	p, pErr := strconv.ParseFloat(period, 64)
	if qErr != nil || pErr != nil || q <= 0 || p <= 0 {
		return 0
	}
	return q / p
}

// measureCPU profiles the server for window and reads the kernel's CPU
// counters before and after.
func measureCPU(window time.Duration) cpuReading {
	r := cpuReading{Window: window, CPULimit: cpuLimit()}
	cpuProfileMu.Lock()
	defer cpuProfileMu.Unlock()

	var buf bytes.Buffer
	profiling := pprof.StartCPUProfile(&buf)
	if profiling != nil {
		r.ProfileErr = profiling.Error()
	}
	before, beforeSelf, began := readCPUCounters(), readProcSelf(), time.Now()
	time.Sleep(window)
	after, afterSelf := readCPUCounters(), readProcSelf()
	elapsed := time.Since(began).Seconds()
	if profiling == nil {
		pprof.StopCPUProfile()
		r.Profile = buf.Bytes()
		r.Top, r.SampledNanos, r.ProfileErr = topOfProfile(r.Profile)
	}

	if afterSelf.cpuTicks > 0 {
		r.ProcessPercent = percent(float64(afterSelf.cpuTicks-beforeSelf.cpuTicks)/clockTicks, elapsed)
	}
	if after.cgroupUsec > 0 {
		r.ContainerPercent = percent(float64(after.cgroupUsec-before.cgroupUsec)/1e6, elapsed)
	}
	if after.hostTotal > before.hostTotal {
		busy := round1(float64(after.hostBusy-before.hostBusy) / float64(after.hostTotal-before.hostTotal) * 100)
		r.HostBusyPercent = &busy
	}
	return r
}

func percent(seconds, over float64) *float64 {
	p := round1(seconds / over * 100)
	return &p
}

func round1(f float64) float64 {
	return float64(int64(f*10+0.5)) / 10
}

// profileSample is one sample of a CPU profile: the functions on its stack,
// innermost first, and the CPU time it stands for.
type profileSample struct {
	stack []string
	nanos int64
}

// topFunc is one line of the top list: CPU time spent in the function itself
// and in it or anything it called.
type topFunc struct {
	name      string
	flat, cum int64
}

// topOfProfile reads a CPU profile into its top list.
func topOfProfile(raw []byte) ([]topFunc, int64, string) {
	samples, err := readProfile(raw, "cpu")
	if err != nil {
		return nil, 0, err.Error()
	}
	var total int64
	for _, s := range samples {
		total += s.nanos
	}
	return topFunctions(samples, diagTopCount), total, ""
}

// topFunctions ranks the functions of samples by the time spent in them
// alone, the cumulative time breaking ties, and keeps the first n. A
// function that appears twice on one stack counts once towards its
// cumulative time.
func topFunctions(samples []profileSample, n int) []topFunc {
	byName := map[string]*topFunc{}
	get := func(name string) *topFunc {
		f := byName[name]
		if f == nil {
			f = &topFunc{name: name}
			byName[name] = f
		}
		return f
	}
	for _, s := range samples {
		if len(s.stack) == 0 || s.nanos == 0 {
			continue
		}
		get(s.stack[0]).flat += s.nanos
		seen := map[string]bool{}
		for _, name := range s.stack {
			if !seen[name] {
				seen[name] = true
				get(name).cum += s.nanos
			}
		}
	}
	out := make([]topFunc, 0, len(byName))
	for _, f := range byName {
		out = append(out, *f)
	}
	slices.SortFunc(out, func(a, b topFunc) int {
		return cmp.Or(cmp.Compare(b.flat, a.flat), cmp.Compare(b.cum, a.cum), strings.Compare(a.name, b.name))
	})
	return out[:min(n, len(out))]
}

// cpuTopText renders the top list the way go tool pprof -top does.
func cpuTopText(r cpuReading) string {
	var b strings.Builder
	fmt.Fprintf(&b, "CPU profile over %s, %s of CPU time sampled\n", r.Window, time.Duration(r.SampledNanos))
	if r.ProfileErr != "" {
		fmt.Fprintf(&b, "No profile: %s\n", r.ProfileErr)
		return b.String()
	}
	if len(r.Top) == 0 {
		b.WriteString("No samples: the server was idle.\n")
		return b.String()
	}
	fmt.Fprintf(&b, "%10s %6s %6s %10s %6s  %s\n", "flat", "flat%", "sum%", "cum", "cum%", "function")
	var sum int64
	share := func(v int64) float64 { return float64(v) / float64(max(r.SampledNanos, 1)) * 100 }
	for _, f := range r.Top {
		sum += f.flat
		fmt.Fprintf(&b, "%10s %5.1f%% %5.1f%% %10s %5.1f%%  %s\n",
			time.Duration(f.flat).Round(time.Millisecond), share(f.flat), share(sum),
			time.Duration(f.cum).Round(time.Millisecond), share(f.cum), f.name)
	}
	return b.String()
}

// pprofText renders one of the runtime's own profiles in its text form,
// which carries no function arguments.
func pprofText(name string) string {
	p := pprof.Lookup(name)
	if p == nil {
		return "no " + name + " profile\n"
	}
	var b bytes.Buffer
	if err := p.WriteTo(&b, 1); err != nil {
		return "the " + name + " profile could not be written: " + err.Error() + "\n"
	}
	return b.String()
}

// clockTicks is USER_HZ, the unit of the CPU times in /proc, which Linux
// fixes at 100 on every architecture Go runs on.
const clockTicks = 100

// procSelf is what the kernel counts for this process. Off Linux it stays
// empty.
type procSelf struct {
	cpuTicks, userTicks, systemTicks int64
	threads, rssBytes, openFiles     int64
}

func readProcSelf() procSelf {
	var p procSelf
	if b, err := os.ReadFile(filepath.Join(procDir, "self", "stat")); err == nil {
		// The command name in parentheses may hold spaces, so the fields
		// are counted from the closing one.
		if i := bytes.LastIndexByte(b, ')'); i >= 0 {
			f := strings.Fields(string(b[i+1:]))
			if len(f) > 12 {
				p.userTicks, _ = strconv.ParseInt(f[11], 10, 64)
				p.systemTicks, _ = strconv.ParseInt(f[12], 10, 64)
				p.cpuTicks = p.userTicks + p.systemTicks
			}
		}
	}
	for _, line := range strings.Split(readTrimmed(filepath.Join(procDir, "self", "status")), "\n") {
		key, value, ok := strings.Cut(line, ":")
		f := strings.Fields(value)
		if !ok || len(f) == 0 {
			continue
		}
		n, _ := strconv.ParseInt(f[0], 10, 64)
		switch key {
		case "Threads":
			p.threads = n
		case "VmRSS":
			p.rssBytes = n << 10
		}
	}
	if fds, err := os.ReadDir(filepath.Join(procDir, "self", "fd")); err == nil {
		p.openFiles = int64(len(fds))
	}
	return p
}

// diagProcess is process.json.
type diagProcess struct {
	PID              int                `json:"pid"`
	StartedAt        string             `json:"startedAt"`
	UptimeSeconds    int64              `json:"uptimeSeconds"`
	UserCPUSeconds   *float64           `json:"userCpuSeconds,omitempty"`
	SystemCPUSeconds *float64           `json:"systemCpuSeconds,omitempty"`
	CPUPercentNow    *float64           `json:"cpuPercentNow,omitempty"`
	Threads          int64              `json:"threads,omitempty"`
	OpenFiles        int64              `json:"openFiles,omitempty"`
	RSSBytes         int64              `json:"rssBytes,omitempty"`
	GoVersion        string             `json:"goVersion"`
	GOMAXPROCS       int                `json:"gomaxprocs"`
	NumCPU           int                `json:"numCpu"`
	Goroutines       int                `json:"goroutines"`
	Runtime          map[string]float64 `json:"runtime"`
	Build            *diagBuild         `json:"build,omitempty"`
	Env              []string           `json:"env"`
}

// diagBuild is what the binary says about how it was built. The linker
// flags stay out, since a build can pass anything through them.
type diagBuild struct {
	Main     string            `json:"main"`
	Settings map[string]string `json:"settings"`
	Deps     []string          `json:"deps"`
}

func processDiagnostics(cpu cpuReading) diagProcess {
	self := readProcSelf()
	out := diagProcess{
		PID:           os.Getpid(),
		StartedAt:     started.Format(time.RFC3339),
		UptimeSeconds: int64(time.Since(started).Seconds()),
		CPUPercentNow: cpu.ProcessPercent,
		Threads:       self.threads,
		OpenFiles:     self.openFiles,
		RSSBytes:      self.rssBytes,
		GoVersion:     runtime.Version(),
		GOMAXPROCS:    runtime.GOMAXPROCS(0),
		NumCPU:        runtime.NumCPU(),
		Goroutines:    runtime.NumGoroutine(),
		Runtime:       runtimeMetrics(),
		Env:           envNames(),
	}
	if self.cpuTicks > 0 {
		user, system := float64(self.userTicks)/clockTicks, float64(self.systemTicks)/clockTicks
		out.UserCPUSeconds, out.SystemCPUSeconds = &user, &system
	}
	if info, ok := debug.ReadBuildInfo(); ok {
		b := &diagBuild{Main: info.Main.Path + "@" + info.Main.Version, Settings: map[string]string{}, Deps: []string{}}
		for _, s := range info.Settings {
			if s.Key != "-ldflags" {
				b.Settings[s.Key] = s.Value
			}
		}
		for _, d := range info.Deps {
			b.Deps = append(b.Deps, d.Path+"@"+d.Version)
		}
		out.Build = b
	}
	return out
}

// runtimeMetrics reads every single-valued metric the Go runtime offers:
// memory classes, GC cycles and goals, scheduler and CPU estimates.
func runtimeMetrics() map[string]float64 {
	var samples []metrics.Sample
	for _, d := range metrics.All() {
		if d.Kind != metrics.KindFloat64Histogram {
			samples = append(samples, metrics.Sample{Name: d.Name})
		}
	}
	metrics.Read(samples)
	out := make(map[string]float64, len(samples))
	for _, s := range samples {
		switch s.Value.Kind() {
		case metrics.KindUint64:
			out[s.Name] = float64(s.Value.Uint64())
		case metrics.KindFloat64:
			out[s.Name] = s.Value.Float64()
		}
	}
	return out
}

// envNames lists the names of the process's environment variables. Their
// values stay out: the signing key, the admin password and the office
// secret can all arrive there.
func envNames() []string {
	out := []string{}
	for _, kv := range os.Environ() {
		if name, _, _ := strings.Cut(kv, "="); name != "" {
			out = append(out, name)
		}
	}
	slices.Sort(out)
	return out
}
