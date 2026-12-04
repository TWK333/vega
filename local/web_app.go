package main

// 本地内置 Web 界面与同源反代：将打包好的 Vega web 前端直接嵌入客户端二进制，
// 静态资源从本进程内存提供，/api、/preview、/ui-sandbox、/clients 转发到安装包固定的站点。

import (
	"bytes"
	"context"
	"embed"
	"encoding/json"
	"errors"
	"io/fs"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"path"
	"strings"
	"sync"
	"time"
)

//go:embed all:resources/web
var embeddedWebResources embed.FS

var (
	webAppAssets     fs.FS
	webAppIndexBytes []byte
)

func init() {
	sub, err := fs.Sub(embeddedWebResources, "resources/web")
	if err == nil {
		webAppAssets = sub
		webAppIndexBytes, _ = fs.ReadFile(sub, "index.html")
	}
}

var webSPARoots = map[string]bool{
	"employees":   true,
	"groups":      true,
	"chat":        true,
	"workspace":   true,
	"resources":   true,
	"usage":       true,
	"browser":     true,
	"experiences": true,
	"debug":       true,
	"settings":    true,
	"account":     true,
}

func isWebSPARoute(cleanPath string) bool {
	trimmed := strings.Trim(cleanPath, "/")
	if trimmed == "" {
		return true
	}
	parts := strings.Split(trimmed, "/")
	if !webSPARoots[parts[0]] {
		return false
	}
	last := parts[len(parts)-1]
	if dot := strings.LastIndexByte(last, '.'); dot >= 0 && dot < len(last)-1 {
		ext := last[dot+1:]
		allAlnum := true
		for i := 0; i < len(ext); i++ {
			c := ext[i]
			if !((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) {
				allAlnum = false
				break
			}
		}
		if allAlnum {
			return false
		}
	}
	return true
}

func isLoopbackRequestHost(host string) bool {
	if host == "" {
		return false
	}
	name := host
	if h, _, err := net.SplitHostPort(host); err == nil {
		name = h
	}
	return name == "127.0.0.1"
}

func isCrossSiteFetch(r *http.Request) bool {
	site := r.Header.Get("Sec-Fetch-Site")
	return site == "cross-site" || site == "same-site"
}

func validateLocalWebRequest(r *http.Request) (int, string) {
	if !isLoopbackRequestHost(r.Host) {
		return http.StatusForbidden, "Invalid host"
	}
	if origin := r.Header.Get("Origin"); origin != "" && origin != "http://"+r.Host {
		return http.StatusForbidden, "Cross-origin request denied"
	}
	if isCrossSiteFetch(r) {
		return http.StatusForbidden, "Cross-site request denied"
	}
	return 0, ""
}

func joinProxyPath(basePath, reqPath string) string {
	base := strings.TrimRight(basePath, "/")
	if base == "" {
		if strings.HasPrefix(reqPath, "/") {
			return reqPath
		}
		return "/" + reqPath
	}
	if strings.HasPrefix(reqPath, "/") {
		return base + reqPath
	}
	return base + "/" + reqPath
}

func rewriteLocalSetCookies(res *http.Response, targetPath string) {
	cookies := res.Cookies()
	if len(cookies) == 0 {
		return
	}
	trimmedBase := strings.TrimRight(targetPath, "/")
	res.Header.Del("Set-Cookie")
	for _, c := range cookies {
		c.Secure = false
		c.Domain = ""
		if c.SameSite == http.SameSiteNoneMode {
			c.SameSite = http.SameSiteLaxMode
		}
		if c.Path == "" || (trimmedBase != "" && (c.Path == trimmedBase || c.Path == trimmedBase+"/")) {
			c.Path = "/"
		}
		res.Header.Add("Set-Cookie", c.String())
	}
}

func rewriteLocalLocation(res *http.Response, pinnedOrigin string) {
	loc := res.Header.Get("Location")
	if loc == "" || pinnedOrigin == "" {
		return
	}
	if loc == pinnedOrigin {
		res.Header.Set("Location", "/")
		return
	}
	if rest, ok := strings.CutPrefix(loc, pinnedOrigin+"/"); ok {
		res.Header.Set("Location", "/"+rest)
	}
}

var webProxyTransportOnce sync.Once
var webProxyTransport *http.Transport

func sharedWebProxyTransport() *http.Transport {
	webProxyTransportOnce.Do(func() {
		webProxyTransport = &http.Transport{
			Proxy: http.ProxyFromEnvironment,
			DialContext: (&net.Dialer{
				Timeout:   15 * time.Second,
				KeepAlive: 30 * time.Second,
			}).DialContext,
			ForceAttemptHTTP2:     true,
			MaxIdleConns:          64,
			MaxIdleConnsPerHost:   32,
			IdleConnTimeout:       90 * time.Second,
			TLSHandshakeTimeout:   10 * time.Second,
			ExpectContinueTimeout: 1 * time.Second,
			DisableCompression:    true,
		}
	})
	return webProxyTransport
}

func (a *Agent) webAppMount(mux *http.ServeMux) {
	proxyHandler := a.newWebProxyHandler()
	for _, prefix := range []string{"/api/", "/preview/", "/ui-sandbox/", "/clients/"} {
		mux.HandleFunc(prefix, proxyHandler)
	}
	mux.HandleFunc("/", a.webStaticHandler)
}

func (a *Agent) webClientBootstrapHTML(includeSettings bool) []byte {
	html := webAppIndexBytes
	if len(html) == 0 {
		return nil
	}
	payload := map[string]string{
		"version": clientVersion,
		"origin":  a.pinnedOrigin,
	}
	if includeSettings && a.configToken != "" {
		payload["settingsUrl"] = "/config/" + a.configToken
	}
	encoded, err := json.Marshal(payload)
	if err != nil {
		return html
	}
	snippet := `<script>window.__VEGA_LOCAL_CLIENT__=` + string(encoded) + `;try{window.chrome&&window.chrome.webview&&window.chrome.webview.postMessage("vega-window:app-ready")}catch(e){}</script>`
	if idx := bytes.Index(html, []byte("</head>")); idx >= 0 {
		out := make([]byte, 0, len(html)+len(snippet))
		out = append(out, html[:idx]...)
		out = append(out, snippet...)
		out = append(out, html[idx:]...)
		return out
	}
	return append(append([]byte{}, html...), snippet...)
}

func (a *Agent) webStaticHandler(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !isLoopbackRequestHost(r.Host) {
		http.Error(w, "Invalid host", http.StatusForbidden)
		return
	}
	if isCrossSiteFetch(r) && r.Header.Get("Sec-Fetch-Mode") != "navigate" {
		http.Error(w, "Cross-site request denied", http.StatusForbidden)
		return
	}
	if webAppAssets == nil {
		http.Error(w, "Bundled web UI unavailable", http.StatusServiceUnavailable)
		return
	}

	cleanPath := path.Clean("/" + r.URL.Path)
	if cleanPath == "/" || cleanPath == "/index.html" || isWebSPARoute(cleanPath) {
		body := a.webClientBootstrapHTML(!isCrossSiteFetch(r))
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-cache")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "SAMEORIGIN")
		w.Header().Set("Referrer-Policy", "same-origin")
		w.WriteHeader(http.StatusOK)
		if r.Method == http.MethodGet {
			_, _ = w.Write(body)
		}
		return
	}

	rel := strings.TrimPrefix(cleanPath, "/")
	info, err := fs.Stat(webAppAssets, rel)
	if err != nil || info.IsDir() {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("X-Content-Type-Options", "nosniff")
	switch {
	case strings.HasPrefix(cleanPath, "/assets/"):
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	case strings.HasPrefix(cleanPath, "/avatars/"):
		w.Header().Set("Cache-Control", "public, max-age=86400")
	default:
		w.Header().Set("Cache-Control", "no-cache")
	}
	http.FileServerFS(webAppAssets).ServeHTTP(w, r)
}

func (a *Agent) newWebProxyHandler() http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if status, msg := validateLocalWebRequest(r); status != 0 {
			http.Error(w, msg, status)
			return
		}
		pinned := strings.TrimRight(a.pinnedOrigin, "/")
		target, err := url.Parse(pinned)
		if err != nil || target.Scheme == "" || target.Host == "" {
			assistantReply(w, http.StatusServiceUnavailable, map[string]string{"error": "客户端未配置有效的站点地址"})
			return
		}
		targetOrigin := target.Scheme + "://" + target.Host
		proxy := &httputil.ReverseProxy{
			Transport:     sharedWebProxyTransport(),
			FlushInterval: -1,
			Rewrite: func(pr *httputil.ProxyRequest) {
				out := pr.Out
				out.URL.Scheme = target.Scheme
				out.URL.Host = target.Host
				out.URL.Path = joinProxyPath(target.Path, pr.In.URL.Path)
				if pr.In.URL.RawPath != "" {
					out.URL.RawPath = joinProxyPath(target.EscapedPath(), pr.In.URL.RawPath)
				} else {
					out.URL.RawPath = ""
				}
				out.URL.RawQuery = pr.In.URL.RawQuery
				out.Host = target.Host
				if pr.In.Header.Get("Origin") != "" {
					out.Header.Set("Origin", targetOrigin)
				}
				if ref := pr.In.Header.Get("Referer"); ref != "" {
					if rest, ok := strings.CutPrefix(ref, "http://"+pr.In.Host); ok {
						out.Header.Set("Referer", pinned+rest)
					} else {
						out.Header.Del("Referer")
					}
				}
				out.Header.Del("Sec-Fetch-Site")
				out.Header.Del("Sec-Fetch-Mode")
				out.Header.Del("Sec-Fetch-Dest")
				out.Header.Del("Sec-Fetch-User")
			},
			ModifyResponse: func(res *http.Response) error {
				rewriteLocalSetCookies(res, target.Path)
				rewriteLocalLocation(res, pinned)
				return nil
			},
			ErrorHandler: func(rw http.ResponseWriter, req *http.Request, proxyErr error) {
				if errors.Is(proxyErr, context.Canceled) || req.Context().Err() != nil {
					return
				}
				if strings.HasPrefix(req.URL.Path, "/api/") {
					assistantReply(rw, http.StatusBadGateway, map[string]string{"error": "无法连接到站点，请检查网络和站点地址"})
					return
				}
				http.Error(rw, "无法连接到站点，请检查网络和站点地址", http.StatusBadGateway)
			},
		}
		proxy.ServeHTTP(w, r)
	}
}
