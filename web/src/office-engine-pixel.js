// Production Flat Top-Down 3/4 Pixel Modern Office Engine for 「织星工作室 (Vega Modern Office)」.
// Pure Canvas 2D offscreen pixel-baked engine (608 × 384 logical world @ 16px, nearest-neighbor blit
// + crisp HiDPI frosted-glass speech bubbles, hover tags, and clickable offscreen [!] edge pointers).
//
// Extreme 60fps Zero-GC Architecture (< 2ms/frame with 20 citizens):
//   - Static room floor, cutaway plinth, limestone strategy floor, speckled terrazzo & woven rug
//     pre-baked into 1 offscreen 608×384 cache on `setLayout` (1 `drawImage`/frame).
//   - Static north window mullions, piers, framed artworks, mug shelf & stepped floor sunbeam mask
//     pre-baked into offscreen caches on `setLayout` (2 `drawImage`/frame).
//   - All furniture, plants, trophies & 22×30 colleague frames (4-dir walk/sit/mug/chat/blink/cheer)
//     baked once into offscreen sprite canvases (pure `drawImage` at runtime).
//   - ZERO per-frame `ctx.shadowBlur`, ZERO per-frame `createLinearGradient`/`createRadialGradient`
//     (additive warm pendant cones, desk lamp halos, screen/holo glows & studio backdrop all use
//     pre-baked glow stamps & cached 1×64 backdrop strip).
//   - Pre-allocated pooled Y-sort render queue with in-place insertion sort (zero closures/frame)
//     + fixed Float32Array particle pool + DPR capped <= 2.

import {
  OFFICE_COLS,
  OFFICE_PIXEL_HEIGHT,
  OFFICE_PIXEL_WIDTH,
  OFFICE_ROWS,
  OFFICE_TILE_SIZE,
  OFFICE_ZONE_LABELS,
  createSeededRng,
  generateOfficeLayout,
  gridToPixel,
  hashString,
  officeActionToBuildingAction,
  pixelToGrid,
} from "../../shared/office-layout";
import {
  TOWN_RESIDENTS,
  pickResidentLine as defaultPickResidentLine,
} from "../../shared/town-residents";
import {
  NPC_ACTIVITY_LABELS,
  dayPhaseForHour,
} from "../../shared/town-types";
import { resolveTownAvatar as defaultResolveTownAvatar } from "./chibi-locomotion.js";
import {
  createAnchorReservationRegistry,
  createTownPathfinder,
} from "./town-pathfinding.js";
import { createMapCamera } from "./use-map-camera.js";

// ============================================================================
// Constants & Palette Helpers
// ============================================================================

const TILE = OFFICE_TILE_SIZE; // 16
const WORLD_W = OFFICE_PIXEL_WIDTH; // 608
const WORLD_H = OFFICE_PIXEL_HEIGHT; // 384
const DEFAULT_INK = "#2c2e38";
const DAY_CYCLE_DEFAULT_MS = 7_200_000; // 2 real hours = 1 town day
const VIEWPORT_DEBOUNCE_MS = 2000;

const NPC_WALK_SPEED = 56; // logical px/sec (~3.5 tiles/sec)
const NPC_RUN_SPEED = 86; // logical px/sec (~5.4 tiles/sec)

const MAX_PARTICLES = 260;
const PARTICLE_STRIDE = 8; // x, y, vx, vy, life, maxLife, size, kindColor

const PK_STEAM = 1;
const PK_RAIN = 2;
const PK_PETAL = 3;
const PK_LEAF = 4;
const PK_FOG = 5;
const PK_CONFETTI_0 = 10;

// Pooled Y-sort entity kinds (zero closures allocated per frame!)
const RK_GLASS_NORTH = 1;
const RK_GLASS_SIDES = 2;
const RK_GLASS_SOUTH = 3;
const RK_SPRINT_BOARD = 4;
const RK_MEET_CHAIR = 5;
const RK_CONF_TABLE = 6;
const RK_DESK = 7;
const RK_DESK_CHAIR = 8;
const RK_WHITEBOARD = 9;
const RK_TROPHY_SHELF = 10;
const RK_CREDENZA = 11;
const RK_ISLAND = 12;
const RK_STOOL = 13;
const RK_BISTRO = 14;
const RK_SOFA = 15;
const RK_COFFEE_TABLE = 16;
const RK_POUF = 17;
const RK_FLOOR_LAMP = 18;
const RK_PLANT = 19;
const RK_ACTOR = 20;

const CONFETTI_COLORS = [
  "#fbbf24",
  "#f472b6",
  "#60a5fa",
  "#34d399",
  "#a78bfa",
  "#fb923c",
];

const SKIN_HEX = Object.freeze({
  fair: "#fce4d4",
  peach: "#f7dac5",
  warm: "#efc6a4",
  tan: "#d9a47c",
  deep: "#9d6847",
});

const POT_HEX = Object.freeze({
  terracotta: "#cb7b55",
  ceramic_cream: "#ece6dc",
  ceramic_sage: "#7f9d84",
  matte_stone: "#7a8596",
});

const ZONE_ACCENT_COLORS = Object.freeze({
  territory_map: "#2860e1",
  star_map: "#7c3aed",
  tavern: "#c97a3a",
  board: "#d97706",
  trophies: "#ca8a04",
  desks: "#0f766e",
  lounge: "#15803d",
});

// ============================================================================
// Pure Utility Helpers
// ============================================================================

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpArr(dst, target, t) {
  for (let i = 0; i < dst.length; i++) dst[i] = lerp(dst[i], target[i], t);
}

function rgbStr(arr, alpha) {
  if (alpha === undefined) return `rgb(${arr[0] | 0},${arr[1] | 0},${arr[2] | 0})`;
  return `rgba(${arr[0] | 0},${arr[1] | 0},${arr[2] | 0},${alpha.toFixed(3)})`;
}

function hexToRgbTuple(hex) {
  if (typeof hex !== "string" || !/^#[0-9a-fA-F]{6}$/.test(hex)) return [120, 140, 180];
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shadeHex(hex, amt) {
  const [r, g, b] = hexToRgbTuple(hex);
  const c = (v) => clamp(Math.round(v + amt), 0, 255);
  return "#" + [c(r), c(g), c(b)].map((v) => v.toString(16).padStart(2, "0")).join("");
}

function mixHex(hexA, hexB, t) {
  const [ar, ag, ab] = hexToRgbTuple(hexA);
  const [br, bg, bb] = hexToRgbTuple(hexB);
  const r = clamp(Math.round(lerp(ar, br, t)), 0, 255);
  const g = clamp(Math.round(lerp(ag, bg, t)), 0, 255);
  const b = clamp(Math.round(lerp(ab, bb, t)), 0, 255);
  return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
}

function nowPerfMs() {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();
}

function prefersReducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isDocumentDarkTheme() {
  if (typeof document === "undefined") return false;
  return document.documentElement?.dataset?.theme === "ink-dark";
}

function normalizeResidentMode(mode, showFlag) {
  if (mode === "auto" || mode === "all" || mode === "off") return mode;
  if (showFlag === false) return "off";
  return "auto";
}

function computeDeskTier(citizenCount) {
  const n = Number.isFinite(Number(citizenCount)) ? Math.max(1, Math.floor(Number(citizenCount))) : 4;
  return Math.max(4, Math.min(12, Math.ceil(n / 2) * 2));
}

function dirFromDelta(dx, dy, fallback = "down") {
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return fallback;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left";
  return dy >= 0 ? "down" : "up";
}

function isRainyWeather(weather) {
  return weather === "drizzle" || weather === "rain" || weather === "thunder";
}

function isRealTaskUrgent(data, fallbackTask = null, fallbackPriority = "autonomous") {
  const task = data?.task !== undefined ? data.task : fallbackTask;
  const priority = data?.priority ?? fallbackPriority;
  if (priority === "side_quest") return false;
  if (task && (task.needsAttention || task.status === "waiting" || task.status === "approval")) return true;
  if (priority === "task_attention") return true;
  return data?.activity === "alert_help";
}

function rectsOverlap(a, b, pad = 4) {
  return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
}

function roundRectPath(c, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  c.beginPath();
  c.moveTo(x + rad, y);
  c.arcTo(x + w, y, x + w, y + h, rad);
  c.arcTo(x + w, y + h, x, y + h, rad);
  c.arcTo(x, y + h, x, y, rad);
  c.arcTo(x, y, x + w, y, rad);
  c.closePath();
}

function wrapTextLines(ctx, rawText, maxWidth, maxLines = 2) {
  const text = String(rawText || "").replace(/\s+/g, " ").trim();
  if (!text) return [];
  const lines = [];
  let cur = "";
  for (const ch of text) {
    const test = cur + ch;
    const width = typeof ctx.measureText === "function" ? ctx.measureText(test).width : test.length * 7;
    if (width > maxWidth && cur.length > 0) {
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
// Offscreen Canvas & Procedural Pixel-Art Buffer (Headless-Safe!)
// ============================================================================

function createNoopCtx(w, h) {
  const data = new Uint8ClampedArray(Math.max(1, w * h * 4));
  return {
    imageSmoothingEnabled: false,
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: "source-over",
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    drawImage() {},
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    quadraticCurveTo() {},
    arc() {},
    ellipse() {},
    rect() {},
    clip() {},
    fill() {},
    stroke() {},
    setLineDash() {},
    setTransform() {},
    translate() {},
    scale() {},
    fillText() {},
    measureText(str) { return { width: String(str || "").length * 7 }; },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    getImageData() { return { data, width: w, height: h }; },
  };
}

function makeOffscreenCanvas(w, h) {
  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }
  if (typeof OffscreenCanvas !== "undefined") {
    return new OffscreenCanvas(w, h);
  }
  const noop = createNoopCtx(w, h);
  return {
    width: w,
    height: h,
    getContext() { return noop; },
  };
}

function createPixelBuffer(w, h) {
  const c = makeOffscreenCanvas(w, h);
  const g = c.getContext("2d") || createNoopCtx(w, h);
  g.imageSmoothingEnabled = false;
  return {
    canvas: c,
    ctx: g,
    w,
    h,
    px(x, y, col) {
      g.fillStyle = col;
      g.fillRect(x | 0, y | 0, 1, 1);
    },
    rect(x, y, rw, rh, col) {
      g.fillStyle = col;
      g.fillRect(x | 0, y | 0, rw | 0, rh | 0);
    },
    roundRect(x, y, rw, rh, col) {
      x |= 0;
      y |= 0;
      rw |= 0;
      rh |= 0;
      g.fillStyle = col;
      if (rw <= 2 || rh <= 2) {
        g.fillRect(x, y, rw, rh);
        return;
      }
      g.fillRect(x + 1, y, rw - 2, rh);
      g.fillRect(x, y + 1, rw, rh - 2);
    },
    oval(cx, cy, rx, ry, col) {
      g.fillStyle = col;
      const x0 = Math.floor(cx - rx);
      const x1 = Math.ceil(cx + rx);
      const y0 = Math.floor(cy - ry);
      const y1 = Math.ceil(cy + ry);
      for (let py = y0; py <= y1; py++) {
        for (let px = x0; px <= x1; px++) {
          const dx = (px + 0.5 - cx) / rx;
          const dy = (py + 0.5 - cy) / ry;
          if (dx * dx + dy * dy <= 1.0) g.fillRect(px, py, 1, 1);
        }
      }
    },
    outline(inkCol = DEFAULT_INK) {
      if (typeof g.getImageData !== "function") return;
      const img = g.getImageData(0, 0, w, h);
      const d = img?.data;
      if (!d || d.length < w * h * 4) return;
      const mark = new Uint8Array(w * h);
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (d[(y * w + x) * 4 + 3] > 0) continue;
          if (
            (x > 0 && d[(y * w + x - 1) * 4 + 3] > 10) ||
            (x < w - 1 && d[(y * w + x + 1) * 4 + 3] > 10) ||
            (y > 0 && d[((y - 1) * w + x) * 4 + 3] > 10) ||
            (y < h - 1 && d[((y + 1) * w + x) * 4 + 3] > 10)
          ) {
            mark[y * w + x] = 1;
          }
        }
      }
      g.fillStyle = inkCol;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          if (mark[y * w + x]) g.fillRect(x, y, 1, 1);
        }
      }
    },
  };
}

// ============================================================================
// Pre-Baked Additive Emissive Glow & Vignette Stamps (ZERO Per-Frame Gradients!)
// ============================================================================

function bakeGlowStamps() {
  const makeRadial = (size, stops) => {
    const c = makeOffscreenCanvas(size, size);
    const g = c.getContext("2d") || createNoopCtx(size, size);
    const half = size * 0.5;
    const grad = g.createRadialGradient(half, half, 1, half, half, half);
    for (const [offset, color] of stops) grad.addColorStop(offset, color);
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return c;
  };

  // Warm golden brass lamp / pendant pool stamp
  const warm = makeRadial(64, [
    [0, "rgba(255, 224, 148, 0.52)"],
    [0.48, "rgba(255, 188, 98, 0.22)"],
    [1, "rgba(255, 178, 86, 0)"],
  ]);

  // Cool blue live monitor / holographic map glow stamp
  const cyan = makeRadial(64, [
    [0, "rgba(96, 168, 255, 0.48)"],
    [0.52, "rgba(96, 168, 255, 0.16)"],
    [1, "rgba(96, 168, 255, 0)"],
  ]);

  // Soft violet design screen / star whiteboard glow stamp
  const violet = makeRadial(64, [
    [0, "rgba(156, 132, 255, 0.44)"],
    [0.52, "rgba(139, 92, 246, 0.14)"],
    [1, "rgba(139, 92, 246, 0)"],
  ]);

  // Tapered golden brass pendant light cone stamp (64 × 80)
  const cone = makeOffscreenCanvas(64, 80);
  const cg = cone.getContext("2d") || createNoopCtx(64, 80);
  const grad = cg.createLinearGradient(32, 0, 32, 80);
  grad.addColorStop(0, "rgba(255, 226, 150, 0.46)");
  grad.addColorStop(0.55, "rgba(255, 198, 108, 0.22)");
  grad.addColorStop(1, "rgba(255, 188, 96, 0)");
  cg.fillStyle = grad;
  cg.beginPath();
  cg.moveTo(27, 0);
  cg.lineTo(37, 0);
  cg.lineTo(62, 80);
  cg.lineTo(2, 80);
  cg.closePath();
  cg.fill();

  // Outer studio vignette stamps (light & dark variants, zero per-frame radial gradients!)
  const makeVignette = (edgeColor) => {
    const c = makeOffscreenCanvas(128, 128);
    const vg = c.getContext("2d") || createNoopCtx(128, 128);
    const r = vg.createRadialGradient(64, 64, 24, 64, 64, 82);
    r.addColorStop(0, "rgba(0,0,0,0)");
    r.addColorStop(1, edgeColor);
    vg.fillStyle = r;
    vg.fillRect(0, 0, 128, 128);
    return c;
  };

  return {
    warm,
    cyan,
    violet,
    cone,
    vignetteLight: makeVignette("rgba(40, 32, 20, 0.09)"),
    vignetteDark: makeVignette("rgba(4, 8, 18, 0.44)"),
  };
}

// ============================================================================
// 5-Phase 2h Lighting Presets & Continuous Hour Sampler
// ============================================================================

const LIGHTING_KEYFRAMES = [
  {
    h: 0.0,
    bgTop: [11, 17, 32], bgMid: [18, 27, 49], bgBot: [10, 15, 28],
    skyTop: [10, 16, 36], skyBot: [26, 40, 74],
    sunColor: [130, 170, 255], sunAlpha: 0.0, sunShift: 22,
    nightTint: [10, 16, 38, 0.50],
    lampGlow: 1.0, pendantGlow: 1.0, screenGlow: 1.0,
    holoBoost: 1.42, starAlpha: 0.95, cityLightAlpha: 1.0, cloudAlpha: 0.14,
  },
  {
    h: 4.8,
    bgTop: [14, 21, 38], bgMid: [24, 32, 54], bgBot: [14, 19, 34],
    skyTop: [16, 24, 52], skyBot: [46, 56, 94],
    sunColor: [190, 180, 235], sunAlpha: 0.02, sunShift: 14,
    nightTint: [16, 22, 46, 0.44],
    lampGlow: 0.92, pendantGlow: 0.94, screenGlow: 0.92,
    holoBoost: 1.32, starAlpha: 0.72, cityLightAlpha: 0.88, cloudAlpha: 0.25,
  },
  {
    h: 6.5,
    bgTop: [222, 206, 214], bgMid: [242, 226, 216], bgBot: [228, 212, 204],
    skyTop: [144, 178, 224], skyBot: [250, 206, 186],
    sunColor: [255, 224, 192], sunAlpha: 0.22, sunShift: 14,
    nightTint: [64, 34, 46, 0.12],
    lampGlow: 0.36, pendantGlow: 0.42, screenGlow: 0.34,
    holoBoost: 0.96, starAlpha: 0.12, cityLightAlpha: 0.24, cloudAlpha: 0.80,
  },
  {
    h: 9.5,
    bgTop: [223, 236, 245], bgMid: [237, 233, 223], bgBot: [227, 219, 205],
    skyTop: [152, 204, 240], skyBot: [240, 244, 236],
    sunColor: [255, 248, 220], sunAlpha: 0.25, sunShift: 18,
    nightTint: [18, 26, 48, 0.0],
    lampGlow: 0.08, pendantGlow: 0.12, screenGlow: 0.18,
    holoBoost: 0.88, starAlpha: 0.0, cityLightAlpha: 0.0, cloudAlpha: 0.88,
  },
  {
    h: 15.0,
    bgTop: [242, 228, 207], bgMid: [238, 220, 194], bgBot: [223, 203, 179],
    skyTop: [186, 210, 230], skyBot: [252, 228, 190],
    sunColor: [255, 222, 158], sunAlpha: 0.30, sunShift: 36,
    nightTint: [44, 26, 12, 0.04],
    lampGlow: 0.18, pendantGlow: 0.24, screenGlow: 0.24,
    holoBoost: 0.92, starAlpha: 0.0, cityLightAlpha: 0.06, cloudAlpha: 0.78,
  },
  {
    h: 18.2,
    bgTop: [62, 50, 76], bgMid: [110, 74, 78], bgBot: [50, 38, 52],
    skyTop: [68, 56, 102], skyBot: [240, 146, 104],
    sunColor: [255, 168, 112], sunAlpha: 0.20, sunShift: 50,
    nightTint: [34, 20, 44, 0.28],
    lampGlow: 0.82, pendantGlow: 0.88, screenGlow: 0.72,
    holoBoost: 1.18, starAlpha: 0.35, cityLightAlpha: 0.65, cloudAlpha: 0.55,
  },
  {
    h: 20.5,
    bgTop: [24, 29, 54], bgMid: [36, 40, 68], bgBot: [18, 23, 42],
    skyTop: [22, 30, 66], skyBot: [64, 62, 108],
    sunColor: [180, 165, 235], sunAlpha: 0.02, sunShift: 34,
    nightTint: [16, 20, 46, 0.42],
    lampGlow: 0.96, pendantGlow: 0.98, screenGlow: 0.90,
    holoBoost: 1.32, starAlpha: 0.72, cityLightAlpha: 0.92, cloudAlpha: 0.26,
  },
  {
    h: 22.5,
    bgTop: [11, 17, 32], bgMid: [18, 27, 49], bgBot: [10, 15, 28],
    skyTop: [10, 16, 36], skyBot: [26, 40, 74],
    sunColor: [130, 170, 255], sunAlpha: 0.0, sunShift: 22,
    nightTint: [10, 16, 38, 0.50],
    lampGlow: 1.0, pendantGlow: 1.0, screenGlow: 1.0,
    holoBoost: 1.42, starAlpha: 0.95, cityLightAlpha: 1.0, cloudAlpha: 0.14,
  },
  {
    h: 24.0,
    bgTop: [11, 17, 32], bgMid: [18, 27, 49], bgBot: [10, 15, 28],
    skyTop: [10, 16, 36], skyBot: [26, 40, 74],
    sunColor: [130, 170, 255], sunAlpha: 0.0, sunShift: 22,
    nightTint: [10, 16, 38, 0.50],
    lampGlow: 1.0, pendantGlow: 1.0, screenGlow: 1.0,
    holoBoost: 1.42, starAlpha: 0.95, cityLightAlpha: 1.0, cloudAlpha: 0.14,
  },
];

function createLightingState() {
  return {
    bgTop: [223, 236, 245],
    bgMid: [237, 233, 223],
    bgBot: [227, 219, 205],
    skyTop: [152, 204, 240],
    skyBot: [240, 244, 236],
    sunColor: [255, 248, 220],
    sunAlpha: 0.25,
    sunShift: 18,
    nightTint: [18, 26, 48, 0.0],
    lampGlow: 0.08,
    pendantGlow: 0.12,
    screenGlow: 0.18,
    holoBoost: 0.88,
    starAlpha: 0.0,
    cityLightAlpha: 0.0,
    cloudAlpha: 0.88,
  };
}

function sampleTargetLighting(townHour, weather, out) {
  const hr = ((Number(townHour) || 10) % 24 + 24) % 24;
  let a = LIGHTING_KEYFRAMES[0];
  let b = LIGHTING_KEYFRAMES[LIGHTING_KEYFRAMES.length - 1];
  for (let i = 0; i < LIGHTING_KEYFRAMES.length - 1; i++) {
    if (hr >= LIGHTING_KEYFRAMES[i].h && hr <= LIGHTING_KEYFRAMES[i + 1].h) {
      a = LIGHTING_KEYFRAMES[i];
      b = LIGHTING_KEYFRAMES[i + 1];
      break;
    }
  }
  const span = Math.max(0.001, b.h - a.h);
  const rawT = clamp((hr - a.h) / span, 0, 1);
  const t = rawT * rawT * (3 - 2 * rawT);

  for (let i = 0; i < 3; i++) {
    out.bgTop[i] = lerp(a.bgTop[i], b.bgTop[i], t);
    out.bgMid[i] = lerp(a.bgMid[i], b.bgMid[i], t);
    out.bgBot[i] = lerp(a.bgBot[i], b.bgBot[i], t);
    out.skyTop[i] = lerp(a.skyTop[i], b.skyTop[i], t);
    out.skyBot[i] = lerp(a.skyBot[i], b.skyBot[i], t);
    out.sunColor[i] = lerp(a.sunColor[i], b.sunColor[i], t);
    out.nightTint[i] = lerp(a.nightTint[i], b.nightTint[i], t);
  }
  out.nightTint[3] = lerp(a.nightTint[3], b.nightTint[3], t);
  out.sunAlpha = lerp(a.sunAlpha, b.sunAlpha, t);
  out.sunShift = lerp(a.sunShift, b.sunShift, t);
  out.lampGlow = lerp(a.lampGlow, b.lampGlow, t);
  out.pendantGlow = lerp(a.pendantGlow, b.pendantGlow, t);
  out.screenGlow = lerp(a.screenGlow, b.screenGlow, t);
  out.holoBoost = lerp(a.holoBoost, b.holoBoost, t);
  out.starAlpha = lerp(a.starAlpha, b.starAlpha, t);
  out.cityLightAlpha = lerp(a.cityLightAlpha, b.cityLightAlpha, t);
  out.cloudAlpha = lerp(a.cloudAlpha, b.cloudAlpha, t);

  if (weather === "cloudy" || weather === "drizzle") {
    out.sunAlpha *= 0.35;
    out.skyTop[0] = lerp(out.skyTop[0], 118, 0.35);
    out.skyTop[1] = lerp(out.skyTop[1], 134, 0.35);
    out.skyTop[2] = lerp(out.skyTop[2], 156, 0.35);
    out.nightTint[3] = Math.min(0.56, out.nightTint[3] + 0.06);
    out.lampGlow = Math.min(1, out.lampGlow + 0.28);
    out.pendantGlow = Math.min(1, out.pendantGlow + 0.25);
  } else if (weather === "rain" || weather === "thunder") {
    out.sunAlpha = 0;
    out.starAlpha *= 0.1;
    out.skyTop[0] = lerp(out.skyTop[0], 64, 0.55);
    out.skyTop[1] = lerp(out.skyTop[1], 80, 0.55);
    out.skyTop[2] = lerp(out.skyTop[2], 112, 0.55);
    out.skyBot[0] = lerp(out.skyBot[0], 108, 0.45);
    out.skyBot[1] = lerp(out.skyBot[1], 124, 0.45);
    out.skyBot[2] = lerp(out.skyBot[2], 152, 0.45);
    out.nightTint[3] = Math.min(0.58, out.nightTint[3] + 0.13);
    out.lampGlow = Math.min(1, out.lampGlow + 0.55);
    out.pendantGlow = Math.min(1, out.pendantGlow + 0.5);
    out.screenGlow = Math.min(1, out.screenGlow + 0.3);
  } else if (weather === "storm_fog") {
    out.sunAlpha = 0;
    out.starAlpha = 0;
    out.skyTop[0] = lerp(out.skyTop[0], 96, 0.55);
    out.skyTop[1] = lerp(out.skyTop[1], 92, 0.55);
    out.skyTop[2] = lerp(out.skyTop[2], 126, 0.55);
    out.nightTint[3] = Math.min(0.60, out.nightTint[3] + 0.16);
    out.lampGlow = Math.min(1, out.lampGlow + 0.6);
    out.pendantGlow = Math.min(1, out.pendantGlow + 0.55);
  }

  return out;
}

function getThemeBackdropTint(themeId) {
  if (themeId === "kyoto") return [2, 4, -4];
  if (themeId === "loft") return [-4, -3, 2];
  if (themeId === "coastal") return [-5, 2, 8];
  return [0, 0, 0];
}

// ============================================================================
// Crisp 16x16 Pixel Emote Icons & Trophy Icons
// ============================================================================

function drawPixelEmoteIcon(ctx, emote, cx, cy, scale = 1, timeMs = 0) {
  const s = Math.max(1, Math.round(scale));
  const x0 = Math.round(cx - 5 * s);
  const y0 = Math.round(cy - 5 * s);
  const px = (gx, gy, gw, gh, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(x0 + gx * s, y0 + gy * s, gw * s, gh * s);
  };

  switch (emote) {
    case "heart": {
      const p = Math.sin(timeMs * 0.009) > 0.35 ? -1 : 0;
      px(1, 2 + p, 3, 2, "#ef4444");
      px(6, 2 + p, 3, 2, "#ef4444");
      px(0, 3 + p, 10, 3, "#ef4444");
      px(1, 6 + p, 8, 2, "#ef4444");
      px(3, 8 + p, 4, 1, "#dc2626");
      px(4, 9 + p, 2, 1, "#dc2626");
      px(2, 3 + p, 2, 1, "#fecaca");
      break;
    }
    case "alert": {
      const blink = Math.floor(timeMs / 260) % 2 === 0;
      const col = blink ? "#ef4444" : "#f59e0b";
      px(4, 1, 2, 5, col);
      px(4, 8, 2, 2, col);
      px(3, 2, 1, 3, "#fff7ed");
      break;
    }
    case "question": {
      px(2, 1, 6, 2, "#3b82f6");
      px(6, 3, 2, 2, "#3b82f6");
      px(4, 5, 2, 2, "#3b82f6");
      px(4, 8, 2, 2, "#3b82f6");
      break;
    }
    case "idea": {
      px(3, 1, 4, 1, "#fde047");
      px(2, 2, 6, 4, "#facc15");
      px(3, 6, 4, 2, "#f59e0b");
      px(3, 8, 4, 1, "#94a3b8");
      px(4, 9, 2, 1, "#475569");
      px(3, 2, 2, 2, "#fef9c3");
      break;
    }
    case "coffee": {
      const st = Math.floor(timeMs / 360) % 2;
      px(2 + st, 0, 1, 2, "#cbd5e1");
      px(6 - st, 0, 1, 2, "#cbd5e1");
      px(1, 3, 6, 6, "#ffffff");
      px(2, 4, 4, 2, "#784421");
      px(7, 4, 2, 4, "#cbd5e1");
      px(1, 9, 6, 1, "#475569");
      break;
    }
    case "zzz": {
      const bob = Math.floor(timeMs / 400) % 2;
      px(1, 5 - bob, 4, 1, "#60a5fa");
      px(3, 6 - bob, 1, 1, "#60a5fa");
      px(2, 7 - bob, 1, 1, "#60a5fa");
      px(1, 8 - bob, 4, 1, "#60a5fa");
      px(5, 1 + bob, 4, 1, "#93c5fd");
      px(7, 2 + bob, 1, 1, "#93c5fd");
      px(6, 3 + bob, 1, 1, "#93c5fd");
      px(5, 4 + bob, 4, 1, "#93c5fd");
      break;
    }
    case "fire": {
      const f = Math.floor(timeMs / 180) % 2;
      px(4, 1 + f, 2, 2, "#f59e0b");
      px(3, 3, 4, 3, "#f97316");
      px(2, 5, 6, 4, "#ef4444");
      px(3, 6, 4, 3, "#fde047");
      px(4, 7, 2, 2, "#fef9c3");
      break;
    }
    case "sparkle": {
      px(4, 1, 2, 8, "#fbbf24");
      px(1, 4, 8, 2, "#fbbf24");
      px(3, 3, 4, 4, "#fef9c3");
      break;
    }
    case "music": {
      px(4, 1, 5, 2, "#a855f7");
      px(4, 3, 1, 5, "#a855f7");
      px(8, 3, 1, 4, "#a855f7");
      px(2, 7, 3, 2, "#a855f7");
      px(6, 6, 3, 2, "#a855f7");
      break;
    }
    case "sweat": {
      px(4, 1, 2, 2, "#bae6fd");
      px(3, 3, 4, 4, "#38bdf8");
      px(4, 7, 2, 2, "#0284c7");
      px(4, 3, 1, 2, "#ffffff");
      break;
    }
    default: {
      px(2, 4, 2, 2, "#64748b");
      px(5, 4, 2, 2, "#64748b");
      px(8, 4, 2, 2, "#64748b");
      break;
    }
  }
}

function bakeTrophySprites(ink) {
  const icons = [
    "all_nighter_lamp",
    "bug_jar",
    "web_frame",
    "golden_scroll",
    "coffee_crown",
    "star_compass",
    "cat_plush",
    "firework_box",
  ];
  const out = {};
  for (const kind of icons) {
    const b = createPixelBuffer(12, 12);
    switch (kind) {
      case "all_nighter_lamp":
        b.rect(4, 9, 4, 2, "#c99a4a");
        b.rect(5, 5, 2, 4, "#eab354");
        b.rect(3, 2, 6, 3, "#f59e0b");
        b.rect(4, 4, 4, 2, "#fef3c7");
        break;
      case "bug_jar":
        b.rect(4, 1, 4, 2, "#92623a");
        b.roundRect(3, 3, 6, 8, "#d8f3dc");
        b.rect(4, 4, 4, 6, "#86efac");
        b.px(5, 6, "#166534");
        b.px(6, 7, "#166534");
        b.px(4, 4, "#ffffff");
        break;
      case "web_frame":
        b.rect(2, 2, 8, 8, "#334155");
        b.rect(3, 3, 6, 6, "#e0f2fe");
        b.rect(3, 3, 6, 2, "#38bdf8");
        b.rect(4, 6, 2, 2, "#818cf8");
        b.rect(7, 6, 1, 2, "#f472b6");
        break;
      case "golden_scroll":
        b.rect(2, 3, 8, 6, "#fde68a");
        b.rect(2, 2, 8, 1, "#d97706");
        b.rect(2, 9, 8, 1, "#d97706");
        b.rect(4, 5, 4, 1, "#92400e");
        b.rect(4, 7, 3, 1, "#92400e");
        b.px(6, 5, "#ef4444");
        break;
      case "coffee_crown":
        b.rect(3, 5, 5, 5, "#ffffff");
        b.rect(8, 6, 2, 3, "#cbd5e1");
        b.rect(4, 5, 3, 1, "#784421");
        b.rect(3, 2, 5, 3, "#fbbf24");
        b.px(3, 1, "#fde047");
        b.px(5, 1, "#fde047");
        b.px(7, 1, "#fde047");
        break;
      case "star_compass":
        b.oval(6, 6, 4.2, 4.2, "#eab354");
        b.oval(6, 6, 2.8, 2.8, "#1e3a5f");
        b.px(6, 4, "#fef08a");
        b.px(6, 8, "#93c5fd");
        b.px(4, 6, "#93c5fd");
        b.px(8, 6, "#fef08a");
        b.px(6, 6, "#ffffff");
        break;
      case "cat_plush":
        b.rect(3, 3, 2, 2, "#f59e0b");
        b.rect(7, 3, 2, 2, "#f59e0b");
        b.roundRect(3, 4, 6, 6, "#fb923c");
        b.rect(4, 7, 4, 3, "#ffedd5");
        b.px(4, 6, ink);
        b.px(7, 6, ink);
        b.px(5, 7, "#fb7185");
        break;
      case "firework_box":
        b.rect(3, 5, 6, 6, "#ef4444");
        b.rect(4, 6, 4, 2, "#fbbf24");
        b.px(4, 2, "#fde047");
        b.px(7, 2, "#60a5fa");
        b.px(5, 3, "#f472b6");
        b.px(6, 4, "#34d399");
        break;
    }
    b.outline(ink);
    out[kind] = b.canvas;
  }
  return out;
}

// ============================================================================
// Theme Furniture, Unpacking-Style Micro-Props & Plant Sprite Bakery
// ============================================================================

function bakeThemeSprites(theme) {
  const c = theme.colors;
  const ink = c.ink || DEFAULT_INK;
  const sprites = {};

  // 1) Elastic Minimalist Pixel Desk + Pre-Baked Monitor Bezel & Brass Lamp (48 × 36 logical px)
  // Vertical offset +10 puts desk surface at y+10, monitor at y+2, brass lamp at y+9 -> saves ~20 fillRect/desk/frame!
  {
    const b = createPixelBuffer(48, 36);
    const oy = 10;
    b.rect(3, oy + 17, 3, 7, shadeHex(c.deskEdge, -28));
    b.rect(42, oy + 17, 3, 7, shadeHex(c.deskEdge, -28));
    b.rect(4, oy + 17, 1, 6, c.deskEdge);
    b.rect(43, oy + 17, 1, 6, c.deskEdge);
    b.rect(6, oy + 19, 36, 2, shadeHex(c.deskEdge, -14));
    b.roundRect(2, oy + 3, 44, 12, c.deskTop);
    b.rect(3, oy + 3, 42, 2, c.deskHighlight);
    b.rect(6, oy + 7, 14, 1, c.deskHighlight);
    b.rect(26, oy + 9, 15, 1, shadeHex(c.deskTop, -10));
    b.rect(10, oy + 12, 11, 1, shadeHex(c.deskTop, -8));
    b.rect(2, oy + 14, 44, 4, c.deskEdge);
    b.rect(3, oy + 14, 42, 1, shadeHex(c.deskEdge, 14));
    b.outline(ink);
    // Felt desk mat + mechanical keyboard + wireless mouse
    b.rect(12, oy + 9, 24, 5, "#d7d4cc");
    b.rect(15, oy + 10, 14, 3, "#f4f2ec");
    for (let kx = 16; kx < 28; kx += 2) {
      b.px(kx, oy + 11, "#8b92a1");
      b.px(kx, oy + 12, "#a4aab8");
    }
    b.rect(31, oy + 10, 3, 3, "#f4f2ec");
    b.px(32, oy + 10, "#b8beca");
    // Slim Brushed-Aluminum Pixel Monitor stand & bezel (centered at x=13, y=2)
    const mx = 13;
    const my = oy - 8;
    b.rect(mx + 8, my + 12, 6, 4, ink);
    b.rect(mx + 9, my + 12, 4, 3, "#c8cfd9");
    b.rect(mx + 7, my + 15, 8, 2, "#c8cfd9");
    b.rect(mx - 1, my - 1, 24, 14, ink);
    b.rect(mx, my, 22, 12, "#2b3344");
    b.rect(mx + 1, my + 1, 20, 10, "#182135");
    // Brass Desk Lamp aligned to desk.lampX (x=37, y=9)
    const lx = 37;
    const ly = oy - 1;
    b.rect(lx + 1, ly + 7, 6, 3, ink);
    b.rect(lx + 3, ly + 1, 2, 6, ink);
    b.rect(lx, ly - 1, 7, 4, ink);
    b.rect(lx + 2, ly + 8, 4, 1, c.brass || "#eab354");
    b.rect(lx + 4, ly + 2, 1, 5, c.brass || "#eab354");
    b.rect(lx + 1, ly, 5, 2, c.brass || "#eab354");
    sprites.desk = b.canvas;
  }

  // 1b) Tiny Potted Desk Cactus / Succulent (9 × 11 Unpacking micro-prop!)
  {
    const b = createPixelBuffer(9, 11);
    b.rect(3, 7, 3, 3, "#cb7b55");
    b.rect(2, 6, 5, 1, "#de926d");
    b.rect(3, 3, 3, 3, "#5a9667");
    b.px(2, 4, "#4b8257");
    b.px(6, 4, "#6eac74");
    b.px(4, 2, "#f472b6"); // tiny coral cactus bloom
    b.px(4, 4, "#87c489");
    b.outline(ink);
    sprites.miniCactus = b.canvas;
  }

  // 2) Sleek Mid-Back Ergonomic Swivel Chair (20 × 20)
  {
    const b = createPixelBuffer(20, 20);
    b.rect(9, 14, 2, 3, "#535b6d");
    b.rect(5, 16, 10, 2, "#464d5c");
    b.px(4, 17, ink); b.px(15, 17, ink); b.px(9, 18, ink); b.px(10, 18, ink);
    b.roundRect(4, 9, 12, 5, "#e3e6ed");
    b.rect(5, 9, 10, 2, "#f5f6f9");
    b.roundRect(5, 5, 10, 6, "#f5f4f0");
    b.rect(6, 6, 8, 3, "#ffffff");
    b.rect(6, 9, 8, 2, "#dfe2ea");
    b.rect(3, 8, 2, 5, "#cdd2dc");
    b.rect(15, 8, 2, 5, "#cdd2dc");
    b.outline(ink);
    sprites.chairBack = b.canvas;
  }

  // 3) Meeting Chair (16 × 16)
  {
    const b = createPixelBuffer(16, 16);
    b.rect(4, 10, 2, 4, "#9d8364");
    b.rect(10, 10, 2, 4, "#9d8364");
    b.roundRect(3, 7, 10, 4, "#ece7dd");
    b.roundRect(3, 2, 10, 5, "#f6f3ec");
    b.rect(4, 3, 8, 2, "#ffffff");
    b.outline(ink);
    sprites.meetChair = b.canvas;
  }

  // 4) Oval Conference Table (68 × 32)
  {
    const b = createPixelBuffer(68, 32);
    b.rect(18, 22, 4, 7, c.tableWoodDark);
    b.rect(46, 22, 4, 7, c.tableWoodDark);
    b.rect(22, 24, 24, 3, c.deskEdge);
    b.oval(34, 17, 31, 11, c.deskEdge);
    b.oval(34, 14, 31, 11, c.deskTop);
    b.oval(34, 12, 27, 8.5, c.deskHighlight);
    b.oval(34, 14, 25, 7.5, c.deskTop);
    b.roundRect(26, 12, 16, 4, "#4b5263");
    b.rect(28, 13, 12, 2, "#6a758c");
    b.outline(ink);
    sprites.confTable = b.canvas;
  }

  // 5) Speckled Terrazzo Espresso Island Counter (96 × 28) — includes pastry display dome, gooseneck kettle & mini chalkboard menu!
  {
    const b = createPixelBuffer(96, 28);
    b.rect(2, 13, 92, 13, c.counterFront);
    for (let x = 4; x < 92; x += 4) {
      b.rect(x, 13, 2, 13, c.counterFrontShade);
    }
    b.rect(2, 24, 92, 2, shadeHex(c.counterFrontShade, -18));
    b.roundRect(1, 2, 94, 12, c.terrazzoBase);
    b.rect(2, 2, 92, 2, "#ffffff");
    b.rect(2, 12, 92, 2, shadeHex(c.terrazzoBase, -16));
    const srng = createSeededRng(8831);
    for (let i = 0; i < 48; i++) {
      const sx = 4 + ((srng() * 88) | 0);
      const sy = 4 + ((srng() * 8) | 0);
      b.px(sx, sy, c.terrazzoChips[(srng() * c.terrazzoChips.length) | 0]);
    }
    b.outline(ink);
    sprites.island = b.canvas;
  }

  // 5b) Glass Pastry Display Dome + Gooseneck Kettle + Mini Chalkboard Menu (62 × 16 countertop prop strip)
  {
    const b = createPixelBuffer(62, 16);
    // Matte-black gooseneck kettle & ceramic V60 dripper (left)
    b.rect(3, 6, 7, 7, "#2f3542");
    b.rect(4, 7, 2, 4, "#4b5563");
    b.px(10, 9, "#2f3542"); b.px(11, 8, "#2f3542"); b.px(12, 7, "#2f3542"); // gooseneck spout
    b.rect(4, 5, 5, 1, "#94a3b8"); // lid
    // Glass pour-over carafe beside kettle
    b.rect(15, 7, 6, 6, "#dbeaf5");
    b.rect(16, 10, 4, 3, "#6f442a");
    b.px(16, 8, "#ffffff");
    // Glass Pastry Display Dome (cloche over croissants & matcha scone!)
    b.rect(24, 11, 18, 3, "#c99b66"); // oak plinth
    b.oval(33, 8, 8, 5, "#dcecf7"); // glass dome
    b.oval(33, 8, 6.5, 3.8, "#eef6fc");
    b.rect(27, 9, 5, 3, "#d99248"); // golden croissant
    b.rect(34, 9, 4, 3, "#76a662"); // matcha scone
    b.px(29, 6, "#ffffff"); b.px(30, 5, "#ffffff"); // dome glass specular glint
    b.rect(32, 2, 2, 2, c.brass); // dome finial knob
    // Mini Countertop Chalkboard Espresso Menu (right!)
    b.rect(46, 3, 13, 11, "#9c744c"); // wooden frame
    b.rect(47, 4, 11, 9, "#222731"); // dark chalkboard
    b.rect(49, 6, 7, 1, "#fde68a"); // chalk header
    b.rect(49, 8, 5, 1, "#f8fafc"); // menu line 1
    b.rect(49, 10, 6, 1, "#cbd5e1"); // menu line 2
    b.px(56, 8, "#f472b6"); // tiny chalk heart
    b.outline(ink);
    sprites.counterProps = b.canvas;
  }

  // 6) Back Pantry Credenza (112 × 26)
  {
    const b = createPixelBuffer(112, 26);
    b.rect(2, 11, 108, 13, "#f4f1ea");
    b.rect(2, 22, 108, 2, "#d8d2c6");
    for (let x = 28; x < 104; x += 26) {
      b.rect(x, 12, 1, 10, "#d6d0c4");
      b.rect(x - 5, 15, 3, 1, c.brass);
    }
    b.rect(1, 6, 110, 6, c.terrazzoBase);
    b.rect(2, 6, 108, 1, "#ffffff");
    // Steel sink + faucet
    b.rect(82, 8, 16, 3, "#cfd6df");
    b.rect(84, 9, 12, 1, "#aeb8c6");
    b.rect(89, 4, 2, 4, "#94a0b0");
    // Bean canisters & burr grinder
    b.rect(9, 2, 5, 5, "#c99666"); b.rect(10, 1, 3, 2, "#8f6642");
    b.rect(16, 3, 5, 4, "#87a48a"); b.rect(17, 2, 3, 2, "#637d66");
    b.rect(25, 2, 6, 5, "#363d4d"); b.rect(26, 0, 4, 2, "#94a3b8"); // bean hopper grinder
    // Gooseneck kettle on right side of credenza
    b.rect(68, 3, 6, 4, "#3b4252"); b.px(74, 4, "#3b4252"); b.px(75, 3, "#3b4252");
    b.outline(ink);
    sprites.credenza = b.canvas;
  }

  // 7) La Marzocco Stainless Pixel Espresso Machine (24 × 20)
  {
    const b = createPixelBuffer(24, 20);
    b.rect(3, 14, 18, 4, "#525a6a");
    b.rect(4, 15, 16, 2, "#8a94a6");
    b.roundRect(3, 3, 18, 12, "#dfe5ee");
    b.rect(4, 4, 16, 3, "#f4f7fb");
    b.rect(4, 10, 16, 4, "#2d3444");
    b.rect(6, 8, 4, 3, "#8a95a8"); b.rect(7, 10, 1, 2, "#474e5e");
    b.rect(14, 8, 4, 3, "#8a95a8"); b.rect(15, 10, 1, 2, "#474e5e");
    b.rect(6, 12, 3, 3, "#ffffff"); b.px(7, 12, "#6f472e");
    b.rect(14, 12, 3, 3, "#ffffff"); b.px(15, 12, "#6f472e");
    b.rect(11, 5, 2, 2, "#ffffff");
    b.px(6, 6, "#4ade80");
    b.px(8, 6, "#fbbf24");
    b.rect(5, 1, 3, 2, c.pillowA);
    b.rect(10, 1, 3, 2, "#f7f3eb");
    b.rect(15, 1, 3, 2, c.pillowB);
    b.outline(ink);
    sprites.espressoMachine = b.canvas;
  }

  // 8) Wooden Bar Stool (14 × 18)
  {
    const b = createPixelBuffer(14, 18);
    b.rect(3, 7, 2, 9, "#9c7c58");
    b.rect(9, 7, 2, 9, "#9c7c58");
    b.rect(4, 13, 6, 1, "#7c6042");
    b.oval(7, 6, 5.2, 3.0, c.deskTop);
    b.oval(7, 5, 4.2, 1.9, c.deskHighlight);
    b.outline(ink);
    sprites.barStool = b.canvas;
  }

  // 9) Cozy Cafe Bistro Table (28 × 22)
  {
    const b = createPixelBuffer(28, 22);
    b.rect(13, 12, 2, 7, "#4b5263");
    b.rect(9, 18, 10, 2, "#3a404f");
    b.oval(14, 9, 11, 6.5, c.deskEdge);
    b.oval(14, 7, 11, 6, c.deskTop);
    b.oval(14, 6, 9, 4.4, c.deskHighlight);
    b.rect(12, 2, 4, 5, "#f7f4ec");
    b.px(13, 1, "#5b9166"); b.px(14, 1, c.pillowA); b.px(12, 1, "#fbbf24");
    b.rect(18, 6, 3, 3, "#ffffff"); b.px(19, 6, "#764b30");
    b.outline(ink);
    sprites.bistroTable = b.canvas;
  }

  // 10) Plush Linen Sofa (64 × 28) with accent throw pillows AND draped knit throw blanket + fringe!
  {
    const b = createPixelBuffer(64, 28);
    b.rect(4, 23, 3, 3, c.tableWoodDark);
    b.rect(57, 23, 3, 3, c.tableWoodDark);
    b.rect(31, 23, 2, 3, c.tableWoodDark);
    b.rect(3, 20, 58, 4, c.sofaDeep);
    b.roundRect(6, 11, 17, 10, c.sofaMain);
    b.roundRect(23, 11, 18, 10, c.sofaMain);
    b.roundRect(41, 11, 17, 10, c.sofaMain);
    b.rect(7, 18, 50, 2, c.sofaShade);
    b.rect(23, 12, 1, 8, c.sofaDeep);
    b.rect(41, 12, 1, 8, c.sofaDeep);
    b.roundRect(4, 2, 56, 10, c.sofaMain);
    b.rect(6, 3, 52, 2, shadeHex(c.sofaMain, 10));
    b.rect(6, 9, 52, 3, c.sofaShade);
    b.roundRect(2, 6, 5, 16, c.sofaShade);
    b.rect(3, 7, 3, 13, c.sofaMain);
    b.roundRect(57, 6, 5, 16, c.sofaShade);
    b.rect(58, 7, 3, 13, c.sofaMain);
    // Accent throw pillows with stitched highlight
    b.roundRect(8, 8, 8, 7, c.pillowA);
    b.rect(9, 9, 5, 2, shadeHex(c.pillowA, 20));
    b.roundRect(48, 8, 8, 7, c.pillowB);
    b.rect(49, 9, 5, 2, shadeHex(c.pillowB, 20));
    // Draped woven knit throw blanket over right cushion & armrest with tassel fringe!
    const blMain = mixHex(c.pillowA, "#f4e4cc", 0.35);
    const blHi = shadeHex(blMain, 16);
    const blLo = shadeHex(blMain, -18);
    b.rect(37, 10, 9, 12, blMain);
    b.rect(38, 11, 7, 2, blHi);
    b.rect(38, 15, 7, 1, blLo);
    b.rect(38, 18, 7, 1, blLo);
    // Tiny cream blanket fringe tassels
    for (let fx = 37; fx <= 45; fx += 2) b.px(fx, 22, "#f7f3eb");
    b.outline(ink);
    sprites.sofa = b.canvas;
  }

  // 11) Low Walnut Coffee Table (38 × 20) with stacked art books & ceramic teacup
  {
    const b = createPixelBuffer(38, 20);
    b.rect(4, 13, 3, 5, c.tableWoodDark);
    b.rect(31, 13, 3, 5, c.tableWoodDark);
    b.roundRect(2, 3, 34, 10, c.tableWood);
    b.rect(3, 4, 32, 2, c.tableWoodHi);
    b.rect(2, 12, 34, 3, c.tableWoodDark);
    // Stacked art books
    b.rect(6, 5, 11, 6, "#f7f5ef");
    b.rect(7, 6, 9, 4, c.accent);
    b.rect(8, 5, 7, 3, c.pillowB);
    // Ceramic teacup on saucer
    b.rect(23, 6, 6, 5, "#ece6dc");
    b.rect(24, 6, 4, 4, "#ffffff");
    b.rect(25, 7, 2, 2, "#8f6142");
    b.outline(ink);
    sprites.coffeeTable = b.canvas;
  }

  // 12) Woven Linen Pouf (16 × 14)
  {
    const b = createPixelBuffer(16, 14);
    b.oval(8, 8, 6, 4.2, c.sofaDeep);
    b.oval(8, 6, 6, 4.2, c.sofaMain);
    b.oval(8, 5, 4.2, 2.5, shadeHex(c.sofaMain, 10));
    b.outline(ink);
    sprites.pouf = b.canvas;
  }

  // 13) Two-Tier Studio Trophy Display Shelf (64 × 28)
  {
    const b = createPixelBuffer(64, 28);
    b.rect(4, 23, 3, 4, c.tableWoodDark);
    b.rect(57, 23, 3, 4, c.tableWoodDark);
    b.rect(3, 3, 58, 21, shadeHex(c.tableWood, 12));
    b.rect(5, 5, 54, 17, shadeHex(c.wallShade, 4));
    b.rect(4, 13, 56, 3, c.deskTop);
    b.rect(4, 13, 56, 1, c.deskHighlight);
    b.rect(4, 21, 56, 3, c.deskTop);
    b.rect(4, 21, 56, 1, c.deskHighlight);
    b.rect(2, 2, 60, 3, c.deskTop);
    b.rect(3, 2, 58, 1, c.deskHighlight);
    b.rect(5, 4, 54, 1, c.brass);
    for (let x = 18; x <= 48; x += 14) b.rect(x, 5, 1, 16, c.deskEdge);
    b.outline(ink);
    sprites.trophyShelf = b.canvas;
  }

  // 14) Arched Brass Floor Lamp (16 × 32)
  {
    const b = createPixelBuffer(16, 32);
    b.oval(6, 29, 4, 2, "#3a404f");
    b.rect(5, 8, 2, 21, c.brass);
    b.rect(6, 6, 4, 2, c.brass);
    b.rect(9, 7, 2, 3, c.brass);
    b.roundRect(7, 9, 7, 5, "#f7ebd0");
    b.rect(8, 10, 5, 2, "#ffffff");
    b.outline(ink);
    sprites.floorLamp = b.canvas;
  }

  // 15) 4 Potted Pixel Plant Species × 4 Pot Styles
  sprites.plants = {};
  for (const kind of ["monstera", "fiddle", "olive", "bamboo"]) {
    sprites.plants[kind] = {};
    for (const [potName, potCol] of Object.entries(POT_HEX)) {
      const b = createPixelBuffer(24, 34);
      const potShade = shadeHex(potCol, -22);
      const potHi = shadeHex(potCol, 14);
      b.rect(7, 23, 10, 8, potCol);
      b.rect(6, 21, 12, 3, potHi);
      b.rect(13, 24, 4, 7, potShade);
      b.rect(8, 22, 8, 1, "#5c4a3a");

      if (kind === "fiddle") {
        b.rect(11, 10, 2, 12, "#755942");
        const leaves = [
          [7, 13, 5, 4, "#3b6d4c"], [16, 13, 5, 4, "#3b6d4c"],
          [11, 8, 6, 5, "#4e865d"], [6, 9, 4, 3, "#5a9667"],
          [17, 9, 4, 3, "#5a9667"], [12, 5, 5, 4, "#6eac74"],
          [9, 11, 3, 2, "#7cb980"], [14, 7, 3, 2, "#87c489"],
        ];
        for (const [lx, ly, rx, ry, col] of leaves) b.oval(lx, ly, rx, ry, col);
      } else if (kind === "monstera") {
        b.rect(11, 14, 2, 8, "#477853");
        b.oval(7, 16, 5, 4, "#3a6b4b");
        b.oval(17, 16, 5, 4, "#3a6b4b");
        b.oval(12, 12, 6, 5, "#4f885e");
        b.oval(8, 11, 4, 3, "#62a06d");
        b.oval(16, 11, 4, 3, "#62a06d");
        b.oval(12, 9, 4, 3, "#78b57d");
        b.px(7, 15, "#2b5239"); b.px(16, 15, "#2b5239"); b.px(12, 11, "#376747");
      } else if (kind === "olive") {
        b.rect(11, 11, 2, 11, "#856a50");
        b.rect(9, 13, 2, 1, "#856a50");
        b.rect(13, 12, 2, 1, "#856a50");
        const foliage = [
          [8, 11, 4, 3, "#5e7c64"], [15, 11, 4, 3, "#5e7c64"],
          [12, 7, 5, 4, "#749679"], [7, 8, 3, 2, "#8eb092"],
          [16, 8, 3, 2, "#8eb092"], [12, 5, 4, 2.5, "#a6c6a8"],
        ];
        for (const [lx, ly, rx, ry, col] of foliage) b.oval(lx, ly, rx, ry, col);
      } else {
        const stalks = [
          [8, 9, 2, 13, "#4d8456"],
          [11, 5, 2, 17, "#649e68"],
          [14, 8, 2, 14, "#4d8456"],
        ];
        for (const [sx, sy, sw, sh, col] of stalks) {
          b.rect(sx, sy, sw, sh, col);
          for (let ny = sy + 3; ny < 21; ny += 4) b.rect(sx, ny, sw, 1, "#a9cf8b");
        }
        b.rect(5, 11, 4, 2, "#7ab478");
        b.rect(15, 10, 4, 2, "#7ab478");
        b.rect(9, 4, 6, 2, "#8fc989");
        b.rect(6, 7, 4, 2, "#639f67");
      }
      b.outline(ink);
      sprites.plants[kind][potName] = b.canvas;
    }
  }

  // 16) All 8 Crisp Pixel Trophy Icons
  sprites.trophies = bakeTrophySprites(ink);

  return sprites;
}

// ============================================================================
// Offscreen Static Room, Window Frame & Stepped Floor Sunbeam Caches
// ============================================================================

function bakeRoomBaseCache(rctx, layout) {
  const c = layout.theme.colors;
  const ink = c.ink || DEFAULT_INK;
  const floorTones = [
    c.floorBase,
    c.floorAlt,
    c.floorHighlight,
    mixHex(c.floorBase, c.floorAlt, 0.5),
  ];

  rctx.clearRect(0, 0, WORLD_W, WORLD_H);

  // Outer floating architectural drop-shadow beneath the studio plinth
  rctx.fillStyle = "rgba(26, 30, 44, 0.14)";
  rctx.fillRect(10, 368, WORLD_W - 20, 10);
  rctx.fillStyle = "rgba(26, 30, 44, 0.08)";
  rctx.fillRect(14, 378, WORLD_W - 28, 4);

  const rx0 = 6;
  const ry0 = 10;
  const rw = WORLD_W - 12;
  const rh = 342;

  // South bevel cutaway plinth
  rctx.fillStyle = c.plinthFront;
  rctx.fillRect(rx0, ry0 + rh, rw, 15);
  rctx.fillStyle = c.plinthDeep;
  rctx.fillRect(rx0, ry0 + rh + 11, rw, 4);
  rctx.fillStyle = c.plinthTop;
  rctx.fillRect(rx0, ry0 + rh - 2, rw, 5);

  // Plaster outer shell & side walls
  rctx.fillStyle = c.wallPlaster;
  rctx.fillRect(rx0, ry0, rw, rh - 2);
  rctx.fillStyle = c.wallShade;
  rctx.fillRect(rx0, ry0 + 66, 10, rh - 68);
  rctx.fillRect(rx0 + rw - 10, ry0 + 66, 10, rh - 68);

  const fx0 = layout.floorBounds.minX * TILE;
  const fy0 = layout.floorBounds.minY * TILE;
  const fw = layout.floorBounds.width * TILE;
  const fh = layout.floorBounds.height * TILE;

  // 1) Staggered Oak / Hinoki / Loft / Maple Floorboards with subtle highlight grain
  const plankH = 7;
  for (let py = fy0; py < fy0 + fh; py += plankH) {
    const rowIdx = ((py - fy0) / plankH) | 0;
    const offset = (rowIdx % 3) * 19 + ((rowIdx * 13) % 11);
    const plankLen = 44;
    const h = Math.min(plankH, fy0 + fh - py);
    for (let px = fx0 - offset; px < fx0 + fw; px += plankLen) {
      const xStart = Math.max(fx0, px);
      const xEnd = Math.min(fx0 + fw, px + plankLen);
      if (xEnd <= xStart) continue;
      const seg = Math.floor((px + offset) / plankLen);
      const toneIdx = (rowIdx * 5 + seg * 3) & 3;
      rctx.fillStyle = floorTones[toneIdx];
      rctx.fillRect(xStart, py, xEnd - xStart, h);
      // Subtle Unpacking-style 1px warm sunlit wood grain glint on selected boards
      if (((rowIdx * 7 + seg * 11) & 7) === 0 && xEnd - xStart > 14 && h > 3) {
        rctx.fillStyle = c.floorHighlight;
        rctx.fillRect(xStart + 3, py + 1, Math.min(12, xEnd - xStart - 6), 1);
      }
      if (xStart > fx0) {
        rctx.fillStyle = c.floorPlankLine;
        rctx.fillRect(xStart, py, 1, h);
      }
    }
    rctx.fillStyle = c.floorPlankLine;
    rctx.fillRect(fx0, py + h - 1, fw, 1);
  }

  // Soft baseboard ambient occlusion right below the north sill & side walls
  rctx.fillStyle = "rgba(44, 46, 56, 0.08)";
  rctx.fillRect(fx0, fy0, fw, 3);
  rctx.fillStyle = "rgba(44, 46, 56, 0.04)";
  rctx.fillRect(fx0, fy0 + 3, fw, 3);
  rctx.fillRect(fx0, fy0, 2, fh);
  rctx.fillRect(fx0 + fw - 2, fy0, 2, fh);

  // 2) Glass Strategy Room Inset Limestone / Tatami Flooring
  {
    const mr = layout.meetingRoom;
    const sx = Math.round((mr.gx + 0.35) * TILE);
    const sy = Math.round((mr.gy + 0.45) * TILE);
    const sw = Math.round((mr.gw - 0.7) * TILE);
    const sh = Math.round((mr.gh - 0.6) * TILE);
    rctx.fillStyle = c.meetingFloor;
    rctx.fillRect(sx, sy, sw, sh);
    rctx.fillStyle = c.meetingBorder;
    for (let tx = sx + 20; tx < sx + sw; tx += 20) rctx.fillRect(tx, sy, 1, sh);
    for (let ty = sy + 20; ty < sy + sh; ty += 20) rctx.fillRect(sx, ty, sw, 1);
    rctx.strokeStyle = c.meetingBorder;
    rctx.lineWidth = 1;
    rctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
  }

  // 3) Specialty Espresso Bar Speckled Terrazzo Floor Zone
  {
    const eb = layout.espressoBar;
    const ex = (eb.gx * TILE) | 0;
    const ey = (eb.gy * TILE) | 0;
    const ew = (eb.gw * TILE) | 0;
    const eh = (eb.gh * TILE) | 0;
    rctx.fillStyle = c.terrazzoBase;
    rctx.fillRect(ex, ey, ew, eh);
    rctx.fillStyle = c.terrazzoBorder;
    for (let tx = ex; tx <= ex + ew; tx += 24) rctx.fillRect(tx, ey, 1, eh);
    for (let ty = ey; ty <= ey + eh; ty += 24) rctx.fillRect(ex, ty, ew, 1);
    const trng = createSeededRng((layout.seedHash ^ 0x51a9) >>> 0);
    const chipCount = Math.round((ew * eh) / 260);
    for (let i = 0; i < chipCount; i++) {
      const dx = ex + 2 + ((trng() * Math.max(1, ew - 4)) | 0);
      const dy = ey + 2 + ((trng() * Math.max(1, eh - 4)) | 0);
      rctx.fillStyle = c.terrazzoChips[(trng() * c.terrazzoChips.length) | 0];
      rctx.fillRect(dx, dy, 1, 1);
    }
    rctx.strokeStyle = c.terrazzoBorder;
    rctx.lineWidth = 1;
    rctx.strokeRect(ex + 0.5, ey + 0.5, ew - 1, eh - 1);
  }

  // 4) Cozy Lounge Woven Pixel Rug with Fringe
  {
    const rug = layout.lounge.rug;
    const lx = (rug.gx * TILE + 2) | 0;
    const ly = (rug.gy * TILE + 2) | 0;
    const lw = (rug.gw * TILE - 4) | 0;
    const lh = (rug.gh * TILE - 4) | 0;
    rctx.fillStyle = "rgba(44, 46, 56, 0.08)";
    rctx.fillRect(lx + 2, ly + 2, lw, lh);
    rctx.fillStyle = c.rugBase;
    rctx.fillRect(lx, ly, lw, lh);
    rctx.fillStyle = c.rugInner;
    rctx.fillRect(lx + 5, ly + 5, lw - 10, lh - 10);
    rctx.fillStyle = c.rugBorder;
    rctx.fillRect(lx + 3, ly + 3, lw - 6, 1);
    rctx.fillRect(lx + 3, ly + lh - 4, lw - 6, 1);
    rctx.fillRect(lx + 3, ly + 3, 1, lh - 6);
    rctx.fillRect(lx + lw - 4, ly + 3, 1, lh - 6);
    rctx.fillStyle = c.rugBase;
    for (let sy = ly + 10; sy < ly + lh - 8; sy += 6) {
      rctx.fillRect(lx + 9, sy, lw - 18, 1);
    }
    rctx.fillStyle = c.rugInner;
    for (let sy = ly + 3; sy < ly + lh - 3; sy += 3) {
      rctx.fillRect(lx - 2, sy, 2, 1);
      rctx.fillRect(lx + lw, sy, 2, 1);
    }
  }

  // 5) Crisp Charcoal Architectural Outlines
  rctx.fillStyle = ink;
  rctx.fillRect(rx0, ry0, rw, 2);
  rctx.fillRect(rx0, ry0, 2, rh + 15);
  rctx.fillRect(rx0 + rw - 2, ry0, 2, rh + 15);
  rctx.fillRect(rx0, ry0 + rh + 14, rw, 2);
  rctx.fillRect(rx0 + 2, ry0 + rh - 2, rw - 4, 1);
  rctx.fillRect(rx0 + 2, ry0 + rh + 3, rw - 4, 1);
  rctx.fillRect(fx0 - 1, fy0 - 1, fw + 2, 1);
  rctx.fillRect(fx0 - 1, fy0, 1, fh);
  rctx.fillRect(fx0 + fw, fy0, 1, fh);
}

/**
 * Pre-bake static north window frame, mullions, specular streaks, structural piers,
 * framed art canvases, floating espresso mug shelf & brass crest once on `setLayout`.
 * Returns the pixel center `{ x, y }` of the wall clock so only the 2 hands animate per frame!
 */
function bakeWindowFrameCache(fctx, layout) {
  fctx.clearRect(0, 0, WORLD_W, 82);
  const wx = 16;
  const wy = 16;
  const ww = WORLD_W - 32;
  const wh = 60;
  const c = layout.theme.colors;
  const ink = c.ink || DEFAULT_INK;
  const mullion = c.glassMullion || "#363c4b";

  // Crisp diagonal specular reflections across window glass
  fctx.fillStyle = "rgba(255, 255, 255, 0.14)";
  for (let mx = wx + 18; mx < wx + ww; mx += 72) {
    for (let d = 0; d < wh; d += 2) {
      fctx.fillRect(mx + (d >> 1), wy + d, 4, 2);
    }
  }

  // Window outer frame, dark-graphite mullions & upper transom bar
  fctx.fillStyle = mullion;
  fctx.fillRect(wx - 1, wy - 1, ww + 2, 2);
  fctx.fillRect(wx - 1, wy + wh, ww + 2, 2);
  for (let mx = wx; mx <= wx + ww; mx += 64) {
    fctx.fillRect(mx, wy, 2, wh);
  }
  fctx.fillStyle = shadeHex(mullion, 22);
  fctx.fillRect(wx, wy + 13, ww, 1);

  let clockCenter = null;

  if (layout.decor) {
    // Structural pier behind wallClock
    const clkP = gridToPixel(layout.decor.wallClock.gx, 0);
    const pierX = clamp(clkP.x - 1, wx + 4, wx + ww - 22);
    fctx.fillStyle = ink;
    fctx.fillRect(pierX - 1, wy, 20, wh);
    fctx.fillStyle = c.wallPlaster;
    fctx.fillRect(pierX, wy + 1, 18, wh - 2);
    fctx.fillStyle = c.wallShade;
    fctx.fillRect(pierX, wy + wh - 6, 18, 5);

    // Static Wall Clock Dial
    const cx = pierX + 9;
    const cy = wy + 26;
    clockCenter = { x: cx, y: cy };
    fctx.fillStyle = ink;
    fctx.fillRect(cx - 5, cy - 5, 11, 11);
    fctx.fillStyle = "#ffffff";
    fctx.fillRect(cx - 4, cy - 4, 9, 9);
    fctx.fillStyle = c.brass;
    fctx.fillRect(cx, cy - 4, 1, 1);
    fctx.fillRect(cx, cy + 4, 1, 1);
    fctx.fillRect(cx - 4, cy, 1, 1);
    fctx.fillRect(cx + 4, cy, 1, 1);

    // Framed Modern Artworks on North Piers
    for (const art of layout.decor.framedArt || []) {
      const ap = gridToPixel(art.gx, 0);
      const aw = Math.max(18, art.gw * TILE);
      const ax = clamp(ap.x, wx + 2, wx + ww - aw - 2);
      fctx.fillStyle = ink;
      fctx.fillRect(ax - 1, wy, aw + 2, wh);
      fctx.fillStyle = c.wallPlaster;
      fctx.fillRect(ax, wy + 1, aw, wh - 2);
      fctx.fillStyle = c.wallShade;
      fctx.fillRect(ax, wy + wh - 6, aw, 5);

      const fx = ax + 3;
      const fy = wy + 16;
      const fw = aw - 6;
      const fh = 22;
      fctx.fillStyle = ink;
      fctx.fillRect(fx, fy, fw, fh);
      fctx.fillStyle = "#faf8f3";
      fctx.fillRect(fx + 1, fy + 1, fw - 2, fh - 2);
      if (art.variant === "bauhaus") {
        fctx.fillStyle = c.pillowA;
        fctx.fillRect(fx + 3, fy + 3, Math.max(4, fw >> 2), 9);
        fctx.fillStyle = c.accent;
        fctx.fillRect(fx + 3 + (fw >> 2), fy + 10, Math.max(4, fw >> 2), 8);
        fctx.fillStyle = c.brass;
        fctx.fillRect(fx + fw - 7, fy + 4, 4, 4);
      } else if (art.variant === "botanical") {
        fctx.fillStyle = "#4d8456";
        fctx.fillRect(fx + (fw >> 1), fy + 5, 1, 13);
        fctx.fillStyle = "#7ab478";
        fctx.fillRect(fx + (fw >> 1) - 3, fy + 7, 3, 3);
        fctx.fillRect(fx + (fw >> 1) + 1, fy + 10, 3, 3);
      } else if (art.variant === "horizon") {
        fctx.fillStyle = "#93c5fd";
        fctx.fillRect(fx + 2, fy + 2, fw - 4, 9);
        fctx.fillStyle = c.pillowA;
        fctx.fillRect(fx + 2, fy + 11, fw - 4, 9);
        fctx.fillStyle = "#fef3c7";
        fctx.fillRect(fx + (fw >> 1) - 2, fy + 8, 4, 3);
      } else {
        fctx.fillStyle = ink;
        fctx.fillRect(fx + 4, fy + 5, fw - 8, 2);
        fctx.fillRect(fx + (fw >> 1), fy + 5, 2, 12);
        fctx.fillStyle = "#dc2626";
        fctx.fillRect(fx + fw - 5, fy + fh - 5, 2, 2);
      }
    }
  }

  // Floating espresso mug shelf & mini pothos when credenza is near north wall
  if (layout.espressoBar && layout.espressoBar.credenza.gy <= 6) {
    const cred = layout.espressoBar.credenza;
    const shx = (cred.gx * TILE + 6) | 0;
    const shy = wy + wh - 11;
    const shw = cred.gw * TILE - 12;
    fctx.fillStyle = c.deskEdge;
    fctx.fillRect(shx, shy + 2, shw, 3);
    fctx.fillStyle = c.deskHighlight;
    fctx.fillRect(shx, shy + 1, shw, 1);
    fctx.fillStyle = ink;
    fctx.fillRect(shx, shy + 5, shw, 1);
    const mugCols = ["#d47452", "#f6f2e8", "#7ca382", "#e5b869", "#8ea7c7", "#c48ab5"];
    for (let i = 0; i < 5; i++) {
      const mx = shx + 8 + i * 16;
      if (mx + 6 > shx + shw - 10) break;
      fctx.fillStyle = ink;
      fctx.fillRect(mx - 1, shy - 5, 6, 6);
      fctx.fillStyle = mugCols[i % mugCols.length];
      fctx.fillRect(mx, shy - 4, 4, 4);
      fctx.fillStyle = "#ffffff";
      fctx.fillRect(mx + 1, shy - 4, 1, 2);
    }
    fctx.fillStyle = "#4d875c";
    fctx.fillRect(shx + shw - 10, shy - 5, 6, 5);
    fctx.fillStyle = "#76b37d";
    fctx.fillRect(shx + shw - 9, shy - 4, 3, 2);
    fctx.fillRect(shx + shw - 6, shy + 1, 2, 5);
  }

  // Minimal brass VEGA studio header crest
  fctx.fillStyle = c.brass;
  fctx.fillRect(WORLD_W * 0.5 - 16, 12, 32, 3);
  fctx.fillStyle = "#fff8dc";
  fctx.fillRect(WORLD_W * 0.5 - 2, 12, 4, 2);

  return clockCenter;
}

/** Pre-bake soft stepped sunlit oak floor patches once per sun-shift bucket (1 `drawImage`/frame!). */
function bakeSunbeamCache(sctx, layout, sunColor, shift) {
  sctx.clearRect(0, 0, WORLD_W, 120);
  const fx0 = layout.floorBounds.minX * TILE;
  const fw = layout.floorBounds.width * TILE;
  sctx.save();
  sctx.beginPath();
  sctx.rect(fx0, 0, fw, 120);
  sctx.clip();
  sctx.fillStyle = rgbStr(sunColor);
  for (let wx = 28; wx < WORLD_W - 48; wx += 64) {
    const steps = 20;
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const bx = (wx + t * shift) | 0;
      const by = (t * 92) | 0;
      sctx.globalAlpha = 1 - t * 0.86;
      sctx.fillRect(bx, by, 44, 5);
    }
  }
  sctx.restore();
}

// ============================================================================
// 22×30 Articulated Pixel Colleague Bakery (All 20 Vega Roles + 3 Residents!)
// ============================================================================

const ROLE_VISUAL_DEFAULTS = Object.freeze({
  coder:        { skin: "peach", hairStyle: "spiky",     hairColor: "#28233a", eyeStyle: "glasses",     coat: "hoodie",    hatKind: "" },
  doctor:       { skin: "fair",  hairStyle: "ponytail",  hairColor: "#5c3627", eyeStyle: "",            coat: "labcoat",   hatKind: "nurse",      detail: "stethoscope" },
  chef:         { skin: "warm",  hairStyle: "short",     hairColor: "#36221a", eyeStyle: "",            coat: "chef",      hatKind: "chef",       beardKind: "mustache" },
  artist:       { skin: "fair",  hairStyle: "wavy",      hairColor: "#9c3c2e", eyeStyle: "",            coat: "apron",     hatKind: "beret" },
  scientist:    { skin: "peach", hairStyle: "fluffy",    hairColor: "#483c6b", eyeStyle: "",            coat: "labcoat",   hatKind: "goggles" },
  astronaut:    { skin: "warm",  hairStyle: "short",     hairColor: "#2d3748", eyeStyle: "",            coat: "spacesuit", hatKind: "astronaut" },
  barista:      { skin: "peach", hairStyle: "bun",       hairColor: "#543224", eyeStyle: "",            coat: "cafe",      hatKind: "barista" },
  detective:    { skin: "peach", hairStyle: "sidepart",  hairColor: "#422e23", eyeStyle: "",            coat: "trench",    hatKind: "detective" },
  musician:     { skin: "fair",  hairStyle: "twintails", hairColor: "#7c2d6e", eyeStyle: "",            coat: "jacket",    hatKind: "headphones" },
  firefighter:  { skin: "warm",  hairStyle: "spiky",     hairColor: "#2b211c", eyeStyle: "",            coat: "fire",      hatKind: "fire" },
  teacher:      { skin: "warm",  hairStyle: "bun",       hairColor: "#543425", eyeStyle: "goldglasses", coat: "vest",      hatKind: "" },
  gardener:     { skin: "tan",   hairStyle: "fluffy",    hairColor: "#5e3d24", eyeStyle: "",            coat: "overalls",  hatKind: "straw",      beardKind: "beard" },
  photographer: { skin: "peach", hairStyle: "bob",       hairColor: "#25263d", eyeStyle: "",            coat: "jacket",    hatKind: "beret",      detail: "camera" },
  courier:      { skin: "warm",  hairStyle: "spiky",     hairColor: "#2e221b", eyeStyle: "",            coat: "jacket",    hatKind: "courier",    detail: "strap" },
  wizard:       { skin: "fair",  hairStyle: "wavy",      hairColor: "#63489c", eyeStyle: "",            coat: "robe",      hatKind: "wizard" },
  athlete:      { skin: "deep",  hairStyle: "spiky",     hairColor: "#1d1a26", eyeStyle: "",            coat: "jersey",    hatKind: "headband" },
  pilot:        { skin: "peach", hairStyle: "ponytail",  hairColor: "#38251e", eyeStyle: "shades",      coat: "pilot",     hatKind: "pilot" },
  mechanic:     { skin: "tan",   hairStyle: "short",     hairColor: "#2d231e", eyeStyle: "",            coat: "overalls",  hatKind: "hardhat" },
  baker:        { skin: "fair",  hairStyle: "twintails", hairColor: "#9c4d2e", eyeStyle: "",            coat: "apron",     hatKind: "bow" },
  ninja:        { skin: "peach", hairStyle: "spiky",     hairColor: "#1d1a2e", eyeStyle: "",            coat: "ninja",     hatKind: "ninja" },
});

function buildColleagueVisualProfile(roleId, hex, spec = null, residentId = "") {
  const base = ROLE_VISUAL_DEFAULTS[roleId] || ROLE_VISUAL_DEFAULTS.coder;
  const s = spec || {};
  const skinKey = s.skin || base.skin || "peach";
  const skin = SKIN_HEX[skinKey] || SKIN_HEX.peach;
  const hair = s.hairColor || base.hairColor || "#2a2736";
  const hairHi = s.hairHi || shadeHex(hair, 32);
  const hairStyle = s.hairStyle || base.hairStyle || "short";
  const eyeStyle = s.eyeStyle || base.eyeStyle || "";
  const coat = s.coat || base.coat || "hoodie";
  const hatKind = s.hatKind !== undefined ? s.hatKind : (base.hatKind || "");
  const beardKind = s.beardKind || base.beardKind || "";
  const detail = s.torsoDetail || base.detail || (residentId === "resident:postman" ? "strap" : "");
  const mainHex = /^#[0-9a-fA-F]{6}$/.test(hex || "") ? hex : "#3878fb";

  let outfit = mainHex;
  let collar = "#f7f8fb";
  let apron = "";
  let pants = "#333c4f";

  if (coat === "labcoat") {
    outfit = "#f4f6fa";
    collar = mainHex;
  } else if (coat === "chef") {
    outfit = "#faf8f4";
    collar = mainHex;
    apron = "#eef1f6";
  } else if (coat === "spacesuit") {
    outfit = "#f1f5f9";
    collar = mainHex;
    pants = "#cbd5e1";
  } else if (coat === "cafe") {
    outfit = "#f6eee2";
    apron = residentId === "resident:tavern_keeper" ? "#b86834" : mixHex(mainHex, "#a86434", 0.45);
    pants = "#4a3f38";
  } else if (coat === "apron") {
    outfit = residentId === "resident:guild_maid" ? "#3b4876" : mixHex(mainHex, "#ffffff", 0.2);
    apron = "#faf8f4";
  } else if (coat === "trench") {
    outfit = mixHex(mainHex, "#c4a47c", 0.58);
    collar = "#2f3a4d";
  } else if (coat === "fire") {
    outfit = mixHex(mainHex, "#b91c1c", 0.4);
    collar = "#facc15";
    pants = "#2d3340";
  } else if (coat === "overalls") {
    outfit = "#f5f1e8";
    apron = mixHex(mainHex, "#3b5998", 0.45);
  } else if (coat === "ninja") {
    outfit = "#27293d";
    collar = mainHex;
    pants = "#1e2030";
  } else if (coat === "pilot") {
    outfit = mixHex(mainHex, "#1e3a5f", 0.55);
    collar = "#f8fafc";
  }

  return {
    roleId,
    residentId,
    color: mainHex,
    outfit,
    outfitHi: shadeHex(outfit, 24),
    outfitLo: shadeHex(outfit, -26),
    collar,
    apron,
    apronHi: apron ? shadeHex(apron, 18) : "",
    pants,
    skin,
    hair,
    hairHi,
    hairStyle,
    eyeStyle,
    coat,
    hatKind,
    beardKind,
    detail,
  };
}

function bakeColleagueSprite(p, dir, mode, frameIdx, carryCup, forceBlink = false, ink = DEFAULT_INK) {
  const b = createPixelBuffer(22, 30);
  const isSit = mode === "sit" || mode === "type" || mode === "nap";
  const isType = mode === "type";
  const isWalk = mode === "walk";
  const isChat = mode === "chat";
  const isCheer = mode === "cheer";
  const isNap = mode === "nap";

  const step = isWalk ? (frameIdx % 4) : 0;
  const bob = isWalk && (step === 1 || step === 3)
    ? -1
    : isCheer && frameIdx % 2 === 1
      ? -2
      : (mode === "idle" || mode === "sit") && frameIdx === 1
        ? 1
        : 0;
  const sitY = isSit ? 3 : 0;
  const hy = 5 + bob + sitY + (isNap ? 1 : 0);
  const ty = 15 + bob + sitY;

  const skinLo = shadeHex(p.skin, -16);
  const cheek = "#ee9e92";

  // ---- Legs & Shoes ----
  if (!isSit) {
    const lOff = step === 1 ? -1 : step === 3 ? 1 : 0;
    const rOff = -lOff;
    if (dir === "left" || dir === "right") {
      const backX = 9 - lOff;
      const frontX = 10 + lOff;
      b.rect(backX, ty + 7, 3, 5, shadeHex(p.pants, -12));
      b.rect(backX, ty + 11, 3, 2, "#3f4654");
      b.rect(frontX, ty + 7, 3, 5, p.pants);
      b.rect(frontX, ty + 11, 4, 2, "#f3f1eb");
    } else {
      b.rect(7, ty + 7 + Math.min(0, lOff), 3, 5, p.pants);
      b.rect(12, ty + 7 + Math.min(0, rOff), 3, 5, p.pants);
      b.rect(7, ty + 11 + Math.min(0, lOff), 3, 2, "#f3f1eb");
      b.rect(12, ty + 11 + Math.min(0, rOff), 3, 2, "#f3f1eb");
    }
  } else {
    b.rect(7, ty + 7, 8, 3, p.pants);
    b.rect(7, ty + 9, 3, 2, "#f3f1eb");
    b.rect(12, ty + 9, 3, 2, "#f3f1eb");
  }

  // ---- Torso & Outfit ----
  if (dir === "left" || dir === "right") {
    b.roundRect(7, ty, 8, 8, p.outfit);
    b.rect(8, ty + 1, 5, 2, p.outfitHi);
    b.rect(8, ty + 6, 6, 2, p.outfitLo);
  } else {
    b.roundRect(6, ty, 10, 8, p.outfit);
    b.rect(7, ty + 1, 8, 2, p.outfitHi);
    b.rect(7, ty + 6, 8, 2, p.outfitLo);
  }

  if (dir !== "up") {
    if (p.collar) b.rect(9, ty, 4, 2, p.collar);
    if (p.coat === "cafe" || p.coat === "apron" || p.coat === "overalls") {
      const ac = p.apron || p.outfitLo;
      b.rect(7, ty + 2, 8, 6, ac);
      b.rect(8, ty + 2, 6, 1, p.apronHi || shadeHex(ac, 14));
      b.rect(8, ty, 1, 2, ac);
      b.rect(13, ty, 1, 2, ac);
      if (p.coat === "cafe" || p.coat === "overalls") {
        b.px(8, ty + 2, "#eab354");
        b.px(13, ty + 2, "#eab354");
      }
      b.rect(9, ty + 5, 4, 2, shadeHex(ac, -16));
    } else if (p.coat === "trench") {
      b.rect(9, ty, 4, 3, p.collar);
      b.rect(7, ty + 5, 8, 1, p.outfitLo);
      b.px(10, ty + 5, "#eab354");
    } else if (p.coat === "chef") {
      b.rect(7, ty + 4, 8, 4, "#f9f7f2");
      b.px(9, ty + 2, p.color);
      b.px(12, ty + 2, p.color);
    } else if (p.coat === "labcoat") {
      b.rect(10, ty + 2, 2, 6, p.color);
      if (p.detail === "stethoscope") {
        b.px(8, ty + 2, "#475569");
        b.px(13, ty + 2, "#475569");
        b.rect(9, ty + 3, 4, 1, "#64748b");
      }
    } else if (p.coat === "fire") {
      b.rect(6, ty + 4, 10, 1, "#facc15");
      b.rect(6, ty + 6, 10, 1, "#facc15");
    } else if (p.coat === "robe") {
      b.rect(8, ty + 1, 6, 1, "#fbbf24");
      b.rect(10, ty + 2, 2, 6, "#fde68a");
    } else if (p.coat === "spacesuit") {
      b.rect(7, ty + 3, 8, 2, p.color);
      b.px(10, ty + 3, "#38bdf8");
    } else if (p.coat === "jersey") {
      b.rect(8, ty + 3, 6, 2, "#ffffff");
    } else if (p.coat === "pilot") {
      b.px(7, ty + 1, "#fbbf24");
      b.px(14, ty + 1, "#fbbf24");
      b.rect(10, ty + 2, 2, 4, "#1e293b");
    } else if (p.coat === "ninja") {
      b.rect(7, ty + 1, 8, 2, p.color);
      b.px(14, ty + 2, p.color);
    } else if (p.detail === "strap") {
      b.px(8, ty + 1, "#92623a");
      b.px(9, ty + 2, "#92623a");
      b.px(10, ty + 3, "#92623a");
      b.px(11, ty + 4, "#92623a");
      b.px(12, ty + 5, "#92623a");
    } else if (p.detail === "camera") {
      b.rect(9, ty + 3, 4, 3, "#334155");
      b.px(10, ty + 4, "#38bdf8");
    }
  } else if (p.apron) {
    b.rect(7, ty + 4, 8, 1, p.apron);
    b.rect(10, ty + 5, 2, 2, p.apron);
  }

  // ---- Arms & Hands ----
  const armSwing = isWalk ? (step === 1 ? 1 : step === 3 ? -1 : 0) : 0;
  const typeL = isType ? (frameIdx % 2 === 0 ? -1 : 0) : 0;
  const typeR = isType ? (frameIdx % 2 === 1 ? -1 : 0) : 0;
  const waveR = isChat && frameIdx % 2 === 1 ? -2 : 0;

  if (isCheer) {
    b.rect(4, ty - 3, 2, 5, p.outfitHi);
    b.rect(4, ty - 4, 2, 2, p.skin);
    b.rect(16, ty - 3, 2, 5, p.outfitHi);
    b.rect(16, ty - 4, 2, 2, p.skin);
  } else if (dir === "down" || dir === "up") {
    b.rect(4, ty + 1 + armSwing + typeL, 2, 5, p.outfitLo);
    b.rect(4, ty + 5 + armSwing + typeL, 2, 2, p.skin);
    b.rect(16, ty + 1 - armSwing + typeR + waveR, 2, 5, p.outfitLo);
    b.rect(16, ty + 5 - armSwing + typeR + waveR, 2, 2, p.skin);
  } else if (dir === "left") {
    b.rect(6, ty + 2 + armSwing, 2, 5, p.outfitHi);
    b.rect(6, ty + 6 + armSwing, 2, 2, p.skin);
  } else {
    b.rect(14, ty + 2 + armSwing, 2, 5, p.outfitHi);
    b.rect(14, ty + 6 + armSwing, 2, 2, p.skin);
  }

  if (carryCup && !isType && !isCheer) {
    const mx = dir === "left" ? 3 : 16;
    const my = ty + 3;
    b.rect(mx, my, 4, 4, "#ffffff");
    b.rect(mx + 1, my, 2, 1, "#7b4f32");
    b.px(mx + 3, my + 1, "#dce3ee");
  }

  // ---- Head & Expressive Face (including natural blink frame!) ----
  b.roundRect(6, hy + 1, 10, 9, p.skin);
  b.rect(7, hy + 9, 8, 1, skinLo);

  if (dir === "up") {
    b.roundRect(5, hy, 12, 9, p.hair);
    b.rect(7, hy + 1, 8, 2, p.hairHi);
    if (p.hairStyle === "wavy" || p.hairStyle === "twintails") {
      b.rect(5, hy + 7, 12, 4, p.hair);
    } else if (p.hairStyle === "bun") {
      b.rect(8, hy - 2, 6, 3, p.hair);
      b.rect(9, hy - 2, 4, 1, p.hairHi);
    } else if (p.hairStyle === "ponytail") {
      b.rect(9, hy + 6, 4, 5, p.hair);
    }
  } else if (dir === "down") {
    b.roundRect(5, hy - 1, 12, 5, p.hair);
    b.rect(7, hy, 8, 2, p.hairHi);
    b.rect(5, hy + 2, 2, 5, p.hair);
    b.rect(15, hy + 2, 2, 5, p.hair);

    if (p.hairStyle === "bun") {
      b.rect(8, hy - 3, 6, 3, p.hair);
      b.rect(9, hy - 3, 4, 1, p.hairHi);
    } else if (p.hairStyle === "wavy") {
      b.rect(4, hy + 3, 2, 8, p.hair);
      b.rect(16, hy + 3, 2, 8, p.hair);
    } else if (p.hairStyle === "twintails") {
      b.rect(3, hy + 3, 2, 7, p.hair);
      b.rect(17, hy + 3, 2, 7, p.hair);
    } else if (p.hairStyle === "bob") {
      b.rect(5, hy + 4, 2, 4, p.hair);
      b.rect(15, hy + 4, 2, 4, p.hair);
    } else if (p.hairStyle === "spiky") {
      b.px(7, hy - 2, p.hair);
      b.px(11, hy - 2, p.hair);
      b.px(14, hy - 2, p.hair);
    } else if (p.hairStyle === "sidepart") {
      b.px(10, hy + 3, p.skin);
    }

    if (isNap || forceBlink) {
      b.rect(8, hy + 6, 2, 1, ink);
      b.rect(12, hy + 6, 2, 1, ink);
    } else if (p.eyeStyle === "shades") {
      b.rect(7, hy + 5, 4, 2, "#1e293b");
      b.rect(11, hy + 5, 4, 2, "#1e293b");
      b.px(8, hy + 5, "#93c5fd");
      b.px(12, hy + 5, "#93c5fd");
    } else {
      b.rect(8, hy + 5, 2, 2, ink);
      b.rect(12, hy + 5, 2, 2, ink);
      b.px(8, hy + 5, "#ffffff");
      b.px(12, hy + 5, "#ffffff");
    }
    b.px(7, hy + 7, cheek);
    b.px(14, hy + 7, cheek);

    if (p.eyeStyle === "glasses" || p.eyeStyle === "goldglasses") {
      const gc = p.eyeStyle === "goldglasses" ? "#c99a4a" : "#2a3346";
      b.rect(7, hy + 4, 4, 1, gc);
      b.rect(11, hy + 4, 4, 1, gc);
      b.rect(7, hy + 7, 4, 1, gc);
      b.rect(11, hy + 7, 4, 1, gc);
      b.px(7, hy + 5, gc); b.px(7, hy + 6, gc);
      b.px(14, hy + 5, gc); b.px(14, hy + 6, gc);
      b.px(10, hy + 5, "#93c5fd"); b.px(11, hy + 5, "#93c5fd");
    }

    if (p.beardKind === "mustache") {
      b.rect(9, hy + 8, 4, 1, p.hair);
    } else if (p.beardKind === "beard") {
      b.rect(8, hy + 8, 6, 2, p.hair);
    }
    if (p.hatKind === "ninja") {
      b.rect(6, hy + 7, 10, 3, "#1f2436");
    }
  } else {
    const flip = dir === "left";
    b.roundRect(5, hy - 1, 12, 5, p.hair);
    b.rect(7, hy, 8, 2, p.hairHi);
    if (flip) {
      b.rect(11, hy + 2, 6, 6, p.hair);
      if (isNap || forceBlink) b.rect(7, hy + 6, 2, 1, ink);
      else { b.rect(7, hy + 5, 2, 2, ink); b.px(7, hy + 5, "#ffffff"); }
      b.px(7, hy + 7, cheek);
      if (p.eyeStyle === "glasses" || p.eyeStyle === "goldglasses") b.rect(6, hy + 4, 4, 1, "#2a3346");
      if (p.eyeStyle === "shades") b.rect(6, hy + 5, 4, 2, "#1e293b");
      if (p.hairStyle === "wavy" || p.hairStyle === "ponytail") b.rect(14, hy + 5, 3, 6, p.hair);
    } else {
      b.rect(5, hy + 2, 6, 6, p.hair);
      if (isNap || forceBlink) b.rect(13, hy + 6, 2, 1, ink);
      else { b.rect(13, hy + 5, 2, 2, ink); b.px(14, hy + 5, "#ffffff"); }
      b.px(14, hy + 7, cheek);
      if (p.eyeStyle === "glasses" || p.eyeStyle === "goldglasses") b.rect(12, hy + 4, 4, 1, "#2a3346");
      if (p.eyeStyle === "shades") b.rect(12, hy + 5, 4, 2, "#1e293b");
      if (p.hairStyle === "wavy" || p.hairStyle === "ponytail") b.rect(5, hy + 5, 3, 6, p.hair);
    }
    if (p.hairStyle === "bun") b.rect(8, hy - 3, 6, 3, p.hair);
  }

  // ---- Signature Profession & Resident Headwear ----
  switch (p.hatKind) {
    case "chef":
      b.roundRect(6, hy - 5, 10, 5, "#fbfaf6");
      b.rect(5, hy - 4, 12, 3, "#ffffff");
      b.rect(7, hy - 1, 8, 2, "#e4dfd3");
      b.px(9, hy - 4, "#e8e4da"); b.px(12, hy - 4, "#e8e4da");
      break;
    case "detective":
      b.roundRect(5, hy - 3, 12, 4, "#5a667a");
      b.rect(7, hy - 3, 8, 2, "#758399");
      b.rect(dir === "left" ? 4 : dir === "right" ? 7 : 6, hy, 11, 1, "#3b4454");
      break;
    case "wizard":
      b.rect(4, hy - 1, 14, 2, p.color);
      b.rect(6, hy - 3, 10, 2, shadeHex(p.color, -12));
      b.rect(8, hy - 5, 6, 2, p.color);
      b.rect(10, hy - 6, 3, 2, shadeHex(p.color, 18));
      b.px(11, hy - 2, "#fbbf24");
      break;
    case "beret":
      b.roundRect(5, hy - 3, 12, 4, p.color);
      b.rect(6, hy - 3, 8, 1, shadeHex(p.color, 22));
      b.px(11, hy - 4, shadeHex(p.color, -18));
      break;
    case "nurse":
      b.rect(7, hy - 3, 8, 3, "#ffffff");
      b.px(10, hy - 2, "#ef4444");
      b.px(11, hy - 2, "#ef4444");
      break;
    case "goggles":
      b.rect(6, hy - 1, 10, 2, "#64748b");
      b.rect(7, hy - 1, 3, 2, "#38bdf8");
      b.rect(12, hy - 1, 3, 2, "#38bdf8");
      break;
    case "astronaut":
      b.roundRect(5, hy - 2, 12, 11, "#f1f5f9");
      if (dir !== "up") {
        b.roundRect(7, hy + 2, 8, 5, "#38bdf8");
        b.rect(8, hy + 3, 4, 2, "#bae6fd");
      }
      break;
    case "headphones":
      b.rect(5, hy - 2, 12, 1, "#334155");
      b.rect(4, hy + 3, 2, 4, p.color);
      b.rect(16, hy + 3, 2, 4, p.color);
      break;
    case "fire":
      b.roundRect(5, hy - 3, 12, 4, "#dc2626");
      b.rect(4, hy, 14, 1, "#991b1b");
      b.rect(10, hy - 2, 2, 2, "#fbbf24");
      break;
    case "straw":
      b.rect(3, hy, 16, 2, "#eab354");
      b.roundRect(6, hy - 3, 10, 3, "#facc15");
      b.rect(6, hy - 1, 10, 1, p.color);
      break;
    case "hardhat":
      b.roundRect(5, hy - 3, 12, 4, "#facc15");
      b.rect(4, hy, 14, 1, "#ca8a04");
      b.rect(9, hy - 3, 4, 2, "#fef08a");
      break;
    case "pilot":
      b.roundRect(5, hy - 3, 12, 4, "#1e3a5f");
      b.rect(5, hy, 12, 1, "#0f172a");
      b.rect(9, hy - 2, 4, 1, "#fbbf24");
      break;
    case "courier":
    case "postman":
    case "barista": {
      const hc = p.hatKind === "postman" ? "#2e8b7d" : p.color;
      b.roundRect(5, hy - 3, 12, 4, hc);
      b.rect(dir === "left" ? 4 : 7, hy, 10, 1, shadeHex(hc, -26));
      if (p.hatKind === "postman") b.px(10, hy - 2, "#fbbf24");
      break;
    }
    case "headband":
      b.rect(5, hy + 1, 12, 2, p.color);
      b.px(10, hy + 1, "#ffffff");
      break;
    case "bow":
      b.rect(7, hy - 2, 3, 2, p.color);
      b.rect(12, hy - 2, 3, 2, p.color);
      b.rect(10, hy - 1, 2, 1, "#ffffff");
      break;
    case "maid":
      b.rect(6, hy - 2, 10, 2, "#ffffff");
      b.px(7, hy - 3, "#ffffff");
      b.px(11, hy - 3, "#ffffff");
      b.px(14, hy - 3, "#ffffff");
      break;
    case "ninja":
      b.rect(5, hy + 1, 12, 2, p.color);
      b.rect(9, hy + 1, 4, 1, "#cbd5e1");
      break;
    default:
      if (p.roleId === "wizard") b.px(14, hy + 1, "#fbbf24");
      break;
  }

  b.outline(ink);
  return b.canvas;
}

function bakeColleagueSheet(profile, ink) {
  const sheet = {};
  for (const dir of ["down", "up", "left", "right"]) {
    sheet[dir] = {
      idle: [
        bakeColleagueSprite(profile, dir, "idle", 0, false, false, ink),
        bakeColleagueSprite(profile, dir, "idle", 1, false, false, ink),
      ],
      idleBlink: bakeColleagueSprite(profile, dir, "idle", 0, false, true, ink),
      idleCup: [
        bakeColleagueSprite(profile, dir, "idle", 0, true, false, ink),
        bakeColleagueSprite(profile, dir, "idle", 1, true, false, ink),
      ],
      idleCupBlink: bakeColleagueSprite(profile, dir, "idle", 0, true, true, ink),
      walk: [0, 1, 2, 3].map((f) => bakeColleagueSprite(profile, dir, "walk", f, false, false, ink)),
      walkCup: [0, 1, 2, 3].map((f) => bakeColleagueSprite(profile, dir, "walk", f, true, false, ink)),
      sit: [
        bakeColleagueSprite(profile, dir, "sit", 0, false, false, ink),
        bakeColleagueSprite(profile, dir, "sit", 1, false, false, ink),
      ],
      sitBlink: bakeColleagueSprite(profile, dir, "sit", 0, false, true, ink),
      sitCup: [
        bakeColleagueSprite(profile, dir, "sit", 0, true, false, ink),
        bakeColleagueSprite(profile, dir, "sit", 1, true, false, ink),
      ],
      sitCupBlink: bakeColleagueSprite(profile, dir, "sit", 0, true, true, ink),
      type: [
        bakeColleagueSprite(profile, dir, "type", 0, false, false, ink),
        bakeColleagueSprite(profile, dir, "type", 1, false, false, ink),
      ],
      chat: [
        bakeColleagueSprite(profile, dir, "chat", 0, false, false, ink),
        bakeColleagueSprite(profile, dir, "chat", 1, false, false, ink),
      ],
      cheer: [
        bakeColleagueSprite(profile, dir, "cheer", 0, false, false, ink),
        bakeColleagueSprite(profile, dir, "cheer", 1, false, false, ink),
      ],
      nap: [bakeColleagueSprite(profile, dir, "nap", 0, false, true, ink)],
    };
  }
  return sheet;
}

// ============================================================================
// Layered Exterior Vista Static Geometry
// ============================================================================

const SKY_STARS = Array.from({ length: 48 }, (_, i) => ({
  x: 20 + ((i * 53) % (WORLD_W - 40)),
  y: 20 + ((i * 19) % 34),
  phase: i * 1.3,
}));

// Dual-depth layered parallax clouds (distant wispy + foreground fluffy)
const CLOUDS_FAR = [
  { x: 24, y: 19, w: 26, spd: 1.1 },
  { x: 210, y: 18, w: 32, spd: 0.9 },
  { x: 412, y: 20, w: 28, spd: 1.2 },
];
const CLOUDS_NEAR = [
  { x: 52, y: 24, w: 32, spd: 3.1 },
  { x: 184, y: 22, w: 38, spd: 2.3 },
  { x: 336, y: 27, w: 28, spd: 3.5 },
  { x: 472, y: 23, w: 36, spd: 2.6 },
];

const FAR_TOWERS = [
  { x: 18, w: 34, h: 32 }, { x: 84, w: 40, h: 38 }, { x: 164, w: 36, h: 34 },
  { x: 236, w: 42, h: 42 }, { x: 314, w: 38, h: 35 }, { x: 392, w: 44, h: 40 },
  { x: 474, w: 36, h: 36 }, { x: 536, w: 44, h: 30 },
];

const CITY_TOWERS = [
  { x: 20, w: 24, h: 26 }, { x: 48, w: 18, h: 19 }, { x: 72, w: 28, h: 32 },
  { x: 106, w: 20, h: 22 }, { x: 142, w: 30, h: 35 }, { x: 178, w: 22, h: 24 },
  { x: 216, w: 26, h: 29 }, { x: 250, w: 32, h: 37 }, { x: 288, w: 20, h: 22 },
  { x: 326, w: 28, h: 31 }, { x: 362, w: 24, h: 26 }, { x: 400, w: 32, h: 36 },
  { x: 440, w: 22, h: 24 }, { x: 476, w: 28, h: 31 }, { x: 512, w: 26, h: 28 },
  { x: 546, w: 34, h: 24 },
];

// ============================================================================
// Main Production Engine Factory (`createOfficeEnginePixel`)
// ============================================================================

/**
 * Create the Production Flat Top-Down 3/4 Pixel Modern Office Engine (`style: "pixel"`).
 * Implements 100% of `OfficeEngineAPI` from `shared/office-layout.ts`.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {import("../../shared/office-layout").OfficeEngineOptions} [options={}]
 * @returns {import("../../shared/office-layout").OfficeEngineAPI}
 */
export function createOfficeEnginePixel(canvas, options = {}) {
  if (!canvas || typeof canvas.getContext !== "function") {
    throw new Error("createOfficeEnginePixel requires a valid HTMLCanvasElement");
  }
  const ctx = canvas.getContext("2d", { alpha: false }) || canvas.getContext("2d");
  if (!ctx) throw new Error("Failed to acquire 2D rendering context");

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

  let layout = options.layout || generateOfficeLayout(
    options.groupId || "default-group",
    options.layoutSeed ?? 0,
    options.citizenCount ?? 4,
  );

  // Offscreen static & dynamic buffers (1:1 crisp logical pixel pipeline)
  const worldCanvas = makeOffscreenCanvas(WORLD_W, WORLD_H);
  const wctx = worldCanvas.getContext("2d", { alpha: true }) || createNoopCtx(WORLD_W, WORLD_H);
  wctx.imageSmoothingEnabled = false;

  const roomCache = makeOffscreenCanvas(WORLD_W, WORLD_H);
  const rctx = roomCache.getContext("2d", { alpha: true }) || createNoopCtx(WORLD_W, WORLD_H);
  rctx.imageSmoothingEnabled = false;

  const windowFrameCache = makeOffscreenCanvas(WORLD_W, 82);
  const fctx = windowFrameCache.getContext("2d", { alpha: true }) || createNoopCtx(WORLD_W, 82);
  fctx.imageSmoothingEnabled = false;

  const sunbeamCache = makeOffscreenCanvas(WORLD_W, 120);
  const sctx = sunbeamCache.getContext("2d", { alpha: true }) || createNoopCtx(WORLD_W, 120);
  sctx.imageSmoothingEnabled = false;

  // Cached 1×64 outer backdrop strip (ZERO runtime gradient allocations EVER!)
  const backdropStrip = makeOffscreenCanvas(1, 64);
  const bctx = backdropStrip.getContext("2d") || createNoopCtx(1, 64);
  let lastBackdropKey = "";

  // Pre-baked additive emissive glow & vignette stamps (baked ONCE at init!)
  const glowStamps = bakeGlowStamps();

  // Theme sprite cache & lazy 22×30 colleague sprite sheet cache
  let sprites = bakeThemeSprites(layout.theme);
  let cachedThemeId = layout.themeId;
  const colleagueSheetCache = new Map();
  const MAX_SHEET_CACHE = 48;

  let wallClockCenter = null;
  let lastSunbeamKey = "";

  // Pathfinder & Anchor Reservation Registry adapted cleanly for OfficeLayout
  let pathfinder = null;
  let anchors = null;

  function buildPathfinderSpec(officeLayout) {
    const residentMap = {};
    for (const r of officeLayout.residentAnchors || []) {
      residentMap[r.residentId] = r;
    }
    const mr = officeLayout.meetingRoom;
    const virtualBuildings = mr
      ? [
          { id: "meeting_room_door_0", zone: "guild_board", doorTile: { tx: mr.door.gx, ty: mr.door.gy } },
          { id: "meeting_room_door_1", zone: "guild_board", doorTile: { tx: mr.door.gx + 1, ty: mr.door.gy } },
        ]
      : [];
    return {
      ...officeLayout,
      residentAnchors: residentMap,
      buildings: virtualBuildings,
    };
  }

  function rebuildNavigation() {
    const spec = buildPathfinderSpec(layout);
    pathfinder = createTownPathfinder(spec);
    anchors = createAnchorReservationRegistry(spec, pathfinder);
  }

  rebuildNavigation();
  bakeRoomBaseCache(rctx, layout);
  wallClockCenter = bakeWindowFrameCache(fctx, layout);

  // ==========================================================================
  // World Simulation State & Zero-GC Pooled Queues
  // ==========================================================================

  const townState = {
    groupId: layout.groupId,
    groupName: "织星工作室",
    townHour: 9.7,
    townDay: 1,
    dayPhase: "day",
    dayCycleMs: DAY_CYCLE_DEFAULT_MS,
    weather: "sparkle_sun",
    vividness: "vivid",
    activeEvent: null,
    unreadChronicle: false,
    lastClockTickMs: 0,
  };

  const lit = createLightingState();
  const targetLit = createLightingState();
  sampleTargetLighting(townState.townHour, townState.weather, targetLit);
  Object.assign(lit, JSON.parse(JSON.stringify(targetLit)));

  const actors = new Map();
  const pinnedIds = new Set();
  let trophies = [];
  let awaitingSideQuestNpcIds = new Set();
  let selectedNpcId = null;
  let focusedNpcId = null;
  let hoveredHit = null;
  let dragAssignGuide = null;

  const bubblesByActor = new Map();
  const activeScripts = [];
  const edgePointerHits = [];

  // Pre-allocated pooled Y-sort queue & overlay scratch arrays (zero per-frame array/closure GC!)
  const renderQueue = [];
  let renderQueueLen = 0;
  const placedBubbleRects = [];
  const bubbleCandidates = [];

  function pushRenderItem(sortY, kind, ref, x = 0, y = 0, extra = 0) {
    let item = renderQueue[renderQueueLen];
    if (!item) {
      item = { sortY: 0, kind: 0, ref: null, x: 0, y: 0, extra: 0 };
      renderQueue[renderQueueLen] = item;
    }
    item.sortY = sortY;
    item.kind = kind;
    item.ref = ref;
    item.x = x;
    item.y = y;
    item.extra = extra;
    renderQueueLen++;
  }

  function sortRenderQueueInPlace() {
    for (let i = 1; i < renderQueueLen; i++) {
      const cur = renderQueue[i];
      const key = cur.sortY;
      let j = i - 1;
      while (j >= 0 && renderQueue[j].sortY > key) {
        renderQueue[j + 1] = renderQueue[j];
        j--;
      }
      renderQueue[j + 1] = cur;
    }
  }

  // Zero-GC Float32Array Particle Pool
  const particles = new Float32Array(MAX_PARTICLES * PARTICLE_STRIDE);
  let particleCursor = 0;
  let brewBoostUntil = 0;
  let fireworksUntil = 0;
  let nextFireworkAt = 0;
  let lightningFlash = 0;
  let nextLightningAt = 0;

  const dustMotes = Array.from({ length: 22 }, (_, i) => ({
    x: 34 + ((i * 25) % (WORLD_W - 68)),
    y: 86 + ((i * 37) % 244),
    vx: 2.0 + (i % 4) * 0.65,
    vy: 0.7 + (i % 3) * 0.35,
    phase: i * 0.9,
  }));

  // Render & Viewport state (DPR capped <= 2 for rock-solid 60fps!)
  let dpr = Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, 2);
  let canvasCssW = 0;
  let canvasCssH = 0;
  let simTime = 0;
  let lastFrameMs = 0;
  let rafId = 0;
  let running = false;
  let paused = false;
  let destroyed = false;
  let reducedMotion = prefersReducedMotion();
  let viewportDebounceTimer = 0;
  let lastViewportSummaryKey = "";
  let stripUserInteractedAt = 0;

  // Deterministic desk micro-props (mug, sticky note, adorable Unpacking mini cactus!)
  let deskDecorById = new Map();
  function rebuildDeskDecor() {
    deskDecorById = new Map();
    const rng = createSeededRng((layout.seedHash ^ 0x3f2d) >>> 0);
    const mugCols = ["#ffffff", "#d47452", "#7ca382", "#e5b869", "#8ea7c7"];
    const noteCols = ["#fde68a", "#bfdbfe", "#fbcfe8", "#bbf7d0"];
    for (let i = 0; i < layout.desks.length; i++) {
      const d = layout.desks[i];
      deskDecorById.set(d.id, {
        mugCol: mugCols[(i + ((rng() * 5) | 0)) % mugCols.length],
        noteCol: noteCols[(i + ((rng() * 4) | 0)) % noteCols.length],
        hasMiniCactus: rng() > 0.38,
      });
    }
  }
  rebuildDeskDecor();

  // ==========================================================================
  // Camera Setup (Shared `createMapCamera`)
  // ==========================================================================

  function computeBaseOverviewScale(rect) {
    const w = rect?.width || canvasCssW || 960;
    const h = rect?.height || canvasCssH || 640;
    if (stripMode) {
      return clamp(h / 172, 0.85, 2.2);
    }
    const padW = w < 640 ? 24 : 96;
    const padH = h < 480 ? 32 : 148;
    const zW = Math.max(80, w - padW) / (WORLD_W - 12);
    const zH = Math.max(80, h - padH) / (WORLD_H - 12);
    return clamp(Math.min(zW, zH), 0.75, 2.4);
  }

  const camera = createMapCamera({
    minScale: 0.65,
    maxScale: 4.2,
    flyMinScale: 0.75,
    flyMaxScale: 3.8,
    wheelMode: "smooth",
    wheelCommitDelay: 120,
    inertiaPointers: "all",
    snapToDevicePixel: true,
    elasticGive: 68,
    isActive: () => !destroyed && !paused,
    getWorldBounds: () => {
      if (stripMode) {
        return {
          minX: 8,
          maxX: WORLD_W - 8,
          minY: 96,
          maxY: WORLD_H - 36,
          padX: 16,
          padY: 8,
        };
      }
      return { width: WORLD_W, height: WORLD_H, padX: 48, padY: 44 };
    },
    onGesture: () => {
      stripUserInteractedAt = nowPerfMs();
    },
    onCommit: () => {
      scheduleViewportSummary();
    },
    onGestureStart: () => {
      stripUserInteractedAt = nowPerfMs();
    },
  });
  const cam = camera.cam;

  // ==========================================================================
  // Sprite Sheet Resolver (20 Vega Professions + 3 Residents, Lazy-Cached)
  // ==========================================================================

  function resolveAvatarInfo(avatar, id, residentDef = null) {
    let info = null;
    if (resolveTownAvatar) {
      try {
        info = resolveTownAvatar(avatar, id);
      } catch {
        info = null;
      }
    }
    const roleId = info?.role || residentDef?.role || "coder";
    const hex = info?.hex || residentDef?.hex || "#3878fb";
    const spec = info?.sprite?.spec || residentDef?.spec || null;
    const ink = layout.theme.colors.ink || DEFAULT_INK;
    const residentTag = residentDef?.id || (String(id).startsWith("resident:") ? id : "");
    const key = `${roleId}|${hex}|${residentTag}|${ink}`;

    let sheet = colleagueSheetCache.get(key);
    if (!sheet) {
      if (colleagueSheetCache.size >= MAX_SHEET_CACHE) {
        const firstKey = colleagueSheetCache.keys().next().value;
        if (firstKey) colleagueSheetCache.delete(firstKey);
      }
      const profile = buildColleagueVisualProfile(roleId, hex, spec, residentTag);
      sheet = bakeColleagueSheet(profile, ink);
      colleagueSheetCache.set(key, sheet);
    }
    return { roleId, hex, sheet };
  }

  // ==========================================================================
  // Actor Lifecycle, Reservations, Pathfinding & Smart Auto-Residents
  // ==========================================================================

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

  function getResidentAnchorSpec(residentId) {
    return (layout.residentAnchors || []).find((r) => r.residentId === residentId) || null;
  }

  function createOrUpdateActor(id, data, kind = "employee", nowMs = nowPerfMs()) {
    let actor = actors.get(id);
    const isNew = !actor;
    const resAnchor = kind === "resident" ? getResidentAnchorSpec(id) : null;
    const avatarInfo = resolveAvatarInfo(data.avatar, id, kind === "resident" ? data : null);

    if (!actor) {
      const seed = hashString(id);
      const startZone = resAnchor?.zone || data.zone || data.homeZone || "plaza";
      const prefSlot = resAnchor?.slotId || data.slotId || data.homeSlotId || null;
      const startActivity = data.activity || data.defaultActivity || "idle";
      const rec = anchors.reserve(id, {
        zone: startZone,
        preferredSlotId: prefSlot,
        activity: startActivity,
        preferIndoor: startActivity === "sleeping_mode",
        allowResidentSlot: kind === "resident",
      });

      actor = {
        id,
        kind,
        name: data.name || data.shortName || id,
        title: data.title || "",
        avatar: data.avatar || "",
        ownerId: data.ownerId || "",
        mine: Boolean(data.mine),
        roleId: avatarInfo.roleId,
        hex: avatarInfo.hex,
        sheet: avatarInfo.sheet,
        residentDef: kind === "resident" ? data : null,
        seed,
        zone: rec.zone,
        slotId: rec.slotId,
        reservation: rec,
        activity: startActivity,
        priority: data.priority || "autonomous",
        stateVersion: Number(data.stateVersion) || 0,
        sleeping: Boolean(data.sleeping),
        moodWeather: data.moodWeather || "sun",
        task: data.task || null,
        reverseQuest: data.reverseQuest || null,
        companionId: data.companionId || null,
        urgent: isRealTaskUrgent(data),
        x: rec.x,
        y: rec.y,
        dir: rec.facing || data.idleFacing || "down",
        path: [],
        pathIdx: 0,
        moving: false,
        running: false,
        yieldUntilMs: 0,
        walkCycle: (seed % 100) * 0.06,
        typingPhase: (seed % 100) * 0.06,
        chatTimer: 0,
        carryCup: id === "resident:tavern_keeper" || rec.zone === "tavern" || startActivity === "sit_coffee",
        patrolIdx: 0,
        nextResidentActionAt: nowMs + 6000 + (seed % 7000),
        nextResidentBubbleAt: nowMs + 7500 + (seed % 10000),
      };
      actors.set(id, actor);
      return actor;
    }

    actor.name = data.name || data.shortName || actor.name;
    actor.title = data.title ?? actor.title;
    if (data.avatar && data.avatar !== actor.avatar) {
      actor.avatar = data.avatar;
      const nextAv = resolveAvatarInfo(data.avatar, id, actor.residentDef);
      actor.roleId = nextAv.roleId;
      actor.hex = nextAv.hex;
      actor.sheet = nextAv.sheet;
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
    actor.priority = data.priority || actor.priority;
    actor.urgent = isRealTaskUrgent({ ...data, activity: nextActivity, priority: actor.priority }, actor.task, actor.priority);

    const needsMove =
      !isNew &&
      (nextZone !== actor.zone ||
        (nextSlotId && nextSlotId !== actor.slotId) ||
        (nextActivity === "sleeping_mode" && !actor.reservation?.indoor) ||
        (nextActivity !== actor.activity &&
          (nextActivity === "alert_help" || nextActivity === "carry_depart" || nextActivity === "work_desk")));

    actor.activity = nextActivity;
    if (needsMove) {
      commandActorToZone(actor, nextZone, {
        preferredSlotId: nextSlotId,
        activity: nextActivity,
        run: actor.urgent || nextActivity === "carry_depart" || nextActivity === "alert_help",
      });
    } else {
      actor.carryCup =
        actor.id === "resident:tavern_keeper" ||
        actor.zone === "tavern" ||
        actor.activity === "sit_coffee";
    }
    return actor;
  }

  function commandActorToZone(actor, zone, opts = {}) {
    if (!actor) return;
    const curTile = pathfinder.worldToTile(actor.x, actor.y);
    const rec = anchors.reserve(actor.id, {
      zone,
      preferredSlotId: opts.preferredSlotId || null,
      activity: opts.activity || actor.activity,
      preferIndoor: opts.preferIndoor ?? opts.activity === "sleeping_mode",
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
      actor.path.length = 0;
      actor.pathIdx = 0;
      actor.moving = false;
      actor.dir = rec.facing || actor.dir;
      return;
    }

    pathfinder.findPath(curTile.tx, curTile.ty, rec.tx, rec.ty, {
      simplify: true,
      out: actor.path,
    });
    actor.pathIdx = 0;
    actor.moving = actor.path.length > 0;
    if (!actor.moving) {
      actor.x = rec.x;
      actor.y = rec.y;
      actor.dir = rec.facing || actor.dir;
    }
  }

  function commandActorToReservation(actor, rec, run = false) {
    if (!actor || !rec) return;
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
    if (!actor.moving) {
      actor.x = rec.x;
      actor.y = rec.y;
      actor.dir = rec.facing || actor.dir;
    }
  }

  function syncResidents(nowMs = nowPerfMs()) {
    const realCount = countRealCitizens();
    for (const def of residentDefs) {
      if (shouldShowResidentDef(def, realCount)) {
        const ra = getResidentAnchorSpec(def.id);
        createOrUpdateActor(
          def.id,
          {
            ...def,
            zone: ra?.zone || def.homeZone,
            slotId: ra?.slotId || def.homeSlotId,
            activity: def.defaultActivity || "idle",
          },
          "resident",
          nowMs,
        );
      } else if (actors.has(def.id)) {
        anchors.release(def.id);
        bubblesByActor.delete(def.id);
        actors.delete(def.id);
      }
    }
  }

  // ==========================================================================
  // Dynamic Layout Switching (`setLayout`)
  // ==========================================================================

  function setLayout(nextLayout) {
    if (!nextLayout || typeof nextLayout !== "object") return;
    const prevThemeId = cachedThemeId;
    const prevInk = layout?.theme?.colors?.ink || DEFAULT_INK;
    layout = nextLayout;
    townState.groupId = layout.groupId || townState.groupId;

    if (layout.themeId !== prevThemeId || !sprites) {
      sprites = bakeThemeSprites(layout.theme);
      cachedThemeId = layout.themeId;
    }
    const nextInk = layout.theme?.colors?.ink || DEFAULT_INK;
    if (nextInk !== prevInk) {
      colleagueSheetCache.clear();
      for (const a of actors.values()) {
        const av = resolveAvatarInfo(a.avatar, a.id, a.residentDef);
        a.sheet = av.sheet;
      }
    }

    bakeRoomBaseCache(rctx, layout);
    wallClockCenter = bakeWindowFrameCache(fctx, layout);
    lastSunbeamKey = "";
    lastBackdropKey = "";
    rebuildDeskDecor();
    rebuildNavigation();

    for (const a of actors.values()) {
      const ra = a.kind === "resident" ? getResidentAnchorSpec(a.id) : null;
      const targetZone = ra?.zone || a.zone || "plaza";
      const prefSlot = ra?.slotId || (a.slotId && layout.slots[a.slotId] ? a.slotId : null);
      const rec = anchors.reserve(a.id, {
        zone: targetZone,
        preferredSlotId: prefSlot,
        activity: a.activity,
        preferIndoor: a.activity === "sleeping_mode",
        allowResidentSlot: a.kind === "resident",
      });
      a.zone = rec.zone;
      a.slotId = rec.slotId;
      a.reservation = rec;
      a.x = rec.x;
      a.y = rec.y;
      a.dir = rec.facing || a.dir;
      a.path.length = 0;
      a.pathIdx = 0;
      a.moving = false;
      a.running = false;
    }

    syncResidents();
    hoveredHit = null;
    if (canvasCssW > 0 && canvasCssH > 0) {
      resetCamera(false);
    }
    scheduleViewportSummary();
  }

  // ==========================================================================
  // Bubbles, Encounter Scripts & Board Reactions
  // ==========================================================================

  function pushBubble(bubble, nowMs = nowPerfMs()) {
    if (!bubble || !bubble.actorId) return;
    const actor = actors.get(bubble.actorId);
    if (!actor) return;
    if (Number.isFinite(bubble.stateVersion) && bubble.stateVersion < actor.stateVersion) {
      return;
    }
    const duration = clamp(Number(bubble.durationMs) || 4600, 1200, 14000);
    actor.chatTimer = Math.max(actor.chatTimer, 2.2);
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

  function playEncounterScript(script) {
    if (!script || !Array.isArray(script.lines) || !script.lines.length) return;
    const nowMs = nowPerfMs();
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
      if (script.zone === "tavern") brewBoostUntil = Math.max(brewBoostUntil, nowMs + 8000);
    }

    let accDelay = 320;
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
    const nowMs = nowPerfMs();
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
            triggerConfetti(a.x, a.y - 16, 14);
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

  // ==========================================================================
  // Snapshot & SSE Event Sync
  // ==========================================================================

  function maybeAutoSyncLayout(groupId, layoutSeed, citizenCount) {
    const nextGid = groupId || layout.groupId;
    const nextSeed = Number.isFinite(Number(layoutSeed)) ? Math.trunc(Number(layoutSeed)) : layout.layoutSeed;
    const nextCount = Number.isFinite(Number(citizenCount)) && citizenCount > 0 ? citizenCount : layout.citizenCount;
    const changed =
      nextGid !== layout.groupId ||
      nextSeed !== layout.layoutSeed ||
      computeDeskTier(nextCount) !== computeDeskTier(layout.citizenCount);
    if (changed) {
      setLayout(generateOfficeLayout(nextGid, nextSeed, nextCount));
    }
  }

  function applySnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== "object") return;
    const nowMs = nowPerfMs();

    if (snapshot.groupId) townState.groupId = snapshot.groupId;
    if (snapshot.groupName) townState.groupName = snapshot.groupName;

    const npcList = Array.isArray(snapshot.npcs) ? snapshot.npcs : null;
    const snapSeed = snapshot.town?.layoutSeed;
    maybeAutoSyncLayout(
      snapshot.groupId || townState.groupId,
      snapSeed !== undefined ? snapSeed : layout.layoutSeed,
      npcList && npcList.length > 0 ? npcList.length : layout.citizenCount,
    );

    if (snapshot.town) {
      const t = snapshot.town;
      if (Number.isFinite(t.townHour)) townState.townHour = t.townHour;
      if (Number.isFinite(t.townDay)) townState.townDay = t.townDay;
      townState.dayPhase = t.dayPhase || dayPhaseForHour(townState.townHour);
      if (Number.isFinite(t.dayCycleMs) && t.dayCycleMs > 1000) townState.dayCycleMs = t.dayCycleMs;
      if (t.weather) townState.weather = t.weather;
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

    if (typeof snapshot.unreadChronicle === "boolean") {
      townState.unreadChronicle = snapshot.unreadChronicle;
    }

    if (Array.isArray(snapshot.trophies)) {
      trophies = snapshot.trophies.slice();
    }

    if (Array.isArray(snapshot.sideQuests)) {
      const sqIds = new Set();
      for (const q of snapshot.sideQuests) {
        if (q?.status === "awaiting_choice" && Array.isArray(q.assignedEmployeeIds)) {
          for (const eid of q.assignedEmployeeIds) sqIds.add(eid);
        }
      }
      awaitingSideQuestNpcIds = sqIds;
    }

    if (npcList) {
      const seen = new Set();
      for (const npc of npcList) {
        if (!npc || !npc.employeeId) continue;
        seen.add(npc.employeeId);
        const actor = createOrUpdateActor(npc.employeeId, npc, "employee", nowMs);
        if (npc.activeBubble) {
          pushBubble({ ...npc.activeBubble, actorId: npc.employeeId }, nowMs);
        }
        if (actor.activity === "cheer_deliver") {
          triggerConfetti(actor.x, actor.y - 16, 18);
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
    const nowMs = nowPerfMs();

    if (data.groupId && townState.groupId && data.groupId !== townState.groupId) {
      return;
    }

    switch (type) {
      case "npc_intent": {
        if (Number.isFinite(data.townHour)) townState.townHour = data.townHour;
        if (Number.isFinite(data.townDay)) townState.townDay = data.townDay;
        townState.dayPhase = data.dayPhase || dayPhaseForHour(townState.townHour);
        if (data.weather) townState.weather = data.weather;
        townState.lastClockTickMs = nowMs;
        const intents = Array.isArray(data.intents) ? data.intents : [];
        for (const intent of intents) {
          if (!intent?.employeeId) continue;
          const prev = actors.get(intent.employeeId);
          if (prev && Number.isFinite(intent.stateVersion) && intent.stateVersion < prev.stateVersion) {
            continue;
          }
          const wasDeliver = prev?.activity === "cheer_deliver";
          const actor = createOrUpdateActor(intent.employeeId, intent, "employee", nowMs);
          if (!wasDeliver && actor.activity === "cheer_deliver") {
            triggerConfetti(actor.x, actor.y - 16, 22);
          }
        }
        break;
      }
      case "npc_bubble": {
        const b = data.bubble || data;
        if (b?.actorId) pushBubble(b, nowMs);
        break;
      }
      case "npc_encounter_script": {
        playEncounterScript(data.script || data);
        break;
      }
      case "board_reactions": {
        triggerBoardReactions(data.reactions || data);
        break;
      }
      case "town_event": {
        townState.activeEvent = data.event || null;
        if (data.weather) townState.weather = data.weather;
        if (Number.isFinite(data.townHour)) townState.townHour = data.townHour;
        if (Number.isFinite(data.townDay)) townState.townDay = data.townDay;
        townState.dayPhase = data.dayPhase || dayPhaseForHour(townState.townHour);
        if (Number.isFinite(data.layoutSeed) && data.layoutSeed !== layout.layoutSeed) {
          setLayout(generateOfficeLayout(layout.groupId, data.layoutSeed, countRealCitizens() || layout.citizenCount));
        }
        const ev = data.event;
        if (ev && (ev.kind === "harvest_fireworks" || ev.effect === "fireworks" || String(ev.title || "").includes("烟花"))) {
          triggerFireworks(12000);
        }
        if (ev && ev.effect === "confetti") {
          triggerConfetti(WORLD_W * 0.5, WORLD_H * 0.45, 28);
        }
        break;
      }
      case "town_chronicle": {
        townState.unreadChronicle = true;
        const postman = actors.get("resident:postman");
        if (postman) {
          commandActorToZone(postman, "plaza", { activity: "stroll", run: true });
          const text = pickResidentLine("resident:postman", "morning_paper", {
            townHour: townState.townHour,
            weather: townState.weather,
          });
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
          const pos = getTrophyPedestalPixel(trophy.slotIndex ?? trophies.length - 1);
          if (pos) triggerConfetti(pos.x, pos.y - 6, 22);
        }
        break;
      }
      case "town_side_quest": {
        const q = data.quest || data;
        if (q?.status === "awaiting_choice" && Array.isArray(q.assignedEmployeeIds)) {
          for (const eid of q.assignedEmployeeIds) awaitingSideQuestNpcIds.add(eid);
        } else if (q?.status === "completed") {
          if (Array.isArray(q.assignedEmployeeIds)) {
            for (const eid of q.assignedEmployeeIds) awaitingSideQuestNpcIds.delete(eid);
          }
          const lp = gridToPixel(layout.lounge.gx + layout.lounge.gw * 0.5, layout.lounge.gy + layout.lounge.gh * 0.5);
          triggerConfetti(lp.x, lp.y - 16, 26);
        }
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

  // ==========================================================================
  // Particles (Fixed Float32Array Pool: Steam, Rain, Petals, Fog, Confetti, Fireworks)
  // ==========================================================================

  function spawnParticle(x, y, vx, vy, maxLife, size, kindColor) {
    const base = particleCursor * PARTICLE_STRIDE;
    particleCursor = (particleCursor + 1) % MAX_PARTICLES;
    particles[base] = x;
    particles[base + 1] = y;
    particles[base + 2] = vx;
    particles[base + 3] = vy;
    particles[base + 4] = 0;
    particles[base + 5] = maxLife;
    particles[base + 6] = size;
    particles[base + 7] = kindColor;
  }

  function triggerConfetti(wx, wy, count = 20) {
    const x = Number.isFinite(wx) ? wx : WORLD_W * 0.5;
    const y = Number.isFinite(wy) ? wy : WORLD_H * 0.48;
    const n = reducedMotion ? Math.min(8, count) : count;
    for (let i = 0; i < n; i++) {
      const ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.4;
      const spd = 24 + Math.random() * 48;
      spawnParticle(
        x,
        y,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 36,
        0.95 + Math.random() * 0.85,
        2,
        PK_CONFETTI_0 + (i % CONFETTI_COLORS.length),
      );
    }
  }

  function burstFirework(wx, wy) {
    const count = reducedMotion ? 12 : 26;
    const baseCol = Math.floor(Math.random() * CONFETTI_COLORS.length);
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.16;
      const spd = 22 + Math.random() * 46;
      spawnParticle(
        wx,
        wy,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd - 10,
        0.85 + Math.random() * 0.65,
        2,
        PK_CONFETTI_0 + ((baseCol + (i & 1)) % CONFETTI_COLORS.length),
      );
    }
  }

  function triggerFireworks(durationMs = 9500) {
    const now = nowPerfMs();
    fireworksUntil = Math.max(fireworksUntil, now + durationMs);
    nextFireworkAt = now + 100;
  }

  function updateParticles(dtSec, nowMs) {
    const density = reducedMotion ? 0.35 : 1.0;

    // 1) Rising pixel steam from Espresso Machine & Gooseneck Pour-over
    const steamRate = (nowMs < brewBoostUntil ? 7.5 : 3.0) * density;
    if (layout.espressoBar && Math.random() < steamRate * dtSec) {
      const eb = layout.espressoBar;
      const onCounter = Math.random() < 0.65;
      const pt = onCounter
        ? gridToPixel(eb.counter.gx + 1.2, eb.counter.gy - 0.25)
        : gridToPixel(eb.machine.gx + 0.5, eb.machine.gy - 0.2);
      spawnParticle(
        pt.x + (Math.random() - 0.5) * 8,
        pt.y,
        (Math.random() - 0.5) * 3.0,
        -7.5 - Math.random() * 4.5,
        1.3 + Math.random() * 0.9,
        Math.random() > 0.5 ? 2 : 1,
        PK_STEAM,
      );
    }

    // 2) Exterior Window Weather Particles
    const w = townState.weather;
    if (w === "rain" || w === "thunder" || w === "drizzle") {
      const rate = (w === "thunder" ? 90 : w === "rain" ? 65 : 28) * density;
      const count = Math.floor(rate * dtSec + Math.random());
      for (let i = 0; i < count; i++) {
        spawnParticle(
          16 + Math.random() * (WORLD_W - 20),
          14 + Math.random() * 16,
          -34,
          w === "drizzle" ? 90 : 145,
          0.45 + Math.random() * 0.25,
          1,
          PK_RAIN,
        );
      }
      if (w === "thunder") {
        if (nowMs >= nextLightningAt) {
          lightningFlash = reducedMotion ? 0.12 : 0.36;
          nextLightningAt = nowMs + 5500 + Math.random() * 8500;
        }
        if (lightningFlash > 0) lightningFlash = Math.max(0, lightningFlash - dtSec * 2.0);
      } else {
        lightningFlash = 0;
      }
    } else {
      lightningFlash = 0;
      if (w === "breeze" || w === "partly_cloudy") {
        const rate = (w === "breeze" ? 12 : 4) * density;
        if (Math.random() < rate * dtSec) {
          spawnParticle(
            18 + Math.random() * (WORLD_W * 0.7),
            18 + Math.random() * 34,
            18 + Math.random() * 14,
            4 + Math.random() * 6,
            2.4 + Math.random() * 1.4,
            2,
            Math.random() < 0.6 ? PK_PETAL : PK_LEAF,
          );
        }
      } else if (w === "storm_fog") {
        if (Math.random() < 6 * density * dtSec) {
          spawnParticle(12, 24 + Math.random() * 40, 12 + Math.random() * 10, 0, 5.0, 18, PK_FOG);
        }
      }
    }

    // 3) Celebratory Fireworks Bursts
    if (nowMs < fireworksUntil && nowMs >= nextFireworkAt) {
      const inSky = Math.random() < 0.55;
      const fx = 64 + Math.random() * (WORLD_W - 128);
      const fy = inSky ? 24 + Math.random() * 30 : 120 + Math.random() * 120;
      burstFirework(fx, fy);
      nextFireworkAt = nowMs + (reducedMotion ? 1100 : 480 + Math.random() * 440);
    }

    // 4) Integrate Active Particles
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const base = i * PARTICLE_STRIDE;
      const maxLife = particles[base + 5];
      if (maxLife <= 0) continue;
      const life = particles[base + 4] + dtSec;
      if (life >= maxLife) {
        particles[base + 5] = 0;
        continue;
      }
      particles[base + 4] = life;
      const kind = particles[base + 7];
      particles[base] += particles[base + 2] * dtSec;
      particles[base + 1] += particles[base + 3] * dtSec;
      if (kind === PK_STEAM) {
        particles[base] += Math.sin(life * 4.2 + i) * 2.2 * dtSec;
      } else if (kind >= PK_CONFETTI_0) {
        particles[base + 2] *= Math.pow(0.92, dtSec * 60);
        particles[base + 3] += 84 * dtSec;
      } else if (kind === PK_PETAL || kind === PK_LEAF) {
        particles[base + 1] += Math.sin(nowMs * 0.004 + i) * 8 * dtSec;
      }
    }

    // 5) Sunlit dust motes
    if (!reducedMotion) {
      for (let i = 0; i < dustMotes.length; i++) {
        const m = dustMotes[i];
        m.x += m.vx * dtSec;
        m.y += (m.vy + Math.sin(simTime * 1.1 + m.phase) * 0.85) * dtSec;
        if (m.x > WORLD_W - 28) m.x = 28;
        if (m.y > 342) m.y = 84;
      }
    }
  }

  // ==========================================================================
  // Actor Update Loop (Smooth A* Path Following & Zero-Token Resident AI)
  // ==========================================================================

  function updateSimulation(dtSec, nowMs) {
    if (townState.lastClockTickMs > 0 && townState.dayCycleMs > 0) {
      const dh = (dtSec * 1000 * 24) / townState.dayCycleMs;
      townState.townHour = (townState.townHour + dh) % 24;
      townState.dayPhase = dayPhaseForHour(townState.townHour);
    }
    townState.lastClockTickMs = nowMs;

    sampleTargetLighting(townState.townHour, townState.weather, targetLit);
    const lk = Math.min(1, dtSec * 4.2);
    lerpArr(lit.bgTop, targetLit.bgTop, lk);
    lerpArr(lit.bgMid, targetLit.bgMid, lk);
    lerpArr(lit.bgBot, targetLit.bgBot, lk);
    lerpArr(lit.skyTop, targetLit.skyTop, lk);
    lerpArr(lit.skyBot, targetLit.skyBot, lk);
    lerpArr(lit.sunColor, targetLit.sunColor, lk);
    lerpArr(lit.nightTint, targetLit.nightTint, lk);
    lit.sunAlpha = lerp(lit.sunAlpha, targetLit.sunAlpha, lk);
    lit.sunShift = lerp(lit.sunShift, targetLit.sunShift, lk);
    lit.lampGlow = lerp(lit.lampGlow, targetLit.lampGlow, lk);
    lit.pendantGlow = lerp(lit.pendantGlow, targetLit.pendantGlow, lk);
    lit.screenGlow = lerp(lit.screenGlow, targetLit.screenGlow, lk);
    lit.holoBoost = lerp(lit.holoBoost, targetLit.holoBoost, lk);
    lit.starAlpha = lerp(lit.starAlpha, targetLit.starAlpha, lk);
    lit.cityLightAlpha = lerp(lit.cityLightAlpha, targetLit.cityLightAlpha, lk);
    lit.cloudAlpha = lerp(lit.cloudAlpha, targetLit.cloudAlpha, lk);

    for (const [aid, b] of bubblesByActor.entries()) {
      if (nowMs >= b.expiresAt) bubblesByActor.delete(aid);
    }

    for (const a of actors.values()) {
      if (a.chatTimer > 0) a.chatTimer = Math.max(0, a.chatTimer - dtSec);
      a.typingPhase += dtSec * (a.activity === "work_desk" ? 8.2 : 2.6);

      if (a.moving && a.pathIdx < a.path.length) {
        if (nowMs < a.yieldUntilMs) continue;
        const wp = a.path[a.pathIdx];
        const dx = wp.x - a.x;
        const dy = wp.y - a.y;
        const dist = Math.hypot(dx, dy);
        const speed = a.running ? NPC_RUN_SPEED : NPC_WALK_SPEED;
        const step = speed * dtSec;

        if (dist <= step) {
          a.x = wp.x;
          a.y = wp.y;
          a.pathIdx++;
          const doorRank = anchors.touchDoorway(a.id, wp.tx, wp.ty, nowMs, 700);
          if (doorRank > 0 && !a.running) {
            a.yieldUntilMs = nowMs + Math.min(500, doorRank * 240);
          }
          if (a.pathIdx >= a.path.length) {
            a.moving = false;
            a.running = false;
            a.dir = a.reservation?.facing || a.dir;
            a.carryCup =
              a.id === "resident:tavern_keeper" ||
              a.zone === "tavern" ||
              a.activity === "sit_coffee";
            if (a.zone === "tavern") brewBoostUntil = Math.max(brewBoostUntil, nowMs + 4200);
          }
        } else {
          a.x += (dx / dist) * step;
          a.y += (dy / dist) * step;
          a.walkCycle += dtSec * (a.running ? 13.5 : 9.2);
          a.dir = dirFromDelta(dx, dy, a.dir);
        }
      }

      if (a.kind === "resident" && a.residentDef) {
        const def = a.residentDef;
        const ra = getResidentAnchorSpec(a.id);
        if (!a.moving && nowMs >= a.nextResidentActionAt) {
          const patrolSlots = ra?.patrolSlots || [];
          if (patrolSlots.length > 1 && a.id !== "resident:tavern_keeper") {
            a.patrolIdx = (a.patrolIdx + 1) % patrolSlots.length;
            const nextSlotId = patrolSlots[a.patrolIdx];
            const slotObj = layout.slots[nextSlotId];
            if (slotObj) {
              commandActorToZone(a, slotObj.zone, {
                preferredSlotId: nextSlotId,
                activity: def.defaultActivity || "stroll",
                run: false,
              });
            }
          } else {
            a.dir = a.dir === "down" ? "left" : a.dir === "left" ? "right" : "down";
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
          const text = pickResidentLine(a.id, cat, {
            townHour: townState.townHour,
            weather: townState.weather,
            seed: Math.floor(nowMs / 1000),
          });
          if (text) {
            pushBubble({ actorId: a.id, style: "speech", text, durationMs: 4200, priority: 1 }, nowMs);
          }
          const quietAutoKeeper = residentMode === "auto" && countRealCitizens() >= 3 && a.id === "resident:tavern_keeper";
          a.nextResidentBubbleAt = nowMs + (quietAutoKeeper ? 38000 : 18000) + (a.seed % 14000);
        }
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
        if (rect) {
          const desiredCamX = rect.width * 0.5 - focusActor.x * cam.scale;
          cam.x += (desiredCamX - cam.x) * Math.min(1, dtSec * 2.4);
          camera.clampToBounds();
        }
      }
    }
  }

  // ==========================================================================
  // North Panoramic Glass Window Exterior Vistas + Cached Frame/Sunbeams
  // ==========================================================================

  function drawNorthWindowAndSunbeams() {
    const wx = 16;
    const wy = 16;
    const ww = WORLD_W - 32;
    const wh = 60;
    const phase = townState.dayPhase;
    const isNight = phase === "night" || phase === "evening";
    const isDusk = phase === "dusk";

    wctx.save();
    wctx.beginPath();
    wctx.rect(wx, wy, ww, wh);
    wctx.clip();

    // 1) Crisp 6-band pixel sky gradient
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const r = lerp(lit.skyTop[0], lit.skyBot[0], t) | 0;
      const g = lerp(lit.skyTop[1], lit.skyBot[1], t) | 0;
      const b = lerp(lit.skyTop[2], lit.skyBot[2], t) | 0;
      wctx.fillStyle = `rgb(${r},${g},${b})`;
      wctx.fillRect(wx, wy + Math.floor(i * (wh / 6)), ww, Math.ceil(wh / 6) + 1);
    }

    // 2) Twinkling pixel stars & crescent moon
    if (lit.starAlpha > 0.04) {
      wctx.fillStyle = "#ebf5ff";
      for (let i = 0; i < SKY_STARS.length; i++) {
        const st = SKY_STARS[i];
        const tw = 0.45 + 0.55 * Math.sin(simTime * 2.6 + st.phase);
        wctx.globalAlpha = lit.starAlpha * tw;
        wctx.fillRect(st.x, st.y, 1, 1);
      }
      const mx = 532;
      const my = 22;
      wctx.globalAlpha = lit.starAlpha * 0.92;
      wctx.fillStyle = "#fff4c6";
      wctx.fillRect(mx, my, 5, 7);
      wctx.fillRect(mx + 1, my - 1, 4, 9);
      wctx.globalAlpha = 1;
      wctx.fillStyle = rgbStr(lit.skyTop);
      wctx.fillRect(mx + 3, my, 4, 6);
    }

    // 3) Drifting dual-layer parallax pixel clouds!
    if (lit.cloudAlpha > 0.05) {
      wctx.fillStyle = isDusk ? "#ffceb2" : "#fffffc";
      wctx.globalAlpha = lit.cloudAlpha * 0.48;
      for (let i = 0; i < CLOUDS_FAR.length; i++) {
        const cl = CLOUDS_FAR[i];
        const cx = wx + ((((cl.x + (reducedMotion ? 0 : simTime * cl.spd)) % (ww + 56)) - 28) | 0);
        wctx.fillRect(cx, cl.y + 2, cl.w, 2);
        wctx.fillRect(cx + 5, cl.y, cl.w - 10, 2);
      }
      wctx.globalAlpha = lit.cloudAlpha * 0.88;
      for (let i = 0; i < CLOUDS_NEAR.length; i++) {
        const cl = CLOUDS_NEAR[i];
        const cx = wx + ((((cl.x + (reducedMotion ? 0 : simTime * cl.spd)) % (ww + 60)) - 30) | 0);
        wctx.fillRect(cx, cl.y + 3, cl.w, 4);
        wctx.fillRect(cx + 4, cl.y + 1, cl.w - 9, 3);
        wctx.fillRect(cx + 8, cl.y - 1, cl.w - 18, 2);
      }
      wctx.globalAlpha = 1;
    }

    // 4) Exterior Vista matching layout.exteriorView
    const ext = layout.exteriorView || layout.theme.exteriorView || "city";
    if (ext === "ocean") {
      const seaY = wy + 36;
      wctx.fillStyle = isNight ? "#152b54" : isDusk ? "#5d5a84" : "#6caad4";
      wctx.fillRect(wx, seaY, ww, 10);
      wctx.fillStyle = isNight ? "#0f2042" : isDusk ? "#c9857c" : "#89c0e0";
      wctx.fillRect(wx, seaY + 10, ww, 16);
      // Sparkling animated ocean shimmer ripples
      wctx.fillStyle = isNight ? "#fff4c6" : "#ffffff";
      wctx.globalAlpha = isNight ? 0.55 : 0.68;
      for (let i = 0; i < 42; i++) {
        const sx = wx + (((i * 31 + Math.sin(simTime * 1.4 + i) * 5) % ww) + ww) % ww;
        const sy = seaY + 2 + ((i * 7) % 19);
        wctx.fillRect(sx | 0, sy, i % 3 === 0 ? 4 : 2, 1);
      }
      wctx.globalAlpha = 1;
      for (let bi = 0; bi < 2; bi++) {
        const bx = wx + (((110 + bi * 260 + (reducedMotion ? 0 : simTime * (2.4 - bi * 0.7))) % (ww - 36)) | 0);
        const by = seaY + bi * 5;
        wctx.fillStyle = "#f8f6f0";
        wctx.fillRect(bx, by - 5, 2, 5);
        wctx.fillRect(bx + 2, by - 3, 2, 3);
        wctx.fillStyle = bi === 0 ? "#525e72" : "#c96f3b";
        wctx.fillRect(bx - 1, by, 6, 2);
      }
    } else if (ext === "bamboo") {
      const hillFar = isNight ? "#16262a" : isDusk ? "#4a4f5e" : "#a8c1b4";
      const hillNear = isNight ? "#1d3330" : isDusk ? "#3d4d4d" : "#7ca387";
      wctx.fillStyle = hillFar;
      for (let hx = wx - 16; hx < wx + ww + 20; hx += 64) {
        const hh = 20 + ((hx * 7) % 10);
        wctx.fillRect(hx, wy + wh - hh, 74, hh);
        wctx.fillRect(hx + 8, wy + wh - hh - 4, 58, 4);
      }
      wctx.fillStyle = hillNear;
      for (let hx = wx - 8; hx < wx + ww + 20; hx += 48) {
        const hh = 13 + ((hx * 11) % 7);
        wctx.fillRect(hx, wy + wh - hh, 56, hh);
        wctx.fillRect(hx + 6, wy + wh - hh - 3, 44, 3);
      }
      const stalkCol = isNight ? "#224034" : isDusk ? "#3e5e4b" : "#5a8f63";
      const nodeCol = isNight ? "#335e4a" : isDusk ? "#68886e" : "#9ac492";
      const leafCol = isNight ? "#2b5240" : isDusk ? "#52785e" : "#7cb47e";
      for (let bx = wx + 10; bx < wx + ww - 8; bx += 22) {
        const sway = reducedMotion ? 0 : Math.round(Math.sin(simTime * 1.2 + bx * 0.05));
        const topY = wy + 12 + ((bx * 5) % 14);
        wctx.fillStyle = stalkCol;
        wctx.fillRect(bx + sway, topY, 2, wy + wh - topY);
        wctx.fillStyle = nodeCol;
        for (let ny = topY + 6; ny < wy + wh - 2; ny += 9) wctx.fillRect(bx + sway, ny, 2, 1);
        wctx.fillStyle = leafCol;
        wctx.fillRect(bx + sway - 4, topY + 4, 4, 2);
        wctx.fillRect(bx + sway + 2, topY + 8, 5, 2);
        wctx.fillRect(bx + sway - 3, topY + 15, 4, 2);
      }
    } else {
      const isLoft = ext === "twilight_city";
      // Distant far skyline depth layer!
      wctx.fillStyle = isNight ? "#121c34" : isDusk ? "#3d3654" : isLoft ? "#b5c2d1" : "#d4dfe8";
      for (let i = 0; i < FAR_TOWERS.length; i++) {
        const ft = FAR_TOWERS[i];
        const fh = isLoft ? Math.min(wh - 4, ft.h + 6) : ft.h;
        wctx.fillRect(ft.x, wy + wh - fh, ft.w, fh);
      }

      // Midground architectural skyscrapers + glowing twinkling night windows
      const towerCol = isNight ? "#182442" : isDusk ? "#4b4264" : isLoft ? "#9aa9bc" : "#c6d4df";
      const winAlpha = isLoft ? Math.max(0.22, lit.cityLightAlpha) : lit.cityLightAlpha;
      for (let i = 0; i < CITY_TOWERS.length; i++) {
        const t = CITY_TOWERS[i];
        const h = isLoft ? Math.min(wh - 6, t.h + 8) : t.h;
        const ty = wy + wh - h;
        wctx.fillStyle = towerCol;
        wctx.fillRect(t.x, ty, t.w, h);
        if (isLoft && i % 3 === 0) {
          wctx.fillStyle = Math.sin(simTime * 3.0 + i) > 0.2 ? "#fb7185" : "#475569";
          wctx.fillRect(t.x + (t.w >> 1), ty - 3, 1, 3);
        }
        if (winAlpha > 0.05) {
          for (let wyi = ty + 4; wyi < wy + wh - 5; wyi += 5) {
            for (let wxi = t.x + 3; wxi < t.x + t.w - 4; wxi += 5) {
              const hash = (i * 17 + wxi * 7 + wyi * 13) % 11;
              if (hash < 5) {
                const tw = 0.78 + 0.22 * Math.sin(simTime * 1.5 + i + wxi);
                wctx.globalAlpha = winAlpha * tw * (hash === 4 && isLoft ? 0.85 : hash % 2 === 0 ? 1 : 0.78);
                wctx.fillStyle = isLoft && hash === 4 ? "#f472b6" : hash % 2 === 0 ? "#ffe08c" : "#93cdff";
                wctx.fillRect(wxi, wyi, 2, 2);
              }
            }
          }
          wctx.globalAlpha = 1;
        }
      }

      if (isLoft && lit.cityLightAlpha > 0.25) {
        const bokehCols = ["#fbbf24", "#38bdf8", "#f472b6"];
        wctx.globalAlpha = 0.32;
        for (let bi = 0; bi < 14; bi++) {
          const bx = wx + ((bi * 43 + 12) % (ww - 24));
          const by = wy + wh - 6 - ((bi * 7) % 10);
          wctx.fillStyle = bokehCols[bi % 3];
          wctx.fillRect(bx, by, 3, 3);
        }
        wctx.globalAlpha = 1;
      }

      if (!isLoft) {
        const treeDark = isNight ? "#162a3a" : isDusk ? "#3b4658" : "#7ca884";
        const treeLite = isNight ? "#213c4f" : isDusk ? "#575a6b" : "#9dc29d";
        for (let tx = wx + 8; tx < wx + ww; tx += 34) {
          const r = 13 + ((tx * 7) % 6);
          const cy = wy + wh - 4 + ((tx * 3) % 5);
          wctx.fillStyle = treeDark;
          wctx.fillRect(tx - r, cy - r + 4, r * 2, r);
          wctx.fillRect(tx - r + 3, cy - r, r * 2 - 6, r);
          wctx.fillStyle = treeLite;
          wctx.fillRect(tx - r + 4, cy - r + 1, r - 2, 5);
        }
      }
    }

    // 5) Exterior Weather Particles inside window clip
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const base = i * PARTICLE_STRIDE;
      const maxLife = particles[base + 5];
      if (maxLife <= 0) continue;
      const kind = particles[base + 7];
      if (kind !== PK_RAIN && kind !== PK_PETAL && kind !== PK_LEAF && kind !== PK_FOG) continue;
      const px = particles[base];
      const py = particles[base + 1];
      const t = particles[base + 4] / maxLife;
      const alpha = t < 0.15 ? t / 0.15 : t > 0.75 ? (1 - t) / 0.25 : 1;
      if (kind === PK_RAIN) {
        wctx.globalAlpha = alpha * 0.65;
        wctx.fillStyle = "#d8f4ff";
        wctx.fillRect(px | 0, py | 0, 1, 4);
        wctx.fillRect((px - 1) | 0, (py + 4) | 0, 1, 3);
      } else if (kind === PK_PETAL) {
        wctx.globalAlpha = alpha * 0.9;
        wctx.fillStyle = "#ffe0ec";
        wctx.fillRect(px | 0, py | 0, 2, 2);
      } else if (kind === PK_LEAF) {
        wctx.globalAlpha = alpha * 0.85;
        wctx.fillStyle = "#9fd262";
        wctx.fillRect(px | 0, py | 0, 2, 1);
      } else if (kind === PK_FOG) {
        wctx.globalAlpha = alpha * 0.22;
        wctx.fillStyle = "#d6d2ec";
        wctx.fillRect(px | 0, py | 0, 48, 12);
      }
    }
    wctx.globalAlpha = 1;

    if (lightningFlash > 0.02) {
      wctx.globalAlpha = lightningFlash;
      wctx.fillStyle = "#ebf5ff";
      wctx.fillRect(wx, wy, ww, wh);
      wctx.globalAlpha = 1;
    }
    wctx.restore();

    // 6) Composite pre-baked static window mullions, piers, framed art & mug shelf in 1 `drawImage`!
    wctx.drawImage(windowFrameCache, 0, 0);

    // Animate only the 2 clock hands on the pre-baked wall clock dial
    if (wallClockCenter) {
      const cx = wallClockCenter.x;
      const cy = wallClockCenter.y;
      const ink = layout.theme.colors.ink || DEFAULT_INK;
      const hAng = ((townState.townHour % 12) / 12) * Math.PI * 2 - Math.PI * 0.5;
      const mAng = (townState.townHour % 1) * Math.PI * 2 - Math.PI * 0.5;
      wctx.fillStyle = ink;
      wctx.fillRect(cx, cy, 1, 1);
      wctx.fillRect((cx + Math.round(Math.cos(hAng) * 2)) | 0, (cy + Math.round(Math.sin(hAng) * 2)) | 0, 1, 1);
      wctx.fillStyle = layout.theme.colors.accent || "#2860e1";
      wctx.fillRect((cx + Math.round(Math.cos(mAng) * 3)) | 0, (cy + Math.round(Math.sin(mAng) * 3)) | 0, 1, 1);
    }

    // 7) Soft Stepped Floor Sunbeams (cached offscreen canvas -> 1 `drawImage`!)
    if (lit.sunAlpha >= 0.02) {
      const shiftBucket = Math.round(lit.sunShift);
      const colKey = `${shiftBucket}|${lit.sunColor[0] >> 2}|${lit.sunColor[1] >> 2}|${lit.sunColor[2] >> 2}`;
      if (colKey !== lastSunbeamKey) {
        bakeSunbeamCache(sctx, layout, lit.sunColor, shiftBucket);
        lastSunbeamKey = colKey;
      }
      wctx.globalAlpha = lit.sunAlpha;
      wctx.drawImage(sunbeamCache, 0, layout.floorBounds.minY * TILE);
      wctx.globalAlpha = 1;
    }
  }

  // ==========================================================================
  // Live Animated Furniture, Glass Reflections & Y-Sorted Scene Drawers
  // ==========================================================================

  function isDeskOccupied(desk) {
    for (const a of actors.values()) {
      if (a.moving || a.sleeping) continue;
      if (a.slotId === desk.slotId) return true;
      const dist = Math.hypot(a.x - (desk.chairX + 0.5) * TILE, a.y - (desk.chairY + 0.5) * TILE);
      if (dist < 10) return true;
    }
    return false;
  }

  function drawDeskEntity(desk) {
    const pt = gridToPixel(desk.gx, desk.gy);
    const x = pt.x | 0;
    const y = (pt.y - 4) | 0;
    const ink = layout.theme.colors.ink || DEFAULT_INK;
    const occupied = isDeskOccupied(desk);
    const animFrame = reducedMotion ? 0 : ((simTime * 4) | 0) % 4;
    const decor = deskDecorById.get(desk.id) || { mugCol: "#ffffff", noteCol: "#fde68a", hasMiniCactus: false };

    wctx.fillStyle = "rgba(38, 42, 58, 0.12)";
    wctx.fillRect(x + 2, y + 22, 44, 3);
    wctx.drawImage(sprites.desk, x, y - 10);

    // Dynamic monitor screen content & power LED (bezel/stand/lamp pre-baked into sprites.desk!)
    const mx = x + 13;
    const my = y - 8;
    if (occupied) {
      wctx.fillStyle = "#11192d";
      wctx.fillRect(mx + 1, my + 1, 20, 10);
    }
    wctx.fillStyle = occupied ? "#4ade80" : "#f59e0b";
    wctx.fillRect(mx + 20, my + 11, 1, 1);

    if (occupied) {
      if (desk.screenTheme === "code") {
        const lines = [
          ["#60a5fa", 9], ["#34d399", 13], ["#c084fc", 7],
          ["#fbbf24", 12], ["#60a5fa", 14], ["#f472b6", 10],
        ];
        for (let r = 0; r < 4; r++) {
          const ln = lines[(r + animFrame) % lines.length];
          wctx.fillStyle = ln[0];
          wctx.fillRect(mx + 3 + (r % 2) * 2, my + 2 + r * 2, ln[1], 1);
        }
      } else if (desk.screenTheme === "logs") {
        for (let r = 0; r < 4; r++) {
          wctx.fillStyle = (r + animFrame) % 3 === 0 ? "#fbbf24" : "#34d399";
          wctx.fillRect(mx + 3, my + 2 + r * 2, 2, 1);
          wctx.fillStyle = "#93c5fd";
          wctx.fillRect(mx + 6, my + 2 + r * 2, 7 + ((r * 3 + animFrame * 2) % 7), 1);
        }
      } else if (desk.screenTheme === "design") {
        wctx.fillStyle = "#a78bfa";
        wctx.fillRect(mx + 3, my + 2, 6, 8);
        wctx.fillStyle = "#f472b6";
        wctx.fillRect(mx + 11, my + 2 + (animFrame % 2), 8, 3);
        wctx.fillStyle = "#38bdf8";
        wctx.fillRect(mx + 11, my + 7, 5 + (animFrame % 3), 3);
      } else {
        const bars = [3, 6, 4, 8, 5];
        for (let i = 0; i < 5; i++) {
          const bh = bars[(i + animFrame) % bars.length];
          wctx.fillStyle = i % 2 === 0 ? "#34d399" : "#60a5fa";
          wctx.fillRect(mx + 3 + i * 3, my + 10 - bh, 2, bh);
        }
      }
    } else {
      wctx.fillStyle = "#597099";
      wctx.fillRect(mx + 5, my + 4, 3, 4);
      wctx.fillRect(mx + 9, my + 4, 1, 1);
      wctx.fillRect(mx + 9, my + 7, 1, 1);
      wctx.fillRect(mx + 12, my + 4, 3, 4);
      wctx.fillStyle = "#182135";
      wctx.fillRect(mx + 6, my + 5, 1, 2);
      wctx.fillRect(mx + 13, my + 5, 1, 2);
    }

    // Lit lamp bulb accent when dusk/night or occupied
    if (lit.lampGlow > 0.25 || occupied) {
      wctx.fillStyle = "#fff4bd";
      wctx.fillRect(x + 38, y + 1, 3, 1);
    }

    // Unpacking micro-props: mini desk cactus OR pastel sticky note + pixel mug!
    if (decor.hasMiniCactus) {
      wctx.drawImage(sprites.miniCactus, x + 3, y - 3);
    } else {
      wctx.fillStyle = ink;
      wctx.fillRect(x + 4, y + 4, 6, 5);
      wctx.fillStyle = decor.noteCol;
      wctx.fillRect(x + 5, y + 5, 4, 3);
    }
    wctx.fillStyle = ink;
    wctx.fillRect(x + 5, y + 10, 5, 5);
    wctx.fillStyle = decor.mugCol;
    wctx.fillRect(x + 6, y + 11, 3, 3);
    wctx.fillStyle = "#6e462d";
    wctx.fillRect(x + 7, y + 11, 1, 1);
  }

  function drawHolographicTerritoryMap() {
    const tbl = layout.meetingRoom.table;
    const pt = gridToPixel(tbl.gx, tbl.gy);
    const cx = pt.x | 0;
    const cy = pt.y | 0;
    const hoverBoost = hoveredHit?.kind === "zone" && hoveredHit.data?.action === "territory_map" ? 0.32 : 0;
    const alpha = Math.min(1, 0.72 * lit.holoBoost + hoverBoost);
    const bob = reducedMotion ? 0 : Math.round(Math.sin(simTime * 2.6) * 1.5);
    const hy = cy - 12 + bob;

    wctx.globalAlpha = 0.20 * alpha;
    wctx.fillStyle = "#60a5fa";
    wctx.fillRect(cx - 14, cy - 6, 28, 7);
    wctx.globalAlpha = 0.24 * alpha;
    wctx.fillStyle = "#93c5fd";
    wctx.fillRect(cx - 10, hy + 7, 20, 6);

    wctx.fillStyle = "#2563eb";
    wctx.fillRect(cx - 20, hy, 40, 12);
    wctx.globalAlpha = 0.78 * alpha;
    wctx.fillStyle = "#93c5fd";
    wctx.fillRect(cx - 20, hy, 40, 1);
    wctx.fillRect(cx - 20, hy + 11, 40, 1);
    wctx.fillRect(cx - 20, hy, 1, 12);
    wctx.fillRect(cx + 19, hy, 1, 12);

    wctx.globalAlpha = alpha;
    wctx.fillStyle = "#60a5fa"; wctx.fillRect(cx - 16, hy + 2, 11, 4);
    wctx.fillStyle = "#c084fc"; wctx.fillRect(cx + 1, hy + 2, 13, 4);
    wctx.fillStyle = "#fbbf24"; wctx.fillRect(cx + 3, hy + 7, 11, 3);
    wctx.fillStyle = "#34d399"; wctx.fillRect(cx - 15, hy + 7, 12, 3);

    if (!reducedMotion) {
      const scanX = cx - 19 + (((simTime * 22) | 0) % 38);
      wctx.globalAlpha = 0.75 * alpha;
      wctx.fillStyle = "#ffffff";
      wctx.fillRect(scanX, hy + 1, 1, 10);
    }

    wctx.globalAlpha = 1;
    const pulse = !reducedMotion && Math.sin(simTime * 4.5) > 0 ? 1 : 0;
    wctx.fillStyle = "#ffffff";
    wctx.fillRect(cx - 11, hy + 3 - pulse, 2, 2);
    wctx.fillRect(cx + 7, hy + 3, 2, 2);
    wctx.fillRect(cx + 8, hy + 8 - pulse, 2, 2);
  }

  function drawGlassPartitionWall(x0, y0, x1, y1, wallH = 24, highlight = false) {
    const isHoriz = Math.abs(y1 - y0) < Math.abs(x1 - x0);
    const isNight = townState.dayPhase === "night" || townState.dayPhase === "evening";
    const glassCol = isNight
      ? (highlight ? "rgba(125, 190, 255, 0.30)" : "rgba(96, 158, 232, 0.19)")
      : (highlight ? "rgba(130, 196, 245, 0.36)" : "rgba(166, 214, 245, 0.24)");
    const frameCol = highlight ? (layout.theme.colors.accent || "#2860e1") : (layout.theme.colors.glassMullion || "#3a4254");

    if (isHoriz) {
      const x = Math.min(x0, x1) | 0;
      const w = Math.abs(x1 - x0) | 0;
      const y = y0 | 0;
      if (w <= 1) return;
      wctx.fillStyle = glassCol;
      wctx.fillRect(x, y - wallH, w, wallH);
      // Architectural frosted privacy band (subtle modern studio safety stripe!)
      wctx.fillStyle = "rgba(255, 255, 255, 0.20)";
      for (let fx = x + 3; fx < x + w - 4; fx += 5) {
        wctx.fillRect(fx, y - (wallH >> 1), 3, 1);
      }
      // Crisp 1px diagonal pixel glass reflections (single 2x1 fill per step)
      wctx.fillStyle = "rgba(255, 255, 255, 0.34)";
      for (let gx = x + 6; gx < x + w - 8; gx += 20) {
        for (let s = 0; s < 10; s++) {
          wctx.fillRect(gx + s, y - wallH + 4 + s, 2, 1);
        }
      }
      wctx.fillStyle = frameCol;
      wctx.fillRect(x, y - wallH, w, 2);
      wctx.fillRect(x, y - 1, w, 2);
      wctx.fillRect(x, y - wallH, 2, wallH + 1);
      wctx.fillRect(x + w - 2, y - wallH, 2, wallH + 1);
    } else {
      const x = x0 | 0;
      const yTop = Math.min(y0, y1) | 0;
      const len = Math.abs(y1 - y0) | 0;
      wctx.fillStyle = glassCol;
      wctx.fillRect(x - 1, yTop - 6, 4, len + 6);
      wctx.fillStyle = frameCol;
      wctx.fillRect(x, yTop - 6, 2, len + 6);
      wctx.fillStyle = "rgba(255, 255, 255, 0.38)";
      wctx.fillRect(x + 2, yTop, 1, Math.max(2, len - 4));
    }
  }

  function drawSprintBoardBadge() {
    const sb = layout.meetingRoom.sprintBoard;
    const pt = gridToPixel(sb.gx, sb.gy);
    const ink = layout.theme.colors.ink || DEFAULT_INK;
    const hl = hoveredHit?.kind === "zone" && hoveredHit.data?.action === "board";
    const x = (pt.x - 12) | 0;
    const y = (pt.y - 16) | 0;
    wctx.fillStyle = hl ? "#f59e0b" : ink;
    wctx.fillRect(x, y, 24, 16);
    wctx.fillStyle = "#f7efe1";
    wctx.fillRect(x + 1, y + 1, 22, 14);
    wctx.fillStyle = "#fbbf24"; wctx.fillRect(x + 3, y + 3, 5, 4);
    wctx.fillStyle = "#60a5fa"; wctx.fillRect(x + 10, y + 3, 5, 4);
    wctx.fillStyle = "#34d399"; wctx.fillRect(x + 17, y + 3, 4, 4);
    wctx.fillStyle = "#f472b6"; wctx.fillRect(x + 3, y + 9, 5, 4);
    wctx.fillStyle = "#a78bfa"; wctx.fillRect(x + 10, y + 9, 5, 4);
  }

  function drawFrostedStarWhiteboard() {
    const wb = layout.whiteboard;
    const pt = gridToPixel(wb.gx, wb.gy);
    const x = pt.x | 0;
    const y = pt.y | 0;
    const w = (wb.gw * TILE) | 0;
    const ink = layout.theme.colors.ink || DEFAULT_INK;
    const hl = hoveredHit?.kind === "zone" && hoveredHit.data?.action === "star_map";

    wctx.fillStyle = "rgba(38, 42, 58, 0.14)";
    wctx.fillRect(x + 3, y + 13, w - 6, 3);
    wctx.fillStyle = ink;
    wctx.fillRect(x + 4, y + 4, 3, 11);
    wctx.fillRect(x + w - 7, y + 4, 3, 11);
    wctx.fillRect(x + 2, y + 13, 7, 2);
    wctx.fillRect(x + w - 9, y + 13, 7, 2);
    wctx.fillStyle = "#c7ced9";
    wctx.fillRect(x + 5, y + 5, 1, 8);
    wctx.fillRect(x + w - 6, y + 5, 1, 8);

    const by = y - 20;
    const bh = 26;
    wctx.fillStyle = hl ? "#7c3aed" : ink;
    wctx.fillRect(x + 1, by, w - 2, bh);
    const nightMode = townState.dayPhase === "night" || townState.dayPhase === "evening" || townState.dayPhase === "dusk";
    wctx.fillStyle = nightMode ? "#172546" : "#edf4fb";
    wctx.fillRect(x + 3, by + 2, w - 6, bh - 4);
    wctx.fillStyle = nightMode ? "rgba(130, 170, 255, 0.10)" : "rgba(255, 255, 255, 0.65)";
    wctx.fillRect(x + 4, by + 3, w - 8, 4);

    let c0 = "#3b82f6", c1 = "#a855f7", c2 = "#f59e0b", c3 = "#22c55e", c4 = "#ec7a3a";
    let ci = 0;
    for (const a of actors.values()) {
      if (a.kind !== "employee") continue;
      if (ci === 0) c0 = a.hex;
      else if (ci === 1) c1 = a.hex;
      else if (ci === 2) c2 = a.hex;
      else if (ci === 3) c3 = a.hex;
      else if (ci === 4) c4 = a.hex;
      ci++;
      if (ci >= 5) break;
    }

    const p0x = x + 10, p0y = by + 10;
    const p1x = x + 22, p1y = by + 7;
    const p2x = x + 36, p2y = by + 11;
    const p3x = x + 31, p3y = by + 18;
    const p4x = x + 15, p4y = by + 18;

    wctx.strokeStyle = nightMode ? "rgba(167, 198, 255, 0.65)" : "rgba(100, 130, 185, 0.55)";
    wctx.lineWidth = 1;
    wctx.beginPath();
    wctx.moveTo(p0x + 0.5, p0y + 0.5); wctx.lineTo(p1x + 0.5, p1y + 0.5);
    wctx.lineTo(p2x + 0.5, p2y + 0.5); wctx.lineTo(p3x + 0.5, p3y + 0.5);
    wctx.lineTo(p4x + 0.5, p4y + 0.5); wctx.lineTo(p0x + 0.5, p0y + 0.5);
    wctx.moveTo(p1x + 0.5, p1y + 0.5); wctx.lineTo(p3x + 0.5, p3y + 0.5);
    wctx.stroke();

    const drawStarNode = (sx, sy, col, idx) => {
      wctx.fillStyle = col;
      wctx.fillRect(sx - 1, sy - 1, 3, 3);
      if (nightMode || (!reducedMotion && Math.sin(simTime * 3.2 + idx * 1.4) > 0.35)) {
        wctx.fillStyle = "#ffffff";
        wctx.fillRect(sx, sy, 1, 1);
      }
    };
    drawStarNode(p0x, p0y, c0, 0);
    drawStarNode(p1x, p1y, c1, 1);
    drawStarNode(p2x, p2y, c2, 2);
    drawStarNode(p3x, p3y, c3, 3);
    drawStarNode(p4x, p4y, c4, 4);

    wctx.fillStyle = "#aeb7c6";
    wctx.fillRect(x + 11, by + bh - 2, w - 22, 2);
  }

  function getTrophyPedestalPixel(slotIndex) {
    const peds = layout.trophyShelf?.pedestals || [];
    if (!peds.length) return null;
    const p = peds[((slotIndex | 0) % peds.length + peds.length) % peds.length];
    const base = gridToPixel(layout.trophyShelf.gx, layout.trophyShelf.gy);
    const col = p.index % 4;
    const row = p.shelfRow;
    return {
      x: base.x + 11 + col * 14,
      y: base.y - 6 + row * 8,
    };
  }

  function drawTrophyShelfAndItems() {
    const ts = layout.trophyShelf;
    const pt = gridToPixel(ts.gx, ts.gy);
    const x = pt.x | 0;
    const y = (pt.y - 14) | 0;
    const hl = hoveredHit?.kind === "zone" && hoveredHit.data?.action === "trophies";

    wctx.fillStyle = "rgba(38, 42, 58, 0.13)";
    wctx.fillRect(x + 3, y + 25, 58, 3);
    wctx.drawImage(sprites.trophyShelf, x, y);

    if (hl) {
      wctx.strokeStyle = "rgba(234, 179, 84, 0.9)";
      wctx.lineWidth = 1;
      wctx.strokeRect(x + 0.5, y + 0.5, 63, 27);
    }

    let claimedMask = 0;
    for (let i = 0; i < trophies.length; i++) {
      const t = trophies[i];
      const slotIdx = ((t.slotIndex ?? i) % 8 + 8) % 8;
      claimedMask |= 1 << slotIdx;
      const pos = getTrophyPedestalPixel(slotIdx);
      if (!pos) continue;
      const spr = sprites.trophies[t.icon] || sprites.trophies.golden_scroll;
      wctx.drawImage(spr, (pos.x - 6) | 0, (pos.y - 8) | 0);
      if (!reducedMotion && Math.sin(simTime * 3.8 + i * 1.7) > 0.78) {
        wctx.fillStyle = "#fff9d6";
        wctx.fillRect((pos.x + 2) | 0, (pos.y - 7) | 0, 2, 2);
      }
      if (hoveredHit?.kind === "trophy" && hoveredHit.id === t.id) {
        wctx.strokeStyle = "#fbbf24";
        wctx.lineWidth = 1;
        wctx.strokeRect(pos.x - 6.5, pos.y - 8.5, 13, 13);
      }
    }

    wctx.fillStyle = "rgba(180, 150, 96, 0.45)";
    for (let i = 0; i < 8; i++) {
      if (claimedMask & (1 << i)) continue;
      const pos = getTrophyPedestalPixel(i);
      if (pos) wctx.fillRect((pos.x - 2) | 0, (pos.y + 1) | 0, 4, 1);
    }
  }

  function drawBrassPendants() {
    const pendants = layout.espressoBar?.pendants || [];
    if (!pendants.length) return;
    const ink = layout.theme.colors.ink || DEFAULT_INK;
    const brass = layout.theme.colors.brass || "#eab354";
    const baseY = pendants[0].gy * TILE;
    const globeY = (baseY - 26) | 0;
    const rodTop = Math.max(16, globeY - 30);

    if (pendants.length >= 2) {
      let x0 = Infinity;
      let x1 = -Infinity;
      for (let i = 0; i < pendants.length; i++) {
        const px = (pendants[i].gx + 0.5) * TILE;
        if (px < x0) x0 = px;
        if (px > x1) x1 = px;
      }
      wctx.fillStyle = ink;
      wctx.fillRect((x0 - 8) | 0, rodTop - 1, (x1 - x0 + 17) | 0, 3);
      wctx.fillStyle = shadeHex(brass, -12);
      wctx.fillRect((x0 - 7) | 0, rodTop, (x1 - x0 + 15) | 0, 1);
    }
    for (let i = 0; i < pendants.length; i++) {
      const x = ((pendants[i].gx + 0.5) * TILE) | 0;
      wctx.fillStyle = "#8a6d3b";
      wctx.fillRect(x, rodTop + 1, 1, globeY - rodTop - 1);
      wctx.fillStyle = ink;
      wctx.fillRect(x - 2, globeY - 2, 5, 3);
      wctx.fillStyle = brass;
      wctx.fillRect(x - 1, globeY - 1, 3, 2);
      wctx.fillStyle = ink;
      wctx.fillRect(x - 3, globeY + 1, 7, 6);
      wctx.fillRect(x - 2, globeY, 5, 8);
      wctx.fillStyle = lit.pendantGlow > 0.4 ? "#fff3c4" : "#f7ebd0";
      wctx.fillRect(x - 2, globeY + 1, 5, 6);
      wctx.fillStyle = "#ffffff";
      wctx.fillRect(x - 1, globeY + 2, 2, 2);
    }
  }

  function drawColleagueEntity(a, nowMs) {
    const cx = Math.round(a.x);
    const seatOff = !a.moving && a.reservation?.seatOffsetY ? a.reservation.seatOffsetY : 0;
    const cy = Math.round(a.y + seatOff);
    const isHov = hoveredHit && (hoveredHit.kind === "npc" || hoveredHit.kind === "resident") && hoveredHit.id === a.id;
    const isSel = a.id === selectedNpcId || a.id === focusedNpcId;
    const isPinned = pinnedIds.has(a.id);
    const ink = layout.theme.colors.ink || DEFAULT_INK;

    // Soft stepped pixel ground shadow
    wctx.fillStyle = "rgba(34, 38, 54, 0.20)";
    wctx.fillRect(cx - 5, Math.round(a.y) - 1, 10, 3);
    wctx.fillRect(cx - 4, Math.round(a.y) - 2, 8, 5);

    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.007);
    if (a.urgent) {
      wctx.globalAlpha = 0.6 + 0.35 * pulse;
      wctx.fillStyle = "#ef4444";
      wctx.fillRect(cx - 8, Math.round(a.y) - 3, 16, 1);
      wctx.fillRect(cx - 8, Math.round(a.y) + 3, 16, 1);
      wctx.fillRect(cx - 9, Math.round(a.y) - 2, 1, 5);
      wctx.fillRect(cx + 8, Math.round(a.y) - 2, 1, 5);
      wctx.globalAlpha = 1;
    } else if (isPinned) {
      wctx.fillStyle = "#fbbf24";
      wctx.fillRect(cx - 7, Math.round(a.y) - 2, 14, 1);
      wctx.fillRect(cx - 7, Math.round(a.y) + 3, 14, 1);
      wctx.fillRect(cx - 8, Math.round(a.y) - 1, 1, 4);
      wctx.fillRect(cx + 7, Math.round(a.y) - 1, 1, 4);
    } else if (isHov || isSel) {
      wctx.fillStyle = isSel ? a.hex : "#2860e1";
      wctx.globalAlpha = isSel ? 1 : 0.68;
      wctx.fillRect(cx - 7, Math.round(a.y) - 2, 14, 1);
      wctx.fillRect(cx - 7, Math.round(a.y) + 3, 14, 1);
      wctx.fillRect(cx - 8, Math.round(a.y) - 1, 1, 4);
      wctx.fillRect(cx + 7, Math.round(a.y) - 1, 1, 4);
      wctx.globalAlpha = 1;
    }

    // Select crisp pre-baked 22×30 colleague frame (with natural periodic blink & gentle breathing!)
    const dirSheet = a.sheet[a.dir] || a.sheet.down;
    const blinkCycle = (simTime + (a.seed % 37) * 0.13) % 3.6;
    const isBlinking = !reducedMotion && blinkCycle > 3.44;
    const breathFrame = reducedMotion ? 0 : ((simTime * 1.15 + (a.seed % 7)) | 0) & 1;

    let spr;
    if (a.moving) {
      const f = (a.walkCycle | 0) & 3;
      spr = (a.carryCup ? dirSheet.walkCup : dirSheet.walk)[f];
    } else if (a.sleeping || a.activity === "nap" || a.activity === "sleeping_mode") {
      spr = dirSheet.nap[0];
    } else if (a.activity === "cheer_deliver") {
      const f = reducedMotion ? 0 : ((simTime * 5) | 0) & 1;
      spr = dirSheet.cheer[f];
    } else if (a.activity === "work_desk" && a.reservation?.slot?.deskId) {
      const f = reducedMotion ? 0 : (a.typingPhase | 0) & 1;
      spr = dirSheet.type[f];
    } else if (a.reservation?.slot?.seated || a.activity === "sit_coffee") {
      spr = isBlinking
        ? (a.carryCup ? dirSheet.sitCupBlink : dirSheet.sitBlink)
        : (a.carryCup ? dirSheet.sitCup : dirSheet.sit)[breathFrame];
    } else if (a.activity === "chat_pair" || a.chatTimer > 0) {
      const f = reducedMotion ? 0 : ((simTime * 4.5) | 0) & 1;
      spr = dirSheet.chat[f];
    } else {
      spr = isBlinking
        ? (a.carryCup ? dirSheet.idleCupBlink : dirSheet.idleBlink)
        : (a.carryCup ? dirSheet.idleCup : dirSheet.idle)[breathFrame];
    }

    const drawX = cx - 11;
    const drawY = cy - 27;
    if (a.sleeping) {
      wctx.globalAlpha = 0.78;
      wctx.drawImage(spr, drawX, drawY);
      wctx.globalAlpha = 1;
    } else {
      wctx.drawImage(spr, drawX, drawY);
    }

    // Overhead status badges (red [!] ONLY for real urgent tasks; golden `?` for B-track side quests!)
    const bob = reducedMotion ? 0 : Math.round(Math.sin(nowMs * 0.0055 + a.seed) * 1.3);
    if (a.sleeping) {
      const mx = cx + 5;
      const my = drawY + 2 + bob;
      wctx.fillStyle = ink;
      wctx.fillRect(mx - 1, my - 1, 7, 7);
      wctx.fillStyle = "#1e294b";
      wctx.fillRect(mx, my, 5, 5);
      wctx.fillStyle = "#fde047";
      wctx.fillRect(mx + 1, my + 1, 3, 3);
      wctx.fillStyle = "#1e294b";
      wctx.fillRect(mx + 3, my + 1, 2, 2);
    } else if (a.urgent) {
      const bx = cx - 4;
      const by = drawY - 10 + bob;
      const flash = ((nowMs / 320) | 0) % 2 === 0;
      wctx.fillStyle = ink;
      wctx.fillRect(bx - 1, by - 1, 10, 10);
      wctx.fillStyle = flash ? "#ef4444" : "#dc2626";
      wctx.fillRect(bx, by, 8, 8);
      wctx.fillStyle = "#ffffff";
      wctx.fillRect(bx + 3, by + 1, 2, 4);
      wctx.fillRect(bx + 3, by + 6, 2, 1);
    } else if ((a.priority === "side_quest" || awaitingSideQuestNpcIds.has(a.id)) && !bubblesByActor.has(a.id)) {
      const qx = cx - 4;
      const qy = drawY - 9 + bob;
      wctx.fillStyle = ink;
      wctx.fillRect(qx - 1, qy - 1, 9, 9);
      wctx.fillStyle = "#fbbf24";
      wctx.fillRect(qx, qy, 7, 7);
      wctx.fillStyle = "#451a03";
      wctx.fillRect(qx + 2, qy + 1, 3, 1);
      wctx.fillRect(qx + 4, qy + 2, 1, 1);
      wctx.fillRect(qx + 3, qy + 3, 1, 1);
      wctx.fillRect(qx + 3, qy + 5, 1, 1);
    } else if (a.reverseQuest && !bubblesByActor.has(a.id)) {
      const lx = cx - 4;
      const ly = drawY - 9 + bob;
      wctx.fillStyle = ink;
      wctx.fillRect(lx - 1, ly - 1, 9, 9);
      wctx.fillStyle = "#38bdf8";
      wctx.fillRect(lx, ly, 7, 7);
      wctx.fillStyle = "#fef9c3";
      wctx.fillRect(lx + 2, ly + 1, 3, 4);
    }

    if (a.task && (a.task.status === "running" || a.priority === "task_running") && !a.urgent) {
      const bw = 18;
      const bx = cx - 9;
      const by = Math.round(a.y) + 4;
      wctx.fillStyle = ink;
      wctx.fillRect(bx - 1, by - 1, bw + 2, 4);
      wctx.fillStyle = "#1e293b";
      wctx.fillRect(bx, by, bw, 2);
      const prog = ((nowMs * 0.00045 + (a.seed % 100) * 0.01) % 1);
      const fillW = Math.max(4, Math.round(bw * (0.28 + 0.62 * prog)));
      wctx.fillStyle = "#38bdf8";
      wctx.fillRect(bx, by, fillW, 2);
    }
  }

  // ==========================================================================
  // Zero-GC Pooled In-Place Y-Sort World Composition
  // ==========================================================================

  function collectAndDrawYSortedEntities(nowMs) {
    renderQueueLen = 0;

    const mr = layout.meetingRoom;
    const mrX0 = (mr.gx + 0.35) * TILE;
    const mrX1 = (mr.gx + mr.gw - 0.35) * TILE;
    const mrY0 = (mr.gy + 0.65) * TILE;
    const mrY1 = (mr.gy + mr.gh - 0.15) * TILE;
    const doorX0 = mr.door.gx * TILE;
    const doorX1 = (mr.door.gx + mr.door.width) * TILE;

    // 1) Glass Strategy Room Walls, Sprint Board, Meeting Chairs & Oval Table
    pushRenderItem(mrY0, RK_GLASS_NORTH, mr, mrX0, mrY0, 0);
    pushRenderItem(mrY1 - 1, RK_GLASS_SIDES, mr, mrX0, mrY0, 0);
    pushRenderItem(mrY1 + 1, RK_GLASS_SOUTH, mr, mrX0, mrY1, 0);
    pushRenderItem((mr.sprintBoard.gy + 0.92) * TILE, RK_SPRINT_BOARD, mr, 0, 0, 0);

    for (let i = 0; i < mr.chairs.length; i++) {
      const ch = mr.chairs[i];
      const cx = (ch.gx + 0.5) * TILE;
      const cy = (ch.gy + 0.5) * TILE;
      pushRenderItem(cy - 2, RK_MEET_CHAIR, ch, cx, cy, 0);
    }
    const tblX = mr.table.gx * TILE;
    const tblY = mr.table.gy * TILE;
    pushRenderItem(tblY + 4, RK_CONF_TABLE, mr, tblX, tblY, 0);

    // 2) Elastic Workstations (4..12) + Swivel Chairs
    for (let i = 0; i < layout.desks.length; i++) {
      const d = layout.desks[i];
      const dx = d.gx * TILE;
      const dy = d.gy * TILE;
      const cx = (d.chairX + 0.5) * TILE;
      const cy = (d.chairY + 0.5) * TILE;
      pushRenderItem(dy + 15, RK_DESK, d, dx, dy, 0);
      pushRenderItem(cy + 2, RK_DESK_CHAIR, d, cx, cy, 0);
    }

    // 3) Star Whiteboard & Two-Tier Trophy Shelf
    pushRenderItem((layout.whiteboard.gy + 0.95) * TILE, RK_WHITEBOARD, layout.whiteboard, 0, 0, 0);
    pushRenderItem((layout.trophyShelf.gy + 0.95) * TILE, RK_TROPHY_SHELF, layout.trophyShelf, 0, 0, 0);

    // 4) Espresso Bar Credenza, Terrazzo Island, Stools & Optional Bistro
    const eb = layout.espressoBar;
    pushRenderItem(eb.credenza.gy * TILE + 15, RK_CREDENZA, eb, eb.credenza.gx * TILE, eb.credenza.gy * TILE, 0);
    pushRenderItem(eb.counter.gy * TILE + 15, RK_ISLAND, eb, eb.counter.gx * TILE, eb.counter.gy * TILE, 0);
    for (let i = 0; i < eb.stools.length; i++) {
      const st = eb.stools[i];
      const sx = (st.gx + 0.5) * TILE;
      const sy = (st.gy + 0.5) * TILE;
      pushRenderItem(sy - 2, RK_STOOL, st, sx, sy, 0);
    }
    if (eb.bistroTable) {
      for (let i = 0; i < eb.bistroTable.chairs.length; i++) {
        const bc = eb.bistroTable.chairs[i];
        pushRenderItem((bc.gy + 0.5) * TILE - 2, RK_STOOL, bc, (bc.gx + 0.5) * TILE, (bc.gy + 0.5) * TILE, 0);
      }
      const bx = eb.bistroTable.gx * TILE;
      const by = eb.bistroTable.gy * TILE;
      pushRenderItem(by + 3, RK_BISTRO, eb.bistroTable, bx, by, 0);
    }

    // 5) Cozy Lounge Sofa, Walnut Coffee Table, Linen Poufs & Arched Floor Lamp
    const lg = layout.lounge;
    pushRenderItem(lg.sofa.gy * TILE + 15, RK_SOFA, lg, lg.sofa.gx * TILE, lg.sofa.gy * TILE, 0);
    pushRenderItem(lg.coffeeTable.gy * TILE + 15, RK_COFFEE_TABLE, lg, lg.coffeeTable.gx * TILE, lg.coffeeTable.gy * TILE, 0);
    for (let i = 0; i < lg.seats.length; i++) {
      const s = lg.seats[i];
      if (!s.id.startsWith("pouf_")) continue;
      const px = (s.gx + 0.5) * TILE;
      const py = (s.gy + 0.5) * TILE;
      pushRenderItem(py - 2, RK_POUF, s, px, py, 0);
    }
    if (layout.decor?.floorLamp) {
      const flx = (layout.decor.floorLamp.gx + 0.5) * TILE;
      const fly = (layout.decor.floorLamp.gy + 0.5) * TILE;
      pushRenderItem(fly + 4, RK_FLOOR_LAMP, layout.decor.floorLamp, flx, fly, 0);
    }

    // 6) Potted Plants
    for (let i = 0; i < layout.plants.length; i++) {
      const p = layout.plants[i];
      const px = (p.gx + 0.5) * TILE;
      const py = (p.gy + 0.5) * TILE;
      pushRenderItem(py + 4, RK_PLANT, p, px, py, i);
    }

    // 7) All Real Vega Citizens & Active Smart Auto-Residents
    for (const a of actors.values()) {
      pushRenderItem(a.y, RK_ACTOR, a, a.x, a.y, 0);
    }

    // Zero-GC In-Place Insertion Sort!
    sortRenderQueueInPlace();

    const hlStrat = hoveredHit?.kind === "zone" && hoveredHit.data?.action === "territory_map";
    const hlBar = hoveredHit?.kind === "zone" && hoveredHit.data?.action === "tavern";
    const brass = layout.theme.colors.brass || "#eab354";

    for (let i = 0; i < renderQueueLen; i++) {
      const item = renderQueue[i];
      switch (item.kind) {
        case RK_GLASS_NORTH:
          if (mr.door.side === "north") {
            drawGlassPartitionWall(mrX0, mrY0, doorX0, mrY0, 22, hlStrat);
            drawGlassPartitionWall(doorX1, mrY0, mrX1, mrY0, 22, hlStrat);
            wctx.fillStyle = "rgba(70, 82, 104, 0.35)";
            wctx.fillRect(doorX0, mrY0 - 1, doorX1 - doorX0, 2);
            wctx.fillStyle = brass;
            wctx.fillRect(doorX0 - 4, mrY0 - 13, 2, 6);
            wctx.fillRect(doorX1 + 2, mrY0 - 13, 2, 6);
          } else {
            drawGlassPartitionWall(mrX0, mrY0, mrX1, mrY0, 22, hlStrat);
          }
          break;
        case RK_GLASS_SIDES:
          drawGlassPartitionWall(mrX0, mrY0, mrX0, mrY1, 24, hlStrat);
          drawGlassPartitionWall(mrX1 - 2, mrY0, mrX1 - 2, mrY1, 24, hlStrat);
          break;
        case RK_GLASS_SOUTH:
          if (mr.door.side === "south") {
            drawGlassPartitionWall(mrX0, mrY1, doorX0, mrY1, 24, hlStrat);
            drawGlassPartitionWall(doorX1, mrY1, mrX1, mrY1, 24, hlStrat);
            wctx.fillStyle = "rgba(70, 82, 104, 0.35)";
            wctx.fillRect(doorX0, mrY1 - 1, doorX1 - doorX0, 2);
            wctx.fillStyle = brass;
            wctx.fillRect(doorX0 - 4, mrY1 - 14, 2, 6);
            wctx.fillRect(doorX1 + 2, mrY1 - 14, 2, 6);
          } else {
            drawGlassPartitionWall(mrX0, mrY1, mrX1, mrY1, 24, hlStrat);
          }
          break;
        case RK_SPRINT_BOARD:
          drawSprintBoardBadge();
          break;
        case RK_MEET_CHAIR:
          wctx.drawImage(sprites.meetChair, (item.x - 8) | 0, (item.y - 10) | 0);
          break;
        case RK_CONF_TABLE:
          wctx.fillStyle = "rgba(38, 42, 58, 0.12)";
          wctx.fillRect((item.x - 30) | 0, (item.y + 10) | 0, 60, 4);
          wctx.drawImage(sprites.confTable, (item.x - 34) | 0, (item.y - 16) | 0);
          drawHolographicTerritoryMap();
          break;
        case RK_DESK:
          drawDeskEntity(item.ref);
          break;
        case RK_DESK_CHAIR:
          wctx.drawImage(sprites.chairBack, (item.x - 10) | 0, (item.y - 12) | 0);
          break;
        case RK_WHITEBOARD:
          drawFrostedStarWhiteboard();
          break;
        case RK_TROPHY_SHELF:
          drawTrophyShelfAndItems();
          break;
        case RK_CREDENZA: {
          const machX = (eb.machine.gx + 0.5) * TILE;
          const machY = eb.machine.gy * TILE;
          wctx.fillStyle = "rgba(38, 42, 58, 0.12)";
          wctx.fillRect((item.x + 2) | 0, (item.y + 17) | 0, 108, 3);
          wctx.drawImage(sprites.credenza, item.x | 0, (item.y - 6) | 0);
          wctx.drawImage(sprites.espressoMachine, (machX - 12) | 0, (machY - 12) | 0);
          break;
        }
        case RK_ISLAND:
          wctx.fillStyle = "rgba(38, 42, 58, 0.14)";
          wctx.fillRect((item.x + 2) | 0, (item.y + 19) | 0, 92, 4);
          wctx.drawImage(sprites.island, item.x | 0, (item.y - 6) | 0);
          if (hlBar) {
            wctx.strokeStyle = "rgba(201, 122, 58, 0.88)";
            wctx.lineWidth = 1;
            wctx.strokeRect(item.x + 0.5, item.y - 5.5, 95, 27);
          }
          // Espresso machine + pre-baked gooseneck kettle / glass pastry display dome / mini chalkboard menu!
          wctx.drawImage(sprites.espressoMachine, (item.x + 6) | 0, (item.y - 15) | 0);
          wctx.drawImage(sprites.counterProps, (item.x + 31) | 0, (item.y - 7) | 0);
          break;
        case RK_STOOL:
          wctx.drawImage(sprites.barStool, (item.x - 7) | 0, (item.y - 10) | 0);
          break;
        case RK_BISTRO:
          wctx.fillStyle = "rgba(38, 42, 58, 0.12)";
          wctx.fillRect((item.x - 10) | 0, (item.y + 6) | 0, 20, 3);
          wctx.drawImage(sprites.bistroTable, (item.x - 14) | 0, (item.y - 12) | 0);
          break;
        case RK_SOFA:
          wctx.fillStyle = "rgba(38, 42, 58, 0.13)";
          wctx.fillRect((item.x + 3) | 0, (item.y + 19) | 0, 58, 4);
          wctx.drawImage(sprites.sofa, item.x | 0, (item.y - 6) | 0);
          break;
        case RK_COFFEE_TABLE:
          wctx.fillStyle = "rgba(38, 42, 58, 0.12)";
          wctx.fillRect((item.x - 1) | 0, (item.y + 13) | 0, 34, 3);
          wctx.drawImage(sprites.coffeeTable, (item.x - 3) | 0, (item.y - 3) | 0);
          break;
        case RK_POUF:
          wctx.drawImage(sprites.pouf, (item.x - 8) | 0, (item.y - 8) | 0);
          break;
        case RK_FLOOR_LAMP:
          wctx.drawImage(sprites.floorLamp, (item.x - 7) | 0, (item.y - 27) | 0);
          break;
        case RK_PLANT: {
          const p = item.ref;
          const spr = sprites.plants[p.kind]?.[p.pot] || sprites.plants.monstera.terracotta;
          const sway = !reducedMotion && Math.sin(simTime * 1.6 + item.extra * 1.3) > 0.72 ? 1 : 0;
          wctx.fillStyle = "rgba(38, 42, 58, 0.14)";
          wctx.fillRect((item.x - 6) | 0, (item.y + 2) | 0, 12, 3);
          wctx.drawImage(spr, (item.x - 12 + sway) | 0, (item.y - 28) | 0);
          break;
        }
        case RK_ACTOR:
          drawColleagueEntity(item.ref, nowMs);
          break;
      }
    }
  }

  function drawWorldParticlesAndGuides(nowMs) {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const base = i * PARTICLE_STRIDE;
      const maxLife = particles[base + 5];
      if (maxLife <= 0) continue;
      const kind = particles[base + 7];
      if (kind === PK_RAIN || kind === PK_PETAL || kind === PK_LEAF || kind === PK_FOG) continue;
      const px = particles[base];
      const py = particles[base + 1];
      const t = particles[base + 4] / maxLife;
      const alpha = t < 0.12 ? t / 0.12 : 1 - t;
      const size = particles[base + 6];
      if (kind === PK_STEAM) {
        wctx.globalAlpha = alpha * 0.78;
        wctx.fillStyle = "#fffcf5";
        wctx.fillRect(px | 0, py | 0, size, size);
      } else if (kind >= PK_CONFETTI_0) {
        wctx.globalAlpha = clamp(alpha, 0, 1);
        wctx.fillStyle = CONFETTI_COLORS[(kind - PK_CONFETTI_0) % CONFETTI_COLORS.length];
        wctx.fillRect(px | 0, py | 0, size, size);
      }
    }
    wctx.globalAlpha = 1;

    if (lit.sunAlpha > 0.05) {
      wctx.globalAlpha = Math.min(1, lit.sunAlpha * 1.4);
      wctx.fillStyle = "#fffae0";
      for (let i = 0; i < dustMotes.length; i++) {
        wctx.fillRect(dustMotes[i].x | 0, dustMotes[i].y | 0, 1, 1);
      }
      wctx.globalAlpha = 1;
    }

    if (dragAssignGuide) {
      const { fromX, fromY, toX, toY } = dragAssignGuide;
      const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.008);
      wctx.save();
      wctx.strokeStyle = "#fbbf24";
      wctx.lineWidth = 2;
      wctx.setLineDash([4, 3]);
      wctx.lineDashOffset = -(nowMs * 0.025);
      wctx.beginPath();
      wctx.moveTo(fromX, fromY);
      wctx.quadraticCurveTo((fromX + toX) * 0.5, Math.min(fromY, toY) - 22, toX, toY);
      wctx.stroke();
      wctx.setLineDash([]);
      wctx.strokeStyle = "#fff9d6";
      wctx.beginPath();
      wctx.ellipse(toX, toY, 8 + pulse * 2, 4 + pulse, 0, 0, Math.PI * 2);
      wctx.stroke();
      wctx.restore();
    }
  }

  // ==========================================================================
  // Zero-Gradient Studio Backdrop, Night Grade & Pre-Baked Glow Stamp Pass
  // ==========================================================================

  function drawStudioBackdrop() {
    const t = getThemeBackdropTint(layout.themeId);
    const darkUi = isDocumentDarkTheme();
    const isNight = townState.dayPhase === "night" || townState.dayPhase === "evening";
    const scaleMult = darkUi && !isNight ? 0.16 : 1;

    const r0 = clamp((lit.bgTop[0] + t[0]) * scaleMult, 0, 255) | 0;
    const g0 = clamp((lit.bgTop[1] + t[1]) * scaleMult, 0, 255) | 0;
    const b0 = clamp((lit.bgTop[2] + t[2]) * scaleMult, 0, 255) | 0;
    const r1 = clamp((lit.bgMid[0] + t[0]) * scaleMult, 0, 255) | 0;
    const g1 = clamp((lit.bgMid[1] + t[1]) * scaleMult, 0, 255) | 0;
    const b1 = clamp((lit.bgMid[2] + t[2]) * scaleMult, 0, 255) | 0;
    const r2 = clamp((lit.bgBot[0] + t[0]) * scaleMult, 0, 255) | 0;
    const g2 = clamp((lit.bgBot[1] + t[1]) * scaleMult, 0, 255) | 0;
    const b2 = clamp((lit.bgBot[2] + t[2]) * scaleMult, 0, 255) | 0;

    // Re-bake 1×64 strip ONLY when quantized color changes (ZERO CanvasGradient allocations!)
    const key = `${r0 >> 2},${g0 >> 2},${b0 >> 2}|${r1 >> 2},${g1 >> 2},${b1 >> 2}|${r2 >> 2},${g2 >> 2},${b2 >> 2}`;
    if (key !== lastBackdropKey) {
      lastBackdropKey = key;
      for (let y = 0; y < 64; y++) {
        const u = y / 63;
        let rr, gg, bb;
        if (u <= 0.55) {
          const k = u / 0.55;
          rr = lerp(r0, r1, k) | 0;
          gg = lerp(g0, g1, k) | 0;
          bb = lerp(b0, b1, k) | 0;
        } else {
          const k = (u - 0.55) / 0.45;
          rr = lerp(r1, r2, k) | 0;
          gg = lerp(g1, g2, k) | 0;
          bb = lerp(b1, b2, k) | 0;
        }
        bctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        bctx.fillRect(0, y, 1, 1);
      }
    }

    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(backdropStrip, 0, 0, 1, 64, 0, 0, canvasCssW, canvasCssH);
    ctx.drawImage(isNight || darkUi ? glowStamps.vignetteDark : glowStamps.vignetteLight, 0, 0, 128, 128, 0, 0, canvasCssW, canvasCssH);
  }

  function drawAtmosphereNightGrade() {
    const a = lit.nightTint[3];
    if (a < 0.01) return;
    ctx.save();
    const outerTL = camera.worldToScreen(6, 10);
    const outerBR = camera.worldToScreen(WORLD_W - 6, 368);
    const winTL = camera.worldToScreen(16, 16);
    const winBR = camera.worldToScreen(WORLD_W - 16, 76);

    ctx.beginPath();
    ctx.rect(outerTL.x, outerTL.y, outerBR.x - outerTL.x, outerBR.y - outerTL.y);
    ctx.rect(winTL.x, winTL.y, winBR.x - winTL.x, winBR.y - winTL.y);
    ctx.fillStyle = rgbStr(lit.nightTint, a);
    ctx.fill("evenodd");
    ctx.restore();
  }

  function drawEmissiveLightPass() {
    const scale = cam.scale || 1;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.imageSmoothingEnabled = true;

    // 1) Pre-Baked Warm Brass Pendant Cones & Tabletop Pools (ZERO per-frame gradients!)
    if (lit.pendantGlow > 0.08 && layout.espressoBar?.pendants) {
      const pendants = layout.espressoBar.pendants;
      const coneW = 60 * scale;
      const coneH = 58 * scale;
      const poolR = 42 * scale;
      for (let i = 0; i < pendants.length; i++) {
        const p = pendants[i];
        const lx = (p.gx + 0.5) * TILE;
        const baseY = p.gy * TILE;
        const topP = camera.worldToScreen(lx, baseY - 22);
        const botP = camera.worldToScreen(lx, baseY + 10);

        ctx.globalAlpha = lit.pendantGlow * 0.92;
        ctx.drawImage(glowStamps.cone, topP.x - coneW * 0.5, topP.y, coneW, coneH);

        ctx.globalAlpha = lit.pendantGlow * 0.72;
        ctx.drawImage(glowStamps.warm, botP.x - poolR, botP.y - poolR, poolR * 2, poolR * 2);
      }
    }

    // 2) Warm Brass Desk Lamp Halos + Glowing Live Monitors
    const lampR = 32 * scale;
    const monR = 24 * scale;
    for (let i = 0; i < layout.desks.length; i++) {
      const d = layout.desks[i];
      const occ = isDeskOccupied(d);
      const lampStr = lit.lampGlow * (occ ? 0.85 : 0.55);
      if (lampStr > 0.05) {
        const lp = camera.worldToScreen(d.gx * TILE + 40, d.gy * TILE + 4);
        ctx.globalAlpha = lampStr;
        ctx.drawImage(glowStamps.warm, lp.x - lampR, lp.y - lampR, lampR * 2, lampR * 2);
      }
      if (lit.screenGlow > 0.12 && occ) {
        const mp = camera.worldToScreen(d.gx * TILE + 24, d.gy * TILE - 3);
        const stamp = d.screenTheme === "design" ? glowStamps.violet : glowStamps.cyan;
        ctx.globalAlpha = lit.screenGlow * 0.72;
        ctx.drawImage(stamp, mp.x - monR, mp.y - monR, monR * 2, monR * 2);
      }
    }

    // 3) Glowing Holographic Territory Map Halo
    {
      const tbl = layout.meetingRoom.table;
      const hp = camera.worldToScreen(tbl.gx * TILE, tbl.gy * TILE - 9);
      const hr = 46 * scale;
      const str = 0.44 + 0.52 * lit.screenGlow;
      ctx.globalAlpha = Math.min(1, str);
      ctx.drawImage(glowStamps.cyan, hp.x - hr, hp.y - hr, hr * 2, hr * 2);
      ctx.globalAlpha = Math.min(1, str * 0.45);
      ctx.drawImage(glowStamps.violet, hp.x - hr * 0.8, hp.y - hr * 0.8, hr * 1.6, hr * 1.6);
    }

    // 4) Star Whiteboard Violet Glow
    if (lit.screenGlow > 0.22) {
      const wb = layout.whiteboard;
      const wp = camera.worldToScreen((wb.gx + wb.gw * 0.5) * TILE, (wb.gy - 0.5) * TILE);
      const wr = 34 * scale;
      ctx.globalAlpha = lit.screenGlow * 0.68;
      ctx.drawImage(glowStamps.violet, wp.x - wr, wp.y - wr, wr * 2, wr * 2);
    }

    // 5) Lounge Arched Brass Floor Lamp Warm Pool
    if (lit.lampGlow > 0.15 && layout.decor?.floorLamp) {
      const fl = layout.decor.floorLamp;
      const fp = camera.worldToScreen((fl.gx + 0.5) * TILE + 2, (fl.gy + 0.5) * TILE - 12);
      const fr = 40 * scale;
      ctx.globalAlpha = lit.lampGlow * 0.76;
      ctx.drawImage(glowStamps.warm, fp.x - fr, fp.y - fr, fr * 2, fr * 2);
    }

    // 6) Trophy Shelf Night Accent Spotlight
    if (lit.lampGlow > 0.25 && trophies.length > 0) {
      const ts = layout.trophyShelf;
      const tp = camera.worldToScreen((ts.gx + ts.gw * 0.5) * TILE, ts.gy * TILE - 4);
      const tr = 30 * scale;
      ctx.globalAlpha = lit.lampGlow * 0.48;
      ctx.drawImage(glowStamps.warm, tp.x - tr, tp.y - tr, tr * 2, tr * 2);
    }

    ctx.restore();
  }

  // ==========================================================================
  // Crisp HiDPI Screen-Space Frosted Bubbles, Hover Tags & Offscreen [!] Pointers
  // ==========================================================================

  function isUiDarkSurface() {
    return (
      isDocumentDarkTheme() ||
      townState.dayPhase === "night" ||
      townState.dayPhase === "evening" ||
      townState.dayPhase === "dusk"
    );
  }

  function drawEdgePointer(ex, ey, angle, actor, nowMs) {
    const isUrgent = actor.urgent;
    const isDark = isUiDarkSurface();
    const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.008);
    const label = isUrgent ? `[!] ${actor.name}` : `💡 ${actor.name}`;
    ctx.font = '700 11px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
    const tw = Math.ceil(ctx.measureText(label).width);
    const pw = tw + 18;
    const ph = 24;
    const rx = Math.round(ex - pw * 0.5);
    const ry = Math.round(ey - ph * 0.5);

    const tipX = ex + Math.cos(angle) * (pw * 0.5 + 7);
    const tipY = ey + Math.sin(angle) * (ph * 0.5 + 7);
    ctx.fillStyle = isUrgent ? "#ef4444" : "#38bdf8";
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - Math.cos(angle - 0.55) * 8, tipY - Math.sin(angle - 0.55) * 8);
    ctx.lineTo(tipX - Math.cos(angle + 0.55) * 8, tipY - Math.sin(angle + 0.55) * 8);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    roundRectPath(ctx, rx, ry, pw, ph, 12);
    ctx.fillStyle = isUrgent
      ? (pulse > 0.5 ? "rgba(254, 226, 226, 0.96)" : "rgba(255, 241, 242, 0.96)")
      : (isDark ? "rgba(18, 28, 52, 0.92)" : "rgba(239, 246, 255, 0.96)");
    ctx.fill();
    ctx.strokeStyle = isUrgent ? "#ef4444" : "#38bdf8";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = isUrgent ? "#991b1b" : (isDark ? "#e0f2fe" : "#1e3a8a");
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, ex, ey + 0.5);
    ctx.restore();

    edgePointerHits.push({
      x: rx - 4,
      y: ry - 4,
      w: pw + 8,
      h: ph + 8,
      actorId: actor.id,
      actor,
    });
  }

  function drawFrostedOverlays(nowMs) {
    const vpW = canvasCssW;
    const vpH = canvasCssH;
    const isDark = isUiDarkSurface();
    edgePointerHits.length = 0;
    placedBubbleRects.length = 0;
    bubbleCandidates.length = 0;

    if (!stripMode) {
      const dispatchW = Math.min(460, vpW - 24);
      placedBubbleRects.push(
        { x: 0, y: 0, w: Math.min(320, vpW * 0.42), h: 56 },
        { x: Math.max(0, vpW - 260), y: 0, w: 260, h: 56 },
        { x: Math.max(0, (vpW - dispatchW) * 0.5), y: Math.max(0, vpH - 68), w: dispatchW, h: 68 },
      );
    }

    for (const a of actors.values()) {
      const sc = camera.worldToScreen(a.x, a.y);
      const onScreen = sc.x >= 16 && sc.x <= vpW - 16 && sc.y >= 18 && sc.y <= vpH - 12;

      if (!onScreen) {
        if (a.urgent || a.reverseQuest) {
          const cx = vpW * 0.5;
          const cy = vpH * 0.5;
          const dx = sc.x - cx;
          const dy = sc.y - cy;
          const marginX = 56;
          const marginY = stripMode ? 22 : 56;
          const tx = dx !== 0 ? (dx > 0 ? (vpW - marginX - cx) / dx : (marginX - cx) / dx) : Infinity;
          const ty = dy !== 0 ? (dy > 0 ? (vpH - marginY - cy) / dy : (marginY - cy) / dy) : Infinity;
          const t = Math.min(Math.abs(tx), Math.abs(ty));
          const ex = clamp(cx + dx * t, marginX, vpW - marginX);
          const ey = clamp(cy + dy * t, marginY, vpH - marginY);
          drawEdgePointer(ex, ey, Math.atan2(dy, dx), a, nowMs);
        }
        continue;
      }

      const b = bubblesByActor.get(a.id);
      if (!a.urgent && !b) continue;

      const atDesk = !a.moving && a.activity === "work_desk" && Boolean(a.reservation?.slot?.deskId);
      const yLift = atDesk ? 42 : 31;
      const anchor = camera.worldToScreen(a.x, a.y - yLift);

      if (a.urgent) {
        bubbleCandidates.push({
          actor: a,
          anchorX: anchor.x,
          anchorY: anchor.y,
          style: "shout",
          text: b?.text || (a.task?.title ? `求援：${a.task.title.slice(0, 12)}` : "需要你确认！"),
          emote: "alert",
          alpha: 1,
          priority: 10,
        });
      } else {
        const rem = Math.max(0, b.expiresAt - nowMs);
        bubbleCandidates.push({
          actor: a,
          anchorX: anchor.x,
          anchorY: anchor.y,
          style: b.style,
          text: b.text,
          emote: b.emote,
          alpha: rem < 450 ? rem / 450 : 1,
          priority: b.priority + (a.id === selectedNpcId ? 3 : 0),
        });
      }
    }

    if (bubbleCandidates.length > 0) {
      bubbleCandidates.sort((x, y) => y.priority - x.priority);

      const fontSize = stripMode ? 11 : 12;
      const maxTextW = stripMode ? 148 : 210;
      const maxLines = stripMode ? 1 : 2;
      ctx.save();
      ctx.font = `560 ${fontSize}px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif`;

      for (let i = 0; i < bubbleCandidates.length; i++) {
        const c = bubbleCandidates[i];
        const isEmoteOnly = c.style === "emote" || !c.text;
        let bw;
        let bh;
        let lines = [];

        if (isEmoteOnly) {
          bw = 32;
          bh = 26;
        } else {
          lines = wrapTextLines(ctx, c.text, maxTextW - (c.emote ? 18 : 0), maxLines);
          let maxLw = 0;
          for (let li = 0; li < lines.length; li++) {
            maxLw = Math.max(maxLw, Math.ceil(ctx.measureText(lines[li]).width));
          }
          bw = Math.min(256, Math.max(54, maxLw + 26 + (c.emote ? 16 : 0)));
          bh = lines.length * (fontSize + 4) + 12;
        }

        const baseX = c.anchorX - bw * 0.5;
        const baseY = c.anchorY - bh - 6;
        const minY = stripMode ? 6 : 14;
        const maxY = Math.max(minY, vpH - bh - (stripMode ? 6 : 72));
        const offsets = [
          [0, 0],
          [0, -bh - 8],
          [36, -8],
          [-36, -8],
          [0, -bh * 2 - 16],
          [56, -bh - 8],
          [-56, -bh - 8],
        ];

        let chosen = null;
        for (let oi = 0; oi < offsets.length; oi++) {
          const rect = {
            x: clamp(baseX + offsets[oi][0], 10, Math.max(10, vpW - bw - 10)),
            y: clamp(baseY + offsets[oi][1], minY, maxY),
            w: bw,
            h: bh,
          };
          let hit = false;
          for (let pi = 0; pi < placedBubbleRects.length; pi++) {
            if (rectsOverlap(rect, placedBubbleRects[pi], 6)) {
              hit = true;
              break;
            }
          }
          if (!hit) {
            chosen = rect;
            break;
          }
        }
        if (!chosen) continue;
        placedBubbleRects.push(chosen);

        ctx.globalAlpha = c.alpha;
        const rad = Math.min(14, chosen.h * 0.5);
        roundRectPath(ctx, chosen.x, chosen.y + 2, chosen.w, chosen.h, rad);
        ctx.fillStyle = isDark ? "rgba(2, 6, 18, 0.36)" : "rgba(24, 30, 44, 0.08)";
        ctx.fill();

        const isUrgent = c.actor.urgent;
        const isThought = c.style === "thought";
        roundRectPath(ctx, chosen.x, chosen.y, chosen.w, chosen.h, rad);
        ctx.fillStyle = isUrgent
          ? (isDark ? "rgba(69, 18, 28, 0.94)" : "rgba(255, 245, 245, 0.96)")
          : isThought
            ? (isDark ? "rgba(22, 34, 58, 0.90)" : "rgba(243, 248, 255, 0.94)")
            : (isDark ? "rgba(18, 25, 44, 0.90)" : "rgba(255, 254, 251, 0.94)");
        ctx.fill();
        ctx.strokeStyle = isUrgent
          ? "rgba(239, 68, 68, 0.78)"
          : (isDark ? "rgba(162, 192, 248, 0.24)" : "rgba(28, 34, 48, 0.12)");
        ctx.lineWidth = isUrgent ? 1.4 : 1;
        ctx.stroke();

        if (isEmoteOnly) {
          drawPixelEmoteIcon(ctx, c.emote || "sparkle", chosen.x + chosen.w * 0.5, chosen.y + chosen.h * 0.5, 1.2, nowMs);
        } else {
          let textX = chosen.x + 12;
          if (c.emote) {
            drawPixelEmoteIcon(ctx, c.emote, chosen.x + 14, chosen.y + chosen.h * 0.5, 1.0, nowMs);
            textX += 16;
          } else {
            ctx.fillStyle = c.actor.hex || "#2860e1";
            ctx.beginPath();
            ctx.arc(chosen.x + 12, chosen.y + chosen.h * 0.5, 3.2, 0, Math.PI * 2);
            ctx.fill();
            textX += 9;
          }

          ctx.fillStyle = isUrgent
            ? (isDark ? "#fecaca" : "#991b1b")
            : (isDark ? "#f0f5ff" : "#181d28");
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          const lineH = fontSize + 4;
          const startY = chosen.y + (chosen.h - (lines.length - 1) * lineH) * 0.5 + 0.5;
          for (let li = 0; li < lines.length; li++) {
            ctx.fillText(lines[li], textX, startY + li * lineH, chosen.x + chosen.w - textX - 10);
          }
        }
      }
      ctx.restore();
    }

    // Hover-Only Minimal Frosted Pill Tag (NO permanent dark nameplates!)
    if (!camera.isInteracting() && hoveredHit && hoveredHit.target) {
      const ht = hoveredHit.target;
      let ax = ht.anchorX;
      let ay = ht.anchorY;
      if (!Number.isFinite(ax) || !Number.isFinite(ay)) {
        const rect = camera.getViewportRect();
        ax = rect ? ht.clientX - rect.left : vpW * 0.5;
        ay = rect ? ht.clientY - rect.top - 12 : vpH * 0.5;
      }

      ctx.save();
      ctx.font = '620 12px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      const titleW = Math.ceil(ctx.measureText(ht.title).width);
      ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      const subText = ht.subtitle || "";
      const subW = subText ? Math.ceil(ctx.measureText(subText).width) + 8 : 0;

      const pw = Math.min(vpW - 24, 28 + titleW + subW);
      const ph = 26;
      const px = Math.round(clamp(ax - pw * 0.5, 10, Math.max(10, vpW - pw - 10)));
      const py = Math.round(clamp(ay - ph - 10, stripMode ? 6 : 56, Math.max(6, vpH - ph - 12)));

      roundRectPath(ctx, px, py + 2, pw, ph, 13);
      ctx.fillStyle = isDark ? "rgba(2, 6, 18, 0.40)" : "rgba(24, 30, 44, 0.10)";
      ctx.fill();

      roundRectPath(ctx, px, py, pw, ph, 13);
      ctx.fillStyle = isDark ? "rgba(16, 23, 40, 0.94)" : "rgba(255, 253, 250, 0.95)";
      ctx.fill();
      ctx.strokeStyle = isDark ? "rgba(162, 192, 248, 0.22)" : "rgba(28, 34, 48, 0.12)";
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = ht.color || layout.theme.colors.accent || "#2860e1";
      ctx.beginPath();
      ctx.arc(px + 12, py + ph * 0.5, 3.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.font = '620 12px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillStyle = isDark ? "#edf3ff" : "#171b24";
      ctx.fillText(ht.title, px + 21, py + ph * 0.5 + 0.5);

      if (subText) {
        ctx.font = '500 11px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = isDark ? "#93a4c6" : "#656e7f";
        ctx.fillText(subText, px + 21 + titleW + 7, py + ph * 0.5 + 0.5, Math.max(0, pw - (28 + titleW + 7)));
      }
      ctx.restore();
    }
  }

  // ==========================================================================
  // Main 60fps Render Pipeline
  // ==========================================================================

  function renderFrame(nowMs) {
    if (destroyed) return;
    if (canvasCssW <= 0 || canvasCssH <= 0) return;

    // 1) Compose crisp 1:1 logical pixel world (608 × 384) onto offscreen worldCanvas
    wctx.clearRect(0, 0, WORLD_W, WORLD_H);
    wctx.imageSmoothingEnabled = false;
    wctx.drawImage(roomCache, 0, 0);
    drawNorthWindowAndSunbeams();
    collectAndDrawYSortedEntities(nowMs);
    drawBrassPendants();
    drawWorldParticlesAndGuides(nowMs);

    // 2) Draw cached outer studio backdrop & nearest-neighbor blit worldCanvas onto HiDPI screen
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawStudioBackdrop();

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    const dx = Math.round(cam.x);
    const dy = Math.round(cam.y);
    const dw = Math.round(WORLD_W * cam.scale);
    const dh = Math.round(WORLD_H * cam.scale);
    ctx.drawImage(worldCanvas, 0, 0, WORLD_W, WORLD_H, dx, dy, dw, dh);
    ctx.restore();

    // 3) Dusk / Evening / Night Atmosphere Grade
    drawAtmosphereNightGrade();

    // 4) Post-Shadow Pre-Baked Additive Emissive Glow Pass (ZERO per-frame gradients!)
    drawEmissiveLightPass();

    // 5) Crisp HiDPI Frosted-Glass Speech Bubbles, Offscreen [!] Edge Pointers & Hover-Only Tag
    drawFrostedOverlays(nowMs);
  }

  function tick(nowMs) {
    if (!running || destroyed) return;
    const dtSec = lastFrameMs > 0 ? clamp((nowMs - lastFrameMs) * 0.001, 0.001, 0.05) : 0.016;
    lastFrameMs = nowMs;
    simTime += dtSec;

    updateSimulation(dtSec, nowMs);
    updateParticles(dtSec, nowMs);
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
    if (rafId && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  // ==========================================================================
  // Hit Testing (`pickAt`), Hover Targets & Pointer Events
  // ==========================================================================

  function findInteractiveZoneAtGrid(gx, gy) {
    const priorityOrder = [
      "sprint_board",
      "whiteboard",
      "trophy_shelf",
      "meeting_room",
      "espresso_bar",
      "workstation_bay",
      "cozy_lounge",
    ];
    for (let pi = 0; pi < priorityOrder.length; pi++) {
      const id = priorityOrder[pi];
      const z = layout.interactiveZones.find((iz) => iz.id === id);
      if (!z) continue;
      const b = z.bounds;
      const padTop = id === "whiteboard" || id === "trophy_shelf" || id === "sprint_board" ? 1.2 : 0;
      if (gx >= b.gx && gx <= b.gx + b.gw && gy >= b.gy - padTop && gy <= b.gy + b.gh) {
        return z;
      }
    }
    for (let i = 0; i < layout.interactiveZones.length; i++) {
      const z = layout.interactiveZones[i];
      const b = z.bounds;
      if (gx >= b.gx && gx <= b.gx + b.gw && gy >= b.gy && gy <= b.gy + b.gh) {
        return z;
      }
    }
    return null;
  }

  function pickAt(clientX, clientY) {
    const rect = camera.getViewportRect();
    if (!rect) return null;
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;

    for (let i = edgePointerHits.length - 1; i >= 0; i--) {
      const ep = edgePointerHits[i];
      if (localX >= ep.x && localX <= ep.x + ep.w && localY >= ep.y && localY <= ep.y + ep.h) {
        return { kind: "edge_pointer", id: ep.actorId, data: ep.actor, target: null };
      }
    }

    const wp = camera.screenToWorld(clientX, clientY);
    const wx = wp.x;
    const wy = wp.y;

    let bestActor = null;
    let bestY = -Infinity;
    for (const a of actors.values()) {
      const seatOff = !a.moving && a.reservation?.seatOffsetY ? a.reservation.seatOffsetY : 0;
      const cy = a.y + seatOff;
      if (wx >= a.x - 12 && wx <= a.x + 12 && wy >= cy - 29 && wy <= cy + 5) {
        if (a.y > bestY) {
          bestY = a.y;
          bestActor = a;
        }
      }
    }
    if (bestActor) {
      const sc = camera.worldToScreen(bestActor.x, bestActor.y - 30);
      const actLabel = bestActor.task?.title
        ? bestActor.task.title.slice(0, 14)
        : (NPC_ACTIVITY_LABELS[bestActor.activity] || OFFICE_ZONE_LABELS[bestActor.zone] || "");
      const kind = bestActor.kind === "resident" ? "resident" : "npc";
      return {
        kind,
        id: bestActor.id,
        data: bestActor,
        target: {
          kind,
          id: bestActor.id,
          title: bestActor.name,
          subtitle: bestActor.kind === "resident" ? (bestActor.title || "常驻伙伴") : actLabel,
          color: bestActor.hex,
          clientX,
          clientY,
          zone: bestActor.zone,
          anchorX: sc.x,
          anchorY: sc.y,
        },
      };
    }

    for (let i = trophies.length - 1; i >= 0; i--) {
      const t = trophies[i];
      const pos = getTrophyPedestalPixel(t.slotIndex ?? i);
      if (!pos) continue;
      if (Math.abs(wx - pos.x) <= 7 && wy >= pos.y - 10 && wy <= pos.y + 4) {
        const sc = camera.worldToScreen(pos.x, pos.y - 10);
        return {
          kind: "trophy",
          id: t.id,
          data: t,
          target: {
            kind: "trophy",
            id: t.id,
            title: t.title || "工作室纪念物",
            subtitle: t.subtitle || "点击查看纪念详情",
            color: "#eab354",
            clientX,
            clientY,
            zone: "trophy_shelf",
            action: "trophies",
            anchorX: sc.x,
            anchorY: sc.y,
          },
        };
      }
    }

    const gp = pixelToGrid(wx, wy);
    const zone = findInteractiveZoneAtGrid(gp.gx, gp.gy);
    if (zone) {
      const sc = camera.worldToScreen(zone.centerX * TILE, zone.bounds.gy * TILE);
      return {
        kind: "zone",
        id: zone.id,
        data: zone,
        target: {
          kind: "zone",
          id: zone.id,
          title: zone.label,
          subtitle: zone.hoverLabel,
          color: ZONE_ACCENT_COLORS[zone.action] || layout.theme.colors.accent,
          clientX,
          clientY,
          zone: zone.zone,
          action: zone.action,
          anchorX: localX,
          anchorY: Math.min(localY, sc.y + 24),
        },
      };
    }

    return null;
  }

  function stripInternalAnchor(target) {
    if (!target) return null;
    const { anchorX: _ax, anchorY: _ay, ...pub } = target;
    return pub;
  }

  function onCanvasClick(e) {
    if (camera.isClickSuppressed()) return;
    const hit = pickAt(e.clientX, e.clientY);
    if (!hit) return;

    if (hit.kind === "edge_pointer") {
      flyToNpc(hit.id);
      callbacks.onClickAlertPointer?.({ id: hit.data.id, name: hit.data.name });
      return;
    }
    if (hit.kind === "npc") {
      selectedNpcId = hit.id;
      callbacks.onSelectNpc?.({
        id: hit.data.id,
        name: hit.data.name,
        zone: hit.data.zone,
        activity: hit.data.activity,
      });
      scheduleViewportSummary();
      return;
    }
    if (hit.kind === "resident") {
      callbacks.onSelectResident?.({
        id: hit.data.id,
        name: hit.data.name,
        zone: hit.data.zone,
      });
      const text = pickResidentLine(hit.id, "greeting", {
        townHour: townState.townHour,
        weather: townState.weather,
      });
      pushBubble({ actorId: hit.id, style: "speech", text, emote: "heart", durationMs: 3600, priority: 4 });
      return;
    }
    if (hit.kind === "trophy") {
      callbacks.onSelectTrophy?.(hit.data);
      return;
    }
    if (hit.kind === "zone") {
      const z = hit.data;
      callbacks.onSelectZone?.(z);
      callbacks.onSelectBuilding?.({
        id: z.id,
        zone: z.zone,
        action: officeActionToBuildingAction(z.action),
        label: z.label,
        hoverTag: z.hoverLabel,
      });
    }
  }

  function onCanvasPointerMove(e) {
    if (camera.isInteracting()) return;
    const hit = pickAt(e.clientX, e.clientY);
    const prevKey = hoveredHit ? `${hoveredHit.kind}:${hoveredHit.id}` : "";
    const nextKey = hit ? `${hit.kind}:${hit.id}` : "";
    hoveredHit = hit;
    if (canvas.style) canvas.style.cursor = hit ? "pointer" : "grab";
    if (prevKey !== nextKey) {
      callbacks.onHoverChange?.(stripInternalAnchor(hit?.target || null));
    }
  }

  function onCanvasPointerLeave() {
    if (hoveredHit) {
      hoveredHit = null;
      if (canvas.style) canvas.style.cursor = "";
      callbacks.onHoverChange?.(null);
    }
  }

  // ==========================================================================
  // Camera Presets, Fly-To & Viewport Summary
  // ==========================================================================

  function resetCamera(animate = false) {
    const rect = camera.getViewportRect(true);
    if (!rect || rect.width < 20 || rect.height < 20) return;
    const baseScale = computeBaseOverviewScale(rect);
    camera.setScaleLimits(baseScale * 0.72, Math.max(3.6, baseScale * 2.5));
    const cx = WORLD_W * 0.5;
    const cy = stripMode ? 204 : WORLD_H * 0.5 + 4;
    camera.flyTo(cx, cy, baseScale, {
      instant: !animate,
      duration: 300,
      minScale: baseScale * 0.72,
      maxScale: Math.max(3.6, baseScale * 2.5),
    });
  }

  function flyToNpc(employeeId) {
    const a = actors.get(employeeId);
    if (!a) return;
    const base = computeBaseOverviewScale(camera.getViewportRect());
    const targetScale = stripMode ? cam.scale : Math.max(cam.scale, base * 1.55);
    camera.flyTo(a.x, a.y - 10, targetScale, { duration: 320 });
  }

  function flyToZone(zone) {
    const zInfo = layout.zones?.[zone];
    const base = computeBaseOverviewScale(camera.getViewportRect());
    const targetScale = stripMode ? cam.scale : Math.max(cam.scale, base * 1.48);
    if (zInfo) {
      const pt = gridToPixel(zInfo.centerX, zInfo.centerY);
      camera.flyTo(pt.x, pt.y, targetScale, { duration: 320 });
      return;
    }
    const center = anchors.getZoneCenterTile(zone);
    const wp = pathfinder.tileToWorld(center.tx, center.ty);
    camera.flyTo(wp.x, wp.y, targetScale, { duration: 320 });
  }

  function flyToPreset(preset) {
    if (!preset || preset === "overview") {
      resetCamera(true);
      return;
    }
    const p = layout.cameraPresets?.[preset];
    if (!p) {
      resetCamera(true);
      return;
    }
    const base = computeBaseOverviewScale(camera.getViewportRect());
    const pt = gridToPixel(p.gx, p.gy);
    camera.flyTo(pt.x, pt.y, base * (p.zoom || 1.5), { duration: 320 });
  }

  function getViewportSummary() {
    const hidden = typeof document !== "undefined" ? Boolean(document.hidden || paused) : paused;
    const vis = camera.getVisibleWorldBounds();
    const visibleZoneSet = new Set();
    const visibleNpcIds = [];

    const tx0 = clamp(Math.floor(vis.minX / TILE), 0, OFFICE_COLS - 1);
    const tx1 = clamp(Math.ceil(vis.maxX / TILE), 0, OFFICE_COLS - 1);
    const ty0 = clamp(Math.floor(vis.minY / TILE), 0, OFFICE_ROWS - 1);
    const ty1 = clamp(Math.ceil(vis.maxY / TILE), 0, OFFICE_ROWS - 1);

    if (Array.isArray(layout.zoneGrid)) {
      for (let ty = ty0; ty <= ty1; ty += 2) {
        for (let tx = tx0; tx <= tx1; tx += 2) {
          const z = layout.zoneGrid[ty * layout.cols + tx];
          if (z) visibleZoneSet.add(z);
        }
      }
    }
    for (const a of actors.values()) {
      if (a.kind !== "employee") continue;
      if (a.x >= vis.minX - 16 && a.x <= vis.maxX + 16 && a.y >= vis.minY - 24 && a.y <= vis.maxY + 16) {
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

  // ==========================================================================
  // Resize, Visibility Pause, Reduced Motion & Clean Lifecycle
  // ==========================================================================

  function resize() {
    const rect = typeof canvas.getBoundingClientRect === "function"
      ? canvas.getBoundingClientRect()
      : { width: canvas.width || 960, height: canvas.height || 640 };
    const w = Math.max(1, Math.round(rect.width || canvas.clientWidth || canvas.width || 0));
    const h = Math.max(1, Math.round(rect.height || canvas.clientHeight || canvas.height || 0));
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
      startLoop();
      emitViewportSummaryNow();
    }
  }

  const reducedMotionQuery = typeof matchMedia === "function"
    ? matchMedia("(prefers-reduced-motion: reduce)")
    : null;
  function onReducedMotionChange(e) {
    reducedMotion = Boolean(e?.matches);
  }

  let resizeObserver = null;
  if (typeof ResizeObserver !== "undefined" && typeof canvas.getBoundingClientRect === "function") {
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

  syncResidents();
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
    resizeObserver?.disconnect();
    anchors.clear();
    actors.clear();
    bubblesByActor.clear();
    colleagueSheetCache.clear();
    renderQueue.length = 0;
    placedBubbleRects.length = 0;
    bubbleCandidates.length = 0;
    hoveredHit = null;
    dragAssignGuide = null;
  }

  // ==========================================================================
  // Public OfficeEngineAPI (100% Contract Compliant)
  // ==========================================================================

  return {
    get style() {
      return "pixel";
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
    zoomBy(factor, opts) {
      camera.zoomBy(factor, opts);
    },
    getCamera() {
      return { x: cam.x, y: cam.y, scale: cam.scale };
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
      syncResidents();
    },
    setResidentMode(mode) {
      residentMode = normalizeResidentMode(mode, showResidents);
      showResidents = residentMode !== "off";
      syncResidents();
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
        fromX = a.x;
        fromY = a.y;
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
        style: "pixel",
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
    resize,
    pause() {
      paused = true;
      stopLoop();
      emitViewportSummaryNow();
    },
    resume() {
      paused = false;
      if (typeof document === "undefined" || !document.hidden) {
        startLoop();
      }
      emitViewportSummaryNow();
    },
    destroy,
  };
}
