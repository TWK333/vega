import { randomBytes } from "node:crypto";
import type { Engine } from "./engine";
import type { Group } from "./groups";
import type { Task } from "./employee";
import type { Store } from "./store";
import {
  BOND_KIND,
  bondStorageId,
  employeeMoodWeathers,
  ensureSoul,
  moodToWeather,
  peerKeyForUser,
  resolveEffectiveMood,
  type EmployeeBond,
  type EmployeeSoul,
  type MoodId,
  type RelationshipStage,
} from "./soul";
import { THOUGHTS_KIND, type EmployeeThoughtsState } from "./thoughts";
import { THOUGHT_KINDS } from "../../shared/thoughts";
import type { MoodWeatherId } from "../../shared/mood-weather";
import {
  NPC_ACTIVITY_LABELS,
  TOWN_DAY_CYCLE_MS,
  TOWN_TROPHY_ICONS,
  TOWN_ZONES,
  TOWN_ZONE_LABELS,
  computeTownClock,
  isResidentMode,
  isTownTrophyIcon,
  isTownZoneId,
  isVividnessTier,
  type BoardReactionItem,
  type BoardReactionPayload,
  type CoopJournalEntry,
  type NpcActivity,
  type NpcIntentUpdate,
  type NpcNeeds,
  type NpcPriority,
  type NpcRelationDossierItem,
  type NpcWorldState,
  type TavernTopic,
  type TownBondView,
  type TownChronicle,
  type TownNpcDossier,
  type TownNpcSnapshot,
  type TownReverseQuest,
  type TownRumorView,
  type TownSettingsPatch,
  type TownSideQuest,
  type TownSnapshot,
  type TownState,
  type TownTaskSummary,
  type TownTrophy,
  type TownTrophyIcon,
  type TownTrophyShelf,
  type TownViewportSummary,
  type TownWeatherId,
  type TownWorldEvent,
  type TownWorldEventKind,
  type TownZoneId,
  type VividnessTier,
} from "../../shared/town-types";
import { pickNextDistinctLayoutSeed } from "../../shared/office-layout";
import {
  NPC_WORLD_STATE_KIND,
  TOWN_STATE_KIND,
  appendEpisodicEntry,
  detectChatWorldIntent,
  extractSafeWorkFlavor,
  getEpisodicEntries,
  recordPrivateChatEpisodic,
  sanitizeTownText,
} from "./town-memory";
import {
  TownDramaEngine,
  buildDramaActorInfo,
  listChronicles,
  listGroupNpcBonds,
  listTavernTopics,
  loadRumorBoard,
  normalizeBudgetLedger,
  seedTownRumor,
  upsertAsymmetricNpcBond,
} from "./town-drama";
import { assert, type Obj } from "./util";

/**
 * Layer 1 Deterministic Living-World Simulation Engine for 「织星佣兵镇 (Vega Mercenary Town)」.
 *
 * - Runs a 5-second zero-token simulation tick ONLY for groups with active viewers (idle = 0 CPU / 0 tokens).
 * - Strict semantic-only state `(zone, slotId, activity)` — NEVER stores or emits tile `{x, y}` coordinates!
 * - All state persists inside `objects(kind, id, data)` keyed by `g:<groupId>` — ZERO DB Schema v6 changes.
 * - Real A-track tasks always stay strictly in `employee_tasks`; B-track side quests live in `objects("town-side-quest")`.
 */

export const TOWN_TROPHIES_KIND = "town-trophies";
export const TOWN_SIDE_QUEST_KIND = "town-side-quest";
export const TOWN_CHRONICLE_READ_KIND = "town-chronicle-read";

export type TownSimOptions = {
  tickIntervalMs?: number;
  dayCycleMs?: number;
  viewerIdleMs?: number;
  offlineThresholdMs?: number;
  chronicleMinIntervalMs?: number;
  encounterCooldownMs?: number;
  now?: () => number;
};

type Viewer = { id: string; role: string };

type ActiveViewerEntry = {
  userId: string;
  updatedAt: number;
  hidden: boolean;
  mode: "town" | "strip" | "classic";
  visibleZones: Set<TownZoneId>;
  visibleNpcIds: Set<string>;
  focusedNpcId?: string | null;
};

type PendingBoardWatch = {
  groupId: string;
  messageSeq?: number;
  promptText: string;
  userId: string;
  pickedIds: Set<string>;
  bystanderIds: string[];
  timer?: ReturnType<typeof setTimeout>;
  createdAt: number;
};

const DEFAULT_OPTS = {
  tickIntervalMs: 5_000,
  dayCycleMs: TOWN_DAY_CYCLE_MS,
  viewerIdleMs: 5 * 60_000,
  offlineThresholdMs: 2 * 60 * 60_000,
  chronicleMinIntervalMs: 4 * 60 * 60_000,
  encounterCooldownMs: 45_000,
};

const HARD_PREEMPTED_PRIORITIES = new Set<NpcPriority>([
  "sleeping",
  "task_attention",
  "task_running",
  "talking_to_player",
]);

const SIDE_QUEST_TEMPLATES: ReadonlyArray<{
  title: string;
  premise: string;
  zone: TownZoneId;
  dilemmaPrompt: string;
  optionA: { label: string; hint: string; story: string; icon: TownTrophyIcon; trophyTitle: string };
  optionB: { label: string; hint: string; story: string; icon: TownTrophyIcon; trophyTitle: string };
}> = [
  {
    title: "寻回偷吃烘焙师可颂的橘猫",
    premise: "清晨刚出炉的三只黄油可颂不翼而飞，喷泉广场留下一串可疑的梅花小脚印。",
    zone: "plaza",
    dilemmaPrompt: "橘猫正蹲在喷泉石雕顶上眯眼打哈欠，你们打算怎么请它下来？",
    optionA: {
      label: "用逻辑矩阵三面包抄",
      hint: "计算跳跃抛物线精准拦截",
      story: "大家在广场拉出严密的战术走位，结果橘猫优雅翻身钻进纸箱自投罗网，顺便还蹭掉了一只毛绒铃铛留念。",
      icon: "cat_plush",
      trophyTitle: "可颂大盗橘猫摆件",
    },
    optionB: {
      label: "搬出酒馆小鱼干诱捕",
      hint: "用香气攻陷猫猫防线",
      story: "刚晃了晃小鱼干罐头，橘猫立刻踩着猫步跳进怀里乖乖交出最后半块可颂碎屑，烘焙师感动得送了一只橘猫布偶。",
      icon: "cat_plush",
      trophyTitle: "小鱼干和解猫摆件",
    },
  },
  {
    title: "调查喷泉深夜发光事件",
    premise: "有夜猫子市民目击喷泉池底半夜泛起蓝绿色星光，怀疑是星陨碎屑掉进了水管。",
    zone: "altar",
    dilemmaPrompt: "顺着水纹追到星陨祭坛边，发现一块嗡嗡震动的发光小石子，怎么处理？",
    optionA: {
      label: "拿放大镜逐层光谱分析",
      hint: "严谨考证绝不放过细节",
      story: "仔细测完才发现那是块被水冲亮的荧光星矿，顺手嵌进了一枚迷你罗盘里，夜里走街再也不怕摸黑。",
      icon: "star_compass",
      trophyTitle: "星光水纹罗盘",
    },
    optionB: {
      label: "当场举行一场中二封印礼",
      hint: "仪式感拉满顺手拍照留念",
      story: "一场声势浩大的中二封印把路过的邮差都看乐了，荧光矿石安静下来成了广场夜景新打卡点。",
      icon: "firework_box",
      trophyTitle: "星夜奇闻烟花匣",
    },
  },
  {
    title: "护送商队咖啡豆过迷雾桥",
    premise: "星辉酒馆订购的秘制深烘豆卡在飞艇港雾区，眼看下午茶时间要断供了！",
    zone: "gate",
    dilemmaPrompt: "迷雾桥边风大雾浓，前面有两条路通回酒馆，选哪条？",
    optionA: {
      label: "举暖灯走石板大路硬冲",
      hint: "稳扎稳打绝不撒豆",
      story: "大家举着暖灯排成一字长蛇护着木箱冲出迷雾，老麦感动到当场手冲了镇上最香的一壶限定特调。",
      icon: "coffee_crown",
      trophyTitle: "迷雾护豆王冠杯",
    },
    optionB: {
      label: "抄图书馆后巷捷径速运",
      hint: "快人一步但得轻手轻脚",
      story: "一行人蹑手蹑脚抱着豆袋飞奔穿巷，居然一粒没撒还提前十分钟到店，赢得老麦亲颁浓缩王冠杯！",
      icon: "coffee_crown",
      trophyTitle: "疾风手冲王冠杯",
    },
  },
  {
    title: "劝返公告板涂鸦史莱姆",
    premise: "一只爱凑热闹的果冻史莱姆趁夜在公会软木板上画满歪扭星星，害悬赏纸粘成一团。",
    zone: "guild_board",
    dilemmaPrompt: "软乎乎的史莱姆正举着小画笔眨巴眼，怎么办？",
    optionA: {
      label: "给它单独划一块涂鸦角",
      hint: "疏堵结合收编成吉祥物",
      story: "史莱姆喜滋滋搬去公告板角落专职画每日天气小图标，还吐出一只晶莹标本瓶当谢礼。",
      icon: "bug_jar",
      trophyTitle: "星光史莱姆玻璃瓶",
    },
    optionB: {
      label: "拿旧报纸跟它斗画分胜负",
      hint: "用艺术实力让它心服口服",
      story: "三轮即兴像素画比拼下来史莱姆佩服得五体投地，乖乖帮着把所有悬赏纸按颜色重新码齐。",
      icon: "golden_scroll",
      trophyTitle: "像素斗画金羽卷",
    },
  },
];

const RANDOM_TAVERN_TOPICS: ReadonlyArray<string> = [
  "如果给咱们织星镇加一项最离谱但好用的新设施，你投给什么？",
  "大家最想把哪类重复麻烦事彻底自动化掉，从此躺平喝咖啡？",
  "深夜赶工派和清晨早起派，到底哪边效率更高？",
  "如果明天飞艇港停来一艘神秘补给船，你最希望船上装着什么装备？",
  "最近手头这些活里，有没有哪件事其实可以换个更巧妙的捷径？",
  "咖啡、热茶还是气泡水——谁才是工坊续命之王？",
];

const STAGE_TITLES: Record<RelationshipStage, string> = {
  hostile: "保持距离的同镇人",
  wary: "尚在观察的新面孔",
  stranger: "刚入镇的同行伙伴",
  acquaintance: "常碰面的熟识搭档",
  friendly: "并肩作战的融洽伙伴",
  trusted: "心照不宣的资深拍档",
  soulmate: "生死相托的织星挚友",
};

const MOOD_FRIENDLY_LABELS: Record<MoodId, string> = {
  excited: "精神抖擞、兴致高涨",
  proud: "干成大事后有点小得意",
  playful: "心情轻快、爱开玩笑",
  curious: "眼冒好奇小星星",
  content: "惬意舒坦、步子悠闲",
  warm: "心里暖洋洋的",
  focused: "思路清亮、节奏稳当",
  serene: "平静安然、不急不躁",
  annoyed: "略有点小脾气",
  stressed: "弦绷得有点紧",
  flustered: "有点小害羞或手忙脚乱",
  defensive: "偏谨慎慢热",
  tired: "微微犯困、需要充电",
  deflated: "刚碰壁有点小失落",
  lonely: "好久没找你聊有点惦记",
  bored: "闲得想找点新鲜事干",
};

const WEATHER_SEVERITY: Record<MoodWeatherId, number> = {
  sparkle_sun: 0,
  sun: 1,
  partly_cloudy: 2,
  breeze: 3,
  cloudy: 4,
  drizzle: 5,
  rain: 6,
  thunder: 7,
};
const WEATHER_BY_SCORE: MoodWeatherId[] = [
  "sparkle_sun",
  "sun",
  "partly_cloudy",
  "breeze",
  "cloudy",
  "drizzle",
  "rain",
  "thunder",
];

function newId(prefix: string) {
  return `${prefix}_${randomBytes(5).toString("hex")}`;
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function normalizeLayoutSeed(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.abs(Math.trunc(value)) % 2_147_483_647;
  }
  return fallback;
}

function stableHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
  }
  return h;
}

function semanticSlotId(zone: TownZoneId, activity: NpcActivity, employeeId: string, indexHint?: number): string {
  const idx = ((indexHint ?? stableHash(employeeId)) % 4) + 1;
  switch (zone) {
    case "tavern": return activity === "sit_coffee" ? `tavern_seat_${idx}` : `tavern_lounge_${idx}`;
    case "guild_board": return `board_watch_${idx}`;
    case "workshop": return `workshop_desk_${idx}`;
    case "library": return `library_desk_${idx}`;
    case "residence": return activity === "sleeping_mode" ? `residence_sleep_${idx}` : `residence_porch_${idx}`;
    case "plaza": return activity === "alert_help" ? `plaza_alert_${idx}` : `plaza_spot_${idx}`;
    case "gate": return `gate_dock_${idx}`;
    case "altar": return `altar_stone_${idx}`;
    case "trophy_shelf": return `trophy_view_${idx}`;
  }
}

// ---------------------------------------------------------------------------
// Layer 1 Pure Utility AI (Soul 18 Personalities × 12 Traits × 2D Mood × 2h Clock)
// ---------------------------------------------------------------------------

export type UtilityContext = {
  employeeId: string;
  soul: EmployeeSoul;
  mood: MoodId;
  moodValence: number;
  moodArousal: number;
  needs: NpcNeeds;
  townHour: number;
  weather: TownWeatherId;
  activeEvent: TownWorldEvent | null;
  hasTrophies: boolean;
  seed?: number;
};

export function selectAutonomousIntent(ctx: UtilityContext): {
  zone: TownZoneId;
  activity: NpcActivity;
  slotId: string;
} {
  const h = ((ctx.townHour % 24) + 24) % 24;
  const isRain = ctx.weather === "rain" || ctx.weather === "drizzle" || ctx.weather === "thunder" || ctx.weather === "storm_fog";
  const isNight = h >= 22 || h < 5;
  const isDawn = h >= 5 && h < 8.5;
  const isAfternoon = h >= 13 && h < 17.5;
  const isDusk = h >= 17.5 && h < 22;

  const isNightOwl = ctx.soul.traits.includes("night_owl");
  const isEarlyBird = ctx.soul.traits.includes("early_bird");
  const isShy = ctx.soul.traits.includes("group_shy");
  const isLively = ctx.soul.traits.includes("group_lively");
  const p = ctx.soul.personality;

  const scores: Record<TownZoneId, number> = {
    plaza: 24,
    tavern: 26,
    guild_board: 20,
    workshop: 18,
    library: 18,
    gate: 14,
    altar: 12,
    residence: 10,
    trophy_shelf: ctx.hasTrophies ? 16 : 6,
  };

  // Needs drive core utility
  if (ctx.needs.energy < 32) {
    scores.residence += 34;
    scores.tavern += 18;
  }
  if (ctx.needs.social < 45) {
    scores.tavern += 26;
    scores.plaza += 18;
  }
  if (ctx.needs.focus > 68) {
    scores.workshop += 16;
    scores.library += 18;
  }
  if (ctx.needs.curiosity < 50) {
    scores.guild_board += 18;
    scores.gate += 15;
    scores.library += 14;
  }

  // Accelerated 2h day/night circadian schedule
  if (isDawn) {
    scores.guild_board += isEarlyBird ? 30 : 12;
    scores.plaza += isEarlyBird ? 18 : 6;
    if (isNightOwl) scores.residence += 28;
  } else if (isAfternoon) {
    scores.tavern += 18;
    scores.plaza += 14;
    scores.workshop += 10;
  } else if (isDusk) {
    scores.tavern += 26;
    scores.plaza += 14;
    scores.trophy_shelf += ctx.hasTrophies ? 14 : 0;
  } else if (isNight) {
    if (isNightOwl) {
      scores.tavern += 28;
      scores.altar += 24;
      scores.library += 18;
    } else {
      scores.residence += 26;
      scores.tavern += 14;
    }
  }

  // Weather shelter: rain/storm pulls outdoor wanderers indoors to Tavern / Library
  if (isRain) {
    scores.tavern += 28;
    scores.library += 20;
    scores.workshop += 10;
    scores.plaza -= 18;
    scores.gate -= 20;
    scores.altar -= 16;
  }

  // World event attraction
  if (ctx.activeEvent) {
    if (ctx.activeEvent.kind === "harvest_fireworks" || ctx.activeEvent.kind === "wandering_merchant") {
      scores.plaza += 32;
    } else if (
      ctx.activeEvent.kind === "mist_outage" ||
      ctx.activeEvent.kind === "rainstorm_hearth" ||
      ctx.activeEvent.kind === "coffee_shortage" ||
      ctx.activeEvent.kind === "tavern_celebration"
    ) {
      scores.tavern += 34;
    }
  }

  // Personality × Trait × 2D Mood flavor
  if (p === "scholarly_nerd" || p === "perfectionist" || p === "calm_mentor") {
    scores.library += 18;
    scores.workshop += 10;
  }
  if (p === "workaholic_ace") {
    scores.guild_board += 20;
    scores.workshop += 18;
  }
  if (p === "sunshine" || p === "cheerful_joker" || p === "sly_fox" || isLively) {
    scores.tavern += 16;
    scores.plaza += 14;
  }
  if (p === "poetic_dreamer" || p === "zen_chill") {
    scores.altar += 18;
    scores.gate += 14;
  }
  if (p === "rebellious_cat" || p === "minimalist_cool" || isShy) {
    scores.library += 14;
    scores.residence += 12;
    scores.tavern -= 8;
  }
  if (p === "curious_spark" || p === "dramatic_soul") {
    scores.gate += 16;
    scores.guild_board += 14;
  }
  if (ctx.moodValence < -15) {
    scores.tavern += 14;
    scores.residence += 10;
  }
  if (ctx.moodArousal > 20) {
    scores.plaza += 10;
    scores.guild_board += 10;
  }

  // Deterministic tie-breaking jitter keyed by employeeId + town quarter-hour bucket
  const bucket = Math.floor(ctx.townHour * 2);
  let bestZone: TownZoneId = "plaza";
  let bestScore = -Infinity;
  for (const zone of TOWN_ZONES) {
    const jitter = ((stableHash(`${ctx.employeeId}:${zone}:${bucket}:${ctx.seed ?? 0}`) % 100) / 100) * 9;
    const total = scores[zone] + jitter;
    if (total > bestScore) {
      bestScore = total;
      bestZone = zone;
    }
  }

  let activity: NpcActivity = "stroll";
  switch (bestZone) {
    case "tavern":
      activity = "sit_coffee";
      break;
    case "guild_board":
      activity = "inspect_board";
      break;
    case "library":
      activity = "read_memory";
      break;
    case "workshop":
      activity = "idle";
      break;
    case "residence":
      activity = ctx.needs.energy < 42 || (isNight && !isNightOwl) ? "nap" : "idle";
      break;
    case "plaza":
      activity = ctx.needs.energy < 35 ? "nap" : "stroll";
      break;
    case "gate":
      activity = "stroll";
      break;
    case "altar":
    case "trophy_shelf":
      activity = "idle";
      break;
  }

  return {
    zone: bestZone,
    activity,
    slotId: semanticSlotId(bestZone, activity, ctx.employeeId),
  };
}

// ---------------------------------------------------------------------------
// TownSimulation Coordinator (Layer 1 + Persistence + Game Loops + Bridges)
// ---------------------------------------------------------------------------

export class TownSimulation {
  readonly opts: Required<Omit<TownSimOptions, "now">>;
  readonly drama: TownDramaEngine;
  private readonly clock: () => number;
  private tickTimer?: ReturnType<typeof setInterval>;
  private ticking = false;
  closed = false;

  /** Active viewers per groupId (updated via POST /viewport & GET /snapshot). */
  private viewers = new Map<string, Map<string, ActiveViewerEntry>>();
  /** Private 1v1 chat locks (`employeeId -> untilMs`) so NPCs never walk away during chat. */
  private talkingLocks = new Map<string, number>();
  /** Temporary board watch locks (`groupId:employeeId -> untilMs`). */
  private boardWatchLocks = new Map<string, number>();
  /** Temporary encounter locks (`groupId:employeeId -> { until, companionId, zone }`). */
  private encounterLocks = new Map<string, { until: number; companionId: string; zone: TownZoneId }>();
  /** Temporary delivery celebration locks (`employeeId -> untilMs`). */
  private cheerLocks = new Map<string, number>();
  /** Last observed real task statuses (`taskId -> status`) for transition hooks. */
  private observedTaskStatus = new Map<string, string>();
  /** Pending board-post routing watchers (`groupId:seq -> PendingBoardWatch`). */
  private pendingBoardWatches = new Map<string, PendingBoardWatch>();
  /** Recent upstream LLM outage timestamps to trigger `mist_outage` storm. */
  private recentUpstreamErrors: number[] = [];
  /** Optional external predicate supplied by application.ts to know if SSE channels exist. */
  hasActiveSseClients?: () => boolean;

  constructor(private engine: Engine, options: TownSimOptions = {}) {
    this.opts = {
      tickIntervalMs: options.tickIntervalMs ?? DEFAULT_OPTS.tickIntervalMs,
      dayCycleMs: options.dayCycleMs ?? DEFAULT_OPTS.dayCycleMs,
      viewerIdleMs: options.viewerIdleMs ?? DEFAULT_OPTS.viewerIdleMs,
      offlineThresholdMs: options.offlineThresholdMs ?? DEFAULT_OPTS.offlineThresholdMs,
      chronicleMinIntervalMs: options.chronicleMinIntervalMs ?? DEFAULT_OPTS.chronicleMinIntervalMs,
      encounterCooldownMs: options.encounterCooldownMs ?? DEFAULT_OPTS.encounterCooldownMs,
    };
    this.clock = options.now ?? (() => Date.now());
    this.drama = new TownDramaEngine({
      store: engine.store,
      catalog: engine.catalog,
      providers: engine.providers,
      config: () => engine.config(),
      emit: (e) => engine.emit(e),
      now: this.clock,
    });
  }

  private get store(): Store {
    return this.engine.store;
  }

  private now(): number {
    return this.clock();
  }

  async start(): Promise<void> {
    this.closed = false;
    if (this.tickTimer) return;
    this.tickTimer = setInterval(() => {
      void this.tickAllActive().catch(() => {});
    }, this.opts.tickIntervalMs);
    this.tickTimer.unref?.();
  }

  close(): void {
    this.closed = true;
    if (this.tickTimer) {
      clearInterval(this.tickTimer);
      this.tickTimer = undefined;
    }
    for (const watch of this.pendingBoardWatches.values()) {
      if (watch.timer) clearTimeout(watch.timer);
    }
    this.pendingBoardWatches.clear();
    this.viewers.clear();
  }

  // -------------------------------------------------------------------------
  // State Storage (`objects` keyed by `g:<groupId>`, ZERO Schema v6 changes)
  // -------------------------------------------------------------------------

  private defaultTownState(groupId: string, now: number): TownState {
    return {
      version: 1,
      groupId,
      clockAnchorMs: now,
      dayCycleMs: this.opts.dayCycleMs,
      weather: "partly_cloudy",
      weatherUpdatedAt: now,
      vividness: "vivid",
      showResidents: true,
      residentMode: "auto",
      layoutSeed: 0,
      activeEvent: null,
      recentCompletions: [],
      lastActiveAt: now,
      lastChronicleAt: 0,
      lastChronicleTownDay: 0,
      budget: normalizeBudgetLedger(undefined, "vivid", now),
      updatedAt: now,
    };
  }

  async ensureTownState(groupId: string, now = this.now()): Promise<TownState> {
    const key = `g:${groupId}`;
    const raw = await this.store.object<TownState>(TOWN_STATE_KIND, key);
    if (raw && raw.version === 1 && raw.groupId === groupId) {
      raw.dayCycleMs = Number(raw.dayCycleMs) || this.opts.dayCycleMs;
      raw.vividness = isVividnessTier(raw.vividness) ? raw.vividness : "vivid";
      if (!isResidentMode(raw.residentMode)) {
        raw.residentMode = raw.showResidents === false ? "off" : "auto";
      }
      raw.showResidents = raw.residentMode !== "off";
      raw.layoutSeed = normalizeLayoutSeed(raw.layoutSeed, 0);
      raw.budget = normalizeBudgetLedger(raw.budget, raw.vividness, now);
      if (raw.activeEvent && raw.activeEvent.endsAt <= now) {
        raw.activeEvent = null;
      }
      return raw;
    }
    const created = this.defaultTownState(groupId, now);
    await this.store.save(TOWN_STATE_KIND, key, created);
    return created;
  }

  private defaultNpcWorld(groupId: string, employeeId: string, now: number): NpcWorldState {
    const startZones: TownZoneId[] = ["plaza", "tavern", "guild_board", "workshop", "library"];
    const zone = startZones[stableHash(employeeId) % startZones.length];
    const activity: NpcActivity = zone === "tavern" ? "sit_coffee" : zone === "guild_board" ? "inspect_board" : "stroll";
    return {
      version: 1,
      groupId,
      employeeId,
      zone,
      slotId: semanticSlotId(zone, activity, employeeId),
      activity,
      priority: "autonomous",
      needs: {
        energy: 72 + (stableHash(employeeId + ":e") % 20),
        social: 55 + (stableHash(employeeId + ":s") % 25),
        focus: 60 + (stableHash(employeeId + ":f") % 25),
        curiosity: 58 + (stableHash(employeeId + ":c") % 25),
      },
      stateVersion: 1,
      lastMovedAt: now,
      lastEncounterAt: 0,
      lastBubbleAt: 0,
      updatedAt: now,
    };
  }

  async ensureNpcWorld(groupId: string, employeeId: string, now = this.now()): Promise<NpcWorldState> {
    const key = `g:${groupId}:${employeeId}`;
    const raw = await this.store.object<NpcWorldState>(NPC_WORLD_STATE_KIND, key);
    if (raw && raw.version === 1 && raw.groupId === groupId && raw.employeeId === employeeId) {
      return raw;
    }
    const created = this.defaultNpcWorld(groupId, employeeId, now);
    await this.store.save(NPC_WORLD_STATE_KIND, key, created);
    return created;
  }

  private async saveNpcWorld(world: NpcWorldState): Promise<void> {
    await this.store.save(NPC_WORLD_STATE_KIND, `g:${world.groupId}:${world.employeeId}`, world);
  }

  private async recordDramaTokens(groupId: string, tokens: number): Promise<void> {
    const now = this.now();
    await this.store.transaction(async () => {
      const town = await this.ensureTownState(groupId, now);
      this.drama.governor.recordUsage(town, tokens, now);
      town.updatedAt = now;
      await this.store.save(TOWN_STATE_KIND, `g:${groupId}`, town);
    });
  }

  // -------------------------------------------------------------------------
  // Active Viewer & Viewport Throttling (Idle / Classic / Hidden = 0 Tokens!)
  // -------------------------------------------------------------------------

  reportViewport(userId: string, groupId: string, summary: TownViewportSummary): { activeViewers: number; paused: boolean } {
    const now = this.now();
    let map = this.viewers.get(groupId);
    if (!map) {
      map = new Map();
      this.viewers.set(groupId, map);
    }
    const visibleZones = new Set<TownZoneId>(
      Array.isArray(summary.visibleZones) ? summary.visibleZones.filter(isTownZoneId) : [],
    );
    const visibleNpcIds = new Set<string>(
      Array.isArray(summary.visibleNpcIds)
        ? summary.visibleNpcIds.filter((id): id is string => typeof id === "string" && id.length > 0).slice(0, 32)
        : [],
    );
    const mode = summary.mode === "strip" || summary.mode === "classic" ? summary.mode : "town";
    map.set(userId, {
      userId,
      updatedAt: now,
      hidden: Boolean(summary.hidden),
      mode,
      visibleZones,
      visibleNpcIds,
      focusedNpcId: typeof summary.focusedNpcId === "string" ? summary.focusedNpcId : null,
    });
    const active = this.activeViewersFor(groupId, now);
    return { activeViewers: active.length, paused: this.isGroupPaused(groupId, now) };
  }

  private activeViewersFor(groupId: string, now = this.now()): ActiveViewerEntry[] {
    const map = this.viewers.get(groupId);
    if (!map) return [];
    const active: ActiveViewerEntry[] = [];
    for (const [uid, v] of map) {
      if (now - v.updatedAt > this.opts.viewerIdleMs) {
        map.delete(uid);
        continue;
      }
      if (!v.hidden && v.mode !== "classic") {
        active.push(v);
      }
    }
    if (map.size === 0) this.viewers.delete(groupId);
    return active;
  }

  isGroupPaused(groupId: string, now = this.now()): boolean {
    if (this.hasActiveSseClients && !this.hasActiveSseClients()) {
      // Only enforce SSE gate if at least one viewer didn't explicitly ping in test/local mode
      const active = this.activeViewersFor(groupId, now);
      if (active.length === 0) return true;
    }
    return this.activeViewersFor(groupId, now).length === 0;
  }

  /** Checks if an NPC or zone is inside at least one active viewer's viewport (never burn tokens off-screen). */
  isActorInViewport(groupId: string, employeeId: string, zone: TownZoneId, now = this.now()): boolean {
    const active = this.activeViewersFor(groupId, now);
    if (!active.length) return false;
    for (const v of active) {
      // If viewer didn't send zone/npc filters yet (initial snapshot load), allow full town.
      if (v.visibleZones.size === 0 && v.visibleNpcIds.size === 0) return true;
      if (v.visibleNpcIds.has(employeeId) || v.visibleZones.has(zone)) return true;
    }
    return false;
  }

  // -------------------------------------------------------------------------
  // Real Task & Reverse Quest Collectors (Read-Only Bridges)
  // -------------------------------------------------------------------------

  private async collectEmployeeTasks(groupId: string, employeeIds: string[]): Promise<Map<string, { active?: Task; attention?: Task; recentDone?: Task }>> {
    const out = new Map<string, { active?: Task; attention?: Task; recentDone?: Task }>();
    const allEmployees = await this.engine.employee.all();
    const byId = new Map(allEmployees.filter((e) => !e.deleting && !e.deleted).map((e) => [e.employeeId, e]));

    await Promise.all(
      employeeIds.map(async (empId) => {
        const emp = byId.get(empId);
        if (!emp) return;
        const state = await emp.state({ runs: false }).catch(() => undefined);
        if (!state) return;
        // Prefer tasks initiated in this group, but also reflect any live task of this employee so visuals never lie.
        const tasks = [...(state.tasks || [])].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        const inGroup = tasks.filter((t) => t.group?.groupId === groupId);
        const pool = inGroup.length ? [...inGroup, ...tasks.filter((t) => t.group?.groupId !== groupId)] : tasks;
        const attention = pool.find((t) => t.status === "waiting" || t.status === "approval");
        const active = pool.find((t) => t.status === "running" || t.status === "recovering" || t.status === "queued");
        const recentDone = pool.find((t) => t.status === "done");
        out.set(empId, { active, attention, recentDone });
      }),
    );
    return out;
  }

  private toTaskSummary(task: Task | undefined): TownTaskSummary | undefined {
    if (!task) return undefined;
    const rawTitle = String(task.title || task.text || "").replace(/\s+/g, " ").trim();
    const title = sanitizeTownText(rawTitle, 42) || "公会委托";
    return {
      taskId: task.id,
      status: task.status,
      title,
      needsAttention: task.status === "waiting" || task.status === "approval",
      ...(typeof task.progress?.summary === "string" ? { progressText: sanitizeTownText(task.progress.summary, 48) } : {}),
      updatedAt: Number(task.finishedAt || task.createdAt || Date.now()),
    };
  }

  private async collectReverseQuests(employeeIds: string[]): Promise<Map<string, TownReverseQuest[]>> {
    const out = new Map<string, TownReverseQuest[]>();
    if (!employeeIds.length) return out;
    const rawMap = await this.store.objectsByIds<EmployeeThoughtsState>(THOUGHTS_KIND, employeeIds);
    for (const [empId, state] of rawMap) {
      if (!state || state.version !== 1 || !Array.isArray(state.thoughts)) continue;
      const useful = state.thoughts
        .filter((t) => t && THOUGHT_KINDS[t.kind]?.useful)
        .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
        .map(
          (t): TownReverseQuest => ({
            thoughtId: t.id,
            kind: t.kind,
            text: t.text,
            ...(t.promptHint ? { promptHint: t.promptHint } : {}),
            ...(t.actionTarget ? { actionTarget: t.actionTarget } : {}),
            ...(t.actionLabel ? { actionLabel: t.actionLabel } : {}),
            createdAt: t.createdAt,
          }),
        );
      if (useful.length) out.set(empId, useful);
    }
    return out;
  }

  // -------------------------------------------------------------------------
  // Layer 1 Deterministic Evaluation (Hard Preemption > Utility AI)
  // -------------------------------------------------------------------------

  private computeNextWeather(
    current: TownWeatherId,
    moodWeathers: MoodWeatherId[],
    activeEvent: TownWorldEvent | null,
    townHour: number,
  ): TownWeatherId {
    if (activeEvent?.weatherOverride) return activeEvent.weatherOverride;
    if (!moodWeathers.length) return current === "storm_fog" ? "partly_cloudy" : current;
    const avgMoodScore =
      moodWeathers.reduce((sum, w) => sum + (WEATHER_SEVERITY[w] ?? 2), 0) / moodWeathers.length;
    const baseScore = current === "storm_fog" ? 2 : (WEATHER_SEVERITY[current as MoodWeatherId] ?? 2);
    // Ambient town weather rhythm gently nudged with 20% mood weather weight
    const ambient = 1.5 + Math.sin((townHour / 24) * Math.PI * 2) * 1.2;
    const blended = baseScore * 0.65 + ambient * 0.15 + avgMoodScore * 0.2;
    const idx = clamp(Math.round(blended), 0, WEATHER_BY_SCORE.length - 1);
    return WEATHER_BY_SCORE[idx];
  }

  private async evaluateNpcStep(input: {
    groupId: string;
    town: TownState;
    townHour: number;
    employeeId: string;
    sleeping: boolean;
    soul: EmployeeSoul;
    mood: { id: MoodId; valence: number; arousal: number };
    world: NpcWorldState;
    tasks?: { active?: Task; attention?: Task; recentDone?: Task };
    activeSideQuest?: TownSideQuest;
    hasTrophies: boolean;
    dtMs: number;
    now: number;
  }): Promise<{ changed: boolean; world: NpcWorldState }> {
    const { world, now, dtMs } = input;
    const prevZone = world.zone;
    const prevAct = world.activity;
    const prevPrio = world.priority;
    const prevCompanion = world.companionId;

    // Evolve 4 needs smoothly (scaled to real elapsed time)
    const dtMin = Math.min(60, Math.max(0, dtMs / 60_000));
    const n = world.needs;
    if (world.activity === "nap" || world.activity === "sleeping_mode") {
      n.energy = clamp(n.energy + dtMin * 4.5, 0, 100);
    } else if (world.activity === "work_desk") {
      n.energy = clamp(n.energy - dtMin * 1.8, 0, 100);
      n.focus = clamp(n.focus - dtMin * 1.1, 0, 100);
    } else {
      n.energy = clamp(n.energy - dtMin * 0.45, 0, 100);
    }
    if (world.activity === "sit_coffee" || world.activity === "chat_pair") {
      n.social = clamp(n.social + dtMin * 3.8, 0, 100);
      n.energy = clamp(n.energy + dtMin * 1.2, 0, 100);
    } else {
      n.social = clamp(n.social - dtMin * 0.7, 0, 100);
    }
    if (world.activity === "read_memory" || world.activity === "inspect_board") {
      n.curiosity = clamp(n.curiosity + dtMin * 3.2, 0, 100);
      n.focus = clamp(n.focus + dtMin * 1.4, 0, 100);
    } else {
      n.curiosity = clamp(n.curiosity - dtMin * 0.5, 0, 100);
    }

    // Expire temporary locks
    const talkUntil = this.talkingLocks.get(input.employeeId) || 0;
    if (talkUntil > 0 && talkUntil <= now) this.talkingLocks.delete(input.employeeId);
    const watchKey = `${input.groupId}:${input.employeeId}`;
    const watchUntil = this.boardWatchLocks.get(watchKey) || 0;
    if (watchUntil > 0 && watchUntil <= now) this.boardWatchLocks.delete(watchKey);
    const encLock = this.encounterLocks.get(watchKey);
    if (encLock && encLock.until <= now) this.encounterLocks.delete(watchKey);
    const cheerUntil = this.cheerLocks.get(input.employeeId) || 0;
    if (cheerUntil > 0 && cheerUntil <= now) this.cheerLocks.delete(input.employeeId);
    if (world.chatIntent && world.chatIntent.until <= now) world.chatIntent = undefined;

    let nextZone: TownZoneId = world.zone;
    let nextAct: NpcActivity = world.activity;
    let nextPrio: NpcPriority = "autonomous";
    let nextSlot: string | undefined = world.slotId;
    let nextCompanion: string | undefined = undefined;

    // --- HARD PREEMPTION HIERARCHY (NEVER overridden by Utility AI) ---
    if (input.sleeping) {
      nextPrio = "sleeping";
      nextZone = "residence";
      nextAct = "sleeping_mode";
      nextSlot = semanticSlotId("residence", "sleeping_mode", input.employeeId);
    } else if (input.tasks?.attention) {
      nextPrio = "task_attention";
      nextZone = "plaza";
      nextAct = "alert_help";
      nextSlot = semanticSlotId("plaza", "alert_help", input.employeeId);
    } else if (input.tasks?.active) {
      nextPrio = "task_running";
      const isExpedition = /browser|网页|抓取|巡检|站点/i.test(input.tasks.active.text || "");
      nextZone = isExpedition ? "gate" : "workshop";
      const justStarted = world.activeTaskId !== input.tasks.active.id && now - (input.tasks.active.createdAt || 0) < 15_000;
      nextAct = justStarted ? "carry_depart" : "work_desk";
      nextSlot = semanticSlotId(nextZone, nextAct, input.employeeId);
    } else if (talkUntil > now) {
      nextPrio = "talking_to_player";
      nextZone = world.zone;
      nextAct = "talking_to_player";
      nextSlot = world.slotId;
    } else if (cheerUntil > now) {
      nextPrio = "autonomous";
      nextZone = "plaza";
      nextAct = "cheer_deliver";
      nextSlot = semanticSlotId("plaza", "cheer_deliver", input.employeeId);
    } else if (watchUntil > now) {
      nextPrio = "board_watch";
      nextZone = "guild_board";
      nextAct = "inspect_board";
      nextSlot = semanticSlotId("guild_board", "inspect_board", input.employeeId);
    } else if (input.activeSideQuest) {
      // B-track side quests NEVER use alert_help (strictly reserved for real waiting/approval tasks!)
      nextPrio = "side_quest";
      nextZone = input.activeSideQuest.zone;
      nextAct = input.activeSideQuest.status === "awaiting_choice" ? "idle" : "stroll";
      nextSlot = semanticSlotId(nextZone, nextAct, input.employeeId);
    } else if (encLock && encLock.until > now) {
      nextPrio = "encounter";
      nextZone = encLock.zone;
      nextAct = "chat_pair";
      nextCompanion = encLock.companionId;
      nextSlot = semanticSlotId(nextZone, "chat_pair", input.employeeId);
    } else if (world.chatIntent && world.chatIntent.until > now) {
      nextPrio = "autonomous";
      nextZone = world.chatIntent.zone;
      nextAct = world.chatIntent.activity;
      nextSlot = semanticSlotId(nextZone, nextAct, input.employeeId);
    } else {
      // Autonomous Utility AI: re-evaluate every ~35s or whenever returning from a preempted state
      const shouldReeval = prevPrio !== "autonomous" || now - world.lastMovedAt >= 35_000;
      if (shouldReeval) {
        const picked = selectAutonomousIntent({
          employeeId: input.employeeId,
          soul: input.soul,
          mood: input.mood.id,
          moodValence: input.mood.valence,
          moodArousal: input.mood.arousal,
          needs: world.needs,
          townHour: input.townHour,
          weather: input.town.weather,
          activeEvent: input.town.activeEvent,
          hasTrophies: input.hasTrophies,
        });
        nextZone = picked.zone;
        nextAct = picked.activity;
        nextSlot = picked.slotId;
      } else {
        nextZone = world.zone;
        nextAct = world.activity;
        nextSlot = world.slotId;
      }
    }

    const currentTask = input.tasks?.attention || input.tasks?.active;
    world.activeTaskId = currentTask?.id;
    world.activeTaskStatus = currentTask?.status;

    const changed =
      nextZone !== prevZone ||
      nextAct !== prevAct ||
      nextPrio !== prevPrio ||
      nextCompanion !== prevCompanion;

    if (changed) {
      world.zone = nextZone;
      world.activity = nextAct;
      world.priority = nextPrio;
      world.slotId = nextSlot;
      world.companionId = nextCompanion;
      world.stateVersion += 1;
      world.lastMovedAt = now;
    }
    world.updatedAt = now;
    return { changed, world };
  }

  // -------------------------------------------------------------------------
  // Main 5-Second Tick Loop (Active Groups Only)
  // -------------------------------------------------------------------------

  async tickAllActive(): Promise<void> {
    if (this.closed || this.ticking) return;
    this.ticking = true;
    try {
      const now = this.now();
      const groupIds = [...this.viewers.keys()];
      for (const groupId of groupIds) {
        if (this.closed) break;
        if (this.isGroupPaused(groupId, now)) continue;
        await this.tickGroup(groupId, now).catch(() => {});
      }
    } finally {
      this.ticking = false;
    }
  }

  async tickGroup(groupId: string, now = this.now()): Promise<{ intents: NpcIntentUpdate[]; town: TownState } | undefined> {
    const group = await this.engine.groups.get(groupId);
    if (!group || !group.employees.length) return undefined;

    const town = await this.ensureTownState(groupId, now);
    const dtMs = Math.max(0, Math.min(60_000, now - (town.lastActiveAt || now)));
    const clock = computeTownClock(town.clockAnchorMs, now, town.dayCycleMs);

    // Expire finished world event
    let eventChanged = false;
    if (town.activeEvent && town.activeEvent.endsAt <= now) {
      town.activeEvent = null;
      eventChanged = true;
    }

    const people = await this.engine.groups.people(group);
    const employees = people.filter((p) => p.kind === "employee");
    const empIds = employees.map((e) => e.id);

    const [taskMap, reverseMap, trophies, sideQuests] = await Promise.all([
      this.collectEmployeeTasks(groupId, empIds),
      this.collectReverseQuests(empIds),
      this.loadTrophyShelf(groupId),
      this.loadGroupSideQuests(groupId),
    ]);

    const activeSideQuestByEmp = new Map<string, TownSideQuest>();
    for (const q of sideQuests) {
      if (q.status === "completed") continue;
      for (const eid of q.assignedEmployeeIds) activeSideQuestByEmp.set(eid, q);
    }

    const worlds: Array<{ emp: (typeof employees)[number]; soul: EmployeeSoul; mood: ReturnType<typeof resolveEffectiveMood>; world: NpcWorldState }> = [];
    const moodWeathers: MoodWeatherId[] = [];
    const intents: NpcIntentUpdate[] = [];

    for (const emp of employees) {
      const [soul, world] = await Promise.all([
        ensureSoul(this.store, emp.id, now),
        this.ensureNpcWorld(groupId, emp.id, now),
      ]);
      const mood = resolveEffectiveMood(soul, undefined, now);
      const weather = moodToWeather(mood.id);
      if (!emp.sleeping) moodWeathers.push(weather);

      const res = await this.evaluateNpcStep({
        groupId,
        town,
        townHour: clock.townHour,
        employeeId: emp.id,
        sleeping: Boolean(emp.sleeping),
        soul,
        mood,
        world,
        tasks: taskMap.get(emp.id),
        activeSideQuest: activeSideQuestByEmp.get(emp.id),
        hasTrophies: trophies.trophies.length > 0,
        dtMs,
        now,
      });

      if (res.changed) {
        await this.saveNpcWorld(res.world);
        const taskInfo = taskMap.get(emp.id);
        intents.push({
          employeeId: emp.id,
          zone: res.world.zone,
          slotId: res.world.slotId,
          activity: res.world.activity,
          priority: res.world.priority,
          stateVersion: res.world.stateVersion,
          ...(res.world.companionId ? { companionId: res.world.companionId } : {}),
          moodWeather: weather,
          task: this.toTaskSummary(taskInfo?.attention || taskInfo?.active) ?? null,
          reverseQuest: reverseMap.get(emp.id)?.[0] ?? null,
        });
      }
      worlds.push({ emp, soul, mood, world: res.world });
    }

    // Update town mood-weather micro-ecology every ~2 minutes
    const prevWeather = town.weather;
    if (now - town.weatherUpdatedAt >= 120_000 || eventChanged) {
      town.weather = this.computeNextWeather(town.weather, moodWeathers, town.activeEvent, clock.townHour);
      town.weatherUpdatedAt = now;
    }

    town.lastActiveAt = now;
    town.updatedAt = now;
    await this.store.save(TOWN_STATE_KIND, `g:${groupId}`, town);

    if (eventChanged || town.weather !== prevWeather) {
      this.engine.emit({
        type: "town_event",
        data: {
          groupId,
          event: town.activeEvent,
          weather: town.weather,
          townHour: clock.townHour,
          townDay: clock.townDay,
          dayPhase: clock.dayPhase,
          layoutSeed: town.layoutSeed ?? 0,
        },
      });
    }

    if (intents.length > 0) {
      this.engine.emit({
        type: "npc_intent",
        data: {
          groupId,
          townHour: clock.townHour,
          townDay: clock.townDay,
          dayPhase: clock.dayPhase,
          weather: town.weather,
          intents,
        },
      });
    }

    // Layer 2 Trigger: Encounter Matcher & Street Bubbles (ONLY if viewer active and NOT paused!)
    const paused = this.isGroupPaused(groupId, now);
    if (!paused) {
      void this.maybeTriggerSpontaneousDrama(group, town, clock.townHour, worlds, now).catch(() => {});
      // Online full-day Chronicle check (>= 4 real hours since last chronicle & new town day)
      if (
        clock.townDay > town.lastChronicleTownDay &&
        town.lastChronicleAt > 0 &&
        now - town.lastChronicleAt >= this.opts.chronicleMinIntervalMs
      ) {
        void this.generateChronicleForGroup(group, town, clock.townDay, undefined, now).catch(() => {});
      }
    }

    return { intents, town };
  }

  private async maybeTriggerSpontaneousDrama(
    group: Group,
    town: TownState,
    townHour: number,
    worlds: Array<{ emp: { id: string; name: string; sleeping?: boolean }; soul: EmployeeSoul; mood: { id: MoodId }; world: NpcWorldState }>,
    now: number,
  ): Promise<void> {
    const free = worlds.filter(
      (w) =>
        !w.emp.sleeping &&
        w.world.priority === "autonomous" &&
        w.world.activity !== "nap" &&
        this.isActorInViewport(group.id, w.emp.id, w.world.zone, now),
    );
    if (!free.length) return;

    // 1) Try Encounter Matcher: 2 free NPCs in the same zone (or pull a sociable peer into tavern/plaza)
    const eligibleForEncounter = free.filter((w) => now - w.world.lastEncounterAt >= this.opts.encounterCooldownMs);
    if (eligibleForEncounter.length >= 2) {
      let pair: [typeof eligibleForEncounter[number], typeof eligibleForEncounter[number]] | undefined;
      for (let i = 0; i < eligibleForEncounter.length && !pair; i++) {
        for (let j = i + 1; j < eligibleForEncounter.length; j++) {
          if (eligibleForEncounter[i].world.zone === eligibleForEncounter[j].world.zone) {
            pair = [eligibleForEncounter[i], eligibleForEncounter[j]];
            break;
          }
        }
      }
      // If none share a zone yet, gently invite a sociable peer to join someone at tavern/plaza
      if (!pair) {
        const host = eligibleForEncounter.find((w) => w.world.zone === "tavern" || w.world.zone === "plaza");
        const guest = host && eligibleForEncounter.find((w) => w.emp.id !== host.emp.id && w.soul.baseline.sociability >= 0.45);
        if (host && guest) {
          guest.world.zone = host.world.zone;
          pair = [host, guest];
        }
      }

      if (pair) {
        const [a, b] = pair;
        const zone = a.world.zone;
        const lockUntil = now + 22_000;
        this.encounterLocks.set(`${group.id}:${a.emp.id}`, { until: lockUntil, companionId: b.emp.id, zone });
        this.encounterLocks.set(`${group.id}:${b.emp.id}`, { until: lockUntil, companionId: a.emp.id, zone });

        a.world.activity = "chat_pair";
        a.world.priority = "encounter";
        a.world.companionId = b.emp.id;
        a.world.stateVersion += 1;
        a.world.lastEncounterAt = now;
        b.world.zone = zone;
        b.world.activity = "chat_pair";
        b.world.priority = "encounter";
        b.world.companionId = a.emp.id;
        b.world.stateVersion += 1;
        b.world.lastEncounterAt = now;

        await Promise.all([this.saveNpcWorld(a.world), this.saveNpcWorld(b.world)]);

        const clock = computeTownClock(town.clockAnchorMs, now, town.dayCycleMs);
        this.engine.emit({
          type: "npc_intent",
          data: {
            groupId: group.id,
            townHour: clock.townHour,
            townDay: clock.townDay,
            dayPhase: clock.dayPhase,
            weather: town.weather,
            intents: [
              {
                employeeId: a.emp.id,
                zone,
                slotId: a.world.slotId,
                activity: "chat_pair",
                priority: "encounter",
                stateVersion: a.world.stateVersion,
                companionId: b.emp.id,
              },
              {
                employeeId: b.emp.id,
                zone,
                slotId: b.world.slotId,
                activity: "chat_pair",
                priority: "encounter",
                stateVersion: b.world.stateVersion,
                companionId: a.emp.id,
              },
            ],
          },
        });

        const [epA, epB] = await Promise.all([
          getEpisodicEntries(this.store, a.emp.id, { now, groupId: group.id, limit: 1 }),
          getEpisodicEntries(this.store, b.emp.id, { now, groupId: group.id, limit: 1 }),
        ]);

        await this.drama.generateEncounter({
          groupId: group.id,
          town,
          townHour,
          actorA: { employeeId: a.emp.id, name: a.emp.name, soul: a.soul, mood: a.mood.id, world: a.world, recentNote: epA[0]?.summary },
          actorB: { employeeId: b.emp.id, name: b.emp.name, soul: b.soul, mood: b.mood.id, world: b.world, recentNote: epB[0]?.summary },
          paused: this.isGroupPaused(group.id, now),
          userId: group.creatorId,
          verifyState: (expected) => this.verifyStateVersions(group.id, expected),
          onTokensUsed: (tokens) => this.recordDramaTokens(group.id, tokens),
        });
        return;
      }
    }

    // 2) Otherwise trigger a solo street bubble for an eligible visible NPC
    const speaker = free.find((w) => now - w.world.lastBubbleAt >= 40_000);
    if (!speaker) return;
    speaker.world.lastBubbleAt = now;
    await this.saveNpcWorld(speaker.world);
    const recent = await getEpisodicEntries(this.store, speaker.emp.id, { now, groupId: group.id, limit: 1 });
    await this.drama.generateStreetBubble({
      groupId: group.id,
      town,
      townHour,
      actor: {
        employeeId: speaker.emp.id,
        name: speaker.emp.name,
        soul: speaker.soul,
        mood: speaker.mood.id,
        world: speaker.world,
        recentNote: recent[0]?.summary,
      },
      paused: this.isGroupPaused(group.id, now),
      userId: group.creatorId,
      verifyState: (expected) => this.verifyStateVersions(group.id, expected),
      onTokensUsed: (tokens) => this.recordDramaTokens(group.id, tokens),
    });
  }

  /** Optimistic concurrency check: returns false if ANY participant changed stateVersion or entered hard preemption. */
  async verifyStateVersions(groupId: string, expected: Record<string, number>): Promise<boolean> {
    for (const [empId, expectedVer] of Object.entries(expected)) {
      const current = await this.store.object<NpcWorldState>(NPC_WORLD_STATE_KIND, `g:${groupId}:${empId}`);
      if (!current) return false;
      if (current.stateVersion !== expectedVer) return false;
      if (HARD_PREEMPTED_PRIORITIES.has(current.priority)) return false;
      if (this.talkingLocks.has(empId) && (this.talkingLocks.get(empId) || 0) > this.now()) return false;
    }
    return true;
  }

  // -------------------------------------------------------------------------
  // Offline Fast-Forward Catch-Up (<20ms) + 《织星镇晨报》
  // -------------------------------------------------------------------------

  async fastForwardOfflineIfNeeded(group: Group, town: TownState, now = this.now()): Promise<TownChronicle | undefined> {
    const offlineMs = now - (town.lastActiveAt || now);
    if (offlineMs < this.opts.offlineThresholdMs) return undefined;
    const offlineHours = offlineMs / 3_600_000;
    const clock = computeTownClock(town.clockAnchorMs, now, town.dayCycleMs);

    const people = await this.engine.groups.people(group);
    const employees = people.filter((p) => p.kind === "employee");
    const trophies = await this.loadTrophyShelf(group.id);

    // Deterministic <20ms fast-forward of all NPC needs & realistic positions for current townHour
    for (const emp of employees) {
      const [soul, world] = await Promise.all([
        ensureSoul(this.store, emp.id, now),
        this.ensureNpcWorld(group.id, emp.id, now),
      ]);
      const mood = resolveEffectiveMood(soul, undefined, now);
      if (emp.sleeping) {
        world.zone = "residence";
        world.activity = "sleeping_mode";
        world.priority = "sleeping";
      } else {
        // Restore needs realistically over offline hours
        world.needs = {
          energy: clamp(65 + (stableHash(`${emp.id}:${clock.townDay}:e`) % 28), 30, 98),
          social: clamp(45 + (stableHash(`${emp.id}:${clock.townDay}:s`) % 40), 20, 95),
          focus: clamp(55 + (stableHash(`${emp.id}:${clock.townDay}:f`) % 35), 25, 95),
          curiosity: clamp(50 + (stableHash(`${emp.id}:${clock.townDay}:c`) % 40), 25, 95),
        };
        const picked = selectAutonomousIntent({
          employeeId: emp.id,
          soul,
          mood: mood.id,
          moodValence: mood.valence,
          moodArousal: mood.arousal,
          needs: world.needs,
          townHour: clock.townHour,
          weather: town.weather,
          activeEvent: town.activeEvent,
          hasTrophies: trophies.trophies.length > 0,
          seed: clock.townDay,
        });
        world.zone = picked.zone;
        world.activity = picked.activity;
        world.slotId = picked.slotId;
        world.priority = "autonomous";
      }
      world.stateVersion += 1;
      world.lastMovedAt = now;
      world.updatedAt = now;
      await this.saveNpcWorld(world);
    }

    town.lastActiveAt = now;
    await this.store.save(TOWN_STATE_KIND, `g:${group.id}`, town);

    if (now - town.lastChronicleAt < 60_000) return undefined;
    return await this.generateChronicleForGroup(group, town, clock.townDay, offlineHours, now);
  }

  async generateChronicleForGroup(
    group: Group,
    town: TownState,
    townDay: number,
    offlineHours?: number,
    now = this.now(),
  ): Promise<TownChronicle> {
    const people = await this.engine.groups.people(group);
    const employees = people.filter((p) => p.kind === "employee");
    const [existingChronicles, rumors, trophies, sideQuests] = await Promise.all([
      listChronicles(this.store, group.id, 30),
      loadRumorBoard(this.store, group.id, now),
      this.loadTrophyShelf(group.id),
      this.loadGroupSideQuests(group.id),
    ]);
    const issueNumber = (existingChronicles[0]?.issueNumber || 0) + 1;
    const nameById = new Map(employees.map((e) => [e.id, e.name]));

    const skeletons: Array<{
      kind: "work" | "social" | "event" | "quirk" | "side_quest";
      zone: TownZoneId;
      involvedEmployeeIds: string[];
      involvedNames: string[];
      fact: string;
    }> = [];

    // 1) Recent work trophies
    for (const tr of trophies.trophies.slice(-2)) {
      const ids = tr.employeeIds.filter((id) => nameById.has(id));
      skeletons.push({
        kind: "work",
        zone: "trophy_shelf",
        involvedEmployeeIds: ids.length ? ids : employees.slice(0, 1).map((e) => e.id),
        involvedNames: (ids.length ? ids : employees.slice(0, 1).map((e) => e.id)).map((id) => nameById.get(id) || "市民"),
        fact: `把新纪念物「${tr.title}」摆进了镇史纪念架`,
      });
    }

    // 2) Active rumors
    for (const rm of rumors.rumors.slice(-2)) {
      const holderIds = Object.keys(rm.holders).filter((id) => nameById.has(id)).slice(0, 2);
      const ids = holderIds.length ? holderIds : employees.slice(0, 2).map((e) => e.id);
      skeletons.push({
        kind: "social",
        zone: "tavern",
        involvedEmployeeIds: ids,
        involvedNames: ids.map((id) => nameById.get(id) || "市民"),
        fact: `在星辉酒馆聊起一则全镇热议的传闻：「${rm.currentText}」`,
      });
    }

    // 3) Completed side quests
    const doneQuest = sideQuests.find((q) => q.status === "completed");
    if (doneQuest) {
      const ids = doneQuest.assignedEmployeeIds.filter((id) => nameById.has(id));
      skeletons.push({
        kind: "side_quest",
        zone: doneQuest.zone,
        involvedEmployeeIds: ids.length ? ids : employees.slice(0, 1).map((e) => e.id),
        involvedNames: (ids.length ? ids : employees.slice(0, 1).map((e) => e.id)).map((id) => nameById.get(id) || "市民"),
        fact: `圆满解决了奇遇「${doneQuest.title}」`,
      });
    }

    // 4) Pad up to 3 lively town daily items if needed
    const fallbackScenes: Array<{ zone: TownZoneId; fact: string; kind: "social" | "quirk" }> = [
      { zone: "tavern", fact: "在星辉酒馆露天座围绕深烘手冲和冰美式展开了友好辩论", kind: "social" },
      { zone: "guild_board", fact: "早早守在公会公告板前整理起旧悬赏纸", kind: "quirk" },
      { zone: "plaza", fact: "在喷泉广场喂鸽子时顺手记下了一串新灵感", kind: "quirk" },
    ];
    let padIdx = 0;
    while (skeletons.length < 3 && employees.length > 0) {
      const pickA = employees[padIdx % employees.length];
      const pickB = employees.length > 1 ? employees[(padIdx + 1) % employees.length] : undefined;
      const sc = fallbackScenes[padIdx % fallbackScenes.length];
      const ids = pickB ? [pickA.id, pickB.id] : [pickA.id];
      skeletons.push({
        kind: sc.kind,
        zone: sc.zone,
        involvedEmployeeIds: ids,
        involvedNames: ids.map((id) => nameById.get(id) || "市民"),
        fact: sc.fact,
      });
      padIdx++;
    }

    const chronicle = await this.drama.generateChronicle({
      groupId: group.id,
      groupName: group.name,
      town,
      issueNumber,
      townDay,
      offlineHours,
      skeletons: skeletons.slice(0, 5),
      paused: false,
      userId: group.creatorId,
      onTokensUsed: (tokens) => this.recordDramaTokens(group.id, tokens),
    });

    town.lastChronicleAt = now;
    town.lastChronicleTownDay = townDay;
    town.latestChronicleId = chronicle.id;
    town.updatedAt = now;
    await this.store.save(TOWN_STATE_KIND, `g:${group.id}`, town);
    return chronicle;
  }

  // -------------------------------------------------------------------------
  // Public REST API Actions
  // -------------------------------------------------------------------------

  async getSnapshot(viewer: Viewer, groupId: string): Promise<TownSnapshot> {
    const now = this.now();
    const group = await this.engine.groups.mine(viewer, groupId);
    // Register active town presence on snapshot open (unless already explicitly classic/hidden)
    const existingViewer = this.viewers.get(groupId)?.get(viewer.id);
    if (!existingViewer) {
      this.reportViewport(viewer.id, groupId, { mode: "town", hidden: false });
    } else {
      existingViewer.updatedAt = now;
    }

    const town = await this.ensureTownState(groupId, now);
    await this.fastForwardOfflineIfNeeded(group, town, now).catch(() => {});

    const clock = computeTownClock(town.clockAnchorMs, now, town.dayCycleMs);
    const people = await this.engine.groups.people(group);
    const employees = people.filter((p) => p.kind === "employee");
    const empIds = employees.map((e) => e.id);

    const [weathers, taskMap, reverseMap, bonds, rumorBoard, trophyShelf, sideQuests, tavernTopics, chronicles, readMark, hasModel] =
      await Promise.all([
        employeeMoodWeathers(this.store, employees, viewer.id, now).catch(() => new Map<string, MoodWeatherId>()),
        this.collectEmployeeTasks(groupId, empIds),
        this.collectReverseQuests(empIds),
        listGroupNpcBonds(this.store, groupId),
        loadRumorBoard(this.store, groupId, now),
        this.loadTrophyShelf(groupId),
        this.loadGroupSideQuests(groupId),
        listTavernTopics(this.store, groupId),
        listChronicles(this.store, groupId, 1),
        this.store.object<{ issueId: string }>(TOWN_CHRONICLE_READ_KIND, `${viewer.id}:${groupId}`),
        this.drama.hasLightweightModel(),
      ]);

    const activeSideQuestByEmp = new Map<string, TownSideQuest>();
    for (const q of sideQuests) {
      if (q.status === "completed") continue;
      for (const eid of q.assignedEmployeeIds) activeSideQuestByEmp.set(eid, q);
    }

    const npcs: TownNpcSnapshot[] = [];
    for (const emp of employees) {
      const [soul, world] = await Promise.all([
        ensureSoul(this.store, emp.id, now),
        this.ensureNpcWorld(groupId, emp.id, now),
      ]);
      const mood = resolveEffectiveMood(soul, undefined, now);
      const step = await this.evaluateNpcStep({
        groupId,
        town,
        townHour: clock.townHour,
        employeeId: emp.id,
        sleeping: Boolean(emp.sleeping),
        soul,
        mood,
        world,
        tasks: taskMap.get(emp.id),
        activeSideQuest: activeSideQuestByEmp.get(emp.id),
        hasTrophies: trophyShelf.trophies.length > 0,
        dtMs: 0,
        now,
      });
      if (step.changed) await this.saveNpcWorld(step.world);

      const tasks = taskMap.get(emp.id);
      const taskSummary = this.toTaskSummary(tasks?.attention || tasks?.active);
      const reverseQuest = reverseMap.get(emp.id)?.[0];

      npcs.push({
        employeeId: emp.id,
        name: emp.name,
        avatar: emp.avatar,
        ownerId: emp.ownerId || "",
        mine: emp.ownerId === viewer.id,
        sleeping: Boolean(emp.sleeping),
        moodWeather: weathers.get(emp.id) || moodToWeather(mood.id),
        zone: step.world.zone,
        slotId: step.world.slotId,
        activity: step.world.activity,
        priority: step.world.priority,
        stateVersion: step.world.stateVersion,
        ...(step.world.companionId ? { companionId: step.world.companionId } : {}),
        ...(taskSummary ? { task: taskSummary } : {}),
        ...(reverseQuest ? { reverseQuest } : {}),
      });
    }

    // Zero-number public bond summaries!
    const bondViews: TownBondView[] = bonds.map((b) => ({
      pair: b.pair,
      tag: b.tag,
      impressions: Object.fromEntries(Object.entries(b.views).map(([eid, v]) => [eid, v.impression])),
      recentMoment: b.sharedHistory.at(-1)?.summary,
      updatedAt: b.updatedAt,
    }));

    const rumorViews: TownRumorView[] = rumorBoard.rumors
      .slice()
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((r) => ({
        id: r.id,
        flavorTag: r.flavorTag,
        currentText: r.currentText,
        hop: r.maxHopReached,
        ...(r.subjectEmployeeId ? { subjectEmployeeId: r.subjectEmployeeId } : {}),
        holderIds: Object.keys(r.holders),
        updatedAt: r.updatedAt,
      }));

    const latestChronicle = chronicles[0] || null;
    const unreadChronicle = !!latestChronicle && readMark?.issueId !== latestChronicle.id;
    const paused = this.isGroupPaused(groupId, now);

    return {
      groupId: group.id,
      groupName: group.name,
      serverTime: now,
      town: {
        groupId: group.id,
        townHour: clock.townHour,
        townDay: clock.townDay,
        dayPhase: clock.dayPhase,
        dayCycleMs: town.dayCycleMs,
        weather: town.weather,
        vividness: town.vividness,
        showResidents: town.showResidents,
        residentMode: town.residentMode || (town.showResidents ? "auto" : "off"),
        layoutSeed: town.layoutSeed ?? 0,
        activeEvent: town.activeEvent,
        budget: this.drama.governor.budgetStatus(town, { hasLightweightModel: hasModel, paused, now }),
      },
      npcs,
      bonds: bondViews,
      rumors: rumorViews,
      trophies: trophyShelf.trophies,
      sideQuests,
      tavernTopics,
      latestChronicle,
      unreadChronicle,
    };
  }

  async updateSettings(
    viewer: Viewer,
    groupId: string,
    patch: Partial<Record<keyof TownSettingsPatch, unknown>>,
  ): Promise<TownSnapshot["town"]> {
    const now = this.now();
    await this.engine.groups.mine(viewer, groupId);
    assert(viewer.role !== "viewer", "只读账号不能修改小镇设置");
    let layoutChanged = false;
    const town = await this.store.transaction(async () => {
      const current = await this.ensureTownState(groupId, now);
      if (patch.vividness !== undefined) {
        assert(isVividnessTier(patch.vividness), "不支持的鲜活度档位（需为 off / eco / standard / vivid）");
        current.vividness = patch.vividness;
        current.budget = normalizeBudgetLedger(current.budget, current.vividness, now);
      }
      if (patch.residentMode !== undefined) {
        assert(isResidentMode(patch.residentMode), "不支持的原住民模式（需为 auto / all / off）");
        current.residentMode = patch.residentMode;
        current.showResidents = patch.residentMode !== "off";
      } else if (patch.showResidents !== undefined) {
        current.showResidents = Boolean(patch.showResidents);
        current.residentMode = current.showResidents ? (current.residentMode === "all" ? "all" : "auto") : "off";
      }
      if (patch.randomizeLayout === true) {
        const prevSeed = current.layoutSeed ?? 0;
        const nextSeed = pickNextDistinctLayoutSeed(groupId, prevSeed);
        current.layoutSeed = nextSeed;
        layoutChanged = nextSeed !== prevSeed;
      } else if (patch.layoutSeed !== undefined) {
        assert(
          typeof patch.layoutSeed === "number" && Number.isFinite(patch.layoutSeed),
          "户型种子必须为有效数字",
        );
        const nextSeed = normalizeLayoutSeed(patch.layoutSeed, 0);
        if (nextSeed !== (current.layoutSeed ?? 0)) layoutChanged = true;
        current.layoutSeed = nextSeed;
      }
      current.updatedAt = now;
      await this.store.save(TOWN_STATE_KIND, `g:${groupId}`, current);
      return current;
    });
    const clock = computeTownClock(town.clockAnchorMs, now, town.dayCycleMs);
    if (layoutChanged) {
      this.engine.emit({
        type: "town_event",
        data: {
          groupId,
          event: town.activeEvent,
          weather: town.weather,
          townHour: clock.townHour,
          townDay: clock.townDay,
          dayPhase: clock.dayPhase,
          layoutSeed: town.layoutSeed ?? 0,
        },
      });
    }
    const hasModel = await this.drama.hasLightweightModel();
    return {
      groupId,
      townHour: clock.townHour,
      townDay: clock.townDay,
      dayPhase: clock.dayPhase,
      dayCycleMs: town.dayCycleMs,
      weather: town.weather,
      vividness: town.vividness,
      showResidents: town.showResidents,
      residentMode: town.residentMode || (town.showResidents ? "auto" : "off"),
      layoutSeed: town.layoutSeed ?? 0,
      activeEvent: town.activeEvent,
      budget: this.drama.governor.budgetStatus(town, {
        hasLightweightModel: hasModel,
        paused: this.isGroupPaused(groupId, now),
        now,
      }),
    };
  }

  /**
   * Guild Notice Board post:
   * - 0ms gather reaction (`board_reactions` phase="gather") for nearby idle NPCs
   * - Delegates 100% to existing `engine.groups.send` (so `narrator.ts` auto-routing or `@` direct assign works natively!)
   * - Triggers `board_reactions` (phase="routed") once routing settles.
   */
  async postToBoard(
    viewer: Viewer,
    groupId: string,
    input: {
      text: string;
      targetEmployeeIds?: string[];
      images?: any[];
      files?: any[];
      quote?: any;
      clientMessageId?: string;
    },
  ): Promise<{ seq?: number; duplicate?: boolean; targetEmployeeIds: string[]; gatherReaction: BoardReactionPayload }> {
    const now = this.now();
    const group = await this.engine.groups.mine(viewer, groupId);
    assert(viewer.role !== "viewer", "只读账号不能在公告板发布任务");

    const rawText = String(input.text || "").trim();
    assert(rawText.length > 0 || input.images?.length || input.files?.length, "悬赏内容不能为空");

    const people = await this.engine.groups.people(group);
    const employees = people.filter((p) => p.kind === "employee" && !p.sleeping);
    const empById = new Map(employees.map((e) => [e.id, e]));

    const explicitIds = Array.isArray(input.targetEmployeeIds)
      ? [...new Set(input.targetEmployeeIds.filter((id): id is string => typeof id === "string" && empById.has(id)))]
      : [];

    // Prefix @mentions if user dragged/picked direct targets and didn't already write @Name
    let finalText = rawText;
    if (explicitIds.length > 0) {
      const missingPrefixes = explicitIds
        .map((eid) => empById.get(eid)!.name)
        .filter((name) => !finalText.includes(`@${name}`))
        .map((name) => `@${name}`);
      if (missingPrefixes.length) {
        finalText = `${missingPrefixes.join(" ")} ${finalText}`.trim();
      }
    }

    // 0ms immediate gather reaction (ZERO LLM tokens!)
    const town = await this.ensureTownState(groupId, now);
    const clock = computeTownClock(town.clockAnchorMs, now, town.dayCycleMs);
    const gatherCandidates = employees.slice(0, 5);
    const gatherItems: BoardReactionItem[] = [];
    const gatherIntents: NpcIntentUpdate[] = [];
    const quickEmotes: Array<BoardReactionItem["emote"]> = ["fire", "idea", "question", "sparkle"];

    for (let i = 0; i < gatherCandidates.length; i++) {
      const emp = gatherCandidates[i];
      const world = await this.ensureNpcWorld(groupId, emp.id, now);
      const isDirect = explicitIds.includes(emp.id);
      if (!HARD_PREEMPTED_PRIORITIES.has(world.priority)) {
        this.boardWatchLocks.set(`${groupId}:${emp.id}`, now + 18_000);
        world.zone = "guild_board";
        world.activity = isDirect ? "carry_depart" : "inspect_board";
        world.priority = "board_watch";
        world.slotId = semanticSlotId("guild_board", world.activity, emp.id, i);
        world.stateVersion += 1;
        world.lastMovedAt = now;
        world.updatedAt = now;
        await this.saveNpcWorld(world);
        gatherIntents.push({
          employeeId: emp.id,
          zone: world.zone,
          slotId: world.slotId,
          activity: world.activity,
          priority: world.priority,
          stateVersion: world.stateVersion,
        });
      }
      gatherItems.push({
        employeeId: emp.id,
        employeeName: emp.name,
        picked: isDirect,
        emote: isDirect ? "fire" : quickEmotes[i % quickEmotes.length],
        zone: "guild_board",
        delayMs: i * 160,
        stateVersion: world.stateVersion,
      });
    }

    if (gatherIntents.length) {
      this.engine.emit({
        type: "npc_intent",
        data: {
          groupId,
          townHour: clock.townHour,
          townDay: clock.townDay,
          dayPhase: clock.dayPhase,
          weather: town.weather,
          intents: gatherIntents,
        },
      });
    }

    const gatherReaction: BoardReactionPayload = {
      id: newId("brg"),
      groupId,
      promptExcerpt: sanitizeTownText(rawText, 48) || "新公会悬赏",
      phase: "gather",
      items: gatherItems,
      createdAt: now,
    };
    this.engine.emit({ type: "board_reactions", data: { groupId, reactions: gatherReaction } });

    // Delegate to existing group chat send (reuses groups.ts + narrator.ts seamlessly!)
    const sent = await this.engine.groups.send(viewer, groupId, {
      text: finalText,
      images: input.images,
      files: input.files,
      quote: input.quote,
      clientMessageId: input.clientMessageId,
    });

    if (!sent.duplicate && sent.seq) {
      const watchKey = `${groupId}:${sent.seq}`;
      const watch: PendingBoardWatch = {
        groupId,
        messageSeq: sent.seq,
        promptText: rawText,
        userId: viewer.id,
        pickedIds: new Set(explicitIds),
        bystanderIds: gatherCandidates.map((e) => e.id),
        createdAt: now,
      };
      this.pendingBoardWatches.set(watchKey, watch);
      if (explicitIds.length > 0) {
        // Explicit @ assignment: fire routed reactions shortly after send
        watch.timer = setTimeout(() => void this.flushBoardWatch(watchKey).catch(() => {}), 350);
        watch.timer.unref?.();
      } else {
        // Narrator auto-routing: wait for observeGroupMemberTurn or fallback after 12s
        watch.timer = setTimeout(() => void this.flushBoardWatch(watchKey).catch(() => {}), 12_000);
        watch.timer.unref?.();
      }
    }

    return { ...sent, targetEmployeeIds: explicitIds, gatherReaction };
  }

  /** Called from engine.ts when a group member starts a turn triggered by group message `seq`. */
  observeGroupMemberTurn(groupId: string, messageSeq: number | undefined, employeeId: string): void {
    if (!groupId || !messageSeq || !employeeId) return;
    const watchKey = `${groupId}:${messageSeq}`;
    const watch = this.pendingBoardWatches.get(watchKey);
    if (!watch) return;
    watch.pickedIds.add(employeeId);
    // Debounce 450ms to bundle multi-member narrator routing into a single board_reactions call
    if (watch.timer) clearTimeout(watch.timer);
    watch.timer = setTimeout(() => void this.flushBoardWatch(watchKey).catch(() => {}), 450);
    watch.timer.unref?.();
  }

  private async flushBoardWatch(watchKey: string): Promise<void> {
    const watch = this.pendingBoardWatches.get(watchKey);
    if (!watch) return;
    this.pendingBoardWatches.delete(watchKey);
    if (watch.timer) clearTimeout(watch.timer);

    const now = this.now();
    const group = await this.engine.groups.get(watch.groupId);
    if (!group) return;
    const town = await this.ensureTownState(watch.groupId, now);
    const people = await this.engine.groups.people(group);
    const empById = new Map(people.filter((p) => p.kind === "employee").map((e) => [e.id, e]));

    const pickedActors = [];
    for (const eid of watch.pickedIds) {
      const emp = empById.get(eid);
      if (!emp) continue;
      const world = await this.ensureNpcWorld(watch.groupId, eid, now);
      pickedActors.push(await buildDramaActorInfo(this.store, { employeeId: eid, name: emp.name, world, now }));
    }
    const bystanderActors = [];
    for (const eid of watch.bystanderIds) {
      if (watch.pickedIds.has(eid)) continue;
      const emp = empById.get(eid);
      if (!emp) continue;
      const world = await this.ensureNpcWorld(watch.groupId, eid, now);
      bystanderActors.push(await buildDramaActorInfo(this.store, { employeeId: eid, name: emp.name, world, now }));
    }

    if (!pickedActors.length && !bystanderActors.length) return;
    await this.drama.generateBoardReactions({
      groupId: watch.groupId,
      town,
      messageSeq: watch.messageSeq,
      promptText: watch.promptText,
      pickedActors,
      bystanderActors,
      paused: false,
      userId: watch.userId,
      onTokensUsed: (tokens) => this.recordDramaTokens(watch.groupId, tokens),
    });
  }

  // -------------------------------------------------------------------------
  // Tavern Topic Cards / Roundtable
  // -------------------------------------------------------------------------

  async startTavernTopic(
    viewer: Viewer,
    groupId: string,
    input: { prompt?: string; participantIds?: string[]; random?: boolean },
  ): Promise<TavernTopic> {
    const now = this.now();
    const group = await this.engine.groups.mine(viewer, groupId);
    assert(viewer.role !== "viewer", "只读账号不能发起酒馆话题");

    const promptText =
      input.random || !String(input.prompt || "").trim()
        ? RANDOM_TAVERN_TOPICS[Math.floor(now / 1000) % RANDOM_TAVERN_TOPICS.length]
        : String(input.prompt).trim();

    const people = await this.engine.groups.people(group);
    const available = people.filter((p) => p.kind === "employee" && !p.sleeping);
    assert(available.length > 0, "群里暂无清醒的热心市民可参加酒馆圆桌");

    let chosen = Array.isArray(input.participantIds) && input.participantIds.length
      ? available.filter((e) => input.participantIds!.includes(e.id)).slice(0, 4)
      : [];
    if (chosen.length < Math.min(2, available.length)) {
      const rest = available.filter((e) => !chosen.some((c) => c.id === e.id));
      chosen = [...chosen, ...rest].slice(0, Math.min(4, available.length));
    }

    const town = await this.ensureTownState(groupId, now);
    const clock = computeTownClock(town.clockAnchorMs, now, town.dayCycleMs);
    const actors = [];
    const intents: NpcIntentUpdate[] = [];

    for (let i = 0; i < chosen.length; i++) {
      const emp = chosen[i];
      const world = await this.ensureNpcWorld(groupId, emp.id, now);
      if (!HARD_PREEMPTED_PRIORITIES.has(world.priority)) {
        world.zone = "tavern";
        world.activity = "sit_coffee";
        world.slotId = semanticSlotId("tavern", "sit_coffee", emp.id, i);
        world.stateVersion += 1;
        world.lastMovedAt = now;
        world.updatedAt = now;
        await this.saveNpcWorld(world);
        intents.push({
          employeeId: emp.id,
          zone: world.zone,
          slotId: world.slotId,
          activity: world.activity,
          priority: world.priority,
          stateVersion: world.stateVersion,
        });
      }
      actors.push(await buildDramaActorInfo(this.store, { employeeId: emp.id, name: emp.name, world, now }));
    }

    if (intents.length) {
      this.engine.emit({
        type: "npc_intent",
        data: {
          groupId,
          townHour: clock.townHour,
          townDay: clock.townDay,
          dayPhase: clock.dayPhase,
          weather: town.weather,
          intents,
        },
      });
    }

    return await this.drama.generateTavernTopic({
      groupId,
      town,
      prompt: promptText,
      actors,
      createdByUserId: viewer.id,
      paused: false,
      onTokensUsed: (tokens) => this.recordDramaTokens(groupId, tokens),
    });
  }

  // -------------------------------------------------------------------------
  // B-Track Side Quests (1-Step Binary Choice + Souvenir Trophy)
  // -------------------------------------------------------------------------

  async loadGroupSideQuests(groupId: string): Promise<TownSideQuest[]> {
    const rows = (await this.store.all(
      "SELECT data FROM objects WHERE kind=? AND id LIKE ?",
      TOWN_SIDE_QUEST_KIND,
      `g:${groupId}:%`,
    )) as Array<{ data: string }>;
    const out: TownSideQuest[] = [];
    for (const row of rows) {
      try {
        const parsed = JSON.parse(row.data) as TownSideQuest;
        if (parsed?.version === 1 && parsed.groupId === groupId) out.push(parsed);
      } catch { /* ignore */ }
    }
    return out.sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
  }

  async listSideQuests(viewer: Viewer, groupId: string): Promise<TownSideQuest[]> {
    await this.engine.groups.mine(viewer, groupId);
    return await this.loadGroupSideQuests(groupId);
  }

  async createSideQuest(
    viewer: Viewer,
    groupId: string,
    input: { title?: string; premise?: string; zone?: unknown; assignedEmployeeIds?: string[]; templateIndex?: number },
  ): Promise<TownSideQuest> {
    const now = this.now();
    const group = await this.engine.groups.mine(viewer, groupId);
    assert(viewer.role !== "viewer", "只读账号不能发布小镇微奇遇");

    const people = await this.engine.groups.people(group);
    const available = people.filter((p) => p.kind === "employee" && !p.sleeping);
    assert(available.length > 0, "群里暂无清醒的热心市民可承接微奇遇");

    let assigned = Array.isArray(input.assignedEmployeeIds)
      ? available.filter((e) => input.assignedEmployeeIds!.includes(e.id)).map((e) => e.id).slice(0, 3)
      : [];
    if (!assigned.length) {
      assigned = available.slice(0, Math.min(2, available.length)).map((e) => e.id);
    }

    const existing = await this.loadGroupSideQuests(groupId);
    const tplIdx =
      typeof input.templateIndex === "number" && Number.isInteger(input.templateIndex)
        ? ((input.templateIndex % SIDE_QUEST_TEMPLATES.length) + SIDE_QUEST_TEMPLATES.length) % SIDE_QUEST_TEMPLATES.length
        : existing.length % SIDE_QUEST_TEMPLATES.length;
    const tpl = SIDE_QUEST_TEMPLATES[tplIdx];

    const customTitle = typeof input.title === "string" && input.title.trim() ? sanitizeTownText(input.title, 40) : "";
    const customPremise = typeof input.premise === "string" && input.premise.trim() ? sanitizeTownText(input.premise, 120) : "";
    const zone: TownZoneId = isTownZoneId(input.zone) ? input.zone : tpl.zone;

    const assignedNames = assigned.map((id) => available.find((e) => e.id === id)?.name || "市民");
    const leadA = assignedNames[0] || "一号搭档";
    const leadB = assignedNames[1] || "另一位伙伴";

    const quest: TownSideQuest = {
      version: 1,
      id: newId("sq"),
      groupId,
      title: customTitle || tpl.title,
      premise: customPremise || tpl.premise,
      zone,
      status: "awaiting_choice",
      assignedEmployeeIds: assigned,
      dilemma: {
        prompt: customTitle
          ? `${assignedNames.join("和")}已经赶到${TOWN_ZONE_LABELS[zone]}处理「${customTitle}」，现在面临二选一：`
          : tpl.dilemmaPrompt,
        options: [
          {
            id: "a",
            label: customTitle ? `让${leadA}用硬核拆解法正面突破` : tpl.optionA.label,
            hint: customTitle ? "步步为营、追求严谨收尾" : tpl.optionA.hint,
          },
          {
            id: "b",
            label: customTitle ? `让${leadB}出奇招轻松智取` : tpl.optionB.label,
            hint: customTitle ? "脑洞大开、出其不意" : tpl.optionB.hint,
          },
        ],
      },
      createdByUserId: viewer.id,
      createdAt: now,
      updatedAt: now,
    };

    await this.store.save(TOWN_SIDE_QUEST_KIND, `g:${groupId}:${quest.id}`, quest);
    this.engine.emit({ type: "town_side_quest", data: { groupId, quest } });

    // Move assigned NPCs into the quest zone
    const town = await this.ensureTownState(groupId, now);
    const clock = computeTownClock(town.clockAnchorMs, now, town.dayCycleMs);
    const intents: NpcIntentUpdate[] = [];
    for (const eid of assigned) {
      const world = await this.ensureNpcWorld(groupId, eid, now);
      if (!HARD_PREEMPTED_PRIORITIES.has(world.priority)) {
        world.zone = zone;
        world.activity = "stroll";
        world.priority = "side_quest";
        world.slotId = semanticSlotId(zone, "stroll", eid);
        world.stateVersion += 1;
        world.lastMovedAt = now;
        world.updatedAt = now;
        await this.saveNpcWorld(world);
        intents.push({
          employeeId: eid,
          zone: world.zone,
          slotId: world.slotId,
          activity: world.activity,
          priority: world.priority,
          stateVersion: world.stateVersion,
        });
      }
    }
    if (intents.length) {
      this.engine.emit({
        type: "npc_intent",
        data: {
          groupId,
          townHour: clock.townHour,
          townDay: clock.townDay,
          dayPhase: clock.dayPhase,
          weather: town.weather,
          intents,
        },
      });
    }
    return quest;
  }

  async chooseSideQuestOption(
    viewer: Viewer,
    groupId: string,
    questId: string,
    option: unknown,
  ): Promise<{ quest: TownSideQuest; trophy?: TownTrophy }> {
    const now = this.now();
    const group = await this.engine.groups.mine(viewer, groupId);
    assert(viewer.role !== "viewer", "只读账号不能操作微奇遇抉择");
    assert(option === "a" || option === "b", "请选择有效选项（a 或 b）");

    const key = `g:${groupId}:${questId}`;
    const quest = await this.store.object<TownSideQuest>(TOWN_SIDE_QUEST_KIND, key);
    assert(quest && quest.version === 1 && quest.groupId === groupId, "微奇遇不存在");
    assert(quest.status !== "completed", "该微奇遇已完成结算");

    const tpl = SIDE_QUEST_TEMPLATES.find((t) => t.title === quest.title);
    const chosenBranch = option === "a" ? tpl?.optionA : tpl?.optionB;
    const chosenOptLabel = quest.dilemma?.options.find((o) => o.id === option)?.label || (option === "a" ? "方案A" : "方案B");

    const people = await this.engine.groups.people(group);
    const nameById = new Map(people.filter((p) => p.kind === "employee").map((e) => [e.id, e.name]));
    const names = quest.assignedEmployeeIds.map((id) => nameById.get(id) || "市民");

    const story = chosenBranch
      ? chosenBranch.story
      : `${names.join("和")}果断采用了「${chosenOptLabel}」，在${TOWN_ZONE_LABELS[quest.zone]}一气呵成化解了「${quest.title}」，引来路过市民一阵喝彩！`;
    const trophyIcon: TownTrophyIcon = chosenBranch?.icon || (option === "a" ? "star_compass" : "cat_plush");
    const trophyTitle = chosenBranch?.trophyTitle || `「${quest.title.slice(0, 10)}」纪念摆件`;

    // Award a whimsical souvenir trophy to the Trophy Shelf!
    const trophy = await this.addTrophyInternal(groupId, {
      icon: trophyIcon,
      title: trophyTitle,
      subtitle: `微奇遇「${quest.title}」圆满战利品`,
      source: "side_quest",
      sideQuestId: quest.id,
      employeeIds: quest.assignedEmployeeIds,
      flavorTag: "微奇遇战利品",
      now,
    });

    // Warm up pairwise NPC bond if 2+ participants
    let bondSummary: string | undefined;
    if (quest.assignedEmployeeIds.length >= 2) {
      const [idA, idB] = quest.assignedEmployeeIds;
      const [soulA, soulB] = await Promise.all([
        ensureSoul(this.store, idA, now),
        ensureSoul(this.store, idB, now),
      ]);
      const bond = await upsertAsymmetricNpcBond(this.store, {
        groupId,
        a: { id: idA, name: nameById.get(idA) || "搭档", soul: soulA, delta: 5.5 },
        b: { id: idB, name: nameById.get(idB) || "搭档", soul: soulB, delta: 5.5 },
        momentSummary: `并肩搞定了微奇遇「${quest.title}」`,
        zone: quest.zone,
        now,
      });
      bondSummary = `${nameById.get(idA)}与${nameById.get(idB)}默契升温（${bond.tag}）`;
    }

    quest.status = "completed";
    quest.chosenOption = option;
    quest.outcome = {
      story,
      ...(bondSummary ? { bondSummary } : {}),
      trophyId: trophy.id,
      trophyIcon: trophy.icon,
      trophyTitle: trophy.title,
    };
    quest.completedAt = now;
    quest.updatedAt = now;
    await this.store.save(TOWN_SIDE_QUEST_KIND, key, quest);

    await Promise.all(
      quest.assignedEmployeeIds.map((eid) =>
        appendEpisodicEntry(
          this.store,
          eid,
          {
            groupId,
            kind: "side_quest",
            zone: quest.zone,
            peers: quest.assignedEmployeeIds.filter((x) => x !== eid),
            summary: `搞定了微奇遇「${quest.title}」，带回摆件「${trophy.title}」`,
          },
          { now },
        ),
      ),
    );

    // Release side_quest priority & trigger short celebration
    for (const eid of quest.assignedEmployeeIds) {
      this.cheerLocks.set(eid, now + 8_000);
    }

    this.engine.emit({ type: "town_side_quest", data: { groupId, quest } });
    return { quest, trophy };
  }

  // -------------------------------------------------------------------------
  // Work-to-Town Trophies (`objects("town-trophies", "g:<groupId>")`)
  // -------------------------------------------------------------------------

  async loadTrophyShelf(groupId: string): Promise<TownTrophyShelf> {
    const raw = await this.store.object<TownTrophyShelf>(TOWN_TROPHIES_KIND, `g:${groupId}`);
    if (raw && raw.version === 1 && raw.groupId === groupId && Array.isArray(raw.trophies)) {
      return raw;
    }
    return { version: 1, groupId, trophies: [], updatedAt: this.now() };
  }

  async listTrophies(viewer: Viewer, groupId: string): Promise<TownTrophy[]> {
    await this.engine.groups.mine(viewer, groupId);
    return (await this.loadTrophyShelf(groupId)).trophies;
  }

  private async addTrophyInternal(
    groupId: string,
    input: {
      icon: TownTrophyIcon;
      title: string;
      subtitle: string;
      source: TownTrophy["source"];
      taskId?: string;
      sideQuestId?: string;
      employeeIds: string[];
      flavorTag?: string;
      now?: number;
    },
  ): Promise<TownTrophy> {
    const now = input.now ?? this.now();
    const trophy = await this.store.transaction(async () => {
      const shelf = await this.loadTrophyShelf(groupId);
      if (input.taskId) {
        const dup = shelf.trophies.find((t) => t.taskId === input.taskId);
        if (dup) return dup;
      }
      const created: TownTrophy = {
        id: newId("tr"),
        groupId,
        icon: input.icon,
        title: sanitizeTownText(input.title, 28) || "织星纪念物",
        subtitle: sanitizeTownText(input.subtitle, 64) || "珍藏的镇史回忆",
        source: input.source,
        ...(input.taskId ? { taskId: input.taskId } : {}),
        ...(input.sideQuestId ? { sideQuestId: input.sideQuestId } : {}),
        employeeIds: [...new Set(input.employeeIds)].slice(0, 6),
        ...(input.flavorTag ? { flavorTag: input.flavorTag } : {}),
        earnedAt: now,
        slotIndex: shelf.trophies.length % 8,
      };
      shelf.trophies = [...shelf.trophies, created].slice(-32);
      shelf.updatedAt = now;
      await this.store.save(TOWN_TROPHIES_KIND, `g:${groupId}`, shelf);
      return created;
    });
    this.engine.emit({ type: "town_trophy", data: { groupId, trophy } });
    return trophy;
  }

  async claimTrophy(
    viewer: Viewer,
    groupId: string,
    input: { taskId?: string; title?: string; subtitle?: string; icon?: unknown; employeeIds?: string[] },
  ): Promise<TownTrophy> {
    const now = this.now();
    const group = await this.engine.groups.mine(viewer, groupId);
    assert(viewer.role !== "viewer", "只读账号不能摆放纪念物");

    let icon: TownTrophyIcon = isTownTrophyIcon(input.icon) ? input.icon : "golden_scroll";
    let title = typeof input.title === "string" && input.title.trim() ? sanitizeTownText(input.title, 28) : "";
    let subtitle = typeof input.subtitle === "string" && input.subtitle.trim() ? sanitizeTownText(input.subtitle, 64) : "";
    let employeeIds: string[] = Array.isArray(input.employeeIds)
      ? input.employeeIds.filter((eid): eid is string => typeof eid === "string" && group.employees.some((m) => m.id === eid))
      : [];
    let flavorTag = "公会纪念";
    let taskId: string | undefined;

    if (typeof input.taskId === "string" && input.taskId.trim()) {
      const found = await this.store.employeeTask(input.taskId.trim());
      assert(found && group.employees.some((m) => m.id === found.employee), "找不到该群成员关联的真实任务");
      const task = found.task as Task;
      taskId = task.id;
      const durationMs = task.finishedAt && task.createdAt ? Math.max(0, task.finishedAt - task.createdAt) : 0;
      const flavor = extractSafeWorkFlavor({
        title: task.title,
        text: task.text,
        durationMs,
        hasPreview: Boolean(task.preview),
        hasFiles: Boolean(task.deliverableFiles?.length),
        finishedAt: task.finishedAt,
        status: task.status,
      });
      if (!isTownTrophyIcon(input.icon)) icon = flavor.icon;
      if (!title) title = flavor.trophyTitle;
      if (!subtitle) subtitle = sanitizeTownText(String(task.title || task.text || flavor.safeEvent), 54) || flavor.safeEvent;
      if (!employeeIds.includes(found.employee)) employeeIds.unshift(found.employee);
      flavorTag = flavor.flavorTag;
    }

    if (!title) title = TOWN_TROPHY_ICONS.includes(icon) ? "织星纪念摆件" : "金羽卷轴";
    if (!subtitle) subtitle = "凝结着织星佣兵镇的并肩回忆";

    const trophy = await this.addTrophyInternal(groupId, {
      icon,
      title,
      subtitle,
      source: taskId ? "real_task" : "world_event",
      taskId,
      employeeIds,
      flavorTag,
      now,
    });

    await Promise.all(
      employeeIds.map((eid) =>
        appendEpisodicEntry(
          this.store,
          eid,
          {
            groupId,
            kind: "task_milestone",
            zone: "trophy_shelf",
            summary: `把「${trophy.title}」郑重摆上了镇史纪念架`,
          },
          { now },
        ),
      ),
    );
    return trophy;
  }

  // -------------------------------------------------------------------------
  // Chronicles API
  // -------------------------------------------------------------------------

  async getChronicles(viewer: Viewer, groupId: string, opts?: { markRead?: boolean }): Promise<TownChronicle[]> {
    await this.engine.groups.mine(viewer, groupId);
    const list = await listChronicles(this.store, groupId, 16);
    if (opts?.markRead && list[0]) {
      await this.store.save(TOWN_CHRONICLE_READ_KIND, `${viewer.id}:${groupId}`, {
        issueId: list[0].id,
        readAt: this.now(),
      });
    }
    return list;
  }

  // -------------------------------------------------------------------------
  // Zero-Number Co-op Journal & NPC Dossier (`GET /npcs/:empId/dossier`)
  // -------------------------------------------------------------------------

  async getNpcDossier(viewer: Viewer, groupId: string, employeeId: string): Promise<TownNpcDossier> {
    const now = this.now();
    const group = await this.engine.groups.mine(viewer, groupId);
    const people = await this.engine.groups.people(group);
    const target = people.find((p) => p.kind === "employee" && p.id === employeeId);
    assert(target, "这位热心市民不在当前小镇群中");

    const peerMap = new Map(people.filter((p) => p.kind === "employee").map((e) => [e.id, e]));
    const [soul, userBond, world, groupBonds, episodic, trophyShelf, reverseMap, sideQuests] = await Promise.all([
      ensureSoul(this.store, employeeId, now),
      this.store.object<EmployeeBond>(BOND_KIND, bondStorageId(employeeId, peerKeyForUser(viewer.id))),
      this.ensureNpcWorld(groupId, employeeId, now),
      listGroupNpcBonds(this.store, groupId),
      getEpisodicEntries(this.store, employeeId, { now, groupId, limit: 10 }),
      this.loadTrophyShelf(groupId),
      this.collectReverseQuests([employeeId]),
      this.loadGroupSideQuests(groupId),
    ]);

    const mood = resolveEffectiveMood(soul, userBond?.version === 1 ? userBond : undefined, now);
    const stage: RelationshipStage = userBond?.version === 1 ? userBond.stage : target.ownerId === viewer.id ? "acquaintance" : "stranger";

    // Build zero-number event-driven 《共事手记》!
    const coopJournal: CoopJournalEntry[] = [];
    if (userBond?.firstMetAt) {
      coopJournal.push({
        id: "first_met",
        title: "初入织星镇",
        detail: `${target.name}正式加入你的佣兵团，在公告板下留下了第一行签名。`,
        at: userBond.firstMetAt,
      });
    }
    if ((userBond?.tasksDone || 0) >= 1) {
      const doneMilestone =
        (userBond?.tasksDone || 0) >= 10
          ? "身经百战的王牌老搭档，多次一起稳稳收尾重磅金单。"
          : (userBond?.tasksDone || 0) >= 3
            ? "已经并肩打赢好几场硬仗，配合节奏越来越顺手。"
            : "一起漂亮交付了最初的公会悬赏，默契悄然发芽。";
      coopJournal.push({
        id: "tasks_milestone",
        title: "并肩交付印记",
        detail: doneMilestone,
        at: userBond?.lastInteractAt,
      });
    }
    if ((userBond?.streakDays || 0) >= 3) {
      coopJournal.push({
        id: "streak_milestone",
        title: "长情相伴",
        detail: "连日里总在织星镇打照面，早已成了彼此最熟悉的街角身影。",
        at: userBond?.lastInteractAt,
      });
    }
    const npcTrophies = trophyShelf.trophies.filter((t) => t.employeeIds.includes(employeeId));
    for (const tr of npcTrophies.slice(-3).reverse()) {
      coopJournal.push({
        id: `trophy_${tr.id}`,
        title: `镇史留念 · ${tr.title}`,
        detail: tr.subtitle,
        at: tr.earnedAt,
      });
    }
    const npcQuests = sideQuests.filter((q) => q.status === "completed" && q.assignedEmployeeIds.includes(employeeId));
    for (const sq of npcQuests.slice(0, 2)) {
      coopJournal.push({
        id: `sq_${sq.id}`,
        title: `奇遇轶事 · ${sq.title}`,
        detail: sq.outcome?.story || sq.premise,
        at: sq.completedAt,
      });
    }

    // Asymmetric NPC↔NPC relations (ZERO raw affinity numbers!)
    const npcRelations: NpcRelationDossierItem[] = [];
    for (const bond of groupBonds) {
      if (!bond.pair.includes(employeeId)) continue;
      const peerId = bond.pair[0] === employeeId ? bond.pair[1] : bond.pair[0];
      const peer = peerMap.get(peerId);
      if (!peer) continue;
      npcRelations.push({
        peerId,
        peerName: peer.name,
        peerAvatar: peer.avatar,
        tag: bond.tag,
        myImpression: bond.views[employeeId]?.impression || `常在镇上碰面的${peer.name}`,
        theirImpression: bond.views[peerId]?.impression || `熟识的同镇搭档`,
        sharedMoments: bond.sharedHistory.slice(-3).map((h) => h.summary),
      });
    }

    return {
      groupId,
      employeeId,
      name: target.name,
      avatar: target.avatar,
      mine: target.ownerId === viewer.id,
      sleeping: Boolean(target.sleeping),
      moodWeather: moodToWeather(mood.id),
      moodLabel: MOOD_FRIENDLY_LABELS[mood.id] || "状态平稳",
      zone: world.zone,
      zoneLabel: TOWN_ZONE_LABELS[world.zone],
      slotId: world.slotId,
      activity: world.activity,
      activityLabel: NPC_ACTIVITY_LABELS[world.activity],
      relationshipTitle: STAGE_TITLES[stage] || "同镇伙伴",
      coopJournal,
      npcRelations,
      episodicHighlights: episodic.map((e) => ({
        id: e.id,
        kind: e.kind,
        summary: e.summary,
        ...(e.zone ? { zone: e.zone } : {}),
        at: e.at,
      })),
      trophies: npcTrophies,
      reverseQuests: reverseMap.get(employeeId) || [],
    };
  }

  // -------------------------------------------------------------------------
  // Real-World Event Bridges (Tasks, Private Chat, Upstream Outages)
  // -------------------------------------------------------------------------

  /** Called when private 1v1 chat begins so NPC stops & faces player and NEVER walks off. */
  async observePrivateChatStart(employeeId: string, now = this.now()): Promise<void> {
    if (!employeeId) return;
    this.talkingLocks.set(employeeId, now + 90_000);
    const rows = (await this.store.all(
      "SELECT id, data FROM objects WHERE kind=? AND id LIKE ?",
      NPC_WORLD_STATE_KIND,
      `g:%:${employeeId}`,
    )) as Array<{ id: string; data: string }>;
    for (const row of rows) {
      let world: NpcWorldState;
      try { world = JSON.parse(row.data); } catch { continue; }
      if (!world || world.employeeId !== employeeId) continue;
      if (world.priority === "sleeping" || world.priority === "task_attention" || world.priority === "task_running") continue;
      world.activity = "talking_to_player";
      world.priority = "talking_to_player";
      world.stateVersion += 1;
      world.updatedAt = now;
      await this.saveNpcWorld(world);
      const town = await this.ensureTownState(world.groupId, now);
      const clock = computeTownClock(town.clockAnchorMs, now, town.dayCycleMs);
      this.engine.emit({
        type: "npc_intent",
        data: {
          groupId: world.groupId,
          townHour: clock.townHour,
          townDay: clock.townDay,
          dayPhase: clock.dayPhase,
          weather: town.weather,
          intents: [
            {
              employeeId,
              zone: world.zone,
              slotId: world.slotId,
              activity: "talking_to_player",
              priority: "talking_to_player",
              stateVersion: world.stateVersion,
            },
          ],
        },
      });
    }
  }

  /** Called when private 1v1 chat turn ends: runs 0-token Chat→World intent detector & writes safe episodic note. */
  async observePrivateChatEnd(employeeId: string, userText: string, now = this.now()): Promise<void> {
    if (!employeeId) return;
    this.talkingLocks.delete(employeeId);
    const intent = detectChatWorldIntent(userText);
    const rows = (await this.store.all(
      "SELECT id, data FROM objects WHERE kind=? AND id LIKE ?",
      NPC_WORLD_STATE_KIND,
      `g:%:${employeeId}`,
    )) as Array<{ id: string; data: string }>;

    let latestGroupId: string | undefined;
    let latestZone: TownZoneId | undefined;
    for (const row of rows) {
      let world: NpcWorldState;
      try { world = JSON.parse(row.data); } catch { continue; }
      if (!world || world.employeeId !== employeeId) continue;
      latestGroupId = world.groupId;
      latestZone = world.zone;
      if (intent && !HARD_PREEMPTED_PRIORITIES.has(world.priority) || (intent && world.priority === "talking_to_player")) {
        world.chatIntent = {
          zone: intent.zone,
          activity: intent.activity,
          until: now + intent.durationMs,
          reason: intent.reason,
        };
        world.zone = intent.zone;
        world.activity = intent.activity;
        world.priority = "autonomous";
        world.slotId = semanticSlotId(intent.zone, intent.activity, employeeId);
        world.stateVersion += 1;
        world.lastMovedAt = now;
        world.updatedAt = now;
        await this.saveNpcWorld(world);
        latestZone = intent.zone;

        const town = await this.ensureTownState(world.groupId, now);
        const clock = computeTownClock(town.clockAnchorMs, now, town.dayCycleMs);
        this.engine.emit({
          type: "npc_intent",
          data: {
            groupId: world.groupId,
            townHour: clock.townHour,
            townDay: clock.townDay,
            dayPhase: clock.dayPhase,
            weather: town.weather,
            intents: [
              {
                employeeId,
                zone: world.zone,
                slotId: world.slotId,
                activity: world.activity,
                priority: world.priority,
                stateVersion: world.stateVersion,
              },
            ],
          },
        });
      } else if (world.priority === "talking_to_player") {
        world.priority = "autonomous";
        world.activity = "idle";
        world.stateVersion += 1;
        world.updatedAt = now;
        await this.saveNpcWorld(world);
      }
    }

    await recordPrivateChatEpisodic(this.store, {
      employeeId,
      groupId: latestGroupId,
      zone: latestZone,
      userText,
      intent,
      now,
    });
  }

  /** Observes `employee_changed` transitions (task start, waiting/approval alert, task done fireworks & rumor seed, sleep). */
  async observeEmployeeChanged(employeeId: string, now = this.now()): Promise<void> {
    if (this.closed || !employeeId) return;
    const emp = await this.engine.employee.for(employeeId).catch(() => undefined);
    if (!emp || emp.deleting || emp.deleted) return;
    const state = await emp.state({ runs: false }).catch(() => undefined);
    if (!state) return;

    const groups = (await this.engine.groups.all()).filter((g) => g.employees.some((m) => m.id === employeeId));
    if (!groups.length) return;

    // Detect newly completed real tasks to seed safe redacted rumors & trigger Harvest Fireworks at 3 completions!
    const newlyDone: Task[] = [];
    for (const task of state.tasks || []) {
      const prev = this.observedTaskStatus.get(task.id);
      this.observedTaskStatus.set(task.id, task.status);
      if (prev && prev !== "done" && task.status === "done") {
        newlyDone.push(task);
      }
    }
    if (this.observedTaskStatus.size > 500) {
      const keep = [...this.observedTaskStatus.entries()].slice(-250);
      this.observedTaskStatus = new Map(keep);
    }

    for (const group of groups) {
      const town = await this.ensureTownState(group.id, now);
      for (const doneTask of newlyDone) {
        if (doneTask.group?.groupId && doneTask.group.groupId !== group.id) continue;
        this.cheerLocks.set(employeeId, now + 12_000);
        const flavor = extractSafeWorkFlavor({
          title: doneTask.title,
          text: doneTask.text,
          durationMs: doneTask.finishedAt && doneTask.createdAt ? doneTask.finishedAt - doneTask.createdAt : 0,
          hasPreview: Boolean(doneTask.preview),
          hasFiles: Boolean(doneTask.deliverableFiles?.length),
          finishedAt: doneTask.finishedAt,
          status: "done",
        });

        await seedTownRumor(this.store, {
          groupId: group.id,
          truthSeed: `${state.name}${flavor.safeEvent}`,
          flavorTag: flavor.flavorTag,
          subjectEmployeeId: employeeId,
          now,
        });
        await appendEpisodicEntry(
          this.store,
          employeeId,
          {
            groupId: group.id,
            kind: "task_milestone",
            zone: "plaza",
            summary: flavor.safeEvent,
          },
          { now },
        );

        // Track rolling 2h completions: 3 consecutive deliveries trigger Harvest Fireworks!
        const twoHoursAgo = now - 2 * 60 * 60_000;
        town.recentCompletions = [...(town.recentCompletions || []).filter((t) => t >= twoHoursAgo), now];
        if (town.recentCompletions.length >= 3 && town.activeEvent?.kind !== "harvest_fireworks") {
          town.recentCompletions = [];
          await this.triggerWorldEvent(group.id, "harvest_fireworks", now);
        } else {
          await this.store.save(TOWN_STATE_KIND, `g:${group.id}`, town);
        }
      }

      // Immediately refresh this group's live intent if anyone is watching
      if (!this.isGroupPaused(group.id, now)) {
        await this.tickGroup(group.id, now).catch(() => {});
      }
    }
  }

  /** Translates upstream API outage / 429 / 5xx bursts into 「迷雾断网风暴」 (`mist_outage`). */
  async observeUpstreamError(error: any, now = this.now()): Promise<boolean> {
    if (this.closed) return false;
    const status = Number(error?.status ?? error?.statusCode ?? 0);
    const msg = String(error?.message || error || "");
    const isOutage =
      status === 429 ||
      (status >= 500 && status <= 599) ||
      /\b(?:429|502|503|504|ECONNRESET|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|rate\s*limit)\b/i.test(msg);
    if (!isOutage) return false;

    const twoMinsAgo = now - 120_000;
    this.recentUpstreamErrors = [...this.recentUpstreamErrors.filter((t) => t >= twoMinsAgo), now];
    if (this.recentUpstreamErrors.length < 2) return false;
    this.recentUpstreamErrors = [];

    let triggered = false;
    for (const groupId of [...this.viewers.keys()]) {
      if (this.isGroupPaused(groupId, now)) continue;
      const ev = await this.triggerWorldEvent(groupId, "mist_outage", now);
      if (ev) triggered = true;
    }
    return triggered;
  }

  async triggerWorldEvent(groupId: string, kind: TownWorldEventKind, now = this.now()): Promise<TownWorldEvent | undefined> {
    const town = await this.ensureTownState(groupId, now);
    const event = this.drama.createWorldEvent(kind, now);
    town.activeEvent = event;
    if (event.weatherOverride) town.weather = event.weatherOverride;
    town.weatherUpdatedAt = now;
    town.updatedAt = now;
    await this.store.save(TOWN_STATE_KIND, `g:${groupId}`, town);

    const clock = computeTownClock(town.clockAnchorMs, now, town.dayCycleMs);
    this.engine.emit({
      type: "town_event",
      data: {
        groupId,
        event,
        weather: town.weather,
        townHour: clock.townHour,
        townDay: clock.townDay,
        dayPhase: clock.dayPhase,
        layoutSeed: town.layoutSeed ?? 0,
      },
    });
    return event;
  }
}
