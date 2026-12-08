<script setup vapor>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import Icon from "./Icon.vue";
import {
  formatScheduleStatsSummary,
  isRunningTask,
  needsAttention,
  scheduleRunStatusLabel,
  scheduleRunStatusTone,
  shortTime,
} from "./task-status";
import { foldSilentRuns, formatRunDuration } from "./schedule-runs";

const PAGE_LIMIT = 30;
const FILTER_TABS = [
  { id: "notable", label: "重点记录" },
  { id: "all", label: "全部（含静默）" },
  { id: "delivered", label: "已交付" },
  { id: "failed", label: "异常/失败" },
];

const props = defineProps({
  api: Function,
  employeeId: String,
  templateId: String,
  stats: Object,
  activeRun: Object,
  currentId: String,
});
const emit = defineEmits(["select-run", "inspect"]);

const filter = ref("notable");
const runs = ref([]);
const liveStats = ref(null);
const loading = ref(false);
const loadingMore = ref(false);
const hasMore = ref(false);
const nextBeforeSeq = ref(null);
const error = ref("");
const expandedSilent = ref(new Set());

let reqSeq = 0;
let disposed = false;

const effectiveStats = computed(() => liveStats.value || props.stats || null);
const totalCount = computed(() => Number(effectiveStats.value?.totalRuns) || 0);
const silentCount = computed(() => Number(effectiveStats.value?.silentRuns) || 0);
const statsSummaryText = computed(() => formatScheduleStatsSummary(effectiveStats.value));

const mergedRuns = computed(() => {
  const list = runs.value || [];
  const active = props.activeRun;
  if (!active?.id || active.scheduleTemplateId !== props.templateId) return list;
  if (filter.value === "delivered" || filter.value === "failed") return list;
  if (list.some((r) => r.id === active.id)) {
    return list.map((r) => (r.id === active.id ? active : r));
  }
  return [active, ...list];
});

const foldedRows = computed(() => {
  if (filter.value !== "all") {
    return mergedRuns.value.map((run) => ({ kind: "run", key: run.id, run }));
  }
  return foldSilentRuns(mergedRuns.value);
});

const latestSilentHint = computed(() => {
  if (filter.value !== "notable" || !silentCount.value) return "";
  const stats = effectiveStats.value;
  if (!stats?.totalRuns) return "";
  if (!mergedRuns.value.length && silentCount.value > 0) {
    return `全部 ${silentCount.value} 次巡检均为静默完成（无异常变更）`;
  }
  if (stats.latestRunSilent && stats.latestRunSeq) {
    const topNotableSeq = mergedRuns.value[0]?.runSeq || 0;
    const recentSilent = Math.max(1, stats.latestRunSeq - topNotableSeq);
    return `最近 ${recentSilent} 次巡检静默完成（累计已折叠 ${silentCount.value} 次静默）`;
  }
  return `已折叠 ${silentCount.value} 次无异常静默巡检`;
});

function isSilentGroupOpen(key) {
  return expandedSilent.value.has(key);
}
function toggleSilentGroup(key) {
  const next = new Set(expandedSilent.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  expandedSilent.value = next;
}

function triggerLabel(run) {
  if (run?.scheduleTrigger === "manual") return "手动触发";
  if (run?.scheduleTrigger === "queued_catchup") return "顺延补跑";
  return "";
}

function runExcerpt(run) {
  if (!run) return "";
  if (run.status === "approval" && run.approval) return run.approval;
  if (run.status === "waiting" && run.waiting) return run.waiting;
  const text = String(run.summary || run.result || run.progress?.at?.(-1)?.text || "").replace(/\s+/g, " ").trim();
  if (text) return text.length > 140 ? text.slice(0, 139) + "…" : text;
  if (run.silent && run.status === "done") return "本次巡检无需要汇报的变更（静默结束）";
  return "";
}

function silentGroupLabel(group) {
  const seqSpan =
    group.firstSeq && group.lastSeq
      ? group.firstSeq === group.lastSeq
        ? `#${group.firstSeq}`
        : `#${group.firstSeq}–#${group.lastSeq}`
      : "";
  const timeSpan =
    group.fromAt && group.toAt
      ? group.fromAt === group.toAt
        ? shortTime(group.fromAt)
        : `${shortTime(group.fromAt)} – ${shortTime(group.toAt)}`
      : "";
  return [seqSpan, timeSpan].filter(Boolean).join(" · ");
}

async function fetchRuns({ append = false, silent = false } = {}) {
  if (!props.api || !props.employeeId || !props.templateId) return;
  const seq = ++reqSeq;
  error.value = "";
  if (append) loadingMore.value = true;
  else if (!silent) loading.value = true;
  try {
    const params = new URLSearchParams({
      limit: String(PAGE_LIMIT),
      filter: filter.value,
      stepSummaries: "1",
    });
    if (append && nextBeforeSeq.value != null) {
      params.set("beforeSeq", String(nextBeforeSeq.value));
    }
    const res = await props.api(
      `/employees/${encodeURIComponent(props.employeeId)}/schedules/${encodeURIComponent(props.templateId)}/runs?${params.toString()}`,
    );
    if (disposed || seq !== reqSeq) return;
    const incoming = Array.isArray(res?.runs) ? res.runs : [];
    if (res?.stats) liveStats.value = res.stats;
    if (append) {
      const seen = new Set(runs.value.map((r) => r.id));
      runs.value = [...runs.value, ...incoming.filter((r) => !seen.has(r.id))];
    } else {
      runs.value = incoming;
    }
    hasMore.value = Boolean(res?.hasMore);
    nextBeforeSeq.value = res?.nextBeforeSeq ?? null;
  } catch (e) {
    if (!disposed && seq === reqSeq && !e?.aborted) {
      error.value = e?.message || "加载定时执行历史失败";
    }
  } finally {
    if (!disposed && seq === reqSeq) {
      loading.value = false;
      loadingMore.value = false;
    }
  }
}

function chooseFilter(nextFilter) {
  if (filter.value === nextFilter) return;
  filter.value = nextFilter;
  expandedSilent.value = new Set();
  nextBeforeSeq.value = null;
  void fetchRuns();
}

watch(
  () => [props.employeeId, props.templateId],
  () => {
    filter.value = "notable";
    runs.value = [];
    liveStats.value = null;
    hasMore.value = false;
    nextBeforeSeq.value = null;
    expandedSilent.value = new Set();
    void fetchRuns();
  },
  { immediate: true },
);

watch(
  () => [
    props.stats?.totalRuns,
    props.stats?.latestRunId,
    props.stats?.activeRunId,
    props.stats?.activeRunStatus,
    props.stats?.deliveredRuns,
    props.stats?.failedRuns,
  ],
  (next, prev) => {
    if (!prev || next.every((val, i) => val === prev[i])) return;
    if (props.templateId && props.employeeId) void fetchRuns({ silent: true });
  },
);

onBeforeUnmount(() => {
  disposed = true;
  reqSeq++;
});
</script>

<template>
  <section class="detail-section run-history" aria-label="定时执行历史">
    <div class="run-history-head">
      <h3>
        <span>执行历史</span>
        <span class="run-stats-summary">{{ statsSummaryText }}</span>
      </h3>
      <button type="button" class="ghost sm" :disabled="loading" title="刷新执行历史" @click="fetchRuns()">
        <Icon name="refresh" :size="13" />
        <span>刷新</span>
      </button>
    </div>

    <div class="run-filter-bar" role="tablist" aria-label="筛选定时执行记录">
      <button
        v-for="tab in FILTER_TABS"
        :key="tab.id"
        type="button"
        role="tab"
        class="run-filter-chip"
        :aria-selected="filter === tab.id"
        @click="chooseFilter(tab.id)"
      >
        <span>{{ tab.label }}</span>
        <span v-if="tab.id === 'all' && totalCount" class="chip-count">{{ totalCount }}</span>
        <span v-else-if="tab.id === 'delivered' && effectiveStats?.deliveredRuns" class="chip-count">{{ effectiveStats.deliveredRuns }}</span>
        <span v-else-if="tab.id === 'failed' && effectiveStats?.failedRuns" class="chip-count err">{{ effectiveStats.failedRuns }}</span>
      </button>
    </div>

    <div v-if="latestSilentHint && filter === 'notable'" class="silent-hint-bar">
      <Icon name="eye-off" :size="13" />
      <span>{{ latestSilentHint }}</span>
      <button type="button" class="link sm" @click="chooseFilter('all')">查看含静默</button>
    </div>

    <p v-if="error" class="run-error" role="alert">
      <span>{{ error }}</span>
      <button type="button" class="sm ghost" @click="fetchRuns()">重试</button>
    </p>

    <p v-if="loading && !foldedRows.length" class="run-empty" role="status">
      <span class="spinner mini-spinner" aria-hidden="true"></span>
      <span>正在加载执行历史…</span>
    </p>

    <div v-else-if="foldedRows.length" class="run-list" role="list">
      <template v-for="entry in foldedRows" :key="entry.key">
        <div v-if="entry.kind === 'silent_group'" class="silent-group" role="listitem">
          <button
            type="button"
            class="silent-fold-btn"
            :aria-expanded="isSilentGroupOpen(entry.key)"
            @click="toggleSilentGroup(entry.key)"
          >
            <Icon :name="isSilentGroupOpen(entry.key) ? 'down' : 'right'" :size="13" />
            <Icon name="eye-off" :size="13" />
            <span class="silent-fold-title">已折叠 {{ entry.count }} 次静默巡检</span>
            <span v-if="silentGroupLabel(entry)" class="silent-fold-meta">{{ silentGroupLabel(entry) }}</span>
            <span class="silent-fold-action">{{ isSilentGroupOpen(entry.key) ? "收起" : "展开" }}</span>
          </button>
          <div v-if="isSilentGroupOpen(entry.key)" class="silent-group-items">
            <div
              v-for="sRun in entry.runs"
              :key="sRun.id"
              class="run-row silent"
              :class="{ active: sRun.id === currentId }"
            >
              <button type="button" class="run-row-main" @click="emit('select-run', sRun.id)">
                <span class="dot neutral" aria-hidden="true"></span>
                <span class="run-seq">#{{ sRun.runSeq || "?" }}</span>
                <span class="run-state neutral">{{ scheduleRunStatusLabel(sRun) }}</span>
                <span class="run-snippet">{{ runExcerpt(sRun) }}</span>
                <time class="run-time">{{ shortTime(sRun.scheduleFiredAt || sRun.createdAt) }}</time>
                <span v-if="formatRunDuration(sRun.scheduleFiredAt || sRun.createdAt, sRun.finishedAt)" class="run-dur">{{ formatRunDuration(sRun.scheduleFiredAt || sRun.createdAt, sRun.finishedAt) }}</span>
              </button>
              <button v-if="sRun.workSession" type="button" class="ghost sm run-session-btn" title="查看本次执行会话" @click="emit('inspect', sRun.workSession)">
                <Icon name="code" :size="12" />
              </button>
            </div>
          </div>
        </div>

        <div
          v-else
          class="run-row"
          :class="[
            scheduleRunStatusTone(entry.run),
            {
              active: entry.run.id === currentId,
              attention: needsAttention(entry.run.status),
              silent: entry.run.silent && entry.run.status === 'done',
            },
          ]"
          role="listitem"
        >
          <button type="button" class="run-row-main" @click="emit('select-run', entry.run.id)">
            <span
              :class="['dot', scheduleRunStatusTone(entry.run), { pulse: isRunningTask(entry.run.status) }]"
              aria-hidden="true"
            ></span>
            <span class="run-row-body">
              <span class="run-row-top">
                <span class="run-seq">#{{ entry.run.runSeq || "?" }}</span>
                <span :class="['run-state', scheduleRunStatusTone(entry.run)]">{{ scheduleRunStatusLabel(entry.run) }}</span>
                <span v-if="triggerLabel(entry.run)" class="run-trigger-tag">{{ triggerLabel(entry.run) }}</span>
                <span v-if="entry.run.deliverableFiles?.length || entry.run.preview" class="run-artifact-tag">
                  <Icon name="file" :size="11" />
                  <span>{{ (entry.run.deliverableFiles?.length || 0) + (entry.run.preview ? 1 : 0) }}</span>
                </span>
                <time class="run-time">{{ shortTime(entry.run.scheduleFiredAt || entry.run.createdAt) }}</time>
                <span v-if="formatRunDuration(entry.run.scheduleFiredAt || entry.run.createdAt, entry.run.finishedAt)" class="run-dur">{{ formatRunDuration(entry.run.scheduleFiredAt || entry.run.createdAt, entry.run.finishedAt) }}</span>
              </span>
              <span v-if="runExcerpt(entry.run)" class="run-excerpt">{{ runExcerpt(entry.run) }}</span>
            </span>
          </button>
          <div class="run-row-actions">
            <button
              v-if="entry.run.workSession"
              type="button"
              class="ghost sm run-session-btn"
              title="查看本次独立执行会话"
              @click="emit('inspect', entry.run.workSession)"
            >
              <Icon name="code" :size="13" />
              <span>记录</span>
            </button>
            <button type="button" class="ghost sm run-open-btn" title="查看本次运行完整详情与产物" @click="emit('select-run', entry.run.id)">
              <span>详情</span>
              <Icon name="right" :size="13" />
            </button>
          </div>
        </div>
      </template>
    </div>

    <p v-else class="run-empty">
      <template v-if="filter === 'notable' && silentCount > 0">
        暂无重点交付或异常记录，已有 {{ silentCount }} 次静默巡检。
      </template>
      <template v-else-if="filter === 'delivered'">还没有产生用户交付的执行记录。</template>
      <template v-else-if="filter === 'failed'">没有失败或异常的执行记录。</template>
      <template v-else>该定时规则尚未触发执行。到点后每次运行都会生成独立的执行记录。</template>
    </p>

    <div v-if="hasMore" class="run-load-more">
      <button type="button" class="sm" :disabled="loadingMore" @click="fetchRuns({ append: true })">
        {{ loadingMore ? "正在加载…" : "加载更早的执行记录" }}
      </button>
    </div>
  </section>
</template>

<style scoped>
.run-history { gap: 10px; }
.run-history-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.run-history-head h3 { margin: 0; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; color: var(--muted); font-size: 12px; font-weight: 600; }
.run-stats-summary { font-weight: 500; color: var(--text-2); font-variant-numeric: tabular-nums; }
.run-filter-bar { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.run-filter-chip { display: inline-flex; align-items: center; gap: 4px; min-height: 26px; padding: 0 9px; border: 1px solid var(--border); border-radius: 999px; background: var(--surface); color: var(--text-2); font-size: 11.5px; font-weight: 500; }
.run-filter-chip:hover:not(:disabled) { border-color: var(--border-strong); background: var(--surface-2); color: var(--text); }
.run-filter-chip[aria-selected="true"] { border-color: color-mix(in srgb, var(--accent) 32%, var(--border)); background: var(--accent-soft); color: var(--accent-text); }
.chip-count { font-size: 10.5px; opacity: .85; font-variant-numeric: tabular-nums; }
.chip-count.err { color: var(--danger); font-weight: 600; }
.silent-hint-bar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 6px 10px; border: 1px dashed var(--border); border-radius: var(--r-md); background: var(--surface-2); color: var(--muted); font-size: 12px; }
.silent-hint-bar .link { margin-left: auto; font-size: 12px; }
.run-error { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0; padding: 8px 10px; border: 1px solid var(--danger-border); border-radius: var(--r-md); background: var(--danger-soft); color: var(--danger); font-size: 12px; }
.run-empty { display: flex; align-items: center; gap: 8px; margin: 0; padding: 12px 10px; border: 1px dashed var(--border); border-radius: var(--r-md); color: var(--muted); font-size: 12px; line-height: 1.5; }
.mini-spinner { width: 13px; height: 13px; border-width: 1.5px; }
.run-list { display: grid; gap: 6px; }
.run-row { display: flex; align-items: center; gap: 6px; padding: 6px 8px; border: 1px solid var(--border); border-radius: var(--r-md); background: var(--surface); transition: border-color .12s, background .12s; }
.run-row:hover { border-color: var(--border-strong); background: var(--surface-2); }
.run-row.active { border-color: color-mix(in srgb, var(--accent) 40%, var(--border)); background: var(--accent-softer); }
.run-row.attention { border-color: var(--warn-border); background: color-mix(in srgb, var(--warn) 5%, var(--surface)); }
.run-row.danger { border-left: 3px solid var(--danger); }
.run-row.ok { border-left: 3px solid var(--ok); }
.run-row.info { border-left: 3px solid var(--accent); }
.run-row.silent { opacity: .86; background: var(--bg); }
.run-row-main { display: flex; align-items: flex-start; gap: 8px; flex: 1; min-width: 0; height: auto; padding: 2px; border: 0; background: transparent; text-align: left; white-space: normal; font-weight: 400; }
.run-row-main:hover:not(:disabled) { background: transparent; }
.run-row-main > .dot { margin-top: 6px; flex: none; }
.run-row-body { display: grid; gap: 3px; flex: 1; min-width: 0; }
.run-row-top { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11.5px; color: var(--muted); }
.run-seq { font-weight: 600; color: var(--text); font-variant-numeric: tabular-nums; }
.run-state { font-weight: 600; color: var(--text-2); }
.run-state.info { color: var(--accent-text); }
.run-state.warn { color: var(--warn); }
.run-state.ok { color: var(--ok); }
.run-state.danger { color: var(--danger); }
.run-trigger-tag { padding: 0 5px; border-radius: 4px; background: var(--surface-3); color: var(--text-2); font-size: 10.5px; }
.run-artifact-tag { display: inline-flex; align-items: center; gap: 2px; padding: 0 5px; border-radius: 999px; background: var(--accent-soft); color: var(--accent-text); font-size: 10.5px; font-variant-numeric: tabular-nums; }
.run-time { margin-left: auto; font-variant-numeric: tabular-nums; }
.run-dur { font-variant-numeric: tabular-nums; color: var(--faint); }
.run-excerpt { display: -webkit-box; overflow: hidden; color: var(--text-2); font-size: 12px; line-height: 1.45; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; }
.run-snippet { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--muted); font-size: 11.5px; }
.run-row-actions { display: flex; align-items: center; gap: 4px; flex: none; }
.run-session-btn, .run-open-btn { min-height: 26px; padding: 0 7px; font-size: 11.5px; }
.silent-group { border: 1px dashed var(--border); border-radius: var(--r-md); background: var(--surface-2); overflow: hidden; }
.silent-fold-btn { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; width: 100%; height: auto; min-height: 32px; padding: 6px 10px; border: 0; border-radius: 0; background: transparent; color: var(--muted); font-size: 12px; font-weight: 500; text-align: left; }
.silent-fold-btn:hover:not(:disabled) { background: var(--surface-3); color: var(--text-2); }
.silent-fold-title { color: var(--text-2); }
.silent-fold-meta { font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; }
.silent-fold-action { margin-left: auto; font-size: 11.5px; color: var(--accent-text); }
.silent-group-items { display: grid; gap: 4px; padding: 4px 6px 6px; border-top: 1px dashed var(--border); background: var(--bg); }
.silent-group-items .run-row { padding: 4px 6px; }
.silent-group-items .run-row-main { align-items: center; }
.silent-group-items .run-row-main > .dot { margin-top: 0; }
.run-load-more { display: flex; justify-content: center; padding-top: 4px; }
</style>
