package targets

import (
	"context"
	"path"
)

// rclone copies the files to a remote and links them there. The remotes
// that hand out public links have no expiry, limit or password for them.
type rclone struct {
	remotes Remotes
	remote  string
}

func (r *rclone) Check(ctx context.Context) error {
	return r.remotes.CheckPublicLinks(ctx, r.remote)
}

func (r *rclone) Share(ctx context.Context, name string, files []File, _ Options) (Link, error) {
	free, err := freeName(name, func(c string) (bool, error) { return r.remotes.Exists(ctx, r.remote, folder+"/"+c) })
	if err != nil {
		return Link{}, err
	}
	target := folder + "/" + free
	for _, f := range files {
		dest := target
		if !single(name, files) {
			dest = path.Join(target, f.Name)
		}
		if err := r.upload(ctx, dest, f); err != nil {
			return Link{}, err
		}
	}
	url, err := r.remotes.PublicLink(ctx, r.remote, target)
	if err != nil {
		return Link{}, err
	}
	return Link{URL: url, Ref: target}, nil
}

func (r *rclone) upload(ctx context.Context, dest string, f File) error {
	in, err := f.Open()
	if err != nil {
		return err
	}
	defer in.Close()
	return r.remotes.Upload(ctx, r.remote, path.Dir(dest), path.Base(dest), in)
}

func (r *rclone) Revoke(ctx context.Context, link Link) error {
	return r.remotes.Remove(ctx, r.remote, link.Ref)
}
