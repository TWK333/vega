import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Store } from "../server/core/store";
import { Engine } from "../server/core/engine";
import { Catalog } from "../server/core/catalog";
import { Subscriptions } from "../server/core/subscriptions";
import { Chrome } from "../server/core/chrome";
import { ChromeBridge } from "../server/core/chrome-bridge";
import { EmployeeThoughts, THOUGHTS_KIND, THOUGHTS_USAGE_TASK, VEGA_SYSTEM_CAPABILITIES, pickThoughtDirection } from "../server/core/thoughts";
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
    (engine.providers as any).chat = async (model: any, _system: string, messages: any[], _tools: any, _signal: any, _emit: any, _session: any, _cacheKey: any, _defer: any, usage: any) => {
      calls.push({ employee: usage?.employee, task: usage?.task, model: model.selection, userPayload: String(messages[0]?.text || "") });
      return {
        role: "assistant",
        calls: [{
          id: "c1",
          name: "emit_thought",
          arguments: {
            kind: "daydream",
            text: "刚突然在想，如果键盘空格键按下去会发出猫叫声，敲代码会不会更开心？",
            promptHint: "你刚才居然在想空格键发出猫叫声？",
          },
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
  assert(app.includes("['thoughts', '思绪']") && app.includes("<EmployeeThoughts") && app.includes("employee_thoughts") && app.includes("openThoughtAction"));
  assert(app.includes('params.push("passive=1")'), "background SSE refreshes mark passive=1 so idle bots can sleep");
  assert(app.includes('params.push("visit=1")') && app.includes('document.visibilityState === "visible"'), "only active visible visits opt in to waking thoughts");
  assert(app.includes('if (view.value === "employee" && !employeeSession.value) await loadEmployee(true);'), "SSE reconnect reload must be passive");
  assert(thoughtsVue.includes("dream-bubble") && thoughtsVue.includes("dream-trail") && thoughtsVue.includes("floating-orbit") && thoughtsVue.includes("bubble-action-btn"));
  assert(thoughtsVue.includes("?visit=1") && thoughtsVue.includes('document.visibilityState === "visible"') && thoughtsVue.includes("needsInteraction"));
  assert(apiRoute.includes('path[2] === "thoughts"') && apiRoute.includes('path[3] === "generate"'));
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
    (engine.providers as any).chat = async (_model: any, _system: string, _messages: any[], _tools: any, _signal: any, _emit: any, _session: any, _cacheKey: any, _defer: any, usage: any) => {
      calls.push(`${usage?.employee}:${usage?.task}`);
      return {
        role: "assistant",
        calls: [{
          id: "c1",
          name: "emit_thought",
          arguments: { kind: "chatter", text: "刚和主人搭上话，感觉今天状态不错。" },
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
