//go:build windows

package main

import (
	"runtime"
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
	defer func() { panelCurrentURL = previous }()
	panelCurrentURL = "http://" + localAddress + "/config/fixture"
	panelWindowMessage("vega-window:app-ready")
	if panelCurrentURL != "http://"+localAddress+"/" {
		t.Fatalf("app-ready did not reset panelCurrentURL: got %q", panelCurrentURL)
	}
	panelWindowMessage("vega-window:settings-open")
	if panelCurrentURL != "http://"+localAddress+"/config/" {
		t.Fatalf("settings-open did not mark config URL: got %q", panelCurrentURL)
	}
}
