import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mutate } from "../server/core/tools";
import { Tools } from "../server/core/tools";
import { Store } from "../server/core/store";
import { Engine } from "../server/core/engine";
import { Catalog } from "../server/core/catalog";
import { Subscriptions } from "../server/core/subscriptions";
import { Chrome } from "../server/core/chrome";
import { ChromeBridge } from "../server/core/chrome-bridge";
import { Vault } from "../server/core/vault";
import { textMultiSlice } from "../server/core/file-read";
import { runGlob, runGrep, extractOutline } from "../server/core/code-search";
import { timelineOf, processLiveLines, toolKind, toolCaption, groupToolSteps } from "../web/src/conversation.js";

test("edit preserves BOM and CRLF, supports fuzzy matching without altering untouched lines, and returns unified context diff", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vega-edit-parity-"));
  try {
    // 1. BOM + CRLF preserved when model sends LF oldText/newText
    const crlfFile = join(dir, "crlf.txt");
    await writeFile(crlfFile, "\ufeffline1\r\nhello\r\nworld\r\ntail\r\n", "utf8");
    const res1 = await mutate(dir, "edit", {
      path: crlfFile,
      edits: [{ oldText: "hello\nworld", newText: "hola\nmundo" }],
    });
    const raw1 = await readFile(crlfFile, "utf8");
    assert.equal(raw1, "\ufeffline1\r\nhola\r\nmundo\r\ntail\r\n");
    assert.match(res1.message || "", /Successfully replaced 1 block/);
    assert.equal(res1.firstChangedLine, 2);
    assert.match(res1.diff || "", /-2 hello/);
    assert.match(res1.diff || "", /\+2 hola/);
    assert.match(res1.diff || "", / 1 line1/);

    // 2. Fuzzy match (smart quotes + trailing spaces) preserves untouched lines verbatim
    const fuzzyFile = join(dir, "fuzzy.txt");
    await writeFile(fuzzyFile, "keep   \nquote(“old”);   \ntail\n", "utf8");
    const res2 = await mutate(dir, "edit", {
      path: fuzzyFile,
      edits: [{ oldText: 'quote("old");', newText: 'quote("new");' }],
    });
    assert.equal(res2.fuzzyMatched, true);
    assert.equal(await readFile(fuzzyFile, "utf8"), 'keep   \nquote("new");\ntail\n');

    // 3. Not-found error reports bigram Dice closest line with > marker and does not modify disk
    const cssFile = join(dir, "a.css");
    await writeFile(cssFile, ".a { color: red; }\n.b { color: blue; }\n.c { color: green; }\n", "utf8");
    await assert.rejects(
      () => mutate(dir, "edit", { path: cssFile, edits: [{ oldText: ".b { color: blu; }", newText: ".b { color: navy; }" }] }),
      (err: any) => {
        assert.match(err.message, /Closest existing match is line 2/);
        assert.match(err.message, /> 2 \| \.b \{ color: blue; \}/);
        assert.match(err.message, /do not re-read the whole file/);
        return true;
      },
    );
    assert.match(await readFile(cssFile, "utf8"), /color: blue/);

    // 4. Duplicate error lists all starting line numbers
    const dupFile = join(dir, "dup.txt");
    await writeFile(dupFile, "x\nsame\ny\nsame\n", "utf8");
    await assert.rejects(
      () => mutate(dir, "edit", { path: dupFile, edits: [{ oldText: "same", newText: "z" }] }),
      /Found 2 occurrences.*starting at lines: 2, 4/,
    );

    // 5. Overlap error identifies exact edit indices
    const ovFile = join(dir, "ov.txt");
    await writeFile(ovFile, "alpha\nbeta\ngamma\n", "utf8");
    await assert.rejects(
      () =>
        mutate(dir, "edit", {
          path: ovFile,
          edits: [
            { oldText: "alpha\nbeta", newText: "first" },
            { oldText: "beta\ngamma", newText: "second" },
          ],
        }),
      /edits\[0\] and edits\[1\] overlap/,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("glob, grep, and multi-range read enforce absolute paths, ignore noise dirs, and handle 0-match cleanly", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vega-search-"));
  try {
    await mkdir(join(dir, "src"), { recursive: true });
    await mkdir(join(dir, "node_modules", "pkg"), { recursive: true });
    const appPath = join(dir, "src", "app.ts");
    const utilPath = join(dir, "src", "util.ts");
    await writeFile(
      appPath,
      Array.from({ length: 40 }, (_, i) =>
        i === 4
          ? "export function computeTotal(a: number, b: number) {"
          : i === 5
            ? "  return helperCall(a + b);"
            : i === 29
              ? "export const TARGET_KEY = 'hello(world)';"
              : `// filler line ${i + 1}`,
      ).join("\n"),
      "utf8",
    );
    await writeFile(utilPath, "export function helperCall(n: number) { return n * 2; }\n", "utf8");
    await writeFile(join(dir, "node_modules", "pkg", "ignored.ts"), "export function computeTotal() {}\n", "utf8");

    const signal = new AbortController().signal;

    // Strictly reject relative paths
    await assert.rejects(() => runGlob({ cwd: dir, path: "src", signal }), /绝对路径/);
    await assert.rejects(() => runGrep({ cwd: dir, path: "src", pattern: "computeTotal", signal }), /绝对路径/);

    // glob skips node_modules and returns absolute paths
    const globbed = await runGlob({ cwd: dir, path: dir, pattern: "**/*.ts", signal });
    assert.deepEqual(globbed.files.sort(), [appPath, utilPath].sort());

    // grep literal match handles regex metacharacters like `hello(world)` safely and returns context
    const literal = await runGrep({ cwd: dir, path: dir, pattern: "hello(world)", context: 1, signal });
    assert.equal(literal.total, 1);
    assert.equal(literal.matches[0].path, appPath);
    assert.equal(literal.matches[0].line, 30);
    assert.equal(literal.matches[0].before?.length, 1);
    assert.equal(literal.matches[0].after?.length, 1);

    // grep 0-match returns empty list without throwing
    const empty = await runGrep({ cwd: dir, path: dir, pattern: "NON_EXISTENT_SYMBOL_XYZ", signal });
    assert.equal(empty.total, 0);
    assert.deepEqual(empty.matches, []);

    // extractOutline finds TS functions and exported consts
    const outline = extractOutline(await readFile(appPath, "utf8"), appPath);
    assert(outline.some((o) => o.name === "computeTotal" && o.line === 5));
    assert(outline.some((o) => o.name === "TARGET_KEY" && o.line === 30));

    // multi-range read slices non-contiguous line ranges in one call
    const multi = textMultiSlice(await readFile(appPath, "utf8"), [
      { offset: 5, limit: 2 },
      { offset: 30, limit: 1 },
    ]);
    assert.match(multi.text, /--- lines 5-6 ---/);
    assert.match(multi.text, /5\|export function computeTotal/);
    assert.match(multi.text, /--- lines 30-30 ---/);
    assert.match(multi.text, /30\|export const TARGET_KEY/);
    assert.equal(multi.slices.length, 2);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("polaris runs multi-turn parallel exploration and assembles disk-verified source with absolute paths", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vega-polaris-"));
  const store = await Store.open(":memory:");
  const engine = await Engine.create(store, new Catalog(store, new Subscriptions(store, "")), new Chrome(store, new ChromeBridge(), ""));
  engine.employee.closed = true;
  let calls = 0;
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    calls++;
    const payload =
      calls === 1
        ? JSON.stringify({
            grep: [{ q: "calculateScore" }],
            outline: ["src/score.ts"],
            done: false,
          })
        : JSON.stringify({
            select: [{ file: "src/score.ts", symbols: ["calculateScore"] }],
            brief: "Found calculateScore in src/score.ts",
            done: true,
          });
    res.setHeader("Content-Type", "text/event-stream");
    res.end(
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: payload }, finish_reason: "stop" }] })}\n\ndata: [DONE]\n\n`,
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    await mkdir(join(dir, "src"), { recursive: true });
    const scoreFile = join(dir, "src", "score.ts");
    await writeFile(
      scoreFile,
      [
        "export const FACTOR = 3;",
        "",
        "export function calculateScore(x: number) {",
        "  return x * FACTOR + 1;",
        "}",
        "",
      ].join("\n"),
      "utf8",
    );
    const cfg: any = {
      scenes: { lightweight: ["fixture/light"], coding: ["fixture/light"] },
      provider: {
        fixture: {
          api: "openai-completions",
          baseURL: url,
          models: { light: { limit: { context: 128000, output: 4096 }, modalities: { input: ["text"] } } },
        },
      },
    };
    await store.put("config", cfg);
    const session = await store.newSession({ cwd: dir, scene: "coding", model: "fixture/light" });
    const tools = await Tools.create(engine, session, cfg, new AbortController().signal, () => {});
    const model = await engine.catalog.resolve(cfg, "fixture/light");

    // Polaris strictly requires absolute root
    await assert.rejects(
      () => tools.execute({ id: "p0", name: "polaris", arguments: { root: "src", task: "find calculateScore" } }, model),
      /绝对路径/,
    );

    const out = await tools.execute(
      { id: "p1", name: "polaris", arguments: { root: dir, task: "locate calculateScore implementation" } },
      model,
    );
    assert.equal(out.error, undefined);
    assert.equal(out.value.root, dir);
    assert.equal(out.value.turns, 2);
    assert.deepEqual(out.value.files, [scoreFile]);
    assert.match(out.value.content, /=== .*score\.ts/);
    assert.match(out.value.content, /3\|export function calculateScore/);
    assert.match(out.value.content, /4\|  return x \* FACTOR \+ 1;/);

    // Tools.read supports multi-range slicing directly
    const multiRead = await tools.execute(
      { id: "r1", name: "read", arguments: { path: scoreFile, ranges: [{ offset: 1, limit: 1 }, { offset: 3, limit: 2 }] } },
      model,
    );
    assert.match(multiRead.value.text, /1\|export const FACTOR = 3;/);
    assert.match(multiRead.value.text, /3\|export function calculateScore/);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await engine.close();
    await store.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("UI conversation helpers recognize polaris/grep/glob and annotate multi-call parallel batches", () => {
  assert.equal(toolKind("polaris"), "search");
  assert.equal(toolKind("grep"), "search");
  assert.equal(toolKind("glob"), "search");
  assert.match(toolCaption({ name: "polaris", arguments: { task: "find auth flow", root: "/repo" } }), /polaris · find auth flow/);

  const groups = timelineOf([
    {
      seq: 1,
      role: "assistant",
      calls: [
        { id: "c1", name: "grep", arguments: { path: "/repo", pattern: "foo" } },
        { id: "c2", name: "glob", arguments: { path: "/repo", pattern: "*.ts" } },
      ],
    },
    { seq: 2, role: "tool", callId: "c1", name: "grep", text: "{}" },
    { seq: 3, role: "tool", callId: "c2", name: "glob", text: "{}" },
    {
      seq: 4,
      role: "assistant",
      calls: [
        { id: "c3", name: "read", arguments: { path: "/repo/a.ts" } },
        { id: "c4", name: "read", arguments: { path: "/repo/b.ts" } },
      ],
    },
    { seq: 5, role: "tool", callId: "c3", name: "read", text: "a" },
    { seq: 6, role: "tool", callId: "c4", name: "read", text: "b" },
    {
      seq: 7,
      role: "assistant",
      calls: [{ id: "c5", name: "bash", arguments: { command: "git status" } }],
    },
    { seq: 8, role: "tool", callId: "c5", name: "bash", text: "clean" },
  ]);
  const proc: any = groups.find((g) => g.kind === "process");
  assert(proc);
  assert.equal(proc.items[0].batchSize, 2);
  assert.equal(proc.items[1].batchSize, 2);
  assert.equal(proc.items[0].batchId, proc.items[1].batchId);
  assert.notEqual(proc.items[0].batchId, proc.items[2].batchId, "consecutive same-size batches must keep distinct batchId");
  assert.equal(proc.items[2].batchId, proc.items[3].batchId);
  assert.equal(proc.items[4].batchSize, undefined);

  const grouped = groupToolSteps(proc.items);
  assert.equal(grouped.length, 3);
  assert.equal(grouped[0].parallel, true);
  assert.equal(grouped[0].batchSize, 2);
  assert.equal(grouped[0].items.length, 2);
  assert.equal(grouped[1].parallel, true);
  assert.equal(grouped[1].batchSize, 2);
  assert.equal(grouped[1].items.length, 2);
  assert.equal(grouped[2].parallel, false);
  assert.equal(grouped[2].items.length, 1);

  const legacyGrouped = groupToolSteps([
    { role: "tool", id: "l1", name: "read", batchSize: 2, active: true },
    { role: "tool", id: "l2", name: "read", batchSize: 2 },
    { role: "tool", id: "l3", name: "read", batchSize: 2 },
    { role: "tool", id: "l4", name: "read", batchSize: 2 },
  ]);
  assert.equal(legacyGrouped.length, 2);
  assert.equal(legacyGrouped[0].active, true);
  assert.equal(legacyGrouped[1].active, false);

  const live = processLiveLines([
    { role: "tool", name: "grep", active: true, arguments: { pattern: "foo" } },
    { role: "tool", name: "read", active: true, arguments: { path: "/repo/a.ts" } },
  ]);
  assert.match(live[0], /并发进行中 \(2 项\)/);
});
