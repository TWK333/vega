import { test } from "node:test";
import assert from "node:assert/strict";
import {
  extractGitAuditEvidence,
  specialistSystemPrompt,
} from "../server/core/agent-phase";
import {
  checkArgs,
  employeeTools,
  toInternal,
  type ToolContext,
} from "../server/core/public-tools";
import type { Message } from "../server/core/store";

test("extractGitAuditEvidence excludes gate-blocked and pre-execution-rejected calls while capturing executed ops", () => {
  const rows: Message[] = [
    {
      seq: 1,
      role: "assistant",
      calls: [
        { id: "c-blocked", name: "bash", arguments: { command: "cd /repo/be && git push -f origin HEAD:refs/heads/feat/x" } },
        { id: "c-div-blocked", name: "bash", arguments: { command: "cd /repo/be && git merge origin/feat/x" } },
        { id: "c-preexec", name: "bash", arguments: { command: "cd ../rel && git checkout -B feat/x origin/dev" } },
        { id: "c-queued", name: "bash", arguments: { command: "cd /repo/be && git branch -D old-feat" } },
        { id: "c-missing", name: "bash", arguments: { command: "cd /repo/be && git reset --hard origin/dev" } },
        { id: "c-ok", name: "bash", arguments: { command: "cd /repo/be && git worktree add -b feat/x /ws/wt origin/release" } },
      ],
    },
    {
      seq: 2,
      role: "tool",
      callId: "c-blocked",
      name: "bash",
      error: true,
      text: JSON.stringify({ code: "git_approval_required", actionId: "act-1", kind: "force_push" }),
    },
    {
      seq: 2.5,
      role: "tool",
      callId: "c-div-blocked",
      name: "bash",
      error: true,
      text: JSON.stringify({ code: "git_divergence_check_required", actionId: "act-2", kind: "branch_divergence_conflict" }),
    },
    {
      seq: 3,
      role: "tool",
      callId: "c-preexec",
      name: "bash",
      error: true,
      text: "切换目录（cd / Set-Location / git -C）必须使用执行端的绝对路径，不依赖隐式当前目录。本步未执行",
    },
    {
      seq: 4,
      role: "tool",
      callId: "c-queued",
      name: "bash",
      error: true,
      text: JSON.stringify({ status: "queued", reason: "工作区写入占用" }),
    },
    {
      seq: 5,
      role: "tool",
      callId: "c-ok",
      name: "bash",
      text: "Preparing worktree (new branch 'feat/x')\n[exit code: 0]",
    },
  ];

  const audit = extractGitAuditEvidence(rows);
  assert.equal(audit.blockedHighRiskCount, 2);
  assert.equal(audit.highRiskOps.length, 0);
  assert.equal(audit.unapprovedHighRisk.length, 0);
  assert.equal(audit.approvedHighRisk.length, 0);
  assert.equal(audit.pushedRefs.length, 0);
  assert.deepEqual(audit.createdBranches, [
    { branch: "feat/x", base: "origin/release", dir: "/repo/be", seq: 1 },
  ]);
});

test("extractGitAuditEvidence splits executed high-risk ops into approved vs unapproved and handles compound commands", () => {
  const rows: Message[] = [
    {
      seq: 10,
      role: "assistant",
      calls: [
        // Compound command: checkout -B succeeds, later step fails (exit code 1)
        {
          id: "c1",
          name: "bash",
          arguments: {
            command:
              "cd /repo/be && git checkout -B feat/x origin/dev && git cherry-pick abc1234 && false",
          },
        },
        // Compound push where first ref is rejected even with trailing echo exit 0
        {
          id: "c2",
          name: "bash",
          arguments: { command: "cd /repo/be && git push origin HEAD:dev; echo PUSH_DONE" },
        },
        // Compound command with normal push + approved force push + quoted commit message containing fake push
        {
          id: "c3",
          name: "bash",
          arguments: {
            command:
              'cd /repo/be && git commit -m "fix; git push origin fake" && git push origin HEAD:dev && git push -f origin HEAD:refs/heads/feat/x',
          },
        },
      ],
    },
    {
      seq: 11,
      role: "tool",
      callId: "c1",
      name: "bash",
      error: true,
      text: "Switched to and reset branch 'feat/x'\n[exit code: 1]",
    },
    {
      seq: 12,
      role: "tool",
      callId: "c2",
      name: "bash",
      text: " ! [rejected] HEAD -> dev (non-fast-forward)\nerror: failed to push some refs\nPUSH_DONE\n[exit code: 0]",
    },
    {
      seq: 13,
      role: "tool",
      callId: "c3",
      name: "bash",
      text: "   03b78b1..b2c2972  HEAD -> dev\n + bc105b1...b2c2972 HEAD -> feat/x (forced update)\n[exit code: 0]",
    },
  ];

  const audit = extractGitAuditEvidence(rows, {
    approvedFingerprints: new Set(["git:force_push:/repo/be:origin/feat/x"]),
  });

  assert.equal(audit.highRiskOps.length, 2);
  assert.equal(audit.approvedHighRisk.length, 1);
  assert.equal(audit.approvedHighRisk[0].kind, "force_push");
  assert.equal(audit.approvedHighRisk[0].approved, true);
  assert.equal(audit.approvedHighRisk[0].exitCode, 0);

  assert.equal(audit.unapprovedHighRisk.length, 1);
  assert.equal(audit.unapprovedHighRisk[0].kind, "force_branch_reset");
  assert.equal(audit.unapprovedHighRisk[0].approved, false);
  assert.equal(audit.unapprovedHighRisk[0].exitCode, 1);

  // Rejected push at c2 is skipped; fake push inside commit message is ignored; c3's dev push is NOT forced while feat/x IS forced
  assert.deepEqual(
    audit.pushedRefs.map((p) => [p.ref, p.forced]),
    [
      ["origin/dev", false],
      ["origin/feat/x", true],
    ],
  );
});

test("extractGitAuditEvidence tracks backgrounded bash jobs, cycleBoundarySeq scoping, and child phase transcripts", () => {
  const mainRows: Message[] = [
    // Prior recurring cycle (seq <= cycleBoundarySeq=20) — must be ignored!
    {
      seq: 5,
      role: "assistant",
      calls: [{ id: "old-1", name: "bash", arguments: { command: "cd /repo/old && git push -f origin old" } }],
    },
    {
      seq: 6,
      role: "tool",
      callId: "old-1",
      name: "bash",
      text: "[exit code: 0]",
    },
    // Current cycle: backgrounded bash push settled via [后台结果]
    {
      seq: 25,
      role: "assistant",
      calls: [{ id: "bg-1", name: "bash", arguments: { command: "cd /repo/fe && git push -f origin HEAD:refs/heads/feat/y", background: true } }],
    },
    {
      seq: 26,
      role: "tool",
      callId: "bg-1",
      name: "bash",
      text: JSON.stringify({ running: true, jobId: 42 }),
    },
    {
      seq: 27,
      role: "user",
      text: "[后台结果]\njob_id=42 完成\n + aaa1111...bbb2222 HEAD -> feat/y (forced update)\n[exit code: 0]",
    },
  ];

  const codePhaseRows: Message[] = [
    {
      seq: 1,
      role: "assistant",
      calls: [
        { id: "p-1", name: "bash", arguments: { command: "cd /repo/sub && git switch -c feat/sub origin/main" } },
        { id: "p-2", name: "bash", arguments: { command: "cd /repo/sub && git reset --hard origin/dev" } },
      ],
    },
    { seq: 2, role: "tool", callId: "p-1", name: "bash", text: "[exit code: 0]" },
    { seq: 3, role: "tool", callId: "p-2", name: "bash", text: "[exit code: 0]" },
  ];

  const browserPhaseRows: Message[] = [
    {
      seq: 1,
      role: "assistant",
      calls: [{ id: "b-1", name: "bash", arguments: { command: "git push -f origin should-ignore-browser-role" } }],
    },
    { seq: 2, role: "tool", callId: "b-1", name: "bash", text: "[exit code: 0]" },
  ];

  const audit = extractGitAuditEvidence(mainRows, {
    cycleBoundarySeq: 20,
    phaseTranscripts: [
      { phaseSession: "ps-code-1", role: "code_agent", rows: codePhaseRows },
      { phaseSession: "ps-browser-1", role: "browser_agent", rows: browserPhaseRows },
    ],
  });

  // Old cycle seq=5 is ignored; browser_agent is ignored
  assert.equal(audit.unapprovedHighRisk.length, 2);
  const bgHit = audit.unapprovedHighRisk.find((h) => h.kind === "force_push");
  assert.ok(bgHit);
  assert.equal(bgHit.backgrounded, true);
  assert.equal(bgHit.exitCode, 0);
  assert.equal(bgHit.targetRef, "origin/feat/y");
  assert.equal(bgHit.phaseSession, undefined);

  const phaseHit = audit.unapprovedHighRisk.find((h) => h.kind === "destructive_reset");
  assert.ok(phaseHit);
  assert.equal(phaseHit.phaseSession, "ps-code-1");
  assert.equal(phaseHit.targetRef, "origin/dev");

  assert.deepEqual(audit.createdBranches, [
    { branch: "feat/sub", base: "origin/main", dir: "/repo/sub", seq: 1, phaseSession: "ps-code-1" },
  ]);
  assert.deepEqual(audit.pushedRefs, [
    { ref: "origin/feat/y", dir: "/repo/fe", forced: true, seq: 25 },
  ]);
});

test("specialistSystemPrompt embeds invariant Git safety and cross-baseline integration rules", () => {
  for (const role of ["code_agent", "ui_polish_agent"] as const) {
    const prompt = specialistSystemPrompt(role);
    assert.match(prompt, /强推.*改写或重置已有分支基线.*删除分支/);
    assert.match(prompt, /工作原则中的常规开发\/合并\/推送授权绝不涵盖这些操作/);
    assert.match(prompt, /严禁把多人共享的集成联调\/测试分支反向合入功能分支/);
    assert.match(prompt, /git checkout --detach.*git worktree add --detach.*cherry-pick/);
    assert.match(prompt, /git_approval_required.*actionId/);
  }
});

test("task_request_approval schema supports optional actionId and clarifies non-cancelling action rejection", () => {
  const ctx: ToolContext = { kind: "task", taskId: "t1" };
  const schema = employeeTools(ctx).find((t) => t.name === "task_request_approval");
  assert.ok(schema);
  assert.match(schema.description, /actionId/);
  assert.match(schema.description, /不取消整条任务/);
  assert.match(schema.description, /常规授权绝不涵盖强推/);

  const withoutAction = toInternal(
    "task_request_approval",
    checkArgs(schema.parameters, { request: "确认发布" }),
    ctx,
  );
  assert.deepEqual(withoutAction.args, { action: "ask", text: "确认发布" });

  const withAction = toInternal(
    "task_request_approval",
    checkArgs(schema.parameters, { request: "批准强推分支", actionId: "ga_12345" }),
    ctx,
  );
  assert.deepEqual(withAction.args, { action: "ask", text: "批准强推分支", actionId: "ga_12345" });
});
