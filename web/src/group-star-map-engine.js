// Pure-JS Stellaris Star Map rendering & geometry helper module for Vega Group Chat.
// Adapts core starfield canvas, spectral classification, Stellaris empire/sector palettes,
// hyperlanes, directed Bézier fleet/wormhole routes, and fit-camera math onto group-map-engine.js layouts.
import {
  SPACING,
  capitalNodeId,
  jitteredSite,
  junIdOf,
  mapEdgeLabel,
  mapStateOf,
  parseCellKey,
  resolveZoomLod,
} from "./group-map-engine.js";

// =========================================================================
// 0. 3-Tier Semantic Zoom LOD ("macro" | "mid" | "micro")
// =========================================================================
export const STAR_MACRO_ZOOM_ENTER = 0.58;
export const STAR_MACRO_ZOOM_EXIT = 0.66;

/**
 * Resolve 3-tier Stellaris semantic zoom LOD ("macro" | "mid" | "micro") with hysteresis.
 * Delegates micro/detail hysteresis to group-map-engine's resolveZoomLod.
 * @param {number} scale
 * @param {"macro" | "mid" | "micro" | string} [currentLod]
 * @param {boolean} [forceMicro]
 * @returns {"macro" | "mid" | "micro"}
 */
export function resolveStarZoomLod(scale, currentLod = "mid", forceMicro = false) {
  if (forceMicro) return "micro";
  const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const baseLod = currentLod === "micro" ? "detail" : "overview";
  if (resolveZoomLod(s, baseLod, false) === "detail") return "micro";
  if (currentLod === "macro") return s >= STAR_MACRO_ZOOM_EXIT ? "mid" : "macro";
  return s < STAR_MACRO_ZOOM_ENTER ? "macro" : "mid";
}

// =========================================================================
// 1. Deterministic Star Naming & Spectral Classification
// =========================================================================
export const STAR_NAMES = Object.freeze([
  "天棓",
  "织女",
  "河鼓",
  "参宿四",
  "北河三",
  "毕宿五",
  "心宿二",
  "老人星",
  "南门二",
  "天狼",
  "轩辕十四",
  "大角",
  "五车二",
  "室宿一",
  "壁宿二",
  "奎宿九",
  "娄宿三",
  "昴宿六",
  "井宿三",
  "鬼宿四",
  "星宿一",
  "张宿二",
  "翼宿五",
  "轸宿一",
  "角宿一",
  "房宿四",
  "尾宿八",
  "斗宿一",
  "牛宿二",
  "危宿三",
]);

export const STAR_CLASSES = Object.freeze([
  Object.freeze({ code: "O", cls: "O 型蓝巨星", body: "#cfe6ff", glow: "#6fb2ff" }),
  Object.freeze({ code: "A", cls: "A 型白主序", body: "#ffffff", glow: "#bcd8ff" }),
  Object.freeze({ code: "G", cls: "G 型黄矮星", body: "#fff3c4", glow: "#ffcf6b" }),
  Object.freeze({ code: "K", cls: "K 型橙矮星", body: "#ffd3a6", glow: "#ff9550" }),
  Object.freeze({ code: "M", cls: "M 型红矮星", body: "#ffb8a8", glow: "#ff5f52" }),
]);

/**
 * Deterministic unsigned 32-bit FNV-1a hash (matches prototype star hashing).
 * @param {any} [str]
 */
export function hashStarStr(str = "") {
  const s = String(str ?? "");
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  }
  return (h ^ (h >>> 15)) >>> 0;
}

/**
 * Deterministically derive traditional Chinese star name and spectral class for any node ID.
 * @param {any} [nodeId]
 */
export function starMetaForNode(nodeId = "") {
  const id = String(nodeId ?? "");
  const starName = STAR_NAMES[hashStarStr(id) % STAR_NAMES.length];
  const spectralClass = STAR_CLASSES[hashStarStr("cls:" + id) % STAR_CLASSES.length];
  return { starName, spectralClass };
}

// =========================================================================
// 2. Color Utilities & Stellaris Empire / Sector Palettes
// =========================================================================
function parseHexColor(hex) {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex || "").trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return "#" + [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, "0")).join("");
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  return { h: h * 360, s, l };
}

function hslToHex(h, s, l) {
  const hue = (((h % 360) + 360) % 360) / 360;
  const sat = Math.max(0, Math.min(1, s));
  const lig = Math.max(0, Math.min(1, l));
  if (sat === 0) {
    const v = lig * 255;
    return rgbToHex(v, v, v);
  }
  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
  const p = 2 * lig - q;
  const k = (t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return rgbToHex(k(hue + 1 / 3) * 255, k(hue) * 255, k(hue - 1 / 3) * 255);
}

function hexToRgba(hex, alpha) {
  const rgb = parseHexColor(hex);
  if (!rgb) return `rgba(90, 169, 255, ${alpha})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function buildEmpirePaletteFromHue(hue, sat = 0.84) {
  const s = Math.max(0.68, Math.min(0.95, sat));
  const border = hslToHex(hue, s, 0.67);
  const ribbon = hslToHex(hue, Math.min(0.94, s + 0.04), 0.56);
  const text = hslToHex(hue, Math.min(0.96, s + 0.06), 0.86);
  const crest = hslToHex(hue, Math.max(0.62, s - 0.06), 0.44);
  const glow = hslToHex(hue, Math.min(0.96, s + 0.06), 0.58);
  return {
    border,
    ribbon,
    text,
    crest,
    glow,
    fillTint: hexToRgba(glow, 0.16),
  };
}

function buildSectorPaletteFromHue(hue, sat = 0.84, fillAlpha = 0.16) {
  const s = Math.max(0.66, Math.min(0.94, sat));
  const ribbon = hslToHex(hue, s, 0.56);
  const stroke = hslToHex(hue, Math.min(0.96, s + 0.04), 0.72);
  const star = hslToHex(hue, Math.min(0.96, s + 0.06), 0.81);
  const label = hslToHex(hue, Math.min(0.96, s + 0.06), 0.90);
  return {
    fill: hexToRgba(ribbon, fillAlpha),
    ribbon,
    stroke,
    star,
    label,
  };
}

// Curated high-contrast Stellaris empire palettes (first 3 match prototype's dev/qa/ops signatures)
export const EMPIRE_STELLARIS_PALETTES = Object.freeze([
  Object.freeze({
    border: "#5aa9ff",
    ribbon: "#2f7dff",
    text: "#bcd9ff",
    crest: "#1e63d6",
    glow: "#3b82f6",
    fillTint: "rgba(59, 130, 246, 0.16)",
  }),
  Object.freeze({
    border: "#3fe0a8",
    ribbon: "#10b981",
    text: "#b6f5dc",
    crest: "#0a8f6a",
    glow: "#10b981",
    fillTint: "rgba(16, 185, 129, 0.15)",
  }),
  Object.freeze({
    border: "#c79bff",
    ribbon: "#8b5cf6",
    text: "#e6d6ff",
    crest: "#6d3fd6",
    glow: "#8b5cf6",
    fillTint: "rgba(139, 92, 246, 0.16)",
  }),
  Object.freeze({
    border: "#fbbf24",
    ribbon: "#f59e0b",
    text: "#fde68a",
    crest: "#b45309",
    glow: "#f59e0b",
    fillTint: "rgba(245, 158, 11, 0.15)",
  }),
  Object.freeze({
    border: "#fb7185",
    ribbon: "#f43f5e",
    text: "#fecdd3",
    crest: "#be123c",
    glow: "#f43f5e",
    fillTint: "rgba(244, 63, 94, 0.15)",
  }),
  Object.freeze({
    border: "#38e8ff",
    ribbon: "#06b6d4",
    text: "#cffafe",
    crest: "#0e7490",
    glow: "#06b6d4",
    fillTint: "rgba(6, 182, 212, 0.15)",
  }),
  Object.freeze({
    border: "#fb923c",
    ribbon: "#ea580c",
    text: "#fed7aa",
    crest: "#c2410c",
    glow: "#f97316",
    fillTint: "rgba(249, 115, 22, 0.15)",
  }),
  Object.freeze({
    border: "#e879f9",
    ribbon: "#c026d3",
    text: "#f5d0fe",
    crest: "#86198f",
    glow: "#d946ef",
    fillTint: "rgba(217, 70, 239, 0.15)",
  }),
  Object.freeze({
    border: "#a3e635",
    ribbon: "#65a30d",
    text: "#ecfccb",
    crest: "#4d7c0f",
    glow: "#84cc16",
    fillTint: "rgba(132, 204, 22, 0.14)",
  }),
  Object.freeze({
    border: "#38bdf8",
    ribbon: "#0284c7",
    text: "#e0f2fe",
    crest: "#0369a1",
    glow: "#0ea5e9",
    fillTint: "rgba(14, 165, 233, 0.15)",
  }),
]);

/**
 * Resolve vibrant Stellaris empire colors for ANY number of Vega provinces/bots.
 * Harmonizes with the bot's signature hex color when vibrant, or cycles curated neon palettes cleanly.
 * @param {any} [province]
 * @param {number} [index]
 */
export function resolveEmpireStarPalette(province = null, index = 0) {
  // If caller already supplied an explicit Stellaris color object, respect it and backfill missing keys.
  const explicitColor = province?.color && typeof province.color === "object" ? province.color : null;
  if (explicitColor && explicitColor.border && explicitColor.ribbon) {
    const glow = explicitColor.glow || explicitColor.ribbon || explicitColor.border;
    return {
      border: explicitColor.border,
      ribbon: explicitColor.ribbon,
      text: explicitColor.text || explicitColor.border,
      crest: explicitColor.crest || explicitColor.ribbon,
      glow,
      fillTint: explicitColor.fillTint || hexToRgba(glow, 0.16),
    };
  }

  // Harmonize from bot's pixel avatar / province hex when chromatic enough to glow on deep space.
  const sourceHex =
    province?.hex ||
    province?.pixel?.hex ||
    (typeof province?.color === "string" ? province.color : "") ||
    province?.dark?.border ||
    "";
  const rgb = parseHexColor(sourceHex);
  if (rgb) {
    const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    if (hsl.s >= 0.16) {
      return buildEmpirePaletteFromHue(hsl.h, Math.max(0.72, hsl.s));
    }
  }

  const len = EMPIRE_STELLARIS_PALETTES.length;
  const safeIndex =
    Number.isFinite(index) && index >= 0
      ? Math.floor(index)
      : hashStarStr(province?.id || province?.name || "empire");
  const base = EMPIRE_STELLARIS_PALETTES[safeIndex % len];
  const cycle = Math.floor(safeIndex / len);
  if (cycle === 0) return { ...base };

  // Beyond curated count, apply deterministic hue rotation so 11+ empires remain visually distinct.
  const baseRgb = parseHexColor(base.border);
  const baseHsl = baseRgb ? rgbToHsl(baseRgb.r, baseRgb.g, baseRgb.b) : { h: 210, s: 0.85, l: 0.65 };
  return buildEmpirePaletteFromHue(baseHsl.h + cycle * 23, baseHsl.s);
}

// Curated Stellaris sector (星区/任务链) palettes; first 7 match prototype JUN_PALETTES verbatim.
export const SECTOR_STELLARIS_PALETTES = Object.freeze([
  Object.freeze({
    fill: "rgba(59, 130, 246, 0.17)",
    ribbon: "#3b82f6",
    stroke: "#7ab0ff",
    star: "#9cc8ff",
    label: "#cfe4ff",
  }),
  Object.freeze({
    fill: "rgba(245, 158, 11, 0.15)",
    ribbon: "#f59e0b",
    stroke: "#ffc864",
    star: "#ffd98a",
    label: "#ffe7b8",
  }),
  Object.freeze({
    fill: "rgba(16, 185, 129, 0.15)",
    ribbon: "#10b981",
    stroke: "#5ee9b5",
    star: "#8ff0cb",
    label: "#c6f7e2",
  }),
  Object.freeze({
    fill: "rgba(244, 63, 94, 0.15)",
    ribbon: "#f43f5e",
    stroke: "#ff8fa8",
    star: "#ffb3c2",
    label: "#ffd6de",
  }),
  Object.freeze({
    fill: "rgba(139, 92, 246, 0.17)",
    ribbon: "#8b5cf6",
    stroke: "#b79bff",
    star: "#cfc0ff",
    label: "#e6dcff",
  }),
  Object.freeze({
    fill: "rgba(6, 182, 212, 0.15)",
    ribbon: "#06b6d4",
    stroke: "#67e8f9",
    star: "#a5f3fc",
    label: "#d3f9fd",
  }),
  Object.freeze({
    fill: "rgba(132, 204, 22, 0.14)",
    ribbon: "#84cc16",
    stroke: "#bef264",
    star: "#d6f79a",
    label: "#eafac8",
  }),
  Object.freeze({
    fill: "rgba(249, 115, 22, 0.15)",
    ribbon: "#f97316",
    stroke: "#fdba74",
    star: "#fed7aa",
    label: "#ffedd5",
  }),
  Object.freeze({
    fill: "rgba(217, 70, 239, 0.15)",
    ribbon: "#d946ef",
    stroke: "#f0abfc",
    star: "#f5d0fe",
    label: "#fae8ff",
  }),
  Object.freeze({
    fill: "rgba(14, 165, 233, 0.16)",
    ribbon: "#0ea5e9",
    stroke: "#7dd3fc",
    star: "#bae6fd",
    label: "#e0f2fe",
  }),
]);

/**
 * Build a deterministic Map<string, { fill, ribbon, stroke, star, label }> for arbitrary sector/chain IDs.
 * Accepts an iterable of strings (or task-like objects whose junId is derived via junIdOf).
 * @param {Iterable<any> | null} [junIds]
 */
export function buildStarJunColorMap(junIds = []) {
  const map = new Map();
  if (!junIds || typeof junIds[Symbol.iterator] !== "function") return map;

  const len = SECTOR_STELLARIS_PALETTES.length;
  let idx = 0;
  for (const item of junIds) {
    if (item == null) continue;
    const jid = typeof item === "string" ? item : typeof item === "object" ? junIdOf(item) : String(item);
    if (!jid || map.has(jid)) continue;

    const base = SECTOR_STELLARIS_PALETTES[idx % len];
    const cycle = Math.floor(idx / len);
    if (cycle === 0) {
      map.set(jid, { ...base });
    } else {
      const baseRgb = parseHexColor(base.ribbon);
      const baseHsl = baseRgb ? rgbToHsl(baseRgb.r, baseRgb.g, baseRgb.b) : { h: 215, s: 0.85, l: 0.56 };
      map.set(jid, buildSectorPaletteFromHue(baseHsl.h + cycle * 19, baseHsl.s));
    }
    idx++;
  }
  return map;
}

// =========================================================================
// 3. Deep Space Background Themes & Pre-Rendered Canvas Engine
// =========================================================================
export const STAR_SPACE_THEMES = Object.freeze({
  deep: Object.freeze({
    bgVoid: "#03060c",
    dustCore: "rgba(255,240,210,0.22)",
    dustMid: "rgba(190,170,200,0.07)",
    vignetteInner: "rgba(0,0,0,0)",
    vignetteOuter: "rgba(0,0,0,0.55)",
    dustAlpha: 0.92,
  }),
});

export const DEFAULT_DUST_BOUNDS = Object.freeze({ x: -1600, y: -1100, w: 3200, h: 2200 });

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pre-render offscreen deep-space background layers (world-anchored spiral galaxy dust + 2 tiled parallax starfields).
 * Safe in Node/headless environments: returns null if canvas/2D context is unavailable.
 * @param {Record<string, any>} [options]
 */
export function buildSpaceLayers(options = {}) {
  const createCanvas =
    typeof options?.createCanvas === "function"
      ? options.createCanvas
      : typeof document !== "undefined" && typeof document.createElement === "function"
        ? () => document.createElement("canvas")
        : null;
  if (!createCanvas) return null;

  const themePreset = STAR_SPACE_THEMES.deep;
  const seed = Number.isFinite(options?.seed) ? options.seed : 4711;
  const dustBounds = {
    x: Number.isFinite(options?.dustBounds?.x) ? options.dustBounds.x : DEFAULT_DUST_BOUNDS.x,
    y: Number.isFinite(options?.dustBounds?.y) ? options.dustBounds.y : DEFAULT_DUST_BOUNDS.y,
    w: Number.isFinite(options?.dustBounds?.w) && options.dustBounds.w > 0 ? options.dustBounds.w : DEFAULT_DUST_BOUNDS.w,
    h: Number.isFinite(options?.dustBounds?.h) && options.dustBounds.h > 0 ? options.dustBounds.h : DEFAULT_DUST_BOUNDS.h,
  };

  const makeLayer = (w, h, paintFn) => {
    const c = createCanvas(w, h);
    if (!c) return null;
    c.width = w;
    c.height = h;
    const g = typeof c.getContext === "function" ? c.getContext("2d") : null;
    if (!g) return null;
    paintFn(g, w, h);
    return c;
  };

  const rnd = mulberry32(seed);
  const spark = (g, x, y, r, col, alpha) => {
    g.globalAlpha = alpha;
    g.fillStyle = col;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  };

  const farCanvas = makeLayer(1000, 640, (g, w, h) => {
    for (let i = 0; i < 520; i++) {
      spark(g, rnd() * w, rnd() * h, rnd() * 0.9 + 0.25, "#cfe0ff", 0.2 + rnd() * 0.5);
    }
  });
  if (!farCanvas) return null;

  const nearCanvas = makeLayer(1200, 760, (g, w, h) => {
    const cols = ["#ffffff", "#bcd8ff", "#ffe9c4", "#ffc9b8", "#d9c8ff"];
    for (let i = 0; i < 260; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = rnd() * 1.3 + 0.5;
      const col = cols[(rnd() * cols.length) | 0];
      spark(g, x, y, r, col, 0.35 + rnd() * 0.55);
      if (r > 1.35) {
        g.globalAlpha = 0.16;
        g.fillRect(x - 4, y - 0.4, 8, 0.8);
        g.fillRect(x - 0.4, y - 4, 0.8, 8);
      }
    }
  });

  const dustW = Math.max(256, Math.round(dustBounds.w / 2));
  const dustH = Math.max(256, Math.round(dustBounds.h / 2));
  const dustLayer = makeLayer(dustW, dustH, (g) => {
    g.scale(dustW / dustBounds.w, dustH / dustBounds.h);
    g.translate(-dustBounds.x, -dustBounds.y);

    // Nebula clouds
    const blobs = [
      [-900, -420, 620, "58,110,210"],
      [700, -520, 700, "120,80,200"],
      [980, 420, 640, "30,150,170"],
      [-780, 520, 680, "190,80,150"],
      [80, 60, 900, "40,80,150"],
      [-260, -120, 520, "80,160,200"],
      [380, 200, 560, "150,110,220"],
    ];
    for (const [x, y, r, rgb] of blobs) {
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, `rgba(${rgb},0.20)`);
      grd.addColorStop(0.55, `rgba(${rgb},0.07)`);
      grd.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = grd;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // 3-arm spiral galaxy dust lane (11,000 particles)
    const dustCount = Number.isFinite(options?.dustCount) ? Math.max(0, Math.floor(options.dustCount)) : 11000;
    for (let i = 0; i < dustCount; i++) {
      const u = rnd();
      const arm = i % 3;
      const ang = arm * 2.094 + u * 3.6 + (rnd() + rnd() + rnd() - 1.5) * (0.55 + 0.4 * u);
      const rad = 60 + u * 1350 + (rnd() - 0.5) * 60;
      g.fillStyle = i % 5 ? "rgba(165,195,235,0.16)" : "rgba(240,215,180,0.26)";
      g.fillRect(Math.cos(ang) * rad, Math.sin(ang) * rad * 0.62, rnd() * 2.2 + 0.5, 1.2);
    }

    // Galactic core halo
    const core = g.createRadialGradient(0, 0, 0, 0, 0, 520);
    core.addColorStop(0, themePreset.dustCore || "rgba(255,240,210,0.22)");
    core.addColorStop(0.4, themePreset.dustMid || "rgba(190,170,200,0.07)");
    core.addColorStop(1, "rgba(120,120,160,0)");
    g.fillStyle = core;
    g.fillRect(-520, -520, 1040, 1040);
  });

  if (!nearCanvas || !dustLayer) {
    disposeSpaceLayers({ dustLayer, starLayers: [{ f: 0.16, img: farCanvas }, { f: 0.4, img: nearCanvas }] });
    return null;
  }

  return {
    starLayers: [
      { f: 0.16, img: farCanvas },
      { f: 0.4, img: nearCanvas },
    ],
    dustLayer,
    dustBounds,
    theme: themePreset,
  };
}

/**
 * Paint deep-space void, world-anchored spiral dust, tiled parallax stars, and radial vignette.
 * Never mutates or reads document.documentElement; DPR is capped at <= 1.5.
 * @param {any} canvas
 * @param {{ x?: number, y?: number, scale?: number } | null} [cam]
 * @param {any} [layers]
 * @param {Record<string, any>} [options]
 */
export function paintSpace(canvas, cam = { x: 0, y: 0, scale: 1 }, layers = null, options = {}) {
  if (!canvas || !layers) return false;
  const width = Number.isFinite(options?.width) ? options.width : canvas.clientWidth || 0;
  const height = Number.isFinite(options?.height) ? options.height : canvas.clientHeight || 0;
  if (width <= 0 || height <= 0) return false;

  const ctx =
    typeof canvas.getContext === "function"
      ? canvas.getContext("2d", { alpha: false }) || canvas.getContext("2d")
      : null;
  if (!ctx) return false;

  const rawDpr = Number.isFinite(options?.dpr)
    ? options.dpr
    : typeof window !== "undefined" && Number.isFinite(window.devicePixelRatio)
      ? window.devicePixelRatio
      : 1;
  const dpr = Math.min(Math.max(rawDpr, 1), 1.5);
  const pw = Math.round(width * dpr);
  const ph = Math.round(height * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }

  const cx = Number.isFinite(cam?.x) ? cam.x : 0;
  const cy = Number.isFinite(cam?.y) ? cam.y : 0;
  const scale = Number.isFinite(cam?.scale) && cam.scale > 0 ? cam.scale : 1;

  const themePreset = STAR_SPACE_THEMES.deep;
  const bgVoid = (typeof options?.bgVoid === "string" && options.bgVoid.trim()) || themePreset.bgVoid || "#03060c";

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = bgVoid;
  ctx.fillRect(0, 0, width, height);

  // World-anchored spiral dust clipped to the visible world-to-source intersection rect
  if (layers.dustLayer && layers.dustBounds && layers.dustLayer.width > 0 && layers.dustLayer.height > 0) {
    const b = layers.dustBounds;
    if (b.w > 0 && b.h > 0) {
      const visMinX = -cx / scale;
      const visMaxX = (width - cx) / scale;
      const visMinY = -cy / scale;
      const visMaxY = (height - cy) / scale;
      const ix0 = Math.max(b.x, visMinX);
      const ix1 = Math.min(b.x + b.w, visMaxX);
      const iy0 = Math.max(b.y, visMinY);
      const iy1 = Math.min(b.y + b.h, visMaxY);

      if (ix1 > ix0 && iy1 > iy0) {
        const dustW = layers.dustLayer.width;
        const dustH = layers.dustLayer.height;
        const scaleX = dustW / b.w;
        const scaleY = dustH / b.h;
        const sx = Math.max(0, (ix0 - b.x) * scaleX);
        const sy = Math.max(0, (iy0 - b.y) * scaleY);
        const sw = Math.min(dustW - sx, (ix1 - ix0) * scaleX);
        const sh = Math.min(dustH - sy, (iy1 - iy0) * scaleY);

        if (sw > 0 && sh > 0) {
          const dx = cx + ix0 * scale;
          const dy = cy + iy0 * scale;
          const dw = (ix1 - ix0) * scale;
          const dh = (iy1 - iy0) * scale;
          ctx.globalAlpha = Number.isFinite(options?.dustAlpha) ? options.dustAlpha : (themePreset.dustAlpha ?? 0.92);
          ctx.drawImage(layers.dustLayer, sx, sy, sw, sh, dx, dy, dw, dh);
        }
      }
    }
  }

  // Tiled parallax starfields
  ctx.globalAlpha = 1;
  for (const L of layers.starLayers || []) {
    if (!L?.img || L.img.width <= 0 || L.img.height <= 0) continue;
    const parallax = Number.isFinite(L.f) ? L.f : 0.2;
    const s = Math.max(0.25, 1 + (scale - 1) * parallax * 0.55);
    const LW = L.img.width * s;
    const LH = L.img.height * s;
    if (LW <= 1 || LH <= 1) continue;
    const ox = width / 2 + (cx - width / 2) * parallax - LW / 2;
    const oy = height / 2 + (cy - height / 2) * parallax - LH / 2;
    const sx = ((ox % LW) + LW) % LW - LW;
    const sy = ((oy % LH) + LH) % LH - LH;
    for (let x = sx; x < width; x += LW) {
      for (let y = sy; y < height; y += LH) {
        ctx.drawImage(L.img, x, y, LW, LH);
      }
    }
  }

  // Subtle edge vignette (cached CanvasGradient per context/size/stops to avoid per-frame allocations)
  const vigInner = options?.vignetteInner ?? themePreset.vignetteInner ?? "rgba(0,0,0,0)";
  const vigOuter = options?.vignetteOuter ?? themePreset.vignetteOuter ?? "rgba(0,0,0,0.55)";
  let vigCache = layers._vigCache;
  if (
    !vigCache ||
    vigCache.ctx !== ctx ||
    vigCache.width !== width ||
    vigCache.height !== height ||
    vigCache.dpr !== dpr ||
    vigCache.vigInner !== vigInner ||
    vigCache.vigOuter !== vigOuter
  ) {
    const r0 = Math.min(width, height) * 0.35;
    const r1 = Math.max(r0 + 1, Math.max(width, height) * 0.78);
    const gradient = ctx.createRadialGradient(width / 2, height / 2, r0, width / 2, height / 2, r1);
    gradient.addColorStop(0, vigInner);
    gradient.addColorStop(1, vigOuter);
    vigCache = { ctx, width, height, dpr, vigInner, vigOuter, gradient };
    layers._vigCache = vigCache;
  }
  ctx.fillStyle = vigCache.gradient;
  ctx.fillRect(0, 0, width, height);
  return true;
}

/**
 * Release offscreen canvas memory cleanly on unmount.
 * @param {any} [layers]
 */
export function disposeSpaceLayers(layers = null) {
  if (!layers || typeof layers !== "object") return;
  layers._vigCache = null;
  if (layers.dustLayer) {
    layers.dustLayer.width = 0;
    layers.dustLayer.height = 0;
    layers.dustLayer = null;
  }
  if (Array.isArray(layers.starLayers)) {
    for (const layer of layers.starLayers) {
      if (layer?.img) {
        layer.img.width = 0;
        layer.img.height = 0;
        layer.img = null;
      }
    }
    layers.starLayers.length = 0;
  }
}

// =========================================================================
// 4. Geometry Normalization Helpers
// =========================================================================
function normalizeShapes(shapes) {
  const out = [];
  if (!shapes) return out;
  if (shapes instanceof Map) {
    for (const [mapId, shape] of shapes.entries()) {
      if (!shape || typeof shape !== "object") continue;
      out.push({ id: shape.id ?? mapId, shape });
    }
    return out;
  }
  if (typeof shapes[Symbol.iterator] === "function") {
    let idx = 0;
    for (const shape of shapes) {
      if (!shape || typeof shape !== "object") continue;
      const id = shape.id ?? shape.task?.id ?? shape.key ?? `node:${idx}`;
      out.push({ id, shape });
      idx++;
    }
  }
  return out;
}

function shapeCenter(shape, seedOffset = 29, isFog = false) {
  if (!shape || typeof shape !== "object") return null;
  if (Number.isFinite(shape.cx) && Number.isFinite(shape.cy)) {
    return { x: shape.cx, y: shape.cy };
  }
  if (Number.isFinite(shape.x) && Number.isFinite(shape.y)) {
    return { x: shape.x, y: shape.y };
  }
  if (Number.isFinite(shape.q) && Number.isFinite(shape.r)) {
    return jitteredSite(shape.q, shape.r, seedOffset, isFog);
  }
  return null;
}

/**
 * Resolve world coordinates for a Voronoi fog cell (used for hyperlanes and ring1 frontier diamond probes).
 * @param {any} fogShape
 * @param {number} [seedOffset]
 */
export function fogSitePosition(fogShape, seedOffset = 29) {
  if (!fogShape || typeof fogShape !== "object") return null;
  if (Number.isFinite(fogShape.x) && Number.isFinite(fogShape.y)) {
    return { x: fogShape.x, y: fogShape.y };
  }
  if (Number.isFinite(fogShape.cx) && Number.isFinite(fogShape.cy)) {
    return { x: fogShape.cx, y: fogShape.cy };
  }
  if (typeof fogShape.key === "string" && /^-?\d+,-?\d+$/.test(fogShape.key)) {
    const { q, r } = parseCellKey(fogShape.key);
    if (Number.isFinite(q) && Number.isFinite(r)) {
      return jitteredSite(q, r, seedOffset, true);
    }
  }
  if (typeof fogShape.d === "string") {
    const nums = fogShape.d.match(/-?\d+(?:\.\d+)?/g);
    if (nums && nums.length >= 2) {
      let sx = 0;
      let sy = 0;
      let count = 0;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        sx += Number(nums[i]);
        sy += Number(nums[i + 1]);
        count++;
      }
      if (count > 0) return { x: sx / count, y: sy / count };
    }
  }
  return null;
}

// =========================================================================
// 5. Hyperlanes (Deduplicated Voronoi Adjacency + Distance Fallback)
// =========================================================================
/**
 * Build deduplicated undirected hyperlane segments connecting neighboring star systems
 * and ring1 frontier fog sites using Voronoi neighbor adjacency (with distance fallback when edge metadata is absent).
 * @param {Map<any, any> | Iterable<any> | null} [shapes]
 * @param {Iterable<any> | null} [fogShapes]
 * @param {Record<string, any>} [options]
 */
export function buildHyperlanes(shapes = [], fogShapes = [], options = {}) {
  const entries = normalizeShapes(shapes);
  if (!entries.length) return [];

  const seedOffset = Number.isFinite(options?.seedOffset) ? options.seedOffset : 29;
  const includeFog = options?.includeFog !== false;
  const maxFallbackDist =
    Number.isFinite(options?.maxFallbackDist) && options.maxFallbackDist > 0
      ? options.maxFallbackDist
      : SPACING * 1.45;

  const occupiedByKey = new Map();
  const occupiedList = [];

  for (const { id, shape } of entries) {
    const pos = shapeCenter(shape, seedOffset, false);
    if (!pos) continue;
    const key =
      shape.key != null
        ? String(shape.key)
        : Number.isFinite(shape.q) && Number.isFinite(shape.r)
          ? `${shape.q},${shape.r}`
          : String(id);
    if (occupiedByKey.has(key)) continue;
    const rec = {
      id: String(id),
      key,
      x: pos.x,
      y: pos.y,
      provinceId: shape.provinceId || "",
      shape,
      hasVoronoiNeighbors: false,
    };
    occupiedByKey.set(key, rec);
    occupiedList.push(rec);
  }

  if (!occupiedList.length) return [];

  const fogByKey = new Map();
  const fogList = [];
  if (includeFog && fogShapes && typeof fogShapes[Symbol.iterator] === "function") {
    for (const f of fogShapes) {
      if (!f || f.fade) continue; // Only ring1 frontier fog gets hyperlane probes
      const pos = fogSitePosition(f, seedOffset);
      if (!pos) continue;
      const key = f.key != null ? String(f.key) : `fog:${pos.x.toFixed(1)},${pos.y.toFixed(1)}`;
      if (occupiedByKey.has(key) || fogByKey.has(key)) continue;
      const rec = { id: key, key, x: pos.x, y: pos.y, provinceId: "" };
      fogByKey.set(key, rec);
      fogList.push(rec);
    }
  }

  const seen = new Set();
  const lanes = [];
  const connectedOccupied = new Set();

  const addLane = (a, b, fog) => {
    if (!a || !b || a.key === b.key) return;
    const first = a.key < b.key ? a : b;
    const second = a.key < b.key ? b : a;
    const id = `${first.key}|${second.key}`;
    if (seen.has(id)) return;
    seen.add(id);

    const provId = fog
      ? a.provinceId || b.provinceId || ""
      : first.provinceId && first.provinceId === second.provinceId
        ? first.provinceId
        : "";

    if (!fog) {
      connectedOccupied.add(first.key);
      connectedOccupied.add(second.key);
    }

    lanes.push({
      id,
      x1: first.x,
      y1: first.y,
      x2: second.x,
      y2: second.y,
      fog: Boolean(fog),
      fromKey: first.key,
      toKey: second.key,
      fromId: first.id,
      toId: second.id,
      provId,
      interEmpire: !fog && Boolean(first.provinceId && second.provinceId && first.provinceId !== second.provinceId),
    });
  };

  // Primary pass: exact Voronoi edge adjacency (supports edge.neighborKey, edge.neighbor, edge.pA.neighbor, or poly[].neighbor)
  for (const me of occupiedList) {
    const neighborKeys = [];
    if (Array.isArray(me.shape.edges) && me.shape.edges.length) {
      for (const edge of me.shape.edges) {
        const nbKey = edge?.neighborKey ?? edge?.neighbor ?? edge?.pA?.neighbor;
        if (nbKey != null && nbKey !== "") neighborKeys.push(String(nbKey));
      }
    } else if (Array.isArray(me.shape.poly) && me.shape.poly.length) {
      for (const v of me.shape.poly) {
        if (v?.neighbor != null && v.neighbor !== "") neighborKeys.push(String(v.neighbor));
      }
    }

    if (neighborKeys.length) {
      me.hasVoronoiNeighbors = true;
      for (const nbKey of neighborKeys) {
        if (nbKey === me.key) continue;
        const nbOcc = occupiedByKey.get(nbKey);
        if (nbOcc) {
          addLane(me, nbOcc, false);
        } else if (includeFog) {
          const nbFog = fogByKey.get(nbKey);
          if (nbFog) addLane(me, nbFog, true);
        }
      }
    }
  }

  // Distance fallback: only for nodes that lack Voronoi neighbor metadata
  const maxDistSq = maxFallbackDist * maxFallbackDist;
  for (let i = 0; i < occupiedList.length; i++) {
    const me = occupiedList[i];
    if (me.hasVoronoiNeighbors) continue;

    let nearest = null;
    let nearestD2 = Infinity;
    let addedOcc = false;

    for (let j = 0; j < occupiedList.length; j++) {
      if (i === j) continue;
      const other = occupiedList[j];
      const d2 = (other.x - me.x) ** 2 + (other.y - me.y) ** 2;
      if (d2 < nearestD2) {
        nearestD2 = d2;
        nearest = other;
      }
      if (d2 <= maxDistSq) {
        addLane(me, other, false);
        addedOcc = true;
      }
    }

    if (!addedOcc && !connectedOccupied.has(me.key) && nearest && nearestD2 <= (maxFallbackDist * 2.5) ** 2) {
      addLane(me, nearest, false);
    }

    if (includeFog && fogList.length) {
      for (const f of fogList) {
        const d2 = (f.x - me.x) ** 2 + (f.y - me.y) ** 2;
        if (d2 <= maxDistSq) addLane(me, f, true);
      }
    }
  }

  return lanes;
}

// =========================================================================
// 6. Directed Quadratic Bézier Star Routes & Cross-Bot Wormholes
// =========================================================================
function buildQuadraticGeometry(fromPos, toPos, kind) {
  const dx = toPos.x - fromPos.x;
  const dy = toPos.y - fromPos.y;
  const rawDist = Math.hypot(dx, dy);
  const dist = rawDist > 1e-3 ? rawDist : 1;
  const ux = rawDist > 1e-3 ? dx / dist : 1;
  const uy = rawDist > 1e-3 ? dy / dist : 0;

  const startPad = Math.min(15, rawDist * 0.25);
  const endPad = Math.min(19, rawDist * 0.28);
  const x1 = fromPos.x + ux * startPad;
  const y1 = fromPos.y + uy * startPad;
  const x2 = toPos.x - ux * endPad;
  const y2 = toPos.y - uy * endPad;

  const midX = (x1 + x2) * 0.5;
  const midY = (y1 + y2) * 0.5;
  const nx = -uy;
  const ny = ux;
  const curve = kind === "retry" ? 26 : kind === "relay" ? -24 : 16;
  const cpx = midX + nx * curve;
  const cpy = midY + ny * curve;

  const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cpx.toFixed(1)} ${cpy.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  // Exact quadratic Bézier midpoint at t = 0.5
  const mx = 0.25 * x1 + 0.5 * cpx + 0.25 * x2;
  const my = 0.25 * y1 + 0.5 * cpy + 0.25 * y2;

  return { d, x1, y1, x2, y2, mx, my, cpx, cpy, cp: { x: cpx, y: cpy } };
}

/**
 * Build directed quadratic Bézier routes for intra-empire task chains (parentId -> task)
 * and cross-bot delegation wormholes (requester bot capital -> delegated task).
 * Supports passing tasks via options.tasks, options.occupied, or attached directly on shapes.
 * @param {Map<any, any> | Iterable<any> | null} [shapes]
 * @param {Iterable<any> | null} [provinces]
 * @param {Record<string, any>} [options]
 */
export function buildStarRoutes(shapes = [], provinces = [], options = {}) {
  const entries = normalizeShapes(shapes);
  if (!entries.length) return [];

  const seedOffset = Number.isFinite(options?.seedOffset) ? options.seedOffset : 29;
  const relayLabel = typeof options?.relayLabel === "string" && options.relayLabel ? options.relayLabel : "跨星域委派";

  const shapeById = new Map();
  const posById = new Map();
  const capitalIdByProv = new Map();
  const fallbackStarByProv = new Map();

  for (const { id, shape } of entries) {
    const sid = String(id);
    const pos = shapeCenter(shape, seedOffset, false);
    if (!pos) continue;
    shapeById.set(sid, shape);
    posById.set(sid, pos);

    const pid = shape.provinceId || shape.task?.provinceId || "";
    if (pid) {
      if (shape.kind === "capital" || sid === capitalNodeId(pid)) {
        capitalIdByProv.set(pid, sid);
      } else if (!fallbackStarByProv.has(pid)) {
        fallbackStarByProv.set(pid, sid);
      }
    }
  }

  for (const prov of provinces || []) {
    if (!prov?.id) continue;
    const cid = capitalNodeId(prov.id);
    if (shapeById.has(cid)) capitalIdByProv.set(prov.id, cid);
  }

  // Collect tasks from options.tasks, options.occupied, or inline on shapes (deduplicated by id).
  const taskById = new Map();
  const registerTask = (task, fallbackProvId = "") => {
    if (!task || !task.id) return;
    const tid = String(task.id);
    if (taskById.has(tid)) return;
    taskById.set(tid, {
      ...task,
      id: tid,
      provinceId: task.provinceId || fallbackProvId || shapeById.get(tid)?.provinceId || "",
    });
  };

  if (options?.tasks && typeof options.tasks[Symbol.iterator] === "function") {
    for (const t of options.tasks) registerTask(t);
  }
  if (options?.occupied && typeof options.occupied[Symbol.iterator] === "function") {
    for (const item of options.occupied) {
      const node = Array.isArray(item) ? item[1] : item;
      if (node?.kind === "task" && node.task) registerTask(node.task, node.provinceId);
    }
  }
  for (const { id, shape } of entries) {
    if (shape.kind === "capital") continue;
    if (shape.task && typeof shape.task === "object") {
      registerTask(shape.task, shape.provinceId);
    } else if (
      shape.parentId != null ||
      shape.requester != null ||
      shape.edgeKind != null ||
      shape.status != null ||
      shape.chainId != null
    ) {
      registerTask({ ...shape, id }, shape.provinceId);
    }
  }

  const routes = [];
  const seenRoutes = new Set();
  const seenRelays = new Set();

  // 1. Intra-empire task-chain routes (parentId -> task.id)
  for (const task of taskById.values()) {
    if (!task.parentId || String(task.parentId) === task.id) continue;
    const fromId = String(task.parentId);
    const toId = task.id;
    const fromPos = posById.get(fromId);
    const toPos = posById.get(toId);
    if (!fromPos || !toPos) continue;

    const rk = `${fromId}->${toId}`;
    if (seenRoutes.has(rk)) continue;
    seenRoutes.add(rk);

    const kind = task.edgeKind || "follow_up";
    const st = task.mapState || mapStateOf(task.status);
    const active = st === "marching" || st === "beacon";
    const parentTask = taskById.get(fromId);
    const chainId = task.chainId || parentTask?.chainId || "";
    const junId = junIdOf(task);
    const geom = buildQuadraticGeometry(fromPos, toPos, kind);

    routes.push({
      id: `route:${rk}`,
      fromId,
      toId,
      provinceId: task.provinceId || shapeById.get(toId)?.provinceId || "",
      fromProvinceId: parentTask?.provinceId || shapeById.get(fromId)?.provinceId || "",
      chainId,
      junId,
      kind,
      isRelay: false,
      active,
      label: mapEdgeLabel(kind),
      taskIds: [toId, fromId],
      ...geom,
    });
  }

  // 2. Cross-bot delegation wormholes (requester employee capital -> delegated task)
  const addRelay = (fromId, toId, label = relayLabel) => {
    if (!fromId || !toId || fromId === toId) return;
    const fromPos = posById.get(fromId);
    const toPos = posById.get(toId);
    if (!fromPos || !toPos) return;
    const rk = `${fromId}->${toId}`;
    if (seenRelays.has(rk)) return;
    seenRelays.add(rk);

    const targetTask = taskById.get(toId);
    const toShape = shapeById.get(toId);
    const fromShape = shapeById.get(fromId);
    const geom = buildQuadraticGeometry(fromPos, toPos, "relay");

    routes.push({
      id: `relay:${rk}`,
      fromId,
      toId,
      provinceId: targetTask?.provinceId || toShape?.provinceId || "",
      fromProvinceId: fromShape?.provinceId || "",
      chainId: "",
      junId: targetTask ? junIdOf(targetTask) : toShape?.junId || "",
      kind: "relay",
      isRelay: true,
      active: true,
      label: label || relayLabel,
      taskIds: targetTask ? [toId] : [],
      ...geom,
    });
  };

  for (const task of taskById.values()) {
    const toShape = shapeById.get(task.id);
    if (!toShape) continue;
    const targetProvId = task.provinceId || toShape.provinceId || "";
    const req = task.requester;
    if (req?.kind === "employee" && req.id && req.id !== targetProvId) {
      const fromId = capitalIdByProv.get(req.id) || fallbackStarByProv.get(req.id) || capitalNodeId(req.id);
      if (posById.has(fromId)) {
        addRelay(fromId, task.id, relayLabel);
      }
    }
  }

  // Optional explicit relays (e.g. layout.relays) merged without duplicates
  if (Array.isArray(options?.relays)) {
    for (const rel of options.relays) {
      if (!rel?.fromId || !rel?.toId) continue;
      addRelay(String(rel.fromId), String(rel.toId), rel.label || relayLabel);
    }
  }

  return routes;
}

// =========================================================================
// 7. Fit-Camera Calculation (Container-Relative, No Prototype Bars Assumed)
// =========================================================================
/**
 * Compute { x, y, scale } fitting all occupied Voronoi cell vertices (or star centroids)
 * inside the viewport with optional safe insets. Handles empty shapes and 0 viewports cleanly.
 * @param {Map<any, any> | Iterable<any> | null} [shapes]
 * @param {number} [viewportWidth]
 * @param {number} [viewportHeight]
 * @param {Record<string, any>} [insets]
 */
export function computeStarFitCamera(shapes = [], viewportWidth = 0, viewportHeight = 0, insets = {}) {
  const vw = Number(viewportWidth);
  const vh = Number(viewportHeight);
  if (!Number.isFinite(vw) || !Number.isFinite(vh) || vw <= 0 || vh <= 0) {
    return { x: 0, y: 0, scale: 1 };
  }

  const entries = normalizeShapes(shapes);
  if (!entries.length) {
    return { x: vw / 2, y: vh / 2, scale: 1 };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let hasPolygonPts = false;

  const includePt = (px, py) => {
    if (!Number.isFinite(px) || !Number.isFinite(py)) return;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  };

  for (const { shape } of entries) {
    const pts =
      Array.isArray(shape.allPts) && shape.allPts.length
        ? shape.allPts
        : Array.isArray(shape.poly) && shape.poly.length
          ? shape.poly
          : null;
    if (pts) {
      hasPolygonPts = true;
      for (const v of pts) includePt(v?.x, v?.y);
    } else {
      const c = shapeCenter(shape);
      if (c) includePt(c.x, c.y);
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minY) || !Number.isFinite(maxY)) {
    return { x: vw / 2, y: vh / 2, scale: 1 };
  }

  const padX = hasPolygonPts ? 36 : SPACING * 0.6;
  const padTop = hasPolygonPts ? 62 : SPACING * 0.6;
  const padBottom = hasPolygonPts ? 56 : SPACING * 0.6;
  minX -= padX;
  maxX += padX;
  minY -= padTop;
  maxY += padBottom;

  const rawTop = Number.isFinite(insets?.top) ? Math.max(0, insets.top) : 56;
  const rawRight = Number.isFinite(insets?.right) ? Math.max(0, insets.right) : 48;
  const rawBottom = Number.isFinite(insets?.bottom) ? Math.max(0, insets.bottom) : 48;
  const rawLeft = Number.isFinite(insets?.left) ? Math.max(0, insets.left) : 48;

  const effLeft = Math.min(rawLeft, vw * 0.4);
  const effRight = Math.min(rawRight, vw * 0.4);
  const effTop = Math.min(rawTop, vh * 0.4);
  const effBottom = Math.min(rawBottom, vh * 0.4);

  const availW = Math.max(80, vw - effLeft - effRight);
  const availH = Math.max(80, vh - effTop - effBottom);

  const worldW = Math.max(120, maxX - minX);
  const worldH = Math.max(120, maxY - minY);

  const minScale = Number.isFinite(insets?.minScale) && insets.minScale > 0 ? insets.minScale : 0.42;
  const maxScale = Number.isFinite(insets?.maxScale) && insets.maxScale >= minScale ? insets.maxScale : 1.08;
  const scale = Math.min(maxScale, Math.max(minScale, Math.min(availW / worldW, availH / worldH)));

  const x = effLeft + availW / 2 - ((minX + maxX) / 2) * scale;
  const y = effTop + availH / 2 - ((minY + maxY) / 2) * scale;

  return { x, y, scale };
}
