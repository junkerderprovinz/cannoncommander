package targets

import (
	"archive/zip"
	"compress/flate"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"strings"
	"time"
)

// api is a web API of one server with the account's credentials.
type api struct {
	client *http.Client
	base   string
	auth   func(*http.Request)
}

// call sends a request and decodes the JSON answer into out, also that of
// a refusal, which may say why. It fails only when the server could not be
// asked or turned the account away; the status is the caller's to judge,
// since a missing entry is an error for one call and fine for the next.
func (a api) call(ctx context.Context, method, path string, body io.Reader, prep func(*http.Request), out any) (int, error) {
	req, err := http.NewRequestWithContext(ctx, method, a.base+path, body)
	if err != nil {
		return 0, err
	}
	a.auth(req)
	if prep != nil {
		prep(req)
	}
	resp, err := a.client.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return 0, ctx.Err()
		}
		if be, ok := errors.AsType[bodyError](err); ok {
			return 0, be.err
		}
		return 0, ErrUnreachable.With("reason", err.Error())
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusUnauthorized {
		return resp.StatusCode, ErrTokenRejected
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return resp.StatusCode, ErrUnreachable.With("reason", err.Error())
	}
	if out != nil && json.Unmarshal(data, out) != nil && resp.StatusCode < 300 {
		return resp.StatusCode, ErrNotTheServer
	}
	if resp.StatusCode == http.StatusForbidden {
		return resp.StatusCode, ErrNotAllowed
	}
	return resp.StatusCode, nil
}

// unexpected turns an answer the caller did not expect into an error.
func unexpected(status int) error {
	if status == http.StatusNotFound {
		return ErrNotTheServer
	}
	return refused(fmt.Sprintf("the server answered %d %s", status, http.StatusText(status)))
}

// bodyError carries an error of the files being sent through the HTTP
// client, which would report it as a failed connection otherwise.
type bodyError struct{ err error }

func (e bodyError) Error() string { return e.err.Error() }

// bodyReader marks the errors of reading a file as bodyError.
type bodyReader struct{ r io.Reader }

func (b bodyReader) Read(p []byte) (int, error) {
	n, err := b.r.Read(p)
	if err != nil && err != io.EOF {
		err = bodyError{err}
	}
	return n, err
}

// form streams a multipart form with the fields first and the file last, so
// a file of any size never sits in memory.
func form(fields [][2]string, filename string, write func(io.Writer) error) (io.Reader, string) {
	pr, pw := io.Pipe()
	mw := multipart.NewWriter(pw)
	go func() {
		err := func() error {
			for _, f := range fields {
				if err := mw.WriteField(f[0], f[1]); err != nil {
					return err
				}
			}
			part, err := mw.CreateFormFile("file", filename)
			if err != nil {
				return err
			}
			if err := write(part); err != nil {
				return bodyError{err}
			}
			return mw.Close()
		}()
		pw.CloseWithError(err)
	}()
	return pr, mw.FormDataContentType()
}

// payload is what goes to a target that keeps no folders: the one file as
// it is, or every file in a zip named after the share.
func payload(name string, files []File) (string, func(io.Writer) error) {
	if single(name, files) {
		return name, func(w io.Writer) error { return copyFile(w, files[0]) }
	}
	return name + ".zip", func(w io.Writer) error { return writeZip(w, files) }
}

func copyFile(w io.Writer, f File) error {
	r, err := f.Open()
	if err != nil {
		return err
	}
	defer r.Close()
	_, err = io.Copy(w, r)
	return err
}

// writeZip packs the files as they are read, so the archive never lies on
// a disk. Fast compression keeps the upload the bottleneck, not the CPU.
func writeZip(w io.Writer, files []File) error {
	zw := zip.NewWriter(w)
	zw.RegisterCompressor(zip.Deflate, func(out io.Writer) (io.WriteCloser, error) {
		return flate.NewWriter(out, flate.BestSpeed)
	})
	now := time.Now()
	for _, f := range files {
		out, err := zw.CreateHeader(&zip.FileHeader{Name: strings.TrimPrefix(f.Name, "/"), Method: zip.Deflate, Modified: now})
		if err != nil {
			return err
		}
		if err := copyFile(out, f); err != nil {
			return err
		}
	}
	return zw.Close()
}
