import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Socket } from "node:net";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { CloudRuntime, cloudFor, within } from "../server/core/cloud";
import { Store } from "../server/core/store";
import { Tools, shell } from "../server/core/tools";
import { LocalAgents } from "../server/core/local-agent";
import { encode, decode, frames, send } from "../shared/cloud-wire.mjs";
import { validateOwner, tenantEnvironment, serviceEnvironment } from "../docker/cloud-supervisor.mjs";
import { Engine } from "../server/core/engine";
import { Catalog } from "../server/core/catalog";
import { Subscriptions } from "../server/core/subscriptions";
import { Chrome } from "../server/core/chrome";
import { ChromeBridge } from "../server/core/chrome-bridge";
import { resolveModel } from "../server/core/config";

test("dropping the service UID also changes its HOME without losing configured provider settings", () => {
  const env = serviceEnvironment({ HOME: "/root", USER: "root", LOGNAME: "root", VEGA_TOKEN: "service-only", DEVIN_CONFIG_HOME: "/data/devin" });
  assert.deepEqual(env, { HOME: "/home/node", USER: "node", LOGNAME: "node", VEGA_TOKEN: "service-only", DEVIN_CONFIG_HOME: "/data/devin" });
});

test("cloud identities reject path/UID injection and do not inherit controller credentials", () => {
  for (const owner of ["", "../bob", "root/../bob", "a\0b", {}, 1000]) assert.throws(() => validateOwner(owner));
  validateOwner("u_abcd-123");
  const before = process.env.VEGA_TOKEN;
  process.env.VEGA_TOKEN = "controller-only";
  try {
    const env = tenantEnvironment({ home: "/private/home", name: "vega_u10001", tmp: "/private/tmp" });
    assert.equal((env as any).VEGA_TOKEN, undefined);
    assert.equal(env.HOME, "/private/home");
    assert.equal(env.TMPDIR, "/private/tmp");
    assert.throws(() => tenantEnvironment({ home: "/a", name: "a", tmp: "/t" }, { "bad=name": "x" }));
  } finally { if (before === undefined) delete process.env.VEGA_TOKEN; else process.env.VEGA_TOKEN = before; }
  assert.equal(within(resolve("a"), resolve("ab")), false);
  assert.equal(within(resolve("a"), resolve("a", "..", "b")), false);
});

test("cloud tools route all filesystem access by owner, preserve edits, and fail closed without an executor", async (t) => {
  const root = await fs.mkdtemp(join(tmpdir(), "vega-cloud-unit-"));
  const socketPath = process.platform === "win32" ? "\\\\.\\pipe\\vega-cloud-" + randomUUID() : join(root, "executor.sock");
  const ids = Object.fromEntries(["alice", "bob"].map((owner, i) => [owner, { owner, uid: 10001 + i, name: "vega_u" + (10001 + i), home: join(root, owner), cwd: join(root, owner, "workspace"), tmp: join(root, owner, "tmp") }]));
  for (const identity of Object.values(ids)) await fs.mkdir(identity.cwd, { recursive: true });
  const protectedFile = join(root, "controller-secret");
  await fs.writeFile(protectedFile, "must not be read directly");
  const calls: any[] = [], sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket); socket.on("close", () => sockets.delete(socket)); socket.on("error", () => {});
    let echo = false;
    frames(socket, (message: any) => {
      if (echo && message.fd === 0) {
        if (message.end) { send(socket, { exit: 0 }); socket.end(); }
        else send(socket, { fd: 1, data: message.data });
        return;
      }
      const request = decode(message); calls.push(request);
      void (async () => {
        const identity = ids[request.owner];
        assert(identity, "owner required");
        if (request.kind === "ensure") { send(socket, { identity }); return socket.end(); }
        if (request.kind === "exec" && request.command === "/mock/echo") { echo = true; send(socket, { ready: true }); return; }
        if (request.kind === "exec") { send(socket, { fd: 1, data: Buffer.from(request.owner + ":executed").toString("base64") }); send(socket, { exit: 0 }); return socket.end(); }
        assert.equal(request.kind, "fs");
        for (const arg of request.args.slice(0, ["rename", "cp"].includes(request.method) ? 2 : 1)) {
          if (!within(identity.home, resolve(arg))) throw Object.assign(Error("permission denied"), { code: "EACCES" });
        }
        let value = await (fs as any)[request.method](...request.args);
        if (["stat", "lstat"].includes(request.method)) value = { size: value.size, mode: value.mode, file: value.isFile(), directory: value.isDirectory(), symlink: value.isSymbolicLink() };
        send(socket, { fd: 1, data: Buffer.from(JSON.stringify({ value: encode(value) })).toString("base64") }); send(socket, { exit: 0 }); socket.end();
      })().catch((error) => { send(socket, { error: error.message, code: error.code }); socket.end(); });
    });
  });
  await new Promise<void>((yes) => server.listen(socketPath, yes));
  const old = { mode: process.env.VEGA_CLOUD_ISOLATION, socket: process.env.VEGA_CLOUD_SOCKET, exec: process.env.VEGA_CLOUD_EXEC };
  process.env.VEGA_CLOUD_ISOLATION = "1"; process.env.VEGA_CLOUD_SOCKET = socketPath;
  process.env.VEGA_CLOUD_EXEC = resolve("docker/cloud-exec.mjs");
  const store = await Store.open(":memory:"), hub = new LocalAgents();
  t.after(async () => {
    for (const socket of sockets) socket.destroy();
    await new Promise<void>((yes) => server.close(() => yes()));
    hub.close(); await store.close(); await fs.rm(root, { recursive: true, force: true });
    for (const [key, value] of [["VEGA_CLOUD_ISOLATION", old.mode], ["VEGA_CLOUD_SOCKET", old.socket], ["VEGA_CLOUD_EXEC", old.exec]]) {
      if (value === undefined) delete process.env[key!]; else process.env[key!] = value;
    }
  });
  assert.throws(() => cloudFor({}), /所属用户/);
  assert.equal(cloudFor({ localAgent: true }), undefined);
  await assert.rejects(store.newSession({}), /所属用户/);
  const session = await store.newSession({ ownerId: "alice", scene: "coding" });
  assert.equal(session.cwd, ids.alice.cwd);
  await assert.rejects(store.newSession({ ownerId: "alice", cwd: ids.bob.cwd }), /私有工作区/);
  const tools = await Tools.create({ store, localAgents: hub, mcpFor: () => ({}) } as any, session, { model: "", provider: {} }, new AbortController().signal, () => {});
  const file = join(ids.alice.cwd, "test.txt");
  await assert.rejects(tools.execute({ id: "relative", name: "write", arguments: { path: "test.txt", content: "bad" } }, {} as any), /绝对路径/);
  await tools.execute({ id: "w", name: "write", arguments: { path: file, content: "before\n" } }, {} as any);
  await tools.execute({ id: "e", name: "edit", arguments: { path: file, edits: [{ oldText: "before", newText: "after" }] } }, {} as any);
  assert.match((await tools.read({ path: file })).value.text, /after/);
  const probe = await tools.execute({ id: "probe", name: "workspace_probe", arguments: { paths: [ids.alice.cwd, join(ids.alice.cwd, "unknown")] } }, {} as any);
  assert.deepEqual(probe.value.directories.map((entry: any) => entry.isDir), [true, false]);
  await assert.rejects(tools.execute({ id: "outside-probe", name: "workspace_probe", arguments: { paths: [ids.bob.cwd] } }, {} as any), { code: "EACCES" });
  await store.saveSession({ ...session, id: "bob-archive", ownerId: "bob", cwd: ids.bob.cwd });
  const foreignBlob = await store.blob("image/png", Buffer.from("private-bob-image"));
  await store.grantBlob(foreignBlob, "bob-archive");
  await assert.rejects(tools.read({ path: "sqlite:blob/" + foreignBlob }), /not accessible/);
  const ownBlob = await store.blob("image/png", Buffer.from("alice-image"));
  await store.grantBlob(ownBlob, session.id);
  assert.equal((await tools.read({ path: "sqlite:blob/" + ownBlob })).images?.[0].blobId, ownBlob);
  await assert.rejects(tools.read({ path: protectedFile }), { code: "EACCES" });
  assert(!(await tools.definitions()).some(tool => tool.name === "change_working_directory"));
  const result = await shell(session.cwd, { command: "echo harmless", timeout: 5 }, new AbortController().signal, () => {}, new CloudRuntime("alice"));
  assert.equal(result.value.output, "alice:executed");
  const launch = new CloudRuntime("alice").launch("/mock/echo", [], session.cwd);
  const echo = spawn(launch.command, launch.args, { cwd: launch.cwd, env: launch.env, stdio: "pipe" });
  let echoed = "";
  echo.stdout.on("data", (chunk) => { echoed += chunk; });
  echo.stdin.end("MCP stdin roundtrip\n");
  assert.equal(await new Promise((yes, no) => { echo.on("error", no); echo.on("close", yes); }), 0);
  assert.equal(echoed, "MCP stdin roundtrip\n");
  assert(calls.some((request) => request.kind === "exec" && request.owner === "alice"));
  assert(calls.filter((request) => request.kind === "fs").every((request) => request.owner === "alice"));
  await t.test("default employees and legacy communication sessions use private cloud cwd without retargeting tasks or clients", async (sub) => {
    await store.run("INSERT INTO web_users VALUES(?,?,?,?,?,?,?)", "alice", "alice", "unused-test-password", "admin", 0, 1, 0);
    const config = { model: "fixture/model", provider: { fixture: { baseURL: "https://unused.test", models: { model: {} } } }, scenes: { lightweight: ["fixture/model"], coding: ["fixture/model"], computer: ["fixture/model"] } };
    await store.put("config", config);
    const engine = await Engine.create(store, new Catalog(store, new Subscriptions(store)), new Chrome(store, new ChromeBridge(), ""));
    engine.employee.closed = true;
    sub.after(() => engine.close());
    engine.catalog.resolve = async (_config, selection) => resolveModel(config, selection || config.model);
    const initial = await engine.employee.profile();
    const defaultBotCwd = join(ids.alice.cwd, "bots", "default");
    assert.equal(initial.ownerId, "alice");
    assert.equal(initial.cwd, defaultBotCwd, "the built-in employee bypasses create(), and gets its own private bot directory");
    const adopted = await engine.employee.create({ name: "外部目录新建", cwd: process.cwd() }, "alice");
    assert.equal(adopted.cwd, join(ids.alice.cwd, "bots", adopted.id), "a new employee ignores any external cwd and starts in its own private bot directory");
    assert.equal((await fs.stat(adopted.cwd)).isDirectory(), true);
    const adoptedBot = await engine.employee.for(adopted.id);
    const adoptedJob = await adoptedBot.execute("", { action: "add", kind: "todo", text: "use the bot workspace" });
    assert.equal(adoptedBot.task(await adoptedBot.state(), adoptedJob.value.id).cwd, adopted.cwd);
    const freshJob = await engine.employee.execute("", { action: "add", kind: "todo", text: "use the private default" });
    assert.equal(engine.employee.task(await engine.employee.state(), freshJob.value.id).cwd, defaultBotCwd);
    const job = await engine.employee.execute("", { action: "add", kind: "todo", text: "keep the original task binding", cwd: process.cwd() });
    const chat = await engine.employee.chat("alice");
    chat.cwd = process.cwd();
    await store.saveSession(chat);
    await store.append(chat.id, { role: "assistant", text: "keep this earlier reply" });
    await engine.employee.update((state) => { state.cwd = process.cwd(); state.executionCwds = { server: process.cwd() }; });
    const migrated = await engine.employee.profile();
    assert.equal(migrated.cwd, defaultBotCwd);
    assert.equal(migrated.executionCwds?.server, defaultBotCwd);
    // An existing bot previously stored at the legacy user root migrates its default cwd for new tasks
    // without touching previously saved tasks or follow-up tasks chained off them.
    const legacyTaskId = (await engine.employee.execute("", { action: "add", kind: "todo", text: "legacy root task", cwd: ids.alice.cwd })).value.id;
    await engine.employee.update((state) => {
      state.cwd = ids.alice.cwd;
      state.executionCwds = { server: ids.alice.cwd };
      engine.employee.task(state, legacyTaskId).status = "done";
    });
    const upgraded = await engine.employee.profile();
    assert.equal(upgraded.cwd, defaultBotCwd);
    assert.equal(upgraded.executionCwds?.server, defaultBotCwd);
    assert.equal(engine.employee.task(await engine.employee.state(), legacyTaskId).cwd, ids.alice.cwd, "existing task keeps its legacy root cwd");
    const followupId = (await engine.employee.execute("", { action: "add", kind: "todo", text: "followup on legacy task", parentTaskId: legacyTaskId })).value.id;
    assert.equal(engine.employee.task(await engine.employee.state(), followupId).cwd, ids.alice.cwd, "followup in an existing chain inherits the legacy task cwd");
    const brandNewId = (await engine.employee.execute("", { action: "add", kind: "todo", text: "brand new task after upgrade" })).value.id;
    assert.equal(engine.employee.task(await engine.employee.state(), brandNewId).cwd, defaultBotCwd, "new independent tasks use the upgraded bot workspace");
    // Storage keeps the private root without presenting it as an implicit command directory.
    let request: any[] = [];
    engine.providers.chat = async (_model, _system, messages) => { request = messages; return { role: "assistant", text: "recovered" }; };
    await engine.run(chat.id, { role: "user", text: "continue chatting" });
    assert.equal((await store.session(chat.id)).cwd, ids.alice.cwd);
    const lastUser = request.findLast((message: any) => message.role === "user");
    assert(!String(lastUser?.text || "").includes("当前工作目录："));
    assert.equal((await store.lastMessage(chat.id, "assistant"))?.text, "recovered");
    assert((await store.messages(chat.id)).some((message) => message.text === "keep this earlier reply"));
    assert.equal(engine.employee.task(await engine.employee.state(), job.value.id).cwd, process.cwd());
    await assert.rejects(store.newSession({ ownerId: "alice", employeeId: "default", taskId: job.value.id, cwd: process.cwd() }), /私有工作区/);
    const created = await engine.employee.create({ name: "client-bound employee" }, "alice"), employee = await engine.employee.for(created.id);
    employee.closed = true;
    await employee.update((state) => {
      state.cwd = "C:\\client-only";
      state.executionCwds = { server: process.cwd() };
    });
    const clientChat = await employee.chat("alice");
    assert.equal(clientChat.cwd, ids.alice.cwd, "communication is server-side even when future tasks use a client");
    assert(!clientChat.localAgent);
    const client = await employee.profile();
    assert.equal(client.cwd, "C:\\client-only");
    assert.equal(client.executionCwds?.server, join(ids.alice.cwd, "bots", created.id));
    const custom = join(process.cwd(), "custom-project");
    await employee.update((state) => { state.cwd = custom; state.executionCwds = { server: custom }; });
    assert.equal((await employee.profile()).cwd, custom, "an explicitly selected legacy project is not silently migrated");
  });
  await t.test("cloud workspace locks are isolated per owner and new bots of the same owner do not contend on distinct bot directories", async (sub) => {
    const config = { model: "fixture/model", provider: { fixture: { baseURL: "https://unused.test", models: { model: {} } } }, scenes: { lightweight: ["fixture/model"], coding: ["fixture/model"], computer: ["fixture/model"] } };
    await store.put("config", config);
    const engine = await Engine.create(store, new Catalog(store, new Subscriptions(store)), new Chrome(store, new ChromeBridge(), ""));
    engine.employee.closed = true;
    sub.after(() => engine.close());
    const aliceBotAProfile = await engine.employee.create({ name: "alice-bot-a" }, "alice");
    const aliceBotBProfile = await engine.employee.create({ name: "alice-bot-b" }, "alice");
    const bobBotProfile = await engine.employee.create({ name: "bob-bot" }, "bob");
    assert.equal(aliceBotAProfile.cwd, join(ids.alice.cwd, "bots", aliceBotAProfile.id));
    assert.equal(aliceBotBProfile.cwd, join(ids.alice.cwd, "bots", aliceBotBProfile.id));
    assert.equal(bobBotProfile.cwd, join(ids.bob.cwd, "bots", bobBotProfile.id));
    assert.notEqual(aliceBotAProfile.cwd, aliceBotBProfile.cwd);

    const aliceBotA = await engine.employee.for(aliceBotAProfile.id);
    const aliceBotB = await engine.employee.for(aliceBotBProfile.id);
    const bobBot = await engine.employee.for(bobBotProfile.id);
    const taskAId = (await aliceBotA.execute("", { action: "add", kind: "todo", text: "alice a" })).value.id;
    const taskBId = (await aliceBotB.execute("", { action: "add", kind: "todo", text: "alice b" })).value.id;
    const taskBobId = (await bobBot.execute("", { action: "add", kind: "todo", text: "bob" })).value.id;
    for (const [emp, tid] of [[aliceBotA, taskAId], [aliceBotB, taskBId], [bobBot, taskBobId]] as const) {
      await emp.update((state) => { emp.task(state, tid).status = "running"; });
    }
    const sessionA = await store.newSession({ ownerId: "alice", employeeId: aliceBotAProfile.id, taskId: taskAId, cwd: aliceBotAProfile.cwd });
    const sessionB = await store.newSession({ ownerId: "alice", employeeId: aliceBotBProfile.id, taskId: taskBId, cwd: aliceBotBProfile.cwd });
    const sessionBob = await store.newSession({ ownerId: "bob", employeeId: bobBotProfile.id, taskId: taskBobId, cwd: bobBotProfile.cwd });

    // Same user, different bots writing to their own isolated bot directories run concurrently.
    assert.equal(await aliceBotA.claimWorkspace(sessionA, true, aliceBotAProfile.cwd), true);
    assert.equal(await aliceBotB.claimWorkspace(sessionB, true, aliceBotBProfile.cwd), true);
    aliceBotA.releaseWorkspace(taskAId);
    aliceBotB.releaseWorkspace(taskBId);

    // Cross-user isolation: even an opaque device-level shell lock (directory=null) for Alice does not block Bob.
    assert.equal(await aliceBotA.claimWorkspace(sessionA, true, null), true);
    assert.equal(await bobBot.claimWorkspace(sessionBob, true, null), true);
    assert.equal(await bobBot.claimWorkspace(sessionBob, true, bobBotProfile.cwd), true);

    // Same user: Alice's opaque lock (directory=null) still conservatively blocks Alice's sibling bot.
    assert.equal(await aliceBotB.claimWorkspace(sessionB, true, aliceBotBProfile.cwd), false);
    assert.ok((await aliceBotB.findTask(taskBId))?.workspaceWait);

    aliceBotA.releaseWorkspace(taskAId);
    bobBot.releaseWorkspace(taskBobId);
  });
  assert.equal(await fs.readFile(protectedFile, "utf8"), "must not be read directly");
  for (const socket of sockets) socket.destroy();
  await new Promise<void>((yes) => server.close(() => yes()));
  await assert.rejects(tools.read({ path: protectedFile }));
  assert.equal(await fs.readFile(protectedFile, "utf8"), "must not be read directly");
});
