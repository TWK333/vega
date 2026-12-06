<script setup vapor>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import Icon from "./Icon.vue";
import { theme } from "./theme.js";
import { generateOfficeLayout } from "../../shared/office-layout";
import { TOWN_RESIDENTS, pickResidentLine } from "../../shared/town-residents";
import { resolveTownAvatar } from "./chibi-locomotion.js";
import { loadOfficeStyle, normalizeOfficeStyle } from "./town-stage-pref.js";
import {
  formatOfficeFloorplanLabel,
  formatTownHour,
  getDayPhaseInfo,
  getWeatherInfo,
} from "./town-ui.js";

const props = defineProps({
  api: Function,
  user: Object,
  groupId: String,
  officeStyle: { type: String, default: "" },
  townEvent: Object,
  collapsed: Boolean,
});

const emit = defineEmits(["toggle-collapse", "enter-town", "select-npc", "select-alert"]);

const canvasEl = ref(null);
const snapshot = shallowRef(null);
const townHour = ref(10);
const dayPhase = ref("day");
const weather = ref("sun");
const layoutSeed = ref(0);
const citizenCount = ref(4);
const activeCount = ref(0);
const urgentNpcs = shallowRef([]);

let engine = null;
let mountToken = 0;
let disposed = false;

// Classic strip stays ultra-lightweight: pixel for "pixel", 2.5D vector for "25d" or "3d" (no extra WebGL context).
const effectiveStripStyle = computed(() => {
  const pref = normalizeOfficeStyle(props.officeStyle, null) || loadOfficeStyle(props.user);
  return pref === "pixel" ? "pixel" : "25d";
});

const currentLayout = shallowRef(
  generateOfficeLayout(props.groupId || "default-group", layoutSeed.value, citizenCount.value),
);

const phaseInfo = computed(() => getDayPhaseInfo(dayPhase.value));
const weatherInfo = computed(() => getWeatherInfo(weather.value));
const clockText = computed(() => formatTownHour(townHour.value));
const floorplanLabel = computed(() => formatOfficeFloorplanLabel(currentLayout.value));

function computeDeskTier(count) {
  const n = Number.isFinite(Number(count)) ? Math.max(1, Math.floor(Number(count))) : 4;
  return Math.max(4, Math.min(12, Math.ceil(n / 2) * 2));
}

function syncLayout(groupId, seed, count, { pushToEngine = true } = {}) {
  const safeGid = String(groupId || props.groupId || "default-group").trim() || "default-group";
  const safeSeed = Number.isFinite(Number(seed)) ? Math.trunc(Number(seed)) : 0;
  const safeCount = Math.max(1, Number.isFinite(Number(count)) ? Math.floor(Number(count)) : 4);
  const cur = currentLayout.value;
  if (
    cur &&
    cur.groupId === safeGid &&
    cur.layoutSeed === safeSeed &&
    (cur.desks?.length || 0) === computeDeskTier(safeCount)
  ) {
    return cur;
  }
  const next = generateOfficeLayout(safeGid, safeSeed, safeCount);
  currentLayout.value = next;
  if (pushToEngine && engine) {
    engine.setLayout(next);
  }
  return next;
}

function syncHudFromSnapshot(snap) {
  if (!snap) return;
  if (snap.town) {
    townHour.value = snap.town.townHour ?? townHour.value;
    dayPhase.value = snap.town.dayPhase ?? dayPhase.value;
    weather.value = snap.town.weather ?? weather.value;
    if (typeof snap.town.layoutSeed === "number" && Number.isFinite(snap.town.layoutSeed)) {
      layoutSeed.value = Math.trunc(snap.town.layoutSeed);
    }
  }
  const npcs = snap.npcs || [];
  if (npcs.length > 0) citizenCount.value = npcs.length;
  activeCount.value = npcs.filter((n) => n.priority === "task_running" || n.priority === "task_attention").length;
  urgentNpcs.value = npcs.filter((n) => n.priority === "task_attention" || n.task?.needsAttention);
  syncLayout(snap.groupId || props.groupId, layoutSeed.value, citizenCount.value, { pushToEngine: true });
}

async function fetchSnapshot() {
  if (!props.api || !props.groupId) return;
  try {
    const snap = await props.api(`/groups/${encodeURIComponent(props.groupId)}/town/snapshot`);
    if (disposed || !snap) return;
    snapshot.value = snap;
    syncHudFromSnapshot(snap);
    engine?.applySnapshot(snap);
  } catch {}
}

function destroyEngine() {
  if (engine) {
    try {
      engine.destroy();
    } catch {}
    engine = null;
  }
}

async function mountEngine() {
  if (disposed || props.collapsed) return;
  const token = ++mountToken;
  const style = effectiveStripStyle.value;
  destroyEngine();

  try {
    let factory = null;
    if (style === "pixel") {
      const mod = await import("./office-engine-pixel.js");
      factory = mod.createOfficeEnginePixel;
    } else {
      const mod = await import("./office-engine-25d.js");
      factory = mod.createOfficeEngine25D;
    }

    await nextTick();
    if (disposed || props.collapsed || token !== mountToken || !canvasEl.value || !factory) return;

    const layout = syncLayout(props.groupId, layoutSeed.value, citizenCount.value, { pushToEngine: false });
    engine = factory(canvasEl.value, {
      layout,
      groupId: props.groupId || layout.groupId,
      layoutSeed: layoutSeed.value,
      citizenCount: citizenCount.value,
      stripMode: true,
      residents: TOWN_RESIDENTS,
      pickResidentLine,
      resolveTownAvatar,
      showResidents: snapshot.value?.town?.showResidents ?? true,
      residentMode: snapshot.value?.town?.residentMode ?? "auto",
      callbacks: {
        onSelectNpc(actor) {
          if (actor?.id) emit("select-npc", actor.id);
        },
        onClickAlertPointer(actor) {
          if (actor?.id) emit("select-alert", actor.id);
        },
        onSelectZone() {
          emit("enter-town");
        },
        onSelectResident() {
          emit("enter-town");
        },
      },
    });

    if (disposed || token !== mountToken) {
      destroyEngine();
      return;
    }

    if (snapshot.value) engine.applySnapshot(snapshot.value);
    engine.resize();
  } catch {}
}

watch(() => props.collapsed, (isCollapsed) => {
  if (isCollapsed) {
    mountToken++;
    destroyEngine();
  } else {
    void mountEngine();
  }
});

watch(effectiveStripStyle, () => {
  if (!props.collapsed) {
    void mountEngine();
  }
});

watch(() => props.groupId, (gid) => {
  snapshot.value = null;
  layoutSeed.value = 0;
  syncLayout(gid, 0, citizenCount.value, { pushToEngine: true });
  void fetchSnapshot();
});

watch(() => props.townEvent, (ev) => {
  if (!ev || (ev.data?.groupId && ev.data.groupId !== props.groupId)) return;
  if (ev.type === "town_snapshot" && ev.data) {
    snapshot.value = ev.data;
    syncHudFromSnapshot(ev.data);
    engine?.applySnapshot(ev.data);
    return;
  }
  if (ev.type === "npc_intent" && ev.data) {
    if (typeof ev.data.townHour === "number") townHour.value = ev.data.townHour;
    if (ev.data.dayPhase) dayPhase.value = ev.data.dayPhase;
    if (ev.data.weather) weather.value = ev.data.weather;
  }
  if (ev.type === "town_event" && ev.data) {
    if (ev.data.weather) weather.value = ev.data.weather;
    if (typeof ev.data.layoutSeed === "number" && Number.isFinite(ev.data.layoutSeed)) {
      const nextSeed = Math.trunc(ev.data.layoutSeed);
      if (nextSeed !== layoutSeed.value) {
        layoutSeed.value = nextSeed;
        syncLayout(props.groupId, nextSeed, citizenCount.value, { pushToEngine: true });
      }
    }
  }
  engine?.applyEvent(ev);
});

onMounted(() => {
  void fetchSnapshot();
  if (!props.collapsed) void mountEngine();
});

onBeforeUnmount(() => {
  disposed = true;
  mountToken++;
  destroyEngine();
});
</script>

<template>
  <section
    class="town-street-strip"
    :class="{ collapsed }"
    :data-town-theme="theme === 'ink-dark' ? 'dark' : 'light'"
    aria-label="工作室实景伴随条"
  >
    <header class="strip-bar">
      <div class="strip-meta">
        <span class="strip-badge">✦ 工作室</span>
        <span class="strip-floorplan truncate">{{ floorplanLabel }}</span>
        <span class="strip-sep" aria-hidden="true">·</span>
        <span class="strip-clock">{{ phaseInfo.icon }} {{ clockText }}</span>
        <span class="strip-weather">{{ weatherInfo.icon }} {{ weatherInfo.short }}</span>
        <span v-if="activeCount > 0" class="strip-active">
          <span class="strip-active-dot" aria-hidden="true"></span>
          {{ activeCount }}
        </span>
        <button
          v-if="urgentNpcs.length"
          type="button"
          class="strip-urgent-btn"
          @click="emit('select-alert', urgentNpcs[0].employeeId)"
        >
          [!] {{ urgentNpcs.length }} 待处理
        </button>
      </div>
      <div class="strip-actions">
        <button type="button" class="strip-btn primary-glass" title="切回全屏工作室 (Alt+W)" @click="emit('enter-town')">
          全屏工作室
        </button>
        <button
          type="button"
          class="strip-btn"
          :aria-expanded="!collapsed"
          @click="emit('toggle-collapse')"
        >
          <Icon :name="collapsed ? 'down' : 'arrow-up'" :size="12" />
          <span>{{ collapsed ? "展开" : "收起" }}</span>
        </button>
      </div>
    </header>
    <div v-if="!collapsed" class="strip-canvas-wrap">
      <canvas
        ref="canvasEl"
        class="strip-canvas"
        :class="{ 'is-pixel': effectiveStripStyle === 'pixel' }"
      ></canvas>
    </div>
  </section>
</template>

<style scoped>
.town-street-strip {
  flex: none;
  border-bottom: 1px solid rgba(15, 23, 42, 0.09);
  background: rgba(248, 250, 252, 0.88);
  color: #15181e;
  backdrop-filter: blur(14px);
}
.strip-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 36px;
  padding: 4px 12px;
  background: rgba(255, 255, 255, 0.72);
}
.strip-meta {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex-wrap: nowrap;
  overflow: hidden;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
}
.strip-badge {
  flex: none;
  padding: 2px 8px;
  border: 1px solid rgba(40, 96, 225, 0.22);
  border-radius: 999px;
  background: rgba(40, 96, 225, 0.09);
  color: #1c4cbc;
  font-size: 11px;
  font-weight: 600;
}
.strip-floorplan {
  max-width: 150px;
  color: #334155;
  font-weight: 600;
}
.strip-sep {
  opacity: 0.36;
  flex: none;
}
.strip-clock {
  flex: none;
  font-family: var(--mono);
  font-size: 11.5px;
  color: #475569;
}
.strip-weather {
  color: #64748b;
  overflow: hidden;
  text-overflow: ellipsis;
}
.strip-active {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(22, 131, 74, 0.12);
  color: #15803d;
  font-size: 11px;
  font-weight: 600;
}
.strip-active-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #16a34a;
}
.strip-urgent-btn {
  flex: none;
  min-height: 22px;
  padding: 0 8px;
  border: 1px solid rgba(220, 38, 38, 0.35);
  border-radius: 999px;
  background: #dc2626;
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
}
.strip-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
.strip-btn {
  min-height: 24px;
  padding: 0 9px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.85);
  color: #334155;
  font-size: 11.5px;
  font-weight: 500;
}
.strip-btn:hover {
  background: #ffffff;
  border-color: rgba(15, 23, 42, 0.22);
  color: #15181e;
}
.strip-btn.primary-glass {
  border-color: rgba(40, 96, 225, 0.32);
  background: #2860e1;
  color: #ffffff;
  font-weight: 600;
}
.strip-btn.primary-glass:hover {
  background: #1f51c4;
  border-color: #1f51c4;
  color: #ffffff;
}
.strip-canvas-wrap {
  position: relative;
  height: 162px;
  width: 100%;
  overflow: hidden;
  background: #e6edf4;
}
.strip-canvas {
  display: block;
  width: 100%;
  height: 100%;
}
.strip-canvas.is-pixel {
  image-rendering: pixelated;
}

.town-street-strip[data-town-theme="dark"] {
  border-bottom-color: rgba(148, 174, 240, 0.14);
  background: rgba(15, 20, 36, 0.9);
  color: #eef2ff;
}
[data-town-theme="dark"] .strip-bar {
  background: rgba(18, 24, 41, 0.85);
}
[data-town-theme="dark"] .strip-badge {
  border-color: rgba(122, 162, 255, 0.32);
  background: rgba(122, 162, 255, 0.14);
  color: #a9c4ff;
}
[data-town-theme="dark"] .strip-floorplan {
  color: #dce5fa;
}
[data-town-theme="dark"] .strip-clock {
  color: #a5b8e4;
}
[data-town-theme="dark"] .strip-weather {
  color: #94a3c4;
}
[data-town-theme="dark"] .strip-active {
  background: rgba(74, 222, 128, 0.16);
  color: #86efac;
}
[data-town-theme="dark"] .strip-btn {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(148, 174, 240, 0.18);
  color: #cbd5f0;
}
[data-town-theme="dark"] .strip-btn:hover {
  background: rgba(148, 174, 240, 0.12);
  color: #ffffff;
}
[data-town-theme="dark"] .strip-btn.primary-glass {
  background: #3b6ef5;
  border-color: rgba(122, 162, 255, 0.45);
  color: #ffffff;
}
[data-town-theme="dark"] .strip-canvas-wrap {
  background: #0d1321;
}
</style>
