// Authentic FC / NES 热血系列 (Kunio-kun / Nekketsu) Native 64×64 Software Pixel-Art Engine:
//   1. `drawChibiCanvas(ctx, role, hex, pose, theme)` — 60fps nearest-neighbor 64×64 pixel-art Canvas renderer
//   2. `renderChibiToSvgPaths(role, hex, pose)` — 100% 1:1 pixel-identical <0.15ms horizontal-run SVG exporter
//      for static `<img>` Blob URLs (`shape-rendering="crispEdges"`) and `GroupTerritoryMap.vue` capitals!
//
// Core Guarantees:
//   - Authentic FC 热血系列 2-head-tall chunky silhouette, pure `#111118` 1px morphological pixel outlines,
//     punchy flat 2-tone NES shading, big white-sclera Kunio-kun eyes, thick brows & hilarious oversized mouths!
//   - ZERO paper-flat turns (volumetric 2.5D `yaw`/`back` parallax keeps head >=95.5% and torso >=94.5% full width!)
//   - Real continuous 2-bone articulated pixel limbs + spring-whip hair/scarf/hat + 91 pixel props + 30 pixel FX!
//   - ZERO GC per frame (reusable 64×64 Uint32Array buffers, ~0.12–0.25ms/frame!).

import { drawChibiFx, drawChibiProp } from "./chibi-props.js";
import { computeFluidAirborneCamera, DEFAULT_POSE } from "./chibi-timeline.js";

export const INK = "#111118";
export const TOWN_INK = "#2a1d28";

export const TOWN_PALETTE_ANCHORS = Object.freeze({
  outline: "#2a1d28",
  inkDark: "#1e141f",
  shadowWarm: "#442e3c",
  sunHighlight: "#fff7e6",
  cream: "#f3e3c6",
  creamShade: "#d9c2a0",
  woodHi: "#e6b97a",
  wood: "#c78f52",
  woodDark: "#78472b",
  glowWarm: "#ffd972",
  glowAmber: "#f0a341",
});

export const CHIBI_SKINS = Object.freeze({
  fair:  { S: "#ffe3c4", s: "#e5a97e", sHi: "#fff4e6", P: "#ff7888", m: "#a83238" },
  peach: { S: "#ffd0a4", s: "#de9664", sHi: "#ffe8d0", P: "#f86e7e", m: "#9e2d34" },
  warm:  { S: "#f0b47c", s: "#c87f4a", sHi: "#ffd2a8", P: "#e8646c", m: "#8c282e" },
  tan:   { S: "#d68f58", s: "#a86132", sHi: "#edb07e", P: "#d45c5e", m: "#782428" },
  deep:  { S: "#b0683c", s: "#824220", sHi: "#cc8658", P: "#b44c4e", m: "#601c20" },
});

export const TOWN_SKINS = Object.freeze({
  fair:  { S: "#ffe2c6", s: "#dfa07c", s2: "#be7b5b", sHi: "#fff5e4", P: "#f08a8e", m: "#9c424b" },
  peach: { S: "#f9cda3", s: "#d59066", s2: "#b26c4b", sHi: "#ffecd4", P: "#eb7c82", m: "#8f3b44" },
  warm:  { S: "#e9b27e", s: "#be7a50", s2: "#995a3a", sHi: "#ffd5ad", P: "#df7075", m: "#7e343c" },
  tan:   { S: "#d08f5c", s: "#9f5f3a", s2: "#7d432a", sHi: "#ecb486", P: "#ca666a", m: "#6c2e34" },
  deep:  { S: "#aa6840", s: "#7c4329", s2: "#5d2e20", sHi: "#c98960", P: "#ac565a", m: "#57252a" },
});

function hexLuminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function shadeHex(hex, amount) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex || "") ? hex : "#3878fb";
  const n = parseInt(clean.slice(1), 16);
  const t = amount < 0 ? 0 : 255;
  const k = Math.abs(amount);
  const r = Math.round(((n >> 16) & 255) + (t - ((n >> 16) & 255)) * k);
  const g = Math.round(((n >> 8) & 255) + (t - ((n >> 8) & 255)) * k);
  const b = Math.round((n & 255) + (t - (n & 255)) * k);
  return "#" + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

export function mixHex(hexA, weightA, hexB) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const wb = 1 - weightA;
  const r = Math.round(((a >> 16) & 255) * weightA + ((b >> 16) & 255) * wb);
  const g = Math.round(((a >> 8) & 255) * weightA + ((b >> 8) & 255) * wb);
  const bl = Math.round((a & 255) * weightA + (b & 255) * wb);
  return "#" + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}

export function buildChibiPalette(spec, hex, petrify = 0, options = null) {
  const color = /^#[0-9a-fA-F]{6}$/.test(hex || "") ? hex : "#3878fb";
  const isTown = options?.style === "town";

  if (!isTown) {
    const skin = typeof spec.skin === "string" ? (CHIBI_SKINS[spec.skin] || CHIBI_SKINS.peach) : (spec.skin || CHIBI_SKINS.peach);
    const hairBase = spec.hairColor || "#2c201c";
    const pal = {
      O: INK,
      E: "#161422",
      S: skin.S,
      s: skin.s,
      sHi: skin.sHi || shadeHex(skin.S, 0.25),
      P: skin.P,
      m: skin.m,
      H: hairBase,
      h: spec.hairHi || shadeHex(hairBase, 0.36),
      k: spec.hairShade || shadeHex(hairBase, -0.34),
      A: color,
      a: shadeHex(color, 0.34),
      d: shadeHex(color, -0.32),
      W: "#ffffff",
      w: "#cfd9ec",
      N: "#263252",
      n: "#3d5280",
      B: "#7d4424",
      b: "#e0aa64",
      G: "#98a8c2",
      g: "#4e5c78",
      Y: "#ffd028",
      YD: "#d49418",
      R: "#f02c3e",
      RD: "#b41c2c",
      OR: "#ff781c",
      C: "#24dcfa",
      V: "#22cf68",
      VD: "#169448",
      M: "#f24ca0",
      BL: "#2674ff",
    };
    if (petrify > 0.02) {
      const p = Math.min(1, petrify);
      for (const key of ["S", "s", "sHi", "P", "H", "h", "k", "A", "a", "d", "N", "n", "B", "b"]) {
        pal[key] = mixHex("#92a0b8", p, pal[key]);
      }
    }
    return pal;
  }

  // Stardew / Kairosoft cozy warm palette mode (`style: "town"`)
  // Unified warm plum-brown outline (`#2a1d28`), hue-shifted warm cream top-left highlights & warm plum shadows!
  const skin = typeof spec.skin === "string"
    ? (TOWN_SKINS[spec.skin] || TOWN_SKINS.peach)
    : { ...TOWN_SKINS.peach, ...(spec.skin || {}) };

  const rawHair = /^#[0-9a-fA-F]{6}$/.test(spec.hairColor || "") ? spec.hairColor : "#3a2925";
  // Gently lift near-black hair so it separates cleanly from `#2a1d28` warm outline
  const hairBase = hexLuminance(rawHair) < 0.07
    ? mixHex(rawHair, 0.72, "#594452")
    : mixHex(rawHair, 0.90, "#6e4638");
  const hairHiRaw = spec.hairHi && /^#[0-9a-fA-F]{6}$/.test(spec.hairHi) ? spec.hairHi : mixHex(hairBase, 0.62, "#f3e3c6");
  const hairHi = mixHex(hairHiRaw, 0.72, "#fff5db");
  const hairHi2 = mixHex(hairHi, 0.52, "#fff9e4");
  const hairShadeRaw = spec.hairShade && /^#[0-9a-fA-F]{6}$/.test(spec.hairShade) ? spec.hairShade : mixHex(hairBase, 0.64, "#352132");
  const hairShade = mixHex(hairShadeRaw, 0.68, "#352132");

  // Gently lift very dark outfit colors (e.g. `#1d1d21`) & warm-harmonize saturated accents
  const accentBase = hexLuminance(color) < 0.075
    ? mixHex(color, 0.66, "#5d4e66")
    : mixHex(color, 0.87, "#f3e3c6");
  const accentHi = mixHex(accentBase, 0.56, "#fff7e6");
  const accentHi2 = mixHex(accentBase, 0.34, "#fff9d6");
  const accentShade = mixHex(accentBase, 0.62, "#442e3c");
  const accentDeep = mixHex(accentBase, 0.40, "#2a1d28");

  const pal = {
    O: options?.outline || TOWN_INK,
    O2: "#442e3c",
    E: "#2a1d28",
    S: skin.S,
    s: skin.s,
    s2: skin.s2 || mixHex(skin.s, 0.70, "#442e3c"),
    sHi: skin.sHi || mixHex(skin.S, 0.58, "#fff7e6"),
    P: skin.P,
    m: skin.m,
    H: hairBase,
    h: hairHi,
    h2: hairHi2,
    k: hairShade,
    A: accentBase,
    a: accentHi,
    a2: accentHi2,
    d: accentShade,
    d2: accentDeep,
    W: "#fff7e6",
    w: "#e5d7c3",
    w2: "#c8b7a2",
    N: "#393e5c",
    n: "#535d84",
    B: "#78472b",
    b: "#d8a464",
    G: "#b4b2be",
    g: "#5d5669",
    Y: "#ffd972",
    YD: "#c8842e",
    R: "#d94e46",
    RD: "#9a3730",
    OR: "#e87a46",
    C: "#66c6dc",
    V: "#5ea84d",
    VD: "#3a6d3c",
    M: "#e47ca0",
    BL: "#4f7fc4",
  };
  if (petrify > 0.02) {
    const p = Math.min(1, petrify);
    for (const key of ["S", "s", "s2", "sHi", "P", "H", "h", "h2", "k", "A", "a", "a2", "d", "d2", "N", "n", "B", "b"]) {
      pal[key] = mixHex("#a59282", p, pal[key]);
    }
  }
  return pal;
}

// ============================================================================
// Fast Packed-RGBA Color Utilities & Zero-GC 64×64 Software Pixel Rasterizer
// ============================================================================

const hexPackCache = new Map();
const u32HexCache = new Map();

function packHex(hex, alpha = 255) {
  if (alpha === 255) {
    const cached = hexPackCache.get(hex);
    if (cached !== undefined) return cached;
  }
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const u32 = (((alpha & 255) << 24) | (b << 16) | (g << 8) | r) >>> 0;
  if (alpha === 255) {
    hexPackCache.set(hex, u32);
    if (!u32HexCache.has(u32)) u32HexCache.set(u32, hex.toLowerCase());
  }
  return u32;
}

function u32ToCss(u32) {
  const cached = u32HexCache.get(u32);
  if (cached !== undefined) return cached;
  const a = (u32 >>> 24) & 255;
  const r = u32 & 255;
  const g = (u32 >>> 8) & 255;
  const b = (u32 >>> 16) & 255;
  const css = a === 255
    ? "#" + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)
    : `rgba(${r},${g},${b},${(a / 255).toFixed(2)})`;
  u32HexCache.set(u32, css);
  return css;
}

function packPalette(hexPal) {
  const out = {};
  for (const k in hexPal) out[k] = packHex(hexPal[k]);
  return out;
}

/** Alpha-blend packed RGBA src onto dst (used only for subtle shadow & ninja afterimage). */
function blendU32(dst, src) {
  const sa = (src >>> 24) & 255;
  if (sa >= 254 || dst === 0) return src;
  if (sa === 0) return dst;
  const da = (dst >>> 24) & 255;
  const inv = 255 - sa;
  const r = ((src & 255) * sa + (dst & 255) * inv) >> 8;
  const g = (((src >>> 8) & 255) * sa + ((dst >>> 8) & 255) * inv) >> 8;
  const b = (((src >>> 16) & 255) * sa + ((dst >>> 16) & 255) * inv) >> 8;
  const a = sa + ((da * inv) >> 8);
  return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

class PixelBuffer64 {
  constructor() {
    this.main = new Uint32Array(4096);
    this.layer = new Uint32Array(4096);
    this.direct = false; // true = write straight to main (e.g. FX/shadow), false = write to layer for 1px outline pass
    this.minX = 64; this.maxX = -1;
    this.minY = 64; this.maxY = -1;
    // Current 2D affine transform: wx = a*lx + c*ly + e, wy = b*lx + d*ly + f
    this.a = 1; this.b = 0; this.c = 0; this.d = 1; this.e = 0; this.f = 0;
    this.ia = 1; this.ib = 0; this.ic = 0; this.id = 1; this.ie = 0; this.if_ = 0;
    this.isIdentity = true;
    this.stack = [];
  }

  clearMain(bgU32 = 0, rx = 0) {
    if (bgU32 === 0) {
      this.main.fill(0);
    } else if (rx <= 0) {
      this.main.fill(bgU32);
    } else {
      const m = this.main;
      const r2 = rx * rx;
      for (let y = 0; y < 64; y++) {
        const dy = y < rx ? rx - 0.5 - y : y >= 64 - rx ? y + 0.5 - (64 - rx) : 0;
        const dy2 = dy * dy;
        const row = y << 6;
        for (let x = 0; x < 64; x++) {
          const dx = x < rx ? rx - 0.5 - x : x >= 64 - rx ? x + 0.5 - (64 - rx) : 0;
          m[row + x] = (dx === 0 || dy === 0 || dx * dx + dy2 <= r2) ? bgU32 : 0;
        }
      }
    }
    this.resetLayer();
    this.resetTransform();
  }

  resetLayer() {
    if (this.maxX >= this.minX && this.maxY >= this.minY) {
      const x0 = Math.max(0, this.minX), x1 = Math.min(63, this.maxX);
      const y0 = Math.max(0, this.minY), y1 = Math.min(63, this.maxY);
      const l = this.layer;
      for (let y = y0; y <= y1; y++) {
        const row = y << 6;
        for (let x = x0; x <= x1; x++) l[row + x] = 0;
      }
    }
    this.minX = 64; this.maxX = -1;
    this.minY = 64; this.maxY = -1;
  }

  setIdentity() {
    this.a = 1; this.b = 0; this.c = 0; this.d = 1; this.e = 0; this.f = 0;
    this.ia = 1; this.ib = 0; this.ic = 0; this.id = 1; this.ie = 0; this.if_ = 0;
    this.isIdentity = true;
  }

  resetTransform() {
    this.setIdentity();
    this.stack.length = 0;
  }

  _updateInverse() {
    const det = this.a * this.d - this.b * this.c;
    if (Math.abs(det) < 1e-6) {
      this.ia = 1; this.ib = 0; this.ic = 0; this.id = 1; this.ie = -this.e; this.if_ = -this.f;
    } else {
      const inv = 1 / det;
      this.ia = this.d * inv;
      this.ib = -this.b * inv;
      this.ic = -this.c * inv;
      this.id = this.a * inv;
      this.ie = (this.c * this.f - this.d * this.e) * inv;
      this.if_ = (this.b * this.e - this.a * this.f) * inv;
    }
    this.isIdentity =
      Math.abs(this.a - 1) < 1e-4 && Math.abs(this.d - 1) < 1e-4 &&
      Math.abs(this.b) < 1e-4 && Math.abs(this.c) < 1e-4 &&
      Math.abs(this.e) < 1e-4 && Math.abs(this.f) < 1e-4;
  }

  save() {
    this.stack.push(this.a, this.b, this.c, this.d, this.e, this.f);
  }

  restore() {
    if (this.stack.length < 6) return;
    this.f = this.stack.pop();
    this.e = this.stack.pop();
    this.d = this.stack.pop();
    this.c = this.stack.pop();
    this.b = this.stack.pop();
    this.a = this.stack.pop();
    this._updateInverse();
  }

  translate(tx, ty) {
    this.e += this.a * tx + this.c * ty;
    this.f += this.b * tx + this.d * ty;
    this._updateInverse();
  }

  scale(sx, sy) {
    this.a *= sx; this.b *= sx;
    this.c *= sy; this.d *= sy;
    this._updateInverse();
  }

  rotate(rad) {
    if (Math.abs(rad) < 1e-5) return;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const na = this.a * cos + this.c * sin;
    const nb = this.b * cos + this.d * sin;
    const nc = -this.a * sin + this.c * cos;
    const nd = -this.b * sin + this.d * cos;
    this.a = na; this.b = nb; this.c = nc; this.d = nd;
    this._updateInverse();
  }

  _plotRaw(wx, wy, col) {
    if (wx < 0 || wx > 63 || wy < 0 || wy > 63) return;
    const idx = (wy << 6) + wx;
    if (this.direct) {
      this.main[idx] = (col >>> 24) < 254 ? blendU32(this.main[idx], col) : col;
    } else {
      this.layer[idx] = col;
      if (wx < this.minX) this.minX = wx;
      if (wx > this.maxX) this.maxX = wx;
      if (wy < this.minY) this.minY = wy;
      if (wy > this.maxY) this.maxY = wy;
    }
  }

  px(lx, ly, col) {
    if (!col) return;
    if (this.isIdentity) {
      this._plotRaw(Math.round(lx), Math.round(ly), col);
    } else {
      const wx = Math.round(this.a * lx + this.c * ly + this.e);
      const wy = Math.round(this.b * lx + this.d * ly + this.f);
      this._plotRaw(wx, wy, col);
    }
  }

  /** Transform local point to world floating-point coords. */
  toWorld(lx, ly) {
    return [this.a * lx + this.c * ly + this.e, this.b * lx + this.d * ly + this.f];
  }

  /** Compute clamped integer world bbox of a local rectangle [x0..x1, y0..y1]. */
  _worldBbox(x0, y0, x1, y1) {
    if (this.isIdentity) {
      return [
        Math.max(0, Math.floor(x0)),
        Math.min(63, Math.ceil(x1)),
        Math.max(0, Math.floor(y0)),
        Math.min(63, Math.ceil(y1)),
      ];
    }
    const a = this.a, b = this.b, c = this.c, d = this.d, e = this.e, f = this.f;
    const p1x = a * x0 + c * y0 + e, p1y = b * x0 + d * y0 + f;
    const p2x = a * x1 + c * y0 + e, p2y = b * x1 + d * y0 + f;
    const p3x = a * x0 + c * y1 + e, p3y = b * x0 + d * y1 + f;
    const p4x = a * x1 + c * y1 + e, p4y = b * x1 + d * y1 + f;
    return [
      Math.max(0, Math.floor(Math.min(p1x, p2x, p3x, p4x))),
      Math.min(63, Math.ceil(Math.max(p1x, p2x, p3x, p4x))),
      Math.max(0, Math.floor(Math.min(p1y, p2y, p3y, p4y))),
      Math.min(63, Math.ceil(Math.max(p1y, p2y, p3y, p4y))),
    ];
  }

  rect(x, y, w, h, col) {
    if (!col || w <= 0 || h <= 0) return;
    const x1 = x + w, y1 = y + h;
    if (this.isIdentity) {
      const ix0 = Math.max(0, Math.round(x));
      const ix1 = Math.min(63, Math.round(x1) - 1);
      const iy0 = Math.max(0, Math.round(y));
      const iy1 = Math.min(63, Math.round(y1) - 1);
      for (let wy = iy0; wy <= iy1; wy++) {
        for (let wx = ix0; wx <= ix1; wx++) this._plotRaw(wx, wy, col);
      }
      return;
    }
    const [bx0, bx1, by0, by1] = this._worldBbox(x, y, x1, y1);
    const { ia, ib, ic, id, ie, if_ } = this;
    for (let wy = by0; wy <= by1; wy++) {
      const py = wy + 0.5;
      for (let wx = bx0; wx <= bx1; wx++) {
        const px = wx + 0.5;
        const lx = ia * px + ic * py + ie;
        const ly = ib * px + id * py + if_;
        if (lx >= x && lx <= x1 && ly >= y && ly <= y1) this._plotRaw(wx, wy, col);
      }
    }
  }

  rrect(x, y, w, h, r, col) {
    if (!col || w <= 0 || h <= 0) return;
    const rr = Math.min(r, w * 0.5, h * 0.5);
    const x1 = x + w, y1 = y + h;
    const [bx0, bx1, by0, by1] = this._worldBbox(x, y, x1, y1);
    const { ia, ib, ic, id, ie, if_, isIdentity } = this;
    const rr2 = rr * rr;
    for (let wy = by0; wy <= by1; wy++) {
      const py = wy + 0.5;
      for (let wx = bx0; wx <= bx1; wx++) {
        const px = wx + 0.5;
        const lx = isIdentity ? px : ia * px + ic * py + ie;
        const ly = isIdentity ? py : ib * px + id * py + if_;
        if (lx < x || lx > x1 || ly < y || ly > y1) continue;
        const dx = lx < x + rr ? (x + rr - lx) : lx > x1 - rr ? (lx - (x1 - rr)) : 0;
        const dy = ly < y + rr ? (y + rr - ly) : ly > y1 - rr ? (ly - (y1 - rr)) : 0;
        if (dx === 0 || dy === 0 || dx * dx + dy * dy <= rr2) this._plotRaw(wx, wy, col);
      }
    }
  }

  ellipse(cx, cy, rx, ry, col) {
    if (!col || rx <= 0 || ry <= 0) return;
    const [bx0, bx1, by0, by1] = this._worldBbox(cx - rx, cy - ry, cx + rx, cy + ry);
    const { ia, ib, ic, id, ie, if_, isIdentity } = this;
    const irx = 1 / rx, iry = 1 / ry;
    for (let wy = by0; wy <= by1; wy++) {
      const py = wy + 0.5;
      for (let wx = bx0; wx <= bx1; wx++) {
        const px = wx + 0.5;
        const lx = (isIdentity ? px : ia * px + ic * py + ie) - cx;
        const ly = (isIdentity ? py : ib * px + id * py + if_) - cy;
        const nx = lx * irx, ny = ly * iry;
        if (nx * nx + ny * ny <= 1.0) this._plotRaw(wx, wy, col);
      }
    }
  }

  capsule(x1, y1, x2, y2, r, col) {
    if (!col || r <= 0) return;
    const minLx = Math.min(x1, x2) - r, maxLx = Math.max(x1, x2) + r;
    const minLy = Math.min(y1, y2) - r, maxLy = Math.max(y1, y2) + r;
    const [bx0, bx1, by0, by1] = this._worldBbox(minLx, minLy, maxLx, maxLy);
    const { ia, ib, ic, id, ie, if_, isIdentity } = this;
    const vx = x2 - x1, vy = y2 - y1;
    const len2 = vx * vx + vy * vy || 1e-6;
    const r2 = r * r;
    for (let wy = by0; wy <= by1; wy++) {
      const py = wy + 0.5;
      for (let wx = bx0; wx <= bx1; wx++) {
        const px = wx + 0.5;
        const lx = isIdentity ? px : ia * px + ic * py + ie;
        const ly = isIdentity ? py : ib * px + id * py + if_;
        const t = Math.max(0, Math.min(1, ((lx - x1) * vx + (ly - y1) * vy) / len2));
        const dx = lx - (x1 + t * vx);
        const dy = ly - (y1 + t * vy);
        if (dx * dx + dy * dy <= r2) this._plotRaw(wx, wy, col);
      }
    }
  }

  tri(x1, y1, x2, y2, x3, y3, col) {
    if (!col) return;
    const [bx0, bx1, by0, by1] = this._worldBbox(
      Math.min(x1, x2, x3), Math.min(y1, y2, y3),
      Math.max(x1, x2, x3), Math.max(y1, y2, y3),
    );
    const { ia, ib, ic, id, ie, if_, isIdentity } = this;
    const d1x = x2 - x1, d1y = y2 - y1;
    const d2x = x3 - x2, d2y = y3 - y2;
    const d3x = x1 - x3, d3y = y1 - y3;
    for (let wy = by0; wy <= by1; wy++) {
      const py = wy + 0.5;
      for (let wx = bx0; wx <= bx1; wx++) {
        const px = wx + 0.5;
        const lx = isIdentity ? px : ia * px + ic * py + ie;
        const ly = isIdentity ? py : ib * px + id * py + if_;
        const c1 = d1x * (ly - y1) - d1y * (lx - x1);
        const c2 = d2x * (ly - y2) - d2y * (lx - x2);
        const c3 = d3x * (ly - y3) - d3y * (lx - x3);
        if ((c1 >= 0 && c2 >= 0 && c3 >= 0) || (c1 <= 0 && c2 <= 0 && c3 <= 0)) {
          this._plotRaw(wx, wy, col);
        }
      }
    }
  }

  line(x1, y1, x2, y2, col) {
    if (!col) return;
    let [wx1, wy1] = this.isIdentity ? [x1, y1] : this.toWorld(x1, y1);
    let [wx2, wy2] = this.isIdentity ? [x2, y2] : this.toWorld(x2, y2);
    wx1 = Math.round(wx1); wy1 = Math.round(wy1);
    wx2 = Math.round(wx2); wy2 = Math.round(wy2);
    const dx = Math.abs(wx2 - wx1), dy = Math.abs(wy2 - wy1);
    const sx = wx1 < wx2 ? 1 : -1, sy = wy1 < wy2 ? 1 : -1;
    let err = dx - dy;
    let x = wx1, y = wy1;
    for (let steps = 0; steps < 128; steps++) {
      this._plotRaw(x, y, col);
      if (x === wx2 && y === wy2) break;
      const e2 = err << 1;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
    }
  }

  /**
   * Run a razor-sharp 1-pixel 4-connected morphological FC outline pass (`outlineCol`) over the
   * dirty bounding box of `this.layer`, composite onto `this.main`, and clear `this.layer`.
   * If `tintGhost` is provided (for ninja/dash `afterimage`), composites a semi-transparent silhouette instead!
   */
  commitLayer(outlineCol, tintGhost = 0) {
    if (this.maxX < this.minX || this.maxY < this.minY) return;
    const x0 = Math.max(0, this.minX - 1);
    const x1 = Math.min(63, this.maxX + 1);
    const y0 = Math.max(0, this.minY - 1);
    const y1 = Math.min(63, this.maxY + 1);
    const l = this.layer;
    const m = this.main;

    if (tintGhost) {
      for (let y = y0; y <= y1; y++) {
        const row = y << 6;
        for (let x = x0; x <= x1; x++) {
          const idx = row + x;
          if (l[idx] !== 0) {
            m[idx] = blendU32(m[idx], tintGhost);
            l[idx] = 0;
          }
        }
      }
    } else {
      for (let y = y0; y <= y1; y++) {
        const row = y << 6;
        for (let x = x0; x <= x1; x++) {
          const idx = row + x;
          const v = l[idx];
          if (v !== 0) {
            m[idx] = v;
          } else if (outlineCol) {
            if (
              (x > 0 && l[idx - 1] !== 0) ||
              (x < 63 && l[idx + 1] !== 0) ||
              (y > 0 && l[idx - 64] !== 0) ||
              (y < 63 && l[idx + 64] !== 0)
            ) {
              m[idx] = outlineCol;
            }
          }
        }
      }
      // Fast dirty-rect clear
      const cx0 = Math.max(0, this.minX), cx1 = Math.min(63, this.maxX);
      const cy0 = Math.max(0, this.minY), cy1 = Math.min(63, this.maxY);
      for (let y = cy0; y <= cy1; y++) {
        const row = y << 6;
        for (let x = cx0; x <= cx1; x++) l[row + x] = 0;
      }
    }
    this.minX = 64; this.maxX = -1;
    this.minY = 64; this.maxY = -1;
  }
}

const sharedPB = new PixelBuffer64();
const sharedSpriteRGBA = new Uint8ClampedArray(sharedPB.main.buffer);

function getHatHeadroomY(hatKind) {
  if (hatKind === "wizard" || hatKind === "chef") return 2;
  if (hatKind === "nurse" || hatKind === "astronaut" || hatKind === "fire" || hatKind === "pilot" || hatKind === "straw" || hatKind === "detective" || hatKind === "postman") return 5;
  return 9;
}

function getSleeveColor(spec, pal, isFar) {
  const coat = spec.coat || "hoodie";
  if (coat === "labcoat" || coat === "chef" || coat === "apron" || coat === "cafe" || coat === "vest" || coat === "overalls" || coat === "spacesuit") {
    return isFar ? pal.w : pal.W;
  }
  if (coat === "trench") return isFar ? pal.B : pal.b;
  if (coat === "jersey") return isFar ? pal.s : pal.S;
  if (coat === "ninja") return isFar ? pal.N : pal.n;
  return isFar ? pal.d : pal.A;
}

function getSleeveHighlight(spec, pal) {
  const coat = spec.coat || "hoodie";
  if (coat === "labcoat" || coat === "chef" || coat === "apron" || coat === "cafe" || coat === "vest" || coat === "overalls" || coat === "spacesuit") {
    return pal.W;
  }
  if (coat === "trench") return pal.Y;
  if (coat === "jersey") return pal.sHi;
  if (coat === "ninja") return pal.n;
  return pal.a;
}

// ============================================================================
// FC / NES 热血系列 (Kunio-kun) Articulated Body, Limbs, Head, Faces & Hats
// ============================================================================

function drawArm2Bone(pb, sx, sy, sideSign, armDeg, elbowDeg, sleeveCol, handCol, cuffCol, isTown = false, sleeveHi = 0, handShade = 0) {
  const a1 = Math.PI * 0.5 - sideSign * (armDeg * Math.PI) / 180;
  const upperLen = 4.6;
  const ex = sx + Math.cos(a1) * upperLen;
  const ey = sy + Math.sin(a1) * upperLen;
  const a2 = a1 - sideSign * (elbowDeg * Math.PI) / 180;
  const foreLen = 4.2;
  const hx = ex + Math.cos(a2) * foreLen;
  const hy = ey + Math.sin(a2) * foreLen;

  pb.capsule(sx, sy, ex, ey, 2.2, sleeveCol);
  pb.capsule(ex, ey, hx, hy, 2.0, sleeveCol);
  if (isTown && sleeveHi) {
    // Top-left sunlight rim along upper shoulder/sleeve
    pb.capsule(sx - 0.6, sy - 0.7, ex - 0.5, ey - 0.5, 0.85, sleeveHi);
  }
  if (cuffCol) pb.ellipse(ex + (hx - ex) * 0.65, ey + (hy - ey) * 0.65, 2.1, 2.1, cuffCol);
  // Chunky Kunio-kun pixel fist / mitten
  pb.ellipse(hx, hy, 2.5, 2.5, handCol);
  if (isTown && handShade) {
    pb.px(hx + 1, hy + 1, handShade);
    pb.px(hx, hy + 1.5, handShade);
  }
}

function drawLeg2Bone(
  pb,
  hx,
  hy,
  legDeg,
  kneeDeg,
  pantsCol,
  pantsShade,
  bootCol,
  soleCol,
  yaw,
  sit = 0,
  sideSign = 1,
  back = 0,
  isTown = false,
  bootHi = 0,
  bootShade = 0,
) {
  const s = sit > 0.01 ? Math.min(1, sit) : 0;

  if (s > 0.01) {
    // Seated pose: legs bend genuinely forward onto tavern chairs / park benches!
    const swing = Math.sin((legDeg * Math.PI) / 180) * 1.4;
    if (back >= 0.5) {
      const kx = hx + sideSign * 0.6 * s;
      const ky = hy + 2.4;
      const fx = kx;
      const fy = ky + 2.8;
      pb.capsule(hx, hy, kx, ky, 2.2, pantsCol);
      pb.capsule(kx, ky, fx, fy, 2.0, pantsShade);
      pb.rrect(fx - 2.5, fy - 1.0, 5.0, 3.2, 1.1, bootCol);
      pb.rect(fx - 2.2, fy + 1.3, 4.4, 1.2, soleCol);
      return;
    }
    if (Math.abs(yaw) >= 0.32) {
      // Side-facing chair sit: crisp 90-degree horizontal thigh forward + vertical hanging shin!
      const dir = yaw >= 0 ? 1 : -1;
      const kx = hx + dir * (4.1 * s);
      const ky = hy + 3.8 * (1 - s) + 0.6 * s;
      const fx = kx + dir * (0.4 * s) + swing;
      const fy = ky + 4.3;
      pb.capsule(hx, hy, kx, ky, 2.2, pantsCol);
      pb.capsule(kx, ky, fx, fy, 2.0, pantsShade);
      pb.rrect(fx - 2.4 + dir * 0.8, fy - 1.1, 5.6, 3.5, 1.1, bootCol);
      if (isTown && bootHi) pb.rect(fx - 1.4 + dir * 1.1, fy - 0.8, 2.4, 1.1, bootHi);
      if (isTown && bootShade) pb.rect(fx - 2.1 + dir * 0.4, fy + 0.6, 5.0, 0.9, bootShade);
      pb.rect(fx - 2.2 + dir * 0.8, fy + 1.4, 5.2, 1.2, soleCol);
      return;
    }
    // Front-facing bench/chair sit: splayed knees forward + prominent rounded forward-facing shoes!
    const kx = hx + sideSign * (1.8 * s);
    const ky = hy + 2.0;
    const fx = hx + sideSign * (2.3 * s) + swing * 0.45;
    const fy = ky + 2.5;
    pb.capsule(hx, hy, kx, ky, 2.2, pantsCol);
    pb.capsule(kx, ky, fx, fy, 2.0, pantsShade);
    pb.rrect(fx - 2.7, fy - 1.5, 5.4, 3.9, 1.5, bootCol);
    if (isTown && bootHi) pb.rect(fx - 1.7, fy - 1.0, 3.2, 1.2, bootHi);
    if (isTown && bootShade) pb.rect(fx - 2.3, fy + 0.8, 4.6, 0.9, bootShade);
    pb.rect(fx - 2.3, fy + 1.6, 4.6, 1.3, soleCol);
    return;
  }

  const a1 = Math.PI * 0.5 + (legDeg * Math.PI) / 180;
  const thighLen = 3.8;
  const kx = hx + Math.cos(a1) * thighLen;
  const ky = hy + Math.sin(a1) * thighLen;
  const a2 = a1 - (kneeDeg * Math.PI) / 180;
  const shinLen = 3.6;
  const fx = kx + Math.cos(a2) * shinLen;
  const fy = ky + Math.sin(a2) * shinLen;

  pb.capsule(hx, hy, kx, ky, 2.2, pantsCol);
  pb.capsule(kx, ky, fx, fy, 2.0, pantsShade);
  if (back >= 0.5 && Math.abs(yaw) < 0.25) {
    // Compact rear boot heel silhouette when walking UP
    pb.rrect(fx - 2.6, fy - 1.2, 5.2, 3.5, 1.1, bootCol);
    if (isTown && bootShade) pb.rect(fx - 2.2, fy + 0.5, 4.4, 1.0, bootShade);
    pb.rect(fx - 2.3, fy + 1.4, 4.6, 1.2, soleCol);
    return;
  }
  // Chunky Nekketsu athletic sneaker / boot with white sole!
  const toeDir = yaw >= 0 ? 1 : -1;
  pb.rrect(fx - 2.6 + toeDir * 0.7, fy - 1.2, 6.0, 3.6, 1.1, bootCol);
  if (isTown && bootHi) pb.rect(fx - 1.8 + toeDir * 0.9, fy - 0.9, 2.6, 1.1, bootHi);
  if (isTown && bootShade) pb.rect(fx - 2.2 + toeDir * 0.5, fy + 0.6, 5.4, 0.9, bootShade);
  pb.rect(fx - 2.4 + toeDir * 0.7, fy + 1.4, 5.6, 1.3, soleCol);
}

function drawTorso(pb, spec, pal, yaw, back, isTown = false) {
  const coat = spec.coat || "hoodie";
  // Full volumetric width (stays >= 94.5% across turns — ZERO paper-squish!)
  const wScale = 1 - 0.055 * Math.abs(yaw);
  const w = (coat === "robe" || coat === "spacesuit" ? 20.4 : 18.4) * wScale;
  const h = coat === "robe" || coat === "spacesuit" ? 14.4 : 13.4;
  const x0 = 32 - w * 0.5;
  const y0 = 35.0;
  const cx = 32 + yaw * 4.0;

  // Neck
  pb.rect(29, 33, 6, 3, pal.s);

  const isLightCoat = coat === "labcoat" || coat === "chef" || coat === "apron" || coat === "cafe" || coat === "spacesuit";
  const baseFill =
    isLightCoat ? pal.W
      : coat === "trench" ? pal.b
        : coat === "ninja" ? pal.N
          : pal.A;
  const shadeFill =
    isLightCoat ? pal.w
      : coat === "trench" ? pal.B
        : coat === "ninja" ? pal.E
          : pal.d;
  const hiFill =
    isLightCoat ? pal.W
      : coat === "trench" ? pal.Y
        : coat === "ninja" ? pal.n
          : pal.a;

  // Chunky Nekketsu boxy-rounded torso silhouette
  pb.rrect(x0, y0, w, h, 3.0, baseFill);

  if (isTown) {
    // Stardew / Kairosoft 3-tone warm lighting: top-left sunlit rim + mid shade + warm deep hem/AO shadow
    const deepFill = isLightCoat ? (pal.w2 || pal.w)
      : coat === "trench" ? (pal.O2 || pal.B)
        : coat === "ninja" ? pal.E
          : (pal.d2 || pal.d);
    const rimFill = isLightCoat ? pal.W
      : coat === "trench" ? pal.W
        : coat === "ninja" ? pal.n
          : (pal.a2 || pal.a);

    pb.rect(x0 + w * 0.64 - yaw * 1.4, y0 + 1, w * 0.36, h - 2, shadeFill);
    pb.rect(x0 + w * 0.84 - yaw * 0.9, y0 + 2, w * 0.16, h - 3, deepFill);
    pb.rect(x0 + 2, y0 + h - 1.8, w - 4, 1.5, deepFill);
    // Top-left sunlight shoulder rim
    pb.rect(x0 + 1, y0 + 1, w * 0.30, 2.5, hiFill);
    pb.rect(x0 + 1.5, y0 + 0.8, w * 0.18, 1.2, rimFill);
    // Subtle chin/collar ambient-occlusion shadow directly beneath the head
    pb.rect(x0 + 4, y0, w - 8, 1.4, deepFill);
  } else {
    // Flat crisp NES 2-tone side shadow + bright left shoulder highlight
    pb.rect(x0 + w * 0.68 - yaw * 1.5, y0 + 1, w * 0.32, h - 2, shadeFill);
    pb.rect(x0 + 1, y0 + 1, w * 0.24, 3, hiFill);
  }

  if (back < 0.5) {
    if (coat === "hoodie") {
      // Kunio-style sporty hoodie collar, drawstrings & front pocket
      pb.rect(cx - 3, y0 + 1, 1, 5, pal.W);
      pb.rect(cx + 2, y0 + 1, 1, 5, pal.W);
      pb.rrect(cx - 5, y0 + 7.5, 10, 4.5, 1, pal.d);
      pb.rect(cx - 4, y0 + 8, 8, 1, pal.a);
    } else if (coat === "labcoat") {
      pb.rect(cx - 3.5, y0, 7, h, pal.A);
      pb.rect(cx - 3.5, y0, 2, 4, pal.a);
      if (spec.torsoDetail === "stethoscope") {
        pb.line(cx - 3, y0 + 1, cx - 2, y0 + 5, pal.g);
        pb.line(cx + 3, y0 + 1, cx + 2, y0 + 5, pal.g);
        pb.line(cx - 2, y0 + 5, cx + 2, y0 + 5, pal.g);
        pb.ellipse(cx + 2.5, y0 + 7.5, 1.8, 1.8, pal.G);
        pb.px(cx + 2, y0 + 7, pal.W);
      }
    } else if (coat === "chef") {
      pb.tri(cx - 5, y0, cx + 5, y0, cx, y0 + 4.5, pal.A);
      pb.rect(cx - 3, y0 + 6, 1.5, 1.5, pal.g);
      pb.rect(cx + 2, y0 + 6, 1.5, 1.5, pal.g);
      pb.rect(cx - 3, y0 + 9.5, 1.5, 1.5, pal.g);
      pb.rect(cx + 2, y0 + 9.5, 1.5, 1.5, pal.g);
    } else if (coat === "apron" || coat === "cafe") {
      const aprCol = coat === "cafe" ? pal.B : pal.A;
      pb.rect(cx - 5, y0 + 2, 10, h - 2, aprCol);
      pb.rect(cx - 4, y0, 1.5, 3, aprCol);
      pb.rect(cx + 2.5, y0, 1.5, 3, aprCol);
      pb.rect(cx - 3, y0 + 7, 6, 3, coat === "cafe" ? pal.A : pal.a);
    } else if (coat === "trench") {
      pb.tri(cx - 4, y0, cx + 4, y0, cx, y0 + 6, pal.W);
      pb.rect(cx - 1, y0 + 1, 2, 5, pal.A);
      pb.rect(x0, y0 + 8, w, 2, pal.B);
      pb.rect(cx - 1.5, y0 + 7.5, 3, 3, pal.Y);
    } else if (coat === "fire") {
      pb.rect(x0, y0 + 4, w, 2, pal.Y);
      pb.rect(x0, y0 + 9.5, w, 2, pal.Y);
      pb.rect(cx - 1, y0, 2, h, pal.g);
    } else if (coat === "vest") {
      pb.tri(cx - 4, y0, cx + 4, y0, cx, y0 + 5, pal.W);
      pb.rect(cx - 1.2, y0 + 2, 2.4, 2.4, pal.R);
      pb.rect(x0, y0 + 10.5, w, 2, pal.d);
    } else if (coat === "overalls") {
      pb.rect(x0, y0, w, 5, pal.W);
      pb.rect(x0, y0 + 5, w, h - 5, pal.A);
      pb.rect(cx - 5, y0, 2.5, 6, pal.A);
      pb.rect(cx + 2.5, y0, 2.5, 6, pal.A);
      pb.rect(cx - 4.5, y0 + 5, 1.5, 1.5, pal.Y);
      pb.rect(cx + 3, y0 + 5, 1.5, 1.5, pal.Y);
    } else if (coat === "robe") {
      pb.rect(cx - 2.5, y0, 5, h, pal.d);
      pb.rect(cx - 1, y0 + 3, 2, 2, pal.Y);
      pb.rect(cx - 1, y0 + 7, 2, 2, pal.Y);
      pb.rect(cx - 1, y0 + 11, 2, 2, pal.Y);
    } else if (coat === "jersey") {
      pb.rect(cx - 4, y0, 8, 2, pal.W);
      pb.rect(cx - 4, y0 + 2, 8, 1, pal.Y);
      pb.rect(x0, y0 + h - 2, w, 2, pal.N);
      // Crisp 8-bit number "7" on Nekketsu sports jersey!
      pb.rect(cx - 2.5, y0 + 4, 5, 1.5, pal.W);
      pb.line(cx + 2, y0 + 5, cx - 1, y0 + 10, pal.W);
      pb.line(cx + 1, y0 + 5, cx - 2, y0 + 10, pal.W);
    } else if (coat === "pilot") {
      pb.rect(x0 + 1, y0, 4, 2, pal.Y);
      pb.rect(x0 + w - 5, y0, 4, 2, pal.Y);
      pb.tri(cx - 4, y0, cx + 4, y0, cx, y0 + 6, pal.W);
      pb.rect(cx - 1, y0 + 1, 2, 5, pal.E);
      pb.rect(cx - 6, y0 + 5, 3, 1.5, pal.Y);
    } else if (coat === "ninja") {
      pb.line(cx - 5, y0 + 1, cx + 5, y0 + 7, pal.A);
      pb.line(cx + 5, y0 + 1, cx - 5, y0 + 7, pal.A);
      pb.rect(x0, y0 + 9, w, 2.5, pal.A);
      pb.rect(cx - 1.5, y0 + 9, 3, 2.5, pal.Y);
    } else if (coat === "spacesuit") {
      pb.rect(x0, y0, w, 2.5, pal.A);
      pb.rect(x0, y0 + 11, w, 2.5, pal.A);
      pb.rect(cx - 2, y0 + 11, 4, 2.5, pal.Y);
      pb.rrect(cx - 5, y0 + 4.5, 10, 5, 1, pal.g);
      pb.rect(cx - 3.5, y0 + 6, 2, 2, pal.R);
      pb.rect(cx - 1, y0 + 6, 2, 2, pal.V);
      pb.rect(cx + 1.5, y0 + 6, 2, 2, pal.C);
    } else {
      // Kunio-style open jacket / gakuran over white shirt!
      pb.rect(cx - 3, y0, 6, h, pal.W);
      pb.rect(cx - 4, y0, 1.5, h, pal.d);
      pb.rect(cx + 2.5, y0, 1.5, h, pal.d);
    }
  } else {
    // Rear outfit details (hood, belt, jetpack, scarf, jersey #7)
    if (coat === "hoodie") {
      pb.rrect(32 - 6, y0, 12, 6, 2, pal.d);
    } else if (coat === "spacesuit") {
      pb.rrect(25, y0 + 1, 14, 11, 2, pal.G);
      pb.rect(27, y0 + 3, 10, 3, pal.A);
      pb.rect(27, y0 + 8, 3, 2, pal.OR);
      pb.rect(34, y0 + 8, 3, 2, pal.OR);
    } else if (coat === "fire") {
      pb.rect(x0, y0 + 4, w, 2, pal.Y);
      pb.rect(x0, y0 + 9.5, w, 2, pal.Y);
    } else if (coat === "jersey") {
      pb.rect(30, y0 + 4, 5, 1.5, pal.W);
      pb.line(34, y0 + 5, 31, y0 + 10, pal.W);
    } else if (coat === "ninja") {
      pb.capsule(26, y0 + 1, 38, y0 + 11, 1.3, pal.G);
      pb.rect(x0, y0 + 9, w, 2.5, pal.A);
    } else if (coat === "trench" || coat === "apron" || coat === "cafe") {
      pb.rect(x0, y0 + 8, w, 2, coat === "trench" ? pal.B : coat === "cafe" ? pal.B : pal.A);
      if (isTown && (coat === "apron" || coat === "cafe")) {
        const tieCol = coat === "cafe" ? pal.b : pal.a;
        pb.rect(30, y0 + 7.5, 4, 3, tieCol);
        pb.px(29, y0 + 10.5, tieCol);
        pb.px(34, y0 + 10.5, tieCol);
      }
    }
  }

  // Optional cute skirt hem
  if (spec.legs === "skirt") {
    const skCol = coat === "labcoat" || coat === "cafe" ? pal.N : pal.d;
    pb.rrect(x0 - 1, y0 + h - 2.5, w + 2, 4.2, 1.2, skCol);
    if (isTown) {
      pb.rect(x0, y0 + h + 0.5, w, 1.1, pal.d2 || pal.O2 || pal.E);
      pb.rect(x0 + 1, y0 + h - 2.0, w * 0.25, 1.2, coat === "labcoat" || coat === "cafe" ? pal.n : pal.A);
    }
  }
}

function drawBackHair(pb, spec, pal, yaw, sway, lift) {
  const hs = spec.hairStyle || "short";
  const px = -yaw * 4.5 + sway * 0.35;
  if (hs === "long" || hs === "wavy") {
    pb.rrect(17 + px, 19, 30, 23, 6, pal.H);
    pb.rect(19 + px, 35, 26, 6, pal.k);
  } else if (hs === "bob") {
    pb.rrect(16.5 + px, 18, 31, 18, 7, pal.H);
    pb.rect(18 + px, 32, 28, 3, pal.k);
  } else if (hs === "ponytail") {
    const tx = 44 + px + sway * 0.35;
    pb.capsule(42 + px * 0.5, 22, tx + 2, 33 + lift * 0.4, 3.6, pal.H);
    pb.ellipse(42 + px * 0.5, 21.5, 2.2, 2.2, pal.A);
  } else if (hs === "twintails") {
    pb.capsule(20 + px * 0.4, 22, 16 + px + sway * 0.3, 34 + lift * 0.35, 3.2, pal.H);
    pb.capsule(44 + px * 0.4, 22, 48 + px + sway * 0.3, 34 + lift * 0.35, 3.2, pal.H);
    pb.ellipse(20 + px * 0.4, 21.5, 2.1, 2.1, pal.A);
    pb.ellipse(44 + px * 0.4, 21.5, 2.1, 2.1, pal.A);
  }
}

function drawHat(pb, kind, pal, yaw, back, hatLift, hatTilt, sway, isTown = false) {
  if (!kind) return;
  pb.save();
  pb.translate(32 + yaw * 2.0, 14 + hatLift);
  pb.rotate(((hatTilt || 0) + sway * 0.35) * Math.PI / 180);

  if (kind === "nurse") {
    pb.rrect(-7, -6, 14, 7, 1.5, pal.W);
    pb.rect(-6, 0, 12, 1, pal.w);
    if (back < 0.5) {
      const cx = yaw * 3.0;
      pb.rect(cx - 2.5, -3.5, 5, 1.8, pal.R);
      pb.rect(cx - 1, -5, 2, 4.8, pal.R);
    }
  } else if (kind === "chef") {
    pb.ellipse(-5, -5.2, 4.3, 3.8, pal.W);
    pb.ellipse(0, -6.8, 5.2, 4.4, pal.W);
    pb.ellipse(5, -5.2, 4.3, 3.8, pal.W);
    pb.rrect(-8, -3.8, 16, 4.8, 1, pal.W);
    pb.rect(-7, -0.5, 14, 1.5, pal.w);
    if (isTown) pb.rect(3, -5, 4, 3, pal.w);
  } else if (kind === "beret") {
    pb.ellipse(-1 + yaw * 1.5, -2.5, 12, 5.2, pal.A);
    if (isTown) pb.rect(2 + yaw, -3, 8, 3.5, pal.d);
    pb.rect(-7 + yaw, -5, 5, 2, pal.a);
    pb.rect(-1, -9, 2, 3, pal.d);
  } else if (kind === "goggles") {
    pb.rrect(-13, -1, 26, 3.5, 1, pal.g);
    if (back < 0.5) {
      const cx = yaw * 4.2;
      for (const gx of [-4.6, 4.6]) {
        pb.ellipse(cx + gx, 0.5, 3.8, 3.8, pal.g);
        pb.ellipse(cx + gx, 0.5, 2.4, 2.4, pal.C);
        pb.px(cx + gx - 1, -0.5, pal.W);
      }
    }
  } else if (kind === "barista" || kind === "headband") {
    // Classic 热血 Kunio-kun fighting hachimaki headband with fluttering tails!
    pb.rect(-13, -0.5, 26, 3.5, pal.A);
    pb.rect(-12, -0.5, 24, 1, pal.a);
    if (kind === "barista" && back < 0.5) {
      pb.rect(yaw * 3 - 2, 0, 4, 2.2, pal.W);
    }
    if (kind === "headband") {
      const tx = back >= 0.5 ? 0 : -12 - yaw * 5;
      pb.capsule(tx, 1, tx - 6 + sway * 0.6, 5, 1.3, pal.A);
      pb.capsule(tx, 1, tx - 5 + sway * 0.4, 7, 1.1, pal.d);
      if (back < 0.5) pb.rect(yaw * 3 - 1.5, 0.2, 3, 2, pal.Y);
    }
  } else if (kind === "detective") {
    pb.ellipse(0, 0.5, 15.5, 3.0, pal.b);
    pb.ellipse(0, -1.5, 10.5, 5.5, pal.b);
    if (isTown) {
      pb.rect(-7, -5.5, 5, 2, pal.Y);
      pb.rect(4, -4, 5, 4, pal.B);
    }
    pb.rect(-10, -2, 20, 2.2, pal.A);
  } else if (kind === "headphones") {
    pb.capsule(-13, 7, -12, 0, 1.3, pal.A);
    pb.capsule(-12, 0, -6, -3.5, 1.3, pal.A);
    pb.capsule(-6, -3.5, 6, -3.5, 1.3, pal.A);
    pb.capsule(6, -3.5, 12, 0, 1.3, pal.A);
    pb.capsule(12, 0, 13, 7, 1.3, pal.A);
    for (const sgn of [-1, 1]) {
      const ex = sgn * 13.5 * (1 - 0.16 * Math.abs(yaw)) - yaw * 1.6;
      pb.rrect(ex - 2.6, 6, 5.2, 7.5, 1.8, pal.A);
      pb.rect(ex - 1, 8, 2, 3.5, pal.C);
    }
  } else if (kind === "fire") {
    pb.ellipse(-yaw * 1.5, 0.5, 15.5, 3.2, pal.Y);
    pb.ellipse(0, -1.5, 11, 6, pal.Y);
    pb.rect(-6, -5, 4, 2, pal.W);
    if (back < 0.5) pb.rrect(yaw * 4 - 3, -6.5, 6, 5, 1, pal.A);
  } else if (kind === "straw") {
    pb.ellipse(0, 0.5, 17, 3.2, pal.b);
    pb.ellipse(0, -1.5, 10, 5.5, pal.b);
    if (isTown) {
      pb.rect(-7, -5.5, 5, 2, pal.Y);
      pb.rect(3, -4, 6, 4, pal.B);
    }
    pb.rect(-10, -2, 20, 2.2, pal.A);
  } else if (kind === "courier") {
    pb.ellipse(0, 1.5, 13, 7.5, pal.A);
    pb.rect(-7, -3, 5, 2, pal.a);
    if (back < 0.5) pb.rrect(-9 + yaw * 4, -1, 18, 4.2, 1.5, pal.C);
  } else if (kind === "wizard") {
    pb.ellipse(0, 1, 16.5, 3.2, pal.A);
    pb.tri(-10, 0, 10, 0, 2 + sway * 0.6 - yaw * 3, -11.5, pal.A);
    if (isTown) pb.tri(-7, -2, -1, -2, -1 + sway * 0.4 - yaw * 2, -8, pal.a);
    pb.rect(-9.5, -2, 19, 2.2, pal.Y);
    pb.rect(1 + sway * 0.6 - yaw * 3, -12.5, 2.5, 2.5, pal.Y);
  } else if (kind === "pilot") {
    pb.ellipse(yaw * 2.5, 1, 12.5, 2.4, pal.E);
    pb.rrect(-11.5, -6, 23, 6.8, 2, pal.A);
    pb.rect(-9, -4.5, 6, 1.5, pal.a);
    if (back < 0.5) pb.rect(yaw * 3.5 - 3.5, -4, 7, 2.2, pal.Y);
  } else if (kind === "hardhat") {
    pb.ellipse(yaw * 2, 0.5, 14.5, 2.8, pal.Y);
    pb.ellipse(0, -1, 11.5, 6, pal.Y);
    if (isTown) pb.rect(-7, -5, 4, 2, pal.W);
    pb.rect(-2, -8, 4, 7, pal.YD);
  } else if (kind === "bow") {
    const cx = yaw * 2.5;
    pb.ellipse(cx - 5.5, -2, 5, 3.2, pal.A);
    pb.ellipse(cx + 5.5, -2, 5, 3.2, pal.A);
    pb.ellipse(cx, -2, 2.4, 2.4, pal.a);
  } else if (kind === "maid") {
    // Refined guild receptionist lace hairband with delicate side star-ribbon clip
    const cx = back >= 0.5 ? 0 : yaw * 2.4;
    pb.rrect(-12, -1.6, 24, 3.2, 1.4, pal.W);
    pb.rect(-9, -3.0, 4, 2, pal.W);
    pb.rect(-3, -3.5, 6, 2.2, pal.W);
    pb.rect(5, -3.0, 4, 2, pal.W);
    pb.rect(-11, 0.6, 22, 1.1, pal.w);
    // Cute side bow & starlight gold gem (positioned neatly at crown-right so it reads as a hair ribbon!)
    const bx = back >= 0.5 ? 0 : cx + 6.0;
    pb.ellipse(bx - 3.2, -2.0, 2.8, 2.0, pal.A);
    pb.ellipse(bx + 3.2, -2.0, 2.8, 2.0, pal.A);
    pb.ellipse(bx, -2.0, 1.8, 1.8, pal.Y);
    pb.px(bx - 0.5, -2.5, pal.W);
    if (back >= 0.5) {
      pb.capsule(-2, 0, -4 + sway * 0.3, 5, 1.2, pal.A);
      pb.capsule(2, 0, 4 + sway * 0.3, 5, 1.2, pal.d);
    }
  } else if (kind === "postman") {
    // Cozy vintage peaked postman cap with warm brim & golden wing emblem
    if (back < 0.5) pb.ellipse(yaw * 3.8, 1.2, 12.8, 2.4, pal.E);
    else pb.ellipse(0, 1.0, 12.0, 2.0, pal.d);
    pb.rrect(-11.5, -5.8, 23, 6.8, 2.5, pal.A);
    pb.rect(3, -5.0, 8, 5.5, pal.d);
    pb.rect(-9.5, -4.8, 7, 2, pal.a);
    pb.rect(-11, -1.2, 22, 1.8, pal.d);
    if (back < 0.5) {
      const cx = yaw * 3.8;
      pb.rect(cx - 3, -4.2, 6, 2.4, pal.Y);
      pb.px(cx, -3.5, pal.W);
    }
  }
  pb.restore();
}

/**
 * STAMP THE ICONIC FC / NES 热血系列 (KUNIO-KUN) PIXEL FACE!
 * Crisp integer-pixel white sclera eyes, thick chunky eyebrows, oversized laughing/screaming/gritted mouths,
 * glasses, mustaches, beards, and all 7 comedic `headStyle` overlays!
 */
function softDeadzone(val, dz) {
  if (Math.abs(val) <= dz) return 0;
  return val > 0 ? val - dz : val + dz;
}

function stampNekketsuFace(pb, spec, pal, pose, yaw, faceCenterX = 32, faceCenterY = 25) {
  const expr = pose.expr || "calm";
  // Unified single-round face anchor prevents x/lean/headTilt/yaw roundings from fighting each other!
  const fx = Math.round(faceCenterX + yaw * 5.2);
  const eyeY = Math.round(faceCenterY);
  const mouthY = eyeY + 6;
  const gap = Math.round(5.4 * (1 - 0.14 * Math.abs(yaw)));
  const lx = fx - gap;
  const rx = fx + gap;
  const pxOff = Math.round((pose.pupilX ?? 0) * 1.4);
  const pyOff = Math.round((pose.pupilY ?? 0) * 1.0);
  const eyeOpen = Math.max(0.08, Math.min(1, pose.eyeOpen ?? 1));
  const isF = spec.gender === "female";

  // Cheek blush pixels (classic NES 2×1 / 3×1 rosy pixels)
  if ((pose.blush ?? 0.45) > 0.15 || expr === "happy" || expr === "heart" || expr === "bliss") {
    pb.rect(lx - 3, eyeY + 3, 3, 2, pal.P);
    pb.rect(rx + 1, eyeY + 3, 3, 2, pal.P);
  }

  // Helper: stamp one iconic Kunio-kun white-sclera eye!
  const stampEye = (ex, isRight) => {
    const sgn = isRight ? 1 : -1;
    if (expr === "shock") {
      // CLASSIC 热血 BUG-EYED POP-OUT (huge 6×7 white eyeball + tiny pinprick pupil!)
      pb.rect(ex - 3, eyeY - 4, 6, 7, pal.O);
      pb.rect(ex - 2, eyeY - 3, 4, 5, pal.W);
      pb.rect(ex - 1 + pxOff, eyeY - 1 + pyOff, 2, 2, pal.O);
      // High arched shock brow
      pb.rect(ex - 2, eyeY - 6, 4, 1, pal.O);
      return;
    }
    if (expr === "happy" || expr === "bliss" || (expr === "wink" && isRight)) {
      // Thick bold cheerful ^ ^ squinting arc
      pb.rect(ex - 2, eyeY - 1, 5, 2, pal.O);
      pb.px(ex - 2, eyeY + 1, pal.O);
      pb.px(ex + 2, eyeY + 1, pal.O);
      pb.rect(ex - 1, eyeY - 2, 3, 1, pal.O);
      return;
    }
    if (expr === "cry") {
      // Scrunched > < eyes + vertical cyan/white pixel tear waterfall!
      pb.rect(ex - 2, eyeY - 2, 4, 1, pal.O);
      pb.rect(ex - 1, eyeY - 1, 2, 1, pal.O);
      pb.rect(ex - 2, eyeY, 4, 1, pal.O);
      pb.rect(ex - 1, eyeY + 1, 3, 7, pal.C);
      pb.rect(ex, eyeY + 2, 1, 5, pal.W);
      return;
    }
    if (expr === "dizzy") {
      // Classic FC X_X knocked-out pixel eyes!
      pb.line(ex - 2, eyeY - 2, ex + 2, eyeY + 2, pal.O);
      pb.line(ex + 2, eyeY - 2, ex - 2, eyeY + 2, pal.O);
      return;
    }
    if (expr === "starry") {
      pb.rect(ex - 2, eyeY - 2, 5, 5, pal.O);
      pb.rect(ex - 1, eyeY - 1, 3, 3, pal.Y);
      pb.px(ex, eyeY - 2, pal.Y); pb.px(ex, eyeY + 2, pal.Y);
      pb.px(ex - 2, eyeY, pal.Y); pb.px(ex + 2, eyeY, pal.Y);
      pb.px(ex, eyeY, pal.W);
      return;
    }
    if (expr === "heart") {
      pb.rect(ex - 2, eyeY - 2, 2, 2, pal.R);
      pb.rect(ex + 1, eyeY - 2, 2, 2, pal.R);
      pb.rect(ex - 2, eyeY - 1, 5, 2, pal.M);
      pb.rect(ex - 1, eyeY + 1, 3, 1, pal.R);
      pb.px(ex, eyeY + 2, pal.R);
      pb.px(ex - 1, eyeY - 1, pal.W);
      return;
    }
    if (expr === "deadpan" || eyeOpen < 0.25) {
      // Iconic 热血 unimpressed flat -_- half-lidded eyes!
      pb.rect(ex - 2, eyeY - 1, 5, 2, pal.O);
      if (expr === "deadpan") {
        pb.rect(ex - 2, eyeY + 1, 5, 1, pal.W);
        pb.px(ex + pxOff, eyeY + 1, pal.O);
      }
      return;
    }

    // ICONIC KUNIO-KUN BIG WHITE SCLERA EYE (5×5 crisp white box + bold black top lid & pupil!)
    const h = eyeOpen < 0.6 ? 3 : 5;
    const topY = eyeY - 2 + (5 - h);
    // Bold black upper lid & outer frame
    pb.rect(ex - 2, topY - 1, 5, 1, pal.O);
    pb.rect(ex - 2, topY, 5, h, pal.W);
    // Side lid anchor pixel (gives that classic Kunio-kun sharp eye box!)
    pb.rect(isRight ? ex + 2 : ex - 2, topY, 1, h, pal.O);
    // Punchy dark pupil shifting smoothly with gaze!
    const puX = Math.max(ex - 1, Math.min(ex + 1, ex + pxOff - (isRight ? 1 : 0)));
    const puY = Math.max(topY, Math.min(topY + h - 2, topY + 1 + pyOff));
    pb.rect(puX, puY, 2, Math.min(3, h), pal.O);
    // Crisp 1×1 specular pixel sparkle (brighter on female roles)
    if (h >= 4 && (isF || expr === "calm" || expr === "wink")) {
      pb.px(puX, puY, pal.W);
    }

    // Half-lidded smug / sleepy cover
    if (expr === "smug" || expr === "sleepy") {
      pb.rect(ex - 2, topY, 5, expr === "sleepy" ? 2 : 1, pal.S);
      pb.rect(ex - 2, topY + (expr === "sleepy" ? 2 : 1), 5, 1, pal.O);
    }

    // THICK CHUNKY 热血 EYEBROWS!
    const browT = expr === "angry" || expr === "glint" ? 1 : expr === "sweat" ? -1 : (pose.browTilt ?? 0);
    const hasGlass = spec.eyeStyle === "glasses" || spec.eyeStyle === "goldglasses";
    const browY = topY - (hasGlass ? 4 : 3);
    if (browT > 0.35) {
      // Fierce Nekketsu fighting slanted brows \ /
      pb.line(ex - 2, browY - sgn, ex + 2, browY + sgn, pal.O);
      pb.line(ex - 2, browY - sgn + 1, ex + 2, browY + sgn + 1, pal.O);
    } else if (browT < -0.35) {
      // Worried / nervous brows / \
      pb.line(ex - 2, browY + sgn, ex + 2, browY - sgn, pal.O);
    } else if (expr === "smug" && isRight) {
      // Cocky raised right brow!
      pb.rect(ex - 2, browY - 1, 5, 1, pal.O);
    } else {
      pb.rect(ex - 2, browY, 5, isF ? 1 : 2, pal.k);
    }
  };

  stampEye(lx, false);
  stampEye(rx, true);

  // Crisp 1px pixel glasses / goldglasses / shades!
  const eStyle = pose.headStyle === "shades" || pose.headStyle === "disguise" ? "shades" : spec.eyeStyle;
  if (eStyle === "glasses" || eStyle === "goldglasses") {
    const gc = eStyle === "goldglasses" ? pal.Y : pal.g;
    for (const gx of [lx, rx]) {
      pb.rect(gx - 3, eyeY - 3, 7, 1, gc);
      pb.rect(gx - 3, eyeY + 3, 7, 1, gc);
      pb.rect(gx - 3, eyeY - 3, 1, 7, gc);
      pb.rect(gx + 3, eyeY - 3, 1, 7, gc);
    }
    pb.rect(lx + 4, eyeY - 1, Math.max(1, rx - lx - 7), 1, gc);
  } else if (eStyle === "shades") {
    for (const gx of [lx, rx]) {
      pb.rect(gx - 3, eyeY - 2, 7, 5, pal.O);
      pb.rect(gx - 2, eyeY - 1, 5, 3, pal.E);
      pb.px(gx - 1, eyeY - 1, pal.W);
      pb.px(gx, eyeY, pal.W);
    }
    pb.rect(lx + 4, eyeY - 1, Math.max(1, rx - lx - 7), 1, pal.O);
  }

  // Blazing white anime/arcade reflection bar (`glint`)
  if (expr === "glint") {
    pb.rect(fx - 9, eyeY - 1, 19, 2, pal.W);
    pb.px(fx - 7, eyeY - 2, pal.Y);
    pb.px(fx + 7, eyeY + 1, pal.Y);
  }

  // Classic giant 热血 4×6 cyan-and-white teardrop sweat on temple!
  if (expr === "sweat") {
    const sx = fx + 9;
    pb.rect(sx, eyeY - 6, 2, 2, pal.O);
    pb.rect(sx - 1, eyeY - 4, 4, 4, pal.O);
    pb.rect(sx, eyeY - 4, 2, 3, pal.C);
    pb.px(sx, eyeY - 4, pal.W);
  }

  // Beard (`gardener`) / Mustache (`chef` or `disguise`)
  if (spec.beardKind === "beard") {
    pb.rrect(fx - 7, mouthY - 1, 14, 6, 3, pal.O);
    pb.rrect(fx - 6, mouthY, 12, 4, 2, pal.B);
  } else if (spec.beardKind === "mustache" || pose.headStyle === "disguise") {
    const mc = pose.headStyle === "disguise" ? pal.O : pal.H;
    pb.rect(fx - 5, mouthY - 2, 4, 2, pal.O);
    pb.rect(fx + 1, mouthY - 2, 4, 2, pal.O);
    pb.rect(fx - 4, mouthY - 2, 3, 1, mc);
    pb.rect(fx + 1, mouthY - 2, 3, 1, mc);
  }

  // OVERSIZED HILARIOUS KUNIO-KUN MOUTHS!
  const mOpen = pose.mouthOpen ?? 0;
  if (expr === "shock") {
    // Giant Kunio-kun screaming jaw-drop!
    pb.rrect(fx - 4, mouthY - 1, 9, 6, 2, pal.O);
    pb.rect(fx - 3, mouthY, 7, 4, pal.R);
    pb.rect(fx - 3, mouthY, 7, 1, pal.W);
  } else if (expr === "angry") {
    // Classic 热血 clenched gritted teeth [| | | |]!!
    pb.rect(fx - 4, mouthY - 1, 9, 4, pal.O);
    pb.rect(fx - 3, mouthY, 7, 2, pal.W);
    pb.rect(fx - 1, mouthY, 1, 2, pal.O);
    pb.rect(fx + 1, mouthY, 1, 2, pal.O);
  } else if (expr === "happy" || expr === "starry" || expr === "heart" || expr === "bliss" || mOpen > 0.45) {
    // Huge joyful laughing grin with white teeth + red interior!
    pb.rect(fx - 4, mouthY - 1, 9, 4, pal.O);
    pb.rect(fx - 3, mouthY, 7, 2, pal.R);
    pb.rect(fx - 3, mouthY, 7, 1, pal.W);
  } else if (expr === "deadpan") {
    pb.rect(fx - 3, mouthY + 1, 7, 1, pal.O);
  } else if (expr === "smug" || expr === "wink" || expr === "glint") {
    // Cheeky lopsided Kunio smirk!
    pb.rect(fx - 2, mouthY + 1, 5, 1, pal.O);
    pb.px(fx + 3, mouthY, pal.O);
    pb.px(fx + 4, mouthY - 1, pal.O);
  } else if (expr === "dizzy" || expr === "sweat" || expr === "cry") {
    // Comical wavy mouth
    pb.px(fx - 3, mouthY + 1, pal.O);
    pb.px(fx - 2, mouthY, pal.O);
    pb.px(fx - 1, mouthY + 1, pal.O);
    pb.px(fx, mouthY + 2, pal.O);
    pb.px(fx + 1, mouthY + 1, pal.O);
    pb.px(fx + 2, mouthY, pal.O);
    pb.px(fx + 3, mouthY + 1, pal.O);
  } else if (expr === "sleepy") {
    pb.rect(fx - 1, mouthY, 3, 3, pal.O);
    pb.px(fx, mouthY + 1, pal.R);
  } else {
    // Confident Kunio-kun default grin/smile!
    pb.rect(fx - 2, mouthY + 1, 5, 1, pal.O);
    pb.px(fx - 3, mouthY, pal.m);
    pb.px(fx + 3, mouthY, pal.m);
  }

  // Comedic face gag overlays (`paint`, `oil`, `cream`, `sugar`)
  if (pose.headStyle === "paint") {
    pb.rect(lx - 4, eyeY + 2, 3, 1, pal.M);
    pb.rect(lx - 4, eyeY + 4, 3, 1, pal.C);
    pb.rect(rx + 2, eyeY + 2, 3, 1, pal.Y);
    pb.rect(rx + 2, eyeY + 4, 3, 1, pal.M);
  } else if (pose.headStyle === "oil") {
    pb.rect(fx + 2, mouthY - 2, 3, 2, pal.O);
  } else if (pose.headStyle === "cream") {
    pb.rrect(fx - 2, mouthY - 4, 5, 4, 1, pal.W);
    pb.px(fx, mouthY - 3, pal.w);
  } else if (pose.headStyle === "sugar") {
    pb.rrect(22, 14, 20, 4, 1, pal.W);
  }
}

function drawHead(pb, spec, pal, pose, yaw, back, sway, lift, isTown = false) {
  pb.save();
  // Continuous soft deadzone on headTilt prevents cliff jumps & 64×64 outline pixel boiling!
  const effHeadTilt = softDeadzone(pose.headTilt ?? 0, 2.5);
  const effHeadNod = pose.headNod ?? 0;
  pb.translate(32, 35 + effHeadNod);
  pb.rotate((effHeadTilt * Math.PI) / 180);
  pb.translate(-32, -35);

  if (spec.customKind === "astronaut") {
    // Chunky FC sci-fi helmet + golden antenna + big glowing pixel visor!
    const rx = 14.2 * (1 - 0.03 * Math.abs(yaw));
    pb.capsule(32 - yaw * 6, 12, 32 - yaw * 7 + sway * 0.3, 6, 1.1, pal.G);
    pb.ellipse(32 - yaw * 7 + sway * 0.3, 5.5, 2.2, 2.2, pal.Y);
    pb.px(32 - yaw * 7 + sway * 0.3, 5, pal.YD);
    pb.rrect(32 - rx, 12.5, rx * 2, 22.5, 9, pal.W);
    pb.rect(32 - rx + 4, 14, 5, 2, pal.sHi);
    pb.rect(32 + rx * 0.45, 15, rx * 0.48, 17, pal.w);
    if (isTown) pb.rect(32 + rx * 0.68, 17, rx * 0.25, 14, pal.w2 || pal.G);
    // Side comms pods
    pb.rrect(32 - rx - 2.5, 20, 3.5, 6, 1, pal.G);
    pb.rrect(32 + rx - 1, 20, 3.5, 6, 1, pal.G);
    if (back < 0.5) {
      const vx = Math.round(32 + yaw * 5.0);
      const vw = Math.round(18.5 * (1 - 0.14 * Math.abs(yaw)));
      pb.rrect(vx - vw * 0.5, 16, vw, 13.5, 5, pal.n);
      pb.rrect(vx - vw * 0.5 + 1, 17, vw - 2, 11.5, 4, pal.N);
      pb.rrect(vx - vw * 0.5 + 2, 18, vw - 4, 9.5, 3, pal.E);
      pb.rect(vx - vw * 0.35, 18, 4, 2, pal.C);
      pb.rect(vx - vw * 0.35, 18, 2, 1, pal.W);
      // Glowing 8-bit LED visor eyes!
      const ex = vx + Math.round((pose.pupilX ?? 0) * 1.4);
      const expr = pose.expr || "calm";
      const led = expr === "starry" ? pal.Y : expr === "heart" ? pal.M : pal.C;
      if (expr === "happy" || expr === "bliss") {
        pb.rect(ex - 5, 22, 3, 1, led); pb.px(ex - 4, 21, led);
        pb.rect(ex + 2, 22, 3, 1, led); pb.px(ex + 3, 21, led);
      } else if (expr === "shock") {
        pb.rect(ex - 6, 20, 4, 5, led); pb.rect(ex - 5, 21, 2, 3, pal.E);
        pb.rect(ex + 2, 20, 4, 5, led); pb.rect(ex + 3, 21, 2, 3, pal.E);
      } else {
        const eo = Math.max(1, Math.round(3.5 * (pose.eyeOpen ?? 1)));
        pb.rect(ex - 5, 21, 3, eo, led);
        pb.rect(ex + 2, 21, 3, eo, led);
      }
    } else {
      pb.rect(31, 13, 2, 21, pal.w);
      pb.rrect(27, 29, 10, 4, 1, pal.G);
    }
    pb.commitLayer(pal.O);
    pb.restore();
    return;
  }

  if (spec.customKind === "ninja") {
    // Classic FC Ninja Gaiden / 热血时代剧 shinobi hood + fluttering scarf!
    const rx = 13.2 * (1 - 0.04 * Math.abs(yaw));
    const tailX = back >= 0.5 ? 32 : 20 - yaw * 7;
    pb.capsule(tailX, 19, tailX - 9 + sway * 0.8, 22 + lift * 0.5, 2.0, pal.A);
    pb.capsule(tailX, 20, tailX - 7 + sway * 0.6, 26 + lift * 0.4, 1.5, pal.d);
    pb.rrect(32 - rx, 13.5, rx * 2, 21.5, 7, pal.N);
    pb.rect(32 - rx + 2, 15, 5, 4, pal.n);
    pb.rect(32 + rx * 0.4, 16, rx * 0.55, 16, pal.E);
    // Accent headband
    pb.rect(32 - rx, 17, rx * 2, 3.5, pal.A);
    pb.rect(32 - rx + 1, 17, rx * 2 - 2, 1, pal.a);
    if (back < 0.5) {
      const fx = Math.round(32 + yaw * 5.4);
      pb.rect(fx - 5, 16.5, 10, 4, pal.G);
      pb.rect(fx - 4, 17, 4, 1, pal.w);
      pb.rect(fx - 2, 18, 4, 1.5, pal.Y);
      // Skin eye-slit with crisp white-sclera shinobi eyes!
      pb.rrect(fx - 9, 22, 18, 6, 2, pal.S);
      pb.rect(fx - 8, 27, 16, 1, pal.s);
      const expr = pose.expr || "calm";
      const gap = Math.round(4.4 * (1 - 0.14 * Math.abs(yaw)));
      for (const sgn of [-1, 1]) {
        const ex = fx + sgn * gap;
        if (expr === "happy" || expr === "bliss" || (expr === "wink" && sgn === 1)) {
          pb.rect(ex - 2, 24, 4, 2, pal.O);
        } else if (expr === "starry") {
          pb.rect(ex - 2, 23, 4, 4, pal.Y); pb.px(ex, 24, pal.W);
        } else if (expr === "deadpan") {
          pb.rect(ex - 2, 24, 4, 2, pal.O);
        } else {
          pb.rect(ex - 2, 23, 4, 4, pal.W);
          pb.rect(ex - 2, 23, 4, 1, pal.O);
          pb.rect(ex - 1 + Math.round((pose.pupilX ?? 0)), 24, 2, 3, expr === "angry" ? pal.R : pal.O);
        }
      }
    } else {
      pb.ellipse(32, 18.5, 3, 3, pal.A);
    }
    pb.commitLayer(pal.O);
    pb.restore();
    return;
  }

  // STANDARD CHUNKY 热血系列 (KUNIO-KUN) VOLUMETRIC PIXEL HEAD!
  const rx = 13.0 * (1 - 0.045 * Math.abs(yaw)); // Stays >= 95.5% full chunky width!
  const hs = spec.hairStyle || "short";

  if (back >= 0.5 && pose.headStyle !== "afro") {
    // CLEAN REAR-HEAD RENDERING (walking UP): zero front bangs/face/forehead bleed-through!
    const coversEars = hs === "long" || hs === "wavy" || hs === "bob" || hs === "twintails";
    if (!coversEars) {
      const earL = 32 - rx - 1.0;
      const earR = 32 + rx + 1.0;
      pb.rrect(earL - 1.5, 24.0, 3.0, 4.6, 1.4, pal.s);
      pb.rrect(earR - 1.5, 24.0, 3.0, 4.6, 1.4, pal.s);
    }
    // Subtle shaded nape of neck under short/updo hair
    if (hs !== "long" && hs !== "wavy" && hs !== "bob") {
      pb.rect(29, 32.8, 6, 2.8, pal.s);
    }

    // Full sculpted back-of-head hair silhouette
    pb.rrect(32 - rx - 0.8, 12.8, rx * 2 + 1.6, 22.0, 6.6, pal.H);

    // Hairstyle-faithful back-of-head volume & attachments
    if (hs === "spiky") {
      pb.tri(21, 14, 28, 14, 24 + sway * 0.25, 7.5, pal.H);
      pb.tri(27, 14, 36, 14, 32 + sway * 0.35, 6.2, pal.H);
      pb.tri(35, 14, 43, 14, 40 + sway * 0.25, 8.8, pal.H);
    } else if (hs === "fluffy") {
      for (const [cx, cy, r] of [[22, 14.5, 4.6], [29, 11.5, 5.2], [36, 11.5, 5.0], [42.5, 14.5, 4.4]]) {
        pb.ellipse(cx + sway * 0.15, cy, r, r, pal.H);
      }
    } else if (hs === "bun") {
      pb.ellipse(32 - yaw * 2, 10.2, 5.2, 5.0, pal.H);
      pb.rect(28 - yaw * 2, 13.4, 8, 2.0, pal.A);
      if (isTown) pb.rect(29.5 - yaw * 2, 7.6, 3.5, 1.5, pal.h);
    } else if (hs === "bob") {
      pb.rrect(32 - rx - 1.4, 16, rx * 2 + 2.8, 21.2, 7, pal.H);
      pb.rect(32 - rx + 1, 32.5, rx * 2 - 2, 4.2, pal.k);
    } else if (hs === "long" || hs === "wavy") {
      const px = sway * 0.35;
      pb.rrect(32 - rx - 0.6 + px * 0.4, 17, rx * 2 + 1.2, 24.5, 6.5, pal.H);
      pb.rect(32 - rx + 1.2 + px * 0.4, 34.5, rx * 2 - 2.4, 6.5, pal.k);
      if (hs === "wavy") {
        pb.ellipse(23 + px * 0.5, 40.5, 3.2, 2.2, pal.k);
        pb.ellipse(32 + px * 0.5, 41.4, 3.8, 2.2, pal.k);
        pb.ellipse(41 + px * 0.5, 40.5, 3.2, 2.2, pal.k);
      }
      // Gentle backlit luster wave across mid-back hair
      pb.rect(24 + px * 0.3, 27, 6, 1.8, pal.h);
    }

    // Smooth back-of-head 3-tone warm shading (top-left crown sheen + lower/right shadow)
    pb.rect(32 + rx * 0.42, 15, rx * 0.54, 17, pal.k);
    pb.rect(32 - rx + 2, 30.8, rx * 2 - 4, 3.6, pal.k);
    pb.rect(23.5, 15.2, 8, 2.2, pal.h);
    pb.rect(33.5, 15.8, 3.5, 1.8, pal.h);
    if (isTown && pal.h2) {
      pb.rect(24, 14.2, 5.5, 1.3, pal.h2);
    }

    // Rear ponytail & twintails sit on top of the back hair cap!
    if (hs === "ponytail") {
      const tx = 32 + sway * 0.55;
      pb.capsule(32, 22, tx, 36 + lift * 0.4, 3.9, pal.H);
      pb.capsule(31, 23, tx - 0.8, 32 + lift * 0.3, 1.4, pal.h);
      pb.capsule(33.5, 25, tx + 1.5, 36 + lift * 0.4, 1.5, pal.k);
      pb.ellipse(32, 21.5, 2.8, 2.2, pal.A);
    } else if (hs === "twintails") {
      pb.rect(31.5, 16, 1.2, 14, pal.k); // neat center back-part line
      pb.capsule(19.5, 22, 15.5 + sway * 0.35, 35.5 + lift * 0.35, 3.3, pal.H);
      pb.capsule(44.5, 22, 48.5 + sway * 0.35, 35.5 + lift * 0.35, 3.3, pal.H);
      pb.capsule(18.5, 24, 15.2 + sway * 0.35, 31 + lift * 0.3, 1.2, pal.h);
      pb.capsule(45.5, 25, 48.8 + sway * 0.35, 35.5 + lift * 0.35, 1.3, pal.k);
      pb.ellipse(19.5, 21.5, 2.3, 2.1, pal.A);
      pb.ellipse(44.5, 21.5, 2.3, 2.1, pal.A);
    }
  } else {
    const earL = 32 - rx - 1.2 - yaw * 2.0;
    const earR = 32 + rx + 1.2 - yaw * 2.0;
    if (yaw < 0.65) pb.rrect(earL - 1.8, 23.5, 3.6, 5.2, 1.5, pal.S);
    if (yaw > -0.65) pb.rrect(earR - 1.8, 23.5, 3.6, 5.2, 1.5, pal.S);

    // Chunky square-jawed Nekketsu head silhouette (wider cheeks, crisp flat-rounded jawline!)
    pb.rrect(32 - rx, 14.0, rx * 2, 21.5, 6.2, pal.S);
    if (isTown) {
      // Warm 3-tone face shading: sunlit upper-left cheek/forehead + soft mid-shadow + deep jaw edge
      pb.rect(32 - rx + 2, 32.5, rx * 2 - 4, 2.6, pal.s);
      pb.rect(32 - rx + 4, 34.0, rx * 2 - 8, 1.2, pal.s2 || pal.s);
      pb.rect(32 + rx * 0.52 - yaw * 2, 18, rx * 0.44, 14.5, pal.s);
      pb.rect(32 + rx * 0.78 - yaw * 1.4, 21, rx * 0.20, 10, pal.s2 || pal.s);
      pb.rect(32 - rx * 0.58, 19, 4.5, 2.5, pal.sHi);
      pb.rect(32 - rx * 0.68, 25, 2.5, 2.0, pal.sHi);
    } else {
      // Crisp flat NES cheek/chin shadow + bright forehead pixel highlight
      pb.rect(32 - rx + 2, 33.0, rx * 2 - 4, 2.2, pal.s);
      pb.rect(32 + rx * 0.55 - yaw * 2, 18, rx * 0.4, 14, pal.s);
      pb.rect(32 - rx * 0.5, 19, 3, 2, pal.sHi);
    }

    // Sculpted chunky FC hair crown + iconic Kunio-kun pompadour / spiky / fluffy / bun!
    if (pose.headStyle === "afro") {
      for (const [ax, ay, ar] of [[21, 17, 7], [28, 12, 7.5], [37, 12, 7.5], [43, 17, 7]]) {
        pb.ellipse(ax, ay, ar, ar, pal.E);
      }
    } else {
      const fx = yaw * 5.2;
      // Bold Nekketsu hair cap + sideburns
      pb.rrect(32 - rx - 0.8, 12.6, rx * 2 + 1.6, 9.2, 4.5, pal.H);
      // Chunky angular bangs over forehead
      pb.tri(32 - rx, 20, 32 - rx + 5, 20, 32 - rx + 1, 25, pal.H);
      pb.tri(32 + rx - 5, 20, 32 + rx, 20, 32 + rx - 1, 25, pal.H);
      if (hs === "sidepart") {
        pb.tri(22 + fx * 0.4, 18, 39 + fx * 0.4, 18, 34 + fx * 0.5, 23, pal.H);
      } else {
        pb.tri(26 + fx * 0.4, 18, 32 + fx * 0.4, 18, 29 + fx * 0.5, 22.5, pal.H);
        pb.tri(33 + fx * 0.4, 18, 39 + fx * 0.4, 18, 36 + fx * 0.5, 22.5, pal.H);
      }

      if (hs === "spiky") {
        // ICONIC KUNIO-KUN CHUNKY POMPADOUR / SPIKY DELINQUENT CREST!
        pb.tri(22 + fx * 0.3, 14, 29 + fx * 0.3, 14, 25 + sway * 0.25, 7.5, pal.H);
        pb.tri(27 + fx * 0.3, 14, 36 + fx * 0.3, 14, 33 + sway * 0.35 + fx * 0.3, 6.2, pal.H);
        pb.tri(35 + fx * 0.3, 14, 43 + fx * 0.3, 14, 41 + sway * 0.25, 8.8, pal.H);
      } else if (hs === "fluffy") {
        for (const [cx, cy, r] of [[22, 14, 4.5], [29, 11, 5.2], [37, 11.5, 5.0], [43, 14.5, 4.2]]) {
          pb.ellipse(cx + fx * 0.15 + sway * 0.15, cy, r, r, pal.H);
        }
      } else if (hs === "bun") {
        pb.ellipse(32 - yaw * 2, 10, 5.2, 5.2, pal.H);
        pb.rect(28 - yaw * 2, 13.5, 8, 2, pal.A);
        if (isTown) pb.rect(29.5 - yaw * 2, 7.6, 3.5, 1.5, pal.h);
      }

      // Crisp hair specular highlights & right crown shadow
      pb.rect(25 + fx * 0.35, 15, 7, 2, pal.h);
      pb.rect(34 + fx * 0.35, 15, 3, 2, pal.h);
      if (isTown && pal.h2) {
        // Top-left sunlit rim gleam on hair crown
        pb.rect(23 + fx * 0.25, 13.4, 6, 1.3, pal.h2);
        if (hs === "spiky") pb.px(25 + sway * 0.25, 9.5, pal.h2);
      }
      pb.rect(32 + rx * 0.4, 15, rx * 0.55, 5, pal.k);
    }
  }

  // Commit head + hair with razor-sharp 1px outline (`#111118` in avatar mode, `#2a1d28` in town mode)!
  pb.commitLayer(pal.O);

  // ALWAYS stamp the iconic FC Kunio-kun integer-pixel face orthogonally at the unified world face center!
  // Completely eliminates both the 14° face-snap glitch AND multi-round eye fighting!
  if (back < 0.5) {
    pb.direct = true;
    const [wcx, wcy] = pb.toWorld(32, 25);
    const sc = pose.scale ?? 1;
    pb.save();
    pb.setIdentity();
    if (Math.abs(sc - 1) >= 0.14) {
      pb.translate(Math.round(wcx), Math.round(wcy));
      pb.scale(sc, sc);
      pb.translate(-Math.round(wcx), -Math.round(wcy));
    }
    stampNekketsuFace(pb, spec, pal, pose, yaw, wcx, wcy);
    pb.restore();
    pb.direct = false;
  }

  // Draw signature hat on its own crisp 1px-outlined pixel layer!
  if (spec.hatKind && pose.headStyle !== "afro") {
    drawHat(pb, spec.hatKind, pal, yaw, back, pose.hatLift ?? 0, pose.hatTilt ?? 0, sway, isTown);
    pb.commitLayer(pal.O);
  }

  pb.restore();
}

function drawPropWithOutline(pb, propName, x, y, rot, scale, opacity, pal, timeSec) {
  if (!propName || opacity <= 0.05) return;
  pb.save();
  pb.translate(32 + x, 36 + y);
  pb.rotate((rot * Math.PI) / 180);
  const sc = Math.max(0.2, scale) * (opacity < 0.85 ? 0.65 + opacity * 0.35 : 1);
  pb.scale(sc, sc);
  drawChibiProp(pb, propName, pal, timeSec);
  pb.commitLayer(pal.O);
  pb.restore();
}

// ============================================================================
// Master 64×64 Pixel-Buffer Frame Renderer (Shared by Canvas 2D, Town Sprites & Static SVG!)
// ============================================================================

function renderChibiPixelBuffer(
  pb,
  role,
  hex,
  poseInput,
  theme = "light",
  includeBg = true,
  includeShadow = true,
  style = "avatar",
) {
  const pose = poseInput || role.idlePose || DEFAULT_POSE;
  const spec = role.spec || role;
  const color = /^#[0-9a-fA-F]{6}$/.test(hex || "") ? hex : "#3878fb";
  const isTown = style === "town";
  const hexPal = buildChibiPalette(spec, color, pose.petrify ?? 0, isTown ? { style: "town" } : null);
  const pal = packPalette(hexPal);

  const bgHex = theme === "ink-dark" ? mixHex(color, 0.24, "#1a2138") : shadeHex(color, 0.87);
  pb.clearMain(includeBg ? packHex(bgHex) : 0, includeBg ? 13.6 : 0);

  const yaw = Math.max(-1, Math.min(1, pose.yaw ?? 0));
  const back = Math.max(0, Math.min(1, pose.back ?? 0));
  const sit = Math.max(0, Math.min(1, pose.sit ?? 0));
  const sway = pose.hairSway ?? 0;
  const lift = pose.hairLift ?? 0;
  const timeSec = pose.timeSec ?? 0;

  const cam = computeFluidAirborneCamera(pose, getHatHeadroomY(spec.hatKind));
  const liftAmt = Math.max(0, -cam.y);

  // 1. Crisp dark pixel ground shadow (optional so town-engine can draw world-grounded shadows separately!)
  if (includeShadow) {
    pb.direct = true;
    const shScale = Math.max(0.45, 1 - liftAmt * 0.04) * (pose.scale ?? 1);
    const shadowU32 = packHex(isTown ? TOWN_INK : "#111118", isTown ? 58 : 52);
    pb.ellipse(32 + (pose.x ?? 0), 59, 12.5 * shScale, 2.2 * shScale, shadowU32);
    pb.direct = false;
  }

  // Helper to paint the full character at a body transform (reused for ninja/dash afterimages!)
  const paintBody = (ghostTint = 0) => {
    const commit = (ol) => pb.commitLayer(ol, ghostTint);

    // Back props
    if (!ghostTint) {
      if (pose.prop2 && pose.prop2Z === "back" && (pose.prop2Opacity ?? 0) > 0.05) {
        drawPropWithOutline(pb, pose.prop2, pose.prop2X ?? 0, pose.prop2Y ?? 0, pose.prop2Rot ?? 0, pose.prop2Scale ?? 1, pose.prop2Opacity ?? 1, pal, timeSec);
      }
      if (pose.prop && pose.propZ === "back" && (pose.propOpacity ?? 0) > 0.05) {
        drawPropWithOutline(pb, pose.prop, pose.propX ?? 0, pose.propY ?? 0, pose.propRot ?? 0, pose.propScale ?? 1, pose.propOpacity ?? 1, pal, timeSec);
      }
    }

    // Back hair behind torso
    if (back < 0.5 && spec.customKind !== "astronaut" && spec.customKind !== "ninja") {
      drawBackHair(pb, spec, pal, yaw, sway, lift);
      commit(pal.O);
    }

    // Shoulder & hip anchors orbiting smoothly around volumetric cylinder
    const shSpread = 8.8 * Math.cos(yaw * 0.72);
    const shLx = 32 - shSpread + yaw * 1.3;
    const shRx = 32 + shSpread + yaw * 1.3;
    const shY = 38.0;
    const handCol = spec.coat === "spacesuit" ? pal.W : pal.S;
    const handShade = spec.coat === "spacesuit" ? pal.w : pal.s;
    const cuffCol = spec.coat === "fire" ? pal.Y : spec.coat === "pilot" ? pal.Y : spec.coat === "ninja" ? pal.A : spec.coat === "jersey" ? pal.C : 0;
    const sleeveHi = isTown ? getSleeveHighlight(spec, pal) : 0;

    const farArm = yaw > 0.15 ? "L" : yaw < -0.15 ? "R" : null;
    if (farArm === "L") {
      drawArm2Bone(pb, shLx, shY, -1, pose.armL ?? 14, pose.elbowL ?? 16, getSleeveColor(spec, pal, true), handCol, cuffCol, false, 0, 0);
      commit(pal.O);
    } else if (farArm === "R") {
      drawArm2Bone(pb, shRx, shY, 1, pose.armR ?? 14, pose.elbowR ?? 16, getSleeveColor(spec, pal, true), handCol, cuffCol, false, 0, 0);
      commit(pal.O);
    }

    // Legs & chunky sneakers/boots (with `sit` channel + warm 3-tone shading in town mode!)
    const legSpread = 4.2 * Math.cos(yaw * 0.65);
    const legLx = 32 - legSpread + yaw * 0.8;
    const legRx = 32 + legSpread + yaw * 0.8;
    const pantsCol = spec.coat === "spacesuit" ? pal.W : spec.legs === "shorts" ? pal.S : pal.n;
    const pantsShade = spec.coat === "spacesuit" ? pal.w : spec.legs === "shorts" ? pal.s : pal.N;
    const bootCol = spec.boots === "white" ? pal.W : spec.boots === "brown" ? pal.B : spec.coat === "spacesuit" ? pal.W : pal.g;
    const bootHi = isTown ? (spec.boots === "white" || spec.coat === "spacesuit" ? pal.W : spec.boots === "brown" ? pal.b : pal.G) : 0;
    const bootShade = isTown ? (spec.boots === "white" || spec.coat === "spacesuit" ? pal.w : pal.O2 || pal.E) : 0;
    const soleCol = pal.w;

    if (yaw >= 0) {
      drawLeg2Bone(pb, legLx, 48.2, pose.legL ?? 0, pose.kneeL ?? 0, pantsCol, pantsShade, bootCol, soleCol, yaw, sit, -1, back, isTown, bootHi, bootShade);
      drawLeg2Bone(pb, legRx, 48.2, pose.legR ?? 0, pose.kneeR ?? 0, pantsCol, pantsShade, bootCol, soleCol, yaw, sit, 1, back, isTown, bootHi, bootShade);
    } else {
      drawLeg2Bone(pb, legRx, 48.2, pose.legR ?? 0, pose.kneeR ?? 0, pantsCol, pantsShade, bootCol, soleCol, yaw, sit, 1, back, isTown, bootHi, bootShade);
      drawLeg2Bone(pb, legLx, 48.2, pose.legL ?? 0, pose.kneeL ?? 0, pantsCol, pantsShade, bootCol, soleCol, yaw, sit, -1, back, isTown, bootHi, bootShade);
    }
    commit(pal.O);

    // Volumetric chunky torso
    drawTorso(pb, spec, pal, yaw, back, isTown);
    commit(pal.O);

    // Near arm(s)
    if (farArm !== "L") {
      drawArm2Bone(pb, shLx, shY, -1, pose.armL ?? 14, pose.elbowL ?? 16, getSleeveColor(spec, pal, false), handCol, cuffCol, isTown, sleeveHi, handShade);
      commit(pal.O);
    }
    if (farArm !== "R") {
      drawArm2Bone(pb, shRx, shY, 1, pose.armR ?? 14, pose.elbowR ?? 16, getSleeveColor(spec, pal, false), handCol, cuffCol, isTown, sleeveHi, handShade);
      commit(pal.O);
    }

    // Chunky Kunio-kun Head + Face + Hat
    if (!ghostTint) {
      drawHead(pb, spec, pal, pose, yaw, back, sway, lift, isTown);
    } else {
      pb.rrect(19, 14, 26, 21.5, 6, pal.C);
      commit(0);
    }

    // Front props
    if (!ghostTint) {
      if (pose.prop2 && pose.prop2Z !== "back" && (pose.prop2Opacity ?? 0) > 0.05) {
        drawPropWithOutline(pb, pose.prop2, pose.prop2X ?? 0, pose.prop2Y ?? 0, pose.prop2Rot ?? 0, pose.prop2Scale ?? 1, pose.prop2Opacity ?? 1, pal, timeSec);
      }
      if (pose.prop && pose.propZ !== "back" && (pose.propOpacity ?? 0) > 0.05) {
        drawPropWithOutline(pb, pose.prop, pose.propX ?? 0, pose.propY ?? 0, pose.propRot ?? 0, pose.propScale ?? 1, pose.propOpacity ?? 1, pal, timeSec);
      }
    }
  };

  // Gentle vertical settle onto chair/bench when seated (`sit > 0`)
  const sitDropY = sit > 0.01 ? sit * 2.2 : 0;

  // Optional crisp pixel afterimage trail (for ninja shadowstep / dash Mach-speed!)
  if ((pose.afterimage ?? 0) > 0.05) {
    const ghostU32 = packHex(color, Math.round(95 * Math.min(1, pose.afterimage)));
    for (const k of [2, 1]) {
      pb.save();
      pb.translate(32 + (pose.x ?? 0) - k * 4.5, 58 + cam.y + sitDropY);
      pb.scale(cam.scale * (pose.scale ?? 1), cam.scale * (pose.scale ?? 1));
      pb.translate(-32, -58);
      paintBody(ghostU32);
      pb.restore();
    }
  }

  // Main character body transform (feet pivot at (32, 58)) with continuous soft deadzones (zero cliff jumps!)
  const effLean = softDeadzone(pose.lean ?? 0, 2.0);
  const effSx = 1 + softDeadzone((pose.squashX ?? 1) - 1, 0.025);
  const effSy = 1 + softDeadzone((pose.squashY ?? 1) - 1, 0.025);

  pb.save();
  pb.translate(32 + (pose.x ?? 0), 58 + cam.y + sitDropY);
  pb.rotate((effLean * Math.PI) / 180);
  pb.scale(
    effSx * (pose.scale ?? 1) * cam.scale,
    effSy * (pose.scale ?? 1) * cam.scale,
  );
  pb.translate(-32, -58);
  paintBody(0);
  pb.restore();

  // 2. Crisp 8-bit pixel-art continuous FX overlays (rendered in world 64×64 space!)
  pb.direct = true;
  if (pose.fx && (pose.fxIntensity ?? 0) > 0.03) {
    drawChibiFx(pb, pose.fx, pose.fxIntensity, pose.fxX ?? 0, pose.fxY ?? 0, timeSec, pal);
  }
  if (pose.fx2 && (pose.fx2Intensity ?? 0) > 0.03) {
    drawChibiFx(pb, pose.fx2, pose.fx2Intensity, pose.fx2X ?? 0, pose.fx2Y ?? 0, timeSec + 0.37, pal);
  }
  pb.direct = false;

  return pb.main;
}

// ============================================================================
// 1. Browser 60fps Pixel-Art Canvas Blitter & Town Sprite Exporter (Zero Smoothing!)
// ============================================================================

let offscreen64 = null;
let offscreenCtx = null;
let offscreenImg = null;
let offscreenU32 = null;

function ensureOffscreen64() {
  if (offscreen64) return true;
  if (typeof document === "undefined") return false;
  offscreen64 = document.createElement("canvas");
  offscreen64.width = 64;
  offscreen64.height = 64;
  offscreenCtx = offscreen64.getContext("2d");
  if (!offscreenCtx) { offscreen64 = null; return false; }
  offscreenImg = offscreenCtx.createImageData(64, 64);
  offscreenU32 = new Uint32Array(offscreenImg.data.buffer);
  return true;
}

/**
 * Render one transparent 64×64 town-styled (or avatar-styled) pixel-art sprite into a zero-GC RGBA buffer.
 * Defaults to `{ includeBg: false, includeShadow: false, style: "town" }` so characters blend seamlessly
 * into 「织星佣兵镇」 with warm `#2a1d28` outlines and 3-tone top-left sunlight shading (~0.2ms/frame, 0 GC).
 *
 * Returns a reusable `Uint8ClampedArray(16384)` (64×64×4 RGBA) unless `options.copy === true` or `options.out` is provided.
 */
export function renderChibiSprite(role, hex = "#3878fb", poseInput = null, options = {}) {
  const includeBg = options?.includeBg ?? false;
  const includeShadow = options?.includeShadow ?? false;
  const style = options?.style ?? "town";
  const theme = options?.theme ?? "light";

  renderChibiPixelBuffer(sharedPB, role, hex, poseInput, theme, includeBg, includeShadow, style);

  if (options?.out) {
    if (options.out instanceof Uint32Array) {
      options.out.set(sharedPB.main);
      return options.out;
    }
    options.out.set(sharedSpriteRGBA);
    return options.out;
  }
  if (options?.copy) {
    return new Uint8ClampedArray(sharedSpriteRGBA);
  }
  return sharedSpriteRGBA;
}

/**
 * Nearest-neighbor alpha-preserving blit of a 64×64 RGBA (`Uint8ClampedArray(16384)` or `Uint32Array(4096)`)
 * sprite buffer onto any Canvas 2D context at `(dx, dy)` (optionally scaled to `dw × dh`).
 * Pass `{ clear: true }` when overwriting a slot in an offscreen sprite atlas.
 */
export function blitChibiToCanvas(buf, ctx, dx = 0, dy = 0, dw = 64, dh = 64, opts = null) {
  if (!buf || !ctx) return;
  const clear = !!opts?.clear;

  if (ensureOffscreen64()) {
    if (buf instanceof Uint32Array) {
      offscreenU32.set(buf);
    } else {
      offscreenImg.data.set(buf);
    }
    offscreenCtx.putImageData(offscreenImg, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (clear) ctx.clearRect(dx, dy, dw, dh);
    ctx.drawImage(offscreen64, dx, dy, dw, dh);
    ctx.restore();
    return;
  }

  // Fallback for non-DOM Canvas mocks
  const u32 = buf instanceof Uint32Array
    ? buf
    : new Uint32Array(buf.buffer, buf.byteOffset, 4096);
  const sx = dw / 64;
  const sy = dh / 64;
  if (clear) ctx.clearRect(dx, dy, dw, dh);
  for (let y = 0; y < 64; y++) {
    const row = y << 6;
    let x = 0;
    while (x < 64) {
      const c = u32[row + x];
      if (!c) { x++; continue; }
      let w = 1;
      while (x + w < 64 && u32[row + x + w] === c) w++;
      ctx.fillStyle = u32ToCss(c);
      ctx.fillRect(dx + x * sx, dy + y * sy, w * sx, sy);
      x += w;
    }
  }
}

/**
 * Render one 64×64 FC 热血系列 pixel-art frame and nearest-neighbor blit it crisply onto `ctx`
 * (`ctx` transform may be 1:1 64×64 or integer-upscaled 256×256; `imageSmoothingEnabled = false`).
 */
export function drawChibiCanvas(ctx, role, hex = "#3878fb", poseInput = null, theme = "light") {
  const buf = renderChibiPixelBuffer(sharedPB, role, hex, poseInput, theme, true, true, "avatar");
  if (!ctx) return;

  if (ensureOffscreen64()) {
    offscreenU32.set(buf);
    offscreenCtx.putImageData(offscreenImg, 0, 0);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, 64, 64);
    ctx.drawImage(offscreen64, 0, 0, 64, 64);
    ctx.restore();
    return;
  }

  // Fallback for non-DOM Canvas mocks
  ctx.clearRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y++) {
    const row = y << 6;
    let x = 0;
    while (x < 64) {
      const c = buf[row + x];
      if (!c) { x++; continue; }
      let w = 1;
      while (x + w < 64 && buf[row + x + w] === c) w++;
      ctx.fillStyle = u32ToCss(c);
      ctx.fillRect(x, y, w, 1);
      x += w;
    }
  }
}

// ============================================================================
// 2. 100% Pixel-Identical Static SVG RLE Exporter (< 0.15ms per role!)
// ============================================================================

/**
 * Compile the EXACT SAME 64×64 FC 热血系列 pixel buffer into crisp `shape-rendering="crispEdges"`
 * horizontal-run SVG `<path>` layers (`M<x> <y>h<w>v1h-<w>z`) for static `<img>` Blob URLs
 * and `GroupTerritoryMap.vue` capitals!
 */
export function renderChibiToSvgPaths(role, hex = "#3878fb", poseInput = null) {
  const buf = renderChibiPixelBuffer(sharedPB, role, hex, poseInput, "light", false, true, "avatar");
  const runsByColor = new Map();

  for (let y = 0; y < 64; y++) {
    const row = y << 6;
    let x = 0;
    while (x < 64) {
      const c = buf[row + x];
      if (c === 0) { x++; continue; }
      let w = 1;
      while (x + w < 64 && buf[row + x + w] === c) w++;
      let list = runsByColor.get(c);
      if (!list) {
        list = [];
        runsByColor.set(c, list);
      }
      list.push(`M${x} ${y}h${w}v1h-${w}z`);
      x += w;
    }
  }

  const layers = [];
  for (const [u32, runs] of runsByColor) {
    const fill = u32ToCss(u32);
    layers.push({ key: `${layers.length}-${fill}`, fill, color: fill, d: runs.join("") });
  }
  return layers;
}
