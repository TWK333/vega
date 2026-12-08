import { groupTasksByChain } from "../../shared/task-chain";
import { isEnded, isRunningTask, isScheduleRun, isScheduleTemplate, isSilentScheduleRun, needsAttention } from "./task-status";

/**
 * Group visible tasks while giving recurring Schedule Templates (Option B) clean
 * top-level representation without spamming the list with ended child runs or
 * inflating ad-hoc task chains.
 *
 * Returns items of:
 * - { kind: "single", task }
 * - { kind: "chain", ... } (from groupTasksByChain)
 * - { kind: "schedule", template, activeRun, headTask, stats, hasActive, hasAttention }
 */
export function buildScheduleAwareGroups(visibleTasks, allTasks, options = {}) {
  const { keepAttentionChildSingle = false } = options;
  const visible = Array.isArray(visibleTasks) ? visibleTasks : [];
  const all = Array.isArray(allTasks) ? allTasks : visible;

  const templateById = new Map();
  const activeRunByTemplate = new Map();
  for (const task of all) {
    if (!task?.id) continue;
    if (isScheduleTemplate(task)) templateById.set(task.id, task);
    if (isScheduleRun(task) && !isEnded(task.status)) {
      const prev = activeRunByTemplate.get(task.scheduleTemplateId);
      if (!prev || needsAttention(task.status) || (!needsAttention(prev.status) && (task.runSeq || 0) >= (prev.runSeq || 0))) {
        activeRunByTemplate.set(task.scheduleTemplateId, task);
      }
    }
  }

  const emittedTemplates = new Set();
  const regularVisible = [];
  const regularAll = all.filter((t) => t && !isScheduleTemplate(t) && !isScheduleRun(t));

  // Precompute ad-hoc chain groups for non-schedule tasks in one pass.
  const preRegular = [];
  for (const task of visible) {
    if (!task?.id) continue;
    if (!isScheduleTemplate(task) && !isScheduleRun(task)) preRegular.push(task);
  }
  const chainGroups = groupTasksByChain(preRegular, regularAll);
  const chainByTaskId = new Map();
  for (const grp of chainGroups) {
    if (grp.kind === "single") chainByTaskId.set(grp.task.id, grp);
    else {
      for (const node of grp.nodes) {
        if (!node.missing && node.task?.id) chainByTaskId.set(node.task.id, grp);
      }
    }
  }
  const emittedChains = new Set();

  const out = [];
  for (const task of visible) {
    if (!task?.id) continue;

    if (isScheduleRun(task)) {
      const tpl = templateById.get(task.scheduleTemplateId);
      // Attention child runs can stay top-level single cards (e.g. WorkPanel actionable attention cards).
      if (keepAttentionChildSingle && needsAttention(task.status)) {
        out.push({ kind: "single", task });
        continue;
      }
      // Ended child runs never clutter top-level lists if their template exists.
      if (isEnded(task.status) && tpl) continue;
      if (tpl) {
        if (emittedTemplates.has(tpl.id)) continue;
        emittedTemplates.add(tpl.id);
        const activeRun = activeRunByTemplate.get(tpl.id) || (!isEnded(task.status) ? task : null);
        out.push({
          kind: "schedule",
          templateId: tpl.id,
          template: tpl,
          activeRun,
          headTask: activeRun || tpl,
          stats: tpl.scheduleStats || null,
          hasActive: Boolean(activeRun && isRunningTask(activeRun.status)) || !isEnded(tpl.status),
          hasAttention: Boolean(activeRun && needsAttention(activeRun.status)),
        });
        continue;
      }
      // Orphaned child run (template deleted or unloaded): render cleanly as single.
      out.push({ kind: "single", task });
      continue;
    }

    if (isScheduleTemplate(task)) {
      if (emittedTemplates.has(task.id)) continue;
      emittedTemplates.add(task.id);
      const activeRun = activeRunByTemplate.get(task.id) || null;
      out.push({
        kind: "schedule",
        templateId: task.id,
        template: task,
        activeRun,
        headTask: activeRun || task,
        stats: task.scheduleStats || null,
        hasActive: Boolean(activeRun && isRunningTask(activeRun.status)) || !isEnded(task.status),
        hasAttention: Boolean(activeRun && needsAttention(activeRun.status)),
      });
      continue;
    }

    const grp = chainByTaskId.get(task.id);
    if (!grp) {
      regularVisible.push(task);
      out.push({ kind: "single", task });
      continue;
    }
    if (grp.kind === "single") {
      out.push(grp);
    } else if (!emittedChains.has(grp.chainId)) {
      emittedChains.add(grp.chainId);
      out.push(grp);
    }
  }
  return out;
}

/**
 * Fold consecutive silent/no-op child runs into compact expandable segments
 * so users see delivered/failed/attention runs immediately without scrolling
 * past hundreds of quiet patrol cycles.
 */
export function foldSilentRuns(runs) {
  const list = Array.isArray(runs) ? runs : [];
  const out = [];
  let silentBuf = [];

  const flushSilent = () => {
    if (!silentBuf.length) return;
    const first = silentBuf[0];
    const last = silentBuf[silentBuf.length - 1];
    const seqs = silentBuf.map((r) => r.runSeq).filter((n) => typeof n === "number" && Number.isFinite(n));
    const times = silentBuf.map((r) => r.scheduleFiredAt || r.createdAt || 0).filter((t) => t > 0);
    out.push({
      kind: "silent_group",
      key: `silent:${first.id}:${last.id}:${silentBuf.length}`,
      runs: silentBuf,
      count: silentBuf.length,
      firstSeq: seqs.length ? Math.min(...seqs) : undefined,
      lastSeq: seqs.length ? Math.max(...seqs) : undefined,
      fromAt: times.length ? Math.min(...times) : 0,
      toAt: times.length ? Math.max(...times) : 0,
    });
    silentBuf = [];
  };

  for (const run of list) {
    if (!run) continue;
    if (isSilentScheduleRun(run) || (run.silent && run.status === "done")) {
      silentBuf.push(run);
    } else {
      flushSilent();
      out.push({ kind: "run", key: run.id, run });
    }
  }
  flushSilent();
  return out;
}

/**
 * Partition ScheduleDayItems for EmployeeSchedule.vue so silent patrol runs can be
 * folded cleanly behind a single summary bar while keeping scheduled/projected rules
 * and delivered/failed/attention runs prominently visible.
 */
export function partitionScheduleDayItems(items) {
  const list = Array.isArray(items) ? items : [];
  const primary = [];
  const silentRuns = [];
  for (const item of list) {
    if (!item) continue;
    if (item.kind === "run" && item.silent && item.status === "done") {
      silentRuns.push(item);
    } else {
      primary.push(item);
    }
  }
  return {
    primary,
    silentRuns,
    silentCount: silentRuns.length,
    silentTimeSpan:
      silentRuns.length >= 2
        ? `${silentRuns[0].time}–${silentRuns[silentRuns.length - 1].time}`
        : silentRuns.length === 1
          ? silentRuns[0].time
          : "",
  };
}

/** Compact run duration formatting (e.g. "12s", "3m 10s"). */
export function formatRunDuration(startAt, endAt) {
  const s = Number(startAt) || 0;
  const e = Number(endAt) || 0;
  if (!s || !e || e <= s) return "";
  const sec = Math.round((e - s) / 1000);
  if (sec < 1) return "<1s";
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  if (min < 60) return rem ? `${min}m ${rem}s` : `${min}m`;
  const hr = Math.floor(min / 60);
  const remMin = min % 60;
  return remMin ? `${hr}h ${remMin}m` : `${hr}h`;
}
