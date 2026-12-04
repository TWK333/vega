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

// Single shared theme tracker so cached static SVG <img> & animated <canvas> backgrounds stay in sync with light / ink-dark switches.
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

const BLEND_MS = 120;
</script>
<script setup vapor>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import {
  DEFAULT_POSE,
  blendFluidPoses,
  drawChibiCanvas,
  evaluateFluidClip,
  evaluateFluidIdle,
  getAvatarBadgeColors,
  getPixelAvatarImageUrl,
  getPixelSprite,
  pickRandomAnimation,
} from "./pixel-avatar.js";

const props = defineProps({ role: String, hex: String, animate: Boolean, clip: String });
const emit = defineEmits(["clip"]);
const sprite = computed(() => getPixelSprite(props.role));
const badgeColors = computed(() => getAvatarBadgeColors(props.hex || "#3878fb"));
const color = computed(() => badgeColors.value.color);
const activeClipId = ref("idle");
const frameIndex = ref(0);
const staticSrc = computed(() => (props.animate ? "" : getPixelAvatarImageUrl(sprite.value.id, color.value, activeTheme.value)));
const root = ref(null);
const playing = ref(false);
const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

let rafId = 0;
let onScreen = true;
let observedEl = null;
let resizeObserver = null;
let observedCanvas = null;
let lastOwnClipId = "";
let canvasBackingPx = 256;

// Continuous 60fps pixel-art animation state machine:
// mode: "idle" | "blend_in" | "clip" | "blend_out"
let mode = "idle";
let phaseStart = 0;
let idleRestDuration = 1600;
let activeClipObj = null;
let blendFromPose = null;
let blendToPose = null;
let lastRenderedPose = null;

function nowMs() {
  return typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();
}

function measureCanvasResolution(canvas) {
  if (!canvas) return 256;
  const rect = typeof canvas.getBoundingClientRect === "function" ? canvas.getBoundingClientRect() : null;
  const cssSize = rect && rect.width > 0 ? Math.max(rect.width, rect.height) : 64;
  const dpr = typeof window !== "undefined" && window.devicePixelRatio ? Math.min(window.devicePixelRatio, 3) : 2;
  // Exact integer multiple of 64 (128, 192, 256, 320, 384) for 100% crisp nearest-neighbor pixel blocks!
  const mult = Math.max(2, Math.min(6, Math.ceil((cssSize * dpr) / 64)));
  return mult * 64;
}

function syncCanvasBacking(canvas) {
  if (!canvas) return false;
  const px = measureCanvasResolution(canvas);
  canvasBackingPx = px;
  if (canvas.width !== px || canvas.height !== px) {
    canvas.width = px;
    canvas.height = px;
    return true;
  }
  return false;
}

function paintPose(pose) {
  const canvas = root.value;
  if (!canvas || !pose) return;
  lastRenderedPose = pose;
  if (canvas.width !== canvasBackingPx || canvas.height !== canvasBackingPx) {
    canvas.width = canvasBackingPx;
    canvas.height = canvasBackingPx;
  }
  const ctx = typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
  if (!ctx) return;
  const scale = canvasBackingPx / 64;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = false;
  drawChibiCanvas(ctx, sprite.value, color.value, pose, activeTheme.value);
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

function beginClip(clipObj, now, immediate = false) {
  activeClipObj = clipObj;
  activeClipId.value = clipObj.id;
  frameIndex.value = 0;
  emit("clip", { id: clipObj.id, name: clipObj.name });

  if (immediate || !lastRenderedPose) {
    mode = "clip";
    phaseStart = now;
    const pose = evaluateFluidClip(clipObj, 0, now / 1000);
    paintPose(pose);
    return;
  }

  blendFromPose = lastRenderedPose;
  blendToPose = evaluateFluidClip(clipObj, 0, now / 1000);
  mode = "blend_in";
  phaseStart = now;
  paintPose(blendFromPose);
}

function beginIdleRest(now, shortRest = false) {
  activeClipObj = null;
  activeClipId.value = "idle";
  frameIndex.value = 0;
  // Brisk, alert 1.4–2.0s breathing + blinking rest between whimsical gags (500ms when looping a forced preview clip).
  idleRestDuration = shortRest ? 500 : (1400 + Math.round(Math.random() * 600));
  mode = "idle";
  phaseStart = now;
}

function tick(now) {
  if (!playing.value) {
    rafId = 0;
    return;
  }
  const elapsed = Math.max(0, now - phaseStart);
  const timeSec = now / 1000;

  if (mode === "blend_in") {
    if (elapsed >= BLEND_MS) {
      mode = "clip";
      phaseStart = now;
      const pose = evaluateFluidClip(activeClipObj, 0, timeSec);
      if (frameIndex.value !== pose.frameIndex) frameIndex.value = pose.frameIndex;
      paintPose(pose);
    } else {
      paintPose(blendFluidPoses(blendFromPose, blendToPose, elapsed / BLEND_MS));
    }
  } else if (mode === "clip") {
    const totalMs = activeClipObj.totalMs || 8000;
    if (elapsed >= totalMs) {
      blendFromPose = evaluateFluidClip(activeClipObj, totalMs, timeSec);
      blendToPose = evaluateFluidIdle(sprite.value.idlePose || DEFAULT_POSE, 0);
      mode = "blend_out";
      phaseStart = now;
      paintPose(blendFromPose);
    } else {
      const pose = evaluateFluidClip(activeClipObj, elapsed, timeSec);
      if (frameIndex.value !== pose.frameIndex) frameIndex.value = pose.frameIndex;
      paintPose(pose);
    }
  } else if (mode === "blend_out") {
    if (elapsed >= BLEND_MS) {
      beginIdleRest(now, !!props.clip);
      paintPose(evaluateFluidIdle(sprite.value.idlePose || DEFAULT_POSE, 0));
    } else {
      paintPose(blendFluidPoses(blendFromPose, blendToPose, elapsed / BLEND_MS));
    }
  } else {
    if (elapsed >= idleRestDuration) {
      beginClip(chooseClip(), now, false);
    } else {
      paintPose(evaluateFluidIdle(sprite.value.idlePose || DEFAULT_POSE, elapsed));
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

function detachObservers() {
  if (observedEl) {
    unobserveVisibility(observedEl);
    observedEl = null;
  }
  if (resizeObserver && observedCanvas) {
    resizeObserver.unobserve(observedCanvas);
    observedCanvas = null;
  }
}

function attachObservers() {
  const el = props.animate ? root.value : null;
  if (el === observedEl) return;
  detachObservers();
  if (!el) {
    onScreen = true;
    return;
  }
  observedEl = el;
  syncCanvasBacking(el);
  observeVisibility(el, (visible) => {
    onScreen = visible;
    sync();
  });
  if (typeof ResizeObserver === "function") {
    if (!resizeObserver) {
      resizeObserver = new ResizeObserver(() => {
        if (root.value && syncCanvasBacking(root.value) && lastRenderedPose) {
          paintPose(lastRenderedPose);
        }
      });
    }
    observedCanvas = el;
    resizeObserver.observe(el);
  }
}

function sync() {
  const play = !!props.animate && onScreen && !reduced();
  if (!props.animate) {
    stopLoop();
    return;
  }
  if (root.value) syncCanvasBacking(root.value);
  if (!play) {
    stopLoop();
    paintPose(evaluateFluidIdle(sprite.value.idlePose || DEFAULT_POSE, 0));
    return;
  }
  if (playing.value) return;
  playing.value = true;
  const start = nowMs();
  // Immediately start playing at t = 0 with zero lag when mounted or switched!
  beginClip(chooseClip(), start, true);
  if (typeof requestAnimationFrame === "function") {
    rafId = requestAnimationFrame(tick);
  }
}

watch([() => props.animate, root], () => {
  attachObservers();
  sync();
}, { flush: "post" });

watch(() => props.clip, () => {
  if (playing.value) beginClip(chooseClip(), nowMs(), true);
});

watch(() => sprite.value.id, () => {
  lastOwnClipId = "";
  lastRenderedPose = null;
  if (playing.value) beginClip(chooseClip(), nowMs(), true);
  else if (props.animate) paintPose(evaluateFluidIdle(sprite.value.idlePose || DEFAULT_POSE, 0));
});

watch([color, activeTheme], () => {
  if (props.animate && lastRenderedPose) paintPose(lastRenderedPose);
});

onMounted(() => {
  ensureThemeObserver();
  attachObservers();
  sync();
});

onBeforeUnmount(() => {
  stopLoop();
  detachObservers();
  resizeObserver?.disconnect();
  resizeObserver = null;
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
  <canvas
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
    width="256"
    height="256"
    role="img"
    aria-hidden="true"
  ></canvas>
</template>
<style scoped>
.pixel-avatar { display: block; width: 100%; height: 100%; border-radius: inherit; image-rendering: pixelated; }
</style>
