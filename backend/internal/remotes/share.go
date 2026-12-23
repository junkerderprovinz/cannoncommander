package remotes

import (
	"context"
	"io"
	"net/http"
	"net/url"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
)

// The rclone target of the share links goes through the methods below.
// They work from the root of a remote, not from the folder it mounts, so a
// remote mounted with a path shares into the same place as one without.

var errNoPublicLinks = v1.Coded(http.StatusBadRequest, "noPublicLinks", "this remote hands out no public links")

// fsOf returns rclone's name for the root of a remote in the table.
func (s *Service) fsOf(ctx context.Context, name string) (string, error) {
	if err := s.ready(ctx, readyWait); err != nil {
		return "", v1.Coded(http.StatusBadRequest, "unavailable", err.Error())
	}
	r, ok, err := s.db.get(ctx, name)
	switch {
	case err != nil:
		return "", err
	case !ok:
		return "", v1.Coded(http.StatusBadRequest, "noRemote", "there is no remote called "+name).With("name", name)
	}
	params, err := s.section(ctx, name)
	if err != nil {
		return "", err
	}
	// A link may hand out no file of this server, and an upload here would pass
	// every check of the file manager.
	if to, err := s.behind(ctx, r.Type, params, 0); err != nil || to != nil {
		return "", errNoPublicLinks
	}
	return name + ":", nil
}

// CheckPublicLinks fails for a remote whose backend makes no public links,
// such as SFTP or SMB.
func (s *Service) CheckPublicLinks(ctx context.Context, name string) error {
	fs, err := s.fsOf(ctx, name)
	if err != nil {
		return err
	}
	var info struct {
		Features map[string]bool `json:"Features"`
	}
	if err := s.rc.call(ctx, "operations/fsinfo", map[string]string{"fs": fs}, &info); err != nil {
		return err
	}
	if !info.Features["PublicLink"] {
		return errNoPublicLinks
	}
	return nil
}

type statItem struct {
	Item *struct {
		IsDir bool `json:"IsDir"`
	} `json:"item"`
}

func (s *Service) stat(ctx context.Context, name, p string) (statItem, error) {
	fs, err := s.fsOf(ctx, name)
	if err != nil {
		return statItem{}, err
	}
	var out statItem
	err = s.rc.call(ctx, "operations/stat", map[string]string{"fs": fs, "remote": p}, &out)
	return out, err
}

// Exists reports whether there is a file or folder at p on the remote.
func (s *Service) Exists(ctx context.Context, name, p string) (bool, error) {
	st, err := s.stat(ctx, name, p)
	return st.Item != nil, err
}

// Upload writes r as the file called file into the folder dir of the
// remote, which rclone makes when it is missing.
func (s *Service) Upload(ctx context.Context, name, dir, file string, r io.Reader) error {
	fs, err := s.fsOf(ctx, name)
	if err != nil {
		return err
	}
	return s.rc.upload(ctx, "operations/uploadfile", url.Values{"fs": {fs}, "remote": {dir}}, file, r)
}

// PublicLink makes a link to p that anybody can open.
func (s *Service) PublicLink(ctx context.Context, name, p string) (string, error) {
	fs, err := s.fsOf(ctx, name)
	if err != nil {
		return "", err
	}
	var out struct {
		URL string `json:"url"`
	}
	err = s.rc.call(ctx, "operations/publiclink", map[string]string{"fs": fs, "remote": p}, &out)
	return out.URL, err
}

// Remove deletes the file or the folder at p. What is gone already is no
// error.
func (s *Service) Remove(ctx context.Context, name, p string) error {
	st, err := s.stat(ctx, name, p)
	if err != nil || st.Item == nil {
		return err
	}
	method := "operations/deletefile"
	if st.Item.IsDir {
		method = "operations/purge"
	}
	return s.rc.call(ctx, method, map[string]string{"fs": name + ":", "remote": p}, nil)
}
