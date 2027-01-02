package archives

import (
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// rarWrongPassword is the exit status of rar for a wrong password.
const rarWrongPassword = 11

// output reads what a program unpacks to its standard output. Its end is
// io.EOF only when the program was content with the archive.
type output struct {
	cmd    *exec.Cmd
	r      *ahead
	stderr strings.Builder
	end    error
}

func startOutput(stdin *os.File, program string, args ...string) (*output, error) {
	o := &output{cmd: exec.Command(program, args...)}
	if stdin != nil {
		o.cmd.Stdin = stdin
	}
	o.cmd.Env = append(os.Environ(), "LC_ALL=C.UTF-8")
	o.cmd.Stderr = &o.stderr
	pipe, err := o.cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err := o.cmd.Start(); err != nil {
		return nil, err
	}
	o.r = startAhead(func() (io.ReadCloser, error) { return pipe, nil })
	return o, nil
}

func (o *output) Read(p []byte) (int, error) {
	if o.end != nil {
		return 0, o.end
	}
	n, err := o.r.Read(p)
	if err != nil {
		o.end = err
		if errors.Is(err, io.EOF) {
			o.end = o.verdict(o.cmd.Wait())
		}
	}
	if n > 0 {
		return n, nil
	}
	return 0, o.end
}

func (o *output) verdict(err error) error {
	if err == nil {
		return io.EOF
	}
	said := o.stderr.String()
	if o.cmd.ProcessState.ExitCode() == rarWrongPassword || strings.Contains(strings.ToLower(said), "wrong password") {
		return ErrPassword
	}
	return fmt.Errorf("%s failed: %s", filepath.Base(o.cmd.Path), lastLine(said))
}

// rest reads on to the end and returns what the program found wrong.
func (o *output) rest() error {
	_, err := io.Copy(io.Discard, o)
	return err
}

func (o *output) Close() {
	if o.end == nil {
		_ = o.cmd.Process.Kill()
		o.r.Close()
		_ = o.cmd.Wait()
		o.end = os.ErrClosed
	}
}

// member hands fn the next size bytes, the content of one file, and skips
// what fn leaves of them.
func (o *output) member(size int64, fn func(io.Reader) error) error {
	r := &io.LimitedReader{R: whole{o}, N: size}
	if err := fn(r); err != nil {
		return err
	}
	_, err := io.Copy(io.Discard, r)
	return err
}

// whole reports an output that ends inside a file as cut short.
type whole struct{ o *output }

func (w whole) Read(p []byte) (int, error) {
	n, err := w.o.Read(p)
	if errors.Is(err, io.EOF) {
		err = io.ErrUnexpectedEOF
	}
	return n, err
}
