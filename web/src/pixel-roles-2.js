// Sculpted 64×64 pixel citizens (Shard 2: roles 6–10): astronaut, barista, detective, musician, firefighter.

import {
  SKIN, blank, buildCharacterRig, clone, fill, fillRounded, kf, makePalette, makePropArt, makeRiggedSprite, partNative, partPatch, px, stamp, stamp2x, storyClip,
} from "./pixel-rig.js";

// ============================================================================
// 6. 宇航员 (男) — 失重翻跟头 / 太空钓鱼乐 / 背包喷彩虹 / 外星碰拳礼 / 月球太空步
// ============================================================================

const astronautRig = () => buildCharacterRig({
  gender: "male",
  coat: "spacesuit",
  customKind: "astronaut",
  customHead() {
    const g = blank();
    // Cute golden-tipped comms antenna on right side of helmet
    fill(g, 46, 4, 2, 7, "G");
    fill(g, 45, 2, 4, 3, "Y");
    px(g, 46, 2, "W");
    // Sculpted rounded bubble helmet shell
    fillRounded(g, 15, 7, 34, 27, "W", 3);
    fill(g, 16, 29, 32, 4, "w"); // bottom rim shadow
    fill(g, 43, 10, 5, 20, "w"); // right curvature shade
    // Ear-pod comms nodes
    fill(g, 14, 17, 2, 7, "G"); fill(g, 48, 17, 2, 7, "G");
    fill(g, 14, 19, 2, 3, "A"); fill(g, 48, 19, 2, 3, "A");
    // Metallic collar ring
    fill(g, 20, 32, 24, 2, "G");
    fill(g, 24, 32, 16, 1, "A");
    // Deep cosmic indigo glass visor
    fillRounded(g, 19, 12, 26, 17, "N", 2);
    fill(g, 21, 13, 22, 14, "n");
    fillRounded(g, 21, 15, 22, 12, "N", 1);
    // Glossy cyan-white curved glass reflection
    fill(g, 22, 14, 7, 3, "C");
    fill(g, 22, 14, 4, 2, "W");
    px(g, 29, 15, "c");
    px(g, 41, 25, "c");
    return g;
  },
  extraTorso(g) {
    // Mission patch star & glowing status indicator on suit chest
    fill(g, 22, 36, 4, 3, "a");
    px(g, 23, 37, "Y");
    fill(g, 38, 36, 4, 2, "C");
    px(g, 39, 36, "W");
  },
  extraHeads(normal) {
    // Visor-safe holographic LED expressions (never paint skin pixels over the helmet glass!)
    const mkVisor = (fn) => { const c = clone(normal); fn(c); return c; };
    const visorHappy = mkVisor((g) => {
      stamp(g, 23, 20, [".WW.", "W..W"]);
      stamp(g, 37, 20, [".WW.", "W..W"]);
      fill(g, 22, 24, 3, 1, "C"); fill(g, 39, 24, 3, 1, "C");
    });
    const sweep1 = mkVisor((g) => {
      fill(g, 28, 14, 6, 4, "C"); fill(g, 30, 14, 3, 2, "W");
    });
    const sweep2 = mkVisor((g) => {
      fill(g, 34, 15, 6, 4, "C"); fill(g, 36, 15, 3, 2, "W");
    });
    const shock = mkVisor((g) => {
      stamp(g, 23, 19, [".CC.", "CWWC", "CWWC", ".CC."]);
      stamp(g, 37, 19, [".CC.", "CWWC", "CWWC", ".CC."]);
      stamp(g, 30, 24, [".CC.", "C..C", ".CC."]);
    });
    const starry = mkVisor((g) => {
      stamp(g, 23, 19, ["..Y..", ".YWY.", "YYYYY", ".YWY.", "..Y.."]);
      stamp(g, 36, 19, ["..Y..", ".YWY.", "YYYYY", ".YWY.", "..Y.."]);
    });
    const heart = mkVisor((g) => {
      stamp(g, 22, 19, ["MM.MM", "MMMMM", ".MMM.", "..M.."]);
      stamp(g, 37, 19, ["MM.MM", "MMMMM", ".MMM.", "..M.."]);
    });
    const bliss = mkVisor((g) => {
      stamp(g, 23, 21, [".CC.", "C..C"]);
      stamp(g, 37, 21, [".CC.", "C..C"]);
      fill(g, 21, 24, 4, 2, "M"); fill(g, 39, 24, 4, 2, "M");
    });
    const smug = mkVisor((g) => {
      fill(g, 23, 20, 4, 1, "C"); fill(g, 24, 21, 3, 1, "W");
      fill(g, 37, 20, 4, 1, "C"); fill(g, 38, 21, 3, 1, "W");
      stamp(g, 30, 24, ["..CC", "CC.."]);
    });
    const wink = mkVisor((g) => {
      stamp(g, 23, 20, ["WW", "CC"]);
      stamp(g, 37, 20, ["CC.", "..C", "CC."]);
      stamp(g, 30, 24, ["C..C", ".CC."]);
    });
    const blink = mkVisor((g) => {
      fill(g, 23, 21, 4, 1, "C"); fill(g, 37, 21, 4, 1, "C");
    });
    const dizzy = mkVisor((g) => {
      stamp(g, 23, 19, ["C..C", ".CC.", ".CC.", "C..C"]);
      stamp(g, 37, 19, ["C..C", ".CC.", ".CC.", "C..C"]);
    });
    const sleepy = mkVisor((g) => {
      fill(g, 23, 21, 4, 1, "c"); fill(g, 37, 21, 4, 1, "c");
      stamp(g, 30, 24, [".c.", "c.c", ".c."]);
    });
    const angry = mkVisor((g) => {
      stamp(g, 23, 19, ["RR..", "..RR"]);
      stamp(g, 37, 19, ["..RR", "RR.."]);
      fill(g, 24, 21, 3, 2, "Y"); fill(g, 37, 21, 3, 2, "Y");
    });
    const cry = mkVisor((g) => {
      fill(g, 23, 20, 4, 2, "C"); fill(g, 37, 20, 4, 2, "C");
      fill(g, 24, 22, 2, 4, "c"); fill(g, 38, 22, 2, 4, "c");
    });
    const shout = mkVisor((g) => {
      fill(g, 23, 19, 4, 2, "W"); fill(g, 37, 19, 4, 2, "W");
      stamp(g, 29, 23, [".CCCC.", "CWWWWC", ".CCCC."]);
    });
    return {
      calm: normal,
      blink,
      happy: visorHappy,
      visorHappy,
      sweep1,
      sweep2,
      shock,
      starry,
      heart,
      bliss,
      smug,
      wink,
      deadpan: blink,
      sweat: shock,
      dizzy,
      sleepy,
      angry,
      cry,
      shout,
    };
  },
  props: {
    fishingRod: partNative(42, 16, [
      "............YY..",
      "...........yWWy.",
      "..........c.YY..",
      ".........c......",
      "........c.......",
      ".......c........",
      "......g.........",
      ".....gG.........",
      "....gG..........",
      "...gG...........",
      "..gG............",
      ".GG.............",
      "gY..............",
      "gg..............",
    ]),
    alien: partPatch(23, 15, [
      ".Y..Y.",
      ".V..V.",
      "..VV..",
      ".VVVV.",
      "VEVVEV",
      ".VVVV.",
      "..VV..",
    ]),
    alienBump: partPatch(22, 14, [
      ".Y..Y.",
      ".V..V.",
      "..VV..",
      "VVVVVV",
      "VWVVWV",
      ".VVVV.",
      "..VV..",
    ]),
    flag: partPatch(24, 9, [
      "GAAAAA",
      "GAAYAA",
      "GAAaAA",
      "GAAAAA",
      "G.....",
      "G.....",
      "G.....",
      "G.....",
      "G.....",
    ], false),
    ufo: makePropArt("ufo", 18, 2),
  },
});

const astronaut = () => makeRiggedSprite({
  id: "astronaut",
  name: "宇航员",
  gender: "male",
  palette: makePalette(SKIN.warm, { H: "#2d3748", h: "#4a5568", k: "#1a202c" }),
  buildRig: astronautRig,
  buildIdleKeyframe: () => kf({ prop: false }),
  buildAnimations: () => [
    // 1. 失重翻跟头 — Flagship 4-heading dreamy 360° zero-G turntable (front:right → side:right → back:right → side:left → front:right)
    storyClip("float", "失重翻跟头", [
      {
        ms: 450, hold: 450, angle: "front", facing: "right",
        body: { y: 1, sx: 1.03, sy: 0.95 }, head: { variant: "calm", rot: -4 },
        armL: { variant: "lowOut", rot: 10 }, armR: { variant: "lowOut", rot: -10 },
        legL: "halfCrouch", legR: "halfCrouch", prop: false,
      },
      {
        ms: 700, hold: 500, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: -6, rot: -10 }, head: { variant: "sweep1", rot: 8 },
        armL: { variant: "highOut", rot: -14 }, armR: { variant: "mid", rot: 12 },
        legL: "step", legR: "halfStep", prop: false, shadow: "shrink",
        fx: { art: "stars", y: -2, opacity: 0.85 },
      },
      {
        ms: 780, hold: 620, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { y: -9, rot: 14 }, head: { variant: "sweep1", rot: -10 },
        torso: "leanL1", armL: { variant: "up", rot: -12 }, armR: { variant: "highOut", rot: 14 },
        legL: "kick", legR: "step", prop: false, shadow: "tiny",
        fx: { art: "stars", y: 0, rot: 8, opacity: 1 },
        fx2: { art: "sparkle", x: -12, y: 2, opacity: 0.9 },
      },
      {
        ms: 780, hold: 620, ease: "easeInOutCubic", angle: "back", facing: "right",
        body: { y: -10, rot: -12 }, head: { variant: "sweep2", rot: 8 },
        torso: "leanR1", armL: { variant: "up", rot: -8 }, armR: { variant: "up", rot: 8 },
        legL: "step", legR: "kick", prop: false, shadow: "tiny",
        fx: { art: "stars", y: -2, rot: -6, opacity: 1 },
        fx2: { art: "sparkle", x: 12, y: 4, opacity: 0.95 },
      },
      {
        ms: 780, hold: 620, ease: "easeInOutCubic", angle: "side", facing: "left",
        body: { y: -7, rot: -12 }, head: { variant: "sweep2", rot: 10 },
        torso: "leanR1", armL: { variant: "highOut", rot: -10 }, armR: { variant: "mid", rot: 10 },
        legL: "step", legR: "kick", prop: false, shadow: "shrink",
        fx: { art: "stars", y: 0, rot: 4, opacity: 0.9 },
        fx2: { art: "sparkle", x: 0, y: -2, opacity: 0.9 },
      },
      {
        ms: 750, hold: 1050, ease: "easeOutBack", angle: "front", facing: "right",
        body: { y: -2, rot: 0 }, head: { variant: "visorHappy", rot: 5 },
        armL: { variant: "lowOut", rot: -6 }, armR: { variant: "salute", rot: -4 },
        legL: "stand", legR: "stand", prop: false, shadow: "shrink",
        fx: { art: "sparkles", y: -2, opacity: 1 },
      },
    ], { settleProp: false, settleHead: "normal" }),

    // 2. 太空钓鱼乐 — Casts star-lure into space → reels in a beaming cosmic fish while UFO peeks!
    storyClip("wave", "太空钓鱼乐", [
      {
        ms: 450, hold: 450, angle: "side", facing: "right",
        body: { x: -2, rot: -4 }, head: { variant: "calm", rot: -6 },
        armL: "back", armR: { variant: "highOut", rot: -14 },
        prop: { variant: "fishingRod", y: -3, rot: -14 },
      },
      {
        ms: 600, hold: 650, ease: "easeOutCubic", angle: "side", facing: "right",
        body: { x: 1, rot: 4 }, head: { variant: "sweep1", rot: 4 },
        armL: "down", armR: { variant: "forward", rot: 6 },
        prop: { variant: "fishingRod", x: 2, y: 1, rot: 10 },
        fx: { art: "sparkle", x: 16, y: 6, opacity: 0.9 },
      },
      {
        ms: 520, hold: 700, ease: "easeOutBack", angle: "side", facing: "right",
        body: { x: -3, rot: -8 }, head: { variant: "shock", rot: -8 },
        torso: "leanL1", armL: "lowOut", armR: { variant: "forwardHigh", rot: 14 },
        legL: "wide", legR: "stand",
        prop: { variant: "fishingRod", x: 1, y: 3, rot: 22 },
        fx: { art: "exclaim", x: -4, y: -2, opacity: 1 },
      },
      {
        ms: 680, hold: 1150, ease: "easeOutBack", angle: "side", facing: "right",
        body: { x: -1, y: -2, rot: -3 }, head: { variant: "starry", rot: -5 },
        armL: "highOut", armR: { variant: "up", rot: -10 },
        legL: "stand", legR: "step", shadow: "shrink",
        prop: { variant: "fishingRod", x: -1, y: -5, rot: -18 },
        fx: { art: "fish", x: 2, y: -6, rot: -12, opacity: 1 },
        fx2: { art: "ufo", x: -4, y: -2, opacity: 0.95 },
      },
      {
        ms: 680, hold: 950, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: 0, rot: 0 }, head: { variant: "visorHappy", rot: 4 },
        armL: { variant: "up", rot: -8 }, armR: { variant: "mid", rot: 6 },
        prop: false,
        fx: { art: "fish", x: 0, y: -8, rot: 6, opacity: 1 },
        fx2: { art: "sparkles", y: -2, opacity: 1 },
      },
    ], { settleProp: false, settleHead: "normal" }),

    // 3. 背包喷彩虹 — Back-view crouch → jetpack blasts glorious rainbow hover → smooth front touchdown
    storyClip("boost", "背包喷彩虹", [
      {
        ms: 450, hold: 500, angle: "back", facing: "right",
        body: { y: 2, sx: 1.05, sy: 0.93 }, head: { variant: "calm", rot: 0 },
        armL: "back", armR: "back", legL: "crouch", legR: "crouch", prop: false,
      },
      {
        ms: 580, hold: 500, ease: "easeInOutCubic", angle: "back", facing: "right",
        body: { y: -2, sx: 0.97, sy: 1.04 }, head: "sweep1",
        armL: "lowOut", armR: "lowOut", legL: "stand", legR: "stand", prop: false, shadow: "shrink",
        fx: { art: "flame", x: 0, y: 28, sx: 1.1, sy: 0.9, opacity: 0.95 },
      },
      {
        ms: 720, hold: 1150, ease: "easeOutBack", angle: "back", facing: "right",
        body: { y: -9, sx: 0.96, sy: 1.05 }, head: "starry",
        armL: { variant: "highOut", rot: -10 }, armR: { variant: "highOut", rot: 10 },
        legL: "step", legR: "step", prop: false, shadow: "none",
        fx: { art: "rainbow", x: 0, y: 40, sx: 1.05, sy: 1.1, opacity: 1 },
        fx2: { art: "sparkles", y: -4, opacity: 1 },
      },
      {
        ms: 780, hold: 800, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: -4, rot: 4 }, head: { variant: "bliss", rot: -4 },
        armL: { variant: "mid", rot: -8 }, armR: { variant: "mid", rot: 8 },
        legL: "halfStep", legR: "stand", prop: false, shadow: "shrink",
        fx: { art: "rainbow", x: 0, y: 2, opacity: 0.95 },
        fx2: { art: "stars", y: -2, opacity: 0.9 },
      },
      {
        ms: 620, hold: 950, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: 0, rot: 0 }, head: { variant: "visorHappy", rot: 3 },
        armL: "down", armR: "salute", prop: false, shadow: "keep",
        fx: { art: "rainbow", x: 0, y: 0, opacity: 0.85 },
        fx2: { art: "sparkles", y: -2, opacity: 1 },
      },
    ], { settleProp: false, settleHead: "normal" }),

    // 4. 外星碰拳礼 — Tiny green alien pops out → cosmic shock → friendly fist-bump + floating heart!
    storyClip("alien", "外星碰拳礼", [
      {
        ms: 450, hold: 450, angle: "side", facing: "right",
        body: { x: -2 }, head: { variant: "sweep1", rot: 4 },
        armL: "down", armR: "salute", prop: false,
      },
      {
        ms: 600, hold: 780, ease: "easeOutBack", angle: "side", facing: "right",
        body: { x: -4, rot: -7 }, head: { variant: "shock", rot: -8 },
        torso: "leanL1", armL: "back", armR: "highOut", legL: "wide", legR: "stand",
        prop: { variant: "alien", x: 2, y: 2, rot: -6 },
        fx: { art: "exclaim", x: -6, y: -2, opacity: 1 },
      },
      {
        ms: 620, hold: 550, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { x: -2, rot: 2 }, head: { variant: "calm", rot: 4 },
        armL: "down", armR: { variant: "forward", rot: 4 },
        prop: { variant: "alienBump", x: 1, y: 0, rot: 4 },
        fx: { art: "question", x: -2, y: -2, opacity: 0.85 },
      },
      {
        ms: 560, hold: 1200, ease: "easeOutBack", angle: "side", facing: "right",
        body: { x: 0, y: -1, rot: 3 }, head: { variant: "heart", rot: -4 },
        armL: "lowOut", armR: { variant: "forward", x: 2, rot: -4 },
        legL: "stand", legR: "halfStep",
        prop: { variant: "alienBump", x: -2, y: -1, rot: -6 },
        fx: { art: "heart", x: 6, y: -4, sx: 1.1, sy: 1.1, opacity: 1 },
        fx2: { art: "sparkles", y: -2, opacity: 1 },
      },
      {
        ms: 680, hold: 900, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { x: 0, y: 0, rot: 0 }, head: { variant: "visorHappy", rot: 4 },
        armL: { variant: "up", rot: -8 }, armR: { variant: "mid", rot: 6 },
        prop: { variant: "alien", x: 2, y: 0, rot: 6 },
        fx: { art: "hearts", y: -2, opacity: 0.95 },
      },
    ], { settleProp: false, settleHead: "normal" }),

    // 5. 月球太空步 — Plants flag → buttery moonwalk glide while UFO photobombs overhead → cool salute!
    storyClip("moonwalk", "月球太空步", [
      {
        ms: 450, hold: 500, angle: "side", facing: "right",
        body: { x: 3 }, head: { variant: "calm", rot: 4 },
        armL: "down", armR: "forward", prop: { variant: "flag", x: 2, y: 0 },
        fx: { art: "sparkle", x: 14, y: 0, opacity: 0.85 },
      },
      {
        ms: 720, hold: 550, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { x: 0, y: -1, rot: 5 }, head: { variant: "smug", rot: -4 },
        armL: "forward", armR: "back", legL: "step", legR: "halfStep", prop: false,
        fx: { art: "ufo", x: -16, y: -1, rot: -6, opacity: 0.95 },
      },
      {
        ms: 780, hold: 1050, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { x: -5, y: -1, rot: -4 }, head: { variant: "smug", rot: 6 },
        armL: "back", armR: "forward", legL: "halfStep", legR: "step", prop: false,
        fx: { art: "ufo", x: 0, y: 0, rot: 4, opacity: 1 },
        fx2: { art: "sparkle", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 680, hold: 650, ease: "easeOutCubic", angle: "side", facing: "right",
        body: { x: -2, y: 0, rot: -2 }, head: { variant: "starry", rot: -10 },
        armL: "lowOut", armR: "highOut", legL: "stand", legR: "stand", prop: false,
        fx: { art: "ufo", x: 14, y: -4, rot: 10, opacity: 0.85 },
        fx2: { art: "stars", y: -2, opacity: 0.9 },
      },
      {
        ms: 680, hold: 950, ease: "easeOutBack", angle: "front", facing: "right",
        body: { x: 0, y: 0, rot: 0 }, head: { variant: "visorHappy", rot: 3 },
        armL: "down", armR: "salute", prop: { variant: "flag", x: 0, y: 0 },
        fx: { art: "sparkles", y: -2, opacity: 1 },
      },
    ], { settleProp: false, settleHead: "normal" }),
  ],
});

// ============================================================================
// 7. 咖啡师 (女) — 拉花拉出猫 / 咖啡豆蹦迪 / 圣光手冲壶 / 奶泡变云朵 / 浓缩瞬间醒
// ============================================================================

const baristaRig = () => buildCharacterRig({
  gender: "female",
  hairStyle: "bun",
  eyeStyle: "sparkle",
  coat: "cafe",
  boots: "brown",
  hatKind: "barista",
  hatFn(g) {
    // Chic café headband + cream trim + tiny golden coffee-bean clasp
    fill(g, 19, 12, 26, 4, "A");
    fill(g, 20, 12, 10, 2, "a");
    fill(g, 19, 15, 26, 1, "W");
    fill(g, 39, 12, 4, 3, "Y");
    px(g, 40, 13, "B");
  },
  extraTorso(g) {
    // Cozy embroidered latte heart & brass apron clasps
    fill(g, 25, 39, 2, 2, "Y"); fill(g, 37, 39, 2, 2, "Y");
    stamp(g, 30, 43, ["P.P", "PPP", ".P."]);
  },
  props: {
    default: partPatch(23, 19, [
      ".bBb.",
      "WWWWw",
      "WWWWw",
      ".WWW.",
    ]),
    pitcher: partPatch(22, 18, [
      "..GGg.",
      ".GWWGg",
      ".GWWG.",
      "..GGG.",
    ]),
    catLatte: partPatch(21, 14, [
      ".W...W.",
      ".WWWWW.",
      ".WEWEW.",
      ".WPWPW.",
      "WWWWWWw",
      "WWWWWWw",
      ".WWWWW.",
    ]),
    grinder: partPatch(22, 16, [
      "..YY..",
      "..gg..",
      "bBBBBb",
      "BKKKKB",
      "BBBBBB",
    ]),
    kettle: partPatch(21, 17, [
      "...gg..",
      "g.GGGG.",
      "ggGWWGg",
      "..GGGG.",
    ]),
    espressoCup: partPatch(23, 20, [
      "KKK.",
      "WWWw",
      ".WW.",
    ]),
  },
});

const DANCING_BEANS_FX_1 = {
  ox: 14, oy: 12, is2x: true,
  lines: [
    "..BB............BB..",
    ".BKB............BKB.",
    "....................",
    "......BB....BB......",
    ".....BKB....BKB.....",
  ],
};

const DANCING_BEANS_FX_2 = {
  ox: 14, oy: 10, is2x: true,
  lines: [
    "......BB....BB......",
    ".....BKB....BKB.....",
    "....................",
    "..BB............BB..",
    ".BKB............BKB.",
  ],
};

const barista = () => makeRiggedSprite({
  id: "barista",
  name: "咖啡师",
  gender: "female",
  palette: makePalette(SKIN.peach, { H: "#4d2f23", h: "#7d4f3d", k: "#26150f" }),
  buildRig: baristaRig,
  buildAnimations: () => [
    // 1. 拉花拉出猫 — Pours steamed milk → foam rises into a 3D waving pixel cat → heart-eyes!
    storyClip("latte", "拉花拉出猫", [
      {
        ms: 450, hold: 450, angle: "side", facing: "right",
        head: { variant: "calm", rot: 4 },
        armL: "forwardLow", armR: { variant: "forwardHigh", rot: -8 },
        prop: { variant: "pitcher", y: -2, rot: -10 },
      },
      {
        ms: 620, hold: 600, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { rot: 3 }, head: { variant: "blink", rot: 8 },
        armL: "forward", armR: { variant: "forward", rot: 12 },
        prop: { variant: "pitcher", x: 1, y: 0, rot: 18 },
        fx: { art: "bubbles", x: 4, y: 12, opacity: 0.85 },
      },
      {
        ms: 620, hold: 600, ease: "easeOutCubic", angle: "side", facing: "right",
        body: { y: -1, rot: -2 }, head: { variant: "shock", rot: -6 },
        armL: "forward", armR: "mid",
        prop: { variant: "catLatte", y: 0, sx: 0.95, sy: 0.95 },
        fx: { art: "sparkle", x: 12, y: 6, opacity: 1 },
      },
      {
        ms: 620, hold: 1150, ease: "easeOutBack", angle: "front", facing: "right",
        body: { y: -2, rot: 0 }, head: { variant: "heart", rot: -5 },
        armL: { variant: "highOut", rot: -8 }, armR: { variant: "forwardHigh", rot: 4 },
        prop: { variant: "catLatte", x: 0, y: -3, sx: 1.06, sy: 1.06 },
        fx: { art: "cat", x: 0, y: -10, rot: -6, opacity: 1 },
        fx2: { art: "hearts", y: -3, opacity: 1 },
      },
      {
        ms: 650, hold: 850, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: 0 }, head: { variant: "bliss", rot: 4 },
        armL: "down", armR: "mid",
        prop: { variant: "catLatte", y: -1 },
        fx: { art: "sparkles", y: -2, opacity: 0.9 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 2. 咖啡豆蹦迪 — Grinds beans → lively beans hop in rhythm → catches all in cup → smug wink!
    storyClip("grind", "咖啡豆蹦迪", [
      {
        ms: 450, hold: 450, angle: "side", facing: "right",
        head: { variant: "happy", rot: 3 },
        armL: "forward", armR: { variant: "forwardHigh", rot: -10 },
        prop: { variant: "grinder", y: 0 },
      },
      {
        ms: 600, hold: 550, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { rot: 4 }, head: { variant: "calm", rot: 5 },
        armL: "forward", armR: { variant: "forwardLow", rot: 14 },
        prop: { variant: "grinder", y: 1, rot: 6 },
        fx: { ...DANCING_BEANS_FX_1, y: 0, opacity: 0.95 },
        fx2: { art: "note", x: 2, y: -2, opacity: 0.9 },
      },
      {
        ms: 620, hold: 650, ease: "easeOutBack", angle: "side", facing: "right",
        body: { y: -2, rot: -4 }, head: { variant: "starry", rot: -6 },
        armL: "forward", armR: { variant: "up", rot: -10 },
        prop: { variant: "grinder", y: -1, rot: -6 },
        fx: { ...DANCING_BEANS_FX_2, y: -4, opacity: 1 },
        fx2: { art: "notes", y: -2, opacity: 1 },
      },
      {
        ms: 680, hold: 1100, ease: "easeOutBack", angle: "front", facing: "right",
        body: { y: -2, rot: 0 }, head: { variant: "smug", rot: 4 },
        armL: "lowOut", armR: { variant: "up", rot: 4 },
        prop: { variant: "default", y: -4, rot: -6 },
        fx: { art: "sparkles", y: -2, opacity: 1 },
        fx2: { art: "notes", y: -4, opacity: 0.9 },
      },
      {
        ms: 620, hold: 850, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: 0 }, head: { variant: "wink", rot: -4 },
        armL: "down", armR: "mid",
        prop: { variant: "default", y: 0 },
        fx: { art: "sparkle", x: 10, y: 2, opacity: 0.9 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 3. 圣光手冲壶 — Zen pour-over → golden sunlit aroma lifts mug like sacred relic → graceful bow
    storyClip("serve", "圣光手冲壶", [
      {
        ms: 480, hold: 520, angle: "back", facing: "right",
        head: "calm", armL: "forward", armR: "forwardHigh",
        prop: { variant: "kettle", y: -2 },
        fx: { art: "sparkle", x: 0, y: 0, opacity: 0.7 },
      },
      {
        ms: 680, hold: 650, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { rot: 4 }, head: { variant: "blink", rot: 6 },
        armL: "forwardLow", armR: { variant: "forward", rot: 12 },
        prop: { variant: "kettle", x: 1, y: -1, rot: 16 },
        fx: { art: "aura", y: 2, opacity: 0.85 },
      },
      {
        ms: 620, hold: 580, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: -1, rot: 0 }, head: { variant: "starry", rot: -3 },
        armL: "mid", armR: "mid",
        prop: { variant: "default", x: 0, y: -3 },
        fx: { art: "aura", x: 0, y: 0, opacity: 0.95 },
      },
      {
        ms: 650, hold: 1150, ease: "easeOutBack", angle: "front", facing: "right",
        body: { y: -2, rot: 0 }, head: { variant: "bliss", rot: -4 },
        armL: { variant: "highOut", rot: -8 }, armR: { variant: "highOut", rot: 8 },
        shadow: "shrink",
        prop: { variant: "default", x: 0, y: -7, sx: 1.08, sy: 1.08 },
        fx: { art: "halo", x: 0, y: -2, opacity: 1 },
        fx2: { art: "aura", x: 0, y: 0, opacity: 0.95 },
      },
      {
        ms: 650, hold: 850, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: 1, rot: 5 }, head: { variant: "happy", rot: 6 },
        armL: "forwardLow", armR: "forward",
        prop: { variant: "default", x: 0, y: -1 },
        fx: { art: "sparkles", y: -2, opacity: 1 },
        fx2: { art: "heart", x: 10, y: -2, opacity: 0.9 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 4. 奶泡变云朵 — Froths milk → giant fluffy foam cloud floats onto head as cloud hat → blissful giggle
    storyClip("foam", "奶泡变云朵", [
      {
        ms: 450, hold: 450, angle: "side", facing: "right",
        head: { variant: "happy", rot: 4 },
        armL: "forward", armR: "mid",
        prop: { variant: "pitcher", y: 0 },
      },
      {
        ms: 600, hold: 600, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { rot: -3 }, head: { variant: "calm", rot: -4 },
        armL: "forward", armR: { variant: "forwardHigh", rot: -8 },
        prop: { variant: "pitcher", y: -2, rot: -10 },
        fx: { art: "cloud", x: 12, y: 18, sx: 0.55, sy: 0.55, opacity: 0.95 },
      },
      {
        ms: 680, hold: 680, ease: "easeOutBack", angle: "front", facing: "right",
        body: { y: -1 }, head: { variant: "shock", rot: -6 },
        armL: "highOut", armR: "highOut", legL: "halfWide", legR: "halfWide",
        prop: { variant: "default", y: 0 },
        fx: { art: "cloud", x: 0, y: 2, sx: 1.0, sy: 1.0, opacity: 1 },
      },
      {
        ms: 620, hold: 1150, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: 1, sx: 1.03, sy: 0.97 }, head: { variant: "bliss", rot: 5 },
        armL: "mid", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "default", y: 0 },
        fx: { art: "cloud", x: 0, y: 5, sx: 1.08, sy: 1.05, opacity: 1 },
        fx2: { art: "hearts", y: -3, opacity: 0.95 },
      },
      {
        ms: 620, hold: 800, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: 0 }, head: { variant: "wink", rot: -4 },
        armL: "down", armR: "salute",
        prop: { variant: "default", y: 0 },
        fx: { art: "cloud", x: 0, y: -4, sx: 0.9, sy: 0.9, opacity: 0.6 },
        fx2: { art: "sparkles", y: -2, opacity: 0.95 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 5. 浓缩瞬间醒 — Sleepy yawn → sips espresso → starry lightning halo awakening → calm nod
    storyClip("espresso", "浓缩瞬间醒", [
      {
        ms: 480, hold: 650, angle: "front", facing: "right",
        body: { y: 2, sx: 1.03, sy: 0.95 }, head: { variant: "sleepy", rot: 8 },
        armL: "down", armR: "forwardLow",
        prop: { variant: "espressoCup", y: 1 },
        fx: { art: "zzz", x: 0, y: -1, opacity: 0.95 },
      },
      {
        ms: 620, hold: 600, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: 0, rot: -3 }, head: { variant: "blink", rot: -6 },
        armL: "down", armR: { variant: "salute", rot: 8 },
        prop: { variant: "espressoCup", x: -8, y: -10, rot: -24 },
      },
      {
        ms: 500, hold: 1150, ease: "easeOutBack", angle: "front", facing: "right",
        body: { y: -5, sx: 0.96, sy: 1.06 }, head: { variant: "starry", rot: 0 },
        armL: { variant: "up", rot: -10 }, armR: { variant: "up", rot: 10 },
        legL: "wide", legR: "wide", shadow: "shrink", prop: false,
        fx: { art: "lightning", x: 0, y: -2, sx: 1.15, sy: 1.15, opacity: 1 },
        fx2: { art: "sparkles", y: -3, opacity: 1 },
      },
      {
        ms: 650, hold: 850, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: 0, rot: 0 }, head: { variant: "smug", rot: 4 },
        armL: "down", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "default", y: 0 },
        fx: { art: "halo", x: 0, y: -1, opacity: 0.95 },
      },
      {
        ms: 580, hold: 750, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: 0 }, head: { variant: "happy", rot: -3 },
        armL: "down", armR: "down", prop: { variant: "default", y: 0 },
        fx: { art: "sparkle", x: 10, y: 0, opacity: 0.85 },
      },
    ], { settleProp: "default", settleHead: "normal" }),
  ],
});

// ============================================================================
// 8. 侦探 (男) — 放大镜找猫 / 真相只有一个 / 问号排排站 / 泡泡烟斗术 / 秒戴假胡子
// ============================================================================

const detectiveHat = (g) => {
  stamp2x(g, 7, 2, [
    "....bbbbbbbb....",
    "...bBbbbbbbBb...",
    "...ddAAAAAAdd...",
    ".BbbbbbbbbbbbbB.",
  ]);
  // Cute top crown button
  fill(g, 30, 3, 4, 2, "B");
};

const detectiveRig = () => buildCharacterRig({
  gender: "male",
  hairStyle: "sidepart",
  eyeStyle: "crisp",
  coat: "trench",
  boots: "brown",
  hatKind: "detective",
  extraHeadKinds: ["disguise"],
  hatFn: detectiveHat,
  extraTorso(g) {
    // Classic double-breasted trench coat buttons & detective lapel badge
    fill(g, 26, 39, 2, 2, "K"); fill(g, 36, 39, 2, 2, "K");
    fill(g, 26, 46, 2, 2, "K"); fill(g, 36, 46, 2, 2, "K");
    fill(g, 24, 36, 3, 2, "Y");
  },
  extraHeads(normal) {
    const disguise = clone(normal);
    // Cool dark shades + flamboyant curly handlebar mustache!
    stamp2x(disguise, 9, 10, ["OOOOO..OOOOO", "OWOOO..OWOOO", ".OOO....OOO."], false);
    stamp2x(disguise, 9, 14, [
      "..KKKKKKKKKK..",
      "KKKkkKKKKkkKKK",
      "K..KKKKKKKK..K",
    ]);
    return { disguise };
  },
  props: {
    default: partPatch(23, 17, [
      ".YYY.",
      "YCCWY",
      "YCCCY",
      ".YYY.",
      "B....",
    ]),
    bigLens: partPatch(16, 10, [
      "..YYYYYY..",
      ".YCCWWCCY.",
      "YCCWWWWCCY",
      "YCCCWWCCCY",
      ".YCCCCCCY.",
      "..YYYYYY..",
      ".B........",
    ]),
    hatFloat: partPatch(8, 0, [
      "..bbbbbbbb..",
      ".ddAAAAAAdd.",
      "BbbbbbbbbbbB",
    ]),
    notebook: partPatch(22, 17, [
      "BBBBBB",
      "BWWWWB",
      "BWgYgB",
      "BWWWWB",
      "BBBBBB",
    ]),
    pipe: partPatch(19, 14, [
      "BBB..",
      "..BB.",
      "...bB",
    ]),
  },
});

const TRIPLE_QUESTION_FX = {
  ox: 14, oy: 2, is2x: false,
  lines: [
    ".YYYY.....YYYY.....YYYY.",
    "YY..YY...YY..YY...YY..YY",
    "....YY.......YY.......YY",
    "..YYY......YYY......YYY.",
    "..YY.......YY.......YY..",
    "........................",
    "..YY.......YY.......YY..",
  ],
};

const PAWPRINT_FX = {
  ox: 42, oy: 48, is2x: false,
  lines: [
    ".P.P.P.",
    "P.....P",
    "..PPP..",
    ".PPPPP.",
    "..PPP..",
  ],
};

const detective = () => makeRiggedSprite({
  id: "detective",
  name: "侦探",
  gender: "male",
  palette: makePalette(SKIN.peach, { H: "#4a3328", h: "#755240", k: "#291b14" }),
  buildRig: detectiveRig,
  buildAnimations: () => [
    // 1. 放大镜找猫 — Peers through giant lens → spots pawprints → tiny cat peeks out → blushes with heart-eyes!
    storyClip("inspect", "放大镜找猫", [
      {
        ms: 450, hold: 450, angle: "side", facing: "right",
        body: { y: 2, rot: 6 }, head: { variant: "calm", rot: 8 },
        armL: "back", armR: "forwardLow", legL: "halfCrouch", legR: "halfCrouch",
        prop: { variant: "default", y: 3, rot: 10 },
      },
      {
        ms: 620, hold: 650, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { x: 1, y: 1, rot: 8 }, head: { variant: "deadpan", rot: 6 },
        torso: "leanR1", armL: "back", armR: "forward",
        legL: "stand", legR: "halfWide",
        prop: { variant: "bigLens", x: 0, y: 0 },
        fx: { ...PAWPRINT_FX, opacity: 0.95 },
      },
      {
        ms: 600, hold: 750, ease: "easeOutBack", angle: "side", facing: "right",
        body: { x: -2, y: 0, rot: -5 }, head: { variant: "shock", rot: -6 },
        armL: "lowOut", armR: "mid",
        prop: { variant: "default", y: -2 },
        fx: { art: "cat", x: 2, y: 4, opacity: 1 },
        fx2: { art: "exclaim", x: -4, y: -2, opacity: 1 },
      },
      {
        ms: 680, hold: 1150, ease: "easeOutBack", angle: "front", facing: "right",
        body: { x: 0, y: -1, rot: 0 }, head: { variant: "heart", rot: 5 },
        armL: "forward", armR: "forward",
        prop: { variant: "default", x: 0, y: 0 },
        fx: { art: "cat", x: 2, y: 0, rot: -5, opacity: 1 },
        fx2: { art: "hearts", y: -3, opacity: 1 },
      },
      {
        ms: 620, hold: 800, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: 0 }, head: { variant: "bliss", rot: -3 },
        armL: "down", armR: "mid",
        prop: { variant: "notebook", y: 0 },
        fx: { art: "heart", x: 10, y: 0, opacity: 0.9 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 2. 真相只有一个 — Back-view deep thought → dramatic turn + iconic finger point + anime glint → smug hat settle
    storyClip("aha", "真相只有一个", [
      {
        ms: 480, hold: 650, angle: "back", facing: "right",
        body: { y: 0 }, head: { variant: "calm", rot: -4 },
        armL: "back", armR: "back", prop: false,
      },
      {
        ms: 600, hold: 650, ease: "easeOutBack", angle: "back", facing: "right",
        body: { y: -1 }, head: { variant: "starry", rot: 4 },
        armL: "down", armR: "mid", prop: false,
        fx: { art: "lightbulb", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 680, hold: 1150, ease: "easeOutBack", angle: "front", facing: "right",
        body: { y: -2, rot: -4 }, head: { variant: "hatlessShock", rot: 4 },
        torso: "leanL1", armL: "back", armR: { variant: "up", rot: -6 },
        legL: "wide", legR: "stand",
        prop: { variant: "hatFloat", y: -4, rot: -8 },
        fx: { art: "glint", x: 0, y: 0, opacity: 1 },
        fx2: { art: "exclaim", x: 12, y: -2, opacity: 1 },
      },
      {
        ms: 620, hold: 780, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: 0, rot: 2 }, head: { variant: "smug", rot: -5 },
        torso: "normal", armL: "back", armR: "salute",
        legL: "stand", legR: "stand",
        prop: { variant: "default", y: 0 },
        fx: { art: "sparkles", y: -2, opacity: 0.95 },
      },
      {
        ms: 560, hold: 700, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: 0, rot: 0 }, head: { variant: "wink", rot: 3 },
        armL: "down", armR: "mid", prop: { variant: "default", y: 0 },
        fx: { art: "sparkle", x: -10, y: 2, opacity: 0.9 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 3. 问号排排站 — Looks left/right → yellow ??? queue up overhead → snaps fingers turning all to ! → starry
    storyClip("clues", "问号排排站", [
      {
        ms: 480, hold: 550, angle: "side", facing: "left",
        body: { x: -1 }, head: { variant: "calm", rot: 5 },
        armL: "down", armR: "mid", prop: { variant: "notebook", y: 0 },
        fx: { art: "question", x: -4, y: -1, opacity: 0.95 },
      },
      {
        ms: 720, hold: 800, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { x: 1, rot: 3 }, head: { variant: "sweat", rot: -5 },
        armL: "mid", armR: "salute", prop: { variant: "notebook", y: 0 },
        fx: { ...TRIPLE_QUESTION_FX, y: -1, opacity: 1 },
      },
      {
        ms: 650, hold: 1150, ease: "easeOutBack", angle: "front", facing: "right",
        body: { x: 0, y: -3, rot: 0 }, head: { variant: "starry", rot: 0 },
        armL: { variant: "highOut", rot: -8 }, armR: { variant: "up", rot: 8 },
        shadow: "shrink", prop: { variant: "notebook", y: -2 },
        fx: { art: "exclaim", x: 0, y: -3, sx: 1.2, sy: 1.2, opacity: 1 },
        fx2: { art: "sparkles", y: -2, opacity: 1 },
      },
      {
        ms: 620, hold: 850, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: 0 }, head: { variant: "smug", rot: 4 },
        armL: "forward", armR: "mid", prop: { variant: "notebook", y: 0 },
        fx: { art: "check", x: 12, y: 2, sx: 0.75, sy: 0.75, opacity: 1 },
      },
      {
        ms: 580, hold: 700, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: 0 }, head: { variant: "wink", rot: -3 },
        armL: "down", armR: "down", prop: { variant: "default", y: 0 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 4. 泡泡烟斗术 — Puffs pipe solemnly → iridescent soap bubbles float up → deadpan pride popping one!
    storyClip("pipe", "泡泡烟斗术", [
      {
        ms: 480, hold: 500, angle: "side", facing: "right",
        head: { variant: "blink", rot: -4 },
        armL: "back", armR: "salute", prop: { variant: "pipe", y: 0 },
      },
      {
        ms: 620, hold: 620, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { rot: -3 }, head: { variant: "deadpan", rot: -6 },
        armL: "back", armR: "mid", prop: { variant: "pipe", y: 0 },
        fx: { art: "bubble", x: 2, y: 4, sx: 0.85, sy: 0.85, opacity: 0.95 },
      },
      {
        ms: 680, hold: 1150, ease: "easeOutCubic", angle: "side", facing: "right",
        body: { rot: -2 }, head: { variant: "deadpan", rot: -4 },
        armL: "back", armR: "salute", prop: { variant: "pipe", y: -1 },
        fx: { art: "bubbles", x: 4, y: -3, sx: 1.08, sy: 1.08, opacity: 1 },
        fx2: { art: "bubble", x: -6, y: -4, sx: 1.1, sy: 1.1, opacity: 0.9 },
      },
      {
        ms: 560, hold: 750, ease: "easeOutBack", angle: "side", facing: "right",
        body: { rot: 3 }, head: { variant: "smug", rot: 4 },
        armL: "down", armR: { variant: "highOut", rot: -10 },
        prop: { variant: "pipe", y: 0 },
        fx: { art: "sparkle", x: 12, y: -2, sx: 1.15, sy: 1.15, opacity: 1 },
      },
      {
        ms: 650, hold: 850, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { rot: 0 }, head: { variant: "wink", rot: 4 },
        armL: "down", armR: "down", prop: { variant: "default", y: 0 },
        fx: { art: "bubbles", x: 2, y: -6, opacity: 0.7 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 5. 秒戴假胡子 — Back-view coat swirl + smoke puff → emerges in giant mustache & shades → cheeky wink!
    storyClip("disguise", "秒戴假胡子", [
      {
        ms: 480, hold: 550, angle: "back", facing: "right",
        head: "calm", armL: "mid", armR: "mid", prop: false,
      },
      {
        ms: 600, hold: 550, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { rot: 6 }, head: "blink",
        armL: "highOut", armR: "highOut", legL: "wide", legR: "wide", prop: false,
        fx: { art: "smoke", x: 0, y: 6, sx: 1.15, sy: 1.15, opacity: 1 },
      },
      {
        ms: 650, hold: 1200, ease: "easeOutBack", angle: "front", facing: "right",
        body: { y: -1, rot: 0 }, head: { variant: "disguise", rot: -4 },
        armL: "back", armR: "salute", legL: "stand", legR: "stand",
        prop: { variant: "default", y: 0 },
        fx: { art: "sparkles", y: -2, opacity: 1 },
        fx2: { art: "glint", x: 0, y: 2, opacity: 0.9 },
      },
      {
        ms: 620, hold: 750, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: 0, rot: 5 }, head: { variant: "disguise", rot: 6 },
        armL: "lowOut", armR: "mid", prop: { variant: "default", y: 0 },
        fx: { art: "sparkle", x: -10, y: 2, opacity: 0.9 },
      },
      {
        ms: 620, hold: 850, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: 0, rot: 0 }, head: { variant: "wink", rot: -4 },
        armL: "down", armR: "down", prop: { variant: "default", y: 0 },
        fx: { art: "sparkles", y: -2, opacity: 0.85 },
      },
    ], { settleProp: "default", settleHead: "normal" }),
  ],
});

// ============================================================================
// 9. 音乐家 (女) — 吉他弹飞音 / 耳机摇摆魂 / 电吉他召唤 / 飙高音震云 / 节奏摇摇乐
// ============================================================================

const musicianRig = () => buildCharacterRig({
  gender: "female",
  hairStyle: "wavy",
  eyeStyle: "sparkle",
  coat: "jacket",
  boots: "dark",
  hatKind: "headphones",
  hatFn(g) {
    // Sleek studio headphones with glowing accent ear-cups & crisp white specular highlight
    stamp2x(g, 8, 4, [
      "...aaAAAAAAaa...",
      "..AA........AA..",
      ".AA..........AA.",
      "AA............AA",
      "aA............Aa",
      "dd............dd",
    ]);
    px(g, 18, 17, "W"); px(g, 45, 17, "W");
    fill(g, 17, 19, 2, 3, "C"); fill(g, 45, 19, 2, 3, "C");
  },
  extraTorso(g) {
    // Cropped rockstar jacket zipper, star lapel pin & neon tee stripe
    fill(g, 28, 36, 1, 13, "G"); fill(g, 35, 36, 1, 13, "G");
    fill(g, 30, 41, 4, 2, "M");
    fill(g, 24, 38, 2, 2, "Y");
  },
  props: {
    default: partPatch(9, 18, [
      ".........gGG",
      "......aaAG..",
      "....aaAYAA..",
      "...aAAWAAA..",
      "....ddAAd...",
    ]),
    guitarHigh: partPatch(8, 15, [
      "..........gG",
      ".......aaAG.",
      ".....aaAYAA.",
      "....aAAWAAA.",
      ".....ddAAd..",
    ]),
    mic: partPatch(22, 14, [
      ".WW.",
      "WGGW",
      ".gg.",
      "..g.",
      "..g.",
    ]),
  },
});

const musician = () => makeRiggedSprite({
  id: "musician",
  name: "音乐家",
  gender: "female",
  palette: makePalette(SKIN.fair, { H: "#2c2b5e", h: "#5b59a8", k: "#171636" }),
  buildRig: musicianRig,
  buildAnimations: () => [
    // 1. 吉他弹飞音 — Smooth guitar strum → colorful notes lift her gently off ground like balloons → joyful land
    storyClip("strum", "吉他弹飞音", [
      {
        ms: 450, hold: 450, angle: "side", facing: "right",
        head: { variant: "blink", rot: 4 },
        armL: "forward", armR: "forwardLow",
        prop: { variant: "default", y: 0 },
        fx: { art: "note", x: 0, y: 2, opacity: 0.85 },
      },
      {
        ms: 620, hold: 600, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { rot: -4 }, head: { variant: "happy", rot: -5 },
        armL: "forward", armR: { variant: "forwardHigh", rot: -10 },
        prop: { variant: "default", y: -1, rot: -6 },
        fx: { art: "notes", y: 0, opacity: 1 },
      },
      {
        ms: 720, hold: 1150, ease: "easeOutBack", angle: "side", facing: "right",
        body: { y: -7, rot: 4 }, head: { variant: "bliss", rot: -8 },
        armL: "forwardHigh", armR: { variant: "forward", rot: 8 },
        legL: "step", legR: "halfStep", shadow: "tiny",
        prop: { variant: "guitarHigh", y: -2, rot: -10 },
        fx: { art: "notes", y: -6, sx: 1.08, sy: 1.08, opacity: 1 },
        fx2: { art: "hearts", y: -3, opacity: 0.95 },
      },
      {
        ms: 700, hold: 900, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: -2, rot: 0 }, head: { variant: "starry", rot: 5 },
        armL: "up", armR: "up", legL: "stand", legR: "stand", shadow: "shrink",
        prop: { variant: "guitarHigh", y: -2 },
        fx: { art: "sparkles", y: -2, opacity: 1 },
        fx2: { art: "notes", y: -4, opacity: 0.9 },
      },
      {
        ms: 600, hold: 750, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: 0 }, head: { variant: "wink", rot: -4 },
        armL: "forward", armR: "forward", prop: { variant: "default", y: 0 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 2. 耳机摇摆魂 — Hands on headphones → smooth slow groove sway with glowing soundwaves → bliss!
    storyClip("bass", "耳机摇摆魂", [
      {
        ms: 450, hold: 450, angle: "front", facing: "right",
        head: { variant: "calm", rot: 0 },
        armL: "highOut", armR: "highOut", prop: false,
        fx: { art: "note", x: 0, y: 0, opacity: 0.85 },
      },
      {
        ms: 720, hold: 680, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { x: -2, y: 1, rot: -7 }, head: { variant: "blink", rot: -9 },
        torso: "leanL1", armL: { variant: "up", rot: -6 }, armR: { variant: "up", rot: 6 },
        legL: "halfWide", legR: "stand", prop: false,
        fx: { art: "music_bars", y: 2, opacity: 1 },
        fx2: { art: "soundwave", x: 2, y: -2, opacity: 0.95 },
      },
      {
        ms: 820, hold: 1100, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { x: 2, y: -1, rot: 7 }, head: { variant: "bliss", rot: 9 },
        torso: "leanR1", armL: { variant: "up", rot: -6 }, armR: { variant: "up", rot: 6 },
        legL: "stand", legR: "halfWide", prop: false,
        fx: { art: "music_bars", y: -2, sx: 1.06, sy: 1.08, opacity: 1 },
        fx2: { art: "notes", y: -3, opacity: 1 },
      },
      {
        ms: 720, hold: 850, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { x: 0, y: 0, rot: -3 }, head: { variant: "heart", rot: -4 },
        torso: "normal", armL: "mid", armR: "salute", legL: "stand", legR: "stand",
        prop: { variant: "default", y: 0 },
        fx: { art: "sparkles", y: -2, opacity: 0.95 },
      },
      {
        ms: 580, hold: 700, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: 0, rot: 0 }, head: { variant: "wink", rot: 3 },
        armL: "forward", armR: "forward", prop: { variant: "default", y: 0 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 3. 电吉他召唤 — Rock stance → summons mini lightning sparkles & star halo → cool bow!
    storyClip("solo", "电吉他召唤", [
      {
        ms: 450, hold: 480, angle: "front", facing: "right",
        body: { y: 1 }, head: { variant: "smug", rot: -4 },
        armL: "forward", armR: "forward", legL: "wide", legR: "wide",
        prop: { variant: "default", y: 0 },
      },
      {
        ms: 660, hold: 620, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { y: -1, rot: -5 }, head: { variant: "starry", rot: -6 },
        armL: "forwardHigh", armR: "up", legL: "wide", legR: "step",
        prop: { variant: "guitarHigh", y: -2, rot: -8 },
        fx: { art: "lightning", x: 8, y: 0, opacity: 0.95 },
      },
      {
        ms: 650, hold: 1150, ease: "easeOutBack", angle: "side", facing: "right",
        body: { y: -4, rot: 4 }, head: { variant: "starry", rot: -8 },
        armL: "up", armR: "up", legL: "step", legR: "kick", shadow: "shrink",
        prop: { variant: "guitarHigh", y: -4, rot: -14 },
        fx: { art: "lightning", x: 0, y: -3, sx: 1.15, sy: 1.15, opacity: 1 },
        fx2: { art: "halo", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 700, hold: 800, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: 1, rot: 6 }, head: { variant: "happy", rot: 6 },
        armL: "lowOut", armR: "forward", legL: "stand", legR: "stand", shadow: "keep",
        prop: { variant: "default", y: 0 },
        fx: { art: "stars", y: -2, opacity: 1 },
        fx2: { art: "sparkles", y: -2, opacity: 0.95 },
      },
      {
        ms: 560, hold: 680, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: 0, rot: 0 }, head: { variant: "wink", rot: -4 },
        armL: "forward", armR: "salute", prop: { variant: "default", y: 0 },
        fx: { art: "sparkle", x: 10, y: 0, opacity: 0.9 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 4. 飙高音震云 — Clears throat → holds operatic high note summoning starry cloud → shy blush!
    storyClip("mic", "飙高音震云", [
      {
        ms: 450, hold: 450, angle: "side", facing: "right",
        head: { variant: "blink", rot: 4 },
        armL: "down", armR: "mid", prop: { variant: "mic", y: 0 },
      },
      {
        ms: 600, hold: 550, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { y: -1, sx: 0.98, sy: 1.04 }, head: { variant: "calm", rot: -5 },
        armL: "mid", armR: "salute", prop: { variant: "mic", x: -1, y: -2 },
      },
      {
        ms: 620, hold: 1150, ease: "easeOutBack", angle: "side", facing: "right",
        body: { y: -2, rot: -6 }, head: { variant: "shout", rot: -10 },
        torso: "leanL1", armL: { variant: "up", rot: -10 }, armR: "salute",
        legL: "wide", legR: "stand",
        prop: { variant: "mic", x: -1, y: -3, rot: -8 },
        fx: { art: "soundwave", x: 4, y: 2, sx: 1.25, sy: 1.25, opacity: 1 },
        fx2: { art: "cloud", x: 0, y: -2, sx: 1.05, sy: 1.05, opacity: 1 },
      },
      {
        ms: 620, hold: 680, ease: "easeOutCubic", angle: "side", facing: "right",
        body: { y: 0, rot: 2 }, head: { variant: "sweat", rot: 6 },
        torso: "normal", armL: "forward", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "mic", y: 0 },
        fx: { art: "stars", y: -2, opacity: 0.95 },
      },
      {
        ms: 650, hold: 850, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: 0, rot: 0 }, head: { variant: "bliss", rot: -5 },
        armL: "forward", armR: "salute", prop: { variant: "mic", y: 0 },
        fx: { art: "hearts", y: -2, opacity: 0.9 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 5. 节奏摇摇乐 — Smooth rhythmic rock sway (zero twitch!) with glowing beat bars & notes → wink!
    storyClip("headbang", "节奏摇摇乐", [
      {
        ms: 450, hold: 480, angle: "side", facing: "left",
        body: { y: 1, rot: -4 }, head: { variant: "blink", rot: -6 },
        armL: "forward", armR: "forward", legL: "wide", legR: "wide",
        prop: { variant: "default", y: 0 },
        fx: { art: "music_bars", y: 2, opacity: 0.85 },
      },
      {
        ms: 700, hold: 650, ease: "easeInOutCubic", angle: "side", facing: "left",
        body: { y: -1, rot: 6 }, head: { variant: "smug", rot: 8 },
        torso: "leanR1", armL: "forwardHigh", armR: "mid", legL: "wide", legR: "wide",
        prop: { variant: "default", y: -1, rot: 6 },
        fx: { art: "music_bars", y: 0, opacity: 1 },
        fx2: { art: "note", x: -4, y: -2, opacity: 0.9 },
      },
      {
        ms: 720, hold: 680, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: 1, rot: -7 }, head: { variant: "starry", rot: -10 },
        torso: "leanL1", armL: "forward", armR: "up", legL: "wide", legR: "wide",
        prop: { variant: "guitarHigh", y: -1, rot: -8 },
        fx: { art: "notes", y: -2, opacity: 1 },
        fx2: { art: "music_bars", y: -1, opacity: 0.95 },
      },
      {
        ms: 680, hold: 1120, ease: "easeOutBack", angle: "front", facing: "right",
        body: { y: -3, rot: 6 }, head: { variant: "wink", rot: 8 },
        torso: "leanR1", armL: "up", armR: "up", legL: "wide", legR: "wide", shadow: "shrink",
        prop: { variant: "guitarHigh", y: -3, rot: 8 },
        fx: { art: "sparkles", y: -2, opacity: 1 },
        fx2: { art: "music_bars", y: -2, opacity: 1 },
      },
      {
        ms: 580, hold: 720, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: 0, rot: 0 }, head: { variant: "happy", rot: -3 },
        torso: "normal", armL: "forward", armR: "forward", legL: "stand", legR: "stand",
        prop: { variant: "default", y: 0 },
      },
    ], { settleProp: "default", settleHead: "normal" }),
  ],
});

// ============================================================================
// 10. 消防员 (男) — 水炮变彩虹 / 头盔迪斯科 / 浓烟里吃面 / 云梯摘星星 / 泡沫堆雪人
// ============================================================================

const firefighterRig = () => buildCharacterRig({
  gender: "male",
  hairStyle: "spiky",
  eyeStyle: "crisp",
  coat: "fire",
  boots: "dark",
  hatKind: "fire",
  hatFn(g) {
    // Sculpted gleaming fire helmet with curved front shield badge & highlight ridge
    stamp2x(g, 7, 2, [
      ".....yYYYYy.....",
      "...YYYYYYYYYY...",
      "..YYYYAWWAYYYY..",
      ".FYYYYAAAAYYYYF.",
    ]);
    px(g, 31, 6, "W"); px(g, 32, 6, "W");
  },
  extraTorso(g) {
    // Crisp high-vis neon-yellow glow strips + silver chest clasp
    fill(g, 22, 40, 20, 1, "y");
    fill(g, 22, 46, 20, 1, "y");
    fill(g, 30, 39, 4, 3, "G");
    fill(g, 31, 40, 2, 1, "W");
  },
  props: {
    default: partPatch(22, 20, [
      "gggYY",
      "GGGYY",
    ]),
    noodles: partPatch(21, 17, [
      "..b.b.",
      ".YYYY.",
      "RRRRRR",
      "WWWWWW",
      ".WWWW.",
    ]),
    extinguisher: partPatch(21, 16, [
      "..GGg",
      ".RRRR",
      ".RWWR",
      ".RRRR",
      ".rrrr",
    ]),
    ladder: partPatch(24, 3, [
      "G..G", "GGGG", "G..G", "GGGG", "G..G", "GGGG",
      "G..G", "GGGG", "G..G", "GGGG", "G..G", "GGGG",
    ]),
  },
  backProps: {
    ladder: partPatch(9, 1, [
      "GG..........GG", "GGGGGGGGGGGGGG", "GG..........GG", "GG..........GG",
      "GGGGGGGGGGGGGG", "GG..........GG", "GG..........GG", "GGGGGGGGGGGGGG",
      "GG..........GG", "GG..........GG", "GGGGGGGGGGGGGG", "GG..........GG",
      "GG..........GG", "GGGGGGGGGGGGGG", "GG..........GG", "GG..........GG",
      "GGGGGGGGGGGGGG", "GG..........GG", "GG..........GG", "GGGGGGGGGGGGGG",
      "GG..........GG", "GG..........GG", "GGGGGGGGGGGGGG", "GG..........GG",
      "GG..........GG", "GGGGGGGGGGGGGG", "GG..........GG",
    ], false),
  },
});

const WATER_ARC_FX = {
  ox: 44, oy: 28, is2x: false,
  lines: [
    "........cWWc..",
    ".....cCCWWCCc.",
    "..cCCWWWWWWCCc",
    "CCCWWCCCCCCc..",
    "cCCc..........",
  ],
};

const SIREN_DISCO_1 = {
  ox: 14, oy: 0, is2x: false,
  lines: [
    "RR....RR............CC....CC",
    "..RRRR................CCCC..",
    "....RR...RR......CC...CC....",
    ".........RR......CC.........",
  ],
};

const SIREN_DISCO_2 = {
  ox: 14, oy: 0, is2x: false,
  lines: [
    "CC....CC............RR....RR",
    "..CCCC................RRRR..",
    "....CC...CC......RR...RR....",
    ".........CC......RR.........",
  ],
};

const NOODLE_STEAM_FX = {
  ox: 42, oy: 18, is2x: false,
  lines: [
    "..W....W..",
    ".W......W.",
    "..W....W..",
    "...W..W...",
    "..W....W..",
  ],
};

const firefighter = () => makeRiggedSprite({
  id: "firefighter",
  name: "消防员",
  gender: "male",
  palette: makePalette(SKIN.warm, { H: "#2c221e", h: "#524039", k: "#16100e" }),
  buildRig: firefighterRig,
  buildAnimations: () => [
    // 1. 水炮变彩虹 — Aims fire hose → sparkling water arc paints gorgeous rainbow overhead → proud thumbs-up!
    storyClip("hose", "水炮变彩虹", [
      {
        ms: 450, hold: 480, angle: "side", facing: "right",
        body: { x: -1 }, head: { variant: "calm", rot: 3 },
        armL: "forward", armR: "forwardLow", legL: "wide", legR: "stand",
        prop: { variant: "default", y: 0 },
      },
      {
        ms: 620, hold: 640, ease: "easeOutCubic", angle: "side", facing: "right",
        body: { x: -3, rot: -5 }, head: { variant: "shout", rot: -4 },
        torso: "leanL1", armL: "forward", armR: "mid", legL: "wide", legR: "wide",
        prop: { variant: "default", x: -1, y: -1, rot: -10 },
        fx: { ...WATER_ARC_FX, opacity: 1 },
      },
      {
        ms: 680, hold: 1150, ease: "easeOutBack", angle: "side", facing: "right",
        body: { x: -2, rot: -3 }, head: { variant: "starry", rot: -8 },
        torso: "normal", armL: "forward", armR: "forwardHigh", legL: "wide", legR: "stand",
        prop: { variant: "default", x: 0, y: -2, rot: -16 },
        fx: { art: "rainbow", x: 0, y: 0, opacity: 1 },
        fx2: { art: "sparkles", y: -2, opacity: 1 },
      },
      {
        ms: 680, hold: 820, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { x: 0, y: 0, rot: 0 }, head: { variant: "happy", rot: 4 },
        armL: "down", armR: "salute", legL: "stand", legR: "stand",
        prop: { variant: "default", y: 0 },
        fx: { art: "rainbow", x: 0, y: -1, opacity: 0.95 },
        fx2: { art: "sparkle", x: 12, y: 2, opacity: 1 },
      },
      {
        ms: 560, hold: 680, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: 0 }, head: { variant: "wink", rot: -3 },
        armL: "down", armR: "mid", prop: { variant: "default", y: 0 },
        fx: { art: "rainbow", x: 0, y: -3, opacity: 0.6 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 2. 头盔迪斯科 — Helmet siren blinks red/cyan while striking calm disco poses → smug salute!
    storyClip("siren", "头盔迪斯科", [
      {
        ms: 450, hold: 500, angle: "front", facing: "right",
        head: { variant: "smug", rot: -3 },
        armL: "down", armR: "salute", prop: false,
        fx: { ...SIREN_DISCO_1, opacity: 0.95 },
      },
      {
        ms: 680, hold: 780, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { y: -1, rot: -5 }, head: { variant: "smug", rot: -6 },
        armL: { variant: "lowOut", rot: 8 }, armR: { variant: "up", rot: -8 },
        legL: "step", legR: "stand", prop: false,
        fx: { ...SIREN_DISCO_2, opacity: 1 },
        fx2: { art: "sparkles", y: 0, opacity: 0.95 },
      },
      {
        ms: 720, hold: 1100, ease: "easeOutBack", angle: "front", facing: "right",
        body: { y: -2, rot: 5 }, head: { variant: "wink", rot: 6 },
        armL: { variant: "up", rot: -8 }, armR: { variant: "lowOut", rot: 8 },
        legL: "stand", legR: "step", shadow: "shrink", prop: false,
        fx: { ...SIREN_DISCO_1, opacity: 1 },
        fx2: { art: "confetti", y: -2, opacity: 1 },
      },
      {
        ms: 620, hold: 750, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: -1, rot: -4 }, head: { variant: "starry", rot: -5 },
        armL: "highOut", armR: "highOut", legL: "halfWide", legR: "halfWide", prop: false,
        fx: { ...SIREN_DISCO_2, opacity: 1 },
        fx2: { art: "stars", y: -2, opacity: 0.95 },
      },
      {
        ms: 580, hold: 720, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: 0, rot: 0 }, head: { variant: "happy", rot: 3 },
        armL: "down", armR: "salute", legL: "stand", legR: "stand", prop: false,
        fx: { art: "sparkles", y: -2, opacity: 0.85 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 3. 浓烟里吃面 — Braves smoke puff from back → emerges calmly holding steaming noodles + bliss!
    storyClip("victory", "浓烟里吃面", [
      {
        ms: 480, hold: 550, angle: "back", facing: "right",
        body: { y: 0 }, head: "calm",
        armL: "down", armR: "mid", legL: "step", legR: "stand", prop: false,
        fx: { art: "smoke", x: 0, y: 6, sx: 0.85, sy: 0.85, opacity: 0.8 },
      },
      {
        ms: 650, hold: 600, ease: "easeInOutCubic", angle: "back", facing: "right",
        body: { y: 0, rot: 3 }, head: "calm",
        armL: "mid", armR: "highOut", legL: "stand", legR: "step", prop: false,
        fx: { art: "smoke", x: 0, y: 8, sx: 1.25, sy: 1.25, opacity: 1 },
      },
      {
        ms: 680, hold: 1200, ease: "easeOutBack", angle: "front", facing: "right",
        body: { y: 0, rot: 0 }, head: { variant: "deadpan", rot: 4 },
        armL: "forward", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "noodles", y: 0 },
        fx: { ...NOODLE_STEAM_FX, opacity: 1 },
        fx2: { art: "smoke", x: 0, y: -6, sx: 1.1, sy: 0.9, opacity: 0.45 },
      },
      {
        ms: 600, hold: 850, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: -1 }, head: { variant: "bliss", rot: -4 },
        armL: "down", armR: "salute",
        prop: { variant: "noodles", y: -1 },
        fx: { art: "hearts", y: -3, opacity: 0.95 },
        fx2: { ...NOODLE_STEAM_FX, y: -2, opacity: 0.9 },
      },
      {
        ms: 580, hold: 700, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: 0 }, head: { variant: "happy", rot: 3 },
        armL: "flex", armR: "flex", prop: { variant: "default", y: 0 },
        fx: { art: "sparkles", y: -2, opacity: 0.9 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 4. 云梯摘星星 — Climbs back ladder step-by-step → plucks twinkling star at top → waves from side!
    storyClip("ladder", "云梯摘星星", [
      {
        ms: 450, hold: 450, angle: "back", facing: "right",
        body: { y: 0 }, head: "calm",
        armL: "forwardHigh", armR: "forwardHigh", legL: "stand", legR: "stand",
        prop: false, backProp: { variant: "ladder", y: 0 },
        fx: { art: "star", x: 0, y: -2, opacity: 0.9 },
      },
      {
        ms: 620, hold: 520, ease: "easeInOutCubic", angle: "back", facing: "right",
        body: { y: -3 }, head: "calm",
        armL: "up", armR: "highOut", legL: "step", legR: "stand", shadow: "shrink",
        prop: false, backProp: { variant: "ladder", y: 3 },
        fx: { art: "star", x: 0, y: -2, rot: 8, opacity: 1 },
      },
      {
        ms: 650, hold: 550, ease: "easeInOutCubic", angle: "back", facing: "right",
        body: { y: -6 }, head: "starry",
        armL: "highOut", armR: "up", legL: "stand", legR: "step", shadow: "tiny",
        prop: false, backProp: { variant: "ladder", y: 6 },
        fx: { art: "star", x: 0, y: -1, rot: -6, sx: 1.1, sy: 1.1, opacity: 1 },
      },
      {
        ms: 620, hold: 1100, ease: "easeOutBack", angle: "side", facing: "right",
        body: { y: -6, rot: 3 }, head: { variant: "starry", rot: -5 },
        armL: "down", armR: "up", legL: "stand", legR: "stand", shadow: "tiny",
        prop: false, backProp: { variant: "ladder", y: 6 },
        fx: { art: "star", x: 8, y: 4, sx: 1.12, sy: 1.12, opacity: 1 },
        fx2: { art: "sparkles", y: -3, opacity: 1 },
      },
      {
        ms: 680, hold: 850, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: 0, rot: 0 }, head: { variant: "happy", rot: 4 },
        armL: "down", armR: "salute", legL: "stand", legR: "stand", shadow: "keep",
        prop: { variant: "default", y: 0 }, backProp: false,
        fx: { art: "stars", y: -2, opacity: 0.95 },
      },
    ], { settleProp: "default", settleHead: "normal" }),

    // 5. 泡沫堆雪人 — Sprays gentle white foam → piles into adorable mini snowman → proud salute!
    storyClip("extinguish", "泡沫堆雪人", [
      {
        ms: 450, hold: 480, angle: "side", facing: "right",
        head: { variant: "calm", rot: 3 },
        armL: "forward", armR: "salute", legL: "wide", legR: "stand",
        prop: { variant: "extinguisher", y: 0 },
        fx: { art: "sparkle", x: 10, y: 12, opacity: 0.85 },
      },
      {
        ms: 620, hold: 620, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { x: -2, rot: -4 }, head: { variant: "shout", rot: -3 },
        torso: "leanL1", armL: "forward", armR: "mid", legL: "wide", legR: "wide",
        prop: { variant: "extinguisher", x: -1, y: 0, rot: -6 },
        fx: { art: "cloud", x: 14, y: 20, sx: 0.7, sy: 0.75, opacity: 0.95 },
      },
      {
        ms: 660, hold: 1150, ease: "easeOutBack", angle: "side", facing: "right",
        body: { x: -2, rot: 2 }, head: { variant: "starry", rot: 4 },
        torso: "normal", armL: "down", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "extinguisher", y: 0 },
        fx: { art: "snowman", x: 4, y: 12, sx: 1.08, sy: 1.08, opacity: 1 },
        fx2: { art: "sparkles", y: -2, opacity: 1 },
      },
      {
        ms: 680, hold: 820, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { x: 0, y: 0, rot: 0 }, head: { variant: "wink", rot: -4 },
        armL: "down", armR: "salute",
        prop: { variant: "default", y: 0 },
        fx: { art: "snowman", x: 6, y: 12, opacity: 0.95 },
        fx2: { art: "hearts", y: -2, opacity: 0.9 },
      },
      {
        ms: 560, hold: 680, ease: "easeOutCubic", angle: "front", facing: "right",
        body: { y: 0 }, head: { variant: "happy", rot: 3 },
        armL: "down", armR: "mid", prop: { variant: "default", y: 0 },
        fx: { art: "snowman", x: 6, y: 12, opacity: 0.85 },
      },
    ], { settleProp: "default", settleHead: "normal" }),
  ],
});

export const ROLE_FACTORIES_2 = { astronaut, barista, detective, musician, firefighter };
export const ROLE_IDS_2 = Object.freeze(Object.keys(ROLE_FACTORIES_2));
