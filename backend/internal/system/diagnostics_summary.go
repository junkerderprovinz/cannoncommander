package system

import (
	"context"
	"fmt"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/jobs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/version"
)

// Above these an idle server is not idle any more.
const (
	idleCPUPercent = 50
	manyGoroutines = 2000
	manyOpenFiles  = 1000
)

// summaryTopCount is how many of the busiest functions the summary lists.
const summaryTopCount = 10

// diagFacts is what the summary is written from, gathered once for the
// report and its members alike.
type diagFacts struct {
	cpu     cpuReading
	system  diagSystem
	process diagProcess
	tools   diagTools
	state   diagState
	jobs    []diagJob
}

// gatherFacts profiles the server first, so the profile watches it at rest
// rather than the reads that follow.
func (s *service) gatherFacts(ctx context.Context, window time.Duration) diagFacts {
	f := diagFacts{cpu: measureCPU(window)}
	f.system = systemDiagnostics(f.cpu, s.sourceFolders())
	f.process = processDiagnostics(f.cpu)
	f.tools = s.toolsDiagnostics(ctx)
	f.state = s.stateDiagnostics(ctx)
	f.jobs = s.jobsDiagnostics()
	return f
}

// summaryText is summary.md: what a person pastes into the issue, short
// enough to read there and plain enough to need no file.
func (f diagFacts) summaryText() string {
	var b strings.Builder
	line := func(format string, a ...any) { fmt.Fprintf(&b, "- "+format+"\n", a...) }
	sys, proc := f.system, f.process

	b.WriteString("## CannonCommander diagnostics\n\n")
	line("Version: %s (%s, %s/%s)", version.Version, proc.GoVersion, runtime.GOOS, runtime.GOARCH)
	line("Runs as: %s", joinSet(f.state.Deployment, either(f.state.Unraid.Available, "Unraid", ""), either(f.state.Flatpak, "Flatpak", "")))
	line("Platform: %s", joinSet(sys.Distro, prefixed("kernel ", sys.Kernel)))
	line("Hardware: %d CPUs%s, %s memory, %s available", sys.CPUs, prefixed(", ", sys.CPUModel), bytesText(sys.MemTotalBytes), bytesText(sys.MemAvailableBytes))
	line("Container: %s", f.containerText())
	line("Uptime: %s", time.Duration(proc.UptimeSeconds*int64(time.Second)))
	line("CPU now, over %s: CannonCommander %s, its container %s, the whole host %s", f.cpu.Window, percentText(f.cpu.ProcessPercent), percentText(f.cpu.ContainerPercent), percentText(f.cpu.HostBusyPercent))
	line("Memory now: %s resident, Go heap %s, %s GC cycles", bytesText(proc.RSSBytes), bytesText(int64(proc.Runtime["/memory/classes/heap/objects:bytes"])), strconv.FormatFloat(proc.Runtime["/gc/cycles/total:gc-cycles"], 'f', 0, 64))
	line("Goroutines: %d, threads %d, open files %d, GOMAXPROCS %d", proc.Goroutines, proc.Threads, proc.OpenFiles, proc.GOMAXPROCS)
	line("Jobs: %s", f.jobsText())
	line("Sources: %s", f.sourcesText())
	line("Index: %s", f.indexText())
	line("Programs missing: %s", f.missingText())
	line("Docker: %s", f.dockerText())

	b.WriteString("\n### Where the CPU time goes\n\n")
	if len(f.cpu.Top) == 0 {
		b.WriteString(strings.SplitN(cpuTopText(f.cpu), "\n", 2)[1])
	} else {
		top := f.cpu
		top.Top = top.Top[:min(summaryTopCount, len(top.Top))]
		b.WriteString("```\n" + cpuTopText(top) + "```\n")
	}

	b.WriteString("\n### What looks wrong\n\n")
	wrong := f.wrongs()
	if len(wrong) == 0 {
		b.WriteString("Nothing stands out.\n")
	}
	for _, w := range wrong {
		b.WriteString("- " + w + "\n")
	}
	return b.String()
}

func (f diagFacts) containerText() string {
	cg := f.system.Cgroup
	if f.system.Container == "" || f.system.Container == "none" {
		return "none"
	}
	cpu := "no CPU limit"
	if cg.CPULimit > 0 {
		cpu = "CPU limit " + strconv.FormatFloat(cg.CPULimit, 'f', -1, 64)
	}
	mem := "no memory limit"
	if n, err := strconv.ParseInt(cg.MemoryMax, 10, 64); err == nil {
		mem = "memory limit " + bytesText(n)
	}
	return joinSet(f.system.Container, cpu, mem)
}

func (f diagFacts) running() int {
	n := 0
	for _, j := range f.jobs {
		if j.State == string(jobs.Running) {
			n++
		}
	}
	return n
}

func (f diagFacts) jobsText() string {
	failed, newest := 0, ""
	for _, j := range f.jobs {
		if j.State != string(jobs.Failed) {
			continue
		}
		failed++
		if newest == "" {
			newest = fmt.Sprintf(", the newest on %s: %s %s: %s", j.CreatedAt.Format("2006-01-02 15:04"), j.Kind, j.Name, firstLine(j.Error))
		}
	}
	return fmt.Sprintf("%d running, %d failed of %d kept%s", f.running(), failed, len(f.jobs), newest)
}

func (f diagFacts) sourcesText() string {
	bad := 0
	for _, src := range f.state.Sources {
		if src.Problem != "" {
			bad++
		}
	}
	return fmt.Sprintf("%d, %d of them unreadable", len(f.state.Sources), bad)
}

func (f diagFacts) indexText() string {
	if len(f.state.Index) == 0 {
		return "none"
	}
	parts := make([]string, 0, len(f.state.Index))
	for _, ix := range f.state.Index {
		parts = append(parts, fmt.Sprintf("%s %s (%d files)", ix.Source, ix.Status, ix.Files))
	}
	return strings.Join(parts, ", ")
}

func (f diagFacts) missingText() string {
	var names []string
	for name, t := range f.tools.Programs {
		if !t.Available && !t.Checking {
			names = append(names, name)
		}
	}
	if len(names) == 0 {
		return "none"
	}
	slices.Sort(names)
	return strings.Join(names, ", ")
}

func (f diagFacts) dockerText() string {
	d := f.tools.Docker
	switch {
	case !d.Socket:
		return "no socket"
	case !d.Reachable:
		return "not reachable, " + d.Error
	}
	return "reachable, version " + d.Version
}

// wrongs are the readings that stand out, each as a sentence.
func (f diagFacts) wrongs() []string {
	var out []string
	if p := f.cpu.ProcessPercent; p != nil && *p >= idleCPUPercent && f.running() == 0 {
		out = append(out, fmt.Sprintf("CannonCommander used %s CPU while no job ran.", percentText(p)))
	}
	if p := f.cpu.HostBusyPercent; p != nil && *p >= 90 {
		out = append(out, fmt.Sprintf("The host's CPUs were %s busy.", percentText(p)))
	}
	if n := f.process.Goroutines; n >= manyGoroutines {
		out = append(out, fmt.Sprintf("%d goroutines run, far more than an idle server needs.", n))
	}
	if n := f.process.OpenFiles; n >= manyOpenFiles {
		out = append(out, fmt.Sprintf("%d files are open.", n))
	}
	if limit, err := strconv.ParseInt(f.system.Cgroup.MemoryMax, 10, 64); err == nil && limit > 0 {
		if used, err := strconv.ParseInt(f.system.Cgroup.MemoryCurrent, 10, 64); err == nil && used*10 >= limit*9 {
			out = append(out, fmt.Sprintf("The container uses %s of its %s memory limit.", bytesText(used), bytesText(limit)))
		}
	}
	if n, _ := strconv.ParseInt(f.system.Cgroup.CPUStat["nr_throttled"], 10, 64); n > 0 {
		out = append(out, fmt.Sprintf("The CPU limit held the container back %d times.", n))
	}
	for _, src := range f.state.Sources {
		if src.Problem != "" {
			out = append(out, fmt.Sprintf("The source %s cannot be read: %s", src.Name, src.Problem))
		}
	}
	for _, m := range f.system.Mounts {
		if m.Error != "" {
			out = append(out, fmt.Sprintf("The mount %s did not answer: %s", m.Path, m.Error))
		}
	}
	if f.tools.Docker.Socket && !f.tools.Docker.Reachable {
		out = append(out, "The Docker socket is mounted, but Docker does not answer.")
	}
	if f.state.RestartNeeded {
		out = append(out, "The sources changed and wait for a restart.")
	}
	if f.state.Error != "" {
		out = append(out, "The server state could not be read: "+f.state.Error)
	}
	if f.cpu.ProfileErr != "" {
		out = append(out, "No CPU profile: "+f.cpu.ProfileErr)
	}
	return out
}

func percentText(p *float64) string {
	if p == nil {
		return "unknown"
	}
	return strconv.FormatFloat(*p, 'f', 1, 64) + " %"
}

func bytesText(n int64) string {
	if n <= 0 {
		return "unknown"
	}
	const unit = 1024
	if n < unit {
		return strconv.FormatInt(n, 10) + " B"
	}
	div, exp := int64(unit), 0
	for m := n / unit; m >= unit; m /= unit {
		div *= unit
		exp++
	}
	return strconv.FormatFloat(float64(n)/float64(div), 'f', 1, 64) + " " + "KMGTPE"[exp:exp+1] + "iB"
}

func either(on bool, yes, no string) string {
	if on {
		return yes
	}
	return no
}

func prefixed(prefix, s string) string {
	if s == "" {
		return ""
	}
	return prefix + s
}

// joinSet joins the parts that are not empty with commas.
func joinSet(parts ...string) string {
	var out []string
	for _, p := range parts {
		if p != "" {
			out = append(out, p)
		}
	}
	return strings.Join(out, ", ")
}

func firstLine(s string) string {
	line, _, _ := strings.Cut(strings.TrimSpace(s), "\n")
	return line
}
