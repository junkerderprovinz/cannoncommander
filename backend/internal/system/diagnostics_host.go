package system

import (
	"errors"
	"net"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/adapters/fs/fileutils"
)

// diagMountWait bounds the free-space probe of one mount: a network share
// whose server is gone can hold statfs for minutes, and a stuck share is
// often why the report is being written.
const diagMountWait = 2 * time.Second

// diagMountCap bounds the mount list on a host that mounts a share per user.
const diagMountCap = 200

// pseudoFS are the filesystems that hold no files anyone browses.
var pseudoFS = []string{
	"autofs", "binfmt_misc", "bpf", "cgroup", "cgroup2", "configfs", "debugfs", "devpts",
	"devtmpfs", "fusectl", "hugetlbfs", "mqueue", "nsfs", "proc", "pstore", "securityfs",
	"sysfs", "tracefs",
}

type diagSystem struct {
	OS                string          `json:"os"`
	Arch              string          `json:"arch"`
	Distro            string          `json:"distro,omitempty"`
	Kernel            string          `json:"kernel,omitempty"`
	CPUModel          string          `json:"cpuModel,omitempty"`
	CPUs              int             `json:"cpus"`
	MemTotalBytes     int64           `json:"memTotalBytes,omitempty"`
	MemAvailableBytes int64           `json:"memAvailableBytes,omitempty"`
	SwapTotalBytes    int64           `json:"swapTotalBytes,omitempty"`
	SwapFreeBytes     int64           `json:"swapFreeBytes,omitempty"`
	HostCPUBusyNow    *float64        `json:"hostCpuBusyPercentNow,omitempty"`
	ContainerCPUNow   *float64        `json:"containerCpuPercentNow,omitempty"`
	Container         string          `json:"container"`
	Cgroup            diagCgroup      `json:"cgroup"`
	Interfaces        []diagInterface `json:"interfaces"`
	Mounts            []diagMount     `json:"mounts"`
}

// diagCgroup holds the container's limits as the kernel words them, "max"
// for none.
type diagCgroup struct {
	Version       int               `json:"version,omitempty"`
	CPULimit      float64           `json:"cpuLimit"`
	CPUMax        string            `json:"cpuMax,omitempty"`
	MemoryMax     string            `json:"memoryMax,omitempty"`
	MemoryHigh    string            `json:"memoryHigh,omitempty"`
	MemoryCurrent string            `json:"memoryCurrent,omitempty"`
	PidsMax       string            `json:"pidsMax,omitempty"`
	PidsCurrent   string            `json:"pidsCurrent,omitempty"`
	CPUStat       map[string]string `json:"cpuStat,omitempty"`
}

type diagInterface struct {
	Name      string   `json:"name"`
	Up        bool     `json:"up"`
	MTU       int      `json:"mtu"`
	Addresses []string `json:"addresses"`
}

type diagMount struct {
	Path       string `json:"path"`
	FSType     string `json:"fsType,omitempty"`
	TotalBytes uint64 `json:"totalBytes,omitempty"`
	FreeBytes  uint64 `json:"freeBytes,omitempty"`
	// Error says why the room is missing, such as a share that did not
	// answer in time.
	Error string `json:"error,omitempty"`
}

// systemDiagnostics is system.json. folders stand in for the mount table
// where the system has none to read.
func systemDiagnostics(cpu cpuReading, folders []string) diagSystem {
	out := diagSystem{
		OS:              runtime.GOOS,
		Arch:            runtime.GOARCH,
		Distro:          osRelease(),
		Kernel:          readTrimmed(filepath.Join(procDir, "sys", "kernel", "osrelease")),
		CPUs:            runtime.NumCPU(),
		HostCPUBusyNow:  cpu.HostBusyPercent,
		ContainerCPUNow: cpu.ContainerPercent,
		Container:       containerRuntime(),
		Cgroup:          cgroupDiagnostics(cpu.CPULimit),
		Interfaces:      interfaceDiagnostics(),
		Mounts:          mountDiagnostics(folders),
	}
	out.CPUModel, out.CPUs = cpuModel(out.CPUs)
	mem := meminfo()
	out.MemTotalBytes, out.MemAvailableBytes = mem["MemTotal"], mem["MemAvailable"]
	out.SwapTotalBytes, out.SwapFreeBytes = mem["SwapTotal"], mem["SwapFree"]
	return out
}

func readTrimmed(path string) string {
	b, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(b))
}

func fileExists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

// osRelease is the pretty name of the system the server runs on: the
// image's own inside a container.
func osRelease() string {
	for _, line := range strings.Split(readTrimmed("/etc/os-release"), "\n") {
		if v, ok := strings.CutPrefix(line, "PRETTY_NAME="); ok {
			return strings.Trim(v, `"`)
		}
	}
	return ""
}

// cpuModel names the processor and counts the CPUs /proc/cpuinfo lists,
// falling back to fallback where it lists none.
func cpuModel(fallback int) (string, int) {
	model, n := "", 0
	for _, line := range strings.Split(readTrimmed(filepath.Join(procDir, "cpuinfo")), "\n") {
		key, value, ok := strings.Cut(line, ":")
		if !ok {
			continue
		}
		switch strings.TrimSpace(key) {
		case "processor":
			n++
		case "model name", "Hardware", "Model":
			if model == "" {
				model = strings.TrimSpace(value)
			}
		}
	}
	if n == 0 {
		n = fallback
	}
	return model, n
}

// meminfo reads /proc/meminfo in bytes.
func meminfo() map[string]int64 {
	out := map[string]int64{}
	for _, line := range strings.Split(readTrimmed(filepath.Join(procDir, "meminfo")), "\n") {
		key, value, ok := strings.Cut(line, ":")
		f := strings.Fields(value)
		if !ok || len(f) == 0 {
			continue
		}
		if n, err := strconv.ParseInt(f[0], 10, 64); err == nil {
			out[key] = n << 10
		}
	}
	return out
}

// containerRuntime is docker, podman, kubernetes or lxc, or none outside a
// container.
func containerRuntime() string {
	switch {
	case fileExists("/.dockerenv"):
		return "docker"
	case fileExists("/run/.containerenv"):
		return "podman"
	case strings.Contains(readTrimmed(filepath.Join(procDir, "self", "cgroup")), "kubepods"):
		return "kubernetes"
	case strings.Contains(readTrimmed(filepath.Join(procDir, "1", "environ")), "container=lxc"):
		return "lxc"
	}
	return "none"
}

func cgroupDiagnostics(limit float64) diagCgroup {
	out := diagCgroup{CPULimit: limit}
	read := func(name string) string { return readTrimmed(filepath.Join(cgroupDir, name)) }
	if fileExists(filepath.Join(cgroupDir, "cgroup.controllers")) {
		out.Version = 2
		out.CPUMax, out.MemoryMax, out.MemoryHigh = read("cpu.max"), read("memory.max"), read("memory.high")
		out.MemoryCurrent, out.PidsMax, out.PidsCurrent = read("memory.current"), read("pids.max"), read("pids.current")
		if stat := read("cpu.stat"); stat != "" {
			out.CPUStat = map[string]string{}
			for _, line := range strings.Split(stat, "\n") {
				if k, v, ok := strings.Cut(line, " "); ok {
					out.CPUStat[k] = v
				}
			}
		}
		return out
	}
	if quota := read("cpu/cpu.cfs_quota_us"); quota != "" {
		out.Version = 1
		out.CPUMax = quota + " " + read("cpu/cpu.cfs_period_us")
		out.MemoryMax, out.MemoryCurrent = read("memory/memory.limit_in_bytes"), read("memory/memory.usage_in_bytes")
		out.PidsMax, out.PidsCurrent = read("pids/pids.max"), read("pids/pids.current")
	}
	return out
}

func interfaceDiagnostics() []diagInterface {
	out := []diagInterface{}
	list, err := net.Interfaces()
	if err != nil {
		return out
	}
	for _, ifi := range list {
		row := diagInterface{Name: ifi.Name, Up: ifi.Flags&net.FlagUp != 0, MTU: ifi.MTU, Addresses: []string{}}
		if addrs, err := ifi.Addrs(); err == nil {
			for _, a := range addrs {
				row.Addresses = append(row.Addresses, shownAddress(a.String()))
			}
		}
		out = append(out, row)
	}
	return out
}

// mountTable reads the mounts the server sees, path to filesystem type.
func mountTable() map[string]string {
	text := readTrimmed(filepath.Join(procDir, "self", "mounts"))
	if text == "" {
		return nil
	}
	out := map[string]string{}
	for _, line := range strings.Split(text, "\n") {
		f := strings.Fields(line)
		if len(f) < 3 {
			continue
		}
		// The kernel writes a space in a path as \040.
		out[strings.ReplaceAll(f[1], `\040`, " ")] = f[2]
	}
	return out
}

func mountDiagnostics(folders []string) []diagMount {
	out := []diagMount{}
	if table := mountTable(); table != nil {
		for path, fsType := range table {
			// Docker binds its own files below /etc, and /dev holds devices.
			if slices.Contains(pseudoFS, fsType) || strings.HasPrefix(path, "/etc/") || path == "/dev" || strings.HasPrefix(path, "/dev/") {
				continue
			}
			out = append(out, diagMount{Path: path, FSType: fsType})
		}
	} else {
		for _, f := range folders {
			out = append(out, diagMount{Path: f})
		}
	}
	slices.SortFunc(out, func(a, b diagMount) int { return strings.Compare(a.Path, b.Path) })
	out = out[:min(len(out), diagMountCap)]
	for i := range out {
		total, free, err := roomWithin(out[i].Path, diagMountWait)
		if err != nil {
			out[i].Error = scrub(err.Error())
			continue
		}
		out[i].TotalBytes, out[i].FreeBytes = total, free
	}
	return out
}

var errMountSilent = errors.New("the filesystem did not answer in time")

// roomWithin measures the filesystem at path, giving up after wait. A probe
// that is still stuck then is left behind.
func roomWithin(path string, wait time.Duration) (uint64, uint64, error) {
	type answer struct {
		total, free uint64
		err         error
	}
	done := make(chan answer, 1)
	go func() {
		total, err := fileutils.GetPartitionSize(path)
		if err != nil {
			done <- answer{err: err}
			return
		}
		free, err := fileutils.GetFreeSpace(path)
		done <- answer{total, free, err}
	}()
	select {
	case a := <-done:
		return a.total, a.free, a.err
	case <-time.After(wait):
		return 0, 0, errMountSilent
	}
}
