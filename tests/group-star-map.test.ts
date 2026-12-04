import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { createServer } from "vite";
import vue from "@vitejs/plugin-vue";
import {
  buildProvinces,
  capitalNodeId,
  computeGroupRealmLayout,
  junIdOf,
} from "../web/src/group-map-engine.js";
import {
  DEFAULT_DUST_BOUNDS,
  EMPIRE_STELLARIS_PALETTES,
  SECTOR_STELLARIS_PALETTES,
  STAR_CLASSES,
  STAR_NAMES,
  STAR_SPACE_THEMES,
  buildHyperlanes,
  buildSpaceLayers,
  buildStarJunColorMap,
  buildStarRoutes,
  computeStarFitCamera,
  disposeSpaceLayers,
  fogSitePosition,
  hashStarStr,
  paintSpace,
  resolveEmpireStarPalette,
  starMetaForNode,
} from "../web/src/group-star-map-engine.js";

// =========================================================================
// 1. Unit Tests: web/src/group-star-map-engine.js
// =========================================================================

test("group-star-map-engine: deterministic star naming, spectral classes, and hash stability", () => {
  assert.equal(STAR_NAMES.length, 30, "exports 30 traditional Chinese star names");
  assert.equal(new Set(STAR_NAMES).size, 30, "all 30 star names are unique");
  assert.equal(STAR_CLASSES.length, 5, "exports 5 spectral star classes (O/A/G/K/M)");
  assert.deepEqual(
    STAR_CLASSES.map((c) => c.code),
    ["O", "A", "G", "K", "M"],
  );
  for (const sc of STAR_CLASSES) {
    assert.ok(sc.cls && sc.body.startsWith("#") && sc.glow.startsWith("#"), `valid spectral spec for ${sc.code}`);
  }

  // Deterministic hashing & metadata
  assert.equal(hashStarStr("alpha-star-42"), hashStarStr("alpha-star-42"));
  assert.equal(hashStarStr(""), hashStarStr(undefined));
  assert.ok(Number.isInteger(hashStarStr("中文星系-β")) && hashStarStr("中文星系-β") >= 0);

  const m1 = starMetaForNode("task-alpha-9");
  const m2 = starMetaForNode("task-alpha-9");
  assert.deepEqual(m1, m2, "starMetaForNode is deterministic");
  assert.ok(STAR_NAMES.includes(m1.starName));
  assert.ok(STAR_CLASSES.includes(m1.spectralClass));

  // Distribution across distinct node IDs
  const seenNames = new Set();
  const seenCodes = new Set();
  for (let i = 0; i < 60; i++) {
    const meta = starMetaForNode(`sys-node-${i}`);
    seenNames.add(meta.starName);
    seenCodes.add(meta.spectralClass.code);
  }
  assert.ok(seenNames.size >= 15, "star names distribute across catalog");
  assert.equal(seenCodes.size, 5, "all 5 spectral classes occur across sample");
});

test("group-star-map-engine: arbitrary >3 and >10 empire & sector palettes without crashes", () => {
  assert.ok(EMPIRE_STELLARIS_PALETTES.length >= 10);
  assert.ok(SECTOR_STELLARIS_PALETTES.length >= 10);

  // Neutral / uncolored empires across 15 indices (exceeding both 3 and 10)
  const borders = new Set();
  for (let i = 0; i < 15; i++) {
    const pal = resolveEmpireStarPalette({ id: `empire-${i}`, name: `星域${i}` }, i);
    for (const key of ["border", "ribbon", "text", "crest", "glow", "fillTint"] as const) {
      assert.equal(typeof pal[key], "string", `empire ${i} palette has ${key}`);
      assert.ok(pal[key].length > 0);
    }
    borders.add(pal.border);
  }
  assert.ok(borders.size >= 12, "15 empires receive distinct border hues beyond curated table");

  // Harmonizes chromatic bot hex color
  const pinkPal = resolveEmpireStarPalette({ id: "bot-pink", hex: "#ec4899" }, 0);
  assert.ok(pinkPal.border.startsWith("#") && pinkPal.fillTint.startsWith("rgba("));
  assert.notEqual(pinkPal.border, EMPIRE_STELLARIS_PALETTES[0].border, "chromatic bot hex overrides default blue");

  // Respects explicit Stellaris color object
  const explicit = resolveEmpireStarPalette({ id: "bot-custom", color: { border: "#123456", ribbon: "#234567" } }, 2);
  assert.equal(explicit.border, "#123456");
  assert.equal(explicit.ribbon, "#234567");
  assert.ok(explicit.fillTint.startsWith("rgba("));

  // Null/undefined province safety
  const fallback = resolveEmpireStarPalette(null, -1);
  assert.ok(fallback.border && fallback.ribbon && fallback.fillTint);

  // Arbitrary >10 sector/chain palettes & deduplication
  const ids = Array.from({ length: 16 }, (_, i) => `chain-${i}`);
  ids.push("chain-0", "chain-1"); // duplicates ignored
  const junMap = buildStarJunColorMap(ids);
  assert.equal(junMap.size, 16);
  const ribbons = new Set([...junMap.values()].map((p) => p.ribbon));
  assert.ok(ribbons.size >= 14, "sector palettes remain distinct beyond 10 clusters");
  for (const pal of junMap.values()) {
    assert.ok(pal.fill && pal.ribbon && pal.stroke && pal.star && pal.label);
  }
  // Accepts task-like objects and empty/null safely
  const fromTasks = buildStarJunColorMap([
    { id: "x1", chainId: "ch-x" },
    { id: "x2", chainId: "ch-x" },
    { id: "x3" },
  ]);
  assert.equal(fromTasks.size, 2);
  assert.ok(fromTasks.has("ch-x") && fromTasks.has(junIdOf({ id: "x3" })));
  assert.equal(buildStarJunColorMap(null as any).size, 0);
});

test("group-star-map-engine: space canvas layers are strictly dark-only, DPR-capped, and cleanly disposed", () => {
  assert.deepEqual(Object.keys(STAR_SPACE_THEMES), ["deep"], "STAR_SPACE_THEMES exposes only the dark deep-space theme");
  assert.equal(STAR_SPACE_THEMES.deep.bgVoid, "#03060c");
  assert.equal((STAR_SPACE_THEMES as Record<string, unknown>).twilight, undefined, "no twilight/light variant exists");
  assert.ok(DEFAULT_DUST_BOUNDS.w > 0 && DEFAULT_DUST_BOUNDS.h > 0);

  // Safe in Node without document
  assert.equal(buildSpaceLayers(), null, "returns null cleanly when document is absent");
  assert.equal(paintSpace(null, { x: 0, y: 0, scale: 1 }, null), false);
  disposeSpaceLayers(null);

  // Mock 2D canvas verification
  const makeMockCanvas = () => {
    const ops: string[] = [];
    const fillRectStyles: unknown[] = [];
    const ctx = {
      globalAlpha: 1,
      fillStyle: "" as unknown,
      scale: () => ops.push("scale"),
      translate: () => ops.push("translate"),
      beginPath: () => {},
      arc: () => {},
      fill: () => ops.push("fill"),
      fillRect: () => {
        ops.push("fillRect");
        fillRectStyles.push(ctx.fillStyle);
      },
      drawImage: () => ops.push("drawImage"),
      save: () => ops.push("save"),
      restore: () => ops.push("restore"),
      setTransform: (...args: number[]) => ops.push(`setTransform:${args.join(",")}`),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    };
    return {
      width: 0,
      height: 0,
      clientWidth: 0,
      clientHeight: 0,
      ops,
      fillRectStyles,
      getContext: (kind: string) => (kind === "2d" ? ctx : null),
    };
  };

  // Even if caller passes an unknown/light theme key, buildSpaceLayers locks to dark deep theme
  const layers = buildSpaceLayers({ createCanvas: makeMockCanvas, dustCount: 120, theme: "twilight" });
  assert.ok(layers, "builds space layers when canvas factory is provided");
  assert.equal(layers.theme, STAR_SPACE_THEMES.deep, "layers always lock to dark deep theme");
  assert.equal(layers.starLayers.length, 2);
  assert.equal(layers.starLayers[0].f, 0.16);
  assert.equal(layers.starLayers[1].f, 0.4);
  assert.ok(layers.dustLayer.width >= 256 && layers.dustLayer.height >= 256);

  const target = makeMockCanvas();
  // Zero viewport is safe no-op
  assert.equal(paintSpace(target, { x: 100, y: 100, scale: 1 }, layers, { width: 0, height: 0 }), false);
  // DPR > 1.5 is capped to 1.5 and paintSpace stays dark (#03060c) regardless of theme arg
  const painted = paintSpace(target, { x: 400, y: 300, scale: 0.9 }, layers, {
    width: 800,
    height: 600,
    dpr: 3,
    theme: "light",
  });
  assert.equal(painted, true);
  assert.equal(target.width, 1200, "DPR capped at 1.5 (800 * 1.5 = 1200)");
  assert.equal(target.height, 900, "DPR capped at 1.5 (600 * 1.5 = 900)");
  assert.equal(target.fillRectStyles[0], "#03060c", "paintSpace always paints dark #03060c void");
  assert.ok(target.ops.some((op) => op.startsWith("setTransform:1.5,0,0,1.5")));
  assert.ok(target.ops.includes("drawImage"), "draws dust and tiled star layers");

  disposeSpaceLayers(layers);
  assert.equal(layers.dustLayer, null);
  assert.equal(layers.starLayers.length, 0);
});

test("group-star-map-engine: hyperlanes deduplication, task-chain + cross-bot wormhole routes, fit-camera, zero hardcoded c1/ops", () => {
  // Completely custom IDs (NO "c1", NO "ops") across 5 empires
  const provinces = buildProvinces(
    [
      { id: "emp-alpha", name: "星海研发", tasks: [] },
      { id: "emp-beta", name: "星轨质检", tasks: [] },
      { id: "emp-gamma", name: "深空部署", tasks: [] },
      { id: "emp-delta", name: "星图文档", tasks: [] },
      { id: "emp-epsilon", name: "遥测哨兵", tasks: [] },
    ],
    [
      { id: "emp-alpha", name: "星海研发", mine: true, avatar: "pixel:coder:blue" },
      { id: "emp-beta", name: "星轨质检", mine: false, avatar: "pixel:doctor:green" },
      { id: "emp-gamma", name: "深空部署", mine: false, avatar: "pixel:wizard:purple" },
      { id: "emp-delta", name: "星图文档", mine: false, avatar: "pixel:knight:amber" },
      { id: "emp-epsilon", name: "遥测哨兵", mine: false, avatar: "pixel:cat:pink" },
    ],
    ["emp-alpha"],
  );
  const tasks = [
    { id: "s-101", provinceId: "emp-alpha", status: "done", createdAt: 100, chainId: "ch-omega", chainSeq: 1 },
    { id: "s-102", provinceId: "emp-alpha", status: "running", createdAt: 200, chainId: "ch-omega", chainSeq: 2, parentId: "s-101", edgeKind: "follow_up" },
    { id: "s-103", provinceId: "emp-alpha", status: "waiting", createdAt: 300, chainId: "ch-omega", chainSeq: 3, parentId: "s-102", edgeKind: "retry" },
    { id: "s-201", provinceId: "emp-beta", status: "running", createdAt: 400, requester: { kind: "employee", id: "emp-alpha", name: "星海研发" } },
    { id: "s-301", provinceId: "emp-gamma", status: "approval", createdAt: 500, requester: { kind: "employee", id: "emp-beta", name: "星轨质检" } },
    { id: "s-401", provinceId: "emp-delta", status: "queued", createdAt: 600 },
  ];

  const layout = computeGroupRealmLayout({ provinces, tasks });

  // Hyperlanes
  const lanes = buildHyperlanes(layout.coords, layout.fogShapes);
  assert.ok(lanes.length > 0, "builds hyperlanes from real Voronoi layout");
  const laneIds = new Set(lanes.map((l) => l.id));
  assert.equal(laneIds.size, lanes.length, "hyperlanes are strictly deduplicated");
  for (const lane of lanes) {
    assert.notEqual(lane.fromKey, lane.toKey, "no self-loop hyperlanes");
    assert.ok(Number.isFinite(lane.x1) && Number.isFinite(lane.y1) && Number.isFinite(lane.x2) && Number.isFinite(lane.y2));
  }
  assert.ok(lanes.some((l) => !l.fog), "contains occupied star-to-star hyperlanes");
  assert.ok(lanes.some((l) => l.fog), "contains frontier ring1 fog hyperlanes");

  // Distance fallback when edge metadata is absent
  const synthetic = [
    { id: "n1", key: "0,0", cx: 0, cy: 0, provinceId: "p1" },
    { id: "n2", key: "1,0", cx: 140, cy: 10, provinceId: "p1" },
    { id: "n3", key: "2,0", cx: 280, cy: 0, provinceId: "p2" },
  ];
  const fallbackLanes = buildHyperlanes(synthetic, [{ key: "0,1", x: 10, y: 150, fade: false }, { key: "0,2", x: 10, y: 300, fade: true }]);
  assert.ok(fallbackLanes.length >= 2, "distance fallback connects nearby stars");
  assert.ok(fallbackLanes.every((l) => l.toKey !== "0,2" && l.fromKey !== "0,2"), "ring2 fade fog is excluded");

  // Empty safety
  assert.deepEqual(buildHyperlanes([], []), []);
  assert.deepEqual(buildHyperlanes(new Map(), []), []);
  assert.equal(fogSitePosition(null), null);

  // Star routes: intra-empire chains + cross-bot wormholes (deduplicated with layout.relays)
  const routes = buildStarRoutes(layout.coords, provinces, { tasks, relays: layout.relays });
  const chainRoutes = routes.filter((r) => !r.isRelay);
  const wormholes = routes.filter((r) => r.isRelay);
  assert.equal(chainRoutes.length, 2, "2 intra-empire chain routes (s-101->s-102, s-102->s-103)");
  assert.equal(wormholes.length, 2, "2 cross-bot delegation wormholes (deduplicated with layout.relays)");
  assert.ok(chainRoutes.every((r) => r.d.startsWith("M ") && r.d.includes(" Q ") && Number.isFinite(r.mx) && Number.isFinite(r.my)));
  const retryRoute = chainRoutes.find((r) => r.toId === "s-103");
  assert.ok(retryRoute && retryRoute.kind === "retry" && retryRoute.active === true && retryRoute.chainId === "ch-omega");
  const wormholeAlphaToBeta = wormholes.find((r) => r.toId === "s-201");
  assert.ok(wormholeAlphaToBeta && wormholeAlphaToBeta.fromId === capitalNodeId("emp-alpha") && wormholeAlphaToBeta.kind === "relay");
  assert.deepEqual(buildStarRoutes([], []), []);

  // Fit-camera calculation
  assert.deepEqual(computeStarFitCamera([], 0, 0), { x: 0, y: 0, scale: 1 });
  assert.deepEqual(computeStarFitCamera([], 960, 720), { x: 480, y: 360, scale: 1 });
  const cam = computeStarFitCamera(layout.coords, 960, 720, { top: 64, right: 64, bottom: 68, left: 48 });
  assert.ok(Number.isFinite(cam.x) && Number.isFinite(cam.y) && cam.scale >= 0.42 && cam.scale <= 1.08);
  // Every star centroid projects inside the viewport after fitCamera
  for (const pos of layout.coords.values()) {
    const sx = pos.cx * cam.scale + cam.x;
    const sy = pos.cy * cam.scale + cam.y;
    assert.ok(sx >= 0 && sx <= 960 && sy >= 0 && sy <= 720, `star (${sx.toFixed(1)}, ${sy.toFixed(1)}) fits in viewport`);
  }
});

// =========================================================================
// 2. Static & Contract Tests: GroupStarMap.vue & Shell Integration
// =========================================================================

test("GroupStarMap & shell integration static contracts: Vapor SFC, star-* defs, dark-only, zero prototype chrome, zero html mutations", async () => {
  const starMap = await readFile("web/src/GroupStarMap.vue", "utf8");
  const starEngine = await readFile("web/src/group-star-map-engine.js", "utf8");
  const groupChat = await readFile("web/src/GroupChat.vue", "utf8");
  const groupWork = await readFile("web/src/GroupWork.vue", "utf8");
  const icon = await readFile("web/src/Icon.vue", "utf8");

  // Vapor Mode
  assert.match(starMap, /^<script setup vapor>/m, "GroupStarMap.vue must use <script setup vapor>");
  assert.match(icon, /sparkles:\s*"M/, "Icon.vue exposes sparkles icon");

  // Strictly dark-only: zero twilight / light theme variants or global theme branching
  for (const [label, src] of [
    ["GroupStarMap.vue", starMap],
    ["group-star-map-engine.js", starEngine],
  ] as const) {
    assert.doesNotMatch(src, /\btwilight\b/i, `${label} must not contain twilight variant`);
    assert.doesNotMatch(src, /ink-light/, `${label} must not branch on ink-light`);
    assert.doesNotMatch(src, /data-map-mode\s*=\s*["']light["']/, `${label} must not style/set light map mode`);
  }
  assert.ok(!starMap.includes('./theme.js'), "GroupStarMap.vue does not subscribe to global theme toggle");
  assert.ok(starMap.includes('data-map-mode="dark"'), "GroupStarMap.vue locks data-map-mode='dark'");
  assert.ok(starMap.includes("color-scheme: dark;"), "GroupStarMap.vue isolates dark color-scheme");

  // Namespaced SVG defs (star-*) and root id
  for (const id of [
    "star-neon",
    "star-tacGrid",
    "star-glow-",
    "star-glow-cap-",
    "star-clip-zhou-",
    "star-clip-jun-",
    "star-arr-main",
    "star-arr-retry",
    "star-arr-relay",
    "starWorldRoot",
  ]) {
    assert.ok(starMap.includes(id), `GroupStarMap.vue namespaces SVG id ${id}`);
  }
  assert.ok(!starMap.includes('id: "worldRoot"'), "does not collide with GroupTerritoryMap #worldRoot");

  // Strip HTML/CSS comments before checking for forbidden prototype chrome markup/styles
  const starMapNoComments = starMap
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "");

  // Excludes prototype topbar, command-dock, and city-modal
  for (const forbidden of [
    "VEGA 银河指挥台",
    "派遣舰队",
    "外环拓荒",
    "殖民演示",
    "重新扫描",
    "重绘星图",
    "星云配色",
    "command-dock",
    "commandForm",
    "city-modal",
    'class="topbar"',
  ]) {
    assert.ok(!starMapNoComments.includes(forbidden), `GroupStarMap.vue excludes prototype artifact "${forbidden}"`);
  }

  // Zero document.documentElement mutations & zero global html/body rules
  assert.ok(!starMap.includes("document.documentElement"), "GroupStarMap.vue never mutates document.documentElement");
  assert.match(starMap, /<style scoped>/, "GroupStarMap.vue uses scoped styles");
  assert.doesNotMatch(starMap, /(?:^|\n)\s*(?:html|body|\*)\s*\{/, "no unscoped global html/body/* selectors");

  // Shell wiring in GroupChat.vue & GroupWork.vue
  assert.match(
    groupChat,
    /@click="toggleWork"><Icon name="globe" :size="15" \/><span class="hide-mobile">疆域图<\/span><\/button>\s*<button[^>]*@click="toggleStarMap"><Icon name="sparkles" :size="15" \/><span class="hide-mobile">星空图<\/span><\/button>/,
    "星空图 button sits directly beside 疆域图 in GroupChat header",
  );
  assert.match(groupChat, /:map-kind="workMode"/, "GroupChat passes :map-kind to GroupWork");
  assert.match(groupWork, /defineVaporAsyncComponent\(\(\) => import\("\.\/GroupStarMap\.vue"\)\)/, "GroupWork lazy-loads GroupStarMap in Vapor mode");
  assert.match(groupWork, /<GroupStarMap/, "GroupWork mounts GroupStarMap");
  assert.match(groupWork, /:title="mapKind === 'star' \? '返回星空图' : '返回疆域图'"/, "TaskDetail back button reflects active map kind");
});

// =========================================================================
// 3. Headless Chrome Browser E2E + Verification Screenshots
// =========================================================================

const execFileAsync = promisify(execFile);

test(
  "GroupChat star map browser E2E: switching, canvas+SVG, pan/zoom/grid/tooltip/filter/chain/detail/bot-filter/fullscreen/live-update/themes",
  { skip: process.env.VEGA_TEST_CHROME !== "1", timeout: 180000 },
  async () => {
    const root = process.cwd();
    const temp = join(root, ".tmp");
    const shotDir = process.env.VEGA_STAR_MAP_SCREENSHOT_DIR || temp;
    await mkdir(temp, { recursive: true });
    await mkdir(shotDir, { recursive: true });
    const dir = await mkdtemp(join(temp, "group-star-map-e2e-"));
    const server = await createServer({
      configFile: false,
      root,
      plugins: [vue()],
      server: { host: "127.0.0.1", port: 0, watch: null },
      logLevel: "error",
    });

    try {
      await writeFile(
        join(dir, "index.html"),
        '<!doctype html><html lang="zh-CN" data-theme="ink-dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%}#app{display:flex;height:100vh;min-width:0}#result{display:none}</style><div id="app"></div><pre id="result">pending</pre><script type="module" src="./fixture.js"></script></html>',
      );

      await writeFile(
        join(dir, "fixture.js"),
        `
        import { createApp, h, nextTick, reactive, vaporInteropPlugin } from 'vue';
        import GroupChat from '/web/src/GroupChat.vue';
        import { setTheme } from '/web/src/theme.js';
        import '/web/src/style.css';

        const pageErrors = [];
        const consoleErrors = [];
        window.addEventListener('error', (e) => pageErrors.push(e.message || String(e.error || e)));
        window.addEventListener('unhandledrejection', (e) => pageErrors.push(String(e.reason || e)));
        const origConsoleError = console.error.bind(console);
        console.error = (...args) => {
          consoleErrors.push(args.map((a) => (a instanceof Error ? a.message : String(a))).join(' '));
          origConsoleError(...args);
        };

        const check = (ok, msg) => { if (!ok) throw Error(msg); };
        const flush = async (n = 10) => {
          for (let i = 0; i < n; i++) await nextTick();
          await new Promise((r) => setTimeout(r, 80));
        };
        const waitFor = async (pred, tries = 40, stepMs = 80) => {
          for (let i = 0; i < tries; i++) {
            const v = pred();
            if (v) return v;
            await nextTick();
            await new Promise((r) => setTimeout(r, stepMs));
          }
          return pred();
        };
        const inputVal = (el, value) => {
          el.value = value;
          el.dispatchEvent(new Event('input', { bubbles: true }));
        };
        const parseTransform = (el) => {
          const raw = el?.getAttribute('transform') || '';
          const m = /translate\\(([-\\d.]+),\\s*([-\\d.]+)\\)\\s*scale\\(([-\\d.]+)\\)/.exec(raw);
          return m ? { x: parseFloat(m[1]), y: parseFloat(m[2]), scale: parseFloat(m[3]) } : null;
        };
        const settleReveal = async () => {
          for (let i = 0; i < 35; i++) {
            const root = document.querySelector('#starWorldRoot');
            if (root && !root.classList.contains('reveal')) break;
            for (const anim of document.getAnimations?.() || []) {
              if (anim.effect?.getTiming?.().iterations === 1) {
                try { anim.finish(); } catch {}
              }
            }
            await new Promise((r) => setTimeout(r, 70));
          }
          await flush(4);
        };
        const assertNoDuplicateSvgIds = (stageLabel) => {
          const seen = new Map();
          const dups = [];
          for (const el of document.querySelectorAll('svg [id]')) {
            const id = el.getAttribute('id');
            if (!id) continue;
            seen.set(id, (seen.get(id) || 0) + 1);
            if (seen.get(id) === 2) dups.push(id);
          }
          check(dups.length === 0, stageLabel + ': duplicate SVG IDs found: ' + dups.join(', '));
        };

        const mode = new URLSearchParams(location.search).get('mode') || 'verify';
        setTheme(mode === 'screenshot-light' ? 'ink-light' : 'ink-dark');

        const state = reactive({ selectedTask: null, revision: 0, user: { id: 'u1', role: 'operator' } });
        const group = {
          id: 'g-star',
          name: '深空联合研发群',
          bulletin: '研发负责编码，质检负责回归，发布负责上线，文档负责规范。',
          users: [{ id: 'u1', name: 'youbin' }],
          employees: [
            { id: 'bot-dev', name: '星海研发', mine: true, avatar: 'pixel:coder:blue' },
            { id: 'bot-qa', name: '星轨质检', mine: false, ownerName: 'chen', avatar: 'pixel:doctor:green' },
            { id: 'bot-rel', name: '深空部署', mine: false, ownerName: 'lin', avatar: 'pixel:wizard:purple' },
            { id: 'bot-doc', name: '星图文档', mine: false, ownerName: 'wu', avatar: 'pixel:knight:amber' },
          ],
          running: ['bot-dev'],
        };
        const membersData = [
          {
            id: 'bot-dev', name: '星海研发', mine: true, tasks: [
              { id: 'dev-1', text: '星图着色器与坐标底座', chainTitle: '星空图核心引擎改造', status: 'done', createdAt: 100, chainId: 'ch-star', chainSeq: 1, requester: { kind: 'user', id: 'u1', name: 'youbin' }, canControl: true },
              { id: 'dev-2', text: '超空间航道碰撞优化', chainTitle: '星空图核心引擎改造', status: 'waiting', waiting: '请确认星系命名规则与缩放阈值', createdAt: 200, chainId: 'ch-star', chainSeq: 2, parentId: 'dev-1', edgeKind: 'follow_up', requester: { kind: 'user', id: 'u1', name: 'youbin' }, canControl: true },
              { id: 'dev-3', text: '跃迁舰队动画节流', chainTitle: '星空图核心引擎改造', status: 'running', createdAt: 300, chainId: 'ch-star', chainSeq: 3, parentId: 'dev-2', edgeKind: 'fork', plan: [{ text: '抽离航道层', status: 'completed' }, { text: '接入节流控制', status: 'in_progress' }], requester: { kind: 'user', id: 'u1', name: 'youbin' }, canControl: true },
              { id: 'dev-4', text: '旧版星云脚本（已封存）', status: 'sealed', createdAt: 350, requester: { kind: 'user', id: 'u1', name: 'youbin' }, canControl: true },
              { id: 'dev-5', text: '临时压测轨道（已停止）', status: 'stopped', createdAt: 360, requester: { kind: 'user', id: 'u1', name: 'youbin' }, canControl: true },
            ],
          },
          {
            id: 'bot-qa', name: '星轨质检', mine: false, tasks: [
              { id: 'qa-1', text: '星图交互全量回归', status: 'done', createdAt: 400, requester: { kind: 'employee', id: 'bot-dev', name: '星海研发' }, canControl: false },
              { id: 'qa-2', text: '暗黑主题对比度巡检', status: 'failed', error: '部分边界对比度不足', createdAt: 450, parentId: 'qa-1', chainId: 'ch-qa', chainSeq: 2, edgeKind: 'retry', requester: { kind: 'user', id: 'u1', name: 'youbin' }, canControl: true },
              { id: 'qa-3', text: '双指捏合手势验收', status: 'running', createdAt: 470, requester: { kind: 'user', id: 'u1', name: 'youbin' }, canControl: true },
            ],
          },
          {
            id: 'bot-rel', name: '深空部署', mine: false, tasks: [
              { id: 'rel-1', text: '灰度集群审批合入', status: 'approval', approval: '批准合入 release/star-map？', createdAt: 500, requester: { kind: 'employee', id: 'bot-qa', name: '星轨质检' }, canControl: true },
              { id: 'rel-2', text: '废弃旧镜像清理', status: 'cancelled', createdAt: 550, requester: { kind: 'user', id: 'u1', name: 'youbin' }, canControl: true },
            ],
          },
          {
            id: 'bot-doc', name: '星图文档', mine: false, tasks: [
              { id: 'doc-1', text: '补充星图操作指南', status: 'queued', createdAt: 580, requester: { kind: 'employee', id: 'bot-dev', name: '星海研发' }, canControl: true },
            ],
          },
        ];

        const allMessages = [
          { seq: 1, role: 'user', text: '各位同步一下星空图进度', author: { kind: 'user', id: 'u1', name: 'youbin' } },
          { seq: 2, role: 'user', text: '@星海研发 开始推进星空图核心引擎改造', author: { kind: 'user', id: 'u1', name: 'youbin' }, topicTaskId: 'dev-2' },
          { seq: 3, role: 'assistant', text: '收到，超空间航道碰撞优化需要确认阈值', author: { kind: 'employee', id: 'bot-dev', name: '星海研发' }, topicTaskId: 'dev-2', tasks: [{ id: 'dev-2', title: '超空间航道碰撞优化', status: 'waiting' }] },
          { seq: 4, role: 'assistant', text: '星轨质检环境已准备完毕', author: { kind: 'employee', id: 'bot-qa', name: '星轨质检' } },
        ];
        const sentPayloads = [];

        const api = async (path, method = 'GET', body) => {
          if (path.includes('/messages?')) {
            const q = new URLSearchParams(path.split('?')[1]);
            const topicTaskId = q.get('topicTaskId');
            const employeeId = q.get('employeeId');
            const scoped = topicTaskId
              ? allMessages.filter((m) => m.topicTaskId === topicTaskId)
              : employeeId
                ? allMessages.filter((m) => m.author?.id === employeeId || (m.text || '').includes('@星海研发'))
                : allMessages;
            return {
              group,
              messages: scoped,
              hasMore: false,
              lastSeq: scoped.at(-1)?.seq || 0,
              taskStatus: { 'dev-2': 'waiting' },
              taskMeta: { 'dev-2': { id: 'dev-2', title: '超空间航道碰撞优化', status: 'waiting', employeeId: 'bot-dev' } },
            };
          }
          if (path.endsWith('/messages') && method === 'POST') {
            sentPayloads.push(body);
            allMessages.push({ seq: allMessages.length + 1, role: 'user', text: body.text, topicTaskId: body.topicTaskId, author: { kind: 'user', id: 'u1', name: 'youbin' } });
            return {};
          }
          if (path.endsWith('/read')) return {};
          if (path.startsWith('/groups/g-star/tasks?')) {
            return { members: membersData.map((m) => ({ ...m, tasks: [...m.tasks] })) };
          }
          if (path.startsWith('/groups/g-star/tasks/')) {
            const taskId = path.split('/').at(-1);
            if (method === 'POST' && body?.action === 'rename_chain') {
              const target = membersData.flatMap((m) => m.tasks).find((t) => t.id === taskId);
              if (target?.chainId) {
                for (const m of membersData) for (const t of m.tasks) if (t.chainId === target.chainId) t.chainTitle = body.chainTitle;
              } else if (target) {
                target.chainTitle = body.chainTitle;
              }
              return { ok: true, chainTitle: body.chainTitle };
            }
            const found = membersData.flatMap((m) => m.tasks).find((t) => t.id === taskId);
            return found || { id: taskId, text: '未知任务', status: 'done', canControl: true };
          }
          return {};
        };

        const app = createApp({
          render: () => h(GroupChat, {
            api,
            user: state.user,
            groupId: 'g-star',
            myEmployees: [],
            revision: state.revision,
            selectedTask: state.selectedTask,
            onTaskChange: (t) => { state.selectedTask = t; },
          }),
        }).use(vaporInteropPlugin);

        try {
          app.mount('#app');
          await waitFor(() => document.querySelector('.world-svg') && document.querySelector('.realm-stage'));
          await flush(6);

          // 1. Default mount renders 疆域图 without regression; 星空图 button sits right next to it
          const headerButtons = [...document.querySelectorAll('.page-header .actions button')];
          const territoryBtn = headerButtons.find((b) => b.textContent.includes('疆域图'));
          const starBtn = headerButtons.find((b) => b.textContent.includes('星空图'));
          check(!!territoryBtn && !!starBtn, 'both 疆域图 and 星空图 buttons render in header');
          check(territoryBtn.nextElementSibling === starBtn, '星空图 button sits immediately next to 疆域图');
          check(territoryBtn.classList.contains('active') && territoryBtn.getAttribute('aria-expanded') === 'true', '疆域图 is active by default');
          check(!starBtn.classList.contains('active') && starBtn.getAttribute('aria-expanded') === 'false', '星空图 is inactive by default');
          check(!!document.querySelector('.world-svg') && !!document.querySelector('.realm-stage'), '疆域图 renders cleanly on default mount');
          check(!document.querySelector('.star-stage'), 'GroupStarMap is lazy-mounted only after first switch');

          // Finish territory jigsaw entrance before switching / screenshot
          for (let i = 0; i < 30 && document.querySelector('.jigsaw-entrance-canvas'); i++) {
            await new Promise((r) => setTimeout(r, 40));
          }
          await flush(4);
          if (mode === 'screenshot-switch') {
            // Capture territory -> click star map -> capture crisp switched state
            starBtn.click();
            await waitFor(() => document.querySelector('.star-stage svg.star-world-svg .star-hit'));
            await settleReveal();
            check(starBtn.classList.contains('active') && !!document.querySelector('.star-stage'), 'switched cleanly for switch screenshot');
            document.querySelector('#result').textContent = 'ok';
            throw '__STOP__';
          }

          // 2. Click 星空图 -> switches cleanly, renders canvas + 9-layer SVG, zero prototype chrome, zero html mutation
          starBtn.click();
          await waitFor(() => document.querySelector('.star-stage svg.star-world-svg .star-hit'));
          await settleReveal();

          check(starBtn.classList.contains('active') && starBtn.getAttribute('aria-expanded') === 'true', '星空图 button highlights active');
          check(!territoryBtn.classList.contains('active') && territoryBtn.getAttribute('aria-expanded') === 'false', '疆域图 button becomes inactive');

          const starStage = document.querySelector('.star-stage');
          const territoryPane = document.querySelector('.realm-stage')?.closest('.map-pane');
          const starPane = starStage?.closest('.map-pane');
          check(!!starStage && getComputedStyle(starPane).display !== 'none', 'GroupStarMap is visible');
          check(!!territoryPane && getComputedStyle(territoryPane).display === 'none', 'GroupTerritoryMap is hidden via v-show');

          const canvas = starStage.querySelector('canvas.star-space-canvas');
          const starSvg = starStage.querySelector('svg.star-world-svg');
          check(!!canvas && canvas.width > 0 && canvas.height > 0, 'deep-space canvas has non-zero dimensions: ' + canvas?.width + 'x' + canvas?.height);
          const ctx2d = canvas.getContext('2d');
          const sample = ctx2d.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data;
          check(sample[3] > 0, 'deep-space canvas is actively painted (alpha=' + sample[3] + ')');

          check(!!starSvg && starSvg.querySelectorAll('.capital-star-hit').length === 4, 'all 4 bot capitals render on star map');
          check(starSvg.querySelectorAll('.star-hit').length === 11, 'all 11 task star systems render on star map');
          check(starSvg.querySelectorAll('.star-cell').length === 15, 'all 15 territory cells render (4 capitals + 11 tasks)');
          check(starSvg.querySelectorAll('.empire-ribbon').length === 4, 'all 4 empire glow ribbons render');
          check(starSvg.querySelectorAll('.star-lane').length >= 10, 'hyperlanes render');
          check(starSvg.querySelectorAll('.star-route').length >= 5, 'task-chain + wormhole routes render');
          check(starSvg.querySelectorAll('.star-route.relay').length >= 3, 'all 3 cross-bot wormhole relays render');
          check(starSvg.querySelectorAll('.empire-watermark').length === 4, 'all 4 empire watermarks render');

          // ZERO prototype topbar / command-dock / city-modal
          const stageText = starStage.textContent || '';
          check(!starStage.querySelector('.topbar, .command-dock, #commandForm, .city-modal'), 'zero prototype chrome elements inside star stage');
          check(!document.querySelector('.command-dock, #commandForm, .city-modal'), 'zero prototype dock/modal anywhere in document');
          check(!stageText.includes('VEGA 银河指挥台') && !stageText.includes('派遣舰队') && !stageText.includes('外环拓荒') && !stageText.includes('殖民演示'), 'zero prototype command labels');

          // ZERO document.documentElement mutations
          check(document.documentElement.getAttribute('data-mode') === null, 'html data-mode untouched');
          check(document.documentElement.getAttribute('data-grid') === null, 'html data-grid untouched');
          check(document.documentElement.getAttribute('data-hidden') === null, 'html data-hidden untouched');
          check(document.documentElement.getAttribute('data-speed') === null, 'html data-speed untouched');

          // ZERO duplicate SVG IDs with both maps in DOM
          assertNoDuplicateSvgIds('after switching to star map');

          if (mode === 'screenshot-dark') {
            check(document.documentElement.dataset.theme === 'ink-dark', 'global theme is ink-dark');
            check(starStage.getAttribute('data-map-mode') === 'dark', 'star map locked to dark');
            check(getComputedStyle(starStage).backgroundColor === 'rgb(3, 6, 12)', 'dark void bg in ink-dark');
            document.querySelector('#result').textContent = 'ok';
            throw '__STOP__';
          }
          if (mode === 'screenshot-light') {
            check(document.documentElement.dataset.theme === 'ink-light', 'global shell theme is ink-light');
            check(starStage.getAttribute('data-map-mode') === 'dark', 'star map stays dark-only under ink-light');
            check(getComputedStyle(starStage).backgroundColor === 'rgb(3, 6, 12)', 'star map void remains dark rgb(3, 6, 12) under ink-light: ' + getComputedStyle(starStage).backgroundColor);
            document.querySelector('#result').textContent = 'ok';
            throw '__STOP__';
          }

          // 3. Panning starting directly on a territory cell (.star-cell)
          const worldRoot = starSvg.querySelector('#starWorldRoot');
          const beforePan = parseTransform(worldRoot);
          check(!!beforePan, 'starWorldRoot has valid initial transform');
          const anyCell = starSvg.querySelector('.star-cell[data-hit-kind="task-cell"]');
          check(!!anyCell, 'task territory cell exists');
          const cellRect = anyCell.getBoundingClientRect();
          const startX = cellRect.left + cellRect.width / 2;
          const startY = cellRect.top + cellRect.height / 2;
          anyCell.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1, pointerType: 'mouse', clientX: startX, clientY: startY }));
          window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, pointerType: 'mouse', clientX: startX + 110, clientY: startY + 65 }));
          window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 1, pointerType: 'mouse', clientX: startX + 110, clientY: startY + 65 }));
          await flush(4);
          const afterPan = parseTransform(worldRoot);
          check(Math.abs((afterPan.x - beforePan.x) - 110) <= 2 && Math.abs((afterPan.y - beforePan.y) - 65) <= 2, 'dragging on a territory cell pans smoothly: ' + JSON.stringify({ beforePan, afterPan }));
          check(!document.querySelector('.task-detail'), 'dragging does not accidentally trigger star click');

          // 4. Zooming (+, -, wheel, 1:1 fit)
          const zoomInBtn = starStage.querySelector('.star-zoom-box button[title="放大"]');
          const zoomOutBtn = starStage.querySelector('.star-zoom-box button[title="缩小"]');
          const fitBtn = starStage.querySelector('.star-zoom-box button[title="重置视角"]');
          const s0 = parseTransform(worldRoot).scale;
          zoomInBtn.click();
          await flush(2);
          const s1 = parseTransform(worldRoot).scale;
          check(s1 > s0 * 1.1, 'zoom + increases scale: ' + s0 + ' -> ' + s1);
          zoomOutBtn.click();
          await flush(2);
          const s2 = parseTransform(worldRoot).scale;
          check(s2 < s1, 'zoom - decreases scale: ' + s1 + ' -> ' + s2);
          const vp = starStage.querySelector('.star-viewport');
          const vpRect = vp.getBoundingClientRect();
          vp.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -120, clientX: vpRect.left + vpRect.width / 2, clientY: vpRect.top + vpRect.height / 2 }));
          await flush(2);
          const s3 = parseTransform(worldRoot).scale;
          check(s3 > s2, 'wheel up zooms in around cursor: ' + s2 + ' -> ' + s3);
          fitBtn.click();
          await flush(4);
          const afterFit = parseTransform(worldRoot);
          check(Math.abs(afterFit.x - beforePan.x) <= 2 && Math.abs(afterFit.y - beforePan.y) <= 2, '1:1 resets camera back to fitted view');

          // 5. Tactical grid toggle
          const tacGrid = starSvg.querySelector('.tac-grid');
          const gridBtn = starStage.querySelector('.grid-toggle-btn');
          check(!starStage.hasAttribute('data-grid') && getComputedStyle(tacGrid).display === 'none', 'tactical grid hidden by default');
          gridBtn.click();
          await flush(2);
          check(starStage.hasAttribute('data-grid') && getComputedStyle(tacGrid).display !== 'none', 'tactical grid toggles visible');
          gridBtn.click();
          await flush(2);
          check(!starStage.hasAttribute('data-grid') && getComputedStyle(tacGrid).display === 'none', 'tactical grid toggles off cleanly');

          // 6. Hover tooltip positioning relative to .star-stage (container-relative fix)
          const dev2Star = starSvg.querySelector('[data-map-task-id="dev-2"]');
          const stageRect = starStage.getBoundingClientRect();
          const hoverClientX = stageRect.left + Math.min(stageRect.width * 0.6, 420);
          const hoverClientY = stageRect.top + Math.min(stageRect.height * 0.5, 360);
          dev2Star.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, clientX: hoverClientX, clientY: hoverClientY }));
          await flush(3);
          const tt = starStage.querySelector('.star-intel-tooltip');
          check(tt.classList.contains('show'), 'hovering star displays intel tooltip');
          check(tt.textContent.includes('超空间航道碰撞优化'), 'tooltip renders task title');
          const ttRect = tt.getBoundingClientRect();
          check(
            ttRect.left >= stageRect.left && ttRect.right <= stageRect.right + 2 && ttRect.top >= stageRect.top && ttRect.bottom <= stageRect.bottom + 2,
            'tooltip stays strictly inside container bounds: tt=' + JSON.stringify(ttRect) + ' stage=' + JSON.stringify(stageRect),
          );
          starSvg.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
          await flush(2);
          check(!tt.classList.contains('show'), 'mouseleave hides tooltip');

          // 7. Status filtering
          const filterTabs = [...starStage.querySelectorAll('.star-filter-btn')];
          const runningTab = filterTabs.find((b) => b.textContent.includes('进行中'));
          const allTab = filterTabs.find((b) => b.textContent.includes('全星域'));
          runningTab.click();
          await flush(3);
          check(!starSvg.querySelector('[data-map-task-id="dev-3"]').classList.contains('dimmed'), 'running star stays bright under 进行中 filter');
          check(starSvg.querySelector('[data-map-task-id="dev-1"]').classList.contains('dimmed'), 'done star dims under 进行中 filter');
          allTab.click();
          await flush(3);
          check(!starSvg.querySelector('[data-map-task-id="dev-1"]').classList.contains('dimmed'), '全星域 filter restores all stars');

          // 8. Focus a chain + inline renameChain + exit chain focus
          await new Promise((r) => setTimeout(r, 180)); // past drag click suppression window
          const chainLabel = starSvg.querySelector('[data-map-chain-id="ch-star"]');
          check(!!chainLabel && chainLabel.textContent.includes('星空图核心引擎改造'), 'multi-task sector chain label renders unified chainTitle');
          chainLabel.dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await flush(4);
          const routeBanner = starStage.querySelector('.star-route-banner');
          check(!!routeBanner && routeBanner.textContent.includes('星空图核心引擎改造'), 'clicking chain focuses route banner');
          check(!starSvg.querySelector('[data-map-task-id="dev-2"]').classList.contains('dimmed'), 'focused chain star remains highlighted');
          check(starSvg.querySelector('[data-map-task-id="doc-1"]').classList.contains('dimmed'), 'non-chain star dims during chain focus');

          // Rename chain via banner button
          routeBanner.querySelector('.star-route-rename-btn').click();
          await flush(4);
          const renameInput = starStage.querySelector('.rename-chain-card input');
          check(!!renameInput, 'inline rename chain card opens');
          inputVal(renameInput, '星海核心引擎二期');
          await flush(2);
          starStage.querySelector('.rename-chain-card button[type="submit"]').click();
          await flush(8);
          check(starSvg.querySelector('[data-map-chain-id="ch-star"]').textContent.includes('星海核心引擎二期'), 'renaming chain updates star map live');

          // Exit chain focus
          starStage.querySelector('.star-route-banner button:last-child').click();
          await flush(4);
          check(!starStage.querySelector('.star-route-banner'), 'exiting chain focus dismisses banner');
          check(!starSvg.querySelector('[data-map-task-id="doc-1"]').classList.contains('dimmed'), 'all stars un-dim after exiting chain focus');

          // 9. Clicking a star system opens Vega TaskDetail + topic chat, and back returns cleanly to 星空图 (NOT 疆域图!)
          await new Promise((r) => setTimeout(r, 160));
          starSvg.querySelector('[data-map-task-id="dev-2"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await flush(10);
          check(!!document.querySelector('.task-detail') && document.querySelector('.group-chat-tabs').textContent.includes('话题'), 'clicking star opens TaskDetail + topic chat');
          check(!document.querySelector('.city-modal'), 'prototype city-modal never appears');
          const backBtn = document.querySelector('[aria-label="返回任务列表"]');
          check(backBtn.getAttribute('title') === '返回星空图', 'back button tooltip says 返回星空图: ' + backBtn.getAttribute('title'));
          backBtn.click();
          await flush(10);
          check(getComputedStyle(starPane).display !== 'none', 'back returns to 星空图');
          check(getComputedStyle(territoryPane).display === 'none', 'back does NOT jump to 疆域图');
          check(starBtn.classList.contains('active') && !territoryBtn.classList.contains('active'), '星空图 remains active after returning from TaskDetail');

          // 10. Clicking a bot capital filters chat to that bot (select-bot) and auto-@s on send
          await new Promise((r) => setTimeout(r, 160));
          starSvg.querySelector('[data-map-bot-id="bot-dev"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await flush(10);
          const chatText = document.querySelector('.chat-scroll').textContent || '';
          check(chatText.includes('超空间航道碰撞优化需要确认阈值') && !chatText.includes('星轨质检环境已准备完毕'), 'clicking capital star filters chat to bot-dev');
          inputVal(document.querySelector('.chat-composer textarea'), '加速超空间计算');
          await flush(4);
          document.querySelector('.chat-composer .send').click();
          await flush(8);
          check(sentPayloads.length === 1 && sentPayloads[0].text === '@星海研发 加速超空间计算', 'sending in bot filter auto-prefixes @bot: ' + JSON.stringify(sentPayloads));
          document.querySelector('[aria-label="退出治所过滤"]').click();
          await flush(6);

          // 11. Fullscreen toggle on Star Map
          const chatEl = document.querySelector('.group-chat');
          const workEl = document.querySelector('.group-work');
          const fsBtn = starStage.querySelector('.primary-toggle');
          fsBtn.click();
          await flush(10);
          check(getComputedStyle(chatEl).display === 'none', 'fullscreen collapses group chat');
          check(workEl.getBoundingClientRect().width >= 1400, 'fullscreen expands star map to full viewport');
          check(canvas.width >= 1400, 'starfield canvas resizes for fullscreen: ' + canvas.width);
          if (mode === 'screenshot-fullscreen') {
            document.querySelector('#result').textContent = 'ok';
            throw '__STOP__';
          }

          // Entering TaskDetail from fullscreen Star Map and returning restores fullscreen & preserves camera
          starStage.querySelector('.star-zoom-box button[title="放大"]').click();
          await flush(4);
          const fsCamBeforeTask = starSvg.querySelector('#starWorldRoot').getAttribute('transform');
          await new Promise((r) => setTimeout(r, 160));
          starSvg.querySelector('[data-map-task-id="dev-2"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
          await flush(10);
          check(getComputedStyle(chatEl).display !== 'none' && !!document.querySelector('.task-detail'), 'opening star from fullscreen shows topic chat + TaskDetail');
          document.querySelector('[aria-label="返回任务列表"]').click();
          await flush(10);
          check(getComputedStyle(chatEl).display === 'none' && workEl.getBoundingClientRect().width >= 1400, 'returning from TaskDetail restores fullscreen Star Map');
          check(starSvg.querySelector('#starWorldRoot').getAttribute('transform') === fsCamBeforeTask, 'returning from TaskDetail to fullscreen Star Map preserves camera: ' + fsCamBeforeTask + ' -> ' + starSvg.querySelector('#starWorldRoot').getAttribute('transform'));

          fsBtn.click();
          await flush(8);
          check(getComputedStyle(chatEl).display !== 'none', 'exiting fullscreen restores group chat');

          // 12. Dark-only invariance under global ink-light vs ink-dark themes
          const snapshotStarDarkStyles = async () => {
            const pick = (sel, props) => {
              const el = starStage.querySelector(sel);
              check(!!el, 'dark-only audit target missing: ' + sel);
              const cs = getComputedStyle(el);
              return Object.fromEntries(props.map((p) => [p, cs[p]]));
            };
            const stageCs = getComputedStyle(starStage);
            // Open rename modal briefly to audit modal & input tokens under current global theme
            starSvg.querySelector('[data-map-chain-id="ch-star"]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
            await flush(2);
            starStage.querySelector('.star-route-rename-btn').click();
            await flush(2);
            const snap = {
              modeAttr: starStage.getAttribute('data-map-mode'),
              bgVoidVar: stageCs.getPropertyValue('--star-bg-void').trim(),
              stageBg: stageCs.backgroundColor,
              stageColor: stageCs.color,
              filterStrip: pick('.star-filter-strip', ['backgroundColor', 'borderColor']),
              alert: pick('.star-alert', ['backgroundColor', 'color', 'borderColor']),
              hudBtn: pick('.star-hud-btn', ['backgroundColor', 'color', 'borderColor']),
              zoomBox: pick('.star-zoom-box', ['backgroundColor', 'borderColor']),
              legend: pick('.star-legend-card', ['backgroundColor', 'color', 'borderColor']),
              tooltip: pick('.star-intel-tooltip', ['backgroundColor', 'color', 'borderColor']),
              renameCard: pick('.rename-chain-card', ['backgroundColor', 'color', 'borderColor']),
              renameInput: pick('.rename-chain-card input', ['backgroundColor', 'color', 'borderColor']),
              canvasCorner: [...canvas.getContext('2d').getImageData(2, 2, 1, 1).data],
            };
            starStage.querySelector('.rename-close').click();
            await flush(2);
            starStage.querySelector('.star-route-banner button:last-child').click();
            await flush(2);
            return snap;
          };

          setTheme('ink-dark');
          await flush(4);
          const darkSnap = await snapshotStarDarkStyles();
          check(darkSnap.modeAttr === 'dark' && darkSnap.bgVoidVar === '#03060c' && darkSnap.stageBg === 'rgb(3, 6, 12)', 'dark baseline tokens verified: ' + JSON.stringify(darkSnap));

          setTheme('ink-light');
          await flush(6);
          const lightSnap = await snapshotStarDarkStyles();
          check(document.documentElement.dataset.theme === 'ink-light', 'global theme switched to ink-light');
          check(JSON.stringify(lightSnap) === JSON.stringify(darkSnap), 'Star Map renders IDENTICAL dark Stellaris styles under ink-light vs ink-dark: dark=' + JSON.stringify(darkSnap) + ' | light=' + JSON.stringify(lightSnap));

          setTheme('ink-dark');
          await flush(4);

          // 13. Live group update (revision bump: no-op preserves DOM, adding task updates star map)
          const sameRoot = starSvg.querySelector('#starWorldRoot');
          state.revision++;
          await flush(6);
          check(starSvg.querySelector('#starWorldRoot') === sameRoot, 'unchanged revision bump preserves live star map root');
          membersData[0].tasks.push({
            id: 'dev-6',
            text: '新增星门信标部署',
            status: 'running',
            createdAt: 900,
            requester: { kind: 'user', id: 'u1', name: 'youbin' },
            canControl: true,
          });
          state.revision++;
          await waitFor(() => starSvg.querySelectorAll('.star-hit').length === 12, 20, 80);
          check(starSvg.querySelectorAll('.star-hit').length === 12, 'live task addition adds a 12th star system');

          // 14. Switching back to 疆域图 and returning to 星空图 works with zero SVG ID collisions & pauses inactive animations
          territoryBtn.click();
          await flush(8);
          check(getComputedStyle(territoryPane).display !== 'none' && getComputedStyle(starPane).display === 'none', 'switches cleanly back to 疆域图');
          check(starStage.classList.contains('is-paused'), 'inactive star map pauses animations');
          assertNoDuplicateSvgIds('after switching back to territory map');

          starBtn.click();
          await flush(8);
          check(getComputedStyle(starPane).display !== 'none' && !starStage.classList.contains('is-paused'), 'returns cleanly to 星空图 and resumes animations');
          assertNoDuplicateSvgIds('after returning to star map');

          check(pageErrors.length === 0, 'zero uncaught page errors: ' + pageErrors.join(' | '));
          check(consoleErrors.length === 0, 'zero console errors: ' + consoleErrors.join(' | '));
          document.querySelector('#result').textContent = 'ok';
        } catch (err) {
          if (err !== '__STOP__') document.querySelector('#result').textContent = (err && err.stack) || String(err);
        }
        `,
      );

      await server.listen();
      const address = server.httpServer!.address();
      assert(address && typeof address !== "string");
      const baseUrl = `http://127.0.0.1:${address.port}/.tmp/${basename(dir)}/index.html`;
      const browser = process.env.VEGA_CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe";

      const runs = [
        ["verify", "star-map-verify.png"],
        ["screenshot-dark", "star-map-dark.png"],
        ["screenshot-light", "star-map-light.png"],
        ["screenshot-fullscreen", "star-map-fullscreen.png"],
        ["screenshot-switch", "territory-to-star-switch.png"],
      ] as const;

      for (const [mode, shot] of runs) {
        const { stdout } = await execFileAsync(
          browser,
          [
            "--headless=new",
            "--no-first-run",
            "--no-default-browser-check",
            "--no-sandbox",
            "--disable-gpu",
            "--window-size=1440,900",
            "--user-data-dir=" + join(dir, "profile-" + mode),
            "--virtual-time-budget=24000",
            "--screenshot=" + join(shotDir, shot),
            "--dump-dom",
            `${baseUrl}?mode=${mode}`,
          ],
          { timeout: 60000, maxBuffer: 6 << 20, windowsHide: true },
        );
        const report = stdout.match(/<pre id="result">([\s\S]*?)<\/pre>/)?.[1];
        assert.equal(report, "ok", `${mode}: ${report || "no report"}`);
      }
    } finally {
      await server.close();
      await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  },
);
