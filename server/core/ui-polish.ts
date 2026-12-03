// CDP-native UI polish engine for `ui_polish_agent`:
// - P0 `ui_capture_element`: lossless 2x PNG capture via CDP DOM.getBoxModel + Page.captureScreenshot clip
// - P1 `ui_style_patch`: SCSS/CSS local compile + live CDP stylesheet / style-tag hot injection + safe auto-rollback
// - P1 `ui_inspect_styles`: CDP DOM/CSS cascade attribution (INLINE_STYLE_BLOCKED) + bounded container health audit
// - P2 `ui_spec_check`: Figma -> Design Spec JSON assertion & pre-flight hard-wall detector
import { createHash } from "node:crypto";
import { dirname, extname } from "node:path";
import sharp from "sharp";
import type { Chrome, TabHooks } from "./chrome";
import type { Session } from "./store";
import {
  evaluateDesignSpec,
  parseFigmaToDesignSpec,
  toKebabCase,
  type DesignSpec,
  type ObservedElementSpecData,
  type SpecEvaluationResult,
} from "./ui-spec";
import { assert, clip, id, type Obj } from "./util";

export const DEFAULT_INSPECT_PROPERTIES = [
  "display",
  "position",
  "box-sizing",
  "width",
  "height",
  "min-width",
  "max-width",
  "min-height",
  "max-height",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-top-color",
  "border-radius",
  "background-color",
  "background-image",
  "color",
  "font-family",
  "font-size",
  "font-weight",
  "line-height",
  "letter-spacing",
  "text-align",
  "box-shadow",
  "opacity",
  "overflow",
  "overflow-x",
  "overflow-y",
  "z-index",
  "transform",
  "filter",
  "gap",
  "flex-direction",
  "align-items",
  "justify-content",
  "visibility",
] as const;

export type UiTabRef = {
  tabTag: string;
  url: string;
  title: string;
};

/** Resolve and claim the target Chrome tab for `ui_*` tools. */
export async function resolveUiTab(
  chrome: Chrome,
  owner: string,
  tabArg: unknown,
  signal: AbortSignal,
  hooks?: TabHooks,
): Promise<UiTabRef> {
  let tag = typeof tabArg === "string" && tabArg.trim() ? tabArg.trim() : chrome.activeTabs.get(owner) || "";
  let url = "";
  let title = "";

  const tabList = await chrome.bridge
    .request("tabs", {}, AbortSignal.any([AbortSignal.timeout(8000), signal]))
    .catch(() => ({ tabs: [] as Obj[] }));
  const tabs: Obj[] = Array.isArray(tabList?.tabs) ? tabList.tabs : [];

  if (tag) {
    const found = tabs.find((t) => t?.tag === tag);
    if (found) {
      url = String(found.url || "");
      title = String(found.title || "");
    }
  } else {
    const blocked = hooks?.blockedTags
      ? await hooks.blockedTags(tabs.map((t) => String(t?.tag || "")).filter(Boolean))
      : new Set<string>();
    const visible = tabs.filter((t) => {
      const tTag = String(t?.tag || "");
      if (!tTag || blocked.has(tTag)) return false;
      const holder = chrome.tabOwners.get(tTag);
      return !holder || holder === owner;
    });
    const picked = visible.find((t) => t?.active && t?.controllable !== false) || visible.find((t) => t?.controllable !== false) || visible[0];
    assert(picked?.tag, "当前没有可用的浏览器标签页；请先用 browser_tabs(action=\"open\") 打开目标页面。");
    tag = String(picked.tag);
    url = String(picked.url || "");
    title = String(picked.title || "");
  }

  await chrome.claimTab(owner, tag, hooks?.exclusive, hooks);
  chrome.activeTabs.set(owner, tag);
  await hooks?.used(tag).catch(() => {});

  if (!url) {
    const snap = chrome.snapshots.get(`${owner}:${tag}`);
    if (snap) {
      url = snap.url || "";
      title = snap.title || "";
    }
  }
  return { tabTag: tag, url, title };
}

function quadToRect(quad: unknown): { x: number; y: number; width: number; height: number } | undefined {
  if (!Array.isArray(quad) || quad.length < 8) return undefined;
  const xs = [quad[0], quad[2], quad[4], quad[6]].map(Number);
  const ys = [quad[1], quad[3], quad[5], quad[7]].map(Number);
  if (!xs.every(Number.isFinite) || !ys.every(Number.isFinite)) return undefined;
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  return {
    x: Math.round(minX * 100) / 100,
    y: Math.round(minY * 100) / 100,
    width: Math.round(Math.max(0, maxX - minX) * 100) / 100,
    height: Math.round(Math.max(0, maxY - minY) * 100) / 100,
  };
}

/** Tiny bounded Runtime.evaluate helper (never hangs on heavy pages). */
async function evalBounded<T = any>(
  chrome: Chrome,
  tabTag: string,
  expression: string,
  signal: AbortSignal,
  timeoutMs = 4000,
): Promise<T> {
  const local = new AbortController();
  const active = AbortSignal.any([signal, local.signal]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const req = chrome.cdp(
      tabTag,
      "Runtime.evaluate",
      {
        expression,
        returnByValue: true,
        awaitPromise: false,
        timeout: timeoutMs,
      },
      undefined,
      active,
    );
    const res = await Promise.race([
      req,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          local.abort();
          reject(Error(`轻量页面探测超过 ${timeoutMs}ms 超时（重页面主线程繁忙，建议用 ui_snapshot_sandbox 抓离线快照后再调样式）`));
        }, timeoutMs + 500);
      }),
    ]);
    assert(!res?.exceptionDetails, res?.exceptionDetails?.exception?.description || res?.exceptionDetails?.text || "Runtime.evaluate failed");
    return res?.result?.value as T;
  } finally {
    clearTimeout(timer);
  }
}

const CDP_TIMEOUT_RE = /响应超时|response timeout|timed out|超时/i;

export function isCdpTimeoutError(err: unknown): boolean {
  return CDP_TIMEOUT_RE.test(String((err as any)?.message || err || ""));
}

function enhanceCdpTimeoutError(err: unknown, context: string): Error {
  const msg = String((err as any)?.message || err || "");
  if (isCdpTimeoutError(err)) {
    return Error(`${context}（${msg}）。页面渲染主线程繁忙或已阻塞，已快速失败以免连续卡顿；建议改用 ui_snapshot_sandbox 抓离线快照后再测量/调样式，或先确认页面是否仍响应。`);
  }
  return err instanceof Error ? err : Error(msg);
}

/** Enable a CDP domain without swallowing timeout or abort errors (only ignores benign idempotency errors). */
async function enableCdpDomain(
  chrome: Chrome,
  tabTag: string,
  method: "DOM.enable" | "CSS.enable",
  signal: AbortSignal,
): Promise<void> {
  try {
    await chrome.cdp(tabTag, method, {}, undefined, signal);
  } catch (err) {
    if (signal.aborted || isCdpTimeoutError(err)) {
      throw enhanceCdpTimeoutError(err, method);
    }
    // Non-timeout errors (e.g., domain already enabled or unsupported in mock) are safe to ignore.
  }
}

/** Disable leaked DOM/CSS domains after inspection unless a CDP live stylesheet patch depends on them or the tab already timed out. */
async function cleanupCdpDomains(
  chrome: Chrome,
  tabTag: string,
  opts: { css?: boolean; dom?: boolean; skip?: boolean },
  signal: AbortSignal,
): Promise<void> {
  if (opts.skip || signal.aborted) return;
  if (opts.css) {
    await chrome.cdp(tabTag, "CSS.disable", {}, undefined, signal).catch(() => {});
  }
  if (opts.dom) {
    await chrome.cdp(tabTag, "DOM.disable", {}, undefined, signal).catch(() => {});
  }
}

/** Query a DOM nodeId via pure CDP DOM domain (bypasses Runtime.evaluate on heavy pages). */
async function cdpQueryNode(
  chrome: Chrome,
  tabTag: string,
  selector: string,
  signal: AbortSignal,
  opts: { skipEnable?: boolean } = {},
): Promise<{ rootNodeId: number; nodeId: number }> {
  if (!opts.skipEnable) {
    await enableCdpDomain(chrome, tabTag, "DOM.enable", signal);
  }
  let doc: any;
  try {
    doc = await chrome.cdp(tabTag, "DOM.getDocument", { depth: 0, pierce: false }, undefined, signal);
  } catch (err) {
    throw enhanceCdpTimeoutError(err, "DOM.getDocument");
  }
  const rootNodeId = Number(doc?.root?.nodeId || 0);
  assert(rootNodeId > 0, "无法获取页面 DOM 根节点");
  let found: any;
  try {
    found = await chrome.cdp(tabTag, "DOM.querySelector", { nodeId: rootNodeId, selector }, undefined, signal);
  } catch (err) {
    throw enhanceCdpTimeoutError(err, "DOM.querySelector");
  }
  return { rootNodeId, nodeId: Number(found?.nodeId || 0) };
}

// ---------- P0: ui_capture_element (Lossless 2x PNG via CDP clip) ----------

export type CaptureElementResult = {
  tabTag: string;
  selector: string;
  pageUrl: string;
  pageTitle: string;
  cssRect: { x: number; y: number; width: number; height: number };
  clipRect: { x: number; y: number; width: number; height: number; scale: number };
  scale: number;
  pixelWidth: number;
  pixelHeight: number;
  format: "png";
  lossless: true;
  path: string;
  url: string;
  images: { mime: string; path: string; url: string; width: number; height: number }[];
  notice?: string;
};

export async function captureElement(
  chrome: Chrome,
  session: Session,
  args: Obj,
  signal: AbortSignal,
  hooks?: TabHooks,
  opts?: { hasActiveCdpPatch?: (tabTag: string) => boolean },
): Promise<{ value: CaptureElementResult; images: { mime: string; path: string; url: string }[] }> {
  const selector = String(args.selector || "").trim();
  assert(selector, "selector 不能为空（可填 CSS 选择器或 \"viewport\"）");
  const scaleRaw = args.scale === undefined ? 2 : Number(args.scale);
  assert(Number.isFinite(scaleRaw) && scaleRaw >= 1 && scaleRaw <= 3, "scale 必须在 1 到 3 之间（默认 2，对应 Figma 2x）");
  const scale = Math.round(scaleRaw * 100) / 100;
  const padding = args.padding === undefined ? 0 : Math.max(0, Math.min(200, Math.round(Number(args.padding) || 0)));
  const hideCursor = args.hideCursor !== false;
  const scrollIntoView = args.scrollIntoView !== false;
  const captureBeyondViewport = args.captureBeyondViewport !== false;

  const tab = await resolveUiTab(chrome, session.id, args.tab, signal, hooks);

  return await chrome.visualGate.run(async () => {
    if (hideCursor) {
      chrome.bridge.hideCursor();
    }

    const metrics = await chrome.cdp(tab.tabTag, "Page.getLayoutMetrics", {}, undefined, signal);
    const vp = metrics?.cssVisualViewport || metrics?.visualViewport || metrics?.cssLayoutViewport || metrics?.layoutViewport || {};
    const scrollX = Number(vp.pageX ?? metrics?.layoutViewport?.pageX ?? 0) || 0;
    const scrollY = Number(vp.pageY ?? metrics?.layoutViewport?.pageY ?? 0) || 0;
    const vpW = Number(vp.clientWidth ?? metrics?.cssLayoutViewport?.clientWidth ?? 1280) || 1280;
    const vpH = Number(vp.clientHeight ?? metrics?.cssLayoutViewport?.clientHeight ?? 800) || 800;

    let cssRect: { x: number; y: number; width: number; height: number } | undefined;
    let docX = 0;
    let docY = 0;

    if (selector === "viewport") {
      cssRect = { x: 0, y: 0, width: vpW, height: vpH };
      docX = scrollX;
      docY = scrollY;
    } else {
      // Primary path: pure CDP DOM.querySelector + DOM.getBoxModel (resilient on heavy pages).
      let nodeId = 0;
      let domEnabled = false;
      let timedOut = false;
      try {
        try {
          await enableCdpDomain(chrome, tab.tabTag, "DOM.enable", signal);
          domEnabled = true;
          ({ nodeId } = await cdpQueryNode(chrome, tab.tabTag, selector, signal, { skipEnable: true }));
        } catch (err) {
          if (signal.aborted || isCdpTimeoutError(err)) {
            timedOut = true;
            throw enhanceCdpTimeoutError(err, `定位元素 "${selector}" 失败`);
          }
          nodeId = 0;
        }

        if (nodeId > 0) {
          if (scrollIntoView) {
            await chrome.cdp(tab.tabTag, "DOM.scrollIntoViewIfNeeded", { nodeId }, undefined, signal).catch(() => {});
          }
          const [boxRes, freshMetrics] = await Promise.all([
            chrome.cdp(tab.tabTag, "DOM.getBoxModel", { nodeId }, undefined, signal).catch(() => undefined),
            chrome.cdp(tab.tabTag, "Page.getLayoutMetrics", {}, undefined, signal).catch(() => metrics),
          ]);
          const freshVp = freshMetrics?.cssVisualViewport || freshMetrics?.visualViewport || freshMetrics?.cssLayoutViewport || vp;
          const fx = Number(freshVp.pageX ?? scrollX) || 0;
          const fy = Number(freshVp.pageY ?? scrollY) || 0;
          const borderRect = quadToRect(boxRes?.model?.border || boxRes?.model?.content);
          if (borderRect && borderRect.width > 0 && borderRect.height > 0) {
            // CDP DOM.getBoxModel quads are already in page/document coordinates (including scroll offset).
            docX = borderRect.x;
            docY = borderRect.y;
            cssRect = {
              x: Math.round((borderRect.x - fx) * 100) / 100,
              y: Math.round((borderRect.y - fy) * 100) / 100,
              width: borderRect.width,
              height: borderRect.height,
            };
          }
        }
      } finally {
        if (domEnabled) {
          const keepDomains = !!opts?.hasActiveCdpPatch?.(tab.tabTag);
          await cleanupCdpDomains(chrome, tab.tabTag, { dom: true, skip: timedOut || keepDomains }, signal);
        }
      }

      // Fallback path for shadow DOM / pseudo-complex selectors if CDP DOM.querySelector returned 0.
      if (!cssRect) {
        const evalRect = await evalBounded<{ x: number; y: number; width: number; height: number; scrollX: number; scrollY: number } | null>(
          chrome,
          tab.tabTag,
          `(() => {
            const el = document.querySelector(${JSON.stringify(selector)});
            if (!el) return null;
            ${scrollIntoView ? 'try { el.scrollIntoView({ block: "nearest", inline: "nearest" }); } catch {}' : ""}
            const r = el.getBoundingClientRect();
            return { x: r.left, y: r.top, width: r.width, height: r.height, scrollX: window.scrollX || 0, scrollY: window.scrollY || 0 };
          })()`,
          signal,
          4000,
        );
        assert(evalRect && evalRect.width > 0 && evalRect.height > 0, `未找到可见元素或尺寸为 0：${selector}`);
        cssRect = {
          x: Math.round(evalRect.x * 100) / 100,
          y: Math.round(evalRect.y * 100) / 100,
          width: Math.round(evalRect.width * 100) / 100,
          height: Math.round(evalRect.height * 100) / 100,
        };
        docX = evalRect.x + evalRect.scrollX;
        docY = evalRect.y + evalRect.scrollY;
      }
    }

    assert(cssRect && cssRect.width > 0 && cssRect.height > 0, `目标元素 ${selector} 宽高为 0，无法截图`);

    // Page.captureScreenshot clip uses document coordinates when captureBeyondViewport=true,
    // and viewport-relative CSS coordinates when captureBeyondViewport=false.
    const baseX = captureBeyondViewport ? docX : cssRect.x;
    const baseY = captureBeyondViewport ? docY : cssRect.y;
    const clipX = Math.max(0, Math.floor(baseX - padding));
    const clipY = Math.max(0, Math.floor(baseY - padding));
    const clipW = Math.max(1, Math.ceil(cssRect.width + padding * 2));
    const clipH = Math.max(1, Math.ceil(cssRect.height + padding * 2));

    // Clamp effective scale so Chrome Skia never overflows 8192px texture limit.
    const maxEdge = Math.max(clipW, clipH);
    const effectiveScale = maxEdge * scale > 8192 ? Math.max(1, Math.floor((8192 / maxEdge) * 100) / 100) : scale;

    const clipRect = {
      x: clipX,
      y: clipY,
      width: clipW,
      height: clipH,
      scale: effectiveScale,
    };

    const shot = await chrome.cdp(
      tab.tabTag,
      "Page.captureScreenshot",
      {
        format: "png",
        fromSurface: true,
        captureBeyondViewport,
        clip: clipRect,
      },
      undefined,
      signal,
    );
    assert(typeof shot?.data === "string" && shot.data.length > 0, "Page.captureScreenshot 未返回图像数据");
    const pngBuffer = Buffer.from(shot.data, "base64");
    const meta = await sharp(pngBuffer, { limitInputPixels: 64_000_000 }).metadata();
    const pixelWidth = Number(meta.width) || Math.round(clipW * effectiveScale);
    const pixelHeight = Number(meta.height) || Math.round(clipH * effectiveScale);

    const fileName = `ui-cap-${id()}.png`;
    const filePath = await chrome.store.files.write(session, fileName, pngBuffer);
    const fileUrl = chrome.store.files.url(filePath);

    const result: CaptureElementResult = {
      tabTag: tab.tabTag,
      selector,
      pageUrl: tab.url,
      pageTitle: tab.title,
      cssRect,
      clipRect,
      scale: effectiveScale,
      pixelWidth,
      pixelHeight,
      format: "png",
      lossless: true,
      path: filePath,
      url: fileUrl,
      images: [{ mime: "image/png", path: filePath, url: fileUrl, width: pixelWidth, height: pixelHeight }],
      ...(effectiveScale < scale ? { notice: `目标区域较大，scale 自动从 ${scale} 调整为 ${effectiveScale} 以满足 8192px 安全上限` } : {}),
    };

    return {
      value: result,
      images: [{ mime: "image/png", path: filePath, url: fileUrl }],
    };
  });
}

// ---------- P1: ui_style_patch (SCSS compile + Live CDP hot injection + auto-rollback) ----------

export type StylePatchCompileEnv = {
  cwd: string;
  isWindows: boolean;
  readText: (filePath: string) => Promise<string>;
  runCommand: (command: string, timeoutSecs?: number) => Promise<{ output: string; exitCode: number; error?: string }>;
};

export type ActiveStylePatch = {
  sessionId: string;
  tabTag: string;
  patchId: string;
  mode: "cdp_stylesheet" | "style_tag";
  styleSheetId?: string;
  scssPath?: string;
  cssBytes: number;
  cssHash: string;
  appliedAt: number;
  chrome: Chrome;
};

/** Build a safe cross-platform shell command to compile an SCSS/SASS file via local or global sass. */
export function buildSassCompileCommand(
  scssPath: string,
  loadPaths: string[],
  isWindows: boolean,
): string {
  const lpFlags = loadPaths.filter(Boolean);
  if (isWindows) {
    const psQuote = (s: string) => `'${s.replace(/'/g, "''")}'`;
    const loadArgs = lpFlags.map((p) => `--load-path=${psQuote(p)}`).join(" ");
    const fileDir = dirname(scssPath);
    return [
      `$ErrorActionPreference = 'Stop'`,
      `$dir = ${psQuote(fileDir)}`,
      `$bin = $null`,
      `for ($i = 0; $i -lt 8 -and $dir; $i++) {`,
      `  $cand = Join-Path $dir 'node_modules\\.bin\\sass.cmd'`,
      `  if (Test-Path $cand) { $bin = $cand; break }`,
      `  $parent = Split-Path $dir -Parent`,
      `  if ($parent -eq $dir) { break }`,
      `  $dir = $parent`,
      `}`,
      `if ($bin) { & $bin --no-source-map --style=expanded ${loadArgs} ${psQuote(scssPath)} }`,
      `elseif (Get-Command sass -ErrorAction SilentlyContinue) { & sass --no-source-map --style=expanded ${loadArgs} ${psQuote(scssPath)} }`,
      `else { & npx --no-install sass --no-source-map --style=expanded ${loadArgs} ${psQuote(scssPath)} }`,
    ].join("; ");
  }
  const shQuote = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  const loadArgs = lpFlags.map((p) => `--load-path=${shQuote(p)}`).join(" ");
  const fileDir = dirname(scssPath);
  return [
    `d=${shQuote(fileDir)}; bin=""`,
    `for i in 1 2 3 4 5 6 7 8; do`,
    `  if [ -x "$d/node_modules/.bin/sass" ]; then bin="$d/node_modules/.bin/sass"; break; fi`,
    `  if [ -f "$d/node_modules/sass/sass.js" ]; then bin="node $d/node_modules/sass/sass.js"; break; fi`,
    `  p=$(dirname "$d"); [ "$p" = "$d" ] && break; d="$p"`,
    `done`,
    `if [ -n "$bin" ]; then $bin --no-source-map --style=expanded ${loadArgs} ${shQuote(scssPath)};`,
    `elif command -v sass >/dev/null 2>&1; then sass --no-source-map --style=expanded ${loadArgs} ${shQuote(scssPath)};`,
    `else npx --no-install sass --no-source-map --style=expanded ${loadArgs} ${shQuote(scssPath)}; fi`,
  ].join(" ");
}

/** Compile a local `.scss`/`.sass`/`.css` file into CSS text using the execution environment's sass compiler. */
export async function compileStylesheetFile(
  filePath: string,
  env: StylePatchCompileEnv,
  extraLoadPaths: string[] = [],
): Promise<{ css: string; compiledFrom: "css" | "sass"; durationMs: number }> {
  const started = Date.now();
  const ext = extname(filePath).toLowerCase();
  if (ext === ".css") {
    const css = await env.readText(filePath);
    return { css, compiledFrom: "css", durationMs: Date.now() - started };
  }
  assert(ext === ".scss" || ext === ".sass", `不支持的样式文件扩展名：${ext || "(无)"}（支持 .css、.scss、.sass）`);

  const fileDir = dirname(filePath);
  const loadPaths = [...new Set([fileDir, env.cwd, ...extraLoadPaths].filter(Boolean))];
  const cmd = buildSassCompileCommand(filePath, loadPaths, env.isWindows);
  const res = await env.runCommand(cmd, 45);
  if (res.exitCode !== 0 || res.error) {
    const detail = clip(String(res.output || res.error || "sass 编译失败").trim(), 2000);
    if (/not found|ENOENT|could not determine executable|command not found|not recognized/i.test(detail)) {
      throw Error(`未在项目 node_modules 或 PATH 中找到 sass 编译器，无法编译 ${filePath}（可直接传入编译后的 css 字符串，或在项目安装 sass 后重试）。原始输出：${detail}`);
    }
    throw Error(`SCSS 编译失败（${filePath}）：\n${detail}`);
  }
  return { css: res.output, compiledFrom: "sass", durationMs: Date.now() - started };
}

/** Session-scoped tracker for live CSS patches with guaranteed exit cleanup to prevent false positives. */
export class UiPatchRegistry {
  private patches = new Map<string, ActiveStylePatch>();

  private key(sessionId: string, tabTag: string, patchId: string) {
    return `${sessionId}::${tabTag}::${patchId}`;
  }

  list(sessionId: string, tabTag?: string): ActiveStylePatch[] {
    const out: ActiveStylePatch[] = [];
    for (const p of this.patches.values()) {
      if (p.sessionId !== sessionId) continue;
      if (tabTag && p.tabTag !== tabTag) continue;
      out.push(p);
    }
    return out;
  }

  activeCount(sessionId: string): number {
    let n = 0;
    for (const p of this.patches.values()) {
      if (p.sessionId === sessionId) n++;
    }
    return n;
  }

  hasCdpPatch(sessionId: string, tabTag: string): boolean {
    for (const p of this.patches.values()) {
      if (p.sessionId === sessionId && p.tabTag === tabTag && p.mode === "cdp_stylesheet") return true;
    }
    return false;
  }

  async apply(opts: {
    sessionId: string;
    chrome: Chrome;
    tabTag: string;
    patchId: string;
    css: string;
    scssPath?: string;
    preferredMode?: "cdp_stylesheet" | "style_tag";
    signal: AbortSignal;
  }): Promise<ActiveStylePatch> {
    const safeId = opts.patchId.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64) || "default";
    const k = this.key(opts.sessionId, opts.tabTag, safeId);
    const existing = this.patches.get(k);
    const cssHash = createHash("sha1").update(opts.css).digest("hex").slice(0, 12);
    const cssBytes = Buffer.byteLength(opts.css, "utf8");
    const preferred = opts.preferredMode || "cdp_stylesheet";

    let usedMode: "cdp_stylesheet" | "style_tag" = preferred;
    let styleSheetId: string | undefined;

    if (preferred === "cdp_stylesheet") {
      try {
        await enableCdpDomain(opts.chrome, opts.tabTag, "DOM.enable", opts.signal);
        await enableCdpDomain(opts.chrome, opts.tabTag, "CSS.enable", opts.signal);
        if (existing?.mode === "cdp_stylesheet" && existing.styleSheetId) {
          try {
            await opts.chrome.cdp(
              opts.tabTag,
              "CSS.setStyleSheetText",
              { styleSheetId: existing.styleSheetId, text: opts.css },
              undefined,
              opts.signal,
            );
            styleSheetId = existing.styleSheetId;
          } catch {
            // Frame may have navigated; recreate stylesheet below.
          }
        }
        if (!styleSheetId) {
          const tree = await opts.chrome.cdp(opts.tabTag, "Page.getFrameTree", {}, undefined, opts.signal);
          const frameId = tree?.frameTree?.frame?.id;
          assert(frameId, "Missing main frameId for CSS.createStyleSheet");
          const created = await opts.chrome.cdp(opts.tabTag, "CSS.createStyleSheet", { frameId }, undefined, opts.signal);
          styleSheetId = String(created?.styleSheetId || "");
          assert(styleSheetId, "CSS.createStyleSheet returned empty styleSheetId");
          await opts.chrome.cdp(
            opts.tabTag,
            "CSS.setStyleSheetText",
            { styleSheetId, text: opts.css },
            undefined,
            opts.signal,
          );
        }
        // Clean up any stale style_tag with the same patchId if mode switched.
        if (existing?.mode === "style_tag") {
          await this.removeStyleTag(opts.chrome, opts.tabTag, safeId, opts.signal).catch(() => {});
        }
      } catch {
        // Fall back transparently to <style data-vega-ui-patch="..."> injection.
        usedMode = "style_tag";
        styleSheetId = undefined;
      }
    }

    if (usedMode === "style_tag") {
      await evalBounded(
        opts.chrome,
        opts.tabTag,
        `(() => {
          const id = ${JSON.stringify("vega-ui-patch-" + safeId)};
          let el = document.getElementById(id);
          if (!el) {
            el = document.createElement("style");
            el.id = id;
            el.setAttribute("data-vega-ui-patch", ${JSON.stringify(safeId)});
            (document.head || document.documentElement).appendChild(el);
          }
          el.textContent = ${JSON.stringify(opts.css)};
          return true;
        })()`,
        opts.signal,
        4000,
      );
      if (existing?.mode === "cdp_stylesheet" && existing.styleSheetId) {
        await opts.chrome
          .cdp(opts.tabTag, "CSS.setStyleSheetText", { styleSheetId: existing.styleSheetId, text: "" }, undefined, opts.signal)
          .catch(() => {});
      }
    }

    const record: ActiveStylePatch = {
      sessionId: opts.sessionId,
      tabTag: opts.tabTag,
      patchId: safeId,
      mode: usedMode,
      ...(styleSheetId ? { styleSheetId } : {}),
      ...(opts.scssPath ? { scssPath: opts.scssPath } : {}),
      cssBytes,
      cssHash,
      appliedAt: Date.now(),
      chrome: opts.chrome,
    };
    this.patches.set(k, record);
    return record;
  }

  private async removeStyleTag(chrome: Chrome, tabTag: string, patchId: string | undefined, signal: AbortSignal) {
    const expr = patchId
      ? `(() => {
          const el = document.querySelector('style[data-vega-ui-patch=' + JSON.stringify(${JSON.stringify(patchId)}) + ']');
          if (el) { el.remove(); return 1; }
          return 0;
        })()`
      : `(() => {
          const els = document.querySelectorAll('style[data-vega-ui-patch]');
          els.forEach((e) => e.remove());
          return els.length;
        })()`;
    await evalBounded(chrome, tabTag, expr, signal, 3000);
  }

  async clear(opts: {
    sessionId: string;
    chrome?: Chrome;
    tabTag?: string;
    patchId?: string;
    signal?: AbortSignal;
  }): Promise<{ cleared: string[]; remaining: number }> {
    const safeId = opts.patchId ? opts.patchId.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64) : undefined;
    const targets = this.list(opts.sessionId, opts.tabTag).filter((p) => !safeId || p.patchId === safeId);
    const cleared: string[] = [];
    const sig = opts.signal ? AbortSignal.any([opts.signal, AbortSignal.timeout(4000)]) : AbortSignal.timeout(4000);

    for (const p of targets) {
      if (p.mode === "cdp_stylesheet" && p.styleSheetId) {
        await p.chrome
          .cdp(p.tabTag, "CSS.setStyleSheetText", { styleSheetId: p.styleSheetId, text: "" }, undefined, sig)
          .catch(() => {});
      }
      await this.removeStyleTag(p.chrome, p.tabTag, p.patchId, sig).catch(() => {});
      this.patches.delete(this.key(p.sessionId, p.tabTag, p.patchId));
      cleared.push(`${p.tabTag}:${p.patchId}`);
    }

    // Even if registry had no record (e.g., after reload/resume), still sweep DOM style tags on specified tab.
    if (opts.chrome && opts.tabTag && targets.length === 0) {
      await this.removeStyleTag(opts.chrome, opts.tabTag, safeId, sig).catch(() => {});
    }

    return { cleared, remaining: this.activeCount(opts.sessionId) };
  }

  /** Best-effort cleanup called when a `ui_polish_agent` session exits or aborts. */
  async clearSession(sessionId: string): Promise<number> {
    if (!this.activeCount(sessionId)) return 0;
    const res = await this.clear({ sessionId }).catch(() => ({ cleared: [] as string[], remaining: 0 }));
    return res.cleared.length;
  }
}

export async function runStylePatch(
  registry: UiPatchRegistry,
  chrome: Chrome,
  session: Session,
  args: Obj,
  compileEnv: StylePatchCompileEnv,
  signal: AbortSignal,
  hooks?: TabHooks,
) {
  const op = String(args.op || "apply").trim();
  const patchId = typeof args.patchId === "string" && args.patchId.trim() ? args.patchId.trim() : "default";

  if (op === "list") {
    const active = registry.list(session.id, typeof args.tab === "string" && args.tab.trim() ? args.tab.trim() : undefined);
    return {
      op: "list",
      activeCount: active.length,
      patches: active.map((p) => ({
        patchId: p.patchId,
        tabTag: p.tabTag,
        mode: p.mode,
        ...(p.scssPath ? { scssPath: p.scssPath } : {}),
        cssBytes: p.cssBytes,
        cssHash: p.cssHash,
        appliedAt: p.appliedAt,
      })),
      ...(active.length > 0
        ? { warning: `当前仍有 ${active.length} 个活跃的热注入补丁；真包构建验收前请务必调用 ui_style_patch(op="clear") 清理，避免假阳性！` }
        : {}),
    };
  }

  if (op === "clear") {
    const tabTag = typeof args.tab === "string" && args.tab.trim() ? args.tab.trim() : undefined;
    const specificPatch = typeof args.patchId === "string" && args.patchId.trim() ? args.patchId.trim() : undefined;
    const res = await registry.clear({
      sessionId: session.id,
      chrome,
      tabTag,
      patchId: specificPatch,
      signal,
    });
    return {
      op: "clear",
      cleared: res.cleared,
      activeCount: res.remaining,
      ok: true,
    };
  }

  assert(op === "apply", `不支持的 ui_style_patch op：${op}（支持 apply、clear、list）`);
  const hasCss = typeof args.css === "string" && args.css.length > 0;
  const hasScssPath = typeof args.scssPath === "string" && args.scssPath.trim().length > 0;
  assert(hasCss || hasScssPath, "op=\"apply\" 需要传入 css 字符串或 scssPath 本地样式文件路径");

  let compiledCss = "";
  let compiledFrom: "inline" | "css" | "sass" = "inline";
  let compileDurationMs = 0;
  let scssPath: string | undefined;

  if (hasScssPath) {
    scssPath = String(args.scssPath).trim();
    const extraLoadPaths = Array.isArray(args.loadPaths) ? args.loadPaths.map(String) : [];
    const compiled = await compileStylesheetFile(scssPath, compileEnv, extraLoadPaths);
    compiledCss = compiled.css;
    compiledFrom = compiled.compiledFrom;
    compileDurationMs = compiled.durationMs;
    if (hasCss) compiledCss += "\n" + String(args.css);
  } else {
    compiledCss = String(args.css);
  }

  assert(Buffer.byteLength(compiledCss, "utf8") <= 2 << 20, "注入的 CSS 超过 2MiB 上限");

  const tab = await resolveUiTab(chrome, session.id, args.tab, signal, hooks);
  const preferredMode = args.mode === "style_tag" ? "style_tag" : "cdp_stylesheet";
  const applied = await registry.apply({
    sessionId: session.id,
    chrome,
    tabTag: tab.tabTag,
    patchId,
    css: compiledCss,
    scssPath,
    preferredMode,
    signal,
  });

  // Engineering guardrail warning when overrides grow large or use fragile SVG filter hacks.
  const lineCount = compiledCss.split(/\r?\n/).length;
  const warnings: string[] = [];
  if (lineCount > 200) {
    warnings.push(`当前补丁样式已达 ${lineCount} 行（超过 150~200 行工程护栏阈值）；建议评估是否应给原组件暴露 CSS 变量或皮肤 Props 替代外层硬覆盖。`);
  }
  if (/filter\s*:\s*[^;]*brightness\s*\(\s*0\s*\)\s*invert/i.test(compiledCss)) {
    warnings.push("检测到 filter: brightness(0) invert(...) 改色 hack；若用于内联 SVG 图标，优先建议组件暴露 currentColor/CSS 变量。");
  }

  return {
    op: "apply",
    ok: true,
    tabTag: tab.tabTag,
    patchId: applied.patchId,
    mode: applied.mode,
    compiledFrom,
    compileDurationMs,
    ...(scssPath ? { scssPath } : {}),
    cssBytes: applied.cssBytes,
    cssLines: lineCount,
    cssHash: applied.cssHash,
    activeCount: registry.activeCount(session.id),
    ...(warnings.length ? { warnings } : {}),
    reminder: "热注入仅作用于当前浏览器内存，不会修改线上真包；视觉调齐并落盘源码后，真包验收前须调用 ui_style_patch(op=\"clear\") 清理。",
  };
}

// ---------- P1: ui_inspect_styles (CDP Cascade Attribution + Layout Health Audit) ----------

export type CascadeRuleAttribution = {
  property: string;
  computedValue: string;
  winnerSource: "inline" | "author" | "injected" | "user-agent" | "inherited" | "default";
  winnerValue?: string;
  selector?: string;
  important?: boolean;
  sourceUrl?: string;
  line?: number;
  blockedByInline?: boolean;
  overriddenCount?: number;
};

export type LayoutHealthAudit = {
  occlusions: {
    selector: string;
    tag: string;
    coveredBy: string;
    coveredByZIndex: string;
    occludedRatio: number;
    rect: { x: number; y: number; width: number; height: number };
  }[];
  overflows: {
    selector: string;
    axis: "x" | "y" | "both";
    scrollWidth: number;
    clientWidth: number;
    scrollHeight: number;
    clientHeight: number;
    overflowX: string;
    overflowY: string;
  }[];
  ancestors: {
    selector: string;
    flags: string[];
    rect: { x: number; y: number; width: number; height: number };
  }[];
  hardWalls: {
    kind: "INLINE_STYLE_BLOCKED" | "INLINE_SVG_COLOR" | "BODY_PORTAL_OVERLAY" | "VIRTUALIZED_LIST_INLINE";
    selector: string;
    property?: string;
    detail: string;
    recommendation: string;
  }[];
  skippedReason?: string;
};

/** Parse CDP CSS.getMatchedStylesForNode output into clean per-property cascade winners. */
export function buildCascadeAttribution(
  matched: Obj | undefined,
  computedMap: Record<string, string>,
  properties: readonly string[],
  styleSheetUrls: ReadonlyMap<string, string>,
): {
  inlineStyles: Record<string, string>;
  cascade: Record<string, CascadeRuleAttribution>;
} {
  const inlineStyles: Record<string, string> = {};
  const inlineImportant = new Set<string>();
  for (const prop of matched?.inlineStyle?.cssProperties || []) {
    if (!prop?.name || prop.disabled || prop.parsedOk === false) continue;
    const name = String(prop.name).toLowerCase();
    inlineStyles[name] = String(prop.value ?? "").trim();
    if (prop.important) inlineImportant.add(name);
  }

  type Candidate = {
    source: CascadeRuleAttribution["winnerSource"];
    value: string;
    selector?: string;
    important: boolean;
    sourceUrl?: string;
    line?: number;
    order: number;
  };
  const byProp = new Map<string, Candidate[]>();
  const addCandidate = (propName: string, cand: Candidate) => {
    const list = byProp.get(propName) || [];
    list.push(cand);
    byProp.set(propName, list);
  };

  let order = 0;
  // Matched CSS rules (Chrome returns them roughly from least-specific to most-specific).
  for (const match of matched?.matchedCSSRules || []) {
    const rule = match?.rule;
    if (!rule?.style?.cssProperties) continue;
    const origin = String(rule.origin || "regular");
    const source: CascadeRuleAttribution["winnerSource"] =
      origin === "user-agent" ? "user-agent" : origin === "inspector" || origin === "injected" ? "injected" : "author";
    const selector = String(rule.selectorList?.text || "").trim() || undefined;
    const sheetId = rule.styleSheetId ? String(rule.styleSheetId) : "";
    const sourceUrl = sheetId ? styleSheetUrls.get(sheetId) || (origin === "inspector" ? "<live-patch>" : undefined) : undefined;
    const line = typeof rule.selectorList?.range?.startLine === "number" ? rule.selectorList.range.startLine + 1 : undefined;

    for (const p of rule.style.cssProperties) {
      if (!p?.name || p.disabled || p.parsedOk === false || !p.range) continue;
      const name = String(p.name).toLowerCase();
      addCandidate(name, {
        source,
        value: String(p.value ?? "").trim(),
        selector,
        important: Boolean(p.important),
        sourceUrl,
        line,
        order: ++order,
      });
    }
  }

  // Inline style overrides regular author rules unless overridden by an author `!important`.
  for (const [name, value] of Object.entries(inlineStyles)) {
    addCandidate(name, {
      source: "inline",
      value,
      selector: 'element.style (inline)',
      important: inlineImportant.has(name),
      order: ++order,
    });
  }

  // Inherited rules (lowest priority, closest ancestor wins).
  const inheritedEntries = Array.isArray(matched?.inherited) ? matched.inherited : [];
  for (let depth = 0; depth < inheritedEntries.length; depth++) {
    const inh = inheritedEntries[depth];
    for (const p of inh?.inlineStyle?.cssProperties || []) {
      if (!p?.name || p.disabled || p.parsedOk === false) continue;
      const name = String(p.name).toLowerCase();
      if (!byProp.has(name)) {
        addCandidate(name, {
          source: "inherited",
          value: String(p.value ?? "").trim(),
          selector: `ancestor[${depth + 1}] inline style`,
          important: Boolean(p.important),
          order: -1000 - depth,
        });
      }
    }
    for (const match of inh?.matchedCSSRules || []) {
      const rule = match?.rule;
      if (!rule?.style?.cssProperties) continue;
      const selector = String(rule.selectorList?.text || "").trim() || `ancestor[${depth + 1}]`;
      for (const p of rule.style.cssProperties) {
        if (!p?.name || p.disabled || p.parsedOk === false || !p.range) continue;
        const name = String(p.name).toLowerCase();
        if (!byProp.has(name)) {
          addCandidate(name, {
            source: "inherited",
            value: String(p.value ?? "").trim(),
            selector: `inherited from ${selector}`,
            important: Boolean(p.important),
            order: -2000 - depth,
          });
        }
      }
    }
  }

  const rankOf = (c: Candidate) => {
    if (c.source === "inherited") return c.order;
    const base = c.source === "inline" ? 4000 : c.source === "injected" ? 3000 : c.source === "author" ? 2000 : 1000;
    return (c.important ? 10000 : 0) + base + c.order;
  };

  const cascade: Record<string, CascadeRuleAttribution> = {};
  for (const rawProp of properties) {
    const prop = toKebabCase(rawProp);
    const computedValue = computedMap[prop] ?? "";
    const candidates = byProp.get(prop) || [];
    if (!candidates.length) {
      cascade[prop] = { property: prop, computedValue, winnerSource: "default" };
      continue;
    }
    const sorted = [...candidates].sort((a, b) => rankOf(b) - rankOf(a));
    const win = sorted[0];
    cascade[prop] = {
      property: prop,
      computedValue,
      winnerSource: win.source,
      winnerValue: win.value,
      ...(win.selector ? { selector: win.selector } : {}),
      ...(win.important ? { important: true } : {}),
      ...(win.sourceUrl ? { sourceUrl: win.sourceUrl } : {}),
      ...(win.line ? { line: win.line } : {}),
      ...(win.source === "inline" ? { blockedByInline: true } : {}),
      ...(sorted.length > 1 ? { overriddenCount: sorted.length - 1 } : {}),
    };
  }

  return { inlineStyles, cascade };
}

/** Container-scoped read-only health audit JS expression (strictly bounded, never scans full heavy DOM). */
function buildHealthAuditExpression(selector: string, maxChildren: number, relativeTo?: string, includeSelectorSources = true): string {
  return `(() => {
    const root = document.querySelector(${JSON.stringify(selector)});
    if (!root) return { found: false };
    const relEl = ${relativeTo ? `document.querySelector(${JSON.stringify(relativeTo)})` : "null"};
    const relRect = relEl ? relEl.getBoundingClientRect() : null;
    const matchCount = document.querySelectorAll(${JSON.stringify(selector)}).length;
    const cssPath = (el) => {
      if (!el || el.nodeType !== 1) return "";
      const tag = el.tagName.toLowerCase();
      if (el.id) return tag + "#" + el.id;
      const cls = typeof el.className === "string"
        ? el.className.trim().split(/\\s+/).filter(Boolean).slice(0, 2).map((c) => "." + c).join("")
        : "";
      return tag + cls;
    };
    const r0 = root.getBoundingClientRect();
    const cs0 = getComputedStyle(root);
    const visible = r0.width > 0 && r0.height > 0 && cs0.display !== "none" && cs0.visibility !== "hidden" && parseFloat(cs0.opacity || "1") > 0;

    // 1. Ancestor impact chain up to <html>
    const ancestors = [];
    let cur = root.parentElement;
    let depth = 0;
    while (cur && depth < 25) {
      const cs = getComputedStyle(cur);
      const flags = [];
      if (cs.transform && cs.transform !== "none") flags.push("transform:" + cs.transform);
      if (cs.zoom && cs.zoom !== "1" && cs.zoom !== "normal") flags.push("zoom:" + cs.zoom);
      if (cs.filter && cs.filter !== "none") flags.push("filter:" + cs.filter);
      if (cs.backdropFilter && cs.backdropFilter !== "none") flags.push("backdrop-filter:" + cs.backdropFilter);
      if (["hidden", "clip", "scroll", "auto"].includes(cs.overflow) || ["hidden", "clip"].includes(cs.overflowX) || ["hidden", "clip"].includes(cs.overflowY)) {
        flags.push("overflow:" + cs.overflowX + "/" + cs.overflowY);
      }
      if (cs.willChange && cs.willChange !== "auto") flags.push("will-change:" + cs.willChange);
      if (cs.contain && cs.contain !== "none") flags.push("contain:" + cs.contain);
      if (["fixed", "sticky", "absolute", "relative"].includes(cs.position) && (cs.zIndex !== "auto" || cs.position === "fixed" || cs.position === "sticky")) {
        flags.push("position:" + cs.position + (cs.zIndex !== "auto" ? "(z=" + cs.zIndex + ")" : ""));
      }
      if (parseFloat(cs.opacity || "1") < 1) flags.push("opacity:" + cs.opacity);
      if (flags.length) {
        const ar = cur.getBoundingClientRect();
        ancestors.push({
          selector: cssPath(cur),
          flags,
          rect: { x: Math.round(ar.left * 10) / 10, y: Math.round(ar.top * 10) / 10, width: Math.round(ar.width * 10) / 10, height: Math.round(ar.height * 10) / 10 },
        });
      }
      cur = cur.parentElement;
      depth++;
    }

    // 2. Bounded descendant scan for overflows, occlusions, and hard walls
    const occlusions = [];
    const overflows = [];
    const hardWalls = [];
    const checkOverflow = (el) => {
      if (overflows.length >= 20) return;
      const cs = getComputedStyle(el);
      const ox = el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0;
      const oy = el.scrollHeight > el.clientHeight + 2 && el.clientHeight > 0 && (cs.overflowY === "hidden" || cs.overflowY === "clip");
      if (ox || oy) {
        overflows.push({
          selector: cssPath(el),
          axis: ox && oy ? "both" : ox ? "x" : "y",
          scrollWidth: Math.round(el.scrollWidth),
          clientWidth: Math.round(el.clientWidth),
          scrollHeight: Math.round(el.scrollHeight),
          clientHeight: Math.round(el.clientHeight),
          overflowX: cs.overflowX,
          overflowY: cs.overflowY,
        });
      }
    };
    checkOverflow(root);

    const nodes = [root, ...Array.from(root.querySelectorAll("input, button, a, img, svg, [role], td, th, li, h1, h2, h3, h4, span, div")).slice(0, ${Math.max(10, Math.min(120, maxChildren * 2))})];
    const seenOcc = new Set();
    let svgHardcodedCount = 0;
    let virtualizedRowCount = 0;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;

    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      if (i > 0) checkOverflow(el);
      const tag = el.tagName.toLowerCase();

      // Detect inline hardcoded SVG fill/stroke colors
      if (tag === "svg" && svgHardcodedCount < 3) {
        const painted = el.querySelectorAll("[fill], [stroke]");
        for (const p of painted) {
          const f = (p.getAttribute("fill") || "").trim();
          const s = (p.getAttribute("stroke") || "").trim();
          const isHardHex = (v) => /^#[0-9a-f]{3,8}$/i.test(v) || /^rgba?\\(/i.test(v);
          if (isHardHex(f) || isHardHex(s)) {
            svgHardcodedCount++;
            hardWalls.push({
              kind: "INLINE_SVG_COLOR",
              selector: cssPath(el),
              property: isHardHex(f) ? "fill" : "stroke",
              detail: "内联 SVG 硬编码颜色（" + (isHardHex(f) ? "fill=" + f : "stroke=" + s) + "），外层 CSS color 无法直接改色",
              recommendation: "建议将组件 SVG 改为 fill=currentColor 或暴露 CSS 变量，避免使用脆弱的 filter: brightness(0) invert(...) hack",
            });
            break;
          }
        }
      }

      // Detect react-window / virtualized list rows (position:absolute + inline height + inline top/transform)
      if (el.style && el.style.height && el.style.position === "absolute" && (el.style.top || el.style.transform)) {
        virtualizedRowCount++;
      }

      // Occlusion check via elementFromPoint on visible interactive/media elements inside viewport
      if (occlusions.length < 15 && ["input", "button", "a", "img", "svg"].includes(tag) || (i === 0 && occlusions.length < 15)) {
        const r = el.getBoundingClientRect();
        if (r.width >= 4 && r.height >= 4 && r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh) {
          const cx = Math.min(vw - 1, Math.max(0, r.left + r.width / 2));
          const cy = Math.min(vh - 1, Math.max(0, r.top + r.height / 2));
          const hit = document.elementFromPoint(cx, cy);
          if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) {
            const hr = hit.getBoundingClientRect();
            const ix0 = Math.max(r.left, hr.left), iy0 = Math.max(r.top, hr.top);
            const ix1 = Math.min(r.right, hr.right), iy1 = Math.min(r.bottom, hr.bottom);
            const inter = Math.max(0, ix1 - ix0) * Math.max(0, iy1 - iy0);
            const area = Math.max(1, r.width * r.height);
            const ratio = Math.min(1, inter / area);
            const key = cssPath(el) + "<-" + cssPath(hit);
            if (ratio >= 0.15 && !seenOcc.has(key)) {
              seenOcc.add(key);
              occlusions.push({
                selector: cssPath(el),
                tag,
                coveredBy: cssPath(hit),
                coveredByZIndex: getComputedStyle(hit).zIndex,
                occludedRatio: Math.round(ratio * 100) / 100,
                rect: { x: Math.round(r.left * 10) / 10, y: Math.round(r.top * 10) / 10, width: Math.round(r.width * 10) / 10, height: Math.round(r.height * 10) / 10 },
              });
            }
          }
        }
      }
    }

    if (virtualizedRowCount >= 2) {
      hardWalls.push({
        kind: "VIRTUALIZED_LIST_INLINE",
        selector: cssPath(root),
        property: "height",
        detail: "检测到 " + virtualizedRowCount + " 个带内联 position:absolute + height/top 的虚拟列表项（如 react-window），外层 CSS 改行高会导致重叠或截断",
        recommendation: "须在组件层修改 itemHeight / itemSize 属性（或暴露 prop），勿用纯外层 CSS 强改虚拟列表行高",
      });
    }

    // Check if root itself or a visible overlapping popup is portaled directly under document.body
    if (root.parentElement === document.body) {
      hardWalls.push({
        kind: "BODY_PORTAL_OVERLAY",
        selector: cssPath(root),
        detail: "目标元素直接挂载在 document.body 下（Portal 浮层），组件局部作用域 SCSS 选择器无法命中",
        recommendation: "需确认浮层是否提供 popupClassName / getPopupContainer，避免给 body 挂全局类污染其他页面",
      });
    }

    const rootOcc = occlusions.find((o) => o.selector === cssPath(root));
    const rootOvf = {
      overflowX: { overflow: root.scrollWidth > root.clientWidth + 1 && root.clientWidth > 0, scrollWidth: Math.round(root.scrollWidth), clientWidth: Math.round(root.clientWidth) },
      overflowY: { overflow: root.scrollHeight > root.clientHeight + 2 && root.clientHeight > 0 && (cs0.overflowY === "hidden" || cs0.overflowY === "clip"), scrollHeight: Math.round(root.scrollHeight), clientHeight: Math.round(root.clientHeight) },
    };

    // Lightweight selector -> stylesheet href map for author rule attribution (only needed when cascade attribution is enabled).
    const selectorSources = {};
    if (${includeSelectorSources ? "true" : "false"}) {
      try {
        const sheets = Array.from(document.styleSheets || []);
        let inspectedRules = 0;
        for (const sheet of sheets) {
          if (inspectedRules > 4000) break;
          const ownerNode = sheet.ownerNode;
          const href = sheet.href || (ownerNode && ownerNode.getAttribute && ownerNode.getAttribute("data-vega-ui-patch") ? "<live-patch:" + ownerNode.getAttribute("data-vega-ui-patch") + ">" : "<inline-style>");
          let rules;
          try { rules = sheet.cssRules; } catch { continue; }
          if (!rules) continue;
          const walkRules = (list) => {
            for (const rule of list) {
              if (++inspectedRules > 4000) return;
              if (rule.selectorText) {
                try {
                  if (root.matches(rule.selectorText)) {
                    selectorSources[rule.selectorText.replace(/\\s+/g, " ").trim()] = href;
                  }
                } catch {}
              } else if (rule.cssRules) {
                walkRules(rule.cssRules);
              }
            }
          };
          walkRules(rules);
        }
      } catch {}
    }

    return {
      found: true,
      matchCount,
      visible,
      rect: { x: Math.round(r0.left * 10) / 10, y: Math.round(r0.top * 10) / 10, width: Math.round(r0.width * 10) / 10, height: Math.round(r0.height * 10) / 10 },
      ...(relRect ? { relativeRect: { x: Math.round((r0.left - relRect.left) * 10) / 10, y: Math.round((r0.top - relRect.top) * 10) / 10, width: Math.round(r0.width * 10) / 10, height: Math.round(r0.height * 10) / 10 } } : {}),
      rootOccludedRatio: rootOcc?.occludedRatio ?? 0,
      rootOccludedBy: rootOcc?.coveredBy,
      ...rootOvf,
      selectorSources,
      healthAudit: { occlusions, overflows, ancestors, hardWalls },
    };
  })()`;
}

export type InspectStylesResult = {
  tabTag: string;
  selector: string;
  found: boolean;
  matchCount: number;
  visible: boolean;
  rect?: { x: number; y: number; width: number; height: number };
  relativeRect?: { x: number; y: number; width: number; height: number };
  boxModel?: {
    content?: { x: number; y: number; width: number; height: number };
    padding?: { x: number; y: number; width: number; height: number };
    border?: { x: number; y: number; width: number; height: number };
    margin?: { x: number; y: number; width: number; height: number };
  };
  computedStyles: Record<string, string>;
  inlineStyles: Record<string, string>;
  inlineBlockedProperties: string[];
  cascade?: Record<string, CascadeRuleAttribution>;
  rootOccludedRatio?: number;
  rootOccludedBy?: string;
  rootOverflowX?: { overflow: boolean; scrollWidth: number; clientWidth: number };
  rootOverflowY?: { overflow: boolean; scrollHeight: number; clientHeight: number };
  healthAudit?: LayoutHealthAudit;
  healthSummary: {
    pass: boolean;
    occlusionCount: number;
    overflowCount: number;
    hardWallCount: number;
    ancestorRiskCount: number;
  };
};

export type InspectStylesBatchResult = {
  tabTag: string;
  items: InspectStylesResult[];
};

type InspectTarget = {
  selector: string;
  properties: string[];
  includeCascade: boolean;
  includeHealthAudit: boolean;
  maxChildren: number;
};

/** Zero-CDP-domain lightweight batch probe (1 Runtime.evaluate round-trip, no DOM.enable / CSS.enable overhead). */
function buildLightStyleProbeExpression(
  targets: readonly { selector: string; properties: readonly string[] }[],
  relativeTo?: string,
): string {
  return `(() => {
    const relEl = ${relativeTo ? `document.querySelector(${JSON.stringify(relativeTo)})` : "null"};
    const relRect = relEl ? relEl.getBoundingClientRect() : null;
    const round1 = (v) => Math.round(v * 10) / 10;
    const num = (v) => { const n = parseFloat(v || "0"); return Number.isFinite(n) ? n : 0; };
    const targets = ${JSON.stringify(targets)};
    return targets.map((t) => {
      let el = null;
      let matchCount = 0;
      try {
        const list = document.querySelectorAll(t.selector);
        matchCount = list.length;
        el = list[0] || null;
      } catch {
        return { found: false, matchCount: 0 };
      }
      if (!el) return { found: false, matchCount: 0 };
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const visible = r.width > 0 && r.height > 0 && cs.display !== "none" && cs.visibility !== "hidden" && parseFloat(cs.opacity || "1") > 0;
      const computedStyles = {};
      for (const prop of t.properties) {
        const v = cs.getPropertyValue(prop);
        if (v !== undefined && v !== null) computedStyles[prop] = String(v).trim();
      }
      const inlineStyles = {};
      if (el.style) {
        for (let i = 0; i < el.style.length; i++) {
          const name = String(el.style[i] || "").toLowerCase();
          if (name) inlineStyles[name] = String(el.style.getPropertyValue(name) || "").trim();
        }
      }
      const bl = num(cs.borderLeftWidth), br = num(cs.borderRightWidth), bt = num(cs.borderTopWidth), bb = num(cs.borderBottomWidth);
      const pl = num(cs.paddingLeft), pr = num(cs.paddingRight), pt = num(cs.paddingTop), pb = num(cs.paddingBottom);
      const ml = num(cs.marginLeft), mr = num(cs.marginRight), mt = num(cs.marginTop), mb = num(cs.marginBottom);
      const rect = { x: round1(r.left), y: round1(r.top), width: round1(r.width), height: round1(r.height) };
      const border = rect;
      const padding = { x: round1(r.left + bl), y: round1(r.top + bt), width: round1(Math.max(0, r.width - bl - br)), height: round1(Math.max(0, r.height - bt - bb)) };
      const content = { x: round1(r.left + bl + pl), y: round1(r.top + bt + pt), width: round1(Math.max(0, r.width - bl - br - pl - pr)), height: round1(Math.max(0, r.height - bt - bb - pt - pb)) };
      const margin = { x: round1(r.left - ml), y: round1(r.top - mt), width: round1(r.width + ml + mr), height: round1(r.height + mt + mb) };
      return {
        found: true,
        matchCount,
        visible,
        rect,
        ...(relRect ? { relativeRect: { x: round1(r.left - relRect.left), y: round1(r.top - relRect.top), width: round1(r.width), height: round1(r.height) } } : {}),
        boxModel: { content, padding, border, margin },
        computedStyles,
        inlineStyles,
      };
    });
  })()`;
}

function emptyInspectResult(tabTag: string, selector: string): InspectStylesResult {
  return {
    tabTag,
    selector,
    found: false,
    matchCount: 0,
    visible: false,
    computedStyles: {},
    inlineStyles: {},
    inlineBlockedProperties: [],
    healthSummary: { pass: false, occlusionCount: 0, overflowCount: 0, hardWallCount: 0, ancestorRiskCount: 0 },
  };
}

/** Shared batch inspector: uses zero-domain lightweight probe when cascade is off, or single shared DOM+CSS session with guaranteed cleanup when cascade is on. */
async function inspectTargets(
  chrome: Chrome,
  tabTag: string,
  targets: readonly InspectTarget[],
  opts: { relativeTo?: string; hasActiveCdpPatch?: boolean },
  signal: AbortSignal,
): Promise<InspectStylesResult[]> {
  const needCascade = targets.some((t) => t.includeCascade);
  const relativeTo = opts.relativeTo;

  // Fast path: when no target asks for CDP cascade attribution, avoid DOM.enable/CSS.enable completely!
  if (!needCascade) {
    let probes: any[];
    try {
      probes = await evalBounded<any[]>(
        chrome,
        tabTag,
        buildLightStyleProbeExpression(targets.map((t) => ({ selector: t.selector, properties: t.properties })), relativeTo),
        signal,
        4000,
      );
    } catch (err) {
      throw enhanceCdpTimeoutError(err, "轻量样式测量失败");
    }

    const results: InspectStylesResult[] = [];
    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      const base = Array.isArray(probes) ? probes[i] : undefined;
      if (!base?.found) {
        results.push(emptyInspectResult(tabTag, target.selector));
        continue;
      }
      const inlineStyles: Record<string, string> = base.inlineStyles || {};
      const inlineBlockedProperties = target.properties.filter((p) => p in inlineStyles);
      let healthAudit: LayoutHealthAudit = { occlusions: [], overflows: [], ancestors: [], hardWalls: [] };
      let matchCount = Number(base.matchCount) || 1;
      let visible = Boolean(base.visible);
      let rect = base.rect;
      let relativeRect = base.relativeRect;
      let rootOccludedRatio: number | undefined;
      let rootOccludedBy: string | undefined;
      let rootOverflowX: { overflow: boolean; scrollWidth: number; clientWidth: number } | undefined;
      let rootOverflowY: { overflow: boolean; scrollHeight: number; clientHeight: number } | undefined;

      if (target.includeHealthAudit) {
        try {
          const audit = await evalBounded<any>(
            chrome,
            tabTag,
            buildHealthAuditExpression(target.selector, target.maxChildren, relativeTo, false),
            signal,
            3500,
          );
          if (audit?.found) {
            matchCount = Number(audit.matchCount) || matchCount;
            visible = Boolean(audit.visible);
            if (audit.rect) rect = audit.rect;
            if (audit.relativeRect) relativeRect = audit.relativeRect;
            if (typeof audit.rootOccludedRatio === "number") rootOccludedRatio = audit.rootOccludedRatio;
            if (typeof audit.rootOccludedBy === "string") rootOccludedBy = audit.rootOccludedBy;
            if (audit.overflowX) rootOverflowX = audit.overflowX;
            if (audit.overflowY) rootOverflowY = audit.overflowY;
            if (audit.healthAudit) healthAudit = audit.healthAudit;
          }
        } catch (e: any) {
          healthAudit.skippedReason = String(e?.message || "主线程繁忙，已跳过动态布局体检（基础计算样式已返回）");
        }
      }

      for (const prop of inlineBlockedProperties) {
        if (["width", "height", "top", "left", "transform", "color", "background-color", "font-size", "line-height"].includes(prop)) {
          healthAudit.hardWalls.push({
            kind: "INLINE_STYLE_BLOCKED",
            selector: target.selector,
            property: prop,
            detail: `内联样式写死 ${prop}: ${inlineStyles[prop]}（高于普通外层 CSS 选择器）`,
            recommendation: "核实是否为 JS/组件内联写死；若外层无法覆盖或覆盖风险高，建议改组件 props / 暴露 CSS 变量",
          });
        }
      }

      const healthSummary = {
        pass: healthAudit.occlusions.length === 0 && healthAudit.overflows.length === 0 && !healthAudit.skippedReason,
        occlusionCount: healthAudit.occlusions.length,
        overflowCount: healthAudit.overflows.length,
        hardWallCount: healthAudit.hardWalls.length,
        ancestorRiskCount: healthAudit.ancestors.length,
      };

      results.push({
        tabTag,
        selector: target.selector,
        found: true,
        matchCount,
        visible,
        ...(rect ? { rect } : {}),
        ...(relativeRect ? { relativeRect } : {}),
        ...(base.boxModel ? { boxModel: base.boxModel } : {}),
        computedStyles: base.computedStyles || {},
        inlineStyles,
        inlineBlockedProperties,
        ...(rootOccludedRatio !== undefined ? { rootOccludedRatio } : {}),
        ...(rootOccludedBy ? { rootOccludedBy } : {}),
        ...(rootOverflowX ? { rootOverflowX } : {}),
        ...(rootOverflowY ? { rootOverflowY } : {}),
        ...(target.includeHealthAudit ? { healthAudit } : {}),
        healthSummary,
      });
    }
    return results;
  }

  // Cascade path: enable DOM + CSS ONCE, fetch document & relativeTo ONCE, and clean up domains in finally.
  let domEnabled = false;
  let cssEnabled = false;
  let timedOut = false;
  try {
    await enableCdpDomain(chrome, tabTag, "DOM.enable", signal);
    domEnabled = true;
    await enableCdpDomain(chrome, tabTag, "CSS.enable", signal);
    cssEnabled = true;

    let doc: any;
    try {
      doc = await chrome.cdp(tabTag, "DOM.getDocument", { depth: 0, pierce: false }, undefined, signal);
    } catch (err) {
      throw enhanceCdpTimeoutError(err, "DOM.getDocument");
    }
    const rootNodeId = Number(doc?.root?.nodeId || 0);
    assert(rootNodeId > 0, "无法获取页面 DOM 根节点");

    let relBorderRect: { x: number; y: number; width: number; height: number } | undefined;
    if (relativeTo) {
      const relNode = await chrome.cdp(tabTag, "DOM.querySelector", { nodeId: rootNodeId, selector: relativeTo }, undefined, signal).catch((err) => {
        if (signal.aborted || isCdpTimeoutError(err)) throw enhanceCdpTimeoutError(err, "DOM.querySelector");
        return undefined;
      });
      if (relNode?.nodeId) {
        const relBoxRes = await chrome.cdp(tabTag, "DOM.getBoxModel", { nodeId: relNode.nodeId }, undefined, signal).catch((err) => {
          if (signal.aborted || isCdpTimeoutError(err)) throw enhanceCdpTimeoutError(err, "DOM.getBoxModel");
          return undefined;
        });
        relBorderRect = quadToRect(relBoxRes?.model?.border || relBoxRes?.model?.content);
      }
    }

    const results: InspectStylesResult[] = [];
    for (const target of targets) {
      let foundNode: any;
      try {
        foundNode = await chrome.cdp(tabTag, "DOM.querySelector", { nodeId: rootNodeId, selector: target.selector }, undefined, signal);
      } catch (err) {
        if (signal.aborted || isCdpTimeoutError(err)) throw enhanceCdpTimeoutError(err, "DOM.querySelector");
        foundNode = undefined;
      }
      const nodeId = Number(foundNode?.nodeId || 0);
      if (!nodeId) {
        results.push(emptyInspectResult(tabTag, target.selector));
        continue;
      }

      const [boxRes, compRes, matchedRes] = await Promise.all([
        chrome.cdp(tabTag, "DOM.getBoxModel", { nodeId }, undefined, signal).catch((err) => {
          if (signal.aborted || isCdpTimeoutError(err)) throw enhanceCdpTimeoutError(err, "DOM.getBoxModel");
          return undefined;
        }),
        chrome.cdp(tabTag, "CSS.getComputedStyleForNode", { nodeId }, undefined, signal).catch((err) => {
          if (signal.aborted || isCdpTimeoutError(err)) throw enhanceCdpTimeoutError(err, "CSS.getComputedStyleForNode");
          return undefined;
        }),
        target.includeCascade
          ? chrome.cdp(tabTag, "CSS.getMatchedStylesForNode", { nodeId }, undefined, signal).catch((err) => {
              if (signal.aborted || isCdpTimeoutError(err)) throw enhanceCdpTimeoutError(err, "CSS.getMatchedStylesForNode");
              return undefined;
            })
          : Promise.resolve(undefined),
      ]);

      const allComputed: Record<string, string> = {};
      for (const row of compRes?.computedStyle || []) {
        if (row?.name) allComputed[String(row.name).toLowerCase()] = String(row.value ?? "");
      }
      const computedStyles: Record<string, string> = {};
      for (const prop of target.properties) {
        if (prop in allComputed) computedStyles[prop] = allComputed[prop];
      }

      const styleSheetUrls = new Map<string, string>();
      for (const match of matchedRes?.matchedCSSRules || []) {
        const sid = match?.rule?.styleSheetId ? String(match.rule.styleSheetId) : "";
        const url = match?.rule?.origin === "inspector" ? "<live-patch>" : undefined;
        if (sid && url) styleSheetUrls.set(sid, url);
      }

      const { inlineStyles, cascade } = buildCascadeAttribution(matchedRes, allComputed, target.properties, styleSheetUrls);
      const inlineBlockedProperties = Object.values(cascade)
        .filter((c) => c.blockedByInline)
        .map((c) => c.property);

      const borderRect = quadToRect(boxRes?.model?.border || boxRes?.model?.content);
      const cdpRelativeRect =
        borderRect && relBorderRect
          ? {
              x: Math.round((borderRect.x - relBorderRect.x) * 10) / 10,
              y: Math.round((borderRect.y - relBorderRect.y) * 10) / 10,
              width: borderRect.width,
              height: borderRect.height,
            }
          : undefined;

      let healthAudit: LayoutHealthAudit = { occlusions: [], overflows: [], ancestors: [], hardWalls: [] };
      let matchCount = 1;
      let visible = Boolean(borderRect && borderRect.width > 0 && borderRect.height > 0 && allComputed.display !== "none" && allComputed.visibility !== "hidden");
      let rect = borderRect;
      let relativeRect = cdpRelativeRect;
      let rootOccludedRatio: number | undefined;
      let rootOccludedBy: string | undefined;
      let rootOverflowX: { overflow: boolean; scrollWidth: number; clientWidth: number } | undefined;
      let rootOverflowY: { overflow: boolean; scrollHeight: number; clientHeight: number } | undefined;

      if (target.includeHealthAudit) {
        try {
          const probe = await evalBounded<any>(
            chrome,
            tabTag,
            buildHealthAuditExpression(target.selector, target.maxChildren, relativeTo, target.includeCascade),
            signal,
            3500,
          );
          if (probe?.found) {
            matchCount = Number(probe.matchCount) || 1;
            visible = Boolean(probe.visible);
            if (probe.rect) rect = probe.rect;
            if (probe.relativeRect) relativeRect = probe.relativeRect;
            if (typeof probe.rootOccludedRatio === "number") rootOccludedRatio = probe.rootOccludedRatio;
            if (typeof probe.rootOccludedBy === "string") rootOccludedBy = probe.rootOccludedBy;
            if (probe.overflowX) rootOverflowX = probe.overflowX;
            if (probe.overflowY) rootOverflowY = probe.overflowY;
            if (probe.healthAudit) healthAudit = probe.healthAudit;
            if (probe.selectorSources && typeof probe.selectorSources === "object") {
              for (const attr of Object.values(cascade)) {
                if (!attr.sourceUrl && attr.winnerSource === "author" && attr.selector) {
                  const norm = attr.selector.replace(/\s+/g, " ").trim();
                  const found = probe.selectorSources[norm];
                  if (typeof found === "string" && found) attr.sourceUrl = found;
                }
              }
            }
          }
        } catch (e: any) {
          healthAudit.skippedReason = String(e?.message || "主线程繁忙，已跳过动态布局体检（基础 CDP 样式与级联归因已返回）");
        }
      }

      for (const prop of inlineBlockedProperties) {
        if (["width", "height", "top", "left", "transform", "color", "background-color", "font-size", "line-height"].includes(prop)) {
          healthAudit.hardWalls.push({
            kind: "INLINE_STYLE_BLOCKED",
            selector: target.selector,
            property: prop,
            detail: `CDP 级联归因发现内联样式写死 ${prop}: ${inlineStyles[prop]}（高于普通外层 CSS 选择器）`,
            recommendation: "核实是否为 JS/组件内联写死；若外层无法覆盖或覆盖风险高，建议改组件 props / 暴露 CSS 变量",
          });
        }
      }

      const healthSummary = {
        pass: healthAudit.occlusions.length === 0 && healthAudit.overflows.length === 0 && !healthAudit.skippedReason,
        occlusionCount: healthAudit.occlusions.length,
        overflowCount: healthAudit.overflows.length,
        hardWallCount: healthAudit.hardWalls.length,
        ancestorRiskCount: healthAudit.ancestors.length,
      };

      results.push({
        tabTag,
        selector: target.selector,
        found: true,
        matchCount,
        visible,
        ...(rect ? { rect } : {}),
        ...(relativeRect ? { relativeRect } : {}),
        ...(boxRes?.model
          ? {
              boxModel: {
                content: quadToRect(boxRes.model.content),
                padding: quadToRect(boxRes.model.padding),
                border: quadToRect(boxRes.model.border),
                margin: quadToRect(boxRes.model.margin),
              },
            }
          : {}),
        computedStyles,
        inlineStyles,
        inlineBlockedProperties,
        ...(target.includeCascade ? { cascade } : {}),
        ...(rootOccludedRatio !== undefined ? { rootOccludedRatio } : {}),
        ...(rootOccludedBy ? { rootOccludedBy } : {}),
        ...(rootOverflowX ? { rootOverflowX } : {}),
        ...(rootOverflowY ? { rootOverflowY } : {}),
        ...(target.includeHealthAudit ? { healthAudit } : {}),
        healthSummary,
      });
    }
    return results;
  } catch (err) {
    if (isCdpTimeoutError(err)) timedOut = true;
    throw err;
  } finally {
    await cleanupCdpDomains(
      chrome,
      tabTag,
      { css: cssEnabled, dom: domEnabled, skip: timedOut || !!opts.hasActiveCdpPatch },
      signal,
    );
  }
}

export async function inspectStyles(
  chrome: Chrome,
  session: Session,
  args: Obj,
  signal: AbortSignal,
  hooks?: TabHooks,
  opts?: { hasActiveCdpPatch?: (tabTag: string) => boolean },
): Promise<InspectStylesResult | InspectStylesBatchResult> {
  const rawSelectors = Array.isArray(args.selectors)
    ? args.selectors.map((s: unknown) => String(s || "").trim()).filter(Boolean)
    : [];
  const singleSelector = typeof args.selector === "string" ? args.selector.trim() : "";
  const isBatch = rawSelectors.length > 0;
  const selectorList = isBatch ? rawSelectors.slice(0, 20) : singleSelector ? [singleSelector] : [];
  assert(selectorList.length > 0, "selector 或 selectors 不能为空");

  const relativeTo = typeof args.relativeTo === "string" && args.relativeTo.trim() ? args.relativeTo.trim() : undefined;
  const includeCascade = args.includeCascade !== false;
  const includeHealthAudit = args.includeHealthAudit !== false;
  const maxChildren = Math.max(1, Math.min(100, Math.round(Number(args.maxChildren ?? 40) || 40)));
  const properties: string[] = Array.isArray(args.properties) && args.properties.length
    ? [...new Set(args.properties.map((p: unknown) => toKebabCase(String(p || ""))))]
    : [...DEFAULT_INSPECT_PROPERTIES];

  const tab = await resolveUiTab(chrome, session.id, args.tab, signal, hooks);
  const targets: InspectTarget[] = selectorList.map((selector) => ({
    selector,
    properties,
    includeCascade,
    includeHealthAudit,
    maxChildren,
  }));
  const items = await inspectTargets(
    chrome,
    tab.tabTag,
    targets,
    { relativeTo, hasActiveCdpPatch: !!opts?.hasActiveCdpPatch?.(tab.tabTag) },
    signal,
  );
  return isBatch ? { tabTag: tab.tabTag, items } : items[0];
}

// ---------- P2: ui_spec_check (Figma -> Spec JSON assertions + Pre-flight hard-wall scan) ----------

export async function runSpecCheck(
  chrome: Chrome,
  session: Session,
  args: Obj,
  signal: AbortSignal,
  hooks?: TabHooks,
  opts?: { hasActiveCdpPatch?: (tabTag: string) => boolean },
): Promise<SpecEvaluationResult & { tabTag: string; spec: DesignSpec; figmaWarnings?: string[] }> {
  const mode = args.mode === "preflight" ? "preflight" : "assert";
  let spec: DesignSpec;
  let figmaWarnings: string[] = [];

  if (args.spec && typeof args.spec === "object") {
    spec = args.spec as DesignSpec;
    assert(Array.isArray(spec.items) && spec.items.length > 0, "spec.items 必须为非空数组");
  } else if (args.figmaNodes && typeof args.figmaNodes === "object") {
    const parsed = parseFigmaToDesignSpec(args.figmaNodes as Obj, {
      selectorMap: args.selectorMap && typeof args.selectorMap === "object" ? (args.selectorMap as Record<string, string>) : undefined,
      rootSelector: typeof args.rootSelector === "string" ? args.rootSelector : undefined,
      tolerancePx: typeof args.tolerancePx === "number" ? args.tolerancePx : undefined,
    });
    spec = parsed.spec;
    figmaWarnings = parsed.warnings;
  } else {
    assert(false, "ui_spec_check 需要提供 spec（结构化设计契约 JSON）或 figmaNodes（Figma 节点树 JSON）");
  }

  const rootSelector = typeof args.rootSelector === "string" && args.rootSelector.trim()
    ? args.rootSelector.trim()
    : spec.rootSelector;
  const tab = await resolveUiTab(chrome, session.id, args.tab, signal, hooks);

  const specItems = spec.items.slice(0, 40);
  const targets: InspectTarget[] = specItems.map((item) => ({
    selector: item.selector,
    properties: [
      ...new Set([
        ...Object.keys(item.styles || {}).map(toKebabCase),
        "display",
        "visibility",
        "opacity",
        "width",
        "height",
        "overflow-x",
        "overflow-y",
      ]),
    ],
    includeCascade: mode === "preflight" || Boolean(item.styles && Object.keys(item.styles).length > 0),
    includeHealthAudit: true,
    maxChildren: 20,
  }));

  const inspectedList = await inspectTargets(
    chrome,
    tab.tabTag,
    targets,
    { relativeTo: rootSelector, hasActiveCdpPatch: !!opts?.hasActiveCdpPatch?.(tab.tabTag) },
    signal,
  );

  const observed = new Map<string, ObservedElementSpecData>();
  for (let i = 0; i < specItems.length; i++) {
    const item = specItems[i];
    const inspected = inspectedList[i];
    const cascadeWinners: ObservedElementSpecData["cascadeWinners"] = {};
    for (const [k, v] of Object.entries(inspected.cascade || {})) {
      cascadeWinners[k] = {
        source: v.winnerSource,
        selector: v.selector,
        important: v.important,
        blockedByInline: v.blockedByInline,
        sourceUrl: v.sourceUrl,
      };
    }

    observed.set(item.id, {
      found: inspected.found,
      matchCount: inspected.matchCount,
      rect: inspected.rect,
      relativeRect: inspected.relativeRect,
      computedStyles: inspected.computedStyles,
      inlineStyles: inspected.inlineStyles,
      cascadeWinners,
      visible: inspected.visible,
      occludedRatio: inspected.rootOccludedRatio ?? 0,
      occludedBy: inspected.rootOccludedBy,
      overflowX: inspected.rootOverflowX ?? { overflow: false, scrollWidth: Math.round(inspected.rect?.width || 0), clientWidth: Math.round(inspected.rect?.width || 0) },
      overflowY: inspected.rootOverflowY ?? { overflow: false, scrollHeight: Math.round(inspected.rect?.height || 0), clientHeight: Math.round(inspected.rect?.height || 0) },
      hardWalls: inspected.healthAudit?.hardWalls,
    });
  }

  const evaluated = evaluateDesignSpec(spec, observed, { mode, figmaWarnings });
  return {
    tabTag: tab.tabTag,
    spec,
    ...(figmaWarnings.length ? { figmaWarnings } : {}),
    ...evaluated,
  };
}
