import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ChromeBridge } from "../server/core/chrome-bridge";
import { shell, Tools } from "../server/core/tools";
import { assertShellCommand, explicitShellDirectory, isReadOnlyShellProbe, SHELL_POLICY_ERROR } from "../server/core/shell-policy";
import { LocalAgents, localShell } from "../server/core/local-agent";
import { Store } from "../server/core/store";
import { Vault } from "../server/core/vault";
import { TaskNotRunningError } from "../server/core/employee";
import { CODING_RULES } from "../server/core/prompt";
import commandCases from "../local/testdata/shell-policy.json";

test("model commands explicitly address a checkout on the execution platform", () => {
  assert.equal(explicitShellDirectory("set -eu\ncd '/repo a' && git status", false), "/repo a");
  assert.equal(explicitShellDirectory("set -euo pipefail\ncd /repo && npm test", false), "/repo");
  assert.equal(explicitShellDirectory('git -C "D:/repo a" status', true), 'D:/repo a');
  assert.equal(explicitShellDirectory("Set-Location -LiteralPath 'C:\\repo a'; npm test", true), 'C:\\repo a');
  for (const command of [
    'node --version',
    'pwd',
    'which node; node --version',
    'node --version; echo "---"; ls -la /workspace/home',
    'cat /repo/file',
    'ls -la /repo | head -n 10',
    'mkdir -p /repo/a && ls /repo/a',
  ])
    assert.equal(explicitShellDirectory(command, false), null, command);
  for (const command of ['cd ../repo; git status', 'cd subdir && ls', 'git -C ../repo status', 'cd C:\\repo && ls'])
    assert.throws(() => explicitShellDirectory(command, false), /绝对路径/, command);
  for (const command of ['cd D:repo; git status', 'Set-Location .\\repo; git status', 'cd /repo && ls'])
    assert.throws(() => explicitShellDirectory(command, true), /绝对路径/, command);
});
const cleanup: (() => any)[] = [];
afterEach(async () => {
  for (const f of cleanup.splice(0).reverse()) await f();
});
test("Chrome extension bridge pairing, client identity binding and no unauthorized commands", async () => {
  const bridge = new ChromeBridge();
  cleanup.push(() => bridge.close());
  await bridge.start();
  const origin = `http://127.0.0.1:${bridge.port}`,
    extension = "chrome-extension://bhiemmbmefifaloapbcopihahhckolce";
  const post = async (path: string, value: any, headers: any = {}) =>
    fetch(origin + path, {
      method: "POST",
      headers: {
        Origin: extension,
        "Content-Type": "application/json",
        ...headers,
      },
      body: JSON.stringify(value),
    });
  const bad = await post("/pair", {}, { Origin: "https://evil.test" });
  assert.equal(bad.status, 403);
  await bad.text();
  const pair = await (await post("/pair", {})).json();
  const clientId = crypto.randomUUID(),
    headers = { Authorization: "Bearer " + pair.token };
  const poll = post("/poll", { clientId }, headers);
  for (let i = 0; i < 100 && !bridge.clients.has(clientId); i++)
    await new Promise((yes) => setTimeout(yes, 5));
  const command = bridge.request("tabs", {});
  const payload = await (await poll).json();
  assert.equal(payload.command.operation, "tabs");
  const wrong = await post(
    "/reply",
    {
      clientId: crypto.randomUUID(),
      id: payload.command.id,
      result: { hijack: true },
    },
    headers,
  );
  await wrong.text();
  assert(bridge.pending.has(payload.command.id), "Wrong client forged a reply");
  await (
    await post(
      "/reply",
      {
        clientId,
        id: payload.command.id,
        result: { tabs: [{ tag: "stable" }] },
      },
      headers,
    )
  ).text();
  assert.equal((await command).tabs[0].tag, "stable");
  assert.equal(bridge.pending.size, 0);
});
test("shell uses real PowerShell/POSIX process and preserves split UTF-8 output", async () => {
  const script =
    "const b=Buffer.from('你好');let i=0;const t=setInterval(()=>{process.stdout.write(b.subarray(i,i+1));if(++i===b.length)clearInterval(t)},5)";
  const quote = (s: string) =>
    process.platform === "win32"
      ? "'" + s.replaceAll("'", "''") + "'"
      : "'" + s.replaceAll("'", "'\\''") + "'";
  const command =
    (process.platform === "win32" ? "& " : "") +
    quote(process.execPath) +
    " -e " +
    quote(script);
  const result = await shell(
    process.cwd(),
    { command, timeout: 10 },
    new AbortController().signal,
    () => {},
  );
  assert.equal(result.error, false, JSON.stringify(result.value));
  assert.equal(result.value.output, "你好");
});
test("shell policy permits browser cold starts but rejects shell navigation and desktop automation", () => {
  for (const command of commandCases.blocked)
    assert.throws(() => assertShellCommand(command), { message: SHELL_POLICY_ERROR }, command);
  for (const command of commandCases.allowed)
    assert.doesNotThrow(() => assertShellCommand(command), command);
});
test("forbidden shell input is rejected before server spawn or local job dispatch", async (t) => {
  const signal = new AbortController().signal;
  const command = "throw 'must not execute'; [Native]::SetCursorPos(10, 20)";
  let sent = 0;
  const hub = new LocalAgents();
  t.after(() => hub.close());
  hub.connect("alice", { instance: "a".repeat(32), clientId: "b".repeat(32), platform: "windows", cwd: "C:\\client" }, { send: () => { sent++; }, close() {} });
  const agent = hub.active("alice")!;
  await assert.rejects(shell(process.cwd(), { command }, signal, () => {}), { message: SHELL_POLICY_ERROR });
  await assert.rejects(localShell(hub, agent, agent.cwd, { command }, signal), { message: SHELL_POLICY_ERROR });
  assert.equal(sent, 0);
  assert.equal(agent.pending.size, 0);
});
test("computer and coding scenes retain shell without allowing desktop automation", async (t) => {
  const store = await Store.open(":memory:");
  t.after(async () => await store.close());
  const session = await store.newSession({ scene: "computer" });
  const tools = await Tools.create({ store, vault: new Vault(store), mcpFor: () => ({}) } as any, session, { model: "", provider: {} }, new AbortController().signal, () => {});
  const definitions = await tools.definitions();
  assert(definitions.some((tool) => tool.name === "browser_act"));
  assert(definitions.some((tool) => tool.name === "bash"));
  await assert.rejects(tools.execute({ id: "blocked", name: "bash", arguments: { command: "[Native]::SetCursorPos(10, 20)" } }, {} as any), { message: SHELL_POLICY_ERROR });
  assert.match(await tools.rules(), /禁止.*绕行/);
  assert.match(CODING_RULES, /Chrome 只能通过 browser_\* 工具的授权扩展操作/);
  assert.match(CODING_RULES, /例外仅限进程冷启动/);
  assert.match(CODING_RULES, /确认任务绑定的客户端 Chrome 未启动时/);
  assert.match(CODING_RULES, /网页输入和回车不是系统键盘注入/);
  assert.match(CODING_RULES, /不能用拼接\/打开结果 URL 或读取浏览历史替代并标记完成/);
  assert.match(await tools.rules(), /网页填框和回车用 browser_act/);
  session.scene = "coding";
  assert((await tools.definitions()).some((tool) => tool.name === "bash"));
});
test("bash executes pathless commands and runs leading cd fallbacks inside the shell", async (t) => {
  const store = await Store.open(":memory:");
  t.after(async () => await store.close());
  const session = await store.newSession({ cwd: process.cwd(), scene: "coding" });
  const tools = await Tools.create({ store, vault: new Vault(store), mcpFor: () => ({}) } as any, session, { model: "", provider: {} }, new AbortController().signal, () => {});
  const version = await tools.execute({ id: "node-ver", name: "bash", arguments: { command: "node --version" } }, {} as any);
  assert.equal(version.error, false, JSON.stringify(version.value));
  assert.match(version.value.output, /^v\d+\./);
  const missing = join(tmpdir(), `vega-missing-${Date.now()}-${Math.random().toString(16).slice(2)}`);
  const command = process.platform === "win32"
    ? `cd '${missing.replaceAll("'", "''")}' 2>$null; if (-not $?) { Write-Output fallback }`
    : `cd '${missing.replaceAll("'", "'\\''")}' 2>/dev/null || echo fallback`;
  const fallback = await tools.execute({ id: "cd-fallback", name: "bash", arguments: { command } }, {} as any);
  assert.equal(fallback.error, false, JSON.stringify(fallback.value));
  assert.match(fallback.value.output, /fallback/);
});

test("read-only environment probes bypass device-wide workspace locking while mutating commands still lock", async (t) => {
  for (const cmd of [
    "node --version",
    "pwd",
    "which node; node --version",
    "python3 --version && git --version",
    "Get-Command node",
    'pwd; ls -la; echo "---"; ls -la .. 2>/dev/null | head -50',
    `pwd; echo "--- ls"; ls -la; find / -maxdepth 4 -type d \\( -name 'intelligence-pc-v2*' -o -name 'databrain-pc-home-v2*' \\) 2>/dev/null | head -30`,
    'cd /workspace/fe-ai-native-1120427644140165979 && echo "=== FE branch"; git branch --show-current; git log --oneline -5; git remote -v; git worktree list',
    'cd /workspace/home-ai-native-1120427644140165979 && git status --short | head -20',
    `cd /workspace/fe-ai-native-1120427644140165979 && rg -l "operationLog|buttonLog" --glob '!node_modules' --glob '!dist' . | head -30`,
    'cd /workspace && ls validation-1 2>/dev/null; find /workspace -maxdepth 3 -type d -name node_modules 2>/dev/null | head -10',
    // Real session cases: shell loops, timeout wrapper, git ls-remote, curl GET, jq, node/python one-liners
    `ls -la /device/workspace/repos/; echo '---'; for d in /device/workspace/repos/*; do echo "== $d"; ls "$d" | head -5; done`,
    "git --version; echo '---'; timeout 20 git ls-remote --heads https://git.tencent.com/databrain/front/intelligence-pc-v2 2>&1 | head -20",
    "curl -sS https://example.com/api | jq '.data'",
    "curl -sS -o /dev/null -w '%{http_code}' https://example.com",
    "wget -qO- https://example.com/health",
    "node -e 'console.log(1)'",
    "python3 -c 'import json; print(json.dumps({\"ok\": True}))'",
    "node --version $(id)",
    "ls $(npm root -g)",
    "echo ok > /dev/null",
    "tar -tzf archive.tar.gz | head -20",
  ])
    assert.equal(isReadOnlyShellProbe(cmd), true, cmd);
  for (const cmd of [
    "node --version > /tmp/out",
    "pwd && rm -rf /tmp/x",
    "mkdir -p /repo/a",
    "git fetch origin develop -q",
    "git commit -m test",
    "git branch new-branch",
    "git branch -D old-branch",
    "git diff --output=/tmp/patch",
    "find /tmp -name '*.log' -delete",
    "rg --pre=sh secret .",
    "sort -o out.txt in.txt",
    "cd /repo; pwd; printf ran > stamp.txt",
    "echo hi | tee out.txt",
    "sed -i 's/foo/bar/g' app.ts",
    "curl -sS -o /tmp/a.png https://example.com/a.png",
    "wget https://example.com/a.tar.gz",
    "tar -xzf archive.tar.gz",
    "npm run build",
    "pnpm install",
    "timeout 30 rm -rf /tmp/x",
    "echo $(rm -rf /tmp/x)",
    'echo "$(touch /tmp/flag)"',
    "find . -name '*.tmp' | xargs rm -f",
  ])
    assert.equal(isReadOnlyShellProbe(cmd), false, cmd);

  const store = await Store.open(":memory:");
  t.after(async () => await store.close());
  const session = await store.newSession({ cwd: process.cwd(), scene: "coding", employeeId: "emp-1", taskId: "task-1" });
  const claims: Array<{ hold: boolean; directory: string | null }> = [];
  const fakeEmployee = {
    async findTask() { return undefined; },
    async claimWorkspace(_s: any, hold: boolean, directory: string | null) {
      claims.push({ hold, directory });
      return true;
    },
  };
  const tools = await Tools.create(
    { store, vault: new Vault(store), mcpFor: () => ({}), employeeFor: async () => fakeEmployee, handoffs: { commandSide: async () => undefined } } as any,
    session,
    { model: "", provider: {} },
    new AbortController().signal,
    () => {},
  );
  const probe = await tools.execute({ id: "probe-1", name: "bash", arguments: { command: "node --version" } }, {} as any);
  assert.equal(probe.error, false, JSON.stringify(probe.value));
  assert.equal(claims.length, 0, "read-only probe must not claim a device-wide write lock");
  const mut = await tools.execute({ id: "mut-1", name: "bash", arguments: { command: `node --version > "${join(tmpdir(), `vega-lock-test-${Date.now()}.txt`)}"` } }, {} as any);
  assert.equal(mut.error, false, JSON.stringify(mut.value));
  assert.deepEqual(claims, [{ hold: true, directory: null }]);
});

test("TaskNotRunningError from claimWorkspace returns task_not_running instead of queued workspace contention", async (t) => {
  const store = await Store.open(":memory:");
  t.after(async () => await store.close());
  const session = await store.newSession({ cwd: process.cwd(), scene: "coding", employeeId: "emp-1", taskId: "task-1" });
  const fakeEmployee = {
    async findTask() { return undefined; },
    async claimWorkspace() { throw new TaskNotRunningError("recovering"); },
  };
  const tools = await Tools.create(
    { store, vault: new Vault(store), mcpFor: () => ({}), employeeFor: async () => fakeEmployee, handoffs: { commandSide: async () => undefined } } as any,
    session,
    { model: "", provider: {} },
    new AbortController().signal,
    () => {},
  );
  const res = await tools.execute({ id: "mut-2", name: "bash", arguments: { command: "git fetch origin" } }, {} as any);
  assert.equal(res.error, true);
  assert.equal(res.stop, true);
  assert.equal(res.value.status, "task_not_running");
  assert.match(res.value.error, /已不在运行中.*recovering/);
});

test("explicitShellDirectory scopes isolated /tmp download scripts without locking the whole device", () => {
  assert.equal(
    explicitShellDirectory("mkdir -p /tmp/tapd-imgs && curl -fsSL https://tapd.example/a.png -o /tmp/tapd-imgs/1.png", false),
    "/tmp/tapd-imgs",
  );
  assert.equal(
    explicitShellDirectory("mkdir -p /tmp/tapd-imgs && cp /workspace/secret /tmp/tapd-imgs/1.png", false),
    null,
  );
  assert.equal(
    explicitShellDirectory("mkdir -p /repo/sub && touch /repo/sub/a", false),
    null,
  );
});

test("explicitShellDirectory narrows chain-confined commands to chainCwd without weakening external-path safety", () => {
  const chainCwd = "/workspace/.vega-users/alice/workspace/bots/e1/chains/t1";
  assert.equal(explicitShellDirectory("python3 analyze.py", false, chainCwd), chainCwd);
  assert.equal(explicitShellDirectory("npm test && node check.mjs 2>/dev/null", false, chainCwd), chainCwd);
  assert.equal(explicitShellDirectory("curl -fsSL https://example.test/a.json -o data.json", false, chainCwd), chainCwd);
  assert.equal(explicitShellDirectory(`/usr/bin/python3 ${chainCwd}/script.py > ${chainCwd}/out.txt`, false, chainCwd), chainCwd);
  // Explicit leading cd still locks the target directory directly.
  assert.equal(explicitShellDirectory("cd /workspace/.vega-users/alice/workspace/bots/e1/shared/repo && git status", false, chainCwd), "/workspace/.vega-users/alice/workspace/bots/e1/shared/repo");
  // External paths, traversals, home refs, mid-command cd, and unsafe redirects conservatively fall back to null.
  assert.equal(explicitShellDirectory("rm -rf ../other/file", false, chainCwd), null);
  assert.equal(explicitShellDirectory("cat ~/.bashrc > out.txt", false, chainCwd), null);
  assert.equal(explicitShellDirectory("echo ok && cd /tmp && touch a", false, chainCwd), null);
  assert.equal(explicitShellDirectory("touch /workspace/.vega-users/alice/workspace/bots/e1/shared/x", false, chainCwd), null);
  assert.equal(explicitShellDirectory("echo bad > /usr/bin/evil", false, chainCwd), null);
  // Quoted JSON API paths do not falsely look like external filesystem paths, and leading export precedes cd.
  assert.equal(
    explicitShellDirectory(`curl -X POST https://api.test/op -d '{"path":"/api/v1/permission/operationLog"}' -o out.json`, false, chainCwd),
    chainCwd,
  );
  assert.equal(
    explicitShellDirectory("export NODE_ENV=test && cd /workspace/fe-repo && npm test", false, chainCwd),
    "/workspace/fe-repo",
  );
  // Container root (e.g. legacy user workspace root): extract single child project dir, scope flat commands, fall back on ambiguous subpaths.
  const userRoot = "/device/workspace/.vega-users/alice/workspace";
  assert.equal(
    explicitShellDirectory(`touch ${userRoot}/fe-9648541-r5/stamp.txt`, false, userRoot, { containerRoot: true }),
    `${userRoot}/fe-9648541-r5`,
  );
  assert.equal(
    explicitShellDirectory("curl -fsSL https://example.test/a.json -o data.json", false, userRoot, { containerRoot: true }),
    userRoot,
  );
  assert.equal(
    explicitShellDirectory("rm -rf fe-9648541-r5/tmp", false, userRoot, { containerRoot: true }),
    null,
  );
});

test("isReadOnlyShellProbe handles robocopy /L vs /LOG*: vs normal robocopy and Windows PowerShell backtick escapes", () => {
  // Robocopy: read-only ONLY with /L and no /LOG*:, /SAVE:, or output redirection.
  for (const cmd of [
    "robocopy D:\\src D:\\dst /L /E /NJH /NJS /NDL /NC /NS /BYTES",
    "robocopy.exe D:\\src NULL /l /s /bytes",
    "robocopy \"D:\\my dir\" \"E:\\other\" /L",
  ]) {
    assert.equal(isReadOnlyShellProbe(cmd, { windows: true }), true, cmd);
    assert.equal(isReadOnlyShellProbe(cmd), true, cmd);
  }
  for (const cmd of [
    "robocopy D:\\src D:\\dst /E",
    "robocopy D:\\src D:\\dst /MIR",
    "robocopy D:\\src D:\\dst /L /LOG:C:\\tmp\\scan.log",
    "robocopy D:\\src D:\\dst /L /LOG+:C:\\tmp\\scan.log",
    "robocopy D:\\src D:\\dst /L /UNILOG:C:\\tmp\\scan.log",
    "robocopy D:\\src D:\\dst /L /UNILOG+:C:\\tmp\\scan.log",
    "robocopy D:\\src D:\\dst /L /SAVE:job1",
    "robocopy D:\\src D:\\dst /L > C:\\tmp\\out.txt",
  ]) {
    assert.equal(isReadOnlyShellProbe(cmd, { windows: true }), false, cmd);
    assert.equal(isReadOnlyShellProbe(cmd), false, cmd);
  }

  // Windows PowerShell backticks inside and outside double quotes are escape characters, NOT POSIX command substitution.
  for (const cmd of [
    'Get-ChildItem D:\\ | ForEach-Object { "$($_.Name)`t$($_.Length)" }',
    'Write-Output "line1`nline2`t`"quoted`""',
    'Write-Output foo`tbar`nbaz',
    "robocopy D:\\src D:\\dst `\n  /L /S /BYTES",
    "robocopy D:\\src D:\\dst `\r\n  /L /NJH",
    'Write-Output "C:\\dir\\"; Get-Date',
  ]) {
    assert.equal(isReadOnlyShellProbe(cmd, { windows: true }), true, cmd);
  }

  // Mutating commands hidden inside Windows PowerShell subexpressions, redirects after escaped quotes, or line continuations are still caught!
  for (const cmd of [
    'Write-Output "ok`t$(Remove-Item C:\\tmp\\x)"',
    'Write-Output "hello `"" > C:\\tmp\\evil.txt',
    "robocopy D:\\src D:\\dst `\n  /L /LOG:C:\\tmp\\out.log",
    "robocopy D:\\src D:\\dst `\n  /MIR",
  ]) {
    assert.equal(isReadOnlyShellProbe(cmd, { windows: true }), false, cmd);
  }

  // Default POSIX mode still treats backticks as command substitution and catches mutating inner commands.
  assert.equal(isReadOnlyShellProbe("echo `rm -rf /tmp/x`"), false);
  assert.equal(isReadOnlyShellProbe('echo "`touch /tmp/flag`"'), false);
});
