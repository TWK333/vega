import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Store } from "../server/core/store";
import { Vault } from "../server/core/vault";
import { Employee } from "../server/core/employee";
import { beijingTimestamp } from "../shared/time";
import {
  buildMonthGrid,
  formatRepeatLabel,
  parseDateKey,
  parseMonthKey,
  parseTimeKey,
  projectScheduleDay,
  summarizeScheduleRange,
} from "../shared/schedule-calendar";
import { EMPLOYEE_TABS, formatRoute, parseRoute } from "../web/src/router.js";

async function makeEmployee() {
  const store = await Store.open(":memory:");
  const employee = new Employee(store, new Vault(store), {
    run: async () => {},
    cancel: () => {},
    isRunning: () => false,
    config: async () => ({}),
    emit: () => {},
  });
  return { store, employee };
}

test("schedule calendar helpers validate dates, build 6x7 Monday-first grids, and format repeat labels", () => {
  assert.deepEqual(parseDateKey("2026-11-30"), { year: 2026, month: 11, day: 30 });
  assert.equal(parseDateKey("2026-02-30"), null);
  assert.equal(parseDateKey("bad"), null);
  assert.deepEqual(parseMonthKey("2026-11"), { year: 2026, month: 11 });
  assert.equal(parseMonthKey("2026-13"), null);
  assert.deepEqual(parseTimeKey("9:05"), { hour: 9, minute: 5, normalized: "09:05" });
  assert.equal(parseTimeKey("24:00"), null);

  const nov = buildMonthGrid(2026, 11);
  assert.equal(nov.length, 42);
  // 2026-11-01 is Sunday, so Monday-first grid starts on 2026-10-26 (Monday)
  assert.equal(nov[0].dateKey, "2026-10-26");
  assert.equal(nov[0].weekday, 1);
  assert.equal(nov[0].inMonth, false);
  assert.equal(nov[6].dateKey, "2026-11-01");
  assert.equal(nov[6].inMonth, true);

  assert.equal(formatRepeatLabel(null), "仅一次");
  assert.equal(formatRepeatLabel({ kind: "daily", time: "09:00" }), "每天 09:00");
  assert.equal(formatRepeatLabel({ kind: "weekly", weekday: 3, time: "18:30" }), "每周三 18:30");
  assert.equal(formatRepeatLabel({ kind: "interval", everyMinutes: 15 }), "每 15 分钟");
  assert.equal(formatRepeatLabel({ kind: "interval", everyMinutes: 120 }), "每 2 小时");
});

test("projectScheduleDay projects one-time, repeating, interval, paused, and historical runs per single date", () => {
  const onceDue = beijingTimestamp(2026, 11, 2, 14, 30); // 2026-12-02 14:30
  const dailyDue = beijingTimestamp(2026, 11, 1, 9, 0); // 2026-12-01 09:00
  const weeklyDue = beijingTimestamp(2026, 11, 2, 18, 0); // 2026-12-02 (Wed) 18:00
  const intervalDue = beijingTimestamp(2026, 11, 1, 10, 0); // 2026-12-01 10:00
  const pausedDue = beijingTimestamp(2026, 11, 1, 15, 0); // 2026-12-01 15:00
  const pastRunAt = beijingTimestamp(2026, 10, 30, 9, 0); // 2026-11-30 09:00

  const tasks = [
    {
      id: "t-once",
      title: "发布前检查",
      text: "检查版本与构建产物",
      status: "deferred",
      schedule: { dueAt: onceDue, request: "2026-12-02 14:30 检查版本与构建产物" },
    },
    {
      id: "t-daily",
      text: "每日晨报",
      status: "deferred",
      schedule: { dueAt: dailyDue, repeat: { kind: "daily" as const, time: "09:00" }, request: "每天 09:00 每日晨报" },
    },
    {
      id: "t-weekly",
      text: "周三周报汇总",
      status: "deferred",
      schedule: { dueAt: weeklyDue, repeat: { kind: "weekly" as const, weekday: 3, time: "18:00" }, request: "每周三 18:00 周三周报汇总" },
    },
    {
      id: "t-interval",
      text: "服务心跳巡检",
      status: "deferred",
      schedule: { dueAt: intervalDue, repeat: { kind: "interval" as const, everyMinutes: 30 }, request: "每 30 分钟 服务心跳巡检" },
    },
    {
      id: "t-paused",
      text: "已暂停的日报",
      status: "stopped",
      schedule: { dueAt: pausedDue, repeat: { kind: "daily" as const, time: "15:00" }, request: "每天 15:00 已暂停的日报" },
    },
  ];
  const runs = [
    {
      taskId: "t-daily",
      session: "s-run-1",
      scene: "lightweight",
      at: pastRunAt,
      ended: pastRunAt + 30_000,
      status: "deferred",
      result: "一切正常",
      wake: { kind: "schedule", text: "每日晨报", at: pastRunAt },
    },
  ];

  // 2026-11-30: only the historical run for t-daily (no future projection before dueAt)
  const nov30 = projectScheduleDay(tasks, runs, "2026-11-30");
  assert.equal(nov30.length, 1);
  assert.equal(nov30[0].kind, "run");
  assert.equal(nov30[0].sessionId, "s-run-1");
  assert.equal(nov30[0].time, "09:00");

  // 2026-12-01: daily (scheduled), interval (scheduled with 28 occurrences 10:00..23:30), paused (paused)
  const dec01 = projectScheduleDay(tasks, runs, "2026-12-01");
  assert.deepEqual(dec01.map((i) => [i.taskId, i.kind, i.time]), [
    ["t-daily", "scheduled", "09:00"],
    ["t-interval", "scheduled", "10:00"],
    ["t-paused", "scheduled", "15:00"],
  ]);
  assert.equal(dec01[1].occurrenceCount, 28);
  assert.equal(dec01[1].sampleTimes?.[0], "10:00");
  assert.equal(dec01[1].sampleTimes?.at(-1), "23:30");
  assert.equal(dec01[2].paused, true);

  // 2026-12-02 (Wednesday): interval projected (48 times from 00:00), daily projected (09:00), once scheduled (14:30), weekly scheduled (18:00), paused NOT projected!
  const dec02 = projectScheduleDay(tasks, runs, "2026-12-02");
  assert.deepEqual(dec02.map((i) => [i.taskId, i.kind, i.time]), [
    ["t-interval", "projected", "00:00"],
    ["t-daily", "projected", "09:00"],
    ["t-once", "scheduled", "14:30"],
    ["t-weekly", "scheduled", "18:00"],
  ]);
  assert.equal(dec02[0].occurrenceCount, 48);

  // 2026-12-09 (next Wednesday): weekly is projected too
  const dec09 = projectScheduleDay(tasks, runs, "2026-12-09");
  assert.equal(dec09.some((i) => i.taskId === "t-weekly" && i.kind === "projected" && i.time === "18:00"), true);

  // Summary across range
  const summary = summarizeScheduleRange(tasks, runs, "2026-11-30", "2026-12-03");
  assert.equal(summary.days["2026-11-30"].executed, 1);
  assert.equal(summary.days["2026-12-01"].total, 3);
  assert.equal(summary.days["2026-12-01"].paused, 1);
  assert.equal(summary.days["2026-12-02"].total, 4);
  assert.equal(summary.stats.active, 4);
  assert.equal(summary.stats.paused, 1);
  assert.equal(summary.stats.repeating, 3);
});

test("Employee schedule CRUD integrates with calendar summary, day query, chat intake, pause/resume, runNow, and delete", async () => {
  const { employee, store } = await makeEmployee();
  try {
    const now = beijingTimestamp(2026, 10, 30, 10, 0); // 2026-11-30 10:00

    // Reject one-time schedule in the past
    await assert.rejects(
      () => employee.createSchedule({ text: "过去的定时", date: "2026-11-30", time: "09:00" }, { name: "alice" }, now),
      /晚于当前时间/,
    );

    // Create one-time schedule
    const created = await employee.createSchedule(
      { title: "午间巡检", text: "检查构建队列", date: "2026-12-02", time: "12:30" },
      { name: "alice" },
      now,
    );
    assert.equal(created.status, "deferred");
    assert.equal(created.dateKey, "2026-12-02");

    // Create daily schedule (with chat intake alongside it)
    const daily = await employee.createSchedule(
      { text: "汇总日报", date: "2026-11-30", time: "18:00", repeat: { kind: "daily", time: "18:00" } },
      { name: "alice" },
      now,
    );
    assert.equal(daily.dateKey, "2026-11-30");

    const fromChat = await employee.acceptUserSchedule("明天早上 9 点检查 CI", now);
    assert.ok(fromChat?.taskId);

    // Summary only reports lightweight counts for the month
    const summary = await employee.scheduleSummary({ month: "2026-12" }, now);
    assert.equal(summary.stats.active, 3);
    assert.equal(summary.days["2026-12-01"].total, 2); // chat schedule (09:00) + daily projected (18:00)
    assert.equal(summary.days["2026-12-02"].total, 2); // created once (12:30) + daily projected (18:00)

    // Day query returns only requested date's items
    const dec02 = await employee.scheduleDay("2026-12-02");
    assert.equal(dec02.date, "2026-12-02");
    assert.deepEqual(dec02.items.map((i) => [i.title, i.time]), [
      ["午间巡检", "12:30"],
      ["汇总日报", "18:00"],
    ]);

    // Pause one-time schedule
    const paused = await employee.updateSchedule(created.id, { enabled: false }, now);
    assert.equal(paused.status, "stopped");
    const dec02Paused = await employee.scheduleDay("2026-12-02");
    assert.equal(dec02Paused.items.find((i) => i.taskId === created.id)?.paused, true);

    // Edit title, time & re-enable
    const updated = await employee.updateSchedule(
      created.id,
      { title: "下午巡检", text: "检查发布与构建", date: "2026-12-03", time: "16:00", enabled: true },
      now,
    );
    assert.equal(updated.status, "deferred");
    assert.equal(updated.dateKey, "2026-12-03");

    const dec03 = await employee.scheduleDay("2026-12-03");
    assert.equal(dec03.items.some((i) => i.taskId === created.id && i.title === "下午巡检" && i.time === "16:00"), true);

    // Delete removes a deferred schedule cleanly (task + runs)
    const deletedDaily = await employee.deleteSchedule(daily.id);
    assert.equal(deletedDaily.ok, true);
    const dec03AfterDailyDelete = await employee.scheduleDay("2026-12-03");
    assert.equal(dec03AfterDailyDelete.items.some((i) => i.taskId === daily.id), false);

    // Run immediately queues the task for execution
    const triggered = await employee.runScheduleNow(created.id, now);
    assert.equal(triggered.status, "queued");
  } finally {
    employee.close();
    store.close();
  }
});

test("schedule tab routing and incremental per-date UI wiring stay consistent", () => {
  assert.equal(EMPLOYEE_TABS.includes("schedule"), true);
  assert.deepEqual(parseRoute("/employees/e1/schedule"), { view: "employee", employee: "e1", tab: "schedule" });
  assert.equal(formatRoute({ view: "employee", employee: "e1", tab: "schedule" }), "/employees/e1/schedule");

  const header = readFileSync("web/src/EmployeeHeader.vue", "utf8");
  const app = readFileSync("web/src/App.vue", "utf8");
  const scheduleVue = readFileSync("web/src/EmployeeSchedule.vue", "utf8");
  const apiRoute = readFileSync("server/routes/api/[...path].ts", "utf8");

  assert(header.includes('schedule: "calendar"'));
  assert(app.includes("['schedule', '日程表']") && app.includes("<EmployeeSchedule"));
  assert(scheduleVue.includes("/summary?from=") && scheduleVue.includes("/day?date="));
  assert(scheduleVue.includes("dayCache") && scheduleVue.includes("DAY_BATCH_SIZE"));
  assert(scheduleVue.includes(':key="selectedDate"'));
  assert(apiRoute.includes('path[2] === "schedules"') && apiRoute.includes('path[3] === "summary"') && apiRoute.includes('path[3] === "day"'));
});

