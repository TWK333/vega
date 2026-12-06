// Shared pure UI helpers, visual metadata, and cached atlas loader for 「织星工作室 · Vega Studio」.

import {
  TOWN_TROPHY_ICONS,
  TOWN_TROPHY_ICON_LABELS,
  TOWN_ZONE_LABELS,
  NPC_ACTIVITY_LABELS,
  VIVIDNESS_DAILY_TOKEN_CAPS,
  formatTownHour,
} from "../../shared/town-types";
import {
  OFFICE_ENGINE_STYLES,
  OFFICE_ENGINE_STYLE_META,
  OFFICE_ZONE_LABELS,
} from "../../shared/office-layout";
import { getPixelSprite } from "./pixel-avatar.js";
import { resolvePixelAvatar } from "../../shared/employee-avatars";

export {
  TOWN_TROPHY_ICONS,
  TOWN_TROPHY_ICON_LABELS,
  TOWN_ZONE_LABELS,
  OFFICE_ZONE_LABELS,
  OFFICE_ENGINE_STYLES,
  OFFICE_ENGINE_STYLE_META,
  NPC_ACTIVITY_LABELS,
  formatTownHour,
};

export const OFFICE_ARCHETYPE_SHORT_LABELS = Object.freeze({
  classic: "经典型",
  mirrored: "镜像工坊",
  atrium: "中庭双廊",
  panoramic: "全景窗台",
});

export const OFFICE_CAMERA_PRESETS = Object.freeze([
  { id: "overview", label: "全景", title: "工作室全景视角" },
  { id: "desks", label: "工位", title: "聚焦研发工位区" },
  { id: "strategy", label: "会议室", title: "聚焦玻璃战略室" },
  { id: "coffee", label: "咖啡吧", title: "聚焦意式咖啡吧" },
]);

export function getOfficeArchetypeShortLabel(archetypeId) {
  return OFFICE_ARCHETYPE_SHORT_LABELS[archetypeId] || "经典型";
}

export function formatOfficeFloorplanLabel(layout) {
  if (!layout) return "北欧原木 · 经典型";
  const themeLabel = layout.theme?.label || "北欧原木";
  const archShort = getOfficeArchetypeShortLabel(layout.archetypeId);
  return `${themeLabel} · ${archShort}`;
}

export const TOWN_DAY_PHASES = Object.freeze({
  dawn: { label: "拂晓", icon: "🌅", tint: "#f0a341" },
  day: { label: "白昼", icon: "☀️", tint: "#2860e1" },
  dusk: { label: "黄昏", icon: "🌇", tint: "#d97706" },
  evening: { label: "暮色", icon: "🌆", tint: "#7c5ce6" },
  night: { label: "星夜", icon: "🌙", tint: "#4f6db8" },
});

export const TOWN_WEATHER_META = Object.freeze({
  sparkle_sun: { label: "晴空澄澈", short: "晴朗", icon: "✨" },
  sun: { label: "暖阳微醺", short: "暖阳", icon: "☀️" },
  partly_cloudy: { label: "多云晴朗", short: "多云", icon: "⛅" },
  breeze: { label: "清风拂窗", short: "清风", icon: "🍃" },
  cloudy: { label: "薄云轻掩", short: "阴云", icon: "☁️" },
  drizzle: { label: "窗外细雨", short: "细雨", icon: "🌦️" },
  rain: { label: "落雨听檐", short: "落雨", icon: "🌧️" },
  thunder: { label: "阵雷急雨", short: "雷雨", icon: "⛈️" },
  storm_fog: { label: "都市薄雾", short: "薄雾", icon: "🌫️" },
});

export const RESIDENT_MODE_OPTIONS = Object.freeze([
  { id: "auto", label: "智能", desc: "<3 成员显示全部常驻角色，≥3 仅留咖啡师值守吧台" },
  { id: "all", label: "全部", desc: "常驻显示咖啡师老麦、助理星璃与信使阿羽" },
  { id: "off", label: "隐藏", desc: "仅显示你的团队成员" },
]);

export const TOWN_EMOTE_GLYPHS = Object.freeze({
  heart: "❤️",
  alert: "❗",
  question: "❓",
  idea: "💡",
  coffee: "☕",
  zzz: "💤",
  fire: "🔥",
  sparkle: "✨",
  music: "🎵",
  sweat: "💦",
});

export const VIVIDNESS_OPTIONS = Object.freeze([
  {
    id: "vivid",
    label: "高活态剧场",
    badge: "默认",
    cap: VIVIDNESS_DAILY_TOKEN_CAPS.vivid,
    desc: "高频茶水间闲聊、偶遇对戏与工作室随笔（~100K/日，离屏 0 Token）",
  },
  {
    id: "standard",
    label: "标准日常",
    badge: "",
    cap: VIVIDNESS_DAILY_TOKEN_CAPS.standard,
    desc: "均衡节奏的团队互动与工作室晨报（~40K/日）",
  },
  {
    id: "eco",
    label: "轻省微动",
    badge: "",
    cap: VIVIDNESS_DAILY_TOKEN_CAPS.eco,
    desc: "只在关键节点偶发短互动（~15K/日）",
  },
  {
    id: "off",
    label: "纯零 Token",
    badge: "0 消耗",
    cap: 0,
    desc: "仅跑零 Token 空间漫游、工位作息与常驻角色问候",
  },
]);

export const SIDE_QUEST_PRESETS = Object.freeze([
  {
    templateIndex: 0,
    title: "寻回偷吃咖啡吧可颂的橘猫",
    premise: "清晨刚摆上玻璃罩的三只黄油可颂不翼而飞，中庭地毯留下一串可疑的梅花脚印。",
    zone: "plaza",
    emoji: "🥐",
  },
  {
    templateIndex: 1,
    title: "调查落地窗深夜星光反射事件",
    premise: "有晚归同事目击全景窗台半夜泛起蓝绿色星芒，怀疑是调试台灯和玻璃幕墙产生了奇妙折射。",
    zone: "altar",
    emoji: "🔮",
  },
  {
    templateIndex: 2,
    title: "护送手冲精品豆穿过雨雾街区",
    premise: "意式咖啡吧订购的秘制深烘豆卡在楼下快递站，眼看下午茶时间要断供了！",
    zone: "gate",
    emoji: "☕",
  },
  {
    templateIndex: 3,
    title: "整理战略白板上的神秘涂鸦便利贴",
    premise: "昨晚不知谁在磨砂玻璃白板上贴满歪扭小星星，把迭代路线图粘成了一座迷宫。",
    zone: "guild_board",
    emoji: "🫧",
  },
]);

export const TAVERN_TOPIC_CHIPS = Object.freeze([
  "如果给工作室加一项最离谱但好用的新设施，你投给什么？",
  "大家最想把哪类重复麻烦事彻底自动化掉，从此优雅喝咖啡？",
  "深夜灵感派和清晨早起派，到底哪边交付效率更高？",
  "如果明天工作室落地窗外能换一片风景，你最想看海、竹林还是雪山？",
  "最近手头这些任务里，有没有哪件事其实可以换个更巧妙的捷径？",
  "手冲黑咖、燕麦拿铁还是气泡水——谁才是工位续命之王？",
]);

export const CHRONICLE_KIND_META = Object.freeze({
  work: { label: "团队交付", icon: "📋", tone: "blue" },
  social: { label: "茶水间趣闻", icon: "☕", tone: "rose" },
  event: { label: "工作室动态", icon: "✨", tone: "amber" },
  quirk: { label: "奇妙瞬间", icon: "💡", tone: "teal" },
  side_quest: { label: "微奇遇战报", icon: "🧭", tone: "sage" },
});

const STUDIO_ACTIVITY_LABELS = Object.freeze({
  sit_coffee: "在咖啡吧品尝手冲",
  browse_board: "在玻璃战略室浏览看板",
  chat_pair: "在茶水间结伴闲聊",
  watch_fireworks: "在全景窗台欣赏烟火",
});

export function getZoneLabel(zone) {
  return OFFICE_ZONE_LABELS[zone] || TOWN_ZONE_LABELS[zone] || "织星工作室";
}

export function getActivityLabel(activity) {
  return STUDIO_ACTIVITY_LABELS[activity] || NPC_ACTIVITY_LABELS[activity] || "正在空间漫步";
}

export function getWeatherInfo(weather) {
  return TOWN_WEATHER_META[weather] || TOWN_WEATHER_META.sun;
}

/** Human-friendly weather summary for Morning Chronicle (replaces raw weather enum IDs like "partly_cloudy"). */
export function formatChronicleWeather(raw) {
  const text = String(raw || "").trim();
  if (!text) return `${TOWN_WEATHER_META.sun.icon} ${TOWN_WEATHER_META.sun.label}`;
  if (TOWN_WEATHER_META[text]) {
    const info = TOWN_WEATHER_META[text];
    return `${info.icon} ${info.label}`;
  }
  let replaced = text;
  for (const [id, info] of Object.entries(TOWN_WEATHER_META)) {
    if (replaced.includes(id)) {
      replaced = replaced.replaceAll(id, `${info.icon} ${info.label}`);
    }
  }
  return replaced;
}

export function getDayPhaseInfo(phase) {
  return TOWN_DAY_PHASES[phase] || TOWN_DAY_PHASES.day;
}

export function getRoleTitle(avatar, employeeId) {
  const resolved = resolvePixelAvatar(avatar, employeeId || "");
  const sprite = getPixelSprite(resolved.role);
  return sprite?.name || sprite?.label || "团队成员";
}

export function getPixelPropsForAvatar(avatar, employeeId) {
  const resolved = resolvePixelAvatar(avatar, employeeId || "");
  return { role: resolved.role, hex: resolved.hex };
}

export function formatShortTownDate(ts) {
  if (!ts) return "";
  try {
    const d = new Date(ts);
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    const h = String(d.getHours()).padStart(2, "0");
    const min = String(d.getMinutes()).padStart(2, "0");
    return `${m}-${day} ${h}:${min}`;
  } catch {
    return "";
  }
}

export function formatRelativeAge(ts) {
  if (!ts) return "";
  const diff = Math.max(0, Date.now() - ts);
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return "刚刚";
  if (mins < 60) return `${mins} 分钟前`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} 小时前`;
  const days = Math.floor(hrs / 24);
  return `${days} 天前`;
}

/** Detect serious work/error context so 3x portrait locks into calm listening mode. */
export function isSeriousContextText(text) {
  const s = String(text || "");
  if (!s) return false;
  return /报错|异常|崩溃|故障|事故|紧急|线上|生产环境|回滚|修复|error|exception|stack\s*trace|traceback|50[0234]|40[134]|bug|fix|panic|segfault|```/i.test(s);
}

// Shared module-level cache for `/town/town-atlas.json` + `/town/town-atlas.png` (used by Trophy modal 16px icons)
let atlasPromise = null;
let cachedAtlas = null;

export function loadTownAtlas() {
  if (cachedAtlas) return Promise.resolve(cachedAtlas);
  if (atlasPromise) return atlasPromise;
  atlasPromise = (async () => {
    try {
      const resp = await fetch("/town/town-atlas.json", { cache: "force-cache" });
      if (!resp.ok) throw Error(`Atlas HTTP ${resp.status}`);
      const data = await resp.json();
      const imageUrl = data?.image || "/town/town-atlas.png";
      let image = null;
      if (typeof Image !== "undefined") {
        image = await new Promise((resolve) => {
          const img = new Image();
          img.decoding = "async";
          img.onload = () => resolve(img);
          img.onerror = () => resolve(null);
          img.src = imageUrl;
        });
      }
      cachedAtlas = { data, image, url: imageUrl };
      return cachedAtlas;
    } catch {
      atlasPromise = null;
      return { data: null, image: null, url: "/town/town-atlas.png" };
    }
  })();
  return atlasPromise;
}

/** Compute crisp CSS sprite-sheet styles for a 16x16 trophy icon scaled to `size` px. */
export function trophySpriteStyle(atlasData, iconId, size = 48) {
  const rect = atlasData?.trophies?.[iconId];
  const sheetW = atlasData?.width || 512;
  const sheetH = atlasData?.height || 336;
  if (!rect) return null;
  const scale = size / (rect.w || 16);
  return {
    width: `${size}px`,
    height: `${size}px`,
    backgroundImage: `url(${atlasData?.image || "/town/town-atlas.png"})`,
    backgroundRepeat: "no-repeat",
    backgroundSize: `${Math.round(sheetW * scale)}px ${Math.round(sheetH * scale)}px`,
    backgroundPosition: `-${Math.round(rect.x * scale)}px -${Math.round(rect.y * scale)}px`,
    imageRendering: "pixelated",
  };
}
