// Pure-JS Stellaris Star Map rendering & geometry helper module for Vega Group Chat.
// Adapts core starfield canvas, spectral classification, Stellaris empire/sector palettes,
// hyperlanes, directed Bézier fleet/wormhole routes, and fit-camera math onto group-map-engine.js layouts.
import {
  DETAIL_ZOOM_ENTER,
  SPACING,
  capitalNodeId,
  jitteredSite,
  junIdOf,
  mapEdgeLabel,
  mapStateOf,
  parseCellKey,
  resolveZoomLod,
} from "./group-map-engine.js";

// =========================================================================
// 0. 3-Tier Semantic Zoom LOD ("macro" | "mid" | "micro") & Visibility Rules
// =========================================================================
export const STAR_MACRO_ZOOM_ENTER = 0.58;
export const STAR_MACRO_ZOOM_EXIT = 0.66;

/**
 * Resolve 3-tier Stellaris semantic zoom LOD ("macro" | "mid" | "micro") with hysteresis.
 * Delegates micro/detail hysteresis to group-map-engine's resolveZoomLod.
 * @param {number} scale
 * @param {"macro" | "mid" | "micro" | string} [currentLod]
 * @param {boolean} [forceMicro]
 * @returns {"macro" | "mid" | "micro"}
 */
export function resolveStarZoomLod(scale, currentLod = "mid", forceMicro = false) {
  if (forceMicro) return "micro";
  const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
  const baseLod = currentLod === "micro" ? "detail" : "overview";
  if (resolveZoomLod(s, baseLod, false) === "detail") return "micro";
  if (currentLod === "macro") return s >= STAR_MACRO_ZOOM_EXIT ? "mid" : "macro";
  return s < STAR_MACRO_ZOOM_ENTER ? "macro" : "mid";
}

/**
 * Resolve per-layer visibility for a Star Map LOD tier ("macro" | "mid" | "micro" | "overview" | "detail").
 * In zoomed-out overview ("macro" / "mid" / "overview"), internal task-chain routes, cross-empire routes,
 * route tags, fleets, hyperlanes, frontier probes, individual task stars, and collapsed sub-node badges (#2)
 * are all hidden so overview sector titles stay clean and unobstructed; they appear crisply in detail ("micro").
 * @param {string} [lod]
 */
export function resolveStarLodVisibility(lod = "mid") {
  const isDetail = lod === "micro" || lod === "detail";
  return {
    isDetail,
    showRoutes: isDetail,
    showChainRoutes: isDetail,
    showRelayRoutes: isDetail,
    showRouteTags: isDetail,
    showFleets: isDetail,
    showHyperlanes: isDetail,
    showFogProbes: isDetail,
    showTaskStars: isDetail,
    showChainSeqBadges: isDetail,
    showStarLabels: isDetail,
    showCapitalPlates: isDetail,
    showSectorLabels: !isDetail,
  };
}

/**
 * Determine the click action for a sector/chain block while in zoomed-out overview mode.
 * Multi-task chains (`count > 1`) zoom & frame into detail view; single-task blocks (`count === 1`) open Task Detail directly.
 * @param {any} area
 * @returns {"zoom-sector" | "open-task" | "none"}
 */
export function resolveStarOverviewClickAction(area) {
  if (!area || typeof area !== "object") return "none";
  const count = Array.isArray(area.tasks)
    ? area.tasks.length
    : Number.isFinite(area.counts?.total)
      ? area.counts.total
      : Number.isFinite(area.cellCount)
        ? area.cellCount
        : area.isChain
          ? 2
          : 0;
  if (count > 1) return "zoom-sector";
  if (count === 1) return "open-task";
  return "none";
}

// =========================================================================
// 1. Deterministic Star Naming, Spectral Classification & Constellation Catalog
// =========================================================================
export const STAR_NAMES = Object.freeze([
  // Traditional Chinese star names & original 30 catalog
  "天棓",
  "织女",
  "河鼓",
  "参宿四",
  "北河三",
  "毕宿五",
  "心宿二",
  "老人星",
  "南门二",
  "天狼",
  "轩辕十四",
  "大角",
  "五车二",
  "室宿一",
  "壁宿二",
  "奎宿九",
  "娄宿三",
  "昴宿六",
  "井宿三",
  "鬼宿四",
  "星宿一",
  "张宿二",
  "翼宿五",
  "轸宿一",
  "角宿一",
  "房宿四",
  "尾宿八",
  "斗宿一",
  "牛宿二",
  "危宿三",
  // Expanded authentic bright navigational stars, 北斗/南斗/三垣 & 二十八宿
  "北极星",
  "勾陈一",
  "天津四",
  "河鼓二",
  "参宿七",
  "南河三",
  "北河二",
  "北落师门",
  "天枢",
  "天璇",
  "天玑",
  "天权",
  "玉衡",
  "开阳",
  "瑶光",
  "水委一",
  "十字架二",
  "马腹一",
  "弧矢七",
  "五帝座一",
  "天船三",
  "大陵五",
  "王良四",
  "策星",
  "贯索四",
  "亢宿四",
  "氐宿一",
  "箕宿三",
  "虚宿一",
  "女宿一",
  "胃宿三",
  "觜宿一",
  "柳宿一",
  "帝座",
  "候星",
  "文昌四",
  "常陈一",
  "招摇",
  "梗河一",
  "太乙",
  "天关",
  "辇道增七",
]);

export const STAR_CLASSES = Object.freeze([
  Object.freeze({ code: "O", cls: "O 型蓝巨星", body: "#cfe6ff", glow: "#6fb2ff" }),
  Object.freeze({ code: "A", cls: "A 型白主序", body: "#ffffff", glow: "#bcd8ff" }),
  Object.freeze({ code: "G", cls: "G 型黄矮星", body: "#fff3c4", glow: "#ffcf6b" }),
  Object.freeze({ code: "K", cls: "K 型橙矮星", body: "#ffd3a6", glow: "#ff9550" }),
  Object.freeze({ code: "M", cls: "M 型红矮星", body: "#ffb8a8", glow: "#ff5f52" }),
]);

const SPECTRAL_BY_CODE = Object.freeze(Object.fromEntries(STAR_CLASSES.map((sc) => [sc.code, sc])));

const CHINESE_DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

function toChineseStarNumeral(n) {
  const num = Math.max(1, Math.floor(Number(n) || 1));
  if (num < 10) return CHINESE_DIGITS[num];
  if (num < 20) return num === 10 ? "十" : `十${CHINESE_DIGITS[num % 10]}`;
  if (num < 100) {
    const tens = Math.floor(num / 10);
    const ones = num % 10;
    return ones === 0 ? `${CHINESE_DIGITS[tens]}十` : `${CHINESE_DIGITS[tens]}十${CHINESE_DIGITS[ones]}`;
  }
  return String(num);
}

const makeAsterism = (id, name, overflowBase, stars) =>
  Object.freeze({
    id,
    name,
    overflowBase: overflowBase || name,
    stars: Object.freeze(stars.map(([starName, spectral]) => Object.freeze({ name: starName, spectral }))),
  });

/**
 * 12 authentic, pairwise-disjoint Chinese astronomical celestial realms (四象二十八宿 + 三垣 + 银河名宿 + 近南极星区).
 * Each realm contains curated asterisms (星官/星宿) and real stars with spectral classifications so every
 * empire (星域), task-chain sector (星区), and star system (星系) receives cohesive, zero-duplicate names.
 */
export const STAR_REALMS = Object.freeze([
  Object.freeze({
    id: "vermilion-bird",
    name: "南方朱雀",
    latin: "VERMILION BIRD",
    capitals: Object.freeze(["柳宿一", "星宿一", "井宿三", "轩辕十四"]),
    asterisms: Object.freeze([
      makeAsterism("liu-xiu", "柳宿", "柳宿", [
        ["柳宿一", "K"], ["柳宿二", "M"], ["柳宿三", "K"], ["柳宿四", "A"],
        ["柳宿五", "G"], ["柳宿六", "K"], ["柳宿七", "M"], ["柳宿八", "O"],
      ]),
      makeAsterism("jing-xiu", "井宿", "井宿", [
        ["井宿一", "M"], ["井宿二", "M"], ["井宿三", "A"], ["井宿四", "A"],
        ["井宿五", "G"], ["井宿六", "O"], ["井宿七", "G"], ["井宿八", "A"],
      ]),
      makeAsterism("gui-xiu", "鬼宿", "鬼宿", [
        ["鬼宿一", "A"], ["鬼宿二", "K"], ["鬼宿三", "A"], ["鬼宿四", "K"],
        ["积尸气", "A"], ["天狗一", "A"], ["天狗二", "K"], ["外厨一", "G"],
      ]),
      makeAsterism("xing-xiu", "星宿", "星宿", [
        ["星宿一", "K"], ["星宿二", "A"], ["星宿三", "A"], ["星宿四", "O"],
        ["星宿五", "K"], ["星宿六", "G"], ["星宿七", "K"],
      ]),
      makeAsterism("zhang-xiu", "张宿", "张宿", [
        ["张宿一", "A"], ["张宿二", "M"], ["张宿三", "K"], ["张宿四", "K"],
        ["张宿五", "A"], ["张宿六", "K"],
      ]),
      makeAsterism("yi-xiu", "翼宿", "翼宿", [
        ["翼宿一", "K"], ["翼宿二", "A"], ["翼宿三", "K"], ["翼宿四", "A"],
        ["翼宿五", "A"], ["翼宿七", "A"],
      ]),
      makeAsterism("zhen-xiu", "轸宿", "轸宿", [
        ["轸宿一", "O"], ["轸宿二", "K"], ["轸宿三", "A"], ["轸宿四", "A"],
        ["左辖", "A"], ["右辖", "K"], ["长沙", "O"],
      ]),
      makeAsterism("xuanyuan", "轩辕", "轩辕", [
        ["轩辕十四", "O"], ["轩辕十三", "A"], ["轩辕十二", "K"], ["轩辕十一", "G"],
        ["轩辕十", "A"], ["轩辕九", "G"], ["轩辕八", "K"], ["轩辕七", "O"],
      ]),
    ]),
  }),
  Object.freeze({
    id: "azure-dragon",
    name: "东方青龙",
    latin: "AZURE DRAGON",
    capitals: Object.freeze(["心宿二", "角宿一", "房宿四", "尾宿八"]),
    asterisms: Object.freeze([
      makeAsterism("jiao-xiu", "角宿", "角宿", [
        ["角宿一", "O"], ["角宿二", "A"], ["平道一", "A"], ["平道二", "K"],
        ["天田一", "A"], ["进贤", "K"], ["天门一", "O"],
      ]),
      makeAsterism("kang-xiu", "亢宿", "亢宿", [
        ["亢宿一", "A"], ["亢宿二", "K"], ["亢宿三", "G"], ["亢宿四", "K"],
        ["折威七", "K"], ["顿顽一", "G"], ["阳门一", "O"],
      ]),
      makeAsterism("di-xiu", "氐宿", "氐宿", [
        ["氐宿一", "A"], ["氐宿二", "A"], ["氐宿三", "K"], ["氐宿四", "O"],
        ["天乳", "A"], ["阵车一", "O"], ["骑官十", "O"],
      ]),
      makeAsterism("fang-xiu", "房宿", "房宿", [
        ["房宿一", "O"], ["房宿二", "O"], ["房宿三", "O"], ["房宿四", "O"],
        ["钩钤一", "O"], ["键闭", "O"], ["罚一", "A"],
      ]),
      makeAsterism("xin-xiu", "心宿", "心宿", [
        ["心宿一", "O"], ["心宿二", "M"], ["心宿三", "K"], ["积卒一", "O"],
        ["积卒二", "O"],
      ]),
      makeAsterism("wei-xiu", "尾宿", "尾宿", [
        ["尾宿一", "K"], ["尾宿二", "O"], ["尾宿三", "K"], ["尾宿四", "K"],
        ["尾宿五", "G"], ["尾宿六", "K"], ["尾宿七", "K"], ["尾宿八", "O"],
        ["尾宿九", "O"], ["神宫", "O"], ["傅说", "K"],
      ]),
      makeAsterism("ji-xiu", "箕宿", "箕宿", [
        ["箕宿一", "K"], ["箕宿二", "O"], ["箕宿三", "O"], ["箕宿四", "K"],
        ["糠星", "G"], ["杵一", "A"], ["杵二", "K"],
      ]),
    ]),
  }),
  Object.freeze({
    id: "white-tiger",
    name: "西方白虎",
    latin: "WHITE TIGER",
    capitals: Object.freeze(["参宿四", "毕宿五", "参宿七", "昴宿六"]),
    asterisms: Object.freeze([
      makeAsterism("shen-xiu", "参宿", "参宿", [
        ["参宿一", "O"], ["参宿二", "O"], ["参宿三", "O"], ["参宿四", "M"],
        ["参宿五", "O"], ["参宿六", "O"], ["参宿七", "O"], ["伐一", "O"],
        ["伐二", "O"], ["伐三", "O"],
      ]),
      makeAsterism("bi-xiu", "毕宿", "毕宿", [
        ["毕宿一", "K"], ["毕宿二", "K"], ["毕宿三", "K"], ["毕宿四", "K"],
        ["毕宿五", "K"], ["毕宿六", "A"], ["毕宿七", "A"], ["毕宿八", "A"],
        ["天关", "O"], ["天节一", "G"],
      ]),
      makeAsterism("mao-xiu", "昴宿", "昴宿", [
        ["昴宿一", "O"], ["昴宿二", "O"], ["昴宿三", "O"], ["昴宿四", "O"],
        ["昴宿五", "O"], ["昴宿六", "O"], ["昴宿七", "O"], ["天阴一", "A"],
        ["月星", "A"],
      ]),
      makeAsterism("zui-xiu", "觜宿", "觜宿", [
        ["觜宿一", "O"], ["觜宿二", "O"], ["觜宿三", "O"], ["司怪一", "K"],
        ["座旗一", "A"], ["玉井一", "A"], ["玉井三", "A"],
      ]),
      makeAsterism("kui-xiu", "奎宿", "奎宿", [
        ["奎宿一", "K"], ["奎宿二", "A"], ["奎宿五", "K"], ["奎宿七", "A"],
        ["奎宿九", "M"], ["奎宿十二", "A"], ["天大将军一", "K"], ["外屏一", "G"],
      ]),
      makeAsterism("lou-xiu", "娄宿", "娄宿", [
        ["娄宿一", "A"], ["娄宿二", "A"], ["娄宿三", "K"], ["左更一", "A"],
        ["左更二", "A"], ["右更一", "G"], ["右更二", "K"],
      ]),
      makeAsterism("wei-tiger", "胃宿", "胃宿", [
        ["胃宿一", "A"], ["胃宿二", "A"], ["胃宿三", "A"], ["天囷一", "M"],
        ["天苑一", "M"], ["天苑二", "K"], ["天苑三", "K"],
      ]),
    ]),
  }),
  Object.freeze({
    id: "black-tortoise",
    name: "北方玄武",
    latin: "BLACK TORTOISE",
    capitals: Object.freeze(["室宿一", "壁宿二", "斗宿四", "北落师门"]),
    asterisms: Object.freeze([
      makeAsterism("dou-xiu", "斗宿", "斗宿", [
        ["斗宿一", "K"], ["斗宿二", "K"], ["斗宿三", "O"], ["斗宿四", "O"],
        ["斗宿五", "G"], ["斗宿六", "O"], ["建一", "K"], ["建二", "K"],
        ["天籥八", "G"],
      ]),
      makeAsterism("niu-xiu", "牛宿", "牛宿", [
        ["牛宿一", "G"], ["牛宿二", "G"], ["牛宿三", "O"], ["牛宿四", "K"],
        ["牛宿五", "A"], ["牛宿六", "A"], ["天田三", "K"], ["罗堰一", "K"],
      ]),
      makeAsterism("nv-xiu", "女宿", "女宿", [
        ["女宿一", "A"], ["女宿二", "A"], ["女宿三", "A"], ["女宿四", "K"],
        ["离珠一", "A"], ["败瓜一", "O"], ["瓠瓜一", "A"], ["瓠瓜二", "O"],
      ]),
      makeAsterism("xu-xiu", "虚宿", "虚宿", [
        ["虚宿一", "G"], ["虚宿二", "A"], ["司命一", "A"], ["司禄一", "G"],
        ["哭一", "A"], ["泣一", "K"], ["离瑜一", "A"],
      ]),
      makeAsterism("wei-tortoise", "危宿", "危宿", [
        ["危宿一", "G"], ["危宿二", "O"], ["危宿三", "K"], ["盖屋一", "A"],
        ["虚梁一", "K"], ["坟墓一", "A"], ["天钱一", "K"],
      ]),
      makeAsterism("shi-xiu", "室宿", "室宿", [
        ["室宿一", "O"], ["室宿二", "M"], ["离宫一", "O"], ["离宫二", "A"],
        ["雷电一", "O"], ["北落师门", "A"], ["羽林军", "A"], ["腾蛇一", "O"],
      ]),
      makeAsterism("bi-tortoise", "壁宿", "壁宿", [
        ["壁宿一", "O"], ["壁宿二", "O"], ["霹雳一", "G"], ["霹雳二", "G"],
        ["云雨一", "K"], ["土司空", "K"], ["天厩一", "O"],
      ]),
    ]),
  }),
  Object.freeze({
    id: "ziwei-yuan",
    name: "紫微垣",
    latin: "ZIWEI ENCLOSURE",
    capitals: Object.freeze(["北极星", "天枢", "玉衡", "瑶光"]),
    asterisms: Object.freeze([
      makeAsterism("beidou", "北斗", "北斗", [
        ["天枢", "K"], ["天璇", "A"], ["天玑", "A"], ["天权", "A"],
        ["玉衡", "A"], ["开阳", "A"], ["瑶光", "O"], ["辅星", "A"],
      ]),
      makeAsterism("beiji", "北极勾陈", "勾陈", [
        ["北极星", "G"], ["勾陈二", "A"], ["勾陈三", "G"], ["勾陈四", "A"],
        ["北极一", "A"], ["北极二", "K"], ["北极三", "A"], ["北极四", "K"],
      ]),
      makeAsterism("ziwei-left", "紫微左垣", "紫微左垣", [
        ["左枢", "K"], ["上宰", "A"], ["少宰", "K"], ["上弼", "K"],
        ["少弼", "A"], ["上卫", "A"], ["少卫", "K"],
      ]),
      makeAsterism("ziwei-right", "紫微右垣", "紫微右垣", [
        ["右枢", "A"], ["少尉", "K"], ["上辅", "G"], ["少辅", "K"],
        ["上丞", "K"], ["少丞", "A"], ["太乙", "K"], ["天乙", "K"],
      ]),
      makeAsterism("wenchang", "文昌", "文昌", [
        ["文昌一", "A"], ["文昌二", "A"], ["文昌三", "G"], ["文昌四", "A"],
        ["文昌五", "K"], ["文昌六", "K"],
      ]),
      makeAsterism("tianpei", "天棓", "天棓", [
        ["天棓一", "A"], ["天棓二", "K"], ["天棓三", "K"], ["天棓四", "K"],
        ["天棓五", "A"], ["华盖七", "A"], ["传舍七", "O"],
      ]),
    ]),
  }),
  Object.freeze({
    id: "taiwei-yuan",
    name: "太微垣",
    latin: "TAIWEI ENCLOSURE",
    capitals: Object.freeze(["五帝座一", "西上相", "东上相", "中台一"]),
    asterisms: Object.freeze([
      makeAsterism("wudizuo", "五帝座", "五帝座", [
        ["五帝座一", "A"], ["五帝座二", "K"], ["五帝座三", "A"], ["五帝座四", "A"],
        ["五帝座五", "G"], ["太子", "A"], ["从官", "K"], ["幸臣", "A"],
      ]),
      makeAsterism("taiwei-left", "太微左垣", "太微左垣", [
        ["左执法", "A"], ["东上相", "G"], ["东次相", "A"], ["东次将", "G"],
        ["东上将", "K"], ["九卿一", "A"], ["谒者", "K"],
      ]),
      makeAsterism("taiwei-right", "太微右垣", "太微右垣", [
        ["右执法", "G"], ["西上将", "A"], ["西次将", "A"], ["西次相", "A"],
        ["西上相", "A"], ["少微一", "A"], ["长垣一", "K"],
      ]),
      makeAsterism("santai", "三台", "三台", [
        ["上台一", "A"], ["上台二", "A"], ["中台一", "G"], ["中台二", "K"],
        ["下台一", "K"], ["下台二", "A"], ["灵台一", "K"], ["明堂一", "A"],
      ]),
      makeAsterism("langwei", "郎位", "郎位", [
        ["郎将", "K"], ["郎位一", "K"], ["郎位二", "A"], ["郎位三", "K"],
        ["郎位十", "G"], ["内屏一", "A"], ["虎贲", "A"],
      ]),
    ]),
  }),
  Object.freeze({
    id: "tianshi-yuan",
    name: "天市垣",
    latin: "TIANSHI ENCLOSURE",
    capitals: Object.freeze(["帝座", "候星", "宗正一", "天纪二"]),
    asterisms: Object.freeze([
      makeAsterism("dizuo", "帝座宗星", "宗正", [
        ["帝座", "M"], ["候星", "A"], ["宗正一", "K"], ["宗正二", "K"],
        ["宗人一", "K"], ["宗人二", "A"], ["宦者一", "A"], ["宗星一", "A"],
      ]),
      makeAsterism("tianshi-left", "天市左垣", "天市左垣", [
        ["魏星", "K"], ["赵星", "A"], ["九河", "A"], ["中山", "A"],
        ["齐星", "A"], ["吴越", "G"], ["徐星", "K"], ["东海", "A"],
        ["燕星", "O"], ["南海", "A"], ["宋星", "A"],
      ]),
      makeAsterism("tianshi-right", "天市右垣", "天市右垣", [
        ["河中", "G"], ["河间", "A"], ["晋星", "K"], ["郑星", "A"],
        ["周星", "G"], ["秦星", "M"], ["蜀星", "A"], ["巴星", "K"],
        ["梁星", "M"], ["楚星", "A"], ["韩星", "O"],
      ]),
      makeAsterism("tianji", "天纪", "天纪", [
        ["天纪一", "A"], ["天纪二", "G"], ["天纪三", "K"], ["天纪四", "A"],
        ["女床一", "O"], ["帛度一", "A"], ["屠肆一", "K"],
      ]),
      makeAsterism("shilou", "市楼列肆", "市楼", [
        ["市楼一", "K"], ["市楼二", "A"], ["车肆一", "A"], ["车肆二", "K"],
        ["列肆一", "K"], ["斛一", "K"], ["斛二", "A"],
      ]),
    ]),
  }),
  Object.freeze({
    id: "milky-lyra",
    name: "银汉织女",
    latin: "LYRA-CYGNUS",
    capitals: Object.freeze(["织女一", "河鼓二", "天津四", "辇道增七"]),
    asterisms: Object.freeze([
      makeAsterism("zhinv", "织女", "织女", [
        ["织女一", "A"], ["织女二", "A"], ["织女三", "A"], ["渐台一", "A"],
        ["渐台二", "O"], ["渐台三", "A"], ["渐台四", "O"],
      ]),
      makeAsterism("niandao", "辇道", "辇道", [
        ["辇道一", "K"], ["辇道二", "K"], ["辇道三", "A"], ["辇道四", "A"],
        ["辇道五", "K"], ["辇道增七", "K"], ["扶筐一", "A"],
      ]),
      makeAsterism("hegu", "河鼓", "河鼓", [
        ["河鼓一", "G"], ["河鼓二", "A"], ["河鼓三", "K"], ["左旗一", "A"],
        ["左旗二", "G"], ["左旗三", "M"], ["左旗五", "K"],
      ]),
      makeAsterism("youqi", "右旗天弁", "右旗", [
        ["右旗一", "O"], ["右旗三", "A"], ["右旗四", "G"], ["右旗五", "K"],
        ["天弁七", "A"], ["天弁九", "K"], ["天桴一", "G"],
      ]),
      makeAsterism("tianjin", "天津", "天津", [
        ["天津一", "G"], ["天津二", "O"], ["天津三", "K"], ["天津四", "A"],
        ["天津五", "O"], ["天津六", "K"], ["天津七", "A"], ["天津八", "K"],
        ["天津九", "K"], ["奚仲一", "A"],
      ]),
    ]),
  }),
  Object.freeze({
    id: "perseus-ship",
    name: "天船英仙",
    latin: "PERSEUS-AURIGA",
    capitals: Object.freeze(["五车二", "天船三", "王良四", "大陵五"]),
    asterisms: Object.freeze([
      makeAsterism("tianchuan", "天船", "天船", [
        ["天船一", "G"], ["天船二", "G"], ["天船三", "G"], ["天船四", "O"],
        ["天船五", "O"], ["天船六", "O"], ["天船七", "O"], ["积水", "G"],
      ]),
      makeAsterism("daling", "大陵", "大陵", [
        ["大陵一", "O"], ["大陵二", "A"], ["大陵三", "K"], ["大陵四", "O"],
        ["大陵五", "O"], ["大陵六", "M"], ["大陵七", "A"], ["大陵八", "A"],
      ]),
      makeAsterism("wangliang", "王良阁道", "王良", [
        ["王良一", "A"], ["王良二", "G"], ["王良三", "O"], ["王良四", "K"],
        ["策星", "O"], ["阁道二", "O"], ["阁道三", "A"], ["附路", "O"],
        ["造父一", "G"],
      ]),
      makeAsterism("wuche", "五车", "五车", [
        ["五车一", "K"], ["五车二", "G"], ["五车三", "A"], ["五车四", "A"],
        ["五车五", "O"], ["天潢一", "G"], ["咸池一", "M"],
      ]),
      makeAsterism("juanshe", "卷舌", "卷舌", [
        ["卷舌一", "G"], ["卷舌二", "O"], ["卷舌三", "O"], ["卷舌四", "O"],
        ["卷舌五", "A"], ["卷舌六", "O"], ["天阿", "A"],
      ]),
    ]),
  }),
  Object.freeze({
    id: "sirius-canis",
    name: "狼星南河",
    latin: "CANIS-GEMINI",
    capitals: Object.freeze(["天狼", "老人星", "北河三", "南河三"]),
    asterisms: Object.freeze([
      makeAsterism("tianlang", "天狼军市", "军市", [
        ["天狼", "A"], ["军市一", "O"], ["军市二", "A"], ["军市三", "K"],
        ["军市四", "A"], ["军市五", "O"], ["野鸡", "G"],
      ]),
      makeAsterism("hushi", "弧矢", "弧矢", [
        ["弧矢一", "G"], ["弧矢二", "O"], ["弧矢三", "K"], ["弧矢四", "O"],
        ["弧矢五", "O"], ["弧矢六", "O"], ["弧矢七", "O"], ["弧矢八", "K"],
        ["弧矢九", "O"],
      ]),
      makeAsterism("beihe", "北河五诸侯", "北河", [
        ["北河一", "G"], ["北河二", "A"], ["北河三", "K"], ["五诸侯一", "A"],
        ["五诸侯二", "G"], ["五诸侯三", "G"], ["五诸侯四", "K"], ["五诸侯五", "K"],
      ]),
      makeAsterism("nanhe", "南河", "南河", [
        ["南河一", "O"], ["南河二", "O"], ["南河三", "G"], ["水位一", "A"],
        ["水位二", "K"], ["水位三", "G"], ["水位四", "K"],
      ]),
      makeAsterism("laoren", "老人四渎", "四渎", [
        ["老人星", "A"], ["丈人一", "O"], ["丈人二", "K"], ["四渎一", "A"],
        ["四渎二", "K"], ["四渎三", "A"], ["四渎四", "G"], ["阙丘一", "K"],
      ]),
    ]),
  }),
  Object.freeze({
    id: "arcturus-bootes",
    name: "大角摄提",
    latin: "BOOTES-CORONA",
    capitals: Object.freeze(["大角", "贯索四", "梗河一", "常陈一"]),
    asterisms: Object.freeze([
      makeAsterism("dajiao", "大角摄提", "摄提", [
        ["大角", "K"], ["左摄提一", "G"], ["左摄提二", "K"], ["左摄提三", "K"],
        ["右摄提一", "G"], ["右摄提二", "K"], ["右摄提三", "A"], ["帝席一", "K"],
      ]),
      makeAsterism("genghe", "梗河招摇", "梗河", [
        ["梗河一", "K"], ["梗河二", "A"], ["梗河三", "M"], ["招摇", "A"],
        ["玄戈", "G"], ["天枪一", "G"], ["天枪二", "A"], ["天枪三", "A"],
      ]),
      makeAsterism("guansuo", "贯索", "贯索", [
        ["贯索一", "A"], ["贯索二", "A"], ["贯索三", "A"], ["贯索四", "A"],
        ["贯索五", "A"], ["贯索六", "G"], ["贯索七", "K"], ["贯索八", "A"],
        ["贯索九", "O"],
      ]),
      makeAsterism("qigong", "七公", "七公", [
        ["七公一", "M"], ["七公二", "K"], ["七公三", "A"], ["七公四", "G"],
        ["七公五", "K"], ["七公六", "A"], ["七公七", "G"],
      ]),
      makeAsterism("changchen", "常陈", "常陈", [
        ["常陈一", "A"], ["常陈二", "K"], ["常陈三", "A"], ["常陈四", "G"],
        ["常陈五", "G"], ["常陈六", "A"], ["周鼎一", "G"], ["亢池一", "K"],
      ]),
    ]),
  }),
  Object.freeze({
    id: "southern-sea",
    name: "南天星海",
    latin: "SOUTHERN CELESTIAL",
    capitals: Object.freeze(["南门二", "十字架二", "水委一", "马腹一"]),
    asterisms: Object.freeze([
      makeAsterism("nanmen", "南门库楼", "库楼", [
        ["南门一", "O"], ["南门二", "G"], ["马腹一", "O"], ["库楼一", "O"],
        ["库楼二", "O"], ["库楼三", "K"], ["库楼七", "O"],
      ]),
      makeAsterism("shizijia", "十字架", "十字架", [
        ["十字架一", "M"], ["十字架二", "O"], ["十字架三", "O"], ["十字架四", "O"],
        ["蜜蜂一", "O"], ["蜜蜂二", "O"], ["海石一", "A"],
      ]),
      makeAsterism("haishan", "海山南船", "海山", [
        ["海山一", "G"], ["海山二", "A"], ["海山五", "K"], ["南船一", "A"],
        ["南船三", "A"], ["南船五", "O"], ["天社一", "O"], ["天社三", "K"],
        ["天记", "O"],
      ]),
      makeAsterism("shuiwei", "水委火鸟", "水委", [
        ["水委一", "O"], ["水委二", "G"], ["水委三", "K"], ["火鸟六", "K"],
        ["火鸟九", "O"], ["蛇首一", "G"], ["蛇腹一", "G"],
      ]),
      makeAsterism("heniao", "鹤鸟孔雀", "鹤星", [
        ["鹤一", "O"], ["鹤二", "M"], ["鹤三", "O"], ["孔雀十一", "O"],
        ["三角形一", "K"], ["三角形二", "A"], ["三角形三", "G"], ["波斯二", "O"],
        ["飞鱼一", "A"],
      ]),
    ]),
  }),
]);

// Fast lookup of realm/asterism/spectral by star name across STAR_REALMS
const STAR_CATALOG_LOOKUP = new Map();
for (const realm of STAR_REALMS) {
  for (const asterism of realm.asterisms) {
    for (const star of asterism.stars) {
      STAR_CATALOG_LOOKUP.set(star.name, { realm, asterism, star });
    }
  }
}

// Traditional synonym pairs so background sky stars never duplicate shorthand variants of foreground stars
const STAR_SYNONYM_MAP = Object.freeze({
  "织女": "织女一",
  "织女一": "织女",
  "牛郎": "河鼓二",
  "河鼓二": "牛郎",
  "北极星": "勾陈一",
  "勾陈一": "北极星",
  "天棓": "天棓四",
  "天棓四": "天棓",
  "河鼓": "河鼓二",
});

/**
 * Assign deterministic, astronomically coherent, strictly duplicate-free star names across an entire group Star Map.
 * - Each bot empire (province) claims a distinct celestial realm from STAR_REALMS (四象/三垣/银河名宿/近南极).
 * - Each capital star is drawn from its realm's flagship stars.
 * - Each task-chain sector (jun) claims a cohesive asterism (星官/星宿) inside its empire's realm, ordering
 *   chain stars naturally (#1, #2, #3...) and continuing with authentic traditional 增星 (增一/增二...) on overflow.
 * - Strictly order-independent across refreshes (sorts provinces by ID, sectors by earliestCreatedAt+junId,
 *   tasks by chainSeq+createdAt+id) so adding new tasks preserves existing star names.
 * @param {{ groupKey?: string, provinces?: Iterable<any>, tasks?: Iterable<any> }} [params]
 */
export function buildGroupStarCatalog({ groupKey = "", provinces = [], tasks = [] } = {}) {
  const gk = String(groupKey ?? "");
  const byProvinceId = new Map();
  const byTaskId = new Map();
  const byJunId = new Map();
  const usedStarNames = new Set();

  const provIds = [];
  const provSeen = new Set();
  for (const p of provinces || []) {
    const pid = typeof p === "string" ? p : p?.id != null ? String(p.id) : "";
    if (!pid || provSeen.has(pid)) continue;
    provSeen.add(pid);
    provIds.push(pid);
  }

  const taskList = [];
  const taskSeen = new Set();
  for (const t of tasks || []) {
    if (!t || t.id == null) continue;
    const tid = String(t.id);
    if (taskSeen.has(tid)) continue;
    taskSeen.add(tid);
    const pid = t.provinceId != null && String(t.provinceId) !== "" ? String(t.provinceId) : "__orphan__";
    if (!provSeen.has(pid)) {
      provSeen.add(pid);
      provIds.push(pid);
    }
    taskList.push({ ...t, id: tid, provinceId: pid });
  }

  // Canonical province order independent of API/member ordering
  provIds.sort((a, b) => a.localeCompare(b));

  const realmClaimCount = new Array(STAR_REALMS.length).fill(0);
  const realmByProv = new Map();

  // 1. Assign a unique celestial realm per empire (wraps with least-used realm only when > 12 empires)
  for (const pid of provIds) {
    const pref = hashStarStr(`${gk}::realm::${pid}`) % STAR_REALMS.length;
    let chosenIdx = pref;
    let minClaims = Infinity;
    for (let step = 0; step < STAR_REALMS.length; step++) {
      const idx = (pref + step) % STAR_REALMS.length;
      if (realmClaimCount[idx] === 0) {
        chosenIdx = idx;
        minClaims = 0;
        break;
      }
      if (realmClaimCount[idx] < minClaims) {
        minClaims = realmClaimCount[idx];
        chosenIdx = idx;
      }
    }
    realmClaimCount[chosenIdx]++;
    realmByProv.set(pid, STAR_REALMS[chosenIdx]);
  }

  const nextOverflowName = (asterism, saltKey) => {
    for (let n = 1; n < 10000; n++) {
      const candidate = `${asterism.overflowBase}增${toChineseStarNumeral(n)}`;
      if (!usedStarNames.has(candidate)) {
        const spectralClass = STAR_CLASSES[hashStarStr(`cls:${saltKey}:${candidate}`) % STAR_CLASSES.length];
        return { starName: candidate, spectralClass };
      }
    }
    const fallback = `${asterism.overflowBase}星${usedStarNames.size + 1}`;
    return { starName: fallback, spectralClass: STAR_CLASSES[1] };
  };

  // 2. Reserve each empire's capital star from its realm's flagship stars BEFORE naming child task stars
  for (const pid of provIds) {
    const realm = realmByProv.get(pid);
    const capKey = `${gk}::cap::${pid}`;
    const capStart = hashStarStr(capKey) % realm.capitals.length;
    let pickedName = "";
    for (let step = 0; step < realm.capitals.length; step++) {
      const cand = realm.capitals[(capStart + step) % realm.capitals.length];
      if (!usedStarNames.has(cand)) {
        pickedName = cand;
        break;
      }
    }
    let pickedAsterism = realm.asterisms[0];
    let spectralClass = STAR_CLASSES[1];
    if (pickedName) {
      const info = STAR_CATALOG_LOOKUP.get(pickedName);
      if (info) {
        pickedAsterism = info.asterism;
        spectralClass = SPECTRAL_BY_CODE[info.star.spectral] || STAR_CLASSES[1];
      }
    } else {
      for (const ast of realm.asterisms) {
        const unused = ast.stars.find((s) => !usedStarNames.has(s.name));
        if (unused) {
          pickedName = unused.name;
          pickedAsterism = ast;
          spectralClass = SPECTRAL_BY_CODE[unused.spectral] || STAR_CLASSES[1];
          break;
        }
      }
      if (!pickedName) {
        const ov = nextOverflowName(pickedAsterism, capKey);
        pickedName = ov.starName;
        spectralClass = ov.spectralClass;
      }
    }
    usedStarNames.add(pickedName);
    byProvinceId.set(pid, {
      realmId: realm.id,
      realmName: realm.name,
      realmLatin: realm.latin,
      starName: pickedName,
      asterismId: pickedAsterism.id,
      asterismName: pickedAsterism.name,
      spectralClass,
    });
  }

  // 3. Group tasks per empire -> per sector (jun) in stable creation order so new tasks never reshuffle old names
  const tasksByProv = new Map(provIds.map((pid) => [pid, []]));
  for (const t of taskList) {
    if (!tasksByProv.has(t.provinceId)) tasksByProv.set(t.provinceId, []);
    tasksByProv.get(t.provinceId).push(t);
  }

  for (const pid of provIds) {
    const realm = realmByProv.get(pid);
    const provTasks = tasksByProv.get(pid) || [];
    if (!provTasks.length) continue;

    const junMap = new Map();
    for (const t of provTasks) {
      const jid = junIdOf(t);
      const createdAt = Number.isFinite(t.createdAt) ? t.createdAt : 0;
      let entry = junMap.get(jid);
      if (!entry) {
        entry = { jid, earliestCreatedAt: createdAt, tasks: [] };
        junMap.set(jid, entry);
      } else if (createdAt < entry.earliestCreatedAt) {
        entry.earliestCreatedAt = createdAt;
      }
      entry.tasks.push(t);
    }

    const orderedJuns = [...junMap.values()].sort(
      (a, b) => a.earliestCreatedAt - b.earliestCreatedAt || a.jid.localeCompare(b.jid),
    );
    const claimedAsterisms = new Set();

    const countUnusedInAsterism = (ast) => {
      let n = 0;
      for (const s of ast.stars) {
        if (!usedStarNames.has(s.name)) n++;
      }
      return n;
    };

    for (const jun of orderedJuns) {
      jun.tasks.sort((a, b) => {
        const seqA = Number.isFinite(a.chainSeq) ? a.chainSeq : Infinity;
        const seqB = Number.isFinite(b.chainSeq) ? b.chainSeq : Infinity;
        if (seqA !== seqB) return seqA - seqB;
        const ca = Number.isFinite(a.createdAt) ? a.createdAt : 0;
        const cb = Number.isFinite(b.createdAt) ? b.createdAt : 0;
        if (ca !== cb) return ca - cb;
        return a.id.localeCompare(b.id);
      });

      const startIdx = hashStarStr(`${gk}::jun::${jun.jid}`) % realm.asterisms.length;
      let chosenAst = null;
      // Pass 1: unclaimed asterism within this empire that still has real stars
      for (let step = 0; step < realm.asterisms.length; step++) {
        const ast = realm.asterisms[(startIdx + step) % realm.asterisms.length];
        if (!claimedAsterisms.has(ast.id) && countUnusedInAsterism(ast) > 0) {
          chosenAst = ast;
          break;
        }
      }
      // Pass 2: any asterism within this empire that still has unused real stars
      if (!chosenAst) {
        for (let step = 0; step < realm.asterisms.length; step++) {
          const ast = realm.asterisms[(startIdx + step) % realm.asterisms.length];
          if (countUnusedInAsterism(ast) > 0) {
            chosenAst = ast;
            break;
          }
        }
      }
      // Pass 3: realm real stars exhausted -> stay in hashed asterism and continue with authentic 增星
      if (!chosenAst) {
        chosenAst = realm.asterisms[startIdx];
      }
      claimedAsterisms.add(chosenAst.id);
      byJunId.set(jun.jid, {
        realmId: realm.id,
        realmName: realm.name,
        realmLatin: realm.latin,
        asterismId: chosenAst.id,
        asterismName: chosenAst.name,
      });

      for (const t of jun.tasks) {
        const unused = chosenAst.stars.find((s) => !usedStarNames.has(s.name));
        let starName;
        let spectralClass;
        if (unused) {
          starName = unused.name;
          spectralClass = SPECTRAL_BY_CODE[unused.spectral] || STAR_CLASSES[1];
        } else {
          const ov = nextOverflowName(chosenAst, `${gk}::${t.id}`);
          starName = ov.starName;
          spectralClass = ov.spectralClass;
        }
        usedStarNames.add(starName);
        byTaskId.set(t.id, {
          starName,
          spectralClass,
          realmId: realm.id,
          realmName: realm.name,
          realmLatin: realm.latin,
          asterismId: chosenAst.id,
          asterismName: chosenAst.name,
        });
      }
    }
  }

  return {
    byProvinceId,
    byTaskId,
    byJunId,
    usedStarNames,
  };
}

/**
 * Deterministic unsigned 32-bit FNV-1a hash (matches prototype star hashing).
 * @param {any} [str]
 */
export function hashStarStr(str = "") {
  const s = String(str ?? "");
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  }
  return (h ^ (h >>> 15)) >>> 0;
}

const STAR_META_CACHE_MAX = 2048;
const starMetaCache = new Map();

/**
 * Deterministically derive traditional Chinese star name and spectral class for any node ID.
 * When `groupKey` is provided, salts the hash per group so different groups get distinct star names
 * while remaining 100% deterministic across refreshes for the same group.
 * @param {any} [nodeId]
 * @param {any} [groupKey]
 */
export function starMetaForNode(nodeId = "", groupKey = "") {
  const id = String(nodeId ?? "");
  const gk = String(groupKey ?? "");
  const key = gk ? `${gk}::${id}` : id;
  const cached = starMetaCache.get(key);
  if (cached) return cached;
  const starName = STAR_NAMES[hashStarStr(key) % STAR_NAMES.length];
  const spectralClass = STAR_CLASSES[hashStarStr("cls:" + key) % STAR_CLASSES.length];
  const meta = Object.freeze({ starName, spectralClass });
  if (starMetaCache.size >= STAR_META_CACHE_MAX) starMetaCache.clear();
  starMetaCache.set(key, meta);
  return meta;
}

// =========================================================================
// 2. Color Utilities & Stellaris Empire / Sector Palettes
// =========================================================================
function parseHexColor(hex) {
  const m = /^#?([0-9a-fA-F]{6})$/.exec(String(hex || "").trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgbToHex(r, g, b) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return "#" + [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, "0")).join("");
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
    else if (max === gn) h = ((bn - rn) / d + 2) / 6;
    else h = ((rn - gn) / d + 4) / 6;
  }
  return { h: h * 360, s, l };
}

function hslToHex(h, s, l) {
  const hue = (((h % 360) + 360) % 360) / 360;
  const sat = Math.max(0, Math.min(1, s));
  const lig = Math.max(0, Math.min(1, l));
  if (sat === 0) {
    const v = lig * 255;
    return rgbToHex(v, v, v);
  }
  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
  const p = 2 * lig - q;
  const k = (t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  return rgbToHex(k(hue + 1 / 3) * 255, k(hue) * 255, k(hue - 1 / 3) * 255);
}

function hexToRgba(hex, alpha) {
  const rgb = parseHexColor(hex);
  if (!rgb) return `rgba(90, 169, 255, ${alpha})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function buildEmpirePaletteFromHue(hue, sat = 0.84) {
  const s = Math.max(0.68, Math.min(0.95, sat));
  const border = hslToHex(hue, s, 0.67);
  const ribbon = hslToHex(hue, Math.min(0.94, s + 0.04), 0.56);
  const text = hslToHex(hue, Math.min(0.96, s + 0.06), 0.86);
  const crest = hslToHex(hue, Math.max(0.62, s - 0.06), 0.44);
  const glow = hslToHex(hue, Math.min(0.96, s + 0.06), 0.58);
  return {
    border,
    ribbon,
    text,
    crest,
    glow,
    fillTint: hexToRgba(glow, 0.16),
  };
}

function buildSectorPaletteFromHue(hue, sat = 0.84, fillAlpha = 0.16) {
  const s = Math.max(0.66, Math.min(0.94, sat));
  const ribbon = hslToHex(hue, s, 0.56);
  const stroke = hslToHex(hue, Math.min(0.96, s + 0.04), 0.72);
  const star = hslToHex(hue, Math.min(0.96, s + 0.06), 0.81);
  const label = hslToHex(hue, Math.min(0.96, s + 0.06), 0.90);
  return {
    fill: hexToRgba(ribbon, fillAlpha),
    ribbon,
    stroke,
    star,
    label,
  };
}

// Curated high-contrast Stellaris empire palettes (first 3 match prototype's dev/qa/ops signatures)
export const EMPIRE_STELLARIS_PALETTES = Object.freeze([
  Object.freeze({
    border: "#5aa9ff",
    ribbon: "#2f7dff",
    text: "#bcd9ff",
    crest: "#1e63d6",
    glow: "#3b82f6",
    fillTint: "rgba(59, 130, 246, 0.16)",
  }),
  Object.freeze({
    border: "#3fe0a8",
    ribbon: "#10b981",
    text: "#b6f5dc",
    crest: "#0a8f6a",
    glow: "#10b981",
    fillTint: "rgba(16, 185, 129, 0.15)",
  }),
  Object.freeze({
    border: "#c79bff",
    ribbon: "#8b5cf6",
    text: "#e6d6ff",
    crest: "#6d3fd6",
    glow: "#8b5cf6",
    fillTint: "rgba(139, 92, 246, 0.16)",
  }),
  Object.freeze({
    border: "#fbbf24",
    ribbon: "#f59e0b",
    text: "#fde68a",
    crest: "#b45309",
    glow: "#f59e0b",
    fillTint: "rgba(245, 158, 11, 0.15)",
  }),
  Object.freeze({
    border: "#fb7185",
    ribbon: "#f43f5e",
    text: "#fecdd3",
    crest: "#be123c",
    glow: "#f43f5e",
    fillTint: "rgba(244, 63, 94, 0.15)",
  }),
  Object.freeze({
    border: "#38e8ff",
    ribbon: "#06b6d4",
    text: "#cffafe",
    crest: "#0e7490",
    glow: "#06b6d4",
    fillTint: "rgba(6, 182, 212, 0.15)",
  }),
  Object.freeze({
    border: "#fb923c",
    ribbon: "#ea580c",
    text: "#fed7aa",
    crest: "#c2410c",
    glow: "#f97316",
    fillTint: "rgba(249, 115, 22, 0.15)",
  }),
  Object.freeze({
    border: "#e879f9",
    ribbon: "#c026d3",
    text: "#f5d0fe",
    crest: "#86198f",
    glow: "#d946ef",
    fillTint: "rgba(217, 70, 239, 0.15)",
  }),
  Object.freeze({
    border: "#a3e635",
    ribbon: "#65a30d",
    text: "#ecfccb",
    crest: "#4d7c0f",
    glow: "#84cc16",
    fillTint: "rgba(132, 204, 22, 0.14)",
  }),
  Object.freeze({
    border: "#38bdf8",
    ribbon: "#0284c7",
    text: "#e0f2fe",
    crest: "#0369a1",
    glow: "#0ea5e9",
    fillTint: "rgba(14, 165, 233, 0.15)",
  }),
]);

/**
 * Resolve vibrant Stellaris empire colors for ANY number of Vega provinces/bots.
 * Harmonizes with the bot's signature hex color when vibrant, or cycles curated neon palettes cleanly.
 * @param {any} [province]
 * @param {number} [index]
 */
export function resolveEmpireStarPalette(province = null, index = 0) {
  // If caller already supplied an explicit Stellaris color object, respect it and backfill missing keys.
  const explicitColor = province?.color && typeof province.color === "object" ? province.color : null;
  if (explicitColor && explicitColor.border && explicitColor.ribbon) {
    const glow = explicitColor.glow || explicitColor.ribbon || explicitColor.border;
    return {
      border: explicitColor.border,
      ribbon: explicitColor.ribbon,
      text: explicitColor.text || explicitColor.border,
      crest: explicitColor.crest || explicitColor.ribbon,
      glow,
      fillTint: explicitColor.fillTint || hexToRgba(glow, 0.16),
    };
  }

  // Harmonize from bot's pixel avatar / province hex when chromatic enough to glow on deep space.
  const sourceHex =
    province?.hex ||
    province?.pixel?.hex ||
    (typeof province?.color === "string" ? province.color : "") ||
    province?.dark?.border ||
    "";
  const rgb = parseHexColor(sourceHex);
  if (rgb) {
    const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
    if (hsl.s >= 0.16) {
      return buildEmpirePaletteFromHue(hsl.h, Math.max(0.72, hsl.s));
    }
  }

  const len = EMPIRE_STELLARIS_PALETTES.length;
  const safeIndex =
    Number.isFinite(index) && index >= 0
      ? Math.floor(index)
      : hashStarStr(province?.id || province?.name || "empire");
  const base = EMPIRE_STELLARIS_PALETTES[safeIndex % len];
  const cycle = Math.floor(safeIndex / len);
  if (cycle === 0) return { ...base };

  // Beyond curated count, apply deterministic hue rotation so 11+ empires remain visually distinct.
  const baseRgb = parseHexColor(base.border);
  const baseHsl = baseRgb ? rgbToHsl(baseRgb.r, baseRgb.g, baseRgb.b) : { h: 210, s: 0.85, l: 0.65 };
  return buildEmpirePaletteFromHue(baseHsl.h + cycle * 23, baseHsl.s);
}

// Curated Stellaris sector (星区/任务链) palettes; first 7 match prototype JUN_PALETTES verbatim.
export const SECTOR_STELLARIS_PALETTES = Object.freeze([
  Object.freeze({
    fill: "rgba(59, 130, 246, 0.17)",
    ribbon: "#3b82f6",
    stroke: "#7ab0ff",
    star: "#9cc8ff",
    label: "#cfe4ff",
  }),
  Object.freeze({
    fill: "rgba(245, 158, 11, 0.15)",
    ribbon: "#f59e0b",
    stroke: "#ffc864",
    star: "#ffd98a",
    label: "#ffe7b8",
  }),
  Object.freeze({
    fill: "rgba(16, 185, 129, 0.15)",
    ribbon: "#10b981",
    stroke: "#5ee9b5",
    star: "#8ff0cb",
    label: "#c6f7e2",
  }),
  Object.freeze({
    fill: "rgba(244, 63, 94, 0.15)",
    ribbon: "#f43f5e",
    stroke: "#ff8fa8",
    star: "#ffb3c2",
    label: "#ffd6de",
  }),
  Object.freeze({
    fill: "rgba(139, 92, 246, 0.17)",
    ribbon: "#8b5cf6",
    stroke: "#b79bff",
    star: "#cfc0ff",
    label: "#e6dcff",
  }),
  Object.freeze({
    fill: "rgba(6, 182, 212, 0.15)",
    ribbon: "#06b6d4",
    stroke: "#67e8f9",
    star: "#a5f3fc",
    label: "#d3f9fd",
  }),
  Object.freeze({
    fill: "rgba(132, 204, 22, 0.14)",
    ribbon: "#84cc16",
    stroke: "#bef264",
    star: "#d6f79a",
    label: "#eafac8",
  }),
  Object.freeze({
    fill: "rgba(249, 115, 22, 0.15)",
    ribbon: "#f97316",
    stroke: "#fdba74",
    star: "#fed7aa",
    label: "#ffedd5",
  }),
  Object.freeze({
    fill: "rgba(217, 70, 239, 0.15)",
    ribbon: "#d946ef",
    stroke: "#f0abfc",
    star: "#f5d0fe",
    label: "#fae8ff",
  }),
  Object.freeze({
    fill: "rgba(14, 165, 233, 0.16)",
    ribbon: "#0ea5e9",
    stroke: "#7dd3fc",
    star: "#bae6fd",
    label: "#e0f2fe",
  }),
]);

/**
 * Build a deterministic Map<string, { fill, ribbon, stroke, star, label }> for arbitrary sector/chain IDs.
 * Accepts an iterable of strings (or task-like objects whose junId is derived via junIdOf).
 * @param {Iterable<any> | null} [junIds]
 */
export function buildStarJunColorMap(junIds = []) {
  const map = new Map();
  if (!junIds || typeof junIds[Symbol.iterator] !== "function") return map;

  const len = SECTOR_STELLARIS_PALETTES.length;
  let idx = 0;
  for (const item of junIds) {
    if (item == null) continue;
    const jid = typeof item === "string" ? item : typeof item === "object" ? junIdOf(item) : String(item);
    if (!jid || map.has(jid)) continue;

    const base = SECTOR_STELLARIS_PALETTES[idx % len];
    const cycle = Math.floor(idx / len);
    if (cycle === 0) {
      map.set(jid, { ...base });
    } else {
      const baseRgb = parseHexColor(base.ribbon);
      const baseHsl = baseRgb ? rgbToHsl(baseRgb.r, baseRgb.g, baseRgb.b) : { h: 215, s: 0.85, l: 0.56 };
      map.set(jid, buildSectorPaletteFromHue(baseHsl.h + cycle * 19, baseHsl.s));
    }
    idx++;
  }
  return map;
}

// =========================================================================
// 3. Deep Space Background Themes & Pre-Rendered Canvas Engine
// =========================================================================
export const STAR_SPACE_THEMES = Object.freeze({
  deep: Object.freeze({
    bgVoid: "#03060c",
    dustCore: "rgba(255,240,210,0.22)",
    dustMid: "rgba(190,170,200,0.07)",
    vignetteInner: "rgba(0,0,0,0)",
    vignetteOuter: "rgba(0,0,0,0.55)",
    dustAlpha: 0.92,
  }),
});

export const DEFAULT_DUST_BOUNDS = Object.freeze({ x: -1600, y: -1100, w: 3200, h: 2200 });

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pre-render offscreen deep-space background layers (world-anchored spiral galaxy dust + 2 tiled parallax starfields).
 * Safe in Node/headless environments: returns null if canvas/2D context is unavailable.
 * @param {Record<string, any>} [options]
 */
export function buildSpaceLayers(options = {}) {
  const createCanvas =
    typeof options?.createCanvas === "function"
      ? options.createCanvas
      : typeof document !== "undefined" && typeof document.createElement === "function"
        ? () => document.createElement("canvas")
        : null;
  if (!createCanvas) return null;

  const themePreset = STAR_SPACE_THEMES.deep;
  const seed = Number.isFinite(options?.seed) ? options.seed : 4711;
  const dustBounds = {
    x: Number.isFinite(options?.dustBounds?.x) ? options.dustBounds.x : DEFAULT_DUST_BOUNDS.x,
    y: Number.isFinite(options?.dustBounds?.y) ? options.dustBounds.y : DEFAULT_DUST_BOUNDS.y,
    w: Number.isFinite(options?.dustBounds?.w) && options.dustBounds.w > 0 ? options.dustBounds.w : DEFAULT_DUST_BOUNDS.w,
    h: Number.isFinite(options?.dustBounds?.h) && options.dustBounds.h > 0 ? options.dustBounds.h : DEFAULT_DUST_BOUNDS.h,
  };

  const makeLayer = (w, h, paintFn) => {
    const c = createCanvas(w, h);
    if (!c) return null;
    c.width = w;
    c.height = h;
    const g = typeof c.getContext === "function" ? c.getContext("2d") : null;
    if (!g) return null;
    paintFn(g, w, h);
    return c;
  };

  const rnd = mulberry32(seed);
  const TWO_PI = Math.PI * 2;

  const farCanvas = makeLayer(1000, 640, (g, w, h) => {
    // Bind fillStyle once instead of 520 CSS color parses
    g.fillStyle = "#cfe0ff";
    for (let i = 0; i < 520; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = rnd() * 0.9 + 0.25;
      g.globalAlpha = 0.2 + rnd() * 0.5;
      g.beginPath();
      g.arc(x, y, r, 0, TWO_PI);
      g.fill();
    }
  });
  if (!farCanvas) return null;

  const nearCanvas = makeLayer(1200, 760, (g, w, h) => {
    const cols = ["#ffffff", "#bcd8ff", "#ffe9c4", "#ffc9b8", "#d9c8ff"];
    // Bucket stars by color so fillStyle is parsed 5 times instead of 260 (exact same RNG stream & geometry)
    const buckets = cols.map(() => []);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * w;
      const y = rnd() * h;
      const r = rnd() * 1.3 + 0.5;
      const colIdx = (rnd() * cols.length) | 0;
      const alpha = 0.35 + rnd() * 0.55;
      buckets[colIdx].push(x, y, r, alpha);
    }
    for (let c = 0; c < cols.length; c++) {
      const list = buckets[c];
      if (!list.length) continue;
      g.fillStyle = cols[c];
      for (let i = 0; i < list.length; i += 4) {
        const x = list[i];
        const y = list[i + 1];
        const r = list[i + 2];
        g.globalAlpha = list[i + 3];
        g.beginPath();
        g.arc(x, y, r, 0, TWO_PI);
        g.fill();
        if (r > 1.35) {
          g.globalAlpha = 0.16;
          g.fillRect(x - 4, y - 0.4, 8, 0.8);
          g.fillRect(x - 0.4, y - 4, 0.8, 8);
        }
      }
    }
  });

  const dustW = Math.max(256, Math.round(dustBounds.w / 2));
  const dustH = Math.max(256, Math.round(dustBounds.h / 2));
  const dustLayer = makeLayer(dustW, dustH, (g) => {
    g.scale(dustW / dustBounds.w, dustH / dustBounds.h);
    g.translate(-dustBounds.x, -dustBounds.y);

    // Nebula clouds
    const blobs = [
      [-900, -420, 620, "58,110,210"],
      [700, -520, 700, "120,80,200"],
      [980, 420, 640, "30,150,170"],
      [-780, 520, 680, "190,80,150"],
      [80, 60, 900, "40,80,150"],
      [-260, -120, 520, "80,160,200"],
      [380, 200, 560, "150,110,220"],
    ];
    for (const [x, y, r, rgb] of blobs) {
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, `rgba(${rgb},0.20)`);
      grd.addColorStop(0.55, `rgba(${rgb},0.07)`);
      grd.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = grd;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // 3-arm spiral galaxy dust lane (11,000 particles) — split into 2 typed-array buckets
    // so g.fillStyle is parsed 2 times total instead of 11,000 times during group switch!
    const dustCount = Number.isFinite(options?.dustCount) ? Math.max(0, Math.floor(options.dustCount)) : 11000;
    const goldCap = Math.ceil(dustCount / 5);
    const blueCap = dustCount - goldCap + 1;
    const blueBuf = new Float32Array(blueCap * 3);
    const goldBuf = new Float32Array(goldCap * 3);
    let bOff = 0;
    let gOff = 0;
    for (let i = 0; i < dustCount; i++) {
      const u = rnd();
      const arm = i % 3;
      const ang = arm * 2.094 + u * 3.6 + (rnd() + rnd() + rnd() - 1.5) * (0.55 + 0.4 * u);
      const rad = 60 + u * 1350 + (rnd() - 0.5) * 60;
      const px = Math.cos(ang) * rad;
      const py = Math.sin(ang) * rad * 0.62;
      const pw = rnd() * 2.2 + 0.5;
      if (i % 5) {
        blueBuf[bOff] = px;
        blueBuf[bOff + 1] = py;
        blueBuf[bOff + 2] = pw;
        bOff += 3;
      } else {
        goldBuf[gOff] = px;
        goldBuf[gOff + 1] = py;
        goldBuf[gOff + 2] = pw;
        gOff += 3;
      }
    }
    if (bOff > 0) {
      g.fillStyle = "rgba(165,195,235,0.16)";
      for (let i = 0; i < bOff; i += 3) g.fillRect(blueBuf[i], blueBuf[i + 1], blueBuf[i + 2], 1.2);
    }
    if (gOff > 0) {
      g.fillStyle = "rgba(240,215,180,0.26)";
      for (let i = 0; i < gOff; i += 3) g.fillRect(goldBuf[i], goldBuf[i + 1], goldBuf[i + 2], 1.2);
    }

    // Galactic core halo
    const core = g.createRadialGradient(0, 0, 0, 0, 0, 520);
    core.addColorStop(0, themePreset.dustCore || "rgba(255,240,210,0.22)");
    core.addColorStop(0.4, themePreset.dustMid || "rgba(190,170,200,0.07)");
    core.addColorStop(1, "rgba(120,120,160,0)");
    g.fillStyle = core;
    g.fillRect(-520, -520, 1040, 1040);
  });

  if (!nearCanvas || !dustLayer) {
    disposeSpaceLayers({ dustLayer, starLayers: [{ f: 0.16, img: farCanvas }, { f: 0.4, img: nearCanvas }] });
    return null;
  }

  return {
    starLayers: [
      { f: 0.16, img: farCanvas },
      { f: 0.4, img: nearCanvas },
    ],
    dustLayer,
    dustBounds,
    theme: themePreset,
  };
}

/**
 * Paint deep-space void, world-anchored spiral dust, tiled parallax stars, and radial vignette.
 * Never mutates or reads document.documentElement; DPR is capped at <= 1.5.
 * @param {any} canvas
 * @param {{ x?: number, y?: number, scale?: number } | null} [cam]
 * @param {any} [layers]
 * @param {Record<string, any>} [options]
 */
export function paintSpace(canvas, cam = { x: 0, y: 0, scale: 1 }, layers = null, options = {}) {
  if (!canvas || !layers) return false;
  const width = Number.isFinite(options?.width) ? options.width : canvas.clientWidth || 0;
  const height = Number.isFinite(options?.height) ? options.height : canvas.clientHeight || 0;
  if (width <= 0 || height <= 0) return false;

  let ctx = layers._ctxCache && layers._ctxCache.canvas === canvas ? layers._ctxCache.ctx : null;
  if (!ctx) {
    ctx =
      typeof canvas.getContext === "function"
        ? canvas.getContext("2d", { alpha: false }) || canvas.getContext("2d")
        : null;
    if (!ctx) return false;
    layers._ctxCache = { canvas, ctx };
  }

  const rawDpr = Number.isFinite(options?.dpr)
    ? options.dpr
    : typeof window !== "undefined" && Number.isFinite(window.devicePixelRatio)
      ? window.devicePixelRatio
      : 1;
  const dpr = Math.min(Math.max(rawDpr, 1), 1.5);
  const pw = Math.round(width * dpr);
  const ph = Math.round(height * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }

  const cx = Number.isFinite(cam?.x) ? cam.x : 0;
  const cy = Number.isFinite(cam?.y) ? cam.y : 0;
  const scale = Number.isFinite(cam?.scale) && cam.scale > 0 ? cam.scale : 1;

  const themePreset = STAR_SPACE_THEMES.deep;
  const bgVoid = (typeof options?.bgVoid === "string" && options.bgVoid.trim()) || themePreset.bgVoid || "#03060c";

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = bgVoid;
  ctx.fillRect(0, 0, width, height);

  // World-anchored spiral dust clipped to the visible world-to-source intersection rect
  if (layers.dustLayer && layers.dustBounds && layers.dustLayer.width > 0 && layers.dustLayer.height > 0) {
    const b = layers.dustBounds;
    if (b.w > 0 && b.h > 0) {
      const visMinX = -cx / scale;
      const visMaxX = (width - cx) / scale;
      const visMinY = -cy / scale;
      const visMaxY = (height - cy) / scale;
      const ix0 = Math.max(b.x, visMinX);
      const ix1 = Math.min(b.x + b.w, visMaxX);
      const iy0 = Math.max(b.y, visMinY);
      const iy1 = Math.min(b.y + b.h, visMaxY);

      if (ix1 > ix0 && iy1 > iy0) {
        const dustW = layers.dustLayer.width;
        const dustH = layers.dustLayer.height;
        const scaleX = dustW / b.w;
        const scaleY = dustH / b.h;
        const sx = Math.max(0, (ix0 - b.x) * scaleX);
        const sy = Math.max(0, (iy0 - b.y) * scaleY);
        const sw = Math.min(dustW - sx, (ix1 - ix0) * scaleX);
        const sh = Math.min(dustH - sy, (iy1 - iy0) * scaleY);

        if (sw > 0 && sh > 0) {
          const dx = cx + ix0 * scale;
          const dy = cy + iy0 * scale;
          const dw = (ix1 - ix0) * scale;
          const dh = (iy1 - iy0) * scale;
          ctx.globalAlpha = Number.isFinite(options?.dustAlpha) ? options.dustAlpha : (themePreset.dustAlpha ?? 0.92);
          ctx.drawImage(layers.dustLayer, sx, sy, sw, sh, dx, dy, dw, dh);
        }
      }
    }
  }

  // Tiled parallax starfields
  ctx.globalAlpha = 1;
  for (const L of layers.starLayers || []) {
    if (!L?.img || L.img.width <= 0 || L.img.height <= 0) continue;
    const parallax = Number.isFinite(L.f) ? L.f : 0.2;
    const s = Math.max(0.25, 1 + (scale - 1) * parallax * 0.55);
    const LW = L.img.width * s;
    const LH = L.img.height * s;
    if (LW <= 1 || LH <= 1) continue;
    const ox = width / 2 + (cx - width / 2) * parallax - LW / 2;
    const oy = height / 2 + (cy - height / 2) * parallax - LH / 2;
    let sx = ((ox % LW) + LW) % LW - LW;
    let sy = ((oy % LH) + LH) % LH - LH;
    if (sx <= -LW + 0.01) sx += LW;
    if (sy <= -LH + 0.01) sy += LH;
    for (let x = sx; x < width; x += LW) {
      for (let y = sy; y < height; y += LH) {
        ctx.drawImage(L.img, x, y, LW, LH);
      }
    }
  }

  // Subtle edge vignette (cached CanvasGradient per context/size/stops to avoid per-frame allocations)
  const vigInner = options?.vignetteInner ?? themePreset.vignetteInner ?? "rgba(0,0,0,0)";
  const vigOuter = options?.vignetteOuter ?? themePreset.vignetteOuter ?? "rgba(0,0,0,0.55)";
  let vigCache = layers._vigCache;
  if (
    !vigCache ||
    vigCache.ctx !== ctx ||
    vigCache.width !== width ||
    vigCache.height !== height ||
    vigCache.dpr !== dpr ||
    vigCache.vigInner !== vigInner ||
    vigCache.vigOuter !== vigOuter
  ) {
    const r0 = Math.min(width, height) * 0.35;
    const r1 = Math.max(r0 + 1, Math.max(width, height) * 0.78);
    const gradient = ctx.createRadialGradient(width / 2, height / 2, r0, width / 2, height / 2, r1);
    gradient.addColorStop(0, vigInner);
    gradient.addColorStop(1, vigOuter);
    vigCache = { ctx, width, height, dpr, vigInner, vigOuter, gradient };
    layers._vigCache = vigCache;
  }
  ctx.fillStyle = vigCache.gradient;
  ctx.fillRect(0, 0, width, height);
  return true;
}

/**
 * Release offscreen canvas memory cleanly on unmount.
 * @param {any} [layers]
 */
export function disposeSpaceLayers(layers = null) {
  if (!layers || typeof layers !== "object") return;
  layers._vigCache = null;
  layers._ctxCache = null;
  if (layers.dustLayer) {
    layers.dustLayer.width = 0;
    layers.dustLayer.height = 0;
    layers.dustLayer = null;
  }
  if (Array.isArray(layers.starLayers)) {
    for (const layer of layers.starLayers) {
      if (layer?.img) {
        layer.img.width = 0;
        layer.img.height = 0;
        layer.img = null;
      }
    }
    layers.starLayers.length = 0;
  }
}

// =========================================================================
// 4. Geometry Normalization Helpers
// =========================================================================
function normalizeShapes(shapes) {
  const out = [];
  if (!shapes) return out;
  if (shapes instanceof Map) {
    for (const [mapId, shape] of shapes.entries()) {
      if (!shape || typeof shape !== "object") continue;
      out.push({ id: shape.id ?? mapId, shape });
    }
    return out;
  }
  if (typeof shapes[Symbol.iterator] === "function") {
    let idx = 0;
    for (const shape of shapes) {
      if (!shape || typeof shape !== "object") continue;
      const id = shape.id ?? shape.task?.id ?? shape.key ?? `node:${idx}`;
      out.push({ id, shape });
      idx++;
    }
  }
  return out;
}

function shapeCenter(shape, seedOffset = 29, isFog = false) {
  if (!shape || typeof shape !== "object") return null;
  if (Number.isFinite(shape.cx) && Number.isFinite(shape.cy)) {
    return { x: shape.cx, y: shape.cy };
  }
  if (Number.isFinite(shape.x) && Number.isFinite(shape.y)) {
    return { x: shape.x, y: shape.y };
  }
  if (Number.isFinite(shape.q) && Number.isFinite(shape.r)) {
    return jitteredSite(shape.q, shape.r, seedOffset, isFog);
  }
  return null;
}

/**
 * Resolve world coordinates for a Voronoi fog cell (used for hyperlanes and ring1 frontier diamond probes).
 * @param {any} fogShape
 * @param {number} [seedOffset]
 */
export function fogSitePosition(fogShape, seedOffset = 29) {
  if (!fogShape || typeof fogShape !== "object") return null;
  if (Number.isFinite(fogShape.x) && Number.isFinite(fogShape.y)) {
    return { x: fogShape.x, y: fogShape.y };
  }
  if (Number.isFinite(fogShape.cx) && Number.isFinite(fogShape.cy)) {
    return { x: fogShape.cx, y: fogShape.cy };
  }
  if (typeof fogShape.key === "string") {
    const k = fogShape.key;
    const comma = k.indexOf(",");
    if (comma > 0 && comma < k.length - 1 && k.indexOf(",", comma + 1) === -1) {
      const { q, r } = parseCellKey(k);
      if (Number.isInteger(q) && Number.isInteger(r)) {
        return jitteredSite(q, r, seedOffset, true);
      }
    }
  }
  if (typeof fogShape.d === "string") {
    const nums = fogShape.d.match(/-?\d+(?:\.\d+)?/g);
    if (nums && nums.length >= 2) {
      let sx = 0;
      let sy = 0;
      let count = 0;
      for (let i = 0; i + 1 < nums.length; i += 2) {
        sx += Number(nums[i]);
        sy += Number(nums[i + 1]);
        count++;
      }
      if (count > 0) return { x: sx / count, y: sy / count };
    }
  }
  return null;
}

// =========================================================================
// 5. Hyperlanes (Deduplicated Voronoi Adjacency + Distance Fallback)
// =========================================================================
/**
 * Build deduplicated undirected hyperlane segments connecting neighboring star systems
 * and ring1 frontier fog sites using Voronoi neighbor adjacency (with distance fallback when edge metadata is absent).
 * @param {Map<any, any> | Iterable<any> | null} [shapes]
 * @param {Iterable<any> | null} [fogShapes]
 * @param {Record<string, any>} [options]
 */
export function buildHyperlanes(shapes = [], fogShapes = [], options = {}) {
  const entries = normalizeShapes(shapes);
  if (!entries.length) return [];

  const seedOffset = Number.isFinite(options?.seedOffset) ? options.seedOffset : 29;
  const includeFog = options?.includeFog !== false;
  const maxFallbackDist =
    Number.isFinite(options?.maxFallbackDist) && options.maxFallbackDist > 0
      ? options.maxFallbackDist
      : SPACING * 1.45;

  const occupiedByKey = new Map();
  const occupiedList = [];

  for (const { id, shape } of entries) {
    const pos = shapeCenter(shape, seedOffset, false);
    if (!pos) continue;
    const key =
      shape.key != null
        ? String(shape.key)
        : Number.isFinite(shape.q) && Number.isFinite(shape.r)
          ? `${shape.q},${shape.r}`
          : String(id);
    if (occupiedByKey.has(key)) continue;
    const rec = {
      id: String(id),
      key,
      x: pos.x,
      y: pos.y,
      provinceId: shape.provinceId || "",
      shape,
      hasVoronoiNeighbors: false,
    };
    occupiedByKey.set(key, rec);
    occupiedList.push(rec);
  }

  if (!occupiedList.length) return [];

  const fogByKey = new Map();
  const fogList = [];
  if (includeFog && fogShapes && typeof fogShapes[Symbol.iterator] === "function") {
    for (const f of fogShapes) {
      if (!f || f.fade) continue; // Only ring1 frontier fog gets hyperlane probes
      const pos = fogSitePosition(f, seedOffset);
      if (!pos) continue;
      const key = f.key != null ? String(f.key) : `fog:${pos.x.toFixed(1)},${pos.y.toFixed(1)}`;
      if (occupiedByKey.has(key) || fogByKey.has(key)) continue;
      const rec = { id: key, key, x: pos.x, y: pos.y, provinceId: "" };
      fogByKey.set(key, rec);
      fogList.push(rec);
    }
  }

  const seen = new Set();
  const lanes = [];
  const connectedOccupied = new Set();

  const addLane = (a, b, fog) => {
    if (!a || !b || a.key === b.key) return;
    const first = a.key < b.key ? a : b;
    const second = a.key < b.key ? b : a;
    const id = `${first.key}|${second.key}`;
    if (seen.has(id)) return;
    seen.add(id);

    const provId = fog
      ? a.provinceId || b.provinceId || ""
      : first.provinceId && first.provinceId === second.provinceId
        ? first.provinceId
        : "";

    if (!fog) {
      connectedOccupied.add(first.key);
      connectedOccupied.add(second.key);
    }

    lanes.push({
      id,
      x1: first.x,
      y1: first.y,
      x2: second.x,
      y2: second.y,
      fog: Boolean(fog),
      fromKey: first.key,
      toKey: second.key,
      fromId: first.id,
      toId: second.id,
      provId,
      interEmpire: !fog && Boolean(first.provinceId && second.provinceId && first.provinceId !== second.provinceId),
    });
  };

  // Primary pass: exact Voronoi edge adjacency (supports edge.neighborKey, edge.neighbor, edge.pA.neighbor, or poly[].neighbor)
  for (let i = 0; i < occupiedList.length; i++) {
    const me = occupiedList[i];
    const edges = me.shape.edges;
    const poly = me.shape.poly;
    let foundAny = false;
    const visitNb = (nbRaw) => {
      if (nbRaw == null || nbRaw === "") return;
      foundAny = true;
      const nbKey = String(nbRaw);
      if (nbKey === me.key) return;
      const nbOcc = occupiedByKey.get(nbKey);
      if (nbOcc) {
        addLane(me, nbOcc, false);
      } else if (includeFog) {
        const nbFog = fogByKey.get(nbKey);
        if (nbFog) addLane(me, nbFog, true);
      }
    };
    if (Array.isArray(edges) && edges.length) {
      for (let ei = 0; ei < edges.length; ei++) {
        const edge = edges[ei];
        visitNb(edge?.neighborKey ?? edge?.neighbor ?? edge?.pA?.neighbor);
      }
    } else if (Array.isArray(poly) && poly.length) {
      for (let pi = 0; pi < poly.length; pi++) {
        visitNb(poly[pi]?.neighbor);
      }
    }
    if (foundAny) me.hasVoronoiNeighbors = true;
  }

  // Distance fallback: only for nodes that lack Voronoi neighbor metadata
  const maxDistSq = maxFallbackDist * maxFallbackDist;
  for (let i = 0; i < occupiedList.length; i++) {
    const me = occupiedList[i];
    if (me.hasVoronoiNeighbors) continue;

    let nearest = null;
    let nearestD2 = Infinity;
    let addedOcc = false;

    for (let j = 0; j < occupiedList.length; j++) {
      if (i === j) continue;
      const other = occupiedList[j];
      const d2 = (other.x - me.x) ** 2 + (other.y - me.y) ** 2;
      if (d2 < nearestD2) {
        nearestD2 = d2;
        nearest = other;
      }
      if (d2 <= maxDistSq) {
        addLane(me, other, false);
        addedOcc = true;
      }
    }

    if (!addedOcc && !connectedOccupied.has(me.key) && nearest && nearestD2 <= (maxFallbackDist * 2.5) ** 2) {
      addLane(me, nearest, false);
    }

    if (includeFog && fogList.length) {
      for (const f of fogList) {
        const d2 = (f.x - me.x) ** 2 + (f.y - me.y) ** 2;
        if (d2 <= maxDistSq) addLane(me, f, true);
      }
    }
  }

  return lanes;
}

// =========================================================================
// 6. Directed Quadratic Bézier Star Routes & Cross-Bot Wormholes
// =========================================================================
function buildQuadraticGeometry(fromPos, toPos, kind) {
  const dx = toPos.x - fromPos.x;
  const dy = toPos.y - fromPos.y;
  const rawDist = Math.hypot(dx, dy);
  const dist = rawDist > 1e-3 ? rawDist : 1;
  const ux = rawDist > 1e-3 ? dx / dist : 1;
  const uy = rawDist > 1e-3 ? dy / dist : 0;

  const startPad = Math.min(15, rawDist * 0.25);
  const endPad = Math.min(19, rawDist * 0.28);
  const x1 = fromPos.x + ux * startPad;
  const y1 = fromPos.y + uy * startPad;
  const x2 = toPos.x - ux * endPad;
  const y2 = toPos.y - uy * endPad;

  const midX = (x1 + x2) * 0.5;
  const midY = (y1 + y2) * 0.5;
  const nx = -uy;
  const ny = ux;
  const curve = kind === "retry" ? 26 : kind === "relay" ? -24 : 16;
  const cpx = midX + nx * curve;
  const cpy = midY + ny * curve;

  const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} Q ${cpx.toFixed(1)} ${cpy.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  // Exact quadratic Bézier midpoint at t = 0.5
  const mx = 0.25 * x1 + 0.5 * cpx + 0.25 * x2;
  const my = 0.25 * y1 + 0.5 * cpy + 0.25 * y2;

  return { d, x1, y1, x2, y2, mx, my, cpx, cpy, cp: { x: cpx, y: cpy } };
}

/**
 * Build directed quadratic Bézier routes for intra-empire task chains (parentId -> task)
 * and cross-bot delegation wormholes (requester bot capital -> delegated task).
 * Supports passing tasks via options.tasks, options.occupied, or attached directly on shapes.
 * @param {Map<any, any> | Iterable<any> | null} [shapes]
 * @param {Iterable<any> | null} [provinces]
 * @param {Record<string, any>} [options]
 */
export function buildStarRoutes(shapes = [], provinces = [], options = {}) {
  const entries = normalizeShapes(shapes);
  if (!entries.length) return [];

  const seedOffset = Number.isFinite(options?.seedOffset) ? options.seedOffset : 29;
  const relayLabel = typeof options?.relayLabel === "string" && options.relayLabel ? options.relayLabel : "跨星域委派";

  const shapeById = new Map();
  const posById = new Map();
  const capitalIdByProv = new Map();
  const fallbackStarByProv = new Map();

  for (const { id, shape } of entries) {
    const sid = String(id);
    const pos = shapeCenter(shape, seedOffset, false);
    if (!pos) continue;
    shapeById.set(sid, shape);
    posById.set(sid, pos);

    const pid = shape.provinceId || shape.task?.provinceId || "";
    if (pid) {
      if (shape.kind === "capital" || sid === capitalNodeId(pid)) {
        capitalIdByProv.set(pid, sid);
      } else if (!fallbackStarByProv.has(pid)) {
        fallbackStarByProv.set(pid, sid);
      }
    }
  }

  for (const prov of provinces || []) {
    if (!prov?.id) continue;
    const cid = capitalNodeId(prov.id);
    if (shapeById.has(cid)) capitalIdByProv.set(prov.id, cid);
  }

  // Collect tasks from options.tasks, options.occupied, or inline on shapes (deduplicated by id).
  const taskById = new Map();
  const registerTask = (task, fallbackProvId = "") => {
    if (!task || !task.id) return;
    const tid = String(task.id);
    if (taskById.has(tid)) return;
    taskById.set(tid, {
      ...task,
      id: tid,
      provinceId: task.provinceId || fallbackProvId || shapeById.get(tid)?.provinceId || "",
    });
  };

  if (options?.tasks && typeof options.tasks[Symbol.iterator] === "function") {
    for (const t of options.tasks) registerTask(t);
  }
  if (options?.occupied && typeof options.occupied[Symbol.iterator] === "function") {
    for (const item of options.occupied) {
      const node = Array.isArray(item) ? item[1] : item;
      if (node?.kind === "task" && node.task) registerTask(node.task, node.provinceId);
    }
  }
  for (const { id, shape } of entries) {
    if (shape.kind === "capital") continue;
    if (shape.task && typeof shape.task === "object") {
      registerTask(shape.task, shape.provinceId);
    } else if (
      shape.parentId != null ||
      shape.requester != null ||
      shape.edgeKind != null ||
      shape.status != null ||
      shape.chainId != null
    ) {
      registerTask({ ...shape, id }, shape.provinceId);
    }
  }

  const routes = [];
  const seenRoutes = new Set();
  const seenRelays = new Set();

  // 1. Intra-empire task-chain routes (parentId -> task.id)
  for (const task of taskById.values()) {
    if (!task.parentId || String(task.parentId) === task.id) continue;
    const fromId = String(task.parentId);
    const toId = task.id;
    const fromPos = posById.get(fromId);
    const toPos = posById.get(toId);
    if (!fromPos || !toPos) continue;

    const rk = `${fromId}->${toId}`;
    if (seenRoutes.has(rk)) continue;
    seenRoutes.add(rk);

    const kind = task.edgeKind || "follow_up";
    const st = task.mapState || mapStateOf(task.status);
    const active = st === "marching" || st === "beacon";
    const parentTask = taskById.get(fromId);
    const chainId = task.chainId || parentTask?.chainId || "";
    const junId = junIdOf(task);
    const geom = buildQuadraticGeometry(fromPos, toPos, kind);

    routes.push({
      id: `route:${rk}`,
      fromId,
      toId,
      provinceId: task.provinceId || shapeById.get(toId)?.provinceId || "",
      fromProvinceId: parentTask?.provinceId || shapeById.get(fromId)?.provinceId || "",
      chainId,
      junId,
      kind,
      isRelay: false,
      active,
      label: mapEdgeLabel(kind, { task, parentTask }),
      taskIds: [toId, fromId],
      ...geom,
    });
  }

  // 2. Cross-bot delegation wormholes (requester employee capital -> delegated task)
  const addRelay = (fromId, toId, label = relayLabel) => {
    if (!fromId || !toId || fromId === toId) return;
    const fromPos = posById.get(fromId);
    const toPos = posById.get(toId);
    if (!fromPos || !toPos) return;
    const rk = `${fromId}->${toId}`;
    if (seenRelays.has(rk)) return;
    seenRelays.add(rk);

    const targetTask = taskById.get(toId);
    const toShape = shapeById.get(toId);
    const fromShape = shapeById.get(fromId);
    const geom = buildQuadraticGeometry(fromPos, toPos, "relay");

    routes.push({
      id: `relay:${rk}`,
      fromId,
      toId,
      provinceId: targetTask?.provinceId || toShape?.provinceId || "",
      fromProvinceId: fromShape?.provinceId || "",
      chainId: "",
      junId: targetTask ? junIdOf(targetTask) : toShape?.junId || "",
      kind: "relay",
      isRelay: true,
      active: true,
      label: label || relayLabel,
      taskIds: targetTask ? [toId] : [],
      ...geom,
    });
  };

  for (const task of taskById.values()) {
    const toShape = shapeById.get(task.id);
    if (!toShape) continue;
    const targetProvId = task.provinceId || toShape.provinceId || "";
    const req = task.requester;
    if (req?.kind === "employee" && req.id && req.id !== targetProvId) {
      const fromId = capitalIdByProv.get(req.id) || fallbackStarByProv.get(req.id) || capitalNodeId(req.id);
      if (posById.has(fromId)) {
        addRelay(fromId, task.id, relayLabel);
      }
    }
  }

  // Optional explicit relays (e.g. layout.relays) merged without duplicates
  if (Array.isArray(options?.relays)) {
    for (const rel of options.relays) {
      if (!rel?.fromId || !rel?.toId) continue;
      addRelay(String(rel.fromId), String(rel.toId), rel.label || relayLabel);
    }
  }

  return routes;
}

// =========================================================================
// 7. Fit-Camera Calculation (Container-Relative, No Prototype Bars Assumed)
// =========================================================================
/**
 * Compute { x, y, scale } fitting all occupied Voronoi cell vertices (or star centroids)
 * inside the viewport with optional safe insets. Handles empty shapes and 0 viewports cleanly.
 * @param {Map<any, any> | Iterable<any> | null} [shapes]
 * @param {number} [viewportWidth]
 * @param {number} [viewportHeight]
 * @param {Record<string, any>} [insets]
 */
export function computeStarFitCamera(shapes = [], viewportWidth = 0, viewportHeight = 0, insets = {}) {
  const vw = Number(viewportWidth);
  const vh = Number(viewportHeight);
  if (!Number.isFinite(vw) || !Number.isFinite(vh) || vw <= 0 || vh <= 0) {
    return { x: 0, y: 0, scale: 1 };
  }

  const entries = normalizeShapes(shapes);
  if (!entries.length) {
    return { x: vw / 2, y: vh / 2, scale: 1 };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let hasPolygonPts = false;

  const includePt = (px, py) => {
    if (!Number.isFinite(px) || !Number.isFinite(py)) return;
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  };

  for (let i = 0; i < entries.length; i++) {
    const shape = entries[i].shape;
    const bb = shape.bbox || shape._bbox;
    if (
      bb &&
      Number.isFinite(bb.minX) &&
      Number.isFinite(bb.maxX) &&
      Number.isFinite(bb.minY) &&
      Number.isFinite(bb.maxY)
    ) {
      hasPolygonPts = true;
      if (bb.minX < minX) minX = bb.minX;
      if (bb.maxX > maxX) maxX = bb.maxX;
      if (bb.minY < minY) minY = bb.minY;
      if (bb.maxY > maxY) maxY = bb.maxY;
      continue;
    }
    const pts =
      Array.isArray(shape.allPts) && shape.allPts.length
        ? shape.allPts
        : Array.isArray(shape.poly) && shape.poly.length
          ? shape.poly
          : null;
    if (pts) {
      hasPolygonPts = true;
      for (let k = 0; k < pts.length; k++) includePt(pts[k]?.x, pts[k]?.y);
    } else {
      const c = shapeCenter(shape);
      if (c) includePt(c.x, c.y);
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX) || !Number.isFinite(minY) || !Number.isFinite(maxY)) {
    return { x: vw / 2, y: vh / 2, scale: 1 };
  }

  const padX = hasPolygonPts ? 36 : SPACING * 0.6;
  const padTop = hasPolygonPts ? 62 : SPACING * 0.6;
  const padBottom = hasPolygonPts ? 56 : SPACING * 0.6;
  minX -= padX;
  maxX += padX;
  minY -= padTop;
  maxY += padBottom;

  const rawTop = Number.isFinite(insets?.top) ? Math.max(0, insets.top) : 56;
  const rawRight = Number.isFinite(insets?.right) ? Math.max(0, insets.right) : 48;
  const rawBottom = Number.isFinite(insets?.bottom) ? Math.max(0, insets.bottom) : 48;
  const rawLeft = Number.isFinite(insets?.left) ? Math.max(0, insets.left) : 48;

  const effLeft = Math.min(rawLeft, vw * 0.4);
  const effRight = Math.min(rawRight, vw * 0.4);
  const effTop = Math.min(rawTop, vh * 0.4);
  const effBottom = Math.min(rawBottom, vh * 0.4);

  const availW = Math.max(80, vw - effLeft - effRight);
  const availH = Math.max(80, vh - effTop - effBottom);

  const worldW = Math.max(120, maxX - minX);
  const worldH = Math.max(120, maxY - minY);

  const minScale = Number.isFinite(insets?.minScale) && insets.minScale > 0 ? insets.minScale : 0.42;
  const maxScale = Number.isFinite(insets?.maxScale) && insets.maxScale >= minScale ? insets.maxScale : 1.08;
  const scale = Math.min(maxScale, Math.max(minScale, Math.min(availW / worldW, availH / worldH)));

  const x = effLeft + availW / 2 - ((minX + maxX) / 2) * scale;
  const y = effTop + availH / 2 - ((minY + maxY) / 2) * scale;

  return { x, y, scale };
}

/**
 * Compute { x, y, scale } framing a multi-task sector block at a zoom level guaranteed
 * to enter detail/micro view (`>= DETAIL_ZOOM_ENTER`), revealing all stars, labels, and routes cleanly.
 * @param {any} area
 * @param {number} [viewportWidth]
 * @param {number} [viewportHeight]
 * @param {Record<string, any>} [insets]
 */
export function computeStarSectorZoomCamera(area, viewportWidth = 0, viewportHeight = 0, insets = {}) {
  const vw = Number(viewportWidth);
  const vh = Number(viewportHeight);
  const minDetailScale = Math.max(
    DETAIL_ZOOM_ENTER + 0.12,
    Number.isFinite(insets?.minScale) && insets.minScale > 0 ? insets.minScale : DETAIL_ZOOM_ENTER + 0.12,
  );
  const maxDetailScale = Math.max(
    minDetailScale,
    Number.isFinite(insets?.maxScale) && insets.maxScale > 0 ? insets.maxScale : 1.85,
  );
  if (!Number.isFinite(vw) || !Number.isFinite(vh) || vw <= 0 || vh <= 0) {
    return { x: 0, y: 0, scale: minDetailScale };
  }
  if (!area || typeof area !== "object") {
    return { x: vw / 2, y: vh / 2, scale: minDetailScale };
  }

  const b = area.bounds;
  const hasBounds =
    b &&
    Number.isFinite(b.minX) &&
    Number.isFinite(b.maxX) &&
    Number.isFinite(b.minY) &&
    Number.isFinite(b.maxY);

  const fallbackCx = Number.isFinite(area.cx) ? area.cx : 0;
  const fallbackCy = Number.isFinite(area.cy) ? area.cy : 0;
  const padX = Number.isFinite(insets?.padX) ? insets.padX : 68;
  const padTop = Number.isFinite(insets?.padTop) ? insets.padTop : 54;
  const padBottom = Number.isFinite(insets?.padBottom) ? insets.padBottom : 78;

  const minX = (hasBounds ? b.minX : fallbackCx - 90) - padX;
  const maxX = (hasBounds ? b.maxX : fallbackCx + 90) + padX;
  const minY = (hasBounds ? b.minY : fallbackCy - 70) - padTop;
  const maxY = (hasBounds ? b.maxY : fallbackCy + 70) + padBottom;

  const rawTop = Number.isFinite(insets?.top) ? Math.max(0, insets.top) : 64;
  const rawRight = Number.isFinite(insets?.right) ? Math.max(0, insets.right) : 64;
  const rawBottom = Number.isFinite(insets?.bottom) ? Math.max(0, insets.bottom) : 68;
  const rawLeft = Number.isFinite(insets?.left) ? Math.max(0, insets.left) : 48;

  const effLeft = Math.min(rawLeft, vw * 0.35);
  const effRight = Math.min(rawRight, vw * 0.35);
  const effTop = Math.min(rawTop, vh * 0.35);
  const effBottom = Math.min(rawBottom, vh * 0.35);

  const availW = Math.max(120, vw - effLeft - effRight);
  const availH = Math.max(120, vh - effTop - effBottom);

  const worldW = Math.max(140, maxX - minX);
  const worldH = Math.max(140, maxY - minY);

  const fitScale = Math.min(availW / worldW, availH / worldH);
  const scale = Math.min(maxDetailScale, Math.max(minDetailScale, fitScale));

  const centerX = (minX + maxX) * 0.5;
  const centerY = (minY + maxY) * 0.5;
  const x = effLeft + availW / 2 - centerX * scale;
  const y = effTop + availH / 2 - centerY * scale;

  return { x, y, scale };
}

// =========================================================================
// 8. Rich Background Constellation & Named Bright Star Catalog (Per-Group Varied Sky)
// =========================================================================

/**
 * 26 authentic Western constellations & Chinese traditional asterisms (三垣/北斗/南斗/四象二十八宿).
 * Star coordinates live in normalized [-1, 1] space so each group can scale, tilt, and arrange a unique sky.
 */
export const STAR_CONSTELLATIONS = Object.freeze([
  // ── Classic Western Constellations (18) ─────────────────────────────────
  Object.freeze({
    id: "orion",
    name: "猎户座",
    latin: "ORION",
    category: "western",
    stars: [
      { x: -0.58, y: -0.82, name: "参宿四", primary: true, mag: 0.5, spectral: "M" },
      { x: 0.52, y: -0.72, name: "参宿五", primary: false, mag: 1.6, spectral: "O" },
      { x: -0.22, y: -0.04, name: "参宿三", primary: false, mag: 2.2, spectral: "O" },
      { x: 0.0, y: 0.02, name: "参宿二", primary: false, mag: 1.7, spectral: "O" },
      { x: 0.22, y: 0.08, name: "参宿一", primary: false, mag: 1.8, spectral: "O" },
      { x: -0.46, y: 0.84, name: "参宿六", primary: false, mag: 2.1, spectral: "O" },
      { x: 0.6, y: 0.78, name: "参宿七", primary: true, mag: 0.1, spectral: "O" },
    ],
    lines: [[0, 1], [0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6], [5, 6]],
  }),
  Object.freeze({
    id: "cassiopeia",
    name: "仙后座",
    latin: "CASSIOPEIA",
    category: "western",
    stars: [
      { x: -0.92, y: -0.26, name: "王良一", primary: false, mag: 2.3, spectral: "A" },
      { x: -0.44, y: 0.42, name: "王良四", primary: true, mag: 2.2, spectral: "K" },
      { x: 0.02, y: -0.14, name: "策星", primary: false, mag: 2.4, spectral: "O" },
      { x: 0.48, y: 0.46, name: "阁道三", primary: false, mag: 2.7, spectral: "A" },
      { x: 0.94, y: -0.32, name: "阁道二", primary: false, mag: 3.4, spectral: "O" },
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4]],
  }),
  Object.freeze({
    id: "cygnus",
    name: "天鹅座",
    latin: "CYGNUS",
    category: "western",
    stars: [
      { x: 0.02, y: -0.92, name: "天津四", primary: true, mag: 1.2, spectral: "A" },
      { x: 0.0, y: -0.12, name: "天津一", primary: false, mag: 2.2, spectral: "G" },
      { x: -0.82, y: -0.18, name: "天津九", primary: false, mag: 2.5, spectral: "K" },
      { x: 0.82, y: -0.04, name: "天津二", primary: false, mag: 2.9, spectral: "O" },
      { x: -0.06, y: 0.92, name: "辇道增七", primary: false, mag: 3.1, spectral: "K" },
    ],
    lines: [[0, 1], [1, 4], [2, 1], [1, 3]],
  }),
  Object.freeze({
    id: "lyra",
    name: "天琴座",
    latin: "LYRA",
    category: "western",
    stars: [
      { x: -0.42, y: -0.78, name: "织女一", primary: true, mag: 0.0, spectral: "A" },
      { x: 0.08, y: -0.48, name: "织女二", primary: false, mag: 4.0, spectral: "A" },
      { x: -0.16, y: 0.02, name: "渐台二", primary: false, mag: 3.5, spectral: "O" },
      { x: 0.46, y: 0.16, name: "渐台三", primary: false, mag: 3.2, spectral: "A" },
      { x: 0.24, y: 0.78, name: "渐台一", primary: false, mag: 4.3, spectral: "A" },
      { x: -0.36, y: 0.62, name: "渐台四", primary: false, mag: 4.5, spectral: "O" },
    ],
    lines: [[0, 1], [0, 2], [1, 2], [2, 3], [3, 4], [4, 5], [5, 2]],
  }),
  Object.freeze({
    id: "aquila",
    name: "天鹰座",
    latin: "AQUILA",
    category: "western",
    stars: [
      { x: -0.12, y: -0.52, name: "河鼓三", primary: false, mag: 2.7, spectral: "K" },
      { x: 0.0, y: -0.22, name: "河鼓二", primary: true, mag: 0.8, spectral: "A" },
      { x: 0.14, y: 0.08, name: "河鼓一", primary: false, mag: 3.7, spectral: "G" },
      { x: -0.78, y: 0.14, name: "右旗三", primary: false, mag: 3.4, spectral: "A" },
      { x: 0.76, y: -0.1, name: "天弁七", primary: false, mag: 3.0, spectral: "A" },
      { x: -0.06, y: 0.86, name: "天弁九", primary: false, mag: 3.4, spectral: "K" },
    ],
    lines: [[0, 1], [1, 2], [3, 1], [1, 4], [2, 5], [3, 5], [4, 5]],
  }),
  Object.freeze({
    id: "scorpius",
    name: "天蝎座",
    latin: "SCORPIUS",
    category: "western",
    stars: [
      { x: -0.82, y: -0.78, name: "房宿四", primary: false, mag: 2.6, spectral: "O" },
      { x: -0.68, y: -0.44, name: "房宿三", primary: false, mag: 2.3, spectral: "O" },
      { x: -0.24, y: -0.32, name: "心宿二", primary: true, mag: 1.0, spectral: "M" },
      { x: 0.04, y: 0.02, name: "心宿三", primary: false, mag: 2.8, spectral: "K" },
      { x: 0.16, y: 0.46, name: "尾宿一", primary: false, mag: 2.3, spectral: "K" },
      { x: 0.48, y: 0.82, name: "尾宿五", primary: false, mag: 1.9, spectral: "G" },
      { x: 0.86, y: 0.64, name: "尾宿八", primary: false, mag: 1.6, spectral: "O" },
      { x: 0.82, y: 0.28, name: "尾宿九", primary: false, mag: 2.7, spectral: "O" },
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7]],
  }),
  Object.freeze({
    id: "leo",
    name: "狮子座",
    latin: "LEO",
    category: "western",
    stars: [
      { x: -0.52, y: 0.48, name: "轩辕十四", primary: true, mag: 1.4, spectral: "O" },
      { x: -0.66, y: 0.04, name: "轩辕十三", primary: false, mag: 3.5, spectral: "A" },
      { x: -0.44, y: -0.36, name: "轩辕十二", primary: false, mag: 2.1, spectral: "K" },
      { x: -0.68, y: -0.74, name: "轩辕十一", primary: false, mag: 3.4, spectral: "G" },
      { x: -0.94, y: -0.56, name: "轩辕九", primary: false, mag: 3.0, spectral: "G" },
      { x: 0.32, y: -0.22, name: "西上相", primary: false, mag: 2.6, spectral: "A" },
      { x: 0.92, y: 0.24, name: "五帝座一", primary: false, mag: 2.1, spectral: "A" },
      { x: 0.34, y: 0.42, name: "太微右垣五", primary: false, mag: 3.3, spectral: "A" },
    ],
    lines: [[4, 3], [3, 2], [2, 1], [1, 0], [2, 5], [5, 6], [6, 7], [7, 0], [5, 7]],
  }),
  Object.freeze({
    id: "canis-major",
    name: "大犬座",
    latin: "CANIS MAJOR",
    category: "western",
    stars: [
      { x: -0.46, y: -0.72, name: "天狼", primary: true, mag: -1.4, spectral: "A" },
      { x: -0.84, y: -0.26, name: "军市一", primary: false, mag: 2.0, spectral: "O" },
      { x: 0.04, y: -0.02, name: "弧矢一", primary: false, mag: 1.8, spectral: "G" },
      { x: -0.12, y: 0.72, name: "弧矢七", primary: false, mag: 1.5, spectral: "O" },
      { x: 0.78, y: 0.48, name: "弧矢二", primary: false, mag: 2.4, spectral: "O" },
    ],
    lines: [[0, 1], [0, 2], [2, 3], [2, 4], [3, 4]],
  }),
  Object.freeze({
    id: "gemini",
    name: "双子座",
    latin: "GEMINI",
    category: "western",
    stars: [
      { x: -0.46, y: -0.86, name: "北河二", primary: false, mag: 1.6, spectral: "A" },
      { x: 0.38, y: -0.76, name: "北河三", primary: true, mag: 1.1, spectral: "K" },
      { x: -0.58, y: 0.02, name: "五诸侯三", primary: false, mag: 3.0, spectral: "G" },
      { x: 0.34, y: 0.08, name: "井宿五", primary: false, mag: 3.1, spectral: "G" },
      { x: -0.72, y: 0.84, name: "井宿一", primary: false, mag: 2.9, spectral: "M" },
      { x: 0.44, y: 0.88, name: "井宿三", primary: false, mag: 1.9, spectral: "A" },
    ],
    lines: [[0, 1], [0, 2], [2, 4], [1, 3], [3, 5], [2, 3]],
  }),
  Object.freeze({
    id: "taurus",
    name: "金牛座",
    latin: "TAURUS",
    category: "western",
    stars: [
      { x: 0.04, y: 0.14, name: "毕宿五", primary: true, mag: 0.9, spectral: "K" },
      { x: -0.34, y: 0.36, name: "毕宿四", primary: false, mag: 3.6, spectral: "K" },
      { x: -0.14, y: -0.12, name: "毕宿一", primary: false, mag: 3.5, spectral: "K" },
      { x: 0.82, y: -0.72, name: "五车五", primary: false, mag: 1.6, spectral: "O" },
      { x: 0.86, y: 0.12, name: "天关", primary: false, mag: 3.0, spectral: "O" },
      { x: -0.84, y: -0.56, name: "昴宿六", primary: false, mag: 2.9, spectral: "O" },
    ],
    lines: [[5, 2], [2, 1], [1, 0], [2, 3], [0, 4]],
  }),
  Object.freeze({
    id: "bootes",
    name: "牧夫座",
    latin: "BOOTES",
    category: "western",
    stars: [
      { x: 0.04, y: 0.82, name: "大角", primary: true, mag: -0.1, spectral: "K" },
      { x: -0.44, y: 0.18, name: "左摄提一", primary: false, mag: 2.7, spectral: "G" },
      { x: 0.48, y: 0.08, name: "梗河一", primary: false, mag: 2.4, spectral: "K" },
      { x: -0.42, y: -0.46, name: "招摇", primary: false, mag: 3.0, spectral: "A" },
      { x: 0.34, y: -0.52, name: "七公七", primary: false, mag: 3.5, spectral: "G" },
      { x: -0.04, y: -0.92, name: "玄戈", primary: false, mag: 3.5, spectral: "G" },
    ],
    lines: [[0, 1], [0, 2], [1, 3], [2, 4], [3, 5], [4, 5]],
  }),
  Object.freeze({
    id: "virgo",
    name: "室女座",
    latin: "VIRGO",
    category: "western",
    stars: [
      { x: 0.68, y: 0.76, name: "角宿一", primary: true, mag: 1.0, spectral: "O" },
      { x: 0.12, y: 0.18, name: "东上相", primary: false, mag: 2.7, spectral: "G" },
      { x: -0.46, y: -0.22, name: "东次相", primary: false, mag: 3.4, spectral: "A" },
      { x: -0.88, y: -0.58, name: "右执法", primary: false, mag: 3.6, spectral: "G" },
      { x: 0.18, y: -0.66, name: "东次将", primary: false, mag: 2.8, spectral: "G" },
      { x: 0.86, y: -0.06, name: "角宿二", primary: false, mag: 3.4, spectral: "A" },
    ],
    lines: [[0, 1], [1, 2], [2, 3], [2, 4], [4, 5], [5, 0], [1, 5]],
  }),
  Object.freeze({
    id: "pegasus",
    name: "飞马座",
    latin: "PEGASUS",
    category: "western",
    stars: [
      { x: -0.54, y: -0.52, name: "室宿二", primary: false, mag: 2.4, spectral: "M" },
      { x: 0.54, y: -0.58, name: "壁宿二", primary: true, mag: 2.1, spectral: "O" },
      { x: 0.58, y: 0.52, name: "壁宿一", primary: false, mag: 2.8, spectral: "O" },
      { x: -0.5, y: 0.56, name: "室宿一", primary: false, mag: 2.5, spectral: "O" },
      { x: -0.94, y: 0.18, name: "危宿三", primary: false, mag: 2.4, spectral: "K" },
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4]],
  }),
  Object.freeze({
    id: "crux",
    name: "南十字座",
    latin: "CRUX",
    category: "western",
    stars: [
      { x: 0.02, y: -0.84, name: "十字架一", primary: false, mag: 1.6, spectral: "M" },
      { x: -0.04, y: 0.86, name: "十字架二", primary: true, mag: 0.8, spectral: "O" },
      { x: -0.68, y: -0.12, name: "十字架三", primary: false, mag: 1.3, spectral: "O" },
      { x: 0.62, y: 0.04, name: "十字架四", primary: false, mag: 2.8, spectral: "O" },
    ],
    lines: [[0, 1], [2, 3]],
  }),
  Object.freeze({
    id: "andromeda",
    name: "仙女座",
    latin: "ANDROMEDA",
    category: "western",
    stars: [
      { x: -0.92, y: 0.42, name: "壁宿二", primary: true, mag: 2.1, spectral: "O" },
      { x: -0.34, y: 0.16, name: "奎宿五", primary: false, mag: 3.3, spectral: "K" },
      { x: 0.24, y: -0.1, name: "奎宿九", primary: false, mag: 2.1, spectral: "M" },
      { x: 0.86, y: -0.44, name: "天大将军一", primary: false, mag: 2.2, spectral: "K" },
      { x: 0.14, y: -0.72, name: "奎宿七", primary: false, mag: 3.9, spectral: "A" },
    ],
    lines: [[0, 1], [1, 2], [2, 3], [2, 4]],
  }),
  Object.freeze({
    id: "perseus",
    name: "英仙座",
    latin: "PERSEUS",
    category: "western",
    stars: [
      { x: -0.46, y: -0.82, name: "天船二", primary: false, mag: 2.9, spectral: "G" },
      { x: -0.08, y: -0.26, name: "天船三", primary: true, mag: 1.8, spectral: "G" },
      { x: 0.34, y: 0.22, name: "天船五", primary: false, mag: 3.0, spectral: "O" },
      { x: 0.72, y: 0.76, name: "卷舌二", primary: false, mag: 2.9, spectral: "O" },
      { x: -0.68, y: 0.16, name: "大陵五", primary: false, mag: 2.1, spectral: "O" },
      { x: -0.52, y: 0.72, name: "大陵六", primary: false, mag: 3.4, spectral: "M" },
    ],
    lines: [[0, 1], [1, 2], [2, 3], [1, 4], [4, 5]],
  }),
  Object.freeze({
    id: "auriga",
    name: "御夫座",
    latin: "AURIGA",
    category: "western",
    stars: [
      { x: -0.34, y: -0.84, name: "五车二", primary: true, mag: 0.1, spectral: "G" },
      { x: 0.56, y: -0.64, name: "五车三", primary: false, mag: 1.9, spectral: "A" },
      { x: 0.74, y: 0.18, name: "五车四", primary: false, mag: 2.6, spectral: "A" },
      { x: -0.06, y: 0.84, name: "五车五", primary: false, mag: 1.7, spectral: "O" },
      { x: -0.76, y: 0.12, name: "五车一", primary: false, mag: 2.7, spectral: "K" },
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0]],
  }),
  Object.freeze({
    id: "corona-borealis",
    name: "北冕座",
    latin: "CORONA BOREALIS",
    category: "western",
    stars: [
      { x: -0.86, y: -0.26, name: "贯索二", primary: false, mag: 4.1, spectral: "A" },
      { x: -0.54, y: 0.28, name: "贯索三", primary: false, mag: 3.7, spectral: "A" },
      { x: -0.06, y: 0.52, name: "贯索四", primary: true, mag: 2.2, spectral: "A" },
      { x: 0.44, y: 0.34, name: "贯索五", primary: false, mag: 3.8, spectral: "A" },
      { x: 0.78, y: -0.14, name: "贯索六", primary: false, mag: 4.6, spectral: "G" },
      { x: 0.84, y: -0.62, name: "贯索七", primary: false, mag: 4.1, spectral: "K" },
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
  }),

  // ── Chinese Traditional Asterisms / 三垣四象北斗南斗 (8) ───────────────
  Object.freeze({
    id: "beidou",
    name: "北斗七星",
    latin: "BIG DIPPER",
    category: "chinese",
    stars: [
      { x: 0.88, y: -0.44, name: "天枢", primary: true, mag: 1.8, spectral: "K" },
      { x: 0.82, y: 0.28, name: "天璇", primary: false, mag: 2.4, spectral: "A" },
      { x: 0.28, y: 0.44, name: "天玑", primary: false, mag: 2.4, spectral: "A" },
      { x: 0.14, y: -0.12, name: "天权", primary: false, mag: 3.3, spectral: "A" },
      { x: -0.26, y: -0.24, name: "玉衡", primary: true, mag: 1.8, spectral: "A" },
      { x: -0.62, y: -0.42, name: "开阳", primary: false, mag: 2.2, spectral: "A" },
      { x: -0.96, y: -0.14, name: "瑶光", primary: false, mag: 1.9, spectral: "O" },
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 0], [3, 4], [4, 5], [5, 6]],
  }),
  Object.freeze({
    id: "ziwei-yuan",
    name: "紫微垣",
    latin: "ZIWEI ENCLOSURE",
    category: "chinese",
    stars: [
      { x: 0.0, y: -0.14, name: "勾陈一", primary: true, mag: 2.0, spectral: "G" },
      { x: -0.78, y: -0.58, name: "右枢", primary: false, mag: 3.6, spectral: "A" },
      { x: -0.84, y: 0.24, name: "少尉", primary: false, mag: 4.2, spectral: "K" },
      { x: -0.18, y: 0.78, name: "上辅", primary: false, mag: 3.8, spectral: "G" },
      { x: 0.68, y: 0.46, name: "左枢", primary: false, mag: 3.3, spectral: "K" },
      { x: 0.74, y: -0.42, name: "帝星", primary: false, mag: 2.1, spectral: "K" },
    ],
    lines: [[1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 1]],
  }),
  Object.freeze({
    id: "nandou",
    name: "南斗六星",
    latin: "SOUTHERN DIPPER",
    category: "chinese",
    stars: [
      { x: -0.76, y: 0.56, name: "斗宿六", primary: false, mag: 2.6, spectral: "O" },
      { x: -0.32, y: 0.26, name: "斗宿四", primary: true, mag: 2.0, spectral: "O" },
      { x: 0.18, y: 0.46, name: "斗宿三", primary: false, mag: 3.2, spectral: "O" },
      { x: 0.68, y: 0.14, name: "斗宿一", primary: false, mag: 3.2, spectral: "K" },
      { x: 0.46, y: -0.46, name: "斗宿二", primary: false, mag: 2.8, spectral: "K" },
      { x: -0.16, y: -0.34, name: "斗宿五", primary: false, mag: 2.9, spectral: "G" },
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 1]],
  }),
  Object.freeze({
    id: "azure-dragon",
    name: "东方青龙",
    latin: "AZURE DRAGON",
    category: "chinese",
    stars: [
      { x: -0.92, y: -0.36, name: "角宿一", primary: true, mag: 1.0, spectral: "O" },
      { x: -0.52, y: -0.56, name: "亢宿四", primary: false, mag: 4.1, spectral: "K" },
      { x: -0.06, y: -0.22, name: "氐宿一", primary: false, mag: 2.7, spectral: "A" },
      { x: 0.28, y: 0.16, name: "房宿四", primary: false, mag: 2.6, spectral: "O" },
      { x: 0.62, y: 0.04, name: "心宿二", primary: true, mag: 1.0, spectral: "M" },
      { x: 0.92, y: 0.56, name: "尾宿八", primary: false, mag: 1.6, spectral: "O" },
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
  }),
  Object.freeze({
    id: "white-tiger",
    name: "西方白虎",
    latin: "WHITE TIGER",
    category: "chinese",
    stars: [
      { x: -0.92, y: 0.34, name: "奎宿九", primary: false, mag: 2.1, spectral: "M" },
      { x: -0.52, y: -0.14, name: "娄宿三", primary: false, mag: 2.0, spectral: "K" },
      { x: -0.14, y: -0.52, name: "昴宿六", primary: false, mag: 2.9, spectral: "O" },
      { x: 0.26, y: -0.12, name: "毕宿五", primary: true, mag: 0.9, spectral: "K" },
      { x: 0.6, y: 0.36, name: "觜宿一", primary: false, mag: 3.4, spectral: "O" },
      { x: 0.92, y: 0.04, name: "参宿四", primary: true, mag: 0.5, spectral: "M" },
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
  }),
  Object.freeze({
    id: "vermilion-bird",
    name: "南方朱雀",
    latin: "VERMILION BIRD",
    category: "chinese",
    stars: [
      { x: -0.92, y: 0.26, name: "井宿三", primary: false, mag: 1.9, spectral: "A" },
      { x: -0.46, y: -0.24, name: "鬼宿四", primary: false, mag: 3.9, spectral: "K" },
      { x: -0.04, y: 0.14, name: "柳宿一", primary: false, mag: 3.9, spectral: "K" },
      { x: 0.3, y: -0.46, name: "星宿一", primary: true, mag: 2.0, spectral: "K" },
      { x: 0.64, y: 0.08, name: "张宿二", primary: false, mag: 3.6, spectral: "M" },
      { x: 0.94, y: -0.22, name: "翼宿五", primary: false, mag: 3.8, spectral: "A" },
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
  }),
  Object.freeze({
    id: "black-tortoise",
    name: "北方玄武",
    latin: "BLACK TORTOISE",
    category: "chinese",
    stars: [
      { x: -0.88, y: 0.44, name: "斗宿一", primary: false, mag: 3.2, spectral: "K" },
      { x: -0.46, y: -0.18, name: "牛宿二", primary: false, mag: 3.1, spectral: "G" },
      { x: -0.06, y: 0.22, name: "女宿一", primary: false, mag: 3.8, spectral: "A" },
      { x: 0.28, y: -0.46, name: "虚宿一", primary: false, mag: 2.9, spectral: "G" },
      { x: 0.64, y: -0.08, name: "危宿一", primary: false, mag: 3.0, spectral: "G" },
      { x: 0.92, y: 0.36, name: "室宿一", primary: true, mag: 2.5, spectral: "O" },
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
  }),
  Object.freeze({
    id: "ursa-minor",
    name: "勾陈小熊",
    latin: "URSA MINOR",
    category: "chinese",
    stars: [
      { x: -0.9, y: -0.34, name: "北极星", primary: true, mag: 2.0, spectral: "G" },
      { x: -0.44, y: -0.24, name: "勾陈二", primary: false, mag: 4.3, spectral: "A" },
      { x: -0.06, y: -0.04, name: "勾陈三", primary: false, mag: 4.2, spectral: "G" },
      { x: 0.34, y: 0.16, name: "北极一", primary: false, mag: 4.3, spectral: "A" },
      { x: 0.84, y: 0.04, name: "北极二", primary: false, mag: 2.1, spectral: "K" },
      { x: 0.72, y: 0.56, name: "北极三", primary: false, mag: 3.0, spectral: "A" },
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 3]],
  }),
]);

/**
 * 42 standalone named bright stars for subtle deep-space field labeling (per-group varied sky).
 */
export const BRIGHT_NAMED_STARS = Object.freeze([
  Object.freeze({ name: "织女", spectral: "A", mag: 0.0 }),
  Object.freeze({ name: "牛郎", spectral: "A", mag: 0.8 }),
  Object.freeze({ name: "天狼", spectral: "A", mag: -1.4 }),
  Object.freeze({ name: "老人星", spectral: "A", mag: -0.7 }),
  Object.freeze({ name: "南门二", spectral: "G", mag: -0.3 }),
  Object.freeze({ name: "大角", spectral: "K", mag: -0.1 }),
  Object.freeze({ name: "五车二", spectral: "G", mag: 0.1 }),
  Object.freeze({ name: "参宿七", spectral: "O", mag: 0.1 }),
  Object.freeze({ name: "南河三", spectral: "G", mag: 0.4 }),
  Object.freeze({ name: "水委一", spectral: "O", mag: 0.5 }),
  Object.freeze({ name: "参宿四", spectral: "M", mag: 0.5 }),
  Object.freeze({ name: "马腹一", spectral: "O", mag: 0.6 }),
  Object.freeze({ name: "十字架二", spectral: "O", mag: 0.8 }),
  Object.freeze({ name: "毕宿五", spectral: "K", mag: 0.9 }),
  Object.freeze({ name: "角宿一", spectral: "O", mag: 1.0 }),
  Object.freeze({ name: "心宿二", spectral: "M", mag: 1.0 }),
  Object.freeze({ name: "北河三", spectral: "K", mag: 1.1 }),
  Object.freeze({ name: "北落师门", spectral: "A", mag: 1.2 }),
  Object.freeze({ name: "天津四", spectral: "A", mag: 1.2 }),
  Object.freeze({ name: "轩辕十四", spectral: "O", mag: 1.4 }),
  Object.freeze({ name: "弧矢七", spectral: "O", mag: 1.5 }),
  Object.freeze({ name: "北河二", spectral: "A", mag: 1.6 }),
  Object.freeze({ name: "尾宿八", spectral: "O", mag: 1.6 }),
  Object.freeze({ name: "参宿五", spectral: "O", mag: 1.6 }),
  Object.freeze({ name: "五车五", spectral: "O", mag: 1.7 }),
  Object.freeze({ name: "天枢", spectral: "K", mag: 1.8 }),
  Object.freeze({ name: "玉衡", spectral: "A", mag: 1.8 }),
  Object.freeze({ name: "瑶光", spectral: "O", mag: 1.9 }),
  Object.freeze({ name: "天船三", spectral: "G", mag: 1.8 }),
  Object.freeze({ name: "井宿三", spectral: "A", mag: 1.9 }),
  Object.freeze({ name: "北极星", spectral: "G", mag: 2.0 }),
  Object.freeze({ name: "娄宿三", spectral: "K", mag: 2.0 }),
  Object.freeze({ name: "鹤一", spectral: "O", mag: 1.7 }),
  Object.freeze({ name: "土司空", spectral: "K", mag: 2.0 }),
  Object.freeze({ name: "凤凰座火鸟六", spectral: "K", mag: 2.4 }),
  Object.freeze({ name: "天棓四", spectral: "K", mag: 2.2 }),
  Object.freeze({ name: "候星", spectral: "A", mag: 2.1 }),
  Object.freeze({ name: "帝座", spectral: "M", mag: 2.8 }),
  Object.freeze({ name: "文昌四", spectral: "A", mag: 3.1 }),
  Object.freeze({ name: "常陈一", spectral: "A", mag: 2.9 }),
  Object.freeze({ name: "天苑一", spectral: "M", mag: 2.9 }),
  Object.freeze({ name: "羽林军二十六", spectral: "A", mag: 3.3 }),
]);

function shuffleDeterministic(items, rnd) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * @typedef {{
 *   x: number, y: number, name: string, primary: boolean, mag: number,
 *   spectral: string, body: string, glow: string
 * }} SkyConstellationStar
 * @typedef {{
 *   id: string, name: string, latin: string, category: string, ring: string,
 *   cx: number, cy: number, labelX: number, labelY: number,
 *   stars: SkyConstellationStar[],
 *   lines: Array<{ x1: number, y1: number, x2: number, y2: number }>
 * }} SkyConstellationItem
 * @typedef {{
 *   id: string, name: string, x: number, y: number, ring: string,
 *   mag: number, spectral: string, body: string, glow: string
 * }} SkyFieldStar
 * @typedef {{
 *   groupId: string, seed: number,
 *   constellations: SkyConstellationItem[],
 *   fieldStars: SkyFieldStar[]
 * }} GroupSkyConstellationsResult
 */
/** @type {WeakMap<object, { gid: string, size: number, value: GroupSkyConstellationsResult }>} */
const skyConstellationCache = new WeakMap();

/**
 * Generate a rich, deterministic, group-varied background sky of constellations and named bright stars.
 * Different `groupId` values receive distinctly different selections, rotations, and positions;
 * identical `groupId` + layout bounds always reproduce byte-for-byte identical coordinates.
 * @param {string} [groupId]
 * @param {Map<any, any> | Iterable<any> | null} [shapes]
 * @param {Record<string, any>} [options]
 * @returns {GroupSkyConstellationsResult}
 */
export function buildGroupSkyConstellations(groupId = "", shapes = [], options = {}) {
  const gid = String(groupId || "");
  const isCacheableMap =
    shapes instanceof Map &&
    options?.constellationCount === undefined &&
    options?.fieldStarCount === undefined;
  if (isCacheableMap) {
    const cached = skyConstellationCache.get(shapes);
    if (cached && cached.gid === gid && cached.size === shapes.size) {
      return cached.value;
    }
  }
  const seed = hashStarStr(`sky-constellations:${gid || "default"}`);
  const rnd = mulberry32(seed);

  const entries = normalizeShapes(shapes);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const occupiedBoxes = [];

  for (let i = 0; i < entries.length; i++) {
    const shape = entries[i].shape;
    let sMinX = Infinity;
    let sMaxX = -Infinity;
    let sMinY = Infinity;
    let sMaxY = -Infinity;
    const bb = shape.bbox || shape._bbox;
    if (
      bb &&
      Number.isFinite(bb.minX) &&
      Number.isFinite(bb.maxX) &&
      Number.isFinite(bb.minY) &&
      Number.isFinite(bb.maxY)
    ) {
      sMinX = bb.minX;
      sMaxX = bb.maxX;
      sMinY = bb.minY;
      sMaxY = bb.maxY;
    } else {
      const pts =
        Array.isArray(shape.allPts) && shape.allPts.length
          ? shape.allPts
          : Array.isArray(shape.poly) && shape.poly.length
            ? shape.poly
            : null;
      if (pts) {
        for (let k = 0; k < pts.length; k++) {
          const p = pts[k];
          if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) continue;
          if (p.x < sMinX) sMinX = p.x;
          if (p.x > sMaxX) sMaxX = p.x;
          if (p.y < sMinY) sMinY = p.y;
          if (p.y > sMaxY) sMaxY = p.y;
        }
      } else {
        const c = shapeCenter(shape);
        if (c) {
          sMinX = c.x - 80;
          sMaxX = c.x + 80;
          sMinY = c.y - 80;
          sMaxY = c.y + 80;
        }
      }
    }
    if (Number.isFinite(sMinX) && Number.isFinite(sMaxX)) {
      if (sMinX < minX) minX = sMinX;
      if (sMaxX > maxX) maxX = sMaxX;
      if (sMinY < minY) minY = sMinY;
      if (sMaxY > maxY) maxY = sMaxY;
      occupiedBoxes.push({ minX: sMinX - 64, maxX: sMaxX + 64, minY: sMinY - 82, maxY: sMaxY + 64 });
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
    minX = -240;
    maxX = 240;
    minY = -180;
    maxY = 180;
  }

  // Sort occupiedBoxes deterministically so insertion order never affects push-out math
  occupiedBoxes.sort((a, b) => a.minX - b.minX || a.minY - b.minY);

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const halfW = Math.max(250, (maxX - minX) * 0.5);
  const halfH = Math.max(195, (maxY - minY) * 0.5);

  const totalCount = Number.isFinite(options?.constellationCount)
    ? Math.max(2, Math.min(STAR_CONSTELLATIONS.length, Math.floor(options.constellationCount)))
    : 8;
  const fieldStarCount = Number.isFinite(options?.fieldStarCount)
    ? Math.max(0, Math.min(BRIGHT_NAMED_STARS.length, Math.floor(options.fieldStarCount)))
    : 12;

  const excludedStarNames = new Set();
  if (options?.excludeStarNames && typeof options.excludeStarNames[Symbol.iterator] === "function") {
    for (const name of options.excludeStarNames) {
      if (!name) continue;
      const s = String(name);
      excludedStarNames.add(s);
      if (STAR_SYNONYM_MAP[s]) excludedStarNames.add(STAR_SYNONYM_MAP[s]);
    }
  }

  const sortByLowOverlap = (pool) => {
    if (!excludedStarNames.size) return pool;
    return pool
      .map((c, idx) => ({
        c,
        idx,
        overlap: c.stars.reduce((acc, st) => acc + (excludedStarNames.has(st.name) ? 1 : 0), 0),
      }))
      .sort((a, b) => a.overlap - b.overlap || a.idx - b.idx)
      .map((item) => item.c);
  };

  // Balance Western constellations & Chinese asterisms while drawing uniquely per groupId
  const westernPool = sortByLowOverlap(
    shuffleDeterministic(
      STAR_CONSTELLATIONS.filter((c) => c.category === "western"),
      rnd,
    ),
  );
  const chinesePool = sortByLowOverlap(
    shuffleDeterministic(
      STAR_CONSTELLATIONS.filter((c) => c.category === "chinese"),
      rnd,
    ),
  );
  const chineseTake = Math.min(chinesePool.length, Math.max(2, Math.round(totalCount * 0.36)));
  const westernTake = Math.min(westernPool.length, totalCount - chineseTake);
  const selectedTemplates = shuffleDeterministic(
    [...westernPool.slice(0, westernTake), ...chinesePool.slice(0, chineseTake)],
    rnd,
  );

  const innerCount = Math.min(selectedTemplates.length, Math.max(4, Math.ceil(selectedTemplates.length * 0.6)));
  const baseAngle = rnd() * Math.PI * 2;
  const placedCenters = [];

  const collidesOccupied = (x, y, pad = 0) => {
    for (let i = 0; i < occupiedBoxes.length; i++) {
      const b = occupiedBoxes[i];
      if (x >= b.minX - pad && x <= b.maxX + pad && y >= b.minY - pad && y <= b.maxY + pad) {
        return true;
      }
    }
    return false;
  };

  const constellations = [];
  const usedStarNames = new Set();

  for (let i = 0; i < selectedTemplates.length; i++) {
    const tpl = selectedTemplates[i];
    const isInner = i < innerCount;
    const ringIdx = isInner ? i : i - innerCount;
    const ringTotal = isInner ? innerCount : Math.max(1, selectedTemplates.length - innerCount);

    const angBase = baseAngle + (isInner ? 0 : Math.PI / innerCount) + (ringIdx * Math.PI * 2) / ringTotal;
    const ang = angBase + (rnd() - 0.5) * (isInner ? 0.34 : 0.42);
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);

    const radius = isInner ? 78 + rnd() * 22 : 98 + rnd() * 28;
    let rx = halfW + (isInner ? 168 + rnd() * 72 : 385 + rnd() * 115);
    let ry = halfH + (isInner ? 148 + rnd() * 64 : 325 + rnd() * 98);
    let px = cx + cosA * rx;
    let py = cy + sinA * ry;

    const rot = (rnd() - 0.5) * 0.52;
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);

    // Push gently outward if any star or center overlaps occupied territories or another constellation
    for (let step = 0; step < 7; step++) {
      let conflict = collidesOccupied(px, py, radius * 0.72);
      if (!conflict) {
        for (const prev of placedCenters) {
          if (Math.hypot(px - prev.x, py - prev.y) < radius + prev.r + 58) {
            conflict = true;
            break;
          }
        }
      }
      if (!conflict) break;
      rx += 52;
      ry += 44;
      px = cx + cosA * rx;
      py = cy + sinA * ry;
    }

    placedCenters.push({ x: px, y: py, r: radius });

    let maxStarY = -Infinity;
    const stars = tpl.stars.map((st) => {
      const lx = st.x * radius;
      const ly = st.y * radius;
      const wx = Number((px + lx * cosR - ly * sinR).toFixed(1));
      const wy = Number((py + lx * sinR + ly * cosR).toFixed(1));
      if (wy > maxStarY) maxStarY = wy;
      const sc = SPECTRAL_BY_CODE[st.spectral] || STAR_CLASSES[1];
      usedStarNames.add(st.name);
      return {
        x: wx,
        y: wy,
        name: st.name,
        primary: Boolean(st.primary),
        mag: st.mag,
        spectral: sc.code,
        body: sc.body,
        glow: sc.glow,
      };
    });

    const lines = tpl.lines
      .filter(([a, b]) => stars[a] && stars[b])
      .map(([a, b]) => ({
        x1: stars[a].x,
        y1: stars[a].y,
        x2: stars[b].x,
        y2: stars[b].y,
      }));

    const labelX = Number(px.toFixed(1));
    const labelY = Number((maxStarY + 19).toFixed(1));

    constellations.push({
      id: tpl.id,
      name: tpl.name,
      latin: tpl.latin,
      category: tpl.category,
      ring: isInner ? "inner" : "outer",
      cx: Number(px.toFixed(1)),
      cy: Number(py.toFixed(1)),
      labelX,
      labelY,
      stars,
      lines,
    });
  }

  // Standalone named bright field stars in open deep-space pockets (no duplicate star names)
  const fieldCandidates = shuffleDeterministic(
    BRIGHT_NAMED_STARS.filter((st) => !usedStarNames.has(st.name) && !excludedStarNames.has(st.name)),
    rnd,
  );
  const fieldStars = [];
  const fieldPhase = baseAngle + Math.PI / Math.max(4, fieldStarCount);

  for (let i = 0; i < fieldCandidates.length && fieldStars.length < fieldStarCount; i++) {
    const st = fieldCandidates[i];
    const isInner = i % 2 === 0;
    const ang = fieldPhase + (i * Math.PI * 2) / Math.max(1, fieldStarCount) + (rnd() - 0.5) * 0.28;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    let rx = halfW + (isInner ? 115 + rnd() * 145 : 310 + rnd() * 210);
    let ry = halfH + (isInner ? 102 + rnd() * 125 : 265 + rnd() * 175);
    let fx = cx + cosA * rx;
    let fy = cy + sinA * ry;

    for (let step = 0; step < 6; step++) {
      let conflict = collidesOccupied(fx, fy, 38);
      if (!conflict) {
        for (const c of constellations) {
          if (Math.hypot(fx - c.cx, fy - c.cy) < 92 || Math.hypot(fx - c.labelX, fy - c.labelY) < 74) {
            conflict = true;
            break;
          }
        }
      }
      if (!conflict) {
        for (const prev of fieldStars) {
          if (Math.hypot(fx - prev.x, fy - prev.y) < 78) {
            conflict = true;
            break;
          }
        }
      }
      if (!conflict) break;
      rx += 48;
      ry += 40;
      fx = cx + cosA * rx;
      fy = cy + sinA * ry;
    }

    const sc = SPECTRAL_BY_CODE[st.spectral] || STAR_CLASSES[1];
    fieldStars.push({
      id: `field:${gid}:${i}`,
      name: st.name,
      x: Number(fx.toFixed(1)),
      y: Number(fy.toFixed(1)),
      ring: isInner ? "inner" : "outer",
      mag: st.mag,
      spectral: sc.code,
      body: sc.body,
      glow: sc.glow,
    });
  }

  const result = {
    groupId: gid,
    seed,
    constellations,
    fieldStars,
  };
  if (isCacheableMap) {
    skyConstellationCache.set(shapes, { gid, size: shapes.size, value: result });
  }
  return result;
}
