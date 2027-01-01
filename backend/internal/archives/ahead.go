package archives

import (
	"io"
	"io/fs"
	"runtime"
	"sync"
)

// aheadMax is how many entries of a zip unpack side by side. Each of them
// holds at most aheadParts parts in memory.
const (
	aheadMax   = 8
	aheadParts = 4
	aheadPart  = 256 << 10
)

var aheadBufs = sync.Pool{New: func() any { return new([aheadPart]byte) }}

// ahead reads an entry in the background while earlier ones are written.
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

// walkAhead calls fn for every entry of the archive, in order, with the next
// few plain files already being unpacked.
func (z *zipArchive) walkAhead(fn func(Entry, Opener) error) error {
	window := make([]*ahead, min(aheadMax, runtime.GOMAXPROCS(0)))
	defer func() {
		for _, a := range window {
			if a != nil {
				a.Close()
			}
		}
	}()
	next := 0
	return z.walk(func(i int, e Entry, open Opener) error {
		for next = max(next, i); next < min(i+len(window), len(z.r.File)); next++ {
			zf := z.r.File[next]
			if zf.Mode()&fs.ModeType == 0 && zf.Flags&1 == 0 {
				window[next%len(window)] = startAhead(func() (io.ReadCloser, error) { return zf.Open() })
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
