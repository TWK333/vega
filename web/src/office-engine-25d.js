// Pure Canvas 2D HiDPI Real-Time 2.5D Isometric Vector Modern Office Engine for Vega (「一群一户」).
// Zero WebGL, zero external dependencies, 100% `OfficeEngineAPI` compliant.
//
// Extreme-60fps Zero-GC Rendering Architecture (< 3ms/frame with 20 citizens):
//   - Pre-baked 2x HiDPI Offscreen Static Floor & Plinth Cache (`floorCache`): 1 `drawImage` per frame for
//     cutaway plinth, ~288 oak floorboards w/ woodgrain highlights, terrazzo zone, tatami/stone room floor,
//     woven fringed rug, and wall contact AO shadows.
//   - Pre-baked 2x HiDPI Offscreen Curtain Wall Frame Cache (`wallFrameCache`): 1 `drawImage` per frame for
//     glass reflection bands, baseboard knee wall, plaster piers, graphite mullions, transom rails & framed art.
//   - Pre-baked 2x HiDPI Offscreen Vector Furniture & Plant Sprite Caches (`spriteCache`): desks (keyboard,
//     mouse pad, sticky notes, mug, lamp, monitor), espresso credenza (bean grinder, gooseneck kettle, shelf),
//     terrazzo island (dual-group machine, croissant tray, pastry cloche), sofa (throw blanket & cushions),
//     coffee table, poufs, chairs, stools, trophy shelf, whiteboard stand, segmented glass walls & plants.
//   - ZERO per-frame `ctx.shadowBlur` and ZERO per-frame `createLinearGradient` / `createRadialGradient`!
//     All glows, pendant light cones, sunbeams, vignettes & sky/backdrop strips use pre-baked offscreen stamps.
//   - Pre-allocated zero-GC entity pool + in-place insertion sort + flat Int32Array topological AABB sort
//     + fixed Float32Array steam / dust / weather / confetti / fireworks particle pools; DPR capped <= 2.

import {
  OFFICE_FLOOR_BOUNDS,
  OFFICE_THEMES,
  OFFICE_ZONE_LABELS,
  floorGridToIso,
  generateOfficeLayout,
  getInteractiveZoneAt,
  isoToFloorGrid,
  officeActionToBuildingAction,
} from "../../shared/office-layout";
import {
  TOWN_RESIDENTS,
  pickResidentLine as defaultPickResidentLine,
} from "../../shared/town-residents";
import { resolveTownAvatar as defaultResolveTownAvatar } from "./chibi-locomotion.js";
import { createAnchorReservationRegistry, createTownPathfinder } from "./town-pathfinding.js";
import { createMapCamera } from "./use-map-camera.js";

// ============================================================================
// Constants & Isometric Projection Parameters (18 × 12 Iso Space)
// ============================================================================

const ISO_COLS = 18;
const ISO_ROWS = 12;
const TILE_W = 68;
const TILE_H = 34;
const ELEV = 36;
const WALL_H = 3.85;
const PLINTH_H = 0.68;
const CACHE_SCALE = 2; // Crisp 2x HiDPI pre-baked vector sprites & architectural layers

const DAY_CYCLE_DEFAULT_MS = 86_400_000; // Real-world 24h wall-clock cycle default
const NPC_BASE_WALK_SPEED = 42;
const NPC_RUN_SPEED = 70;
const VIEWPORT_DEBOUNCE_MS = 2000;

const MAX_PARTICLES = 320;
const PARTICLE_STRIDE = 8; // x, y, vx, vy, life, maxLife, size, kindColor
const MAX_STEAM = 32;
const STEAM_STRIDE = 8; // ix, iy, iz, life, maxLife, sway, amp, r
const DUST_COUNT = 36;
const DUST_STRIDE = 7; // ix, iy, iz, vx, vy, phase, size
const MAX_EXT_WEATHER = 128; // Shared zero-GC pool for NW (0..63) & NE (64..127) exterior vistas
const EXT_WEATHER_STRIDE = 7; // u, v, speedU, speedV, size, phase, variant

const TEXT_WIDTH_CACHE_MAX = 512;
const BUBBLE_WRAP_CACHE_MAX = 256;

const MAX_ENTITIES = 160;
const MAX_TOPO_EDGES = 6400;

const PK_PETAL = 2;
const PK_LEAF = 3;
const PK_SNOW = 4;
const PK_FOG = 5;
const PK_CONFETTI_0 = 10;

// Exact 13 locked `TownWeatherId` values (defined inline per contract #89)
const SUPPORTED_WEATHERS = Object.freeze([
  "sparkle_sun",
  "sun",
  "partly_cloudy",
  "breeze",
  "cloudy",
  "overcast_mist",
  "drizzle",
  "rain",
  "thunder",
  "snow",
  "sakura_wind",
  "rainbow_clear",
  "storm_fog",
]);
const SUPPORTED_WEATHER_SET = new Set(SUPPORTED_WEATHERS);

function normalizeWeatherId(raw, fallback = "sun") {
  return typeof raw === "string" && SUPPORTED_WEATHER_SET.has(raw) ? raw : fallback;
}

// Entity render kinds for zero-closure dispatch
const EK_DESK = 1;
const EK_SWIVEL_CHAIR = 2;
const EK_GLASS_SEG = 3;
const EK_SPRINT_BOARD = 4;
const EK_CONF_TABLE = 5;
const EK_MEET_CHAIR = 6;
const EK_WHITEBOARD = 7;
const EK_TROPHY_SHELF = 8;
const EK_CREDENZA = 9;
const EK_ISLAND = 10;
const EK_BAR_STOOL = 11;
const EK_BISTRO_TABLE = 12;
const EK_SOFA = 13;
const EK_COFFEE_TABLE = 14;
const EK_POUF = 15;
const EK_FLOOR_LAMP = 16;
const EK_PLANT = 17;
const EK_ACTOR = 18;

const CONFETTI_COLORS = Object.freeze([
  "#f59e0b",
  "#3b82f6",
  "#ec4899",
  "#10b981",
  "#a855f7",
  "#fde047",
]);

const SKIN_HEX = Object.freeze({
  fair: "#fae2cf",
  peach: "#f5d5be",
  warm: "#ebc29e",
  tan: "#d59e72",
  deep: "#ad7450",
});

const POT_HEX = Object.freeze({
  terracotta: { top: "#d0815b", left: "#be6f4a", right: "#a25a39" },
  ceramic_cream: { top: "#f0eae0", left: "#ded6c9", right: "#c8bfb0" },
  ceramic_sage: { top: "#8da78f", left: "#79937b", right: "#637b66" },
  matte_stone: { top: "#cfc9c0", left: "#bbb4aa", right: "#a49d93" },
});

const ROLE_FALLBACK_SPEC = Object.freeze({
  coder:        { skin: "peach", hairStyle: "spiky",     hairColor: "#24283b", eyeStyle: "glasses",     coat: "hoodie",    hatKind: "",           legs: "pants"  },
  doctor:       { skin: "fair",  hairStyle: "ponytail",  hairColor: "#5c3627", eyeStyle: "",            coat: "labcoat",   hatKind: "nurse",      legs: "skirt", torsoDetail: "stethoscope" },
  chef:         { skin: "warm",  hairStyle: "short",     hairColor: "#36221a", eyeStyle: "",            coat: "chef",      hatKind: "chef",       legs: "pants", beardKind: "mustache" },
  artist:       { skin: "fair",  hairStyle: "wavy",      hairColor: "#9c3c2e", eyeStyle: "",            coat: "apron",     hatKind: "beret",      legs: "skirt"  },
  scientist:    { skin: "peach", hairStyle: "fluffy",    hairColor: "#483c6b", eyeStyle: "",            coat: "labcoat",   hatKind: "goggles",    legs: "pants"  },
  astronaut:    { skin: "warm",  hairStyle: "short",     hairColor: "#2d3748", eyeStyle: "",            coat: "spacesuit", hatKind: "astronaut",  legs: "pants"  },
  barista:      { skin: "peach", hairStyle: "bun",       hairColor: "#543224", eyeStyle: "",            coat: "cafe",      hatKind: "barista",    legs: "skirt"  },
  detective:    { skin: "peach", hairStyle: "sidepart",  hairColor: "#422e23", eyeStyle: "",            coat: "trench",    hatKind: "detective",  legs: "pants"  },
  musician:     { skin: "fair",  hairStyle: "twintails", hairColor: "#7c2d6e", eyeStyle: "",            coat: "jacket",    hatKind: "headphones", legs: "skirt"  },
  firefighter:  { skin: "warm",  hairStyle: "spiky",     hairColor: "#2b211c", eyeStyle: "",            coat: "fire",      hatKind: "fire",       legs: "pants"  },
  teacher:      { skin: "warm",  hairStyle: "bun",       hairColor: "#543425", eyeStyle: "goldglasses", coat: "vest",      hatKind: "",           legs: "skirt"  },
  gardener:     { skin: "tan",   hairStyle: "fluffy",    hairColor: "#5e3d24", eyeStyle: "",            coat: "overalls",  hatKind: "straw",      legs: "pants", beardKind: "beard" },
  photographer: { skin: "peach", hairStyle: "bob",       hairColor: "#25263d", eyeStyle: "",            coat: "jacket",    hatKind: "beret",      legs: "pants"  },
  courier:      { skin: "warm",  hairStyle: "spiky",     hairColor: "#2e221b", eyeStyle: "",            coat: "jacket",    hatKind: "courier",    legs: "pants"  },
  wizard:       { skin: "fair",  hairStyle: "wavy",      hairColor: "#5e4394", eyeStyle: "",            coat: "robe",      hatKind: "wizard",     legs: "skirt"  },
  athlete:      { skin: "deep",  hairStyle: "spiky",     hairColor: "#1d1a26", eyeStyle: "",            coat: "jersey",    hatKind: "headband",   legs: "shorts" },
  pilot:        { skin: "peach", hairStyle: "ponytail",  hairColor: "#38251e", eyeStyle: "shades",      coat: "pilot",     hatKind: "pilot",      legs: "pants"  },
  mechanic:     { skin: "tan",   hairStyle: "short",     hairColor: "#2d231e", eyeStyle: "",            coat: "overalls",  hatKind: "hardhat",    legs: "pants"  },
  baker:        { skin: "fair",  hairStyle: "twintails", hairColor: "#9c4d2e", eyeStyle: "",            coat: "apron",     hatKind: "bow",        legs: "skirt"  },
  ninja:        { skin: "peach", hairStyle: "spiky",     hairColor: "#1d1a2e", eyeStyle: "",            coat: "ninja",     hatKind: "ninja",      legs: "pants"  },
});

const ACTIVITY_LABELS_OFFICE = Object.freeze({
  idle: "正在工作室小憩",
  stroll: "在工作室走动活动",
  work_desk: "工位专注推进中",
  sit_coffee: "在茶水间喝手冲咖啡",
  nap: "在休息区沙发小憩",
  sleeping_mode: "静音休息模式",
  carry_depart: "正前往目标工位",
  alert_help: "等待你的协助确认",
  cheer_deliver: "任务完成，开心庆祝中",
  chat_pair: "和同事轻松聊天中",
  inspect_board: "在任务看板查看进度",
  read_memory: "在白板前梳理思路",
  talking_to_player: "正专注与你私聊",
});

// Modern studio resident display names locked per contract #89
const MODERN_RESIDENT_META = Object.freeze({
  "resident:tavern_keeper": {
    name: "驻店咖啡师·老麦",
    shortName: "老麦",
    title: "茶水间驻店咖啡师",
  },
  "resident:guild_maid": {
    name: "行政·星璃",
    shortName: "星璃",
    title: "工作室行政专员",
  },
  "resident:postman": {
    name: "内勤·阿羽",
    shortName: "阿羽",
    title: "工作室行政内勤",
  },
});

const OFFICE_FALLBACK_LINES = Object.freeze({
  greeting: [
    "早呀，刚磨好一壶耶加雪菲，要来一杯吗？",
    "今天窗外光线不错，干活心情都跟着敞亮了。",
    "上午好！楼下那只橘猫今天又在花坛晒太阳。",
  ],
  rain: [
    "外面下雨了，刚好泡杯热美式慢慢听雨。",
    "雨天最适合在茶水间聊聊天，出门记得带伞呀。",
    "窗上的雨线真治愈，中午要不要一起点热汤面？",
  ],
  morning_paper: [
    "今日工作室简报整理好啦，有空可以翻翻看。",
    "昨天的项目进展刚归档完，茶水间还温着热茶。",
  ],
  idle: [
    "中午纠结吃轻食沙拉还是番茄牛腩面……",
    "昨晚夜跑五公里，今天感觉精神满满！",
    "周末打算去公园晒晒太阳，顺便撸撸猫。",
    "冰拿铁还是热燕麦拿铁，每天下午的固定难题。",
    "刚给窗台绿植浇了水，新叶子冒出来好几片。",
  ],
});

function pickOfficeFallbackLine(category, seed = 0) {
  const pool = OFFICE_FALLBACK_LINES[category] || OFFICE_FALLBACK_LINES.idle;
  const idx = Math.abs(Math.trunc(seed)) % pool.length;
  return pool[idx];
}

// Locked 5-phase real-world boundaries per contract #89:
// 05:30-08:29 dawn, 08:30-16:59 day, 17:00-19:29 dusk, 19:30-21:29 evening, 21:30-05:29 night
function dayPhaseForOfficeHour(townHour) {
  const h = ((Number(townHour) || 0) % 24 + 24) % 24;
  if (h >= 5.5 && h < 8.5) return "dawn";
  if (h >= 8.5 && h < 17.0) return "day";
  if (h >= 17.0 && h < 19.5) return "dusk";
  if (h >= 19.5 && h < 21.5) return "evening";
  return "night";
}

// ============================================================================
// Pure Math, Color & Offscreen Canvas Helpers
// ============================================================================

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function nowMsSafe() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function hashStr(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function prefersReducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isAppInkDark() {
  if (typeof document === "undefined") return false;
  return document.documentElement?.dataset?.theme === "ink-dark";
}

function createOffscreenCanvas(w, h) {
  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.ceil(w));
    c.height = Math.max(1, Math.ceil(h));
    const g = c.getContext?.("2d");
    if (g) return { canvas: c, ctx: g };
  }
  return null;
}

const rgbArrCache = new Map();
function hexToRgbArr(hex, fallback = [235, 228, 215]) {
  if (typeof hex !== "string" || !/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  let cached = rgbArrCache.get(hex);
  if (cached) return cached;
  const n = parseInt(hex.slice(1), 16);
  cached = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  rgbArrCache.set(hex, cached);
  return cached;
}

function rgbStr(arr, alpha) {
  const r = clamp(Math.round(arr[0]), 0, 255);
  const g = clamp(Math.round(arr[1]), 0, 255);
  const b = clamp(Math.round(arr[2]), 0, 255);
  if (alpha === undefined) return `rgb(${r},${g},${b})`;
  return `rgba(${r},${g},${b},${clamp(alpha, 0, 1).toFixed(3)})`;
}

function hexAlpha(hex, alpha) {
  return rgbStr(hexToRgbArr(hex), alpha);
}

const shadeCache = new Map();
function shadeHex(hex, amount) {
  const key = `${hex}|${amount}`;
  let cached = shadeCache.get(key);
  if (cached) return cached;
  const arr = hexToRgbArr(hex, [140, 140, 150]);
  const target = amount < 0 ? 0 : 255;
  const k = Math.abs(amount);
  const r = clamp(Math.round(arr[0] + (target - arr[0]) * k), 0, 255);
  const g = clamp(Math.round(arr[1] + (target - arr[1]) * k), 0, 255);
  const b = clamp(Math.round(arr[2] + (target - arr[2]) * k), 0, 255);
  cached = "#" + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  shadeCache.set(key, cached);
  return cached;
}

function mixRgb(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function mixRgbInPlace(dst, a, b, t) {
  dst[0] = a[0] + (b[0] - a[0]) * t;
  dst[1] = a[1] + (b[1] - a[1]) * t;
  dst[2] = a[2] + (b[2] - a[2]) * t;
  return dst;
}

function lerpRgbInPlace(dst, target, t) {
  dst[0] = lerp(dst[0], target[0], t);
  dst[1] = lerp(dst[1], target[1], t);
  dst[2] = lerp(dst[2], target[2], t);
}

// Smooth 2xH vertical gradient strip painter — ZERO `createLinearGradient` calls inside RAF!
function paintVerticalStrip2(strip, topRgb, botRgb) {
  const g = strip.ctx;
  const h = strip.canvas.height;
  const denom = Math.max(1, h - 1);
  for (let y = 0; y < h; y++) {
    const t = y / denom;
    const r = clamp(Math.round(topRgb[0] + (botRgb[0] - topRgb[0]) * t), 0, 255);
    const gr = clamp(Math.round(topRgb[1] + (botRgb[1] - topRgb[1]) * t), 0, 255);
    const b = clamp(Math.round(topRgb[2] + (botRgb[2] - topRgb[2]) * t), 0, 255);
    g.fillStyle = `rgb(${r},${gr},${b})`;
    g.fillRect(0, y, 2, 1);
  }
}

function paintVerticalStrip3(strip, topRgb, midRgb, botRgb, midStop = 0.55) {
  const g = strip.ctx;
  const h = strip.canvas.height;
  const denom = Math.max(1, h - 1);
  for (let y = 0; y < h; y++) {
    const u = y / denom;
    let r, gr, b;
    if (u <= midStop) {
      const t = u / midStop;
      r = topRgb[0] + (midRgb[0] - topRgb[0]) * t;
      gr = topRgb[1] + (midRgb[1] - topRgb[1]) * t;
      b = topRgb[2] + (midRgb[2] - topRgb[2]) * t;
    } else {
      const t = (u - midStop) / (1 - midStop);
      r = midRgb[0] + (botRgb[0] - midRgb[0]) * t;
      gr = midRgb[1] + (botRgb[1] - midRgb[1]) * t;
      b = midRgb[2] + (botRgb[2] - midRgb[2]) * t;
    }
    g.fillStyle = `rgb(${clamp(Math.round(r), 0, 255)},${clamp(Math.round(gr), 0, 255)},${clamp(Math.round(b), 0, 255)})`;
    g.fillRect(0, y, 2, 1);
  }
}

function normalizeResidentMode(mode, showFlag) {
  if (mode === "auto" || mode === "all" || mode === "off") return mode;
  if (showFlag === false) return "off";
  return "auto";
}

function isRealTaskUrgent(data, fallbackTask = null, fallbackPriority = "autonomous") {
  const task = data?.task !== undefined ? data.task : fallbackTask;
  const priority = data?.priority ?? fallbackPriority;
  if (task && (task.needsAttention || task.status === "waiting" || task.status === "approval")) return true;
  if (priority === "task_attention") return true;
  if (priority === "side_quest") return false;
  return data?.activity === "alert_help";
}

function computeDeskTierCount(citizenCount) {
  const n = Number.isFinite(Number(citizenCount)) ? Math.max(1, Math.floor(Number(citizenCount))) : 4;
  return Math.max(4, Math.min(12, Math.ceil(n / 2) * 2));
}

function isRainyWeather(weather) {
  return weather === "drizzle" || weather === "rain" || weather === "thunder";
}

function dirFromDelta(dx, dy, fallback = "down") {
  if (Math.abs(dx) < 0.005 && Math.abs(dy) < 0.005) return fallback;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left";
  return dy >= 0 ? "down" : "up";
}

function gridDirToIsoFace(dir) {
  if (dir === "up") return "NE";
  if (dir === "left") return "NW";
  if (dir === "right") return "SE";
  return "SW";
}

function drawRoundedRectPath(g, x, y, w, h, radii) {
  let tl, tr, br, bl;
  if (Array.isArray(radii)) {
    tl = radii[0] || 0;
    tr = radii[1] ?? tl;
    br = radii[2] ?? tl;
    bl = radii[3] ?? tr;
  } else {
    tl = tr = br = bl = Number(radii) || 0;
  }
  const maxR = Math.min(Math.abs(w) * 0.5, Math.abs(h) * 0.5);
  tl = Math.min(tl, maxR);
  tr = Math.min(tr, maxR);
  br = Math.min(br, maxR);
  bl = Math.min(bl, maxR);
  g.beginPath();
  g.moveTo(x + tl, y);
  g.lineTo(x + w - tr, y);
  g.quadraticCurveTo(x + w, y, x + w, y + tr);
  g.lineTo(x + w, y + h - br);
  g.quadraticCurveTo(x + w, y + h, x + w - br, y + h);
  g.lineTo(x + bl, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - bl);
  g.lineTo(x, y + tl);
  g.quadraticCurveTo(x, y, x + tl, y);
  g.closePath();
}

function isoToWorld(ix, iy, iz = 0) {
  return {
    x: (ix - iy) * (TILE_W * 0.5),
    y: (ix + iy) * (TILE_H * 0.5) - iz * ELEV,
  };
}

function worldToIso(wx, wy) {
  const a = wx / (TILE_W * 0.5);
  const b = wy / (TILE_H * 0.5);
  return { ix: (a + b) * 0.5, iy: (b - a) * 0.5 };
}

function rectToIso(r) {
  const p0 = floorGridToIso(r.gx, r.gy, ISO_COLS, ISO_ROWS);
  const p1 = floorGridToIso(r.gx + r.gw, r.gy + r.gh, ISO_COLS, ISO_ROWS);
  return {
    x0: p0.ix,
    y0: p0.iy,
    x1: p1.ix,
    y1: p1.iy,
    w: p1.ix - p0.ix,
    d: p1.iy - p0.iy,
    cx: (p0.ix + p1.ix) * 0.5,
    cy: (p0.iy + p1.iy) * 0.5,
  };
}

function tileCenterToIso(gx, gy) {
  return floorGridToIso(gx + 0.5, gy + 0.5, ISO_COLS, ISO_ROWS);
}

// ============================================================================
// Context-Agnostic Isometric Drawing Primitives (used both for baking & live)
// ============================================================================

function drawPolyOn(g, pts, fill, stroke = null, lineWidth = 1) {
  g.beginPath();
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
  g.closePath();
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = lineWidth;
    g.lineJoin = "round";
    g.stroke();
  }
}

function drawIsoBoxOn(g, ix, iy, iz, w, d, h, topCol, leftCol, rightCol, strokeCol = null, lw = 0.85) {
  const p000 = isoToWorld(ix, iy, iz);
  const p100 = isoToWorld(ix + w, iy, iz);
  const p110 = isoToWorld(ix + w, iy + d, iz);
  const p010 = isoToWorld(ix, iy + d, iz);
  const p001 = isoToWorld(ix, iy, iz + h);
  const p101 = isoToWorld(ix + w, iy, iz + h);
  const p111 = isoToWorld(ix + w, iy + d, iz + h);
  const p011 = isoToWorld(ix, iy + d, iz + h);
  drawPolyOn(g, [p010, p110, p111, p011], leftCol, strokeCol, lw);
  drawPolyOn(g, [p100, p110, p111, p101], rightCol, strokeCol, lw);
  drawPolyOn(g, [p001, p101, p111, p011], topCol, strokeCol, lw);
}

function drawIsoShadowOn(g, ix, iy, rx, alpha = 0.14) {
  const c = isoToWorld(ix, iy, 0.005);
  g.save();
  g.translate(c.x, c.y);
  g.scale(1, 0.5);
  g.beginPath();
  g.arc(0, 0, rx * TILE_W * 0.5, 0, Math.PI * 2);
  g.fillStyle = `rgba(26, 22, 18, ${alpha})`;
  g.fill();
  g.restore();
}

function drawIsoCylinderOn(g, ix, iy, iz, r, h, topCol, sideColL, sideColR, strokeCol = null) {
  const radX = r * TILE_W * 0.5;
  const radY = r * TILE_H * 0.5;
  const bot = isoToWorld(ix, iy, iz);
  const top = isoToWorld(ix, iy, iz + h);

  // Two-tone shaded cylinder body (zero per-frame gradient allocation when called live!)
  g.beginPath();
  g.ellipse(bot.x, bot.y, radX, radY, 0, 0, Math.PI);
  g.lineTo(top.x - radX, top.y);
  g.ellipse(top.x, top.y, radX, radY, 0, Math.PI, 0, true);
  g.closePath();
  g.fillStyle = sideColL;
  g.fill();

  // Right-side deeper volume shading half
  g.beginPath();
  g.ellipse(bot.x, bot.y, radX, radY, 0, 0, Math.PI * 0.5);
  g.lineTo(top.x, top.y + radY);
  g.ellipse(top.x, top.y, radX, radY, 0, Math.PI * 0.5, 0, true);
  g.closePath();
  g.fillStyle = sideColR;
  g.fill();

  if (strokeCol) {
    g.strokeStyle = strokeCol;
    g.lineWidth = 0.78;
    g.beginPath();
    g.ellipse(bot.x, bot.y, radX, radY, 0, 0, Math.PI);
    g.lineTo(top.x - radX, top.y);
    g.ellipse(top.x, top.y, radX, radY, 0, Math.PI, 0, true);
    g.closePath();
    g.stroke();
  }

  g.beginPath();
  g.ellipse(top.x, top.y, radX, radY, 0, 0, Math.PI * 2);
  g.fillStyle = topCol;
  g.fill();
  if (strokeCol) {
    g.strokeStyle = strokeCol;
    g.lineWidth = 0.78;
    g.stroke();
  }
}

// ============================================================================
// Pre-Baked Offscreen Light / Cone / Vignette / Sunbeam Stamps (Built ONCE!)
// ============================================================================

function buildPrebakedStamps() {
  const makeRadialStamp = (size, stops) => {
    const off = createOffscreenCanvas(size, size);
    if (!off) return null;
    const { canvas, ctx: g } = off;
    const half = size * 0.5;
    const grad = g.createRadialGradient(half, half, size * 0.04, half, half, half);
    for (const [offset, col] of stops) grad.addColorStop(offset, col);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return canvas;
  };

  const makeEllipticalStamp = (w, h, stops) => {
    const off = createOffscreenCanvas(w, h);
    if (!off) return null;
    const { canvas, ctx: g } = off;
    g.save();
    g.translate(w * 0.5, h * 0.5);
    g.scale(1, h / w);
    const half = w * 0.5;
    const grad = g.createRadialGradient(0, 0, half * 0.06, 0, 0, half);
    for (const [offset, col] of stops) grad.addColorStop(offset, col);
    g.fillStyle = grad;
    g.fillRect(-half, -half, w, w);
    g.restore();
    return canvas;
  };

  // Warm golden glow stamp (brass pendants, desk lamps, floor lamp, trophy shelf)
  const glowWarm = makeRadialStamp(128, [
    [0.0, "rgba(255, 228, 158, 1.0)"],
    [0.38, "rgba(255, 200, 112, 0.60)"],
    [0.70, "rgba(255, 178, 86, 0.22)"],
    [1.0, "rgba(255, 168, 72, 0.0)"],
  ]);

  // Soft champagne-amber ambient interior lift stamp (keeps evening/night/winter studio inviting & readable!)
  const glowAmbientWarm = makeRadialStamp(256, [
    [0.0, "rgba(255, 226, 174, 0.85)"],
    [0.45, "rgba(255, 206, 142, 0.44)"],
    [0.78, "rgba(255, 188, 118, 0.14)"],
    [1.0, "rgba(255, 176, 102, 0.0)"],
  ]);

  // Sapphire cyan glow stamp (monitors, holographic Territory Map)
  const glowBlue = makeRadialStamp(128, [
    [0.0, "rgba(128, 194, 255, 1.0)"],
    [0.48, "rgba(74, 148, 255, 0.46)"],
    [1.0, "rgba(60, 130, 246, 0.0)"],
  ]);

  // Violet glow stamp (frosted Whiteboard)
  const glowViolet = makeRadialStamp(128, [
    [0.0, "rgba(164, 132, 255, 1.0)"],
    [0.5, "rgba(124, 58, 237, 0.42)"],
    [1.0, "rgba(124, 58, 237, 0.0)"],
  ]);

  // Soft studio backdrop radial vignette stamps (day / dusk / night / ink-dark)
  const vigDay = makeRadialStamp(256, [
    [0.0, "rgba(255, 255, 255, 0.34)"],
    [0.55, "rgba(255, 255, 255, 0.08)"],
    [1.0, "rgba(176, 162, 144, 0.14)"],
  ]);
  const vigDusk = makeRadialStamp(256, [
    [0.0, "rgba(255, 186, 134, 0.24)"],
    [0.58, "rgba(86, 56, 78, 0.08)"],
    [1.0, "rgba(24, 16, 32, 0.22)"],
  ]);
  const vigNight = makeRadialStamp(256, [
    [0.0, "rgba(96, 122, 178, 0.26)"],
    [0.48, "rgba(44, 58, 96, 0.12)"],
    [1.0, "rgba(8, 12, 26, 0.26)"],
  ]);
  const vigInkDark = makeRadialStamp(256, [
    [0.0, "rgba(118, 112, 138, 0.22)"],
    [0.52, "rgba(40, 48, 72, 0.10)"],
    [1.0, "rgba(8, 11, 20, 0.28)"],
  ]);

  // Pre-baked pendant downward golden light cone stamp
  let coneWarm = null;
  const coneOff = createOffscreenCanvas(144, 128);
  if (coneOff) {
    const { canvas, ctx: g } = coneOff;
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0.0, "rgba(255, 228, 152, 0.94)");
    grad.addColorStop(0.55, "rgba(255, 196, 108, 0.46)");
    grad.addColorStop(1.0, "rgba(255, 174, 82, 0.0)");
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(62, 0);
    g.lineTo(82, 0);
    g.lineTo(142, 128);
    g.lineTo(2, 128);
    g.closePath();
    g.fill();
    coneWarm = canvas;
  }

  // Pre-baked soft floor sunlight beam stamp (vertical alpha falloff stretched onto floor quad)
  let sunbeam = null;
  const sunOff = createOffscreenCanvas(64, 128);
  if (sunOff) {
    const { canvas, ctx: g } = sunOff;
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0.0, "rgba(255, 244, 210, 0.96)");
    grad.addColorStop(0.52, "rgba(255, 236, 192, 0.44)");
    grad.addColorStop(1.0, "rgba(255, 232, 182, 0.0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 128);
    sunbeam = canvas;
  }

  // Pre-baked translucent pastel rainbow arc stamp (`rainbow_clear`)
  let rainbowArc = null;
  const rbOff = createOffscreenCanvas(320, 160);
  if (rbOff) {
    const { canvas, ctx: g } = rbOff;
    const cx = 160;
    const cy = 162;
    const bands = [
      [134, "rgba(255, 152, 166, 0.36)"],
      [127, "rgba(255, 198, 142, 0.36)"],
      [120, "rgba(255, 238, 152, 0.36)"],
      [113, "rgba(156, 232, 186, 0.36)"],
      [106, "rgba(142, 212, 255, 0.36)"],
      [99,  "rgba(168, 180, 255, 0.32)"],
      [92,  "rgba(212, 174, 255, 0.28)"],
    ];
    g.lineWidth = 7.4;
    g.lineCap = "round";
    for (const [rad, col] of bands) {
      g.strokeStyle = col;
      g.beginPath();
      g.arc(cx, cy, rad, Math.PI * 1.06, Math.PI * 1.94);
      g.stroke();
    }
    g.globalCompositeOperation = "destination-in";
    const fade = g.createLinearGradient(0, 18, 0, 158);
    fade.addColorStop(0.0, "rgba(255, 255, 255, 0.96)");
    fade.addColorStop(0.56, "rgba(255, 255, 255, 0.78)");
    fade.addColorStop(0.86, "rgba(255, 255, 255, 0.22)");
    fade.addColorStop(1.0, "rgba(255, 255, 255, 0.0)");
    g.fillStyle = fade;
    g.fillRect(0, 0, 320, 160);
    g.globalCompositeOperation = "source-over";
    rainbowArc = canvas;
  }

  // Pre-baked morning/mountain mist veil stamp (`overcast_mist`)
  const mistVeil = makeEllipticalStamp(256, 96, [
    [0.0, "rgba(238, 244, 248, 0.72)"],
    [0.45, "rgba(226, 236, 242, 0.42)"],
    [0.78, "rgba(218, 228, 236, 0.14)"],
    [1.0, "rgba(214, 224, 234, 0.0)"],
  ]);

  // Pre-baked atmospheric purple-grey signal mist stamp (`storm_fog` outage state)
  const stormMistVeil = makeEllipticalStamp(256, 96, [
    [0.0, "rgba(176, 166, 204, 0.68)"],
    [0.46, "rgba(148, 138, 178, 0.38)"],
    [0.78, "rgba(128, 120, 158, 0.14)"],
    [1.0, "rgba(116, 110, 146, 0.0)"],
  ]);

  // Pre-baked soft floor cloud-shadow sweep stamp (`partly_cloudy`)
  const cloudShadow = makeEllipticalStamp(192, 96, [
    [0.0, "rgba(58, 78, 108, 0.20)"],
    [0.52, "rgba(68, 88, 118, 0.10)"],
    [1.0, "rgba(68, 88, 118, 0.0)"],
  ]);

  // Reusable 2x32 vertical gradient strips (painted directly on RGB change — ZERO per-frame createLinearGradient!)
  const backdropStrip = createOffscreenCanvas(2, 32);
  const skyStrip = createOffscreenCanvas(2, 32);
  const seaStrip = createOffscreenCanvas(2, 24);

  return {
    glowWarm,
    glowAmbientWarm,
    glowBlue,
    glowViolet,
    vigDay,
    vigDusk,
    vigNight,
    vigInkDark,
    coneWarm,
    sunbeam,
    rainbowArc,
    mistVeil,
    stormMistVeil,
    cloudShadow,
    backdropStrip,
    skyStrip,
    seaStrip,
    lastBackdropKey: "",
    lastSkyKey: "",
    lastSeaKey: "",
  };
}

// ============================================================================
// Smooth 5-Phase Real-World Lighting Stops (Locked per #89)
// 05:30-08:29 dawn | 08:30-16:59 day | 17:00-19:29 dusk | 19:30-21:29 evening | 21:30-05:29 night
// Evening & night stay warm, inviting, atmospheric, and clearly readable (never pitch black!)
// ============================================================================

const LIGHTING_STOPS = [
  {
    h: 0.0,
    skyTop: [18, 28, 58], skyBot: [46, 66, 108],
    treeA: [30, 48, 72], treeB: [46, 68, 96],
    floorTint: [96, 78, 86], floorTintA: 0.08,
    darkOverlay: [18, 24, 48], darkOverlayA: 0.24,
    sunColor: [148, 184, 255], sunAlpha: 0.0, sunSkew: 0.48,
    lampGlow: 1.0, pendantGlow: 1.0, screenGlow: 0.96,
    holoBoost: 1.38, bokehAlpha: 0.98, starAlpha: 0.96,
    nightFactor: 1.0, duskFactor: 0.0, interiorWarmLift: 0.92,
  },
  {
    h: 5.0,
    skyTop: [24, 34, 68], skyBot: [68, 72, 116],
    treeA: [36, 52, 74], treeB: [54, 72, 98],
    floorTint: [108, 88, 98], floorTintA: 0.08,
    darkOverlay: [20, 26, 50], darkOverlayA: 0.21,
    sunColor: [255, 206, 176], sunAlpha: 0.03, sunSkew: 0.30,
    lampGlow: 0.90, pendantGlow: 0.94, screenGlow: 0.86,
    holoBoost: 1.26, bokehAlpha: 0.78, starAlpha: 0.64,
    nightFactor: 0.84, duskFactor: 0.16, interiorWarmLift: 0.78,
  },
  {
    h: 6.8,
    skyTop: [132, 160, 214], skyBot: [252, 210, 178],
    treeA: [98, 138, 118], treeB: [140, 174, 138],
    floorTint: [255, 204, 166], floorTintA: 0.08,
    darkOverlay: [38, 28, 44], darkOverlayA: 0.05,
    sunColor: [255, 224, 188], sunAlpha: 0.25, sunSkew: 0.24,
    lampGlow: 0.32, pendantGlow: 0.42, screenGlow: 0.28,
    holoBoost: 0.92, bokehAlpha: 0.14, starAlpha: 0.08,
    nightFactor: 0.10, duskFactor: 0.28, interiorWarmLift: 0.20,
  },
  {
    h: 9.0,
    skyTop: [150, 204, 240], skyBot: [244, 243, 232],
    treeA: [114, 160, 124], treeB: [146, 184, 144],
    floorTint: [255, 250, 240], floorTintA: 0.0,
    darkOverlay: [18, 26, 48], darkOverlayA: 0.0,
    sunColor: [255, 247, 218], sunAlpha: 0.28, sunSkew: 0.34,
    lampGlow: 0.06, pendantGlow: 0.09, screenGlow: 0.14,
    holoBoost: 0.82, bokehAlpha: 0.0, starAlpha: 0.0,
    nightFactor: 0.0, duskFactor: 0.0, interiorWarmLift: 0.0,
  },
  {
    h: 14.8,
    skyTop: [186, 210, 232], skyBot: [252, 230, 194],
    treeA: [120, 152, 110], treeB: [162, 178, 126],
    floorTint: [255, 216, 160], floorTintA: 0.07,
    darkOverlay: [42, 28, 16], darkOverlayA: 0.015,
    sunColor: [255, 224, 168], sunAlpha: 0.33, sunSkew: 0.56,
    lampGlow: 0.14, pendantGlow: 0.20, screenGlow: 0.20,
    holoBoost: 0.88, bokehAlpha: 0.04, starAlpha: 0.0,
    nightFactor: 0.0, duskFactor: 0.08, interiorWarmLift: 0.06,
  },
  {
    h: 18.1,
    skyTop: [84, 68, 116], skyBot: [246, 154, 112],
    treeA: [64, 66, 82], treeB: [94, 82, 90],
    floorTint: [246, 148, 96], floorTintA: 0.13,
    darkOverlay: [36, 24, 44], darkOverlayA: 0.13,
    sunColor: [255, 176, 118], sunAlpha: 0.22, sunSkew: 0.72,
    lampGlow: 0.74, pendantGlow: 0.84, screenGlow: 0.62,
    holoBoost: 1.16, bokehAlpha: 0.58, starAlpha: 0.24,
    nightFactor: 0.22, duskFactor: 0.94, interiorWarmLift: 0.48,
  },
  {
    h: 20.3,
    skyTop: [30, 44, 86], skyBot: [112, 84, 122],
    treeA: [38, 52, 76], treeB: [58, 72, 98],
    floorTint: [158, 112, 86], floorTintA: 0.09,
    darkOverlay: [22, 24, 48], darkOverlayA: 0.18,
    sunColor: [188, 168, 224], sunAlpha: 0.03, sunSkew: 0.64,
    lampGlow: 0.94, pendantGlow: 0.98, screenGlow: 0.86,
    holoBoost: 1.30, bokehAlpha: 0.88, starAlpha: 0.68,
    nightFactor: 0.66, duskFactor: 0.42, interiorWarmLift: 0.82,
  },
  {
    h: 21.7,
    skyTop: [18, 28, 58], skyBot: [46, 66, 108],
    treeA: [30, 48, 72], treeB: [46, 68, 96],
    floorTint: [96, 78, 86], floorTintA: 0.08,
    darkOverlay: [18, 24, 48], darkOverlayA: 0.24,
    sunColor: [148, 184, 255], sunAlpha: 0.0, sunSkew: 0.48,
    lampGlow: 1.0, pendantGlow: 1.0, screenGlow: 0.96,
    holoBoost: 1.38, bokehAlpha: 0.98, starAlpha: 0.96,
    nightFactor: 1.0, duskFactor: 0.0, interiorWarmLift: 0.92,
  },
  {
    h: 24.0,
    skyTop: [18, 28, 58], skyBot: [46, 66, 108],
    treeA: [30, 48, 72], treeB: [46, 68, 96],
    floorTint: [96, 78, 86], floorTintA: 0.08,
    darkOverlay: [18, 24, 48], darkOverlayA: 0.24,
    sunColor: [148, 184, 255], sunAlpha: 0.0, sunSkew: 0.48,
    lampGlow: 1.0, pendantGlow: 1.0, screenGlow: 0.96,
    holoBoost: 1.38, bokehAlpha: 0.98, starAlpha: 0.96,
    nightFactor: 1.0, duskFactor: 0.0, interiorWarmLift: 0.92,
  },
];

// Frozen RGB palette targets & scratch buffers for 100% zero-GC `sampleTargetLighting`
const W_RGB_SPARKLE_TOP = [142, 206, 248];
const W_RGB_SPARKLE_BOT = [254, 246, 224];
const W_RGB_SPARKLE_SUN = [255, 244, 194];
const W_RGB_PARTLY_TOP = [138, 180, 218];
const W_RGB_PARTLY_BOT = [228, 234, 238];
const W_RGB_BREEZE_TOP = [136, 198, 238];
const W_RGB_BREEZE_BOT = [236, 244, 238];
const W_RGB_CLOUDY_TOP = [124, 144, 168];
const W_RGB_CLOUDY_BOT = [194, 204, 214];
const W_RGB_MIST_TOP = [150, 164, 180];
const W_RGB_MIST_BOT = [216, 224, 230];
const W_RGB_DRIZZLE_TOP = [108, 130, 156];
const W_RGB_DRIZZLE_BOT = [174, 188, 202];
const W_RGB_RAIN_TOP = [66, 90, 126];
const W_RGB_RAIN_BOT = [124, 148, 178];
const W_RGB_THUNDER_TOP = [48, 64, 96];
const W_RGB_THUNDER_BOT = [96, 114, 142];
const W_RGB_SNOW_TOP = [154, 180, 212];
const W_RGB_SNOW_BOT = [228, 236, 246];
const W_RGB_SAKURA_TOP = [166, 204, 242];
const W_RGB_SAKURA_BOT = [254, 230, 236];
const W_RGB_SAKURA_SUN = [255, 228, 224];
const W_RGB_RAINBOW_TOP = [124, 198, 244];
const W_RGB_RAINBOW_BOT = [244, 248, 242];
const W_RGB_STORM_TOP = [96, 92, 128];
const W_RGB_STORM_BOT = [160, 152, 184];
const W_RGB_WARM_FLOOR = [238, 184, 124];
const W_RGB_DAY_FALLBACK = [230, 237, 244];
const W_RGB_DUSK_FALLBACK = [78, 62, 88];
const W_RGB_NIGHT_FALLBACK = [18, 26, 48];
const W_RGB_INK_DARK = [20, 26, 40];
const W_RGB_DARK_TOP = [10, 15, 30];
const W_RGB_DARK_BOT = [8, 12, 24];
const W_RGB_LIGHT_TOP = [252, 252, 250];
const W_RGB_LIGHT_BOT = [188, 178, 162];
const SCRATCH_BG_MID = [0, 0, 0];

function createLightingState() {
  return {
    bgTop: [223, 236, 245],
    bgMid: [237, 234, 224],
    bgBot: [228, 220, 206],
    skyTop: [150, 204, 240],
    skyBot: [244, 243, 232],
    treeA: [114, 160, 124],
    treeB: [146, 184, 144],
    floorTint: [255, 250, 240],
    floorTintA: 0,
    darkOverlay: [18, 26, 48],
    darkOverlayA: 0,
    sunColor: [255, 247, 218],
    sunAlpha: 0.28,
    sunSkew: 0.34,
    lampGlow: 0.06,
    pendantGlow: 0.09,
    screenGlow: 0.14,
    holoBoost: 0.82,
    bokehAlpha: 0,
    starAlpha: 0,
    nightFactor: 0,
    duskFactor: 0,
    interiorWarmLift: 0,
  };
}

function sampleTargetLighting(townHour, weather, themeColors, inkDark, out) {
  const hr = ((Number(townHour) || 10) % 24 + 24) % 24;
  let a = LIGHTING_STOPS[0];
  let b = LIGHTING_STOPS[LIGHTING_STOPS.length - 1];
  for (let i = 0; i < LIGHTING_STOPS.length - 1; i++) {
    if (hr >= LIGHTING_STOPS[i].h && hr <= LIGHTING_STOPS[i + 1].h) {
      a = LIGHTING_STOPS[i];
      b = LIGHTING_STOPS[i + 1];
      break;
    }
  }
  const span = Math.max(0.001, b.h - a.h);
  const rawT = clamp((hr - a.h) / span, 0, 1);
  const s = rawT * rawT * (3 - 2 * rawT);

  for (let i = 0; i < 3; i++) {
    out.skyTop[i] = lerp(a.skyTop[i], b.skyTop[i], s);
    out.skyBot[i] = lerp(a.skyBot[i], b.skyBot[i], s);
    out.treeA[i] = lerp(a.treeA[i], b.treeA[i], s);
    out.treeB[i] = lerp(a.treeB[i], b.treeB[i], s);
    out.floorTint[i] = lerp(a.floorTint[i], b.floorTint[i], s);
    out.darkOverlay[i] = lerp(a.darkOverlay[i], b.darkOverlay[i], s);
    out.sunColor[i] = lerp(a.sunColor[i], b.sunColor[i], s);
  }
  out.floorTintA = lerp(a.floorTintA, b.floorTintA, s);
  out.darkOverlayA = lerp(a.darkOverlayA, b.darkOverlayA, s);
  out.sunAlpha = lerp(a.sunAlpha, b.sunAlpha, s);
  out.sunSkew = lerp(a.sunSkew, b.sunSkew, s);
  out.lampGlow = lerp(a.lampGlow, b.lampGlow, s);
  out.pendantGlow = lerp(a.pendantGlow, b.pendantGlow, s);
  out.screenGlow = lerp(a.screenGlow, b.screenGlow, s);
  out.holoBoost = lerp(a.holoBoost, b.holoBoost, s);
  out.bokehAlpha = lerp(a.bokehAlpha, b.bokehAlpha, s);
  out.starAlpha = lerp(a.starAlpha, b.starAlpha, s);
  out.nightFactor = lerp(a.nightFactor, b.nightFactor, s);
  out.duskFactor = lerp(a.duskFactor, b.duskFactor, s);
  out.interiorWarmLift = lerp(a.interiorWarmLift, b.interiorWarmLift, s);

  const dayWt = 1 - out.nightFactor * 0.72;

  switch (weather) {
    case "sparkle_sun":
      lerpRgbInPlace(out.skyTop, W_RGB_SPARKLE_TOP, 0.24 * dayWt);
      lerpRgbInPlace(out.skyBot, W_RGB_SPARKLE_BOT, 0.28 * dayWt);
      lerpRgbInPlace(out.sunColor, W_RGB_SPARKLE_SUN, 0.45 * dayWt);
      out.sunAlpha = Math.min(0.42, out.sunAlpha * 1.28);
      break;
    case "sun":
      break;
    case "partly_cloudy":
      lerpRgbInPlace(out.skyTop, W_RGB_PARTLY_TOP, 0.20 * dayWt);
      lerpRgbInPlace(out.skyBot, W_RGB_PARTLY_BOT, 0.20 * dayWt);
      out.sunAlpha *= 0.84;
      out.starAlpha *= 0.72;
      break;
    case "breeze":
      lerpRgbInPlace(out.skyTop, W_RGB_BREEZE_TOP, 0.18 * dayWt);
      lerpRgbInPlace(out.skyBot, W_RGB_BREEZE_BOT, 0.18 * dayWt);
      out.sunAlpha *= 0.96;
      break;
    case "cloudy":
      lerpRgbInPlace(out.skyTop, W_RGB_CLOUDY_TOP, 0.42 * dayWt);
      lerpRgbInPlace(out.skyBot, W_RGB_CLOUDY_BOT, 0.42 * dayWt);
      out.sunAlpha *= 0.28;
      out.lampGlow = Math.min(1, out.lampGlow + 0.26);
      out.pendantGlow = Math.min(1, out.pendantGlow + 0.30);
      out.darkOverlayA = Math.min(0.30, out.darkOverlayA + 0.04);
      out.interiorWarmLift = Math.min(1, out.interiorWarmLift + 0.18);
      out.starAlpha *= 0.22;
      break;
    case "overcast_mist":
      lerpRgbInPlace(out.skyTop, W_RGB_MIST_TOP, 0.46 * dayWt);
      lerpRgbInPlace(out.skyBot, W_RGB_MIST_BOT, 0.50 * dayWt);
      out.sunAlpha *= 0.18;
      out.lampGlow = Math.min(1, out.lampGlow + 0.28);
      out.pendantGlow = Math.min(1, out.pendantGlow + 0.34);
      out.darkOverlayA = Math.min(0.29, out.darkOverlayA + 0.03);
      out.interiorWarmLift = Math.min(1, out.interiorWarmLift + 0.22);
      out.starAlpha *= 0.15;
      break;
    case "drizzle":
      lerpRgbInPlace(out.skyTop, W_RGB_DRIZZLE_TOP, 0.44 * dayWt);
      lerpRgbInPlace(out.skyBot, W_RGB_DRIZZLE_BOT, 0.42 * dayWt);
      out.sunAlpha *= 0.24;
      out.lampGlow = Math.min(1, out.lampGlow + 0.32);
      out.pendantGlow = Math.min(1, out.pendantGlow + 0.36);
      out.darkOverlayA = Math.min(0.31, out.darkOverlayA + 0.05);
      out.interiorWarmLift = Math.min(1, out.interiorWarmLift + 0.26);
      out.starAlpha *= 0.14;
      break;
    case "rain":
      lerpRgbInPlace(out.skyTop, W_RGB_RAIN_TOP, 0.54 * dayWt + 0.16);
      lerpRgbInPlace(out.skyBot, W_RGB_RAIN_BOT, 0.50 * dayWt + 0.12);
      lerpRgbInPlace(out.floorTint, W_RGB_WARM_FLOOR, 0.22);
      out.sunAlpha *= 0.10;
      out.lampGlow = Math.min(1, out.lampGlow + 0.48);
      out.pendantGlow = Math.min(1, out.pendantGlow + 0.54);
      out.screenGlow = Math.min(1, out.screenGlow + 0.28);
      out.darkOverlayA = Math.min(0.32, out.darkOverlayA + 0.07);
      out.interiorWarmLift = Math.min(1, out.interiorWarmLift + 0.42);
      out.starAlpha = 0;
      break;
    case "thunder":
      lerpRgbInPlace(out.skyTop, W_RGB_THUNDER_TOP, 0.62 * dayWt + 0.20);
      lerpRgbInPlace(out.skyBot, W_RGB_THUNDER_BOT, 0.58 * dayWt + 0.16);
      lerpRgbInPlace(out.floorTint, W_RGB_WARM_FLOOR, 0.26);
      out.sunAlpha *= 0.06;
      out.lampGlow = Math.min(1, out.lampGlow + 0.58);
      out.pendantGlow = Math.min(1, out.pendantGlow + 0.64);
      out.screenGlow = Math.min(1, out.screenGlow + 0.34);
      out.darkOverlayA = Math.min(0.34, out.darkOverlayA + 0.09);
      out.interiorWarmLift = Math.min(1, out.interiorWarmLift + 0.52);
      out.starAlpha = 0;
      break;
    case "snow":
      lerpRgbInPlace(out.skyTop, W_RGB_SNOW_TOP, 0.42 * dayWt);
      lerpRgbInPlace(out.skyBot, W_RGB_SNOW_BOT, 0.48 * dayWt);
      lerpRgbInPlace(out.floorTint, W_RGB_WARM_FLOOR, 0.38);
      out.floorTintA = Math.max(out.floorTintA, 0.06);
      out.sunAlpha *= 0.32;
      out.lampGlow = Math.min(1, out.lampGlow + 0.40);
      out.pendantGlow = Math.min(1, out.pendantGlow + 0.46);
      out.darkOverlayA = Math.min(0.28, out.darkOverlayA + 0.02);
      out.interiorWarmLift = Math.min(1, out.interiorWarmLift + 0.46);
      out.starAlpha *= 0.30;
      break;
    case "sakura_wind":
      lerpRgbInPlace(out.skyTop, W_RGB_SAKURA_TOP, 0.26 * dayWt);
      lerpRgbInPlace(out.skyBot, W_RGB_SAKURA_BOT, 0.42 * dayWt);
      lerpRgbInPlace(out.sunColor, W_RGB_SAKURA_SUN, 0.38 * dayWt);
      out.sunAlpha = Math.min(0.38, out.sunAlpha * 1.06);
      break;
    case "rainbow_clear":
      lerpRgbInPlace(out.skyTop, W_RGB_RAINBOW_TOP, 0.34 * dayWt);
      lerpRgbInPlace(out.skyBot, W_RGB_RAINBOW_BOT, 0.30 * dayWt);
      out.sunAlpha = Math.min(0.40, out.sunAlpha * 1.18);
      break;
    case "storm_fog":
      lerpRgbInPlace(out.skyTop, W_RGB_STORM_TOP, 0.56 * dayWt + 0.16);
      lerpRgbInPlace(out.skyBot, W_RGB_STORM_BOT, 0.54 * dayWt + 0.14);
      out.sunAlpha *= 0.10;
      out.lampGlow = Math.min(1, out.lampGlow + 0.50);
      out.pendantGlow = Math.min(1, out.pendantGlow + 0.54);
      out.screenGlow = Math.min(1, out.screenGlow + 0.26);
      out.darkOverlayA = Math.min(0.34, out.darkOverlayA + 0.09);
      out.interiorWarmLift = Math.min(1, out.interiorWarmLift + 0.40);
      out.starAlpha = 0;
      break;
    default:
      break;
  }

  // Harmonize `ink-dark` theme smoothly with a cozy ambient interior lift
  if (inkDark && out.nightFactor < 0.55) {
    out.pendantGlow = Math.max(out.pendantGlow, 0.28);
    out.lampGlow = Math.max(out.lampGlow, 0.18);
    out.interiorWarmLift = Math.max(out.interiorWarmLift, 0.18);
  }

  const dayRgb = hexToRgbArr(themeColors?.backdropDay, W_RGB_DAY_FALLBACK);
  const duskRgb = hexToRgbArr(themeColors?.backdropDusk, W_RGB_DUSK_FALLBACK);
  const nightRgb = hexToRgbArr(themeColors?.backdropNight, W_RGB_NIGHT_FALLBACK);

  mixRgbInPlace(SCRATCH_BG_MID, dayRgb, duskRgb, out.duskFactor);
  mixRgbInPlace(SCRATCH_BG_MID, SCRATCH_BG_MID, nightRgb, out.nightFactor);

  if (inkDark && out.nightFactor < 0.72) {
    mixRgbInPlace(SCRATCH_BG_MID, SCRATCH_BG_MID, W_RGB_INK_DARK, 0.72 * (1 - out.nightFactor));
  }
  const darkBg = out.nightFactor > 0.38 || inkDark;
  mixRgbInPlace(out.bgTop, SCRATCH_BG_MID, darkBg ? W_RGB_DARK_TOP : W_RGB_LIGHT_TOP, darkBg ? 0.18 : 0.16);
  out.bgMid[0] = SCRATCH_BG_MID[0];
  out.bgMid[1] = SCRATCH_BG_MID[1];
  out.bgMid[2] = SCRATCH_BG_MID[2];
  mixRgbInPlace(out.bgBot, SCRATCH_BG_MID, darkBg ? W_RGB_DARK_BOT : W_RGB_LIGHT_BOT, darkBg ? 0.20 : 0.18);
  return out;
}

// ============================================================================
// Crisp Vector Emote Icons & Bubble Word Wrapper
// ============================================================================

function drawVectorEmote(ctx, emote, cx, cy, size = 12, simTime = 0) {
  const r = size * 0.5;
  ctx.save();
  ctx.translate(cx, cy);
  switch (emote) {
    case "heart": {
      const s = 1 + Math.sin(simTime * 7) * 0.08;
      ctx.scale(s, s);
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.moveTo(0, r * 0.72);
      ctx.bezierCurveTo(-r * 1.15, r * 0.1, -r * 1.05, -r * 0.9, 0, -r * 0.25);
      ctx.bezierCurveTo(r * 1.05, -r * 0.9, r * 1.15, r * 0.1, 0, r * 0.72);
      ctx.fill();
      break;
    }
    case "alert": {
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      drawRoundedRectPath(ctx, -1.2, -r * 0.54, 2.4, r * 0.68, 1.1);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, r * 0.42, 1.35, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "question": {
      ctx.strokeStyle = "#d97706";
      ctx.lineWidth = 1.9;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, -r * 0.22, r * 0.36, Math.PI * 1.05, Math.PI * 2.25);
      ctx.lineTo(0, r * 0.18);
      ctx.stroke();
      ctx.fillStyle = "#d97706";
      ctx.beginPath();
      ctx.arc(0, r * 0.55, 1.25, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "idea": {
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.arc(0, -r * 0.18, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(-r * 0.26, r * 0.32, r * 0.52, r * 0.34);
      ctx.fillStyle = "#fef9c3";
      ctx.beginPath();
      ctx.arc(-r * 0.15, -r * 0.3, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "coffee": {
      ctx.fillStyle = "#a1623a";
      drawRoundedRectPath(ctx, -r * 0.58, -r * 0.22, r * 1.0, r * 0.88, 2);
      ctx.fill();
      ctx.strokeStyle = "#a1623a";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(r * 0.44, r * 0.16, r * 0.26, -Math.PI * 0.5, Math.PI * 0.5);
      ctx.stroke();
      ctx.strokeStyle = "#d97706";
      ctx.lineWidth = 1.1;
      const sw = Math.sin(simTime * 5) * 1.1;
      ctx.beginPath();
      ctx.moveTo(-r * 0.22, -r * 0.38);
      ctx.quadraticCurveTo(-r * 0.22 + sw, -r * 0.65, -r * 0.22, -r * 0.86);
      ctx.moveTo(r * 0.14, -r * 0.38);
      ctx.quadraticCurveTo(r * 0.14 - sw, -r * 0.65, r * 0.14, -r * 0.86);
      ctx.stroke();
      break;
    }
    case "zzz": {
      ctx.fillStyle = "#6366f1";
      ctx.font = `700 ${Math.round(size * 0.85)}px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("zZ", 0, 0.5);
      break;
    }
    case "fire": {
      ctx.fillStyle = "#f97316";
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.9);
      ctx.quadraticCurveTo(r * 0.85, -r * 0.1, r * 0.52, r * 0.72);
      ctx.quadraticCurveTo(0, r * 0.95, -r * 0.52, r * 0.72);
      ctx.quadraticCurveTo(-r * 0.85, -r * 0.1, 0, -r * 0.9);
      ctx.fill();
      ctx.fillStyle = "#fde047";
      ctx.beginPath();
      ctx.arc(0, r * 0.25, r * 0.32, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "music": {
      ctx.fillStyle = "#8b5cf6";
      ctx.fillRect(-r * 0.2, -r * 0.7, 1.8, r * 1.15);
      ctx.fillRect(r * 0.42, -r * 0.52, 1.8, r * 0.95);
      ctx.fillRect(-r * 0.2, -r * 0.7, r * 0.74, 2.2);
      ctx.beginPath();
      ctx.ellipse(-r * 0.32, r * 0.45, 2.4, 1.8, -0.3, 0, Math.PI * 2);
      ctx.ellipse(r * 0.3, r * 0.45, 2.4, 1.8, -0.3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "sweat": {
      ctx.fillStyle = "#38bdf8";
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.82);
      ctx.quadraticCurveTo(r * 0.7, r * 0.15, 0, r * 0.78);
      ctx.quadraticCurveTo(-r * 0.7, r * 0.15, 0, -r * 0.82);
      ctx.fill();
      ctx.fillStyle = "#e0f2fe";
      ctx.beginPath();
      ctx.arc(-r * 0.16, r * 0.12, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "sparkle":
    default: {
      ctx.rotate(Math.sin(simTime * 3) * 0.2);
      ctx.fillStyle = "#f59e0b";
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const rad = i % 2 === 0 ? r * 0.92 : r * 0.30;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
  }
  ctx.restore();
}

function wrapBubbleText(ctx, rawText, maxWidth, maxLines = 2, measureWidth = null) {
  const text = String(rawText || "").replace(/\s+/g, " ").trim();
  if (!text) return [];
  const lines = [];
  let cur = "";
  for (const ch of text) {
    const test = cur + ch;
    const tw = measureWidth ? measureWidth(test) : ctx.measureText(test).width;
    if (tw > maxWidth && cur.length > 0) {
      lines.push(cur);
      cur = ch === " " ? "" : ch;
      if (lines.length >= maxLines) {
        const last = lines[maxLines - 1];
        lines[maxLines - 1] = last.length > 1 ? last.slice(0, -1) + "…" : "…";
        return lines;
      }
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ============================================================================
// Main Factory: `createOfficeEngine25D(canvas, options)`
// ============================================================================

export function createOfficeEngine25D(canvas, options = {}) {
  if (!canvas || typeof canvas.getContext !== "function") {
    throw new Error("createOfficeEngine25D requires a valid HTMLCanvasElement");
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Failed to acquire 2D rendering context");
  }

  const resolveTownAvatar = typeof options.resolveTownAvatar === "function"
    ? options.resolveTownAvatar
    : defaultResolveTownAvatar;
  const pickResidentLine = typeof options.pickResidentLine === "function"
    ? options.pickResidentLine
    : defaultPickResidentLine;
  const residentDefs = Array.isArray(options.residents) && options.residents.length
    ? options.residents
    : TOWN_RESIDENTS;

  let callbacks = options.callbacks || {};
  let stripMode = Boolean(options.stripMode);
  let residentMode = normalizeResidentMode(options.residentMode, options.showResidents);
  let showResidents = residentMode !== "off";

  let layout = options.layout
    || generateOfficeLayout(
      options.groupId || "default-group",
      options.layoutSeed ?? 0,
      options.citizenCount ?? 4,
    );

  // Pre-baked global glow / cone / vignette / sunbeam / weather stamps (ZERO per-frame gradients or shadowBlur!)
  const stamps = buildPrebakedStamps();

  // Bounded `ctx.measureText` width & wrapped-bubble caches (max 512 / 256 entries, keyed by `font|text`)
  const textWidthCache = new Map();
  const bubbleWrapCache = new Map();

  function measureTextWidthCached(text) {
    const s = String(text || "");
    if (!s) return 0;
    const key = `${ctx.font}|${s}`;
    const cached = textWidthCache.get(key);
    if (cached !== undefined) return cached;
    const w = ctx.measureText(s).width;
    if (textWidthCache.size >= TEXT_WIDTH_CACHE_MAX) {
      let drop = TEXT_WIDTH_CACHE_MAX >> 2;
      for (const k of textWidthCache.keys()) {
        textWidthCache.delete(k);
        if (--drop <= 0) break;
      }
    }
    textWidthCache.set(key, w);
    return w;
  }

  function wrapBubbleTextCached(rawText, maxWidth, maxLines = 2) {
    const key = `${ctx.font}|${maxWidth}|${maxLines}|${rawText}`;
    const cached = bubbleWrapCache.get(key);
    if (cached !== undefined) return cached;
    const lines = wrapBubbleText(ctx, rawText, maxWidth, maxLines, measureTextWidthCached);
    if (bubbleWrapCache.size >= BUBBLE_WRAP_CACHE_MAX) {
      let drop = BUBBLE_WRAP_CACHE_MAX >> 2;
      for (const k of bubbleWrapCache.keys()) {
        bubbleWrapCache.delete(k);
        if (--drop <= 0) break;
      }
    }
    bubbleWrapCache.set(key, lines);
    return lines;
  }

  // Cached `ink-dark` flag updated via MutationObserver (ZERO per-frame DOM reads inside RAF!)
  let cachedInkDark = isAppInkDark();

  // Derived layout geometry + offscreen static caches rebuilt on `setLayout`
  let pathfinder = null;
  let anchors = null;
  let geo = null;
  let floorCache = null; // { canvas, ox, oy, w, h }
  let wallFrameCache = null; // { canvas, ox, oy, w, h }
  const spriteCache = new Map(); // key -> { canvas, ox, oy, w, h }
  const residentAnchorById = new Map(); // residentId -> anchor object (O(1) lookup, zero per-frame `.find()`)

  // World & simulation state
  const townState = {
    groupId: layout.groupId || options.groupId || "default-group",
    groupName: "现代工作室",
    townHour: 10.2,
    townDay: 1,
    dayPhase: "day",
    dayCycleMs: DAY_CYCLE_DEFAULT_MS,
    weather: "sparkle_sun",
    vividness: "vivid",
    activeEvent: null,
    unreadChronicle: false,
    lastClockTickMs: 0,
  };

  // Smooth lighting state + target scratch
  const lit = createLightingState();
  const litTarget = createLightingState();
  let lightingInitialized = false;

  // Actors, bubbles, trophies, selection, hover, drag guide
  const actors = new Map();
  const pinnedIds = new Set();
  const bubblesByActor = new Map();
  const activeScripts = [];
  const chairAngles = new Map();
  let trophies = [];
  let selectedNpcId = null;
  let focusedNpcId = null;
  let hoveredHit = null;
  let dragAssignGuide = null;
  let lastPointerLocal = { x: -9999, y: -9999, clientX: -9999, clientY: -9999 };
  const trophyScreenHits = [];
  const edgePointerHits = [];

  // Zero-GC Typed-Array Particle Pools (Weather/Confetti/Fireworks, Espresso Steam, Dust Motes)
  const particles = new Float32Array(MAX_PARTICLES * PARTICLE_STRIDE);
  let particleCursor = 0;

  const steamPool = new Float32Array(MAX_STEAM * STEAM_STRIDE);
  let steamCursor = 0;
  let brewBoostTimer = 5.0;

  const dustPool = new Float32Array(DUST_COUNT * DUST_STRIDE);
  for (let i = 0; i < DUST_COUNT; i++) {
    const b = i * DUST_STRIDE;
    dustPool[b] = 1.0 + ((i * 7.3) % (ISO_COLS - 2));
    dustPool[b + 1] = 1.0 + ((i * 4.9) % (ISO_ROWS - 2));
    dustPool[b + 2] = 0.4 + ((i * 1.37) % 2.4);
    dustPool[b + 3] = 0.08 + (i % 4) * 0.035;
    dustPool[b + 4] = 0.04 + (i % 3) * 0.03;
    dustPool[b + 5] = i * 0.9;
    dustPool[b + 6] = 1.15 + (i % 3) * 0.55;
  }

  // Zero-GC pooled exterior curtain-wall weather array (0..63 = NW wall, 64..127 = NE wall)
  // Layout: [u, v, speedU, speedV, size, phase, variant]
  const extWeatherPool = new Float32Array(MAX_EXT_WEATHER * EXT_WEATHER_STRIDE);
  for (let i = 0; i < MAX_EXT_WEATHER; i++) {
    const b = i * EXT_WEATHER_STRIDE;
    const h1 = ((i * 2654435761) >>> 0) / 4294967295;
    const h2 = (((i + 37) * 2246822519) >>> 0) / 4294967295;
    const h3 = (((i + 91) * 3266489917) >>> 0) / 4294967295;
    extWeatherPool[b] = h1; // u in [0, 1)
    extWeatherPool[b + 1] = h2; // v in [0, 1)
    extWeatherPool[b + 2] = 0.72 + h3 * 0.56; // speedU multiplier
    extWeatherPool[b + 3] = 0.75 + ((i * 17) % 11) * 0.048; // speedV multiplier
    extWeatherPool[b + 4] = 0.75 + (i % 4) * 0.34; // size scale
    extWeatherPool[b + 5] = h3 * Math.PI * 2; // phase offset
    extWeatherPool[b + 6] = i % 3; // color / layer variant (0, 1, 2)
  }

  // Scratch RGB buffers for zero-GC exterior sky/sea strip updates
  const scratchSkyTop = [0, 0, 0];
  const scratchSkyBot = [0, 0, 0];
  const scratchSeaFar = [0, 0, 0];
  const scratchSeaNear = [0, 0, 0];

  const bokehDots = Array.from({ length: 24 }, (_, i) => ({
    u: 0.05 + (i / 24) * 0.9 + Math.sin(i * 4.1) * 0.02,
    v: 0.24 + ((i * 37) % 58) / 100,
    r: 3.8 + (i % 5) * 2.4,
    col: i % 3 === 0 ? [255, 206, 134] : i % 3 === 1 ? [146, 198, 255] : [255, 168, 132],
    phase: i * 1.1,
  }));

  // Restrained distant lightning glow envelope (100-150ms smooth fade, comfortable on eyes)
  let lightningFlash = 0;
  let lightningAge = 1;
  let lightningDuration = 0.13;
  let lightningPeak = 0;
  let nextLightningAt = 0;
  let fireworksUntil = 0;
  let nextFireworkAt = 0;

  // Zero-GC Pre-allocated Entity Pool & Flat Topological AABB Sort Workspace
  const entityPool = Array.from({ length: MAX_ENTITIES }, () => ({
    kind: 0,
    ref: null,
    idx: 0,
    x0: 0,
    x1: 0,
    y0: 0,
    y1: 0,
    depth: 0,
  }));
  let entityCount = 0;
  const entityOrder = new Int32Array(MAX_ENTITIES);
  const adjHead = new Int32Array(MAX_ENTITIES);
  const adjTo = new Int32Array(MAX_TOPO_EDGES);
  const adjNext = new Int32Array(MAX_TOPO_EDGES);
  const topoState = new Uint8Array(MAX_ENTITIES);
  const topoOut = new Int32Array(MAX_ENTITIES);
  const occupiedSlotsScratch = new Set();

  // Zero-GC Overlay Scratch Arrays
  const placedRectsScratch = [];
  const bubbleCandidatesScratch = [];
  const sortedActorsScratch = [];
  const trophySlotMapScratch = new Map();

  // Viewport / RAF / lifecycle state
  let dpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
  let canvasCssW = 0;
  let canvasCssH = 0;
  let rafId = 0;
  let running = false;
  let paused = false;
  let destroyed = false;
  let simTime = 0;
  let lastFrameMs = 0;
  let reducedMotion = prefersReducedMotion();
  let viewportDebounceTimer = 0;
  let lastViewportSummaryKey = "";
  let stripUserInteractedAt = 0;

  // Diorama world bounds in isometric world pixels
  const WORLD_BOUNDS = (() => {
    const c00 = isoToWorld(0, 0, WALL_H);
    const c10 = isoToWorld(ISO_COLS, 0, 0);
    const c01 = isoToWorld(0, ISO_ROWS, 0);
    const c11 = isoToWorld(ISO_COLS, ISO_ROWS, -PLINTH_H);
    return {
      minX: c01.x - 68,
      maxX: c10.x + 68,
      minY: c00.y - 44,
      maxY: c11.y + 72,
      centerX: (c01.x + c10.x) * 0.5,
      centerY: (c00.y + c11.y) * 0.5 + 16,
    };
  })();

  // ============================================================================
  // Camera Setup (`createMapCamera`)
  // ============================================================================

  const camera = createMapCamera({
    minScale: 0.42,
    maxScale: 2.35,
    flyMinScale: 0.48,
    flyMaxScale: 2.25,
    wheelMode: "smooth",
    wheelCommitDelay: 110,
    inertiaPointers: "all",
    snapToDevicePixel: false,
    elasticGive: 72,
    isActive: () => !destroyed && !paused,
    getWorldBounds: () => {
      if (stripMode) {
        return {
          minX: WORLD_BOUNDS.minX + 30,
          maxX: WORLD_BOUNDS.maxX - 30,
          minY: WORLD_BOUNDS.centerY - 120,
          maxY: WORLD_BOUNDS.centerY + 135,
          padX: 36,
          padY: 16,
        };
      }
      return {
        minX: WORLD_BOUNDS.minX,
        maxX: WORLD_BOUNDS.maxX,
        minY: WORLD_BOUNDS.minY,
        maxY: WORLD_BOUNDS.maxY,
        padX: 80,
        padY: 64,
      };
    },
    onGesture: () => {
      stripUserInteractedAt = nowMsSafe();
    },
    onCommit: () => {
      scheduleViewportSummary();
    },
    onGestureStart: () => {
      stripUserInteractedAt = nowMsSafe();
      if (hoveredHit) {
        hoveredHit = null;
        callbacks.onHoverChange?.(null);
      }
    },
  });
  const cam = camera.cam;
  let cameraScaleMin = 0.42;
  let cameraScaleMax = 2.35;

  function applyCameraScaleLimits(lo, hi) {
    cameraScaleMin = lo;
    cameraScaleMax = hi;
    camera.setScaleLimits(lo, hi);
  }

  function worldToScreen(wx, wy) {
    return camera.worldToScreen(wx, wy);
  }

  function isoToScreen(ix, iy, iz = 0) {
    const w = isoToWorld(ix, iy, iz);
    return camera.worldToScreen(w.x, w.y);
  }

  function computeOverviewScale() {
    const w = Math.max(160, canvasCssW || 1280);
    const h = Math.max(120, canvasCssH || 720);
    const padX = stripMode ? 16 : 36;
    const padY = stripMode ? 12 : Math.min(126, h * 0.17);
    const availW = Math.max(120, w - padX);
    const availH = Math.max(80, h - padY);
    const worldW = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX;
    const worldH = WORLD_BOUNDS.maxY - WORLD_BOUNDS.minY;
    return clamp(Math.min(availW / worldW, availH / worldH), 0.46, 1.38);
  }

  // ============================================================================
  // Dynamic Geometry Compiler & Offscreen HiDPI Sprite Baking
  // ============================================================================

  function makeResidentAnchorsRecord(officeLayout) {
    const rec = {};
    if (Array.isArray(officeLayout.residentAnchors)) {
      for (const a of officeLayout.residentAnchors) {
        if (a && a.residentId) rec[a.residentId] = a;
      }
    } else if (officeLayout.residentAnchors && typeof officeLayout.residentAnchors === "object") {
      Object.assign(rec, officeLayout.residentAnchors);
    }
    return rec;
  }

  function buildLayoutGeometry(officeLayout) {
    const theme = officeLayout.theme || OFFICE_THEMES[officeLayout.themeId] || OFFICE_THEMES.nordic;
    const colors = theme.colors;

    const desks = (officeLayout.desks || []).map((d, idx) => {
      const box = rectToIso(d);
      const seat = tileCenterToIso(d.chairX, d.chairY);
      const lamp = floorGridToIso(d.lampX + 0.5, d.lampY + 0.35, ISO_COLS, ISO_ROWS);
      if (!chairAngles.has(d.id)) chairAngles.set(d.id, 0.28);
      return {
        ...d,
        index: idx,
        x0: box.x0 + 0.04,
        y0: box.y0 + 0.04,
        x1: box.x1 - 0.04,
        y1: box.y1 - 0.03,
        w: Math.max(0.6, box.w - 0.08),
        d: Math.max(0.45, box.d - 0.07),
        seatIx: seat.ix,
        seatIy: seat.iy,
        lampIx: lamp.ix,
        lampIy: lamp.iy,
      };
    });

    const mr = officeLayout.meetingRoom;
    const mrBox = rectToIso(mr);
    const wallW = floorGridToIso(mr.gx + 0.5, mr.gy, ISO_COLS, ISO_ROWS).ix;
    const wallE = floorGridToIso(mr.gx + mr.gw - 0.5, mr.gy, ISO_COLS, ISO_ROWS).ix;
    const wallN = floorGridToIso(mr.gx, mr.gy + 0.5, ISO_COLS, ISO_ROWS).iy;
    const wallS = floorGridToIso(mr.gx, mr.gy + mr.gh - 0.5, ISO_COLS, ISO_ROWS).iy;
    const midY = (wallN + wallS) * 0.5;
    const midX = (wallW + wallE) * 0.5;
    const doorX0 = floorGridToIso(mr.door.gx, mr.door.gy, ISO_COLS, ISO_ROWS).ix;
    const doorX1 = floorGridToIso(mr.door.gx + mr.door.width, mr.door.gy, ISO_COLS, ISO_ROWS).ix;

    const glassSegments = [];
    const pad = 0.03;
    glassSegments.push(
      { id: "gl_w1", x0: wallW - pad, x1: wallW + pad, y0: wallN, y1: midY, ax: wallW, ay: wallN, bx: wallW, by: midY, isDoorEdge: false },
      { id: "gl_w2", x0: wallW - pad, x1: wallW + pad, y0: midY, y1: wallS, ax: wallW, ay: midY, bx: wallW, by: wallS, isDoorEdge: false },
      { id: "gl_e1", x0: wallE - pad, x1: wallE + pad, y0: wallN, y1: midY, ax: wallE, ay: wallN, bx: wallE, by: midY, isDoorEdge: false },
      { id: "gl_e2", x0: wallE - pad, x1: wallE + pad, y0: midY, y1: wallS, ax: wallE, ay: midY, bx: wallE, by: wallS, isDoorEdge: false },
    );
    if (mr.door.side === "south") {
      glassSegments.push(
        { id: "gl_n1", x0: wallW, x1: midX, y0: wallN - pad, y1: wallN + pad, ax: wallW, ay: wallN, bx: midX, by: wallN, isDoorEdge: false },
        { id: "gl_n2", x0: midX, x1: wallE, y0: wallN - pad, y1: wallN + pad, ax: midX, ay: wallN, bx: wallE, by: wallN, isDoorEdge: false },
        { id: "gl_s1", x0: wallW, x1: doorX0, y0: wallS - pad, y1: wallS + pad, ax: wallW, ay: wallS, bx: doorX0, by: wallS, isDoorEdge: true },
        { id: "gl_s2", x0: doorX1, x1: wallE, y0: wallS - pad, y1: wallS + pad, ax: doorX1, ay: wallS, bx: wallE, by: wallS, isDoorEdge: false },
      );
    } else {
      glassSegments.push(
        { id: "gl_n1", x0: wallW, x1: doorX0, y0: wallN - pad, y1: wallN + pad, ax: wallW, ay: wallN, bx: doorX0, by: wallN, isDoorEdge: true },
        { id: "gl_n2", x0: doorX1, x1: wallE, y0: wallN - pad, y1: wallN + pad, ax: doorX1, ay: wallN, bx: wallE, by: wallN, isDoorEdge: false },
        { id: "gl_s1", x0: wallW, x1: midX, y0: wallS - pad, y1: wallS + pad, ax: wallW, ay: wallS, bx: midX, by: wallS, isDoorEdge: false },
        { id: "gl_s2", x0: midX, x1: wallE, y0: wallS - pad, y1: wallS + pad, ax: midX, ay: wallS, bx: wallE, by: wallS, isDoorEdge: false },
      );
    }

    const tableRect = rectToIso(mr.table.solidRect);
    const meetingChairs = (mr.chairs || []).map((c) => {
      const p = tileCenterToIso(c.gx, c.gy);
      return { ...c, ix: p.ix, iy: p.iy, face: gridDirToIsoFace(c.facing) };
    });
    const sprintPos = floorGridToIso(mr.sprintBoard.gx + 0.5, mr.sprintBoard.gy + 0.5, ISO_COLS, ISO_ROWS);

    const meetingRoom = {
      ...mr,
      box: mrBox,
      wallW,
      wallE,
      wallN,
      wallS,
      glassSegments,
      table: {
        ...mr.table,
        ...tableRect,
        rx: Math.min(1.02, tableRect.w * 0.48),
        ry: Math.min(0.58, tableRect.d * 0.72),
      },
      chairs: meetingChairs,
      sprintBoard: {
        ...mr.sprintBoard,
        ix: sprintPos.ix,
        iy: mr.door.side === "south" ? wallS + 0.04 : wallN - 0.04,
      },
    };

    const eb = officeLayout.espressoBar;
    const ebBox = rectToIso(eb);
    const credBox = rectToIso(eb.credenza);
    const counterBox = rectToIso(eb.counter);
    const stools = (eb.stools || []).map((s) => {
      const p = tileCenterToIso(s.gx, s.gy);
      return { ...s, ix: p.ix, iy: p.iy };
    });
    const pendants = (eb.pendants || []).map((p) => {
      const ip = tileCenterToIso(p.gx, p.gy);
      return { gx: p.gx, gy: p.gy, ix: ip.ix, iy: counterBox.cy };
    });
    const bistroTable = eb.bistroTable
      ? {
          ...eb.bistroTable,
          box: rectToIso(eb.bistroTable.solidRect),
          chairs: (eb.bistroTable.chairs || []).map((c) => {
            const p = tileCenterToIso(c.gx, c.gy);
            return { ...c, ix: p.ix, iy: p.iy, face: gridDirToIsoFace(c.facing) };
          }),
        }
      : null;
    const espressoBar = {
      ...eb,
      box: ebBox,
      credenza: {
        ...credBox,
        x0: credBox.x0 + 0.05,
        y0: credBox.y0 + 0.04,
        x1: credBox.x1 - 0.05,
        y1: credBox.y1 - 0.04,
        w: Math.max(0.8, credBox.w - 0.1),
        d: Math.max(0.45, credBox.d - 0.08),
      },
      counter: {
        ...counterBox,
        x0: counterBox.x0 + 0.04,
        y0: counterBox.y0 + 0.02,
        x1: counterBox.x1 - 0.04,
        y1: counterBox.y1 - 0.02,
        w: Math.max(0.9, counterBox.w - 0.08),
        d: Math.max(0.50, counterBox.d - 0.04),
      },
      stools,
      pendants,
      bistroTable,
      machinePos: { ix: counterBox.x0 + counterBox.w * 0.34, iy: counterBox.cy },
    };

    const lg = officeLayout.lounge;
    const rugBox = rectToIso(lg.rug);
    const sofaBox = rectToIso(lg.sofa);
    const ctBox = rectToIso(lg.coffeeTable);
    const poufs = (lg.seats || [])
      .filter((s) => s.id.startsWith("pouf_"))
      .map((s) => {
        const p = tileCenterToIso(s.gx, s.gy);
        return { ...s, ix: p.ix, iy: p.iy };
      });
    const lounge = {
      ...lg,
      rug: rugBox,
      sofa: {
        ...sofaBox,
        x0: sofaBox.x0 + 0.04,
        y0: sofaBox.y0 + 0.03,
        x1: sofaBox.x1 - 0.04,
        y1: sofaBox.y1 - 0.02,
        w: Math.max(0.9, sofaBox.w - 0.08),
        d: Math.max(0.55, sofaBox.d - 0.05),
      },
      coffeeTable: {
        ...ctBox,
        x0: ctBox.x0 + 0.05,
        y0: ctBox.y0 + 0.05,
        x1: ctBox.x1 - 0.05,
        y1: ctBox.y1 - 0.05,
        w: Math.max(0.6, ctBox.w - 0.1),
        d: Math.max(0.45, ctBox.d - 0.1),
      },
      poufs,
    };

    const wb = officeLayout.whiteboard;
    const wbBox = rectToIso(wb);
    const whiteboard = {
      ...wb,
      ...wbBox,
      x0: wbBox.x0 + 0.06,
      x1: wbBox.x1 - 0.06,
      w: Math.max(0.8, wbBox.w - 0.12),
      midY: wbBox.cy,
    };

    const ts = officeLayout.trophyShelf;
    const tsBox = rectToIso(ts);
    const pedestals = (ts.pedestals || []).map((ped) => {
      const p = floorGridToIso(ped.gx, ped.gy, ISO_COLS, ISO_ROWS);
      return { ...ped, ix: p.ix, iy: p.iy };
    });
    const trophyShelf = {
      ...ts,
      ...tsBox,
      x0: tsBox.x0 + 0.05,
      y0: tsBox.y0 + 0.06,
      x1: tsBox.x1 - 0.05,
      y1: tsBox.y1 - 0.06,
      w: Math.max(1.0, tsBox.w - 0.1),
      d: Math.max(0.42, tsBox.d - 0.12),
      pedestals,
    };

    const plants = (officeLayout.plants || []).map((pl, idx) => {
      const p = tileCenterToIso(pl.gx, pl.gy);
      return {
        ...pl,
        ix: p.ix,
        iy: p.iy,
        phase: idx * 1.37 + (hashStr(pl.id) % 100) * 0.06,
      };
    });

    const dec = officeLayout.decor || {
      wallClock: { gx: 13, gy: 2, wall: "north" },
      framedArt: [],
      floorLamp: { gx: 23, gy: 16 },
    };
    const floorLampIso = tileCenterToIso(dec.floorLamp.gx, dec.floorLamp.gy);
    const wallClockIx = floorGridToIso(dec.wallClock.gx + 0.5, OFFICE_FLOOR_BOUNDS.minY, ISO_COLS, ISO_ROWS).ix;
    const framedArt = (dec.framedArt || []).map((art) => {
      const a0 = floorGridToIso(art.gx, OFFICE_FLOOR_BOUNDS.minY, ISO_COLS, ISO_ROWS).ix;
      const a1 = floorGridToIso(art.gx + (art.gw || 1), OFFICE_FLOOR_BOUNDS.minY, ISO_COLS, ISO_ROWS).ix;
      return { ...art, ix0: a0 + 0.1, ix1: a1 - 0.1 };
    });

    const northWindows = [];
    const westWindows = [];
    for (const w of officeLayout.windows || []) {
      if (w.side === "north") {
        const s0 = floorGridToIso(w.start, OFFICE_FLOOR_BOUNDS.minY, ISO_COLS, ISO_ROWS).ix;
        const s1 = floorGridToIso(w.start + w.length, OFFICE_FLOOR_BOUNDS.minY, ISO_COLS, ISO_ROWS).ix;
        northWindows.push({ ...w, s0, s1 });
      } else {
        const s0 = floorGridToIso(OFFICE_FLOOR_BOUNDS.minX, w.start, ISO_COLS, ISO_ROWS).iy;
        const s1 = floorGridToIso(OFFICE_FLOOR_BOUNDS.minX, w.start + w.length, ISO_COLS, ISO_ROWS).iy;
        westWindows.push({ ...w, s0, s1 });
      }
    }

    const interactiveZones = (officeLayout.interactiveZones || []).map((z) => ({
      ...z,
      isoBounds: rectToIso(z.bounds),
    }));

    return {
      theme,
      colors,
      exteriorView: officeLayout.exteriorView || theme.exteriorView || "city",
      desks,
      meetingRoom,
      espressoBar,
      lounge,
      whiteboard,
      trophyShelf,
      plants,
      decor: {
        wallClockIx,
        framedArt,
        floorLamp: { ...dec.floorLamp, ix: floorLampIso.ix, iy: floorLampIso.iy },
      },
      northWindows,
      westWindows,
      interactiveZones,
      plankPalette: [
        colors.floorHighlight,
        colors.floorBase,
        colors.floorAlt,
        shadeHex(colors.floorBase, -0.025),
        shadeHex(colors.floorHighlight, -0.015),
      ],
    };
  }

  // Helper to bake any world-space vector draw callback into a 2x HiDPI offscreen sprite
  function bakeWorldSprite(minX, minY, maxX, maxY, drawFn) {
    const w = Math.max(4, Math.ceil(maxX - minX));
    const h = Math.max(4, Math.ceil(maxY - minY));
    const off = createOffscreenCanvas(w * CACHE_SCALE, h * CACHE_SCALE);
    if (!off) return null;
    const { canvas: c, ctx: g } = off;
    g.setTransform(CACHE_SCALE, 0, 0, CACHE_SCALE, -minX * CACHE_SCALE, -minY * CACHE_SCALE);
    drawFn(g);
    return { canvas: c, ox: minX, oy: minY, w, h };
  }

  function blitSprite(sp) {
    if (!sp) return false;
    ctx.drawImage(sp.canvas, sp.ox, sp.oy, sp.w, sp.h);
    return true;
  }

  // ---- High-Craft Architectural & Furniture Painters (Rendered ONCE into 2x Cache!) ----

  function paintStaticFloorAndPlinth(g) {
    const c = geo.colors;
    const c00 = isoToWorld(0, 0, 0);
    const c10 = isoToWorld(ISO_COLS, 0, 0);
    const c11 = isoToWorld(ISO_COLS, ISO_ROWS, 0);
    const c01 = isoToWorld(0, ISO_ROWS, 0);

    // Floating diorama dual drop shadow
    g.save();
    g.translate(0, 30);
    drawPolyOn(g, [c00, c10, c11, c01], "rgba(18, 20, 28, 0.14)");
    g.translate(0, 14);
    drawPolyOn(g, [c00, c10, c11, c01], "rgba(18, 20, 28, 0.07)");
    g.restore();

    // Thick architectural cutaway plinth slab
    const b10 = isoToWorld(ISO_COLS, 0, -PLINTH_H);
    const b11 = isoToWorld(ISO_COLS, ISO_ROWS, -PLINTH_H);
    const b01 = isoToWorld(0, ISO_ROWS, -PLINTH_H);
    drawPolyOn(g, [c01, c11, b11, b01], c.plinthFront, c.plinthDeep, 0.9);
    drawPolyOn(g, [c10, c11, b11, b10], c.plinthDeep, shadeHex(c.plinthDeep, -0.14), 0.9);

    // Thin cream reveal trim strip + brass plinth shadow hairline
    const t10 = isoToWorld(ISO_COLS, 0, -0.10);
    const t11 = isoToWorld(ISO_COLS, ISO_ROWS, -0.10);
    const t01 = isoToWorld(0, ISO_ROWS, -0.10);
    drawPolyOn(g, [c01, c11, t11, t01], c.wallPlaster);
    drawPolyOn(g, [c10, c11, t11, t10], c.wallShade);
    g.strokeStyle = hexAlpha(c.wallTrim, 0.45);
    g.lineWidth = 1.0;
    g.beginPath();
    g.moveTo(t01.x, t01.y); g.lineTo(t11.x, t11.y); g.lineTo(t10.x, t10.y);
    g.stroke();

    // Base floor surface
    drawPolyOn(g, [c00, c10, c11, c01], c.floorBase);

    g.save();
    g.beginPath();
    g.moveTo(c00.x, c00.y); g.lineTo(c10.x, c10.y); g.lineTo(c11.x, c11.y); g.lineTo(c01.x, c01.y);
    g.closePath();
    g.clip();

    // Procedural Oak Floorboards with subtle woodgrain sheen highlights & staggered bevel seams!
    const plankW = 0.5;
    const plankStroke = hexAlpha(c.floorPlankLine, 0.48);
    const hiStroke = hexAlpha("#ffffff", 0.24);
    for (let row = 0; row < ISO_ROWS * 2; row++) {
      const iy0 = row * plankW;
      const offset = (row % 3) * 1.15;
      for (let seg = -1; seg < 7; seg++) {
        const ix0 = Math.max(0, seg * 3.0 + offset);
        const ix1 = Math.min(ISO_COLS, (seg + 1) * 3.0 + offset);
        if (ix1 <= ix0) continue;
        const col = geo.plankPalette[(row * 7 + seg * 3 + 12) % geo.plankPalette.length];
        drawPolyOn(
          g,
          [isoToWorld(ix0, iy0), isoToWorld(ix1, iy0), isoToWorld(ix1, iy0 + plankW), isoToWorld(ix0, iy0 + plankW)],
          col,
          plankStroke,
          0.6,
        );
        // Subtle oak plank sheen highlight along upper plank bevel
        if ((row + seg) % 2 === 0) {
          const ha = isoToWorld(ix0 + 0.12, iy0 + 0.08);
          const hb = isoToWorld(ix1 - 0.12, iy0 + 0.08);
          g.strokeStyle = hiStroke;
          g.lineWidth = 0.65;
          g.beginPath();
          g.moveTo(ha.x, ha.y); g.lineTo(hb.x, hb.y);
          g.stroke();
        }
      }
    }

    // Terrazzo Zone Floor Inlay under Espresso Bar (with subtle mineral floor chips!)
    const eb = geo.espressoBar.box;
    drawPolyOn(g, [isoToWorld(eb.x0, eb.y0), isoToWorld(eb.x1, eb.y0), isoToWorld(eb.x1, eb.y1), isoToWorld(eb.x0, eb.y1)], c.terrazzoBase, hexAlpha(c.terrazzoBorder, 0.78), 1.0);
    g.strokeStyle = hexAlpha(c.terrazzoBorder, 0.42);
    g.lineWidth = 0.65;
    for (let x = eb.x0 + 0.9; x < eb.x1 - 0.1; x += 0.9) {
      const a = isoToWorld(x, eb.y0), b = isoToWorld(x, eb.y1);
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    for (let y = eb.y0 + 0.9; y < eb.y1 - 0.1; y += 0.9) {
      const a = isoToWorld(eb.x0, y), b = isoToWorld(eb.x1, y);
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    const chips = c.terrazzoChips || ["#c9b89e", "#95aa96", "#d99d7a", "#c4c0b8"];
    for (let i = 0; i < 28; i++) {
      const fx = eb.x0 + ((i * 37 + 13) % 92) / 100 * eb.w;
      const fy = eb.y0 + ((i * 53 + 7) % 92) / 100 * eb.d;
      const fp = isoToWorld(fx, fy, 0.004);
      g.fillStyle = hexAlpha(chips[i % chips.length], 0.48);
      g.beginPath();
      g.ellipse(fp.x, fp.y, 1.9, 0.95, 0.25, 0, Math.PI * 2);
      g.fill();
    }

    // Strategy Room Stone / Tatami Floor Inlay + Slim Perimeter Floor Channel
    const mr = geo.meetingRoom;
    drawPolyOn(
      g,
      [isoToWorld(mr.wallW, mr.wallN), isoToWorld(mr.wallE, mr.wallN), isoToWorld(mr.wallE, mr.wallS), isoToWorld(mr.wallW, mr.wallS)],
      c.meetingFloor,
      hexAlpha(c.meetingBorder, 0.72),
      1.0,
    );
    if (layout.themeId === "kyoto") {
      g.strokeStyle = hexAlpha(c.meetingBorder, 0.62);
      g.lineWidth = 0.85;
      const mx = (mr.wallW + mr.wallE) * 0.5;
      const my = (mr.wallN + mr.wallS) * 0.5;
      const a1 = isoToWorld(mx, mr.wallN), b1 = isoToWorld(mx, mr.wallS);
      const a2 = isoToWorld(mr.wallW, my), b2 = isoToWorld(mr.wallE, my);
      g.beginPath();
      g.moveTo(a1.x, a1.y); g.lineTo(b1.x, b1.y);
      g.moveTo(a2.x, a2.y); g.lineTo(b2.x, b2.y);
      g.stroke();
    }

    // Cozy Woven Lounge Rug with Double Border, Rib Texture & Tasseled Fringe!
    const r = geo.lounge.rug;
    drawPolyOn(g, [isoToWorld(r.x0 + 0.08, r.y0 + 0.08), isoToWorld(r.x1 + 0.08, r.y0 + 0.08), isoToWorld(r.x1 + 0.08, r.y1 + 0.08), isoToWorld(r.x0 + 0.08, r.y1 + 0.08)], "rgba(48, 38, 28, 0.09)");
    // Delicate tasseled woven fringe along -ix and +ix ends of the rug!
    g.strokeStyle = shadeHex(c.rugBorder, -0.05);
    g.lineWidth = 1.0;
    for (let fy = r.y0 + 0.14; fy < r.y1 - 0.08; fy += 0.18) {
      const f0 = isoToWorld(r.x0, fy), f1 = isoToWorld(r.x0 - 0.14, fy);
      const e0 = isoToWorld(r.x1, fy), e1 = isoToWorld(r.x1 + 0.14, fy);
      g.beginPath();
      g.moveTo(f0.x, f0.y); g.lineTo(f1.x, f1.y);
      g.moveTo(e0.x, e0.y); g.lineTo(e1.x, e1.y);
      g.stroke();
    }
    drawPolyOn(g, [isoToWorld(r.x0, r.y0), isoToWorld(r.x1, r.y0), isoToWorld(r.x1, r.y1), isoToWorld(r.x0, r.y1)], c.rugBase, c.rugBorder, 1.1);
    drawPolyOn(g, [isoToWorld(r.x0 + 0.26, r.y0 + 0.24), isoToWorld(r.x1 - 0.26, r.y0 + 0.24), isoToWorld(r.x1 - 0.26, r.y1 - 0.24), isoToWorld(r.x0 + 0.26, r.y1 - 0.24)], c.rugInner, hexAlpha(c.rugBorder, 0.68), 0.95);
    g.strokeStyle = hexAlpha(c.rugBorder, 0.34);
    g.lineWidth = 0.7;
    for (let y = r.y0 + 0.48; y < r.y1 - 0.32; y += 0.36) {
      const a = isoToWorld(r.x0 + 0.34, y), b = isoToWorld(r.x1 - 0.34, y);
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }

    // Soft Baseboard & Wall Contact Ambient Occlusion Shadows (Baked ONCE!)
    const aoNW = g.createLinearGradient(isoToWorld(0, ISO_ROWS * 0.5).x, isoToWorld(0, ISO_ROWS * 0.5).y, isoToWorld(1.25, ISO_ROWS * 0.5).x, isoToWorld(1.25, ISO_ROWS * 0.5).y);
    aoNW.addColorStop(0, "rgba(38, 30, 22, 0.20)");
    aoNW.addColorStop(0.28, "rgba(38, 30, 22, 0.08)");
    aoNW.addColorStop(1, "rgba(38, 30, 22, 0)");
    drawPolyOn(g, [isoToWorld(0, 0), isoToWorld(1.25, 0), isoToWorld(1.25, ISO_ROWS), isoToWorld(0, ISO_ROWS)], aoNW);

    const aoNE = g.createLinearGradient(isoToWorld(ISO_COLS * 0.5, 0).x, isoToWorld(ISO_COLS * 0.5, 0).y, isoToWorld(ISO_COLS * 0.5, 1.25).x, isoToWorld(ISO_COLS * 0.5, 1.25).y);
    aoNE.addColorStop(0, "rgba(38, 30, 22, 0.18)");
    aoNE.addColorStop(0.28, "rgba(38, 30, 22, 0.07)");
    aoNE.addColorStop(1, "rgba(38, 30, 22, 0)");
    drawPolyOn(g, [isoToWorld(0, 0), isoToWorld(ISO_COLS, 0), isoToWorld(ISO_COLS, 1.25), isoToWorld(0, 1.25)], aoNE);

    g.restore();

    // Crisp outer rim hairline
    drawPolyOn(g, [c00, c10, c11, c01], null, hexAlpha(c.ink, 0.24), 1.0);
  }

  function paintFramedArtOn(g, art) {
    const c = geo.colors;
    const p0 = isoToWorld(art.ix0, 0.02, 1.52);
    const p1 = isoToWorld(art.ix1, 0.02, 1.52);
    const p2 = isoToWorld(art.ix1, 0.02, 2.68);
    const p3 = isoToWorld(art.ix0, 0.02, 2.68);
    drawPolyOn(g, [p0, p1, p2, p3], "#fdfcf8", c.tableWood, 1.8);
    const ux = p1.x - p0.x, uy = p1.y - p0.y;
    const vx = p3.x - p0.x, vy = p3.y - p0.y;
    const aPt = (u, v) => ({ x: p0.x + ux * u + vx * v, y: p0.y + uy * u + vy * v });
    if (art.variant === "bauhaus") {
      drawPolyOn(g, [aPt(0.14, 0.14), aPt(0.56, 0.14), aPt(0.56, 0.52), aPt(0.14, 0.52)], c.pillowA);
      const cp = aPt(0.64, 0.68);
      g.fillStyle = c.accent;
      g.beginPath(); g.arc(cp.x, cp.y, 6.2, 0, Math.PI * 2); g.fill();
    } else if (art.variant === "botanical") {
      const lp = aPt(0.5, 0.52);
      g.fillStyle = "#5f9368";
      g.beginPath();
      g.ellipse(lp.x - 2, lp.y, 4.5, 9, -0.3, 0, Math.PI * 2);
      g.ellipse(lp.x + 3, lp.y - 3, 3.8, 7, 0.4, 0, Math.PI * 2);
      g.fill();
    } else if (art.variant === "horizon") {
      drawPolyOn(g, [aPt(0.1, 0.52), aPt(0.9, 0.52), aPt(0.9, 0.88), aPt(0.1, 0.88)], hexAlpha(c.accent, 0.35));
      drawPolyOn(g, [aPt(0.1, 0.12), aPt(0.9, 0.12), aPt(0.9, 0.52), aPt(0.1, 0.52)], hexAlpha(c.pillowA, 0.42));
    } else {
      g.strokeStyle = c.ink;
      g.lineWidth = 2.0;
      g.lineCap = "round";
      const s0 = aPt(0.28, 0.72), s1 = aPt(0.72, 0.58), s2 = aPt(0.36, 0.28);
      g.beginPath(); g.moveTo(s0.x, s0.y); g.quadraticCurveTo(s1.x, s1.y, s2.x, s2.y); g.stroke();
    }
  }

  function paintStaticWallFrames(g) {
    const c = geo.colors;
    const thick = 0.24;
    const mullionCol = c.glassMullion;

    function paintOneFrame(isNW) {
      const spanLen = isNW ? ISO_ROWS : ISO_COLS;
      const p0 = isoToWorld(0, 0, 0);
      const p1 = isNW ? isoToWorld(0, ISO_ROWS, 0) : isoToWorld(ISO_COLS, 0, 0);
      const p2 = isNW ? isoToWorld(0, ISO_ROWS, WALL_H) : isoToWorld(ISO_COLS, 0, WALL_H);
      const p3 = isoToWorld(0, 0, WALL_H);

      // Exterior architectural frame thickness
      if (isNW) {
        drawPolyOn(g, [isoToWorld(-thick, 0, WALL_H), isoToWorld(0, 0, WALL_H), isoToWorld(0, ISO_ROWS, WALL_H), isoToWorld(-thick, ISO_ROWS, WALL_H)], c.wallPlaster, c.plinthFront, 0.8);
        drawPolyOn(g, [isoToWorld(-thick, ISO_ROWS, 0), isoToWorld(0, ISO_ROWS, 0), isoToWorld(0, ISO_ROWS, WALL_H), isoToWorld(-thick, ISO_ROWS, WALL_H)], c.wallShade, c.plinthDeep, 0.8);
      } else {
        drawPolyOn(g, [isoToWorld(0, -thick, WALL_H), isoToWorld(ISO_COLS, -thick, WALL_H), isoToWorld(ISO_COLS, 0, WALL_H), isoToWorld(0, 0, WALL_H)], c.wallPlaster, c.plinthFront, 0.8);
        drawPolyOn(g, [isoToWorld(ISO_COLS, -thick, 0), isoToWorld(ISO_COLS, 0, 0), isoToWorld(ISO_COLS, 0, WALL_H), isoToWorld(ISO_COLS, -thick, WALL_H)], c.wallShade, c.plinthDeep, 0.8);
      }

      g.save();
      g.beginPath();
      g.moveTo(p0.x, p0.y); g.lineTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); g.lineTo(p3.x, p3.y);
      g.closePath();
      g.clip();

      // Crisp diagonal glass reflection sheen bands
      for (let k = 0; k < 3; k++) {
        const u = 0.14 + k * 0.30;
        const a = isNW ? isoToWorld(0, u * spanLen, WALL_H) : isoToWorld(u * spanLen, 0, WALL_H);
        const b = isNW ? isoToWorld(0, (u + 0.065) * spanLen, WALL_H) : isoToWorld((u + 0.065) * spanLen, 0, WALL_H);
        const cc = isNW ? isoToWorld(0, (u + 0.16) * spanLen, 0) : isoToWorld((u + 0.16) * spanLen, 0, 0);
        const d = isNW ? isoToWorld(0, (u + 0.095) * spanLen, 0) : isoToWorld((u + 0.095) * spanLen, 0, 0);
        drawPolyOn(g, [a, b, cc, d], "rgba(255, 255, 255, 0.14)");
      }

      // Low Warm Architectural Baseboard / Knee Wall + Top Oak Sill Strip + Shadow!
      const kb2 = isNW ? isoToWorld(0, ISO_ROWS, 0.42) : isoToWorld(ISO_COLS, 0, 0.42);
      const kb3 = isoToWorld(0, 0, 0.42);
      drawPolyOn(g, [p0, p1, kb2, kb3], isNW ? c.wallPlaster : c.wallShade, hexAlpha(c.ink, 0.18), 0.8);
      // Warm oak window sill ledge & baseboard skirting shadow
      g.strokeStyle = c.deskEdge;
      g.lineWidth = 2.0;
      g.beginPath(); g.moveTo(kb3.x, kb3.y); g.lineTo(kb2.x, kb2.y); g.stroke();
      g.strokeStyle = hexAlpha(c.ink, 0.24);
      g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(p0.x, p0.y); g.lineTo(p1.x, p1.y); g.stroke();

      // Solid Plaster Piers & Graphite Mullions
      const wins = isNW ? geo.westWindows : geo.northWindows;
      const solidCol = isNW ? c.wallPlaster : c.wallShade;
      const solidStroke = hexAlpha(c.plinthDeep, 0.65);
      let cursor = 0;
      for (const w of wins) {
        if (w.s0 > cursor + 0.05) {
          const sA = isNW ? isoToWorld(0, cursor, 0) : isoToWorld(cursor, 0, 0);
          const sB = isNW ? isoToWorld(0, w.s0, 0) : isoToWorld(w.s0, 0, 0);
          const sC = isNW ? isoToWorld(0, w.s0, WALL_H) : isoToWorld(w.s0, 0, WALL_H);
          const sD = isNW ? isoToWorld(0, cursor, WALL_H) : isoToWorld(cursor, 0, WALL_H);
          drawPolyOn(g, [sA, sB, sC, sD], solidCol, solidStroke, 0.8);
        }
        g.strokeStyle = mullionCol;
        g.lineWidth = 2.2;
        const mCount = Math.max(1, (w.mullions || 2) + 1);
        for (let mi = 0; mi <= mCount; mi++) {
          const pos = lerp(w.s0, w.s1, mi / mCount);
          const ma = isNW ? isoToWorld(0, pos, 0.42) : isoToWorld(pos, 0, 0.42);
          const mb = isNW ? isoToWorld(0, pos, WALL_H) : isoToWorld(pos, 0, WALL_H);
          g.beginPath(); g.moveTo(ma.x, ma.y); g.lineTo(mb.x, mb.y); g.stroke();
        }
        g.lineWidth = 1.65;
        const trA = isNW ? isoToWorld(0, w.s0, 3.08) : isoToWorld(w.s0, 0, 3.08);
        const trB = isNW ? isoToWorld(0, w.s1, 3.08) : isoToWorld(w.s1, 0, 3.08);
        g.beginPath(); g.moveTo(trA.x, trA.y); g.lineTo(trB.x, trB.y); g.stroke();
        cursor = w.s1;
      }
      if (cursor < spanLen - 0.05) {
        const sA = isNW ? isoToWorld(0, cursor, 0) : isoToWorld(cursor, 0, 0);
        const sB = isNW ? isoToWorld(0, spanLen, 0) : isoToWorld(spanLen, 0, 0);
        const sC = isNW ? isoToWorld(0, spanLen, WALL_H) : isoToWorld(spanLen, 0, WALL_H);
        const sD = isNW ? isoToWorld(0, cursor, WALL_H) : isoToWorld(cursor, 0, WALL_H);
        drawPolyOn(g, [sA, sB, sC, sD], solidCol, solidStroke, 0.8);
      }

      if (!isNW) {
        for (const art of geo.decor.framedArt) paintFramedArtOn(g, art);
      }
      g.restore();

      // Header rail
      g.strokeStyle = mullionCol;
      g.lineWidth = 2.6;
      g.beginPath(); g.moveTo(p3.x, p3.y); g.lineTo(p2.x, p2.y); g.stroke();
    }

    paintOneFrame(true);
    paintOneFrame(false);
    const cBot = isoToWorld(0, 0, 0), cTop = isoToWorld(0, 0, WALL_H);
    g.strokeStyle = mullionCol;
    g.lineWidth = 4.0;
    g.beginPath(); g.moveTo(cBot.x, cBot.y); g.lineTo(cTop.x, cTop.y); g.stroke();
  }

  function paintDeskBaseOn(g, desk) {
    const c = geo.colors;
    const { x0: gx, y0: gy, w, d } = desk;

    // Ground soft contact shadow
    drawPolyOn(g, [isoToWorld(gx + 0.06, gy + 0.08), isoToWorld(gx + w + 0.10, gy + 0.08), isoToWorld(gx + w + 0.10, gy + d + 0.12), isoToWorld(gx + 0.06, gy + d + 0.12)], "rgba(38, 30, 22, 0.11)");

    // Tapered desk legs + rear cable crossbar
    const legH = 0.72;
    const inset = 0.09;
    g.strokeStyle = shadeHex(c.deskEdge, -0.22);
    g.lineWidth = 2.5;
    g.lineCap = "round";
    for (const [lx, ly] of [[gx + inset, gy + inset], [gx + w - inset, gy + inset], [gx + inset, gy + d - inset], [gx + w - inset, gy + d - inset]]) {
      const a = isoToWorld(lx, ly, 0), b = isoToWorld(lx, ly, legH);
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    g.lineWidth = 1.6;
    const cbA = isoToWorld(gx + inset, gy + inset, 0.42), cbB = isoToWorld(gx + w - inset, gy + inset, 0.42);
    g.beginPath(); g.moveTo(cbA.x, cbA.y); g.lineTo(cbB.x, cbB.y); g.stroke();

    // Pale-oak desktop slab + subtle woodgrain highlight lines
    drawIsoBoxOn(g, gx, gy, legH, w, d, 0.10, c.deskHighlight, c.deskTop, c.deskEdge, hexAlpha(c.ink, 0.22), 0.78);
    g.strokeStyle = "rgba(255,255,255,0.28)";
    g.lineWidth = 0.7;
    const gA = isoToWorld(gx + 0.08, gy + d * 0.22, legH + 0.102);
    const gB = isoToWorld(gx + w - 0.08, gy + d * 0.22, legH + 0.102);
    g.beginPath(); g.moveTo(gA.x, gA.y); g.lineTo(gB.x, gB.y); g.stroke();

    // Felt desk mat
    drawPolyOn(g, [isoToWorld(gx + w * 0.21, gy + d * 0.34, 0.83), isoToWorld(gx + w * 0.80, gy + d * 0.34, 0.83), isoToWorld(gx + w * 0.80, gy + d * 0.86, 0.83), isoToWorld(gx + w * 0.21, gy + d * 0.86, 0.83)], "#d7dfd8", "rgba(95, 112, 98, 0.28)", 0.55);

    // Slim mechanical keyboard with crisp micro keycap rows
    const kx = gx + w * 0.28, ky = gy + d * 0.54, kw = w * 0.36, kd = d * 0.25;
    drawIsoBoxOn(g, kx, ky, 0.83, kw, kd, 0.032, "#f7f7f5", "#dcdfe4", "#c9cdd4", "rgba(90,98,112,0.24)", 0.45);
    g.strokeStyle = "rgba(110, 118, 134, 0.36)";
    g.lineWidth = 0.6;
    for (let r = 0.28; r <= 0.76; r += 0.24) {
      const ka = isoToWorld(kx + 0.04, ky + kd * r, 0.865);
      const kb = isoToWorld(kx + kw - 0.04, ky + kd * r, 0.865);
      g.beginPath(); g.moveTo(ka.x, ka.y); g.lineTo(kb.x, kb.y); g.stroke();
    }

    // Sleek wireless mouse beside keyboard on desk mat!
    const msPos = isoToWorld(gx + w * 0.72, gy + d * 0.66, 0.845);
    g.fillStyle = "#f4f6f9";
    g.strokeStyle = "rgba(80, 90, 108, 0.32)";
    g.lineWidth = 0.55;
    g.beginPath();
    g.ellipse(msPos.x, msPos.y, 3.2, 2.0, -0.45, 0, Math.PI * 2);
    g.fill();
    g.stroke();

    // Ceramic coffee mug with tiny dark coffee surface & handle
    drawIsoCylinderOn(g, gx + w * 0.87, gy + d * 0.56, 0.82, 0.075, 0.12, "#fbf8f2", "#e2dad0", "#cfc5b8", "rgba(100,90,78,0.22)");
    const mugTop = isoToWorld(gx + w * 0.87, gy + d * 0.56, 0.942);
    g.fillStyle = "#6e472b";
    g.beginPath(); g.ellipse(mugTop.x, mugTop.y, 1.9, 1.0, 0, 0, Math.PI * 2); g.fill();

    // Colorful sticky notes pad on desk corner!
    drawIsoBoxOn(g, gx + w * 0.81, gy + d * 0.76, 0.825, 0.14, 0.14, 0.018, "#fef08a", "#fde047", "#eab308", "rgba(161,98,7,0.24)", 0.45);

    // Matte brass articulated desk lamp
    const lx = gx + w * 0.14, ly = gy + d * 0.26;
    drawIsoCylinderOn(g, lx, ly, 0.82, 0.095, 0.035, c.brass, shadeHex(c.brass, -0.15), shadeHex(c.brass, -0.28));
    const lampBase = isoToWorld(lx, ly, 0.86);
    const lampElbow = isoToWorld(lx - 0.05, ly - 0.04, 1.32);
    const lampHead = isoToWorld(lx + 0.14, ly + 0.10, 1.38);
    g.strokeStyle = shadeHex(c.brass, -0.14);
    g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(lampBase.x, lampBase.y); g.lineTo(lampElbow.x, lampElbow.y); g.lineTo(lampHead.x, lampHead.y); g.stroke();
    g.fillStyle = c.brass;
    g.beginPath(); g.ellipse(lampHead.x, lampHead.y, 7.6, 4.6, -0.3, Math.PI, Math.PI * 2); g.closePath(); g.fill();
    g.strokeStyle = shadeHex(c.brass, -0.28); g.lineWidth = 0.65; g.stroke();

    // Studio Display stand, neck & aluminum monitor shell
    const mw = Math.min(0.84, w * 0.56);
    const mx = gx + (w - mw) * 0.5;
    const my = gy + d * 0.18;
    const mh = 0.54;
    drawIsoBoxOn(g, mx + mw * 0.30, my - 0.03, 0.82, mw * 0.40, 0.14, 0.025, "#e3e7ee", "#cbd2dc", "#b6bfcb");
    const neckA = isoToWorld(mx + mw * 0.5, my + 0.02, 0.84);
    const neckB = isoToWorld(mx + mw * 0.5, my + 0.02, 1.02);
    g.strokeStyle = "#bcc4d0"; g.lineWidth = 2.8;
    g.beginPath(); g.moveTo(neckA.x, neckA.y); g.lineTo(neckB.x, neckB.y); g.stroke();
    drawIsoBoxOn(g, mx, my, 1.0, mw, 0.04, mh, "#eef1f6", "#1a2234", "#bcc4d0", "rgba(35,44,60,0.40)", 0.68);
    drawPolyOn(g, [isoToWorld(mx, my + 0.042, 1.0), isoToWorld(mx + mw, my + 0.042, 1.0), isoToWorld(mx + mw, my + 0.042, 1.045), isoToWorld(mx, my + 0.042, 1.045)], "#dce1e9");
    // Tiny neon sticky note perched on lower-right monitor chin!
    const sn = isoToWorld(mx + mw - 0.06, my + 0.048, 1.06);
    g.fillStyle = desk.index % 2 === 0 ? "#fde047" : "#fbcfe8";
    g.fillRect(sn.x - 2.5, sn.y - 2.5, 5.0, 5.0);

    // Personal desk accent (notebook + pen on even desks, mini succulent on odd desks)
    if (desk.index % 2 === 0) {
      drawIsoBoxOn(g, gx + 0.09, gy + d * 0.54, 0.825, 0.22, 0.24, 0.028, "#e9dfd0", c.pillowA, shadeHex(c.pillowA, -0.15), "rgba(95,60,40,0.20)", 0.45);
    } else {
      drawIsoCylinderOn(g, gx + 0.16, gy + d * 0.64, 0.825, 0.075, 0.10, "#e8e1d5", "#d3c9b9", "#bfb4a3");
      const sp = isoToWorld(gx + 0.16, gy + d * 0.64, 0.96);
      g.fillStyle = "#5f9868"; g.beginPath(); g.arc(sp.x, sp.y, 4.2, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#7cb584"; g.beginPath(); g.arc(sp.x + 1.3, sp.y - 1.3, 2.6, 0, Math.PI * 2); g.fill();
    }
  }

  function paintCredenzaOn(g) {
    const c = geo.colors;
    const cr = geo.espressoBar.credenza;
    drawIsoBoxOn(g, cr.x0, cr.y0, 0, cr.w, cr.d, 0.86, c.terrazzoBase, c.wallShade, c.plinthFront, hexAlpha(c.ink, 0.24), 0.82);

    // Cabinet doors & matte-brass handles
    g.strokeStyle = hexAlpha(c.ink, 0.22);
    g.lineWidth = 0.8;
    for (let x = cr.x0 + 0.82; x < cr.x1 - 0.2; x += 0.85) {
      const a = isoToWorld(x, cr.y1, 0.06), b = isoToWorld(x, cr.y1, 0.80);
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      const hA = isoToWorld(x - 0.12, cr.y1 + 0.01, 0.56), hB = isoToWorld(x - 0.12, cr.y1 + 0.01, 0.68);
      g.strokeStyle = c.brass; g.lineWidth = 1.4;
      g.beginPath(); g.moveTo(hA.x, hA.y); g.lineTo(hB.x, hB.y); g.stroke();
      g.strokeStyle = hexAlpha(c.ink, 0.22); g.lineWidth = 0.8;
    }

    // Floating oak wall shelf with ceramic cups & coffee bean canisters
    drawIsoBoxOn(g, cr.x0 + 0.22, cr.y0 - 0.02, 1.82, Math.max(0.8, cr.w - 0.44), 0.28, 0.075, c.deskHighlight, c.deskTop, c.deskEdge, hexAlpha(c.ink, 0.22), 0.65);
    const cupCols = ["#f7f3eb", c.pillowA, c.pillowB, "#f4ede2", "#3d4656", c.brass];
    for (let i = 0; i < 5; i++) {
      const jx = cr.x0 + 0.48 + (i / 4) * Math.max(0.4, cr.w - 0.96);
      drawIsoCylinderOn(g, jx, cr.y0 + 0.12, 1.895, 0.085, 0.18 + (i % 3) * 0.04, cupCols[i % cupCols.length], cupCols[i % cupCols.length], "#b8afa2", "rgba(80,72,62,0.20)");
    }

    // Matte-black gooseneck pour-over kettle with curved spout!
    const kx = cr.x0 + cr.w * 0.20, ky = cr.cy;
    drawIsoCylinderOn(g, kx, ky, 0.86, 0.12, 0.20, "#3a404c", "#2d333e", "#20252e");
    const spA = isoToWorld(kx + 0.10, ky + 0.02, 0.90), spB = isoToWorld(kx + 0.24, ky + 0.08, 1.07);
    g.strokeStyle = "#2d333e"; g.lineWidth = 1.8; g.lineCap = "round";
    g.beginPath(); g.moveTo(spA.x, spA.y); g.quadraticCurveTo(spA.x + 6, spA.y - 2, spB.x, spB.y); g.stroke();

    // Ceramic V60 pour-over dripper & glass carafe
    drawIsoCylinderOn(g, cr.x0 + cr.w * 0.42, cr.cy, 0.86, 0.095, 0.16, "#faf6ef", "#e5ddd2", "#d4cabd");

    // Conical burr espresso bean grinder (clear hopper w/ dark roast coffee beans!)
    const grx = cr.x0 + cr.w * 0.64, gry = cr.cy;
    drawIsoBoxOn(g, grx - 0.12, gry - 0.10, 0.86, 0.24, 0.20, 0.26, "#3f4756", "#2c3340", "#1e2430");
    drawIsoCylinderOn(g, grx, gry, 1.12, 0.11, 0.16, "#4c3222", "#694530", "#3a2518", "rgba(255,255,255,0.45)");

    // Sage ceramic matcha jar
    drawIsoCylinderOn(g, cr.x0 + cr.w * 0.84, cr.cy, 0.86, 0.12, 0.24, "#8da48a", "#789075", "#657c63");
  }

  function paintTerrazzoIslandOn(g) {
    const c = geo.colors;
    const co = geo.espressoBar.counter;
    const h = 0.96;

    drawPolyOn(g, [isoToWorld(co.x0 + 0.08, co.y0 + 0.10), isoToWorld(co.x1 + 0.12, co.y0 + 0.10), isoToWorld(co.x1 + 0.12, co.y1 + 0.14), isoToWorld(co.x0 + 0.08, co.y1 + 0.14)], "rgba(38, 30, 22, 0.13)");

    // Fluted wood cabinet
    drawIsoBoxOn(g, co.x0 + 0.03, co.y0 + 0.03, 0, co.w - 0.06, co.d - 0.06, h - 0.10, c.deskTop, c.counterFront, c.counterFrontShade, hexAlpha(c.ink, 0.26), 0.82);
    g.strokeStyle = hexAlpha(c.tableWoodDark, 0.28);
    g.lineWidth = 0.8;
    for (let sx = co.x0 + 0.18; sx < co.x1 - 0.12; sx += 0.16) {
      const a = isoToWorld(sx, co.y1 - 0.03, 0.04), b = isoToWorld(sx, co.y1 - 0.03, h - 0.12);
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }

    // Terrazzo slab + mineral chips
    drawIsoBoxOn(g, co.x0, co.y0, h - 0.10, co.w, co.d, 0.12, c.terrazzoBase, c.terrazzoBorder, shadeHex(c.terrazzoBorder, -0.10), hexAlpha(c.ink, 0.24), 0.85);
    const chips = c.terrazzoChips || ["#c9b89e", "#95aa96", "#d99d7a", "#c4c0b8"];
    for (let i = 0; i < 14; i++) {
      const u = ((i * 29 + 11) % 88) / 100 + 0.06;
      const v = ((i * 43 + 17) % 72) / 100 + 0.14;
      const sp = isoToWorld(co.x0 + co.w * u, co.y0 + co.d * v, h + 0.025);
      g.fillStyle = chips[i % chips.length];
      g.beginPath(); g.ellipse(sp.x, sp.y, 2.0, 1.0, 0.2, 0, Math.PI * 2); g.fill();
    }

    // Dual-group stainless espresso machine
    const ew = Math.min(0.72, co.w * 0.26);
    const ed = Math.min(0.46, co.d * 0.68);
    const ex = geo.espressoBar.machinePos.ix - ew * 0.5;
    const ey = co.y0 + (co.d - ed) * 0.45;
    drawIsoBoxOn(g, ex, ey, h + 0.02, ew, ed, 0.45, "#eef2f6", "#cfd6df", "#b5bec9", "rgba(62,72,86,0.38)", 0.80);
    drawIsoBoxOn(g, ex + 0.03, ey + 0.03, h + 0.47, ew - 0.06, ed - 0.06, 0.045, "#dfe5ed", "#c6ced9", "#aeb7c4");
    drawIsoCylinderOn(g, ex + ew * 0.30, ey + ed * 0.48, h + 0.515, 0.065, 0.08, "#fcfaf5", "#e5ddd1", "#d4cabe");
    drawIsoCylinderOn(g, ex + ew * 0.66, ey + ed * 0.48, h + 0.515, 0.065, 0.08, "#fcfaf5", "#e5ddd1", "#d4cabe");
    drawPolyOn(g, [isoToWorld(ex + 0.07, ey + ed + 0.005, h + 0.06), isoToWorld(ex + ew - 0.07, ey + ed + 0.005, h + 0.06), isoToWorld(ex + ew - 0.07, ey + ed + 0.005, h + 0.28), isoToWorld(ex + 0.07, ey + ed + 0.005, h + 0.28)], "#242c39");
    for (const u of [0.30, 0.66]) {
      const gh = isoToWorld(ex + ew * u, ey + ed + 0.02, h + 0.25);
      const pf = isoToWorld(ex + ew * u + 0.07, ey + ed + 0.12, h + 0.21);
      g.strokeStyle = "#8a5a36"; g.lineWidth = 1.8; g.lineCap = "round";
      g.beginPath(); g.moveTo(gh.x, gh.y); g.lineTo(pf.x, pf.y); g.stroke();
      g.fillStyle = "#e2e8f0"; g.beginPath(); g.arc(gh.x, gh.y, 2.2, 0, Math.PI * 2); g.fill();
      drawIsoCylinderOn(g, ex + ew * u, ey + ed - 0.02, h + 0.06, 0.055, 0.07, "#fbf8f2", "#dfd8ce", "#ccc3b8");
    }

    // Wooden croissant tray with golden flaky croissants!
    const tx = co.x0 + co.w * 0.60, ty = co.y0 + co.d * 0.38;
    drawIsoBoxOn(g, tx, ty, h + 0.02, 0.42, 0.30, 0.03, "#d4b48a", "#bc9b70", "#a6855c");
    for (const [dx, dy] of [[0.14, 0.14], [0.28, 0.16]]) {
      const cp = isoToWorld(tx + dx, ty + dy, h + 0.065);
      g.fillStyle = "#d98e3b";
      g.strokeStyle = "#9a5a1a";
      g.lineWidth = 0.6;
      g.beginPath(); g.ellipse(cp.x, cp.y, 4.6, 2.5, -0.35, 0, Math.PI * 2); g.fill(); g.stroke();
    }

    // Glass pastry cloche dome with warm scones
    const pdIx = co.x0 + co.w * 0.87, pdIy = co.cy;
    drawIsoCylinderOn(g, pdIx, pdIy, h + 0.02, 0.18, 0.035, "#dfc9aa", "#c8b08d", "#b59b78");
    const pd = isoToWorld(pdIx, pdIy, h + 0.055);
    g.fillStyle = "#c98b4e";
    g.beginPath(); g.ellipse(pd.x - 3.2, pd.y - 1.5, 4.2, 2.8, 0, 0, Math.PI * 2); g.ellipse(pd.x + 3.2, pd.y - 0.8, 4.2, 2.8, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(225, 240, 255, 0.30)";
    g.strokeStyle = "rgba(255, 255, 255, 0.68)";
    g.lineWidth = 0.9;
    g.beginPath(); g.arc(pd.x, pd.y - 0.5, 11, Math.PI, Math.PI * 2); g.closePath(); g.fill(); g.stroke();
  }

  function paintModularSofaOn(g) {
    const c = geo.colors;
    const s = geo.lounge.sofa;
    drawPolyOn(g, [isoToWorld(s.x0 + 0.07, s.y0 + 0.10), isoToWorld(s.x1 + 0.12, s.y0 + 0.10), isoToWorld(s.x1 + 0.12, s.y1 + 0.14), isoToWorld(s.x0 + 0.07, s.y1 + 0.14)], "rgba(38, 30, 22, 0.12)");
    drawIsoBoxOn(g, s.x0 + 0.05, s.y0 + 0.05, 0, s.w - 0.10, s.d - 0.08, 0.15, c.tableWoodHi, c.tableWood, c.tableWoodDark);
    const segW = (s.w - 0.30) / 3;
    for (let i = 0; i < 3; i++) {
      drawIsoBoxOn(g, s.x0 + 0.15 + i * segW, s.y0 + 0.16, 0.15, segW - 0.025, s.d - 0.18, 0.28, c.sofaMain, c.sofaShade, c.sofaDeep, hexAlpha(c.ink, 0.20), 0.72);
    }
    drawIsoBoxOn(g, s.x0, s.y0, 0.15, s.w, 0.22, 0.72, c.sofaMain, c.sofaShade, c.sofaDeep, hexAlpha(c.ink, 0.22), 0.78);
    drawIsoBoxOn(g, s.x0, s.y0, 0.15, 0.16, s.d, 0.52, c.sofaMain, c.sofaShade, c.sofaDeep, hexAlpha(c.ink, 0.20), 0.72);
    drawIsoBoxOn(g, s.x1 - 0.16, s.y0, 0.15, 0.16, s.d, 0.52, c.sofaMain, c.sofaShade, c.sofaDeep, hexAlpha(c.ink, 0.20), 0.72);
    // Cozy ribbed throw blanket draped softly over left armrest!
    drawIsoBoxOn(g, s.x0 - 0.02, s.y0 + 0.18, 0.22, 0.22, s.d * 0.55, 0.46, c.pillowA, shadeHex(c.pillowA, -0.10), shadeHex(c.pillowA, -0.22), hexAlpha(c.ink, 0.20), 0.65);
    // Accent throw pillows
    drawIsoBoxOn(g, s.x0 + 0.26, s.y0 + 0.19, 0.43, 0.28, 0.12, 0.27, c.pillowB, shadeHex(c.pillowB, -0.12), shadeHex(c.pillowB, -0.22), hexAlpha(c.ink, 0.22), 0.65);
    drawIsoBoxOn(g, s.x1 - 0.52, s.y0 + 0.19, 0.43, 0.28, 0.12, 0.27, c.pillowA, shadeHex(c.pillowA, -0.12), shadeHex(c.pillowA, -0.22), hexAlpha(c.ink, 0.22), 0.65);
  }

  function paintCoffeeTableOn(g) {
    const c = geo.colors;
    const ct = geo.lounge.coffeeTable;
    drawPolyOn(g, [isoToWorld(ct.x0 + 0.06, ct.y0 + 0.08), isoToWorld(ct.x1 + 0.08, ct.y0 + 0.08), isoToWorld(ct.x1 + 0.08, ct.y1 + 0.10), isoToWorld(ct.x0 + 0.06, ct.y1 + 0.10)], "rgba(38, 30, 22, 0.12)");
    g.strokeStyle = c.tableWoodDark; g.lineWidth = 2.1;
    for (const [dx, dy] of [[0.10, 0.10], [ct.w - 0.10, 0.10], [0.10, ct.d - 0.10], [ct.w - 0.10, ct.d - 0.10]]) {
      const a = isoToWorld(ct.x0 + dx, ct.y0 + dy, 0), b = isoToWorld(ct.x0 + dx, ct.y0 + dy, 0.36);
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    drawIsoBoxOn(g, ct.x0, ct.y0, 0.34, ct.w, ct.d, 0.085, c.tableWoodHi, c.tableWood, c.tableWoodDark, hexAlpha(c.ink, 0.28), 0.78);
    drawIsoBoxOn(g, ct.x0 + ct.w * 0.12, ct.y0 + ct.d * 0.22, 0.425, ct.w * 0.34, ct.d * 0.50, 0.05, "#f5f1e8", c.accent, shadeHex(c.accent, -0.2), "rgba(40,55,95,0.25)", 0.55);
    drawIsoCylinderOn(g, ct.x0 + ct.w * 0.72, ct.cy, 0.425, 0.16, 0.03, "#ebe4d8", "#d7cec0", "#c6bcb0");
    drawIsoCylinderOn(g, ct.x0 + ct.w * 0.72, ct.cy, 0.455, 0.07, 0.095, "#fcfaf5", "#dfd7cb", "#cec4b6");
  }

  function paintPlantFoliageOn(g, pl) {
    // Baked at local origin (0, 0) = soil center so runtime sway is just 1 shear-transformed drawImage!
    const scale = pl.scale || 1;
    const kind = pl.kind;
    if (kind === "fiddle") {
      g.strokeStyle = "#6c523c"; g.lineWidth = 2.5 * scale; g.lineCap = "round";
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(0, -24 * scale, 0, -48 * scale); g.stroke();
      const leaves = [
        [-12, -20, -0.7, 11.5, 7, "#4b7f52"], [13, -22, 0.65, 11.5, 7, "#5c9463"],
        [-16, -34, -0.45, 13, 8, "#3f7047"], [14, -36, 0.45, 13, 8, "#528959"],
        [-7, -46, -0.25, 12.5, 8, "#69a46e"], [8, -48, 0.25, 12.5, 8, "#568f5e"],
        [0, -56, 0.0, 11, 7.5, "#74b178"],
      ];
      for (const [lx, ly, rot, rx, ry, col] of leaves) {
        g.save();
        g.translate(lx * scale, ly * scale);
        g.rotate(rot);
        g.fillStyle = col;
        g.beginPath(); g.ellipse(0, 0, rx * scale, ry * scale, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "rgba(255,255,255,0.24)"; g.lineWidth = 0.8;
        g.beginPath(); g.moveTo(-rx * 0.6 * scale, 0); g.lineTo(rx * 0.6 * scale, 0); g.stroke();
        g.restore();
      }
    } else if (kind === "olive") {
      g.strokeStyle = "#7a6652"; g.lineWidth = 2.0 * scale; g.lineCap = "round";
      g.beginPath();
      g.moveTo(0, 0); g.quadraticCurveTo(0, -24 * scale, -7 * scale, -44 * scale);
      g.moveTo(0, -20 * scale); g.quadraticCurveTo(6 * scale, -34 * scale, 9 * scale, -50 * scale);
      g.stroke();
      const twigs = [
        [-13, -34, -0.6, "#7f9a82"], [-6, -44, -0.3, "#91ac94"], [-1, -52, 0.1, "#9eb8a0"],
        [10, -40, 0.5, "#759078"], [14, -48, 0.4, "#8aa58d"], [4, -46, -0.1, "#a6c0a8"],
        [-9, -26, -0.8, "#6f8a72"], [8, -30, 0.7, "#829d85"],
      ];
      for (const [lx, ly, rot, col] of twigs) {
        g.save(); g.translate(lx * scale, ly * scale); g.rotate(rot);
        g.fillStyle = col;
        g.beginPath();
        g.ellipse(-3.5, 0, 5.2 * scale, 2.3 * scale, -0.25, 0, Math.PI * 2);
        g.ellipse(3.5, -1, 5.2 * scale, 2.3 * scale, 0.25, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    } else if (kind === "bamboo") {
      const culms = [[-6, -46, "#4d8a55"], [0, -54, "#5da064"], [6, -42, "#3f7848"]];
      for (const [bx, bh, col] of culms) {
        g.strokeStyle = col; g.lineWidth = 2.6 * scale; g.lineCap = "round";
        g.beginPath(); g.moveTo(bx * 0.55 * scale, 0); g.quadraticCurveTo(bx * scale, bh * 0.5 * scale, bx * scale, bh * scale); g.stroke();
        g.fillStyle = shadeHex(col, 0.14);
        const topX = bx * scale, topY = bh * scale;
        g.beginPath();
        g.ellipse(topX - 6 * scale, topY + 2 * scale, 8 * scale, 2.4 * scale, -0.4, 0, Math.PI * 2);
        g.ellipse(topX + 6 * scale, topY + 4 * scale, 8 * scale, 2.4 * scale, 0.4, 0, Math.PI * 2);
        g.ellipse(topX, topY - 2 * scale, 7 * scale, 2.2 * scale, -0.1, 0, Math.PI * 2);
        g.fill();
      }
    } else {
      const fronds = [
        [-16, -15, -0.9, 12.5, 9, "#3b7049"], [16, -14, 0.85, 12.5, 9, "#467d54"],
        [-14, -28, -0.5, 14, 10, "#4e895c"], [14, -29, 0.48, 14, 10, "#5c996a"],
        [0, -35, 0.05, 13.5, 10, "#69a875"],
      ];
      for (const [lx, ly, rot, rx, ry, col] of fronds) {
        const tx = lx * scale, ty = ly * scale;
        g.strokeStyle = "#4b7b55"; g.lineWidth = 1.6 * scale;
        g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(lx * 0.4 * scale, ly * 0.5 * scale, tx, ty); g.stroke();
        g.save(); g.translate(tx, ty); g.rotate(rot);
        g.fillStyle = col;
        g.beginPath(); g.ellipse(0, 0, rx * scale, ry * scale, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = "rgba(230, 250, 225, 0.28)"; g.lineWidth = 0.8;
        g.beginPath(); g.moveTo(-rx * 0.5 * scale, 0); g.lineTo(rx * 0.5 * scale, 0); g.stroke();
        g.restore();
      }
    }
  }

  function paintConfTableBaseOn(g) {
    const c = geo.colors;
    const tb = geo.meetingRoom.table;
    const cx = tb.cx, cy = tb.cy;
    drawIsoShadowOn(g, cx, cy, tb.rx * 1.05, 0.13);
    drawIsoCylinderOn(g, cx - tb.rx * 0.42, cy, 0, 0.15, 0.72, c.deskTop, c.deskEdge, shadeHex(c.deskEdge, -0.15));
    drawIsoCylinderOn(g, cx + tb.rx * 0.42, cy, 0, 0.15, 0.72, c.deskTop, c.deskEdge, shadeHex(c.deskEdge, -0.15));
    const topZ = 0.76, thick = 0.095, steps = 26;
    const topPts = [], botPts = [];
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      topPts.push(isoToWorld(cx + Math.cos(a) * tb.rx, cy + Math.sin(a) * tb.ry, topZ + thick));
      botPts.push(isoToWorld(cx + Math.cos(a) * tb.rx, cy + Math.sin(a) * tb.ry, topZ));
    }
    drawPolyOn(g, botPts, c.deskEdge, hexAlpha(c.ink, 0.25), 0.85);
    drawPolyOn(g, topPts, c.deskHighlight, hexAlpha(c.ink, 0.26), 0.85);
    const hc = isoToWorld(cx, cy, topZ + thick + 0.01);
    g.save();
    g.translate(hc.x, hc.y);
    g.scale(1, 0.5);
    g.beginPath(); g.arc(0, 0, 16, 0, Math.PI * 2);
    g.fillStyle = hexAlpha(c.accent, 0.16); g.fill();
    g.strokeStyle = hexAlpha(c.accent, 0.58); g.lineWidth = 1.3; g.stroke();
    g.restore();
  }

  function paintBarStoolOn(g, ix, iy) {
    const c = geo.colors;
    drawIsoShadowOn(g, ix, iy, 0.20, 0.11);
    const legs = [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]];
    g.strokeStyle = c.tableWood; g.lineWidth = 1.6;
    g.beginPath();
    for (const [dx, dy] of legs) {
      const a = isoToWorld(ix + dx, iy + dy, 0), b = isoToWorld(ix + dx * 0.72, iy + dy * 0.72, 0.60);
      g.moveTo(a.x, a.y); g.lineTo(b.x, b.y);
    }
    g.stroke();
    const fr = isoToWorld(ix, iy, 0.22);
    g.strokeStyle = c.brass; g.lineWidth = 1.05;
    g.beginPath(); g.ellipse(fr.x, fr.y, 8, 4, 0, 0, Math.PI * 2); g.stroke();
    drawIsoCylinderOn(g, ix, iy, 0.58, 0.19, 0.075, c.sofaMain, c.sofaShade, c.sofaDeep, hexAlpha(c.ink, 0.24));
  }

  function paintBistroTableOn(g, bt) {
    const c = geo.colors;
    const cx = bt.box.cx, cy = bt.box.cy;
    drawIsoShadowOn(g, cx, cy, 0.44, 0.12);
    drawIsoCylinderOn(g, cx, cy, 0, 0.08, 0.68, "#4c5464", "#3a404c", "#2a2f3a");
    drawIsoCylinderOn(g, cx, cy, 0.66, 0.40, 0.075, c.terrazzoBase, c.terrazzoBorder, shadeHex(c.terrazzoBorder, -0.12), hexAlpha(c.ink, 0.24));
    drawIsoCylinderOn(g, cx - 0.14, cy + 0.05, 0.735, 0.065, 0.09, "#fcfaf5", "#dfd7cb", "#cfc5b8");
    drawIsoCylinderOn(g, cx + 0.12, cy - 0.04, 0.735, 0.055, 0.13, c.pillowB, shadeHex(c.pillowB, -0.15), shadeHex(c.pillowB, -0.26));
  }

  function paintLoungePoufOn(g, p, idx) {
    const c = geo.colors;
    drawIsoShadowOn(g, p.ix, p.iy, 0.26, 0.11);
    const top = idx % 2 === 0 ? c.sofaMain : shadeHex(c.pillowB, 0.42);
    const side = idx % 2 === 0 ? c.sofaShade : shadeHex(c.pillowB, 0.25);
    drawIsoCylinderOn(g, p.ix, p.iy, 0, 0.23, 0.29, top, side, c.sofaDeep, hexAlpha(c.ink, 0.22));
  }

  function paintFloorLampStemOn(g) {
    const fl = geo.decor.floorLamp;
    const c = geo.colors;
    drawIsoShadowOn(g, fl.ix, fl.iy, 0.22, 0.12);
    drawIsoCylinderOn(g, fl.ix, fl.iy, 0, 0.15, 0.05, c.brass, shadeHex(c.brass, -0.15), shadeHex(c.brass, -0.28));
    const bot = isoToWorld(fl.ix, fl.iy, 0.05);
    const top = isoToWorld(fl.ix, fl.iy, 2.08);
    const head = isoToWorld(fl.ix - 0.14, fl.iy + 0.16, 1.94);
    g.strokeStyle = c.brass; g.lineWidth = 2.0;
    g.beginPath(); g.moveTo(bot.x, bot.y); g.lineTo(top.x, top.y); g.quadraticCurveTo(top.x - 10, top.y - 6, head.x, head.y); g.stroke();
  }

  function paintWhiteboardFrameOn(g) {
    const wb = geo.whiteboard;
    const gx = wb.x0, gy = wb.midY, w = wb.w;
    drawIsoShadowOn(g, gx + w * 0.5, gy + 0.05, Math.min(0.75, w * 0.5), 0.10);
    for (const sx of [gx + 0.06, gx + w - 0.06]) {
      const fA = isoToWorld(sx, gy - 0.18, 0.04), fB = isoToWorld(sx, gy + 0.20, 0.04);
      g.strokeStyle = "#8a94a6"; g.lineWidth = 2.4; g.lineCap = "round";
      g.beginPath(); g.moveTo(fA.x, fA.y); g.lineTo(fB.x, fB.y); g.stroke();
      const pBot = isoToWorld(sx, gy, 0.04), pTop = isoToWorld(sx, gy, 1.96);
      g.strokeStyle = "#d9dee6"; g.lineWidth = 3.0;
      g.beginPath(); g.moveTo(pBot.x, pBot.y); g.lineTo(pTop.x, pTop.y); g.stroke();
      g.strokeStyle = "#8a94a6"; g.lineWidth = 0.85; g.stroke();
    }
    const tr0 = isoToWorld(gx + 0.12, gy + 0.04, 0.55);
    const tr1 = isoToWorld(gx + w - 0.12, gy + 0.04, 0.55);
    g.strokeStyle = "#adb6c4"; g.lineWidth = 2.8;
    g.beginPath(); g.moveTo(tr0.x, tr0.y); g.lineTo(tr1.x, tr1.y); g.stroke();
    for (let mi = 0; mi < 3; mi++) {
      const u = 0.24 + mi * 0.14;
      const ma = { x: lerp(tr0.x, tr1.x, u), y: lerp(tr0.y, tr1.y, u) - 1.5 };
      g.fillStyle = mi === 0 ? "#ef4444" : mi === 1 ? "#3b82f6" : "#10b981";
      g.fillRect(ma.x - 2, ma.y - 1.2, 4.5, 2.0);
    }
  }

  function paintPlantPotOn(g, pl) {
    const { ix, iy, pot, scale = 1 } = pl;
    const potCol = POT_HEX[pot] || POT_HEX.ceramic_cream;
    drawIsoShadowOn(g, ix, iy, 0.30 * scale, 0.13);
    drawIsoCylinderOn(g, ix, iy, 0, 0.22 * scale, 0.40 * scale, potCol.top, potCol.left, potCol.right, "rgba(85,76,66,0.26)");
    const soil = isoToWorld(ix, iy, 0.40 * scale);
    g.fillStyle = "#5c4a3c";
    g.beginPath(); g.ellipse(soil.x, soil.y, 11 * scale, 5.5 * scale, 0, 0, Math.PI * 2); g.fill();
  }

  function paintTrophyShelfBaseOn(g) {
    const ts = geo.trophyShelf;
    const c = geo.colors;
    drawPolyOn(g, [isoToWorld(ts.x0 + 0.06, ts.y0 + 0.08), isoToWorld(ts.x1 + 0.10, ts.y0 + 0.08), isoToWorld(ts.x1 + 0.10, ts.y1 + 0.12), isoToWorld(ts.x0 + 0.06, ts.y1 + 0.12)], "rgba(38, 30, 22, 0.13)");
    drawIsoBoxOn(g, ts.x0, ts.y0, 0, ts.w, ts.d, 0.56, c.tableWoodHi, c.tableWood, c.tableWoodDark, hexAlpha(c.ink, 0.28), 0.85);
    // Brass uprights
    g.strokeStyle = c.brass; g.lineWidth = 1.9;
    for (const ux of [ts.x0 + 0.06, ts.x0 + ts.w * 0.5, ts.x1 - 0.06]) {
      for (const uy of [ts.y0 + 0.05, ts.y1 - 0.05]) {
        const a = isoToWorld(ux, uy, 0.56), b = isoToWorld(ux, uy, 1.82);
        g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      }
    }
    drawPolyOn(g, [isoToWorld(ts.x0 + 0.04, ts.y0 + 0.04, 0.56), isoToWorld(ts.x1 - 0.04, ts.y0 + 0.04, 0.56), isoToWorld(ts.x1 - 0.04, ts.y0 + 0.04, 1.82), isoToWorld(ts.x0 + 0.04, ts.y0 + 0.04, 1.82)], hexAlpha(c.wallPlaster, 0.72), hexAlpha(c.brass, 0.45), 0.85);
    drawIsoBoxOn(g, ts.x0 + 0.02, ts.y0 + 0.02, 1.16, ts.w - 0.04, ts.d - 0.04, 0.06, c.deskHighlight, c.deskTop, c.deskEdge, hexAlpha(c.ink, 0.22), 0.7);
    drawIsoBoxOn(g, ts.x0, ts.y0, 1.80, ts.w, ts.d, 0.065, c.deskHighlight, c.deskTop, c.deskEdge, hexAlpha(c.ink, 0.26), 0.8);
  }

  function rebuildStaticCaches() {
    spriteCache.clear();

    // 1. Pre-bake Static Architectural Floor & Cutaway Plinth
    const fMinX = isoToWorld(0, ISO_ROWS, 0).x - 24;
    const fMaxX = isoToWorld(ISO_COLS, 0, 0).x + 24;
    const fMinY = isoToWorld(0, 0, 0).y - 16;
    const fMaxY = isoToWorld(ISO_COLS, ISO_ROWS, -PLINTH_H).y + 62;
    floorCache = bakeWorldSprite(fMinX, fMinY, fMaxX, fMaxY, paintStaticFloorAndPlinth);

    // 2. Pre-bake Static Curtain Wall Frame, Mullions, Piers & Framed Art
    const wMinX = isoToWorld(-0.35, ISO_ROWS, WALL_H).x - 18;
    const wMaxX = isoToWorld(ISO_COLS + 0.35, 0, WALL_H).x + 18;
    const wMinY = isoToWorld(0, 0, WALL_H).y - 18;
    const wMaxY = Math.max(isoToWorld(0, ISO_ROWS, 0).y, isoToWorld(ISO_COLS, 0, 0).y) + 18;
    wallFrameCache = bakeWorldSprite(wMinX, wMinY, wMaxX, wMaxY, paintStaticWallFrames);

    // 3. Pre-bake Individual Desks (including keyboard, mouse, mug, sticky notes, lamp & monitor frame!)
    for (const desk of geo.desks) {
      const pTop = isoToWorld(desk.x0, desk.y0, 1.65);
      const pLeft = isoToWorld(desk.x0, desk.y1, 0);
      const pRight = isoToWorld(desk.x1, desk.y0, 0);
      const pBot = isoToWorld(desk.x1, desk.y1, 0);
      const sp = bakeWorldSprite(
        Math.min(pLeft.x, pTop.x) - 24,
        pTop.y - 22,
        Math.max(pRight.x, pBot.x) + 24,
        pBot.y + 18,
        (g) => paintDeskBaseOn(g, desk),
      );
      if (sp) spriteCache.set(`desk:${desk.id}`, sp);
    }

    // 4. Pre-bake Credenza, Terrazzo Island, Sofa, Coffee Table, Conference Table Base, Trophy Shelf Base
    const bakeBoxEntity = (key, box, zMax, padX, padY, fn) => {
      const pTop = isoToWorld(box.x0, box.y0, zMax);
      const pLeft = isoToWorld(box.x0, box.y1, 0);
      const pRight = isoToWorld(box.x1, box.y0, 0);
      const pBot = isoToWorld(box.x1, box.y1, 0);
      const sp = bakeWorldSprite(
        Math.min(pLeft.x, pTop.x) - padX,
        pTop.y - padY,
        Math.max(pRight.x, pBot.x) + padX,
        pBot.y + padY,
        fn,
      );
      if (sp) spriteCache.set(key, sp);
    };

    bakeBoxEntity("credenza", geo.espressoBar.credenza, 2.3, 24, 20, paintCredenzaOn);
    bakeBoxEntity("island", geo.espressoBar.counter, 1.75, 24, 20, paintTerrazzoIslandOn);
    bakeBoxEntity("sofa", geo.lounge.sofa, 1.15, 22, 16, paintModularSofaOn);
    bakeBoxEntity("coffee_table", geo.lounge.coffeeTable, 0.85, 18, 14, paintCoffeeTableOn);
    bakeBoxEntity("conf_table", geo.meetingRoom.table, 1.1, 34, 20, paintConfTableBaseOn);
    bakeBoxEntity("trophy_shelf", geo.trophyShelf, 2.1, 22, 18, paintTrophyShelfBaseOn);

    // 4b. Pre-bake Bar Stools, Optional Bistro Table, Poufs, Floor Lamp Base & Whiteboard Frame
    const bakePointEntity = (key, ix, iy, zMax, padX, padTop, padBot, fn) => {
      const pBot = isoToWorld(ix, iy, 0);
      const pTop = isoToWorld(ix, iy, zMax);
      const sp = bakeWorldSprite(pBot.x - padX, pTop.y - padTop, pBot.x + padX, pBot.y + padBot, fn);
      if (sp) spriteCache.set(key, sp);
    };
    for (let i = 0; i < geo.espressoBar.stools.length; i++) {
      const st = geo.espressoBar.stools[i];
      bakePointEntity(`stool:${i}`, st.ix, st.iy, 0.72, 24, 14, 14, (g) => paintBarStoolOn(g, st.ix, st.iy));
    }
    if (geo.espressoBar.bistroTable) {
      const bt = geo.espressoBar.bistroTable;
      bakePointEntity("bistro_table", bt.box.cx, bt.box.cy, 0.96, 42, 18, 22, (g) => paintBistroTableOn(g, bt));
    }
    for (let i = 0; i < geo.lounge.poufs.length; i++) {
      const pf = geo.lounge.poufs[i];
      bakePointEntity(`pouf:${i}`, pf.ix, pf.iy, 0.40, 26, 14, 16, (g) => paintLoungePoufOn(g, pf, i));
    }
    bakePointEntity(
      "floor_lamp_stem",
      geo.decor.floorLamp.ix,
      geo.decor.floorLamp.iy,
      2.2,
      36,
      20,
      16,
      paintFloorLampStemOn,
    );
    {
      const wb = geo.whiteboard;
      const pL = isoToWorld(wb.x0, wb.midY + 0.22, 0);
      const pR = isoToWorld(wb.x1, wb.midY - 0.22, 0);
      const pT = isoToWorld(wb.x0, wb.midY, 2.02);
      const pB = isoToWorld(wb.x1, wb.midY + 0.22, 0);
      const sp = bakeWorldSprite(
        Math.min(pL.x, pT.x) - 24,
        pT.y - 16,
        Math.max(pR.x, pB.x) + 24,
        Math.max(pL.y, pB.y) + 22,
        paintWhiteboardFrameOn,
      );
      if (sp) spriteCache.set("whiteboard_frame", sp);
    }

    // 5. Pre-bake Plant Pots & Foliage Sprites (2 drawImages/plant, ZERO runtime vector paths!)
    for (const pl of geo.plants) {
      const s = pl.scale || 1;
      bakePointEntity(`plant_pot:${pl.id}`, pl.ix, pl.iy, 0.48 * s, 26 * s, 14 * s, 16 * s, (g) => paintPlantPotOn(g, pl));
      const fKey = `plant_foliage:${pl.kind}:${pl.scale}`;
      if (!spriteCache.has(fKey)) {
        const off = createOffscreenCanvas(76 * s * CACHE_SCALE, 86 * s * CACHE_SCALE);
        if (off) {
          const { canvas: c, ctx: g } = off;
          const ox = -38 * s;
          const oy = -76 * s;
          g.setTransform(CACHE_SCALE, 0, 0, CACHE_SCALE, -ox * CACHE_SCALE, -oy * CACHE_SCALE);
          paintPlantFoliageOn(g, pl);
          spriteCache.set(fKey, { canvas: c, ox, oy, w: 76 * s, h: 86 * s });
        }
      }
    }
  }

  function initLayoutSystems(officeLayout, preserveActors = false) {
    layout = officeLayout;
    townState.groupId = layout.groupId || townState.groupId;
    const anchorSpec = {
      ...layout,
      residentAnchors: makeResidentAnchorsRecord(layout),
    };
    residentAnchorById.clear();
    for (const [rid, ra] of Object.entries(anchorSpec.residentAnchors)) {
      residentAnchorById.set(rid, ra);
    }
    pathfinder = createTownPathfinder(layout);
    anchors = createAnchorReservationRegistry(anchorSpec, pathfinder);
    geo = buildLayoutGeometry(layout);
    rebuildStaticCaches();

    if (preserveActors) {
      const ts = layout.tileSize || 16;
      for (const a of actors.values()) {
        const residentAnchor = a.kind === "resident"
          ? (layout.residentAnchors || []).find((r) => r.residentId === a.id)
          : null;
        const rec = anchors.reserve(a.id, {
          zone: residentAnchor?.zone || a.zone || "plaza",
          preferredSlotId: residentAnchor?.slotId || a.slotId || null,
          activity: a.activity || "idle",
          allowResidentSlot: a.kind === "resident",
        });
        a.reservation = rec;
        a.zone = rec.zone;
        a.slotId = rec.slotId;
        a.x = rec.x;
        a.y = rec.y;
        const isoPos = floorGridToIso(a.x / ts, a.y / ts, ISO_COLS, ISO_ROWS);
        a.ix = isoPos.ix;
        a.iy = isoPos.iy;
        a.dir = rec.facing || a.dir || "down";
        a.face = gridDirToIsoFace(a.dir);
        a.path.length = 0;
        a.pathIdx = 0;
        a.moving = false;
        a.running = false;
      }
    }
    lightingInitialized = false;
  }

  initLayoutSystems(layout, false);

  // ============================================================================
  // Actor Creation, Avatar Mapping, Pathing & Smart Auto-Residents
  // ============================================================================

  function resolveActorAppearance(avatar, id, residentDef = null) {
    let info = null;
    try {
      info = resolveTownAvatar ? resolveTownAvatar(avatar, id) : null;
    } catch {
      info = null;
    }
    const roleId = info?.role || residentDef?.role || "coder";
    const hex = info?.hex || residentDef?.hex || "#3878fb";
    const rawSpec = info?.sprite?.spec || residentDef?.spec || ROLE_FALLBACK_SPEC[roleId] || ROLE_FALLBACK_SPEC.coder;
    const fallbackSpec = ROLE_FALLBACK_SPEC[roleId] || ROLE_FALLBACK_SPEC.coder;

    const skinKey = typeof rawSpec.skin === "string" ? rawSpec.skin : fallbackSpec.skin;
    const skin = SKIN_HEX[skinKey] || SKIN_HEX.peach;
    const hairStyle = rawSpec.hairStyle || fallbackSpec.hairStyle || "short";
    const hairColor = rawSpec.hairColor || fallbackSpec.hairColor || "#2c2432";
    const hairHighlight = shadeHex(hairColor, 0.34);
    const coat = rawSpec.coat || fallbackSpec.coat || "hoodie";
    const hatKind = rawSpec.hatKind !== undefined ? rawSpec.hatKind : (fallbackSpec.hatKind || "");
    const eyeStyle = rawSpec.eyeStyle !== undefined ? rawSpec.eyeStyle : (fallbackSpec.eyeStyle || "");
    const beardKind = rawSpec.beardKind || fallbackSpec.beardKind || "";
    const torsoDetail = rawSpec.torsoDetail || fallbackSpec.torsoDetail || "";
    const legs = rawSpec.legs || fallbackSpec.legs || "pants";

    let outfit = hex;
    let inner = "#f7f5f0";
    let apron = "";
    let pants = shadeHex(hex, -0.58);
    if (coat === "labcoat" || coat === "chef") {
      outfit = "#f7f6f2";
      inner = hex;
      pants = "#343c4c";
    } else if (coat === "spacesuit") {
      outfit = "#f2f4f8";
      inner = hex;
      pants = "#dde3ec";
    } else if (coat === "cafe" || coat === "apron") {
      outfit = "#f5efe6";
      apron = hex;
      pants = "#443d38";
    } else if (coat === "trench") {
      outfit = "#b69874";
      inner = hex;
      pants = "#333d4e";
    } else if (coat === "ninja") {
      outfit = "#27293c";
      inner = hex;
      pants = "#1e2030";
    } else if (coat === "overalls") {
      outfit = "#f5f1e8";
      apron = hex;
      pants = shadeHex(hex, -0.25);
    } else {
      pants = legs === "shorts" ? "#3b4252" : "#2f384a";
    }

    return {
      roleId,
      hex,
      gender: info?.gender || residentDef?.gender || "male",
      skin,
      hairStyle,
      hairColor,
      hairHighlight,
      coat,
      hatKind,
      eyeStyle,
      beardKind,
      torsoDetail,
      legs,
      outfit,
      outfitShade: shadeHex(outfit, -0.18),
      inner,
      apron,
      apronShade: apron ? shadeHex(apron, -0.24) : "",
      pants,
    };
  }

  function createOrUpdateActor(id, data, kind = "employee", nowMs = nowMsSafe()) {
    let actor = actors.get(id);
    const isNew = !actor;
    const ts = layout.tileSize || 16;

    if (!actor) {
      const seed = hashStr(id);
      const residentAnchor = kind === "resident"
        ? (layout.residentAnchors || []).find((r) => r.residentId === id)
        : null;
      const startZone = residentAnchor?.zone || data.zone || data.homeZone || "plaza";
      const prefSlot = residentAnchor?.slotId || data.slotId || data.homeSlotId || null;
      const rec = anchors.reserve(id, {
        zone: startZone,
        preferredSlotId: prefSlot,
        activity: data.activity || data.defaultActivity || "idle",
        allowResidentSlot: kind === "resident",
      });

      const app = resolveActorAppearance(data.avatar, id, kind === "resident" ? data : null);
      const isoPos = floorGridToIso(rec.x / ts, rec.y / ts, ISO_COLS, ISO_ROWS);
      const dir = rec.facing || data.idleFacing || "down";

      const modernMeta = kind === "resident" ? MODERN_RESIDENT_META[id] : null;
      const normalizedPriority = data.priority === "side_quest" ? "autonomous" : (data.priority || "autonomous");

      actor = {
        id,
        kind,
        name: modernMeta ? modernMeta.name : (data.name || id),
        shortName: modernMeta ? modernMeta.shortName : (data.shortName || data.name || id),
        title: modernMeta ? modernMeta.title : (data.title || ""),
        avatar: data.avatar || "",
        ownerId: data.ownerId || "",
        mine: Boolean(data.mine),
        residentDef: kind === "resident" ? data : null,
        heldProp: data.heldProp || null,
        ...app,
        seed,
        phaseOffset: (seed % 1000) * 0.00628,
        zone: rec.zone,
        slotId: rec.slotId,
        reservation: rec,
        activity: data.activity || data.defaultActivity || "idle",
        priority: normalizedPriority,
        stateVersion: Number(data.stateVersion) || 0,
        sleeping: Boolean(data.sleeping),
        moodWeather: data.moodWeather || "sun",
        task: data.task || null,
        reverseQuest: data.reverseQuest || null,
        companionId: data.companionId || null,
        urgent: isRealTaskUrgent(data),
        x: rec.x,
        y: rec.y,
        ix: isoPos.ix,
        iy: isoPos.iy,
        dir,
        face: gridDirToIsoFace(dir),
        path: [],
        pathIdx: 0,
        moving: false,
        running: false,
        yieldUntilMs: 0,
        walkCycle: (seed % 628) * 0.01,
        typingPhase: (seed % 628) * 0.01,
        waveTimer: 0,
        carryCup: id === "resident:tavern_keeper" || data.activity === "sit_coffee",
        patrolIdx: 0,
        nextResidentActionAt: nowMs + 6000 + (seed % 8000),
        nextResidentBubbleAt: nowMs + 9000 + (seed % 11000),
        screenBox: { x: -9999, y: -9999, rx: 18, ry: 28 },
      };
      actors.set(id, actor);
      return actor;
    }

    const modernMeta = actor.kind === "resident" ? MODERN_RESIDENT_META[id] : null;
    actor.name = modernMeta ? modernMeta.name : (data.name || actor.name);
    actor.shortName = modernMeta ? modernMeta.shortName : (data.shortName || actor.shortName || actor.name);
    actor.title = modernMeta ? modernMeta.title : (data.title ?? actor.title);
    if (data.avatar && data.avatar !== actor.avatar) {
      actor.avatar = data.avatar;
      Object.assign(actor, resolveActorAppearance(data.avatar, id, actor.residentDef));
    }
    if (data.ownerId !== undefined) actor.ownerId = data.ownerId;
    if (data.mine !== undefined) actor.mine = Boolean(data.mine);
    if (data.sleeping !== undefined) actor.sleeping = Boolean(data.sleeping);
    if (data.moodWeather !== undefined) actor.moodWeather = data.moodWeather;
    if (data.task !== undefined) actor.task = data.task;
    if (data.reverseQuest !== undefined) actor.reverseQuest = data.reverseQuest;
    if (data.companionId !== undefined) actor.companionId = data.companionId;
    if (Number.isFinite(data.stateVersion)) actor.stateVersion = Math.max(actor.stateVersion, data.stateVersion);

    const nextActivity = data.activity || actor.activity;
    const nextZone = data.zone || actor.zone;
    const nextSlotId = data.slotId || null;
    actor.priority = data.priority === "side_quest" ? "autonomous" : (data.priority || actor.priority);
    actor.urgent = isRealTaskUrgent({ ...data, activity: nextActivity, priority: actor.priority }, actor.task, actor.priority);

    const needsMove =
      !isNew &&
      (nextZone !== actor.zone ||
        (nextSlotId && nextSlotId !== actor.slotId) ||
        (nextActivity === "sleeping_mode" && !actor.reservation?.indoor) ||
        (nextActivity !== actor.activity && (nextActivity === "alert_help" || nextActivity === "carry_depart")));

    actor.activity = nextActivity;
    if (nextActivity === "sit_coffee") actor.carryCup = true;
    else if (nextActivity === "work_desk" || nextActivity === "sleeping_mode") actor.carryCup = false;

    if (needsMove) {
      commandActorToZone(actor, nextZone, {
        preferredSlotId: nextSlotId,
        activity: nextActivity,
        run: actor.urgent || nextActivity === "carry_depart" || nextActivity === "alert_help",
      });
    }
    return actor;
  }

  function commandActorToZone(actor, zone, opts = {}) {
    if (!actor || !pathfinder || !anchors) return;
    const curTile = pathfinder.worldToTile(actor.x, actor.y);
    const rec = anchors.reserve(actor.id, {
      zone,
      preferredSlotId: opts.preferredSlotId || null,
      activity: opts.activity || actor.activity,
      preferIndoor: opts.preferIndoor ?? (opts.activity === "sleeping_mode"),
      preferOutdoor: opts.preferOutdoor ?? false,
      allowResidentSlot: actor.kind === "resident",
      nearTx: curTile.tx,
      nearTy: curTile.ty,
    });
    actor.zone = rec.zone;
    actor.slotId = rec.slotId;
    actor.reservation = rec;
    actor.running = Boolean(opts.run);

    const dist = Math.hypot(rec.x - actor.x, rec.y - actor.y);
    if (dist < 2.5) {
      actor.x = rec.x;
      actor.y = rec.y;
      const ts = layout.tileSize || 16;
      const ip = floorGridToIso(actor.x / ts, actor.y / ts, ISO_COLS, ISO_ROWS);
      actor.ix = ip.ix;
      actor.iy = ip.iy;
      actor.path.length = 0;
      actor.pathIdx = 0;
      actor.moving = false;
      actor.dir = rec.facing || actor.dir;
      actor.face = gridDirToIsoFace(actor.dir);
      return;
    }

    pathfinder.findPath(curTile.tx, curTile.ty, rec.tx, rec.ty, {
      simplify: true,
      out: actor.path,
    });
    actor.pathIdx = 0;
    actor.moving = actor.path.length > 0;
  }

  function commandActorToReservation(actor, rec, run = false) {
    if (!actor || !rec || !pathfinder) return;
    actor.zone = rec.zone;
    actor.slotId = rec.slotId;
    actor.reservation = rec;
    actor.running = run;
    const curTile = pathfinder.worldToTile(actor.x, actor.y);
    pathfinder.findPath(curTile.tx, curTile.ty, rec.tx, rec.ty, {
      simplify: true,
      out: actor.path,
    });
    actor.pathIdx = 0;
    actor.moving = actor.path.length > 0;
  }

  function countRealCitizens() {
    let count = 0;
    for (const a of actors.values()) {
      if (a.kind === "employee") count++;
    }
    return count;
  }

  function shouldShowResidentDef(def, realCitizenCount) {
    if (residentMode === "off" || !showResidents) return false;
    if (residentMode === "all") return true;
    if (realCitizenCount < 3) return true;
    return def.id === "resident:tavern_keeper";
  }

  function syncResidents(nowMs = nowMsSafe()) {
    const realCount = countRealCitizens();
    for (const def of residentDefs) {
      if (shouldShowResidentDef(def, realCount)) {
        const anchor = residentAnchorById.get(def.id);
        createOrUpdateActor(
          def.id,
          {
            ...def,
            zone: anchor?.zone || def.homeZone,
            slotId: anchor?.slotId || def.homeSlotId,
            activity: def.defaultActivity || "idle",
          },
          "resident",
          nowMs,
        );
      } else {
        const existing = actors.get(def.id);
        if (existing) {
          anchors.release(def.id);
          bubblesByActor.delete(def.id);
          actors.delete(def.id);
        }
      }
    }
  }

  // ============================================================================
  // Bubbles, Encounter Scripts, Board Reactions & Celebration Particles
  // ============================================================================

  function pushBubble(bubble, nowMs = nowMsSafe()) {
    if (!bubble || !bubble.actorId) return;
    const actor = actors.get(bubble.actorId);
    if (!actor) return;
    if (Number.isFinite(bubble.stateVersion) && bubble.stateVersion < actor.stateVersion) return;
    const duration = clamp(Number(bubble.durationMs) || 4600, 1200, 14000);
    actor.waveTimer = Math.max(actor.waveTimer, 1.4);
    bubblesByActor.set(bubble.actorId, {
      id: bubble.id || `b:${bubble.actorId}:${nowMs}`,
      actorId: bubble.actorId,
      style: bubble.style || (bubble.text ? "speech" : "emote"),
      text: bubble.text ? String(bubble.text).trim() : "",
      emote: bubble.emote || null,
      createdAt: nowMs,
      expiresAt: nowMs + duration,
      priority: bubble.priority ?? (bubble.style === "shout" ? 3 : bubble.style === "speech" ? 2 : 1),
    });
  }

  function spawnParticle(wx, wy, vx, vy, maxLife, size, kindColor) {
    const base = particleCursor * PARTICLE_STRIDE;
    particleCursor = (particleCursor + 1) % MAX_PARTICLES;
    particles[base] = wx;
    particles[base + 1] = wy;
    particles[base + 2] = vx;
    particles[base + 3] = vy;
    particles[base + 4] = 0;
    particles[base + 5] = maxLife;
    particles[base + 6] = size;
    particles[base + 7] = kindColor;
  }

  function spawnSteamCurl(ix, iy) {
    const b = steamCursor * STEAM_STRIDE;
    steamCursor = (steamCursor + 1) % MAX_STEAM;
    steamPool[b] = ix + (Math.random() - 0.5) * 0.22;
    steamPool[b + 1] = iy + (Math.random() - 0.5) * 0.16;
    steamPool[b + 2] = 1.44;
    steamPool[b + 3] = 0;
    steamPool[b + 4] = 2.0 + Math.random() * 1.1;
    steamPool[b + 5] = Math.random() * 6.28;
    steamPool[b + 6] = 0.09 + Math.random() * 0.11;
    steamPool[b + 7] = 3.5 + Math.random() * 3.8;
  }

  function resolveConfettiWorldPoint(x, y) {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      if (x >= 0 && x <= layout.width && y >= 0 && y <= layout.height) {
        const ts = layout.tileSize || 16;
        const isoPos = floorGridToIso(x / ts, y / ts, ISO_COLS, ISO_ROWS);
        return isoToWorld(isoPos.ix, isoPos.iy, 1.4);
      }
      return { x, y };
    }
    return isoToWorld(ISO_COLS * 0.5, ISO_ROWS * 0.5, 1.6);
  }

  function triggerConfetti(x, y, count = 22) {
    const wp = resolveConfettiWorldPoint(x, y);
    const n = reducedMotion ? Math.min(8, count) : clamp(count, 6, 60);
    for (let i = 0; i < n; i++) {
      const ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.45;
      const spd = 48 + Math.random() * 96;
      spawnParticle(
        wp.x,
        wp.y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 76,
        1.0 + Math.random() * 0.9,
        3.2 + Math.random() * 1.8,
        PK_CONFETTI_0 + (i % CONFETTI_COLORS.length),
      );
    }
  }

  function burstFirework(wx, wy) {
    const count = reducedMotion ? 14 : 30;
    const baseCol = Math.floor(Math.random() * CONFETTI_COLORS.length);
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.14;
      const spd = 60 + Math.random() * 115;
      spawnParticle(
        wx,
        wy,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 22,
        0.95 + Math.random() * 0.65,
        3.0 + Math.random() * 1.4,
        PK_CONFETTI_0 + ((baseCol + (i & 1)) % CONFETTI_COLORS.length),
      );
    }
  }

  function triggerFireworks(durationMs = 9500) {
    const now = nowMsSafe();
    fireworksUntil = Math.max(fireworksUntil, now + Math.max(1000, Number(durationMs) || 9500));
    nextFireworkAt = now + 100;
  }

  function playEncounterScript(script) {
    if (!script || !Array.isArray(script.lines) || !script.lines.length) return;
    const nowMs = nowMsSafe();
    const participants = (script.participantIds || []).filter((id) => actors.has(id));
    if (participants.length === 0) return;

    const versions = script.stateVersions || {};
    for (const pid of participants) {
      const a = actors.get(pid);
      if (!a) continue;
      if (a.activity === "talking_to_player" || a.sleeping || a.urgent) return;
      if (Number.isFinite(versions[pid]) && versions[pid] < a.stateVersion) return;
    }

    if (participants.length >= 2) {
      const a0 = actors.get(participants[0]);
      const a1 = actors.get(participants[1]);
      const [rec0, rec1] = anchors.reservePair(a0.id, a1.id, script.zone || a0.zone || "plaza");
      a0.activity = "chat_pair";
      a1.activity = "chat_pair";
      commandActorToReservation(a0, rec0, false);
      commandActorToReservation(a1, rec1, false);
    }

    let accDelay = 350;
    const timers = [];
    for (let i = 0; i < script.lines.length; i++) {
      const line = script.lines[i];
      accDelay += Math.max(0, Number(line.delayMs) || (i === 0 ? 300 : 2500));
      const tid = setTimeout(() => {
        if (destroyed) return;
        const speaker = actors.get(line.speakerId);
        if (!speaker || speaker.sleeping || speaker.activity === "talking_to_player") return;
        pushBubble({
          actorId: line.speakerId,
          style: "speech",
          text: line.text,
          emote: line.emote || null,
          durationMs: 3800,
          priority: 4,
        });
      }, accDelay);
      timers.push(tid);
    }
    activeScripts.push({ id: script.id || `enc:${nowMs}`, timers });
  }

  function triggerBoardReactions(reactions) {
    if (!reactions || !Array.isArray(reactions.items)) return;
    const nowMs = nowMsSafe();
    const phase = reactions.phase || "gather";
    const timers = [];

    for (const item of reactions.items) {
      const actor = actors.get(item.employeeId);
      if (!actor || actor.sleeping || actor.activity === "talking_to_player") continue;
      if (Number.isFinite(item.stateVersion) && item.stateVersion < actor.stateVersion) continue;

      if (phase === "gather") {
        actor.activity = "inspect_board";
        commandActorToZone(actor, "guild_board", { activity: "inspect_board", run: false });
        pushBubble(
          {
            actorId: actor.id,
            style: "emote",
            emote: item.emote || "idea",
            durationMs: 2800,
            priority: 4,
          },
          nowMs,
        );
      } else {
        const delay = Math.max(0, Number(item.delayMs) || 0);
        const tid = setTimeout(() => {
          if (destroyed) return;
          const a = actors.get(item.employeeId);
          if (!a || a.sleeping) return;
          if (item.picked) {
            a.activity = "carry_depart";
            commandActorToZone(a, item.zone || "workshop", { activity: "work_desk", run: true });
            const wp = isoToWorld(a.ix, a.iy, 1.4);
            triggerConfetti(wp.x, wp.y, 16);
          }
          pushBubble({
            actorId: a.id,
            style: item.picked ? "shout" : "speech",
            text: item.comment || "",
            emote: item.emote || (item.picked ? "fire" : "question"),
            durationMs: 4200,
            priority: item.picked ? 5 : 3,
          });
        }, delay);
        timers.push(tid);
      }
    }
    if (timers.length) activeScripts.push({ id: reactions.id || `br:${nowMs}`, timers });
  }

  // ============================================================================
  // Snapshot & SSE Event Sync (`applySnapshot`, `applyEvent`, `setLayout`)
  // ============================================================================

  function setLayout(nextLayout) {
    if (!nextLayout || typeof nextLayout !== "object" || !nextLayout.desks) return;
    initLayoutSystems(nextLayout, true);
    syncResidents(nowMsSafe());
    scheduleViewportSummary();
  }

  function applySnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== "object") return;
    const nowMs = nowMsSafe();

    if (snapshot.groupId) townState.groupId = snapshot.groupId;
    if (snapshot.groupName) townState.groupName = snapshot.groupName;

    const nextGroupId = snapshot.groupId || layout.groupId;
    const nextSeed = Number.isFinite(snapshot.town?.layoutSeed) ? Math.trunc(snapshot.town.layoutSeed) : layout.layoutSeed;
    const nextCitizenCount = Array.isArray(snapshot.npcs) && snapshot.npcs.length > 0
      ? snapshot.npcs.length
      : layout.citizenCount;
    const neededDesks = computeDeskTierCount(nextCitizenCount);
    if (
      nextGroupId !== layout.groupId ||
      nextSeed !== layout.layoutSeed ||
      neededDesks !== layout.desks.length
    ) {
      initLayoutSystems(generateOfficeLayout(nextGroupId, nextSeed, nextCitizenCount), true);
    }

    if (snapshot.town) {
      const t = snapshot.town;
      if (Number.isFinite(t.townHour)) townState.townHour = t.townHour;
      if (Number.isFinite(t.townDay)) townState.townDay = t.townDay;
      townState.dayPhase = t.dayPhase || dayPhaseForOfficeHour(townState.townHour);
      if (Number.isFinite(t.dayCycleMs) && t.dayCycleMs > 1000) townState.dayCycleMs = t.dayCycleMs;
      if (t.weather) townState.weather = normalizeWeatherId(t.weather, townState.weather);
      if (t.vividness) townState.vividness = t.vividness;
      if (t.residentMode === "auto" || t.residentMode === "all" || t.residentMode === "off") {
        residentMode = t.residentMode;
        showResidents = residentMode !== "off";
      } else if (typeof t.showResidents === "boolean") {
        showResidents = t.showResidents;
        residentMode = showResidents ? (residentMode === "all" ? "all" : "auto") : "off";
      }
      townState.activeEvent = t.activeEvent || null;
      townState.lastClockTickMs = nowMs;
      if (t.activeEvent?.kind === "harvest_fireworks" || t.activeEvent?.effect === "fireworks") {
        triggerFireworks();
      }
    }

    if (typeof snapshot.unreadChronicle === "boolean") townState.unreadChronicle = snapshot.unreadChronicle;
    if (Array.isArray(snapshot.trophies)) trophies = snapshot.trophies.slice();

    if (Array.isArray(snapshot.npcs)) {
      const seen = new Set();
      for (const npc of snapshot.npcs) {
        if (!npc || !npc.employeeId) continue;
        seen.add(npc.employeeId);
        const actor = createOrUpdateActor(npc.employeeId, npc, "employee", nowMs);
        if (npc.activeBubble) pushBubble({ ...npc.activeBubble, actorId: npc.employeeId }, nowMs);
        if (actor.activity === "cheer_deliver") {
          const wp = isoToWorld(actor.ix, actor.iy, 1.5);
          triggerConfetti(wp.x, wp.y, 18);
        }
      }
      for (const [id, actor] of actors.entries()) {
        if (actor.kind === "employee" && !seen.has(id)) {
          anchors.release(id);
          bubblesByActor.delete(id);
          actors.delete(id);
        }
      }
    }

    syncResidents(nowMs);
    scheduleViewportSummary();
  }

  function applyEvent(sseEvent) {
    if (!sseEvent || typeof sseEvent !== "object") return;
    const type = sseEvent.type;
    const data = sseEvent.data || sseEvent;
    const nowMs = nowMsSafe();

    if (data.groupId && townState.groupId && data.groupId !== townState.groupId) return;

    switch (type) {
      case "npc_intent": {
        if (Number.isFinite(data.townHour)) {
          townState.townHour = data.townHour;
          if (!data.dayPhase) townState.dayPhase = dayPhaseForOfficeHour(townState.townHour);
        }
        if (Number.isFinite(data.townDay)) townState.townDay = data.townDay;
        if (data.dayPhase) townState.dayPhase = data.dayPhase;
        if (data.weather) townState.weather = normalizeWeatherId(data.weather, townState.weather);
        townState.lastClockTickMs = nowMs;
        const intents = Array.isArray(data.intents) ? data.intents : [];
        for (const intent of intents) {
          if (!intent?.employeeId) continue;
          const prev = actors.get(intent.employeeId);
          if (prev && Number.isFinite(intent.stateVersion) && intent.stateVersion < prev.stateVersion) continue;
          const wasDeliver = prev?.activity === "cheer_deliver";
          const actor = createOrUpdateActor(intent.employeeId, intent, "employee", nowMs);
          if (!wasDeliver && actor.activity === "cheer_deliver") {
            const wp = isoToWorld(actor.ix, actor.iy, 1.5);
            triggerConfetti(wp.x, wp.y, 22);
          }
        }
        break;
      }
      case "npc_bubble": {
        const b = data.bubble || data;
        if (b?.actorId) pushBubble(b, nowMs);
        break;
      }
      case "npc_encounter_script":
        playEncounterScript(data.script || data);
        break;
      case "board_reactions":
        triggerBoardReactions(data.reactions || data);
        break;
      case "town_event": {
        townState.activeEvent = data.event || null;
        if (data.weather) townState.weather = normalizeWeatherId(data.weather, townState.weather);
        if (Number.isFinite(data.townHour)) {
          townState.townHour = data.townHour;
          if (!data.dayPhase) townState.dayPhase = dayPhaseForOfficeHour(townState.townHour);
        }
        if (Number.isFinite(data.townDay)) townState.townDay = data.townDay;
        if (data.dayPhase) townState.dayPhase = data.dayPhase;
        if (Number.isFinite(data.layoutSeed) && Math.trunc(data.layoutSeed) !== layout.layoutSeed) {
          const cnt = Math.max(1, countRealCitizens() || layout.citizenCount);
          setLayout(generateOfficeLayout(layout.groupId, Math.trunc(data.layoutSeed), cnt));
        }
        const ev = data.event;
        if (ev && (ev.kind === "harvest_fireworks" || ev.effect === "fireworks" || String(ev.title || "").includes("烟花"))) {
          triggerFireworks(12000);
        }
        break;
      }
      case "town_chronicle": {
        townState.unreadChronicle = true;
        const postman = actors.get("resident:postman");
        if (postman) {
          commandActorToZone(postman, "plaza", { activity: "stroll", run: true });
          const text =
            pickResidentLine("resident:postman", "morning_paper", {
              townHour: townState.townHour,
              weather: townState.weather,
            }) || pickOfficeFallbackLine("morning_paper", nowMs / 1000);
          pushBubble({ actorId: postman.id, style: "shout", text, emote: "sparkle", durationMs: 6500, priority: 5 }, nowMs);
        }
        break;
      }
      case "town_trophy": {
        const trophy = data.trophy || data;
        if (trophy?.id) {
          const idx = trophies.findIndex((t) => t.id === trophy.id);
          if (idx >= 0) trophies[idx] = trophy;
          else trophies.push(trophy);
          const ped = geo?.trophyShelf?.pedestals?.[((trophy.slotIndex ?? trophies.length - 1) % 8 + 8) % 8];
          if (ped) {
            const wp = isoToWorld(ped.ix, ped.iy, 1.3);
            triggerConfetti(wp.x, wp.y, 24);
          }
        }
        break;
      }
      case "town_side_quest": {
        // Side-quest events retired per contract #89; ignore gracefully without throwing.
        break;
      }
      case "employee_changed": {
        const empId = data.employeeId || data.id;
        const existing = empId ? actors.get(empId) : null;
        if (existing) {
          if (typeof data.sleeping === "boolean") existing.sleeping = data.sleeping;
          if (typeof data.attention === "number") existing.urgent = data.attention > 0;
        }
        break;
      }
      default:
        break;
    }
  }

  // ============================================================================
  // Simulation Step (Zero-GC Hot Update)
  // ============================================================================

  function updateSimulation(dt, nowMs) {
    simTime += dt;

    if (townState.lastClockTickMs > 0 && townState.dayCycleMs > 0) {
      const dh = (dt * 1000 * 24) / townState.dayCycleMs;
      townState.townHour = (townState.townHour + dh) % 24;
      townState.dayPhase = dayPhaseForOfficeHour(townState.townHour);
    }
    townState.lastClockTickMs = nowMs;

    sampleTargetLighting(townState.townHour, townState.weather, geo.colors, cachedInkDark, litTarget);
    if (!lightingInitialized) {
      for (const k of ["bgTop", "bgMid", "bgBot", "skyTop", "skyBot", "treeA", "treeB", "floorTint", "darkOverlay", "sunColor"]) {
        lit[k][0] = litTarget[k][0];
        lit[k][1] = litTarget[k][1];
        lit[k][2] = litTarget[k][2];
      }
      lit.floorTintA = litTarget.floorTintA;
      lit.darkOverlayA = litTarget.darkOverlayA;
      lit.sunAlpha = litTarget.sunAlpha;
      lit.sunSkew = litTarget.sunSkew;
      lit.lampGlow = litTarget.lampGlow;
      lit.pendantGlow = litTarget.pendantGlow;
      lit.screenGlow = litTarget.screenGlow;
      lit.holoBoost = litTarget.holoBoost;
      lit.bokehAlpha = litTarget.bokehAlpha;
      lit.starAlpha = litTarget.starAlpha;
      lit.nightFactor = litTarget.nightFactor;
      lit.duskFactor = litTarget.duskFactor;
      lit.interiorWarmLift = litTarget.interiorWarmLift;
      lightingInitialized = true;
    } else {
      const k = Math.min(1, dt * 3.8);
      lerpRgbInPlace(lit.bgTop, litTarget.bgTop, k);
      lerpRgbInPlace(lit.bgMid, litTarget.bgMid, k);
      lerpRgbInPlace(lit.bgBot, litTarget.bgBot, k);
      lerpRgbInPlace(lit.skyTop, litTarget.skyTop, k);
      lerpRgbInPlace(lit.skyBot, litTarget.skyBot, k);
      lerpRgbInPlace(lit.treeA, litTarget.treeA, k);
      lerpRgbInPlace(lit.treeB, litTarget.treeB, k);
      lerpRgbInPlace(lit.floorTint, litTarget.floorTint, k);
      lerpRgbInPlace(lit.darkOverlay, litTarget.darkOverlay, k);
      lerpRgbInPlace(lit.sunColor, litTarget.sunColor, k);
      lit.floorTintA = lerp(lit.floorTintA, litTarget.floorTintA, k);
      lit.darkOverlayA = lerp(lit.darkOverlayA, litTarget.darkOverlayA, k);
      lit.sunAlpha = lerp(lit.sunAlpha, litTarget.sunAlpha, k);
      lit.sunSkew = lerp(lit.sunSkew, litTarget.sunSkew, k);
      lit.lampGlow = lerp(lit.lampGlow, litTarget.lampGlow, k);
      lit.pendantGlow = lerp(lit.pendantGlow, litTarget.pendantGlow, k);
      lit.screenGlow = lerp(lit.screenGlow, litTarget.screenGlow, k);
      lit.holoBoost = lerp(lit.holoBoost, litTarget.holoBoost, k);
      lit.bokehAlpha = lerp(lit.bokehAlpha, litTarget.bokehAlpha, k);
      lit.starAlpha = lerp(lit.starAlpha, litTarget.starAlpha, k);
      lit.nightFactor = lerp(lit.nightFactor, litTarget.nightFactor, k);
      lit.duskFactor = lerp(lit.duskFactor, litTarget.duskFactor, k);
      lit.interiorWarmLift = lerp(lit.interiorWarmLift, litTarget.interiorWarmLift, k);
    }

    for (const [aid, b] of bubblesByActor.entries()) {
      if (nowMs >= b.expiresAt) bubblesByActor.delete(aid);
    }

    const ts = layout.tileSize || 16;
    let barActive = false;

    for (const a of actors.values()) {
      if (a.waveTimer > 0) a.waveTimer = Math.max(0, a.waveTimer - dt);
      a.typingPhase += dt * (a.activity === "work_desk" && !a.moving ? 9.5 : 3.0);
      if (a.zone === "tavern" && !a.moving) barActive = true;

      if (a.moving && a.pathIdx < a.path.length) {
        if (nowMs >= a.yieldUntilMs) {
          const wp = a.path[a.pathIdx];
          const dx = wp.x - a.x;
          const dy = wp.y - a.y;
          const dist = Math.hypot(dx, dy);
          const speed = a.running ? NPC_RUN_SPEED : NPC_BASE_WALK_SPEED;
          const step = speed * dt;

          if (dist <= step) {
            a.x = wp.x;
            a.y = wp.y;
            a.pathIdx++;
            const doorRank = anchors.touchDoorway(a.id, wp.tx, wp.ty, nowMs, 700);
            if (doorRank > 0 && !a.running) {
              a.yieldUntilMs = nowMs + Math.min(500, doorRank * 220);
            }
            if (a.pathIdx >= a.path.length) {
              a.moving = false;
              a.running = false;
              a.dir = a.reservation?.facing || a.dir;
              a.face = gridDirToIsoFace(a.dir);
              if (a.zone === "tavern") {
                a.carryCup = true;
                brewBoostTimer = Math.max(brewBoostTimer, 4.5);
              } else if (a.activity === "work_desk") {
                a.carryCup = false;
              }
            }
          } else {
            a.x += (dx / dist) * step;
            a.y += (dy / dist) * step;
            a.walkCycle += dt * (a.running ? 14.5 : 10.2);
            a.dir = dirFromDelta(dx, dy, a.dir);
            a.face = gridDirToIsoFace(a.dir);
          }
          const ip = floorGridToIso(a.x / ts, a.y / ts, ISO_COLS, ISO_ROWS);
          a.ix = ip.ix;
          a.iy = ip.iy;
        }
      }

      if (a.kind === "resident" && a.residentDef) {
        const def = a.residentDef;
        const rAnchor = residentAnchorById.get(a.id);
        if (!a.moving && nowMs >= a.nextResidentActionAt) {
          const patrolSlots = Array.isArray(rAnchor?.patrolSlots) && rAnchor.patrolSlots.length > 1
            ? rAnchor.patrolSlots
            : null;
          if (patrolSlots && a.id !== "resident:tavern_keeper") {
            a.patrolIdx = (a.patrolIdx + 1) % patrolSlots.length;
            const nextSlotId = patrolSlots[a.patrolIdx];
            const slotObj = layout.slots?.[nextSlotId];
            if (slotObj) {
              commandActorToZone(a, slotObj.zone, {
                preferredSlotId: nextSlotId,
                activity: def.defaultActivity || "stroll",
                run: false,
              });
            }
          } else {
            const dirs = ["down", "left", "down", "right"];
            a.patrolIdx = (a.patrolIdx + 1) % dirs.length;
            a.dir = dirs[a.patrolIdx];
            a.face = gridDirToIsoFace(a.dir);
          }
          a.nextResidentActionAt = nowMs + 12000 + (a.seed % 9000);
        }

        if (nowMs >= a.nextResidentBubbleAt && !bubblesByActor.has(a.id)) {
          const cat =
            townState.unreadChronicle && a.id === "resident:postman"
              ? "morning_paper"
              : isRainyWeather(townState.weather)
                ? "rain"
                : Math.random() < 0.45
                  ? "greeting"
                  : "idle";
          const text =
            pickResidentLine(a.id, cat, {
              townHour: townState.townHour,
              weather: townState.weather,
              seed: Math.floor(nowMs / 1000),
            }) || pickOfficeFallbackLine(cat, Math.floor(nowMs / 1000) + a.seed);
          if (text) {
            pushBubble({ actorId: a.id, style: "speech", text, durationMs: 4200, priority: 1 }, nowMs);
          }
          const quietAutoKeeper = residentMode === "auto" && countRealCitizens() >= 3 && a.id === "resident:tavern_keeper";
          a.nextResidentBubbleAt = nowMs + (quietAutoKeeper ? 40000 : 19000) + (a.seed % 14000);
        }
      }
    }

    // Espresso steam curls (fixed Float32Array pool)
    if (barActive) brewBoostTimer = Math.max(brewBoostTimer, 1.6);
    if (brewBoostTimer > 0) brewBoostTimer = Math.max(0, brewBoostTimer - dt);
    const steamRate = reducedMotion ? 1.8 : brewBoostTimer > 0 ? 10 : 3.2;
    if (Math.random() < steamRate * dt) {
      spawnSteamCurl(geo.espressoBar.machinePos.ix, geo.espressoBar.machinePos.iy);
    }
    for (let i = 0; i < MAX_STEAM; i++) {
      const b = i * STEAM_STRIDE;
      const maxL = steamPool[b + 4];
      if (maxL <= 0) continue;
      const l = steamPool[b + 3] + dt;
      if (l >= maxL) {
        steamPool[b + 4] = 0;
      } else {
        steamPool[b + 3] = l;
        steamPool[b + 2] += dt * 0.62;
      }
    }

    if (!reducedMotion) {
      for (let i = 0; i < DUST_COUNT; i++) {
        const b = i * DUST_STRIDE;
        dustPool[b] += dustPool[b + 3] * dt;
        dustPool[b + 1] += dustPool[b + 4] * dt;
        dustPool[b + 5] += dt * 1.4;
        if (dustPool[b] > ISO_COLS - 0.8) dustPool[b] = 0.8;
        if (dustPool[b + 1] > ISO_ROWS - 0.8) dustPool[b + 1] = 0.8;
      }
    }

    // Weather, confetti & fireworks (100% fixed Float32Array pools — zero per-frame allocations!)
    const weather = townState.weather;
    const density = reducedMotion ? 0.35 : 1.0;

    // Restrained occasional distant lightning glow flash (110-150ms smooth fade, comfortable on eyes)
    if (weather === "thunder") {
      if (nextLightningAt <= 0) {
        nextLightningAt = nowMs + 3400 + Math.random() * 5200;
      } else if (nowMs >= nextLightningAt) {
        lightningDuration = 0.11 + Math.random() * 0.04;
        lightningAge = 0;
        lightningPeak = reducedMotion ? 0.06 : 0.17;
        nextLightningAt = nowMs + 6800 + Math.random() * 9200;
      }
      if (lightningAge < lightningDuration) {
        lightningAge += dt;
        const u = clamp(lightningAge / lightningDuration, 0, 1);
        const env = u < 0.18 ? u / 0.18 : Math.pow(1 - (u - 0.18) / 0.82, 2.2);
        lightningFlash = lightningPeak * env;
      } else {
        lightningFlash = 0;
      }
    } else {
      lightningFlash = 0;
      lightningAge = 1;
      nextLightningAt = 0;
    }

    // Advance exterior curtain-wall weather Float32Array pool in-place
    if (!reducedMotion) {
      if (weather === "drizzle" || weather === "rain" || weather === "thunder") {
        const baseV = weather === "drizzle" ? 1.45 : weather === "rain" ? 2.55 : 3.55;
        const baseU = weather === "drizzle" ? -0.18 : weather === "rain" ? -0.34 : -0.52;
        for (let i = 0; i < MAX_EXT_WEATHER; i++) {
          const b = i * EXT_WEATHER_STRIDE;
          let u = extWeatherPool[b] + baseU * extWeatherPool[b + 2] * dt;
          let v = extWeatherPool[b + 1] - baseV * extWeatherPool[b + 3] * dt;
          if (u < 0) u += 1;
          else if (u >= 1) u -= 1;
          if (v < 0) v += 1;
          extWeatherPool[b] = u;
          extWeatherPool[b + 1] = v;
        }
      } else if (weather === "snow") {
        for (let i = 0; i < MAX_EXT_WEATHER; i++) {
          const b = i * EXT_WEATHER_STRIDE;
          const ph = extWeatherPool[b + 5] + dt * (1.25 + extWeatherPool[b + 2] * 0.55);
          extWeatherPool[b + 5] = ph;
          let u = extWeatherPool[b] + (Math.sin(ph) * 0.048 + 0.014) * dt;
          let v = extWeatherPool[b + 1] - (0.13 + extWeatherPool[b + 3] * 0.10) * dt;
          if (u < 0) u += 1;
          else if (u >= 1) u -= 1;
          if (v < 0) v += 1;
          extWeatherPool[b] = u;
          extWeatherPool[b + 1] = v;
        }
      } else if (weather === "sakura_wind") {
        for (let i = 0; i < MAX_EXT_WEATHER; i++) {
          const b = i * EXT_WEATHER_STRIDE;
          const ph = extWeatherPool[b + 5] + dt * 2.15;
          extWeatherPool[b + 5] = ph;
          let u = extWeatherPool[b] + (0.145 * extWeatherPool[b + 2] + Math.sin(ph) * 0.028) * dt;
          let v = extWeatherPool[b + 1] - (0.105 * extWeatherPool[b + 3] + Math.cos(ph * 0.85) * 0.022) * dt;
          if (u >= 1) u -= 1;
          else if (u < 0) u += 1;
          if (v < 0) v += 1;
          else if (v >= 1) v -= 1;
          extWeatherPool[b] = u;
          extWeatherPool[b + 1] = v;
        }
      } else if (weather === "breeze") {
        for (let i = 0; i < MAX_EXT_WEATHER; i++) {
          const b = i * EXT_WEATHER_STRIDE;
          const ph = extWeatherPool[b + 5] + dt * 2.5;
          extWeatherPool[b + 5] = ph;
          let u = extWeatherPool[b] + 0.25 * extWeatherPool[b + 2] * dt;
          let v = extWeatherPool[b + 1] + Math.sin(ph) * 0.032 * dt;
          if (u >= 1) u -= 1;
          if (v < 0.08) v = 0.92;
          else if (v > 0.96) v = 0.12;
          extWeatherPool[b] = u;
          extWeatherPool[b + 1] = v;
        }
      }
    }

    // Spawn world-space perimeter weather particles into fixed `particles` pool
    const worldSpanX = WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX;
    if (weather === "breeze") {
      if (Math.random() < 5.5 * density * dt) {
        spawnParticle(
          WORLD_BOUNDS.minX + Math.random() * worldSpanX * 0.72,
          WORLD_BOUNDS.minY + Math.random() * 145,
          46 + Math.random() * 34,
          14 + Math.random() * 14,
          2.8 + Math.random() * 1.4,
          3.1 + Math.random() * 0.9,
          PK_LEAF,
        );
      }
    } else if (weather === "sakura_wind") {
      if (Math.random() < 6.8 * density * dt) {
        spawnParticle(
          WORLD_BOUNDS.minX + Math.random() * worldSpanX * 0.78,
          WORLD_BOUNDS.minY + Math.random() * 155,
          36 + Math.random() * 26,
          16 + Math.random() * 14,
          3.4 + Math.random() * 1.6,
          3.2 + Math.random() * 1.1,
          PK_PETAL,
        );
      }
    } else if (weather === "snow") {
      if (Math.random() < 4.4 * density * dt) {
        spawnParticle(
          WORLD_BOUNDS.minX + Math.random() * worldSpanX * 0.96,
          WORLD_BOUNDS.minY + Math.random() * 90,
          (Math.random() - 0.35) * 14,
          22 + Math.random() * 16,
          4.2 + Math.random() * 2.0,
          1.9 + Math.random() * 1.3,
          PK_SNOW,
        );
      }
    } else if (weather === "overcast_mist") {
      if (Math.random() < 1.9 * density * dt) {
        spawnParticle(
          WORLD_BOUNDS.minX - 60,
          WORLD_BOUNDS.minY + 30 + Math.random() * 260,
          18 + Math.random() * 12,
          (Math.random() - 0.5) * 4,
          6.0 + Math.random() * 2.5,
          44,
          PK_FOG,
        );
      }
    } else if (weather === "storm_fog") {
      if (Math.random() < 4.2 * density * dt) {
        spawnParticle(
          WORLD_BOUNDS.minX - 60,
          WORLD_BOUNDS.minY + Math.random() * 410,
          26 + Math.random() * 16,
          (Math.random() - 0.5) * 6,
          5.2 + Math.random() * 2.2,
          48,
          PK_FOG,
        );
      }
    }

    if (nowMs < fireworksUntil && nowMs >= nextFireworkAt) {
      const fx = WORLD_BOUNDS.minX + 200 + Math.random() * (worldSpanX - 400);
      const fy = WORLD_BOUNDS.minY + 40 + Math.random() * 170;
      burstFirework(fx, fy);
      nextFireworkAt = nowMs + (reducedMotion ? 1150 : 520 + Math.random() * 460);
    }

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const base = i * PARTICLE_STRIDE;
      const maxLife = particles[base + 5];
      if (maxLife <= 0) continue;
      const life = particles[base + 4] + dt;
      if (life >= maxLife) {
        particles[base + 5] = 0;
        continue;
      }
      particles[base + 4] = life;
      const kind = particles[base + 7];
      particles[base] += particles[base + 2] * dt;
      particles[base + 1] += particles[base + 3] * dt;
      if (kind >= PK_CONFETTI_0) {
        particles[base + 2] *= Math.pow(0.92, dt * 60);
        particles[base + 3] += 135 * dt;
      } else if (kind === PK_PETAL || kind === PK_LEAF) {
        particles[base + 1] += Math.sin(simTime * 3.4 + i) * 16 * dt;
      } else if (kind === PK_SNOW) {
        particles[base] += Math.sin(simTime * 1.9 + i * 1.3) * 14 * dt;
      }
    }

    if (stripMode && !camera.isInteracting() && nowMs - stripUserInteractedAt > 6000) {
      let focusActor = null;
      for (const a of actors.values()) {
        if (a.urgent || a.id === selectedNpcId) {
          focusActor = a;
          break;
        }
      }
      if (focusActor) {
        const rect = camera.getViewportRect();
        if (rect && rect.width > 0) {
          const wp = isoToWorld(focusActor.ix, focusActor.iy, 0.5);
          const desiredCamX = rect.width * 0.5 - wp.x * cam.scale;
          cam.x += (desiredCamX - cam.x) * Math.min(1, dt * 2.2);
          camera.clampToBounds();
        }
      }
    }
  }

  // ============================================================================
  // Ultra-Fast Live Rendering Layers (ZERO Per-Frame Gradients or shadowBlur!)
  // ============================================================================

  function drawStudioBackdrop() {
    const tr = Math.round(lit.bgTop[0]), tg = Math.round(lit.bgTop[1]), tb = Math.round(lit.bgTop[2]);
    const mr = Math.round(lit.bgMid[0]), mg = Math.round(lit.bgMid[1]), mb = Math.round(lit.bgMid[2]);
    const br = Math.round(lit.bgBot[0]), bg = Math.round(lit.bgBot[1]), bb = Math.round(lit.bgBot[2]);
    const key = `${tr},${tg},${tb}|${mr},${mg},${mb}|${br},${bg},${bb}`;

    if (stamps.backdropStrip) {
      if (stamps.lastBackdropKey !== key) {
        stamps.lastBackdropKey = key;
        paintVerticalStrip3(stamps.backdropStrip, lit.bgTop, lit.bgMid, lit.bgBot, 0.55);
      }
      ctx.drawImage(stamps.backdropStrip.canvas, 0, 0, canvasCssW, canvasCssH);
    } else {
      ctx.fillStyle = `rgb(${mr},${mg},${mb})`;
      ctx.fillRect(0, 0, canvasCssW, canvasCssH);
    }

    // Pre-baked radial spotlight vignette stamp (zero per-frame createRadialGradient!)
    const vig = lit.nightFactor > 0.52
      ? stamps.vigNight
      : cachedInkDark
        ? (stamps.vigInkDark || stamps.vigNight)
        : lit.duskFactor > 0.42
          ? stamps.vigDusk
          : stamps.vigDay;
    if (vig) {
      const c = worldToScreen(WORLD_BOUNDS.centerX, WORLD_BOUNDS.centerY);
      const rad = Math.max(canvasCssW, canvasCssH) * 0.64;
      ctx.drawImage(vig, c.x - rad, c.y - rad, rad * 2, rad * 2);
    }
  }

  function drawFloorSunbeams() {
    if (!stamps.sunbeam) return;
    const isSparkle = townState.weather === "sparkle_sun" || townState.weather === "rainbow_clear";
    const drift = reducedMotion ? 0 : Math.sin(simTime * 0.25) * 0.14;
    const skew = lit.sunSkew + drift * 0.2;
    const shimmer = isSparkle && !reducedMotion ? (0.94 + Math.sin(simTime * 1.9) * 0.08) : 1.0;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = clamp(lit.sunAlpha * (isSparkle ? 1.12 : 0.92) * shimmer, 0, 0.50);

    for (const w of geo.northWindows) {
      const bw = Math.min(3.4, (w.s1 - w.s0) * (isSparkle ? 0.78 : 0.72));
      const gx = w.s0 + (w.s1 - w.s0 - bw) * 0.5;
      const len = isSparkle ? 6.9 : 6.2;
      const p0 = isoToWorld(gx, 0.15);
      const p1 = isoToWorld(gx + bw, 0.15);
      const p3 = isoToWorld(gx - skew * len * 0.38, 0.15 + len);
      ctx.save();
      ctx.transform((p1.x - p0.x) / 64, (p1.y - p0.y) / 64, (p3.x - p0.x) / 128, (p3.y - p0.y) / 128, p0.x, p0.y);
      ctx.drawImage(stamps.sunbeam, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawFloorAndPlinth() {
    if (!blitSprite(floorCache)) {
      paintStaticFloorAndPlinth(ctx);
    }

    const c00 = isoToWorld(0, 0, 0);
    const c10 = isoToWorld(ISO_COLS, 0, 0);
    const c11 = isoToWorld(ISO_COLS, ISO_ROWS, 0);
    const c01 = isoToWorld(0, ISO_ROWS, 0);
    const hasSun = lit.sunAlpha > 0.015;
    const hasCloudSweep = townState.weather === "partly_cloudy" && lit.nightFactor < 0.65 && Boolean(stamps.cloudShadow);
    const hasHover = Boolean(hoveredHit && hoveredHit.kind === "zone" && hoveredHit.data?.isoBounds);
    const hasTint = lit.floorTintA > 0.005;

    if (!hasSun && !hasCloudSweep && !hasHover && !hasTint) return;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(c00.x, c00.y); ctx.lineTo(c10.x, c10.y); ctx.lineTo(c11.x, c11.y); ctx.lineTo(c01.x, c01.y);
    ctx.closePath();
    ctx.clip();

    if (hasSun) drawFloorSunbeams();
    if (hasCloudSweep) {
      const sweepAlpha = clamp((1 - lit.nightFactor) * 0.56, 0, 0.56);
      const t = reducedMotion ? 0.35 : (simTime * 0.032) % 1;
      ctx.save();
      ctx.globalAlpha = sweepAlpha;
      for (let si = 0; si < 2; si++) {
        const u = ((t + si * 0.52) % 1.24) - 0.12;
        const p = isoToWorld(u * ISO_COLS, (0.28 + si * 0.40) * ISO_ROWS, 0);
        ctx.drawImage(stamps.cloudShadow, p.x - 190, p.y - 78, 380, 156);
      }
      ctx.restore();
    }
    if (hasHover) {
      const b = hoveredHit.data.isoBounds;
      const pulse = 0.74 + Math.sin(simTime * 4.5) * 0.22;
      const zCol = hoveredHit.color || geo.colors.accent;
      drawPolyOn(ctx, [isoToWorld(b.x0, b.y0), isoToWorld(b.x1, b.y0), isoToWorld(b.x1, b.y1), isoToWorld(b.x0, b.y1)], hexAlpha(zCol, 0.13 * pulse), hexAlpha(zCol, 0.68 * pulse), 1.8);
    }
    if (hasTint) {
      drawPolyOn(ctx, [c00, c10, c11, c01], rgbStr(lit.floorTint, lit.floorTintA));
    }
    ctx.restore();
  }

  const OCEAN_SKY_TOP_TINT = [118, 198, 242];
  const OCEAN_SKY_BOT_TINT = [224, 244, 254];
  const TWILIGHT_SKY_TOP_TINT = [52, 58, 96];
  const TWILIGHT_SKY_BOT_TINT = [222, 168, 146];
  const SEA_FAR_DAY = [108, 194, 232];
  const SEA_FAR_NIGHT = [28, 60, 108];
  const SEA_NEAR_DAY = [44, 148, 204];
  const SEA_NEAR_NIGHT = [18, 44, 84];

  function drawExteriorVista(isNW, spanLen, p0, p1, p2, p3) {
    const view = geo.exteriorView;
    const weather = townState.weather;
    const minY = Math.min(p2.y, p3.y);
    const maxY = Math.max(p0.y, p1.y);
    const minX = Math.min(p0.x, p1.x) - 10;
    const maxW = Math.abs(p1.x - p0.x) + 20;

    // Sky vertical gradient cached into 2x32 strip (painted directly ONLY when integer RGB changes — ZERO createLinearGradient!)
    if (view === "ocean") {
      mixRgbInPlace(scratchSkyTop, lit.skyTop, OCEAN_SKY_TOP_TINT, 0.35 * (1 - lit.nightFactor));
      mixRgbInPlace(scratchSkyBot, lit.skyBot, OCEAN_SKY_BOT_TINT, 0.35 * (1 - lit.nightFactor));
    } else if (view === "twilight_city") {
      mixRgbInPlace(scratchSkyTop, lit.skyTop, TWILIGHT_SKY_TOP_TINT, 0.30);
      mixRgbInPlace(scratchSkyBot, lit.skyBot, TWILIGHT_SKY_BOT_TINT, 0.22 * (1 - lit.nightFactor));
    } else {
      scratchSkyTop[0] = lit.skyTop[0]; scratchSkyTop[1] = lit.skyTop[1]; scratchSkyTop[2] = lit.skyTop[2];
      scratchSkyBot[0] = lit.skyBot[0]; scratchSkyBot[1] = lit.skyBot[1]; scratchSkyBot[2] = lit.skyBot[2];
    }
    const skyKey = `${Math.round(scratchSkyTop[0])},${Math.round(scratchSkyTop[1])},${Math.round(scratchSkyTop[2])}|${Math.round(scratchSkyBot[0])},${Math.round(scratchSkyBot[1])},${Math.round(scratchSkyBot[2])}`;

    if (stamps.skyStrip) {
      if (stamps.lastSkyKey !== skyKey) {
        stamps.lastSkyKey = skyKey;
        paintVerticalStrip2(stamps.skyStrip, scratchSkyTop, scratchSkyBot);
      }
      ctx.drawImage(stamps.skyStrip.canvas, minX, minY - 10, maxW, maxY - minY + 20);
    } else {
      ctx.fillStyle = rgbStr(scratchSkyBot);
      ctx.fillRect(minX, minY - 10, maxW, maxY - minY + 20);
    }

    // Restrained distant lightning glow illuminating the exterior sky (`thunder`)
    if (weather === "thunder" && lightningFlash > 0.004) {
      ctx.fillStyle = `rgba(222, 236, 255, ${(lightningFlash * 0.92).toFixed(3)})`;
      ctx.fillRect(minX, minY - 10, maxW, maxY - minY + 20);
    }

    const vistaPt = (u, z) => (isNW ? isoToWorld(0, u * spanLen, z) : isoToWorld(u * spanLen, 0, z));

    // Luminous twinkling night stars (warm white, soft gold, pale ice blue)
    if (lit.starAlpha > 0.03) {
      for (let i = 0; i < 22; i++) {
        const u = ((i * 29 + (isNW ? 7 : 19)) % 94) / 100 + 0.03;
        const v = 0.50 + ((i * 41) % 45) / 100;
        const sp = vistaPt(u, v * WALL_H);
        const tw = 0.52 + 0.48 * Math.sin(simTime * 2.2 + i * 1.9);
        const a = (lit.starAlpha * tw * 0.88).toFixed(3);
        ctx.fillStyle = i % 5 === 0
          ? `rgba(255, 238, 198, ${a})`
          : i % 4 === 0
            ? `rgba(202, 228, 255, ${a})`
            : `rgba(238, 246, 255, ${a})`;
        const sz = i % 6 === 0 ? 2.6 : 1.9;
        ctx.fillRect(sp.x - sz * 0.5, sp.y - sz * 0.5, sz, sz);
      }
    }

    // Delicate translucent pastel rainbow arc behind exterior glass windows (`rainbow_clear`, pre-baked stamp!)
    if (weather === "rainbow_clear" && stamps.rainbowArc) {
      const rbAlpha = clamp((1 - lit.nightFactor * 0.76) * (isNW ? 0.46 : 0.86), 0.14, 0.88);
      const rbCenter = vistaPt(isNW ? 0.56 : 0.48, WALL_H * 0.42);
      const rbW = isNW ? 250 : 340;
      const rbH = isNW ? 125 : 170;
      ctx.save();
      ctx.globalAlpha = rbAlpha;
      ctx.translate(rbCenter.x, rbCenter.y);
      ctx.rotate(isNW ? -0.18 : 0.16);
      ctx.drawImage(stamps.rainbowArc, -rbW * 0.5, -rbH * 0.78, rbW, rbH);
      ctx.restore();
    }

    // Weather-aware drifting clouds
    const isHeavyCloud =
      weather === "cloudy" ||
      weather === "overcast_mist" ||
      weather === "drizzle" ||
      weather === "rain" ||
      weather === "thunder" ||
      weather === "storm_fog";
    if (isHeavyCloud) {
      const isStorm = weather === "rain" || weather === "thunder";
      const isOutage = weather === "storm_fog";
      const cloudAlpha = isStorm ? 0.52 : isOutage ? 0.44 : 0.58;
      const colTop = isOutage
        ? (lit.nightFactor > 0.5 ? `rgba(74, 70, 98, ${cloudAlpha})` : `rgba(176, 170, 200, ${cloudAlpha})`)
        : isStorm
          ? (lit.nightFactor > 0.5 ? `rgba(46, 60, 88, ${cloudAlpha})` : `rgba(128, 146, 172, ${cloudAlpha})`)
          : (lit.nightFactor > 0.5 ? `rgba(62, 78, 108, ${cloudAlpha})` : `rgba(222, 230, 238, ${cloudAlpha})`);
      const colBot = isOutage
        ? `rgba(122, 116, 152, ${(cloudAlpha * 0.72).toFixed(2)})`
        : isStorm
          ? `rgba(82, 98, 126, ${(cloudAlpha * 0.82).toFixed(2)})`
          : `rgba(178, 190, 204, ${(cloudAlpha * 0.68).toFixed(2)})`;
      const speed = isStorm ? 0.011 : 0.005;
      const count = 6;
      for (let ci = 0; ci < count; ci++) {
        const drift = reducedMotion ? 0 : simTime * speed * (1 + (ci % 2) * 0.25);
        const u = ((ci * 0.21 + drift + (isNW ? 0.06 : 0.18)) % 1.24) - 0.12;
        const cp = vistaPt(u, WALL_H * (0.72 + (ci % 3) * 0.09));
        const rx = 50 + (ci % 3) * 14;
        ctx.fillStyle = colBot;
        ctx.beginPath();
        ctx.ellipse(cp.x, cp.y + 4, rx, 12, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = colTop;
        ctx.beginPath();
        ctx.ellipse(cp.x, cp.y, rx * 0.92, 11, 0, 0, Math.PI * 2);
        ctx.ellipse(cp.x + rx * 0.38, cp.y - 5, rx * 0.52, 9, 0, 0, Math.PI * 2);
        ctx.ellipse(cp.x - rx * 0.34, cp.y - 4, rx * 0.46, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (weather === "partly_cloudy" || weather === "snow") {
      const count = weather === "partly_cloudy" ? 5 : 4;
      const baseAlpha = weather === "snow" ? 0.48 : clamp(0.28 + lit.sunAlpha * 1.45, 0.26, 0.72);
      const topCol = lit.nightFactor > 0.5
        ? `rgba(96, 118, 156, ${(baseAlpha * 0.58).toFixed(3)})`
        : `rgba(255, 253, 249, ${baseAlpha.toFixed(3)})`;
      const shadeCol = lit.nightFactor > 0.5
        ? `rgba(56, 72, 108, ${(baseAlpha * 0.50).toFixed(3)})`
        : `rgba(186, 206, 228, ${(baseAlpha * 0.55).toFixed(3)})`;
      for (let ci = 0; ci < count; ci++) {
        const drift = reducedMotion ? 0 : simTime * (weather === "partly_cloudy" ? 0.013 : 0.006);
        const u = ((ci * 0.24 + drift + (isNW ? 0.08 : 0.22)) % 1.22) - 0.11;
        const cp = vistaPt(u, WALL_H * (0.71 + (ci % 3) * 0.09));
        const rx = 44 + (ci % 2) * 12;
        ctx.fillStyle = shadeCol;
        ctx.beginPath();
        ctx.ellipse(cp.x + 2, cp.y + 4, rx * 0.96, 10, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = topCol;
        ctx.beginPath();
        ctx.ellipse(cp.x, cp.y, rx, 11, 0, 0, Math.PI * 2);
        ctx.ellipse(cp.x + 19, cp.y - 6, rx * 0.55, 9, 0, 0, Math.PI * 2);
        ctx.ellipse(cp.x - 16, cp.y - 4, rx * 0.48, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (lit.sunAlpha > 0.06) {
      const speed = weather === "breeze" ? 0.015 : weather === "sakura_wind" ? 0.009 : 0.004;
      ctx.fillStyle = weather === "sakura_wind"
        ? `rgba(255, 248, 250, ${clamp(lit.sunAlpha * 1.25, 0, 0.54).toFixed(3)})`
        : `rgba(255, 253, 248, ${clamp(lit.sunAlpha * 1.32, 0, 0.58).toFixed(3)})`;
      for (let ci = 0; ci < 3; ci++) {
        const drift = reducedMotion ? 0 : simTime * speed;
        const u = ((ci * 0.34 + drift + (isNW ? 0.1 : 0.24)) % 1.16) - 0.08;
        const cp = vistaPt(u, WALL_H * (0.76 + (ci % 2) * 0.09));
        ctx.beginPath();
        ctx.ellipse(cp.x, cp.y, 40, 10, 0, 0, Math.PI * 2);
        ctx.ellipse(cp.x + 16, cp.y - 4, 24, 8, 0, 0, Math.PI * 2);
        ctx.ellipse(cp.x - 14, cp.y - 3, 20, 7, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const windSpeedFreq = weather === "breeze" ? 1.95 : weather === "thunder" ? 1.80 : weather === "sakura_wind" ? 1.45 : 0.90;

    if (view === "ocean") {
      const seaTop = vistaPt(0, 1.85), seaEnd = vistaPt(1, 1.85);
      const seaBot0 = vistaPt(0, 0), seaBot1 = vistaPt(1, 0);
      mixRgbInPlace(scratchSeaFar, SEA_FAR_DAY, SEA_FAR_NIGHT, lit.nightFactor);
      mixRgbInPlace(scratchSeaNear, SEA_NEAR_DAY, SEA_NEAR_NIGHT, lit.nightFactor);
      const seaKey = `${Math.round(scratchSeaFar[0])},${Math.round(scratchSeaFar[1])},${Math.round(scratchSeaFar[2])}|${Math.round(scratchSeaNear[0])},${Math.round(scratchSeaNear[1])},${Math.round(scratchSeaNear[2])}`;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(seaTop.x, seaTop.y); ctx.lineTo(seaEnd.x, seaEnd.y); ctx.lineTo(seaBot1.x, seaBot1.y); ctx.lineTo(seaBot0.x, seaBot0.y);
      ctx.closePath();
      ctx.clip();
      if (stamps.seaStrip) {
        if (stamps.lastSeaKey !== seaKey) {
          stamps.lastSeaKey = seaKey;
          paintVerticalStrip2(stamps.seaStrip, scratchSeaFar, scratchSeaNear);
        }
        const syMin = Math.min(seaTop.y, seaEnd.y);
        const syMax = Math.max(seaBot0.y, seaBot1.y);
        ctx.drawImage(stamps.seaStrip.canvas, minX, syMin, maxW, Math.max(4, syMax - syMin));
      } else {
        ctx.fillStyle = rgbStr(scratchSeaNear);
        ctx.fill();
      }
      ctx.restore();

      // Distant headland
      ctx.fillStyle = rgbStr(mixRgb([146, 184, 198], [32, 48, 78], lit.nightFactor), 0.55);
      ctx.beginPath();
      const islA = vistaPt(0.08, 1.85), islB = vistaPt(0.42, 1.85), islPeak = vistaPt(0.24, 2.38);
      ctx.moveTo(islA.x, islA.y); ctx.quadraticCurveTo(islPeak.x, islPeak.y, islB.x, islB.y); ctx.closePath(); ctx.fill();

      // Shimmer waves (single batched path!)
      ctx.strokeStyle = lit.nightFactor > 0.5 ? "rgba(220, 236, 255, 0.38)" : "rgba(255, 255, 255, 0.50)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let wi = 0; wi < 10; wi++) {
        const u = ((wi * 0.17 + (reducedMotion ? 0 : simTime * (weather === "breeze" ? 0.015 : 0.008))) % 0.88) + 0.06;
        const z = 0.65 + (wi % 4) * 0.28;
        const a = vistaPt(u, z), b = vistaPt(u + 0.055, z);
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();

      // Tiny crisp white sailboats
      const boatCount = isNW ? 2 : 3;
      for (let bi = 0; bi < boatCount; bi++) {
        const drift = reducedMotion ? 0 : simTime * (0.0045 + bi * 0.0012);
        const u = ((0.18 + bi * 0.30 + drift) % 0.86) + 0.07;
        const bob = reducedMotion ? 0 : Math.sin(simTime * 2.0 + bi * 2.2) * 1.4;
        const bp = vistaPt(u, 1.38 + (bi % 2) * 0.28);
        ctx.fillStyle = lit.nightFactor > 0.5 ? "#94a3b8" : "#2e4866";
        ctx.beginPath(); ctx.moveTo(bp.x - 8, bp.y + bob); ctx.lineTo(bp.x + 8, bp.y + bob); ctx.lineTo(bp.x + 5, bp.y + 3.2 + bob); ctx.lineTo(bp.x - 5, bp.y + 3.2 + bob); ctx.closePath(); ctx.fill();
        ctx.fillStyle = lit.nightFactor > 0.5 ? "#dbeafe" : "#ffffff";
        ctx.beginPath(); ctx.moveTo(bp.x, bp.y - 1 + bob); ctx.lineTo(bp.x, bp.y - 13 + bob); ctx.lineTo(bp.x + 7, bp.y - 1 + bob); ctx.closePath(); ctx.fill();
        ctx.fillStyle = lit.nightFactor > 0.5 ? "#bfdbfe" : "#f1f5f9";
        ctx.beginPath(); ctx.moveTo(bp.x - 1, bp.y - 1 + bob); ctx.lineTo(bp.x - 1, bp.y - 10 + bob); ctx.lineTo(bp.x - 6, bp.y - 1 + bob); ctx.closePath(); ctx.fill();
      }
    } else if (view === "bamboo") {
      ctx.fillStyle = rgbStr(mixRgb([124, 152, 134], [32, 48, 56], lit.nightFactor), 0.36);
      ctx.beginPath();
      const m0 = vistaPt(0, 0.3);
      ctx.moveTo(m0.x, m0.y + 70);
      for (let s = 0; s <= 10; s++) {
        const u = s / 10;
        const mp = vistaPt(u, 1.75 + Math.sin(u * 6.5 + (isNW ? 0.4 : 2.2)) * 0.52);
        ctx.lineTo(mp.x, mp.y);
      }
      const m1 = vistaPt(1, 0.3);
      ctx.lineTo(m1.x, m1.y + 70); ctx.closePath(); ctx.fill();

      const stalkCount = isNW ? 10 : 12;
      const bambooAmp = weather === "breeze" ? 6.8 : weather === "thunder" ? 5.6 : weather === "sakura_wind" ? 4.8 : 3.2;
      for (let i = 0; i < stalkCount; i++) {
        const u = (i + 0.35) / stalkCount;
        const sway = reducedMotion ? 0 : Math.sin(simTime * windSpeedFreq + i * 1.1) * bambooAmp;
        const bBot = vistaPt(u, 0.25);
        const bTop = vistaPt(u, WALL_H * (0.76 + (i % 3) * 0.08));
        const col = i % 2 === 0
          ? rgbStr(mixRgb([92, 146, 98], [32, 58, 52], lit.nightFactor), 0.72)
          : rgbStr(mixRgb([122, 168, 114], [42, 72, 62], lit.nightFactor), 0.62);
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.6 + (i % 2) * 1.0;
        ctx.beginPath();
        ctx.moveTo(bBot.x, bBot.y + 12);
        ctx.quadraticCurveTo(lerp(bBot.x, bTop.x, 0.5) + sway * 0.5, lerp(bBot.y, bTop.y, 0.5), bTop.x + sway, bTop.y);
        ctx.stroke();
        ctx.fillStyle = col;
        for (let seg = 1; seg <= 3; seg++) {
          const t = seg * 0.26;
          const lx = lerp(bBot.x, bTop.x + sway, t), ly = lerp(bBot.y, bTop.y, t);
          ctx.beginPath();
          ctx.ellipse(lx + 9, ly - 2, 10, 2.6, -0.35, 0, Math.PI * 2);
          ctx.ellipse(lx - 8, ly - 4, 9, 2.4, 0.38, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (view === "twilight_city") {
      const towerCount = isNW ? 8 : 10;
      for (let i = 0; i < towerCount; i++) {
        const u0 = i / towerCount + 0.015;
        const u1 = u0 + (0.068 + (i % 3) * 0.022);
        const th = 1.45 + ((i * 37 + (isNW ? 11 : 23)) % 18) * 0.10;
        const baseRgb = i % 2 === 0
          ? mixRgb([124, 134, 152], [28, 38, 64], Math.max(0.35, lit.nightFactor))
          : mixRgb([144, 150, 166], [36, 48, 76], Math.max(0.35, lit.nightFactor));
        drawPolyOn(ctx, [vistaPt(u0, 0.25), vistaPt(u1, 0.25), vistaPt(u1, th), vistaPt(u0, th)], rgbStr(baseRgb, 0.80));
        const winGlow = Math.max(0.30, lit.bokehAlpha);
        for (let wy = 0.65; wy < th - 0.2; wy += 0.28) {
          for (let col = 0; col < 3; col++) {
            if (((i * 7 + Math.round(wy * 10) + col * 3) % 5) === 0) continue;
            const wp = vistaPt(lerp(u0, u1, 0.22 + col * 0.28), wy);
            ctx.fillStyle = (i + col) % 3 === 0
              ? `rgba(162, 208, 255, ${(0.60 * winGlow).toFixed(2)})`
              : `rgba(255, 220, 148, ${(0.76 * winGlow).toFixed(2)})`;
            ctx.fillRect(wp.x - 1.5, wp.y - 1.2, 3.0, 2.2);
          }
        }
      }
    } else {
      // Nordic "city": Pastel architectural towers (with cozy evening/night lit windows!) + park hills + swaying treetops
      const bCount = isNW ? 6 : 8;
      for (let i = 0; i < bCount; i++) {
        const u0 = i / bCount + 0.02, u1 = u0 + 0.088;
        const bh = 1.68 + ((i * 23 + (isNW ? 5 : 13)) % 10) * 0.13;
        const col = rgbStr(mixRgb([176, 192, 208], [38, 54, 88], lit.nightFactor), lit.nightFactor > 0.45 ? 0.56 : 0.36);
        drawPolyOn(ctx, [vistaPt(u0, 0.3), vistaPt(u1, 0.3), vistaPt(u1, bh), vistaPt(u0, bh)], col);
        if (lit.bokehAlpha > 0.14) {
          for (let wy = 0.78; wy < bh - 0.20; wy += 0.30) {
            for (let wc = 0; wc < 2; wc++) {
              if (((i * 5 + Math.round(wy * 10) + wc * 3) % 4) === 0) continue;
              const wp = vistaPt(lerp(u0, u1, 0.30 + wc * 0.40), wy);
              ctx.fillStyle = (i + wc) % 4 === 0
                ? `rgba(182, 218, 255, ${(lit.bokehAlpha * 0.56).toFixed(2)})`
                : `rgba(255, 224, 152, ${(lit.bokehAlpha * 0.72).toFixed(2)})`;
              ctx.fillRect(wp.x - 1.8, wp.y - 1.1, 3.6, 2.2);
            }
          }
        }
      }

      ctx.fillStyle = rgbStr(lit.treeA, 0.26);
      ctx.beginPath();
      const hStart = vistaPt(0, 0.35), hEnd = vistaPt(1, 0.35);
      ctx.moveTo(hStart.x, hStart.y + 80);
      for (let s = 0; s <= 12; s++) {
        const u = s / 12;
        const hp = vistaPt(u, 1.32 + Math.sin(u * 7.2 + (isNW ? 0 : 2.1)) * 0.34);
        ctx.lineTo(hp.x, hp.y);
      }
      ctx.lineTo(hEnd.x, hEnd.y + 80); ctx.closePath(); ctx.fill();

      const count = isNW ? 6 : 8;
      const windAmp = weather === "breeze" ? 6.4 : weather === "thunder" ? 5.2 : weather === "sakura_wind" ? 4.4 : 2.8;
      for (let i = 0; i < count; i++) {
        const u = (i + 0.42) / count;
        const sway = reducedMotion ? 0 : Math.sin(simTime * windSpeedFreq + i * 1.4) * windAmp;
        const base = vistaPt(u, 0.32);
        const r = 20 + (i % 3) * 8;
        ctx.strokeStyle = lit.nightFactor > 0.5 ? "rgba(38,52,78,0.68)" : "rgba(116, 98, 82, 0.40)";
        ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.moveTo(base.x, base.y + 10); ctx.lineTo(base.x + sway * 0.4, base.y - r * 1.05); ctx.stroke();
        ctx.fillStyle = rgbStr(lit.treeA, 0.62);
        ctx.beginPath();
        ctx.arc(base.x - 9 + sway, base.y - r * 1.02, r * 0.84, 0, Math.PI * 2);
        ctx.arc(base.x + 11 + sway * 0.9, base.y - r * 0.94, r * 0.74, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = rgbStr(lit.treeB, 0.58);
        ctx.beginPath(); ctx.arc(base.x + 2 + sway * 1.15, base.y - r * 1.45, r * 0.80, 0, Math.PI * 2); ctx.fill();
        if (weather === "snow") {
          // Soft winter snow cap glaze on exterior treetops
          ctx.fillStyle = lit.nightFactor > 0.5 ? "rgba(196, 214, 236, 0.28)" : "rgba(246, 250, 255, 0.52)";
          ctx.beginPath(); ctx.arc(base.x + 2 + sway * 1.18, base.y - r * 1.70, r * 0.52, Math.PI, 0); ctx.fill();
        } else if (weather === "sakura_wind") {
          // Soft pink cherry-blossom crown accents on exterior trees
          ctx.fillStyle = lit.nightFactor > 0.5 ? "rgba(222, 166, 192, 0.34)" : "rgba(255, 206, 222, 0.54)";
          ctx.beginPath(); ctx.arc(base.x + 4 + sway * 1.18, base.y - r * 1.62, r * 0.56, 0, Math.PI * 2); ctx.fill();
        } else if (lit.sunAlpha > 0.05) {
          ctx.fillStyle = `rgba(232, 245, 212, ${(lit.sunAlpha * 0.82).toFixed(3)})`;
          ctx.beginPath(); ctx.arc(base.x + 5 + sway * 1.2, base.y - r * 1.68, r * 0.44, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    // Soft city evening/night bokeh lights outside windows
    if (lit.bokehAlpha > 0.02) {
      for (const bk of bokehDots) {
        const sp = vistaPt(bk.u, bk.v * WALL_H * 0.72);
        const glow = reducedMotion ? 0.85 : 0.65 + 0.35 * Math.sin(simTime * 1.6 + bk.phase);
        ctx.fillStyle = rgbStr(bk.col, lit.bokehAlpha * 0.44 * glow);
        ctx.beginPath(); ctx.arc(sp.x, sp.y, bk.r, 0, Math.PI * 2); ctx.fill();
      }
    }

    // Pre-allocated Float32Array pooled weather overlays outside panoramic windows (ZERO per-frame allocations!)
    const poolStart = isNW ? 0 : 64;
    const densityMul = reducedMotion ? 0.5 : 1.0;

    if (weather === "overcast_mist" && stamps.mistVeil) {
      ctx.save();
      ctx.fillStyle = lit.nightFactor > 0.5 ? "rgba(150, 168, 196, 0.14)" : "rgba(228, 236, 242, 0.22)";
      ctx.fillRect(minX, minY - 10, maxW, maxY - minY + 20);
      ctx.globalAlpha = lit.nightFactor > 0.5 ? 0.36 : 0.58;
      for (let mi = 0; mi < 5; mi++) {
        const drift = reducedMotion ? 0 : simTime * (0.012 + mi * 0.003);
        const u = ((mi * 0.24 + drift + (isNW ? 0.05 : 0.2)) % 1.36) - 0.18;
        const mp = vistaPt(u, WALL_H * (0.18 + mi * 0.14));
        const mw = 230 + (mi % 2) * 70;
        const mh = 76 + (mi % 3) * 18;
        ctx.drawImage(stamps.mistVeil, mp.x - mw * 0.5, mp.y - mh * 0.5, mw, mh);
      }
      ctx.restore();
    } else if (weather === "storm_fog" && stamps.stormMistVeil) {
      ctx.save();
      ctx.fillStyle = lit.nightFactor > 0.5 ? "rgba(92, 84, 128, 0.22)" : "rgba(148, 138, 178, 0.26)";
      ctx.fillRect(minX, minY - 10, maxW, maxY - minY + 20);
      ctx.globalAlpha = lit.nightFactor > 0.5 ? 0.52 : 0.68;
      for (let mi = 0; mi < 5; mi++) {
        const drift = reducedMotion ? 0 : simTime * (0.016 + mi * 0.004);
        const u = ((mi * 0.23 + drift + (isNW ? 0.1 : 0.32)) % 1.38) - 0.19;
        const mp = vistaPt(u, WALL_H * (0.16 + mi * 0.16));
        const mw = 250 + (mi % 2) * 80;
        const mh = 86 + (mi % 3) * 20;
        ctx.drawImage(stamps.stormMistVeil, mp.x - mw * 0.5, mp.y - mh * 0.5, mw, mh);
      }
      ctx.restore();
    } else if (weather === "drizzle" || weather === "rain" || weather === "thunder") {
      const count = Math.floor((weather === "drizzle" ? 26 : weather === "rain" ? 48 : 64) * densityMul);
      const dxFar = weather === "drizzle" ? -2.4 : weather === "rain" ? -4.2 : -6.2;
      const dyFar = weather === "drizzle" ? 9.5 : weather === "rain" ? 13.5 : 17.0;
      const dxNear = weather === "drizzle" ? -3.4 : weather === "rain" ? -6.0 : -8.8;
      const dyNear = weather === "drizzle" ? 12.5 : weather === "rain" ? 18.5 : 23.0;

      // Subtle cool-blue exterior rain contrast tint that warms the interior lamps
      if (weather !== "drizzle") {
        ctx.fillStyle = weather === "thunder" ? "rgba(44, 68, 110, 0.14)" : "rgba(56, 88, 136, 0.10)";
        ctx.fillRect(minX, minY - 10, maxW, maxY - minY + 20);
      }

      // Layer 1: Far soft diagonal rain threads (1 batched stroke)
      ctx.strokeStyle = weather === "drizzle" ? "rgba(218, 238, 255, 0.30)" : "rgba(202, 228, 255, 0.30)";
      ctx.lineWidth = weather === "drizzle" ? 0.78 : 0.95;
      ctx.beginPath();
      for (let i = 0; i < count; i += 2) {
        const b = (poolStart + i) * EXT_WEATHER_STRIDE;
        const rp = vistaPt(extWeatherPool[b], 0.18 + extWeatherPool[b + 1] * (WALL_H - 0.18));
        ctx.moveTo(rp.x, rp.y);
        ctx.lineTo(rp.x + dxFar, rp.y + dyFar);
      }
      ctx.stroke();

      // Layer 2: Near crisp slanting rain streaks (1 batched stroke)
      ctx.strokeStyle = weather === "drizzle" ? "rgba(226, 244, 255, 0.44)" : weather === "rain" ? "rgba(220, 242, 255, 0.56)" : "rgba(228, 246, 255, 0.64)";
      ctx.lineWidth = weather === "drizzle" ? 0.95 : weather === "rain" ? 1.25 : 1.45;
      ctx.beginPath();
      for (let i = 1; i < count; i += 2) {
        const b = (poolStart + i) * EXT_WEATHER_STRIDE;
        const rp = vistaPt(extWeatherPool[b], 0.18 + extWeatherPool[b + 1] * (WALL_H - 0.18));
        ctx.moveTo(rp.x, rp.y);
        ctx.lineTo(rp.x + dxNear, rp.y + dyNear);
      }
      ctx.stroke();
    } else if (weather === "snow") {
      const count = Math.floor(46 * densityMul);
      // Small distant snowflakes (1 batched fill)
      ctx.fillStyle = "rgba(244, 249, 255, 0.58)";
      ctx.beginPath();
      for (let i = 0; i < count; i += 2) {
        const b = (poolStart + i) * EXT_WEATHER_STRIDE;
        const r = 1.15 + extWeatherPool[b + 4] * 0.55;
        const sp = vistaPt(extWeatherPool[b], 0.18 + extWeatherPool[b + 1] * (WALL_H - 0.18));
        ctx.moveTo(sp.x + r, sp.y);
        ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      }
      ctx.fill();

      // Larger soft fluttering foreground flakes (1 batched fill)
      ctx.fillStyle = "rgba(255, 255, 255, 0.84)";
      ctx.beginPath();
      for (let i = 1; i < count; i += 2) {
        const b = (poolStart + i) * EXT_WEATHER_STRIDE;
        const r = 1.85 + extWeatherPool[b + 4] * 0.85;
        const sp = vistaPt(extWeatherPool[b], 0.18 + extWeatherPool[b + 1] * (WALL_H - 0.18));
        ctx.moveTo(sp.x + r, sp.y);
        ctx.arc(sp.x, sp.y, r, 0, Math.PI * 2);
      }
      ctx.fill();
    } else if (weather === "sakura_wind") {
      const count = Math.floor(28 * densityMul);
      for (let pass = 0; pass < 2; pass++) {
        ctx.fillStyle = pass === 0 ? "rgba(255, 214, 228, 0.84)" : "rgba(255, 174, 200, 0.78)";
        ctx.beginPath();
        for (let i = pass; i < count; i += 2) {
          const b = (poolStart + i) * EXT_WEATHER_STRIDE;
          const sp = vistaPt(extWeatherPool[b], 0.22 + extWeatherPool[b + 1] * (WALL_H - 0.25));
          const rx = 2.6 + extWeatherPool[b + 4] * 1.1;
          const ry = rx * 0.52;
          const ang = extWeatherPool[b + 5] + simTime * 1.6;
          ctx.moveTo(sp.x + Math.cos(ang) * rx, sp.y + Math.sin(ang) * rx);
          ctx.ellipse(sp.x, sp.y, rx, ry, ang, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    } else if (weather === "breeze") {
      // Soft gliding wind-streak ribbons (1 batched stroke)
      ctx.strokeStyle = lit.nightFactor > 0.5 ? "rgba(206, 228, 255, 0.20)" : "rgba(255, 255, 255, 0.34)";
      ctx.lineWidth = 1.15;
      ctx.lineCap = "round";
      ctx.beginPath();
      const streaks = Math.floor(8 * densityMul);
      for (let i = 0; i < streaks; i++) {
        const b = (poolStart + i) * EXT_WEATHER_STRIDE;
        const u = extWeatherPool[b];
        const z = 0.75 + extWeatherPool[b + 1] * (WALL_H - 1.15);
        const a = vistaPt(u, z);
        const m = vistaPt(u + 0.06, z + 0.06 * Math.sin(extWeatherPool[b + 5]));
        const e = vistaPt(u + 0.13, z + 0.02);
        ctx.moveTo(a.x, a.y);
        ctx.quadraticCurveTo(m.x, m.y, e.x, e.y);
      }
      ctx.stroke();

      // Floating leaf wisps outside windows (1 batched fill)
      ctx.fillStyle = lit.nightFactor > 0.5 ? "rgba(114, 168, 128, 0.62)" : "rgba(134, 192, 122, 0.78)";
      ctx.beginPath();
      const leaves = Math.floor(14 * densityMul);
      for (let i = 0; i < leaves; i++) {
        const b = (poolStart + 10 + i) * EXT_WEATHER_STRIDE;
        const lp = vistaPt(extWeatherPool[b], 0.35 + extWeatherPool[b + 1] * (WALL_H - 0.55));
        const rx = 2.6 + extWeatherPool[b + 4] * 0.9;
        const ang = extWeatherPool[b + 5] * 0.9 + simTime * 1.4;
        ctx.moveTo(lp.x + Math.cos(ang) * rx, lp.y + Math.sin(ang) * rx);
        ctx.ellipse(lp.x, lp.y, rx, rx * 0.44, ang, 0, Math.PI * 2);
      }
      ctx.fill();
    }
  }

  function drawWallClock(ix) {
    const c = geo.colors;
    const center = isoToWorld(ix, 0.02, 2.38);
    ctx.save();
    ctx.translate(center.x, center.y);
    ctx.transform(0.88, 0.44, 0, 1, 0, 0);
    ctx.fillStyle = c.wallPlaster;
    ctx.strokeStyle = c.brass;
    ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const hrAngle = ((townState.townHour % 12) / 12) * Math.PI * 2 - Math.PI * 0.5;
    const minAngle = ((townState.townHour % 1) * Math.PI * 2) - Math.PI * 0.5;
    ctx.strokeStyle = c.ink; ctx.lineWidth = 1.6; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(hrAngle) * 5.2, Math.sin(hrAngle) * 5.2); ctx.stroke();
    ctx.lineWidth = 1.1;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(minAngle) * 7.8, Math.sin(minAngle) * 7.8); ctx.stroke();
    ctx.fillStyle = c.brass;
    ctx.beginPath(); ctx.arc(0, 0, 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawBackGlassWalls() {
    // 1. Live exterior vistas clipped cleanly inside NW & NE curtain wall bounds
    const drawSideVista = (isNW) => {
      const spanLen = isNW ? ISO_ROWS : ISO_COLS;
      const p0 = isoToWorld(0, 0, 0);
      const p1 = isNW ? isoToWorld(0, ISO_ROWS, 0) : isoToWorld(ISO_COLS, 0, 0);
      const p2 = isNW ? isoToWorld(0, ISO_ROWS, WALL_H) : isoToWorld(ISO_COLS, 0, WALL_H);
      const p3 = isoToWorld(0, 0, WALL_H);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
      ctx.closePath();
      ctx.clip();
      drawExteriorVista(isNW, spanLen, p0, p1, p2, p3);
      ctx.restore();
    };
    drawSideVista(true);
    drawSideVista(false);

    // 2. Pre-baked architectural curtain wall frame, plaster piers, mullions & art (1 drawImage!)
    if (!blitSprite(wallFrameCache)) {
      paintStaticWallFrames(ctx);
    }

    // 3. Live moving wall clock hands
    drawWallClock(geo.decor.wallClockIx);
  }

  // ============================================================================
  // Live Entity Drawers (Blit Pre-baked 2x Sprites + Lightweight Live Details!)
  // ============================================================================

  function isDeskOccupied(desk) {
    return occupiedSlotsScratch.has(desk.slotId);
  }

  function drawWorkstation(desk) {
    // 1. Blit pre-baked 2x desk sprite (shadow, legs, oak slab, felt mat, keyboard, mouse, mug, sticky notes, lamp, monitor shell)
    const sp = spriteCache.get(`desk:${desk.id}`);
    if (!blitSprite(sp)) {
      paintDeskBaseOn(ctx, desk);
    }

    const occupied = isDeskOccupied(desk);
    const { x0: gx, y0: gy, w, d } = desk;

    // 2. Warm inner lamp bulb highlight at dusk/night
    const glowStrength = lit.lampGlow * (occupied ? 1.0 : 0.45);
    if (glowStrength > 0.1) {
      const lampHead = isoToWorld(gx + w * 0.14 + 0.14, gy + d * 0.26 + 0.10, 1.38);
      ctx.fillStyle = `rgba(255, 238, 185, ${(0.85 * glowStrength).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(lampHead.x, lampHead.y + 0.8, 5.4, 2.2, -0.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Lightweight live animated monitor screen quad (ZERO gradient allocation!)
    const mw = Math.min(0.84, w * 0.56);
    const mx = gx + (w - mw) * 0.5;
    const my = gy + d * 0.18;
    const mh = 0.54;
    const s0 = isoToWorld(mx + 0.03, my + 0.046, 1.052);
    const s1 = isoToWorld(mx + mw - 0.03, my + 0.046, 1.052);
    const s2 = isoToWorld(mx + mw - 0.03, my + 0.046, 1.0 + mh - 0.028);
    const s3 = isoToWorld(mx + 0.03, my + 0.046, 1.0 + mh - 0.028);
    drawPolyOn(ctx, [s0, s1, s2, s3], occupied ? "#111829" : "#1c2840");

    const ux = s1.x - s0.x, uy = s1.y - s0.y;
    const vx = s3.x - s0.x, vy = s3.y - s0.y;
    const mPt = (u, v) => ({ x: s0.x + ux * u + vx * v, y: s0.y + uy * u + vy * v });

    if (occupied) {
      drawPolyOn(ctx, [mPt(0, 0), mPt(0.22, 0), mPt(0.22, 1), mPt(0, 1)], "rgba(42, 58, 92, 0.55)");
      const palette = desk.screenTheme === "design"
        ? ["#d8b4fe", "#60a5fa", "#f472b6", "#34d399"]
        : desk.screenTheme === "logs"
          ? ["#fcd34d", "#38bdf8", "#c4b5fd", "#4ade80"]
          : desk.screenTheme === "chart"
            ? ["#34d399", "#38bdf8", "#fbbf24", "#f472b6"]
            : ["#60a5fa", "#34d399", "#fbbf24", "#c084fc"];
      const scroll = reducedMotion ? 0.25 : (simTime * 1.45 + desk.index * 0.3) % 1;
      ctx.lineWidth = 2.0;
      ctx.lineCap = "round";
      for (let line = 0; line < 6; line++) {
        const v = 0.88 - (line + scroll) * 0.145;
        if (v < 0.08 || v > 0.92) continue;
        const indent = 0.28 + ((line * 3) % 3) * 0.07;
        const len = 0.24 + ((line * 17 + ((simTime * 2) | 0) + desk.index) % 4) * 0.095;
        const a = mPt(indent, v);
        const b = mPt(Math.min(0.92, indent + len), v);
        ctx.strokeStyle = palette[line % palette.length];
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      if (((simTime * 3.2) | 0) % 2 === 0) {
        const cp = mPt(0.80, 0.22);
        ctx.fillStyle = "#93c5fd";
        ctx.beginPath(); ctx.arc(cp.x, cp.y, 1.5, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      const wave = 0.48 + Math.sin(simTime * 1.6 + desk.index) * 0.14;
      const a = mPt(0.24, 0.56), b = mPt(0.76, 0.56);
      ctx.strokeStyle = `rgba(176, 206, 255, ${wave.toFixed(2)})`;
      ctx.lineWidth = 1.8;
      ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
  }

  function drawSwivelChairAt(ix, iy, angleOffset = 0, backOnly = false, seatOnly = false) {
    const c = isoToWorld(ix, iy, 0);
    if (!backOnly) {
      drawIsoShadowOn(ctx, ix, iy, 0.30, 0.11);
      ctx.strokeStyle = "#8a94a6";
      ctx.lineWidth = 1.55;
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + angleOffset;
        const pEnd = isoToWorld(ix + Math.cos(a) * 0.25, iy + Math.sin(a) * 0.25, 0.02);
        ctx.moveTo(c.x, c.y - 2.5); ctx.lineTo(pEnd.x, pEnd.y);
      }
      ctx.stroke();
      const stemTop = isoToWorld(ix, iy, 0.42);
      ctx.strokeStyle = "#647082";
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(c.x, c.y - 2.5); ctx.lineTo(stemTop.x, stemTop.y); ctx.stroke();
      drawIsoCylinderOn(ctx, ix, iy, 0.40, 0.23, 0.065, "#f5f3ee", "#ddd9d0", "#cbc5b9", "rgba(90,94,102,0.26)");
    }
    if (!seatOnly) {
      const bx = ix + Math.sin(angleOffset) * 0.07;
      const by = iy + 0.18;
      drawPolyOn(ctx, [isoToWorld(bx - 0.19, by, 0.48), isoToWorld(bx + 0.19, by, 0.48), isoToWorld(bx + 0.17, by + 0.04, 0.96), isoToWorld(bx - 0.17, by + 0.04, 0.96)], "#eceae4", "#b5b2aa", 1.0);
      drawPolyOn(ctx, [isoToWorld(bx - 0.14, by, 0.54), isoToWorld(bx + 0.14, by, 0.54), isoToWorld(bx + 0.12, by + 0.03, 0.89), isoToWorld(bx - 0.12, by + 0.03, 0.89)], "#f7f5f0");
    }
  }

  function drawGlassWallSegment(seg, h = 2.75) {
    const c = geo.colors;
    const { ax: x0, ay: y0, bx: x1, by: y1, isDoorEdge } = seg;
    const p0 = isoToWorld(x0, y0, 0);
    const p1 = isoToWorld(x1, y1, 0);
    const p2 = isoToWorld(x1, y1, h);
    const p3 = isoToWorld(x0, y0, h);

    // Translucent tinted glass pane
    const glassFill = lit.nightFactor > 0.55 ? "rgba(130, 178, 245, 0.13)" : hexAlpha(c.glassTint, 0.26);
    drawPolyOn(ctx, [p0, p1, p2, p3], glassFill);

    // Crisp diagonal glass reflections (2 specular streaks) + frosted mid privacy stripe
    const sheenCol = lit.nightFactor > 0.55 ? "rgba(180, 215, 255, 0.09)" : "rgba(255, 255, 255, 0.28)";
    const sA = { x: lerp(p3.x, p2.x, 0.16), y: lerp(p3.y, p2.y, 0.16) };
    const sB = { x: lerp(p3.x, p2.x, 0.30), y: lerp(p3.y, p2.y, 0.30) };
    const sC = { x: lerp(p0.x, p1.x, 0.58), y: lerp(p0.y, p1.y, 0.58) };
    const sD = { x: lerp(p0.x, p1.x, 0.44), y: lerp(p0.y, p1.y, 0.44) };
    drawPolyOn(ctx, [sA, sB, sC, sD], sheenCol);

    const tA = { x: lerp(p3.x, p2.x, 0.38), y: lerp(p3.y, p2.y, 0.38) };
    const tB = { x: lerp(p3.x, p2.x, 0.44), y: lerp(p3.y, p2.y, 0.44) };
    const tC = { x: lerp(p0.x, p1.x, 0.72), y: lerp(p0.y, p1.y, 0.72) };
    const tD = { x: lerp(p0.x, p1.x, 0.66), y: lerp(p0.y, p1.y, 0.66) };
    drawPolyOn(ctx, [tA, tB, tC, tD], lit.nightFactor > 0.55 ? "rgba(180, 215, 255, 0.05)" : "rgba(255, 255, 255, 0.16)");

    drawPolyOn(ctx, [isoToWorld(x0, y0, 1.02), isoToWorld(x1, y1, 1.02), isoToWorld(x1, y1, 1.24), isoToWorld(x0, y0, 1.24)], "rgba(255, 255, 255, 0.15)");

    // Graphite aluminum perimeter channel
    ctx.strokeStyle = lit.nightFactor > 0.55 ? "rgba(140, 172, 224, 0.55)" : hexAlpha(c.glassMullion, 0.74);
    ctx.lineWidth = 1.55;
    ctx.beginPath();
    ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y);
    ctx.moveTo(p3.x, p3.y); ctx.lineTo(p2.x, p2.y);
    ctx.moveTo(p0.x, p0.y); ctx.lineTo(p3.x, p3.y);
    ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
    ctx.stroke();

    // Matte-brass vertical sliding door pull handle on doorway edge
    if (isDoorEdge) {
      const hA = isoToWorld(lerp(x0, x1, 0.88), lerp(y0, y1, 0.88), 0.90);
      const hB = isoToWorld(lerp(x0, x1, 0.88), lerp(y0, y1, 0.88), 1.40);
      ctx.strokeStyle = c.brass;
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(hA.x, hA.y); ctx.lineTo(hB.x, hB.y); ctx.stroke();
    }
  }

  function drawSprintBoard() {
    const sb = geo.meetingRoom.sprintBoard;
    const c = geo.colors;
    const isHov = hoveredHit?.kind === "zone" && hoveredHit.id === "sprint_board";
    const w = 0.72;
    const p0 = isoToWorld(sb.ix - w * 0.5, sb.iy, 1.02);
    const p1 = isoToWorld(sb.ix + w * 0.5, sb.iy, 1.02);
    const p2 = isoToWorld(sb.ix + w * 0.5, sb.iy, 1.88);
    const p3 = isoToWorld(sb.ix - w * 0.5, sb.iy, 1.88);
    drawPolyOn(ctx, [p0, p1, p2, p3], lit.nightFactor > 0.5 ? "rgba(28, 38, 62, 0.88)" : "rgba(252, 249, 242, 0.94)", isHov ? c.accent : c.glassMullion, isHov ? 2.0 : 1.3);
    const ux = p1.x - p0.x, uy = p1.y - p0.y;
    const vx = p3.x - p0.x, vy = p3.y - p0.y;
    const q = (u, v) => ({ x: p0.x + ux * u + vx * v, y: p0.y + uy * u + vy * v });
    const cards = [
      [0.12, 0.62, "#fde68a"], [0.42, 0.62, "#bfdbfe"], [0.72, 0.62, "#bbf7d0"],
      [0.12, 0.30, "#fecaca"], [0.42, 0.30, "#ddd6fe"],
    ];
    for (const [cu, cv, col] of cards) {
      drawPolyOn(ctx, [q(cu, cv), q(cu + 0.18, cv), q(cu + 0.18, cv + 0.22), q(cu, cv + 0.22)], col);
    }
  }

  function drawConferenceTableAndHolo() {
    // 1. Blit pre-baked 2x conference table base
    if (!blitSprite(spriteCache.get("conf_table"))) {
      paintConfTableBaseOn(ctx);
    }

    // 2. Live animated floating holographic Territory Map (ZERO gradient allocation!)
    const tb = geo.meetingRoom.table;
    const cx = tb.cx, cy = tb.cy;
    const topZ = 0.855;
    const hoverBoost = hoveredHit?.kind === "zone" && hoveredHit.id === "meeting_room" ? 1.32 : 1.0;
    const boost = lit.holoBoost * hoverBoost;
    const floatZ = topZ + 0.40 + (reducedMotion ? 0 : Math.sin(simTime * 2.1) * 0.065);

    ctx.save();
    ctx.globalCompositeOperation = lit.nightFactor > 0.35 || lit.duskFactor > 0.4 ? "lighter" : "source-over";

    // Soft translucent projection cone (solid soft tint, zero createLinearGradient!)
    drawPolyOn(
      ctx,
      [isoToWorld(cx - 0.30, cy + 0.14, topZ), isoToWorld(cx + 0.30, cy - 0.14, topZ), isoToWorld(cx + 0.66, cy - 0.34, floatZ), isoToWorld(cx - 0.66, cy + 0.34, floatZ)],
      `rgba(68, 140, 255, ${(0.12 * boost).toFixed(3)})`,
    );

    const h0 = isoToWorld(cx - 0.62, cy - 0.42, floatZ);
    const h1 = isoToWorld(cx + 0.62, cy - 0.42, floatZ);
    const h2 = isoToWorld(cx + 0.62, cy + 0.42, floatZ);
    const h3 = isoToWorld(cx - 0.62, cy + 0.42, floatZ);
    drawPolyOn(ctx, [h0, h1, h2, h3], `rgba(56, 130, 246, ${(0.14 * boost).toFixed(3)})`, `rgba(96, 168, 255, ${(0.56 * boost).toFixed(3)})`, 1.1);

    const territories = [
      { dx: -0.30, dy: -0.16, col: "#3b82f6" },
      { dx: 0.26, dy: -0.18, col: "#a855f7" },
      { dx: 0.28, dy: 0.16, col: "#f59e0b" },
      { dx: -0.28, dy: 0.18, col: "#10b981" },
    ];
    const t0 = isoToWorld(cx - 0.30, cy - 0.16, floatZ + 0.04);
    const t1 = isoToWorld(cx + 0.26, cy - 0.18, floatZ + 0.04);
    const t2 = isoToWorld(cx + 0.28, cy + 0.16, floatZ + 0.04);
    const t3 = isoToWorld(cx - 0.28, cy + 0.18, floatZ + 0.04);
    const tPts = [t0, t1, t2, t3];

    ctx.strokeStyle = `rgba(147, 197, 253, ${(0.55 * boost).toFixed(3)})`;
    ctx.lineWidth = 1.0;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(t0.x, t0.y); ctx.lineTo(t1.x, t1.y); ctx.lineTo(t2.x, t2.y); ctx.lineTo(t3.x, t3.y);
    ctx.closePath(); ctx.stroke();
    ctx.setLineDash([]);

    for (let idx = 0; idx < 4; idx++) {
      const t = territories[idx];
      const p = tPts[idx];
      const pulse = reducedMotion ? 0.85 : 0.65 + 0.35 * Math.sin(simTime * 3.2 + idx * 1.4);
      ctx.fillStyle = t.col;
      ctx.globalAlpha = Math.min(1, 0.78 * pulse * hoverBoost);
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 10, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - 7 - pulse * 2.8); ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath(); ctx.arc(p.x, p.y - 8 - pulse * 2.8, 1.9, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawMeetingChair(ix, iy, face, part = "all") {
    if (part !== "back") {
      drawIsoShadowOn(ctx, ix, iy, 0.22, 0.10);
      const legs = [[-0.12, -0.12], [0.12, -0.12], [-0.12, 0.12], [0.12, 0.12]];
      ctx.strokeStyle = "#525b6c"; ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (const [dx, dy] of legs) {
        const a = isoToWorld(ix + dx, iy + dy, 0), b = isoToWorld(ix + dx, iy + dy, 0.40);
        ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
      }
      ctx.stroke();
      drawIsoBoxOn(ctx, ix - 0.17, iy - 0.17, 0.40, 0.34, 0.34, 0.055, "#ece6dc", "#d8d0c3", "#c8bfb0", "rgba(90,84,74,0.24)", 0.65);
    }
    if (part !== "seat") {
      const bk = face === "SW" ? [0, -0.16] : face === "NE" ? [0, 0.16] : face === "SE" ? [-0.16, 0] : [0.16, 0];
      const w = face === "SW" || face === "NE" ? 0.34 : 0.055;
      const d = face === "SW" || face === "NE" ? 0.055 : 0.34;
      drawIsoBoxOn(ctx, ix + bk[0] - w * 0.5, iy + bk[1] - d * 0.5, 0.455, w, d, 0.38, "#e5dac8", "#d2c4ae", "#c2b39c", "rgba(90,80,68,0.26)", 0.65);
    }
  }

  function drawPantryCredenza() {
    if (!blitSprite(spriteCache.get("credenza"))) {
      paintCredenzaOn(ctx);
    }
  }

  function drawTerrazzoIslandAndEspresso() {
    if (!blitSprite(spriteCache.get("island"))) {
      paintTerrazzoIslandOn(ctx);
    }

    // Live brewing status LED
    const co = geo.espressoBar.counter;
    const ew = Math.min(0.72, co.w * 0.26);
    const ed = Math.min(0.46, co.d * 0.68);
    const ex = geo.espressoBar.machinePos.ix - ew * 0.5;
    const ey = co.y0 + (co.d - ed) * 0.45;
    const led = isoToWorld(ex + ew - 0.10, ey + ed + 0.01, 1.34);
    ctx.fillStyle = brewBoostTimer > 0 ? "#fb923c" : "#34d399";
    ctx.beginPath(); ctx.arc(led.x, led.y, 2.1, 0, Math.PI * 2); ctx.fill();

    // Live steam curls from zero-GC Float32Array pool
    const baseAlpha = brewBoostTimer > 0 ? 0.50 : 0.26;
    for (let i = 0; i < MAX_STEAM; i++) {
      const b = i * STEAM_STRIDE;
      const maxL = steamPool[b + 4];
      if (maxL <= 0) continue;
      const life = steamPool[b + 3];
      const t = life / maxL;
      const alpha = Math.sin(t * Math.PI) * baseAlpha;
      const sway = steamPool[b + 5];
      const amp = steamPool[b + 6];
      const sx = steamPool[b] + Math.sin(life * 3.1 + sway) * amp;
      const sy = steamPool[b + 1] + Math.cos(life * 2.4 + sway) * amp * 0.6;
      const pos = isoToWorld(sx, sy, steamPool[b + 2]);
      ctx.fillStyle = `rgba(255, 252, 246, ${alpha.toFixed(3)})`;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, steamPool[b + 7] * (0.7 + t * 0.85), 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawBarStool(ix, iy, idx = -1) {
    if (idx >= 0 && blitSprite(spriteCache.get(`stool:${idx}`))) return;
    paintBarStoolOn(ctx, ix, iy);
  }

  function drawBistroTable(bt) {
    if (blitSprite(spriteCache.get("bistro_table"))) return;
    paintBistroTableOn(ctx, bt);
  }

  function drawModularSofa() {
    if (!blitSprite(spriteCache.get("sofa"))) {
      paintModularSofaOn(ctx);
    }
  }

  function drawCoffeeTable() {
    if (!blitSprite(spriteCache.get("coffee_table"))) {
      paintCoffeeTableOn(ctx);
    }
  }

  function drawLoungePouf(p, idx) {
    if (blitSprite(spriteCache.get(`pouf:${idx}`))) return;
    paintLoungePoufOn(ctx, p, idx);
  }

  function drawFloorLamp() {
    if (!blitSprite(spriteCache.get("floor_lamp_stem"))) {
      paintFloorLampStemOn(ctx);
    }
    const fl = geo.decor.floorLamp;
    const c = geo.colors;
    const head = isoToWorld(fl.ix - 0.14, fl.iy + 0.16, 1.94);
    ctx.fillStyle = lit.lampGlow > 0.35 ? "#fff4cf" : "#f7f3ea";
    ctx.strokeStyle = c.brass; ctx.lineWidth = 0.9;
    ctx.beginPath(); ctx.arc(head.x, head.y + 4, 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  function drawFrostedWhiteboard() {
    if (!blitSprite(spriteCache.get("whiteboard_frame"))) {
      paintWhiteboardFrameOn(ctx);
    }
    const wb = geo.whiteboard;
    const c = geo.colors;
    const gx = wb.x0, gy = wb.midY, w = wb.w;

    const p0 = isoToWorld(gx + 0.06, gy, 0.56);
    const p1 = isoToWorld(gx + w - 0.06, gy, 0.56);
    const p2 = isoToWorld(gx + w - 0.06, gy, 1.90);
    const p3 = isoToWorld(gx + 0.06, gy, 1.90);

    const isHover = hoveredHit?.kind === "zone" && hoveredHit.id === "whiteboard";
    const paneBg = lit.nightFactor > 0.55 ? "rgba(28, 42, 74, 0.76)" : "rgba(248, 250, 255, 0.84)";
    const paneBorder = isHover ? "#7c3aed" : (lit.nightFactor > 0.55 ? "rgba(162, 192, 248, 0.55)" : "#bfc7d4");
    drawPolyOn(ctx, [p0, p1, p2, p3], paneBg, paneBorder, isHover ? 2.2 : 1.45);

    const ux = p1.x - p0.x, uy = p1.y - p0.y;
    const vx = p3.x - p0.x, vy = p3.y - p0.y;
    const wPt = (u, v) => ({ x: p0.x + ux * u + vx * v, y: p0.y + uy * u + vy * v });

    const defaultCols = ["#3b82f6", "#a855f7", "#f59e0b", "#10b981", "#ec4899"];
    const starCoords = [[0.22, 0.68], [0.46, 0.78], [0.72, 0.60], [0.56, 0.34], [0.28, 0.28]];
    const sPts = [wPt(0.22, 0.68), wPt(0.46, 0.78), wPt(0.72, 0.60), wPt(0.56, 0.34), wPt(0.28, 0.28)];

    ctx.strokeStyle = lit.nightFactor > 0.55 ? "rgba(178, 198, 255, 0.64)" : hexAlpha(c.accent, 0.44);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(sPts[0].x, sPts[0].y); ctx.lineTo(sPts[1].x, sPts[1].y);
    ctx.lineTo(sPts[2].x, sPts[2].y); ctx.lineTo(sPts[3].x, sPts[3].y);
    ctx.lineTo(sPts[4].x, sPts[4].y); ctx.lineTo(sPts[0].x, sPts[0].y);
    ctx.moveTo(sPts[1].x, sPts[1].y); ctx.lineTo(sPts[3].x, sPts[3].y);
    ctx.stroke();

    let empIdx = 0;
    const empCols = [];
    for (const a of actors.values()) {
      if (a.kind === "employee") {
        empCols.push(a.hex);
        if (++empIdx >= 5) break;
      }
    }

    for (let i = 0; i < starCoords.length; i++) {
      const sp = sPts[i];
      const col = empCols[i] || defaultCols[i];
      const tw = reducedMotion ? 0.85 : 0.68 + 0.32 * Math.sin(simTime * 2.8 + i * 1.5);
      if (lit.nightFactor > 0.4 || isHover) {
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.28 * tw;
        ctx.beginPath(); ctx.arc(sp.x, sp.y, 6.0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(sp.x, sp.y, 2.5 + (isHover ? 0.6 : 0), 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawMiniVectorTrophy(trophy, px, py, hovered) {
    ctx.save();
    ctx.translate(px, py);
    if (hovered) {
      ctx.fillStyle = "rgba(251, 191, 36, 0.28)";
      ctx.beginPath(); ctx.arc(0, -6, 11, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#b78b46";
    ctx.beginPath(); ctx.ellipse(0, 0, 6.2, 3.0, 0, 0, Math.PI * 2); ctx.fill();

    switch (trophy.icon) {
      case "all_nighter_lamp":
        ctx.strokeStyle = "#d9ae62"; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-2, -7); ctx.lineTo(2, -11); ctx.stroke();
        ctx.fillStyle = "#fde047"; ctx.beginPath(); ctx.arc(2.5, -10.5, 3.6, 0, Math.PI * 2); ctx.fill();
        break;
      case "bug_jar":
        ctx.fillStyle = "rgba(186, 230, 253, 0.85)"; ctx.strokeStyle = "#64748b"; ctx.lineWidth = 0.9;
        drawRoundedRectPath(ctx, -4, -11, 8, 10, 2.5); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#22c55e"; ctx.beginPath(); ctx.arc(0, -5.5, 2.3, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#b45309"; ctx.fillRect(-3.2, -12.5, 6.4, 2);
        break;
      case "web_frame":
        ctx.fillStyle = "#38bdf8"; ctx.strokeStyle = "#1e293b"; ctx.lineWidth = 1.0;
        drawRoundedRectPath(ctx, -5.5, -11.5, 11, 9.5, 1.8); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#e0f2fe"; ctx.fillRect(-4, -9.5, 8, 2);
        ctx.fillStyle = "#ffffff"; ctx.fillRect(-4, -6.5, 3.5, 3);
        break;
      case "golden_scroll":
        ctx.fillStyle = "#fef3c7"; ctx.strokeStyle = "#d97706"; ctx.lineWidth = 1.0;
        drawRoundedRectPath(ctx, -5, -10.5, 10, 8.5, 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#f59e0b"; ctx.fillRect(-6, -11, 12, 2.2); ctx.fillRect(-6, -3.2, 12, 2.2);
        break;
      case "coffee_crown":
        ctx.fillStyle = "#f8fafc"; ctx.strokeStyle = "#b45309"; ctx.lineWidth = 0.9;
        drawRoundedRectPath(ctx, -4.2, -8.5, 8.4, 7.5, 1.8); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#fbbf24";
        ctx.beginPath(); ctx.moveTo(-4, -8.5); ctx.lineTo(-3, -12.5); ctx.lineTo(0, -10); ctx.lineTo(3, -12.5); ctx.lineTo(4, -8.5); ctx.closePath(); ctx.fill();
        break;
      case "star_compass":
        ctx.fillStyle = "#3b82f6"; ctx.strokeStyle = "#fbbf24"; ctx.lineWidth = 1.3;
        ctx.beginPath(); ctx.arc(0, -6.5, 5.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#fef08a";
        ctx.beginPath(); ctx.moveTo(0, -10.5); ctx.lineTo(1.8, -6.5); ctx.lineTo(0, -2.5); ctx.lineTo(-1.8, -6.5); ctx.closePath(); ctx.fill();
        break;
      case "cat_plush":
        ctx.fillStyle = "#fb923c"; ctx.beginPath(); ctx.arc(0, -5.5, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-4, -8.5); ctx.lineTo(-2.8, -12.2); ctx.lineTo(-0.8, -9.2);
        ctx.moveTo(4, -8.5); ctx.lineTo(2.8, -12.2); ctx.lineTo(0.8, -9.2); ctx.fill();
        ctx.fillStyle = "#1e293b"; ctx.fillRect(-2, -6.2, 1.2, 1.2); ctx.fillRect(1, -6.2, 1.2, 1.2);
        break;
      case "firework_box":
      default:
        ctx.fillStyle = "#ec4899"; ctx.strokeStyle = "#fde047"; ctx.lineWidth = 1.0;
        drawRoundedRectPath(ctx, -4.5, -9.5, 9, 8.5, 1.5); ctx.fill(); ctx.stroke();
        ctx.fillStyle = "#fde047"; ctx.beginPath(); ctx.arc(0, -11.5, 2.2, 0, Math.PI * 2); ctx.fill();
        break;
    }

    if (!reducedMotion && Math.sin(simTime * 3.8 + px * 0.1) > 0.72) {
      ctx.fillStyle = "#fffef5";
      ctx.beginPath(); ctx.arc(3.5, -11.5, 1.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawTrophyShelf() {
    if (!blitSprite(spriteCache.get("trophy_shelf"))) {
      paintTrophyShelfBaseOn(ctx);
    }

    const ts = geo.trophyShelf;
    const c = geo.colors;
    trophySlotMapScratch.clear();
    for (let i = 0; i < trophies.length; i++) {
      const tr = trophies[i];
      const slot = ((Number.isFinite(tr.slotIndex) ? tr.slotIndex : i) % 8 + 8) % 8;
      if (!trophySlotMapScratch.has(slot)) trophySlotMapScratch.set(slot, tr);
    }

    for (let pi = 0; pi < ts.pedestals.length; pi++) {
      const ped = ts.pedestals[pi];
      const zBase = ped.shelfRow === 0 ? 1.24 : 0.63;
      const worldP = isoToWorld(ped.ix, ts.cy, zBase);
      const trophy = trophySlotMapScratch.get(ped.index);
      if (trophy) {
        const isHov = hoveredHit?.kind === "trophy" && hoveredHit.id === trophy.id;
        drawMiniVectorTrophy(trophy, worldP.x, worldP.y, isHov);
        const sc = worldToScreen(worldP.x, worldP.y - 6);
        trophyScreenHits.push({ trophy, x: sc.x, y: sc.y, r: Math.max(12, 13 * cam.scale) });
      } else {
        ctx.fillStyle = hexAlpha(c.brass, 0.26);
        ctx.beginPath(); ctx.ellipse(worldP.x, worldP.y, 4.2, 2.0, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  function drawPottedPlant(pl) {
    const { ix, iy, scale = 1, phase = 0 } = pl;
    if (!blitSprite(spriteCache.get(`plant_pot:${pl.id}`))) {
      paintPlantPotOn(ctx, pl);
    }

    // Blit pre-baked 2x foliage sprite with smooth weather-reactive shear sway (1 drawImage, ZERO bezier re-stroking!)
    const base = isoToWorld(ix, iy, 0.42 * scale);
    const sp = spriteCache.get(`plant_foliage:${pl.kind}:${pl.scale}`);
    let shear = 0;
    if (!reducedMotion) {
      const w = townState.weather;
      if (w === "breeze") {
        shear = Math.sin(simTime * 2.85 + phase) * 0.092 + Math.sin(simTime * 5.2 + phase * 1.7) * 0.018;
      } else if (w === "sakura_wind") {
        shear = Math.sin(simTime * 2.05 + phase) * 0.062;
      } else {
        shear = Math.sin(simTime * 1.55 + phase) * 0.044;
      }
    }
    ctx.save();
    ctx.translate(base.x, base.y);
    if (shear !== 0) ctx.transform(1, 0, shear, 1, 0, 0);
    if (sp) {
      ctx.drawImage(sp.canvas, sp.ox, sp.oy, sp.w, sp.h);
    } else {
      paintPlantFoliageOn(ctx, pl);
    }
    ctx.restore();
  }

  function drawBrassPendants() {
    const pends = geo.espressoBar.pendants;
    if (!pends || !pends.length) return;
    const c = geo.colors;
    const railA = isoToWorld(pends[0].ix - 0.35, pends[0].iy, 3.82);
    const railB = isoToWorld(pends[pends.length - 1].ix + 0.35, pends[pends.length - 1].iy, 3.82);
    ctx.strokeStyle = lit.nightFactor > 0.55 ? "#3b475e" : "#4b515d";
    ctx.lineWidth = 2.4; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(railA.x, railA.y); ctx.lineTo(railB.x, railB.y); ctx.stroke();

    const warmLit = lit.pendantGlow > 0.35;
    for (const l of pends) {
      const top = isoToWorld(l.ix, l.iy, 3.82);
      const globe = isoToWorld(l.ix, l.iy, 2.78);
      ctx.strokeStyle = c.brass; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(globe.x, globe.y - 6.5); ctx.stroke();
      ctx.fillStyle = c.brass;
      ctx.beginPath(); ctx.ellipse(globe.x, globe.y - 6.5, 5.2, 2.6, 0, 0, Math.PI * 2); ctx.fill();

      // Frosted opal globe (pure solid + specular crescent, zero per-frame gradient!)
      ctx.fillStyle = warmLit ? "#ffe8ae" : "#f2ece0";
      ctx.beginPath(); ctx.arc(globe.x, globe.y, 8.0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = warmLit ? "#fffef6" : "#ffffff";
      ctx.beginPath(); ctx.arc(globe.x - 2.4, globe.y - 2.4, 3.3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(165, 132, 78, 0.45)"; ctx.lineWidth = 0.75;
      ctx.beginPath(); ctx.arc(globe.x, globe.y, 8.0, 0, Math.PI * 2); ctx.stroke();
    }
  }

  // Dedicated Post-Shadow Additive Emissive Light Pass — 100% Pre-baked Stamps (ZERO Gradients!)
  function drawEmissiveLightPass() {
    if (!stamps.glowWarm) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    // 0. Cozy Warm Interior Lift (keeps characters, oak flooring & furniture clearly legible at evening/night/snow/rain!)
    if (lit.interiorWarmLift > 0.03 && stamps.glowAmbientWarm) {
      const lift = clamp(lit.interiorWarmLift, 0, 1);
      const roomA = isoToWorld(ISO_COLS * 0.46, ISO_ROWS * 0.52, 0.45);
      ctx.globalAlpha = 0.17 * lift;
      ctx.drawImage(stamps.glowAmbientWarm, roomA.x - 420, roomA.y - 210, 840, 420);
      const roomB = isoToWorld(geo.espressoBar.counter.cx, geo.lounge.rug.cy, 0.65);
      ctx.globalAlpha = 0.12 * lift;
      ctx.drawImage(stamps.glowAmbientWarm, roomB.x - 280, roomB.y - 150, 560, 300);
    }

    // 1. Rich Golden Brass Pendant Cones + Counter Glow Pools + Opal Halos
    if (lit.pendantGlow > 0.05) {
      for (const l of geo.espressoBar.pendants) {
        const globe = isoToWorld(l.ix, l.iy, 2.78);
        const counterHit = isoToWorld(l.ix, l.iy, 1.0);
        if (stamps.coneWarm) {
          ctx.globalAlpha = clamp(0.52 * lit.pendantGlow, 0, 1);
          const ch = Math.max(28, counterHit.y + 26 - (globe.y + 4));
          ctx.drawImage(stamps.coneWarm, globe.x - 64, globe.y + 4, 128, ch);
        }
        ctx.globalAlpha = clamp(0.44 * lit.pendantGlow, 0, 1);
        ctx.drawImage(stamps.glowWarm, counterHit.x - 72, counterHit.y - 28, 144, 72);
        ctx.globalAlpha = clamp(0.68 * lit.pendantGlow, 0, 1);
        ctx.drawImage(stamps.glowWarm, globe.x - 33, globe.y - 33, 66, 66);
      }
    }

    // 2. Active Desk Lamp Warm Pools & Bulb Halos + Crisp Soft Monitor Bounce
    if (lit.lampGlow > 0.05 || lit.screenGlow > 0.08) {
      for (const desk of geo.desks) {
        const occupied = isDeskOccupied(desk);
        const lampStrength = lit.lampGlow * (occupied ? 1.0 : 0.54);
        if (lampStrength > 0.05) {
          const pool = isoToWorld(desk.x0 + desk.w * 0.22, desk.y0 + desk.d * 0.56, 0.85);
          ctx.globalAlpha = clamp(0.44 * lampStrength, 0, 1);
          ctx.drawImage(stamps.glowWarm, pool.x - 56, pool.y - 28, 112, 56);
          const bulb = isoToWorld(desk.x0 + desk.w * 0.14 + 0.14, desk.y0 + desk.d * 0.26 + 0.10, 1.38);
          ctx.globalAlpha = clamp(0.36 * lampStrength, 0, 1);
          ctx.drawImage(stamps.glowWarm, bulb.x - 20, bulb.y - 20, 40, 40);
        }
        if (lit.screenGlow > 0.10 && stamps.glowBlue) {
          const sc = isoToWorld(desk.x0 + desk.w * 0.52, desk.y0 + desk.d * 0.52, 1.0);
          const rad = occupied ? 40 : 25;
          ctx.globalAlpha = clamp(lit.screenGlow * (occupied ? 0.34 : 0.16), 0, 1);
          ctx.drawImage(stamps.glowBlue, sc.x - rad, sc.y - rad * 0.54, rad * 2, rad * 1.08);
        }
      }
    }

    // 3. Arched Lounge Floor Lamp Halo + Cozy Downward Rug Pool
    if (lit.lampGlow > 0.10) {
      const fl = geo.decor.floorLamp;
      const fp = isoToWorld(fl.ix - 0.14, fl.iy + 0.16, 1.82);
      ctx.globalAlpha = clamp(0.44 * lit.lampGlow, 0, 1);
      ctx.drawImage(stamps.glowWarm, fp.x - 62, fp.y - 62, 124, 124);
      const rugPool = isoToWorld(fl.ix - 0.18, fl.iy + 0.34, 0.18);
      ctx.globalAlpha = clamp(0.32 * lit.lampGlow, 0, 1);
      ctx.drawImage(stamps.glowWarm, rugPool.x - 84, rugPool.y - 42, 168, 84);
    }

    // 4. Holographic Strategy Map, Whiteboard & Trophy Shelf Night Auras
    if (lit.holoBoost > 0.90) {
      const k = clamp(lit.holoBoost - 0.70, 0, 1);
      if (stamps.glowBlue) {
        const tb = geo.meetingRoom.table;
        const holoC = isoToWorld(tb.cx, tb.cy, 1.32);
        ctx.globalAlpha = clamp(0.34 * k, 0, 1);
        ctx.drawImage(stamps.glowBlue, holoC.x - 74, holoC.y - 42, 148, 84);
      }
      if (stamps.glowViolet) {
        const wb = geo.whiteboard;
        const wbC = isoToWorld(wb.cx, wb.midY, 1.24);
        ctx.globalAlpha = clamp(0.28 * k, 0, 1);
        ctx.drawImage(stamps.glowViolet, wbC.x - 52, wbC.y - 52, 104, 104);
      }
      const ts = geo.trophyShelf;
      const tsC = isoToWorld(ts.cx, ts.cy, 1.22);
      ctx.globalAlpha = clamp(0.28 * k, 0, 1);
      ctx.drawImage(stamps.glowWarm, tsC.x - 50, tsC.y - 28, 100, 56);
    }

    ctx.restore();
  }

  // ============================================================================
  // Articulated Smooth-Vector Full-Body Colleagues (Hair Rim Highlights, Collar/Apron Folds, Blink & Breathing!)
  // ============================================================================

  function getActorSeatKind(a) {
    if (a.moving) return "walk";
    const slotId = a.slotId || "";
    if (slotId.startsWith("workshop_desk_")) return "sit_desk";
    if (slotId === "tavern_seat_1" || slotId === "tavern_seat_2" || slotId === "tavern_seat_3") return "sit_stool";
    if (slotId.startsWith("board_watch_") || slotId.startsWith("meeting_seat_")) return "sit_meet";
    if (slotId === "plaza_spot_1" || slotId === "plaza_spot_2" || slotId === "residence_sleep_1") return "sit_sofa";
    if (slotId === "plaza_spot_3" || slotId === "plaza_spot_4") return "sit_pouf";
    if (slotId === "tavern_seat_4" || slotId === "tavern_lounge_1") {
      return geo.espressoBar.bistroTable ? "sit_bistro" : "stand";
    }
    return "stand";
  }

  function drawColleagueHairAndHat(a, headY, isFront, flipX) {
    const hair = a.hairColor || "#28233a";
    const hs = a.hairStyle || "short";

    if (isFront) {
      ctx.fillStyle = hair;
      if (hs === "wavy" || hs === "bob") {
        ctx.beginPath();
        ctx.ellipse(-7.4, headY + 2.8, 3.0, 5.2, 0.14, 0, Math.PI * 2);
        ctx.ellipse(7.4, headY + 2.8, 3.0, 5.2, -0.14, 0, Math.PI * 2);
        ctx.fill();
      } else if (hs === "twintails") {
        ctx.beginPath();
        ctx.ellipse(-9.2, headY + 3.2, 3.2, 6.0, 0.25, 0, Math.PI * 2);
        ctx.ellipse(9.2, headY + 3.2, 3.2, 6.0, -0.25, 0, Math.PI * 2);
        ctx.fill();
      } else if (hs === "ponytail") {
        ctx.beginPath();
        ctx.ellipse(-flipX * 8.6, headY + 2.5, 3.2, 5.5, flipX * 0.28, 0, Math.PI * 2);
        ctx.fill();
      } else if (hs === "bun") {
        ctx.beginPath();
        ctx.arc(-flipX * 4.8, headY - 8.0, 3.9, 0, Math.PI * 2);
        ctx.fill();
      }

      // Main sculpted hair crown
      ctx.fillStyle = hair;
      ctx.beginPath();
      ctx.arc(0, headY - 1.1, 9.1, Math.PI * 0.96, Math.PI * 2.04);
      ctx.quadraticCurveTo(4.6 * flipX, headY - 3.4, 0, headY - 4.8);
      ctx.quadraticCurveTo(-4.6 * flipX, headY - 3.8, -8.9, headY - 0.8);
      ctx.closePath();
      ctx.fill();

      if (hs === "spiky" || hs === "fluffy") {
        ctx.beginPath();
        ctx.moveTo(-6, headY - 7.5); ctx.lineTo(-3, headY - 11.4);
        ctx.lineTo(1, headY - 8.2); ctx.lineTo(4.5, headY - 11.0);
        ctx.lineTo(7, headY - 6.8); ctx.closePath(); ctx.fill();
      }

      // Studio-lit Hair Rim Specular Highlight Arc!
      ctx.strokeStyle = a.hairHighlight;
      ctx.lineWidth = 1.45;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, headY - 1.3, 7.2, Math.PI * 1.18, Math.PI * 1.66);
      ctx.stroke();
    } else {
      ctx.fillStyle = hair;
      ctx.beginPath(); ctx.arc(0, headY - 0.5, 9.2, 0, Math.PI * 2); ctx.fill();
      if (hs === "bun") {
        ctx.beginPath(); ctx.arc(0, headY - 7.4, 4.1, 0, Math.PI * 2); ctx.fill();
      } else if (hs === "wavy" || hs === "bob") {
        drawRoundedRectPath(ctx, -8.3, headY - 1, 16.6, 9.5, 4.6); ctx.fill();
      } else if (hs === "twintails") {
        ctx.beginPath();
        ctx.ellipse(-9.0, headY + 3.2, 3.1, 5.8, 0.22, 0, Math.PI * 2);
        ctx.ellipse(9.0, headY + 3.2, 3.1, 5.8, -0.22, 0, Math.PI * 2);
        ctx.fill();
      } else if (hs === "ponytail") {
        ctx.beginPath(); ctx.ellipse(0, headY + 4.5, 3.4, 5.5, 0, 0, Math.PI * 2); ctx.fill();
      }
      // Subtle rim specular highlight on back crown too
      ctx.strokeStyle = a.hairHighlight;
      ctx.lineWidth = 1.35;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, headY - 0.7, 7.4, Math.PI * 1.18, Math.PI * 1.72);
      ctx.stroke();
    }

    const hat = a.hatKind || "";
    if (!hat) return;

    switch (hat) {
      case "chef":
        ctx.fillStyle = "#ffffff"; ctx.strokeStyle = "rgba(40,45,60,0.22)"; ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.arc(-3.5, headY - 11.5, 4.2, 0, Math.PI * 2);
        ctx.arc(3.5, headY - 11.5, 4.2, 0, Math.PI * 2);
        ctx.arc(0, headY - 13.0, 4.6, 0, Math.PI * 2);
        ctx.fill();
        drawRoundedRectPath(ctx, -6.5, headY - 10.5, 13, 4.2, 1.5); ctx.fill(); ctx.stroke();
        break;
      case "wizard":
        ctx.fillStyle = a.hex;
        ctx.beginPath(); ctx.ellipse(0, headY - 6.8, 12.2, 3.2, -0.06 * flipX, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-7.2, headY - 7.0); ctx.lineTo(1.5 * flipX, headY - 21.0); ctx.lineTo(7.2, headY - 7.0); ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#fbbf24"; ctx.fillRect(-6.2, headY - 9.2, 12.4, 1.8);
        break;
      case "beret":
        ctx.fillStyle = a.hex;
        ctx.beginPath(); ctx.ellipse(-flipX * 1.5, headY - 8.2, 9.6, 4.0, -0.18 * flipX, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = shadeHex(a.hex, -0.35); ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(-flipX * 2, headY - 11.8); ctx.lineTo(-flipX * 3, headY - 13.5); ctx.stroke();
        break;
      case "detective":
        ctx.fillStyle = "#8f7455";
        ctx.beginPath(); ctx.ellipse(0, headY - 6.8, 10.8, 2.8, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(0, headY - 7.4, 7.2, Math.PI, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#3b3026"; ctx.fillRect(-7.0, headY - 8.2, 14.0, 1.6);
        break;
      case "astronaut":
        ctx.strokeStyle = "#cbd5e1"; ctx.fillStyle = "rgba(186, 230, 253, 0.34)"; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(0, headY - 0.5, 11.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        break;
      case "headphones":
        ctx.strokeStyle = a.hex; ctx.lineWidth = 2.0;
        ctx.beginPath(); ctx.arc(0, headY - 1.2, 9.8, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
        ctx.fillStyle = a.hex;
        ctx.beginPath();
        ctx.ellipse(-9.5, headY + 0.5, 2.4, 4.0, 0, 0, Math.PI * 2);
        ctx.ellipse(9.5, headY + 0.5, 2.4, 4.0, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      case "hardhat":
      case "fire":
        ctx.fillStyle = hat === "fire" ? "#dc2626" : "#f59e0b";
        ctx.beginPath(); ctx.arc(0, headY - 4.5, 9.6, Math.PI, Math.PI * 2); ctx.fill();
        ctx.fillRect(-10.4, headY - 5.5, 20.8, 2.4);
        ctx.fillStyle = "#fde047"; ctx.fillRect(-2.4, headY - 10.5, 4.8, 3.2);
        break;
      case "straw":
        ctx.fillStyle = "#e5c57e"; ctx.strokeStyle = "#b59148"; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.ellipse(0, headY - 6.8, 12.2, 3.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, headY - 7.4, 6.8, Math.PI, Math.PI * 2); ctx.fill();
        ctx.fillStyle = a.hex; ctx.fillRect(-6.6, headY - 8.4, 13.2, 1.8);
        break;
      case "nurse":
      case "maid":
        ctx.fillStyle = "#ffffff"; ctx.strokeStyle = "rgba(40,45,60,0.22)"; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.ellipse(0, headY - 8.6, 8.2, 3.0, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (hat === "nurse") {
          ctx.fillStyle = "#ef4444"; ctx.fillRect(-1, headY - 10.2, 2, 3.4); ctx.fillRect(-2.2, headY - 9.0, 4.4, 1.4);
        }
        break;
      case "barista":
      case "courier":
      case "postman":
      case "pilot": {
        const capCol = hat === "pilot" ? "#1e293b" : hat === "postman" ? "#2e8b7d" : a.hex;
        ctx.fillStyle = capCol;
        ctx.beginPath(); ctx.arc(0, headY - 4.8, 9.2, Math.PI, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(flipX * 3.2, headY - 5.2, 8.2, 2.2, 0, 0, Math.PI * 2); ctx.fill();
        if (hat === "pilot" || hat === "postman") {
          ctx.fillStyle = "#fbbf24"; ctx.beginPath(); ctx.arc(flipX * 1.4, headY - 9.0, 1.8, 0, Math.PI * 2); ctx.fill();
        }
        break;
      }
      case "goggles":
        ctx.fillStyle = "#475569"; ctx.fillRect(-8.6, headY - 7.6, 17.2, 2.4);
        ctx.fillStyle = "#38bdf8"; ctx.strokeStyle = "#cbd5e1"; ctx.lineWidth = 1.0;
        ctx.beginPath(); ctx.arc(-3.2, headY - 6.6, 2.8, 0, Math.PI * 2); ctx.arc(3.2, headY - 6.6, 2.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        break;
      case "headband":
      case "ninja":
        ctx.fillStyle = a.hex; ctx.fillRect(-8.8, headY - 5.4, 17.6, 2.3);
        break;
      case "bow":
        ctx.fillStyle = a.hex;
        ctx.beginPath(); ctx.ellipse(-3.6, headY - 9.6, 3.6, 2.2, -0.3, 0, Math.PI * 2); ctx.ellipse(3.6, headY - 9.6, 3.6, 2.2, 0.3, 0, Math.PI * 2); ctx.fill();
        break;
      default:
        break;
    }
  }

  function drawColleague(a) {
    const seatKind = getActorSeatKind(a);
    const isSeated = seatKind.startsWith("sit_");
    const isDesk = seatKind === "sit_desk";
    const isStool = seatKind === "sit_stool";
    const isMeet = seatKind === "sit_meet";
    const isBistro = seatKind === "sit_bistro";
    const isWalking = a.moving;
    const isFront = a.face === "SW" || a.face === "SE";
    const flipX = a.face === "SE" || a.face === "NE" ? 1 : -1;

    if (isDesk) {
      drawSwivelChairAt(a.ix, a.iy, 0, false, true);
    } else if (isStool) {
      drawBarStool(a.ix, a.iy);
    } else if (isMeet || isBistro) {
      drawMeetingChair(a.ix, a.iy, a.face, isFront ? "all" : "seat");
    }

    const base = isoToWorld(a.ix, a.iy, 0);
    const isSelected = selectedNpcId === a.id || focusedNpcId === a.id;
    const isHovered = hoveredHit?.id === a.id && (hoveredHit.kind === "npc" || hoveredHit.kind === "resident");
    const isPinned = pinnedIds.has(a.id);

    if (isSelected || isHovered || isPinned || a.urgent) {
      const pulse = 0.5 + 0.5 * Math.sin(simTime * 5.2);
      ctx.save();
      ctx.translate(base.x, base.y);
      ctx.scale(1, 0.5);
      if (a.urgent) {
        ctx.beginPath(); ctx.arc(0, 0, 21 + pulse * 4, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(239, 68, 68, 0.16)"; ctx.fill();
        ctx.strokeStyle = `rgba(239, 68, 68, ${(0.62 + 0.35 * pulse).toFixed(2)})`; ctx.lineWidth = 2.4; ctx.stroke();
      } else {
        const ringCol = isPinned && !isSelected ? "#f59e0b" : a.hex;
        ctx.beginPath(); ctx.arc(0, 0, isSelected ? 21 : 18, 0, Math.PI * 2);
        ctx.fillStyle = hexAlpha(ringCol, 0.16); ctx.fill();
        ctx.strokeStyle = ringCol; ctx.lineWidth = isSelected ? 2.3 : 1.7; ctx.stroke();
      }
      ctx.restore();
    }

    if (!isDesk && !isStool) {
      drawIsoShadowOn(ctx, a.ix, a.iy, 0.25, 0.17);
    }

    const isCheer = !isWalking && a.activity === "cheer_deliver";
    const isAlert = !isWalking && (a.urgent || a.activity === "alert_help");
    const isNap = !isWalking && (a.activity === "nap" || a.sleeping || a.activity === "sleeping_mode");

    const breath = reducedMotion ? 0 : Math.sin(simTime * 2.3 + a.phaseOffset);
    const walkBob = isWalking
      ? Math.abs(Math.sin(a.walkCycle)) * 3.2
      : isCheer
        ? Math.abs(Math.sin(simTime * 8.5 + a.phaseOffset)) * 6.0
        : isAlert
          ? Math.abs(Math.sin(simTime * 9.5 + a.phaseOffset)) * 3.2
          : breath * 0.65;

    const seatLift = isStool ? 13 : isDesk ? 6 : seatKind === "sit_sofa" ? 8 : isMeet || isBistro ? 5 : seatKind === "sit_pouf" ? 3 : 0;
    const stride = isWalking ? Math.sin(a.walkCycle) * 5.4 : 0;
    const armSwing = isWalking ? -Math.sin(a.walkCycle) * 4.8 : 0;
    const typeBounce = isDesk && a.activity === "work_desk" ? Math.sin(a.typingPhase) * 1.7 : 0;
    const waveLift = (a.waveTimer > 0 || isAlert || isCheer) ? Math.sin(simTime * 11 + a.phaseOffset) * 4.2 : 0;

    const cx = base.x;
    const cy = base.y - seatLift - walkBob;

    const scr = worldToScreen(cx, cy - 21);
    a.screenBox.x = scr.x;
    a.screenBox.y = scr.y;
    a.screenBox.rx = Math.max(14, 17 * cam.scale);
    a.screenBox.ry = Math.max(20, 27 * cam.scale);

    ctx.save();
    ctx.translate(cx, cy);
    if (a.sleeping) ctx.globalAlpha *= 0.80;

    // 1. Articulated Legs & Sneakers
    ctx.lineCap = "round";
    if (isSeated) {
      const legDir = flipX * (isFront ? 4.2 : 3.0);
      ctx.strokeStyle = a.pants; ctx.lineWidth = 4.6;
      ctx.beginPath(); ctx.moveTo(-3.2, -12); ctx.lineTo(-3.2 + legDir, -8.8); ctx.lineTo(-3.2 + legDir * 1.1, -1.8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(3.2, -12); ctx.lineTo(3.2 + legDir, -8.8); ctx.lineTo(3.2 + legDir * 1.1, -1.8); ctx.stroke();
      ctx.fillStyle = "#f4f2ec";
      ctx.beginPath(); ctx.ellipse(-3.2 + legDir * 1.1, -1, 3.2, 1.9, 0, 0, Math.PI * 2); ctx.ellipse(3.2 + legDir * 1.1, -1, 3.2, 1.9, 0, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.strokeStyle = a.pants; ctx.lineWidth = 4.6;
      ctx.beginPath(); ctx.moveTo(-3.2, -14); ctx.lineTo(-3.2 - stride * 0.55, -1.8 - Math.max(0, -stride * 0.32)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(3.2, -14); ctx.lineTo(3.2 + stride * 0.55, -1.8 - Math.max(0, stride * 0.32)); ctx.stroke();
      ctx.fillStyle = "#f7f5f0"; ctx.strokeStyle = "rgba(45, 52, 68, 0.30)"; ctx.lineWidth = 0.65;
      ctx.beginPath(); ctx.ellipse(-3.2 - stride * 0.55, -0.8 - Math.max(0, -stride * 0.32), 3.4, 1.9, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(3.2 + stride * 0.55, -0.8 - Math.max(0, stride * 0.32), 3.4, 1.9, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    // 2. Far Arm
    const farArmX = -flipX * 7.3;
    ctx.strokeStyle = a.outfit; ctx.lineWidth = 4.0;
    ctx.beginPath(); ctx.moveTo(farArmX, -26.5);
    if (isDesk) ctx.lineTo(farArmX + flipX * 4.2, -19 + typeBounce);
    else if (isAlert || isCheer) ctx.lineTo(farArmX - flipX * 4.2, -33 - waveLift * 0.45);
    else ctx.lineTo(farArmX - armSwing * 0.5, -17.5 - Math.abs(armSwing) * 0.14);
    ctx.stroke();

    // 3. Tailored Torso w/ Subtle Breathing Scale, Collar & Apron Folds!
    const chestLift = breath * 0.35;
    ctx.fillStyle = a.outfit;
    ctx.strokeStyle = "rgba(25, 30, 42, 0.24)";
    ctx.lineWidth = 0.8;
    drawRoundedRectPath(ctx, -8.0, -29.5 - chestLift, 16.0, 17.5 + chestLift, [7.0, 7.0, 4.2, 4.2]);
    ctx.fill();
    ctx.stroke();

    // Subtle fabric shade hem fold along torso side
    ctx.strokeStyle = a.outfitShade;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-6.2, -14.2); ctx.lineTo(6.2, -14.2);
    ctx.stroke();

    if (a.legs === "skirt") {
      ctx.fillStyle = a.coat === "robe" ? a.outfit : shadeHex(a.hex, -0.22);
      ctx.beginPath();
      ctx.moveTo(-7.2, -14.5); ctx.lineTo(7.2, -14.5); ctx.lineTo(9.0, -9.2); ctx.lineTo(-9.0, -9.2);
      ctx.closePath(); ctx.fill();
    }

    if (isFront) {
      if (a.apron) {
        ctx.fillStyle = a.apron;
        drawRoundedRectPath(ctx, -6.0, -25.0 - chestLift, 12.0, 14.0, [2.2, 2.2, 2.8, 2.8]);
        ctx.fill();
        // Apron straps + subtle pocket & waist fold detail!
        ctx.strokeStyle = a.apronShade;
        ctx.lineWidth = 0.95;
        ctx.beginPath();
        ctx.moveTo(-3.6, -29.0 - chestLift); ctx.lineTo(-3.6, -24.5 - chestLift);
        ctx.moveTo(3.6, -29.0 - chestLift); ctx.lineTo(3.6, -24.5 - chestLift);
        ctx.moveTo(-5.2, -18.2); ctx.lineTo(5.2, -18.2);
        ctx.stroke();
        drawRoundedRectPath(ctx, -3.2, -16.8, 6.4, 4.2, 1.0);
        ctx.stroke();
      } else if (a.coat === "trench" || a.coat === "labcoat" || a.coat === "vest" || a.coat === "jacket" || a.coat === "pilot") {
        ctx.fillStyle = a.inner || "#f8f6f2";
        ctx.beginPath();
        ctx.moveTo(-2.6, -29.0 - chestLift); ctx.lineTo(2.6, -29.0 - chestLift);
        ctx.lineTo(1.8, -13.0); ctx.lineTo(-1.8, -13.0);
        ctx.closePath(); ctx.fill();
        // Tailored collar lapel fold lines
        ctx.strokeStyle = a.outfitShade; ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(-4.8, -28.6 - chestLift); ctx.lineTo(-2.4, -23.4);
        ctx.moveTo(4.8, -28.6 - chestLift); ctx.lineTo(2.4, -23.4);
        ctx.stroke();
      } else {
        // Crisp collared V-neck & hoodie fold
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(-3.4, -29.5 - chestLift); ctx.lineTo(0, -26.0 - chestLift); ctx.lineTo(3.4, -29.5 - chestLift);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = a.outfitShade; ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(-3.4, -29.2 - chestLift); ctx.lineTo(0, -25.6 - chestLift); ctx.lineTo(3.4, -29.2 - chestLift);
        ctx.stroke();
      }
      if (a.torsoDetail === "stethoscope") {
        ctx.strokeStyle = "#475569"; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(0, -26.5, 4.2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      }
    } else if (a.apron) {
      ctx.strokeStyle = a.apron; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(-5.5, -19.5); ctx.lineTo(5.5, -19.5); ctx.stroke();
    }

    if (a.heldProp === "mailBag" || a.activity === "carry_depart") {
      ctx.fillStyle = "#8c5733";
      drawRoundedRectPath(ctx, -flipX * 8.5 - 3, -21, 6.2, 7.2, 1.8); ctx.fill();
    }

    // 4. Near Arm + Hand + Optional Cup / Clipboard
    const nearArmX = flipX * 7.3;
    let handX, handY;
    if (isDesk) {
      handX = nearArmX + flipX * 3.2;
      handY = -19.5 - typeBounce;
    } else if (isAlert || isCheer) {
      handX = nearArmX + flipX * 4.2;
      handY = -33.0 + waveLift * 0.45;
    } else if (a.carryCup) {
      const sip = !isWalking && a.activity === "sit_coffee" ? Math.max(0, Math.sin(simTime * 1.4 + a.phaseOffset)) * 5.0 : 0;
      handX = nearArmX + flipX * (3.0 - sip * 0.35);
      handY = -20.5 - sip;
    } else if (a.waveTimer > 0 || a.activity === "chat_pair" || a.activity === "talking_to_player") {
      handX = nearArmX + flipX * 3.8;
      handY = -25.5 + Math.sin(simTime * 7.5 + a.phaseOffset) * 2.5;
    } else {
      handX = nearArmX + armSwing * 0.52;
      handY = -17.5;
    }
    ctx.strokeStyle = a.outfit; ctx.lineWidth = 4.0;
    ctx.beginPath(); ctx.moveTo(nearArmX, -26.5 - chestLift); ctx.lineTo(handX, handY); ctx.stroke();
    ctx.fillStyle = a.skin;
    ctx.beginPath(); ctx.arc(handX, handY, 2.2, 0, Math.PI * 2); ctx.fill();

    if (a.carryCup && !isDesk && !isAlert) {
      ctx.fillStyle = "#fcfaf5"; ctx.strokeStyle = "#b5a898"; ctx.lineWidth = 0.65;
      drawRoundedRectPath(ctx, handX - 2.3, handY - 5.0, 4.8, 5.4, 1.3); ctx.fill(); ctx.stroke();
      if (!reducedMotion) {
        ctx.strokeStyle = "rgba(255, 252, 245, 0.72)"; ctx.lineWidth = 0.9;
        const sw = Math.sin(simTime * 4 + a.ix) * 1.3;
        ctx.beginPath(); ctx.moveTo(handX, handY - 5.8); ctx.quadraticCurveTo(handX + sw, handY - 9.5, handX - sw * 0.5, handY - 12.2); ctx.stroke();
      }
    } else if (a.heldProp === "questScroll" && !isDesk) {
      ctx.fillStyle = "#fef3c7"; ctx.strokeStyle = "#b45309"; ctx.lineWidth = 0.7;
      drawRoundedRectPath(ctx, handX - 2.2, handY - 4.8, 4.6, 6.2, 1.0); ctx.fill(); ctx.stroke();
    }

    // 5. Smooth Rounded Head, Expressive Blinking Face & Sculpted Hair/Hat
    const headY = -37.5 - chestLift * 0.8;
    ctx.fillStyle = a.skin; ctx.fillRect(-2.2, -31.5 - chestLift, 4.4, 3.8);
    ctx.strokeStyle = "rgba(90, 62, 44, 0.22)"; ctx.lineWidth = 0.78;
    ctx.beginPath(); ctx.arc(0, headY, 8.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

    if (a.coat === "ninja" && isFront) {
      ctx.fillStyle = "#27293c";
      ctx.beginPath(); ctx.arc(0, headY, 8.8, 0.1 * Math.PI, 0.9 * Math.PI); ctx.closePath(); ctx.fill();
    }

    drawColleagueHairAndHat(a, headY, isFront, flipX);

    if (isFront) {
      const eyeShift = flipX * 1.8;
      // Crisp natural periodic eye blink (~every 3.6s)
      const blinkCycle = (simTime + a.phaseOffset * 1.9) % 3.6;
      const blink = isNap || (!reducedMotion && blinkCycle > 3.44 && blinkCycle < 3.57);
      ctx.fillStyle = "#1f2430";
      if (blink) {
        ctx.strokeStyle = "#1f2430"; ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.moveTo(eyeShift - 4.2, headY + 0.5); ctx.lineTo(eyeShift - 1.8, headY + 0.5);
        ctx.moveTo(eyeShift + 1.6, headY + 0.5); ctx.lineTo(eyeShift + 4.0, headY + 0.5);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(eyeShift - 2.9, headY + 0.5, 1.3, 0, Math.PI * 2);
        ctx.arc(eyeShift + 2.8, headY + 0.5, 1.3, 0, Math.PI * 2);
        ctx.fill();
        // Tiny warm specular eye catchlight
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(eyeShift - 3.3, headY - 0.1, 0.7, 0.7);
        ctx.fillRect(eyeShift + 2.4, headY - 0.1, 0.7, 0.7);
      }

      ctx.fillStyle = "rgba(235, 132, 114, 0.28)";
      ctx.beginPath();
      ctx.ellipse(eyeShift - 4.9, headY + 2.8, 2.0, 1.15, 0, 0, Math.PI * 2);
      ctx.ellipse(eyeShift + 4.7, headY + 2.8, 2.0, 1.15, 0, 0, Math.PI * 2);
      ctx.fill();

      if (a.beardKind === "mustache") {
        ctx.fillStyle = a.hairColor;
        ctx.beginPath();
        ctx.ellipse(eyeShift - 1.6, headY + 3.2, 2.2, 1.0, -0.2, 0, Math.PI * 2);
        ctx.ellipse(eyeShift + 1.6, headY + 3.2, 2.2, 1.0, 0.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (a.beardKind === "beard") {
        ctx.fillStyle = a.hairColor;
        ctx.beginPath(); ctx.arc(eyeShift, headY + 3.6, 4.4, 0, Math.PI); ctx.fill();
      } else if (a.coat !== "ninja") {
        ctx.strokeStyle = "#7a4e42"; ctx.lineWidth = 1.05;
        ctx.beginPath(); ctx.arc(eyeShift, headY + 3.0, 1.9, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      }

      if (a.eyeStyle === "glasses" || a.eyeStyle === "goldglasses") {
        ctx.strokeStyle = a.eyeStyle === "goldglasses" ? "#c99a45" : "#1e293b"; ctx.lineWidth = 1.05;
        ctx.strokeRect(eyeShift - 5.3, headY - 1.3, 4.3, 3.4);
        ctx.strokeRect(eyeShift + 0.8, headY - 1.3, 4.3, 3.4);
        ctx.beginPath(); ctx.moveTo(eyeShift - 1.0, headY + 0.3); ctx.lineTo(eyeShift + 0.8, headY + 0.3); ctx.stroke();
      } else if (a.eyeStyle === "shades") {
        ctx.fillStyle = "#0f172a";
        drawRoundedRectPath(ctx, eyeShift - 5.4, headY - 1.4, 4.6, 3.3, 1.0); ctx.fill();
        drawRoundedRectPath(ctx, eyeShift + 0.8, headY - 1.4, 4.6, 3.3, 1.0); ctx.fill();
        ctx.strokeStyle = "#cbd5e1"; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(eyeShift - 0.8, headY); ctx.lineTo(eyeShift + 0.8, headY); ctx.stroke();
      }
    }

    // 6. Diegetic Micro-Status Indicators (Sleep moon, REAL-TASK-ONLY Red [!], ReverseQuest blue bulb)
    const bobBadge = reducedMotion ? 0 : Math.sin(simTime * 3.8 + a.phaseOffset) * 2.0;
    if (a.sleeping) {
      const mx = 11, my = headY - 12 + bobBadge * 0.6;
      ctx.fillStyle = "#1e293b"; ctx.beginPath(); ctx.arc(mx, my, 6.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fde047"; ctx.beginPath(); ctx.arc(mx - 0.5, my, 3.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#1e293b"; ctx.beginPath(); ctx.arc(mx + 1.4, my - 1.0, 3.0, 0, Math.PI * 2); ctx.fill();
    } else if (a.urgent) {
      const pulse = 1 + Math.sin(simTime * 7.5) * 0.08;
      ctx.save();
      ctx.translate(0, headY - 21 + bobBadge);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = "#ef4444"; ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.6;
      drawRoundedRectPath(ctx, -9.5, -8.5, 19, 17, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.font = '800 11px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("!", 0, 0.5);
      ctx.restore();
    } else if (a.reverseQuest && !bubblesByActor.has(a.id)) {
      ctx.save();
      ctx.translate(0, headY - 20 + bobBadge);
      ctx.fillStyle = "#e0f2fe"; ctx.strokeStyle = "#0284c7"; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.arc(0, 0, 7.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      drawVectorEmote(ctx, "idea", 0, 0, 10, simTime);
      ctx.restore();
    } else if (a.activity === "nap" && !isWalking) {
      drawVectorEmote(ctx, "zzz", 11, headY - 12 + bobBadge, 11, simTime);
    }

    ctx.restore();

    if (a.task && (a.task.status === "running" || a.priority === "task_running") && !a.urgent) {
      const bw = 24, bx = base.x - bw * 0.5, by = base.y + 7;
      ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
      drawRoundedRectPath(ctx, bx - 1, by - 1, bw + 2, 4.5, 2.2); ctx.fill();
      const prog = (simTime * 0.35 + a.phaseOffset) % 1;
      ctx.fillStyle = "#38bdf8";
      drawRoundedRectPath(ctx, bx, by, Math.max(5, bw * (0.28 + 0.62 * prog)), 2.5, 1.2); ctx.fill();
    }

    if (isDesk) {
      drawSwivelChairAt(a.ix, a.iy, 0, true, false);
    } else if ((isMeet || isBistro) && (a.face === "NE" || a.face === "NW")) {
      drawMeetingChair(a.ix, a.iy, a.face, "back");
    }
  }

  // ============================================================================
  // Zero-GC Entity Collector + In-Place Insertion Sort + Flat Topological AABB Sort
  // ============================================================================

  function pushEntity(kind, ref, idx, x0, x1, y0, y1) {
    if (entityCount >= MAX_ENTITIES) return;
    const e = entityPool[entityCount];
    e.kind = kind;
    e.ref = ref;
    e.idx = idx;
    e.x0 = x0;
    e.x1 = x1;
    e.y0 = y0;
    e.y1 = y1;
    e.depth = x0 + x1 + y0 + y1;
    entityOrder[entityCount] = entityCount;
    entityCount++;
  }

  function collectAndDrawDepthSortedScene() {
    entityCount = 0;
    occupiedSlotsScratch.clear();
    for (const a of actors.values()) {
      if (!a.moving && a.slotId) occupiedSlotsScratch.add(a.slotId);
    }

    // 1. Elastic Workstations + Unoccupied Chairs
    for (let i = 0; i < geo.desks.length; i++) {
      const desk = geo.desks[i];
      pushEntity(EK_DESK, desk, i, desk.x0, desk.x1, desk.y0, desk.y1);
      const occupied = occupiedSlotsScratch.has(desk.slotId);
      const curAng = chairAngles.get(desk.id) ?? 0.28;
      chairAngles.set(desk.id, lerp(curAng, occupied ? 0.0 : 0.32, 0.12));
      if (!occupied) {
        pushEntity(EK_SWIVEL_CHAIR, desk, i, desk.seatIx - 0.24, desk.seatIx + 0.24, desk.seatIy - 0.24, desk.seatIy + 0.24);
      }
    }

    // 2. Segmented Glass Strategy Room + Sprint Board + Oval Table + Unoccupied Chairs
    for (let i = 0; i < geo.meetingRoom.glassSegments.length; i++) {
      const seg = geo.meetingRoom.glassSegments[i];
      pushEntity(EK_GLASS_SEG, seg, i, seg.x0, seg.x1, seg.y0, seg.y1);
    }
    const sb = geo.meetingRoom.sprintBoard;
    pushEntity(EK_SPRINT_BOARD, sb, 0, sb.ix - 0.36, sb.ix + 0.36, sb.iy - 0.04, sb.iy + 0.04);

    const tb = geo.meetingRoom.table;
    pushEntity(EK_CONF_TABLE, tb, 0, tb.x0 + 0.04, tb.x1 - 0.04, tb.y0 + 0.04, tb.y1 - 0.04);
    for (let i = 0; i < geo.meetingRoom.chairs.length; i++) {
      const ch = geo.meetingRoom.chairs[i];
      if (ch.slotId && occupiedSlotsScratch.has(ch.slotId)) continue;
      pushEntity(EK_MEET_CHAIR, ch, i, ch.ix - 0.19, ch.ix + 0.19, ch.iy - 0.19, ch.iy + 0.19);
    }

    // 3. Frosted Star Whiteboard & Trophy Shelf
    const wb = geo.whiteboard;
    pushEntity(EK_WHITEBOARD, wb, 0, wb.x0, wb.x1, wb.midY - 0.08, wb.midY + 0.08);
    const ts = geo.trophyShelf;
    pushEntity(EK_TROPHY_SHELF, ts, 0, ts.x0, ts.x1, ts.y0, ts.y1);

    // 4. Espresso Bar Credenza, Island, Stools & Optional Bistro Table
    const cr = geo.espressoBar.credenza;
    pushEntity(EK_CREDENZA, cr, 0, cr.x0, cr.x1, cr.y0, cr.y1);
    const co = geo.espressoBar.counter;
    pushEntity(EK_ISLAND, co, 0, co.x0, co.x1, co.y0, co.y1);
    for (let i = 0; i < geo.espressoBar.stools.length; i++) {
      const st = geo.espressoBar.stools[i];
      if (st.slotId && occupiedSlotsScratch.has(st.slotId)) continue;
      pushEntity(EK_BAR_STOOL, st, i, st.ix - 0.19, st.ix + 0.19, st.iy - 0.19, st.iy + 0.19);
    }
    if (geo.espressoBar.bistroTable) {
      const bt = geo.espressoBar.bistroTable;
      pushEntity(EK_BISTRO_TABLE, bt, 0, bt.box.x0 + 0.06, bt.box.x1 - 0.06, bt.box.y0 + 0.06, bt.box.y1 - 0.06);
      for (let i = 0; i < bt.chairs.length; i++) {
        const ch = bt.chairs[i];
        if (ch.slotId && occupiedSlotsScratch.has(ch.slotId)) continue;
        pushEntity(EK_MEET_CHAIR, ch, i, ch.ix - 0.19, ch.ix + 0.19, ch.iy - 0.19, ch.iy + 0.19);
      }
    }

    // 5. Lounge Sofa, Coffee Table, Poufs & Arched Floor Lamp
    const sf = geo.lounge.sofa;
    pushEntity(EK_SOFA, sf, 0, sf.x0, sf.x1, sf.y0, sf.y1);
    const ct = geo.lounge.coffeeTable;
    pushEntity(EK_COFFEE_TABLE, ct, 0, ct.x0, ct.x1, ct.y0, ct.y1);
    for (let i = 0; i < geo.lounge.poufs.length; i++) {
      const pf = geo.lounge.poufs[i];
      pushEntity(EK_POUF, pf, i, pf.ix - 0.22, pf.ix + 0.22, pf.iy - 0.22, pf.iy + 0.22);
    }
    const fl = geo.decor.floorLamp;
    pushEntity(EK_FLOOR_LAMP, fl, 0, fl.ix - 0.18, fl.ix + 0.18, fl.iy - 0.18, fl.iy + 0.18);

    // 6. Potted Plants
    for (let i = 0; i < geo.plants.length; i++) {
      const pl = geo.plants[i];
      pushEntity(EK_PLANT, pl, i, pl.ix - 0.26, pl.ix + 0.26, pl.iy - 0.26, pl.iy + 0.26);
    }

    // 7. Live Articulated Colleagues & Residents
    for (const a of actors.values()) {
      const seatKind = getActorSeatKind(a);
      let sy0 = a.iy - 0.19;
      let sy1 = a.iy + 0.19;
      if (seatKind === "sit_sofa" && sf.y1 < ct.y0 - 0.14) {
        sy0 = Math.max(sf.y1 + 0.04, a.iy - 0.14);
        sy1 = Math.max(sy0 + 0.14, Math.min(ct.y0 - 0.04, sy0 + 0.28));
      }
      pushEntity(EK_ACTOR, a, 0, a.ix - 0.19, a.ix + 0.19, sy0, sy1);
    }

    const n = entityCount;

    // Step A: Zero-GC In-Place Insertion Sort by iso center depth (optimal for ~60-90 entities!)
    for (let i = 1; i < n; i++) {
      const curIdx = entityOrder[i];
      const key = entityPool[curIdx].depth;
      let j = i - 1;
      while (j >= 0 && entityPool[entityOrder[j]].depth > key) {
        entityOrder[j + 1] = entityOrder[j];
        j--;
      }
      entityOrder[j + 1] = curIdx;
    }

    // Step B: Exact 2D Isometric Topological AABB Dependency Graph in flat Int32Arrays (ZERO allocations!)
    for (let i = 0; i < n; i++) {
      adjHead[i] = -1;
      topoState[i] = 0;
    }
    let edgeCount = 0;
    const eps = 0.025;
    for (let i = 0; i < n; i++) {
      const a = entityPool[entityOrder[i]];
      for (let j = i + 1; j < n; j++) {
        const b = entityPool[entityOrder[j]];
        const aBehindX = a.x1 <= b.x0 + eps;
        const bBehindX = b.x1 <= a.x0 + eps;
        const aBehindY = a.y1 <= b.y0 + eps;
        const bBehindY = b.y1 <= a.y0 + eps;
        if ((aBehindX || aBehindY) && !bBehindX && !bBehindY) {
          if (edgeCount < MAX_TOPO_EDGES) {
            adjTo[edgeCount] = i;
            adjNext[edgeCount] = adjHead[j];
            adjHead[j] = edgeCount++;
          }
        } else if ((bBehindX || bBehindY) && !aBehindX && !aBehindY) {
          if (edgeCount < MAX_TOPO_EDGES) {
            adjTo[edgeCount] = j;
            adjNext[edgeCount] = adjHead[i];
            adjHead[i] = edgeCount++;
          }
        }
      }
    }

    let outLen = 0;
    function visit(u) {
      if (topoState[u] === 2) return;
      topoState[u] = 1;
      for (let e = adjHead[u]; e !== -1; e = adjNext[e]) {
        const v = adjTo[e];
        if (topoState[v] === 0) visit(v);
      }
      topoState[u] = 2;
      topoOut[outLen++] = entityOrder[u];
    }
    for (let i = 0; i < n; i++) {
      if (topoState[i] === 0) visit(i);
    }

    // Step C: Dispatch zero-closure draws in exact topological order
    for (let i = 0; i < outLen; i++) {
      const item = entityPool[topoOut[i]];
      switch (item.kind) {
        case EK_DESK: drawWorkstation(item.ref); break;
        case EK_SWIVEL_CHAIR: drawSwivelChairAt(item.ref.seatIx, item.ref.seatIy, chairAngles.get(item.ref.id) || 0, false, false); break;
        case EK_GLASS_SEG: drawGlassWallSegment(item.ref); break;
        case EK_SPRINT_BOARD: drawSprintBoard(); break;
        case EK_CONF_TABLE: drawConferenceTableAndHolo(); break;
        case EK_MEET_CHAIR: drawMeetingChair(item.ref.ix, item.ref.iy, item.ref.face); break;
        case EK_WHITEBOARD: drawFrostedWhiteboard(); break;
        case EK_TROPHY_SHELF: drawTrophyShelf(); break;
        case EK_CREDENZA: drawPantryCredenza(); break;
        case EK_ISLAND: drawTerrazzoIslandAndEspresso(); break;
        case EK_BAR_STOOL: drawBarStool(item.ref.ix, item.ref.iy, item.idx); break;
        case EK_BISTRO_TABLE: drawBistroTable(item.ref); break;
        case EK_SOFA: drawModularSofa(); break;
        case EK_COFFEE_TABLE: drawCoffeeTable(); break;
        case EK_POUF: drawLoungePouf(item.ref, item.idx); break;
        case EK_FLOOR_LAMP: drawFloorLamp(); break;
        case EK_PLANT: drawPottedPlant(item.ref); break;
        case EK_ACTOR: drawColleague(item.ref); break;
      }
    }
  }

  // ============================================================================
  // Dust Motes, Particles, Drag Guide & ZERO-shadowBlur Screen Overlay UI
  // ============================================================================

  function drawDustMotes() {
    if (lit.sunAlpha < 0.05) return;
    const isSparkle = townState.weather === "sparkle_sun" || townState.weather === "rainbow_clear";
    const count = isSparkle ? DUST_COUNT : 20;
    for (let i = 0; i < count; i++) {
      const b = i * DUST_STRIDE;
      const ph = dustPool[b + 5];
      const p = isoToWorld(dustPool[b], dustPool[b + 1], dustPool[b + 2] + Math.sin(ph) * 0.14);
      const pulse = 0.42 + 0.55 * Math.sin(ph * 1.3);
      const a = lit.sunAlpha * (isSparkle ? 1.32 : 0.95) * pulse;
      const r = dustPool[b + 6];
      ctx.fillStyle = rgbStr(lit.sunColor, a);
      ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
      // Delicate golden 4-point sparkle glint on select motes during `sparkle_sun` / `rainbow_clear`
      if (isSparkle && i % 3 === 0 && pulse > 0.66) {
        const gl = r * 2.4;
        ctx.fillStyle = `rgba(255, 248, 212, ${clamp(a * 1.15, 0, 0.85).toFixed(3)})`;
        ctx.fillRect(p.x - gl, p.y - 0.5, gl * 2, 1.0);
        ctx.fillRect(p.x - 0.5, p.y - gl, 1.0, gl * 2);
      }
    }
  }

  function drawWorldParticles() {
    const isStormFog = townState.weather === "storm_fog";
    const fogStamp = isStormFog ? stamps.stormMistVeil : stamps.mistVeil;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const base = i * PARTICLE_STRIDE;
      const maxLife = particles[base + 5];
      if (maxLife <= 0) continue;
      const x = particles[base];
      const y = particles[base + 1];
      const t = particles[base + 4] / maxLife;
      const alpha = t < 0.15 ? t / 0.15 : t > 0.75 ? (1 - t) / 0.25 : 1;
      const size = particles[base + 6];
      const kind = particles[base + 7];

      if (kind === PK_PETAL) {
        ctx.fillStyle = (i & 1) === 0
          ? `rgba(255, 212, 226, ${(alpha * 0.82).toFixed(2)})`
          : `rgba(255, 178, 204, ${(alpha * 0.76).toFixed(2)})`;
        ctx.beginPath(); ctx.ellipse(x, y, size, size * 0.54, simTime * 2 + i, 0, Math.PI * 2); ctx.fill();
      } else if (kind === PK_LEAF) {
        ctx.fillStyle = `rgba(134, 190, 122, ${(alpha * 0.78).toFixed(2)})`;
        ctx.beginPath(); ctx.ellipse(x, y, size * 1.12, size * 0.48, simTime * 1.9 + i, 0, Math.PI * 2); ctx.fill();
      } else if (kind === PK_SNOW) {
        ctx.fillStyle = `rgba(250, 253, 255, ${(alpha * 0.78).toFixed(2)})`;
        ctx.beginPath(); ctx.arc(x, y, size, 0, Math.PI * 2); ctx.fill();
      } else if (kind === PK_FOG) {
        if (fogStamp) {
          ctx.save();
          ctx.globalAlpha = alpha * (isStormFog ? 0.26 : 0.18);
          ctx.drawImage(fogStamp, x - size * 2.6, y - size * 1.0, size * 5.2, size * 2.0);
          ctx.restore();
        } else {
          ctx.fillStyle = isStormFog
            ? `rgba(166, 156, 196, ${(alpha * 0.13).toFixed(2)})`
            : `rgba(222, 232, 240, ${(alpha * 0.11).toFixed(2)})`;
          ctx.beginPath(); ctx.ellipse(x, y, size * 2.4, size * 0.9, 0, 0, Math.PI * 2); ctx.fill();
        }
      } else if (kind >= PK_CONFETTI_0) {
        const col = CONFETTI_COLORS[(kind - PK_CONFETTI_0) % CONFETTI_COLORS.length];
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(simTime * 5 + i);
        ctx.globalAlpha = clamp(alpha, 0, 1);
        ctx.fillStyle = col;
        ctx.fillRect(-size * 0.5, -size * 0.35, size, size * 0.7);
        ctx.restore();
      }
    }
  }

  function drawDragAssignGuide(nowMs) {
    if (!dragAssignGuide) return;
    const { fromX, fromY, toX, toY } = dragAssignGuide;
    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.007);
    ctx.save();
    ctx.strokeStyle = geo.colors.brass;
    ctx.lineWidth = 2.6;
    ctx.setLineDash([7, 5]);
    ctx.lineDashOffset = -(nowMs * 0.03);
    ctx.beginPath();
    ctx.moveTo(fromX, fromY);
    ctx.quadraticCurveTo((fromX + toX) * 0.5, Math.min(fromY, toY) - 42, toX, toY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.ellipse(toX, toY, 16 + pulse * 4, 8 + pulse * 2, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  function drawAtmosphereNightGrade() {
    if (lit.darkOverlayA >= 0.008) {
      ctx.fillStyle = rgbStr(lit.darkOverlay, lit.darkOverlayA * 0.84);
      ctx.fillRect(0, 0, canvasCssW, canvasCssH);
    }
    // Restrained eye-comfortable ambient lightning spill (primary flash illuminates exterior sky!)
    if (lightningFlash > 0.004) {
      ctx.fillStyle = `rgba(228, 240, 255, ${(lightningFlash * 0.36).toFixed(3)})`;
      ctx.fillRect(0, 0, canvasCssW, canvasCssH);
    }
  }

  // Soft 2-layer crisp pill drop shadow — ZERO `ctx.shadowBlur`!
  function drawSoftPillShadow(x, y, w, h, r, isDark) {
    drawRoundedRectPath(ctx, x - 2, y + 3, w + 4, h + 3, r + 2);
    ctx.fillStyle = isDark ? "rgba(0, 0, 0, 0.22)" : "rgba(18, 24, 38, 0.07)";
    ctx.fill();
    drawRoundedRectPath(ctx, x - 0.5, y + 2, w + 1, h + 1, r + 0.5);
    ctx.fillStyle = isDark ? "rgba(0, 0, 0, 0.28)" : "rgba(18, 24, 38, 0.09)";
    ctx.fill();
  }

  function drawEdgePointer(ex, ey, angle, actor, isDarkUI) {
    const isUrgent = actor.urgent;
    const label = isUrgent ? `[!] ${actor.shortName || actor.name}` : `💡 ${actor.shortName || actor.name}`;
    ctx.font = '650 11.5px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    const tw = Math.ceil(measureTextWidthCached(label));
    const pw = tw + 20;
    const ph = 26;
    const rx = Math.round(ex - pw * 0.5);
    const ry = Math.round(ey - ph * 0.5);

    const tipX = ex + Math.cos(angle) * (pw * 0.5 + 8);
    const tipY = ey + Math.sin(angle) * (ph * 0.5 + 8);
    ctx.fillStyle = isUrgent ? "#ef4444" : "#0284c7";
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - Math.cos(angle - 0.55) * 8.5, tipY - Math.sin(angle - 0.55) * 8.5);
    ctx.lineTo(tipX - Math.cos(angle + 0.55) * 8.5, tipY - Math.sin(angle + 0.55) * 8.5);
    ctx.closePath(); ctx.fill();

    drawSoftPillShadow(rx, ry, pw, ph, 13, isDarkUI);
    drawRoundedRectPath(ctx, rx, ry, pw, ph, 13);
    ctx.fillStyle = isUrgent
      ? (isDarkUI ? "rgba(127, 29, 29, 0.94)" : "rgba(254, 242, 242, 0.96)")
      : (isDarkUI ? "rgba(12, 74, 110, 0.92)" : "rgba(240, 249, 255, 0.96)");
    ctx.fill();
    ctx.strokeStyle = isUrgent ? "#ef4444" : "#38bdf8";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = isUrgent ? (isDarkUI ? "#fecaca" : "#b91c1c") : (isDarkUI ? "#bae6fd" : "#0369a1");
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(label, ex, ey + 0.5);

    edgePointerHits.push({ x: rx - 4, y: ry - 4, w: pw + 8, h: ph + 8, actorId: actor.id, actor });
  }

  function drawScreenOverlayUI(nowMs) {
    const vpW = canvasCssW;
    const vpH = canvasCssH;
    if (vpW <= 0 || vpH <= 0) return;

    edgePointerHits.length = 0;
    placedRectsScratch.length = 0;
    bubbleCandidatesScratch.length = 0;

    const isDarkUI = cachedInkDark || lit.nightFactor > 0.40 || lit.duskFactor > 0.55;

    if (!stripMode) {
      const dispatchW = Math.min(460, vpW - 24);
      placedRectsScratch.push(
        { x: 0, y: 0, w: Math.min(320, vpW * 0.42), h: 56 },
        { x: Math.max(0, vpW - 260), y: 0, w: 260, h: 56 },
        { x: Math.max(0, (vpW - dispatchW) * 0.5), y: Math.max(0, vpH - 74), w: dispatchW, h: 74 },
      );
    }

    for (const a of actors.values()) {
      const headSc = isoToScreen(a.ix, a.iy, 1.65);
      const onScreen = headSc.x >= 18 && headSc.x <= vpW - 18 && headSc.y >= 18 && headSc.y <= vpH - 12;

      if (!onScreen) {
        if (a.urgent || a.reverseQuest) {
          const cx = vpW * 0.5, cy = vpH * 0.5;
          const dx = headSc.x - cx, dy = headSc.y - cy;
          const mx = 58, my = stripMode ? 22 : 56;
          const tx = dx !== 0 ? (dx > 0 ? (vpW - mx - cx) / dx : (mx - cx) / dx) : Infinity;
          const ty = dy !== 0 ? (dy > 0 ? (vpH - my - cy) / dy : (my - cy) / dy) : Infinity;
          const t = Math.min(Math.abs(tx), Math.abs(ty));
          drawEdgePointer(clamp(cx + dx * t, mx, vpW - mx), clamp(cy + dy * t, my, vpH - my), Math.atan2(dy, dx), a, isDarkUI);
        }
        continue;
      }

      const b = bubblesByActor.get(a.id);
      if (a.urgent) {
        bubbleCandidatesScratch.push({
          actor: a,
          anchorX: headSc.x,
          anchorY: headSc.y - 12,
          style: "shout",
          text: b?.text || (a.task?.title ? `需要确认：${a.task.title.slice(0, 12)}` : "需要你确认一下！"),
          emote: "alert",
          priority: 10,
          alpha: 1,
        });
      } else if (b) {
        const rem = Math.max(0, (b.expiresAt - nowMs) * 0.001);
        const age = Math.max(0, (nowMs - b.createdAt) * 0.001);
        bubbleCandidatesScratch.push({
          actor: a,
          anchorX: headSc.x,
          anchorY: headSc.y - 10,
          style: b.style,
          text: b.text,
          emote: b.emote,
          priority: b.priority + (a.id === selectedNpcId ? 3 : 0),
          alpha: clamp(Math.min(age / 0.22, rem / 0.35), 0.05, 1),
        });
      }
    }

    bubbleCandidatesScratch.sort((x, y) => y.priority - x.priority);

    const fontSize = stripMode ? 11 : 12;
    const maxTextW = stripMode ? 148 : 196;
    const maxLines = stripMode ? 1 : 2;
    ctx.font = `500 ${fontSize}px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif`;

    for (let ci = 0; ci < bubbleCandidatesScratch.length; ci++) {
      const c = bubbleCandidatesScratch[ci];
      const isEmoteOnly = c.style === "emote" || !c.text;
      let bw, bh, lines = [];
      if (isEmoteOnly) {
        bw = 30; bh = 26;
      } else {
        lines = wrapBubbleTextCached(c.text, maxTextW - (c.emote ? 18 : 12), maxLines);
        let maxLw = 0;
        for (let li = 0; li < lines.length; li++) {
          const lw = Math.ceil(measureTextWidthCached(lines[li]));
          if (lw > maxLw) maxLw = lw;
        }
        bw = Math.max(54, Math.min(238, maxLw + 28 + (c.emote ? 10 : 0)));
        bh = lines.length * (fontSize + 5) + 13;
      }

      const baseX = c.anchorX - bw * 0.5;
      const baseY = c.anchorY - bh - 10;
      const minY = stripMode ? 6 : 16;
      const maxY = Math.max(minY, vpH - bh - (stripMode ? 8 : 78));

      let chosen = null;
      for (let oi = 0; oi < 7; oi++) {
        let ox = 0, oy = 0;
        if (oi === 1) { oy = -bh - 8; }
        else if (oi === 2) { ox = 44; oy = -8; }
        else if (oi === 3) { ox = -44; oy = -8; }
        else if (oi === 4) { oy = -bh * 2 - 16; }
        else if (oi === 5) { ox = 68; oy = -bh - 8; }
        else if (oi === 6) { ox = -68; oy = -bh - 8; }
        const rx = clamp(baseX + ox, 12, Math.max(12, vpW - bw - 12));
        const ry = clamp(baseY + oy, minY, maxY);
        let hit = false;
        for (let pi = 0; pi < placedRectsScratch.length; pi++) {
          const pr = placedRectsScratch[pi];
          if (rx < pr.x + pr.w + 6 && rx + bw + 6 > pr.x && ry < pr.y + pr.h + 6 && ry + bh + 6 > pr.y) {
            hit = true;
            break;
          }
        }
        if (!hit) {
          chosen = { x: rx, y: ry, w: bw, h: bh };
          break;
        }
      }
      if (!chosen) continue;
      placedRectsScratch.push(chosen);

      ctx.save();
      ctx.globalAlpha = c.alpha;
      drawSoftPillShadow(chosen.x, chosen.y, chosen.w, chosen.h, 13, isDarkUI);

      const bg = c.actor.urgent
        ? (isDarkUI ? "rgba(127, 29, 29, 0.95)" : "rgba(255, 245, 245, 0.96)")
        : c.style === "thought"
          ? (isDarkUI ? "rgba(22, 34, 60, 0.93)" : "rgba(242, 247, 255, 0.95)")
          : (isDarkUI ? "rgba(17, 24, 42, 0.93)" : "rgba(255, 254, 250, 0.95)");
      const border = c.actor.urgent
        ? "rgba(248, 113, 113, 0.80)"
        : isDarkUI
          ? (c.style === "thought" ? "rgba(186, 212, 255, 0.28)" : "rgba(255, 228, 182, 0.26)")
          : "rgba(25, 32, 48, 0.11)";

      drawRoundedRectPath(ctx, chosen.x, chosen.y, chosen.w, chosen.h, 13);
      ctx.fillStyle = bg; ctx.fill();
      ctx.strokeStyle = border; ctx.lineWidth = c.actor.urgent ? 1.4 : 1.05; ctx.stroke();

      const px = clamp(c.anchorX, chosen.x + 14, chosen.x + chosen.w - 14);
      ctx.fillStyle = bg;
      if (c.style === "thought") {
        ctx.beginPath();
        ctx.arc(px, chosen.y + chosen.h + 4, 2.6, 0, Math.PI * 2);
        ctx.arc(px - 2, chosen.y + chosen.h + 9, 1.6, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(px - 5, chosen.y + chosen.h - 0.5);
        ctx.lineTo(px + 5, chosen.y + chosen.h - 0.5);
        ctx.lineTo(px, chosen.y + chosen.h + 5.5);
        ctx.closePath(); ctx.fill();
      }

      if (isEmoteOnly) {
        drawVectorEmote(ctx, c.emote || "sparkle", chosen.x + chosen.w * 0.5, chosen.y + chosen.h * 0.5, 13, simTime);
      } else {
        let textX = chosen.x + 19;
        if (c.emote) {
          drawVectorEmote(ctx, c.emote, chosen.x + 14, chosen.y + chosen.h * 0.5, 12, simTime);
          textX = chosen.x + 25;
        } else {
          ctx.fillStyle = c.actor.hex;
          ctx.beginPath(); ctx.arc(chosen.x + 11, chosen.y + chosen.h * 0.5, 3.2, 0, Math.PI * 2); ctx.fill();
        }
        ctx.fillStyle = c.actor.urgent && isDarkUI ? "#fff1f2" : (isDarkUI ? "#f4f7ff" : "#181d27");
        ctx.textAlign = "left"; ctx.textBaseline = "middle";
        const lineH = fontSize + 5;
        const startY = chosen.y + chosen.h * 0.5 - ((lines.length - 1) * lineH) * 0.5 + 0.5;
        for (let li = 0; li < lines.length; li++) {
          ctx.fillText(lines[li], textX, startY + li * lineH, chosen.w - (textX - chosen.x) - 10);
        }
      }
      ctx.restore();
    }

    // Hover-Only Minimal Frosted Tag (NO permanent dark nameplates, ZERO shadowBlur!)
    if (!stripMode && hoveredHit && !camera.isInteracting()) {
      const title = hoveredHit.title || "";
      const sub = hoveredHit.subtitle ? ` · ${hoveredHit.subtitle}` : "";
      if (title) {
        ctx.save();
        ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
        const titleW = measureTextWidthCached(title);
        ctx.font = '500 11.5px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
        const subW = sub ? measureTextWidthCached(sub) : 0;
        const pw = Math.ceil(titleW + subW + 32);
        const ph = 28;
        const ax = hoveredHit.screenX ?? lastPointerLocal.x;
        const ay = hoveredHit.screenY ?? lastPointerLocal.y;
        const px = Math.round(clamp(ax - pw * 0.5, 12, Math.max(12, vpW - pw - 12)));
        const py = Math.round(clamp(ay - ph - 12, 12, Math.max(12, vpH - ph - 74)));

        drawSoftPillShadow(px, py, pw, ph, 14, isDarkUI);
        drawRoundedRectPath(ctx, px, py, pw, ph, 14);
        ctx.fillStyle = isDarkUI ? "rgba(17, 24, 42, 0.94)" : "rgba(255, 254, 250, 0.95)";
        ctx.fill();
        ctx.strokeStyle = isDarkUI ? "rgba(255, 228, 182, 0.24)" : "rgba(25, 32, 48, 0.11)";
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = hoveredHit.color || geo.colors.accent;
        ctx.beginPath(); ctx.arc(px + 12, py + ph * 0.5, 3.5, 0, Math.PI * 2); ctx.fill();

        ctx.textAlign = "left"; ctx.textBaseline = "middle";
        ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = isDarkUI ? "#f4f7ff" : "#171b24";
        ctx.fillText(title, px + 21, py + ph * 0.5 + 0.5);
        if (sub) {
          ctx.font = '500 11.5px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
          ctx.fillStyle = isDarkUI ? "#a9bad8" : "#656e7f";
          ctx.fillText(sub, px + 21 + titleW, py + ph * 0.5 + 0.5);
        }
        ctx.restore();
      }
    }
  }

  // ============================================================================
  // Main Render Frame & 60fps Loop
  // ============================================================================

  function renderFrame(nowMs) {
    if (destroyed) return;
    if (canvasCssW <= 0 || canvasCssH <= 0) return;

    trophyScreenHits.length = 0;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStudioBackdrop();

    ctx.save();
    ctx.translate(cam.x, cam.y);
    ctx.scale(cam.scale, cam.scale);

    drawFloorAndPlinth();
    drawBackGlassWalls();
    drawDragAssignGuide(nowMs);
    collectAndDrawDepthSortedScene();
    drawBrassPendants();
    drawDustMotes();
    drawWorldParticles();

    ctx.restore();

    // Ambient Dusk/Night Shadow Grade BEFORE Post-Shadow Additive Emissive Light Pass!
    drawAtmosphereNightGrade();

    // Post-Shadow Emissive Additive Light Pass (pure pre-baked stamps!)
    ctx.save();
    ctx.translate(cam.x, cam.y);
    ctx.scale(cam.scale, cam.scale);
    drawEmissiveLightPass();
    ctx.restore();

    drawScreenOverlayUI(nowMs);
  }

  function tick(nowMs) {
    if (!running || destroyed) return;
    const dt = lastFrameMs > 0 ? clamp((nowMs - lastFrameMs) * 0.001, 0.001, 0.05) : 0.016;
    lastFrameMs = nowMs;

    updateSimulation(dt, nowMs);
    renderFrame(nowMs);

    if (typeof requestAnimationFrame === "function") {
      rafId = requestAnimationFrame(tick);
    }
  }

  function startLoop() {
    if (running || destroyed || paused) return;
    running = true;
    lastFrameMs = 0;
    if (typeof requestAnimationFrame === "function") {
      rafId = requestAnimationFrame(tick);
    }
  }

  function stopLoop() {
    running = false;
    lastFrameMs = 0;
    townState.lastClockTickMs = 0;
    if (rafId && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  // ============================================================================
  // Hit Testing (`pickAt`), Pointer Events & Viewport Summary
  // ============================================================================

  function zoneColorForAction(action) {
    switch (action) {
      case "territory_map": return "#2860e1";
      case "star_map": return "#7c3aed";
      case "tavern": return "#c97a3a";
      case "trophies": return "#d97706";
      case "board": return "#e11d48";
      case "desks": return "#0f766e";
      default: return geo.colors.accent;
    }
  }

  function pickAt(clientX, clientY) {
    const rect = camera.getViewportRect();
    const localX = rect ? clientX - rect.left : clientX;
    const localY = rect ? clientY - rect.top : clientY;

    for (let i = edgePointerHits.length - 1; i >= 0; i--) {
      const ep = edgePointerHits[i];
      if (localX >= ep.x && localX <= ep.x + ep.w && localY >= ep.y && localY <= ep.y + ep.h) {
        return {
          kind: "edge_pointer",
          id: ep.actorId,
          title: ep.actor.name,
          subtitle: ep.actor.urgent ? "点击定位待确认任务" : "点击定位同事建议",
          color: ep.actor.urgent ? "#ef4444" : "#0284c7",
          clientX,
          clientY,
          screenX: ep.x + ep.w * 0.5,
          screenY: ep.y,
          data: ep.actor,
        };
      }
    }

    sortedActorsScratch.length = 0;
    for (const a of actors.values()) sortedActorsScratch.push(a);
    sortedActorsScratch.sort((a, b) => (b.ix + b.iy) - (a.ix + a.iy));

    for (let i = 0; i < sortedActorsScratch.length; i++) {
      const a = sortedActorsScratch[i];
      const b = a.screenBox;
      const dx = (localX - b.x) / Math.max(14, b.rx);
      const dy = (localY - b.y) / Math.max(20, b.ry);
      if (dx * dx + dy * dy <= 1.18) {
        const zoneLabel = OFFICE_ZONE_LABELS[a.zone] || "";
        const actLabel = a.kind === "resident"
          ? (a.title || "工作室常驻伙伴")
          : (a.task?.title ? `任务：${a.task.title.slice(0, 14)}` : (ACTIVITY_LABELS_OFFICE[a.activity] || zoneLabel));
        return {
          kind: a.kind === "resident" ? "resident" : "npc",
          id: a.id,
          title: a.name,
          subtitle: actLabel,
          color: a.hex,
          clientX,
          clientY,
          screenX: b.x,
          screenY: b.y - b.ry + 4,
          zone: a.zone,
          data: a,
        };
      }
    }

    for (let i = trophyScreenHits.length - 1; i >= 0; i--) {
      const th = trophyScreenHits[i];
      if (Math.hypot(localX - th.x, localY - th.y) <= th.r) {
        return {
          kind: "trophy",
          id: th.trophy.id,
          title: th.trophy.title || "工作室荣誉展品",
          subtitle: th.trophy.subtitle || "点击查看详情",
          color: "#d97706",
          clientX,
          clientY,
          screenX: th.x,
          screenY: th.y - 10,
          zone: "trophy_shelf",
          action: "trophies",
          data: th.trophy,
        };
      }
    }

    const wbMid = isoToScreen(geo.whiteboard.cx, geo.whiteboard.midY, 1.24);
    if (Math.abs(localX - wbMid.x) < 56 * cam.scale && Math.abs(localY - wbMid.y) < 34 * cam.scale) {
      const z = geo.interactiveZones.find((iz) => iz.id === "whiteboard");
      if (z) {
        return {
          kind: "zone", id: z.id, title: z.label, subtitle: z.hoverLabel.split(" · ")[1] || "点击打开",
          color: zoneColorForAction(z.action), clientX, clientY, screenX: wbMid.x, screenY: wbMid.y - 26 * cam.scale,
          zone: z.zone, action: z.action, data: z,
        };
      }
    }

    const sbMid = isoToScreen(geo.meetingRoom.sprintBoard.ix, geo.meetingRoom.sprintBoard.iy, 1.45);
    if (Math.abs(localX - sbMid.x) < 34 * cam.scale && Math.abs(localY - sbMid.y) < 26 * cam.scale) {
      const z = geo.interactiveZones.find((iz) => iz.id === "sprint_board");
      if (z) {
        return {
          kind: "zone", id: z.id, title: z.label, subtitle: z.hoverLabel.split(" · ")[1] || "任务看板",
          color: zoneColorForAction(z.action), clientX, clientY, screenX: sbMid.x, screenY: sbMid.y - 20 * cam.scale,
          zone: z.zone, action: z.action, data: z,
        };
      }
    }

    const holoMid = isoToScreen(geo.meetingRoom.table.cx, geo.meetingRoom.table.cy, 1.28);
    if (Math.abs(localX - holoMid.x) < 68 * cam.scale && Math.abs(localY - holoMid.y) < 38 * cam.scale) {
      const z = geo.interactiveZones.find((iz) => iz.id === "meeting_room");
      if (z) {
        return {
          kind: "zone", id: z.id, title: z.label, subtitle: z.hoverLabel.split(" · ")[1] || "项目总览",
          color: zoneColorForAction(z.action), clientX, clientY, screenX: holoMid.x, screenY: holoMid.y - 28 * cam.scale,
          zone: z.zone, action: z.action, data: z,
        };
      }
    }

    const tsMid = isoToScreen(geo.trophyShelf.cx, geo.trophyShelf.cy, 1.15);
    if (Math.abs(localX - tsMid.x) < 64 * cam.scale && Math.abs(localY - tsMid.y) < 34 * cam.scale) {
      const z = geo.interactiveZones.find((iz) => iz.id === "trophy_shelf");
      if (z) {
        return {
          kind: "zone", id: z.id, title: z.label, subtitle: z.hoverLabel.split(" · ")[1] || "荣誉展示架",
          color: zoneColorForAction(z.action), clientX, clientY, screenX: tsMid.x, screenY: tsMid.y - 26 * cam.scale,
          zone: z.zone, action: z.action, data: z,
        };
      }
    }

    const wp = camera.screenToWorld(clientX, clientY);
    const isoPos = worldToIso(wp.x, wp.y);
    if (isoPos.ix >= 0 && isoPos.ix <= ISO_COLS && isoPos.iy >= 0 && isoPos.iy <= ISO_ROWS) {
      const fg = isoToFloorGrid(isoPos.ix, isoPos.iy, ISO_COLS, ISO_ROWS);
      const rawZone = getInteractiveZoneAt(layout, fg.gx, fg.gy);
      if (rawZone) {
        const z = geo.interactiveZones.find((iz) => iz.id === rawZone.id) || { ...rawZone, isoBounds: rectToIso(rawZone.bounds) };
        const parts = String(z.hoverLabel || z.label).split(" · ");
        return {
          kind: "zone", id: z.id, title: parts[0] || z.label, subtitle: parts[1] || "",
          color: zoneColorForAction(z.action), clientX, clientY, screenX: localX, screenY: localY - 8,
          zone: z.zone, action: z.action, data: z,
        };
      }
    }
    return null;
  }

  function toHoverTarget(hit) {
    if (!hit || hit.kind === "edge_pointer") return null;
    return {
      kind: hit.kind, id: hit.id, title: hit.title, subtitle: hit.subtitle,
      color: hit.color, clientX: hit.clientX, clientY: hit.clientY, zone: hit.zone, action: hit.action,
    };
  }

  function onCanvasClick(e) {
    if (camera.isClickSuppressed()) return;
    const hit = pickAt(e.clientX, e.clientY);
    if (!hit) {
      callbacks.onSelectEmpty?.();
      return;
    }

    if (hit.kind === "edge_pointer") {
      flyToNpc(hit.id);
      callbacks.onClickAlertPointer?.({ id: hit.data.id, name: hit.data.name });
      return;
    }
    if (hit.kind === "npc") {
      selectedNpcId = hit.id;
      callbacks.onSelectNpc?.({ id: hit.data.id, name: hit.data.name, zone: hit.data.zone, activity: hit.data.activity });
      scheduleViewportSummary();
      return;
    }
    if (hit.kind === "resident") {
      callbacks.onSelectResident?.({ id: hit.data.id, name: hit.data.name, zone: hit.data.zone });
      const text =
        pickResidentLine(hit.id, "greeting", { townHour: townState.townHour, weather: townState.weather }) ||
        pickOfficeFallbackLine("greeting", hit.data.seed + Math.floor(nowMsSafe() / 1000));
      pushBubble({ actorId: hit.id, style: "speech", text, emote: "heart", durationMs: 3800, priority: 4 });
      return;
    }
    if (hit.kind === "trophy") {
      callbacks.onSelectTrophy?.(hit.data);
      return;
    }
    if (hit.kind === "zone" && hit.data) {
      const z = hit.data;
      callbacks.onSelectZone?.({
        id: z.id, zone: z.zone, action: z.action, label: z.label, hoverLabel: z.hoverLabel,
        bounds: z.bounds, centerX: z.centerX, centerY: z.centerY, cameraPreset: z.cameraPreset,
      });
      callbacks.onSelectBuilding?.({
        id: z.id, zone: z.zone, action: officeActionToBuildingAction(z.action), label: z.label, hoverTag: z.hoverLabel,
      });
    }
  }

  function onCanvasPointerMove(e) {
    const rect = camera.getViewportRect();
    lastPointerLocal = {
      x: rect ? e.clientX - rect.left : e.clientX,
      y: rect ? e.clientY - rect.top : e.clientY,
      clientX: e.clientX,
      clientY: e.clientY,
    };
    if (camera.isInteracting()) return;

    const hit = pickAt(e.clientX, e.clientY);
    const prevKey = hoveredHit ? `${hoveredHit.kind}:${hoveredHit.id}` : "";
    const nextKey = hit ? `${hit.kind}:${hit.id}` : "";
    hoveredHit = hit;
    if (canvas.style) canvas.style.cursor = hoveredHit ? "pointer" : "grab";
    if (prevKey !== nextKey) callbacks.onHoverChange?.(toHoverTarget(hoveredHit));
  }

  function onCanvasPointerLeave() {
    if (hoveredHit) {
      hoveredHit = null;
      if (canvas.style) canvas.style.cursor = "";
      callbacks.onHoverChange?.(null);
    }
  }

  // ============================================================================
  // Camera Navigation Helpers & Viewport Summary
  // ============================================================================

  function flyToNpc(employeeId) {
    const a = actors.get(employeeId);
    if (!a) return;
    const wp = isoToWorld(a.ix, a.iy, 0.55);
    const base = computeOverviewScale();
    const targetScale = stripMode ? cam.scale : clamp(Math.max(cam.scale, base * 1.48), 0.72, 1.95);
    camera.flyTo(wp.x, wp.y, targetScale, { duration: 340 });
  }

  function flyToZone(zoneId) {
    const z = layout.zones?.[zoneId];
    if (!z) return;
    const ip = floorGridToIso(z.centerX, z.centerY, ISO_COLS, ISO_ROWS);
    const wp = isoToWorld(ip.ix, ip.iy, 0.45);
    const base = computeOverviewScale();
    const targetScale = stripMode ? cam.scale : clamp(base * 1.46, 0.70, 1.90);
    camera.flyTo(wp.x, wp.y, targetScale, { duration: 340 });
  }

  function flyToPreset(presetId) {
    if (!presetId || presetId === "overview") {
      resetCamera(true);
      return;
    }
    const preset = layout.cameraPresets?.[presetId];
    if (!preset) {
      resetCamera(true);
      return;
    }
    const ip = floorGridToIso(preset.gx, preset.gy, ISO_COLS, ISO_ROWS);
    const wp = isoToWorld(ip.ix, ip.iy, 0.45);
    const base = computeOverviewScale();
    const targetScale = clamp(base * (preset.zoom || 1.45), 0.65, 2.05);
    camera.flyTo(wp.x, wp.y, targetScale, { duration: 360 });
  }

  function resetCamera(animate = false) {
    const rect = camera.getViewportRect(true);
    const vw = rect?.width || canvasCssW || 1280;
    const vh = rect?.height || canvasCssH || 720;
    if (vw < 20 || vh < 20) return;

    if (stripMode) {
      const scale = clamp(vh / 245, 0.58, 1.28);
      applyCameraScaleLimits(scale * 0.85, Math.max(1.85, scale * 1.65));
      camera.flyTo(WORLD_BOUNDS.centerX, WORLD_BOUNDS.centerY + 14, scale, {
        instant: !animate,
        duration: 280,
        minScale: cameraScaleMin,
        maxScale: cameraScaleMax,
      });
      return;
    }

    const fitScale = computeOverviewScale();
    applyCameraScaleLimits(Math.min(0.42, fitScale * 0.78), 2.35);
    camera.flyTo(WORLD_BOUNDS.centerX, WORLD_BOUNDS.centerY + 8, fitScale, {
      instant: !animate,
      duration: 320,
      minScale: cameraScaleMin,
      maxScale: cameraScaleMax,
    });
  }

  function restoreCamera(camState, opts = {}) {
    const animate = opts?.animate !== false;
    if (!camState || typeof camState !== "object" || (camState.style && camState.style !== "25d")) {
      resetCamera(animate);
      return;
    }
    const rawX = camState.x;
    const rawY = camState.y;
    const rawZoom = camState.zoom !== undefined ? camState.zoom : camState.scale;
    if (!Number.isFinite(rawX) || !Number.isFinite(rawY) || !Number.isFinite(rawZoom) || rawZoom <= 0) {
      resetCamera(animate);
      return;
    }

    const targetZoom = clamp(rawZoom, cameraScaleMin, cameraScaleMax);
    const duration = Number.isFinite(opts?.duration) ? Math.max(0, opts.duration) : 460;
    const rect = camera.getViewportRect();

    if (rect && rect.width > 0 && rect.height > 0) {
      const cxVp = rect.width * 0.5;
      const cyVp = rect.height * 0.5;
      const targetWorldX = (cxVp - rawX) / rawZoom;
      const targetWorldY = (cyVp - rawY) / rawZoom;
      // Uses `use-map-camera`'s ease-out cubic animation; auto-cancels immediately on drag/pinch/wheel/flyTo*/resetCamera.
      camera.flyTo(targetWorldX, targetWorldY, targetZoom, {
        centerX: cxVp,
        centerY: cyVp,
        duration,
        instant: !animate,
        minScale: cameraScaleMin,
        maxScale: cameraScaleMax,
      });
      return;
    }

    // Headless / pre-layout fallback without measurable viewport rect
    camera.stopInertia();
    cam.scale = targetZoom;
    cam.x = rawX;
    cam.y = rawY;
    scheduleViewportSummary();
  }

  function getViewportSummary() {
    const hidden = typeof document !== "undefined" ? Boolean(document.hidden) || paused : paused;
    const vis = camera.getVisibleWorldBounds();
    const visibleZoneSet = new Set();
    const visibleNpcIds = [];

    for (const z of Object.values(layout.zones || {})) {
      const ip = floorGridToIso(z.centerX, z.centerY, ISO_COLS, ISO_ROWS);
      const wp = isoToWorld(ip.ix, ip.iy, 0.3);
      if (wp.x >= vis.minX - 90 && wp.x <= vis.maxX + 90 && wp.y >= vis.minY - 90 && wp.y <= vis.maxY + 90) {
        visibleZoneSet.add(z.id);
      }
    }

    for (const a of actors.values()) {
      if (a.kind !== "employee") continue;
      const wp = isoToWorld(a.ix, a.iy, 0.5);
      if (wp.x >= vis.minX - 40 && wp.x <= vis.maxX + 40 && wp.y >= vis.minY - 50 && wp.y <= vis.maxY + 40) {
        visibleNpcIds.push(a.id);
        if (a.zone) visibleZoneSet.add(a.zone);
      }
    }

    return {
      visibleZones: [...visibleZoneSet],
      visibleNpcIds,
      focusedNpcId: focusedNpcId || selectedNpcId || null,
      hidden,
      mode: stripMode ? "strip" : "town",
    };
  }

  function emitViewportSummaryNow() {
    if (destroyed || !callbacks.onViewportChange) return;
    const summary = getViewportSummary();
    const key = JSON.stringify(summary);
    if (key === lastViewportSummaryKey) return;
    lastViewportSummaryKey = key;
    callbacks.onViewportChange(summary);
  }

  function scheduleViewportSummary() {
    if (!callbacks.onViewportChange) return;
    clearTimeout(viewportDebounceTimer);
    viewportDebounceTimer = setTimeout(emitViewportSummaryNow, VIEWPORT_DEBOUNCE_MS);
  }

  // ============================================================================
  // Resize, Visibility Pause & Lifecycle
  // ============================================================================

  function resize() {
    const rect = typeof canvas.getBoundingClientRect === "function"
      ? canvas.getBoundingClientRect()
      : { width: canvas.width || 1280, height: canvas.height || 720 };
    const w = Math.max(1, Math.round(rect.width || canvas.clientWidth || canvas.width || 1280));
    const h = Math.max(1, Math.round(rect.height || canvas.clientHeight || canvas.height || 720));
    const nextDpr = Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);
    const firstResize = canvasCssW === 0 || canvasCssH === 0;
    const prevW = canvasCssW;
    const prevH = canvasCssH;

    canvasCssW = w;
    canvasCssH = h;
    dpr = nextDpr;

    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    camera.measureViewportRect();

    if (firstResize) {
      resetCamera(false);
    } else if (prevW > 0 && prevH > 0) {
      cam.x += (w - prevW) * 0.5;
      cam.y += (h - prevH) * 0.5;
      camera.clampToBounds();
    }
  }

  function onVisibilityChange() {
    if (destroyed) return;
    if (typeof document !== "undefined" && document.hidden) {
      stopLoop();
      emitViewportSummaryNow();
    } else if (!paused) {
      cachedInkDark = isAppInkDark();
      startLoop();
      emitViewportSummaryNow();
    }
  }

  const reducedMotionQuery = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  function onReducedMotionChange(e) {
    reducedMotion = Boolean(e?.matches);
  }

  let themeObserver = null;
  if (typeof MutationObserver !== "undefined" && typeof document !== "undefined" && document.documentElement) {
    try {
      themeObserver = new MutationObserver(() => {
        if (!destroyed) cachedInkDark = isAppInkDark();
      });
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    } catch {
      themeObserver = null;
    }
  }

  let resizeObserver = null;
  if (typeof ResizeObserver !== "undefined" && typeof canvas.addEventListener === "function") {
    try {
      resizeObserver = new ResizeObserver(() => {
        if (!destroyed) resize();
      });
      resizeObserver.observe(canvas);
    } catch {
      resizeObserver = null;
    }
  }

  if (typeof canvas.addEventListener === "function") {
    camera.attach(canvas);
    canvas.addEventListener("click", onCanvasClick);
    canvas.addEventListener("pointermove", onCanvasPointerMove, { passive: true });
    canvas.addEventListener("pointerleave", onCanvasPointerLeave);
  }
  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }
  reducedMotionQuery?.addEventListener?.("change", onReducedMotionChange);

  syncResidents(nowMsSafe());
  resize();
  if (typeof document === "undefined" || !document.hidden) {
    startLoop();
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    stopLoop();
    clearTimeout(viewportDebounceTimer);
    for (const s of activeScripts) {
      for (const tid of s.timers) clearTimeout(tid);
    }
    activeScripts.length = 0;
    camera.detach();
    if (typeof canvas.removeEventListener === "function") {
      canvas.removeEventListener("click", onCanvasClick);
      canvas.removeEventListener("pointermove", onCanvasPointerMove);
      canvas.removeEventListener("pointerleave", onCanvasPointerLeave);
    }
    if (typeof document !== "undefined" && typeof document.removeEventListener === "function") {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    }
    reducedMotionQuery?.removeEventListener?.("change", onReducedMotionChange);
    themeObserver?.disconnect();
    resizeObserver?.disconnect();
    anchors?.clear();
    actors.clear();
    bubblesByActor.clear();
    spriteCache.clear();
    residentAnchorById.clear();
    textWidthCache.clear();
    bubbleWrapCache.clear();
    floorCache = null;
    wallFrameCache = null;
  }

  // ============================================================================
  // Public `OfficeEngineAPI` Implementation (`style: "25d"`)
  // ============================================================================

  return {
    get style() {
      return "25d";
    },
    applySnapshot,
    applyEvent,
    playEncounterScript,
    triggerBoardReactions,
    triggerFireworks,
    triggerConfetti,
    setLayout,
    getLayout() {
      return layout;
    },
    flyToNpc,
    flyToZone,
    flyToPreset,
    resetCamera,
    restoreCamera,
    zoomBy(factor, opts) {
      camera.zoomBy(factor, opts);
    },
    getCamera() {
      const z = Number.isFinite(cam.scale) ? cam.scale : 1;
      const x = Number.isFinite(cam.x) ? cam.x : 0;
      const y = Number.isFinite(cam.y) ? cam.y : 0;
      return { style: "25d", x, y, zoom: z, scale: z };
    },
    setPinnedIds(ids) {
      pinnedIds.clear();
      if (ids) {
        for (const id of ids) pinnedIds.add(id);
      }
    },
    setSelectedNpcId(id) {
      selectedNpcId = id || null;
      scheduleViewportSummary();
    },
    setFocusedNpcId(id) {
      focusedNpcId = id || null;
      scheduleViewportSummary();
    },
    setShowResidents(visible) {
      showResidents = Boolean(visible);
      residentMode = showResidents ? (residentMode === "all" ? "all" : "auto") : "off";
      syncResidents(nowMsSafe());
    },
    setResidentMode(mode) {
      residentMode = normalizeResidentMode(mode, showResidents);
      showResidents = residentMode !== "off";
      syncResidents(nowMsSafe());
    },
    setStripMode(enabled) {
      const next = Boolean(enabled);
      if (next === stripMode) return;
      stripMode = next;
      resetCamera(false);
      emitViewportSummaryNow();
    },
    setDragAssignGuide(guide) {
      if (!guide) {
        dragAssignGuide = null;
        return;
      }
      let fromX = guide.fromX;
      let fromY = guide.fromY;
      if (guide.employeeId && actors.has(guide.employeeId)) {
        const a = actors.get(guide.employeeId);
        const wp = isoToWorld(a.ix, a.iy, 0.2);
        fromX = wp.x;
        fromY = wp.y;
      }
      let toX = guide.toX;
      let toY = guide.toY;
      if (Number.isFinite(guide.clientX) && Number.isFinite(guide.clientY)) {
        const wp = camera.screenToWorld(guide.clientX, guide.clientY);
        toX = wp.x;
        toY = wp.y;
      }
      if (Number.isFinite(fromX) && Number.isFinite(fromY) && Number.isFinite(toX) && Number.isFinite(toY)) {
        dragAssignGuide = { fromX, fromY, toX, toY, employeeId: guide.employeeId || null };
      }
    },
    clearDragAssignGuide() {
      dragAssignGuide = null;
    },
    setCallbacks(nextCallbacks) {
      callbacks = nextCallbacks || {};
    },
    getViewportSummary,
    getState() {
      return {
        style: "25d",
        groupId: layout.groupId || townState.groupId,
        layoutSeed: layout.layoutSeed,
        archetypeId: layout.archetypeId,
        themeId: layout.themeId,
        townHour: townState.townHour,
        townDay: townState.townDay,
        dayPhase: townState.dayPhase,
        weather: townState.weather,
        stripMode,
        showResidents,
        residentMode,
        npcCount: actors.size,
        trophyCount: trophies.length,
      };
    },
    pickAt,
    resize,
    pause() {
      paused = true;
      camera.stopInertia();
      stopLoop();
      emitViewportSummaryNow();
    },
    resume() {
      paused = false;
      cachedInkDark = isAppInkDark();
      lastFrameMs = 0;
      townState.lastClockTickMs = nowMsSafe();
      if (typeof document === "undefined" || !document.hidden) {
        startLoop();
      }
      emitViewportSummaryNow();
    },
    destroy,
  };
}
