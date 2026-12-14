// Bingo Studio is an entirely local, dependency-free static web application.
package main

import (
	"bytes"
	"embed"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path"
	"strings"
	"time"
)

// Serves the built site (npm run build writes dist/ from web/, compiling TypeScript).
//go:embed dist/*
var embeddedWeb embed.FS

func listenAddress() string {
	if addr := strings.TrimSpace(os.Getenv("BINGO_ADDR")); addr != "" {
		return addr
	}
	return "127.0.0.1:8085"
}

func newServer(addr string, handler http.Handler) *http.Server {
	return &http.Server{
		Addr: addr, Handler: handler,
		ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second,
		WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second,
		MaxHeaderBytes: 1 << 20,
	}
}

func newHandler(files fs.FS) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		w.Header().Set("Cache-Control", "no-cache")
		fail := func(status int) {
			w.Header().Set("Content-Type", "text/plain; charset=utf-8")
			w.WriteHeader(status)
			if r.Method != http.MethodHead {
				_, _ = w.Write([]byte(http.StatusText(status) + "\n"))
			}
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			fail(http.StatusMethodNotAllowed)
			return
		}
		name := strings.TrimPrefix(r.URL.Path, "/")
		if name == "" {
			name = "index.html"
		}
		// Never expose directory listings, dotfiles, source tests, or traversal paths.
		if !fs.ValidPath(name) || strings.Contains(name, "\\") || strings.HasSuffix(name, ".test.js") {
			fail(http.StatusNotFound)
			return
		}
		for _, segment := range strings.Split(name, "/") {
			if strings.HasPrefix(segment, ".") {
				fail(http.StatusNotFound)
				return
			}
		}
		switch path.Ext(name) {
		case ".html", ".js", ".mjs", ".css", ".svg", ".png", ".ico", ".webp", ".woff2", ".txt", ".md":
		default:
			fail(http.StatusNotFound)
			return
		}
		data, err := fs.ReadFile(files, name)
		if err != nil {
			fail(http.StatusNotFound)
			return
		}
		switch path.Ext(name) {
		case ".js", ".mjs":
			w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		case ".css":
			w.Header().Set("Content-Type", "text/css; charset=utf-8")
		case ".html":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
		case ".svg":
			w.Header().Set("Content-Type", "image/svg+xml")
		}
		http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(data))
	})
}

func main() {
	files, err := fs.Sub(embeddedWeb, "dist")
	if err != nil {
		log.Fatal(err)
	}
	server := newServer(listenAddress(), newHandler(files))
	log.Printf("Bingo Studio listening at http://%s", server.Addr)
	if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
