// 64×64 Sculpted Chibi Pixel-Art Rig & Smooth 60fps Hybrid Skeletal Timeline Engine.
//
// Each character has 7 anatomical 64×64 pixel-art parts (head, torso, armL, armR, legL, legR, prop)
// across 3 aligned perspectives (front, 3/4 side, back) sharing identical anchor coordinates so
// angle transitions never teleport limbs.
//
// Animations use `storyClip(id, name, beats, options)` (or backward-compatible `clip(...)`) to produce:
//   1. A continuous 60fps `timeline` with easing curves, anatomical joint pivots, smooth 2.5D turn
//      squeeze, long readable comedic holds (6.5–10s), zero FX shiver, and calm settle to idle.
//   2. A backward-compatible discrete `keyframes[]` + `durations[]` sample table for static/SVG callers.

import {
  buildAngleProps,
  buildBackArmParts,
  buildBackHeadParts,
  buildBackLegParts,
  buildBackProps,
  buildBackTorsoParts,
  buildSideArmParts,
  buildSideHeadParts,
  buildSideLegParts,
  buildSideProps,
  buildSideTorsoParts,
  shadePaletteForAngle,
} from "./pixel-rig-angles.js";

export { shadePaletteForAngle };

export const PIXEL_GRID_SIZE = 64;
export const RIG_PARTS = Object.freeze(["head", "torso", "armL", "armR", "legL", "legR", "prop"]);
export const RIG_ANGLES = Object.freeze(["front", "side", "back"]);

export const HEAD_EXPRESSIONS = Object.freeze([
  "calm", "blink", "happy", "smug", "deadpan", "shock", "starry",
  "sweat", "dizzy", "sleepy", "angry", "cry", "bliss", "wink", "heart",
]);

export const HAIR_STYLES = Object.freeze([
  "short", "spiky", "long", "wavy", "ponytail", "twintails", "bob", "fluffy", "bun", "sidepart",
]);

export const COAT_STYLES = Object.freeze([
  "hoodie", "labcoat", "chef", "apron", "cafe", "trench", "fire",
  "vest", "overalls", "robe", "jersey", "pilot", "ninja", "spacesuit", "jacket",
]);

/** Anatomical rotation/scale pivots in 64×64 SVG viewBox space (identical vertical anchors across angles). */
export const PART_PIVOTS = Object.freeze({
  front: {
    body: [32, 58], shadow: [32, 59], head: [32, 34], torso: [32, 48],
    armL: [21, 38], armR: [43, 38], legL: [26, 49], legR: [38, 49],
    prop: [32, 36], backProp: [32, 36], fx: [32, 22], fx2: [32, 22],
  },
  side: {
    body: [32, 58], shadow: [32, 59], head: [32, 34], torso: [32, 48],
    armL: [34, 38], armR: [30, 38], legL: [33, 49], legR: [29, 49],
    prop: [36, 36], backProp: [28, 36], fx: [32, 22], fx2: [32, 22],
  },
  back: {
    body: [32, 58], shadow: [32, 59], head: [32, 34], torso: [32, 48],
    armL: [21, 38], armR: [43, 38], legL: [26, 49], legR: [38, 49],
    prop: [32, 36], backProp: [32, 36], fx: [32, 22], fx2: [32, 22],
  },
});

/** Smooth easing curves for 60fps skeletal interpolation (zero twitchy linear snapping). */
export const EASINGS = Object.freeze({
  linear: (t) => t,
  easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  easeOutCubic: (t) => 1 - Math.pow(1 - t, 3),
  easeInQuad: (t) => t * t,
  easeOutBack: (t) => {
    const c1 = 1.45;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  hold: (t) => (t < 1 ? 0 : 1),
});

/** Mix a #rrggbb color toward white (amount > 0) or black (amount < 0). */
export function shade(hex, amount) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex || "") ? hex : "#3878fb";
  const n = parseInt(clean.slice(1), 16), t = amount < 0 ? 0 : 255, k = Math.abs(amount);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (t - v) * k));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}

// ============================================================================
// Low-level 64×64 Grid Primitives & Soft-Chamfer Pixel Helpers
// ============================================================================

export function blank(size = PIXEL_GRID_SIZE) {
  return Array.from({ length: size }, () => Array(size).fill("."));
}

export function clone(src) {
  return src.map((row) => [...row]);
}

export function px(g, x, y, ch) {
  if (x >= 0 && x < g.length && y >= 0 && y < g.length) g[y][x] = ch;
  return g;
}

export function fill(g, x, y, w, h, ch) {
  const n = g.length;
  for (let r = y; r < y + h; r++) {
    if (r < 0 || r >= n) continue;
    for (let c = x; c < x + w; c++) {
      if (c >= 0 && c < n) g[r][c] = ch;
    }
  }
  return g;
}

/** Fill a rounded-corner rectangle on the 64×64 grid (radius 1–3) for organic chibi silhouettes. */
export function fillRounded(g, x, y, w, h, ch, r = 2) {
  fill(g, x, y, w, h, ch);
  if (r >= 1 && w >= 4 && h >= 4) {
    px(g, x, y, "."); px(g, x + w - 1, y, ".");
    px(g, x, y + h - 1, "."); px(g, x + w - 1, y + h - 1, ".");
  }
  if (r >= 2 && w >= 6 && h >= 6) {
    px(g, x + 1, y, "."); px(g, x, y + 1, ".");
    px(g, x + w - 2, y, "."); px(g, x + w - 1, y + 1, ".");
    px(g, x + 1, y + h - 1, "."); px(g, x, y + h - 2, ".");
    px(g, x + w - 2, y + h - 1, "."); px(g, x + w - 1, y + h - 2, ".");
  }
  if (r >= 3 && w >= 10 && h >= 10) {
    px(g, x + 2, y, "."); px(g, x, y + 2, ".");
    px(g, x + w - 3, y, "."); px(g, x + w - 1, y + 2, ".");
    px(g, x + 2, y + h - 1, "."); px(g, x, y + h - 3, ".");
    px(g, x + w - 3, y + h - 1, "."); px(g, x + w - 1, y + h - 3, ".");
  }
  return g;
}

/** Stamp a native-resolution ASCII patch at (ox, oy). `.` keeps existing pixel, `_` erases to transparent. */
export function stamp(target, ox, oy, lines) {
  const n = target.length;
  for (let r = 0; r < lines.length; r++) {
    const y = oy + r;
    if (y < 0 || y >= n) continue;
    const row = lines[r];
    for (let c = 0; c < row.length; c++) {
      const x = ox + c;
      if (x < 0 || x >= n) continue;
      const ch = row[c];
      if (ch === ".") continue;
      target[y][x] = ch === "_" ? "." : ch;
    }
  }
  return target;
}

/**
 * Stamp a 32×32-coordinate ASCII art patch into 64×64 space using EPX-style pixel-art corner beveling,
 * turning chunky diagonal staircases into crisp, organic 64×64 pixel curves while staying 100% pixel art.
 */
export function stamp2x(target, ox32, oy32, lines, smooth = true) {
  const h = lines.length;
  const at = (c, r) => (r >= 0 && r < h && c >= 0 && c < lines[r].length ? lines[r][c] : ".");
  const solid = (ch) => ch !== "." && ch !== "_";
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < lines[r].length; c++) {
      const P = at(c, r);
      if (P === ".") continue;
      const x = (ox32 + c) * 2, y = (oy32 + r) * 2;
      if (P === "_") {
        fill(target, x, y, 2, 2, ".");
        continue;
      }
      if (!smooth) {
        fill(target, x, y, 2, 2, P);
        continue;
      }
      const U = at(c, r - 1), D = at(c, r + 1), L = at(c - 1, r), R = at(c + 1, r);
      let q0 = P, q1 = P, q2 = P, q3 = P;
      if (U === L && U !== D && L !== R && solid(U)) q0 = U;
      if (U === R && U !== D && R !== L && solid(U)) q1 = U;
      if (D === L && D !== U && L !== R && solid(D)) q2 = D;
      if (D === R && D !== U && R !== L && solid(D)) q3 = D;
      const count = (solid(U) ? 1 : 0) + (solid(D) ? 1 : 0) + (solid(L) ? 1 : 0) + (solid(R) ? 1 : 0);
      if (count >= 2) {
        if (!solid(U) && !solid(L) && solid(D) && solid(R)) q0 = ".";
        if (!solid(U) && !solid(R) && solid(D) && solid(L)) q1 = ".";
        if (!solid(D) && !solid(L) && solid(U) && solid(R)) q2 = ".";
        if (!solid(D) && !solid(R) && solid(U) && solid(L)) q3 = ".";
      }
      if (q0 !== ".") px(target, x, y, q0);
      if (q1 !== ".") px(target, x + 1, y, q1);
      if (q2 !== ".") px(target, x, y + 1, q2);
      if (q3 !== ".") px(target, x + 1, y + 1, q3);
    }
  }
  return target;
}

function stamp2xAt64(target, ox64, oy64, lines) {
  for (let r = 0; r < lines.length; r++) {
    const row = lines[r];
    for (let c = 0; c < row.length; c++) {
      const ch = row[c];
      if (ch === ".") continue;
      fill(target, ox64 + c * 2, oy64 + r * 2, 2, 2, ch === "_" ? "." : ch);
    }
  }
  return target;
}

/** Create a 64×64 part sprite from a 32-space patch (with EPX pixel beveling). */
export function partPatch(ox32, oy32, lines, smooth = true) {
  return stamp2x(blank(), ox32, oy32, lines, smooth);
}

/** Create a 64×64 part sprite directly from native 64×64 coordinates. */
export function partNative(ox64, oy64, lines) {
  return stamp(blank(), ox64, oy64, lines);
}

/** Horizontally flip a 64×64 part around the center axis (x ↔ 63 - x). */
export function flipMatrixH(src) {
  const n = src.length, out = blank(n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const ch = src[y][x];
      if (ch !== ".") out[y][n - 1 - x] = ch;
    }
  }
  return out;
}

function blitPart(target, src, dx = 0, dy = 0, flip = false) {
  if (!src) return;
  const n = target.length, mat = flip ? flipMatrixH(src) : src;
  for (let y = 0; y < n; y++) {
    const ny = y + dy;
    if (ny < 0 || ny >= n) continue;
    const row = mat[y];
    for (let x = 0; x < n; x++) {
      const ch = row[x];
      if (ch === ".") continue;
      const nx = x + dx;
      if (nx >= 0 && nx < n) target[ny][nx] = ch;
    }
  }
}

/** Add a crisp 1px native-64×64 hue-shifted dark-ink outline around solid body/prop pixels (skipping `Z`). */
export function outline(src, ch = "O") {
  const n = src.length, out = clone(src);
  const solid = (x, y) => {
    if (x < 0 || x >= n || y < 0 || y >= n) return false;
    const c = src[y][x];
    return c !== "." && c !== "Z" && c !== ch;
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (src[y][x] !== ".") continue;
      if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) out[y][x] = ch;
    }
  }
  return out;
}

function blitAfterimage(target, src, dx, dy, tint = "c") {
  const n = target.length;
  for (let y = 0; y < n; y++) {
    const ny = y + dy;
    if (ny < 0 || ny >= n) continue;
    for (let x = 0; x < n; x++) {
      const ch = src[y][x];
      if (ch === "." || ch === "Z") continue;
      const nx = x + dx;
      if (nx >= 0 && nx < n && target[ny][nx] === ".") target[ny][nx] = tint;
    }
  }
}

export function petrifyMatrix(src) {
  const map = {
    S: "w", s: "G", P: "w", m: "g", A: "G", a: "w", d: "g", H: "g", h: "G", k: "O",
    N: "g", n: "G", B: "g", b: "G", R: "g", Y: "w", F: "G", C: "w", V: "G", M: "G", U: "g",
  };
  return src.map((row) => row.map((c) => map[c] || c));
}

function scaleMatrix(src, factor) {
  const n = src.length, out = blank(n);
  const dstSize = Math.max(8, Math.round(n * factor));
  const ox = Math.floor((n - dstSize) / 2);
  const oy = Math.min(n - 6 - dstSize, Math.round(58 - dstSize));
  for (let y = 0; y < dstSize; y++) {
    const sy = Math.min(n - 1, Math.floor(y / factor));
    for (let x = 0; x < dstSize; x++) {
      const sx = Math.min(n - 1, Math.floor(x / factor));
      const c = src[sy][sx];
      if (c && c !== "." && c !== "Z") px(out, ox + x, oy + y, c);
    }
  }
  return out;
}

// ============================================================================
// Hue-Shifted Soft Cozy Color Palettes
// ============================================================================

export const SKIN = {
  fair: { S: "#ffe8d6", s: "#eab99f", P: "#ff9eb0", m: "#c86b6d" },
  peach: { S: "#ffd9ba", s: "#e3a682", P: "#f9929c", m: "#bd635e" },
  warm: { S: "#f3c197", s: "#d29166", P: "#eb8582", m: "#ab554b" },
  tan: { S: "#da9b6c", s: "#b57449", P: "#d8776e", m: "#90463c" },
  deep: { S: "#b8744b", s: "#8d502e", P: "#b86259", m: "#6e3328" },
};

export const BASE_PALETTE = {
  O: "#231f38", // hue-shifted deep indigo-plum ink (softer & richer than pure black)
  E: "#1a172b", // deep pupil ink
  N: "#2f3d5c", n: "#4b608a",
  W: "#ffffff", w: "#d8e2f0", G: "#99a9c2", g: "#526078",
  B: "#7d4b2d", b: "#e3b278", K: "#522f1c",
  R: "#f44353", r: "#bd1e2e", Y: "#ffc83d", y: "#fff3a6",
  C: "#26d9f2", c: "#aef4ff", V: "#2ad176", v: "#168a4b",
  M: "#f557a8", U: "#a862f7", u: "#dfbeff", F: "#ff7e29",
  Z: "rgba(22, 26, 48, 0.16)",
};

export function makePalette(skin, hair, extra = {}) {
  return (hex) => ({
    ...BASE_PALETTE,
    ...skin,
    ...hair,
    A: hex,
    a: shade(hex, 0.34),
    d: shade(hex, -0.30),
    ...extra,
  });
}

// ============================================================================
// Reusable Whimsical Prop & FX Pixel-Art Library (64×64 Native & 2× Patches)
// ============================================================================

const FX_ART_SPEC = {
  sparkle: { ox: 26, oy: 6, lines: ["...Y...", "..yWy..", ".yWWWy.", "YWWWWWY", ".yWWWy.", "..yWy..", "...Y..."], native: true },
  sparkles: { ox: 6, oy: 4, lines: [
    "....Y............................................Y..",
    "...yWy..................Y.......................yWy.",
    "..YWWWY................yWy.....................YWWWY",
    "...yWy..................Y.......................yWy.",
    "....Y............................................Y..",
    ".............C......................................",
    "............cWc............................M........",
    ".............C............................mWm.......",
  ], native: true },
  star: { ox: 25, oy: 4, lines: ["...Y...", "..YYY..", "YYYYYYY", ".YYWYY.", "..YYY..", ".YY.YY."], native: false },
  stars: { ox: 3, oy: 2, lines: [
    "..Y...............Y.....",
    ".YYY....y........YYY....",
    "..Y....yWy........Y..y..",
    "........y...........yWy.",
  ], native: false },
  heart: { ox: 26, oy: 6, lines: [".MM.MM.", "MMWMMMM", "MMMMMMM", ".MMMMM.", "..MMM..", "...M..."], native: false },
  hearts: { ox: 4, oy: 3, lines: [
    ".MM.MM...........MM.MM.",
    "MMMMMMM....M....MMMMMMM",
    ".MMMMM....MMM....MMMMM.",
    "..MMM......M......MMM..",
    "...M...............M...",
  ], native: false },
  sweat: { ox: 44, oy: 12, lines: ["..C..", ".CWC.", "CWWCC", "CCCCC", ".CCC."], native: true },
  tears: { ox: 19, oy: 26, lines: [
    "CC....................CC",
    "cC....................Cc",
    "CC....................CC",
    "cC....................Cc",
    ".C....................C.",
  ], native: true },
  halo: { ox: 18, oy: 4, lines: [
    "....YYYYYYYYYYYYYYYY....",
    "..YYyWWWWWWWWWWWWWWyYY..",
    ".YY..................YY.",
    "..YYYYYYYYYYYYYYYYYYYY..",
  ], native: true },
  lightbulb: { ox: 24, oy: 1, lines: [
    "....Y....Y....",
    "..y.YYYYYY.y..",
    "...YYWWWWYY...",
    "..YYWWyyWWYY..",
    "..YYYYYYYYYY..",
    "...YYYYYYYY...",
    "....gggggg....",
    ".....GGGG.....",
  ], native: true },
  question: { ox: 26, oy: 2, lines: [
    ".YYYYY.",
    "YY...YY",
    ".....YY",
    "...YYY.",
    "...YY..",
    ".......",
    "...YY..",
  ], native: true },
  exclaim: { ox: 29, oy: 2, lines: ["YYYY", "YWWY", "YYYY", ".YY.", ".YY.", "....", ".YY."], native: true },
  note: { ox: 42, oy: 8, lines: ["...MMMM", "...M..M", "...M...", ".MMM...", "MMMM...", ".MM...."], native: true },
  notes: { ox: 4, oy: 3, lines: [
    "..MM...............CC...",
    "..M..M.....YY......C..C.",
    ".MM........Y..Y...CC....",
    "MM........YY.....CC.....",
  ], native: false },
  fire: { ox: 20, oy: 18, lines: [
    ".....R.......F.....",
    "....RFR.....FYF....",
    "...RFFFR...FYYYF...",
    "..RFFYFFR.FFYWWFF..",
    "..FFYYYFF.FFYYYFF..",
    "...FFFFF...FFFFF...",
  ], native: true },
  flame: { ox: 24, oy: 14, lines: [
    "....R....",
    "...RFR...",
    "..RFFFR..",
    ".RFFYFFR.",
    ".FFYWWFF.",
    "..FYYYF..",
    "...FFF...",
  ], native: true },
  smoke: { ox: 18, oy: 10, lines: [
    "....wwWWWWww....",
    "..wWWWWWWWWWWw..",
    ".wWWWWwWWWWWWWw.",
    ".WWWWWWWWWWWWWW.",
    "..wWWWWWWWWWWw..",
    "....wwWWWWww....",
  ], native: false },
  cloud: { ox: 18, oy: 2, lines: [
    "....WWWWWW....",
    "..WWWWWWWWWW..",
    ".WWWWWWWWWWWW.",
    "wWWWWWWWWWWWWw",
    ".wwwwwwwwwwww.",
  ], native: false },
  rainbow: { ox: 8, oy: 2, lines: [
    "......RRRRRRRRRRRR......",
    "....RRFFFFFFFFFFFFRR....",
    "...RFFYYYYYYYYYYYYFFR...",
    "..RFYYVVVVVVVVVVVVYYFR..",
    ".RFYVCCCCCCCCCCCCCCVYFR.",
    ".RYVCUUUUUUUUUUUUUUCVYR.",
  ], native: false },
  confetti: { ox: 4, oy: 2, lines: [
    "Y...M.....C.....Y...M...",
    "..C....Y.....M.....C..Y.",
    "M....C....V.....Y......M",
    "...Y...M.....C.....V....",
  ], native: false },
  lightning: { ox: 26, oy: 2, lines: [
    "....YYYY",
    "...YYWW.",
    "..YYYY..",
    ".YYYYYY.",
    "...YYY..",
    "..YY....",
    ".Y......",
  ], native: true },
  bubble: { ox: 40, oy: 8, lines: [
    "..cCCc..",
    ".cW..Cc.",
    "cW....Cc",
    "c......C",
    ".c....Cc",
    "..cCCc..",
  ], native: true },
  bubbles: { ox: 36, oy: 4, lines: [
    "......cCCc..",
    ".....cW..Cc.",
    "..CC.c....C.",
    ".CWC..cCCc..",
    "..CC........",
    "....cC......",
    "...cWC......",
    "....cC......",
  ], native: true },
  zzz: { ox: 42, oy: 6, lines: [
    ".....CCCC",
    ".......C.",
    "......C..",
    ".....CCCC",
    ".CCC.....",
    "...C.....",
    ".CCC.....",
  ], native: true },
  check: { ox: 22, oy: 4, lines: [
    ".......VV",
    "......VV.",
    ".....VV..",
    "VV..VV...",
    ".VVVV....",
    "..VV.....",
  ], native: false },
  duck: { ox: 40, oy: 24, lines: [
    "..YYYY..",
    ".YYEYYY.",
    ".YYYYYFF",
    "YYYYYY..",
    "YYYYYYY.",
    ".YYYYY..",
  ], native: false },
  cat: { ox: 40, oy: 22, lines: [
    "W....W",
    "WWWWWW",
    "WEWWEW",
    "WPWWPW",
    ".WWWW.",
    ".WWWW.",
  ], native: false },
  frog: { ox: 40, oy: 24, lines: [
    ".V..V.",
    "VEVVEV",
    "VVVVVV",
    "VVPPIV".replace("I", "V"),
    ".VVVV.",
  ], native: false },
  fish: { ox: 40, oy: 20, lines: [
    "....CCC..",
    "C..CCWCC.",
    "CCCCCCCCC",
    "C..CCCCC.",
    "....CCC..",
  ], native: false },
  ufo: { ox: 18, oy: 2, lines: [
    "....cCCc....",
    "...CWCCCc...",
    ".gggggggggg.",
    "gYYgCCgYYgCg",
    ".gggggggggg.",
  ], native: false },
  alien: { ox: 42, oy: 18, lines: [
    ".V....V.",
    "..V..V..",
    "..VVVV..",
    ".VEVVEV.",
    ".VVVVVV.",
    "..VVVV..",
  ], native: false },
  bsod: { ox: 18, oy: 4, lines: [
    "gggggggggggg",
    "gCCCCCCCCCCg",
    "gCWCCWWCCCCg",
    "gCCCWCCCCCCg",
    "gCWWWWWCCCCg",
    "gggggggggggg",
  ], native: false },
  trophy: { ox: 22, oy: 4, lines: [
    "YYYYYYYY",
    "YYWWYYYY",
    ".YYYYYY.",
    "..YYYY..",
    "...YY...",
    "..YYYY..",
  ], native: false },
  marshmallow: { ox: 40, oy: 16, lines: [
    "..WWWW..",
    ".WWWWWW.",
    ".WWbbWW.",
    "..bbbb..",
    "...BB...",
    "...BB...",
  ], native: true },
  flower: { ox: 40, oy: 16, lines: [
    "..YYYY..",
    ".YYBBYY.",
    "YYBWWBYY",
    ".YYBBYY.",
    "..YYYY..",
    "...vv...",
    "..vVVv..",
    "...vv...",
  ], native: false },
  carrot: { ox: 40, oy: 14, lines: [
    ".vVvVv.",
    "..vVv..",
    ".FFFFF.",
    ".FFYFF.",
    "..FFF..",
    "...F...",
  ], native: false },
  snowman: { ox: 40, oy: 16, lines: [
    "..WWWW..",
    ".WEWWEW.",
    ".WWFFWW.",
    "..WWWW..",
    ".WWWWWW.",
    "WWgWWgWW",
    ".WWWWWW.",
  ], native: false },
  papercrane: { ox: 38, oy: 6, lines: [
    "....WW....",
    "...WWWW...",
    "WWWWWWWWW.",
    "..WWWWWW..",
    "...WW..W..",
  ], native: false },
  teacup: { ox: 38, oy: 20, lines: [
    ".w..w.",
    "VVVVVV",
    "WWWWWw",
    ".WWWW.",
  ], native: false },
  sweetpotato: { ox: 40, oy: 18, lines: [
    "..UUU..",
    ".UYYYU.",
    "UYWWWYU",
    ".UYYYU.",
    "..UUU..",
  ], native: false },
  glint: { ox: 10, oy: 18, lines: [
    "....................W....................",
    "..........wWWWWWWWWWWWWWWWWWWWw..........",
    "WwwwwWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWwwwwW",
    "..........wWWWWWWWWWWWWWWWWWWWw..........",
    "....................W....................",
  ], native: true },
  aura: { ox: 6, oy: 6, lines: [
    "....Y............................................Y....",
    "..Y..................................................Y..",
    ".Y....................................................Y.",
    "Y......................................................Y",
    ".Y....................................................Y.",
    "..Y..................................................Y..",
  ], native: true },
  soundwave: { ox: 44, oy: 14, lines: [
    "..C....",
    "...C..C",
    "....C..C",
    "....C..C",
    "...C..C",
    "..C....",
  ], native: true },
  cross: { ox: 42, oy: 8, lines: ["..RR..", "..RR..", "RRRRRR", "RRRRRR", "..RR..", "..RR.."], native: true },
  polaroid: { ox: 38, oy: 6, lines: [
    "WWWWWWWW",
    "WCCCCCCW",
    "WCCYYCCW",
    "WCVVVVCW",
    "WWWWWWWW",
    "WWWWWWWW",
  ], native: false },
  ghost: { ox: 24, oy: 2, lines: [
    "..WWWW..",
    ".WWWWWW.",
    "WWEWWEWW",
    "WWWWWWWW",
    "WW.WW.WW",
  ], native: false },
  sun: { ox: 18, oy: 1, lines: [
    "....Y....Y....",
    "..Y.YYYYYY.Y..",
    "...YYyWWyYY...",
    "Y.YYEYYYEYY.Y.",
    "...YYYYYYYY...",
    "..Y.YYYYYY.Y..",
    "....Y....Y....",
  ], native: false },
  crown: { ox: 22, oy: 2, lines: [
    "Y...Y...Y",
    "YY.YYY.YY",
    "YYYYYYYYY",
    "YYRYYYRYY",
    "YYYYYYYYY",
  ], native: false },
  music_bars: { ox: 6, oy: 6, lines: [
    "MM......................CC",
    "MM..YY..............YY..CC",
    "MM..YY..CC......MM..YY..CC",
  ], native: false },
};

const fxArtCache = new Map();

/** Lazily build & cache a 64×64 matrix for any named FX_ART item (optionally offset by ox, oy). */
export function getFxArtMatrix(name) {
  if (!name || !FX_ART_SPEC[name]) return null;
  let mat = fxArtCache.get(name);
  if (!mat) {
    const spec = FX_ART_SPEC[name];
    mat = blank();
    if (spec.native) stamp(mat, spec.ox, spec.oy, spec.lines);
    else stamp2x(mat, Math.round(spec.ox / 2), Math.round(spec.oy / 2), spec.lines, true);
    fxArtCache.set(name, mat);
  }
  return mat;
}

export const FX_ART = Object.freeze(Object.keys(FX_ART_SPEC));

/** Build a reusable 64×64 prop matrix from any FX_ART preset positioned at native (ox64, oy64). */
export function makePropArt(name, ox64 = null, oy64 = null) {
  const spec = FX_ART_SPEC[name];
  if (!spec) return blank();
  const g = blank();
  const ox = ox64 ?? spec.ox;
  const oy = oy64 ?? spec.oy;
  if (spec.native) stamp(g, ox, oy, spec.lines);
  else stamp2x(g, Math.round(ox / 2), Math.round(oy / 2), spec.lines, true);
  return g;
}

/** Build a 64×64 FX matrix from either a named `FX_ART` spec, raw `[[ox, oy, lines, is2x]]`, or `{ lines, ox, oy }`. */
export function resolveFxMatrix(fxInput) {
  if (!fxInput) return null;
  if (typeof fxInput === "string") return getFxArtMatrix(fxInput);
  if (Array.isArray(fxInput)) {
    const g = blank();
    for (const item of fxInput) {
      if (!item) continue;
      const [ox, oy, lines, is2x] = item;
      if (is2x) stamp2xAt64(g, ox, oy, lines);
      else stamp(g, ox, oy, lines);
    }
    return g;
  }
  if (fxInput.art) return getFxArtMatrix(fxInput.art);
  if (fxInput.matrix) return fxInput.matrix;
  if (fxInput.lines) {
    const g = blank();
    if (fxInput.is2x) stamp2xAt64(g, fxInput.ox ?? 0, fxInput.oy ?? 0, fxInput.lines);
    else stamp(g, fxInput.ox ?? 0, fxInput.oy ?? 0, fxInput.lines);
    return g;
  }
  return null;
}

// ============================================================================
// Sculpted 64×64 Chibi Skeletal Part Builders (Front View)
// ============================================================================

function normalizeHairStyle(style) {
  if (style === "messy") return "fluffy";
  if (style === "flowing") return "wavy";
  return style || "short";
}

function drawBaseHead64({ gender = "male", hairStyle = "short", eyeStyle, hatFn, beardFn } = {}) {
  const g = blank();
  const isF = gender === "female";
  const hs = normalizeHairStyle(hairStyle);

  // 1. Back hair silhouettes (lush sculpted 64×64 curves framing shoulders)
  if (hs === "long") {
    fillRounded(g, 15, 16, 34, 24, "H", 3);
    fill(g, 14, 22, 36, 15, "H");
    fill(g, 15, 34, 6, 7, "k"); fill(g, 43, 34, 6, 7, "k");
    px(g, 15, 40, "."); px(g, 48, 40, ".");
    fill(g, 16, 26, 2, 10, "h"); fill(g, 46, 26, 2, 10, "k");
  } else if (hs === "wavy") {
    fillRounded(g, 14, 16, 36, 23, "H", 3);
    fill(g, 12, 23, 40, 13, "H");
    px(g, 12, 23, "."); px(g, 51, 23, "."); px(g, 12, 35, "."); px(g, 51, 35, ".");
    fill(g, 13, 34, 6, 6, "k"); fill(g, 45, 34, 6, 6, "k");
    fill(g, 15, 39, 4, 2, "k"); fill(g, 45, 39, 4, 2, "k");
  } else if (hs === "ponytail") {
    stamp(g, 44, 16, [
      ".HHHHH..",
      "HHHHHHH.",
      ".HHHHHHH",
      "..HHHHHk",
      "...HHHkk",
      "...HHkkk",
      "....kkk.",
      ".....kk.",
    ]);
    fill(g, 43, 18, 3, 3, "A"); // bright cute hair tie!
    px(g, 45, 17, "h"); px(g, 46, 17, "h");
  } else if (hs === "twintails") {
    stamp(g, 9, 17, [
      "..HHHHH",
      ".HHHHHH",
      "HHHHH..",
      "kHHHH..",
      "kkHH...",
      "kkk....",
      ".kk....",
    ]);
    stamp(g, 47, 17, [
      "HHHHH..",
      "HHHHHH.",
      "..HHHHH",
      "..HHHHk",
      "...HHkk",
      "....kkk",
      "....kk.",
    ]);
    fill(g, 15, 18, 3, 3, "A"); fill(g, 46, 18, 3, 3, "A");
  } else if (hs === "bob") {
    fillRounded(g, 15, 16, 34, 21, "H", 3);
    fill(g, 14, 22, 36, 12, "H");
    fill(g, 15, 31, 5, 5, "k"); fill(g, 44, 31, 5, 5, "k");
    px(g, 15, 35, "."); px(g, 48, 35, ".");
  }

  // 2. Sculpted Rounded Chibi Face (soft puffy cheeks, tapered chin, cute ears)
  fillRounded(g, 19, 17, 26, 16, "S", 3);
  fill(g, 22, 32, 20, 2, "S");
  fill(g, 24, 33, 16, 1, "s"); // delicate chin contour shadow
  px(g, 21, 31, "s"); px(g, 42, 31, "s"); // soft under-cheek shade
  // Rounded cute ears
  fill(g, 17, 24, 2, 5, "S"); px(g, 17, 24, "."); px(g, 17, 28, "."); px(g, 18, 27, "s");
  fill(g, 45, 24, 2, 5, "S"); px(g, 46, 24, "."); px(g, 46, 28, "."); px(g, 45, 27, "s");

  // 3. Sculpted 64×64 Layered Hair Crown, Highlights & Side Locks
  if (hs === "spiky") {
    fillRounded(g, 18, 12, 28, 8, "H", 2);
    fill(g, 21, 10, 22, 3, "H");
    stamp(g, 19, 7, [
      "...HH.....HHH....HH...",
      "..HHHH...HHHHH..HHHH..",
      ".HHHHHHHHHHHHHHHHHHHH.",
    ]);
    fill(g, 22, 13, 7, 2, "h"); fill(g, 34, 13, 7, 2, "h");
    fill(g, 18, 17, 3, 7, "H"); fill(g, 43, 17, 3, 7, "H");
    // Jagged stylish bangs
    stamp(g, 20, 18, [
      "HHH.HHHH.HHHH.HHH.HHHHHH",
      "kk...kk...kk...kk...kk..",
    ]);
  } else if (hs === "bun") {
    fillRounded(g, 26, 5, 12, 8, "H", 2);
    fill(g, 28, 6, 6, 2, "h");
    fill(g, 27, 11, 10, 2, "A"); // hairband around bun
    fillRounded(g, 18, 12, 28, 8, "H", 2);
    fill(g, 21, 10, 22, 3, "H");
    fill(g, 22, 13, 8, 2, "h"); fill(g, 34, 13, 7, 2, "h");
    fill(g, 18, 17, 3, 8, "H"); fill(g, 43, 17, 3, 8, "H");
    fill(g, 20, 18, 24, 2, "H"); fill(g, 21, 19, 22, 1, "k");
  } else if (hs === "fluffy") {
    fillRounded(g, 16, 11, 32, 9, "H", 3);
    fillRounded(g, 19, 9, 26, 4, "H", 2);
    fill(g, 20, 12, 9, 2, "h"); fill(g, 34, 12, 9, 2, "h");
    fill(g, 16, 17, 4, 8, "H"); fill(g, 44, 17, 4, 8, "H");
    stamp(g, 19, 18, [
      "HHHH..HHHHHH..HHHH..HHHHHH",
      ".kk....kkkk....kk....kkkk.",
    ]);
  } else if (hs === "sidepart") {
    fillRounded(g, 18, 11, 28, 9, "H", 3);
    fill(g, 21, 10, 22, 2, "H");
    fill(g, 21, 13, 10, 2, "h"); fill(g, 36, 13, 6, 2, "h");
    fill(g, 18, 17, 3, 7, "H"); fill(g, 43, 17, 3, 7, "H");
    // Sweeping side-parted fringe
    stamp(g, 20, 18, [
      "HHHHHHHHHHHHH..HHHHHHHHH",
      "kkkkkHHHHHHH....kkkHHHH.",
    ]);
  } else {
    fillRounded(g, 18, 12, 28, 8, "H", 3);
    fillRounded(g, 20, 10, 24, 4, "H", 2);
    fill(g, 22, 13, 8, 2, "h"); fill(g, 34, 13, 7, 2, "h");
    fill(g, 18, 17, 3, 7, "H"); fill(g, 43, 17, 3, 7, "H");
    stamp(g, 20, 18, [
      "HHHHH.HHHHHH.HHHHH.HHHHH",
      ".kkk...kkkk...kkk...kkk.",
    ]);
  }

  // 4. Big Adorable Expressive Chibi Eyes, Soft Blush & Cute Smile
  const eStyle = eyeStyle || (isF ? "sparkle" : "crisp");
  if (eStyle === "sparkle") {
    // 5×5 lively sparkling eyes with curved upper lash, bright 2×2 catchlight & twinkle
    stamp(g, 22, 22, [".EEEE", "EWWEE", "EWEEE", "EEEWE", ".kEEk"]);
    stamp(g, 37, 22, ["EEEE.", "EEWWE", "EEEWE", "EWEEE", "kEEk."]);
    fill(g, 20, 28, 4, 2, "P"); fill(g, 40, 28, 4, 2, "P");
    px(g, 20, 28, "."); px(g, 43, 28, ".");
    stamp(g, 29, 29, ["m....m", ".mmmm."]);
  } else if (eStyle === "crisp") {
    // Friendly expressive male chibi eyes + sculpted brows
    fill(g, 22, 20, 4, 1, "k"); fill(g, 38, 20, 4, 1, "k");
    stamp(g, 22, 22, ["WWEE", "WEEE", "EEEE", "EEWE", ".kk."]);
    stamp(g, 38, 22, ["WWEE", "WEEE", "EEEE", "EEWE", ".kk."]);
    fill(g, 20, 28, 3, 1, "P"); fill(g, 41, 28, 3, 1, "P");
    stamp(g, 29, 29, [".mmmm."]);
  } else if (eStyle === "glasses") {
    stamp(g, 20, 21, [
      ".OOOOOOO........OOOOOOO.",
      "OcWWEEccOOOOOOOOccWWEEcO",
      "OcWEEEccO......OccWEEEcO",
      "OcEEEEccO......OccEEEEcO",
      "OccEEWccO......OccWEEccO",
      ".OOOOOOO........OOOOOOO.",
    ]);
    fill(g, 20, 28, 3, 1, "P"); fill(g, 41, 28, 3, 1, "P");
    stamp(g, 29, 29, [".mmmm."]);
  } else if (eStyle === "goldglasses") {
    stamp(g, 20, 21, [
      ".YYYYYYY........YYYYYYY.",
      "YcWWEEccYYYYYYYYccWWEEcY",
      "YcWEEEccY......YccWEEEcY",
      "YcEEEEccY......YccEEEEcY",
      "YccEEWccY......YccWEEccY",
      ".YYYYYYY........YYYYYYY.",
    ]);
    fill(g, 20, 28, 4, 2, "P"); fill(g, 40, 28, 4, 2, "P");
    stamp(g, 29, 29, ["m....m", ".mmmm."]);
  } else if (eStyle === "shades") {
    stamp(g, 20, 21, [
      ".OOOOOOO........OOOOOOO.",
      "OOWgOOOOOOOOOOOOOWgOOOOO",
      "OWgOOOOOO......OWgOOOOOO",
      ".OOOOOOO........OOOOOOO.",
      "..OOOOO..........OOOOO..",
    ]);
    fill(g, 20, 28, 3, 2, "P"); fill(g, 41, 28, 3, 2, "P");
    stamp(g, 29, 29, [".mmmm."]);
  }

  if (beardFn) beardFn(g);
  if (hatFn) hatFn(g);
  return g;
}

/** Build the full dictionary of 15+ sculpted 64×64 head expressions (+ backward-compatible aliases). */
export function buildHeadParts(spec) {
  const normal = spec.customHead ? spec.customHead() : drawBaseHead64(spec);
  const mod = (fn) => { const c = clone(normal); fn(c); return c; };
  const hasGlasses = spec.eyeStyle === "glasses" || spec.eyeStyle === "goldglasses";
  const eyeFill = hasGlasses ? "c" : "S";
  const eyeH = hasGlasses ? 4 : 5;
  const clearEyes = (g) => {
    fill(g, 22, 22, 5, eyeH, eyeFill);
    fill(g, 37, 22, 5, eyeH, eyeFill);
  };
  const clearMouth = (g) => {
    fill(g, 27, 28, 10, 4, "S");
  };

  const parts = {
    normal,
    calm: normal,
    blink: mod((g) => {
      clearEyes(g);
      stamp(g, 22, 24, [".kkk.", "k...k"]);
      stamp(g, 37, 24, [".kkk.", "k...k"]);
    }),
    happy: mod((g) => {
      clearEyes(g); clearMouth(g);
      stamp(g, 22, 23, [".EEE.", "E...E"]);
      stamp(g, 37, 23, [".EEE.", "E...E"]);
      fill(g, 20, 27, 4, 2, "P"); fill(g, 40, 27, 4, 2, "P");
      stamp(g, 29, 28, ["mmmmmm", "mWWWWm", ".mmmm."]);
    }),
    smug: mod((g) => {
      clearEyes(g); clearMouth(g);
      // Half-lidded confident eyes + cheeky tilted grin
      fill(g, 22, 23, 5, 1, "k"); stamp(g, 23, 24, ["WEE", "EEE"]);
      fill(g, 37, 23, 5, 1, "k"); stamp(g, 38, 24, ["WEE", "EEE"]);
      stamp(g, 29, 29, ["....mm", ".mmm.."]);
    }),
    deadpan: mod((g) => {
      clearEyes(g); clearMouth(g);
      // Classic comedic flat horizontal eyes & flat mouth
      fill(g, 22, 24, 5, 2, "E");
      fill(g, 37, 24, 5, 2, "E");
      fill(g, 29, 30, 6, 1, "m");
    }),
    shock: mod((g) => {
      clearEyes(g); clearMouth(g);
      stamp(g, 22, 22, [".WWW.", "WWWWW", "WWEWW", "WWWWW", ".WWW."]);
      stamp(g, 37, 22, [".WWW.", "WWWWW", "WWEWW", "WWWWW", ".WWW."]);
      stamp(g, 29, 28, [".OOOO.", "ORRRRO", "ORRRRO", ".OOOO."]);
    }),
    starry: mod((g) => {
      clearEyes(g); clearMouth(g);
      stamp(g, 22, 22, ["..Y..", ".YWY.", "YYYYY", ".YWY.", "..Y.."]);
      stamp(g, 37, 22, ["..Y..", ".YWY.", "YYYYY", ".YWY.", "..Y.."]);
      fill(g, 20, 28, 4, 2, "P"); fill(g, 40, 28, 4, 2, "P");
      stamp(g, 29, 28, ["mmmmmm", "mWWWWm", ".mmmm."]);
    }),
    sweat: mod((g) => {
      clearEyes(g); clearMouth(g);
      stamp(g, 22, 23, [".EE.", "EWW.", "EEE."]);
      stamp(g, 38, 23, [".EE.", "EWW.", "EEE."]);
      stamp(g, 29, 29, ["m.mm.m"]);
      stamp(g, 42, 18, [".C.", "CWC", "CCC"]);
    }),
    dizzy: mod((g) => {
      clearEyes(g); clearMouth(g);
      stamp(g, 22, 22, ["E...E", ".E.E.", "..E..", ".E.E.", "E...E"]);
      stamp(g, 37, 22, ["E...E", ".E.E.", "..E..", ".E.E.", "E...E"]);
      stamp(g, 29, 29, ["m.mm.m", ".m..m."]);
    }),
    sleepy: mod((g) => {
      clearEyes(g); clearMouth(g);
      fill(g, 22, 24, 5, 1, "k"); fill(g, 23, 25, 3, 1, "E");
      fill(g, 37, 24, 5, 1, "k"); fill(g, 38, 25, 3, 1, "E");
      stamp(g, 30, 29, [".mm.", "mRRm", ".mm."]);
    }),
    angry: mod((g) => {
      clearMouth(g);
      stamp(g, 22, 20, ["kk...", "..kkk"]);
      stamp(g, 37, 20, ["...kk", "kkk.."]);
      stamp(g, 28, 28, [".RRRRRR.", "RWWWWWWR", "RRRRRRRR", "..RRRR.."]);
    }),
    cry: mod((g) => {
      clearEyes(g); clearMouth(g);
      stamp(g, 22, 22, ["CCCCC", "CWWEC", "CEWEC", "CCCCC"]);
      stamp(g, 37, 22, ["CCCCC", "CWWEC", "CEWEC", "CCCCC"]);
      fill(g, 23, 26, 2, 6, "C"); fill(g, 39, 26, 2, 6, "C");
      stamp(g, 29, 29, [".mmmm.", "m....m"]);
    }),
    bliss: mod((g) => {
      clearEyes(g); clearMouth(g);
      stamp(g, 22, 24, [".EEE.", "E...E"]);
      stamp(g, 37, 24, [".EEE.", "E...E"]);
      fill(g, 19, 27, 5, 2, "P"); fill(g, 40, 27, 5, 2, "P");
      stamp(g, 30, 29, ["m..m", ".mm."]);
    }),
    wink: mod((g) => {
      clearMouth(g);
      // Keep left eye sparkling, turn right eye into a playful wink!
      fill(g, 37, 22, 5, eyeH, eyeFill);
      stamp(g, 37, 23, ["EE...", "..EE.", "EE..."]);
      fill(g, 20, 28, 4, 2, "P"); fill(g, 40, 28, 4, 2, "P");
      stamp(g, 29, 29, ["m....m", ".mmmm."]);
    }),
    heart: mod((g) => {
      clearEyes(g); clearMouth(g);
      stamp(g, 22, 22, ["MM.MM", "MMMMM", ".MMM.", "..M.."]);
      stamp(g, 37, 22, ["MM.MM", "MMMMM", ".MMM.", "..M.."]);
      fill(g, 20, 28, 4, 2, "P"); fill(g, 40, 28, 4, 2, "P");
      stamp(g, 29, 28, ["mmmmmm", "mWWWWm", ".mmmm."]);
    }),
    shout: mod((g) => {
      clearMouth(g);
      stamp(g, 28, 28, [".RRRRRR.", "RWWWWWWR", "RRRRRRRR", "..RRRR.."]);
    }),
    flash: mod((g) => {
      fill(g, 19, 22, 26, 3, "W");
      fill(g, 21, 25, 22, 1, "c");
    }),
    glow: mod((g) => { fill(g, 22, 22, 4, 4, "Y"); fill(g, 38, 22, 4, 4, "Y"); px(g, 23, 23, "W"); px(g, 39, 23, "W"); }),
    glowF: mod((g) => {
      fill(g, 22, 22, 4, 4, "F"); fill(g, 38, 22, 4, 4, "F");
      px(g, 23, 23, "Y"); px(g, 39, 23, "Y");
      stamp(g, 28, 28, [".RRRRRR.", "RWWWWWWR", ".RRRRRR."]);
    }),
    glowC: mod((g) => { fill(g, 22, 22, 4, 4, "C"); fill(g, 38, 22, 4, 4, "C"); px(g, 23, 23, "W"); px(g, 39, 23, "W"); }),
    glowV: mod((g) => { fill(g, 22, 22, 4, 4, "V"); fill(g, 38, 22, 4, 4, "V"); px(g, 23, 23, "W"); px(g, 39, 23, "W"); }),
    glowM: mod((g) => { fill(g, 22, 22, 4, 4, "M"); fill(g, 38, 22, 4, 4, "M"); px(g, 23, 23, "W"); px(g, 39, 23, "W"); }),
    glowR: mod((g) => { fill(g, 22, 22, 4, 4, "R"); fill(g, 38, 22, 4, 4, "R"); px(g, 23, 23, "Y"); px(g, 39, 23, "Y"); }),
  };

  if (spec.hatFn) {
    parts.hatless = drawBaseHead64({ ...spec, hatFn: null });
    parts.hatlessShock = (() => {
      const c = clone(parts.hatless);
      clearEyes(c); clearMouth(c);
      stamp(c, 22, 22, [".WWW.", "WWWWW", "WWEWW", "WWWWW", ".WWW."]);
      stamp(c, 37, 22, [".WWW.", "WWWWW", "WWEWW", "WWWWW", ".WWW."]);
      stamp(c, 29, 28, [".OOOO.", "ORRRRO", "ORRRRO", ".OOOO."]);
      return c;
    })();
  }
  if (spec.extraHeads) Object.assign(parts, spec.extraHeads(normal, mod));
  return parts;
}

/** Build sculpted 64×64 rounded-shoulder chibi occupation torso with 5 smooth lean variants. */
export function buildTorsoParts(coat = "hoodie", extraTorso) {
  const g = blank();
  fill(g, 28, 33, 8, 3, "s"); // neck shadow under chin
  fill(g, 29, 35, 6, 1, "S");

  const roundShoulders = (x0 = 21, w = 22, y0 = 35, h = 15, col = "A") => {
    fillRounded(g, x0, y0, w, h, col, 2);
  };

  if (coat === "hoodie") {
    roundShoulders(21, 22, 35, 15, "A");
    fill(g, 22, 36, 5, 5, "a");
    fill(g, 38, 38, 5, 11, "d");
    fill(g, 22, 48, 20, 2, "d");
    px(g, 22, 49, "."); px(g, 41, 49, ".");
    fill(g, 28, 37, 2, 5, "W"); fill(g, 34, 37, 2, 5, "W"); // drawstrings
    fillRounded(g, 25, 43, 14, 5, "d", 1); fill(g, 26, 44, 12, 2, "A"); // kangaroo pocket
  } else if (coat === "labcoat") {
    roundShoulders(21, 22, 35, 15, "W");
    fill(g, 27, 35, 10, 15, "A"); fill(g, 27, 36, 4, 4, "a");
    fill(g, 21, 46, 6, 4, "w"); fill(g, 37, 46, 6, 4, "w");
    px(g, 21, 49, "."); px(g, 42, 49, ".");
    fill(g, 22, 42, 4, 1, "w"); fill(g, 38, 42, 4, 1, "w");
  } else if (coat === "chef") {
    roundShoulders(21, 22, 35, 15, "W");
    fill(g, 38, 38, 5, 11, "w"); fill(g, 22, 48, 20, 2, "w");
    stamp(g, 26, 34, ["..aaaaaaaa..", "aaAAAAAAAAdd", "..AAAAdddd..", "....AAdd...."]);
    fill(g, 27, 40, 2, 2, "g"); fill(g, 35, 40, 2, 2, "g");
    fill(g, 27, 44, 2, 2, "g"); fill(g, 35, 44, 2, 2, "g");
  } else if (coat === "apron") {
    roundShoulders(21, 22, 35, 15, "W");
    fill(g, 25, 36, 14, 14, "A"); fill(g, 25, 36, 4, 4, "a");
    fill(g, 36, 40, 3, 10, "d"); fill(g, 21, 46, 4, 4, "w"); fill(g, 39, 46, 4, 4, "w");
    fill(g, 27, 44, 10, 3, "d"); fill(g, 28, 44, 8, 2, "a");
  } else if (coat === "cafe") {
    roundShoulders(21, 22, 35, 15, "W");
    fill(g, 25, 38, 14, 12, "B");
    fill(g, 25, 36, 2, 4, "B"); fill(g, 37, 36, 2, 4, "B");
    fill(g, 28, 42, 8, 4, "A"); fill(g, 29, 43, 6, 2, "a"); fill(g, 36, 40, 3, 10, "K");
  } else if (coat === "trench") {
    roundShoulders(21, 22, 35, 15, "b");
    fill(g, 28, 35, 8, 6, "W"); fill(g, 30, 35, 4, 8, "A");
    fill(g, 21, 44, 22, 2, "B"); fill(g, 30, 44, 4, 2, "Y"); fill(g, 38, 39, 5, 10, "B");
  } else if (coat === "fire") {
    roundShoulders(21, 22, 35, 15, "A");
    fill(g, 38, 39, 5, 10, "d");
    fill(g, 21, 40, 22, 2, "Y"); fill(g, 21, 46, 22, 2, "Y"); fill(g, 30, 35, 4, 15, "g");
  } else if (coat === "vest") {
    roundShoulders(21, 22, 35, 15, "W");
    fillRounded(g, 23, 35, 18, 15, "A", 1);
    fill(g, 28, 35, 8, 4, "W"); fill(g, 30, 37, 4, 3, "d"); fill(g, 37, 39, 4, 10, "d");
  } else if (coat === "overalls") {
    roundShoulders(21, 22, 35, 15, "W");
    fill(g, 23, 40, 18, 10, "A");
    fill(g, 25, 36, 3, 4, "A"); fill(g, 36, 36, 3, 4, "A");
    fill(g, 25, 40, 2, 2, "Y"); fill(g, 37, 40, 2, 2, "Y"); fill(g, 28, 44, 8, 4, "d");
  } else if (coat === "robe") {
    fillRounded(g, 19, 35, 26, 17, "A", 2);
    fill(g, 20, 36, 6, 4, "a"); fill(g, 39, 40, 6, 11, "d");
    fill(g, 28, 35, 8, 17, "d");
    fill(g, 30, 39, 4, 2, "Y"); fill(g, 30, 44, 4, 2, "Y"); fill(g, 30, 48, 4, 2, "Y");
  } else if (coat === "jersey") {
    roundShoulders(21, 22, 35, 15, "A");
    fill(g, 22, 36, 5, 4, "a"); fill(g, 38, 39, 5, 10, "d");
    fill(g, 27, 35, 10, 2, "W");
    stamp(g, 29, 39, ["WWWWWW", "..WW..", "..WW..", "..WW..", ".WWWW."]);
  } else if (coat === "pilot") {
    roundShoulders(21, 22, 35, 15, "A");
    fill(g, 22, 35, 5, 2, "Y"); fill(g, 37, 35, 5, 2, "Y");
    fill(g, 28, 35, 8, 8, "W"); fill(g, 30, 35, 4, 8, "O"); fill(g, 38, 39, 5, 10, "d");
    fill(g, 24, 40, 4, 2, "Y");
  } else if (coat === "ninja") {
    roundShoulders(21, 22, 35, 15, "N");
    fill(g, 38, 39, 5, 10, "O");
    stamp2x(g, 12, 19, ["aA....Aa", "..aAAa..", "....AA.."], false);
    fill(g, 21, 46, 22, 2, "A");
  } else if (coat === "spacesuit") {
    fillRounded(g, 19, 34, 26, 17, "W", 2);
    fill(g, 39, 38, 6, 12, "w");
    fill(g, 23, 34, 18, 4, "A");
    fillRounded(g, 26, 40, 12, 6, "g", 1);
    fill(g, 28, 42, 2, 2, "R"); fill(g, 32, 42, 2, 2, "V"); fill(g, 35, 42, 2, 2, "C");
    fill(g, 19, 47, 26, 4, "A");
  } else {
    roundShoulders(21, 22, 35, 15, "A");
    fill(g, 22, 36, 5, 4, "a"); fill(g, 28, 35, 8, 15, "W"); fill(g, 38, 39, 5, 10, "d");
  }

  if (extraTorso) extraTorso(g);

  const makeLean = (dir, mag) => {
    const out = blank();
    for (let y = 33; y <= 51; y++) {
      const shift = y <= 41 ? dir * mag : y <= 45 ? dir * Math.trunc(mag / 2) : 0;
      for (let x = 0; x < PIXEL_GRID_SIZE; x++) {
        if (g[y][x] !== ".") px(out, x + shift, y, g[y][x]);
      }
    }
    return out;
  };
  return {
    normal: g,
    leanL1: makeLean(-1, 1),
    leanL: makeLean(-1, 2),
    leanR1: makeLean(1, 1),
    leanR: makeLean(1, 2),
  };
}

/** Build sculpted 64×64 rounded-mitten arms across 10 left & 11 right articulated poses. */
export function buildArmParts({ sleeveL = "A", sleeveR = "d", hand = "S", cuff = null } = {}) {
  const drawLimb = (g, segments, s, h) => {
    for (const [x, y, w, hh, col] of segments) {
      const resolved = col === "s" ? s : col === "h" ? h : col;
      if (col === "h" && w >= 4 && hh >= 4) fillRounded(g, x, y, w, hh, resolved, 1);
      else fill(g, x, y, w, hh, resolved);
    }
  };
  const mkL = (segs) => { const g = blank(); drawLimb(g, segs, sleeveL, hand); return g; };
  const mkR = (segs) => { const g = blank(); drawLimb(g, segs, sleeveR, hand); return g; };
  const cL = cuff ? [[17, 42, 4, 2, cuff]] : [];
  const cR = cuff ? [[43, 42, 4, 2, cuff]] : [];

  const armL = {
    back: mkL([[16, 36, 5, 4, "s"], [14, 40, 4, 5, "s"], [12, 44, 4, 4, "h"]]),
    down: mkL([[17, 36, 4, 8, "s"], ...cL, [17, 44, 4, 4, "h"]]),
    lowOut: mkL([[16, 36, 5, 4, "s"], [13, 39, 5, 4, "s"], [11, 42, 4, 4, "h"]]),
    mid: mkL([[13, 36, 8, 4, "s"], [9, 36, 4, 4, "h"]]),
    highOut: mkL([[16, 34, 5, 4, "s"], [13, 30, 4, 5, "s"], [10, 27, 4, 4, "h"]]),
    up: mkL([[15, 34, 6, 4, "s"], [13, 28, 4, 6, "s"], [13, 24, 4, 4, "h"]]),
    forwardLow: mkL([[17, 36, 4, 5, "s"], [19, 40, 4, 4, "s"], [21, 43, 4, 4, "h"]]),
    forward: mkL([[17, 36, 4, 6, "s"], [19, 40, 6, 4, "s"], [23, 41, 4, 4, "h"]]),
    forwardHigh: mkL([[17, 36, 4, 5, "s"], [19, 37, 5, 4, "s"], [22, 35, 4, 4, "h"]]),
    flex: mkL([[15, 36, 6, 4, "s"], [11, 32, 4, 6, "s"], [11, 28, 4, 4, "h"]]),
  };

  const armR = {
    back: mkR([[43, 36, 5, 4, "s"], [46, 40, 4, 5, "s"], [48, 44, 4, 4, "h"]]),
    down: mkR([[43, 36, 4, 8, "s"], ...cR, [43, 44, 4, 4, "h"]]),
    lowOut: mkR([[43, 36, 5, 4, "s"], [46, 39, 5, 4, "s"], [49, 42, 4, 4, "h"]]),
    mid: mkR([[43, 36, 8, 4, "s"], [51, 36, 4, 4, "h"]]),
    highOut: mkR([[43, 34, 5, 4, "s"], [47, 30, 4, 5, "s"], [50, 27, 4, 4, "h"]]),
    up: mkR([[43, 34, 6, 4, "s"], [47, 28, 4, 6, "s"], [47, 24, 4, 4, "h"]]),
    forwardLow: mkR([[43, 36, 4, 5, "s"], [41, 40, 4, 4, "s"], [39, 43, 4, 4, "h"]]),
    forward: mkR([[43, 36, 4, 6, "s"], [39, 40, 6, 4, "s"], [37, 41, 4, 4, "h"]]),
    forwardHigh: mkR([[43, 36, 4, 5, "s"], [40, 37, 5, 4, "s"], [38, 35, 4, 4, "h"]]),
    flex: mkR([[43, 36, 6, 4, "s"], [49, 32, 4, 6, "s"], [49, 28, 4, 4, "h"]]),
    salute: mkR([[43, 36, 6, 4, "s"], [47, 28, 4, 8, "s"], [43, 22, 6, 5, "h"]]),
  };

  return { armL, armR };
}

/** Build cute sculpted 64×64 legs & rounded boots across 8 stride variants per side. */
export function buildLegParts({ legs = "pants", boots = "dark", pants = "N", pantsHi = "n" } = {}) {
  const bMain = boots === "white" ? "W" : boots === "brown" ? "B" : boots === "space" ? "W" : "g";
  const bSole = boots === "white" ? "w" : boots === "space" ? "g" : "O";
  const drawLeg = (g, x, y, h, footDx, isLeft) => {
    if (legs === "shorts") {
      fill(g, x, y, 7, 2, pants);
      fill(g, x, y + 2, 7, Math.max(2, h - 2), isLeft ? "S" : "s");
    } else {
      fill(g, x, y, 7, h, pants);
      if (isLeft) fill(g, x, y, 3, h, pantsHi);
    }
    const bx = x + footDx;
    fill(g, bx, y + h, 8, 2, bMain);
    px(g, isLeft ? bx : bx + 7, y + h, "."); // rounded toe curve
    fill(g, bx + (isLeft ? -1 : 0), y + h + 2, 9, 2, bSole);
    px(g, isLeft ? bx - 1 : bx + 8, y + h + 3, "."); // tapered sole edge
  };
  const mk = (fn) => { const g = blank(); fn(g); return g; };
  const legL = {
    stand: mk((g) => drawLeg(g, 23, 49, 5, 0, true)),
    halfStep: mk((g) => drawLeg(g, 22, 48, 4, -1, true)),
    step: mk((g) => drawLeg(g, 21, 47, 3, -2, true)),
    kick: mk((g) => drawLeg(g, 17, 46, 3, -2, true)),
    halfWide: mk((g) => drawLeg(g, 21, 49, 5, -1, true)),
    wide: mk((g) => drawLeg(g, 19, 49, 5, -2, true)),
    halfCrouch: mk((g) => drawLeg(g, 22, 50, 4, 0, true)),
    crouch: mk((g) => drawLeg(g, 21, 51, 3, 0, true)),
  };
  const legR = {
    stand: mk((g) => drawLeg(g, 34, 49, 5, 0, false)),
    halfStep: mk((g) => drawLeg(g, 35, 48, 4, 1, false)),
    step: mk((g) => drawLeg(g, 36, 47, 3, 2, false)),
    kick: mk((g) => drawLeg(g, 40, 46, 3, 2, false)),
    halfWide: mk((g) => drawLeg(g, 36, 49, 5, 1, false)),
    wide: mk((g) => drawLeg(g, 38, 49, 5, 2, false)),
    halfCrouch: mk((g) => drawLeg(g, 35, 50, 4, 0, false)),
    crouch: mk((g) => drawLeg(g, 36, 51, 3, 0, false)),
  };
  return { legL, legR };
}

/** Build a complete 7-part native 64×64 multi-angle (front / side / back) skeletal rig for a citizen. */
export function buildCharacterRig(spec) {
  const sleeveMap = {
    hoodie: ["A", "d"], labcoat: ["W", "w"], chef: ["W", "w"], apron: ["W", "w"],
    cafe: ["W", "w"], trench: ["b", "B"], fire: ["A", "d"], vest: ["W", "w"],
    overalls: ["W", "w"], robe: ["A", "d"], jersey: ["S", "s"], pilot: ["A", "d"],
    ninja: ["N", "O"], spacesuit: ["W", "w"], jacket: ["A", "d"],
  };
  const [sleeveL, sleeveR] = spec.sleeves || sleeveMap[spec.coat || "hoodie"] || ["A", "d"];
  const cuff = spec.coat === "fire" || spec.coat === "pilot" ? "Y" : null;
  const hand = spec.coat === "spacesuit" ? "W" : "S";
  const armOpts = { sleeveL, sleeveR, hand, cuff };
  const legOpts = {
    legs: spec.legs || "pants",
    boots: spec.boots || (spec.coat === "spacesuit" ? "space" : "dark"),
    pants: spec.coat === "spacesuit" ? "W" : "N",
    pantsHi: spec.coat === "spacesuit" ? "W" : "n",
  };

  const head = buildHeadParts(spec);
  const torso = buildTorsoParts(spec.coat, spec.extraTorso);
  const { armL, armR } = buildArmParts(armOpts);
  const { legL, legR } = buildLegParts(legOpts);
  const prop = spec.props || {};

  const front = { head, torso, armL, armR, legL, legR, prop };
  const angles = { front };

  Object.defineProperty(angles, "side", {
    enumerable: true,
    configurable: true,
    get() {
      const sideHead = buildSideHeadParts(spec);
      for (const key of Object.keys(head)) {
        if (!sideHead[key]) sideHead[key] = clone(sideHead.normal);
      }
      const sideTorso = buildSideTorsoParts(spec.coat, spec.torsoDetail);
      const { armL: sideArmL, armR: sideArmR } = buildSideArmParts(armOpts);
      const { legL: sideLegL, legR: sideLegR } = buildSideLegParts(legOpts);
      const sideProp = buildSideProps(prop, spec.sideProps || {});
      const value = { head: sideHead, torso: sideTorso, armL: sideArmL, armR: sideArmR, legL: sideLegL, legR: sideLegR, prop: sideProp };
      Object.defineProperty(angles, "side", { value, enumerable: true, writable: true, configurable: true });
      return value;
    },
  });

  Object.defineProperty(angles, "back", {
    enumerable: true,
    configurable: true,
    get() {
      const backHead = buildBackHeadParts(spec);
      for (const key of Object.keys(head)) {
        if (!backHead[key]) backHead[key] = clone(backHead.normal);
      }
      const backTorso = buildBackTorsoParts(spec.coat, spec.torsoDetail);
      const { armL: backArmL, armR: backArmR } = buildBackArmParts(armOpts);
      const { legL: backLegL, legR: backLegR } = buildBackLegParts(legOpts);
      const backProp = buildBackProps(prop, spec.backProps || {});
      const value = { head: backHead, torso: backTorso, armL: backArmL, armR: backArmR, legL: backLegL, legR: backLegR, prop: backProp };
      Object.defineProperty(angles, "back", { value, enumerable: true, writable: true, configurable: true });
      return value;
    },
  });

  return { head, torso, armL, armR, legL, legR, prop, angles };
}

// ============================================================================
// Continuous 60fps Skeletal Keyframe & Timeline Engine (6.5s–10s Smooth Stories)
// ============================================================================

const DEFAULT_PART_VARIANTS = {
  head: "normal", torso: "normal", armL: "down", armR: "down", legL: "stand", legR: "stand", prop: "default",
};

const VALID_ANGLES = new Set(RIG_ANGLES);
const EXPLICIT_ANGLE = new WeakSet();
const EXPLICIT_FACING = new WeakSet();

function normPart(partName, input, defaultVisible = true, scale = 1) {
  if (input === false || input === null) {
    return {
      dx: 0, dy: 0, x: 0, y: 0, rot: 0, sx: 1, sy: 1, opacity: 0,
      variant: DEFAULT_PART_VARIANTS[partName] || "default", flip: false, visible: false,
    };
  }
  if (typeof input === "string") {
    return {
      dx: 0, dy: 0, x: 0, y: 0, rot: 0, sx: 1, sy: 1, opacity: 1,
      variant: input, flip: false, visible: true,
    };
  }
  const obj = input || {};
  const visible = obj.visible ?? defaultVisible;
  const x = obj.x !== undefined ? obj.x : (obj.dx ?? 0) * scale;
  const y = obj.y !== undefined ? obj.y : (obj.dy ?? 0) * scale;
  return {
    dx: Math.round(x),
    dy: Math.round(y),
    x,
    y,
    rot: obj.rot ?? 0,
    sx: obj.sx ?? 1,
    sy: obj.sy ?? 1,
    opacity: visible ? (obj.opacity ?? 1) : 0,
    variant: obj.variant ?? (DEFAULT_PART_VARIANTS[partName] || "default"),
    flip: !!obj.flip,
    visible,
    ...(obj.z ? { z: obj.z } : {}),
  };
}

function normBody(input, scale = 1) {
  const b = input || {};
  return {
    x: b.x ?? 0,
    y: b.y ?? 0,
    rot: b.rot ?? 0,
    sx: (b.sx ?? 1) * scale,
    sy: (b.sy ?? 1) * scale,
    opacity: b.opacity ?? 1,
  };
}

function normShadow(input) {
  if (input && typeof input === "object") {
    return {
      mode: input.mode || "keep",
      x: input.x ?? 0,
      y: input.y ?? 0,
      sx: input.sx ?? 1,
      sy: input.sy ?? 1,
      opacity: input.opacity ?? 1,
    };
  }
  const mode = input || "keep";
  if (mode === "none") return { mode, x: 0, y: 0, sx: 0.2, sy: 0.2, opacity: 0 };
  if (mode === "tiny") return { mode, x: 0, y: 0, sx: 0.5, sy: 0.65, opacity: 0.45 };
  if (mode === "shrink") return { mode, x: 0, y: 0, sx: 0.75, sy: 0.85, opacity: 0.72 };
  return { mode: "keep", x: 0, y: 0, sx: 1, sy: 1, opacity: 1 };
}

function normFxLayer(input, native64 = true) {
  if (!input) {
    return { visible: false, key: "", matrix: null, x: 0, y: 0, rot: 0, sx: 1, sy: 1, opacity: 0, raw: null };
  }
  if (typeof input === "string") {
    return {
      visible: true, key: `art:${input}`, matrix: getFxArtMatrix(input),
      x: 0, y: 0, rot: 0, sx: 1, sy: 1, opacity: 1, raw: null,
    };
  }
  if (Array.isArray(input)) {
    const raw = native64 ? input : input.map(([ox, oy, lines, is2x]) => (is2x !== undefined ? [ox, oy, lines, is2x] : [ox * 2, oy * 2, lines, true]));
    const key = "raw:" + JSON.stringify(raw);
    return {
      visible: true, key, matrix: resolveFxMatrix(raw),
      x: 0, y: 0, rot: 0, sx: 1, sy: 1, opacity: 1, raw,
    };
  }
  const visible = input.visible !== false;
  const matrix = resolveFxMatrix(input);
  const key = input.art
    ? `art:${input.art}`
    : input.lines
      ? `lines:${input.ox ?? 0},${input.oy ?? 0},${input.is2x ? 1 : 0}:${input.lines.join("|")}`
      : "";
  return {
    visible: visible && !!matrix,
    key,
    matrix,
    x: input.x ?? 0,
    y: input.y ?? 0,
    rot: input.rot ?? 0,
    sx: input.sx ?? 1,
    sy: input.sy ?? 1,
    opacity: visible && matrix ? (input.opacity ?? 1) : 0,
    raw: null,
  };
}

/**
 * Create one normalized 64×64 skeletal keyframe covering all 7 parts + continuous transforms + perspective.
 * Note: `dx`/`dy` in `kf(...)` are accepted in 32-unit convenience coordinates (auto-scaled ×2)
 * unless `extras.native64 === true`; `x`/`y`/`rot`/`sx`/`sy` are always in native 64×64 SVG units.
 */
export function kf(parts = {}, extras = {}) {
  const s = extras.native64 ? 1 : 2;
  const angle = VALID_ANGLES.has(extras.angle) ? extras.angle : "front";
  const facing = extras.facing === "left" ? "left" : "right";
  const bodyScale = extras.scale ?? 1;
  const frame = {
    head: normPart("head", parts.head, true, s),
    torso: normPart("torso", parts.torso, true, s),
    armL: normPart("armL", parts.armL, true, s),
    armR: normPart("armR", parts.armR, true, s),
    legL: normPart("legL", parts.legL, true, s),
    legR: normPart("legR", parts.legR, true, s),
    prop: normPart("prop", parts.prop, true, s),
    backProp: normPart("backProp", parts.backProp ?? false, false, s),
    body: normBody(extras.body, bodyScale),
    angle,
    facing,
    shadow: extras.shadow ?? "keep",
    shadowState: normShadow(extras.shadow),
    propZ: extras.propZ ?? parts.prop?.z ?? "front",
  };
  if (extras.angle !== undefined) EXPLICIT_ANGLE.add(frame);
  if (extras.facing !== undefined) EXPLICIT_FACING.add(frame);
  if (extras.fx) {
    frame.fx = extras.native64 ? extras.fx : (Array.isArray(extras.fx) ? extras.fx.map(([ox, oy, lines]) => [ox * 2, oy * 2, lines, true]) : extras.fx);
    frame.fxLayer = normFxLayer(frame.fx, true);
  } else {
    frame.fxLayer = normFxLayer(null);
  }
  frame.fx2Layer = normFxLayer(extras.fx2 ?? null, true);
  if (extras.afterimage) {
    const list = Array.isArray(extras.afterimage) ? extras.afterimage : [extras.afterimage];
    frame.afterimage = list.map((a) => ({ dx: Math.round((a.dx ?? 0) * s), dy: Math.round((a.dy ?? 0) * s), tint: a.tint ?? "c" }));
  }
  if (extras.petrify) frame.petrify = true;
  if (extras.scale) frame.scale = extras.scale;
  return frame;
}

// Anatomical joint-arc transition graphs (used for smooth discrete pose transitions)
const ARM_GRAPH = {
  back: ["down"],
  down: ["back", "lowOut", "forwardLow"],
  lowOut: ["down", "mid"],
  mid: ["lowOut", "highOut", "flex", "forward"],
  highOut: ["mid", "up", "forwardHigh"],
  up: ["highOut", "salute"],
  forwardLow: ["down", "forward"],
  forward: ["forwardLow", "forwardHigh", "mid"],
  forwardHigh: ["forward", "highOut", "salute"],
  flex: ["mid", "highOut"],
  salute: ["forwardHigh", "up"],
};

const LEG_GRAPH = {
  stand: ["halfStep", "halfWide", "halfCrouch"],
  halfStep: ["stand", "step"],
  step: ["halfStep", "kick"],
  kick: ["step"],
  halfWide: ["stand", "wide", "halfCrouch"],
  wide: ["halfWide", "crouch"],
  halfCrouch: ["stand", "crouch", "halfWide"],
  crouch: ["halfCrouch", "wide"],
};

const TORSO_GRAPH = {
  leanL: ["leanL1"],
  leanL1: ["leanL", "normal"],
  normal: ["leanL1", "leanR1"],
  leanR1: ["normal", "leanR"],
  leanR: ["leanR1"],
};

const pathCache = new Map();

function shortestArc(graph, from, to) {
  if (from === to || !graph[from] || !graph[to]) return [from, to];
  const key = `${from}>${to}`;
  if (pathCache.has(key)) return pathCache.get(key);
  const queue = [[from]], seen = new Set([from]);
  while (queue.length) {
    const path = queue.shift();
    const last = path[path.length - 1];
    if (last === to) { pathCache.set(key, path); return path; }
    for (const nxt of graph[last] || []) {
      if (!seen.has(nxt)) { seen.add(nxt); queue.push([...path, nxt]); }
    }
  }
  return [from, to];
}

function pickArcVariant(partName, fromV, toV, t) {
  if (fromV === toV) return fromV;
  const graph = partName === "armL" || partName === "armR" ? ARM_GRAPH
    : partName === "legL" || partName === "legR" ? LEG_GRAPH
    : partName === "torso" ? TORSO_GRAPH : null;
  if (!graph) return t < 0.5 ? fromV : toV;
  const path = shortestArc(graph, fromV, toV);
  const idx = Math.min(path.length - 1, Math.floor(t * path.length));
  return path[idx];
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Smoothly interpolate viewing angle + compute subtle 2.5D turn squeeze (never strobes!). */
function interpolateTurn(a, b, t) {
  const aa = a.angle || "front", ba = b.angle || "front";
  const af = a.facing || "right", bf = b.facing || "right";
  const angleChanged = aa !== ba || (aa === "side" && af !== bf);
  if (!angleChanged) {
    return { angle: aa, facing: t < 0.5 ? af : bf, turnScaleX: 1 };
  }
  // Smooth 2.5D volume-turn squeeze peaking at midpoint (0.82) so perspective swaps feel organic!
  const squeeze = 1 - 0.18 * Math.sin(Math.min(1, Math.max(0, t)) * Math.PI);
  if (aa === ba && aa === "side" && af !== bf) {
    if (t >= 0.34 && t < 0.66) return { angle: "front", facing: "right", turnScaleX: squeeze };
    return { angle: "side", facing: t < 0.5 ? af : bf, turnScaleX: squeeze };
  }
  if ((aa === "front" && ba === "back") || (aa === "back" && ba === "front")) {
    if (t < 0.34) return { angle: aa, facing: af, turnScaleX: squeeze };
    if (t < 0.66) return { angle: "side", facing: bf, turnScaleX: squeeze };
    return { angle: ba, facing: bf, turnScaleX: squeeze };
  }
  return { angle: t < 0.5 ? aa : ba, facing: t < 0.5 ? af : bf, turnScaleX: squeeze };
}

function interpPartTransform(partName, pa, pb, t, e) {
  const sameVis = pa.visible && pb.visible;
  const visible = sameVis ? true : (pa.visible || pb.visible);
  const variant = !pa.visible
    ? pb.variant
    : !pb.visible
      ? pa.variant
      : pickArcVariant(partName, pa.variant, pb.variant, t);
  const opA = pa.visible ? (pa.opacity ?? 1) : 0;
  const opB = pb.visible ? (pb.opacity ?? 1) : 0;
  const opacity = lerp(opA, opB, e);
  const x = !pa.visible ? pb.x : !pb.visible ? pa.x : lerp(pa.x, pb.x, e);
  const y = !pa.visible ? pb.y : !pb.visible ? pa.y : lerp(pa.y, pb.y, e);
  const rot = !pa.visible ? pb.rot : !pb.visible ? pa.rot : lerp(pa.rot ?? 0, pb.rot ?? 0, e);
  const sx = !pa.visible ? pb.sx : !pb.visible ? pa.sx : lerp(pa.sx ?? 1, pb.sx ?? 1, e);
  const sy = !pa.visible ? pb.sy : !pb.visible ? pa.sy : lerp(pa.sy ?? 1, pb.sy ?? 1, e);
  return {
    dx: Math.round(x),
    dy: Math.round(y),
    x,
    y,
    rot,
    sx,
    sy,
    opacity,
    variant,
    flip: t < 0.5 ? !!pa.flip : !!pb.flip,
    visible: visible && opacity > 0.02,
    z: t < 0.5 ? (pa.z || "front") : (pb.z || "front"),
  };
}

function interpFxLayer(fa, fb, t, e) {
  const aVis = !!(fa && fa.visible && fa.matrix);
  const bVis = !!(fb && fb.visible && fb.matrix);
  if (!aVis && !bVis) {
    return { visible: false, key: "", matrix: null, x: 0, y: 0, rot: 0, sx: 1, sy: 1, opacity: 0, raw: null };
  }
  if (aVis && bVis && fa.key === fb.key) {
    // Same FX art: buttery smooth continuous motion + opacity + scale + rotation (ZERO shiver!)
    const opacity = lerp(fa.opacity ?? 1, fb.opacity ?? 1, e);
    return {
      visible: opacity > 0.02,
      key: fa.key,
      matrix: fa.matrix,
      x: lerp(fa.x ?? 0, fb.x ?? 0, e),
      y: lerp(fa.y ?? 0, fb.y ?? 0, e),
      rot: lerp(fa.rot ?? 0, fb.rot ?? 0, e),
      sx: lerp(fa.sx ?? 1, fb.sx ?? 1, e),
      sy: lerp(fa.sy ?? 1, fb.sy ?? 1, e),
      opacity,
      raw: fa.raw,
    };
  }
  if (aVis && !bVis) {
    const opacity = lerp(fa.opacity ?? 1, 0, e);
    return {
      visible: opacity > 0.02,
      key: fa.key,
      matrix: fa.matrix,
      x: fa.x ?? 0,
      y: (fa.y ?? 0) - e * 2.5, // gentle natural float-out
      rot: fa.rot ?? 0,
      sx: lerp(fa.sx ?? 1, (fa.sx ?? 1) * 0.92, e),
      sy: lerp(fa.sy ?? 1, (fa.sy ?? 1) * 0.92, e),
      opacity,
      raw: fa.raw,
    };
  }
  if (!aVis && bVis) {
    const opacity = lerp(0, fb.opacity ?? 1, e);
    return {
      visible: opacity > 0.02,
      key: fb.key,
      matrix: fb.matrix,
      x: fb.x ?? 0,
      y: (fb.y ?? 0) + (1 - e) * 2.0, // gentle natural float-in
      rot: fb.rot ?? 0,
      sx: lerp((fb.sx ?? 1) * 0.88, fb.sx ?? 1, e),
      sy: lerp((fb.sy ?? 1) * 0.88, fb.sy ?? 1, e),
      opacity,
      raw: fb.raw,
    };
  }
  // Switching between two different FX arts: smooth fade-out first half, fade-in second half
  if (t < 0.5) {
    const local = t * 2;
    const opacity = lerp(fa.opacity ?? 1, 0, local);
    return { ...fa, visible: opacity > 0.02, opacity };
  }
  const local = (t - 0.5) * 2;
  const opacity = lerp(0, fb.opacity ?? 1, local);
  return { ...fb, visible: opacity > 0.02, opacity };
}

/** Interpolate complete 60fps skeletal state between normalized beat `a` and beat `b` at progress `t ∈ [0, 1]`. */
function interpolateBeats(a, b, t, easeName = "easeInOutCubic") {
  const easeFn = typeof easeName === "function" ? easeName : (EASINGS[easeName] || EASINGS.easeInOutCubic);
  const clamped = Math.max(0, Math.min(1, t));
  const e = easeFn(clamped);
  const turn = interpolateTurn(a, b, clamped);

  const ba = a.body || normBody(null, a.scale ?? 1);
  const bb = b.body || normBody(null, b.scale ?? 1);
  const sa = a.shadowState || normShadow(a.shadow);
  const sb = b.shadowState || normShadow(b.shadow);

  const out = {
    angle: turn.angle,
    facing: turn.facing,
    turnScaleX: turn.turnScaleX,
    shadow: clamped < 0.5 ? a.shadow : b.shadow,
    shadowState: {
      mode: clamped < 0.5 ? sa.mode : sb.mode,
      x: lerp(sa.x, sb.x, e),
      y: lerp(sa.y, sb.y, e),
      sx: lerp(sa.sx, sb.sx, e),
      sy: lerp(sa.sy, sb.sy, e),
      opacity: lerp(sa.opacity, sb.opacity, e),
    },
    propZ: clamped < 0.5 ? (a.propZ ?? "front") : (b.propZ ?? "front"),
    body: {
      x: lerp(ba.x, bb.x, e),
      y: lerp(ba.y, bb.y, e),
      rot: lerp(ba.rot, bb.rot, e),
      sx: lerp(ba.sx, bb.sx, e),
      sy: lerp(ba.sy, bb.sy, e),
      opacity: lerp(ba.opacity, bb.opacity, e),
    },
    backProp: interpPartTransform("backProp", a.backProp || normPart("backProp", false, false), b.backProp || normPart("backProp", false, false), clamped, e),
    fxLayer: interpFxLayer(a.fxLayer, b.fxLayer, clamped, e),
    fx2Layer: interpFxLayer(a.fx2Layer, b.fx2Layer, clamped, e),
  };

  for (const part of RIG_PARTS) {
    out[part] = interpPartTransform(part, a[part], b[part], clamped, e);
  }

  if (a.petrify && b.petrify) out.petrify = true;
  else if (a.petrify || b.petrify) out.petrify = clamped < 0.5 ? !!a.petrify : !!b.petrify;

  const avgScale = (out.body.sx + out.body.sy) * 0.5;
  if (avgScale < 0.98) out.scale = Math.round(avgScale * 100) / 100;

  if (a.afterimage || b.afterimage) {
    const src = clamped < 0.5 ? (a.afterimage || b.afterimage) : (b.afterimage || a.afterimage);
    const k = a.afterimage && b.afterimage ? 1 : (clamped < 0.5 ? 1 - clamped : clamped);
    out.afterimage = src.map((g) => ({ dx: Math.round(g.dx * k), dy: Math.round(g.dy * k), tint: g.tint }));
  }

  // Keep discrete `.fx` mirror clean for `composeKeyframe` (NO sinusoidal jitter!)
  if (out.fxLayer.visible) {
    out.fx = out.fxLayer.raw || [{ matrix: out.fxLayer.matrix, x: Math.round(out.fxLayer.x), y: Math.round(out.fxLayer.y) }];
  }
  return out;
}

/** Normalize a rich `storyClip` beat object into a full internal beat frame. */
function normalizeStoryBeat(raw, prevBeat, defaultAngle, defaultFacing) {
  const angle = VALID_ANGLES.has(raw.angle) ? raw.angle : (prevBeat?.angle || defaultAngle || "front");
  const facing = raw.facing === "left" || raw.facing === "right" ? raw.facing : (prevBeat?.facing || defaultFacing || "right");
  const propInput = raw.prop === undefined ? false : raw.prop;
  const frame = kf(
    {
      head: raw.head ?? "calm",
      torso: raw.torso ?? "normal",
      armL: raw.armL ?? "down",
      armR: raw.armR ?? "down",
      legL: raw.legL ?? "stand",
      legR: raw.legR ?? "stand",
      prop: propInput,
      backProp: raw.backProp ?? false,
    },
    {
      native64: true,
      angle,
      facing,
      body: raw.body,
      shadow: raw.shadow ?? "keep",
      propZ: raw.propZ ?? (propInput && typeof propInput === "object" && propInput.z) ?? "front",
      fx: raw.fx ?? null,
      fx2: raw.fx2 ?? null,
      petrify: !!raw.petrify,
      scale: raw.scale,
      afterimage: raw.afterimage,
    },
  );
  return {
    frame,
    ms: Math.max(120, raw.ms ?? 550),
    hold: Math.max(0, raw.hold ?? 0),
    ease: raw.ease || "easeInOutCubic",
  };
}

/** Build a calm neutral settle frame matching the clip's resting prop (never whips back to beat 0!). */
function makeSettleFrame(lastFrame, options = {}) {
  const settleProp = options.settleProp !== undefined
    ? options.settleProp
    : (lastFrame.prop?.visible ? { variant: lastFrame.prop.variant, x: 0, y: 0, rot: 0 } : false);
  return kf(
    {
      head: options.settleHead || "calm",
      torso: "normal",
      armL: options.settleArmL || "down",
      armR: options.settleArmR || "down",
      legL: "stand",
      legR: "stand",
      prop: settleProp,
      backProp: false,
    },
    {
      native64: true,
      angle: "front",
      facing: "right",
      shadow: "keep",
      propZ: "front",
    },
  );
}

/** Sample 24–30 clean discrete keyframes + durations from a continuous timeline for backward-compatible callers. */
function sampleKeyframesFromTimeline(timeline, totalMs, targetFrames = 26) {
  const count = Math.max(22, Math.min(30, targetFrames));
  const keyframes = [];
  const durations = [];
  const stepMs = totalMs / count;
  for (let i = 0; i < count; i++) {
    const sampleT = Math.min(totalMs, Math.round((i + 0.5) * stepMs));
    const state = evaluateTimelineAt(timeline, totalMs, sampleT);
    keyframes.push(state);
    durations.push(Math.round(stepMs));
  }
  // Adjust last duration so exact sum matches totalMs
  const sum = durations.reduce((a, b) => a + b, 0);
  durations[durations.length - 1] += totalMs - sum;
  return { keyframes, durations };
}

/**
 * Create a smooth, long-duration (6.5–10s) whimsical comedic story animation clip.
 *
 * Each beat in `beats`:
 *   { ms: 550, hold: 700, ease: "easeInOutCubic", angle, facing, body, head, torso, armL, armR, legL, legR, prop, backProp, fx, fx2, shadow }
 *
 * Automatically:
 *   - Interpolates every anatomical layer at 60fps around real pivots (zero twitch!)
 *   - Adds a smooth calm settle beat back to neutral front pose (NO whip-back to beat 0!)
 *   - Softly clamps total duration to 6,500–10,000ms for readable comedic pacing
 *   - Generates backward-compatible discrete `keyframes` + `durations` for `renderPixelFrame`
 */
export function storyClip(id, name, beats, options = {}) {
  if (!Array.isArray(beats) || beats.length < 4) {
    throw Error(`storyClip ${id} needs at least 4 story beats`);
  }
  const defaultAngle = VALID_ANGLES.has(options.angle) ? options.angle : "front";
  const defaultFacing = options.facing === "left" || options.facing === "right" ? options.facing : "right";

  const normalized = [];
  for (let i = 0; i < beats.length; i++) {
    normalized.push(normalizeStoryBeat(beats[i], normalized[i - 1]?.frame, defaultAngle, defaultFacing));
  }

  // Append calm settle to neutral front pose unless disabled
  if (options.autoSettle !== false) {
    const last = normalized[normalized.length - 1].frame;
    const settleFrame = makeSettleFrame(last, options);
    normalized.push({
      frame: settleFrame,
      ms: options.settleMs ?? 600,
      hold: options.settleHold ?? 350,
      ease: "easeOutCubic",
    });
  }

  // Assemble continuous timeline segments (move segment + optional hold segment per beat)
  const rawSegments = [];
  // Beat 0: smooth entry hold (PixelAvatar.vue blends idle → beat 0 smoothly)
  const first = normalized[0];
  rawSegments.push({ from: first.frame, to: first.frame, ms: first.ms + first.hold, ease: "hold", isHold: true });

  for (let i = 1; i < normalized.length; i++) {
    const prev = normalized[i - 1].frame;
    const curr = normalized[i];
    if (curr.ms > 0) {
      rawSegments.push({ from: prev, to: curr.frame, ms: curr.ms, ease: curr.ease, isHold: false });
    }
    if (curr.hold > 0) {
      rawSegments.push({ from: curr.frame, to: curr.frame, ms: curr.hold, ease: "hold", isHold: true });
    }
  }

  // Softly bound total duration into 6,500–10,000ms (preserving natural comedic rhythm!)
  const rawTotal = rawSegments.reduce((s, seg) => s + seg.ms, 0);
  const scale = rawTotal < 6550 ? 6800 / rawTotal : rawTotal > 9900 ? 9600 / rawTotal : 1;

  let cursor = 0;
  const timeline = rawSegments.map((seg) => {
    const dur = Math.max(120, Math.round(seg.ms * scale));
    const out = { startMs: cursor, endMs: cursor + dur, from: seg.from, to: seg.to, ease: seg.ease, isHold: seg.isHold };
    cursor += dur;
    return out;
  });

  const totalMs = cursor;
  const targetFrames = options.targetFrames ?? Math.min(30, Math.max(24, beats.length * 3 + 3));
  const { keyframes, durations } = sampleKeyframesFromTimeline(timeline, totalMs, targetFrames);

  return {
    id,
    name,
    totalMs,
    timeline,
    durations,
    keyframes,
    beatCount: beats.length,
    isStoryClip: true,
  };
}

/**
 * Backward-compatible `clip(id, name, beatDurations, beats, options)` upgraded to the smooth 60fps engine!
 * Eliminates the old twitchy 3s speed, forced `sin(2πt)` FX shiver, and whip-back wrap-around loop.
 */
export function clip(id, name, beatDurations, beats, options = {}) {
  if (beats.length < 4) throw Error(`Clip ${id} needs at least 4 story beats`);
  if (beatDurations.length !== beats.length) throw Error(`Clip ${id} durations length mismatch`);

  const defaultAngle = VALID_ANGLES.has(options.angle) ? options.angle : null;
  const defaultFacing = options.facing === "left" || options.facing === "right" ? options.facing : null;
  const resolvedBeats = (defaultAngle || defaultFacing)
    ? beats.map((b) => ({
      ...b,
      angle: EXPLICIT_ANGLE.has(b) ? b.angle : (defaultAngle ?? b.angle),
      facing: EXPLICIT_FACING.has(b) ? b.facing : (defaultFacing ?? b.facing),
    }))
    : beats;

  // Build smooth 6.8–8.8s comedic timeline (move + readable hold per beat, calm settle at end — NO wrap-back!)
  const segments = resolvedBeats.length;
  const climaxIdx = segments >= 6 ? Math.floor(segments * 0.55) : Math.max(2, segments - 2);
  const rawSegments = [];

  for (let i = 0; i < segments; i++) {
    const curr = resolvedBeats[i];
    const base = Math.max(120, beatDurations[i]);
    const isClimax = i === climaxIdx;
    const isEnd = i === segments - 1;
    // Expressive move + readable hold (no rushing!)
    const moveMs = i === 0 ? 0 : Math.round(base * 3.1);
    const holdMs = Math.round(base * (isClimax ? 4.8 : isEnd ? 3.8 : 2.6));
    if (i > 0) {
      rawSegments.push({
        from: resolvedBeats[i - 1],
        to: curr,
        ms: moveMs,
        ease: isClimax ? "easeOutBack" : "easeInOutCubic",
        isHold: false,
      });
    }
    rawSegments.push({ from: curr, to: curr, ms: holdMs, ease: "hold", isHold: true });
  }

  // Smooth calm settle to front neutral pose
  const lastBeat = resolvedBeats[segments - 1];
  const settleFrame = makeSettleFrame(lastBeat, options);
  rawSegments.push({ from: lastBeat, to: settleFrame, ms: 550, ease: "easeOutCubic", isHold: false });
  rawSegments.push({ from: settleFrame, to: settleFrame, ms: 300, ease: "hold", isHold: true });

  // Softly fit into 6,800–9,200ms
  const rawTotal = rawSegments.reduce((s, seg) => s + seg.ms, 0);
  const scale = rawTotal < 6800 ? 7200 / rawTotal : rawTotal > 9200 ? 8800 / rawTotal : 1;

  let cursor = 0;
  const timeline = rawSegments.map((seg) => {
    const dur = Math.max(140, Math.round(seg.ms * scale));
    const out = { startMs: cursor, endMs: cursor + dur, from: seg.from, to: seg.to, ease: seg.ease, isHold: seg.isHold };
    cursor += dur;
    return out;
  });

  const totalMs = cursor;
  const defaultFrames = segments <= 5 ? 24 : segments === 6 ? 26 : segments === 7 ? 28 : 30;
  const desired = options.targetFrames ?? defaultFrames;
  const { keyframes, durations } = sampleKeyframesFromTimeline(timeline, totalMs, desired);

  return {
    id,
    name,
    totalMs,
    timeline,
    durations,
    keyframes,
    beatCount: resolvedBeats.length,
  };
}

/** Evaluate a continuous timeline at timestamp `elapsedMs`. */
export function evaluateTimelineAt(timeline, totalMs, elapsedMs) {
  if (!timeline || !timeline.length) return kf();
  const tMs = Math.max(0, Math.min(totalMs, elapsedMs));
  let seg = timeline[timeline.length - 1];
  for (let i = 0; i < timeline.length; i++) {
    if (tMs <= timeline[i].endMs) {
      seg = timeline[i];
      break;
    }
  }
  const span = Math.max(1, seg.endMs - seg.startMs);
  const localT = seg.isHold ? 1 : Math.max(0, Math.min(1, (tMs - seg.startMs) / span));
  return interpolateBeats(seg.from, seg.to, localT, seg.ease);
}

/** Evaluate a clip at `elapsedMs`, returning smooth 60fps skeletal pose + nearest discrete `frameIndex`. */
export function evaluateClipAt(clipObj, elapsedMs) {
  const totalMs = clipObj.totalMs || clipObj.durations.reduce((a, b) => a + b, 0);
  const clamped = Math.max(0, Math.min(totalMs, elapsedMs));
  const state = clipObj.timeline
    ? evaluateTimelineAt(clipObj.timeline, totalMs, clamped)
    : clipObj.keyframes[Math.min(clipObj.keyframes.length - 1, Math.floor((clamped / Math.max(1, totalMs)) * clipObj.keyframes.length))];
  const frameIndex = Math.min(
    clipObj.keyframes.length - 1,
    Math.max(0, Math.floor((clamped / Math.max(1, totalMs)) * clipObj.keyframes.length)),
  );
  return { ...state, frameIndex };
}

/** Calm, soothing 60fps idle breathing + natural occasional eye blink (for rests between gags). */
export function evaluateIdleAt(sprite, elapsedMs) {
  const base = sprite.idleKeyframe || kf();
  const breath = Math.sin((elapsedMs / 2400) * Math.PI * 2);
  // Natural blink once every 2.7s for 140ms
  const blinkPhase = elapsedMs % 2700;
  const blinking = blinkPhase > 1350 && blinkPhase < 1490;
  const headVariant = blinking && base.head.variant === "normal" ? "blink" : base.head.variant;

  return {
    ...base,
    isIdle: true,
    frameIndex: 0,
    turnScaleX: 1,
    body: {
      x: 0,
      y: 0,
      rot: 0,
      sx: 1 - breath * 0.008,
      sy: 1 + breath * 0.014,
      opacity: 1,
    },
    shadowState: {
      mode: "keep", x: 0, y: 0, sx: 1 + breath * 0.015, sy: 1, opacity: 1,
    },
    head: { ...base.head, variant: headVariant, y: (base.head.y ?? 0) - breath * 0.45, rot: breath * 1.0 },
    torso: { ...base.torso, y: (base.torso.y ?? 0) - breath * 0.2 },
    armL: { ...base.armL, rot: (base.armL.rot ?? 0) + breath * 2.0 },
    armR: { ...base.armR, rot: (base.armR.rot ?? 0) - breath * 2.0 },
    legL: { ...base.legL },
    legR: { ...base.legR },
    prop: { ...base.prop, y: (base.prop.y ?? 0) - breath * 0.25 },
    backProp: base.backProp || normPart("backProp", false, false),
    fxLayer: normFxLayer(null),
    fx2Layer: normFxLayer(null),
  };
}

/** Smoothly blend two evaluated skeletal states (used for 260ms calm ease-in/ease-out between idle & clip). */
export function blendStates(stateA, stateB, t) {
  const blended = interpolateBeats(stateA, stateB, t, "easeInOutCubic");
  return { ...blended, frameIndex: t < 0.5 ? (stateA.frameIndex ?? 0) : (stateB.frameIndex ?? 0) };
}

// ============================================================================
// 64×64 Articulated Skeletal Compositor & SVG Path Compiler
// ============================================================================

const FORWARD_ARMS = new Set(["forward", "forwardLow", "forwardHigh"]);

/**
 * Compose a 64×64 pixel matrix from a character's 7-part multi-angle skeletal rig and one keyframe.
 * Used for static idle rendering, `GroupTerritoryMap.vue`, and backward-compatible `renderPixelFrame`.
 */
export function composeKeyframe(rig, keyframe) {
  const angle = VALID_ANGLES.has(keyframe.angle) ? keyframe.angle : "front";
  const facingLeft = keyframe.facing === "left";
  const angleRig = (rig.angles && rig.angles[angle]) || rig;
  const body = blank();
  const bodyDx = Math.round(keyframe.body?.x ?? 0);
  const bodyDy = Math.round(keyframe.body?.y ?? 0);

  const draw = (partName) => {
    const t = keyframe[partName];
    if (!t || !t.visible) return;
    const dict = angleRig[partName === "backProp" ? "prop" : partName] || rig[partName === "backProp" ? "prop" : partName];
    if (!dict) return;
    const mat = dict[t.variant] || (partName !== "prop" && partName !== "backProp" ? dict[DEFAULT_PART_VARIANTS[partName]] : null);
    if (mat) {
      const dx = Math.round(t.x ?? t.dx ?? 0) + bodyDx;
      const dy = Math.round(t.y ?? t.dy ?? 0) + bodyDy;
      blitPart(body, mat, dx, dy, !!t.flip !== facingLeft);
    }
  };

  draw("backProp");
  if (angle === "side") {
    if (keyframe.propZ === "back") draw("prop");
    draw("armL");
    draw("legL");
    draw("legR");
    draw("torso");
    draw("head");
    draw("armR");
    if (keyframe.propZ !== "back") draw("prop");
  } else if (angle === "back") {
    if (keyframe.propZ === "back") draw("prop");
    if (FORWARD_ARMS.has(keyframe.armL.variant)) draw("armL");
    if (FORWARD_ARMS.has(keyframe.armR.variant)) draw("armR");
    draw("legL");
    draw("legR");
    draw("torso");
    if (!FORWARD_ARMS.has(keyframe.armL.variant)) draw("armL");
    if (!FORWARD_ARMS.has(keyframe.armR.variant)) draw("armR");
    draw("head");
    if (keyframe.propZ !== "back") draw("prop");
  } else {
    if (keyframe.propZ === "back") draw("prop");
    draw("legL");
    draw("legR");
    draw("torso");
    if (!FORWARD_ARMS.has(keyframe.armL.variant)) draw("armL");
    if (!FORWARD_ARMS.has(keyframe.armR.variant)) draw("armR");
    draw("head");
    if (FORWARD_ARMS.has(keyframe.armL.variant)) draw("armL");
    if (FORWARD_ARMS.has(keyframe.armR.variant)) draw("armR");
    if (keyframe.propZ !== "back") draw("prop");
  }

  let processed = body;
  if (keyframe.petrify) processed = petrifyMatrix(processed);
  if (keyframe.scale && keyframe.scale < 1) processed = scaleMatrix(processed, keyframe.scale);

  const composed = outline(processed);

  if (keyframe.afterimage) {
    const list = Array.isArray(keyframe.afterimage) ? keyframe.afterimage : [keyframe.afterimage];
    for (const ghost of list) {
      blitAfterimage(composed, processed, ghost.dx ?? 0, ghost.dy ?? 0, ghost.tint ?? "c");
    }
  }

  // Soft elliptical 64×64 pixel ground shadow across y=58..60
  const sh = keyframe.shadow ?? "keep";
  const drawShadow = (x0, x1) => {
    for (let x = x0 + 2; x < x1 - 2; x++) if (composed[58][x] === ".") composed[58][x] = "Z";
    for (let x = x0; x < x1; x++) if (composed[59][x] === ".") composed[59][x] = "Z";
    for (let x = x0 + 3; x < x1 - 3; x++) if (composed[60][x] === ".") composed[60][x] = "Z";
  };
  if (sh === "keep") drawShadow(angle === "side" ? 21 : 19, angle === "side" ? 43 : 45);
  else if (sh === "shrink") drawShadow(23, 41);
  else if (sh === "tiny") drawShadow(26, 38);

  // Un-outlined luminous FX overlays (clean, zero shiver!)
  const blitFx = (layer) => {
    if (!layer || !layer.visible || !layer.matrix) return;
    blitPart(composed, layer.matrix, Math.round(layer.x ?? 0), Math.round(layer.y ?? 0), false);
  };
  if (keyframe.fxLayer?.visible) {
    blitFx(keyframe.fxLayer);
  } else if (Array.isArray(keyframe.fx)) {
    for (const item of keyframe.fx) {
      if (item && item.matrix) blitPart(composed, item.matrix, item.x ?? 0, item.y ?? 0, false);
      else if (Array.isArray(item)) {
        const [ox, oy, lines, is2x] = item;
        if (is2x) stamp2xAt64(composed, ox, oy, lines);
        else stamp(composed, ox, oy, lines);
      }
    }
  }
  if (keyframe.fx2Layer?.visible) blitFx(keyframe.fx2Layer);

  return composed;
}

/** Compile a 64×64 character matrix into compact horizontal-run SVG paths grouped by color. */
export function compileGrid(matrix, paletteMap) {
  const n = matrix.length, runs = new Map();
  for (let y = 0; y < n; y++) {
    const row = matrix[y];
    let x = 0;
    while (x < n) {
      const ch = row[x];
      if (ch === "." || !paletteMap[ch]) { x++; continue; }
      let end = x + 1;
      while (end < n && row[end] === ch) end++;
      const fillColor = paletteMap[ch];
      const seg = `M${x} ${y}h${end - x}v1h${x - end}z`;
      const existing = runs.get(fillColor);
      if (existing) existing.push(seg);
      else runs.set(fillColor, [seg]);
      x = end;
    }
  }
  const layers = [];
  let index = 0;
  for (const [fillColor, segments] of runs) {
    layers.push({ key: `${index++}-${fillColor}`, fill: fillColor, color: fillColor, d: segments.join("") });
  }
  return layers;
}

function defineLazyProp(target, key, compute) {
  Object.defineProperty(target, key, {
    enumerable: true,
    configurable: true,
    get() {
      const value = compute();
      Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
      return value;
    },
  });
}

/** Build a sprite entry with native 64×64 skeletal `rig`, `idleKeyframe`, and 6.5–10s keyframe `animations` (lazy). */
export function makeRiggedSprite({
  id,
  name,
  gender,
  palette,
  rig,
  buildRig,
  idleKeyframe,
  buildIdleKeyframe,
  animations,
  buildAnimations,
  actions,
}) {
  const sprite = { id, name, gender, palette };

  if (rig !== undefined) sprite.rig = rig;
  else defineLazyProp(sprite, "rig", buildRig);

  if (idleKeyframe !== undefined) sprite.idleKeyframe = idleKeyframe;
  else if (buildIdleKeyframe) defineLazyProp(sprite, "idleKeyframe", buildIdleKeyframe);
  else defineLazyProp(sprite, "idleKeyframe", () => kf({ prop: sprite.rig.prop.default ? "default" : false }));

  if (animations !== undefined) {
    sprite.animations = animations;
    sprite.action = animations[0].name;
    sprite.actions = animations.map((a) => a.name);
    sprite.durations = animations[0].durations;
  } else {
    defineLazyProp(sprite, "animations", buildAnimations);
    if (Array.isArray(actions) && actions.length) {
      sprite.action = actions[0];
      sprite.actions = actions;
    } else {
      defineLazyProp(sprite, "action", () => sprite.animations[0].name);
      defineLazyProp(sprite, "actions", () => sprite.animations.map((a) => a.name));
    }
    defineLazyProp(sprite, "durations", () => sprite.animations[0].durations);
  }
  return sprite;
}
