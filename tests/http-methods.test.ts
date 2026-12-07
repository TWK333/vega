import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import vm from "node:vm";
import ts from "typescript";
import * as h3 from "h3";
import * as auth from "../server/core/auth";

const DISALLOWED_VERBS = new Set(["PUT", "PATCH", "DELETE", "HEAD"]);

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) out.push(...walkFiles(full));
    else out.push(full);
  }
  return out;
}

/** Extract top-level comma-separated argument slices from a call starting right after `(`. */
function extractCallArgs(source: string, openParenIdx: number): string[] | null {
  const args: string[] = [];
  let depth = 1;
  let quote: string | null = null;
  let start = openParenIdx + 1;
  for (let i = openParenIdx + 1; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (ch === "\\") { i++; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "/" && source[i + 1] === "/") {
      const nl = source.indexOf("\n", i + 2);
      if (nl < 0) return null;
      i = nl;
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      const end = source.indexOf("*/", i + 2);
      if (end < 0) return null;
      i = end + 1;
      continue;
    }
    if (ch === "(" || ch === "[" || ch === "{") {
      depth++;
    } else if (ch === ")" || ch === "]" || ch === "}") {
      depth--;
      if (depth === 0) {
        args.push(source.slice(start, i).trim());
        return args;
      }
    } else if (ch === "," && depth === 1) {
      args.push(source.slice(start, i).trim());
      start = i + 1;
    }
  }
  return null;
}

function lineOf(source: string, index: number): number {
  return source.slice(0, index).split("\n").length;
}

test("web/src/** contains no PUT/PATCH/DELETE/HEAD calls via api() or fetch()", () => {
  const violations: string[] = [];
  const files = walkFiles("web/src").filter((f) => /\.(vue|js|ts|mjs)$/.test(f));
  assert(files.length > 0, "expected web/src source files");

  const apiCallPattern = /(?:\bprops\.)?\b(?:httpApi|api)\s*\(/g;
  const fetchCallPattern = /\bfetch\s*\(/g;
  const literalVerb = /^["'`](PUT|PATCH|DELETE|HEAD)["'`]$/i;
  const methodOptionPattern = /\bmethod\s*:\s*["'`](PUT|PATCH|DELETE|HEAD)["'`]/i;

  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const rel = relative(process.cwd(), file).replace(/\\/g, "/");

    for (const match of source.matchAll(apiCallPattern)) {
      const openIdx = match.index! + match[0].length - 1;
      const args = extractCallArgs(source, openIdx);
      if (!args || args.length < 2) continue;
      const verb = literalVerb.exec(args[1]);
      if (verb) {
        violations.push(`${rel}:${lineOf(source, match.index!)} api(..., ${args[1]})`);
      }
    }

    for (const match of source.matchAll(fetchCallPattern)) {
      const openIdx = match.index! + match[0].length - 1;
      const args = extractCallArgs(source, openIdx);
      if (!args || args.length < 2) continue;
      const hit = methodOptionPattern.exec(args[1]);
      if (hit) {
        violations.push(`${rel}:${lineOf(source, match.index!)} fetch(..., { method: "${hit[1]}" })`);
      }
    }

    const directMethod = methodOptionPattern.exec(source);
    if (directMethod) {
      violations.push(`${rel}:${lineOf(source, directMethod.index)} method: "${directMethod[1]}"`);
    }
  }

  assert.deepEqual(violations, [], `Disallowed HTTP methods found in web/src:\n${violations.join("\n")}`);
});

test("server API routes and handlers contain no PUT/PATCH/DELETE/HEAD route branches", () => {
  const violations: string[] = [];
  const apiRouteFiles = walkFiles("server/routes/api");
  assert(apiRouteFiles.length > 0, "expected server/routes/api files");

  for (const file of apiRouteFiles) {
    const rel = relative(process.cwd(), file).replace(/\\/g, "/");
    if (/\.(put|patch|delete|head)\.[cm]?[jt]s$/i.test(rel)) {
      violations.push(`${rel}: disallowed Nitro HTTP method suffix`);
    }
  }

  const targets: { label: string; source: string }[] = [
    ...apiRouteFiles.map((file) => ({
      label: relative(process.cwd(), file).replace(/\\/g, "/"),
      source: readFileSync(file, "utf8"),
    })),
    ...([
      "server/core/http-auth-routes.ts",
      "server/core/employee-capabilities.ts",
      "server/core/external-mcp.ts",
    ].map((file) => ({
      label: file,
      source: readFileSync(file, "utf8"),
    }))),
  ];

  // For server/core/triggers.ts, audit only the triggersApi function (outbound trigger HTTP still supports REST verbs).
  const triggersSource = readFileSync("server/core/triggers.ts", "utf8");
  const triggersApiStart = triggersSource.indexOf("export async function triggersApi(");
  assert(triggersApiStart >= 0, "expected triggersApi in server/core/triggers.ts");
  targets.push({
    label: "server/core/triggers.ts#triggersApi",
    source: triggersSource.slice(triggersApiStart),
  });

  const routeBranchPatterns = [
    /\b(?:event\.)?method\s*===?\s*["'`](PUT|PATCH|DELETE|HEAD)["'`]/gi,
    /["'`](PUT|PATCH|DELETE|HEAD)["'`]\s*===?\s*(?:event\.)?method\b/gi,
    /\[[^\]]*["'`](PUT|PATCH|DELETE|HEAD)["'`][^\]]*\]\s*\.\s*includes\s*\(\s*(?:event\.)?method\b/gi,
    /\bcase\s+["'`](PUT|PATCH|DELETE|HEAD)["'`]\s*:/gi,
  ];

  for (const target of targets) {
    for (const pattern of routeBranchPatterns) {
      for (const match of target.source.matchAll(pattern)) {
        violations.push(`${target.label}:${lineOf(target.source, match.index!)} ${match[0]}`);
      }
    }
  }

  assert.deepEqual(violations, [], `Disallowed HTTP method branches found in server API:\n${violations.join("\n")}`);
});

test("App.vue httpApi allows GET and POST and rejects PUT/PATCH/DELETE/HEAD before calling fetch", async () => {
  const appSource = readFileSync("web/src/App.vue", "utf8");
  const start = appSource.indexOf("function isChatSend(");
  const end = appSource.indexOf("const inspectedSession =", start);
  assert(start >= 0 && end > start, "expected isChatSend and httpApi definitions in web/src/App.vue");

  const fetchCalls: { url: string; init: any }[] = [];
  const context = {
    csrfToken: { value: "csrf-fixture-token" },
    authenticated: { value: true },
    resetLogin: () => {},
    AbortController,
    setTimeout,
    clearTimeout,
    fetch: async (url: string, init: any) => {
      fetchCalls.push({ url, init });
      return {
        ok: true,
        status: 200,
        statusText: "OK",
        json: async () => ({ ok: true, url, method: init.method }),
      };
    },
  };

  const httpApi = vm.runInNewContext(appSource.slice(start, end) + "\nhttpApi", context) as (
    path: string,
    method?: string,
    data?: unknown,
    options?: Record<string, unknown>,
  ) => Promise<any>;

  // Default GET works without X-CSRF-Token.
  const getRes = await httpApi("/bootstrap");
  assert.deepEqual(getRes, { ok: true, url: "/api/bootstrap", method: "GET" });
  assert.equal(fetchCalls.length, 1);
  assert.equal(fetchCalls[0].init.method, "GET");
  assert.equal(fetchCalls[0].init.headers["X-CSRF-Token"], undefined);

  // Lowercase "get" normalizes to "GET".
  await httpApi("/bootstrap", "get");
  assert.equal(fetchCalls.length, 2);
  assert.equal(fetchCalls[1].init.method, "GET");

  // POST works with X-CSRF-Token and JSON body.
  const postRes = await httpApi("/config", "POST", { model: "test/m" });
  assert.deepEqual(postRes, { ok: true, url: "/api/config", method: "POST" });
  assert.equal(fetchCalls.length, 3);
  assert.equal(fetchCalls[2].init.method, "POST");
  assert.equal(fetchCalls[2].init.headers["X-CSRF-Token"], "csrf-fixture-token");
  assert.equal(fetchCalls[2].init.headers["Content-Type"], "application/json");
  assert.equal(fetchCalls[2].init.body, JSON.stringify({ model: "test/m" }));

  // Lowercase "post" normalizes to "POST".
  await httpApi("/sessions/s1/delete", "post", {});
  assert.equal(fetchCalls.length, 4);
  assert.equal(fetchCalls[3].init.method, "POST");

  // Disallowed HTTP verbs throw BEFORE calling fetch.
  const countBefore = fetchCalls.length;
  for (const bad of [...DISALLOWED_VERBS, "put", "patch", "delete", "head", "OPTIONS"]) {
    await assert.rejects(
      () => httpApi("/groups/test", bad, {}),
      /Unsupported HTTP method/i,
      `httpApi must reject ${bad}`,
    );
  }
  assert.equal(fetchCalls.length, countBefore, "fetch must never be invoked for disallowed HTTP methods");
});

test("http-auth gate() rejects PUT/PATCH/DELETE/HEAD on /api/* with 405 while allowing GET and POST", async () => {
  const source = readFileSync("server/core/http-auth.ts", "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;

  const fakePrincipal = {
    user: { id: "u1", username: "operator", role: "operator", disabled: false },
    csrf: "csrf-secret",
    hash: "sess-hash",
    expiresAt: Date.now() + 60_000,
  };

  const mod = { exports: {} as any };
  new Function("require", "module", "exports", code)((name: string) => {
    if (name === "h3") return h3;
    if (name === "./auth") return auth;
    if (name === "./application") {
      return {
        app: () => ({
          auth: { authenticate: async (c: string) => (c === "valid-cookie" ? fakePrincipal : undefined) },
          token: "fixture",
        }),
        authenticated: () => false,
      };
    }
    throw Error("Unexpected dependency " + name);
  }, mod, mod.exports);

  const makeEvent = (method: string) => ({
    method,
    node: {
      req: {
        method,
        headers: {
          host: "vega.test",
          origin: "http://vega.test",
          "sec-fetch-site": "same-origin",
          cookie: "vega_session=valid-cookie",
          "x-csrf-token": "csrf-secret",
        },
        socket: { encrypted: false },
      },
      res: {
        setHeader() {},
        getHeader() {},
        removeHeader() {},
      },
    },
    context: {},
  });

  // PUT / PATCH / DELETE / HEAD to /api/groups/test must fail with 405.
  for (const method of ["PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]) {
    await assert.rejects(
      mod.exports.gate(makeEvent(method), "/api/groups/test"),
      { statusCode: 405 },
      `gate() must reject ${method} /api/groups/test with 405`,
    );
  }

  // GET and POST to /api/groups/test pass gate().
  await mod.exports.gate(makeEvent("GET"), "/api/groups/test");
  await mod.exports.gate(makeEvent("POST"), "/api/groups/test");

  // External MCP endpoint (/api/mcp/:id) remains exempt from gate()'s 405 check.
  await mod.exports.gate(makeEvent("DELETE"), "/api/mcp/test-config-id");
});
