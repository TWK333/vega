import type { PixelGender } from "./employee-avatars";

export type TownResidentId =
  | "resident:tavern_keeper"
  | "resident:guild_maid"
  | "resident:postman";

export type TownResidentZoneId = "tavern" | "guild_board" | "plaza";

export type ResidentDialogueCategory =
  | "greeting"
  | "gossip"
  | "morning_paper"
  | "rain"
  | "celebrate"
  | "idle";

export type ResidentTimeBucket = "dawn" | "day" | "dusk" | "night";

export interface TownResidentSpec {
  id: string;
  gender: PixelGender;
  skin: "fair" | "peach" | "warm" | "tan" | "deep";
  hairStyle: string;
  hairColor: string;
  hairHi?: string;
  hairShade?: string;
  eyeStyle?: string;
  coat: string;
  hatKind?: string;
  legs?: string;
  boots?: string;
  beardKind?: string;
  torsoDetail?: string;
}

export interface TownResidentDialoguePool {
  readonly greetings: Readonly<Record<ResidentTimeBucket, readonly string[]>>;
  readonly gossip: readonly string[];
  readonly morningPaper: readonly string[];
  readonly rain: readonly string[];
  readonly celebrate: readonly string[];
  readonly idle: readonly string[];
}

export interface TownResidentDef {
  readonly id: TownResidentId;
  readonly name: string;
  readonly shortName: string;
  readonly title: string;
  readonly role: string;
  readonly color: string;
  readonly hex: string;
  readonly gender: PixelGender;
  readonly spec: Readonly<TownResidentSpec>;
  readonly idlePose: Readonly<Record<string, number | string>>;
  readonly heldProp: "servingTray" | "questScroll" | "mailBag";
  readonly altProp: string;
  readonly homeZone: TownResidentZoneId;
  readonly homeSlotId: string;
  readonly patrolZones: readonly TownResidentZoneId[];
  readonly defaultActivity: "work_desk" | "inspect_board" | "stroll" | "idle";
  readonly idleFacing: "down" | "up" | "left" | "right";
  readonly bio: string;
  readonly dialogues: TownResidentDialoguePool;
}

const TAVERN_KEEPER: TownResidentDef = {
  id: "resident:tavern_keeper",
  name: "驻店咖啡师·老麦",
  shortName: "老麦",
  title: "驻店咖啡师",
  role: "barista",
  color: "brown",
  hex: "#b85d2b",
  gender: "male",
  spec: {
    id: "resident:tavern_keeper",
    gender: "male",
    skin: "warm",
    hairStyle: "sidepart",
    hairColor: "#6d4e3d",
    hairHi: "#c7b2a2",
    hairShade: "#432c24",
    coat: "cafe",
    hatKind: "",
    beardKind: "mustache",
    legs: "pants",
    boots: "brown",
  },
  idlePose: {
    armL: 16,
    elbowL: 24,
    armR: 28,
    elbowR: 38,
    blush: 0.35,
  },
  heldProp: "servingTray",
  altProp: "coffee",
  homeZone: "tavern",
  homeSlotId: "tavern_bar_1",
  patrolZones: ["tavern"],
  defaultActivity: "work_desk",
  idleFacing: "down",
  bio: "安静守着工作室咖啡吧的驻店咖啡师，谁刚熬完一个硬核需求，他总能递上一杯温度刚好的热拿铁。",
  dialogues: {
    greetings: {
      dawn: [
        "早呀，刚磨好一罐水洗埃塞豆，先来杯手冲醒醒神？",
        "意式机刚预热完，茶水间还有温热的黄油可颂，自己拿就行。",
        "今天来得真早，冰美式还是燕麦拿铁？我顺手给你做。",
      ],
      day: [
        "忙了一上午歇会儿吧，咖啡吧台刚擦干净，冷萃也冰好了。",
        "下午三点最容易犯困，我多备了一壶洋甘菊热茶放旁边。",
        "刚才有几位同事在吧台边聊家里的猫边等咖啡，氛围挺放松的。",
      ],
      dusk: [
        "窗外光线柔下来了，这会儿少喝点浓缩，换杯低因拿铁刚刚好。",
        "快到下班点了，今天的工作收尾还顺手吗？",
        "吊灯刚调成暖光，收完手头的事可以坐沙发那儿缓口气。",
      ],
      night: [
        "这么晚还在忙呀，咖啡吧的暖灯留着呢，来杯热可可吧。",
        "夜里就不推荐美式啦，给你温了杯蜂蜜柚子茶，暖暖胃。",
        "窗外挺安静的，别盯屏幕太久，起来接杯水活动下肩膀。",
      ],
    },
    gossip: [
      "刚才有人在吧台说晚上要去吃潮汕牛肉锅，听得我都饿了。",
      "这周燕麦奶消耗得特别快，大家好像都偷偷改喝清爽口了。",
      "别看平时工位那边静悄悄的，一到下午茶点茶水间立马热闹起来。",
      "荣誉架上每多摆一件新纪念物，那天下午的拿铁就卖得格外快。",
      "我换了批中浅烘的豆子，带点柑橘尾韵，路过记得尝一口。",
      "刚才有两个同事在沙发区互相安利静音键帽，聊得可认真了。",
      "冰箱第二层留了几盒切好的小番茄和曲奇，谁饿了尽管拿。",
      "听说明天降温，我得提前多备点热牛奶和肉桂粉。",
    ],
    morningPaper: [
      "阿羽刚把新一期《工作室简报》放吧台边了，配热拿铁看挺惬意。",
      "今天简报里记了好几件有趣的小事，大家干活之余都挺会生活的。",
      "你不在的这会儿，茶水间和开放工位都没冷清，简报里都写着呢。",
      "咖啡香配早间简报，感觉一天的工作节奏一下就稳下来了。",
      "简报里提到的那位同事，刚才还端着杯子在落地窗边笑呢。",
    ],
    rain: [
      "窗外下雨了，听着雨声做手冲莫名解压，来杯热姜茶暖暖？",
      "雨天落地窗起了一层薄雾，吧台这盏黄铜吊灯显得格外暖和。",
      "一到阴雨天，热拿铁和热可可的点单率直接翻倍。",
      "门口伞架空着呢，要是刚淋了点风寒，先喝口热水缓一缓。",
      "外面雨丝斜斜的，正好窝在室内安静把难题理顺。",
      "这种天气最适合放点轻音乐，配一杯刚萃取好的馥芮白。",
    ],
    celebrate: [
      "漂亮！项目顺利交付啦，今天特调气泡美式我老麦请客！",
      "听见工位那边松了口气就知道成了，我多烤了盘小曲奇放吧台。",
      "干得利落！记得把这次的小纪念品摆上荣誉架留个档。",
      "辛苦大伙儿了，双份拉花拿铁马上好，过来拿吧！",
    ],
    idle: [
      "新豆子萃取刚好～",
      "把玻璃杯擦亮排排好",
      "下午试一壶冷萃吧",
      "温一杯牛奶备用",
      "可颂回烤一下更香",
      "调暗一点吧台暖灯",
      "手冲水温 92 度正好",
      "茶水间热水一直备着",
    ],
  },
};

const GUILD_MAID: TownResidentDef = {
  id: "resident:guild_maid",
  name: "行政·星璃",
  shortName: "星璃",
  title: "工作室行政",
  role: "teacher",
  color: "red",
  hex: "#d4525e",
  gender: "female",
  spec: {
    id: "resident:guild_maid",
    gender: "female",
    skin: "fair",
    hairStyle: "bob",
    hairColor: "#3c4b7a",
    hairHi: "#7d96d4",
    hairShade: "#273052",
    coat: "apron",
    hatKind: "maid",
    legs: "skirt",
    boots: "shoes",
  },
  idlePose: {
    headTilt: -2,
    armL: 20,
    elbowL: 32,
    armR: 26,
    elbowR: 40,
    blush: 0.55,
  },
  heldProp: "questScroll",
  altProp: "clipboard",
  homeZone: "guild_board",
  homeSlotId: "board_host_1",
  patrolZones: ["guild_board", "plaza"],
  defaultActivity: "inspect_board",
  idleFacing: "down",
  bio: "打理任务看板与工作室日常的细心行政，会议室预约、白板笔补货、任务进度提醒都安排得井井有条。",
  dialogues: {
    greetings: {
      dawn: [
        "早安！任务看板的便签已经理好了，今天先推进哪一项？",
        "清晨工作室光线特别好，绿植也刚喷完水，精气神满满的。",
        "昨天的交付记录都归档好了，有新需求直接发工作群或看板就行。",
      ],
      day: [
        "点任务看板就能直接发需求，不 @ 人大家也会自动商量谁来接手哦。",
        "玻璃会议室和白板区都收拾干净了，随时可以拉大家同步进度。",
        "零食柜补了一批海盐苏打饼干，下午饿了记得去茶水间拿。",
      ],
      dusk: [
        "快傍晚啦，手头还有需要你确认的事项我会用红点提醒的。",
        "夕阳照在落地窗上真好看，有空去荣誉架翻翻最近攒下的成果吧。",
        "忙了一整天辛苦啦，收尾完记得早点放松休息。",
      ],
      night: [
        "晚间值班模式开着呢，有紧急任务大家还是会稳稳响应。",
        "夜里开着台灯挺温馨的，不过也别熬太晚，注意保护眼睛呀。",
        "空调调到 24 度静音档了，晚上一个人盯进度也不会冷。",
      ],
    },
    gossip: [
      "每次任务看板弹出新需求，开放工位那边好几个人立刻探头看呢。",
      "我把荣誉架上的小摆件擦了一遍，每件背后都是一次漂亮收尾。",
      "要是看见哪位同事头顶亮起小蓝灯泡，那是他攒了条实用建议想跟你说。",
      "老麦新换的那款咖啡豆好香，我路过茶水间差点又续了一杯。",
      "最近两位同事配合越来越默契，连交接文档的格式都像说好的一样。",
      "点开任意同事都能直接私聊，顺便还能听听他们最近的生活小事。",
      "新买的白板笔特别顺滑，画架构草图再也不会写一半断墨了。",
      "多肉盆栽放在窗台晒了两天，叶子看着精神多了。",
    ],
    morningPaper: [
      "新一期《工作室简报》已经整理好了，放在看板旁边随时能翻。",
      "这期简报把大家最近的工作进展和生活趣事都收进去了，挺暖心的。",
      "点开简报里的任意一条动态，都能直接定位到当事人聊两句哦。",
      "你离开这段时间工作室运转得很稳，细节全在这期简报里啦。",
      "有些同事的小道消息传了两圈有点搞笑，直接找本人问最准。",
    ],
    rain: [
      "落地窗都关严实啦，雨点打在玻璃上沙沙的，室内还挺安静。",
      "门口放了备用折叠伞，下班要是还没停雨记得顺手拿一把。",
      "下雨天待在开放工位专心写东西，反而特别容易进入心流呢。",
      "阿羽刚冒雨取回来的快递我都放前台架子上了，没淋湿。",
      "雨天湿气重，我把除湿机开起来了，坐沙发区不会觉得黏糊糊的。",
      "外面雾蒙蒙的，去老麦那儿端杯热的回来暖暖手吧。",
    ],
    celebrate: [
      "验收通过！我把这条任务标记完成啦，大家配合得真顺！",
      "太棒了，要不要顺手留个纪念摆件放进荣誉架里？",
      "这波交付节奏特别稳，必须记进今天的《工作室简报》！",
      "顺利收官！大家先去茶水间歇会儿喝杯东西吧。",
    ],
    idle: [
      "整理任务看板便签中…",
      "白板笔和便利贴补齐啦",
      "给窗台绿植浇点水",
      "有待确认项会马上提醒",
      "会议室玻璃擦得亮亮的",
      "归档本周项目交付记录",
      "零食柜补货清单写好啦",
      "今天空调温度刚刚好",
    ],
  },
};

const POSTMAN: TownResidentDef = {
  id: "resident:postman",
  name: "内勤·阿羽",
  shortName: "阿羽",
  title: "工作室内勤",
  role: "courier",
  color: "teal",
  hex: "#2e8b7d",
  gender: "male",
  spec: {
    id: "resident:postman",
    gender: "male",
    skin: "peach",
    hairStyle: "spiky",
    hairColor: "#8c4a2b",
    hairHi: "#cf8352",
    hairShade: "#592b1c",
    coat: "jacket",
    hatKind: "postman",
    legs: "shorts",
    boots: "sneakers",
  },
  idlePose: {
    armL: 22,
    elbowL: 26,
    armR: 26,
    elbowR: 32,
    blush: 0.4,
  },
  heldProp: "mailBag",
  altProp: "questScroll",
  homeZone: "plaza",
  homeSlotId: "plaza_post_1",
  patrolZones: ["plaza", "guild_board", "tavern"],
  defaultActivity: "stroll",
  idleFacing: "down",
  bio: "脚底生风的工作室内勤，负责分拣快递、派发《工作室简报》，也是全办公室最懂大家近况的活地图。",
  dialogues: {
    greetings: {
      dawn: [
        "早呀！新一期《工作室简报》刚整理好，我第一时间送过来了。",
        "楼下早餐店刚出笼的烧麦好香，顺路把大家的快递也取上来了。",
        "早上走廊通风特别舒服，今天工作室看起来精神头很足！",
      ],
      day: [
        "哈喽！刚绕着工位和白板区转了一圈，大家都稳稳在推进呢。",
        "快递柜清空完毕！休息区沙发那边刚才聊得挺热闹的。",
        "我记了一耳朵工作室的新鲜趣事，想知道谁刚和谁碰头了不？",
      ],
      dusk: [
        "晚霞透过落地窗把地板照成暖金色啦，送完最后一份文件我也歇会儿。",
        "快下班这会儿茶水间走动的人最多，经常能撞见同事闲聊。",
        "今天收发件清清爽爽，重要资料一件都没漏！",
      ],
      night: [
        "晚上走廊感应灯一路亮着，取外卖拿快递都挺方便的。",
        "深夜还在亮灯的工位我顺手放了瓶温水，别太拼啦。",
        "窗外城市夜景配上室内暖灯，晚上待在工作室其实挺治愈的。",
      ],
    },
    gossip: [
      "同一件小事从工位传到茶水间转了两三手，居然已经被大家说得超有画面感！",
      "刚才路过休息区，听见有人把修好一个小 bug 讲得跟电影大片似的，哈哈。",
      "我每天在工作室里来回跑，最清楚谁和谁是固定咖啡搭子了。",
      "星璃姐刚把任务看板理得整整齐齐，老麦又在吧台试新手冲配方。",
      "小道消息听听图一乐，想核实细节直接点开当事人私聊最靠谱！",
      "楼下那只常来晒太阳的橘猫今天又蹲在玻璃门外面眯眼打盹了。",
      "刚才帮同事签收了一盒复古机械键盘键帽，配色居然还挺好看。",
      "每次大家顺利交付大项目，我整理简报头条时都跟着开心。",
    ],
    morningPaper: [
      "新一期《工作室简报》送达，有空翻翻看！",
      "你离开这段时间工作室发生了几件有意思的小事，全收进简报啦。",
      "热乎的《工作室简报》出炉啦，点头条就能直接找到当事人聊两句。",
      "今日简报已同步更新，老麦看了都说这期特别有生活气息。",
      "速递送达！昨夜到今天的团队动态都在这期简报里啦。",
    ],
    rain: [
      "幸好快递袋套了防水罩，资料和包裹一滴雨都没沾到！",
      "下雨天外面车流慢悠悠的，待在暖烘烘的室内听雨真舒服。",
      "一到雨天大家都爱聚在茶水间和沙发区躲懒聊天，气氛特别好。",
      "刚下楼拿外卖，风把雨丝吹得斜斜的，进门喝口热茶立马复活。",
      "我把门口的吸水地垫铺平啦，进出走廊小心别滑着。",
      "就算窗外大雨倾盆，今天的简报和快递也照样准点到位！",
    ],
    celebrate: [
      "好消息传遍整个工作室啦，这波交付真漂亮！",
      "这必须安排进下一期《工作室简报》的头版动态！",
      "又一个里程碑稳稳落地，大伙儿配合得太默契啦！",
      "礼花都放起来了，辛苦各位同事，快去吧台拿喝的！",
    ],
    idle: [
      "整理今日快递与资料～",
      "新一期简报已归档",
      "去茶水间顺路送个件",
      "休息区抱枕摆整齐啦",
      "走廊巡检一切正常！",
      "今天工作室气氛真暖",
      "核对会议室投影遥控器",
      "去任务看板瞅一眼动态",
    ],
  },
};

export const TOWN_RESIDENTS: readonly TownResidentDef[] = Object.freeze([
  TAVERN_KEEPER,
  GUILD_MAID,
  POSTMAN,
]);

export const TOWN_RESIDENT_BY_ID: Readonly<Record<TownResidentId, TownResidentDef>> = Object.freeze({
  "resident:tavern_keeper": TAVERN_KEEPER,
  "resident:guild_maid": GUILD_MAID,
  "resident:postman": POSTMAN,
});

export function isTownResidentId(id: unknown): id is TownResidentId {
  return typeof id === "string" && Object.prototype.hasOwnProperty.call(TOWN_RESIDENT_BY_ID, id);
}

export function getTownResident(id: unknown): TownResidentDef | undefined {
  return isTownResidentId(id) ? TOWN_RESIDENT_BY_ID[id] : undefined;
}

export function getResidentTimeBucket(townHour = 12): ResidentTimeBucket {
  const h = ((Number(townHour) || 0) % 24 + 24) % 24;
  if (h >= 5.5 && h < 8.5) return "dawn";
  if (h >= 8.5 && h < 17) return "day";
  if (h >= 17 && h < 19.5) return "dusk";
  return "night";
}

function hashSeed(seed: number | string | undefined): number {
  if (typeof seed === "number" && Number.isFinite(seed)) return Math.abs(Math.floor(seed));
  const str = String(seed ?? "");
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0;
  }
  return h;
}

const WEATHER_AMBIENT_LINES: Readonly<Record<string, readonly string[]>> = {
  snow: [
    "快看落地窗外，飘雪啦！我去把热饮温度调高一点。",
    "外面下雪了，待在暖灯亮着的工作室里好治愈呀。",
    "雪花慢悠悠飘过窗边，今天特别适合捧杯热拿铁。",
  ],
  sakura_wind: [
    "起风了，窗外飘过好多粉色花瓣，春意一下就浓了。",
    "落地窗外像下了一场樱花雨，抬头看一眼心情都变轻了。",
    "有几片花瓣贴在玻璃外侧，阳光照过来真好看。",
  ],
  rainbow_clear: [
    "雨停放晴啦！落地窗外面隐约能看见一道彩虹呢。",
    "刚下完雨空气好透亮，窗外那道浅浅的彩虹真难得。",
    "快抬头看窗外，雨后彩虹出来啦，今天肯定有好事！",
  ],
  overcast_mist: [
    "窗外飘着一层薄雾，远处的轮廓都变得软绵绵的。",
    "起薄雾的天气最适合泡杯热茶，静静把思路理顺。",
    "薄雾慢慢掠过玻璃幕墙，室内暖灯一开特别有氛围。",
  ],
};

export interface PickResidentLineContext {
  townHour?: number;
  weather?: string;
  seed?: number | string;
}

/**
 * Zero-token deterministic/contextual dialogue picker for the 3 optional studio residents.
 * Automatically surfaces cozy weather-matched remarks during rain/snow/sakura/rainbow/mist.
 */
export function pickResidentLine(
  residentId: TownResidentId,
  category: ResidentDialogueCategory = "greeting",
  ctx: PickResidentLineContext = {},
): string {
  const resident = TOWN_RESIDENT_BY_ID[residentId] || TAVERN_KEEPER;
  const idxSeed = hashSeed(ctx.seed !== undefined ? ctx.seed : Math.floor(Date.now() / 15000));
  const isRainy = ctx.weather === "rain" || ctx.weather === "drizzle" || ctx.weather === "thunder";
  const specialWeatherPool = ctx.weather ? WEATHER_AMBIENT_LINES[ctx.weather] : undefined;

  let pool: readonly string[];
  if (category === "rain" || (isRainy && category === "greeting" && idxSeed % 2 === 0)) {
    pool = resident.dialogues.rain;
  } else if (specialWeatherPool && (category === "greeting" || category === "idle") && idxSeed % 3 === 0) {
    pool = specialWeatherPool;
  } else if (category === "gossip") {
    pool = resident.dialogues.gossip;
  } else if (category === "morning_paper") {
    pool = resident.dialogues.morningPaper;
  } else if (category === "celebrate") {
    pool = resident.dialogues.celebrate;
  } else if (category === "idle") {
    pool = isRainy && idxSeed % 3 === 0 ? resident.dialogues.rain : resident.dialogues.idle;
  } else {
    const bucket = getResidentTimeBucket(ctx.townHour ?? 12);
    pool = resident.dialogues.greetings[bucket];
  }

  return pool[idxSeed % pool.length] || resident.dialogues.idle[0];
}
