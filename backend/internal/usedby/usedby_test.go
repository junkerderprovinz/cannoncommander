package usedby

import (
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func TestAContainerShowsWhereItSeesTheFolder(t *testing.T) {
	b := newBox(t)
	b.engine.containers = []container{
		ctr("a1", "plex", "running", "/mnt/user/appdata/plex", "/config", "/mnt/user/media/filme", "/movies"),
		ctr("a2", "sonarr", "exited", "/mnt/cache/appdata/sonarr", "/config"),
		{ID: "a3", Names: []string{"/db"}, State: "running", Mounts: []mount{{Type: "volume", Source: "/mnt/user/appdata", Destination: "/data"}}},
	}
	got := b.users("/mnt/user/appdata", "/mnt/user/media/filme/Alien", "/mnt/user/isos")
	want := []User{
		{Kind: "container", Name: "plex", State: "running", At: "/config", Holds: true},
		{Kind: "container", Name: "sonarr", State: "exited", At: "/config", Holds: true},
	}
	if !slices.Equal(got["/mnt/user/appdata"], want) {
		t.Errorf("appdata: %+v", got["/mnt/user/appdata"])
	}
	if want := []User{{Kind: "container", Name: "plex", State: "running", At: "/movies/Alien"}}; !slices.Equal(got["/mnt/user/media/filme/Alien"], want) {
		t.Errorf("Alien: %+v", got["/mnt/user/media/filme/Alien"])
	}
	if _, ok := got["/mnt/user/isos"]; ok || len(got) != 2 {
		t.Errorf("unused paths answer: %+v", got)
	}
}

func TestAContainerThatMountsAWholeShareFlagsNothingInside(t *testing.T) {
	b := newBox(t)
	b.engine.containers = []container{ctr("a1", "krusader", "running", "/mnt/user", "/media", "/mnt/user/media", "/data")}
	if got := b.users("/mnt/user/media/filme"); len(got) != 0 {
		t.Errorf("got %+v", got)
	}
}

func TestTheAppsOwnContainerIsLeftOut(t *testing.T) {
	b := newBox(t)
	b.engine.containers = []container{
		ctr("0123456789abcdef", "CannonCommander", "running", "/mnt/user/appdata/cc", "/config"),
		ctr("fedcba9876543210", "plex", "running", "/mnt/user/appdata/plex", "/config"),
	}
	b.svc.self = []string{"0123456789ab"}
	got := b.users("/mnt/user/appdata")
	if want := []User{{Kind: "container", Name: "plex", State: "running", At: "/config", Holds: true}}; !slices.Equal(got["/mnt/user/appdata"], want) {
		t.Errorf("got %+v", got)
	}
}

func TestAVMShowsItsDisksIsosAndSharedFolders(t *testing.T) {
	b := newBox(t)
	b.vm("Windows 11", true, `    <disk type='file' device='disk'>
      <source file='/mnt/user/domains/Windows 11/vdisk1.img'/>
    </disk>
    <disk type='file' device='cdrom'>
      <source file='/mnt/user/isos/Win11.iso'/>
    </disk>
    <disk type='block' device='disk'>
      <source dev='/dev/disk/by-id/ata-SSD'/>
    </disk>
`)
	b.vm("Ubuntu", false, `    <filesystem type='mount' accessmode='passthrough'>
      <source dir='/mnt/user/projects/web'/>
      <target dir='projects'/>
    </filesystem>
`)
	got := b.users("/mnt/user/domains", "/mnt/cache/isos/Win11.iso", "/mnt/user/projects", "/mnt/user/projects/web/site")
	if want := []User{{Kind: "vm", Name: "Windows 11", State: "running", At: "/mnt/user/domains/Windows 11/vdisk1.img", Holds: true}}; !slices.Equal(got["/mnt/user/domains"], want) {
		t.Errorf("domains: %+v", got["/mnt/user/domains"])
	}
	if want := []User{{Kind: "vm", Name: "Windows 11", State: "running", At: "/mnt/user/isos/Win11.iso", Holds: true}}; !slices.Equal(got["/mnt/cache/isos/Win11.iso"], want) {
		t.Errorf("iso: %+v", got["/mnt/cache/isos/Win11.iso"])
	}
	whole := []User{{Kind: "vm", Name: "Ubuntu", State: "stopped", At: "/mnt/user/projects/web", Holds: true}}
	within := []User{{Kind: "vm", Name: "Ubuntu", State: "stopped", At: "/mnt/user/projects/web"}}
	if !slices.Equal(got["/mnt/user/projects"], whole) || !slices.Equal(got["/mnt/user/projects/web/site"], within) {
		t.Errorf("shared folder: %+v", got)
	}
}

func TestABrokenDomainFileIsSkipped(t *testing.T) {
	b := newBox(t)
	b.write(filepath.Join(b.svc.cfg.VMs, "kaputt.xml"), "<domain><name>")
	b.write(filepath.Join(b.svc.cfg.VMs, "notes.txt"), "<domain><name>x</name><devices><disk><source file='/mnt/user/isos/a.iso'/></disk></devices></domain>")
	b.vm("Home Assistant", false, "    <disk type='file' device='disk'><source file='/mnt/user/domains/ha/haos.qcow2'/></disk>\n")
	got := b.users("/mnt/user/domains", "/mnt/user/isos")
	if len(got) != 1 || len(got["/mnt/user/domains"]) != 1 {
		t.Errorf("got %+v", got)
	}
}

func TestWithoutDockerOrLibvirtNothingIsInUse(t *testing.T) {
	b := newBox(t)
	b.svc.docker = nil
	if err := os.RemoveAll(b.svc.cfg.VMs); err != nil {
		t.Fatal(err)
	}
	if got := b.users("/mnt/user/appdata"); len(got) != 0 {
		t.Errorf("got %+v", got)
	}
}

func TestAnEngineThatDoesNotAnswerLeavesTheVMs(t *testing.T) {
	b := newBox(t)
	b.svc.docker = New(Config{Docker: filepath.Join(t.TempDir(), "docker.sock")}).docker
	b.vm("Ubuntu", false, "    <disk type='file' device='disk'><source file='/mnt/user/domains/ubuntu/vdisk1.img'/></disk>\n")
	if got := b.users("/mnt/user/domains"); len(got["/mnt/user/domains"]) != 1 {
		t.Errorf("got %+v", got)
	}
}

func TestTheOwnContainerIsFoundInTheMountOfItsHostname(t *testing.T) {
	id := "4f2a6b0c1d3e5f7a9b8c7d6e5f4a3b2c1d0e9f8a7b6c5d4e3f2a1b0c9d8e7f6a"
	mountinfo := "620 610 0:44 / / rw,relatime master:1 - overlay overlay rw\n" +
		"640 620 0:31 /containers/" + id + "/hostname /etc/hostname rw,relatime - btrfs /dev/loop2 rw\n"
	if got := selfIDs(mountinfo, "unraid"); !slices.Equal(got, []string{id}) {
		t.Errorf("from mountinfo: %v", got)
	}
	if got := selfIDs("", "4f2a6b0c1d3e"); !slices.Equal(got, []string{"4f2a6b0c1d3e"}) {
		t.Errorf("from hostname: %v", got)
	}
	if got := selfIDs("", "tower"); len(got) != 0 {
		t.Errorf("a plain hostname: %v", got)
	}
}
