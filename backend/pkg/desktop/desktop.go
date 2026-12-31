//go:build desktop

package desktop

import (
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
)

// Options is how the desktop app runs the server.
type Options struct {
	// Key is the secret the window proves itself with. Only a request that
	// carries it in its cookie reaches the server.
	Key string
	// Port is the loopback port the server listens on.
	Port int
	// Home is the folder the panels open when nobody picked one, a path on
	// disk.
	Home string
	// SystemFrame says the window manager draws the main window's title bar,
	// so the page leaves its own out.
	SystemFrame bool
}

var (
	mu   sync.RWMutex
	app  App
	opts Options
)

// Use connects the server to the desktop app before the server starts.
func Use(a App, o Options) {
	mu.Lock()
	defer mu.Unlock()
	app, opts = a, o
}

// Current returns the desktop app, or nil in the container.
func Current() App {
	mu.RLock()
	defer mu.RUnlock()
	return app
}

// Active reports whether the server runs inside the desktop app.
func Active() bool { return Current() != nil }

// Home returns the folder the panels open in the desktop app, or "".
func Home() string {
	mu.RLock()
	defer mu.RUnlock()
	return opts.Home
}

// SystemFrame reports whether the window manager draws the main window's
// title bar.
func SystemFrame() bool {
	mu.RLock()
	defer mu.RUnlock()
	return opts.SystemFrame
}

// CookieName holds the key in the window.
const CookieName = "cc_desktop"

// MCPPath is the endpoint of the MCP server. An assistant has no window and
// no cookie; it brings a key of its own, which the endpoint checks.
const MCPPath = "/mcp"

// EnterPath is where a window starts: it trades the key in the query for the
// cookie and goes on to the interface, with the folders to open, if any, or
// to the view the window shows, such as the quick look.
const EnterPath = "/desktop/enter"

// Guard lets through only what the window sends. The server listens on
// loopback, where every program on the computer and every web page in a
// browser could reach it. The Host check stops a page that rebinds its own
// name to 127.0.0.1, the SameSite cookie stops one that posts a form here,
// and the key keeps out other programs.
func Guard(next http.Handler) http.Handler {
	mu.RLock()
	key, port := opts.Key, opts.Port
	mu.RUnlock()
	if key == "" {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !loopbackHost(r.Host, port) {
			http.Error(w, "this address is for the CannonCommander window", http.StatusMisdirectedRequest)
			return
		}
		if r.URL.Path == MCPPath {
			next.ServeHTTP(w, r)
			return
		}
		if r.URL.Path == EnterPath {
			if !same(r.URL.Query().Get("key"), key) {
				http.Error(w, "this address is for the CannonCommander window", http.StatusForbidden)
				return
			}
			http.SetCookie(w, &http.Cookie{
				Name: CookieName, Value: key, Path: "/",
				HttpOnly: true, SameSite: http.SameSiteStrictMode,
			})
			on := url.Values{}
			for _, name := range []string{"open", "view"} {
				if v := r.URL.Query().Get(name); v != "" {
					on.Set(name, v)
				}
			}
			to := "/"
			if len(on) > 0 {
				to += "?" + on.Encode()
			}
			enter(w, to)
			return
		}
		c, err := r.Cookie(CookieName)
		if err != nil || !same(c.Value, key) {
			http.Error(w, "this address is for the CannonCommander window", http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// enter sends the window on to the interface from a page of this server.
// A redirect would keep the navigation the app started from its splash page,
// another site, and the browser would leave the SameSite cookie out of it and
// out of every reload after.
func enter(w http.ResponseWriter, to string) {
	js, _ := json.Marshal(to)
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	fmt.Fprintf(w, "<!doctype html><script>location.replace(%s)</script>", js)
}

func same(a, b string) bool {
	return subtle.ConstantTimeCompare([]byte(a), []byte(b)) == 1
}

// loopbackHost reports whether host names this server by a loopback address
// or by localhost, with its port.
func loopbackHost(host string, port int) bool {
	name, p, err := net.SplitHostPort(host)
	if err != nil || p != strconv.Itoa(port) {
		return false
	}
	if strings.EqualFold(name, "localhost") {
		return true
	}
	ip := net.ParseIP(name)
	return ip != nil && ip.IsLoopback()
}
