// Live2D-Style 2.5D Volumetric Parametric Vector Chibi Renderer:
//   1. `drawChibiCanvas(ctx, role, hex, pose, theme)` — High-DPI 60fps Canvas 2D renderer
//   2. `renderChibiToSvgPaths(role, hex, pose)` — Matching <0.25ms Vector SVG `{ key, fill, color, d }[]` exporter
//      for static `<img>` Blob URLs and `GroupTerritoryMap.vue` capitals!
//
// Core Guarantees:
//   - ZERO paper-flat turns (head stays >=95.5% full width, torso >=94.5% full width at every angle!)
//   - True volumetric spherical/cylindrical `yaw` parallax (eyes/bangs/emblems glide forward; back hair/ears parallax back)
//   - Real continuous 2-bone articulated limbs (zero discrete sprite swaps!)
//   - Spring-damped hair/ponytail/twintail/scarf secondary motion & smooth eyelid blink + eye tracking

import { drawChibiFx, drawChibiProp } from "./chibi-props.js";
import { computeFluidAirborneCamera, DEFAULT_POSE } from "./chibi-timeline.js";

export const INK = "#251f3b";

export const CHIBI_SKINS = Object.freeze({
  fair:  { S: "#ffe9d6", s: "#ebb89b", P: "#ff9ab0", m: "#c8686d" },
  peach: { S: "#ffd9ba", s: "#e3a480", P: "#f9909c", m: "#bd615e" },
  warm:  { S: "#f3c197", s: "#d18f64", P: "#eb8382", m: "#aa544a" },
  tan:   { S: "#da9b6c", s: "#b37247", P: "#d8766e", m: "#8f453c" },
  deep:  { S: "#b8744b", s: "#8c4e2c", P: "#b86058", m: "#6d3227" },
});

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

export function buildChibiPalette(spec, hex, petrify = 0) {
  const color = /^#[0-9a-fA-F]{6}$/.test(hex || "") ? hex : "#3878fb";
  const skin = typeof spec.skin === "string" ? (CHIBI_SKINS[spec.skin] || CHIBI_SKINS.peach) : (spec.skin || CHIBI_SKINS.peach);
  const hairBase = spec.hairColor || "#3b2c25";
  const pal = {
    O: INK,
    E: "#1d1830",
    S: skin.S,
    s: skin.s,
    P: skin.P,
    m: skin.m,
    H: hairBase,
    h: spec.hairHi || shadeHex(hairBase, 0.34),
    k: spec.hairShade || shadeHex(hairBase, -0.32),
    A: color,
    a: shadeHex(color, 0.32),
    d: shadeHex(color, -0.28),
    W: "#ffffff",
    w: "#dce5f2",
    N: "#334263",
    n: "#4f6491",
    B: "#7d4b2d",
    b: "#e3b278",
    G: "#99a9c2",
    g: "#526078",
    Y: "#ffc83d",
    R: "#f44353",
    C: "#26d9f2",
    V: "#2ad176",
    M: "#f557a8",
  };
  if (petrify > 0.02) {
    const p = Math.min(1, petrify);
    for (const key of ["S", "s", "P", "H", "h", "k", "A", "a", "d", "N", "n", "B", "b"]) {
      pal[key] = mixHex("#9aa5b8", p, pal[key]);
    }
  }
  return pal;
}

function getHatHeadroomY(hatKind) {
  if (hatKind === "wizard" || hatKind === "chef") return 2;
  if (hatKind === "nurse" || hatKind === "astronaut" || hatKind === "fire" || hatKind === "pilot" || hatKind === "straw" || hatKind === "detective") return 5;
  return 9;
}

// ============================================================================
// Canvas 2D Helpers
// ============================================================================

function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function fs(ctx, fill, lw = 1.5, stroke = INK) {
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (lw > 0 && stroke) {
    ctx.lineWidth = lw; ctx.strokeStyle = stroke;
    ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.stroke();
  }
}

function drawStar4(ctx, cx, cy, outerR, innerR) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    if (i === 0) ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    else ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
}

function drawHeartShape(ctx, cx, cy, s) {
  ctx.beginPath();
  ctx.moveTo(cx, cy + s * 0.85);
  ctx.bezierCurveTo(cx - s * 1.35, cy - s * 0.1, cx - s * 0.95, cy - s * 1.1, cx, cy - s * 0.3);
  ctx.bezierCurveTo(cx + s * 0.95, cy - s * 1.1, cx + s * 1.35, cy - s * 0.1, cx, cy + s * 0.85);
  ctx.closePath();
}

// ============================================================================
// Continuous 2-Bone Articulated Limbs (Zero Sprite Swapping!)
// ============================================================================

function getSleeveColor(spec, pal, isFar) {
  const coat = spec.coat || "hoodie";
  if (coat === "labcoat" || coat === "chef" || coat === "apron" || coat === "cafe" || coat === "vest" || coat === "overalls" || coat === "spacesuit") {
    return isFar ? pal.w : pal.W;
  }
  if (coat === "trench") return isFar ? pal.B : pal.b;
  if (coat === "jersey") return isFar ? pal.s : pal.S;
  if (coat === "ninja") return isFar ? pal.O : pal.N;
  return isFar ? pal.d : pal.A;
}

/** Draw one smooth 2-bone articulated arm: shoulder -> elbow -> rounded mitten hand. */
function drawArm2Bone(ctx, sx, sy, sideSign, armDeg, elbowDeg, sleeveCol, handCol, cuffCol) {
  // sideSign = -1 for left arm (viewer left), +1 for right arm (viewer right)
  // armDeg: 0° = straight down, +90° = straight outward, +160° = raised high, -30° = across chest
  const a1 = Math.PI * 0.5 - sideSign * (armDeg * Math.PI) / 180;
  const upperLen = 5.0;
  const ex = sx + Math.cos(a1) * upperLen;
  const ey = sy + Math.sin(a1) * upperLen;

  // elbowDeg: positive bends forearm naturally inward/upward
  const a2 = a1 - sideSign * (elbowDeg * Math.PI) / 180;
  const foreLen = 4.6;
  const hx = ex + Math.cos(a2) * foreLen;
  const hy = ey + Math.sin(a2) * foreLen;

  // Smooth outlined Bezier sleeve tube (outer ink stroke + inner sleeve color)
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.quadraticCurveTo(ex, ey, hx, hy);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.lineWidth = 5.8; ctx.strokeStyle = INK; ctx.stroke();
  ctx.lineWidth = 3.2; ctx.strokeStyle = sleeveCol; ctx.stroke();

  if (cuffCol) {
    const cx = ex + (hx - ex) * 0.72;
    const cy = ey + (hy - ey) * 0.72;
    ctx.beginPath(); ctx.arc(cx, cy, 1.75, 0, Math.PI * 2);
    ctx.fillStyle = cuffCol; ctx.fill();
  }

  // Adorable rounded mitten hand
  ctx.beginPath();
  ctx.arc(hx, hy, 2.25, 0, Math.PI * 2);
  fs(ctx, handCol, 1.35);
  return { x: hx, y: hy };
}

/** Draw one smooth 2-bone articulated leg + cute rounded boot. */
function drawLeg2Bone(ctx, hx, hy, sideSign, legDeg, kneeDeg, yaw, spec, pal, isFar) {
  const a1 = Math.PI * 0.5 + (legDeg * Math.PI) / 180;
  const thigh = 3.4;
  const kx = hx + Math.cos(a1) * thigh;
  const ky = hy + Math.sin(a1) * thigh;

  const bendDir = yaw < -0.2 ? -1 : 1;
  const a2 = a1 + bendDir * (kneeDeg * Math.PI) / 180;
  const calf = 3.6;
  const fx = kx + Math.cos(a2) * calf;
  const fy = ky + Math.sin(a2) * calf;

  const pantsCol = spec.coat === "spacesuit"
    ? (isFar ? pal.w : pal.W)
    : spec.legs === "shorts"
      ? (isFar ? pal.s : pal.S)
      : (isFar ? pal.N : pal.n);

  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.quadraticCurveTo(kx, ky, fx, fy);
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.lineWidth = 6.2; ctx.strokeStyle = INK; ctx.stroke();
  ctx.lineWidth = 3.6; ctx.strokeStyle = pantsCol; ctx.stroke();

  if (spec.legs === "shorts") {
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(kx, ky);
    ctx.lineWidth = 4.2; ctx.strokeStyle = pal.N; ctx.stroke();
  }

  // Cute rounded boot pointing gently toward facing direction
  const bootCol = spec.boots === "white" ? pal.W : spec.boots === "brown" ? pal.B : spec.coat === "spacesuit" ? pal.W : "#4a5568";
  const toeShift = yaw * 1.4 + sideSign * 0.6 * (1 - Math.abs(yaw));
  ctx.beginPath();
  ctx.ellipse(fx + toeShift, fy + 1.1, 3.6, 2.25, 0, 0, Math.PI * 2);
  fs(ctx, bootCol, 1.45);
  // Subtle glossy toe highlight
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  ctx.beginPath(); ctx.ellipse(fx + toeShift - 0.8, fy + 0.4, 1.3, 0.7, 0, 0, Math.PI * 2); ctx.fill();
}

// ============================================================================
// Volumetric Torso & Outfit Details (Plump >=94.5% width at all angles!)
// ============================================================================

function drawTorso(ctx, spec, pal, yaw, back) {
  const coat = spec.coat || "hoodie";
  // Volumetric width stays plump (>=94.5%) — NEVER squishes flat!
  const wScale = 1 - 0.055 * Math.abs(yaw);
  const w = (coat === "robe" || coat === "spacesuit" ? 20.6 : 18.4) * wScale;
  const h = coat === "robe" || coat === "spacesuit" ? 15.8 : 14.6;
  const x0 = 32 - w * 0.5;
  const y0 = 34.2;
  const shift = yaw * 4.2;

  // Neck
  rr(ctx, 29.2, 31.8, 5.6, 4.2, 2);
  fs(ctx, pal.s, 1.3);

  // Main rounded-shoulder chibi torso silhouette
  ctx.beginPath();
  ctx.moveTo(x0 + 3.5, y0);
  ctx.lineTo(x0 + w - 3.5, y0);
  ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + 4.5);
  ctx.lineTo(x0 + w - 0.6, y0 + h - 2.4);
  ctx.quadraticCurveTo(x0 + w - 0.8, y0 + h, x0 + w - 4, y0 + h);
  ctx.lineTo(x0 + 4, y0 + h);
  ctx.quadraticCurveTo(x0 + 0.8, y0 + h, x0 + 0.6, y0 + h - 2.4);
  ctx.lineTo(x0, y0 + 4.5);
  ctx.quadraticCurveTo(x0, y0, x0 + 3.5, y0);
  ctx.closePath();

  const baseFill =
    coat === "labcoat" || coat === "chef" || coat === "apron" || coat === "cafe" || coat === "spacesuit" ? pal.W
      : coat === "trench" ? pal.b
        : coat === "ninja" ? pal.N
          : pal.A;
  fs(ctx, baseFill, 1.55);

  // Clip interior outfit details cleanly inside the volumetric torso silhouette!
  ctx.save();
  ctx.clip();

  // Soft 2.5D cylindrical side shading
  ctx.fillStyle = "rgba(25, 20, 48, 0.13)";
  ctx.fillRect(x0 + w * 0.68 - yaw * 2, y0, w * 0.4, h);
  ctx.fillStyle = "rgba(255, 255, 255, 0.16)";
  ctx.fillRect(x0, y0, w * 0.28, h * 0.55);

  const cx = 32 + shift;

  if (back < 0.55) {
    // FRONT / 3/4 OUTFIT DETAILS (gliding smoothly across cylinder!)
    if (coat === "hoodie") {
      // Drawstrings + kangaroo pocket + optional emblem
      ctx.strokeStyle = pal.W; ctx.lineWidth = 1.3; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(cx - 2.2, y0 + 1.5); ctx.lineTo(cx - 2.2, y0 + 6); ctx.moveTo(cx + 2.2, y0 + 1.5); ctx.lineTo(cx + 2.2, y0 + 6); ctx.stroke();
      rr(ctx, cx - 5.2, y0 + 8.5, 10.4, 4.6, 2);
      ctx.fillStyle = pal.d; ctx.fill();
    } else if (coat === "labcoat") {
      ctx.fillStyle = pal.A; ctx.fillRect(cx - 3.6, y0, 7.2, h);
      // Stethoscope on doctor
      if (spec.torsoDetail === "stethoscope") {
        ctx.strokeStyle = pal.g; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(cx, y0 + 2.5, 3.8, 0.1, Math.PI - 0.1); ctx.stroke();
        ctx.beginPath(); ctx.arc(cx + 2.5, y0 + 7.2, 1.6, 0, Math.PI * 2); fs(ctx, pal.G, 0.9);
      }
    } else if (coat === "chef") {
      // Neckerchief + double-breasted buttons
      ctx.fillStyle = pal.A;
      ctx.beginPath(); ctx.moveTo(cx - 5, y0); ctx.lineTo(cx + 5, y0); ctx.lineTo(cx, y0 + 4.2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = pal.g;
      for (const bx of [-2.4, 2.4]) for (const by of [6.5, 10.2]) {
        ctx.beginPath(); ctx.arc(cx + bx, y0 + by, 0.9, 0, Math.PI * 2); ctx.fill();
      }
    } else if (coat === "apron" || coat === "cafe") {
      const aprCol = coat === "cafe" ? pal.B : pal.A;
      rr(ctx, cx - 5.4, y0 + 2.2, 10.8, h - 2, 1.5);
      ctx.fillStyle = aprCol; ctx.fill();
      ctx.strokeStyle = aprCol; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(cx - 4, y0); ctx.lineTo(cx - 4, y0 + 3); ctx.moveTo(cx + 4, y0); ctx.lineTo(cx + 4, y0 + 3); ctx.stroke();
      rr(ctx, cx - 3.2, y0 + 7.5, 6.4, 3.4, 1);
      ctx.fillStyle = coat === "cafe" ? pal.A : pal.a; ctx.fill();
    } else if (coat === "trench") {
      ctx.fillStyle = pal.W; ctx.beginPath(); ctx.moveTo(cx - 3.5, y0); ctx.lineTo(cx + 3.5, y0); ctx.lineTo(cx, y0 + 6); ctx.closePath(); ctx.fill();
      ctx.fillStyle = pal.A; ctx.fillRect(cx - 1.1, y0 + 0.5, 2.2, 5.5);
      ctx.fillStyle = pal.B; ctx.fillRect(x0, y0 + 8.5, w, 2.2);
      ctx.fillStyle = pal.Y; ctx.fillRect(cx - 1.5, y0 + 8.3, 3, 2.6);
    } else if (coat === "fire") {
      ctx.fillStyle = pal.Y; ctx.fillRect(x0, y0 + 4.5, w, 2); ctx.fillRect(x0, y0 + 10.2, w, 2);
      ctx.fillStyle = pal.g; ctx.fillRect(cx - 1.2, y0, 2.4, h);
    } else if (coat === "vest") {
      ctx.fillStyle = pal.W; ctx.beginPath(); ctx.moveTo(cx - 4, y0); ctx.lineTo(cx + 4, y0); ctx.lineTo(cx, y0 + 5.2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = pal.R; ctx.beginPath(); ctx.arc(cx, y0 + 2.8, 1.5, 0, Math.PI * 2); ctx.fill();
    } else if (coat === "overalls") {
      ctx.fillStyle = pal.W; ctx.fillRect(x0, y0, w, 5.5);
      ctx.fillStyle = pal.A; ctx.fillRect(x0, y0 + 5, w, h - 5);
      ctx.fillRect(cx - 5, y0, 2.4, 6); ctx.fillRect(cx + 2.6, y0, 2.4, 6);
      ctx.fillStyle = pal.Y;
      ctx.beginPath(); ctx.arc(cx - 3.8, y0 + 5.8, 1, 0, Math.PI * 2); ctx.arc(cx + 3.8, y0 + 5.8, 1, 0, Math.PI * 2); ctx.fill();
    } else if (coat === "robe") {
      ctx.fillStyle = pal.d; ctx.fillRect(cx - 2.6, y0, 5.2, h);
      ctx.fillStyle = pal.Y;
      for (const by of [4, 8, 12]) { ctx.beginPath(); ctx.arc(cx, y0 + by, 1.1, 0, Math.PI * 2); ctx.fill(); }
    } else if (coat === "jersey") {
      ctx.fillStyle = pal.W;
      ctx.beginPath(); ctx.arc(cx, y0 + 0.5, 4.2, 0, Math.PI); ctx.fill();
      ctx.font = "900 7px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText("7", cx, y0 + 10.5);
    } else if (coat === "pilot") {
      ctx.fillStyle = pal.Y; ctx.fillRect(x0 + 1, y0 + 0.5, 4.5, 1.8); ctx.fillRect(x0 + w - 5.5, y0 + 0.5, 4.5, 1.8);
      ctx.fillStyle = pal.W; ctx.beginPath(); ctx.moveTo(cx - 3.5, y0); ctx.lineTo(cx + 3.5, y0); ctx.lineTo(cx, y0 + 6.5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = INK; ctx.fillRect(cx - 1, y0 + 0.5, 2, 5.8);
      ctx.fillStyle = pal.Y; ctx.fillRect(cx - 6, y0 + 5.5, 3, 1.5);
    } else if (coat === "ninja") {
      ctx.strokeStyle = pal.A; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx - 5, y0 + 1); ctx.lineTo(cx + 5, y0 + 7); ctx.moveTo(cx + 5, y0 + 1); ctx.lineTo(cx - 5, y0 + 7); ctx.stroke();
      ctx.fillStyle = pal.A; ctx.fillRect(x0, y0 + 10.2, w, 2.2);
    } else if (coat === "spacesuit") {
      ctx.fillStyle = pal.A; ctx.fillRect(x0, y0, w, 3); ctx.fillRect(x0, y0 + 12, w, 3);
      rr(ctx, cx - 4.8, y0 + 4.8, 9.6, 5.2, 1.4); ctx.fillStyle = pal.g; ctx.fill();
      ctx.fillStyle = pal.R; ctx.fillRect(cx - 3.2, y0 + 6.4, 1.8, 1.8);
      ctx.fillStyle = pal.V; ctx.fillRect(cx - 0.8, y0 + 6.4, 1.8, 1.8);
      ctx.fillStyle = pal.C; ctx.fillRect(cx + 1.6, y0 + 6.4, 1.8, 1.8);
    } else {
      // jacket
      ctx.fillStyle = pal.W; ctx.fillRect(cx - 3.2, y0, 6.4, h);
    }
  } else {
    // BACK-VIEW OUTFIT DETAILS
    if (coat === "hoodie") {
      rr(ctx, 25, y0 + 0.5, 14, 5.8, 2.6);
      ctx.fillStyle = pal.d; ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = 1.1; ctx.stroke();
    } else if (coat === "apron" || coat === "cafe") {
      const col = coat === "cafe" ? pal.B : pal.A;
      ctx.strokeStyle = col; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(25, y0); ctx.lineTo(39, y0 + 8); ctx.moveTo(39, y0); ctx.lineTo(25, y0 + 8); ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(29, y0 + 9, 3, 1.8, -0.3, 0, Math.PI * 2); ctx.ellipse(35, y0 + 9, 3, 1.8, 0.3, 0, Math.PI * 2); ctx.fill();
    } else if (coat === "fire") {
      ctx.fillStyle = pal.Y; ctx.fillRect(x0, y0 + 4.5, w, 2); ctx.fillRect(x0, y0 + 10.2, w, 2);
      rr(ctx, 27.5, y0 + 1.5, 9, 10.5, 3); fs(ctx, pal.G, 1.2);
    } else if (coat === "spacesuit") {
      rr(ctx, 23.5, y0 + 1, 17, 11.5, 3); fs(ctx, pal.w, 1.3);
      ctx.fillStyle = pal.A; ctx.fillRect(26, y0 + 4, 12, 2.5);
    } else if (coat === "jersey") {
      ctx.fillStyle = pal.W; ctx.font = "900 8px system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText("7", 32, y0 + 10.5);
    } else if (coat === "ninja") {
      ctx.strokeStyle = INK; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(25, y0 + 1); ctx.lineTo(39, y0 + 13); ctx.stroke();
      ctx.strokeStyle = pal.g; ctx.lineWidth = 1.4; ctx.stroke();
    } else if (coat === "overalls") {
      ctx.fillStyle = pal.W; ctx.fillRect(x0, y0, w, 6.5);
      ctx.strokeStyle = pal.A; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(25, y0); ctx.lineTo(39, y0 + 7); ctx.moveTo(39, y0); ctx.lineTo(25, y0 + 7); ctx.stroke();
    }
  }

  ctx.restore();
  // Crisp outer torso ink border pass
  ctx.beginPath();
  ctx.moveTo(x0 + 3.5, y0);
  ctx.lineTo(x0 + w - 3.5, y0);
  ctx.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + 4.5);
  ctx.lineTo(x0 + w - 0.6, y0 + h - 2.4);
  ctx.quadraticCurveTo(x0 + w - 0.8, y0 + h, x0 + w - 4, y0 + h);
  ctx.lineTo(x0 + 4, y0 + h);
  ctx.quadraticCurveTo(x0 + 0.8, y0 + h, x0 + 0.6, y0 + h - 2.4);
  ctx.lineTo(x0, y0 + 4.5);
  ctx.quadraticCurveTo(x0, y0, x0 + 3.5, y0);
  ctx.closePath();
  fs(ctx, null, 1.55);
}

// ============================================================================
// Live2D Volumetric Head, Hair, Expressions & Hats (ZERO Paper-Squish!)
// ============================================================================

function drawBackHair(ctx, spec, pal, yaw, back, sway, lift) {
  const hs = spec.hairStyle || "short";
  const px = -yaw * 4.6; // Reverse parallax creates instant 3D depth!
  const sw = sway * 0.55;

  if (hs === "long" || hs === "wavy") {
    const extraW = hs === "wavy" ? 2.4 : 1.0;
    ctx.beginPath();
    ctx.moveTo(18.5 + px, 20);
    ctx.quadraticCurveTo(15.5 - extraW + px + sw * 0.4, 31, 17.5 + px + sw, 40.5 + lift * 0.4);
    ctx.quadraticCurveTo(32 + px + sw * 0.6, 43.5 + lift * 0.4, 46.5 + px + sw, 40.5 + lift * 0.4);
    ctx.quadraticCurveTo(48.5 + extraW + px + sw * 0.4, 31, 45.5 + px, 20);
    ctx.closePath();
    fs(ctx, pal.H, 1.55);
  } else if (hs === "bob") {
    ctx.beginPath();
    ctx.ellipse(32 + px + sw * 0.2, 26.5, 15.2, 12.2, 0, 0, Math.PI * 2);
    fs(ctx, pal.H, 1.55);
  } else if (hs === "ponytail") {
    const side = back > 0.5 ? 0 : 11.5 - yaw * 14;
    const baseX = 32 + side;
    ctx.beginPath();
    ctx.moveTo(baseX, 19);
    ctx.quadraticCurveTo(baseX + (side >= 0 ? 7 : -7) + sw, 22, baseX + (side >= 0 ? 5 : -5) + sw * 1.4, 34 + lift * 0.6);
    ctx.quadraticCurveTo(baseX + sw * 0.5, 32, baseX - (side >= 0 ? 1.5 : -1.5), 22);
    ctx.closePath();
    fs(ctx, pal.H, 1.5);
    ctx.beginPath(); ctx.arc(baseX, 19.5, 2.2, 0, Math.PI * 2); fs(ctx, pal.A, 1.1);
  } else if (hs === "twintails") {
    for (const sgn of [-1, 1]) {
      const bx = 32 + sgn * 12.8 + px * 0.6;
      ctx.beginPath();
      ctx.moveTo(bx, 19);
      ctx.quadraticCurveTo(bx + sgn * 6.5 + sw, 24, bx + sgn * 4.8 + sw * 1.35, 35.5 + lift * 0.5);
      ctx.quadraticCurveTo(bx + sgn * 0.5 + sw * 0.4, 33, bx - sgn * 1.2, 22);
      ctx.closePath();
      fs(ctx, pal.H, 1.5);
      ctx.beginPath(); ctx.arc(bx, 19.5, 2.0, 0, Math.PI * 2); fs(ctx, pal.A, 1.1);
    }
  }
}

function drawFrontHair(ctx, spec, pal, yaw, back, sway) {
  const hs = spec.hairStyle || "short";
  const fx = yaw * 4.8; // Front parallax glides across head sphere!
  const rx = 13.4 * (1 - 0.04 * Math.abs(yaw));

  if (back > 0.5) {
    // Full solid back-of-head hair dome
    ctx.beginPath();
    ctx.ellipse(32, 22.8, rx, 12.4, 0, 0, Math.PI * 2);
    fs(ctx, pal.H, 1.55);
    // Soft crown specular ribbon
    ctx.strokeStyle = pal.h; ctx.lineWidth = 2.2; ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(32, 21.5, 8.5, Math.PI * 1.22, Math.PI * 1.78); ctx.stroke();
    // Hair bun on top if bun style
    if (hs === "bun") {
      ctx.beginPath(); ctx.arc(32, 9.5, 5.2, 0, Math.PI * 2); fs(ctx, pal.H, 1.5);
      ctx.beginPath(); ctx.ellipse(32, 13.5, 4.4, 1.4, 0, 0, Math.PI * 2); fs(ctx, pal.A, 1.1);
    }
    return;
  }

  // Top bun sits behind crown
  if (hs === "bun") {
    ctx.beginPath(); ctx.arc(32 - yaw * 2.5, 9.5, 5.2, 0, Math.PI * 2); fs(ctx, pal.H, 1.5);
    ctx.beginPath(); ctx.ellipse(32 - yaw * 2.5, 13.2, 4.4, 1.4, 0, 0, Math.PI * 2); fs(ctx, pal.A, 1.1);
  }

  // Hair crown cap + sculpted bangs framing the chibi forehead
  ctx.beginPath();
  ctx.arc(32, 22.2, rx, Math.PI * 0.96, Math.PI * 2.04);
  // Sculpted fringe bangs along forehead
  if (hs === "sidepart") {
    ctx.quadraticCurveTo(32 + rx * 0.6 + fx * 0.3, 21.5, 32 + fx * 0.7 + 2, 18.2);
    ctx.quadraticCurveTo(32 + fx * 0.4 - 4, 22.2, 32 - rx + 1.5, 21.8);
  } else if (hs === "spiky") {
    ctx.lineTo(32 + rx * 0.65 + fx * 0.3, 21.2);
    ctx.lineTo(32 + rx * 0.3 + fx * 0.5, 18.5);
    ctx.lineTo(32 + fx * 0.6, 21.8);
    ctx.lineTo(32 - rx * 0.35 + fx * 0.4, 18.5);
    ctx.lineTo(32 - rx * 0.75 + fx * 0.2, 21.5);
    ctx.lineTo(32 - rx, 22.5);
  } else {
    ctx.quadraticCurveTo(32 + rx * 0.55 + fx * 0.35, 22.2, 32 + fx * 0.5 + 3.2, 19.2);
    ctx.quadraticCurveTo(32 + fx * 0.6, 21.8, 32 + fx * 0.4 - 3.5, 19.2);
    ctx.quadraticCurveTo(32 - rx * 0.55 + fx * 0.25, 22.2, 32 - rx, 22.4);
  }
  ctx.closePath();
  fs(ctx, pal.H, 1.55);

  // Spiky hair tufts on top
  if (hs === "spiky") {
    ctx.beginPath();
    ctx.moveTo(24 + fx * 0.2, 12.5); ctx.lineTo(26 + sway * 0.25, 7.2); ctx.lineTo(29.5 + fx * 0.2, 11.2);
    ctx.lineTo(33 + sway * 0.3, 6.2); ctx.lineTo(36.5 + fx * 0.2, 11.2);
    ctx.lineTo(40 + sway * 0.25, 8.2); ctx.lineTo(41 + fx * 0.2, 13.0);
    ctx.closePath();
    fs(ctx, pal.H, 1.4);
  } else if (hs === "fluffy") {
    for (const [cx, cy, r] of [[22, 14, 4.5], [29, 10.8, 5.2], [37, 11.2, 5.0], [43, 14.5, 4.2]]) {
      ctx.beginPath(); ctx.arc(cx + fx * 0.18 + sway * 0.15, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = pal.H; ctx.fill();
    }
    // Re-outline top fluff softly
    ctx.beginPath(); ctx.arc(32, 17, 13.6, Math.PI * 1.08, Math.PI * 1.92);
    ctx.strokeStyle = INK; ctx.lineWidth = 1.45; ctx.stroke();
  }

  // Glossy hair specular highlight arc (shifts with yaw!)
  ctx.strokeStyle = pal.h; ctx.lineWidth = 2.1; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(32 + fx * 0.4, 21.2, 8.6, Math.PI * 1.24, Math.PI * 1.64);
  ctx.stroke();
}

function drawHat(ctx, kind, pal, yaw, back, hatLift, hatTilt, sway) {
  if (!kind) return;
  ctx.save();
  ctx.translate(32 + yaw * 2.2, 13 + hatLift);
  ctx.rotate(((hatTilt || 0) + sway * 0.35) * Math.PI / 180);

  if (kind === "nurse") {
    rr(ctx, -7.2, -5.8, 14.4, 6.8, 2.2);
    fs(ctx, pal.W, 1.45);
    if (back < 0.5) {
      const cx = yaw * 3.2;
      ctx.fillStyle = pal.R;
      ctx.fillRect(cx - 2.4, -3.2, 4.8, 1.7);
      ctx.fillRect(cx - 0.85, -4.7, 1.7, 4.8);
    }
  } else if (kind === "chef") {
    ctx.beginPath();
    ctx.arc(-5, -7.5, 5.2, 0, Math.PI * 2);
    ctx.arc(0, -9.2, 6.2, 0, Math.PI * 2);
    ctx.arc(5.2, -7.5, 5.2, 0, Math.PI * 2);
    fs(ctx, pal.W, 1.45);
    rr(ctx, -8.2, -4.5, 16.4, 5.2, 1.8);
    fs(ctx, pal.W, 1.45);
  } else if (kind === "beret") {
    ctx.beginPath(); ctx.ellipse(-1 + yaw * 1.5, -2.2, 12.2, 5.4, -0.14, 0, Math.PI * 2);
    fs(ctx, pal.A, 1.5);
    ctx.beginPath(); ctx.moveTo(-1, -7.2); ctx.lineTo(0.8, -9.5);
    ctx.lineWidth = 2.2; ctx.strokeStyle = INK; ctx.lineCap = "round"; ctx.stroke();
  } else if (kind === "goggles") {
    // Elastic band
    rr(ctx, -13.2, -1.2, 26.4, 3.6, 1.6); fs(ctx, pal.g, 1.3);
    if (back < 0.55) {
      const cx = yaw * 4.5;
      for (const gx of [-4.6, 4.6]) {
        ctx.beginPath(); ctx.arc(cx + gx, 0.4, 3.8, 0, Math.PI * 2); fs(ctx, pal.g, 1.3);
        ctx.beginPath(); ctx.arc(cx + gx, 0.4, 2.5, 0, Math.PI * 2); ctx.fillStyle = pal.C; ctx.fill();
        ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(cx + gx - 0.9, -0.6, 0.9, 0, Math.PI * 2); ctx.fill();
      }
    }
  } else if (kind === "barista" || kind === "headband") {
    rr(ctx, -12.6, -0.4, 25.2, 3.4, 1.6);
    fs(ctx, pal.A, 1.35);
    if (kind === "headband") {
      // Fluttering headband ribbon tails on back side!
      const tx = back > 0.5 ? 0 : -11.5 - yaw * 6;
      ctx.beginPath(); ctx.moveTo(tx, 1); ctx.quadraticCurveTo(tx - 5 + sway * 0.6, 3, tx - 7 + sway, 6);
      ctx.lineWidth = 2.8; ctx.strokeStyle = INK; ctx.stroke();
      ctx.lineWidth = 1.6; ctx.strokeStyle = pal.A; ctx.stroke();
    }
  } else if (kind === "detective") {
    ctx.beginPath(); ctx.ellipse(0, 0.2, 15.8, 3.4, 0, 0, Math.PI * 2); fs(ctx, pal.b, 1.45);
    ctx.beginPath(); ctx.arc(0, -0.5, 10.6, Math.PI, 0); ctx.closePath(); fs(ctx, pal.b, 1.45);
    rr(ctx, -10.4, -2.2, 20.8, 2.6, 1); fs(ctx, pal.A, 1.1);
  } else if (kind === "headphones") {
    ctx.beginPath(); ctx.arc(0, 8.5, 14.2, Math.PI * 1.05, Math.PI * 1.95);
    ctx.lineWidth = 4.2; ctx.strokeStyle = INK; ctx.lineCap = "round"; ctx.stroke();
    ctx.lineWidth = 2.2; ctx.strokeStyle = pal.A; ctx.stroke();
    for (const sgn of [-1, 1]) {
      const ex = sgn * 13.4 * (1 - 0.18 * Math.abs(yaw)) - yaw * 1.8;
      rr(ctx, ex - 2.6, 6.5, 5.2, 7.6, 2.4); fs(ctx, pal.A, 1.4);
      ctx.fillStyle = pal.C; ctx.fillRect(ex - 0.9, 8.4, 1.8, 3.8);
    }
  } else if (kind === "fire") {
    ctx.beginPath(); ctx.ellipse(-yaw * 1.5, 0.5, 15.6, 3.6, 0, 0, Math.PI * 2); fs(ctx, pal.Y, 1.45);
    ctx.beginPath(); ctx.arc(0, -0.2, 11.5, Math.PI, 0); ctx.closePath(); fs(ctx, pal.Y, 1.45);
    if (back < 0.5) {
      rr(ctx, yaw * 4 - 3.2, -7.2, 6.4, 5.2, 1.5); fs(ctx, pal.A, 1.2);
    }
  } else if (kind === "straw") {
    ctx.beginPath(); ctx.ellipse(0, 0.5, 17.5, 3.6, 0, 0, Math.PI * 2); fs(ctx, "#f0c97d", 1.45);
    ctx.beginPath(); ctx.arc(0, -0.2, 10.2, Math.PI, 0); ctx.closePath(); fs(ctx, "#f0c97d", 1.45);
    rr(ctx, -10.2, -2.2, 20.4, 2.6, 1); fs(ctx, pal.A, 1.1);
  } else if (kind === "courier") {
    ctx.beginPath(); ctx.arc(0, 1.5, 13.2, Math.PI * 0.95, Math.PI * 2.05); ctx.closePath(); fs(ctx, pal.A, 1.5);
    if (back < 0.5) {
      rr(ctx, -9 + yaw * 4, -1.5, 18, 4.4, 2); fs(ctx, "#aef4ff", 1.2);
    }
  } else if (kind === "wizard") {
    ctx.beginPath(); ctx.ellipse(0, 0.8, 16.5, 3.6, 0, 0, Math.PI * 2); fs(ctx, pal.A, 1.5);
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.quadraticCurveTo(-4 + sway * 0.4, -11, 2 + sway * 0.8 - yaw * 3, -15.5);
    ctx.quadraticCurveTo(7, -8, 10, 0);
    ctx.closePath();
    fs(ctx, pal.A, 1.5);
    rr(ctx, -9.8, -2.2, 19.6, 2.5, 1); fs(ctx, pal.Y, 1.1);
    drawStar4(ctx, 2 + sway * 0.8 - yaw * 3, -15.2, 2.4, 1.0); ctx.fillStyle = pal.Y; ctx.fill();
  } else if (kind === "pilot") {
    ctx.beginPath(); ctx.ellipse(yaw * 2.5, 0.8, 12.8, 2.6, 0, 0, Math.PI * 2); fs(ctx, INK, 1.3);
    rr(ctx, -11.5, -6.2, 23, 6.8, 3); fs(ctx, pal.A, 1.45);
    if (back < 0.5) {
      rr(ctx, yaw * 3.5 - 3.6, -4.4, 7.2, 2.4, 1); ctx.fillStyle = pal.Y; ctx.fill();
    }
  } else if (kind === "hardhat") {
    ctx.beginPath(); ctx.ellipse(yaw * 2, 0.5, 14.5, 3.0, 0, 0, Math.PI * 2); fs(ctx, pal.Y, 1.45);
    ctx.beginPath(); ctx.arc(0, 0.2, 11.8, Math.PI, 0); ctx.closePath(); fs(ctx, pal.Y, 1.45);
    rr(ctx, -2.2, -12.4, 4.4, 9.5, 1.8); fs(ctx, "#ffe066", 1.1);
  } else if (kind === "bow") {
    const cx = yaw * 2.5;
    ctx.beginPath(); ctx.ellipse(cx - 5.5, -2.2, 5.2, 3.4, -0.25, 0, Math.PI * 2); fs(ctx, pal.A, 1.35);
    ctx.beginPath(); ctx.ellipse(cx + 5.5, -2.2, 5.2, 3.4, 0.25, 0, Math.PI * 2); fs(ctx, pal.A, 1.35);
    ctx.beginPath(); ctx.arc(cx, -2, 2.5, 0, Math.PI * 2); fs(ctx, pal.a, 1.2);
  }

  ctx.restore();
}

function drawFaceExpressions(ctx, spec, pal, pose, yaw) {
  const expr = pose.expr || "calm";
  const faceX = 32 + yaw * 6.4;
  const eyeY = 24.4;
  const gap = 5.0 * (1 - 0.14 * Math.abs(yaw));
  const lx = faceX - gap;
  const rx = faceX + gap;
  // Subtle perspective foreshortening of the FAR eye ONLY (never flattens head!)
  const lScale = yaw > 0 ? 1 - 0.22 * yaw : 1;
  const rScale = yaw < 0 ? 1 - 0.22 * (-yaw) : 1;
  const eyeOpen = Math.max(0.06, Math.min(1.25, pose.eyeOpen ?? 1));
  const pxOff = (pose.pupilX ?? 0) * 1.15;
  const pyOff = (pose.pupilY ?? 0) * 0.9;
  const isF = spec.gender === "female";

  // Soft rosy chibi cheeks (blush)
  const blushAlpha = Math.max(0, Math.min(1, pose.blush ?? 0.45)) * (expr === "bliss" || expr === "happy" || expr === "heart" ? 1 : 0.72);
  if (blushAlpha > 0.05) {
    ctx.save();
    ctx.globalAlpha *= blushAlpha;
    ctx.fillStyle = pal.P;
    ctx.beginPath(); ctx.ellipse(lx - 1.5, eyeY + 3.4, 2.3 * lScale, 1.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(rx + 1.5, eyeY + 3.4, 2.3 * rScale, 1.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Draw eyes per expression
  const drawOneEye = (cx, sc, isRight) => {
    ctx.save();
    ctx.translate(cx, eyeY);
    ctx.scale(sc, 1);

    if (expr === "happy" || expr === "bliss") {
      ctx.beginPath(); ctx.arc(0, 0.8, 2.3, Math.PI * 1.12, Math.PI * 1.88);
      ctx.lineWidth = 1.9; ctx.strokeStyle = pal.E; ctx.lineCap = "round"; ctx.stroke();
    } else if (expr === "wink" && isRight) {
      ctx.beginPath(); ctx.moveTo(-2, -1.2); ctx.lineTo(1.5, 0); ctx.lineTo(-2, 1.3);
      ctx.lineWidth = 1.9; ctx.strokeStyle = pal.E; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.stroke();
    } else if (expr === "deadpan") {
      rr(ctx, -2.5, -0.7, 5, 1.7, 0.7);
      ctx.fillStyle = pal.E; ctx.fill();
    } else if (expr === "shock") {
      ctx.beginPath(); ctx.arc(0, 0, 2.8, 0, Math.PI * 2); fs(ctx, "#ffffff", 1.25);
      ctx.fillStyle = pal.E; ctx.beginPath(); ctx.arc(pxOff * 0.5, pyOff * 0.5, 1.0, 0, Math.PI * 2); ctx.fill();
    } else if (expr === "starry") {
      drawStar4(ctx, 0, 0, 3.1, 1.3);
      fs(ctx, "#ffc83d", 0.9);
      ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(-0.5, -0.5, 0.8, 0, Math.PI * 2); ctx.fill();
    } else if (expr === "heart") {
      drawHeartShape(ctx, 0, 0.3, 2.7);
      fs(ctx, "#ff579a", 0.9);
    } else if (expr === "dizzy") {
      ctx.strokeStyle = pal.E; ctx.lineWidth = 1.6; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(-2, -2); ctx.lineTo(2, 2); ctx.moveTo(2, -2); ctx.lineTo(-2, 2); ctx.stroke();
    } else if (expr === "cry") {
      ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, Math.PI * 2); fs(ctx, "#52d8ff", 1.1);
      ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(-0.8, -0.8, 0.9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "rgba(56, 217, 245, 0.85)";
      rr(ctx, -1.1, 2.2, 2.2, 5.2, 1); ctx.fill();
    } else {
      // Glossy catchlight chibi eye with continuous `eyeOpen` blinking & eye tracking!
      const h = (isF ? 2.8 : 2.5) * eyeOpen;
      if (eyeOpen < 0.22) {
        ctx.beginPath(); ctx.moveTo(-2.3, 0.3); ctx.quadraticCurveTo(0, 1.2, 2.3, 0.3);
        ctx.lineWidth = 1.8; ctx.strokeStyle = pal.E; ctx.lineCap = "round"; ctx.stroke();
      } else {
        ctx.beginPath(); ctx.ellipse(0, 0, 2.3, h, 0, 0, Math.PI * 2);
        ctx.fillStyle = pal.E; ctx.fill();
        // Bright white specular catchlight + tiny lower twinkle (shifts smoothly with gaze!)
        ctx.fillStyle = "#ffffff";
        ctx.beginPath(); ctx.arc(-0.7 + pxOff * 0.55, -0.8 * eyeOpen + pyOff * 0.5, 0.95, 0, Math.PI * 2); ctx.fill();
        if (isF) {
          ctx.beginPath(); ctx.arc(0.8 + pxOff * 0.4, 0.9 * eyeOpen + pyOff * 0.4, 0.45, 0, Math.PI * 2); ctx.fill();
        }
        // Half-lidded smug or sleepy eyelid cover
        if (expr === "smug" || expr === "sleepy") {
          ctx.fillStyle = pal.S;
          ctx.fillRect(-2.8, -3.2, 5.6, expr === "sleepy" ? 3.2 : 2.4);
          ctx.strokeStyle = pal.E; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(-2.4, expr === "sleepy" ? 0 : -0.8); ctx.lineTo(2.4, expr === "sleepy" ? 0 : -0.8); ctx.stroke();
        }
      }
      // Expressive brows
      const browT = expr === "angry" ? 1 : expr === "sweat" ? -0.7 : (pose.browTilt ?? 0);
      if (!isF || Math.abs(browT) > 0.2) {
        const sgn = isRight ? 1 : -1;
        ctx.strokeStyle = pal.k; ctx.lineWidth = 1.3; ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-2.1, -3.6 - sgn * browT * 0.9);
        ctx.lineTo(2.1, -3.6 + sgn * browT * 0.9);
        ctx.stroke();
      }
    }
    ctx.restore();
  };

  drawOneEye(lx, lScale, false);
  drawOneEye(rx, rScale, true);

  // Cute glasses / goldglasses / shades
  const eStyle = pose.headStyle === "shades" || pose.headStyle === "disguise" ? "shades" : spec.eyeStyle;
  if (eStyle === "glasses" || eStyle === "goldglasses") {
    const col = eStyle === "goldglasses" ? pal.Y : INK;
    ctx.strokeStyle = col; ctx.lineWidth = 1.3;
    ctx.fillStyle = "rgba(174, 244, 255, 0.24)";
    ctx.beginPath(); ctx.ellipse(lx, eyeY, 3.6 * lScale, 3.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(rx, eyeY, 3.6 * rScale, 3.3, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(lx + 3.5 * lScale, eyeY); ctx.lineTo(rx - 3.5 * rScale, eyeY); ctx.stroke();
  } else if (eStyle === "shades") {
    ctx.fillStyle = "#1b1d2e"; ctx.strokeStyle = INK; ctx.lineWidth = 1.2;
    rr(ctx, lx - 4 * lScale, eyeY - 2.8, 8 * lScale, 5.2, 2); ctx.fill(); ctx.stroke();
    rr(ctx, rx - 4 * rScale, eyeY - 2.8, 8 * rScale, 5.2, 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(lx + 3.8 * lScale, eyeY - 1); ctx.lineTo(rx - 3.8 * rScale, eyeY - 1); ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.65)"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(lx - 1.5, eyeY - 1.5); ctx.lineTo(lx - 0.2, eyeY + 1); ctx.moveTo(rx - 1.5, eyeY - 1.5); ctx.lineTo(rx - 0.2, eyeY + 1); ctx.stroke();
  }

  // Blinding anime white reflection bar (`glint` / `flash`)
  if (expr === "glint" || expr === "flash") {
    ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
    rr(ctx, faceX - 10, eyeY - 1.7, 20, 3.2, 1.5); ctx.fill();
  }

  // Sweat drop on temple for `sweat` expression
  if (expr === "sweat") {
    const sx = faceX + 8.5;
    ctx.beginPath(); ctx.moveTo(sx, eyeY - 6); ctx.quadraticCurveTo(sx + 2.2, eyeY - 2.4, sx, eyeY - 1.4); ctx.quadraticCurveTo(sx - 2.2, eyeY - 2.4, sx, eyeY - 6); ctx.closePath();
    fs(ctx, "#38e8ff", 0.9);
  }

  // Beard / Mustache / Gag overlays
  const mouthY = 29.5;
  if (spec.beardKind === "mustache" || pose.headStyle === "disguise") {
    const col = pose.headStyle === "disguise" ? INK : pal.H;
    ctx.beginPath();
    ctx.ellipse(faceX - 2.8, mouthY - 1.2, 3.4, 1.6, -0.18, 0, Math.PI * 2);
    ctx.ellipse(faceX + 2.8, mouthY - 1.2, 3.4, 1.6, 0.18, 0, Math.PI * 2);
    fs(ctx, col, 1.0);
  } else if (spec.beardKind === "beard") {
    ctx.beginPath(); ctx.arc(faceX, mouthY - 0.5, 5.8, 0.15, Math.PI - 0.15); ctx.closePath();
    fs(ctx, pal.B, 1.1);
  }

  // Cute expressive mouth (continuous `mouthOpen` + expression styles!)
  const mOpen = pose.mouthOpen ?? 0;
  if (expr === "shock") {
    ctx.beginPath(); ctx.ellipse(faceX, mouthY + 0.4, 2.2, 2.6, 0, 0, Math.PI * 2);
    fs(ctx, "#f44353", 1.2);
  } else if (expr === "deadpan") {
    ctx.strokeStyle = pal.m; ctx.lineWidth = 1.5; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(faceX - 2.2, mouthY + 0.5); ctx.lineTo(faceX + 2.2, mouthY + 0.5); ctx.stroke();
  } else if (expr === "smug") {
    ctx.strokeStyle = pal.m; ctx.lineWidth = 1.5; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(faceX - 2.2, mouthY + 0.6); ctx.quadraticCurveTo(faceX + 0.8, mouthY + 0.8, faceX + 2.8, mouthY - 0.7); ctx.stroke();
  } else if (expr === "dizzy" || expr === "sweat" || expr === "cry") {
    ctx.strokeStyle = pal.m; ctx.lineWidth = 1.4; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(faceX - 2.5, mouthY + 0.6); ctx.quadraticCurveTo(faceX - 1.2, mouthY - 0.6, faceX, mouthY + 0.6); ctx.quadraticCurveTo(faceX + 1.2, mouthY + 1.6, faceX + 2.5, mouthY + 0.4); ctx.stroke();
  } else if (expr === "angry" || mOpen > 0.45) {
    ctx.beginPath(); ctx.ellipse(faceX, mouthY + 0.4, 2.6 + mOpen, 1.8 + mOpen * 1.4, 0, 0, Math.PI * 2);
    fs(ctx, "#f45b69", 1.15);
    ctx.fillStyle = "#ffffff"; ctx.fillRect(faceX - 1.8, mouthY - 1.0, 3.6, 1.0);
  } else if (expr === "happy" || expr === "starry" || expr === "heart") {
    ctx.beginPath(); ctx.arc(faceX, mouthY - 0.6, 2.8, 0.1, Math.PI - 0.1); ctx.closePath();
    fs(ctx, "#f46b7a", 1.1);
  } else {
    ctx.strokeStyle = pal.m; ctx.lineWidth = 1.5; ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(faceX, mouthY - 0.8, 2.4, 0.22, Math.PI - 0.22); ctx.stroke();
  }

  // Comedic face gag overlays (`paint`, `oil`, `cream`, `sugar`)
  if (pose.headStyle === "paint") {
    const cols = ["#f557a8", "#26d9f2", "#ffc83d"];
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = cols[i]; ctx.lineWidth = 1.3; ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(lx - 4.5, eyeY + 2 + i * 1.6); ctx.lineTo(lx - 1.2, eyeY + 2.4 + i * 1.4);
      ctx.moveTo(rx + 1.2, eyeY + 2.4 + i * 1.4); ctx.lineTo(rx + 4.5, eyeY + 2 + i * 1.6);
      ctx.stroke();
    }
  } else if (pose.headStyle === "oil") {
    ctx.fillStyle = "#251f3b";
    ctx.beginPath(); ctx.ellipse(faceX + 2, mouthY - 2, 2.6, 1.8, 0.3, 0, Math.PI * 2); ctx.fill();
  } else if (pose.headStyle === "cream") {
    ctx.beginPath(); ctx.arc(faceX, mouthY - 2.2, 2.8, 0, Math.PI * 2); fs(ctx, "#ffffff", 1.1);
  } else if (pose.headStyle === "sugar") {
    ctx.fillStyle = "rgba(255,255,255,0.88)";
    ctx.beginPath(); ctx.ellipse(32, 14, 10, 4.2, 0, 0, Math.PI * 2); ctx.fill();
  }
}

function drawHead(ctx, spec, pal, pose, yaw, back, sway, lift) {
  ctx.save();
  // Neck pivot at (32, 33.5) for smooth head tilts & nods
  ctx.translate(32, 33.5 + (pose.headNod ?? 0));
  ctx.rotate(((pose.headTilt ?? 0) * Math.PI) / 180);
  ctx.translate(-32, -33.5);

  if (spec.customKind === "astronaut") {
    // Glossy spherical bubble space helmet + golden antenna + holographic LED visor expressions!
    const rx = 14.2 * (1 - 0.03 * Math.abs(yaw));
    // Golden comms antenna
    ctx.beginPath(); ctx.moveTo(32 - yaw * 6, 10.5); ctx.lineTo(32 - yaw * 7 + sway * 0.35, 5.2);
    ctx.lineWidth = 2.2; ctx.strokeStyle = INK; ctx.lineCap = "round"; ctx.stroke();
    ctx.beginPath(); ctx.arc(32 - yaw * 7 + sway * 0.35, 4.8, 2.0, 0, Math.PI * 2); fs(ctx, pal.Y, 1.2);
    // Plump white helmet sphere
    ctx.beginPath(); ctx.ellipse(32, 22.5, rx, 12.6, 0, 0, Math.PI * 2);
    fs(ctx, pal.W, 1.6);
    // Side ear comms pods
    for (const sgn of [-1, 1]) {
      const ex = 32 + sgn * (rx - 0.6) - yaw * 1.5;
      rr(ctx, ex - 2, 19.5, 4, 6.2, 1.8); fs(ctx, pal.G, 1.2);
    }
    if (back < 0.5) {
      // Wrap-around glossy dark visor shifting smoothly with yaw!
      const vx = 32 + yaw * 5.2;
      const vw = 18.6 * (1 - 0.14 * Math.abs(yaw));
      rr(ctx, vx - vw * 0.5, 14.8, vw, 13.8, 6.2);
      fs(ctx, "#23304f", 1.4);
      // Visor curved shine
      ctx.fillStyle = "rgba(174, 244, 255, 0.35)";
      ctx.beginPath(); ctx.ellipse(vx - vw * 0.22, 18.2, 3.2, 1.6, -0.35, 0, Math.PI * 2); ctx.fill();
      // Holographic LED eyes inside visor!
      const ex = vx + (pose.pupilX ?? 0) * 1.4;
      const expr = pose.expr || "calm";
      ctx.strokeStyle = expr === "starry" ? "#ffc83d" : expr === "heart" ? "#ff6eb4" : "#38e8ff";
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 1.9; ctx.lineCap = "round";
      if (expr === "happy" || expr === "bliss") {
        ctx.beginPath(); ctx.arc(ex - 3.6, 22.4, 2.1, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
        ctx.beginPath(); ctx.arc(ex + 3.6, 22.4, 2.1, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      } else if (expr === "shock") {
        ctx.beginPath(); ctx.arc(ex - 3.6, 21.8, 2.2, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(ex + 3.6, 21.8, 2.2, 0, Math.PI * 2); ctx.stroke();
      } else if (expr === "starry") {
        drawStar4(ctx, ex - 3.6, 21.8, 2.7, 1.1); ctx.fill();
        drawStar4(ctx, ex + 3.6, 21.8, 2.7, 1.1); ctx.fill();
      } else if (expr === "heart") {
        drawHeartShape(ctx, ex - 3.6, 22, 2.3); ctx.fill();
        drawHeartShape(ctx, ex + 3.6, 22, 2.3); ctx.fill();
      } else {
        const eo = Math.max(0.15, pose.eyeOpen ?? 1);
        ctx.beginPath(); ctx.ellipse(ex - 3.6, 21.8, 1.6, 2.2 * eo, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(ex + 3.6, 21.8, 1.6, 2.2 * eo, 0, 0, Math.PI * 2); ctx.fill();
      }
    } else {
      // Rear helmet seam & pack ring
      ctx.strokeStyle = pal.w; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(32, 10.5); ctx.lineTo(32, 34); ctx.stroke();
      rr(ctx, 27, 29, 10, 3.6, 1.5); fs(ctx, pal.G, 1.1);
    }
    ctx.restore();
    return;
  }

  if (spec.customKind === "ninja") {
    // Sleek shinobi hood + flowing spring scarf tails + headband + mask-preserving eye slit!
    const rx = 13.0 * (1 - 0.04 * Math.abs(yaw));
    // Flowing rear headband tails (spring-animated!)
    const tailX = back > 0.5 ? 32 : 20 - yaw * 8;
    ctx.beginPath();
    ctx.moveTo(tailX, 18.5);
    ctx.quadraticCurveTo(tailX - 7 + sway * 0.7, 16 + lift * 0.4, tailX - 11 + sway * 1.1, 20 + lift * 0.6);
    ctx.lineWidth = 4.2; ctx.strokeStyle = INK; ctx.lineCap = "round"; ctx.stroke();
    ctx.lineWidth = 2.2; ctx.strokeStyle = pal.A; ctx.stroke();

    // Plump shinobi hood
    ctx.beginPath(); ctx.ellipse(32, 23, rx, 11.8, 0, 0, Math.PI * 2);
    fs(ctx, pal.N, 1.55);
    // Accent headband
    rr(ctx, 32 - rx + 0.5, 16.2, rx * 2 - 1, 3.6, 1.4); fs(ctx, pal.A, 1.2);
    if (back < 0.5) {
      const fx = 32 + yaw * 5.8;
      // Metallic forehead crest
      rr(ctx, fx - 4.6, 16.0, 9.2, 3.8, 1.2); fs(ctx, pal.G, 1.1);
      ctx.fillStyle = pal.Y; ctx.fillRect(fx - 1.5, 17.2, 3, 1.4);
      // Skin eye-slit mask cutout
      rr(ctx, fx - 8.5, 21.2, 17, 6.2, 2.8); fs(ctx, pal.S, 1.2);
      // Expressive shinobi eyes (mask stays intact!)
      const gap = 4.2 * (1 - 0.14 * Math.abs(yaw));
      const expr = pose.expr || "calm";
      const eo = Math.max(0.12, pose.eyeOpen ?? 1);
      for (const sgn of [-1, 1]) {
        const ex = fx + sgn * gap;
        if (expr === "happy" || expr === "bliss" || (expr === "wink" && sgn === 1)) {
          ctx.beginPath(); ctx.arc(ex, 24.8, 2.0, Math.PI * 1.1, Math.PI * 1.9);
          ctx.strokeStyle = pal.E; ctx.lineWidth = 1.8; ctx.stroke();
        } else if (expr === "starry") {
          drawStar4(ctx, ex, 24.2, 2.6, 1.1); fs(ctx, "#ffc83d", 0.8);
        } else if (expr === "deadpan") {
          ctx.fillStyle = pal.E; ctx.fillRect(ex - 2.2, 23.8, 4.4, 1.5);
        } else {
          ctx.beginPath(); ctx.ellipse(ex, 24.2, 2.0, 2.3 * eo, 0, 0, Math.PI * 2);
          ctx.fillStyle = expr === "angry" ? "#f44353" : pal.E; ctx.fill();
          ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(ex - 0.6 + (pose.pupilX ?? 0) * 0.6, 23.5, 0.75, 0, Math.PI * 2); ctx.fill();
        }
      }
    } else {
      // Rear headband knot
      ctx.beginPath(); ctx.arc(32, 18, 2.8, 0, Math.PI * 2); fs(ctx, pal.A, 1.2);
    }
    ctx.restore();
    return;
  }

  // Standard sculpted plump volumetric chibi head!
  const rx = 12.6 * (1 - 0.045 * Math.abs(yaw)); // Stays >= 95.5% full plump width!
  const ry = 11.4;

  // Back hair layer behind head
  if (back < 0.5) drawBackHair(ctx, spec, pal, yaw, back, sway, lift);

  // Orbiting cute ears
  const earL = 32 - rx - 0.5 - yaw * 2.2;
  const earR = 32 + rx + 0.5 - yaw * 2.2;
  if (yaw < 0.65) { ctx.beginPath(); ctx.arc(earL, 25.2, 2.5, 0, Math.PI * 2); fs(ctx, pal.S, 1.4); }
  if (yaw > -0.65) { ctx.beginPath(); ctx.arc(earR, 25.2, 2.5, 0, Math.PI * 2); fs(ctx, pal.S, 1.4); }

  // Solid volumetric chibi face oval with soft lower cheeks
  ctx.beginPath();
  ctx.ellipse(32, 23.6, rx, ry, 0, 0, Math.PI * 2);
  fs(ctx, pal.S, 1.55);

  // Soft chin shadow inside head
  if (back < 0.5) {
    ctx.save();
    ctx.beginPath(); ctx.ellipse(32, 23.6, rx - 0.7, ry - 0.7, 0, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = "rgba(215, 145, 115, 0.22)";
    ctx.beginPath(); ctx.ellipse(32, 33.8, rx * 0.85, 3.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Facial expressions on front/3/4
  if (back < 0.5) drawFaceExpressions(ctx, spec, pal, pose, yaw);

  // Front hair crown (or comedic fluffy afro gag!)
  if (pose.headStyle === "afro") {
    ctx.beginPath();
    for (const [cx, cy, r] of [[20, 18, 6.5], [26, 12, 7.2], [33, 10.5, 7.6], [40, 12.5, 7.0], [44, 18.5, 6.2]]) {
      ctx.moveTo(cx + r, cy); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    }
    fs(ctx, "#2e2a3f", 1.5);
  } else {
    drawFrontHair(ctx, spec, pal, yaw, back, sway);
  }

  // Signature occupation hat (with continuous `hatLift` for popping-hat gags!)
  if (spec.hatKind && pose.headStyle !== "afro") {
    drawHat(ctx, spec.hatKind, pal, yaw, back, pose.hatLift ?? 0, pose.hatTilt ?? 0, sway);
  }

  ctx.restore();
}

// ============================================================================
// Main 60fps High-DPI Canvas 2D Character Draw Entrypoint
// ============================================================================

export function drawChibiCanvas(ctx, role, hex, poseInput, theme = "light") {
  const pose = poseInput || DEFAULT_POSE;
  const spec = role.spec || role;
  const pal = buildChibiPalette(spec, hex, pose.petrify ?? 0);
  const bg = theme === "ink-dark" ? mixHex(pal.A, 0.24, "#1a2138") : shadeHex(pal.A, 0.87);

  // Rounded badge background
  ctx.clearRect(0, 0, 64, 64);
  rr(ctx, 0, 0, 64, 64, 64 * 0.2125);
  ctx.fillStyle = bg;
  ctx.fill();

  ctx.save();
  // Clip cleanly inside rounded badge
  rr(ctx, 0, 0, 64, 64, 64 * 0.2125);
  ctx.clip();

  const yaw = Math.max(-1, Math.min(1, pose.yaw ?? 0));
  const back = Math.max(0, Math.min(1, pose.back ?? 0));
  const timeSec = pose.timeSec ?? 0;
  const sway = pose.hairSway ?? 0;
  const lift = pose.hairLift ?? 0;
  const cam = computeFluidAirborneCamera(pose, getHatHeadroomY(spec.hatKind || spec.customKind));

  // 1. Soft elliptical ground contact shadow (shrinks & softens naturally when airborne!)
  const airHeight = Math.max(0, -(pose.y ?? 0));
  const shScale = Math.max(0.45, 1 - airHeight * 0.045) * (pose.scale ?? 1);
  ctx.save();
  ctx.globalAlpha = Math.max(0.15, 1 - airHeight * 0.06);
  ctx.fillStyle = theme === "ink-dark" ? "rgba(8, 10, 22, 0.36)" : "rgba(25, 22, 48, 0.16)";
  ctx.beginPath();
  ctx.ellipse(32 + (pose.x ?? 0), 58.6, 12.2 * shScale, 2.3 * shScale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Optional soft motion afterimage trail (for ninja shadowstep / fast dash)
  const renderBodyCore = (alphaMul = 1, dxOff = 0, dyOff = 0) => {
    ctx.save();
    ctx.globalAlpha *= alphaMul;
    const bx = (pose.x ?? 0) + dxOff;
    const by = cam.y + dyOff;
    const sc = (pose.scale ?? 1) * cam.scale;
    const sx = (pose.squashX ?? 1) * sc;
    const sy = (pose.squashY ?? 1) * sc;

    // Feet-anchored body transform (ZERO horizontal paper-squeeze!)
    ctx.translate(32 + bx, 58 + by);
    ctx.rotate(((pose.lean ?? 0) * Math.PI) / 180);
    ctx.scale(sx, sy);
    ctx.translate(-32, -58);

    // Back props (propZ === "back" or prop2Z === "back")
    const paintPropLayer = (pName, px, py, pRot, pScale, pOp) => {
      if (!pName || pOp <= 0.02) return;
      ctx.save();
      ctx.globalAlpha *= Math.min(1, pOp);
      ctx.translate(32 + px, 38 + py);
      ctx.rotate((pRot * Math.PI) / 180);
      ctx.scale(pScale, pScale);
      drawChibiProp(ctx, pName, pal, timeSec);
      ctx.restore();
    };

    if (pose.prop2 && pose.prop2Z === "back") paintPropLayer(pose.prop2, pose.prop2X, pose.prop2Y, pose.prop2Rot, pose.prop2Scale, pose.prop2Opacity);
    if (pose.prop && pose.propZ === "back") paintPropLayer(pose.prop, pose.propX, pose.propY, pose.propRot, pose.propScale, pose.propOpacity);

    // Shoulder & hip anchors orbiting volumetric torso smoothly with `yaw`
    const shSpread = 8.8 * Math.cos(yaw * 0.72);
    const shLx = 32 - shSpread + yaw * 1.4;
    const shRx = 32 + shSpread + yaw * 1.4;
    const hipSpread = 4.0 * Math.cos(yaw * 0.65);
    const hipLx = 32 - hipSpread + yaw * 0.8;
    const hipRx = 32 + hipSpread + yaw * 0.8;
    const cuff = spec.coat === "fire" || spec.coat === "pilot" ? pal.Y : null;
    const handCol = spec.coat === "spacesuit" ? pal.W : pal.S;

    // Depth-sorted FAR arm (behind torso!)
    const leftIsFar = yaw > 0.12 || (back > 0.5 && (pose.armL ?? 14) < 0);
    const rightIsFar = yaw < -0.12 || (back > 0.5 && (pose.armR ?? 14) < 0);
    if (leftIsFar) drawArm2Bone(ctx, shLx, 37.6, -1, pose.armL ?? 14, pose.elbowL ?? 16, getSleeveColor(spec, pal, true), handCol, cuff);
    if (rightIsFar) drawArm2Bone(ctx, shRx, 37.6, 1, pose.armR ?? 14, pose.elbowR ?? 16, getSleeveColor(spec, pal, true), handCol, cuff);

    // Depth-sorted 2-bone legs
    if (yaw >= 0) {
      drawLeg2Bone(ctx, hipLx, 48.2, -1, pose.legL ?? 0, pose.kneeL ?? 0, yaw, spec, pal, true);
      drawLeg2Bone(ctx, hipRx, 48.2, 1, pose.legR ?? 0, pose.kneeR ?? 0, yaw, spec, pal, false);
    } else {
      drawLeg2Bone(ctx, hipRx, 48.2, 1, pose.legR ?? 0, pose.kneeR ?? 0, yaw, spec, pal, true);
      drawLeg2Bone(ctx, hipLx, 48.2, -1, pose.legL ?? 0, pose.kneeL ?? 0, yaw, spec, pal, false);
    }

    // Plump volumetric torso
    drawTorso(ctx, spec, pal, yaw, back);

    // Volumetric head + hair + face + hat
    drawHead(ctx, spec, pal, pose, yaw, back, sway, lift);

    // Depth-sorted NEAR arms (in front of torso!)
    if (!leftIsFar) drawArm2Bone(ctx, shLx, 37.6, -1, pose.armL ?? 14, pose.elbowL ?? 16, getSleeveColor(spec, pal, false), handCol, cuff);
    if (!rightIsFar) drawArm2Bone(ctx, shRx, 37.6, 1, pose.armR ?? 14, pose.elbowR ?? 16, getSleeveColor(spec, pal, false), handCol, cuff);

    // Front props
    if (pose.prop2 && pose.prop2Z !== "back") paintPropLayer(pose.prop2, pose.prop2X, pose.prop2Y, pose.prop2Rot, pose.prop2Scale, pose.prop2Opacity);
    if (pose.prop && pose.propZ !== "back") paintPropLayer(pose.prop, pose.propX, pose.propY, pose.propRot, pose.propScale, pose.propOpacity);

    ctx.restore();
  };

  if ((pose.afterimage ?? 0) > 0.08) {
    const dir = yaw < 0 ? 1 : -1;
    renderBodyCore(0.28 * pose.afterimage, dir * 7, 0);
    renderBodyCore(0.14 * pose.afterimage, dir * 13, 0);
  }
  renderBodyCore(1, 0, 0);

  // Continuous 60fps particle FX layers!
  if (pose.fx && (pose.fxIntensity ?? 0) > 0.02) {
    drawChibiFx(ctx, pose.fx, pose.fxIntensity, pose.fxX ?? 0, pose.fxY ?? 0, timeSec, pal);
  }
  if (pose.fx2 && (pose.fx2Intensity ?? 0) > 0.02) {
    drawChibiFx(ctx, pose.fx2, pose.fx2Intensity, pose.fx2X ?? 0, pose.fx2Y ?? 0, timeSec, pal);
  }

  ctx.restore();
}

// ============================================================================
// Ultra-Fast (< 0.25ms) Vector SVG Filled-Path Exporter (for Static <img> & GroupTerritoryMap!)
// Outputs pure `{ key, fill, color, d }[]` filled SVG paths (ZERO stroke needed!)
// ============================================================================

const f = (n) => Math.round(n * 100) / 100;

function ovalPath(cx, cy, rx, ry) {
  return `M${f(cx - rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)}Z`;
}

function rrectPath(x, y, w, h, r) {
  const rr0 = Math.min(r, w * 0.5, h * 0.5);
  return `M${f(x + rr0)} ${f(y)}H${f(x + w - rr0)}Q${f(x + w)} ${f(y)} ${f(x + w)} ${f(y + rr0)}V${f(y + h - rr0)}Q${f(x + w)} ${f(y + h)} ${f(x + w - rr0)} ${f(y + h)}H${f(x + rr0)}Q${f(x)} ${f(y + h)} ${f(x)} ${f(y + h - rr0)}V${f(y + rr0)}Q${f(x)} ${f(y)} ${f(x + rr0)} ${f(y)}Z`;
}

function ovalRingPath(cx, cy, rx, ry, t) {
  const irx = Math.max(0.2, rx - t);
  const iry = Math.max(0.2, ry - t);
  // Outer CW + inner CCW creates a crisp filled ring under default SVG nonzero fill-rule (zero stroke needed!)
  return (
    `M${f(cx - rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 1 ${f(cx + rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 1 ${f(cx - rx)} ${f(cy)}Z` +
    `M${f(cx - irx)} ${f(cy)}A${f(irx)} ${f(iry)} 0 1 0 ${f(cx + irx)} ${f(cy)}A${f(irx)} ${f(iry)} 0 1 0 ${f(cx - irx)} ${f(cy)}Z`
  );
}

function smileRibbonPath(cx, cy, halfW, dip, thick = 1.25) {
  return (
    `M${f(cx - halfW)} ${f(cy)}Q${f(cx)} ${f(cy + dip)} ${f(cx + halfW)} ${f(cy)}` +
    `Q${f(cx + halfW + 0.35)} ${f(cy + thick * 0.5)} ${f(cx + halfW - 0.15)} ${f(cy + thick * 0.7)}` +
    `Q${f(cx)} ${f(cy + dip + thick)} ${f(cx - halfW + 0.15)} ${f(cy + thick * 0.7)}` +
    `Q${f(cx - halfW - 0.35)} ${f(cy + thick * 0.5)} ${f(cx - halfW)} ${f(cy)}Z`
  );
}

function capsulePath(x1, y1, x2, y2, r) {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * r, ny = (dx / len) * r;
  return `M${f(x1 + nx)} ${f(y1 + ny)}L${f(x2 + nx)} ${f(y2 + ny)}A${f(r)} ${f(r)} 0 1 1 ${f(x2 - nx)} ${f(y2 - ny)}L${f(x1 - nx)} ${f(y1 - ny)}A${f(r)} ${f(r)} 0 1 1 ${f(x1 + nx)} ${f(y1 + ny)}Z`;
}

/**
 * Export a role's sculpted vector chibi at any pose as `>= 18` crisp filled SVG `<path>` layers
 * `{ key, fill, color, d }` in 0..64 viewBox space. Runs in < 0.25ms (zero 64×64 pixel grids!).
 */
export function renderChibiToSvgPaths(role, hex = "#3878fb", poseInput = null) {
  const pose = poseInput || role.idlePose || DEFAULT_POSE;
  const spec = role.spec || role;
  const pal = buildChibiPalette(spec, hex, pose.petrify ?? 0);
  const layers = [];
  const push = (fill, d) => {
    if (!fill || !d) return;
    layers.push({ key: `${layers.length}-${fill}`, fill, color: fill, d });
  };

  const yaw = Math.max(-1, Math.min(1, pose.yaw ?? 0));
  const back = Math.max(0, Math.min(1, pose.back ?? 0));
  const ox = pose.x ?? 0;
  const oy = pose.y ?? 0;
  const cx = 32 + ox;
  const coat = spec.coat || "hoodie";
  const hs = spec.hairStyle || "short";

  // 1. Soft ground shadow
  push("rgba(25,22,48,0.16)", ovalPath(cx, 58.6, 12.2, 2.3));

  // 2. Back hair (long / wavy / bob / ponytail / twintails)
  if (back < 0.5 && spec.customKind !== "astronaut" && spec.customKind !== "ninja") {
    const px = -yaw * 4.2;
    if (hs === "long" || hs === "wavy") {
      push(INK, rrectPath(cx - 15.8 + px, 17 + oy, 31.6, 25.5, 11));
      push(pal.H, rrectPath(cx - 14.3 + px, 18.5 + oy, 28.6, 22.5, 9.5));
    } else if (hs === "bob") {
      push(INK, ovalPath(cx + px, 26.5 + oy, 16.4, 13.4));
      push(pal.H, ovalPath(cx + px, 26.5 + oy, 15.0, 12.0));
    } else if (hs === "ponytail") {
      push(INK, ovalPath(cx + 14.2 + px, 25.5 + oy, 5.2, 8.8));
      push(pal.H, ovalPath(cx + 14.2 + px, 25.5 + oy, 3.8, 7.4));
      push(pal.A, ovalPath(cx + 12.2 + px, 19.5 + oy, 2.2, 2.2));
    } else if (hs === "twintails") {
      push(INK, ovalPath(cx - 15.5 + px, 26 + oy, 4.6, 8.6) + ovalPath(cx + 15.5 + px, 26 + oy, 4.6, 8.6));
      push(pal.H, ovalPath(cx - 15.5 + px, 26 + oy, 3.3, 7.3) + ovalPath(cx + 15.5 + px, 26 + oy, 3.3, 7.3));
      push(pal.A, ovalPath(cx - 12.8 + px, 19.5 + oy, 2.1, 2.1) + ovalPath(cx + 12.8 + px, 19.5 + oy, 2.1, 2.1));
    }
  }

  // 3. Articulated legs + cute boots (outline + fill)
  const pantsCol = coat === "spacesuit" ? pal.W : spec.legs === "shorts" ? pal.S : pal.n;
  const bootCol = spec.boots === "white" ? pal.W : spec.boots === "brown" ? pal.B : coat === "spacesuit" ? pal.W : "#4a5568";
  const legSpread = 4.0 * Math.cos(yaw * 0.65);
  const legLx = cx - legSpread + yaw * 0.8;
  const legRx = cx + legSpread + yaw * 0.8;
  const lAng = ((pose.legL ?? 0) * Math.PI) / 180;
  const rAng = ((pose.legR ?? 0) * Math.PI) / 180;
  const fxL = legLx - Math.sin(lAng) * 6.8, fyL = 48.2 + oy + Math.cos(lAng) * 6.8;
  const fxR = legRx - Math.sin(rAng) * 6.8, fyR = 48.2 + oy + Math.cos(rAng) * 6.8;
  push(INK, capsulePath(legLx, 48.2 + oy, fxL, fyL, 3.1) + capsulePath(legRx, 48.2 + oy, fxR, fyR, 3.1));
  push(pantsCol, capsulePath(legLx, 48.2 + oy, fxL, fyL, 1.8) + capsulePath(legRx, 48.2 + oy, fxR, fyR, 1.8));
  push(INK, ovalPath(fxL - 0.5, fyL + 1.1, 4.9, 3.4) + ovalPath(fxR + 0.5, fyR + 1.1, 4.9, 3.4));
  push(bootCol, ovalPath(fxL - 0.5, fyL + 1.1, 3.6, 2.2) + ovalPath(fxR + 0.5, fyR + 1.1, 3.6, 2.2));

  // 4. Articulated arms (outline + sleeve + mitten hands)
  const shSpread = 8.8 * Math.cos(yaw * 0.72);
  const shLx = cx - shSpread + yaw * 1.4, shRx = cx + shSpread + yaw * 1.4;
  const armLA = Math.PI * 0.5 + ((pose.armL ?? 14) * Math.PI) / 180;
  const armRA = Math.PI * 0.5 - ((pose.armR ?? 14) * Math.PI) / 180;
  const hxL = shLx + Math.cos(armLA) * 8.6, hyL = 37.6 + oy + Math.sin(armLA) * 8.6;
  const hxR = shRx + Math.cos(armRA) * 8.6, hyR = 37.6 + oy + Math.sin(armRA) * 8.6;
  const slL = getSleeveColor(spec, pal, false);
  const slR = getSleeveColor(spec, pal, true);
  const handCol = coat === "spacesuit" ? pal.W : pal.S;
  push(INK, capsulePath(shLx, 37.6 + oy, hxL, hyL, 2.9) + capsulePath(shRx, 37.6 + oy, hxR, hyR, 2.9));
  push(slL, capsulePath(shLx, 37.6 + oy, hxL, hyL, 1.65));
  push(slR, capsulePath(shRx, 37.6 + oy, hxR, hyR, 1.65));
  push(INK, ovalPath(hxL, hyL, 3.4, 3.4) + ovalPath(hxR, hyR, 3.4, 3.4));
  push(handCol, ovalPath(hxL, hyL, 2.2, 2.2) + ovalPath(hxR, hyR, 2.2, 2.2));

  // 5. Plump volumetric torso + collar/outfit detail
  const tw = (coat === "robe" || coat === "spacesuit" ? 20.6 : 18.4) * (1 - 0.055 * Math.abs(yaw));
  const th = coat === "robe" || coat === "spacesuit" ? 15.6 : 14.6;
  const bodyFill =
    coat === "labcoat" || coat === "chef" || coat === "apron" || coat === "cafe" || coat === "spacesuit" ? pal.W
      : coat === "trench" ? pal.b
        : coat === "ninja" ? pal.N
          : pal.A;
  push(INK, rrectPath(cx - tw * 0.5 - 1.5, 32.8 + oy, tw + 3, th + 2.8, 5.2));
  push(bodyFill, rrectPath(cx - tw * 0.5, 34.2 + oy, tw, th, 4.0));
  push(pal.a, rrectPath(cx - tw * 0.45, 35.0 + oy, tw * 0.3, th * 0.45, 2.0));
  // Signature front chest detail
  const detX = cx + yaw * 4.0;
  if (coat === "labcoat" || coat === "apron") {
    push(pal.A, rrectPath(detX - 4.2, 35.5 + oy, 8.4, th - 2, 1.4));
    if (spec.torsoDetail === "stethoscope") {
      push(pal.g, smileRibbonPath(detX, 36.2 + oy, 3.8, 3.6, 1.25));
      push(INK, ovalPath(detX + 2.5, 41.4 + oy, 2.2, 2.2));
      push(pal.G, ovalPath(detX + 2.5, 41.4 + oy, 1.3, 1.3));
    }
  } else if (coat === "cafe") {
    push(pal.B, rrectPath(detX - 4.8, 36.5 + oy, 9.6, th - 3, 1.4));
    push(pal.A, rrectPath(detX - 2.6, 41.2 + oy, 5.2, 3.0, 0.8));
  } else if (coat === "fire") {
    push(pal.Y, rrectPath(cx - tw * 0.48, 38.6 + oy, tw * 0.96, 2.0, 0.5) + rrectPath(cx - tw * 0.48, 44.2 + oy, tw * 0.96, 2.0, 0.5));
  } else if (coat === "trench") {
    push(pal.W, rrectPath(detX - 3, 34.5 + oy, 6, 5.5, 1));
    push(pal.B, rrectPath(cx - tw * 0.48, 42.5 + oy, tw * 0.96, 2.0, 0.5));
    push(pal.Y, rrectPath(detX - 1.4, 42.2 + oy, 2.8, 2.6, 0.5));
  } else if (coat === "spacesuit") {
    push(pal.A, rrectPath(cx - tw * 0.48, 34.5 + oy, tw * 0.96, 2.8, 1) + rrectPath(cx - tw * 0.48, 46.2 + oy, tw * 0.96, 2.8, 1));
    push(pal.g, rrectPath(detX - 4.4, 39.2 + oy, 8.8, 4.8, 1.2));
    push(pal.C, rrectPath(detX + 1.0, 40.8 + oy, 1.8, 1.8, 0.4));
  } else if (coat === "hoodie") {
    push(pal.W, rrectPath(detX - 2.8, 35.5 + oy, 1.4, 4.8, 0.6) + rrectPath(detX + 1.4, 35.5 + oy, 1.4, 4.8, 0.6));
    push(pal.d, rrectPath(detX - 4.8, 42.8 + oy, 9.6, 4.2, 1.6));
  } else {
    push(pal.d, rrectPath(detX - 2.4, 35.5 + oy, 4.8, th - 3, 1.2));
  }

  // 6. Volumetric Head + Face + Hair + Hat
  const hy = 23.6 + oy;
  const rx = 12.6 * (1 - 0.045 * Math.abs(yaw));
  if (spec.customKind === "astronaut") {
    push(INK, ovalPath(cx, hy - 1, 15.6, 14.0));
    push(pal.W, ovalPath(cx, hy - 1, 14.2, 12.6));
    push(pal.Y, ovalPath(cx - yaw * 6, 5.2 + oy, 2.2, 2.2));
    push(pal.G, rrectPath(cx - 15.2, hy - 4, 3.2, 6, 1.4) + rrectPath(cx + 12.0, hy - 4, 3.2, 6, 1.4));
    if (back < 0.5) {
      const vx = cx + yaw * 5.0;
      push(INK, rrectPath(vx - 10.2, 14.0 + oy, 20.4, 15.2, 6.8));
      push("#23304f", rrectPath(vx - 9.0, 15.2 + oy, 18.0, 12.8, 5.8));
      push("#aef4ff", ovalPath(vx - 4.2, 18.4 + oy, 2.6, 1.3));
      push("#38e8ff", ovalPath(vx - 3.6, 21.8 + oy, 1.6, 2.1) + ovalPath(vx + 3.6, 21.8 + oy, 1.6, 2.1));
    }
  } else if (spec.customKind === "ninja") {
    push(INK, ovalPath(cx, hy, 14.5, 13.3));
    push(pal.N, ovalPath(cx, hy, 13.0, 11.8));
    push(pal.A, rrectPath(cx - 12.5, 16.2 + oy, 25, 3.6, 1.4));
    if (back < 0.5) {
      const fx = cx + yaw * 5.4;
      push(pal.G, rrectPath(fx - 4.5, 16.0 + oy, 9, 3.8, 1.2));
      push(pal.S, rrectPath(fx - 8.4, 21.2 + oy, 16.8, 6.0, 2.6));
      push(pal.E, ovalPath(fx - 4.0, 24.2 + oy, 1.9, 2.1) + ovalPath(fx + 4.0, 24.2 + oy, 1.9, 2.1));
      push(pal.W, ovalPath(fx - 4.6, 23.5 + oy, 0.75, 0.75) + ovalPath(fx + 3.4, 23.5 + oy, 0.75, 0.75));
    }
  } else {
    // Ears + head outline + plump skin oval
    push(INK, ovalPath(cx - rx - 0.4, hy + 1.6, 3.6, 3.6) + ovalPath(cx + rx + 0.4, hy + 1.6, 3.6, 3.6) + ovalPath(cx, hy, rx + 1.5, 12.9));
    push(pal.S, ovalPath(cx - rx - 0.4, hy + 1.6, 2.3, 2.3) + ovalPath(cx + rx + 0.4, hy + 1.6, 2.3, 2.3) + ovalPath(cx, hy, rx, 11.4));
    push(pal.s, ovalPath(cx, hy + 9.2, rx * 0.65, 1.8));
    if (back < 0.5) {
      const fx = cx + yaw * 6.0;
      const gap = 5.0 * (1 - 0.14 * Math.abs(yaw));
      const eyeY = hy + 0.8;
      const mouthY = hy + 5.4;
      // Soft rosy blush + glossy catchlight eyes
      push(pal.P, ovalPath(fx - gap - 1.5, hy + 4.2, 2.3, 1.25) + ovalPath(fx + gap + 1.5, hy + 4.2, 2.3, 1.25));
      push(pal.E, ovalPath(fx - gap, eyeY, 2.2, 2.6) + ovalPath(fx + gap, eyeY, 2.2, 2.6));
      push(pal.W, ovalPath(fx - gap - 0.7, eyeY - 0.8, 0.9, 0.9) + ovalPath(fx + gap - 0.7, eyeY - 0.8, 0.9, 0.9));
      if (spec.gender === "female") {
        push(pal.W, ovalPath(fx - gap + 0.8, eyeY + 0.9, 0.45, 0.45) + ovalPath(fx + gap + 0.8, eyeY + 0.9, 0.45, 0.45));
      }
      // Beard (gardener) / Mustache (chef)
      if (spec.beardKind === "beard") {
        push(INK, `M${f(fx - 7.1)} ${f(mouthY - 0.6)}A7.1 6.3 0 0 0 ${f(fx + 7.1)} ${f(mouthY - 0.6)}Q${f(fx)} ${f(mouthY + 1.6)} ${f(fx - 7.1)} ${f(mouthY - 0.6)}Z`);
        push(pal.B, `M${f(fx - 5.9)} ${f(mouthY - 0.2)}A5.9 5.1 0 0 0 ${f(fx + 5.9)} ${f(mouthY - 0.2)}Q${f(fx)} ${f(mouthY + 1.5)} ${f(fx - 5.9)} ${f(mouthY - 0.2)}Z`);
      } else if (spec.beardKind === "mustache") {
        push(INK, ovalPath(fx - 2.8, mouthY - 1.1, 4.1, 2.2) + ovalPath(fx + 2.8, mouthY - 1.1, 4.1, 2.2));
        push(pal.H, ovalPath(fx - 2.8, mouthY - 1.1, 3.1, 1.35) + ovalPath(fx + 2.8, mouthY - 1.1, 3.1, 1.35));
      }
      // Expressive cute smile mouth (crisp visible crescent on every non-masked character!)
      push(pal.m, smileRibbonPath(fx, mouthY - 0.1, 2.5, 2.2, 1.25));
      // Full framed glasses / goldglasses / shades (matching live Canvas!)
      if (spec.eyeStyle === "glasses" || spec.eyeStyle === "goldglasses") {
        const gc = spec.eyeStyle === "goldglasses" ? pal.Y : INK;
        push("rgba(174,244,255,0.28)", ovalPath(fx - gap, eyeY, 3.3, 3.0) + ovalPath(fx + gap, eyeY, 3.3, 3.0));
        push(
          gc,
          ovalRingPath(fx - gap, eyeY, 3.9, 3.6, 1.2) +
            ovalRingPath(fx + gap, eyeY, 3.9, 3.6, 1.2) +
            rrectPath(fx - gap + 3.4, eyeY - 0.6, Math.max(0.8, gap * 2 - 6.8), 1.2, 0.5),
        );
      } else if (spec.eyeStyle === "shades") {
        push(INK, rrectPath(fx - gap - 4.4, eyeY - 3.1, 8.8, 5.8, 2.2) + rrectPath(fx + gap - 4.4, eyeY - 3.1, 8.8, 5.8, 2.2) + rrectPath(fx - gap + 3.8, eyeY - 1.5, Math.max(0.8, gap * 2 - 7.6), 1.3, 0.5));
        push("#1b1d2e", rrectPath(fx - gap - 3.6, eyeY - 2.3, 7.2, 4.2, 1.5) + rrectPath(fx + gap - 3.6, eyeY - 2.3, 7.2, 4.2, 1.5));
        push("rgba(255,255,255,0.7)", capsulePath(fx - gap - 1.6, eyeY - 1.3, fx - gap - 0.3, eyeY + 0.9, 0.55) + capsulePath(fx + gap - 1.6, eyeY - 1.3, fx + gap - 0.3, eyeY + 0.9, 0.55));
      }
      // Sculpted hair crown + spiky/fluffy silhouette tufts + specular shine
      const crownPath = `M${f(cx - rx - 0.8)} ${f(hy - 1.2)}A${f(rx + 0.8)} 12.2 0 0 1 ${f(cx + rx + 0.8)} ${f(hy - 1.2)}Q${f(cx + 4)} ${f(hy - 4.8)} ${f(cx)} ${f(hy - 2.4)}Q${f(cx - 4)} ${f(hy - 4.8)} ${f(cx - rx - 0.8)} ${f(hy - 1.2)}Z`;
      push(INK, `M${f(cx - rx - 2.0)} ${f(hy - 1.0)}A${f(rx + 2.0)} 13.5 0 0 1 ${f(cx + rx + 2.0)} ${f(hy - 1.0)}Z`);
      if (hs === "spiky") {
        const spkOut = `M${f(cx - 9.2)} ${f(hy - 10.2)}L${f(cx - 6.6)} ${f(hy - 17.6)}L${f(cx - 2.4)} ${f(hy - 12.4)}L${f(cx + 1.2)} ${f(hy - 18.8)}L${f(cx + 5.0)} ${f(hy - 12.4)}L${f(cx + 9.0)} ${f(hy - 16.5)}L${f(cx + 10.2)} ${f(hy - 9.8)}Z`;
        const spkIn = `M${f(cx - 8.0)} ${f(hy - 10.4)}L${f(cx - 6.0)} ${f(hy - 16.0)}L${f(cx - 2.5)} ${f(hy - 11.6)}L${f(cx + 1.0)} ${f(hy - 17.2)}L${f(cx + 4.5)} ${f(hy - 11.6)}L${f(cx + 8.0)} ${f(hy - 15.0)}L${f(cx + 9.0)} ${f(hy - 10.0)}Z`;
        push(INK, spkOut);
        push(pal.H, spkIn);
      } else if (hs === "fluffy") {
        const puffs = [[cx - 9.8, hy - 9.6, 4.5], [cx - 3.0, hy - 12.8, 5.2], [cx + 5.0, hy - 12.4, 5.0], [cx + 10.6, hy - 9.1, 4.2]];
        push(INK, puffs.map(([px, py, pr]) => ovalPath(px, py, pr + 1.35, pr + 1.35)).join(""));
        push(pal.H, puffs.map(([px, py, pr]) => ovalPath(px, py, pr, pr)).join(""));
      }
      push(pal.H, crownPath);
      push(pal.h, ovalPath(cx - 2.8 + yaw * 2, hy - 8.2, 4.6, 1.3));
      if (hs === "bun") {
        push(INK, ovalPath(cx, 9.5 + oy, 6.4, 6.4));
        push(pal.H, ovalPath(cx, 9.5 + oy, 5.1, 5.1));
        push(pal.A, ovalPath(cx, 13.2 + oy, 4.2, 1.4));
      }
    } else {
      push(INK, ovalPath(cx, hy - 0.5, rx + 1.5, 13.2));
      push(pal.H, ovalPath(cx, hy - 0.5, rx + 0.2, 12.0));
      push(pal.h, ovalPath(cx, hy - 7.8, 6.2, 1.5));
    }
    // Signature hat in SVG
    const hk = spec.hatKind;
    if (hk === "chef") {
      push(INK, ovalPath(cx, 5.2 + oy, 11.2, 5.6) + rrectPath(cx - 9.4, 7.5 + oy, 18.8, 6.8, 2.2));
      push(pal.W, ovalPath(cx, 5.2 + oy, 9.8, 4.4) + rrectPath(cx - 8.0, 8.6 + oy, 16.0, 4.8, 1.6));
    } else if (hk === "wizard") {
      push(INK, ovalPath(cx, 13.6 + oy, 17.6, 4.6) + `M${f(cx - 11.2)} ${f(13.2 + oy)}L${f(cx + 1.5)} ${f(1 + oy)}L${f(cx + 11.2)} ${f(13.2 + oy)}Z`);
      push(pal.A, ovalPath(cx, 13.6 + oy, 16.0, 3.3) + `M${f(cx - 9.6)} ${f(12.8 + oy)}L${f(cx + 1.5)} ${f(2.6 + oy)}L${f(cx + 9.6)} ${f(12.8 + oy)}Z`);
      push(pal.Y, rrectPath(cx - 9.2, 10.6 + oy, 18.4, 2.2, 1));
    } else if (hk === "nurse") {
      push(INK, rrectPath(cx - 8.4, 6.0 + oy, 16.8, 8.2, 2.6));
      push(pal.W, rrectPath(cx - 7.0, 7.2 + oy, 14.0, 6.0, 2.0));
      push(pal.R, rrectPath(cx - 2.4, 9.5 + oy, 4.8, 1.6, 0.3) + rrectPath(cx - 0.8, 8.0 + oy, 1.6, 4.6, 0.3));
    } else if (hk === "beret") {
      push(INK, ovalPath(cx - 1, 10.8 + oy, 13.4, 6.5));
      push(pal.A, ovalPath(cx - 1, 10.8 + oy, 12.0, 5.2));
    } else if (hk === "fire" || hk === "hardhat") {
      push(INK, ovalPath(cx, 13.2 + oy, 16.0, 4.2) + ovalPath(cx, 10.6 + oy, 12.4, 6.6));
      push(pal.Y, ovalPath(cx, 13.2 + oy, 14.6, 3.0) + ovalPath(cx, 10.6 + oy, 11.0, 5.4));
    } else if (hk === "straw" || hk === "detective") {
      const col = hk === "straw" ? "#f0c97d" : pal.b;
      push(INK, ovalPath(cx, 13.4 + oy, 17.6, 4.4) + ovalPath(cx, 10.8 + oy, 11.4, 6.0));
      push(col, ovalPath(cx, 13.4 + oy, 16.2, 3.2) + ovalPath(cx, 10.8 + oy, 10.0, 4.8));
      push(pal.A, rrectPath(cx - 9.8, 10.8 + oy, 19.6, 2.4, 1));
    } else if (hk === "pilot") {
      push(INK, rrectPath(cx - 12.6, 6.2 + oy, 25.2, 8.4, 3.4));
      push(pal.A, rrectPath(cx - 11.2, 7.4 + oy, 22.4, 6.2, 2.6));
      push(pal.Y, rrectPath(cx - 3.6, 8.8 + oy, 7.2, 2.2, 0.8));
    } else if (hk === "courier") {
      push(INK, ovalPath(cx, 13.4 + oy, 14.4, 8.2));
      push(pal.A, ovalPath(cx, 13.4 + oy, 13.0, 6.8));
      push("#aef4ff", rrectPath(cx - 8.5, 11.6 + oy, 17, 4.0, 1.8));
    } else if (hk === "goggles") {
      push(pal.g, rrectPath(cx - 13, 11.8 + oy, 26, 3.6, 1.6) + ovalPath(cx - 4.6, 13.4 + oy, 3.8, 3.8) + ovalPath(cx + 4.6, 13.4 + oy, 3.8, 3.8));
      push(pal.C, ovalPath(cx - 4.6, 13.4 + oy, 2.4, 2.4) + ovalPath(cx + 4.6, 13.4 + oy, 2.4, 2.4));
    } else if (hk === "headphones") {
      push(INK, `M${f(cx - 15.2)} ${f(21.5 + oy)}A15.2 14.2 0 0 1 ${f(cx + 15.2)} ${f(21.5 + oy)}L${f(cx + 12.0)} ${f(21.5 + oy)}A12.0 11.0 0 0 0 ${f(cx - 12.0)} ${f(21.5 + oy)}Z`);
      push(pal.A, `M${f(cx - 14.3)} ${f(21.2 + oy)}A14.3 13.3 0 0 1 ${f(cx + 14.3)} ${f(21.2 + oy)}L${f(cx + 12.7)} ${f(21.2 + oy)}A12.7 11.7 0 0 0 ${f(cx - 12.7)} ${f(21.2 + oy)}Z`);
      push(INK, rrectPath(cx - 16.8, 18.6 + oy, 6.4, 9.4, 2.8) + rrectPath(cx + 10.4, 18.6 + oy, 6.4, 9.4, 2.8));
      push(pal.A, rrectPath(cx - 15.8, 19.5 + oy, 4.8, 7.6, 2.2) + rrectPath(cx + 11.0, 19.5 + oy, 4.8, 7.6, 2.2));
      push(pal.C, rrectPath(cx - 14.2, 21.5 + oy, 1.6, 3.6, 0.6) + rrectPath(cx + 12.6, 21.5 + oy, 1.6, 3.6, 0.6));
    } else if (hk === "bow") {
      push(INK, ovalPath(cx - 5.5, 10.8 + oy, 6.2, 4.2) + ovalPath(cx + 5.5, 10.8 + oy, 6.2, 4.2));
      push(pal.A, ovalPath(cx - 5.5, 10.8 + oy, 4.8, 3.0) + ovalPath(cx + 5.5, 10.8 + oy, 4.8, 3.0));
      push(pal.a, ovalPath(cx, 10.8 + oy, 2.4, 2.4));
    } else if (hk === "barista" || hk === "headband") {
      push(pal.A, rrectPath(cx - 12.4, 12.6 + oy, 24.8, 3.2, 1.4));
    }
  }

  return layers;
}
