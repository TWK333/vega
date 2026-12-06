// Shared pure UI helpers, visual metadata, and cached atlas loader for 「织星佣兵镇 (Vega Mercenary Town)」.

import {
  TOWN_TROPHY_ICONS,
  TOWN_TROPHY_ICON_LABELS,
  TOWN_ZONE_LABELS,
  NPC_ACTIVITY_LABELS,
  VIVIDNESS_DAILY_TOKEN_CAPS,
  formatTownHour,
} from "../../shared/town-types";
import { getPixelSprite } from "./pixel-avatar.js";
import { resolvePixelAvatar } from "../../shared/employee-avatars";

export { TOWN_TROPHY_ICONS, TOWN_TROPHY_ICON_LABELS, TOWN_ZONE_LABELS, NPC_ACTIVITY_LABELS, formatTownHour };

export const TOWN_DAY_PHASES = Object.freeze({
  dawn: { label: "拂晓", icon: "🌅", tint: "#f0a341" },
  day: { label: "白昼", icon: "☀️", tint: "#e87a58" },
  dusk: { label: "黄昏", icon: "🌇", tint: "#d4732f" },
  evening: { label: "暮色", icon: "🏮", tint: "#8c65a8" },
  night: { label: "星夜", icon: "🌙", tint: "#476296" },
});

export const TOWN_WEATHER_META = Object.freeze({
  sparkle_sun: { label: "晴空闪耀", short: "晴朗", icon: "✨" },
  sun: { label: "暖阳微醺", short: "暖阳", icon: "☀️" },
  partly_cloudy: { label: "多云晴朗", short: "多云", icon: "⛅" },
  breeze: { label: "清风拂面", short: "清风", icon: "🍃" },
  cloudy: { label: "云层轻掩", short: "阴云", icon: "☁️" },
  drizzle: { label: "绵绵细雨", short: "细雨", icon: "🌦️" },
  rain: { label: "落雨听檐", short: "落雨", icon: "🌧️" },
  thunder: { label: "阵雷急雨", short: "雷雨", icon: "⛈️" },
  storm_fog: { label: "迷雾风暴", short: "迷雾", icon: "🌫️" },
});

export const RESIDENT_MODE_OPTIONS = Object.freeze([
  { id: "auto", label: "智能", desc: "<3 市民显示全部，≥3 仅留老麦值守酒馆" },
  { id: "all", label: "全部", desc: "常驻显示老麦、星璃与邮差阿羽" },
  { id: "off", label: "隐藏", desc: "仅显示你的热心市民" },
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
    label: "高戏剧剧场",
    badge: "默认",
    cap: VIVIDNESS_DAILY_TOKEN_CAPS.vivid,
    desc: "高频偶遇对戏、传闻失真与街头自语（~100K/日，离屏 0 Token）",
  },
  {
    id: "standard",
    label: "标准活态",
    badge: "",
    cap: VIVIDNESS_DAILY_TOKEN_CAPS.standard,
    desc: "均衡节奏的镇内互动与晨报编年史（~40K/日）",
  },
  {
    id: "eco",
    label: "轻省微动",
    badge: "",
    cap: VIVIDNESS_DAILY_TOKEN_CAPS.eco,
    desc: "只在重要时刻偶发微剧情（~15K/日）",
  },
  {
    id: "off",
    label: "纯零 Token",
    badge: "0 消耗",
    cap: 0,
    desc: "仅跑零 Token 物理漫游、作息日程与原住民对话",
  },
]);

export const SIDE_QUEST_PRESETS = Object.freeze([
  {
    templateIndex: 0,
    title: "寻回偷吃烘焙师可颂的橘猫",
    premise: "清晨刚出炉的三只黄油可颂不翼而飞，喷泉广场留下一串可疑的梅花小脚印。",
    zone: "plaza",
    emoji: "🥐",
  },
  {
    templateIndex: 1,
    title: "调查喷泉深夜发光事件",
    premise: "有夜猫子市民目击喷泉池底半夜泛起蓝绿色星光，怀疑是星陨碎屑掉进了水管。",
    zone: "altar",
    emoji: "🔮",
  },
  {
    templateIndex: 2,
    title: "护送商队咖啡豆过迷雾桥",
    premise: "星辉酒馆订购的秘制深烘豆卡在飞艇港雾区，眼看下午茶时间要断供了！",
    zone: "gate",
    emoji: "☕",
  },
  {
    templateIndex: 3,
    title: "劝返公告板涂鸦史莱姆",
    premise: "一只爱凑热闹的果冻史莱姆趁夜在公会软木板上画满歪扭星星，害悬赏纸粘成一团。",
    zone: "guild_board",
    emoji: "🫧",
  },
]);

export const TAVERN_TOPIC_CHIPS = Object.freeze([
  "如果给织星镇加一项最离谱但好用的新设施，你投给什么？",
  "大家最想把哪类重复麻烦事彻底自动化掉，从此躺平喝咖啡？",
  "深夜赶工派和清晨早起派，到底哪边效率更高？",
  "如果明天飞艇港停来一艘神秘补给船，你最希望船上装着什么装备？",
  "最近手头这些活里，有没有哪件事其实可以换个更巧妙的捷径？",
  "咖啡、热茶还是气泡水——谁才是工坊续命之王？",
]);

export const CHRONICLE_KIND_META = Object.freeze({
  work: { label: "公会金单", icon: "📜", tone: "gold" },
  social: { label: "街角八卦", icon: "💬", tone: "rose" },
  event: { label: "镇上大事", icon: "🎆", tone: "amber" },
  quirk: { label: "奇妙轶事", icon: "✨", tone: "teal" },
  side_quest: { label: "微奇遇战报", icon: "🧭", tone: "sage" },
});

export function getZoneLabel(zone) {
  return TOWN_ZONE_LABELS[zone] || "织星镇";
}

export function getActivityLabel(activity) {
  return NPC_ACTIVITY_LABELS[activity] || "正在漫步";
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
  return sprite?.name || sprite?.label || "热心市民";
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

// Shared module-level cache for `/town/town-atlas.json` + `/town/town-atlas.png`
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
