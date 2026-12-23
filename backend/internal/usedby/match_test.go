package usedby

import "testing"

func TestAPathIsInTheWayOfWhatUsesItOrAnythingInsideIt(t *testing.T) {
	cases := []struct {
		p, src string
		rel    string
		ok     bool
	}{
		{"/mnt/user/appdata/plex", "/mnt/user/appdata/plex", "", true},
		{"/mnt/user/appdata/plex", "/mnt/user/appdata/plex/", "", true},
		{"/mnt/user/appdata", "/mnt/user/appdata/plex", "", true},
		{"/mnt/user/appdata/plex", "/mnt/user/appdata/plexx", "", false},
		{"/mnt/user/appdata/plex", "/mnt/user/appdata/sonarr", "", false},
		{"/mnt/user/domains/win", "/mnt/user/domains/win/vdisk1.img", "", true},
		{"/mnt/user/domains/win/vdisk1.img", "/mnt/user/domains/win/vdisk1.img", "", true},
		{"/srv/data", "/srv/data/app", "", true},
		{"/srv/data/app", "/srv/database", "", false},
	}
	for _, c := range cases {
		rel, ok := hit(c.p, c.src)
		if ok != c.ok || rel != c.rel {
			t.Errorf("hit(%q, %q) = %q, %v, want %q, %v", c.p, c.src, rel, ok, c.rel, c.ok)
		}
	}
}

func TestEveryUnraidViewOfAShareMeansTheSameFolder(t *testing.T) {
	for _, src := range []string{
		"/mnt/user/appdata/plex",
		"/mnt/user0/appdata/plex",
		"/mnt/cache/appdata/plex",
		"/mnt/disk3/appdata/plex",
	} {
		for _, p := range []string{"/mnt/user/appdata/plex", "/mnt/cache/appdata", "/mnt/disk1/appdata/plex"} {
			if _, ok := hit(p, src); !ok {
				t.Errorf("%s does not see %s", p, src)
			}
		}
	}
}

func TestUnassignedRemoteAndAddonMountsAreNoViewOfAShare(t *testing.T) {
	for _, src := range []string{
		"/mnt/disks/usb/appdata/plex",
		"/mnt/remotes/nas_media/appdata/plex",
		"/mnt/addons/x/appdata/plex",
		"/mnt/rootshare/appdata/plex",
	} {
		if _, ok := hit("/mnt/user/appdata/plex", src); ok {
			t.Errorf("/mnt/user/appdata/plex counts %s", src)
		}
		if _, ok := hit(src, src); !ok {
			t.Errorf("%s does not count itself", src)
		}
	}
}

func TestAMountAboveThePathCountsOnlyBelowShareLevel(t *testing.T) {
	cases := []struct {
		p, src string
		rel    string
		ok     bool
	}{
		{"/mnt/user/appdata/plex/Library", "/mnt/user/appdata/plex", "Library", true},
		{"/mnt/user/appdata/plex/Library/db", "/mnt/cache/appdata/plex", "Library/db", true},
		{"/mnt/user/appdata/plex", "/mnt/user/appdata", "", false},
		{"/mnt/user/appdata/plex", "/mnt/user", "", false},
		{"/mnt/user/appdata/plex", "/mnt", "", false},
		{"/mnt/user/appdata/plex", "/mnt/cache", "", false},
		{"/mnt/disks/usb/backup/2026", "/mnt/disks/usb/backup", "2026", true},
		{"/mnt/disks/usb/backup", "/mnt/disks/usb", "", false},
	}
	for _, c := range cases {
		rel, ok := hit(c.p, c.src)
		if ok != c.ok || rel != c.rel {
			t.Errorf("hit(%q, %q) = %q, %v, want %q, %v", c.p, c.src, rel, ok, c.rel, c.ok)
		}
	}
}
