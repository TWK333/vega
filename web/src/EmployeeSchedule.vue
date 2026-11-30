<script setup vapor>
import { computed, onBeforeUnmount, ref, watch } from "vue";
import Icon from "./Icon.vue";
import { taskLabel, taskTone } from "./task-status";
import {
  CALENDAR_WEEKDAYS,
  WEEKDAY_FULL,
  beijingDateKey,
  beijingTimeKey,
  beijingWeekdayOfDate,
  buildMonthGrid,
  formatRepeatLabel,
  pad2,
  parseDateKey,
  shiftDateKey,
  shiftMonth,
} from "../../shared/schedule-calendar";

const DAY_BATCH_SIZE = 20;

const props = defineProps({
  api: Function,
  employeeId: String,
  canManage: Boolean,
  revision: Number,
});
const emit = defineEmits(["open-task", "inspect", "changed", "error", "notice"]);

const todayKey = ref(beijingDateKey(Date.now()));
const initialParsed = parseDateKey(todayKey.value) || { year: 2026, month: 1, day: 1 };
const viewYear = ref(initialParsed.year);
const viewMonth = ref(initialParsed.month);
const selectedDate = ref(todayKey.value);

const summary = ref({
  from: "",
  to: "",
  days: {},
  stats: { active: 0, paused: 0, repeating: 0, total: 0 },
  upcoming: [],
});
const summaryLoading = ref(false);

// 增量渲染缓存：仅在切换到对应日期时按需请求并渲染该日数据，不预渲染整月各日详情。
const dayCache = new Map();
const activeItems = ref([]);
const dayLoading = ref(false);
const dayError = ref("");
const renderedLimit = ref(DAY_BATCH_SIZE);

const formOpen = ref(false);
const editingTaskId = ref("");
const saving = ref(false);
const busyTaskId = ref("");
const formError = ref("");
const form = ref({
  title: "",
  text: "",
  date: todayKey.value,
  time: "09:00",
  repeatKind: "once",
  weekday: 1,
  intervalValue: 30,
  intervalUnit: "minutes",
  enabled: true,
});

let disposed = false;
let summaryReq = 0;
let dayReq = 0;

const gridCells = computed(() => buildMonthGrid(viewYear.value, viewMonth.value));
const monthLabel = computed(() => `${viewYear.value}年${viewMonth.value}月`);
const visibleItems = computed(() => activeItems.value.slice(0, renderedLimit.value));
const remainingCount = computed(() => Math.max(0, activeItems.value.length - renderedLimit.value));

const selectedDateTitle = computed(() => {
  const p = parseDateKey(selectedDate.value);
  if (!p) return selectedDate.value;
  const wd = WEEKDAY_FULL[beijingWeekdayOfDate(selectedDate.value)] || "";
  return `${p.year}年${p.month}月${p.day}日 · ${wd}`;
});

const selectedDaySummary = computed(() => summary.value.days?.[selectedDate.value] || null);

function defaultFutureSlot(dateKey) {
  const now = Date.now();
  const today = beijingDateKey(now);
  todayKey.value = today;
  if (dateKey < today) {
    const next = now + 30 * 60_000;
    return { date: beijingDateKey(next), time: beijingTimeKey(next) };
  }
  if (dateKey === today) {
    // 默认取当前时间之后最近的 15 分钟刻度（至少晚 10 分钟）
    const candidate = Math.ceil((now + 10 * 60_000) / (15 * 60_000)) * (15 * 60_000);
    return { date: beijingDateKey(candidate), time: beijingTimeKey(candidate) };
  }
  return { date: dateKey, time: "09:00" };
}

function scheduleBase() {
  return `/employees/${encodeURIComponent(props.employeeId)}/schedules`;
}

async function fetchSummary({ silent = false } = {}) {
  if (!props.employeeId) return;
  const req = ++summaryReq;
  const cells = gridCells.value;
  const from = cells[0].dateKey;
  const to = cells[cells.length - 1].dateKey;
  if (!silent) summaryLoading.value = true;
  try {
    const data = await props.api(`${scheduleBase()}/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`);
    if (disposed || req !== summaryReq) return;
    summary.value = data || { from, to, days: {}, stats: { active: 0, paused: 0, repeating: 0, total: 0 }, upcoming: [] };
  } catch (e) {
    if (!disposed && req === summaryReq && !e?.network) emit("error", e.message);
  } finally {
    if (!disposed && req === summaryReq) summaryLoading.value = false;
  }
}

async function loadSelectedDay(dateKey, { force = false, silent = false } = {}) {
  if (!props.employeeId || !dateKey) return;
  const req = ++dayReq;
  dayError.value = "";
  renderedLimit.value = DAY_BATCH_SIZE;
  if (!force && dayCache.has(dateKey)) {
    activeItems.value = dayCache.get(dateKey);
    dayLoading.value = false;
    return;
  }
  if (!silent) {
    activeItems.value = [];
    dayLoading.value = true;
  }
  try {
    const data = await props.api(`${scheduleBase()}/day?date=${encodeURIComponent(dateKey)}`);
    if (disposed || req !== dayReq || selectedDate.value !== dateKey) return;
    const items = Array.isArray(data?.items) ? data.items : [];
    dayCache.set(dateKey, items);
    activeItems.value = items;
  } catch (e) {
    if (!disposed && req === dayReq && selectedDate.value === dateKey) {
      dayError.value = e.message || "加载当日日程失败";
    }
  } finally {
    if (!disposed && req === dayReq) dayLoading.value = false;
  }
}

function selectDate(dateKey) {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return;
  const monthChanged = parsed.year !== viewYear.value || parsed.month !== viewMonth.value;
  if (monthChanged) {
    viewYear.value = parsed.year;
    viewMonth.value = parsed.month;
  }
  selectedDate.value = dateKey;
  if (formOpen.value && !editingTaskId.value) {
    form.value.date = dateKey;
    const wd = beijingWeekdayOfDate(dateKey);
    if (wd >= 0) form.value.weekday = wd;
  }
}

function stepMonth(delta) {
  const next = shiftMonth(viewYear.value, viewMonth.value, delta);
  viewYear.value = next.year;
  viewMonth.value = next.month;
}

function stepDay(delta) {
  selectDate(shiftDateKey(selectedDate.value, delta));
}

function goToday() {
  const today = beijingDateKey(Date.now());
  todayKey.value = today;
  selectDate(today);
}

function refreshAll({ silent = false } = {}) {
  dayCache.clear();
  void fetchSummary({ silent });
  void loadSelectedDay(selectedDate.value, { force: true, silent });
}

function loadMoreItems() {
  renderedLimit.value += DAY_BATCH_SIZE;
}

function openCreateForm() {
  const slot = defaultFutureSlot(selectedDate.value);
  const wd = beijingWeekdayOfDate(slot.date);
  editingTaskId.value = "";
  formError.value = "";
  form.value = {
    title: "",
    text: "",
    date: slot.date,
    time: slot.time,
    repeatKind: "once",
    weekday: wd >= 0 ? wd : 1,
    intervalValue: 30,
    intervalUnit: "minutes",
    enabled: true,
  };
  formOpen.value = true;
}

function openEditForm(item) {
  const dueDate = item.dueAt ? beijingDateKey(item.dueAt) : selectedDate.value;
  const dueTime = item.dueAt ? beijingTimeKey(item.dueAt) : item.time || "09:00";
  const repeat = item.repeat;
  let repeatKind = "once";
  let weekday = beijingWeekdayOfDate(dueDate);
  if (weekday < 0) weekday = 1;
  let intervalValue = 30;
  let intervalUnit = "minutes";
  if (repeat?.kind === "daily") repeatKind = "daily";
  else if (repeat?.kind === "weekly") {
    repeatKind = "weekly";
    weekday = repeat.weekday;
  } else if (repeat?.kind === "interval") {
    repeatKind = "interval";
    if (repeat.everyMinutes >= 60 && repeat.everyMinutes % 60 === 0) {
      intervalValue = repeat.everyMinutes / 60;
      intervalUnit = "hours";
    } else {
      intervalValue = repeat.everyMinutes;
      intervalUnit = "minutes";
    }
  }
  editingTaskId.value = item.taskId;
  formError.value = "";
  form.value = {
    title: item.title === item.text ? "" : item.title || "",
    text: item.text || "",
    date: dueDate,
    time: repeat?.kind === "daily" || repeat?.kind === "weekly" ? repeat.time : dueTime,
    repeatKind,
    weekday,
    intervalValue,
    intervalUnit,
    enabled: !item.paused,
  };
  formOpen.value = true;
}

function closeForm() {
  formOpen.value = false;
  editingTaskId.value = "";
  formError.value = "";
}

function onFormDateChange() {
  if (form.value.repeatKind === "weekly") {
    const wd = beijingWeekdayOfDate(form.value.date);
    if (wd >= 0) form.value.weekday = wd;
  }
}

function buildRepeatPayload() {
  const kind = form.value.repeatKind;
  if (kind === "once") return null;
  if (kind === "daily") return { kind: "daily", time: form.value.time };
  if (kind === "weekly") return { kind: "weekly", weekday: Number(form.value.weekday), time: form.value.time };
  const raw = Math.round(Number(form.value.intervalValue) || 0);
  const everyMinutes = form.value.intervalUnit === "hours" ? raw * 60 : raw;
  return { kind: "interval", everyMinutes };
}

async function submitForm() {
  if (saving.value) return;
  formError.value = "";
  const text = form.value.text.trim();
  if (!text) {
    formError.value = "请输入定时会话的内容";
    return;
  }
  const payload = {
    title: form.value.title.trim(),
    text,
    date: form.value.date,
    time: form.value.time,
    repeat: buildRepeatPayload(),
    ...(editingTaskId.value ? { enabled: !!form.value.enabled } : {}),
  };
  saving.value = true;
  try {
    const result = editingTaskId.value
      ? await props.api(`${scheduleBase()}/${encodeURIComponent(editingTaskId.value)}`, "PATCH", payload)
      : await props.api(scheduleBase(), "POST", payload);
    if (disposed) return;
    const isEdit = !!editingTaskId.value;
    closeForm();
    dayCache.clear();
    const targetDate = result?.dateKey || form.value.date;
    const parsed = parseDateKey(targetDate);
    const monthChanged = !!(parsed && (parsed.year !== viewYear.value || parsed.month !== viewMonth.value));
    const dateChanged = selectedDate.value !== targetDate;
    if (monthChanged) {
      viewYear.value = parsed.year;
      viewMonth.value = parsed.month;
    }
    if (dateChanged) selectedDate.value = targetDate;
    await Promise.all([
      monthChanged ? Promise.resolve() : fetchSummary({ silent: true }),
      dateChanged ? Promise.resolve() : loadSelectedDay(targetDate, { force: true }),
    ]);
    emit("changed");
    emit("notice", isEdit ? "定时会话已更新" : "定时会话已设定");
  } catch (e) {
    if (!disposed) formError.value = e.message || "保存失败";
  } finally {
    if (!disposed) saving.value = false;
  }
}

async function toggleEnabled(item) {
  if (busyTaskId.value) return;
  busyTaskId.value = item.taskId;
  try {
    await props.api(`${scheduleBase()}/${encodeURIComponent(item.taskId)}`, "PATCH", {
      enabled: item.paused,
    });
    if (disposed) return;
    refreshAll({ silent: true });
    emit("changed");
    emit("notice", item.paused ? "定时会话已重新启用" : "定时会话已暂停");
  } catch (e) {
    if (!disposed) emit("error", e.message);
  } finally {
    if (!disposed) busyTaskId.value = "";
  }
}

async function runNow(item) {
  if (busyTaskId.value) return;
  busyTaskId.value = item.taskId;
  try {
    await props.api(`${scheduleBase()}/${encodeURIComponent(item.taskId)}/run`, "POST", {});
    if (disposed) return;
    refreshAll({ silent: true });
    emit("changed");
    emit("notice", "已触发立即执行");
  } catch (e) {
    if (!disposed) emit("error", e.message);
  } finally {
    if (!disposed) busyTaskId.value = "";
  }
}

async function removeSchedule(item) {
  if (busyTaskId.value) return;
  if (!window.confirm(`删除定时会话「${item.title}」？此操作不可撤销。`)) return;
  busyTaskId.value = item.taskId;
  try {
    await props.api(`${scheduleBase()}/${encodeURIComponent(item.taskId)}`, "DELETE");
    if (disposed) return;
    if (editingTaskId.value === item.taskId) closeForm();
    refreshAll({ silent: true });
    emit("changed");
    emit("notice", "定时会话已删除");
  } catch (e) {
    if (!disposed) emit("error", e.message);
  } finally {
    if (!disposed) busyTaskId.value = "";
  }
}

function itemStatusLabel(item) {
  if (item.kind === "projected") return "计划触发";
  if (item.paused) return "已暂停";
  if (item.status === "deferred") return "待触发";
  return taskLabel(item.status);
}

function itemStatusTone(item) {
  if (item.kind === "projected") return "neutral";
  if (item.paused) return "neutral";
  if (item.status === "deferred") return "info";
  return taskTone(item.status);
}

function itemKindLabel(item) {
  if (item.kind === "run") return "执行记录";
  if (item.kind === "projected") return "周期计划";
  return item.paused ? "已暂停" : "已设定";
}

function intervalSampleText(item) {
  if (!item.occurrenceCount || item.occurrenceCount <= 1) return "";
  const slots = item.sampleTimes || [];
  if (slots.length <= 1) return `当日预计 ${item.occurrenceCount} 次`;
  if (item.occurrenceCount > 6) {
    return `当日预计 ${item.occurrenceCount} 次 · ${slots.slice(0, 6).join("、")} … ${slots.at(-1)}`;
  }
  return `当日预计 ${item.occurrenceCount} 次 · ${slots.join("、")}`;
}

function dayMarker(dateKey) {
  return summary.value.days?.[dateKey] || null;
}

function cellAriaLabel(cell) {
  const m = dayMarker(cell.dateKey);
  const base = `${cell.year}年${cell.month}月${cell.day}日`;
  return m ? `${base}，${m.total} 项定时会话` : `${base}，无定时会话`;
}

watch(
  () => props.employeeId,
  () => { dayCache.clear(); },
);

watch(
  () => [props.employeeId, viewYear.value, viewMonth.value],
  () => { void fetchSummary(); },
  { immediate: true },
);

watch(
  () => [props.employeeId, selectedDate.value],
  ([id, dateKey]) => {
    if (id && dateKey) void loadSelectedDay(dateKey);
  },
  { immediate: true },
);

watch(
  () => props.revision,
  (next, prev) => {
    if (prev !== undefined && next !== prev) refreshAll({ silent: true });
  },
);

onBeforeUnmount(() => {
  disposed = true;
});
</script>

<template>
  <div class="schedule-layout">
    <aside class="calendar-pane" aria-label="定时会话日历">
      <div class="calendar-head">
        <div class="month-nav">
          <button type="button" class="icon sm" aria-label="上个月" title="上个月" @click="stepMonth(-1)">
            <Icon name="back" :size="15" />
          </button>
          <strong class="month-title">{{ monthLabel }}</strong>
          <button type="button" class="icon sm" aria-label="下个月" title="下个月" @click="stepMonth(1)">
            <Icon name="right" :size="15" />
          </button>
        </div>
        <button type="button" class="sm ghost" @click="goToday">今天</button>
      </div>

      <div class="calendar-weekdays" aria-hidden="true">
        <span v-for="wd in CALENDAR_WEEKDAYS" :key="wd">{{ wd }}</span>
      </div>

      <div class="calendar-grid" role="grid" :aria-label="monthLabel + ' 日历'" :aria-busy="summaryLoading">
        <button
          v-for="cell in gridCells"
          :key="cell.dateKey"
          type="button"
          class="day-cell"
          :data-date="cell.dateKey"
          :class="{
            outside: !cell.inMonth,
            today: cell.dateKey === todayKey,
            selected: cell.dateKey === selectedDate,
            'has-items': !!dayMarker(cell.dateKey),
          }"
          :aria-label="cellAriaLabel(cell)"
          :aria-pressed="cell.dateKey === selectedDate"
          :aria-current="cell.dateKey === selectedDate ? 'date' : undefined"
          @click="selectDate(cell.dateKey)"
        >
          <span class="day-num">{{ cell.day }}</span>
          <span v-if="dayMarker(cell.dateKey)" class="day-marks">
            <span v-if="dayMarker(cell.dateKey).attention" class="mark warn" title="待处理"></span>
            <span v-if="dayMarker(cell.dateKey).active" class="mark info" title="待触发 / 进行中"></span>
            <span v-if="dayMarker(cell.dateKey).executed" class="mark ok" title="已有执行记录"></span>
            <span v-if="dayMarker(cell.dateKey).paused" class="mark muted" title="已暂停"></span>
            <span v-if="dayMarker(cell.dateKey).total > 1" class="day-count">{{ dayMarker(cell.dateKey).total > 9 ? '9+' : dayMarker(cell.dateKey).total }}</span>
          </span>
        </button>
      </div>

      <div class="calendar-legend" aria-hidden="true">
        <span><i class="mark info"></i>待触发</span>
        <span><i class="mark ok"></i>已执行</span>
        <span><i class="mark warn"></i>需处理</span>
        <span><i class="mark muted"></i>已暂停</span>
      </div>

      <div class="schedule-stats">
        <div class="stat-pill"><strong>{{ summary.stats?.active || 0 }}</strong><span>生效中</span></div>
        <div class="stat-pill"><strong>{{ summary.stats?.repeating || 0 }}</strong><span>周期规则</span></div>
        <div class="stat-pill"><strong>{{ summary.stats?.paused || 0 }}</strong><span>已暂停</span></div>
      </div>

      <section v-if="summary.upcoming?.length" class="upcoming-box" aria-label="近期定时规则">
        <header class="upcoming-head">
          <h4>已设定时速览</h4>
          <span class="hint">点击跳到对应日期</span>
        </header>
        <ul class="upcoming-list">
          <li v-for="entry in summary.upcoming" :key="entry.taskId">
            <button
              type="button"
              class="upcoming-item"
              :class="{ selected: entry.dateKey === selectedDate, paused: entry.paused }"
              @click="selectDate(entry.dateKey)"
            >
              <span :class="['dot', entry.paused ? 'neutral' : 'info']" aria-hidden="true"></span>
              <span class="upcoming-main">
                <strong class="truncate">{{ entry.title }}</strong>
                <span class="upcoming-meta">
                  <span>{{ entry.dateKey }} {{ entry.time }}</span>
                  <span>{{ formatRepeatLabel(entry.repeat) }}</span>
                  <span v-if="entry.paused">已暂停</span>
                </span>
              </span>
              <Icon name="right" :size="14" />
            </button>
          </li>
        </ul>
      </section>
    </aside>

    <section class="day-pane" aria-label="当日定时会话">
      <header class="day-head">
        <div class="day-title-group">
          <div class="day-steppers">
            <button type="button" class="icon sm" aria-label="前一天" title="前一天" @click="stepDay(-1)">
              <Icon name="back" :size="14" />
            </button>
            <button type="button" class="icon sm" aria-label="后一天" title="后一天" @click="stepDay(1)">
              <Icon name="right" :size="14" />
            </button>
          </div>
          <div class="day-title-text">
            <h3>
              <span>{{ selectedDateTitle }}</span>
              <span v-if="selectedDate === todayKey" class="badge info">今天</span>
            </h3>
            <p class="hint">
              <template v-if="dayLoading">正在按需加载当日定时会话…</template>
              <template v-else-if="activeItems.length">共 {{ activeItems.length }} 项定时会话（切换日期时按需渲染）</template>
              <template v-else>当天暂无定时会话记录（北京时间）</template>
            </p>
          </div>
        </div>
        <div class="day-actions">
          <button type="button" class="sm" :disabled="dayLoading || summaryLoading" title="刷新日程" @click="refreshAll()">
            <Icon name="refresh" :size="14" />
            <span class="hide-mobile">刷新</span>
          </button>
          <button v-if="canManage" type="button" class="primary sm" @click="openCreateForm">
            <Icon name="plus" :size="14" />
            <span>设定定时会话</span>
          </button>
        </div>
      </header>

      <div class="day-scroll">
        <form v-if="formOpen && canManage" class="card schedule-form" @submit.prevent="submitForm">
          <div class="form-head">
            <h4>{{ editingTaskId ? "编辑定时会话" : "设定定时会话" }}</h4>
            <button type="button" class="icon sm" aria-label="关闭表单" @click="closeForm">
              <Icon name="close" :size="14" />
            </button>
          </div>

          <p v-if="formError" class="banner error" role="alert">{{ formError }}</p>

          <div class="form-grid two">
            <label class="span-2">
              标题（可选）
              <input v-model="form.title" maxlength="80" placeholder="例如：每日构建巡检、周报整理" />
            </label>

            <label>
              日期（北京时间）
              <input v-model="form.date" type="date" required @change="onFormDateChange" />
            </label>

            <label>
              时间（北京时间）
              <input v-model="form.time" type="time" required />
            </label>

            <label :class="{ 'span-2': form.repeatKind === 'once' || form.repeatKind === 'daily' }">
              重复方式
              <select v-model="form.repeatKind">
                <option value="once">仅一次</option>
                <option value="daily">每天</option>
                <option value="weekly">每周</option>
                <option value="interval">按间隔重复</option>
              </select>
            </label>

            <label v-if="form.repeatKind === 'weekly'">
              星期
              <select v-model.number="form.weekday">
                <option v-for="(label, idx) in WEEKDAY_FULL" :key="idx" :value="idx">{{ label }}</option>
              </select>
            </label>

            <div v-if="form.repeatKind === 'interval'" class="field">
              <label>间隔周期</label>
              <div class="interval-row">
                <input v-model.number="form.intervalValue" type="number" min="1" :max="form.intervalUnit === 'hours' ? 168 : 10080" step="1" required />
                <select v-model="form.intervalUnit" aria-label="间隔单位">
                  <option value="minutes">分钟</option>
                  <option value="hours">小时</option>
                </select>
              </div>
            </div>

            <label class="span-2">
              定时会话内容
              <textarea
                v-model="form.text"
                rows="3"
                maxlength="8000"
                required
                placeholder="到点后要让这位热心市民执行什么？例如：检查今日线上告警并整理摘要发给我。"
              ></textarea>
            </label>

            <label v-if="editingTaskId" class="check span-2">
              <input v-model="form.enabled" type="checkbox" />
              <span>启用该定时会话（取消勾选则暂停触发）</span>
            </label>
          </div>

          <div class="actions end form-footer">
            <button type="button" class="ghost sm" @click="closeForm">取消</button>
            <button type="submit" class="primary sm" :disabled="saving">
              <Icon name="check" :size="14" />
              <span>{{ saving ? "保存中…" : editingTaskId ? "保存修改" : "保存定时会话" }}</span>
            </button>
          </div>
        </form>

        <p v-if="dayError" class="banner error" role="alert">
          <span>{{ dayError }}</span>
          <button type="button" class="sm" @click="loadSelectedDay(selectedDate, { force: true })">重试</button>
        </p>

        <div v-if="dayLoading && !visibleItems.length" class="day-loading" role="status">
          <span class="spinner"></span>
          <span>正在渲染 {{ selectedDate }} 的定时会话…</span>
        </div>

        <div v-else-if="visibleItems.length" :key="selectedDate" class="agenda-list" role="list">
          <article
            v-for="item in visibleItems"
            :key="item.id"
            role="listitem"
            class="agenda-card"
            :class="[item.kind, { paused: item.paused, attention: item.status === 'waiting' || item.status === 'approval' }]"
          >
            <div class="agenda-time">
              <time>{{ item.time }}</time>
              <span class="kind-tag">{{ itemKindLabel(item) }}</span>
            </div>

            <div class="agenda-body">
              <div class="agenda-top">
                <strong class="agenda-title">{{ item.title }}</strong>
                <div class="agenda-badges">
                  <span :class="['badge', itemStatusTone(item)]">
                    <span v-if="item.status === 'running'" class="dot info pulse" aria-hidden="true"></span>
                    {{ itemStatusLabel(item) }}
                  </span>
                  <span class="pill repeat-pill">
                    <Icon :name="item.repeat ? 'repeat' : 'clock'" :size="11" />
                    {{ formatRepeatLabel(item.repeat) }}
                  </span>
                </div>
              </div>

              <p v-if="item.text && item.text !== item.title" class="agenda-text">{{ item.text }}</p>
              <p v-if="intervalSampleText(item)" class="agenda-slots">{{ intervalSampleText(item) }}</p>
              <p v-if="item.attentionText" class="agenda-attention">{{ item.attentionText }}</p>
              <p v-if="item.result" class="agenda-result">{{ item.result }}</p>

              <div class="agenda-actions">
                <button v-if="item.sessionId" type="button" class="sm" @click="emit('inspect', item.sessionId)">
                  <Icon name="chat" :size="13" />
                  <span>查看会话</span>
                </button>
                <button type="button" class="sm ghost" @click="emit('open-task', item.taskId)">
                  <Icon name="tasks" :size="13" />
                  <span>查看任务</span>
                </button>
                <template v-if="canManage && item.canEdit">
                  <button type="button" class="sm ghost" :disabled="busyTaskId === item.taskId || item.taskStatus === 'running'" @click="openEditForm(item)">
                    <Icon name="edit" :size="13" />
                    <span>编辑</span>
                  </button>
                  <button
                    v-if="item.paused || !['done', 'cancelled', 'sealed'].includes(item.taskStatus)"
                    type="button"
                    class="sm ghost"
                    :disabled="busyTaskId === item.taskId"
                    @click="toggleEnabled(item)"
                  >
                    <Icon :name="item.paused ? 'play' : 'pause'" :size="13" />
                    <span>{{ item.paused ? "启用" : "暂停" }}</span>
                  </button>
                  <button
                    v-if="item.taskStatus !== 'running' && item.taskStatus !== 'sealed'"
                    type="button"
                    class="sm ghost"
                    :disabled="busyTaskId === item.taskId"
                    @click="runNow(item)"
                  >
                    <Icon name="zap" :size="13" />
                    <span>立即执行</span>
                  </button>
                  <button
                    v-if="item.taskStatus !== 'running'"
                    type="button"
                    class="sm danger-text"
                    :disabled="busyTaskId === item.taskId"
                    @click="removeSchedule(item)"
                  >
                    <Icon name="trash" :size="13" />
                    <span>删除</span>
                  </button>
                </template>
              </div>
            </div>
          </article>

          <div v-if="remainingCount > 0" class="load-more-row">
            <button type="button" class="sm" @click="loadMoreItems">
              显示更多（还有 {{ remainingCount }} 项）
            </button>
          </div>
        </div>

        <div v-else-if="!dayError && !formOpen" class="empty-state schedule-empty">
          <Icon name="calendar" :size="30" />
          <strong>{{ selectedDate }} 暂无定时会话</strong>
          <span>可以在此直接设定一次性或周期定时会话，也可以在对话里直接说（例如「每天 9 点汇报进度」）。</span>
          <button v-if="canManage" type="button" class="primary sm" @click="openCreateForm">
            <Icon name="plus" :size="14" />
            <span>在这一天设定定时</span>
          </button>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.schedule-layout {
  display: grid;
  grid-template-columns: minmax(310px, 368px) minmax(0, 1fr);
  flex: 1;
  min-height: 0;
  min-width: 0;
  background: var(--surface);
}
.calendar-pane {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  overflow-y: auto;
  padding: 14px;
  border-right: 1px solid var(--border);
  background: var(--surface);
  scrollbar-width: thin;
}
.calendar-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.month-nav {
  display: flex;
  align-items: center;
  gap: 6px;
}
.month-title {
  min-width: 92px;
  text-align: center;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.calendar-weekdays {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  text-align: center;
  color: var(--muted);
  font-size: 11px;
  font-weight: 500;
}
.calendar-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
}
.day-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;
  gap: 3px;
  min-height: 44px;
  padding: 5px 2px 4px;
  border: 1px solid transparent;
  border-radius: var(--r-md);
  background: transparent;
  color: var(--text);
  font-weight: 400;
}
.day-cell:hover:not(:disabled) {
  background: var(--surface-2);
}
.day-cell.outside {
  color: var(--faint);
}
.day-cell.today .day-num {
  color: var(--accent);
  font-weight: 700;
}
.day-cell.selected {
  border-color: var(--accent);
  background: var(--accent-softer);
  color: var(--accent-text);
  font-weight: 600;
}
.day-cell.selected.today .day-num {
  color: var(--accent-text);
}
.day-num {
  font-size: 12.5px;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}
.day-marks {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-height: 11px;
}
.mark {
  display: inline-block;
  width: 5px;
  height: 5px;
  border-radius: 50%;
}
.mark.info { background: var(--accent); }
.mark.ok { background: var(--ok); }
.mark.warn { background: var(--warn); }
.mark.muted { background: var(--faint); }
.day-count {
  font-size: 10px;
  line-height: 1;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.calendar-legend {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 2px 0;
  color: var(--muted);
  font-size: 11px;
}
.calendar-legend span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.schedule-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
}
.stat-pill {
  display: grid;
  justify-items: center;
  gap: 2px;
  padding: 8px 6px;
  border-radius: var(--r-md);
  background: var(--surface-2);
}
.stat-pill strong {
  font-size: 15px;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}
.stat-pill span {
  color: var(--muted);
  font-size: 11px;
}
.upcoming-box {
  display: grid;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
}
.upcoming-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}
.upcoming-head h4 {
  font-size: 12.5px;
  color: var(--text-2);
}
.upcoming-list {
  display: grid;
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.upcoming-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  height: auto;
  padding: 7px 8px;
  border: 1px solid transparent;
  border-radius: var(--r-md);
  background: var(--surface-2);
  text-align: left;
  font-weight: 400;
}
.upcoming-item:hover:not(:disabled) {
  background: var(--surface-3);
}
.upcoming-item.selected {
  border-color: #cbd9fb;
  background: var(--accent-softer);
}
.upcoming-item.paused {
  opacity: 0.72;
}
.upcoming-main {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 2px;
}
.upcoming-main strong {
  font-size: 12.5px;
  font-weight: 500;
}
.upcoming-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0;
  color: var(--muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.upcoming-meta > span + span::before {
  content: "·";
  margin: 0 5px;
  color: var(--faint);
}
.upcoming-item > .icon-svg {
  color: var(--muted);
}

.day-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--bg);
}
.day-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex: none;
  padding: 12px 18px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
}
.day-title-group {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.day-steppers {
  display: inline-flex;
  gap: 2px;
}
.day-title-text {
  display: grid;
  gap: 2px;
  min-width: 0;
}
.day-title-text h3 {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 15px;
}
.day-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.day-scroll {
  display: grid;
  align-content: start;
  gap: 12px;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 18px 24px;
  scrollbar-width: thin;
}
.schedule-form {
  display: grid;
  gap: 12px;
  max-width: 780px;
  padding: 14px 16px;
  border: 1px solid var(--border-strong);
  border-radius: var(--r-lg);
  background: var(--surface);
  box-shadow: var(--sh-xs);
}
.form-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.form-head h4 {
  font-size: 14px;
}
.interval-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 92px;
  gap: 8px;
}
.form-footer {
  padding-top: 8px;
  border-top: 1px solid var(--border);
}
.day-loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 36px 16px;
  color: var(--muted);
  font-size: 13px;
}
.agenda-list {
  display: grid;
  gap: 10px;
  max-width: 820px;
}
.agenda-card {
  display: grid;
  grid-template-columns: 76px minmax(0, 1fr);
  gap: 14px;
  padding: 13px 15px;
  border: 1px solid var(--border);
  border-radius: var(--r-lg);
  background: var(--surface);
  box-shadow: var(--sh-xs);
}
.agenda-card.projected {
  border-style: dashed;
  background: var(--surface);
}
.agenda-card.paused {
  opacity: 0.78;
}
.agenda-card.attention {
  border-color: var(--warn-border);
}
.agenda-time {
  display: grid;
  align-content: start;
  justify-items: start;
  gap: 4px;
  padding-right: 10px;
  border-right: 1px solid var(--border);
}
.agenda-time time {
  font-size: 16px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--text);
  font-variant-numeric: tabular-nums;
}
.kind-tag {
  font-size: 11px;
  color: var(--muted);
}
.agenda-body {
  display: grid;
  gap: 6px;
  min-width: 0;
}
.agenda-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.agenda-title {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.agenda-badges {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.repeat-pill {
  gap: 4px;
}
.agenda-text {
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.agenda-slots {
  color: var(--accent-text);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.agenda-attention {
  padding: 6px 10px;
  border-radius: var(--r-sm);
  background: var(--warn-soft);
  color: var(--warn);
  font-size: 12px;
  line-height: 1.5;
}
.agenda-result {
  padding: 6px 10px;
  border-radius: var(--r-sm);
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 12px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.agenda-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
  margin-top: 2px;
}
.load-more-row {
  display: flex;
  justify-content: center;
  padding: 4px 0;
}
.schedule-empty {
  max-width: 520px;
  margin: 28px auto;
}
.banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 12px;
  border-radius: var(--r-md);
}
.banner.error {
  border: 1px solid var(--danger-border);
  background: var(--danger-soft);
  color: var(--danger);
}

@media (max-width: 959px) {
  .schedule-layout {
    grid-template-columns: minmax(0, 1fr);
    overflow-y: auto;
  }
  .calendar-pane {
    overflow: visible;
    border-right: 0;
    border-bottom: 1px solid var(--border);
  }
  .day-pane {
    overflow: visible;
  }
  .day-scroll {
    overflow: visible;
    padding: 12px;
  }
  .day-head {
    padding: 10px 12px;
  }
}
@media (max-width: 639px) {
  .form-grid.two {
    grid-template-columns: minmax(0, 1fr);
  }
  .agenda-card {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .agenda-time {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding-right: 0;
    padding-bottom: 6px;
    border-right: 0;
    border-bottom: 1px solid var(--border);
  }
}
</style>
