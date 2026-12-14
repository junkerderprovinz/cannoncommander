// Package targets hands shared files to a service outside CannonCommander,
// which then makes the link: a CastleParcel server, an rclone remote, a
// Nextcloud, Zipline or Gokapi.
package targets

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	v1 "github.com/junkerderprovinz/cannoncommander/backend/internal/api/v1"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/castleparcel"
)

// Kinds of targets. Own is CannonCommander's own server, which serves the
// files live and needs nothing from here.
const (
	Own          = "own"
	CastleParcel = "castleparcel"
	Rclone       = "rclone"
	Nextcloud    = "nextcloud"
	Zipline      = "zipline"
	Gokapi       = "gokapi"
)

// Caps are the link options a kind of target knows.
type Caps struct {
	Expiry   bool `json:"expiry"`
	Limit    bool `json:"limit"`
	Password bool `json:"password"`
	// ExpirySteps are the only expiries a kind takes, in seconds, 0 for a
	// link that never expires. Without steps any number of days goes.
	ExpirySteps []int64 `json:"expirySteps,omitempty"`
}

var caps = map[string]Caps{
	Own:          {Expiry: true, Limit: true, Password: true},
	CastleParcel: {Expiry: true, Limit: true, Password: true, ExpirySteps: castleStepSeconds()},
	Rclone:       {},
	Nextcloud:    {Expiry: true, Password: true},
	Zipline:      {Expiry: true, Limit: true, Password: true},
	Gokapi:       {Expiry: true, Limit: true, Password: true},
}

// CapsOf returns the options of a kind, and false for a kind there is none of.
func CapsOf(kind string) (Caps, bool) {
	c, ok := caps[kind]
	return c, ok
}

// Account is what connecting a target takes. Token is the app password,
// API token or key, Remote the name of an rclone remote.
type Account struct {
	Kind    string
	Address string
	User    string
	Token   string
	Remote  string
}

// File is one file of a share. Name is its path inside the share, with
// slashes for the folders it lies in.
type File struct {
	Name string
	Size int64
	Open func() (io.ReadCloser, error)
}

// Options are what the link should keep to. Zero means no limit.
type Options struct {
	Expiry        time.Duration
	DownloadLimit int
	Password      string
}

// Link is a share a target made. Ref is what the target needs to take it
// down again.
type Link struct {
	URL string
	Ref string
}

// Target makes links on one service.
type Target interface {
	// Check tries the connection the way a share would use it.
	Check(ctx context.Context) error
	// Share copies the files over and makes a link to them. name is what
	// the share is called, the name of its one file or its folder.
	Share(ctx context.Context, name string, files []File, opt Options) (Link, error)
	// Revoke takes a link down with what the target copied for it. A link
	// that is gone already is no error.
	Revoke(ctx context.Context, link Link) error
}

// Parcel is the CastleParcel client.
type Parcel interface {
	Check(ctx context.Context) error
	Share(ctx context.Context, files []File, opt Options, progress func(done, total int64)) (link string, err error)
}

// ManagedParcel is a CastleParcel client that hands out the manage token
// with the link, which taking the parcel down later needs.
type ManagedParcel interface {
	ShareManaged(ctx context.Context, files []File, opt Options, progress func(done, total int64)) (link, manage string, err error)
	Delete(ctx context.Context, link, manage string) error
}

// Remotes is the rclone side of the rclone target, which remotes.Service
// provides.
type Remotes interface {
	CheckPublicLinks(ctx context.Context, remote string) error
	Exists(ctx context.Context, remote, p string) (bool, error)
	Upload(ctx context.Context, remote, dir, name string, r io.Reader) error
	PublicLink(ctx context.Context, remote, p string) (string, error)
	Remove(ctx context.Context, remote, p string) error
}

// What can go wrong with a target, by the code an interface explains it with.
var (
	ErrUnreachable   = v1.Coded(http.StatusBadRequest, "unreachable", "the server does not answer")
	ErrTokenRejected = v1.Coded(http.StatusBadRequest, "tokenRejected", "the server does not take the token or password")
	ErrNotAllowed    = v1.Coded(http.StatusBadRequest, "notAllowed", "the account may not do this on the server")
	ErrNoPublicLinks = v1.Coded(http.StatusBadRequest, "noPublicLinks", "the server hands out no public links")
	ErrNotTheServer  = v1.Coded(http.StatusBadRequest, "notTheServer", "the address answers, but not as this kind of server")
	ErrBadAddress    = v1.Coded(http.StatusBadRequest, "badAddress", "give the address of the server, such as https://cloud.example.org")
	ErrUnavailable   = v1.Coded(http.StatusBadRequest, "unavailable", "this server cannot reach this kind of target")
	ErrUnknownKind   = v1.Coded(http.StatusBadRequest, "unknownKind", "there is no such kind of target")
	errRefused       = v1.Coded(http.StatusBadRequest, "targetRefused", "the server refused the share")
)

// ErrNoRevoke means the target cannot take its links down, so they last
// until they expire.
var ErrNoRevoke = errors.New("the target cannot take its links down")

// Dialer opens targets. Remotes stays nil on a server without rclone.
// Parcel builds the CastleParcel client, package castleparcel's when nil.
type Dialer struct {
	Client  *http.Client
	Remotes Remotes
	Parcel  func(address, token string) Parcel
}

// Open returns the target an account names. It checks the account's
// fields but does not reach out yet.
func (d Dialer) Open(a Account) (Target, error) {
	switch a.Kind {
	case Rclone:
		if d.Remotes == nil {
			return nil, ErrUnavailable
		}
		return &rclone{remotes: d.Remotes, remote: a.Remote}, nil
	case CastleParcel, Nextcloud, Zipline, Gokapi:
	default:
		return nil, ErrUnknownKind
	}
	base, err := Address(a.Address)
	if err != nil {
		return nil, err
	}
	switch a.Kind {
	case CastleParcel:
		if d.Parcel == nil {
			return parcel{castle{&castleparcel.Client{Base: base, Token: a.Token, HTTP: d.Client}}}, nil
		}
		return parcel{d.Parcel(base, a.Token)}, nil
	case Nextcloud:
		return &nextcloud{api: api{client: d.Client, base: base, auth: func(r *http.Request) { r.SetBasicAuth(a.User, a.Token) }}}, nil
	case Zipline:
		return &zipline{api{client: d.Client, base: base, auth: func(r *http.Request) { r.Header.Set("Authorization", a.Token) }}}, nil
	}
	return &gokapi{api{client: d.Client, base: base, auth: func(r *http.Request) { r.Header.Set("apikey", a.Token) }}}, nil
}

// Address returns the base address of a server without a slash at the end.
func Address(raw string) (string, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return "", ErrBadAddress
	}
	return strings.TrimRight(u.String(), "/"), nil
}

// refused passes on why a server refused, in its own words.
func refused(reason string) error {
	return errRefused.With("reason", reason)
}

// freeName finds a name next to name that is not taken yet, the way a copy
// into a folder with the same name in it does: "bericht (1).pdf".
func freeName(name string, taken func(string) (bool, error)) (string, error) {
	base, ext := name, ""
	if dot := strings.LastIndex(name, "."); dot > 0 {
		base, ext = name[:dot], name[dot:]
	}
	c := name
	for n := 1; n <= 100; n++ {
		t, err := taken(c)
		if err != nil || !t {
			return c, err
		}
		c = base + " (" + strconv.Itoa(n) + ")" + ext
	}
	return "", refused("no free name next to " + name)
}

// single reports whether the share is one file of the name it goes by.
func single(name string, files []File) bool {
	return len(files) == 1 && files[0].Name == name
}

// folder is where the copies go on targets that keep folders.
const folder = "CannonCommander/Geteilt"
