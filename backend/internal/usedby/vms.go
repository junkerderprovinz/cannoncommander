package usedby

import (
	"encoding/xml"
	"os"
	"path/filepath"
)

// domain is the part of a libvirt domain XML that names files on the
// server: disk images, ISOs and folders shared with the guest.
type domain struct {
	Name  string `xml:"name"`
	Disks []struct {
		Source struct {
			File string `xml:"file,attr"`
		} `xml:"source"`
	} `xml:"devices>disk"`
	Shares []struct {
		Source struct {
			Dir string `xml:"dir,attr"`
		} `xml:"source"`
	} `xml:"devices>filesystem"`
}

func (s *Service) vmUses() []use {
	if s.cfg.VMs == "" {
		return nil
	}
	files, _ := filepath.Glob(filepath.Join(s.cfg.VMs, "*.xml"))
	var out []use
	for _, f := range files {
		raw, err := os.ReadFile(f)
		if err != nil {
			continue
		}
		var d domain
		if err := xml.Unmarshal(raw, &d); err != nil || d.Name == "" {
			continue
		}
		vm := User{Kind: "vm", Name: d.Name}
		if s.cfg.Running != "" {
			vm.State = "stopped"
			if _, err := os.Stat(filepath.Join(s.cfg.Running, d.Name+".xml")); err == nil {
				vm.State = "running"
			}
		}
		var srcs []string
		for _, disk := range d.Disks {
			srcs = append(srcs, disk.Source.File)
		}
		for _, share := range d.Shares {
			srcs = append(srcs, share.Source.Dir)
		}
		for _, src := range srcs {
			if src != "" {
				u := vm
				u.At = src
				out = append(out, use{user: u, src: src})
			}
		}
	}
	return out
}
