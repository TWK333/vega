import type { MoodWeatherId } from "./mood-weather";

export type ThoughtKind = "upcoming" | "suggestion" | "chatter" | "daydream" | "reflection";

export type ThoughtKindMeta = {
  id: ThoughtKind;
  label: string;
  shortLabel: string;
  tone: "info" | "ok" | "accent" | "dream" | "warm";
  useful: boolean;
  description: string;
};

export const THOUGHT_KINDS: Record<ThoughtKind, ThoughtKindMeta> = {
  upcoming: {
    id: "upcoming",
    label: "近期安排",
    shortLabel: "安排",
    tone: "info",
    useful: true,
    description: "惦记着接下来的日程或手头的任务",
  },
  suggestion: {
    id: "suggestion",
    label: "想推荐你",
    shortLabel: "推荐",
    tone: "ok",
    useful: true,
    description: "顺手想到一件值得试试或提前做的小事",
  },
  reflection: {
    id: "reflection",
    label: "小复盘",
    shortLabel: "复盘",
    tone: "warm",
    useful: true,
    description: "对刚发生的事或细节的一点回味",
  },
  chatter: {
    id: "chatter",
    label: "随口闲聊",
    shortLabel: "闲聊",
    tone: "accent",
    useful: false,
    description: "想找你搭句话、关心一下或开个小玩笑",
  },
  daydream: {
    id: "daydream",
    label: "白日发呆",
    shortLabel: "发呆",
    tone: "dream",
    useful: false,
    description: "没啥正经用处的奇思妙想与碎碎念",
  },
};

export const THOUGHT_KIND_IDS = Object.keys(THOUGHT_KINDS) as ThoughtKind[];

export function isThoughtKind(value: unknown): value is ThoughtKind {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(THOUGHT_KINDS, value);
}

export type BotThought = {
  id: string;
  kind: ThoughtKind;
  text: string;
  promptHint?: string;
  taskId?: string;
  weather?: MoodWeatherId;
  source: "auto" | "manual";
  createdAt: number;
};

export type EmployeeThoughtsView = {
  thoughts: BotThought[];
  autoEnabled: boolean;
  active: boolean;
  lastVisitedAt: number;
  activeUntil: number;
  nextDueAt: number;
  intervalMs: number;
  activeWindowMs: number;
  dailyAutoCount: number;
  dailyAutoLimit: number;
  generating: boolean;
  moodWeather?: MoodWeatherId;
  hasModel: boolean;
};

/** 简洁相对时间，用于思绪气泡角标。 */
export function formatThoughtAgo(timestamp: number, now = Date.now()): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "";
  const diff = Math.max(0, now - timestamp);
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return `${Math.floor(diff / 86_400_000)} 天前`;
}

/** 简洁剩余时间，用于展示距离下次浮现或休眠的时间。 */
export function formatThoughtDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "即将";
  const mins = Math.ceil(ms / 60_000);
  if (mins < 60) return `${mins} 分钟`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem ? `${hours} 小时 ${rem} 分` : `${hours} 小时`;
}
