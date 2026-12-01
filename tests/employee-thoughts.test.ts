import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Store } from "../server/core/store";
import { Engine } from "../server/core/engine";
import { Catalog } from "../server/core/catalog";
import { Subscriptions } from "../server/core/subscriptions";
import { Chrome } from "../server/core/chrome";
import { ChromeBridge } from "../server/core/chrome-bridge";
import {
  EmployeeThoughts,
  THOUGHTS_KIND,
  THOUGHTS_USAGE_TASK,
  VEGA_SYSTEM_CAPABILITIES,
  findDuplicateThought,
  inferThoughtFeatureTopic,
  pickThoughtDirection,
} from "../server/core/thoughts";
import { EMPLOYEE_TABS, formatRoute, parseRoute } from "../web/src/router.js";
import { THOUGHT_ACTION_TARGETS, THOUGHT_KIND_IDS, formatThoughtAgo, formatThoughtDuration } from "../shared/thoughts";

async function createFixture() {
  const store = await Store.open(":memory:");
  const engine = await Engine.create(
    store,
    new Catalog(store, new Subscriptions(store, "")),
    new Chrome(store, new ChromeBridge(), ""),
  );
  engine.employee.closed = true;
  engine.thoughts.close();
  await store.put("config", {
    scenes: {
      lightweight: ["fixture/light"],
      coding: ["fixture/light"],
      computer: ["fixture/light"],
    },
    provider: {
      fixture: {
        api: "openai-completions",
        baseURL: "https://unused.test",
        models: {
          light: {
            modalities: { input: ["text", "image"] },
            limit: { context: 128000, output: 8192 },
          },
        },
      },
    },
  });
  return { store, engine };
}

test("thoughts: only recently visited bots run periodic thoughts, and stop after inactivity window", async () => {
  const { store, engine } = await createFixture();
  try {
    const e1 = await engine.employee.create({ name: "早茶猫", instruction: "帮忙整理日程" }, "u1");
    const e2 = await engine.employee.create({ name: "摸鱼狗", instruction: "帮忙写周报" }, "u1");

    let clock = Date.parse("2026-11-30T10:00:00+08:00");
    const calls: Array<{ employee?: string; task?: string; model: string; userPayload: string }> = [];
    const scriptedThoughts = [
      {
        kind: "daydream",
        text: "刚突然在想，如果键盘空格键按下去会发出猫叫声，敲代码会不会更开心？",
        promptHint: "你刚才居然在想空格键发出猫叫声？",
      },
      {
        kind: "chatter",
        text: "刚泡好一杯热乌龙茶，窗外光线刚好落在桌角，今天节奏感觉挺顺手。",
        promptHint: "今天状态不错，顺便聊聊接下来安排？",
      },
      {
        kind: "reflection",
        text: "昨晚复盘了一下交付模板，下次整理周报时可以把风险点提前放到第一段。",
        promptHint: "把风险点放到周报第一段这个改进不错",
      },
    ];
    (engine.providers as any).chat = async (model: any, _system: string, messages: any[], _tools: any, _signal: any, _emit: any, _session: any, _cacheKey: any, _defer: any, usage: any) => {
      const idx = calls.length;
      calls.push({ employee: usage?.employee, task: usage?.task, model: model.selection, userPayload: String(messages[0]?.text || "") });
      const chosen = scriptedThoughts[idx] || {
        kind: "daydream",
        text: `第 ${idx + 1} 条完全不一样的灵感飘过脑海。`,
      };
      return {
        role: "assistant",
        calls: [{
          id: `c${idx + 1}`,
          name: "emit_thought",
          arguments: chosen,
        }],
      };
    };

    const thoughts = new EmployeeThoughts(engine, {
      intervalMs: 30 * 60_000,
      activeWindowMs: 2 * 60 * 60_000,
      dailyAutoLimit: 2,
      jitterMs: 0,
      manualCooldownMs: 10_000,
      now: () => clock,
    });
    await thoughts.start();

    // Neither bot has been visited yet -> nothing armed, 0 LLM calls.
    assert.deepEqual(thoughts.activeEmployeeIds(), []);
    clock += 45 * 60_000;
    await thoughts.tick();
    assert.equal(calls.length, 0);

    // Visit ONLY e1. e2 stays unvisited and dormant.
    await thoughts.touchVisit(e1.id, "u1");
    assert.deepEqual(thoughts.activeEmployeeIds(), [e1.id]);
    assert.equal(thoughts.isArmed(e1.id), true);
    assert.equal(thoughts.isArmed(e2.id), false);

    // Before interval elapses -> no LLM call yet.
    clock += 20 * 60_000;
    await thoughts.tick();
    assert.equal(calls.length, 0);

    // After interval (30m) -> e1 generates 1 thought using lightweight model; e2 untouched.
    clock += 15 * 60_000;
    await thoughts.tick();
    assert.equal(calls.length, 1);
    assert.equal(calls[0].employee, e1.id);
    assert.equal(calls[0].task, THOUGHTS_USAGE_TASK);
    assert.equal(calls[0].model, "fixture/light");

    const v1 = await thoughts.view(e1.id, "u1");
    const v2 = await thoughts.view(e2.id, "u1");
    assert.equal(v1.thoughts.length, 1);
    assert.equal(v1.thoughts[0].kind, "daydream");
    assert.equal(v1.thoughts[0].source, "auto");
    assert.equal(v1.active, true);
    assert.equal(v1.dailyAutoCount, 1);
    assert.equal(v2.thoughts.length, 0);
    assert.equal(v2.active, false);

    // Another 30m within active window -> 2nd thought (hits dailyAutoLimit = 2).
    clock += 31 * 60_000;
    await thoughts.tick();
    assert.equal(calls.length, 2);

    // Another 30m still within active window (total ~96m since visit) -> daily limit reached, 0 extra calls.
    clock += 30 * 60_000;
    await thoughts.tick();
    assert.equal(calls.length, 2);

    // Advance past activeWindowMs (2h since last visit) -> periodic timer stops completely!
    clock += 40 * 60_000;
    await thoughts.tick();
    assert.equal(thoughts.isArmed(e1.id), false);
    assert.deepEqual(thoughts.activeEmployeeIds(), []);
    const dormant = await thoughts.view(e1.id, "u1");
    assert.equal(dormant.active, false);
    assert.equal(dormant.nextDueAt, 0);

    // Re-visiting on the next Beijing day wakes e1 back up and resets daily auto quota.
    clock = Date.parse("2026-12-01T09:00:00+08:00");
    await thoughts.touchVisit(e1.id, "u1");
    assert.equal(thoughts.isArmed(e1.id), true);
    clock += 31 * 60_000;
    await thoughts.tick();
    assert.equal(calls.length, 3);
    const nextDayView = await thoughts.view(e1.id, "u1");
    assert.equal(nextDayView.dailyAutoCount, 1);

    thoughts.close();
  } finally {
    await engine.close();
    await store.close();
  }
});

test("thoughts: manual poke, cooldown, taskId validation, plain-text fallback, toggle, restart recovery and cleanup", async () => {
  const { store, engine } = await createFixture();
  try {
    const e1 = await engine.employee.create({ name: "云朵酱", instruction: "负责前端视觉和日常提醒" }, "u1");
    const e2 = await engine.employee.create({ name: "归档君", instruction: "整理归档" }, "u1");
    const emp1 = await engine.employee.for(e1.id);
    const createdTask = await emp1.createSchedule(
      { title: "下午三点发版检查", text: "检查发版清单", date: "2026-11-30", time: "15:00" },
      { name: "alice" },
      Date.parse("2026-11-30T10:00:00+08:00"),
    );

    let clock = Date.parse("2026-11-30T11:00:00+08:00");
    let mode: "tool_valid" | "tool_bad_task" | "plain_text" = "tool_valid";
    let capturedSystem = "";
    let capturedUser = "";
    (engine.providers as any).chat = async (_model: any, system: string, messages: any[]) => {
      capturedSystem = system;
      capturedUser = String(messages[0]?.text || "");
      if (mode === "tool_valid") {
        return {
          role: "assistant",
          calls: [{
            id: "c1",
            name: "emit_thought",
            arguments: {
              kind: "upcoming",
              text: "下午三点还要做发版检查，要不要提前十分钟先瞄一眼清单？",
              promptHint: "发版检查清单我们可以现在先过一遍",
              actionTarget: "schedule",
              actionLabel: "去日程表核对",
              taskId: createdTask.id,
            },
          }],
        };
      }
      if (mode === "tool_bad_task") {
        return {
          role: "assistant",
          calls: [{
            id: "c2",
            name: "emit_thought",
            arguments: {
              kind: "suggestion",
              text: "可以把常用部署凭据放进密码本并授权给我，下次就不用手动贴了。",
              actionTarget: "not-a-real-page",
              actionLabel: "假入口",
              taskId: "non-existent-task-id",
            },
          }],
        };
      }
      return {
        role: "assistant",
        text: "窗外好像适合喝一杯热拿铁，发呆三分钟也不算偷懒。",
      };
    };

    const thoughts = new EmployeeThoughts(engine, {
      intervalMs: 30 * 60_000,
      activeWindowMs: 2 * 60 * 60_000,
      jitterMs: 0,
      manualCooldownMs: 10_000,
      now: () => clock,
    });
    await thoughts.start();

    // 1) Valid taskId & actionTarget preserved on manual poke; system prompt includes Vega capabilities & self snapshot
    const r1 = await thoughts.poke(e1.id, { userId: "u1", hint: "upcoming" });
    assert.equal(r1.thought.kind, "upcoming");
    assert.equal(r1.thought.taskId, createdTask.id);
    assert.equal(r1.thought.actionTarget, "schedule");
    assert.equal(r1.thought.actionLabel, "去日程表核对");
    assert.equal(r1.thought.source, "manual");
    assert(capturedSystem.includes("日程表(schedule)") && capturedSystem.includes("密码本(vault)") && capturedSystem.includes("触发器(triggers)"));
    assert(capturedUser.includes("自身现状") && capturedUser.includes("定时日程"));
    assert(r1.thought.weather, "mood weather snapshot attached without exposing soul internals");
    assert.equal("personality" in (r1.thought as any), false);
    assert.equal("affinity" in (r1.view as any), false);

    // 2) Cooldown blocks immediate rapid poke
    await assert.rejects(() => thoughts.poke(e1.id, { userId: "u1" }), /秒后再戳我吧/);

    // 3) Invalid taskId & invalid actionTarget are stripped
    clock += 11_000;
    mode = "tool_bad_task";
    const r2 = await thoughts.poke(e1.id, { userId: "u1", hint: "suggestion" });
    assert.equal(r2.thought.taskId, undefined);
    assert.equal(r2.thought.actionTarget, undefined);
    assert.equal(r2.thought.actionLabel, undefined);
    assert.equal(r2.thought.kind, "suggestion");

    // 4) Plain-text fallback when model skips tool call
    clock += 11_000;
    mode = "plain_text";
    const r3 = await thoughts.poke(e1.id, { userId: "u1", hint: "chatter" });
    assert.equal(r3.thought.kind, "chatter");
    assert(r3.thought.text.includes("热拿铁"));

    // 5) Remove one thought
    const afterRemove = await thoughts.removeThought(e1.id, r2.thought.id, "u1");
    assert.equal(afterRemove.thoughts.length, 2);
    assert.equal(afterRemove.thoughts.some((t) => t.id === r2.thought.id), false);

    // 6) Restart recovery: only bots still inside activeWindowMs are re-armed
    await thoughts.touchVisit(e2.id, "u1");
    // Disable auto on e2; keep e1 enabled
    await thoughts.setAutoEnabled(e2.id, false, "u1");
    assert.equal(thoughts.isArmed(e2.id), false);
    thoughts.close();

    const recovered = new EmployeeThoughts(engine, {
      intervalMs: 30 * 60_000,
      activeWindowMs: 2 * 60 * 60_000,
      jitterMs: 0,
      now: () => clock + 30 * 60_000,
    });
    await recovered.start();
    assert.deepEqual(recovered.activeEmployeeIds(), [e1.id]);
    recovered.close();

    // If server restarts AFTER activeWindowMs elapsed -> nothing re-armed!
    const afterExpiry = new EmployeeThoughts(engine, {
      intervalMs: 30 * 60_000,
      activeWindowMs: 2 * 60 * 60_000,
      jitterMs: 0,
      now: () => clock + 3 * 60 * 60_000,
    });
    await afterExpiry.start();
    assert.deepEqual(afterExpiry.activeEmployeeIds(), []);

    // 7) clearEmployee clears thoughts while preserving autoEnabled; deleteEmployee removes record
    await afterExpiry.clearEmployee(e1.id);
    assert.equal((await afterExpiry.view(e1.id, "u1")).thoughts.length, 0);
    await afterExpiry.deleteEmployee(e1.id);
    assert.equal(await store.object(THOUGHTS_KIND, e1.id), undefined);
    afterExpiry.close();
  } finally {
    await engine.close();
    await store.close();
  }
});

test("thoughts: direction picker mixes useful and playful kinds and UI/router/API wiring stays consistent", () => {
  assert.equal(THOUGHT_KIND_IDS.length, 5);
  assert.equal(pickThoughtDirection({ hasUpcoming: false, hasEnded: false, hasContext: false, recentKinds: [], hint: "daydream" }), "daydream");
  const picked = new Set<string>();
  for (let i = 0; i < 40; i++) {
    picked.add(pickThoughtDirection({ hasUpcoming: true, hasEnded: true, hasContext: true, recentKinds: [], rng: () => i / 40 }));
  }
  assert.equal(picked.size, 5, "all five thought kinds are reachable when context exists");

  assert.equal(formatThoughtAgo(10_000, 30_000), "刚刚");
  assert.equal(formatThoughtAgo(0, 0), "");
  assert.equal(formatThoughtDuration(30 * 60_000), "30 分钟");
  assert.equal(formatThoughtDuration(2 * 60 * 60_000), "2 小时");

  assert.equal(EMPLOYEE_TABS.includes("thoughts"), true);
  assert.deepEqual(parseRoute("/employees/e1/thoughts"), { view: "employee", employee: "e1", tab: "thoughts" });
  assert.equal(formatRoute({ view: "employee", employee: "e1", tab: "thoughts" }), "/employees/e1/thoughts");

  const header = readFileSync("web/src/EmployeeHeader.vue", "utf8");
  const icon = readFileSync("web/src/Icon.vue", "utf8");
  const app = readFileSync("web/src/App.vue", "utf8");
  const thoughtsVue = readFileSync("web/src/EmployeeThoughts.vue", "utf8");
  const apiRoute = readFileSync("server/routes/api/[...path].ts", "utf8");

  assert(header.includes('thoughts: "thought"'));
  assert(icon.includes("thought:"));
  assert(app.includes("['thoughts', '思绪']") && app.includes("<EmployeeThoughts") && app.includes("employee_thoughts") && app.includes("openThoughtAction") && app.includes("consumeThought"));
  assert(app.includes('params.push("passive=1")'), "background SSE refreshes mark passive=1 so idle bots can sleep");
  assert(app.includes('params.push("visit=1")') && app.includes('document.visibilityState === "visible"'), "only active visible visits opt in to waking thoughts");
  assert(app.includes('if (view.value === "employee" && !employeeSession.value) await loadEmployee(true);'), "SSE reconnect reload must be passive");
  assert(thoughtsVue.includes("dream-bubble") && thoughtsVue.includes("dream-trail") && thoughtsVue.includes("floating-orbit") && thoughtsVue.includes("bubble-action-btn"));
  assert(thoughtsVue.includes("?visit=1") && thoughtsVue.includes('document.visibilityState === "visible"') && thoughtsVue.includes("needsInteraction"));
  assert(thoughtsVue.includes("atLimit") && thoughtsVue.includes("maxThoughts") && thoughtsVue.includes("clearAllThoughts"));
  assert(apiRoute.includes('path[2] === "thoughts"') && apiRoute.includes('path[3] === "generate"') && apiRoute.includes("clearThoughts"));
  assert(apiRoute.includes('query.get("visit") === "1"') && apiRoute.includes("a.visit === true") && apiRoute.includes("THOUGHTS_USAGE_TASK"));
  assert(THOUGHT_ACTION_TARGETS.includes("schedule") && THOUGHT_ACTION_TARGETS.includes("capabilities") && THOUGHT_ACTION_TARGETS.includes("vault") && THOUGHT_ACTION_TARGETS.includes("triggers"));
  assert(VEGA_SYSTEM_CAPABILITIES.includes("技能与MCP") && VEGA_SYSTEM_CAPABILITIES.includes("群聊(group)"));
});

test("thoughts: untouched default bots without any interaction do not auto-run thoughts until first interaction", async () => {
  const { store, engine } = await createFixture();
  try {
    const fresh = await engine.employee.create({ name: "热心市民小新用户" }, "u1");
    const chatBot = await engine.employee.create({ name: "热心市民小聊天" }, "u1");

    let clock = Date.parse("2026-12-01T10:00:00+08:00");
    const calls: string[] = [];
    const replies = [
      { kind: "chatter", text: "刚和主人搭上话，感觉今天状态不错。" },
      { kind: "daydream", text: "刚看到窗外云朵飘过去，觉得今天适合稳稳推进手头的活。" },
    ];
    (engine.providers as any).chat = async (_model: any, _system: string, _messages: any[], _tools: any, _signal: any, _emit: any, _session: any, _cacheKey: any, _defer: any, usage: any) => {
      const idx = calls.length;
      calls.push(`${usage?.employee}:${usage?.task}`);
      return {
        role: "assistant",
        calls: [{
          id: `c${idx + 1}`,
          name: "emit_thought",
          arguments: replies[idx] || { kind: "chatter", text: `第 ${idx + 1} 条随口念头。` },
        }],
      };
    };

    const thoughts = new EmployeeThoughts(engine, {
      intervalMs: 30 * 60_000,
      activeWindowMs: 2 * 60 * 60_000,
      jitterMs: 0,
      manualCooldownMs: 10_000,
      now: () => clock,
    });
    await thoughts.start();

    // Visiting a brand-new default bot (no instruction/tasks/memories/messages) must NOT arm auto thoughts.
    await thoughts.touchVisit(fresh.id, "u1");
    assert.equal(thoughts.isArmed(fresh.id), false);
    assert.deepEqual(thoughts.activeEmployeeIds(), []);

    const initialView = await thoughts.view(fresh.id, "u1");
    assert.equal(initialView.active, false);
    assert.equal(initialView.needsInteraction, true);
    assert.equal(initialView.nextDueAt, 0);
    assert.equal(initialView.activeUntil, 0);

    // Initial auto-seed & periodic tick must both make 0 LLM calls.
    thoughts.triggerInitialIfEmpty(fresh.id, "u1");
    await new Promise((resolve) => setTimeout(resolve, 20));
    clock += 45 * 60_000;
    await thoughts.tick();
    assert.equal(calls.length, 0);

    // Server restart recovery must also skip un-interacted bots even if lastVisitedAt is recent.
    thoughts.close();
    const restarted = new EmployeeThoughts(engine, {
      intervalMs: 30 * 60_000,
      activeWindowMs: 2 * 60 * 60_000,
      jitterMs: 0,
      manualCooldownMs: 10_000,
      now: () => clock,
    });
    await restarted.start();
    assert.deepEqual(restarted.activeEmployeeIds(), []);

    // Manual poke always works on a brand-new bot, and unlocks periodic thoughts afterwards.
    const poked = await restarted.poke(fresh.id, { userId: "u1" });
    assert.equal(poked.thought.source, "manual");
    assert.equal(poked.view.needsInteraction, false);
    assert.equal(poked.view.active, true);
    assert.equal(restarted.isArmed(fresh.id), true);
    assert.deepEqual(calls, [`${fresh.id}:${THOUGHTS_USAGE_TASK}`]);

    // First real chat message also unlocks periodic thoughts on another untouched bot.
    await restarted.touchVisit(chatBot.id, "u1");
    assert.equal(restarted.isArmed(chatBot.id), false);
    const emp = await engine.employee.for(chatBot.id);
    const session = await emp.chat("u1");
    await store.append(session.id, { role: "user", text: "你好" });
    await restarted.touchVisit(chatBot.id, "u1", { interacted: true });
    assert.equal(restarted.isArmed(chatBot.id), true);
    const afterChat = await restarted.view(chatBot.id, "u1");
    assert.equal(afterChat.needsInteraction, false);
    assert.equal(afterChat.active, true);

    clock += 31 * 60_000;
    await restarted.tick();
    assert.equal(calls.length, 2);

    restarted.close();
  } finally {
    await engine.close();
    await store.close();
  }
});

test("thoughts: deduplication rejects repeated feature suggestions, same task, and rephrased thoughts", async () => {
  const scheduleThought = {
    id: "th_1",
    kind: "suggestion" as const,
    text: "日程表还空着，顺手建一条工作日 17:30 的巡检吧：让 tapd 扫一遍指派给我的 PC 情报单，把状态和卡点汇总成一句话推给我，省得下班前临时翻单找进度。",
    actionTarget: "schedule" as const,
    actionLabel: "建个巡检",
    source: "auto" as const,
    createdAt: 1000,
  };
  // 1) Same feature suggestion rephrased with different time (with or without actionTarget)
  const dupScheduleWithTarget = findDuplicateThought(
    {
      kind: "suggestion",
      text: "日程栏一条都没有，等于全靠我记性。先建个工作日 11:30 的巡检：自动汇总进行中任务的进度和卡点，顺带提醒那两条待确认记忆该定论了。跑起来再干活，省得下午又靠猜。",
      actionTarget: "schedule",
      actionLabel: "建工作日巡检",
    },
    [scheduleThought],
  );
  assert(dupScheduleWithTarget, "duplicate schedule recommendation with same actionTarget is detected");

  const dupScheduleNoTarget = findDuplicateThought(
    {
      kind: "suggestion",
      text: "日程栏一条都没有，不如先建个工作日 11:30 的定时巡检汇总任务进度。",
    },
    [scheduleThought],
  );
  assert(dupScheduleNoTarget, "duplicate schedule recommendation without actionTarget is detected via feature topic");
  assert.equal(inferThoughtFeatureTopic({ kind: "suggestion", text: "去记忆库把那两条待确认记忆定论了吧" }), "memories");

  // 2) Same taskId is duplicate, while two distinct taskIds under schedule are allowed
  const taskThought1 = {
    id: "th_t1",
    kind: "upcoming" as const,
    text: "下午三点还要做发版检查，要不要提前十分钟先瞄一眼清单？",
    taskId: "task_1",
    actionTarget: "schedule" as const,
    source: "auto" as const,
    createdAt: 1000,
  };
  assert(
    findDuplicateThought({ kind: "upcoming", text: "快到发版点了，记得检查一下环境配置。", taskId: "task_1" }, [taskThought1]),
    "same taskId is treated as duplicate",
  );
  assert.equal(
    findDuplicateThought(
      { kind: "upcoming", text: "明天上午十点的客户周会资料也该提前过一遍了。", taskId: "task_2", actionTarget: "schedule" },
      [taskThought1],
    ),
    undefined,
    "distinct taskIds are allowed even when both point to schedule",
  );

  // 3) Rephrased daydream/chatter caught by bigram similarity; unrelated thought allowed
  const catThought = {
    id: "th_cat",
    kind: "daydream" as const,
    text: "刚突然在想，如果键盘空格键按下去会发出猫叫声，敲代码会不会更开心？",
    source: "auto" as const,
    createdAt: 1000,
  };
  assert(
    findDuplicateThought(
      { kind: "daydream", text: "突然想到，要是键盘空格键一按就发出猫叫，写代码会不会更有趣？" },
      [catThought],
    ),
    "near-duplicate daydream wording is detected",
  );
  assert.equal(
    findDuplicateThought(
      { kind: "chatter", text: "窗外好像适合喝一杯热拿铁，发呆三分钟也不算偷懒。" },
      [catThought, scheduleThought],
    ),
    undefined,
    "unrelated thought is allowed",
  );

  // 4) End-to-end retry & discard in EmployeeThoughts
  const { store, engine } = await createFixture();
  try {
    const e1 = await engine.employee.create({ name: "去重喵", instruction: "协助排查情报单" }, "u1");
    let clock = Date.parse("2026-12-01T10:00:00+08:00");
    const payloads: string[] = [];
    const responses: Array<Record<string, unknown>> = [
      // Poke 1: initial schedule suggestion
      {
        kind: "suggestion",
        text: "日程表还空着，顺手建一条工作日 17:30 的巡检吧：自动汇总指派给我的 PC 情报单进度。",
        actionTarget: "schedule",
        actionLabel: "建个巡检",
      },
      // Auto tick 1 attempt 1: duplicate schedule suggestion -> intercepted and retried!
      {
        kind: "suggestion",
        text: "日程栏一条都没有，先建个工作日 11:30 的巡检：汇总进行中任务的进度和卡点。",
        actionTarget: "schedule",
        actionLabel: "建工作日巡检",
      },
      // Auto tick 1 retry attempt 2: fresh memories suggestion -> accepted!
      {
        kind: "suggestion",
        text: "记忆库里还空荡荡的，把常用的汇报口径沉淀成固定记忆，后面就不用每次重说啦。",
        actionTarget: "memories",
        actionLabel: "整理记忆",
      },
      // Auto tick 2 attempt 1 & retry attempt 2: both duplicates -> silently skipped!
      {
        kind: "suggestion",
        text: "日程表还是空的，要不建个每日定时巡检吧？",
        actionTarget: "schedule",
      },
      {
        kind: "suggestion",
        text: "记忆库还没有沉淀固定口径，建议现在整理记忆。",
        actionTarget: "memories",
      },
      // Manual poke when both attempts are duplicates -> rejects with helpful error
      {
        kind: "suggestion",
        text: "日程表还空着，再建个工作日巡检吧。",
        actionTarget: "schedule",
      },
      {
        kind: "suggestion",
        text: "再建一条定时巡检提醒自己。",
        actionTarget: "schedule",
      },
    ];
    let respIdx = 0;
    (engine.providers as any).chat = async (_model: any, _system: string, messages: any[]) => {
      payloads.push(String(messages[0]?.text || ""));
      const args = responses[respIdx++] || { kind: "chatter", text: "兜底一条完全不一样的话。" };
      return {
        role: "assistant",
        calls: [{ id: `c${respIdx}`, name: "emit_thought", arguments: args }],
      };
    };

    const thoughts = new EmployeeThoughts(engine, {
      intervalMs: 30 * 60_000,
      activeWindowMs: 2 * 60 * 60_000,
      maxThoughts: 6,
      jitterMs: 0,
      manualCooldownMs: 10_000,
      now: () => clock,
    });
    await thoughts.start();

    const p1 = await thoughts.poke(e1.id, { userId: "u1" });
    assert.equal(p1.thought.actionTarget, "schedule");

    // Auto tick 1: first attempt repeats schedule -> retried with explicit rejection -> second attempt succeeds with memories
    clock += 31 * 60_000;
    await thoughts.tick();
    const afterTick1 = await thoughts.view(e1.id, "u1");
    assert.equal(afterTick1.thoughts.length, 2);
    assert.equal(afterTick1.thoughts[0].actionTarget, "memories");
    assert(payloads[1].includes("已有未处理思绪_严禁重复") && payloads[1].includes("已覆盖入口_勿再推荐"));
    assert(payloads[2].includes("上次草稿重复已拦截"));

    // Auto tick 2: both attempts duplicate -> skipped, still 2 thoughts
    clock += 31 * 60_000;
    await thoughts.tick();
    const afterTick2 = await thoughts.view(e1.id, "u1");
    assert.equal(afterTick2.thoughts.length, 2);

    // Manual poke: both attempts duplicate -> rejects without adding
    clock += 15_000;
    await assert.rejects(() => thoughts.poke(e1.id, { userId: "u1" }), /已有思绪重复/);
    assert.equal((await thoughts.view(e1.id, "u1")).thoughts.length, 2);

    thoughts.close();
  } finally {
    await engine.close();
    await store.close();
  }
});

test("thoughts: stops generating when max unhandled thoughts reached, and resumes after user handles or clears", async () => {
  const { store, engine } = await createFixture();
  try {
    const e1 = await engine.employee.create({ name: "限量兔", instruction: "跟进需求进度" }, "u1");
    let clock = Date.parse("2026-12-01T10:00:00+08:00");
    let llmCalls = 0;
    const distinctPool = [
      { kind: "chatter", text: "第一条：刚晒完太阳回来，桌面收拾得干干净净。" },
      { kind: "daydream", text: "第二条：如果鼠标滚轮能控制咖啡温度，冬天肯定超幸福。" },
      { kind: "reflection", text: "第三条：下次拆长任务前先列个三步验收清单会更稳妥。" },
      { kind: "suggestion", text: "第四条：可以把常用部署凭据放进密码本托管。", actionTarget: "vault", actionLabel: "打开密码本" },
    ];
    (engine.providers as any).chat = async () => {
      const item = distinctPool[llmCalls++] || { kind: "chatter", text: `第 ${llmCalls} 条全新念头。` };
      return {
        role: "assistant",
        calls: [{ id: `m${llmCalls}`, name: "emit_thought", arguments: item }],
      };
    };

    const thoughts = new EmployeeThoughts(engine, {
      intervalMs: 30 * 60_000,
      activeWindowMs: 4 * 60 * 60_000,
      maxThoughts: 2,
      jitterMs: 0,
      manualCooldownMs: 10_000,
      now: () => clock,
    });
    await thoughts.start();
    await thoughts.touchVisit(e1.id, "u1");

    // Generate #1
    clock += 31 * 60_000;
    await thoughts.tick();
    assert.equal(llmCalls, 1);
    const v1 = await thoughts.view(e1.id, "u1");
    assert.equal(v1.thoughts.length, 1);
    assert.equal(v1.maxThoughts, 2);
    assert.equal(v1.atLimit, false);
    assert.equal(thoughts.isArmed(e1.id), true);

    // Generate #2 -> reaches maxThoughts (2), timer automatically disarms!
    clock += 31 * 60_000;
    await thoughts.tick();
    assert.equal(llmCalls, 2);
    const vFull = await thoughts.view(e1.id, "u1");
    assert.equal(vFull.thoughts.length, 2);
    assert.equal(vFull.atLimit, true);
    assert.equal(vFull.nextDueAt, 0);
    assert.equal(thoughts.isArmed(e1.id), false);

    // Visiting again & advancing time while user hasn't handled thoughts -> 0 extra LLM calls!
    await thoughts.touchVisit(e1.id, "u1");
    assert.equal(thoughts.isArmed(e1.id), false);
    clock += 60 * 60_000;
    await thoughts.tick();
    assert.equal(llmCalls, 2);

    // Manual poke while full -> blocked before calling LLM (still 2 LLM calls)
    await assert.rejects(() => thoughts.poke(e1.id, { userId: "u1" }), /已达上限 2 条/);
    assert.equal(llmCalls, 2);

    // Restarting server while full -> still NOT armed
    thoughts.close();
    const restarted = new EmployeeThoughts(engine, {
      intervalMs: 30 * 60_000,
      activeWindowMs: 4 * 60 * 60_000,
      maxThoughts: 2,
      jitterMs: 0,
      manualCooldownMs: 10_000,
      now: () => clock,
    });
    await restarted.start();
    assert.equal(restarted.isArmed(e1.id), false);

    // User dismisses 1 thought -> frees a slot & resumes periodic generation!
    const afterDismiss = await restarted.removeThought(e1.id, vFull.thoughts[0].id, "u1");
    assert.equal(afterDismiss.thoughts.length, 1);
    assert.equal(afterDismiss.atLimit, false);
    assert(afterDismiss.nextDueAt > clock, "nextDueAt is scheduled again after freeing a slot");
    assert.equal(restarted.isArmed(e1.id), true);

    // After interval -> generates #3 and pauses again at limit (2)
    clock += 31 * 60_000;
    await restarted.tick();
    assert.equal(llmCalls, 3);
    const vFullAgain = await restarted.view(e1.id, "u1");
    assert.equal(vFullAgain.thoughts.length, 2);
    assert.equal(vFullAgain.atLimit, true);
    assert.equal(restarted.isArmed(e1.id), false);

    // User clears all thoughts -> frees all slots & resumes
    const afterClear = await restarted.clearThoughts(e1.id, "u1");
    assert.equal(afterClear.thoughts.length, 0);
    assert.equal(afterClear.atLimit, false);
    assert.equal(restarted.isArmed(e1.id), true);

    clock += 31 * 60_000;
    await restarted.tick();
    assert.equal(llmCalls, 4);
    assert.equal((await restarted.view(e1.id, "u1")).thoughts.length, 1);

    restarted.close();
  } finally {
    await engine.close();
    await store.close();
  }
});
