import { test } from "node:test";
import assert from "node:assert/strict";
import { IMAGE_RETRY_DELAYS_MS, buildRetryImageUrl, initImageRetry, retryableImageBase } from "../web/src/image-retry.js";

test("retryableImageBase accepts same-origin Vega image routes and rejects unsafe/non-retryable URLs", () => {
  const origin = "https://databrain-pre.intlgame.com";
  assert.equal(
    retryableImageBase("/api/files/employees/e1/t1/shot-som.jpg", origin),
    "/api/files/employees/e1/t1/shot-som.jpg",
  );
  assert.equal(
    retryableImageBase("/api/vega/files/employees/e1/t1/shot-som.jpg?_img_retry=2", origin),
    "/api/vega/files/employees/e1/t1/shot-som.jpg",
  );
  assert.equal(
    retryableImageBase("https://databrain-pre.intlgame.com/api/vega/blobs/abc123?_img_retry=1", origin),
    "https://databrain-pre.intlgame.com/api/vega/blobs/abc123",
  );
  assert.equal(
    retryableImageBase("/api/workspace/file?path=%2Fa.png&inline=1&_img_retry=1", origin),
    "/api/workspace/file?path=%2Fa.png&inline=1",
  );
  // Reject non-image/non-same-origin/avatar URLs.
  assert.equal(retryableImageBase("data:image/png;base64,AAA", origin), "");
  assert.equal(retryableImageBase("blob:https://databrain-pre.intlgame.com/1", origin), "");
  assert.equal(retryableImageBase("https://evil.example/api/files/a.png", origin), "");
  assert.equal(retryableImageBase("/api/employees/e1/avatar/a1", origin), "");
  assert.equal(retryableImageBase("/api/users/u1/avatar/a1", origin), "");
});

test("buildRetryImageUrl preserves relative vs absolute format and updates retry query param", () => {
  const origin = "https://databrain-pre.intlgame.com";
  assert.equal(
    buildRetryImageUrl("/api/files/employees/e1/t1/shot.jpg", 1, origin),
    "/api/files/employees/e1/t1/shot.jpg?_img_retry=1",
  );
  assert.equal(
    buildRetryImageUrl("/api/workspace/file?path=a.png&inline=1", 2, origin),
    "/api/workspace/file?path=a.png&inline=1&_img_retry=2",
  );
  assert.equal(
    buildRetryImageUrl("https://databrain-pre.intlgame.com/api/vega/files/a.jpg", 3, origin),
    "https://databrain-pre.intlgame.com/api/vega/files/a.jpg?_img_retry=3",
  );
});

test("initImageRetry retries failed Vega images with backoff up to max attempts and stops on load", () => {
  const docListeners = new Map<string, Set<Function>>();
  const winListeners = new Map<string, Set<Function>>();
  const scheduled: { id: number; delay: number; fn: Function; cleared: boolean }[] = [];
  let nextId = 1;

  const doc: any = {
    addEventListener(type: string, fn: Function) {
      let set = docListeners.get(type);
      if (!set) docListeners.set(type, (set = new Set()));
      set.add(fn);
    },
  };
  const win: any = {
    location: { origin: "https://databrain-pre.intlgame.com" },
    navigator: { onLine: true },
    setTimeout(fn: Function, delay: number) {
      const entry = { id: nextId++, delay, fn, cleared: false };
      scheduled.push(entry);
      return entry.id;
    },
    clearTimeout(id: number) {
      const entry = scheduled.find((item) => item.id === id);
      if (entry) entry.cleared = true;
    },
    addEventListener(type: string, fn: Function) {
      let set = winListeners.get(type);
      if (!set) winListeners.set(type, (set = new Set()));
      set.add(fn);
    },
    removeEventListener(type: string, fn: Function) {
      winListeners.get(type)?.delete(fn);
    },
  };

  initImageRetry(doc, win);
  // Idempotent on the same document.
  initImageRetry(doc, win);
  assert.equal(docListeners.get("error")?.size, 1);

  const emitDoc = (type: string, target: any) => {
    for (const fn of docListeners.get(type) || []) fn({ target });
  };
  const makeImg = (src: string) => {
    const attrs = new Map<string, string>([["src", src]]);
    return {
      tagName: "IMG",
      isConnected: true,
      complete: false,
      naturalWidth: 0,
      hasAttribute: (k: string) => attrs.has(k),
      getAttribute: (k: string) => attrs.get(k) ?? null,
      setAttribute: (k: string, v: string) => attrs.set(k, v),
    };
  };

  const img = makeImg("/api/vega/files/employees/e1/t1/shot-som.jpg");
  for (let i = 0; i < IMAGE_RETRY_DELAYS_MS.length; i++) {
    emitDoc("error", img);
    const task = scheduled.at(-1)!;
    assert.equal(task.delay, IMAGE_RETRY_DELAYS_MS[i]);
    task.fn();
    assert.equal(img.getAttribute("src"), `/api/vega/files/employees/e1/t1/shot-som.jpg?_img_retry=${i + 1}`);
  }
  // No further retry after exhausting IMAGE_RETRY_DELAYS_MS.
  const countBefore = scheduled.length;
  emitDoc("error", img);
  assert.equal(scheduled.length, countBefore);

  // Load event clears pending retry state, and offline waits for "online".
  const offlineImg = makeImg("/api/blobs/b1");
  win.navigator.onLine = false;
  emitDoc("error", offlineImg);
  assert.equal(winListeners.get("online")?.size, 1);
  win.navigator.onLine = true;
  for (const fn of [...(winListeners.get("online") || [])]) {
    winListeners.get("online")?.delete(fn);
    fn();
  }
  scheduled.at(-1)!.fn();
  assert.equal(offlineImg.getAttribute("src"), "/api/blobs/b1?_img_retry=1");
  emitDoc("load", offlineImg);
  // After load, a subsequent transient failure starts fresh from retry=1.
  emitDoc("error", offlineImg);
  scheduled.at(-1)!.fn();
  assert.equal(offlineImg.getAttribute("src"), "/api/blobs/b1?_img_retry=1");
});
