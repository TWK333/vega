// Production Real-Time 3D Modern Office Engine for 「Vega 现代工作室 · Vega Studio」.
//
// Visual & Performance Architecture:
//   - Tactile Pixar/Apple Scandinavian-Japanese architectural diorama powered by Three.js WebGL2
//   - Consumes ANY deterministic `OfficeLayout` from `shared/office-layout.ts` (4 archetypes × 4 themes × 4..12 desks)
//   - `createInstancedBatcher` collapses all repeated static furniture/trim/slats/casters/foliage into `THREE.InstancedMesh`
//     with `matrixAutoUpdate = false`, keeping static scene draw calls dramatically low (< 65 total!)
//   - Single 1024×1024 tight-frustum directional sun shadow map + at most 3 non-shadow practical PointLights
//     paired with emissive bulbs, volumetric cones & pre-baked warm radial glow pool decals
//   - Staggered round-robin live monitor CanvasTexture uploads (1–2 screens/frame at ~7fps effective)
//   - Fixed-capacity `InstancedMesh` zero-GC particle pools (steam, rain/motes/petals, confetti/fireworks)
//   - Pre-allocated Vector3/Matrix4/Quaternion/Color scratch objects outside RAF (strict zero per-frame GC)
//   - 100% `OfficeEngineAPI` compliance + leak-free disposal across `setLayout()` & `destroy()`.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  OFFICE_FLOOR_BOUNDS,
  OFFICE_TILE_SIZE,
  floorGridTo3D,
  generateOfficeLayout,
  officeActionToBuildingAction,
  world3DToFloorGrid,
} from "../../shared/office-layout";
import {
  TOWN_RESIDENTS,
  pickResidentLine as defaultPickResidentLine,
} from "../../shared/town-residents";
import {
  createAnchorReservationRegistry,
  createTownPathfinder,
} from "./town-pathfinding.js";
import {
  resolveTownAvatar as defaultResolveTownAvatar,
} from "./chibi-locomotion.js";

// ============================================================================
// 1. WebGL Detection & Constants
// ============================================================================

/** Detect whether WebGL rendering is available in the current browser runtime. */
export function isWebGLAvailable() {
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("webgl", { failIfMajorPerformanceCaveat: false }) ||
      canvas.getContext("experimental-webgl", { failIfMajorPerformanceCaveat: false });
    if (!gl) return false;
    const lose = typeof gl.getExtension === "function" ? gl.getExtension("WEBGL_lose_context") : null;
    if (lose && typeof lose.loseContext === "function") {
      try { lose.loseContext(); } catch {}
    }
    return true;
  } catch {
    return false;
  }
}

const FLOOR_WIDTH_3D = OFFICE_FLOOR_BOUNDS.width * 0.5; // 18.0m
const FLOOR_DEPTH_3D = OFFICE_FLOOR_BOUNDS.height * 0.6; // 10.2m
const FLOOR_HALF_W = FLOOR_WIDTH_3D * 0.5; // 9.0m
const FLOOR_HALF_D = FLOOR_DEPTH_3D * 0.5; // 5.1m
const WALL_H = 4.25;
const DAY_CYCLE_DEFAULT_MS = 86_400_000; // Real-world 24h wall-clock cycle default
const VIEWPORT_DEBOUNCE_MS = 2000;
const NPC_WALK_SPEED_PX = 44;
const NPC_RUN_SPEED_PX = 74;

const SKIN_HEX = Object.freeze({
  fair: "#fae4d4",
  peach: "#f6d7c0",
  warm: "#ebb990",
  tan: "#d49769",
  deep: "#ab6d47",
});

const EMOTE_META = Object.freeze({
  heart: { glyph: "♥", color: "#e5485e" },
  alert: { glyph: "!", color: "#e64848" },
  question: { glyph: "?", color: "#d99026" },
  idea: { glyph: "💡", color: "#3b82f6" },
  coffee: { glyph: "☕", color: "#b86b35" },
  zzz: { glyph: "zZ", color: "#64748b" },
  fire: { glyph: "🔥", color: "#ea580c" },
  sparkle: { glyph: "✦", color: "#eab308" },
  music: { glyph: "♪", color: "#9333ea" },
  sweat: { glyph: "💧", color: "#0284c7" },
});

const CONFETTI_HEX = [
  "#f59e0b",
  "#ef4444",
  "#3b82f6",
  "#10b981",
  "#ec4899",
  "#a855f7",
  "#38bdf8",
  "#fde047",
];

// ============================================================================
// 2. Pure Math, Color & State Utilities
// ============================================================================

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function shortestAngleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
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

function makeRng(seed) {
  let s = (seed >>> 0) || 1337;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgbObj(hex, fallback = { r: 224, g: 200, b: 164 }) {
  if (typeof hex !== "string" || !/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbCss(r, g, b, a = 1) {
  const cr = clamp(Math.round(r), 0, 255);
  const cg = clamp(Math.round(g), 0, 255);
  const cb = clamp(Math.round(b), 0, 255);
  return a >= 1 ? `rgb(${cr},${cg},${cb})` : `rgba(${cr},${cg},${cb},${a})`;
}

function facingToYaw(facing) {
  switch (facing) {
    case "up": return Math.PI;
    case "right": return Math.PI * 0.5;
    case "left": return -Math.PI * 0.5;
    case "down":
    default: return 0;
  }
}

function dirFromDelta(dx, dy, fallback = "down") {
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return fallback;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "right" : "left";
  return dy >= 0 ? "down" : "up";
}

function normalizeResidentMode(mode, showFlag) {
  if (mode === "auto" || mode === "all" || mode === "off") return mode;
  if (showFlag === false) return "off";
  return "auto";
}

// Locked exact 13 TownWeatherId values (contract #89; inline so frontend compiles independently)
const SAKURA_PETAL_HEX = ["#ffb7cf", "#ffd0e1", "#ffe6ef", "#f8a6c4"];
const BREEZE_LEAF_HEX = ["#7ab885", "#94ca98", "#a8d8a2"];

const MODERN_RESIDENT_META = Object.freeze({
  "resident:tavern_keeper": { name: "驻店咖啡师·老麦", title: "茶水间咖啡师" },
  "resident:guild_maid": { name: "行政·星璃", title: "工作室行政" },
  "resident:postman": { name: "内勤·阿羽", title: "工作室行政内勤" },
});

const MODERN_FALLBACK_LINES = Object.freeze({
  "resident:tavern_keeper": [
    "刚烘好的耶加雪菲，来杯手冲醒醒神？",
    "今天燕麦拿铁拉花手感特别顺。",
    "晚点顺路去买点猫粮，楼下橘猫又来晒太阳了。",
    "下雨天最适合在茶水间听水壶咕嘟冒泡。",
    "加班也别忘喝口温水，冰美式给你留好了。",
  ],
  "resident:guild_maid": [
    "午饭点单还差两位，今天大家想吃轻食还是热汤面？",
    "窗台绿植刚浇过水，今天通风很舒服。",
    "周末打算去江边慢跑五公里，天气预报说放晴。",
    "快递刚送到茶水间旁边的置物架啦。",
    "工作室简报整理好了，空了随时翻翻看。",
  ],
  "resident:postman": [
    "刚把新的工作室简报放到任务看板旁边了。",
    "外面起风了，晚上回去记得多带件薄外套。",
    "楼下那家面包店新出了海盐卷，下午茶可以冲！",
    "今天步数已经破八千，效率拉满。",
    "傍晚光线真好，落地窗那边拍照特别出片。",
  ],
});

function pickModernFallbackLine(residentId, seed = 0) {
  const pool = MODERN_FALLBACK_LINES[residentId] || MODERN_FALLBACK_LINES["resident:guild_maid"];
  const idx = Math.abs(Math.floor(seed)) % pool.length;
  return pool[idx];
}

function dayPhaseFromHour(h) {
  const hr = ((Number(h) || 10) % 24 + 24) % 24;
  if (hr >= 5.5 && hr < 8.5) return "dawn";
  if (hr >= 8.5 && hr < 17.0) return "day";
  if (hr >= 17.0 && hr < 19.5) return "dusk";
  if (hr >= 19.5 && hr < 21.5) return "evening";
  return "night";
}

function isRealTaskUrgent(data, fallbackTask = null, fallbackPriority = "autonomous") {
  const task = data?.task !== undefined ? data.task : fallbackTask;
  const priority = data?.priority ?? fallbackPriority;
  if (task && (task.needsAttention || task.status === "waiting" || task.status === "approval")) return true;
  if (priority === "task_attention") return true;
  if (priority === "side_quest") return false;
  return data?.activity === "alert_help";
}

function isRainyWeather(weather) {
  return weather === "drizzle" || weather === "rain" || weather === "thunder";
}

function prefersReducedMotion() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function isInkDarkTheme() {
  if (typeof document === "undefined") return false;
  return document.documentElement?.getAttribute("data-theme") === "ink-dark";
}

function tileCenter3D(gx, gy) {
  return floorGridTo3D(gx + 0.5, gy + 0.5);
}

function rectCenter3D(rect) {
  return floorGridTo3D(rect.gx + rect.gw * 0.5, rect.gy + rect.gh * 0.5);
}

function worldPxTo3D(wx, wy, tileSize = OFFICE_TILE_SIZE) {
  return floorGridTo3D(wx / tileSize, wy / tileSize);
}

function layoutSignature(layout) {
  if (!layout) return "";
  return `${layout.groupId}|${layout.layoutSeed}|${layout.archetypeId}|${layout.themeId}|${layout.desks?.length || 0}`;
}

function deskCountBucket(citizenCount) {
  const n = Math.max(1, Math.floor(Number(citizenCount) || 4));
  return Math.max(4, Math.min(12, Math.ceil(n / 2) * 2));
}

function formatTownHour(hour) {
  const hNorm = ((Number(hour) || 0) % 24 + 24) % 24;
  const hh = Math.floor(hNorm);
  const mm = Math.floor((hNorm - hh) * 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function freezeStatic(obj) {
  obj.updateMatrix();
  obj.matrixAutoUpdate = false;
  return obj;
}

// ============================================================================
// 3. Disposable GPU Resource Bag & Static InstancedMesh Batcher
// ============================================================================

function createDisposableBag() {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  return {
    geo(g) {
      if (g) geometries.add(g);
      return g;
    },
    mat(m) {
      if (m) materials.add(m);
      return m;
    },
    tex(t) {
      if (t) textures.add(t);
      return t;
    },
    disposeAll() {
      for (const g of geometries) {
        try { g.dispose(); } catch {}
      }
      for (const m of materials) {
        try { m.dispose(); } catch {}
      }
      for (const t of textures) {
        try { t.dispose(); } catch {}
      }
      geometries.clear();
      materials.clear();
      textures.clear();
    },
  };
}

/**
 * Safely merges heterogeneous Three.js geometries (indexed or non-indexed)
 * into a single BufferGeometry so multi-part furniture/character pieces render in 1 draw call.
 */
function mergeNormalizedGeos(parts) {
  const prepared = [];
  for (const item of parts) {
    if (!item) continue;
    const raw = item.geo || item;
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (item.matrix) g.applyMatrix4(item.matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const key of Object.keys(g.attributes)) {
      if (key !== "position" && key !== "normal" && key !== "uv") {
        g.deleteAttribute(key);
      }
    }
    prepared.push(g);
  }
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) throw new Error("Failed to merge normalized geometries");
  return merged;
}

/**
 * Merges multi-color parts into a single vertex-colored BufferGeometry (1 draw call!).
 * Each entry is `{ geo, matrix?, color }` where `color` is a THREE.Color or CSS hex string.
 */
const _vcTmpCol = new THREE.Color();
function mergeColoredGeos(parts) {
  const prepared = [];
  for (const item of parts) {
    if (!item) continue;
    const raw = item.geo || item;
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (item.matrix) g.applyMatrix4(item.matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    const count = g.attributes.position.count;
    if (!g.attributes.uv) {
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const key of Object.keys(g.attributes)) {
      if (key !== "position" && key !== "normal" && key !== "uv" && key !== "color") {
        g.deleteAttribute(key);
      }
    }
    const c = item.color?.isColor ? item.color : _vcTmpCol.set(item.color || "#ffffff");
    const colArr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colArr[i * 3] = c.r;
      colArr[i * 3 + 1] = c.g;
      colArr[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colArr, 3));
    prepared.push(g);
  }
  const merged = mergeGeometries(prepared, false);
  for (const g of prepared) g.dispose();
  if (!merged) throw new Error("Failed to merge vertex-colored geometries");
  return merged;
}

function makeTrsMatrix(px = 0, py = 0, pz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4();
  m.compose(
    new THREE.Vector3(px, py, pz),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "XYZ")),
    new THREE.Vector3(sx, sy, sz),
  );
  return m;
}

/**
 * Collapses ALL static architectural/furniture/foliage meshes by material (and optional
 * vertex-color PBR buckets) into single merged BufferGeometries with `matrixAutoUpdate = false`,
 * keeping an entire 12-desk architectural studio under ~28 static draw calls!
 */
function createStaticMergedBatcher(bag, vcMaterials = {}) {
  const buckets = new Map();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();
  const tmpScale = new THREE.Vector3(1, 1, 1);

  function addMatrix(geometry, material, matrix, castShadow = false, receiveShadow = false) {
    const vcKey = material?.userData?.vcBucket;
    const targetMat = vcKey && vcMaterials[vcKey] ? vcMaterials[vcKey] : material;
    const useVC = Boolean(vcKey && vcMaterials[vcKey]);
    const key = targetMat.uuid;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        material: targetMat,
        useVC,
        castShadow: false,
        receiveShadow: !targetMat.transparent,
        parts: [],
      };
      buckets.set(key, bucket);
    }
    if (castShadow && !targetMat.transparent) bucket.castShadow = true;
    if (receiveShadow && !targetMat.transparent) bucket.receiveShadow = true;
    bucket.parts.push({
      geo: geometry,
      matrix: matrix.clone(),
      color: useVC ? material.color.clone() : null,
    });
  }

  function addTRS(geometry, material, px, py, pz, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, castShadow = false, receiveShadow = false, parentMatrix = null) {
    tmpPos.set(px, py, pz);
    tmpEuler.set(rx, ry, rz, "XYZ");
    tmpQuat.setFromEuler(tmpEuler);
    tmpScale.set(sx, sy, sz);
    const mat = new THREE.Matrix4().compose(tmpPos, tmpQuat, tmpScale);
    if (parentMatrix) mat.premultiply(parentMatrix);
    addMatrix(geometry, material, mat, castShadow, receiveShadow);
  }

  function flush(targetGroup) {
    let drawCount = 0;
    for (const b of buckets.values()) {
      if (!b.parts.length) continue;
      const merged = bag.geo(b.useVC ? mergeColoredGeos(b.parts) : mergeNormalizedGeos(b.parts));
      const mesh = new THREE.Mesh(merged, b.material);
      mesh.castShadow = b.castShadow;
      mesh.receiveShadow = b.receiveShadow;
      freezeStatic(mesh);
      targetGroup.add(mesh);
      drawCount++;
    }
    buckets.clear();
    return drawCount;
  }

  return { addMatrix, addTRS, flush };
}

// ============================================================================
// 4. Scoped Frosted-Glass Overlay Styles (Light + ink-dark + Night Adaptive)
// ============================================================================

const OVERLAY_STYLE_ID = "vega-office-3d-overlay-styles";

function ensureOverlayStyles() {
  if (typeof document === "undefined") return;
  if (document.getElementById(OVERLAY_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = OVERLAY_STYLE_ID;
  style.textContent = `
.vega-o3d-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  z-index: 6;
  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;
  --o3d-bg: rgba(255, 253, 250, 0.88);
  --o3d-bg-strong: rgba(255, 254, 252, 0.95);
  --o3d-border: rgba(30, 38, 52, 0.12);
  --o3d-text: #181c24;
  --o3d-muted: #5d6678;
  --o3d-shadow: 0 10px 28px rgba(24, 32, 48, 0.14), 0 1px 3px rgba(24, 32, 48, 0.08);
}
.vega-o3d-overlay[data-tone="dark"],
:root[data-theme="ink-dark"] .vega-o3d-overlay {
  --o3d-bg: rgba(18, 25, 42, 0.90);
  --o3d-bg-strong: rgba(24, 33, 54, 0.96);
  --o3d-border: rgba(214, 226, 252, 0.25);
  --o3d-text: #f5f7ff;
  --o3d-muted: #b0c0de;
  --o3d-shadow: 0 12px 30px rgba(4, 8, 20, 0.46), 0 0 0 1px rgba(255, 224, 178, 0.06);
}
.vega-o3d-bubble {
  position: absolute;
  left: 0;
  top: 0;
  max-width: 232px;
  padding: 7px 11px;
  border-radius: 14px 14px 14px 4px;
  background: var(--o3d-bg);
  border: 1px solid var(--o3d-border);
  box-shadow: var(--o3d-shadow);
  backdrop-filter: blur(14px) saturate(1.45);
  -webkit-backdrop-filter: blur(14px) saturate(1.45);
  color: var(--o3d-text);
  transform: translate3d(-9999px, -9999px, 0) translate(-50%, -100%);
  will-change: transform, opacity;
  transition: opacity 0.2s ease;
  pointer-events: none;
}
.vega-o3d-bubble.style-thought { border-radius: 16px; border-style: dashed; }
.vega-o3d-bubble.style-shout {
  border-color: rgba(234, 88, 12, 0.48);
  box-shadow: var(--o3d-shadow), 0 0 0 1px rgba(245, 158, 11, 0.22);
}
.vega-o3d-bubble.style-emote {
  padding: 4px 9px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.vega-o3d-bubble-head {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-bottom: 2px;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.01em;
}
.vega-o3d-dot { width: 7px; height: 7px; border-radius: 50%; flex-shrink: 0; }
.vega-o3d-bubble-text { font-size: 12px; line-height: 1.42; font-weight: 500; word-break: break-word; }
.vega-o3d-emote-glyph { font-size: 13px; line-height: 1; font-weight: 700; }
.vega-o3d-hover {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 16;
  pointer-events: none;
  padding: 6px 11px;
  border-radius: 11px;
  background: var(--o3d-bg-strong);
  border: 1px solid var(--o3d-border);
  box-shadow: var(--o3d-shadow);
  backdrop-filter: blur(16px) saturate(1.4);
  -webkit-backdrop-filter: blur(16px) saturate(1.4);
  color: var(--o3d-text);
  display: flex;
  align-items: center;
  gap: 7px;
  opacity: 0;
  transform: translate3d(-9999px, -9999px, 0) translate(-50%, -132%);
  will-change: transform, opacity;
  transition: opacity 0.14s ease;
  white-space: nowrap;
}
.vega-o3d-hover.visible { opacity: 1; }
.vega-o3d-hover-title { font-size: 12px; font-weight: 700; }
.vega-o3d-hover-sub { font-size: 11px; color: var(--o3d-muted); font-weight: 500; }
.vega-o3d-badge {
  position: absolute;
  left: 0;
  top: 0;
  transform: translate3d(-9999px, -9999px, 0) translate(-50%, -100%);
  will-change: transform;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.15;
  white-space: nowrap;
  box-shadow: 0 6px 16px rgba(15, 23, 42, 0.22);
  pointer-events: none;
}
.vega-o3d-badge.kind-urgent {
  background: linear-gradient(135deg, #ef4444, #dc2626);
  color: #ffffff;
  border: 1px solid rgba(255, 255, 255, 0.45);
  animation: vega-o3d-pulse 1.25s ease-in-out infinite;
  pointer-events: auto;
  cursor: pointer;
}
.vega-o3d-badge.kind-idea {
  background: var(--o3d-bg-strong);
  color: #2563eb;
  border: 1px solid rgba(59, 130, 246, 0.36);
  backdrop-filter: blur(12px);
}
.vega-o3d-overlay[data-tone="dark"] .vega-o3d-badge.kind-idea,
:root[data-theme="ink-dark"] .vega-o3d-overlay .vega-o3d-badge.kind-idea {
  color: #93c5fd;
  border-color: rgba(147, 197, 253, 0.36);
}
.vega-o3d-edge-arrow {
  position: absolute;
  left: 0;
  top: 0;
  z-index: 14;
  transform: translate3d(-9999px, -9999px, 0) translate(-50%, -50%);
  will-change: transform;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 999px;
  background: rgba(220, 38, 38, 0.94);
  color: #ffffff;
  border: 1px solid rgba(255, 226, 226, 0.65);
  box-shadow: 0 8px 22px rgba(185, 28, 28, 0.38);
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  pointer-events: auto;
  white-space: nowrap;
  transition: background 0.14s ease, filter 0.14s ease;
}
.vega-o3d-edge-arrow:hover { background: #b91c1c; filter: brightness(1.06); }
.vega-o3d-edge-chevron { display: inline-block; font-size: 11px; line-height: 1; }
@keyframes vega-o3d-pulse {
  0%, 100% { box-shadow: 0 6px 16px rgba(220, 38, 38, 0.32), 0 0 0 0 rgba(239, 68, 68, 0.42); filter: brightness(1); }
  50% { box-shadow: 0 8px 22px rgba(220, 38, 38, 0.48), 0 0 0 5px rgba(239, 68, 68, 0.0); filter: brightness(1.09); }
}
@media (prefers-reduced-motion: reduce) {
  .vega-o3d-badge.kind-urgent { animation: none; }
}
`;
  document.head.appendChild(style);
}

// ============================================================================
// 5. Procedural High-Craft Canvas Textures (Theme-Aware & Pre-Baked Glows!)
// ============================================================================

function makeOakFloorTextures(themeColors, seedHash = 42) {
  const W = 1024;
  const H = 1024;
  const colCanvas = document.createElement("canvas");
  colCanvas.width = W;
  colCanvas.height = H;
  const ctx = colCanvas.getContext("2d");

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = W;
  roughCanvas.height = H;
  const rctx = roughCanvas.getContext("2d");

  const baseRgb = hexToRgbObj(themeColors.floorBase, { r: 236, g: 221, b: 196 });
  const altRgb = hexToRgbObj(themeColors.floorAlt, { r: 229, g: 213, b: 186 });
  const hiRgb = hexToRgbObj(themeColors.floorHighlight, { r: 245, g: 235, b: 216 });
  const lineRgb = hexToRgbObj(themeColors.floorPlankLine, { r: 195, g: 175, b: 145 });

  ctx.fillStyle = themeColors.floorBase || "#efe4d2";
  ctx.fillRect(0, 0, W, H);
  rctx.fillStyle = "#b0b0b0";
  rctx.fillRect(0, 0, W, H);

  const rows = 14;
  const rowH = H / rows;
  const rand = makeRng(seedHash ^ 0x9e3779b9);

  for (let r = 0; r < rows; r++) {
    const y = r * rowH;
    const cols = 3;
    const offset = (r % 2) * (W / (cols * 2)) + (rand() - 0.5) * 56;
    for (let c = -1; c <= cols; c++) {
      const x = c * (W / cols) + offset;
      const pw = W / cols;
      const mix = rand();
      const tone = (rand() - 0.5) * 14;
      const R = lerp(baseRgb.r, altRgb.r, mix) + tone;
      const G = lerp(baseRgb.g, altRgb.g, mix) + tone * 0.88;
      const B = lerp(baseRgb.b, altRgb.b, mix) + tone * 0.76;
      ctx.fillStyle = rgbCss(R, G, B);
      ctx.fillRect(x, y, pw, rowH);

      const roughVal = Math.round(166 + (rand() - 0.5) * 26);
      rctx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
      rctx.fillRect(x, y, pw, rowH);

      for (let g = 0; g < 15; g++) {
        const gy = y + rand() * rowH;
        ctx.strokeStyle = rand() > 0.5
          ? rgbCss(lineRgb.r * 0.85, lineRgb.g * 0.82, lineRgb.b * 0.78, 0.08 + rand() * 0.09)
          : rgbCss(hiRgb.r, hiRgb.g, hiRgb.b, 0.06 + rand() * 0.08);
        ctx.lineWidth = 0.8 + rand() * 1.5;
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.bezierCurveTo(
          x + pw * 0.33, gy + (rand() - 0.5) * 5,
          x + pw * 0.66, gy + (rand() - 0.5) * 5,
          x + pw, gy + (rand() - 0.5) * 3,
        );
        ctx.stroke();
      }
      ctx.strokeStyle = rgbCss(lineRgb.r * 0.76, lineRgb.g * 0.72, lineRgb.b * 0.68, 0.24);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 0.5, y + 0.5, pw - 1, rowH - 1);
      rctx.strokeStyle = "#d6d6d6";
      rctx.lineWidth = 2;
      rctx.strokeRect(x, y, pw, rowH);
    }
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2.6, 1.8);
  map.anisotropy = 8;

  const roughMap = new THREE.CanvasTexture(roughCanvas);
  roughMap.wrapS = roughMap.wrapT = THREE.RepeatWrapping;
  roughMap.repeat.set(2.6, 1.8);
  return { map, roughMap };
}

function makeTerrazzoTexture(themeColors, seedHash = 109) {
  const S = 512;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");
  ctx.fillStyle = themeColors.terrazzoBase || "#f3ede3";
  ctx.fillRect(0, 0, S, S);

  const chipPalette = [
    ...(themeColors.terrazzoChips || ["#c9b89e", "#95aa96", "#d99d7a", "#c4c0b8"]),
    themeColors.terrazzoBorder || "#ddd4c5",
    "#606a78",
  ];
  const rand = makeRng(seedHash ^ 0x517cc1b7);
  for (let i = 0; i < 400; i++) {
    const cx = rand() * S;
    const cy = rand() * S;
    const r = 2.4 + rand() * 8.2;
    const sides = 4 + Math.floor(rand() * 4);
    ctx.fillStyle = chipPalette[Math.floor(rand() * chipPalette.length)];
    ctx.globalAlpha = 0.54 + rand() * 0.38;
    ctx.beginPath();
    for (let k = 0; k < sides; k++) {
      const ang = (k / sides) * Math.PI * 2 + rand() * 0.45;
      const rad = r * (0.65 + rand() * 0.5);
      const px = cx + Math.cos(ang) * rad;
      const py = cy + Math.sin(ang) * rad;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.0, 1.0);
  tex.anisotropy = 8;
  return tex;
}

function makeWovenRugTexture(baseHex, innerHex, borderHex) {
  const S = 512;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");
  ctx.fillStyle = baseHex || "#ece4d4";
  ctx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 6) {
    ctx.fillStyle = (y / 6) % 2 === 0 ? "rgba(120,105,88,0.065)" : "rgba(255,252,246,0.075)";
    ctx.fillRect(0, y, S, 3);
  }
  for (let x = 0; x < S; x += 8) {
    ctx.fillStyle = (x / 8) % 2 === 0 ? "rgba(110,95,80,0.05)" : "rgba(255,255,255,0.05)";
    ctx.fillRect(x, 0, 4, S);
  }
  ctx.strokeStyle = borderHex || "#d0c2ac";
  ctx.lineWidth = 10;
  ctx.strokeRect(22, 22, S - 44, S - 44);
  ctx.strokeStyle = innerHex || "#f4eee2";
  ctx.lineWidth = 3;
  ctx.strokeRect(38, 38, S - 76, S - 76);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeContactShadowTexture() {
  const S = 128;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(32, 26, 20, 0.34)");
  g.addColorStop(0.55, "rgba(32, 26, 20, 0.14)");
  g.addColorStop(1, "rgba(32, 26, 20, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}

function makeRadialGlowTexture(r = 255, g = 216, b = 148) {
  const S = 128;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");
  const gr = ctx.createRadialGradient(S / 2, S / 2, 2, S / 2, S / 2, S / 2);
  gr.addColorStop(0, `rgba(${r},${g},${b},0.82)`);
  gr.addColorStop(0.42, `rgba(${r},${g},${b},0.34)`);
  gr.addColorStop(1, `rgba(${r},${g},${b},0.0)`);
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSunbeamTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0.0, "rgba(255, 245, 220, 0.0)");
  g.addColorStop(0.18, "rgba(255, 245, 220, 0.28)");
  g.addColorStop(0.65, "rgba(255, 242, 214, 0.12)");
  g.addColorStop(1.0, "rgba(255, 240, 210, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

/** Pre-baked delicate translucent pastel rainbow arc for `rainbow_clear` (baked ONCE!). */
function makeRainbowArcTexture() {
  const W = 512;
  const H = 256;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  const cx = W * 0.5;
  const cy = H * 1.06;
  const rInner = H * 0.56;
  const rOuter = H * 0.96;
  const rg = ctx.createRadialGradient(cx, cy, rInner, cx, cy, rOuter);
  rg.addColorStop(0.0, "rgba(196, 178, 255, 0.0)");
  rg.addColorStop(0.12, "rgba(192, 174, 252, 0.34)");
  rg.addColorStop(0.26, "rgba(154, 198, 255, 0.40)");
  rg.addColorStop(0.40, "rgba(156, 232, 214, 0.42)");
  rg.addColorStop(0.54, "rgba(252, 240, 162, 0.44)");
  rg.addColorStop(0.68, "rgba(255, 202, 152, 0.42)");
  rg.addColorStop(0.82, "rgba(255, 168, 186, 0.38)");
  rg.addColorStop(1.0, "rgba(255, 168, 186, 0.0)");
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);
  // Softly dissolve legs into horizon mist
  ctx.globalCompositeOperation = "destination-in";
  const vg = ctx.createLinearGradient(0, 0, 0, H);
  vg.addColorStop(0.0, "rgba(255,255,255,0.92)");
  vg.addColorStop(0.58, "rgba(255,255,255,0.78)");
  vg.addColorStop(0.86, "rgba(255,255,255,0.22)");
  vg.addColorStop(1.0, "rgba(255,255,255,0.0)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = "source-over";
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Pre-baked feathered horizontal mist bank veil for `overcast_mist` & `storm_fog` (baked ONCE!). */
function makeMistVeilTexture() {
  const W = 512;
  const H = 128;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  const puffs = [
    { x: 96, y: 66, rx: 112, ry: 44, a: 0.42 },
    { x: 210, y: 58, rx: 140, ry: 50, a: 0.56 },
    { x: 330, y: 68, rx: 132, ry: 46, a: 0.48 },
    { x: 424, y: 62, rx: 98, ry: 38, a: 0.36 },
  ];
  for (const p of puffs) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.rx / p.ry, 1);
    const rg = ctx.createRadialGradient(0, 0, 2, 0, 0, p.ry);
    rg.addColorStop(0.0, `rgba(255,255,255,${p.a})`);
    rg.addColorStop(0.55, `rgba(255,255,255,${(p.a * 0.45).toFixed(3)})`);
    rg.addColorStop(1.0, "rgba(255,255,255,0.0)");
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(0, 0, p.ry, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Pre-baked ultra-soft angled cloud shadow sweep band for `partly_cloudy` (baked ONCE!). */
function makeCloudShadowTexture() {
  const W = 256;
  const H = 128;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  const rg = ctx.createRadialGradient(W * 0.5, H * 0.5, 8, W * 0.5, H * 0.5, W * 0.48);
  rg.addColorStop(0.0, "rgba(38, 56, 86, 0.55)");
  rg.addColorStop(0.55, "rgba(38, 56, 86, 0.22)");
  rg.addColorStop(1.0, "rgba(38, 56, 86, 0.0)");
  ctx.fillStyle = rg;
  ctx.fillRect(0, 0, W, H);
  return new THREE.CanvasTexture(c);
}

function makeSkylineWindowsTexture(seed = 331) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 384;
  const wctx = c.getContext("2d");
  wctx.fillStyle = "#000000";
  wctx.fillRect(0, 0, 256, 384);
  const r = makeRng(seed);
  for (let row = 2; row < 26; row++) {
    for (let col = 2; col < 15; col++) {
      if (r() > 0.70) {
        wctx.fillStyle = r() > 0.28 ? "#ffcf86" : "#9cc4ff";
        wctx.globalAlpha = 0.48 + r() * 0.48;
        wctx.fillRect(col * 16, row * 14, 7, 5);
      }
    }
  }
  wctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStudioSignTexture(groupCode = "") {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 84;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#242a34";
  ctx.fillRect(0, 0, 512, 84);
  ctx.fillStyle = "#efd295";
  ctx.font = "700 30px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(groupCode ? `✦  VEGA STUDIO · ${groupCode}` : "✦  VEGA  STUDIO", 256, 44);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFramedArtTexture(variant, themeColors) {
  const W = 256;
  const H = 320;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#faf7f1";
  ctx.fillRect(0, 0, W, H);
  if (variant === "bauhaus") {
    ctx.fillStyle = themeColors.accent || "#2860e1";
    ctx.beginPath(); ctx.arc(105, 130, 62, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = themeColors.pillowA || "#d47452";
    ctx.fillRect(118, 128, 92, 132);
    ctx.fillStyle = themeColors.ink || "#2c2e38";
    ctx.beginPath(); ctx.arc(164, 90, 26, 0, Math.PI * 2); ctx.fill();
  } else if (variant === "botanical") {
    ctx.strokeStyle = "#487450";
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(128, 280); ctx.quadraticCurveTo(116, 170, 136, 62); ctx.stroke();
    ctx.fillStyle = "#5c8c62";
    for (let i = 0; i < 6; i++) {
      const y = 92 + i * 28;
      const side = i % 2 === 0 ? -1 : 1;
      ctx.beginPath(); ctx.ellipse(128 + side * 34, y, 30, 13, side * 0.42, 0, Math.PI * 2); ctx.fill();
    }
  } else if (variant === "calligraphy") {
    ctx.strokeStyle = "#2b2c2a";
    ctx.lineWidth = 14;
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.arc(128, 154, 68, 0.35, Math.PI * 2.08); ctx.stroke();
    ctx.fillStyle = "#c94a38";
    ctx.fillRect(172, 224, 24, 24);
  } else {
    const g = ctx.createLinearGradient(0, 20, 0, 200);
    g.addColorStop(0, themeColors.glassTint || "#d8effb");
    g.addColorStop(1, themeColors.deskHighlight || "#f5e3c6");
    ctx.fillStyle = g;
    ctx.fillRect(24, 24, W - 48, 176);
    ctx.fillStyle = themeColors.pillowA || "#e0846c";
    ctx.beginPath(); ctx.arc(154, 146, 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = themeColors.tableWood || "#8e6847";
    ctx.fillRect(24, 194, W - 48, 100);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWallClockCanvas() {
  const S = 256;
  const c = document.createElement("canvas");
  c.width = S;
  c.height = S;
  const ctx = c.getContext("2d");
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  let lastKey = "";
  const clockApi = {
    tex,
    update(townHour = 10.5) {
      const hNorm = ((Number(townHour) || 10.5) % 24 + 24) % 24;
      const minsTotal = Math.floor(hNorm * 60);
      const key = String(minsTotal);
      if (key === lastKey) return;
      lastKey = key;
      ctx.clearRect(0, 0, S, S);
      ctx.fillStyle = "#faf6ef";
      ctx.beginPath(); ctx.arc(S / 2, S / 2, 122, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * Math.PI * 2;
        const r1 = i % 3 === 0 ? 94 : 102;
        ctx.strokeStyle = i % 3 === 0 ? "#2c333d" : "#9aa2af";
        ctx.lineWidth = i % 3 === 0 ? 5 : 2.5;
        ctx.beginPath();
        ctx.moveTo(S / 2 + Math.cos(ang) * r1, S / 2 + Math.sin(ang) * r1);
        ctx.lineTo(S / 2 + Math.cos(ang) * 112, S / 2 + Math.sin(ang) * 112);
        ctx.stroke();
      }
      const m = minsTotal % 60;
      const h = hNorm % 12;
      const drawHand = (ang, len, w, col) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = w;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(S / 2, S / 2);
        ctx.lineTo(S / 2 + Math.cos(ang - Math.PI / 2) * len, S / 2 + Math.sin(ang - Math.PI / 2) * len);
        ctx.stroke();
      };
      drawHand((h / 12) * Math.PI * 2, 56, 7, "#242a34");
      drawHand((m / 60) * Math.PI * 2, 86, 5, "#3b4352");
      ctx.fillStyle = "#d98a36";
      ctx.beginPath(); ctx.arc(S / 2, S / 2, 7, 0, Math.PI * 2); ctx.fill();
      tex.needsUpdate = true;
    },
  };
  clockApi.update(10.5);
  return clockApi;
}

function createStarWhiteboardCanvas(accentHex = "#2860e1") {
  const W = 512;
  const H = 360;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  function redraw(stars = [], groupLabel = "工作室群星图") {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#f5f8fc");
    bg.addColorStop(1, "#e8eff7");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = "rgba(100, 120, 155, 0.14)";
    for (let x = 24; x < W - 20; x += 24) {
      for (let y = 24; y < H - 20; y += 24) {
        ctx.beginPath(); ctx.arc(x, y, 1.3, 0, Math.PI * 2); ctx.fill();
      }
    }

    ctx.fillStyle = "#263248";
    ctx.font = "700 18px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText(`✦ ${groupLabel}`, 24, 38);
    ctx.fillStyle = "#7b8aa5";
    ctx.font = "500 11.5px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.fillText("LIVE CONSTELLATION MAP · CLICK TO INSPECT", 24, 56);

    const pts = stars.length > 0
      ? stars.slice(0, 8).map((s, idx) => {
          const ang = (idx / Math.max(1, Math.min(8, stars.length))) * Math.PI * 2 - Math.PI * 0.4;
          const rx = idx % 2 === 0 ? 148 : 96;
          const ry = idx % 2 === 0 ? 92 : 66;
          return {
            x: 248 + Math.cos(ang) * rx,
            y: 192 + Math.sin(ang) * ry,
            col: s.hex || accentHex,
            label: String(s.name || "同事").slice(0, 6),
          };
        })
      : [
          { x: 118, y: 155, col: "#2c62e8", label: "架构主星" },
          { x: 252, y: 118, col: "#7c3aed", label: "美学主星" },
          { x: 386, y: 146, col: "#475569", label: "审计主星" },
          { x: 185, y: 266, col: "#c97a3a", label: "咖啡主星" },
          { x: 338, y: 262, col: "#15803d", label: "节奏主星" },
        ];

    ctx.strokeStyle = "rgba(79, 114, 218, 0.36)";
    ctx.lineWidth = 2.1;
    ctx.setLineDash([6, 4]);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      if (pts.length >= 4 && i + 2 < pts.length) {
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(pts[i + 2].x, pts[i + 2].y); ctx.stroke();
      }
    }
    ctx.setLineDash([]);

    for (const p of pts) {
      const rg = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, 26);
      rg.addColorStop(0, `${p.col}55`);
      rg.addColorStop(1, `${p.col}00`);
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.arc(p.x, p.y, 26, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(p.x, p.y, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.fillStyle = "#1e293b";
      ctx.font = "600 12.5px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(p.label, p.x, p.y + 24);
    }
    ctx.textAlign = "left";
    [{ x: 422, y: 252, c: "#fef08a" }, { x: 454, y: 282, c: "#fed7aa" }].forEach((n) => {
      ctx.fillStyle = n.c;
      ctx.fillRect(n.x, n.y, 40, 38);
      ctx.fillStyle = "rgba(0,0,0,0.12)";
      ctx.fillRect(n.x + 6, n.y + 11, 24, 3);
      ctx.fillRect(n.x + 6, n.y + 19, 18, 3);
    });
    tex.needsUpdate = true;
  }

  redraw();
  return { tex, redraw };
}

function makeSprintBoardTexture(accentHex = "#2860e1") {
  const W = 320;
  const H = 220;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#f9f6f0";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, W, 32);
  ctx.fillStyle = "#ffffff";
  ctx.font = "700 14px -apple-system, BlinkMacSystemFont, sans-serif";
  ctx.fillText("✦ 任务看板 · SPRINT BOARD", 14, 21);
  const cols = ["#fef3c7", "#dbeafe", "#dcfce7"];
  const headers = ["待认领", "进行中", "已完成"];
  for (let i = 0; i < 3; i++) {
    const x = 12 + i * 102;
    ctx.fillStyle = cols[i];
    ctx.fillRect(x, 42, 92, 166);
    ctx.fillStyle = "#334155";
    ctx.font = "700 11px sans-serif";
    ctx.fillText(headers[i], x + 8, 58);
    for (let card = 0; card < 3; card++) {
      const cy = 68 + card * 44;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x + 7, cy, 78, 34);
      ctx.fillStyle = i === 0 ? "#f59e0b" : i === 1 ? "#2563eb" : "#16a34a";
      ctx.fillRect(x + 12, cy + 8, 34, 4);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(x + 12, cy + 18, 56, 4);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createMonitorAtlas(slotCount = 12) {
  const COLS = 4;
  const ROWS = 3;
  const TILE_W = 256;
  const TILE_H = 170;
  const W = COLS * TILE_W; // 1024
  const H = ROWS * TILE_H; // 512
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#141c2f";
  ctx.fillRect(0, 0, W, H);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const standbyKeys = new Array(Math.max(12, slotCount)).fill("");
  let dirty = false;

  function drawSlot(slotIdx, theme, time, isActive, townHour = 10.5) {
    const idx = slotIdx % (COLS * ROWS);
    if (!isActive) {
      const key = formatTownHour(townHour);
      if (standbyKeys[idx] === key) return false;
      standbyKeys[idx] = key;
    } else {
      standbyKeys[idx] = "";
    }

    const col = idx % COLS;
    const row = Math.floor(idx / COLS);
    const ox = col * TILE_W;
    const oy = row * TILE_H;

    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, TILE_W, TILE_H);
    ctx.clip();
    ctx.translate(ox, oy);

    if (!isActive) {
      const key = formatTownHour(townHour);
      const g = ctx.createLinearGradient(0, 0, TILE_W, TILE_H);
      g.addColorStop(0, "#141c2f");
      g.addColorStop(1, "#1e2a45");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, TILE_W, TILE_H);
      ctx.fillStyle = "rgba(226, 236, 255, 0.80)";
      ctx.font = "600 34px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillText(key, TILE_W / 2, TILE_H / 2 + 8);
      ctx.font = "500 10px sans-serif";
      ctx.fillStyle = "rgba(155, 178, 222, 0.58)";
      ctx.fillText("VEGA STUDIO · STANDBY", TILE_W / 2, TILE_H / 2 + 30);
      ctx.textAlign = "left";
    } else if (theme === "code") {
      ctx.fillStyle = "#0f1626";
      ctx.fillRect(0, 0, TILE_W, TILE_H);
      ctx.fillStyle = "#172036";
      ctx.fillRect(0, 0, 38, TILE_H);
      ctx.fillRect(0, 0, TILE_W, 15);
      ["#f87171", "#fbbf24", "#4ade80"].forEach((colHex, i) => {
        ctx.fillStyle = colHex;
        ctx.beginPath(); ctx.arc(9 + i * 8, 7.5, 2.4, 0, Math.PI * 2); ctx.fill();
      });
      const scroll = (time * 14) % 18;
      const palette = ["#60a5fa", "#c084fc", "#34d399", "#fbbf24", "#e2e8f0", "#fb7185"];
      for (let rIdx = 0; rIdx < 12; rIdx++) {
        const y = 23 + rIdx * 11 - scroll * 0.5;
        if (y < 17 || y > TILE_H - 22) continue;
        let x = 46 + ((rIdx * 7) % 3) * 10;
        const segs = 2 + (rIdx % 3);
        for (let s = 0; s < segs; s++) {
          const segW = 14 + ((rIdx * 17 + s * 31) % 38);
          ctx.fillStyle = palette[(rIdx + s * 2) % palette.length];
          ctx.fillRect(x, y, segW, 4.8);
          x += segW + 5;
        }
      }
      ctx.fillStyle = "#132a24";
      ctx.fillRect(38, TILE_H - 20, TILE_W - 38, 20);
      ctx.fillStyle = "#34d399";
      ctx.font = "600 9px ui-monospace, monospace";
      ctx.fillText("✓ specs passing · active", 44, TILE_H - 7);
    } else if (theme === "design") {
      ctx.fillStyle = "#f8f6fc";
      ctx.fillRect(0, 0, TILE_W, TILE_H);
      ctx.fillStyle = "#ebe6f7";
      ctx.fillRect(0, 0, 40, TILE_H);
      ctx.fillRect(0, 0, TILE_W, 16);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(58, 28, 138, 118);
      ctx.strokeStyle = "#7c3aed";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(58, 28, 138, 118);
      const g = ctx.createLinearGradient(66, 36, 188, 86);
      g.addColorStop(0, "#8b5cf6");
      g.addColorStop(1, "#38bdf8");
      ctx.fillStyle = g;
      ctx.fillRect(66, 36, 122, 46);
      const pulse = Math.sin(time * 2.4) * 2;
      ctx.fillStyle = "#f1eefb";
      ctx.fillRect(66, 90, 58, 44);
      ctx.fillRect(130, 90, 58, 44);
      ["#7c3aed", "#2c62e8", "#f59e0b", "#10b981", "#ec4899"].forEach((colHex, i) => {
        ctx.fillStyle = colHex;
        ctx.beginPath(); ctx.arc(226, 38 + i * 22 + pulse * 0.3, 6.2, 0, Math.PI * 2); ctx.fill();
      });
    } else if (theme === "logs") {
      ctx.fillStyle = "#111827";
      ctx.fillRect(0, 0, TILE_W, TILE_H);
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(0, 0, TILE_W, 19);
      ctx.fillStyle = "#f59e0b";
      ctx.font = "700 9px ui-monospace, monospace";
      ctx.fillText("TRACE INSPECTOR · LIVE", 10, 13);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 20; i++) {
        const px = 12 + i * 11.5;
        const py = 70 + Math.sin(i * 0.55 + time * 2.2) * 18 + Math.cos(i * 1.1) * 7;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      [
        { x: 14, w: 76, c: "#38bdf8" },
        { x: 44, w: 96, c: "#fbbf24" },
        { x: 92, w: 74, c: "#34d399" },
        { x: 138, w: 86, c: "#f87171" },
      ].forEach((sp, i) => {
        ctx.fillStyle = sp.c;
        ctx.fillRect(sp.x + Math.sin(time * 1.4 + i) * 6, 108 + i * 13, sp.w, 7.5);
      });
    } else {
      ctx.fillStyle = "#f6f8f6";
      ctx.fillRect(0, 0, TILE_W, TILE_H);
      ctx.fillStyle = "#15803d";
      ctx.fillRect(0, 0, TILE_W, 19);
      ctx.fillStyle = "#ffffff";
      ctx.font = "600 9px sans-serif";
      ctx.fillText("STUDIO METRICS · PULSE", 10, 13);
      const cols = ["#e6f4ea", "#eef2ff", "#fef3c7"];
      for (let cIdx = 0; cIdx < 3; cIdx++) {
        const x = 10 + cIdx * 81;
        ctx.fillStyle = cols[cIdx];
        ctx.fillRect(x, 28, 74, 132);
        for (let card = 0; card < 3; card++) {
          const cy = 36 + card * 36 + (cIdx === 1 && card === 1 ? Math.sin(time * 2) * 1.5 : 0);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(x + 5, cy, 64, 28);
          ctx.fillStyle = cIdx === 0 ? "#16a34a" : cIdx === 1 ? "#2c62e8" : "#d97706";
          ctx.fillRect(x + 9, cy + 6, 28, 4.5);
          ctx.fillStyle = "#cbd5e1";
          ctx.fillRect(x + 9, cy + 15, 44, 3.5);
        }
      }
    }
    ctx.restore();
    dirty = true;
    return true;
  }

  function commit() {
    if (dirty) {
      tex.needsUpdate = true;
      dirty = false;
    }
  }

  function getSlotUV(slotIdx) {
    const idx = slotIdx % (COLS * ROWS);
    const col = idx % COLS;
    const row = Math.floor(idx / COLS);
    const padU = 1.5 / W;
    const padV = 1.5 / H;
    return {
      u0: (col * TILE_W) / W + padU,
      u1: ((col + 1) * TILE_W) / W - padU,
      v0: 1 - ((row + 1) * TILE_H) / H + padV,
      v1: 1 - (row * TILE_H) / H - padV,
    };
  }

  return { tex, drawSlot, commit, getSlotUV };
}

// ============================================================================
// 6. Continuous 5-Phase Real-World Lighting Table (Warm Inviting Night/Evening)
// ============================================================================

const LIGHTING_KEYFRAMES = [
  {
    h: 0.0,
    skyTop: "#0b1428", skyMid: "#162442", skyBot: "#101a30", skyGlow: "#4665a8", glowStr: 0.26, starAlpha: 0.94,
    sunPos: [-12, 14, -10], sunColor: "#8caef0", sunInt: 0.56,
    hemiSky: "#4c6296", hemiGround: "#523c2a", hemiInt: 0.54,
    fillColor: "#ffd4a3", fillInt: 0.28,
    envInt: 0.29, exposure: 1.12, beamColor: "#8db2f8", beamOp: 0.09,
    skylineColor: "#1a2847", skylineOp: 0.84, skylineWinEmissive: 1.62,
    pendantInt: 6.2, pendantGlow: 2.95, pendantHalo: 0.66,
    deskLampActive: 4.5, deskLampIdle: 1.18, deskConeOp: 0.32, deskPoolOp: 0.50,
    confInt: 3.5, floorLampInt: 4.8, floorHalo: 0.60, signEmissive: 1.68, wbEmissive: 0.46,
  },
  {
    h: 4.5,
    skyTop: "#101b34", skyMid: "#1e2c50", skyBot: "#151d34", skyGlow: "#556ea8", glowStr: 0.28, starAlpha: 0.74,
    sunPos: [-13, 12, -8], sunColor: "#93aee8", sunInt: 0.62,
    hemiSky: "#52669a", hemiGround: "#56402e", hemiInt: 0.56,
    fillColor: "#ffd6ab", fillInt: 0.28,
    envInt: 0.30, exposure: 1.12, beamColor: "#a2bcff", beamOp: 0.11,
    skylineColor: "#202e4e", skylineOp: 0.78, skylineWinEmissive: 1.38,
    pendantInt: 5.5, pendantGlow: 2.65, pendantHalo: 0.58,
    deskLampActive: 4.1, deskLampIdle: 1.08, deskConeOp: 0.28, deskPoolOp: 0.44,
    confInt: 3.1, floorLampInt: 4.3, floorHalo: 0.52, signEmissive: 1.48, wbEmissive: 0.42,
  },
  {
    h: 6.5,
    skyTop: "#a6bfd9", skyMid: "#f0d4c8", skyBot: "#e0c8b8", skyGlow: "#ffcca3", glowStr: 0.48, starAlpha: 0.10,
    sunPos: [-16, 10.5, -5.5], sunColor: "#ffd1a8", sunInt: 1.98,
    hemiSky: "#f4dce0", hemiGround: "#cfa98e", hemiInt: 0.76,
    fillColor: "#e6d8f5", fillInt: 0.34,
    envInt: 0.43, exposure: 1.06, beamColor: "#ffe0be", beamOp: 0.30,
    skylineColor: "#c8bbc6", skylineOp: 0.28, skylineWinEmissive: 0.24,
    pendantInt: 1.25, pendantGlow: 0.84, pendantHalo: 0.16,
    deskLampActive: 1.15, deskLampIdle: 0.22, deskConeOp: 0.08, deskPoolOp: 0.14,
    confInt: 0.90, floorLampInt: 1.05, floorHalo: 0.16, signEmissive: 0.56, wbEmissive: 0.18,
  },
  {
    h: 9.5,
    skyTop: "#c4d8ee", skyMid: "#ece6dc", skyBot: "#dfd4c6", skyGlow: "#fff2d8", glowStr: 0.36, starAlpha: 0.0,
    sunPos: [-14, 16, -6], sunColor: "#fff5e4", sunInt: 2.52,
    hemiSky: "#dceaff", hemiGround: "#e6d2b6", hemiInt: 0.94,
    fillColor: "#d9e6ff", fillInt: 0.44,
    envInt: 0.54, exposure: 1.06, beamColor: "#fff5dc", beamOp: 0.30,
    skylineColor: "#ced9e4", skylineOp: 0.24, skylineWinEmissive: 0.0,
    pendantInt: 0.08, pendantGlow: 0.16, pendantHalo: 0.0,
    deskLampActive: 0.12, deskLampIdle: 0.0, deskConeOp: 0.0, deskPoolOp: 0.0,
    confInt: 0.10, floorLampInt: 0.08, floorHalo: 0.0, signEmissive: 0.20, wbEmissive: 0.08,
  },
  {
    h: 15.0,
    skyTop: "#dfd0bd", skyMid: "#f2e0c7", skyBot: "#e3cba9", skyGlow: "#ffd79a", glowStr: 0.48, starAlpha: 0.0,
    sunPos: [-17, 11.2, 1.5], sunColor: "#ffdfa8", sunInt: 2.66,
    hemiSky: "#ffebd0", hemiGround: "#d8b791", hemiInt: 0.86,
    fillColor: "#ffe7cc", fillInt: 0.36,
    envInt: 0.50, exposure: 1.04, beamColor: "#ffe0a8", beamOp: 0.38,
    skylineColor: "#d8c7b2", skylineOp: 0.30, skylineWinEmissive: 0.08,
    pendantInt: 0.45, pendantGlow: 0.44, pendantHalo: 0.08,
    deskLampActive: 0.50, deskLampIdle: 0.06, deskConeOp: 0.04, deskPoolOp: 0.08,
    confInt: 0.30, floorLampInt: 0.38, floorHalo: 0.08, signEmissive: 0.36, wbEmissive: 0.10,
  },
  {
    h: 18.0,
    skyTop: "#2f2442", skyMid: "#6b4554", skyBot: "#322436", skyGlow: "#ff9b6a", glowStr: 0.54, starAlpha: 0.26,
    sunPos: [-18, 6.2, 5.5], sunColor: "#ffa26a", sunInt: 1.32,
    hemiSky: "#826ea6", hemiGround: "#543b2f", hemiInt: 0.58,
    fillColor: "#ffc89c", fillInt: 0.26,
    envInt: 0.32, exposure: 1.07, beamColor: "#ffae78", beamOp: 0.22,
    skylineColor: "#3c314e", skylineOp: 0.68, skylineWinEmissive: 0.92,
    pendantInt: 3.60, pendantGlow: 1.98, pendantHalo: 0.42,
    deskLampActive: 3.00, deskLampIdle: 0.62, deskConeOp: 0.20, deskPoolOp: 0.34,
    confInt: 2.40, floorLampInt: 3.00, floorHalo: 0.40, signEmissive: 1.12, wbEmissive: 0.30,
  },
  {
    h: 20.3,
    skyTop: "#172040", skyMid: "#2f335c", skyBot: "#1c203b", skyGlow: "#8c6ca8", glowStr: 0.34, starAlpha: 0.68,
    sunPos: [-14, 11, -5], sunColor: "#9ea6e0", sunInt: 0.72,
    hemiSky: "#5a669e", hemiGround: "#57402e", hemiInt: 0.58,
    fillColor: "#ffd09e", fillInt: 0.30,
    envInt: 0.32, exposure: 1.11, beamColor: "#9eb6f4", beamOp: 0.12,
    skylineColor: "#232c4c", skylineOp: 0.78, skylineWinEmissive: 1.44,
    pendantInt: 5.40, pendantGlow: 2.65, pendantHalo: 0.58,
    deskLampActive: 4.10, deskLampIdle: 1.02, deskConeOp: 0.28, deskPoolOp: 0.45,
    confInt: 3.20, floorLampInt: 4.30, floorHalo: 0.54, signEmissive: 1.52, wbEmissive: 0.42,
  },
  {
    h: 22.3,
    skyTop: "#0b1428", skyMid: "#162442", skyBot: "#101a30", skyGlow: "#4665a8", glowStr: 0.26, starAlpha: 0.94,
    sunPos: [-12, 14, -10], sunColor: "#8caef0", sunInt: 0.56,
    hemiSky: "#4c6296", hemiGround: "#523c2a", hemiInt: 0.54,
    fillColor: "#ffd4a3", fillInt: 0.28,
    envInt: 0.29, exposure: 1.12, beamColor: "#8db2f8", beamOp: 0.09,
    skylineColor: "#1a2847", skylineOp: 0.84, skylineWinEmissive: 1.62,
    pendantInt: 6.2, pendantGlow: 2.95, pendantHalo: 0.66,
    deskLampActive: 4.5, deskLampIdle: 1.18, deskConeOp: 0.32, deskPoolOp: 0.50,
    confInt: 3.5, floorLampInt: 4.8, floorHalo: 0.60, signEmissive: 1.68, wbEmissive: 0.46,
  },
  {
    h: 24.0,
    skyTop: "#0b1428", skyMid: "#162442", skyBot: "#101a30", skyGlow: "#4665a8", glowStr: 0.26, starAlpha: 0.94,
    sunPos: [-12, 14, -10], sunColor: "#8caef0", sunInt: 0.56,
    hemiSky: "#4c6296", hemiGround: "#523c2a", hemiInt: 0.54,
    fillColor: "#ffd4a3", fillInt: 0.28,
    envInt: 0.29, exposure: 1.12, beamColor: "#8db2f8", beamOp: 0.09,
    skylineColor: "#1a2847", skylineOp: 0.84, skylineWinEmissive: 1.62,
    pendantInt: 6.2, pendantGlow: 2.95, pendantHalo: 0.66,
    deskLampActive: 4.5, deskLampIdle: 1.18, deskConeOp: 0.32, deskPoolOp: 0.50,
    confInt: 3.5, floorLampInt: 4.8, floorHalo: 0.60, signEmissive: 1.68, wbEmissive: 0.46,
  },
];

const _cA = new THREE.Color();
const _cB = new THREE.Color();
const _cTheme = new THREE.Color();
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();

function sampleLightingTarget(townHour, weather, themeColors, out, darkUi = false) {
  const hr = ((Number(townHour) || 10.5) % 24 + 24) % 24;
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
  const t = clamp((hr - a.h) / span, 0, 1);
  const s = t * t * (3 - 2 * t);

  out.skyTop.copy(_cA.set(a.skyTop)).lerp(_cB.set(b.skyTop), s);
  out.skyMid.copy(_cA.set(a.skyMid)).lerp(_cB.set(b.skyMid), s);
  out.skyBot.copy(_cA.set(a.skyBot)).lerp(_cB.set(b.skyBot), s);
  out.skyGlow.copy(_cA.set(a.skyGlow)).lerp(_cB.set(b.skyGlow), s);
  out.sunColor.copy(_cA.set(a.sunColor)).lerp(_cB.set(b.sunColor), s);
  out.hemiSky.copy(_cA.set(a.hemiSky)).lerp(_cB.set(b.hemiSky), s);
  out.hemiGround.copy(_cA.set(a.hemiGround)).lerp(_cB.set(b.hemiGround), s);
  out.fillColor.copy(_cA.set(a.fillColor)).lerp(_cB.set(b.fillColor), s);
  out.beamColor.copy(_cA.set(a.beamColor)).lerp(_cB.set(b.beamColor), s);
  out.skylineColor.copy(_cA.set(a.skylineColor)).lerp(_cB.set(b.skylineColor), s);

  _vA.set(a.sunPos[0], a.sunPos[1], a.sunPos[2]);
  _vB.set(b.sunPos[0], b.sunPos[1], b.sunPos[2]);
  out.sunPos.copy(_vA).lerp(_vB, s);

  out.glowStr = lerp(a.glowStr, b.glowStr, s);
  out.starAlpha = lerp(a.starAlpha, b.starAlpha, s);
  out.sunInt = lerp(a.sunInt, b.sunInt, s);
  out.hemiInt = lerp(a.hemiInt, b.hemiInt, s);
  out.fillInt = lerp(a.fillInt, b.fillInt, s);
  out.envInt = lerp(a.envInt, b.envInt, s);
  out.exposure = lerp(a.exposure, b.exposure, s);
  out.beamOp = lerp(a.beamOp, b.beamOp, s);
  out.skylineOp = lerp(a.skylineOp, b.skylineOp, s);
  out.skylineWinEmissive = lerp(a.skylineWinEmissive, b.skylineWinEmissive, s);
  out.pendantInt = lerp(a.pendantInt, b.pendantInt, s);
  out.pendantGlow = lerp(a.pendantGlow, b.pendantGlow, s);
  out.pendantHalo = lerp(a.pendantHalo, b.pendantHalo, s);
  out.deskLampActive = lerp(a.deskLampActive, b.deskLampActive, s);
  out.deskLampIdle = lerp(a.deskLampIdle, b.deskLampIdle, s);
  out.deskConeOp = lerp(a.deskConeOp, b.deskConeOp, s);
  out.deskPoolOp = lerp(a.deskPoolOp, b.deskPoolOp, s);
  out.confInt = lerp(a.confInt, b.confInt, s);
  out.floorLampInt = lerp(a.floorLampInt, b.floorLampInt, s);
  out.floorHalo = lerp(a.floorHalo, b.floorHalo, s);
  out.signEmissive = lerp(a.signEmissive, b.signEmissive, s);
  out.wbEmissive = lerp(a.wbEmissive, b.wbEmissive, s);

  if (themeColors) {
    const isNight = hr < 5.5 || hr >= 21.5;
    const isDusk = hr >= 17.0 && hr < 21.5;
    const themeSkyHex = isNight
      ? themeColors.backdropNight
      : isDusk
        ? themeColors.backdropDusk
        : themeColors.backdropDay;
    if (themeSkyHex) {
      _cTheme.set(themeSkyHex);
      out.skyMid.lerp(_cTheme, isNight ? 0.22 : 0.34);
      out.skyBot.lerp(_cTheme, 0.20);
    }
  }

  // Keep dark skies atmospheric at night instead of washing them flat bright grey
  const dayFactor = 1 - clamp(out.starAlpha, 0, 1) * 0.72;

  switch (weather) {
    case "sparkle_sun":
      out.sunInt *= 1.12;
      out.beamColor.lerp(_cTheme.set("#fff8dc"), 0.25 * dayFactor);
      out.beamOp = Math.min(0.48, out.beamOp * 1.32);
      out.glowStr = Math.min(0.65, out.glowStr * 1.16);
      break;
    case "sun":
      out.sunInt *= 1.03;
      out.beamOp = Math.min(0.38, out.beamOp * 1.06);
      break;
    case "partly_cloudy":
      out.skyTop.lerp(_cTheme.set("#b6cbe2"), 0.16 * dayFactor);
      out.skyMid.lerp(_cTheme.set("#e2e8f0"), 0.14 * dayFactor);
      out.sunInt *= 0.90;
      out.beamOp *= 0.72;
      out.starAlpha *= 0.70;
      break;
    case "breeze":
      out.skyTop.lerp(_cTheme.set("#a2cff2"), 0.18 * dayFactor);
      out.sunInt *= 1.02;
      break;
    case "cloudy":
      out.skyTop.lerp(_cTheme.set("#869bb4"), 0.38 * dayFactor);
      out.skyMid.lerp(_cTheme.set("#b1c0d1"), 0.34 * dayFactor);
      out.skyBot.lerp(_cTheme.set("#9fb0c4"), 0.24 * dayFactor);
      out.sunInt *= lerp(0.84, 0.68, dayFactor);
      out.beamOp *= 0.18;
      out.starAlpha *= 0.24;
      out.pendantInt = Math.max(out.pendantInt, out.pendantInt + 0.85 * dayFactor);
      out.deskLampActive = Math.max(out.deskLampActive, out.deskLampActive + 0.65 * dayFactor);
      out.deskPoolOp = Math.min(0.52, out.deskPoolOp + 0.08 * dayFactor);
      break;
    case "overcast_mist":
      out.skyTop.lerp(_cTheme.set(dayFactor > 0.5 ? "#b4c6cf" : "#223044"), 0.46);
      out.skyMid.lerp(_cTheme.set(dayFactor > 0.5 ? "#d5e0e5" : "#2e3f56"), 0.48);
      out.skyBot.lerp(_cTheme.set(dayFactor > 0.5 ? "#c4d2d8" : "#26354a"), 0.40);
      out.sunInt *= lerp(0.86, 0.64, dayFactor);
      out.beamOp *= 0.16;
      out.starAlpha *= 0.18;
      out.pendantInt = Math.max(out.pendantInt, 1.95);
      out.pendantGlow = Math.max(out.pendantGlow, 1.15);
      out.deskLampActive = Math.max(out.deskLampActive, 1.65);
      out.deskPoolOp = Math.max(out.deskPoolOp, 0.18);
      out.floorLampInt = Math.max(out.floorLampInt, 1.65);
      break;
    case "drizzle":
      out.skyTop.lerp(_cTheme.set(dayFactor > 0.5 ? "#7086a4" : "#16243d"), 0.42);
      out.skyMid.lerp(_cTheme.set(dayFactor > 0.5 ? "#98abc2" : "#223452"), 0.38);
      out.sunInt *= lerp(0.86, 0.62, dayFactor);
      out.beamOp *= 0.14;
      out.starAlpha *= 0.14;
      out.pendantInt = Math.max(out.pendantInt, 2.05);
      out.pendantGlow = Math.max(out.pendantGlow, 1.18);
      out.deskLampActive = Math.max(out.deskLampActive, 1.75);
      out.deskPoolOp = Math.max(out.deskPoolOp, 0.20);
      break;
    case "rain":
      out.skyTop.lerp(_cTheme.set(dayFactor > 0.5 ? "#384b6b" : "#0e1930"), 0.56);
      out.skyMid.lerp(_cTheme.set(dayFactor > 0.5 ? "#506586" : "#192a48"), 0.50);
      out.skyBot.lerp(_cTheme.set(dayFactor > 0.5 ? "#3a4a64" : "#121f38"), 0.44);
      out.sunInt *= lerp(0.84, 0.48, dayFactor);
      out.fillColor.lerp(_cTheme.set("#ffd6a8"), 0.22);
      out.beamOp *= 0.08;
      out.starAlpha = 0;
      out.pendantInt = Math.max(out.pendantInt, 3.3);
      out.pendantGlow = Math.max(out.pendantGlow, 1.72);
      out.pendantHalo = Math.max(out.pendantHalo, 0.36);
      out.deskLampActive = Math.max(out.deskLampActive, 2.65);
      out.deskConeOp = Math.max(out.deskConeOp, 0.16);
      out.deskPoolOp = Math.max(out.deskPoolOp, 0.28);
      out.floorLampInt = Math.max(out.floorLampInt, 2.7);
      out.floorHalo = Math.max(out.floorHalo, 0.34);
      out.confInt = Math.max(out.confInt, 1.9);
      break;
    case "thunder":
      out.skyTop.lerp(_cTheme.set(dayFactor > 0.5 ? "#24304c" : "#0a1124"), 0.66);
      out.skyMid.lerp(_cTheme.set(dayFactor > 0.5 ? "#3a4a68" : "#141f38"), 0.58);
      out.skyBot.lerp(_cTheme.set(dayFactor > 0.5 ? "#2a354e" : "#0f172b"), 0.54);
      out.sunInt *= lerp(0.80, 0.42, dayFactor);
      out.fillColor.lerp(_cTheme.set("#ffd29c"), 0.28);
      out.beamOp *= 0.04;
      out.starAlpha = 0;
      out.pendantInt = Math.max(out.pendantInt, 4.1);
      out.pendantGlow = Math.max(out.pendantGlow, 2.10);
      out.pendantHalo = Math.max(out.pendantHalo, 0.44);
      out.deskLampActive = Math.max(out.deskLampActive, 3.2);
      out.deskConeOp = Math.max(out.deskConeOp, 0.21);
      out.deskPoolOp = Math.max(out.deskPoolOp, 0.34);
      out.floorLampInt = Math.max(out.floorLampInt, 3.3);
      out.floorHalo = Math.max(out.floorHalo, 0.40);
      out.confInt = Math.max(out.confInt, 2.3);
      break;
    case "snow":
      out.skyTop.lerp(_cTheme.set(dayFactor > 0.5 ? "#b0c7e2" : "#182848"), 0.44);
      out.skyMid.lerp(_cTheme.set(dayFactor > 0.5 ? "#dfe9f5" : "#273b60"), 0.42);
      out.skyBot.lerp(_cTheme.set(dayFactor > 0.5 ? "#cedbeb" : "#1f3052"), 0.36);
      out.sunInt *= lerp(0.92, 0.78, dayFactor);
      out.hemiGround.lerp(_cTheme.set("#f2cfb0"), 0.24);
      out.fillColor.lerp(_cTheme.set("#ffdbb0"), 0.30);
      out.beamOp *= 0.22;
      out.starAlpha *= 0.36;
      out.pendantInt = Math.max(out.pendantInt, 3.4);
      out.pendantGlow = Math.max(out.pendantGlow, 1.82);
      out.pendantHalo = Math.max(out.pendantHalo, 0.38);
      out.deskLampActive = Math.max(out.deskLampActive, 2.7);
      out.deskConeOp = Math.max(out.deskConeOp, 0.16);
      out.deskPoolOp = Math.max(out.deskPoolOp, 0.28);
      out.floorLampInt = Math.max(out.floorLampInt, 2.9);
      out.floorHalo = Math.max(out.floorHalo, 0.36);
      break;
    case "sakura_wind":
      out.skyTop.lerp(_cTheme.set("#b4d2f0"), 0.18 * dayFactor);
      out.skyMid.lerp(_cTheme.set("#f9e2ea"), 0.28 * dayFactor);
      out.skyGlow.lerp(_cTheme.set("#ffd0df"), 0.32 * dayFactor);
      out.beamColor.lerp(_cTheme.set("#fff0f4"), 0.30 * dayFactor);
      out.sunInt *= 1.04;
      out.beamOp = Math.min(0.42, out.beamOp * 1.10);
      break;
    case "rainbow_clear":
      out.skyTop.lerp(_cTheme.set("#8ec2f4"), 0.28 * dayFactor);
      out.skyMid.lerp(_cTheme.set("#e6f3fc"), 0.26 * dayFactor);
      out.skyGlow.lerp(_cTheme.set("#fff6de"), 0.24 * dayFactor);
      out.sunInt *= 1.10;
      out.beamOp = Math.min(0.46, out.beamOp * 1.24);
      break;
    case "storm_fog":
      out.skyTop.lerp(_cTheme.set(dayFactor > 0.5 ? "#4b446a" : "#1c1830"), 0.62);
      out.skyMid.lerp(_cTheme.set(dayFactor > 0.5 ? "#726c8f" : "#2d2846"), 0.58);
      out.skyBot.lerp(_cTheme.set(dayFactor > 0.5 ? "#575272" : "#221e38"), 0.54);
      out.sunInt *= lerp(0.78, 0.44, dayFactor);
      out.beamOp *= 0.05;
      out.starAlpha = 0;
      out.pendantInt = Math.max(out.pendantInt, 3.6);
      out.pendantGlow = Math.max(out.pendantGlow, 1.92);
      out.pendantHalo = Math.max(out.pendantHalo, 0.38);
      out.deskLampActive = Math.max(out.deskLampActive, 2.85);
      out.deskConeOp = Math.max(out.deskConeOp, 0.18);
      out.deskPoolOp = Math.max(out.deskPoolOp, 0.32);
      out.floorLampInt = Math.max(out.floorLampInt, 3.0);
      out.floorHalo = Math.max(out.floorHalo, 0.36);
      out.confInt = Math.max(out.confInt, 2.2);
      break;
    default:
      break;
  }

  // Harmonize daytime/bright scenes with Vega Starlight (`ink-dark`) UI into a warm inviting moody studio palette
  if (darkUi) {
    const nightAlready = clamp(out.starAlpha, 0, 1);
    const blend = lerp(0.82, 0.22, nightAlready);
    out.skyTop.lerp(_cA.set("#0a1224"), blend);
    out.skyMid.lerp(_cA.set("#15203b"), blend);
    out.skyBot.lerp(_cA.set("#0f172b"), blend);
    if (themeColors?.backdropNight) {
      out.skyMid.lerp(_cTheme.set(themeColors.backdropNight), 0.24);
      out.skyBot.lerp(_cTheme, 0.18);
    }
    out.skyGlow.lerp(_cA.set("#4462a6"), blend);
    out.glowStr = Math.min(out.glowStr, 0.28);
    if (weather !== "rain" && weather !== "thunder" && weather !== "storm_fog") {
      out.starAlpha = Math.max(out.starAlpha, weather === "cloudy" || weather === "overcast_mist" ? 0.24 : 0.78);
    }

    out.sunColor.lerp(_cA.set("#84a8ea"), blend);
    out.sunInt = Math.min(out.sunInt, lerp(0.64, 0.54, nightAlready));
    out.hemiSky.lerp(_cA.set("#42588c"), blend);
    out.hemiGround.lerp(_cA.set("#4c3929"), blend);
    out.hemiInt = clamp(lerp(out.hemiInt, 0.52, blend * 0.85), 0.46, 0.62);
    out.fillColor.lerp(_cA.set("#f2c89c"), blend * 0.75);
    out.fillInt = clamp(Math.max(out.fillInt, 0.24), 0.22, 0.32);
    out.envInt = clamp(lerp(out.envInt, 0.27, blend * 0.85), 0.24, 0.34);
    out.exposure = Math.min(Math.max(out.exposure, 1.04), 1.09);
    out.beamColor.lerp(_cA.set("#88b0fc"), blend);
    out.beamOp = Math.min(out.beamOp, 0.10);
    out.skylineColor.lerp(_cA.set("#192642"), blend);
    out.skylineOp = Math.max(out.skylineOp, 0.82);
    out.skylineWinEmissive = Math.max(out.skylineWinEmissive, 1.54);

    // Warm inviting interior practical lamps so workstations, espresso bar & lounge glow clearly
    out.pendantInt = Math.max(out.pendantInt, 5.8);
    out.pendantGlow = Math.max(out.pendantGlow, 2.75);
    out.pendantHalo = Math.max(out.pendantHalo, 0.60);
    out.deskLampActive = Math.max(out.deskLampActive, 4.3);
    out.deskLampIdle = Math.max(out.deskLampIdle, 1.08);
    out.deskConeOp = Math.max(out.deskConeOp, 0.29);
    out.deskPoolOp = Math.max(out.deskPoolOp, 0.46);
    out.confInt = Math.max(out.confInt, 3.3);
    out.floorLampInt = Math.max(out.floorLampInt, 4.5);
    out.floorHalo = Math.max(out.floorHalo, 0.56);
    out.signEmissive = Math.max(out.signEmissive, 1.60);
    out.wbEmissive = Math.max(out.wbEmissive, 0.44);
  }
  return out;
}

// ============================================================================
// 7. Shared Character Geometries & Leaf Shapes (Zero Duplicate Buffers!)
// ============================================================================

function createLeafShapeGeometry(scale = 1.0, narrow = false) {
  const wMul = narrow ? 0.45 : 1.0;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.24 * scale * wMul, 0.08 * scale, 0.34 * scale * wMul, 0.32 * scale, 0.22 * scale * wMul, 0.54 * scale);
  shape.bezierCurveTo(0.14 * scale * wMul, 0.68 * scale, 0.05 * scale * wMul, 0.76 * scale, 0, 0.80 * scale);
  shape.bezierCurveTo(-0.05 * scale * wMul, 0.76 * scale, -0.14 * scale * wMul, 0.68 * scale, -0.22 * scale * wMul, 0.54 * scale);
  shape.bezierCurveTo(-0.34 * scale * wMul, 0.32 * scale, -0.24 * scale * wMul, 0.08 * scale, 0, 0);
  const geo = new THREE.ShapeGeometry(shape, 8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, -0.24 * y * y + 0.08 * y + 0.26 * Math.abs(x));
  }
  geo.computeVertexNormals();
  return geo;
}

function createSharedCharacterPool(bag, contactShadowTex) {
  const singleEye = new THREE.CapsuleGeometry(0.020, 0.020, 4, 8);
  const singleGlint = new THREE.SphereGeometry(0.0075, 5, 5);
  const singleBlush = new THREE.CircleGeometry(0.034, 10);
  const singleCup = new THREE.CylinderGeometry(0.052, 0.044, 0.105, 12);
  const singleHandle = new THREE.TorusGeometry(0.028, 0.008, 5, 10);
  const singleCoffee = new THREE.CircleGeometry(0.044, 10);
  const singleRim = new THREE.TorusGeometry(0.052, 0.008, 6, 16);
  const singleBridge = new THREE.BoxGeometry(0.058, 0.010, 0.010);
  const singleLens = new RoundedBoxGeometry(0.092, 0.058, 0.018, 2, 0.014);
  const singleChefBand = new THREE.CylinderGeometry(0.21, 0.22, 0.12, 16);
  const singleChefPuffA = new THREE.SphereGeometry(0.135, 12, 10);
  const singleChefPuffB = new THREE.SphereGeometry(0.11, 12, 10);
  const singleCollar = new THREE.TorusGeometry(0.115, 0.024, 6, 14);
  const singleCard = new RoundedBoxGeometry(0.065, 0.082, 0.012, 2, 0.004);

  // Glossy eyes + crisp white catchlights merged into 1 single vertex-colored geometry!
  const eyesWithGlintsGeo = bag.geo(mergeColoredGeos([
    { geo: singleEye, color: "#1b1f29", matrix: makeTrsMatrix(-0.082, 0.008, 0.224) },
    { geo: singleEye, color: "#1b1f29", matrix: makeTrsMatrix(0.082, 0.008, 0.224) },
    { geo: singleGlint, color: "#ffffff", matrix: makeTrsMatrix(-0.076, 0.018, 0.244) },
    { geo: singleGlint, color: "#ffffff", matrix: makeTrsMatrix(0.088, 0.018, 0.244) },
  ]));
  const blushPairGeo = bag.geo(mergeNormalizedGeos([
    { geo: singleBlush, matrix: makeTrsMatrix(-0.119, -0.042, 0.215, 0, -0.34, 0) },
    { geo: singleBlush, matrix: makeTrsMatrix(0.119, -0.042, 0.215, 0, 0.34, 0) },
  ]));
  // Held steaming mug (ceramic cup + handle + dark espresso surface = 1 single draw call!)
  const mugFullGeo = bag.geo(mergeColoredGeos([
    { geo: singleCup, color: "#f8f7f4" },
    { geo: singleHandle, color: "#f8f7f4", matrix: makeTrsMatrix(0.05, 0, 0) },
    { geo: singleCoffee, color: "#4d2c19", matrix: makeTrsMatrix(0, 0.045, 0, -Math.PI / 2, 0, 0) },
  ]));
  const glassesGeo = bag.geo(mergeNormalizedGeos([
    { geo: singleRim, matrix: makeTrsMatrix(-0.084, 0.008, 0.240) },
    { geo: singleRim, matrix: makeTrsMatrix(0.084, 0.008, 0.240) },
    { geo: singleBridge, matrix: makeTrsMatrix(0, 0.012, 0.240) },
  ]));
  const shadesGeo = bag.geo(mergeNormalizedGeos([
    { geo: singleLens, matrix: makeTrsMatrix(-0.082, 0.010, 0.242) },
    { geo: singleLens, matrix: makeTrsMatrix(0.082, 0.010, 0.242) },
  ]));
  const chefHatGeo = bag.geo(mergeNormalizedGeos([
    { geo: singleChefBand, matrix: makeTrsMatrix(0, 0.21, 0) },
    { geo: singleChefPuffA, matrix: makeTrsMatrix(0, 0.33, 0) },
    { geo: singleChefPuffB, matrix: makeTrsMatrix(-0.10, 0.30, 0.05) },
    { geo: singleChefPuffB, matrix: makeTrsMatrix(0.10, 0.30, 0.05) },
    { geo: singleChefPuffB, matrix: makeTrsMatrix(0, 0.30, -0.08) },
  ]));
  const collarBadgeGeo = bag.geo(mergeNormalizedGeos([
    { geo: singleCollar, matrix: makeTrsMatrix(0, 0.41, 0, Math.PI / 2, 0, 0) },
    { geo: singleCard, matrix: makeTrsMatrix(0.06, 0.24, 0.172) },
  ]));

  [
    singleEye, singleGlint, singleBlush, singleCup, singleHandle, singleCoffee,
    singleRim, singleBridge, singleLens, singleChefBand, singleChefPuffA,
    singleChefPuffB, singleCollar, singleCard,
  ].forEach((g) => g.dispose());

  return {
    shadowGeo: bag.geo(new THREE.PlaneGeometry(0.68, 0.68)),
    shadowMat: bag.mat(new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.54, depthWrite: false })),
    hoverRingGeo: bag.geo(new THREE.RingGeometry(0.35, 0.46, 28)),
    legGeo: bag.geo(new THREE.CapsuleGeometry(0.068, 0.22, 5, 10)),
    shoeGeo: bag.geo(new RoundedBoxGeometry(0.125, 0.086, 0.19, 3, 0.036)),
    bodyGeo: bag.geo(new THREE.CapsuleGeometry(0.19, 0.24, 6, 14)),
    skirtGeo: bag.geo(new THREE.CylinderGeometry(0.17, 0.24, 0.16, 14)),
    sleeveGeo: bag.geo(new THREE.CapsuleGeometry(0.058, 0.20, 5, 10)),
    cuffGeo: bag.geo(new THREE.TorusGeometry(0.055, 0.011, 5, 12)),
    handGeo: bag.geo(new THREE.SphereGeometry(0.055, 10, 8)),
    headGeo: bag.geo(new THREE.SphereGeometry(0.24, 22, 16)),
    eyesWithGlintsGeo,
    blushPairGeo,
    smileGeo: bag.geo(new THREE.TorusGeometry(0.026, 0.0065, 5, 12, Math.PI * 0.85)),
    collarGeo: bag.geo(new THREE.TorusGeometry(0.115, 0.024, 6, 14)),
    collarBadgeGeo,
    glintGeo: bag.geo(new THREE.SphereGeometry(0.0075, 5, 5)),
    mugFullGeo,
    glassesGeo,
    shadesGeo,
    chefHatGeo,
    pickHitGeo: bag.geo(new THREE.CapsuleGeometry(0.34, 0.96, 4, 8)),
    pickHitMat: bag.mat(new THREE.MeshBasicMaterial({ visible: false })),
    // Shared vertex-colored character PBR materials (eliminates 6+ unique materials per actor!)
    charMat: bag.mat(new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.66, metalness: 0.04 })),
    eyesMat: bag.mat(new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.16, metalness: 0.12 })),
    visorMat: bag.mat(new THREE.MeshPhysicalMaterial({
      color: "#e2f1ff",
      transparent: true,
      opacity: 0.30,
      roughness: 0.08,
      metalness: 0.1,
      depthWrite: false,
    })),
  };
}

// ============================================================================
// 8. 3D Sculpted Trophy Miniature Builder (All 8 TownTrophyIcons)
// ============================================================================

function createTrophyMesh(trophy, bag, sharedMats) {
  const g = new THREE.Group();
  const icon = trophy?.icon || "golden_scroll";
  const parts = [];
  const tempGeos = [];
  const addPart = (geo, color, matrix) => {
    tempGeos.push(geo);
    parts.push({ geo, color, matrix });
  };

  addPart(new THREE.CylinderGeometry(0.11, 0.125, 0.032, 14), sharedMats.walnut.color, makeTrsMatrix(0, 0.016, 0));
  addPart(new THREE.CylinderGeometry(0.115, 0.115, 0.01, 14), "#eab308", makeTrsMatrix(0, 0.035, 0));

  if (icon === "all_nighter_lamp") {
    addPart(new THREE.CylinderGeometry(0.012, 0.014, 0.15, 8), "#d9ae62", makeTrsMatrix(-0.02, 0.11, 0, 0, 0, -0.2));
    addPart(new THREE.SphereGeometry(0.068, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), "#d9ae62", makeTrsMatrix(0.02, 0.19, 0));
    addPart(new THREE.SphereGeometry(0.032, 8, 8), "#fff2a8", makeTrsMatrix(0.02, 0.16, 0));
  } else if (icon === "bug_jar") {
    addPart(new THREE.CylinderGeometry(0.065, 0.068, 0.16, 12), "#d7ecfa", makeTrsMatrix(0, 0.12, 0));
    addPart(new THREE.CylinderGeometry(0.052, 0.054, 0.03, 12), "#b89060", makeTrsMatrix(0, 0.21, 0));
    addPart(new THREE.SphereGeometry(0.030, 8, 8), "#bef264", makeTrsMatrix(0.01, 0.12, 0));
  } else if (icon === "web_frame") {
    addPart(new RoundedBoxGeometry(0.18, 0.14, 0.024, 2, 0.006), "#d5dbe3", makeTrsMatrix(0, 0.12, 0));
    addPart(new THREE.PlaneGeometry(0.15, 0.105), "#38bdf8", makeTrsMatrix(0, 0.12, 0.014));
  } else if (icon === "coffee_crown") {
    addPart(new THREE.CylinderGeometry(0.064, 0.05, 0.12, 12), "#faf6ef", makeTrsMatrix(0, 0.10, 0));
    addPart(new THREE.TorusGeometry(0.048, 0.012, 6, 12), "#eab308", makeTrsMatrix(0, 0.185, 0, Math.PI / 2, 0, 0));
  } else if (icon === "star_compass") {
    addPart(new THREE.TorusGeometry(0.075, 0.014, 6, 16), "#eab308", makeTrsMatrix(0, 0.13, 0));
    addPart(new THREE.OctahedronGeometry(0.044, 0), "#60a5fa", makeTrsMatrix(0, 0.13, 0));
  } else if (icon === "cat_plush") {
    addPart(new THREE.SphereGeometry(0.068, 10, 8), "#e8924d", makeTrsMatrix(0, 0.11, 0, 0, 0, 0, 1, 1.15, 0.95));
    addPart(new THREE.ConeGeometry(0.022, 0.045, 6), "#e8924d", makeTrsMatrix(-0.036, 0.185, 0));
    addPart(new THREE.ConeGeometry(0.022, 0.045, 6), "#e8924d", makeTrsMatrix(0.036, 0.185, 0));
  } else if (icon === "firework_box") {
    addPart(new RoundedBoxGeometry(0.13, 0.13, 0.13, 2, 0.016), "#e11d48", makeTrsMatrix(0, 0.105, 0));
    addPart(new THREE.OctahedronGeometry(0.042, 0), "#fde047", makeTrsMatrix(0, 0.215, 0));
  } else {
    addPart(new THREE.CylinderGeometry(0.036, 0.036, 0.18, 12), "#fef3c7", makeTrsMatrix(0, 0.12, 0, 0, 0, 0.55));
    addPart(new THREE.TorusGeometry(0.04, 0.011, 5, 12), "#eab308", makeTrsMatrix(0, 0.12, 0, Math.PI / 2, 0, 0.55));
  }

  const mergedGeo = bag.geo(mergeColoredGeos(parts));
  for (const tg of tempGeos) tg.dispose();
  const trophyMesh = new THREE.Mesh(mergedGeo, sharedMats.vcSatin);
  g.add(trophyMesh);

  const hit = new THREE.Mesh(
    bag.geo(new THREE.SphereGeometry(0.19, 8, 6)),
    bag.mat(new THREE.MeshBasicMaterial({ visible: false })),
  );
  hit.position.y = 0.13;
  hit.userData = { pickType: "trophy", pickId: trophy.id, trophy };
  g.add(hit);
  return { group: g, hit };
}

// ============================================================================
// 9. Articulated 3D Miniature Colleague Builder (All 20 Roles + 12 Colors + 3 Residents)
// ============================================================================

function createColleagueRig(actor, pool, bag) {
  const root = new THREE.Group();
  const spec = actor.spriteObj?.spec || {};
  const hex = actor.hex || "#3878fb";
  const skinColor = SKIN_HEX[spec.skin] || SKIN_HEX.peach;
  const hairColor = spec.hairColor || "#2c2432";
  const coatStyle = spec.coat || "hoodie";
  const hatKind = spec.hatKind || "";
  const hairStyle = spec.hairStyle || "short";
  const eyeStyle = spec.eyeStyle || "";
  const beardKind = spec.beardKind || "";
  const isSkirt = spec.legs === "skirt";

  const hoverRingMat = bag.mat(new THREE.MeshBasicMaterial({
    color: hex,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  const hoverRing = new THREE.Mesh(pool.hoverRingGeo, hoverRingMat);
  hoverRing.rotation.x = -Math.PI / 2;
  hoverRing.position.y = 0.028;
  hoverRing.visible = false;
  freezeStatic(hoverRing);
  root.add(hoverRing);

  const primaryCol = new THREE.Color(hex);
  const outfitColor =
    coatStyle === "labcoat" || coatStyle === "chef" || coatStyle === "spacesuit"
      ? new THREE.Color("#f4f2ee")
      : coatStyle === "cafe"
        ? new THREE.Color("#f7f1e7")
        : coatStyle === "ninja"
          ? new THREE.Color("#252738")
          : primaryCol.clone();
  const pantsColor =
    coatStyle === "spacesuit"
      ? new THREE.Color("#e8ecf2")
      : coatStyle === "overalls"
        ? primaryCol.clone().multiplyScalar(0.68)
        : new THREE.Color("#2e3545");
  const shoeColor =
    spec.boots === "white" ? "#f6f5f2"
      : spec.boots === "brown" ? "#6e472d"
        : spec.boots === "dark" ? "#23262f"
          : "#f2efe9";

  const tempGeos = [];
  const trackTmp = (g) => { tempGeos.push(g); return g; };

  const pelvis = new THREE.Group();
  pelvis.position.y = 0.52;
  root.add(pelvis);

  // 1-2. Articulated Legs (leg + shoe merged -> 1 draw call per leg!)
  const legMergedGeo = bag.geo(mergeColoredGeos([
    { geo: pool.legGeo, color: isSkirt ? skinColor : pantsColor, matrix: makeTrsMatrix(0, -0.17, 0) },
    { geo: pool.shoeGeo, color: shoeColor, matrix: makeTrsMatrix(0, -0.33, 0.03) },
  ]));
  const legL = new THREE.Mesh(legMergedGeo, pool.charMat);
  legL.position.set(-0.10, -0.02, 0);
  legL.castShadow = true;
  pelvis.add(legL);

  const legR = new THREE.Mesh(legMergedGeo, pool.charMat);
  legR.position.set(0.10, -0.02, 0);
  legR.castShadow = true;
  pelvis.add(legR);

  // 3. Articulated Torso (body + skirt/apron/collar/lanyard badge/buttons/stethoscope/backpack/mailBag merged -> 1 draw call!)
  const torso = new THREE.Group();
  torso.position.y = 0.04;
  pelvis.add(torso);

  const torsoParts = [
    { geo: pool.bodyGeo, color: outfitColor, matrix: makeTrsMatrix(0, 0.21, 0, 0, 0, 0, 1.06, 1.0, 0.88) },
  ];
  if (isSkirt) {
    torsoParts.push({ geo: pool.skirtGeo, color: coatStyle === "labcoat" || coatStyle === "cafe" ? primaryCol : pantsColor, matrix: makeTrsMatrix(0, 0.02, 0) });
  }
  if (coatStyle === "apron" || coatStyle === "cafe") {
    torsoParts.push({ geo: trackTmp(new RoundedBoxGeometry(0.30, 0.34, 0.08, 3, 0.028)), color: primaryCol, matrix: makeTrsMatrix(0, 0.15, 0.14) });
    torsoParts.push({ geo: trackTmp(new RoundedBoxGeometry(0.15, 0.09, 0.03, 2, 0.01)), color: "#f8f7f4", matrix: makeTrsMatrix(0, 0.09, 0.176) });
  } else if (coatStyle === "labcoat") {
    torsoParts.push({ geo: trackTmp(new RoundedBoxGeometry(0.14, 0.28, 0.04, 2, 0.01)), color: primaryCol, matrix: makeTrsMatrix(0, 0.22, 0.16) });
    if (spec.torsoDetail === "stethoscope") {
      torsoParts.push({ geo: trackTmp(new THREE.TorusGeometry(0.12, 0.016, 6, 16, Math.PI * 1.15)), color: "#232833", matrix: makeTrsMatrix(0, 0.34, 0.06, Math.PI * 0.42, 0, 0) });
    }
  } else if (coatStyle === "chef") {
    torsoParts.push({ geo: pool.collarGeo, color: primaryCol, matrix: makeTrsMatrix(0, 0.40, 0, Math.PI / 2, 0, 0) });
    [-0.055, 0.055].forEach((bx) => {
      [0.28, 0.18].forEach((by) => {
        torsoParts.push({ geo: pool.glintGeo, color: "#232833", matrix: makeTrsMatrix(bx, by, 0.172, 0, 0, 0, 2, 2, 2) });
      });
    });
  } else if (coatStyle === "trench" || coatStyle === "pilot") {
    torsoParts.push({ geo: trackTmp(new RoundedBoxGeometry(0.22, 0.12, 0.09, 2, 0.02)), color: "#f8f7f4", matrix: makeTrsMatrix(0, 0.36, 0.12) });
    if (coatStyle === "pilot") {
      const epGeo = trackTmp(new RoundedBoxGeometry(0.08, 0.025, 0.06, 2, 0.008));
      torsoParts.push({ geo: epGeo, color: "#eab308", matrix: makeTrsMatrix(-0.18, 0.41, 0) });
      torsoParts.push({ geo: epGeo, color: "#eab308", matrix: makeTrsMatrix(0.18, 0.41, 0) });
    }
  } else if (coatStyle === "robe") {
    torsoParts.push({ geo: trackTmp(new THREE.OctahedronGeometry(0.044, 0)), color: "#fbbf24", matrix: makeTrsMatrix(0.09, 0.29, 0.17) });
  } else if (coatStyle === "spacesuit") {
    torsoParts.push({ geo: trackTmp(new RoundedBoxGeometry(0.24, 0.28, 0.13, 3, 0.03)), color: "#f8f7f4", matrix: makeTrsMatrix(0, 0.23, -0.17) });
    torsoParts.push({ geo: trackTmp(new RoundedBoxGeometry(0.14, 0.10, 0.04, 2, 0.01)), color: primaryCol, matrix: makeTrsMatrix(0, 0.25, 0.16) });
  } else if (coatStyle === "fire") {
    torsoParts.push({ geo: trackTmp(new THREE.CylinderGeometry(0.20, 0.20, 0.055, 14)), color: "#fde047", matrix: makeTrsMatrix(0, 0.14, 0, 0, 0, 0, 1.06, 1, 0.89) });
  } else if (coatStyle === "overalls") {
    const strapGeo = trackTmp(new RoundedBoxGeometry(0.045, 0.24, 0.04, 2, 0.01));
    torsoParts.push({ geo: strapGeo, color: pantsColor, matrix: makeTrsMatrix(-0.08, 0.26, 0.155) });
    torsoParts.push({ geo: strapGeo, color: pantsColor, matrix: makeTrsMatrix(0.08, 0.26, 0.155) });
  } else if (coatStyle === "ninja") {
    torsoParts.push({ geo: pool.collarGeo, color: primaryCol, matrix: makeTrsMatrix(0, 0.40, 0, Math.PI / 2, 0, 0) });
  } else {
    torsoParts.push({ geo: pool.collarBadgeGeo, color: "#f8f7f4" });
    torsoParts.push({ geo: pool.glintGeo, color: primaryCol, matrix: makeTrsMatrix(0.06, 0.265, 0.180, 0, 0, 0, 3.2, 1.0, 0.8) });
  }
  if (actor.roleId === "coder" && hatKind !== "headphones") {
    torsoParts.push({ geo: trackTmp(new THREE.TorusGeometry(0.155, 0.020, 6, 18, Math.PI)), color: "#232833", matrix: makeTrsMatrix(0, 0.42, 0.02, Math.PI * 0.56, 0, 0) });
  }
  if (actor.heldProp === "mailBag") {
    torsoParts.push({ geo: trackTmp(new RoundedBoxGeometry(0.14, 0.16, 0.09, 2, 0.02)), color: "#8c5330", matrix: makeTrsMatrix(-0.20, 0.12, 0.02) });
  }
  const torsoMesh = new THREE.Mesh(bag.geo(mergeColoredGeos(torsoParts)), pool.charMat);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torso.add(torsoMesh);

  // 4-5. Articulated Arms (sleeve + cuff trim + hand + resident hand props merged -> 1 draw call per arm!)
  const cuffColor = coatStyle === "labcoat" || coatStyle === "chef" ? primaryCol : "#f8f7f4";
  const armPartsBase = [
    { geo: pool.sleeveGeo, color: outfitColor, matrix: makeTrsMatrix(0, -0.13, 0) },
    { geo: pool.cuffGeo, color: cuffColor, matrix: makeTrsMatrix(0, -0.22, 0, Math.PI / 2, 0, 0) },
    { geo: pool.handGeo, color: skinColor, matrix: makeTrsMatrix(0, -0.27, 0) },
  ];
  const armLGeo = bag.geo(mergeColoredGeos(armPartsBase));
  const armL = new THREE.Mesh(armLGeo, pool.charMat);
  armL.position.set(-0.235, 0.36, 0);
  armL.castShadow = true;
  torso.add(armL);

  const armRParts = [...armPartsBase];
  if (actor.heldProp === "servingTray") {
    armRParts.push({ geo: trackTmp(new THREE.CylinderGeometry(0.14, 0.13, 0.018, 14)), color: "#232833", matrix: makeTrsMatrix(0.02, -0.28, 0.12) });
    armRParts.push({ geo: trackTmp(new THREE.CylinderGeometry(0.042, 0.036, 0.085, 10)), color: "#f8f7f4", matrix: makeTrsMatrix(0.02, -0.235, 0.12) });
  } else if (actor.heldProp === "questScroll") {
    armRParts.push({ geo: trackTmp(new THREE.CylinderGeometry(0.028, 0.028, 0.22, 10)), color: "#fef3c7", matrix: makeTrsMatrix(0, -0.28, 0.09, Math.PI / 2, 0, 0) });
  }
  const armRGeo = actor.heldProp === "servingTray" || actor.heldProp === "questScroll" ? bag.geo(mergeColoredGeos(armRParts)) : armLGeo;
  const armR = new THREE.Mesh(armRGeo, pool.charMat);
  armR.position.set(0.235, 0.36, 0);
  armR.castShadow = true;
  torso.add(armR);

  // Held 3D Steaming Coffee Mug Prop (1 draw call when visible, 0 when hidden!)
  const heldMug = new THREE.Mesh(pool.mugFullGeo, pool.charMat);
  heldMug.position.set(0, -0.30, 0.09);
  heldMug.visible = false;
  armR.add(heldMug);

  // 6-7. Articulated Head + Blinking Glossy Eyes (head+cheeks+smile+beard+glasses+hair+hat = 1 draw call, eyes+glints = 1 draw call!)
  const head = new THREE.Group();
  head.position.y = 0.64;
  torso.add(head);

  const headParts = [
    { geo: pool.headGeo, color: skinColor },
    { geo: pool.blushPairGeo, color: "#f2a49c" },
    { geo: pool.smileGeo, color: "#8f5946", matrix: makeTrsMatrix(0, -0.044, 0.232, 0, 0, Math.PI * 1.075) },
  ];

  if (beardKind === "mustache") {
    const mGeo = trackTmp(new THREE.CapsuleGeometry(0.014, 0.038, 4, 6));
    headParts.push({ geo: mGeo, color: hairColor, matrix: makeTrsMatrix(-0.032, -0.032, 0.236, 0, 0, Math.PI / 2 + 0.2) });
    headParts.push({ geo: mGeo, color: hairColor, matrix: makeTrsMatrix(0.032, -0.032, 0.236, 0, 0, Math.PI / 2 - 0.2) });
  } else if (beardKind === "beard") {
    headParts.push({ geo: trackTmp(new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.5)), color: hairColor, matrix: makeTrsMatrix(0, -0.04, 0.12) });
  }

  if (eyeStyle === "glasses" || eyeStyle === "goldglasses") {
    headParts.push({ geo: pool.glassesGeo, color: eyeStyle === "goldglasses" ? "#eab308" : "#232833" });
  } else if (eyeStyle === "shades") {
    headParts.push({ geo: pool.shadesGeo, color: "#151924" });
    headParts.push({ geo: trackTmp(new THREE.BoxGeometry(0.06, 0.012, 0.012)), color: "#eab308", matrix: makeTrsMatrix(0, 0.022, 0.242) });
  }

  headParts.push({
    geo: trackTmp(new THREE.SphereGeometry(0.264, 18, 12, 0, Math.PI * 2, 0, Math.PI * (hairStyle === "bob" || hairStyle === "wavy" ? 0.62 : 0.56))),
    color: hairColor,
    matrix: makeTrsMatrix(0, 0.024, -0.026, -0.24, 0, 0),
  });
  headParts.push({
    geo: trackTmp(new THREE.CapsuleGeometry(0.052, 0.20, 4, 8)),
    color: hairColor,
    matrix: makeTrsMatrix(0.01, 0.142, 0.182, 0, 0, Math.PI / 2 - (hairStyle === "sidepart" ? 0.18 : 0.06)),
  });

  if (hairStyle === "bun") {
    headParts.push({ geo: trackTmp(new THREE.SphereGeometry(0.11, 12, 10)), color: hairColor, matrix: makeTrsMatrix(0, 0.265, -0.08) });
    headParts.push({ geo: trackTmp(new THREE.TorusGeometry(0.092, 0.013, 5, 14)), color: "#eab308", matrix: makeTrsMatrix(0, 0.225, -0.08, Math.PI / 2, 0, 0) });
  } else if (hairStyle === "ponytail") {
    headParts.push({ geo: trackTmp(new THREE.CapsuleGeometry(0.068, 0.18, 4, 8)), color: hairColor, matrix: makeTrsMatrix(0, 0.05, -0.26, 0.42, 0, 0) });
  } else if (hairStyle === "twintails") {
    const tGeo = trackTmp(new THREE.CapsuleGeometry(0.062, 0.18, 4, 8));
    headParts.push({ geo: tGeo, color: hairColor, matrix: makeTrsMatrix(-0.23, -0.02, -0.06, 0, 0, 0.24) });
    headParts.push({ geo: tGeo, color: hairColor, matrix: makeTrsMatrix(0.23, -0.02, -0.06, 0, 0, -0.24) });
  } else if (hairStyle === "wavy") {
    const wGeo = trackTmp(new THREE.CapsuleGeometry(0.068, 0.18, 4, 8));
    headParts.push({ geo: wGeo, color: hairColor, matrix: makeTrsMatrix(-0.21, -0.07, 0.02) });
    headParts.push({ geo: wGeo, color: hairColor, matrix: makeTrsMatrix(0.21, -0.07, 0.02) });
  } else if (hairStyle === "spiky" && !hatKind) {
    const sGeo = trackTmp(new THREE.ConeGeometry(0.055, 0.12, 6));
    [-0.09, 0, 0.09].forEach((sx, idx) => {
      headParts.push({ geo: sGeo, color: hairColor, matrix: makeTrsMatrix(sx, 0.26 + (idx === 1 ? 0.02 : 0), 0.02, 0, 0, -sx * 2.2) });
    });
  } else if (hairStyle === "fluffy") {
    const fGeo = trackTmp(new THREE.SphereGeometry(0.095, 10, 8));
    headParts.push({ geo: fGeo, color: hairColor, matrix: makeTrsMatrix(-0.14, 0.17, -0.03) });
    headParts.push({ geo: fGeo, color: hairColor, matrix: makeTrsMatrix(0.14, 0.17, -0.03) });
  }

  // Headgear across all 20 roles + 3 residents merged straight into head!
  if (hatKind === "chef") {
    headParts.push({ geo: pool.chefHatGeo, color: "#f8f7f4" });
  } else if (hatKind === "detective" || hatKind === "pilot" || hatKind === "postman" || hatKind === "courier" || hatKind === "barista") {
    const capCol = hatKind === "pilot" ? "#232833" : primaryCol;
    headParts.push({ geo: trackTmp(new THREE.SphereGeometry(0.27, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.46)), color: capCol, matrix: makeTrsMatrix(0, 0.068, 0) });
    headParts.push({ geo: trackTmp(new THREE.CylinderGeometry(0.255, 0.265, 0.03, 16)), color: "#232833", matrix: makeTrsMatrix(0, 0.122, 0.075, 0.12, 0, 0, 0.95, 1, 1.18) });
    if (hatKind === "pilot" || hatKind === "postman") {
      headParts.push({ geo: trackTmp(new THREE.OctahedronGeometry(0.036, 0)), color: "#eab308", matrix: makeTrsMatrix(0, 0.20, 0.23) });
    }
  } else if (hatKind === "wizard") {
    headParts.push({ geo: trackTmp(new THREE.CylinderGeometry(0.32, 0.34, 0.025, 16)), color: primaryCol, matrix: makeTrsMatrix(0, 0.18, -0.02, -0.14, 0, 0) });
    headParts.push({ geo: trackTmp(new THREE.ConeGeometry(0.21, 0.44, 14)), color: primaryCol, matrix: makeTrsMatrix(0, 0.38, -0.05, -0.2, 0, 0) });
    headParts.push({ geo: trackTmp(new THREE.TorusGeometry(0.185, 0.02, 6, 14)), color: "#eab308", matrix: makeTrsMatrix(0, 0.21, -0.02, Math.PI / 2 - 0.14, 0, 0) });
  } else if (hatKind === "beret") {
    headParts.push({ geo: trackTmp(new THREE.SphereGeometry(0.25, 14, 10)), color: primaryCol, matrix: makeTrsMatrix(-0.04, 0.23, -0.02, 0, 0, 0.24, 1.08, 0.45, 1.05) });
  } else if (hatKind === "nurse" || hatKind === "maid") {
    headParts.push({ geo: trackTmp(new RoundedBoxGeometry(0.26, 0.10, 0.08, 2, 0.02)), color: "#f8f7f4", matrix: makeTrsMatrix(0, 0.24, 0.03, -0.15, 0, 0) });
    if (hatKind === "nurse") {
      headParts.push({ geo: trackTmp(new THREE.BoxGeometry(0.045, 0.045, 0.02)), color: primaryCol, matrix: makeTrsMatrix(0, 0.24, 0.072) });
    }
  } else if (hatKind === "goggles") {
    const gogGeo = trackTmp(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12));
    headParts.push({ geo: gogGeo, color: "#eab308", matrix: makeTrsMatrix(-0.075, 0.175, 0.20, Math.PI / 2, 0, 0) });
    headParts.push({ geo: gogGeo, color: "#eab308", matrix: makeTrsMatrix(0.075, 0.175, 0.20, Math.PI / 2, 0, 0) });
  } else if (hatKind === "headphones") {
    headParts.push({ geo: trackTmp(new THREE.TorusGeometry(0.255, 0.020, 6, 18, Math.PI)), color: primaryCol, matrix: makeTrsMatrix(0, 0.05, 0) });
    const cupGeo = trackTmp(new THREE.CylinderGeometry(0.068, 0.068, 0.045, 12));
    headParts.push({ geo: cupGeo, color: "#232833", matrix: makeTrsMatrix(-0.255, 0.01, 0, 0, 0, Math.PI / 2) });
    headParts.push({ geo: cupGeo, color: "#232833", matrix: makeTrsMatrix(0.255, 0.01, 0, 0, 0, Math.PI / 2) });
  } else if (hatKind === "fire" || hatKind === "hardhat") {
    const hCol = hatKind === "hardhat" ? "#facc15" : primaryCol;
    headParts.push({ geo: trackTmp(new THREE.SphereGeometry(0.275, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)), color: hCol, matrix: makeTrsMatrix(0, 0.07, 0) });
    headParts.push({ geo: trackTmp(new THREE.CylinderGeometry(0.29, 0.30, 0.028, 16)), color: hCol, matrix: makeTrsMatrix(0, 0.11, 0) });
  } else if (hatKind === "straw") {
    headParts.push({ geo: trackTmp(new THREE.CylinderGeometry(0.35, 0.36, 0.024, 16)), color: "#e5c583", matrix: makeTrsMatrix(0, 0.16, 0) });
    headParts.push({ geo: trackTmp(new THREE.CylinderGeometry(0.20, 0.22, 0.13, 14)), color: "#e5c583", matrix: makeTrsMatrix(0, 0.23, 0) });
  } else if (hatKind === "headband") {
    headParts.push({ geo: trackTmp(new THREE.TorusGeometry(0.245, 0.022, 6, 18)), color: primaryCol, matrix: makeTrsMatrix(0, 0.11, 0, Math.PI / 2 - 0.18, 0, 0) });
  } else if (hatKind === "bow") {
    const wingGeo = trackTmp(new THREE.SphereGeometry(0.068, 8, 8));
    headParts.push({ geo: wingGeo, color: primaryCol, matrix: makeTrsMatrix(-0.07, 0.25, 0.04, 0, 0, 0, 1.25, 0.72, 0.65) });
    headParts.push({ geo: wingGeo, color: primaryCol, matrix: makeTrsMatrix(0.07, 0.25, 0.04, 0, 0, 0, 1.25, 0.72, 0.65) });
  }

  const headMesh = new THREE.Mesh(bag.geo(mergeColoredGeos(headParts)), pool.charMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  head.add(headMesh);

  if (hatKind === "astronaut") {
    head.add(new THREE.Mesh(bag.geo(new THREE.SphereGeometry(0.285, 16, 12)), pool.visorMat));
  }

  for (const tg of tempGeos) tg.dispose();

  // Blinkable glossy eyes + catchlights (1 draw call!)
  const eyesGroup = new THREE.Mesh(pool.eyesWithGlintsGeo, pool.eyesMat);
  head.add(eyesGroup);

  const pickHit = new THREE.Mesh(pool.pickHitGeo, pool.pickHitMat);
  pickHit.position.y = 0.80;
  pickHit.userData = {
    pickType: actor.kind === "resident" ? "resident" : "npc",
    pickId: actor.id,
  };
  freezeStatic(pickHit);
  root.add(pickHit);

  return {
    root,
    pelvis,
    torso,
    head,
    eyesGroup,
    legL,
    legR,
    armL,
    armR,
    heldMug,
    hoverRing,
    hoverRingMat,
    pickHit,
  };
}

// ============================================================================
// 10. Dynamic 「一群一户」 Procedural 3D Room Builder (InstancedMesh Batched!)
// ============================================================================

function buildOfficeRoom(layout, ctxAssets) {
  const { contactShadowTex, warmGlowTex, steamTex, sunbeamTex, wallClock, whiteboardCanvas } = ctxAssets;
  const bag = createDisposableBag();
  const root = new THREE.Group();
  const tc = layout.theme.colors;
  const rng = makeRng(layout.seedHash || 42);

  // Per-room procedural textures (disposed cleanly on setLayout)
  const oakTex = makeOakFloorTextures(tc, layout.seedHash || 42);
  bag.tex(oakTex.map);
  bag.tex(oakTex.roughMap);

  const terrazzoTex = bag.tex(makeTerrazzoTexture(tc, layout.seedHash || 109));
  const loungeRugTex = bag.tex(makeWovenRugTexture(tc.rugBase, tc.rugInner, tc.rugBorder));
  const confRugTex = bag.tex(makeWovenRugTexture(tc.meetingFloor, tc.wallPlaster, tc.meetingBorder));
  const signTex = bag.tex(makeStudioSignTexture(layout.groupCode));
  const sprintTex = bag.tex(makeSprintBoardTexture(tc.accent));

  // Shared Vertex-Color PBR Buckets (collapse ~24 solid-color wood/fabric/foliage materials into ONLY 3 draw calls!)
  const vcMaterials = {
    satin: bag.mat(new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.60, metalness: 0.03 })),
    matte: bag.mat(new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.88, metalness: 0.0 })),
    foliage: bag.mat(new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.48, metalness: 0.02, side: THREE.DoubleSide })),
  };
  const batcher = createStaticMergedBatcher(bag, vcMaterials);

  const vcTag = (mat, bucket) => {
    mat.userData.vcBucket = bucket;
    return bag.mat(mat);
  };

  // Shared glass material (unifies curtain wall glass, meeting room partitions & glass vessels -> 1 draw call!)
  const sharedGlassMat = bag.mat(new THREE.MeshPhysicalMaterial({
    color: tc.glassTint || "#e2f1ff",
    transparent: true,
    opacity: 0.23,
    roughness: 0.07,
    metalness: 0.04,
    reflectivity: 0.88,
    depthWrite: false,
  }));

  // Shared PBR material bundle for this room
  const MAT = {
    vcSatin: vcMaterials.satin,
    vcMatte: vcMaterials.matte,
    oakFloor: bag.mat(new THREE.MeshStandardMaterial({
      map: oakTex.map,
      roughnessMap: oakTex.roughMap,
      roughness: 0.68,
      metalness: 0.02,
    })),
    deskTop: vcTag(new THREE.MeshStandardMaterial({ color: tc.deskTop, roughness: 0.58, metalness: 0.02 }), "satin"),
    deskEdge: vcTag(new THREE.MeshStandardMaterial({ color: tc.deskEdge, roughness: 0.56, metalness: 0.03 }), "satin"),
    walnut: vcTag(new THREE.MeshStandardMaterial({ color: tc.tableWood, roughness: 0.52, metalness: 0.04 }), "satin"),
    counterFront: vcTag(new THREE.MeshStandardMaterial({ color: tc.counterFront, roughness: 0.58, metalness: 0.02 }), "satin"),
    counterShade: vcTag(new THREE.MeshStandardMaterial({ color: tc.counterFrontShade, roughness: 0.60, metalness: 0.02 }), "satin"),
    plaster: vcTag(new THREE.MeshStandardMaterial({ color: tc.wallPlaster, roughness: 0.88, metalness: 0.0 }), "matte"),
    plinthStone: vcTag(new THREE.MeshStandardMaterial({ color: tc.plinthFront, roughness: 0.84, metalness: 0.02 }), "matte"),
    graphite: bag.mat(new THREE.MeshStandardMaterial({ color: tc.glassMullion || "#2b313a", roughness: 0.42, metalness: 0.34 })),
    aluminum: bag.mat(new THREE.MeshStandardMaterial({ color: "#d5dbe3", roughness: 0.28, metalness: 0.72 })),
    chrome: bag.mat(new THREE.MeshStandardMaterial({ color: "#e6ebf2", roughness: 0.16, metalness: 0.88 })),
    brass: bag.mat(new THREE.MeshStandardMaterial({ color: tc.brass || "#d9ae62", roughness: 0.28, metalness: 0.78 })),
    terrazzo: bag.mat(new THREE.MeshStandardMaterial({ map: terrazzoTex, roughness: 0.42, metalness: 0.05 })),
    matteWhite: vcTag(new THREE.MeshStandardMaterial({ color: "#f7f5f1", roughness: 0.52, metalness: 0.02 }), "satin"),
    paperSheet: vcTag(new THREE.MeshStandardMaterial({ color: "#fffdf8", roughness: 0.78 }), "satin"),
    stickyYellow: vcTag(new THREE.MeshStandardMaterial({ color: "#fde68a", roughness: 0.72 }), "satin"),
    sofaMain: vcTag(new THREE.MeshStandardMaterial({ color: tc.sofaMain, roughness: 0.90, metalness: 0.0 }), "matte"),
    sofaShade: vcTag(new THREE.MeshStandardMaterial({ color: tc.sofaShade, roughness: 0.92, metalness: 0.0 }), "matte"),
    pillowA: vcTag(new THREE.MeshStandardMaterial({ color: tc.pillowA, roughness: 0.86, metalness: 0.0 }), "matte"),
    pillowB: vcTag(new THREE.MeshStandardMaterial({ color: tc.pillowB, roughness: 0.86, metalness: 0.0 }), "matte"),
    pillowSlate: vcTag(new THREE.MeshStandardMaterial({ color: "#6b84a3", roughness: 0.86, metalness: 0.0 }), "matte"),
    accentMat: vcTag(new THREE.MeshStandardMaterial({ color: tc.accent || "#2c62e8", roughness: 0.66 }), "satin"),
    ceramicCream: vcTag(new THREE.MeshStandardMaterial({ color: "#faf6ef", roughness: 0.32, metalness: 0.04 }), "satin"),
    ceramicSage: vcTag(new THREE.MeshStandardMaterial({ color: "#8ba892", roughness: 0.36, metalness: 0.04 }), "satin"),
    terracottaPot: vcTag(new THREE.MeshStandardMaterial({ color: "#c47b59", roughness: 0.78, metalness: 0.0 }), "matte"),
    matteStonePot: vcTag(new THREE.MeshStandardMaterial({ color: "#aba59d", roughness: 0.84, metalness: 0.02 }), "matte"),
    soil: vcTag(new THREE.MeshStandardMaterial({ color: "#45352a", roughness: 0.95, metalness: 0.0 }), "matte"),
    coffeeBean: vcTag(new THREE.MeshStandardMaterial({ color: "#3d2316", roughness: 0.50 }), "satin"),
    pastryGold: vcTag(new THREE.MeshStandardMaterial({ color: "#d99a52", roughness: 0.72 }), "satin"),
    leafDeep: vcTag(new THREE.MeshStandardMaterial({ color: "#3b6d47", roughness: 0.48, metalness: 0.02, side: THREE.DoubleSide }), "foliage"),
    leafMid: vcTag(new THREE.MeshStandardMaterial({ color: "#4f8558", roughness: 0.46, metalness: 0.02, side: THREE.DoubleSide }), "foliage"),
    leafOlive: vcTag(new THREE.MeshStandardMaterial({ color: "#6b8b64", roughness: 0.54, metalness: 0.02, side: THREE.DoubleSide }), "foliage"),
    bambooStalk: vcTag(new THREE.MeshStandardMaterial({ color: "#5e8f53", roughness: 0.45, metalness: 0.02 }), "satin"),
    contactShadow: bag.mat(new THREE.MeshBasicMaterial({ map: contactShadowTex, transparent: true, opacity: 0.46, depthWrite: false })),
    windowGlass: sharedGlassMat,
    partitionGlass: sharedGlassMat,
    frostedBand: bag.mat(new THREE.MeshStandardMaterial({
      color: "#eef5fb",
      transparent: true,
      opacity: 0.36,
      roughness: 0.72,
      depthWrite: false,
    })),
  };

  // Pre-merged multi-part ergonomic chair upper geometries:
  //   - Single vertex-colored `chairUpperFullVCGeo` renders ALL 12 swiveling workstation chairs in 1 SINGLE DRAW CALL!
  const tmpChairSeat = new RoundedBoxGeometry(0.48, 0.07, 0.46, 3, 0.028);
  const tmpChairCush = new RoundedBoxGeometry(0.42, 0.032, 0.40, 2, 0.015);
  const tmpChairSpine = new RoundedBoxGeometry(0.10, 0.38, 0.05, 2, 0.018);
  const tmpChairBack = new RoundedBoxGeometry(0.42, 0.40, 0.06, 3, 0.025);
  const tmpChairArm = new RoundedBoxGeometry(0.046, 0.036, 0.28, 2, 0.012);
  const tmpChairSup = new THREE.CylinderGeometry(0.014, 0.014, 0.19, 6);

  const chairUpperFullVCGeo = bag.geo(mergeColoredGeos([
    { geo: tmpChairSeat, color: "#f7f5f1" },
    { geo: tmpChairBack, color: "#f7f5f1", matrix: makeTrsMatrix(0, 0.39, -0.23, -0.10, 0, 0) },
    { geo: tmpChairArm, color: "#f7f5f1", matrix: makeTrsMatrix(-0.24, 0.19, -0.02) },
    { geo: tmpChairArm, color: "#f7f5f1", matrix: makeTrsMatrix(0.24, 0.19, -0.02) },
    { geo: tmpChairCush, color: tc.sofaMain || "#e7e1d5", matrix: makeTrsMatrix(0, 0.04, 0) },
    { geo: tmpChairSpine, color: "#cfd6df", matrix: makeTrsMatrix(0, 0.22, -0.22, -0.14, 0, 0) },
    { geo: tmpChairSup, color: "#cfd6df", matrix: makeTrsMatrix(-0.24, 0.095, -0.06) },
    { geo: tmpChairSup, color: "#cfd6df", matrix: makeTrsMatrix(0.24, 0.095, -0.06) },
  ]));
  const chairUpperWhiteGeo = bag.geo(mergeNormalizedGeos([
    { geo: tmpChairSeat },
    { geo: tmpChairBack, matrix: makeTrsMatrix(0, 0.39, -0.23, -0.10, 0, 0) },
    { geo: tmpChairArm, matrix: makeTrsMatrix(-0.24, 0.19, -0.02) },
    { geo: tmpChairArm, matrix: makeTrsMatrix(0.24, 0.19, -0.02) },
  ]));
  const chairUpperAlumGeo = bag.geo(mergeNormalizedGeos([
    { geo: tmpChairSpine, matrix: makeTrsMatrix(0, 0.22, -0.22, -0.14, 0, 0) },
    { geo: tmpChairSup, matrix: makeTrsMatrix(-0.24, 0.095, -0.06) },
    { geo: tmpChairSup, matrix: makeTrsMatrix(0.24, 0.095, -0.06) },
  ]));
  const chairCushionShiftedGeo = bag.geo(mergeNormalizedGeos([
    { geo: tmpChairCush, matrix: makeTrsMatrix(0, 0.04, 0) },
  ]));
  [tmpChairSeat, tmpChairCush, tmpChairSpine, tmpChairBack, tmpChairArm, tmpChairSup].forEach((g) => g.dispose());

  // Shared unit primitives for aggressive static batching!
  const GEO = {
    unitBox: bag.geo(new THREE.BoxGeometry(1, 1, 1)),
    unitPlane: bag.geo(new THREE.PlaneGeometry(1, 1)),
    unitCyl: bag.geo(new THREE.CylinderGeometry(0.5, 0.5, 1, 10)),
    taperLeg: bag.geo(new THREE.CylinderGeometry(0.024, 0.017, 1, 8)),
    ribCyl: bag.geo(new THREE.CylinderGeometry(0.030, 0.030, 0.88, 7)),
    slatBox: bag.geo(new RoundedBoxGeometry(0.08, 3.25, 0.045, 2, 0.014)),
    cupCyl: bag.geo(new THREE.CylinderGeometry(0.045, 0.039, 0.092, 10)),
    wheelCyl: bag.geo(new THREE.CylinderGeometry(0.027, 0.027, 0.022, 8)),
    chairStarArm: bag.geo(new RoundedBoxGeometry(0.27, 0.028, 0.038, 2, 0.008)),
    chairHub: bag.geo(new THREE.CylinderGeometry(0.05, 0.065, 0.085, 10)),
    chairStem: bag.geo(new THREE.CylinderGeometry(0.032, 0.038, 0.32, 10)),
    chairUpperFullVC: chairUpperFullVCGeo,
    chairUpperWhite: chairUpperWhiteGeo,
    chairUpperAlum: chairUpperAlumGeo,
    chairCushion: chairCushionShiftedGeo,
    monsteraLeaf: bag.geo(createLeafShapeGeometry(0.86, false)),
    fiddleLeaf: bag.geo(createLeafShapeGeometry(0.58, false)),
    oliveLeaf: bag.geo(createLeafShapeGeometry(0.42, true)),
  };

  // STRICT LIGHT BUDGET: at most 3 non-shadow practical PointLights in the entire room!
  //   1) barLight (Espresso bar warm golden glow)
  //   2) confLight (Strategy room / Lounge warm pool)
  //   3) deskClusterLight (Moves softly over active occupied desk cluster!)
  const practicalLights = {
    barLight: null,
    barPendantGlobes: [],
    barPendantHalos: [],
    barHaloSprites: [],
    barPoolMesh: null,
    barPoolMat: null,
    deskLamps: [], // { idx, occupied, worldPos, intensity }
    deskBulbInst: null,
    deskConeInst: null,
    deskPoolInst: null,
    deskClusterLight: null,
    confLight: null,
    confBarMat: null,
    floorLampShadeMat: null,
    floorHaloSprite: null,
    floorHaloMat: null,
    floorPoolMesh: null,
    floorPoolMat: null,
    signMat: null,
    whiteboardMat: null,
    lanternMat: null,
  };

  const workstations = new Map();
  const interactivePickables = [];
  const zoneHighlights = new Map();
  const sunBeamMats = [];
  let sunBeamInst = null;
  const exteriorRefs = {
    view: layout.exteriorView,
    skylineMats: [],
    parkMat: null,
    skylineGroup: null,
    oceanMat: null,
    sailboats: [],
    sailboatInsts: null,
    bambooGroups: [],
    clouds: [],
    cloudInst: null,
    cloudMat: null,
    plantSwayBuckets: [],
  };
  const holoRefs = { group: null, ring: null, mats: [], baseY: 1.14 };
  const espressoSteamOrigin = new THREE.Vector3(4.5, 1.48, -2.5);
  const trophyAnchors = [];

  function addBatchedShadow(x, z, rx, rz, y = 0.008) {
    batcher.addTRS(GEO.unitPlane, MAT.contactShadow, x, y, z, -Math.PI / 2, 0, 0, rx * 2, rz * 2, 1, false, false);
  }

  // --- A. Floor Slab, Brass Reveal & Architectural Beveled Plinth ---
  const floorSlab = freezeStatic(new THREE.Mesh(
    bag.geo(new RoundedBoxGeometry(FLOOR_WIDTH_3D, 0.24, FLOOR_DEPTH_3D, 4, 0.05)),
    MAT.oakFloor,
  ));
  floorSlab.position.set(0, -0.12, 0);
  floorSlab.receiveShadow = true;
  floorSlab.updateMatrix();
  root.add(floorSlab);

  const brassTrim = freezeStatic(new THREE.Mesh(
    bag.geo(new RoundedBoxGeometry(FLOOR_WIDTH_3D + 0.12, 0.08, FLOOR_DEPTH_3D + 0.12, 3, 0.02)),
    MAT.brass,
  ));
  brassTrim.position.set(0, -0.26, 0);
  brassTrim.updateMatrix();
  root.add(brassTrim);

  const stoneBase = freezeStatic(new THREE.Mesh(
    bag.geo(new RoundedBoxGeometry(FLOOR_WIDTH_3D + 0.48, 0.56, FLOOR_DEPTH_3D + 0.48, 4, 0.09)),
    MAT.plinthStone,
  ));
  stoneBase.position.set(0, -0.56, 0);
  stoneBase.receiveShadow = true;
  stoneBase.castShadow = true;
  stoneBase.updateMatrix();
  root.add(stoneBase);

  addBatchedShadow(0.35, 0.35, (FLOOR_WIDTH_3D + 5.6) * 0.5, (FLOOR_DEPTH_3D + 5.0) * 0.5, -0.92);

  // --- B. West Glass Curtain Wall ---
  {
    const wx = -FLOOR_HALF_W + 0.06;
    batcher.addTRS(GEO.unitBox, MAT.plaster, wx, 0.34, 0, 0, 0, 0, 0.26, 0.68, FLOOR_DEPTH_3D, true, true);
    batcher.addTRS(GEO.unitBox, MAT.deskTop, wx + 0.05, 0.70, 0, 0, 0, 0, 0.38, 0.07, FLOOR_DEPTH_3D - 0.06, true, true);
    batcher.addTRS(GEO.unitBox, MAT.plaster, wx, WALL_H - 0.14, 0, 0, 0, 0, 0.30, 0.28, FLOOR_DEPTH_3D + 0.04, true, true);

    const bayZs = [-FLOOR_HALF_D + 0.12, -2.55, 0, 2.55, FLOOR_HALF_D - 0.12];
    bayZs.forEach((z, idx) => {
      const isEnd = idx === 0 || idx === bayZs.length - 1;
      batcher.addTRS(
        GEO.unitBox,
        isEnd ? MAT.plaster : MAT.graphite,
        wx, (WALL_H - 0.12) * 0.5, z, 0, 0, 0,
        isEnd ? 0.30 : 0.11, WALL_H - 0.12, isEnd ? 0.30 : 0.10,
        true, true,
      );
    });
    batcher.addTRS(GEO.unitBox, MAT.graphite, wx, 3.08, 0, 0, 0, 0, 0.09, 0.07, FLOOR_DEPTH_3D - 0.24, true, false);
    batcher.addTRS(GEO.unitBox, MAT.windowGlass, wx, 2.36, 0, 0, 0, 0, 0.04, 3.24, FLOOR_DEPTH_3D - 0.26, false, false);
  }

  // --- C. North Glass Curtain Wall + Solid Accent Plaster & Acoustic Slat Wall ---
  const ebNorthWall = layout.espressoBar.credenza.gy <= 6;
  const solidSpan = ebNorthWall
    ? {
        xMin: floorGridTo3D(layout.espressoBar.gx, 5).x - 0.15,
        xMax: floorGridTo3D(layout.espressoBar.gx + layout.espressoBar.gw, 5).x + 0.35,
      }
    : { xMin: -2.35, xMax: 2.35 };
  solidSpan.xMin = clamp(solidSpan.xMin, -FLOOR_HALF_W + 0.2, FLOOR_HALF_W - 2.6);
  solidSpan.xMax = clamp(solidSpan.xMax, solidSpan.xMin + 2.4, FLOOR_HALF_W);

  {
    const nz = -FLOOR_HALF_D + 0.06;
    batcher.addTRS(GEO.unitBox, MAT.plaster, 0, WALL_H - 0.14, nz, 0, 0, 0, FLOOR_WIDTH_3D + 0.04, 0.28, 0.30, true, true);

    const glassSegments = [];
    if (solidSpan.xMin > -FLOOR_HALF_W + 0.45) glassSegments.push([-FLOOR_HALF_W + 0.12, solidSpan.xMin]);
    if (solidSpan.xMax < FLOOR_HALF_W - 0.45) glassSegments.push([solidSpan.xMax, FLOOR_HALF_W - 0.12]);

    for (const [x0, x1] of glassSegments) {
      const len = x1 - x0;
      const cx = (x0 + x1) * 0.5;
      batcher.addTRS(GEO.unitBox, MAT.plaster, cx, 0.34, nz, 0, 0, 0, len, 0.68, 0.26, true, true);
      batcher.addTRS(GEO.unitBox, MAT.deskTop, cx, 0.70, nz + 0.06, 0, 0, 0, len - 0.08, 0.07, 0.38, true, true);
      const mullions = Math.max(2, Math.round(len / 2.6));
      for (let i = 0; i <= mullions; i++) {
        const mx = lerp(x0, x1, i / mullions);
        batcher.addTRS(GEO.unitBox, MAT.graphite, mx, (WALL_H - 0.12) * 0.5, nz, 0, 0, 0, 0.10, WALL_H - 0.12, 0.12, true, false);
      }
      batcher.addTRS(GEO.unitBox, MAT.graphite, cx, 3.08, nz, 0, 0, 0, len, 0.07, 0.09, true, false);
      batcher.addTRS(GEO.unitBox, MAT.windowGlass, cx, 2.36, nz, 0, 0, 0, len, 3.24, 0.04, false, false);
    }

    const solidW = solidSpan.xMax - solidSpan.xMin;
    const solidCx = (solidSpan.xMin + solidSpan.xMax) * 0.5;
    batcher.addTRS(GEO.unitBox, MAT.plaster, solidCx, WALL_H * 0.5, nz, 0, 0, 0, solidW, WALL_H, 0.26, true, true);

    // Instanced vertical Japanese-Scandinavian pale-oak acoustic slats!
    const slatCount = Math.min(14, Math.max(8, Math.floor((solidW * 0.42) / 0.15)));
    const slatStartX = solidSpan.xMin + 0.22;
    for (let i = 0; i < slatCount; i++) {
      batcher.addTRS(GEO.slatBox, MAT.deskEdge, slatStartX + i * 0.15, 2.36, nz + 0.15, 0, 0, 0, 1, 1, 1, true, true);
    }

    // Minimalist round brass wall clock
    const clockX = slatStartX + (slatCount - 1) * 0.075;
    batcher.addTRS(GEO.unitCyl, MAT.brass, clockX, 3.30, nz + 0.20, Math.PI / 2, 0, 0, 0.80, 0.075, 0.80, true, false);
    const clockFace = freezeStatic(new THREE.Mesh(
      bag.geo(new THREE.CircleGeometry(0.35, 24)),
      bag.mat(new THREE.MeshStandardMaterial({ map: wallClock.tex, roughness: 0.45 })),
    ));
    clockFace.position.set(clockX, 3.30, nz + 0.242);
    clockFace.updateMatrix();
    root.add(clockFace);

    // Glowing brass "✦ VEGA STUDIO" signage bar
    const signX = clamp(solidSpan.xMax - 1.38, clockX + 1.25, solidSpan.xMax - 0.95);
    batcher.addTRS(GEO.unitBox, MAT.graphite, signX, 3.36, nz + 0.16, 0, 0, 0, 2.1, 0.34, 0.05, true, false);
    const signMat = bag.mat(new THREE.MeshStandardMaterial({
      map: signTex,
      emissive: "#f5cb78",
      emissiveMap: signTex,
      emissiveIntensity: 0.25,
      roughness: 0.35,
    }));
    practicalLights.signMat = signMat;
    const signFace = freezeStatic(new THREE.Mesh(bag.geo(new THREE.PlaneGeometry(2.02, 0.30)), signMat));
    signFace.position.set(signX, 3.36, nz + 0.188);
    signFace.updateMatrix();
    root.add(signFace);

    // Framed Scandinavian/Kyoto wall art piece on accent wall
    const artSpec = layout.decor?.framedArt?.[0];
    if (artSpec && !ebNorthWall) {
      const artTex = bag.tex(makeFramedArtTexture(artSpec.variant, tc));
      batcher.addTRS(GEO.unitBox, MAT.walnut, signX, 2.25, nz + 0.15, 0, 0, 0, 0.76, 0.96, 0.04, true, false);
      const print = freezeStatic(new THREE.Mesh(
        bag.geo(new THREE.PlaneGeometry(0.68, 0.88)),
        bag.mat(new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.65 })),
      ));
      print.position.set(signX, 2.25, nz + 0.173);
      print.updateMatrix();
      root.add(print);
    }
  }

  // --- D. Volumetric Angled Daylight Beams (1 InstancedMesh, auto-culled at night!) ---
  {
    const sharedBeamMat = bag.mat(new THREE.MeshBasicMaterial({
      map: sunbeamTex,
      color: "#fff4da",
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    sunBeamMats.push(sharedBeamMat);
    const zCenters = [-3.6, -1.2, 1.2, 3.6];
    sunBeamInst = new THREE.InstancedMesh(GEO.unitPlane, sharedBeamMat, zCenters.length);
    zCenters.forEach((z, idx) => {
      sunBeamInst.setMatrixAt(idx, makeTrsMatrix(-5.7, 1.52, z, -0.18, 0, -0.46, 6.4, 1.9, 1));
    });
    sunBeamInst.instanceMatrix.needsUpdate = true;
    freezeStatic(sunBeamInst);
    root.add(sunBeamInst);
  }

  // --- E. Rich Layered Exterior Vistas (city | bamboo | twilight_city | ocean — Fully Batched!) ---
  {
    const extGroup = new THREE.Group();
    exteriorRefs.skylineGroup = extGroup;

    // Soft floating architectural cloud puffs high outside north/west horizon (1 InstancedMesh!)
    const cloudMat = bag.mat(new THREE.MeshBasicMaterial({
      color: "#ffffff",
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    }));
    const cloudGeo = bag.geo(new THREE.SphereGeometry(1.4, 10, 8));
    const cloudSpecs = [
      { x: -16, y: 7.4, z: -22, sx: 2.3, sy: 0.66, sz: 0.95, speed: 0.16 },
      { x: -2, y: 8.6, z: -26, sx: 2.9, sy: 0.74, sz: 1.05, speed: 0.13 },
      { x: -25, y: 6.7, z: -4, sx: 1.9, sy: 0.60, sz: 1.65, speed: 0.18 },
      { x: 9, y: 7.8, z: -24, sx: 2.6, sy: 0.68, sz: 1.0, speed: 0.15 },
      { x: -10, y: 6.4, z: -19, sx: 2.4, sy: 0.64, sz: 0.9, speed: 0.20 },
      { x: -24, y: 7.9, z: 5, sx: 2.1, sy: 0.62, sz: 1.8, speed: 0.17 },
      { x: 2, y: 6.9, z: -21, sx: 3.1, sy: 0.76, sz: 1.1, speed: 0.14 },
      { x: -20, y: 8.5, z: -15, sx: 3.0, sy: 0.78, sz: 1.25, speed: 0.12 },
    ];
    const cloudInst = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudSpecs.length);
    cloudInst.frustumCulled = false;
    cloudInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    cloudSpecs.forEach((cl, idx) => {
      cloudInst.setMatrixAt(idx, makeTrsMatrix(cl.x, cl.y, cl.z, 0, 0, 0, cl.sx, cl.sy, cl.sz));
      exteriorRefs.clouds.push({ idx, baseX: cl.x, y: cl.y, z: cl.z, sx: cl.sx, sy: cl.sy, sz: cl.sz, speed: cl.speed, phase: idx * 2.1 });
    });
    cloudInst.instanceMatrix.needsUpdate = true;
    exteriorRefs.cloudInst = cloudInst;
    exteriorRefs.cloudMat = cloudMat;
    extGroup.add(cloudInst);

    if (layout.exteriorView === "bamboo") {
      // Multi-layered Kyoto misty ridges + swaying merged emerald bamboo grove (4 draw calls vs 50!) + stone garden lantern!
      const hillMatNear = bag.mat(new THREE.MeshStandardMaterial({ color: "#7d9c7d", roughness: 0.95, transparent: true, opacity: 0.62 }));
      const hillMatFar = bag.mat(new THREE.MeshStandardMaterial({ color: "#a5bda5", roughness: 0.95, transparent: true, opacity: 0.44 }));
      exteriorRefs.skylineMats.push(hillMatNear, hillMatFar);
      const hillGeo = bag.geo(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5));
      [
        { x: -16.5, z: -15.5, sx: 11.5, sy: 4.4, sz: 7.6, far: false },
        { x: -3.5, z: -21.0, sx: 15.0, sy: 5.5, sz: 9.0, far: true },
        { x: 10.5, z: -17.5, sx: 12.2, sy: 4.1, sz: 8.2, far: false },
        { x: -22.0, z: -2.0, sx: 8.0, sy: 4.0, sz: 11.5, far: true },
      ].forEach((h) => {
        batcher.addTRS(hillGeo, h.far ? hillMatFar : hillMatNear, h.x, -1.6, h.z, 0, 0, 0, h.sx, h.sy, h.sz, false, false);
      });

      const stalkPositions = [
        [-11.8, -4.4], [-12.4, -2.1], [-11.5, 0.6], [-12.2, 2.9], [-11.9, 4.4],
        [-7.8, -7.8], [-5.2, -8.4], [-2.0, -8.0], [1.4, -8.5], [5.8, -8.0],
      ];
      const caneGeo = new THREE.CylinderGeometry(0.068, 0.092, 1, 7);
      const groupCanes = [[], []];
      const groupLeaves = [[], []];
      stalkPositions.forEach(([bx, bz], idx) => {
        const gIdx = idx & 1;
        const h = 5.4 + (idx % 3) * 1.1;
        groupCanes[gIdx].push({ geo: caneGeo, matrix: makeTrsMatrix(bx, h * 0.5, bz, 0, 0, 0, 1, h, 1) });
        for (let k = 0; k < 4; k++) {
          const ang = k * 1.9 + idx;
          groupLeaves[gIdx].push({
            geo: GEO.oliveLeaf,
            matrix: makeTrsMatrix(bx + Math.cos(ang) * 0.14, h * (0.50 + k * 0.11), bz + Math.sin(ang) * 0.14, 0.75, ang, 0.3, 1.3, 1.3, 1.3),
          });
        }
      });
      caneGeo.dispose();

      for (let gIdx = 0; gIdx < 2; gIdx++) {
        const bg = new THREE.Group();
        bg.position.set(0, -1.2, 0);
        const mergedCanes = bag.geo(mergeNormalizedGeos(groupCanes[gIdx]));
        const mergedLeaves = bag.geo(mergeNormalizedGeos(groupLeaves[gIdx]));
        bg.add(new THREE.Mesh(mergedCanes, MAT.bambooStalk));
        bg.add(new THREE.Mesh(mergedLeaves, gIdx === 0 ? MAT.leafMid : MAT.leafDeep));
        exteriorRefs.bambooGroups.push({ group: bg, phase: gIdx * 1.7 });
        extGroup.add(bg);
      }

      // Warm Kyoto garden stone lantern
      batcher.addTRS(GEO.unitCyl, MAT.plinthStone, -11.2, -0.35, -7.2, 0, 0, 0, 0.52, 1.35, 0.52, false, false);
      const lanternMat = bag.mat(new THREE.MeshStandardMaterial({ color: "#fff3cc", emissive: "#ffb347", emissiveIntensity: 0.4 }));
      const lBox = freezeStatic(new THREE.Mesh(bag.geo(new THREE.BoxGeometry(0.32, 0.34, 0.32)), lanternMat));
      lBox.position.set(-11.2, 0.50, -7.2);
      lBox.updateMatrix();
      extGroup.add(lBox);
      const lRoof = freezeStatic(new THREE.Mesh(bag.geo(new THREE.ConeGeometry(0.42, 0.26, 6)), MAT.plinthStone));
      lRoof.position.set(-11.2, 0.80, -7.2);
      lRoof.updateMatrix();
      extGroup.add(lRoof);
      practicalLights.lanternMat = lanternMat;
    } else if (layout.exteriorView === "ocean") {
      // Shimmering coastal sea + layered distant islands + 3 instanced white sailboats (2 draw calls total!)
      const oceanMat = bag.mat(new THREE.MeshStandardMaterial({
        color: "#69b5db",
        roughness: 0.22,
        metalness: 0.18,
        transparent: true,
        opacity: 0.86,
      }));
      batcher.addTRS(GEO.unitPlane, oceanMat, -6, -1.65, -26.5, -Math.PI / 2, 0, 0, 78, 44, 1, false, false);
      batcher.addTRS(GEO.unitPlane, oceanMat, -28.5, -1.66, -4, -Math.PI / 2, 0, 0, 36, 56, 1, false, false);
      exteriorRefs.oceanMat = oceanMat;

      const headMat = bag.mat(new THREE.MeshStandardMaterial({ color: "#9ebec9", roughness: 0.9, transparent: true, opacity: 0.65 }));
      exteriorRefs.skylineMats.push(headMat);
      const hillGeo = bag.geo(new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.45));
      batcher.addTRS(hillGeo, headMat, -14, -2.0, -28, 0, 0, 0, 17.5, 3.1, 7.8, false, false);
      batcher.addTRS(hillGeo, headMat, 6, -2.0, -32, 0, 0, 0, 14.0, 2.5, 6.5, false, false);

      const hullGeo = bag.geo(new RoundedBoxGeometry(0.95, 0.18, 0.34, 2, 0.06));
      const tmpMast = new THREE.CylinderGeometry(0.016, 0.02, 1.05, 6);
      const tmpSail = new THREE.ConeGeometry(0.42, 0.92, 3);
      const sailRigGeo = bag.geo(mergeNormalizedGeos([
        { geo: tmpMast, matrix: makeTrsMatrix(0, 0.56, 0) },
        { geo: tmpSail, matrix: makeTrsMatrix(0.08, 0.60, 0, 0, 0, 0, 0.25, 1, 1) },
      ]));
      tmpMast.dispose();
      tmpSail.dispose();

      const sailMat = bag.mat(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.65 }));
      const boatSpecs = [
        { x: -8.5, z: -14.5, speed: 0.26, scale: 1.0 },
        { x: 2.2, z: -18.2, speed: 0.18, scale: 0.82 },
        { x: -16.5, z: -6.2, speed: 0.22, scale: 0.90 },
      ];
      const hullInst = new THREE.InstancedMesh(hullGeo, MAT.walnut, boatSpecs.length);
      const sailInst = new THREE.InstancedMesh(sailRigGeo, sailMat, boatSpecs.length);
      hullInst.frustumCulled = false;
      sailInst.frustumCulled = false;
      hullInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      sailInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      boatSpecs.forEach((sp, idx) => {
        const m = makeTrsMatrix(sp.x, -1.52, sp.z, 0, 0, 0, sp.scale, sp.scale, sp.scale);
        hullInst.setMatrixAt(idx, m);
        sailInst.setMatrixAt(idx, m);
        exteriorRefs.sailboats.push({ idx, baseX: sp.x, baseZ: sp.z, speed: sp.speed, scale: sp.scale, phase: idx * 2.1 });
      });
      hullInst.instanceMatrix.needsUpdate = true;
      sailInst.instanceMatrix.needsUpdate = true;
      exteriorRefs.sailboatInsts = { hullInst, sailInst };
      extGroup.add(hullInst);
      extGroup.add(sailInst);
    } else {
      // Multi-depth Nordic Park Skyline / Loft Twilight Skyscrapers (ALL buildings batched into 1 InstancedMesh!)
      const isLoft = layout.exteriorView === "twilight_city";
      const winTex = bag.tex(makeSkylineWindowsTexture(isLoft ? 719 : 331));
      const bMat = bag.mat(new THREE.MeshStandardMaterial({
        color: isLoft ? "#8e99ad" : "#c9d4e2",
        roughness: 0.92,
        metalness: isLoft ? 0.12 : 0.0,
        emissive: "#ffca7a",
        emissiveMap: winTex,
        emissiveIntensity: 0.0,
        transparent: true,
        opacity: 0.34,
      }));
      exteriorRefs.skylineMats.push(bMat);
      const bGeo = bag.geo(new RoundedBoxGeometry(1, 1, 1, 2, 0.04));

      const specs = isLoft
        ? [
            { x: -19.0, z: -14.0, w: 3.4, h: 10.6, d: 3.4 },
            { x: -24.5, z: -6.0, w: 4.0, h: 13.2, d: 3.8 },
            { x: -22.5, z: 2.2, w: 3.6, h: 9.2, d: 3.4 },
            { x: -12.5, z: -20.5, w: 3.8, h: 12.4, d: 3.6 },
            { x: -4.5, z: -22.5, w: 4.4, h: 14.0, d: 3.8 },
            { x: 3.8, z: -20.5, w: 3.8, h: 10.8, d: 3.6 },
            { x: 10.5, z: -18.5, w: 3.4, h: 9.4, d: 3.2 },
            { x: -16.0, z: -28.0, w: 5.2, h: 16.5, d: 4.4 },
            { x: 0.5, z: -29.5, w: 5.4, h: 15.8, d: 4.4 },
          ]
        : [
            { x: -19.5, z: -14.5, w: 3.6, h: 7.4, d: 3.6 },
            { x: -24.0, z: -6.5, w: 4.2, h: 9.2, d: 4.0 },
            { x: -22.5, z: 1.5, w: 3.6, h: 6.8, d: 3.4 },
            { x: -13.5, z: -20.5, w: 4.0, h: 8.8, d: 3.8 },
            { x: -5.5, z: -22.0, w: 4.6, h: 9.6, d: 3.8 },
            { x: 2.8, z: -20.5, w: 3.8, h: 7.6, d: 3.6 },
            { x: -10.0, z: -27.5, w: 5.2, h: 11.4, d: 4.2 },
          ];

      for (const sp of specs) {
        batcher.addTRS(bGeo, bMat, sp.x, sp.h * 0.5 - 4.2, sp.z, 0, 0, 0, sp.w, sp.h, sp.d, false, false);
      }

      if (!isLoft) {
        const parkMat = bag.mat(new THREE.MeshStandardMaterial({ color: "#7ba07f", roughness: 0.9, transparent: true, opacity: 0.48 }));
        exteriorRefs.parkMat = parkMat;
        const canopyGeo = bag.geo(new THREE.SphereGeometry(1, 10, 8));
        [[-15, -13], [-18, -3], [-8, -16], [1, -15], [-20, 4]].forEach(([px, pz]) => {
          batcher.addTRS(canopyGeo, parkMat, px, -1.6, pz, 0, 0, 0, 2.6, 1.7, 2.2, false, false);
        });
      }
    }
    root.add(extGroup);
  }

  // --- F. Ergonomic Chairs (Static 5-Star Base Batched! Rotating Desk Swivel = 1 SINGLE InstancedMesh for ALL 12 Chairs!) ---
  const _chairMat4 = new THREE.Matrix4();
  const _chairQuat = new THREE.Quaternion();
  const _chairPos = new THREE.Vector3();
  const _chairScale = new THREE.Vector3(1, 1, 1);
  const _chairEuler = new THREE.Euler();

  const deskCount = Math.max(1, layout.desks.length);
  const dynChairInst = new THREE.InstancedMesh(GEO.chairUpperFullVC, MAT.vcSatin, deskCount);
  dynChairInst.castShadow = true;
  dynChairInst.receiveShadow = true;
  dynChairInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(dynChairInst);

  const dynChairs = {
    inst: dynChairInst,
    count: 0,
  };

  // Pre-merge 5-star chair base parts by material (batched into aluminum & graphite room meshes!)
  const chairBaseAlumParts = [{ geo: GEO.chairHub, matrix: makeTrsMatrix(0, 0.085, 0) }];
  const chairBaseGraphiteParts = [{ geo: GEO.chairStem, matrix: makeTrsMatrix(0, 0.25, 0) }];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    chairBaseAlumParts.push({ geo: GEO.chairStarArm, matrix: makeTrsMatrix(Math.cos(a) * 0.13, 0.07, Math.sin(a) * 0.13, 0, -a, 0) });
    chairBaseGraphiteParts.push({ geo: GEO.wheelCyl, matrix: makeTrsMatrix(Math.cos(a) * 0.25, 0.027, Math.sin(a) * 0.25, Math.PI / 2, 0, 0) });
  }
  const chairBaseAlumGeo = bag.geo(mergeNormalizedGeos(chairBaseAlumParts));
  const chairBaseGraphiteGeo = bag.geo(mergeNormalizedGeos(chairBaseGraphiteParts));

  function addChair(x, z, faceYaw, dynamicSwivel = true) {
    addBatchedShadow(x, z, 0.36, 0.36, 0.01);
    _chairPos.set(x, 0, z);
    _chairEuler.set(0, faceYaw, 0);
    _chairQuat.setFromEuler(_chairEuler);
    _chairMat4.compose(_chairPos, _chairQuat, _chairScale);

    batcher.addTRS(chairBaseAlumGeo, MAT.aluminum, 0, 0, 0, 0, 0, 0, 1, 1, 1, false, false, _chairMat4);
    batcher.addTRS(chairBaseGraphiteGeo, MAT.graphite, 0, 0, 0, 0, 0, 0, 1, 1, 1, false, false, _chairMat4);

    if (!dynamicSwivel) {
      batcher.addTRS(GEO.chairUpperWhite, MAT.matteWhite, 0, 0.42, 0, 0, 0, 0, 1, 1, 1, true, true, _chairMat4);
      batcher.addTRS(GEO.chairUpperAlum, MAT.aluminum, 0, 0.42, 0, 0, 0, 0, 1, 1, 1, false, false, _chairMat4);
      batcher.addTRS(GEO.chairCushion, MAT.sofaMain, 0, 0.42, 0, 0, 0, 0, 1, 1, 1, false, false, _chairMat4);
      return null;
    }

    const idx = dynChairs.count++;
    dynChairInst.setMatrixAt(idx, makeTrsMatrix(x, 0.42, z, 0, faceYaw, 0, 1, 1, 1));
    return { idx, x, z, restYaw: faceYaw, targetOffsetYaw: 0, curOffsetYaw: 0, dirty: false };
  }

  // --- G. Elastic Workstations (`layout.desks`, 4..12 Desks — Material-Merged Furniture + Single Monitor Atlas + Instanced Lamps!) ---
  const deskTopGeo = bag.geo(new RoundedBoxGeometry(1.36, 0.06, 0.56, 4, 0.024));
  const tmpKb = new RoundedBoxGeometry(0.38, 0.014, 0.13, 2, 0.005);
  const tmpMouse = new RoundedBoxGeometry(0.048, 0.016, 0.078, 2, 0.007);
  const tmpTray = new RoundedBoxGeometry(0.24, 0.026, 0.18, 2, 0.006);
  const tmpMonBase = new RoundedBoxGeometry(0.24, 0.014, 0.15, 2, 0.005);
  const tmpMonNeck = new RoundedBoxGeometry(0.07, 0.20, 0.032, 2, 0.01);
  const tmpMonBezel = new RoundedBoxGeometry(0.74, 0.42, 0.032, 3, 0.012);
  const tmpLampBase = new THREE.CylinderGeometry(0.082, 0.095, 0.024, 14);
  const tmpLampStem = new THREE.CylinderGeometry(0.012, 0.014, 0.42, 8);
  const tmpLampDome = new THREE.SphereGeometry(0.115, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);

  // Merge repeated per-desk parts by material -> turns 16 desk buckets into 5 InstancedMesh draw calls for ALL 12 desks!
  const deskEdgeMergedGeo = bag.geo(mergeNormalizedGeos([
    { geo: GEO.taperLeg, matrix: makeTrsMatrix(-0.58, 0.36, -0.22, 0, 0, 0, 1, 0.72, 1) },
    { geo: GEO.taperLeg, matrix: makeTrsMatrix(0.58, 0.36, -0.22, 0, 0, 0, 1, 0.72, 1) },
    { geo: GEO.taperLeg, matrix: makeTrsMatrix(-0.58, 0.36, 0.22, 0, 0, 0, 1, 0.72, 1) },
    { geo: GEO.taperLeg, matrix: makeTrsMatrix(0.58, 0.36, 0.22, 0, 0, 0, 1, 0.72, 1) },
    { geo: tmpTray, matrix: makeTrsMatrix(-0.50, 0.784, 0.09, 0, 0.12, 0) },
  ]));
  const deskWhiteMergedGeo = bag.geo(mergeNormalizedGeos([
    { geo: tmpKb, matrix: makeTrsMatrix(-0.08, 0.785, 0.11) },
    { geo: tmpMouse, matrix: makeTrsMatrix(0.27, 0.786, 0.11) },
  ]));
  const deskMonitorMergedGeo = bag.geo(mergeNormalizedGeos([
    { geo: tmpMonBase, matrix: makeTrsMatrix(-0.04, 0.779, -0.14) },
    { geo: tmpMonNeck, matrix: makeTrsMatrix(-0.04, 0.882, -0.17, -0.12, 0, 0) },
    { geo: tmpMonBezel, matrix: makeTrsMatrix(-0.04, 1.142, -0.125) },
  ]));
  const deskLampMergedGeo = bag.geo(mergeNormalizedGeos([
    { geo: tmpLampBase, matrix: makeTrsMatrix(0.49, 0.784, -0.12) },
    { geo: tmpLampStem, matrix: makeTrsMatrix(0.49, 0.992, -0.12, 0, 0, 0.14) },
    { geo: tmpLampDome, matrix: makeTrsMatrix(0.44, 1.172, -0.10, 0, 0, 0.22) },
  ]));
  [tmpKb, tmpMouse, tmpTray, tmpMonBase, tmpMonNeck, tmpMonBezel, tmpLampBase, tmpLampStem, tmpLampDome].forEach((g) => g.dispose());

  const lampBulbGeo = bag.geo(new THREE.SphereGeometry(0.040, 8, 6));
  const lampConeGeo = bag.geo(new THREE.CylinderGeometry(0.07, 0.29, 0.35, 14, 1, true));
  const miniLeafGeo = bag.geo(new THREE.SphereGeometry(0.062, 10, 8));

  // Shared 1 non-shadow PointLight for the active desk cluster (stays within 3-PointLight room budget!)
  const deskClusterLight = new THREE.PointLight("#ffb14f", 0.0, 7.6, 1.35);
  const firstDeskPos = layout.desks.length ? rectCenter3D(layout.desks[0]) : { x: -4, z: 0 };
  deskClusterLight.position.set(firstDeskPos.x, 1.35, firstDeskPos.z);
  root.add(deskClusterLight);
  practicalLights.deskClusterLight = deskClusterLight;

  // Single 1024×512 Monitor Atlas CanvasTexture + 1 merged Screen Mesh for ALL 4..12 live displays!
  const monitorAtlas = createMonitorAtlas(layout.desks.length);
  bag.tex(monitorAtlas.tex);
  const monitorScreenMat = bag.mat(new THREE.MeshStandardMaterial({
    map: monitorAtlas.tex,
    emissive: "#ffffff",
    emissiveMap: monitorAtlas.tex,
    emissiveIntensity: 0.45,
    roughness: 0.22,
    metalness: 0.05,
  }));
  const monitorQuadParts = [];

  // 3 InstancedMeshes for ALL 4..12 desk lamp bulbs, light cones & pre-baked warm radial desk glow pools!
  const deskBulbInst = new THREE.InstancedMesh(
    lampBulbGeo,
    bag.mat(new THREE.MeshBasicMaterial({ color: "#ffffff" })),
    deskCount,
  );
  const deskConeInst = new THREE.InstancedMesh(
    lampConeGeo,
    bag.mat(new THREE.MeshBasicMaterial({
      color: "#ffffff",
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })),
    deskCount,
  );
  const deskPoolInst = new THREE.InstancedMesh(
    GEO.unitPlane,
    bag.mat(new THREE.MeshBasicMaterial({
      map: warmGlowTex,
      color: "#ffffff",
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })),
    deskCount,
  );
  deskConeInst.visible = false;
  deskPoolInst.visible = false;
  practicalLights.deskBulbInst = deskBulbInst;
  practicalLights.deskConeInst = deskConeInst;
  practicalLights.deskPoolInst = deskPoolInst;

  const _deskMat4 = new THREE.Matrix4();
  const _deskPos = new THREE.Vector3();
  const _deskQuat = new THREE.Quaternion();
  const _deskEuler = new THREE.Euler();
  const _deskScale = new THREE.Vector3(1, 1, 1);
  const _initCol = new THREE.Color("#f5ead6");
  const _blackCol = new THREE.Color(0, 0, 0);

  layout.desks.forEach((d, deskIdx) => {
    const center = rectCenter3D(d);
    const rotY = d.facing === "down" ? Math.PI : 0;
    _deskPos.set(center.x, 0, center.z);
    _deskEuler.set(0, rotY, 0);
    _deskQuat.setFromEuler(_deskEuler);
    _deskMat4.compose(_deskPos, _deskQuat, _deskScale);

    addBatchedShadow(center.x, center.z, 0.74, 0.36, 0.008);

    // Desk top + merged legs/tray + merged keyboard/mouse + merged monitor + merged brass lamp!
    batcher.addTRS(deskTopGeo, MAT.deskTop, 0, 0.74, 0, 0, 0, 0, 1, 1, 1, true, true, _deskMat4);
    batcher.addTRS(deskEdgeMergedGeo, MAT.deskEdge, 0, 0, 0, 0, 0, 0, 1, 1, 1, true, false, _deskMat4);
    batcher.addTRS(deskWhiteMergedGeo, MAT.matteWhite, 0, 0, 0, 0, 0, 0, 1, 1, 1, false, false, _deskMat4);
    batcher.addTRS(deskMonitorMergedGeo, MAT.aluminum, 0, 0, 0, 0, 0, 0, 1, 1, 1, true, false, _deskMat4);
    batcher.addTRS(deskLampMergedGeo, MAT.brass, 0, 0, 0, 0, 0, 0, 1, 1, 1, true, false, _deskMat4);

    // Flat desk mat, mouse pad, paper stack, sticky note, mug & mini desk succulent (reusing shared unitBox/cupCyl buckets!)
    batcher.addTRS(GEO.unitBox, MAT.sofaShade, -0.06, 0.774, 0.08, 0, 0, 0, 0.68, 0.008, 0.30, false, true, _deskMat4);
    batcher.addTRS(GEO.unitBox, MAT.graphite, 0.27, 0.774, 0.11, 0, 0, 0, 0.18, 0.008, 0.16, false, false, _deskMat4);
    batcher.addTRS(GEO.unitBox, MAT.paperSheet, -0.50, 0.799, 0.09, 0, 0.16, 0, 0.20, 0.018, 0.14, false, false, _deskMat4);
    batcher.addTRS(GEO.unitBox, MAT.stickyYellow, -0.45, 0.811, 0.12, 0, -0.18, 0, 0.055, 0.004, 0.055, false, false, _deskMat4);
    batcher.addTRS(GEO.cupCyl, MAT.ceramicCream, -0.37, 0.816, -0.14, 0, 0, 0, 0.88, 0.92, 0.88, false, false, _deskMat4);
    batcher.addTRS(GEO.cupCyl, MAT.ceramicSage, -0.56, 0.812, -0.15, 0, 0, 0, 1.15, 0.88, 1.15, false, false, _deskMat4);
    batcher.addTRS(miniLeafGeo, MAT.leafMid, -0.56, 0.875, -0.15, 0, 0, 0, 1.0, 0.72, 1.0, false, false, _deskMat4);

    const screenTheme = d.screenTheme || "code";
    monitorAtlas.drawSlot(deskIdx, screenTheme, 0, false, 10.5);
    const uvRect = monitorAtlas.getSlotUV(deskIdx);
    const qGeo = new THREE.PlaneGeometry(0.69, 0.38);
    const uvAttr = qGeo.attributes.uv;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setXY(i, uvAttr.getX(i) > 0.5 ? uvRect.u1 : uvRect.u0, uvAttr.getY(i) > 0.5 ? uvRect.v1 : uvRect.v0);
    }
    const scrOffset = new THREE.Vector3(-0.04, 1.142, -0.107).applyMatrix4(_deskMat4);
    monitorQuadParts.push({ geo: qGeo, matrix: makeTrsMatrix(scrOffset.x, scrOffset.y, scrOffset.z, 0, rotY, 0, 1, 1, 1) });

    const bulbPos = new THREE.Vector3(0.43, 1.132, -0.10).applyMatrix4(_deskMat4);
    const conePos = new THREE.Vector3(0.41, 0.962, -0.08).applyMatrix4(_deskMat4);
    const poolPos = new THREE.Vector3(0.36, 0.777, -0.04).applyMatrix4(_deskMat4);
    deskBulbInst.setMatrixAt(deskIdx, makeTrsMatrix(bulbPos.x, bulbPos.y, bulbPos.z));
    deskBulbInst.setColorAt(deskIdx, _initCol);
    deskConeInst.setMatrixAt(deskIdx, makeTrsMatrix(conePos.x, conePos.y, conePos.z));
    deskConeInst.setColorAt(deskIdx, _blackCol);
    deskPoolInst.setMatrixAt(deskIdx, makeTrsMatrix(poolPos.x, poolPos.y, poolPos.z, -Math.PI / 2, 0, 0, 0.86, 0.56, 1));
    deskPoolInst.setColorAt(deskIdx, _blackCol);

    const chairPos = tileCenter3D(d.chairX, d.chairY);
    const chair = addChair(chairPos.x, chairPos.z, facingToYaw(d.facing), true);

    const lampEntry = {
      idx: deskIdx,
      occupied: false,
      worldPos: bulbPos.clone(),
      intensity: 0,
    };
    practicalLights.deskLamps.push(lampEntry);

    workstations.set(d.id, {
      id: d.id,
      slotId: d.slotId,
      deskIdx,
      screenTheme,
      spec: d,
      deskPos: new THREE.Vector3(center.x, 0, center.z),
      chair,
      lamp: lampEntry,
      occupant: null,
    });
  });

  dynChairInst.instanceMatrix.needsUpdate = true;

  deskBulbInst.instanceMatrix.needsUpdate = true;
  if (deskBulbInst.instanceColor) deskBulbInst.instanceColor.needsUpdate = true;
  deskConeInst.instanceMatrix.needsUpdate = true;
  if (deskConeInst.instanceColor) deskConeInst.instanceColor.needsUpdate = true;
  deskPoolInst.instanceMatrix.needsUpdate = true;
  if (deskPoolInst.instanceColor) deskPoolInst.instanceColor.needsUpdate = true;
  freezeStatic(deskBulbInst);
  freezeStatic(deskConeInst);
  freezeStatic(deskPoolInst);
  root.add(deskBulbInst, deskConeInst, deskPoolInst);

  monitorAtlas.commit();
  if (monitorQuadParts.length > 0) {
    const mergedScreensGeo = bag.geo(mergeNormalizedGeos(monitorQuadParts));
    for (const part of monitorQuadParts) part.geo.dispose();
    const screensMesh = freezeStatic(new THREE.Mesh(mergedScreensGeo, monitorScreenMat));
    root.add(screensMesh);
  }

  // --- H. Frameless Glass Project Strategy Room (`layout.meetingRoom`) ---
  {
    const mr = layout.meetingRoom;
    const glassH = 3.10;
    const xW = floorGridTo3D(mr.gx + 0.5, mr.gy).x;
    const xE = floorGridTo3D(mr.gx + mr.gw - 0.5, mr.gy).x;
    const zN = floorGridTo3D(mr.gx, mr.gy + 0.5).z;
    const zS = floorGridTo3D(mr.gx, mr.gy + mr.gh - 0.5).z;
    const roomCx = (xW + xE) * 0.5;
    const roomCz = (zN + zS) * 0.5;
    const innerW = xE - xW;
    const innerD = zS - zN;

    const confRug = freezeStatic(new THREE.Mesh(
      bag.geo(new RoundedBoxGeometry(innerW - 0.55, 0.024, innerD - 0.55, 2, 0.008)),
      bag.mat(new THREE.MeshStandardMaterial({ map: confRugTex, roughness: 0.92 })),
    ));
    confRug.position.set(roomCx, 0.012, roomCz);
    confRug.receiveShadow = true;
    confRug.updateMatrix();
    root.add(confRug);

    function addGlassPanel(x1, z1, x2, z2) {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      if (len < 0.08) return;
      const ang = -Math.atan2(dz, dx);
      const cx = (x1 + x2) * 0.5;
      const cz = (z1 + z2) * 0.5;
      batcher.addTRS(GEO.unitBox, MAT.graphite, cx, 0.028, cz, 0, ang, 0, len, 0.055, 0.07, false, false);
      batcher.addTRS(GEO.unitBox, MAT.graphite, cx, glassH, cz, 0, ang, 0, len, 0.06, 0.08, true, false);
      batcher.addTRS(GEO.unitBox, MAT.partitionGlass, cx, glassH * 0.5, cz, 0, ang, 0, Math.max(0.05, len - 0.04), glassH - 0.08, 0.028, false, false);
      // Crisp frosted safety stripe across glass partitions!
      batcher.addTRS(GEO.unitBox, MAT.frostedBand, cx, 1.32, cz, 0, ang, 0, Math.max(0.05, len - 0.05), 0.28, 0.032, false, false);
    }

    const doorX0 = floorGridTo3D(mr.door.gx, mr.door.gy).x;
    const doorX1 = floorGridTo3D(mr.door.gx + mr.door.width, mr.door.gy).x;
    const doorZ = mr.door.side === "south" ? zS : zN;

    addGlassPanel(xW, zN, xW, zS);
    addGlassPanel(xE, zN, xE, zS);
    if (mr.door.side === "south") {
      if (mr.gy > 5) addGlassPanel(xW, zN, xE, zN);
      addGlassPanel(xW, zS, doorX0, zS);
      addGlassPanel(doorX1, zS, xE, zS);
    } else {
      addGlassPanel(xW, zS, xE, zS);
      addGlassPanel(xW, zN, doorX0, zN);
      addGlassPanel(doorX1, zN, xE, zN);
    }

    [[xW, zN], [xE, zN], [xW, zS], [xE, zS], [doorX0, doorZ], [doorX1, doorZ]].forEach(([px, pz]) => {
      batcher.addTRS(GEO.unitBox, MAT.graphite, px, (glassH + 0.04) * 0.5, pz, 0, 0, 0, 0.06, glassH + 0.04, 0.06, true, false);
    });
    const doorW = Math.max(0.6, doorX1 - doorX0);
    batcher.addTRS(GEO.unitBox, MAT.graphite, (doorX0 + doorX1) * 0.5, glassH, doorZ, 0, 0, 0, doorW + 0.14, 0.07, 0.085, true, false);

    // Parked open sliding glass door leaf + frosted safety stripe + vertical brass pull handle!
    const doorOffsetZ = mr.door.side === "south" ? 0.08 : -0.08;
    const parkedDoorX = doorX0 - doorW * 0.48;
    batcher.addTRS(GEO.unitBox, MAT.partitionGlass, parkedDoorX, glassH * 0.5, doorZ + doorOffsetZ, 0, 0, 0, doorW * 0.92, glassH - 0.10, 0.028, false, false);
    batcher.addTRS(GEO.unitBox, MAT.frostedBand, parkedDoorX, 1.32, doorZ + doorOffsetZ, 0, 0, 0, doorW * 0.90, 0.28, 0.032, false, false);
    batcher.addTRS(GEO.unitCyl, MAT.brass, doorX0 - 0.12, 1.24, doorZ + doorOffsetZ * 1.45, 0, 0, 0, 0.032, 0.62, 0.032, false, false);

    // Oval Pale-Oak Conference Table
    const tPos = floorGridTo3D(mr.table.gx, mr.table.gy);
    addBatchedShadow(tPos.x, tPos.z, 1.05, 0.45, 0.024);
    const ovalGeo = bag.geo(new THREE.CylinderGeometry(0.42, 0.40, 0.07, 32));
    batcher.addTRS(ovalGeo, MAT.deskTop, tPos.x, 0.74, tPos.z, 0, 0, 0, 2.25, 1, 0.95, true, true);
    const pedGeo = bag.geo(new THREE.CylinderGeometry(0.14, 0.18, 0.71, 14));
    batcher.addTRS(pedGeo, MAT.deskEdge, tPos.x - 0.52, 0.355, tPos.z, 0, 0, 0, 1, 1, 1, true, false);
    batcher.addTRS(pedGeo, MAT.deskEdge, tPos.x + 0.52, 0.355, tPos.z, 0, 0, 0, 1, 1, 1, true, false);
    batcher.addTRS(GEO.unitCyl, MAT.graphite, tPos.x, 0.784, tPos.z, 0, 0, 0, 0.92, 0.018, 0.52, false, false);

    // Conference chairs (100% InstancedMesh batched!)
    for (const ch of mr.chairs) {
      const cp = tileCenter3D(ch.gx, ch.gy);
      addChair(cp.x, cp.z, facingToYaw(ch.facing), false);
    }

    // Linear suspended LED bar + 2nd practical PointLight (shared strategy/lounge warmth)
    batcher.addTRS(GEO.unitBox, MAT.graphite, tPos.x, 2.82, tPos.z, 0, 0, 0, 2.1, 0.055, 0.085, true, false);
    batcher.addTRS(GEO.unitCyl, MAT.graphite, tPos.x - 0.78, 3.14, tPos.z, 0, 0, 0, 0.012, 0.65, 0.012, false, false);
    batcher.addTRS(GEO.unitCyl, MAT.graphite, tPos.x + 0.78, 3.14, tPos.z, 0, 0, 0, 0.012, 0.65, 0.012, false, false);
    const confBarMat = bag.mat(new THREE.MeshStandardMaterial({
      color: "#fff9ed",
      emissive: "#ffdfad",
      emissiveIntensity: 0.25,
      roughness: 0.2,
    }));
    batcher.addTRS(GEO.unitBox, confBarMat, tPos.x, 2.785, tPos.z, 0, 0, 0, 2.02, 0.02, 0.06, false, false);
    const confLight = new THREE.PointLight("#ffdfad", 0.15, 8.0, 1.45);
    confLight.position.set(tPos.x, 2.60, tPos.z);
    root.add(confLight);
    practicalLights.confLight = confLight;
    practicalLights.confBarMat = confBarMat;

    // Live Hovering Jewel-Tone 3D Holographic Territory Map (Vertex-Colored Merged -> ONLY 3 draw calls total!)
    const holoG = new THREE.Group();
    holoG.position.set(tPos.x, holoRefs.baseY, tPos.z);
    const ringMat = bag.mat(new THREE.MeshStandardMaterial({
      color: "#3b82f6",
      emissive: "#60a5fa",
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: 0.72,
      roughness: 0.2,
      depthWrite: false,
    }));
    const holoRing = new THREE.Mesh(bag.geo(new THREE.TorusGeometry(0.56, 0.013, 8, 40)), ringMat);
    holoRing.rotation.x = Math.PI / 2;
    holoRing.scale.set(1.42, 0.82, 1);
    holoG.add(holoRing);
    holoRefs.ring = holoRing;
    holoRefs.mats.push(ringMat);

    const tmpHexGeo = new THREE.CylinderGeometry(0.86, 1.0, 1.0, 6);
    const tmpPinGeo = new THREE.OctahedronGeometry(0.046, 0);
    const islands = [
      { x: -0.40, z: -0.10, r: 0.21, h: 0.09, col: "#3b82f6" },
      { x: 0.10, z: -0.14, r: 0.22, h: 0.12, col: "#8b5cf6" },
      { x: 0.39, z: 0.14, r: 0.19, h: 0.08, col: "#f97316" },
      { x: -0.18, z: 0.16, r: 0.19, h: 0.07, col: "#22c55e" },
    ];
    const holoParts = [];
    const holoTempGeos = [tmpHexGeo, tmpPinGeo];
    islands.forEach((isl, idx) => {
      holoParts.push({ geo: tmpHexGeo, color: isl.col, matrix: makeTrsMatrix(isl.x, 0.06 + (idx % 2) * 0.025, isl.z, 0, idx * 0.65, 0, isl.r, isl.h, isl.r) });
      holoParts.push({ geo: tmpPinGeo, color: isl.col, matrix: makeTrsMatrix(isl.x, 0.23 + (idx % 2) * 0.035, isl.z) });
    });
    [[0, 1], [1, 2], [0, 3], [3, 2]].forEach(([a, b]) => {
      const p1 = new THREE.Vector3(islands[a].x, 0.12, islands[a].z);
      const p2 = new THREE.Vector3(islands[b].x, 0.12, islands[b].z);
      const mid = p1.clone().add(p2).multiplyScalar(0.5);
      mid.y += 0.13;
      const ag = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p1, mid, p2), 10, 0.007, 5, false);
      holoTempGeos.push(ag);
      holoParts.push({ geo: ag, color: "#60a5fa" });
    });
    const holoMapGeo = bag.geo(mergeColoredGeos(holoParts));
    holoTempGeos.forEach((tg) => tg.dispose());
    const holoJewelMat = bag.mat(new THREE.MeshBasicMaterial({
      color: "#ffffff",
      vertexColors: true,
      transparent: true,
      opacity: 0.80,
      depthWrite: false,
    }));
    holoRefs.mats.push(holoJewelMat);
    holoG.add(new THREE.Mesh(holoMapGeo, holoJewelMat));

    const coneMat = bag.mat(new THREE.MeshBasicMaterial({
      color: "#3b82f6",
      transparent: true,
      opacity: 0.11,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    holoRefs.mats.push(coneMat);
    const cone = new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.64, 0.26, 0.36, 20, 1, true)), coneMat);
    cone.scale.set(1.32, 1, 0.78);
    cone.position.y = -0.15;
    holoG.add(cone);

    holoRefs.group = holoG;
    root.add(holoG);

    // Sprint Task Board mounted next to doorway
    const sbPos = tileCenter3D(mr.sprintBoard.gx, mr.sprintBoard.gy);
    const sbZ = doorZ + (mr.door.side === "south" ? 0.07 : -0.07);
    const sbRotY = mr.door.side === "north" ? Math.PI : 0;
    batcher.addTRS(GEO.unitBox, MAT.aluminum, sbPos.x, 1.38, sbZ, 0, sbRotY, 0, 0.96, 0.68, 0.04, true, false);
    const sbFace = freezeStatic(new THREE.Mesh(
      bag.geo(new THREE.PlaneGeometry(0.90, 0.62)),
      bag.mat(new THREE.MeshStandardMaterial({ map: sprintTex, roughness: 0.45 })),
    ));
    sbFace.position.set(sbPos.x, 1.38, sbZ + (mr.door.side === "north" ? -0.024 : 0.024));
    sbFace.rotation.y = sbRotY;
    sbFace.updateMatrix();
    root.add(sbFace);
  }

  // --- I. Boutique Specialty Espresso Bar (`layout.espressoBar`) ---
  {
    const eb = layout.espressoBar;

    // Back credenza + brass cabinet pulls + sink + gooseneck faucet + pastry cloche w/ croissants + gooseneck kettle!
    const credC = rectCenter3D(eb.credenza);
    const credW = eb.credenza.gw * 0.5 - 0.12;
    const credD = eb.credenza.gh * 0.6 - 0.04;
    batcher.addTRS(GEO.unitBox, MAT.deskTop, credC.x, 0.42, credC.z, 0, 0, 0, credW, 0.84, credD, true, true);
    batcher.addTRS(GEO.unitBox, MAT.terrazzo, credC.x, 0.875, credC.z, 0, 0, 0, credW + 0.08, 0.07, credD + 0.06, true, true);
    for (let i = 0; i < 4; i++) {
      batcher.addTRS(GEO.unitBox, MAT.brass, credC.x - credW * 0.36 + i * (credW * 0.24), 0.66, credC.z + credD * 0.52, 0, 0, 0, 0.20, 0.022, 0.028, false, false);
    }

    // Sink & gooseneck faucet
    const sinkX = credC.x - credW * 0.30;
    batcher.addTRS(GEO.unitBox, MAT.graphite, sinkX, 0.915, credC.z, 0, 0, 0, 0.56, 0.02, 0.36, false, false);
    const faucetGeo = bag.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(sinkX, 0.91, credC.z - 0.18),
      new THREE.Vector3(sinkX, 1.24, credC.z - 0.18),
      new THREE.Vector3(sinkX, 1.28, credC.z - 0.04),
      new THREE.Vector3(sinkX, 1.16, credC.z + 0.01),
    ]), 10, 0.015, 7, false));
    batcher.addTRS(faucetGeo, MAT.chrome, 0, 0, 0, 0, 0, 0, 1, 1, 1, false, false);

    // Gooseneck Pour-Over Kettle on Credenza center!
    const kettleX = credC.x + 0.02;
    batcher.addTRS(GEO.unitCyl, MAT.graphite, kettleX, 1.00, credC.z + 0.02, 0, 0, 0, 0.17, 0.18, 0.17, true, false);
    const kSpoutGeo = bag.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(kettleX + 0.08, 0.96, credC.z + 0.02),
      new THREE.Vector3(kettleX + 0.15, 1.02, credC.z + 0.02),
      new THREE.Vector3(kettleX + 0.17, 1.12, credC.z + 0.02),
    ]), 8, 0.009, 5, false));
    batcher.addTRS(kSpoutGeo, MAT.graphite, 0, 0, 0, 0, 0, 0, 1, 1, 1, false, false);
    batcher.addTRS(GEO.unitCyl, MAT.brass, kettleX, 1.10, credC.z + 0.02, 0, 0, 0, 0.04, 0.025, 0.04, false, false);

    // Pastry Glass Cloche Dome with sculpted golden croissants & scones!
    const pastryX = credC.x + credW * 0.30;
    batcher.addTRS(GEO.unitCyl, MAT.deskEdge, pastryX, 0.93, credC.z + 0.02, 0, 0, 0, 0.44, 0.036, 0.44, false, false);
    const croissantGeo = bag.geo(new THREE.TorusGeometry(0.042, 0.018, 6, 10, Math.PI * 1.15));
    [[-0.07, -0.04, 0.4], [0.07, -0.02, -0.6], [0, 0.06, 1.2]].forEach(([px, pz, ry]) => {
      batcher.addTRS(croissantGeo, MAT.pastryGold, pastryX + px, 0.968, credC.z + 0.02 + pz, Math.PI / 2, ry, 0, 1.1, 1.0, 1.0, false, false);
    });
    const clocheGeo = bag.geo(new THREE.SphereGeometry(0.195, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.52));
    batcher.addTRS(clocheGeo, MAT.windowGlass, pastryX, 0.94, credC.z + 0.02, 0, 0, 0, 1, 1, 1, false, false);
    batcher.addTRS(GEO.unitCyl, MAT.brass, pastryX, 1.145, credC.z + 0.02, 0, 0, 0, 0.045, 0.04, 0.045, false, false);

    // Floating north wall shelves stocked with ceramic cups & bean jars (when credenza backs north wall)
    if (ebNorthWall) {
      const shelfZ = -FLOOR_HALF_D + 0.32;
      const cupCols = [MAT.ceramicCream, MAT.ceramicSage, MAT.terracottaPot, MAT.ceramicCream, MAT.brass];
      [1.76, 2.40].forEach((sy, sIdx) => {
        batcher.addTRS(GEO.unitBox, MAT.deskTop, credC.x + 0.24, sy, shelfZ, 0, 0, 0, credW * 0.78, 0.055, 0.30, true, true);
        for (let k = 0; k < 5; k++) {
          const cx = credC.x - 0.85 + k * 0.52;
          batcher.addTRS(GEO.cupCyl, cupCols[(k + sIdx * 2) % cupCols.length], cx, sy + (sIdx === 0 ? 0.08 : 0.10), shelfZ + 0.02, 0, 0, 0, 1.15, sIdx === 0 ? 1.2 : 1.55, 1.15, false, false);
        }
      });
    }

    // Hero Cream Terrazzo Espresso Island Bar (`eb.counter`) + Instanced Fluted Wood Ribs!
    const barC = rectCenter3D(eb.counter);
    const barW = eb.counter.gw * 0.5 - 0.06;
    const barD = eb.counter.gh * 0.6 + 0.16;
    addBatchedShadow(barC.x, barC.z, barW * 0.56, barD * 0.65, 0.01);

    const islandBaseGeo = bag.geo(new RoundedBoxGeometry(barW, 0.92, barD - 0.10, 4, 0.036));
    batcher.addTRS(islandBaseGeo, MAT.counterFront, barC.x, 0.46, barC.z, 0, 0, 0, 1, 1, 1, true, true);

    const ribCount = Math.max(12, Math.floor((barW - 0.18) / 0.16));
    for (let i = 0; i < ribCount; i++) {
      const rx = barC.x - barW * 0.46 + (i / Math.max(1, ribCount - 1)) * (barW * 0.92);
      batcher.addTRS(GEO.ribCyl, MAT.counterShade, rx, 0.45, barC.z + (barD - 0.10) * 0.505, 0, 0, 0, 1, 1, 1, false, false);
    }

    const terrazzoTopGeo = bag.geo(new RoundedBoxGeometry(barW + 0.14, 0.10, barD + 0.12, 4, 0.035));
    batcher.addTRS(terrazzoTopGeo, MAT.terrazzo, barC.x, 0.97, barC.z + 0.03, 0, 0, 0, 1, 1, 1, true, true);
    batcher.addTRS(GEO.unitBox, MAT.brass, barC.x, 0.032, barC.z, 0, 0, 0, barW - 0.04, 0.065, barD - 0.06, false, false);

    // La Marzocco Espresso Machine + Dedicated Specialty Coffee Bean Grinder!
    const ex = barC.x + 0.36;
    const ez = barC.z - 0.02;
    const espBodyGeo = bag.geo(new RoundedBoxGeometry(0.68, 0.38, 0.42, 3, 0.03));
    batcher.addTRS(espBodyGeo, MAT.chrome, ex, 1.21, ez, 0, 0, 0, 1, 1, 1, true, false);
    batcher.addTRS(GEO.unitBox, MAT.matteWhite, ex, 1.20, ez - 0.02, 0, 0, 0, 0.70, 0.24, 0.30, false, false);
    [-0.16, 0.16].forEach((gx) => {
      batcher.addTRS(GEO.unitCyl, MAT.chrome, ex + gx, 1.24, ez + 0.20, 0, 0, 0, 0.11, 0.07, 0.11, false, false);
      batcher.addTRS(GEO.unitCyl, MAT.walnut, ex + gx, 1.20, ez + 0.29, Math.PI / 2, 0, 0, 0.032, 0.14, 0.032, false, false);
      batcher.addTRS(GEO.cupCyl, MAT.ceramicCream, ex + gx, 1.07, ez + 0.20, 0, 0, 0, 0.76, 0.72, 0.76, false, false);
    });
    batcher.addTRS(GEO.unitBox, MAT.graphite, ex, 1.035, ez + 0.21, 0, 0, 0, 0.64, 0.03, 0.14, false, false);
    espressoSteamOrigin.set(ex, 1.48, ez + 0.18);

    // Specialty Espresso Bean Grinder (metallic base + dark roasted bean hopper!)
    const grX = ex - 0.52;
    batcher.addTRS(GEO.unitBox, MAT.graphite, grX, 1.14, ez + 0.02, 0, 0, 0, 0.18, 0.24, 0.20, true, false);
    batcher.addTRS(GEO.unitCyl, MAT.chrome, grX, 1.18, ez + 0.11, 0.3, 0, 0, 0.04, 0.10, 0.04, false, false);
    batcher.addTRS(GEO.unitCyl, MAT.windowGlass, grX, 1.35, ez + 0.02, 0, 0, 0, 0.16, 0.18, 0.16, false, false);
    batcher.addTRS(GEO.unitCyl, MAT.coffeeBean, grX, 1.31, ez + 0.02, 0, 0, 0, 0.135, 0.10, 0.135, false, false);

    // V60 Pour-over Carafe & Wooden Menu Easel
    const vX = barC.x - 0.76;
    batcher.addTRS(GEO.unitCyl, MAT.windowGlass, vX, 1.10, barC.z + 0.02, 0, 0, 0, 0.15, 0.16, 0.15, false, false);
    batcher.addTRS(GEO.unitCyl, MAT.coffeeBean, vX, 1.06, barC.z + 0.02, 0, 0, 0, 0.12, 0.07, 0.12, false, false);
    batcher.addTRS(GEO.unitBox, MAT.graphite, barC.x - 1.14, 1.18, barC.z + 0.08, -0.18, 0.28, 0, 0.24, 0.30, 0.022, false, false);

    // Pale-oak barstools with brass footrests (100% InstancedMesh batched!)
    const footrestGeo = bag.geo(new THREE.TorusGeometry(0.15, 0.011, 6, 18));
    const stoolSeatGeo = bag.geo(new THREE.CylinderGeometry(0.20, 0.18, 0.055, 16));
    for (const st of eb.stools) {
      const sp = tileCenter3D(st.gx, st.gy);
      addBatchedShadow(sp.x, sp.z, 0.26, 0.26, 0.01);
      batcher.addTRS(stoolSeatGeo, MAT.deskTop, sp.x, 0.64, sp.z, 0, 0, 0, 1, 1, 1, true, true);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        batcher.addTRS(GEO.taperLeg, MAT.deskEdge, sp.x + Math.cos(a) * 0.135, 0.32, sp.z + Math.sin(a) * 0.135, -Math.sin(a) * 0.08, 0, Math.cos(a) * 0.08, 0.85, 0.65, 0.85, true, false);
      }
      batcher.addTRS(footrestGeo, MAT.brass, sp.x, 0.22, sp.z, Math.PI / 2, 0, 0, 1, 1, 1, false, false);
    }

    // 3 Warm Brushed-Brass Globe Pendant Lamps (sharing 1 central PointLight + 3 emissive globes + 3 additive halos + warm counter pool!)
    const sharedGlobeMat = bag.mat(new THREE.MeshStandardMaterial({
      color: "#fff8ec",
      emissive: "#ffb24f",
      emissiveIntensity: 0.25,
      roughness: 0.20,
      metalness: 0.02,
    }));
    const sharedHaloMat = bag.mat(new THREE.SpriteMaterial({
      map: steamTex,
      color: "#ffba5c",
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const globeGeo = bag.geo(new THREE.SphereGeometry(0.165, 16, 12));
    practicalLights.barPendantGlobes.push(sharedGlobeMat);
    practicalLights.barPendantHalos.push(sharedHaloMat);

    for (const p of eb.pendants) {
      const pp = tileCenter3D(p.gx, p.gy);
      batcher.addTRS(GEO.unitCyl, MAT.graphite, pp.x, 3.50, barC.z, 0, 0, 0, 0.016, 1.60, 0.016, false, false);
      batcher.addTRS(GEO.unitCyl, MAT.brass, pp.x, 2.82, barC.z, 0, 0, 0, 0.15, 0.11, 0.15, false, false);
      batcher.addTRS(globeGeo, sharedGlobeMat, pp.x, 2.68, barC.z, 0, 0, 0, 1, 1, 1, false, false);
      const halo = new THREE.Sprite(sharedHaloMat);
      halo.position.set(pp.x, 2.68, barC.z);
      halo.scale.set(1.15, 1.15, 1);
      halo.visible = false;
      freezeStatic(halo);
      root.add(halo);
      practicalLights.barHaloSprites.push(halo);
    }

    // 1st practical PointLight illuminating the entire Espresso Bar warmly!
    const barLight = new THREE.PointLight("#ffb04a", 0.15, 9.6, 1.35);
    barLight.position.set(barC.x, 2.40, barC.z + 0.15);
    root.add(barLight);
    practicalLights.barLight = barLight;

    const barPoolMat = bag.mat(new THREE.MeshBasicMaterial({
      map: warmGlowTex,
      color: "#ffbc62",
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const barPool = new THREE.Mesh(GEO.unitPlane, barPoolMat);
    barPool.position.set(barC.x, 1.024, barC.z + 0.03);
    barPool.rotation.x = -Math.PI / 2;
    barPool.scale.set(barW * 1.05, barD * 1.15, 1);
    barPool.visible = false;
    freezeStatic(barPool);
    root.add(barPool);
    practicalLights.barPoolMesh = barPool;
    practicalLights.barPoolMat = barPoolMat;

    // Optional Cafe Bistro Table + 2 Chairs
    if (eb.bistroTable) {
      const btPos = rectCenter3D(eb.bistroTable.solidRect);
      addBatchedShadow(btPos.x, btPos.z, 0.45, 0.34, 0.01);
      batcher.addTRS(GEO.unitCyl, MAT.terrazzo, btPos.x, 0.72, btPos.z, 0, 0, 0, 0.84, 0.045, 0.60, true, true);
      batcher.addTRS(GEO.unitCyl, MAT.brass, btPos.x, 0.35, btPos.z, 0, 0, 0, 0.075, 0.70, 0.075, false, false);
      batcher.addTRS(GEO.unitCyl, MAT.graphite, btPos.x, 0.015, btPos.z, 0, 0, 0, 0.44, 0.03, 0.44, false, false);
      batcher.addTRS(GEO.cupCyl, MAT.ceramicCream, btPos.x + 0.12, 0.78, btPos.z + 0.04, 0, 0, 0, 0.82, 0.82, 0.82, false, false);

      for (const bc of eb.bistroTable.chairs) {
        const cp = tileCenter3D(bc.gx, bc.gy);
        const yaw = facingToYaw(bc.facing);
        _chairPos.set(cp.x, 0, cp.z);
        _chairEuler.set(0, yaw, 0);
        _chairQuat.setFromEuler(_chairEuler);
        _chairMat4.compose(_chairPos, _chairQuat, _chairScale);
        batcher.addTRS(stoolSeatGeo, MAT.deskTop, 0, 0.44, 0, 0, 0, 0, 0.95, 0.85, 0.95, true, true, _chairMat4);
        batcher.addTRS(GEO.unitBox, MAT.deskEdge, 0, 0.64, -0.17, 0, 0, 0, 0.34, 0.30, 0.045, true, false, _chairMat4);
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
          batcher.addTRS(GEO.taperLeg, MAT.graphite, Math.cos(a) * 0.13, 0.22, Math.sin(a) * 0.13, 0, 0, 0, 0.65, 0.44, 0.65, false, false, _chairMat4);
        }
      }
    }
  }

  // --- J. Cozy Lounge (`layout.lounge` — Curved Sofa + Draped Throw Blanket + Art Books + Arched Floor Lamp) ---
  {
    const lg = layout.lounge;
    const rugC = rectCenter3D(lg.rug);
    const rugW = lg.rug.gw * 0.5 - 0.18;
    const rugD = lg.rug.gh * 0.6 - 0.16;

    const rug = freezeStatic(new THREE.Mesh(
      bag.geo(new RoundedBoxGeometry(rugW, 0.024, rugD, 2, 0.008)),
      bag.mat(new THREE.MeshStandardMaterial({ map: loungeRugTex, roughness: 0.93 })),
    ));
    rug.position.set(rugC.x, 0.012, rugC.z);
    rug.receiveShadow = true;
    rug.updateMatrix();
    root.add(rug);

    // Sculpted Curved Scandinavian Sofa
    const sofaC = rectCenter3D(lg.sofa);
    const sofaW = lg.sofa.gw * 0.5 + 0.14;
    const sz = sofaC.z + 0.14;
    addBatchedShadow(sofaC.x, sz, sofaW * 0.55, 0.46, 0.028);

    const sofaBaseGeo = bag.geo(new RoundedBoxGeometry(sofaW, 0.12, 0.78, 3, 0.03));
    batcher.addTRS(sofaBaseGeo, MAT.deskEdge, sofaC.x, 0.10, sz, 0, 0, 0, 1, 1, 1, true, true);

    const cw = (sofaW - 0.22) / 3;
    const tmpCush = new RoundedBoxGeometry(cw - 0.03, 0.24, 0.74, 4, 0.085);
    const tmpBack = new RoundedBoxGeometry(sofaW, 0.44, 0.24, 4, 0.10);
    const tmpArm = new RoundedBoxGeometry(0.22, 0.34, 0.74, 4, 0.09);
    const sofaUpholsteryGeo = bag.geo(mergeNormalizedGeos([
      { geo: tmpCush, matrix: makeTrsMatrix(sofaC.x - sofaW * 0.5 + 0.11 + cw * 0.5, 0.28, sz + 0.03) },
      { geo: tmpCush, matrix: makeTrsMatrix(sofaC.x - sofaW * 0.5 + 0.11 + cw * 1.5, 0.28, sz + 0.03) },
      { geo: tmpCush, matrix: makeTrsMatrix(sofaC.x - sofaW * 0.5 + 0.11 + cw * 2.5, 0.28, sz + 0.03) },
      { geo: tmpBack, matrix: makeTrsMatrix(sofaC.x, 0.52, sz - 0.26) },
      { geo: tmpArm, matrix: makeTrsMatrix(sofaC.x - sofaW * 0.5 + 0.11, 0.45, sz + 0.01) },
      { geo: tmpArm, matrix: makeTrsMatrix(sofaC.x + sofaW * 0.5 - 0.11, 0.45, sz + 0.01) },
    ]));
    [tmpCush, tmpBack, tmpArm].forEach((g) => g.dispose());
    batcher.addTRS(sofaUpholsteryGeo, MAT.sofaMain, 0, 0, 0, 0, 0, 0, 1, 1, 1, true, true);

    // Cozy Draped Knitted Throw Blanket + Accent Throw Pillows (merged blanket + pillowA -> 1 draw call!)
    const blanketX = sofaC.x + sofaW * 0.5 - 0.11;
    const tmpBlanketTop = new RoundedBoxGeometry(0.26, 0.055, 0.48, 3, 0.025);
    const tmpBlanketDrop = new RoundedBoxGeometry(0.055, 0.34, 0.44, 3, 0.022);
    const pilGeo = bag.geo(new RoundedBoxGeometry(0.32, 0.28, 0.12, 3, 0.05));
    const blanketAndPilAGeo = bag.geo(mergeNormalizedGeos([
      { geo: tmpBlanketTop, matrix: makeTrsMatrix(blanketX, 0.625, sz + 0.05, 0, 0.08, 0) },
      { geo: tmpBlanketDrop, matrix: makeTrsMatrix(blanketX + 0.115, 0.455, sz + 0.05, 0, 0.08, -0.06) },
      { geo: pilGeo, matrix: makeTrsMatrix(sofaC.x - sofaW * 0.32, 0.52, sz - 0.08, -0.22, 0.42, 0) },
    ]));
    [tmpBlanketTop, tmpBlanketDrop].forEach((g) => g.dispose());
    batcher.addTRS(blanketAndPilAGeo, MAT.pillowA, 0, 0, 0, 0, 0, 0, 1, 1, 1, true, false);
    batcher.addTRS(pilGeo, MAT.pillowB, sofaC.x + sofaW * 0.26, 0.52, sz - 0.08, -0.22, -0.35, 0, 1, 1, 1, true, false);
    batcher.addTRS(pilGeo, MAT.pillowSlate, sofaC.x + 0.02, 0.52, sz - 0.08, -0.22, 0.12, 0, 1, 1, 1, true, false);

    // Organic Walnut Oval Coffee Table + Art Book Stack + Ceramic Bud Vase
    const ctC = rectCenter3D(lg.coffeeTable);
    addBatchedShadow(ctC.x, ctC.z, 0.58, 0.34, 0.028);
    const ctTopGeo = bag.geo(new THREE.CylinderGeometry(0.30, 0.28, 0.05, 24));
    batcher.addTRS(ctTopGeo, MAT.walnut, ctC.x, 0.36, ctC.z, 0, 0, 0, 1.62, 1, 0.92, true, true);
    [[-0.32, -0.15], [0.32, -0.15], [-0.32, 0.15], [0.32, 0.15]].forEach(([lx, lz]) => {
      batcher.addTRS(GEO.taperLeg, MAT.walnut, ctC.x + lx, 0.175, ctC.z + lz, 0, 0, 0, 0.85, 0.35, 0.85, true, false);
    });
    // Stacked art books (2 distinct covers!) + bud vase + miniature olive sprig
    batcher.addTRS(GEO.unitBox, MAT.pillowSlate, ctC.x - 0.18, 0.40, ctC.z + 0.02, 0, 0.22, 0, 0.25, 0.032, 0.18, true, false);
    batcher.addTRS(GEO.unitBox, MAT.ceramicCream, ctC.x - 0.16, 0.43, ctC.z + 0.01, 0, 0.06, 0, 0.21, 0.026, 0.15, false, false);
    batcher.addTRS(GEO.unitBox, MAT.accentMat, ctC.x - 0.15, 0.452, ctC.z + 0.01, 0, -0.08, 0, 0.17, 0.018, 0.12, false, false);
    const vaseGeo = bag.geo(new THREE.SphereGeometry(0.068, 12, 10));
    batcher.addTRS(vaseGeo, MAT.ceramicSage, ctC.x + 0.20, 0.46, ctC.z - 0.04, 0, 0, 0, 1, 1.25, 1, true, false);

    // Arched Scandinavian Brass & Linen Floor Lamp (emissive shade + additive halo + pre-baked warm rug pool!)
    const flPt = tileCenter3D(layout.decor.floorLamp.gx, layout.decor.floorLamp.gy);
    addBatchedShadow(flPt.x, flPt.z, 0.24, 0.24, 0.02);
    batcher.addTRS(GEO.unitCyl, MAT.terrazzo, flPt.x, 0.022, flPt.z, 0, 0, 0, 0.38, 0.042, 0.38, false, false);
    const flPoleGeo = bag.geo(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(flPt.x, 0.04, flPt.z),
      new THREE.Vector3(flPt.x, 1.44, flPt.z),
      new THREE.Vector3(flPt.x - 0.16, 1.92, flPt.z + 0.18),
      new THREE.Vector3(flPt.x - 0.40, 1.86, flPt.z + 0.34),
    ]), 16, 0.015, 7, false));
    batcher.addTRS(flPoleGeo, MAT.brass, 0, 0, 0, 0, 0, 0, 1, 1, 1, true, false);

    const shadeMat = bag.mat(new THREE.MeshStandardMaterial({
      color: "#faf4e8",
      emissive: "#ffbe6b",
      emissiveIntensity: 0.2,
      roughness: 0.78,
      side: THREE.DoubleSide,
    }));
    const flShade = freezeStatic(new THREE.Mesh(bag.geo(new THREE.CylinderGeometry(0.13, 0.22, 0.24, 18, 1, true)), shadeMat));
    flShade.position.set(flPt.x - 0.40, 1.72, flPt.z + 0.34);
    flShade.updateMatrix();
    root.add(flShade);

    const floorHaloMat = bag.mat(new THREE.SpriteMaterial({
      map: steamTex,
      color: "#ffba5c",
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const floorHalo = new THREE.Sprite(floorHaloMat);
    floorHalo.position.set(flPt.x - 0.40, 1.66, flPt.z + 0.34);
    floorHalo.scale.set(1.45, 1.45, 1);
    floorHalo.visible = false;
    freezeStatic(floorHalo);
    root.add(floorHalo);

    const floorPoolMat = bag.mat(new THREE.MeshBasicMaterial({
      map: warmGlowTex,
      color: "#ffba5c",
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }));
    const floorPool = new THREE.Mesh(GEO.unitPlane, floorPoolMat);
    floorPool.position.set(flPt.x - 0.45, 0.032, flPt.z + 0.42);
    floorPool.rotation.x = -Math.PI / 2;
    floorPool.scale.set(2.4, 2.4, 1);
    floorPool.visible = false;
    freezeStatic(floorPool);
    root.add(floorPool);

    practicalLights.floorLampShadeMat = shadeMat;
    practicalLights.floorHaloSprite = floorHalo;
    practicalLights.floorHaloMat = floorHaloMat;
    practicalLights.floorPoolMesh = floorPool;
    practicalLights.floorPoolMat = floorPoolMat;
  }

  // --- K. Rolling Frosted-Glass Star Whiteboard (`layout.whiteboard`) ---
  {
    const wb = layout.whiteboard;
    const wbPos = rectCenter3D(wb);
    const wbWidth = wb.gw * 0.5 - 0.14;
    const halfW = wbWidth * 0.5;
    addBatchedShadow(wbPos.x, wbPos.z, 0.72, 0.24, 0.01);

    [-halfW, halfW].forEach((wx) => {
      batcher.addTRS(GEO.unitCyl, MAT.aluminum, wbPos.x + wx, 0.92, wbPos.z, 0, 0, 0, 0.036, 1.78, 0.036, true, false);
      batcher.addTRS(GEO.unitBox, MAT.aluminum, wbPos.x + wx, 0.055, wbPos.z, 0, 0, 0, 0.042, 0.034, 0.42, false, false);
      [-0.17, 0.17].forEach((cz) => {
        batcher.addTRS(GEO.wheelCyl, MAT.graphite, wbPos.x + wx, 0.025, wbPos.z + cz, 0, 0, Math.PI / 2, 1, 1, 1, false, false);
      });
    });
    batcher.addTRS(GEO.unitBox, MAT.aluminum, wbPos.x, 1.80, wbPos.z, 0, 0, 0, wbWidth + 0.04, 0.042, 0.042, false, false);
    batcher.addTRS(GEO.unitBox, MAT.aluminum, wbPos.x, 0.74, wbPos.z + 0.036, 0, 0, 0, wbWidth, 0.028, 0.10, false, false);
    [MAT.accentMat, MAT.pillowA, MAT.brass].forEach((m, i) => {
      batcher.addTRS(GEO.unitCyl, m, wbPos.x - 0.26 + i * 0.22, 0.765, wbPos.z + 0.06, 0, 0, Math.PI / 2, 0.018, 0.11, 0.018, false, false);
    });

    const wbMat = bag.mat(new THREE.MeshStandardMaterial({
      map: whiteboardCanvas.tex,
      emissive: "#dbeafe",
      emissiveMap: whiteboardCanvas.tex,
      emissiveIntensity: 0.12,
      roughness: 0.34,
      metalness: 0.05,
      transparent: true,
      opacity: 0.95,
    }));
    practicalLights.whiteboardMat = wbMat;
    const wbPanel = freezeStatic(new THREE.Mesh(bag.geo(new RoundedBoxGeometry(wbWidth - 0.04, 1.00, 0.03, 2, 0.008)), wbMat));
    wbPanel.position.set(wbPos.x, 1.28, wbPos.z);
    wbPanel.castShadow = true;
    wbPanel.updateMatrix();
    root.add(wbPanel);
  }

  // --- L. Studio Trophy Display Shelf (`layout.trophyShelf` — 2 Tiers × 4 Pedestals) ---
  {
    const ts = layout.trophyShelf;
    const tsPos = rectCenter3D(ts);
    const shelfW = ts.gw * 0.5 - 0.10;
    const shelfD = 0.42;
    addBatchedShadow(tsPos.x, tsPos.z, shelfW * 0.54, 0.28, 0.01);

    [-shelfW * 0.48, shelfW * 0.48].forEach((sx) => {
      [-shelfD * 0.42, shelfD * 0.42].forEach((sz) => {
        batcher.addTRS(GEO.unitCyl, MAT.brass, tsPos.x + sx, 0.81, tsPos.z + sz, 0, 0, 0, 0.036, 1.62, 0.036, true, false);
      });
    });
    batcher.addTRS(GEO.unitBox, MAT.deskEdge, tsPos.x, 0.22, tsPos.z, 0, 0, 0, shelfW, 0.42, shelfD, true, true);
    [0.68, 1.16, 1.60].forEach((sy) => {
      batcher.addTRS(GEO.unitBox, MAT.deskTop, tsPos.x, sy, tsPos.z, 0, 0, 0, shelfW, 0.042, shelfD, true, true);
    });
    batcher.addTRS(GEO.unitBox, MAT.partitionGlass, tsPos.x, 1.02, tsPos.z - shelfD * 0.45, 0, 0, 0, shelfW - 0.08, 1.16, 0.02, false, false);

    for (const ped of ts.pedestals) {
      const p3 = floorGridTo3D(ped.gx, ped.gy);
      trophyAnchors.push({
        index: ped.index,
        pos: new THREE.Vector3(p3.x, ped.shelfRow === 0 ? 1.185 : 0.705, tsPos.z + 0.02),
      });
    }
  }

  // --- M. Sculpted 3D Botanical Plants (`layout.plants` — 100% InstancedMesh Batched!) ---
  const potPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.18, 0.0),
    new THREE.Vector2(0.24, 0.14),
    new THREE.Vector2(0.23, 0.40),
    new THREE.Vector2(0.25, 0.43),
    new THREE.Vector2(0.21, 0.44),
    new THREE.Vector2(0.20, 0.36),
  ];
  const sharedPotGeo = bag.geo(new THREE.LatheGeometry(potPts, 16));
  const potMats = {
    terracotta: MAT.terracottaPot,
    ceramic_cream: MAT.ceramicCream,
    ceramic_sage: MAT.ceramicSage,
    matte_stone: MAT.matteStonePot,
  };
  const _leafEuler = new THREE.Euler(0, 0, 0, "YXZ");
  const _leafQuat = new THREE.Quaternion();
  const _leafPos = new THREE.Vector3();
  const _leafScale = new THREE.Vector3();

  const swayLeafMap = new Map();
  function addSwayLeaf(geo, mat, x, y, z, rx, ry, rz, s, phase, castShadow = false) {
    const key = `${geo.uuid}|${mat.uuid}`;
    let b = swayLeafMap.get(key);
    if (!b) {
      b = { geo, mat, castShadow, items: [] };
      swayLeafMap.set(key, b);
    }
    b.items.push({ x, y, z, rx, ry, rz, s, phase });
  }

  for (const pl of layout.plants) {
    const p3 = tileCenter3D(pl.gx, pl.gy);
    const scale = pl.scale || 1.0;
    const plantPhase = (pl.gx * 0.73 + pl.gy * 1.19);
    addBatchedShadow(p3.x, p3.z, 0.34 * scale, 0.34 * scale, 0.01);

    const potMat = potMats[pl.pot] || MAT.terracottaPot;
    batcher.addTRS(sharedPotGeo, potMat, p3.x, 0, p3.z, 0, 0, 0, scale, scale, scale, true, true);
    batcher.addTRS(GEO.unitCyl, MAT.soil, p3.x, 0.38 * scale, p3.z, 0, 0, 0, 0.39 * scale, 0.05 * scale, 0.39 * scale, false, false);

    const goldenAngle = 2.39996;
    if (pl.kind === "monstera") {
      for (let i = 0; i < 8; i++) {
        const ang = i * goldenAngle + rng() * 0.2;
        const tier = i / 8;
        const stemH = (0.36 + tier * 0.46) * scale;
        const reach = (0.20 + (1 - tier * 0.4) * 0.24) * scale;
        const tipX = p3.x + Math.cos(ang) * reach;
        const tipY = 0.38 * scale + stemH;
        const tipZ = p3.z + Math.sin(ang) * reach;
        // Stem strut
        batcher.addTRS(GEO.unitCyl, MAT.leafDeep, (p3.x + tipX) * 0.5, (0.38 * scale + tipY) * 0.5, (p3.z + tipZ) * 0.5, Math.sin(ang) * 0.32, 0, -Math.cos(ang) * 0.32, 0.025 * scale, stemH, 0.025 * scale, false, false);
        const ls = (0.68 + (1 - tier * 0.3) * 0.30) * scale;
        addSwayLeaf(GEO.monsteraLeaf, i % 2 === 0 ? MAT.leafDeep : MAT.leafMid, tipX, tipY, tipZ, 0.56 + tier * 0.22, -ang + Math.PI / 2, 0, ls, plantPhase + i * 0.65, true);
      }
    } else if (pl.kind === "bamboo") {
      for (let b = 0; b < 3; b++) {
        const ba = (b / 3) * Math.PI * 2;
        const bh = (0.85 + b * 0.18) * scale;
        const cx = p3.x + Math.cos(ba) * 0.06;
        const cz = p3.z + Math.sin(ba) * 0.06;
        batcher.addTRS(GEO.unitCyl, MAT.bambooStalk, cx, 0.38 * scale + bh * 0.5, cz, 0, 0, 0, 0.05 * scale, bh, 0.05 * scale, true, false);
        for (let k = 0; k < 4; k++) {
          const la = ba + k * 1.6;
          addSwayLeaf(GEO.oliveLeaf, k % 2 === 0 ? MAT.leafMid : MAT.leafDeep, cx, 0.38 * scale + bh * (0.55 + k * 0.13), cz, 0.65, la, 0.25, 0.85 * scale, plantPhase + b * 0.9 + k * 0.5, false);
        }
      }
    } else {
      const isOlive = pl.kind === "olive";
      batcher.addTRS(GEO.taperLeg, MAT.walnut, p3.x, 0.88 * scale, p3.z, 0.04, 0, 0.04, 1.15 * scale, 1.0 * scale, 1.15 * scale, true, false);
      const leafCount = isOlive ? 14 : 11;
      for (let i = 0; i < leafCount; i++) {
        const t = 0.38 + (i / (leafCount - 1)) * 0.62;
        const ang = i * goldenAngle;
        const ls = (0.72 + Math.sin(t * Math.PI) * 0.32) * scale;
        addSwayLeaf(
          isOlive ? GEO.oliveLeaf : GEO.fiddleLeaf,
          isOlive ? MAT.leafOlive : (i % 2 === 0 ? MAT.leafMid : MAT.leafDeep),
          p3.x + Math.cos(ang) * 0.04,
          (0.38 + t * 1.02) * scale,
          p3.z + Math.sin(ang) * 0.04,
          0.50 + (1 - t) * 0.42,
          -ang + Math.PI / 2,
          0,
          ls,
          plantPhase + i * 0.52,
          true,
        );
      }
    }
  }
  const _leafMat4 = new THREE.Matrix4();
  for (const b of swayLeafMap.values()) {
    const inst = new THREE.InstancedMesh(b.geo, b.mat, b.items.length);
    inst.castShadow = b.castShadow;
    inst.receiveShadow = false;
    inst.frustumCulled = false;
    for (let i = 0; i < b.items.length; i++) {
      const it = b.items[i];
      _leafPos.set(it.x, it.y, it.z);
      _leafEuler.set(it.rx, it.ry, it.rz, "YXZ");
      _leafQuat.setFromEuler(_leafEuler);
      _leafScale.set(it.s, it.s, it.s);
      _leafMat4.compose(_leafPos, _leafQuat, _leafScale);
      inst.setMatrixAt(i, _leafMat4);
    }
    inst.instanceMatrix.needsUpdate = true;
    root.add(inst);
    bag.geo(inst); // InstancedMesh exposes dispose() to free its instanceMatrix GPU buffer on room swap
    exteriorRefs.plantSwayBuckets.push({ inst, items: b.items });
  }

  // Flush ALL static architectural/furniture/foliage buckets into minimal InstancedMesh draw calls!
  const batchedDrawCalls = batcher.flush(root);

  // --- N. Interactive Zone Hitboxes & Floor Hover Glow Rings ---
  const zoneColorMap = {
    territory_map: tc.accent || "#2c62e8",
    board: "#d97706",
    star_map: "#7c3aed",
    tavern: "#c97a3a",
    trophies: "#eab308",
    desks: "#0284c7",
    lounge: "#16a34a",
  };
  const sharedHitMat = bag.mat(new THREE.MeshBasicMaterial({ visible: false }));
  const sharedRingGeo = bag.geo(new THREE.RingGeometry(0.92, 1.0, 40));

  for (const iz of layout.interactiveZones) {
    const center = floorGridTo3D(iz.centerX, iz.centerY);
    const sx = Math.max(0.95, iz.bounds.gw * 0.5 - 0.15);
    const sz = Math.max(0.75, iz.bounds.gh * 0.6 - 0.15);
    const sy = iz.action === "star_map" || iz.action === "trophies" ? 1.85 : iz.action === "board" ? 1.75 : 1.35;
    const zCol = zoneColorMap[iz.action] || tc.accent || "#2c62e8";

    const hitMesh = new THREE.Mesh(GEO.unitBox, sharedHitMat);
    hitMesh.position.set(center.x, sy * 0.5, center.z);
    hitMesh.scale.set(sx, sy, sz);
    hitMesh.userData = { pickType: "zone", pickId: iz.id, zoneObj: iz, color: zCol };
    freezeStatic(hitMesh);
    root.add(hitMesh);
    interactivePickables.push(hitMesh);

    const ringMat = bag.mat(new THREE.MeshBasicMaterial({
      color: zCol,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }));
    const ring = new THREE.Mesh(sharedRingGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.scale.set(Math.min(2.5, sx * 0.48), Math.min(1.8, sz * 0.48), 1);
    ring.position.set(center.x, 0.032, center.z);
    ring.visible = false;
    freezeStatic(ring);
    root.add(ring);
    zoneHighlights.set(iz.id, { ring, mat: ringMat, targetOpacity: 0 });
  }

  return {
    root,
    bag,
    MAT,
    practicalLights,
    workstations,
    dynChairs,
    monitorAtlas,
    monitorScreenMat,
    interactivePickables,
    zoneHighlights,
    sunBeamMats,
    sunBeamInst,
    exteriorRefs,
    holoRefs,
    espressoSteamOrigin,
    trophyAnchors,
    batchedDrawCalls,
  };
}

// ============================================================================
// 11. Main Production 3D Engine Factory (`createOfficeEngine3D`)
// ============================================================================

/**
 * Create the Production Real-Time 3D Modern Office Engine (`style: "3d"`).
 * Implements 100% of `OfficeEngineAPI` from `shared/office-layout.ts`.
 *
 * @param {HTMLElement} container - DOM container element that hosts the WebGL canvas + frosted overlay.
 * @param {import("../../shared/office-layout").OfficeEngineOptions} [options={}]
 */
export function createOfficeEngine3D(container, options = {}) {
  if (!container || typeof container.appendChild !== "function") {
    throw new Error("createOfficeEngine3D requires a valid DOM container element");
  }
  const host = container.tagName === "CANVAS" && container.parentElement ? container.parentElement : container;
  ensureOverlayStyles();

  // Ensure host provides a positioning context for the absolute frosted overlay
  const prevPositionStyle = host.style.position;
  let patchedHostPosition = false;
  if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
    const compPos = window.getComputedStyle(host).position;
    if (!compPos || compPos === "static") {
      host.style.position = "relative";
      patchedHostPosition = true;
    }
  } else if (!host.style.position) {
    host.style.position = "relative";
    patchedHostPosition = true;
  }

  // Resolve injected or default helpers
  const resolveTownAvatar = typeof options.resolveTownAvatar === "function" ? options.resolveTownAvatar : defaultResolveTownAvatar;
  const pickResidentLine = typeof options.pickResidentLine === "function" ? options.pickResidentLine : defaultPickResidentLine;
  const residentDefs = Array.isArray(options.residents) && options.residents.length ? options.residents : TOWN_RESIDENTS;

  // Initial layout
  let currentLayout =
    options.layout ||
    generateOfficeLayout(
      options.groupId || "default-group",
      options.layoutSeed ?? 0,
      options.citizenCount ?? 4,
    );
  let hasExternalLayout = Boolean(options.layout);
  let currentLayoutSig = layoutSignature(currentLayout);

  let callbacks = options.callbacks || {};
  let stripMode = Boolean(options.stripMode);
  let residentMode = normalizeResidentMode(options.residentMode, options.showResidents);
  let showResidents = residentMode !== "off";

  // Persistent GPU bag for engine-lifetime shared resources (sky, particles, char pool, shared textures)
  const persistentBag = createDisposableBag();

  // --- Renderer, Scene, PMREM Studio Environment, Camera & OrbitControls ---
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.style.display = "block";
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.outline = "none";
  renderer.domElement.style.touchAction = "none";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.52;
  roomEnv.dispose();
  pmremGenerator.dispose();

  const camera = new THREE.PerspectiveCamera(31, 16 / 9, 0.25, 220);
  camera.position.set(16.2, 15.8, 18.8);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.068;
  controls.target.set(0, 0.72, 0);
  controls.minPolarAngle = 0.34;
  controls.maxPolarAngle = 1.18;
  controls.minAzimuthAngle = -0.18;
  controls.maxAzimuthAngle = Math.PI * 0.56;
  controls.minDistance = 8.0;
  controls.maxDistance = 38.0;
  controls.panSpeed = 0.72;
  controls.rotateSpeed = 0.68;
  controls.update();

  // --- Studio Gradient Sky Dome Shader ---
  const skyUniforms = {
    uTopColor: { value: new THREE.Color("#c4d8ee") },
    uMidColor: { value: new THREE.Color("#ece6dc") },
    uBottomColor: { value: new THREE.Color("#dfd4c6") },
    uGlowColor: { value: new THREE.Color("#fff2d8") },
    uGlowDir: { value: new THREE.Vector3(-0.65, 0.42, -0.45).normalize() },
    uGlowStrength: { value: 0.36 },
    uStarAlpha: { value: 0.0 },
    uTime: { value: 0.0 },
  };
  const skyDome = freezeStatic(new THREE.Mesh(
    persistentBag.geo(new THREE.SphereGeometry(120, 32, 20)),
    persistentBag.mat(new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uBottomColor;
        uniform vec3 uGlowColor;
        uniform vec3 uGlowDir;
        uniform float uGlowStrength;
        uniform float uStarAlpha;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(uBottomColor, uMidColor, smoothstep(0.18, 0.52, h));
          col = mix(col, uTopColor, smoothstep(0.50, 0.90, h));
          float sunDot = max(dot(d, normalize(uGlowDir)), 0.0);
          col += uGlowColor * pow(sunDot, 5.0) * uGlowStrength;
          if (uStarAlpha > 0.01 && d.y > 0.04) {
            vec2 uv = d.xz / (d.y + 0.35) * 34.0;
            vec2 cell = floor(uv);
            vec2 f = fract(uv) - 0.5;
            float rnd = hash(cell);
            if (rnd > 0.962) {
              float dist = length(f);
              float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + rnd * 50.0);
              float star = smoothstep(0.13, 0.0, dist) * twinkle * uStarAlpha * smoothstep(0.04, 0.25, d.y);
              col += vec3(0.86, 0.92, 1.0) * star;
            }
          }
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })),
  ));
  scene.add(skyDome);

  // --- SINGLE Shadow-Casting Directional Sun (1024×1024 Tight Frustum) + Ambient Fill ---
  const sunLight = new THREE.DirectionalLight("#fff5e4", 2.52);
  sunLight.position.set(-14, 16, -6);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(1024, 1024);
  sunLight.shadow.camera.left = -11.5;
  sunLight.shadow.camera.right = 11.5;
  sunLight.shadow.camera.top = 8.5;
  sunLight.shadow.camera.bottom = -8.5;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 42;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.032;
  scene.add(sunLight);

  const hemiLight = new THREE.HemisphereLight("#dceaff", "#e6d2b6", 0.94);
  scene.add(hemiLight);

  const fillLight = new THREE.DirectionalLight("#d9e6ff", 0.44);
  fillLight.position.set(12, 10, 14);
  scene.add(fillLight);

  const stormFog = new THREE.FogExp2("#7b7d94", 0.0);

  // --- Shared Persistent Textures & Character Pool ---
  const contactShadowTex = persistentBag.tex(makeContactShadowTexture());
  const warmGlowTex = persistentBag.tex(makeRadialGlowTexture(255, 200, 118));
  const steamTex = persistentBag.tex(makeRadialGlowTexture(255, 252, 246));
  const sunbeamTex = persistentBag.tex(makeSunbeamTexture());
  const rainbowTex = persistentBag.tex(makeRainbowArcTexture());
  const mistVeilTex = persistentBag.tex(makeMistVeilTexture());
  const cloudShadowTex = persistentBag.tex(makeCloudShadowTexture());
  const wallClock = createWallClockCanvas();
  persistentBag.tex(wallClock.tex);
  const whiteboardCanvas = createStarWhiteboardCanvas(currentLayout.theme.colors.accent);
  persistentBag.tex(whiteboardCanvas.tex);
  const charPool = createSharedCharacterPool(persistentBag, contactShadowTex);

  // --- Scene Root Groups ---
  const roomHostGroup = new THREE.Group();
  const trophiesGroup = new THREE.Group();
  const actorsGroup = new THREE.Group();
  const effectsGroup = new THREE.Group();
  scene.add(roomHostGroup);
  scene.add(trophiesGroup);
  scene.add(actorsGroup);
  scene.add(effectsGroup);

  // --- Frosted-Glass Projected Overlay DOM Layer ---
  const overlayEl = document.createElement("div");
  overlayEl.className = "vega-o3d-overlay";
  overlayEl.setAttribute("data-tone", isInkDarkTheme() ? "dark" : "light");
  host.appendChild(overlayEl);

  const hoverEl = document.createElement("div");
  hoverEl.className = "vega-o3d-hover";
  hoverEl.innerHTML = `<span class="vega-o3d-dot"></span><span class="vega-o3d-hover-title"></span><span class="vega-o3d-hover-sub"></span>`;
  const hoverDotEl = hoverEl.children[0];
  const hoverTitleEl = hoverEl.children[1];
  const hoverSubEl = hoverEl.children[2];
  overlayEl.appendChild(hoverEl);

  // Shared InstancedMesh for ALL colleague & resident soft floor contact shadows (1 draw call for up to 28 actors!)
  const MAX_ACTOR_SHADOWS = 28;
  const actorShadowInst = new THREE.InstancedMesh(charPool.shadowGeo, charPool.shadowMat, MAX_ACTOR_SHADOWS);
  actorShadowInst.frustumCulled = false;
  actorShadowInst.visible = false;
  actorShadowInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  actorsGroup.add(actorShadowInst);
  const _shadowQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

  // --- Fixed-Capacity Zero-GC InstancedMesh Particle Pools (Only 3 Draw Calls Total!) ---
  const MAX_STEAM = 44;
  const steamData = new Float32Array(MAX_STEAM * 8); // x,y,z, vx,vy,vz, age, maxAge
  const steamMesh = new THREE.InstancedMesh(
    persistentBag.geo(new THREE.PlaneGeometry(1, 1)),
    persistentBag.mat(new THREE.MeshBasicMaterial({
      map: steamTex,
      color: "#fff8ef",
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      side: THREE.DoubleSide,
    })),
    MAX_STEAM,
  );
  steamMesh.frustumCulled = false;
  steamMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  effectsGroup.add(steamMesh);
  let steamCursor = 0;

  const MAX_WEATHER = 192;
  const WEATHER_STRIDE = 9; // x,y,z, vx,vy,vz, age, maxAge, kind (0=rain,1=mote,2=wind,3=leaf,4=snow,5=sakura,6=mist)
  const weatherData = new Float32Array(MAX_WEATHER * WEATHER_STRIDE);
  const weatherMat = persistentBag.mat(new THREE.MeshBasicMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  }));
  const weatherMesh = new THREE.InstancedMesh(
    persistentBag.geo(new THREE.BoxGeometry(1, 1, 1)),
    weatherMat,
    MAX_WEATHER,
  );
  weatherMesh.frustumCulled = false;
  weatherMesh.visible = false;
  weatherMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  effectsGroup.add(weatherMesh);
  let weatherCursor = 0;

  // Persistent pre-baked exterior atmosphere planes (auto-culled when opacity <= 0.005 -> 0 draw calls!)
  const rainbowMat = persistentBag.mat(new THREE.MeshBasicMaterial({
    map: rainbowTex,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  }));
  const rainbowMesh = new THREE.Mesh(persistentBag.geo(new THREE.PlaneGeometry(34, 15.5)), rainbowMat);
  rainbowMesh.position.set(-8.5, 5.2, -25.5);
  rainbowMesh.rotation.y = 0.42;
  rainbowMesh.visible = false;
  freezeStatic(rainbowMesh);
  effectsGroup.add(rainbowMesh);

  const mistMatN = persistentBag.mat(new THREE.MeshBasicMaterial({
    map: mistVeilTex,
    color: "#e6f0f4",
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));
  const mistPlaneN = new THREE.Mesh(persistentBag.geo(new THREE.PlaneGeometry(30, 5.4)), mistMatN);
  mistPlaneN.position.set(-1.5, 2.25, -7.8);
  mistPlaneN.visible = false;
  effectsGroup.add(mistPlaneN);

  const mistMatW = persistentBag.mat(new THREE.MeshBasicMaterial({
    map: mistVeilTex,
    color: "#e6f0f4",
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  }));
  const mistPlaneW = new THREE.Mesh(persistentBag.geo(new THREE.PlaneGeometry(24, 5.0)), mistMatW);
  mistPlaneW.position.set(-11.2, 2.1, -1.0);
  mistPlaneW.rotation.y = Math.PI * 0.5;
  mistPlaneW.visible = false;
  effectsGroup.add(mistPlaneW);

  // Subtle moving floor cloud-shadow band (visible ONLY during `partly_cloudy`)
  const cloudShadowMat = persistentBag.mat(new THREE.MeshBasicMaterial({
    map: cloudShadowTex,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  }));
  const cloudShadowMesh = new THREE.Mesh(persistentBag.geo(new THREE.PlaneGeometry(14, 11)), cloudShadowMat);
  cloudShadowMesh.rotation.x = -Math.PI * 0.5;
  cloudShadowMesh.rotation.z = -0.28;
  cloudShadowMesh.position.set(0, 0.018, 0);
  cloudShadowMesh.visible = false;
  effectsGroup.add(cloudShadowMesh);

  const MAX_BURST = 220;
  const burstData = new Float32Array(MAX_BURST * 10); // x,y,z, vx,vy,vz, age, maxAge, rot, kind(0=confetti,1=spark)
  const burstMesh = new THREE.InstancedMesh(
    persistentBag.geo(new THREE.BoxGeometry(0.11, 0.06, 0.025)),
    persistentBag.mat(new THREE.MeshBasicMaterial({ color: "#ffffff" })),
    MAX_BURST,
  );
  burstMesh.frustumCulled = false;
  burstMesh.visible = false;
  burstMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  effectsGroup.add(burstMesh);
  let burstCursor = 0;

  // --- 3D Drag-Assign Floor Guide (Dashed Glowing Arc + Target Ring) ---
  const DRAG_ARC_PTS = 24;
  const dragLinePos = new Float32Array(DRAG_ARC_PTS * 3);
  const dragLineGeo = persistentBag.geo(new THREE.BufferGeometry());
  dragLineGeo.setAttribute("position", new THREE.BufferAttribute(dragLinePos, 3));
  const dragLineMat = persistentBag.mat(new THREE.LineBasicMaterial({ color: "#3b82f6", transparent: true, opacity: 0.88 }));
  const dragLine = new THREE.Line(dragLineGeo, dragLineMat);
  dragLine.visible = false;
  dragLine.frustumCulled = false;
  effectsGroup.add(dragLine);

  const dragRing = new THREE.Mesh(
    persistentBag.geo(new THREE.RingGeometry(0.28, 0.42, 24)),
    persistentBag.mat(new THREE.MeshBasicMaterial({ color: "#3b82f6", transparent: true, opacity: 0.72, side: THREE.DoubleSide, depthWrite: false })),
  );
  dragRing.rotation.x = -Math.PI / 2;
  dragRing.position.y = 0.036;
  dragRing.visible = false;
  effectsGroup.add(dragRing);

  // --- Pre-Allocated Zero-GC Scratch Objects ---
  const _m4 = new THREE.Matrix4();
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _scale = new THREE.Vector3();
  const _euler = new THREE.Euler();
  const _col = new THREE.Color();
  const _zeroScale = new THREE.Vector3(0, 0, 0);
  const _zeroMat = new THREE.Matrix4().compose(new THREE.Vector3(0, -99, 0), new THREE.Quaternion(), _zeroScale);
  const _projVec = new THREE.Vector3();
  const _worldTmp = new THREE.Vector3();
  const _frustum = new THREE.Frustum();
  const _projScreenMat = new THREE.Matrix4();
  const _raycaster = new THREE.Raycaster();
  const _pointerNdc = new THREE.Vector2(-9, -9);
  const _floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const _floorHit = new THREE.Vector3();
  const _bubbleAnchors = [];
  const _bubbleAnchorPool = [];
  const _actorHitScratch = [];
  const _swayEuler = new THREE.Euler(0, 0, 0, "YXZ");

  for (let i = 0; i < MAX_STEAM; i++) steamMesh.setMatrixAt(i, _zeroMat);
  steamMesh.instanceMatrix.needsUpdate = true;
  for (let i = 0; i < MAX_WEATHER; i++) {
    weatherMesh.setMatrixAt(i, _zeroMat);
    weatherMesh.setColorAt(i, _col.set("#ffffff"));
  }
  weatherMesh.instanceMatrix.needsUpdate = true;
  if (weatherMesh.instanceColor) weatherMesh.instanceColor.needsUpdate = true;
  for (let i = 0; i < MAX_BURST; i++) {
    burstMesh.setMatrixAt(i, _zeroMat);
    burstMesh.setColorAt(i, _col.set(CONFETTI_HEX[i % CONFETTI_HEX.length]));
  }
  burstMesh.instanceMatrix.needsUpdate = true;
  if (burstMesh.instanceColor) burstMesh.instanceColor.needsUpdate = true;

  // --- World Simulation & Runtime State ---
  const townState = {
    groupId: currentLayout.groupId || "",
    groupName: "现代工作室",
    townHour: 10.5,
    townDay: 1,
    dayPhase: "day",
    dayCycleMs: DAY_CYCLE_DEFAULT_MS,
    weather: "sparkle_sun",
    vividness: "vivid",
    activeEvent: null,
    unreadChronicle: false,
    lastClockTickMs: 0,
  };

  let pathfinder = createTownPathfinder(currentLayout);
  let anchors = createAnchorReservationRegistry(currentLayout, pathfinder);
  let room = null;
  let trophyBag = createDisposableBag();
  let trophyPickables = [];

  const actors = new Map(); // id -> ActorRuntime
  const bubblesByActor = new Map(); // actorId -> BubbleRuntime
  const activeScripts = [];
  const pinnedIds = new Set();
  let trophies = [];
  let selectedNpcId = null;
  let focusedNpcId = null;
  let hoveredPick = null;
  let lastHoverKey = "";
  let pointerDownPos = { x: 0, y: 0, active: false };
  let dragAssignGuide = null;

  // Cached layout/DOM/raycast state to eliminate per-frame layout reads & redundant raycasts
  let cachedDarkUi = isInkDarkTheme();
  let cachedCanvasRect = null;
  let canvasRectDirty = true;
  let controlsMoving = false;
  let lastRaycastAt = 0;
  let lastPointerClientX = NaN;
  let lastPointerClientY = NaN;
  let hoverThrottleTimer = 0;
  let pendingHoverX = NaN;
  let pendingHoverY = NaN;
  let lastHoverElX = NaN;
  let lastHoverElY = NaN;
  let lastHoverVisible = false;
  let lastCursor = "";
  let plantsNeedSwayReset = false;
  let lastDeskBulbHash = -1;
  let lastDeskConeOp = -1;
  let lastDeskPoolOp = -1;
  let prevWeatherId = townState.weather;
  let lastWeatherOpacity = 0;

  let viewportW = 1;
  let viewportH = 1;
  let rafId = 0;
  let running = false;
  let paused = false;
  let destroyed = false;
  let reducedMotion = prefersReducedMotion();
  let lastFrameMs = 0;
  let elapsedSec = 0;
  let viewportDebounceTimer = 0;
  let lastViewportSummaryKey = "";
  let camTween = null;
  let holoHoverBoost = 0;
  let espressoBrewBoost = 0;
  let fireworksUntil = 0;
  let nextFireworkAt = 0;
  let lightningFlash = 0;
  let nextLightningAt = 0;
  let steamSpawnAccum = 0;
  let monitorAccum = 0;
  let monitorRoundRobinIdx = 0;
  let clockAccum = 0;

  // Lighting interpolation state (zero allocations in RAF!)
  const makeLightStruct = () => ({
    skyTop: new THREE.Color("#c4d8ee"),
    skyMid: new THREE.Color("#ece6dc"),
    skyBot: new THREE.Color("#dfd4c6"),
    skyGlow: new THREE.Color("#fff2d8"),
    sunColor: new THREE.Color("#fff5e4"),
    hemiSky: new THREE.Color("#dceaff"),
    hemiGround: new THREE.Color("#e6d2b6"),
    fillColor: new THREE.Color("#d9e6ff"),
    beamColor: new THREE.Color("#fff5dc"),
    skylineColor: new THREE.Color("#ced9e4"),
    sunPos: new THREE.Vector3(-14, 16, -6),
    glowStr: 0.36,
    starAlpha: 0.0,
    sunInt: 2.52,
    hemiInt: 0.94,
    fillInt: 0.44,
    envInt: 0.54,
    exposure: 1.06,
    beamOp: 0.30,
    skylineOp: 0.24,
    skylineWinEmissive: 0.0,
    pendantInt: 0.08,
    pendantGlow: 0.16,
    pendantHalo: 0.0,
    deskLampActive: 0.12,
    deskLampIdle: 0.0,
    deskConeOp: 0.0,
    deskPoolOp: 0.0,
    confInt: 0.10,
    floorLampInt: 0.08,
    floorHalo: 0.0,
    signEmissive: 0.20,
    wbEmissive: 0.08,
  });
  const curLight = makeLightStruct();
  const tgtLight = makeLightStruct();

  // ============================================================================
  // Camera Presets & Smooth Fly-To
  // ============================================================================

  function computePresetPose(presetId) {
    const key = presetId === "pantry" ? "coffee" : presetId;
    if (key === "overview" || !currentLayout.cameraPresets?.[key]) {
      if (stripMode) {
        return {
          pos: new THREE.Vector3(0.0, 12.2, 18.8),
          target: new THREE.Vector3(0.0, 0.7, 0.2),
        };
      }
      return {
        pos: new THREE.Vector3(15.8, 15.6, 18.4),
        target: new THREE.Vector3(0.0, 0.72, 0.0),
      };
    }
    const preset = currentLayout.cameraPresets[key];
    const c3 = floorGridTo3D(preset.gx, preset.gy);
    const zoom = clamp(preset.zoom || 1.5, 1.0, 2.2);
    const distScale = 1.0 / zoom;
    return {
      pos: new THREE.Vector3(c3.x + 10.6 * distScale, 10.4 * distScale, c3.z + 11.4 * distScale),
      target: new THREE.Vector3(c3.x, 0.92, c3.z),
    };
  }

  function flyCameraTo(pos, target, duration = 0.78) {
    if (reducedMotion || duration <= 0.02) {
      camTween = null;
      camera.position.copy(pos);
      controls.target.copy(target);
      controls.update();
      scheduleViewportSummary();
      return;
    }
    camTween = {
      startPos: camera.position.clone(),
      endPos: pos.clone(),
      startTarget: controls.target.clone(),
      endTarget: target.clone(),
      t: 0,
      duration,
    };
  }

  function onControlsStart() {
    camTween = null;
    controlsMoving = true;
    if (hoverThrottleTimer) {
      clearTimeout(hoverThrottleTimer);
      hoverThrottleTimer = 0;
    }
  }
  function onControlsEnd() {
    controlsMoving = false;
    scheduleViewportSummary();
  }
  function onWheelCancelTween() {
    camTween = null;
  }
  controls.addEventListener("start", onControlsStart);
  controls.addEventListener("end", onControlsEnd);

  // ============================================================================
  // Room Mount / Rebuild & Trophy Shelf Mount (Zero Memory Leaks!)
  // ============================================================================

  function rebuildTrophies() {
    while (trophiesGroup.children.length > 0) {
      trophiesGroup.remove(trophiesGroup.children[0]);
    }
    trophyBag.disposeAll();
    trophyBag = createDisposableBag();
    trophyPickables = [];

    if (!room || !room.trophyAnchors.length || !trophies.length) return;
    const anchorsList = room.trophyAnchors;
    const count = Math.min(anchorsList.length, trophies.length);
    for (let i = 0; i < count; i++) {
      const tr = trophies[i];
      const slotIdx = Number.isFinite(tr.slotIndex) ? ((tr.slotIndex % anchorsList.length) + anchorsList.length) % anchorsList.length : i;
      const anchor = anchorsList[slotIdx] || anchorsList[i];
      const built = createTrophyMesh(tr, trophyBag, room.MAT);
      built.group.position.copy(anchor.pos);
      freezeStatic(built.group);
      trophiesGroup.add(built.group);
      trophyPickables.push(built.hit);
    }
  }

  function refreshWhiteboardStars() {
    const stars = [];
    for (const a of actors.values()) {
      if (a.kind === "employee") stars.push({ name: a.name, hex: a.hex });
    }
    whiteboardCanvas.redraw(stars, `${townState.groupName || "现代工作室"} · 群星图`);
  }

  function mountRoom(nextLayout) {
    if (room) {
      roomHostGroup.remove(room.root);
      room.bag.disposeAll();
      room = null;
    }
    plantsNeedSwayReset = false;
    lastDeskBulbHash = -1;
    lastDeskConeOp = -1;
    lastDeskPoolOp = -1;
    room = buildOfficeRoom(nextLayout, {
      contactShadowTex,
      warmGlowTex,
      steamTex,
      sunbeamTex,
      wallClock,
      whiteboardCanvas,
    });
    roomHostGroup.add(room.root);
    rebuildTrophies();
    wallClock.update(townState.townHour);
    cachedDarkUi = isInkDarkTheme();
    sampleLightingTarget(townState.townHour, townState.weather, nextLayout.theme.colors, tgtLight, cachedDarkUi);
    applyLightingLerp(1.0);
  }

  function setLayout(nextLayout) {
    if (!nextLayout || destroyed) return;
    hasExternalLayout = true;
    const nextSig = layoutSignature(nextLayout);
    if (room && nextSig === currentLayoutSig) return;

    currentLayout = nextLayout;
    currentLayoutSig = nextSig;
    pathfinder = createTownPathfinder(currentLayout);
    anchors = createAnchorReservationRegistry(currentLayout, pathfinder);

    mountRoom(currentLayout);

    // Relocate all active actors smoothly onto valid slots in the new layout
    for (const actor of actors.values()) {
      const rec = anchors.reserve(actor.id, {
        zone: actor.zone,
        preferredSlotId: actor.slotId,
        activity: actor.activity,
        allowResidentSlot: actor.kind === "resident",
      });
      actor.zone = rec.zone;
      actor.slotId = rec.slotId;
      actor.reservation = rec;
      actor.wx = rec.x;
      actor.wy = rec.y;
      actor.path.length = 0;
      actor.pathIdx = 0;
      actor.moving = false;
      actor.running = false;
      actor.dir = rec.facing || actor.dir;
      actor.yaw = facingToYaw(actor.dir);
      const p3 = worldPxTo3D(actor.wx, actor.wy, currentLayout.tileSize);
      actor.rig.root.position.set(p3.x, 0, p3.z);
      actor.rig.root.rotation.y = actor.yaw;
      syncActorDeskOccupancy(actor);
    }
    refreshWhiteboardStars();
    scheduleViewportSummary();
  }

  // ============================================================================
  // Actor Management, Desk Occupancy & Smart Auto-Residents
  // ============================================================================

  function createActorOverlayDom(actor) {
    const bubbleEl = document.createElement("div");
    bubbleEl.className = "vega-o3d-bubble";
    bubbleEl.style.visibility = "hidden";
    bubbleEl.style.opacity = "0";
    overlayEl.appendChild(bubbleEl);

    const badgeEl = document.createElement("div");
    badgeEl.className = "vega-o3d-badge";
    badgeEl.style.display = "none";
    badgeEl.addEventListener("click", (e) => {
      e.stopPropagation();
      if (actor.urgent) {
        flyToNpc(actor.id);
        callbacks.onClickAlertPointer?.({ id: actor.id, name: actor.name });
      } else {
        selectedNpcId = actor.id;
        callbacks.onSelectNpc?.({ id: actor.id, name: actor.name, zone: actor.zone, activity: actor.activity });
      }
    });
    overlayEl.appendChild(badgeEl);

    const edgeEl = document.createElement("button");
    edgeEl.type = "button";
    edgeEl.className = "vega-o3d-edge-arrow";
    edgeEl.style.display = "none";
    edgeEl.addEventListener("click", (e) => {
      e.stopPropagation();
      flyToNpc(actor.id);
      callbacks.onClickAlertPointer?.({ id: actor.id, name: actor.name });
    });
    overlayEl.appendChild(edgeEl);

    return {
      bubbleEl,
      badgeEl,
      edgeEl,
      bubbleVisible: false,
      bubbleX: NaN,
      bubbleY: NaN,
      badgeVisible: false,
      badgeX: NaN,
      badgeY: NaN,
      edgeVisible: false,
      edgeX: NaN,
      edgeY: NaN,
      edgeDeg: NaN,
    };
  }

  function removeActor(id) {
    const actor = actors.get(id);
    if (!actor) return;
    releaseActorDesk(actor);
    anchors.release(id);
    bubblesByActor.delete(id);
    if (actor.rig) {
      actorsGroup.remove(actor.rig.root);
    }
    if (actor.bag) actor.bag.disposeAll();
    if (actor.dom) {
      actor.dom.bubbleEl.remove();
      actor.dom.badgeEl.remove();
      actor.dom.edgeEl.remove();
    }
    actors.delete(id);
  }

  function releaseActorDesk(actor) {
    if (!room || !actor) return;
    for (const ws of room.workstations.values()) {
      if (ws.occupant === actor.id) {
        ws.occupant = null;
        ws.lamp.occupied = false;
        if (ws.chair) {
          ws.chair.targetOffsetYaw = 0;
          ws.chair.dirty = true;
        }
      }
    }
  }

  function syncActorDeskOccupancy(actor) {
    if (!room || !actor) return;
    releaseActorDesk(actor);
    if (actor.moving) return;
    for (const ws of room.workstations.values()) {
      if (ws.slotId === actor.slotId && (actor.activity === "work_desk" || actor.zone === "workshop")) {
        ws.occupant = actor.id;
        ws.lamp.occupied = true;
        if (ws.chair) {
          ws.chair.curOffsetYaw = 0.42;
          ws.chair.targetOffsetYaw = 0;
          ws.chair.dirty = true;
        }
        break;
      }
    }
  }

  function resolveAvatarInfo(avatar, id, customDef = null) {
    const info = resolveTownAvatar ? resolveTownAvatar(avatar, id) : null;
    if (info) {
      return {
        roleId: info.role || customDef?.role || "coder",
        hex: info.hex || customDef?.hex || "#3878fb",
        spriteObj: info.sprite || customDef || null,
      };
    }
    return {
      roleId: customDef?.role || "coder",
      hex: customDef?.hex || "#3878fb",
      spriteObj: customDef || null,
    };
  }

  function createOrUpdateActor(id, data, kind = "employee", nowMs = performance.now()) {
    let actor = actors.get(id);
    const isNew = !actor;
    const av = resolveAvatarInfo(data.avatar, id, kind === "resident" ? data : null);

    if (!actor) {
      const seed = hashStr(id);
      const startZone = data.zone || data.homeZone || "plaza";
      const rec = anchors.reserve(id, {
        zone: startZone,
        preferredSlotId: data.slotId || data.homeSlotId || null,
        activity: data.activity || data.defaultActivity || "idle",
        allowResidentSlot: kind === "resident",
      });

      const actorBag = createDisposableBag();
      const draft = {
        id,
        kind,
        name: data.name || id,
        title: data.title || "",
        avatar: data.avatar || "",
        ownerId: data.ownerId || "",
        mine: Boolean(data.mine),
        roleId: av.roleId,
        hex: av.hex,
        spriteObj: av.spriteObj,
        heldProp: data.heldProp || null,
        residentDef: kind === "resident" ? data : null,
        seed,
        animPhase: (seed % 1000) * 0.017,
        blinkPhase: (seed % 317) * 0.02,
        zone: rec.zone,
        slotId: rec.slotId,
        reservation: rec,
        activity: data.activity || data.defaultActivity || "idle",
        priority: data.priority || "autonomous",
        stateVersion: Number(data.stateVersion) || 0,
        sleeping: Boolean(data.sleeping),
        moodWeather: data.moodWeather || "sun",
        task: data.task || null,
        reverseQuest: data.reverseQuest || null,
        companionId: data.companionId || null,
        urgent: isRealTaskUrgent(data),
        wx: rec.x,
        wy: rec.y,
        dir: rec.facing || data.idleFacing || "down",
        yaw: facingToYaw(rec.facing || data.idleFacing || "down"),
        path: [],
        pathIdx: 0,
        moving: false,
        running: false,
        yieldUntilMs: 0,
        nextResidentActionAt: nowMs + 6000 + (seed % 7000),
        nextResidentBubbleAt: nowMs + 8500 + (seed % 9000),
        patrolIdx: 0,
        bag: actorBag,
        rig: null,
        dom: null,
      };
      draft.rig = createColleagueRig(draft, charPool, actorBag);
      draft.dom = createActorOverlayDom(draft);
      const p3 = worldPxTo3D(draft.wx, draft.wy, currentLayout.tileSize);
      draft.rig.root.position.set(p3.x, 0, p3.z);
      draft.rig.root.rotation.y = draft.yaw;
      actorsGroup.add(draft.rig.root);
      actors.set(id, draft);
      syncActorDeskOccupancy(draft);
      return draft;
    }

    actor.name = data.name || actor.name;
    actor.title = data.title ?? actor.title;
    if (data.avatar && data.avatar !== actor.avatar) {
      actor.avatar = data.avatar;
      const nextAv = resolveAvatarInfo(data.avatar, id, actor.residentDef);
      const changedLook = nextAv.roleId !== actor.roleId || nextAv.hex !== actor.hex;
      actor.roleId = nextAv.roleId;
      actor.hex = nextAv.hex;
      actor.spriteObj = nextAv.spriteObj;
      if (changedLook) {
        const curPos = actor.rig.root.position.clone();
        actorsGroup.remove(actor.rig.root);
        actor.bag.disposeAll();
        actor.bag = createDisposableBag();
        actor.rig = createColleagueRig(actor, charPool, actor.bag);
        actor.rig.root.position.copy(curPos);
        actor.rig.root.rotation.y = actor.yaw;
        actorsGroup.add(actor.rig.root);
      }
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
        (nextActivity !== actor.activity && (nextActivity === "alert_help" || nextActivity === "carry_depart")));

    actor.activity = nextActivity;
    if (needsMove) {
      commandActorToZone(actor, nextZone, {
        preferredSlotId: nextSlotId,
        activity: nextActivity,
        run: actor.urgent || nextActivity === "carry_depart" || nextActivity === "alert_help",
      });
    } else {
      syncActorDeskOccupancy(actor);
    }
    return actor;
  }

  function commandActorToZone(actor, zone, opts = {}) {
    if (!actor) return;
    releaseActorDesk(actor);
    const curTile = pathfinder.worldToTile(actor.wx, actor.wy);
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

    const dist = Math.hypot(rec.x - actor.wx, rec.y - actor.wy);
    if (dist < 2.5) {
      actor.wx = rec.x;
      actor.wy = rec.y;
      actor.path.length = 0;
      actor.pathIdx = 0;
      actor.moving = false;
      actor.dir = rec.facing || actor.dir;
      syncActorDeskOccupancy(actor);
      return;
    }
    pathfinder.findPath(curTile.tx, curTile.ty, rec.tx, rec.ty, { simplify: true, out: actor.path });
    actor.pathIdx = 0;
    actor.moving = actor.path.length > 0;
    if (!actor.moving) syncActorDeskOccupancy(actor);
  }

  function commandActorToReservation(actor, rec, run = false) {
    if (!actor || !rec) return;
    releaseActorDesk(actor);
    actor.zone = rec.zone;
    actor.slotId = rec.slotId;
    actor.reservation = rec;
    actor.running = run;
    const curTile = pathfinder.worldToTile(actor.wx, actor.wy);
    pathfinder.findPath(curTile.tx, curTile.ty, rec.tx, rec.ty, { simplify: true, out: actor.path });
    actor.pathIdx = 0;
    actor.moving = actor.path.length > 0;
    if (!actor.moving) syncActorDeskOccupancy(actor);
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
    // Smart Auto-Residents: <3 real citizens -> show all 3 residents; >=3 -> only Barista tending espresso bar
    if (realCitizenCount < 3) return true;
    return def.id === "resident:tavern_keeper";
  }

  function syncResidents(nowMs = performance.now()) {
    const realCitizenCount = countRealCitizens();
    for (const def of residentDefs) {
      if (shouldShowResidentDef(def, realCitizenCount)) {
        const anchor = currentLayout.residentAnchors?.find((r) => r.residentId === def.id);
        const modernMeta = MODERN_RESIDENT_META[def.id];
        createOrUpdateActor(def.id, {
          ...def,
          name: def.name || modernMeta?.name || def.id,
          title: def.title || modernMeta?.title || "工作室驻场",
          zone: anchor?.zone || def.homeZone,
          slotId: anchor?.slotId || def.homeSlotId,
          activity: def.defaultActivity || "idle",
        }, "resident", nowMs);
      } else if (actors.has(def.id)) {
        removeActor(def.id);
      }
    }
  }

  // ============================================================================
  // Bubbles, Encounters, Board Reactions, Snapshot & SSE Events
  // ============================================================================

  function pushBubble(bubble, nowMs = performance.now()) {
    if (!bubble || !bubble.actorId) return;
    const actor = actors.get(bubble.actorId);
    if (!actor) return;
    if (Number.isFinite(bubble.stateVersion) && bubble.stateVersion < actor.stateVersion) return;
    const duration = clamp(Number(bubble.durationMs) || 4600, 1200, 14000);
    const style = bubble.style || (bubble.text ? "speech" : "emote");
    const text = bubble.text ? String(bubble.text).trim() : "";
    const emote = bubble.emote || null;
    const contentKey = `${style}|${emote || ""}|${actor.name}|${text}`;

    const prev = bubblesByActor.get(bubble.actorId);
    const el = actor.dom.bubbleEl;
    if (prev && prev.contentKey === contentKey) {
      prev.expiresAt = nowMs + duration;
      prev.priority = bubble.priority ?? prev.priority;
      if (el.style.opacity !== "1") el.style.opacity = "1";
      return;
    }

    const entry = {
      id: bubble.id || `b:${bubble.actorId}:${nowMs}`,
      actorId: bubble.actorId,
      contentKey,
      style,
      text,
      emote,
      createdAt: nowMs,
      expiresAt: nowMs + duration,
      priority: bubble.priority ?? (style === "shout" ? 3 : style === "speech" ? 2 : 1),
      cachedW: 0,
      cachedH: 0,
      sizeDirty: true,
    };
    bubblesByActor.set(bubble.actorId, entry);

    // Update bubble DOM cleanly once when content changes (zero innerHTML churn per frame!)
    el.className = `vega-o3d-bubble style-${style}`;
    el.textContent = "";
    const em = emote ? EMOTE_META[emote] : null;
    if (style === "emote" && !text) {
      const span = document.createElement("span");
      span.className = "vega-o3d-emote-glyph";
      span.style.color = em?.color || actor.hex;
      span.textContent = em?.glyph || "✦";
      el.appendChild(span);
    } else {
      const head = document.createElement("div");
      head.className = "vega-o3d-bubble-head";
      const dot = document.createElement("span");
      dot.className = "vega-o3d-dot";
      dot.style.background = actor.hex;
      const nameSpan = document.createElement("span");
      nameSpan.textContent = actor.name;
      head.appendChild(dot);
      head.appendChild(nameSpan);
      if (em) {
        const emSpan = document.createElement("span");
        emSpan.style.color = em.color;
        emSpan.style.marginLeft = "auto";
        emSpan.textContent = em.glyph;
        head.appendChild(emSpan);
      }
      const body = document.createElement("div");
      body.className = "vega-o3d-bubble-text";
      body.textContent = text || em?.glyph || "…";
      el.appendChild(head);
      el.appendChild(body);
    }
    el.style.opacity = "1";
    // Reset cached screen transform so newly shown bubble snaps cleanly on next frame
    actor.dom.bubbleX = NaN;
    actor.dom.bubbleY = NaN;
  }

  function playEncounterScript(script) {
    if (!script || !Array.isArray(script.lines) || !script.lines.length) return;
    const nowMs = performance.now();
    const participants = (script.participantIds || []).filter((id) => actors.has(id));
    if (!participants.length) return;

    const versions = script.stateVersions || {};
    for (const pid of participants) {
      const a = actors.get(pid);
      if (!a || a.activity === "talking_to_player" || a.sleeping || a.urgent) return;
      if (Number.isFinite(versions[pid]) && versions[pid] < a.stateVersion) return;
    }

    if (script.zone === "tavern") espressoBrewBoost = Math.max(espressoBrewBoost, 6.0);
    if (participants.length >= 2) {
      const a0 = actors.get(participants[0]);
      const a1 = actors.get(participants[1]);
      const [rec0, rec1] = anchors.reservePair(a0.id, a1.id, script.zone || a0.zone || "plaza");
      a0.activity = "chat_pair";
      a1.activity = "chat_pair";
      a0.companionId = a1.id;
      a1.companionId = a0.id;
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
    const nowMs = performance.now();
    const phase = reactions.phase || "gather";
    const timers = [];

    for (const item of reactions.items) {
      const actor = actors.get(item.employeeId);
      if (!actor || actor.sleeping || actor.activity === "talking_to_player") continue;
      if (Number.isFinite(item.stateVersion) && item.stateVersion < actor.stateVersion) continue;

      if (phase === "gather") {
        actor.activity = "inspect_board";
        commandActorToZone(actor, "guild_board", { activity: "inspect_board", run: false });
        pushBubble({
          actorId: actor.id,
          style: "emote",
          emote: item.emote || "idea",
          durationMs: 2800,
          priority: 4,
        }, nowMs);
      } else {
        const delay = Math.max(0, Number(item.delayMs) || 0);
        const tid = setTimeout(() => {
          if (destroyed) return;
          const a = actors.get(item.employeeId);
          if (!a || a.sleeping) return;
          if (item.picked) {
            a.activity = "carry_depart";
            commandActorToZone(a, item.zone || "workshop", { activity: "work_desk", run: true });
            triggerConfetti3D(a.rig.root.position.x, 1.5, a.rig.root.position.z, 20);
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

  function maybeAutoRebuildLayout(groupId, layoutSeed, citizenCount) {
    if (hasExternalLayout && groupId === currentLayout.groupId && layoutSeed === currentLayout.layoutSeed && deskCountBucket(citizenCount) === currentLayout.desks.length) {
      return;
    }
    const nextDeskNeed = deskCountBucket(citizenCount);
    const seedChanged = Number.isFinite(layoutSeed) && layoutSeed !== currentLayout.layoutSeed;
    const groupChanged = Boolean(groupId) && groupId !== currentLayout.groupId;
    const capacityChanged = nextDeskNeed !== currentLayout.desks.length;
    if (seedChanged || groupChanged || (!hasExternalLayout && capacityChanged)) {
      const next = generateOfficeLayout(
        groupId || currentLayout.groupId,
        Number.isFinite(layoutSeed) ? layoutSeed : currentLayout.layoutSeed,
        Math.max(1, citizenCount || currentLayout.citizenCount),
      );
      hasExternalLayout = false;
      setLayout(next);
    }
  }

  function applySnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== "object" || destroyed) return;
    const nowMs = performance.now();

    if (snapshot.groupId) townState.groupId = snapshot.groupId;
    if (snapshot.groupName) townState.groupName = snapshot.groupName;

    const npcCount = Array.isArray(snapshot.npcs) ? snapshot.npcs.length : currentLayout.citizenCount;
    const snapSeed = snapshot.town && Number.isFinite(snapshot.town.layoutSeed) ? snapshot.town.layoutSeed : currentLayout.layoutSeed;
    maybeAutoRebuildLayout(snapshot.groupId || townState.groupId, snapSeed, npcCount);

    if (snapshot.town) {
      const t = snapshot.town;
      if (Number.isFinite(t.townHour)) townState.townHour = t.townHour;
      if (Number.isFinite(t.townDay)) townState.townDay = t.townDay;
      townState.dayPhase = t.dayPhase || dayPhaseFromHour(townState.townHour);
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
      wallClock.update(townState.townHour);
      if (t.activeEvent?.kind === "harvest_fireworks" || t.activeEvent?.effect === "fireworks") {
        triggerFireworks();
      }
    }

    if (typeof snapshot.unreadChronicle === "boolean") {
      townState.unreadChronicle = snapshot.unreadChronicle;
    }

    if (Array.isArray(snapshot.trophies)) {
      trophies = snapshot.trophies.slice();
      rebuildTrophies();
    }

    cachedDarkUi = isInkDarkTheme();

    if (Array.isArray(snapshot.npcs)) {
      const seen = new Set();
      for (const npc of snapshot.npcs) {
        if (!npc || !npc.employeeId) continue;
        seen.add(npc.employeeId);
        const actor = createOrUpdateActor(npc.employeeId, npc, "employee", nowMs);
        if (npc.activeBubble) {
          pushBubble({ ...npc.activeBubble, actorId: npc.employeeId }, nowMs);
        }
        if (actor.activity === "cheer_deliver") {
          triggerConfetti3D(actor.rig.root.position.x, 1.5, actor.rig.root.position.z, 22);
        }
      }
      for (const [id, actor] of actors.entries()) {
        if (actor.kind === "employee" && !seen.has(id)) removeActor(id);
      }
    }

    syncResidents(nowMs);
    refreshWhiteboardStars();
    updateOverlayTone();
    scheduleViewportSummary();
  }

  function applyEvent(sseEvent) {
    if (!sseEvent || typeof sseEvent !== "object" || destroyed) return;
    const type = sseEvent.type;
    const data = sseEvent.data || sseEvent;
    const nowMs = performance.now();

    if (data.groupId && townState.groupId && data.groupId !== townState.groupId) return;

    switch (type) {
      case "npc_intent": {
        if (Number.isFinite(data.townHour)) {
          townState.townHour = data.townHour;
          wallClock.update(townState.townHour);
        }
        if (Number.isFinite(data.townDay)) townState.townDay = data.townDay;
        if (data.dayPhase) townState.dayPhase = data.dayPhase;
        if (data.weather) townState.weather = data.weather;
        townState.lastClockTickMs = nowMs;
        const intents = Array.isArray(data.intents) ? data.intents : [];
        for (const intent of intents) {
          if (!intent?.employeeId) continue;
          const prev = actors.get(intent.employeeId);
          if (prev && Number.isFinite(intent.stateVersion) && intent.stateVersion < prev.stateVersion) continue;
          const wasDeliver = prev?.activity === "cheer_deliver";
          const actor = createOrUpdateActor(intent.employeeId, intent, "employee", nowMs);
          if (!wasDeliver && actor.activity === "cheer_deliver") {
            triggerConfetti3D(actor.rig.root.position.x, 1.55, actor.rig.root.position.z, 26);
          }
        }
        updateOverlayTone();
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
        if (Number.isFinite(data.townHour)) {
          townState.townHour = data.townHour;
          wallClock.update(townState.townHour);
        }
        if (Number.isFinite(data.townDay)) townState.townDay = data.townDay;
        if (data.dayPhase) townState.dayPhase = data.dayPhase;
        if (Number.isFinite(data.layoutSeed) && data.layoutSeed !== currentLayout.layoutSeed) {
          maybeAutoRebuildLayout(data.groupId || townState.groupId, data.layoutSeed, countRealCitizens() || currentLayout.citizenCount);
        }
        const ev = data.event;
        if (ev && (ev.kind === "harvest_fireworks" || ev.effect === "fireworks" || String(ev.title || "").includes("烟花"))) {
          triggerFireworks(12000);
        }
        updateOverlayTone();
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
          }) || pickModernFallbackLine("resident:postman", nowMs / 1000);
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
          rebuildTrophies();
          if (room && room.trophyAnchors.length) {
            const slotIdx = Number.isFinite(trophy.slotIndex) ? ((trophy.slotIndex % room.trophyAnchors.length) + room.trophyAnchors.length) % room.trophyAnchors.length : 0;
            const p = room.trophyAnchors[slotIdx].pos;
            triggerConfetti3D(p.x, p.y + 0.35, p.z, 26);
          }
        }
        break;
      }
      case "town_side_quest": {
        // Side-quest badges removed per modern office polish; ignore legacy SSE cleanly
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
  // Zero-GC Instanced Particle Spawners & Integrators
  // ============================================================================

  function spawnSteamPuff(x, y, z, scaleMul = 1.0) {
    const base = steamCursor * 8;
    steamCursor = (steamCursor + 1) % MAX_STEAM;
    steamData[base] = x + (Math.random() - 0.5) * 0.12 * scaleMul;
    steamData[base + 1] = y;
    steamData[base + 2] = z + (Math.random() - 0.5) * 0.12 * scaleMul;
    steamData[base + 3] = (Math.random() - 0.5) * 0.08;
    steamData[base + 4] = (0.28 + Math.random() * 0.15) * scaleMul;
    steamData[base + 5] = (Math.random() - 0.5) * 0.08;
    steamData[base + 6] = 0.001;
    steamData[base + 7] = 1.45 + Math.random() * 0.85;
  }

  function triggerConfetti3D(x = 0, y = 1.6, z = 0, count = 24) {
    const n = reducedMotion ? Math.min(10, count) : Math.min(60, count);
    for (let i = 0; i < n; i++) {
      const idx = burstCursor;
      burstCursor = (burstCursor + 1) % MAX_BURST;
      const base = idx * 10;
      const ang = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.4;
      const spd = 1.2 + Math.random() * 2.2;
      burstData[base] = x;
      burstData[base + 1] = y;
      burstData[base + 2] = z;
      burstData[base + 3] = Math.cos(ang) * spd;
      burstData[base + 4] = 2.4 + Math.random() * 2.1;
      burstData[base + 5] = Math.sin(ang) * spd;
      burstData[base + 6] = 0.001;
      burstData[base + 7] = 1.4 + Math.random() * 0.9;
      burstData[base + 8] = Math.random() * Math.PI * 2;
      burstData[base + 9] = 0; // confetti
      burstMesh.setColorAt(idx, _col.set(CONFETTI_HEX[idx % CONFETTI_HEX.length]));
    }
    if (burstMesh.instanceColor) burstMesh.instanceColor.needsUpdate = true;
  }

  function triggerConfetti(x, y, count = 24) {
    if (Number.isFinite(x) && Number.isFinite(y)) {
      // Accepts either logical pixel coordinates (0..608, 0..384) or direct 3D (x, z)
      if (x > 25 || y > 25) {
        const p3 = worldPxTo3D(x, y, currentLayout.tileSize);
        triggerConfetti3D(p3.x, 1.5, p3.z, count);
      } else {
        triggerConfetti3D(x, 1.5, y, count);
      }
    } else {
      triggerConfetti3D(0, 1.6, 0, count);
    }
  }

  function spawnFireworkBurst() {
    const fx = (Math.random() - 0.5) * 14.0;
    const fy = 5.4 + Math.random() * 3.2;
    const fz = -9.5 - Math.random() * 6.5;
    const count = reducedMotion ? 14 : 32;
    const baseCol = Math.floor(Math.random() * CONFETTI_HEX.length);
    for (let i = 0; i < count; i++) {
      const idx = burstCursor;
      burstCursor = (burstCursor + 1) % MAX_BURST;
      const base = idx * 10;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = 2.2 + Math.random() * 2.6;
      burstData[base] = fx;
      burstData[base + 1] = fy;
      burstData[base + 2] = fz;
      burstData[base + 3] = Math.sin(phi) * Math.cos(theta) * spd;
      burstData[base + 4] = Math.cos(phi) * spd;
      burstData[base + 5] = Math.sin(phi) * Math.sin(theta) * spd;
      burstData[base + 6] = 0.001;
      burstData[base + 7] = 1.0 + Math.random() * 0.7;
      burstData[base + 8] = Math.random() * 6;
      burstData[base + 9] = 1; // spark
      burstMesh.setColorAt(idx, _col.set(CONFETTI_HEX[(baseCol + (i & 1)) % CONFETTI_HEX.length]));
    }
    if (burstMesh.instanceColor) burstMesh.instanceColor.needsUpdate = true;
  }

  function triggerFireworks(durationMs = 9500) {
    const now = performance.now();
    fireworksUntil = Math.max(fireworksUntil, now + durationMs);
    nextFireworkAt = now + 100;
  }

  let weatherColorDirty = false;
  function spawnWeatherParticle(x, y, z, vx, vy, vz, maxAge, kind, hexColor) {
    const idx = weatherCursor;
    weatherCursor = (weatherCursor + 1) % MAX_WEATHER;
    const base = idx * WEATHER_STRIDE;
    weatherData[base] = x;
    weatherData[base + 1] = y;
    weatherData[base + 2] = z;
    weatherData[base + 3] = vx;
    weatherData[base + 4] = vy;
    weatherData[base + 5] = vz;
    weatherData[base + 6] = 0.001;
    weatherData[base + 7] = maxAge;
    weatherData[base + 8] = kind;
    weatherMesh.setColorAt(idx, _col.set(hexColor));
    weatherColorDirty = true;
  }

  function updateParticles(dt, nowMs) {
    const density = reducedMotion ? 0.35 : 1.0;

    // 1. Rising 3D Steam (Espresso Machine + Held Coffee Mugs)
    espressoBrewBoost = Math.max(0, espressoBrewBoost - dt);
    const rate = espressoBrewBoost > 0 ? 0.14 : 0.38;
    steamSpawnAccum += dt;
    if (steamSpawnAccum >= rate && room) {
      steamSpawnAccum = 0;
      spawnSteamPuff(room.espressoSteamOrigin.x, room.espressoSteamOrigin.y, room.espressoSteamOrigin.z, espressoBrewBoost > 0 ? 1.25 : 0.88);
      for (const a of actors.values()) {
        if (a.rig.heldMug.visible && Math.random() < 0.35) {
          a.rig.heldMug.getWorldPosition(_worldTmp);
          spawnSteamPuff(_worldTmp.x, _worldTmp.y + 0.08, _worldTmp.z, 0.5);
        }
      }
    }

    let steamDirty = false;
    for (let i = 0; i < MAX_STEAM; i++) {
      const base = i * 8;
      const maxAge = steamData[base + 7];
      if (maxAge <= 0) continue;
      steamDirty = true;
      const age = steamData[base + 6] + dt;
      if (age >= maxAge) {
        steamData[base + 7] = 0;
        steamMesh.setMatrixAt(i, _zeroMat);
        continue;
      }
      steamData[base + 6] = age;
      const t = age / maxAge;
      steamData[base] += (steamData[base + 3] + Math.sin(elapsedSec * 2.2 + i) * 0.04) * dt;
      steamData[base + 1] += steamData[base + 4] * dt;
      steamData[base + 2] += steamData[base + 5] * dt;
      const s = (0.14 + t * 0.34) * Math.sin(t * Math.PI);
      _pos.set(steamData[base], steamData[base + 1], steamData[base + 2]);
      _scale.set(s, s, s);
      _m4.compose(_pos, camera.quaternion, _scale);
      steamMesh.setMatrixAt(i, _m4);
    }
    if (steamDirty) steamMesh.instanceMatrix.needsUpdate = true;

    // 2. Rich Animated Weather Visuals for ALL 13 TownWeatherIds (Zero-GC Fixed Float32Array Pool!)
    const w = townState.weather || "sun";
    const rainy = isRainyWeather(w);
    const isNightMix = clamp(curLight.starAlpha, 0, 1);
    weatherColorDirty = false;

    if (w !== prevWeatherId) {
      prevWeatherId = w;
      // Gently accelerate aging of outgoing incompatible particles so transitions feel crisp
      for (let i = 0; i < MAX_WEATHER; i++) {
        const base = i * WEATHER_STRIDE;
        if (weatherData[base + 7] > 0) {
          weatherData[base + 6] = Math.max(weatherData[base + 6], weatherData[base + 7] * 0.72);
        }
      }
    }

    const targetWeatherOpacity =
      w === "thunder" ? 0.54
      : w === "rain" ? 0.46
      : w === "drizzle" ? 0.34
      : w === "snow" ? 0.84
      : w === "sakura_wind" ? 0.80
      : w === "breeze" ? 0.56
      : w === "sparkle_sun" || w === "rainbow_clear" ? 0.62
      : w === "sun" ? 0.44
      : w === "overcast_mist" ? 0.28
      : w === "storm_fog" ? 0.32
      : 0.38;
    lastWeatherOpacity += (targetWeatherOpacity - lastWeatherOpacity) * Math.min(1, dt * 4.5);
    weatherMat.opacity = lastWeatherOpacity;

    if (rainy) {
      const rate = w === "thunder" ? 115 : w === "rain" ? 72 : 30;
      const spawnN = Math.floor(rate * density * dt + Math.random());
      const rainHex = w === "thunder" ? "#c2d8f8" : w === "rain" ? "#b6d6ff" : "#cde3ff";
      const rainKind = w === "drizzle" ? 0.1 : w === "thunder" ? 0.3 : 0.2;
      for (let i = 0; i < spawnN; i++) {
        // Frame rain cleanly outside north & west glass walls so interior stays cozy & dry
        const northSide = Math.random() < 0.6;
        spawnWeatherParticle(
          northSide ? (Math.random() - 0.5) * 24 : -10.0 - Math.random() * 6.0,
          5.5 + Math.random() * 2.6,
          northSide ? -5.8 - Math.random() * 6.8 : (Math.random() - 0.5) * 14.0,
          w === "thunder" ? -2.4 : w === "rain" ? -1.7 : -1.05,
          w === "drizzle" ? -6.8 : w === "thunder" ? -13.6 : -11.4,
          0.45,
          0.62 + Math.random() * 0.34,
          rainKind,
          rainHex,
        );
      }
      if (w === "thunder") {
        // Restrained distant lightning glow flash (100-150ms smooth fade, comfortable on eyes)
        if (nextLightningAt <= 0) nextLightningAt = nowMs + 4200 + Math.random() * 5500;
        if (nowMs >= nextLightningAt) {
          lightningFlash = reducedMotion ? 0.12 : 0.36;
          nextLightningAt = nowMs + 7200 + Math.random() * 8800;
        }
        if (lightningFlash > 0) lightningFlash = Math.max(0, lightningFlash - dt * 2.8);
      } else {
        lightningFlash = 0;
        nextLightningAt = 0;
      }
    } else {
      lightningFlash = 0;
      nextLightningAt = 0;

      if (w === "sparkle_sun" || w === "sun" || w === "rainbow_clear") {
        const rate = w === "sparkle_sun" ? 16 : w === "rainbow_clear" ? 11 : 4.5;
        if (Math.random() < rate * density * dt) {
          const hex = w === "rainbow_clear"
            ? (Math.random() < 0.35 ? "#e0f2fe" : "#fff2bf")
            : (w === "sparkle_sun" ? "#ffefb0" : "#fff1c7");
          spawnWeatherParticle(
            -7.6 + Math.random() * 10.5,
            0.55 + Math.random() * 2.75,
            (Math.random() - 0.5) * 8.6,
            0.16 + Math.random() * 0.14,
            0.05 + Math.random() * 0.10,
            (Math.random() - 0.5) * 0.10,
            2.6 + Math.random() * 1.9,
            1,
            hex,
          );
        }
      } else if (w === "breeze") {
        // Soft gliding wind-streak wisps + floating fresh green leaves outside windows
        if (Math.random() < 11 * density * dt) {
          const isStreak = Math.random() < 0.52;
          const northSide = Math.random() < 0.55;
          spawnWeatherParticle(
            northSide ? -12.5 - Math.random() * 3.0 : -11.0 - Math.random() * 4.5,
            1.4 + Math.random() * 3.4,
            northSide ? -6.2 - Math.random() * 5.2 : -6.0 + Math.random() * 11.5,
            isStreak ? (3.8 + Math.random() * 1.8) : (1.7 + Math.random() * 0.9),
            isStreak ? (-0.08 + Math.random() * 0.16) : (-0.28 - Math.random() * 0.22),
            isStreak ? 0.28 : (0.35 + Math.random() * 0.45),
            isStreak ? (1.4 + Math.random() * 0.7) : (3.0 + Math.random() * 1.6),
            isStreak ? 2 : 3,
            isStreak ? "#e8f6ff" : BREEZE_LEAF_HEX[weatherCursor % BREEZE_LEAF_HEX.length],
          );
        }
      } else if (w === "snow") {
        // Gentle fluttering soft white snowflakes drifting slowly down past the windows
        const spawnN = Math.floor(26 * density * dt + Math.random());
        for (let i = 0; i < spawnN; i++) {
          const northSide = Math.random() < 0.6;
          spawnWeatherParticle(
            northSide ? (Math.random() - 0.5) * 24 : -10.0 - Math.random() * 6.0,
            5.4 + Math.random() * 2.4,
            northSide ? -5.8 - Math.random() * 7.2 : (Math.random() - 0.5) * 14.5,
            -0.26 + (Math.random() - 0.5) * 0.32,
            -0.95 - Math.random() * 0.55,
            0.14 + (Math.random() - 0.5) * 0.24,
            4.2 + Math.random() * 2.2,
            4,
            Math.random() < 0.25 ? "#e6f2ff" : "#ffffff",
          );
        }
      } else if (w === "sakura_wind") {
        // Soft pastel pink cherry-blossom petals drifting diagonally across the exterior vista
        const spawnN = Math.floor(19 * density * dt + Math.random());
        for (let i = 0; i < spawnN; i++) {
          const northSide = Math.random() < 0.58;
          spawnWeatherParticle(
            northSide ? -13.0 + Math.random() * 18.0 : -10.4 - Math.random() * 5.2,
            4.6 + Math.random() * 2.6,
            northSide ? -5.9 - Math.random() * 7.0 : -6.5 + Math.random() * 12.0,
            1.45 + Math.random() * 0.95,
            -0.68 - Math.random() * 0.42,
            0.35 + Math.random() * 0.45,
            3.8 + Math.random() * 2.0,
            5,
            SAKURA_PETAL_HEX[weatherCursor % SAKURA_PETAL_HEX.length],
          );
        }
      } else if (w === "overcast_mist" || w === "storm_fog") {
        // Slow drifting translucent mist wisps complementing the exterior mist veil planes
        if (Math.random() < 7 * density * dt) {
          const northSide = Math.random() < 0.6;
          spawnWeatherParticle(
            northSide ? -12.0 + Math.random() * 14.0 : -10.8 - Math.random() * 4.5,
            1.2 + Math.random() * 2.6,
            northSide ? -6.4 - Math.random() * 4.8 : -5.0 + Math.random() * 10.0,
            0.55 + Math.random() * 0.35,
            0.02 + (Math.random() - 0.5) * 0.06,
            0.08,
            4.2 + Math.random() * 2.2,
            6,
            w === "storm_fog" ? "#9b92bd" : (isNightMix > 0.5 ? "#5a6e8a" : "#e3eef2"),
          );
        }
      }
    }

    let weatherDirty = false;
    for (let i = 0; i < MAX_WEATHER; i++) {
      const base = i * WEATHER_STRIDE;
      const maxAge = weatherData[base + 7];
      if (maxAge <= 0) continue;
      weatherDirty = true;
      const age = weatherData[base + 6] + dt;
      if (age >= maxAge || weatherData[base + 1] < -1.5) {
        weatherData[base + 7] = 0;
        weatherMesh.setMatrixAt(i, _zeroMat);
        continue;
      }
      weatherData[base + 6] = age;
      const kind = weatherData[base + 8];
      const lifeEnv = Math.sin((age / maxAge) * Math.PI);

      if (kind < 0.5) {
        // Rain threads (0.1 drizzle, 0.2 rain, 0.3 thunder)
        weatherData[base] += weatherData[base + 3] * dt;
        weatherData[base + 1] += weatherData[base + 4] * dt;
        weatherData[base + 2] += weatherData[base + 5] * dt;
        _pos.set(weatherData[base], weatherData[base + 1], weatherData[base + 2]);
        _euler.set(0, 0, kind > 0.25 ? -0.18 : kind < 0.15 ? -0.10 : -0.14);
        _quat.setFromEuler(_euler);
        const rw = kind < 0.15 ? 0.011 : kind > 0.25 ? 0.022 : 0.017;
        const rh = kind < 0.15 ? 0.34 : kind > 0.25 ? 0.62 : 0.48;
        _scale.set(rw, rh, rw);
      } else if (kind === 1) {
        // Floating golden dust motes
        weatherData[base] += (weatherData[base + 3] + Math.sin(elapsedSec * 1.1 + i) * 0.04) * dt;
        weatherData[base + 1] += (weatherData[base + 4] + Math.cos(elapsedSec * 0.9 + i) * 0.03) * dt;
        weatherData[base + 2] += weatherData[base + 5] * dt;
        _pos.set(weatherData[base], weatherData[base + 1], weatherData[base + 2]);
        const twinkle = 0.72 + 0.28 * Math.sin(elapsedSec * 4.5 + i * 1.7);
        const s = lifeEnv * 0.048 * twinkle;
        _euler.set(elapsedSec * 0.7 + i, elapsedSec + i, 0);
        _quat.setFromEuler(_euler);
        _scale.set(s, s, s);
      } else if (kind === 2) {
        // Gliding horizontal wind-streak wisps (`breeze`)
        weatherData[base] += weatherData[base + 3] * dt;
        weatherData[base + 1] += (weatherData[base + 4] + Math.sin(elapsedSec * 2.8 + i) * 0.18) * dt;
        weatherData[base + 2] += weatherData[base + 5] * dt;
        _pos.set(weatherData[base], weatherData[base + 1], weatherData[base + 2]);
        _euler.set(0, -0.08, Math.sin(elapsedSec * 2.2 + i) * 0.06);
        _quat.setFromEuler(_euler);
        _scale.set(0.92 * lifeEnv, 0.018, 0.018);
      } else if (kind === 3 || kind === 5) {
        // Fluttering green leaves (`breeze`) & pastel cherry-blossom petals (`sakura_wind`)
        const flutter = Math.sin(elapsedSec * (kind === 5 ? 2.6 : 3.2) + i * 1.3);
        weatherData[base] += (weatherData[base + 3] + flutter * 0.24) * dt;
        weatherData[base + 1] += (weatherData[base + 4] + Math.cos(elapsedSec * 2.1 + i) * 0.14) * dt;
        weatherData[base + 2] += (weatherData[base + 5] + flutter * 0.16) * dt;
        _pos.set(weatherData[base], weatherData[base + 1], weatherData[base + 2]);
        const s = lifeEnv * (kind === 5 ? 0.095 : 0.088);
        _euler.set(elapsedSec * 1.8 + i, elapsedSec * 2.3 + i * 0.7, flutter * 0.9);
        _quat.setFromEuler(_euler);
        _scale.set(s * 1.25, s * 0.16, s * 0.72);
      } else if (kind === 4) {
        // Gentle fluttering soft white snowflakes (`snow`)
        const driftX = Math.sin(elapsedSec * 1.35 + i * 1.9) * 0.36;
        const driftZ = Math.cos(elapsedSec * 1.05 + i * 1.3) * 0.24;
        weatherData[base] += (weatherData[base + 3] + driftX) * dt;
        weatherData[base + 1] += weatherData[base + 4] * dt;
        weatherData[base + 2] += (weatherData[base + 5] + driftZ) * dt;
        _pos.set(weatherData[base], weatherData[base + 1], weatherData[base + 2]);
        const s = lifeEnv * (0.055 + (i % 3) * 0.016);
        _euler.set(elapsedSec * 0.8 + i, elapsedSec * 0.6 + i, i);
        _quat.setFromEuler(_euler);
        _scale.set(s, s, s * 0.6);
      } else {
        // Slow exterior mist wisps (`overcast_mist` / `storm_fog`)
        weatherData[base] += weatherData[base + 3] * dt;
        weatherData[base + 1] += weatherData[base + 4] * dt;
        weatherData[base + 2] += weatherData[base + 5] * dt;
        _pos.set(weatherData[base], weatherData[base + 1], weatherData[base + 2]);
        _quat.identity();
        _scale.set(1.65 * lifeEnv, 0.24 * lifeEnv, 0.36 * lifeEnv);
      }
      _m4.compose(_pos, _quat, _scale);
      weatherMesh.setMatrixAt(i, _m4);
    }
    if (weatherDirty) weatherMesh.instanceMatrix.needsUpdate = true;
    if (weatherColorDirty && weatherMesh.instanceColor) weatherMesh.instanceColor.needsUpdate = true;
    weatherMesh.visible = weatherDirty;

    // Pre-baked translucent rainbow arc (`rainbow_clear` — 0 draw calls otherwise!)
    const tgtRainbowOp = w === "rainbow_clear" ? lerp(0.68, 0.28, isNightMix) : 0.0;
    if (tgtRainbowOp > 0.004 || rainbowMat.opacity > 0.004) {
      rainbowMat.opacity += (tgtRainbowOp - rainbowMat.opacity) * Math.min(1, dt * 2.6);
      rainbowMesh.visible = rainbowMat.opacity > 0.005;
    } else {
      rainbowMesh.visible = false;
    }

    // Pre-baked drifting mist veils (`overcast_mist` & `storm_fog` — 0 draw calls otherwise!)
    const isMist = w === "overcast_mist" || w === "storm_fog";
    const tgtMistOp = w === "storm_fog" ? 0.44 : w === "overcast_mist" ? lerp(0.40, 0.26, isNightMix) : 0.0;
    if (tgtMistOp > 0.004 || mistMatN.opacity > 0.004) {
      mistMatN.opacity += (tgtMistOp - mistMatN.opacity) * Math.min(1, dt * 2.4);
      mistMatW.opacity = mistMatN.opacity * 0.90;
      const mistHex = w === "storm_fog"
        ? (isNightMix > 0.5 ? "#574e78" : "#988eb8")
        : (isNightMix > 0.5 ? "#4a5c78" : "#e6f0f4");
      mistMatN.color.lerp(_col.set(mistHex), Math.min(1, dt * 3.0));
      mistMatW.color.copy(mistMatN.color);
      const vis = mistMatN.opacity > 0.005;
      mistPlaneN.visible = vis;
      mistPlaneW.visible = vis;
      if (vis && !reducedMotion) {
        mistPlaneN.position.x = -1.5 + Math.sin(elapsedSec * 0.16) * 2.8;
        mistPlaneW.position.z = -1.0 + Math.cos(elapsedSec * 0.14) * 2.4;
      }
    } else if (!isMist) {
      mistPlaneN.visible = false;
      mistPlaneW.visible = false;
    }

    // Subtle moving floor cloud-shadow sweep (`partly_cloudy` — 0 draw calls otherwise!)
    const tgtShadowSweep = w === "partly_cloudy" ? lerp(0.11, 0.03, isNightMix) : 0.0;
    if (tgtShadowSweep > 0.004 || cloudShadowMat.opacity > 0.004) {
      cloudShadowMat.opacity += (tgtShadowSweep - cloudShadowMat.opacity) * Math.min(1, dt * 2.4);
      const vis = cloudShadowMat.opacity > 0.005;
      cloudShadowMesh.visible = vis;
      if (vis && !reducedMotion) {
        const sweep = ((elapsedSec * 0.06) % 1) * 2 - 1;
        cloudShadowMesh.position.x = sweep * 11.5;
        cloudShadowMesh.position.z = sweep * 3.8;
      }
    } else {
      cloudShadowMesh.visible = false;
    }

    // Weather-tinted exponential fog density ramp
    const targetFogDensity =
      w === "storm_fog" ? 0.021
      : w === "overcast_mist" ? 0.011
      : w === "thunder" ? 0.0075
      : w === "snow" ? 0.0045
      : 0.0;
    if (targetFogDensity > 0.0004 || stormFog.density > 0.0004) {
      const fogHex =
        w === "storm_fog" ? (isNightMix > 0.5 ? "#28223d" : "#787096")
        : w === "overcast_mist" ? (isNightMix > 0.5 ? "#26344a" : "#c6d5dd")
        : w === "snow" ? (isNightMix > 0.5 ? "#1e2e4a" : "#d0dfed")
        : "#485672";
      stormFog.color.lerp(_col.set(fogHex), Math.min(1, dt * 3.0));
      stormFog.density += (targetFogDensity - stormFog.density) * Math.min(1, dt * 3.0);
      scene.fog = stormFog.density > 0.0004 ? stormFog : null;
    }

    // 3. Celebratory Fireworks & Tumbling 3D Confetti
    if (nowMs < fireworksUntil && nowMs >= nextFireworkAt) {
      spawnFireworkBurst();
      nextFireworkAt = nowMs + (reducedMotion ? 1100 : 540 + Math.random() * 440);
    }

    let burstDirty = false;
    for (let i = 0; i < MAX_BURST; i++) {
      const base = i * 10;
      const maxAge = burstData[base + 7];
      if (maxAge <= 0) continue;
      burstDirty = true;
      const age = burstData[base + 6] + dt;
      if (age >= maxAge || burstData[base + 1] < 0.02) {
        burstData[base + 7] = 0;
        burstMesh.setMatrixAt(i, _zeroMat);
        continue;
      }
      burstData[base + 6] = age;
      const isSpark = burstData[base + 9] > 0.5;
      const drag = Math.pow(isSpark ? 0.94 : 0.92, dt * 60);
      burstData[base + 3] *= drag;
      burstData[base + 5] *= drag;
      burstData[base + 4] -= (isSpark ? 3.2 : 4.8) * dt;
      burstData[base] += burstData[base + 3] * dt;
      burstData[base + 1] += burstData[base + 4] * dt;
      burstData[base + 2] += burstData[base + 5] * dt;
      burstData[base + 8] += dt * 7.0;

      const fade = clamp(1 - age / maxAge, 0, 1);
      _pos.set(burstData[base], burstData[base + 1], burstData[base + 2]);
      _euler.set(burstData[base + 8], burstData[base + 8] * 0.7, i);
      _quat.setFromEuler(_euler);
      const s = isSpark ? 0.9 * fade + 0.15 : 1.0 * Math.min(1, fade * 2.5);
      _scale.set(s, isSpark ? s * 1.4 : s, s);
      _m4.compose(_pos, _quat, _scale);
      burstMesh.setMatrixAt(i, _m4);
    }
    if (burstDirty) burstMesh.instanceMatrix.needsUpdate = true;
    burstMesh.visible = burstDirty;
  }

  // ============================================================================
  // Continuous 5-Phase Lighting Interpolation
  // ============================================================================

  function updateOverlayTone() {
    const darkPhase = townState.dayPhase === "dusk" || townState.dayPhase === "evening" || townState.dayPhase === "night";
    overlayEl.setAttribute("data-tone", darkPhase || cachedDarkUi ? "dark" : "light");
  }

  function applyLightingLerp(alpha) {
    const a = clamp(alpha, 0, 1);
    curLight.skyTop.lerp(tgtLight.skyTop, a);
    curLight.skyMid.lerp(tgtLight.skyMid, a);
    curLight.skyBot.lerp(tgtLight.skyBot, a);
    curLight.skyGlow.lerp(tgtLight.skyGlow, a);
    curLight.sunColor.lerp(tgtLight.sunColor, a);
    curLight.hemiSky.lerp(tgtLight.hemiSky, a);
    curLight.hemiGround.lerp(tgtLight.hemiGround, a);
    curLight.fillColor.lerp(tgtLight.fillColor, a);
    curLight.beamColor.lerp(tgtLight.beamColor, a);
    curLight.skylineColor.lerp(tgtLight.skylineColor, a);
    curLight.sunPos.lerp(tgtLight.sunPos, a);

    curLight.glowStr = lerp(curLight.glowStr, tgtLight.glowStr, a);
    curLight.starAlpha = lerp(curLight.starAlpha, tgtLight.starAlpha, a);
    curLight.sunInt = lerp(curLight.sunInt, tgtLight.sunInt, a);
    curLight.hemiInt = lerp(curLight.hemiInt, tgtLight.hemiInt, a);
    curLight.fillInt = lerp(curLight.fillInt, tgtLight.fillInt, a);
    curLight.envInt = lerp(curLight.envInt, tgtLight.envInt, a);
    curLight.exposure = lerp(curLight.exposure, tgtLight.exposure, a);
    curLight.beamOp = lerp(curLight.beamOp, tgtLight.beamOp, a);
    curLight.skylineOp = lerp(curLight.skylineOp, tgtLight.skylineOp, a);
    curLight.skylineWinEmissive = lerp(curLight.skylineWinEmissive, tgtLight.skylineWinEmissive, a);
    curLight.pendantInt = lerp(curLight.pendantInt, tgtLight.pendantInt, a);
    curLight.pendantGlow = lerp(curLight.pendantGlow, tgtLight.pendantGlow, a);
    curLight.pendantHalo = lerp(curLight.pendantHalo, tgtLight.pendantHalo, a);
    curLight.deskLampActive = lerp(curLight.deskLampActive, tgtLight.deskLampActive, a);
    curLight.deskLampIdle = lerp(curLight.deskLampIdle, tgtLight.deskLampIdle, a);
    curLight.deskConeOp = lerp(curLight.deskConeOp, tgtLight.deskConeOp, a);
    curLight.deskPoolOp = lerp(curLight.deskPoolOp, tgtLight.deskPoolOp, a);
    curLight.confInt = lerp(curLight.confInt, tgtLight.confInt, a);
    curLight.floorLampInt = lerp(curLight.floorLampInt, tgtLight.floorLampInt, a);
    curLight.floorHalo = lerp(curLight.floorHalo, tgtLight.floorHalo, a);
    curLight.signEmissive = lerp(curLight.signEmissive, tgtLight.signEmissive, a);
    curLight.wbEmissive = lerp(curLight.wbEmissive, tgtLight.wbEmissive, a);

    skyUniforms.uTopColor.value.copy(curLight.skyTop);
    skyUniforms.uMidColor.value.copy(curLight.skyMid);
    skyUniforms.uBottomColor.value.copy(curLight.skyBot);
    skyUniforms.uGlowColor.value.copy(curLight.skyGlow);
    skyUniforms.uGlowStrength.value = curLight.glowStr;
    skyUniforms.uStarAlpha.value = curLight.starAlpha;
    skyUniforms.uGlowDir.value.copy(curLight.sunPos).normalize();

    const cloudPulse = townState.weather === "partly_cloudy" && !reducedMotion
      ? 1 - 0.12 * (0.5 + 0.5 * Math.sin(elapsedSec * 0.42))
      : 1.0;
    sunLight.position.copy(curLight.sunPos);
    sunLight.color.copy(curLight.sunColor);
    sunLight.intensity = curLight.sunInt * cloudPulse + lightningFlash * 1.9;
    hemiLight.color.copy(curLight.hemiSky);
    hemiLight.groundColor.copy(curLight.hemiGround);
    hemiLight.intensity = curLight.hemiInt + lightningFlash * 0.55;
    fillLight.color.copy(curLight.fillColor);
    fillLight.intensity = curLight.fillInt;
    scene.environmentIntensity = curLight.envInt;
    renderer.toneMappingExposure = curLight.exposure;
    if (lightningFlash > 0.005) {
      skyUniforms.uGlowStrength.value = curLight.glowStr + lightningFlash * 0.9;
    }

    if (!room) return;
    const beamVisible = curLight.beamOp > 0.005;
    if (room.sunBeamInst) room.sunBeamInst.visible = beamVisible;
    for (const m of room.sunBeamMats) {
      m.color.copy(curLight.beamColor);
      m.opacity = curLight.beamOp;
    }
    const nightMix = clamp(curLight.starAlpha, 0, 1);
    for (let si = 0; si < room.exteriorRefs.skylineMats.length; si++) {
      const m = room.exteriorRefs.skylineMats[si];
      if (room.exteriorRefs.view === "city" || room.exteriorRefs.view === "twilight_city") {
        m.color.copy(curLight.skylineColor);
        m.opacity = curLight.skylineOp;
        if ("emissiveIntensity" in m) m.emissiveIntensity = curLight.skylineWinEmissive;
      } else if (room.exteriorRefs.view === "bamboo") {
        const isFar = si % 2 === 1;
        m.color
          .copy(_cA.set(isFar ? "#a5bda5" : "#7d9c7d"))
          .lerp(_cB.set(isFar ? "#12202d" : "#162a2a"), nightMix * 0.88);
        m.opacity = lerp(isFar ? 0.44 : 0.62, isFar ? 0.56 : 0.72, nightMix);
      }
    }
    if (room.exteriorRefs.parkMat) {
      room.exteriorRefs.parkMat.color.copy(_cA.set("#7ba07f")).lerp(_cB.set("#1c2e2c"), nightMix * 0.85);
    }
    if (room.exteriorRefs.oceanMat) {
      room.exteriorRefs.oceanMat.color.copy(_cA.set("#69b5db")).lerp(_cB.set("#163252"), nightMix * 0.85);
    }
    if (room.exteriorRefs.cloudMat && room.exteriorRefs.cloudInst) {
      const w = townState.weather;
      const baseOp =
        w === "thunder" || w === "rain" ? 0.78
        : w === "cloudy" || w === "overcast_mist" || w === "drizzle" ? 0.72
        : w === "snow" ? 0.68
        : w === "storm_fog" ? 0.64
        : w === "partly_cloudy" ? 0.58
        : w === "breeze" || w === "sakura_wind" ? 0.38
        : 0.24;
      const cloudHex =
        w === "thunder" ? "#4e5c78"
        : w === "rain" ? "#72829c"
        : w === "storm_fog" ? "#8b83a8"
        : w === "cloudy" || w === "drizzle" ? "#c9d4e0"
        : w === "overcast_mist" ? "#d6e0e6"
        : w === "snow" ? "#e4ecf5"
        : w === "sakura_wind" ? "#fff0f4"
        : "#ffffff";
      room.exteriorRefs.cloudMat.color
        .copy(_cA.set(cloudHex))
        .lerp(_cB.set("#253454"), nightMix * 0.72);
      const cOp = baseOp * (1 - nightMix * 0.60);
      room.exteriorRefs.cloudMat.opacity = cOp;
      room.exteriorRefs.cloudInst.visible = cOp > 0.025;
      const visibleClouds =
        w === "sparkle_sun" || w === "sun" || w === "rainbow_clear" ? 3
        : w === "breeze" || w === "sakura_wind" ? 4
        : w === "partly_cloudy" ? 6
        : room.exteriorRefs.clouds.length;
      room.exteriorRefs.cloudInst.count = Math.min(visibleClouds, room.exteriorRefs.clouds.length);
    }

    const pl = room.practicalLights;
    if (pl.barLight) pl.barLight.intensity = curLight.pendantInt;
    for (const g of pl.barPendantGlobes) g.emissiveIntensity = curLight.pendantGlow;
    const barHaloVis = curLight.pendantHalo > 0.005;
    for (const h of pl.barPendantHalos) h.opacity = curLight.pendantHalo;
    for (const sp of pl.barHaloSprites) sp.visible = barHaloVis;
    if (pl.barPoolMat && pl.barPoolMesh) {
      const bpOp = curLight.pendantHalo * 0.72;
      pl.barPoolMat.opacity = bpOp;
      pl.barPoolMesh.visible = bpOp > 0.005;
    }

    // Update ALL desk lamp bulbs, volumetric cones & radial pools via 3 InstancedMeshes (0 draw calls for cones/pools in daytime!)
    let sumX = 0;
    let sumZ = 0;
    let occCount = 0;
    const showCones = curLight.deskConeOp > 0.004;
    const showPools = curLight.deskPoolOp > 0.004;
    if (pl.deskConeInst) pl.deskConeInst.visible = showCones;
    if (pl.deskPoolInst) pl.deskPoolInst.visible = showPools;

    let bulbHash = 0;
    for (const dl of pl.deskLamps) {
      const tgt = dl.occupied ? curLight.deskLampActive : curLight.deskLampIdle;
      dl.intensity += (tgt - dl.intensity) * Math.min(1, a * 1.8);
      bulbHash += Math.round(dl.intensity * 250) * (dl.idx + 1) + (dl.occupied ? 100000 * (dl.idx + 1) : 0);
      if (dl.occupied) {
        sumX += dl.worldPos.x;
        sumZ += dl.worldPos.z;
        occCount++;
      }
    }
    const bulbChanged = bulbHash !== lastDeskBulbHash;
    const coneChanged = showCones && (bulbChanged || Math.abs(curLight.deskConeOp - lastDeskConeOp) > 0.0015);
    const poolChanged = showPools && (bulbChanged || Math.abs(curLight.deskPoolOp - lastDeskPoolOp) > 0.0015);
    if (bulbChanged || coneChanged || poolChanged) {
      for (const dl of pl.deskLamps) {
        if (bulbChanged && pl.deskBulbInst) {
          const glow = clamp(dl.intensity * 0.42, 0, 1.55);
          _col.setRGB(0.95 + glow * 0.88, 0.90 + glow * 0.56, 0.78 + glow * 0.14);
          pl.deskBulbInst.setColorAt(dl.idx, _col);
        }
        if (coneChanged && pl.deskConeInst) {
          const cOp = dl.occupied ? curLight.deskConeOp : curLight.deskConeOp * 0.28;
          _col.setRGB(1.0 * cOp, 0.745 * cOp, 0.40 * cOp);
          pl.deskConeInst.setColorAt(dl.idx, _col);
        }
        if (poolChanged && pl.deskPoolInst) {
          const pOp = dl.occupied ? curLight.deskPoolOp : curLight.deskPoolOp * 0.25;
          _col.setRGB(1.0 * pOp, 0.745 * pOp, 0.40 * pOp);
          pl.deskPoolInst.setColorAt(dl.idx, _col);
        }
      }
      if (bulbChanged && pl.deskBulbInst?.instanceColor) {
        pl.deskBulbInst.instanceColor.needsUpdate = true;
        lastDeskBulbHash = bulbHash;
      }
      if (coneChanged && pl.deskConeInst?.instanceColor) {
        pl.deskConeInst.instanceColor.needsUpdate = true;
        lastDeskConeOp = curLight.deskConeOp;
      }
      if (poolChanged && pl.deskPoolInst?.instanceColor) {
        pl.deskPoolInst.instanceColor.needsUpdate = true;
        lastDeskPoolOp = curLight.deskPoolOp;
      }
    }

    if (pl.deskClusterLight) {
      if (occCount > 0) {
        pl.deskClusterLight.position.x = lerp(pl.deskClusterLight.position.x, sumX / occCount, a);
        pl.deskClusterLight.position.z = lerp(pl.deskClusterLight.position.z, sumZ / occCount, a);
        pl.deskClusterLight.intensity = lerp(pl.deskClusterLight.intensity, curLight.deskLampActive * 1.1, a);
      } else {
        pl.deskClusterLight.intensity = lerp(pl.deskClusterLight.intensity, curLight.deskLampIdle, a);
      }
    }

    if (pl.confLight) {
      pl.confLight.intensity = curLight.confInt;
      pl.confBarMat.emissiveIntensity = 0.18 + curLight.confInt * 0.70;
    }
    if (pl.floorLampShadeMat) {
      pl.floorLampShadeMat.emissiveIntensity = 0.15 + curLight.floorLampInt * 0.55;
    }
    if (pl.floorHaloMat && pl.floorHaloSprite) {
      pl.floorHaloMat.opacity = curLight.floorHalo;
      pl.floorHaloSprite.visible = curLight.floorHalo > 0.005;
    }
    if (pl.floorPoolMat && pl.floorPoolMesh) {
      const fpOp = curLight.floorHalo * 0.75;
      pl.floorPoolMat.opacity = fpOp;
      pl.floorPoolMesh.visible = fpOp > 0.005;
    }
    if (pl.signMat) pl.signMat.emissiveIntensity = curLight.signEmissive;
    if (pl.whiteboardMat) pl.whiteboardMat.emissiveIntensity = curLight.wbEmissive;
    if (pl.lanternMat) pl.lanternMat.emissiveIntensity = 0.25 + curLight.pendantGlow * 0.65;
  }

  // ============================================================================
  // Raycasting Hover & Click Handling (NPC/Resident > Trophy > Interactive Zone)
  // ============================================================================

  function getCanvasRect(force = false) {
    if (!force && !canvasRectDirty && cachedCanvasRect && cachedCanvasRect.width > 0 && cachedCanvasRect.height > 0) {
      return cachedCanvasRect;
    }
    const r = renderer.domElement.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) {
      cachedCanvasRect = { left: r.left, top: r.top, width: r.width, height: r.height };
      canvasRectDirty = false;
    }
    return cachedCanvasRect || r;
  }

  function markCanvasRectDirty() {
    canvasRectDirty = true;
  }

  function pickAt(clientX, clientY, forceRect = false) {
    const rect = getCanvasRect(forceRect);
    if (!rect || !rect.width || !rect.height) return null;
    _pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    _raycaster.setFromCamera(_pointerNdc, camera);

    // Reuse hoisted scratch array — zero allocation per raycast!
    _actorHitScratch.length = 0;
    for (const a of actors.values()) _actorHitScratch.push(a.rig.pickHit);
    const hitsActors = _raycaster.intersectObjects(_actorHitScratch, false);
    if (hitsActors.length > 0) return hitsActors[0].object.userData;

    if (trophyPickables.length > 0) {
      const hitsTrophies = _raycaster.intersectObjects(trophyPickables, false);
      if (hitsTrophies.length > 0) return hitsTrophies[0].object.userData;
    }

    if (room && room.interactivePickables.length > 0) {
      const hitsZones = _raycaster.intersectObjects(room.interactivePickables, false);
      if (hitsZones.length > 0) return hitsZones[0].object.userData;
    }
    return null;
  }

  function setCanvasCursor(cursor) {
    if (cursor !== lastCursor) {
      lastCursor = cursor;
      renderer.domElement.style.cursor = cursor;
    }
  }

  function updateHoverFromPointer(clientX, clientY) {
    const rect = getCanvasRect();
    if (!rect || !rect.width || !rect.height) return;
    const pick = pickAt(clientX, clientY, false);
    hoveredPick = pick;
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;

    if (room) {
      for (const [zid, zh] of room.zoneHighlights.entries()) {
        zh.targetOpacity = pick?.pickType === "zone" && pick.pickId === zid ? 0.56 : 0.0;
      }
    }

    const nextKey = pick ? `${pick.pickType}:${pick.pickId}` : "";
    if (pick) {
      setCanvasCursor("pointer");
      let title = "";
      let subtitle = "";
      let color = currentLayout.theme.colors.accent || "#2c62e8";
      let hoverPayload = null;

      if (pick.pickType === "npc" || pick.pickType === "resident") {
        const a = actors.get(pick.pickId);
        if (a) {
          title = a.name;
          subtitle = a.task?.title
            ? `· ${a.task.title}`
            : a.title
              ? `· ${a.title}`
              : `· ${currentLayout.zones?.[a.zone]?.label || "工作室"}`;
          color = a.hex;
          hoverPayload = {
            kind: pick.pickType,
            id: a.id,
            title,
            subtitle,
            color,
            clientX,
            clientY,
            zone: a.zone,
          };
        }
      } else if (pick.pickType === "trophy" && pick.trophy) {
        title = pick.trophy.title || "荣誉展示品";
        subtitle = pick.trophy.subtitle ? `· ${pick.trophy.subtitle}` : "· 点击查看荣誉展示";
        color = "#eab308";
        hoverPayload = {
          kind: "trophy",
          id: pick.trophy.id,
          title,
          subtitle,
          color,
          clientX,
          clientY,
          zone: "trophy_shelf",
        };
      } else if (pick.pickType === "zone" && pick.zoneObj) {
        title = pick.zoneObj.label;
        subtitle = `· ${pick.zoneObj.hoverLabel}`;
        color = pick.color || color;
        hoverPayload = {
          kind: "zone",
          id: pick.zoneObj.id,
          title,
          subtitle,
          color,
          clientX,
          clientY,
          zone: pick.zoneObj.zone,
          action: pick.zoneObj.action,
        };
      }

      if (title) {
        if (nextKey !== lastHoverKey) {
          hoverDotEl.style.background = color;
          hoverTitleEl.textContent = title;
          hoverSubEl.textContent = subtitle;
        }
        const hx = clamp(localX, 84, Math.max(84, viewportW - 84));
        const hy = clamp(localY, 44, Math.max(44, viewportH - 12));
        if (!(Math.abs(hx - lastHoverElX) < 0.25 && Math.abs(hy - lastHoverElY) < 0.25)) {
          lastHoverElX = hx;
          lastHoverElY = hy;
          hoverEl.style.transform = `translate3d(${hx.toFixed(1)}px,${hy.toFixed(1)}px,0) translate(-50%,-140%)`;
        }
        if (!lastHoverVisible) {
          lastHoverVisible = true;
          hoverEl.classList.add("visible");
        }
      }
      if (nextKey !== lastHoverKey) {
        lastHoverKey = nextKey;
        callbacks.onHoverChange?.(hoverPayload);
      }
    } else {
      setCanvasCursor("grab");
      if (lastHoverVisible) {
        lastHoverVisible = false;
        hoverEl.classList.remove("visible");
      }
      if (lastHoverKey !== "") {
        lastHoverKey = "";
        callbacks.onHoverChange?.(null);
      }
    }
  }

  const HOVER_RAYCAST_INTERVAL_MS = 120;
  function onPointerMove(e) {
    if (destroyed || paused) return;
    if (pointerDownPos.active || controlsMoving) return; // Don't raycast mid-orbit drag
    const cx = e.clientX;
    const cy = e.clientY;
    // Skip redundant raycasts when pointer is effectively stationary & OrbitControls is settled
    if (!camTween && Math.abs(cx - lastPointerClientX) < 0.5 && Math.abs(cy - lastPointerClientY) < 0.5) {
      return;
    }
    lastPointerClientX = cx;
    lastPointerClientY = cy;

    // Keep already-visible hover tooltip smoothly gliding via GPU transform between raycast ticks
    if (lastHoverVisible && hoveredPick) {
      const rect = getCanvasRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        const hx = clamp(cx - rect.left, 84, Math.max(84, viewportW - 84));
        const hy = clamp(cy - rect.top, 44, Math.max(44, viewportH - 12));
        if (!(Math.abs(hx - lastHoverElX) < 0.25 && Math.abs(hy - lastHoverElY) < 0.25)) {
          lastHoverElX = hx;
          lastHoverElY = hy;
          hoverEl.style.transform = `translate3d(${hx.toFixed(1)}px,${hy.toFixed(1)}px,0) translate(-50%,-140%)`;
        }
      }
    }

    const now = performance.now();
    const elapsed = now - lastRaycastAt;
    if (elapsed >= HOVER_RAYCAST_INTERVAL_MS) {
      if (hoverThrottleTimer) {
        clearTimeout(hoverThrottleTimer);
        hoverThrottleTimer = 0;
      }
      lastRaycastAt = now;
      updateHoverFromPointer(cx, cy);
    } else {
      pendingHoverX = cx;
      pendingHoverY = cy;
      if (!hoverThrottleTimer) {
        hoverThrottleTimer = setTimeout(() => {
          hoverThrottleTimer = 0;
          if (destroyed || paused || pointerDownPos.active || controlsMoving) return;
          if (!Number.isFinite(pendingHoverX) || !Number.isFinite(pendingHoverY)) return;
          lastRaycastAt = performance.now();
          updateHoverFromPointer(pendingHoverX, pendingHoverY);
        }, HOVER_RAYCAST_INTERVAL_MS - elapsed);
      }
    }
  }

  function onPointerLeave() {
    if (hoverThrottleTimer) {
      clearTimeout(hoverThrottleTimer);
      hoverThrottleTimer = 0;
    }
    lastPointerClientX = NaN;
    lastPointerClientY = NaN;
    hoveredPick = null;
    if (lastHoverVisible) {
      lastHoverVisible = false;
      hoverEl.classList.remove("visible");
    }
    if (room) {
      for (const zh of room.zoneHighlights.values()) zh.targetOpacity = 0;
    }
    if (lastHoverKey !== "") {
      lastHoverKey = "";
      callbacks.onHoverChange?.(null);
    }
  }

  function onPointerDown(e) {
    // Immediately cancel any running flyTo / restoreCamera tween when the user grabs the canvas
    camTween = null;
    if (e.button === 0) {
      pointerDownPos = { x: e.clientX, y: e.clientY, active: true };
    }
  }

  function onPointerUp(e) {
    const wasDown = pointerDownPos.active;
    pointerDownPos.active = false;
    if (!wasDown || e.button !== 0 || destroyed) return;
    const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
    if (moved > 6) return;

    const pick = pickAt(e.clientX, e.clientY, true);
    if (!pick) {
      callbacks.onSelectEmpty?.();
      return;
    }

    if (pick.pickType === "npc") {
      const a = actors.get(pick.pickId);
      if (a) {
        selectedNpcId = a.id;
        callbacks.onSelectNpc?.({ id: a.id, name: a.name, zone: a.zone, activity: a.activity });
        scheduleViewportSummary();
      }
    } else if (pick.pickType === "resident") {
      const a = actors.get(pick.pickId);
      if (a) {
        callbacks.onSelectResident?.({ id: a.id, name: a.name, zone: a.zone });
        const text =
          pickResidentLine(a.id, "greeting", { townHour: townState.townHour, weather: townState.weather }) ||
          pickModernFallbackLine(a.id, performance.now() / 1000);
        pushBubble({ actorId: a.id, style: "speech", text, emote: "heart", durationMs: 3800, priority: 4 });
      }
    } else if (pick.pickType === "trophy" && pick.trophy) {
      callbacks.onSelectTrophy?.(pick.trophy);
    } else if (pick.pickType === "zone" && pick.zoneObj) {
      const z = pick.zoneObj;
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

  // ============================================================================
  // Viewport Summary Reporting (Frustum Visibility)
  // ============================================================================

  function getViewportSummary() {
    const hidden = typeof document !== "undefined" ? document.hidden || paused : paused;
    camera.updateMatrixWorld();
    _projScreenMat.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_projScreenMat);

    const visibleZoneSet = new Set();
    const visibleNpcIds = [];

    for (const z of Object.values(currentLayout.zones || {})) {
      const p3 = floorGridTo3D(z.centerX, z.centerY);
      _worldTmp.set(p3.x, 0.8, p3.z);
      if (_frustum.containsPoint(_worldTmp)) visibleZoneSet.add(z.id);
    }
    for (const a of actors.values()) {
      if (a.kind !== "employee") continue;
      _worldTmp.set(a.rig.root.position.x, 0.9, a.rig.root.position.z);
      if (_frustum.containsPoint(_worldTmp)) {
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
  // Main 60fps Animation, Locomotion, Staggered Monitors & 3D Projection Loop
  // ============================================================================

  function updateDragGuide() {
    if (!dragAssignGuide) {
      dragLine.visible = false;
      dragRing.visible = false;
      return;
    }
    let sx = dragAssignGuide.fromX;
    let sz = dragAssignGuide.fromZ;
    if (dragAssignGuide.employeeId && actors.has(dragAssignGuide.employeeId)) {
      const p = actors.get(dragAssignGuide.employeeId).rig.root.position;
      sx = p.x;
      sz = p.z;
    }
    const tx = dragAssignGuide.toX;
    const tz = dragAssignGuide.toZ;
    if (!Number.isFinite(sx) || !Number.isFinite(sz) || !Number.isFinite(tx) || !Number.isFinite(tz)) {
      dragLine.visible = false;
      dragRing.visible = false;
      return;
    }
    const dist = Math.hypot(tx - sx, tz - sz);
    const arcH = clamp(dist * 0.24, 0.45, 2.2);
    for (let i = 0; i < DRAG_ARC_PTS; i++) {
      const t = i / (DRAG_ARC_PTS - 1);
      dragLinePos[i * 3] = lerp(sx, tx, t);
      dragLinePos[i * 3 + 1] = 0.25 + Math.sin(t * Math.PI) * arcH;
      dragLinePos[i * 3 + 2] = lerp(sz, tz, t);
    }
    dragLineGeo.attributes.position.needsUpdate = true;
    dragLine.visible = true;
    dragRing.position.set(tx, 0.04, tz);
    const pulse = 1 + Math.sin(elapsedSec * 7.5) * 0.12;
    dragRing.scale.set(pulse, pulse, 1);
    dragRing.visible = true;
  }

  function tick(nowMs) {
    if (!running || destroyed) return;
    const dt = lastFrameMs > 0 ? clamp((nowMs - lastFrameMs) * 0.001, 0.001, 0.05) : 0.016;
    lastFrameMs = nowMs;
    elapsedSec += dt;
    skyUniforms.uTime.value = elapsedSec;

    // 1. Advance continuous 2-hour town clock smoothly
    if (townState.lastClockTickMs > 0 && townState.dayCycleMs > 0) {
      const prevPhase = townState.dayPhase;
      townState.townHour = (townState.townHour + (dt * 1000 * 24) / townState.dayCycleMs) % 24;
      townState.dayPhase = dayPhaseFromHour(townState.townHour);
      if (townState.dayPhase !== prevPhase) updateOverlayTone();
    }
    townState.lastClockTickMs = nowMs;

    // 2. Smooth 5-phase lighting & wall clock (uses MutationObserver-cached darkUi flag)
    sampleLightingTarget(townState.townHour, townState.weather, currentLayout.theme.colors, tgtLight, cachedDarkUi);
    applyLightingLerp(Math.min(1, dt * 3.6));
    clockAccum += dt;
    if (clockAccum >= 1.5) {
      clockAccum = 0;
      wallClock.update(townState.townHour);
    }

    // 3. Camera tween & OrbitControls damping
    if (camTween) {
      camTween.t += dt / camTween.duration;
      const u = Math.min(1, camTween.t);
      const ease = 1 - Math.pow(1 - u, 3);
      camera.position.lerpVectors(camTween.startPos, camTween.endPos, ease);
      controls.target.lerpVectors(camTween.startTarget, camTween.endTarget, ease);
      if (u >= 1) {
        camTween = null;
        scheduleViewportSummary();
      }
    }
    controls.update();

    // 4. Exterior ambiance & weather-driven cloud drift / sailboat bob / brisk plant sway
    if (room && !reducedMotion) {
      const ext = room.exteriorRefs;
      const w = townState.weather;
      const cloudSpeedMul = w === "breeze" || w === "sakura_wind" ? 1.95 : w === "thunder" ? 1.75 : w === "partly_cloudy" ? 1.35 : 1.0;
      const cloudScaleMul =
        w === "cloudy" || w === "overcast_mist" ? 1.30
        : w === "rain" || w === "thunder" || w === "drizzle" ? 1.38
        : w === "partly_cloudy" ? 1.15
        : 1.0;
      if (ext.cloudInst && ext.cloudInst.visible && ext.clouds.length > 0) {
        _quat.identity();
        const cnt = ext.cloudInst.count || ext.clouds.length;
        for (let ci = 0; ci < cnt; ci++) {
          const cl = ext.clouds[ci];
          _pos.set(cl.baseX + Math.sin(elapsedSec * cl.speed * cloudSpeedMul + cl.phase) * 4.2, cl.y, cl.z);
          _scale.set(cl.sx * cloudScaleMul, cl.sy * cloudScaleMul, cl.sz * cloudScaleMul);
          _m4.compose(_pos, _quat, _scale);
          ext.cloudInst.setMatrixAt(cl.idx, _m4);
        }
        ext.cloudInst.instanceMatrix.needsUpdate = true;
      }
      if (ext.sailboatInsts && ext.sailboats.length > 0) {
        for (const sb of ext.sailboats) {
          _pos.set(
            sb.baseX + Math.sin(elapsedSec * sb.speed * cloudSpeedMul + sb.phase) * 4.2,
            -1.52 + Math.sin(elapsedSec * 1.8 + sb.phase) * 0.04,
            sb.baseZ,
          );
          _euler.set(0, 0, Math.sin(elapsedSec * 1.4 + sb.phase) * 0.05);
          _quat.setFromEuler(_euler);
          _scale.set(sb.scale, sb.scale, sb.scale);
          _m4.compose(_pos, _quat, _scale);
          ext.sailboatInsts.hullInst.setMatrixAt(sb.idx, _m4);
          ext.sailboatInsts.sailInst.setMatrixAt(sb.idx, _m4);
        }
        ext.sailboatInsts.hullInst.instanceMatrix.needsUpdate = true;
        ext.sailboatInsts.sailInst.instanceMatrix.needsUpdate = true;
      }
      const windAmp =
        w === "breeze" ? 3.2
        : w === "sakura_wind" ? 2.6
        : w === "thunder" ? 2.8
        : w === "rain" ? 1.8
        : 1.0;
      const windFreq = w === "breeze" || w === "thunder" ? 2.6 : w === "sakura_wind" ? 2.1 : 1.1;
      for (const bg of ext.bambooGroups) {
        bg.group.rotation.z = Math.sin(elapsedSec * windFreq + bg.phase) * 0.016 * windAmp;
      }
      // Sway interior potted foliage briskly ONLY during breezy/windy weathers (0 CPU/GPU cost when calm!)
      const activePlantSway = w === "breeze" || w === "sakura_wind" || w === "thunder";
      if (ext.plantSwayBuckets.length > 0 && (activePlantSway || plantsNeedSwayReset)) {
        const leafAmp = activePlantSway ? (w === "breeze" ? 0.115 : w === "sakura_wind" ? 0.085 : 0.075) : 0;
        const leafFreq = w === "breeze" ? 3.4 : 2.6;
        for (let bi = 0; bi < ext.plantSwayBuckets.length; bi++) {
          const b = ext.plantSwayBuckets[bi];
          const items = b.items;
          for (let li = 0; li < items.length; li++) {
            const it = items[li];
            const sw = activePlantSway ? Math.sin(elapsedSec * leafFreq + it.phase) * leafAmp : 0;
            _pos.set(it.x, it.y, it.z);
            _swayEuler.set(it.rx + sw * 0.55, it.ry, it.rz + sw, "YXZ");
            _quat.setFromEuler(_swayEuler);
            _scale.set(it.s, it.s, it.s);
            _m4.compose(_pos, _quat, _scale);
            b.inst.setMatrixAt(li, _m4);
          }
          b.inst.instanceMatrix.needsUpdate = true;
        }
        plantsNeedSwayReset = activePlantSway;
      }
    }

    // 5. Holographic Territory Map hover & meeting glow
    if (room && room.holoRefs.group) {
      let meetingActive = false;
      for (const a of actors.values()) {
        if (a.zone === "guild_board" && !a.moving) { meetingActive = true; break; }
      }
      const hoveredStrat = hoveredPick?.pickType === "zone" && hoveredPick.zoneObj?.action === "territory_map";
      const nightBonus = townState.dayPhase === "dusk" || townState.dayPhase === "evening" || townState.dayPhase === "night" ? 0.45 : 0;
      const targetBoost = (hoveredStrat ? 1.0 : 0) + (meetingActive ? 0.52 : 0) + nightBonus;
      holoHoverBoost += (targetBoost - holoHoverBoost) * Math.min(1, dt * 5);

      if (!reducedMotion) {
        room.holoRefs.group.position.y = room.holoRefs.baseY + Math.sin(elapsedSec * 1.9) * 0.038;
        if (room.holoRefs.ring) room.holoRefs.ring.rotation.z = elapsedSec * 0.42;
      }
      const mats = room.holoRefs.mats;
      for (let i = 0; i < mats.length; i++) {
        const m = mats[i];
        const isCone = i === mats.length - 1;
        m.opacity = Math.min(0.95, (isCone ? 0.11 : 0.72) + holoHoverBoost * (isCone ? 0.09 : 0.14));
        if ("emissiveIntensity" in m) m.emissiveIntensity = 0.65 + holoHoverBoost * 0.42;
      }
    }

    // 6. Interactive Zone floor rings + Single Monitor Atlas staggered tick + Instanced Chair Swivel
    if (room) {
      for (const zh of room.zoneHighlights.values()) {
        const tgt = zh.targetOpacity > 0 ? zh.targetOpacity * (0.86 + 0.14 * Math.sin(elapsedSec * 5)) : 0;
        zh.mat.opacity += (tgt - zh.mat.opacity) * Math.min(1, dt * 10);
        zh.ring.visible = zh.mat.opacity > 0.005;
      }

      // Staggered Monitor Atlas updates (6–8fps effective: at most 1–2 slots redrawn per 80ms tick!)
      monitorAccum += dt;
      const wsList = room.workstations;
      if (monitorAccum >= 0.08 && wsList.size > 0 && room.monitorAtlas) {
        monitorAccum = 0;
        const isNight = townState.dayPhase === "night" || townState.dayPhase === "evening" || cachedDarkUi;
        const tgtEm = isNight ? 0.88 : 0.45;
        room.monitorScreenMat.emissiveIntensity += (tgtEm - room.monitorScreenMat.emissiveIntensity) * 0.28;

        let idx = 0;
        let updated = 0;
        const maxPerTick = wsList.size > 6 ? 2 : 1;
        for (const ws of wsList.values()) {
          if (idx === monitorRoundRobinIdx || (maxPerTick === 2 && idx === (monitorRoundRobinIdx + 1) % wsList.size)) {
            room.monitorAtlas.drawSlot(ws.deskIdx, ws.screenTheme, elapsedSec, Boolean(ws.occupant), townState.townHour);
            updated++;
            if (updated >= maxPerTick) break;
          }
          idx++;
        }
        room.monitorAtlas.commit();
        monitorRoundRobinIdx = (monitorRoundRobinIdx + maxPerTick) % wsList.size;
      }

      // Dirty-only instanced chair swivel updates (zero GPU matrix upload in steady state!)
      let chairsDirty = false;
      const dc = room.dynChairs;
      for (const ws of wsList.values()) {
        const ch = ws.chair;
        if (!ch) continue;
        const delta = ch.targetOffsetYaw - ch.curOffsetYaw;
        if (ch.dirty || Math.abs(delta) > 0.001) {
          ch.curOffsetYaw += delta * Math.min(1, dt * 6);
          if (Math.abs(ch.targetOffsetYaw - ch.curOffsetYaw) <= 0.001) {
            ch.curOffsetYaw = ch.targetOffsetYaw;
            ch.dirty = false;
          }
          _pos.set(ch.x, 0.42, ch.z);
          _euler.set(0, ch.restYaw + ch.curOffsetYaw, 0);
          _quat.setFromEuler(_euler);
          _scale.set(1, 1, 1);
          _m4.compose(_pos, _quat, _scale);
          dc.inst.setMatrixAt(ch.idx, _m4);
          chairsDirty = true;
        }
      }
      if (chairsDirty && dc) {
        dc.inst.instanceMatrix.needsUpdate = true;
      }
    }

    // 7. Expire stale bubbles & batch-measure any newly changed bubble dimensions ONCE before DOM writes
    for (const [aid, b] of bubblesByActor.entries()) {
      if (nowMs >= b.expiresAt) {
        bubblesByActor.delete(aid);
        const a = actors.get(aid);
        if (a?.dom) {
          a.dom.bubbleEl.style.opacity = "0";
          if (a.dom.bubbleVisible) {
            a.dom.bubbleVisible = false;
            a.dom.bubbleEl.style.visibility = "hidden";
          }
        }
      } else if (b.sizeDirty) {
        const a = actors.get(aid);
        if (a?.dom) {
          const ow = a.dom.bubbleEl.offsetWidth;
          const oh = a.dom.bubbleEl.offsetHeight;
          b.cachedW = ow > 0 ? ow : 224;
          b.cachedH = oh > 0 ? oh : 76;
          b.sizeDirty = false;
        }
      }
    }

    // 8. Update Articulated Colleagues, Shared Shadow InstancedMesh, Pathfinding, Residents & 3D Overlay Projection
    _bubbleAnchors.length = 0;
    const damp10 = Math.min(1, dt * 10);
    const damp8 = Math.min(1, dt * 8);
    let shadowIdx = 0;

    for (const a of actors.values()) {
      const r = a.rig;
      a.animPhase += dt;

      // Hover / Selected / Pinned ring feedback (auto-culled when invisible!)
      const isHovered = (hoveredPick?.pickType === "npc" || hoveredPick?.pickType === "resident") && hoveredPick.pickId === a.id;
      const isSelected = selectedNpcId === a.id || focusedNpcId === a.id;
      const isPinned = pinnedIds.has(a.id);
      const ringTgt = isSelected ? 0.85 : isHovered ? 0.68 : isPinned ? 0.42 : 0.0;
      r.hoverRingMat.opacity += (ringTgt - r.hoverRingMat.opacity) * damp10;
      r.hoverRing.visible = r.hoverRingMat.opacity > 0.005;

      // Natural periodic eye blink (every ~3.4s) & closed eyes when sleeping/napping
      const sleepy = a.sleeping || a.activity === "sleeping_mode" || a.activity === "nap";
      if (sleepy) {
        r.eyesGroup.scale.y = 0.14;
      } else {
        const bp = (elapsedSec + a.blinkPhase) % 3.45;
        const blink = bp > 1.60 && bp < 1.73 ? 1 - 0.88 * Math.sin(((bp - 1.60) / 0.13) * Math.PI) : 1;
        r.eyesGroup.scale.y = blink;
      }

      // Autonomous zero-token Resident NPC patrols & contextual bubbles
      if (a.kind === "resident" && a.residentDef) {
        const def = a.residentDef;
        if (!a.moving && nowMs >= a.nextResidentActionAt) {
          const anchor = currentLayout.residentAnchors?.find((ra) => ra.residentId === def.id);
          const patrol = anchor?.patrolSlots?.length ? anchor.patrolSlots : [];
          if (patrol.length > 1 && def.id !== "resident:tavern_keeper") {
            a.patrolIdx = (a.patrolIdx + 1) % patrol.length;
            const nextSlotId = patrol[a.patrolIdx];
            const slotObj = currentLayout.slots?.[nextSlotId];
            if (slotObj) {
              commandActorToZone(a, slotObj.zone, { preferredSlotId: nextSlotId, activity: def.defaultActivity || "stroll", run: false });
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
          const text =
            pickResidentLine(a.id, cat, {
              townHour: townState.townHour,
              weather: townState.weather,
              seed: Math.floor(nowMs / 1000),
            }) || pickModernFallbackLine(a.id, Math.floor(nowMs / 1000) + a.seed);
          if (text) {
            pushBubble({ actorId: a.id, style: "speech", text, durationMs: 4200, priority: 1 }, nowMs);
          }
          const quietKeeper = residentMode === "auto" && countRealCitizens() >= 3 && a.id === "resident:tavern_keeper";
          a.nextResidentBubbleAt = nowMs + (quietKeeper ? 38000 : 19000) + (a.seed % 14000);
        }
      }

      // Steaming mug visibility
      const showMug =
        a.kind === "employee" &&
        !sleepy &&
        (a.activity === "sit_coffee" || (a.zone === "tavern" && !a.moving));
      r.heldMug.visible = showMug;

      // Path movement or stationary articulated animation
      if (a.moving && a.pathIdx < a.path.length) {
        if (nowMs >= a.yieldUntilMs) {
          const wp = a.path[a.pathIdx];
          const dx = wp.x - a.wx;
          const dy = wp.y - a.wy;
          const dist = Math.hypot(dx, dy);
          const speed = a.running ? NPC_RUN_SPEED_PX : NPC_WALK_SPEED_PX;
          const step = speed * dt;

          if (dist <= step) {
            a.wx = wp.x;
            a.wy = wp.y;
            a.pathIdx++;
            if (a.pathIdx >= a.path.length) {
              a.moving = false;
              a.running = false;
              a.dir = a.reservation?.facing || a.dir;
              syncActorDeskOccupancy(a);
            }
          } else {
            a.wx += (dx / dist) * step;
            a.wy += (dy / dist) * step;
            a.dir = dirFromDelta(dx, dy, a.dir);
          }
        }
        const p3 = worldPxTo3D(a.wx, a.wy, currentLayout.tileSize);
        const moveDx = p3.x - r.root.position.x;
        const moveDz = p3.z - r.root.position.z;
        r.root.position.x = p3.x;
        r.root.position.z = p3.z;
        if (Math.hypot(moveDx, moveDz) > 0.0005) {
          a.yaw += shortestAngleDelta(a.yaw, Math.atan2(moveDx, moveDz)) * Math.min(1, dt * 12);
        }

        const freq = a.running ? 13.5 : 9.4;
        const stride = reducedMotion ? 0 : Math.sin(elapsedSec * freq + a.animPhase);
        const amp = a.running ? 0.72 : 0.54;
        r.pelvis.position.y += (0.52 + Math.abs(stride) * 0.036 - r.pelvis.position.y) * damp10;
        r.legL.rotation.x = stride * amp;
        r.legR.rotation.x = -stride * amp;
        r.armL.rotation.x = -stride * (amp * 0.82);
        r.armR.rotation.x = showMug ? -0.68 : stride * (amp * 0.82);
        r.armL.rotation.z = 0.06;
        r.armR.rotation.z = -0.06;
        r.torso.rotation.x += ((a.running ? 0.14 : 0.06) - r.torso.rotation.x) * damp10;
        r.head.rotation.y += (0 - r.head.rotation.y) * damp8;
      } else {
        let targetYaw = facingToYaw(a.dir);
        if (a.activity === "talking_to_player") {
          targetYaw = Math.atan2(camera.position.x - r.root.position.x, camera.position.z - r.root.position.z);
        } else if (a.companionId && actors.has(a.companionId) && a.activity === "chat_pair") {
          const cp = actors.get(a.companionId).rig.root.position;
          targetYaw = Math.atan2(cp.x - r.root.position.x, cp.z - r.root.position.z);
        }
        a.yaw += shortestAngleDelta(a.yaw, targetYaw) * Math.min(1, dt * 7);

        const isSeated =
          Boolean(a.reservation?.seated) ||
          a.activity === "work_desk" ||
          a.activity === "sit_coffee" ||
          a.activity === "nap";
        const breath = reducedMotion ? 0 : Math.sin(elapsedSec * 2.1 + a.animPhase);
        const pelvisY = isSeated ? 0.45 : 0.52;
        r.pelvis.position.y += (pelvisY + breath * 0.008 - r.pelvis.position.y) * damp10;
        r.torso.scale.y = 1 + breath * 0.015;

        const targetLegX = isSeated ? -1.36 : 0;
        r.legL.rotation.x += (targetLegX - r.legL.rotation.x) * damp10;
        r.legR.rotation.x += (targetLegX - r.legR.rotation.x) * damp10;

        if (a.urgent || a.activity === "alert_help") {
          const wave = reducedMotion ? 0 : Math.sin(elapsedSec * 12.0 + a.animPhase);
          r.pelvis.position.y += Math.abs(wave) * 0.04;
          r.armL.rotation.x += (-2.3 + wave * 0.28 - r.armL.rotation.x) * damp10;
          r.armR.rotation.x += (-2.3 - wave * 0.28 - r.armR.rotation.x) * damp10;
          r.armL.rotation.z += (0.28 - r.armL.rotation.z) * damp8;
          r.armR.rotation.z += (-0.28 - r.armR.rotation.z) * damp8;
          r.torso.rotation.x += (0 - r.torso.rotation.x) * damp8;
          r.head.rotation.y += (wave * 0.16 - r.head.rotation.y) * damp8;
        } else if (a.activity === "cheer_deliver") {
          const hop = reducedMotion ? 0 : Math.abs(Math.sin(elapsedSec * 9.5 + a.animPhase));
          r.pelvis.position.y += hop * 0.08;
          r.armL.rotation.x += (-2.55 - r.armL.rotation.x) * damp10;
          r.armR.rotation.x += (-2.55 - r.armR.rotation.x) * damp10;
          r.armL.rotation.z += (0.22 - r.armL.rotation.z) * damp8;
          r.armR.rotation.z += (-0.22 - r.armR.rotation.z) * damp8;
          r.torso.rotation.x += (-0.06 - r.torso.rotation.x) * damp8;
        } else if (sleepy) {
          r.armL.rotation.x += (-0.18 - r.armL.rotation.x) * damp8;
          r.armR.rotation.x += (-0.18 - r.armR.rotation.x) * damp8;
          r.armL.rotation.z += (0.08 - r.armL.rotation.z) * damp8;
          r.armR.rotation.z += (-0.08 - r.armR.rotation.z) * damp8;
          r.torso.rotation.x += (0.14 - r.torso.rotation.x) * damp8;
          r.head.rotation.x += (0.26 - r.head.rotation.x) * damp8;
          r.head.rotation.y += (0.12 - r.head.rotation.y) * damp8;
        } else if (a.activity === "work_desk") {
          const t1 = reducedMotion ? 0 : Math.sin(elapsedSec * 13 + a.animPhase) * 0.14;
          const t2 = reducedMotion ? 0 : Math.cos(elapsedSec * 14.5 + a.animPhase) * 0.14;
          r.armL.rotation.x += (-1.04 + t1 - r.armL.rotation.x) * damp10;
          r.armR.rotation.x += (-1.04 + t2 - r.armR.rotation.x) * damp10;
          r.armL.rotation.z += (-0.18 - r.armL.rotation.z) * damp8;
          r.armR.rotation.z += (0.18 - r.armR.rotation.z) * damp8;
          r.torso.rotation.x += (0.09 - r.torso.rotation.x) * damp8;
          r.head.rotation.x += (0.08 - r.head.rotation.x) * damp8;
          r.head.rotation.y += (Math.sin(elapsedSec * 0.85 + a.animPhase) * 0.14 - r.head.rotation.y) * damp8;
        } else if (a.activity === "read_memory") {
          const draw = reducedMotion ? 0 : Math.sin(elapsedSec * 4.8 + a.animPhase) * 0.22;
          r.armR.rotation.x += (-1.32 + draw - r.armR.rotation.x) * damp10;
          r.armR.rotation.z += (Math.cos(elapsedSec * 3.8 + a.animPhase) * 0.16 - r.armR.rotation.z) * damp10;
          r.armL.rotation.x += (-0.22 - r.armL.rotation.x) * damp8;
          r.torso.rotation.x += (0.03 - r.torso.rotation.x) * damp8;
          r.head.rotation.x += (0 - r.head.rotation.x) * damp8;
        } else {
          // Warm conversational / idle pose with subtle head-glance!
          const talking = bubblesByActor.has(a.id);
          const gest = reducedMotion ? 0 : (talking ? Math.sin(elapsedSec * 6.4 + a.animPhase) * 0.24 : breath * 0.04);
          r.armL.rotation.x += ((talking ? -0.54 : -0.14) + gest - r.armL.rotation.x) * damp10;
          r.armR.rotation.x += ((showMug ? -0.78 : (talking ? -0.48 : -0.14)) - gest * 0.6 - r.armR.rotation.x) * damp10;
          r.armL.rotation.z += (0.10 - r.armL.rotation.z) * damp8;
          r.armR.rotation.z += (-0.10 - r.armR.rotation.z) * damp8;
          r.torso.rotation.x += (0.02 - r.torso.rotation.x) * damp8;
          r.head.rotation.x += (0 - r.head.rotation.x) * damp8;
          const glance = reducedMotion ? 0 : (talking ? Math.sin(elapsedSec * 4.0 + a.animPhase) * 0.16 : Math.sin(elapsedSec * 0.65 + a.animPhase) * 0.22);
          r.head.rotation.y += (glance - r.head.rotation.y) * Math.min(1, dt * 5);
        }
      }
      r.root.rotation.y = a.yaw;

      // 3D -> 2D Viewport Projection for Bubbles, Real-Task [!] & Offscreen [!] Arrows (GPU translate3d, >=0.25px dirty skip!)
      _projVec.set(r.root.position.x, 1.78, r.root.position.z).project(camera);
      const behind = _projVec.z > 1;
      const sx = (_projVec.x * 0.5 + 0.5) * viewportW;
      const sy = (-_projVec.y * 0.5 + 0.5) * viewportH;
      const inView = !behind && sx > 14 && sx < viewportW - 14 && sy > 36 && sy < viewportH - 16;

      // Priority status badge: 1) REAL-TASK-ONLY red [!], 2) reverseQuest `💡` (no side-quest golden `?`!)
      const hasIdea = !a.urgent && Boolean(a.reverseQuest);
      const dom = a.dom;
      const badgeEl = dom.badgeEl;
      const edgeEl = dom.edgeEl;

      if (a.urgent) {
        if (inView) {
          if (badgeEl.dataset.mode !== "urgent") {
            badgeEl.dataset.mode = "urgent";
            badgeEl.className = "vega-o3d-badge kind-urgent";
            badgeEl.textContent = "[!] 待处理";
          }
          if (!dom.badgeVisible) {
            dom.badgeVisible = true;
            badgeEl.style.display = "inline-flex";
          }
          const by = sy - 8;
          if (!(Math.abs(sx - dom.badgeX) < 0.25 && Math.abs(by - dom.badgeY) < 0.25)) {
            dom.badgeX = sx;
            dom.badgeY = by;
            badgeEl.style.transform = `translate3d(${sx.toFixed(1)}px,${by.toFixed(1)}px,0) translate(-50%,-100%)`;
          }
          if (dom.edgeVisible) {
            dom.edgeVisible = false;
            edgeEl.style.display = "none";
          }
        } else {
          if (dom.badgeVisible) {
            dom.badgeVisible = false;
            badgeEl.style.display = "none";
          }
          // Offscreen clickable directional [!] arrow clamped cleanly to viewport perimeter
          const cx = viewportW * 0.5;
          const cy = viewportH * 0.5;
          let dx = sx - cx;
          let dy = sy - cy;
          if (behind) { dx = -dx; dy = -dy; }
          const ang = Math.atan2(dy, dx);
          const padX = Math.max(58, Math.min(82, viewportW * 0.14));
          const padY = Math.max(30, Math.min(46, viewportH * 0.14));
          const halfW = Math.max(10, cx - padX);
          const halfH = Math.max(10, cy - padY);
          const cos = Math.cos(ang);
          const sin = Math.sin(ang);
          const tEdge = Math.min(
            Math.abs(cos) > 0.001 ? halfW / Math.abs(cos) : 1e6,
            Math.abs(sin) > 0.001 ? halfH / Math.abs(sin) : 1e6,
          );
          const ex = clamp(cx + cos * tEdge, padX, viewportW - padX);
          const ey = clamp(cy + sin * tEdge, padY, viewportH - padY);
          if (edgeEl.dataset.name !== a.name) {
            edgeEl.dataset.name = a.name;
            edgeEl.textContent = "";
            const chev = document.createElement("span");
            chev.className = "vega-o3d-edge-chevron";
            chev.textContent = "▶";
            const txt = document.createElement("span");
            txt.textContent = `[!] ${a.name}`;
            edgeEl.appendChild(chev);
            edgeEl.appendChild(txt);
            dom.edgeDeg = NaN;
          }
          const deg = (ang * 180) / Math.PI;
          if (!(Math.abs(deg - dom.edgeDeg) < 0.25)) {
            dom.edgeDeg = deg;
            edgeEl.firstChild.style.transform = `rotate(${deg.toFixed(1)}deg)`;
          }
          if (!dom.edgeVisible) {
            dom.edgeVisible = true;
            edgeEl.style.display = "inline-flex";
          }
          if (!(Math.abs(ex - dom.edgeX) < 0.25 && Math.abs(ey - dom.edgeY) < 0.25)) {
            dom.edgeX = ex;
            dom.edgeY = ey;
            edgeEl.style.transform = `translate3d(${ex.toFixed(1)}px,${ey.toFixed(1)}px,0) translate(-50%,-50%)`;
          }
        }
      } else if (hasIdea && inView) {
        if (dom.edgeVisible) {
          dom.edgeVisible = false;
          edgeEl.style.display = "none";
        }
        if (badgeEl.dataset.mode !== "idea") {
          badgeEl.dataset.mode = "idea";
          badgeEl.className = "vega-o3d-badge kind-idea";
          badgeEl.textContent = "💡 有建议";
        }
        if (!dom.badgeVisible) {
          dom.badgeVisible = true;
          badgeEl.style.display = "inline-flex";
        }
        const by = sy - 8;
        if (!(Math.abs(sx - dom.badgeX) < 0.25 && Math.abs(by - dom.badgeY) < 0.25)) {
          dom.badgeX = sx;
          dom.badgeY = by;
          badgeEl.style.transform = `translate3d(${sx.toFixed(1)}px,${by.toFixed(1)}px,0) translate(-50%,-100%)`;
        }
      } else {
        if (dom.badgeVisible) {
          dom.badgeVisible = false;
          badgeEl.style.display = "none";
        }
        if (dom.edgeVisible) {
          dom.edgeVisible = false;
          edgeEl.style.display = "none";
        }
      }

      const activeBubble = bubblesByActor.get(a.id);
      if (activeBubble && inView) {
        if (!dom.bubbleVisible) {
          dom.bubbleVisible = true;
          dom.bubbleEl.style.visibility = "visible";
        }
        const badgeLift = (a.urgent || hasIdea) ? 38 : 10;
        const slotIdx = _bubbleAnchors.length;
        let anchorObj = _bubbleAnchorPool[slotIdx];
        if (!anchorObj) {
          anchorObj = { actor: null, x: 0, y: 0, w: 224, h: 76 };
          _bubbleAnchorPool.push(anchorObj);
        }
        anchorObj.actor = a;
        anchorObj.x = sx;
        anchorObj.y = sy - badgeLift;
        anchorObj.w = activeBubble.cachedW || 224;
        anchorObj.h = activeBubble.cachedH || 76;
        _bubbleAnchors.push(anchorObj);
      } else if (dom.bubbleVisible) {
        dom.bubbleVisible = false;
        dom.bubbleEl.style.visibility = "hidden";
      }

      if (shadowIdx < MAX_ACTOR_SHADOWS) {
        _pos.set(r.root.position.x, 0.014, r.root.position.z);
        _scale.set(1, 1, 1);
        _m4.compose(_pos, _shadowQuat, _scale);
        actorShadowInst.setMatrixAt(shadowIdx++, _m4);
      }
    }
    actorShadowInst.count = shadowIdx;
    actorShadowInst.visible = shadowIdx > 0;
    if (shadowIdx > 0) actorShadowInst.instanceMatrix.needsUpdate = true;

    // Pairwise screen-space anti-overlap for simultaneous multi-line speech bubbles
    // Note: `.vega-o3d-bubble` uses `transform: translate(-50%, -100%)`, so `(x, y)` is bottom-center.
    if (_bubbleAnchors.length > 0) {
      const GAP_X = 10;
      const GAP_Y = 10;
      const PAD_EDGE = 12;
      const HUD_TOP_CLEAR = 58;
      const HUD_BOT_CLEAR = 84;
      // Place lowest anchors first so upper bubbles stack cleanly above them
      _bubbleAnchors.sort((a, b) => (b.y - a.y) || (a.x - b.x));
      const overlapsAny = (candX, candY, candW, candH, count) => {
        for (let j = 0; j < count; j++) {
          const p = _bubbleAnchors[j];
          const horiz = Math.abs(candX - p.x) < (candW + p.w) * 0.5 + GAP_X;
          if (!horiz) continue;
          const vert = candY > p.y - p.h - GAP_Y && candY - candH < p.y + GAP_Y;
          if (vert) return p;
        }
        return null;
      };
      for (let i = 0; i < _bubbleAnchors.length; i++) {
        const cur = _bubbleAnchors[i];
        const halfW = cur.w * 0.5;
        const minX = PAD_EDGE + halfW;
        const maxX = Math.max(minX, viewportW - PAD_EDGE - halfW);
        const minY = HUD_TOP_CLEAR + cur.h;
        const maxY = Math.max(minY, viewportH - HUD_BOT_CLEAR);
        cur.x = clamp(cur.x, minX, maxX);
        cur.y = clamp(cur.y, minY, maxY);

        let guard = 0;
        let hit = overlapsAny(cur.x, cur.y, cur.w, cur.h, i);
        while (hit && guard++ < 12) {
          const liftY = hit.y - hit.h - GAP_Y;
          if (liftY >= minY) {
            cur.y = liftY;
          } else {
            // Vertical headroom reached top HUD — try shifting horizontally left or right beside blocker
            const leftX = hit.x - (hit.w + cur.w) * 0.5 - GAP_X;
            const rightX = hit.x + (hit.w + cur.w) * 0.5 + GAP_X;
            const preferLeft = cur.x <= hit.x || rightX > maxX;
            const firstX = preferLeft ? leftX : rightX;
            const secondX = preferLeft ? rightX : leftX;
            if (firstX >= minX && firstX <= maxX && !overlapsAny(firstX, cur.y, cur.w, cur.h, i)) {
              cur.x = firstX;
              break;
            }
            if (secondX >= minX && secondX <= maxX && !overlapsAny(secondX, cur.y, cur.w, cur.h, i)) {
              cur.x = secondX;
              break;
            }
            // Fall back to shifting left/right even if needing one more vertical pass
            if (firstX >= minX && firstX <= maxX) {
              cur.x = firstX;
            } else if (secondX >= minX && secondX <= maxX) {
              cur.x = secondX;
            } else {
              cur.y = minY;
              break;
            }
          }
          hit = overlapsAny(cur.x, cur.y, cur.w, cur.h, i);
        }
        cur.x = clamp(cur.x, minX, maxX);
        cur.y = clamp(cur.y, minY, maxY);
        const bDom = cur.actor.dom;
        // Skip compositor invalidation when projected position shifted by < 0.25px!
        if (!(Math.abs(cur.x - bDom.bubbleX) < 0.25 && Math.abs(cur.y - bDom.bubbleY) < 0.25)) {
          bDom.bubbleX = cur.x;
          bDom.bubbleY = cur.y;
          bDom.bubbleEl.style.transform = `translate3d(${cur.x.toFixed(1)}px,${cur.y.toFixed(1)}px,0) translate(-50%,-100%)`;
        }
      }
    }

    // 9. Update zero-GC instanced particles & drag guide
    updateParticles(dt, nowMs);
    updateDragGuide();

    renderer.render(scene, camera);
    rafId = requestAnimationFrame(tick);
  }

  function startLoop() {
    if (running || destroyed || paused) return;
    running = true;
    lastFrameMs = 0;
    rafId = requestAnimationFrame(tick);
  }

  function stopLoop() {
    running = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  // ============================================================================
  // Navigation, Zoom, Resize & Lifecycle Events
  // ============================================================================

  function flyToNpc(employeeId) {
    const a = actors.get(employeeId);
    if (!a) return;
    const p = a.rig.root.position;
    // Slight +X offset leaves colleague framed cleanly even when a right-side chat drawer is open
    const target = new THREE.Vector3(p.x + 0.65, 0.92, p.z + 0.10);
    const pos = new THREE.Vector3(p.x + 6.4, 6.2, p.z + 7.2);
    flyCameraTo(pos, target, 0.78);
  }

  function flyToZone(zone) {
    const zInfo = currentLayout.zones?.[zone];
    if (!zInfo) return;
    const c3 = floorGridTo3D(zInfo.centerX, zInfo.centerY);
    const target = new THREE.Vector3(c3.x, 0.90, c3.z);
    const pos = new THREE.Vector3(c3.x + 7.6, 7.6, c3.z + 8.4);
    flyCameraTo(pos, target, 0.80);
  }

  function flyToPreset(preset) {
    const pose = computePresetPose(preset);
    flyCameraTo(pose.pos, pose.target, 0.82);
  }

  function resetCamera(animate = false) {
    const pose = computePresetPose("overview");
    flyCameraTo(pose.pos, pose.target, animate ? 0.76 : 0);
  }

  function zoomBy(factor, opts = {}) {
    const f = Number(factor);
    if (!Number.isFinite(f) || f <= 0) return;
    const offset = camera.position.clone().sub(controls.target);
    const curDist = offset.length();
    const nextDist = clamp(curDist / f, controls.minDistance, controls.maxDistance);
    offset.setLength(nextDist);
    const nextPos = controls.target.clone().add(offset);
    flyCameraTo(nextPos, controls.target.clone(), opts?.animate === false ? 0 : 0.28);
  }

  function getCamera() {
    const grid = world3DToFloorGrid(controls.target.x, controls.target.z);
    const dist = camera.position.distanceTo(controls.target);
    const baseDist = 28.5;
    return {
      style: "3d",
      pos: [
        Number(camera.position.x.toFixed(4)),
        Number(camera.position.y.toFixed(4)),
        Number(camera.position.z.toFixed(4)),
      ],
      target: [
        Number(controls.target.x.toFixed(4)),
        Number(controls.target.y.toFixed(4)),
        Number(controls.target.z.toFixed(4)),
      ],
      x: grid.gx * currentLayout.tileSize,
      y: grid.gy * currentLayout.tileSize,
      scale: Number(clamp(baseDist / Math.max(1, dist), 0.5, 4.0).toFixed(3)),
    };
  }

  function restoreCamera(camState, opts = {}) {
    const shouldAnimate = opts?.animate !== false;
    const rawDur = Number(opts?.duration);
    const durationSec = !shouldAnimate
      ? 0
      : Number.isFinite(rawDur)
        ? (rawDur > 10 ? rawDur / 1000 : Math.max(0, rawDur))
        : 0.46;
    if (!camState || typeof camState !== "object" || (camState.style && camState.style !== "3d")) {
      resetCamera(shouldAnimate);
      return;
    }
    const p = camState.pos;
    const t = camState.target;
    if (
      !Array.isArray(p) || p.length < 3 ||
      !Array.isArray(t) || t.length < 3 ||
      !Number.isFinite(Number(p[0])) || !Number.isFinite(Number(p[1])) || !Number.isFinite(Number(p[2])) ||
      !Number.isFinite(Number(t[0])) || !Number.isFinite(Number(t[1])) || !Number.isFinite(Number(t[2]))
    ) {
      resetCamera(shouldAnimate);
      return;
    }
    const endPos = new THREE.Vector3(Number(p[0]), Number(p[1]), Number(p[2]));
    const endTarget = new THREE.Vector3(Number(t[0]), Number(t[1]), Number(t[2]));
    flyCameraTo(endPos, endTarget, durationSec);
  }

  function resize() {
    if (destroyed) return;
    const rect = host.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || host.clientWidth || 640));
    const h = Math.max(1, Math.round(rect.height || host.clientHeight || 360));
    viewportW = w;
    viewportH = h;
    renderer.setPixelRatio(Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    cachedCanvasRect = rect.width > 0 && rect.height > 0
      ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
      : null;
    canvasRectDirty = !cachedCanvasRect;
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

  function onContextLost(e) {
    e.preventDefault();
    stopLoop();
  }
  function onContextRestored() {
    if (!destroyed && !paused) startLoop();
  }

  const reducedMotionQuery = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  function onReducedMotionChange(e) {
    reducedMotion = Boolean(e?.matches);
  }

  let resizeObserver = null;
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => {
      if (!destroyed) resize();
    });
    resizeObserver.observe(host);
  }

  let themeObserver = null;
  if (typeof MutationObserver !== "undefined" && typeof document !== "undefined" && document.documentElement) {
    themeObserver = new MutationObserver(() => {
      cachedDarkUi = isInkDarkTheme();
      updateOverlayTone();
      sampleLightingTarget(townState.townHour, townState.weather, currentLayout.theme.colors, tgtLight, cachedDarkUi);
      applyLightingLerp(1.0);
      if (!paused && !destroyed && room) {
        try { renderer.render(scene, camera); } catch {}
      }
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  }

  renderer.domElement.addEventListener("pointermove", onPointerMove, { passive: true });
  renderer.domElement.addEventListener("pointerleave", onPointerLeave);
  renderer.domElement.addEventListener("pointerdown", onPointerDown);
  renderer.domElement.addEventListener("pointerup", onPointerUp);
  renderer.domElement.addEventListener("wheel", onWheelCancelTween, { passive: true });
  renderer.domElement.addEventListener("webglcontextlost", onContextLost);
  renderer.domElement.addEventListener("webglcontextrestored", onContextRestored);
  if (typeof window !== "undefined") {
    window.addEventListener("scroll", markCanvasRectDirty, { passive: true, capture: true });
    window.addEventListener("resize", markCanvasRectDirty, { passive: true });
  }
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }
  reducedMotionQuery?.addEventListener?.("change", onReducedMotionChange);

  // Boot initial room, residents & camera
  mountRoom(currentLayout);
  syncResidents();
  resize();
  resetCamera(false);
  if (typeof document === "undefined" || !document.hidden) {
    startLoop();
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    stopLoop();
    clearTimeout(viewportDebounceTimer);
    if (hoverThrottleTimer) {
      clearTimeout(hoverThrottleTimer);
      hoverThrottleTimer = 0;
    }
    for (const s of activeScripts) {
      for (const tid of s.timers) clearTimeout(tid);
    }
    activeScripts.length = 0;

    controls.removeEventListener("start", onControlsStart);
    controls.removeEventListener("end", onControlsEnd);
    renderer.domElement.removeEventListener("pointermove", onPointerMove);
    renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
    renderer.domElement.removeEventListener("pointerdown", onPointerDown);
    renderer.domElement.removeEventListener("pointerup", onPointerUp);
    renderer.domElement.removeEventListener("wheel", onWheelCancelTween);
    renderer.domElement.removeEventListener("webglcontextlost", onContextLost);
    renderer.domElement.removeEventListener("webglcontextrestored", onContextRestored);
    if (typeof window !== "undefined") {
      window.removeEventListener("scroll", markCanvasRectDirty, true);
      window.removeEventListener("resize", markCanvasRectDirty);
    }
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    }
    reducedMotionQuery?.removeEventListener?.("change", onReducedMotionChange);
    resizeObserver?.disconnect();
    themeObserver?.disconnect();

    for (const id of [...actors.keys()]) removeActor(id);
    anchors.clear();
    bubblesByActor.clear();

    if (room) {
      roomHostGroup.remove(room.root);
      room.bag.disposeAll();
      room = null;
    }
    trophyBag.disposeAll();
    persistentBag.disposeAll();
    try { envRT.dispose(); } catch {}
    try { controls.dispose(); } catch {}
    try { renderer.dispose(); } catch {}

    renderer.domElement.remove();
    overlayEl.remove();
    if (patchedHostPosition) host.style.position = prevPositionStyle;
  }

  // ============================================================================
  // Public OfficeEngineAPI (100% Contract Compliant)
  // ============================================================================

  return {
    get style() {
      return "3d";
    },
    applySnapshot,
    applyEvent,
    playEncounterScript,
    triggerBoardReactions,
    triggerFireworks,
    triggerConfetti,
    setLayout,
    getLayout() {
      return currentLayout;
    },
    flyToNpc,
    flyToZone,
    flyToPreset,
    resetCamera,
    restoreCamera,
    zoomBy,
    getCamera,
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
      let fromX = Number.isFinite(guide.fromX) ? worldPxTo3D(guide.fromX, guide.fromY ?? 0, currentLayout.tileSize).x : NaN;
      let fromZ = Number.isFinite(guide.fromY) ? worldPxTo3D(guide.fromX ?? 0, guide.fromY, currentLayout.tileSize).z : NaN;
      if (guide.employeeId && actors.has(guide.employeeId)) {
        const p = actors.get(guide.employeeId).rig.root.position;
        fromX = p.x;
        fromZ = p.z;
      }
      let toX = Number.isFinite(guide.toX) ? worldPxTo3D(guide.toX, guide.toY ?? 0, currentLayout.tileSize).x : NaN;
      let toZ = Number.isFinite(guide.toY) ? worldPxTo3D(guide.toX ?? 0, guide.toY, currentLayout.tileSize).z : NaN;
      if (Number.isFinite(guide.clientX) && Number.isFinite(guide.clientY)) {
        const rect = getCanvasRect();
        if (rect && rect.width > 0 && rect.height > 0) {
          _pointerNdc.x = ((guide.clientX - rect.left) / rect.width) * 2 - 1;
          _pointerNdc.y = -((guide.clientY - rect.top) / rect.height) * 2 + 1;
          _raycaster.setFromCamera(_pointerNdc, camera);
          if (_raycaster.ray.intersectPlane(_floorPlane, _floorHit)) {
            toX = clamp(_floorHit.x, -FLOOR_HALF_W, FLOOR_HALF_W);
            toZ = clamp(_floorHit.z, -FLOOR_HALF_D, FLOOR_HALF_D);
          }
        }
      }
      if (Number.isFinite(fromX) && Number.isFinite(fromZ) && Number.isFinite(toX) && Number.isFinite(toZ)) {
        dragAssignGuide = { employeeId: guide.employeeId || null, fromX, fromZ, toX, toZ };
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
        style: "3d",
        groupId: currentLayout.groupId,
        layoutSeed: currentLayout.layoutSeed,
        archetypeId: currentLayout.archetypeId,
        themeId: currentLayout.themeId,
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
      lastFrameMs = 0;
      townState.lastClockTickMs = 0;
      monitorAccum = 0;
      if (hoverThrottleTimer) {
        clearTimeout(hoverThrottleTimer);
        hoverThrottleTimer = 0;
      }
      emitViewportSummaryNow();
    },
    resume() {
      paused = false;
      lastFrameMs = 0;
      townState.lastClockTickMs = 0;
      monitorAccum = 0;
      cachedDarkUi = isInkDarkTheme();
      canvasRectDirty = true;
      updateOverlayTone();
      if (typeof document === "undefined" || !document.hidden) startLoop();
      emitViewportSummaryNow();
    },
    destroy,
  };
}
