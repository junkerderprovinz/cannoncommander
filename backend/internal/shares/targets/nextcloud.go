package targets

import (
	"context"
	"encoding/json"
	"net/http"
	"net/url"
	"path"
	"strings"
	"time"
)

// nextcloud uploads through WebDAV and links through the OCS share API,
// both with the login name and an app password.
type nextcloud struct {
	api
}

// ocs is the envelope of every OCS answer.
type ocs[T any] struct {
	OCS struct {
		Meta struct {
			Message string `json:"message"`
		} `json:"meta"`
		Data T `json:"data"`
	} `json:"ocs"`
}

func ocsHeaders(r *http.Request) {
	r.Header.Set("OCS-APIRequest", "true")
	r.Header.Set("Accept", "application/json")
}

// user returns the account's id, which the WebDAV paths use and which can
// differ from the login name.
func (n *nextcloud) user(ctx context.Context) (string, error) {
	var out ocs[struct {
		ID string `json:"id"`
	}]
	status, err := n.call(ctx, http.MethodGet, "/ocs/v2.php/cloud/user", nil, ocsHeaders, &out)
	if err != nil {
		return "", err
	}
	if status != http.StatusOK || out.OCS.Data.ID == "" {
		return "", ErrNotTheServer
	}
	return out.OCS.Data.ID, nil
}

func (n *nextcloud) Check(ctx context.Context) error {
	if _, err := n.user(ctx); err != nil {
		return err
	}
	var out ocs[struct {
		Capabilities struct {
			Sharing struct {
				Public struct {
					Enabled bool `json:"enabled"`
				} `json:"public"`
			} `json:"files_sharing"`
		} `json:"capabilities"`
	}]
	status, err := n.call(ctx, http.MethodGet, "/ocs/v2.php/cloud/capabilities", nil, ocsHeaders, &out)
	if err != nil {
		return err
	}
	if status != http.StatusOK {
		return unexpected(status)
	}
	if !out.OCS.Data.Capabilities.Sharing.Public.Enabled {
		return ErrNoPublicLinks
	}
	return nil
}

func (n *nextcloud) Share(ctx context.Context, name string, files []File, opt Options) (Link, error) {
	user, err := n.user(ctx)
	if err != nil {
		return Link{}, err
	}
	dav := davRoot(user)
	made := map[string]bool{}
	if err := n.mkdirs(ctx, dav, folder, made); err != nil {
		return Link{}, err
	}
	free, err := freeName(name, func(c string) (bool, error) { return n.exists(ctx, dav+davPath(folder+"/"+c)) })
	if err != nil {
		return Link{}, err
	}
	target := folder + "/" + free
	if single(name, files) {
		err = n.put(ctx, dav+davPath(target), files[0])
	} else {
		err = n.putAll(ctx, dav, target, files, made)
	}
	if err != nil {
		return Link{}, err
	}
	params := url.Values{"path": {"/" + target}, "shareType": {"3"}, "permissions": {"1"}}
	if opt.Password != "" {
		params.Set("password", opt.Password)
	}
	if opt.Expiry > 0 {
		params.Set("expireDate", time.Now().Add(opt.Expiry).UTC().Format(time.DateOnly))
	}
	var out ocs[json.RawMessage]
	status, err := n.call(ctx, http.MethodPost, "/ocs/v2.php/apps/files_sharing/api/v1/shares", strings.NewReader(params.Encode()), func(r *http.Request) {
		ocsHeaders(r)
		r.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}, &out)
	if (status == http.StatusForbidden || status == http.StatusBadRequest) && out.OCS.Meta.Message != "" {
		return Link{}, refused(out.OCS.Meta.Message)
	}
	if err != nil {
		return Link{}, err
	}
	var share struct {
		ID  flexID `json:"id"`
		URL string `json:"url"`
	}
	if status != http.StatusOK || json.Unmarshal(out.OCS.Data, &share) != nil || share.URL == "" {
		return Link{}, unexpected(status)
	}
	ref, _ := json.Marshal(nextcloudRef{Share: string(share.ID), Path: target})
	return Link{URL: share.URL, Ref: string(ref)}, nil
}

// nextcloudRef is what taking a share down needs: the share and the copy.
type nextcloudRef struct {
	Share string `json:"share"`
	Path  string `json:"path"`
}

func (n *nextcloud) Revoke(ctx context.Context, link Link) error {
	var ref nextcloudRef
	if err := json.Unmarshal([]byte(link.Ref), &ref); err != nil {
		return err
	}
	status, err := n.call(ctx, http.MethodDelete, "/ocs/v2.php/apps/files_sharing/api/v1/shares/"+url.PathEscape(ref.Share), nil, ocsHeaders, nil)
	if err != nil {
		return err
	}
	if status != http.StatusOK && status != http.StatusNotFound {
		return unexpected(status)
	}
	user, err := n.user(ctx)
	if err != nil {
		return err
	}
	status, err = n.call(ctx, http.MethodDelete, davRoot(user)+davPath(ref.Path), nil, nil, nil)
	if err != nil {
		return err
	}
	if status >= 300 && status != http.StatusNotFound {
		return unexpected(status)
	}
	return nil
}

func (n *nextcloud) exists(ctx context.Context, p string) (bool, error) {
	status, err := n.call(ctx, "PROPFIND", p, nil, func(r *http.Request) { r.Header.Set("Depth", "0") }, nil)
	switch {
	case err != nil:
		return false, err
	case status == http.StatusNotFound:
		return false, nil
	case status == http.StatusMultiStatus:
		return true, nil
	}
	return false, unexpected(status)
}

// mkdirs makes dir and the folders above it below the WebDAV root dav.
// made remembers what exists already, to spare a request per file.
func (n *nextcloud) mkdirs(ctx context.Context, dav, dir string, made map[string]bool) error {
	if dir == "." || dir == "" || made[dir] {
		return nil
	}
	if err := n.mkdirs(ctx, dav, path.Dir(dir), made); err != nil {
		return err
	}
	status, err := n.call(ctx, "MKCOL", dav+davPath(dir), nil, nil, nil)
	if err != nil {
		return err
	}
	if status != http.StatusCreated && status != http.StatusMethodNotAllowed {
		return unexpected(status)
	}
	made[dir] = true
	return nil
}

func (n *nextcloud) putAll(ctx context.Context, dav, target string, files []File, made map[string]bool) error {
	if err := n.mkdirs(ctx, dav, target, made); err != nil {
		return err
	}
	for _, f := range files {
		p := path.Join(target, f.Name)
		if err := n.mkdirs(ctx, dav, path.Dir(p), made); err != nil {
			return err
		}
		if err := n.put(ctx, dav+davPath(p), f); err != nil {
			return err
		}
	}
	return nil
}

func (n *nextcloud) put(ctx context.Context, p string, f File) error {
	r, err := f.Open()
	if err != nil {
		return err
	}
	defer r.Close()
	// A known length spares the server a chunked body, which some setups
	// in front of Nextcloud refuse.
	status, err := n.call(ctx, http.MethodPut, p, bodyReader{r}, func(req *http.Request) {
		req.ContentLength = f.Size
		if f.Size == 0 {
			req.Body = http.NoBody
		}
	}, nil)
	if err != nil {
		return err
	}
	if status != http.StatusCreated && status != http.StatusNoContent && status != http.StatusOK {
		return unexpected(status)
	}
	return nil
}

func davRoot(user string) string { return "/remote.php/dav/files/" + url.PathEscape(user) }

// davPath escapes each part of p for a WebDAV address.
func davPath(p string) string {
	parts := strings.Split(p, "/")
	for i, s := range parts {
		parts[i] = url.PathEscape(s)
	}
	return "/" + strings.Join(parts, "/")
}

// flexID reads a share id whether a server sends it as a number or a string.
type flexID string

func (f *flexID) UnmarshalJSON(b []byte) error {
	*f = flexID(strings.Trim(string(b), `"`))
	return nil
}
