package archives

import (
	"io"
	"runtime"
	"sync"
)

// aheadMax is how many files of an archive unpack side by side. Each of them
// holds at most aheadParts parts in memory.
const (
	aheadMax   = 8
	aheadParts = 4
	aheadPart  = 256 << 10
)

var aheadBufs = sync.Pool{New: func() any { return new([aheadPart]byte) }}

// ahead reads in the background what is written later.
type ahead struct {
	parts chan aheadRead
	stop  chan struct{}
	end   sync.Once
	cur   aheadRead
	pos   int
	err   error
}

type aheadRead struct {
	buf *[aheadPart]byte
	n   int
}

func startAhead(open Opener) *ahead {
	a := &ahead{parts: make(chan aheadRead, aheadParts), stop: make(chan struct{})}
	go a.fill(open)
	return a
}

func (a *ahead) fill(open Opener) {
	defer close(a.parts)
	rc, err := open()
	if err != nil {
		a.err = err
		return
	}
	defer rc.Close()
	for a.err == nil {
		p := aheadRead{buf: aheadBufs.Get().(*[aheadPart]byte)}
		for p.n < aheadPart && a.err == nil {
			var n int
			n, a.err = rc.Read(p.buf[p.n:])
			p.n += n
		}
		select {
		case a.parts <- p:
		case <-a.stop:
			return
		}
	}
}

func (a *ahead) Read(p []byte) (int, error) {
	for a.pos == a.cur.n {
		if a.cur.buf != nil {
			aheadBufs.Put(a.cur.buf)
		}
		a.pos = 0
		var ok bool
		if a.cur, ok = <-a.parts; !ok {
			return 0, a.err
		}
	}
	n := copy(p, a.cur.buf[a.pos:a.cur.n])
	a.pos += n
	return n, nil
}

// Close waits for the background reader, which still uses the archive file.
func (a *ahead) Close() error {
	a.end.Do(func() {
		close(a.stop)
		for range a.parts {
		}
	})
	return nil
}

// walkAhead calls fn for the n entries that walk goes through, in order, with
// the next few files already being unpacked. ready opens entry i for that, or
// is nil for one that has to wait for its turn.
func walkAhead(n int, ready func(i int) Opener, walk func(func(int, Entry, Opener) error) error, fn func(Entry, Opener) error) error {
	window := make([]*ahead, min(aheadMax, runtime.GOMAXPROCS(0)))
	defer func() {
		for _, a := range window {
			if a != nil {
				a.Close()
			}
		}
	}()
	next := 0
	return walk(func(i int, e Entry, open Opener) error {
		for next = max(next, i); next < min(i+len(window), n); next++ {
			if o := ready(next); o != nil {
				window[next%len(window)] = startAhead(o)
			}
		}
		a := window[i%len(window)]
		if a == nil {
			return fn(e, open)
		}
		window[i%len(window)] = nil
		defer a.Close()
		return fn(e, func() (io.ReadCloser, error) { return a, nil })
	})
}
