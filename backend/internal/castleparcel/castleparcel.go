// Package castleparcel shares files through a CastleParcel server as an end
// to end encrypted share, the way CastleParcel's own browser client does. The
// files are encrypted here, the server stores only ciphertext, and the key
// travels in the fragment of the link it returns.
package castleparcel

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path"
	"slices"
	"strings"
	"time"
)

// Errors from Check and Share match these under errors.Is, so a caller can
// tell the user why a share failed.
var (
	ErrUnreachable   = errors.New("castleparcel: server unreachable")
	ErrTokenRejected = errors.New("castleparcel: token rejected")
	ErrTooLarge      = errors.New("castleparcel: larger than the server takes")
	ErrStorageFull   = errors.New("castleparcel: server storage is full")
	ErrRateLimited   = errors.New("castleparcel: too many uploads, try again later")
	ErrExpiryTooLong = errors.New("castleparcel: expiry longer than the server allows")
)

// expiries are the expiry keys the server knows, with their length; zero is
// never.
var expiries = map[string]time.Duration{
	"1h":    time.Hour,
	"6h":    6 * time.Hour,
	"1d":    24 * time.Hour,
	"7d":    7 * 24 * time.Hour,
	"30d":   30 * 24 * time.Hour,
	"never": 0,
}

// Client talks to one CastleParcel server. Token is an API token of the
// server's owner with the scope "all".
type Client struct {
	Base  string
	Token string
	HTTP  *http.Client
}

// File is one file to share.
type File struct {
	Name string
	// Type is the media type the recipient's browser gets; empty lets it go
	// by the name.
	Type string
	Size int64
	Open func() (io.ReadCloser, error)
}

// Options are the settings of a share. Expiry is one of 1h, 6h, 1d, 7d, 30d
// or never, empty for the server's default; a DownloadLimit of zero is
// unlimited. A Password is needed next to the link to open the share.
type Options struct {
	Expiry        string
	DownloadLimit int
	Password      string
}

type serverConfig struct {
	BaseURL         string `json:"baseUrl"`
	UploadProtected bool   `json:"uploadProtected"`
	MaxExpiry       string `json:"maxExpiry"`
}

// Check reports whether the server answers and the token lets it upload.
func (c *Client) Check(ctx context.Context) error {
	cfg, err := c.config(ctx)
	if err != nil {
		return err
	}
	var me struct {
		Via    string   `json:"via"`
		Scopes []string `json:"scopes"`
	}
	if err := c.getJSON(ctx, "/api/signin/v1/me", &me); err != nil {
		return err
	}
	// An open server takes uploads from anyone and ignores tokens, but then
	// an upload password, if set, is the only way in.
	switch {
	case me.Via == "open" && cfg.UploadProtected:
		return fmt.Errorf("%w: the server has no owner yet and asks for its upload password", ErrTokenRejected)
	case me.Via == "open":
		return nil
	case !slices.Contains(me.Scopes, "all"):
		return fmt.Errorf("%w: the token may only read", ErrTokenRejected)
	}
	return nil
}

// Shared is a share as the server took it. Manage is the secret that lets
// Delete take it down before it expires; the server keeps only its hash.
type Shared struct {
	Link   string
	Manage string
}

// Share encrypts files into one share, uploads it and returns its link. One
// file makes a single-file share, several a bundle. progress, unless nil,
// hears how many bytes of the encrypted upload went out.
func (c *Client) Share(ctx context.Context, files []File, opt Options, progress func(done, total int64)) (Shared, error) {
	if len(files) == 0 {
		return Shared{}, errors.New("castleparcel: no files to share")
	}
	cfg, err := c.config(ctx)
	if err != nil {
		return Shared{}, err
	}
	// The server checks the expiry only at finalize, after the whole upload.
	if err = checkExpiry(opt.Expiry, cfg.MaxExpiry); err != nil {
		return Shared{}, err
	}
	token, verifier, b, err := sealFiles(files, opt.Password)
	if err != nil {
		return Shared{}, err
	}
	if progress == nil {
		progress = func(int64, int64) {}
	}
	id, err := c.upload(ctx, b, progress)
	if err != nil {
		return Shared{}, err
	}
	manage := newManageToken()
	slug, err := c.finalize(ctx, id, opt, verifier, manageHash(manage))
	if err != nil {
		return Shared{}, err
	}
	base := cfg.BaseURL
	if base == "" {
		base = c.base()
	}
	return Shared{Link: strings.TrimRight(base, "/") + "/d/" + slug + "#k=" + token, Manage: manage}, nil
}

// Delete takes down the share behind link. A share that is gone already,
// expired or deleted, counts as taken down.
func (c *Client) Delete(ctx context.Context, link, manage string) error {
	u, err := url.Parse(link)
	if err != nil {
		return err
	}
	slug := path.Base(u.Path)
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, c.base()+"/api/m/"+url.PathEscape(slug), nil)
	if err != nil {
		return err
	}
	// The token goes in a header, as the browser sends it, which keeps it
	// out of access logs.
	req.Header.Set("x-fd-manage-token", manage)
	resp, err := c.do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNoContent || resp.StatusCode == http.StatusNotFound {
		return nil
	}
	return newStatusError("delete", resp)
}

func newManageToken() string {
	b := make([]byte, 32)
	rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func manageHash(token string) string {
	sum := sha256.Sum256([]byte(token))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

func checkExpiry(expiry, maxExpiry string) error {
	if expiry == "" {
		return nil
	}
	d, ok := expiries[expiry]
	if !ok {
		return fmt.Errorf("castleparcel: unknown expiry %q", expiry)
	}
	if limit, capped := expiries[maxExpiry]; capped && limit > 0 && (d == 0 || d > limit) {
		return fmt.Errorf("%w: at most %s", ErrExpiryTooLong, maxExpiry)
	}
	return nil
}

func (c *Client) finalize(ctx context.Context, uploadID string, opt Options, verifier, manageHash string) (string, error) {
	body := struct {
		UploadID     string `json:"uploadId"`
		Expiry       string `json:"expiry"`
		MaxDownloads *int   `json:"maxDownloads"`
		Format       int    `json:"format"`
		KeyVerifier  string `json:"keyVerifier"`
		ManageHash   string `json:"manageTokenHash"`
	}{UploadID: uploadID, Expiry: opt.Expiry, Format: 4, KeyVerifier: verifier, ManageHash: manageHash}
	if opt.DownloadLimit > 0 {
		body.MaxDownloads = &opt.DownloadLimit
	}
	data, err := json.Marshal(body)
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.base()+"/api/finalize", bytes.NewReader(data))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	var out struct {
		Slug string `json:"slug"`
	}
	if err := c.doJSON(req, "finalize", &out); err != nil {
		return "", err
	}
	return out.Slug, nil
}

func (c *Client) config(ctx context.Context) (serverConfig, error) {
	var cfg serverConfig
	err := c.getJSON(ctx, "/api/config", &cfg)
	if err != nil && ctx.Err() == nil && !errors.Is(err, ErrUnreachable) {
		err = fmt.Errorf("%w: no CastleParcel at %s (%v)", ErrUnreachable, c.base(), err)
	}
	return cfg, err
}

func (c *Client) getJSON(ctx context.Context, path string, out any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.base()+path, nil)
	if err != nil {
		return err
	}
	return c.doJSON(req, "GET "+path, out)
}

func (c *Client) doJSON(req *http.Request, op string, out any) error {
	resp, err := c.do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return newStatusError(op, resp)
	}
	return json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(out)
}

// do sends req with the token. A request that never got an answer fails with
// ErrUnreachable.
func (c *Client) do(req *http.Request) (*http.Response, error) {
	if c.Token != "" {
		req.Header.Set("Authorization", "Bearer "+c.Token)
	}
	hc := c.HTTP
	if hc == nil {
		hc = http.DefaultClient
	}
	resp, err := hc.Do(req)
	if err != nil {
		if ctxErr := req.Context().Err(); ctxErr != nil {
			return nil, ctxErr
		}
		return nil, fmt.Errorf("%w: %w", ErrUnreachable, err)
	}
	return resp, nil
}

func (c *Client) base() string { return strings.TrimRight(c.Base, "/") }

// statusError is a refusal from the server. It matches the Err values a
// caller can name to the user.
type statusError struct {
	op     string
	status int
	msg    string
}

func newStatusError(op string, resp *http.Response) error {
	data, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	var e struct {
		Error string `json:"error"`
	}
	msg := strings.TrimSpace(string(data))
	if json.Unmarshal(data, &e) == nil && e.Error != "" {
		msg = e.Error
	}
	return &statusError{op: op, status: resp.StatusCode, msg: msg}
}

func (e *statusError) Error() string {
	return fmt.Sprintf("castleparcel: %s: %d %s", e.op, e.status, e.msg)
}

func (e *statusError) Unwrap() error {
	switch e.status {
	case http.StatusUnauthorized, http.StatusForbidden:
		return ErrTokenRejected
	case http.StatusRequestEntityTooLarge:
		return ErrTooLarge
	case http.StatusInsufficientStorage:
		return ErrStorageFull
	case http.StatusTooManyRequests:
		return ErrRateLimited
	}
	return nil
}
