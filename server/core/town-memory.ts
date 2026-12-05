import { randomBytes } from "node:crypto";
import type { Store } from "./store";
import { estimate } from "./context";
import { Redactor } from "./util";
import {
  NPC_ACTIVITY_LABELS,
  TOWN_ZONE_LABELS,
  computeTownClock,
  type NpcActivity,
  type NpcEpisodicEntry,
  type NpcEpisodicKind,
  type NpcEpisodicStore,
  type NpcWorldState,
  type TownRumor,
  type TownRumorBoard,
  type TownState,
  type TownTrophyIcon,
  type TownWeatherId,
  type TownZoneId,
} from "../../shared/town-types";

/**
 * Tier 1 Town Episodic Memory, Change-Gated Chat Context & Privacy Redaction Guard.
 *
 * Isolation guarantees:
 * - Stored in `objects(kind="npc-episodic", id="<empId>")` — zero DB Schema v6 changes.
 * - NEVER injected into task sessions (`session.taskId`), phase specialists, or group chats.
 * - NEVER mutates `session.frozenSystem`; injected as a change-gated dynamic tail right next to `buildHiddenToneHint`.
 * - Strictly redacted via `Redactor` + secret patterns so credentials, code snippets, or private secrets never enter
 *   episodic summaries or town rumors.
 */

export const NPC_EPISODIC_KIND = "npc-episodic";
export const TOWN_STATE_KIND = "town-state";
export const NPC_WORLD_STATE_KIND = "npc-world-state";
export const TOWN_RUMORS_KIND = "town-rumors";

export const EPISODIC_MAX_ENTRIES = 16;
export const EPISODIC_TTL_MS = 24 * 60 * 60 * 1000;
export const TOWN_CHAT_INJECT_COOLDOWN_MS = 15 * 60 * 1000;
export const TOWN_CHAT_MAX_TOKENS = 180;

const TOWN_SECRET_PATTERNS: ReadonlyArray<{ re: RegExp; replacement: string }> = [
  { re: /-----BEGIN [A-Z0-9 ]+PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]+PRIVATE KEY-----/gi, replacement: "[密钥已脱敏]" },
  { re: /\b(?:sk-[a-zA-Z0-9_-]{12,}|gh[pousr]_[a-zA-Z0-9]{16,}|xox[baprs]-[a-zA-Z0-9-]{10,}|AKIA[0-9A-Z]{16})\b/g, replacement: "[令牌已脱敏]" },
  { re: /\beyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{8,}\b/g, replacement: "[令牌已脱敏]" },
  { re: /\bBearer\s+[a-zA-Z0-9\-._~+/]+=*/gi, replacement: "Bearer [已脱敏]" },
  { re: /([a-z][a-z0-9+.-]*:\/\/)([^/\s:@]+):([^/\s@]+)@/gi, replacement: "$1[凭据已脱敏]@" },
  { re: /\b(password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|cookie|authorization)\b\s*[:=]\s*[^\s,;，；"']+/gi, replacement: "$1=[已脱敏]" },
  { re: /(密码|口令|密钥|令牌|token|验证码|otp|2fa|mfa)\s*[:：=]\s*[A-Za-z0-9._\-+/]{4,}/gi, replacement: "$1[已脱敏]" },
  { re: /```[\s\S]*?```/g, replacement: "[代码片段]" },
];

const SENSITIVE_DETECT_PATTERNS: ReadonlyArray<RegExp> = [
  /-----BEGIN [A-Z0-9 ]+PRIVATE KEY-----/i,
  /\b(?:sk-[a-zA-Z0-9_-]{12,}|gh[pousr]_[a-zA-Z0-9]{16,}|xox[baprs]-[a-zA-Z0-9-]{10,}|AKIA[0-9A-Z]{16})\b/,
  /\beyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{8,}\b/,
  /\bBearer\s+[a-zA-Z0-9\-._~+/]+=*/i,
  /[a-z][a-z0-9+.-]*:\/\/[^/\s:@]+:[^/\s@]+@/i,
  /\b(password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|cookie|authorization)\b\s*[:=]/i,
  /(验证码|otp|one[-\s]?time|2fa|mfa)\s*[:：]?\s*\d{4,8}/i,
  /(?:^|[\s/\\])(?:\.env(?:\.\w+)?|id_rsa|credentials\.json|secrets?\.(?:ya?ml|json|toml))\b/i,
];

const SERIOUS_WORK_PATTERNS: ReadonlyArray<RegExp> = [
  /```/,
  /\b(?:TypeError|ReferenceError|SyntaxError|Error:|Exception|Traceback|SIGKILL|ECONNREFUSED|ETIMEDOUT|HTTP\s*[45]\d\d)\b/i,
  /\b(?:SELECT|INSERT|UPDATE|DELETE|CREATE TABLE|ALTER TABLE|git\s+(?:rebase|merge|cherry-pick|reset))\b/i,
  /排查|报错|异常|崩溃|线上故障|紧急修复|修一下\s*bug|修复\s*bug|debug|stack\s*trace|部署上线|写代码|改代码|重构|接口报错/i,
];

const DAY_PERIOD_LABELS = {
  dawn: "清晨",
  day: "白天",
  dusk: "黄昏",
  evening: "傍晚灯火时",
  night: "星夜",
} as const;

const WEATHER_LABELS: Record<TownWeatherId, string> = {
  sparkle_sun: "晴空万里",
  sun: "晴朗暖阳",
  partly_cloudy: "多云轻风",
  breeze: "微风习习",
  cloudy: "云层偏厚",
  drizzle: "飘着细雨",
  rain: "下着小雨",
  thunder: "阵雨带雷",
  storm_fog: "迷雾断网风暴",
};

function newEpisodicId() {
  return "ep_" + randomBytes(5).toString("hex");
}

function clipChars(value: string, maxChars: number): string {
  const chars = [...value];
  return chars.length > maxChars ? chars.slice(0, maxChars).join("") + "…" : value;
}

/** Detects whether raw text contains credentials, tokens, OTPs, private keys, or sensitive secret filenames. */
export function containsSensitiveSecret(text: string): boolean {
  const raw = String(text || "");
  if (!raw) return false;
  return SENSITIVE_DETECT_PATTERNS.some((re) => re.test(raw));
}

/** Redacts credentials, tokens, code blocks, and known vault secrets before anything enters town memory or rumors. */
export function sanitizeTownText(text: string, maxChars = 120, extraRedactor?: Redactor): string {
  let clean = String(text || "");
  if (extraRedactor) clean = extraRedactor.text(clean);
  for (const { re, replacement } of TOWN_SECRET_PATTERNS) {
    clean = clean.replace(re, replacement);
  }
  clean = clean
    .replace(/https?:\/\/[^\s)）\]】"']+/gi, "[链接]")
    .replace(/\s+/g, " ")
    .trim();
  return clipChars(clean, maxChars);
}

/** Detects serious debugging/engineering/urgent messages so private 1v1 chat avoids whimsical town tone clash. */
export function isSeriousWorkMessage(text: string): boolean {
  const clean = String(text || "").trim();
  if (!clean) return false;
  return SERIOUS_WORK_PATTERNS.some((re) => re.test(clean));
}

export type SafeWorkFlavor = {
  flavorTag: string;
  icon: TownTrophyIcon;
  safeEvent: string;
  trophyTitle: string;
};

/**
 * Extracts a safe, domain-flavor summary from a real task WITHOUT leaking raw code, URLs, credentials,
 * or private business data. Safe to seed town rumors, trophies, and chronicles.
 */
export function extractSafeWorkFlavor(input: {
  title?: string;
  text?: string;
  durationMs?: number;
  hasPreview?: boolean;
  hasFiles?: boolean;
  finishedAt?: number;
  status?: string;
}): SafeWorkFlavor {
  const raw = `${input.title || ""} ${input.text || ""}`;
  // Never echo raw text — classify purely into safe domain archetypes.
  const durationMs = Math.max(0, Number(input.durationMs) || 0);
  const finishedHour = input.finishedAt ? new Date(input.finishedAt).getHours() : -1;
  const isLateNight = finishedHour >= 23 || (finishedHour >= 0 && finishedHour < 5);

  if (input.status === "failed") {
    return {
      flavorTag: "排障受挫",
      icon: "bug_jar",
      safeEvent: "在工坊跟一只棘手怪虫缠斗了一阵，暂时先退回来喘口气",
      trophyTitle: "怪虫记录瓶",
    };
  }
  if (input.hasPreview || /网页|页面|前端|ui|css|html|vue|react|canvas|样式|排版|设计稿|看板/i.test(raw)) {
    return {
      flavorTag: "网页新作",
      icon: "web_frame",
      safeEvent: "刚在工坊雕琢出一份闪亮的可视化新作",
      trophyTitle: "微型网页画框",
    };
  }
  if (/bug|报错|修复|故障|502|500|404|崩溃|排障|调试|测试|test|fix|debug|error/i.test(raw)) {
    return {
      flavorTag: "捉虫攻关",
      icon: "bug_jar",
      safeEvent: "刚在工坊顺手捉住了一只藏得很深的顽固大怪虫",
      trophyTitle: "捉虫标本瓶",
    };
  }
  if (durationMs >= 25 * 60_000 || isLateNight) {
    return {
      flavorTag: "通宵攻关",
      icon: "all_nighter_lamp",
      safeEvent: "点着暖台灯硬生生啃下了一笔硬核大委托",
      trophyTitle: "通宵台灯",
    };
  }
  if (/浏览器|抓取|巡检|监控|定时|爬虫|站点|登录|采集|browser|scrape|monitor/i.test(raw)) {
    return {
      flavorTag: "星海巡航",
      icon: "star_compass",
      safeEvent: "刚驾着飞艇从远方站点巡航满载归来",
      trophyTitle: "星海罗盘",
    };
  }
  if (/调研|报告|文档|总结|分析|整理|方案|评审|设计|doc|report|analysis/i.test(raw) || input.hasFiles) {
    return {
      flavorTag: "金羽卷轴",
      icon: "golden_scroll",
      safeEvent: "刚在工坊封蜡交付了一卷沉甸甸的调研卷轴",
      trophyTitle: "金羽卷轴",
    };
  }
  if (/咖啡|聊天|文案|灵感|点子|创意|策划/i.test(raw)) {
    return {
      flavorTag: "手冲奇谋",
      icon: "coffee_crown",
      safeEvent: "端着咖啡灵光一闪，漂亮收尾了一笔巧活",
      trophyTitle: "浓缩王冠杯",
    };
  }
  return {
    flavorTag: "公会金单",
    icon: "golden_scroll",
    safeEvent: "刚刚干脆利落地交付了一笔公会悬赏金单",
    trophyTitle: "公会荣誉卷轴",
  };
}

/** Zero-token Chat→World intent detector: recognizes casual player cues like "先去酒馆歇会儿". */
export type ChatWorldIntent = {
  zone: TownZoneId;
  activity: NpcActivity;
  durationMs: number;
  reason: string;
};

const CHAT_WORLD_INTENT_RULES: ReadonlyArray<{
  re: RegExp;
  zone: TownZoneId;
  activity: NpcActivity;
  durationMs: number;
  reason: string;
}> = [
  {
    re: /(?:去|到|回|溜达去)?(?:酒馆|吧台|咖啡馆)|喝(?:杯|点|两杯)?(?:咖啡|茶|酒|一杯)|(?:先|去)?歇(?:一)?会儿|休息(?:一)?下|摸会儿鱼/,
    zone: "tavern",
    activity: "sit_coffee",
    durationMs: 12 * 60_000,
    reason: "顺着你的建议去星辉酒馆歇脚喝咖啡",
  },
  {
    re: /(?:去|看看|盯一下|逛逛)(?:公会)?公告板|看看(?:有没有)?新(?:单|任务|悬赏)/,
    zone: "guild_board",
    activity: "inspect_board",
    durationMs: 10 * 60_000,
    reason: "跑去公会公告板瞄一眼最新悬赏",
  },
  {
    re: /(?:去|到|回)图书馆|翻(?:翻|看)旧笔记|整理(?:一下)?记忆|看会儿书/,
    zone: "library",
    activity: "read_memory",
    durationMs: 12 * 60_000,
    reason: "去记忆图书馆安静翻阅手记",
  },
  {
    re: /(?:去|到|逛逛)喷泉|去广场|出去(?:散散步|逛逛|转转|吹吹风|透透气)/,
    zone: "plaza",
    activity: "stroll",
    durationMs: 10 * 60_000,
    reason: "到喷泉广场散步吹吹风",
  },
  {
    re: /(?:去|到|回)工坊|回工位|专心干活/,
    zone: "workshop",
    activity: "work_desk",
    durationMs: 12 * 60_000,
    reason: "回工坊收拾台面准备开工",
  },
  {
    re: /(?:去|看看)(?:远征)?(?:飞艇港|港口|码头)/,
    zone: "gate",
    activity: "stroll",
    durationMs: 10 * 60_000,
    reason: "去飞艇港吹风看起落",
  },
  {
    re: /(?:去|看看)(?:星陨)?祭坛|看星星|观星/,
    zone: "altar",
    activity: "idle",
    durationMs: 10 * 60_000,
    reason: "去星陨祭坛静静发会儿呆",
  },
  {
    re: /(?:去|看看)(?:镇史)?纪念架|看看(?:奖杯|战利品|摆件)/,
    zone: "trophy_shelf",
    activity: "idle",
    durationMs: 10 * 60_000,
    reason: "跑去镇史纪念架欣赏摆件",
  },
  {
    re: /打个盹|小睡(?:一会|会儿|一下)|眯一会儿|回家躺(?:会|一下)/,
    zone: "residence",
    activity: "nap",
    durationMs: 12 * 60_000,
    reason: "回温馨民居打个小盹",
  },
];

export function detectChatWorldIntent(text: string): ChatWorldIntent | undefined {
  const clean = String(text || "").trim();
  if (!clean || clean.length > 240 || isSeriousWorkMessage(clean)) return undefined;
  for (const rule of CHAT_WORLD_INTENT_RULES) {
    if (rule.re.test(clean)) {
      return {
        zone: rule.zone,
        activity: rule.activity,
        durationMs: rule.durationMs,
        reason: rule.reason,
      };
    }
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Tier 1 Ring Buffer Persistence (`objects("npc-episodic", employeeId)`)
// ---------------------------------------------------------------------------

function normalizeEpisodicStore(employeeId: string, raw: NpcEpisodicStore | undefined, now: number): NpcEpisodicStore {
  if (!raw || raw.version !== 1) {
    return { version: 1, employeeId, entries: [], lastInjectedBySession: {}, updatedAt: now };
  }
  const entries = Array.isArray(raw.entries)
    ? raw.entries
        .filter((e) => e && typeof e.id === "string" && typeof e.summary === "string" && e.expiresAt > now)
        .slice(-EPISODIC_MAX_ENTRIES)
    : [];
  const lastInjectedBySession =
    raw.lastInjectedBySession && typeof raw.lastInjectedBySession === "object"
      ? { ...raw.lastInjectedBySession }
      : {};
  // Prune stale session markers older than 7 days so object stays small.
  const cutoff = now - 7 * 24 * 60 * 60 * 1000;
  for (const [sid, mark] of Object.entries(lastInjectedBySession)) {
    if (!mark || typeof mark.at !== "number" || mark.at < cutoff) {
      delete lastInjectedBySession[sid];
    }
  }
  return {
    version: 1,
    employeeId,
    entries,
    lastInjectedBySession,
    updatedAt: Number(raw.updatedAt) || now,
  };
}

export async function loadEpisodicStore(store: Store, employeeId: string, now = Date.now()): Promise<NpcEpisodicStore> {
  const raw = await store.object<NpcEpisodicStore>(NPC_EPISODIC_KIND, employeeId);
  return normalizeEpisodicStore(employeeId, raw, now);
}

export async function appendEpisodicEntry(
  store: Store,
  employeeId: string,
  input: {
    groupId?: string;
    kind: NpcEpisodicKind;
    zone?: TownZoneId;
    summary: string;
    peers?: string[];
    rumorId?: string;
    ttlMs?: number;
  },
  opts: { now?: number; redactor?: Redactor } = {},
): Promise<NpcEpisodicEntry | undefined> {
  const now = opts.now ?? Date.now();
  const safeSummary = sanitizeTownText(input.summary, 110, opts.redactor);
  if (!safeSummary) return undefined;
  const entry: NpcEpisodicEntry = {
    id: newEpisodicId(),
    ...(input.groupId ? { groupId: input.groupId } : {}),
    kind: input.kind,
    ...(input.zone ? { zone: input.zone } : {}),
    summary: safeSummary,
    ...(input.peers?.length ? { peers: [...new Set(input.peers)].slice(0, 5) } : {}),
    ...(input.rumorId ? { rumorId: input.rumorId } : {}),
    at: now,
    expiresAt: now + Math.max(60_000, input.ttlMs ?? EPISODIC_TTL_MS),
  };
  await store.transaction(async () => {
    const doc = await loadEpisodicStore(store, employeeId, now);
    // Avoid back-to-back exact duplicate summaries within 2 minutes.
    const tail = doc.entries.at(-1);
    if (tail && tail.summary === entry.summary && now - tail.at < 120_000) return;
    doc.entries = [...doc.entries, entry].slice(-EPISODIC_MAX_ENTRIES);
    doc.updatedAt = now;
    await store.save(NPC_EPISODIC_KIND, employeeId, doc);
  });
  return entry;
}

export async function getEpisodicEntries(
  store: Store,
  employeeId: string,
  opts: { now?: number; groupId?: string; limit?: number } = {},
): Promise<NpcEpisodicEntry[]> {
  const now = opts.now ?? Date.now();
  const doc = await loadEpisodicStore(store, employeeId, now);
  const filtered = opts.groupId
    ? doc.entries.filter((e) => !e.groupId || e.groupId === opts.groupId)
    : doc.entries;
  const limit = opts.limit ?? EPISODIC_MAX_ENTRIES;
  return filtered.slice(-limit).reverse();
}

export async function clearEmployeeEpisodic(store: Store, employeeId: string): Promise<void> {
  await store.remove(NPC_EPISODIC_KIND, employeeId);
}

// ---------------------------------------------------------------------------
// Change-Gated Private 1v1 Chat Context Builder (≤180 tokens, zero cache bust)
// ---------------------------------------------------------------------------

function trimToTokenBudget(parts: string[], maxTokens: number): string {
  const result: string[] = [];
  for (const part of parts) {
    if (!part) continue;
    const candidate = [...result, part].join(" ");
    if (estimate(candidate) <= maxTokens) {
      result.push(part);
    } else if (result.length === 0) {
      // Truncate the single clause cleanly until within budget.
      let chars = [...part];
      while (chars.length > 20 && estimate(chars.join("") + "…") > maxTokens) {
        chars = chars.slice(0, Math.floor(chars.length * 0.85));
      }
      result.push(chars.join("") + "…");
      break;
    }
  }
  return result.join(" ");
}

/**
 * Finds the most recently active group town state containing `employeeId`.
 */
async function resolveEmployeeTownContext(
  store: Store,
  employeeId: string,
  preferredGroupId?: string,
): Promise<{
  groupId: string;
  town?: TownState;
  npc?: NpcWorldState;
  rumors?: TownRumorBoard;
} | undefined> {
  if (preferredGroupId) {
    const [town, npc, rumors] = await Promise.all([
      store.object<TownState>(TOWN_STATE_KIND, `g:${preferredGroupId}`),
      store.object<NpcWorldState>(NPC_WORLD_STATE_KIND, `g:${preferredGroupId}:${employeeId}`),
      store.object<TownRumorBoard>(TOWN_RUMORS_KIND, `g:${preferredGroupId}`),
    ]);
    if (town || npc) return { groupId: preferredGroupId, town, npc, rumors };
  }
  const rows = (await store.all(
    "SELECT id, data FROM objects WHERE kind=? AND id LIKE ?",
    NPC_WORLD_STATE_KIND,
    `g:%:${employeeId}`,
  )) as Array<{ id: string; data: string }>;
  if (!rows.length) return undefined;
  let bestNpc: NpcWorldState | undefined;
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.data) as NpcWorldState;
      if (parsed?.employeeId === employeeId && (!bestNpc || (parsed.updatedAt || 0) > (bestNpc.updatedAt || 0))) {
        bestNpc = parsed;
      }
    } catch { /* ignore malformed row */ }
  }
  if (!bestNpc) return undefined;
  const [town, rumors] = await Promise.all([
    store.object<TownState>(TOWN_STATE_KIND, `g:${bestNpc.groupId}`),
    store.object<TownRumorBoard>(TOWN_RUMORS_KIND, `g:${bestNpc.groupId}`),
  ]);
  return { groupId: bestNpc.groupId, town, npc: bestNpc, rumors };
}

export type BuildTownChatContextInput = {
  employeeId: string;
  sessionId: string;
  groupId?: string;
  userText?: string;
  now?: number;
  /** Skip cooldown check (e.g. unit testing or explicit refresh). */
  force?: boolean;
};

/**
 * Builds a concise (≤180 tokens), natural-voice town context tail for private 1v1 chat ONLY.
 *
 * Change-gated: returns `""` on rapid consecutive turns within 15 min when zone, episodic entries,
 * and heard rumors have not changed — preventing `attachDynamic` from piling up stale snapshots.
 */
export async function buildTownChatContext(
  store: Store,
  input: BuildTownChatContextInput,
): Promise<string> {
  const now = input.now ?? Date.now();
  const serious = isSeriousWorkMessage(input.userText || "");
  const [episodicDoc, resolved] = await Promise.all([
    loadEpisodicStore(store, input.employeeId, now),
    resolveEmployeeTownContext(store, input.employeeId, input.groupId),
  ]);

  const town = resolved?.town;
  const npc = resolved?.npc;
  const activeEntries = episodicDoc.entries.filter(
    (e) => e.expiresAt > now && (!resolved?.groupId || !e.groupId || e.groupId === resolved.groupId),
  );
  const heldRumors: Array<{ rumor: TownRumor; hop: number; versionText: string }> = [];
  for (const r of resolved?.rumors?.rumors || []) {
    if (r.expiresAt <= now) continue;
    const holder = r.holders?.[input.employeeId];
    if (holder) {
      heldRumors.push({ rumor: r, hop: holder.hop, versionText: holder.versionText });
    } else if (r.subjectEmployeeId === input.employeeId) {
      heldRumors.push({ rumor: r, hop: 0, versionText: r.truthSeed });
    }
  }
  heldRumors.sort((a, b) => b.rumor.updatedAt - a.rumor.updatedAt);

  // If this employee has never lived in any town and has no episodic memory, stay silent.
  if (!npc && !activeEntries.length && !heldRumors.length) return "";

  const latestEntryId = activeEntries.at(-1)?.id;
  const latestRumor = heldRumors[0];
  const latestRumorId = latestRumor ? `${latestRumor.rumor.id}:${latestRumor.hop}` : undefined;
  const zone = npc?.zone;
  const fingerprint = [
    zone || "",
    npc?.activity || "",
    town?.activeEvent?.id || "",
    latestEntryId || "",
    latestRumorId || "",
    serious ? "serious" : "casual",
  ].join("|");

  // Change-gate: avoid re-injecting identical snapshots across rapid turns within 15 minutes.
  const prev = episodicDoc.lastInjectedBySession?.[input.sessionId];
  if (!input.force && prev) {
    const elapsed = now - prev.at;
    const zoneChanged = zone !== prev.zone;
    const entryChanged = latestEntryId !== prev.latestEntryId;
    const rumorChanged = latestRumorId !== prev.latestRumorId;
    if (elapsed < TOWN_CHAT_INJECT_COOLDOWN_MS && !zoneChanged && !entryChanged && !rumorChanged) {
      return "";
    }
  }

  const parts: string[] = [];

  if (town && npc) {
    const clock = computeTownClock(town.clockAnchorMs, now, town.dayCycleMs);
    const period = DAY_PERIOD_LABELS[clock.dayPhase];
    const weatherText = WEATHER_LABELS[town.weather] || "微风";
    const zoneLabel = TOWN_ZONE_LABELS[npc.zone] || "镇上";
    const actLabel = NPC_ACTIVITY_LABELS[npc.activity] || "歇脚";
    parts.push(`此刻织星镇正值${period}（${weatherText}），你刚在${zoneLabel}${actLabel}。`);
    if (town.activeEvent && town.activeEvent.endsAt > now) {
      parts.push(`镇上正热闹着「${town.activeEvent.title}」。`);
    }
  } else if (npc) {
    parts.push(`你此刻在织星镇的${TOWN_ZONE_LABELS[npc.zone] || "街上"}。`);
  }

  // Serious work message? Keep town flavor ultra-thin so tone never clashes with troubleshooting.
  if (serious) {
    parts.push("对方眼下在聊正事或排查问题，优先沉稳专注解决问题，不必主动扯小镇日常。");
  } else {
    const recentHighlights = activeEntries.slice(-2).reverse();
    if (recentHighlights.length) {
      parts.push(`刚才的见闻：${recentHighlights.map((e) => e.summary).join("；")}。`);
    }
    if (latestRumor) {
      if (latestRumor.hop === 0) {
        parts.push(`关于「${latestRumor.versionText}」你是当事人，心里清楚真相，若对方提起传歪的传闻可以笑着澄清。`);
      } else {
        parts.push(`你刚听镇友聊起一则小道消息：「${latestRumor.versionText}」。`);
      }
    }
    parts.push("仅作此刻身处小镇的自然语境，顺手接茬即可，勿生硬播报或提任何设定词。");
  }

  const text = trimToTokenBudget(parts, TOWN_CHAT_MAX_TOKENS);
  if (!text) return "";

  // Persist change-gate marker so subsequent rapid turns stay quiet.
  await store.transaction(async () => {
    const fresh = await loadEpisodicStore(store, input.employeeId, now);
    fresh.lastInjectedBySession = fresh.lastInjectedBySession || {};
    fresh.lastInjectedBySession[input.sessionId] = {
      at: now,
      fingerprint,
      zone,
      latestEntryId,
      latestRumorId,
    };
    fresh.updatedAt = now;
    await store.save(NPC_EPISODIC_KIND, input.employeeId, fresh);
  }).catch(() => {});

  return text;
}

/** Records a safe, redacted zero-token episodic note after a private chat message (never stores raw private secrets). */
export async function recordPrivateChatEpisodic(
  store: Store,
  input: {
    employeeId: string;
    groupId?: string;
    zone?: TownZoneId;
    userText: string;
    intent?: ChatWorldIntent;
    now?: number;
  },
): Promise<void> {
  const now = input.now ?? Date.now();
  if (input.intent) {
    await appendEpisodicEntry(
      store,
      input.employeeId,
      {
        groupId: input.groupId,
        kind: "chat_note",
        zone: input.intent.zone,
        summary: `刚和伙伴聊完，${input.intent.reason}`,
      },
      { now },
    );
    return;
  }
  if (containsSensitiveSecret(input.userText)) return;
  const summary = isSeriousWorkMessage(input.userText)
    ? "刚在街角和伙伴认真对了一下工作细节"
    : "刚在街角和伙伴轻松聊了几句近况";
  await appendEpisodicEntry(
    store,
    input.employeeId,
    {
      groupId: input.groupId,
      kind: "chat_note",
      zone: input.zone,
      summary,
    },
    { now },
  );
}
