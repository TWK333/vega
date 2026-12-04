// Pure Voronoi + 3-octave fractal shared border + jigsaw puzzle engine for Group Chat Territory Map.
// Adapted from vega-map-v13-voronoi.html for real Vega group bots (州/治所), task chains (郡) and tasks (县).
import { taskLabel } from "./task-status.js";
import { resolvePixelAvatar } from "../../shared/employee-avatars";

export const SPACING = 168;
export const SQUARE_SIZE = 132;
const SQRT3 = Math.sqrt(3);
const DIRS = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

// =========================================================================
// Bot-derived Cartographic Color Engine
// Each bot's 治所 (capital) and surrounding territory harmonize with that bot's own pixel avatar color.
// =========================================================================
function hexToRgb(hex) {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex || "");
  if (!m) return { r: 56, g: 120, b: 251 };
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return "#" + [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, "0")).join("");
}

function mixHex(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
}

function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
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

function rgbaOf(hex, alpha) {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Derive light (浅色星图) and dark (暗夜沙盘) province/capital palettes directly from a bot's signature hex color. */
export function buildProvincePalette(rawHex) {
  const { r, g, b } = hexToRgb(rawHex);
  const hsl = rgbToHsl(r, g, b);
  const neutral = hsl.s < 0.14;
  // Normalize very dark or very bright bot colors so borders, text and territory washes stay crisp & legible.
  const baseLight = neutral ? "#4b5563" : hslToHex(hsl.h, Math.min(0.84, Math.max(0.42, hsl.s)), Math.min(0.48, Math.max(0.32, hsl.l)));
  const baseDark = neutral ? "#94a3b8" : hslToHex(hsl.h, Math.min(0.88, Math.max(0.55, hsl.s)), Math.min(0.68, Math.max(0.54, hsl.l)));
  const deepTextLight = neutral ? "#1e293b" : hslToHex(hsl.h, Math.min(0.82, Math.max(0.45, hsl.s)), 0.27);
  const brightTextDark = neutral ? "#e2e8f0" : hslToHex(hsl.h, Math.min(0.92, Math.max(0.62, hsl.s)), 0.82);

  // Capital ground stays clearly in the bot's own color family on a cool porcelain base harmonized with Vega UI.
  const capitalLightFill = mixHex("#f8fafc", baseLight, neutral ? 0.14 : 0.12);
  const capitalLightCore = mixHex("#ffffff", baseLight, neutral ? 0.04 : 0.05);
  const capitalLightEdge = mixHex("#edf2f7", baseLight, neutral ? 0.24 : 0.28);
  const capitalLightHover = mixHex("#ffffff", baseLight, neutral ? 0.16 : 0.19);
  const capitalDarkFill = rgbaOf(baseDark, 0.32);
  const capitalDarkCore = rgbaOf(baseDark, 0.42);
  const capitalDarkEdge = rgbaOf(baseDark, 0.14);
  const capitalDarkHover = rgbaOf(baseDark, 0.46);

  return {
    light: {
      border: baseLight,
      ribbon: baseLight,
      text: deepTextLight,
      crest: baseLight,
      capitalFill: capitalLightFill,
      capitalCore: capitalLightCore,
      capitalEdge: capitalLightEdge,
      capitalHoverFill: capitalLightHover,
      capitalStroke: baseLight,
    },
    dark: {
      border: baseDark,
      ribbon: baseDark,
      text: brightTextDark,
      crest: mixHex(baseDark, "#0f172a", 0.22),
      capitalFill: capitalDarkFill,
      capitalCore: capitalDarkCore,
      capitalEdge: capitalDarkEdge,
      capitalHoverFill: capitalDarkHover,
      capitalStroke: brightTextDark,
    },
  };
}

// Analogous hue/lightness offsets so each 郡 (task/chain) inside a bot's state stays harmoniously close to the bot's color
// while remaining visually distinct from neighboring chains AND from the brighter 治所 (capital) tile.
const JUN_HARMONY_OFFSETS = [
  { dh: 0, dlLight: 0, mixLight: 0.28, alphaDark: 0.24 },
  { dh: 18, dlLight: -0.02, mixLight: 0.31, alphaDark: 0.26 },
  { dh: -18, dlLight: 0.02, mixLight: 0.27, alphaDark: 0.23 },
  { dh: 30, dlLight: -0.03, mixLight: 0.29, alphaDark: 0.25 },
  { dh: -28, dlLight: 0.01, mixLight: 0.30, alphaDark: 0.24 },
  { dh: 10, dlLight: -0.05, mixLight: 0.34, alphaDark: 0.28 },
  { dh: -10, dlLight: 0.04, mixLight: 0.24, alphaDark: 0.21 },
];

export function buildJunPaletteForBot(rawHex, variantIndex = 0) {
  const { r, g, b } = hexToRgb(rawHex);
  const hsl = rgbToHsl(r, g, b);
  const neutral = hsl.s < 0.14;
  const off = JUN_HARMONY_OFFSETS[variantIndex % JUN_HARMONY_OFFSETS.length];

  if (neutral) {
    const lightShades = ["#dbe2ec", "#d2dbe8", "#e1e7f0", "#cbd5e4", "#dde3ec", "#d6dfe9", "#e4e9f1"];
    const darkAlphas = [0.22, 0.26, 0.19, 0.28, 0.23, 0.25, 0.20];
    const lightFill = lightShades[variantIndex % lightShades.length];
    const darkAlpha = darkAlphas[variantIndex % darkAlphas.length];
    return {
      light: {
        fill: lightFill,
        hoverFill: mixHex(lightFill, "#ffffff", 0.36),
        ribbon: "#64748b",
        stroke: "#475569",
        castle: "#334155",
        castleHover: "#2860e1",
        label: "#1e293b",
      },
      dark: {
        fill: `rgba(148, 163, 184, ${darkAlpha})`,
        hoverFill: `rgba(148, 163, 184, ${Math.min(0.46, darkAlpha + 0.14)})`,
        ribbon: "#94a3b8",
        stroke: "#cbd5e1",
        castle: "#64748b",
        castleHover: "#93c5fd",
        label: "#e2e8f0",
      },
    };
  }

  const h = hsl.h + off.dh;
  const s = Math.min(0.84, Math.max(0.42, hsl.s));
  const toneLight = hslToHex(h, s, Math.min(0.5, Math.max(0.35, hsl.l + off.dlLight)));
  const toneDark = hslToHex(h, Math.min(0.88, s + 0.06), Math.min(0.66, Math.max(0.52, hsl.l + 0.08)));

  return {
    light: {
      fill: mixHex("#f1f5f9", toneLight, off.mixLight),
      hoverFill: mixHex("#ffffff", toneLight, Math.min(0.44, off.mixLight + 0.1)),
      ribbon: toneLight,
      stroke: hslToHex(h, s, 0.38),
      castle: hslToHex(h, s, 0.36),
      castleHover: hslToHex(h, Math.min(0.92, s + 0.08), 0.48),
      label: hslToHex(h, s, 0.28),
    },
    dark: {
      fill: rgbaOf(toneDark, off.alphaDark),
      hoverFill: rgbaOf(toneDark, Math.min(0.48, off.alphaDark + 0.15)),
      ribbon: toneDark,
      stroke: hslToHex(h, Math.min(0.9, s + 0.08), 0.72),
      castle: hslToHex(h, s, 0.48),
      castleHover: hslToHex(h, Math.min(0.94, s + 0.08), 0.62),
      label: hslToHex(h, Math.min(0.92, s + 0.08), 0.8),
    },
  };
}

export const LIFECYCLE_TERRITORY_TINTS = {
  stopped: {
    light: { fill: "#dde3ec", hoverFill: "#e9eef6", castle: "#64748b", castleHover: "#475569", badgeBg: "#64748b", badgeText: "#ffffff" },
    dark: { fill: "rgba(100, 116, 139, 0.22)", hoverFill: "rgba(148, 163, 184, 0.35)", castle: "#64748b", castleHover: "#94a3b8", badgeBg: "#475569", badgeText: "#e2e8f0" },
  },
  cancelled: {
    light: { fill: "#e4e8ef", hoverFill: "#eef1f6", castle: "#8896a8", castleHover: "#64748b", badgeBg: "#64748b", badgeText: "#ffffff" },
    dark: { fill: "rgba(120, 130, 145, 0.16)", hoverFill: "rgba(148, 163, 184, 0.28)", castle: "#64748b", castleHover: "#94a3b8", badgeBg: "#475569", badgeText: "#cbd5e1" },
  },
  sealed: {
    light: { fill: "#cbd5e1", hoverFill: "#dae2ec", castle: "#475569", castleHover: "#334155", badgeBg: "#6b1d28", badgeText: "#f8fafc" },
    dark: { fill: "rgba(30, 41, 59, 0.78)", hoverFill: "rgba(51, 65, 85, 0.86)", castle: "#475569", castleHover: "#64748b", badgeBg: "#6b1d28", badgeText: "#f1f5f9" },
  },
  failed: {
    light: { fill: "#f5d4d8", hoverFill: "#fbe3e6", castle: "#dc2626", castleHover: "#ef4444", badgeBg: "#dc2626", badgeText: "#ffffff" },
    dark: { fill: "rgba(220, 38, 38, 0.26)", hoverFill: "rgba(239, 68, 68, 0.38)", castle: "#dc2626", castleHover: "#f87171", badgeBg: "#ef4444", badgeText: "#ffffff" },
  },
};

export function hash2(key, seedOffset = 29) {
  let h = (2166136261 ^ (seedOffset * 16777619)) >>> 0;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const cellKey = (q, r) => `${q},${r}`;
export const parseCellKey = (key) => {
  const [q, r] = key.split(",").map(Number);
  return { q, r };
};
export const hexDist = (a, b) =>
  (Math.abs(a.q - b.q) + Math.abs(a.q + a.r - b.q - b.r) + Math.abs(a.r - b.r)) / 2;

export function axialToWorld(q, r) {
  return {
    x: SPACING * (q + r * 0.5),
    y: SPACING * (SQRT3 / 2) * r,
  };
}

export function mapStateOf(status) {
  if (status === "waiting" || status === "approval") return "beacon";
  if (status === "running" || status === "recovering") return "marching";
  if (status === "done") return "captured";
  if (status === "stopped") return "stopped";
  if (status === "cancelled") return "cancelled";
  if (status === "sealed") return "sealed";
  if (status === "failed") return "failed";
  return "camped";
}

export function mapStateLabel(status) {
  return taskLabel(status);
}

export function mapEdgeLabel(kind) {
  if (kind === "follow_up") return "后续";
  if (kind === "fork") return "分支";
  if (kind === "retry") return "重做";
  if (kind === "subtask") return "子任务";
  return "推进";
}

export const junIdOf = (task) => task.chainId || `jun:${task.id}`;
export const capitalNodeId = (provinceId) => `capital:${provinceId}`;

export function shortCrest(name) {
  const cleaned = String(name || "").replace(/^[\s【\[「(]+/, "").trim();
  return [...cleaned][0] || "州";
}

/**
 * Deterministic, harmoniously spaced capital seeds so each bot's 治所 sits at the core of its state
 * while neighboring states naturally touch to form a cohesive continent with interstate borders.
 */
export function capitalSeedsForCount(count) {
  if (count <= 0) return [];
  if (count === 1) return [{ q: 0, r: 0 }];
  if (count === 2) return [{ q: -1, r: 0 }, { q: 1, r: 0 }];
  if (count === 3) return [{ q: -1, r: 1 }, { q: 1, r: -1 }, { q: 1, r: 1 }];
  if (count === 4) return [{ q: -1, r: 0 }, { q: 1, r: -2 }, { q: 2, r: 0 }, { q: 0, r: 2 }];

  const seeds = [];
  const seen = new Set();
  const push = (q, r) => {
    const k = cellKey(q, r);
    if (!seen.has(k)) {
      seen.add(k);
      seeds.push({ q, r });
    }
  };
  // Ring radius 2 (6 evenly spaced seats, mutual distance 2)
  const ring2 = [
    { q: -2, r: 0 },
    { q: 0, r: -2 },
    { q: 2, r: -2 },
    { q: 2, r: 0 },
    { q: 0, r: 2 },
    { q: -2, r: 2 },
  ];
  for (const s of ring2) {
    if (seeds.length >= count) return seeds;
    push(s.q, s.r);
  }
  // Outer rings with stride 3 for 7+ bots
  for (let ring = 2; seeds.length < count; ring++) {
    const radius = ring * 3 - 1;
    let q = -radius;
    let r = 0;
    const steps = [
      { dq: 1, dr: -1 },
      { dq: 1, dr: 0 },
      { dq: 0, dr: 1 },
      { dq: -1, dr: 1 },
      { dq: -1, dr: 0 },
      { dq: 0, dr: -1 },
    ];
    for (const step of steps) {
      for (let s = 0; s < radius; s++) {
        if (s % 2 === 0) {
          push(q, r);
          if (seeds.length >= count) return seeds;
        }
        q += step.dq;
        r += step.dr;
      }
    }
  }
  return seeds;
}

export function buildProvinces(members = [], groupEmployees = [], runningIds = []) {
  const empById = new Map((groupEmployees || []).map((e) => [e.id, e]));
  const memberById = new Map((members || []).map((m) => [m.id, m]));
  const orderedIds = [];
  const seen = new Set();
  for (const e of groupEmployees || []) {
    if (e?.id && !seen.has(e.id)) {
      seen.add(e.id);
      orderedIds.push(e.id);
    }
  }
  for (const m of members || []) {
    if (m?.id && !seen.has(m.id)) {
      seen.add(m.id);
      orderedIds.push(m.id);
    }
  }
  const runningSet = new Set(runningIds || []);
  const seeds = capitalSeedsForCount(orderedIds.length);
  return orderedIds.map((id, idx) => {
    const emp = empById.get(id);
    const mem = memberById.get(id);
    const name = emp?.name || mem?.name || "热心市民";
    const avatar = emp?.avatar || mem?.avatar || "";
    const pixel = resolvePixelAvatar(avatar, id || name);
    const pal = buildProvincePalette(pixel.hex);
    return {
      id,
      name,
      short: shortCrest(name),
      avatar,
      pixel,
      hex: pixel.hex,
      mine: Boolean(emp?.mine ?? mem?.mine),
      ownerName: emp?.ownerName || "",
      sleeping: Boolean(emp?.sleeping),
      moodWeather: emp?.moodWeather || "",
      running: runningSet.has(id),
      endedHidden: mem?.endedHidden || 0,
      seed: seeds[idx] || { q: 0, r: 0 },
      dark: pal.dark,
      light: pal.light,
    };
  });
}

export function buildJunColorMap(tasks, provinces) {
  const map = new Map();
  const provById = new Map(provinces.map((p) => [p.id, p]));
  const perProvCount = new Map();
  for (const task of tasks) {
    const jid = junIdOf(task);
    if (map.has(jid)) continue;
    const prov = provById.get(task.provinceId);
    const count = perProvCount.get(task.provinceId) || 0;
    perProvCount.set(task.provinceId, count + 1);
    map.set(jid, buildJunPaletteForBot(prov?.hex || "#3878fb", count));
  }
  return map;
}

export function jitteredSite(q, r, seedOffset = 29, isFog = false) {
  const { x: baseX, y: baseY } = axialToWorld(q, r);
  const angle = hash2(`sa:${q},${r}`, seedOffset) * Math.PI * 2;
  const maxJ = isFog ? SPACING * 0.34 : SPACING * 0.22;
  const radius = (0.14 + hash2(`sr:${q},${r}`, seedOffset) * 0.86) * maxJ;
  return {
    x: baseX + Math.cos(angle) * radius,
    y: baseY + Math.sin(angle) * radius,
  };
}

export function clipVoronoiCell(site, allSites) {
  const M = 520;
  let poly = [
    { x: site.x - M, y: site.y - M, neighbor: null },
    { x: site.x + M, y: site.y - M, neighbor: null },
    { x: site.x + M, y: site.y + M, neighbor: null },
    { x: site.x - M, y: site.y + M, neighbor: null },
  ];

  const nearby = allSites
    .filter((s) => s.key !== site.key)
    .map((s) => ({ s, d2: (s.x - site.x) ** 2 + (s.y - site.y) ** 2 }))
    .filter((item) => item.d2 < (SPACING * 3.4) ** 2)
    .sort((a, b) => a.d2 - b.d2);

  const EPS = 1e-6;
  for (const { s: other } of nearby) {
    const mx = (site.x + other.x) * 0.5;
    const my = (site.y + other.y) * 0.5;
    const nx = site.x - other.x;
    const ny = site.y - other.y;
    const side = (p) => (p.x - mx) * nx + (p.y - my) * ny;

    const out = [];
    const n = poly.length;
    if (n < 3) break;
    for (let i = 0; i < n; i++) {
      const cur = poly[i];
      const nxt = poly[(i + 1) % n];
      const dCur = side(cur);
      const dNxt = side(nxt);
      const inCur = dCur >= -EPS;
      const inNxt = dNxt >= -EPS;

      if (inCur && inNxt) {
        out.push(cur);
      } else if (inCur && !inNxt) {
        out.push(cur);
        const t = dCur / (dCur - dNxt);
        out.push({
          x: cur.x + (nxt.x - cur.x) * t,
          y: cur.y + (nxt.y - cur.y) * t,
          neighbor: other.key,
        });
      } else if (!inCur && inNxt) {
        const t = dCur / (dCur - dNxt);
        out.push({
          x: cur.x + (nxt.x - cur.x) * t,
          y: cur.y + (nxt.y - cur.y) * t,
          neighbor: cur.neighbor,
        });
      }
    }
    poly = out;
  }

  const cleaned = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const prev = cleaned[cleaned.length - 1];
    if (!prev || Math.hypot(cur.x - prev.x, cur.y - prev.y) > 0.6) cleaned.push(cur);
  }
  if (
    cleaned.length > 2 &&
    Math.hypot(cleaned[0].x - cleaned[cleaned.length - 1].x, cleaned[0].y - cleaned[cleaned.length - 1].y) <= 0.6
  ) {
    cleaned.pop();
  }
  return cleaned;
}

export function fractalEdge(pA, pB, seedOffset = 29, cache = new Map()) {
  const kA = `${Math.round(pA.x * 10)}:${Math.round(pA.y * 10)}`;
  const kB = `${Math.round(pB.x * 10)}:${Math.round(pB.y * 10)}`;
  const reversed = kA > kB;
  const start = reversed ? pB : pA;
  const end = reversed ? pA : pB;
  const cacheKey = `${seedOffset}|${reversed ? kB : kA}|${reversed ? kA : kB}`;

  let pts = cache.get(cacheKey);
  if (!pts) {
    const baseLen = Math.hypot(end.x - start.x, end.y - start.y);
    const depth = baseLen > 75 ? 3 : baseLen > 30 ? 2 : baseLen > 12 ? 1 : 0;
    const amps = [0.22, 0.17, 0.12];

    function subdivide(a, b, level, tag) {
      if (level >= depth) return [a, b];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 7) return [a, b];
      const nx = -dy / len;
      const ny = dx / len;
      const t = 0.42 + hash2(`ft:${cacheKey}:${tag}`, seedOffset) * 0.16;
      const disp = (hash2(`fd:${cacheKey}:${tag}`, seedOffset) - 0.5) * 2 * amps[level] * len;
      const mid = {
        x: a.x + dx * t + nx * disp,
        y: a.y + dy * t + ny * disp,
      };
      const left = subdivide(a, mid, level + 1, tag + "L");
      const right = subdivide(mid, b, level + 1, tag + "R");
      return [...left.slice(0, -1), ...right];
    }
    pts = subdivide(start, end, 0, "");
    cache.set(cacheKey, pts);
  }
  return reversed ? [...pts].reverse() : pts;
}

export function ptsToPolyline(pts, includeMove = true) {
  if (!pts.length) return "";
  let d = includeMove ? `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}` : "";
  for (let i = 1; i < pts.length; i++) d += ` L ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}`;
  return d;
}

export function polygonCentroid(verts) {
  let a = 0;
  let cx = 0;
  let cy = 0;
  const n = verts.length;
  for (let i = 0; i < n; i++) {
    const p = verts[i];
    const q = verts[(i + 1) % n];
    const cross = p.x * q.y - q.x * p.y;
    a += cross;
    cx += (p.x + q.x) * cross;
    cy += (p.y + q.y) * cross;
  }
  if (Math.abs(a) < 1e-4) {
    return {
      x: verts.reduce((s, v) => s + v.x, 0) / n,
      y: verts.reduce((s, v) => s + v.y, 0) / n,
    };
  }
  a *= 0.5;
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

/**
 * Core-aware outward Voronoi layout:
 * - Each bot claims a dedicated Capital (治所) cell at its province core.
 * - Existing tasks keep their assigned cells (from previousCells) so additions/deletions do not shuffle the continent.
 * - New tasks encircle their capital first (keeping 治所 at the core of the state), then expand outward in their sector
 *   while avoiding rival capitals' immediate core rings.
 */
export function computeGroupRealmLayout({ provinces, tasks, seedOffset = 29, previousCells = new Map() }) {
  const occupied = new Map(); // cellKey -> { kind: "capital" | "task", id, provinceId, junId, province?, task? }
  const nodeCells = new Map(); // nodeId -> { q, r }
  const nextCells = new Map(); // nodeId -> { q, r } for persistence across updates

  if (!provinces.length) {
    return {
      occupied,
      coords: new Map(),
      fogShapes: [],
      borders: { byProv: new Map(), byJun: new Map(), xianSeams: [], junBorders: [], interstate: [] },
      relays: [],
      cellAssignments: nextCells,
    };
  }

  // 1. Place every bot's Capital (治所) first, honoring previousCells if still free.
  const fallbackPool = capitalSeedsForCount(Math.max(provinces.length + 6, 12));
  const capitalCoords = new Map(); // provinceId -> { q, r }
  for (const prov of provinces) {
    const cid = capitalNodeId(prov.id);
    let chosen = null;
    const prev = previousCells.get(cid);
    if (prev && !occupied.has(cellKey(prev.q, prev.r))) {
      chosen = { q: prev.q, r: prev.r };
    } else if (!occupied.has(cellKey(prov.seed.q, prov.seed.r))) {
      chosen = { q: prov.seed.q, r: prov.seed.r };
    } else {
      chosen = fallbackPool.find((s) => !occupied.has(cellKey(s.q, s.r))) || { q: 0, r: 0 };
    }
    const k = cellKey(chosen.q, chosen.r);
    const node = { kind: "capital", id: cid, provinceId: prov.id, junId: cid, province: prov };
    occupied.set(k, node);
    nodeCells.set(cid, chosen);
    nextCells.set(cid, { q: chosen.q, r: chosen.r, provinceId: prov.id });
    capitalCoords.set(prov.id, chosen);
  }

  // Compute outward sector unit vector for each province (away from the centroid of all capitals).
  const capWorld = new Map();
  let meanX = 0;
  let meanY = 0;
  for (const prov of provinces) {
    const pos = axialToWorld(capitalCoords.get(prov.id).q, capitalCoords.get(prov.id).r);
    capWorld.set(prov.id, pos);
    meanX += pos.x;
    meanY += pos.y;
  }
  meanX /= provinces.length;
  meanY /= provinces.length;

  const outwardDir = new Map();
  for (const prov of provinces) {
    const pos = capWorld.get(prov.id);
    const dx = pos.x - meanX;
    const dy = pos.y - meanY;
    const len = Math.hypot(dx, dy);
    outwardDir.set(prov.id, len > 1 ? { x: dx / len, y: dy / len } : { x: 0, y: 0 });
  }

  const byProv = new Map(provinces.map((p) => [p.id, p]));

  // Organic core-preserving outward claim function:
  // Keeps each bot's 治所 (capital) centered inside its province by wrapping ring-1 around it evenly,
  // while guiding outer rings (dist >= 2) outward along the province's sector away from rival capitals.
  function claimNear(anchor, taskId, provinceId, targetJunId) {
    const myCap = capitalCoords.get(provinceId);
    const myCapWorld = capWorld.get(provinceId);
    const outVec = outwardDir.get(provinceId);

    // Compute current center of mass of this province's occupied cells so new cells balance around the capital!
    let provSumX = 0;
    let provSumY = 0;
    let provCount = 0;
    for (const [ok, onode] of occupied.entries()) {
      if (onode.provinceId !== provinceId) continue;
      const op = parseCellKey(ok);
      const ow = axialToWorld(op.q, op.r);
      provSumX += ow.x - myCapWorld.x;
      provSumY += ow.y - myCapWorld.y;
      provCount++;
    }
    const driftLen = Math.hypot(provSumX, provSumY);

    const visited = new Set([cellKey(anchor.q, anchor.r)]);
    let frontier = [anchor];

    while (frontier.length) {
      const next = [];
      const openCandidates = [];
      for (const cell of frontier) {
        for (let d = 0; d < 6; d++) {
          const cand = { q: cell.q + DIRS[d].q, r: cell.r + DIRS[d].r };
          const k = cellKey(cand.q, cand.r);
          if (visited.has(k)) continue;
          visited.add(k);
          if (!occupied.has(k)) {
            let ownProvNeighbors = 0;
            let sameJunNeighbors = 0;
            for (let n = 0; n < 6; n++) {
              const nb = occupied.get(cellKey(cand.q + DIRS[n].q, cand.r + DIRS[n].r));
              if (nb && nb.provinceId === provinceId) {
                ownProvNeighbors++;
                if (nb.junId === targetJunId) sameJunNeighbors++;
              }
            }
            const distToMyCap = hexDist(cand, myCap);
            const hugsCapital = distToMyCap === 1 ? 3.2 : 0;

            const cw = axialToWorld(cand.q, cand.r);
            const rdx = cw.x - myCapWorld.x;
            const rdy = cw.y - myCapWorld.y;
            const rlen = Math.hypot(rdx, rdy) || 1;
            const ux = rdx / rlen;
            const uy = rdy / rlen;

            // Counter-balance drift so the capital remains visually at the core of the state
            const balanceBonus =
              driftLen > 10 && provCount > 1
                ? -((provSumX / driftLen) * ux + (provSumY / driftLen) * uy) * (distToMyCap === 1 ? 1.5 : 0.7)
                : 0;

            // Outward vector mainly guides ring 2+ expansion so states expand naturally without tangling
            const outwardBonus = (outVec.x * ux + outVec.y * uy) * (distToMyCap >= 2 ? 1.35 : 0.2);

            // Avoid encroaching deeply into rival capitals' territory (prefer neutral seam over wrapping behind rival)
            let rivalPenalty = 0;
            for (const other of provinces) {
              if (other.id === provinceId) continue;
              const oCap = capitalCoords.get(other.id);
              const dOther = hexDist(cand, oCap);
              if (dOther < distToMyCap) rivalPenalty += 4.2;
              else if (dOther === 1 && distToMyCap > 1) rivalPenalty += 2.6;
            }

            const jitter = hash2(`grow:${taskId}:${k}`, seedOffset) * 0.45;
            const score =
              ownProvNeighbors * 2.0 +
              sameJunNeighbors * 1.45 +
              hugsCapital +
              balanceBonus +
              outwardBonus -
              distToMyCap * 0.85 -
              rivalPenalty +
              jitter;
            openCandidates.push({ cand, score });
          } else {
            next.push(cand);
          }
        }
      }
      if (openCandidates.length) {
        openCandidates.sort((a, b) => b.score - a.score);
        return openCandidates[0].cand;
      }
      frontier = next;
    }
    return anchor;
  }

  // 2. Restore previously placed tasks first so adding or deleting a task never shuffles other cities:
  // deleting a task simply returns its own tile back to unclaimed fog.
  const validTasks = tasks.filter((t) => byProv.has(t.provinceId));
  const placedIds = new Set();
  const existingOrdered = [...validTasks]
    .filter((t) => previousCells.has(t.id))
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)));

  for (const task of existingOrdered) {
    const prev = previousCells.get(task.id);
    const k = cellKey(prev.q, prev.r);
    if (occupied.has(k)) continue;
    const node = { kind: "task", id: task.id, provinceId: task.provinceId, junId: junIdOf(task), task };
    occupied.set(k, node);
    nodeCells.set(task.id, { q: prev.q, r: prev.r });
    nextCells.set(task.id, { q: prev.q, r: prev.r, provinceId: task.provinceId });
    placedIds.add(task.id);
  }

  // 3. Place new or reorganized tasks in deterministic chronological / chain order
  const newTasks = validTasks
    .filter((t) => !placedIds.has(t.id))
    .sort((a, b) => {
      const pDiff = (a.parentId ? 1 : 0) - (b.parentId ? 1 : 0);
      if (pDiff !== 0) return pDiff;
      const sDiff = (a.chainSeq ?? 9999) - (b.chainSeq ?? 9999);
      if (sDiff !== 0) return sDiff;
      const cDiff = (a.createdAt || 0) - (b.createdAt || 0);
      if (cDiff !== 0) return cDiff;
      return String(a.id).localeCompare(String(b.id));
    });

  for (const task of newTasks) {
    const myCap = capitalCoords.get(task.provinceId);
    let anchor = myCap;
    if (task.parentId && nodeCells.has(task.parentId)) {
      anchor = nodeCells.get(task.parentId);
    } else if (task.chainId) {
      // If another member of this chain is already placed in this province, sprout near it
      const peer = validTasks.find(
        (other) => other.id !== task.id && other.chainId === task.chainId && other.provinceId === task.provinceId && nodeCells.has(other.id),
      );
      if (peer) anchor = nodeCells.get(peer.id);
    }
    const target = claimNear(anchor, task.id, task.provinceId, junIdOf(task));
    const k = cellKey(target.q, target.r);
    const node = { kind: "task", id: task.id, provinceId: task.provinceId, junId: junIdOf(task), task };
    occupied.set(k, node);
    nodeCells.set(task.id, target);
    nextCells.set(task.id, { q: target.q, r: target.r, provinceId: task.provinceId });
    placedIds.add(task.id);
  }

  // 4. Surround with 3 rings of jittered fog sites so outer coastlines stay organic
  const fogKeys = new Set();
  const addRing = (keys) => {
    const added = [];
    for (const key of keys) {
      const { q, r } = parseCellKey(key);
      for (const d of DIRS) {
        const nk = cellKey(q + d.q, r + d.r);
        if (!occupied.has(nk) && !fogKeys.has(nk)) {
          fogKeys.add(nk);
          added.push(nk);
        }
      }
    }
    return added;
  };
  const ring1 = addRing([...occupied.keys()]);
  const ring2 = addRing(ring1);
  addRing(ring2);
  const ring1Set = new Set(ring1);
  const ring2Set = new Set(ring2);

  // 5. Build unified Voronoi sites
  const allSites = [];
  for (const [k, node] of occupied.entries()) {
    const { q, r } = parseCellKey(k);
    const pos = jitteredSite(q, r, seedOffset, false);
    allSites.push({ key: k, q, r, x: pos.x, y: pos.y, node, isFog: false });
  }
  for (const k of fogKeys) {
    const { q, r } = parseCellKey(k);
    const pos = jitteredSite(q, r, seedOffset, true);
    allSites.push({ key: k, q, r, x: pos.x, y: pos.y, node: null, isFog: true });
  }

  // 6. Compute exact Voronoi cells + fractalized paths
  const coords = new Map();
  const fogShapes = [];
  const fractalCache = new Map();

  for (const s of allSites) {
    if (s.isFog && !ring1Set.has(s.key) && !ring2Set.has(s.key)) continue;
    const poly = clipVoronoiCell(s, allSites);
    if (poly.length < 3) continue;
    let d = "";
    const edges = [];
    const allPts = [];
    for (let i = 0; i < poly.length; i++) {
      const pA = poly[i];
      const pB = poly[(i + 1) % poly.length];
      const fPts = fractalEdge(pA, pB, seedOffset, fractalCache);
      d += ptsToPolyline(fPts, i === 0);
      allPts.push(...fPts.slice(0, -1));
      edges.push({ pA, pB, fPts, pathStr: ptsToPolyline(fPts, true), neighborKey: pA.neighbor });
    }
    d += " Z";
    const c = polygonCentroid(poly);

    if (s.isFog) {
      fogShapes.push({ key: s.key, d, fade: !ring1Set.has(s.key) });
    } else {
      coords.set(s.node.id, {
        key: s.key,
        q: s.q,
        r: s.r,
        d,
        cx: c.x,
        cy: c.y,
        poly,
        allPts,
        edges,
        kind: s.node.kind,
        provinceId: s.node.provinceId,
        junId: s.node.junId,
      });
    }
  }

  // 7. Classify 3-tier borders (县界 -> 郡界 -> 州界 + 州际国境)
  const borders = classifyGroupBorders(provinces, occupied, coords);

  // 8. Derive real cross-province relays (when another bot in the group requested a task)
  const relays = [];
  const seenRelays = new Set();
  for (const task of validTasks) {
    if (task.requester?.kind === "employee" && task.requester.id && task.requester.id !== task.provinceId && byProv.has(task.requester.id)) {
      const fromId = capitalNodeId(task.requester.id);
      const toId = task.id;
      const rk = `${fromId}->${toId}`;
      if (!seenRelays.has(rk) && coords.has(fromId) && coords.has(toId)) {
        seenRelays.add(rk);
        relays.push({ id: rk, fromId, toId, label: "跨州委派" });
      }
    }
  }

  return { occupied, coords, fogShapes, borders, relays, cellAssignments: nextCells };
}

export function classifyGroupBorders(provinces, occupied, coords) {
  const byProv = new Map(
    provinces.map((p) => [p.id, { outer: [], cellPaths: [], xs: [], ys: [], topY: Infinity, bottomY: -Infinity }]),
  );
  const byJun = new Map();
  const xianSeams = [];
  const junBorders = [];
  const interstate = [];
  const seen = new Set();

  for (const [key, node] of occupied.entries()) {
    const shape = coords.get(node.id);
    if (!shape) continue;
    const pBucket = byProv.get(node.provinceId);
    if (!pBucket) continue;
    pBucket.cellPaths.push(shape.d);
    pBucket.xs.push(shape.cx);
    pBucket.ys.push(shape.cy);
    for (const p of shape.allPts) {
      if (p.y < pBucket.topY) pBucket.topY = p.y;
      if (p.y > pBucket.bottomY) pBucket.bottomY = p.y;
    }

    const myJun = node.junId;
    if (!byJun.has(myJun)) {
      byJun.set(myJun, { outer: [], cellPaths: [], provinceId: node.provinceId, isCapital: node.kind === "capital" });
    }
    const jBucket = byJun.get(myJun);
    jBucket.cellPaths.push(shape.d);

    for (const edge of shape.edges) {
      const nbNode = edge.neighborKey ? occupied.get(edge.neighborKey) : null;
      const ek = edge.neighborKey
        ? key < edge.neighborKey
          ? `${key}|${edge.neighborKey}`
          : `${edge.neighborKey}|${key}`
        : `${key}|void|${edge.pA.x.toFixed(0)},${edge.pA.y.toFixed(0)}`;

      if (!nbNode) {
        pBucket.outer.push(edge.pathStr);
        jBucket.outer.push(edge.pathStr);
      } else if (nbNode.provinceId !== node.provinceId) {
        pBucket.outer.push(edge.pathStr);
        jBucket.outer.push(edge.pathStr);
        if (!seen.has("inter:" + ek)) {
          seen.add("inter:" + ek);
          interstate.push(edge.pathStr);
        }
      } else if (nbNode.junId !== myJun) {
        jBucket.outer.push(edge.pathStr);
        if (!seen.has("jun:" + ek)) {
          seen.add("jun:" + ek);
          junBorders.push(edge.pathStr);
        }
      } else {
        if (!seen.has("xian:" + ek)) {
          seen.add("xian:" + ek);
          xianSeams.push({ pathStr: edge.pathStr, junId: myJun });
        }
      }
    }
  }
  return { byProv, byJun, xianSeams, junBorders, interstate };
}

// =========================================================================
// Jigsaw Puzzle Seams & Piece Indexing (from vega-map-v13-voronoi.html)
// =========================================================================
export function joint(x, y, vertical, seedOffset = 29, reverse = false) {
  const key = `joint:${x}:${y}:${vertical}:`;
  const rand = (n) => hash2(key + n, seedOffset);
  const c = 0.5;
  const w = 0.105;
  const h = 0.175 * (rand(3) < 0.5 ? -1 : 1);
  const pt = (u, v) =>
    `${((x + (vertical ? v : u)) * SQUARE_SIZE).toFixed(2)} ${((y + (vertical ? u : v)) * SQUARE_SIZE).toFixed(2)}`;
  let segments = [
    [
      [c - 1.45 * w, 0],
      [c - 0.32 * w, 0],
      [c - 1.18 * w, 0.4 * h],
      [c - w, 0.72 * h],
    ],
    [
      [c - w, 0.72 * h],
      [c - 0.79 * w, 1.22 * h],
      [c + 0.79 * w, 1.22 * h],
      [c + w, 0.72 * h],
    ],
    [
      [c + w, 0.72 * h],
      [c + 1.18 * w, 0.4 * h],
      [c + 0.32 * w, 0],
      [c + 1.45 * w, 0],
    ],
  ];
  if (reverse) segments = segments.reverse().map((s) => s.slice().reverse());
  return (
    `L${pt(...segments[0][0])}` +
    segments.map((s) => "C" + s.slice(1).map((p) => pt(...p)).join(" ")).join("") +
    "L" +
    pt(reverse ? 0 : 1, 0)
  );
}

export function pieceOutline(x, y, seedOffset = 29) {
  return (
    `M${x * SQUARE_SIZE} ${y * SQUARE_SIZE}` +
    joint(x, y, false, seedOffset) +
    joint(x + 1, y, true, seedOffset) +
    joint(x, y + 1, false, seedOffset, true) +
    joint(x, y, true, seedOffset, true) +
    "Z"
  );
}

/** Compute jigsaw pieces overlapping occupied shapes (browser-only, uses OffscreenCanvas/Canvas Path2D). */
export function indexJigsawCoverage(shapesByTaskId, seedOffset = 29) {
  if (typeof document === "undefined" || typeof Path2D === "undefined") return [];
  const cells = [];
  const xs = [];
  const ys = [];
  for (const [id, s] of shapesByTaskId.entries()) {
    if (!s?.allPts?.length) continue;
    const px = s.allPts.map((v) => v.x);
    const py = s.allPts.map((v) => v.y);
    cells.push({
      id,
      shape: s,
      path: new Path2D(s.d),
      l: Math.min(...px),
      r: Math.max(...px),
      t: Math.min(...py),
      b: Math.max(...py),
    });
    for (const p of s.allPts) {
      xs.push(p.x);
      ys.push(p.y);
    }
  }
  if (!cells.length) return [];

  const canvas = document.createElement("canvas");
  const pad = Math.ceil(SQUARE_SIZE * 0.32);
  canvas.width = canvas.height = SQUARE_SIZE + 2 * pad;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return [];

  const overlap = (a, b) => {
    ctx.clearRect(-100000, -100000, 200000, 200000);
    ctx.fill(a);
    ctx.globalCompositeOperation = "destination-in";
    ctx.fill(b);
    ctx.globalCompositeOperation = "source-over";
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 128) return true;
    return false;
  };

  const pieces = [];
  const left = Math.floor((Math.min(...xs) - pad) / SQUARE_SIZE);
  const right = Math.floor((Math.max(...xs) + pad) / SQUARE_SIZE);
  const top = Math.floor((Math.min(...ys) - pad) / SQUARE_SIZE);
  const bottom = Math.floor((Math.max(...ys) + pad) / SQUARE_SIZE);

  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const d = pieceOutline(x, y, seedOffset);
      const p = new Path2D(d);
      ctx.setTransform(1, 0, 0, 1, pad - x * SQUARE_SIZE, pad - y * SQUARE_SIZE);
      const owners = cells
        .filter(
          (c) =>
            c.r > x * SQUARE_SIZE - pad &&
            c.l < (x + 1) * SQUARE_SIZE + pad &&
            c.b > y * SQUARE_SIZE - pad &&
            c.t < (y + 1) * SQUARE_SIZE + pad &&
            overlap(p, c.path),
        )
        .map((c) => c.id);
      if (owners.length) pieces.push({ x, y, d, owners, key: `${x}:${y}` });
    }
  }
  return pieces;
}
