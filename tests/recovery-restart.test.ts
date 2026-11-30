import { test } from "node:test";
import assert from "node:assert/strict";
import { Store } from "../server/core/store";
import { Engine } from "../server/core/engine";
import { Catalog } from "../server/core/catalog";
import { Subscriptions } from "../server/core/subscriptions";
import { Chrome } from "../server/core/chrome";
import { ChromeBridge } from "../server/core/chrome-bridge";
import { Employee, type EmployeeRuntime, type Task } from "../server/core/employee";
import { Vault } from "../server/core/vault";
import { sleep } from "../server/core/util";

async function fixture(run: EmployeeRuntime["run"] = async () => {}) {
  const store = await Store.open(":memory:"), vault = new Vault(store);
  const runtime: EmployeeRuntime = {
    run,
    cancel() {},
    isRunning: () => false,
    emit() {},
    config: () => ({ scenes: { lightweight: ["fixture/model"], coding: ["fixture/model"], computer: ["fixture/model"] } }),
    isolated: true,
  };
  const employee = new Employee(store, vault, runtime);
  employee.closed = true;
  return { store, employee, vault, runtime };
}

async function addTask(employee: Employee, text = "work") {
  const result = await employee.execute("", { action: "add", kind: "todo", text });
  return employee.task(await employee.state(), result.value.id);
}

async function segment(employee: Employee, job: Task) {
  await employee.update((s) => { s.tasks.find((t) => t.id === job.id)!.status = "running"; });
  employee.busy.set(job.id, { computer: job.side === "computer", session: "" });
  await employee.run(employee.task(await employee.state(), job.id));
  return employee.task(await employee.state(), job.id);
}

test("healthy task_wait/task_ask_user clears active recovery budget and stops stale recovery prompt injection while preserving hadRecovery", async () => {
  const { store, employee, runtime } = await fixture();
  try {
    const job = await addTask(employee, "long-running tapd story");
    runtime.run = async () => { throw Error("transient failure"); };
    let current = await segment(employee, job);
    assert.equal(current.status, "recovering");
    assert.equal(current.recovery.attempts, 1);

    // Recovered turn cleanly defers via task_wait: active recovery budget clears.
    let seenRecoveryPrompt = "";
    runtime.run = async (_session, prompt) => {
      seenRecoveryPrompt = prompt;
      await employee.execute(job.id, { action: "defer", text: "waiting for TAPD reply" });
    };
    current = await segment(employee, current);
    assert.match(seenRecoveryPrompt, /通用恢复模式/);
    assert.equal(current.status, "deferred");
    assert.equal(current.recovery, undefined, "healthy defer clears active recovery cycle");
    assert.equal(current.hadRecovery, true, "task remembers it once recovered");

    // Next healthy resume has no stale [通用恢复模式] prompt, and still cannot bypass settled-plan verification.
    let nextPrompt = "";
    runtime.run = async (_session, prompt) => {
      nextPrompt = prompt;
      await assert.rejects(
        employee.execute(job.id, { action: "complete", deliverableRef: [], text: "shortcut without plan" }),
        /settled plan|verified plan|尚未交付/,
      );
      await employee.execute(job.id, { action: "help", text: "please confirm scope" });
    };
    current = await segment(employee, current);
    assert.doesNotMatch(nextPrompt, /通用恢复模式/);
    assert.equal(current.status, "waiting");
    assert.equal(current.recovery, undefined);
  } finally {
    employee.close();
    await store.close();
  }
});

test("restart recovery uses an independent 10-minute storm window, rescues legacy stale recovery records, and does not spend fault budget", async () => {
  const { store, employee } = await fixture();
  try {
    const job = await addTask(employee, "story interrupted by service deploy");
    const threeDaysAgo = Date.now() - 3 * 24 * 3600_000;
    // Simulate a legacy task record that hit 3 recoveries 3 days ago and was running when the service updated.
    await employee.update((s) => {
      const t = employee.task(s, job.id);
      t.status = "running";
      t.recovery = {
        attempts: 3,
        startedAt: threeDaysAgo,
        reason: "执行者已退出，修复遗留运行状态；续做前检查外部操作。",
        history: [{ at: threeDaysAgo, reason: "old restart" }],
      };
    });

    await employee.start();
    clearTimeout(employee.timer);
    employee.closed = true;

    let current = employee.task(await employee.state(), job.id);
    assert.equal(current.status, "recovering", "deploy restart must not trip on a 3-day-old recovery window");
    assert.equal(current.recovery.attempts, 1);
    assert.equal(current.recovery.kind, "restart");
    assert.equal(current.recovery.restartAttempts, 1);

    // Another restart 11 minutes later resets the 10-minute restart-storm window.
    const t0 = current.recovery.restartLastAt;
    const afterCooldown = structuredClone(current);
    assert.equal(employee.recover(afterCooldown, "服务中断", t0 + 11 * 60000, undefined, "restart"), "recovering");
    assert.equal(afterCooldown.recovery.restartAttempts, 1);

    // A task fault after a restart starts fault budget fresh at 1 (restart did not spend fault budget).
    const afterRestartFault = structuredClone(current);
    assert.equal(employee.recover(afterRestartFault, "provider 500", t0 + 60_000, undefined, "fault"), "recovering");
    assert.equal(afterRestartFault.recovery.faultAttempts, 1);
    assert.equal(afterRestartFault.recovery.attempts, 1);

    // Rapid restart storm (4 restarts within 10 minutes) still trips the storm breaker into waiting.
    const storm = structuredClone(current);
    assert.equal(employee.recover(storm, "服务中断 2", t0 + 60_000, undefined, "restart"), "recovering");
    assert.equal(employee.recover(storm, "服务中断 3", t0 + 120_000, undefined, "restart"), "recovering");
    assert.equal(employee.recover(storm, "服务中断 4", t0 + 180_000, undefined, "restart"), "waiting");
    assert.match(storm.waiting, /10 分钟内连续服务中断恢复次数用尽/);
  } finally {
    employee.close();
    await store.close();
  }
});

test("root start() finishes recovering all employees before scheduler ticks, preventing start/tick double recovery", async () => {
  const store = await Store.open(":memory:"), vault = new Vault(store);
  let runs = 0;
  const runtime: EmployeeRuntime = {
    run: async (_session, prompt) => {
      runs++;
      assert.match(prompt, /"attempts":1/);
      assert.match(prompt, /服务中断/);
      await sleep(30);
    },
    cancel() {},
    isRunning: () => false,
    emit() {},
    config: () => ({ scenes: { lightweight: ["fixture/model"] } }),
    isolated: true,
  };
  const root = new Employee(store, vault, runtime);
  root.closed = true;
  try {
    await root.update((s) => { s.ownerId = "u1"; });
    const memberProfile = await root.create({ name: "情报开发测试" }, "u1");
    const member = await root.for(memberProfile.id);
    const job = await addTask(member, "running task on member");
    await member.update((s) => { employeeTask(s, job.id).status = "running"; });

    // Simulate a fresh server boot where root.start() scans root first and then each member.
    const freshRoot = new Employee(store, vault, runtime);
    try {
      await freshRoot.start();
      // Wait for the recovered task to execute once via the post-start schedule.
      for (let i = 0; i < 60 && runs === 0; i++) await sleep(10);
      const freshMember = await freshRoot.for(memberProfile.id);
      const recovered = freshMember.task(await freshMember.state(), job.id);
      assert.equal(runs, 1, "task should be scheduled once after all employees finish start()");
      assert.equal(recovered.recovery?.restartAttempts, 1, "must not double-count start() + tick() on a single restart");
    } finally {
      freshRoot.close();
    }
  } finally {
    root.close();
    await store.close();
  }
});

function employeeTask(s: { tasks: Task[] }, id: string) {
  const t = s.tasks.find((item) => item.id === id);
  assert(t);
  return t;
}

test("when start() or tick() hits the restart-storm cap and moves a task to waiting, it settles pending code_agent receipts and notifies session and chat", async () => {
  const store = await Store.open(":memory:");
  const catalog = new Catalog(store, new Subscriptions(store));
  const chrome = new Chrome(store, new ChromeBridge(false, ""), "", "experience", "");
  const engine = await Engine.create(store, catalog, chrome);
  engine.employee.closed = true;
  try {
    await engine.employee.update((s) => { s.ownerId = "u1"; });
    const chat = await engine.employee.chat("u1");
    const job = await addTask(engine.employee, "TAPD 1120427644140165979");

    // Prepare a crashed work session: turnInProgress=true with an unclosed code_agent call and child phase transcript.
    const work = await store.newSession({
      title: "work",
      cwd: process.cwd(),
      ownerId: "u1",
      employeeId: engine.employee.employeeId,
      taskId: job.id,
      scene: "lightweight",
      model: "fixture/model",
      turnInProgress: true,
    });
    const callMsg = await store.append(work.id, {
      role: "assistant",
      text: "",
      toolScene: "lightweight",
      calls: [{ id: "call_code_1", name: "code_agent", arguments: { task: "implement feature" } }],
    });
    const stage = await store.phaseStage(work, "code_agent", "coding", "fixture/model", callMsg.seq!, "call_code_1");
    await store.append(stage.id, { role: "user", text: "implement feature" });
    await store.append(stage.id, { role: "assistant", text: "", model: "fixture/model", calls: [{ id: "c1", name: "bash", arguments: { command: "git status" } }] });
    await store.append(stage.id, { role: "tool", callId: "c1", name: "bash", text: JSON.stringify({ output: "clean", exitCode: 0 }) });

    const now = Date.now();
    await engine.employee.update((s) => {
      const t = employeeTask(s, job.id);
      t.workSession = work.id;
      t.status = "running";
      t.recovery = {
        kind: "restart",
        attempts: 3,
        startedAt: now - 120_000,
        restartAttempts: 3,
        restartStartedAt: now - 120_000,
        restartLastAt: now - 30_000,
        reason: "服务中断",
        history: [],
      };
    });

    await engine.employee.start();
    clearTimeout(engine.employee.timer);
    engine.employee.closed = true;

    const taskAfter = engine.employee.task(await engine.employee.state(), job.id);
    assert.equal(taskAfter.status, "waiting");
    assert.match(taskAfter.waiting, /自动恢复已达上限/);

    const workSessionAfter = await store.session(work.id);
    assert.equal(workSessionAfter.turnInProgress, false, "turnInProgress must be cleared when settling into waiting");

    const workMsgs = await store.messages(work.id);
    const toolReceipt = workMsgs.find((m) => m.role === "tool" && m.callId === "call_code_1");
    assert(toolReceipt, "unclosed code_agent call must receive an interrupted tool receipt");
    const parsed = JSON.parse(toolReceipt.text || "{}");
    assert.equal(parsed.interrupted, true);
    assert.equal(parsed.phaseSession, stage.id);
    assert(workMsgs.some((m) => m.runtime === "turn_aborted"), "turn_aborted marker must be appended");
    assert.match(workMsgs.at(-1)?.text || "", /需要你处理：自动恢复已达上限/);

    const chatMsgs = await store.messages(chat.id);
    assert.match(chatMsgs.at(-1)?.text || "", /\*\*需要你处理\*\*[\s\S]*自动恢复已达上限/);

    // Also verify tick() orphan repair hitting the cap settles the session and notifies chat.
    const orphanJob = await addTask(engine.employee, "orphan capped task");
    const orphanWork = await store.newSession({
      title: "orphan work",
      cwd: process.cwd(),
      ownerId: "u1",
      employeeId: engine.employee.employeeId,
      taskId: orphanJob.id,
      scene: "lightweight",
      model: "fixture/model",
      turnInProgress: true,
    });
    await engine.employee.update((s) => {
      const t = employeeTask(s, orphanJob.id);
      t.workSession = orphanWork.id;
      t.status = "running";
      t.recovery = {
        kind: "restart",
        attempts: 3,
        startedAt: now - 120_000,
        restartAttempts: 3,
        restartStartedAt: now - 120_000,
        restartLastAt: now - 20_000,
        reason: "执行者已退出",
        history: [],
      };
    });
    engine.employee.closed = false;
    await engine.employee.tick();
    engine.employee.closed = true;
    clearTimeout(engine.employee.timer);

    const orphanAfter = engine.employee.task(await engine.employee.state(), orphanJob.id);
    assert.equal(orphanAfter.status, "waiting");
    assert.equal((await store.session(orphanWork.id)).turnInProgress, false);
    assert.match((await store.messages(orphanWork.id)).at(-1)?.text || "", /需要你处理：自动恢复已达上限/);
  } finally {
    await engine.close();
    await store.close();
  }
});
