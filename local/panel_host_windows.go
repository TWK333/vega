//go:build windows

package main

// Windows 桌面窗口宿主：使用系统原生标题栏、任务栏与缩放，内置 WebView2 加载本地打包的 Vega Web 界面。

import (
	"fmt"
	"runtime"
	"sync"
	"syscall"
	"unsafe"

	"github.com/jchv/go-webview2/pkg/edge"
	"golang.org/x/sys/windows"
)

const (
	butterflyPanelClass = "VegaDesktopWindow"
	panelShowMsg        = 0x8000 + 1 // WM_APP + 1
	panelShutdownMsg    = 0x8000 + 2 // WM_APP + 2
)

var (
	procPanelLoadIcon     = panelUser32.NewProc("LoadIconW")
	procPanelZoomed       = panelUser32.NewProc("IsZoomed")
	procPanelIconic       = panelUser32.NewProc("IsIconic")
	procPanelVisible      = panelUser32.NewProc("IsWindowVisible")
	procPanelDwmAttribute = windows.NewLazySystemDLL("dwmapi.dll").NewProc("DwmSetWindowAttribute")
)

// panelWindowMessage only accepts theme and navigation sync messages from the local WebView.
func panelWindowMessage(text string) {
	hwnd := panelHostWindow()
	switch text {
	case "vega-window:app-ready":
		panelCurrentURL = "http://" + localAddress + "/"
		panelLoaded = true
	case "vega-window:settings-open":
		panelCurrentURL = "http://" + localAddress + "/config/"
		panelLoaded = true
	case "vega-window:theme-dark", "vega-window:theme-light":
		dark := int32(0)
		color := edge.COREWEBVIEW2_COLOR{A: 255, R: 255, G: 255, B: 255}
		if text == "vega-window:theme-dark" {
			dark = 1
			color = edge.COREWEBVIEW2_COLOR{A: 255, R: 14, G: 18, B: 32}
		}
		if hwnd != 0 {
			_, _, _ = procPanelDwmAttribute.Call(uintptr(hwnd), 20, uintptr(unsafe.Pointer(&dark)), 4)
		}
		if browser := panelHostBrowser(); browser != nil {
			if controller := browser.GetController().GetICoreWebView2Controller2(); controller != nil {
				_ = controller.PutDefaultBackgroundColor(color)
			}
		}
	}
}

var panelHost struct {
	sync.Mutex
	hwnd    windows.Handle
	browser *edge.Chromium
	pending bool // A tray request arrived while WebView2 was starting.
}

// panelCurrentURL WebView2 当前加载的页面（翻页前比对，避免每次点开都重载）。
var (
	panelCurrentURL string
	panelLoaded     bool
)

// panelMinMaxInfo 是 MINMAXINFO 的布局：五个 POINT，只有 MinTrackSize 用得上。
type panelMinMaxInfo struct {
	Reserved, MaxSize, MaxPosition, MinTrackSize, MaxTrackSize appuseWinPoint
}

func panelHostWindow() windows.Handle {
	panelHost.Lock()
	defer panelHost.Unlock()
	return panelHost.hwnd
}

func panelHostBrowser() *edge.Chromium {
	panelHost.Lock()
	defer panelHost.Unlock()
	return panelHost.browser
}

func panelDPI(hwnd windows.Handle) uint32 {
	if dpi, _, _ := procPanelDpi.Call(uintptr(hwnd)); dpi != 0 {
		return uint32(dpi)
	}
	return butterflyDPI()
}

// Keep WebView2's last usable bounds while the native window is minimized or hidden.
func panelSyncWebView(hwnd windows.Handle, browser *edge.Chromium, minimized bool) error {
	shown, _, _ := procPanelVisible.Call(uintptr(hwnd))
	iconic, _, _ := procPanelIconic.Call(uintptr(hwnd))
	var rect appuseWinRect
	ok, _, _ := procChipClientRect.Call(uintptr(hwnd), uintptr(unsafe.Pointer(&rect)))
	visible := !minimized && iconic == 0 && shown != 0 && ok != 0 && rect.Right > rect.Left && rect.Bottom > rect.Top
	if visible {
		browser.Resize()
		_ = browser.NotifyParentWindowPositionChanged()
		return browser.Show()
	}
	return browser.Hide()
}

func panelHostWndProc(hwnd windows.Handle, message uint32, wparam, lparam uintptr) uintptr {
	switch message {
	case 0x0003: // WM_MOVE
		if browser := panelHostBrowser(); browser != nil {
			_ = browser.NotifyParentWindowPositionChanged()
		}
	case 0x02E0: // WM_DPICHANGED
		if lparam != 0 {
			r := *(**appuseWinRect)(unsafe.Pointer(&lparam))
			_, _, _ = procPanelPlace.Call(uintptr(hwnd), 0, uintptr(r.Left), uintptr(r.Top), uintptr(r.Right-r.Left), uintptr(r.Bottom-r.Top), 0x0004|0x0010)
		}
		return 0
	case 0x0005: // WM_SIZE (including restore from the taskbar)
		if browser := panelHostBrowser(); browser != nil {
			_ = panelSyncWebView(hwnd, browser, wparam == 1) // SIZE_MINIMIZED
		}
		return 0
	case 0x0014: // WM_ERASEBKGND：别用系统背景刷，省得闪白
		return 1
	case 0x0232: // WM_EXITSIZEMOVE：用户拖完/缩放完，把大小位置记下来
		if zoomed, _, _ := procPanelZoomed.Call(uintptr(hwnd)); zoomed == 0 {
			savePanelGeometry(butterflyPanelDataDir(), hwnd)
		}
		return 0
	case 0x0024: // WM_GETMINMAXINFO
		if lparam != 0 {
			info := *(**panelMinMaxInfo)(unsafe.Pointer(&lparam))
			dpi := panelDPI(hwnd)
			info.MinTrackSize = appuseWinPoint{X: butterflyScale(butterflyPanelMinWidth, dpi), Y: butterflyScale(butterflyPanelMinHeight, dpi)}
		}
		return 0
	case panelShowMsg:
		browser := panelHostBrowser()
		if browser == nil {
			panelHost.Lock()
			panelHost.pending = true
			panelHost.Unlock()
			return 0
		}
		panelNavigate(hwnd)
		command := uintptr(5) // SW_SHOW (keep current geometry and maximized state)
		if minimized, _, _ := procPanelIconic.Call(uintptr(hwnd)); minimized != 0 {
			command = 9 // SW_RESTORE
		}
		_, _, _ = procPanelShow.Call(uintptr(hwnd), command)
		_ = panelSyncWebView(hwnd, browser, false)
		panelClaimForeground(hwnd)
		return 0
	case 0x0010: // WM_CLOSE: keep the client and its web UI alive in the tray.
		_, _, _ = procPanelShow.Call(uintptr(hwnd), 0) // SW_HIDE
		if browser := panelHostBrowser(); browser != nil {
			_ = panelSyncWebView(hwnd, browser, false)
		}
		return 0
	case panelShutdownMsg:
		_, _, _ = procChipDestroy.Call(uintptr(hwnd))
		return 0
	case 0x0002: // WM_DESTROY
		_, _, _ = procPanelQuit.Call(0)
		return 0
	}
	result, _, _ := procChipDefProc.Call(uintptr(hwnd), uintptr(message), wparam, lparam)
	return result
}

func panelCreateWindow(class chipWindowClass, x, y, width, height int32) (uintptr, error) {
	const (
		wsOverlapped = 0x00CF0000 // WS_OVERLAPPEDWINDOW
		wsClip       = 0x02000000 // WS_CLIPCHILDREN
		exApp        = 0x00040000 // WS_EX_APPWINDOW, a normal taskbar button
	)
	hwnd, _, last := procChipCreate.Call(
		exApp,
		uintptr(unsafe.Pointer(class.ClassName)),
		uintptr(unsafe.Pointer(butterflyUTF16(butterflyPanelTitle))),
		wsOverlapped|wsClip,
		uintptr(uint32(x)), uintptr(uint32(y)),
		uintptr(width), uintptr(height),
		0, 0, uintptr(class.Instance), 0)
	return hwnd, last
}

func panelEmbedWebView(chromium *edge.Chromium, hwnd uintptr) (ok bool, recovered any) {
	defer func() {
		if r := recover(); r != nil {
			ok = false
			recovered = r
		}
	}()
	return chromium.Embed(hwnd), nil
}

// panelHostStart 建窗 + 嵌 WebView2 + 载入页面，然后进入消息循环（阻塞到窗口销毁）。
func panelHostStart(url string) bool {
	runtime.LockOSThread()
	instance, _, _ := procButterflyModule.Call(0)
	procedure := syscall.NewCallback(panelHostWndProc)
	icon, _, _ := procPanelLoadIcon.Call(instance, 101) // vega-local.rc
	if icon == 0 {
		icon, _, _ = procPanelLoadIcon.Call(0, 32512) // IDI_APPLICATION
	}
	class := chipWindowClass{
		Procedure: procedure,
		Instance:  windows.Handle(instance),
		ClassName: butterflyUTF16(butterflyPanelClass),
		Icon:      windows.Handle(icon),
		IconSmall: windows.Handle(icon),
	}
	class.Size = uint32(unsafe.Sizeof(class))
	if atom, _, last := procChipRegister.Call(uintptr(unsafe.Pointer(&class))); atom == 0 {
		panelLog("注册面板窗口类失败：%v", last)
		return false
	}
	x, y, width, height := panelInitialFrame()
	panelCurrentURL = url
	panelLoaded = false
	hwnd, last := panelCreateWindow(class, x, y, width, height)
	if hwnd == 0 {
		panelLog("建面板窗口失败：%v", last)
		return false
	}
	panelHost.Lock()
	panelHost.hwnd = windows.Handle(hwnd)
	panelHost.Unlock()
	_, _, _ = procPanelShow.Call(hwnd, 5) // SW_SHOW: the parent must be visible before WebView2 embeds
	dpi := panelDPI(windows.Handle(hwnd))
	chromium := edge.NewChromium()
	chromium.DataPath = butterflyPanelDataDir() + `\webview`
	chromium.MessageCallback = panelWindowMessage
	if ok, recovered := panelEmbedWebView(chromium, hwnd); !ok {
		if recovered != nil {
			panelLog("WebView2 初始化异常：%v", recovered)
		} else {
			panelLog("WebView2 初始化失败")
		}
		_, _, _ = procChipDestroy.Call(hwnd)
		return false
	}
	panelHost.Lock()
	panelHost.browser = chromium
	panelHost.Unlock()
	if c := chromium.GetController(); c != nil {
		if c2 := c.GetICoreWebView2Controller2(); c2 != nil {
			_ = c2.PutDefaultBackgroundColor(edge.COREWEBVIEW2_COLOR{A: 255, R: 255, G: 255, B: 255})
		}
	}
	chromium.Init(fmt.Sprintf("window.vegaPanelDpiScale=%g", float64(dpi)/96))
	if err := panelSyncWebView(windows.Handle(hwnd), chromium, false); err != nil {
		panelLog("显示 WebView2 失败：%v", err)
		_, _, _ = procChipDestroy.Call(hwnd)
		return false
	}
	chromium.Navigate(url)
	panelHost.Lock()
	pending := panelHost.pending
	panelHost.pending = false
	panelHost.Unlock()
	if pending {
		panelNavigate(windows.Handle(hwnd))
	}
	panelClaimForeground(windows.Handle(hwnd))
	var message chipMsg
	for {
		result, _, _ := procChipGetMsg.Call(uintptr(unsafe.Pointer(&message)), 0, 0, 0)
		if int32(result) <= 0 {
			return true
		}
		_, _, _ = procChipTranslate.Call(uintptr(unsafe.Pointer(&message)))
		_, _, _ = procChipDispatch.Call(uintptr(unsafe.Pointer(&message)))
	}
}
