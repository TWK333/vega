<script setup vapor>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import Icon from "./Icon.vue";
import { theme } from "./theme.js";
import { TOWN_MAP } from "../../shared/town-map";
import { TOWN_RESIDENTS, pickResidentLine } from "../../shared/town-residents";
import { renderChibiSprite, blitChibiToCanvas } from "./chibi-renderer.js";
import {
  getLocomotionPose,
  createPoseScratch,
  blendLocomotionWithClip,
  pickQuirkyClip,
  resolveTownAvatar,
} from "./chibi-locomotion.js";
import { createTownEngine } from "./town-engine.js";
import {
  formatTownHour,
  getDayPhaseInfo,
  getWeatherInfo,
  loadTownAtlas,
} from "./town-ui.js";

const props = defineProps({
  api: Function,
  groupId: String,
  townEvent: Object,
  collapsed: Boolean,
});

const emit = defineEmits(["toggle-collapse", "enter-town", "select-npc", "select-alert"]);

const canvasEl = ref(null);
const snapshot = shallowRef(null);
const townHour = ref(10);
const dayPhase = ref("day");
const weather = ref("sun");
const activeCount = ref(0);
const urgentNpcs = shallowRef([]);

let engine = null;
let disposed = false;

const phaseInfo = computed(() => getDayPhaseInfo(dayPhase.value));
const weatherInfo = computed(() => getWeatherInfo(weather.value));
const clockText = computed(() => formatTownHour(townHour.value));

function syncHudFromSnapshot(snap) {
  if (!snap) return;
  if (snap.town) {
    townHour.value = snap.town.townHour ?? townHour.value;
    dayPhase.value = snap.town.dayPhase ?? dayPhase.value;
    weather.value = snap.town.weather ?? weather.value;
  }
  const npcs = snap.npcs || [];
  activeCount.value = npcs.filter((n) => n.priority === "task_running" || n.priority === "task_attention").length;
  urgentNpcs.value = npcs.filter((n) => n.priority === "task_attention" || n.task?.needsAttention);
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

async function mountEngine() {
  if (disposed || props.collapsed || !canvasEl.value || engine) return;
  const atlas = await loadTownAtlas();
  if (disposed || props.collapsed || !canvasEl.value) return;
  engine = createTownEngine(canvasEl.value, {
    mapSpec: TOWN_MAP,
    atlasImage: atlas.image,
    atlasData: atlas.data,
    atlasUrl: atlas.url,
    renderChibiSprite,
    blitChibiToCanvas,
    getLocomotionPose,
    createPoseScratch,
    blendLocomotionWithClip,
    pickQuirkyClip,
    resolveTownAvatar,
    residents: TOWN_RESIDENTS,
    pickResidentLine,
    stripMode: true,
    showResidents: snapshot.value?.town?.showResidents ?? true,
    residentMode: snapshot.value?.town?.residentMode ?? "auto",
    callbacks: {
      onSelectNpc(actor) {
        if (actor?.id) emit("select-npc", actor.id);
      },
      onClickAlertPointer(actor) {
        if (actor?.id) emit("select-alert", actor.id);
      },
      onSelectBuilding() {
        emit("enter-town");
      },
      onSelectResident() {
        emit("enter-town");
      },
    },
  });
  if (snapshot.value) engine.applySnapshot(snapshot.value);
}

function destroyEngine() {
  if (engine) {
    engine.destroy();
    engine = null;
  }
}

watch(() => props.collapsed, (isCollapsed) => {
  if (isCollapsed) destroyEngine();
  else void mountEngine();
});

watch(() => props.groupId, () => {
  void fetchSnapshot();
});

watch(() => props.townEvent, (ev) => {
  if (!ev || ev.data?.groupId !== props.groupId) return;
  if (ev.type === "npc_intent" && ev.data) {
    if (typeof ev.data.townHour === "number") townHour.value = ev.data.townHour;
    if (ev.data.dayPhase) dayPhase.value = ev.data.dayPhase;
    if (ev.data.weather) weather.value = ev.data.weather;
  }
  if (ev.type === "town_event" && ev.data?.weather) {
    weather.value = ev.data.weather;
  }
  engine?.applyEvent(ev);
});

onMounted(() => {
  void fetchSnapshot();
  if (!props.collapsed) void mountEngine();
});

onBeforeUnmount(() => {
  disposed = true;
  destroyEngine();
});
</script>

<template>
  <section class="town-street-strip" :class="{ collapsed }" :data-town-theme="theme === 'ink-dark' ? 'dark' : 'light'" aria-label="像素街景伴随条">
    <header class="strip-bar">
      <div class="strip-meta">
        <span class="strip-badge">🏡 街景</span>
        <span class="strip-clock">{{ phaseInfo.icon }} {{ clockText }}</span>
        <span class="strip-weather">{{ weatherInfo.icon }} {{ weatherInfo.label }}</span>
        <span v-if="activeCount > 0" class="strip-active">⚒️ {{ activeCount }}</span>
        <button
          v-if="urgentNpcs.length"
          type="button"
          class="strip-urgent-btn"
          @click="emit('select-alert', urgentNpcs[0].employeeId)"
        >
          [!] {{ urgentNpcs.length }} 急报
        </button>
      </div>
      <div class="strip-actions">
        <button type="button" class="strip-btn primary-warm" title="切回全屏像素小镇 (Alt+W)" @click="emit('enter-town')">
          全屏小镇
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
      <canvas ref="canvasEl" class="strip-canvas"></canvas>
    </div>
  </section>
</template>

<style scoped>
.town-street-strip {
  flex: none;
  border-bottom: 2px solid #c78f52;
  background: #f3e3c6;
  color: #2a1d28;
}
.strip-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-height: 34px;
  padding: 4px 10px;
  background: linear-gradient(180deg, #fff7e6 0%, #f3e3c6 100%);
}
.strip-meta {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex-wrap: nowrap;
  overflow: hidden;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
}
.strip-badge {
  flex: none;
  padding: 1px 6px;
  border: 1.5px solid #2a1d28;
  border-radius: 6px;
  background: #ffd972;
  color: #2a1d28;
  font-weight: 900;
}
.strip-clock {
  flex: none;
  font-family: var(--mono);
  color: #78472b;
}
.strip-weather {
  color: #5c4232;
  overflow: hidden;
  text-overflow: ellipsis;
}
.strip-active {
  flex: none;
  color: #467c7e;
}
.strip-urgent-btn {
  flex: none;
  min-height: 22px;
  padding: 0 7px;
  border: 1.5px solid #2a1d28;
  border-radius: 999px;
  background: #e64848;
  color: #fff;
  font-size: 11px;
  font-weight: 800;
}
.strip-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  flex: none;
}
.strip-btn {
  min-height: 24px;
  padding: 0 8px;
  border: 1.5px solid #c78f52;
  border-radius: 7px;
  background: #fff7e6;
  color: #5c3a23;
  font-size: 11px;
  font-weight: 800;
}
.strip-btn.primary-warm {
  border-color: #2a1d28;
  background: #e87a58;
  color: #fff7e6;
}
.strip-canvas-wrap {
  position: relative;
  height: 160px;
  width: 100%;
  overflow: hidden;
  background: #437a3b;
}
.strip-canvas {
  display: block;
  width: 100%;
  height: 100%;
  image-rendering: pixelated;
}

.town-street-strip[data-town-theme="dark"] {
  border-bottom-color: #78472b;
  background: #241b26;
  color: #f6ead4;
}
[data-town-theme="dark"] .strip-bar {
  background: linear-gradient(180deg, #2e2230 0%, #241b26 100%);
}
[data-town-theme="dark"] .strip-clock {
  color: #ffd972;
}
[data-town-theme="dark"] .strip-weather {
  color: #d6c2a8;
}
[data-town-theme="dark"] .strip-btn {
  background: #1d1520;
  border-color: #78472b;
  color: #ebd5b7;
}
[data-town-theme="dark"] .strip-btn.primary-warm {
  background: #e87a58;
  border-color: #ffd972;
  color: #1e141f;
}
</style>
