package targets

import (
	"context"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

// zipline uploads to Zipline v4 with an API token, which it takes as it is
// in the Authorization header.
type zipline struct {
	api
}

func (z *zipline) Check(ctx context.Context) error {
	var out struct {
		User *struct{} `json:"user"`
	}
	status, err := z.call(ctx, http.MethodGet, "/api/user", nil, nil, &out)
	if err != nil {
		return err
	}
	if status != http.StatusOK || out.User == nil {
		return unexpected(status)
	}
	return nil
}

func (z *zipline) Share(ctx context.Context, name string, files []File, opt Options) (Link, error) {
	filename, write := payload(name, files)
	body, contentType := form(nil, filename, write)
	var out struct {
		Files []struct {
			ID  string `json:"id"`
			URL string `json:"url"`
		} `json:"files"`
	}
	status, err := z.call(ctx, http.MethodPost, "/api/upload", body, func(r *http.Request) {
		r.Header.Set("Content-Type", contentType)
		if opt.Expiry > 0 {
			r.Header.Set("X-Zipline-Deletes-At", "date="+time.Now().Add(opt.Expiry).UTC().Format(time.RFC3339))
		}
		if opt.DownloadLimit > 0 {
			r.Header.Set("X-Zipline-Max-Views", strconv.Itoa(opt.DownloadLimit))
		}
		if opt.Password != "" {
			r.Header.Set("X-Zipline-Password", opt.Password)
		}
	}, &out)
	if err != nil {
		return Link{}, err
	}
	if status != http.StatusOK || len(out.Files) == 0 {
		return Link{}, unexpected(status)
	}
	return Link{URL: out.Files[0].URL, Ref: out.Files[0].ID}, nil
}

func (z *zipline) Revoke(ctx context.Context, link Link) error {
	status, err := z.call(ctx, http.MethodDelete, "/api/user/files/"+url.PathEscape(link.Ref), nil, nil, nil)
	if err != nil {
		return err
	}
	if status != http.StatusOK && status != http.StatusNotFound {
		return unexpected(status)
	}
	return nil
}
