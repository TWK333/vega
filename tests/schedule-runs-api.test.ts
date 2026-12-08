import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp, toNodeListener } from "h3";
import { initialize } from "../server/core/application";
import authMiddleware from "../server/middleware/auth";
import apiHandler from "../server/routes/api/[...path]";
import { Tools } from "../server/core/tools";
import { upsertTaskBriefNote, templateBriefKey } from "../server/core/phase-context";
import { listWorkspaceDir, resolveWorkspace } from "../server/core/workspace-files";

test("Option B HTTP API & tools: schedule runs pagination, single task detail, chat taskStatus, top-level filtering, search, debug sessions, workspace labels", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "vega-sched-api-"));
  const dbPath = join(dir, "test.db");
  const wsRoot = join(dir, "workspace");
  await mkdir(wsRoot, { recursive: true });
  const token = "setup-token-schedule-runs-api-1234567890";

  const prevEnv = {
    VEGA_DB: process.env.VEGA_DB,
    VEGA_TOKEN: process.env.VEGA_TOKEN,
    VEGA_WORKSPACE_ROOT: process.env.VEGA_WORKSPACE_ROOT,
    VEGA_CHROMIUM_EXTERNAL: process.env.VEGA_CHROMIUM_EXTERNAL,
    VEGA_PUBLIC_URL: process.env.VEGA_PUBLIC_URL,
  };
  process.env.VEGA_DB = dbPath;
  process.env.VEGA_TOKEN = token;
  process.env.VEGA_WORKSPACE_ROOT = wsRoot;
  process.env.VEGA_CHROMIUM_EXTERNAL = "1";

  const h3App = createApp();
  h3App.use(authMiddleware);
  h3App.use("/api", apiHandler);
  const server = createServer(toNodeListener(h3App));
  await new Promise<void>((yes) => server.listen(0, "127.0.0.1", yes));
  const port = (server.address() as any).port;
  const origin = `http://127.0.0.1:${port}`;
  process.env.VEGA_PUBLIC_URL = origin;

  const instance = await initialize("", "");
  instance.engine.employee.closed = true;
  t.after(async () => {
    await new Promise<void>((yes) => server.close(() => yes()));
    instance.eventsSocket.closeAll();
    instance.clientSockets.closeAll();
    await instance.engine.close();
    await instance.store.close();
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    await rm(dir, { recursive: true, force: true });
  });

  // Setup admin user
  const setupRes = await fetch(`${origin}/api/auth/setup`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body: JSON.stringify({ setupToken: token, username: "admin", password: "a-very-safe-password" }),
  });
  assert.equal(setupRes.status, 200, await setupRes.clone().text());
  const cookie = setupRes.headers.get("set-cookie")!.split(";")[0]!;
  const setupJson = (await setupRes.json()) as any;
  const csrf = setupJson.csrfToken as string;
  const authHeaders = { Cookie: cookie, "X-CSRF-Token": csrf, Origin: origin };

  const meRes = await fetch(`${origin}/api/auth/me?bootstrap=1`, { headers: { Cookie: cookie } });
  const meJson = (await meRes.json()) as any;
  const empId = meJson.employees[0].id as string;
  const employee = await instance.engine.employee.for(empId);
  const profile = await employee.profile();

  // Seed recurring template + 4 child runs (silent, delivered, failed, active running) + 1 normal finished task
  const now = Date.now();
  const tplId = "t-tpl-hourly";
  const chainDir = join(profile.cwd, "chains", tplId);
  await mkdir(chainDir, { recursive: true });

  const sSilent = await instance.store.newSession({ cwd: chainDir, employeeId: empId, taskId: "t-child-1", scene: "lightweight", ownerId: profile.ownerId });
  const sDeliv = await instance.store.newSession({ cwd: chainDir, employeeId: empId, taskId: "t-child-2", scene: "lightweight", ownerId: profile.ownerId });
  const sFail = await instance.store.newSession({ cwd: chainDir, employeeId: empId, taskId: "t-child-3", scene: "lightweight", ownerId: profile.ownerId });
  const sActive = await instance.store.newSession({ cwd: chainDir, employeeId: empId, taskId: "t-child-4", scene: "lightweight", ownerId: profile.ownerId });
  await instance.store.append(sDeliv.id, { role: "assistant", text: "发现 502 异常并完成根因定位" });

  await upsertTaskBriefNote(instance.store, templateBriefKey(tplId), {
    key: "mode",
    content: "测试模式：仅推送测试群",
    taskId: tplId,
  });

  await employee.update((s) => {
    s.tasks.push(
      {
        id: "t-normal-done",
        title: "普通已完成任务",
        text: "整理季度数据",
        status: "done",
        createdAt: now - 90_000,
        finishedAt: now - 85_000,
        profile: "lightweight",
        cwd: profile.cwd,
        owner: { token: profile.ownerId, name: "admin" },
        summary: "已整理季度数据",
      } as any,
      {
        id: tplId,
        title: "每小时巡检告警",
        text: "每小时巡检日志并通知异常",
        status: "deferred",
        createdAt: now - 80_000,
        nextCheckAt: now + 3600_000,
        profile: "lightweight",
        cwd: chainDir,
        workspaceId: tplId,
        owner: { token: profile.ownerId, name: "admin" },
        schedule: { dueAt: now + 3600_000, repeat: { kind: "interval", everyMinutes: 60 }, request: "每 1 小时巡检" },
        scheduleStats: {
          totalRuns: 4,
          deliveredRuns: 1,
          silentRuns: 1,
          failedRuns: 1,
          activeRunId: "t-child-4",
          activeRunStatus: "running",
          latestRunId: "t-child-4",
          latestRunSeq: 4,
          latestRunAt: now - 5_000,
          latestRunStatus: "running",
          latestDeliveredRunId: "t-child-2",
          latestDeliveredAt: now - 50_000,
          latestDeliveredSummary: "发现 gateway 502 异常",
        },
      } as any,
      {
        id: "t-child-1",
        scheduleTemplateId: tplId,
        runSeq: 1,
        silent: true,
        templateTitle: "每小时巡检告警",
        title: "每小时巡检告警 #1",
        text: "每小时巡检日志并通知异常",
        status: "done",
        workSession: sSilent.id,
        createdAt: now - 70_000,
        finishedAt: now - 69_000,
        profile: "lightweight",
        cwd: chainDir,
        workspaceId: tplId,
        owner: { token: profile.ownerId, name: "admin" },
        summary: "本轮无告警",
      } as any,
      {
        id: "t-child-2",
        scheduleTemplateId: tplId,
        runSeq: 2,
        delivered: true,
        templateTitle: "每小时巡检告警",
        title: "每小时巡检告警 #2",
        text: "每小时巡检日志并通知异常",
        status: "done",
        workSession: sDeliv.id,
        createdAt: now - 55_000,
        finishedAt: now - 50_000,
        profile: "lightweight",
        cwd: chainDir,
        workspaceId: tplId,
        owner: { token: profile.ownerId, name: "admin" },
        deliverable: "## 巡检报告 #2\n发现 gateway 502 异常并定位到 upstream timeout。",
        summary: "发现 gateway 502 异常",
        stepOutputs: [{ step: 1, label: "日志核查", text: "详细日志内容" }],
      } as any,
      {
        id: "t-child-3",
        scheduleTemplateId: tplId,
        runSeq: 3,
        templateTitle: "每小时巡检告警",
        title: "每小时巡检告警 #3",
        text: "每小时巡检日志并通知异常",
        status: "failed",
        workSession: sFail.id,
        createdAt: now - 30_000,
        finishedAt: now - 25_000,
        profile: "lightweight",
        cwd: chainDir,
        workspaceId: tplId,
        owner: { token: profile.ownerId, name: "admin" },
        error: "上游接口超时",
      } as any,
      {
        id: "t-child-4",
        scheduleTemplateId: tplId,
        runSeq: 4,
        templateTitle: "每小时巡检告警",
        title: "每小时巡检告警 #4",
        text: "每小时巡检日志并通知异常",
        status: "running",
        workSession: sActive.id,
        createdAt: now - 5_000,
        profile: "lightweight",
        cwd: chainDir,
        workspaceId: tplId,
        owner: { token: profile.ownerId, name: "admin" },
      } as any,
    );
  });

  // Seed chat message referencing ended child run t-child-2
  const chatSession = await employee.chat(profile.ownerId);
  await instance.store.append(chatSession.id, {
    role: "assistant",
    text: "本次巡检发现 gateway 502 异常。",
    delivery: true,
    tasks: [{ id: "t-child-2", title: "每小时巡检告警 #2", status: "done" }],
  });

  // 1. GET /api/employees/:id excludes ended child runs by default, keeps template + open child run + normal finished task
  const empRes = await fetch(`${origin}/api/employees/${empId}?finishedLimit=50`, { headers: { Cookie: cookie } });
  assert.equal(empRes.status, 200, await empRes.clone().text());
  const empJson = (await empRes.json()) as any;
  const topIds = (empJson.tasks as any[]).map((x) => x.id);
  assert(topIds.includes(tplId), "template must appear in top-level tasks");
  assert(topIds.includes("t-child-4"), "active child run must appear in top-level tasks");
  assert(topIds.includes("t-normal-done"), "normal ended task must appear in top-level tasks");
  assert(!topIds.includes("t-child-1"), "ended silent child must be excluded from top-level tasks");
  assert(!topIds.includes("t-child-2"), "ended delivered child must be excluded from top-level tasks");
  assert(!topIds.includes("t-child-3"), "ended failed child must be excluded from top-level tasks");
  assert.equal(empJson.totalFinishedTasks, 1, "totalFinishedTasks must not count ended schedule children");

  // Opt-in includeScheduleRuns=1 includes ended child runs
  const empAllRes = await fetch(`${origin}/api/employees/${empId}?finishedLimit=50&includeScheduleRuns=1`, { headers: { Cookie: cookie } });
  const empAllJson = (await empAllRes.json()) as any;
  assert((empAllJson.tasks as any[]).some((x) => x.id === "t-child-2"));

  // includeAllTasks=1 WITHOUT includeScheduleRuns=1 still excludes ended schedule child runs ("加载全部历史任务")
  const empFullNoRunsRes = await fetch(`${origin}/api/employees/${empId}?includeAllTasks=1`, { headers: { Cookie: cookie } });
  assert.equal(empFullNoRunsRes.status, 200, await empFullNoRunsRes.clone().text());
  const empFullNoRunsJson = (await empFullNoRunsRes.json()) as any;
  const fullNoRunsIds = (empFullNoRunsJson.tasks as any[]).map((x) => x.id);
  assert(fullNoRunsIds.includes(tplId));
  assert(fullNoRunsIds.includes("t-child-4"));
  assert(fullNoRunsIds.includes("t-normal-done"));
  assert(!fullNoRunsIds.includes("t-child-1"));
  assert(!fullNoRunsIds.includes("t-child-2"));
  assert(!fullNoRunsIds.includes("t-child-3"));
  assert.equal(empFullNoRunsJson.totalFinishedTasks, 1);

  const empFullWithRunsRes = await fetch(`${origin}/api/employees/${empId}?includeAllTasks=1&includeScheduleRuns=1`, { headers: { Cookie: cookie } });
  const empFullWithRunsJson = (await empFullWithRunsRes.json()) as any;
  assert((empFullWithRunsJson.tasks as any[]).some((x) => x.id === "t-child-2"));

  // 2. GET /api/employees/:id/schedules/:templateId/runs (filters + beforeSeq + stepSummaries + 404)
  const notableRes = await fetch(`${origin}/api/employees/${empId}/schedules/${tplId}/runs?limit=2&stepSummaries=1`, { headers: { Cookie: cookie } });
  assert.equal(notableRes.status, 200, await notableRes.clone().text());
  const notableJson = (await notableRes.json()) as any;
  assert.equal(notableJson.templateId, tplId);
  assert.deepEqual(notableJson.runs.map((r: any) => r.id), ["t-child-4", "t-child-3"]);
  assert.equal(notableJson.hasMore, true);
  assert.equal(notableJson.nextBeforeSeq, 3);

  const page2Res = await fetch(`${origin}/api/employees/${empId}/schedules/${tplId}/runs?limit=2&beforeSeq=${notableJson.nextBeforeSeq}`, { headers: { Cookie: cookie } });
  const page2Json = (await page2Res.json()) as any;
  assert.deepEqual(page2Json.runs.map((r: any) => r.id), ["t-child-2"]);
  assert.equal(page2Json.hasMore, false);

  const allRunsRes = await fetch(`${origin}/api/employees/${empId}/schedules/${tplId}/runs?includeSilent=1&limit=10`, { headers: { Cookie: cookie } });
  const allRunsJson = (await allRunsRes.json()) as any;
  assert.deepEqual(allRunsJson.runs.map((r: any) => r.id), ["t-child-4", "t-child-3", "t-child-2", "t-child-1"]);

  const silentOnlyRes = await fetch(`${origin}/api/employees/${empId}/schedules/${tplId}/runs?filter=silent`, { headers: { Cookie: cookie } });
  const silentOnlyJson = (await silentOnlyRes.json()) as any;
  assert.deepEqual(silentOnlyJson.runs.map((r: any) => r.id), ["t-child-1"]);

  const badTplRes = await fetch(`${origin}/api/employees/${empId}/schedules/t-normal-done/runs`, { headers: { Cookie: cookie } });
  assert.equal(badTplRes.status, 404);

  // 3. GET /api/employees/:id/tasks/:taskId
  const detailRes = await fetch(`${origin}/api/employees/${empId}/tasks/t-child-2`, { headers: { Cookie: cookie } });
  assert.equal(detailRes.status, 200, await detailRes.clone().text());
  const detailJson = (await detailRes.json()) as any;
  assert.equal(detailJson.id, "t-child-2");
  assert.equal(detailJson.templateTitle, "每小时巡检告警");
  assert.equal(detailJson.stepOutputs[0].text, "详细日志内容");

  const missingTaskRes = await fetch(`${origin}/api/employees/${empId}/tasks/t-does-not-exist`, { headers: { Cookie: cookie } });
  assert.equal(missingTaskRes.status, 404);

  // 4. GET /api/employees/:id/chat returns taskStatus for ended child runs referenced in messages
  const chatRes = await fetch(`${origin}/api/employees/${empId}/chat?limit=20`, { headers: { Cookie: cookie } });
  assert.equal(chatRes.status, 200, await chatRes.clone().text());
  const chatJson = (await chatRes.json()) as any;
  assert.equal(chatJson.taskStatus?.["t-child-2"], "done");

  // 5. GET /api/employees/:id/tasks/search excludes silent child runs by default, includes with includeSilent=1
  const searchDefRes = await fetch(`${origin}/api/employees/${empId}/tasks/search?q=${encodeURIComponent("巡检")}`, { headers: { Cookie: cookie } });
  const searchDefJson = (await searchDefRes.json()) as any;
  assert(!searchDefJson.hits.some((h: any) => h.id === "t-child-1"), "silent child must be excluded from default search");
  assert(searchDefJson.hits.some((h: any) => h.id === "t-child-2" && h.runSeq === 2 && h.scheduleTemplateId === tplId));

  const searchAllRes = await fetch(`${origin}/api/employees/${empId}/tasks/search?q=${encodeURIComponent("巡检")}&includeSilent=1`, { headers: { Cookie: cookie } });
  const searchAllJson = (await searchAllRes.json()) as any;
  assert(searchAllJson.hits.some((h: any) => h.id === "t-child-1" && h.silent === true));

  // 6. GET /api/debug/sessions exposes schedule metadata and filters by excludeSilent / templateId
  const dbgRes = await fetch(`${origin}/api/debug/sessions?paged=1&templateId=${tplId}&excludeSilent=1`, { headers: { Cookie: cookie } });
  assert.equal(dbgRes.status, 200, await dbgRes.clone().text());
  const dbgJson = (await dbgRes.json()) as any;
  assert(dbgJson.sessions.some((s: any) => s.taskId === "t-child-2" && s.runSeq === 2 && s.scheduleTemplateId === tplId));
  assert(!dbgJson.sessions.some((s: any) => s.taskId === "t-child-1"), "excludeSilent=1 must filter silent run session");

  // 7. Workspace directory label for chains/<tplId> preserves template title (not overwritten by child run #4)
  const botWsDir = join(wsRoot, "bots", empId);
  await mkdir(join(botWsDir, "chains", tplId), { recursive: true });
  const wsCtx = await resolveWorkspace(
    { id: profile.ownerId, username: "admin", role: "admin" } as any,
    {
      employees: [
        {
          id: empId,
          name: profile.name,
          cwd: botWsDir,
          tasks: [
            { id: tplId, title: "每小时巡检告警", workspaceId: tplId },
            { id: "t-child-4", title: "每小时巡检告警 #4", workspaceId: tplId, scheduleTemplateId: tplId },
          ],
        },
      ],
    },
  );
  const wsListing = await listWorkspaceDir(wsCtx, `bots/${empId}/chains`);
  const wsEntry = wsListing.items.find((e) => e.name === tplId);
  assert.equal(wsEntry?.employeeName, "每小时巡检告警", "child run title must not overwrite template chain workspace label");

  // 7b. POST /api/employees/:id/messages hydrates ChatTaskRef with Option B schedule metadata
  const prevRun = instance.engine.submitChat;
  let capturedMsg: any;
  instance.engine.submitChat = async (_sid, msg) => { capturedMsg = msg; };
  try {
    const postRes = await fetch(`${origin}/api/employees/${empId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders },
      body: JSON.stringify({
        text: "对比模板和第 2 次巡检",
        taskRefs: [{ id: tplId }, { id: "t-child-2", intent: "follow_up" }],
      }),
    });
    assert.equal(postRes.status, 200, await postRes.clone().text());
    assert.equal(capturedMsg?.taskRefs?.length, 2);
    assert.equal(capturedMsg.taskRefs[0].isScheduleTemplate, true);
    assert.equal(capturedMsg.taskRefs[1].scheduleTemplateId, tplId);
    assert.equal(capturedMsg.taskRefs[1].runSeq, 2);
  } finally {
    instance.engine.submitChat = prevRun;
  }

  // 8. Model tools: employee_status(templateId=...) and employee_task_inspect(taskId=templateId)
  const chatTools = await Tools.create(instance.engine, chatSession, await instance.engine.config(), new AbortController().signal, () => {});
  const statusRuns = await chatTools.execute({ id: "st1", name: "employee_status", arguments: { templateId: tplId } }, {} as any);
  assert.equal(statusRuns.value.templateId, tplId);
  assert(!statusRuns.value.runs.some((r: any) => r.id === "t-child-1"), "default employee_status(templateId) omits silent done runs");
  assert(statusRuns.value.runs.some((r: any) => r.id === "t-child-2"));

  const inspectTpl = await chatTools.execute({ id: "in1", name: "employee_task_inspect", arguments: { taskId: tplId, section: "overview" } }, {} as any);
  assert.equal(inspectTpl.value.isScheduleTemplate, true);
  assert(String(inspectTpl.text || "").includes("最近一次交付正文"));
  assert(String(inspectTpl.text || "").includes("测试模式：仅推送测试群"));

  const inspectDeliv = await chatTools.execute({ id: "in2", name: "employee_task_inspect", arguments: { taskId: tplId, section: "deliverable" } }, {} as any);
  assert.equal(inspectDeliv.value.delegatedFromTemplate, tplId);
  assert(String(inspectDeliv.text || "").includes("gateway 502 异常"));
});
