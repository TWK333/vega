package main

// 原生设备聊天接口通道与旧路径重定向：桌面窗口现在直接加载内置打包的 Vega Web 界面，
// 此处保留 /assistant/<token>/api/* 设备凭据通道与 /assistant/<token>/ → / 的跳转。

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"time"
)

func (a *Agent) assistantMount(mux *http.ServeMux) {
	base := a.assistantPath()
	mux.HandleFunc(base, func(w http.ResponseWriter, r *http.Request) {
		path := strings.TrimPrefix(r.URL.Path, base)
		switch {
		case strings.HasPrefix(path, "api/"):
			a.assistantAPI(w, r, strings.TrimPrefix(path, "api/"))
		case path == "" && (r.Method == http.MethodGet || r.Method == http.MethodHead):
			http.Redirect(w, r, "/", http.StatusFound)
		default:
			http.NotFound(w, r)
		}
	})
}

// assistantPath 面板兼容接口在本地服务器上的路径前缀。
func (a *Agent) assistantPath() string {
	return "/assistant/" + a.configToken + "/"
}

// assistantBase 本地内置 Web 界面首页地址。
func (a *Agent) assistantBase() string {
	return "http://" + localAddress + "/"
}

// assistantAPI 只开放现有设备通道的操作，不代理网站登录、OAuth 或任意 URL。
func (a *Agent) assistantAPI(w http.ResponseWriter, r *http.Request, op string) {
	if r.Method != http.MethodPost {
		http.Error(w, "POST required", http.StatusMethodNotAllowed)
		return
	}
	if origin := r.Header.Get("Origin"); origin != "" && origin != "http://"+localAddress {
		http.Error(w, "cross-origin request denied", http.StatusForbidden)
		return
	}
	switch op {
	case "close":
		butterflyPanelPark()
		assistantReply(w, http.StatusOK, map[string]any{"ok": true})
		return
	case "authorize":
		if r.Header.Get("Origin") != "http://"+localAddress {
			http.Error(w, "local browser origin required", http.StatusForbidden)
			return
		}
		a.mu.Lock()
		address := a.deviceAuthURL
		a.mu.Unlock()
		if address == "" {
			assistantReply(w, http.StatusConflict, map[string]string{"error": "暂无待确认的站点授权。请检查「连接授权」中的站点状态；若授权已失效，请退出并重新启动客户端。"})
			return
		}
		openDeviceAuthorization(address)
		assistantReply(w, http.StatusOK, map[string]bool{"ok": true})
		return
	case "metadata", "threads", "messages", "send", "read", "control", "file":
	default:
		http.NotFound(w, r)
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, (1<<20)+1))
	if err != nil || len(body) > 1<<20 {
		http.Error(w, "invalid request body", http.StatusBadRequest)
		return
	}
	site, token, ok := a.assistantCredential()
	if !ok {
		assistantReply(w, http.StatusConflict, map[string]any{"error": "客户端尚未授权，请在托盘「设置」中完成本站授权"})
		return
	}
	if op == "metadata" {
		assistantReply(w, http.StatusOK, map[string]string{"id": site.UserID, "name": "Vega"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, site.Origin+"/api/local-agent/chat/"+op, bytes.NewReader(body))
	if err != nil {
		assistantReply(w, http.StatusBadGateway, map[string]any{"error": err.Error()})
		return
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	response, err := client.Do(req)
	if err != nil {
		assistantReply(w, http.StatusBadGateway, map[string]any{"error": "连不上站点，请检查网络和站点地址"})
		return
	}
	defer response.Body.Close()
	if response.StatusCode >= 300 && response.StatusCode < 400 {
		assistantReply(w, http.StatusBadGateway, map[string]any{"error": "站点地址发生跳转，请从当前站点重新下载安装包"})
		return
	}
	limit := int64(8 << 20)
	if op == "file" || op == "messages" {
		limit = 48 << 20 // 25MiB binary plus base64, or a page of full step outputs
	}
	data, err := io.ReadAll(io.LimitReader(response.Body, limit+1))
	if err != nil || int64(len(data)) > limit {
		assistantReply(w, http.StatusBadGateway, map[string]any{"error": "站点返回的内容无法完整读取"})
		return
	}
	if response.StatusCode == http.StatusUnauthorized || response.StatusCode == http.StatusForbidden {
		assistantReply(w, response.StatusCode, map[string]any{"error": "站点拒绝此请求，请检查客户端授权和账号权限"})
		return
	}
	if response.StatusCode == http.StatusNotFound {
		// 老版本服务端没有这几个接口（还得要网站 cookie）：给页面一句能看懂的话。
		assistantReply(w, http.StatusConflict, map[string]any{"error": "服务端还没有更新到支持桌面对话的版本（缺少 /api/local-agent/chat）"})
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(response.StatusCode)
	if len(data) == 0 {
		_, _ = w.Write([]byte("{}"))
		return
	}
	_, _ = w.Write(data)
}

// assistantCredential 当前站点 + 它的设备凭据（DPAPI 解出来的原始 token）。
func (a *Agent) assistantCredential() (ServerCredential, string, bool) {
	a.mu.Lock()
	servers := append([]ServerCredential{}, a.config.Servers...)
	pinned := a.pinnedOrigin
	a.mu.Unlock()
	// 设备凭据只属于安装包指定的站点（含目录），不能回退到同主机的其它站点。
	for i := len(servers) - 1; i >= 0; i-- {
		saved := servers[i]
		if saved.Origin != pinned || !validSiteBase(saved.Origin) {
			continue
		}
		if token, err := unprotectToken(saved.Token); err == nil && token != "" {
			return saved, token, true
		}
	}
	return ServerCredential{}, "", false
}

// assistantReply 出错时也回 JSON，页面直接把 error 显示在聊天区。
func assistantReply(w http.ResponseWriter, status int, value any) {
	data, _ := json.Marshal(value)
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_, _ = w.Write(data)
}
