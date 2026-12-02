export type McpDraftItem = {
  name: string;
  json: string;
  savedName?: string;
};

export function validateMcpName(name: string) {
  if (!name || name.length > 100 || /[\x00-\x1f]/.test(name) || ["__proto__", "constructor", "prototype"].includes(name)) {
    throw Error("MCP 名称须为 1–100 个字符且不能换行");
  }
}

export function hasStoredSecret(value: unknown): boolean {
  if (value === "__stored_secret__") return true;
  if (!value || typeof value !== "object") return false;
  return Object.values(value).some(hasStoredSecret);
}

function isPlainObject(value: unknown): value is Record<string, any> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function looksLikeServerConfig(value: unknown): value is Record<string, any> {
  return isPlainObject(value) && (typeof value.url === "string" || typeof value.command === "string");
}

export function extractMcpEntries(raw: string): { kind: "entries"; entries: [string, Record<string, any>][] } | { kind: "single"; config: Record<string, any> } | null {
  let parsed: unknown;
  try { parsed = JSON.parse(raw); }
  catch { return null; }
  if (!isPlainObject(parsed)) return null;
  if (isPlainObject(parsed.mcpServers)) {
    const entries = Object.entries(parsed.mcpServers).filter(([, cfg]) => isPlainObject(cfg)) as [string, Record<string, any>][];
    return entries.length ? { kind: "entries", entries } : null;
  }
  if (looksLikeServerConfig(parsed)) return { kind: "single", config: parsed };
  const entries = Object.entries(parsed);
  if (entries.length && entries.every(([, cfg]) => looksLikeServerConfig(cfg))) {
    return { kind: "entries", entries: entries as [string, Record<string, any>][] };
  }
  return null;
}

export function validateMcpServer(config: any, name: string) {
  const check = (ok: unknown, message: string) => {
    if (!ok) throw Error(`MCP「${name}」: ${message}`);
  };
  check(config && typeof config === "object" && !Array.isArray(config), "配置必须为 JSON 对象");
  const text = (value: unknown) => typeof value === "string" && !!value.trim();
  check((config.command !== undefined) !== (config.url !== undefined), "MCP requires exactly one command or URL");
  if (config.command !== undefined) check(text(config.command), "command 必须为非空字符串");
  if (config.url !== undefined) {
    check(text(config.url), "url 必须为 HTTP(S) 地址");
    let url: URL;
    try { url = new URL(config.url); }
    catch { throw Error(`MCP「${name}」: url 必须为 HTTP(S) 地址`); }
    check(["http:", "https:"].includes(url.protocol) && !url.username && !url.password, "url 必须为不含凭据的 HTTP(S) 地址");
  }
  if (config.args !== undefined) check(Array.isArray(config.args) && config.args.every((v: unknown) => typeof v === "string"), "args 必须为字符串数组");
  for (const key of ["env", "headers"]) {
    const value = config[key];
    if (value !== undefined) check(value && typeof value === "object" && !Array.isArray(value) && Object.values(value).every((v) => typeof v === "string"), `${key} 必须为字符串键值对象`);
  }
  if (config.cwd !== undefined) check(text(config.cwd), "cwd 必须为非空字符串");
  if (config.enabled !== undefined) check(typeof config.enabled === "boolean", "enabled 必须为布尔值");
  if (config.startupTimeoutMs !== undefined) check(Number.isSafeInteger(config.startupTimeoutMs) && config.startupTimeoutMs > 0, "startupTimeoutMs 必须为正整数");
  if (config.requestTimeoutMs !== undefined) check(Number.isSafeInteger(config.requestTimeoutMs) && config.requestTimeoutMs > 0, "requestTimeoutMs 必须为正整数");
  if (config.oauth !== undefined) {
    check(config.url !== undefined, "oauth 仅适用于远程 HTTP(S) MCP（url）");
    if (typeof config.oauth !== "boolean") {
      check(isPlainObject(config.oauth), "oauth 必须为布尔值或 JSON 对象");
      if (config.oauth.enabled !== undefined) check(typeof config.oauth.enabled === "boolean", "oauth.enabled 必须为布尔值");
      if (config.oauth.clientId !== undefined) check(text(config.oauth.clientId), "oauth.clientId 必须为非空字符串");
      if (config.oauth.clientSecret !== undefined) check(typeof config.oauth.clientSecret === "string", "oauth.clientSecret 必须为字符串");
      if (config.oauth.scope !== undefined) check(typeof config.oauth.scope === "string", "oauth.scope 必须为字符串");
    }
  }
}

export function buildMcpConfig(items: McpDraftItem[]): Record<string, any> {
  const next: Record<string, any> = {};
  const addEntry = (rawName: string, config: any, savedName?: string) => {
    const name = rawName.trim();
    validateMcpName(name);
    if (Object.hasOwn(next, name)) throw Error(`MCP 名称「${name}」重复`);
    validateMcpServer(config, name);
    if (savedName && savedName !== name && hasStoredSecret(config)) {
      throw Error(`重命名 MCP「${savedName}」后无法保留 __stored_secret__，请重新填写密钥或保持原名称`);
    }
    next[name] = config;
  };
  for (let i = 0; i < items.length; i++) {
    const name = String(items[i]?.name ?? "").trim();
    const text = String(items[i]?.json ?? "").trim();
    if (!name && !text) continue;
    if (!name) {
      const extracted = extractMcpEntries(text);
      if (extracted?.kind === "entries") {
        for (const [entryName, config] of extracted.entries) addEntry(entryName, config);
        continue;
      }
      throw Error(`请填写第 ${i + 1} 项的 MCP 名称`);
    }
    if (!text) throw Error(`请填写 MCP「${name}」的 JSON 配置`);
    let config: any;
    try { config = JSON.parse(text); }
    catch { throw Error(`MCP「${name}」的 JSON 格式无效`); }
    if (!looksLikeServerConfig(config)) {
      const extracted = extractMcpEntries(text);
      if (extracted?.kind === "entries") {
        if (extracted.entries.length === 1) {
          addEntry(name, extracted.entries[0][1], items[i]?.savedName);
        } else {
          for (const [entryName, entryConfig] of extracted.entries) {
            addEntry(entryName, entryConfig, entryName === items[i]?.savedName ? items[i]?.savedName : undefined);
          }
        }
        continue;
      }
    }
    addEntry(name, config, items[i]?.savedName);
  }
  if (Object.keys(next).length > 50) throw Error("MCP 配置最多 50 项");
  return next;
}
