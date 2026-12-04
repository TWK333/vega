import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { WebSocket } from "ws";
import { Chrome } from "../server/core/chrome";
import { ChromeBridge, requestTimeout } from "../server/core/chrome-bridge";
import { headlessArguments } from "../server/core/headless";
import { Store } from "../server/core/store";
import type { Obj } from "../server/core/util";

async function makeJpeg(width: number, height: number) {
  return sharp({
    create: { width, height, channels: 3, background: { r: 240, g: 242, b: 245 } },
  })
    .jpeg({ quality: 80 })
    .toBuffer();
}

test("browser_view(zoom) preserves primary viewport mapping across parallel/sequential zoom calls and subsequent clicks", async (t: TestContext) => {
  const store = await Store.open(":memory:");
  t.after(async () => await store.close());
  await store.saveSession({ id: "owner", title: "", cwd: ".", createdAt: 0 });

  const jpeg = await makeJpeg(1200, 800);
  const viewCalls: Obj[] = [];
  const actCalls: Obj[] = [];

  const bridge = {
    async request(op: string, args: Obj) {
      if (op === "tabs") return { tabs: [{ tag: "C8-z", active: true, url: "https://charts.example/top", controllable: true }] };
      if (op === "view") {
        viewCalls.push(structuredClone(args));
        // Add a short async delay so parallel zoom calls truly overlap before entering tabGate.
        await new Promise((r) => setTimeout(r, 15));
        return {
          url: "https://charts.example/top",
          title: "TopCharts",
          readyState: "complete",
          viewport: [1200, 800, 1],
          scroll: [0, 0, 1200, 1600],
          items: [
            { id: 1, role: "button", name: "Filter", x: 100, y: 100, rect: [60, 80, 80, 40], inView: true },
          ],
          text: "chart page",
          screenshotB64: jpeg.toString("base64"),
          ...(args.viewOpts?.zoomRect ? { zoomCss: args.viewOpts.zoomRect } : {}),
        };
      }
      if (op === "act") {
        actCalls.push(structuredClone(args));
        return { ok: true, completed: args.steps.length, actions: ["clicked"], view: null };
      }
      return {};
    },
    hideCursor() {},
    close() {},
  };

  const chrome = new Chrome(store, bridge as any, "");
  // 1) Initial full viewport view establishes 1200x800 primary mapping.
  const full = await chrome.execute("owner", ".", { operation: "browser_view", tab: "C8-z" });
  const primarySnap = chrome.snapshots.get("owner:C8-z");
  assert(primarySnap?.mapping, "primary viewport mapping must be recorded");
  assert.equal(primarySnap.mapping.pixelWidth, 1200);
  assert.equal(primarySnap.mapping.pixelHeight, 800);

  // 2) Fire 3 parallel zoom calls (reproducing P12 where call #1's 204x41 crop previously broke calls #2 and #3 with 超出当前截图范围).
  const [z1, z2, z3] = await Promise.all([
    chrome.execute("owner", ".", {
      operation: "browser_view",
      tab: "C8-z",
      zoom: { x: 10, y: 10, width: 204, height: 41 },
    }),
    chrome.execute("owner", ".", {
      operation: "browser_view",
      tab: "C8-z",
      zoom: { x: 220, y: 255, width: 200, height: 120 },
    }),
    chrome.execute("owner", ".", {
      operation: "browser_view",
      tab: "C8-z",
      zoom: { x: 600, y: 400, width: 300, height: 200 },
    }),
  ]);

  assert.equal(z1.viewport[0], 204);
  assert.equal(z1.viewport[1], 41);
  assert.equal(z2.viewport[0], 200);
  assert.equal(z3.viewport[0], 300);
  assert.notEqual(z1.snapshotId, full.snapshotId);
  assert(chrome.snapshotsById.has(z1.snapshotId), "zoom snapshotId must be preserved in snapshotsById");
  assert(chrome.snapshotsById.has(z2.snapshotId), "second zoom snapshotId must be preserved");

  // Primary viewport mapping must still be 1200x800 (NOT clobbered by 204x41).
  const afterZoomSnap = chrome.snapshots.get("owner:C8-z");
  assert.equal(afterZoomSnap?.id, full.snapshotId);
  assert.equal(afterZoomSnap?.mapping?.pixelWidth, 1200);
  assert.equal(afterZoomSnap?.mapping?.pixelHeight, 800);

  // 3) Subsequent click on primary viewport coordinates (900, 650) succeeds cleanly.
  const acted = await chrome.execute("owner", ".", {
    operation: "browser_act",
    tab: "C8-z",
    steps: [{ op: "click", x: 900, y: 650 }],
  });
  assert.equal(acted.ok, true);
  assert.equal(actCalls[0].steps[0].x, 900);
  assert.equal(actCalls[0].steps[0].y, 650);
});

test("wait-only browser_act with screenshot:false skips doView, and act/eval forward viewError and world", async (t: TestContext) => {
  const store = await Store.open(":memory:");
  t.after(async () => await store.close());
  await store.saveSession({ id: "owner", title: "", cwd: ".", createdAt: 0 });

  const sent: { op: string; args: Obj }[] = [];
  const bridge = {
    async request(op: string, args: Obj) {
      sent.push({ op, args: structuredClone(args) });
      if (op === "act") {
        return {
          ok: true,
          completed: args.steps.length,
          actions: ["waited"],
          view: null,
          ...(args.viewOpts ? { viewError: "Chrome 调试命令响应超时 (Page.createIsolatedWorld)" } : {}),
        };
      }
      if (op === "eval") {
        return {
          ok: true,
          value: { world: args.world || "isolated" },
          ...(args.withView ? { view: null, viewError: "eval view timeout" } : {}),
        };
      }
      return {};
    },
    hideCursor() {},
    close() {},
  };

  const chrome = new Chrome(store, bridge as any, "");
  chrome.activeTabs.set("owner", "C1-w");

  // 1) Wait-only + screenshot:false omits viewOpts and sends view:false, skipView:true.
  const waitNoShot = await chrome.execute("owner", ".", {
    operation: "browser_act",
    steps: [{ op: "wait", ms: 5000 }],
    screenshot: false,
  });
  assert.equal(waitNoShot.ok, true);
  assert.equal(waitNoShot.viewError, undefined);
  assert.equal(sent[0].args.viewOpts, undefined);
  assert.equal(sent[0].args.view, false);
  assert.equal(sent[0].args.skipView, true);

  // 2) Wait-only with default screenshot (true) still passes viewOpts and surfaces viewError.
  const waitWithShot = await chrome.execute("owner", ".", {
    operation: "browser_act",
    steps: [{ op: "wait", ms: 500 }],
  });
  assert.equal(sent[1].args.viewOpts?.screenshot, true);
  assert.match(String(waitWithShot.viewError || ""), /Page\.createIsolatedWorld/);

  // 3) browser_eval passes world:"main" and surfaces viewError when view:true fails.
  const evalMain = await chrome.execute("owner", ".", {
    operation: "browser_eval",
    code: "window.echarts?.version",
    world: "main",
    view: true,
  });
  assert.equal(sent[2].args.world, "main");
  assert.deepEqual(evalMain.value, { world: "main" });
  assert.equal(evalMain.view, undefined);
  assert.equal(evalMain.viewError, "eval view timeout");

  // 4) Invalid world is rejected before calling bridge.
  await assert.rejects(
    chrome.execute("owner", ".", { operation: "browser_eval", code: "1", world: "bogus" }),
    /world/,
  );
});

test("Chrome headless defaults to max 3 tabs, serializes concurrent opens/evictions, and avoids unnecessary newWindow", async (t: TestContext) => {
  assert.equal(Chrome.DEFAULT_MAX_HEADLESS_TABS, 3);
  const store = await Store.open(":memory:");
  t.after(async () => await store.close());

  const liveTabs: Obj[] = [
    { tag: "C1-h", url: "about:blank", title: "", active: true, controllable: true },
    { tag: "C2-h", url: "https://a.test/1", title: "1", active: true, controllable: true },
    { tag: "C3-h", url: "https://a.test/2", title: "2", active: true, controllable: true },
    { tag: "C4-h", url: "https://a.test/3", title: "3", active: true, controllable: true },
  ];
  const openPayloads: Obj[] = [];
  const closedTags: string[] = [];
  let activeOpens = 0;
  let peakOpens = 0;
  let nextSeq = 5;

  const bridge = {
    privateInstance: true,
    async request(op: string, args: Obj) {
      if (op === "tabs") return { tabs: liveTabs.map((x) => ({ ...x })) };
      if (op === "close_tab") {
        closedTags.push(args.tabTag);
        const idx = liveTabs.findIndex((x) => x.tag === args.tabTag);
        if (idx >= 0) liveTabs.splice(idx, 1);
        return { tabTag: args.tabTag, tabs: liveTabs.map((x) => ({ ...x })) };
      }
      if (op === "open") {
        activeOpens++;
        peakOpens = Math.max(peakOpens, activeOpens);
        openPayloads.push(structuredClone(args));
        await new Promise((r) => setTimeout(r, 25));
        const tag = `C${nextSeq++}-h`;
        liveTabs.push({ tag, url: args.url, title: tag, active: true, controllable: true });
        activeOpens--;
        return { tabTag: tag, tabs: liveTabs.map((x) => ({ ...x })) };
      }
      return {};
    },
    hideCursor() {},
    close() {},
  };

  const chrome = new Chrome(store, bridge as any, "");
  assert.equal(chrome.maxHeadlessTabs, 3);
  await chrome.execute("init", ".", { operation: "browser_tabs", action: "list" });

  // Concurrent headless opens are serialized under headlessOpenGate so pre-open eviction never races stale lastKnownTabs.
  const hooks = { used: async () => {}, opened: async () => {}, exclusive: true };
  const [o1, o2] = await Promise.all([
    chrome.execute("sess-1", ".", { operation: "browser_tabs", action: "open", url: "https://a.test/new1", view: false }, undefined, [], hooks),
    chrome.execute("sess-1", ".", { operation: "browser_tabs", action: "open", url: "https://a.test/new2", view: false }, undefined, [], hooks),
  ]);
  assert.equal(peakOpens, 1, "headless opens must serialize eviction + open via per-Chrome mutex");
  assert.notEqual(o1.tab, o2.tab);
  // First open by exclusive session gets dedicated window; second open by SAME session skips unnecessary newWindow.
  assert.equal(openPayloads[0].newWindow, true, "first exclusive open gets its own window");
  assert.equal(openPayloads[1].newWindow, undefined, "additional tab in the same session must not spawn another 1920x1200 window");
  // Idle tabs C2-h, C3-h, C4-h were evicted cleanly to stay within maxHeadlessTabs=3.
  assert(closedTags.includes("C2-h") && closedTags.includes("C3-h"), `expected idle tabs evicted, closed=${JSON.stringify(closedTags)}`);
  const nonBlankRemaining = liveTabs.filter((x) => x.url !== "about:blank");
  assert(nonBlankRemaining.length <= 3, `expected <= 3 content tabs, got ${nonBlankRemaining.length}`);

  // Distinct second concurrent session DOES get newWindow:true to avoid shotLock contention with sess-1.
  await chrome.execute("sess-2", ".", { operation: "browser_tabs", action: "open", url: "https://b.test/other", view: false }, undefined, [], hooks);
  assert.equal(openPayloads[2].newWindow, true, "distinct concurrent session must get its own window");

  // Non-exclusive single session does NOT request newWindow.
  chrome.releaseTabs("sess-1");
  chrome.releaseTabs("sess-2");
  await chrome.execute("plain", ".", { operation: "browser_tabs", action: "open", url: "https://c.test/plain", view: false });
  assert.equal(openPayloads[3].newWindow, undefined, "non-exclusive single session must not open extra window");
});

test("ChromeBridge requestTimeout, request(), Chrome.cdp(), and WS hello honor caller CDP timeoutMs and headless flag", async (t: TestContext) => {
  assert.equal(requestTimeout("cdp"), 10000);
  assert.equal(requestTimeout("cdp", 15000), 15000);
  assert.equal(requestTimeout("cdp", 40000), 25000);
  assert.equal(requestTimeout("cdp", 250), 1000);
  assert.equal(requestTimeout("view", 15000), 25000);

  const bridge = new ChromeBridge(true, "/* runtime */");
  await bridge.start();
  t.after(() => bridge.close());

  const extOrigin = "chrome-extension://bhiemmbmefifaloapbcopihahhckolce";
  const clientId = "11111111-1111-4111-8111-111111111111";
  const ws = new WebSocket(`ws://127.0.0.1:${bridge.port}/ws?clientId=${clientId}&token=${bridge.token}`, {
    origin: extOrigin,
    headers: { "user-agent": "Chrome/136.0.0.0" },
  });
  t.after(() => ws.terminate());

  const receivedCmds: any[] = [];
  let resolveHello!: (m: any) => void;
  const helloReady = new Promise<any>((r) => { resolveHello = r; });

  ws.on("message", (buf) => {
    const msg = JSON.parse(buf.toString("utf8"));
    if (msg.type === "hello") resolveHello(msg);
    if (msg.type === "cmd") {
      receivedCmds.push(msg);
      ws.send(JSON.stringify({ type: "reply", id: msg.id, ok: true, result: { ok: true } }));
    }
  });
  await new Promise<void>((res, rej) => { ws.once("open", res); ws.once("error", rej); });

  const hello = await helloReady;
  assert.equal(hello.headless, true, "privateInstance ChromeBridge must advertise headless:true in hello");

  const store = await Store.open(":memory:");
  t.after(async () => await store.close());
  const chrome = new Chrome(store, bridge, "");

  // 1) Chrome.cdp(..., timeoutMs=18000) sets ~18s expiresAt and forwards timeoutMs in args.
  const t0 = Date.now();
  await chrome.cdp("C1-x", "DOMSnapshot.captureSnapshot", { computedStyles: [] }, undefined, undefined, 18000);
  assert.equal(receivedCmds[0].args.timeoutMs, 18000);
  assert(receivedCmds[0].expiresAt - t0 >= 17000 && receivedCmds[0].expiresAt - t0 <= 19000);

  // 2) ChromeBridge.request("cdp", payload, signal, client, { timeoutMs: 22000 }) propagates timeoutMs cleanly.
  const t1 = Date.now();
  await bridge.request("cdp", { tabTag: "C1-x", method: "Page.captureScreenshot", params: {} }, undefined, undefined, { timeoutMs: 22000 });
  assert.equal(receivedCmds[1].args.timeoutMs, 22000);
  assert(receivedCmds[1].expiresAt - t1 >= 21000 && receivedCmds[1].expiresAt - t1 <= 23000);
});

test("headlessArguments throttles background tabs by default and exposes configurable memory/renderer caps", () => {
  const def = headlessArguments("/p", "/ext", undefined, {});
  assert(!def.includes("--disable-background-timer-throttling"));
  assert(!def.includes("--disable-backgrounding-occluded-windows"));
  assert(!def.includes("--disable-renderer-backgrounding"));
  assert(def.includes("--js-flags=--max-old-space-size=512"));
  assert(def.includes("--renderer-process-limit=4"));

  const custom = headlessArguments("/p", "/ext", undefined, {
    VEGA_HEADLESS_DISABLE_BG_THROTTLING: "1",
    VEGA_HEADLESS_MAX_OLD_SPACE_MB: "1024",
    VEGA_HEADLESS_RENDERER_LIMIT: "2",
  });
  assert(custom.includes("--disable-background-timer-throttling"));
  assert(custom.includes("--disable-backgrounding-occluded-windows"));
  assert(custom.includes("--disable-renderer-backgrounding"));
  assert(custom.includes("--js-flags=--max-old-space-size=1024"));
  assert(custom.includes("--renderer-process-limit=2"));

  // Out-of-range values clamp safely, while 0/off disables caps.
  const clamped = headlessArguments("/p", "/ext", undefined, {
    VEGA_HEADLESS_MAX_OLD_SPACE_MB: "32",
    VEGA_HEADLESS_RENDERER_LIMIT: "999",
  });
  assert(clamped.includes("--js-flags=--max-old-space-size=128"));
  assert(clamped.includes("--renderer-process-limit=32"));

  const disabled = headlessArguments("/p", "/ext", undefined, {
    VEGA_HEADLESS_MAX_OLD_SPACE_MB: "0",
    VEGA_HEADLESS_RENDERER_LIMIT: "none",
  });
  assert(!disabled.some((a) => a.startsWith("--js-flags=--max-old-space-size=")));
  assert(!disabled.some((a) => a.startsWith("--renderer-process-limit=")));
});
