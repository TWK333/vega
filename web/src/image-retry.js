const RETRY_PARAM = "_img_retry";
export const IMAGE_RETRY_DELAYS_MS = [800, 2000, 4500];
const RETRYABLE_PATH = /^\/api\/(?:[^/]+\/)?(?:files|blobs)\/|^\/api\/(?:[^/]+\/)?(?:employees\/[^/]+\/)?workspace\/file$/;

/**
 * Returns the canonical URL (without the retry query param) when `rawSrc` points to a
 * same-origin Vega file/blob/workspace image endpoint that is safe to auto-retry after
 * transient HTTP/2 or gateway stream aborts; returns empty string otherwise.
 */
export function retryableImageBase(rawSrc, origin = globalThis.location?.origin || "") {
  if (typeof rawSrc !== "string" || !rawSrc.trim() || !origin) return "";
  if (/^(?:data|blob):/i.test(rawSrc.trim())) return "";
  let parsed;
  try {
    parsed = new URL(rawSrc, origin);
  } catch {
    return "";
  }
  if (!/^https?:$/.test(parsed.protocol) || parsed.origin !== origin) return "";
  if (!RETRYABLE_PATH.test(parsed.pathname)) return "";
  parsed.searchParams.delete(RETRY_PARAM);
  const relative = !/^[a-z][a-z\d+.-]*:/i.test(rawSrc.trim()) && !rawSrc.trim().startsWith("//");
  return relative ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.href;
}

/** Appends a monotonically increasing retry query parameter so the browser issues a fresh request. */
export function buildRetryImageUrl(baseSrc, attempt, origin = globalThis.location?.origin || "") {
  const parsed = new URL(baseSrc, origin);
  parsed.searchParams.set(RETRY_PARAM, String(attempt));
  const relative = !/^[a-z][a-z\d+.-]*:/i.test(baseSrc.trim()) && !baseSrc.trim().startsWith("//");
  return relative ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.href;
}

const installedDocs = new WeakSet();

/**
 * Installs a single document-level capture handler that automatically retries transient
 * network failures (e.g. ERR_HTTP2_PING_FAILED mid-download) on Vega image `<img>` elements.
 */
export function initImageRetry(doc = globalThis.document, win = globalThis.window) {
  if (!doc || !win || installedDocs.has(doc)) return;
  installedDocs.add(doc);
  const states = new WeakMap();

  const clearState = (img) => {
    const state = states.get(img);
    if (!state) return;
    if (state.timer) win.clearTimeout(state.timer);
    if (state.onOnline) win.removeEventListener("online", state.onOnline);
    states.delete(img);
  };

  doc.addEventListener("load", (event) => {
    const target = event.target;
    if (target?.tagName === "IMG") clearState(target);
  }, true);

  doc.addEventListener("error", (event) => {
    const img = event.target;
    if (!img || img.tagName !== "IMG" || img.hasAttribute?.("data-no-retry")) return;
    const origin = win.location?.origin || "";
    const base = retryableImageBase(img.getAttribute("src") || "", origin);
    if (!base) return;

    let state = states.get(img);
    if (!state || state.base !== base) {
      if (state) clearState(img);
      state = { base, attempts: 0, timer: 0, onOnline: null };
      states.set(img, state);
    }
    if (state.timer || state.onOnline || state.attempts >= IMAGE_RETRY_DELAYS_MS.length) return;

    const delay = IMAGE_RETRY_DELAYS_MS[state.attempts];
    const nextAttempt = state.attempts + 1;
    state.attempts = nextAttempt;

    const triggerReload = () => {
      state.timer = 0;
      state.onOnline = null;
      if (!img.isConnected) {
        states.delete(img);
        return;
      }
      if (img.complete && img.naturalWidth > 0) {
        states.delete(img);
        return;
      }
      if (retryableImageBase(img.getAttribute("src") || "", origin) !== state.base) {
        states.delete(img);
        return;
      }
      img.setAttribute("src", buildRetryImageUrl(state.base, nextAttempt, origin));
    };

    const schedule = () => {
      if (win.navigator?.onLine === false) {
        state.onOnline = () => {
          state.onOnline = null;
          state.timer = win.setTimeout(triggerReload, 300);
        };
        win.addEventListener("online", state.onOnline, { once: true });
        return;
      }
      state.timer = win.setTimeout(triggerReload, delay);
    };
    schedule();
  }, true);
}
