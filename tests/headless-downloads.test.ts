import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { prepareHeadlessDownloads } from "../shared/headless-downloads.mjs";
import { privateDownloadReceipt } from "../server/core/private-downloads";
import { exportCopyScript, HeadlessBrowser } from "../server/core/headless";
import { Chrome } from "../server/core/chrome";
import { ChromeBridge } from "../server/core/chrome-bridge";
import { Store } from "../server/core/store";
import { Tools } from "../server/core/tools";
import { Vault } from "../server/core/vault";
import { sleep } from "../server/core/util";
import sharp from "sharp";

test("automatic downloads preserve existing preferences, fail closed on corruption and verify only the selected private file", async t => {
  const root = await mkdtemp(join(tmpdir(), "vega-dl-")), dir = join(root, "downloads"), profile = join(root, "profile");
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(profile, "Default"), { recursive: true });
  const prefs = join(profile, "Default", "Preferences");
  await writeFile(prefs, JSON.stringify({ profile: { name: "keep" }, download: { prompt_for_download: true, extra: 2 } }));
  await prepareHeadlessDownloads(profile, dir);
  assert.deepEqual(JSON.parse(await readFile(prefs, "utf8")), { profile: { name: "keep" }, download: { extra: 2, prompt_for_download: false, default_directory: dir, directory_upgrade: true } });
  await writeFile(prefs, "broken");
  await assert.rejects(prepareHeadlessDownloads(profile, dir));
  assert.equal(await readFile(prefs, "utf8"), "broken");
  const path = join(dir, "report.csv");
  await writeFile(path, "ok");
  const record = { downloads: [{ id: "13", state: "complete", path }] };
  const check = (data: any, id?: string) => privateDownloadReceipt(data, id, dir) as Promise<any>;
  assert.equal((await check(record)).saved, undefined);
  assert.equal((await check(record, "13")).savedPath, path);
  record.downloads[0].state = "interrupted";
  assert.equal((await check(record, "13")).saved, undefined);
  record.downloads[0].state = "complete";
  await rm(path);
  assert.equal((await check(record, "13")).saved, false);
  record.downloads[0].path = prefs;
  assert.equal((await check(record, "13")).saved, false);
  assert.match((await check({ downloads: [] })).notice, /未检测到/);
});

test("browser_debug downloads drops empty downloadId placeholder before reaching the extension bridge", async () => {
  const seen: any[] = [];
  const bridge = {
    request: async (op: string, args: any) => {
      seen.push({ op, args });
      return { downloads: [] };
    },
  } as any;
  const chrome = new Chrome({} as any, bridge, "");
  await chrome.execute("s1", "/tmp", { operation: "browser_debug", kind: "downloads", downloadId: "", since: 0 });
  await chrome.execute("s1", "/tmp", { operation: "browser_debug", kind: "downloads", downloadId: "42" });
  assert.deepEqual(seen, [
    { op: "downloads", args: { since: 0 } },
    { op: "downloads", args: { downloadId: "42" } },
  ]);
});

test("browser_download triggers extension download, verifies private receipt, and media loadingHint guides using browser_download", async t => {
  const root = await mkdtemp(join(tmpdir(), "vega-dl-active-")), dir = join(root, "downloads");
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(dir, { recursive: true });
  const saved = join(dir, "proto.jpg");
  await writeFile(saved, "imgbytes");

  const seen: any[] = [];
  const bridge = {
    request: async (op: string, args: any) => {
      seen.push({ op, args });
      if (op === "download") {
        return {
          downloadId: "99",
          download: { id: "99", state: "complete", path: saved, mime: "image/jpeg" },
          downloads: [{ id: "99", state: "complete", path: saved, mime: "image/jpeg" }],
        };
      }
      if (op === "open") {
        return {
          tabTag: "C1-abc",
          tabs: [{ tag: "C1-abc", url: args.url, title: "", active: true, loading: true }],
          view: {
            url: args.url,
            title: "",
            viewport: [1280, 800, 1],
            scroll: [0, 0, 1280, 800],
            items: [],
            text: "",
            loadingState: { readyState: "loading", media: true, contentType: "image/jpeg", blank: true, stillLoading: true },
          },
        };
      }
      return {};
    },
  } as any;
  const chrome = new Chrome({} as any, bridge, "");
  chrome.downloadReceipt = (result, id) => privateDownloadReceipt(result, id, dir);

  const opened = await chrome.execute("s1", root, { operation: "browser_tabs", action: "open", url: "https://tapd.example/proto.jpg", view: true });
  assert.match(opened.loadingHint, /browser_download/);
  assert.match(opened.loadingHint, /read\.crop/);
  assert.doesNotMatch(opened.loadingHint, /交由主控用 bash/);

  const res = await chrome.execute("s1", root, { operation: "browser_download", url: "https://tapd.example/proto.jpg", filename: "proto.jpg", waitMs: 8000 });
  assert.equal(res.saved, true);
  assert.equal(res.savedPath, saved);
  assert.deepEqual(seen.find(s => s.op === "download"), {
    op: "download",
    args: { url: "https://tapd.example/proto.jpg", filename: "proto.jpg", waitMs: 8000 },
  });

  await assert.rejects(
    chrome.execute("s1", root, { operation: "browser_download", url: "https://tapd.example/proto.jpg", filename: "../escape.jpg" }),
    /安全文件名/,
  );
  await assert.rejects(
    chrome.execute("s1", root, { operation: "browser_download", url: "file:///etc/passwd" }),
    /HTTP/,
  );
});

test("read supports image dimensions, crop tiling (with right/bottom clamping), and extensionless downloaded images", async t => {
  const root = await mkdtemp(join(tmpdir(), "vega-read-crop-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const imgPath = join(root, "prototype.png");
  const rawPath = join(root, "tmp_down_url_abc123");
  const txtPath = join(root, "notes.txt");
  const png = await sharp({
    create: { width: 400, height: 200, channels: 4, background: { r: 20, g: 120, b: 220, alpha: 1 } },
  }).png().toBuffer();
  await writeFile(imgPath, png);
  await writeFile(rawPath, png);
  await writeFile(txtPath, "hello\nworld\n");

  const store = await Store.open(":memory:");
  t.after(async () => await store.close());
  const session = await store.newSession({ cwd: root, scene: "computer" });
  const engine = { store, vault: new Vault(store), mcpFor: () => ({}) } as any;
  const tools = await Tools.create(engine, session, { model: "", provider: {} } as any, new AbortController().signal, () => {});

  const full = await tools.read({ path: imgPath });
  assert.equal(full.value.width, 400);
  assert.equal(full.value.height, 200);
  assert.equal(full.images?.length, 1);

  // Crop region with right/bottom overshoot clamps cleanly to image bounds.
  const cropped = await tools.read({ path: imgPath, crop: { x: 250, y: 120, width: 300, height: 200 } });
  assert.equal(cropped.value.width, 400);
  assert.equal(cropped.value.height, 200);
  assert.deepEqual(cropped.value.crop, { x: 250, y: 120, width: 150, height: 80 });
  const blob = await store.blobData(cropped.images![0].blobId!);
  const meta = await sharp(Buffer.from(blob!.data)).metadata();
  assert.equal(meta.width, 150);
  assert.equal(meta.height, 80);

  // Extensionless downloaded image is detected via magic bytes and supports crop too.
  const sniffed = await tools.read({ path: rawPath, crop: { x: 0, y: 0, width: 100, height: 100 } });
  assert.deepEqual(sniffed.value.crop, { x: 0, y: 0, width: 100, height: 100 });
  assert.equal(sniffed.images?.length, 1);

  // Out-of-bounds crop origin and crop on text files are rejected.
  await assert.rejects(tools.read({ path: imgPath, crop: { x: 400, y: 0, width: 50, height: 50 } }), /exceeds image bounds/);
  await assert.rejects(tools.read({ path: txtPath, crop: { x: 0, y: 0, width: 50, height: 50 } }), /only supported for image/);
});

test("picker compatibility is off by default and scoped to exact trusted origins including port", () => {
  assert.equal(exportCopyScript(), undefined);
  const entry = exportCopyScript("https://a.example:8443/,https://a.example:8443")!;
  assert.deepEqual(entry.matches, ["https://a.example/*"]);
  assert.deepEqual(entry.include_globs, ["https://a.example:8443/*"]);
  for (const bad of ["http://a.example", "https://*.example", "https://a.example/path", "https://x@a.example", "file:///tmp/example"]) assert.throws(() => exportCopyScript(bad));
});

test("private headless Chrome saves both a native attachment and a picker export with the original bytes", { skip: process.env.VEGA_TEST_CHROME !== "1", timeout: 60000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), "vega-dl-live-")), profile = join(root, "profile");
  const server = createServer((req, res) => {
    if (req.url === "/file") { res.writeHead(200, { "Content-Disposition": 'attachment; filename="native.txt"', "Content-Type": "text/plain" }); res.end("native"); }
    else { res.writeHead(200, { "Content-Type": "text/html" }); res.end('<a id="attachment" href="/file">native</a>'); }
  });
  const bridge = new ChromeBridge(true), browser = new HeadlessBrowser();
  const prior = process.env.VEGA_HEADLESS_EXPORT_ORIGINS;
  t.after(async () => {
    if (prior === undefined) delete process.env.VEGA_HEADLESS_EXPORT_ORIGINS; else process.env.VEGA_HEADLESS_EXPORT_ORIGINS = prior;
    await browser.close(); bridge.close(); server.closeAllConnections(); server.close();
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 150 });
  });
  await new Promise<void>(yes => server.listen(0, "127.0.0.1", yes));
  const origin = "http://127.0.0.1:" + (server.address() as {port: number}).port;
  process.env.VEGA_HEADLESS_EXPORT_ORIGINS = origin;
  await bridge.start();
  const probes = new Set<string>();
  bridge.server!.on('request', (req, res) => { if (req.url === '/health' || req.url === '/pair') res.on('finish', () => probes.add(`${req.method} ${req.url} ${res.statusCode} origin=${req.headers.origin || '(absent)'}`)); });
  await browser.start(join(root, "vega.db"), { profile, port: bridge.port, token: bridge.token });
  const deadline = Date.now() + 12000;
  while (!bridge.status().connected && Date.now() < deadline) await sleep(100);
  assert(bridge.status().connected, "private extension did not pair: " + [...probes].join('; '));
  const openFixture = async () => (await bridge.request("open", { url: origin, viewOpts: { screenshot: false } })).tabTag;
  let tabTag = await openFixture();
  const evaluate = async (expression: string, userGesture = true) => {
    const r = await bridge.request("cdp", { tabTag, method: "Runtime.evaluate", params: { expression, userGesture, awaitPromise: true, returnByValue: true } });
    assert(!r.exceptionDetails, r.exceptionDetails?.exception?.description); return r.result.value;
  };
  const verify = async (name: string, content: string) => {
    for (const end = Date.now() + 6000; Date.now() < end;) {
      const r = await bridge.request("downloads", {}), item = r.downloads.find((d: any) => d.path?.endsWith(name));
      if (item?.state === "interrupted") assert.fail(item.error);
      if (item?.state === "complete") {
        assert.equal(item.path, join(profile, "Downloads", name));
        assert.equal(await readFile(item.path, "utf8"), content); return;
      }
      await sleep(100);
    }
    const { downloads } = await bridge.request("downloads", {});
    assert.fail(`no completed download: ${name}; records: ${JSON.stringify(downloads.map((d: any) => [d.path, d.state, d.error, d.danger]))}`);
  };
  await evaluate("document.querySelector('#attachment').click()");
  await verify("native.txt", "native");
  // Separate export actions, not a multiple-automatic-downloads permission test.
  tabTag = await openFixture();
  await evaluate(`(async () => {const h = await showSaveFilePicker({suggestedName:'copy.txt'}); const w = await h.createWritable(); await w.write('abc'); await w.seek(1); await w.write('X'); await w.close()})()`);
  await verify("copy.txt", "aXc");
  assert.deepEqual(await evaluate(`(async () => {const w = await (await showSaveFilePicker()).createWritable(); await w.write('partial'); await w.abort(); return Array.fromAsync((await navigator.storage.getDirectory()).keys());})()`), []);
});
