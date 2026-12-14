package shares

import (
	"context"
	"crypto/rand"
	"errors"
	"io"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/database/users"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/fsapi"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/jobs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/shares/targets"
)

// KindShareOut copies the files of a link to its target and asks the
// target for the link.
const KindShareOut = "shareOut"

func init() {
	jobs.RegisterKind(KindShareOut, jobs.Kind{Run: runShareOut, Heavy: true})
}

type shareOutParams struct {
	Share string `json:"share"`
	// Password is the key to the link's password among the secrets.
	Password string `json:"password,omitempty"`
}

// ShareOutResult is the result of a finished shareOut job: the id of the
// link and the address the target made for it.
type ShareOutResult struct {
	Share string `json:"share"`
	Link  string `json:"link"`
}

// secrets keeps the passwords of links on their way to a target out of the
// job table, the way archive passwords stay out of it. A job resumed after
// a restart has lost its password and fails.
var secrets sync.Map

func keepSecret(pw string) string {
	if pw == "" {
		return ""
	}
	key := rand.Text()
	secrets.Store(key, pw)
	return key
}

var errPasswordGone = v1.Coded(http.StatusConflict, "passwordGone", "the password was only kept until the server restarted, share the files again")

var errTargetCannot = v1.Coded(http.StatusBadRequest, "targetCannot", "the target cannot do this for a link")

// checkForTarget refuses what the target of a link cannot keep to.
func checkForTarget(t *Target, req createRequest) error {
	c := t.Caps
	switch {
	case req.Expires != nil && !c.Expiry:
		return errTargetCannot.With("option", "expiry")
	case req.Limit > 0 && !c.Limit:
		return errTargetCannot.With("option", "limit")
	case req.Password != "" && !c.Password:
		return errTargetCannot.With("option", "password")
	case req.Uploads:
		return errTargetCannot.With("option", "uploads")
	case req.Slug != "":
		return errTargetCannot.With("option", "slug")
	case req.Notify:
		return errTargetCannot.With("option", "notify")
	}
	return nil
}

// sendOut stores a link that goes out through t and starts the job that
// copies its files there. Until the job ends, the link has no address.
func (s *Service) sendOut(ctx context.Context, sh *Share, t *Target, password string) error {
	m := jobs.For(s.deps)
	if m == nil {
		return v1.Errorf(http.StatusServiceUnavailable, "the job queue is not running")
	}
	sh.Target = &TargetRef{ID: t.ID, Kind: t.Kind, Name: t.Name}
	// The slug of a link here is its id, which the pages for visitors do not
	// answer to.
	sh.Slug = sh.ID
	if err := s.insert(ctx, sh); err != nil {
		return err
	}
	plan := &jobs.Plan{Params: shareOutParams{Share: sh.ID, Password: keepSecret(password)}, Name: sh.Name, Dest: t.Name,
		Items: []jobs.Item{{Path: sh.Paths[0], Name: sh.Name}}}
	j, err := m.Submit(sh.Owner, KindShareOut, plan, 0, false)
	if err != nil {
		_ = s.remove(ctx, sh.ID)
		return err
	}
	_, err = s.db.ExecContext(ctx, `UPDATE share_links SET job_id = ? WHERE id = ?`, j.ID, sh.ID)
	return err
}

func runShareOut(ctx context.Context, run *jobs.Run) error {
	var p shareOutParams
	if err := run.Params(&p); err != nil {
		return err
	}
	it := run.Items()[0]
	if it.State == jobs.ItemDone {
		return nil
	}
	s := For(run.Deps())
	sh, err := s.one(ctx, `WHERE id = ?`, p.Share)
	var gone *v1.Problem
	if errors.As(err, &gone) && gone.Code == "noLink" {
		run.Finish(it.Seq, jobs.ItemSkipped, nil)
		return nil
	}
	if err != nil {
		return err
	}
	u, err := run.User()
	if err != nil {
		return err
	}
	if !mayShare(u) {
		return errMayNotShare
	}
	opt := targets.Options{DownloadLimit: sh.Limit}
	if p.Password != "" {
		pw, ok := secrets.Load(p.Password)
		if !ok {
			return errPasswordGone
		}
		opt.Password = pw.(string)
	}
	if sh.Expires != nil {
		if opt.Expiry = time.Until(*sh.Expires); opt.Expiry <= 0 {
			return v1.Coded(http.StatusBadRequest, "expiryPast", "the expiry date lies in the past")
		}
	}
	t, err := s.target(ctx, sh.Target.ID)
	if err != nil {
		return err
	}
	tg, err := s.reach(t)
	if err != nil {
		return err
	}
	files, err := s.filesOf(ctx, run, u, sh)
	if err != nil {
		return err
	}
	run.Begin(it.Seq)
	link, err := tg.Share(ctx, sh.Name, files, opt)
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if err != nil {
		err = targetProblem(err)
	}
	run.Finish(it.Seq, jobs.ItemDone, err)
	if err != nil {
		return err
	}
	res, err := s.db.ExecContext(ctx, `UPDATE share_links SET external_url = ?, external_ref = ?, updated_at = ? WHERE id = ?`,
		link.URL, link.Ref, time.Now().Unix(), sh.ID)
	if err != nil {
		return err
	}
	// The link was deleted while its files went out, so they go away again.
	if n, _ := res.RowsAffected(); n == 0 {
		return tg.Revoke(context.WithoutCancel(ctx), link)
	}
	secrets.Delete(p.Password)
	run.SetResult(ShareOutResult{Share: sh.ID, Link: link.URL})
	return nil
}

// filesOf lists what a visitor of the link would get in its zip, by the
// same rules, with reads that count as the job's progress.
func (s *Service) filesOf(ctx context.Context, run *jobs.Run, owner *users.User, sh *Share) ([]targets.File, error) {
	names := s.shownNames(sh.Paths)
	var entries []fsapi.ArchiveEntry
	for i, p := range sh.Paths {
		loc, err := s.fs.Entry(owner, p, ccfs.View|ccfs.Download)
		if err != nil {
			return nil, err
		}
		entries = append(entries, fsapi.ArchiveEntry{Name: names[i], Loc: loc, Bound: loc.Real})
	}
	visible := func(dir ccfs.Location, name string) bool {
		return !strings.HasPrefix(name, ".") && s.fs.Visible(owner, dir, name)
	}
	follows := func(loc ccfs.Location) bool { return s.fs.Follows(owner, loc, ccfs.View|ccfs.Download) == nil }
	found, err := fsapi.ArchiveFiles(ctx, s.fs, entries, fsapi.ArchiveOptions{Visible: visible, Follows: follows})
	if err != nil {
		return nil, err
	}
	var total int64
	files := make([]targets.File, len(found))
	for i, f := range found {
		name := f.Name
		// A folder's files go out as its content, the folder is the share.
		if sh.Kind == KindFolder {
			name = strings.TrimPrefix(name, names[0]+"/")
		}
		files[i] = targets.File{Name: name, Size: f.Size, Open: func() (io.ReadCloser, error) {
			r, err := os.Open(f.Real)
			if err != nil {
				return nil, err
			}
			return counted{r, ctx, run}, nil
		}}
		total += f.Size
	}
	run.Measure(0, total, int64(len(files)))
	return files, nil
}

// counted holds the reads of a file to the pauses and speed limits of the
// job and counts them as its progress.
type counted struct {
	io.ReadCloser
	ctx context.Context
	run *jobs.Run
}

func (c counted) Read(p []byte) (int, error) {
	n, err := c.ReadCloser.Read(p)
	if n > 0 {
		if werr := c.run.Transfer(c.ctx, n); werr != nil {
			return n, werr
		}
	}
	return n, err
}
