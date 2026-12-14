package targets

import (
	"context"
	"errors"
	"math"
	"net/http"
	"strconv"
)

// gokapi uploads to Gokapi with an API key, which needs the upload right
// and, to take links down, the delete right.
type gokapi struct {
	api
}

func (g *gokapi) Check(ctx context.Context) error {
	var out struct {
		MaxFilesize *int64 `json:"MaxFilesize"`
	}
	status, err := g.call(ctx, http.MethodGet, "/api/info/config", nil, nil, &out)
	if err != nil {
		return err
	}
	if status != http.StatusOK || out.MaxFilesize == nil {
		return unexpected(status)
	}
	return nil
}

// Share sends the file in one request, since the chunked upload wants the
// size of the whole file up front, which a zip made on the way has not.
func (g *gokapi) Share(ctx context.Context, name string, files []File, opt Options) (Link, error) {
	// Gokapi keeps a file 14 days and lets it go once without these, and 0
	// lifts both limits.
	days := 0
	if opt.Expiry > 0 {
		days = int(math.Ceil(opt.Expiry.Hours() / 24))
	}
	fields := [][2]string{{"allowedDownloads", strconv.Itoa(opt.DownloadLimit)}, {"expiryDays", strconv.Itoa(days)}}
	if opt.Password != "" {
		fields = append(fields, [2]string{"password", opt.Password})
	}
	filename, write := payload(name, files)
	body, contentType := form(fields, filename, write)
	var out struct {
		FileInfo struct {
			ID          string `json:"Id"`
			URLDownload string `json:"UrlDownload"`
		} `json:"FileInfo"`
	}
	status, err := g.call(ctx, http.MethodPost, "/api/files/add", body, func(r *http.Request) { r.Header.Set("Content-Type", contentType) }, &out)
	if err != nil {
		return Link{}, err
	}
	if status != http.StatusOK || out.FileInfo.URLDownload == "" {
		return Link{}, unexpected(status)
	}
	return Link{URL: out.FileInfo.URLDownload, Ref: out.FileInfo.ID}, nil
}

func (g *gokapi) Revoke(ctx context.Context, link Link) error {
	status, err := g.call(ctx, http.MethodDelete, "/api/files/delete", nil, func(r *http.Request) { r.Header.Set("id", link.Ref) }, nil)
	// Gokapi answers 401 also to a key that works but lacks the right.
	if errors.Is(err, ErrTokenRejected) {
		return ErrNotAllowed
	}
	if err != nil {
		return err
	}
	if status != http.StatusOK && status != http.StatusNotFound {
		return unexpected(status)
	}
	return nil
}
