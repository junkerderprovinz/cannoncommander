package tools

import (
	"context"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"runtime"
	"sync"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/ccfs"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/jobs"
)

// hashing takes the checksums of files side by side. It reads them one after
// the other, so a hard disk does not jump between them, and a fast disk keeps
// several cores busy.
type hashing struct {
	run     *jobs.Run
	algo    Algo
	buffers chan []byte
	workers chan struct{}
	wg      sync.WaitGroup
}

// hashed is the outcome for one file, ready once the hashing has waited.
type hashed struct {
	sum string
	err error
}

func newHashing(run *jobs.Run, a Algo) *hashing {
	n := min(runtime.GOMAXPROCS(0), 8)
	h := &hashing{run: run, algo: a, buffers: make(chan []byte, 2*n), workers: make(chan struct{}, n)}
	for range cap(h.buffers) {
		h.buffers <- nil
	}
	return h
}

// add reads the file p to its end. The result follows when wait returns.
func (h *hashing) add(ctx context.Context, p string) *hashed {
	out := &hashed{}
	if ccfs.InCloud(p) {
		out.err = ccfs.ErrInCloud
		return out
	}
	f, err := os.Open(p)
	if err != nil {
		out.err = err
		return out
	}
	defer f.Close()
	chunks := make(chan []byte, cap(h.buffers))
	var rerr error
	h.workers <- struct{}{}
	h.wg.Go(func() {
		sum := h.algo.Maker()
		for c := range chunks {
			sum.Write(c)
			h.buffers <- c[:cap(c)]
		}
		if out.err = rerr; rerr == nil {
			out.sum = hex.EncodeToString(sum.Sum(nil))
		}
		<-h.workers
	})
	defer close(chunks)
	for {
		buf := <-h.buffers
		if buf == nil {
			buf = make([]byte, jobs.Chunk)
		}
		n, err := f.Read(buf)
		chunks <- buf[:n]
		if n > 0 {
			if rerr = h.run.Transfer(ctx, n); rerr != nil {
				return out
			}
		}
		if errors.Is(err, io.EOF) {
			return out
		}
		if err != nil {
			rerr = err
			return out
		}
	}
}

func (h *hashing) wait() { h.wg.Wait() }
