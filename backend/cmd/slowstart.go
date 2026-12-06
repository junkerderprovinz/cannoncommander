package cmd

import (
	"runtime/pprof"
	"strings"
	"time"
)

// watchStart hands report the stack of every goroutine if stop is not
// called within d. A slow start on someone's machine cannot be repeated at
// will, so the log has to say where it waited the one time it happened.
func watchStart(d time.Duration, report func(string)) (stop func()) {
	t := time.AfterFunc(d, func() {
		var b strings.Builder
		_ = pprof.Lookup("goroutine").WriteTo(&b, 1)
		report(b.String())
	})
	return func() { t.Stop() }
}
