<script setup vapor>
import { computed, defineVaporAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import Icon from "./Icon.vue";
import PixelAvatar from "./PixelAvatar.vue";
import EmployeeAvatar from "./EmployeeAvatar.vue";
import MoodWeather from "./MoodWeather.vue";
import EmployeeChat from "./EmployeeChat.vue";
import {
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
const EmployeeMemories = defineVaporAsyncComponent(() => import("./EmployeeMemories.vue"));
const EmployeeCapabilities = defineVaporAsyncComponent(() => import("./EmployeeCapabilities.vue"));
const EmployeeSettings = defineVaporAsyncComponent(() => import("./EmployeeSettings.vue"));

const props = defineProps({
  api: Function,
  user: Object,
  groupId: String,
  npc: { type: Object, required: true }, // TownNpcSnapshot or group employee record
  workMembers: { type: Array, default: () => [] },
  trophies: { type: Array, default: () => [] },
  groupMessages: { type: Array, default: () => [] },
  employeeEvent: Object,
  initialTab: { type: String, default: "chat" }, // chat | tasks | journal | memories | workshop
  initialDraft: { type: String, default: "" },
  readonly: Boolean,
});

const emit = defineEmits([
  "close",
  "fly-to",
  "open-task",
  "open-employee",
  "trophy-claimed",
  "group-message-sent",
  "notice",
  "error",
  "employee-updated",
]);

const activeTab = ref(props.initialTab || "chat");
const workshopSub = ref("capabilities"); // capabilities | settings
const dossier = shallowRef(null);
const dossierLoading = ref(false);
const empDetail = ref(null);
const empLoading = ref(false);
const chatRevision = ref(0);
const thoughtsRevision = ref(0);
const savingSettings = ref(false);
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
  if (isSleeping.value) return true;
  if (urgentCount.value > 0) return true;
  if (isSeriousContextText(currentComposer.value?.text)) return true;
  if (isSeriousContextText(props.npc?.task?.title)) return true;
  return false;
});
const portraitAnimate = computed(() => !seriousWorkLock.value);

const latestEpisodic = computed(() => dossier.value?.episodicHighlights?.[0]?.summary || "");
const activeZoneLabel = computed(() => dossier.value?.zoneLabel || getZoneLabel(props.npc?.zone));
const activeActivityLabel = computed(() => dossier.value?.activityLabel || getActivityLabel(props.npc?.activity));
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

const tabs = computed(() => {
  const base = [
    { id: "chat", label: "对话", badge: 0 },
    { id: "tasks", label: "委托", badge: urgentCount.value || empTasks.value.filter((t) => !isEnded(t.status)).length },
    { id: "journal", label: "手记与关系", badge: dossier.value?.reverseQuests?.length || (props.npc?.reverseQuest ? 1 : 0) },
  ];
  if (isMine.value) {
    base.push({ id: "memories", label: "记忆", badge: empDetail.value?.memories?.length || 0 });
    base.push({ id: "workshop", label: "工坊", badge: 0 });
  }
  return base;
});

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
        .catch((e) => { if (token === loadToken) errorMsg.value = e?.message || "加载市民资料失败"; })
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
  if (!isMine.value && (activeTab.value === "memories" || activeTab.value === "workshop")) {
    activeTab.value = "chat";
  }
  dossier.value = null;
  empDetail.value = null;
  void loadDossierAndDetail();
}, { immediate: true });

watch(() => props.initialDraft, (val) => {
  if (val) applyInitialDraft(val);
}, { immediate: true });

watch(() => props.initialTab, (val) => {
  if (val) activeTab.value = val;
});

async function refreshOwnEmployee() {
  if (!isMine.value || !employeeId.value) return;
  try {
    empDetail.value = await props.api(`/employees/${encodeURIComponent(employeeId.value)}?stepSummaries=1`);
    emit("employee-updated", employeeId.value);
  } catch {}
}

async function saveMemory(data) {
  if (!isMine.value || !employeeId.value) return false;
  try {
    await props.api(`/employees/${encodeURIComponent(employeeId.value)}`, "POST", { action: "memory_propose", source: "ui", ...data });
    await refreshOwnEmployee();
    return true;
  } catch (e) {
    errorMsg.value = e?.message || "保存记忆失败";
    return false;
  }
}

async function forgetMemory(m) {
  if (!isMine.value || !employeeId.value) return;
  await props.api(`/employees/${encodeURIComponent(employeeId.value)}`, "POST", { action: "memory_forget", id: m.id });
  await refreshOwnEmployee();
}

async function resolveMemory(data) {
  if (!isMine.value || !employeeId.value) return;
  await props.api(`/employees/${encodeURIComponent(employeeId.value)}`, "POST", { action: "memory_resolve", ...data });
  await refreshOwnEmployee();
}

async function pinMemory(m, pinned = true) {
  if (!isMine.value || !employeeId.value) return;
  await props.api(`/employees/${encodeURIComponent(employeeId.value)}`, "POST", { action: "memory_pin", id: m.id, pinned });
  await refreshOwnEmployee();
}

function searchMemory(data) {
  return props.api(`/employees/${encodeURIComponent(employeeId.value)}`, "POST", { action: "memory_search", ...data });
}

async function saveSettings(payload) {
  if (!isMine.value || savingSettings.value) return;
  savingSettings.value = true;
  errorMsg.value = "";
  try {
    await props.api(`/employees/${encodeURIComponent(employeeId.value)}/control`, "POST", {
      action: "settings",
      name: payload?.name ?? empDetail.value?.name,
      instruction: payload?.instruction ?? empDetail.value?.instruction,
    });
    await refreshOwnEmployee();
    emit("notice", "市民工坊设置已保存");
  } catch (e) {
    errorMsg.value = e?.message || "保存设置失败";
  } finally {
    savingSettings.value = false;
  }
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
    emit("notice", next ? "已开启睡眠模式，市民返回民居休息" : "已唤醒热心市民，回到小镇继续活动");
  } catch (e) {
    errorMsg.value = e?.message || "切换睡眠状态失败";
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
    emit("notice", `🏆 已将「${trophy.title}」留念摆上镇史架！`);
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
    void props.api(`/employees/${encodeURIComponent(employeeId.value)}/thoughts/${encodeURIComponent(thought.id)}`, "DELETE").catch(() => {});
  }
}

function onThoughtAction(thought) {
  const target = thought?.actionTarget;
  if (!target || target === "chat") return onThoughtChat(thought);
  if (target === "tasks") {
    activeTab.value = "tasks";
    return;
  }
  if (target === "memories") {
    activeTab.value = "memories";
    return;
  }
  if (target === "capabilities" || target === "settings") {
    activeTab.value = "workshop";
    workshopSub.value = target === "settings" ? "settings" : "capabilities";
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
  <aside class="npc-drawer" role="dialog" aria-modal="false" :aria-label="`${npc.name} 角色抽屉`">
    <!-- Cozy RPG Portrait Header -->
    <header class="rpg-header">
      <div class="portrait-frame" :class="{ calm: seriousWorkLock }">
        <PixelAvatar :role="pixelInfo.role" :hex="pixelInfo.hex" :animate="portraitAnimate" />
        <span v-if="seriousWorkLock && !isSleeping" class="calm-badge" title="正在处理严肃事务，立绘已切换为沉稳倾听态">倾听</span>
        <span v-else-if="isSleeping" class="calm-badge sleep">💤</span>
      </div>

      <div class="rpg-meta">
        <div class="name-row">
          <h2>{{ empDetail?.name || npc.name }}</h2>
          <span class="role-pill">{{ roleTitle }}</span>
          <MoodWeather v-if="moodWeather" :weather="moodWeather" />
        </div>

        <div class="status-pills">
          <span class="zone-pill">📍 {{ activeZoneLabel }}</span>
          <span class="act-pill">{{ activeActivityLabel }}</span>
          <span v-if="dossier?.relationshipTitle" class="rel-pill">✦ {{ dossier.relationshipTitle }}</span>
        </div>

        <p v-if="latestEpisodic" class="episodic-quote" :title="latestEpisodic">
          「{{ latestEpisodic }}」
        </p>
      </div>

      <div class="header-controls">
        <button type="button" class="mini-wood-btn" title="镜头定位到市民" aria-label="定位市民" @click="emit('fly-to', employeeId)">
          🎯
        </button>
        <button
          v-if="isMine"
          type="button"
          class="mini-wood-btn"
          title="打开市民完整独立页"
          aria-label="打开完整页"
          @click="emit('open-employee', employeeId)"
        >
          <Icon name="external" :size="13" />
        </button>
        <button type="button" class="mini-wood-btn" title="关闭抽屉 (Esc)" aria-label="关闭抽屉" @click="emit('close')">
          <Icon name="close" :size="14" />
        </button>
      </div>
    </header>

    <!-- 5 Compact Tabs -->
    <nav class="drawer-tabs" role="tablist" aria-label="市民页签">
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
          :remember="saveMemory"
          @task="emit('open-task', { employeeId, taskId: $event })"
          @open-settings="activeTab = 'workshop'; workshopSub = 'settings'"
          @wake="toggleSleep(false)"
        />
      </template>

      <div v-else class="guest-npc-pane">
        <div class="guest-banner">
          <span>🔒</span>
          <div>
            <strong>这是其他镇友的热心市民</strong>
            <p>为严守私聊隐私边界，这里仅展示其在织星镇的公开动态与群内发言；你可以直接在下方 @{{ npc.name }} 发群聊协作指令。</p>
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
          <button type="submit" class="terra-sm-btn" :disabled="sendingGroupQuick || !groupQuickDraft.trim()">
            {{ sendingGroupQuick ? "发送中…" : "群内 @" }}
          </button>
        </form>
      </div>
    </div>

    <!-- TAB 2: TASKS & TROPHY CLAIM -->
    <div v-else-if="activeTab === 'tasks'" class="drawer-pane scroll-pane">
      <div v-if="!empTasks.length" class="drawer-empty-card">
        <span>📋</span>
        <strong>{{ npc.name }} 当前在小镇里还没有接单记录</strong>
        <p>去公会软木公告板发一张金色委托单，或在对话里交代新工作即可！</p>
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
              class="wood-sm-btn"
              @click="emit('open-task', { employeeId, taskId: task.id, title: task.displayTitle })"
            >
              {{ needsAttention(task.status) ? "立即处理急报 →" : "查看任务详情" }}
            </button>
            <button
              v-if="(task.status === 'done' || task.status === 'sealed') && !readonly"
              type="button"
              class="gold-sm-btn"
              :disabled="claimedTaskIds.has(task.id) || claimingIds.has(task.id)"
              @click="claimTaskTrophy(task)"
            >
              {{ claimedTaskIds.has(task.id) ? "🏆 已入镇史架" : claimingIds.has(task.id) ? "镌刻中…" : "🏆 留念入镇史架" }}
            </button>
          </div>
        </article>
      </div>
    </div>

    <!-- TAB 3: ZERO-NUMBER CO-OP JOURNAL, ASYMMETRIC NPC BONDS & REVERSE QUESTS -->
    <div v-else-if="activeTab === 'journal'" class="drawer-pane scroll-pane">
      <div v-if="dossierLoading && !dossier" class="drawer-loading">正在翻阅《共事手记》与街坊印象…</div>

      <section class="journal-section">
        <h3>📖 《共事印记》</h3>
        <p v-if="!dossier?.coopJournal?.length" class="drawer-empty">你们的织星镇共事故事才刚刚起笔，一起完成悬赏或闲聊后会自然添上印记。</p>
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
        <h3>🤝 镇友关系网</h3>
        <p v-if="!dossier?.npcRelations?.length" class="drawer-empty">还没和其他市民在酒馆或广场偶遇深聊，过一会儿再来看看吧~</p>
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
        <h3>🪶 近期镇内见闻</h3>
        <ul class="episodic-list">
          <li v-for="ep in dossier.episodicHighlights" :key="ep.id">
            <span class="ep-zone">{{ ep.zone ? getZoneLabel(ep.zone) : "小镇" }}</span>
            <span class="ep-text">{{ ep.summary }}</span>
            <time>{{ formatRelativeAge(ep.at) }}</time>
          </li>
        </ul>
      </section>

      <section v-if="isMine" class="journal-section thoughts-embed">
        <h3>💡 市民心事与反向委托</h3>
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

    <!-- TAB 4: MEMORIES (mine only) -->
    <div v-else-if="activeTab === 'memories' && isMine" class="drawer-pane scroll-pane">
      <EmployeeMemories
        :key="'mem-' + employeeId"
        :memories="empDetail?.memories || []"
        :can-manage="Boolean(empDetail?.canManage ?? true) && !readonly"
        :save="saveMemory"
        :forget="forgetMemory"
        :resolve="resolveMemory"
        :pin="pinMemory"
        :search="searchMemory"
      />
    </div>

    <!-- TAB 5: WORKSHOP (Capabilities + Settings, mine only) -->
    <div v-else-if="activeTab === 'workshop' && isMine" class="drawer-pane workshop-pane">
      <div class="sub-switch">
        <button type="button" :class="{ active: workshopSub === 'capabilities' }" @click="workshopSub = 'capabilities'">
          🛠️ 技能 / MCP
        </button>
        <button type="button" :class="{ active: workshopSub === 'settings' }" @click="workshopSub = 'settings'">
          ⚙️ 资料与作息
        </button>
      </div>
      <div class="workshop-body">
        <EmployeeCapabilities
          v-if="workshopSub === 'capabilities'"
          :key="'cap-' + employeeId"
          :api="api"
          :employee-id="employeeId"
          @error="errorMsg = $event"
          @notice="emit('notice', $event)"
        />
        <EmployeeSettings
          v-else-if="empDetail"
          :key="'set-' + employeeId"
          :employee="empDetail"
          :api="api"
          :saving="savingSettings"
          :sleep-saving="sleepSaving"
          :deleting="false"
          resetting=""
          @save="saveSettings"
          @toggle-sleep="toggleSleep"
          @avatar="empDetail && (empDetail.avatar = $event.avatar); emit('employee-updated', employeeId)"
          @cancel="activeTab = 'chat'"
        />
        <div v-else class="drawer-loading">正在加载市民工坊设置…</div>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.npc-drawer {
  position: absolute;
  top: 10px;
  right: 10px;
  bottom: 10px;
  z-index: 42;
  display: flex;
  flex-direction: column;
  width: min(480px, calc(100% - 20px));
  overflow: hidden;
  border: 3px solid #2a1d28;
  border-radius: 14px;
  background: #fff7e6;
  color: #2a1d28;
  box-shadow: -6px 8px 0 rgba(42, 29, 40, 0.24), 0 18px 42px rgba(30, 20, 31, 0.36), inset 0 0 0 2px #e6b97a;
}
.rpg-header {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 14px;
  border-bottom: 2px solid #c78f52;
  background: linear-gradient(180deg, #f3e3c6 0%, #fff7e6 100%);
}
.portrait-frame {
  position: relative;
  width: 84px;
  height: 84px;
  flex: none;
  border: 3px solid #2a1d28;
  border-radius: 12px;
  background: #fff9d6;
  box-shadow: 0 3px 0 #78472b;
  overflow: hidden;
}
.portrait-frame.calm {
  border-color: #476296;
}
.calm-badge {
  position: absolute;
  right: 3px;
  bottom: 3px;
  padding: 0 5px;
  border: 1.5px solid #2a1d28;
  border-radius: 4px;
  background: #476296;
  color: #fff7e6;
  font-size: 9.5px;
  font-weight: 800;
  line-height: 1.4;
}
.calm-badge.sleep {
  background: #2f3f6b;
}
.rpg-meta {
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
  font-size: 16px;
  font-weight: 900;
  color: #2a1d28;
}
.role-pill {
  padding: 1px 7px;
  border: 1.5px solid #2a1d28;
  border-radius: 999px;
  background: #ffd972;
  color: #2a1d28;
  font-size: 10.5px;
  font-weight: 800;
}
.status-pills {
  display: flex;
  align-items: center;
  gap: 5px;
  flex-wrap: wrap;
  font-size: 11px;
}
.zone-pill {
  padding: 1px 6px;
  border-radius: 6px;
  background: rgba(199, 143, 82, 0.22);
  color: #78472b;
  font-weight: 700;
}
.act-pill {
  color: #5c4232;
  font-weight: 600;
}
.rel-pill {
  padding: 1px 6px;
  border-radius: 6px;
  background: #fde5d8;
  color: #9a3730;
  font-weight: 800;
}
.episodic-quote {
  margin: 0;
  font-size: 11.5px;
  color: #6b4e38;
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
.mini-wood-btn {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  min-height: 28px;
  padding: 0;
  border: 2px solid #2a1d28;
  border-radius: 7px;
  background: #fff7e6;
  color: #2a1d28;
  font-size: 12px;
  box-shadow: 0 2px 0 #78472b;
}
.mini-wood-btn:hover {
  background: #ffd972;
}
.drawer-tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px 10px;
  border-bottom: 2px solid #d9c2a0;
  background: #f3e3c6;
  overflow-x: auto;
}
.d-tab {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: none;
  min-height: 28px;
  padding: 0 10px;
  border: 1.5px solid transparent;
  border-radius: 8px;
  background: transparent;
  color: #5c3a23;
  font-size: 12px;
  font-weight: 800;
}
.d-tab.active {
  border-color: #2a1d28;
  background: #ffd972;
  color: #2a1d28;
  box-shadow: 0 2px 0 #2a1d28;
}
.d-badge {
  padding: 0 5px;
  border-radius: 999px;
  background: #78472b;
  color: #fff7e6;
  font-size: 10px;
}
.d-badge.urgent {
  background: #e64848;
  color: #fff;
}
.drawer-error {
  margin: 8px 12px 0;
  padding: 7px 10px;
  border: 1.5px solid #9a3730;
  border-radius: 8px;
  background: #fdeceb;
  color: #9a3730;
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
  background: var(--surface, #fff);
}
.scroll-pane {
  overflow-y: auto;
  padding: 12px 14px 16px;
  gap: 14px;
}
.drawer-loading {
  padding: 24px;
  text-align: center;
  color: #78563c;
  font-size: 12.5px;
}
.drawer-empty {
  color: #78563c;
  font-size: 12px;
  line-height: 1.55;
}
.drawer-empty-card {
  display: grid;
  justify-items: center;
  gap: 6px;
  padding: 28px 16px;
  border: 2px dashed #c78f52;
  border-radius: 10px;
  background: #fffcf5;
  text-align: center;
}
.drawer-empty-card span {
  font-size: 26px;
}
.drawer-empty-card p {
  font-size: 12px;
  color: #6b4e38;
}
.guest-npc-pane {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
  background: #fff7e6;
}
.guest-banner {
  display: flex;
  gap: 10px;
  margin: 12px;
  padding: 10px 12px;
  border: 2px solid #c78f52;
  border-radius: 10px;
  background: #f3e3c6;
  font-size: 12px;
}
.guest-banner p {
  margin: 2px 0 0;
  color: #5c4232;
}
.guest-msgs {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: grid;
  align-content: start;
  gap: 8px;
  padding: 0 12px 12px;
}
.guest-msg-card {
  padding: 9px 11px;
  border: 1.5px solid #d9c2a0;
  border-radius: 8px;
  background: #fffcf5;
  font-size: 12.5px;
}
.gm-head {
  display: flex;
  justify-content: space-between;
  margin-bottom: 3px;
  font-size: 11px;
  color: #78472b;
}
.guest-composer {
  display: flex;
  gap: 8px;
  padding: 10px 12px;
  border-top: 2px solid #d9c2a0;
  background: #f3e3c6;
}
.guest-composer input {
  flex: 1;
  border: 2px solid #c78f52;
  border-radius: 8px;
  background: #fffcf5;
}
.terra-sm-btn {
  min-height: 32px;
  padding: 0 12px;
  border: 2px solid #2a1d28;
  border-radius: 8px;
  background: #e87a58;
  color: #fff7e6;
  font-weight: 800;
}
.drawer-task-list {
  display: grid;
  gap: 10px;
}
.drawer-task-card {
  display: grid;
  gap: 7px;
  padding: 11px 12px;
  border: 2px solid #c78f52;
  border-radius: 10px;
  background: #fffcf5;
  box-shadow: 0 3px 0 #d9c2a0;
}
.drawer-task-card.urgent {
  border-color: #9a3730;
  background: #fff1ec;
}
.dt-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  color: #78563c;
  cursor: pointer;
}
.dt-status {
  padding: 1px 7px;
  border-radius: 999px;
  font-weight: 800;
  background: #f3e3c6;
  color: #5c3a23;
}
.dt-status.tone-warn { background: #e64848; color: #fff; }
.dt-status.tone-info { background: #467c7e; color: #fff; }
.dt-status.tone-ok { background: #5e9941; color: #fff; }
.dt-title-btn {
  justify-content: flex-start;
  padding: 0;
  border: 0;
  background: transparent;
  min-height: 0;
  color: #2a1d28;
  font-size: 13px;
  font-weight: 800;
  text-align: left;
  white-space: normal;
  line-height: 1.4;
}
.dt-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.wood-sm-btn {
  min-height: 26px;
  padding: 0 9px;
  border: 1.5px solid #c78f52;
  border-radius: 6px;
  background: #fff7e6;
  color: #5c3a23;
  font-size: 11.5px;
  font-weight: 700;
}
.gold-sm-btn {
  min-height: 26px;
  padding: 0 9px;
  border: 1.5px solid #2a1d28;
  border-radius: 6px;
  background: #ffd972;
  color: #2a1d28;
  font-size: 11.5px;
  font-weight: 800;
}
.journal-section {
  display: grid;
  gap: 8px;
}
.journal-section h3 {
  margin: 0;
  font-size: 13px;
  font-weight: 900;
  color: #78472b;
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
  gap: 9px;
  padding: 9px 11px;
  border: 1.5px solid #d9c2a0;
  border-radius: 9px;
  background: #fffcf5;
}
.tl-dot {
  width: 8px;
  height: 8px;
  margin-top: 5px;
  border-radius: 50%;
  background: #e87a58;
  border: 1.5px solid #2a1d28;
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
  color: #2a1d28;
}
.tl-head time {
  font-size: 10.5px;
  color: #8c6a52;
}
.tl-body p {
  margin: 3px 0 0;
  font-size: 12px;
  color: #5c4232;
  line-height: 1.5;
}
.relations-grid {
  display: grid;
  gap: 8px;
}
.rel-card {
  display: grid;
  gap: 6px;
  padding: 10px 11px;
  border: 2px solid #c78f52;
  border-radius: 10px;
  background: #fffcf5;
}
.rel-top {
  display: flex;
  align-items: center;
  gap: 7px;
}
.rel-ava {
  display: inline-grid;
  width: 24px;
  height: 24px;
  border-radius: 7px;
  overflow: hidden;
  border: 1.5px solid #2a1d28;
}
.rel-tag {
  margin-left: auto;
  padding: 1px 8px;
  border: 1.5px solid #2a1d28;
  border-radius: 999px;
  background: #f6b4c8;
  color: #2a1d28;
  font-size: 11px;
  font-weight: 800;
}
.rel-views {
  display: grid;
  gap: 3px;
  font-size: 12px;
  color: #4a352a;
}
.view-who {
  font-weight: 700;
  color: #78472b;
}
.rel-moments {
  margin: 0;
  padding: 5px 0 0;
  border-top: 1px dashed #d9c2a0;
  list-style: none;
  font-size: 11.5px;
  color: #6b4e38;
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
  gap: 7px;
  padding: 7px 10px;
  border: 1.5px solid #e5d7c3;
  border-radius: 8px;
  background: #fffcf5;
  font-size: 12px;
}
.ep-zone {
  flex: none;
  padding: 1px 6px;
  border-radius: 5px;
  background: #f3e3c6;
  color: #78472b;
  font-size: 10.5px;
  font-weight: 800;
}
.ep-text {
  flex: 1;
  color: #2a1d28;
}
.episodic-list time {
  flex: none;
  font-size: 10.5px;
  color: #8c6a52;
}
.thoughts-embed {
  padding-top: 6px;
  border-top: 2px dashed #d9c2a0;
}
.workshop-pane {
  background: var(--surface, #fff);
}
.sub-switch {
  display: flex;
  gap: 6px;
  padding: 8px 12px;
  border-bottom: 1.5px solid #d9c2a0;
  background: #f9efdc;
}
.sub-switch button {
  min-height: 28px;
  padding: 0 10px;
  border: 1.5px solid #c78f52;
  border-radius: 7px;
  background: #fff7e6;
  color: #5c3a23;
  font-size: 12px;
  font-weight: 700;
}
.sub-switch button.active {
  border-color: #2a1d28;
  background: #ffd972;
  color: #2a1d28;
}
.workshop-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}

/* Harmonious Dark Lantern-Wood Theme */
:global(:root[data-theme="ink-dark"]) .npc-drawer {
  background: #241b26;
  color: #f6ead4;
  border-color: #c78f52;
  box-shadow: -6px 8px 0 rgba(0, 0, 0, 0.4), 0 18px 44px rgba(0, 0, 0, 0.65), inset 0 0 0 2px #6b462b;
}
:global(:root[data-theme="ink-dark"]) .rpg-header {
  background: linear-gradient(180deg, #322434 0%, #241b26 100%);
  border-bottom-color: #6b462b;
}
:global(:root[data-theme="ink-dark"]) .name-row h2,
:global(:root[data-theme="ink-dark"]) .dt-title-btn,
:global(:root[data-theme="ink-dark"]) .tl-head,
:global(:root[data-theme="ink-dark"]) .ep-text {
  color: #fff3d6;
}
:global(:root[data-theme="ink-dark"]) .drawer-tabs,
:global(:root[data-theme="ink-dark"]) .sub-switch,
:global(:root[data-theme="ink-dark"]) .guest-banner,
:global(:root[data-theme="ink-dark"]) .guest-composer {
  background: #2e2230;
  border-color: #6b462b;
}
:global(:root[data-theme="ink-dark"]) .d-tab,
:global(:root[data-theme="ink-dark"]) .sub-switch button,
:global(:root[data-theme="ink-dark"]) .wood-sm-btn {
  color: #e6cba8;
}
:global(:root[data-theme="ink-dark"]) .d-tab.active,
:global(:root[data-theme="ink-dark"]) .sub-switch button.active {
  background: #ffd972;
  color: #2a1d28;
}
:global(:root[data-theme="ink-dark"]) .drawer-task-card,
:global(:root[data-theme="ink-dark"]) .coop-timeline li,
:global(:root[data-theme="ink-dark"]) .rel-card,
:global(:root[data-theme="ink-dark"]) .episodic-list li,
:global(:root[data-theme="ink-dark"]) .guest-msg-card,
:global(:root[data-theme="ink-dark"]) .drawer-empty-card {
  background: #2b202e;
  border-color: #78472b;
  color: #f6ead4;
}
:global(:root[data-theme="ink-dark"]) .guest-npc-pane {
  background: #1f1722;
}
:global(:root[data-theme="ink-dark"]) .journal-section h3,
:global(:root[data-theme="ink-dark"]) .view-who {
  color: #ffd972;
}
:global(:root[data-theme="ink-dark"]) .tl-body p,
:global(:root[data-theme="ink-dark"]) .rel-views,
:global(:root[data-theme="ink-dark"]) .act-pill,
:global(:root[data-theme="ink-dark"]) .episodic-quote {
  color: #d6c2a8;
}
:global(:root[data-theme="ink-dark"]) .ep-zone,
:global(:root[data-theme="ink-dark"]) .zone-pill {
  background: #3a2a3b;
  color: #ffd972;
}

@media (max-width: 767px) {
  .npc-drawer {
    top: auto;
    left: 0;
    right: 0;
    bottom: 0;
    width: 100%;
    height: min(82dvh, 680px);
    border-radius: 16px 16px 0 0;
    border-bottom: 0;
  }
}
</style>
