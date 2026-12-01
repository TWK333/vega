import type { MoodWeatherId } from "./mood-weather";

export type ThoughtKind = "upcoming" | "suggestion" | "chatter" | "daydream" | "reflection";

export type ThoughtActionTarget =
  | "chat"
  | "tasks"
  | "schedule"
  | "browser"
  | "memories"
  | "capabilities"
  | "settings"
  | "principles"
  | "vault"
  | "triggers"
  | "external-mcp"
  | "experiences"
  | "group";

export type ThoughtActionMeta = {
  id: ThoughtActionTarget;
  label: string;
  icon: string;
};

export const THOUGHT_ACTIONS: Record<ThoughtActionTarget, ThoughtActionMeta> = {
  chat: { id: "chat", label: "马上开始聊", icon: "chat" },
  tasks: { id: "tasks", label: "查看任务", icon: "tasks" },
  schedule: { id: "schedule", label: "打开日程表", icon: "calendar" },
  browser: { id: "browser", label: "打开浏览器", icon: "globe" },
  memories: { id: "memories", label: "整理记忆", icon: "memory" },
  capabilities: { id: "capabilities", label: "配技能 / MCP", icon: "zap" },
  settings: { id: "settings", label: "调工作方向", icon: "settings" },
  principles: { id: "principles", label: "看工作原则", icon: "edit" },
  vault: { id: "vault", label: "打开密码本", icon: "key" },
  triggers: { id: "triggers", label: "配置触发器", icon: "repeat" },
  "external-mcp": { id: "external-mcp", label: "看对外 MCP", icon: "plug" },
  experiences: { id: "experiences", label: "看经验图谱", icon: "graph" },
  group: { id: "group", label: "去建群协作", icon: "users" },
};

export const THOUGHT_ACTION_TARGETS = Object.keys(THOUGHT_ACTIONS) as ThoughtActionTarget[];

export function isThoughtActionTarget(value: unknown): value is ThoughtActionTarget {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(THOUGHT_ACTIONS, value);
}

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
    label: "近期计划",
    shortLabel: "计划",
    tone: "info",
    useful: true,
    description: "围绕接下来的日程、在办事项给出可落地计划",
  },
  suggestion: {
    id: "suggestion",
    label: "推荐操作",
    shortLabel: "建议",
    tone: "ok",
    useful: true,
    description: "结合系统功能推荐一件值得现在做的具体操作",
  },
  reflection: {
    id: "reflection",
    label: "自我改进",
    shortLabel: "改进",
    tone: "warm",
    useful: true,
    description: "从现有短板或过往任务出发，提一条改进自身的方案",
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
  actionTarget?: ThoughtActionTarget;
  actionLabel?: string;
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
  maxThoughts: number;
  atLimit: boolean;
  generating: boolean;
  needsInteraction?: boolean;
  sleeping?: boolean;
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
