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
  name: "酒馆老板·老麦",
  shortName: "老麦",
  title: "星辉酒馆老板",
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
  bio: "守着星辉酒馆吧台二十年的暖心老板，谁刚通宵修完大活，他总能端上一杯刚好不烫嘴的热拿铁。",
  dialogues: {
    greetings: {
      dawn: [
        "早啊团长！刚烘好的星豆还冒着热气，先来一杯醒醒神？",
        "晨雾还没散呢，吧台第一锅可颂刚出炉，香得连广场橘猫都探头了。",
        "早起鸟儿有热咖啡喝！今天打算在公告板挂什么好活儿？",
      ],
      day: [
        "来啦团长！露天长桌擦得锃亮，随时能招呼大家开一局话题圆桌。",
        "午后太阳正好，镇上几位闲不住的伙计刚在这儿聊得眉飞色舞呢。",
        "忙里偷闲歇一脚吧，冰美式和蜂蜜松饼都备齐啦！",
      ],
      dusk: [
        "傍晚风凉了，灯笼刚点亮——这会儿最适合听大家复盘今天的战绩。",
        "收工味儿飘满整条街啦！要不要甩张话题卡，让伙计们热闹热闹？",
        "夕阳洒在吧台上，正是端出镇店特调星辉麦芽饮的好时候。",
      ],
      night: [
        "夜深啦团长，星辉酒馆的暖灯一直给加班的佣兵留着呢。",
        "深夜不打烊！热可可加双份棉花糖，专治各种难缠的大工程。",
        "听见广场风声了吗？夜猫子们可正精神着，随时能凑一桌夜话。",
      ],
    },
    gossip: [
      "嘘——我刚擦杯子时听见俩伙计互相吹牛，说今天这单闭着眼都能过。",
      "镇上最近流行起咖啡配奇遇，团长要不要往吧台丢个脑洞话题试试？",
      "要说谁最爱来我这儿摸鱼……咳，我老麦嘴巴严实，你自个儿去长桌瞅瞅！",
      "听说公告板那边又有新动静了，好几个人端着杯子就往广场探脑袋。",
      "工坊那边刚才冒出一阵灵感火花，估计一会儿就有人冲来点庆功饮啦！",
      "别看大家平时嘴上互怼，真遇上硬骨头任务，抢着搭手的还是那几个老搭档。",
      "我记了个小本本，镇史架每多一件纪念品，酒馆里就多一段下酒好故事。",
      "手里没急活的话，抽张酒馆话题卡吧——看他们围桌辩论比戏台还精彩！",
    ],
    morningPaper: [
      "阿羽刚把《织星镇晨报》拍在吧台上，配热拿铁看头版最惬意不过。",
      "今天晨报写得可真热闹，好几条八卦我都得笑着给当事人免杯咖啡钱。",
      "团长快来瞄一眼晨报！你不在的时候，酒馆里可一点没冷清。",
      "油墨香混着咖啡香，这就是织星镇最舒坦的早晨呀。",
      "晨报里提的那件事，当事人刚刚还坐在角落桌边嘀咕呢！",
    ],
    rain: [
      "下雨天最棒的事，就是躲在条纹雨棚下听雨点敲青石板，顺便喝杯热姜茶。",
      "外面飘雨啦！快把伞收门口桶里，热腾腾的奶油蘑菇汤刚熬好。",
      "一到阴雨天，吧台座位就抢手得很，伞还没抖干大家就聊开了。",
      "雨丝细细密密的，反倒衬得酒馆灯笼格外暖和，坐会儿再走吧。",
      "刚才阿羽撑着伞从门口风一样掠过，帽子上的小翅膀都甩出水花啦。",
      "听雨声煮咖啡最解压了，今天全镇的气氛都软绵绵的呢。",
    ],
    celebrate: [
      "漂亮！又一单圆满凯旋！今晚星辉气泡饮全场我老麦请客！",
      "听见广场欢呼声就知道大功告成啦，特调庆功拼盘马上端上桌！",
      "好样的佣兵团！快去镇史陈列架挑个显眼位置把这份荣光摆起来！",
      "干得漂亮！给刚从工坊冲出来的功臣们一人留一杯双份拉花拿铁！",
    ],
    idle: [
      "星豆烘焙刚好～",
      "擦亮玻璃杯，等客来！",
      "今天煮点榛果拿铁吧",
      "谁要来一局酒馆夜话？",
      "可颂刚出炉，香喷喷！",
      "灯笼点暖，欢迎光临",
      "听听街角又有什么新鲜事",
      "热咖啡永远续杯管够！",
    ],
  },
};

const GUILD_MAID: TownResidentDef = {
  id: "resident:guild_maid",
  name: "公会看板娘·星璃",
  shortName: "星璃",
  title: "织星公会看板娘",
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
  bio: "手握鎏金委托卷轴的织星公会前台，无论是严肃金单还是奇趣微奇遇，经她往软木板上一钉就立刻全镇沸腾。",
  dialogues: {
    greetings: {
      dawn: [
        "早安团长！公告板已经换上新图钉啦，今天的第一张金单准备好了吗？",
        "清晨的公会大厅最清爽了，大家精气神十足，随时可以出发接单！",
        "刚把昨晚凯旋的战报归档好，今天也请团长多多指教呀～",
      ],
      day: [
        "欢迎来到织星公会！点软木板就能直接发布任务，不 @ 大家也会热心商量谁来接哟。",
        "团长来得正好！要是暂时没有急活，也可以贴一张轻松的微奇遇趣味单～",
        "工坊和图书馆今天都运转得井井有条，需要我帮你叫哪位市民过来吗？",
      ],
      dusk: [
        "黄昏交班时间到～还有哪份委托在冲刺收尾？有红叹号急报我会第一时间摇铃提醒你！",
        "夕阳照在红瓦屋顶上真好看，去镇史陈列架看看咱们攒下的纪念品吧！",
        "辛苦一整天啦团长，要不要挑几位小伙伴去对面酒馆聊会儿轻松的？",
      ],
      night: [
        "星光值班模式启动！深夜工坊的暖灯亮着，紧急委托也照常稳稳接单。",
        "夜班的市民们都很靠谱，不过记得也别让大伙儿太累着哟。",
        "晚风吹得委托羊皮纸沙沙响，今晚适合整理一份漂亮的总结报告呢。",
      ],
    },
    gossip: [
      "偷偷告诉你，每次你往公告板一钉羊皮纸，广场边好几个人眼睛都在放光呢！",
      "我整理过镇史陈列架，每件纪念品背后的真实故事都能让新来的市民羡慕半天。",
      "要是谁在街上顶着小蓝灯泡跑向你，那一定是他攒了条超实用的贴心建议！",
      "听说酒馆老板老麦今天又在撺掇大家开圆桌辩论了，团长不去凑个热闹吗？",
      "悄悄记了一笔：有两位市民最近搭档完成委托特别默契，快成镇上最佳拍档啦。",
      "有些看似正经的市民，私底下在微奇遇里选的招数可一个比一个离谱哟～",
      "记得常跟街上散步的市民点开聊两句，他们会把刚听来的小镇趣闻全倒给你！",
      "公告板既能走全团自主商量接单，也能直接 @ 指定专人，两种节奏都顺手得很。",
    ],
    morningPaper: [
      "我把最新一期《织星镇晨报》也夹了一份在公告板左下角，方便大伙儿围观！",
      "晨报的头版写得太传神了，连谁在喷泉边发呆都被阿羽写成了段子。",
      "点开晨报里的任意一条新闻，都能直接飞镜找到当事人当面求证真假哦！",
      "新一期晨报送达！昨晚到今晨的小镇大事全收进这一页像素小报里啦。",
      "嘿嘿，晨报里那些越传越离谱的八卦，去找当事本人聊还能听他笑着辟谣呢。",
    ],
    rain: [
      "赶紧给软木公告板拉上防雨小檐，可不能把团长钉的委托卷轴淋湿啦！",
      "下雨天大家纷纷撑起小花伞，从公会台阶往下看整座广场五颜六色的真可爱。",
      "雨声滴答滴答的，留在工坊里专心攻关反而效率特别高呢。",
      "阿羽冒雨送来的加急信我都用火漆封好啦，一点没沾水！",
      "雨雾蒙蒙的织星镇别有一番味道，团长要不要先去酒馆避避雨？",
      "伞骨可要拿稳咯，刚才一阵风差点把我的蝴蝶结发带吹歪啦～",
    ],
    celebrate: [
      "叮咚——委托圆满验收！星璃已盖上金色火漆印章，撒花庆祝！",
      "太厉害啦！快点击「留念摆进镇史架」，把这份战果变成小镇永久纪念品吧！",
      "全镇都在为这次交付欢呼呢，功劳簿上必须狠狠记上一笔！",
      "完美收官！大家都干劲满满，下一单也一定势如破竹！",
    ],
    idle: [
      "新委托随时可钉板！",
      "核对今日悬赏卷轴中…",
      "红瓦公会全天开放～",
      "有急报我会马上提醒！",
      "微奇遇单也超好玩哟",
      "镇史陈列架亮晶晶的",
      "盖个星光火漆印章！",
      "今天谁会抢下头单呢？",
    ],
  },
};

const POSTMAN: TownResidentDef = {
  id: "resident:postman",
  name: "镇邮差·阿羽",
  shortName: "阿羽",
  title: "织星镇邮差",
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
  bio: "脚底生风的织星镇头号活地图，每天背着塞满信件与《织星镇晨报》的皮邮包穿梭广场、公会和酒馆。",
  dialogues: {
    greetings: {
      dawn: [
        "团长早！《织星镇晨报》刚出印厂还热乎着呢，我是全镇第一个跑上街的！",
        "清晨的青石板路最好跑了，顺路帮你把公会和酒馆的信箱都巡了一遍！",
        "早风吹得帽徽叮当响，今天全镇的精气神看着都特别旺！",
      ],
      day: [
        "哈喽团长！我刚从工坊和图书馆绕一圈回来，大家都忙得热火朝天呢。",
        "有信必达、有瓜必递！广场喷泉边今天格外热闹，快到处转转看！",
        "我的邮包里装满了镇上的新鲜趣闻，想知道谁刚和谁碰面了不？",
      ],
      dusk: [
        "晚霞把广场染成蜂蜜色啦！送完最后一趟傍晚信件我也去老麦那儿蹭杯喝的。",
        "黄昏这会儿街上走动的人最多，碰上偶遇对戏的几率超高哟！",
        "团长辛苦啦！傍晚邮路清清爽爽，没遗漏任何一封重要回信！",
      ],
      night: [
        "夜色虽深，路灯一路亮到飞艇港，我阿羽走夜路从不迷路！",
        "深夜加急投递完成！听说还有几位夜猫子在工坊和酒馆精神着呢。",
        "抬头看星空，织星镇的夜晚配上暖黄灯笼简直像画里一样！",
      ],
    },
    gossip: [
      "快听我说！同一件事从广场传到酒馆转了三手，已经被大伙儿添油加醋得超离谱啦！",
      "刚才路过酒馆长桌，听见有人把修好一个小故障说得像屠龙一样壮烈，哈哈！",
      "我每天绕镇跑十圈，最懂谁和谁是咖啡搭子、谁和谁一碰面就斗嘴！",
      "听说飞艇港那边偶尔会有游方神秘商人停靠，我正帮你盯着风声呢。",
      "星璃姐刚在公告板那边整理新卷轴，老麦又在吧台试新豆子，镇上每天都有新乐子。",
      "记住阿羽的小秘诀：传闻越传越玄乎，但找当事本人一聊立马真相大白！",
      "刚才看见一只橘猫蹲在喷泉石沿上盯着鱼影，该不会又要去偷烘焙师可颂了吧？",
      "每回大家完成大单，我送庆功贺信时腿都跑得比平时快一倍！",
    ],
    morningPaper: [
      "号外号外！最新一期《织星镇晨报》新鲜送达，请团长亲启！",
      "叮咚！您离开的这段时间里，镇上发生了好几件趣事，全印在晨报里啦！",
      "刚出炉的《织星镇晨报》，还带着油墨香呢——点头条就能直接去找当事人聊！",
      "阿羽特快派报！今天头版头条绝对能让你会心一笑，快翻开看看！",
      "本期《织星镇晨报》已投递进广场报箱，连老麦都说写得比昨天还精彩！",
    ],
    rain: [
      "幸好我的皮邮包防水一流，再加上这把大晴雨伞，信件一滴雨都沾不到！",
      "踩着青石板上的小水洼跑邮路，啪嗒啪嗒的还挺带节奏呢！",
      "下雨天报刊亭屋檐下挤满了躲雨聊天的人，我顺道又听了一耳朵趣闻！",
      "雨丝斜斜飘过喷泉广场，大家都撑起五颜六色的小伞，真像开花的街道！",
      "刚给星璃姐送完防潮火漆，这就去老麦的酒馆把淋湿的帽檐烘干～",
      "哪怕下起迷雾暴雨，织星镇的邮差也照样准点把晨报送到你手上！",
    ],
    celebrate: [
      "捷报传遍全镇啦！我这就沿着广场、公会、酒馆跑一圈大声报喜！",
      "漫天像素彩带太耀眼了！这绝对要登上明天《织星镇晨报》的头版头条！",
      "好耶！又一份闪闪发光的战绩到手，连我的邮包都跟着轻快起来啦！",
      "烟花和欢呼声都听见啦！团长和各位市民配合得天衣无缝！",
    ],
    idle: [
      "号外！晨报新鲜出炉～",
      "信件分类好，出发！",
      "广场喷泉水花亮晶晶",
      "去酒馆顺路送封信～",
      "脚底生风，使命必达！",
      "今天街上气氛真热闹",
      "邮包鼓鼓的都是好消息",
      "去公告板瞅一眼新动态",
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
  if (h >= 5 && h < 9) return "dawn";
  if (h >= 9 && h < 17) return "day";
  if (h >= 17 && h < 20.5) return "dusk";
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

export interface PickResidentLineContext {
  townHour?: number;
  weather?: string;
  seed?: number | string;
}

/**
 * Zero-token deterministic/contextual dialogue picker for the 3 Resident Anchor NPCs.
 * Automatically surfaces cozy rainy-day remarks when `category === "greeting"` or `"idle"`
 * during rainy weather (on alternating seeds so greetings remain varied).
 */
export function pickResidentLine(
  residentId: TownResidentId,
  category: ResidentDialogueCategory = "greeting",
  ctx: PickResidentLineContext = {},
): string {
  const resident = TOWN_RESIDENT_BY_ID[residentId] || TAVERN_KEEPER;
  const idxSeed = hashSeed(ctx.seed !== undefined ? ctx.seed : Math.floor(Date.now() / 15000));
  const isRainy = ctx.weather === "rain" || ctx.weather === "drizzle" || ctx.weather === "thunder";

  let pool: readonly string[];
  if (category === "rain" || (isRainy && category === "greeting" && idxSeed % 2 === 0)) {
    pool = resident.dialogues.rain;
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
