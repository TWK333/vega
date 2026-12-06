<script setup vapor>
import {
  computed,
  defineVaporAsyncComponent,
  inject,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from "vue";
import Icon from "./Icon.vue";
import { theme } from "./theme.js";
import { TOWN_MAP } from "../../shared/town-map";
import { TOWN_RESIDENTS, pickResidentLine } from "../../shared/town-residents";
import { dayPhaseForHour } from "../../shared/town-types";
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
  RESIDENT_MODE_OPTIONS,
  VIVIDNESS_OPTIONS,
  formatTownHour,
  getDayPhaseInfo,
  getWeatherInfo,
  getZoneLabel,
  loadTownAtlas,
} from "./town-ui.js";
import { needsAttention } from "./task-status";
import { taskDisplayTitle } from "./conversation.js";
import { isImeEvent } from "./mention.js";

const TownNpcDrawer = defineVaporAsyncComponent(() => import("./TownNpcDrawer.vue"));
const TownBoardModal = defineVaporAsyncComponent(() => import("./TownBoardModal.vue"));
const TownTavernModal = defineVaporAsyncComponent(() => import("./TownTavernModal.vue"));
const TownChronicleModal = defineVaporAsyncComponent(() => import("./TownChronicleModal.vue"));
const TownTrophyModal = defineVaporAsyncComponent(() => import("./TownTrophyModal.vue"));
const TownMapModal = defineVaporAsyncComponent(() => import("./TownMapModal.vue"));

const props = defineProps({
  api: Function,
  user: Object,
  group: Object,
  groupId: String,
  workMembers: { type: Array, default: () => [] },
  workLoading: Boolean,
  messages: { type: Array, default: () => [] },
  avatars: Object,
  taskStatus: Object,
  workTaskLookup: Object,
  townEvent: Object,
  employeeEvent: Object,
  readonly: Boolean,
  active: { type: Boolean, default: true },
});

const emit = defineEmits([
  "switch-classic",
  "open-panel",
  "open-task",
  "open-employee",
  "refresh-group",
  "refresh-work",
  "notice",
  "error",
]);

const openNavigation = inject("openNavigation", null);

const canvasEl = ref(null);
const stageEl = ref(null);
const loading = ref(true);
const loadError = ref("");

// Low-frequency UI state (NEVER 60fps Canvas coordinates!)
const snapshot = shallowRef(null);
const atlasData = shallowRef(null);
const npcs = shallowRef([]);
const trophies = shallowRef([]);
const sideQuests = shallowRef([]);
const tavernTopics = shallowRef([]);
const latestChronicle = shallowRef(null);
const unreadChronicle = ref(false);
const activeWorldEvent = shallowRef(null);
const latestBoardReactions = shallowRef(null);

const townHour = ref(10);
const townDay = ref(1);
const dayPhase = ref("day");
const dayCycleMs = ref(7_200_000);
const weather = ref("partly_cloudy");
const vividness = ref("vivid");
const residentMode = ref("auto"); // "auto" | "all" | "off"
const budgetInfo = shallowRef(null);
const savingSettings = ref(false);

// Minimal HUD popovers & Quick-Dispatch Bar
const alertPopoverOpen = ref(false);
const settingsPopoverOpen = ref(false);
const quickDraft = ref("");
const quickPosting = ref(false);

// Active Overlay / Modal state
const selectedNpcId = ref("");
const drawerInitialTab = ref("chat");
const drawerInitialDraft = ref("");
const activeModal = ref(""); // "" | "map" | "board" | "tavern" | "chronicle" | "trophy"
const mapModalKind = ref("territory"); // "territory" | "star"
const boardInitialTrack = ref("gold");
const boardInitialAssignees = ref([]);
const boardInitialPrompt = ref("");
const tavernInitialTab = ref("topic");

let engine = null;
let disposed = false;
let clockTimer = 0;
let lastServerClockSyncAt = Date.now();
let lastServerTownHour = 10;

const groupName = computed(() => props.group?.name || snapshot.value?.groupName || "织星佣兵镇");
const phaseInfo = computed(() => getDayPhaseInfo(dayPhase.value));
const weatherInfo = computed(() => getWeatherInfo(weather.value));
const clockText = computed(() => formatTownHour(townHour.value));
const residentModeDesc = computed(
  () => RESIDENT_MODE_OPTIONS.find((opt) => opt.id === residentMode.value)?.desc || "",
);

const mergedEmployees = computed(() => {
  const byId = new Map();
  for (const e of props.group?.employees || []) {
    byId.set(e.id, {
      employeeId: e.id,
      id: e.id,
      name: e.name,
      avatar: e.avatar || "",
      ownerId: e.ownerId || "",
      mine: Boolean(e.mine),
      sleeping: Boolean(e.sleeping),
      moodWeather: e.moodWeather || "",
      zone: "plaza",
      activity: e.sleeping ? "sleeping_mode" : "idle",
      priority: e.sleeping ? "sleeping" : "autonomous",
    });
  }
  for (const n of npcs.value || []) {
    const prev = byId.get(n.employeeId) || {};
    byId.set(n.employeeId, {
      ...prev,
      ...n,
      id: n.employeeId,
    });
  }
  return [...byId.values()];
});

const selectedNpc = computed(() => {
  if (!selectedNpcId.value) return null;
  return mergedEmployees.value.find((n) => n.employeeId === selectedNpcId.value) || null;
});

const runningCount = computed(() =>
  mergedEmployees.value.filter(
    (n) =>
      n.priority === "task_running" ||
      n.priority === "task_attention" ||
      Boolean(n.task && (n.task.status === "running" || n.task.status === "recovering" || n.task.status === "queued" || n.task.needsAttention)),
  ).length,
);

// Strictly real EmployeeTasks in waiting/approval state — NEVER casual B-track side quests!
const urgentItems = computed(() => {
  const list = [];
  const seen = new Set();
  for (const member of props.workMembers || []) {
    for (const task of member.tasks || []) {
      if (needsAttention(task.status)) {
        seen.add(task.id);
        list.push({
          taskId: task.id,
          employeeId: member.id,
          employeeName: member.name || "市民",
          employeeAvatar: member.avatar || "",
          title: taskDisplayTitle(task),
          status: task.status,
        });
      }
    }
  }
  for (const n of mergedEmployees.value) {
    if (n.task?.needsAttention && n.task.taskId && !seen.has(n.task.taskId)) {
      seen.add(n.task.taskId);
      list.push({
        taskId: n.task.taskId,
        employeeId: n.employeeId,
        employeeName: n.name,
        employeeAvatar: n.avatar,
        title: n.task.title || "等待你处理",
        status: n.task.status || "waiting",
      });
    }
  }
  return list;
});

watch(
  () => urgentItems.value.length,
  (count) => {
    if (count === 0) alertPopoverOpen.value = false;
  },
);

const awaitingSideQuestCount = computed(() => (sideQuests.value || []).filter((q) => q.status === "awaiting_choice").length);

const budgetPercent = computed(() => {
  const b = budgetInfo.value;
  if (!b || !b.dailyCap) return 0;
  return Math.min(100, Math.round((b.usedTokens / b.dailyCap) * 100));
});

function syncClockAnchor(hour, day, phase, cycleMs) {
  if (typeof hour === "number" && Number.isFinite(hour)) {
    townHour.value = hour;
    lastServerTownHour = hour;
    lastServerClockSyncAt = Date.now();
  }
  if (typeof day === "number" && Number.isFinite(day)) townDay.value = day;
  if (phase) dayPhase.value = phase;
  else dayPhase.value = dayPhaseForHour(townHour.value);
  if (typeof cycleMs === "number" && cycleMs >= 60_000) dayCycleMs.value = cycleMs;
}

function tickLocalClock() {
  const elapsedMs = Math.max(0, Date.now() - lastServerClockSyncAt);
  const deltaHours = (elapsedMs / dayCycleMs.value) * 24;
  const raw = (lastServerTownHour + deltaHours) % 24;
  townHour.value = Math.round(raw * 100) / 100;
  dayPhase.value = dayPhaseForHour(townHour.value);
}

function resolveResidentModeFromTown(t) {
  if (!t) return "auto";
  if (t.residentMode === "auto" || t.residentMode === "all" || t.residentMode === "off") return t.residentMode;
  return t.showResidents === false ? "off" : "auto";
}

function applySnapshotData(snap) {
  if (!snap) return;
  snapshot.value = snap;
  if (snap.town) {
    syncClockAnchor(snap.town.townHour, snap.town.townDay, snap.town.dayPhase, snap.town.dayCycleMs);
    weather.value = snap.town.weather || "partly_cloudy";
    vividness.value = snap.town.vividness || "vivid";
    residentMode.value = resolveResidentModeFromTown(snap.town);
    activeWorldEvent.value = snap.town.activeEvent || null;
    budgetInfo.value = snap.town.budget || null;
  }
  npcs.value = Array.isArray(snap.npcs) ? snap.npcs : [];
  trophies.value = Array.isArray(snap.trophies) ? snap.trophies : [];
  sideQuests.value = Array.isArray(snap.sideQuests) ? snap.sideQuests : [];
  tavernTopics.value = Array.isArray(snap.tavernTopics) ? snap.tavernTopics : [];
  latestChronicle.value = snap.latestChronicle || null;
  unreadChronicle.value = Boolean(snap.unreadChronicle);
  engine?.setResidentMode(residentMode.value);
  engine?.applySnapshot(snap);
}

async function fetchSnapshot() {
  if (!props.api || !props.groupId) return;
  loading.value = !snapshot.value;
  loadError.value = "";
  try {
    const snap = await props.api(`/groups/${encodeURIComponent(props.groupId)}/town/snapshot`);
    if (disposed || !snap) return;
    applySnapshotData(snap);
  } catch (e) {
    if (!disposed) loadError.value = e?.message || "加载小镇状态失败";
  } finally {
    if (!disposed) loading.value = false;
  }
}

async function reportViewport(summary) {
  if (disposed || !props.api || !props.groupId) return;
  try {
    await props.api(`/groups/${encodeURIComponent(props.groupId)}/town/viewport`, "POST", {
      ...summary,
      focusedNpcId: selectedNpcId.value || null,
      hidden: !props.active || (typeof document !== "undefined" && document.hidden),
      mode: "town",
    });
  } catch {}
}

function openNpcDrawer(empId, opts = {}) {
  if (!empId) return;
  alertPopoverOpen.value = false;
  settingsPopoverOpen.value = false;
  activeModal.value = "";
  selectedNpcId.value = empId;
  drawerInitialTab.value = opts.tab || "chat";
  drawerInitialDraft.value = opts.draft || "";
  engine?.setSelectedNpcId(empId);
  engine?.setFocusedNpcId(empId);
  engine?.flyToNpc(empId);
}

function closeNpcDrawer() {
  selectedNpcId.value = "";
  drawerInitialDraft.value = "";
  engine?.setSelectedNpcId(null);
  engine?.setFocusedNpcId(null);
}

function openTownMap(kind = "territory") {
  alertPopoverOpen.value = false;
  settingsPopoverOpen.value = false;
  mapModalKind.value = kind === "star" ? "star" : "territory";
  activeModal.value = "map";
  emit("refresh-work");
}

function onMapSelectBot(employeeId) {
  activeModal.value = "";
  if (employeeId) {
    openNpcDrawer(employeeId);
  }
}

function openBoard(opts = {}) {
  alertPopoverOpen.value = false;
  settingsPopoverOpen.value = false;
  boardInitialTrack.value = opts.track || "gold";
  boardInitialAssignees.value = opts.assigneeIds ? [...opts.assigneeIds] : [];
  boardInitialPrompt.value = opts.prompt || "";
  activeModal.value = "board";
}

function openTavern(tab = "topic") {
  alertPopoverOpen.value = false;
  settingsPopoverOpen.value = false;
  tavernInitialTab.value = tab;
  activeModal.value = "tavern";
}

function openChronicle() {
  alertPopoverOpen.value = false;
  settingsPopoverOpen.value = false;
  activeModal.value = "chronicle";
}

function openTrophyShelf() {
  alertPopoverOpen.value = false;
  settingsPopoverOpen.value = false;
  activeModal.value = "trophy";
}

function handleBuildingSelect(b) {
  if (!b) return;
  if (b.id === "guild_hall" || b.action === "open_territory") {
    openTownMap("territory");
    return;
  }
  if (b.id === "library" || b.action === "open_star_map" || b.action === "open_library") {
    openTownMap("star");
    return;
  }
  switch (b.action) {
    case "open_board":
    case "open_workshop":
      openBoard({ track: "gold" });
      break;
    case "open_expedition":
      if (!mergedEmployees.value.length && !props.readonly) {
        emit("open-panel");
      } else {
        openBoard({ track: "side" });
      }
      break;
    case "open_tavern":
      openTavern("topic");
      break;
    case "open_trophies":
      openTrophyShelf();
      break;
    case "open_summon":
      emit("open-panel");
      break;
    default:
      if (b.zone) engine?.flyToZone(b.zone);
      break;
  }
}

function handleResidentSelect(actor) {
  const id = actor?.id || "";
  if (id === "resident:guild_maid") openBoard({ track: "gold" });
  else if (id === "resident:tavern_keeper") openTavern("topic");
  else if (id === "resident:postman") openChronicle();
}

function handleTrophySelect(trophy) {
  if (trophy?.source === "real_task" && trophy.taskId) {
    const memberId =
      trophy.employeeIds?.[0] ||
      (props.workMembers || []).find((m) => (m.tasks || []).some((t) => t.id === trophy.taskId))?.id;
    if (memberId) {
      emit("open-task", { employeeId: memberId, taskId: trophy.taskId, title: trophy.subtitle || trophy.title });
      return;
    }
  }
  openTrophyShelf();
}

function handleAlertPointerClick(actor) {
  const empId = actor?.id;
  if (!empId) return;
  const hit = urgentItems.value.find((u) => u.employeeId === empId);
  if (hit) {
    emit("open-task", { employeeId: hit.employeeId, taskId: hit.taskId, title: hit.title });
    return;
  }
  const npc = mergedEmployees.value.find((n) => n.employeeId === empId);
  if (npc?.task?.taskId) {
    emit("open-task", { employeeId: empId, taskId: npc.task.taskId, title: npc.task.title });
  } else {
    openNpcDrawer(empId, { tab: "tasks" });
  }
}

function parseMentionedEmployeeIds(text) {
  const ids = [];
  for (const emp of mergedEmployees.value) {
    if (emp.sleeping || !emp.name) continue;
    if (text.includes(`@${emp.name}`)) {
      ids.push(emp.employeeId);
    }
  }
  return ids;
}

async function submitQuickDispatch() {
  const text = quickDraft.value.trim();
  if (!text || props.readonly || quickPosting.value || !props.api || !props.groupId) return;
  quickPosting.value = true;
  try {
    const targetEmployeeIds = parseMentionedEmployeeIds(text);
    const payload = {
      text,
      ...(targetEmployeeIds.length ? { targetEmployeeIds } : {}),
    };
    await props.api(`/groups/${encodeURIComponent(props.groupId)}/town/board-post`, "POST", payload);
    quickDraft.value = "";
    emit("refresh-group");
    emit("refresh-work");
    emit("notice", targetEmployeeIds.length ? "委托已直派给指定市民" : "委托已钉上公告板，市民正自动接单");
  } catch (e) {
    emit("error", e?.message || "发布委托失败");
  } finally {
    quickPosting.value = false;
  }
}

function onQuickKeydown(event) {
  if (isImeEvent(event)) return;
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    void submitQuickDispatch();
  }
}

async function mountTownEngine() {
  if (disposed || !canvasEl.value || engine) return;
  const atlas = await loadTownAtlas();
  if (disposed || !canvasEl.value) return;
  if (atlas?.data) atlasData.value = atlas.data;

  engine = createTownEngine(canvasEl.value, {
    mapSpec: TOWN_MAP,
    atlasImage: atlas?.image || null,
    atlasData: atlas?.data || null,
    atlasUrl: atlas?.url || "/town/town-atlas.png",
    renderChibiSprite,
    blitChibiToCanvas,
    getLocomotionPose,
    createPoseScratch,
    blendLocomotionWithClip,
    pickQuirkyClip,
    resolveTownAvatar,
    residents: TOWN_RESIDENTS,
    pickResidentLine,
    residentMode: residentMode.value,
    callbacks: {
      onSelectNpc(actor) {
        if (actor?.id) openNpcDrawer(actor.id);
      },
      onSelectResident(actor) {
        handleResidentSelect(actor);
      },
      onSelectBuilding(building) {
        handleBuildingSelect(building);
      },
      onSelectTrophy(trophy) {
        handleTrophySelect(trophy);
      },
      onClickAlertPointer(actor) {
        handleAlertPointerClick(actor);
      },
      onViewportChange(summary) {
        void reportViewport(summary);
      },
    },
  });

  if (snapshot.value) {
    engine.applySnapshot(snapshot.value);
  }
}

async function updateTownSetting(patch) {
  if (props.readonly || savingSettings.value) return;
  savingSettings.value = true;
  const body = { ...patch };
  if (patch.residentMode) {
    residentMode.value = patch.residentMode;
    body.showResidents = patch.residentMode !== "off";
    engine?.setResidentMode(patch.residentMode);
  }
  if (patch.vividness) {
    vividness.value = patch.vividness;
  }
  try {
    const res = await props.api(`/groups/${encodeURIComponent(props.groupId)}/town/settings`, "PATCH", body);
    if (res) {
      if (res.vividness) vividness.value = res.vividness;
      residentMode.value = resolveResidentModeFromTown(res);
      engine?.setResidentMode(residentMode.value);
      if (res.budget) budgetInfo.value = res.budget;
    }
    emit("notice", "小镇设置已更新");
  } catch (e) {
    emit("error", e?.message || "更新小镇设置失败");
  } finally {
    savingSettings.value = false;
  }
}

function resetTownCamera() {
  settingsPopoverOpen.value = false;
  engine?.resetCamera(true);
}

function jumpToUrgent(item) {
  alertPopoverOpen.value = false;
  engine?.flyToNpc(item.employeeId);
  emit("open-task", { employeeId: item.employeeId, taskId: item.taskId, title: item.title });
}

function onChronicleStoryFocus({ employeeId, zone, draft }) {
  activeModal.value = "";
  if (employeeId) {
    openNpcDrawer(employeeId, { tab: "chat", draft });
  } else if (zone) {
    engine?.flyToZone(zone);
  }
}

function onPromoteFromTavern({ prompt, participantIds }) {
  openBoard({ track: "gold", prompt, assigneeIds: participantIds || [] });
}

function upsertSideQuest(quest) {
  if (!quest?.id) return;
  const list = [...(sideQuests.value || [])];
  const idx = list.findIndex((q) => q.id === quest.id);
  if (idx >= 0) list[idx] = quest;
  else list.unshift(quest);
  sideQuests.value = list;
  if (quest.status === "completed") {
    engine?.triggerConfetti();
  }
}

function upsertTrophy(trophy) {
  if (!trophy?.id) return;
  const list = [...(trophies.value || [])];
  const idx = list.findIndex((t) => t.id === trophy.id);
  if (idx >= 0) list[idx] = trophy;
  else list.push(trophy);
  trophies.value = list;
  engine?.triggerConfetti();
}

function upsertTavernTopic(topic) {
  if (!topic?.id) return;
  tavernTopics.value = [topic, ...(tavernTopics.value || []).filter((t) => t.id !== topic.id)].slice(0, 12);
}

// Live SSE Town Event Handler
watch(() => props.townEvent, (ev) => {
  if (!ev) return;
  const gid = ev.data?.groupId || ev.groupId;
  if (gid && gid !== props.groupId) return;

  if (ev.type === "town_snapshot" && ev.data) {
    applySnapshotData(ev.data);
    return;
  }

  if (ev.type === "npc_intent" && ev.data) {
    syncClockAnchor(ev.data.townHour, ev.data.townDay, ev.data.dayPhase);
    if (ev.data.weather) weather.value = ev.data.weather;
    if (Array.isArray(ev.data.intents) && ev.data.intents.length) {
      const byId = new Map((npcs.value || []).map((n) => [n.employeeId, { ...n }]));
      for (const intent of ev.data.intents) {
        const cur = byId.get(intent.employeeId) || { employeeId: intent.employeeId };
        byId.set(intent.employeeId, {
          ...cur,
          zone: intent.zone,
          slotId: intent.slotId,
          activity: intent.activity,
          priority: intent.priority,
          stateVersion: intent.stateVersion,
          companionId: intent.companionId,
          ...(intent.moodWeather ? { moodWeather: intent.moodWeather } : {}),
          ...(intent.task !== undefined ? { task: intent.task || undefined } : {}),
          ...(intent.reverseQuest !== undefined ? { reverseQuest: intent.reverseQuest || undefined } : {}),
        });
      }
      npcs.value = [...byId.values()];
    }
    engine?.applyEvent(ev);
    return;
  }

  if (ev.type === "npc_bubble") {
    engine?.applyEvent(ev);
    return;
  }

  if (ev.type === "npc_encounter_script" && ev.data?.script) {
    engine?.playEncounterScript(ev.data.script);
    return;
  }

  if (ev.type === "board_reactions" && ev.data?.reactions) {
    latestBoardReactions.value = ev.data.reactions;
    engine?.triggerBoardReactions(ev.data.reactions);
    return;
  }

  if (ev.type === "town_event" && ev.data) {
    activeWorldEvent.value = ev.data.event || null;
    if (ev.data.weather) weather.value = ev.data.weather;
    syncClockAnchor(ev.data.townHour, ev.data.townDay, ev.data.dayPhase);
    engine?.applyEvent(ev);
    if (ev.data.event?.effect === "fireworks") engine?.triggerFireworks();
    else if (ev.data.event?.effect === "confetti") engine?.triggerConfetti();
    return;
  }

  if (ev.type === "town_chronicle" && ev.data?.chronicle) {
    latestChronicle.value = ev.data.chronicle;
    unreadChronicle.value = true;
    engine?.applyEvent(ev);
    return;
  }

  if (ev.type === "town_side_quest" && ev.data?.quest) {
    upsertSideQuest(ev.data.quest);
    engine?.applyEvent(ev);
    return;
  }

  if (ev.type === "town_trophy" && ev.data?.trophy) {
    upsertTrophy(ev.data.trophy);
    engine?.applyEvent(ev);
  }
});

watch(() => props.groupId, () => {
  selectedNpcId.value = "";
  activeModal.value = "";
  quickDraft.value = "";
  latestBoardReactions.value = null;
  void fetchSnapshot();
});

watch(
  () => (props.group?.employees || []).map((e) => `${e.id}:${e.sleeping ? 1 : 0}`).join(","),
  (sig, prev) => {
    if (prev !== undefined && sig !== prev && props.groupId) {
      void fetchSnapshot();
    }
  },
);

watch(() => props.active, (isActive) => {
  if (!engine) return;
  if (isActive) {
    engine.resume();
    void reportViewport(engine.getViewportSummary());
  } else {
    engine.pause();
    void reportViewport({ hidden: true, mode: "town" });
  }
});

function closePopoversOnOutside(e) {
  if (!alertPopoverOpen.value && !settingsPopoverOpen.value) return;
  const target = e.target;
  if (target instanceof Element && target.closest(".hud-tr")) return;
  alertPopoverOpen.value = false;
  settingsPopoverOpen.value = false;
}

onMounted(() => {
  void fetchSnapshot();
  void mountTownEngine();
  clockTimer = setInterval(tickLocalClock, 5000);
  document.addEventListener("pointerdown", closePopoversOnOutside);
});

onBeforeUnmount(() => {
  disposed = true;
  clearInterval(clockTimer);
  document.removeEventListener("pointerdown", closePopoversOnOutside);
  void reportViewport({ hidden: true, mode: "classic" });
  engine?.destroy();
  engine = null;
});
</script>

<template>
  <section
    ref="stageEl"
    class="pixel-town-stage"
    :data-town-theme="theme === 'ink-dark' ? 'dark' : 'light'"
    aria-label="织星佣兵镇全屏像素小镇"
  >
    <!-- Pure Canvas 2D 6-Layer Living World -->
    <canvas ref="canvasEl" class="town-canvas"></canvas>

    <!-- Loading veil -->
    <div v-if="loading && !snapshot" class="town-loading-pill" role="status">
      <span class="spinner" aria-hidden="true"></span>
      <span>正在步入 {{ groupName }}…</span>
    </div>

    <p v-if="loadError" class="town-error-toast" role="alert">
      <span>{{ loadError }}</span>
      <button type="button" class="mini-close" @click="loadError = ''">×</button>
    </p>

    <!-- TOP-LEFT HUD: Ultra-light single-line glass/wood pill (~34px tall) -->
    <div class="hud-corner hud-tl">
      <div
        class="town-pill town-status-pill"
        :title="`镇历第 ${townDay} 日 · ${phaseInfo.label} · ${weatherInfo.label}`"
      >
        <button
          v-if="openNavigation"
          type="button"
          class="mobile-nav-btn"
          data-nav-trigger
          aria-label="打开导航"
          @click="openNavigation"
        >
          <Icon name="menu" :size="14" />
        </button>
        <span class="plaque-star" aria-hidden="true">✦</span>
        <span class="plaque-name truncate">{{ groupName }}</span>
        <span class="plaque-sep" aria-hidden="true">·</span>
        <span class="plaque-clock">{{ clockText }}</span>
        <span class="plaque-weather">{{ weatherInfo.short }}</span>
        <span v-if="runningCount > 0" class="active-task-chip" title="正在执行中的真实任务">
          ⚒️ {{ runningCount }}
        </span>
      </div>

      <div v-if="activeWorldEvent" class="world-event-pill" role="status">
        <span aria-hidden="true">✨</span>
        <strong class="truncate">{{ activeWorldEvent.title }}</strong>
        <small v-if="activeWorldEvent.announcement" class="truncate hide-sm">{{ activeWorldEvent.announcement }}</small>
      </div>
    </div>

    <!-- TOP-RIGHT HUD: Minimal crisp icon pills (Urgent [!] ONLY when real tasks > 0, Chronicle, Settings) -->
    <div class="hud-corner hud-tr">
      <div class="hud-btn-group">
        <div v-if="urgentItems.length > 0" class="popover-anchor">
          <button
            type="button"
            class="town-pill urgent-pill"
            :aria-expanded="alertPopoverOpen"
            title="等待你审批或支援的真实任务"
            @click="alertPopoverOpen = !alertPopoverOpen; settingsPopoverOpen = false"
          >
            <span class="urgent-tag">[!]</span>
            <span>{{ urgentItems.length }}</span>
          </button>

          <div v-if="alertPopoverOpen" class="hud-popover alert-popover" role="region" aria-label="待处理真实任务">
            <header class="pop-head">
              <strong>🚨 需要支援 ({{ urgentItems.length }})</strong>
              <small>点击打开任务详情</small>
            </header>
            <ul class="urgent-list">
              <li v-for="item in urgentItems" :key="item.employeeId + ':' + item.taskId">
                <button type="button" class="urgent-row" @click="jumpToUrgent(item)">
                  <span class="urgent-dot">[!]</span>
                  <div class="urgent-copy">
                    <strong>{{ item.employeeName }}</strong>
                    <span class="truncate">{{ item.title }}</span>
                  </div>
                  <Icon name="right" :size="13" />
                </button>
              </li>
            </ul>
          </div>
        </div>

        <button
          type="button"
          class="town-pill news-pill"
          title="翻阅《织星镇晨报》"
          @click="openChronicle"
        >
          <span aria-hidden="true">📰</span>
          <span class="hide-sm">晨报</span>
          <span v-if="unreadChronicle" class="unread-dot" aria-label="有未读晨报"></span>
        </button>

        <div class="popover-anchor">
          <button
            type="button"
            class="town-pill icon-only-pill"
            :class="{ active: settingsPopoverOpen }"
            :aria-expanded="settingsPopoverOpen"
            aria-label="小镇设置"
            title="小镇设置"
            @click="settingsPopoverOpen = !settingsPopoverOpen; alertPopoverOpen = false"
          >
            <Icon name="settings" :size="15" />
          </button>

          <div v-if="settingsPopoverOpen" class="hud-popover settings-popover" role="region" aria-label="小镇设置">
            <header class="pop-head">
              <strong>⚙️ 小镇设置</strong>
              <small>鲜活度 · 原住民 · 视图</small>
            </header>

            <div class="setting-block">
              <span class="setting-label">剧场鲜活度（离屏自动 0 Token）</span>
              <div class="tier-grid">
                <button
                  v-for="opt in VIVIDNESS_OPTIONS"
                  :key="opt.id"
                  type="button"
                  class="tier-chip"
                  :class="{ active: vividness === opt.id }"
                  :title="opt.desc"
                  :disabled="readonly || savingSettings"
                  @click="updateTownSetting({ vividness: opt.id })"
                >
                  <strong>{{ opt.label }}</strong>
                  <small>{{ opt.cap > 0 ? `${Math.round(opt.cap / 1000)}K/日` : "0 消耗" }}</small>
                </button>
              </div>
              <div v-if="budgetInfo && budgetInfo.dailyCap > 0" class="budget-meter">
                <div class="budget-row">
                  <span>今日剧场配额</span>
                  <span>{{ Math.round((budgetInfo.usedTokens || 0) / 1000) }}K / {{ Math.round(budgetInfo.dailyCap / 1000) }}K</span>
                </div>
                <div class="budget-track">
                  <i :style="{ width: budgetPercent + '%' }"></i>
                </div>
                <small v-if="!budgetInfo.hasLightweightModel" class="budget-warn">
                  未配置 lightweight 轻量模型，当前自动以零 Token 性格模板演绎。
                </small>
              </div>
            </div>

            <div class="setting-block">
              <span class="setting-label">常驻原住民（老麦 / 星璃 / 阿羽）</span>
              <div class="seg-row" role="radiogroup" aria-label="原住民显示模式">
                <button
                  v-for="opt in RESIDENT_MODE_OPTIONS"
                  :key="opt.id"
                  type="button"
                  class="seg-btn"
                  :class="{ active: residentMode === opt.id }"
                  :disabled="readonly || savingSettings"
                  @click="updateTownSetting({ residentMode: opt.id })"
                >
                  {{ opt.label }}
                </button>
              </div>
              <small class="setting-hint">{{ residentModeDesc }}</small>
            </div>

            <div class="setting-actions">
              <button
                type="button"
                class="pop-action-row"
                @click="settingsPopoverOpen = false; emit('open-panel')"
              >
                <Icon name="users" :size="14" />
                <span>群成员、公告与邀请市民</span>
                <Icon name="right" :size="13" class="row-trail" />
              </button>
              <button type="button" class="pop-action-row" @click="resetTownCamera">
                <Icon name="refresh" :size="14" />
                <span>重置镜头与缩放</span>
              </button>
              <button
                type="button"
                class="pop-action-row subtle"
                @click="settingsPopoverOpen = false; emit('switch-classic')"
              >
                <Icon name="panel" :size="14" />
                <span>切换传统分栏视图</span>
                <kbd class="kbd-mini">Alt+W</kbd>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- BOTTOM-CENTER HUD: Single sleek floating Quick-Dispatch Bar (~420px max-width) -->
    <div class="hud-corner hud-bc">
      <form class="quick-dispatch-bar" @submit.prevent="submitQuickDispatch">
        <input
          v-model="quickDraft"
          type="text"
          class="quick-input"
          :disabled="readonly || quickPosting"
          maxlength="2000"
          :placeholder="readonly ? '只读模式 · 点击建筑或市民自由探索小镇' : '发布委托给小镇（回车自动分单，@指定市民）…'"
          aria-label="快速发布委托给小镇"
          @keydown="onQuickKeydown"
        />
        <button
          v-if="!readonly && quickDraft.trim()"
          type="submit"
          class="micro-icon-btn send-micro"
          :disabled="quickPosting"
          aria-label="发送委托"
          title="发送委托 (Enter)"
        >
          <span v-if="quickPosting" class="spinner mini-spin" aria-hidden="true"></span>
          <Icon v-else name="send" :size="14" />
        </button>
        <span class="bar-divider" aria-hidden="true"></span>
        <button
          type="button"
          class="micro-icon-btn"
          title="公会公告板 · 完整委托与微奇遇"
          aria-label="打开公会公告板"
          @click="openBoard({ track: 'gold' })"
        >
          <span aria-hidden="true">📋</span>
          <span v-if="awaitingSideQuestCount > 0" class="micro-dot" aria-hidden="true"></span>
        </button>
        <button
          type="button"
          class="micro-icon-btn"
          title="星辉酒馆 · 话题圆桌与群聊日志"
          aria-label="打开星辉酒馆"
          @click="openTavern('topic')"
        >
          <span aria-hidden="true">🍺</span>
        </button>
      </form>
    </div>

    <!-- OPTION C DIEGETIC LANDMARK MODAL: Guild Hall (Territory Map) & Observatory Library (Star Map) -->
    <TownMapModal
      v-if="activeModal === 'map'"
      :api="api"
      :group="group"
      :group-id="groupId"
      :members="workMembers"
      :loading="workLoading"
      :initial-kind="mapModalKind"
      :focused-bot-id="selectedNpcId"
      @close="activeModal = ''"
      @select-task="emit('open-task', $event)"
      @select-bot="onMapSelectBot"
      @refresh-work="emit('refresh-work')"
    />

    <!-- 1v1 RPG NPC SLIDE-OVER DRAWER -->
    <TownNpcDrawer
      v-if="selectedNpc"
      :api="api"
      :user="user"
      :group-id="groupId"
      :npc="selectedNpc"
      :work-members="workMembers"
      :trophies="trophies"
      :group-messages="messages"
      :employee-event="employeeEvent"
      :initial-tab="drawerInitialTab"
      :initial-draft="drawerInitialDraft"
      :readonly="readonly"
      @close="closeNpcDrawer"
      @fly-to="engine?.flyToNpc($event)"
      @open-task="emit('open-task', $event)"
      @open-employee="emit('open-employee', $event)"
      @trophy-claimed="upsertTrophy"
      @group-message-sent="emit('refresh-group')"
      @employee-updated="emit('refresh-group'); fetchSnapshot()"
      @notice="emit('notice', $event)"
      @error="emit('error', $event)"
    />

    <!-- GUILD CORK BOARD MODAL -->
    <TownBoardModal
      v-if="activeModal === 'board'"
      :api="api"
      :group-id="groupId"
      :employees="mergedEmployees"
      :work-members="workMembers"
      :side-quests="sideQuests"
      :trophies="trophies"
      :latest-board-reactions="latestBoardReactions"
      :initial-track="boardInitialTrack"
      :initial-assignee-ids="boardInitialAssignees"
      :initial-prompt="boardInitialPrompt"
      :readonly="readonly"
      @close="activeModal = ''"
      @open-task="activeModal = ''; emit('open-task', $event)"
      @posted="emit('refresh-group'); emit('refresh-work')"
      @side-quest-updated="upsertSideQuest"
      @trophy-claimed="upsertTrophy"
      @notice="emit('notice', $event)"
    />

    <!-- STARLIGHT TAVERN MODAL -->
    <TownTavernModal
      v-if="activeModal === 'tavern'"
      :api="api"
      :group-id="groupId"
      :group-name="groupName"
      :employees="mergedEmployees"
      :tavern-topics="tavernTopics"
      :messages="messages"
      :avatars="avatars"
      :viewer-id="user?.id"
      :task-status="taskStatus"
      :work-task-lookup="workTaskLookup"
      :initial-tab="tavernInitialTab"
      :readonly="readonly"
      @close="activeModal = ''"
      @topic-created="upsertTavernTopic"
      @promote-to-board="onPromoteFromTavern"
      @send-group-message="emit('refresh-group')"
      @open-classic="activeModal = ''; emit('switch-classic')"
      @open-task="activeModal = ''; emit('open-task', $event)"
      @open-employee="activeModal = ''; emit('open-employee', $event)"
      @notice="emit('notice', $event)"
    />

    <!-- MORNING CHRONICLE GAZETTE MODAL -->
    <TownChronicleModal
      v-if="activeModal === 'chronicle'"
      :api="api"
      :group-id="groupId"
      :group-name="groupName"
      :latest-chronicle="latestChronicle"
      :employees="mergedEmployees"
      @close="activeModal = ''"
      @focus-story="onChronicleStoryFocus"
      @marked-read="unreadChronicle = false"
    />

    <!-- WORK-TO-TOWN TROPHY SHELF MODAL -->
    <TownTrophyModal
      v-if="activeModal === 'trophy'"
      :api="api"
      :group-id="groupId"
      :trophies="trophies"
      :employees="mergedEmployees"
      :work-members="workMembers"
      :atlas-data="atlasData"
      :readonly="readonly"
      @close="activeModal = ''"
      @open-task="activeModal = ''; emit('open-task', $event)"
      @claimed="upsertTrophy"
      @notice="emit('notice', $event)"
    />
  </section>
</template>

<style scoped>
.pixel-town-stage {
  position: relative;
  flex: 1;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: #437a3b;
  user-select: none;
}
.town-canvas {
  display: block;
  width: 100%;
  height: 100%;
  image-rendering: pixelated;
  touch-action: none;
}
.town-loading-pill {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 25;
  transform: translate(-50%, -50%);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 16px;
  border: 1px solid rgba(168, 128, 86, 0.36);
  border-radius: 999px;
  background: rgba(255, 250, 240, 0.9);
  color: #2a1d28;
  font-size: 13px;
  font-weight: 600;
  box-shadow: 0 8px 24px rgba(42, 29, 40, 0.16);
  backdrop-filter: blur(12px);
}
.town-error-toast {
  position: absolute;
  top: 58px;
  left: 50%;
  z-index: 35;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border: 1px solid rgba(196, 68, 68, 0.45);
  border-radius: 999px;
  background: rgba(253, 236, 235, 0.94);
  color: #9a3730;
  font-size: 12px;
  font-weight: 600;
  box-shadow: 0 6px 18px rgba(154, 55, 48, 0.16);
  backdrop-filter: blur(10px);
}
.mini-close {
  border: 0;
  background: transparent;
  color: inherit;
  min-height: 20px;
  padding: 0 4px;
  font-weight: 700;
}

/* Minimal Airy Translucent HUD Positioning (90%+ Pure Breathing Town) */
.hud-corner {
  position: absolute;
  z-index: 20;
  pointer-events: none;
}
.hud-corner > * {
  pointer-events: auto;
}
.hud-tl {
  top: 12px;
  left: 12px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  max-width: min(360px, calc(100vw - 160px));
}
.hud-tr {
  top: 12px;
  right: 12px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
}
.hud-bc {
  left: 50%;
  bottom: 14px;
  transform: translateX(-50%);
  width: min(420px, calc(100% - 24px));
}

/* Shared Refined 1px Translucent Glass/Wood Pill */
.town-pill {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  min-height: 34px;
  padding: 0 12px;
  border: 1px solid rgba(168, 128, 86, 0.34);
  border-radius: 999px;
  background: rgba(255, 250, 240, 0.86);
  color: #2f2228;
  font-size: 12.5px;
  font-weight: 600;
  box-shadow: 0 4px 16px rgba(42, 29, 40, 0.12);
  backdrop-filter: blur(12px);
  transition: background 0.14s ease, border-color 0.14s ease, transform 0.14s ease;
}
button.town-pill:hover {
  background: rgba(255, 252, 245, 0.96);
  border-color: rgba(168, 128, 86, 0.56);
  transform: translateY(-1px);
}
button.town-pill.active {
  background: rgba(255, 242, 206, 0.95);
  border-color: rgba(199, 143, 82, 0.72);
}

/* Top-Left Status Pill */
.town-status-pill {
  max-width: 100%;
  padding: 0 12px;
}
.mobile-nav-btn {
  display: none;
  width: 24px;
  height: 24px;
  min-height: 24px;
  margin-left: -4px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: inherit;
}
.plaque-star {
  color: #d97548;
  font-size: 12px;
  flex: none;
}
.plaque-name {
  font-weight: 700;
  max-width: 140px;
}
.plaque-sep {
  opacity: 0.42;
  flex: none;
}
.plaque-clock {
  font-family: var(--mono);
  font-size: 12px;
  color: #6d4b32;
  flex: none;
}
.plaque-weather {
  font-size: 12px;
  color: #5c493e;
  flex: none;
}
.active-task-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(94, 153, 65, 0.16);
  color: #2f5a36;
  font-size: 11px;
  font-weight: 700;
  flex: none;
}

.world-event-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 4px 11px;
  border: 1px solid rgba(212, 152, 62, 0.45);
  border-radius: 999px;
  background: rgba(255, 246, 214, 0.88);
  color: #4f3119;
  font-size: 11.5px;
  box-shadow: 0 4px 14px rgba(42, 29, 40, 0.1);
  backdrop-filter: blur(10px);
}
.world-event-pill small {
  color: #7c5636;
  font-size: 11px;
}

/* Top-Right Minimal Pills */
.hud-btn-group {
  display: flex;
  align-items: center;
  gap: 6px;
}
.popover-anchor {
  position: relative;
}
.icon-only-pill {
  width: 34px;
  padding: 0;
  justify-content: center;
}
.urgent-pill {
  border-color: rgba(230, 72, 72, 0.65);
  background: rgba(226, 68, 68, 0.92);
  color: #fff;
  font-weight: 700;
  box-shadow: 0 4px 14px rgba(214, 48, 48, 0.32);
}
button.urgent-pill:hover {
  background: rgba(214, 52, 52, 0.98);
  border-color: rgba(255, 190, 190, 0.8);
}
.urgent-tag {
  font-family: var(--mono);
  font-size: 11px;
  font-weight: 800;
}
.unread-dot {
  position: absolute;
  top: 4px;
  right: 5px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #e64848;
  box-shadow: 0 0 0 2px rgba(255, 250, 240, 0.9);
}

/* Sleek Popovers */
.hud-popover {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 45;
  width: 292px;
  max-width: calc(100vw - 24px);
  padding: 12px;
  border: 1px solid rgba(168, 128, 86, 0.34);
  border-radius: 14px;
  background: rgba(255, 250, 240, 0.95);
  color: #2f2228;
  box-shadow: 0 14px 36px rgba(30, 20, 31, 0.22);
  backdrop-filter: blur(16px);
  display: grid;
  gap: 11px;
}
.pop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-bottom: 7px;
  border-bottom: 1px solid rgba(168, 128, 86, 0.2);
  font-size: 12.5px;
}
.pop-head small {
  font-size: 11px;
  color: #7c624e;
}
.urgent-list {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 240px;
  overflow-y: auto;
}
.urgent-row {
  width: 100%;
  justify-content: flex-start;
  gap: 8px;
  padding: 7px 9px;
  border: 1px solid rgba(230, 72, 72, 0.38);
  border-radius: 10px;
  background: rgba(255, 241, 236, 0.85);
  color: #2f2228;
  text-align: left;
}
.urgent-row:hover {
  background: rgba(255, 230, 224, 0.95);
}
.urgent-dot {
  padding: 1px 5px;
  border-radius: 5px;
  background: #e64848;
  color: #fff;
  font-size: 10px;
  font-weight: 800;
}
.urgent-copy {
  flex: 1;
  min-width: 0;
  display: grid;
  font-size: 12px;
}
.urgent-copy span {
  font-size: 11px;
  color: #6b4e38;
}
.setting-block {
  display: grid;
  gap: 6px;
}
.setting-label {
  font-size: 11px;
  font-weight: 700;
  color: #78563c;
}
.setting-hint {
  font-size: 10.5px;
  color: #7c624e;
  line-height: 1.35;
}
.tier-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 5px;
}
.tier-chip {
  display: grid;
  justify-items: start;
  gap: 1px;
  padding: 6px 9px;
  border: 1px solid rgba(168, 128, 86, 0.28);
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.62);
  color: #2f2228;
  text-align: left;
}
.tier-chip strong {
  font-size: 11.5px;
  font-weight: 700;
}
.tier-chip small {
  font-size: 10px;
  color: #7c624e;
}
.tier-chip.active {
  border-color: rgba(199, 130, 62, 0.72);
  background: rgba(255, 232, 174, 0.72);
}
.budget-meter {
  display: grid;
  gap: 4px;
  padding: 6px 8px;
  border-radius: 8px;
  background: rgba(217, 194, 160, 0.24);
  font-size: 10.5px;
}
.budget-row {
  display: flex;
  justify-content: space-between;
  font-weight: 600;
  color: #5c3a23;
}
.budget-track {
  height: 4px;
  border-radius: 999px;
  background: rgba(168, 128, 86, 0.25);
  overflow: hidden;
}
.budget-track i {
  display: block;
  height: 100%;
  background: #e07a52;
}
.budget-warn {
  color: #9a3730;
  font-size: 10px;
}
.seg-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 3px;
  padding: 2px;
  border: 1px solid rgba(168, 128, 86, 0.26);
  border-radius: 9px;
  background: rgba(217, 194, 160, 0.22);
}
.seg-btn {
  min-height: 26px;
  padding: 0 6px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #5c4434;
  font-size: 11.5px;
  font-weight: 600;
}
.seg-btn.active {
  background: #fff;
  color: #2f2228;
  box-shadow: 0 1px 4px rgba(42, 29, 40, 0.12);
}
.setting-actions {
  display: grid;
  gap: 3px;
  padding-top: 8px;
  border-top: 1px solid rgba(168, 128, 86, 0.2);
}
.pop-action-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 32px;
  padding: 0 8px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #2f2228;
  font-size: 12px;
  font-weight: 600;
  text-align: left;
}
.pop-action-row:hover {
  background: rgba(217, 194, 160, 0.3);
}
.pop-action-row.subtle {
  color: #6b5344;
  font-weight: 500;
}
.row-trail {
  margin-left: auto;
  opacity: 0.55;
}
.kbd-mini {
  margin-left: auto;
  padding: 1px 5px;
  border: 1px solid rgba(168, 128, 86, 0.34);
  border-radius: 4px;
  background: rgba(243, 227, 198, 0.5);
  color: #78563c;
  font-size: 10px;
}

/* Bottom-Center Quick-Dispatch Bar */
.quick-dispatch-bar {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 40px;
  padding: 0 6px 0 14px;
  border: 1px solid rgba(168, 128, 86, 0.36);
  border-radius: 999px;
  background: rgba(255, 250, 240, 0.86);
  color: #2f2228;
  box-shadow: 0 8px 26px rgba(42, 29, 40, 0.15);
  backdrop-filter: blur(14px);
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
}
.quick-dispatch-bar:focus-within {
  background: rgba(255, 252, 245, 0.96);
  border-color: rgba(199, 130, 62, 0.72);
  box-shadow: 0 8px 28px rgba(42, 29, 40, 0.2), 0 0 0 3px rgba(232, 178, 96, 0.22);
}
.quick-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 12.5px;
  outline: none;
  box-shadow: none;
  user-select: text;
}
.quick-input::placeholder {
  color: rgba(92, 68, 52, 0.64);
}
.quick-input:focus {
  outline: none;
  box-shadow: none;
}
.bar-divider {
  width: 1px;
  height: 18px;
  background: rgba(168, 128, 86, 0.26);
  flex: none;
}
.micro-icon-btn {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  min-height: 30px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font-size: 14px;
  flex: none;
  transition: background 0.14s ease, transform 0.14s ease;
}
.micro-icon-btn:hover:not(:disabled) {
  background: rgba(217, 194, 160, 0.38);
}
.send-micro {
  background: rgba(224, 122, 82, 0.92);
  color: #fff;
}
.send-micro:hover:not(:disabled) {
  background: #d8653c;
}
.mini-spin {
  width: 12px;
  height: 12px;
  border-width: 1.5px;
}
.micro-dot {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #e8a848;
}

/* Harmonized Dark Theme (ink-dark) */
[data-town-theme="dark"] .town-pill,
[data-town-theme="dark"] .quick-dispatch-bar,
[data-town-theme="dark"] .town-loading-pill {
  background: rgba(26, 22, 34, 0.84);
  color: #f4ead8;
  border-color: rgba(214, 174, 122, 0.24);
  box-shadow: 0 8px 26px rgba(0, 0, 0, 0.42);
}
[data-town-theme="dark"] button.town-pill:hover {
  background: rgba(36, 30, 48, 0.94);
  border-color: rgba(214, 174, 122, 0.44);
}
[data-town-theme="dark"] button.town-pill.active {
  background: rgba(62, 48, 72, 0.95);
  border-color: rgba(255, 217, 114, 0.54);
}
[data-town-theme="dark"] .town-pill.urgent-pill {
  background: rgba(214, 58, 58, 0.92);
  border-color: rgba(255, 168, 168, 0.46);
  color: #fff;
}
[data-town-theme="dark"] .plaque-clock {
  color: #f0c982;
}
[data-town-theme="dark"] .plaque-weather {
  color: rgba(244, 234, 216, 0.72);
}
[data-town-theme="dark"] .active-task-chip {
  background: rgba(126, 245, 232, 0.16);
  color: #8df2e6;
}
[data-town-theme="dark"] .world-event-pill {
  background: rgba(44, 33, 46, 0.88);
  border-color: rgba(255, 217, 114, 0.34);
  color: #ffe8a8;
}
[data-town-theme="dark"] .world-event-pill small {
  color: rgba(244, 234, 216, 0.72);
}
[data-town-theme="dark"] .unread-dot {
  box-shadow: 0 0 0 2px rgba(26, 22, 34, 0.9);
}
[data-town-theme="dark"] .hud-popover {
  background: rgba(28, 24, 38, 0.94);
  color: #f4ead8;
  border-color: rgba(214, 174, 122, 0.24);
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.56);
}
[data-town-theme="dark"] .pop-head {
  border-bottom-color: rgba(214, 174, 122, 0.16);
}
[data-town-theme="dark"] .pop-head small,
[data-town-theme="dark"] .setting-hint,
[data-town-theme="dark"] .tier-chip small {
  color: rgba(235, 220, 198, 0.64);
}
[data-town-theme="dark"] .setting-label {
  color: #f0c982;
}
[data-town-theme="dark"] .tier-chip {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(214, 174, 122, 0.2);
  color: #f4ead8;
}
[data-town-theme="dark"] .tier-chip.active {
  background: rgba(255, 217, 114, 0.18);
  border-color: rgba(255, 217, 114, 0.56);
  color: #ffe8a8;
}
[data-town-theme="dark"] .budget-meter {
  background: rgba(255, 255, 255, 0.05);
}
[data-town-theme="dark"] .budget-row {
  color: #f0c982;
}
[data-town-theme="dark"] .seg-row {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(214, 174, 122, 0.2);
}
[data-town-theme="dark"] .seg-btn {
  color: rgba(244, 234, 216, 0.7);
}
[data-town-theme="dark"] .seg-btn.active {
  background: rgba(255, 217, 114, 0.2);
  color: #ffe8a8;
}
[data-town-theme="dark"] .setting-actions {
  border-top-color: rgba(214, 174, 122, 0.16);
}
[data-town-theme="dark"] .pop-action-row {
  color: #f4ead8;
}
[data-town-theme="dark"] .pop-action-row:hover {
  background: rgba(255, 255, 255, 0.08);
}
[data-town-theme="dark"] .pop-action-row.subtle {
  color: rgba(235, 220, 198, 0.72);
}
[data-town-theme="dark"] .kbd-mini {
  background: rgba(255, 255, 255, 0.06);
  border-color: rgba(214, 174, 122, 0.24);
  color: #f0c982;
}
[data-town-theme="dark"] .urgent-row {
  background: rgba(230, 72, 72, 0.14);
  border-color: rgba(230, 72, 72, 0.42);
  color: #f4ead8;
}
[data-town-theme="dark"] .urgent-copy span {
  color: rgba(244, 234, 216, 0.72);
}
[data-town-theme="dark"] .quick-dispatch-bar:focus-within {
  background: rgba(34, 28, 46, 0.94);
  border-color: rgba(255, 217, 114, 0.5);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.52), 0 0 0 3px rgba(255, 217, 114, 0.14);
}
[data-town-theme="dark"] .quick-input::placeholder {
  color: rgba(235, 220, 198, 0.52);
}
[data-town-theme="dark"] .bar-divider {
  background: rgba(214, 174, 122, 0.2);
}
[data-town-theme="dark"] .micro-icon-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.1);
}

@media (max-width: 1099px) {
  .mobile-nav-btn {
    display: inline-grid;
    place-items: center;
  }
}
@media (max-width: 640px) {
  .hide-sm {
    display: none;
  }
  .hud-tl {
    top: 8px;
    left: 8px;
    max-width: calc(100vw - 110px);
  }
  .hud-tr {
    top: 8px;
    right: 8px;
  }
  .hud-bc {
    bottom: 10px;
    width: calc(100% - 16px);
  }
  .plaque-name {
    max-width: 96px;
  }
}
</style>
