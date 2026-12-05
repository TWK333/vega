#!/usr/bin/env node
// 「织星佣兵镇 (Vega Mercenary Town)」 — Reproducible High-Detail Stardew/Kairosoft Pixel-Art Atlas Builder
// Generates:
//   - web/public/town/town-atlas.png  (1px extruded tiles + hero buildings + props + 8 trophies)
//   - web/public/town/town-atlas.json (TownAtlasManifest)
// Optional QA preview:
//   node scripts/build-town-atlas.mjs --preview <abs-path.png> [--scale 2] [--show-trophies]

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { TOWN_MAP, TOWN_PALETTE, TROPHY_ICON_IDS } from "../shared/town-map.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const OUT_DIR = path.join(ROOT, "web", "public", "town");
const ATLAS_PNG = path.join(OUT_DIR, "town-atlas.png");
const ATLAS_JSON = path.join(OUT_DIR, "town-atlas.json");

const P = TOWN_PALETTE;
const TILE = 16;
const EXTRUDE = 1;

// 4×4 Bayer ordered dithering matrix (normalized 0..15)
const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

// Deterministic integer hash
function hash2(x, y, seed = 0) {
  let n = ((x * 374761393) ^ (y * 668265263) ^ (seed * 1442695041)) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

const hexCache = new Map();
function parseHex(hex, alpha = 255) {
  const key = `${hex}:${alpha}`;
  let c = hexCache.get(key);
  if (c) return c;
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const n = parseInt(clean, 16);
  c = [(n >> 16) & 255, (n >> 8) & 255, n & 255, alpha];
  hexCache.set(key, c);
  return c;
}

// ============================================================================
// Crisp RGBA PixelBuffer with Authentic Pixel-Art Primitives
// ============================================================================
class PixelBuffer {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.data = new Uint8Array(w * h * 4);
  }

  clone() {
    const b = new PixelBuffer(this.w, this.h);
    b.data.set(this.data);
    return b;
  }

  getPixel(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return [0, 0, 0, 0];
    const i = (y * this.w + x) * 4;
    return [this.data[i], this.data[i + 1], this.data[i + 2], this.data[i + 3]];
  }

  isOpaque(x, y) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return false;
    return this.data[(y * this.w + x) * 4 + 3] >= 200;
  }

  set(x, y, hex, alpha = 255) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h || !hex) return;
    const [r, g, b, a] = typeof hex === "string" ? parseHex(hex, alpha) : hex;
    const i = (iy * this.w + ix) * 4;
    if (a >= 255) {
      this.data[i] = r;
      this.data[i + 1] = g;
      this.data[i + 2] = b;
      this.data[i + 3] = 255;
    } else if (a > 0) {
      const sa = a / 255;
      const da = this.data[i + 3] / 255;
      const outA = sa + da * (1 - sa);
      if (outA > 0) {
        this.data[i] = Math.round((r * sa + this.data[i] * da * (1 - sa)) / outA);
        this.data[i + 1] = Math.round((g * sa + this.data[i + 1] * da * (1 - sa)) / outA);
        this.data[i + 2] = Math.round((b * sa + this.data[i + 2] * da * (1 - sa)) / outA);
        this.data[i + 3] = Math.round(outA * 255);
      }
    }
  }

  clear(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.w || iy >= this.h) return;
    const i = (iy * this.w + ix) * 4;
    this.data[i] = 0;
    this.data[i + 1] = 0;
    this.data[i + 2] = 0;
    this.data[i + 3] = 0;
  }

  rect(x, y, w, h, hex, alpha = 255) {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        this.set(x + dx, y + dy, hex, alpha);
      }
    }
  }

  rectDither(x, y, w, h, hexA, hexB, ratio = 0.5) {
    const thresh = Math.round(ratio * 16);
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const px = x + dx;
        const py = y + dy;
        const b = BAYER4[((py % 4) + 4) % 4][((px % 4) + 4) % 4];
        this.set(px, py, b < thresh ? hexB : hexA);
      }
    }
  }

  strokeRect(x, y, w, h, hex, alpha = 255) {
    for (let dx = 0; dx < w; dx++) {
      this.set(x + dx, y, hex, alpha);
      this.set(x + dx, y + h - 1, hex, alpha);
    }
    for (let dy = 0; dy < h; dy++) {
      this.set(x, y + dy, hex, alpha);
      this.set(x + w - 1, y + dy, hex, alpha);
    }
  }

  roundRect(x, y, w, h, hex, alpha = 255) {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const isCorner =
          (dx === 0 || dx === w - 1) && (dy === 0 || dy === h - 1);
        if (!isCorner) this.set(x + dx, y + dy, hex, alpha);
      }
    }
  }

  ellipse(cx, cy, rx, ry, hex, alpha = 255) {
    const x0 = Math.floor(cx - rx - 1);
    const x1 = Math.ceil(cx + rx + 1);
    const y0 = Math.floor(cy - ry - 1);
    const y1 = Math.ceil(cy + ry + 1);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1.0) this.set(x, y, hex, alpha);
      }
    }
  }

  line(x0, y0, x1, y1, hex, alpha = 255) {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = -Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;
    while (true) {
      this.set(ix0, iy0, hex, alpha);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ix0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  blit(src, dx, dy, sx = 0, sy = 0, sw = src.w, sh = src.h) {
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const px = sx + x;
        const py = sy + y;
        if (px < 0 || py < 0 || px >= src.w || py >= src.h) continue;
        const si = (py * src.w + px) * 4;
        const a = src.data[si + 3];
        if (a === 0) continue;
        this.set(dx + x, dy + y, [src.data[si], src.data[si + 1], src.data[si + 2], a]);
      }
    }
  }

  // Draw crisp 1px unified warm deep plum-brown (#2a1d28) outline around opaque silhouette
  applyOutline(outlineHex = P.outline, corners = false) {
    const snap = new Uint8Array(this.w * this.h);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.data[(y * this.w + x) * 4 + 3] >= 220) {
          snap[y * this.w + x] = 1;
        }
      }
    }
    const dirs = corners
      ? [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1]]
      : [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (snap[y * this.w + x]) continue;
        let touches = false;
        for (const [ox, oy] of dirs) {
          const nx = x + ox;
          const ny = y + oy;
          if (nx >= 0 && ny >= 0 && nx < this.w && ny < this.h && snap[ny * this.w + nx]) {
            touches = true;
            break;
          }
        }
        if (touches) this.set(x, y, outlineHex, 255);
      }
    }
  }

  // Draw ASCII pixel matrix using palette mapping
  drawPattern(ox, oy, rows, map) {
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === "." || ch === " ") continue;
        const val = map[ch];
        if (val) this.set(ox + x, oy + y, val);
      }
    }
  }

  // Soft warm ambient contact shadow placed UNDER existing opaque pixels
  addGroundShadow(cx, cy, rx, ry, alpha = 68) {
    const shadowCol = parseHex(P.outline, alpha);
    for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) {
      for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++) {
        if (x < 0 || y < 0 || x >= this.w || y >= this.h) continue;
        if (this.data[(y * this.w + x) * 4 + 3] > 20) continue;
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        const d = nx * nx + ny * ny;
        if (d <= 1.0) {
          const a = d < 0.55 ? alpha : Math.round(alpha * 0.58);
          this.set(x, y, [shadowCol[0], shadowCol[1], shadowCol[2], a]);
        }
      }
    }
  }
}

// ============================================================================
// Shared Architectural & Surface Pixel Helpers (Stardew / Kairosoft Quality!)
// ============================================================================

/** Draw lush scalloped pixel roof shingles with ridge crest, eaves overhang & sunlit top-left shading */
function drawShingleRoof(buf, x0, y0, w, h, colors, opts = {}) {
  const { hi, base, shade, dark } = colors;
  const pitch = opts.pitch ?? 10; // slant narrowing on top edge
  const shingleW = opts.shingleW ?? 6;
  const shingleH = opts.shingleH ?? 4;

  for (let row = 0; row < h; row++) {
    const t = row / Math.max(1, h - 1);
    const inset = Math.round((1 - t) * pitch);
    const lx = x0 + inset;
    const rx = x0 + w - 1 - inset;
    const py = y0 + row;
    const bandIdx = Math.floor(row / shingleH);
    const inBand = row % shingleH;

    for (let px = lx; px <= rx; px++) {
      const stagger = (bandIdx % 2) * Math.floor(shingleW / 2);
      const localX = (((px - x0) + stagger) % shingleW + shingleW) % shingleW;
      const isRightSide = px > x0 + w * 0.62;
      const isBottomEave = row >= h - 2;

      let col = base;
      if (row === 0 || row === 1) {
        // Sunlit roof ridge cap
        col = row === 0 ? hi : base;
      } else if (isBottomEave) {
        col = row === h - 1 ? dark : shade;
      } else if (inBand === shingleH - 1) {
        // Scalloped curved shadow bottom of each shingle
        col = localX === 0 || localX === shingleW - 1 ? base : dark;
      } else if (inBand === 0) {
        // Sunlit top rim of shingle
        col = isRightSide ? base : hi;
        if (localX === 0) col = shade;
      } else {
        // Mid shingle body with subtle sunlight gradient left-to-right
        if (localX === 0) {
          col = shade;
        } else if (inBand === 1 && !isRightSide && localX <= 2) {
          col = hi;
        } else if (isRightSide && inBand >= 2) {
          col = shade;
        } else {
          col = base;
        }
      }
      buf.set(px, py, col);
    }
    // Roof edge border
    buf.set(lx, py, P.outline);
    buf.set(rx, py, P.outline);
  }
  // Top ridge crest beam with cream/brass accent
  const ridgeLx = x0 + pitch;
  const ridgeRx = x0 + w - 1 - pitch;
  for (let px = ridgeLx; px <= ridgeRx; px++) {
    buf.set(px, y0 - 1, P.outline);
    buf.set(px, y0, (px - ridgeLx) % 4 === 0 ? P.creamHi : hi);
    buf.set(px, y0 + 1, shade);
  }
  // Scalloped bottom eave trim + deep shadow edge
  for (let px = x0; px < x0 + w; px++) {
    const dip = px % 4 === 1 || px % 4 === 2 ? 1 : 0;
    buf.set(px, y0 + h - 1, dark);
    buf.set(px, y0 + h + dip - 1, P.outline);
  }
}

/** Draw cream stucco wall with subtle plaster grain, half-timber beams & rounded fieldstone foundation */
function drawTimberWall(buf, x0, y0, w, h, opts = {}) {
  const wallHi = opts.wallHi ?? P.creamHi;
  const wallBase = opts.wallBase ?? P.cream;
  const wallShade = opts.wallShade ?? P.creamShade;
  const beamCol = opts.beamCol ?? P.woodDark;
  const beamHi = opts.beamHi ?? P.woodMid;
  const stoneH = opts.stoneH ?? 8;

  // Main stucco wall with top eaves cast shadow & subtle warm plaster variation
  for (let dy = 0; dy < h - stoneH; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const px = x0 + dx;
      const py = y0 + dy;
      let col = wallBase;
      if (dy < 3) {
        col = dy === 0 ? P.shadowWarm : wallShade;
      } else if (dx < 3) {
        col = wallHi;
      } else if (dx > w - 5) {
        col = wallShade;
      } else {
        const n = hash2(px, py, 33);
        if (n < 0.14) col = wallHi;
        else if (n > 0.86) col = wallShade;
      }
      buf.set(px, py, col);
    }
  }

  // Rounded fieldstone wainscot foundation
  const fy0 = y0 + h - stoneH;
  buf.rect(x0, fy0, w, stoneH, P.stoneDark);
  for (let row = 0; row < 2; row++) {
    const ry = fy0 + 1 + row * 4;
    const step = 6;
    const off = row * 3;
    for (let bx = -off; bx < w; bx += step) {
      const sx = x0 + Math.max(1, bx);
      const sw = Math.min(step - 1, x0 + w - 1 - sx);
      if (sw < 2) continue;
      const shadePick = hash2(sx, ry, 41) > 0.5 ? P.stone : P.stoneMid;
      buf.roundRect(sx, ry, sw, 3, shadePick);
      buf.set(sx + 1, ry, P.stoneHi);
      if (hash2(sx, ry, 99) > 0.78) buf.set(sx, ry + 2, P.moss);
    }
  }
  // Horizontal timber sill separating plaster & stone
  buf.rect(x0, fy0 - 1, w, 2, beamCol);
  buf.rect(x0 + 1, fy0 - 1, w - 2, 1, beamHi);

  // Vertical corner posts & half-timber framing
  buf.rect(x0, y0, 3, h, beamCol);
  buf.rect(x0 + 1, y0 + 2, 1, h - 4, beamHi);
  buf.rect(x0 + w - 3, y0, 3, h, beamCol);
  buf.rect(x0 + w - 2, y0 + 2, 1, h - 4, P.woodDeep);

  if (opts.beams) {
    for (const bx of opts.beams) {
      buf.rect(x0 + bx, y0, 2, h - stoneH, beamCol);
      buf.set(x0 + bx, y0 + 3, beamHi);
    }
  }
  if (opts.midBeamY) {
    buf.rect(x0, y0 + opts.midBeamY, w, 2, beamCol);
    buf.rect(x0 + 2, y0 + opts.midBeamY, w - 4, 1, beamHi);
  }

  // Side & bottom crisp warm outline
  for (let dy = 0; dy < h; dy++) {
    buf.set(x0 - 1, y0 + dy, P.outline);
    buf.set(x0 + w, y0 + dy, P.outline);
  }
  for (let dx = -1; dx <= w; dx++) {
    buf.set(x0 + dx, y0 + h, P.outline);
  }
}

/** Draw warm glowing multi-pane casement window with timber frame, shutters & blooming flowerbox */
function drawCozyWindow(buf, x, y, w, h, opts = {}) {
  const glow1 = opts.cyan ? P.waterFoam : P.glowCore;
  const glow2 = opts.cyan ? P.crystalGlow : P.glowWarm;
  const glow3 = opts.cyan ? P.water : P.glowAmber;
  const shutterCol = opts.shutter ?? P.roofSage;
  const shutterDark = opts.shutterDark ?? P.foliageDark;

  // Outer timber frame
  buf.rect(x - 1, y - 1, w + 2, h + 2, P.outline);
  buf.rect(x, y, w, h, P.woodDark);

  // Warm radial glowing interior panes
  const iw = w - 2;
  const ih = h - 2;
  const cx = x + 1 + iw / 2;
  const cy = y + 1 + ih / 2;
  for (let dy = 0; dy < ih; dy++) {
    for (let dx = 0; dx < iw; dx++) {
      const dist = Math.hypot((dx - iw / 2) / (iw * 0.6), (dy - ih / 2) / (ih * 0.6));
      const col = dist < 0.48 ? glow1 : dist < 0.85 ? glow2 : glow3;
      buf.set(x + 1 + dx, y + 1 + dy, col);
    }
  }
  // Tiny curtain or upper glass glint
  buf.set(x + 2, y + 2, P.creamHi);
  // Crisp cross mullions
  const mx = x + Math.floor(w / 2);
  const my = y + Math.floor(h / 2);
  buf.rect(mx, y, 1, h, P.woodDark);
  buf.rect(x, my, w, 1, P.woodDark);

  // Open side shutters
  if (opts.shutters !== false) {
    buf.rect(x - 4, y, 3, h, shutterCol);
    buf.rect(x - 4, y, 1, h, P.outline);
    buf.rect(x - 2, y + 1, 1, h - 2, shutterDark);
    buf.rect(x + w + 1, y, 3, h, shutterCol);
    buf.rect(x + w + 3, y, 1, h, P.outline);
    buf.rect(x + w + 1, y + 1, 1, h - 2, shutterDark);
    for (let sy = y + 2; sy < y + h - 1; sy += 3) {
      buf.set(x - 3, sy, shutterDark);
      buf.set(x + w + 2, sy, shutterDark);
    }
  }

  // Sill + blooming flowerbox underneath
  buf.rect(x - 2, y + h, w + 4, 2, P.wood);
  buf.rect(x - 2, y + h + 2, w + 4, 1, P.outline);
  if (opts.flowers !== false) {
    const fCol = opts.flowerColor ?? P.petalRed;
    const fCol2 = opts.flowerColor2 ?? P.flowerGold;
    buf.rect(x - 1, y + h + 1, w + 2, 3, P.woodMid);
    buf.strokeRect(x - 2, y + h + 1, w + 4, 4, P.outline);
    for (let fx = x - 1; fx <= x + w; fx++) {
      buf.set(fx, y + h, fx % 2 === 0 ? P.grassHi : P.grassMid);
      if (fx % 3 === 0) buf.set(fx, y + h - 1, fCol);
      else if (fx % 3 === 2) buf.set(fx, y + h - 1, fCol2);
    }
  }
}

/** Draw arched heavy honey-oak door with vertical planks, iron strap hinges, brass handle & stone step */
function drawArchedDoor(buf, x, y, w, h, opts = {}) {
  const doubleDoor = opts.double ?? false;
  // Stone arch frame
  for (let dy = -2; dy < h; dy++) {
    for (let dx = -2; dx < w + 2; dx++) {
      if (dy < 2 && (dx < -1 || dx >= w + 1)) continue;
      if (dy === -2 && (dx < 0 || dx >= w)) continue;
      const isBorder =
        dy === -2 || dx === -2 || dx === w + 1 ||
        (dy === -1 && (dx === -1 || dx === w));
      buf.set(x + dx, y + dy, isBorder ? P.outline : (dx < w / 2 ? P.stoneHi : P.stone));
    }
  }
  // Oak door planks
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      if (dy === 0 && (dx === 0 || dx === w - 1)) continue;
      let col = P.woodMid;
      if (dx % 4 === 0) col = P.woodDark;
      else if (dx % 4 === 1 && dy > 2) col = P.wood;
      if (dy < 3) col = P.woodDeep;
      buf.set(x + dx, y + dy, col);
    }
  }
  // Center seam for double door
  if (doubleDoor) {
    const mid = x + Math.floor(w / 2);
    buf.rect(mid, y + 1, 1, h - 1, P.outline);
    // Twin brass handles
    buf.set(mid - 2, y + Math.floor(h * 0.56), P.brassHi);
    buf.set(mid + 2, y + Math.floor(h * 0.56), P.brassHi);
  } else {
    buf.set(x + w - 3, y + Math.floor(h * 0.56), P.brassHi);
    buf.set(x + w - 3, y + Math.floor(h * 0.56) + 1, P.brassDark);
  }
  // Iron strap hinges
  buf.rect(x + 1, y + 5, 4, 1, P.iron);
  buf.rect(x + 1, y + h - 5, 4, 1, P.iron);
  if (doubleDoor) {
    buf.rect(x + w - 5, y + 5, 4, 1, P.iron);
    buf.rect(x + w - 5, y + h - 5, 4, 1, P.iron);
  }
  // Optional glowing fanlight transom window
  if (opts.transom) {
    buf.rect(x + 3, y + 2, w - 6, 3, P.glowWarm);
    buf.rect(x + 4, y + 3, w - 8, 1, P.glowCore);
  }
  // Sunlit stone welcome step
  buf.rect(x - 3, y + h, w + 6, 3, P.stoneHi);
  buf.rect(x - 3, y + h + 2, w + 6, 1, P.stoneMid);
  buf.strokeRect(x - 4, y + h, w + 8, 4, P.outline);
}

/** Draw brick/stone chimney with mortar lines and gentle cozy cap */
function drawChimney(buf, x, y, w, h, stoneStyle = false) {
  const c1 = stoneStyle ? P.stone : P.roofRed;
  const c2 = stoneStyle ? P.stoneMid : P.roofRedShade;
  const mortar = stoneStyle ? P.stoneDark : P.creamShade;
  buf.rect(x, y, w, h, P.outline);
  for (let dy = 1; dy < h - 1; dy++) {
    for (let dx = 1; dx < w - 1; dx++) {
      const isMortarH = dy % 3 === 0;
      const isMortarV = ((dx + (Math.floor(dy / 3) % 2) * 2) % 4) === 0;
      buf.set(x + dx, y + dy, isMortarH || isMortarV ? mortar : (dx < w / 2 ? c1 : c2));
    }
  }
  // Chimney crown lip
  buf.rect(x - 1, y, w + 2, 3, P.outline);
  buf.rect(x, y + 1, w, 1, stoneStyle ? P.stoneHi : P.cream);
  // Subtle dark flue interior
  buf.rect(x + 2, y, w - 4, 1, P.inkDark);
}

// ============================================================================
// 1. 16×16 Terrain Tiles (Hand-Crafted Stardew Warm Lushness)
// ============================================================================
function buildTerrainTiles() {
  const tiles = {};

  // Lush meadow grass variants (4 organic sunlit variants + clover + wildflowers + moss)
  const makeGrass = (seed, mode) => {
    const b = new PixelBuffer(TILE, TILE);
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const n = hash2(x, y, seed);
        const n2 = hash2(Math.floor(x / 2), Math.floor(y / 2), seed + 50);
        let col = P.grass;
        if (mode === "moss") {
          col = n2 < 0.45 ? P.grassMid : n < 0.25 ? P.grassShade : P.grass;
        } else {
          if (n2 < 0.26 && BAYER4[y & 3][x & 3] < 6) col = P.grassHi;
          else if (n2 > 0.74 && BAYER4[y & 3][x & 3] < 6) col = P.grassMid;
          else if (n < 0.08) col = P.grassHi;
          else if (n > 0.92) col = P.grassMid;
        }
        b.set(x, y, col);
      }
    }
    // Hand-placed crisp grass blade tufts (3-pixel V-shaped blades!)
    const tufts =
      mode === "moss"
        ? [[3, 4], [10, 9], [6, 13]]
        : seed === 10
        ? [[3, 5], [11, 11]]
        : seed === 11
        ? [[8, 3], [2, 12], [13, 8]]
        : seed === 12
        ? [[5, 8], [12, 3]]
        : [[4, 11], [10, 5], [13, 13]];
    for (const [tx, ty] of tufts) {
      b.set(tx, ty, P.grassShade);
      b.set(tx - 1, ty - 1, P.grassHi);
      b.set(tx + 1, ty - 1, P.grassMid);
      b.set(tx, ty - 1, P.grassHi);
    }

    if (mode === "clover") {
      for (const [cx, cy] of [[4, 5], [11, 10], [6, 12]]) {
        b.set(cx, cy, P.grassShade);
        b.set(cx - 1, cy, P.grassHi);
        b.set(cx + 1, cy, P.grassHi);
        b.set(cx, cy - 1, P.grassHi);
        b.set(cx, cy + 1, P.grassMid);
      }
    } else if (mode === "flower_y") {
      for (const [fx, fy, c] of [[4, 5, P.flowerGold], [11, 11, P.creamHi], [12, 4, P.flowerGold]]) {
        b.set(fx, fy + 1, P.grassShade);
        b.set(fx - 1, fy, c);
        b.set(fx + 1, fy, c);
        b.set(fx, fy - 1, c);
        b.set(fx, fy, c === P.creamHi ? P.flowerGold : P.creamHi);
      }
    } else if (mode === "flower_p") {
      for (const [fx, fy, c] of [[5, 6, P.sakura], [11, 10, P.flowerSky], [3, 12, P.sakuraHi]]) {
        b.set(fx, fy + 1, P.grassShade);
        b.set(fx, fy, c);
        b.set(fx + 1, fy, c === P.sakura ? P.sakuraHi : c);
        b.set(fx, fy - 1, P.creamHi);
      }
    }
    return b;
  };

  tiles.grass_0 = makeGrass(10, "plain");
  tiles.grass_1 = makeGrass(11, "plain");
  tiles.grass_2 = makeGrass(12, "plain");
  tiles.grass_3 = makeGrass(13, "plain");
  tiles.grass_clover = makeGrass(14, "clover");
  tiles.grass_flower_y = makeGrass(15, "flower_y");
  tiles.grass_flower_p = makeGrass(16, "flower_p");
  tiles.grass_moss = makeGrass(17, "moss");

  // Warm Stardew cobblestone roads (3 seamless sunlit variants with soft warm mortar & moss)
  const makeCobble = (variant) => {
    const b = new PixelBuffer(TILE, TILE);
    b.rect(0, 0, TILE, TILE, P.stoneMid); // warm soft mortar base
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        if ((x + y) % 3 === 0) b.set(x, y, P.stoneDark, 140);
      }
    }
    const stones =
      variant === 0
        ? [
            [1, 1, 6, 4, P.stone, P.stoneHi],
            [8, 1, 7, 4, P.creamShade, P.cream],
            [0, 6, 4, 4, P.stone, P.stoneHi],
            [5, 6, 6, 4, P.creamShade, P.cream],
            [12, 6, 4, 4, P.stone, P.stoneHi],
            [1, 11, 7, 4, P.creamShade, P.cream],
            [9, 11, 6, 4, P.stone, P.stoneHi],
          ]
        : variant === 1
        ? [
            [1, 1, 8, 4, P.creamShade, P.cream],
            [10, 1, 5, 4, P.stone, P.stoneHi],
            [1, 6, 5, 4, P.stone, P.stoneHi],
            [7, 6, 8, 4, P.creamShade, P.cream],
            [0, 11, 6, 4, P.stone, P.stoneHi],
            [7, 11, 8, 4, P.creamShade, P.cream],
          ]
        : [
            [1, 1, 5, 5, P.stone, P.stoneHi],
            [7, 1, 8, 4, P.creamShade, P.cream],
            [1, 7, 6, 4, P.creamShade, P.cream],
            [8, 6, 7, 5, P.stone, P.stoneHi],
            [1, 12, 8, 3, P.stone, P.stoneHi],
            [10, 12, 5, 3, P.creamShade, P.cream],
          ];
    for (const [sx, sy, sw, sh, face, hi] of stones) {
      b.roundRect(sx, sy, sw, sh, face);
      // Top-left sunlit bevel
      for (let x = sx + 1; x < sx + sw - 1; x++) b.set(x, sy, hi);
      b.set(sx, sy + 1, hi);
      // Soft bottom-right bevel
      for (let x = sx + 1; x < sx + sw - 1; x++) b.set(x, sy + sh - 1, P.stoneMid);
    }
    // Occasional tiny cozy moss tuft in mortar corner
    if (variant === 1) {
      b.set(9, 5, P.moss);
      b.set(10, 5, P.grassMid);
    } else if (variant === 2) {
      b.set(6, 11, P.moss);
      b.set(7, 11, P.grassHi);
    }
    return b;
  };
  tiles.cobble_0 = makeCobble(0);
  tiles.cobble_1 = makeCobble(1);
  tiles.cobble_2 = makeCobble(2);

  // Bright grand Central Plaza flagstones
  const makePlaza = (alt) => {
    const b = new PixelBuffer(TILE, TILE);
    b.rect(0, 0, TILE, TILE, P.stone);
    const face = alt ? P.stoneHi : P.cream;
    const hi = alt ? P.cream : P.creamHi;
    const sh = alt ? P.stone : P.creamShade;
    // 2×2 neat beveled sandstone slabs
    for (const [sx, sy] of [[0, 0], [8, 0], [0, 8], [8, 8]]) {
      b.rect(sx + 1, sy + 1, 7, 7, face);
      for (let i = 1; i < 7; i++) {
        b.set(sx + i, sy + 1, hi);
        b.set(sx + 1, sy + i, hi);
        b.set(sx + i, sy + 7, sh);
        b.set(sx + 7, sy + i, sh);
      }
      b.set(sx + 2, sy + 2, P.creamHi);
    }
    return b;
  };
  tiles.plaza_0 = makePlaza(false);
  tiles.plaza_1 = makePlaza(true);

  // Delicate Plaza Mosaic inlay overlay (refined carved warm-gold sandstone medallion!)
  {
    const b = new PixelBuffer(TILE, TILE);
    b.strokeRect(2, 2, 12, 12, P.stoneMid, 95);
    b.set(7, 7, P.brassHi, 210);
    b.set(8, 7, P.brassHi, 210);
    b.set(7, 8, P.brassHi, 210);
    b.set(8, 8, P.brassHi, 210);
    b.set(7, 5, P.brassDark, 130);
    b.set(8, 5, P.brassDark, 130);
    b.set(7, 10, P.brassDark, 130);
    b.set(8, 10, P.brassDark, 130);
    b.set(5, 7, P.brassDark, 130);
    b.set(5, 8, P.brassDark, 130);
    b.set(10, 7, P.brassDark, 130);
    b.set(10, 8, P.brassDark, 130);
    b.set(3, 3, P.brassDark, 110);
    b.set(12, 3, P.brassDark, 110);
    b.set(3, 12, P.brassDark, 110);
    b.set(12, 12, P.brassDark, 110);
    tiles.plaza_mosaic = b;
  }

  // Warm honey-oak wooden deck planks (Cafe Terrace & Airship Dock)
  const makeWoodDeck = (alt) => {
    const b = new PixelBuffer(TILE, TILE);
    for (let p = 0; p < 4; p++) {
      const py = p * 4;
      b.rect(0, py, TILE, 3, p % 2 === (alt ? 1 : 0) ? P.wood : P.woodHi);
      b.rect(0, py, TILE, 1, P.woodHi);
      b.rect(0, py + 2, TILE, 1, P.woodMid);
      b.rect(0, py + 3, TILE, 1, P.woodDark);
      const seam = ((p * 7 + (alt ? 4 : 9)) % 12) + 2;
      b.rect(seam, py, 1, 3, P.woodDark);
      b.set(seam - 2, py + 1, P.woodDeep); // iron nail head
      b.set(seam + 2, py + 1, P.woodDeep);
    }
    return b;
  };
  tiles.wood_deck_0 = makeWoodDeck(false);
  tiles.wood_deck_1 = makeWoodDeck(true);

  // Honey-wood balustrade & deck edge trims (frames Outdoor Cafe & Airship Pier cleanly!)
  {
    const b = new PixelBuffer(TILE, TILE);
    b.rect(0, 0, TILE, 3, P.woodDark);
    b.rect(0, 0, TILE, 1, P.woodHi);
    b.rect(0, 3, TILE, 1, P.outline);
    b.rect(0, 4, TILE, 1, P.outline, 55);
    for (const px of [1, 8, 14]) {
      b.rect(px, 0, 2, 4, P.woodMid);
      b.set(px, 0, P.creamHi);
    }
    tiles.wood_deck_trim_n = b;
  }
  {
    const b = new PixelBuffer(TILE, TILE);
    b.rect(0, 12, TILE, 3, P.woodDark);
    b.rect(0, 12, TILE, 1, P.woodHi);
    b.rect(0, 15, TILE, 1, P.outline);
    for (const px of [1, 8, 14]) {
      b.rect(px, 11, 2, 4, P.woodMid);
      b.set(px, 11, P.woodHi);
    }
    tiles.wood_deck_trim_s = b;
  }

  // Serene Starlight Cove floating emerald lily pads + tiny pink lotus blossom
  {
    const b = new PixelBuffer(TILE, TILE);
    // Large notched lily pad
    b.ellipse(6, 7, 4, 3, P.outline);
    b.ellipse(6, 7, 3, 2, P.grassMid);
    b.set(5, 6, P.grassHi);
    b.set(6, 6, P.grassHi);
    b.clear(9, 7);
    b.set(8, 7, P.waterMid);
    // Tiny blooming lotus flower on pad
    b.set(5, 6, P.sakura);
    b.set(6, 5, P.sakuraHi);
    b.set(7, 6, P.sakura);
    b.set(6, 6, P.flowerGold);
    // Small companion lily pad
    b.ellipse(12, 11, 3, 2, P.outline);
    b.ellipse(12, 11, 2, 1, P.grass);
    b.set(11, 10, P.grassHi);
    tiles.water_lily = b;
  }

  // Rich garden soil
  {
    const b = new PixelBuffer(TILE, TILE);
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const n = hash2(x, y, 77);
        b.set(x, y, n < 0.25 ? P.soilHi : n > 0.78 ? P.soilDark : P.soil);
      }
    }
    tiles.garden_soil = b;
  }

  // Natural mossy sanctuary flagstones around Starfall Summon Altar (blends organically with meadow!)
  {
    const b = new PixelBuffer(TILE, TILE);
    b.rect(0, 0, TILE, TILE, P.grass);
    for (const [sx, sy, sw, sh, face, hi] of [
      [1, 1, 7, 6, P.stoneHi, P.cream],
      [9, 1, 6, 7, P.stone, P.stoneHi],
      [1, 8, 6, 7, P.stone, P.stoneHi],
      [8, 9, 7, 6, P.stoneHi, P.cream],
    ]) {
      b.roundRect(sx, sy, sw, sh, face);
      for (let x = sx + 1; x < sx + sw - 1; x++) b.set(x, sy, hi);
      for (let x = sx + 1; x < sx + sw - 1; x++) b.set(x, sy + sh - 1, P.stoneMid);
    }
    b.set(8, 7, P.moss);
    b.set(7, 8, P.grassHi);
    b.set(4, 4, P.crystalGlow, 100);
    b.set(11, 11, P.crystalGlow, 100);
    tiles.altar_stone = b;
  }

  // Static fallback water
  {
    const b = new PixelBuffer(TILE, TILE);
    b.rect(0, 0, TILE, TILE, P.water);
    b.rect(2, 4, 5, 1, P.waterHi);
    b.rect(9, 11, 5, 1, P.waterHi);
    tiles.water_deep = b;
  }

  // Organic grass-over-cobble edge overlays (N/S/W/E)
  const makeGrassEdge = (dir) => {
    const b = new PixelBuffer(TILE, TILE);
    const depths = [3, 4, 3, 2, 3, 5, 4, 3, 2, 4, 4, 3, 2, 3, 4, 3];
    for (let i = 0; i < TILE; i++) {
      const d = depths[i];
      for (let k = 0; k < d; k++) {
        const col = k === d - 1 ? P.grassShade : k === 0 ? P.grass : k === 1 ? P.grassHi : P.grassMid;
        if (dir === "n") {
          b.set(i, k, col);
          if (k === d - 1) b.set(i, k + 1, P.outline, 55);
        } else if (dir === "s") {
          b.set(i, TILE - 1 - k, col);
          if (k === d - 1) b.set(i, TILE - 2 - k, P.outline, 40);
        } else if (dir === "w") {
          b.set(k, i, col);
          if (k === d - 1) b.set(k + 1, i, P.outline, 48);
        } else {
          b.set(TILE - 1 - k, i, col);
          if (k === d - 1) b.set(TILE - 2 - k, i, P.outline, 48);
        }
      }
    }
    return b;
  };
  tiles.edge_grass_n = makeGrassEdge("n");
  tiles.edge_grass_s = makeGrassEdge("s");
  tiles.edge_grass_w = makeGrassEdge("w");
  tiles.edge_grass_e = makeGrassEdge("e");

  // Blooming Flowerbed Overlays
  const makeFlowerbed = (colA, colB) => {
    const b = new PixelBuffer(TILE, TILE);
    // Low stone border curb
    b.strokeRect(1, 2, 14, 12, P.stoneDark);
    b.strokeRect(1, 2, 14, 11, P.stoneHi);
    b.rect(2, 3, 12, 9, P.foliageDark);
    for (let y = 3; y < 12; y++) {
      for (let x = 2; x < 14; x++) {
        const n = hash2(x, y, 81);
        b.set(x, y, n < 0.35 ? P.grassHi : n < 0.72 ? P.grassMid : P.grassShade);
      }
    }
    const blooms = [[4, 5, colA], [8, 4, colB], [11, 6, colA], [5, 9, colB], [10, 9, colA], [7, 7, colA]];
    for (const [fx, fy, c] of blooms) {
      b.set(fx, fy, P.creamHi);
      b.set(fx - 1, fy, c);
      b.set(fx + 1, fy, c);
      b.set(fx, fy - 1, c);
      b.set(fx, fy + 1, c);
    }
    return b;
  };
  tiles.flowerbed_red = makeFlowerbed(P.petalRed, P.sakuraHi);
  tiles.flowerbed_gold = makeFlowerbed(P.flowerGold, P.flowerSky);

  // Garden stepping stones
  {
    const b = new PixelBuffer(TILE, TILE);
    for (const [sx, sy, sw, sh] of [[2, 3, 6, 4], [9, 9, 5, 4], [3, 11, 4, 3]]) {
      b.roundRect(sx, sy + 1, sw, sh, P.outline, 70);
      b.roundRect(sx, sy, sw, sh, P.stone);
      b.rect(sx + 1, sy, sw - 2, 1, P.stoneHi);
    }
    tiles.stepping_stones = b;
  }

  // Scattered fallen sakura petals
  {
    const b = new PixelBuffer(TILE, TILE);
    for (const [px, py, c] of [
      [3, 4, P.sakuraHi], [4, 4, P.sakura], [11, 3, P.sakura],
      [7, 9, P.sakuraHi], [13, 11, P.sakura], [12, 12, P.sakuraShade],
      [4, 13, P.sakura], [9, 14, P.sakuraHi],
    ]) {
      b.set(px, py, c);
    }
    tiles.fallen_petals = b;
  }

  // Wooden cottage split-rail fence (horizontal)
  {
    const b = new PixelBuffer(TILE, TILE);
    // Cast shadow
    b.rect(0, 13, 16, 2, P.outline, 55);
    // Two horizontal rails
    b.rect(0, 5, 16, 3, P.wood);
    b.rect(0, 5, 16, 1, P.woodHi);
    b.rect(0, 7, 16, 1, P.woodDark);
    b.rect(0, 10, 16, 2, P.woodMid);
    b.rect(0, 10, 16, 1, P.wood);
    // Two vertical fence posts
    for (const px of [1, 11]) {
      b.rect(px, 2, 4, 12, P.woodMid);
      b.rect(px + 1, 2, 2, 11, P.woodHi);
      b.rect(px + 3, 3, 1, 10, P.woodDark);
      b.strokeRect(px, 2, 4, 12, P.outline);
    }
    tiles.fence_h = b;
  }

  // Lush boxwood garden hedge with tiny blossoms
  {
    const b = new PixelBuffer(TILE, TILE);
    b.rect(0, 13, 16, 3, P.outline, 65);
    b.rect(0, 3, 16, 11, P.grassShade);
    b.rect(0, 2, 16, 6, P.grassMid);
    for (let x = 0; x < 16; x++) {
      const bump = (x % 4 === 1 || x % 4 === 2) ? 1 : 0;
      b.set(x, 2 - bump, P.outline);
      b.set(x, 3 - bump, P.grassHi);
      b.set(x, 4 - bump, P.grass);
      if (x % 3 === 0) b.set(x, 6, P.grassHi);
      if (x % 5 === 2) b.set(x, 9, P.foliageDark);
    }
    // Tiny pink & gold hedge blossoms
    b.set(4, 5, P.sakuraHi);
    b.set(11, 4, P.flowerGold);
    b.set(8, 7, P.sakura);
    b.rect(0, 13, 16, 1, P.outline);
    tiles.hedge_h = b;
  }

  // Animated 4-frame serene Stardew turquoise cove water (calm horizontal ripples + glints!)
  const animatedTiles = {};
  const makeWaterFrames = (edge) => {
    const frames = [];
    for (let f = 0; f < 4; f++) {
      const b = new PixelBuffer(TILE, TILE);
      // Calm serene turquoise base with subtle horizontal depth undulation (ZERO diagonal stripes!)
      for (let y = 0; y < TILE; y++) {
        for (let x = 0; x < TILE; x++) {
          const gentle =
            Math.sin(((x + f * 4) / 16) * Math.PI * 2) * 0.45 +
            Math.cos((y / 8) * Math.PI * 2 + (f * Math.PI) / 2) * 0.55;
          let col = P.water;
          if (gentle < -0.58) col = P.waterMid;
          else if (gentle > 0.72 && (y === 3 || y === 11)) col = P.waterHi;
          b.set(x, y, col);
        }
      }
      // Delicate Stardew horizontal sunlit shimmer crescents drifting smoothly right
      const shift = f * 4;
      const glints = [
        [2, 3, 4],
        [10, 7, 3],
        [5, 11, 5],
        [12, 14, 3],
      ];
      for (const [gx, gy, len] of glints) {
        for (let k = 0; k < len; k++) {
          const wx = (gx + shift + k) % TILE;
          const wy = gy + (k === 1 || k === 2 ? 0 : 1) * 0;
          b.set(wx, wy, k === 1 ? P.waterFoam : P.waterHi);
        }
      }
      if (edge === "n" || edge === "ne") {
        // Lush rounded grassy shore bank + earthen cliff edge + soft lapping foam!
        const bank = [4, 5, 5, 4, 4, 5, 6, 5, 4, 4, 5, 5, 4, 3, 4, 4];
        for (let x = 0; x < TILE; x++) {
          const d = bank[x];
          for (let y = 0; y < d; y++) {
            let col = P.grass;
            if (y === 0) col = P.grassHi;
            else if (y === d - 2) col = P.grassShade;
            else if (y === d - 1) col = P.soil;
            b.set(x, y, col);
          }
          // Warm dark waterline + animated lapping foam crest
          b.set(x, d, P.waterMid);
          const foamY = d + 1 + (((x >> 2) + f) % 2 === 0 ? 0 : 1);
          if (x % 3 !== 2) b.set(x, foamY, P.waterFoam, 215);
        }
      }
      if (edge === "e" || edge === "ne") {
        const bank = [4, 4, 5, 5, 4, 4, 5, 6, 5, 4, 4, 5, 5, 4, 4, 5];
        for (let y = 0; y < TILE; y++) {
          const d = bank[y];
          for (let k = 0; k < d; k++) {
            const x = TILE - 1 - k;
            let col = P.grass;
            if (k === 0) col = P.grassHi;
            else if (k === d - 2) col = P.grassShade;
            else if (k === d - 1) col = P.soil;
            b.set(x, y, col);
          }
          b.set(TILE - 1 - d, y, P.waterMid);
          const foamX = TILE - 2 - d - (((y >> 2) + f) % 2 === 0 ? 0 : 1);
          if (y % 3 !== 2) b.set(foamX, y, P.waterFoam, 215);
        }
      }
      frames.push(b);
    }
    return frames;
  };

  animatedTiles.water_cove = { frames: makeWaterFrames("none"), fps: 3 };
  animatedTiles.water_edge_n = { frames: makeWaterFrames("n"), fps: 3 };
  animatedTiles.water_edge_e = { frames: makeWaterFrames("e"), fps: 3 };
  animatedTiles.water_edge_ne = { frames: makeWaterFrames("ne"), fps: 3 };

  return { tiles, animatedTiles };
}

// ============================================================================
// 2. Hero Landmark Buildings (Bespoke Kairosoft / Stardew Masterpieces)
// ============================================================================
function buildHeroBuildings() {
  const sprites = {};

  // --- 2.1 GUILD HALL (织星公会大厅, 112×80) ---
  {
    const b = new PixelBuffer(112, 80);
    // Warm cream half-timbered main hall body
    drawTimberWall(b, 8, 41, 96, 33, {
      beams: [28, 44, 66, 82],
      midBeamY: 14,
      stoneH: 9,
    });
    // Twin chimneys behind roof
    drawChimney(b, 16, 5, 11, 22, false);
    drawChimney(b, 85, 5, 11, 22, false);
    // Grand wide terracotta shingled roof
    drawShingleRoof(b, 4, 12, 104, 30, {
      hi: P.roofRedHi,
      base: P.roofRed,
      shade: P.roofRedShade,
      dark: P.roofRedDark,
    }, { pitch: 12, shingleW: 6, shingleH: 4 });

    // Central pointed Guild Clock & Vega Star Gable Dormer!
    for (let dy = 0; dy < 24; dy++) {
      const half = Math.min(17, Math.floor(dy * 0.9) + 2);
      const cx = 56;
      // Cream timber triangle interior
      for (let px = cx - half + 3; px <= cx + half - 3; px++) {
        b.set(px, 8 + dy, dy < 5 ? P.roofRedShade : P.cream);
      }
      // Steep terracotta dormer roof barges
      b.rect(cx - half, 8 + dy, 3, 1, P.roofRedHi);
      b.rect(cx + half - 2, 8 + dy, 3, 1, P.roofRedDark);
      b.set(cx - half - 1, 8 + dy, P.outline);
      b.set(cx + half + 1, 8 + dy, P.outline);
    }
    // Dormer base timber beam
    b.rect(39, 32, 34, 3, P.woodDark);
    b.rect(40, 32, 32, 1, P.woodHi);
    b.strokeRect(38, 31, 36, 4, P.outline);
    // Gleaming golden star & circular guild clock crest in the gable!
    b.ellipse(56, 22, 7, 7, P.outline);
    b.ellipse(56, 22, 6, 6, P.brassDark);
    b.ellipse(56, 22, 5, 5, P.creamHi);
    // Star hands & Vega crest
    b.line(56, 18, 56, 26, P.roofBlueDark);
    b.line(52, 22, 60, 22, P.roofBlueDark);
    b.set(56, 22, P.brassHi);
    // Roof finial star spire
    b.rect(55, 2, 2, 6, P.brassDark);
    b.set(55, 2, P.brassHi);
    b.set(56, 1, P.glowCore);
    b.set(54, 3, P.brassHi);
    b.set(57, 3, P.brassHi);

    // Grand Arched Double Guild Doors + Glowing Transom
    drawArchedDoor(b, 46, 51, 20, 23, { double: true, transom: true });

    // Twin Fluttering Crimson & Gold Guild Banners flanking the door
    for (const bx of [37, 69]) {
      b.rect(bx - 1, 44, 8, 2, P.brassDark);
      b.rect(bx, 46, 6, 16, P.velvetRed);
      b.rect(bx, 46, 1, 15, P.petalRed);
      b.rect(bx + 5, 46, 1, 15, P.velvetDark);
      // Swallowtail notch & golden star emblem
      b.clear(bx + 2, 61);
      b.clear(bx + 3, 61);
      b.set(bx + 2, 51, P.brassHi);
      b.set(bx + 3, 51, P.brassHi);
      b.set(bx + 2, 52, P.glowWarm);
      b.set(bx + 3, 52, P.glowWarm);
      b.strokeRect(bx - 1, 45, 8, 17, P.outline);
      b.clear(bx + 2, 61);
      b.clear(bx + 3, 61);
      b.set(bx + 2, 60, P.outline);
      b.set(bx + 3, 60, P.outline);
    }

    // Two Large Cozy Shuttered Windows with Red & Gold Flowerboxes
    drawCozyWindow(b, 16, 48, 14, 12, { shutter: P.roofRedShade, shutterDark: P.roofRedDark });
    drawCozyWindow(b, 82, 48, 14, 12, { shutter: P.roofRedShade, shutterDark: P.roofRedDark });

    // Hanging Brass Porch Lantern above door
    b.rect(55, 42, 2, 4, P.iron);
    b.rect(53, 45, 6, 5, P.outline);
    b.rect(54, 46, 4, 3, P.glowWarm);
    b.rect(55, 46, 2, 2, P.glowCore);

    b.addGroundShadow(56, 76, 52, 4, 65);
    sprites.guild_hall = { buf: b, footY: 80, roofSplitY: 42, footprint: { dx: 0, dy: 2, w: 7, h: 3 } };
  }

  // --- 2.2 CORK NOTICE BOARD (公会软木公告板, 32×32) ---
  {
    const b = new PixelBuffer(32, 32);
    // Sturdy oak legs
    b.rect(4, 21, 3, 9, P.woodDark);
    b.rect(5, 21, 1, 8, P.wood);
    b.rect(25, 21, 3, 9, P.woodDark);
    b.rect(26, 21, 1, 8, P.wood);
    b.strokeRect(4, 21, 3, 9, P.outline);
    b.strokeRect(25, 21, 3, 9, P.outline);
    // Corkboard wooden frame & cork surface
    b.rect(2, 9, 28, 15, P.woodDark);
    b.strokeRect(2, 9, 28, 15, P.outline);
    b.rect(4, 11, 24, 11, P.cork);
    for (let y = 11; y < 22; y++) {
      for (let x = 4; x < 28; x++) {
        if (hash2(x, y, 61) > 0.75) b.set(x, y, P.corkDark);
      }
    }
    // Colorful pinned bounty flyers! (Gold main quest, parchment, sky side quest, crimson urgent!)
    // Golden bounty card
    b.rect(5, 12, 6, 7, P.glowWarm);
    b.rect(6, 13, 4, 1, P.woodDark);
    b.rect(6, 15, 3, 1, P.corkDark);
    b.set(8, 12, P.velvetRed); // pin!
    // Parchment card
    b.rect(12, 13, 6, 6, P.parchment);
    b.rect(13, 15, 4, 1, P.stoneDark);
    b.rect(13, 17, 3, 1, P.stoneDark);
    b.set(15, 13, P.velvetRed);
    // Urgent red-wax card
    b.rect(20, 12, 6, 7, P.creamHi);
    b.rect(21, 14, 4, 1, P.velvetRed);
    b.rect(21, 16, 4, 1, P.stoneDark);
    b.set(23, 12, P.brassHi);
    // Tiny mini pitched terracotta shingle canopy roof!
    drawShingleRoof(b, 1, 2, 30, 9, {
      hi: P.roofRedHi,
      base: P.roofRed,
      shade: P.roofRedShade,
      dark: P.roofRedDark,
    }, { pitch: 3, shingleW: 5, shingleH: 3 });
    // Warm mini lantern on top right corner
    b.rect(26, 9, 4, 5, P.outline);
    b.rect(27, 10, 2, 3, P.glowWarm);
    b.set(27, 11, P.glowCore);
    b.addGroundShadow(16, 29, 13, 2, 65);
    sprites.cork_board = { buf: b, footY: 31, roofSplitY: 10, footprint: { dx: 0, dy: 1, w: 2, h: 1 } };
  }

  // --- 2.3 STARLIGHT TAVERN (星辉酒馆, 96×80) ---
  {
    const b = new PixelBuffer(96, 80);
    // Warm honey-timber & cream plaster walls
    drawTimberWall(b, 6, 39, 80, 35, {
      wallBase: P.cream,
      beams: [26, 54],
      midBeamY: 15,
      stoneH: 9,
    });
    // Cozy stone chimney with curling warm smoke wisps
    drawChimney(b, 12, 4, 11, 24, true);
    b.ellipse(18, 2, 3, 2, P.creamHi, 180);
    b.ellipse(22, 1, 2, 1, P.creamHi, 130);

    // Rich warm terracotta-caramel shingled roof
    drawShingleRoof(b, 2, 12, 88, 28, {
      hi: P.roofRedHi,
      base: P.roofRed,
      shade: P.roofRedShade,
      dark: P.roofRedDark,
    }, { pitch: 10, shingleW: 6, shingleH: 4 });

    // Cozy attic dormer window glowing warmly!
    b.rect(38, 17, 16, 13, P.woodDark);
    b.strokeRect(37, 16, 18, 15, P.outline);
    drawShingleRoof(b, 35, 11, 22, 8, {
      hi: P.roofRedHi,
      base: P.roofRed,
      shade: P.roofRedShade,
      dark: P.roofRedDark,
    }, { pitch: 4, shingleW: 5, shingleH: 3 });
    drawCozyWindow(b, 41, 19, 10, 9, { shutters: false, flowers: false });

    // ICONIC Scalloped Red-and-Cream Striped Cafe Awning across storefront!
    for (let dx = 0; dx < 82; dx++) {
      const stripe = Math.floor(dx / 5) % 2 === 0;
      const colTop = stripe ? P.velvetRed : P.creamHi;
      const colMid = stripe ? P.petalRed : P.cream;
      const colBot = stripe ? P.velvetDark : P.creamShade;
      for (let dy = 0; dy < 9; dy++) {
        b.set(5 + dx, 37 + dy, dy < 2 ? colMid : dy < 7 ? colTop : colBot);
      }
      // Scalloped curved fringe edge
      const dip = dx % 5 >= 1 && dx % 5 <= 3 ? 1 : 0;
      b.set(5 + dx, 46 + dip, P.outline);
      b.set(5 + dx, 36, P.outline);
    }
    b.rect(5, 47, 82, 2, P.outline, 75); // awning cast shadow

    // Glowing Cozy Tavern Windows & Arched Honey-Oak Door
    drawCozyWindow(b, 13, 51, 15, 12, { shutter: P.woodMid, shutterDark: P.woodDark, flowerColor: P.flowerGold, flowerColor2: P.petalRed });
    drawCozyWindow(b, 64, 51, 15, 12, { shutter: P.woodMid, shutterDark: P.woodDark, flowerColor: P.petalRed, flowerColor2: P.flowerGold });
    drawArchedDoor(b, 39, 53, 14, 21, { transom: true });

    // Wrought-Iron Hanging Golden Mug Signboard on the right side!
    b.rect(86, 42, 9, 2, P.iron);
    b.rect(86, 44, 2, 10, P.iron);
    b.rect(87, 45, 8, 9, P.outline);
    b.rect(88, 46, 6, 7, P.woodDark);
    // Tiny golden foamy mug icon on sign
    b.rect(89, 48, 4, 4, P.glowWarm);
    b.rect(89, 47, 4, 1, P.creamHi);
    b.set(93, 49, P.brassHi);

    b.addGroundShadow(46, 76, 43, 4, 65);
    sprites.tavern = { buf: b, footY: 80, roofSplitY: 40, footprint: { dx: 0, dy: 2, w: 6, h: 3 } };
  }

  // --- 2.4 ARTISAN WORKSHOP (匠心工坊, 96×80) ---
  {
    const b = new PixelBuffer(96, 80);
    // Stone & honey-wood workshop hall
    drawTimberWall(b, 8, 39, 80, 35, {
      wallBase: P.stoneHi,
      wallHi: P.cream,
      wallShade: P.stone,
      beams: [28, 52],
      stoneH: 11,
    });
    // Tall brick forge chimney on right
    drawChimney(b, 72, 3, 12, 26, false);
    b.ellipse(78, 1, 3, 1, P.creamShade, 160);

    // Distinctive Slate-Teal & Oxidized Copper Shingled Roof
    drawShingleRoof(b, 4, 12, 88, 28, {
      hi: P.roofTealHi,
      base: P.roofTeal,
      shade: P.roofTealDark,
      dark: P.pineDark,
    }, { pitch: 9, shingleW: 6, shingleH: 4 });

    // Central Timber Gable with Gleaming Brass Cogwheel Crest!
    for (let dy = 0; dy < 20; dy++) {
      const half = Math.min(14, Math.floor(dy * 0.8) + 2);
      for (let px = 48 - half + 2; px <= 48 + half - 2; px++) {
        b.set(px, 14 + dy, P.wood);
      }
      b.rect(48 - half, 14 + dy, 2, 1, P.roofTealHi);
      b.rect(48 + half - 1, 14 + dy, 2, 1, P.roofTealDark);
      b.set(48 - half - 1, 14 + dy, P.outline);
      b.set(48 + half + 1, 14 + dy, P.outline);
    }
    b.rect(34, 34, 28, 2, P.outline);
    // Brass gear emblem
    b.ellipse(48, 25, 6, 6, P.outline);
    b.ellipse(48, 25, 5, 5, P.brassHi);
    b.ellipse(48, 25, 3, 3, P.brassDark);
    b.ellipse(48, 25, 2, 2, P.woodDark);
    for (const [gx, gy] of [[48, 18], [48, 32], [41, 25], [55, 25], [43, 20], [53, 20], [43, 30], [53, 30]]) {
      b.rect(gx - 1, gy - 1, 2, 2, P.brassHi);
    }

    // Left Window: Modern Artisan Studio Cyan Monitor Glow! Right Window: Warm Forge Hearth Glow!
    drawCozyWindow(b, 14, 48, 16, 12, { cyan: true, shutter: P.roofTeal, shutterDark: P.roofTealDark, flowers: false });
    drawCozyWindow(b, 66, 48, 16, 12, { shutter: P.woodDark, shutterDark: P.woodDeep, flowerColor: P.glowAmber, flowerColor2: P.flowerGold });

    // Reinforced Workshop Double Door
    drawArchedDoor(b, 39, 51, 18, 23, { double: true });

    // Stacked honey-wood timber planks leaning on left
    b.rect(3, 62, 6, 12, P.wood);
    b.rect(4, 63, 2, 10, P.woodHi);
    b.rect(6, 64, 2, 9, P.woodMid);
    b.strokeRect(2, 61, 8, 14, P.outline);

    b.addGroundShadow(48, 76, 44, 4, 65);
    sprites.workshop = { buf: b, footY: 80, roofSplitY: 38, footprint: { dx: 0, dy: 2, w: 6, h: 3 } };
  }

  // --- 2.5 STARFALL MEMORY LIBRARY (星忆图书馆, 96×80) ---
  {
    const b = new PixelBuffer(96, 80);
    // Warm sandstone scholarly walls
    drawTimberWall(b, 8, 42, 80, 32, {
      wallHi: P.creamHi,
      wallBase: P.cream,
      wallShade: P.creamShade,
      beamCol: P.stoneDark,
      beamHi: P.stoneHi,
      beams: [29, 65],
      stoneH: 8,
    });

    // Deep Starlight-Indigo Shingled Library Roof
    drawShingleRoof(b, 4, 18, 88, 25, {
      hi: P.roofBlueHi,
      base: P.roofBlue,
      shade: P.roofBlueDark,
      dark: P.inkDark,
    }, { pitch: 10, shingleW: 6, shingleH: 4 });

    // Gleaming Brass & Turquoise Glass Astrolabe Observatory Dome!
    b.ellipse(48, 18, 16, 14, P.outline);
    b.ellipse(48, 18, 15, 13, P.roofBlue);
    // Glowing starry glass dome slices
    b.ellipse(46, 16, 11, 9, P.waterMid);
    b.ellipse(44, 14, 7, 5, P.waterHi);
    b.ellipse(43, 13, 3, 2, P.waterFoam);
    // Curved gleaming brass astrolabe ribs & horizontal ring
    for (let dy = -12; dy <= 8; dy++) {
      b.set(48, 18 + dy, P.brassHi);
      const rx = Math.round(Math.sqrt(Math.max(0, 1 - (dy / 13) ** 2)) * 8);
      b.set(48 - rx, 18 + dy, P.brassDark);
      b.set(48 + rx, 18 + dy, P.brassDark);
    }
    b.rect(33, 22, 30, 3, P.brassDark);
    b.rect(34, 22, 28, 1, P.brassHi);
    b.strokeRect(32, 21, 32, 5, P.outline);
    // Starlight brass spire on top of dome
    b.rect(47, 1, 2, 5, P.brassHi);
    b.set(46, 2, P.glowCore);
    b.set(49, 2, P.glowCore);
    b.set(48, 0, P.glowCore);

    // Tall Arched Warm Library Windows with visible miniature colorful book spines!
    drawCozyWindow(b, 14, 48, 13, 14, { shutter: P.roofBlue, shutterDark: P.roofBlueDark, flowerColor: P.flowerSky, flowerColor2: P.sakuraHi });
    drawCozyWindow(b, 69, 48, 13, 14, { shutter: P.roofBlue, shutterDark: P.roofBlueDark, flowerColor: P.flowerSky, flowerColor2: P.sakuraHi });
    // Colorful tiny book dots inside lower window panes
    for (const wx of [16, 71]) {
      b.set(wx + 1, 59, P.velvetRed);
      b.set(wx + 3, 59, P.roofBlue);
      b.set(wx + 5, 59, P.grassMid);
      b.set(wx + 7, 59, P.brassHi);
    }

    // Classical Sandstone Entry Portico & Double Library Door
    b.rect(35, 44, 26, 4, P.stoneHi);
    b.strokeRect(34, 43, 28, 5, P.outline);
    drawArchedDoor(b, 40, 51, 16, 23, { double: true, transom: true });

    // Cascading Emerald Ivy climbing left & right library walls!
    for (const [ix, iy] of [
      [8, 43], [9, 44], [10, 46], [8, 48], [9, 51], [10, 54], [8, 57],
      [86, 43], [85, 45], [84, 47], [86, 50], [85, 53], [86, 56],
    ]) {
      b.rect(ix, iy, 2, 2, P.grassMid);
      b.set(ix, iy, P.grassHi);
      b.set(ix + 1, iy + 2, P.foliageDark);
    }

    b.addGroundShadow(48, 76, 44, 4, 65);
    sprites.library = { buf: b, footY: 80, roofSplitY: 42, footprint: { dx: 0, dy: 2, w: 6, h: 3 } };
  }

  // --- 2.6 EXPEDITION AIRSHIP DOCK (远征飞艇港, 112×80) ---
  {
    const b = new PixelBuffer(112, 80);
    // Wooden pier platform & sturdy timber pilings over Starlight Cove water
    // Pilings dipping into water
    for (const px of [12, 34, 58, 84, 102]) {
      b.rect(px, 60, 5, 16, P.woodDark);
      b.rect(px + 1, 60, 2, 14, P.wood);
      b.strokeRect(px, 60, 5, 16, P.outline);
      // White water ripple at piling base
      b.rect(px - 2, 75, 9, 1, P.waterFoam, 200);
    }
    // Pier honey-wood deck
    b.rect(6, 54, 100, 14, P.wood);
    for (let y = 55; y < 67; y += 3) {
      b.rect(7, y, 98, 1, P.woodHi);
      b.rect(7, y + 2, 98, 1, P.woodDark);
    }
    b.strokeRect(5, 53, 102, 16, P.outline);
    // Rear timber pier railing
    for (let rx = 8; rx < 102; rx += 8) {
      b.rect(rx, 48, 2, 6, P.woodDark);
    }
    b.rect(6, 48, 98, 2, P.woodHi);
    b.rect(6, 50, 98, 1, P.outline);

    // Tall Glowing Signal Beacon Tower on Right Pier (x=92..106)
    b.rect(93, 28, 11, 28, P.woodMid);
    b.rect(95, 28, 4, 27, P.woodHi);
    b.strokeRect(92, 27, 13, 30, P.outline);
    // Beacon lantern housing
    b.rect(94, 18, 9, 9, P.outline);
    b.rect(95, 19, 7, 7, P.glowWarm);
    b.rect(96, 20, 5, 5, P.glowCore);
    // Conical mini terracotta beacon cap
    drawShingleRoof(b, 91, 12, 15, 7, {
      hi: P.roofRedHi,
      base: P.roofRed,
      shade: P.roofRedShade,
      dark: P.roofRedDark,
    }, { pitch: 5, shingleW: 4, shingleH: 3 });

    // Flapping crimson expedition wind-pennant atop signal beacon tower!
    b.rect(98, 5, 1, 7, P.brassHi);
    b.rect(99, 6, 8, 3, P.velvetRed);
    b.rect(99, 6, 7, 1, P.petalRed);
    b.rect(105, 7, 4, 2, P.velvetRed);
    b.set(100, 7, P.brassHi);
    b.strokeRect(98, 5, 1, 7, P.outline);

    // HERO MOORED PIXEL AIRSHIP (Cream & Crimson Dirigible + Honey-Wood Gondola!)
    // Tail stabilizer fins at stern (left)
    b.rect(3, 14, 12, 16, P.velvetRed);
    b.rect(4, 15, 9, 3, P.petalRed);
    b.strokeRect(2, 13, 13, 18, P.outline);
    // Brass stern propeller
    b.rect(1, 18, 2, 8, P.brassHi);
    b.set(1, 21, P.outline);

    // Plump sunlit striped dirigible balloon hull (cx=46, cy=22, rx=37, ry=16)
    for (let y = 5; y <= 39; y++) {
      for (let x = 8; x <= 84; x++) {
        const nx = (x - 46) / 37;
        const ny = (y - 22) / 16;
        const d = nx * nx + ny * ny;
        if (d > 1.0) continue;
        // Horizontal racing bands + vertical stitched ribs
        const isStripe = Math.abs(ny) < 0.25 || (Math.abs(ny) > 0.62 && Math.abs(ny) < 0.78);
        const isRib = (x - 46) % 12 === 0;
        let col;
        if (isStripe) {
          col = ny < -0.1 ? P.petalRed : ny > 0.35 ? P.velvetDark : P.velvetRed;
        } else {
          col = ny < -0.32 ? P.creamHi : ny > 0.38 ? P.creamShade : P.cream;
        }
        if (isRib && d < 0.92) col = isStripe ? P.velvetDark : P.creamShade;
        b.set(x, y, col);
      }
    }
    // Crisp warm outline around balloon hull
    for (let y = 4; y <= 40; y++) {
      for (let x = 7; x <= 85; x++) {
        const nx = (x - 46) / 37;
        const ny = (y - 22) / 16;
        const d = nx * nx + ny * ny;
        if (d > 0.94 && d <= 1.07) b.set(x, y, P.outline);
      }
    }
    // Golden brass nose cone & Vega star emblem on balloon side!
    b.ellipse(81, 22, 4, 5, P.brassDark);
    b.ellipse(80, 21, 2, 3, P.brassHi);
    // Golden star crest
    b.line(46, 17, 46, 27, P.brassHi);
    b.line(41, 22, 51, 22, P.brassHi);
    b.rect(45, 21, 3, 3, P.glowCore);

    // Taut rigging cables suspending gondola
    b.line(28, 35, 30, 44, P.woodDark);
    b.line(46, 38, 46, 44, P.woodDark);
    b.line(64, 35, 62, 44, P.woodDark);

    // Honey-wood Airship Gondola Cabin with 3 Warm Glowing Brass Portholes
    b.roundRect(24, 43, 44, 13, P.woodMid);
    b.rect(26, 44, 40, 3, P.woodHi);
    b.rect(26, 52, 40, 3, P.woodDark);
    b.strokeRect(24, 43, 44, 13, P.outline);
    for (const px of [32, 46, 60]) {
      b.ellipse(px, 49, 3, 3, P.brassDark);
      b.ellipse(px, 49, 2, 2, P.glowWarm);
      b.set(px - 1, 48, P.glowCore);
    }

    // Boarding wooden gangplank from Gondola to Right Pier
    b.rect(68, 50, 20, 6, P.woodHi);
    b.rect(68, 53, 20, 2, P.woodMid);
    b.strokeRect(67, 49, 22, 7, P.outline);
    // Mooring rope & expedition luggage crate
    b.line(83, 25, 92, 52, P.corkDark);
    b.rect(76, 58, 10, 8, P.woodMid);
    b.rect(77, 59, 8, 2, P.woodHi);
    b.strokeRect(76, 58, 10, 8, P.outline);

    sprites.airship_dock = { buf: b, footY: 78, roofSplitY: 36, footprint: { dx: 0, dy: 1, w: 7, h: 4 } };
  }

  // --- 2.7 STARFALL SUMMON ALTAR (星陨召唤祭坛, 80×64, 4 animated frames!) ---
  {
    const altarFrames = [];
    for (let f = 0; f < 4; f++) {
      const b = new PixelBuffer(80, 64);
      // Outer stepped circular sandstone dais
      b.ellipse(40, 41, 34, 17, P.outline);
      b.ellipse(40, 40, 33, 16, P.stoneDark);
      b.ellipse(40, 38, 32, 15, P.stone);
      // Upper circular altar platform
      b.ellipse(40, 37, 25, 12, P.outline);
      b.ellipse(40, 36, 24, 11, P.stoneHi);
      b.ellipse(40, 35, 22, 10, P.cream);

      // Glowing inlaid turquoise-and-gold Starfall Constellation Magic Circle!
      const pulse = f === 1 || f === 2 ? P.waterFoam : P.crystalGlow;
      const ringCol = f % 2 === 0 ? P.crystalGlow : P.waterHi;
      for (let a = 0; a < 36; a++) {
        const ang = (a / 36) * Math.PI * 2;
        const rx = Math.round(40 + Math.cos(ang) * 18);
        const ry = Math.round(35 + Math.sin(ang) * 8);
        b.set(rx, ry, a % 3 === 0 ? P.brassHi : ringCol);
      }
      // 8-point inlaid Vega star center
      b.line(40, 28, 40, 42, ringCol);
      b.line(27, 35, 53, 35, ringCol);
      b.line(31, 30, 49, 40, P.brassHi);
      b.line(31, 40, 49, 30, P.brassHi);
      b.ellipse(40, 35, 4, 2, pulse);

      // 4 Rune-Carved Obelisk Pillars with Floating Pulsing Starlight Crystals!
      const bob = [0, -1, -2, -1][f];
      const pillars = [
        [15, 19],
        [65, 19],
        [12, 39],
        [68, 39],
      ];
      for (let i = 0; i < pillars.length; i++) {
        const [px, py] = pillars[i];
        // Stone obelisk base
        b.rect(px - 4, py, 8, 16, P.stone);
        b.rect(px - 3, py, 3, 15, P.stoneHi);
        b.rect(px + 1, py + 1, 2, 14, P.stoneMid);
        b.strokeRect(px - 4, py, 8, 16, P.outline);
        // Glowing carved rune line
        b.rect(px - 1, py + 4, 2, 6, f % 2 === (i % 2) ? P.crystalGlow : P.water);
        // Moss accent at base
        b.set(px - 3, py + 14, P.moss);
        b.set(px + 2, py + 14, P.grassMid);

        // Floating Starlight Diamond Crystal hovering above pillar!
        const cy = py - 8 + ((i % 2 === 0) ? bob : -bob - 1);
        b.set(px, cy - 3, P.outline);
        b.rect(px - 1, cy - 2, 3, 5, P.crystalGlow);
        b.rect(px - 2, cy - 1, 5, 3, P.waterHi);
        b.set(px, cy - 1, P.waterFoam);
        b.set(px, cy, P.waterFoam);
        b.set(px, cy + 3, P.outline);
        b.set(px - 3, cy, P.outline);
        b.set(px + 3, cy, P.outline);
      }

      // Drifting magic stardust sparkles rising from altar center
      const spY = [22, 19, 16, 20][f];
      b.set(36, spY, P.waterFoam);
      b.set(44, spY - 3, P.glowCore);
      b.set(40, spY - 6, P.crystalGlow);
      b.set(32, spY + 4, P.sakuraHi);
      b.set(48, spY + 2, P.sakuraHi);

      b.addGroundShadow(40, 44, 35, 16, 50);
      altarFrames.push(b);
    }
    sprites.summon_altar = {
      buf: altarFrames[0],
      frames: altarFrames,
      fps: 2.5,
      footY: 58,
      roofSplitY: 20,
      footprint: { dx: 1, dy: 1, w: 3, h: 2 },
    };
  }

  // --- 2.8 CENTRAL STARLIGHT STONE FOUNTAIN (中心喷泉, 48×48, 4 animated frames!) ---
  {
    const fFrames = [];
    for (let f = 0; f < 4; f++) {
      const b = new PixelBuffer(48, 48);
      // Carved cream-stone outer basin
      b.ellipse(24, 32, 21, 13, P.outline);
      b.ellipse(24, 31, 20, 12, P.stoneMid);
      b.ellipse(24, 29, 20, 11, P.stoneHi);
      // Shimmering turquoise water interior pool
      b.ellipse(24, 29, 16, 8, P.waterDeep);
      b.ellipse(24, 28, 15, 7, P.water);

      // Animated concentric ripples in basin
      const rRad = 6 + f * 2.3;
      for (let a = 0; a < 24; a++) {
        const ang = (a / 24) * Math.PI * 2;
        const rx = Math.round(24 + Math.cos(ang) * rRad);
        const ry = Math.round(28 + Math.sin(ang) * (rRad * 0.45));
        if (Math.abs(rx - 24) < 14 && Math.abs(ry - 28) < 6) {
          b.set(rx, ry, a % 2 === 0 ? P.waterFoam : P.waterHi);
        }
      }

      // Carved central tiered pedestal & star spire
      b.rect(20, 16, 8, 14, P.stone);
      b.rect(21, 16, 3, 13, P.stoneHi);
      b.strokeRect(20, 16, 8, 14, P.outline);
      // Upper stone bowl
      b.ellipse(24, 16, 9, 4, P.outline);
      b.ellipse(24, 15, 8, 3, P.stoneHi);
      b.ellipse(24, 14, 6, 2, P.waterHi);
      // Top golden-stone star finial
      b.rect(22, 6, 4, 8, P.stoneHi);
      b.strokeRect(22, 6, 4, 8, P.outline);
      b.set(23, 5, P.brassHi);
      b.set(24, 5, P.brassHi);
      b.set(24, 4, P.glowCore);

      // 4-frame animated sparkling water arcs cascading left & right!
      const dropPhase = f;
      for (const dir of [-1, 1]) {
        for (let step = 0; step < 9; step++) {
          const ax = 24 + dir * (2 + step);
          const ay = Math.round(6 + step * step * 0.25);
          const isSpark = (step + dropPhase) % 3 === 0;
          b.set(ax, ay, isSpark ? P.waterFoam : P.waterHi);
          b.set(ax, ay + 1, P.water);
        }
        // Splash foam at landing spot in pool
        const sx = 24 + dir * 11;
        b.set(sx, 27 - (dropPhase % 2), P.waterFoam);
        b.set(sx + dir, 28, P.waterFoam);
        b.set(sx - dir, 28, P.waterHi);
      }
      // Top fountain geyser crest
      b.set(24, 3 - (f % 2), P.waterFoam);
      b.set(23, 4, P.waterHi);
      b.set(25, 4, P.waterHi);

      b.addGroundShadow(24, 34, 22, 11, 55);
      fFrames.push(b);
    }
    sprites.fountain = {
      buf: fFrames[0],
      frames: fFrames,
      fps: 4,
      footY: 46,
      roofSplitY: 16,
      footprint: { dx: 0, dy: 1, w: 3, h: 2 },
    };
  }

  // --- 2.9 TROPHY DISPLAY PAVILION (镇史纪念陈列亭, 80×48 — roomy 2-tier gallery, zero trophy overlap!) ---
  {
    const b = new PixelBuffer(80, 48);
    // Sunlit carved stone gallery floor
    b.rect(4, 38, 72, 8, P.stoneHi);
    b.rect(4, 44, 72, 2, P.stoneMid);
    b.strokeRect(3, 37, 74, 10, P.outline);

    // Cozy warm shaded timber back wall inside pavilion so upper trophies pop crisply!
    b.rect(7, 15, 66, 13, P.woodDeep);
    b.rect(8, 16, 64, 10, P.shadowWarm);
    for (let bx = 12; bx < 70; bx += 18) {
      b.rect(bx, 16, 2, 11, P.woodDark);
    }

    // Crimson-Velvet Two-Tier Stepped Showcase Gallery Counter (15px vertical clearance!)
    // Back upper shelf (pedestals at y=28)
    b.rect(7, 25, 66, 7, P.velvetDark);
    b.rect(8, 26, 64, 4, P.velvetRed);
    b.rect(7, 24, 66, 2, P.woodHi);
    b.strokeRect(6, 24, 68, 8, P.outline);
    // Front lower shelf (pedestals at y=43)
    b.rect(6, 39, 68, 7, P.velvetDark);
    b.rect(7, 40, 66, 4, P.velvetRed);
    b.rect(6, 38, 68, 2, P.woodHi);
    b.strokeRect(5, 38, 70, 8, P.outline);

    // 8 Golden-rimmed pedestal pads matching TOWN_MAP.trophyPedestals (y=28 & y=43)!
    for (const px of [13, 31, 49, 67]) {
      for (const py of [28, 43]) {
        b.rect(px - 5, py - 2, 10, 3, P.brassDark);
        b.rect(px - 4, py - 1, 8, 2, P.brassHi);
        b.set(px, py - 1, P.glowCore);
      }
    }

    // 4 Carved Honey-Timber Pavilion Pillars framing the gallery
    for (const px of [4, 72]) {
      b.rect(px, 14, 4, 31, P.woodMid);
      b.rect(px + 1, 14, 2, 30, P.woodHi);
      b.strokeRect(px, 14, 4, 31, P.outline);
    }

    // Hanging Warm Gallery Lanterns on Left & Right Columns
    for (const lx of [9, 67]) {
      b.rect(lx, 15, 4, 4, P.outline);
      b.rect(lx + 1, 16, 2, 2, P.glowWarm);
      b.set(lx + 1, 16, P.glowCore);
    }

    // Graceful Scalloped Warm Terracotta Pavilion Canopy Roof (y=2..14) + Golden Finial
    drawShingleRoof(b, 2, 3, 76, 12, {
      hi: P.roofRedHi,
      base: P.roofRed,
      shade: P.roofRedShade,
      dark: P.roofRedDark,
    }, { pitch: 8, shingleW: 6, shingleH: 3 });
    // Golden star plaque at center eave
    b.rect(34, 9, 12, 6, P.woodDark);
    b.strokeRect(33, 8, 14, 8, P.outline);
    b.rect(38, 10, 4, 3, P.brassHi);
    b.set(39, 11, P.glowCore);
    b.set(40, 11, P.glowCore);
    // Roof finial
    b.rect(39, 0, 2, 3, P.brassHi);
    b.set(39, 0, P.glowCore);

    b.addGroundShadow(40, 46, 37, 3, 60);
    sprites.trophy_pavilion = { buf: b, footY: 47, roofSplitY: 16, footprint: { dx: 0, dy: 1, w: 5, h: 2 } };
  }

  // --- 2.10 COZY COTTAGES (暖瓦民居 & 青苔小屋, 80×64 each) ---
  const makeCottage = (style) => {
    const b = new PixelBuffer(80, 64);
    const isSage = style === "sage";
    drawTimberWall(b, 8, 31, 64, 28, {
      wallBase: isSage ? P.creamHi : P.cream,
      beams: [25, 53],
      stoneH: 7,
    });
    drawChimney(b, isSage ? 58 : 13, 3, 10, 19, !isSage);
    drawShingleRoof(
      b,
      4,
      9,
      72,
      23,
      isSage
        ? { hi: P.roofSageHi, base: P.roofSage, shade: P.grassShade, dark: P.foliageDark }
        : { hi: P.roofRedHi, base: P.roofRed, shade: P.roofRedShade, dark: P.roofRedDark },
      { pitch: 9, shingleW: 6, shingleH: 4 },
    );

    // Cozy arched door + glowing windows with flowerboxes
    drawArchedDoor(b, 34, 40, 12, 19, { transom: false });
    if (isSage) {
      // Cute mini striped honey-and-cream porch canopy above door!
      for (let dx = 0; dx < 18; dx++) {
        b.rect(31 + dx, 36, 1, 4, Math.floor(dx / 3) % 2 === 0 ? P.roofSage : P.creamHi);
      }
      b.strokeRect(30, 35, 20, 6, P.outline);
    }
    drawCozyWindow(b, 14, 38, 11, 10, {
      shutter: isSage ? P.wood : P.roofSage,
      shutterDark: isSage ? P.woodDark : P.foliageDark,
      flowerColor: isSage ? P.flowerGold : P.petalRed,
      flowerColor2: isSage ? P.creamHi : P.sakuraHi,
    });
    drawCozyWindow(b, 55, 38, 11, 10, {
      shutter: isSage ? P.wood : P.roofSage,
      shutterDark: isSage ? P.woodDark : P.foliageDark,
      flowerColor: isSage ? P.flowerGold : P.petalRed,
      flowerColor2: isSage ? P.creamHi : P.sakuraHi,
    });

    b.addGroundShadow(40, 61, 36, 4, 60);
    return { buf: b, footY: 64, roofSplitY: 32, footprint: { dx: 0, dy: 2, w: 5, h: 2 } };
  };
  sprites.cottage_warm = makeCottage("warm");
  sprites.cottage_sage = makeCottage("sage");

  return sprites;
}

// ============================================================================
// 3. Lush Trees, Streetlamps, Outdoor Cafe & Environment Props
// ============================================================================
function buildProps() {
  const sprites = {};

  // Lush organic Stardew Oak & Sakura trees (40×48, selective warm sunlit sel-out + asymmetric leaf clusters!)
  const makeLeafyTree = (sakura) => {
    const b = new PixelBuffer(40, 48);
    const cHi = sakura ? P.sakuraHi : P.grassHi;
    const cMid = sakura ? P.sakura : P.grass;
    const cShade = sakura ? P.sakuraShade : P.grassMid;
    const cDeep = sakura ? P.shadowSoft : P.grassShade;
    const cDark = sakura ? P.shadowWarm : P.foliageDark;
    const topOutline = sakura ? P.shadowSoft : P.foliageDark;

    // Soft dappled ground shadow
    b.addGroundShadow(20, 43, 15, 5, 64);
    // Textured gnarled trunk & flared roots
    b.rect(16, 26, 8, 17, P.woodDark);
    b.rect(17, 27, 3, 15, P.woodMid);
    b.rect(18, 28, 1, 12, P.wood);
    b.rect(14, 41, 12, 3, P.woodDark);
    b.rect(15, 41, 4, 2, P.woodMid);
    b.strokeRect(15, 26, 10, 17, P.outline);
    b.set(13, 42, P.outline);
    b.set(26, 42, P.outline);

    // 8 organic slightly asymmetric canopy foliage lobes
    const lobes = [
      [19, 15, 13, 10],
      [10, 19, 8, 7],
      [29, 18, 8, 7],
      [14, 10, 8, 7],
      [25, 11, 8, 6],
      [14, 24, 9, 6],
      [25, 24, 9, 6],
      [20, 8, 7, 5],
    ];
    // Selective outline: softer colored sel-out on sunlit upper canopy, deep #2a1d28 on shaded bottom!
    for (const [cx, cy, rx, ry] of lobes) {
      b.ellipse(cx, cy + 1, rx + 1, ry + 1, cy > 16 ? P.outline : topOutline);
    }
    for (const [cx, cy, rx, ry] of lobes) {
      b.ellipse(cx, cy + 1, rx, ry, cDark);
    }
    for (const [cx, cy, rx, ry] of lobes) {
      b.ellipse(cx, cy, rx - 1, ry - 1, cDeep);
    }
    for (const [cx, cy, rx, ry] of lobes) {
      b.ellipse(cx - 1, cy - 1, rx - 2, ry - 2, cShade);
    }
    // Sunlit top-left foliage puff clusters!
    const hiClusters = [
      [13, 9, 6, 4],
      [22, 8, 6, 4],
      [9, 16, 5, 4],
      [18, 14, 7, 5],
      [27, 16, 5, 3],
      [13, 21, 5, 3],
      [23, 20, 4, 3],
    ];
    for (const [cx, cy, rx, ry] of hiClusters) {
      b.ellipse(cx, cy, rx, ry, cMid);
      b.ellipse(cx - 1, cy - 1, Math.max(2, rx - 2), Math.max(1, ry - 2), cHi);
    }
    // Crisp dappled leaf/petal highlights & subtle cozy berries/blossoms
    for (let y = 4; y < 29; y++) {
      for (let x = 4; x < 36; x++) {
        if (!b.isOpaque(x, y)) continue;
        const h = hash2(x, y, sakura ? 202 : 101);
        if (h > 0.90 && y < 20) b.set(x, y, sakura ? P.creamHi : P.grassHi);
        else if (h < 0.05 && y > 18) b.set(x, y, cDark);
      }
    }
    if (sakura) {
      // Drifting sakura petals on ground shadow & sparkling blossom highlights
      b.set(10, 44, P.sakuraHi);
      b.set(29, 43, P.sakura);
      b.set(25, 45, P.sakuraHi);
      b.set(15, 13, P.creamHi);
      b.set(24, 14, P.creamHi);
    } else {
      // Subtle sunlit golden-green leaf speckles
      b.set(12, 11, P.flowerGold, 120);
      b.set(21, 10, P.flowerGold, 120);
    }
    return { buf: b, footY: 44 };
  };
  sprites.oak_tree = makeLeafyTree(false);
  sprites.sakura_tree = makeLeafyTree(true);

  // Layered cozy Evergreen Pine (32×44)
  {
    const b = new PixelBuffer(32, 44);
    b.addGroundShadow(16, 40, 11, 4, 65);
    b.rect(13, 31, 6, 10, P.woodDark);
    b.rect(14, 32, 2, 8, P.woodMid);
    b.strokeRect(13, 31, 6, 10, P.outline);
    const tiers = [
      [23, 13, 12],
      [15, 11, 11],
      [8, 8, 9],
      [2, 5, 7],
    ];
    for (const [ty, halfW, th] of tiers) {
      for (let dy = 0; dy < th; dy++) {
        const w = Math.max(1, Math.round(((dy + 1) / th) * halfW));
        for (let dx = -w; dx <= w; dx++) {
          const isEdge = Math.abs(dx) === w || dy === th - 1;
          let col = dx < 0 ? P.grassMid : P.grassShade;
          if (dx < -w * 0.45 && dy > 1) col = P.grassHi;
          else if (dx > w * 0.35 || dy >= th - 2) col = P.pineDark;
          b.set(16 + dx, ty + dy, isEdge ? P.outline : col);
        }
      }
    }
    sprites.pine_tree = { buf: b, footY: 41 };
  }

  // Flowering leafy bush (16×16)
  {
    const b = new PixelBuffer(16, 16);
    b.addGroundShadow(8, 13, 6, 2, 60);
    b.ellipse(8, 9, 6, 5, P.outline);
    b.ellipse(8, 9, 5, 4, P.foliageDark);
    b.ellipse(7, 8, 5, 4, P.grassMid);
    b.ellipse(6, 7, 3, 2, P.grassHi);
    b.set(5, 7, P.sakuraHi);
    b.set(10, 8, P.flowerGold);
    b.set(8, 10, P.sakura);
    sprites.bush_flower = { buf: b, footY: 14 };
  }

  // Classic Wrought-Iron Warm Village Streetlamp (16×32)
  {
    const b = new PixelBuffer(16, 32);
    b.addGroundShadow(8, 29, 4, 2, 68);
    // Cast iron base & fluted post
    b.rect(6, 26, 4, 4, P.iron);
    b.rect(7, 10, 2, 18, P.iron);
    b.rect(7, 11, 1, 16, P.ironHi);
    // Scroll arm bracket
    b.rect(5, 9, 6, 2, P.iron);
    b.set(5, 11, P.ironHi);
    b.set(10, 11, P.ironHi);
    // Glowing amber glass lantern head
    b.rect(5, 3, 6, 7, P.outline);
    b.rect(6, 4, 4, 5, P.glowWarm);
    b.rect(7, 5, 2, 3, P.glowCore);
    // Pointed iron cap
    b.rect(4, 3, 8, 1, P.outline);
    b.rect(6, 2, 4, 1, P.ironHi);
    b.set(7, 1, P.outline);
    b.set(8, 1, P.outline);
    b.applyOutline(P.outline);
    sprites.streetlamp = {
      buf: b,
      footY: 30,
      lights: [{ x: 8, y: 7, radius: 46, color: P.glowWarm, intensity: 0.95 }],
    };
  }

  // Outdoor Cafe Round Table with Scalloped Cream Cloth, Coffee Mugs, Croissant & Rosy Chairs (24×24)
  {
    const b = new PixelBuffer(24, 24);
    b.addGroundShadow(12, 20, 10, 4, 60);
    // Left & right cozy wooden bistro chairs with rosy seat cushions
    for (const [cx, flip] of [[2, false], [17, true]]) {
      b.rect(cx, 10, 5, 9, P.woodMid);
      b.rect(cx + (flip ? 3 : 0), 6, 2, 8, P.woodDark); // backrest
      b.rect(cx + 1, 12, 3, 3, P.petalRed); // cozy rosy cushion
      b.set(cx + 1, 12, P.sakuraHi);
      b.strokeRect(cx, 11, 5, 8, P.outline);
      b.strokeRect(cx + (flip ? 3 : 0), 6, 2, 8, P.outline);
    }
    // Table wooden pedestal leg
    b.rect(11, 14, 2, 7, P.woodDark);
    b.rect(9, 20, 6, 2, P.woodDark);
    b.strokeRect(9, 20, 6, 2, P.outline);
    // Round draped cafe tabletop with red accent trim
    b.ellipse(12, 11, 7, 5, P.outline);
    b.ellipse(12, 11, 6, 4, P.creamShade);
    b.ellipse(12, 10, 6, 4, P.creamHi);
    b.ellipse(12, 10, 4, 2, P.cream);
    // Tiny golden croissant pastry on center plate + two steaming porcelain coffee mugs!
    b.rect(11, 8, 3, 2, P.glowAmber);
    b.set(12, 8, P.glowWarm);
    b.rect(8, 10, 2, 2, P.woodDark);
    b.set(8, 10, P.creamHi);
    b.set(8, 8, P.creamHi, 175);
    b.rect(14, 10, 2, 2, P.woodDark);
    b.set(14, 10, P.creamHi);
    b.set(15, 8, P.creamHi, 175);
    sprites.cafe_table = { buf: b, footY: 21 };
  }

  // Horizontal Oak & Iron Park Bench (32×16)
  {
    const b = new PixelBuffer(32, 16);
    b.addGroundShadow(16, 14, 14, 2, 60);
    b.rect(3, 3, 26, 4, P.wood);
    b.rect(3, 3, 26, 1, P.woodHi);
    b.rect(3, 6, 26, 1, P.woodDark);
    b.rect(2, 8, 28, 4, P.woodHi);
    b.rect(2, 10, 28, 2, P.woodMid);
    // Wrought-iron legs & armrests
    for (const lx of [3, 27]) {
      b.rect(lx, 4, 2, 11, P.iron);
      b.set(lx, 4, P.ironHi);
    }
    b.applyOutline(P.outline);
    sprites.bench_h = { buf: b, footY: 15 };
  }

  // Sculpted Vertical Park Benches: bench_v (faces left, for east side) & bench_v_r (faces right, for west side)
  const makeBenchV = (faceRight) => {
    const b = new PixelBuffer(16, 28);
    b.addGroundShadow(8, 25, 6, 3, 55);
    // Wrought-iron curved legs & end frames
    b.rect(3, 3, 10, 2, P.iron);
    b.rect(3, 22, 10, 2, P.iron);
    b.rect(faceRight ? 11 : 3, 4, 2, 21, P.iron);
    b.set(3, 3, P.ironHi);
    b.set(3, 22, P.ironHi);
    if (faceRight) {
      // Backrest on LEFT, sunlit seat on RIGHT (faces right toward fountain!)
      b.rect(4, 4, 3, 19, P.woodMid);
      b.rect(4, 4, 1, 19, P.woodDark);
      b.rect(7, 5, 4, 17, P.woodHi);
      b.rect(8, 5, 1, 17, P.wood);
    } else {
      // Sunlit seat on LEFT, backrest on RIGHT (faces left toward fountain!)
      b.rect(5, 5, 4, 17, P.woodHi);
      b.rect(7, 5, 1, 17, P.wood);
      b.rect(9, 4, 3, 19, P.woodMid);
      b.rect(11, 4, 1, 19, P.woodDark);
    }
    b.rect(5, 9, 6, 1, P.woodDark);
    b.rect(5, 17, 6, 1, P.woodDark);
    b.applyOutline(P.outline);
    return { buf: b, footY: 26 };
  };
  sprites.bench_v = makeBenchV(false);
  sprites.bench_v_r = makeBenchV(true);

  // Carved Stone Plaza Flower Planter (24×16)
  {
    const b = new PixelBuffer(24, 16);
    b.addGroundShadow(12, 14, 10, 2, 55);
    b.rect(2, 7, 20, 7, P.stone);
    b.rect(2, 7, 20, 2, P.stoneHi);
    b.rect(2, 12, 20, 2, P.stoneDark);
    b.strokeRect(2, 7, 20, 7, P.outline);
    // Overflowing greenery & colorful blooms
    for (let x = 3; x < 21; x++) {
      const h = 3 + (x % 3);
      for (let dy = 0; dy < h; dy++) {
        b.set(x, 7 - dy, dy === h - 1 ? P.grassHi : P.grassMid);
      }
    }
    for (const [fx, fy, c] of [[5, 4, P.petalRed], [9, 3, P.flowerGold], [13, 4, P.sakuraHi], [17, 3, P.flowerSky], [19, 5, P.petalRed]]) {
      b.rect(fx, fy, 2, 2, c);
      b.set(fx, fy, P.creamHi);
    }
    b.applyOutline(P.outline);
    sprites.flower_planter = { buf: b, footY: 14 };
  }

  // Crimson & Brass Village Postbox (16×22)
  {
    const b = new PixelBuffer(16, 22);
    b.addGroundShadow(8, 20, 4, 2, 60);
    b.rect(6, 13, 4, 7, P.woodDark);
    b.rect(4, 4, 8, 10, P.velvetRed);
    b.rect(5, 4, 3, 9, P.petalRed);
    b.rect(5, 3, 6, 2, P.petalRed);
    b.rect(5, 7, 6, 1, P.inkDark); // mail slot
    b.rect(6, 10, 4, 2, P.brassHi); // brass crest
    b.applyOutline(P.outline);
    sprites.mailbox = { buf: b, footY: 20 };
  }

  // Directional Town Signpost (16×22)
  {
    const b = new PixelBuffer(16, 22);
    b.addGroundShadow(8, 20, 4, 2, 60);
    b.rect(7, 4, 2, 16, P.woodDark);
    b.rect(3, 5, 10, 4, P.woodHi);
    b.rect(2, 10, 10, 4, P.wood);
    b.rect(5, 7, 6, 1, P.woodDark);
    b.rect(4, 12, 6, 1, P.woodDark);
    b.applyOutline(P.outline);
    sprites.signpost = { buf: b, footY: 20 };
  }

  // Outdoor Artisan Workbench with Blueprint & Tools (32×20)
  {
    const b = new PixelBuffer(32, 20);
    b.addGroundShadow(16, 18, 13, 2, 60);
    b.rect(3, 10, 3, 8, P.woodDark);
    b.rect(26, 10, 3, 8, P.woodDark);
    b.rect(2, 6, 28, 6, P.wood);
    b.rect(2, 6, 28, 2, P.woodHi);
    // Blue parchment blueprint scroll & brass gears on table!
    b.rect(5, 7, 9, 4, P.waterHi);
    b.rect(6, 8, 7, 2, P.waterFoam);
    b.rect(18, 7, 4, 3, P.brassHi);
    b.rect(24, 7, 3, 3, P.ironHi);
    b.applyOutline(P.outline);
    sprites.workbench = { buf: b, footY: 18 };
  }

  // Stacked Honey-Wood Supply Crates (20×20)
  {
    const b = new PixelBuffer(20, 20);
    b.addGroundShadow(10, 18, 8, 2, 60);
    // Bottom crate
    b.rect(2, 9, 12, 9, P.wood);
    b.rect(3, 10, 10, 2, P.woodHi);
    b.line(3, 10, 12, 17, P.woodMid);
    b.strokeRect(2, 9, 12, 9, P.outline);
    // Upper offset crate
    b.rect(7, 3, 10, 8, P.woodHi);
    b.rect(8, 5, 8, 5, P.wood);
    b.line(8, 4, 15, 9, P.woodDark);
    b.strokeRect(7, 3, 10, 8, P.outline);
    sprites.crates = { buf: b, footY: 18 };
  }

  // Pair of Oak Tavern Barrels with Iron Hoops (20×18)
  {
    const b = new PixelBuffer(20, 18);
    b.addGroundShadow(10, 16, 8, 2, 60);
    for (const [bx, by] of [[2, 5], [10, 7]]) {
      b.roundRect(bx, by, 8, 10, P.woodMid);
      b.rect(bx + 1, by + 1, 3, 8, P.wood);
      b.rect(bx, by + 2, 8, 1, P.iron);
      b.rect(bx, by + 7, 8, 1, P.iron);
      b.strokeRect(bx, by, 8, 10, P.outline);
    }
    sprites.barrel_pair = { buf: b, footY: 16 };
  }

  // Cozy Striped Garden Hammock (32×20)
  {
    const b = new PixelBuffer(32, 20);
    b.addGroundShadow(16, 17, 12, 3, 52);
    // Wooden posts
    b.rect(2, 4, 3, 14, P.woodDark);
    b.rect(27, 4, 3, 14, P.woodDark);
    // Curved striped cloth sling
    for (let x = 5; x <= 26; x++) {
      const t = (x - 15.5) / 11;
      const cy = Math.round(13 - t * t * 5);
      const col = Math.floor(x / 3) % 2 === 0 ? P.creamHi : P.petalRed;
      b.rect(x, cy - 2, 1, 5, col);
      b.set(x, cy + 2, P.velvetDark);
    }
    b.applyOutline(P.outline);
    sprites.hammock = { buf: b, footY: 17 };
  }

  // Grand Timber & Lantern Town Gate Welcome Arch (64×36, walkable underneath!)
  {
    const b = new PixelBuffer(64, 36);
    // Left & right carved pillars
    for (const px of [3, 55]) {
      b.rect(px, 11, 6, 23, P.woodMid);
      b.rect(px + 1, 11, 2, 22, P.woodHi);
      b.strokeRect(px, 11, 6, 23, P.outline);
      b.addGroundShadow(px + 3, 34, 4, 2, 60);
    }
    // Crossbeam & miniature shingle roof cap
    b.rect(2, 9, 60, 5, P.woodDark);
    b.rect(3, 10, 58, 2, P.woodHi);
    b.strokeRect(2, 9, 60, 5, P.outline);
    drawShingleRoof(b, 1, 1, 62, 9, {
      hi: P.roofRedHi,
      base: P.roofRed,
      shade: P.roofRedShade,
      dark: P.roofRedDark,
    }, { pitch: 5, shingleW: 6, shingleH: 3 });
    // Center hanging Vega welcome pennant & twin glowing lanterns
    b.rect(24, 14, 16, 7, P.velvetRed);
    b.rect(26, 16, 12, 3, P.brassHi);
    b.strokeRect(24, 14, 16, 7, P.outline);
    for (const lx of [12, 48]) {
      b.rect(lx, 14, 4, 5, P.outline);
      b.rect(lx + 1, 15, 2, 3, P.glowWarm);
      b.set(lx + 1, 15, P.glowCore);
    }
    sprites.town_arch = {
      buf: b,
      footY: 34,
      lights: [{ x: 32, y: 16, radius: 48, color: P.glowWarm, intensity: 0.9 }],
    };
  }

  return sprites;
}

// ============================================================================
// 4. 8 Hand-Crafted 16×16 Collectible Work-to-Town Trophies
// ============================================================================
function buildTrophies() {
  const map = {
    O: P.outline,
    W: P.creamHi,
    C: P.cream,
    G: P.glowCore,
    Y: P.glowWarm,
    A: P.glowAmber,
    B: P.brassHi,
    b: P.brassDark,
    T: P.roofTealHi,
    t: P.roofTeal,
    E: P.grassHi,
    e: P.grassMid,
    R: P.petalRed,
    r: P.velvetRed,
    K: P.woodHi,
    k: P.woodMid,
    d: P.woodDark,
    S: P.waterHi,
    s: P.water,
    F: P.waterFoam,
    X: P.crystalGlow,
    P: P.parchment,
    I: P.ironHi,
    i: P.iron,
    M: P.glowOrange,
  };

  const patterns = {
    // 1. 通宵台灯 (Emerald banker's lamp with warm golden glow)
    all_nighter_lamp: [
      "......OOOO......",
      "....OOTTTTOO....",
      "...OTTTTTTTTO...",
      "..OTttTTTTttTO..",
      "..OOOOOOOOOOOO..",
      "...OOGGGGGGOO...",
      "....OOYYYYOO....",
      "......OBbO......",
      "......OBbO......",
      "......OBbO......",
      ".....OOBbOO.....",
      "....OBBBBBBO....",
      "...OBbBBBBbBO...",
      "...OOOOOOOOOO...",
      "................",
      "................",
    ],
    // 2. 502 捉虫标本瓶 (Corked glass jar with cute glowing firefly beetle)
    bug_jar: [
      ".....OOOOOO.....",
      ".....OKkkKO.....",
      "....OOOOOOOO....",
      "...OFFFFFFFFO...",
      "..OFSsSSSSsSFO..",
      "..OFsSGGGGSsFO..",
      "..OFSGYGGYGSFO..",
      "..OFSGOYYOGSFO..",
      "..OFSGEEEEGSFO..",
      "..OFSsGYYGsSFO..",
      "..OFsSSSSSSsFO..",
      "..OFSsSSSSsSFO..",
      "...OFFFFFFFFO...",
      "....OOOOOOOO....",
      "................",
      "................",
    ],
    // 3. 微型网页画框 (Ornate golden easel frame with miniature webpage UI)
    web_frame: [
      "......OOOO......",
      "..OOOOOOOOOOOO..",
      ".OBBBBBBBBBBBBO.",
      ".OBRRYSSSSSSbBO.",
      ".OBWWWWWWWWWWbO.",
      ".OBWSSSOWWWWKbO.",
      ".OBWSSSOWWWWKbO.",
      ".OBWWWWWWWWWWbO.",
      ".OBWEEOWRRWWKbO.",
      ".OBWEEOWRRWWKbO.",
      ".OBbbbbbbbbbbbO.",
      "..OOOOOOOOOOOO..",
      "....OdO..OdO....",
      "...OdO....OdO...",
      "...OO......OO...",
      "................",
    ],
    // 4. 金羽卷轴 (Parchment scroll with crimson wax seal & golden quill)
    golden_scroll: [
      "..........OOO...",
      ".........OBGBO..",
      "..OOOOOOOBBBO...",
      ".OPPPPPPOBBO....",
      ".OPdddPPBBO.....",
      ".OPPPPPBBO......",
      ".OPddPOrrO......",
      ".OPPPORrRO......",
      ".OPPPPOrrO......",
      ".OPdddPPPO......",
      ".OPPPPPPPPO.....",
      "..OOOOOOOOO.....",
      "....OBbBO.......",
      "....OOOOO.......",
      "................",
      "................",
    ],
    // 5. 咖啡之冠 (Gilded ceramic mug with tiny golden crown & warm steam)
    coffee_crown: [
      "....O..OO..O....",
      "....OBOBBOBO....",
      "....OBBBBBBO....",
      "....OOOOOOOO....",
      "...OWWWWWWWWO...",
      "...OWWddddWWOOO.",
      "...OWCCCCCCWO.WO",
      "...OWCBBBBCWO.WO",
      "...OWCBYBBCWO.WO",
      "...OWCCCCCCWOOO.",
      "...OWCCCCCCWO...",
      "....OWWWWWWO....",
      "...OOOOOOOOOO...",
      "..OBBBBBBBBBBO..",
      "...OOOOOOOOOO...",
      "................",
    ],
    // 6. 织星罗盘 (Ornate brass astrolabe compass with turquoise star needle)
    star_compass: [
      "......OOOO......",
      ".....OBBBBO.....",
      "...OOBBbbBBOO...",
      "..OBBSSSSSSBBO..",
      ".OBBSsSXXSsSBBO.",
      ".OBBSsXXXXsSBBO.",
      ".OBBSXXGGXXSBBO.",
      ".OBBSsXXXXsSBBO.",
      ".OBBSsSXXSsSBBO.",
      "..OBBSSSSSSBBO..",
      "...OOBbbbbBOO...",
      ".....OOOOOO.....",
      "................",
      "................",
      "................",
      "................",
    ],
    // 7. 橘猫玩偶 (Adorable plump orange tabby cat plushie with red bow!)
    cat_plush: [
      "...OO......OO...",
      "..OAAO....OAAO..",
      "..OAYOOOOOOYAO..",
      "..OAAAMMMAAAAO..",
      ".OAAAAAAAAAAAAO.",
      ".OAAOAAYYAAOAAO.",
      ".OAAAARRRRAAAAO.",
      "..OAAWWWWWWAAO..",
      "...OORrRRrROO...",
      "..OAAARrrRAAAO..",
      "..OAAAWWWWAAAO..",
      "..OAAAWWWWAAAO..",
      "...OAAWWWWAAO...",
      "...OOAAOOAAOO...",
      "....OO....OO....",
      "................",
    ],
    // 8. 丰收烟花箱 (Festive red-and-gold firework rocket crate)
    firework_box: [
      "...OO..OO..OO...",
      "..ORROOYYOOSSO..",
      "..ORROOYYOOSSO..",
      "..OWWOOWWOOWWO..",
      "..ORROOYYOOSSO..",
      ".OOOOOOOOOOOOOO.",
      ".ORRRRRRRRRRRRO.",
      ".ORBBBBBBBBBBRO.",
      ".ORrRRRRRRRRrRO.",
      ".ORrBBGYYGBBrRO.",
      ".ORrRRRRRRRRrRO.",
      ".ORBBBBBBBBBBRO.",
      ".ORrrrrrrrrrrRO.",
      ".OOOOOOOOOOOOOO.",
      "................",
      "................",
    ],
  };

  const trophies = {};
  for (const id of TROPHY_ICON_IDS) {
    const b = new PixelBuffer(16, 16);
    b.drawPattern(0, 0, patterns[id], map);
    trophies[id] = b;
  }
  return trophies;
}

// ============================================================================
// 5. Atlas Packer (1px Extruded Tile Grid + Shelf-Packed Sprites & Trophies)
// ============================================================================
function packAtlas({ tiles, animatedTiles, sprites, trophies }) {
  const ATLAS_W = 512;
  const CELL = TILE + EXTRUDE * 2; // 18px per extruded tile cell
  const tileCols = Math.floor((ATLAS_W - 4) / CELL);

  // Collect all 16×16 tiles to extrude
  const tileEntries = [];
  for (const [name, buf] of Object.entries(tiles)) {
    tileEntries.push({ kind: "tile", name, buf });
  }
  for (const [name, anim] of Object.entries(animatedTiles)) {
    anim.frames.forEach((buf, fi) => {
      tileEntries.push({ kind: "animTile", name, frameIdx: fi, fps: anim.fps, buf });
    });
  }

  // First pass: calculate total height needed
  const tileRows = Math.ceil(tileEntries.length / tileCols);
  let cursorY = 4 + tileRows * CELL + 8;

  // Trophy row (8 × 16×16 with 2px padding)
  const trophyRowY = cursorY;
  cursorY += 20;

  // Shelf-pack all sprites (buildings + animation frames + props) sorted by descending height
  const spriteDrawItems = [];
  for (const [name, entry] of Object.entries(sprites)) {
    if (entry.frames && entry.frames.length > 1) {
      entry.frames.forEach((fbuf, fi) => {
        spriteDrawItems.push({ name, frameIdx: fi, entry, buf: fbuf });
      });
    } else {
      spriteDrawItems.push({ name, frameIdx: -1, entry, buf: entry.buf });
    }
  }
  spriteDrawItems.sort((a, b) => b.buf.h - a.buf.h || b.buf.w - a.buf.w);

  const PAD = 2;
  let sx = PAD;
  let sy = cursorY;
  let shelfH = 0;
  const placedSprites = [];
  for (const item of spriteDrawItems) {
    if (sx + item.buf.w + PAD > ATLAS_W) {
      sx = PAD;
      sy += shelfH + PAD;
      shelfH = 0;
    }
    placedSprites.push({ ...item, x: sx, y: sy });
    sx += item.buf.w + PAD;
    if (item.buf.h > shelfH) shelfH = item.buf.h;
  }
  const atlasH = Math.ceil((sy + shelfH + PAD) / 16) * 16;

  // Allocate final atlas buffer
  const atlas = new PixelBuffer(ATLAS_W, atlasH);
  const manifest = {
    version: 1,
    image: "/town/town-atlas.png",
    width: ATLAS_W,
    height: atlasH,
    tileSize: TILE,
    extrude: EXTRUDE,
    palette: { ...P },
    tiles: {},
    animatedTiles: {},
    sprites: {},
    trophies: {},
  };

  // Blit extruded tiles
  tileEntries.forEach((te, i) => {
    const col = i % tileCols;
    const row = Math.floor(i / tileCols);
    const cx = 2 + col * CELL;
    const cy = 4 + row * CELL;
    const ix = cx + EXTRUDE;
    const iy = cy + EXTRUDE;

    // Blit inner 16×16
    atlas.blit(te.buf, ix, iy);
    // 1px Extrude edges outward (zero seam bleeding during Canvas scaling!)
    for (let x = 0; x < TILE; x++) {
      atlas.set(ix + x, iy - 1, te.buf.getPixel(x, 0));
      atlas.set(ix + x, iy + TILE, te.buf.getPixel(x, TILE - 1));
    }
    for (let y = 0; y < TILE; y++) {
      atlas.set(ix - 1, iy + y, te.buf.getPixel(0, y));
      atlas.set(ix + TILE, iy + y, te.buf.getPixel(TILE - 1, y));
    }
    // Extrude 4 corners
    atlas.set(ix - 1, iy - 1, te.buf.getPixel(0, 0));
    atlas.set(ix + TILE, iy - 1, te.buf.getPixel(TILE - 1, 0));
    atlas.set(ix - 1, iy + TILE, te.buf.getPixel(0, TILE - 1));
    atlas.set(ix + TILE, iy + TILE, te.buf.getPixel(TILE - 1, TILE - 1));

    const rect = { x: ix, y: iy, w: TILE, h: TILE };
    if (te.kind === "tile") {
      manifest.tiles[te.name] = rect;
    } else {
      if (!manifest.animatedTiles[te.name]) {
        manifest.animatedTiles[te.name] = { frames: [], fps: te.fps };
      }
      manifest.animatedTiles[te.name].frames[te.frameIdx] = rect;
    }
  });

  // Blit 8 collectible trophies
  let tx = 4;
  for (const id of TROPHY_ICON_IDS) {
    const tbuf = trophies[id];
    atlas.blit(tbuf, tx, trophyRowY);
    manifest.trophies[id] = { x: tx, y: trophyRowY, w: 16, h: 16 };
    tx += 18;
  }

  // Blit buildings & props
  for (const ps of placedSprites) {
    atlas.blit(ps.buf, ps.x, ps.y);
    const rect = { x: ps.x, y: ps.y, w: ps.buf.w, h: ps.buf.h };
    if (ps.frameIdx === -1) {
      const m = { ...rect };
      if (ps.entry.footY !== undefined) m.footY = ps.entry.footY;
      if (ps.entry.roofSplitY !== undefined) m.roofSplitY = ps.entry.roofSplitY;
      if (ps.entry.footprint) m.footprint = ps.entry.footprint;
      if (ps.entry.lights) m.lights = ps.entry.lights;
      manifest.sprites[ps.name] = m;
    } else {
      if (!manifest.sprites[ps.name]) {
        const m = { ...rect, frames: [], fps: ps.entry.fps ?? 3 };
        if (ps.entry.footY !== undefined) m.footY = ps.entry.footY;
        if (ps.entry.roofSplitY !== undefined) m.roofSplitY = ps.entry.roofSplitY;
        if (ps.entry.footprint) m.footprint = ps.entry.footprint;
        if (ps.entry.lights) m.lights = ps.entry.lights;
        manifest.sprites[ps.name] = m;
      }
      manifest.sprites[ps.name].frames[ps.frameIdx] = rect;
      if (ps.frameIdx === 0) {
        manifest.sprites[ps.name].x = rect.x;
        manifest.sprites[ps.name].y = rect.y;
      }
    }
  }

  return { atlas, manifest };
}

// ============================================================================
// 6. Full 40×26 Town Map Visual QA Preview Renderer
// ============================================================================
async function renderMapPreview(atlas, manifest, outPath, scale = 2, showTrophies = true) {
  const map = TOWN_MAP;
  const world = new PixelBuffer(map.width, map.height);

  // L0 + L1: Static ground, animated water frame 0, and ground overlay
  for (let ty = 0; ty < map.rows; ty++) {
    for (let tx = 0; tx < map.cols; tx++) {
      const i = ty * map.cols + tx;
      const gKey = map.ground[i];
      const gRect = manifest.tiles[gKey];
      if (gRect) {
        world.blit(atlas, tx * TILE, ty * TILE, gRect.x, gRect.y, gRect.w, gRect.h);
      }
      const wKey = map.water[i];
      if (wKey && manifest.animatedTiles[wKey]) {
        const wr = manifest.animatedTiles[wKey].frames[0];
        world.blit(atlas, tx * TILE, ty * TILE, wr.x, wr.y, wr.w, wr.h);
      }
      const oKey = map.overlay[i];
      if (oKey && manifest.tiles[oKey]) {
        const or = manifest.tiles[oKey];
        world.blit(atlas, tx * TILE, ty * TILE, or.x, or.y, or.w, or.h);
      }
    }
  }

  // L2: Y-Sorted buildings & props (identical sorting order to town-engine.js!)
  const drawables = [];
  for (const b of map.buildings) {
    const sp = manifest.sprites[b.sprite];
    if (!sp) continue;
    drawables.push({
      footY: b.footY,
      x: b.tileX * TILE,
      y: b.tileY * TILE,
      rect: sp,
      isTrophyPavilion: b.id === "trophy_pavilion",
    });
  }
  for (const p of map.props) {
    const sp = manifest.sprites[p.sprite];
    if (!sp) continue;
    drawables.push({ footY: p.footY, x: p.x, y: p.y, rect: sp });
  }
  drawables.sort((a, b) => a.footY - b.footY || a.x - b.x);

  for (const d of drawables) {
    world.blit(atlas, d.x, d.y, d.rect.x, d.rect.y, d.rect.w, d.rect.h);
    // Showcase all 8 Work-to-Town collectible trophies cleanly perched on their velvet pedestals!
    if (d.isTrophyPavilion && showTrophies) {
      map.trophyPedestals.forEach((ped, idx) => {
        const tId = TROPHY_ICON_IDS[idx];
        const tr = manifest.trophies[tId];
        if (tr) {
          world.blit(atlas, ped.x - 8, ped.y - 14, tr.x, tr.y, tr.w, tr.h);
        }
      });
    }
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  await sharp(Buffer.from(world.data), {
    raw: { width: world.w, height: world.h, channels: 4 },
  })
    .resize(world.w * scale, world.h * scale, { kernel: sharp.kernel.nearest })
    .png()
    .toFile(outPath);
}

// ============================================================================
// CLI Entry Point
// ============================================================================
async function main() {
  const args = process.argv.slice(2);
  let previewPath = "";
  let scale = 2;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--preview" && args[i + 1]) previewPath = args[++i];
    if (args[i] === "--scale" && args[i + 1]) scale = Math.max(1, parseInt(args[++i], 10) || 2);
  }

  const { tiles, animatedTiles } = buildTerrainTiles();
  const buildingSprites = buildHeroBuildings();
  const propSprites = buildProps();
  const trophies = buildTrophies();

  const { atlas, manifest } = packAtlas({
    tiles,
    animatedTiles,
    sprites: { ...buildingSprites, ...propSprites },
    trophies,
  });

  fs.mkdirSync(OUT_DIR, { recursive: true });
  await sharp(Buffer.from(atlas.data), {
    raw: { width: atlas.w, height: atlas.h, channels: 4 },
  })
    .png({ compressionLevel: 9 })
    .toFile(ATLAS_PNG);

  fs.writeFileSync(ATLAS_JSON, JSON.stringify(manifest, null, 2) + "\n", "utf8");

  console.log(
    `Built ${path.relative(ROOT, ATLAS_PNG)} (${atlas.w}×${atlas.h}) + ${path.relative(ROOT, ATLAS_JSON)}: ` +
      `${Object.keys(manifest.tiles).length} tiles, ${Object.keys(manifest.animatedTiles).length} animTiles, ` +
      `${Object.keys(manifest.sprites).length} sprites, ${Object.keys(manifest.trophies).length} trophies`,
  );

  if (previewPath) {
    await renderMapPreview(atlas, manifest, previewPath, scale, true);
    console.log(`Rendered ${scale}× preview → ${previewPath}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
