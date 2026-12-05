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
import PixelAvatar from "./PixelAvatar.vue";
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
  VIVIDNESS_OPTIONS,
  formatTownHour,
  getActivityLabel,
  getDayPhaseInfo,
  getPixelPropsForAvatar,
  getWeatherInfo,
  getZoneLabel,
  loadTownAtlas,
} from "./town-ui.js";
import { loadTownPinnedIds, saveTownPinnedIds } from "./town-stage-pref.js";
import { needsAttention } from "./task-status";
import { taskDisplayTitle } from "./conversation.js";

const TownNpcDrawer = defineVaporAsyncComponent(() => import("./TownNpcDrawer.vue"));
const TownBoardModal = defineVaporAsyncComponent(() => import("./TownBoardModal.vue"));
const TownTavernModal = defineVaporAsyncComponent(() => import("./TownTavernModal.vue"));
const TownChronicleModal = defineVaporAsyncComponent(() => import("./TownChronicleModal.vue"));
const TownTrophyModal = defineVaporAsyncComponent(() => import("./TownTrophyModal.vue"));

const props = defineProps({
  api: Function,
  user: Object,
  group: Object,
  groupId: String,
  workMembers: { type: Array, default: () => [] },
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
const weather = ref("sun");
const vividness = ref("vivid");
const showResidents = ref(true);
const budgetInfo = shallowRef(null);
const savingSettings = ref(false);

// HUD Popovers & Dock
const alertPopoverOpen = ref(false);
const settingsPopoverOpen = ref(false);
const dockCollapsed = ref(false);
const hoverInfo = shallowRef(null);
const pinnedIds = ref([]);

// Active Overlay / Modal state
const selectedNpcId = ref("");
const drawerInitialTab = ref("chat");
const drawerInitialDraft = ref("");
const activeModal = ref(""); // "" | "board" | "tavern" | "chronicle" | "trophy"
const boardInitialTrack = ref("gold");
const boardInitialAssignees = ref([]);
const boardInitialPrompt = ref("");
const tavernInitialTab = ref("topic");

// Drag-to-board assignment state
const draggingNpcId = ref("");
const boardDropHot = ref(false);

let engine = null;
let disposed = false;
let clockTimer = 0;
let lastServerClockSyncAt = Date.now();
let lastServerTownHour = 10;
let clickTimer = 0;

const groupName = computed(() => props.group?.name || snapshot.value?.groupName || "织星佣兵镇");
const phaseInfo = computed(() => getDayPhaseInfo(dayPhase.value));
const weatherInfo = computed(() => getWeatherInfo(weather.value));
const clockText = computed(() => formatTownHour(townHour.value));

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

const sortedDockNpcs = computed(() => {
  const pinned = new Set(pinnedIds.value);
  return [...mergedEmployees.value].sort((a, b) => {
    const pa = pinned.has(a.employeeId) ? 0 : 1;
    const pb = pinned.has(b.employeeId) ? 0 : 1;
    if (pa !== pb) return pa - pb;
    const rank = (n) =>
      n.priority === "task_attention" || n.task?.needsAttention ? 0
        : n.priority === "task_running" ? 1
        : n.sleeping ? 3 : 2;
    return rank(a) - rank(b) || String(a.name || "").localeCompare(String(b.name || ""));
  });
});

const runningCount = computed(() =>
  mergedEmployees.value.filter((n) => n.priority === "task_running" || n.priority === "task_attention").length,
);
const awakeIdleCount = computed(() =>
  mergedEmployees.value.filter((n) => !n.sleeping && n.priority !== "task_running" && n.priority !== "task_attention").length,
);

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

function applySnapshotData(snap) {
  if (!snap) return;
  snapshot.value = snap;
  if (snap.town) {
    syncClockAnchor(snap.town.townHour, snap.town.townDay, snap.town.dayPhase, snap.town.dayCycleMs);
    weather.value = snap.town.weather || "sun";
    vividness.value = snap.town.vividness || "vivid";
    showResidents.value = snap.town.showResidents !== false;
    activeWorldEvent.value = snap.town.activeEvent || null;
    budgetInfo.value = snap.town.budget || null;
  }
  npcs.value = Array.isArray(snap.npcs) ? snap.npcs : [];
  trophies.value = Array.isArray(snap.trophies) ? snap.trophies : [];
  sideQuests.value = Array.isArray(snap.sideQuests) ? snap.sideQuests : [];
  tavernTopics.value = Array.isArray(snap.tavernTopics) ? snap.tavernTopics : [];
  latestChronicle.value = snap.latestChronicle || null;
  unreadChronicle.value = Boolean(snap.unreadChronicle);
  engine?.setShowResidents(showResidents.value);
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
  switch (b.action) {
    case "open_board":
    case "open_workshop":
      openBoard({ track: "gold" });
      break;
    case "open_expedition":
      openBoard({ track: "side" });
      break;
    case "open_tavern":
      openTavern("topic");
      break;
    case "open_library":
      openChronicle();
      break;
    case "open_trophies":
      openTrophyShelf();
      break;
    case "open_summon":
      emit("open-panel");
      break;
    default:
      if (b.zone) engine?.flyToZone(b.zone);
      emit("notice", `已定位到「${b.label || getZoneLabel(b.zone)}」`);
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
    const memberId = trophy.employeeIds?.[0]
      || (props.workMembers || []).find((m) => (m.tasks || []).some((t) => t.id === trophy.taskId))?.id;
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
    showResidents: showResidents.value,
    pinnedIds: pinnedIds.value,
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
      onHoverChange(hit) {
        if (!hit) {
          hoverInfo.value = null;
          return;
        }
        if (hit.kind === "npc") {
          const d = hit.data;
          hoverInfo.value = {
            title: d.name || "热心市民",
            sub: `${getZoneLabel(d.zone)} · ${getActivityLabel(d.activity)}`,
            hint: "点击打开 1v1 RPG 抽屉",
          };
        } else if (hit.kind === "resident") {
          const d = hit.data;
          hoverInfo.value = {
            title: `${d.name}（${d.residentDef?.title || "原住民"}）`,
            sub: getZoneLabel(d.zone),
            hint: "点击互动",
          };
        } else if (hit.kind === "building") {
          hoverInfo.value = {
            title: hit.data?.label || "小镇地标",
            sub: getZoneLabel(hit.data?.zone),
            hint: "点击进入",
          };
        } else if (hit.kind === "trophy") {
          hoverInfo.value = {
            title: `🏆 ${hit.data?.title || "镇史摆件"}`,
            sub: hit.data?.subtitle || "",
            hint: hit.data?.taskId ? "点击复盘关联任务" : "点击打开镇史架",
          };
        } else if (hit.kind === "edge_pointer") {
          hoverInfo.value = {
            title: `[!] ${hit.data?.name || "市民"} 正在急报求援`,
            sub: hit.data?.task?.title || "点击飞镜处理",
            hint: "立即支援",
          };
        }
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
  if (typeof patch.showResidents === "boolean") {
    showResidents.value = patch.showResidents;
    engine?.setShowResidents(patch.showResidents);
  }
  if (patch.vividness) {
    vividness.value = patch.vividness;
  }
  try {
    const res = await props.api(`/groups/${encodeURIComponent(props.groupId)}/town/settings`, "PATCH", patch);
    if (res) {
      if (res.vividness) vividness.value = res.vividness;
      if (typeof res.showResidents === "boolean") {
        showResidents.value = res.showResidents;
        engine?.setShowResidents(res.showResidents);
      }
      if (res.budget) budgetInfo.value = res.budget;
    }
    emit("notice", "小镇设置已更新");
  } catch (e) {
    emit("error", e?.message || "更新小镇设置失败");
  } finally {
    savingSettings.value = false;
  }
}

function togglePin(empId) {
  if (!empId) return;
  const next = pinnedIds.value.includes(empId)
    ? pinnedIds.value.filter((id) => id !== empId)
    : [...pinnedIds.value, empId];
  pinnedIds.value = next;
  saveTownPinnedIds(props.user, props.groupId, next);
  engine?.setPinnedIds(next);
}

function onDockChipClick(empId) {
  clearTimeout(clickTimer);
  clickTimer = setTimeout(() => {
    engine?.flyToNpc(empId);
    engine?.setSelectedNpcId(empId);
  }, 190);
}

function onDockChipDblClick(empId) {
  clearTimeout(clickTimer);
  openNpcDrawer(empId);
}

// Drag-to-board assign handlers from Citizen Dock
function onDockDragStart(empId, event) {
  draggingNpcId.value = empId;
  try {
    event.dataTransfer?.setData("text/plain", empId);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "link";
  } catch {}
}

function onStageDragOver(event) {
  if (!draggingNpcId.value) return;
  event.preventDefault();
  engine?.setDragAssignGuide({
    employeeId: draggingNpcId.value,
    clientX: event.clientX,
    clientY: event.clientY,
  });
}

function onStageDrop(event) {
  if (!draggingNpcId.value) return;
  event.preventDefault();
  const empId = draggingNpcId.value;
  const hit = engine?.pickAt(event.clientX, event.clientY);
  clearDragAssign();
  if (hit?.kind === "building" && (hit.data?.action === "open_board" || hit.data?.zone === "guild_board")) {
    openBoard({ track: "gold", assigneeIds: [empId] });
  } else if (hit?.kind === "building" && hit.data?.action === "open_tavern") {
    openTavern("topic");
  } else if (hit?.kind === "building" && hit.data?.action === "open_expedition") {
    openBoard({ track: "side", assigneeIds: [empId] });
  }
}

function onBoardBtnDragOver(event) {
  if (!draggingNpcId.value) return;
  event.preventDefault();
  boardDropHot.value = true;
}

function onBoardBtnDragLeave() {
  boardDropHot.value = false;
}

function onBoardBtnDrop(event) {
  if (!draggingNpcId.value) return;
  event.preventDefault();
  const empId = draggingNpcId.value;
  clearDragAssign();
  openBoard({ track: "gold", assigneeIds: [empId] });
}

function clearDragAssign() {
  draggingNpcId.value = "";
  boardDropHot.value = false;
  engine?.clearDragAssignGuide();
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

watch(() => props.groupId, (nextId) => {
  pinnedIds.value = loadTownPinnedIds(props.user, nextId);
  engine?.setPinnedIds(pinnedIds.value);
  selectedNpcId.value = "";
  activeModal.value = "";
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
  pinnedIds.value = loadTownPinnedIds(props.user, props.groupId);
  void fetchSnapshot();
  void mountTownEngine();
  clockTimer = setInterval(tickLocalClock, 5000);
  document.addEventListener("pointerdown", closePopoversOnOutside);
});

onBeforeUnmount(() => {
  disposed = true;
  clearInterval(clockTimer);
  clearTimeout(clickTimer);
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
    @dragover="onStageDragOver"
    @drop="onStageDrop"
    @dragend="clearDragAssign"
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

    <!-- TOP-LEFT HUD: Town Plaque, 2h Clock, Weather, NPC Counts & Active World Event -->
    <div class="hud-corner hud-tl">
      <div class="town-plaque">
        <button
          v-if="openNavigation"
          type="button"
          class="mobile-nav-btn"
          data-nav-trigger
          aria-label="打开导航"
          @click="openNavigation"
        >
          <Icon name="menu" :size="15" />
        </button>
        <div class="plaque-main">
          <div class="plaque-title-row">
            <span class="plaque-star" aria-hidden="true">✦</span>
            <h1 class="truncate">{{ groupName }}</h1>
          </div>
          <div class="plaque-meta">
            <span class="meta-chip clock" :title="`加速昼夜：现实 2 小时 = 小镇 1 天（镇历第 ${townDay} 日）`">
              {{ phaseInfo.icon }} {{ clockText }} · 第{{ townDay }}日
            </span>
            <span class="meta-chip weather">{{ weatherInfo.icon }} {{ weatherInfo.label }}</span>
            <span class="meta-chip counts" title="赶单中 / 自由漫步">
              ⚒️ {{ runningCount }} · ☕ {{ awakeIdleCount }}
            </span>
          </div>
        </div>
      </div>

      <div v-if="activeWorldEvent" class="world-event-banner" role="status">
        <span class="ev-spark" aria-hidden="true">✨</span>
        <div class="ev-copy">
          <strong>{{ activeWorldEvent.title }}</strong>
          <small>{{ activeWorldEvent.announcement || activeWorldEvent.description }}</small>
        </div>
      </div>
    </div>

    <!-- TOP-RIGHT HUD: Classic Switch (Alt+W), [!] Urgent Bell, Chronicle, Settings Popover, Zoom -->
    <div class="hud-corner hud-tr">
      <div class="hud-btn-group">
        <button
          type="button"
          class="hud-pill classic-btn"
          title="瞬切经典群聊 / 疆域图 / 星空图 (Alt+W，零重连)"
          @click="emit('switch-classic')"
        >
          <Icon name="chat" :size="14" />
          <span class="hide-sm">经典群聊</span>
          <kbd class="kbd-mini hide-md">Alt+W</kbd>
        </button>

        <div class="popover-anchor">
          <button
            type="button"
            class="hud-pill alert-btn"
            :class="{ 'has-urgent': urgentItems.length > 0 }"
            :aria-expanded="alertPopoverOpen"
            title="前线急报与待处理任务"
            @click="alertPopoverOpen = !alertPopoverOpen; settingsPopoverOpen = false"
          >
            <span class="bell-glyph">{{ urgentItems.length ? "[!]" : "🔔" }}</span>
            <span v-if="urgentItems.length" class="urgent-count">{{ urgentItems.length }}</span>
          </button>

          <div v-if="alertPopoverOpen" class="hud-popover alert-popover" role="region" aria-label="前线急报列表">
            <header class="pop-head">
              <strong>🚨 前线急报 ({{ urgentItems.length }})</strong>
              <small>点击飞镜直达战术支援卡</small>
            </header>
            <p v-if="!urgentItems.length" class="pop-empty">全镇风平浪静，暂无需要你拍板的急报任务！</p>
            <ul v-else class="urgent-list">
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
          class="hud-pill news-btn"
          title="翻阅《织星镇晨报》"
          @click="openChronicle"
        >
          <span>📰</span>
          <span class="hide-sm">晨报</span>
          <span v-if="unreadChronicle" class="unread-dot" aria-label="有未读晨报"></span>
        </button>

        <div class="popover-anchor">
          <button
            type="button"
            class="hud-pill"
            :class="{ active: settingsPopoverOpen }"
            :aria-expanded="settingsPopoverOpen"
            title="小镇鲜活度与群设置"
            @click="settingsPopoverOpen = !settingsPopoverOpen; alertPopoverOpen = false"
          >
            <Icon name="settings" :size="14" />
            <span class="hide-sm">设置</span>
          </button>

          <div v-if="settingsPopoverOpen" class="hud-popover settings-popover" role="region" aria-label="小镇设置">
            <header class="pop-head">
              <strong>⚙️ 织星镇设置</strong>
              <button
                type="button"
                class="pop-link-btn"
                @click="settingsPopoverOpen = false; emit('open-panel')"
              >
                群成员与公告 →
              </button>
            </header>

            <div class="setting-block">
              <span class="setting-label">大模型剧场鲜活度档位（离屏自动 0 Token）</span>
              <div class="tier-list">
                <button
                  v-for="opt in VIVIDNESS_OPTIONS"
                  :key="opt.id"
                  type="button"
                  class="tier-btn"
                  :class="{ active: vividness === opt.id }"
                  :disabled="readonly || savingSettings"
                  @click="updateTownSetting({ vividness: opt.id })"
                >
                  <div class="tier-top">
                    <strong>{{ opt.label }}</strong>
                    <span v-if="opt.badge" class="tier-badge">{{ opt.badge }}</span>
                  </div>
                  <small>{{ opt.desc }}</small>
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

            <label class="toggle-row">
              <input
                type="checkbox"
                :checked="showResidents"
                :disabled="readonly || savingSettings"
                @change="updateTownSetting({ showResidents: $event.target.checked })"
              />
              <span>显示常驻零 Token 原住民（老麦 / 星璃 / 阿羽）</span>
            </label>
          </div>
        </div>
      </div>

      <div class="zoom-rack" aria-label="地图缩放控制">
        <button type="button" class="zoom-btn" title="放大" aria-label="放大" @click="engine?.zoomBy(1.25)">+</button>
        <button type="button" class="zoom-btn" title="重置视野" aria-label="重置视野" @click="engine?.resetCamera(true)">◎</button>
        <button type="button" class="zoom-btn" title="缩小" aria-label="缩小" @click="engine?.zoomBy(0.8)">−</button>
      </div>
    </div>

    <!-- HOVER TOOLTIP PILL -->
    <div v-if="hoverInfo && !selectedNpc" class="hover-tooltip" aria-live="polite">
      <strong>{{ hoverInfo.title }}</strong>
      <span v-if="hoverInfo.sub">{{ hoverInfo.sub }}</span>
      <small v-if="hoverInfo.hint">{{ hoverInfo.hint }}</small>
    </div>

    <!-- BOTTOM-LEFT HUD: Collapsible Citizen Dock (Click fly, DblClick RPG Drawer, Drag-to-Board, ★ Pin) -->
    <div class="hud-corner hud-bl">
      <div class="dock-shell" :class="{ collapsed: dockCollapsed }">
        <div class="dock-bar">
          <button type="button" class="dock-toggle" @click="dockCollapsed = !dockCollapsed">
            <span>👥 镇上市民 ({{ sortedDockNpcs.length }})</span>
            <Icon :name="dockCollapsed ? 'arrow-up' : 'down'" :size="13" />
          </button>
          <button
            v-if="!readonly"
            type="button"
            class="dock-invite-btn"
            title="邀请我的热心市民或同事进镇"
            @click="emit('open-panel')"
          >
            <Icon name="plus" :size="13" />
            <span>邀请市民</span>
          </button>
        </div>

        <div v-if="!dockCollapsed" class="dock-chips">
          <p v-if="!sortedDockNpcs.length" class="dock-empty">镇上暂时空荡荡的，点右上「+ 邀请市民」招揽伙伴入镇吧！</p>
          <div
            v-for="emp in sortedDockNpcs"
            :key="emp.employeeId"
            class="citizen-chip"
            :class="{
              selected: selectedNpcId === emp.employeeId,
              urgent: emp.priority === 'task_attention' || emp.task?.needsAttention,
              running: emp.priority === 'task_running',
              sleeping: emp.sleeping,
              pinned: pinnedIds.includes(emp.employeeId),
            }"
            :draggable="!readonly && !emp.sleeping"
            title="单击定位 · 双击私聊抽屉 · 拖至公告板直接派单"
            @click="onDockChipClick(emp.employeeId)"
            @dblclick="onDockChipDblClick(emp.employeeId)"
            @dragstart="onDockDragStart(emp.employeeId, $event)"
          >
            <span class="chip-avatar">
              <PixelAvatar
                :role="getPixelPropsForAvatar(emp.avatar, emp.employeeId).role"
                :hex="getPixelPropsForAvatar(emp.avatar, emp.employeeId).hex"
              />
              <i v-if="emp.priority === 'task_attention' || emp.task?.needsAttention" class="dot-badge urgent">!</i>
              <i v-else-if="emp.priority === 'task_running'" class="dot-badge running"></i>
              <i v-else-if="emp.reverseQuest" class="dot-badge idea">💡</i>
            </span>
            <span class="chip-name truncate">{{ emp.name }}</span>
            <button
              type="button"
              class="pin-btn"
              :class="{ active: pinnedIds.includes(emp.employeeId) }"
              :title="pinnedIds.includes(emp.employeeId) ? '取消星标高亮' : '星标常驻高亮'"
              @click.stop="togglePin(emp.employeeId)"
            >★</button>
            <button
              type="button"
              class="chat-quick-btn"
              title="打开 1v1 RPG 抽屉"
              @click.stop="openNpcDrawer(emp.employeeId)"
            >聊</button>
          </div>
        </div>
      </div>
    </div>

    <!-- BOTTOM-RIGHT HUD: Guild Board (Drag-Assign Drop Target), Tavern & Log, Trophy Shelf -->
    <div class="hud-corner hud-br">
      <button
        type="button"
        class="action-pill board-pill"
        :class="{ 'drop-hot': boardDropHot, 'drag-ready': !!draggingNpcId }"
        @click="openBoard({ track: 'gold' })"
        @dragover="onBoardBtnDragOver"
        @dragleave="onBoardBtnDragLeave"
        @drop="onBoardBtnDrop"
      >
        <span class="pill-ico" aria-hidden="true">📜</span>
        <span>{{ draggingNpcId ? "松开直接派单！" : "公会公告板" }}</span>
        <span v-if="urgentItems.length" class="pill-count alert">{{ urgentItems.length }}</span>
        <span v-else-if="awaitingSideQuestCount" class="pill-count choice">{{ awaitingSideQuestCount }}</span>
      </button>

      <button type="button" class="action-pill tavern-pill" @click="openTavern('topic')">
        <span class="pill-ico" aria-hidden="true">🍺</span>
        <span>酒馆话题 & 日志</span>
      </button>

      <button type="button" class="action-pill trophy-pill" @click="openTrophyShelf">
        <span class="pill-ico" aria-hidden="true">🏆</span>
        <span>镇史架</span>
        <span v-if="trophies.length" class="pill-count gold">{{ trophies.length }}</span>
      </button>
    </div>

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
  padding: 10px 16px;
  border: 3px solid #2a1d28;
  border-radius: 12px;
  background: #fff7e6;
  color: #2a1d28;
  font-size: 13px;
  font-weight: 800;
  box-shadow: 0 5px 0 #78472b;
}
.town-error-toast {
  position: absolute;
  top: 66px;
  left: 50%;
  z-index: 35;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  border: 2px solid #9a3730;
  border-radius: 10px;
  background: #fdeceb;
  color: #9a3730;
  font-size: 12px;
  font-weight: 700;
}
.mini-close {
  border: 0;
  background: transparent;
  color: inherit;
  min-height: 20px;
  padding: 0 4px;
  font-weight: 900;
}

/* 4-Corner Cozy HUD */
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
  gap: 8px;
  max-width: min(440px, calc(100vw - 24px));
}
.hud-tr {
  top: 12px;
  right: 12px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}
.hud-bl {
  left: 12px;
  bottom: 12px;
  max-width: min(760px, calc(100% - 390px));
}
.hud-br {
  right: 12px;
  bottom: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}

/* Top-Left Town Plaque */
.town-plaque {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 13px;
  border: 2.5px solid #2a1d28;
  border-radius: 12px;
  background: rgba(255, 247, 230, 0.94);
  color: #2a1d28;
  box-shadow: 0 4px 0 #78472b, inset 0 0 0 2px #e6b97a;
  backdrop-filter: blur(4px);
}
.mobile-nav-btn {
  display: none;
  width: 30px;
  height: 30px;
  min-height: 30px;
  padding: 0;
  border: 2px solid #2a1d28;
  border-radius: 8px;
  background: #f3e3c6;
  color: #2a1d28;
}
.plaque-main {
  min-width: 0;
  display: grid;
  gap: 3px;
}
.plaque-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.plaque-star {
  color: #e87a58;
  font-size: 13px;
}
.plaque-title-row h1 {
  margin: 0;
  font-size: 14.5px;
  font-weight: 900;
  color: #2a1d28;
  letter-spacing: 0.02em;
}
.plaque-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  font-size: 11px;
  font-weight: 700;
}
.meta-chip {
  padding: 1px 6px;
  border-radius: 6px;
  background: #f3e3c6;
  border: 1px solid #d9c2a0;
  color: #5c3a23;
}
.meta-chip.clock {
  font-family: var(--mono);
  color: #78472b;
}
.world-event-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 11px;
  border: 2px solid #2a1d28;
  border-radius: 10px;
  background: linear-gradient(90deg, #fff1a8 0%, #ffd972 100%);
  color: #2a1d28;
  box-shadow: 0 3px 0 #78472b;
}
.ev-spark {
  font-size: 16px;
}
.ev-copy {
  display: grid;
  gap: 1px;
  min-width: 0;
}
.ev-copy strong {
  font-size: 12px;
  font-weight: 900;
}
.ev-copy small {
  font-size: 11px;
  color: #5c3a23;
}

/* Top-Right Controls */
.hud-btn-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.popover-anchor {
  position: relative;
}
.hud-pill {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 34px;
  padding: 0 11px;
  border: 2.5px solid #2a1d28;
  border-radius: 10px;
  background: rgba(255, 247, 230, 0.94);
  color: #2a1d28;
  font-size: 12px;
  font-weight: 800;
  box-shadow: 0 3px 0 #78472b;
  backdrop-filter: blur(4px);
}
.hud-pill:hover {
  background: #fff9d6;
  transform: translateY(-1px);
}
.hud-pill.active {
  background: #ffd972;
}
.hud-pill.alert-btn.has-urgent {
  background: #e64848;
  color: #fff;
  box-shadow: 0 3px 0 #782020;
  animation: urgentPulse 1.5s ease-in-out infinite;
}
@keyframes urgentPulse {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-2px); }
}
.urgent-count {
  padding: 0 5px;
  border-radius: 999px;
  background: #fff;
  color: #9a3730;
  font-size: 11px;
  font-weight: 900;
}
.unread-dot {
  position: absolute;
  top: -3px;
  right: -3px;
  width: 10px;
  height: 10px;
  border: 2px solid #2a1d28;
  border-radius: 50%;
  background: #e64848;
}
.kbd-mini {
  padding: 1px 4px;
  border: 1px solid #c78f52;
  border-radius: 4px;
  background: #f3e3c6;
  color: #78472b;
  font-size: 10px;
}
.zoom-rack {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border: 2px solid #2a1d28;
  border-radius: 9px;
  background: rgba(255, 247, 230, 0.92);
  box-shadow: 0 3px 0 #78472b;
}
.zoom-btn {
  width: 26px;
  height: 26px;
  min-height: 26px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: #2a1d28;
  font-size: 14px;
  font-weight: 900;
}
.zoom-btn:hover {
  background: #ffd972;
}

/* Popovers */
.hud-popover {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 45;
  width: 308px;
  max-width: calc(100vw - 24px);
  padding: 12px;
  border: 2.5px solid #2a1d28;
  border-radius: 12px;
  background: #fff7e6;
  color: #2a1d28;
  box-shadow: 0 6px 0 #78472b, 0 14px 32px rgba(30, 20, 31, 0.35);
  display: grid;
  gap: 10px;
}
.pop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-bottom: 6px;
  border-bottom: 1.5px dashed #d9c2a0;
  font-size: 12.5px;
}
.pop-head small {
  font-size: 11px;
  color: #78563c;
}
.pop-link-btn {
  min-height: 24px;
  padding: 0 8px;
  border: 1.5px solid #c78f52;
  border-radius: 6px;
  background: #f3e3c6;
  color: #78472b;
  font-size: 11px;
  font-weight: 800;
}
.pop-empty {
  padding: 12px 4px;
  text-align: center;
  font-size: 12px;
  color: #78563c;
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
  border: 1.5px solid #e64848;
  border-radius: 8px;
  background: #fff1ec;
  color: #2a1d28;
  text-align: left;
}
.urgent-dot {
  padding: 1px 5px;
  border-radius: 5px;
  background: #e64848;
  color: #fff;
  font-size: 10.5px;
  font-weight: 900;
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
  font-size: 11.5px;
  font-weight: 800;
  color: #78472b;
}
.tier-list {
  display: grid;
  gap: 5px;
}
.tier-btn {
  display: grid;
  justify-items: start;
  gap: 2px;
  padding: 7px 9px;
  border: 1.5px solid #d9c2a0;
  border-radius: 8px;
  background: #fffcf5;
  color: #2a1d28;
  text-align: left;
  white-space: normal;
}
.tier-btn.active {
  border-color: #2a1d28;
  background: #ffd972;
  box-shadow: 0 2px 0 #78472b;
}
.tier-top {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
}
.tier-badge {
  padding: 0 5px;
  border-radius: 4px;
  background: #e87a58;
  color: #fff7e6;
  font-size: 10px;
  font-weight: 800;
}
.tier-btn small {
  font-size: 10.5px;
  color: #6b4e38;
  line-height: 1.35;
}
.budget-meter {
  display: grid;
  gap: 4px;
  padding: 7px 9px;
  border-radius: 8px;
  background: #f3e3c6;
  font-size: 11px;
}
.budget-row {
  display: flex;
  justify-content: space-between;
  font-weight: 700;
  color: #5c3a23;
}
.budget-track {
  height: 6px;
  border-radius: 999px;
  background: #d9c2a0;
  overflow: hidden;
}
.budget-track i {
  display: block;
  height: 100%;
  background: #e87a58;
}
.budget-warn {
  color: #9a3730;
  font-size: 10.5px;
}
.toggle-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding-top: 6px;
  border-top: 1.5px dashed #d9c2a0;
  font-size: 12px;
  font-weight: 700;
  color: #2a1d28;
  cursor: pointer;
}

/* Hover Tooltip */
.hover-tooltip {
  position: absolute;
  left: 50%;
  bottom: 18px;
  z-index: 18;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border: 2px solid #2a1d28;
  border-radius: 999px;
  background: rgba(255, 247, 230, 0.95);
  color: #2a1d28;
  font-size: 12px;
  box-shadow: 0 3px 0 #78472b;
  pointer-events: none;
  white-space: nowrap;
}
.hover-tooltip small {
  padding: 1px 6px;
  border-radius: 999px;
  background: #ffd972;
  font-size: 10.5px;
  font-weight: 800;
}

/* Bottom-Left Citizen Dock */
.dock-shell {
  display: grid;
  gap: 6px;
  padding: 7px 9px;
  border: 2.5px solid #2a1d28;
  border-radius: 12px;
  background: rgba(255, 247, 230, 0.94);
  box-shadow: 0 4px 0 #78472b, inset 0 0 0 2px #e6b97a;
  backdrop-filter: blur(4px);
}
.dock-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.dock-toggle {
  min-height: 24px;
  padding: 0 6px;
  border: 0;
  background: transparent;
  color: #2a1d28;
  font-size: 12px;
  font-weight: 900;
}
.dock-invite-btn {
  min-height: 24px;
  padding: 0 8px;
  border: 1.5px solid #2a1d28;
  border-radius: 7px;
  background: #ffd972;
  color: #2a1d28;
  font-size: 11px;
  font-weight: 800;
}
.dock-chips {
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  overflow-x: auto;
  padding-bottom: 2px;
}
.dock-empty {
  font-size: 11.5px;
  color: #78563c;
  padding: 2px 4px;
}
.citizen-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  padding: 2px 5px 2px 3px;
  border: 2px solid #c78f52;
  border-radius: 999px;
  background: #fffcf5;
  color: #2a1d28;
  font-size: 11.5px;
  font-weight: 800;
  cursor: pointer;
}
.citizen-chip:hover {
  border-color: #2a1d28;
  background: #fff9d6;
}
.citizen-chip.selected {
  border-color: #2a1d28;
  background: #ffd972;
}
.citizen-chip.urgent {
  border-color: #e64848;
  background: #fff1ec;
}
.citizen-chip.sleeping {
  opacity: 0.72;
}
.chip-avatar {
  position: relative;
  display: inline-grid;
  width: 24px;
  height: 24px;
  border: 1.5px solid #2a1d28;
  border-radius: 50%;
  overflow: visible;
  background: #f3e3c6;
  flex: none;
}
.chip-avatar > :first-child {
  border-radius: 50%;
  overflow: hidden;
}
.dot-badge {
  position: absolute;
  top: -3px;
  right: -3px;
  display: grid;
  place-items: center;
  width: 12px;
  height: 12px;
  border: 1.5px solid #2a1d28;
  border-radius: 50%;
  font-style: normal;
  font-size: 8.5px;
  font-weight: 900;
  line-height: 1;
}
.dot-badge.running {
  background: #5e9941;
  animation: dotPulse 1.4s ease-in-out infinite;
}
.dot-badge.urgent {
  background: #e64848;
  color: #fff;
}
.dot-badge.idea {
  background: #94e2f0;
  font-size: 7px;
}
@keyframes dotPulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.22); }
}
.chip-name {
  max-width: 72px;
}
.pin-btn {
  width: 18px;
  height: 18px;
  min-height: 18px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #b8a38c;
  font-size: 12px;
}
.pin-btn.active {
  color: #e87a58;
}
.chat-quick-btn {
  min-height: 19px;
  padding: 0 6px;
  border: 1.5px solid #2a1d28;
  border-radius: 999px;
  background: #f3e3c6;
  color: #2a1d28;
  font-size: 10px;
  font-weight: 900;
}
.chat-quick-btn:hover {
  background: #e87a58;
  color: #fff7e6;
}

/* Bottom-Right Action Pills */
.action-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 38px;
  padding: 0 13px;
  border: 2.5px solid #2a1d28;
  border-radius: 12px;
  background: rgba(255, 247, 230, 0.96);
  color: #2a1d28;
  font-size: 12.5px;
  font-weight: 900;
  box-shadow: 0 4px 0 #78472b;
  transition: transform 0.12s ease, background 0.12s ease;
}
.action-pill:hover {
  transform: translateY(-2px);
  background: #fff9d6;
}
.board-pill {
  background: linear-gradient(180deg, #fff1a8 0%, #ffd972 100%);
}
.board-pill.drag-ready {
  border-style: dashed;
  border-color: #e87a58;
}
.board-pill.drop-hot {
  transform: scale(1.06) translateY(-2px);
  background: #e87a58;
  color: #fff7e6;
}
.pill-ico {
  font-size: 15px;
}
.pill-count {
  padding: 0 6px;
  border: 1.5px solid #2a1d28;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 900;
}
.pill-count.alert { background: #e64848; color: #fff; }
.pill-count.choice { background: #e87a58; color: #fff; }
.pill-count.gold { background: #ffd972; color: #2a1d28; }

/* Harmonious Dark Lantern-Wood HUD Theme */
[data-town-theme="dark"] .town-plaque,
[data-town-theme="dark"] .hud-pill,
[data-town-theme="dark"] .zoom-rack,
[data-town-theme="dark"] .dock-shell,
[data-town-theme="dark"] .action-pill,
[data-town-theme="dark"] .hud-popover,
[data-town-theme="dark"] .hover-tooltip,
[data-town-theme="dark"] .town-loading-pill {
  background: rgba(36, 27, 38, 0.93);
  color: #f6ead4;
  border-color: #c78f52;
  box-shadow: 0 4px 0 #4d2e1e, 0 10px 24px rgba(0, 0, 0, 0.45);
}
[data-town-theme="dark"] .plaque-title-row h1,
[data-town-theme="dark"] .dock-toggle,
[data-town-theme="dark"] .zoom-btn,
[data-town-theme="dark"] .toggle-row {
  color: #fff3d6;
}
[data-town-theme="dark"] .meta-chip,
[data-town-theme="dark"] .kbd-mini {
  background: #2f2332;
  border-color: #6b462b;
  color: #ffd972;
}
[data-town-theme="dark"] .board-pill {
  background: linear-gradient(180deg, #b87338 0%, #8c4d27 100%);
  color: #fff9d6;
}
[data-town-theme="dark"] .citizen-chip,
[data-town-theme="dark"] .tier-btn,
[data-town-theme="dark"] .urgent-row {
  background: #2c2030;
  border-color: #78472b;
  color: #f6ead4;
}
[data-town-theme="dark"] .citizen-chip.selected,
[data-town-theme="dark"] .tier-btn.active {
  background: #ffd972;
  color: #2a1d28;
}
[data-town-theme="dark"] .tier-btn small,
[data-town-theme="dark"] .pop-empty,
[data-town-theme="dark"] .pop-head small {
  color: #cbb59c;
}
[data-town-theme="dark"] .budget-meter {
  background: #1d1520;
}
[data-town-theme="dark"] .budget-row {
  color: #ffd972;
}
[data-town-theme="dark"] .chat-quick-btn,
[data-town-theme="dark"] .pop-link-btn,
[data-town-theme="dark"] .mobile-nav-btn {
  background: #3a2a3b;
  border-color: #8c5a37;
  color: #ffd972;
}
[data-town-theme="dark"] .dock-invite-btn {
  background: #e87a58;
  border-color: #ffd972;
  color: #1e141f;
}
[data-town-theme="dark"] .world-event-banner {
  background: linear-gradient(90deg, #5c3a23 0%, #78472b 100%);
  border-color: #ffd972;
  color: #fff9d6;
}
[data-town-theme="dark"] .ev-copy small {
  color: #f3e3c6;
}

@media (max-width: 1099px) {
  .mobile-nav-btn {
    display: inline-grid;
    place-items: center;
  }
}
@media (max-width: 900px) {
  .hide-md {
    display: none;
  }
  .hud-bl {
    max-width: calc(100% - 24px);
    bottom: 60px;
  }
}
@media (max-width: 640px) {
  .hide-sm {
    display: none;
  }
  .hud-tl {
    top: 8px;
    left: 8px;
  }
  .hud-tr {
    top: 8px;
    right: 8px;
  }
  .hud-br {
    right: 8px;
    bottom: 8px;
    gap: 5px;
  }
  .action-pill {
    min-height: 34px;
    padding: 0 10px;
    font-size: 11.5px;
  }
  .hover-tooltip {
    display: none;
  }
}
</style>
