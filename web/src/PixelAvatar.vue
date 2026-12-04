<script>
import { ref as createModuleRef } from "vue";

// Track the most recently chosen clip per role across instances so different employees with the same role vary too.
const lastClipByRole = new Map();

// Single site-wide IntersectionObserver shared only by animated (animate === true) PixelAvatar instances.
let sharedObserver = null;
const visibilityCallbacks = new WeakMap();

function observeVisibility(el, cb) {
  if (typeof IntersectionObserver !== "function" || !el) return false;
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const listener = visibilityCallbacks.get(entry.target);
        if (listener) listener(entry.isIntersecting);
      }
    });
  }
  visibilityCallbacks.set(el, cb);
  sharedObserver.observe(el);
  return true;
}

function unobserveVisibility(el) {
  if (!el) return;
  visibilityCallbacks.delete(el);
  sharedObserver?.unobserve(el);
}

// Single shared theme tracker so cached static SVG <img> backgrounds stay in sync with light / ink-dark theme switches.
const readDocumentTheme = () =>
  typeof document !== "undefined" && document.documentElement?.getAttribute("data-theme") === "ink-dark"
    ? "ink-dark"
    : "light";
const activeTheme = createModuleRef(readDocumentTheme());
let themeObserver = null;

function ensureThemeObserver() {
  if (themeObserver || typeof MutationObserver !== "function" || typeof document === "undefined" || !document.documentElement) return;
  activeTheme.value = readDocumentTheme();
  themeObserver = new MutationObserver(() => {
    const next = readDocumentTheme();
    if (activeTheme.value !== next) activeTheme.value = next;
  });
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
}

const SVG_NS = "http://www.w3.org/2000/svg";
const FORWARD_ARMS = new Set(["forward", "forwardLow", "forwardHigh"]);
const BLEND_MS = 260;

function formatTransform(x, y, rot, sx, sy, px, py) {
  const rx = Math.round(x * 100) / 100;
  const ry = Math.round(y * 100) / 100;
  const r = Math.round(rot * 100) / 100;
  const csx = Math.round(sx * 1000) / 1000;
  const csy = Math.round(sy * 1000) / 1000;
  if (rx === 0 && ry === 0 && r === 0 && csx === 1 && csy === 1) return "";
  const parts = [];
  if (rx !== 0 || ry !== 0) parts.push(`translate(${rx} ${ry})`);
  if (r !== 0 || csx !== 1 || csy !== 1) {
    parts.push(`translate(${px} ${py})`);
    if (r !== 0) parts.push(`rotate(${r})`);
    if (csx !== 1 || csy !== 1) parts.push(`scale(${csx} ${csy})`);
    parts.push(`translate(${-px} ${-py})`);
  }
  return parts.join(" ");
}

function setGroupPaths(groupEl, cacheKey, layers) {
  if (!groupEl) return;
  if (groupEl._paintKey === cacheKey) return;
  groupEl._paintKey = cacheKey;
  if (!layers || !layers.length) {
    groupEl.textContent = "";
    return;
  }
  const frag = document.createDocumentFragment();
  for (let i = 0; i < layers.length; i++) {
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", layers[i].d);
    path.setAttribute("fill", layers[i].fill);
    frag.appendChild(path);
  }
  groupEl.textContent = "";
  groupEl.appendChild(frag);
}

function applyGroupTransform(groupEl, tfStr, opacity) {
  if (!groupEl) return;
  if (groupEl._tf !== tfStr) {
    groupEl._tf = tfStr;
    if (tfStr) groupEl.setAttribute("transform", tfStr);
    else groupEl.removeAttribute("transform");
  }
  const opStr = opacity >= 0.995 ? "" : opacity <= 0.005 ? "0" : opacity.toFixed(3);
  if (groupEl._op !== opStr) {
    groupEl._op = opStr;
    if (opStr) groupEl.setAttribute("opacity", opStr);
    else groupEl.removeAttribute("opacity");
  }
}
</script>
<script setup vapor>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  PART_PIVOTS,
  PIXEL_GRID_SIZE,
  blendStates,
  computeAirborneCamera,
  evaluateClipAt,
  evaluateIdleAt,
  getAvatarBadgeColors,
  getFxLayerPaths,
  getPartLayerPaths,
  getPixelAvatarImageUrl,
  getPixelSprite,
  pickRandomAnimation,
} from "./pixel-avatar.js";

const props = defineProps({ role: String, hex: String, animate: Boolean, clip: String });
const emit = defineEmits(["clip"]);
const sprite = computed(() => getPixelSprite(props.role));
const badgeColors = computed(() => getAvatarBadgeColors(props.hex || "#3878fb"));
const color = computed(() => badgeColors.value.color);
const bgColor = computed(() => badgeColors.value.bg);
const activeClipId = ref("idle");
const frameIndex = ref(0);
const staticSrc = computed(() => (props.animate ? "" : getPixelAvatarImageUrl(sprite.value.id, color.value, activeTheme.value)));
const root = ref(null);
const playing = ref(false);
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

let rafId = 0;
let onScreen = true;
let observedEl = null;
let lastOwnClipId = "";
let layerMap = null;

// Continuous 60fps animation state machine:
// mode: "idle" | "blend_in" | "clip" | "blend_out"
let mode = "idle";
let phaseStart = 0;
let idleRestDuration = 2200;
let activeClipObj = null;
let blendFromState = null;
let blendToState = null;
let lastRenderedState = null;

function nowMs() {
  return typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();
}

function getLayerMap() {
  const svgEl = root.value;
  if (!svgEl) return null;
  if (layerMap && layerMap._svg === svgEl) return layerMap;
  layerMap = {
    _svg: svgEl,
    shadow: svgEl.querySelector('[data-layer="shadow"]'),
    body: svgEl.querySelector('[data-layer="body"]'),
    backProp: svgEl.querySelector('[data-layer="backProp"]'),
    armLBack: svgEl.querySelector('[data-layer="armLBack"]'),
    armRBack: svgEl.querySelector('[data-layer="armRBack"]'),
    legL: svgEl.querySelector('[data-layer="legL"]'),
    legR: svgEl.querySelector('[data-layer="legR"]'),
    torso: svgEl.querySelector('[data-layer="torso"]'),
    head: svgEl.querySelector('[data-layer="head"]'),
    armLFront: svgEl.querySelector('[data-layer="armLFront"]'),
    armRFront: svgEl.querySelector('[data-layer="armRFront"]'),
    prop: svgEl.querySelector('[data-layer="prop"]'),
    fx: svgEl.querySelector('[data-layer="fx"]'),
    fx2: svgEl.querySelector('[data-layer="fx2"]'),
  };
  return layerMap;
}

function paintState(state) {
  const layers = getLayerMap();
  if (!layers || !state) return;
  lastRenderedState = state;

  const sp = sprite.value;
  const col = color.value;
  const angle = state.angle === "side" || state.angle === "back" ? state.angle : "front";
  const pivots = PART_PIVOTS[angle] || PART_PIVOTS.front;
  const petrify = !!state.petrify;
  const facingFlip = state.facing === "left" ? -1 : 1;
  const turnScaleX = state.turnScaleX ?? 1;

  // 1. Soft elliptical ground shadow
  const sh = state.shadowState || { x: 0, y: 0, sx: 1, sy: 1, opacity: 1 };
  const shScaleX = (sh.sx ?? 1) * (angle === "side" ? 0.88 : 1);
  applyGroupTransform(
    layers.shadow,
    formatTransform(sh.x ?? 0, sh.y ?? 0, 0, shScaleX, sh.sy ?? 1, pivots.shadow[0], pivots.shadow[1]),
    sh.opacity ?? 1,
  );

  // 2. Whole-body group (feet pivot, facing flip, smooth 2.5D turn squeeze & airborne top-headroom camera)
  const b = state.body || { x: 0, y: 0, rot: 0, sx: 1, sy: 1, opacity: 1 };
  const cam = computeAirborneCamera(sp.id, state, pivots.body[1]);
  applyGroupTransform(
    layers.body,
    formatTransform(
      b.x ?? 0,
      cam.y,
      b.rot ?? 0,
      (b.sx ?? 1) * cam.scale * facingFlip * turnScaleX,
      (b.sy ?? 1) * cam.scale,
      pivots.body[0],
      pivots.body[1],
    ),
    b.opacity ?? 1,
  );

  // Helper to paint one anatomical part into a slot
  const paintPart = (slotEl, partName, partState) => {
    if (!partState || !partState.visible || (partState.opacity ?? 1) <= 0.02) {
      setGroupPaths(slotEl, "", null);
      applyGroupTransform(slotEl, "", 0);
      return;
    }
    const cacheKey = `${sp.id}|${col}|${angle}|${partName}|${partState.variant}|${petrify ? 1 : 0}`;
    const paths = getPartLayerPaths(sp.id, col, angle, partName, partState.variant, petrify);
    setGroupPaths(slotEl, cacheKey, paths);
    const pv = pivots[partName] || [32, 36];
    const sx = (partState.sx ?? 1) * (partState.flip ? -1 : 1);
    applyGroupTransform(
      slotEl,
      formatTransform(partState.x ?? partState.dx ?? 0, partState.y ?? partState.dy ?? 0, partState.rot ?? 0, sx, partState.sy ?? 1, pv[0], pv[1]),
      partState.opacity ?? 1,
    );
  };

  // 3. Legs, Torso, Head
  paintPart(layers.legL, "legL", state.legL);
  paintPart(layers.legR, "legR", state.legR);
  paintPart(layers.torso, "torso", state.torso);
  paintPart(layers.head, "head", state.head);

  // 4. Arms routed into angle-accurate front/back Z-order slots
  const armLInFront = (angle === "front" && FORWARD_ARMS.has(state.armL?.variant))
    || (angle === "back" && !FORWARD_ARMS.has(state.armL?.variant));
  const armRInFront = angle === "side"
    || (angle === "front" && FORWARD_ARMS.has(state.armR?.variant))
    || (angle === "back" && !FORWARD_ARMS.has(state.armR?.variant));

  paintPart(armLInFront ? layers.armLFront : layers.armLBack, "armL", state.armL);
  paintPart(armLInFront ? layers.armLBack : layers.armLFront, "armL", null);
  paintPart(armRInFront ? layers.armRFront : layers.armRBack, "armR", state.armR);
  paintPart(armRInFront ? layers.armRBack : layers.armRFront, "armR", null);

  // 5. Props (backProp + front/back Z-order prop)
  const propIsBack = state.propZ === "back" || state.prop?.z === "back";
  if (state.backProp?.visible) {
    paintPart(layers.backProp, "backProp", state.backProp);
    paintPart(layers.prop, "prop", state.prop);
  } else if (propIsBack) {
    paintPart(layers.backProp, "prop", state.prop);
    paintPart(layers.prop, "prop", null);
  } else {
    paintPart(layers.backProp, "backProp", null);
    paintPart(layers.prop, "prop", state.prop);
  }

  // 6. Luminous FX & FX2 overlays (outside body facing flip, smooth continuous trajectories)
  const paintFx = (slotEl, fxState, pivotKey) => {
    if (!fxState || !fxState.visible || !fxState.matrix || (fxState.opacity ?? 1) <= 0.02) {
      setGroupPaths(slotEl, "", null);
      applyGroupTransform(slotEl, "", 0);
      return;
    }
    const cacheKey = `fx|${sp.id}|${col}|${fxState.key}`;
    const paths = getFxLayerPaths(sp.id, col, fxState.key, fxState.matrix);
    setGroupPaths(slotEl, cacheKey, paths);
    const pv = pivots[pivotKey] || [32, 22];
    applyGroupTransform(
      slotEl,
      formatTransform(fxState.x ?? 0, fxState.y ?? 0, fxState.rot ?? 0, fxState.sx ?? 1, fxState.sy ?? 1, pv[0], pv[1]),
      fxState.opacity ?? 1,
    );
  };
  paintFx(layers.fx, state.fxLayer, "fx");
  paintFx(layers.fx2, state.fx2Layer, "fx2");
}

function chooseClip() {
  const clips = sprite.value.animations;
  if (props.clip) {
    const forced = clips.find((item) => item.id === props.clip);
    if (forced) return forced;
  }
  const peerClip = lastClipByRole.get(sprite.value.id);
  const filtered = clips.filter((item) => item.id !== lastOwnClipId && item.id !== peerClip);
  const picked = filtered.length
    ? filtered[Math.floor(Math.random() * filtered.length)]
    : pickRandomAnimation(sprite.value.id, lastOwnClipId);
  lastOwnClipId = picked.id;
  lastClipByRole.set(sprite.value.id, picked.id);
  return picked;
}

function beginClip(clipObj, now) {
  activeClipObj = clipObj;
  activeClipId.value = clipObj.id;
  frameIndex.value = 0;
  emit("clip", { id: clipObj.id, name: clipObj.name });

  blendFromState = lastRenderedState || evaluateIdleAt(sprite.value, 0);
  blendToState = evaluateClipAt(clipObj, 0);
  mode = "blend_in";
  phaseStart = now;
  paintState(blendFromState);
}

function beginIdleRest(now, shortRest = false) {
  activeClipObj = null;
  activeClipId.value = "idle";
  frameIndex.value = 0;
  // Calm, natural 1.8–2.8s breathing rest between whimsical gags (shorter 950ms when looping a forced preview clip).
  idleRestDuration = shortRest ? 950 : (1800 + Math.round(Math.random() * 1000));
  mode = "idle";
  phaseStart = now;
}

function tick(now) {
  if (!playing.value) {
    rafId = 0;
    return;
  }
  const elapsed = Math.max(0, now - phaseStart);

  if (mode === "blend_in") {
    if (elapsed >= BLEND_MS) {
      mode = "clip";
      phaseStart = now;
      const state = evaluateClipAt(activeClipObj, 0);
      if (frameIndex.value !== state.frameIndex) frameIndex.value = state.frameIndex;
      paintState(state);
    } else {
      paintState(blendStates(blendFromState, blendToState, elapsed / BLEND_MS));
    }
  } else if (mode === "clip") {
    const totalMs = activeClipObj.totalMs || activeClipObj.durations.reduce((a, b) => a + b, 0);
    if (elapsed >= totalMs) {
      blendFromState = evaluateClipAt(activeClipObj, totalMs);
      blendToState = evaluateIdleAt(sprite.value, 0);
      mode = "blend_out";
      phaseStart = now;
      paintState(blendFromState);
    } else {
      const state = evaluateClipAt(activeClipObj, elapsed);
      if (frameIndex.value !== state.frameIndex) frameIndex.value = state.frameIndex;
      paintState(state);
    }
  } else if (mode === "blend_out") {
    if (elapsed >= BLEND_MS) {
      beginIdleRest(now, !!props.clip);
      paintState(evaluateIdleAt(sprite.value, 0));
    } else {
      paintState(blendStates(blendFromState, blendToState, elapsed / BLEND_MS));
    }
  } else {
    // Calm 60fps breathing + blinking idle rest
    if (elapsed >= idleRestDuration) {
      beginClip(chooseClip(), now);
    } else {
      paintState(evaluateIdleAt(sprite.value, elapsed));
    }
  }

  rafId = requestAnimationFrame(tick);
}

function stopLoop() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  playing.value = false;
  activeClipObj = null;
  activeClipId.value = "idle";
  frameIndex.value = 0;
  mode = "idle";
}

function detachObserver() {
  if (!observedEl) return;
  unobserveVisibility(observedEl);
  observedEl = null;
}

function attachObserver() {
  const el = props.animate ? root.value : null;
  if (el === observedEl) return;
  detachObserver();
  if (!el) {
    onScreen = true;
    return;
  }
  observedEl = el;
  observeVisibility(el, (visible) => {
    onScreen = visible;
    sync();
  });
}

function sync() {
  const play = !!props.animate && onScreen && !reduced();
  if (!props.animate) {
    stopLoop();
    return;
  }
  if (!play) {
    stopLoop();
    paintState(evaluateIdleAt(sprite.value, 0));
    return;
  }
  if (playing.value) return;
  playing.value = true;
  const start = nowMs();
  // Immediately start with a smooth clip entry so running tasks & hover previews feel responsive yet unhurried.
  beginClip(chooseClip(), start);
  if (typeof requestAnimationFrame === "function") {
    rafId = requestAnimationFrame(tick);
  }
}

watch([() => props.animate, root], () => {
  layerMap = null;
  attachObserver();
  sync();
}, { flush: "post" });

watch(() => props.clip, () => {
  if (playing.value) beginClip(chooseClip(), nowMs());
});

watch(() => sprite.value.id, () => {
  lastOwnClipId = "";
  lastRenderedState = null;
  if (playing.value) beginClip(chooseClip(), nowMs());
  else if (props.animate) paintState(evaluateIdleAt(sprite.value, 0));
});

watch(color, () => {
  if (props.animate && lastRenderedState) paintState(lastRenderedState);
});

onMounted(() => {
  ensureThemeObserver();
  attachObserver();
  sync();
});

onBeforeUnmount(() => {
  stopLoop();
  detachObserver();
});
</script>
<template>
  <img
    v-if="!animate"
    class="pixel-avatar"
    :src="staticSrc"
    :data-role="sprite.id"
    :data-gender="sprite.gender"
    data-clip="idle"
    data-frame="0"
    :data-color="color"
    alt=""
    loading="lazy"
    decoding="async"
    draggable="false"
    aria-hidden="true"
  />
  <svg
    v-else
    ref="root"
    :class="['pixel-avatar', { animate: playing }]"
    :style="{ '--pixel-hex': color }"
    :data-playing="playing ? '' : undefined"
    :data-role="sprite.id"
    :data-gender="sprite.gender"
    :data-clip="activeClipId"
    :data-frame="frameIndex"
    :data-color="color"
    :viewBox="`0 0 ${PIXEL_GRID_SIZE} ${PIXEL_GRID_SIZE}`"
    role="img"
    aria-hidden="true"
  >
    <rect class="pixel-avatar-bg" x="0" y="0" :width="PIXEL_GRID_SIZE" :height="PIXEL_GRID_SIZE" :rx="PIXEL_GRID_SIZE * 0.2125" :fill="bgColor" />
    <g data-layer="shadow">
      <ellipse cx="32" cy="59" rx="12" ry="2.2" fill="rgba(22, 26, 48, 0.16)" />
    </g>
    <g data-layer="body" shape-rendering="crispEdges">
      <g data-layer="backProp" />
      <g data-layer="armLBack" />
      <g data-layer="armRBack" />
      <g data-layer="legL" />
      <g data-layer="legR" />
      <g data-layer="torso" />
      <g data-layer="head" />
      <g data-layer="armLFront" />
      <g data-layer="armRFront" />
      <g data-layer="prop" />
    </g>
    <g data-layer="fx" shape-rendering="crispEdges" />
    <g data-layer="fx2" shape-rendering="crispEdges" />
  </svg>
</template>
<style scoped>
.pixel-avatar { display: block; width: 100%; height: 100%; border-radius: inherit; image-rendering: pixelated; }
</style>
