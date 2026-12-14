package targets

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/castleparcel"
)

// fakeParcel plays the CastleParcel client. It reads every file it gets,
// as the real one does while it encrypts.
type fakeParcel struct {
	files   map[string]string
	opt     Options
	dropped []string
}

func (p *fakeParcel) Check(context.Context) error { return nil }

func (p *fakeParcel) Share(_ context.Context, files []File, opt Options, progress func(done, total int64)) (string, error) {
	p.files, p.opt = map[string]string{}, opt
	for _, f := range files {
		r, err := f.Open()
		if err != nil {
			return "", err
		}
		b, _ := io.ReadAll(r)
		r.Close()
		p.files[f.Name] = string(b)
		progress(int64(len(b)), f.Size)
	}
	return "https://parcel.example.org/p/abc#key", nil
}

// managedParcel also hands out the manage token.
type managedParcel struct{ fakeParcel }

func (p *managedParcel) ShareManaged(ctx context.Context, files []File, opt Options, progress func(done, total int64)) (string, string, error) {
	link, err := p.Share(ctx, files, opt, progress)
	return link, "manage-abc", err
}

func (p *managedParcel) Delete(_ context.Context, link, manage string) error {
	p.dropped = append(p.dropped, link+" "+manage)
	return nil
}

func TestCastleParcelGetsTheFilesAndTheOptions(t *testing.T) {
	p := &fakeParcel{}
	tg, err := Dialer{Parcel: func(address, token string) Parcel { return p }}.Open(Account{Kind: CastleParcel, Address: "https://parcel.example.org"})
	if err != nil {
		t.Fatal(err)
	}
	opt := Options{Expiry: time.Hour, DownloadLimit: 1, Password: "geheim"}
	link, err := tg.Share(context.Background(), "Urlaub", []File{memFile("strand.jpg", "sonne"), memFile("2025/meer.jpg", "wellen")}, opt)
	if err != nil {
		t.Fatal(err)
	}
	if link.URL != "https://parcel.example.org/p/abc#key" || p.opt != opt || p.files["2025/meer.jpg"] != "wellen" {
		t.Errorf("link %v, options %v, files %v", link, p.opt, p.files)
	}
}

func TestCastleParcelWithoutAManageTokenCannotRevoke(t *testing.T) {
	tg, err := Dialer{Parcel: func(string, string) Parcel { return &fakeParcel{} }}.Open(Account{Kind: CastleParcel, Address: "https://parcel.example.org"})
	if err != nil {
		t.Fatal(err)
	}
	link, err := tg.Share(context.Background(), "a.txt", []File{memFile("a.txt", "a")}, Options{})
	if err != nil {
		t.Fatal(err)
	}
	if err := tg.Revoke(context.Background(), link); !errors.Is(err, ErrNoRevoke) {
		t.Errorf("revoke: %v", err)
	}
}

func TestCastleParcelRevokesWithTheManageToken(t *testing.T) {
	p := &managedParcel{}
	tg, err := Dialer{Parcel: func(string, string) Parcel { return p }}.Open(Account{Kind: CastleParcel, Address: "https://parcel.example.org"})
	if err != nil {
		t.Fatal(err)
	}
	link, err := tg.Share(context.Background(), "a.txt", []File{memFile("a.txt", "a")}, Options{})
	if err != nil {
		t.Fatal(err)
	}
	if err := tg.Revoke(context.Background(), link); err != nil {
		t.Fatal(err)
	}
	if len(p.dropped) != 1 || p.dropped[0] != "https://parcel.example.org/p/abc#key manage-abc" {
		t.Errorf("dropped %v", p.dropped)
	}
}

func TestCastleParcelGoesThroughTheRealClientByDefault(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	srv.Close()
	tg, err := Dialer{Client: http.DefaultClient}.Open(Account{Kind: CastleParcel, Address: srv.URL, Token: "tok"})
	if err != nil {
		t.Fatal(err)
	}
	wantCode(t, tg.Check(context.Background()), "unreachable")
}

func TestCastleParcelErrorsGetCodes(t *testing.T) {
	for err, code := range map[error]string{
		castleparcel.ErrUnreachable:   "unreachable",
		castleparcel.ErrTokenRejected: "tokenRejected",
		castleparcel.ErrTooLarge:      "tooLarge",
		castleparcel.ErrStorageFull:   "storageFull",
		castleparcel.ErrRateLimited:   "rateLimited",
		castleparcel.ErrExpiryTooLong: "expiryTooLong",
	} {
		wantCode(t, castleProblem(fmt.Errorf("upload: %w", err)), code)
	}
	if err := castleProblem(nil); err != nil {
		t.Errorf("nil became %v", err)
	}
}

func TestCastleParcelExpiryRoundsUpToTheNextStepItKnows(t *testing.T) {
	for d, want := range map[time.Duration]string{
		0:                   "never",
		10 * time.Minute:    "1h",
		time.Hour:           "1h",
		5 * time.Hour:       "6h",
		23 * time.Hour:      "1d",
		72 * time.Hour:      "7d",
		29 * 24 * time.Hour: "30d",
		90 * 24 * time.Hour: "30d",
	} {
		if got := castleExpiry(d); got != want {
			t.Errorf("%v: %s, want %s", d, got, want)
		}
	}
}

func TestAnAddressHasToBeAWebAddress(t *testing.T) {
	for _, a := range []string{"", "cloud.example.org", "ftp://cloud.example.org", "https://"} {
		_, err := Dialer{}.Open(Account{Kind: Nextcloud, Address: a, User: "anna", Token: "x"})
		wantCode(t, err, "badAddress")
	}
}

func TestTheCastleParcelClientCanTakeItsLinksDown(t *testing.T) {
	var p Parcel = castle{&castleparcel.Client{}}
	if _, ok := p.(ManagedParcel); !ok {
		t.Fatal("links made through CastleParcel could not be revoked")
	}
}

func TestCastleParcelOffersExactlyTheExpiriesItKnows(t *testing.T) {
	c, _ := CapsOf(CastleParcel)
	want := []int64{3600, 6 * 3600, 86400, 7 * 86400, 30 * 86400, 0}
	if fmt.Sprint(c.ExpirySteps) != fmt.Sprint(want) {
		t.Fatalf("steps %v, want %v", c.ExpirySteps, want)
	}
	for _, s := range c.ExpirySteps[:len(c.ExpirySteps)-1] {
		d := time.Duration(s) * time.Second
		if key := castleExpiry(d - time.Second); castleExpiry(d) != key {
			t.Errorf("%v lands on %s, a moment less on %s", d, castleExpiry(d), key)
		}
	}
	for _, kind := range []string{Own, Rclone, Nextcloud, Zipline, Gokapi} {
		if c, _ := CapsOf(kind); c.ExpirySteps != nil {
			t.Errorf("%s has steps %v", kind, c.ExpirySteps)
		}
	}
}
