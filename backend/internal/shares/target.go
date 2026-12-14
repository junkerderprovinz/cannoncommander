package shares

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/jobs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/remotes"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/shares/targets"
)

// ownID names CannonCommander's own server among the targets.
const ownID = targets.Own

// Target is a place share links can go through, as the settings list it.
type Target struct {
	ID   string `json:"id"`
	Kind string `json:"kind"`
	// Name is what the target is called in a list: the host of its address
	// or the name of the remote.
	Name    string       `json:"name"`
	Address string       `json:"address"`
	Account string       `json:"account"`
	Default bool         `json:"default"`
	Caps    targets.Caps `json:"caps"`

	token string
}

// TargetRef says where a link went, on the link itself.
type TargetRef struct {
	ID   string `json:"id"`
	Kind string `json:"kind"`
	Name string `json:"name"`
}

func (t *Target) account() targets.Account {
	a := targets.Account{Kind: t.Kind, Address: t.Address, User: t.Account, Token: t.token}
	if t.Kind == targets.Rclone {
		a.User, a.Remote = "", t.Account
	}
	return a
}

// Connect opens the target an account names. The server reaches out with
// the clients of package targets, tests set their own.
var Connect = func(d v1.Deps, a targets.Account) (targets.Target, error) {
	dial := targets.Dialer{Client: targetClient}
	if a.Kind == targets.Rclone {
		dial.Remotes = remotes.For(d)
	}
	return dial.Open(a)
}

// targetClient gives up on a server that does not answer, but never on an
// upload that takes long.
var targetClient = &http.Client{Transport: &http.Transport{
	Proxy:               http.ProxyFromEnvironment,
	DialContext:         (&net.Dialer{Timeout: 15 * time.Second}).DialContext,
	TLSHandshakeTimeout: 15 * time.Second,
	ForceAttemptHTTP2:   true,
}}

// checkWait bounds the connection test, which the settings page waits for.
const checkWait = 30 * time.Second

var (
	errNoTarget     = v1.Coded(http.StatusNotFound, "noTarget", "there is no such share target")
	errTargetTaken  = v1.Coded(http.StatusConflict, "targetTaken", "this account is connected already")
	errRevokeFailed = v1.Coded(http.StatusBadGateway, "revokeFailed", "the target did not take the link down")
)

// targetName is the host of the address, or the remote for rclone.
func targetName(kind, address, account string) string {
	switch kind {
	case targets.Own:
		return "CannonCommander"
	case targets.Rclone:
		return account
	}
	if u, err := url.Parse(address); err == nil && u.Host != "" {
		return u.Host
	}
	return address
}

// allTargets lists the targets as they were connected, own first while it
// is there. Without a chosen default the first one is.
func (s *Service) allTargets(ctx context.Context) ([]Target, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, kind, address, account, token, is_default FROM share_targets ORDER BY created_at, id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Target
	chosen := false
	for rows.Next() {
		var t Target
		if err := rows.Scan(&t.ID, &t.Kind, &t.Address, &t.Account, &t.token, &t.Default); err != nil {
			return nil, err
		}
		t.Name = targetName(t.Kind, t.Address, t.Account)
		t.Caps, _ = targets.CapsOf(t.Kind)
		chosen = chosen || t.Default
		out = append(out, t)
	}
	if len(out) > 0 && !chosen {
		out[0].Default = true
	}
	return out, rows.Err()
}

func (s *Service) target(ctx context.Context, id string) (*Target, error) {
	list, err := s.allTargets(ctx)
	if err != nil {
		return nil, err
	}
	for _, t := range list {
		if t.ID == id {
			return &t, nil
		}
	}
	return nil, errNoTarget
}

func (s *Service) reach(t *Target) (targets.Target, error) {
	return Connect(s.deps, t.account())
}

type targetList struct {
	Targets []Target `json:"targets"`
}

func (s *Service) listTargets(w http.ResponseWriter, r *http.Request) error {
	if !mayShare(v1.UserFrom(r)) {
		return errMayNotShare
	}
	list, err := s.allTargets(r.Context())
	if err != nil {
		return err
	}
	return v1.WriteJSON(w, r, http.StatusOK, targetList{list})
}

type targetRequest struct {
	Kind    string `json:"kind"`
	Address string `json:"address"`
	User    string `json:"user"`
	Token   string `json:"token"`
	Remote  string `json:"remote"`
}

// addTarget stores a target once a test went through it the way a share
// would.
func (s *Service) addTarget(w http.ResponseWriter, r *http.Request) error {
	var req targetRequest
	if err := v1.DecodeJSON(r, &req); err != nil {
		return err
	}
	if _, ok := targets.CapsOf(req.Kind); !ok {
		return targets.ErrUnknownKind
	}
	if req.Kind == targets.Own {
		return s.addOwn(w, r)
	}
	t := &Target{Kind: req.Kind, Account: strings.TrimSpace(req.User), token: req.Token}
	if req.Kind == targets.Rclone {
		t.Account = strings.TrimSpace(req.Remote)
	} else {
		var err error
		if t.Address, err = targets.Address(req.Address); err != nil {
			return err
		}
	}
	var taken int
	if err := s.db.QueryRowContext(r.Context(), `SELECT COUNT(*) FROM share_targets WHERE kind = ? AND address = ? AND account = ?`,
		t.Kind, t.Address, t.Account).Scan(&taken); err != nil {
		return err
	}
	if taken > 0 {
		return errTargetTaken
	}
	tg, err := s.reach(t)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(r.Context(), checkWait)
	defer cancel()
	if err := tg.Check(ctx); err != nil {
		return targetProblem(err)
	}
	t.ID = newID()
	if _, err := s.db.ExecContext(r.Context(), `INSERT INTO share_targets (id, kind, address, account, token, is_default, created_at)
		VALUES (?, ?, ?, ?, ?, 0, ?)`, t.ID, t.Kind, t.Address, t.Account, t.token, time.Now().Unix()); err != nil {
		return err
	}
	if t, err = s.target(r.Context(), t.ID); err != nil {
		return err
	}
	return v1.WriteJSON(w, r, http.StatusCreated, t)
}

// addOwn brings the own server back as the first target.
func (s *Service) addOwn(w http.ResponseWriter, r *http.Request) error {
	if _, err := s.target(r.Context(), ownID); err == nil {
		return errTargetTaken
	}
	if _, err := s.db.ExecContext(r.Context(), `INSERT INTO share_targets (id, kind, address, account, token, is_default, created_at)
		VALUES (?, ?, '', '', '', 0, 0)`, ownID, targets.Own); err != nil {
		return err
	}
	t, err := s.target(r.Context(), ownID)
	if err != nil {
		return err
	}
	return v1.WriteJSON(w, r, http.StatusCreated, t)
}

// targetProblem gives an error of a target a code the settings page can
// explain, also one that comes from deep inside a client.
func targetProblem(err error) error {
	var p *v1.Problem
	if errors.As(err, &p) {
		return p
	}
	return targets.ErrUnreachable.With("reason", err.Error())
}

func (s *Service) removeTarget(w http.ResponseWriter, r *http.Request) error {
	res, err := s.db.ExecContext(r.Context(), `DELETE FROM share_targets WHERE id = ?`, r.PathValue("id"))
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil || n == 0 {
		return errNoTarget
	}
	// The default moves on for good, so a target added later does not take
	// it over by standing first.
	if _, err := s.db.ExecContext(r.Context(), `UPDATE share_targets SET is_default = 1
		WHERE id = (SELECT id FROM share_targets ORDER BY created_at, id LIMIT 1)
		AND NOT EXISTS (SELECT 1 FROM share_targets WHERE is_default = 1)`); err != nil {
		return err
	}
	w.WriteHeader(http.StatusNoContent)
	return nil
}

type defaultRequest struct {
	ID string `json:"id"`
}

func (s *Service) setDefault(w http.ResponseWriter, r *http.Request) error {
	var req defaultRequest
	if err := v1.DecodeJSON(r, &req); err != nil {
		return err
	}
	if _, err := s.target(r.Context(), req.ID); err != nil {
		return err
	}
	if _, err := s.db.ExecContext(r.Context(), `UPDATE share_targets SET is_default = (id = ?)`, req.ID); err != nil {
		return err
	}
	list, err := s.allTargets(r.Context())
	if err != nil {
		return err
	}
	return v1.WriteJSON(w, r, http.StatusOK, targetList{list})
}

// withdraw takes a link down on its target. A target that is gone from
// the settings, or that cannot take its links down, leaves the link to
// expire there.
func (s *Service) withdraw(ctx context.Context, sh *Share) error {
	if sh.Target == nil {
		return nil
	}
	if sh.Link == "" {
		if m := jobs.For(s.deps); m != nil && sh.Job != "" {
			_, _ = m.Cancel(sh.Job)
		}
		return nil
	}
	t, err := s.target(ctx, sh.Target.ID)
	if errors.Is(err, errNoTarget) {
		return nil
	}
	if err != nil {
		return err
	}
	tg, err := s.reach(t)
	if err != nil {
		return err
	}
	err = tg.Revoke(ctx, targets.Link{URL: sh.Link, Ref: sh.ref})
	if err != nil && !errors.Is(err, targets.ErrNoRevoke) {
		return errRevokeFailed.With("reason", err.Error())
	}
	return nil
}
