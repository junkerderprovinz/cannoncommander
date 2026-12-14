package targets

import (
	"context"
	"errors"
	"net/http"
	"time"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/castleparcel"
)

// castle is the Parcel of package castleparcel.
type castle struct {
	client *castleparcel.Client
}

func (c castle) Check(ctx context.Context) error {
	return castleProblem(c.client.Check(ctx))
}

func (c castle) Share(ctx context.Context, files []File, opt Options, progress func(done, total int64)) (string, error) {
	link, _, err := c.ShareManaged(ctx, files, opt, progress)
	return link, err
}

func (c castle) ShareManaged(ctx context.Context, files []File, opt Options, progress func(done, total int64)) (string, string, error) {
	out := make([]castleparcel.File, len(files))
	for i, f := range files {
		out[i] = castleparcel.File{Name: f.Name, Size: f.Size, Open: f.Open}
	}
	sh, err := c.client.Share(ctx, out, castleparcel.Options{Expiry: castleExpiry(opt.Expiry), DownloadLimit: opt.DownloadLimit, Password: opt.Password}, progress)
	return sh.Link, sh.Manage, castleProblem(err)
}

func (c castle) Delete(ctx context.Context, link, manage string) error {
	return castleProblem(c.client.Delete(ctx, link, manage))
}

var castleSteps = []struct {
	key string
	d   time.Duration
}{{"1h", time.Hour}, {"6h", 6 * time.Hour}, {"1d", 24 * time.Hour}, {"7d", 7 * 24 * time.Hour}, {"30d", 30 * 24 * time.Hour}}

// castleStepSeconds lists the steps for the caps, never last.
func castleStepSeconds() []int64 {
	out := make([]int64, 0, len(castleSteps)+1)
	for _, s := range castleSteps {
		out = append(out, int64(s.d/time.Second))
	}
	return append(out, 0)
}

// castleExpiry picks the shortest expiry CastleParcel knows that keeps the
// link at least as long as asked, and its longest one beyond that.
func castleExpiry(d time.Duration) string {
	if d <= 0 {
		return "never"
	}
	for _, s := range castleSteps {
		if d <= s.d {
			return s.key
		}
	}
	return castleSteps[len(castleSteps)-1].key
}

var castleCodes = []struct {
	err  error
	code *v1.Problem
}{
	{castleparcel.ErrUnreachable, ErrUnreachable},
	{castleparcel.ErrTokenRejected, ErrTokenRejected},
	{castleparcel.ErrTooLarge, v1.Coded(http.StatusBadRequest, "tooLarge", "the files are larger than the server takes")},
	{castleparcel.ErrStorageFull, v1.Coded(http.StatusBadRequest, "storageFull", "the server has no room left")},
	{castleparcel.ErrRateLimited, v1.Coded(http.StatusBadRequest, "rateLimited", "the server takes no more uploads for now, try again later")},
	{castleparcel.ErrExpiryTooLong, v1.Coded(http.StatusBadRequest, "expiryTooLong", "the server keeps links for a shorter time")},
}

// castleProblem gives the client's errors the codes the settings page and
// the job list explain.
func castleProblem(err error) error {
	if err == nil {
		return nil
	}
	for _, c := range castleCodes {
		if errors.Is(err, c.err) {
			return c.code.With("reason", err.Error())
		}
	}
	return err
}
