import { beijingParts, beijingTimestamp } from "./time";

export type ScheduleRepeat =
  | { kind: "interval"; everyMinutes: number }
  | { kind: "daily"; time: string }
  | { kind: "weekly"; weekday: number; time: string };

export type ExplicitScheduleLike = {
  dueAt: number;
  repeat?: ScheduleRepeat;
  request: string;
  queuedFire?: { at: number; eventId: string };
};

export type ScheduledTaskLike = {
  id: string;
  title?: string;
  text: string;
  status: string;
  createdAt?: number;
  finishedAt?: number;
  nextCheckAt?: number;
  workSession?: string;
  computerSession?: string;
  result?: string;
  summary?: string;
  waiting?: string;
  approval?: string;
  schedule?: ExplicitScheduleLike;
};

export type ScheduleRunLike = {
  taskId: string;
  session?: string;
  scene?: string;
  at: number;
  ended?: number;
  status?: string;
  result?: string;
  wake?: { kind?: string; text?: string; at?: number };
};

export type ScheduleDayItem = {
  id: string;
  kind: "scheduled" | "projected" | "run";
  taskId: string;
  title: string;
  text: string;
  request: string;
  status: string;
  taskStatus: string;
  at: number;
  time: string;
  endedAt?: number;
  dueAt: number;
  repeat: ScheduleRepeat | null;
  sessionId?: string;
  scene?: string;
  result?: string;
  attentionText?: string;
  occurrenceCount?: number;
  sampleTimes?: string[];
  canEdit: boolean;
  paused: boolean;
};

export type ScheduleDaySummary = {
  total: number;
  planned: number;
  executed: number;
  active: number;
  attention: number;
  paused: number;
  repeating: number;
};

export type UpcomingScheduleSummary = {
  taskId: string;
  title: string;
  dueAt: number;
  dateKey: string;
  time: string;
  repeat: ScheduleRepeat | null;
  status: string;
  paused: boolean;
};

export type ScheduleRangeSummary = {
  from: string;
  to: string;
  days: Record<string, ScheduleDaySummary>;
  stats: {
    active: number;
    paused: number;
    repeating: number;
    total: number;
  };
  upcoming: UpcomingScheduleSummary[];
};

const OFFSET = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60_000;
const ENDED = new Set(["done", "failed", "cancelled", "stopped", "sealed"]);
const ATTENTION = new Set(["waiting", "approval"]);
const MAX_RANGE_DAYS = 62;

export const WEEKDAY_SHORT = ["日", "一", "二", "三", "四", "五", "六"] as const;
export const WEEKDAY_FULL = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"] as const;
export const CALENDAR_WEEKDAYS = ["一", "二", "三", "四", "五", "六", "日"] as const;

export const pad2 = (n: number) => String(n).padStart(2, "0");

export function beijingDateKey(at: number) {
  const p = beijingParts(at);
  return `${p.year}-${pad2(p.month + 1)}-${pad2(p.day)}`;
}

export function beijingTimeKey(at: number) {
  const p = beijingParts(at);
  return `${pad2(p.hour)}:${pad2(p.minute)}`;
}

export function beijingMonthKey(at: number) {
  const p = beijingParts(at);
  return `${p.year}-${pad2(p.month + 1)}`;
}

export function parseDateKey(dateKey: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const ts = beijingTimestamp(year, month - 1, day, 0, 0);
  if (!Number.isFinite(ts) || beijingDateKey(ts) !== match[0]) return null;
  return { year, month, day };
}

export function parseMonthKey(monthKey: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(String(monthKey || "").trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { year, month };
}

export function parseTimeKey(timeKey: string): { hour: number; minute: number; normalized: string } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(timeKey || "").trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59)
    return null;
  return { hour, minute, normalized: `${pad2(hour)}:${pad2(minute)}` };
}

export function beijingDayRange(dateKey: string): { start: number; end: number } | null {
  const parsed = parseDateKey(dateKey);
  if (!parsed) return null;
  const start = beijingTimestamp(parsed.year, parsed.month - 1, parsed.day, 0, 0);
  return { start, end: start + DAY_MS };
}

export function beijingWeekdayOfDate(dateKey: string) {
  const range = beijingDayRange(dateKey);
  if (!range) return -1;
  return new Date(range.start + OFFSET).getUTCDay();
}

export function shiftDateKey(dateKey: string, deltaDays: number) {
  const range = beijingDayRange(dateKey);
  if (!range) return dateKey;
  return beijingDateKey(range.start + deltaDays * DAY_MS);
}

export function shiftMonth(year: number, month: number, delta: number) {
  const total = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(total / 12);
  const nextMonth = ((total % 12) + 12) % 12 + 1;
  return { year: nextYear, month: nextMonth, key: `${nextYear}-${pad2(nextMonth)}` };
}

export type CalendarGridCell = {
  dateKey: string;
  year: number;
  month: number;
  day: number;
  inMonth: boolean;
  weekday: number;
};

/** 6-week Monday-first month grid (42 cells) in Beijing time. */
export function buildMonthGrid(year: number, month: number): CalendarGridCell[] {
  const firstStart = beijingTimestamp(year, month - 1, 1, 0, 0);
  const firstWeekday = new Date(firstStart + OFFSET).getUTCDay(); // 0=Sun..6=Sat
  const leading = (firstWeekday + 6) % 7; // 0 for Mon, 6 for Sun
  const gridStart = firstStart - leading * DAY_MS;
  const cells: CalendarGridCell[] = [];
  for (let i = 0; i < 42; i++) {
    const at = gridStart + i * DAY_MS;
    const p = beijingParts(at);
    const cellMonth = p.month + 1;
    cells.push({
      dateKey: `${p.year}-${pad2(cellMonth)}-${pad2(p.day)}`,
      year: p.year,
      month: cellMonth,
      day: p.day,
      inMonth: p.year === year && cellMonth === month,
      weekday: new Date(at + OFFSET).getUTCDay(),
    });
  }
  return cells;
}

export function formatRepeatLabel(repeat?: ScheduleRepeat | null) {
  if (!repeat) return "仅一次";
  if (repeat.kind === "daily") return `每天 ${repeat.time}`;
  if (repeat.kind === "weekly") return `每${WEEKDAY_FULL[repeat.weekday] || "周"} ${repeat.time}`;
  const mins = repeat.everyMinutes;
  if (mins >= 60 && mins % 60 === 0) return `每 ${mins / 60} 小时`;
  return `每 ${mins} 分钟`;
}

export function formatScheduleRequest(repeat: ScheduleRepeat | undefined, dueAt: number, text: string) {
  const clean = text.replace(/\s+/g, " ").trim();
  const prefix = repeat ? formatRepeatLabel(repeat) : `${beijingDateKey(dueAt)} ${beijingTimeKey(dueAt)}`;
  return `${prefix} ${clean}`.trim();
}

function taskTitleOf(task: ScheduledTaskLike) {
  const raw = String(task.title || task.text || task.schedule?.request || "").replace(/\s+/g, " ").trim();
  return [...raw].slice(0, 80).join("") || "定时会话";
}

function excerptText(value: string | undefined, max = 220) {
  const clean = String(value || "").trim();
  if (!clean) return "";
  const chars = [...clean];
  return chars.length > max ? chars.slice(0, max).join("") + "…" : clean;
}

function intervalSlotsOnDay(anchor: number, everyMinutes: number, dayStart: number, dayEnd: number) {
  const stepMs = Math.max(1, everyMinutes) * MINUTE_MS;
  if (dayEnd <= anchor) return null;
  const kStart = Math.max(0, Math.ceil((dayStart - anchor) / stepMs));
  const firstAt = anchor + kStart * stepMs;
  if (firstAt >= dayEnd) return null;
  const occurrenceCount = Math.floor((dayEnd - 1 - firstAt) / stepMs) + 1;
  const sampleTimes: string[] = [];
  const headCount = Math.min(occurrenceCount, 6);
  for (let i = 0; i < headCount; i++) {
    sampleTimes.push(beijingTimeKey(firstAt + i * stepMs));
  }
  if (occurrenceCount > headCount) {
    const lastAt = firstAt + (occurrenceCount - 1) * stepMs;
    sampleTimes.push(beijingTimeKey(lastAt));
  }
  return { firstAt, occurrenceCount, sampleTimes };
}

function occurrenceOnDate(
  repeat: ScheduleRepeat,
  dueAt: number,
  dateKey: string,
  dayStart: number,
  dayEnd: number,
): { at: number; occurrenceCount?: number; sampleTimes?: string[] } | null {
  if (repeat.kind === "interval") {
    const slots = intervalSlotsOnDay(dueAt, repeat.everyMinutes, dayStart, dayEnd);
    return slots ? { at: slots.firstAt, occurrenceCount: slots.occurrenceCount, sampleTimes: slots.sampleTimes } : null;
  }
  const time = parseTimeKey(repeat.time);
  const parsed = parseDateKey(dateKey);
  if (!time || !parsed) return null;
  if (repeat.kind === "weekly" && beijingWeekdayOfDate(dateKey) !== repeat.weekday) return null;
  const at = beijingTimestamp(parsed.year, parsed.month - 1, parsed.day, time.hour, time.minute);
  if (at < dayStart || at >= dayEnd || at < dueAt) return null;
  return { at };
}

/**
 * Project all scheduled sessions (planned, projected repeats, and historical runs)
 * that belong to a single Beijing calendar date `YYYY-MM-DD`.
 */
export function projectScheduleDay(
  tasks: ScheduledTaskLike[],
  runs: ScheduleRunLike[],
  dateKey: string,
): ScheduleDayItem[] {
  const range = beijingDayRange(dateKey);
  if (!range) return [];
  const { start: dayStart, end: dayEnd } = range;

  const scheduledTasks = (tasks || []).filter((t) => !!t.schedule);
  const taskById = new Map(scheduledTasks.map((t) => [t.id, t]));
  const allTasksById = new Map((tasks || []).map((t) => [t.id, t]));

  const dayRuns = (runs || []).filter(
    (run) =>
      Number.isFinite(run.at) &&
      run.at >= dayStart &&
      run.at < dayEnd &&
      (taskById.has(run.taskId) || run.wake?.kind === "schedule"),
  );
  const runsByTask = new Map<string, ScheduleRunLike[]>();
  for (const run of dayRuns) {
    const list = runsByTask.get(run.taskId) || [];
    list.push(run);
    runsByTask.set(run.taskId, list);
  }
  const consumedRuns = new Set<ScheduleRunLike>();
  const items: ScheduleDayItem[] = [];

  for (const task of scheduledTasks) {
    const sch = task.schedule!;
    const dueAt = Number(sch.dueAt) || 0;
    const repeat = sch.repeat || null;
    const endedTask = ENDED.has(task.status);
    const paused = task.status === "stopped";
    const active = !endedTask;
    const taskRuns = runsByTask.get(task.id) || [];
    const primarySession = task.workSession || task.computerSession;
    const attentionText = task.status === "approval" ? task.approval : task.status === "waiting" ? task.waiting : undefined;

    if (!repeat) {
      if (dueAt >= dayStart && dueAt < dayEnd) {
        const latestRun = taskRuns.at(-1);
        if (taskRuns.length === 1 && latestRun) consumedRuns.add(latestRun);
        items.push({
          id: `scheduled:${task.id}:${dueAt}`,
          kind: "scheduled",
          taskId: task.id,
          title: taskTitleOf(task),
          text: task.text || "",
          request: sch.request || task.text || "",
          status: task.status,
          taskStatus: task.status,
          at: dueAt,
          time: beijingTimeKey(dueAt),
          endedAt: latestRun?.ended || task.finishedAt || undefined,
          dueAt,
          repeat: null,
          sessionId: latestRun?.session || primarySession || undefined,
          scene: latestRun?.scene,
          result: excerptText(latestRun?.result || task.summary || task.result),
          attentionText: excerptText(attentionText, 180) || undefined,
          canEdit: task.status !== "sealed",
          paused,
        });
      }
      continue;
    }

    // Repeating schedule
    if (!active) {
      if (dueAt >= dayStart && dueAt < dayEnd && taskRuns.length === 0) {
        items.push({
          id: `scheduled:${task.id}:${dueAt}`,
          kind: "scheduled",
          taskId: task.id,
          title: taskTitleOf(task),
          text: task.text || "",
          request: sch.request || task.text || "",
          status: task.status,
          taskStatus: task.status,
          at: dueAt,
          time: beijingTimeKey(dueAt),
          endedAt: task.finishedAt || undefined,
          dueAt,
          repeat,
          sessionId: primarySession || undefined,
          result: excerptText(task.summary || task.result),
          canEdit: task.status !== "sealed",
          paused,
        });
      }
      continue;
    }

    // Active repeating schedule: exact due date or future projected date
    if (dueAt >= dayStart && dueAt < dayEnd) {
      const interval = repeat.kind === "interval" ? intervalSlotsOnDay(dueAt, repeat.everyMinutes, dayStart, dayEnd) : null;
      items.push({
        id: `scheduled:${task.id}:${dueAt}`,
        kind: "scheduled",
        taskId: task.id,
        title: taskTitleOf(task),
        text: task.text || "",
        request: sch.request || task.text || "",
        status: task.status,
        taskStatus: task.status,
        at: dueAt,
        time: beijingTimeKey(dueAt),
        dueAt,
        repeat,
        sessionId: primarySession || undefined,
        result: excerptText(task.summary || task.result),
        attentionText: excerptText(attentionText, 180) || undefined,
        occurrenceCount: interval?.occurrenceCount,
        sampleTimes: interval?.sampleTimes,
        canEdit: true,
        paused: false,
      });
    } else if (dayStart >= dueAt) {
      const projected = occurrenceOnDate(repeat, dueAt, dateKey, dayStart, dayEnd);
      if (projected) {
        items.push({
          id: `projected:${task.id}:${dateKey}:${projected.at}`,
          kind: "projected",
          taskId: task.id,
          title: taskTitleOf(task),
          text: task.text || "",
          request: sch.request || task.text || "",
          status: "projected",
          taskStatus: task.status,
          at: projected.at,
          time: beijingTimeKey(projected.at),
          dueAt,
          repeat,
          sessionId: primarySession || undefined,
          occurrenceCount: projected.occurrenceCount,
          sampleTimes: projected.sampleTimes,
          canEdit: true,
          paused: false,
        });
      }
    }
  }

  for (const run of dayRuns) {
    if (consumedRuns.has(run)) continue;
    const task = allTasksById.get(run.taskId);
    const repeat = task?.schedule?.repeat || null;
    items.push({
      id: `run:${run.taskId}:${run.at}:${run.session || ""}`,
      kind: "run",
      taskId: run.taskId,
      title: task ? taskTitleOf(task) : excerptText(run.wake?.text, 80) || "定时会话记录",
      text: task?.text || run.wake?.text || "",
      request: task?.schedule?.request || task?.text || run.wake?.text || "",
      status: run.status || task?.status || "done",
      taskStatus: task?.status || run.status || "done",
      at: run.at,
      time: beijingTimeKey(run.at),
      endedAt: run.ended || undefined,
      dueAt: task?.schedule?.dueAt || run.at,
      repeat,
      sessionId: run.session || task?.workSession || task?.computerSession || undefined,
      scene: run.scene,
      result: excerptText(run.result || task?.summary),
      canEdit: !!task && task.status !== "sealed",
      paused: task?.status === "stopped",
    });
  }

  const kindOrder = { run: 0, scheduled: 1, projected: 2 };
  items.sort((a, b) => a.at - b.at || kindOrder[a.kind] - kindOrder[b.kind] || a.id.localeCompare(b.id));
  return items;
}

/**
 * Lightweight calendar summary over a date range [fromDateKey, toDateKey] (inclusive).
 * Returns only counts/flags per day so the calendar grid never hydrates full task payloads.
 */
export function summarizeScheduleRange(
  tasks: ScheduledTaskLike[],
  runs: ScheduleRunLike[],
  fromDateKey: string,
  toDateKey: string,
): ScheduleRangeSummary {
  const fromRange = beijingDayRange(fromDateKey);
  const toRange = beijingDayRange(toDateKey);
  const days: Record<string, ScheduleDaySummary> = {};
  const scheduledTasks = (tasks || []).filter((t) => !!t.schedule);

  if (fromRange && toRange && fromRange.start <= toRange.start) {
    const totalDays = Math.min(MAX_RANGE_DAYS, Math.floor((toRange.start - fromRange.start) / DAY_MS) + 1);
    for (let i = 0; i < totalDays; i++) {
      const dateKey = beijingDateKey(fromRange.start + i * DAY_MS);
      const dayItems = projectScheduleDay(tasks, runs, dateKey);
      if (!dayItems.length) continue;
      let planned = 0, executed = 0, active = 0, attention = 0, paused = 0, repeating = 0;
      for (const item of dayItems) {
        if (item.kind === "run") executed++;
        else planned++;
        if (item.paused) paused++;
        else if (!ENDED.has(item.status) || item.kind === "projected") active++;
        if (ATTENTION.has(item.status)) attention++;
        if (item.repeat) repeating++;
      }
      days[dateKey] = {
        total: dayItems.length,
        planned,
        executed,
        active,
        attention,
        paused,
        repeating,
      };
    }
  }

  const activeTasks = scheduledTasks.filter((t) => !ENDED.has(t.status));
  const pausedTasks = scheduledTasks.filter((t) => t.status === "stopped");
  const repeatingTasks = activeTasks.filter((t) => !!t.schedule?.repeat);

  const upcoming: UpcomingScheduleSummary[] = [...activeTasks, ...pausedTasks]
    .filter((t) => Number.isFinite(t.schedule?.dueAt) && (t.schedule?.dueAt || 0) > 0)
    .sort((a, b) => {
      const aPaused = a.status === "stopped" ? 1 : 0;
      const bPaused = b.status === "stopped" ? 1 : 0;
      return aPaused - bPaused || (a.schedule!.dueAt - b.schedule!.dueAt);
    })
    .slice(0, 12)
    .map((t) => ({
      taskId: t.id,
      title: taskTitleOf(t),
      dueAt: t.schedule!.dueAt,
      dateKey: beijingDateKey(t.schedule!.dueAt),
      time: beijingTimeKey(t.schedule!.dueAt),
      repeat: t.schedule!.repeat || null,
      status: t.status,
      paused: t.status === "stopped",
    }));

  return {
    from: fromDateKey,
    to: toDateKey,
    days,
    stats: {
      active: activeTasks.length,
      paused: pausedTasks.length,
      repeating: repeatingTasks.length,
      total: scheduledTasks.length,
    },
    upcoming,
  };
}
