import { test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Store } from "../server/core/store";
import { Vault, sshPrivateKey } from "../server/core/vault";
import { Engine } from "../server/core/engine";
import { Catalog } from "../server/core/catalog";
import { Subscriptions } from "../server/core/subscriptions";
import { Chrome } from "../server/core/chrome";
import { ChromeBridge } from "../server/core/chrome-bridge";
import { Tools } from "../server/core/tools";
import { KeyFiles, gitSshCommand, keyDir } from "../server/core/key-files";
import { Redactor } from "../server/core/util";
import { isShellSourceableEnv, vaultTarget } from "../server/core/credentials";
import { vaultCall } from "./public-call";

const pem = generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem" }) as string;
const encryptedPem = generateKeyPairSync("ed25519").privateKey.export({ type: "pkcs8", format: "pem", cipher: "aes-256-cbc", passphrase: "pass" }) as string;
const openssh = (cipher: string) => {
  const name = Buffer.from(cipher), size = Buffer.alloc(4);
  size.writeUInt32BE(name.length);
  const body = Buffer.concat([Buffer.from("openssh-key-v1\0", "latin1"), size, name, Buffer.alloc(48, 7)]).toString("base64");
  return `-----BEGIN OPENSSH PRIVATE KEY-----\r\n${body.match(/.{1,70}/g)!.join("\r\n")}\r\n-----END OPENSSH PRIVATE KEY-----\r\n`;
};

test("vault entry types: labels by default, ssh_key validated and normalised", async () => {
  const store = await Store.open(":memory:"), vault = new Vault(store);
  try {
    await assert.rejects(vault.save({ type: "password", name: "x", condition: "c", content: "v" }), /Unknown vault entry type/);
    const plain = await vault.save({ name: "untyped", condition: "c", content: "v" });
    const token = await vault.save({ type: "token", name: "api", condition: "c", content: "tok" });
    const types = Object.fromEntries((await vault.list()).map((e) => [e.id, e.type]));
    assert.deepEqual(types, { [plain.id]: "general", [token.id]: "token" });
    assert.equal((await vault.get(token.id, "use")).type, "token");
    await assert.rejects(vault.save({ type: "ssh_key", name: "k", condition: "c", content: "ssh-ed25519 AAAA user@host" }), /SSH 私钥格式不对/);
    await assert.rejects(vault.save({ type: "ssh_key", name: "k", condition: "c", content: encryptedPem }), /带口令/);
    await assert.rejects(vault.save({ type: "ssh_key", name: "k", condition: "c", content: openssh("aes256-ctr") }), /带口令/);
    // Switching a kept non-key content to ssh_key is refused.
    await assert.rejects(vault.save({ id: token.id, type: "ssh_key", name: "api", condition: "c" }), /SSH 私钥格式不对/);
    const key = await vault.save({ type: "ssh_key", name: "deploy", condition: "c", content: openssh("none") });
    const stored = (await vault.get(key.id, "use")).content;
    assert(!stored.includes("\r") && stored.endsWith("-----END OPENSSH PRIVATE KEY-----\n"));
    assert.equal(sshPrivateKey(pem), pem.trim() + "\n");
    // Editing keeps the type unless a new one is given.
    await vault.save({ id: key.id, name: "deploy key", condition: "c" });
    assert.equal((await vault.list()).find((e) => e.id === key.id)!.type, "ssh_key");
  } finally { await store.close(); }
});


test("vault_get of an ssh_key writes a 0600 file, returns GIT_SSH_COMMAND without the key, and removes it when the run ends", async () => {
  const store = await Store.open(":memory:");
  // A crashed run's key file is removed at startup.
  mkdirSync(keyDir(store.files.root), { recursive: true });
  writeFileSync(join(keyDir(store.files.root), "stale"), "old");
  const engine = await Engine.create(store, new Catalog(store, new Subscriptions(store, "")), new Chrome(store, new ChromeBridge(), ""));
  engine.employee.closed = true;
  assert(!existsSync(join(keyDir(store.files.root), "stale")));
  await store.put("config", { scenes: { lightweight: ["fixture/light"], coding: ["fixture/light"], computer: ["fixture/light"] }, provider: { fixture: { api: "openai-completions", baseURL: "https://unused.test", models: { light: { modalities: { input: ["text"] }, limit: { context: 128000, output: 8192 } } } } } });
  engine.catalog.resolve = async () => ({ selection: "fixture/light" } as any);
  engine.providers.chat = async () => ({ role: "assistant", calls: [{ id: "check", name: "check_credential_use", arguments: { allowed: true, reason: "符合" } }] });
  const employee = await engine.employee.for((await engine.employee.create({ name: "A" }, "alice")).id);
  try {
    const entry = await employee.vault.save({ type: "ssh_key", name: "deploy", condition: "拉取公司 Git 仓库", content: pem });
    const job = (await employee.execute("", { action: "add", kind: "todo", text: "git pull the repo" })).value.id;
    await employee.update((state) => { state.tasks[0].status = "running"; });
    const session = await store.newSession({ cwd: ".", scene: "coding", employeeId: employee.employeeId, taskId: job });
    employee.busy.set(job, { session: session.id, computer: false });
    const redactor = new Redactor();
    engine.redactors.set(session.id, redactor);
    const tools = await Tools.create(engine, session, await engine.config(session), new AbortController().signal, () => {});
    const listed = await tools.execute({ id: "list", ...vaultCall({ action: "list" }) }, { supportsImages: true } as any);
    assert.deepEqual(listed.value.entries.map((e: any) => e.type), ["ssh_key"]);
    const got = await tools.execute({ id: "get", ...vaultCall({ action: "get", id: entry.id, text: "git pull" }) }, { supportsImages: true } as any);
    const body = pem.split("\n")[1];
    assert.equal(got.secret, undefined, "the key never reaches the model");
    assert(!JSON.stringify(got).includes(body));
    const file = got.value.keyFile;
    assert.equal(got.value.GIT_SSH_COMMAND, gitSshCommand(file));
    assert.match(got.value.GIT_SSH_COMMAND, /^ssh -i '.+' -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o BatchMode=yes$/);
    // Windows has no POSIX mode bits for regular files: every file reads as 0o666.
    if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.equal(readFileSync(file, "utf8"), pem.trim() + "\n");
    assert.equal(redactor.text("cat says " + body), "cat says [credential redacted]");
    await tools.close();
    assert(!existsSync(file));
  } finally { employee.busy.clear(); await engine.close(); await store.close(); }
});

test("on a local client the key file is written and removed by the client", async () => {
  const calls: any[] = [];
  const hub = { request: async (_agent: any, op: string, args: any) => { calls.push({ job: op, ...args }); return args.op === "write" ? { path: "C:\\Users\\a\\AppData\\Local\\Temp\\vega-keys\\key-1" } : { removed: true }; } };
  const files = new KeyFiles("/unused", hub as any), agent = {} as any;
  const path = await files.write("KEY\n", agent, new AbortController().signal);
  assert.equal(gitSshCommand(path), "ssh -i 'C:/Users/a/AppData/Local/Temp/vega-keys/key-1' -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new -o BatchMode=yes");
  assert.deepEqual(calls[0], { job: "key", op: "write", content: Buffer.from("KEY\n").toString("base64") });
  await files.clear();
  assert.deepEqual(calls[1], { job: "key", op: "remove", path });
  const old = new KeyFiles("/unused", { request: async () => ({ error: "Unknown operation" }) } as any);
  await assert.rejects(old.write("KEY\n", agent, new AbortController().signal), /版本过旧/);
});

test("vault_get accepts SSH and SCP-style Git URLs for ssh_key verification while rejecting passwords and wildcards", async () => {
  assert.equal(
    vaultTarget("ssh://git@git.tencent.com/databrain/front/intelligence-pc-v2.git"),
    "ssh://git.tencent.com/databrain/front/intelligence-pc-v2.git",
  );
  assert.equal(
    vaultTarget("git@git.tencent.com:databrain/front/intelligence-pc-v2.git"),
    "ssh://git.tencent.com/databrain/front/intelligence-pc-v2.git",
  );
  assert.equal(
    vaultTarget("git+ssh://git@github.com:22/org/repo.git?x=1#top"),
    "ssh://github.com:22/org/repo.git",
  );
  assert.equal(vaultTarget("https://git.tencent.com/org/repo"), "https://git.tencent.com");
  assert.throws(() => vaultTarget("ssh://git:secret@git.tencent.com/org/repo.git"), /密码/);
  assert.throws(() => vaultTarget("ssh://git@*.tencent.com/org/repo.git"), /通配符/);
  assert.throws(() => vaultTarget("ftp://git.tencent.com/org/repo.git"), /HTTP\(S\)/);

  const store = await Store.open(":memory:");
  const engine = await Engine.create(store, new Catalog(store, new Subscriptions(store, "")), new Chrome(store, new ChromeBridge(), ""));
  engine.employee.closed = true;
  await store.put("config", { scenes: { lightweight: ["fixture/light"], coding: ["fixture/light"], computer: ["fixture/light"] }, provider: { fixture: { api: "openai-completions", baseURL: "https://unused.test", models: { light: { modalities: { input: ["text"] }, limit: { context: 128000, output: 8192 } } } } } });
  engine.catalog.resolve = async () => ({ selection: "fixture/light" } as any);
  const seenUrls: string[] = [];
  engine.providers.chat = async (_model, _system, messages) => {
    const input = JSON.parse(messages[0].text!);
    if (input.url) seenUrls.push(input.url);
    return { role: "assistant", calls: [{ id: "check", name: "check_credential_use", arguments: { allowed: true, reason: "符合 SSH 仓库条件" } }] };
  };
  const employee = await engine.employee.for((await engine.employee.create({ name: "A" }, "alice")).id);
  try {
    const entry = await employee.vault.save({ type: "ssh_key", name: "tencent-git", condition: "拉取 git.tencent.com 仓库", content: pem });
    const job = (await employee.execute("", { action: "add", kind: "todo", text: "clone intelligence-pc-v2" })).value.id;
    await employee.update((state) => { state.tasks[0].status = "running"; });
    const session = await store.newSession({ cwd: ".", scene: "coding", employeeId: employee.employeeId, taskId: job });
    employee.busy.set(job, { session: session.id, computer: false });
    engine.redactors.set(session.id, new Redactor());
    const tools = await Tools.create(engine, session, await engine.config(session), new AbortController().signal, () => {});
    for (const url of [
      "ssh://git@git.tencent.com/databrain/front/intelligence-pc-v2.git",
      "git@git.tencent.com:databrain/front/intelligence-pc-v2.git",
    ]) {
      const got = await tools.execute(
        { id: "get", ...vaultCall({ action: "get", id: entry.id, text: "克隆仓库", url }) },
        { supportsImages: true } as any,
      );
      assert.equal(got.secret, undefined);
      assert.equal(got.value.GIT_SSH_COMMAND, gitSshCommand(got.value.keyFile));
    }
    assert.deepEqual(seenUrls, [
      "ssh://git.tencent.com/databrain/front/intelligence-pc-v2.git",
      "ssh://git.tencent.com/databrain/front/intelligence-pc-v2.git",
    ]);
    await tools.close();
  } finally { employee.busy.clear(); await engine.close(); await store.close(); }
});

test("vault_get(delivery='file') writes a 0600 temp file with envKeys, withholds plaintext from context, registers redactor, and deletes on close", async () => {
  const store = await Store.open(":memory:");
  const engine = await Engine.create(store, new Catalog(store, new Subscriptions(store, "")), new Chrome(store, new ChromeBridge(), ""));
  engine.employee.closed = true;
  await store.put("config", { scenes: { lightweight: ["fixture/light"], coding: ["fixture/light"], computer: ["fixture/light"] }, provider: { fixture: { api: "openai-completions", baseURL: "https://unused.test", models: { light: { modalities: { input: ["text"] }, limit: { context: 128000, output: 8192 } } } } } });
  engine.catalog.resolve = async () => ({ selection: "fixture/light" } as any);
  engine.providers.chat = async () => ({ role: "assistant", calls: [{ id: "check", name: "check_credential_use", arguments: { allowed: true, reason: "符合" } }] });
  const employee = await engine.employee.for((await engine.employee.create({ name: "FileBot" }, "alice")).id);
  try {
    const tokenBody = "TENCENTCLOUD_SECRET_ID=AKIDtest1234567890abcdef\r\nTENCENTCLOUD_SECRET_KEY=FKPjtest1234567890abcdef";
    const entry = await employee.vault.save({ type: "token", name: "cls-token", condition: "查询日志", content: tokenBody });
    const job = (await employee.execute("", { action: "add", kind: "todo", text: "query logs" })).value.id;
    await employee.update((state) => { state.tasks[0].status = "running"; });
    const session = await store.newSession({ cwd: ".", scene: "lightweight", employeeId: employee.employeeId, taskId: job });
    employee.busy.set(job, { session: session.id, computer: false });
    const redactor = new Redactor();
    engine.redactors.set(session.id, redactor);
    const tools = await Tools.create(engine, session, await engine.config(session), new AbortController().signal, () => {});
    const got = await tools.execute(
      { id: "get", name: "vault_get", arguments: { credentialId: entry.id, purpose: "查询 CLS 日志", delivery: "file" } },
      { supportsImages: true } as any,
    );
    assert.equal(got.secret, undefined, "delivery='file' must not expose plaintext to model context");
    assert(!JSON.stringify(got).includes("AKIDtest1234567890abcdef"));
    assert(!JSON.stringify(got).includes("FKPjtest1234567890abcdef"));
    assert.deepEqual(got.value.envKeys, ["TENCENTCLOUD_SECRET_ID", "TENCENTCLOUD_SECRET_KEY"]);
    const file = got.value.secretFile;
    assert.equal(typeof file, "string");
    if (process.platform !== "win32") assert.equal(statSync(file).mode & 0o777, 0o600);
    assert.equal(readFileSync(file, "utf8"), "TENCENTCLOUD_SECRET_ID=AKIDtest1234567890abcdef\nTENCENTCLOUD_SECRET_KEY=FKPjtest1234567890abcdef\n");
    assert.equal(redactor.text("leaked AKIDtest1234567890abcdef"), "leaked [credential redacted]");
    await tools.close();
    assert(!existsSync(file), "secret temp file must be removed when run closes");
  } finally { employee.busy.clear(); await engine.close(); await store.close(); }
});

test("vault_get(delivery='file') falls back to non-sourceable read/parse guidance for mixed prose or spaced/unsafe assignments", async () => {
  assert.equal(isShellSourceableEnv("A=1\nexport B='x&y'\n# note\nC=\"hello\""), true);
  assert.equal(isShellSourceableEnv("FOO = bar"), false);
  assert.equal(isShellSourceableEnv("说明：测试群\nWECOM_TEST_WEBHOOKS=https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=abc12345"), false);
  assert.equal(isShellSourceableEnv("FOO=bar baz"), false);
  assert.equal(isShellSourceableEnv("FOO=https://a.test/hook?a=1&b=2"), false);
  assert.equal(isShellSourceableEnv("FOO=\"$(whoami)\""), false);

  const store = await Store.open(":memory:");
  const engine = await Engine.create(store, new Catalog(store, new Subscriptions(store, "")), new Chrome(store, new ChromeBridge(), ""));
  engine.employee.closed = true;
  await store.put("config", { scenes: { lightweight: ["fixture/light"], coding: ["fixture/light"], computer: ["fixture/light"] }, provider: { fixture: { api: "openai-completions", baseURL: "https://unused.test", models: { light: { modalities: { input: ["text"] }, limit: { context: 128000, output: 8192 } } } } } });
  engine.catalog.resolve = async () => ({ selection: "fixture/light" } as any);
  engine.providers.chat = async () => ({ role: "assistant", calls: [{ id: "check", name: "check_credential_use", arguments: { allowed: true, reason: "符合" } }] });
  const employee = await engine.employee.for((await engine.employee.create({ name: "MixedFileBot" }, "alice")).id);
  try {
    const mixedBody = "说明：测试群 Webhook\nWECOM_TEST_WEBHOOKS=https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=mixtest-1111-2222-3333";
    const spacedBody = "API_TOKEN = tok_spaced_secret_987654321";
    const mixedEntry = await employee.vault.save({ type: "token", name: "mixed-webhook", condition: "测试推送", content: mixedBody });
    const spacedEntry = await employee.vault.save({ type: "token", name: "spaced-token", condition: "接口调用", content: spacedBody });
    const job = (await employee.execute("", { action: "add", kind: "todo", text: "send test alert" })).value.id;
    await employee.update((state) => { state.tasks[0].status = "running"; });
    const session = await store.newSession({ cwd: ".", scene: "lightweight", employeeId: employee.employeeId, taskId: job });
    employee.busy.set(job, { session: session.id, computer: false });
    const redactor = new Redactor();
    engine.redactors.set(session.id, redactor);
    const tools = await Tools.create(engine, session, await engine.config(session), new AbortController().signal, () => {});
    const gotMixed = await tools.execute(
      { id: "get1", name: "vault_get", arguments: { credentialId: mixedEntry.id, purpose: "测试推送", delivery: "file" } },
      { supportsImages: true } as any,
    );
    assert.equal(gotMixed.secret, undefined);
    assert.equal(gotMixed.value.envKeys, undefined, "mixed prose file must not advertise shell-sourceable envKeys");
    assert(!String(gotMixed.value.next).includes("set -a; ."), "mixed prose file must not suggest POSIX source");
    assert.match(String(gotMixed.value.next), /读取或解析该文件/);
    assert.equal(redactor.text("leaked mixtest-1111-2222-3333"), "leaked [credential redacted]");

    const gotSpaced = await tools.execute(
      { id: "get2", name: "vault_get", arguments: { credentialId: spacedEntry.id, purpose: "接口调用", delivery: "file" } },
      { supportsImages: true } as any,
    );
    assert.equal(gotSpaced.value.envKeys, undefined, "spaced assignment must not advertise shell-sourceable envKeys");
    assert(!String(gotSpaced.value.next).includes("set -a; ."));
    assert.equal(redactor.text("leaked tok_spaced_secret_987654321"), "leaked [credential redacted]");

    const files = [gotMixed.value.secretFile, gotSpaced.value.secretFile];
    assert(files.every((f) => typeof f === "string" && existsSync(f)));
    await tools.close();
    assert(files.every((f) => !existsSync(f)), "temp files must be removed on close");
  } finally { employee.busy.clear(); await engine.close(); await store.close(); }
});
