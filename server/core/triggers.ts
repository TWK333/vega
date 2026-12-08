import { lookup } from "node:dns/promises";
import { request as httpRequest, validateHeaderName, validateHeaderValue } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";
import { check, type User } from "./auth";
import type { Store } from "./store";
import type { Vault } from "./vault";
import { httpURL, id, type Obj } from "./util";
import {
  MAX_TRIGGER_BODY_BYTES,
  SCRIPT_MAX_CHARS,
  TriggerScriptRuntime,
  redactScriptError,
  scriptHash,
  validateScriptSource,
  type TriggerHttpHandler,
  type TriggerHttpRequest,
  type TriggerHttpResponse,
  type TriggerScriptEvent,
  type TriggerScriptGenerateInput,
  type TriggerScriptGenerateResult,
  type TriggerScriptRunResult,
} from "./trigger-script";

const MAX_TRIGGERS = 20, MAX_PENDING = 100, MAX_IN_FLIGHT = 100, MAX_SCRIPT_META = 2000;
const SCRIPT_HTTP_MAX_RESPONSE_BYTES = 64 * 1024;
const ALLOWED_HTTP_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD"]);
const kind = (userId: string) => "trigger:user:" + userId;
export type TriggerMode = "template" | "script";
type Secret = { url: string; headers: string; body: string; script?: string; siteOrigin?: string };
type TriggerScope = { employees: string[]; groups: string[] };
type Trigger = {
  id: string;
  name: string;
  enabled: boolean;
  condition: "employee_message";
  action: "http" | "script";
  mode?: TriggerMode;
  scope?: TriggerScope;
  secret: string;
  updatedAt: number;
  lastAt?: number;
  lastResult?: string;
};
export type EmployeeMessage = {
  employeeId: string;
  employeeName: string;
  message: string;
  groupName: string;
  groupId?: string;
  taskIds?: string[];
  tasks?: { id: string; title: string; status: string }[];
  delivery?: boolean;
  progress?: boolean;
  stepOutput?: boolean;
  hasImages?: boolean;
  hasFiles?: boolean;
  at?: number;
};
export type TriggerScriptGenerator = (
  userId: string,
  input: TriggerScriptGenerateInput,
  runtime: TriggerScriptRuntime,
  dryRunHttp: TriggerHttpHandler,
) => Promise<TriggerScriptGenerateResult>;

// Only public destinations: validate every resolved address and pin the actual connection to one of them.
const blocked = new BlockList();
for (const [address, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]] as [string, number][]) blocked.addSubnet(address, bits, "ipv4");
for (const [address, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as [string, number][]) blocked.addSubnet(address, bits, "ipv6");
const globalIPv6 = new BlockList();
globalIPv6.addSubnet("2000::", 3, "ipv6");
export function publicAddress(address: string) {
  const family = isIP(address);
  return family === 4 ? !blocked.check(address, "ipv4") : family === 6 && globalIPv6.check(address, "ipv6") && !blocked.check(address, "ipv6");
}
function endpoint(value: unknown) {
  check(typeof value === "string" && value.trim().length > 0 && value.length <= 4096, 400, "请填写 4096 字符以内的 HTTP(S) 接口地址");
  let url: URL;
  try { url = httpURL(value.trim()); } catch { throw Error("接口地址必须是不能包含账号密码的 HTTP(S) 地址"); }
  check(!url.hash, 400, "接口地址不能包含片段标识");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  check(!isIP(host) || publicAddress(host), 400, "接口地址不能指向本机、内网或保留地址");
  return url;
}
function validateHeaderMap(value: unknown) {
  check(value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length <= 30, 400, "请求头必须是最多 30 项的 JSON 对象");
  const headers: Record<string, string> = {};
  for (const [name, content] of Object.entries(value as Obj)) {
    check(typeof content === "string" && content.length <= 8192 && !/^(host|content-length|transfer-encoding|connection|proxy-authorization)$/i.test(name), 400, "请求头名称或内容无效");
    try { validateHeaderName(name); validateHeaderValue(name, content); } catch { throw Error("请求头名称或内容无效"); }
    headers[name] = content;
  }
  return headers;
}
function headersOf(raw: string) {
  let value: unknown;
  try { value = JSON.parse(raw || "{}"); } catch { throw Error("请求头必须是 JSON 对象"); }
  return validateHeaderMap(value);
}
function taskLinksOf(event: Pick<EmployeeMessage, "employeeId" | "taskIds">, siteOrigin = "") {
  return siteOrigin ? [...new Set(event.taskIds || [])].map((taskId) => `${siteOrigin}/employees/${encodeURIComponent(event.employeeId)}/tasks/${encodeURIComponent(taskId)}`).join("\n") : "";
}
function bodyOf(template: string, event: EmployeeMessage, siteOrigin = "") {
  const taskLinks = taskLinksOf(event, siteOrigin);
  const values: Record<string, string> = { message: event.message, employeeName: event.employeeName, employeeId: event.employeeId, groupName: event.groupName, taskLinks };
  const text = template.replace(/\{\{(message|employeeName|employeeId|groupName|taskLinks)\}\}/g, (_, name: string) => JSON.stringify(values[name]).slice(1, -1));
  try { JSON.parse(text); } catch { throw Error("请求体必须是有效 JSON，变量须放在 JSON 字符串内"); }
  check(Buffer.byteLength(text) <= MAX_TRIGGER_BODY_BYTES, 400, "请求体超过 256 KiB");
  return text;
}
function buildScriptEvent(event: EmployeeMessage, siteOrigin = ""): TriggerScriptEvent {
  const taskIds = [...new Set(event.taskIds || [])];
  const groupId = event.groupId || "";
  return {
    message: event.message || "",
    employeeId: event.employeeId || "",
    employeeName: event.employeeName || "",
    groupId,
    groupName: event.groupName || "",
    isGroup: Boolean(groupId),
    taskIds,
    taskLinks: taskLinksOf({ employeeId: event.employeeId || "", taskIds }, siteOrigin),
    tasks: (event.tasks || []).map((t) => ({ id: String(t.id || ""), title: String(t.title || ""), status: String(t.status || "") })),
    delivery: Boolean(event.delivery),
    progress: Boolean(event.progress),
    stepOutput: Boolean(event.stepOutput),
    hasImages: Boolean(event.hasImages),
    hasFiles: Boolean(event.hasFiles),
    at: typeof event.at === "number" ? event.at : Date.now(),
  };
}
function formatScriptError(message: string) {
  const clean = redactScriptError(message);
  if (/^(脚本|请求体|接口)/.test(clean)) return clean;
  return "脚本执行失败：" + clean;
}

function validateScriptHttpRequest(req: TriggerHttpRequest) {
  const method = String(req.method || (req.body !== undefined ? "POST" : "GET")).trim().toUpperCase();
  check(ALLOWED_HTTP_METHODS.has(method), 400, "不支持的 HTTP 方法：" + method.slice(0, 16));
  const url = endpoint(req.url);
  const headers = validateHeaderMap(req.headers || {});
  let body: string | undefined;
  if (req.body !== undefined && req.body !== "") {
    check(method !== "GET" && method !== "HEAD", 400, "GET/HEAD 请求不能包含请求体");
    check(typeof req.body === "string", 400, "请求体必须是字符串或可序列化对象");
    check(Buffer.byteLength(req.body, "utf8") <= MAX_TRIGGER_BODY_BYTES, 400, "请求体超过 256 KiB");
    body = req.body;
    if (!Object.keys(headers).some((k) => k.toLowerCase() === "content-type")) {
      headers["Content-Type"] = "application/json";
    }
  }
  const rawTimeout = typeof req.timeoutMs === "number" && Number.isFinite(req.timeoutMs) ? Math.round(req.timeoutMs) : 10_000;
  const timeoutMs = Math.max(500, Math.min(15_000, rawTimeout));
  return { url, method, headers, body, timeoutMs };
}

export const dryRunTriggerHttp: TriggerHttpHandler = async (req) => {
  validateScriptHttpRequest(req);
  return {
    ok: true,
    status: 200,
    headers: { "content-type": "application/json" },
    text: '{"ok":true,"errcode":0,"dryRun":true}',
  };
};

/** General SSRF-safe HTTP request for async trigger scripts: public IP only, DNS pinned, no redirects, 64 KiB response cap. */
export async function sendTriggerHttp(req: TriggerHttpRequest, parentSignal?: AbortSignal): Promise<TriggerHttpResponse> {
  const { url, method, headers, body, timeoutMs } = validateScriptHttpRequest(req);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = parentSignal ? AbortSignal.any([parentSignal, timeoutSignal]) : timeoutSignal;
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await Promise.race([
    lookup(host, { all: true, verbatim: true }),
    new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(Error("接口请求超时")), { once: true })),
  ]);
  check(addresses.length && addresses.every((entry) => publicAddress(entry.address)), 400, "接口解析到本机、内网或保留地址，已阻止调用");
  const chosen = addresses[0];
  return await new Promise<TriggerHttpResponse>((resolve, reject) => {
    const out = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, {
      method, signal, agent: false, headers,
      lookup: ((_host: string, options: any, callback: any) => options.all ? callback(null, [chosen]) : callback(null, chosen.address, chosen.family)) as any,
    }, (response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > SCRIPT_HTTP_MAX_RESPONSE_BYTES) response.destroy(Error("接口响应超过 64 KiB"));
        else chunks.push(chunk);
      });
      response.on("error", reject);
      response.on("end", () => {
        const status = response.statusCode || 0;
        const respHeaders: Record<string, string> = {};
        let count = 0;
        for (const [k, v] of Object.entries(response.headers || {})) {
          if (count >= 50 || v === undefined) continue;
          respHeaders[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : String(v);
          count++;
        }
        resolve({
          ok: status >= 200 && status < 300,
          status,
          headers: respHeaders,
          text: Buffer.concat(chunks).toString("utf8"),
        });
      });
    });
    out.on("error", (err: any) => {
      const msg = String(err?.message || "");
      reject(Error(err?.name === "AbortError" || /timeout|abort/i.test(msg) ? "接口请求超时" : (msg.includes("接口响应超过") ? msg : "接口调用失败，请检查地址、网络和请求配置")));
    });
    if (body !== undefined) out.end(body);
    else out.end();
  });
}

/** One POST, no redirects or automatic retry. Never return the URL or response body in an error. */
export async function postTrigger(raw: string, headers: Record<string, string>, body: string) {
  const url = endpoint(raw), host = url.hostname.replace(/^\[|\]$/g, ""), signal = AbortSignal.timeout(10000);
  const addresses = isIP(host) ? [{ address: host, family: isIP(host) }] : await Promise.race([
    lookup(host, { all: true, verbatim: true }),
    new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(Error("接口请求超时")), { once: true })),
  ]);
  check(addresses.length && addresses.every((entry) => publicAddress(entry.address)), 400, "接口解析到本机、内网或保留地址，已阻止调用");
  const chosen = addresses[0];
  return await new Promise<void>((resolve, reject) => {
    const req = (url.protocol === "https:" ? httpsRequest : httpRequest)(url, {
      method: "POST", signal, agent: false,
      headers: { "Content-Type": "application/json", ...headers },
      lookup: ((_host: string, options: any, callback: any) => options.all ? callback(null, [chosen]) : callback(null, chosen.address, chosen.family)) as any,
    }, (response) => {
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > 4096) response.destroy(Error("接口响应超过 4 KiB"));
        else chunks.push(chunk);
      });
      response.on("error", reject);
      response.on("end", () => {
        if (!response.statusCode || response.statusCode < 200 || response.statusCode >= 300) return reject(Error("接口返回 HTTP " + response.statusCode));
        if (url.hostname === "qyapi.weixin.qq.com" && url.pathname === "/cgi-bin/webhook/send") {
          try {
            const result = JSON.parse(Buffer.concat(chunks).toString());
            if (result.errcode !== 0) return reject(Error("企业微信机器人返回错误码 " + String(result.errcode).slice(0, 30)));
          } catch { return reject(Error("企业微信机器人响应无效")); }
        }
        resolve();
      });
    });
    req.on("error", reject);
    req.end(body);
  });
}

export class Triggers {
  pending = new Set<Promise<void>>();
  dropped = new Map<string, number>();
  scripts = new TriggerScriptRuntime();
  private scriptMeta = new Map<string, { ciphertext: string; scriptHash: string; siteOrigin: string }>();
  private usersWithEnabledTriggers?: Set<string>;
  private enabledUsersLoading?: Promise<Set<string>>;
  private enabledUsersEpoch = 0;
  private inFlight = 0;
  post = postTrigger;
  request: TriggerHttpHandler = sendTriggerHttp;
  constructor(
    private store: Store,
    private vault: Vault,
    private canScope: (userId: string, scope: TriggerScope) => Promise<boolean>,
    private scriptGenerator?: TriggerScriptGenerator,
  ) {}
  private aad(userId: string, key: string) { return "trigger:" + userId + ":" + key; }
  private scriptKey(userId: string, key: string) { return userId + ":" + key; }
  private applyUserEnabled(userId: string, hasEnabled: boolean) {
    this.enabledUsersEpoch++;
    if (!this.usersWithEnabledTriggers) return;
    if (hasEnabled) this.usersWithEnabledTriggers.add(userId);
    else this.usersWithEnabledTriggers.delete(userId);
  }
  private scheduleUserEnabled(userId: string, hasEnabled: boolean) {
    if (this.store.db.inTransaction) {
      this.store.afterCommit(() => this.applyUserEnabled(userId, hasEnabled));
    } else {
      this.applyUserEnabled(userId, hasEnabled);
    }
  }
  private async ensureEnabledUsers(): Promise<Set<string>> {
    if (this.usersWithEnabledTriggers) return this.usersWithEnabledTriggers;
    if (!this.enabledUsersLoading) {
      const startEpoch = this.enabledUsersEpoch;
      this.enabledUsersLoading = (async () => {
        const rows = (await this.store.all("SELECT kind,data FROM objects WHERE kind LIKE ?", "trigger:user:%")) as { kind: string; data: string }[];
        const next = new Set<string>();
        for (const row of rows) {
          if (!row.kind.startsWith("trigger:user:")) continue;
          try {
            const parsed = JSON.parse(row.data);
            if (parsed?.enabled) next.add(row.kind.slice("trigger:user:".length));
          } catch {}
        }
        if (this.enabledUsersEpoch === startEpoch) {
          this.usersWithEnabledTriggers = next;
          return next;
        }
        return next;
      })().finally(() => {
        this.enabledUsersLoading = undefined;
      });
    }
    const loaded = await this.enabledUsersLoading;
    if (!this.usersWithEnabledTriggers) return this.ensureEnabledUsers();
    return loaded;
  }
  /** Fast O(1) RAM check when hydrated; returns `undefined` prior to cold-start hydration. */
  hasEnabledTriggers(userId: string): boolean | undefined {
    return this.usersWithEnabledTriggers?.has(userId);
  }
  /** Cold-start-safe check of whether `userId` has at least one enabled trigger (0 DB reads once hydrated). */
  async hasEnabledTriggersFor(userId: string): Promise<boolean> {
    if (!userId) return false;
    return (await this.ensureEnabledUsers()).has(userId);
  }
  private rememberScript(userId: string, key: string, meta: { ciphertext: string; scriptHash: string; siteOrigin: string }) {
    const cacheKey = this.scriptKey(userId, key);
    this.scriptMeta.delete(cacheKey);
    if (this.scriptMeta.size >= MAX_SCRIPT_META) {
      const oldest = this.scriptMeta.keys().next().value;
      if (oldest !== undefined) this.scriptMeta.delete(oldest);
    }
    this.scriptMeta.set(cacheKey, meta);
  }
  private forgetScript(userId: string, key: string) {
    const cacheKey = this.scriptKey(userId, key);
    this.scriptMeta.delete(cacheKey);
    this.scripts.evict(cacheKey);
  }
  private async owned(userId: string, key: string) {
    const record = await this.store.object<Trigger>(kind(userId), key);
    check(record, 404, "触发器不存在");
    return record;
  }
  private async view(userId: string, record: Trigger) {
    const secret: Secret = await this.vault.openObject(record.secret, this.aad(userId, record.id));
    const { secret: _secret, ...visible } = record;
    return { ...visible, mode: record.mode || "template", url: secret.url, body: secret.body, script: secret.script || "", hasUrl: !!secret.url, hasHeaders: secret.headers !== "{}" };
  }
  async list(userId: string) {
    return await Promise.all((await this.store.objects<Trigger>(kind(userId))).map((record) => this.view(userId, record)));
  }
  async save(userId: string, input: Obj, siteOrigin = "") {
    return await this.store.transaction(async () => {
      const old = input.id ? await this.owned(userId, String(input.id)) : undefined;
      check(old || (await this.store.objects(kind(userId))).length < MAX_TRIGGERS, 400, "最多创建 20 个触发器");
      check(typeof input.name === "string" && input.name.trim() && input.name.length <= 80 && !/[\x00-\x1f]/.test(input.name), 400, "名称需要 1–80 字，不能换行");
      const mode: TriggerMode = input.mode === undefined ? (old?.mode || "template") : (input.mode as TriggerMode);
      check(mode === "template" || mode === "script", 400, "触发方式无效");
      check(typeof input.enabled === "boolean", 400, "请选择启用或停用");
      if (mode === "template") {
        check(input.condition === "employee_message" && input.action === "http", 400, "触发条件或动作无效");
      } else {
        check((input.condition === undefined || input.condition === "employee_message" || input.condition === "script") && (input.action === undefined || input.action === "http" || input.action === "script"), 400, "触发条件或动作无效");
      }
      const selected = input.scope === undefined ? old?.scope : input.scope;
      let scope: TriggerScope | undefined;
      if (selected != null) {
        check(typeof selected === "object" && !Array.isArray(selected), 400, "触发范围无效");
        const validIds = (values: unknown, max: number) => Array.isArray(values) && values.length <= max && values.every((value) => typeof value === "string" && value.length > 0 && value.length <= 128);
        check(validIds(selected.employees, 50) && validIds(selected.groups, 100), 400, "触发范围无效");
        scope = { employees: [...new Set(selected.employees as string[])], groups: [...new Set(selected.groups as string[])] };
        check(scope.employees.length || scope.groups.length, 400, "请至少选择一位热心市民或一个群聊");
        if (input.scope !== undefined) check(await this.canScope(userId, scope), 400, "只能选择你名下的热心市民或已加入的群聊");
      }
      const previous: Secret | undefined = old && await this.vault.openObject(old.secret, this.aad(userId, old.id));
      let url = "";
      let headers = "{}";
      let body = "";
      let script = "";
      if (mode === "template") {
        check(input.url === undefined || typeof input.url === "string", 400, "接口地址无效");
        check(input.headers === undefined || (typeof input.headers === "string" && input.headers.length <= 16000), 400, "请求头过长");
        const rawBody = input.body === undefined ? previous?.body : input.body;
        check(typeof rawBody === "string" && rawBody.length <= 16000, 400, "请求体需要 JSON，最多 16000 字符");
        url = input.url?.trim() || previous?.url || "";
        headers = input.headers?.trim() || previous?.headers || "{}";
        body = rawBody;
        if (input.script !== undefined) {
          check(typeof input.script === "string" && input.script.length <= SCRIPT_MAX_CHARS, 400, "JS 脚本不能超过 16000 字符");
          script = input.script;
        } else {
          script = previous?.script || "";
        }
        endpoint(url);
        headersOf(headers);
        bodyOf(body, { message: '消息"\n\\', employeeName: "热心市民", employeeId: "id", groupName: "群聊" });
      } else {
        script = validateScriptSource(input.script === undefined ? previous?.script : input.script);
        url = previous?.url || "";
        headers = previous?.headers || "{}";
        body = previous?.body || "";
      }
      const secret: Secret = {
        url,
        headers,
        body,
        ...(script ? { script } : {}),
        siteOrigin: siteOrigin ? httpURL(siteOrigin, true).origin : previous?.siteOrigin || "",
      };
      const key = old?.id || id("tr");
      let compiledHash = "";
      if (mode === "script") {
        compiledHash = scriptHash(script);
        await this.scripts.compile(this.scriptKey(userId, key), compiledHash, script);
      }
      const record: Trigger = {
        ...old,
        id: key,
        name: input.name.trim(),
        enabled: input.enabled,
        condition: "employee_message",
        action: mode === "script" ? "script" : "http",
        mode,
        scope,
        secret: await this.vault.sealObject(secret, this.aad(userId, key)),
        updatedAt: Date.now(),
      };
      await this.store.save(kind(userId), key, record);
      const anyEnabled = record.enabled || (await this.store.objects<Trigger>(kind(userId))).some((item) => item.enabled);
      this.scheduleUserEnabled(userId, anyEnabled);
      if (mode === "script" && record.enabled) {
        this.rememberScript(userId, key, { ciphertext: record.secret, scriptHash: compiledHash, siteOrigin: secret.siteOrigin || "" });
      } else {
        this.forgetScript(userId, key);
      }
      return await this.view(userId, record);
    });
  }
  async setEnabled(userId: string, key: string, enabled: unknown) {
    check(typeof enabled === "boolean", 400, "请选择启用或停用");
    await this.store.transaction(async () => {
      const record = await this.owned(userId, key);
      await this.store.save(kind(userId), key, { ...record, enabled, updatedAt: Date.now() });
      const anyEnabled = Boolean(enabled) || (await this.store.objects<Trigger>(kind(userId))).some((item) => item.enabled);
      this.scheduleUserEnabled(userId, anyEnabled);
    });
    if (!enabled) this.forgetScript(userId, key);
  }
  async remove(userId: string, key: string) {
    await this.store.transaction(async () => {
      await this.owned(userId, key);
      await this.store.remove(kind(userId), key);
      const anyEnabled = (await this.store.objects<Trigger>(kind(userId))).some((item) => item.enabled);
      this.scheduleUserEnabled(userId, anyEnabled);
    });
    this.forgetScript(userId, key);
  }
  async testScript(input: Obj, siteOrigin = ""): Promise<TriggerScriptRunResult> {
    const script = validateScriptSource(input.script);
    const raw = input.event && typeof input.event === "object" && !Array.isArray(input.event) ? (input.event as Obj) : {};
    const groupName = typeof raw.groupName === "string" ? raw.groupName.slice(0, 120) : "";
    const groupId = typeof raw.groupId === "string" ? raw.groupId.slice(0, 128) : (raw.isGroup ? "grp_test" : "");
    const tasks = Array.isArray(raw.tasks)
      ? raw.tasks.slice(0, 20).filter((t) => t && typeof t === "object").map((t: any) => ({ id: String(t.id || ""), title: String(t.title || ""), status: String(t.status || "") }))
      : [];
    const taskIds = Array.isArray(raw.taskIds)
      ? raw.taskIds.slice(0, 20).filter((v): v is string => typeof v === "string")
      : tasks.map((t) => t.id).filter(Boolean);
    const sample: EmployeeMessage = {
      employeeId: typeof raw.employeeId === "string" && raw.employeeId ? raw.employeeId.slice(0, 128) : "emp_test",
      employeeName: typeof raw.employeeName === "string" && raw.employeeName ? raw.employeeName.slice(0, 80) : "热心市民小周",
      message: typeof raw.message === "string" ? raw.message.slice(0, 16000) : "",
      groupName: groupId && !groupName ? "示例群聊" : groupName,
      groupId: groupId || undefined,
      taskIds,
      tasks,
      delivery: Boolean(raw.delivery),
      progress: Boolean(raw.progress),
      stepOutput: Boolean(raw.stepOutput),
      hasImages: Boolean(raw.hasImages),
      hasFiles: Boolean(raw.hasFiles),
      at: typeof raw.at === "number" ? raw.at : Date.now(),
    };
    const origin = siteOrigin ? httpURL(siteOrigin, true).origin : "";
    return await this.scripts.test(script, buildScriptEvent(sample, origin), dryRunTriggerHttp);
  }
  async generateScript(userId: string, input: Obj): Promise<TriggerScriptGenerateResult> {
    check(this.scriptGenerator, 503, "当前服务未启用脚本一键编写");
    return await this.scriptGenerator(userId, {
      prompt: typeof input.prompt === "string" ? input.prompt : "",
      currentScript: typeof input.currentScript === "string" ? input.currentScript : undefined,
      name: typeof input.name === "string" ? input.name : undefined,
    }, this.scripts, dryRunTriggerHttp);
  }
  /** 删除热心市民时从用户触发器范围里剔除它；若该触发器不再包含任何对象则停用（绝不退化为全员范围）。 */
  async dropEmployee(userId: string, employeeId: string) {
    if (!userId || !employeeId) return;
    let changed = false;
    const records = await this.store.objects<Trigger>(kind(userId));
    let anyEnabled = false;
    for (const record of records) {
      if (!record.scope?.employees?.includes(employeeId)) {
        if (record.enabled) anyEnabled = true;
        continue;
      }
      changed = true;
      const employees = record.scope.employees.filter((id) => id !== employeeId);
      const groups = record.scope.groups || [];
      const enabled = employees.length > 0 || groups.length > 0 ? record.enabled : false;
      if (enabled) anyEnabled = true;
      await this.store.save(kind(userId), record.id, {
        ...record,
        enabled,
        scope: { employees, groups },
        updatedAt: Date.now(),
      });
      if (!enabled) this.forgetScript(userId, record.id);
    }
    if (changed) this.scheduleUserEnabled(userId, anyEnabled);
  }
  async close() {
    this.scriptMeta.clear();
    this.usersWithEnabledTriggers = undefined;
    this.enabledUsersLoading = undefined;
    this.enabledUsersEpoch++;
    await this.scripts.close();
  }
  /** Best effort after commit; never delay a chat or block earlier/later triggers. */
  fire(userId: string, event: EmployeeMessage) {
    if (this.usersWithEnabledTriggers !== undefined && !this.usersWithEnabledTriggers.has(userId)) return;
    if (this.pending.size >= MAX_PENDING) {
      this.dropped.set(userId, Date.now());
      if (this.dropped.size > 1000) this.dropped.delete(this.dropped.keys().next().value!);
      return;
    }
    const job = this.deliver(userId, event).catch(() => {});
    this.pending.add(job);
    void job.finally(() => this.pending.delete(job));
  }
  private async recordResult(userId: string, entry: Trigger, result: string) {
    await this.store.transaction(async () => {
      const current = await this.store.object<Trigger>(kind(userId), entry.id);
      if (current && current.updatedAt === entry.updatedAt && current.secret === entry.secret && current.enabled === entry.enabled) {
        await this.store.save(kind(userId), entry.id, { ...current, lastAt: Date.now(), lastResult: result });
      }
    });
  }
  private createLiveHttpHandler(): TriggerHttpHandler {
    return async (req, signal) => {
      if (this.inFlight >= MAX_IN_FLIGHT) throw Error("接口调用过多，本次跳过");
      this.inFlight++;
      try {
        return await this.request(req, signal);
      } finally {
        this.inFlight--;
      }
    };
  }
  private async deliver(userId: string, event: EmployeeMessage) {
    const enabledUsers = await this.ensureEnabledUsers();
    if (!enabledUsers.has(userId)) return;
    const account = await this.store.one("SELECT disabled,role FROM web_users WHERE id=?", userId);
    if (!account || account.disabled || account.role === "viewer") return;
    const entries = (await this.store.objects<Trigger>(kind(userId))).filter((item) => item.enabled && (!item.scope || item.scope.employees.includes(event.employeeId) || (!!event.groupId && item.scope.groups.includes(event.groupId))));
    await Promise.all(entries.map(async (entry) => {
      if ((entry.mode || "template") === "script") {
        const cacheKey = this.scriptKey(userId, entry.id);
        const cached = this.scriptMeta.get(cacheKey);
        const httpHandler = this.createLiveHttpHandler();
        let outcome: TriggerScriptRunResult | { cacheMiss: true };
        if (cached && cached.ciphertext === entry.secret) {
          outcome = await this.scripts.run(cacheKey, cached.scriptHash, buildScriptEvent(event, cached.siteOrigin), httpHandler);
          if ("cacheMiss" in outcome) {
            const opened: Secret = await this.vault.openObject(entry.secret, this.aad(userId, entry.id));
            const script = opened.script || "";
            const hash = scriptHash(script);
            outcome = await this.scripts.run(cacheKey, hash, buildScriptEvent(event, opened.siteOrigin || ""), httpHandler, script);
            this.rememberScript(userId, entry.id, { ciphertext: entry.secret, scriptHash: hash, siteOrigin: opened.siteOrigin || "" });
          }
        } else {
          const opened: Secret = await this.vault.openObject(entry.secret, this.aad(userId, entry.id));
          const script = opened.script || "";
          const hash = scriptHash(script);
          outcome = await this.scripts.run(cacheKey, hash, buildScriptEvent(event, opened.siteOrigin || ""), httpHandler, script);
          this.rememberScript(userId, entry.id, { ciphertext: entry.secret, scriptHash: hash, siteOrigin: opened.siteOrigin || "" });
        }
        if ("cacheMiss" in outcome) {
          await this.recordResult(userId, entry, "脚本执行失败：脚本引擎缓存未就绪");
          return;
        }
        if (!outcome.ok) {
          await this.recordResult(userId, entry, formatScriptError(outcome.error || "脚本执行出错"));
          return;
        }
        if (outcome.httpCount === 0) return;
        const failedReq = outcome.requests.find((r) => r.error || r.ok === false);
        const statusText = !failedReq
          ? (outcome.httpCount === 1 ? "成功" : `成功（发送 ${outcome.httpCount} 次请求）`)
          : (failedReq.status ? `已完成（发送 ${outcome.httpCount} 次请求，含 HTTP ${failedReq.status}）` : `已完成（发送 ${outcome.httpCount} 次请求，部分失败）`);
        await this.recordResult(userId, entry, statusText);
        return;
      }

      let result = "成功";
      if (this.inFlight >= MAX_IN_FLIGHT) result = "接口调用过多，本次跳过";
      else {
        this.inFlight++;
        try {
          const opened: Secret = await this.vault.openObject(entry.secret, this.aad(userId, entry.id));
          await this.post(opened.url, headersOf(opened.headers), bodyOf(opened.body, event, opened.siteOrigin));
        } catch (error: any) {
          // DNS/network exceptions can contain the secret URL: persist only vetted error categories.
          const message = String(error?.message || "");
          result = /^(接口返回 HTTP \d+|企业微信机器人返回错误码 \d+|企业微信机器人响应无效|接口响应超过 4 KiB|接口请求超时|接口解析到本机、内网或保留地址，已阻止调用|请求体超过 256 KiB)$/.test(message) ? message : "接口调用失败，请检查地址、网络和请求配置";
        } finally { this.inFlight--; }
      }
      await this.recordResult(userId, entry, result);
    }));
  }
}

export async function triggersApi(triggers: Triggers, user: User, method: string, path: string[], input: Obj, siteOrigin = "") {
  check(user.role !== "viewer", 403, "只读账号不能配置触发器");
  if (!path.length && method === "GET") return { triggers: await triggers.list(user.id), droppedAt: triggers.dropped.get(user.id) || null };
  if (!path.length && method === "POST") return { trigger: await triggers.save(user.id, input, siteOrigin) };
  if (path.length === 1 && path[0] === "generate-script" && method === "POST") return await triggers.generateScript(user.id, input);
  if (path.length === 1 && path[0] === "test-script" && method === "POST") return await triggers.testScript(input, siteOrigin);
  if (path.length === 2 && path[1] === "update" && method === "POST") { await triggers.setEnabled(user.id, path[0], input.enabled); return { ok: true }; }
  if (path.length === 2 && path[1] === "delete" && method === "POST") { await triggers.remove(user.id, path[0]); return { ok: true }; }
  check(false, 404, "触发器接口不存在");
}
