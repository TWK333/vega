// Pure Voronoi + 3-octave fractal shared border + jigsaw puzzle engine for Group Chat Territory Map.
// Adapted from vega-map-v13-voronoi.html for real Vega group bots (州/治所), task chains (郡) and tasks (县).
import { isEnded, taskLabel } from "./task-status.js";
import { resolvePixelAvatar } from "../../shared/employee-avatars";

export const SPACING = 168;
export const SQUARE_SIZE = 132;
export const DETAIL_ZOOM_ENTER = 1.18;
export const DETAIL_ZOOM_EXIT = 1.06;

/** Resolve Paradox-style semantic zoom LOD ("overview" shows unified requirement names; "detail" shows concrete tasks). */
export function resolveZoomLod(scale, currentLod = "overview", forceDetail = false) {
  if (forceDetail) return "detail";
  if (currentLod === "detail") return scale < DETAIL_ZOOM_EXIT ? "overview" : "detail";
  return scale >= DETAIL_ZOOM_ENTER ? "detail" : "overview";
}

/** Exact inverse scale for province banners so state names never shrink when zooming out. */
export function bannerCounterScale(scale) {
  return 1 / Math.max(0.28, Number.isFinite(scale) && scale > 0 ? scale : 1);
}

/** Gentle inverse-scale floor for overview territory labels so text stays legible when zoomed far out. */
export function junLabelCounterScale(scale) {
  const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
  if (s >= 0.88) return 1;
  return Math.min(2.15, Math.pow(0.88 / Math.max(0.32, s), 0.85));
}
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

// Curated 10-hue cartographic palette balanced for crisp contrast on both cool-porcelain light & starry dark maps.
// Ordered around the color wheel (360°), then stepped by JUN_SLOT_ORDER so consecutive independent tasks/chains
// inside the same bot's state jump to unmistakably different hues, while tasks in the same chain share one hue.
const JUN_HUE_RING = [
  { h: 218, sLight: 0.72, lLight: 0.46, mixLight: 0.30, sDark: 0.78, lDark: 0.62, alphaDark: 0.25 }, // 0 Cobalt Sky
  { h: 262, sLight: 0.64, lLight: 0.48, mixLight: 0.28, sDark: 0.74, lDark: 0.66, alphaDark: 0.25 }, // 1 Indigo Violet
  { h: 304, sLight: 0.58, lLight: 0.46, mixLight: 0.27, sDark: 0.68, lDark: 0.64, alphaDark: 0.24 }, // 2 Orchid Plum
  { h: 344, sLight: 0.72, lLight: 0.48, mixLight: 0.29, sDark: 0.78, lDark: 0.64, alphaDark: 0.25 }, // 3 Rose Coral
  { h: 16,  sLight: 0.76, lLight: 0.48, mixLight: 0.30, sDark: 0.80, lDark: 0.62, alphaDark: 0.25 }, // 4 Terracotta Apricot
  { h: 42,  sLight: 0.78, lLight: 0.44, mixLight: 0.31, sDark: 0.82, lDark: 0.58, alphaDark: 0.24 }, // 5 Amber Ochre
  { h: 102, sLight: 0.54, lLight: 0.41, mixLight: 0.29, sDark: 0.64, lDark: 0.56, alphaDark: 0.24 }, // 6 Meadow Sage
  { h: 156, sLight: 0.66, lLight: 0.39, mixLight: 0.29, sDark: 0.72, lDark: 0.55, alphaDark: 0.25 }, // 7 Emerald Jade
  { h: 186, sLight: 0.70, lLight: 0.40, mixLight: 0.29, sDark: 0.76, lDark: 0.56, alphaDark: 0.25 }, // 8 Lagoon Teal
  { h: 201, sLight: 0.76, lLight: 0.44, mixLight: 0.29, sDark: 0.80, lDark: 0.60, alphaDark: 0.25 }, // 9 Cerulean Ice
];

// Maximally-separated slot traversal so 1st, 2nd, 3rd, 4th... independent tasks jump widely across the hue wheel.
const JUN_SLOT_OFFSETS = [0, 4, 7, 2, 5, 9, 1, 6, 3, 8];

function nearestRingSlot(hue) {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < JUN_HUE_RING.length; i++) {
    const raw = Math.abs((((hue - JUN_HUE_RING[i].h) % 360) + 540) % 360 - 180);
    if (raw < bestDist) {
      bestDist = raw;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function buildJunPaletteForBot(rawHex, variantIndex = 0) {
  const { r, g, b } = hexToRgb(rawHex);
  const hsl = rgbToHsl(r, g, b);
  const neutral = hsl.s < 0.14;
  const baseSlot = neutral ? 0 : nearestRingSlot(hsl.h);
  const stepOffset = JUN_SLOT_OFFSETS[variantIndex % JUN_SLOT_OFFSETS.length];
  const cycle = Math.floor(variantIndex / JUN_SLOT_OFFSETS.length);
  const spec = JUN_HUE_RING[(baseSlot + stepOffset) % JUN_HUE_RING.length];

  // Subtle hue/mix drift only if a single bot exceeds 10 active chains
  const h = spec.h + (cycle % 2 === 1 ? 10 : cycle > 0 ? -10 : 0);
  const toneLight = hslToHex(h, spec.sLight, spec.lLight);
  const toneDark = hslToHex(h, spec.sDark, spec.lDark);
  const mixLight = Math.min(0.38, spec.mixLight + (cycle > 0 ? 0.04 : 0));

  return {
    light: {
      fill: mixHex("#f1f5f9", toneLight, mixLight),
      hoverFill: mixHex("#ffffff", toneLight, Math.min(0.46, mixLight + 0.11)),
      ribbon: toneLight,
      stroke: hslToHex(h, spec.sLight, Math.max(0.3, spec.lLight - 0.1)),
      castle: hslToHex(h, Math.min(0.82, spec.sLight + 0.04), Math.max(0.28, spec.lLight - 0.12)),
      castleHover: hslToHex(h, Math.min(0.92, spec.sLight + 0.1), Math.min(0.52, spec.lLight + 0.04)),
      label: hslToHex(h, spec.sLight, 0.27),
    },
    dark: {
      fill: rgbaOf(toneDark, spec.alphaDark),
      hoverFill: rgbaOf(toneDark, Math.min(0.48, spec.alphaDark + 0.15)),
      ribbon: toneDark,
      stroke: hslToHex(h, Math.min(0.9, spec.sDark + 0.06), 0.72),
      castle: hslToHex(h, spec.sDark, 0.48),
      castleHover: hslToHex(h, Math.min(0.94, spec.sDark + 0.08), 0.62),
      label: hslToHex(h, Math.min(0.92, spec.sDark + 0.08), 0.8),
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

/**
 * Deterministic map seed offset (29..996) derived from a group ID.
 * Shared across Territory Map and Star Map so every group has a fixed seed across refreshes.
 * @param {string | null | undefined} [groupId]
 * @returns {number}
 */
export function groupSeedOffset(groupId = "") {
  if (!groupId) return 29;
  const s = String(groupId);
  let h = 29;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 997;
  return h || 29;
}

export function hash2(key, seedOffset = 29) {
  let h = (2166136261 ^ (seedOffset * 16777619)) >>> 0;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const cellKey = (q, r) => `${q},${r}`;
export const parseCellKey = (key) => {
  const comma = key.indexOf(",");
  if (comma < 0) return { q: Number(key), r: NaN };
  return { q: Number(key.slice(0, comma)), r: Number(key.slice(comma + 1)) };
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
  if (status === "running" || status === "recovering" || status === "deferred") return "marching";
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

const EDGE_NOISE_PHRASES = new Set([
  "点击进入任务话题",
  "点击打开任务话题",
  "点击打开任务详情",
  "等待补充信息",
  "等待主公确认",
  "等待外部结果",
  "任务已手动停止，可点开续做",
  "执行受挫，点开查看详情",
  "任务受挫，点开查看详情",
  "任务已取消",
  "任务已封存归档（只读）",
  "已完成",
  "执行中",
  "排队中",
  "已停止",
  "已取消",
  "已封存",
  "已交付",
  "后续",
  "推进",
  "分支",
  "重做",
  "收到",
  "好的",
  "上一轮",
  "同上",
  "见上",
  "如下",
  "详见",
  "背景",
  "ok",
  "done",
]);

function classicEdgeFallback(kind) {
  if (kind === "follow_up") return "后续";
  if (kind === "fork") return "分支";
  if (kind === "retry") return "重做";
  if (kind === "subtask") return "子任务";
  if (kind === "relay") return "跨州委派";
  if (kind === "attack") return "进攻中";
  return "推进";
}

function stateKindEdgeFallback(state, status, kind) {
  if (kind === "relay") return "跨州委派";
  if (state === "marching") {
    if (status === "deferred") return "待外部";
    if (kind === "retry") return "重做中";
    if (kind === "fork") return "分支中";
    if (kind === "subtask") return "子任务中";
    if (kind === "attack") return "进攻中";
    return "推进中";
  }
  if (state === "beacon") return status === "approval" ? "待确认" : "待补充";
  if (state === "camped") return status === "deferred" ? "待外部" : "待出发";
  if (state === "failed") return "执行受挫";
  if (state === "stopped") return "已暂停";
  if (state === "cancelled") return "已取消";
  if (state === "sealed") return "已归档";
  if (state === "captured") {
    if (kind === "retry") return "已重做";
    if (kind === "fork") return "已分支";
    return "已完成";
  }
  return classicEdgeFallback(kind);
}

function stripEdgePrefixes(raw) {
  let s = String(raw || "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/[`*_~>#]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (let pass = 0; pass < 3; pass++) {
    const next = s
      .replace(/^(?:【[^】]{1,14}】|\[[^\]]{1,14}\]|#\d+\s*(?:后续|分支|重做|子任务)?)\s*/, "")
      .replace(
        /^(?:用户(?:要求|希望|交代|让我|请)|任务|背景|目标|摘要|总结|结论|结果|输出|原因|错误|报错|当前步骤|当前|正在进行|正在|准备|计划|需要|待处理|已完成|已交付|经核查|经检查|经排查|经验证|基于上一轮|上一轮|请帮我|帮我|帮忙|麻烦|继续|进一步|接着|然后|顺便|重新|再次|请)\s*[：:，,\-—·]?\s*/,
        "",
      )
      .replace(/^[\s\-—·:：/、，,;；]+/, "")
      .trim();
    if (next === s) break;
    s = next;
  }
  return s;
}

function stripSharedEdgeTitle(candidate, sharedTexts = []) {
  let s = candidate;
  for (const rawRef of sharedTexts) {
    const ref = stripEdgePrefixes(rawRef);
    if (!ref || ref.length < 4) continue;
    // Strip exact shared prefix (with optional punctuation separator)
    let common = 0;
    const maxLen = Math.min(s.length, ref.length);
    while (common < maxLen && s[common] === ref[common]) common++;
    if (common >= 4) {
      const rest = s.slice(common).replace(/^[\s\-—·:：/、，,;；（）()【】\[\]]+/, "").trim();
      if (visualUnitsOf(rest) >= 2.2) {
        s = rest;
        continue;
      }
    }
    // Strip exact shared suffix when it leaves a crisp leading action
    let suffix = 0;
    while (suffix < maxLen && s[s.length - 1 - suffix] === ref[ref.length - 1 - suffix]) suffix++;
    if (suffix >= 4) {
      const head = s.slice(0, s.length - suffix).replace(/[\s\-—·:：/、，,;；（）()【】\[\]]+$/, "").trim();
      if (visualUnitsOf(head) >= 2.2) {
        s = head;
      }
    }
  }
  return s;
}

function trimEdgePhrase(raw, maxUnits = 6.5) {
  const s = String(raw || "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  if (visualUnitsOf(s) <= maxUnits) return s;

  const chars = [...s];
  const budget = Math.max(2.4, maxUnits - 0.85);
  let acc = 0;
  let cut = 0;
  while (cut < chars.length) {
    const u = charVisualUnits(chars[cut]);
    if (acc + u > budget) break;
    acc += u;
    cut++;
  }
  if (cut <= 0) cut = 1;

  // Avoid chopping an ASCII word in half when stepping back still leaves >= 3 visual units
  if (cut < chars.length && /[A-Za-z0-9]/.test(chars[cut - 1]) && /[A-Za-z0-9]/.test(chars[cut])) {
    let back = cut - 1;
    while (back > 0 && /[A-Za-z0-9]/.test(chars[back])) back--;
    const candidateHead = chars.slice(0, back + (/[A-Za-z0-9]/.test(chars[back]) ? 0 : 1)).join("").trimEnd();
    if (visualUnitsOf(candidateHead) >= 3.0) {
      cut = [...candidateHead].length;
    }
  }

  const head = cleanTruncatedTail(chars.slice(0, cut).join(""));
  return (head || chars.slice(0, Math.max(1, cut)).join("").trimEnd()) + "…";
}

function extractEdgeSnippet(raw, { maxUnits = 6.5, sharedTexts = [] } = {}) {
  if (raw == null) return "";
  const str =
    typeof raw === "string"
      ? raw
      : typeof raw === "object"
        ? raw.content || raw.text || raw.summary || raw.title || raw.evidence || ""
        : "";
  if (!str || !String(str).trim()) return "";

  const normalized = String(str).replace(/\r\n?/g, "\n").trim();
  if (EDGE_NOISE_PHRASES.has(normalized.toLowerCase())) return "";

  // Inspect clauses in order so boilerplate prefixes/setups are skipped cleanly
  const sentences = normalized
    .split(/[\n。！？!?;；]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const candidates = [];
  for (const sent of sentences) {
    const subParts = sent
      .split(/[，,]+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (subParts.length > 1) {
      candidates.push(...subParts);
    } else {
      candidates.push(sent);
    }
  }

  for (const part of candidates) {
    let cleaned = stripEdgePrefixes(part);
    if (!cleaned || EDGE_NOISE_PHRASES.has(cleaned.toLowerCase())) continue;
    if (sharedTexts.length) {
      // Skip if this title fragment merely repeats the parent task or chain title verbatim
      if (sharedTexts.some((ref) => stripEdgePrefixes(ref).toLowerCase() === cleaned.toLowerCase())) continue;
      cleaned = stripSharedEdgeTitle(cleaned, sharedTexts);
    }
    cleaned = stripEdgePrefixes(cleaned);
    if (!cleaned || EDGE_NOISE_PHRASES.has(cleaned.toLowerCase())) continue;
    if (visualUnitsOf(cleaned) < 1.5) continue;
    return trimEdgePhrase(cleaned, maxUnits);
  }
  return "";
}

/**
 * Derive a concise, meaningful edge label for task-chain and launch routes.
 * - 1-arg call `mapEdgeLabel(kind)` remains backwards-compatible ("后续"/"分支"/"重做"/"子任务"/"推进").
 * - With `context` (`task` or `{ task, targetTask, parentTask, sourceTask, maxUnits }`), returns a short
 *   (<= 6.5 visual units) action/outcome phrase reflecting current work when running/waiting or result when ended.
 * @param {any} [kind]
 * @param {any} [context]
 * @returns {string}
 */
export function mapEdgeLabel(kind, context = null) {
  if (!context || typeof context !== "object") {
    return classicEdgeFallback(kind);
  }

  const target = context.targetTask || context.task || context;
  const parent = context.parentTask || context.sourceTask || null;
  if (!target || typeof target !== "object") {
    return classicEdgeFallback(kind);
  }

  const hasTaskSignal =
    target.status != null ||
    target.mapState != null ||
    target.plan != null ||
    target.progress != null ||
    target.summary != null ||
    target.result != null ||
    target.completion != null ||
    target.waiting != null ||
    target.approval != null ||
    target.error != null ||
    target.queueReason != null ||
    target.branchLabel != null ||
    target.intel != null ||
    target.fullTitle != null ||
    target.title != null ||
    target.text != null;
  if (!hasTaskSignal) {
    return classicEdgeFallback(kind);
  }

  const effectiveKind = kind || target.edgeKind || "";
  const maxUnits = Number.isFinite(context.maxUnits) && context.maxUnits >= 3 ? context.maxUnits : 6.5;
  const state = target.mapState || (target.status ? mapStateOf(target.status) : "");
  const plan = Array.isArray(target.plan) ? target.plan : [];
  const progress = Array.isArray(target.progress) ? target.progress : [];
  const latestProgress = progress.length ? progress[progress.length - 1] : null;
  const activeStep = plan.find((s) => s && (s.status === "in_progress" || s.status === "running"));
  const blockedStep = plan.find((s) => s && s.status === "blocked");
  const pendingStep = plan.find((s) => s && s.status === "pending");
  let lastCompletedStep = null;
  for (let i = plan.length - 1; i >= 0; i--) {
    if (plan[i]?.status === "completed" || plan[i]?.status === "done") {
      lastCompletedStep = plan[i];
      break;
    }
  }

  const sharedTexts = [
    parent?.fullTitle,
    parent?.title,
    parent?.text,
    target.chainTitle,
  ].filter((v) => typeof v === "string" && v.trim().length >= 4);

  const pickFirst = (sources, opts = {}) => {
    for (const src of sources) {
      const phrase = extractEdgeSnippet(src, { maxUnits, ...opts });
      if (phrase) return phrase;
    }
    return "";
  };

  if (state === "marching") {
    const found =
      pickFirst([activeStep, latestProgress, target.queueReason, pendingStep, target.branchLabel, target.intel]) ||
      pickFirst([target.fullTitle, target.title, target.text], { sharedTexts });
    return found || stateKindEdgeFallback(state, target.status, effectiveKind);
  }

  if (state === "beacon") {
    const primaryBlocker = target.status === "approval" ? [target.approval, target.waiting] : [target.waiting, target.approval];
    const found =
      pickFirst([...primaryBlocker, blockedStep, activeStep, latestProgress, target.branchLabel, target.intel]) ||
      pickFirst([target.fullTitle, target.title, target.text], { sharedTexts });
    return found || stateKindEdgeFallback(state, target.status, effectiveKind);
  }

  if (state === "camped") {
    const found =
      pickFirst([target.queueReason, pendingStep, target.branchLabel, target.intel]) ||
      pickFirst([target.fullTitle, target.title, target.text], { sharedTexts });
    return found || stateKindEdgeFallback(state, target.status, effectiveKind);
  }

  if (state === "failed") {
    const found =
      pickFirst([target.error, target.summary, target.result, blockedStep, latestProgress, target.intel]) ||
      pickFirst([target.fullTitle, target.title, target.text], { sharedTexts });
    return found || stateKindEdgeFallback(state, target.status, effectiveKind);
  }

  if (state === "stopped" || state === "cancelled" || state === "sealed") {
    const found = pickFirst([target.summary, target.result, lastCompletedStep, target.branchLabel, latestProgress, target.intel]);
    return found || stateKindEdgeFallback(state, target.status, effectiveKind);
  }

  if (state === "captured") {
    const found =
      pickFirst([target.summary, target.completion, target.result, lastCompletedStep, target.branchLabel, latestProgress, target.intel]) ||
      pickFirst([target.fullTitle, target.title, target.text], { sharedTexts });
    return found || stateKindEdgeFallback(state, target.status, effectiveKind);
  }

  const fallbackFound =
    pickFirst([target.branchLabel, activeStep, lastCompletedStep, target.summary, latestProgress]) ||
    pickFirst([target.fullTitle, target.title, target.text], { sharedTexts });
  return fallbackFound || classicEdgeFallback(effectiveKind);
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
  // Group distinct chains/tasks by earliest createdAt so adding newer tasks never shifts existing tasks' colors.
  const firstByJun = new Map();
  for (const task of tasks) {
    const jid = junIdOf(task);
    const createdAt = task.createdAt || 0;
    const prev = firstByJun.get(jid);
    if (!prev || createdAt < prev.createdAt) {
      firstByJun.set(jid, { jid, provinceId: task.provinceId, createdAt });
    }
  }
  const ordered = [...firstByJun.values()].sort(
    (a, b) => a.createdAt - b.createdAt || String(a.jid).localeCompare(String(b.jid)),
  );
  const perProvCount = new Map();
  for (const entry of ordered) {
    const prov = provById.get(entry.provinceId);
    const count = perProvCount.get(entry.provinceId) || 0;
    perProvCount.set(entry.provinceId, count + 1);
    map.set(entry.jid, buildJunPaletteForBot(prov?.hex || "#3878fb", count));
  }
  return map;
}

export function jitteredSite(q, r, seedOffset = 29, isFog = false) {
  const { x: baseX, y: baseY } = axialToWorld(q, r);
  const angle = hash2(`sa:${q},${r}`, seedOffset) * Math.PI * 2;
  // Restrained, horizontally stable organic jitter: keeps hand-drawn Voronoi silhouettes
  // while preventing fog encroachment or pinched/sliver cells that squeeze centered labels.
  const maxJx = isFog ? SPACING * 0.19 : SPACING * 0.125;
  const maxJy = isFog ? SPACING * 0.16 : SPACING * 0.095;
  const radius = 0.18 + hash2(`sr:${q},${r}`, seedOffset) * 0.82;
  return {
    x: baseX + Math.cos(angle) * radius * maxJx,
    y: baseY + Math.sin(angle) * radius * maxJy,
  };
}

const VORONOI_MAX_DIST_SQ = (SPACING * 3.4) ** 2;
const VORONOI_CLEAN_DIST_SQ = 0.6 * 0.6;

function clipVoronoiWithNearby(site, nearby) {
  const M = 520;
  const sx = site.x;
  const sy = site.y;
  let poly = [
    { x: sx - M, y: sy - M, neighbor: null },
    { x: sx + M, y: sy - M, neighbor: null },
    { x: sx + M, y: sy + M, neighbor: null },
    { x: sx - M, y: sy + M, neighbor: null },
  ];
  let maxR2 = 2 * M * M;

  const EPS = 1e-6;
  for (let k = 0; k < nearby.length; k++) {
    const item = nearby[k];
    // Once bisector distance (d/2) strictly exceeds farthest polygon vertex (sqrt(maxR2)),
    // no remaining neighbor (sorted by non-decreasing d2) can clip the polygon.
    if (item.d2 > 4 * maxR2 + 1) break;
    const other = item.s;
    const n = poly.length;
    if (n < 3) break;

    const mx = (sx + other.x) * 0.5;
    const my = (sy + other.y) * 0.5;
    const nx = sx - other.x;
    const ny = sy - other.y;

    // Fast scan: skip rebuilding poly when all vertices already lie on the kept side.
    let allIn = true;
    for (let i = 0; i < n; i++) {
      const p = poly[i];
      if ((p.x - mx) * nx + (p.y - my) * ny < -EPS) {
        allIn = false;
        break;
      }
    }
    if (allIn) continue;

    const out = [];
    let nextMaxR2 = 0;
    let cur = poly[0];
    let dCur = (cur.x - mx) * nx + (cur.y - my) * ny;
    let inCur = dCur >= -EPS;
    for (let i = 0; i < n; i++) {
      const nxt = poly[i + 1 < n ? i + 1 : 0];
      const dNxt = (nxt.x - mx) * nx + (nxt.y - my) * ny;
      const inNxt = dNxt >= -EPS;

      if (inCur && inNxt) {
        out.push(cur);
        const rx = cur.x - sx;
        const ry = cur.y - sy;
        const r2 = rx * rx + ry * ry;
        if (r2 > nextMaxR2) nextMaxR2 = r2;
      } else if (inCur && !inNxt) {
        out.push(cur);
        const rx0 = cur.x - sx;
        const ry0 = cur.y - sy;
        const r20 = rx0 * rx0 + ry0 * ry0;
        if (r20 > nextMaxR2) nextMaxR2 = r20;
        const t = dCur / (dCur - dNxt);
        const ix = cur.x + (nxt.x - cur.x) * t;
        const iy = cur.y + (nxt.y - cur.y) * t;
        out.push({ x: ix, y: iy, neighbor: other.key });
        const rx1 = ix - sx;
        const ry1 = iy - sy;
        const r21 = rx1 * rx1 + ry1 * ry1;
        if (r21 > nextMaxR2) nextMaxR2 = r21;
      } else if (!inCur && inNxt) {
        const t = dCur / (dCur - dNxt);
        const ix = cur.x + (nxt.x - cur.x) * t;
        const iy = cur.y + (nxt.y - cur.y) * t;
        out.push({ x: ix, y: iy, neighbor: cur.neighbor });
        const rx1 = ix - sx;
        const ry1 = iy - sy;
        const r21 = rx1 * rx1 + ry1 * ry1;
        if (r21 > nextMaxR2) nextMaxR2 = r21;
      }

      cur = nxt;
      dCur = dNxt;
      inCur = inNxt;
    }
    poly = out;
    maxR2 = nextMaxR2;
  }

  const cleaned = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const prev = cleaned[cleaned.length - 1];
    if (!prev) {
      cleaned.push(cur);
    } else {
      const dx = cur.x - prev.x;
      const dy = cur.y - prev.y;
      if (dx * dx + dy * dy > VORONOI_CLEAN_DIST_SQ) cleaned.push(cur);
    }
  }
  if (cleaned.length > 2) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    const dx = first.x - last.x;
    const dy = first.y - last.y;
    if (dx * dx + dy * dy <= VORONOI_CLEAN_DIST_SQ) cleaned.pop();
  }
  return cleaned;
}

function compareNearbySites(a, b) {
  return a.d2 - b.d2 || String(a.s.key).localeCompare(String(b.s.key));
}

export function clipVoronoiCell(site, allSites) {
  const sx = site.x;
  const sy = site.y;
  const sKey = site.key;
  const nearby = [];
  for (let i = 0; i < allSites.length; i++) {
    const s = allSites[i];
    if (s.key === sKey) continue;
    const dx = s.x - sx;
    const dy = s.y - sy;
    const d2 = dx * dx + dy * dy;
    if (d2 < VORONOI_MAX_DIST_SQ) nearby.push({ s, d2 });
  }
  nearby.sort(compareNearbySites);
  return clipVoronoiWithNearby(site, nearby);
}

const FRACTAL_AMPS = [0.145, 0.11, 0.08];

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
    // Balanced 3-octave coastline perturbation: keeps hand-drawn cartographic character
    // without carving deep concave bites that clip or push centered labels into corners.
    pts = [start];
    const subdivideInto = (a, b, level, tag) => {
      if (level >= depth) {
        pts.push(b);
        return;
      }
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 7) {
        pts.push(b);
        return;
      }
      const nx = -dy / len;
      const ny = dx / len;
      const t = 0.42 + hash2(`ft:${cacheKey}:${tag}`, seedOffset) * 0.16;
      const disp = (hash2(`fd:${cacheKey}:${tag}`, seedOffset) - 0.5) * 2 * FRACTAL_AMPS[level] * len;
      const mid = {
        x: a.x + dx * t + nx * disp,
        y: a.y + dy * t + ny * disp,
      };
      subdivideInto(a, mid, level + 1, tag + "L");
      subdivideInto(mid, b, level + 1, tag + "R");
    };
    subdivideInto(start, end, 0, "");
    cache.set(cacheKey, pts);
  }
  if (!reversed) return pts;
  const n = pts.length;
  const rev = new Array(n);
  for (let i = 0; i < n; i++) rev[i] = pts[n - 1 - i];
  return rev;
}

export function ptsToPolyline(pts, includeMove = true) {
  if (!pts.length) return "";
  let d = includeMove ? `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}` : "";
  for (let i = 1; i < pts.length; i++) d += ` L ${pts[i].x.toFixed(1)} ${pts[i].y.toFixed(1)}`;
  return d;
}

function polygonAreaAndCentroid(verts) {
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
  const absArea = Math.abs(a) * 0.5;
  if (absArea < 1e-4) {
    return {
      area: 0,
      x: verts.reduce((s, v) => s + v.x, 0) / Math.max(1, n),
      y: verts.reduce((s, v) => s + v.y, 0) / Math.max(1, n),
    };
  }
  return { area: absArea, x: cx / (3 * a), y: cy / (3 * a) };
}

export function polygonCentroid(verts) {
  const { x, y } = polygonAreaAndCentroid(verts);
  return { x, y };
}

/**
 * Compute a horizontally balanced visual center inside a single rendered fractal cell so
 * zoomed-in city/star glyphs and nameplates stay centered inside the cell silhouette.
 */
function computeCellVisualCenter(allPts, fallbackPoly) {
  const pts = allPts?.length >= 3 ? allPts : fallbackPoly;
  const areaC = polygonAreaAndCentroid(pts);
  const nPts = pts.length;
  const xy = new Float64Array(nPts * 2);
  const segBuf = new Float64Array(nPts * 10);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < nPts; i++) {
    const p = pts[i];
    const q = pts[i + 1 < nPts ? i + 1 : 0];
    const ax = p.x;
    const ay = p.y;
    const bx = q.x;
    const by = q.y;
    xy[i * 2] = ax;
    xy[i * 2 + 1] = ay;
    if (ax < minX) minX = ax;
    if (ax > maxX) maxX = ax;
    if (ay < minY) minY = ay;
    if (ay > maxY) maxY = ay;
    const o = i * 10;
    segBuf[o] = ax;
    segBuf[o + 1] = ay;
    segBuf[o + 2] = bx;
    segBuf[o + 3] = by;
    segBuf[o + 4] = ax < bx ? ax : bx;
    segBuf[o + 5] = ax > bx ? ax : bx;
    segBuf[o + 6] = ay < by ? ay : by;
    segBuf[o + 7] = ay > by ? ay : by;
    const dx = bx - ax;
    const dy = by - ay;
    segBuf[o + 8] = dx;
    segBuf[o + 9] = dy;
  }
  polyXYCache.set(pts, xy);
  const bbox = {
    minX,
    maxX,
    minY,
    maxY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
  const cellStub = [{ allPts: pts, _xy: xy, _bbox: { minX, maxX, minY, maxY } }];
  const polyC = fallbackPoly?.length >= 3 ? polygonCentroid(fallbackPoly) : areaC;
  const bboxC = { x: (minX + maxX) * 0.5, y: (minY + maxY) * 0.5 };

  const interior = [];
  const tryPushRaw = (x, y) => {
    if (!pointInPolygonXY(x, y, xy)) return;
    const dEdge = nPts ? distToBoundaryBuf(x, y, segBuf, Infinity) : 40;
    interior.push({ x, y, dEdge });
  };
  tryPushRaw(areaC.x, areaC.y);
  tryPushRaw(polyC.x, polyC.y);
  tryPushRaw(bboxC.x, bboxC.y);
  const steps = 5;
  for (let gy = 1; gy < steps; gy++) {
    const y = minY + (bbox.height * gy) / steps;
    const crossCount = fillHorizontalCrossings(y, xy, scratchSingleCross);
    if (!crossCount) continue;
    for (let gx = 1; gx < steps; gx++) {
      const x = minX + (bbox.width * gx) / steps;
      if (!isInsideFromCrossings(x, scratchSingleCross, crossCount)) continue;
      const dEdge = nPts ? distToBoundaryBuf(x, y, segBuf, Infinity) : 40;
      interior.push({ x, y, dEdge });
    }
  }
  if (!interior.length) {
    return {
      cx: areaC.x,
      cy: areaC.y,
      centroidX: areaC.x,
      centroidY: areaC.y,
      inscribedW: Math.max(84, bbox.width * 0.72),
      inscribedH: Math.max(54, bbox.height * 0.68),
      bbox,
    };
  }

  // Add cavity-recentered refinements around the area centroid and deepest pole
  interior.sort((a, b) => b.dEdge - a.dEdge || a.x - b.x || a.y - b.y);
  const seeds = [interior[0]];
  if (pointInPolygonXY(areaC.x, areaC.y, xy)) seeds.push({ x: areaC.x, y: areaC.y });
  for (let si = 0; si < seeds.length; si++) {
    let px = seeds[si].x;
    let py = seeds[si].y;
    for (let iter = 0; iter < 2; iter++) {
      const cav = measureCavity(px, py, cellStub, 0);
      const rx = px + (cav.right - cav.left) * 0.5;
      const ry = py + (cav.down - cav.up) * 0.45;
      if (!pointInPolygonXY(rx, ry, xy)) break;
      px = rx;
      py = ry;
      interior.push({ x: px, y: py, dEdge: nPts ? distToBoundaryBuf(px, py, segBuf, Infinity) : 40 });
    }
  }

  let best = null;
  for (let i = 0; i < interior.length; i++) {
    const cand = interior[i];
    const cav = measureCavity(cand.x, cand.y, cellStub, 0);
    // Also evaluate horizontal clearance slightly below center (where detail-view nameplates sit)
    const plateY = cand.y + 18;
    const cavPlate =
      plateY <= maxY && pointInPolygonXY(cand.x, plateY, xy)
        ? measureCavity(cand.x, plateY, cellStub, 0)
        : null;
    const asymX = Math.abs(cav.right - cav.left) / Math.max(1, cav.spanW);
    const asymY = Math.abs(cav.down - cav.up) / Math.max(1, cav.spanH);
    const dCenter = Math.hypot(cand.x - areaC.x, cand.y - areaC.y);
    const score =
      cand.dEdge * 1.85 +
      cav.balancedHalfW * 1.45 +
      cav.balancedHalfH * 1.15 +
      Math.min(72, cavPlate ? cavPlate.balancedHalfW : 0) * 0.75 -
      asymX * 44 -
      asymY * 28 -
      dCenter * 0.6;
    if (!best || score > best.score) {
      best = { x: cand.x, y: cand.y, cav, score };
    }
  }

  return {
    cx: best.x,
    cy: best.y,
    centroidX: areaC.x,
    centroidY: areaC.y,
    inscribedW: Math.max(84, Math.min(best.cav.balancedHalfW * 2, best.cav.spanW * 0.92)),
    inscribedH: Math.max(52, Math.min(best.cav.balancedHalfH * 2, best.cav.spanH * 0.92)),
    bbox,
    _xy: xy,
  };
}

/**
 * Core-aware outward Voronoi layout with text-friendly territory geometry & rare enclosed-tile insertion:
 * - Each bot claims a dedicated Capital (治所) cell at its province core.
 * - Existing tasks keep their assigned cells (from previousCells) so additions/deletions do not shuffle the continent.
 * - New independent tasks encircle their capital evenly; multi-task chains grow into compact, horizontally balanced
 *   territories with strong central mass so overview & detail text stays centered.
 * - Strictly as a rare last resort when an expanding chain or province is 100% enclosed with zero adjacent open cells,
 *   a minimal deterministic shift inserts a tile at the needed adjacent position without overlapping existing territories.
 */
export function computeGroupRealmLayout({ provinces, tasks, seedOffset = 29, previousCells = new Map() }) {
  const occupied = new Map(); // cellKey -> { kind: "capital" | "task", id, provinceId, junId, province?, task? }
  const nodeCells = new Map(); // nodeId -> { q, r }
  const nextCells = new Map(); // nodeId -> { q, r } for persistence across updates
  const insertions = []; // Records any rare enclosed-territory tile insertions (empty on normal layouts)

  if (!provinces.length) {
    return {
      occupied,
      coords: new Map(),
      fogShapes: [],
      borders: { byProv: new Map(), byJun: new Map(), xianSeams: [], junBorders: [], interstate: [] },
      relays: [],
      cellAssignments: nextCells,
      insertions,
    };
  }

  // Indexed occupancy mirrors (eliminates repeated parseCellKey/axialToWorld scans in inner scoring loops)
  const occList = [];
  const provOccMap = new Map(); // provinceId -> Array<{ key, q, r, wx, wy, node }>
  const junOccMap = new Map(); // `${provinceId}|${junId}` -> Array<{ q, r }>
  const registerOcc = (k, q, r, node) => {
    const wx = SPACING * (q + r * 0.5);
    const wy = SPACING * (SQRT3 / 2) * r;
    const rec = { key: k, q, r, wx, wy, node };
    occupied.set(k, node);
    occList.push(rec);
    let pList = provOccMap.get(node.provinceId);
    if (!pList) {
      pList = [];
      provOccMap.set(node.provinceId, pList);
    }
    pList.push(rec);
    if (node.kind === "task") {
      const jk = `${node.provinceId}|${node.junId}`;
      let jList = junOccMap.get(jk);
      if (!jList) {
        jList = [];
        junOccMap.set(jk, jList);
      }
      jList.push({ q, r });
    }
  };
  const rebuildOccIndex = () => {
    occList.length = 0;
    provOccMap.clear();
    junOccMap.clear();
    for (const [k, node] of occupied.entries()) {
      const { q, r } = parseCellKey(k);
      const wx = SPACING * (q + r * 0.5);
      const wy = SPACING * (SQRT3 / 2) * r;
      const rec = { key: k, q, r, wx, wy, node };
      occList.push(rec);
      let pList = provOccMap.get(node.provinceId);
      if (!pList) {
        pList = [];
        provOccMap.set(node.provinceId, pList);
      }
      pList.push(rec);
      if (node.kind === "task") {
        const jk = `${node.provinceId}|${node.junId}`;
        let jList = junOccMap.get(jk);
        if (!jList) {
          jList = [];
          junOccMap.set(jk, jList);
        }
        jList.push({ q, r });
      }
    }
  };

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
    registerOcc(k, chosen.q, chosen.r, node);
    nodeCells.set(cid, chosen);
    nextCells.set(cid, { q: chosen.q, r: chosen.r, provinceId: prov.id });
    capitalCoords.set(prov.id, chosen);
  }

  // Compute outward sector unit vector for each province (away from the centroid of all capitals).
  const capWorld = new Map();
  const outwardDir = new Map();
  function refreshProvinceVectors() {
    capWorld.clear();
    outwardDir.clear();
    let meanX = 0;
    let meanY = 0;
    for (const prov of provinces) {
      const c = capitalCoords.get(prov.id);
      const pos = axialToWorld(c.q, c.r);
      capWorld.set(prov.id, pos);
      meanX += pos.x;
      meanY += pos.y;
    }
    meanX /= provinces.length;
    meanY /= provinces.length;
    for (const prov of provinces) {
      const pos = capWorld.get(prov.id);
      const dx = pos.x - meanX;
      const dy = pos.y - meanY;
      const len = Math.hypot(dx, dy);
      outwardDir.set(prov.id, len > 1 ? { x: dx / len, y: dy / len } : { x: 0, y: 0 });
    }
  }
  refreshProvinceVectors();

  const byProv = new Map(provinces.map((p) => [p.id, p]));

  function computeRivalPenalty(cand, provinceId, distToMyCap) {
    let rivalPenalty = 0;
    for (const other of provinces) {
      if (other.id === provinceId) continue;
      const oCap = capitalCoords.get(other.id);
      const dOther = hexDist(cand, oCap);
      if (dOther < distToMyCap) rivalPenalty += 4.2;
      else if (dOther === 1 && distToMyCap > 1) rivalPenalty += 2.6;
    }
    return rivalPenalty;
  }

  function computeProvinceDrift(provinceId) {
    const myCapWorld = capWorld.get(provinceId);
    const pList = provOccMap.get(provinceId) || [];
    let provSumX = 0;
    let provSumY = 0;
    const provCount = pList.length;
    for (let i = 0; i < provCount; i++) {
      const rec = pList[i];
      provSumX += rec.wx - myCapWorld.x;
      provSumY += rec.wy - myCapWorld.y;
    }
    return { provSumX, provSumY, provCount, driftLen: Math.hypot(provSumX, provSumY) };
  }

  /**
   * Evaluate how compact, balanced, and horizontally text-friendly a multi-cell jun cluster will be.
   * Strongly prefers horizontal 2-cell pairs, compact 3-cell triangles, 2x2 horizontal blocks, and
   * convex-ish clusters whose centroid stays inside the jun instead of wrapping around a capital.
   */
  function scoreClusterGeometry(clusterCells, provinceId, targetJunId, ignoreKeys = null) {
    const m = clusterCells.length;
    if (m <= 1) return 0;

    const myCapWorld = capWorld.get(provinceId);
    const worlds = clusterCells.map((c) => axialToWorld(c.q, c.r));
    let sumX = 0;
    let sumY = 0;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const w of worlds) {
      sumX += w.x;
      sumY += w.y;
      if (w.x < minX) minX = w.x;
      if (w.x > maxX) maxX = w.x;
      if (w.y < minY) minY = w.y;
      if (w.y > maxY) maxY = w.y;
    }
    const jcx = sumX / m;
    const jcy = sumY / m;

    let shapeScore = 0;
    if (m === 2) {
      // Pure horizontal pair (same row r, dy === 0) gives ~320px centered horizontal span for titles!
      if (clusterCells[0].r === clusterCells[1].r) shapeScore += 5.5;
    } else {
      const effW = maxX - minX + SPACING;
      const effH = maxY - minY + SPACING * 0.92;
      const aspect = effW / Math.max(1, effH);
      const targetAspect = 1.45;
      const logDiff = Math.abs(Math.log(Math.max(0.25, aspect) / targetAspect));
      shapeScore += Math.max(-4.0, 3.2 - logDiff * 5.2);
      if (aspect < 0.95) shapeScore -= (0.95 - aspect) * 4.5;
      if (aspect > 2.35 && maxY - minY < 10) shapeScore -= 3.5;
    }

    // Keep cluster tight around its own centroid (prevents skinny tails & dumbbells)
    let meanDist = 0;
    let minJunDist = Infinity;
    for (const w of worlds) {
      const d = Math.hypot(w.x - jcx, w.y - jcy);
      meanDist += d;
      if (d < minJunDist) minJunDist = d;
    }
    meanDist /= m;
    const compactRadiusScore = -(meanDist / SPACING) * 2.2;

    // Anti-wrap / central-mass guard: penalize C/U-shapes whose centroid falls on a capital or foreign tile
    let minForeignDistSq = Infinity;
    for (let i = 0; i < occList.length; i++) {
      const rec = occList[i];
      if (ignoreKeys && ignoreKeys.has(rec.key)) continue;
      const onode = rec.node;
      if (onode.kind === "task" && onode.provinceId === provinceId && onode.junId === targetJunId) continue;
      const fdx = rec.wx - jcx;
      const fdy = rec.wy - jcy;
      const d2 = fdx * fdx + fdy * fdy;
      if (d2 < minForeignDistSq) minForeignDistSq = d2;
    }
    const wrapThresh = minJunDist + 24;
    const wrapPenalty = minForeignDistSq < wrapThresh * wrapThresh ? -6.5 : 0;

    // Keep multi-cell chain centers well clear of their own bot capital sprite
    const capDist = Math.hypot(jcx - myCapWorld.x, jcy - myCapWorld.y);
    const capClearPenalty = capDist < SPACING * 0.98 ? -2.4 : 0;

    return shapeScore + compactRadiusScore + wrapPenalty + capClearPenalty;
  }

  function scoreChainCandidate(cand, { sameJunCells, parentCell, taskId, provinceId, targetJunId, ignoreKeys = null }) {
    const myCap = capitalCoords.get(provinceId);
    const myCapWorld = capWorld.get(provinceId);
    const outVec = outwardDir.get(provinceId);

    let ownProvNeighbors = 0;
    let sameJunNeighbors = 0;
    for (let n = 0; n < 6; n++) {
      const nk = cellKey(cand.q + DIRS[n].q, cand.r + DIRS[n].r);
      if (ignoreKeys && ignoreKeys.has(nk)) continue;
      const nb = occupied.get(nk);
      if (nb && nb.provinceId === provinceId) {
        ownProvNeighbors++;
        if (nb.kind === "task" && nb.junId === targetJunId) sameJunNeighbors++;
      }
    }

    const distToMyCap = hexDist(cand, myCap);
    const cw = axialToWorld(cand.q, cand.r);
    const rdx = cw.x - myCapWorld.x;
    const rdy = cw.y - myCapWorld.y;
    const rlen = Math.hypot(rdx, rdy) || 1;
    const ux = rdx / rlen;
    const uy = rdy / rlen;

    const touchesParent = parentCell && hexDist(cand, parentCell) === 1 ? 1 : 0;
    const clusterScore = scoreClusterGeometry([...sameJunCells, cand], provinceId, targetJunId, ignoreKeys);
    const outwardBonus = (outVec.x * ux + outVec.y * uy) * 0.9;
    const rivalPenalty = computeRivalPenalty(cand, provinceId, distToMyCap);
    const jitter = hash2(`grow:${taskId}:${cellKey(cand.q, cand.r)}`, seedOffset) * 0.22;

    return (
      sameJunNeighbors * 5.4 +
      ownProvNeighbors * 0.9 +
      touchesParent * 1.15 +
      clusterScore +
      outwardBonus -
      distToMyCap * 0.35 -
      rivalPenalty +
      jitter
    );
  }

  function scoreNewJunCandidate(cand, { taskId, provinceId, drift, ignoreKeys = null }) {
    const myCap = capitalCoords.get(provinceId);
    const myCapWorld = capWorld.get(provinceId);
    const outVec = outwardDir.get(provinceId);

    let ownProvNeighbors = 0;
    for (let n = 0; n < 6; n++) {
      const nk = cellKey(cand.q + DIRS[n].q, cand.r + DIRS[n].r);
      if (ignoreKeys && ignoreKeys.has(nk)) continue;
      const nb = occupied.get(nk);
      if (nb && nb.provinceId === provinceId) ownProvNeighbors++;
    }

    const distToMyCap = hexDist(cand, myCap);
    const hugsCapital = distToMyCap === 1 ? 3.2 : 0;
    // Slight preference for E/W horizontal ring-1 slots so small provinces balance left-to-right around the capital
    const horizontalCoreBonus = distToMyCap === 1 && cand.r === myCap.r ? 0.65 : 0;

    const cw = axialToWorld(cand.q, cand.r);
    const rdx = cw.x - myCapWorld.x;
    const rdy = cw.y - myCapWorld.y;
    const rlen = Math.hypot(rdx, rdy) || 1;
    const ux = rdx / rlen;
    const uy = rdy / rlen;

    const balanceBonus =
      drift.driftLen > 10 && drift.provCount > 1
        ? -((drift.provSumX / drift.driftLen) * ux + (drift.provSumY / drift.driftLen) * uy) * (distToMyCap === 1 ? 1.5 : 0.7)
        : 0;
    const outwardBonus = (outVec.x * ux + outVec.y * uy) * (distToMyCap >= 2 ? 1.35 : 0.2);
    const rivalPenalty = computeRivalPenalty(cand, provinceId, distToMyCap);
    const jitter = hash2(`grow:${taskId}:${cellKey(cand.q, cand.r)}`, seedOffset) * 0.32;

    return (
      ownProvNeighbors * 2.0 +
      hugsCapital +
      horizontalCoreBonus +
      balanceBonus +
      outwardBonus -
      distToMyCap * 0.85 -
      rivalPenalty +
      jitter
    );
  }

  /**
   * Rare enclosed-territory tile insertion fallback:
   * ONLY invoked when an expanding chain or province has ZERO open adjacent hex cells (100% boxed-in).
   * - Tier 1: minimal jun-contiguity-preserving directional cascade (shifts only blocking tiles along `dir`).
   * - Tier 2: mathematically guaranteed collision-free strict half-plane shift (for 360° single-chain wraparounds).
   */
  function tryInsertEnclosedTile({ anchorCells, parentCell, task, provinceId, targetJunId, reason }) {
    const anchorKeySet = new Set(anchorCells.map((c) => cellKey(c.q, c.r)));
    const drift = reason === "enclosed-province" ? computeProvinceDrift(provinceId) : null;

    const evaluateCandidate = (target, dir, toMove, splitJunEdges = 0) => {
      let movedCapitals = 0;
      let rivalMoved = 0;
      for (const mk of toMove) {
        const mn = occupied.get(mk);
        if (!mn) continue;
        if (mn.kind === "capital") movedCapitals++;
        if (mn.provinceId !== provinceId) rivalMoved++;
      }

      const geomScore =
        reason === "enclosed-chain"
          ? scoreChainCandidate(target, {
              sameJunCells: anchorCells,
              parentCell,
              taskId: task.id,
              provinceId,
              targetJunId,
              ignoreKeys: toMove,
            })
          : scoreNewJunCandidate(target, {
              taskId: task.id,
              provinceId,
              drift,
              ignoreKeys: toMove,
            });

      const score = geomScore - toMove.size * 1.4 - movedCapitals * 45 - rivalMoved * 3.5 - splitJunEdges * 14;
      return { target, dir, toMove, shiftedCount: toMove.size, score };
    };

    // Tier 1: minimal jun-contiguity-preserving directional push
    const tier1 = [];
    const seenPairs = new Set();
    for (const anchorCell of anchorCells) {
      for (let d = 0; d < 6; d++) {
        const dir = DIRS[d];
        const target = { q: anchorCell.q + dir.q, r: anchorCell.r + dir.r };
        const targetKey = cellKey(target.q, target.r);
        if (anchorKeySet.has(targetKey) || !occupied.has(targetKey)) continue;
        const pairId = `${targetKey}|${dir.q},${dir.r}`;
        if (seenPairs.has(pairId)) continue;
        seenPairs.add(pairId);

        const toMove = new Set([targetKey]);
        const queue = [targetKey];
        let valid = true;

        while (queue.length && valid) {
          const curKey = queue.shift();
          const curPos = parseCellKey(curKey);
          const curNode = occupied.get(curKey);
          if (!curNode) continue;

          const dest = { q: curPos.q + dir.q, r: curPos.r + dir.r };
          const destKey = cellKey(dest.q, dest.r);
          if (anchorKeySet.has(destKey)) {
            valid = false;
            break;
          }
          if (occupied.has(destKey) && !toMove.has(destKey)) {
            toMove.add(destKey);
            queue.push(destKey);
          }

          // Keep every displaced multi-cell jun contiguous by pulling sibling cells whose adjacency would break
          if (curNode.kind === "task") {
            for (let n = 0; n < 6; n++) {
              const nbPos = { q: curPos.q + DIRS[n].q, r: curPos.r + DIRS[n].r };
              const nbKey = cellKey(nbPos.q, nbPos.r);
              if (toMove.has(nbKey) || anchorKeySet.has(nbKey)) continue;
              const nbNode = occupied.get(nbKey);
              if (nbNode && nbNode.kind === "task" && nbNode.junId === curNode.junId && hexDist(dest, nbPos) > 1) {
                toMove.add(nbKey);
                queue.push(nbKey);
              }
            }
          }
        }

        if (valid) {
          tier1.push(evaluateCandidate(target, dir, toMove, 0));
        }
      }
    }

    let pool = tier1;
    // Tier 2 fallback: strict extremal half-plane shift (guaranteed collision-free for any 360° wraparound)
    if (!pool.length) {
      pool = [];
      for (let d = 0; d < 6; d++) {
        const dir = DIRS[d];
        const dw = axialToWorld(dir.q, dir.r);
        const dlen = Math.hypot(dw.x, dw.y) || 1;
        const ux = dw.x / dlen;
        const uy = dw.y / dlen;

        let extAnchor = anchorCells[0];
        let maxProj = -Infinity;
        for (const a of anchorCells) {
          const aw = axialToWorld(a.q, a.r);
          const proj = aw.x * ux + aw.y * uy;
          if (proj > maxProj + 1e-6) {
            maxProj = proj;
            extAnchor = a;
          }
        }

        const target = { q: extAnchor.q + dir.q, r: extAnchor.r + dir.r };
        const targetKey = cellKey(target.q, target.r);
        if (anchorKeySet.has(targetKey)) continue;

        const toMove = new Set();
        for (const ok of occupied.keys()) {
          if (anchorKeySet.has(ok)) continue;
          const op = parseCellKey(ok);
          const ow = axialToWorld(op.q, op.r);
          if (ow.x * ux + ow.y * uy > maxProj + 1e-3) toMove.add(ok);
        }
        if (!toMove.size) continue;

        let splitJunEdges = 0;
        for (const mk of toMove) {
          const mn = occupied.get(mk);
          if (!mn || mn.kind !== "task") continue;
          const mp = parseCellKey(mk);
          const dest = { q: mp.q + dir.q, r: mp.r + dir.r };
          for (let n = 0; n < 6; n++) {
            const np = { q: mp.q + DIRS[n].q, r: mp.r + DIRS[n].r };
            const nk = cellKey(np.q, np.r);
            if (toMove.has(nk)) continue;
            const nb = occupied.get(nk);
            if (nb && nb.kind === "task" && nb.junId === mn.junId && hexDist(dest, np) > 1) {
              splitJunEdges++;
            }
          }
        }

        pool.push(evaluateCandidate(target, dir, toMove, splitJunEdges));
      }
    }

    if (!pool.length) return null;
    pool.sort(
      (a, b) =>
        b.score - a.score ||
        a.shiftedCount - b.shiftedCount ||
        a.target.q - b.target.q ||
        a.target.r - b.target.r ||
        a.dir.q - b.dir.q ||
        a.dir.r - b.dir.r,
    );
    const chosen = pool[0];

    // Atomically shift all cells in chosen.toMove by +chosen.dir
    const movingEntries = [];
    for (const oldKey of chosen.toMove) {
      const node = occupied.get(oldKey);
      if (!node) continue;
      movingEntries.push({ oldKey, oldPos: parseCellKey(oldKey), node });
    }
    for (const entry of movingEntries) occupied.delete(entry.oldKey);

    let capitalMoved = false;
    const shiftedIds = [];
    for (const entry of movingEntries) {
      const newPos = { q: entry.oldPos.q + chosen.dir.q, r: entry.oldPos.r + chosen.dir.r };
      const newKey = cellKey(newPos.q, newPos.r);
      occupied.set(newKey, entry.node);
      nodeCells.set(entry.node.id, newPos);
      nextCells.set(entry.node.id, { q: newPos.q, r: newPos.r, provinceId: entry.node.provinceId });
      shiftedIds.push(entry.node.id);
      if (entry.node.kind === "capital") {
        capitalCoords.set(entry.node.provinceId, newPos);
        capitalMoved = true;
      }
    }
    if (capitalMoved) refreshProvinceVectors();
    rebuildOccIndex();
    shiftedIds.sort((a, b) => String(a).localeCompare(String(b)));

    insertions.push({
      taskId: task.id,
      provinceId,
      junId: targetJunId,
      target: { q: chosen.target.q, r: chosen.target.r },
      dir: { q: chosen.dir.q, r: chosen.dir.r },
      shiftedCount: movingEntries.length,
      shiftedIds,
      reason,
    });
    return chosen.target;
  }

  // Defensive BFS fallback (only if insertion is somehow unavailable)
  function fallbackOpenBfs(seeds, taskId, provinceId, targetJunId) {
    const drift = computeProvinceDrift(provinceId);
    const visited = new Set(seeds.map((s) => cellKey(s.q, s.r)));
    let frontier = [...seeds];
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
            openCandidates.push({
              cand,
              score: scoreNewJunCandidate(cand, { taskId, provinceId, drift }),
            });
          } else {
            next.push(cand);
          }
        }
      }
      if (openCandidates.length) {
        openCandidates.sort((a, b) => b.score - a.score || a.cand.q - b.cand.q || a.cand.r - b.cand.r);
        return openCandidates[0].cand;
      }
      frontier = next;
    }
    return seeds[0];
  }

  // Unified placement for a single task:
  // 1) Multi-task chain with existing cells: grow compact/horizontal adjacent cell (rare insertion ONLY if 100% enclosed).
  // 2) New independent task / chain root: grow around capital & province perimeter (rare insertion ONLY if province 100% enclosed).
  function claimCellForTask(task) {
    const provinceId = task.provinceId;
    const targetJunId = junIdOf(task);
    const myCap = capitalCoords.get(provinceId);

    const rawJun = junOccMap.get(`${provinceId}|${targetJunId}`);
    const sameJunCells = rawJun ? rawJun.slice().sort((a, b) => a.q - b.q || a.r - b.r) : [];
    const getOwnProvCells = () => {
      const pList = provOccMap.get(provinceId) || [];
      const arr = new Array(pList.length);
      for (let i = 0; i < pList.length; i++) arr[i] = { q: pList[i].q, r: pList[i].r };
      return arr.sort((a, b) => a.q - b.q || a.r - b.r);
    };

    let parentCell = null;
    if (task.parentId && nodeCells.has(task.parentId)) {
      const pPos = nodeCells.get(task.parentId);
      const pNode = occupied.get(cellKey(pPos.q, pPos.r));
      if (pNode && pNode.provinceId === provinceId) parentCell = pPos;
    }

    if (sameJunCells.length >= 1) {
      // Check ALL open cells strictly adjacent (hexDist === 1) to the existing chain cluster
      const seenOpen = new Set();
      const openCandidates = [];
      for (const cell of sameJunCells) {
        for (let d = 0; d < 6; d++) {
          const cand = { q: cell.q + DIRS[d].q, r: cell.r + DIRS[d].r };
          const k = cellKey(cand.q, cand.r);
          if (seenOpen.has(k) || occupied.has(k)) continue;
          seenOpen.add(k);
          openCandidates.push({
            cand,
            score: scoreChainCandidate(cand, {
              sameJunCells,
              parentCell,
              taskId: task.id,
              provinceId,
              targetJunId,
            }),
          });
        }
      }
      if (openCandidates.length) {
        openCandidates.sort((a, b) => b.score - a.score || a.cand.q - b.cand.q || a.cand.r - b.cand.r);
        return openCandidates[0].cand;
      }

      // Rare last resort: chain is 100% enclosed with ZERO adjacent open cells -> insert tile at needed position
      const inserted = tryInsertEnclosedTile({
        anchorCells: sameJunCells,
        parentCell,
        task,
        provinceId,
        targetJunId,
        reason: "enclosed-chain",
      });
      if (inserted) return inserted;
      return fallbackOpenBfs(sameJunCells, task.id, provinceId, targetJunId);
    }

    // New independent task or chain root: BFS outward from capital through OWN province cells only
    const drift = computeProvinceDrift(provinceId);
    const visited = new Set([cellKey(myCap.q, myCap.r)]);
    let frontier = [myCap];
    while (frontier.length) {
      const next = [];
      const openCandidates = [];
      for (const cell of frontier) {
        for (let d = 0; d < 6; d++) {
          const cand = { q: cell.q + DIRS[d].q, r: cell.r + DIRS[d].r };
          const k = cellKey(cand.q, cand.r);
          if (visited.has(k)) continue;
          visited.add(k);
          const nb = occupied.get(k);
          if (!nb) {
            openCandidates.push({
              cand,
              score: scoreNewJunCandidate(cand, { taskId: task.id, provinceId, drift }),
            });
          } else if (nb.provinceId === provinceId) {
            next.push(cand);
          }
        }
      }
      if (openCandidates.length) {
        openCandidates.sort((a, b) => b.score - a.score || a.cand.q - b.cand.q || a.cand.r - b.cand.r);
        return openCandidates[0].cand;
      }
      frontier = next;
    }

    // Also inspect any non-connected ownProvCells before ever triggering enclosed-province insertion
    const ownProvCells = getOwnProvCells();
    const extraOpen = [];
    const seenExtra = new Set();
    for (const cell of ownProvCells) {
      for (let d = 0; d < 6; d++) {
        const cand = { q: cell.q + DIRS[d].q, r: cell.r + DIRS[d].r };
        const k = cellKey(cand.q, cand.r);
        if (seenExtra.has(k) || occupied.has(k)) continue;
        seenExtra.add(k);
        extraOpen.push({
          cand,
          score: scoreNewJunCandidate(cand, { taskId: task.id, provinceId, drift }),
        });
      }
    }
    if (extraOpen.length) {
      extraOpen.sort((a, b) => b.score - a.score || a.cand.q - b.cand.q || a.cand.r - b.cand.r);
      return extraOpen[0].cand;
    }

    // Rare last resort: the entire province is 100% enclosed by rival provinces -> insert adjacent tile
    const inserted = tryInsertEnclosedTile({
      anchorCells: ownProvCells,
      parentCell: myCap,
      task,
      provinceId,
      targetJunId,
      reason: "enclosed-province",
    });
    if (inserted) return inserted;
    return fallbackOpenBfs(ownProvCells, task.id, provinceId, targetJunId);
  }

  // 2. Restore previously placed tasks first so adding or deleting a task never shuffles other cities:
  // deleting a task simply returns its own tile back to unclaimed fog.
  const compareTaskChronological = (a, b) => {
    const cDiff = (a.createdAt || 0) - (b.createdAt || 0);
    if (cDiff !== 0) return cDiff;
    const pDiff = (a.parentId ? 1 : 0) - (b.parentId ? 1 : 0);
    if (pDiff !== 0) return pDiff;
    const sDiff = (a.chainSeq ?? 9999) - (b.chainSeq ?? 9999);
    if (sDiff !== 0) return sDiff;
    return String(a.id).localeCompare(String(b.id));
  };
  const chronologicalTasks = tasks
    .filter((t) => byProv.has(t.provinceId) && !(t.scheduleTemplateId && t.silent && isEnded(t.status)))
    .sort(compareTaskChronological);
  const placedIds = new Set();
  const existingOrdered = chronologicalTasks.filter((t) => previousCells.has(t.id));

  for (const task of existingOrdered) {
    const prev = previousCells.get(task.id);
    const k = cellKey(prev.q, prev.r);
    if (occupied.has(k)) continue;
    const node = { kind: "task", id: task.id, provinceId: task.provinceId, junId: junIdOf(task), task };
    registerOcc(k, prev.q, prev.r, node);
    nodeCells.set(task.id, { q: prev.q, r: prev.r });
    nextCells.set(task.id, { q: prev.q, r: prev.r, provinceId: task.provinceId });
    placedIds.add(task.id);
  }

  // 3. Place new or reorganized tasks in canonical chronological order so live incremental additions
  //    produce the exact same layout as a fresh clean-browser load (invariant to volatile status ordering).
  const newTasks = chronologicalTasks.filter((t) => !placedIds.has(t.id));

  for (const task of newTasks) {
    const target = claimCellForTask(task);
    const k = cellKey(target.q, target.r);
    const node = { kind: "task", id: task.id, provinceId: task.provinceId, junId: junIdOf(task), task };
    registerOcc(k, target.q, target.r, node);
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

  // 5. Build unified Voronoi sites + spatial hash grid (O(1) neighbor lookup instead of O(S^2))
  const allSites = [];
  const invGridSize = 1 / (SPACING * 3.4);
  const siteGrid = new Map();
  const pushSite = (site) => {
    allSites.push(site);
    const gx = Math.floor(site.x * invGridSize);
    const gy = Math.floor(site.y * invGridSize);
    const gk = `${gx},${gy}`;
    let bucket = siteGrid.get(gk);
    if (!bucket) {
      bucket = [];
      siteGrid.set(gk, bucket);
    }
    bucket.push(site);
  };
  for (let i = 0; i < occList.length; i++) {
    const rec = occList[i];
    const pos = jitteredSite(rec.q, rec.r, seedOffset, false);
    pushSite({ key: rec.key, q: rec.q, r: rec.r, x: pos.x, y: pos.y, node: rec.node, isFog: false });
  }
  for (const k of fogKeys) {
    const { q, r } = parseCellKey(k);
    const pos = jitteredSite(q, r, seedOffset, true);
    pushSite({ key: k, q, r, x: pos.x, y: pos.y, node: null, isFog: true });
  }

  // 6. Compute exact Voronoi cells + fractalized paths + centered visual anchors
  const coords = new Map();
  const fogShapes = [];
  const fractalCache = new Map();
  const nearbyScratch = [];

  for (let si = 0; si < allSites.length; si++) {
    const s = allSites[si];
    if (s.isFog && !ring1Set.has(s.key) && !ring2Set.has(s.key)) continue;
    nearbyScratch.length = 0;
    const gx = Math.floor(s.x * invGridSize);
    const gy = Math.floor(s.y * invGridSize);
    const sx = s.x;
    const sy = s.y;
    const sKey = s.key;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const bucket = siteGrid.get(`${gx + dx},${gy + dy}`);
        if (!bucket) continue;
        for (let bi = 0; bi < bucket.length; bi++) {
          const other = bucket[bi];
          if (other.key === sKey) continue;
          const ox = other.x - sx;
          const oy = other.y - sy;
          const d2 = ox * ox + oy * oy;
          if (d2 < VORONOI_MAX_DIST_SQ) nearbyScratch.push({ s: other, d2 });
        }
      }
    }
    nearbyScratch.sort(compareNearbySites);
    const poly = clipVoronoiWithNearby(s, nearbyScratch);
    if (poly.length < 3) continue;
    let d = "";
    const edges = [];
    const allPts = [];
    for (let i = 0; i < poly.length; i++) {
      const pA = poly[i];
      const pB = poly[i + 1 < poly.length ? i + 1 : 0];
      const fPts = fractalEdge(pA, pB, seedOffset, fractalCache);
      d += ptsToPolyline(fPts, i === 0);
      if (!s.isFog) {
        for (let k = 0; k < fPts.length - 1; k++) allPts.push(fPts[k]);
        edges.push({ pA, pB, fPts, pathStr: ptsToPolyline(fPts, true), neighborKey: pA.neighbor });
      }
    }
    d += " Z";

    if (s.isFog) {
      fogShapes.push({ key: s.key, d, fade: !ring1Set.has(s.key) });
    } else {
      const vc = computeCellVisualCenter(allPts, poly);
      coords.set(s.node.id, {
        key: s.key,
        q: s.q,
        r: s.r,
        d,
        cx: vc.cx,
        cy: vc.cy,
        centroidX: vc.centroidX,
        centroidY: vc.centroidY,
        inscribedW: vc.inscribedW,
        inscribedH: vc.inscribedH,
        bbox: vc.bbox,
        _bbox: { minX: vc.bbox.minX, maxX: vc.bbox.maxX, minY: vc.bbox.minY, maxY: vc.bbox.maxY },
        _xy: vc._xy,
        poly,
        allPts,
        edges,
        kind: s.node.kind,
        provinceId: s.node.provinceId,
        junId: s.node.junId,
      });
    }
  }

  fogShapes.sort((a, b) => String(a.key).localeCompare(String(b.key)));

  // 7. Classify 3-tier borders (县界 -> 郡界 -> 州界 + 州际国境)
  const borders = classifyGroupBorders(provinces, occupied, coords);

  // 8. Derive real cross-province relays (when another bot in the group requested a task)
  const relays = [];
  const seenRelays = new Set();
  for (const task of chronologicalTasks) {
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

  return { occupied, coords, fogShapes, borders, relays, cellAssignments: nextCells, insertions };
}

const polyXYCache = new WeakMap();
let scratchSingleCross = new Float64Array(64);
let scratchHCross = new Float64Array(256);
let scratchHStart = new Int32Array(32);
let scratchHEnd = new Int32Array(32);
let scratchHMinX = new Float64Array(32);
let scratchHMaxX = new Float64Array(32);
let scratchVEdges = new Float64Array(512);
let scratchVStart = new Int32Array(32);
let scratchVEnd = new Int32Array(32);
let scratchVMinY = new Float64Array(32);
let scratchVMaxY = new Float64Array(32);

function ensureF64(buf, needed) {
  if (buf.length >= needed) return buf;
  let size = buf.length;
  while (size < needed) size *= 2;
  const next = new Float64Array(size);
  next.set(buf);
  return next;
}

function ensureI32(buf, needed) {
  if (buf.length >= needed) return buf;
  let size = buf.length;
  while (size < needed) size *= 2;
  const next = new Int32Array(size);
  next.set(buf);
  return next;
}

function getPolyXY(poly) {
  let xy = polyXYCache.get(poly);
  if (!xy) {
    const n = poly.length;
    xy = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) {
      xy[i * 2] = poly[i].x;
      xy[i * 2 + 1] = poly[i].y;
    }
    polyXYCache.set(poly, xy);
  }
  return xy;
}

function shapePolyXY(s) {
  if (s?._xy) return s._xy;
  const poly = shapePolygon(s);
  if (!poly) return null;
  const xy = getPolyXY(poly);
  s._xy = xy;
  return xy;
}

function pointInPolygonXY(px, py, xy) {
  const len = xy.length;
  if (len < 6) return false;
  let inside = false;
  let xj = xy[len - 2];
  let yj = xy[len - 1];
  for (let i = 0; i < len; i += 2) {
    const xi = xy[i];
    const yi = xy[i + 1];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi) {
      inside = !inside;
    }
    xj = xi;
    yj = yi;
  }
  return inside;
}

function fillHorizontalCrossings(py, xy, out) {
  const len = xy.length;
  if (len < 6) return 0;
  let count = 0;
  let xj = xy[len - 2];
  let yj = xy[len - 1];
  for (let i = 0; i < len; i += 2) {
    const xi = xy[i];
    const yi = xy[i + 1];
    if ((yi > py) !== (yj > py)) {
      if (count >= out.length) {
        out = ensureF64(out, count + 32);
        scratchSingleCross = out;
      }
      out[count++] = ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    }
    xj = xi;
    yj = yi;
  }
  return count;
}

function isInsideFromCrossings(px, crosses, count) {
  let inside = false;
  for (let i = 0; i < count; i++) {
    if (px < crosses[i]) inside = !inside;
  }
  return inside;
}

function buildRowScanline(py, shapes) {
  let sCount = 0;
  let cCount = 0;
  let uMinX = Infinity;
  let uMaxX = -Infinity;
  for (let si = 0; si < shapes.length; si++) {
    const s = shapes[si];
    const xy = shapePolyXY(s);
    if (!xy || xy.length < 6) continue;
    const b = shapeBounds(s);
    if (py < b.minY || py > b.maxY) continue;
    const start = cCount;
    const len = xy.length;
    let xj = xy[len - 2];
    let yj = xy[len - 1];
    for (let i = 0; i < len; i += 2) {
      const xi = xy[i];
      const yi = xy[i + 1];
      if ((yi > py) !== (yj > py)) {
        if (cCount >= scratchHCross.length) scratchHCross = ensureF64(scratchHCross, cCount + 64);
        scratchHCross[cCount++] = ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
      }
      xj = xi;
      yj = yi;
    }
    if (cCount === start) continue;
    if (sCount >= scratchHStart.length) {
      const need = sCount + 16;
      scratchHStart = ensureI32(scratchHStart, need);
      scratchHEnd = ensureI32(scratchHEnd, need);
      scratchHMinX = ensureF64(scratchHMinX, need);
      scratchHMaxX = ensureF64(scratchHMaxX, need);
    }
    scratchHStart[sCount] = start;
    scratchHEnd[sCount] = cCount;
    scratchHMinX[sCount] = b.minX;
    scratchHMaxX[sCount] = b.maxX;
    if (b.minX < uMinX) uMinX = b.minX;
    if (b.maxX > uMaxX) uMaxX = b.maxX;
    sCount++;
  }
  return { sCount, uMinX, uMaxX };
}

function testRowScanline(px, sCount) {
  for (let si = 0; si < sCount; si++) {
    if (px < scratchHMinX[si] || px > scratchHMaxX[si]) continue;
    const start = scratchHStart[si];
    const end = scratchHEnd[si];
    let inside = false;
    for (let k = start; k < end; k++) {
      if (px < scratchHCross[k]) inside = !inside;
    }
    if (inside) return true;
  }
  return false;
}

function buildColScanline(px, shapes) {
  let sCount = 0;
  let eCount = 0;
  let uMinY = Infinity;
  let uMaxY = -Infinity;
  const xGuard = px - 1e-4;
  for (let si = 0; si < shapes.length; si++) {
    const s = shapes[si];
    const xy = shapePolyXY(s);
    if (!xy || xy.length < 6) continue;
    const b = shapeBounds(s);
    if (px < b.minX || px > b.maxX) continue;
    const start = eCount;
    const len = xy.length;
    let xj = xy[len - 2];
    let yj = xy[len - 1];
    for (let i = 0; i < len; i += 2) {
      const xi = xy[i];
      const yi = xy[i + 1];
      if (yi !== yj && (xi > xGuard || xj > xGuard)) {
        if (eCount + 4 > scratchVEdges.length) scratchVEdges = ensureF64(scratchVEdges, eCount + 256);
        scratchVEdges[eCount] = xi;
        scratchVEdges[eCount + 1] = yi;
        scratchVEdges[eCount + 2] = xj;
        scratchVEdges[eCount + 3] = yj;
        eCount += 4;
      }
      xj = xi;
      yj = yi;
    }
    if (eCount === start) continue;
    if (sCount >= scratchVStart.length) {
      const need = sCount + 16;
      scratchVStart = ensureI32(scratchVStart, need);
      scratchVEnd = ensureI32(scratchVEnd, need);
      scratchVMinY = ensureF64(scratchVMinY, need);
      scratchVMaxY = ensureF64(scratchVMaxY, need);
    }
    scratchVStart[sCount] = start;
    scratchVEnd[sCount] = eCount;
    scratchVMinY[sCount] = b.minY;
    scratchVMaxY[sCount] = b.maxY;
    if (b.minY < uMinY) uMinY = b.minY;
    if (b.maxY > uMaxY) uMaxY = b.maxY;
    sCount++;
  }
  return { sCount, uMinY, uMaxY };
}

function testColScanline(px, py, sCount) {
  for (let si = 0; si < sCount; si++) {
    if (py < scratchVMinY[si] || py > scratchVMaxY[si]) continue;
    const start = scratchVStart[si];
    const end = scratchVEnd[si];
    let inside = false;
    for (let k = start; k < end; k += 4) {
      const yi = scratchVEdges[k + 1];
      const yj = scratchVEdges[k + 3];
      if ((yi > py) !== (yj > py)) {
        const xi = scratchVEdges[k];
        const xj = scratchVEdges[k + 2];
        if (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi) inside = !inside;
      }
    }
    if (inside) return true;
  }
  return false;
}

function pointInPolygon(px, py, poly) {
  return pointInPolygonXY(px, py, getPolyXY(poly));
}

function shapePolygon(s) {
  return s?.allPts?.length >= 3 ? s.allPts : s?.poly?.length >= 3 ? s.poly : null;
}

function shapeBounds(s) {
  if (s._bbox) return s._bbox;
  if (s.bbox && Number.isFinite(s.bbox.minX)) {
    s._bbox = { minX: s.bbox.minX, maxX: s.bbox.maxX, minY: s.bbox.minY, maxY: s.bbox.maxY };
    return s._bbox;
  }
  const pts = shapePolygon(s) || [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  s._bbox = { minX, maxX, minY, maxY };
  return s._bbox;
}

function pointInShapes(px, py, shapes) {
  for (let i = 0; i < shapes.length; i++) {
    const s = shapes[i];
    const b = shapeBounds(s);
    if (px < b.minX || px > b.maxX || py < b.minY || py > b.maxY) continue;
    const xy = shapePolyXY(s);
    if (xy && pointInPolygonXY(px, py, xy)) return true;
  }
  return false;
}

function distToBoundaryBuf(px, py, segBuf, capDist = Infinity) {
  let minSq = capDist < Infinity ? capDist * capDist : Infinity;
  const len = segBuf.length;
  for (let i = 0; i < len; i += 10) {
    const sMinX = segBuf[i + 4];
    const sMaxX = segBuf[i + 5];
    let dAx = 0;
    if (px < sMinX) dAx = sMinX - px;
    else if (px > sMaxX) dAx = px - sMaxX;
    const dAx2 = dAx * dAx;
    if (dAx2 >= minSq) continue;

    const sMinY = segBuf[i + 6];
    const sMaxY = segBuf[i + 7];
    let dAy = 0;
    if (py < sMinY) dAy = sMinY - py;
    else if (py > sMaxY) dAy = py - sMaxY;
    if (dAx2 + dAy * dAy >= minSq) continue;

    const ax = segBuf[i];
    const ay = segBuf[i + 1];
    const dx = segBuf[i + 8];
    const dy = segBuf[i + 9];
    const lenSq = dx * dx + dy * dy;
    let d2;
    if (lenSq < 1e-6) {
      const ex = px - ax;
      const ey = py - ay;
      d2 = ex * ex + ey * ey;
    } else {
      let t = ((px - ax) * dx + (py - ay) * dy) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const ex = px - (ax + dx * t);
      const ey = py - (ay + dy * t);
      d2 = ex * ex + ey * ey;
    }
    if (d2 < minSq) minSq = d2;
  }
  return Math.sqrt(minSq);
}

function rectOverlapArea(a, b) {
  const ox = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  if (ox <= 0) return 0;
  const oy = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  if (oy <= 0) return 0;
  return ox * oy;
}

function measureCavity(px, py, shapes, angleRad = 0) {
  const step = 9;
  const maxDist = 280;
  let right = 0;
  let left = 0;
  let down = 0;
  let up = 0;

  if (angleRad === 0) {
    // Axis-aligned fast path (99%+ of calls): compute horizontal row crossings & right-side vertical edges ONCE
    // per probe, preserving exact step=9 / fine=3 ray-marching results bit-for-bit.
    const row = buildRowScanline(py, shapes);
    if (row.sCount > 0) {
      const rLim = Math.min(maxDist, row.uMaxX - px);
      while (right + step <= rLim && testRowScanline(px + right + step, row.sCount)) right += step;
      for (let f = 3; f < step; f += 3) {
        if (testRowScanline(px + right + f, row.sCount)) right += 3;
        else break;
      }
      const lLim = Math.min(maxDist, px - row.uMinX);
      while (left + step <= lLim && testRowScanline(px - (left + step), row.sCount)) left += step;
      for (let f = 3; f < step; f += 3) {
        if (testRowScanline(px - (left + f), row.sCount)) left += 3;
        else break;
      }
    }

    const col = buildColScanline(px, shapes);
    if (col.sCount > 0) {
      const dLim = Math.min(maxDist, col.uMaxY - py);
      while (down + step <= dLim && testColScanline(px, py + down + step, col.sCount)) down += step;
      for (let f = 3; f < step; f += 3) {
        if (testColScanline(px, py + down + f, col.sCount)) down += 3;
        else break;
      }
      const uLim = Math.min(maxDist, py - col.uMinY);
      while (up + step <= uLim && testColScanline(px, py - (up + step), col.sCount)) up += step;
      for (let f = 3; f < step; f += 3) {
        if (testColScanline(px, py - (up + f), col.sCount)) up += 3;
        else break;
      }
    }
  } else {
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    const march = (dx, dy) => {
      let d = 0;
      while (d + step <= maxDist) {
        if (!pointInShapes(px + dx * (d + step), py + dy * (d + step), shapes)) break;
        d += step;
      }
      for (let f = 3; f < step; f += 3) {
        if (pointInShapes(px + dx * (d + f), py + dy * (d + f), shapes)) d += 3;
        else break;
      }
      return d;
    };
    right = march(cos, sin);
    left = march(-cos, -sin);
    down = march(-sin, cos);
    up = march(sin, -cos);
  }

  return {
    left,
    right,
    up,
    down,
    spanW: left + right,
    spanH: up + down,
    balancedHalfW: left < right ? left : right,
    balancedHalfH: up < down ? up : down,
  };
}

function charCodeVisualUnits(code) {
  if (code <= 0x20) return 0.38;
  if (code <= 0x7e) return code >= 65 && code <= 90 ? 0.66 : 0.54;
  return 1;
}

function charVisualUnits(ch) {
  return charCodeVisualUnits(ch.codePointAt(0) || 0);
}

function visualUnitsOf(str) {
  const s = String(str || "");
  let sum = 0;
  for (let i = 0; i < s.length; i++) {
    const code = s.codePointAt(i) || 0;
    if (code > 0xffff) i++;
    sum += charCodeVisualUnits(code);
  }
  return sum;
}

/** Strip dangling unclosed brackets/punctuation before appending an ellipsis so truncation reads cleanly. */
function cleanTruncatedTail(raw) {
  let s = String(raw || "").trimEnd();
  // Drop a short unclosed trailing parenthetical fragment like "改名情况 (官" -> "改名情况"
  s = s.replace(/\s*[（(\[【][^）)\]】]{0,4}$/, "").trimEnd();
  s = s.replace(/[\s（(\[【:：\-·/、，,;；]+$/, "").trimEnd();
  return s || String(raw || "").trimEnd();
}

const WRAP_CACHE_MAX = 512;
/** @type {Map<string, string[]>} */
const wrapLabelCache = new Map();

/**
 * CJK/ASCII-aware 1–2 line wrapper for Paradox-style cartographic territory names.
 * @returns {string[]}
 */
export function wrapCartographicLabel(rawText, maxUnitsPerLine = 9, maxLines = 2) {
  const text = String(rawText || "").replace(/\s+/g, " ").trim();
  if (!text) return [];
  const cacheKey = `${maxUnitsPerLine}|${maxLines}|${text}`;
  const cached = wrapLabelCache.get(cacheKey);
  if (cached) return cached.slice();
  /** @param {string[]} res */
  const remember = (res) => {
    if (wrapLabelCache.size >= WRAP_CACHE_MAX) wrapLabelCache.clear();
    wrapLabelCache.set(cacheKey, res);
    return res.slice();
  };
  const chars = [...text];
  const totalUnits = chars.reduce((sum, ch) => sum + charVisualUnits(ch), 0);
  if (totalUnits <= maxUnitsPerLine || maxLines <= 1) {
    if (totalUnits <= maxUnitsPerLine) return remember([text]);
    let acc = 0;
    let out = "";
    for (const ch of chars) {
      const u = charVisualUnits(ch);
      if (acc + u > maxUnitsPerLine - 0.8) return remember([cleanTruncatedTail(out) + "…"]);
      out += ch;
      acc += u;
    }
    return remember([out]);
  }

  if (maxLines === 2 && totalUnits <= maxUnitsPerLine * 1.9) {
    // Balanced 2-line split so Chinese titles never leave an awkward 1-character orphan on line 2.
    const target = totalUnits * 0.52;
    let bestCut = -1;
    let bestCost = Infinity;
    let acc = 0;
    for (let i = 1; i < chars.length; i++) {
      acc += charVisualUnits(chars[i - 1]);
      const right = totalUnits - acc;
      if (acc > maxUnitsPerLine || right > maxUnitsPerLine) continue;
      let cost = Math.abs(acc - target);
      if (/[\s·\-/、，）】\])]/.test(chars[i - 1])) cost -= 0.75;
      if (/^[（(\[【]/.test(chars[i])) cost -= 0.75;
      if (/[（(\[【]/.test(chars[i - 1])) cost += 1.4;
      if (/^[）】\])、，。]/.test(chars[i])) cost += 1.4;
      if (/[A-Za-z0-9]/.test(chars[i - 1]) && /[A-Za-z0-9]/.test(chars[i])) cost += 2.6;
      if (cost < bestCost) {
        bestCost = cost;
        bestCut = i;
      }
    }
    if (bestCut > 0) {
      const a = chars.slice(0, bestCut).join("").trim();
      const b = chars.slice(bestCut).join("").trim();
      if (a && b) return remember([a, b]);
    }
  }

  const lines = [];
  let idx = 0;
  while (idx < chars.length && lines.length < maxLines) {
    const isLastLine = lines.length === maxLines - 1;
    const budget = maxUnitsPerLine;
    let acc = 0;
    let end = idx;
    let lastGoodBreak = -1;
    while (end < chars.length) {
      const ch = chars[end];
      const u = charVisualUnits(ch);
      if (acc + u > budget) break;
      acc += u;
      end++;
      if (/[\s·\-/、，】）】\])]/.test(ch) && acc >= budget * 0.45) {
        lastGoodBreak = end;
      }
    }
    if (end >= chars.length) {
      const seg = chars.slice(idx).join("").trim();
      if (seg) lines.push(seg);
      idx = chars.length;
      break;
    }
    if (!isLastLine) {
      let cut = lastGoodBreak > idx ? lastGoodBreak : end;
      // Avoid chopping an English word in half at line 1 end
      if (cut === end && cut > idx + 1 && /[A-Za-z0-9]/.test(chars[cut - 1]) && /[A-Za-z0-9]/.test(chars[cut])) {
        let back = cut - 1;
        while (back > idx && /[A-Za-z0-9]/.test(chars[back])) back--;
        if (back > idx + 1) cut = back + 1;
      }
      lines.push(chars.slice(idx, cut).join("").trim());
      idx = cut;
      while (idx < chars.length && chars[idx] === " ") idx++;
    } else {
      let trimEnd = end;
      while (trimEnd > idx + 1) {
        const used = chars.slice(idx, trimEnd).reduce((s, c) => s + charVisualUnits(c), 0);
        if (used <= budget - 0.85) break;
        trimEnd--;
      }
      const rawLine = chars.slice(idx, trimEnd).join("");
      const cleaned = cleanTruncatedTail(rawLine);
      lines.push((cleaned || rawLine.trimEnd()) + "…");
      idx = chars.length;
    }
  }
  return remember(lines.filter(Boolean));
}

/** Fit wrapped text lines & fontSize smoothly inside a jun area's measured cavity. */
export function fitCartographicText(title, area, hasBadge = false) {
  const lines = wrapCartographicLabel(title, area.maxUnitsPerLine, 2);
  if (!lines.length) return { lines: [], fontSize: area.fontSize };
  const widestUnits = Math.max(2.5, ...lines.map(visualUnitsOf));
  const availW = Math.max(82, (area.inscribedW || 120) * 0.88);
  const availH = Math.max(46, (area.inscribedH || 78) * 0.88) - (hasBadge ? 22 : 0);
  const byWidth = availW / (widestUnits * (area.isChain ? 1.05 : 1.02));
  const byHeight = availH / Math.max(1, lines.length * 1.18);
  const minFont = area.isChain ? 14.5 : 13;
  const fontSize = Number(Math.max(minFont, Math.min(area.fontSize, byWidth, byHeight)).toFixed(1));
  return { lines, fontSize };
}

const JUN_BOX_SAMPLES = [
  { fx: -0.92, fy: -0.82, w: 0.75 },
  { fx: -0.48, fy: -0.82, w: 0.95 },
  { fx: 0, fy: -0.82, w: 1.05 },
  { fx: 0.48, fy: -0.82, w: 0.95 },
  { fx: 0.92, fy: -0.82, w: 0.75 },
  { fx: -0.95, fy: 0, w: 1.15 },
  { fx: -0.5, fy: 0, w: 1.25 },
  { fx: 0, fy: 0, w: 1.6 },
  { fx: 0.5, fy: 0, w: 1.25 },
  { fx: 0.95, fy: 0, w: 1.15 },
  { fx: -0.55, fy: 0.9, w: 0.9 },
  { fx: 0, fy: 0.9, w: 1.1 },
  { fx: 0.55, fy: 0.9, w: 0.9 },
];
const JUN_ZOOM_SAMPLES = [
  { fx: -0.92, fy: -0.82 },
  { fx: 0, fy: -0.9 },
  { fx: 0.92, fy: -0.82 },
  { fx: -0.95, fy: 0 },
  { fx: 0.95, fy: 0 },
  { fx: -0.55, fy: 0.95 },
  { fx: 0, fy: 0.95 },
  { fx: 0.55, fy: 0.95 },
];
const junAreaGeomCache = new WeakMap();
const bannerAnchorCache = new WeakMap();

function computeJunLifecycleStats(taskList) {
  let beaconCount = 0;
  let marchingCount = 0;
  let campedCount = 0;
  let capturedCount = 0;
  let failedCount = 0;
  let stoppedCount = 0;
  let cancelledCount = 0;
  let sealedCount = 0;
  for (let i = 0; i < taskList.length; i++) {
    const t = taskList[i];
    const st = t.mapState || mapStateOf(t.status);
    if (st === "beacon") beaconCount++;
    else if (st === "marching") marchingCount++;
    else if (st === "camped") campedCount++;
    else if (st === "captured") capturedCount++;
    else if (st === "failed") failedCount++;
    else if (st === "stopped") stoppedCount++;
    else if (st === "cancelled") cancelledCount++;
    else if (st === "sealed") sealedCount++;
  }
  const len = taskList.length;
  const dominantState =
    beaconCount > 0
      ? "beacon"
      : marchingCount > 0
        ? "marching"
        : failedCount > 0 && capturedCount < len
          ? "failed"
          : campedCount > 0
            ? "camped"
            : sealedCount === len
              ? "sealed"
              : cancelledCount === len
                ? "cancelled"
                : stoppedCount > 0 && capturedCount === 0
                  ? "stopped"
                  : "captured";
  return {
    counts: {
      total: len,
      beacon: beaconCount,
      marching: marchingCount,
      camped: campedCount,
      captured: capturedCount,
      failed: failedCount,
      stopped: stoppedCount,
      cancelled: cancelledCount,
      sealed: sealedCount,
    },
    dominantState,
  };
}

/**
 * Compute Paradox-style territory label anchors (visual-center blended Pole of Inaccessibility +
 * symmetry-checked inscribed label-box fit across both normal and zoomed-out scales + tight
 * capital/neighbor avoidance), bounding boxes, subtle cartographic angles, and aggregate lifecycle stats.
 */
export function computeJunAreas(layout, tasks = []) {
  const result = new Map();
  if (!layout?.coords || !tasks?.length) return result;

  const grouped = new Map();
  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i];
    const shape = layout.coords.get(task.id);
    if (!shape) continue;
    const jid = junIdOf(task);
    let bucket = grouped.get(jid);
    if (!bucket) {
      bucket = [];
      grouped.set(jid, bucket);
    }
    bucket.push({ task, shape });
  }

  // Place larger multi-cell chains first so major territories claim their optimal visual center cleanly.
  const orderedGroups = [...grouped.entries()].sort(
    (a, b) => b[1].length - a[1].length || String(a[0]).localeCompare(String(b[0])),
  );

  // Build compact topology signature so status/progress/title updates reuse cached polygon geometry in O(T).
  let sig = `${layout.coords.size}`;
  for (let gi = 0; gi < orderedGroups.length; gi++) {
    const [jid, items] = orderedGroups[gi];
    items.sort(
      (a, b) =>
        (a.task.chainSeq ?? 9999) - (b.task.chainSeq ?? 9999) ||
        (a.task.createdAt || 0) - (b.task.createdAt || 0) ||
        String(a.task.id).localeCompare(String(b.task.id)),
    );
    sig += `|${jid}:`;
    for (let k = 0; k < items.length; k++) {
      sig += `${items[k].task.id}@${items[k].shape.key},`;
    }
  }

  const cachedEntry = junAreaGeomCache.get(layout);
  if (cachedEntry && cachedEntry.sig === sig) {
    const geomByJun = cachedEntry.geomByJun;
    for (let gi = 0; gi < orderedGroups.length; gi++) {
      const [jid, items] = orderedGroups[gi];
      const geom = geomByJun.get(jid);
      if (!geom) continue;
      const taskList = items.map((i) => i.task);
      const { counts, dominantState } = computeJunLifecycleStats(taskList);
      result.set(jid, {
        ...geom,
        chainId: taskList.find((t) => t.chainId)?.chainId || "",
        provinceId: taskList[0].provinceId,
        tasks: taskList,
        counts,
        dominantState,
      });
    }
    return result;
  }

  // Tight obstacle boxes covering each bot's visible capital sprite/star without bleeding into neighboring cells.
  const capitalObstacles = [];
  for (const shape of layout.coords.values()) {
    if (shape.kind === "capital") {
      capitalObstacles.push({
        minX: shape.cx - 44,
        maxX: shape.cx + 44,
        minY: shape.cy - 48,
        maxY: shape.cy + 26,
      });
    }
  }

  const placedLabelRects = [];
  const geomByJun = new Map();

  for (let gi = 0; gi < orderedGroups.length; gi++) {
    const [jid, items] = orderedGroups[gi];
    const shapes = items.map((i) => i.shape);
    const taskList = items.map((i) => i.task);

    // Find connected components by hex adjacency so label always lands inside the largest contiguous region.
    let primary = shapes;
    if (shapes.length > 1) {
      const visited = new Uint8Array(shapes.length);
      let bestComp = [];
      for (let i = 0; i < shapes.length; i++) {
        if (visited[i]) continue;
        const comp = [];
        const queue = [i];
        visited[i] = 1;
        for (let head = 0; head < queue.length; head++) {
          const cur = queue[head];
          comp.push(shapes[cur]);
          for (let j = 0; j < shapes.length; j++) {
            if (!visited[j] && hexDist(shapes[cur], shapes[j]) <= 1) {
              visited[j] = 1;
              queue.push(j);
            }
          }
        }
        if (comp.length > bestComp.length) bestComp = comp;
      }
      if (bestComp.length) primary = bestComp;
    }

    // Bounding box across all cells in this jun (used for click-to-zoom framing)
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < shapes.length; i++) {
      const b = shapeBounds(shapes[i]);
      if (b.minX < minX) minX = b.minX;
      if (b.maxX > maxX) maxX = b.maxX;
      if (b.minY < minY) minY = b.minY;
      if (b.maxY > maxY) maxY = b.maxY;
    }

    // Primary cluster bounds, exact area-weighted fractal centroid, perimeter & external boundary segments
    let pMinX = Infinity;
    let pMaxX = -Infinity;
    let pMinY = Infinity;
    let pMaxY = -Infinity;
    let totalArea = 0;
    let weightedCx = 0;
    let weightedCy = 0;
    let perimeter = 0;
    const primaryKeys = primary.length > 1 ? new Set(primary.map((s) => s.key)) : null;
    const singleKey = primary.length === 1 ? primary[0].key : "";
    let outerSegCount = 0;
    for (let i = 0; i < primary.length; i++) {
      const edges = primary[i].edges || [];
      for (let ei = 0; ei < edges.length; ei++) {
        const edge = edges[ei];
        const nbk = edge.neighborKey;
        if (!nbk || (primaryKeys ? !primaryKeys.has(nbk) : nbk !== singleKey)) {
          const pts = edge.fPts;
          outerSegCount += pts ? Math.max(0, pts.length - 1) : 1;
        }
      }
    }
    const segBuf = new Float64Array(outerSegCount * 10);
    let segOff = 0;

    for (let i = 0; i < primary.length; i++) {
      const s = primary[i];
      const b = shapeBounds(s);
      if (b.minX < pMinX) pMinX = b.minX;
      if (b.maxX > pMaxX) pMaxX = b.maxX;
      if (b.minY < pMinY) pMinY = b.minY;
      if (b.maxY > pMaxY) pMaxY = b.maxY;

      const poly = shapePolygon(s);
      if (poly) {
        const ac = polygonAreaAndCentroid(poly);
        totalArea += ac.area;
        weightedCx += ac.x * ac.area;
        weightedCy += ac.y * ac.area;
      }

      const edges = s.edges || [];
      for (let ei = 0; ei < edges.length; ei++) {
        const edge = edges[ei];
        const nbk = edge.neighborKey;
        if (!nbk || (primaryKeys ? !primaryKeys.has(nbk) : nbk !== singleKey)) {
          const pts = edge.fPts || [edge.pA, edge.pB];
          for (let k = 0; k < pts.length - 1; k++) {
            const ax = pts[k].x;
            const ay = pts[k].y;
            const bx = pts[k + 1].x;
            const by = pts[k + 1].y;
            const dx = bx - ax;
            const dy = by - ay;
            segBuf[segOff] = ax;
            segBuf[segOff + 1] = ay;
            segBuf[segOff + 2] = bx;
            segBuf[segOff + 3] = by;
            segBuf[segOff + 4] = ax < bx ? ax : bx;
            segBuf[segOff + 5] = ax > bx ? ax : bx;
            segBuf[segOff + 6] = ay < by ? ay : by;
            segBuf[segOff + 7] = ay > by ? ay : by;
            segBuf[segOff + 8] = dx;
            segBuf[segOff + 9] = dy;
            segOff += 10;
            perimeter += Math.hypot(dx, dy);
          }
        }
      }
    }

    const n = primary.length;
    let sumCx = 0;
    let sumCy = 0;
    for (let i = 0; i < n; i++) {
      sumCx += primary[i].cx;
      sumCy += primary[i].cy;
    }
    const meanX = sumCx / n;
    const meanY = sumCy / n;
    const areaCx = totalArea > 1e-2 ? weightedCx / totalArea : meanX;
    const areaCy = totalArea > 1e-2 ? weightedCy / totalArea : meanY;
    const bboxCx = (pMinX + pMaxX) * 0.5;
    const bboxCy = (pMinY + pMaxY) * 0.5;
    // Blended visual target balances true area mass with outer silhouette midpoint
    const targetX = areaCx * 0.65 + bboxCx * 0.35;
    const targetY = areaCy * 0.65 + bboxCy * 0.35;
    const clusterRadius = Math.max(60, Math.hypot(pMaxX - pMinX, pMaxY - pMinY) * 0.5);
    const compactness = Number(
      Math.max(0, Math.min(1, perimeter > 1 ? (4 * Math.PI * totalArea) / (perimeter * perimeter) : 0.85)).toFixed(3),
    );

    // Determine candidate tilt angle (horizontal 0° is strongly preferred; gentle tilt only for strongly elongated strips)
    const candidateAngles = [0];
    if (n >= 3) {
      let cxx = 0;
      let cyy = 0;
      let cxy = 0;
      for (let i = 0; i < n; i++) {
        const dx = primary[i].cx - areaCx;
        const dy = primary[i].cy - areaCy;
        cxx += dx * dx;
        cyy += dy * dy;
        cxy += dx * dy;
      }
      const trace = cxx + cyy;
      const disc = Math.hypot(cxx - cyy, 2 * cxy);
      const l1 = (trace + disc) * 0.5;
      const l2 = Math.max(1, (trace - disc) * 0.5);
      const elongation = Math.sqrt(l1 / l2);
      if (elongation >= 1.85) {
        let deg = (0.5 * Math.atan2(2 * cxy, cxx - cyy) * 180) / Math.PI;
        if (deg > 90) deg -= 180;
        if (deg < -90) deg += 180;
        if (Math.abs(deg) <= 24) {
          const gentle = Math.max(-10, Math.min(10, Math.round(deg * 0.42)));
          if (Math.abs(gentle) >= 4) candidateAngles.push(gentle);
        }
      }
    }

    // Keep strictly interior candidates with their exact boundary distance and distance to visual center
    const hasSegs = segBuf.length > 0;
    const interior = [];
    const addIfInterior = (x, y) => {
      if (!pointInShapes(x, y, primary)) return;
      interior.push({
        x,
        y,
        dEdge: hasSegs ? distToBoundaryBuf(x, y, segBuf, Infinity) : 40,
        dTarget: Math.hypot(x - targetX, y - targetY),
      });
    };
    addIfInterior(targetX, targetY);
    addIfInterior(areaCx, areaCy);
    addIfInterior(bboxCx, bboxCy);
    addIfInterior(meanX, meanY);
    for (let i = 0; i < n; i++) {
      addIfInterior(primary[i].cx, primary[i].cy);
      for (let j = i + 1; j < n; j++) {
        if (hexDist(primary[i], primary[j]) <= 1) {
          addIfInterior((primary[i].cx + primary[j].cx) * 0.5, (primary[i].cy + primary[j].cy) * 0.5);
        }
      }
    }
    const gridSteps = n <= 1 ? 9 : 11;
    const pSpanX = pMaxX - pMinX;
    const pSpanY = pMaxY - pMinY;
    for (let gy = 1; gy < gridSteps; gy++) {
      const y = pMinY + (pSpanY * gy) / gridSteps;
      const row = buildRowScanline(y, primary);
      if (row.sCount === 0) continue;
      for (let gx = 1; gx < gridSteps; gx++) {
        const x = pMinX + (pSpanX * gx) / gridSteps;
        if (!testRowScanline(x, row.sCount)) continue;
        interior.push({
          x,
          y,
          dEdge: hasSegs ? distToBoundaryBuf(x, y, segBuf, Infinity) : 40,
          dTarget: Math.hypot(x - targetX, y - targetY),
        });
      }
    }
    if (!interior.length) {
      interior.push({
        x: primary[0].cx,
        y: primary[0].cy,
        dEdge: 20,
        dTarget: Math.hypot(primary[0].cx - targetX, primary[0].cy - targetY),
      });
    }

    // Combine top poles (highest clearance) AND top center-closest interior points so central cavities are never crowded out
    const byPole = interior.slice().sort((a, b) => b.dEdge - a.dEdge || a.dTarget - b.dTarget || a.x - b.x || a.y - b.y);
    const byCenter = interior.slice().sort((a, b) => a.dTarget - b.dTarget || b.dEdge - a.dEdge || a.x - b.x || a.y - b.y);

    const refined = [];
    const seenBucket = new Set();
    const pushCand = (pt) => {
      const bk = `${Math.round(pt.x * 0.5)}:${Math.round(pt.y * 0.5)}`;
      if (seenBucket.has(bk)) return;
      seenBucket.add(bk);
      refined.push(pt);
    };

    for (let i = 0, lim = Math.min(16, byPole.length); i < lim; i++) pushCand(byPole[i]);
    for (let i = 0, lim = Math.min(12, byCenter.length); i < lim; i++) pushCand(byCenter[i]);

    // Run 2-step iterative cavity recentering on top poles & top center seeds to hit exact left=right & up=down symmetry
    const cLim = Math.min(6, byCenter.length);
    const pLim = Math.min(6, byPole.length);
    for (let si = 0; si < cLim + pLim; si++) {
      const seed = si < cLim ? byCenter[si] : byPole[si - cLim];
      let px = seed.x;
      let py = seed.y;
      for (let iter = 0; iter < 2; iter++) {
        const cav = measureCavity(px, py, primary, 0);
        const rx = px + (cav.right - cav.left) * 0.5;
        const ry = py + (cav.down - cav.up) * 0.45;
        // Also try pure horizontal recentering preserving vertical position
        if (pointInShapes(rx, py, primary)) {
          const hBk = `${Math.round(rx * 0.5)}:${Math.round(py * 0.5)}`;
          if (!seenBucket.has(hBk)) {
            seenBucket.add(hBk);
            refined.push({
              x: rx,
              y: py,
              dEdge: hasSegs ? distToBoundaryBuf(rx, py, segBuf, Infinity) : 40,
              dTarget: Math.hypot(rx - targetX, py - targetY),
            });
          }
        }
        if (!pointInShapes(rx, ry, primary)) break;
        px = rx;
        py = ry;
        const bBk = `${Math.round(px * 0.5)}:${Math.round(py * 0.5)}`;
        if (!seenBucket.has(bBk)) {
          seenBucket.add(bBk);
          refined.push({
            x: px,
            y: py,
            dEdge: hasSegs ? distToBoundaryBuf(px, py, segBuf, Infinity) : 40,
            dTarget: Math.hypot(px - targetX, py - targetY),
          });
        }
      }
    }

    const isWidePair = n === 2 && pSpanX >= pSpanY * 1.1;
    const estHalfW = n <= 1 ? 50 : n === 2 ? (isWidePair ? 66 : 52) : Math.min(86, 56 + n * 5.5);
    const estHalfH = n <= 1 ? 24 : n === 2 ? 30 : 34;

    let best = {
      x: refined[0].x,
      y: refined[0].y,
      angleDeg: 0,
      cavity: measureCavity(refined[0].x, refined[0].y, primary, 0),
      score: -Infinity,
      rect: null,
    };

    for (let ci = 0; ci < refined.length; ci++) {
      const cand = refined[ci];
      for (let ai = 0; ai < candidateAngles.length; ai++) {
        const deg = candidateAngles[ai];
        const rad = deg === 0 ? 0 : (deg * Math.PI) / 180;
        const cos = deg === 0 ? 1 : Math.cos(rad);
        const sin = deg === 0 ? 0 : Math.sin(rad);
        const cav = ci === 0 && deg === 0 ? best.cavity : measureCavity(cand.x, cand.y, primary, rad);

        // Evaluate actual title+badge silhouette against the rendered fractal polygon
        let insideScore = 0;
        for (let si = 0; si < JUN_BOX_SAMPLES.length; si++) {
          const sp = JUN_BOX_SAMPLES[si];
          const lx = sp.fx * estHalfW;
          const ly = sp.fy * estHalfH;
          const wx = cand.x + lx * cos - ly * sin;
          const wy = cand.y + lx * sin + ly * cos;
          if (pointInShapes(wx, wy, primary)) {
            const ptClear = hasSegs ? distToBoundaryBuf(wx, wy, segBuf, 26) : 16;
            insideScore += (26 + ptClear * 0.55) * sp.w;
          } else {
            insideScore -= 54 * sp.w;
          }
        }
        // Zoomed-out counter-scale envelope check: ensures symmetric expansion when zoomed far out
        for (let si = 0; si < JUN_ZOOM_SAMPLES.length; si++) {
          const sp = JUN_ZOOM_SAMPLES[si];
          const lx = sp.fx * estHalfW * 1.16;
          const ly = sp.fy * estHalfH * 1.16;
          const wx = cand.x + lx * cos - ly * sin;
          const wy = cand.y + lx * sin + ly * cos;
          insideScore += pointInShapes(wx, wy, primary) ? 8 : -16;
        }

        // Axis-aligned bounding box of candidate label for obstacle/capital/neighbor repulsion
        const absCos = cos < 0 ? -cos : cos;
        const absSin = sin < 0 ? -sin : sin;
        const bbW = estHalfW * absCos + estHalfH * absSin;
        const bbH = estHalfW * absSin + estHalfH * absCos;
        const candRect = {
          minX: cand.x - bbW,
          maxX: cand.x + bbW,
          minY: cand.y - bbH,
          maxY: cand.y + bbH,
        };

        let obstaclePenalty = 0;
        for (let oi = 0; oi < capitalObstacles.length; oi++) {
          const ov = rectOverlapArea(candRect, capitalObstacles[oi]);
          if (ov > 0) obstaclePenalty += 220 + ov * 0.08;
        }
        for (let oi = 0; oi < placedLabelRects.length; oi++) {
          const ov = rectOverlapArea(candRect, placedLabelRects[oi]);
          if (ov > 0) obstaclePenalty += 130 + ov * 0.05;
        }

        // Cap radial edge-distance reward once clearance comfortably exceeds label half-height so
        // an oversized single lobe never outscores the true geometric center of a multi-cell territory.
        const cappedEdgeClear = Math.min(estHalfH * 1.2, cand.dEdge);
        const cavityScore =
          cappedEdgeClear * 2.1 +
          Math.min(estHalfW * 1.35, cav.balancedHalfW) * 1.75 +
          Math.min(estHalfH * 1.2, cav.balancedHalfH) * 1.35;
        const asymX = Math.abs(cav.right - cav.left) / Math.max(1, cav.spanW);
        const asymY = Math.abs(cav.down - cav.up) / Math.max(1, cav.spanH);
        const symmetryPenalty = asymX * 95 + asymY * 72;
        const centralityPenalty = (cand.dTarget / clusterRadius) * 185;
        // Prefer crisp horizontal reading unless tilt gives a substantial clearance gain
        const tiltBias = deg === 0 ? 18 : 0;

        const score = insideScore + cavityScore + tiltBias - symmetryPenalty - centralityPenalty - obstaclePenalty;
        if (score > best.score) {
          best = { x: cand.x, y: cand.y, angleDeg: deg, cavity: cav, score, rect: candRect };
        }
      }
    }

    if (best.rect) placedLabelRects.push(best.rect);

    const inscribedW = Math.max(88, Math.min(best.cavity.balancedHalfW * 2, best.cavity.spanW * 0.92));
    const inscribedH = Math.max(52, Math.min(best.cavity.balancedHalfH * 2, best.cavity.spanH * 0.92));
    const fontSize = n <= 1 ? 16 : n === 2 ? 19 : n === 3 ? 22 : Math.min(26, Math.round(20 + Math.sqrt(n) * 2.2));
    const baseMaxUnits = n <= 1 ? 6.8 : n === 2 ? 8.6 : n === 3 ? 9.6 : 10.8;
    const cavityMaxUnits = inscribedW / Math.max(12, fontSize * 0.94);
    const maxUnitsPerLine = Number(
      Math.max(5.4, Math.min(baseMaxUnits + 1.2, Math.max(baseMaxUnits * 0.85, cavityMaxUnits))).toFixed(1),
    );

    const bestAsymX = Math.abs(best.cavity.right - best.cavity.left) / Math.max(1, best.cavity.spanW);
    const bestAsymY = Math.abs(best.cavity.down - best.cavity.up) / Math.max(1, best.cavity.spanH);
    const relOffset = Math.hypot(best.x - targetX, best.y - targetY) / clusterRadius;
    const centeringScore = Number(
      Math.max(0, Math.min(1, 1 - bestAsymX * 0.45 - bestAsymY * 0.25 - Math.min(1, relOffset) * 0.45)).toFixed(3),
    );

    const geom = {
      junId: jid,
      isChain: taskList.length > 1,
      cellCount: shapes.length,
      cx: best.x,
      cy: best.y,
      visualCenter: { x: best.x, y: best.y },
      centroid: { x: areaCx, y: areaCy },
      bboxCenter: { x: bboxCx, y: bboxCy },
      cavity: best.cavity,
      compactness,
      centeringScore,
      angleDeg: best.angleDeg,
      fontSize,
      maxUnitsPerLine,
      inscribedW,
      inscribedH,
      bounds: { minX, maxX, minY, maxY, width: Math.max(80, maxX - minX), height: Math.max(80, maxY - minY) },
    };
    geomByJun.set(jid, geom);

    const { counts, dominantState } = computeJunLifecycleStats(taskList);
    result.set(jid, {
      ...geom,
      chainId: taskList.find((t) => t.chainId)?.chainId || "",
      provinceId: taskList[0].provinceId,
      tasks: taskList,
      counts,
      dominantState,
    });
  }

  junAreaGeomCache.set(layout, { sig, geomByJun });
  return result;
}

/**
 * Compute non-overlapping exterior fog anchors for every Province Banner (州印铭牌).
 * Prefers classic top-center above each province when that space is open fog, and automatically
 * moves interior-bordering provinces (e.g. southern states) to their cleanest exterior coastline
 * so banners never cover neighboring provinces' territory or requirement labels at any zoom level.
 */
export function computeProvinceBannerAnchors(layout, provinces = []) {
  const out = new Map();
  if (!layout?.coords || !layout?.borders?.byProv || !provinces?.length) return out;

  let sig = `${layout.coords.size}`;
  for (let i = 0; i < provinces.length; i++) {
    const p = provinces[i];
    sig += `|${p.id}:${p.name}`;
  }
  const cached = bannerAnchorCache.get(layout);
  if (cached && cached.sig === sig) {
    return new Map(cached.out);
  }

  const allOccupied = [...layout.coords.values()];
  const byProv = layout.borders.byProv;

  // Order northernmost provinces first so upper states naturally claim top-center first.
  const ordered = [...provinces]
    .filter((p) => byProv.get(p.id)?.xs?.length)
    .sort(
      (a, b) =>
        (byProv.get(a.id)?.topY ?? 0) - (byProv.get(b.id)?.topY ?? 0) ||
        String(a.id).localeCompare(String(b.id)),
    );

  const placedRects = [];
  // Evaluate clearance at a zoomed-out reference scale (0.62) so banners never collide even in overview mode.
  const refScale = bannerCounterScale(0.62);

  for (const prov of ordered) {
    const pb = byProv.get(prov.id);
    const provShapes = allOccupied
      .filter((s) => s.provinceId === prov.id)
      .sort((a, b) => String(a.key).localeCompare(String(b.key)));
    if (!provShapes.length) continue;

    const avgX = pb.xs.reduce((sum, v) => sum + v, 0) / pb.xs.length;
    const avgY = pb.ys.reduce((sum, v) => sum + v, 0) / pb.ys.length;
    let provMinX = Infinity;
    let provMaxX = -Infinity;
    for (const s of provShapes) {
      const b = shapeBounds(s);
      if (b.minX < provMinX) provMinX = b.minX;
      if (b.maxX > provMaxX) provMaxX = b.maxX;
    }
    const bboxCenterX = Number.isFinite(provMinX) && Number.isFinite(provMaxX) ? (provMinX + provMaxX) * 0.5 : avgX;
    const topCenterX = avgX * 0.45 + bboxCenterX * 0.55;
    const labelText = prov.name.length > 9 ? prov.name.slice(0, 8) + "…州" : `${prov.name}州`;
    const bw = Math.max(126, Math.min(200, labelText.length * 12.5 + 48));
    const bh = 30;

    // Candidate 1: classic top-center above the northern coastline (centered over province silhouette)
    const candidates = [{ x: topCenterX, y: pb.topY, ox: 0, oy: -24, prefBonus: 58 }];

    // Candidate 2+: outward normals along every fog-facing coastline edge of this province
    for (const s of provShapes) {
      for (const edge of s.edges || []) {
        if (edge.neighborKey && layout.occupied?.has(edge.neighborKey)) continue;
        const mx = (edge.pA.x + edge.pB.x) * 0.5;
        const my = (edge.pA.y + edge.pB.y) * 0.5;
        const ex = edge.pB.x - edge.pA.x;
        const ey = edge.pB.y - edge.pA.y;
        const len = Math.hypot(ex, ey);
        if (len < 16) continue;
        // Pick the normal pointing outward from the cell center
        let nx = -ey / len;
        let ny = ex / len;
        if (nx * (mx - s.cx) + ny * (my - s.cy) < 0) {
          nx = -nx;
          ny = -ny;
        }
        // Only consider edges genuinely opening into empty fog
        if (pointInShapes(mx + nx * 18, my + ny * 18, allOccupied)) continue;
        const ox = nx * (bw * 0.44 + 14);
        const oy = ny * (bh * 0.6 + 14);
        // Slightly prefer upper/outer coasts centered over the province
        const northBias = (avgY - my) * 0.08 - Math.abs(mx - topCenterX) * 0.03;
        candidates.push({ x: mx, y: my, ox, oy, prefBonus: northBias });
      }
    }

    let best = { x: topCenterX, y: pb.topY, ox: 0, oy: -24, score: -Infinity, rect: null };

    for (const c of candidates) {
      let score = c.prefBonus;
      let worstRect = null;
      // Check both normal (1.0) and zoomed-out (refScale) sizes so banner stays clear across zoom levels
      for (const sc of [1, refScale]) {
        const cx = c.x + c.ox * sc;
        const cy = c.y + c.oy * sc;
        const hw = (bw * 0.52) * sc;
        const hh = (bh * 0.56) * sc;
        const rect = { minX: cx - hw, maxX: cx + hw, minY: cy - hh, maxY: cy + hh };
        if (sc === refScale) worstRect = rect;

        // Check 6 perimeter + center points of the banner pill against ALL occupied territories
        const pts = [
          [cx, cy],
          [cx - hw * 0.9, cy],
          [cx + hw * 0.9, cy],
          [cx - hw * 0.75, cy - hh * 0.8],
          [cx + hw * 0.75, cy - hh * 0.8],
          [cx, cy + hh * 0.85],
        ];
        for (const [px, py] of pts) {
          if (pointInShapes(px, py, allOccupied)) {
            score -= sc === 1 ? 320 : 190;
          }
        }
        for (const other of placedRects) {
          const ov = rectOverlapArea(rect, other);
          if (ov > 0) score -= 280 + ov * 0.08;
        }
      }

      if (score > best.score) {
        best = { x: c.x, y: c.y, ox: c.ox, oy: c.oy, score, rect: worstRect };
      }
    }

    if (best.rect) placedRects.push(best.rect);
    out.set(prov.id, {
      x: best.x,
      y: best.y,
      ox: Number(best.ox.toFixed(1)),
      oy: Number(best.oy.toFixed(1)),
      bw,
      labelText,
    });
  }

  bannerAnchorCache.set(layout, { sig, out: new Map(out) });
  return out;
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
function buildJointSegments(h, reverse = false) {
  const c = 0.5;
  const w = 0.105;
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
  return segments;
}

function sampleJointTemplate(h, reverse = false) {
  const segments = buildJointSegments(h, reverse);
  const pts = [[segments[0][0][0], segments[0][0][1]]];
  for (const [p0, p1, p2, p3] of segments) {
    for (let step = 1; step <= 4; step++) {
      const t = step * 0.25;
      const mt = 1 - t;
      const mt2 = mt * mt;
      const t2 = t * t;
      const b0 = mt2 * mt;
      const b1 = 3 * mt2 * t;
      const b2 = 3 * mt * t2;
      const b3 = t2 * t;
      pts.push([
        b0 * p0[0] + b1 * p1[0] + b2 * p2[0] + b3 * p3[0],
        b0 * p0[1] + b1 * p1[1] + b2 * p2[1] + b3 * p3[1],
      ]);
    }
  }
  pts.push([reverse ? 0 : 1, 0]);
  return pts;
}

const JOINT_SAMPLES = {
  posFwd: sampleJointTemplate(0.175, false),
  negFwd: sampleJointTemplate(-0.175, false),
  posRev: sampleJointTemplate(0.175, true),
  negRev: sampleJointTemplate(-0.175, true),
};

function appendJointPoints(out, x, y, vertical, seedOffset, reverse = false) {
  const neg = hash2(`joint:${x}:${y}:${vertical}:3`, seedOffset) < 0.5;
  const tpl = reverse
    ? neg
      ? JOINT_SAMPLES.negRev
      : JOINT_SAMPLES.posRev
    : neg
      ? JOINT_SAMPLES.negFwd
      : JOINT_SAMPLES.posFwd;
  for (let i = 0; i < tpl.length; i++) {
    const u = tpl[i][0];
    const v = tpl[i][1];
    out.push({
      x: (x + (vertical ? v : u)) * SQUARE_SIZE,
      y: (y + (vertical ? u : v)) * SQUARE_SIZE,
    });
  }
}

function buildPiecePolygon(x, y, seedOffset) {
  const poly = [];
  appendJointPoints(poly, x, y, false, seedOffset, false);
  appendJointPoints(poly, x + 1, y, true, seedOffset, false);
  appendJointPoints(poly, x, y + 1, false, seedOffset, true);
  appendJointPoints(poly, x, y, true, seedOffset, true);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    poly,
    minX,
    maxX,
    minY,
    maxY,
    cx: (x + 0.5) * SQUARE_SIZE,
    cy: (y + 0.5) * SQUARE_SIZE,
  };
}

function segmentsProperlyIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  if (Math.max(ax, bx) < Math.min(cx, dx) || Math.max(cx, dx) < Math.min(ax, bx)) return false;
  if (Math.max(ay, by) < Math.min(cy, dy) || Math.max(cy, dy) < Math.min(ay, by)) return false;
  const o1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const o2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  if ((o1 >= 0 && o2 >= 0) || (o1 <= 0 && o2 <= 0)) return false;
  const o3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const o4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return (o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0);
}

function polygonsOverlap(cell, piece) {
  const ix0 = Math.max(cell.l, piece.minX);
  const ix1 = Math.min(cell.r, piece.maxX);
  if (ix1 - ix0 < 1) return false;
  const iy0 = Math.max(cell.t, piece.minY);
  const iy1 = Math.min(cell.b, piece.maxY);
  if (iy1 - iy0 < 1) return false;

  const cPoly = cell.poly;
  const pPoly = piece.poly;

  // Fast path 1: center-point probes resolve most interior overlaps in O(V)
  if (
    piece.cx >= cell.l &&
    piece.cx <= cell.r &&
    piece.cy >= cell.t &&
    piece.cy <= cell.b &&
    pointInPolygon(piece.cx, piece.cy, cPoly)
  ) {
    return true;
  }
  if (
    cell.cx >= piece.minX &&
    cell.cx <= piece.maxX &&
    cell.cy >= piece.minY &&
    cell.cy <= piece.maxY &&
    pointInPolygon(cell.cx, cell.cy, pPoly)
  ) {
    return true;
  }

  // Fast path 2: 3x3 stratified point sampling inside the AABB intersection region
  const spanX = ix1 - ix0;
  const spanY = iy1 - iy0;
  for (let gy = 0; gy < 3; gy++) {
    const sy = iy0 + (spanY * (gy + 0.5)) / 3;
    for (let gx = 0; gx < 3; gx++) {
      const sx = ix0 + (spanX * (gx + 0.5)) / 3;
      if (pointInPolygon(sx, sy, cPoly) && pointInPolygon(sx, sy, pPoly)) return true;
    }
  }

  // Exact fallback 1: any vertex of one polygon strictly inside the other (filtered to overlap AABB)
  for (let i = 0; i < cPoly.length; i++) {
    const v = cPoly[i];
    if (v.x >= ix0 && v.x <= ix1 && v.y >= iy0 && v.y <= iy1 && pointInPolygon(v.x, v.y, pPoly)) {
      return true;
    }
  }
  for (let i = 0; i < pPoly.length; i++) {
    const v = pPoly[i];
    if (v.x >= ix0 && v.x <= ix1 && v.y >= iy0 && v.y <= iy1 && pointInPolygon(v.x, v.y, cPoly)) {
      return true;
    }
  }

  // Exact fallback 2: proper boundary edge crossings inside the overlap AABB
  const cEdges = [];
  for (let i = 0, n = cPoly.length; i < n; i++) {
    const a = cPoly[i];
    const b = cPoly[(i + 1) % n];
    if (Math.max(a.x, b.x) < ix0 || Math.min(a.x, b.x) > ix1 || Math.max(a.y, b.y) < iy0 || Math.min(a.y, b.y) > iy1) {
      continue;
    }
    cEdges.push(a.x, a.y, b.x, b.y);
  }
  if (!cEdges.length) return false;

  for (let i = 0, n = pPoly.length; i < n; i++) {
    const c = pPoly[i];
    const d = pPoly[(i + 1) % n];
    if (Math.max(c.x, d.x) < ix0 || Math.min(c.x, d.x) > ix1 || Math.max(c.y, d.y) < iy0 || Math.min(c.y, d.y) > iy1) {
      continue;
    }
    for (let j = 0; j < cEdges.length; j += 4) {
      if (segmentsProperlyIntersect(cEdges[j], cEdges[j + 1], cEdges[j + 2], cEdges[j + 3], c.x, c.y, d.x, d.y)) {
        return true;
      }
    }
  }
  return false;
}

const JOINT_SEGMENTS = {
  posFwd: buildJointSegments(0.175, false),
  negFwd: buildJointSegments(-0.175, false),
  posRev: buildJointSegments(0.175, true),
  negRev: buildJointSegments(-0.175, true),
};
const JOINT_CACHE_MAX = 4096;
const jointStrCache = new Map();

export function joint(x, y, vertical, seedOffset = 29, reverse = false) {
  const ck = `${seedOffset}|${x}|${y}|${vertical ? 1 : 0}|${reverse ? 1 : 0}`;
  const hit = jointStrCache.get(ck);
  if (hit !== undefined) return hit;

  const neg = hash2(`joint:${x}:${y}:${vertical}:3`, seedOffset) < 0.5;
  const segments = reverse
    ? neg
      ? JOINT_SEGMENTS.negRev
      : JOINT_SEGMENTS.posRev
    : neg
      ? JOINT_SEGMENTS.negFwd
      : JOINT_SEGMENTS.posFwd;
  const pt = (u, v) =>
    `${((x + (vertical ? v : u)) * SQUARE_SIZE).toFixed(2)} ${((y + (vertical ? u : v)) * SQUARE_SIZE).toFixed(2)}`;
  const s0 = segments[0];
  const s1 = segments[1];
  const s2 = segments[2];
  const res =
    `L${pt(s0[0][0], s0[0][1])}` +
    `C${pt(s0[1][0], s0[1][1])} ${pt(s0[2][0], s0[2][1])} ${pt(s0[3][0], s0[3][1])}` +
    `C${pt(s1[1][0], s1[1][1])} ${pt(s1[2][0], s1[2][1])} ${pt(s1[3][0], s1[3][1])}` +
    `C${pt(s2[1][0], s2[1][1])} ${pt(s2[2][0], s2[2][1])} ${pt(s2[3][0], s2[3][1])}` +
    `L${pt(reverse ? 0 : 1, 0)}`;
  if (jointStrCache.size >= JOINT_CACHE_MAX) jointStrCache.clear();
  jointStrCache.set(ck, res);
  return res;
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

/** Compute jigsaw pieces overlapping occupied shapes using pure 2D polygon geometry (no Canvas/GPU readback). */
export function indexJigsawCoverage(shapesByTaskId, seedOffset = 29) {
  if (!shapesByTaskId || typeof shapesByTaskId.entries !== "function") return [];
  const cells = [];
  let minAllX = Infinity;
  let maxAllX = -Infinity;
  let minAllY = Infinity;
  let maxAllY = -Infinity;
  for (const [id, s] of shapesByTaskId.entries()) {
    const poly = shapePolygon(s);
    if (!poly) continue;
    const b = shapeBounds(s);
    if (!Number.isFinite(b.minX) || !Number.isFinite(b.maxX)) continue;
    if (b.minX < minAllX) minAllX = b.minX;
    if (b.maxX > maxAllX) maxAllX = b.maxX;
    if (b.minY < minAllY) minAllY = b.minY;
    if (b.maxY > maxAllY) maxAllY = b.maxY;
    cells.push({
      id,
      poly,
      cx: Number.isFinite(s.cx) ? s.cx : (b.minX + b.maxX) * 0.5,
      cy: Number.isFinite(s.cy) ? s.cy : (b.minY + b.maxY) * 0.5,
      l: b.minX,
      r: b.maxX,
      t: b.minY,
      b: b.maxY,
    });
  }
  if (!cells.length) return [];

  const pad = Math.ceil(SQUARE_SIZE * 0.24);
  const left = Math.floor((minAllX - pad) / SQUARE_SIZE);
  const right = Math.floor((maxAllX + pad) / SQUARE_SIZE);
  const top = Math.floor((minAllY - pad) / SQUARE_SIZE);
  const bottom = Math.floor((maxAllY + pad) / SQUARE_SIZE);
  const cols = right - left + 1;
  const rows = bottom - top + 1;
  const grid = new Array(cols * rows);

  // Bin cells into overlapped jigsaw squares once (O(N) instead of O(grid * N))
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const gx0 = Math.max(left, Math.floor((c.l - pad) / SQUARE_SIZE));
    const gx1 = Math.min(right, Math.floor((c.r + pad) / SQUARE_SIZE));
    const gy0 = Math.max(top, Math.floor((c.t - pad) / SQUARE_SIZE));
    const gy1 = Math.min(bottom, Math.floor((c.b + pad) / SQUARE_SIZE));
    for (let gy = gy0; gy <= gy1; gy++) {
      const py0 = gy * SQUARE_SIZE - pad;
      const py1 = (gy + 1) * SQUARE_SIZE + pad;
      if (!(c.b > py0 && c.t < py1)) continue;
      const rowOff = (gy - top) * cols;
      for (let gx = gx0; gx <= gx1; gx++) {
        const px0 = gx * SQUARE_SIZE - pad;
        const px1 = (gx + 1) * SQUARE_SIZE + pad;
        if (!(c.r > px0 && c.l < px1)) continue;
        const idx = rowOff + (gx - left);
        let bucket = grid[idx];
        if (!bucket) {
          bucket = [];
          grid[idx] = bucket;
        }
        bucket.push(c);
      }
    }
  }

  const pieces = [];
  for (let y = top; y <= bottom; y++) {
    const rowOff = (y - top) * cols;
    for (let x = left; x <= right; x++) {
      const candidates = grid[rowOff + (x - left)];
      if (!candidates) continue;

      const piece = buildPiecePolygon(x, y, seedOffset);
      const owners = [];
      for (let i = 0; i < candidates.length; i++) {
        if (polygonsOverlap(candidates[i], piece)) owners.push(candidates[i].id);
      }
      if (owners.length) {
        pieces.push({ x, y, d: pieceOutline(x, y, seedOffset), owners, key: `${x}:${y}` });
      }
    }
  }
  return pieces;
}
