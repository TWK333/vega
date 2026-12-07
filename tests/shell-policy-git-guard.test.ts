import { test } from "node:test";
import assert from "node:assert/strict";
import {
  inspectDangerousGitCommand,
  isMutatingGitCommand,
  type GitGuardHit,
} from "../server/core/shell-policy";

function kinds(hits: GitGuardHit[]) {
  return hits.map((h) => h.kind);
}

test("inspectDangerousGitCommand allows routine safe Git operations", () => {
  const safeCommands = [
    "git status",
    "git log --oneline -20",
    "git diff origin/main..HEAD",
    "git fetch origin --prune",
    "git pull --ff-only origin main",
    "git add -A && git commit -m 'feat: implement'",
    "git switch -c version/261211/feat/x 1381204",
    "git checkout -b version/261211/feat/x origin/release",
    "git checkout --detach origin/dev",
    "git switch --detach origin/develop",
    "git worktree add -b feat/new /tmp/wt origin/release",
    "git worktree add --detach /tmp/wt-int origin/dev",
    "git cherry-pick bc105b18d",
    "git cherry-pick --abort",
    "git merge origin/feature-x",
    "git merge --abort",
    "git rebase --abort",
    "git push origin HEAD:dev",
    "git push -u origin version/261211/feat/x",
    "git push origin refs/heads/feat:refs/heads/feat",
    "git push --dry-run -f origin feat",
    "git push -fn origin feat",
    "git push -dn origin feat",
    "git push --force-with-lease -n origin feat",
    "git push --force --dry-run origin HEAD:refs/heads/feat",
    "git push git@git.tencent.com:databrain/backend/intelligence-pc-backend.git",
    "git push git@git.tencent.com:databrain/backend/intelligence-pc-backend.git HEAD:dev",
    "git branch -a",
    "git branch -r",
    "git branch --show-current",
    "git branch -d already-merged-branch",
    "git reset --soft HEAD~1",
    "git reset --mixed HEAD~1",
    "git reset HEAD src/app.ts",
    "git reset --hard",
    "git reset --hard HEAD",
    "git reset --hard ORIG_HEAD",
    "git checkout -- -B",
    "git checkout -b -B origin/main",
    "echo 'git push -f origin feat'",
    'git commit -m "avoid git push -f and git checkout -B"',
  ];

  for (const cmd of safeCommands) {
    assert.deepEqual(inspectDangerousGitCommand(cmd), [], `expected safe: ${cmd}`);
  }
});

test("inspectDangerousGitCommand catches force_push variants including combined short flags and +refspecs", () => {
  const cases: Array<[string, string]> = [
    ["git push -f origin HEAD:refs/heads/version/261211/feat/x", "origin/version/261211/feat/x"],
    ["git push --force origin feat", "origin/feat"],
    ["git push --force-with-lease origin feat", "origin/feat"],
    ["git push --force-with-lease=feat:abc123 origin feat", "origin/feat"],
    ["git push --force-if-includes origin feat", "origin/feat"],
    ["git push -uf origin feat", "origin/feat"],
    ["git push -fu origin feat", "origin/feat"],
    ["git push -qvf origin HEAD:feat", "origin/feat"],
    ["git push -o ci.skip -f origin feat", "origin/feat"],
    ["git push origin +feat", "origin/feat"],
    ["git push origin +HEAD:refs/heads/feat", "origin/feat"],
    ["git push -f -- origin feat", "origin/feat"],
    ["git push origin feat --force", "origin/feat"],
    ["git push --mirror origin", "origin/*"],
    ["git push -f", "default/HEAD"],
  ];

  for (const [cmd, expectedTarget] of cases) {
    const hits = inspectDangerousGitCommand(cmd, { defaultDir: "/repo/be" });
    assert.equal(hits.length, 1, cmd);
    assert.equal(hits[0].kind, "force_push", cmd);
    assert.equal(hits[0].targetRef, expectedTarget, cmd);
    assert.equal(hits[0].dir, "/repo/be", cmd);
    assert.equal(hits[0].fingerprint, `git:force_push:/repo/be:${expectedTarget}`, cmd);
    assert.ok(hits[0].summary.length > 0 && hits[0].safeAlternative.length > 0);
  }
});

test("inspectDangerousGitCommand catches delete_remote_ref without false-positiving SCP URLs", () => {
  const safeScp = inspectDangerousGitCommand("git push git@host:org/repo.git feat");
  assert.deepEqual(safeScp, []);

  const delScp = inspectDangerousGitCommand("git push git@host:org/repo.git :old-feat");
  assert.equal(delScp.length, 1);
  assert.equal(delScp[0].kind, "delete_remote_ref");
  assert.equal(delScp[0].targetRef, "git@host:org/repo.git/old-feat");

  for (const [cmd, expectedTarget] of [
    ["git push origin :old-feat", "origin/old-feat"],
    ["git push origin :refs/heads/old-feat", "origin/old-feat"],
    ["git push origin +:old-feat", "origin/old-feat"],
    ["git push -d origin old-feat", "origin/old-feat"],
    ["git push --delete origin old-feat", "origin/old-feat"],
    ["git push -df origin old-feat", "origin/old-feat"],
  ] as const) {
    const hits = inspectDangerousGitCommand(cmd);
    assert.equal(hits.length, 1, cmd);
    assert.equal(hits[0].kind, "delete_remote_ref", cmd);
    assert.equal(hits[0].targetRef, expectedTarget, cmd);
  }

  // Mixed force push and remote delete in a single command returns BOTH hits
  const mixed = inspectDangerousGitCommand("git push origin +feat :old-feat");
  assert.deepEqual(kinds(mixed), ["delete_remote_ref", "force_push"]);
  assert.equal(mixed[0].targetRef, "origin/old-feat");
  assert.equal(mixed[1].targetRef, "origin/feat");
});

test("inspectDangerousGitCommand catches force_branch_delete, force_branch_reset, and destructive_reset", () => {
  for (const [cmd, expectedKind, expectedTarget] of [
    ["git branch -D old-feat", "force_branch_delete", "old-feat"],
    ["git branch -Df old-feat", "force_branch_delete", "old-feat"],
    ["git branch -fd old-feat", "force_branch_delete", "old-feat"],
    ["git branch -d -f old-feat", "force_branch_delete", "old-feat"],
    ["git branch --delete --force old-feat", "force_branch_delete", "old-feat"],
    ["git branch -D -- -weird", "force_branch_delete", "-weird"],
    ["git update-ref -d refs/heads/old-feat", "force_branch_delete", "old-feat"],
    ["git branch -f feat origin/dev", "force_branch_reset", "feat"],
    ["git branch --force feat origin/dev", "force_branch_reset", "feat"],
    ["git branch -M old feat", "force_branch_reset", "feat"],
    ["git branch -C old feat", "force_branch_reset", "feat"],
    ["git checkout -B version/261211/feat/x origin/dev", "force_branch_reset", "version/261211/feat/x"],
    ["git checkout -qB feat origin/dev", "force_branch_reset", "feat"],
    ["git checkout -Bfeat origin/dev", "force_branch_reset", "feat"],
    ["git switch -C feat origin/dev", "force_branch_reset", "feat"],
    ["git switch -qC feat origin/dev", "force_branch_reset", "feat"],
    ["git switch --force-create feat origin/dev", "force_branch_reset", "feat"],
    ["git switch --force-create=feat origin/dev", "force_branch_reset", "feat"],
    ["git worktree add -B feat /tmp/wt origin/dev", "force_branch_reset", "feat"],
    ["git update-ref refs/heads/feat 03b78b17f", "force_branch_reset", "feat"],
    ["git update-ref --stdin", "force_branch_reset", "stdin"],
    ["git reset --hard origin/dev", "destructive_reset", "origin/dev"],
    ["git reset --hard HEAD~1", "destructive_reset", "HEAD~1"],
    ["git reset --hard 03b78b17f", "destructive_reset", "03b78b17f"],
  ] as const) {
    const hits = inspectDangerousGitCommand(cmd);
    assert.equal(hits.length, 1, cmd);
    assert.equal(hits[0].kind, expectedKind, cmd);
    assert.equal(hits[0].targetRef, expectedTarget, cmd);
  }
});

test("piggyback compound commands return ALL dangerous hits with accurate per-segment directory binding", () => {
  // Real incident pattern: reset onto origin/dev + cherry-pick + force push
  const cmd =
    "cd /workspace/be-intel-feat && git checkout -B version/261211/feat/x origin/dev && git cherry-pick bc105b18d && git push -f origin HEAD:refs/heads/version/261211/feat/x";
  const hits = inspectDangerousGitCommand(cmd);
  assert.equal(hits.length, 2);
  assert.deepEqual(
    hits.map((h) => [h.kind, h.dir, h.targetRef, h.fingerprint]),
    [
      [
        "force_branch_reset",
        "/workspace/be-intel-feat",
        "version/261211/feat/x",
        "git:force_branch_reset:/workspace/be-intel-feat:version/261211/feat/x",
      ],
      [
        "force_push",
        "/workspace/be-intel-feat",
        "origin/version/261211/feat/x",
        "git:force_push:/workspace/be-intel-feat:origin/version/261211/feat/x",
      ],
    ],
  );

  // Per-segment -C and sequential cd changes bind independently
  const multiRepo =
    "git -C/repo/be checkout -B feat origin/dev && git -C /repo/fe push -f origin feat";
  const multiHits = inspectDangerousGitCommand(multiRepo);
  assert.equal(multiHits.length, 2);
  assert.equal(multiHits[0].dir, "/repo/be");
  assert.equal(multiHits[0].fingerprint, "git:force_branch_reset:/repo/be:feat");
  assert.equal(multiHits[1].dir, "/repo/fe");
  assert.equal(multiHits[1].fingerprint, "git:force_push:/repo/fe:origin/feat");

  // Subshell cd does not leak out to subsequent commands
  const subshell = "(cd /repo/a && git status) && git push -f origin feat";
  const subHits = inspectDangerousGitCommand(subshell, { defaultDir: "/repo/root" });
  assert.equal(subHits.length, 1);
  assert.equal(subHits[0].dir, "/repo/root");
});

test("parser handles redirections, comments, global git flags, control prefixes, bash -c, and Windows git.exe", () => {
  // Output redirections NEVER fail-open and redirect target is not mistaken for refspec
  const redir = inspectDangerousGitCommand("git push -f origin feat > /tmp/push.log 2>&1");
  assert.equal(redir.length, 1);
  assert.equal(redir[0].kind, "force_push");
  assert.equal(redir[0].targetRef, "origin/feat");

  const safeRedir = inspectDangerousGitCommand("git push origin feat > /tmp/push.log 2>&1");
  assert.deepEqual(safeRedir, []);

  // Comments isolate `;` on the same line, but not following lines
  assert.deepEqual(
    inspectDangerousGitCommand("echo ok # git push -f origin feat ; git checkout -B a b"),
    [],
  );
  const afterComment = inspectDangerousGitCommand("echo ok # comment\ngit push -f origin feat");
  assert.equal(afterComment.length, 1);
  assert.equal(afterComment[0].kind, "force_push");

  // Attached/equals global git flags AND unknown leading `-*` flags do not fail-open
  const globalFlags = inspectDangerousGitCommand(
    'git --no-pager -C/repo/a -c core.sshCommand="ssh -i /k" --git-dir=/repo/a/.git --unknown-flag push -uf origin feat',
  );
  assert.equal(globalFlags.length, 1);
  assert.equal(globalFlags[0].kind, "force_push");
  assert.equal(globalFlags[0].dir, "/repo/a");
  assert.equal(globalFlags[0].targetRef, "origin/feat");

  // Control prefixes (`if`, `while`, `until`, `exec`, `env`, `timeout`)
  for (const cmd of [
    "if git push -f origin feat; then echo done; fi",
    "exec git checkout -B feat origin/dev",
    "while git branch -D old; do break; done",
    "timeout 30 env GIT_TRACE=1 git push --force origin feat",
    'echo "$(git push -f origin feat)"',
  ]) {
    assert.equal(inspectDangerousGitCommand(cmd).length, 1, cmd);
  }

  // Shell wrappers: bash -c, sh -ec, pwsh -Command, cmd /c
  const bashC = inspectDangerousGitCommand(`bash -lc 'cd /repo/x && git push -f origin feat'`);
  assert.equal(bashC.length, 1);
  assert.equal(bashC[0].kind, "force_push");
  assert.equal(bashC[0].dir, "/repo/x");

  const shC = inspectDangerousGitCommand(`sh -eu -c "git checkout -B feat origin/dev"`);
  assert.equal(shC.length, 1);
  assert.equal(shC[0].kind, "force_branch_reset");

  const pwshC = inspectDangerousGitCommand(
    `pwsh -NoProfile -Command "Set-Location 'D:\\code\\repo'; git.exe push -f origin feat"`,
    { windows: true },
  );
  assert.equal(pwshC.length, 1);
  assert.equal(pwshC[0].kind, "force_push");
  assert.equal(pwshC[0].dir, "d:/code/repo");
  assert.equal(pwshC[0].fingerprint, "git:force_push:d:/code/repo:origin/feat");

  const cmdC = inspectDangerousGitCommand(
    `cmd /c "cd /d C:\\work\\app && git.exe checkout -B feat origin/dev"`,
    { windows: true },
  );
  assert.equal(cmdC.length, 1);
  assert.equal(cmdC[0].kind, "force_branch_reset");
  assert.equal(cmdC[0].dir, "c:/work/app");

  // PowerShell tight brace block, call operator &, eval, --all/--tags, and reflog syntax @{u}/HEAD@{1}
  const psTight = inspectDangerousGitCommand(
    `if ($true){& "C:\\Program Files\\Git\\bin\\git.exe" push -f origin feat}`,
    { windows: true },
  );
  assert.equal(psTight.length, 1);
  assert.equal(psTight[0].kind, "force_push");
  assert.equal(psTight[0].targetRef, "origin/feat");

  const evalHit = inspectDangerousGitCommand(`eval "git push -f --all origin"`);
  assert.equal(evalHit.length, 1);
  assert.equal(evalHit[0].targetRef, "origin/*");

  const tagsHit = inspectDangerousGitCommand(`git push -f --tags origin`);
  assert.equal(tagsHit.length, 1);
  assert.equal(tagsHit[0].targetRef, "origin/tags/*");

  const reflogReset = inspectDangerousGitCommand(`git reset --hard @{u}`);
  assert.equal(reflogReset.length, 1);
  assert.equal(reflogReset[0].kind, "destructive_reset");
  assert.equal(reflogReset[0].targetRef, "@{u}");

  const headReflogReset = inspectDangerousGitCommand(`git reset --hard HEAD@{1}`);
  assert.equal(headReflogReset.length, 1);
  assert.equal(headReflogReset[0].kind, "destructive_reset");
  assert.equal(headReflogReset[0].targetRef, "HEAD@{1}");
});

test("isMutatingGitCommand distinguishes mutating git operations from read-only git probes and comments", () => {
  for (const cmd of [
    "git merge origin/develop; echo MERGE_DONE",
    "git -C/repo/be cherry-pick bc105b18d > /tmp/cp.log 2>&1",
    "cd /repo && git push origin HEAD:dev",
    "git fetch origin dev",
    "git pull --ff-only",
    "git rebase origin/main",
    "git checkout -b feat/x origin/release",
    "git switch -c feat/x",
    "git reset --hard HEAD",
    "git branch new-branch",
    "git worktree add -b feat /tmp/wt origin/release",
    "git commit -m 'msg'",
    "git stash push",
    `bash -c "git merge origin/dev"`,
    "git.exe merge origin/dev",
  ]) {
    assert.equal(isMutatingGitCommand(cmd, { windows: cmd.includes("git.exe") }), true, `expected mutating: ${cmd}`);
  }

  for (const cmd of [
    "git status --short",
    "git -C/repo/be status > /tmp/status.txt",
    "git log --oneline -10",
    "git diff origin/dev..origin/release --stat",
    "git rev-list --count origin/dev..origin/release",
    "git rev-parse --verify origin/release",
    "git branch -a",
    "git branch --show-current",
    "git worktree list",
    "git remote -v",
    "git stash list",
    "git --version",
    "echo ok # git merge origin/dev",
    "npm test",
  ]) {
    assert.equal(isMutatingGitCommand(cmd), false, `expected non-mutating: ${cmd}`);
  }
});
