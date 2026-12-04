//go:build darwin && cgo

package main

// macOS 桌面窗口宿主：使用系统原生 Cocoa 标题栏与 WKWebView，加载本地打包的 Vega Web 界面。

/*
#cgo CFLAGS: -x objective-c -fobjc-arc
#cgo LDFLAGS: -framework Cocoa -framework WebKit
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#include <stdlib.h>

extern void goVegaPanelMessage(char *msg);
extern void goVegaPanelGeometryChanged(int x, int y, int w, int h);
extern void goVegaPanelNavigationFinished(void);

static NSWindow *gPanelWindow = nil;
static WKWebView *gPanelWebView = nil;

static double vega_primary_screen_height(void) {
	NSArray<NSScreen *> *screens = [NSScreen screens];
	if ([screens count] > 0) {
		return [screens objectAtIndex:0].frame.size.height;
	}
	return 900.0;
}

static void vega_panel_save_geometry(void) {
	if (!gPanelWindow || [gPanelWindow isZoomed] || [gPanelWindow isMiniaturized]) {
		return;
	}
	NSRect frame = [gPanelWindow frame];
	double primaryH = vega_primary_screen_height();
	int topY = (int)llround(primaryH - (frame.origin.y + frame.size.height));
	goVegaPanelGeometryChanged((int)llround(frame.origin.x), topY, (int)llround(frame.size.width), (int)llround(frame.size.height));
}

@interface VegaPanelDelegate : NSObject <NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate>
@end

@implementation VegaPanelDelegate

- (void)userContentController:(WKUserContentController *)userContentController didReceiveScriptMessage:(WKScriptMessage *)message {
	if (![message.name isEqualToString:@"vega"]) {
		return;
	}
	NSString *body = nil;
	if ([message.body isKindOfClass:[NSString class]]) {
		body = (NSString *)message.body;
	} else if (message.body != nil) {
		body = [NSString stringWithFormat:@"%@", message.body];
	}
	if (body) {
		goVegaPanelMessage((char *)[body UTF8String]);
	}
}

- (BOOL)windowShouldClose:(NSWindow *)sender {
	[sender orderOut:nil];
	return NO;
}

- (void)windowDidMove:(NSNotification *)notification {
	vega_panel_save_geometry();
}

- (void)windowDidEndLiveResize:(NSNotification *)notification {
	vega_panel_save_geometry();
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
	goVegaPanelNavigationFinished();
}

static BOOL vega_is_local_url(NSURL *url) {
	if (!url) return NO;
	NSString *abs = [url absoluteString];
	if ([abs isEqualToString:@"about:blank"]) return YES;
	return [url.scheme isEqualToString:@"http"] && [url.host isEqualToString:@"127.0.0.1"];
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)navigationAction decisionHandler:(void (^)(WKNavigationActionPolicy))decisionHandler {
	NSURL *url = navigationAction.request.URL;
	if (vega_is_local_url(url)) {
		decisionHandler(WKNavigationActionPolicyAllow);
		return;
	}
	if ([url.scheme isEqualToString:@"http"] || [url.scheme isEqualToString:@"https"]) {
		[[NSWorkspace sharedWorkspace] openURL:url];
	}
	decisionHandler(WKNavigationActionPolicyCancel);
}

- (WKWebView *)webView:(WKWebView *)webView createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration forNavigationAction:(WKNavigationAction *)navigationAction windowFeatures:(WKWindowFeatures *)windowFeatures {
	NSURL *url = navigationAction.request.URL;
	if (vega_is_local_url(url)) {
		[webView loadRequest:navigationAction.request];
	} else if ([url.scheme isEqualToString:@"http"] || [url.scheme isEqualToString:@"https"]) {
		[[NSWorkspace sharedWorkspace] openURL:url];
	}
	return nil;
}

@end

static VegaPanelDelegate *gPanelDelegate = nil;

static void vega_panel_install_menu(void) {
	NSMenu *menubar = [[NSMenu alloc] init];
	NSMenuItem *appMenuItem = [[NSMenuItem alloc] init];
	[menubar addItem:appMenuItem];
	NSMenu *appMenu = [[NSMenu alloc] init];
	[appMenu addItemWithTitle:@"隐藏" action:@selector(hide:) keyEquivalent:@"h"];
	[appMenu addItemWithTitle:@"关闭窗口" action:@selector(performClose:) keyEquivalent:@"w"];
	[appMenuItem setSubmenu:appMenu];

	NSMenuItem *editMenuItem = [[NSMenuItem alloc] init];
	[menubar addItem:editMenuItem];
	NSMenu *editMenu = [[NSMenu alloc] initWithTitle:@"编辑"];
	[editMenu addItemWithTitle:@"撤销" action:@selector(undo:) keyEquivalent:@"z"];
	[editMenu addItemWithTitle:@"重做" action:@selector(redo:) keyEquivalent:@"Z"];
	[editMenu addItem:[NSMenuItem separatorItem]];
	[editMenu addItemWithTitle:@"剪切" action:@selector(cut:) keyEquivalent:@"x"];
	[editMenu addItemWithTitle:@"拷贝" action:@selector(copy:) keyEquivalent:@"c"];
	[editMenu addItemWithTitle:@"粘贴" action:@selector(paste:) keyEquivalent:@"v"];
	[editMenu addItemWithTitle:@"全选" action:@selector(selectAll:) keyEquivalent:@"a"];
	[editMenuItem setSubmenu:editMenu];

	[NSApp setMainMenu:menubar];
}

static void vega_panel_start(const char *urlStr, int x, int y, int w, int h, int minW, int minH) {
	[NSApplication sharedApplication];
	[NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
	vega_panel_install_menu();

	gPanelDelegate = [[VegaPanelDelegate alloc] init];
	[NSApp setDelegate:gPanelDelegate];

	double primaryH = vega_primary_screen_height();
	NSRect frame = NSMakeRect((CGFloat)x, (CGFloat)(primaryH - (double)y - (double)h), (CGFloat)w, (CGFloat)h);

	NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
		NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable;
	gPanelWindow = [[NSWindow alloc] initWithContentRect:frame
		styleMask:style
		backing:NSBackingStoreBuffered
		defer:NO];
	[gPanelWindow setTitle:@"牵牛星"];
	[gPanelWindow setMinSize:NSMakeSize((CGFloat)minW, (CGFloat)minH)];
	[gPanelWindow setReleasedWhenClosed:NO];
	[gPanelWindow setDelegate:gPanelDelegate];

	WKWebViewConfiguration *config = [[WKWebViewConfiguration alloc] init];
	[config setWebsiteDataStore:[WKWebsiteDataStore defaultDataStore]];
	WKUserContentController *ucc = [[WKUserContentController alloc] init];
	[ucc addScriptMessageHandler:gPanelDelegate name:@"vega"];

	NSString *shim =
		@"window.vegaPanelDpiScale = window.devicePixelRatio || 1;"
		 "window.chrome = window.chrome || {};"
		 "window.chrome.webview = {"
		 "  postMessage: function(msg) {"
		 "    try { window.webkit.messageHandlers.vega.postMessage(String(msg)); } catch (e) {}"
		 "  }"
		 "};";
	WKUserScript *script = [[WKUserScript alloc] initWithSource:shim
		injectionTime:WKUserScriptInjectionTimeAtDocumentStart
		forMainFrameOnly:YES];
	[ucc addUserScript:script];
	[config setUserContentController:ucc];

	gPanelWebView = [[WKWebView alloc] initWithFrame:[[gPanelWindow contentView] bounds] configuration:config];
	[gPanelWebView setAutoresizingMask:NSViewWidthSizable | NSViewHeightSizable];
	[gPanelWebView setNavigationDelegate:gPanelDelegate];
	[gPanelWebView setUIDelegate:gPanelDelegate];
	[gPanelWindow setContentView:gPanelWebView];

	NSURL *nsURL = [NSURL URLWithString:[NSString stringWithUTF8String:urlStr]];
	if (nsURL) {
		[gPanelWebView loadRequest:[NSURLRequest requestWithURL:nsURL]];
	}
	[gPanelWindow makeKeyAndOrderFront:nil];
	[NSApp activateIgnoringOtherApps:YES];
	[NSApp run];
}

static void vega_panel_navigate(const char *urlStr) {
	NSString *target = urlStr ? [NSString stringWithUTF8String:urlStr] : nil;
	dispatch_async(dispatch_get_main_queue(), ^{
		if (target && gPanelWebView) {
			NSURL *nsURL = [NSURL URLWithString:target];
			if (nsURL) {
				[gPanelWebView loadRequest:[NSURLRequest requestWithURL:nsURL]];
			}
		}
	});
}

static void vega_panel_show(void) {
	dispatch_async(dispatch_get_main_queue(), ^{
		if (!gPanelWindow) return;
		if ([gPanelWindow isMiniaturized]) {
			[gPanelWindow deminiaturize:nil];
		}
		[gPanelWindow makeKeyAndOrderFront:nil];
		[NSApp activateIgnoringOtherApps:YES];
	});
}

static void vega_panel_park(void) {
	dispatch_async(dispatch_get_main_queue(), ^{
		if (!gPanelWindow) return;
		[gPanelWindow orderOut:nil];
	});
}

static void vega_panel_shutdown(void) {
	dispatch_async(dispatch_get_main_queue(), ^{
		[NSApp stop:nil];
		NSEvent *ev = [NSEvent otherEventWithType:NSEventTypeApplicationDefined
			location:NSMakePoint(0, 0)
			modifierFlags:0
			timestamp:0
			windowNumber:0
			context:nil
			subtype:0
			data1:0
			data2:0];
		[NSApp postEvent:ev atStart:YES];
	});
}

static void vega_panel_cmd(const char *cmd) {
	NSString *action = cmd ? [NSString stringWithUTF8String:cmd] : @"";
	dispatch_async(dispatch_get_main_queue(), ^{
		if (!gPanelWindow) return;
		if ([action isEqualToString:@"vega-window:theme-dark"]) {
			[gPanelWindow setAppearance:[NSAppearance appearanceNamed:NSAppearanceNameDarkAqua]];
			[gPanelWindow setBackgroundColor:[NSColor colorWithRed:14.0/255.0 green:18.0/255.0 blue:32.0/255.0 alpha:1.0]];
		} else if ([action isEqualToString:@"vega-window:theme-light"]) {
			[gPanelWindow setAppearance:[NSAppearance appearanceNamed:NSAppearanceNameAqua]];
			[gPanelWindow setBackgroundColor:[NSColor whiteColor]];
		}
	});
}
*/
import "C"

import (
	"os"
	"strings"
	"sync"
	"unsafe"
)

var (
	panelURLMu      sync.Mutex
	panelCurrentURL string
)

func handleDarwinPanelNavigationFinished() {}

func panelWindowMessage(text string) {
	switch text {
	case "vega-window:app-ready":
		panelURLMu.Lock()
		panelCurrentURL = "http://" + localAddress + "/"
		panelURLMu.Unlock()
	case "vega-window:settings-open":
		panelURLMu.Lock()
		panelCurrentURL = "http://" + localAddress + "/config/"
		panelURLMu.Unlock()
	case "vega-window:theme-dark", "vega-window:theme-light":
		cCmd := C.CString(text)
		C.vega_panel_cmd(cCmd)
		C.free(unsafe.Pointer(cCmd))
	}
}

func panelNavigateIfNeeded() {
	target := panelTarget()
	if target == "" {
		return
	}
	isConfig := strings.HasPrefix(target, "http://"+localAddress+"/config/")
	panelURLMu.Lock()
	changed := isConfig || target != panelCurrentURL
	if changed {
		panelCurrentURL = target
	}
	panelURLMu.Unlock()
	if changed {
		cURL := C.CString(target)
		defer C.free(unsafe.Pointer(cURL))
		C.vega_panel_navigate(cURL)
	}
}

func panelHostStart(url string) bool {
	if target := panelTarget(); target != "" {
		url = target
	}
	panelURLMu.Lock()
	panelCurrentURL = url
	panelURLMu.Unlock()

	x, y, width, height := panelInitialFrame()
	lis := panelStartIPC(
		func() {
			panelNavigateIfNeeded()
			C.vega_panel_show()
		},
		func() {
			C.vega_panel_park()
		},
		func() {
			C.vega_panel_shutdown()
		},
	)
	if lis != nil {
		defer func() {
			_ = lis.Close()
			_ = os.Remove(butterflyPanelSocketPath())
		}()
	}

	cURL := C.CString(url)
	defer C.free(unsafe.Pointer(cURL))
	C.vega_panel_start(cURL, C.int(x), C.int(y), C.int(width), C.int(height),
		C.int(butterflyPanelMinWidth), C.int(butterflyPanelMinHeight))
	return true
}
