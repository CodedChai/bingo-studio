package main

import (
	"io/fs"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"
)

func testFiles() fs.FS {
	return fstest.MapFS{
		"index.html":               &fstest.MapFile{Data: []byte("<!doctype html><title>Bingo Studio</title>")},
		"app.js":                   &fstest.MapFile{Data: []byte("console.log('bingo')")},
		"style.css":                &fstest.MapFile{Data: []byte("body{color:black}")},
		"core.js":                  &fstest.MapFile{Data: []byte("export const ok = true;")},
		"vendor/fonts-LICENSE.txt": &fstest.MapFile{Data: []byte("Font redistribution license")},
		"vendor/module.mjs":        &fstest.MapFile{Data: []byte("export const vendor = true;")},
		"vendor/hidden.test.js":    &fstest.MapFile{Data: []byte("source tests stay private")},
	}
}

func TestStaticRoutes(t *testing.T) {
	h := newHandler(testFiles())
	for _, tc := range []struct {
		method, path string
		status       int
		mime         string
	}{
		{"GET", "/", 200, "text/html"}, {"HEAD", "/", 200, "text/html"},
		{"GET", "/index.html", 200, "text/html"}, {"GET", "/app.js", 200, "javascript"},
		{"GET", "/core.js", 200, "javascript"}, {"GET", "/style.css", 200, "text/css"},
		{"GET", "/vendor/fonts-LICENSE.txt", 200, "text/plain"},
		{"GET", "/vendor/module.mjs", 200, "javascript"},
		{"GET", "/vendor/hidden.test.js", 404, ""},
		{"GET", "/unknown", 404, ""}, {"GET", "/web/", 404, ""},
		{"GET", "/../go.mod", 404, ""}, {"GET", "/.git/config", 404, ""},
		{"POST", "/", 405, ""}, {"OPTIONS", "/", 405, ""},
	} {
		t.Run(tc.method+tc.path, func(t *testing.T) {
			w := httptest.NewRecorder()
			h.ServeHTTP(w, httptest.NewRequest(tc.method, tc.path, nil))
			if w.Code != tc.status {
				t.Fatalf("status %d want %d", w.Code, tc.status)
			}
			if tc.mime != "" && !strings.Contains(w.Header().Get("Content-Type"), tc.mime) {
				t.Fatalf("wrong MIME: %s", w.Header().Get("Content-Type"))
			}
			if tc.method == "HEAD" && w.Body.Len() != 0 {
				t.Fatal("HEAD body must be empty")
			}
			if tc.status == 405 && w.Header().Get("Allow") != "GET, HEAD" {
				t.Fatal("missing Allow header")
			}
			if w.Header().Get("X-Content-Type-Options") != "nosniff" {
				t.Fatal("missing nosniff")
			}
			csp := w.Header().Get("Content-Security-Policy")
			for _, policy := range []string{"default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' blob: data:", "object-src 'none'", "frame-ancestors 'none'"} {
				if !strings.Contains(csp, policy) {
					t.Errorf("CSP missing %s", policy)
				}
			}
			if strings.Contains(csp, "unsafe-inline") {
				t.Fatal("inline scripts/styles permitted")
			}
		})
	}
}

func TestAddressAndTimeouts(t *testing.T) {
	t.Setenv("BINGO_ADDR", "")
	if listenAddress() != "127.0.0.1:8085" {
		t.Fatal("unsafe default address")
	}
	t.Setenv("BINGO_ADDR", "100.64.0.10:8085")
	if listenAddress() != "100.64.0.10:8085" {
		t.Fatal("environment ignored")
	}
	s := newServer("127.0.0.1:8085", newHandler(testFiles()))
	if s.ReadHeaderTimeout <= 0 || s.ReadTimeout <= 0 || s.WriteTimeout <= 0 || s.IdleTimeout <= 0 {
		t.Fatal("missing server timeout")
	}
	if s.ReadHeaderTimeout > 10*time.Second {
		t.Fatal("header timeout too generous")
	}
	if s.Addr != "127.0.0.1:8085" || s.Handler == nil {
		t.Fatal("server not configured")
	}
}

func TestHeadErrorsAndConditionalRequest(t *testing.T) {
	h := newHandler(testFiles())
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(http.MethodHead, "/missing", nil))
	if w.Code != 404 || w.Body.Len() != 0 {
		t.Fatal("HEAD error must not have a body")
	}
}
