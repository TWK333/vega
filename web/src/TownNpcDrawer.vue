<script setup vapor>
import { computed, defineVaporAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import Icon from "./Icon.vue";
import PixelAvatar from "./PixelAvatar.vue";
import EmployeeAvatar from "./EmployeeAvatar.vue";
import MoodWeather from "./MoodWeather.vue";
import EmployeeChat from "./EmployeeChat.vue";
import { theme } from "./theme.js";
import {
  formatNpcRestBadge,
  formatRelativeAge,
  formatShortTownDate,
  getActivityLabel,
  getPixelPropsForAvatar,
  getRoleTitle,
  getZoneLabel,
  isSeriousContextText,
} from "./town-ui.js";
import { taskDisplayTitle } from "./conversation.js";
import { taskLabel, taskTone, needsAttention, isEnded } from "./task-status";

const EmployeeThoughts = defineVaporAsyncComponent(() => import("./EmployeeThoughts.vue"));

const ALLOWED_TABS = new Set(["chat", "tasks", "journal"]);
function normalizeDrawerTab(tab) {
  return ALLOWED_TABS.has(tab) ? tab : "chat";
}

const props = defineProps({
  api: Function,
  user: Object,
  groupId: String,
  npc: { type: Object, required: true }, // TownNpcSnapshot or group employee record
  workMembers: { type: Array, default: () => [] },
  trophies: { type: Array, default: () => [] },
  groupMessages: { type: Array, default: () => [] },
  employeeEvent: Object,
  initialTab: { type: String, default: "chat" }, // chat | tasks | journal
  initialDraft: { type: String, default: "" },
  readonly: Boolean,
  waking: Boolean,
});

const emit = defineEmits([
  "close",
  "fly-to",
  "open-task",
  "trophy-claimed",
  "group-message-sent",
  "wake-npc",
  "notice",
  "error",
  "employee-updated",
]);

const activeTab = ref(normalizeDrawerTab(props.initialTab));
const dossier = shallowRef(null);
const dossierLoading = ref(false);
const empDetail = ref(null);
const empLoading = ref(false);
const chatRevision = ref(0);
const thoughtsRevision = ref(0);
const sleepSaving = ref(false);
const claimingIds = ref(new Set());
const groupQuickDraft = ref("");
const sendingGroupQuick = ref(false);
const errorMsg = ref("");

// Per-NPC composer state so EmployeeChat keeps drafts cleanly across tab switches
const composersByEmp = new Map();
function getComposerFor(empId) {
  let c = composersByEmp.get(empId);
  if (!c) {
    c = ref({ text: "", attachments: [], taskRefs: [], focusTick: 0 }).value;
    composersByEmp.set(empId, c);
  }
  return c;
}

const employeeId = computed(() => props.npc?.employeeId || props.npc?.id || "");
const isMine = computed(() => Boolean(props.npc?.mine));
const isSleeping = computed(() => Boolean(empDetail.value?.sleeping ?? props.npc?.sleeping));
const restState = computed(() => {
  if (isSleeping.value) return "none";
  const raw = props.npc?.restState !== undefined ? props.npc.restState : dossier.value?.restState;
  return raw === "nap" || raw === "sleep" ? raw : "none";
});
const isScheduledResting = computed(() => restState.value === "nap" || restState.value === "sleep");
const activeBedId = computed(() => {
  if (!isScheduledResting.value) return null;
  const raw = props.npc?.bedId !== undefined ? props.npc.bedId : dossier.value?.bedId;
  return raw ? String(raw) : null;
});
const restBadgeText = computed(() =>
  formatNpcRestBadge({
    sleeping: isSleeping.value,
    restState: restState.value,
    bedId: activeBedId.value,
  }),
);
const wakeOverrideUntil = computed(() => {
  const raw = props.npc?.wakeOverrideUntil !== undefined ? props.npc.wakeOverrideUntil : dossier.value?.wakeOverrideUntil;
  return typeof raw === "number" && Number.isFinite(raw) ? raw : 0;
});
const isRecentlyWoken = computed(() => !isSleeping.value && !isScheduledResting.value && wakeOverrideUntil.value > Date.now());
const canWakeScheduledRest = computed(() => !props.readonly && !isSleeping.value && isScheduledResting.value);
const currentComposer = computed(() => getComposerFor(employeeId.value));
const pixelInfo = computed(() => getPixelPropsForAvatar(empDetail.value?.avatar || props.npc?.avatar, employeeId.value));
const roleTitle = computed(() => getRoleTitle(empDetail.value?.avatar || props.npc?.avatar, employeeId.value));

const empTasks = computed(() => {
  const member = (props.workMembers || []).find((m) => m.id === employeeId.value);
  const rows = (member?.tasks || []).map((t) => ({
    ...t,
    employeeId: employeeId.value,
    displayTitle: taskDisplayTitle(t),
  }));
  const rank = (t) => (needsAttention(t.status) ? 0 : !isEnded(t.status) ? 1 : 2);
  return rows.sort((a, b) => rank(a) - rank(b) || (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0));
});

const ownTaskMap = computed(() => {
  const map = new Map();
  for (const t of empDetail.value?.tasks || []) if (t?.id) map.set(t.id, t);
  for (const t of empTasks.value) if (t?.id && !map.has(t.id)) map.set(t.id, t);
  return map;
});

const claimedTaskIds = computed(() => new Set((props.trophies || []).map((t) => t.taskId).filter(Boolean)));
const urgentCount = computed(() => empTasks.value.filter((t) => needsAttention(t.status)).length);

// Calm listening lock: pause quirky animations when user is dealing with urgent/error/serious work or sleeping!
const seriousWorkLock = computed(() => {
  if (isSleeping.value || isScheduledResting.value) return true;
  if (urgentCount.value > 0) return true;
  if (isSeriousContextText(currentComposer.value?.text)) return true;
  if (isSeriousContextText(props.npc?.task?.title)) return true;
  return false;
});
const portraitAnimate = computed(() => !seriousWorkLock.value);

const latestEpisodic = computed(() => dossier.value?.episodicHighlights?.[0]?.summary || "");
const activeLifeBeat = computed(() => String(dossier.value?.lifeBeat || props.npc?.lifeBeat || "").trim());
const activeLifeArcTitle = computed(() => String(dossier.value?.lifeArcTitle || props.npc?.lifeArcTitle || "").trim());
const activeZoneLabel = computed(() => getZoneLabel(props.npc?.zone) || dossier.value?.zoneLabel || "织星工作室");
const activeActivityLabel = computed(() => (props.npc?.activity ? getActivityLabel(props.npc.activity) : "") || dossier.value?.activityLabel || getActivityLabel("idle"));
const moodWeather = computed(() => dossier.value?.moodWeather || props.npc?.moodWeather || "");

const scopedChatEvent = computed(() => {
  const ev = props.employeeEvent;
  const session = empDetail.value?.chatSession;
  if (!ev || !session || ev.session !== session) return null;
  return ev;
});

const nonOwnerGroupMsgs = computed(() => {
  const id = employeeId.value;
  const name = props.npc?.name || "";
  return (props.groupMessages || [])
    .filter((m) => !m.notice && (m.author?.id === id || (name && String(m.text || "").includes(`@${name}`))))
    .slice(-16);
});

const tabs = computed(() => [
  { id: "chat", label: "对话", badge: 0 },
  { id: "tasks", label: "委托", badge: urgentCount.value || empTasks.value.filter((t) => !isEnded(t.status)).length },
  { id: "journal", label: "手记与关系", badge: dossier.value?.reverseQuests?.length || (props.npc?.reverseQuest ? 1 : 0) },
]);

let loadToken = 0;
async function loadDossierAndDetail() {
  const id = employeeId.value;
  if (!id || !props.api || !props.groupId) return;
  const token = ++loadToken;
  dossierLoading.value = true;
  errorMsg.value = "";
  const reqs = [
    props.api(`/groups/${encodeURIComponent(props.groupId)}/town/npcs/${encodeURIComponent(id)}/dossier`)
      .then((res) => { if (token === loadToken) dossier.value = res; })
      .catch(() => {}),
  ];
  if (isMine.value) {
    empLoading.value = true;
    reqs.push(
      props.api(`/employees/${encodeURIComponent(id)}?stepSummaries=1`)
        .then((res) => { if (token === loadToken) empDetail.value = res; })
        .catch((e) => { if (token === loadToken) errorMsg.value = e?.message || "加载成员资料失败"; })
        .finally(() => { if (token === loadToken) empLoading.value = false; }),
    );
  } else {
    empDetail.value = null;
  }
  await Promise.all(reqs);
  if (token === loadToken) dossierLoading.value = false;
}

function applyInitialDraft(text) {
  const clean = String(text || "").trim();
  if (!clean) return;
  if (isMine.value) {
    const c = getComposerFor(employeeId.value);
    c.text = clean;
    c.focusTick = (c.focusTick || 0) + 1;
    activeTab.value = "chat";
  } else {
    groupQuickDraft.value = clean;
    activeTab.value = "chat";
  }
}

watch(employeeId, () => {
  activeTab.value = normalizeDrawerTab(activeTab.value);
  dossier.value = null;
  empDetail.value = null;
  void loadDossierAndDetail();
}, { immediate: true });

watch(() => props.initialDraft, (val) => {
  if (val) applyInitialDraft(val);
}, { immediate: true });

watch(() => props.initialTab, (val) => {
  if (val) activeTab.value = normalizeDrawerTab(val);
});

async function refreshOwnEmployee() {
  if (!isMine.value || !employeeId.value) return;
  try {
    empDetail.value = await props.api(`/employees/${encodeURIComponent(employeeId.value)}?stepSummaries=1`);
    emit("employee-updated", employeeId.value);
  } catch {}
}

async function toggleSleep(next) {
  if (!isMine.value || sleepSaving.value) return;
  sleepSaving.value = true;
  errorMsg.value = "";
  try {
    await props.api(`/employees/${encodeURIComponent(employeeId.value)}/control`, "POST", {
      action: "settings",
      sleeping: Boolean(next),
    });
    await refreshOwnEmployee();
    thoughtsRevision.value++;
    emit("notice", next ? "已开启休眠模式，成员前往休憩角休息" : "已唤醒成员，返回工作室继续协作");
  } catch (e) {
    errorMsg.value = e?.message || "切换休眠状态失败";
  } finally {
    sleepSaving.value = false;
  }
}

async function claimTaskTrophy(task) {
  if (props.readonly || claimedTaskIds.value.has(task.id) || claimingIds.value.has(task.id)) return;
  const next = new Set(claimingIds.value);
  next.add(task.id);
  claimingIds.value = next;
  try {
    const trophy = await props.api(`/groups/${encodeURIComponent(props.groupId)}/town/trophies`, "POST", {
      taskId: task.id,
    });
    emit("trophy-claimed", trophy);
    emit("notice", `🏆 已将「${trophy.title}」摆上工作室纪念架`);
  } catch (e) {
    errorMsg.value = e?.message || "留念失败";
  } finally {
    const after = new Set(claimingIds.value);
    after.delete(task.id);
    claimingIds.value = after;
  }
}

function onThoughtChat(thought) {
  if (!thought?.text) return;
  const starter = thought.promptHint || `看你刚才在想「${thought.text}」，来聊聊？`;
  applyInitialDraft(starter);
  if (isMine.value && thought.id && !props.readonly) {
    void props.api(`/employees/${encodeURIComponent(employeeId.value)}/thoughts/${encodeURIComponent(thought.id)}/delete`, "POST", {}).catch(() => {});
  }
}

function onThoughtAction(thought) {
  const target = thought?.actionTarget;
  if (target === "tasks") {
    activeTab.value = "tasks";
    return;
  }
  onThoughtChat(thought);
}

async function sendGroupQuickMessage() {
  const raw = groupQuickDraft.value.trim();
  if (props.readonly || sendingGroupQuick.value || !raw) return;
  const name = props.npc?.name || "";
  const text = name && !raw.includes(`@${name}`) ? `@${name} ${raw}` : raw;
  sendingGroupQuick.value = true;
  errorMsg.value = "";
  try {
    await props.api(`/groups/${encodeURIComponent(props.groupId)}/messages`, "POST", { text });
    groupQuickDraft.value = "";
    emit("group-message-sent", text);
    emit("notice", `已在群聊中 @${name} 发送消息`);
  } catch (e) {
    errorMsg.value = e?.message || "发送失败";
  } finally {
    sendingGroupQuick.value = false;
  }
}

function onKeydown(e) {
  if (e.key === "Escape") {
    if (typeof document !== "undefined" && document.querySelector(".vega-lightbox")) return;
    e.preventDefault();
    e.stopPropagation();
    emit("close");
  }
}

onMounted(() => window.addEventListener("keydown", onKeydown, true));
onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown, true));
</script>

<template>
  <aside class="npc-drawer" :data-town-theme="theme === 'ink-dark' ? 'dark' : 'light'" role="dialog" aria-modal="false" :aria-label="`${npc.name} 成员抽屉`">
    <!-- Refined Modern Glass Colleague Header -->
    <header class="drawer-header">
      <div class="portrait-frame" :class="{ calm: seriousWorkLock }">
        <PixelAvatar :role="pixelInfo.role" :hex="pixelInfo.hex" :animate="portraitAnimate" />
        <span v-if="seriousWorkLock && !isSleeping && !isScheduledResting" class="calm-badge" title="正在处理严肃事务，立绘已切换为专注倾听态">专注</span>
        <span v-else-if="isSleeping" class="calm-badge sleep" title="手动休眠中">💤</span>
        <span v-else-if="isScheduledResting" class="calm-badge rest" :title="restBadgeText">{{ restState === "nap" ? "😴" : "🌙" }}</span>
      </div>

      <div class="drawer-meta">
        <div class="name-row">
          <h2>{{ empDetail?.name || npc.name }}</h2>
          <span class="role-pill">{{ roleTitle }}</span>
          <MoodWeather v-if="moodWeather" :weather="moodWeather" />
        </div>

        <div class="status-pills">
          <span class="zone-pill">📍 {{ activeZoneLabel }}</span>
          <span class="act-pill">{{ activeActivityLabel }}</span>
          <span v-if="isSleeping" class="manual-sleep-pill" title="手动开启的休眠模式（非定时作息），可在私聊页手动解除">手动休眠中</span>
          <span v-else-if="isRecentlyWoken" class="woken-pill">⏰ 已叫醒 · 暂不自动休息</span>
          <span v-if="dossier?.relationshipTitle" class="rel-pill">✦ {{ dossier.relationshipTitle }}</span>
        </div>

        <p v-if="latestEpisodic" class="episodic-quote" :title="latestEpisodic">
          「{{ latestEpisodic }}」
        </p>
      </div>

      <div class="header-controls">
        <button type="button" class="mini-glass-btn" title="镜头定位到该同事" aria-label="定位同事" @click="emit('fly-to', employeeId)">
          🎯
        </button>
        <button type="button" class="mini-glass-btn" title="关闭抽屉 (Esc)" aria-label="关闭抽屉" @click="emit('close')">
          <Icon name="close" :size="14" />
        </button>
      </div>
    </header>

    <!-- Cozy Scheduled-Rest Status & Wake-Up Bar (hidden during manual hibernation or normal work) -->
    <div v-if="isScheduledResting" class="rest-status-bar" role="status">
      <span class="rest-status-pill">{{ restBadgeText }}</span>
      <div v-if="canWakeScheduledRest" class="rest-wake-actions">
        <button
          type="button"
          class="wake-primary-btn"
          :disabled="waking"
          @click="emit('wake-npc', { employeeId, destination: 'desk' })"
        >
          {{ waking ? "叫醒中…" : "叫醒干活" }}
        </button>
        <button
          type="button"
          class="wake-coffee-btn"
          :disabled="waking"
          title="叫醒并请 TA 先去咖啡吧喝杯咖啡提神"
          @click="emit('wake-npc', { employeeId, destination: 'coffee' })"
        >
          ☕ 叫醒喝杯咖啡
        </button>
      </div>
    </div>

    <!-- 3 Compact Tabs: 对话 | 委托 | 手记与关系 -->
    <nav class="drawer-tabs" role="tablist" aria-label="成员页签">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        class="d-tab"
        :class="{ active: activeTab === tab.id }"
        @click="activeTab = tab.id"
      >
        <span>{{ tab.label }}</span>
        <span v-if="tab.badge > 0" class="d-badge" :class="{ urgent: tab.id === 'tasks' && urgentCount > 0 }">{{ tab.badge }}</span>
      </button>
    </nav>

    <p v-if="errorMsg" class="drawer-error" role="alert">{{ errorMsg }}</p>

    <!-- TAB 1: 1v1 PRIVATE CHAT (mine) OR GROUP-FILTERED VIEW (other owner) -->
    <div v-if="activeTab === 'chat'" class="drawer-pane chat-pane">
      <template v-if="isMine">
        <EmployeeChat
          v-if="user?.id && employeeId"
          :key="user.id + ':' + employeeId"
          :api="api"
          :user-id="user.id"
          :employee-id="employeeId"
          :name="empDetail?.name || npc.name"
          :avatar="empDetail?.avatar || npc.avatar"
          :readonly="readonly"
          :sleeping="isSleeping"
          :can-manage="Boolean(empDetail?.canManage ?? true)"
          :active="activeTab === 'chat'"
          :composer="currentComposer"
          :revision="chatRevision"
          :event="scopedChatEvent"
          :tasks="empDetail?.tasks || empTasks"
          :task-by-id="ownTaskMap"
          @task="emit('open-task', { employeeId, taskId: $event })"
          @wake="toggleSleep(false)"
        />
      </template>

      <div v-else class="guest-npc-pane">
        <div class="guest-banner">
          <span>🔒</span>
          <div>
            <strong>这是其他成员邀请入群的同事</strong>
            <p>为严守私聊隐私边界，这里仅展示其在工作室的公开动态与群内发言；你可以直接在下方 @{{ npc.name }} 发送协作指令。</p>
          </div>
        </div>
        <div class="guest-msgs">
          <p v-if="!nonOwnerGroupMsgs.length" class="drawer-empty">暂时没有关于 {{ npc.name }} 的近期群聊记录。</p>
          <article v-for="m in nonOwnerGroupMsgs" :key="m.seq" class="guest-msg-card">
            <div class="gm-head">
              <strong>{{ m.author?.name || "成员" }}</strong>
              <time>{{ formatShortTownDate(m.at) }}</time>
            </div>
            <p>{{ m.displayText || m.text }}</p>
          </article>
        </div>
        <form v-if="!readonly" class="guest-composer" @submit.prevent="sendGroupQuickMessage">
          <input
            v-model="groupQuickDraft"
            maxlength="2000"
            :placeholder="`在群里 @${npc.name} 说点什么…`"
          />
          <button type="submit" class="accent-sm-btn" :disabled="sendingGroupQuick || !groupQuickDraft.trim()">
            {{ sendingGroupQuick ? "发送中…" : "群内 @" }}
          </button>
        </form>
      </div>
    </div>

    <!-- TAB 2: TASKS & TROPHY CLAIM -->
    <div v-else-if="activeTab === 'tasks'" class="drawer-pane scroll-pane">
      <div v-if="!empTasks.length" class="drawer-empty-card">
        <span>📋</span>
        <strong>{{ npc.name }} 当前还没有接单记录</strong>
        <p>前往任务看板发布新需求，或在对话中直接安排工作即可。</p>
      </div>
      <div v-else class="drawer-task-list">
        <article
          v-for="task in empTasks"
          :key="task.id"
          class="drawer-task-card"
          :class="{ urgent: needsAttention(task.status) }"
        >
          <div class="dt-top" @click="emit('open-task', { employeeId, taskId: task.id, title: task.displayTitle })">
            <span class="dt-status" :class="'tone-' + taskTone(task.status)">
              <template v-if="needsAttention(task.status)">[!] </template>{{ taskLabel(task.status) }}
            </span>
            <time>{{ formatRelativeAge(task.updatedAt || task.createdAt) }}</time>
          </div>
          <button
            type="button"
            class="dt-title-btn"
            @click="emit('open-task', { employeeId, taskId: task.id, title: task.displayTitle })"
          >
            {{ task.displayTitle }}
          </button>
          <div class="dt-actions">
            <button
              type="button"
              class="glass-sm-btn"
              @click="emit('open-task', { employeeId, taskId: task.id, title: task.displayTitle })"
            >
              {{ needsAttention(task.status) ? "立即处理 →" : "查看任务详情" }}
            </button>
            <button
              v-if="(task.status === 'done' || task.status === 'sealed') && !readonly"
              type="button"
              class="amber-sm-btn"
              :disabled="claimedTaskIds.has(task.id) || claimingIds.has(task.id)"
              @click="claimTaskTrophy(task)"
            >
              {{ claimedTaskIds.has(task.id) ? "🏆 已入纪念架" : claimingIds.has(task.id) ? "镌刻中…" : "🏆 留念入架" }}
            </button>
          </div>
        </article>
      </div>
    </div>

    <!-- TAB 3: ZERO-NUMBER CO-OP JOURNAL, PERSONAL LIFE BEAT, ASYMMETRIC COLLEAGUE BONDS & REVERSE QUESTS -->
    <div v-else-if="activeTab === 'journal'" class="drawer-pane scroll-pane">
      <div v-if="dossierLoading && !dossier" class="drawer-loading">正在翻阅手记与团队印象…</div>

      <section v-if="activeLifeBeat" class="life-beat-card" aria-label="近期生活">
        <div class="life-beat-head">
          <span class="life-beat-kicker">🌿 近期生活</span>
          <span v-if="activeLifeArcTitle" class="life-arc-pill">{{ activeLifeArcTitle }}</span>
        </div>
        <p class="life-beat-text">近期生活：{{ activeLifeBeat }}</p>
      </section>

      <section class="journal-section">
        <h3>📖 共事印记</h3>
        <p v-if="!dossier?.coopJournal?.length" class="drawer-empty">你们的协作故事才刚刚起笔，一起完成交付或闲聊后会自然添上印记。</p>
        <ul v-else class="coop-timeline">
          <li v-for="entry in dossier.coopJournal" :key="entry.id">
            <span class="tl-dot" aria-hidden="true"></span>
            <div class="tl-body">
              <div class="tl-head">
                <strong>{{ entry.title }}</strong>
                <time v-if="entry.at">{{ formatShortTownDate(entry.at) }}</time>
              </div>
              <p>{{ entry.detail }}</p>
            </div>
          </li>
        </ul>
      </section>

      <section class="journal-section">
        <h3>🤝 团队关系网</h3>
        <p v-if="!dossier?.npcRelations?.length" class="drawer-empty">还没和其他同事在茶水间或休闲区深聊，稍后再来看看吧。</p>
        <div v-else class="relations-grid">
          <article v-for="rel in dossier.npcRelations" :key="rel.peerId" class="rel-card">
            <div class="rel-top">
              <span class="rel-ava">
                <EmployeeAvatar :employee-id="rel.peerId" :name="rel.peerName" :avatar="rel.peerAvatar" />
              </span>
              <strong>{{ rel.peerName }}</strong>
              <span class="rel-tag">{{ rel.tag }}</span>
            </div>
            <div class="rel-views">
              <p><span class="view-who">{{ npc.name }} 眼里的 TA：</span>{{ rel.myImpression }}</p>
              <p><span class="view-who">{{ rel.peerName }} 眼里的 TA：</span>{{ rel.theirImpression }}</p>
            </div>
            <ul v-if="rel.sharedMoments?.length" class="rel-moments">
              <li v-for="(m, i) in rel.sharedMoments" :key="i">✦ {{ m }}</li>
            </ul>
          </article>
        </div>
      </section>

      <section v-if="dossier?.episodicHighlights?.length" class="journal-section">
        <h3>🪶 近期工作室见闻</h3>
        <ul class="episodic-list">
          <li v-for="ep in dossier.episodicHighlights" :key="ep.id">
            <span class="ep-zone">{{ ep.zone ? getZoneLabel(ep.zone) : "工作室" }}</span>
            <span class="ep-text">{{ ep.summary }}</span>
            <time>{{ formatRelativeAge(ep.at) }}</time>
          </li>
        </ul>
      </section>

      <section v-if="isMine" class="journal-section thoughts-embed">
        <h3>💡 近期随想与反向建议</h3>
        <EmployeeThoughts
          :key="'th-' + employeeId"
          :api="api"
          :employee-id="employeeId"
          :name="empDetail?.name || npc.name"
          :avatar="empDetail?.avatar || npc.avatar"
          :can-manage="Boolean(empDetail?.canManage ?? true)"
          :readonly="readonly"
          :sleeping="isSleeping"
          :working="!isSleeping && empTasks.some((t) => t.status === 'running')"
          :revision="thoughtsRevision"
          @chat="onThoughtChat"
          @action="onThoughtAction"
          @open-task="emit('open-task', { employeeId, taskId: $event })"
          @error="errorMsg = $event"
          @notice="emit('notice', $event)"
        />
      </section>
    </div>
  </aside>
</template>

<style scoped>
.npc-drawer {
  position: absolute;
  top: 12px;
  right: 12px;
  bottom: 12px;
  z-index: 42;
  display: flex;
  flex-direction: column;
  width: min(480px, calc(100% - 24px));
  overflow: hidden;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.94);
  color: #15181e;
  box-shadow: -12px 16px 48px rgba(15, 23, 42, 0.18), 0 2px 10px rgba(15, 23, 42, 0.06);
  backdrop-filter: blur(14px) saturate(140%);
}
.drawer-header {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
  background: rgba(248, 250, 252, 0.86);
}
.portrait-frame {
  position: relative;
  width: 76px;
  height: 76px;
  flex: none;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 14px;
  background: linear-gradient(145deg, #f8fafc 0%, #e9eff8 100%);
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.08);
  overflow: hidden;
}
.portrait-frame.calm {
  border-color: rgba(40, 96, 225, 0.34);
}
.calm-badge {
  position: absolute;
  right: 4px;
  bottom: 4px;
  padding: 1px 6px;
  border-radius: 999px;
  background: rgba(40, 96, 225, 0.9);
  color: #ffffff;
  font-size: 9.5px;
  font-weight: 600;
  line-height: 1.4;
}
.calm-badge.sleep {
  background: rgba(51, 65, 85, 0.88);
}
.calm-badge.rest {
  background: rgba(79, 70, 229, 0.88);
}
.woken-pill {
  padding: 1px 7px;
  border: 1px solid rgba(217, 119, 6, 0.24);
  border-radius: 999px;
  background: rgba(254, 243, 199, 0.78);
  color: #92400e;
  font-size: 10.5px;
  font-weight: 600;
}
.manual-sleep-pill {
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(51, 65, 85, 0.1);
  color: #475569;
  font-size: 10.5px;
  font-weight: 600;
}
.rest-status-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 8px 14px;
  border-bottom: 1px solid rgba(99, 102, 241, 0.14);
  background: linear-gradient(90deg, rgba(238, 242, 255, 0.88) 0%, rgba(254, 243, 199, 0.52) 100%);
}
.rest-status-pill {
  font-size: 11.5px;
  font-weight: 600;
  color: #3730a3;
}
.rest-wake-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.wake-primary-btn {
  height: 26px;
  min-height: 26px;
  padding: 0 11px;
  border: 1px solid rgba(217, 119, 6, 0.36);
  border-radius: 999px;
  background: #f59e0b;
  color: #ffffff;
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.14s ease, transform 0.12s ease;
}
.wake-primary-btn:hover:not(:disabled) {
  background: #d97706;
  transform: translateY(-0.5px);
}
.wake-coffee-btn {
  height: 26px;
  min-height: 26px;
  padding: 0 9px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.86);
  color: #475569;
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease;
}
.wake-coffee-btn:hover:not(:disabled) {
  background: #ffffff;
  border-color: rgba(180, 83, 9, 0.34);
  color: #92400e;
}
.wake-primary-btn:disabled,
.wake-coffee-btn:disabled {
  opacity: 0.58;
  cursor: not-allowed;
}
.drawer-meta {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 5px;
}
.name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.name-row h2 {
  margin: 0;
  font-size: 15.5px;
  font-weight: 700;
  letter-spacing: -0.01em;
  color: #15181e;
}
.role-pill {
  padding: 2px 8px;
  border: 1px solid rgba(40, 96, 225, 0.22);
  border-radius: 999px;
  background: rgba(40, 96, 225, 0.09);
  color: #1c4cbc;
  font-size: 10.5px;
  font-weight: 600;
}
.status-pills {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: 11px;
}
.zone-pill {
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.05);
  color: #475569;
  font-weight: 500;
}
.act-pill {
  color: #64748b;
  font-weight: 500;
}
.rel-pill {
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(217, 119, 6, 0.11);
  color: #b45309;
  font-weight: 600;
}
.episodic-quote {
  margin: 0;
  font-size: 11.5px;
  color: #64748b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.header-controls {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: none;
}
.mini-glass-btn {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  min-height: 28px;
  padding: 0;
  border: 1px solid rgba(15, 23, 42, 0.1);
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.85);
  color: #475569;
  font-size: 12px;
}
.mini-glass-btn:hover {
  background: #ffffff;
  border-color: rgba(40, 96, 225, 0.3);
  color: #15181e;
}
.drawer-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 7px 12px;
  border-bottom: 1px solid rgba(15, 23, 42, 0.08);
  background: rgba(248, 250, 252, 0.65);
  overflow-x: auto;
}
.d-tab {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  min-height: 28px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: #525b6d;
  font-size: 12px;
  font-weight: 600;
}
.d-tab:hover {
  background: rgba(15, 23, 42, 0.04);
  color: #15181e;
}
.d-tab.active {
  border-color: rgba(15, 23, 42, 0.08);
  background: #ffffff;
  color: #1c4cbc;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.09);
}
.d-badge {
  padding: 0 5px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.08);
  color: #475569;
  font-size: 10px;
}
.d-badge.urgent {
  background: #dc2626;
  color: #ffffff;
}
.drawer-error {
  margin: 8px 14px 0;
  padding: 7px 11px;
  border: 1px solid rgba(220, 38, 38, 0.3);
  border-radius: 10px;
  background: rgba(254, 242, 242, 0.92);
  color: #b91c1c;
  font-size: 12px;
}
.drawer-pane {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.chat-pane {
  background: var(--surface, #ffffff);
}
.chat-pane :deep(.sleep-strip .link) {
  display: none;
}
.scroll-pane {
  overflow-y: auto;
  padding: 14px 16px 18px;
  gap: 16px;
}
.drawer-loading {
  padding: 24px;
  text-align: center;
  color: #64748b;
  font-size: 12.5px;
}
.drawer-empty {
  color: #64748b;
  font-size: 12px;
  line-height: 1.55;
}
.drawer-empty-card {
  display: grid;
  justify-items: center;
  gap: 6px;
  padding: 28px 16px;
  border: 1px dashed rgba(15, 23, 42, 0.16);
  border-radius: 13px;
  background: rgba(248, 250, 252, 0.72);
  text-align: center;
}
.drawer-empty-card span {
  font-size: 26px;
}
.drawer-empty-card p {
  font-size: 12px;
  color: #64748b;
}
.guest-npc-pane {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  background: rgba(248, 250, 252, 0.52);
}
.guest-banner {
  display: flex;
  gap: 10px;
  margin: 12px 14px;
  padding: 10px 12px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.85);
  font-size: 12px;
}
.guest-banner p {
  margin: 2px 0 0;
  color: #64748b;
}
.guest-msgs {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: grid;
  align-content: start;
  gap: 8px;
  padding: 0 14px 12px;
}
.guest-msg-card {
  padding: 9px 12px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 11px;
  background: #ffffff;
  font-size: 12.5px;
}
.gm-head {
  display: flex;
  justify-content: space-between;
  margin-bottom: 3px;
  font-size: 11px;
  color: #64748b;
}
.guest-composer {
  display: flex;
  gap: 8px;
  padding: 10px 14px;
  border-top: 1px solid rgba(15, 23, 42, 0.08);
  background: rgba(248, 250, 252, 0.86);
}
.guest-composer input {
  flex: 1;
  border: 1px solid rgba(15, 23, 42, 0.14);
  border-radius: 10px;
  background: #ffffff;
}
.accent-sm-btn {
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid #2860e1;
  border-radius: 9px;
  background: #2860e1;
  color: #ffffff;
  font-weight: 600;
}
.drawer-task-list {
  display: grid;
  gap: 10px;
}
.drawer-task-card {
  display: grid;
  gap: 8px;
  padding: 12px 13px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 12px;
  background: #ffffff;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
}
.drawer-task-card.urgent {
  border-color: rgba(220, 38, 38, 0.34);
  background: rgba(254, 242, 242, 0.65);
}
.dt-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  color: #64748b;
  cursor: pointer;
}
.dt-status {
  padding: 2px 8px;
  border-radius: 999px;
  font-weight: 600;
  background: rgba(15, 23, 42, 0.06);
  color: #475569;
}
.dt-status.tone-warn { background: #dc2626; color: #ffffff; }
.dt-status.tone-info { background: rgba(40, 96, 225, 0.12); color: #1c4cbc; }
.dt-status.tone-ok { background: rgba(22, 131, 74, 0.12); color: #15803d; }
.dt-title-btn {
  justify-content: flex-start;
  padding: 0;
  border: 0;
  background: transparent;
  min-height: 0;
  color: #15181e;
  font-size: 13px;
  font-weight: 600;
  text-align: left;
  white-space: normal;
  line-height: 1.45;
}
.dt-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.glass-sm-btn {
  min-height: 26px;
  padding: 0 10px;
  border: 1px solid rgba(15, 23, 42, 0.12);
  border-radius: 8px;
  background: rgba(248, 250, 252, 0.9);
  color: #334155;
  font-size: 11.5px;
  font-weight: 500;
}
.amber-sm-btn {
  min-height: 26px;
  padding: 0 10px;
  border: 1px solid rgba(217, 119, 6, 0.28);
  border-radius: 8px;
  background: rgba(254, 243, 199, 0.72);
  color: #92400e;
  font-size: 11.5px;
  font-weight: 600;
}
.journal-section {
  display: grid;
  gap: 8px;
}
.journal-section h3 {
  margin: 0;
  font-size: 12.5px;
  font-weight: 700;
  color: #475569;
}
.coop-timeline {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.coop-timeline li {
  display: flex;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 11px;
  background: #ffffff;
}
.tl-dot {
  width: 7px;
  height: 7px;
  margin-top: 6px;
  border-radius: 50%;
  background: #2860e1;
  flex: none;
}
.tl-body {
  flex: 1;
  min-width: 0;
}
.tl-head {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-size: 12.5px;
  color: #15181e;
}
.tl-head time {
  font-family: var(--mono);
  font-size: 10.5px;
  color: #64748b;
}
.tl-body p {
  margin: 3px 0 0;
  font-size: 12px;
  color: #475569;
  line-height: 1.5;
}
.relations-grid {
  display: grid;
  gap: 8px;
}
.rel-card {
  display: grid;
  gap: 7px;
  padding: 11px 12px;
  border: 1px solid rgba(15, 23, 42, 0.09);
  border-radius: 12px;
  background: #ffffff;
}
.rel-top {
  display: flex;
  align-items: center;
  gap: 8px;
}
.rel-ava {
  display: inline-grid;
  width: 24px;
  height: 24px;
  border-radius: 7px;
  overflow: hidden;
  border: 1px solid rgba(15, 23, 42, 0.1);
}
.rel-tag {
  margin-left: auto;
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(225, 29, 72, 0.09);
  color: #be123c;
  font-size: 10.5px;
  font-weight: 600;
}
.rel-views {
  display: grid;
  gap: 3px;
  font-size: 12px;
  color: #475569;
}
.view-who {
  font-weight: 600;
  color: #15181e;
}
.rel-moments {
  margin: 0;
  padding: 6px 0 0;
  border-top: 1px solid rgba(15, 23, 42, 0.06);
  list-style: none;
  font-size: 11.5px;
  color: #64748b;
  display: grid;
  gap: 2px;
}
.episodic-list {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.episodic-list li {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 8px 11px;
  border: 1px solid rgba(15, 23, 42, 0.07);
  border-radius: 10px;
  background: #ffffff;
  font-size: 12px;
}
.ep-zone {
  flex: none;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(15, 23, 42, 0.05);
  color: #475569;
  font-size: 10.5px;
  font-weight: 600;
}
.ep-text {
  flex: 1;
  color: #15181e;
}
.episodic-list time {
  flex: none;
  font-family: var(--mono);
  font-size: 10.5px;
  color: #64748b;
}
.life-beat-card {
  display: grid;
  gap: 5px;
  padding: 11px 13px;
  border: 1px solid rgba(22, 131, 74, 0.2);
  border-radius: 12px;
  background: linear-gradient(135deg, rgba(240, 253, 244, 0.92) 0%, rgba(248, 250, 252, 0.96) 100%);
}
.life-beat-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.life-beat-kicker {
  font-size: 11px;
  font-weight: 700;
  color: #15803d;
}
.life-arc-pill {
  padding: 1px 8px;
  border-radius: 999px;
  background: rgba(22, 131, 74, 0.1);
  color: #166534;
  font-size: 10.5px;
  font-weight: 600;
}
.life-beat-text {
  margin: 0;
  font-size: 12.5px;
  color: #1e293b;
  line-height: 1.5;
}
.thoughts-embed {
  padding-top: 10px;
  border-top: 1px solid rgba(15, 23, 42, 0.08);
}

/* Dark Glass Theme (ink-dark) */
.npc-drawer[data-town-theme="dark"] {
  background: rgba(18, 24, 41, 0.94);
  color: #eef2ff;
  border-color: rgba(148, 174, 240, 0.18);
  box-shadow: -14px 20px 56px rgba(2, 5, 14, 0.68), inset 0 1px 0 rgba(255, 255, 255, 0.05);
}
[data-town-theme="dark"] .drawer-header {
  background: rgba(14, 19, 34, 0.88);
  border-bottom-color: rgba(148, 174, 240, 0.13);
}
[data-town-theme="dark"] .portrait-frame {
  border-color: rgba(148, 174, 240, 0.2);
  background: linear-gradient(145deg, rgba(30, 41, 70, 0.9) 0%, rgba(18, 24, 42, 0.95) 100%);
}
[data-town-theme="dark"] .role-pill {
  border-color: rgba(122, 162, 255, 0.32);
  background: rgba(122, 162, 255, 0.16);
  color: #a9c4ff;
}
[data-town-theme="dark"] .rel-pill {
  background: rgba(245, 196, 105, 0.16);
  color: #fde68a;
}
[data-town-theme="dark"] .name-row h2,
[data-town-theme="dark"] .dt-title-btn,
[data-town-theme="dark"] .tl-head,
[data-town-theme="dark"] .ep-text,
[data-town-theme="dark"] .view-who {
  color: #eef2ff;
}
[data-town-theme="dark"] .life-beat-card {
  border-color: rgba(74, 222, 128, 0.24);
  background: linear-gradient(135deg, rgba(20, 48, 36, 0.56) 0%, rgba(22, 30, 50, 0.8) 100%);
}
[data-town-theme="dark"] .life-beat-kicker {
  color: #86efac;
}
[data-town-theme="dark"] .life-arc-pill {
  background: rgba(74, 222, 128, 0.16);
  color: #bbf7d0;
}
[data-town-theme="dark"] .life-beat-text {
  color: #e2e8f0;
}
[data-town-theme="dark"] .drawer-tabs,
[data-town-theme="dark"] .guest-composer {
  background: rgba(14, 19, 34, 0.72);
  border-color: rgba(148, 174, 240, 0.12);
}
[data-town-theme="dark"] .d-tab,
[data-town-theme="dark"] .glass-sm-btn {
  color: #9aa6c4;
}
[data-town-theme="dark"] .glass-sm-btn {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(148, 174, 240, 0.16);
  color: #cbd5f0;
}
[data-town-theme="dark"] .d-tab.active {
  background: rgba(122, 162, 255, 0.2);
  border-color: rgba(122, 162, 255, 0.38);
  color: #dce7ff;
}
[data-town-theme="dark"] .drawer-task-card,
[data-town-theme="dark"] .coop-timeline li,
[data-town-theme="dark"] .rel-card,
[data-town-theme="dark"] .episodic-list li,
[data-town-theme="dark"] .guest-msg-card,
[data-town-theme="dark"] .guest-banner,
[data-town-theme="dark"] .drawer-empty-card {
  background: rgba(26, 34, 56, 0.78);
  border-color: rgba(148, 174, 240, 0.14);
  color: #eef2ff;
}
[data-town-theme="dark"] .guest-npc-pane {
  background: rgba(12, 16, 29, 0.65);
}
[data-town-theme="dark"] .guest-composer input {
  background: rgba(14, 19, 34, 0.88);
  border-color: rgba(148, 174, 240, 0.18);
  color: #eef2ff;
}
[data-town-theme="dark"] .journal-section h3 {
  color: #b4c3e6;
}
[data-town-theme="dark"] .tl-dot {
  background: #7aa2ff;
}
[data-town-theme="dark"] .tl-body p,
[data-town-theme="dark"] .rel-views,
[data-town-theme="dark"] .act-pill,
[data-town-theme="dark"] .episodic-quote,
[data-town-theme="dark"] .guest-banner p,
[data-town-theme="dark"] .drawer-empty,
[data-town-theme="dark"] .rel-moments {
  color: #94a3c4;
}
[data-town-theme="dark"] .ep-zone,
[data-town-theme="dark"] .zone-pill {
  background: rgba(148, 174, 240, 0.12);
  color: #cbd5f0;
}
[data-town-theme="dark"] .rel-tag {
  background: rgba(251, 113, 133, 0.16);
  color: #fda4af;
}
[data-town-theme="dark"] .amber-sm-btn {
  background: rgba(245, 196, 105, 0.16);
  border-color: rgba(245, 196, 105, 0.34);
  color: #fde68a;
}
[data-town-theme="dark"] .rest-status-bar {
  border-bottom-color: rgba(129, 140, 248, 0.22);
  background: linear-gradient(90deg, rgba(49, 46, 129, 0.42) 0%, rgba(120, 53, 15, 0.24) 100%);
}
[data-town-theme="dark"] .rest-status-pill {
  color: #e0e7ff;
}
[data-town-theme="dark"] .wake-primary-btn {
  background: rgba(245, 158, 11, 0.9);
  border-color: rgba(253, 230, 138, 0.4);
  color: #111827;
}
[data-town-theme="dark"] .wake-primary-btn:hover:not(:disabled) {
  background: #fbbf24;
}
[data-town-theme="dark"] .wake-coffee-btn {
  background: rgba(255, 255, 255, 0.08);
  border-color: rgba(148, 174, 240, 0.22);
  color: #e2e8f0;
}
[data-town-theme="dark"] .wake-coffee-btn:hover:not(:disabled) {
  background: rgba(255, 255, 255, 0.14);
  border-color: rgba(251, 191, 36, 0.42);
  color: #fde68a;
}
[data-town-theme="dark"] .woken-pill {
  background: rgba(245, 158, 11, 0.16);
  border-color: rgba(251, 191, 36, 0.34);
  color: #fde68a;
}
[data-town-theme="dark"] .manual-sleep-pill {
  background: rgba(148, 163, 184, 0.14);
  color: #cbd5e1;
}
[data-town-theme="dark"] .mini-glass-btn {
  background: rgba(255, 255, 255, 0.05);
  border-color: rgba(148, 174, 240, 0.16);
  color: #cbd5f0;
}
[data-town-theme="dark"] .mini-glass-btn:hover {
  background: rgba(148, 174, 240, 0.14);
  color: #ffffff;
}
[data-town-theme="dark"] .thoughts-embed,
[data-town-theme="dark"] .rel-moments {
  border-color: rgba(148, 174, 240, 0.12);
}

@media (max-width: 767px) {
  .npc-drawer {
    top: auto;
    left: 0;
    right: 0;
    bottom: 0;
    width: 100%;
    height: min(82dvh, 680px);
    border-radius: 18px 18px 0 0;
    border-bottom: 0;
  }
}
</style>
