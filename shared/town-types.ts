import type { MoodWeatherId } from "./mood-weather";
import type { ThoughtActionTarget, ThoughtKind } from "./thoughts";

/**
 * Shared types & pure helpers for 「织星佣兵镇 (Vega Mercenary Town)」.
 *
 * Strictly zero Node-only imports so both Nitro backend and Vite/Vue Vapor frontend can import cleanly.
 * Coordinate rule: backend ONLY stores and emits semantic `(zone, slotId, activity)` — NEVER tile `{x, y}` coordinates!
 */

export const TOWN_DAY_CYCLE_MS = 2 * 60 * 60 * 1000; // 2 real hours = 1 full 24h town day (5 real mins = 1 town hour)

export const TOWN_ZONES = [
  "guild_board",
  "tavern",
  "plaza",
  "workshop",
  "library",
  "gate",
  "altar",
  "residence",
  "trophy_shelf",
] as const;
export type TownZoneId = (typeof TOWN_ZONES)[number];

export const TOWN_ZONE_LABELS: Record<TownZoneId, string> = {
  guild_board: "公会公告板",
  tavern: "星辉酒馆",
  plaza: "喷泉广场",
  workshop: "工坊街区",
  library: "记忆图书馆",
  gate: "远征飞艇港",
  altar: "星陨祭坛",
  residence: "温馨民居",
  trophy_shelf: "镇史纪念架",
};

export const TOWN_TROPHY_ICONS = [
  "all_nighter_lamp",
  "bug_jar",
  "web_frame",
  "golden_scroll",
  "coffee_crown",
  "star_compass",
  "cat_plush",
  "firework_box",
] as const;
export type TownTrophyIcon = (typeof TOWN_TROPHY_ICONS)[number];

export const TOWN_TROPHY_ICON_LABELS: Record<TownTrophyIcon, string> = {
  all_nighter_lamp: "通宵台灯",
  bug_jar: "捉虫标本瓶",
  web_frame: "微型网页画框",
  golden_scroll: "金羽卷轴",
  coffee_crown: "浓缩王冠杯",
  star_compass: "星海罗盘",
  cat_plush: "橘猫小摆件",
  firework_box: "丰收烟花匣",
};

export const NPC_ACTIVITIES = [
  "idle",
  "stroll",
  "work_desk",
  "sit_coffee",
  "nap",
  "sleeping_mode",
  "carry_depart",
  "alert_help",
  "cheer_deliver",
  "chat_pair",
  "inspect_board",
  "read_memory",
  "talking_to_player",
] as const;
export type NpcActivity = (typeof NPC_ACTIVITIES)[number];

export const NPC_ACTIVITY_LABELS: Record<NpcActivity, string> = {
  idle: "正在歇脚发呆",
  stroll: "在街上慢悠悠散步",
  work_desk: "在工坊埋头赶单",
  sit_coffee: "在酒馆露天喝咖啡",
  nap: "在长椅边打个小盹",
  sleeping_mode: "在民居拉帘休息中",
  carry_depart: "背起行囊奔赴工坊",
  alert_help: "在广场挥手求援",
  cheer_deliver: "凯旋交付撒花庆祝",
  chat_pair: "正和镇友碰头唠嗑",
  inspect_board: "在公告板前看悬赏",
  read_memory: "在图书馆翻阅旧笔记",
  talking_to_player: "正专注和你聊天",
};

/** Hard preemption priority order (higher wins, never overridden by autonomous Utility AI). */
export type NpcPriority =
  | "sleeping"
  | "task_attention"
  | "task_running"
  | "talking_to_player"
  | "board_watch"
  | "side_quest"
  | "encounter"
  | "autonomous";

export const VIVIDNESS_TIERS = ["off", "eco", "standard", "vivid"] as const;
export type VividnessTier = (typeof VIVIDNESS_TIERS)[number];

export const RESIDENT_MODES = ["auto", "all", "off"] as const;
export type TownResidentMode = (typeof RESIDENT_MODES)[number];

export const VIVIDNESS_DAILY_TOKEN_CAPS: Record<VividnessTier, number> = {
  off: 0,
  eco: 15_000,
  standard: 40_000,
  vivid: 100_000,
};

export type TownDayPhase = "dawn" | "day" | "dusk" | "evening" | "night";

export type TownWeatherId = MoodWeatherId | "storm_fog";

export type TownEmoteId =
  | "heart"
  | "alert"
  | "question"
  | "idea"
  | "coffee"
  | "zzz"
  | "fire"
  | "sparkle"
  | "music"
  | "sweat";

export type TownBubbleStyle = "speech" | "thought" | "emote" | "shout";

export type TownWorldEventKind =
  | "mist_outage"
  | "harvest_fireworks"
  | "wandering_merchant"
  | "rainstorm_hearth"
  | "coffee_shortage"
  | "tavern_celebration";

export type TownWorldEvent = {
  id: string;
  kind: TownWorldEventKind;
  title: string;
  description: string;
  weatherOverride?: TownWeatherId;
  effect?: "fireworks" | "confetti" | "fog" | "warm_lights";
  startedAt: number;
  endsAt: number;
  announcement?: string;
};

export type TownBudgetLedger = {
  date: string; // YYYY-MM-DD (Beijing date)
  usedTokens: number;
  calls: number;
  lastCallAt: number;
  tier: VividnessTier;
};

/** Persisted in `objects(kind="town-state", id="g:<groupId>")`. */
export type TownState = {
  version: 1;
  groupId: string;
  /** Real epoch ms corresponding to townHour=6.0 of townDay=1 (stable per group so 2h clock is continuous). */
  clockAnchorMs: number;
  dayCycleMs: number;
  weather: TownWeatherId;
  weatherUpdatedAt: number;
  vividness: VividnessTier;
  showResidents: boolean;
  residentMode?: TownResidentMode;
  /** Deterministic per-group Modern Office layout seed (default 0; supports 「一群一户」). */
  layoutSeed?: number;
  activeEvent: TownWorldEvent | null;
  /** Consecutive completed real tasks inside a rolling window to trigger Harvest Fireworks at 3. */
  recentCompletions: number[];
  /** Last real ms when the town simulation ran a live tick or offline catch-up. */
  lastActiveAt: number;
  /** Last real ms when any Chronicle issue was published. */
  lastChronicleAt: number;
  /** Last townDay for which a Chronicle was generated. */
  lastChronicleTownDay: number;
  /** Latest chronicle issue id for quick lookup. */
  latestChronicleId?: string;
  budget: TownBudgetLedger;
  updatedAt: number;
};

export type NpcNeeds = {
  energy: number; // 0..100
  social: number; // 0..100
  focus: number; // 0..100
  curiosity: number; // 0..100
};

/** Persisted in `objects(kind="npc-world-state", id="g:<groupId>:<empId>")`. Semantic only — NEVER tile {x,y}! */
export type NpcWorldState = {
  version: 1;
  groupId: string;
  employeeId: string;
  zone: TownZoneId;
  slotId?: string;
  activity: NpcActivity;
  priority: NpcPriority;
  needs: NpcNeeds;
  /** Optimistic concurrency token incremented on every state transition; stale Layer 2 drama is dropped on mismatch. */
  stateVersion: number;
  companionId?: string;
  /** Optional temporary intent bias created from private 1v1 chat ("先去酒馆歇会儿"). */
  chatIntent?: {
    zone: TownZoneId;
    activity: NpcActivity;
    until: number;
    reason?: string;
  };
  /** Tracks last active real task snapshot observed for preemption & transition celebrations. */
  activeTaskId?: string;
  activeTaskStatus?: string;
  lastMovedAt: number;
  lastEncounterAt: number;
  lastBubbleAt: number;
  updatedAt: number;
};

export type NpcEpisodicKind =
  | "encounter"
  | "board_reaction"
  | "task_milestone"
  | "world_event"
  | "chronicle"
  | "side_quest"
  | "tavern_topic"
  | "chat_note"
  | "rumor_heard"
  | "activity";

export type NpcEpisodicEntry = {
  id: string;
  groupId?: string;
  kind: NpcEpisodicKind;
  zone?: TownZoneId;
  /** Safe, redacted, human-readable 1-line summary (no secrets, no code dumps, no raw numeric scores). */
  summary: string;
  peers?: string[];
  rumorId?: string;
  at: number;
  expiresAt: number;
};

/** Persisted in `objects(kind="npc-episodic", id="<empId>")` (ring buffer max 16 entries / 24h TTL). */
export type NpcEpisodicStore = {
  version: 1;
  employeeId: string;
  entries: NpcEpisodicEntry[];
  /** Change-gate state per private chat session so rapid turns do not re-inject unchanged town context. */
  lastInjectedBySession?: Record<
    string,
    {
      at: number;
      fingerprint: string;
      zone?: TownZoneId;
      latestEntryId?: string;
      latestRumorId?: string;
    }
  >;
  updatedAt: number;
};

export type NpcBondStage = "strangers" | "nodding" | "familiar" | "close" | "inseparable";

export type NpcBondTag =
  | "最佳拍档"
  | "欢喜冤家"
  | "咖啡搭子"
  | "前辈带新人"
  | "默契同行"
  | "夜猫酒友"
  | "八卦同好"
  | "点头之交";

export type NpcBondSideView = {
  /** Internal only — NEVER returned in public API responses. */
  affinity: number;
  stage: NpcBondStage;
  /** Subjective ≤30-char impression written in this NPC's voice. */
  impression: string;
  updatedAt: number;
};

/** Persisted in `objects(kind="npc-bond", id="g:<groupId>:<minId>:<maxId>")`. */
export type NpcBond = {
  version: 1;
  groupId: string;
  pair: [string, string]; // sorted [minId, maxId]
  /** Asymmetric two-sided perspectives keyed by employeeId. */
  views: Record<string, NpcBondSideView>;
  tag: NpcBondTag;
  sharedHistory: Array<{
    summary: string;
    at: number;
  }>;
  interactions: number;
  updatedAt: number;
};

export type TownRumorHolder = {
  employeeId: string;
  hop: number; // 0 = original witness/subject (knows truth), max 3
  versionText: string;
  heardAt: number;
  fromEmployeeId?: string;
};

export type TownRumor = {
  id: string;
  groupId: string;
  /** Sanitized domain-flavor truth seed (hop 0); NEVER contains secrets, credentials, private chat secrets, or code. */
  truthSeed: string;
  /** Safe domain flavor tag (e.g. "通宵攻关" / "捉虫大战" / "网页新作"). */
  flavorTag: string;
  subjectEmployeeId?: string;
  currentText: string;
  maxHopReached: number; // capped at 3
  holders: Record<string, TownRumorHolder>;
  createdAt: number;
  updatedAt: number;
  expiresAt: number;
};

/** Persisted in `objects(kind="town-rumors", id="g:<groupId>")` (max 8 active rumors). */
export type TownRumorBoard = {
  version: 1;
  groupId: string;
  rumors: TownRumor[];
  updatedAt: number;
};

export type TownChronicleItem = {
  id: string;
  headline: string;
  body: string;
  zone: TownZoneId;
  involvedEmployeeIds: string[];
  kind: "work" | "social" | "event" | "quirk" | "side_quest";
  /** Click-to-fly-and-chat opening hint. */
  chatPromptHint?: string;
};

/** Persisted in `objects(kind="town-chronicle", id="g:<groupId>:<issueId>")`. */
export type TownChronicle = {
  version: 1;
  id: string;
  groupId: string;
  issueNumber: number;
  townDay: number;
  title: string;
  subtitle: string;
  weatherSummary: string;
  items: TownChronicleItem[];
  source: "llm" | "template";
  createdAt: number;
  /** Real hours elapsed offline if generated on return. */
  offlineHours?: number;
};

/** Persisted inside `objects(kind="town-trophies", id="g:<groupId>")`. */
export type TownTrophy = {
  id: string;
  groupId: string;
  icon: TownTrophyIcon;
  title: string;
  subtitle: string;
  source: "real_task" | "side_quest" | "world_event";
  /** Anchors directly back to a real task for one-click history review. */
  taskId?: string;
  sideQuestId?: string;
  employeeIds: string[];
  flavorTag?: string;
  earnedAt: number;
  slotIndex: number; // 0..15 display shelf position
};

export type TownTrophyShelf = {
  version: 1;
  groupId: string;
  trophies: TownTrophy[];
  updatedAt: number;
};

export type TownSideQuestStatus = "open" | "awaiting_choice" | "completed";

export type TownSideQuestOption = {
  id: "a" | "b";
  label: string;
  hint: string;
};

/** Persisted in `objects(kind="town-side-quest", id="g:<groupId>:<qid>")`. */
export type TownSideQuest = {
  version: 1;
  id: string;
  groupId: string;
  title: string;
  premise: string;
  zone: TownZoneId;
  status: TownSideQuestStatus;
  assignedEmployeeIds: string[];
  dilemma?: {
    prompt: string;
    options: [TownSideQuestOption, TownSideQuestOption];
  };
  chosenOption?: "a" | "b";
  outcome?: {
    story: string;
    bondSummary?: string;
    trophyId?: string;
    trophyIcon?: TownTrophyIcon;
    trophyTitle?: string;
  };
  createdByUserId: string;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
};

export type TavernTopicTurn = {
  employeeId: string;
  employeeName: string;
  text: string;
  emote?: TownEmoteId;
  delayMs: number;
};

export type TavernTopic = {
  id: string;
  groupId: string;
  prompt: string;
  participantIds: string[];
  turns: TavernTopicTurn[];
  consensusHint?: string;
  source: "llm" | "template";
  createdByUserId: string;
  createdAt: number;
};

export type TavernTopicStore = {
  version: 1;
  groupId: string;
  topics: TavernTopic[];
  updatedAt: number;
};

// ---------------------------------------------------------------------------
// Wire Payloads: Snapshot, Dossier, Viewport & SSE Contract
// ---------------------------------------------------------------------------

export type TownTaskSummary = {
  taskId: string;
  status: string;
  title: string;
  needsAttention: boolean;
  progressText?: string;
  updatedAt: number;
};

export type TownReverseQuest = {
  thoughtId: string;
  kind: ThoughtKind;
  text: string;
  promptHint?: string;
  actionTarget?: ThoughtActionTarget;
  actionLabel?: string;
  createdAt: number;
};

export type TownBubblePayload = {
  id: string;
  /** Group employee id or resident id (`resident:tavern_keeper`, etc.). */
  actorId: string;
  actorKind: "employee" | "resident";
  style: TownBubbleStyle;
  text?: string;
  emote?: TownEmoteId;
  zone: TownZoneId;
  durationMs: number;
  stateVersion?: number;
  createdAt: number;
};

export type TownNpcSnapshot = {
  employeeId: string;
  name: string;
  avatar: string;
  ownerId: string;
  mine: boolean;
  sleeping: boolean;
  moodWeather: MoodWeatherId;
  zone: TownZoneId;
  slotId?: string;
  activity: NpcActivity;
  priority: NpcPriority;
  stateVersion: number;
  companionId?: string;
  task?: TownTaskSummary;
  reverseQuest?: TownReverseQuest;
  activeBubble?: TownBubblePayload;
};

export type TownBondView = {
  pair: [string, string];
  tag: NpcBondTag;
  impressions: Record<string, string>; // employeeId -> ≤30 char qualitative impression (NO numeric affinity!)
  recentMoment?: string;
  updatedAt: number;
};

export type TownRumorView = {
  id: string;
  flavorTag: string;
  currentText: string;
  hop: number;
  subjectEmployeeId?: string;
  holderIds: string[];
  updatedAt: number;
};

export type TownBudgetStatus = {
  tier: VividnessTier;
  usedTokens: number;
  dailyCap: number;
  remainingTokens: number;
  hasLightweightModel: boolean;
  paused: boolean;
};

export type TownSettingsPatch = {
  vividness?: VividnessTier;
  showResidents?: boolean;
  residentMode?: TownResidentMode;
  layoutSeed?: number;
  randomizeLayout?: boolean;
};

export type TownStateView = {
  groupId: string;
  townHour: number; // 0..23.99
  townDay: number;
  dayPhase: TownDayPhase;
  dayCycleMs: number;
  weather: TownWeatherId;
  vividness: VividnessTier;
  showResidents: boolean;
  residentMode: TownResidentMode;
  layoutSeed?: number;
  activeEvent: TownWorldEvent | null;
  budget: TownBudgetStatus;
};

export type TownSnapshot = {
  groupId: string;
  groupName: string;
  serverTime: number;
  town: TownStateView;
  npcs: TownNpcSnapshot[];
  bonds: TownBondView[];
  rumors: TownRumorView[];
  trophies: TownTrophy[];
  sideQuests: TownSideQuest[];
  tavernTopics: TavernTopic[];
  latestChronicle: TownChronicle | null;
  unreadChronicle: boolean;
};

/** Sent by frontend (debounced ~2s) so backend only spends LLM drama tokens on visible zones/NPCs and pauses when tab hidden. */
export type TownViewportSummary = {
  visibleZones?: TownZoneId[];
  visibleNpcIds?: string[];
  focusedNpcId?: string | null;
  hidden?: boolean;
  mode?: "town" | "strip" | "classic";
};

export type NpcIntentUpdate = {
  employeeId: string;
  zone: TownZoneId;
  slotId?: string;
  activity: NpcActivity;
  priority: NpcPriority;
  stateVersion: number;
  companionId?: string;
  moodWeather?: MoodWeatherId;
  task?: TownTaskSummary | null;
  reverseQuest?: TownReverseQuest | null;
};

export type NpcEncounterLine = {
  speakerId: string;
  speakerName: string;
  text: string;
  emote?: TownEmoteId;
  delayMs: number;
};

export type NpcEncounterScript = {
  id: string;
  groupId: string;
  zone: TownZoneId;
  participantIds: string[];
  /** Optimistic concurrency snapshot per participant at generation start. */
  stateVersions: Record<string, number>;
  lines: NpcEncounterLine[];
  bondTag?: NpcBondTag;
  rumorSpread?: {
    rumorId: string;
    hop: number;
    text: string;
  };
  source: "llm" | "template";
  createdAt: number;
};

export type BoardReactionItem = {
  employeeId: string;
  employeeName: string;
  picked: boolean;
  emote: TownEmoteId;
  comment?: string;
  zone: TownZoneId;
  delayMs: number;
  stateVersion: number;
};

export type BoardReactionPayload = {
  id: string;
  groupId: string;
  messageSeq?: number;
  promptExcerpt: string;
  phase: "gather" | "routed";
  items: BoardReactionItem[];
  createdAt: number;
};

/** Discriminated SSE payload types emitted onto `engine.events` & delivered over `/api/events`. */
export type TownSseEvent =
  | {
      type: "npc_intent";
      data: {
        groupId: string;
        townHour: number;
        townDay: number;
        dayPhase: TownDayPhase;
        weather: TownWeatherId;
        intents: NpcIntentUpdate[];
      };
    }
  | {
      type: "npc_bubble";
      data: {
        groupId: string;
        bubble: TownBubblePayload;
      };
    }
  | {
      type: "npc_encounter_script";
      data: {
        groupId: string;
        script: NpcEncounterScript;
      };
    }
  | {
      type: "board_reactions";
      data: {
        groupId: string;
        reactions: BoardReactionPayload;
      };
    }
  | {
      type: "town_event";
      data: {
        groupId: string;
        event: TownWorldEvent | null;
        weather: TownWeatherId;
        townHour: number;
        townDay: number;
        dayPhase: TownDayPhase;
        layoutSeed?: number;
      };
    }
  | {
      type: "town_chronicle";
      data: {
        groupId: string;
        chronicle: TownChronicle;
      };
    }
  | {
      type: "town_side_quest";
      data: {
        groupId: string;
        quest: TownSideQuest;
      };
    }
  | {
      type: "town_trophy";
      data: {
        groupId: string;
        trophy: TownTrophy;
      };
    };

export type TownSseEventType = TownSseEvent["type"];

/** High-frequency movement/intent events skip the 5000-msg replay buffer and shed first on slow links. */
export const TOWN_EPHEMERAL_EVENTS: ReadonlySet<string> = new Set(["npc_intent"]);

/** Low-frequency high-value drama & world events travel on the reliable control stream. */
export const TOWN_RELIABLE_EVENTS: ReadonlySet<string> = new Set([
  "npc_bubble",
  "npc_encounter_script",
  "board_reactions",
  "town_event",
  "town_chronicle",
  "town_side_quest",
  "town_trophy",
]);

export function isTownEventType(type: unknown): type is TownSseEventType {
  return typeof type === "string" && (TOWN_EPHEMERAL_EVENTS.has(type) || TOWN_RELIABLE_EVENTS.has(type));
}

// ---------------------------------------------------------------------------
// Zero-Number Co-op Journal & NPC Dossier API View
// ---------------------------------------------------------------------------

export type CoopJournalEntry = {
  id: string;
  title: string;
  detail: string;
  at?: number;
};

export type NpcRelationDossierItem = {
  peerId: string;
  peerName: string;
  peerAvatar: string;
  tag: NpcBondTag;
  myImpression: string;
  theirImpression: string;
  sharedMoments: string[];
};

export type TownNpcDossier = {
  groupId: string;
  employeeId: string;
  name: string;
  avatar: string;
  mine: boolean;
  sleeping: boolean;
  moodWeather: MoodWeatherId;
  moodLabel: string;
  zone: TownZoneId;
  zoneLabel: string;
  slotId?: string;
  activity: NpcActivity;
  activityLabel: string;
  relationshipTitle: string; // Qualitative only (e.g. "老搭档", "初相识"), NEVER raw affinity numbers!
  coopJournal: CoopJournalEntry[];
  npcRelations: NpcRelationDossierItem[];
  episodicHighlights: Array<{
    id: string;
    kind: NpcEpisodicKind;
    summary: string;
    zone?: TownZoneId;
    at: number;
  }>;
  trophies: TownTrophy[];
  reverseQuests: TownReverseQuest[];
};

// ---------------------------------------------------------------------------
// Pure Clock & Validation Helpers
// ---------------------------------------------------------------------------

export function isTownZoneId(value: unknown): value is TownZoneId {
  return typeof value === "string" && (TOWN_ZONES as readonly string[]).includes(value);
}

export function isTownTrophyIcon(value: unknown): value is TownTrophyIcon {
  return typeof value === "string" && (TOWN_TROPHY_ICONS as readonly string[]).includes(value);
}

export function isVividnessTier(value: unknown): value is VividnessTier {
  return typeof value === "string" && (VIVIDNESS_TIERS as readonly string[]).includes(value);
}

export function isResidentMode(value: unknown): value is TownResidentMode {
  return typeof value === "string" && (RESIDENT_MODES as readonly string[]).includes(value);
}

export function isNpcActivity(value: unknown): value is NpcActivity {
  return typeof value === "string" && (NPC_ACTIVITIES as readonly string[]).includes(value);
}

/** 5-phase day/night classification matching Canvas 2D L3 lighting. */
export function dayPhaseForHour(townHour: number): TownDayPhase {
  const h = ((townHour % 24) + 24) % 24;
  if (h >= 5 && h < 8) return "dawn";
  if (h >= 8 && h < 17) return "day";
  if (h >= 17 && h < 19.5) return "dusk";
  if (h >= 19.5 && h < 22) return "evening";
  return "night";
}

/** Deterministic 2-hour accelerated game-day clock (default starts at 06:00 Day 1 at `clockAnchorMs`). */
export function computeTownClock(
  clockAnchorMs: number,
  nowMs: number,
  dayCycleMs = TOWN_DAY_CYCLE_MS,
): { townHour: number; townDay: number; dayPhase: TownDayPhase } {
  const safeCycle = Math.max(60_000, Number.isFinite(dayCycleMs) ? dayCycleMs : TOWN_DAY_CYCLE_MS);
  const elapsedMs = Math.max(0, nowMs - clockAnchorMs);
  const totalTownHours = 6 + (elapsedMs / safeCycle) * 24;
  const townDay = Math.floor(totalTownHours / 24) + 1;
  const rawHour = totalTownHours % 24;
  const townHour = Math.round(rawHour * 100) / 100;
  return {
    townHour: townHour >= 24 ? 0 : townHour,
    townDay,
    dayPhase: dayPhaseForHour(townHour),
  };
}

export function formatTownHour(townHour: number): string {
  const normalized = ((townHour % 24) + 24) % 24;
  const h = Math.floor(normalized);
  const m = Math.floor((normalized - h) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
