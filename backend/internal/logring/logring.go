// Package logring keeps the newest part of the log in memory, for the
// diagnostics report. A container that restarted starts it empty.
package logring

import (
	"bytes"
	"io"
	"os"
	"sync"
)

// Size is what Default holds: the startup lines and a long day of requests,
// about ten thousand lines.
const Size = 1 << 20

// Default is the ring the server's log goes into.
var Default = New(Size)

// Ring holds the last size bytes written to it.
type Ring struct {
	mu   sync.Mutex
	size int
	buf  []byte
	next int
	full bool

	pipeOnce sync.Once
	pipe     *os.File
	pipeErr  error
}

// New returns an empty ring of size bytes.
func New(size int) *Ring {
	return &Ring{size: size, buf: make([]byte, 0, size)}
}

func (r *Ring) Write(p []byte) (int, error) {
	n := len(p)
	r.mu.Lock()
	defer r.mu.Unlock()
	if len(p) >= r.size {
		r.buf = append(r.buf[:0], p[len(p)-r.size:]...)
		r.next, r.full = 0, true
		return n, nil
	}
	if !r.full {
		room := r.size - len(r.buf)
		if len(p) <= room {
			r.buf = append(r.buf, p...)
			return n, nil
		}
		r.buf = append(r.buf, p[:room]...)
		p = p[room:]
		r.next, r.full = 0, true
	}
	for len(p) > 0 {
		c := copy(r.buf[r.next:], p)
		p = p[c:]
		r.next = (r.next + c) % r.size
	}
	return n, nil
}

// String returns what the ring holds, oldest first. Once the ring has gone
// round, the first line is cut off at its start and left out.
func (r *Ring) String() string {
	r.mu.Lock()
	defer r.mu.Unlock()
	if !r.full {
		return string(r.buf)
	}
	out := make([]byte, 0, r.size)
	out = append(append(out, r.buf[r.next:]...), r.buf[:r.next]...)
	if i := bytes.IndexByte(out, '\n'); i >= 0 {
		out = out[i+1:]
	}
	return string(out)
}

// Open runs open while os.Stdout leads into the ring. The logger takes the
// os.Stdout it finds when it makes an output and offers no other writer, so
// this is how one of its outputs ends up here. Every call shares one pipe.
func (r *Ring) Open(open func() error) error {
	r.pipeOnce.Do(func() {
		var read *os.File
		read, r.pipe, r.pipeErr = os.Pipe()
		if r.pipeErr == nil {
			go func() { _, _ = io.Copy(r, read) }()
		}
	})
	if r.pipeErr != nil {
		return r.pipeErr
	}
	saved := os.Stdout
	os.Stdout = r.pipe
	defer func() { os.Stdout = saved }()
	return open()
}
