package castleparcel

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"path"
	"strconv"
	"sync"
	"time"
)

var (
	// patchBytes caps one PATCH, so a proxy with a body limit such as
	// Cloudflare's 100 MB passes it and a dropped request costs little.
	patchBytes int64 = 64 << 20
	// retryDelays are tus-js-client's, which the browser client uses.
	retryDelays = []time.Duration{0, time.Second, 3 * time.Second, 5 * time.Second}
)

// upload sends the blob with tus and returns the upload id. A PATCH that
// breaks off is picked up at the offset the server reports.
func (c *Client) upload(ctx context.Context, b *blob, progress func(done, total int64)) (string, error) {
	total := b.length()
	loc, err := c.create(ctx, total)
	if err != nil {
		return "", err
	}
	src := &stream{b: b}
	defer src.Close()
	var off int64
	retries := 0
	for off < total {
		next, err := c.patch(ctx, loc, src.from(off), off, min(patchBytes, total-off), func(sent int64) {
			progress(off+sent, total)
		})
		if err == nil {
			off, retries = next, 0
			continue
		}
		if !retryable(err) || retries == len(retryDelays) {
			c.terminate(ctx, loc)
			return "", err
		}
		select {
		case <-time.After(retryDelays[retries]):
		case <-ctx.Done():
			c.terminate(ctx, loc)
			return "", ctx.Err()
		}
		retries++
		if off, err = c.offset(ctx, loc); err != nil {
			c.terminate(ctx, loc)
			return "", err
		}
	}
	return path.Base(loc), nil
}

// retryable follows tus-js-client: no answer at all, a server error, and the
// conflict and lock answers of an offset that moved.
func retryable(err error) bool {
	var se *statusError
	if errors.As(err, &se) {
		return se.status >= 500 || se.status == http.StatusConflict || se.status == http.StatusLocked
	}
	return errors.Is(err, ErrUnreachable)
}

func (c *Client) create(ctx context.Context, length int64) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.base()+"/files/", nil)
	if err != nil {
		return "", err
	}
	req.Header.Set("Tus-Resumable", "1.0.0")
	req.Header.Set("Upload-Length", strconv.FormatInt(length, 10))
	resp, err := c.do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusCreated {
		return "", newStatusError("upload", resp)
	}
	loc, err := resp.Location()
	if err != nil {
		return "", fmt.Errorf("castleparcel: upload: %w", err)
	}
	return loc.String(), nil
}

func (c *Client) patch(ctx context.Context, loc string, src io.Reader, off, n int64, sent func(int64)) (int64, error) {
	body := &sentReader{r: io.LimitReader(src, n), sent: sent}
	req, err := http.NewRequestWithContext(ctx, http.MethodPatch, loc, body)
	if err != nil {
		return 0, err
	}
	req.ContentLength = n
	req.Header.Set("Tus-Resumable", "1.0.0")
	req.Header.Set("Upload-Offset", strconv.FormatInt(off, 10))
	req.Header.Set("Content-Type", "application/offset+octet-stream")
	resp, err := c.do(req)
	// A file that failed to read is no reason to retry.
	if fileErr := body.detach(); fileErr != nil {
		if err == nil {
			resp.Body.Close()
		}
		return 0, fileErr
	}
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusNoContent {
		return 0, newStatusError("upload", resp)
	}
	return uploadOffset(resp)
}

func (c *Client) offset(ctx context.Context, loc string) (int64, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodHead, loc, nil)
	if err != nil {
		return 0, err
	}
	req.Header.Set("Tus-Resumable", "1.0.0")
	resp, err := c.do(req)
	if err != nil {
		return 0, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return 0, newStatusError("upload", resp)
	}
	return uploadOffset(resp)
}

// terminate deletes an upload that will not be finished, so it stops counting
// against the server's quota before its sweep would remove it.
func (c *Client) terminate(ctx context.Context, loc string) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, loc, nil)
	if err != nil {
		return
	}
	req.Header.Set("Tus-Resumable", "1.0.0")
	if resp, err := c.do(req); err == nil {
		resp.Body.Close()
	}
}

func uploadOffset(resp *http.Response) (int64, error) {
	off, err := strconv.ParseInt(resp.Header.Get("Upload-Offset"), 10, 64)
	if err != nil {
		return 0, errors.New("castleparcel: upload: no offset in the answer")
	}
	return off, nil
}

// stream keeps one reader on the blob across PATCH requests and opens a new
// one only when a retry goes back.
type stream struct {
	b  *blob
	r  io.ReadCloser
	at int64
}

func (s *stream) from(off int64) io.Reader {
	if s.r == nil || s.at != off {
		s.Close()
		s.r, s.at = s.b.open(off), off
	}
	return s
}

func (s *stream) Read(p []byte) (int, error) {
	n, err := s.r.Read(p)
	s.at += int64(n)
	return n, err
}

func (s *stream) Close() error {
	if s.r == nil {
		return nil
	}
	return s.r.Close()
}

// sentReader counts what the transport took and keeps the error of the files
// apart from the network's.
type sentReader struct {
	mu       sync.Mutex
	r        io.Reader
	n        int64
	sent     func(int64)
	err      error
	detached bool
}

// detach ends the transport's reading, which may go on in its own goroutine
// after the response came, so the stream can be read again. It returns the
// error of the files, if any.
func (r *sentReader) detach() error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.detached = true
	return r.err
}

func (r *sentReader) Read(p []byte) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.detached {
		return 0, http.ErrBodyReadAfterClose
	}
	n, err := r.r.Read(p)
	r.n += int64(n)
	r.sent(r.n)
	if err != nil && err != io.EOF {
		r.err = err
	}
	return n, err
}
