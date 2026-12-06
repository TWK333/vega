import { randomBytes } from "node:crypto";
import type { Store } from "./store";
import { SOUL_KIND } from "./soul";
import { estimate } from "./context";
import { Redactor } from "./util";
import { beijingParts } from "../../shared/time";
import {
  NPC_ACTIVITY_LABELS,
  TOWN_WEATHER_LABELS,
  TOWN_ZONE_LABELS,
  computeTownClock,
  type NpcActivity,
  type NpcEpisodicEntry,
  type NpcEpisodicKind,
  type NpcEpisodicStore,
  type NpcLifeCategory,
  type NpcLifeState,
  type NpcWorldState,
  type TownRumor,
  type TownRumorBoard,
  type TownState,
  type TownTrophyIcon,
  type TownZoneId,
} from "../../shared/town-types";

/**
 * Tier 1 Studio Episodic Memory, Zero-Token Personal Life Arc Engine, Change-Gated Chat Context & Privacy Redaction Guard.
 *
 * Isolation guarantees:
 * - Stored in `objects(kind="npc-episodic", id="<empId>")` & `objects(kind="npc-life", id="<empId>")` — zero DB Schema v6 changes.
 * - NEVER injected into task sessions (`session.taskId`), phase specialists, or group chats.
 * - NEVER mutates `session.frozenSystem`; injected as a change-gated dynamic tail right next to `buildHiddenToneHint`.
 * - Strictly redacted via `Redactor` + secret patterns so credentials, code snippets, or private secrets never enter
 *   episodic summaries or studio rumors.
 */

export const NPC_EPISODIC_KIND = "npc-episodic";
export const NPC_LIFE_KIND = "npc-life";
export const TOWN_STATE_KIND = "town-state";
export const NPC_WORLD_STATE_KIND = "npc-world-state";
export const TOWN_RUMORS_KIND = "town-rumors";

export const EPISODIC_MAX_ENTRIES = 16;
export const EPISODIC_TTL_MS = 24 * 60 * 60 * 1000;
export const TOWN_CHAT_INJECT_COOLDOWN_MS = 15 * 60 * 1000;
export const TOWN_CHAT_MAX_TOKENS = 180;
export const LIFE_BEAT_MAX_CHARS = 36;

// ---------------------------------------------------------------------------
// Zero-Token Personal Life Arc Engine (28 Multi-Chapter Grounded Modern Arcs)
// ---------------------------------------------------------------------------

export interface PersonalLifeArcDef {
  readonly id: string;
  readonly title: string;
  readonly category: NpcLifeCategory;
  readonly chapters: readonly string[];
  readonly peerQuestion: string;
  readonly selfFollowUp: string;
  readonly preferredPersonalities?: readonly string[];
  readonly preferredTraits?: readonly string[];
}

export const PERSONAL_LIFE_ARCS: readonly PersonalLifeArcDef[] = Object.freeze([
  // Pets (4)
  {
    id: "pet_orange_cat_vaccine",
    title: "橘猫打疫苗记",
    category: "pet",
    preferredPersonalities: ["rebellious_cat", "gentle_caretaker", "tsundere", "sunshine"],
    chapters: [
      "半夜跑酷的橘猫明天要打疫苗了，航空箱一拿出来它就钻床底",
      "带橘猫打完疫苗回来一路委屈叫，现在背对着我在猫爬架生闷气",
      "开了罐金枪鱼慕斯求和，橘猫舔完立马呼噜震天响原谅我了",
      "橘猫满血复活，昨晚三点又抱着我的拖鞋在客厅漂移了一圈",
    ],
    peerQuestion: "你家那只半夜跑酷的橘猫打完疫苗还记仇吗？",
    selfFollowUp: "开了罐头立马贴上来呼噜呼噜的，特别好哄",
  },
  {
    id: "pet_corgi_raincoat",
    title: "柯基挑雨衣",
    category: "pet",
    preferredPersonalities: ["loyal_puppy", "cheerful_joker", "sunshine"],
    chapters: [
      "给家里小柯基买了件小黄鸭雨衣，怕它腿短下雨肚子全蹭泥",
      "雨衣刚到货给柯基试穿，它僵在客厅不动，眼神写满怀疑狗生",
      "拿鸡肉干哄着在走廊走了两圈，柯基终于肯迈步甩屁股了",
    ],
    peerQuestion: "你家柯基最后肯穿那件小黄鸭雨衣出门了吗？",
    selfFollowUp: "用两块鸡肉干收买成功了，走起路来屁股一扭一扭的",
  },
  {
    id: "pet_betta_tank",
    title: "桌面斗鱼缸",
    category: "pet",
    preferredPersonalities: ["zen_chill", "minimalist_cool", "poetic_dreamer"],
    chapters: [
      "在家书桌角摆了个迷你生态鱼缸，先养水三天等滤材稳下来",
      "新接回来的蓝白斗鱼入缸啦，居然对着水草叶吐了一小串泡泡",
      "现在一走近书桌小斗鱼就贴着玻璃讨食，比闹钟还准时",
    ],
    peerQuestion: "你书桌那个小鱼缸里的斗鱼适应得怎么样啦？",
    selfFollowUp: "可精神了，每天看它绕着水草游两圈特别解压",
  },
  {
    id: "pet_stray_cat_door",
    title: "楼下三花猫",
    category: "pet",
    preferredPersonalities: ["gentle_caretaker", "calm_mentor", "rebellious_cat"],
    chapters: [
      "楼下花坛新来一只不怕人的三花猫，今早晒太阳冲我翻肚皮",
      "和邻居合买了袋猫粮放物业值班室，三花猫每天准点来打卡",
      "今天下楼拿快递，三花猫熟门熟路蹭了我一裤脚猫毛",
    ],
    peerQuestion: "楼下花坛那只三花猫今天还在晒太阳吗？",
    selfFollowUp: "在呢，刚拿快递还被它一路护送到电梯口",
  },

  // Hobbies (11)
  {
    id: "hobby_half_marathon",
    title: "备战半马夜跑",
    category: "hobby",
    preferredPersonalities: ["workaholic_ace", "loyal_puppy", "sunshine"],
    preferredTraits: ["night_owl", "early_bird"],
    chapters: [
      "报名了下个月的城市半马，昨晚先慢跑了五公里找找配速感觉",
      "昨晚夜跑咬牙拉到十公里，江边风很凉快，就是今天小腿有点酸",
      "换了双缓震跑鞋加拉伸二十分钟，配速比上周稳了整整十五秒",
      "周末完成了十五公里长距离拉练，感觉半马安全完赛有戏了",
    ],
    peerQuestion: "你备战半马的夜跑练到几公里啦，腿还酸不酸？",
    selfFollowUp: "拉伸跟上好多了，这周配速居然还快了一点点",
  },
  {
    id: "hobby_balcony_tomato",
    title: "阳台小番茄",
    category: "hobby",
    preferredPersonalities: ["gentle_caretaker", "zen_chill", "poetic_dreamer"],
    preferredTraits: ["early_bird"],
    chapters: [
      "在阳台种了两盆千禧小番茄，每天出门前都要顺手浇水看一眼",
      "阳台的小番茄终于开了几朵黄花，拿棉签小心帮忙授了粉",
      "阳台种的小番茄今天终于冒出第一颗青果，圆溜溜超可爱",
      "第一颗阳台小番茄彻底晒红了，咬一口酸甜爆汁比买的还香",
    ],
    peerQuestion: "你阳台种的小番茄最近长出新果子了吗？",
    selfFollowUp: "冒头啦！每天早上起床第一件事就是去数又红了几颗",
  },
  {
    id: "hobby_used_bookstore",
    title: "旧书店淘画册",
    category: "hobby",
    preferredPersonalities: ["scholarly_nerd", "poetic_dreamer", "calm_mentor"],
    chapters: [
      "听说老街巷口有家旧书店要清仓，打算周末去翻翻老设计画册",
      "在旧书店角落淘到一本绝版建筑摄影集，书页带着淡淡松香",
      "旧画册里居然夹着张二十年前的手绘书签，像捡了个小彩蛋",
    ],
    peerQuestion: "周末去旧书店淘画册有收获什么宝贝吗？",
    selfFollowUp: "翻到本老建筑摄影集，里面还夹着张手绘书签呢",
  },
  {
    id: "hobby_katsudon",
    title: "学做滑蛋猪排饭",
    category: "hobby",
    preferredPersonalities: ["cheerful_joker", "gentle_caretaker", "curious_spark"],
    chapters: [
      "刷到滑蛋猪排饭教程馋坏了，下班顺路买了猪里脊和面包糠",
      "第一次试做滑蛋猪排饭，猪排炸得酥脆，就是蛋液略老了一点",
      "二刷滑蛋猪排饭控制好小火关锅，蛋液嫩嘟嘟挂满洋葱成功了",
    ],
    peerQuestion: "你最近练手的滑蛋猪排饭做得怎么样啦？",
    selfFollowUp: "关火焖半分钟那招超管用，蛋液嫩得刚刚好！",
  },
  {
    id: "hobby_pourover_ethiopia",
    title: "手冲水洗埃塞豆",
    category: "hobby",
    preferredPersonalities: ["perfectionist", "calm_mentor", "minimalist_cool"],
    chapters: [
      "新拆了包水洗埃塞豆，刚磨开满屋都是茉莉花和柑橘香气",
      "早上把水温降到 90 度试冲了一壶，酸质柔和好多回甘清甜",
      "摸清了这支水洗豆的研磨度，明天带点来茶水间请大家尝尝",
    ],
    peerQuestion: "你新拆的那包水洗埃塞豆冲出来风味怎么样？",
    selfFollowUp: "90 度水温刚好把柑橘香拉出来，待会儿给你分一杯",
  },
  {
    id: "hobby_silent_keycaps",
    title: "挑静音机械键帽",
    category: "hobby",
    preferredPersonalities: ["perfectionist", "scholarly_nerd", "minimalist_cool", "workaholic_ace"],
    chapters: [
      "想给机械键盘换套静音轴和复古奶白键帽，挑得眼花缭乱",
      "新键帽快递到了，昨晚在家一颗颗拔轴换帽折腾到十一点",
      "换完静音轴敲键盘像按在雨滴上，软糯又不吵旁边同事",
    ],
    peerQuestion: "你的新静音键帽装好没，手感顺不顺手？",
    selfFollowUp: "软软糯糯的几乎没杂音，敲一上午手指都不累",
  },
  {
    id: "hobby_mystery_drama",
    title: "追冷门悬疑剧",
    category: "hobby",
    preferredPersonalities: ["curious_spark", "dramatic_soul", "sly_fox", "sarcastic_wit"],
    preferredTraits: ["night_owl"],
    chapters: [
      "朋友安利了部八集冷门悬疑剧，昨晚刚看第一集就停不下来",
      "追到第四集反转把我都看愣了，忍住没搜剧透硬憋着猜凶手",
      "昨晚终于一口气看完大结局，前面埋的伏笔居然全收回来了",
    ],
    peerQuestion: "那部冷门悬疑剧你猜中幕后凶手了没？",
    selfFollowUp: "完全被导演晃点了，别逼我剧透，真挺值得看",
  },
  {
    id: "hobby_film_camera",
    title: "胶片机随手扫街",
    category: "hobby",
    preferredPersonalities: ["poetic_dreamer", "dramatic_soul", "rebellious_cat"],
    chapters: [
      "翻出吃灰半年的傻瓜胶片机，装了卷 400 度彩负准备随手拍",
      "趁傍晚光影好在公园拍完最后八张，顺路寄去冲扫店等成片",
      "胶片底扫发回来了，糊了两张但那张逆光晚霞特别有味道",
    ],
    peerQuestion: "寄去冲扫的那卷胶片出片效果怎么样？",
    selfFollowUp: "有张逆光晚霞颗粒感绝了，回头存手机给你看",
  },
  {
    id: "hobby_pottery_mug",
    title: "手作陶艺马克杯",
    category: "hobby",
    preferredPersonalities: ["zen_chill", "curious_spark", "gentle_caretaker"],
    chapters: [
      "周末报了节陶艺体验课，想亲手捏一只独一无二的马克杯",
      "陶艺课拉坯差点歪掉，好在老师救场捏出了只敦实小胖杯",
      "上釉通知发来啦，选了哑光燕麦白，下周就能拿来喝咖啡",
    ],
    peerQuestion: "你周末去捏的那只陶艺马克杯烧好了吗？",
    selfFollowUp: "刚上完燕麦白釉，下周取回来就放工位当御用杯",
  },
  {
    id: "hobby_guitar_chord",
    title: "练吉他大横按",
    category: "hobby",
    preferredPersonalities: ["dramatic_soul", "tsundere", "cheerful_joker"],
    chapters: [
      "重新把落灰的木吉他抱出来，这周目标把 F 和弦大横按按响",
      "左手食指压出一道深印子，但扫弦总算不是闷闷的噗噗声了",
      "今天居然顺顺当当弹完了一整段副歌，成就感直接拉满",
    ],
    peerQuestion: "吉他那个 F 和弦大横按这周啃下来了吗？",
    selfFollowUp: "手指按出茧了，不过总算能完整顺下副歌啦",
  },
  {
    id: "hobby_bread_sourdough",
    title: "试烤迷你法棍",
    category: "hobby",
    preferredPersonalities: ["perfectionist", "sunshine", "gentle_caretaker"],
    chapters: [
      "心血来潮在冰箱冷藏发酵了一团面，明早试烤两条迷你法棍",
      "烤箱刚响香气飘满客厅，表皮敲着咚咚响，割包稍微歪了点",
      "法棍切片抹一点有盐黄油配热美式，幸福感简单又扎实",
    ],
    peerQuestion: "你早上试烤的迷你法棍外皮脆不脆呀？",
    selfFollowUp: "敲起来咚咚响！抹点黄油配咖啡直接香迷糊了",
  },

  // Daily Errands (9)
  {
    id: "errand_ac_drip",
    title: "空调滴水约师傅",
    category: "errand",
    preferredPersonalities: ["sarcastic_wit", "deadpan_funny", "tsundere"],
    chapters: [
      "卧室空调昨晚突然滴滴答答漏水，临时拿脸盆接了一宿",
      "物业预约的维修师傅今晚七点上门，希望只是排水管堵了",
      "师傅十分钟疏通完排水管还洗了滤网，终于能睡安稳觉了",
    ],
    peerQuestion: "你家那个半夜滴水的空调修好了吗？",
    selfFollowUp: "修好了！就是排水管堵了点灰，顺便还白赚一次洗滤网",
  },
  {
    id: "errand_family_gift",
    title: "挑家人生日礼物",
    category: "errand",
    preferredPersonalities: ["gentle_caretaker", "calm_mentor", "loyal_puppy"],
    chapters: [
      "下周家里人过生日，纠结送颈椎按摩仪还是定制真丝围巾",
      "悄悄旁敲侧击问了一嘴，最后选了轻便保温杯配一盒好茶叶",
      "生日礼物包好手写卡片寄出去了，刚好能在当天送到家门口",
    ],
    peerQuestion: "给家人挑的生日礼物最后敲定买啥啦？",
    selfFollowUp: "选了保温杯配茶叶，实用又不容易踩雷",
  },
  {
    id: "errand_new_glasses",
    title: "纠结换新眼镜",
    category: "errand",
    preferredPersonalities: ["scholarly_nerd", "deadpan_funny", "minimalist_cool"],
    chapters: [
      "旧眼镜镜片划痕有点多，午休想去楼下验光看看钛架款式",
      "验光发现度数居然没涨，在玳瑁框和银丝框之间纠结好久",
      "戴上新配的超轻钛架眼镜，世界一下高清了鼻梁也轻松好多",
    ],
    peerQuestion: "新眼镜选了玳瑁框还是银丝框呀？",
    selfFollowUp: "挑了轻一点的钛架，戴一整天鼻梁终于不压印子了",
  },
  {
    id: "errand_beef_hotpot",
    title: "探店潮汕牛肉锅",
    category: "errand",
    preferredPersonalities: ["sunshine", "cheerful_joker", "sly_fox"],
    preferredTraits: ["group_lively"],
    chapters: [
      "收藏夹躺了半年的潮汕牛肉锅，打算这周下班拉人去拔草",
      "提前五点半在线取了号，吊龙和匙柄一定要配满满沙茶酱",
      "昨晚潮汕牛肉锅汤底鲜掉眉毛，手打牛肉丸弹得差点蹦出碗",
    ],
    peerQuestion: "那家潮汕牛肉锅排上号没，吊龙嫩不嫩？",
    selfFollowUp: "涮八秒配沙茶酱绝了，下回咱组团一起去！",
  },
  {
    id: "errand_coastal_cycling",
    title: "周末海边骑行",
    category: "errand",
    preferredPersonalities: ["sunshine", "zen_chill", "poetic_dreamer"],
    chapters: [
      "看预报周末风不大，查好了二十公里的海边绿道骑行路线",
      "把折叠车链条上了油、水壶架拧紧，顺便备好防晒袖套",
      "沿着海岸线吹风骑了一下午，看日落时一周疲惫全散了",
    ],
    peerQuestion: "周末计划的海边骑行路线风景怎么样？",
    selfFollowUp: "海风特别舒服，骑到日落那段路拍照根本不用滤镜",
  },
  {
    id: "errand_photo_cleanup",
    title: "整理手机相册",
    category: "errand",
    preferredPersonalities: ["perfectionist", "workaholic_ace", "deadpan_funny"],
    chapters: [
      "手机弹出存储告急提醒，打开一看光是截图就攒了三千张",
      "坐地铁通勤删了一千张糊图，还翻出去年拍的搞笑旧合照",
      "把珍贵照片按年份备份进硬盘，腾出二十多个 G 神清气爽",
    ],
    peerQuestion: "手机相册那几千张截图清理出多少空间啦？",
    selfFollowUp: "清出二十多个 G！感觉手机都跟着轻了二两",
  },
  {
    id: "errand_desk_cables",
    title: "理顺桌面走线",
    category: "errand",
    preferredPersonalities: ["perfectionist", "minimalist_cool", "workaholic_ace"],
    chapters: [
      "家里书桌底下的充电线缠成毛线球，决定这周彻底理一遍",
      "买了理线槽和魔术贴扎带，趴桌子底下给每根插头贴了标签",
      "桌面走线藏得干干净净，扫地机器人终于不会被线绊住了",
    ],
    peerQuestion: "书桌底下那堆电源线全都收进理线槽啦？",
    selfFollowUp: "全贴上标签藏好了，强迫症看着极度舒适",
  },
  {
    id: "errand_umbrella_lost",
    title: "找回黑色折叠伞",
    category: "errand",
    preferredPersonalities: ["sarcastic_wit", "cheerful_joker", "rebellious_cat"],
    chapters: [
      "好像把最顺手的那把黑胶晴雨伞忘在楼下面馆椅背上了",
      "中午顺路去面馆问了一嘴，老板笑眯眯从柜台后递了出来",
      "伞失而复得顺便又吃了碗番茄牛腩面，小确幸来得真巧",
    ],
    peerQuestion: "忘在楼下面馆的那把折叠伞找回来没有？",
    selfFollowUp: "找回来了，老板帮我收得好好的，顺便又嗦了碗面",
  },
  {
    id: "errand_sleep_pillow",
    title: "换记忆棉枕头",
    category: "errand",
    preferredPersonalities: ["zen_chill", "rebellious_cat", "calm_mentor"],
    preferredTraits: ["night_owl"],
    chapters: [
      "最近早上醒来脖子老有点僵，打算换个支撑好的记忆棉枕",
      "新枕头拆开晾了一下午，高低曲线贴合得还挺舒服",
      "睡了两晚新枕头，今天闹钟响前居然自然醒了神清气爽",
    ],
    peerQuestion: "新换的记忆棉枕头睡着护颈效果咋样？",
    selfFollowUp: "早上起来脖子松快多了，早知道上个月就该换",
  },

  // Office Warmth (4)
  {
    id: "warmth_succulent_repot",
    title: "给工位多肉换盆",
    category: "warmth",
    preferredPersonalities: ["gentle_caretaker", "calm_mentor", "zen_chill"],
    chapters: [
      "工位那盆熊童子多肉爆出好多新芽，原来的小瓷盆快挤不下",
      "午休带了颗粒土和陶土小盆过来，小心抖掉旧土给它搬新家",
      "多肉换完盆放落地窗边缓了两天，小爪子红尖尖看着特精神",
    ],
    peerQuestion: "你工位那盆熊童子换完新盆长稳了没？",
    selfFollowUp: "晒了两天太阳小爪子红彤彤的，摸着胖乎乎的",
  },
  {
    id: "warmth_homemade_cookies",
    title: "带自制曲奇分大家",
    category: "warmth",
    preferredPersonalities: ["sunshine", "gentle_caretaker", "cheerful_joker"],
    preferredTraits: ["group_lively"],
    chapters: [
      "昨晚在家烤了两大盘海盐蔓越莓曲奇，满屋都是黄油奶香",
      "装了铁盒自制曲奇放茶水间吧台，贴了便签让大家随便拿",
      "下午三点铁盒就见底了，好几位同事跑来问我是不是减了糖",
    ],
    peerQuestion: "茶水间那盒海盐蔓越莓曲奇是你烤的吧，太香了！",
    selfFollowUp: "哈哈减了三成糖不腻口，下回多烤一盘带过来",
  },
  {
    id: "warmth_tea_tasting",
    title: "茶水间共享白茶",
    category: "warmth",
    preferredPersonalities: ["calm_mentor", "zen_chill", "sly_fox"],
    chapters: [
      "家里寄来一饼陈年老白茶，打算撬几块带到工作室泡着喝",
      "用茶水间玻璃壶闷了壶老白茶，淡淡枣香特别适合下午",
      "老白茶配苏打饼干意外合拍，连美式党同事都要了半杯",
    ],
    peerQuestion: "茶水间那壶老白茶好香，下午还能再闷一泡吗？",
    selfFollowUp: "能呀，老白茶耐泡得很，我多留了一小罐在架子上",
  },
  {
    id: "warmth_playlist_share",
    title: "整理专注歌单",
    category: "warmth",
    preferredPersonalities: ["poetic_dreamer", "curious_spark", "minimalist_cool"],
    preferredTraits: ["group_shy"],
    chapters: [
      "攒了张写方案时听的 Lo-Fi 纯音乐歌单，还在慢慢筛曲子",
      "把几首太催眠的曲子换成轻爵士钢琴，下午听着节奏刚好",
      "把专注歌单分享给了同组同事，结果大家一起补了十几首",
    ],
    peerQuestion: "你分享的那个轻爵士歌单好听，最近又加新歌了没？",
    selfFollowUp: "加了好几首雨声钢琴曲，写东西时特别容易静下来",
  },
]);

export const PERSONAL_LIFE_ARC_BY_ID: Readonly<Record<string, PersonalLifeArcDef>> = Object.freeze(
  Object.fromEntries(PERSONAL_LIFE_ARCS.map((arc) => [arc.id, arc])),
);

function beijingDateStr(now: number): string {
  const p = beijingParts(now);
  return `${p.year}-${String(p.month + 1).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

function parseDateUtcDays(dateStr: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) return 0;
  return Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000);
}

function diffCalendarDays(fromDate: string, toDate: string): number {
  const a = parseDateUtcDays(fromDate);
  const b = parseDateUtcDays(toDate);
  if (!a || !b) return 0;
  return Math.max(0, b - a);
}

function stableLifeHash(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
  }
  return h;
}

function clipChars(value: string, maxChars: number): string {
  const chars = [...value];
  return chars.length > maxChars ? chars.slice(0, maxChars).join("") + "…" : value;
}

/** Deterministically picks the next unplayed personal life arc softly matched to personality & traits. */
export function pickNextPersonalLifeArc(
  employeeId: string,
  completedArcIds: readonly string[],
  opts?: { personality?: string; traits?: readonly string[]; avoidArcId?: string; salt?: number },
): { arc: PersonalLifeArcDef; resetCompleted: boolean } {
  const doneSet = new Set(completedArcIds);
  let candidates = PERSONAL_LIFE_ARCS.filter((a) => !doneSet.has(a.id) && a.id !== opts?.avoidArcId);
  let resetCompleted = false;
  if (!candidates.length) {
    resetCompleted = true;
    candidates = PERSONAL_LIFE_ARCS.filter((a) => a.id !== opts?.avoidArcId);
    if (!candidates.length) candidates = [...PERSONAL_LIFE_ARCS];
  }

  const personality = opts?.personality;
  const traitSet = opts?.traits?.length ? new Set(opts.traits) : undefined;
  const weighted: Array<{ arc: PersonalLifeArcDef; weight: number }> = candidates.map((arc) => {
    let w = 10;
    if (personality && arc.preferredPersonalities?.includes(personality)) w += 14;
    if (traitSet && arc.preferredTraits?.some((t) => traitSet.has(t))) w += 8;
    return { arc, weight: w };
  });

  const totalWeight = weighted.reduce((sum, item) => sum + item.weight, 0);
  const pickVal = stableLifeHash(`${employeeId}:life:${completedArcIds.length}:${opts?.salt ?? 0}`) % totalWeight;
  let acc = 0;
  for (const item of weighted) {
    acc += item.weight;
    if (pickVal < acc) return { arc: item.arc, resetCompleted };
  }
  return { arc: weighted[0].arc, resetCompleted };
}

/** Pure deterministic calendar-day advancement for an NPC's personal life arc (ZERO tokens!). */
export function advanceNpcLifeState(
  employeeId: string,
  raw: NpcLifeState | undefined,
  opts: { now?: number; personality?: string; traits?: readonly string[] } = {},
): { state: NpcLifeState; changed: boolean } {
  const now = opts.now ?? Date.now();
  const today = beijingDateStr(now);

  if (!raw || raw.version !== 1 || !PERSONAL_LIFE_ARC_BY_ID[raw.activeArcId]) {
    const picked = pickNextPersonalLifeArc(employeeId, [], opts);
    const beat = clipChars(picked.arc.chapters[0], LIFE_BEAT_MAX_CHARS);
    return {
      changed: true,
      state: {
        version: 1,
        employeeId,
        activeArcId: picked.arc.id,
        arcTitle: picked.arc.title,
        category: picked.arc.category,
        chapterIndex: 0,
        currentBeat: beat,
        startedDate: today,
        lastAdvancedDate: today,
        completedArcIds: [],
        updatedAt: now,
      },
    };
  }

  let arc = PERSONAL_LIFE_ARC_BY_ID[raw.activeArcId];
  let chapterIndex = Math.max(0, Math.min(arc.chapters.length - 1, Math.trunc(raw.chapterIndex || 0)));
  let completed = Array.isArray(raw.completedArcIds)
    ? raw.completedArcIds.filter((id): id is string => typeof id === "string" && Boolean(PERSONAL_LIFE_ARC_BY_ID[id]))
    : [];
  let startedDate = raw.startedDate || today;
  const elapsedDays = diffCalendarDays(raw.lastAdvancedDate || today, today);

  if (elapsedDays <= 0) {
    const expectedBeat = clipChars(arc.chapters[chapterIndex], LIFE_BEAT_MAX_CHARS);
    const needsSync = raw.currentBeat !== expectedBeat || raw.arcTitle !== arc.title || raw.category !== arc.category;
    if (!needsSync) return { state: raw, changed: false };
    return {
      changed: true,
      state: {
        ...raw,
        arcTitle: arc.title,
        category: arc.category,
        chapterIndex,
        currentBeat: expectedBeat,
        completedArcIds: completed,
        updatedAt: now,
      },
    };
  }

  // Cap fast-forward loop to 180 calendar days so arbitrary huge clock jumps stay instant O(1).
  let remaining = Math.min(180, elapsedDays);
  let salt = 0;
  while (remaining > 0) {
    const stepsLeftInArc = arc.chapters.length - 1 - chapterIndex;
    if (remaining <= stepsLeftInArc) {
      chapterIndex += remaining;
      remaining = 0;
    } else {
      remaining -= stepsLeftInArc + 1;
      if (!completed.includes(arc.id)) completed = [...completed, arc.id];
      const prevId = arc.id;
      salt++;
      const next = pickNextPersonalLifeArc(employeeId, completed, {
        ...opts,
        avoidArcId: prevId,
        salt,
      });
      if (next.resetCompleted) completed = [prevId];
      arc = next.arc;
      chapterIndex = 0;
      startedDate = today;
    }
  }

  return {
    changed: true,
    state: {
      version: 1,
      employeeId,
      activeArcId: arc.id,
      arcTitle: arc.title,
      category: arc.category,
      chapterIndex,
      currentBeat: clipChars(arc.chapters[chapterIndex], LIFE_BEAT_MAX_CHARS),
      startedDate,
      lastAdvancedDate: today,
      completedArcIds: completed,
      updatedAt: now,
    },
  };
}

/** Ensures and persists an NPC's active zero-token personal life arc in `objects("npc-life", employeeId)`. */
export async function ensureNpcLifeState(
  store: Store,
  employeeId: string,
  opts: { now?: number; personality?: string; traits?: readonly string[] } = {},
): Promise<NpcLifeState> {
  const raw = await store.object<NpcLifeState>(NPC_LIFE_KIND, employeeId);
  const { state, changed } = advanceNpcLifeState(employeeId, raw, opts);
  if (changed) {
    await store.save(NPC_LIFE_KIND, employeeId, state);
  }
  return state;
}

export function getPersonalLifeArc(arcId: string | undefined): PersonalLifeArcDef | undefined {
  return arcId ? PERSONAL_LIFE_ARC_BY_ID[arcId] : undefined;
}

// ---------------------------------------------------------------------------
// Privacy Redaction & Work-Context Classification
// ---------------------------------------------------------------------------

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
  dusk: "傍晚",
  evening: "晚间暖灯时分",
  night: "深夜",
} as const;

function newEpisodicId() {
  return "ep_" + randomBytes(5).toString("hex");
}

/** Detects whether raw text contains credentials, tokens, OTPs, private keys, or sensitive secret filenames. */
export function containsSensitiveSecret(text: string): boolean {
  const raw = String(text || "");
  if (!raw) return false;
  return SENSITIVE_DETECT_PATTERNS.some((re) => re.test(raw));
}

/** Redacts credentials, tokens, code blocks, and known vault secrets before anything enters studio memory or rumors. */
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

/** Detects serious debugging/engineering/urgent messages so private 1v1 chat avoids casual tone clash. */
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
 * or private business data. Safe to seed studio rumors, trophies, and briefings.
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
  const finishedHour = input.finishedAt ? beijingParts(input.finishedAt).hour : -1;
  const isLateNight = finishedHour >= 23 || (finishedHour >= 0 && finishedHour < 5);

  if (input.status === "failed") {
    return {
      flavorTag: "排障复盘",
      icon: "bug_jar",
      safeEvent: "在开放工位跟一个棘手故障缠斗了一阵，先退回来喝口水理思路",
      trophyTitle: "排障记录瓶",
    };
  }
  if (input.hasPreview || /网页|页面|前端|ui|css|html|vue|react|canvas|样式|排版|设计稿|看板/i.test(raw)) {
    return {
      flavorTag: "页面新作",
      icon: "web_frame",
      safeEvent: "刚在开放工位打磨出一版清爽的可视化页面",
      trophyTitle: "作品展示框",
    };
  }
  if (/bug|报错|修复|故障|502|500|404|崩溃|排障|调试|测试|test|fix|debug|error/i.test(raw)) {
    return {
      flavorTag: "排障攻关",
      icon: "bug_jar",
      safeEvent: "刚在开放工位顺手定位并修掉了一个藏得很深的 bug",
      trophyTitle: "排障纪念瓶",
    };
  }
  if (durationMs >= 25 * 60_000 || isLateNight) {
    return {
      flavorTag: "深夜攻关",
      icon: "all_nighter_lamp",
      safeEvent: "开着台灯稳稳啃下了一项硬核需求",
      trophyTitle: "深夜台灯",
    };
  }
  if (/浏览器|抓取|巡检|监控|定时|爬虫|站点|登录|采集|browser|scrape|monitor/i.test(raw)) {
    return {
      flavorTag: "线上巡检",
      icon: "star_compass",
      safeEvent: "刚把外部站点巡检和采集任务顺顺当当跑完了",
      trophyTitle: "巡检罗盘",
    };
  }
  if (/调研|报告|文档|总结|分析|整理|方案|评审|设计|doc|report|analysis/i.test(raw) || input.hasFiles) {
    return {
      flavorTag: "方案交付",
      icon: "golden_scroll",
      safeEvent: "刚在开放工位整理交付了一份扎实的调研文档",
      trophyTitle: "项目纪念册",
    };
  }
  if (/咖啡|聊天|文案|灵感|点子|创意|策划/i.test(raw)) {
    return {
      flavorTag: "灵感策划",
      icon: "coffee_crown",
      safeEvent: "端着咖啡灵光一闪，漂亮收尾了一份创意方案",
      trophyTitle: "手冲纪念杯",
    };
  }
  return {
    flavorTag: "任务交付",
    icon: "golden_scroll",
    safeEvent: "刚刚干脆利落地交付了一项团队任务",
    trophyTitle: "项目荣誉册",
  };
}

/** Zero-token Chat→World intent detector: recognizes casual cues like "先去茶水间歇会儿". */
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
    re: /(?:去|到|回|溜达去)?(?:茶水间|咖啡吧|吧台|咖啡馆)|喝(?:杯|点|两杯)?(?:咖啡|拿铁|美式|茶|水|热的|一杯)|(?:先|去)?歇(?:一)?会儿|休息(?:一)?下|摸会儿鱼/,
    zone: "tavern",
    activity: "sit_coffee",
    durationMs: 12 * 60_000,
    reason: "顺着你的建议去茶水间咖啡吧歇脚喝杯热的",
  },
  {
    re: /(?:去|看看|盯一下|逛逛)(?:任务)?看板|去(?:玻璃)?会议室|看看(?:有没有)?新(?:任务|需求)/,
    zone: "guild_board",
    activity: "inspect_board",
    durationMs: 10 * 60_000,
    reason: "去任务看板瞄一眼最新动态",
  },
  {
    re: /(?:去|到|回)白板(?:区)?|翻(?:翻|看)旧笔记|整理(?:一下)?(?:笔记|思路|记忆)|看会儿书/,
    zone: "library",
    activity: "read_memory",
    durationMs: 12 * 60_000,
    reason: "去白板区安静翻看笔记理理思路",
  },
  {
    re: /(?:去|到|逛逛)休息区|坐(?:会儿)?沙发|出去(?:散散步|逛逛|转转|吹吹风|透透气)|走动走动/,
    zone: "plaza",
    activity: "stroll",
    durationMs: 10 * 60_000,
    reason: "去休息区沙发附近溜达透透气",
  },
  {
    re: /(?:去|到|回)(?:开放)?工位|专心干活|回去写代码/,
    zone: "workshop",
    activity: "work_desk",
    durationMs: 12 * 60_000,
    reason: "回开放工位收拾桌面准备开工",
  },
  {
    re: /(?:去|看看)(?:迎宾)?走廊|门口取快递/,
    zone: "gate",
    activity: "stroll",
    durationMs: 10 * 60_000,
    reason: "去迎宾走廊走走顺便看看快递",
  },
  {
    re: /(?:去|看看)(?:落地窗|窗台|窗边)|看(?:风景|晚霞|下雨|下雪|彩虹|星星)/,
    zone: "altar",
    activity: "idle",
    durationMs: 10 * 60_000,
    reason: "去落地窗边看看外面的天气放会儿空",
  },
  {
    re: /(?:去|看看)(?:荣誉架|纪念架)|看看(?:奖杯|摆件|纪念品)/,
    zone: "trophy_shelf",
    activity: "idle",
    durationMs: 10 * 60_000,
    reason: "去荣誉架看看大家攒下的小摆件",
  },
  {
    re: /打个盹|小睡(?:一会|会儿|一下)|眯一会儿|去休憩角躺(?:会|一下)/,
    zone: "residence",
    activity: "nap",
    durationMs: 12 * 60_000,
    reason: "去静谧休憩角闭目小憩一会儿",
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
  await Promise.all([
    store.remove(NPC_EPISODIC_KIND, employeeId),
    store.remove(NPC_LIFE_KIND, employeeId),
  ]);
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
 * Finds the most recently active group studio state containing `employeeId`.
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
 * Builds a concise (≤180 tokens), natural-voice studio + personal life context tail for private 1v1 chat ONLY.
 *
 * Change-gated: returns `""` on rapid consecutive turns within 15 min when zone, episodic entries,
 * heard rumors, and personal life chapter have not changed — preventing `attachDynamic` from piling up stale snapshots.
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

  // If this employee has never lived in any studio and has no episodic memory, stay silent.
  if (!npc && !activeEntries.length && !heldRumors.length) return "";

  // Zero-token deterministic personal life beat (soft-reads existing soul personality if present)
  const rawSoul = await store.object<{ personality?: string; traits?: string[] }>(SOUL_KIND, input.employeeId).catch(() => undefined);
  const life = await ensureNpcLifeState(store, input.employeeId, {
    now,
    personality: rawSoul?.personality,
    traits: rawSoul?.traits,
  });

  const latestEntryId = activeEntries.at(-1)?.id;
  const latestRumor = heldRumors[0];
  const latestRumorId = latestRumor ? `${latestRumor.rumor.id}:${latestRumor.hop}` : undefined;
  const latestLifeKey = `${life.activeArcId}:${life.chapterIndex}`;
  const zone = npc?.zone;
  const fingerprint = [
    zone || "",
    npc?.activity || "",
    town?.activeEvent?.id || "",
    latestEntryId || "",
    latestRumorId || "",
    latestLifeKey,
    serious ? "serious" : "casual",
  ].join("|");

  // Change-gate: avoid re-injecting identical snapshots across rapid turns within 15 minutes.
  const prev = episodicDoc.lastInjectedBySession?.[input.sessionId];
  if (!input.force && prev) {
    const elapsed = now - prev.at;
    const zoneChanged = zone !== prev.zone;
    const entryChanged = latestEntryId !== prev.latestEntryId;
    const rumorChanged = latestRumorId !== prev.latestRumorId;
    const lifeChanged = prev.latestLifeKey !== undefined && latestLifeKey !== prev.latestLifeKey;
    if (elapsed < TOWN_CHAT_INJECT_COOLDOWN_MS && !zoneChanged && !entryChanged && !rumorChanged && !lifeChanged) {
      return "";
    }
  }

  const parts: string[] = [];

  if (town && npc) {
    const clock = computeTownClock(town.clockAnchorMs, now);
    const period = DAY_PERIOD_LABELS[clock.dayPhase];
    const weatherText = TOWN_WEATHER_LABELS[town.weather] || "微风习习";
    const zoneLabel = TOWN_ZONE_LABELS[npc.zone] || "工作室";
    const actLabel = NPC_ACTIVITY_LABELS[npc.activity] || "歇脚";
    parts.push(`此刻工作室正值${period}（${weatherText}），你刚在${zoneLabel}${actLabel}。`);
    if (town.activeEvent && town.activeEvent.endsAt > now) {
      parts.push(`工作室正有小插曲「${town.activeEvent.title}」。`);
    }
  } else if (npc) {
    parts.push(`你此刻在工作室的${TOWN_ZONE_LABELS[npc.zone] || "休息区"}。`);
  }

  // Serious work message? Keep studio flavor ultra-thin so tone never clashes with troubleshooting.
  if (serious) {
    parts.push("对方眼下在聊正事或排查问题，优先沉稳专注解决问题，不必主动扯工作室日常。");
  } else {
    // ~25-token authentic 1-line personal life beat!
    parts.push(`近况小事：${life.currentBeat}。`);
    const recentHighlights = activeEntries.slice(-2).reverse();
    if (recentHighlights.length) {
      parts.push(`刚才见闻：${recentHighlights.map((e) => clipChars(e.summary, 38)).join("；")}。`);
    }
    if (latestRumor) {
      if (latestRumor.hop === 0) {
        parts.push(`关于「${clipChars(latestRumor.versionText, 32)}」你是当事人，若被问到传歪的说法可笑着澄清。`);
      } else {
        parts.push(`刚听同事聊起：「${clipChars(latestRumor.versionText, 32)}」。`);
      }
    }
    parts.push("像真实同事自然接茬，禁客服套话，勿生硬播报。");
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
      latestLifeKey,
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
        summary: `刚和同事聊完，${input.intent.reason}`,
      },
      { now },
    );
    return;
  }
  if (containsSensitiveSecret(input.userText)) return;
  const summary = isSeriousWorkMessage(input.userText)
    ? "刚在工作室和伙伴认真对了一下工作细节"
    : "刚和伙伴轻松聊了几句近况";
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
