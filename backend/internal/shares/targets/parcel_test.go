package targets

import (
	"context"
	"errors"
	"io"
	"testing"
	"time"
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

func TestCastleParcelIsUnavailableWithoutItsClient(t *testing.T) {
	_, err := Dialer{}.Open(Account{Kind: CastleParcel, Address: "https://parcel.example.org"})
	wantCode(t, err, "unavailable")
}

func TestAnAddressHasToBeAWebAddress(t *testing.T) {
	for _, a := range []string{"", "cloud.example.org", "ftp://cloud.example.org", "https://"} {
		_, err := Dialer{}.Open(Account{Kind: Nextcloud, Address: a, User: "anna", Token: "x"})
		wantCode(t, err, "badAddress")
	}
}
