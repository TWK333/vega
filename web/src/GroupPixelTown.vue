<script setup vapor>
import {
  computed,
  defineVaporAsyncComponent,
  inject,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  watch,
} from "vue";
import Icon from "./Icon.vue";
import { theme } from "./theme.js";
import {
  OFFICE_ENGINE_STYLES,
  OFFICE_ENGINE_STYLE_META,
  generateOfficeLayout,
} from "../../shared/office-layout";
import { TOWN_RESIDENTS, pickResidentLine } from "../../shared/town-residents";
import { dayPhaseForHour } from "../../shared/town-types";
import { resolveTownAvatar } from "./chibi-locomotion.js";
import { groupMapUserKey } from "./group-map-pref.js";
import {
  DEFAULT_OFFICE_STYLE,
  createOfficeStyleController,
  normalizeOfficeStyle,
} from "./town-stage-pref.js";
import {
  OFFICE_CAMERA_PRESETS,
  RESIDENT_MODE_OPTIONS,
  VIVIDNESS_OPTIONS,
  formatOfficeFloorplanLabel,
  formatTownHour,
  getDayPhaseInfo,
  getWeatherInfo,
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
  officeStyle: { type: String, default: "" },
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
  "update:office-style",
  "open-panel",
  "open-task",
  "open-employee",
  "refresh-group",
  "refresh-work",
  "notice",
  "error",
]);

const openNavigation = inject("openNavigation", null);

const stageEl = ref(null);
const stageHost3d = ref(null);
const stageCanvas = ref(null);
const loading = ref(true);
const switchingStyle = ref(false);
const loadError = ref("");

// Per-user office render style ("3d" | "25d" | "pixel", default "3d")
const officeStylePref = createOfficeStyleController(props.user);
const initialStyle = normalizeOfficeStyle(props.officeStyle, null) || officeStylePref.getStyle();
const requestedStyle = ref(initialStyle);
const activeEngineStyle = ref(initialStyle);
const webglUnavailable = ref(false);

// Per-group floorplan seed & shared deterministic OfficeLayout
const layoutSeed = ref(0);
const randomizingLayout = ref(false);
const activePreset = ref("overview");

// Low-frequency UI state (NEVER 60fps Canvas/WebGL coordinates!)
const snapshot = shallowRef(null);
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

// Minimal Glass HUD popovers & Quick-Dispatch Bar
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

function computeDeskTier(count) {
  const n = Number.isFinite(Number(count)) ? Math.max(1, Math.floor(Number(count))) : 4;
  return Math.max(4, Math.min(12, Math.ceil(n / 2) * 2));
}

const layoutCitizenCount = computed(() => {
  const snapCount = Array.isArray(npcs.value) ? npcs.value.length : 0;
  const groupCount = Array.isArray(props.group?.employees) ? props.group.employees.length : 0;
  return Math.max(1, snapCount || groupCount || 4);
});

const currentLayout = shallowRef(
  generateOfficeLayout(props.groupId || "default-group", layoutSeed.value, layoutCitizenCount.value),
);

let engine = null;
let mountToken = 0;
let disposed = false;
let clockTimer = 0;
let lastServerClockSyncAt = Date.now();
let lastServerTownHour = 10;
let webglFallbackNotified = false;

const groupName = computed(() => props.group?.name || snapshot.value?.groupName || "织星工作室");
const phaseInfo = computed(() => getDayPhaseInfo(dayPhase.value));
const weatherInfo = computed(() => getWeatherInfo(weather.value));
const clockText = computed(() => formatTownHour(townHour.value));
const floorplanLabel = computed(() => formatOfficeFloorplanLabel(currentLayout.value));
const floorplanTooltip = computed(() => {
  const l = currentLayout.value;
  if (!l) return "点击更换本群专属户型";
  const prefix = `${l.theme?.label || ""}（${l.theme?.subtitle || ""}） · ${l.archetypeLabel || ""}（${l.archetypeDesc || ""}）`;
  return props.readonly ? `${prefix} · 只读模式` : `${prefix} · 点击随机切换本群专属户型`;
});
const residentModeDesc = computed(
  () => RESIDENT_MODE_OPTIONS.find((opt) => opt.id === residentMode.value)?.desc || "",
);
const styleOptions = computed(() =>
  OFFICE_ENGINE_STYLES.map((id) => ({
    ...OFFICE_ENGINE_STYLE_META[id],
    unavailable: id === "3d" && webglUnavailable.value,
  })),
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
      Boolean(
        n.task &&
          (n.task.status === "running" ||
            n.task.status === "recovering" ||
            n.task.status === "queued" ||
            n.task.needsAttention),
      ),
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
          employeeName: member.name || "成员",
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

const awaitingSideQuestCount = computed(
  () => (sideQuests.value || []).filter((q) => q.status === "awaiting_choice").length,
);

const budgetPercent = computed(() => {
  const b = budgetInfo.value;
  if (!b || !b.dailyCap) return 0;
  return Math.min(100, Math.round((b.usedTokens / b.dailyCap) * 100));
});

function syncLayout(groupId, seed, citizenCount, { pushToEngine = true } = {}) {
  const safeGid = String(groupId || props.groupId || "default-group").trim() || "default-group";
  const safeSeed = Number.isFinite(Number(seed)) ? Math.trunc(Number(seed)) : 0;
  const safeCount = Math.max(1, Number.isFinite(Number(citizenCount)) ? Math.floor(Number(citizenCount)) : 4);
  const cur = currentLayout.value;
  const sameLayout =
    cur &&
    cur.groupId === safeGid &&
    cur.layoutSeed === safeSeed &&
    (cur.desks?.length || 0) === computeDeskTier(safeCount);
  if (sameLayout) return cur;

  const next = generateOfficeLayout(safeGid, safeSeed, safeCount);
  currentLayout.value = next;
  if (pushToEngine && engine) {
    engine.setLayout(next);
  }
  return next;
}

function patchCachedSnapshotSeed(seed) {
  if (!snapshot.value || !Number.isFinite(seed)) return;
  snapshot.value = {
    ...snapshot.value,
    town: {
      ...(snapshot.value.town || {}),
      layoutSeed: seed,
    },
  };
}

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
    if (typeof snap.town.layoutSeed === "number" && Number.isFinite(snap.town.layoutSeed)) {
      layoutSeed.value = Math.trunc(snap.town.layoutSeed);
    }
    activeWorldEvent.value = snap.town.activeEvent || null;
    budgetInfo.value = snap.town.budget || null;
  }
  npcs.value = Array.isArray(snap.npcs) ? snap.npcs : [];
  trophies.value = Array.isArray(snap.trophies) ? snap.trophies : [];
  sideQuests.value = Array.isArray(snap.sideQuests) ? snap.sideQuests : [];
  tavernTopics.value = Array.isArray(snap.tavernTopics) ? snap.tavernTopics : [];
  latestChronicle.value = snap.latestChronicle || null;
  unreadChronicle.value = Boolean(snap.unreadChronicle);

  syncLayout(snap.groupId || props.groupId, layoutSeed.value, layoutCitizenCount.value, { pushToEngine: true });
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
    if (!disposed) loadError.value = e?.message || "加载工作室状态失败";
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

function applyCameraPreset(presetId) {
  activePreset.value = presetId || "overview";
  engine?.flyToPreset(activePreset.value);
}

function handleZoneSelect(zoneObj) {
  if (!zoneObj) return;
  switch (zoneObj.action) {
    case "territory_map":
      openTownMap("territory");
      return;
    case "star_map":
      openTownMap("star");
      return;
    case "tavern":
      openTavern("topic");
      return;
    case "board":
    case "desks":
      openBoard({ track: "gold" });
      return;
    case "trophies":
      openTrophyShelf();
      return;
    case "lounge":
      applyCameraPreset("lounge");
      return;
    default:
      if (zoneObj.zone) engine?.flyToZone(zoneObj.zone);
  }
}

function handleResidentSelect(actor) {
  const id = actor?.id || "";
  if (id) engine?.flyToNpc(id);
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
    emit("notice", targetEmployeeIds.length ? "任务已直派给指定同事" : "任务已发往看板，团队正自动认领");
  } catch (e) {
    emit("error", e?.message || "发布任务失败");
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

function destroyEngine() {
  if (engine) {
    try {
      engine.destroy();
    } catch {}
    engine = null;
  }
}

const engineCallbacks = {
  onSelectNpc(actor) {
    if (actor?.id) openNpcDrawer(actor.id);
  },
  onSelectResident(actor) {
    handleResidentSelect(actor);
  },
  onSelectZone(zoneObj) {
    handleZoneSelect(zoneObj);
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
};

async function mountOfficeEngine(targetStyle) {
  if (disposed) return;
  const token = ++mountToken;
  let desired = normalizeOfficeStyle(targetStyle, DEFAULT_OFFICE_STYLE);

  destroyEngine();
  switchingStyle.value = true;

  try {
    let factory = null;
    let resolved = desired;

    if (desired === "3d") {
      const mod3d = await import("./office-engine-3d.js");
      if (disposed || token !== mountToken) return;
      if (typeof mod3d.isWebGLAvailable === "function" && !mod3d.isWebGLAvailable()) {
        webglUnavailable.value = true;
        resolved = "25d";
        if (!webglFallbackNotified) {
          webglFallbackNotified = true;
          emit("notice", "当前浏览器不支持 WebGL，已平滑切换为 2.5D 等距工作室视图");
        }
      } else {
        factory = mod3d.createOfficeEngine3D;
      }
    }

    if (resolved === "25d") {
      const { createOfficeEngine25D } = await import("./office-engine-25d.js");
      if (disposed || token !== mountToken) return;
      factory = createOfficeEngine25D;
    } else if (resolved === "pixel") {
      const { createOfficeEnginePixel } = await import("./office-engine-pixel.js");
      if (disposed || token !== mountToken) return;
      factory = createOfficeEnginePixel;
    }

    activeEngineStyle.value = resolved;
    await nextTick();
    if (disposed || token !== mountToken || !factory) return;

    const layout = syncLayout(props.groupId, layoutSeed.value, layoutCitizenCount.value, { pushToEngine: false });
    const options = {
      layout,
      groupId: props.groupId || layout.groupId,
      layoutSeed: layoutSeed.value,
      citizenCount: layoutCitizenCount.value,
      residentMode: residentMode.value,
      showResidents: residentMode.value !== "off",
      residents: TOWN_RESIDENTS,
      pickResidentLine,
      resolveTownAvatar,
      callbacks: engineCallbacks,
    };

    if (resolved === "3d") {
      if (!stageHost3d.value) return;
      try {
        engine = factory(stageHost3d.value, options);
      } catch {
        // Runtime WebGL context creation failure -> seamless fallback to 2.5D
        webglUnavailable.value = true;
        if (!webglFallbackNotified) {
          webglFallbackNotified = true;
          emit("notice", "3D 渲染上下文初始化受限，已自动回退至 2.5D 视图");
        }
        if (token === mountToken && !disposed) {
          await mountOfficeEngine("25d");
        }
        return;
      }
    } else {
      if (!stageCanvas.value) return;
      engine = factory(stageCanvas.value, options);
    }

    if (disposed || token !== mountToken) {
      destroyEngine();
      return;
    }

    activePreset.value = "overview";
    engine.setResidentMode(residentMode.value);
    if (snapshot.value) {
      engine.applySnapshot(snapshot.value);
    }
    if (selectedNpcId.value) {
      engine.setSelectedNpcId(selectedNpcId.value);
      engine.setFocusedNpcId(selectedNpcId.value);
    }
    engine.resize();
    if (!props.active || activeModal.value === "map") {
      engine.pause();
    }
  } catch (e) {
    if (!disposed && token === mountToken) {
      loadError.value = e?.message || "工作室视图引擎初始化失败";
    }
  } finally {
    if (!disposed && token === mountToken) {
      switchingStyle.value = false;
    }
  }
}

function selectOfficeStyle(style) {
  const normalized = officeStylePref.selectStyle(style, props.user);
  requestedStyle.value = normalized;
  emit("update:office-style", normalized);
  if (normalized === activeEngineStyle.value && engine) return;
  void mountOfficeEngine(normalized);
}

async function randomizeFloorplan() {
  if (props.readonly || randomizingLayout.value || !props.api || !props.groupId) return;
  randomizingLayout.value = true;
  try {
    const res = await props.api(`/groups/${encodeURIComponent(props.groupId)}/town/settings`, "PATCH", {
      randomizeLayout: true,
    });
    if (disposed) return;
    if (typeof res?.layoutSeed === "number" && Number.isFinite(res.layoutSeed)) {
      const nextSeed = Math.trunc(res.layoutSeed);
      layoutSeed.value = nextSeed;
      patchCachedSnapshotSeed(nextSeed);
      const nextLayout = syncLayout(props.groupId, nextSeed, layoutCitizenCount.value, { pushToEngine: true });
      activePreset.value = "overview";
      emit("notice", `已切换为「${formatOfficeFloorplanLabel(nextLayout)}」专属户型`);
    }
  } catch (e) {
    emit("error", e?.message || "更换户型失败");
  } finally {
    if (!disposed) randomizingLayout.value = false;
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
      if (typeof res.layoutSeed === "number" && Number.isFinite(res.layoutSeed)) {
        layoutSeed.value = Math.trunc(res.layoutSeed);
        patchCachedSnapshotSeed(layoutSeed.value);
        syncLayout(props.groupId, layoutSeed.value, layoutCitizenCount.value, { pushToEngine: true });
      }
      if (res.budget) budgetInfo.value = res.budget;
    }
    emit("notice", "工作室设置已更新");
  } catch (e) {
    emit("error", e?.message || "更新工作室设置失败");
  } finally {
    savingSettings.value = false;
  }
}

function resetTownCamera() {
  settingsPopoverOpen.value = false;
  activePreset.value = "overview";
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

// Live SSE Town Event Handler (ZERO reconnect when switching 3D / 2.5D / Pixel!)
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
    if ("event" in ev.data) {
      activeWorldEvent.value = ev.data.event || null;
    }
    if (ev.data.weather) weather.value = ev.data.weather;
    syncClockAnchor(ev.data.townHour, ev.data.townDay, ev.data.dayPhase);
    if (typeof ev.data.layoutSeed === "number" && Number.isFinite(ev.data.layoutSeed)) {
      const incomingSeed = Math.trunc(ev.data.layoutSeed);
      if (incomingSeed !== layoutSeed.value) {
        layoutSeed.value = incomingSeed;
        patchCachedSnapshotSeed(incomingSeed);
        const syncedLayout = syncLayout(props.groupId, incomingSeed, layoutCitizenCount.value, { pushToEngine: true });
        activePreset.value = "overview";
        if (!randomizingLayout.value) {
          emit("notice", `已切换为「${formatOfficeFloorplanLabel(syncedLayout)}」专属户型`);
        }
      }
    }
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

watch(() => props.officeStyle, (nextPropStyle) => {
  const normalized = normalizeOfficeStyle(nextPropStyle, null);
  if (!normalized || normalized === requestedStyle.value) return;
  requestedStyle.value = normalized;
  officeStylePref.selectStyle(normalized, props.user);
  if (normalized !== activeEngineStyle.value || !engine) {
    void mountOfficeEngine(normalized);
  }
});

watch(() => groupMapUserKey(props.user), () => {
  if (normalizeOfficeStyle(props.officeStyle, null)) return;
  const synced = officeStylePref.syncUser(props.user);
  if (synced !== requestedStyle.value) {
    requestedStyle.value = synced;
    void mountOfficeEngine(synced);
  }
});

watch(() => props.groupId, (gid) => {
  selectedNpcId.value = "";
  activeModal.value = "";
  quickDraft.value = "";
  latestBoardReactions.value = null;
  activePreset.value = "overview";
  snapshot.value = null;
  layoutSeed.value = 0;
  syncLayout(gid, 0, layoutCitizenCount.value, { pushToEngine: true });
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

watch(
  [() => props.active, () => activeModal.value === "map"],
  ([isActive, mapOpen]) => {
    if (!engine) return;
    if (isActive && !mapOpen) {
      engine.resume();
      void reportViewport(engine.getViewportSummary());
    } else {
      engine.pause();
      if (!isActive) {
        void reportViewport({ hidden: true, mode: "town" });
      }
    }
  },
);

function closePopoversOnOutside(e) {
  if (!alertPopoverOpen.value && !settingsPopoverOpen.value) return;
  const target = e.target;
  if (target instanceof Element && target.closest(".hud-tr")) return;
  alertPopoverOpen.value = false;
  settingsPopoverOpen.value = false;
}

onMounted(() => {
  void fetchSnapshot();
  void mountOfficeEngine(requestedStyle.value);
  clockTimer = setInterval(tickLocalClock, 5000);
  document.addEventListener("pointerdown", closePopoversOnOutside);
});

onBeforeUnmount(() => {
  disposed = true;
  mountToken++;
  clearInterval(clockTimer);
  document.removeEventListener("pointerdown", closePopoversOnOutside);
  void reportViewport({ hidden: true, mode: "classic" });
  destroyEngine();
});
</script>

<template>
  <section
    ref="stageEl"
    class="office-stage"
    :data-town-theme="theme === 'ink-dark' ? 'dark' : 'light'"
    :data-office-style="activeEngineStyle"
    aria-label="织星工作室多视角实时空间"
  >
    <!-- Dedicated 3D WebGL Host Container -->
    <div
      v-show="activeEngineStyle === '3d'"
      ref="stageHost3d"
      class="stage-surface stage-host-3d"
    ></div>

    <!-- Dedicated 2.5D Vector & Flat Pixel Canvas -->
    <canvas
      v-show="activeEngineStyle !== '3d'"
      ref="stageCanvas"
      class="stage-surface stage-canvas"
      :class="{ 'is-pixel': activeEngineStyle === 'pixel' }"
    ></canvas>

    <!-- Loading / Style Switch Pill -->
    <div v-if="(loading && !snapshot) || switchingStyle" class="stage-loading-pill" role="status">
      <span class="spinner" aria-hidden="true"></span>
      <span>{{ switchingStyle && snapshot ? `切换至 ${OFFICE_ENGINE_STYLE_META[requestedStyle]?.shortLabel || "工作室"} 视角…` : `正在步入 ${groupName}…` }}</span>
    </div>

    <p v-if="loadError" class="stage-error-toast" role="alert">
      <span>{{ loadError }}</span>
      <button type="button" class="mini-close" @click="loadError = ''">×</button>
    </p>

    <!-- TOP-LEFT GLASS HUD: Studio Plaque + Per-Group Floorplan Randomizer -->
    <div class="hud-corner hud-tl">
      <div class="tl-row">
        <div
          class="glass-pill studio-status-pill"
          :title="`第 ${townDay} 日 · ${phaseInfo.label} · ${weatherInfo.label}`"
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
            <span class="active-dot" aria-hidden="true"></span>
            {{ runningCount }}
          </span>
        </div>

        <button
          type="button"
          class="glass-pill floorplan-pill"
          :disabled="readonly || randomizingLayout"
          :title="floorplanTooltip"
          aria-label="更换本群专属户型"
          @click="randomizeFloorplan"
        >
          <span class="dice-glyph" :class="{ spinning: randomizingLayout }" aria-hidden="true">🎲</span>
          <span class="floorplan-text truncate">{{ floorplanLabel }}</span>
        </button>
      </div>

      <div v-if="activeWorldEvent" class="world-event-pill" role="status">
        <span aria-hidden="true">✨</span>
        <strong class="truncate">{{ activeWorldEvent.title }}</strong>
        <small v-if="activeWorldEvent.announcement" class="truncate hide-sm">{{ activeWorldEvent.announcement }}</small>
      </div>
    </div>

    <!-- TOP-RIGHT GLASS HUD: 3-Style Switcher, Camera Presets, Real-Only Urgent [!], Chronicle, Settings -->
    <div class="hud-corner hud-tr">
      <div class="hud-btn-group">
        <!-- 3-Way Segmented Engine Switcher -->
        <div class="glass-seg style-switcher" role="radiogroup" aria-label="工作室视觉引擎">
          <button
            v-for="opt in styleOptions"
            :key="opt.id"
            type="button"
            class="seg-pill-btn"
            :class="{ active: activeEngineStyle === opt.id }"
            :aria-pressed="activeEngineStyle === opt.id"
            :disabled="opt.unavailable"
            :title="opt.unavailable ? '当前环境不支持 WebGL' : opt.desc"
            @click="selectOfficeStyle(opt.id)"
          >
            {{ opt.shortLabel }}
          </button>
        </div>

        <!-- Compact Camera Preset Pills (hidden on narrow < 1120px viewports) -->
        <div class="glass-seg preset-switcher hide-narrow" role="group" aria-label="快捷镜头">
          <button
            v-for="preset in OFFICE_CAMERA_PRESETS"
            :key="preset.id"
            type="button"
            class="seg-pill-btn preset-btn"
            :class="{ active: activePreset === preset.id }"
            :title="preset.title"
            @click="applyCameraPreset(preset.id)"
          >
            {{ preset.label }}
          </button>
        </div>

        <!-- Real-Task Urgent [!] Pill (ONLY when real waiting/approval tasks > 0) -->
        <div v-if="urgentItems.length > 0" class="popover-anchor">
          <button
            type="button"
            class="glass-pill urgent-pill"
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
              <small>点击直达任务详情</small>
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

        <!-- Morning Chronicle -->
        <button
          type="button"
          class="glass-pill news-pill"
          title="翻阅《工作室晨报》"
          @click="openChronicle"
        >
          <span aria-hidden="true">📰</span>
          <span class="hide-sm">晨报</span>
          <span v-if="unreadChronicle" class="unread-dot" aria-label="有未读晨报"></span>
        </button>

        <!-- Settings Popover -->
        <div class="popover-anchor">
          <button
            type="button"
            class="glass-pill icon-only-pill"
            :class="{ active: settingsPopoverOpen }"
            :aria-expanded="settingsPopoverOpen"
            aria-label="工作室设置"
            title="工作室设置"
            @click="settingsPopoverOpen = !settingsPopoverOpen; alertPopoverOpen = false"
          >
            <Icon name="settings" :size="15" />
          </button>

          <div v-if="settingsPopoverOpen" class="hud-popover settings-popover" role="region" aria-label="工作室设置">
            <header class="pop-head">
              <strong>⚙️ 工作室设置</strong>
              <small>活态 · 角色 · 视图</small>
            </header>

            <div class="setting-block">
              <span class="setting-label">空间活态剧场（离屏自动 0 Token）</span>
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
              <span class="setting-label">常驻角色（咖啡师老麦 / 助理星璃 / 信使阿羽）</span>
              <div class="seg-row" role="radiogroup" aria-label="常驻角色显示模式">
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
                <span>群成员、公告与邀请同事</span>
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

    <!-- BOTTOM-CENTER GLASS HUD: Linear-Style Quick-Dispatch Bar + Subtle Micro-Chips -->
    <div class="hud-corner hud-bc">
      <form class="quick-dispatch-bar" @submit.prevent="submitQuickDispatch">
        <input
          v-model="quickDraft"
          type="text"
          class="quick-input"
          :disabled="readonly || quickPosting"
          maxlength="2000"
          :placeholder="readonly ? '只读模式 · 点击空间设施或同事自由探索工作室' : '发布任务给团队，回车自动分单，@指定同事…'"
          aria-label="快速发布任务给团队"
          @keydown="onQuickKeydown"
        />
        <button
          v-if="!readonly && quickDraft.trim()"
          type="submit"
          class="send-micro"
          :disabled="quickPosting"
          aria-label="发布任务"
          title="发布任务 (Enter)"
        >
          <span v-if="quickPosting" class="spinner mini-spin" aria-hidden="true"></span>
          <Icon v-else name="send" :size="14" />
        </button>
      </form>

      <nav class="micro-chip-row" aria-label="工作室快捷入口">
        <button type="button" class="micro-chip" @click="openBoard({ track: 'gold' })">
          <span aria-hidden="true">📋</span>
          <span>看板</span>
          <span v-if="awaitingSideQuestCount > 0" class="micro-dot" aria-hidden="true"></span>
        </button>
        <button type="button" class="micro-chip" @click="openTavern('topic')">
          <span aria-hidden="true">☕</span>
          <span>茶水间</span>
        </button>
        <button type="button" class="micro-chip" @click="openTownMap('territory')">
          <span aria-hidden="true">🗺️</span>
          <span>疆域图</span>
        </button>
        <button type="button" class="micro-chip" @click="openTownMap('star')">
          <span aria-hidden="true">✨</span>
          <span>星图</span>
        </button>
        <button type="button" class="micro-chip" @click="openTrophyShelf">
          <span aria-hidden="true">🏆</span>
          <span>纪念架</span>
        </button>
      </nav>
    </div>

    <!-- STRATEGY ROOM & STAR WHITEBOARD MODAL -->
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

    <!-- 1v1 COLLEAGUE SLIDE-OVER DRAWER -->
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

    <!-- TASK BOARD & SIDE QUESTS MODAL -->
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

    <!-- COFFEE BAR LOUNGE & GROUP LOG MODAL -->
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

    <!-- STUDIO MORNING CHRONICLE MODAL -->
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

    <!-- STUDIO TROPHY DISPLAY SHELF MODAL -->
    <TownTrophyModal
      v-if="activeModal === 'trophy'"
      :api="api"
      :group-id="groupId"
      :trophies="trophies"
      :employees="mergedEmployees"
      :work-members="workMembers"
      :readonly="readonly"
      @close="activeModal = ''"
      @open-task="activeModal = ''; emit('open-task', $event)"
      @claimed="upsertTrophy"
      @notice="emit('notice', $event)"
    />
  </section>
</template>

<style scoped>
.office-stage {
  position: relative;
  flex: 1;
  width: 100%;
  height: 100%;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: #e6edf4;
  user-select: none;
}
.office-stage[data-town-theme="dark"] {
  background: #0d1321;
}

.stage-surface {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  touch-action: none;
}
.stage-host-3d {
  overflow: hidden;
}
.stage-canvas.is-pixel {
  image-rendering: pixelated;
}

/* Loading & Error Toasts */
.stage-loading-pill {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 25;
  transform: translate(-50%, -50%);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 9px 16px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.86);
  color: #15181e;
  font-size: 12.5px;
  font-weight: 600;
  box-shadow: 0 10px 30px rgba(15, 23, 42, 0.14);
  backdrop-filter: blur(18px) saturate(160%);
}
.stage-error-toast {
  position: absolute;
  top: 58px;
  left: 50%;
  z-index: 35;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 13px;
  border: 1px solid rgba(220, 38, 38, 0.35);
  border-radius: 999px;
  background: rgba(254, 242, 242, 0.92);
  color: #b91c1c;
  font-size: 12px;
  font-weight: 600;
  box-shadow: 0 8px 24px rgba(185, 28, 28, 0.15);
  backdrop-filter: blur(16px);
}
.mini-close {
  border: 0;
  background: transparent;
  color: inherit;
  min-height: 20px;
  padding: 0 4px;
  font-weight: 700;
}

/* Apple / Linear Translucent Glass HUD Layout */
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
  max-width: min(520px, calc(100vw - 260px));
}
.tl-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  max-width: 100%;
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
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  width: min(460px, calc(100% - 24px));
}

/* Shared Glass Pill & Segmented Control */
.glass-pill {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  min-height: 34px;
  padding: 0 12px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.78);
  color: #15181e;
  font-size: 12.5px;
  font-weight: 600;
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08), 0 1px 2px rgba(15, 23, 42, 0.04);
  backdrop-filter: blur(18px) saturate(160%);
  transition: background 0.15s ease, border-color 0.15s ease, transform 0.14s ease, box-shadow 0.15s ease;
}
button.glass-pill:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.94);
  border-color: rgba(40, 96, 225, 0.28);
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.11);
  transform: translateY(-1px);
}
button.glass-pill.active {
  background: rgba(235, 241, 255, 0.94);
  border-color: rgba(40, 96, 225, 0.42);
  color: #1c4cbc;
}

.glass-seg {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 34px;
  padding: 3px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.76);
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08), 0 1px 2px rgba(15, 23, 42, 0.04);
  backdrop-filter: blur(18px) saturate(160%);
}
.seg-pill-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 26px;
  min-height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #525b6d;
  font-size: 12px;
  font-weight: 600;
  transition: background 0.14s ease, color 0.14s ease, box-shadow 0.14s ease;
}
.seg-pill-btn:hover:not(:disabled) {
  background: rgba(15, 23, 42, 0.05);
  color: #15181e;
}
.seg-pill-btn.active {
  background: #ffffff;
  color: #1c4cbc;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.12);
}
.preset-btn {
  padding: 0 9px;
  font-size: 11.5px;
  font-weight: 500;
}

/* Top-Left Status & Floorplan Pills */
.studio-status-pill {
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
  color: #2860e1;
  font-size: 12px;
  flex: none;
}
.plaque-name {
  font-weight: 700;
  max-width: 148px;
}
.plaque-sep {
  opacity: 0.36;
  flex: none;
}
.plaque-clock {
  font-family: var(--mono);
  font-size: 11.5px;
  color: #475569;
  flex: none;
}
.plaque-weather {
  font-size: 12px;
  color: #525b6d;
  flex: none;
}
.active-task-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(22, 131, 74, 0.12);
  color: #15803d;
  font-size: 11px;
  font-weight: 700;
  flex: none;
}
.active-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #16a34a;
}

.floorplan-pill {
  max-width: 204px;
  padding: 0 11px;
  font-size: 12px;
  color: #334155;
}
.dice-glyph {
  font-size: 13px;
  flex: none;
  display: inline-block;
  transition: transform 0.25s ease;
}
.floorplan-pill:hover:not(:disabled) .dice-glyph {
  transform: rotate(22deg);
}
.dice-glyph.spinning {
  animation: spin 0.7s linear infinite;
}
.floorplan-text {
  font-weight: 600;
}

.world-event-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  padding: 4px 12px;
  border: 1px solid rgba(217, 119, 6, 0.26);
  border-radius: 999px;
  background: rgba(255, 251, 235, 0.86);
  color: #92400e;
  font-size: 11.5px;
  box-shadow: 0 4px 16px rgba(15, 23, 42, 0.08);
  backdrop-filter: blur(16px);
}
.world-event-pill small {
  color: #b45309;
  font-size: 11px;
}

/* Top-Right Controls */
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
  border-color: rgba(220, 38, 38, 0.45);
  background: rgba(220, 38, 38, 0.92);
  color: #ffffff;
  font-weight: 700;
  box-shadow: 0 4px 16px rgba(220, 38, 38, 0.28);
}
button.urgent-pill:hover:not(:disabled) {
  background: #b91c1c;
  border-color: rgba(254, 202, 202, 0.6);
  color: #ffffff;
}
.urgent-tag {
  font-family: var(--mono);
  font-size: 11px;
  font-weight: 800;
}
.unread-dot {
  position: absolute;
  top: 5px;
  right: 6px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #dc2626;
  box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.92);
}

/* Sleek Modern Glass Popovers */
.hud-popover {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 45;
  width: 300px;
  max-width: calc(100vw - 24px);
  padding: 13px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.92);
  color: #15181e;
  box-shadow: 0 18px 46px rgba(15, 23, 42, 0.16), 0 2px 8px rgba(15, 23, 42, 0.06);
  backdrop-filter: blur(22px) saturate(160%);
  display: grid;
  gap: 12px;
}
.pop-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-bottom: 8px;
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
  font-size: 12.5px;
}
.pop-head small {
  font-size: 11px;
  color: #64748b;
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
  padding: 8px 10px;
  border: 1px solid rgba(220, 38, 38, 0.24);
  border-radius: 10px;
  background: rgba(254, 242, 242, 0.82);
  color: #15181e;
  text-align: left;
}
.urgent-row:hover {
  background: rgba(254, 226, 226, 0.9);
  border-color: rgba(220, 38, 38, 0.4);
}
.urgent-dot {
  padding: 1px 5px;
  border-radius: 5px;
  background: #dc2626;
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
  color: #64748b;
}
.setting-block {
  display: grid;
  gap: 6px;
}
.setting-label {
  font-size: 11px;
  font-weight: 600;
  color: #475569;
}
.setting-hint {
  font-size: 10.5px;
  color: #64748b;
  line-height: 1.4;
}
.tier-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.tier-chip {
  display: grid;
  justify-items: start;
  gap: 1px;
  padding: 7px 9px;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 10px;
  background: rgba(248, 250, 252, 0.72);
  color: #15181e;
  text-align: left;
}
.tier-chip strong {
  font-size: 11.5px;
  font-weight: 600;
}
.tier-chip small {
  font-size: 10px;
  color: #64748b;
}
.tier-chip.active {
  border-color: rgba(40, 96, 225, 0.45);
  background: rgba(235, 241, 255, 0.85);
  color: #1c4cbc;
}
.tier-chip.active small {
  color: #2860e1;
}
.budget-meter {
  display: grid;
  gap: 4px;
  padding: 7px 9px;
  border-radius: 9px;
  background: rgba(15, 23, 42, 0.04);
  font-size: 10.5px;
}
.budget-row {
  display: flex;
  justify-content: space-between;
  font-weight: 600;
  color: #334155;
}
.budget-track {
  height: 4px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.1);
  overflow: hidden;
}
.budget-track i {
  display: block;
  height: 100%;
  background: #2860e1;
}
.budget-warn {
  color: #b45309;
  font-size: 10px;
}
.seg-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 3px;
  padding: 2px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 10px;
  background: rgba(15, 23, 42, 0.05);
}
.seg-btn {
  min-height: 26px;
  padding: 0 6px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: #525b6d;
  font-size: 11.5px;
  font-weight: 600;
}
.seg-btn.active {
  background: #ffffff;
  color: #15181e;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.12);
}
.setting-actions {
  display: grid;
  gap: 3px;
  padding-top: 8px;
  border-top: 1px solid rgba(15, 23, 42, 0.08);
}
.pop-action-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 32px;
  padding: 0 8px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: #15181e;
  font-size: 12px;
  font-weight: 500;
  text-align: left;
}
.pop-action-row:hover {
  background: rgba(15, 23, 42, 0.05);
}
.pop-action-row.subtle {
  color: #525b6d;
}
.row-trail {
  margin-left: auto;
  opacity: 0.5;
}
.kbd-mini {
  margin-left: auto;
  padding: 1px 5px;
  border: 1px solid rgba(15, 23, 42, 0.14);
  border-radius: 5px;
  background: rgba(15, 23, 42, 0.04);
  color: #525b6d;
  font-size: 10px;
}

/* Bottom-Center Quick-Dispatch Bar + Subtle Micro-Chips */
.quick-dispatch-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  height: 42px;
  padding: 0 6px 0 16px;
  border: 1px solid rgba(15, 23, 42, 0.11);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.82);
  color: #15181e;
  box-shadow: 0 10px 30px rgba(15, 23, 42, 0.12), 0 1px 3px rgba(15, 23, 42, 0.05);
  backdrop-filter: blur(20px) saturate(160%);
  transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease;
}
.quick-dispatch-bar:focus-within {
  background: rgba(255, 255, 255, 0.96);
  border-color: rgba(40, 96, 225, 0.52);
  box-shadow: 0 12px 34px rgba(15, 23, 42, 0.14), 0 0 0 3px rgba(40, 96, 225, 0.16);
}
.quick-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 13px;
  outline: none;
  box-shadow: none;
  user-select: text;
}
.quick-input::placeholder {
  color: rgba(71, 85, 105, 0.68);
}
.quick-input:focus {
  outline: none;
  box-shadow: none;
}
.send-micro {
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  min-height: 30px;
  padding: 0;
  border: 0;
  border-radius: 999px;
  background: #2860e1;
  color: #ffffff;
  flex: none;
  transition: background 0.14s ease, transform 0.14s ease;
}
.send-micro:hover:not(:disabled) {
  background: #1f51c4;
}
.mini-spin {
  width: 12px;
  height: 12px;
  border-width: 1.5px;
  border-color: rgba(255, 255, 255, 0.35);
  border-top-color: #ffffff;
}

.micro-chip-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  flex-wrap: wrap;
}
.micro-chip {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  min-height: 26px;
  padding: 0 10px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.72);
  color: #334155;
  font-size: 11.5px;
  font-weight: 500;
  box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
  backdrop-filter: blur(14px) saturate(150%);
  transition: background 0.14s ease, border-color 0.14s ease, color 0.14s ease, transform 0.14s ease;
}
.micro-chip:hover {
  background: rgba(255, 255, 255, 0.95);
  border-color: rgba(40, 96, 225, 0.3);
  color: #1c4cbc;
  transform: translateY(-1px);
}
.micro-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #d97706;
}

/* Harmonized Vega Starlight Dark Glass Theme (ink-dark) */
[data-town-theme="dark"] .glass-pill,
[data-town-theme="dark"] .glass-seg,
[data-town-theme="dark"] .quick-dispatch-bar,
[data-town-theme="dark"] .stage-loading-pill {
  background: rgba(17, 23, 39, 0.78);
  color: #eef2ff;
  border-color: rgba(148, 174, 240, 0.16);
  box-shadow: 0 8px 28px rgba(3, 6, 16, 0.46), inset 0 1px 0 rgba(255, 255, 255, 0.05);
}
[data-town-theme="dark"] button.glass-pill:hover:not(:disabled) {
  background: rgba(25, 34, 58, 0.92);
  border-color: rgba(122, 162, 255, 0.38);
  color: #ffffff;
}
[data-town-theme="dark"] button.glass-pill.active {
  background: rgba(40, 62, 114, 0.78);
  border-color: rgba(122, 162, 255, 0.5);
  color: #c7d9ff;
}
[data-town-theme="dark"] .seg-pill-btn {
  color: #9aa6c4;
}
[data-town-theme="dark"] .seg-pill-btn:hover:not(:disabled) {
  background: rgba(148, 174, 240, 0.1);
  color: #eef2ff;
}
[data-town-theme="dark"] .seg-pill-btn.active {
  background: rgba(122, 162, 255, 0.22);
  color: #dce7ff;
  box-shadow: inset 0 0 0 1px rgba(122, 162, 255, 0.34);
}
[data-town-theme="dark"] .plaque-star {
  color: #7aa2ff;
}
[data-town-theme="dark"] .plaque-clock {
  color: #a5b8e4;
}
[data-town-theme="dark"] .plaque-weather,
[data-town-theme="dark"] .floorplan-pill {
  color: #cbd5f0;
}
[data-town-theme="dark"] .active-task-chip {
  background: rgba(74, 222, 128, 0.16);
  color: #86efac;
}
[data-town-theme="dark"] .active-dot {
  background: #4ade80;
}
[data-town-theme="dark"] .world-event-pill {
  background: rgba(34, 28, 22, 0.86);
  border-color: rgba(245, 196, 105, 0.3);
  color: #fde68a;
}
[data-town-theme="dark"] .world-event-pill small {
  color: rgba(253, 230, 138, 0.74);
}
[data-town-theme="dark"] .glass-pill.urgent-pill {
  background: rgba(220, 38, 38, 0.92);
  border-color: rgba(248, 113, 113, 0.5);
  color: #ffffff;
}
[data-town-theme="dark"] .unread-dot {
  box-shadow: 0 0 0 2px rgba(17, 23, 39, 0.9);
}
[data-town-theme="dark"] .hud-popover {
  background: rgba(18, 24, 41, 0.93);
  color: #eef2ff;
  border-color: rgba(148, 174, 240, 0.18);
  box-shadow: 0 22px 54px rgba(2, 5, 14, 0.66), inset 0 1px 0 rgba(255, 255, 255, 0.05);
}
[data-town-theme="dark"] .pop-head {
  border-bottom-color: rgba(148, 174, 240, 0.12);
}
[data-town-theme="dark"] .pop-head small,
[data-town-theme="dark"] .setting-hint,
[data-town-theme="dark"] .tier-chip small {
  color: #94a3c4;
}
[data-town-theme="dark"] .setting-label {
  color: #b4c3e6;
}
[data-town-theme="dark"] .tier-chip {
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(148, 174, 240, 0.14);
  color: #eef2ff;
}
[data-town-theme="dark"] .tier-chip.active {
  background: rgba(122, 162, 255, 0.18);
  border-color: rgba(122, 162, 255, 0.45);
  color: #dce7ff;
}
[data-town-theme="dark"] .tier-chip.active small {
  color: #a9c4ff;
}
[data-town-theme="dark"] .budget-meter {
  background: rgba(255, 255, 255, 0.04);
}
[data-town-theme="dark"] .budget-row {
  color: #cbd5f0;
}
[data-town-theme="dark"] .budget-track {
  background: rgba(148, 174, 240, 0.16);
}
[data-town-theme="dark"] .budget-track i {
  background: #7aa2ff;
}
[data-town-theme="dark"] .budget-warn {
  color: #fbbf24;
}
[data-town-theme="dark"] .seg-row {
  background: rgba(255, 255, 255, 0.04);
  border-color: rgba(148, 174, 240, 0.14);
}
[data-town-theme="dark"] .seg-btn {
  color: #9aa6c4;
}
[data-town-theme="dark"] .seg-btn.active {
  background: rgba(122, 162, 255, 0.22);
  color: #dce7ff;
}
[data-town-theme="dark"] .setting-actions {
  border-top-color: rgba(148, 174, 240, 0.12);
}
[data-town-theme="dark"] .pop-action-row {
  color: #eef2ff;
}
[data-town-theme="dark"] .pop-action-row:hover {
  background: rgba(148, 174, 240, 0.1);
}
[data-town-theme="dark"] .pop-action-row.subtle {
  color: #9aa6c4;
}
[data-town-theme="dark"] .kbd-mini {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(148, 174, 240, 0.18);
  color: #a5b8e4;
}
[data-town-theme="dark"] .urgent-row {
  background: rgba(220, 38, 38, 0.14);
  border-color: rgba(248, 113, 113, 0.34);
  color: #eef2ff;
}
[data-town-theme="dark"] .urgent-copy span {
  color: #cbd5f0;
}
[data-town-theme="dark"] .quick-dispatch-bar:focus-within {
  background: rgba(22, 30, 50, 0.94);
  border-color: rgba(122, 162, 255, 0.54);
  box-shadow: 0 14px 36px rgba(2, 5, 14, 0.58), 0 0 0 3px rgba(122, 162, 255, 0.16);
}
[data-town-theme="dark"] .quick-input::placeholder {
  color: rgba(154, 166, 196, 0.65);
}
[data-town-theme="dark"] .micro-chip {
  background: rgba(17, 23, 39, 0.72);
  border-color: rgba(148, 174, 240, 0.14);
  color: #cbd5f0;
  box-shadow: 0 4px 14px rgba(3, 6, 16, 0.38);
}
[data-town-theme="dark"] .micro-chip:hover {
  background: rgba(28, 38, 64, 0.92);
  border-color: rgba(122, 162, 255, 0.4);
  color: #dce7ff;
}

@media (max-width: 1119px) {
  .hide-narrow {
    display: none;
  }
}
@media (max-width: 1099px) {
  .mobile-nav-btn {
    display: inline-grid;
    place-items: center;
  }
}
@media (max-width: 720px) {
  .hide-sm {
    display: none;
  }
  .hud-tl {
    top: 8px;
    left: 8px;
    max-width: calc(100vw - 180px);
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
  .floorplan-pill {
    max-width: 148px;
  }
}
</style>
