package targets

import "context"

// parcel hands the files to the CastleParcel client, which encrypts them
// on the way, so the server never sees what it keeps.
type parcel struct {
	client Parcel
}

func (p parcel) Check(ctx context.Context) error { return p.client.Check(ctx) }

// Share leaves the progress to the reads of the files, which every target
// counts the same way.
func (p parcel) Share(ctx context.Context, _ string, files []File, opt Options) (Link, error) {
	ignore := func(int64, int64) {}
	if m, ok := p.client.(ManagedParcel); ok {
		url, manage, err := m.ShareManaged(ctx, files, opt, ignore)
		return Link{URL: url, Ref: manage}, err
	}
	url, err := p.client.Share(ctx, files, opt, ignore)
	return Link{URL: url}, err
}

func (p parcel) Revoke(ctx context.Context, link Link) error {
	m, ok := p.client.(ManagedParcel)
	if !ok || link.Ref == "" {
		return ErrNoRevoke
	}
	return m.Delete(ctx, link.URL, link.Ref)
}
