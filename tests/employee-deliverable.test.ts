import test from "node:test";
import assert from "node:assert/strict";
import { Employee, resolveDeliverable, type EmployeeRuntime } from "../server/core/employee";
import { MEMORY_CLAIM_MAX } from "../server/core/memory";
import { Store } from "../server/core/store";
import { Vault } from "../server/core/vault";
import { employeeCall } from "./public-call";

const body = "# 测试用例清单\n" + "TC-01 指标卡标题取管理端配置。\n".repeat(30);
const session: any[] = [
  { seq: 1, role: "user", text: "[热心市民任务] 派单" },
  { seq: 2, role: "assistant", model: "m", text: "先勘察页面。", calls: [{ id: "a", name: "chrome_inspect", arguments: {} }] },
  { seq: 3, role: "tool", text: "{\"ok\":true}" },
  { seq: 4, role: "assistant", model: "m", text: body, calls: [{ id: "b", ...employeeCall({ action: "progress" }) }] },
  { seq: 5, role: "tool", text: "{\"ok\":true,\"textRef\":4}" },
  { seq: 6, role: "assistant", text: "本轮未完成，将在原会话恢复。" },
  { seq: 7, role: "assistant", model: "m", text: "", calls: [{ id: "c", ...employeeCall({ action: "complete" }) }] },
];

test("omitted deliverableRefs auto-picks the latest substantial authored body", () => {
  const r = resolveDeliverable(session, undefined);
  assert.equal(r.error, undefined, r.error);
  assert.equal(r.auto, true);
  assert.deepEqual(r.refs, [4]);
  assert.deepEqual(r.texts, [body.trim()]);
});

test("omitted refs with no substantial body become an empty citation", () => {
  const short = session.filter((m) => m.seq !== 4);
  const r = resolveDeliverable(short, undefined);
  assert.equal(r.error, undefined);
  assert.deepEqual(r.refs, []);
  assert.equal(r.auto, true);
});

test("cited replies are returned verbatim in the cited order", () => {
  for (const ref of [[4], ["#4"], 4]) assert.deepEqual(resolveDeliverable(session, ref).texts, [body.trim()]);
  assert.deepEqual(resolveDeliverable(session, [4, 2]).texts, [body.trim(), "先勘察页面。"]);
  assert.deepEqual(resolveDeliverable(session, []).texts, []);
});

test("tool results without textRef, scheduler notes and empty replies cannot be cited", () => {
  for (const ref of [[3], [6], [7], [99], ["x"]]) assert.ok(resolveDeliverable(session, ref).error, JSON.stringify(ref));
});

test("progress tool receipt with textRef remaps to the assistant body and completes", () => {
  const r = resolveDeliverable(session, [5]);
  assert.equal(r.error, undefined, r.error);
  assert.deepEqual(r.refs, [4]);
  assert.deepEqual(r.texts, [body.trim()]);
  assert.deepEqual(r.remapped, ["#5→#4"]);
});

test("error hints say to retry task_complete with legal refs, not progress", () => {
  const r = resolveDeliverable(session, [3]);
  assert.match(r.error!, /立即再调 task_complete/);
  assert.match(r.error!, /不要改用 task_progress/);
});

test("a longer reply written after the cited one auto-upgrades to that newer body", () => {
  const later = [...session, { seq: 8, role: "assistant", model: "m", text: body + "TC-26 新增。" }];
  const upgraded = resolveDeliverable(later, [4]);
  assert.equal(upgraded.upgraded, true);
  assert.deepEqual(upgraded.refs, [8]);
  assert.deepEqual(upgraded.later, []);
  assert.deepEqual(resolveDeliverable(later, [8]).refs, [8]);
  // Remapped tool receipt also upgrades past the older body
  assert.deepEqual(resolveDeliverable(later, [5]).refs, [8]);
});

test("文本步骤产物可显式引用为最终正文，但不自动混入最终交付", () => {
  const messages: any[] = [
    { seq: 1, role: "assistant", model: "m", text: "简短进度" },
    { seq: 2, role: "tool", text: JSON.stringify({ textRef: 1 }) },
  ];
  const opts = { excludeAuto: [1], stepOutputs: [{ ref: 1, text: "独立步骤产物" }] };
  assert.deepEqual(resolveDeliverable(messages, undefined, opts).refs, []);
  assert.deepEqual(resolveDeliverable(messages, [1], opts).texts, ["独立步骤产物"]);
  assert.deepEqual(resolveDeliverable(messages, [2], opts).texts, ["独立步骤产物"], "工具回执仍能映射到原产物");
  assert(resolveDeliverable(messages, [1], { excludeAuto: [1], stepOutputs: [{ ref: 1, text: "" }] }).error, "纯文件产物不能冒充文本正文");
});

test("explicit empty deliverableRefs never auto-pick a body: refused once naming it, then honored when confirmed", () => {
  const refused = resolveDeliverable(session, []);
  assert.deepEqual(refused.refs, []);
  assert.equal(refused.auto, undefined);
  assert.equal(refused.emptyGuard, 4);
  assert.match(refused.error!, /#4/);
  const confirmed = resolveDeliverable(session, [], { confirmEmpty: 4 });
  assert.equal(confirmed.error, undefined);
  assert.deepEqual(confirmed.texts, []);
});

test("step outputs are excluded from automatic final selection but remain explicitly citable", () => {
  assert.deepEqual(resolveDeliverable(session, undefined, { excludeAuto: [4] }).refs, []);
  assert.equal(resolveDeliverable(session, [], { excludeAuto: [4] }).error, undefined);
  assert.deepEqual(resolveDeliverable(session, [4], { excludeAuto: [4] }).texts, [body.trim()]);
  const newer = [...session, { seq: 8, role: "assistant", model: "m", text: body + "下一步骤" }];
  assert.deepEqual(resolveDeliverable(newer, [4], { excludeAuto: [8] }).refs, [4], "a newer step output must not replace an explicitly cited final body");
});

test("memory claim limit fits path-heavy environment facts", () => {
  assert.equal(MEMORY_CLAIM_MAX, 300);
});

test("resolveDeliverable sinceSeq prevents cross-cycle false emptyGuard and silent auto-pick of prior cycle bodies", () => {
  const prevCycleBody = "上一周期已交付的 635 字详细巡检正文。".repeat(30);
  const silentCycleNote = "中间静默周期的 180 字巡检记录，仅更新游标未交付。".repeat(8);
  const multiCycle: any[] = [
    { seq: 1, role: "user", text: "cycle 1", at: 1000 },
    { seq: 2, role: "assistant", model: "m", text: prevCycleBody, at: 1001 },
    { seq: 3, role: "tool", name: "task_complete", text: '{"ok":true}', at: 1002 },
    { seq: 4, role: "user", text: "cycle 2 (silent)", at: 2000 },
    { seq: 5, role: "assistant", model: "m", text: silentCycleNote, at: 2001 },
    { seq: 6, role: "user", text: "cycle 3", at: 3000 },
    { seq: 7, role: "assistant", model: "m", text: "", calls: [{ id: "c3", ...employeeCall({ action: "complete" }) }], at: 3001 },
  ];
  // With sinceSeq=5 (boundary after Cycle 2's silent exit), explicit [] must NOT warn about #2,
  // and omitted deliverableRefs must NOT silently steal #2 or #5!
  const empty = resolveDeliverable(multiCycle, [], { sinceSeq: 5 });
  assert.equal(empty.error, undefined);
  assert.deepEqual(empty.refs, []);
  const omitted = resolveDeliverable(multiCycle, undefined, { sinceSeq: 5 });
  assert.equal(omitted.error, undefined);
  assert.deepEqual(omitted.refs, []);
  // Intentional explicit citation of an earlier seq still works when requested.
  const explicit = resolveDeliverable(multiCycle, [2], { sinceSeq: 5 });
  assert.equal(explicit.error, undefined);
  assert.deepEqual(explicit.refs, [2]);
});

test("recurring task armSchedule advances cycleBoundarySeq across both delivered and silent cycles", async () => {
  const store = await Store.open(":memory:");
  let phase = 0;
  let body1Seq = 0;
  const runtime: EmployeeRuntime = {
    run: async (session) => {
      phase++;
      if (phase === 1) {
        await store.append(session, { role: "user", text: "cycle 1" });
        const b1 = await store.append(session, { role: "assistant", model: "m", text: "第一周期正文。".repeat(70) });
        body1Seq = b1.seq!;
        const r1 = await employee.execute(taskId, { action: "complete", text: "第一周期证据", summary: "第一周期摘要", deliverableRef: [body1Seq] });
        assert.equal(r1.value.ok, true);
      } else if (phase === 2) {
        await store.append(session, { role: "user", text: "cycle 2 silent" });
        await store.append(session, { role: "assistant", model: "m", text: "第二周期静默巡检记录，全部已知噪音去重，未交付。".repeat(4) });
      } else if (phase === 3) {
        await store.append(session, { role: "user", text: "cycle 3" });
        // Explicitly pass [] without writing a new body in Cycle 3 -> must succeed without falsely warning about body1Seq!
        const r3 = await employee.execute(taskId, { action: "complete", text: "第三周期证据", summary: "第三周期摘要", deliverableRef: [] });
        assert.equal(r3.value.ok, true);
      } else if (phase === 4) {
        await store.append(session, { role: "user", text: "cycle 4" });
        // Omit deliverableRefs without writing a new body -> must NOT silently steal Cycle 1 or Cycle 2's text!
        const r4 = await employee.execute(taskId, { action: "complete", text: "第四周期证据", summary: "第四周期摘要" });
        assert.equal(r4.value.ok, true);
      }
    },
    cancel() {},
    isRunning: () => false,
    emit() {},
    config: () => ({ scenes: { lightweight: ["fixture/model"], coding: ["fixture/model"], computer: ["fixture/model"] } }),
    isolated: true,
  };
  const employee = new Employee(store, new Vault(store), runtime);
  employee.closed = true;
  const created = await employee.execute("", { action: "add", kind: "todo", text: "每小时巡检" });
  const taskId = created.value.id;
  try {
    await employee.update((s) => {
      employee.task(s, taskId).schedule = { dueAt: Date.now() + 3600_000, repeat: { kind: "interval", everyMinutes: 60 }, request: "每小时巡检" };
    });
    for (let i = 0; i < 4; i++) {
      await employee.update((s) => { employee.task(s, taskId).status = "running"; });
      employee.busy.set(taskId, { computer: false, session: "" });
      await employee.run(employee.task(await employee.state(), taskId));
    }
    const finalTask = employee.task(await employee.state(), taskId);
    assert.deepEqual(finalTask.deliverableRefs, [], "Cycle 4 omitted deliverableRefs must not hijack prior cycle body");
    assert.equal(finalTask.deliverable, "");
    assert.ok((finalTask.cycleBoundarySeq || 0) > body1Seq);
  } finally {
    employee.close();
    await store.close();
  }
});
