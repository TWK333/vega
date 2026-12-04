//go:build windows

package main

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

func TestPanelWindowUsesNativeCaption(t *testing.T) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	hwnd, err := panelCreateWindow(chipWindowClass{ClassName: butterflyUTF16("STATIC")}, 0, 0, 640, 480)
	if hwnd == 0 {
		t.Fatal(err)
	}
	defer procChipDestroy.Call(hwnd)
	const captionAndControls = 0x00CF0000 // WS_OVERLAPPEDWINDOW
	style, _, _ := procPanelStyle.Call(hwnd, ^uintptr(15))
	if style&captionAndControls != captionAndControls {
		t.Fatalf("window style %#x missing native overlapped window flags %#x", style, captionAndControls)
	}
}

func TestPanelWindowMessageTracksAppAndSettingsURLs(t *testing.T) {
	previous := panelCurrentURL
	previousLoaded := panelLoaded
	defer func() {
		panelCurrentURL = previous
		panelLoaded = previousLoaded
	}()
	panelCurrentURL = "http://" + localAddress + "/config/fixture"
	panelLoaded = false
	panelWindowMessage("vega-window:app-ready")
	if panelCurrentURL != "http://"+localAddress+"/" || !panelLoaded {
		t.Fatalf("app-ready did not reset panelCurrentURL/panelLoaded: got url=%q loaded=%v", panelCurrentURL, panelLoaded)
	}
	panelLoaded = false
	panelWindowMessage("vega-window:settings-open")
	if panelCurrentURL != "http://"+localAddress+"/config/" || !panelLoaded {
		t.Fatalf("settings-open did not mark config URL/loaded: got url=%q loaded=%v", panelCurrentURL, panelLoaded)
	}
}

func TestBubbleUsesIsolatedWebViewDataDir(t *testing.T) {
	panelDir := filepath.Join(butterflyPanelDataDir(), "webview")
	bubbleDir := butterflyBubbleDataDir()
	if strings.EqualFold(filepath.Clean(panelDir), filepath.Clean(bubbleDir)) {
		t.Fatalf("bubble WebView2 data dir %q must not collide with panel dir %q", bubbleDir, panelDir)
	}
	if filepath.Base(bubbleDir) != "webview-bubble" {
		t.Fatalf("unexpected bubble WebView2 data dir: %q", bubbleDir)
	}
}

func TestButterflyPanelEnvStripsWebViewArgsAndSetsParentPID(t *testing.T) {
	base := []string{
		"PATH=C:\\Windows",
		"webview2_additional_browser_arguments=--disable-features=CalculateNativeWinOcclusion",
		"VEGA_PANEL_PARENT_PID=111",
	}
	env := butterflyPanelEnv(base, 4242)
	var gotPID string
	for _, entry := range env {
		key, val, _ := strings.Cut(entry, "=")
		if strings.EqualFold(key, "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS") {
			t.Fatalf("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS leaked into panel env: %q", entry)
		}
		if key == panelParentPIDEnv {
			gotPID = val
		}
	}
	if gotPID != "4242" {
		t.Fatalf("expected %s=4242, got %q", panelParentPIDEnv, gotPID)
	}
}

func TestBubbleEmbedRecoversPanicAndRestoresEnv(t *testing.T) {
	const key = "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"
	prev, hadPrev := os.LookupEnv(key)
	defer func() {
		if hadPrev {
			_ = os.Setenv(key, prev)
		} else {
			_ = os.Unsetenv(key)
		}
	}()
	_ = os.Setenv(key, "--custom-sentinel")
	ok, recovered := bubbleEmbedWebView(nil, 0)
	if ok || recovered == nil {
		t.Fatalf("expected panic recovery on nil chromium, got ok=%v recovered=%v", ok, recovered)
	}
	if got := os.Getenv(key); got != "--custom-sentinel" {
		t.Fatalf("expected %s to be restored, got %q", key, got)
	}
}
