import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { EventEmitter } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { createApp, toNodeListener } from "h3";
import { Store } from "../server/core/store";
import { Engine } from "../server/core/engine";
import { Catalog } from "../server/core/catalog";
import { Subscriptions } from "../server/core/subscriptions";
import { Chrome } from "../server/core/chrome";
import { ChromeBridge } from "../server/core/chrome-bridge";
import { EventsSocket, WORLD_EPHEMERAL } from "../server/core/events-socket";
import { SseChannel, wire } from "../server/core/sse";
import { initialize, handleLockLost } from "../server/core/application";
import { eventAllowed } from "../server/core/http-auth";
import authMiddleware from "../server/middleware/auth";
import apiHandler from "../server/routes/api/[...path]";
import { estimate } from "../server/core/context";
import { Redactor, sleep } from "../server/core/util";
import { ensureSoul, initEmployeeSoul, observeTaskOutcome } from "../server/core/soul";
import { THOUGHTS_KIND } from "../server/core/thoughts";
import {
  TOWN_DAY_CYCLE_MS,
  computeTownClock,
  dayPhaseForHour,
  type NpcWorldState,
  type TownState,
} from "../shared/town-types";
import {
  EPISODIC_MAX_ENTRIES,
  NPC_WORLD_STATE_KIND,
  TOWN_CHAT_INJECT_COOLDOWN_MS,
  TOWN_CHAT_MAX_TOKENS,
  TOWN_STATE_KIND,
  appendEpisodicEntry,
  buildTownChatContext,
  containsSensitiveSecret,
  detectChatWorldIntent,
  extractSafeWorkFlavor,
  getEpisodicEntries,
  isSeriousWorkMessage,
  sanitizeTownText,
} from "../server/core/town-memory";
import {
  MAX_RUMOR_HOP,
  TownBudgetGovernor,
  diceSimilarity,
  isClicheLine,
  loadNpcBond,
  loadRumorBoard,
  propagateTownRumor,
  seedTownRumor,
} from "../server/core/town-drama";
import { TownSimulation, selectAutonomousIntent } from "../server/core/town-sim";

const u1 = { id: "u1", role: "operator" };
const u2 = { id: "u2", role: "operator" };
const uViewer = { id: "u3", role: "viewer" };

async function createTownFixture(opts?: { withModel?: boolean; now?: () => number }) {
  const store = await Store.open(":memory:");
  const engine = await Engine.create(
    store,
    new Catalog(store, new Subscriptions(store, "")),
    new Chrome(store, new ChromeBridge(), ""),
  );
  engine.employee.closed = true;
  if (opts?.now) {
    engine.town.close();
    engine.town = new TownSimulation(engine, { now: opts.now, encounterCooldownMs: 0 });
  }
  if (opts?.withModel !== false) {
    await store.put("config", {
      scenes: {
        lightweight: ["fixture/model"],
        coding: ["fixture/model"],
        computer: ["fixture/model"],
      },
      provider: {
        fixture: {
          api: "openai-completions",
          baseURL: "https://unused.test",
          models: {
            model: {
              modalities: { input: ["text", "image"] },
              limit: { context: 128000, output: 8192 },
            },
          },
        },
      },
    });
  } else {
    await store.put("config", { scenes: {}, provider: {} });
  }
  for (const [id, name, role] of [
    ["u1", "alice", "operator"],
    ["u2", "bob", "operator"],
    ["u3", "carol", "viewer"],
  ]) {
    await store.run("INSERT INTO web_users VALUES(?,?,?,?,?,?,?)", id, name, "x", role, 0, Date.now(), 0);
  }
  const makeEmp = async (name: string, owner = "u1") => (await engine.employee.create({ name }, owner)).id as string;
  const close = async () => {
    await engine.close();
    await store.close();
  };
  return { store, engine, makeEmp, close };
}

test("2-hour accelerated game-day clock advances 24 town hours per 2 real hours across all 5 day phases", () => {
  const anchor = Date.parse("2026-12-01T00:00:00Z");
  assert.equal(TOWN_DAY_CYCLE_MS, 2 * 60 * 60 * 1000);

  const c0 = computeTownClock(anchor, anchor);
  assert.equal(c0.townDay, 1);
  assert.equal(c0.townHour, 6);
  assert.equal(c0.dayPhase, "dawn");

  // +30 real mins = +6 town hours -> 12:00 day
  const c30m = computeTownClock(anchor, anchor + 30 * 60_000);
  assert.equal(c30m.townDay, 1);
  assert.equal(c30m.townHour, 12);
  assert.equal(c30m.dayPhase, "day");

  // +60 real mins = +12 town hours -> 18:00 dusk
  const c60m = computeTownClock(anchor, anchor + 60 * 60_000);
  assert.equal(c60m.townDay, 1);
  assert.equal(c60m.townHour, 18);
  assert.equal(c60m.dayPhase, "dusk");

  // +70 real mins = +14 town hours -> 20:00 evening
  const c70m = computeTownClock(anchor, anchor + 70 * 60_000);
  assert.equal(c70m.townHour, 20);
  assert.equal(c70m.dayPhase, "evening");

  // +85 real mins = +17 town hours -> 23:00 night
  const c85m = computeTownClock(anchor, anchor + 85 * 60_000);
  assert.equal(c85m.townHour, 23);
  assert.equal(c85m.dayPhase, "night");

  // +120 real mins (2h) = full cycle -> Day 2 06:00 dawn
  const c2h = computeTownClock(anchor, anchor + TOWN_DAY_CYCLE_MS);
  assert.equal(c2h.townDay, 2);
  assert.equal(c2h.townHour, 6);
  assert.equal(c2h.dayPhase, "dawn");

  assert.equal(dayPhaseForHour(2.5), "night");
  assert.equal(dayPhaseForHour(6.5), "dawn");
  assert.equal(dayPhaseForHour(14), "day");
  assert.equal(dayPhaseForHour(18.5), "dusk");
  assert.equal(dayPhaseForHour(21), "evening");
});

test("hard task preemption (sleeping > attention > running > talking_to_player) & zero tile {x,y} coords in persistence", async () => {
  let fakeNow = Date.parse("2026-12-01T10:00:00Z");
  const { store, engine, makeEmp, close } = await createTownFixture({ now: () => fakeNow });
  try {
    const empA = await makeEmp("小铁", "u1");
    const empB = await makeEmp("阿星", "u1");
    const group = await engine.groups.create(u1, { name: "星辉佣兵团", employees: [empA, empB] });

    // Initial snapshot registers semantic-only world state with NO tile x/y coordinates
    const snap0 = await engine.town.getSnapshot(u1, group.id);
    assert.equal(snap0.npcs.length, 2);
    for (const npc of snap0.npcs) {
      assert.equal("x" in (npc as any), false, "snapshot NPC must never expose tile x");
      assert.equal("y" in (npc as any), false, "snapshot NPC must never expose tile y");
      assert.equal("tile" in (npc as any), false, "snapshot NPC must never expose tile object");
    }
    const rawWorld = await store.object<NpcWorldState>(NPC_WORLD_STATE_KIND, `g:${group.id}:${empA}`);
    assert(rawWorld);
    assert.equal("x" in (rawWorld as any), false);
    assert.equal("y" in (rawWorld as any), false);
    assert.equal(typeof rawWorld.zone, "string");
    assert.equal(typeof rawWorld.activity, "string");

    // Verify DB Schema remains v6 untouched
    const versionRow = await store.one("SELECT value FROM settings WHERE name='schema'");
    assert.equal(Number(versionRow?.value), 6);

    // 1) Running task preempts autonomous state -> workshop / work_desk
    const workerA = await engine.employee.for(empA);
    await workerA.update((st) => {
      st.tasks.push({
        id: "t_run_1",
        text: "重构服务端核心模块",
        status: "running",
        createdAt: fakeNow - 60_000,
        profile: empA,
        cwd: ".",
        owner: { token: "", name: "alice" },
        group: { groupId: group.id, name: group.name, hop: 0, requester: { kind: "user", id: "u1", name: "alice" }, byOwner: true },
      });
    });
    await engine.town.tickGroup(group.id, fakeNow);
    let wA = await store.object<NpcWorldState>(NPC_WORLD_STATE_KIND, `g:${group.id}:${empA}`);
    assert.equal(wA?.priority, "task_running");
    assert.equal(wA?.zone, "workshop");
    assert.equal(wA?.activity, "work_desk");

    // 2) Waiting/approval task preempts running -> plaza / alert_help
    await workerA.update((st) => {
      st.tasks.push({
        id: "t_wait_1",
        text: "等待审批发布",
        status: "approval",
        createdAt: fakeNow,
        profile: empA,
        cwd: ".",
        owner: { token: "", name: "alice" },
        group: { groupId: group.id, name: group.name, hop: 0, requester: { kind: "user", id: "u1", name: "alice" }, byOwner: true },
      });
    });
    await engine.town.tickGroup(group.id, fakeNow + 1000);
    wA = await store.object<NpcWorldState>(NPC_WORLD_STATE_KIND, `g:${group.id}:${empA}`);
    assert.equal(wA?.priority, "task_attention");
    assert.equal(wA?.zone, "plaza");
    assert.equal(wA?.activity, "alert_help");

    // 3) Manual sleeping beats everything -> residence / sleeping_mode (distinct from nap)
    await workerA.update((st) => {
      st.sleeping = true;
    });
    await engine.town.tickGroup(group.id, fakeNow + 2000);
    wA = await store.object<NpcWorldState>(NPC_WORLD_STATE_KIND, `g:${group.id}:${empA}`);
    assert.equal(wA?.priority, "sleeping");
    assert.equal(wA?.zone, "residence");
    assert.equal(wA?.activity, "sleeping_mode");

    // 4) Private chat lock (`talking_to_player`) + zero-token Chat->World intent detector
    await engine.town.observePrivateChatStart(empB, fakeNow + 3000);
    let wB = await store.object<NpcWorldState>(NPC_WORLD_STATE_KIND, `g:${group.id}:${empB}`);
    assert.equal(wB?.priority, "talking_to_player");
    assert.equal(wB?.activity, "talking_to_player");

    const detected = detectChatWorldIntent("辛苦啦，先去酒馆歇会儿喝杯咖啡吧");
    assert.equal(detected?.zone, "tavern");
    assert.equal(detected?.activity, "sit_coffee");
    assert.equal(detectChatWorldIntent("Error: ECONNREFUSED 排查报错代码去酒馆"), undefined, "serious debug messages must not trigger whimsical walk intent");

    await engine.town.observePrivateChatEnd(empB, "辛苦啦，先去酒馆歇会儿喝杯咖啡吧", fakeNow + 4000);
    wB = await store.object<NpcWorldState>(NPC_WORLD_STATE_KIND, `g:${group.id}:${empB}`);
    assert.equal(wB?.zone, "tavern");
    assert.equal(wB?.activity, "sit_coffee");
    assert.equal(wB?.priority, "autonomous");

    // 5) Rain shelters outdoor NPCs into indoor zones in pure Utility AI
    const soulB = await ensureSoul(store, empB, fakeNow);
    const rainyPick = selectAutonomousIntent({
      employeeId: empB,
      soul: soulB,
      mood: "content",
      moodValence: 5,
      moodArousal: 0,
      needs: { energy: 70, social: 40, focus: 55, curiosity: 50 },
      townHour: 15,
      weather: "rain",
      activeEvent: null,
      hasTrophies: false,
    });
    assert(["tavern", "library", "workshop", "residence"].includes(rainyPick.zone), `rain should shelter NPC indoors, got ${rainyPick.zone}`);
  } finally {
    await close();
  }
});

test("Tier 1 episodic ring (16/24h), change-gated private chat injection (<=180 tokens), zero frozenSystem mutation & task/group isolation", async () => {
  let fakeNow = Date.parse("2026-12-01T12:00:00Z");
  const { store, engine, makeEmp, close } = await createTownFixture({ now: () => fakeNow });
  try {
    const empId = await makeEmp("小羽", "u1");
    const group = await engine.groups.create(u1, { name: "织星测试镇", employees: [empId] });
    await engine.town.getSnapshot(u1, group.id);

    // Push 20 entries: ring buffer must cap at 16 & expire old ones
    for (let i = 0; i < 20; i++) {
      await appendEpisodicEntry(
        store,
        empId,
        { groupId: group.id, kind: "activity", zone: "tavern", summary: `在星辉酒馆喝第 ${i + 1} 杯拿铁` },
        { now: fakeNow + i * 1000 },
      );
    }
    const entries = await getEpisodicEntries(store, empId, { now: fakeNow + 25_000, groupId: group.id });
    assert.equal(entries.length, EPISODIC_MAX_ENTRIES);
    assert.match(entries[0].summary, /第 20 杯/);

    // 1) First injection succeeds and stays <= 180 tokens
    const first = await buildTownChatContext(store, {
      employeeId: empId,
      sessionId: "sess_private_1",
      userText: "最近镇上怎么样呀？",
      now: fakeNow + 30_000,
    });
    assert(first.length > 0, "first private turn should inject town context");
    assert(estimate(first) <= TOWN_CHAT_MAX_TOKENS, `token estimate ${estimate(first)} exceeded ${TOWN_CHAT_MAX_TOKENS}`);

    // 2) Rapid turn 1 minute later with NO zone/episodic/rumor change -> change-gated to empty!
    const rapid = await buildTownChatContext(store, {
      employeeId: empId,
      sessionId: "sess_private_1",
      userText: "那你晚点想喝啥？",
      now: fakeNow + 90_000,
    });
    assert.equal(rapid, "", "unchanged rapid turn within 15 min must be change-gated to empty string");

    // 3) New episodic event breaks change-gate immediately!
    await appendEpisodicEntry(
      store,
      empId,
      { groupId: group.id, kind: "encounter", zone: "plaza", summary: "在喷泉广场偶遇搭档聊起新悬赏" },
      { now: fakeNow + 100_000 },
    );
    const afterEvent = await buildTownChatContext(store, {
      employeeId: empId,
      sessionId: "sess_private_1",
      userText: "刚才干嘛去了？",
      now: fakeNow + 110_000,
    });
    assert(afterEvent.includes("喷泉广场偶遇"), "new episodic entry should unlock change-gate");
    assert(estimate(afterEvent) <= TOWN_CHAT_MAX_TOKENS);

    // 4) After >=15 minutes cooldown, re-injects even without new entries
    const afterCooldown = await buildTownChatContext(store, {
      employeeId: empId,
      sessionId: "sess_private_1",
      userText: "回来啦",
      now: fakeNow + 110_000 + TOWN_CHAT_INJECT_COOLDOWN_MS + 1000,
    });
    assert(afterCooldown.length > 0, "should re-inject after 15-min cooldown");

    // 5) Serious work message thins town context cleanly
    assert.equal(isSeriousWorkMessage("TypeError: Cannot read properties of undefined 帮我排查报错"), true);
    const seriousCtx = await buildTownChatContext(store, {
      employeeId: empId,
      sessionId: "sess_private_serious",
      userText: "线上 502 报错了，帮我排查一下日志",
      now: fakeNow + 120_000,
    });
    assert(seriousCtx.includes("不必主动扯小镇日常"), "serious work prompt should thin whimsical tone");

    // 6) Real Engine.submitChat integration: private 1v1 chat injects dynamically (never frozenSystem),
    // while group chat and task sessions NEVER receive town context!
    const seenCalls: Array<{ sessionId: string; system: string; messages: any[] }> = [];
    engine.providers.chat = (async (_model: any, system: string, messages: any[], _tools: any, _sig: any, _emit: any, key: string) => {
      seenCalls.push({ sessionId: key, system, messages: JSON.parse(JSON.stringify(messages)) });
      return { role: "assistant", model: "fixture/model", text: "收到，明白啦！" };
    }) as any;

    const worker = await engine.employee.for(empId);
    const privateSession = await worker.chat("u1");
    const privateSessionId = privateSession.id;
    await engine.submitChat(privateSessionId, { role: "user", text: "今天在镇上过得怎么样？", actorId: "u1" });
    for (let i = 0; i < 200 && engine.active.size > 0; i++) await sleep(5);

    const privCall = seenCalls.find((c) => c.sessionId === privateSessionId);
    assert(privCall, "private chat should invoke model");
    const privSessionAfter = await store.session(privateSessionId);
    assert(!privSessionAfter.frozenSystem?.includes("此刻织星镇正值"), "town context MUST NEVER touch frozenSystem");
    const privDynamicText = privCall.messages.filter((m) => m.runtime === "dynamic").map((m) => m.text).join("\n");
    assert(privDynamicText.includes("此刻织星镇正值"), "private 1v1 chat dynamic tail should include town context");

    // Task session MUST NOT receive town context
    const taskSession = await store.newSession({
      title: "真实任务会话",
      ownerId: "u1",
      employeeId: empId,
      taskId: "t_iso_1",
      scene: "lightweight",
    });
    await engine.submitChat(taskSession.id, { role: "user", text: "执行任务排查", actorId: "u1" });
    for (let i = 0; i < 200 && engine.active.size > 0; i++) await sleep(5);
    const taskCall = seenCalls.find((c) => c.sessionId === taskSession.id);
    assert(taskCall);
    const taskDynamicText = taskCall.messages.filter((m) => m.runtime === "dynamic").map((m) => m.text).join("\n");
    assert(!taskDynamicText.includes("此刻织星镇正值"), "task session MUST NEVER receive town context");

    // Group session MUST NOT receive town context
    await engine.groups.send(u1, group.id, { text: "@小羽 大家看下这个问题" });
    for (let i = 0; i < 200 && seenCalls.length < 3; i++) await sleep(10);
    for (let i = 0; i < 200 && engine.active.size > 0; i++) await sleep(5);
    const groupCall = seenCalls.find((c) => c.sessionId !== privateSessionId && c.sessionId !== taskSession.id);
    assert(groupCall);
    const groupDynamicText = groupCall.messages.filter((m) => m.runtime === "dynamic").map((m) => m.text).join("\n");
    assert(!groupDynamicText.includes("此刻织星镇正值"), "group session MUST NEVER receive private town context");
  } finally {
    await close();
  }
});

test("asymmetric npc-bond, 1-call encounter drama, 3-hop rumor mutation cap, secret redaction & zero-number dossier", async () => {
  let fakeNow = Date.parse("2026-12-01T14:00:00Z");
  const { store, engine, makeEmp, close } = await createTownFixture({ now: () => fakeNow });
  try {
    const empA = await makeEmp("阿墨", "u1");
    const empB = await makeEmp("林夏", "u1");
    const empC = await makeEmp("顾青", "u1");
    const empD = await makeEmp("周舟", "u1");
    const empE = await makeEmp("苏苏", "u1");
    const group = await engine.groups.create(u1, { name: "八卦试验镇", employees: [empA, empB, empC, empD, empE] });
    await engine.town.getSnapshot(u1, group.id);

    // 1) Secret redaction guard on rumor seeding & sanitizeTownText
    const vaultRedactor = new Redactor();
    vaultRedactor.add("MY_SUPER_VAULT_SECRET_999");
    assert.equal(containsSensitiveSecret("token=sk-1234567890abcdef123456"), true);
    assert.equal(containsSensitiveSecret("Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abc12345"), true);
    assert.equal(containsSensitiveSecret("验证码: 482910"), true);
    const cleaned = sanitizeTownText("刚用 MY_SUPER_VAULT_SECRET_999 和 api_key=sk-1234567890abcdef123456 跑测试", 100, vaultRedactor);
    assert(!cleaned.includes("MY_SUPER_VAULT_SECRET_999"));
    assert(!cleaned.includes("sk-1234567890abcdef123456"));

    const flavor = extractSafeWorkFlavor({
      title: "Fix 502 error using password=supersecret",
      text: "https://internal.corp/admin?token=sk-1234567890abcdef123456",
    });
    assert.equal(flavor.icon, "bug_jar");
    assert(!flavor.safeEvent.includes("supersecret"));
    assert(!flavor.safeEvent.includes("internal.corp"));

    // Seed rumor with secret payload -> raw secret MUST be stripped/replaced!
    const secretRumor = await seedTownRumor(store, {
      groupId: group.id,
      truthSeed: "阿墨用 password=topsecret123 和 sk-1234567890abcdef123456 修好了接口",
      flavorTag: "捉虫攻关",
      subjectEmployeeId: empA,
      now: fakeNow,
    });
    assert(secretRumor);
    assert(!secretRumor.truthSeed.includes("topsecret123"));
    assert(!secretRumor.truthSeed.includes("sk-1234567890"));
    assert.equal(secretRumor.holders[empA].hop, 0, "subject holds hop=0 truth");

    // 2) 3-hop rumor mutation cap: A(0) -> B(1) -> C(2) -> D(3) -> E(BLOCKED!)
    const p1 = await propagateTownRumor(store, {
      groupId: group.id,
      rumorId: secretRumor.id,
      fromEmployeeId: empA,
      toEmployeeId: empB,
      mutatedText: "听说阿墨在工坊三下五除二捉住了大怪虫",
      now: fakeNow + 1000,
    });
    assert.equal(p1?.hop, 1);

    const p2 = await propagateTownRumor(store, {
      groupId: group.id,
      rumorId: secretRumor.id,
      fromEmployeeId: empB,
      toEmployeeId: empC,
      mutatedText: "传到广场变成阿墨徒手驯服了一整窝电子怪虫",
      now: fakeNow + 2000,
    });
    assert.equal(p2?.hop, 2);

    const p3 = await propagateTownRumor(store, {
      groupId: group.id,
      rumorId: secretRumor.id,
      fromEmployeeId: empC,
      toEmployeeId: empD,
      mutatedText: "三手版本已经传成阿墨一招秒杀工坊机械巨龙",
      now: fakeNow + 3000,
    });
    assert.equal(p3?.hop, MAX_RUMOR_HOP);

    // Hop 4 MUST be rejected!
    const p4 = await propagateTownRumor(store, {
      groupId: group.id,
      rumorId: secretRumor.id,
      fromEmployeeId: empD,
      toEmployeeId: empE,
      mutatedText: "第四跳不应该发生",
      now: fakeNow + 4000,
    });
    assert.equal(p4, undefined, "rumor propagation MUST hard-cap at hop 3");

    // Subject A still keeps hop=0 truth!
    const board = await loadRumorBoard(store, group.id, fakeNow + 5000);
    const storedRumor = board.rumors.find((r) => r.id === secretRumor.id)!;
    assert.equal(storedRumor.maxHopReached, 3);
    assert.equal(storedRumor.holders[empA].hop, 0);
    assert.equal(storedRumor.holders[empA].versionText, storedRumor.truthSeed);

    // 3) 1-call LLM encounter produces dialogue + asymmetric bond impressions + emits npc_encounter_script
    let llmCalls = 0;
    engine.providers.chat = (async () => {
      llmCalls++;
      return {
        role: "assistant",
        calls: [
          {
            id: "c_enc",
            name: "emit_encounter",
            arguments: {
              lines: [
                { speakerId: empA, text: "林夏，酒馆刚换了新豆子，你还不来尝一口？", emote: "coffee" },
                { speakerId: empB, text: "嘴上嫌苦的人明明自己续了两杯吧！", emote: "sparkle" },
                { speakerId: empA, text: "咳，我那是帮老板做品质验收。", emote: "sweat" },
              ],
              deltaA: 4,
              deltaB: 7,
              impressionA: "嘴上爱揭我老底，其实挺靠谱",
              impressionB: "嘴硬心软的咖啡同好，超有意思",
              momentSummary: "在星辉酒馆围绕新咖啡豆互相拆台",
            },
          },
        ],
      };
    }) as any;

    const emitted: any[] = [];
    engine.events.on("event", (e) => emitted.push(e));

    const town = await engine.town.ensureTownState(group.id, fakeNow);
    const wA = await engine.town.ensureNpcWorld(group.id, empA, fakeNow);
    const wB = await engine.town.ensureNpcWorld(group.id, empB, fakeNow);
    wA.zone = "tavern";
    wB.zone = "tavern";
    await store.save(NPC_WORLD_STATE_KIND, `g:${group.id}:${empA}`, wA);
    await store.save(NPC_WORLD_STATE_KIND, `g:${group.id}:${empB}`, wB);

    const script = await engine.town.drama.generateEncounter({
      groupId: group.id,
      town,
      townHour: 15,
      actorA: { employeeId: empA, name: "阿墨", soul: await ensureSoul(store, empA, fakeNow), mood: "playful", world: wA },
      actorB: { employeeId: empB, name: "林夏", soul: await ensureSoul(store, empB, fakeNow), mood: "warm", world: wB },
      paused: false,
      userId: "u1",
      verifyState: (exp) => engine.town.verifyStateVersions(group.id, exp),
      onTokensUsed: async () => {},
    });
    assert.equal(llmCalls, 1, "encounter must be generated in 1 single lightweight LLM call");
    assert(script && script.source === "llm" && script.lines.length === 3);
    assert(emitted.some((e) => e.type === "npc_encounter_script" && e.data?.script?.id === script.id));

    // Verify asymmetric views persisted in objects("npc-bond")
    const bond = await loadNpcBond(store, group.id, empA, empB);
    assert(bond);
    assert.notEqual(bond.views[empA].affinity, bond.views[empB].affinity, "asymmetric bond affinities should differ");
    assert.equal(bond.views[empA].impression, "嘴上爱揭我老底，其实挺靠谱");
    assert.equal(bond.views[empB].impression, "嘴硬心软的咖啡同好，超有意思");

    // 4) Zero-number Co-op Journal & NPC Dossier (NO raw affinity/valence/arousal/personality IDs!)
    await initEmployeeSoul(store, empA, "u1", fakeNow - 5 * 86_400_000);
    await observeTaskOutcome(store, { employeeId: empA, ownerId: "u1", userId: "u1", outcome: "done", now: fakeNow });
    const dossier = await engine.town.getNpcDossier(u1, group.id, empA);
    const json = JSON.stringify(dossier);
    assert(!json.includes('"affinity"'), "dossier MUST NEVER leak raw affinity");
    assert(!json.includes('"valence"'), "dossier MUST NEVER leak raw valence");
    assert(!json.includes('"arousal"'), "dossier MUST NEVER leak raw arousal");
    assert(!json.includes('"personality"'), "dossier MUST NEVER leak raw personality enum");
    assert(dossier.coopJournal.length >= 2, "coopJournal should list event-driven milestones");
    assert.equal(dossier.npcRelations.length, 1);
    assert.equal(dossier.npcRelations[0].myImpression, "嘴上爱揭我老底，其实挺靠谱");
    assert.equal(dossier.npcRelations[0].theirImpression, "嘴硬心软的咖啡同好，超有意思");
    assert(dossier.episodicHighlights.length >= 1);
  } finally {
    await close();
  }
});

test("stateVersion optimistic lock drops stale in-flight drama without emitting or writing state", async () => {
  let fakeNow = Date.parse("2026-12-01T15:00:00Z");
  const { store, engine, makeEmp, close } = await createTownFixture({ now: () => fakeNow });
  try {
    const empA = await makeEmp("阿蓝", "u1");
    const empB = await makeEmp("阿橙", "u1");
    const group = await engine.groups.create(u1, { name: "并发防撕裂镇", employees: [empA, empB] });
    await engine.town.getSnapshot(u1, group.id);

    const town = await engine.town.ensureTownState(group.id, fakeNow);
    const wA = await engine.town.ensureNpcWorld(group.id, empA, fakeNow);
    const wB = await engine.town.ensureNpcWorld(group.id, empB, fakeNow);

    let releaseLlm!: () => void;
    const llmStarted = new Promise<void>((yes) => {
      engine.providers.chat = (async () => {
        yes();
        await new Promise<void>((r) => { releaseLlm = r; });
        return {
          role: "assistant",
          calls: [
            {
              id: "c_stale",
              name: "emit_encounter",
              arguments: {
                lines: [
                  { speakerId: empA, text: "喷泉边风景真不错，刚才那单挺顺手", emote: "sparkle" },
                  { speakerId: empB, text: "那是，咱俩配合从来没掉过链子", emote: "fire" },
                ],
                momentSummary: "过期剧场不应落库",
              },
            },
          ],
        };
      }) as any;
    });

    const emitted: any[] = [];
    engine.events.on("event", (e) => {
      if (e.type === "npc_encounter_script") emitted.push(e);
    });

    const pending = engine.town.drama.generateEncounter({
      groupId: group.id,
      town,
      townHour: 15,
      actorA: { employeeId: empA, name: "阿蓝", soul: await ensureSoul(store, empA, fakeNow), mood: "content", world: wA },
      actorB: { employeeId: empB, name: "阿橙", soul: await ensureSoul(store, empB, fakeNow), mood: "content", world: wB },
      paused: false,
      userId: "u1",
      verifyState: (exp) => engine.town.verifyStateVersions(group.id, exp),
      onTokensUsed: async () => {},
    });

    await llmStarted;
    // While LLM is in-flight, player opens 1v1 chat with empA -> bumps stateVersion + sets talking_to_player!
    await engine.town.observePrivateChatStart(empA, fakeNow + 500);
    releaseLlm();

    const result = await pending;
    assert.equal(result, undefined, "stale drama MUST be silently dropped on stateVersion mismatch");
    assert.equal(emitted.length, 0, "dropped drama MUST NOT emit SSE event");
    assert.equal(await loadNpcBond(store, group.id, empA, empB), undefined, "dropped drama MUST NOT write npc-bond");
    const epA = await getEpisodicEntries(store, empA, { now: fakeNow + 1000, groupId: group.id });
    assert(!epA.some((e) => e.summary.includes("过期剧场")), "dropped drama MUST NOT write npc-episodic");
  } finally {
    await close();
  }
});

test("budget governor (vivid 100K/day default, off/eco/standard/vivid), idle=0 tokens, anti-cliché, Dice dedup & silent template fallback", async () => {
  let fakeNow = Date.parse("2026-12-01T16:00:00Z");
  const { engine, makeEmp, close } = await createTownFixture({ withModel: false, now: () => fakeNow });
  try {
    const empA = await makeEmp("小茶", "u1");
    const empB = await makeEmp("小咖", "u1");
    const group = await engine.groups.create(u1, { name: "零模型降级镇", employees: [empA, empB] });

    // Default vividness is vivid (100K tokens/day) and residentMode is auto
    const snap = await engine.town.getSnapshot(u1, group.id);
    assert.equal(snap.town.vividness, "vivid");
    assert.equal(snap.town.residentMode, "auto");
    assert.equal(snap.town.showResidents, true);
    assert.equal(snap.town.budget.dailyCap, 100_000);
    assert.equal(snap.town.budget.hasLightweightModel, false);

    // Budget governor unit assertions
    const gov = new TownBudgetGovernor();
    const mockTown: TownState = await engine.town.ensureTownState(group.id, fakeNow);
    assert.equal(gov.canSpend(mockTown, 500, { hasLightweightModel: true, paused: true, now: fakeNow }).ok, false, "paused/idle spends 0 tokens");
    assert.equal(gov.canSpend(mockTown, 500, { hasLightweightModel: false, paused: false, now: fakeNow }).ok, false, "no lightweight model -> fallback");
    assert.equal(gov.canSpend(mockTown, 500, { hasLightweightModel: true, paused: false, now: fakeNow }).ok, true);

    gov.recordUsage(mockTown, 99_800, fakeNow);
    assert.equal(gov.canSpend(mockTown, 500, { hasLightweightModel: true, paused: false, bypassCooldown: true, now: fakeNow }).ok, false, "daily cap enforced");

    // Switching tiers & residentMode (and backwards-compatible showResidents) updates cleanly
    const ecoView = await engine.town.updateSettings(u1, group.id, { vividness: "eco", showResidents: false });
    assert.equal(ecoView.vividness, "eco");
    assert.equal(ecoView.showResidents, false);
    assert.equal(ecoView.residentMode, "off");
    assert.equal(ecoView.budget.dailyCap, 15_000);

    const allResView = await engine.town.updateSettings(u1, group.id, { residentMode: "all" });
    assert.equal(allResView.residentMode, "all");
    assert.equal(allResView.showResidents, true);
    const autoResView = await engine.town.updateSettings(u1, group.id, { residentMode: "auto" });
    assert.equal(autoResView.residentMode, "auto");
    assert.equal(autoResView.showResidents, true);

    // Viewport classic/hidden pauses simulation (0 tokens)
    const vpHidden = engine.town.reportViewport("u1", group.id, { hidden: true, mode: "town" });
    assert.equal(vpHidden.paused, true);
    const vpClassic = engine.town.reportViewport("u1", group.id, { hidden: false, mode: "classic" });
    assert.equal(vpClassic.paused, true);
    const vpActive = engine.town.reportViewport("u1", group.id, { hidden: false, mode: "town", visibleZones: ["tavern"] });
    assert.equal(vpActive.paused, false);
    assert.equal(engine.town.isActorInViewport(group.id, empA, "tavern", fakeNow), true);
    assert.equal(engine.town.isActorInViewport(group.id, empA, "altar", fakeNow), false);

    // Silent fallback to rich templates when no lightweight model is configured!
    const topic = await engine.town.startTavernTopic(u1, group.id, { prompt: "要不要给工坊加一台咖啡机？" });
    assert.equal(topic.source, "template");
    assert(topic.turns.length >= 2);
    assert(topic.consensusHint && topic.consensusHint.length > 0);

    // Anti-cliché & 2-gram Dice similarity checks
    assert.equal(isClicheLine("你好呀！"), true);
    assert.equal(isClicheLine("今天天气真好，一起加油吧"), true);
    assert.equal(isClicheLine("老麦今天这壶手冲香气飘出半条街了"), false);
    assert(diceSimilarity("在星辉酒馆喝一杯深烘手冲咖啡", "在星辉酒馆喝一杯深烘手冲拿铁") >= 0.7);
    assert(diceSimilarity("在星辉酒馆喝咖啡", "在飞艇港看星光烟花") < 0.2);
  } finally {
    await close();
  }
});

test("side quests (1-step binary choice), trophies (real task anchor), reverse quests, offline chronicle & world events", async () => {
  let fakeNow = Date.parse("2026-12-01T08:00:00Z");
  const { store, engine, makeEmp, close } = await createTownFixture({ withModel: false, now: () => fakeNow });
  try {
    const empA = await makeEmp("小橘", "u1");
    const empB = await makeEmp("小风", "u1");
    const group = await engine.groups.create(u1, { name: "全玩法测试镇", employees: [empA, empB] });

    const events: any[] = [];
    engine.events.on("event", (e) => events.push(e));

    // Seed a useful thought in thoughts.ts -> surfaced as reverseQuest lightbulb!
    await store.save(THOUGHTS_KIND, empA, {
      version: 1,
      employeeId: empA,
      autoEnabled: true,
      lastVisitedAt: fakeNow,
      lastGeneratedAt: fakeNow,
      lastManualAt: 0,
      nextDueAt: 0,
      dailyDate: "2026-12-01",
      dailyAutoCount: 1,
      thoughts: [
        {
          id: "th_rev_1",
          kind: "suggestion",
          text: "可以给每周一早上的巡检加一条定时日程，这样我就不会漏掉啦",
          promptHint: "帮我建一个每周一早上的巡检定时",
          actionTarget: "schedule",
          actionLabel: "去建定时",
          source: "auto",
          createdAt: fakeNow,
        },
      ],
    });

    const snap = await engine.town.getSnapshot(u1, group.id);
    const npcA = snap.npcs.find((n) => n.employeeId === empA);
    assert.equal(npcA?.reverseQuest?.thoughtId, "th_rev_1");
    assert.equal(npcA?.reverseQuest?.actionTarget, "schedule");

    // 1) B-track Side Quest -> awaiting_choice MUST NEVER trigger alert_help (strictly for real waiting/approval tasks!)
    const sq = await engine.town.createSideQuest(u1, group.id, { templateIndex: 0, assignedEmployeeIds: [empA, empB] });
    assert.equal(sq.status, "awaiting_choice");
    assert.equal(sq.dilemma?.options.length, 2);
    await engine.town.tickGroup(group.id, fakeNow + 500);
    const snapDuringSq = await engine.town.getSnapshot(u1, group.id);
    const npcDuringSq = snapDuringSq.npcs.find((n) => n.employeeId === empA);
    assert.equal(npcDuringSq?.priority, "side_quest");
    assert.notEqual(npcDuringSq?.activity, "alert_help", "B-track side quest MUST NEVER trigger alert_help");
    assert.ok(npcDuringSq?.activity === "idle" || npcDuringSq?.activity === "stroll");
    const resolved = await engine.town.chooseSideQuestOption(u1, group.id, sq.id, "b");
    assert.equal(resolved.quest.status, "completed");
    assert.equal(resolved.quest.chosenOption, "b");
    assert(resolved.quest.outcome?.story);
    assert(resolved.trophy && resolved.trophy.icon === "cat_plush");
    assert(events.some((e) => e.type === "town_side_quest" && e.data?.quest?.status === "completed"));
    assert(events.some((e) => e.type === "town_trophy" && e.data?.trophy?.id === resolved.trophy!.id));

    // 2) Work-to-Town Trophy anchored to a real completed task (deduplicated by taskId)
    const workerA = await engine.employee.for(empA);
    await workerA.update((st) => {
      st.tasks.push({
        id: "t_real_web_1",
        title: "制作像素风仪表盘网页",
        text: "制作前端 HTML 可视化仪表盘",
        status: "done",
        preview: { url: "/preview/demo" },
        createdAt: fakeNow - 20 * 60_000,
        finishedAt: fakeNow,
        profile: empA,
        cwd: ".",
        owner: { token: "", name: "alice" },
        group: { groupId: group.id, name: group.name, hop: 0, requester: { kind: "user", id: "u1", name: "alice" }, byOwner: true },
      });
    });
    const tr1 = await engine.town.claimTrophy(u1, group.id, { taskId: "t_real_web_1" });
    assert.equal(tr1.icon, "web_frame");
    assert.equal(tr1.taskId, "t_real_web_1");
    assert.equal(tr1.source, "real_task");
    const trDup = await engine.town.claimTrophy(u1, group.id, { taskId: "t_real_web_1" });
    assert.equal(trDup.id, tr1.id, "claiming trophy twice for same taskId should deduplicate");

    // 3) Offline fast-forward (>= 2h offline) generates 《织星镇晨报》 and writes involved NPCs' episodic ring!
    fakeNow += 3 * 60 * 60_000; // jump 3 real hours
    const snapBack = await engine.town.getSnapshot(u1, group.id);
    assert(snapBack.latestChronicle, "returning after 3 real hours should publish a Morning Chronicle");
    assert.equal(snapBack.unreadChronicle, true);
    assert(snapBack.latestChronicle.items.length >= 2);
    const involvedId = snapBack.latestChronicle.items[0].involvedEmployeeIds[0];
    if (involvedId) {
      const ep = await getEpisodicEntries(store, involvedId, { now: fakeNow, groupId: group.id });
      assert(ep.some((e) => e.kind === "chronicle"), "chronicle item must sync into involved NPC's episodic ring");
    }
    const readChronicles = await engine.town.getChronicles(u1, group.id, { markRead: true });
    assert(readChronicles.length >= 1);

    // 4) Upstream API outage storm -> mist_outage (`storm_fog`)
    engine.town.reportViewport("u1", group.id, { hidden: false, mode: "town" });
    assert.equal(await engine.town.observeUpstreamError({ status: 429, message: "rate limit" }, fakeNow), false);
    assert.equal(await engine.town.observeUpstreamError({ status: 503, message: "upstream unavailable" }, fakeNow + 10_000), true);
    const afterStorm = await engine.town.ensureTownState(group.id, fakeNow + 10_000);
    assert.equal(afterStorm.activeEvent?.kind, "mist_outage");
    assert.equal(afterStorm.weather, "storm_fog");

    // 5) 3 consecutive task completions -> Harvest Fireworks (`harvest_fireworks`)
    for (let i = 1; i <= 3; i++) {
      const tid = `t_combo_${i}`;
      await workerA.update((st) => {
        st.tasks.push({
          id: tid,
          title: `连捷金单 ${i}`,
          text: `修复第 ${i} 个问题`,
          status: "running",
          createdAt: fakeNow + i * 1000,
          profile: empA,
          cwd: ".",
          owner: { token: "", name: "alice" },
          group: { groupId: group.id, name: group.name, hop: 0, requester: { kind: "user", id: "u1", name: "alice" }, byOwner: true },
        });
      });
      await engine.town.observeEmployeeChanged(empA, fakeNow + i * 1000 + 100);
      await workerA.update((st) => {
        const t = st.tasks.find((x) => x.id === tid)!;
        t.status = "done";
        t.finishedAt = fakeNow + i * 1000 + 500;
      });
      await engine.town.observeEmployeeChanged(empA, fakeNow + i * 1000 + 500);
    }
    const afterCombo = await engine.town.ensureTownState(group.id, fakeNow + 5000);
    assert.equal(afterCombo.activeEvent?.kind, "harvest_fireworks");
    assert.equal(afterCombo.activeEvent?.effect, "fireworks");
  } finally {
    await close();
  }
});

test("SSE WORLD_EPHEMERAL skips replay log & respects town subscribe filter while reliable drama replays cleanly", async () => {
  assert(WORLD_EPHEMERAL.has("npc_intent"));
  assert(!WORLD_EPHEMERAL.has("npc_encounter_script"));

  const principals: Record<string, any> = {
    a: { hash: "h-a", user: { id: "u1", role: "operator" }, csrf: "c1" },
  };
  const auth = {
    events: new EventEmitter(),
    authenticate: (t: string) => principals[t] || null,
    resolveHash: (h: string) => Object.values(principals).find((p) => p.hash === h) || null,
  };
  const engine = { events: new EventEmitter() };
  const hub = new EventsSocket(engine as any, auth as any, () => true, { heartbeatMs: 3600000, coalesceMs: 5 });

  const openClient = async (query = "") => {
    const p = principals.a;
    const { ticket } = await hub.ticket(p);
    const request = {
      url: "http://local/api/events?ticket=" + ticket + query,
      headers: new Headers({ origin: "http://local", cookie: "vega_session=a" }),
    };
    await hub.authorize(request, true);
    const channel = new SseChannel({ lanes: 3 });
    const sent: any[] = [];
    const state = { buffered: 0 };
    const sink = () => ({
      write(chunk: string) {
        for (const block of chunk.split("\n\n")) {
          if (block.startsWith("data: ")) sent.push(JSON.parse(block.slice(6)));
        }
        return true;
      },
      end() {},
      buffered: () => state.buffered,
      onclose() {},
    });
    channel.attach(0, sink());
    const socket = wire(channel, request);
    await hub.open(socket, p);
    return { sent, state, channel };
  };

  try {
    const watchingTown = await openClient("&town=g1");
    const classicMode = await openClient("&town=none");

    // 1) Emit high-freq ephemeral npc_intent: must NOT enter hub.log or bump hub.seq!
    engine.events.emit("event", {
      type: "npc_intent",
      data: { groupId: "g1", townHour: 10, townDay: 1, dayPhase: "day", weather: "sun", intents: [] },
    });
    // Also emit for another group g2 (filtered out for watchingTown which subscribed to g1)
    engine.events.emit("event", {
      type: "npc_intent",
      data: { groupId: "g2", townHour: 10, townDay: 1, dayPhase: "day", weather: "sun", intents: [] },
    });
    await sleep(15);

    assert.equal(hub.seq, 0, "ephemeral npc_intent must NOT bump global seq");
    assert.equal(hub.log.length, 0, "ephemeral npc_intent must NOT occupy 5000-msg replay buffer");
    assert.equal(watchingTown.sent.filter((m) => m.type === "npc_intent").length, 1);
    assert.equal(watchingTown.sent.find((m) => m.type === "npc_intent").data.groupId, "g1");
    assert.equal(classicMode.sent.filter((m) => m.type === "npc_intent").length, 0, "classic mode (?town=none) skips high-freq npc_intent");

    // 2) Reliable drama event enters replay buffer AND reaches both clients even when buffered is 300KB (>256KB ephemeral line)
    watchingTown.state.buffered = 300 * 1024;
    engine.events.emit("event", {
      type: "npc_intent",
      data: { groupId: "g1", townHour: 11, townDay: 1, dayPhase: "day", weather: "sun", intents: [] },
    });
    engine.events.emit("event", {
      type: "npc_encounter_script",
      data: { groupId: "g1", script: { id: "enc_rel_1", lines: [] } },
    });
    await sleep(15);
    assert.equal(watchingTown.sent.filter((m) => m.type === "npc_intent").length, 1, "ephemeral intent sheds above 256KB");
    assert.equal(hub.seq, 1, "reliable encounter increments seq");
    assert.equal(hub.log.length, 1, "reliable encounter enters replay log");
    assert.equal(watchingTown.sent.filter((m) => m.type === "npc_encounter_script").length, 1, "reliable drama NEVER dropped at 300KB");
  } finally {
    hub.closeAll();
  }
});

test("HTTP /api/groups/:id/town/* auth, RBAC (operator vs viewer vs non-member), board-post, and handleLockLost", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "vega-town-http-"));
  const dbPath = join(dir, "town.db");
  const token = randomBytes(32).toString("base64url");
  const savedEnv = {
    VEGA_DB: process.env.VEGA_DB,
    VEGA_TOKEN: process.env.VEGA_TOKEN,
    VEGA_CHROMIUM_EXTERNAL: process.env.VEGA_CHROMIUM_EXTERNAL,
    VEGA_CLOUD_ISOLATION: process.env.VEGA_CLOUD_ISOLATION,
    VEGA_PUBLIC_URL: process.env.VEGA_PUBLIC_URL,
  };
  process.env.VEGA_DB = dbPath;
  process.env.VEGA_TOKEN = token;
  process.env.VEGA_CHROMIUM_EXTERNAL = "1";
  delete process.env.VEGA_CLOUD_ISOLATION;
  delete process.env.VEGA_PUBLIC_URL;

  const application = await initialize("", "");
  application.engine.employee.closed = true;
  const h3App = createApp();
  h3App.use(authMiddleware);
  h3App.use("/api", apiHandler);
  const server = createServer(toNodeListener(h3App));
  await new Promise<void>((yes) => server.listen(0, "127.0.0.1", yes));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;

  t.after(async () => {
    server.closeAllConnections();
    await new Promise<void>((yes) => server.close(() => yes()));
    application.eventsSocket.closeAll();
    application.clientSockets.closeAll();
    await application.browserLive.close();
    await application.headless.close();
    await application.engine.close();
    await application.store.close();
    await rm(dir, { recursive: true, force: true });
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  const req = async (path: string, method = "GET", body?: unknown, auth?: { cookie: string; csrf: string }) => {
    const res = await fetch(`${base}/api${path}`, {
      method,
      headers: {
        Origin: base,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(auth ? { Cookie: auth.cookie, "X-CSRF-Token": auth.csrf } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json: any;
    try { json = JSON.parse(text); } catch { json = text; }
    return { status: res.status, json, res };
  };

  // Setup admin, operator member, viewer member, and outsider operator
  const setup = await req("/auth/setup", "POST", { setupToken: token, username: "admin", password: "admin-password-123" });
  assert.equal(setup.status, 200);
  const admin = { cookie: setup.res.headers.get("set-cookie")!.split(";")[0], csrf: setup.json.csrfToken, id: setup.json.user.id };

  const mkUser = async (username: string, role: string) => {
    const created = await req("/users", "POST", { username, password: "user-password-123", role }, admin);
    assert.equal(created.status, 200);
    const login = await req("/auth/login", "POST", { username, password: "user-password-123" });
    assert.equal(login.status, 200);
    return { cookie: login.res.headers.get("set-cookie")!.split(";")[0], csrf: login.json.csrfToken, id: login.json.user.id };
  };

  const op = await mkUser("op_member", "operator");
  const viewer = await mkUser("viewer_member", "viewer");
  const outsider = await mkUser("outsider_op", "operator");

  // Operator creates employee & group with viewer invited
  const empRes = await req("/employees", "POST", { name: "星骑士" }, op);
  assert.equal(empRes.status, 200);
  const empId = empRes.json.id;

  const grpRes = await req("/groups", "POST", { name: "织星前哨镇", bulletin: "星骑士负责写代码", users: [viewer.id], employees: [empId] }, op);
  assert.equal(grpRes.status, 200);
  const gid = grpRes.json.id;

  // 1) Unauthenticated -> 401
  assert.equal((await req(`/groups/${gid}/town/snapshot`)).status, 401);

  // 2) Operator member -> full access (NEVER 403 Administrator permission required!)
  const opSnap = await req(`/groups/${gid}/town/snapshot`, "GET", undefined, op);
  assert.equal(opSnap.status, 200);
  assert.equal(opSnap.json.groupId, gid);
  assert.equal(opSnap.json.town.vividness, "vivid");
  assert.equal(opSnap.json.npcs.length, 1);

  const opSettings = await req(`/groups/${gid}/town/settings`, "PATCH", { vividness: "standard" }, op);
  assert.equal(opSettings.status, 200);
  assert.equal(opSettings.json.vividness, "standard");

  const opVp = await req(`/groups/${gid}/town/viewport`, "POST", { visibleZones: ["plaza", "tavern"], hidden: false }, op);
  assert.equal(opVp.status, 200);
  assert.equal(opVp.json.ok, true);

  const opBoard = await req(`/groups/${gid}/town/board-post`, "POST", { text: "帮我看看今天有什么新活", targetEmployeeIds: [empId] }, op);
  assert.equal(opBoard.status, 200);
  assert.equal(opBoard.json.gatherReaction.phase, "gather");
  assert(opBoard.json.seq >= 1);

  const opDossier = await req(`/groups/${gid}/town/npcs/${empId}/dossier`, "GET", undefined, op);
  assert.equal(opDossier.status, 200);
  assert.equal(opDossier.json.employeeId, empId);
  assert(!JSON.stringify(opDossier.json).includes('"affinity"'));

  const opSq = await req(`/groups/${gid}/town/side-quests`, "POST", { templateIndex: 1 }, op);
  assert.equal(opSq.status, 200);
  const opChoice = await req(`/groups/${gid}/town/side-quests/${opSq.json.id}/choose`, "POST", { option: "a" }, op);
  assert.equal(opChoice.status, 200);
  assert.equal(opChoice.json.quest.status, "completed");

  const opTrophies = await req(`/groups/${gid}/town/trophies`, "GET", undefined, op);
  assert.equal(opTrophies.status, 200);
  assert(opTrophies.json.length >= 1);

  const opTopic = await req(`/groups/${gid}/town/tavern-topic`, "POST", { random: true }, op);
  assert.equal(opTopic.status, 200);
  assert(opTopic.json.turns.length >= 1);

  const opChron = await req(`/groups/${gid}/town/chronicles`, "GET", undefined, op);
  assert.equal(opChron.status, 200);
  assert(Array.isArray(opChron.json));

  // 3) Viewer member -> read & viewport ALLOWED, mutations DENIED (403)!
  assert.equal((await req(`/groups/${gid}/town/snapshot`, "GET", undefined, viewer)).status, 200);
  assert.equal((await req(`/groups/${gid}/town/viewport`, "POST", { visibleZones: ["plaza"] }, viewer)).status, 200);
  assert.equal((await req(`/groups/${gid}/town/settings`, "PATCH", { vividness: "off" }, viewer)).status, 403);
  assert.equal((await req(`/groups/${gid}/town/board-post`, "POST", { text: "viewer post" }, viewer)).status, 403);
  assert.equal((await req(`/groups/${gid}/town/tavern-topic`, "POST", { random: true }, viewer)).status, 403);
  assert.equal((await req(`/groups/${gid}/town/side-quests`, "POST", {}, viewer)).status, 403);

  // 4) Outsider non-member -> denied!
  const outSnap = await req(`/groups/${gid}/town/snapshot`, "GET", undefined, outsider);
  assert(outSnap.status >= 400, `non-member must be rejected, got ${outSnap.status}`);

  // 5) SSE eventAllowed checks group membership accurately
  assert.equal(await eventAllowed({ id: op.id, role: "operator" } as any, { type: "npc_intent", data: { groupId: gid } }), true);
  assert.equal(await eventAllowed({ id: viewer.id, role: "viewer" } as any, { type: "npc_encounter_script", data: { groupId: gid } }), true);
  assert.equal(await eventAllowed({ id: outsider.id, role: "operator" } as any, { type: "npc_intent", data: { groupId: gid } }), false);

  // 6) handleLockLost closes town simulation cleanly
  let townClosed = false;
  handleLockLost(
    {
      lockLost: false,
      engine: {
        employee: { close() {} },
        thoughts: { close() {} },
        town: { close() { townClosed = true; } },
      },
    },
    "test lock lost",
  );
  assert.equal(townClosed, true);
});
