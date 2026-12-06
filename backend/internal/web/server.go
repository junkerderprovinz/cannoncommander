package web

import (
	"context"
	"crypto/tls"
	"embed"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"strings"
	"time"

	_ "net/http/pprof"

	"github.com/coreos/go-systemd/v22/activation"
	"github.com/gtsteffaniak/go-logger/logger"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/adapters/fs/fileutils"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/events"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/state"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/desktop"
	"github.com/junkerderprovinz/cannoncommander/backend/pkg/settings"
)

var (
	assetFs fs.FS
)

// Embed the files in the frontend/dist directory
//
//go:embed embed/*
var assets embed.FS

// GetEmbeddedAssets returns the embedded assets filesystem
func GetEmbeddedAssets() embed.FS {
	return assets
}

// StartHttp starts the HTTP server and blocks until ctx is cancelled. It
// calls listening once the API is set up and the server opens its port.
func StartHttp(ctx context.Context, shutdownComplete chan struct{}, listening func()) {
	if settings.Env.IsDevMode {
		go func() {
			if err := http.ListenAndServe("localhost:6060", nil); err != nil {
				logger.Fatalf("pprof server error: %v", err)
			}
		}()
	}

	assetFs = fileutils.GetAssetFS()
	if assetFs == nil {
		logger.Fatal("Asset filesystem not initialized. Call fileutils.InitAssetFS first.")
	}

	router := http.NewServeMux()
	configureHTTPRouter(router)
	guard, err := mountAPIv1(ctx, router)
	if err != nil {
		logger.Fatalf("Could not set up /api/v1: %v", err)
	}

	srv := &http.Server{
		Addr:        settings.HTTPListenAddr(settings.Config.Http.ListenAddress, settings.Config.Http.Port),
		Handler:     desktop.Guard(muxWithMiddleware(securityHeaders(crossOrigin(guard(router))))),
		ConnContext: settings.AttachConnContext,
	}
	limitSlowClients(srv)
	listening()
	listenAddress := settings.Config.Http.ListenAddress
	go func() {
		var listener net.Listener
		var err error

		if settings.Config.Http.Socket != "" {
			if err = os.Remove(settings.Config.Http.Socket); err != nil && !os.IsNotExist(err) {
				logger.Fatalf("Could not remove existing socket: %v", err)
			}
			listener, err = settings.ListenUnixFilesystem(settings.Config.Http.Socket)
			if err != nil {
				logger.Fatalf("Could not listen on unix socket: %v", err)
			}
			logger.Infof("Running at               : unix://%s%s", settings.Config.Http.Socket, settings.Config.Http.BaseURL)
		} else if settings.Config.Http.TLSCert != "" && settings.Config.Http.TLSKey != "" {
			cer, err := tls.LoadX509KeyPair(settings.Config.Http.TLSCert, settings.Config.Http.TLSKey)
			if err != nil {
				logger.Fatalf("Could not load certificate: %v", err)
			}
			tlsConfig := &tls.Config{
				MinVersion:   tls.VersionTLS12,
				Certificates: []tls.Certificate{cer},
			}
			scheme := "https"
			port := ""
			if settings.Config.Http.Port != 443 {
				port = fmt.Sprintf(":%d", settings.Config.Http.Port)
			}
			fullURL := fmt.Sprintf("%s://%s%s%s", scheme, listenAddress, port, settings.Config.Http.BaseURL)
			logger.Infof("Running at               : %s", fullURL)

			socketActivationListeners, err := activation.TLSListeners(tlsConfig)
			if err == nil && len(socketActivationListeners) > 0 {
				listener = socketActivationListeners[0]
				logger.Debug("Socket activation detected. Listening address is being controlled by systemd.")
			} else if err != nil {
				logger.Debugf("Socket activation failed: %v", err)
			}
			if listener == nil {
				listener, err = tls.Listen("tcp", srv.Addr, tlsConfig)
				if err != nil {
					logger.Fatalf("Could not start TLS server: %v", err)
				}
			}
		} else {
			scheme := "http"
			port := ""
			if settings.Config.Http.Port != 80 {
				port = fmt.Sprintf(":%d", settings.Config.Http.Port)
			}
			fullURL := fmt.Sprintf("%s://%s%s%s", scheme, listenAddress, port, settings.Config.Http.BaseURL)
			logger.Infof("Running at               : %s", fullURL)

			socketActivationListeners, err := activation.Listeners()
			if err == nil && len(socketActivationListeners) > 0 {
				listener = socketActivationListeners[0]
				logger.Debug("Socket activation detected. Listening address is being controlled by systemd.")
			} else if err != nil {
				logger.Debugf("Socket activation failed: %v", err)
			}
			if listener == nil {
				addr := srv.Addr
				if addr == "" {
					addr = ":http"
				}
				listener, err = net.Listen("tcp", addr)
				if err != nil {
					logger.Fatalf("Server error: %v", err)
				}
			}
		}

		if err := srv.Serve(listener); err != nil && err != http.ErrServerClosed {
			logger.Fatalf("Server error: %v", err)
		}
	}()

	<-ctx.Done()
	logger.Info("Shutting down HTTP server...")
	events.Shutdown()
	eventHub.Close()

	if err := state.Close(); err != nil {
		logger.Errorf("Failed to close state management: %v", err)
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Errorf("HTTP server forced to shut down: %v", err)
	} else {
		logger.Info("HTTP server shut down gracefully.")
	}

	if settings.Config.Http.Socket != "" {
		if err := os.Remove(settings.Config.Http.Socket); err != nil && !os.IsNotExist(err) {
			logger.Debugf("Could not remove unix socket: %v", err)
		}
	}

	close(shutdownComplete)
}

// crossOrigin refuses writes a browser sends from another origin. SameSite
// cookies do not stop them, because another app on this address at another
// port is the same site. A plain LAN address gets no Sec-Fetch-Site, so there
// Origin is compared with the host the browser asked for, and callers without
// browser headers, such as a document server, pass.
func crossOrigin(next http.Handler) http.Handler {
	guard := originGuard()
	// The sign-in holds its own writes to stricter rules and answers in its
	// contract.
	signIn := settings.Config.Http.BaseURL + "api/signin/v1/"
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, signIn) {
			next.ServeHTTP(w, r)
			return
		}
		seen := r.WithContext(r.Context())
		seen.Host = requestHost(r)
		if err := guard.Check(seen); err != nil {
			http.Error(w, err.Error(), http.StatusForbidden)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// originGuard trusts the server's own origin and its external address.
func originGuard() *http.CrossOriginProtection {
	guard := http.NewCrossOriginProtection()
	if origin := cspOriginFromURL(settings.Config.Http.ExternalUrl); origin != "" {
		if err := guard.AddTrustedOrigin(origin); err != nil {
			logger.Errorf("external address %s: %v", origin, err)
		}
	}
	return guard
}

// sameOrigin holds r to the rules crossOrigin applies to writes. A WebSocket
// opens with a GET, which those rules let pass, though it can write as well.
func sameOrigin(guard *http.CrossOriginProtection, r *http.Request) error {
	seen := r.WithContext(r.Context())
	seen.Method = http.MethodPost
	seen.Host = requestHost(r)
	return guard.Check(seen)
}

// securityHeaders sets what every response needs unless its handler knows
// better: a handler's own policy replaces this one, so each of them carries
// frame-ancestors itself. HSTS is left to the proxy that terminates TLS.
func securityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "same-origin")
		h.Set("Content-Security-Policy", "frame-ancestors 'self'")
		next.ServeHTTP(w, r)
	})
}

// limitSlowClients ends connections that dawdle over their headers or sit idle.
// The read and write timeouts stay unset, because uploads, downloads and event
// streams run as long as they need.
func limitSlowClients(srv *http.Server) {
	srv.ReadHeaderTimeout = 20 * time.Second
	srv.IdleTimeout = 2 * time.Minute
}
