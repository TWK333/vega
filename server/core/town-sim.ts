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
  DEFAULT_VIVIDNESS_TIER,
  NPC_ACTIVITY_LABELS,
  TOWN_DAY_CYCLE_MS,
  TOWN_TROPHY_ICONS,
  TOWN_ZONES,
  TOWN_ZONE_LABELS,
  computeTownClock,
  dayPhaseForHour,
  isResidentMode,
  isTownTrophyIcon,
  isTownWeatherId,
  isTownZoneId,
  isVividnessTier,
  type BoardReactionItem,
  type BoardReactionPayload,
  type CoopJournalEntry,
  type NpcActivity,
  type NpcIntentUpdate,
  type NpcLifeState,
  type NpcNeeds,
  type NpcPriority,
  type NpcRelationDossierItem,
  type NpcWorldState,
  type TavernTopic,
  type TownAmbientWeatherId,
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
} from "../../shared/town-types";
import {
  NPC_WORLD_STATE_KIND,
  TOWN_STATE_KIND,
  appendEpisodicEntry,
  detectChatWorldIntent,
  ensureNpcLifeState,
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
  loadRumorBoard,
  normalizeBudgetLedger,
  seedTownRumor,
} from "./town-drama";
import { assert } from "./util";

/**
 * Layer 1 Deterministic Living-World Simulation Engine for 「现代创意工作室 (Vega Studio)」.
 *
 * - Runs a 5-second zero-token simulation tick ONLY for groups with active viewers (idle = 0 CPU / 0 tokens).
 * - Strict semantic-only state `(zone, slotId, activity)` — NEVER stores or emits tile `{x, y}` coordinates!
 * - Synchronized to real-world Beijing wall clock with a cozy late-night awake guardrail (`nap <= 25%`).
 * - Immutable per-group layout (`layoutSeed` locked to `0`, derived purely from `groupId`).
 * - All state persists inside `objects(kind, id, data)` keyed by `g:<groupId>` — ZERO DB Schema v6 changes.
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
  encounterCooldownMs: 90_000,
};

export const WEATHER_MIN_INTERVAL_MS = 20 * 60_000;
export const WEATHER_MAX_INTERVAL_MS = 40 * 60_000;
export const NIGHT_MAX_NAP_RATIO = 0.25;

const HARD_PREEMPTED_PRIORITIES = new Set<NpcPriority>([
  "sleeping",
  "task_attention",
  "task_running",
  "talking_to_player",
]);

const STAGE_TITLES: Record<RelationshipStage, string> = {
  hostile: "保持距离的同事",
  wary: "尚在磨合的新同事",
  stranger: "刚入组的同行伙伴",
  acquaintance: "常碰面的熟识同事",
  friendly: "并肩推进的融洽伙伴",
  trusted: "心照不宣的资深拍档",
  soulmate: "默契十足的核心搭档",
};

const MOOD_FRIENDLY_LABELS: Record<MoodId, string> = {
  excited: "精神抖擞、兴致高涨",
  proud: "顺利交付后有点小得意",
  playful: "心情轻快、爱开玩笑",
  curious: "眼冒好奇小星星",
  content: "惬意舒坦、节奏松弛",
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

const MOOD_WEATHER_SCORE: Record<MoodWeatherId, number> = {
  sparkle_sun: 0,
  sun: 1,
  partly_cloudy: 2,
  breeze: 3,
  cloudy: 4,
  drizzle: 5,
  rain: 6,
  thunder: 7,
};

const BRIGHT_WEATHERS = new Set<TownAmbientWeatherId>([
  "sparkle_sun",
  "sun",
  "breeze",
  "sakura_wind",
  "rainbow_clear",
]);

const COZY_GLOOM_WEATHERS = new Set<TownAmbientWeatherId>([
  "cloudy",
  "overcast_mist",
  "drizzle",
  "rain",
  "snow",
]);

/** Natural Markov transition weights across all 12 ambient weathers (`storm_fog` is outage-only!). */
export const WEATHER_MARKOV_TRANSITIONS: Readonly<
  Record<TownAmbientWeatherId, ReadonlyArray<readonly [TownAmbientWeatherId, number]>>
> = Object.freeze({
  sparkle_sun: [["sun", 35], ["breeze", 25], ["partly_cloudy", 22], ["sakura_wind", 18]],
  sun: [["partly_cloudy", 28], ["breeze", 26], ["sparkle_sun", 24], ["sakura_wind", 22]],
  partly_cloudy: [["sun", 26], ["breeze", 24], ["cloudy", 26], ["overcast_mist", 12], ["sakura_wind", 12]],
  breeze: [["sakura_wind", 30], ["partly_cloudy", 26], ["sun", 24], ["sparkle_sun", 12], ["cloudy", 8]],
  cloudy: [["drizzle", 28], ["overcast_mist", 24], ["partly_cloudy", 22], ["snow", 16], ["rain", 10]],
  overcast_mist: [["partly_cloudy", 30], ["drizzle", 24], ["cloudy", 22], ["sun", 14], ["snow", 10]],
  drizzle: [["rain", 32], ["cloudy", 24], ["rainbow_clear", 24], ["overcast_mist", 12], ["snow", 8]],
  rain: [["rainbow_clear", 36], ["thunder", 22], ["drizzle", 24], ["cloudy", 18]],
  thunder: [["rain", 44], ["rainbow_clear", 32], ["cloudy", 16], ["overcast_mist", 8]],
  snow: [["partly_cloudy", 28], ["cloudy", 24], ["overcast_mist", 22], ["sparkle_sun", 16], ["breeze", 10]],
  sakura_wind: [["sun", 30], ["sparkle_sun", 26], ["breeze", 26], ["partly_cloudy", 18]],
  rainbow_clear: [["sun", 38], ["sparkle_sun", 34], ["breeze", 18], ["partly_cloudy", 10]],
});

const INITIAL_WEATHER_POOL: readonly TownAmbientWeatherId[] = [
  "partly_cloudy",
  "sun",
  "breeze",
  "sparkle_sun",
  "sakura_wind",
  "overcast_mist",
];

function newId(prefix: string) {
  return `${prefix}_${randomBytes(5).toString("hex")}`;
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

function stableHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
  }
  return h;
}

function disabledFeatureError(message: string, feature: string): Error & { statusCode: number; data: { disabled: true; feature: string } } {
  return Object.assign(new Error(message), {
    statusCode: 410,
    data: { disabled: true as const, feature },
  });
}

/** Deterministic 20–40 min cadence between noticeable ambient weather transitions. */
export function nextWeatherIntervalMs(groupId: string, weatherUpdatedAt: number): number {
  const bucket = Math.floor(Math.max(0, weatherUpdatedAt) / 600_000);
  const spanMin = (WEATHER_MAX_INTERVAL_MS - WEATHER_MIN_INTERVAL_MS) / 60_000; // 20
  const offsetMin = stableHash(`${groupId}:wint:${bucket}`) % (spanMin + 1); // 0..20
  return WEATHER_MIN_INTERVAL_MS + offsetMin * 60_000;
}

export function pickInitialWeather(groupId: string, townHour: number): TownAmbientWeatherId {
  const phase = dayPhaseForHour(townHour);
  const idx = stableHash(`${groupId}:winit`) % INITIAL_WEATHER_POOL.length;
  if (phase === "dawn" && idx % 3 === 0) return "overcast_mist";
  return INITIAL_WEATHER_POOL[idx];
}

/**
 * Smooth natural Markov weather transitions across all 12 ambient weathers,
 * gently nudged by time-of-day and team mood. NEVER returns `storm_fog` unless overridden by `activeEvent`.
 */
export function computeNextAmbientWeather(input: {
  groupId: string;
  current: TownWeatherId;
  moodWeathers: readonly MoodWeatherId[];
  activeEvent: TownWorldEvent | null;
  townHour: number;
  now: number;
  /** Optional deterministic roll in `[0, 1)` for testing specific branches. */
  roll?: number;
}): TownWeatherId {
  if (input.activeEvent?.weatherOverride) return input.activeEvent.weatherOverride;

  // Recover smoothly from outage `storm_fog` once `mist_outage` finishes.
  const baseCurrent: TownAmbientWeatherId =
    input.current === "storm_fog" || !(input.current in WEATHER_MARKOV_TRANSITIONS)
      ? "overcast_mist"
      : (input.current as TownAmbientWeatherId);

  const phase = dayPhaseForHour(input.townHour);
  const avgMoodScore = input.moodWeathers.length
    ? input.moodWeathers.reduce((sum, w) => sum + (MOOD_WEATHER_SCORE[w] ?? 2), 0) / input.moodWeathers.length
    : 2.2;

  const baseEdges = WEATHER_MARKOV_TRANSITIONS[baseCurrent];
  const weightMap = new Map<TownAmbientWeatherId, number>();
  for (const [target, w] of baseEdges) weightMap.set(target, w);

  // Subtle time-of-day atmospheric nudges (e.g. dawn → overcast_mist, dusk → breeze/rainbow)
  if (phase === "dawn" && baseCurrent !== "overcast_mist") {
    weightMap.set("overcast_mist", (weightMap.get("overcast_mist") ?? 0) + 18);
    if (baseCurrent !== "breeze") weightMap.set("breeze", (weightMap.get("breeze") ?? 0) + 6);
  } else if (phase === "dusk") {
    if (baseCurrent !== "breeze") weightMap.set("breeze", (weightMap.get("breeze") ?? 0) + 10);
    if (baseCurrent === "rain" || baseCurrent === "drizzle") {
      weightMap.set("rainbow_clear", (weightMap.get("rainbow_clear") ?? 0) + 10);
    }
  } else if (phase === "night") {
    if (baseCurrent === "cloudy" || baseCurrent === "overcast_mist" || baseCurrent === "drizzle") {
      weightMap.set("snow", (weightMap.get("snow") ?? 0) + 8);
    }
    if (baseCurrent !== "overcast_mist") {
      weightMap.set("overcast_mist", (weightMap.get("overcast_mist") ?? 0) + 6);
    }
  }

  // Gentle team mood influence (never overwhelms natural transitions)
  const candidates: Array<[TownAmbientWeatherId, number]> = [];
  let total = 0;
  for (const [target, rawWeight] of weightMap.entries()) {
    let w = rawWeight;
    if (avgMoodScore < 2.5 && BRIGHT_WEATHERS.has(target)) {
      w *= 1.35;
    } else if (avgMoodScore > 4.2 && COZY_GLOOM_WEATHERS.has(target)) {
      w *= 1.35;
    } else if (avgMoodScore > 5.2 && target === "thunder") {
      w *= 1.25;
    }
    candidates.push([target, w]);
    total += w;
  }

  const r =
    typeof input.roll === "number" && Number.isFinite(input.roll)
      ? clamp(input.roll, 0, 0.999999)
      : (stableHash(`${input.groupId}:wroll:${Math.floor(input.now / 60_000)}:${baseCurrent}`) % 10_000) / 10_000;
  let threshold = r * total;
  for (const [target, w] of candidates) {
    threshold -= w;
    if (threshold <= 0) return target;
  }
  return candidates[0]?.[0] ?? "partly_cloudy";
}

const COZY_NIGHT_SPOTS: ReadonlyArray<{ zone: TownZoneId; activity: NpcActivity }> = [
  { zone: "tavern", activity: "sit_coffee" },
  { zone: "library", activity: "read_memory" },
  { zone: "altar", activity: "idle" },
  { zone: "plaza", activity: "stroll" },
  { zone: "workshop", activity: "idle" },
];

/**
 * Cozy late-night awake guardrail:
 * When a human viewer is actively online during `night` (`21:30–05:29`), caps non-sleeping NPC
 * casual `nap` ratio at `<= 25%` (`Math.floor(awakeCount * 0.25)`) so the studio stays warm and alive.
 * Returns the employeeIds that were gently woken to cozy lamp-lit spots.
 */
export function enforceLateNightAwakeGuardrail(
  entries: ReadonlyArray<{ employeeId: string; sleeping: boolean; world: NpcWorldState }>,
  opts: { townHour: number; viewerOnline: boolean; now: number },
): string[] {
  if (!opts.viewerOnline || dayPhaseForHour(opts.townHour) !== "night") return [];
  const awake = entries.filter((e) => !e.sleeping && e.world.priority !== "sleeping");
  if (!awake.length) return [];

  const maxNappers = Math.floor(awake.length * NIGHT_MAX_NAP_RATIO);
  const nappers = awake.filter((e) => e.world.priority === "autonomous" && e.world.activity === "nap");
  if (nappers.length <= maxNappers) return [];

  // Keep the tiredest `maxNappers` napping; wake the rest into warm lamp-lit studio corners.
  const sorted = [...nappers].sort((a, b) => {
    const diff = (a.world.needs.energy ?? 50) - (b.world.needs.energy ?? 50);
    if (Math.abs(diff) > 0.001) return diff;
    return stableHash(a.employeeId) - stableHash(b.employeeId);
  });

  const wokenIds: string[] = [];
  const toWake = sorted.slice(maxNappers);
  for (let i = 0; i < toWake.length; i++) {
    const item = toWake[i];
    const spot = COZY_NIGHT_SPOTS[(stableHash(item.employeeId) + i) % COZY_NIGHT_SPOTS.length];
    item.world.zone = spot.zone;
    item.world.activity = spot.activity;
    item.world.slotId = semanticSlotId(spot.zone, spot.activity, item.employeeId, i);
    item.world.stateVersion += 1;
    item.world.lastMovedAt = opts.now;
    item.world.updatedAt = opts.now;
    wokenIds.push(item.employeeId);
  }
  return wokenIds;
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
// Layer 1 Pure Utility AI (Soul 18 Personalities × 12 Traits × 2D Mood × Real Clock)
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
  viewerOnline?: boolean;
  seed?: number;
};

export function selectAutonomousIntent(ctx: UtilityContext): {
  zone: TownZoneId;
  activity: NpcActivity;
  slotId: string;
} {
  const h = ((ctx.townHour % 24) + 24) % 24;
  const phase = dayPhaseForHour(h);
  const isRain = ctx.weather === "rain" || ctx.weather === "drizzle" || ctx.weather === "thunder" || ctx.weather === "storm_fog";
  const isScenic = ctx.weather === "snow" || ctx.weather === "sakura_wind" || ctx.weather === "rainbow_clear" || ctx.weather === "overcast_mist";
  const isNight = phase === "night";
  const isDawn = phase === "dawn";
  const isAfternoon = h >= 13 && h < 17;
  const isDusk = phase === "dusk" || phase === "evening";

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
    scores.residence += ctx.viewerOnline && isNight ? 18 : 34;
    scores.tavern += 20;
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

  // Real-world wall-clock circadian schedule (softened at night when viewer is online)
  if (isDawn) {
    scores.guild_board += isEarlyBird ? 30 : 12;
    scores.plaza += isEarlyBird ? 18 : 6;
    scores.tavern += 14;
    if (isNightOwl) scores.residence += 24;
  } else if (isAfternoon) {
    scores.tavern += 18;
    scores.plaza += 14;
    scores.workshop += 10;
  } else if (isDusk) {
    scores.tavern += 26;
    scores.plaza += 14;
    scores.altar += 10;
    scores.trophy_shelf += ctx.hasTrophies ? 14 : 0;
  } else if (isNight) {
    if (isNightOwl) {
      scores.tavern += 28;
      scores.altar += 24;
      scores.library += 18;
    } else if (ctx.viewerOnline) {
      // Warm lamp-lit late-night studio ambiance while a human is watching
      scores.tavern += 24;
      scores.library += 18;
      scores.altar += 16;
      scores.plaza += 14;
      scores.residence += 12;
    } else {
      scores.residence += 26;
      scores.tavern += 14;
    }
  }

  // Weather shelter: rain/storm pulls wanderers indoors to coffee bar / whiteboard / desk
  if (isRain) {
    scores.tavern += 28;
    scores.library += 20;
    scores.workshop += 10;
    scores.plaza -= 18;
    scores.gate -= 20;
    scores.altar -= 16;
  } else if (isScenic) {
    // Snow / sakura_wind / rainbow_clear / overcast_mist draw glances to the floor-to-ceiling window & hot coffee
    scores.altar += 18;
    scores.tavern += 12;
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
    const initialClock = computeTownClock(now);
    return {
      version: 1,
      groupId,
      clockAnchorMs: now,
      dayCycleMs: TOWN_DAY_CYCLE_MS,
      weather: pickInitialWeather(groupId, initialClock.townHour),
      weatherUpdatedAt: now,
      vividness: DEFAULT_VIVIDNESS_TIER,
      showResidents: true,
      residentMode: "auto",
      layoutSeed: 0,
      activeEvent: null,
      recentCompletions: [],
      lastActiveAt: now,
      lastChronicleAt: 0,
      lastChronicleTownDay: 0,
      budget: normalizeBudgetLedger(undefined, DEFAULT_VIVIDNESS_TIER, now),
      updatedAt: now,
    };
  }

  async ensureTownState(groupId: string, now = this.now()): Promise<TownState> {
    const key = `g:${groupId}`;
    const raw = await this.store.object<TownState>(TOWN_STATE_KIND, key);
    if (raw && raw.version === 1 && raw.groupId === groupId) {
      raw.dayCycleMs = TOWN_DAY_CYCLE_MS;
      raw.weather = isTownWeatherId(raw.weather) ? raw.weather : "partly_cloudy";
      raw.vividness = isVividnessTier(raw.vividness) ? raw.vividness : DEFAULT_VIVIDNESS_TIER;
      if (!isResidentMode(raw.residentMode)) {
        raw.residentMode = raw.showResidents === false ? "off" : "auto";
      }
      raw.showResidents = raw.residentMode !== "off";
      // Immutable per-group layout: always locked to 0 (derived purely from groupId)
      raw.layoutSeed = 0;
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
    const title = sanitizeTownText(rawTitle, 42) || "团队任务";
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
    groupId: string,
    current: TownWeatherId,
    moodWeathers: MoodWeatherId[],
    activeEvent: TownWorldEvent | null,
    townHour: number,
    now: number,
  ): TownWeatherId {
    return computeNextAmbientWeather({
      groupId,
      current,
      moodWeathers,
      activeEvent,
      townHour,
      now,
    });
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
    hasTrophies: boolean;
    viewerOnline: boolean;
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
      // Autonomous Utility AI: re-evaluate every ~35s or whenever returning from a preempted/legacy state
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
          viewerOnline: input.viewerOnline,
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

    const [taskMap, reverseMap, trophies] = await Promise.all([
      this.collectEmployeeTasks(groupId, empIds),
      this.collectReverseQuests(empIds),
      this.loadTrophyShelf(groupId),
    ]);

    const viewerOnline = !this.isGroupPaused(groupId, now);
    const worlds: Array<{
      emp: (typeof employees)[number];
      soul: EmployeeSoul;
      mood: ReturnType<typeof resolveEffectiveMood>;
      moodWeather: MoodWeatherId;
      life: NpcLifeState;
      world: NpcWorldState;
      changed: boolean;
    }> = [];
    const moodWeathers: MoodWeatherId[] = [];
    const intents: NpcIntentUpdate[] = [];

    for (const emp of employees) {
      const [soul, world] = await Promise.all([
        ensureSoul(this.store, emp.id, now),
        this.ensureNpcWorld(groupId, emp.id, now),
      ]);
      const life = await ensureNpcLifeState(this.store, emp.id, {
        now,
        personality: soul.personality,
        traits: soul.traits,
      });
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
        hasTrophies: trophies.trophies.length > 0,
        viewerOnline,
        dtMs,
        now,
      });

      worlds.push({ emp, soul, mood, moodWeather: weather, life, world: res.world, changed: res.changed });
    }

    // Cozy late-night awake guardrail: cap non-sleeping casual nap ratio at <= 25% when a viewer is online
    const wokenIds = new Set(
      enforceLateNightAwakeGuardrail(
        worlds.map((w) => ({ employeeId: w.emp.id, sleeping: Boolean(w.emp.sleeping), world: w.world })),
        { townHour: clock.townHour, viewerOnline, now },
      ),
    );
    for (const entry of worlds) {
      if (wokenIds.has(entry.emp.id)) entry.changed = true;
      if (entry.changed) {
        await this.saveNpcWorld(entry.world);
        const taskInfo = taskMap.get(entry.emp.id);
        intents.push({
          employeeId: entry.emp.id,
          zone: entry.world.zone,
          slotId: entry.world.slotId,
          activity: entry.world.activity,
          priority: entry.world.priority,
          stateVersion: entry.world.stateVersion,
          ...(entry.world.companionId ? { companionId: entry.world.companionId } : {}),
          moodWeather: entry.moodWeather,
          task: this.toTaskSummary(taskInfo?.attention || taskInfo?.active) ?? null,
          reverseQuest: reverseMap.get(entry.emp.id)?.[0] ?? null,
        });
      }
    }

    // Smooth Markov weather transition every 20–40 minutes (or immediately when a world event ends)
    const prevWeather = town.weather;
    const weatherCadence = nextWeatherIntervalMs(groupId, town.weatherUpdatedAt || now);
    if (now - town.weatherUpdatedAt >= weatherCadence || eventChanged) {
      town.weather = this.computeNextWeather(groupId, town.weather, moodWeathers, town.activeEvent, clock.townHour, now);
      town.weatherUpdatedAt = now;
    }

    town.layoutSeed = 0;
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
          layoutSeed: 0,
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

    // Layer 2 Trigger: Encounter Matcher & Ambient Bubbles (ONLY if viewer active and NOT paused!)
    if (viewerOnline) {
      void this.maybeTriggerSpontaneousDrama(group, town, clock.townHour, worlds, now).catch(() => {});
      // Online full-day Briefing check (>= 4 real hours since last briefing & new real calendar day)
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
    worlds: Array<{
      emp: { id: string; name: string; sleeping?: boolean };
      soul: EmployeeSoul;
      mood: { id: MoodId };
      life: NpcLifeState;
      world: NpcWorldState;
    }>,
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
          actorA: {
            employeeId: a.emp.id,
            name: a.emp.name,
            soul: a.soul,
            mood: a.mood.id,
            world: a.world,
            recentNote: epA[0]?.summary,
            lifeBeat: a.life.currentBeat,
            lifeArcId: a.life.activeArcId,
            lifeArcTitle: a.life.arcTitle,
          },
          actorB: {
            employeeId: b.emp.id,
            name: b.emp.name,
            soul: b.soul,
            mood: b.mood.id,
            world: b.world,
            recentNote: epB[0]?.summary,
            lifeBeat: b.life.currentBeat,
            lifeArcId: b.life.activeArcId,
            lifeArcTitle: b.life.arcTitle,
          },
          paused: this.isGroupPaused(group.id, now),
          userId: group.creatorId,
          verifyState: (expected) => this.verifyStateVersions(group.id, expected),
          onTokensUsed: (tokens) => this.recordDramaTokens(group.id, tokens),
        });
        return;
      }
    }

    // 2) Otherwise trigger a solo ambient bubble for an eligible visible NPC
    const speaker = free.find((w) => now - w.world.lastBubbleAt >= 45_000);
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
        lifeBeat: speaker.life.currentBeat,
        lifeArcId: speaker.life.activeArcId,
        lifeArcTitle: speaker.life.arcTitle,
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
  // Offline Fast-Forward Catch-Up (<20ms) + 《工作室简报》
  // -------------------------------------------------------------------------

  async fastForwardOfflineIfNeeded(group: Group, town: TownState, now = this.now()): Promise<TownChronicle | undefined> {
    const offlineMs = now - (town.lastActiveAt || now);
    if (offlineMs < this.opts.offlineThresholdMs) return undefined;
    const offlineHours = offlineMs / 3_600_000;
    const clock = computeTownClock(town.clockAnchorMs, now, town.dayCycleMs);

    const people = await this.engine.groups.people(group);
    const employees = people.filter((p) => p.kind === "employee");
    const trophies = await this.loadTrophyShelf(group.id);
    const viewerOnline = !this.isGroupPaused(group.id, now);

    // Deterministic <20ms fast-forward of all NPC needs, personal life arcs & realistic positions
    const updatedWorlds: Array<{ employeeId: string; sleeping: boolean; world: NpcWorldState }> = [];
    for (const emp of employees) {
      const [soul, world] = await Promise.all([
        ensureSoul(this.store, emp.id, now),
        this.ensureNpcWorld(group.id, emp.id, now),
      ]);
      await ensureNpcLifeState(this.store, emp.id, {
        now,
        personality: soul.personality,
        traits: soul.traits,
      });
      const mood = resolveEffectiveMood(soul, undefined, now);
      if (emp.sleeping) {
        world.zone = "residence";
        world.activity = "sleeping_mode";
        world.priority = "sleeping";
      } else {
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
          viewerOnline,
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
      updatedWorlds.push({ employeeId: emp.id, sleeping: Boolean(emp.sleeping), world });
    }

    enforceLateNightAwakeGuardrail(updatedWorlds, { townHour: clock.townHour, viewerOnline, now });
    await Promise.all(updatedWorlds.map((u) => this.saveNpcWorld(u.world)));

    // Also advance weather smoothly if offline exceeded weather interval
    if (now - town.weatherUpdatedAt >= nextWeatherIntervalMs(group.id, town.weatherUpdatedAt || now)) {
      town.weather = this.computeNextWeather(group.id, town.weather, [], town.activeEvent, clock.townHour, now);
      town.weatherUpdatedAt = now;
    }

    town.layoutSeed = 0;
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
    const [existingChronicles, rumors, trophies] = await Promise.all([
      listChronicles(this.store, group.id, 30),
      loadRumorBoard(this.store, group.id, now),
      this.loadTrophyShelf(group.id),
    ]);
    const issueNumber = (existingChronicles[0]?.issueNumber || 0) + 1;
    const nameById = new Map(employees.map((e) => [e.id, e.name]));

    const skeletons: Array<{
      kind: "work" | "social" | "event" | "quirk";
      zone: TownZoneId;
      involvedEmployeeIds: string[];
      involvedNames: string[];
      fact: string;
    }> = [];

    // 1) Recent work trophies
    for (const tr of trophies.trophies.slice(-2)) {
      const ids = tr.employeeIds.filter((id) => nameById.has(id));
      const pickedIds = ids.length ? ids : employees.slice(0, 1).map((e) => e.id);
      skeletons.push({
        kind: "work",
        zone: "trophy_shelf",
        involvedEmployeeIds: pickedIds,
        involvedNames: pickedIds.map((id) => nameById.get(id) || "同事"),
        fact: `把新纪念物「${tr.title}」摆上了荣誉架`,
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
        involvedNames: ids.map((id) => nameById.get(id) || "同事"),
        fact: `在茶水间咖啡吧聊起近况趣闻：「${rm.currentText}」`,
      });
    }

    // 3) Grounded Personal Life Arc beats (zero tokens!)
    for (const emp of employees.slice(0, 3)) {
      if (skeletons.length >= 4) break;
      const soul = await ensureSoul(this.store, emp.id, now);
      const life = await ensureNpcLifeState(this.store, emp.id, {
        now,
        personality: soul.personality,
        traits: soul.traits,
      });
      skeletons.push({
        kind: "quirk",
        zone: life.category === "warmth" ? "tavern" : "plaza",
        involvedEmployeeIds: [emp.id],
        involvedNames: [emp.name],
        fact: `分享了生活小事：${life.currentBeat}`,
      });
    }

    // 4) Pad up to 3 lively studio daily items if needed
    const fallbackScenes: Array<{ zone: TownZoneId; fact: string; kind: "social" | "quirk" }> = [
      { zone: "tavern", fact: "在咖啡吧围绕水洗埃塞手冲和燕麦拿铁聊得热火朝天", kind: "social" },
      { zone: "guild_board", fact: "早早来到玻璃会议室把任务看板便签重新理了一遍", kind: "quirk" },
      { zone: "altar", fact: "站在落地窗前看云顺手记下了一串新灵感", kind: "quirk" },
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
        involvedNames: ids.map((id) => nameById.get(id) || "同事"),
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

    const [weathers, taskMap, reverseMap, bonds, rumorBoard, trophyShelf, chronicles, readMark, hasModel] =
      await Promise.all([
        employeeMoodWeathers(this.store, employees, viewer.id, now).catch(() => new Map<string, MoodWeatherId>()),
        this.collectEmployeeTasks(groupId, empIds),
        this.collectReverseQuests(empIds),
        listGroupNpcBonds(this.store, groupId),
        loadRumorBoard(this.store, groupId, now),
        this.loadTrophyShelf(groupId),
        listChronicles(this.store, groupId, 1),
        this.store.object<{ issueId: string }>(TOWN_CHRONICLE_READ_KIND, `${viewer.id}:${groupId}`),
        this.drama.hasLightweightModel(),
      ]);

    const viewerOnline = !this.isGroupPaused(groupId, now);
    const stepEntries: Array<{
      emp: (typeof employees)[number];
      mood: ReturnType<typeof resolveEffectiveMood>;
      life: NpcLifeState;
      world: NpcWorldState;
      changed: boolean;
    }> = [];

    for (const emp of employees) {
      const [soul, world] = await Promise.all([
        ensureSoul(this.store, emp.id, now),
        this.ensureNpcWorld(groupId, emp.id, now),
      ]);
      const life = await ensureNpcLifeState(this.store, emp.id, {
        now,
        personality: soul.personality,
        traits: soul.traits,
      });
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
        hasTrophies: trophyShelf.trophies.length > 0,
        viewerOnline,
        dtMs: 0,
        now,
      });
      stepEntries.push({ emp, mood, life, world: step.world, changed: step.changed });
    }

    // Enforce cozy late-night awake guardrail (nap <= 25% of non-sleeping NPCs when viewer is online)
    const wokenIds = new Set(
      enforceLateNightAwakeGuardrail(
        stepEntries.map((s) => ({ employeeId: s.emp.id, sleeping: Boolean(s.emp.sleeping), world: s.world })),
        { townHour: clock.townHour, viewerOnline, now },
      ),
    );

    const npcs: TownNpcSnapshot[] = [];
    for (const entry of stepEntries) {
      if (entry.changed || wokenIds.has(entry.emp.id)) {
        await this.saveNpcWorld(entry.world);
      }
      const tasks = taskMap.get(entry.emp.id);
      const taskSummary = this.toTaskSummary(tasks?.attention || tasks?.active);
      const reverseQuest = reverseMap.get(entry.emp.id)?.[0];

      npcs.push({
        employeeId: entry.emp.id,
        name: entry.emp.name,
        avatar: entry.emp.avatar,
        ownerId: entry.emp.ownerId || "",
        mine: entry.emp.ownerId === viewer.id,
        sleeping: Boolean(entry.emp.sleeping),
        moodWeather: weathers.get(entry.emp.id) || moodToWeather(entry.mood.id),
        zone: entry.world.zone,
        slotId: entry.world.slotId,
        activity: entry.world.activity,
        priority: entry.world.priority,
        stateVersion: entry.world.stateVersion,
        ...(entry.world.companionId ? { companionId: entry.world.companionId } : {}),
        ...(taskSummary ? { task: taskSummary } : {}),
        ...(reverseQuest ? { reverseQuest } : {}),
        lifeBeat: entry.life.currentBeat,
        lifeArcTitle: entry.life.arcTitle,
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
    const paused = !viewerOnline;

    return {
      groupId: group.id,
      groupName: group.name,
      serverTime: now,
      town: {
        groupId: group.id,
        townHour: clock.townHour,
        townDay: clock.townDay,
        dayPhase: clock.dayPhase,
        dayCycleMs: TOWN_DAY_CYCLE_MS,
        weather: town.weather,
        vividness: town.vividness,
        showResidents: town.showResidents,
        residentMode: town.residentMode || (town.showResidents ? "auto" : "off"),
        layoutSeed: 0,
        activeEvent: town.activeEvent,
        budget: this.drama.governor.budgetStatus(town, { hasLightweightModel: hasModel, paused, now }),
      },
      npcs,
      bonds: bondViews,
      rumors: rumorViews,
      trophies: trophyShelf.trophies,
      // Side quests & roundtable topics are disabled (existing SQLite rows ignored safely)
      sideQuests: [],
      tavernTopics: [],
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
    assert(viewer.role !== "viewer", "只读账号不能修改工作室设置");
    // Immutable per-group layout: ignore/strip `layoutSeed` & `randomizeLayout` (always locked to 0).
    const town = await this.store.transaction(async () => {
      const current = await this.ensureTownState(groupId, now);
      if (patch.vividness !== undefined) {
        assert(isVividnessTier(patch.vividness), "不支持的鲜活度档位（需为 off / eco / standard / vivid）");
        current.vividness = patch.vividness;
        current.budget = normalizeBudgetLedger(current.budget, current.vividness, now);
      }
      if (patch.residentMode !== undefined) {
        assert(isResidentMode(patch.residentMode), "不支持的驻店成员模式（需为 auto / all / off）");
        current.residentMode = patch.residentMode;
        current.showResidents = patch.residentMode !== "off";
      } else if (patch.showResidents !== undefined) {
        current.showResidents = Boolean(patch.showResidents);
        current.residentMode = current.showResidents ? (current.residentMode === "all" ? "all" : "auto") : "off";
      }
      current.layoutSeed = 0;
      current.updatedAt = now;
      await this.store.save(TOWN_STATE_KIND, `g:${groupId}`, current);
      return current;
    });
    const clock = computeTownClock(town.clockAnchorMs, now, town.dayCycleMs);
    const hasModel = await this.drama.hasLightweightModel();
    return {
      groupId,
      townHour: clock.townHour,
      townDay: clock.townDay,
      dayPhase: clock.dayPhase,
      dayCycleMs: TOWN_DAY_CYCLE_MS,
      weather: town.weather,
      vividness: town.vividness,
      showResidents: town.showResidents,
      residentMode: town.residentMode || (town.showResidents ? "auto" : "off"),
      layoutSeed: 0,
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
    assert(viewer.role !== "viewer", "只读账号不能在任务看板发布任务");

    const rawText = String(input.text || "").trim();
    assert(rawText.length > 0 || input.images?.length || input.files?.length, "任务内容不能为空");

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
      promptExcerpt: sanitizeTownText(rawText, 48) || "新团队任务",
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
  // Disabled Features: Roundtable Topics & Side Quests (zero token waste)
  // -------------------------------------------------------------------------

  async startTavernTopic(
    viewer: Viewer,
    groupId: string,
    _input: { prompt?: string; participantIds?: string[]; random?: boolean },
  ): Promise<TavernTopic> {
    await this.engine.groups.mine(viewer, groupId);
    assert(viewer.role !== "viewer", "只读账号不能执行该操作");
    throw disabledFeatureError("茶水间话题圆桌功能已停用", "tavern_topic");
  }

  /** Safely returns empty list without crashing on any legacy SQLite rows. */
  async loadGroupSideQuests(_groupId: string): Promise<TownSideQuest[]> {
    return [];
  }

  async listSideQuests(viewer: Viewer, groupId: string): Promise<TownSideQuest[]> {
    await this.engine.groups.mine(viewer, groupId);
    return [];
  }

  async createSideQuest(
    viewer: Viewer,
    groupId: string,
    _input: { title?: string; premise?: string; zone?: unknown; assignedEmployeeIds?: string[]; templateIndex?: number },
  ): Promise<TownSideQuest> {
    await this.engine.groups.mine(viewer, groupId);
    assert(viewer.role !== "viewer", "只读账号不能执行该操作");
    throw disabledFeatureError("趣味支线功能已停用", "side_quest");
  }

  async chooseSideQuestOption(
    viewer: Viewer,
    groupId: string,
    _questId: string,
    _option: unknown,
  ): Promise<{ quest: TownSideQuest; trophy?: TownTrophy }> {
    await this.engine.groups.mine(viewer, groupId);
    assert(viewer.role !== "viewer", "只读账号不能执行该操作");
    throw disabledFeatureError("趣味支线功能已停用", "side_quest");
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
        title: sanitizeTownText(input.title, 28) || "工作室纪念物",
        subtitle: sanitizeTownText(input.subtitle, 64) || "珍藏的团队协作回忆",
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
    let flavorTag = "团队纪念";
    let taskId: string | undefined;

    if (typeof input.taskId === "string" && input.taskId.trim()) {
      const found = await this.store.employeeTask(input.taskId.trim());
      assert(found && group.employees.some((m) => m.id === found.employee), "找不到该工作群成员关联的真实任务");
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

    if (!title) title = TOWN_TROPHY_ICONS.includes(icon) ? "工作室纪念摆件" : "项目纪念册";
    if (!subtitle) subtitle = "记录团队并肩交付的珍贵时刻";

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
            summary: `把「${trophy.title}」摆上了荣誉架留念`,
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
    assert(target, "这位同事不在当前工作群中");

    const peerMap = new Map(people.filter((p) => p.kind === "employee").map((e) => [e.id, e]));
    const [soul, userBond, world, groupBonds, episodic, trophyShelf, reverseMap] = await Promise.all([
      ensureSoul(this.store, employeeId, now),
      this.store.object<EmployeeBond>(BOND_KIND, bondStorageId(employeeId, peerKeyForUser(viewer.id))),
      this.ensureNpcWorld(groupId, employeeId, now),
      listGroupNpcBonds(this.store, groupId),
      getEpisodicEntries(this.store, employeeId, { now, groupId, limit: 10 }),
      this.loadTrophyShelf(groupId),
      this.collectReverseQuests([employeeId]),
    ]);
    const life = await ensureNpcLifeState(this.store, employeeId, {
      now,
      personality: soul.personality,
      traits: soul.traits,
    });

    const mood = resolveEffectiveMood(soul, userBond?.version === 1 ? userBond : undefined, now);
    const stage: RelationshipStage = userBond?.version === 1 ? userBond.stage : target.ownerId === viewer.id ? "acquaintance" : "stranger";

    // Build zero-number event-driven 《共事手记》!
    const coopJournal: CoopJournalEntry[] = [];
    if (userBond?.firstMetAt) {
      coopJournal.push({
        id: "first_met",
        title: "初入工作室",
        detail: `${target.name}正式加入团队，在开放工位安顿好了自己的第一台显示器。`,
        at: userBond.firstMetAt,
      });
    }
    if ((userBond?.tasksDone || 0) >= 1) {
      const doneMilestone =
        (userBond?.tasksDone || 0) >= 10
          ? "默契拉满的核心老搭档，多次一起稳稳收尾重磅项目。"
          : (userBond?.tasksDone || 0) >= 3
            ? "已经并肩完成好几项关键需求，配合节奏越来越顺手。"
            : "一起漂亮交付了最初的团队任务，默契悄然发芽。";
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
        title: "连日并肩",
        detail: "这几天总在工作室和茶水间打照面，早已成了最熟悉的搭档。",
        at: userBond?.lastInteractAt,
      });
    }
    const npcTrophies = trophyShelf.trophies.filter((t) => t.employeeIds.includes(employeeId));
    for (const tr of npcTrophies.slice(-3).reverse()) {
      coopJournal.push({
        id: `trophy_${tr.id}`,
        title: `荣誉留念 · ${tr.title}`,
        detail: tr.subtitle,
        at: tr.earnedAt,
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
        myImpression: bond.views[employeeId]?.impression || `常在工作室碰面的${peer.name}`,
        theirImpression: bond.views[peerId]?.impression || "熟识的同组搭档",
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
      relationshipTitle: STAGE_TITLES[stage] || "同组伙伴",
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
      lifeBeat: life.currentBeat,
      lifeArcTitle: life.arcTitle,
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

  /** Translates upstream API outage / 429 / 5xx bursts into 「信号迷雾波动」 (`mist_outage` → `storm_fog`). */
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
