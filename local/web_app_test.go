package main

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestWebAppServesBundledUIAndSPAFallback(t *testing.T) {
	a := &Agent{configToken: "tok123", pinnedOrigin: "https://vega.example/sub"}
	mux := http.NewServeMux()
	a.assistantMount(mux)
	a.webAppMount(mux)

	for _, reqPath := range []string{"/", "/index.html", "/employees/e1/tasks/t1", "/groups/g1", "/settings/scenes"} {
		w := httptest.NewRecorder()
		r := httptest.NewRequest(http.MethodGet, "http://"+localAddress+reqPath, nil)
		mux.ServeHTTP(w, r)
		if w.Code != http.StatusOK {
			t.Fatalf("GET %s: got %d, want 200", reqPath, w.Code)
		}
		if ct := w.Header().Get("Content-Type"); !strings.Contains(ct, "text/html") {
			t.Fatalf("GET %s: unexpected content-type %q", reqPath, ct)
		}
		body := w.Body.String()
		if !strings.Contains(body, `id="app"`) || !strings.Contains(body, "__VEGA_LOCAL_CLIENT__") || !strings.Contains(body, `/config/tok123`) {
			t.Fatalf("GET %s: missing bundled web shell or client bootstrap", reqPath)
		}
	}

	// Legacy /assistant/<token>/ redirects to the root bundled web UI.
	w := httptest.NewRecorder()
	r := httptest.NewRequest(http.MethodGet, "http://"+localAddress+a.assistantPath(), nil)
	mux.ServeHTTP(w, r)
	if w.Code != http.StatusFound || w.Header().Get("Location") != "/" {
		t.Fatalf("GET %s: got %d location=%q, want 302 /", a.assistantPath(), w.Code, w.Header().Get("Location"))
	}

	// Cross-site navigation does not receive the local config token.
	w = httptest.NewRecorder()
	r = httptest.NewRequest(http.MethodGet, "http://"+localAddress+"/", nil)
	r.Header.Set("Sec-Fetch-Site", "cross-site")
	r.Header.Set("Sec-Fetch-Mode", "navigate")
	mux.ServeHTTP(w, r)
	if w.Code != http.StatusOK || strings.Contains(w.Body.String(), "tok123") {
		t.Fatalf("cross-site navigation must not leak configToken (status=%d)", w.Code)
	}

	// Bundled static avatar asset is served from embedded resources, without clients/ binaries.
	w = httptest.NewRecorder()
	r = httptest.NewRequest(http.MethodGet, "http://"+localAddress+"/avatars/zodiac/aries.webp", nil)
	mux.ServeHTTP(w, r)
	if w.Code != http.StatusOK || w.Body.Len() == 0 {
		t.Fatalf("GET bundled avatar failed: status=%d len=%d", w.Code, w.Body.Len())
	}

	// Unknown non-SPA path returns 404.
	w = httptest.NewRecorder()
	r = httptest.NewRequest(http.MethodGet, "http://"+localAddress+"/does-not-exist.js", nil)
	mux.ServeHTTP(w, r)
	if w.Code != http.StatusNotFound {
		t.Fatalf("unknown asset got %d, want 404", w.Code)
	}

	// Non-loopback Host header (DNS rebinding) is rejected.
	w = httptest.NewRecorder()
	r = httptest.NewRequest(http.MethodGet, "http://evil.example/", nil)
	mux.ServeHTTP(w, r)
	if w.Code != http.StatusForbidden {
		t.Fatalf("non-loopback host got %d, want 403", w.Code)
	}
}

func TestWebProxyForwardsAPIRewritesCookiesAndStreamsSSE(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/vega/api/auth/login":
			if r.Header.Get("Sec-Fetch-Site") != "" {
				t.Errorf("Sec-Fetch-Site leaked upstream: %q", r.Header.Get("Sec-Fetch-Site"))
			}
			if !strings.HasPrefix(r.Header.Get("Origin"), "http://127.0.0.1:") {
				t.Errorf("Origin not rewritten to upstream origin: %q", r.Header.Get("Origin"))
			}
			http.SetCookie(w, &http.Cookie{
				Name:     "vega_session",
				Value:    "secret-session",
				Path:     "/vega",
				Domain:   "vega.example",
				MaxAge:   3600,
				HttpOnly: true,
				Secure:   true,
				SameSite: http.SameSiteStrictMode,
			})
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"ok":true}`))
		case "/vega/api/auth/logout":
			http.SetCookie(w, &http.Cookie{
				Name:     "vega_session",
				Value:    "",
				Path:     "/",
				MaxAge:   -1,
				HttpOnly: true,
				Secure:   true,
				SameSite: http.SameSiteStrictMode,
			})
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"ok":true}`))
		case "/vega/api/events":
			w.Header().Set("Content-Type", "text/event-stream")
			w.WriteHeader(http.StatusOK)
			flusher := w.(http.Flusher)
			_, _ = fmt.Fprint(w, "data: {\"type\":\"channel\",\"channel\":\"ch1\"}\n\n")
			flusher.Flush()
		case "/vega/preview/doc":
			if got := r.Header.Get("Cookie"); !strings.Contains(got, "vega_session=secret-session") {
				t.Errorf("Cookie not forwarded to /preview: %q", got)
			}
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte("<h1>preview</h1>"))
		default:
			http.NotFound(w, r)
		}
	}))
	defer upstream.Close()

	a := &Agent{configToken: "tok", pinnedOrigin: upstream.URL + "/vega"}
	mux := http.NewServeMux()
	a.webAppMount(mux)
	local := httptest.NewServer(mux)
	defer local.Close()

	// Cross-origin API calls are rejected before reaching upstream.
	badReq, _ := http.NewRequest(http.MethodPost, local.URL+"/api/auth/login", strings.NewReader(`{}`))
	badReq.Header.Set("Origin", "https://evil.test")
	badRes, err := http.DefaultClient.Do(badReq)
	if err != nil {
		t.Fatal(err)
	}
	badRes.Body.Close()
	if badRes.StatusCode != http.StatusForbidden {
		t.Fatalf("foreign origin got %d, want 403", badRes.StatusCode)
	}

	// Login proxies to /vega/api/auth/login and strips Secure/Domain on Set-Cookie for local HTTP.
	loginReq, _ := http.NewRequest(http.MethodPost, local.URL+"/api/auth/login", strings.NewReader(`{}`))
	loginReq.Header.Set("Origin", local.URL)
	loginReq.Header.Set("Sec-Fetch-Site", "same-origin")
	loginRes, err := http.DefaultClient.Do(loginReq)
	if err != nil {
		t.Fatal(err)
	}
	loginRes.Body.Close()
	if loginRes.StatusCode != http.StatusOK {
		t.Fatalf("login proxy got %d, want 200", loginRes.StatusCode)
	}
	cookies := loginRes.Cookies()
	if len(cookies) != 1 || cookies[0].Name != "vega_session" || cookies[0].Value != "secret-session" || cookies[0].Secure || cookies[0].Domain != "" || cookies[0].Path != "/" || !cookies[0].HttpOnly {
		t.Fatalf("unexpected rewritten Set-Cookie: %#v", cookies)
	}

	// Logout keeps Max-Age=0 without Secure.
	logoutReq, _ := http.NewRequest(http.MethodPost, local.URL+"/api/auth/logout", strings.NewReader(`{}`))
	logoutReq.Header.Set("Origin", local.URL)
	logoutRes, err := http.DefaultClient.Do(logoutReq)
	if err != nil {
		t.Fatal(err)
	}
	logoutRes.Body.Close()
	if sc := logoutRes.Header.Get("Set-Cookie"); !strings.Contains(sc, "Max-Age=0") || strings.Contains(sc, "Secure") {
		t.Fatalf("unexpected logout Set-Cookie: %q", sc)
	}

	// SSE stream flushes through proxy without buffering.
	sseRes, err := http.Get(local.URL + "/api/events?ticket=abc")
	if err != nil {
		t.Fatal(err)
	}
	sseBody, _ := io.ReadAll(sseRes.Body)
	sseRes.Body.Close()
	if sseRes.StatusCode != http.StatusOK || !strings.Contains(string(sseBody), `"channel":"ch1"`) {
		t.Fatalf("SSE proxy failed: status=%d body=%q", sseRes.StatusCode, string(sseBody))
	}

	// /preview/ forwards session cookie to upstream subpath.
	prevReq, _ := http.NewRequest(http.MethodGet, local.URL+"/preview/doc", nil)
	prevReq.Header.Set("Cookie", "vega_session=secret-session")
	prevRes, err := http.DefaultClient.Do(prevReq)
	if err != nil {
		t.Fatal(err)
	}
	prevBody, _ := io.ReadAll(prevRes.Body)
	prevRes.Body.Close()
	if prevRes.StatusCode != http.StatusOK || string(prevBody) != "<h1>preview</h1>" {
		t.Fatalf("/preview proxy failed: status=%d body=%q", prevRes.StatusCode, string(prevBody))
	}
}
