// Pixel citizen avatars: 20 sculpted 64×64 multi-angle chibi pixel-art characters
// with 5 whimsical long-duration (6.5–10s) 60fps hybrid skeletal animation clips per role.
// Lazily initializes each role on first access, caches composed frames by (role, clip, frame, hex),
// caches per-part SVG paths for zero-GC 60fps playback, and caches static SVG Blob URLs by (role, hex, theme).

import {
  COAT_STYLES,
  EASINGS,
  FX_ART,
  HAIR_STYLES,
  HEAD_EXPRESSIONS,
  PART_PIVOTS,
  PIXEL_GRID_SIZE,
  RIG_ANGLES,
  RIG_PARTS,
  blendStates,
  compileGrid,
  composeKeyframe,
  evaluateClipAt,
  evaluateIdleAt,
  outline,
  petrifyMatrix,
  shade,
  shadePaletteForAngle,
} from "./pixel-rig.js";
import { ROLE_FACTORIES_1, ROLE_IDS_1 } from "./pixel-roles-1.js";
import { ROLE_FACTORIES_2, ROLE_IDS_2 } from "./pixel-roles-2.js";
import { ROLE_FACTORIES_3, ROLE_IDS_3 } from "./pixel-roles-3.js";
import { ROLE_FACTORIES_4, ROLE_IDS_4 } from "./pixel-roles-4.js";

export {
  COAT_STYLES,
  EASINGS,
  FX_ART,
  HAIR_STYLES,
  HEAD_EXPRESSIONS,
  PART_PIVOTS,
  PIXEL_GRID_SIZE,
  RIG_ANGLES,
  RIG_PARTS,
  blendStates,
  compileGrid,
  composeKeyframe,
  evaluateClipAt,
  evaluateIdleAt,
  shade,
  shadePaletteForAngle,
};

const ROLE_FACTORIES = {
  ...ROLE_FACTORIES_1,
  ...ROLE_FACTORIES_2,
  ...ROLE_FACTORIES_3,
  ...ROLE_FACTORIES_4,
};
export const PIXEL_ROLE_IDS = [...ROLE_IDS_1, ...ROLE_IDS_2, ...ROLE_IDS_3, ...ROLE_IDS_4];

const spriteCache = new Map();

/** Lazily build and cache the sprite metadata for a role id (falling back to coder). */
export function getPixelSprite(roleId) {
  const id = Object.prototype.hasOwnProperty.call(ROLE_FACTORIES, roleId) ? roleId : "coder";
  let sprite = spriteCache.get(id);
  if (!sprite) {
    sprite = ROLE_FACTORIES[id]();
    spriteCache.set(id, sprite);
  }
  return sprite;
}

// Backward-compatible lazy dictionary: reading keys is free; accessing a role lazily initializes only that role.
export const PIXEL_SPRITES = {};
for (const id of PIXEL_ROLE_IDS) {
  Object.defineProperty(PIXEL_SPRITES, id, {
    enumerable: true,
    configurable: true,
    get() {
      return getPixelSprite(id);
    },
  });
}

/** Pick a random occupation animation clip for a role, avoiding immediate repeats when `excludeClipId` is given. */
export function pickRandomAnimation(roleId, excludeClipId = "", random = Math.random) {
  const sprite = getPixelSprite(roleId);
  const clips = sprite.animations;
  const pool = excludeClipId && clips.length > 1 ? clips.filter((c) => c.id !== excludeClipId) : clips;
  return pool[Math.floor(random() * pool.length)] || clips[0];
}

// Composed + compiled frame cache keyed strictly by (role, clip, frame, hex).
const frameCache = new Map();
// Per-part compiled SVG path cache for zero-GC 60fps hybrid layered rendering.
const partLayerCache = new Map();
// Per-part bounding-box cache ({ minX, maxX, minY, maxY }) for airborne camera headroom protection.
const partBoundsCache = new Map();
const MAX_PART_CACHE = 4096;

export function clearPixelFrameCache() {
  frameCache.clear();
  partLayerCache.clear();
  partBoundsCache.clear();
}

export function getPixelFrameCacheSize() {
  return frameCache.size;
}

export function normalizeAvatarHex(hex) {
  return /^#[0-9a-fA-F]{6}$/.test(hex || "") ? hex : "#3878fb";
}

export function getAvatarBadgeColors(hex = "#3878fb") {
  const color = normalizeAvatarHex(hex);
  return {
    color,
    bg: shade(color, 0.87),
    border: shade(color, 0.72),
  };
}

/**
 * Return cached outlined pixel bounding box `{ minX, maxX, minY, maxY }` for one skeletal part.
 */
export function getPartBounds(roleId, angle = "front", partName = "head", variant = "normal") {
  const sprite = getPixelSprite(roleId);
  const safeAngle = angle === "side" || angle === "back" ? angle : "front";
  const key = `${sprite.id}|${safeAngle}|${partName}|${variant}`;
  const cached = partBoundsCache.get(key);
  if (cached) return cached;

  const angleRig = (sprite.rig.angles && sprite.rig.angles[safeAngle]) || sprite.rig;
  const dictKey = partName === "backProp" ? "prop" : partName;
  const dict = angleRig[dictKey] || sprite.rig[dictKey];
  const rawMat = dict ? (dict[variant] || (dictKey !== "prop" ? dict.normal || dict.down || dict.stand : null)) : null;

  let minX = PIXEL_GRID_SIZE, maxX = -1, minY = PIXEL_GRID_SIZE, maxY = -1;
  if (rawMat) {
    for (let y = 0; y < PIXEL_GRID_SIZE; y++) {
      const row = rawMat[y];
      for (let x = 0; x < PIXEL_GRID_SIZE; x++) {
        if (row[x] !== "." && row[x] !== "Z") {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
  }
  const bounds = maxY >= 0
    ? {
      minX: Math.max(0, minX - 1),
      maxX: Math.min(PIXEL_GRID_SIZE - 1, maxX + 1),
      minY: Math.max(0, minY - 1),
      maxY: Math.min(PIXEL_GRID_SIZE - 1, maxY + 1),
    }
    : null;
  partBoundsCache.set(key, bounds);
  return bounds;
}

const SAFE_TOP_Y = 1.6;
const MIN_AIRBORNE_CAM_SCALE = 0.76;

/**
 * Compute smooth, continuous airborne camera-safe `{ y, scale }` for the `<g data-layer="body">` group
 * so high jumps, floats, tilts, and tall hats never clip above `y = 0`, while grounded/idle poses stay 100% untouched at scale 1.0.
 */
export function computeAirborneCamera(roleId, state, pivotY = 58) {
  const b = state?.body || { x: 0, y: 0, rot: 0, sx: 1, sy: 1 };
  const by = b.y ?? 0;
  const bsx = Math.abs(b.sx ?? 1);
  const bsy = b.sy ?? 1;
  const brot = b.rot ?? 0;
  const headY = state?.head?.y ?? state?.head?.dy ?? 0;
  const headRot = state?.head?.rot ?? 0;

  // Keep calm idle breathing & grounded neutral poses 100% untouched at exact scale 1.0
  if (state?.isIdle || (by >= -0.05 && headY >= -0.05 && Math.abs(brot) < 0.5 && Math.abs(headRot) < 0.5 && bsy <= 1.005)) {
    return { y: by, scale: 1 };
  }

  const angle = state.angle === "side" || state.angle === "back" ? state.angle : "front";
  const pivots = PART_PIVOTS[angle] || PART_PIVOTS.front;
  const bpx = pivots.body[0];
  const radB = (brot * Math.PI) / 180;
  const sinB = Math.sin(radB), cosB = Math.cos(radB);

  let minSignedOffset = 0;
  let found = false;

  const inspectPart = (partName, partState) => {
    if (!partState || !partState.visible || (partState.opacity ?? 1) <= 0.05) return;
    const bounds = getPartBounds(roleId, angle, partName, partState.variant);
    if (!bounds) return;
    found = true;
    const pv = pivots[partName] || [32, 36];
    const px0 = pv[0], py0 = pv[1];
    const tx = partState.x ?? partState.dx ?? 0;
    const ty = partState.y ?? partState.dy ?? 0;
    const psx = (partState.sx ?? 1) * (partState.flip ? -1 : 1);
    const psy = partState.sy ?? 1;
    const radP = ((partState.rot ?? 0) * Math.PI) / 180;
    const cosP = Math.cos(radP), sinP = Math.sin(radP);

    for (const cx of [bounds.minX, bounds.maxX]) {
      for (const cy of [bounds.minY, bounds.maxY]) {
        const lx = (cx - px0) * psx;
        const ly = (cy - py0) * psy;
        const px1 = pv[0] + lx * cosP - ly * sinP + tx;
        const py1 = pv[1] + lx * sinP + ly * cosP + ty;
        const dx = (px1 - bpx) * bsx;
        const dy = (py1 - pivotY) * bsy;
        // Check both facing orientations so facing flip & turnScaleX never exceed bounds
        const off1 = dx * sinB + dy * cosB;
        const off2 = -dx * sinB + dy * cosB;
        if (off1 < minSignedOffset) minSignedOffset = off1;
        if (off2 < minSignedOffset) minSignedOffset = off2;
      }
    }
  };

  inspectPart("head", state.head);
  inspectPart("armL", state.armL);
  inspectPart("armR", state.armR);

  if (!found || minSignedOffset >= 0) return { y: by, scale: 1 };

  const span = -minSignedOffset;
  const predictedTopY = pivotY - span + by;
  if (predictedTopY >= SAFE_TOP_Y) {
    return { y: by, scale: 1 };
  }

  // Smooth uniform airborne camera pull-back keeps feet lifted high while framing the entire hat/helmet
  const camScale = Math.max(MIN_AIRBORNE_CAM_SCALE, Math.min(1, (pivotY + by - SAFE_TOP_Y) / span));
  const afterScaleTopY = pivotY - span * camScale + by;
  const adjY = afterScaleTopY < SAFE_TOP_Y ? SAFE_TOP_Y - (pivotY - span * camScale) : by;
  return { y: adjY, scale: camScale };
}

/**
 * Compile (and cache) one anatomical 64×64 skeletal part into crisp outlined SVG path layers
 * for 60fps hybrid `<g>` rendering in `PixelAvatar.vue`.
 */
export function getPartLayerPaths(roleId, hex = "#3878fb", angle = "front", partName = "head", variant = "normal", petrify = false) {
  const sprite = getPixelSprite(roleId);
  const color = normalizeAvatarHex(hex);
  const safeAngle = angle === "side" || angle === "back" ? angle : "front";
  const cacheKey = `p|${sprite.id}|${color}|${safeAngle}|${partName}|${variant}|${petrify ? 1 : 0}`;
  const cached = partLayerCache.get(cacheKey);
  if (cached) return cached;

  const angleRig = (sprite.rig.angles && sprite.rig.angles[safeAngle]) || sprite.rig;
  const dictKey = partName === "backProp" ? "prop" : partName;
  const dict = angleRig[dictKey] || sprite.rig[dictKey];
  if (!dict) return [];
  const rawMat = dict[variant] || (dictKey !== "prop" ? dict.normal || dict.down || dict.stand : null);
  if (!rawMat) return [];

  const processed = petrify ? petrifyMatrix(rawMat) : rawMat;
  const outlined = outline(processed);
  const paletteMap = shadePaletteForAngle(sprite.palette(color), safeAngle);
  const layers = compileGrid(outlined, paletteMap);

  if (partLayerCache.size >= MAX_PART_CACHE) partLayerCache.clear();
  partLayerCache.set(cacheKey, layers);
  return layers;
}

/**
 * Compile (and cache) an un-outlined luminous FX 64×64 matrix into SVG path layers for 60fps rendering.
 */
export function getFxLayerPaths(roleId, hex = "#3878fb", fxKey = "", matrix = null) {
  if (!fxKey || !matrix) return [];
  const sprite = getPixelSprite(roleId);
  const color = normalizeAvatarHex(hex);
  const cacheKey = `fx|${sprite.id}|${color}|${fxKey}`;
  const cached = partLayerCache.get(cacheKey);
  if (cached) return cached;

  const paletteMap = sprite.palette(color);
  const layers = compileGrid(matrix, paletteMap);

  if (partLayerCache.size >= MAX_PART_CACHE) partLayerCache.clear();
  partLayerCache.set(cacheKey, layers);
  return layers;
}

/**
 * Render (and cache) one frame of a rigged 64×64 pixel citizen as a soft tinted badge + crisp SVG pixel paths.
 * `clipId`: omit/"" for default clip 0 (backward compatible), `"idle"` for calm resting pose, or any clip id in `sprite.animations`.
 */
export function renderPixelFrame(roleId, hex = "#3878fb", frameIndex = 0, clipId = "") {
  const sprite = getPixelSprite(roleId);
  const color = normalizeAvatarHex(hex);

  let keyframe, clipKey, index;
  if (clipId === "idle") {
    clipKey = "idle";
    index = 0;
    keyframe = sprite.idleKeyframe;
  } else {
    const active = clipId ? (sprite.animations.find((c) => c.id === clipId) || sprite.animations[0]) : sprite.animations[0];
    clipKey = active.id;
    index = ((frameIndex % active.keyframes.length) + active.keyframes.length) % active.keyframes.length;
    keyframe = active.keyframes[index];
  }

  const cacheKey = `${sprite.id}|${clipKey}|${index}|${color}`;
  const cached = frameCache.get(cacheKey);
  if (cached) return cached;

  const matrix = composeKeyframe(sprite.rig, keyframe);
  const paletteMap = shadePaletteForAngle(sprite.palette(color), keyframe.angle);
  const rendered = {
    width: PIXEL_GRID_SIZE,
    height: PIXEL_GRID_SIZE,
    bg: shade(color, 0.87),
    border: shade(color, 0.72),
    layers: compileGrid(matrix, paletteMap),
  };
  frameCache.set(cacheKey, rendered);
  return rendered;
}

// Shared SVG Blob / data URL cache for static (!animate) pixel avatars, keyed by role|hex|theme.
const MAX_IMAGE_CACHE = 512;
const imageCache = new Map();

function mixSrgb(hexA, weightA, hexB) {
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const wb = 1 - weightA;
  const r = Math.round(((a >> 16) & 255) * weightA + ((b >> 16) & 255) * wb);
  const g = Math.round(((a >> 8) & 255) * weightA + ((b >> 8) & 255) * wb);
  const bl = Math.round((a & 255) * weightA + (b & 255) * wb);
  return "#" + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}

function revokeIfBlob(url) {
  if (typeof url === "string" && url.startsWith("blob:") && typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
    try { URL.revokeObjectURL(url); } catch {}
  }
}

export function clearPixelImageCache() {
  for (const url of imageCache.values()) revokeIfBlob(url);
  imageCache.clear();
}

export function getPixelImageCacheSize() {
  return imageCache.size;
}

/**
 * Return a globally cached SVG Blob URL (or data URL fallback) for a static resting pixel citizen.
 * Eliminates inline <path> DOM nodes per chat bubble while preserving crisp pixel rendering and theme background.
 */
export function getPixelAvatarImageUrl(roleId, hex = "#3878fb", theme = "light") {
  const sprite = getPixelSprite(roleId);
  const color = normalizeAvatarHex(hex);
  const normalizedTheme = theme === "ink-dark" ? "ink-dark" : "light";
  const key = `${sprite.id}|${color}|${normalizedTheme}`;
  const cached = imageCache.get(key);
  if (cached) {
    imageCache.delete(key);
    imageCache.set(key, cached);
    return cached;
  }

  const frame = renderPixelFrame(sprite.id, color, 0, "idle");
  const bg = normalizedTheme === "ink-dark" ? mixSrgb(color, 0.24, "#1a2138") : frame.bg;
  const rx = PIXEL_GRID_SIZE * 0.2125;
  const paths = frame.layers.map((layer) => `<path d="${layer.d}" fill="${layer.fill}"/>`).join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PIXEL_GRID_SIZE} ${PIXEL_GRID_SIZE}" width="${PIXEL_GRID_SIZE}" height="${PIXEL_GRID_SIZE}">` +
    `<rect x="0" y="0" width="${PIXEL_GRID_SIZE}" height="${PIXEL_GRID_SIZE}" rx="${rx}" fill="${bg}"/>` +
    `<g shape-rendering="crispEdges">${paths}</g></svg>`;

  let url;
  if (typeof Blob !== "undefined" && typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
    url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  } else {
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  if (imageCache.size >= MAX_IMAGE_CACHE) {
    const oldestKey = imageCache.keys().next().value;
    if (oldestKey !== undefined) {
      revokeIfBlob(imageCache.get(oldestKey));
      imageCache.delete(oldestKey);
    }
  }
  imageCache.set(key, url);
  return url;
}
