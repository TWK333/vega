import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_GROUP_STAGE_MODE,
  GROUP_STAGE_PREF_PREFIX,
  createGroupStageModeController,
  loadGroupStageMode,
  loadTownPinnedIds,
  loadTownStripCollapsed,
  normalizeGroupStageMode,
  saveGroupStageMode,
  saveTownPinnedIds,
  saveTownStripCollapsed,
} from "../web/src/town-stage-pref.js";
import {
  RESIDENT_MODE_OPTIONS,
  SIDE_QUEST_PRESETS,
  TAVERN_TOPIC_CHIPS,
  VIVIDNESS_OPTIONS,
  formatChronicleWeather,
  getActivityLabel,
  getDayPhaseInfo,
  getRoleTitle,
  getWeatherInfo,
  getZoneLabel,
  isSeriousContextText,
  trophySpriteStyle,
} from "../web/src/town-ui.js";
import { TOWN_MAP } from "../shared/town-map";
import { TOWN_ZONES } from "../shared/town-types";

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

test("town-stage-pref defaults to 'town', isolates per user, and persists strip/pinned state", () => {
  const storage = createMemoryStorage();
  assert.equal(DEFAULT_GROUP_STAGE_MODE, "town");
  assert.equal(normalizeGroupStageMode("town"), "town");
  assert.equal(normalizeGroupStageMode("classic"), "classic");
  assert.equal(normalizeGroupStageMode("invalid"), "town");

  const ctrl = createGroupStageModeController({ id: "u1" }, { storage });
  assert.equal(ctrl.getMode(), "town");
  assert.equal(ctrl.selectMode("classic", { id: "u1" }), "classic");
  assert.equal(storage.getItem(`${GROUP_STAGE_PREF_PREFIX}u1`), "classic");

  // Other user defaults to full-screen town without inheriting u1's classic preference
  assert.equal(ctrl.syncUser({ id: "u2" }), "town");
  assert.equal(loadGroupStageMode({ id: "u2" }, storage), "town");
  assert.equal(saveGroupStageMode({ id: "u2" }, "town", storage), true);
  assert.equal(ctrl.syncUser({ id: "u1" }), "classic");
  assert.equal(ctrl.syncGroup({ id: "u1" }), "classic");

  // Street strip collapse preference & pinned NPCs per group
  assert.equal(loadTownStripCollapsed({ id: "u1" }, storage), false);
  assert.equal(saveTownStripCollapsed({ id: "u1" }, true, storage), true);
  assert.equal(loadTownStripCollapsed({ id: "u1" }, storage), true);
  assert.equal(loadTownStripCollapsed({ id: "u2" }, storage), false);

  assert.deepEqual(loadTownPinnedIds({ id: "u1" }, "g1", storage), []);
  assert.equal(saveTownPinnedIds({ id: "u1" }, "g1", ["e1", "e2", "e1"], storage), true);
  assert.deepEqual(loadTownPinnedIds({ id: "u1" }, "g1", storage), ["e1", "e2"]);
  assert.deepEqual(loadTownPinnedIds({ id: "u1" }, "g2", storage), []);
});

test("town-ui helpers format labels, serious-work portrait lock, and crisp pixel trophy sprites", () => {
  assert.equal(getZoneLabel("guild_board"), "公会公告板");
  assert.equal(getActivityLabel("sit_coffee"), "在酒馆露天喝咖啡");
  assert.equal(getDayPhaseInfo("dusk").label, "黄昏");
  assert.equal(getWeatherInfo("storm_fog").label, "迷雾风暴");
  assert.equal(formatChronicleWeather("partly_cloudy"), "⛅ 多云晴朗");
  assert.equal(formatChronicleWeather("今日天气 partly_cloudy 微风"), "今日天气 ⛅ 多云晴朗 微风");
  assert.equal(getRoleTitle("pixel:barista:amber", "e1"), "咖啡师");
  assert.equal(getRoleTitle("pixel:coder:blue", "e2"), "程序员");
  assert.equal(VIVIDNESS_OPTIONS[0].id, "vivid");
  assert.deepEqual(RESIDENT_MODE_OPTIONS.map((o) => o.id), ["auto", "all", "off"]);
  assert.equal(getWeatherInfo("partly_cloudy").short, "多云");
  assert.equal(SIDE_QUEST_PRESETS.length, 4);
  assert.ok(TAVERN_TOPIC_CHIPS.length >= 4);

  assert.equal(isSeriousContextText("帮我排查一下生产环境 502 报错堆栈"), true);
  assert.equal(isSeriousContextText("TypeError: stack trace in build"), true);
  assert.equal(isSeriousContextText("刚在晨报看到你在酒馆喝拿铁，今天开心吗"), false);

  const atlas = JSON.parse(readFileSync("web/public/town/town-atlas.json", "utf8"));
  const style = trophySpriteStyle(atlas, "all_nighter_lamp", 48);
  assert.ok(style, "all_nighter_lamp sprite rect should resolve from town-atlas.json");
  assert.equal(style.width, "48px");
  assert.equal(style.height, "48px");
  assert.equal(style.imageRendering, "pixelated");
});

test("Decluttered TOWN_MAP layout keeps all 9 zones & slots BFS-reachable with trimmed structures and props", () => {
  const m = TOWN_MAP;
  assert.ok(m.buildings.length <= 9, `expected trimmed landmarks, got ${m.buildings.length}`);
  assert.ok(!m.buildings.some((b) => b.id === "summon_altar"), "summon_altar clutter should be removed");
  assert.ok(!m.buildings.some((b) => b.id === "cottage_sage"), "duplicate cottage_sage should be removed");
  assert.ok(m.props.length <= 24, `expected >50% prop reduction (<=24), got ${m.props.length}`);
  assert.equal(m.buildings.find((b) => b.id === "guild_hall")?.action, "open_territory");
  assert.equal(m.buildings.find((b) => b.id === "library")?.action, "open_star_map");

  const start = 14 * m.cols + 19;
  const seen = new Set<number>([start]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    const cx = cur % m.cols;
    const cy = (cur / m.cols) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= m.cols || ny < 0 || ny >= m.rows) continue;
      const ni = ny * m.cols + nx;
      if (m.collision[ni] === 0 && !seen.has(ni)) {
        seen.add(ni);
        queue.push(ni);
      }
    }
  }
  for (const z of TOWN_ZONES) {
    assert.ok(m.zones[z], `zone ${z} must exist`);
    assert.ok(m.zones[z].slotIds.length > 0, `zone ${z} must have walkable slots`);
  }
  for (const [id, slot] of Object.entries(m.slots)) {
    const i = slot.ty * m.cols + slot.tx;
    assert.equal(m.collision[i], 0, `slot ${id} must be walkable`);
    assert.ok(seen.has(i), `slot ${id} must be BFS-reachable from plaza`);
  }
  for (const b of m.buildings) {
    const i = b.doorTile.ty * m.cols + b.doorTile.tx;
    assert.ok(seen.has(i), `building ${b.id} doorTile must be BFS-reachable`);
  }
  for (const r of m.residentAnchors) {
    const i = r.ty * m.cols + r.tx;
    assert.ok(seen.has(i), `resident ${r.residentId} home must be BFS-reachable`);
  }
});

test("Pixel Town Vue 3.6 Vapor components & App/GroupChat Option-C integration contracts", () => {
  const components = [
    "web/src/GroupPixelTown.vue",
    "web/src/TownMapModal.vue",
    "web/src/TownNpcDrawer.vue",
    "web/src/TownBoardModal.vue",
    "web/src/TownTavernModal.vue",
    "web/src/TownChronicleModal.vue",
    "web/src/TownTrophyModal.vue",
    "web/src/TownStreetStrip.vue",
  ];
  for (const path of components) {
    const src = readFileSync(path, "utf8");
    assert.match(src, /^<script setup vapor>/m, `${path} must use Vue 3.6 Vapor <script setup vapor>`);
    assert.match(src, /data-town-theme/, `${path} must bind reactive data-town-theme for dark mode`);
    assert.doesNotMatch(src, /:global\(:root\[data-theme="ink-dark"\]\)/, `${path} must not use broken Vue 3.6 :global(:root[data-theme]) selector`);
  }

  const townEngine = readFileSync("web/src/town-engine.js", "utf8");
  assert.match(townEngine, /function getBuildingWorldRect\(/, "town-engine must resolve tile-space building rects into world pixels");
  assert.match(townEngine, /const dx = Math\.round\(p\.x\);/, "town-engine must draw props at top-left p.x without half-width shift");
  assert.match(townEngine, /const SPRITE_DRAW_SIZE = 36;/, "chibi sprites must use refined ~0.82x proportional scale");
  assert.match(townEngine, /BUILDING_HOVER_TAGS/, "town-engine must render diegetic building hover tags");
  assert.match(townEngine, /function isRealTaskUrgent\(/, "town-engine must restrict urgent alerts strictly to real tasks");
  assert.match(townEngine, /function shouldShowResidentDef\(/, "town-engine must implement smart auto-resident filtering");
  assert.doesNotMatch(townEngine, /const showNameplates = stripMode \|\| scale >= 1\.75/, "idle nameplates must be hidden by default");

  const pixelTown = readFileSync("web/src/GroupPixelTown.vue", "utf8");
  assert.match(pixelTown, /createTownEngine\(/);
  assert.match(pixelTown, /defineVaporAsyncComponent\(\(\) => import\("\.\/TownMapModal\.vue"\)\)/);
  assert.match(pixelTown, /defineVaporAsyncComponent\(\(\) => import\("\.\/TownNpcDrawer\.vue"\)\)/);
  assert.match(pixelTown, /defineVaporAsyncComponent\(\(\) => import\("\.\/TownBoardModal\.vue"\)\)/);
  assert.match(pixelTown, /defineVaporAsyncComponent\(\(\) => import\("\.\/TownTavernModal\.vue"\)\)/);
  assert.match(pixelTown, /defineVaporAsyncComponent\(\(\) => import\("\.\/TownChronicleModal\.vue"\)\)/);
  assert.match(pixelTown, /defineVaporAsyncComponent\(\(\) => import\("\.\/TownTrophyModal\.vue"\)\)/);
  assert.match(pixelTown, /\/town\/snapshot/);
  assert.match(pixelTown, /\/town\/viewport/);
  assert.match(pixelTown, /\/town\/board-post/);
  assert.match(pixelTown, /openTownMap\("territory"\)/);
  assert.match(pixelTown, /openTownMap\("star"\)/);
  assert.match(pixelTown, /v-if="urgentItems\.length > 0"/, "red urgent button must only render when real urgent tasks > 0");
  assert.match(pixelTown, /quick-dispatch-bar/, "must render bottom-center Quick-Dispatch Bar");
  assert.match(pixelTown, /切换传统分栏视图/, "legacy split view escape hatch must be tucked inside settings popover");
  assert.doesNotMatch(pixelTown, /dock-shell/, "redundant bottom-left Citizen Dock must be removed");
  assert.doesNotMatch(pixelTown, /zoom-rack/, "permanent floating zoom box must be removed");
  assert.doesNotMatch(pixelTown, /classic-btn/, "top-bar Classic Chat clutter button must be removed");
  assert.match(pixelTown, /playEncounterScript/);
  assert.match(pixelTown, /triggerBoardReactions/);
  assert.match(pixelTown, /triggerFireworks/);
  assert.match(pixelTown, /triggerConfetti/);

  const mapModal = readFileSync("web/src/TownMapModal.vue", "utf8");
  assert.match(mapModal, /defineVaporAsyncComponent\(\(\) => import\("\.\/GroupTerritoryMap\.vue"\)\)/);
  assert.match(mapModal, /defineVaporAsyncComponent\(\(\) => import\("\.\/GroupStarMap\.vue"\)\)/);
  assert.match(mapModal, /@select-task=/);
  assert.match(mapModal, /@select-bot=/);

  const drawer = readFileSync("web/src/TownNpcDrawer.vue", "utf8");
  assert.match(drawer, /EmployeeChat/);
  assert.match(drawer, /EmployeeThoughts/);
  assert.match(drawer, /EmployeeMemories/);
  assert.match(drawer, /EmployeeCapabilities/);
  assert.match(drawer, /EmployeeSettings/);
  assert.match(drawer, /\/town\/npcs\/\$\{encodeURIComponent\(id\)\}\/dossier/);
  assert.doesNotMatch(drawer, /\baffinity\b/, "TownNpcDrawer must never expose raw numeric affinity");

  const appVue = readFileSync("web/src/App.vue", "utf8");
  for (const evType of [
    "town_snapshot",
    "npc_intent",
    "npc_bubble",
    "npc_encounter_script",
    "board_reactions",
    "town_event",
    "town_chronicle",
    "town_side_quest",
    "town_trophy",
  ]) {
    assert.ok(appVue.includes(`"${evType}"`), `App.vue must forward town SSE event ${evType}`);
  }
  assert.match(appVue, /:town-event="townEvent"/);
  assert.match(appVue, /@town-subscribe="setTownSubscribe"/);

  const groupChat = readFileSync("web/src/GroupChat.vue", "utf8");
  assert.match(groupChat, /defineVaporAsyncComponent\(\(\) => import\("\.\/GroupPixelTown\.vue"\)\)/);
  assert.match(groupChat, /defineVaporAsyncComponent\(\(\) => import\("\.\/TownStreetStrip\.vue"\)\)/);
  assert.match(groupChat, /event\.altKey[\s\S]{0,100}=== "w"/);
  assert.match(groupChat, /emit\("town-subscribe"/);

  const viteConfig = readFileSync("web/vite.config.js", "utf8");
  assert.match(viteConfig, /return "pixel-town";/);
});
