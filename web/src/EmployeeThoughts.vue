<script setup vapor>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import Icon from "./Icon.vue";
import EmployeeAvatar from "./EmployeeAvatar.vue";
import MoodWeather from "./MoodWeather.vue";
import { formatBeijing } from "../../shared/time";
import {
  THOUGHT_ACTIONS,
  THOUGHT_KIND_IDS,
  THOUGHT_KINDS,
  formatThoughtAgo,
  formatThoughtDuration,
} from "../../shared/thoughts";

const props = defineProps({
  api: Function,
  employeeId: String,
  name: String,
  avatar: String,
  canManage: Boolean,
  readonly: Boolean,
  sleeping: Boolean,
  working: Boolean,
  revision: Number,
});
const emit = defineEmits(["chat", "action", "open-task", "error", "notice"]);

const state = ref({
  thoughts: [],
  autoEnabled: true,
  active: false,
  lastVisitedAt: 0,
  activeUntil: 0,
  nextDueAt: 0,
  intervalMs: 30 * 60_000,
  activeWindowMs: 2 * 60 * 60_000,
  dailyAutoCount: 0,
  dailyAutoLimit: 12,
  maxThoughts: 6,
  atLimit: false,
  generating: false,
  needsInteraction: false,
  moodWeather: "",
  hasModel: true,
});

const loading = ref(false);
const poking = ref(false);
const toggling = ref(false);
const deletingId = ref("");
const clearing = ref(false);
const selectedId = ref("");
const filter = ref("all");
const nowTick = ref(Date.now());

let disposed = false;
let loadReq = 0;
let clockTimer;

const thoughts = computed(() => state.value.thoughts || []);
const activeThought = computed(() => {
  if (!thoughts.value.length) return null;
  return thoughts.value.find((item) => item.id === selectedId.value) || thoughts.value[0];
});

const floatingBubbles = computed(() => {
  const focusId = activeThought.value?.id;
  return thoughts.value.filter((item) => item.id !== focusId).slice(0, 4);
});

const filteredThoughts = computed(() => {
  if (filter.value === "all") return thoughts.value;
  return thoughts.value.filter((item) => item.kind === filter.value);
});

const kindCounts = computed(() => {
  const counts = { all: thoughts.value.length };
  for (const kind of THOUGHT_KIND_IDS) counts[kind] = 0;
  for (const item of thoughts.value) {
    if (counts[item.kind] !== undefined) counts[item.kind]++;
  }
  return counts;
});

const busy = computed(() => poking.value || state.value.generating);
const isSleeping = computed(() => Boolean(props.sleeping || state.value.sleeping));
const maxThoughts = computed(() => Math.max(1, Number(state.value.maxThoughts) || 6));
const atLimit = computed(() => Boolean(state.value.atLimit) || thoughts.value.length >= maxThoughts.value);
const intervalMinutes = computed(() => Math.max(1, Math.round((state.value.intervalMs || 1800000) / 60_000)));
const windowHours = computed(() => {
  const h = (state.value.activeWindowMs || 7200000) / 3_600_000;
  return Number.isInteger(h) ? String(h) : h.toFixed(1);
});

const statusLine = computed(() => {
  const now = nowTick.value;
  if (isSleeping.value) return "睡眠模式已开启，思绪不会自动或手动生成（请前往「设置」关闭睡眠模式）";
  if (!state.value.hasModel) return "尚未配置可用模型，配置后即可自动冒出思绪";
  if (atLimit.value) {
    return `已有 ${thoughts.value.length} 条待处理思绪（已达上限 ${maxThoughts.value} 条），处理或吹散后再生成新念头`;
  }
  if (!state.value.autoEnabled) return "定时思绪已关闭（省 Token），随时可手动戳一下";
  if (state.value.needsInteraction) return "待首次互动后自动开启 · 可先手动戳一下或聊一句";
  if (!state.value.active) return `休眠省 Token 中 · 访问即自动唤醒`;
  const nextRem = state.value.nextDueAt > now ? formatThoughtDuration(state.value.nextDueAt - now) : "即将";
  const sleepRem = state.value.activeUntil > now ? formatThoughtDuration(state.value.activeUntil - now) : "";
  if (state.value.dailyAutoCount >= state.value.dailyAutoLimit) {
    return `今日自动思绪已达上限（${state.value.dailyAutoLimit} 条），明天继续`;
  }
  return `活跃思绪中 · 约 ${nextRem} 后浮现新念头${sleepRem ? ` · 无人访问 ${sleepRem} 后自动休眠` : ""}`;
});

function kindMeta(kind) {
  return THOUGHT_KINDS[kind] || THOUGHT_KINDS.daydream;
}

function actionMeta(item) {
  const target = item?.actionTarget;
  if (!target || target === "chat") return null;
  const meta = THOUGHT_ACTIONS[target];
  if (!meta) return null;
  return {
    target,
    icon: meta.icon,
    label: item.actionLabel || meta.label,
  };
}

function chatButtonLabel(item) {
  if (item?.actionTarget === "chat" && item.actionLabel) return item.actionLabel;
  if (kindMeta(item?.kind).useful && item?.promptHint) return "按这个聊聊";
  return "顺着聊两句";
}

function previewText(text, maxChars = 28) {
  const chars = [...String(text || "")];
  return chars.length > maxChars ? chars.slice(0, maxChars).join("") + "…" : chars.join("");
}

function selectThought(item) {
  selectedId.value = item.id;
}

async function fetchThoughts({ passive = false, silent = false } = {}) {
  if (!props.employeeId) return;
  const req = ++loadReq;
  if (!silent) loading.value = true;
  try {
    const isVisit = !passive && (typeof document === "undefined" || document.visibilityState === "visible");
    const query = isVisit ? "?visit=1" : "?passive=1&seed=0";
    const data = await props.api(`/employees/${encodeURIComponent(props.employeeId)}/thoughts${query}`);
    if (disposed || req !== loadReq) return;
    if (data) {
      const prevTop = state.value.thoughts?.[0]?.id;
      state.value = { ...state.value, ...data };
      const nextTop = data.thoughts?.[0]?.id;
      if (nextTop && nextTop !== prevTop && (!selectedId.value || selectedId.value === prevTop)) {
        selectedId.value = nextTop;
      } else if (selectedId.value && !data.thoughts?.some((t) => t.id === selectedId.value)) {
        selectedId.value = nextTop || "";
      }
    }
  } catch (e) {
    if (!disposed && req === loadReq && !e?.network) emit("error", e.message);
  } finally {
    if (!disposed && req === loadReq) loading.value = false;
  }
}

async function pokeThought(hint = "") {
  if (poking.value || props.readonly || !props.employeeId || atLimit.value || isSleeping.value) return;
  poking.value = true;
  try {
    const result = await props.api(
      `/employees/${encodeURIComponent(props.employeeId)}/thoughts/generate`,
      "POST",
      hint ? { hint } : {},
    );
    if (disposed) return;
    if (result?.view) state.value = { ...state.value, ...result.view };
    if (result?.thought?.id) selectedId.value = result.thought.id;
  } catch (e) {
    if (!disposed && !e?.network) emit("error", e.message);
  } finally {
    if (!disposed) poking.value = false;
  }
}

async function toggleAuto() {
  if (toggling.value || !props.canManage || props.readonly || !props.employeeId) return;
  toggling.value = true;
  const next = !state.value.autoEnabled;
  try {
    const data = await props.api(
      `/employees/${encodeURIComponent(props.employeeId)}/thoughts/settings`,
      "POST",
      { autoEnabled: next },
    );
    if (disposed) return;
    if (data) state.value = { ...state.value, ...data };
    emit("notice", next ? "已开启定时思绪（仅近期访问时生效）" : "已关闭定时思绪（仅手动触发）");
  } catch (e) {
    if (!disposed && !e?.network) emit("error", e.message);
  } finally {
    if (!disposed) toggling.value = false;
  }
}

async function removeThought(item) {
  if (deletingId.value || clearing.value || !props.canManage || props.readonly || !props.employeeId || !item?.id) return;
  deletingId.value = item.id;
  try {
    const data = await props.api(
      `/employees/${encodeURIComponent(props.employeeId)}/thoughts/${encodeURIComponent(item.id)}/delete`,
      "POST",
      {},
    );
    if (disposed) return;
    if (data) {
      state.value = { ...state.value, ...data };
      if (selectedId.value === item.id) selectedId.value = data.thoughts?.[0]?.id || "";
    }
  } catch (e) {
    if (!disposed && !e?.network) emit("error", e.message);
  } finally {
    if (!disposed) deletingId.value = "";
  }
}

async function clearAllThoughts() {
  if (clearing.value || deletingId.value || !props.canManage || props.readonly || !props.employeeId || !thoughts.value.length) return;
  clearing.value = true;
  try {
    const data = await props.api(`/employees/${encodeURIComponent(props.employeeId)}/thoughts/clear`, "POST", {});
    if (disposed) return;
    if (data) state.value = { ...state.value, ...data };
    selectedId.value = "";
    emit("notice", "已吹散全部待处理思绪");
  } catch (e) {
    if (!disposed && !e?.network) emit("error", e.message);
  } finally {
    if (!disposed) clearing.value = false;
  }
}

watch(
  () => props.employeeId,
  () => {
    selectedId.value = "";
    filter.value = "all";
    void fetchThoughts({ passive: false, silent: false });
  },
  { immediate: true },
);

watch(
  () => props.revision,
  (rev, prev) => {
    if (rev !== prev && props.employeeId) void fetchThoughts({ passive: true, silent: true });
  },
);

onMounted(() => {
  clockTimer = setInterval(() => { nowTick.value = Date.now(); }, 30_000);
});
onBeforeUnmount(() => {
  disposed = true;
  clearInterval(clockTimer);
});
</script>

<template>
  <div class="page-scroll thoughts-page">
    <div class="thoughts-inner">
      <header class="thoughts-head">
        <div class="thoughts-title">
          <h3>思绪 <small>{{ thoughts.length }} / {{ maxThoughts }} 条待处理</small></h3>
          <p class="status-line">
            <span :class="['dot', !isSleeping && state.active && state.autoEnabled && state.hasModel && !atLimit ? 'ok pulse' : '']" aria-hidden="true"></span>
            <span>{{ statusLine }}</span>
          </p>
        </div>
        <div class="thoughts-actions">
          <button
            v-if="canManage && !readonly"
            type="button"
            class="ghost sm auto-toggle"
            :aria-pressed="state.autoEnabled"
            :disabled="toggling"
            @click="toggleAuto"
          >
            <span class="switch-track" :class="{ on: state.autoEnabled }" aria-hidden="true"><span class="switch-thumb"></span></span>
            <span>定时思绪</span>
          </button>
          <button
            v-if="!readonly"
            type="button"
            class="primary sm"
            :disabled="busy || !state.hasModel || atLimit || isSleeping"
            :title="isSleeping ? '热心市民正在睡眠中，暂不生成思绪' : atLimit ? `待处理思绪已达上限（${maxThoughts} 条），请先处理或吹散` : undefined"
            @click="pokeThought()"
          >
            <span v-if="busy" class="spinner light"></span>
            <Icon v-else name="thought" :size="14" />
            <span>{{ isSleeping ? "睡眠中" : busy ? "正在浮现…" : atLimit ? "思绪已满" : "戳一下想想" }}</span>
          </button>
        </div>
      </header>

      <section class="dream-stage" :class="{ sleepy: isSleeping || !state.active || !state.autoEnabled || atLimit }" aria-label="美梦气泡舞台">
        <div class="dream-backdrop" aria-hidden="true">
          <span class="glow glow-a"></span>
          <span class="glow glow-b"></span>
          <span class="star star-1">✦</span>
          <span class="star star-2">✧</span>
          <span class="star star-3">·</span>
        </div>

        <div v-if="floatingBubbles.length" class="floating-orbit" aria-label="飘浮的其它念头">
          <button
            v-for="(item, idx) in floatingBubbles"
            :key="item.id"
            type="button"
            :class="['mini-dream', 'slot-' + idx, 'tone-' + kindMeta(item.kind).tone]"
            :title="item.text"
            @click="selectThought(item)"
          >
            <span class="mini-kind">{{ kindMeta(item.kind).shortLabel }}</span>
            <span class="mini-text">{{ previewText(item.text, 22) }}</span>
          </button>
        </div>

        <div class="dream-focus">
          <div class="dream-avatar-wrap">
            <div class="dream-avatar-ring">
              <span class="dream-avatar">
                <EmployeeAvatar :employee-id="employeeId" :name="name" :avatar="avatar" :animate="working || busy" />
              </span>
              <MoodWeather v-if="activeThought?.weather || state.moodWeather" :weather="activeThought?.weather || state.moodWeather" class="dream-weather" />
            </div>
            <div class="dream-name-plate">
              <strong>{{ name || "热心市民" }}</strong>
              <span>{{ busy ? "思绪飘过来中…" : activeThought ? kindMeta(activeThought.kind).description : "正在放空发呆" }}</span>
            </div>
          </div>

          <div class="dream-trail" aria-hidden="true">
            <span class="trail-dot d1"></span>
            <span class="trail-dot d2"></span>
            <span class="trail-dot d3"></span>
          </div>

          <article
            class="dream-bubble"
            :class="activeThought ? 'tone-' + kindMeta(activeThought.kind).tone : 'tone-dream'"
            aria-live="polite"
          >
            <div v-if="loading && !activeThought" class="dream-loading">
              <span class="cloud-dots" aria-hidden="true"><i></i><i></i><i></i></span>
              <span>正在轻声听听 {{ name || "热心市民" }} 在想什么…</span>
            </div>
            <template v-else-if="activeThought">
              <div class="bubble-meta">
                <span :class="['kind-pill', 'tone-' + kindMeta(activeThought.kind).tone]">{{ kindMeta(activeThought.kind).label }}</span>
                <span class="bubble-time" :title="formatBeijing(activeThought.createdAt)">{{ formatThoughtAgo(activeThought.createdAt, nowTick) }}</span>
                <span v-if="activeThought.source === 'manual'" class="bubble-source">被戳出来的</span>
              </div>
              <p class="bubble-text">{{ activeThought.text }}</p>
              <div class="bubble-actions">
                <button
                  v-if="actionMeta(activeThought)"
                  type="button"
                  class="bubble-action-btn"
                  @click="emit('action', activeThought)"
                >
                  <Icon :name="actionMeta(activeThought).icon" :size="14" />
                  <span>{{ actionMeta(activeThought).label }}</span>
                </button>
                <button v-if="!readonly" type="button" class="bubble-chat-btn" @click="emit('chat', activeThought)">
                  <Icon name="chat" :size="14" />
                  <span>{{ chatButtonLabel(activeThought) }}</span>
                </button>
                <button
                  v-if="activeThought.taskId && actionMeta(activeThought)?.target !== 'tasks'"
                  type="button"
                  class="ghost sm"
                  @click="emit('open-task', activeThought.taskId, activeThought)"
                >
                  <Icon name="tasks" :size="14" />
                  <span>查看相关任务</span>
                </button>
                <button
                  v-if="canManage && !readonly"
                  type="button"
                  class="ghost sm icon-only"
                  :disabled="deletingId === activeThought.id"
                  title="吹散这条思绪"
                  aria-label="吹散这条思绪"
                  @click="removeThought(activeThought)"
                >
                  <Icon name="trash" :size="13" />
                </button>
              </div>
            </template>
            <div v-else class="dream-empty">
              <p v-if="busy" class="dream-loading">
                <span class="cloud-dots" aria-hidden="true"><i></i><i></i><i></i></span>
                <span>脑海里正在酝酿第一个美梦气泡…</span>
              </p>
              <template v-else>
                <p class="bubble-text empty-copy">此刻脑袋空空，还没有飘出思绪气泡。</p>
                <p class="hint">可以是惦记接下来的日程、推荐你做点什么，也可以是毫无用处的白日发呆。</p>
                <button v-if="!readonly && state.hasModel && !isSleeping" type="button" class="bubble-chat-btn" @click="pokeThought()">
                  <Icon name="thought" :size="14" />
                  <span>戳一下，看看在想啥</span>
                </button>
              </template>
            </div>
          </article>
        </div>

        <div v-if="!readonly && state.hasModel && !isSleeping" class="nudge-bar" aria-label="引导思绪方向">
          <span class="nudge-label">{{ atLimit ? `待处理思绪已满（${thoughts.length}/${maxThoughts}），处理或吹散后再生成` : "想听点什么？" }}</span>
          <template v-if="!atLimit">
            <button type="button" class="nudge-chip" :disabled="busy" @click="pokeThought()">随便飘一条</button>
            <button
              v-for="kind in THOUGHT_KIND_IDS"
              :key="kind"
              type="button"
              :class="['nudge-chip', 'tone-' + kindMeta(kind).tone]"
              :disabled="busy"
              @click="pokeThought(kind)"
            >
              {{ kindMeta(kind).label }}
            </button>
          </template>
          <button
            v-else-if="canManage"
            type="button"
            class="nudge-chip"
            :disabled="clearing"
            @click="clearAllThoughts"
          >
            {{ clearing ? "吹散中…" : "全部吹散" }}
          </button>
        </div>
      </section>

      <section class="thoughts-history">
        <div class="history-head">
          <h4>飘过的思绪</h4>
          <div class="history-tools">
            <div class="filter-pills" role="tablist" aria-label="筛选思绪类型">
              <button type="button" role="tab" :aria-selected="filter === 'all'" :class="{ on: filter === 'all' }" @click="filter = 'all'">
                全部 <span class="pill-count">{{ kindCounts.all }}</span>
              </button>
              <button
                v-for="kind in THOUGHT_KIND_IDS"
                :key="kind"
                type="button"
                role="tab"
                :aria-selected="filter === kind"
                :class="{ on: filter === kind }"
                @click="filter = kind"
              >
                {{ kindMeta(kind).shortLabel }} <span v-if="kindCounts[kind]" class="pill-count">{{ kindCounts[kind] }}</span>
              </button>
            </div>
            <button
              v-if="canManage && !readonly && thoughts.length > 1"
              type="button"
              class="ghost sm clear-all-btn"
              :disabled="clearing"
              @click="clearAllThoughts"
            >
              {{ clearing ? "吹散中…" : "全部吹散" }}
            </button>
          </div>
        </div>

        <div v-if="!filteredThoughts.length" class="empty-state history-empty">
          <Icon name="thought" :size="24" />
          <strong>{{ thoughts.length ? "这一类暂时还没有思绪" : "还没有飘过的思绪记录" }}</strong>
          <span>{{ thoughts.length ? "换个分类看看，或戳一下让 ta 往这边想想。" : "近期访问过的热心市民会隔一段时间自动浮现轻量思绪。" }}</span>
        </div>

        <ul v-else class="thought-grid">
          <li
            v-for="item in filteredThoughts"
            :key="item.id"
            :class="['thought-card', 'tone-' + kindMeta(item.kind).tone, { selected: activeThought?.id === item.id }]"
            @click="selectThought(item)"
          >
            <div class="card-top">
              <span :class="['kind-pill', 'tone-' + kindMeta(item.kind).tone]">{{ kindMeta(item.kind).label }}</span>
              <span class="card-time" :title="formatBeijing(item.createdAt)">{{ formatThoughtAgo(item.createdAt, nowTick) }}</span>
              <MoodWeather v-if="item.weather" :weather="item.weather" class="card-weather" />
            </div>
            <p class="card-text">{{ item.text }}</p>
            <div class="card-foot" @click.stop>
              <button v-if="actionMeta(item)" type="button" class="link sm" @click="emit('action', item)">{{ actionMeta(item).label }}</button>
              <button v-if="!readonly" type="button" class="link sm" @click="emit('chat', item)">顺着聊</button>
              <button v-if="item.taskId && actionMeta(item)?.target !== 'tasks'" type="button" class="link sm" @click="emit('open-task', item.taskId, item)">看任务</button>
              <button
                v-if="canManage && !readonly"
                type="button"
                class="ghost sm card-remove"
                :disabled="deletingId === item.id"
                @click="removeThought(item)"
              >
                吹散
              </button>
            </div>
          </li>
        </ul>

        <p class="token-note">
          省 Token 机制：仅近期访问过的热心市民会每 {{ intervalMinutes }} 分钟通过轻量模型自动浮现一条不重复的新思绪（每日上限 {{ state.dailyAutoLimit }} 条）；最多积攒 {{ maxThoughts }} 条待处理思绪，未处理或吹散前将暂停新生成；超过 {{ windowHours }} 小时未访问将自动休眠，不消耗任何 Token。
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.thoughts-page {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 20px 24px 32px;
}
.thoughts-inner {
  display: grid;
  gap: 20px;
  max-width: 960px;
  margin: 0 auto;
}
.thoughts-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.thoughts-title {
  display: grid;
  gap: 4px;
}
.thoughts-title h3 {
  font-size: 16px;
}
.thoughts-title h3 small {
  margin-left: 6px;
  color: var(--muted);
  font-size: 12px;
  font-weight: 400;
}
.status-line {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--text-2);
  font-size: 12px;
}
.thoughts-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.auto-toggle {
  gap: 7px;
  color: var(--text-2);
}
.switch-track {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 28px;
  height: 16px;
  padding: 2px;
  border-radius: 999px;
  background: var(--border-strong);
  transition: background 0.16s ease;
}
.switch-track.on {
  background: var(--primary-bg, var(--accent));
}
.switch-thumb {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgb(15 23 42 / 22%);
  transition: transform 0.16s ease;
}
.switch-track.on .switch-thumb {
  transform: translateX(12px);
}
.spinner.light {
  border-color: rgb(255 255 255 / 35%);
  border-top-color: #fff;
}

/* ---------- 美梦气泡舞台 ---------- */
.dream-stage {
  position: relative;
  display: grid;
  gap: 18px;
  overflow: hidden;
  padding: 24px 24px 18px;
  border: 1px solid var(--dream-stage-border, #dfe7fb);
  border-radius: 22px;
  background: var(
    --dream-stage-bg,
    radial-gradient(circle at 14% 18%, rgb(255 255 255 / 92%) 0%, transparent 45%),
    radial-gradient(circle at 86% 14%, rgb(232 238 255 / 85%) 0%, transparent 46%),
    radial-gradient(circle at 72% 88%, rgb(254 242 248 / 72%) 0%, transparent 50%),
    linear-gradient(155deg, #f4f7ff 0%, #f8f5ff 52%, #fdf9f4 100%)
  );
  box-shadow: var(--dream-stage-shadow, 0 8px 28px rgb(40 96 225 / 6%), inset 0 1px 0 rgb(255 255 255 / 90%));
}
.dream-stage.sleepy {
  border-color: var(--border);
  background: var(
    --dream-stage-sleepy-bg,
    radial-gradient(circle at 18% 20%, rgb(255 255 255 / 88%) 0%, transparent 45%),
    linear-gradient(155deg, #f4f6fa 0%, #f7f7fb 100%)
  );
}
.dream-backdrop {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.glow {
  position: absolute;
  border-radius: 50%;
  opacity: 0.72;
}
.glow-a {
  top: -56px;
  right: 8%;
  width: 240px;
  height: 170px;
  background: radial-gradient(ellipse at center, var(--dream-glow-a, #dbe8ff) 0%, transparent 70%);
}
.glow-b {
  bottom: -64px;
  left: 12%;
  width: 270px;
  height: 160px;
  background: radial-gradient(ellipse at center, var(--dream-glow-b, #f5defa) 0%, transparent 70%);
}
.star {
  position: absolute;
  color: var(--dream-star, #9bb4f0);
  font-size: 13px;
  opacity: 0.65;
  animation: twinkle 4.5s ease-in-out infinite;
}
.star-1 { top: 18px; right: 26px; }
.star-2 { top: 44px; left: 26px; font-size: 11px; animation-delay: 1.6s; }
.star-3 { bottom: 64px; right: 56px; font-size: 18px; animation-delay: 0.8s; }

/* 周围飘浮的小美梦气泡 */
.floating-orbit {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  justify-content: flex-end;
}
.mini-dream {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 230px;
  min-height: 30px;
  padding: 5px 12px;
  border: 1px solid var(--dream-mini-border, rgb(255 255 255 / 92%));
  border-radius: 999px;
  background: var(--dream-mini-bg, rgb(255 255 255 / 92%));
  color: var(--text-2);
  font-size: 12px;
  font-weight: 400;
  box-shadow: 0 4px 14px rgb(30 41 59 / 6%);
  animation: dream-float 5.6s ease-in-out infinite;
}
.mini-dream:hover:not(:disabled) {
  background: var(--dream-mini-hover-bg, #fff);
  color: var(--text);
  border-color: color-mix(in srgb, var(--accent) 42%, var(--border));
  transform: translateY(-2px);
}
.mini-dream.slot-1 { animation-delay: 0.9s; }
.mini-dream.slot-2 { animation-delay: 1.8s; }
.mini-dream.slot-3 { animation-delay: 2.7s; }
.mini-kind {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 10px;
  font-weight: 600;
}
.mini-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 主角色 + 气泡尾点 + 主美梦气泡 */
.dream-focus {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr);
  align-items: end;
  gap: 12px;
  padding: 4px 4px 6px;
}
.dream-avatar-wrap {
  display: grid;
  justify-items: center;
  gap: 8px;
  width: 108px;
}
.dream-avatar-ring {
  position: relative;
  display: grid;
  place-items: center;
  width: 72px;
  height: 72px;
  padding: 4px;
  border-radius: 22px;
  background: var(--dream-ring-bg, rgb(255 255 255 / 92%));
  box-shadow: var(--dream-ring-shadow, 0 8px 22px rgb(40 96 225 / 12%));
}
.dream-avatar {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  overflow: hidden;
  border-radius: 18px;
  background: var(--accent-soft);
}
.dream-weather {
  position: absolute;
  right: -4px;
  bottom: -4px;
  width: 24px !important;
  height: 24px !important;
}
.dream-name-plate {
  display: grid;
  justify-items: center;
  gap: 2px;
  text-align: center;
}
.dream-name-plate strong {
  max-width: 108px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
}
.dream-name-plate span {
  color: var(--muted);
  font-size: 11px;
  line-height: 1.35;
}

/* 经典美梦气泡串联小云点 */
.dream-trail {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 7px;
  padding-bottom: 34px;
  width: 34px;
}
.trail-dot {
  display: block;
  border-radius: 50%;
  background: var(--dream-dot-bg, rgb(255 255 255 / 94%));
  border: 1.5px solid var(--dream-dot-border, rgb(209 222 252 / 85%));
  box-shadow: 0 3px 10px rgb(40 96 225 / 10%);
  animation: dream-bob 4.2s ease-in-out infinite;
}
.trail-dot.d3 { width: 16px; height: 16px; align-self: flex-end; animation-delay: 0.4s; }
.trail-dot.d2 { width: 11px; height: 11px; align-self: center; animation-delay: 0.2s; }
.trail-dot.d1 { width: 7px; height: 7px; align-self: flex-start; }

/* 主美梦气泡本体 */
.dream-bubble {
  position: relative;
  display: grid;
  gap: 12px;
  padding: 20px 22px 18px;
  border: 1.5px solid var(--dream-bubble-border, rgb(255 255 255 / 96%));
  border-radius: 28px 28px 28px 18px;
  background: var(--dream-bubble-bg, rgb(255 255 255 / 96%));
  box-shadow: var(
    --dream-bubble-shadow,
    0 14px 36px rgb(40 96 225 / 10%),
    0 2px 8px rgb(15 23 42 / 5%),
    inset 0 2px 0 rgb(255 255 255 / 95%)
  );
  animation: dream-float 6.8s ease-in-out infinite;
}
.dream-bubble.tone-info { border-color: var(--dream-tone-info-border, #d6e4ff); }
.dream-bubble.tone-ok { border-color: var(--dream-tone-ok-border, #cdeed9); }
.dream-bubble.tone-warm { border-color: var(--dream-tone-warm-border, #fae1b8); }
.dream-bubble.tone-accent { border-color: var(--dream-tone-accent-border, #e2d8fe); }
.dream-bubble.tone-dream { border-color: var(--dream-tone-dream-border, #f3d6f0); }

.bubble-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.kind-pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
}
.kind-pill.tone-info { background: var(--dream-pill-info-bg, #e8f0ff); color: var(--dream-pill-info-fg, #1d4ed8); }
.kind-pill.tone-ok { background: var(--dream-pill-ok-bg, #e5f7ed); color: var(--dream-pill-ok-fg, #15803d); }
.kind-pill.tone-warm { background: var(--dream-pill-warm-bg, #fff3de); color: var(--dream-pill-warm-fg, #b45309); }
.kind-pill.tone-accent { background: var(--dream-pill-accent-bg, #f1ebff); color: var(--dream-pill-accent-fg, #6d28d9); }
.kind-pill.tone-dream { background: var(--dream-pill-dream-bg, #fcebf8); color: var(--dream-pill-dream-fg, #a21caf); }

.bubble-time, .bubble-source {
  color: var(--muted);
  font-size: 11px;
}
.bubble-source {
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--surface-2);
}
.bubble-text {
  color: var(--text);
  font-size: 16px;
  line-height: 1.75;
  letter-spacing: 0.01em;
  white-space: pre-wrap;
  word-break: break-word;
}
.empty-copy {
  color: var(--text-2);
  font-size: 15px;
}
.bubble-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 2px;
}
.bubble-action-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 0 13px;
  border: 1px solid var(--primary-border, var(--accent));
  border-radius: 999px;
  background: var(--primary-bg, var(--accent));
  color: #fff;
  box-shadow: var(--primary-shadow, none);
  font-size: 12px;
  font-weight: 600;
}
.bubble-action-btn:hover:not(:disabled) {
  background: var(--primary-hover-bg, var(--accent-hover));
  border-color: var(--primary-border, var(--accent-hover));
}
.bubble-chat-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 30px;
  padding: 0 12px;
  border: 1px solid var(--dream-chat-btn-border, #cbd9fb);
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent-text);
  font-size: 12px;
  font-weight: 600;
}
.bubble-chat-btn:hover:not(:disabled) {
  background: var(--dream-chat-btn-hover, #dce7ff);
  border-color: color-mix(in srgb, var(--accent) 55%, transparent);
}
.icon-only {
  margin-left: auto;
  color: var(--muted);
}
.dream-loading {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 60px;
  color: var(--text-2);
  font-size: 13px;
}
.dream-empty {
  display: grid;
  justify-items: start;
  gap: 8px;
}
.cloud-dots {
  display: inline-flex;
  gap: 5px;
}
.cloud-dots i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--accent);
  opacity: 0.4;
  animation: dot-wave 1.2s ease-in-out infinite;
}
.cloud-dots i:nth-child(2) { animation-delay: 0.2s; }
.cloud-dots i:nth-child(3) { animation-delay: 0.4s; }

/* 轻引导按钮行 */
.nudge-bar {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  padding-top: 6px;
  border-top: 1px dashed var(--dream-nudge-border, rgb(180 196 232 / 45%));
}
.nudge-label {
  margin-right: 4px;
  color: var(--muted);
  font-size: 12px;
}
.nudge-chip {
  min-height: 26px;
  padding: 0 10px;
  border: 1px solid var(--dream-chip-border, rgb(206 216 238 / 85%));
  border-radius: 999px;
  background: var(--dream-chip-bg, rgb(255 255 255 / 78%));
  color: var(--text-2);
  font-size: 12px;
  font-weight: 500;
}
.nudge-chip:hover:not(:disabled) {
  background: var(--dream-chip-hover-bg, #fff);
  border-color: var(--accent);
  color: var(--accent-text);
}

/* ---------- 飘过的思绪历史 ---------- */
.thoughts-history {
  display: grid;
  gap: 12px;
}
.history-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.history-head h4 {
  font-size: 14px;
}
.history-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.clear-all-btn {
  color: var(--muted);
}
.clear-all-btn:hover:not(:disabled) {
  color: var(--danger);
}
.filter-pills {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.filter-pills button {
  min-height: 26px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: 999px;
  background: transparent;
  color: var(--text-2);
  font-size: 12px;
}
.filter-pills button:hover:not(:disabled) {
  background: var(--surface-3);
}
.filter-pills button.on {
  border-color: var(--border-strong);
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--sh-xs);
}
.pill-count {
  color: var(--muted);
  font-size: 11px;
}

.thought-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.thought-card {
  display: grid;
  align-content: space-between;
  gap: 10px;
  padding: 14px 15px;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  cursor: pointer;
  transition: border-color 0.14s ease, box-shadow 0.14s ease, transform 0.14s ease;
}
.thought-card:hover {
  border-color: color-mix(in srgb, var(--accent) 42%, var(--border));
  box-shadow: var(--sh-sm);
  transform: translateY(-1px);
}
.thought-card.selected {
  border-color: var(--accent);
  background: var(--dream-card-selected-bg, var(--accent-softer));
  box-shadow: 0 0 0 2px var(--accent-ring);
}
.card-top {
  display: flex;
  align-items: center;
  gap: 6px;
}
.card-time {
  color: var(--muted);
  font-size: 11px;
}
.card-weather {
  margin-left: auto;
}
.card-text {
  color: var(--text);
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
}
.card-foot {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-top: 2px;
}
.card-remove {
  margin-left: auto;
  color: var(--muted);
}
.card-remove:hover:not(:disabled) {
  color: var(--danger);
}
.history-empty {
  padding: 28px 16px;
}
.token-note {
  padding: 10px 12px;
  border-radius: var(--r-md);
  background: var(--surface-2);
  color: var(--muted);
  font-size: 12px;
  line-height: 1.6;
}

@keyframes dream-float {
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-4px); }
}
@keyframes dream-bob {
  0%, 100% { transform: translateY(0px) scale(1); }
  50% { transform: translateY(-3px) scale(1.04); }
}
@keyframes twinkle {
  0%, 100% { opacity: 0.3; transform: scale(0.95); }
  50% { opacity: 0.78; transform: scale(1.1); }
}
@keyframes dot-wave {
  0%, 80%, 100% { opacity: 0.3; transform: translateY(0); }
  40% { opacity: 1; transform: translateY(-3px); }
}

@media (prefers-reduced-motion: reduce) {
  .dream-bubble, .mini-dream, .trail-dot, .star, .cloud-dots i {
    animation: none !important;
  }
}

@media (max-width: 767px) {
  .thoughts-page {
    padding: 12px 12px 24px;
  }
  .dream-stage {
    padding: 16px 14px 14px;
    border-radius: 18px;
  }
  .floating-orbit {
    justify-content: flex-start;
  }
  .dream-focus {
    grid-template-columns: 1fr;
    justify-items: center;
    gap: 8px;
  }
  .dream-avatar-wrap {
    order: 3;
    width: auto;
  }
  .dream-trail {
    order: 2;
    flex-direction: column-reverse;
    padding-bottom: 0;
    gap: 5px;
  }
  .trail-dot.d3, .trail-dot.d2, .trail-dot.d1 {
    align-self: center;
  }
  .dream-bubble {
    order: 1;
    width: 100%;
    padding: 16px;
    border-radius: 22px;
  }
  .bubble-text {
    font-size: 15px;
  }
}
</style>
