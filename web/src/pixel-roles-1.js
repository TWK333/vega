// Sculpted 64×64 pixel citizens (Shard 1: roles 1–5): coder, doctor, chef, artist, scientist.
// All 25 clips authored with `storyClip` for buttery-smooth 60fps skeletal animation (7.4–9.2s).

import {
  SKIN, blank, buildCharacterRig, clone, fill, kf, makePalette, makeRiggedSprite, partNative, px, stamp, storyClip,
} from "./pixel-rig.js";

// Shared custom FX sprites (reused across consecutive beats for smooth 60fps motion)
const FX_RED_BUG = {
  ox: 44, oy: 28, is2x: false,
  lines: [
    ".O....O.",
    "..RRRR..",
    ".RROORR.",
    "RRWROORR",
    ".RRRRRR.",
    "O.O..O.O",
  ],
};

const FX_DOCTOR_SCROLL_TEXT = {
  ox: 14, oy: 4, is2x: false,
  lines: [
    "..Y...Y....Y..Y...Y....Y..Y...Y..",
    ".Y.Y.Y.Y..Y.YY.Y.Y.Y..Y.YY.Y.Y.Y.",
    "Y...Y...YY......Y...YY......Y...Y",
    "....C....C...C.....C....C...C....",
    "..CC.CC.C.CC..CC.CC.C.CC..CC.CC..",
  ],
};

const FX_SNOW_PILE = {
  ox: 20, oy: 1, is2x: false,
  lines: [
    "......WWWWWWWWWW......",
    "...WWWWWWWWWWWWWWWW...",
    "..WWWWWwWWWWWWwWWWWW..",
    ".WWWWWWWWWWWWWWWWWWWW.",
    "..wwwwwwwwwwwwwwwwww..",
  ],
};

const FX_CAT_ON_HEAD = {
  ox: 24, oy: 4, is2x: false,
  lines: [
    ".WW..........WW.",
    "WWWW........WWWW",
    "WWWWWWWWWWWWWWWW",
    "WWWEWWWWWWWWWEWW",
    "WWWPWWWWWWWWWPWW",
    ".WWWWWWmmWWWWWW.",
    "..WWWWWWWWWWWW..",
    "...wwwwwwwwww...",
  ],
};

const FX_BUTTERFLY = {
  ox: 25, oy: 16, is2x: false,
  lines: [
    ".MMM......MMM.",
    "MMYMM....MMYMM",
    "MMWMM.OO.MMWMM",
    ".MMMM.OO.MMMM.",
    "..CCC.OO.CCC..",
    ".CCcC....CcCC.",
    "..CC......CC..",
  ],
};

const FX_MATH_RIVER = {
  ox: 6, oy: 3, is2x: false,
  lines: [
    "CCC..C...C....YYY....C.C...CCC....Y..",
    "C.....C.C....Y...Y..C...C..C.....YYY.",
    "CC.....C......YYY....CCC...CC.....Y..",
    "C.....C.C....Y.......C.C...C.........",
    "CCC..C...C...YYYYY...C.C...CCC..c.c..",
  ],
};

// ============================================================================
// 1. 程序员 (coder, male) — 键盘起火啦 / 咖啡升天 / 玄学求通过 / 蓝屏魂飞 / 橡皮鸭捉虫
// ============================================================================
const coderRig = () => buildCharacterRig({
  gender: "male",
  hairStyle: "spiky",
  eyeStyle: "glasses",
  coat: "hoodie",
  boots: "dark",
  extraTorso(g) {
    // Crisp tiny `</>` developer emblem on hoodie chest + neat white collar badge
    stamp(g, 27, 39, [
      ".c...W...c.",
      "c...W.....c",
      ".c.W.....c.",
    ]);
    fill(g, 36, 40, 3, 4, "W");
    fill(g, 37, 41, 1, 2, "C");
  },
  props: {
    default: partNative(20, 39, [
      ".gggggggggggggggggggggg.",
      "gGGGGGGGGGGGGGGGGGGGGGGg",
      "gGCCCCCCCCCCCCCCCCCCCCGg",
      "gGCWWCWWCVVVCWWCCCCCCCGg",
      "gGCCCCVVVCCCWWCVVVCCCCGg",
      "gGCWWCCCCCVVCCCWWCCCCCGg",
      "gGGGGGGGGGGGGGGGGGGGGGGg",
      ".gggggggggggggggggggggg.",
      "..gggggggggggggggggggg..",
    ]),
    laptopGreen: partNative(20, 39, [
      ".gggggggggggggggggggggg.",
      "gGGGGGGGGGGGGGGGGGGGGGGg",
      "gGVVVVVVVVVVVVVVVVVVVVGg",
      "gGVVVVVVVVVVVVWWVVVVVVGg",
      "gGVVVVWWVVVVWWVVVVVVVVGg",
      "gGVVVVVVWWWWVVVVVVVVVVGg",
      "gGGGGGGGGGGGGGGGGGGGGGGg",
      ".gggggggggggggggggggggg.",
      "..gggggggggggggggggggg..",
    ]),
    laptopFire: partNative(20, 39, [
      ".gggggggggggggggggggggg.",
      "gGGGGGGGGGGGGGGGGGGGGGGg",
      "gGFFYYYYFFRRFFYYYYFFFFGg",
      "gGFRRYYYYFFFFYYYYRRFFFGg",
      "gGFFFFYYYYYYYYYYFFFFFFGg",
      "gGRRFFFFYYYYYYFFFFRRFGGg",
      "gGGGGGGGGGGGGGGGGGGGGGGg",
      ".gggggggggggggggggggggg.",
      "..gggggggggggggggggggg..",
    ]),
    laptopBsod: partNative(20, 39, [
      ".gggggggggggggggggggggg.",
      "gGGGGGGGGGGGGGGGGGGGGGGg",
      "gGCCCCCCCCCCCCCCCCCCCCGg",
      "gGCCWCCWCCCCWWWWWCCCCCGg",
      "gGCCCCCCCCWCCCCCCWCCCCGg",
      "gGCCWWWWWCCCCCCCCCCCCCGg",
      "gGGGGGGGGGGGGGGGGGGGGGGg",
      ".gggggggggggggggggggggg.",
      "..gggggggggggggggggggg..",
    ]),
    marshmallowStick: partNative(36, 26, [
      "......WWWWWW......",
      ".....WWWWWWWW.....",
      ".....WWbbbbWW.....",
      "......bbbbbb......",
      ".......BB.........",
      "......BB..........",
      ".....BB...........",
      "....BB............",
      "...BB.............",
      "..BB..............",
      ".BB...............",
    ]),
    extinguisher: partNative(42, 31, [
      "....ggggg...",
      "...gg..gg...",
      "....RRRR....",
      "..RRRRRRRR..",
      "..RRWWRRRR..",
      "..RRWWRRRR..",
      "..RRRRRRRR..",
      "..RRrrrrRR..",
      "..RRrrrrRR..",
      "...rrrrrr...",
    ]),
    coffee: partNative(44, 34, [
      ".WWWWWWWW..",
      "WWBBBBBBWWw",
      "WWBBBBBBW.w",
      "WWWWMMWWWWw",
      "WWWWWWWWWW.",
      ".wwwwwwww..",
    ]),
    duck: partNative(43, 32, [
      "....YYYYYY....",
      "..YYYYYYYYYY..",
      ".YYYEYYYYYYFF.",
      ".YYYYYYYYYFFF.",
      "YYYYYYYYYY....",
      "YYYYyYYYYYYY..",
      ".YYYYYYYYYYY..",
      "..YYYYYYYYY...",
    ]),
  },
  sideProps: {
    default: partNative(38, 34, [
      "............gggg",
      "...........gGCCg",
      "..........gGCVGg",
      ".........gGCWCGg",
      "........gGCCVCGg",
      "gggggggggggggggg",
      ".GGGGGGGGGGGGGG.",
    ]),
    laptopGreen: partNative(38, 34, [
      "............gggg",
      "...........gGVVg",
      "..........gGVWGg",
      ".........gGVVWGg",
      "........gGVVVVGg",
      "gggggggggggggggg",
      ".GGGGGGGGGGGGGG.",
    ]),
    laptopFire: partNative(38, 34, [
      "............gggg",
      "...........gGFFg",
      "..........gGFYGg",
      ".........gGFRYGg",
      "........gGFFYFGg",
      "gggggggggggggggg",
      ".GGGGGGGGGGGGGG.",
    ]),
    marshmallowStick: partNative(36, 24, [
      "..........WWWWWW",
      ".........WWWWWWW",
      ".........WWbbbWW",
      "..........bbbbb.",
      "........BB......",
      ".......BB.......",
      "......BB........",
      ".....BB.........",
      "....BB..........",
      "...BB...........",
    ]),
    extinguisher: partNative(41, 30, [
      "...gggggg..",
      "..gg...gg..",
      "...RRRR....",
      ".RRRRRRRR..",
      ".RRWWRRRR..",
      ".RRRRRRRR..",
      ".RRrrrrRR..",
      "..rrrrrr...",
    ]),
  },
});

const CODER_SETTLE = { settleArmL: "forward", settleArmR: "forward", settleProp: "default" };

const coder = () => makeRiggedSprite({
  id: "coder",
  name: "程序员",
  gender: "male",
  palette: makePalette(SKIN.peach, { H: "#362823", h: "#664d43", k: "#1f1613" }),
  buildRig: coderRig,
  buildIdleKeyframe: () => kf({ armL: "forward", armR: "forward", prop: "default" }),
  buildAnimations: () => [
    // 1. 键盘起火啦 — 专注码字 → 键盘起火惊呆 → 淡定拿出棉花糖烤着吃 → 顺手灭火微笑
    storyClip("typing", "键盘起火啦", [
      {
        ms: 500, hold: 550, angle: "front",
        head: { variant: "calm", rot: 2 }, armL: "forward", armR: "forward",
        prop: "default",
      },
      {
        ms: 600, hold: 750, angle: "side", ease: "easeInOutCubic",
        head: { variant: "smug", rot: 5 }, torso: { variant: "leanR1", rot: 4 },
        armL: { variant: "forward", rot: -6 }, armR: { variant: "forwardHigh", rot: 6 },
        prop: "laptopGreen",
        fx: { art: "sparkles", x: 6, y: 12, opacity: 0.9 },
      },
      {
        ms: 520, hold: 820, angle: "side", ease: "easeOutBack",
        body: { x: -2, sx: 1.03, sy: 0.97 },
        head: { variant: "shock", rot: -10 }, torso: { variant: "leanL1", rot: -6 },
        armL: "highOut", armR: "highOut", legL: "halfWide", legR: "halfWide",
        prop: { variant: "laptopFire", y: -1 },
        fx: { art: "fire", x: 16, y: 4, sx: 1.15, sy: 1.15 },
        fx2: { art: "exclaim", x: 8, y: 0 },
      },
      {
        ms: 620, hold: 1180, angle: "side", ease: "easeInOutCubic",
        head: { variant: "deadpan", rot: 3 }, torso: { variant: "normal", rot: 2 },
        armL: "forwardLow", armR: { variant: "forward", rot: -5 },
        legL: "stand", legR: "stand",
        prop: { variant: "marshmallowStick", x: 2, y: 2, rot: -4 },
        fx: { art: "fire", x: 17, y: 8, sx: 1.05, sy: 1.05 },
        fx2: { art: "sparkle", x: 20, y: 14, opacity: 0.95 },
      },
      {
        ms: 580, hold: 950, angle: "side", ease: "easeInOutCubic",
        head: { variant: "bliss", rot: -4 }, torso: "normal",
        armL: "forwardLow", armR: { variant: "mid", rot: 4 },
        prop: { variant: "extinguisher", x: 0, y: 1 },
        fx: { art: "smoke", x: 14, y: 8, sx: 1.1, sy: 1.05, opacity: 0.92 },
        fx2: { art: "heart", x: 2, y: -2, opacity: 0.9 },
      },
      {
        ms: 650, hold: 900, angle: "front", ease: "easeOutCubic",
        head: { variant: "wink", rot: -4 }, torso: "normal",
        armL: "forward", armR: "forward",
        prop: "default",
        fx: { art: "sparkles", x: 0, y: -2, opacity: 0.95 },
      },
    ], { ...CODER_SETTLE, targetFrames: 27 }),

    // 2. 咖啡升天 — 犯困瘫软 → 吨吨喝咖啡 → 眼睛放光 → 顶着光环灵魂升空
    storyClip("coffee", "咖啡升天", [
      {
        ms: 520, hold: 780, angle: "side",
        body: { y: 1, sy: 0.96, sx: 1.03 },
        head: { variant: "sleepy", y: 1, rot: 12 }, torso: { variant: "leanR1", rot: 5 },
        armL: "down", armR: "down", legL: "halfCrouch", legR: "halfCrouch",
        prop: false,
        fx: { art: "zzz", x: 0, y: 2, opacity: 0.95 },
      },
      {
        ms: 600, hold: 720, angle: "side", ease: "easeInOutCubic",
        head: { variant: "calm", rot: 3 }, torso: "normal",
        armL: "down", armR: { variant: "forward", rot: -4 },
        legL: "stand", legR: "stand",
        prop: { variant: "coffee", x: 0, y: 1 },
        fx: { art: "smoke", x: 12, y: 10, sx: 0.65, sy: 0.65, opacity: 0.75 },
      },
      {
        ms: 560, hold: 820, angle: "side", ease: "easeInOutCubic",
        head: { variant: "bliss", rot: -12 }, torso: { variant: "leanL1", rot: -5 },
        armL: "back", armR: { variant: "salute", rot: -8 },
        prop: { variant: "coffee", x: -4, y: -8, rot: -24 },
        fx: { art: "sparkles", x: 4, y: 4, opacity: 0.85 },
      },
      {
        ms: 620, hold: 720, angle: "front", ease: "easeOutBack",
        body: { y: -2, sx: 0.98, sy: 1.04 },
        head: { variant: "starry", rot: 0 }, torso: "normal",
        armL: "highOut", armR: "highOut", legL: "stand", legR: "stand",
        prop: false, shadow: "shrink",
        fx: { art: "lightning", x: 0, y: -2, opacity: 1 },
        fx2: { art: "aura", x: 0, y: 4, opacity: 0.9 },
      },
      {
        ms: 680, hold: 1250, angle: "front", ease: "easeInOutCubic",
        body: { y: -8, rot: 0 },
        head: { variant: "starry", y: -1, rot: -4 }, torso: "normal",
        armL: { variant: "up", rot: -8 }, armR: { variant: "up", rot: 8 },
        legL: "halfStep", legR: "halfStep",
        prop: false, shadow: "tiny",
        fx: { art: "halo", x: 0, y: -4, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -4, opacity: 1 },
      },
      {
        ms: 650, hold: 850, angle: "front", ease: "easeOutCubic",
        body: { y: 0 },
        head: { variant: "smug", rot: 3 }, torso: "normal",
        armL: "down", armR: { variant: "mid", rot: -6 },
        legL: "stand", legR: "stand",
        prop: { variant: "coffee", x: 2, y: -2 },
        fx: { art: "stars", x: 0, y: -2, opacity: 0.9 },
      },
    ], { ...CODER_SETTLE, targetFrames: 27 }),

    // 3. 玄学求通过 — 紧张祈祷 → 背面朝圣仪式 → 屏幕爆绿+彩带狂欢
    storyClip("deploy", "玄学求通过", [
      {
        ms: 520, hold: 680, angle: "side",
        head: { variant: "sweat", rot: 6 }, torso: { variant: "leanR1", rot: 4 },
        armL: "forwardLow", armR: "forwardLow",
        prop: "default",
        fx: { art: "sweat", x: 0, y: 0 },
      },
      {
        ms: 600, hold: 900, angle: "front", ease: "easeInOutCubic",
        head: { variant: "bliss", rot: 8 }, torso: { variant: "normal", rot: 2 },
        armL: { variant: "forward", rot: 8 }, armR: { variant: "forward", rot: -8 },
        prop: { variant: "default", y: 2 },
        fx: { art: "aura", x: 0, y: 2, opacity: 0.85 },
      },
      {
        ms: 680, hold: 950, angle: "back", ease: "easeInOutCubic",
        body: { y: -2 },
        head: { variant: "starry", rot: -4 }, torso: "normal",
        armL: { variant: "up", rot: -10 }, armR: { variant: "up", rot: 10 },
        legL: "halfWide", legR: "halfWide",
        prop: false, shadow: "shrink",
        fx: { art: "sparkles", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 680, hold: 1200, angle: "front", ease: "easeOutBack",
        body: { y: -4, sx: 0.97, sy: 1.04 },
        head: { variant: "starry", rot: -5 }, torso: "normal",
        armL: "up", armR: "up", legL: "step", legR: "stand",
        prop: { variant: "laptopGreen", y: -2 }, shadow: "shrink",
        fx: { art: "check", x: 0, y: -3, sx: 1.15, sy: 1.15 },
        fx2: { art: "confetti", x: 0, y: -1, opacity: 1 },
      },
      {
        ms: 580, hold: 880, angle: "front", ease: "easeInOutCubic",
        body: { y: 0 },
        head: { variant: "happy", rot: 4 }, torso: "normal",
        armL: "forward", armR: "salute", legL: "stand", legR: "stand",
        prop: "laptopGreen",
        fx: { art: "stars", x: 0, y: -1, opacity: 0.95 },
      },
      {
        ms: 520, hold: 620, angle: "front", ease: "easeOutCubic",
        head: "wink", armL: "forward", armR: "forward",
        prop: "laptopGreen",
      },
    ], { ...CODER_SETTLE, targetFrames: 27 }),

    // 4. 蓝屏魂飞 — 自信回车 → 蓝屏石化 → 灵魂小幽灵飘出 → 淡定吸回灵魂
    storyClip("bsod", "蓝屏魂飞", [
      {
        ms: 500, hold: 650, angle: "side",
        head: { variant: "smug", rot: 4 }, torso: "leanR1",
        armL: "forward", armR: "forwardHigh",
        prop: "default",
      },
      {
        ms: 520, hold: 820, angle: "front", ease: "easeOutBack",
        body: { sx: 1.05, sy: 0.95 },
        head: { variant: "shock", rot: -4 }, torso: "normal",
        armL: "mid", armR: "mid", legL: "halfWide", legR: "halfWide",
        prop: "laptopBsod",
        fx: { art: "bsod", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 560, hold: 760, angle: "front", ease: "easeInOutCubic",
        body: { y: 2, sy: 0.95 }, petrify: true,
        head: { variant: "deadpan", y: 1, rot: 0 }, torso: "normal",
        armL: "down", armR: "down", legL: "halfCrouch", legR: "halfCrouch",
        prop: "laptopBsod",
        fx: { art: "ghost", x: 6, y: 10, sx: 0.75, sy: 0.75, opacity: 0.85 },
      },
      {
        ms: 680, hold: 1220, angle: "front", ease: "easeInOutCubic",
        body: { y: 2, sy: 0.95 }, petrify: true,
        head: { variant: "deadpan", y: 1, rot: -3 }, torso: "normal",
        armL: "down", armR: "down", legL: "halfCrouch", legR: "halfCrouch",
        prop: "laptopBsod",
        fx: { art: "ghost", x: 10, y: -4, sx: 1.05, sy: 1.05, opacity: 1 },
        fx2: { art: "sweat", x: -2, y: 0, opacity: 0.95 },
      },
      {
        ms: 650, hold: 780, angle: "front", ease: "easeInOutCubic",
        body: { y: 0 },
        head: { variant: "dizzy", rot: 6 }, torso: "normal",
        armL: "forwardLow", armR: "forwardLow", legL: "stand", legR: "stand",
        prop: "default",
        fx: { art: "ghost", x: 3, y: 8, sx: 0.55, sy: 0.55, opacity: 0.35 },
      },
      {
        ms: 560, hold: 820, angle: "front", ease: "easeOutCubic",
        head: { variant: "sweat", rot: -3 }, torso: "normal",
        armL: "forward", armR: "forward",
        prop: "default",
        fx: { art: "sweat", x: 0, y: 0, opacity: 0.9 },
      },
    ], { ...CODER_SETTLE, targetFrames: 27 }),

    // 5. 橡皮鸭捉虫 — 认真请教小黄鸭 → 发现小红Bug → 转向追击鸭鸭一敲爆彩星
    storyClip("debug", "橡皮鸭捉虫", [
      {
        ms: 520, hold: 760, angle: "side", facing: "right",
        head: { variant: "calm", rot: 6 }, torso: "leanR1",
        armL: "forwardLow", armR: "forward",
        prop: { variant: "duck", x: 0, y: 0 },
        fx: { art: "question", x: 8, y: 2 },
      },
      {
        ms: 540, hold: 800, angle: "side", facing: "right", ease: "easeOutBack",
        head: { variant: "shock", rot: -6 }, torso: "leanL1",
        armL: "mid", armR: "highOut",
        prop: { variant: "duck", x: -2, y: -4, rot: -10 },
        fx: { ...FX_RED_BUG, x: 4, y: 4 },
        fx2: { art: "exclaim", x: 2, y: 0 },
      },
      {
        ms: 680, hold: 950, angle: "side", facing: "left", ease: "easeInOutCubic",
        body: { x: -2 },
        head: { variant: "angry", rot: 5 }, torso: "leanR1",
        armL: "back", armR: { variant: "up", rot: -12 }, legL: "step", legR: "stand",
        prop: { variant: "duck", x: 0, y: -8, rot: -18 },
        fx: { ...FX_RED_BUG, x: -34, y: 2 },
      },
      {
        ms: 480, hold: 1050, angle: "side", facing: "left", ease: "easeOutBack",
        body: { x: -3, sx: 1.04, sy: 0.96 },
        head: { variant: "starry", rot: 4 }, torso: "leanR1",
        armL: "back", armR: { variant: "forward", rot: 14 }, legL: "wide", legR: "stand",
        prop: { variant: "duck", x: 2, y: 2, rot: 12 },
        fx: { art: "sparkles", x: -12, y: 12, sx: 1.1, sy: 1.1 },
        fx2: { art: "check", x: -10, y: -2 },
      },
      {
        ms: 650, hold: 1120, angle: "front", facing: "right", ease: "easeInOutCubic",
        body: { x: 0 },
        head: { variant: "wink", rot: -5 }, torso: "normal",
        armL: "forward", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "duck", x: -4, y: -1, rot: -6 },
        fx: { art: "hearts", x: 0, y: -2, opacity: 0.95 },
      },
      {
        ms: 520, hold: 600, angle: "front", ease: "easeOutCubic",
        head: "happy", armL: "forward", armR: "forward",
        prop: "default",
      },
    ], { ...CODER_SETTLE, targetFrames: 27 }),
  ],
});

// ============================================================================
// 2. 医生 (doctor, female) — 听诊蹦迪 / 天书狂草 / 巨型糖丸 / 爱之电击 / 续命吊瓶
// ============================================================================
const doctorRig = () => buildCharacterRig({
  gender: "female",
  hairStyle: "ponytail",
  eyeStyle: "sparkle",
  coat: "labcoat",
  hatKind: "nurse",
  torsoDetail: "stethoscope",
  boots: "white",
  hatFn(g) {
    stamp(g, 22, 6, [
      "....WWWWWWWWWWWW....",
      "..WWWWWWWWWWWWWWWW..",
      ".WWWWWWWRRRRWWWWWWW.",
      ".WWWWWRRRRRRRRWWWWW.",
      ".WWWWWWWRRRRWWWWWWW.",
      "..wwwwwwwwwwwwwwww..",
    ]);
  },
  extraTorso(g) {
    // Sleek silver stethoscope draping around collar + chest pocket pen
    stamp(g, 25, 36, [
      "gg..........gg",
      "gg..........gg",
      ".gg........gg.",
      "..gg......gg..",
      "...ggg..ggg...",
      ".....gggg.....",
      "....gGGGGg....",
      ".....GGGG.....",
    ]);
    fill(g, 38, 41, 2, 3, "C");
  },
  props: {
    default: partNative(44, 34, [
      "..gggg..",
      ".gGGGGg.",
      "gGGWWGGg",
      ".gGGGGg.",
      "..gggg..",
      "...gg...",
    ]),
    clipboard: partNative(42, 30, [
      "..BBBBBBBB..",
      ".BWWWWWWWWB.",
      ".BWggWWggWB.",
      ".BWgggggWWB.",
      ".BWgWWgggWB.",
      ".BWWWWWWWWB.",
      "..BBBBBBBB..",
    ]),
    chartScroll: partNative(18, 35, [
      "YYWWWWWWWWWWWWWWWWWWWWWWWWYY",
      "YYWggWgWgggWWggWggWgWWgggWYY",
      "YYWWgggWWgWgggWWgWgggWWggWYY",
      "YYWgWWgggWWggWggWWgggWWggWYY",
      "YYWWWWWWWWWWWWWWWWWWWWWWWWYY",
    ]),
    giantPill: partNative(20, 14, [
      "....MMMMMMCCCCCC....",
      "..MMMMMMMMCCCCCCCC..",
      ".MMWWMMMMMCCCCWWCCC.",
      "MMWWMMMMMMCCCCCCWWCC",
      "MMMMMMMMMMCCCCCCCCCC",
      ".MMMMMMMMMCCCCCCCCC.",
      "..mmmmmmmmcccccccc..",
    ]),
    defib: (() => {
      const g = blank();
      stamp(g, 6, 33, [
        ".gggggg.",
        "gCCCCCCg",
        "gCWWWWCg",
        "gCCCCCCg",
        ".gggggg.",
      ]);
      stamp(g, 50, 33, [
        ".gggggg.",
        "gCCCCCCg",
        "gCWWWWCg",
        "gCCCCCCg",
        ".gggggg.",
      ]);
      return g;
    })(),
    wiltFlower: partNative(44, 36, [
      "....YY....",
      "...YBBY...",
      "....vv....",
      ".....vv...",
      "...BBBB...",
      "....BB....",
    ]),
    ivStand: partNative(47, 10, [
      "..gggggggg..",
      ".....gg.....",
      "...WWWWWW...",
      "...WVVVVW...",
      "...WVMVVW...",
      "...WVVVVW...",
      "....WWWW....",
      ".....VV.....",
      ".....gg.....",
      ".....gg.....",
      ".....gg.....",
      ".....gg.....",
      ".....gg.....",
      ".....gg.....",
      ".....gg.....",
      "....gggg....",
    ]),
  },
  sideProps: {
    clipboard: partNative(43, 30, [
      ".BBBBBBB.",
      "BWWWWWWWB",
      "BWggWWgWB",
      "BWggggWWB",
      "BWWWWWWWB",
      ".BBBBBBB.",
    ]),
    defib: partNative(42, 32, [
      ".gggggg.",
      "gCCCCCCg",
      "gCWWWWCg",
      "gCCCCCCg",
      ".gggggg.",
    ]),
  },
});

const DOCTOR_SETTLE = { settleArmL: "down", settleArmR: "down", settleProp: false };

const doctor = () => makeRiggedSprite({
  id: "doctor",
  name: "医生",
  gender: "female",
  palette: makePalette(SKIN.fair, { H: "#613a2a", h: "#9c644c", k: "#3d2217" }),
  buildRig: doctorRig,
  buildIdleKeyframe: () => kf({ prop: false }),
  buildAnimations: () => [
    // 1. 听诊蹦迪 — 认真听诊 → 巨型像素爱心开始蹦迪 → 忍不住跟着摇摆 → 害羞捂脸笑
    storyClip("heartbeat", "听诊蹦迪", [
      {
        ms: 520, hold: 680, angle: "side",
        head: { variant: "calm", rot: 6 }, torso: { variant: "leanR1", rot: 4 },
        armL: "down", armR: "forward",
        prop: "default",
      },
      {
        ms: 540, hold: 700, angle: "side", ease: "easeInOutCubic",
        head: { variant: "blink", rot: 8 }, torso: "leanR1",
        armL: "down", armR: { variant: "forward", y: -1 },
        prop: "default",
        fx: { art: "note", x: 2, y: 6, opacity: 0.9 },
      },
      {
        ms: 600, hold: 760, angle: "front", ease: "easeOutBack",
        body: { y: -2, sx: 0.98, sy: 1.03 },
        head: { variant: "shock", rot: -5 }, torso: "normal",
        armL: "mid", armR: "mid", legL: "halfWide", legR: "halfWide",
        prop: false,
        fx: { art: "heart", x: 0, y: -3, sx: 1.22, sy: 1.22 },
        fx2: { art: "music_bars", x: 0, y: -1, opacity: 0.95 },
      },
      {
        ms: 540, hold: 800, angle: "front", ease: "easeInOutCubic",
        body: { y: -2, rot: -5 },
        head: { variant: "happy", rot: -8 }, torso: "leanL1",
        armL: { variant: "up", rot: -10 }, armR: { variant: "mid", rot: 12 },
        legL: "step", legR: "stand", prop: false,
        fx: { art: "heart", x: -2, y: -5, sx: 1.3, sy: 1.3 },
        fx2: { art: "music_bars", x: 0, y: -3, opacity: 1 },
      },
      {
        ms: 560, hold: 1120, angle: "front", ease: "easeInOutCubic",
        body: { y: -2, rot: 5 },
        head: { variant: "bliss", rot: 8 }, torso: "leanR1",
        armL: { variant: "mid", rot: -12 }, armR: { variant: "up", rot: 10 },
        legL: "stand", legR: "step", prop: false,
        fx: { art: "heart", x: 2, y: -5, sx: 1.25, sy: 1.25 },
        fx2: { art: "hearts", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 600, hold: 880, angle: "front", ease: "easeOutCubic",
        body: { y: 0, rot: 0 },
        head: { variant: "wink", rot: -4 }, torso: "normal",
        armL: "down", armR: "salute", legL: "stand", legR: "stand",
        prop: false,
        fx: { art: "sparkles", x: 0, y: -2, opacity: 0.9 },
      },
    ], { ...DOCTOR_SETTLE, targetFrames: 27 }),

    // 2. 天书狂草 — 凝神起笔 → 挥毫疾书 → 展开金光闪闪天书处方 → 得意盖绿勾
    storyClip("chart", "天书狂草", [
      {
        ms: 520, hold: 650, angle: "side",
        head: { variant: "calm", rot: 4 }, torso: "normal",
        armL: "forward", armR: "forwardHigh",
        prop: "clipboard",
      },
      {
        ms: 560, hold: 780, angle: "side", ease: "easeInOutCubic",
        head: { variant: "smug", rot: 7 }, torso: { variant: "leanR1", rot: 4 },
        armL: "forward", armR: { variant: "forward", rot: 14 },
        prop: { variant: "clipboard", y: -1 },
        fx: { ...FX_DOCTOR_SCROLL_TEXT, x: 4, y: 2, opacity: 0.85 },
      },
      {
        ms: 580, hold: 840, angle: "side", ease: "easeInOutCubic",
        head: { variant: "starry", rot: 3 }, torso: "normal",
        armL: "forwardHigh", armR: { variant: "up", rot: -10 },
        prop: { variant: "clipboard", y: -2, rot: -6 },
        fx: { ...FX_DOCTOR_SCROLL_TEXT, x: 0, y: -2, sx: 1.08, sy: 1.08, opacity: 1 },
        fx2: { art: "sparkles", x: 2, y: 0, opacity: 0.95 },
      },
      {
        ms: 660, hold: 1200, angle: "front", ease: "easeOutBack",
        body: { y: -1 },
        head: { variant: "smug", rot: -4 }, torso: "normal",
        armL: "mid", armR: "mid", legL: "halfWide", legR: "halfWide",
        prop: { variant: "chartScroll", y: 0 },
        fx: { art: "aura", x: 0, y: 2, opacity: 0.95 },
        fx2: { art: "question", x: 14, y: 0, opacity: 0.95 },
      },
      {
        ms: 580, hold: 900, angle: "front", ease: "easeInOutCubic",
        head: { variant: "bliss", rot: 4 }, torso: "normal",
        armL: "down", armR: "up", legL: "stand", legR: "stand",
        prop: "clipboard",
        fx: { art: "check", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 520, hold: 620, angle: "front", ease: "easeOutCubic",
        head: "happy", armL: "down", armR: "down", prop: false,
      },
    ], { ...DOCTOR_SETTLE, targetFrames: 27 }),

    // 3. 巨型糖丸 — 费力抬起巨型彩虹胶囊 → 高举展示 → 啵地爆出满天治愈爱心
    storyClip("remedy", "巨型糖丸", [
      {
        ms: 520, hold: 680, angle: "side",
        body: { y: 2, sx: 1.04, sy: 0.95 },
        head: { variant: "sweat", rot: 8 }, torso: "leanR1",
        armL: "forwardLow", armR: "forwardLow", legL: "halfCrouch", legR: "halfCrouch",
        prop: false,
        fx: { art: "sweat", x: 0, y: 2 },
      },
      {
        ms: 640, hold: 820, angle: "side", ease: "easeOutBack",
        body: { y: -1, sx: 0.97, sy: 1.04 },
        head: { variant: "happy", rot: -6 }, torso: "leanL1",
        armL: "up", armR: "up", legL: "halfWide", legR: "halfWide",
        prop: { variant: "giantPill", x: 2, y: 2, rot: -4 },
        fx: { art: "sparkles", x: 0, y: -2 },
      },
      {
        ms: 640, hold: 1050, angle: "front", ease: "easeInOutCubic",
        body: { y: -2 },
        head: { variant: "starry", rot: 0 }, torso: "normal",
        armL: "up", armR: "up", legL: "stand", legR: "stand",
        prop: { variant: "giantPill", x: 0, y: -1, sx: 1.08, sy: 1.08 },
        fx: { art: "sparkles", x: 0, y: -4, opacity: 1 },
      },
      {
        ms: 520, hold: 1180, angle: "front", ease: "easeOutBack",
        body: { y: -4, sx: 0.98, sy: 1.03 },
        head: { variant: "bliss", rot: -5 }, torso: "normal",
        armL: "highOut", armR: "highOut", legL: "step", legR: "stand",
        prop: false, shadow: "shrink",
        fx: { art: "hearts", x: 0, y: -2, sx: 1.15, sy: 1.15 },
        fx2: { art: "stars", x: 0, y: -3, opacity: 1 },
      },
      {
        ms: 580, hold: 880, angle: "front", ease: "easeInOutCubic",
        body: { y: 0 },
        head: { variant: "wink", rot: 4 }, torso: "normal",
        armL: "down", armR: "salute", legL: "stand", legR: "stand",
        prop: false,
        fx: { art: "cross", x: 0, y: 0, opacity: 0.95 },
      },
      {
        ms: 500, hold: 580, angle: "front", ease: "easeOutCubic",
        head: "happy", armL: "down", armR: "down", prop: false,
      },
    ], { ...DOCTOR_SETTLE, targetFrames: 27 }),

    // 4. 爱之电击 — 发现蔫掉小花 → 摩擦电极板充电 → 温柔一电 → 爆开巨型灿烂向日葵
    storyClip("defib", "爱之电击", [
      {
        ms: 520, hold: 700, angle: "side",
        body: { y: 1 },
        head: { variant: "sweat", rot: 8 }, torso: "leanR1",
        armL: "down", armR: "forwardLow", legL: "halfCrouch", legR: "halfCrouch",
        prop: "wiltFlower",
      },
      {
        ms: 620, hold: 820, angle: "front", ease: "easeInOutCubic",
        body: { y: 0 },
        head: { variant: "smug", rot: 0 }, torso: "normal",
        armL: "forward", armR: "forward", legL: "halfWide", legR: "halfWide",
        prop: "defib",
        fx: { art: "lightning", x: 0, y: 12, sx: 0.9, sy: 0.9 },
      },
      {
        ms: 540, hold: 780, angle: "side", ease: "easeOutBack",
        head: { variant: "starry", rot: 4 }, torso: "leanR1",
        armL: "forwardHigh", armR: "forwardHigh", legL: "wide", legR: "stand",
        prop: { variant: "defib", y: -2 },
        fx: { art: "lightning", x: 14, y: 12, sx: 1.15, sy: 1.15 },
        fx2: { art: "sparkles", x: 6, y: 6 },
      },
      {
        ms: 620, hold: 1220, angle: "front", ease: "easeOutBack",
        body: { y: -2 },
        head: { variant: "heart", rot: -5 }, torso: "normal",
        armL: "highOut", armR: "highOut", legL: "stand", legR: "stand",
        prop: false,
        fx: { art: "flower", x: 4, y: -4, sx: 1.32, sy: 1.32 },
        fx2: { art: "sun", x: -8, y: -1, sx: 0.85, sy: 0.85, opacity: 0.95 },
      },
      {
        ms: 580, hold: 880, angle: "front", ease: "easeInOutCubic",
        body: { y: 0 },
        head: { variant: "bliss", rot: 5 }, torso: "normal",
        armL: "flex", armR: "flex",
        prop: false,
        fx: { art: "flower", x: 4, y: -4, sx: 1.28, sy: 1.28 },
        fx2: { art: "hearts", x: -4, y: -2, opacity: 0.95 },
      },
      {
        ms: 520, hold: 600, angle: "front", ease: "easeOutCubic",
        head: "happy", armL: "down", armR: "down", prop: false,
      },
    ], { ...DOCTOR_SETTLE, targetFrames: 27 }),

    // 5. 续命吊瓶 — 背面疲惫拖步 → 侧面挂上绿光吊瓶 → 瞬间满血元气弹跳
    storyClip("coffee_iv", "续命吊瓶", [
      {
        ms: 540, hold: 900, angle: "back",
        body: { y: 2, sy: 0.95 },
        head: { variant: "sleepy", rot: 8 }, torso: "leanL1",
        armL: "down", armR: "down", legL: "halfCrouch", legR: "halfCrouch",
        prop: "ivStand",
      },
      {
        ms: 640, hold: 800, angle: "side", ease: "easeInOutCubic",
        body: { y: 1 },
        head: { variant: "dizzy", rot: 6 }, torso: "normal",
        armL: "down", armR: "mid", legL: "stand", legR: "stand",
        prop: "ivStand",
        fx: { art: "zzz", x: -4, y: 0, opacity: 0.9 },
      },
      {
        ms: 600, hold: 760, angle: "front", ease: "easeInOutCubic",
        body: { y: 0 },
        head: { variant: "starry", rot: 0 }, torso: "normal",
        armL: "mid", armR: "mid",
        prop: "ivStand",
        fx: { art: "aura", x: 0, y: 2, opacity: 0.9 },
        fx2: { art: "sparkles", x: 0, y: 0, opacity: 0.9 },
      },
      {
        ms: 540, hold: 1180, angle: "front", ease: "easeOutBack",
        body: { y: -6, sx: 0.97, sy: 1.04 },
        head: { variant: "bliss", rot: -5 }, torso: "normal",
        armL: "up", armR: "up", legL: "step", legR: "step",
        prop: "ivStand", shadow: "shrink",
        fx: { art: "stars", x: 0, y: -3, opacity: 1 },
        fx2: { art: "hearts", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 580, hold: 880, angle: "front", ease: "easeInOutCubic",
        body: { y: 0 },
        head: { variant: "happy", rot: 4 }, torso: "normal",
        armL: "flex", armR: "flex", legL: "halfWide", legR: "halfWide",
        prop: "ivStand",
        fx: { art: "check", x: -4, y: -2, opacity: 0.95 },
      },
      {
        ms: 520, hold: 600, angle: "front", ease: "easeOutCubic",
        head: "wink", armL: "down", armR: "down", legL: "stand", legR: "stand",
        prop: false,
      },
    ], { ...DOCTOR_SETTLE, targetFrames: 27 }),
  ],
});

// ============================================================================
// 3. 厨师 (chef, male) — 颠锅炒星星 / 撒盐撒出雪 / 中华小当家 / 无影雕萝卜 / 帽里藏小猫
// ============================================================================
const chefHat = (g) => {
  stamp(g, 20, 1, [
    ".....WWWWWWWWWWWWWW.....",
    "...WWWWWWWWWWWWWWWWWW...",
    "..WWWWWwWWWWWWWWwWWWWW..",
    ".WWWWWWwWWWWWWWWwWWWWWW.",
    ".WWWWWWWWWWWWWWWWWWWWWW.",
    "..WWWWwWWWWWWWWWWwWWWW..",
    "...WWWWWWWWWWWWWWWWWW...",
    "....wwwwwwwwwwwwwwww....",
    "....GGGGGGGGGGGGGGGG....",
  ]);
};

const chefRig = () => buildCharacterRig({
  gender: "male",
  hairStyle: "short",
  eyeStyle: "crisp",
  coat: "chef",
  hatKind: "chef",
  beardKind: "mustache",
  boots: "brown",
  hatFn: chefHat,
  beardFn(g) {
    stamp(g, 24, 27, [
      "..HHH......HHH..",
      "HHHHHH....HHHHHH",
      ".HHkkk....kkkHH.",
    ]);
  },
  extraTorso(g) {
    // Tiny golden star culinary medal pinned on chef double-breasted coat
    stamp(g, 35, 37, [".Y.", "YWY", ".Y."]);
  },
  props: {
    default: partNative(41, 40, [
      "BBgggggggggggggg",
      "..ggggGGGGGGGGgg",
      "....gggggggggg..",
    ]),
    wokUp: partNative(41, 34, [
      "BBgggggggggggggg",
      "..ggYYYYYYYYYYgg",
      "...gggggggggggg.",
      ".....gggggggg...",
    ]),
    plate: partNative(36, 34, [
      ".......YY.......",
      ".....YYYYYY.....",
      "...YYFFWWFFYY...",
      "..YYYYFFFFYYYY..",
      "WWWWWWWWWWWWWWWW",
      ".wwwwwwwwwwwwww.",
    ]),
    lid: partNative(39, 28, [
      "......YYYY......",
      "....GGGGGGGG....",
      "..GGWWGGGGGGGG..",
      ".GWWGGGGGGGGGGG.",
      "gggggggggggggggg",
    ]),
    knife: partNative(43, 32, [
      "WWWWWWWWWW..",
      "WWWWWWwwww..",
      "GGGGGGGGGG..",
      "..BBBBBBBB..",
    ]),
    radishDuck: partNative(40, 31, [
      ".....VVVV.....",
      "....vVVVVv....",
      "...WWWWWWWW...",
      "..WWWEWWWWFF..",
      "..WWWWWWWFFF..",
      ".WWWWWWWWWW...",
      "BBBBBBBBBBBBBB",
    ]),
    hatFloat: partNative(20, 0, [
      ".....WWWWWWWWWWWWWW.....",
      "...WWWWWWWWWWWWWWWWWW...",
      "..WWWWWwWWWWWWWWwWWWWW..",
      ".WWWWWWWWWWWWWWWWWWWWWW.",
      "...wwwwwwwwwwwwwwwwww...",
    ]),
  },
  sideProps: {
    default: partNative(39, 39, [
      "BBBgggggggggggggg",
      "....ggGGGGGGGGgg.",
      ".....gggggggggg..",
    ]),
    wokUp: partNative(39, 33, [
      "BBBgggggggggggggg",
      "....ggYYYYYYYYgg.",
      ".....gggggggggg..",
    ]),
    knife: partNative(41, 31, [
      "WWWWWWWWWW",
      "WWWWWWwwww",
      "GGGGGGGGGG",
      "BBBBBBBB..",
    ]),
    plate: partNative(38, 34, [
      "......YY......",
      "....YYYYYY....",
      "..YYFFWWFFYY..",
      "WWWWWWWWWWWWWW",
      ".wwwwwwwwwwww.",
    ]),
  },
});

const CHEF_SETTLE = { settleArmL: "down", settleArmR: "down", settleProp: "default" };

const chef = () => makeRiggedSprite({
  id: "chef",
  name: "厨师",
  gender: "male",
  palette: makePalette(SKIN.warm, { H: "#4d3124", h: "#7f5743", k: "#2e1c14" }),
  buildRig: chefRig,
  buildAnimations: () => [
    // 1. 颠锅炒星星 — 侧面扎马步起火颠锅 → 接住天降流星 → 转正面端出金光星盘
    storyClip("wok", "颠锅炒星星", [
      {
        ms: 520, hold: 660, angle: "side",
        body: { y: 1 },
        head: { variant: "calm", rot: 4 }, torso: "leanR1",
        armL: "back", armR: "lowOut", legL: "halfCrouch", legR: "halfCrouch",
        prop: "default",
      },
      {
        ms: 540, hold: 740, angle: "side", ease: "easeOutBack",
        body: { y: -2, sx: 0.98, sy: 1.03 },
        head: { variant: "starry", rot: -8 }, torso: "leanL1",
        armL: "mid", armR: { variant: "up", rot: -8 }, legL: "wide", legR: "wide",
        prop: { variant: "wokUp", y: -4, rot: -10 },
        fx: { art: "flame", x: 18, y: 14, sx: 1.15, sy: 1.15 },
        fx2: { art: "star", x: 12, y: -4, sx: 0.9, sy: 0.9 },
      },
      {
        ms: 580, hold: 960, angle: "side", ease: "easeInOutCubic",
        body: { y: 0 },
        head: { variant: "smug", rot: -3 }, torso: "normal",
        armL: "mid", armR: { variant: "highOut", rot: 4 }, legL: "wide", legR: "stand",
        prop: { variant: "wokUp", y: 0, rot: 4 },
        fx: { art: "sparkles", x: 14, y: 12, sx: 1.1, sy: 1.1 },
        fx2: { art: "star", x: 14, y: 14, sx: 1.05, sy: 1.05 },
      },
      {
        ms: 660, hold: 1220, angle: "front", ease: "easeOutBack",
        body: { y: -1 },
        head: { variant: "bliss", rot: -4 }, torso: "normal",
        armL: "forward", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "plate", x: 0, y: -2 },
        fx: { art: "sparkles", x: 0, y: -2, opacity: 1 },
        fx2: { art: "stars", x: 0, y: -1, opacity: 1 },
      },
      {
        ms: 560, hold: 880, angle: "front", ease: "easeInOutCubic",
        head: { variant: "happy", rot: 4 }, torso: "normal",
        armL: "down", armR: "salute",
        prop: { variant: "plate", x: 0, y: 0 },
        fx: { art: "heart", x: 10, y: 0, opacity: 0.9 },
      },
      {
        ms: 520, hold: 580, angle: "front", ease: "easeOutCubic",
        head: "wink", armL: "down", armR: "down", prop: "default",
      },
    ], { ...CHEF_SETTLE, targetFrames: 27 }),

    // 2. 撒盐撒出雪 — 侧面起范撒盐 → 越撒越上头变暴风雪 → 帽顶积雪+小雪人淡定眨眼
    storyClip("salt", "撒盐撒出雪", [
      {
        ms: 520, hold: 700, angle: "side",
        head: { variant: "smug", rot: -6 }, torso: "leanL1",
        armL: "back", armR: { variant: "salute", rot: 6 },
        prop: "plate",
      },
      {
        ms: 560, hold: 800, angle: "side", ease: "easeInOutCubic",
        head: { variant: "bliss", rot: -9 }, torso: "leanL1",
        armL: "back", armR: { variant: "up", rot: 12 }, legL: "halfWide", legR: "stand",
        prop: false,
        fx: { art: "sparkles", x: 12, y: 12, opacity: 1 },
      },
      {
        ms: 620, hold: 860, angle: "front", ease: "easeInOutCubic",
        head: { variant: "happy", rot: -5 }, torso: "normal",
        armL: "mid", armR: { variant: "up", rot: 8 },
        prop: false,
        fx: { art: "cloud", x: 0, y: -2, opacity: 0.95 },
        fx2: { art: "confetti", x: 0, y: 4, opacity: 0.95 },
      },
      {
        ms: 580, hold: 1220, angle: "front", ease: "easeInOutCubic",
        body: { y: 1, sy: 0.97 },
        head: { variant: "deadpan", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", legL: "stand", legR: "stand",
        prop: false,
        fx: { ...FX_SNOW_PILE, x: 0, y: 0, opacity: 1 },
        fx2: { art: "snowman", x: 4, y: 8, sx: 0.9, sy: 0.9 },
      },
      {
        ms: 540, hold: 860, angle: "front", ease: "easeInOutCubic",
        body: { y: 0 },
        head: { variant: "sweat", rot: 5 }, torso: "normal",
        armL: "down", armR: "salute",
        prop: false,
        fx: { ...FX_SNOW_PILE, x: 0, y: -2, opacity: 0.45 },
      },
      {
        ms: 520, hold: 600, angle: "front", ease: "easeOutCubic",
        head: "happy", armL: "down", armR: "down", prop: "default",
      },
    ], { ...CHEF_SETTLE, targetFrames: 27 }),

    // 3. 中华小当家 — 背面神秘揭盖 → 转正面冲天金光 → 陶醉升空发圣光 → 优雅献盘
    storyClip("taste", "中华小当家", [
      {
        ms: 540, hold: 900, angle: "back",
        head: { variant: "calm", rot: 0 }, torso: "normal",
        armL: "forward", armR: "up",
        prop: "lid",
        fx: { art: "sparkles", x: 0, y: 4, opacity: 0.7 },
      },
      {
        ms: 660, hold: 760, angle: "front", ease: "easeOutBack",
        head: { variant: "shock", rot: -4 }, torso: "normal",
        armL: "mid", armR: "up", legL: "halfWide", legR: "halfWide",
        prop: { variant: "lid", y: -6, rot: 14 },
        fx: { art: "sun", x: 0, y: 0, sx: 1.15, sy: 1.15 },
        fx2: { art: "aura", x: 0, y: 2, opacity: 1 },
      },
      {
        ms: 640, hold: 1240, angle: "front", ease: "easeInOutCubic",
        body: { y: -7 },
        head: { variant: "starry", rot: -5 }, torso: "normal",
        armL: "up", armR: "up", legL: "halfStep", legR: "halfStep",
        prop: false, shadow: "tiny",
        fx: { art: "halo", x: 0, y: -3, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -4, sx: 1.1, sy: 1.1 },
      },
      {
        ms: 620, hold: 920, angle: "front", ease: "easeOutCubic",
        body: { y: 0 },
        head: { variant: "bliss", rot: 4 }, torso: "normal",
        armL: "forward", armR: "mid", legL: "stand", legR: "stand",
        prop: "plate",
        fx: { art: "stars", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 540, hold: 780, angle: "front", ease: "easeInOutCubic",
        head: { variant: "happy", rot: 8 }, torso: { variant: "normal", rot: 4 },
        armL: "down", armR: "salute",
        prop: "plate",
      },
      {
        ms: 500, hold: 560, angle: "front", ease: "easeOutCubic",
        head: "happy", armL: "down", armR: "down", prop: "default",
      },
    ], { ...CHEF_SETTLE, targetFrames: 27 }),

    // 4. 无影雕萝卜 — 侧面凝神挥刀 → 翻转左向精雕 → 转正面展示萌萌萝卜鸭+飞吻
    storyClip("chop", "无影雕萝卜", [
      {
        ms: 520, hold: 680, angle: "side", facing: "right",
        head: { variant: "calm", rot: 4 }, torso: "leanR1",
        armL: "forward", armR: "forwardHigh",
        prop: "knife",
        fx: { art: "carrot", x: 4, y: 12, opacity: 0.95 },
      },
      {
        ms: 540, hold: 760, angle: "side", facing: "right", ease: "easeInOutCubic",
        head: { variant: "smug", rot: 6 }, torso: "leanR1",
        armL: "forward", armR: { variant: "mid", rot: 14 },
        prop: { variant: "knife", y: -2, rot: 12 },
        fx: { art: "glint", x: 10, y: 10, opacity: 0.95 },
        fx2: { art: "sparkles", x: 8, y: 10 },
      },
      {
        ms: 680, hold: 920, angle: "side", facing: "left", ease: "easeInOutCubic",
        head: { variant: "wink", rot: 4 }, torso: "leanR1",
        armL: "forward", armR: { variant: "up", rot: -10 },
        prop: { variant: "knife", y: -4, rot: -14 },
        fx: { art: "sparkles", x: -10, y: 8, opacity: 1 },
      },
      {
        ms: 660, hold: 1200, angle: "front", facing: "right", ease: "easeOutBack",
        body: { y: -1 },
        head: { variant: "starry", rot: -4 }, torso: "normal",
        armL: "forward", armR: "mid",
        prop: { variant: "radishDuck", x: 0, y: -1 },
        fx: { art: "sparkles", x: 4, y: -2, opacity: 1 },
        fx2: { art: "stars", x: 0, y: -2, opacity: 0.95 },
      },
      {
        ms: 560, hold: 880, angle: "front", ease: "easeInOutCubic",
        head: { variant: "smug", rot: 5 }, torso: "normal",
        armL: "down", armR: "salute",
        prop: "radishDuck",
        fx: { art: "heart", x: 10, y: 0, opacity: 1 },
      },
      {
        ms: 520, hold: 580, angle: "front", ease: "easeOutCubic",
        head: "happy", armL: "down", armR: "down", prop: "default",
      },
    ], { ...CHEF_SETTLE, targetFrames: 27 }),

    // 5. 帽里藏小猫 — 侧面开心煮菜 → 厨师帽缓缓升起 → 头顶露出呆萌小白猫 → 温柔按回偷笑
    storyClip("hat_pop", "帽里藏小猫", [
      {
        ms: 520, hold: 700, angle: "side",
        head: { variant: "happy", rot: 3 }, torso: "normal",
        armL: "down", armR: "mid",
        prop: "default",
        fx: { art: "note", x: 2, y: 4, opacity: 0.9 },
      },
      {
        ms: 580, hold: 720, angle: "front", ease: "easeInOutCubic",
        head: { variant: "calm", rot: -5 }, torso: "normal",
        armL: "down", armR: "down",
        prop: false,
        fx: { art: "question", x: 10, y: -1 },
      },
      {
        ms: 540, hold: 820, angle: "front", ease: "easeOutBack",
        body: { sy: 1.03, sx: 0.98 },
        head: { variant: "hatlessShock", rot: 0 }, torso: "normal",
        armL: "mid", armR: "mid", legL: "halfWide", legR: "halfWide",
        prop: { variant: "hatFloat", x: 0, y: -6, rot: -6 },
        fx: { ...FX_CAT_ON_HEAD, x: 0, y: 2, opacity: 1 },
      },
      {
        ms: 560, hold: 1240, angle: "front", ease: "easeInOutCubic",
        body: { sy: 1, sx: 1 },
        head: { variant: "hatless", rot: -3 }, torso: "normal",
        armL: "highOut", armR: "highOut", legL: "stand", legR: "stand",
        prop: { variant: "hatFloat", x: 2, y: -8, rot: 8 },
        fx: { ...FX_CAT_ON_HEAD, x: 0, y: 0, opacity: 1 },
        fx2: { art: "hearts", x: 0, y: -3, opacity: 1 },
      },
      {
        ms: 620, hold: 900, angle: "front", ease: "easeInOutCubic",
        head: { variant: "wink", rot: 4 }, torso: "normal",
        armL: "down", armR: "salute",
        prop: false,
        fx: { art: "sparkles", x: 0, y: -2, opacity: 0.95 },
      },
      {
        ms: 520, hold: 620, angle: "front", ease: "easeOutCubic",
        head: "smug", armL: "down", armR: "down", prop: "default",
      },
    ], { ...CHEF_SETTLE, targetFrames: 27 }),
  ],
});

// ============================================================================
// 4. 画家 (artist, female) — 甩笔彩虹雨 / 灵感撞飞帽 / 调色变魔术 / 灵魂简笔画 / 颜料变猫胡
// ============================================================================
const artistHat = (g) => {
  stamp(g, 17, 4, [
    "............dd............",
    "....aaaaAAAAAAAAAAAA......",
    "..aaAAAAAAAAAAAAAAAAAA....",
    ".aAAAAAAAAAAAAAAAAAAAAA...",
    ".ddAAAAAAAAAAAAAAAAAAAdd..",
    "...ddddddddddddddddddd....",
  ]);
};

const artistRig = () => buildCharacterRig({
  gender: "female",
  hairStyle: "wavy",
  eyeStyle: "sparkle",
  coat: "apron",
  hatKind: "beret",
  boots: "brown",
  extraHeadKinds: ["paint"],
  hatFn: artistHat,
  extraTorso(g) {
    // Cheerful rainbow paint dabs on the apron pocket
    fill(g, 28, 45, 2, 2, "Y");
    fill(g, 31, 45, 2, 2, "C");
    fill(g, 34, 45, 2, 2, "M");
  },
  extraHeads(normal) {
    // Cute colorful paint cat-whiskers on cheeks + playful wink!
    const paint = clone(normal);
    fill(paint, 37, 22, 5, 5, "S");
    stamp(paint, 37, 23, ["EE...", "..EE.", "EE..."]);
    fill(paint, 27, 28, 10, 4, "S");
    stamp(paint, 29, 28, ["mmmmmm", "mWWWWm", ".mmmm."]);
    // Pink/cyan/yellow paint whiskers + cute dot on nose
    stamp(paint, 19, 26, ["MMM.", ".CCC", "YYY."]);
    stamp(paint, 41, 26, [".MMM", "CCC.", ".YYY"]);
    fill(paint, 31, 26, 2, 2, "M");

    const paintShock = clone(normal);
    fill(paintShock, 22, 22, 5, 5, "S");
    fill(paintShock, 37, 22, 5, 5, "S");
    stamp(paintShock, 22, 22, [".WWW.", "WWWWW", "WWEWW", "WWWWW", ".WWW."]);
    stamp(paintShock, 37, 22, [".WWW.", "WWWWW", "WWEWW", "WWWWW", ".WWW."]);
    fill(paintShock, 27, 28, 10, 4, "S");
    stamp(paintShock, 29, 28, [".OOOO.", "ORRRRO", "ORRRRO", ".OOOO."]);
    stamp(paintShock, 19, 26, ["MMM.", ".CCC", "YYY."]);
    stamp(paintShock, 41, 26, [".MMM", "CCC.", ".YYY"]);
    fill(paintShock, 31, 26, 2, 2, "M");
    return { paint, paintShock };
  },
  props: {
    default: (() => {
      const g = blank();
      stamp(g, 6, 38, [
        "..bbbbbb..",
        ".bBBBBBBb.",
        "bBRRBBYYBb",
        "bBMMBBCCBb",
        "bBVVBBBBBb",
        ".bBBBBBBb.",
        "..bbbbbb..",
      ]);
      stamp(g, 48, 32, [
        "....MM",
        "...MM.",
        "..bb..",
        ".bb...",
        "BB....",
        "B.....",
      ]);
      return g;
    })(),
    brushSwirl: partNative(45, 22, [
      ".....MMM",
      "....MMYM",
      "...CCC..",
      "..bbb...",
      ".bbb....",
      "BBB.....",
      "BB......",
    ]),
    beretFloat: partNative(18, 2, [
      "..........dd..........",
      "...aaaaAAAAAAAAAAAA...",
      ".aaAAAAAAAAAAAAAAAAAA.",
      ".ddAAAAAAAAAAAAAAAAdd.",
    ]),
    derpyCanvas: partNative(40, 20, [
      "bbbbbbbbbbbbbbbb",
      "bWWWWWWWWWWWWWWb",
      "bWWYYWWWWWWWWWWb",
      "bWWYYWW.OOOO.WWb",
      "bWWWWWWOWWWWOWWb",
      "bWWWWWWOWEWEOWWb",
      "bWWWWWWOWmmWOWWb",
      "bWWWWWWWOOOOOWWb",
      "bWWWWWWWWOOOWWWb",
      "bWWWWWWOOOOOOWWb",
      "bWWWWWWW.OO.WWWb",
      "bWWWWWWOO..OOWWb",
      "bbbbbbbbbbbbbbbb",
    ]),
  },
});

const ARTIST_SETTLE = { settleArmL: "down", settleArmR: "down", settleProp: "default" };

const artist = () => makeRiggedSprite({
  id: "artist",
  name: "画家",
  gender: "female",
  palette: makePalette(SKIN.fair, { H: "#b0452e", h: "#e06d50", k: "#732919" }),
  buildRig: artistRig,
  buildAnimations: () => [
    // 1. 甩笔彩虹雨 — 侧面构思蘸彩 → 潇洒挥毫 → 彩虹雨环绕起舞 → 陶醉微笑
    storyClip("splash", "甩笔彩虹雨", [
      {
        ms: 520, hold: 680, angle: "side",
        head: { variant: "calm", rot: -4 }, torso: "normal",
        armL: "mid", armR: "salute",
        prop: "default",
      },
      {
        ms: 560, hold: 780, angle: "side", ease: "easeInOutCubic",
        head: { variant: "happy", rot: 4 }, torso: "leanR1",
        armL: "mid", armR: { variant: "up", rot: -10 },
        prop: { variant: "brushSwirl", y: -2, rot: -8 },
        fx: { art: "sparkles", x: 6, y: 2, opacity: 0.95 },
      },
      {
        ms: 640, hold: 840, angle: "front", ease: "easeOutBack",
        body: { y: -2 },
        head: { variant: "starry", rot: -5 }, torso: "normal",
        armL: "highOut", armR: "up", legL: "step", legR: "stand",
        prop: { variant: "brushSwirl", y: -3, rot: 12 },
        fx: { art: "rainbow", x: 0, y: -2, opacity: 1 },
        fx2: { art: "confetti", x: 0, y: 2, opacity: 0.95 },
      },
      {
        ms: 620, hold: 1180, angle: "front", ease: "easeInOutCubic",
        body: { y: -3, rot: 3 },
        head: { variant: "bliss", rot: 5 }, torso: "normal",
        armL: { variant: "highOut", rot: -8 }, armR: { variant: "highOut", rot: 8 },
        legL: "stand", legR: "step",
        prop: false, shadow: "shrink",
        fx: { art: "rainbow", x: 0, y: -3, sx: 1.06, sy: 1.06 },
        fx2: { art: "sparkles", x: 0, y: -1, opacity: 1 },
      },
      {
        ms: 580, hold: 860, angle: "front", ease: "easeOutCubic",
        body: { y: 0, rot: 0 },
        head: { variant: "wink", rot: -4 }, torso: "normal",
        armL: "down", armR: "mid", legL: "stand", legR: "stand",
        prop: "default",
        fx: { art: "heart", x: 10, y: -1, opacity: 0.95 },
      },
      {
        ms: 500, hold: 580, angle: "front", ease: "easeOutCubic",
        head: "happy", armL: "down", armR: "down", prop: "default",
      },
    ], { ...ARTIST_SETTLE, targetFrames: 27 }),

    // 2. 灵感撞飞帽 — 侧面发呆卡壳 → 巨型灯泡冲天顶飞贝雷帽 → 仰望轨道帽 → 精准接回
    storyClip("eureka", "灵感撞飞帽", [
      {
        ms: 520, hold: 740, angle: "side",
        head: { variant: "deadpan", rot: -6 }, torso: "leanL1",
        armL: "down", armR: "salute",
        prop: false,
        fx: { art: "question", x: 6, y: 0 },
      },
      {
        ms: 560, hold: 760, angle: "front", ease: "easeOutBack",
        body: { sy: 1.04, sx: 0.97 },
        head: { variant: "hatlessShock", rot: 0 }, torso: "normal",
        armL: "highOut", armR: "highOut", legL: "halfWide", legR: "halfWide",
        prop: { variant: "beretFloat", x: 0, y: -8, rot: -14 },
        fx: { art: "lightbulb", x: 0, y: -2, sx: 1.2, sy: 1.2 },
        fx2: { art: "sparkles", x: 0, y: -3 },
      },
      {
        ms: 620, hold: 1180, angle: "front", ease: "easeInOutCubic",
        body: { sy: 1, sx: 1 },
        head: { variant: "hatless", rot: -6 }, torso: "normal",
        armL: "mid", armR: "up", legL: "stand", legR: "stand",
        prop: { variant: "beretFloat", x: 4, y: -10, rot: 14 },
        fx: { art: "lightbulb", x: 0, y: -3, sx: 1.15, sy: 1.15 },
        fx2: { art: "stars", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 580, hold: 780, angle: "front", ease: "easeOutCubic",
        body: { y: 1, sx: 1.03, sy: 0.97 },
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "mid", armR: "mid",
        prop: false,
        fx: { art: "sparkles", x: 0, y: -3, opacity: 0.95 },
      },
      {
        ms: 540, hold: 880, angle: "front", ease: "easeInOutCubic",
        body: { y: 0, sx: 1, sy: 1 },
        head: { variant: "wink", rot: 4 }, torso: "normal",
        armL: "down", armR: "up",
        prop: "brushSwirl",
        fx: { art: "stars", x: 0, y: -1, opacity: 0.9 },
      },
      {
        ms: 500, hold: 580, angle: "front", ease: "easeOutCubic",
        head: "happy", armL: "down", armR: "down", prop: "default",
      },
    ], { ...ARTIST_SETTLE, targetFrames: 27 }),

    // 3. 调色变魔术 — 轻搅调色盘 → 幻化彩蝶飞出 → 落到鼻尖冒爱心眼 → 温柔挥别
    storyClip("palette", "调色变魔术", [
      {
        ms: 520, hold: 680, angle: "front",
        head: { variant: "calm", rot: 4 }, torso: "normal",
        armL: "mid", armR: "forward",
        prop: "default",
        fx: { art: "sparkles", x: -10, y: 18, sx: 0.85, sy: 0.85 },
      },
      {
        ms: 580, hold: 760, angle: "side", ease: "easeInOutCubic",
        head: { variant: "starry", rot: 2 }, torso: "leanR1",
        armL: "mid", armR: "forwardHigh",
        prop: "default",
        fx: { art: "aura", x: 4, y: 4, opacity: 0.9 },
        fx2: { ...FX_BUTTERFLY, x: 14, y: 6, sx: 0.85, sy: 0.85 },
      },
      {
        ms: 640, hold: 820, angle: "front", ease: "easeInOutCubic",
        head: { variant: "happy", rot: -4 }, torso: "normal",
        armL: "mid", armR: "mid",
        prop: "default",
        fx: { ...FX_BUTTERFLY, x: 0, y: -6, sx: 1.05, sy: 1.05 },
        fx2: { art: "sparkles", x: 0, y: -2, opacity: 0.9 },
      },
      {
        ms: 620, hold: 1220, angle: "front", ease: "easeInOutCubic",
        head: { variant: "heart", rot: 0 }, torso: "normal",
        armL: "forwardLow", armR: "forwardLow",
        prop: false,
        fx: { ...FX_BUTTERFLY, x: 0, y: 6, sx: 1, sy: 1 },
        fx2: { art: "hearts", x: 0, y: -3, opacity: 1 },
      },
      {
        ms: 580, hold: 860, angle: "front", ease: "easeOutCubic",
        head: { variant: "bliss", rot: -5 }, torso: "normal",
        armL: "down", armR: "up",
        prop: false,
        fx: { ...FX_BUTTERFLY, x: 10, y: -12, sx: 0.9, sy: 0.9, opacity: 0.85 },
        fx2: { art: "sparkles", x: 4, y: -4, opacity: 0.9 },
      },
      {
        ms: 520, hold: 600, angle: "front", ease: "easeOutCubic",
        head: "wink", armL: "down", armR: "down", prop: "default",
      },
    ], { ...ARTIST_SETTLE, targetFrames: 27 }),

    // 4. 灵魂简笔画 — 背面大师级狂画 → 侧面吹干审视 → 正面骄傲举起魔性火柴人画作
    storyClip("portrait", "灵魂简笔画", [
      {
        ms: 540, hold: 920, angle: "back",
        head: { variant: "starry", rot: -4 }, torso: "leanR1",
        armL: "mid", armR: { variant: "up", rot: -10 },
        prop: "brushSwirl",
        fx: { art: "sparkles", x: 0, y: -2, opacity: 0.95 },
      },
      {
        ms: 620, hold: 800, angle: "side", ease: "easeInOutCubic",
        head: { variant: "smug", rot: 3 }, torso: "leanL1",
        armL: "mid", armR: "salute",
        prop: "derpyCanvas",
        fx: { art: "smoke", x: 14, y: 6, sx: 0.65, sy: 0.65, opacity: 0.7 },
      },
      {
        ms: 640, hold: 1250, angle: "front", ease: "easeOutBack",
        body: { y: -2 },
        head: { variant: "smug", rot: -5 }, torso: "normal",
        armL: "highOut", armR: "up", legL: "step", legR: "stand",
        prop: { variant: "derpyCanvas", x: 0, y: -2 },
        fx: { art: "stars", x: 0, y: -2, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -1, opacity: 1 },
      },
      {
        ms: 560, hold: 900, angle: "front", ease: "easeInOutCubic",
        body: { y: 0 },
        head: { variant: "wink", rot: 5 }, torso: "normal",
        armL: "mid", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "derpyCanvas", x: 0, y: 0 },
        fx: { art: "heart", x: 10, y: -2, opacity: 0.95 },
      },
      {
        ms: 540, hold: 720, angle: "front", ease: "easeInOutCubic",
        head: "bliss", armL: "down", armR: "mid",
        prop: "derpyCanvas",
      },
      {
        ms: 500, hold: 560, angle: "front", ease: "easeOutCubic",
        head: "happy", armL: "down", armR: "down", prop: "default",
      },
    ], { ...ARTIST_SETTLE, targetFrames: 27 }),

    // 5. 颜料变猫胡 — 凑近细画 → 憋不住打喷嚏 → 颜料溅出可爱猫胡子 → 顺势比猫爪卖萌
    storyClip("paint_face", "颜料变猫胡", [
      {
        ms: 520, hold: 680, angle: "side",
        head: { variant: "calm", rot: 6 }, torso: "leanR1",
        armL: "mid", armR: "forwardHigh",
        prop: "brushSwirl",
      },
      {
        ms: 540, hold: 720, angle: "side", ease: "easeInOutCubic",
        body: { sy: 1.05, sx: 0.97 },
        head: { variant: "blink", rot: -10 }, torso: "leanL1",
        armL: "mid", armR: "salute",
        prop: "brushSwirl",
        fx: { art: "exclaim", x: 4, y: 0, opacity: 0.9 },
      },
      {
        ms: 480, hold: 840, angle: "front", ease: "easeOutBack",
        body: { y: 1, sx: 1.06, sy: 0.94 },
        head: { variant: "paintShock", rot: 4 }, torso: "normal",
        armL: "highOut", armR: "highOut", legL: "halfWide", legR: "halfWide",
        prop: false,
        fx: { art: "confetti", x: 0, y: 6, opacity: 1 },
      },
      {
        ms: 580, hold: 1180, angle: "front", ease: "easeInOutCubic",
        body: { y: 0, sx: 1, sy: 1 },
        head: { variant: "paint", rot: -6 }, torso: "normal",
        armL: "flex", armR: "flex", legL: "stand", legR: "stand",
        prop: false,
        fx: { art: "sparkles", x: 0, y: -1, opacity: 1 },
        fx2: { art: "hearts", x: 0, y: -3, opacity: 1 },
      },
      {
        ms: 560, hold: 880, angle: "front", ease: "easeInOutCubic",
        head: { variant: "paint", rot: 6 }, torso: "normal",
        armL: { variant: "flex", rot: -8 }, armR: { variant: "flex", rot: 8 },
        prop: false,
        fx: { art: "heart", x: 0, y: -3, opacity: 0.95 },
      },
      {
        ms: 520, hold: 620, angle: "front", ease: "easeOutCubic",
        head: "wink", armL: "down", armR: "down", prop: "default",
      },
    ], { ...ARTIST_SETTLE, targetFrames: 27 }),
  ],
});

// ============================================================================
// 5. 科学家 (scientist, female) — 药水长蘑菇 / 镜片反白光 / 炸出毛绒头 / 迷你口袋版 / 公式飘成河
// ============================================================================
const scientistRig = () => buildCharacterRig({
  gender: "female",
  hairStyle: "fluffy",
  eyeStyle: "sparkle",
  coat: "labcoat",
  hatKind: "goggles",
  boots: "dark",
  extraHeadKinds: ["scientist"],
  hatFn(g) {
    stamp(g, 19, 12, [
      "gggCCCCCCggggCCCCCCggg",
      "ggCCWWCCCCggCCWWCCCCgg",
      "ggCCCCCCCCggCCCCCCCCgg",
      "gggggggggggggggggggggg",
    ]);
  },
  extraTorso(g) {
    // Glowing mini violet & cyan test tubes in labcoat pocket
    fill(g, 37, 40, 2, 4, "U");
    fill(g, 40, 41, 2, 3, "C");
    px(g, 37, 40, "W"); px(g, 40, 41, "W");
  },
  extraHeads(normal) {
    const goggleFlash = clone(normal);
    stamp(goggleFlash, 19, 12, [
      "gggWWWWWWggggWWWWWWggg",
      "ggWWWWWWWWggWWWWWWWWgg",
      "ggWWcWWcWWggWWcWWcWWgg",
      "gggggggggggggggggggggg",
    ]);
    // Confident smug grin under gleaming goggles
    fill(goggleFlash, 27, 28, 10, 4, "S");
    stamp(goggleFlash, 29, 29, ["....mm", ".mmm.."]);

    const afro = clone(normal);
    stamp(afro, 12, 1, [
      "..........OOOOOOOOOOOOOO..........",
      "......OOOkOOOOOkOOOOOkOOOOOO......",
      "....OOOOOOOkOOOOOOOkOOOOOOOOOO....",
      "..OOOkOOOOOOOOOYYOOOOOOOOOkOOOOO..",
      ".OOOOOOOOOOOOOYWWYOOOOOOOOOOOOOOO.",
      ".OOkOOOOOOOOOOYYYYOOOOOOOOOOkOOOO.",
      ".OOOOOOkOOOOOOOOOOOOOOOOOkOOOOOOO.",
      "..OOOOOOOOOkOOOOOOOOOkOOOOOOOOOO..",
      "....OOOOOOOOOOOOOOOOOOOOOOOOOO....",
    ]);
    fill(afro, 22, 22, 5, 5, "S");
    fill(afro, 37, 22, 5, 5, "S");
    stamp(afro, 22, 22, [".WWW.", "WWWWW", "WWEWW", "WWWWW", ".WWW."]);
    stamp(afro, 37, 22, [".WWW.", "WWWWW", "WWEWW", "WWWWW", ".WWW."]);
    fill(afro, 27, 28, 10, 4, "S");
    stamp(afro, 29, 28, [".OOOO.", "ORRRRO", "ORRRRO", ".OOOO."]);

    const afroDizzy = clone(afro);
    fill(afroDizzy, 22, 22, 5, 5, "S");
    fill(afroDizzy, 37, 22, 5, 5, "S");
    stamp(afroDizzy, 22, 22, ["E...E", ".E.E.", "..E..", ".E.E.", "E...E"]);
    stamp(afroDizzy, 37, 22, ["E...E", ".E.E.", "..E..", ".E.E.", "E...E"]);
    fill(afroDizzy, 27, 28, 10, 4, "S");
    stamp(afroDizzy, 29, 29, ["m.mm.m"]);
    return { goggleFlash, afro, afroDizzy };
  },
  props: {
    default: partNative(44, 34, [
      "...wwww...",
      "...wCCw...",
      "..wVVVVw..",
      ".wVVWWVVw.",
      "wVVVVVVVVw",
      ".wwwwwwww.",
    ]),
    flaskPurple: partNative(44, 34, [
      "...wwww...",
      "...wuuw...",
      "..wUUUUw..",
      ".wUUWWUUw.",
      "wUUUUUUUUw",
      ".wwwwwwww.",
    ]),
    mushroom: partNative(38, 16, [
      ".....MMMMMMMM.....",
      "...MMWWMMMMWWMM...",
      "..MMWWMMMMMMWWMM..",
      ".MMMMMMMMMMMMMMMM.",
      "MMWWMMMMWWMMMMWWMM",
      ".mmmmmmmmmmmmmmmm.",
      "......WWWWWW......",
      "......WwwwwW......",
      "......WWWWWW......",
      ".....wVVVVVVw.....",
      "....wVVVVVVVVw....",
      ".....wwwwwwww.....",
    ]),
    atomCrown: partNative(12, 2, [
      "..............CCCC..............",
      "........CCC..........CCC........",
      "....CC........YYYY........CC....",
      "..U..........YYWWYY..........U..",
      "....CC........YYYY........CC....",
      "........CCC..........CCC........",
      "..............UUUU..............",
    ]),
  },
});

const SCIENTIST_SETTLE = { settleArmL: "down", settleArmR: "down", settleProp: "default" };

const scientist = () => makeRiggedSprite({
  id: "scientist",
  name: "科学家",
  gender: "female",
  palette: makePalette(SKIN.peach, { H: "#544a78", h: "#8b7fc0", k: "#332c4d" }),
  buildRig: scientistRig,
  buildAnimations: () => [
    // 1. 药水长蘑菇 — 侧面小心滴药 → 咕噜冒泡 → 啵地长出巨型发光蘑菇 → 星星眼崇拜
    storyClip("flask", "药水长蘑菇", [
      {
        ms: 520, hold: 700, angle: "side",
        head: { variant: "calm", rot: 6 }, torso: "leanR1",
        armL: "forward", armR: "mid",
        prop: "default",
        fx: { art: "bubble", x: 2, y: 14, opacity: 0.9 },
      },
      {
        ms: 560, hold: 760, angle: "side", ease: "easeInOutCubic",
        head: { variant: "starry", rot: 3 }, torso: "normal",
        armL: "mid", armR: "forwardHigh",
        prop: { variant: "default", y: -2 },
        fx: { art: "bubbles", x: 4, y: 8, opacity: 1 },
      },
      {
        ms: 600, hold: 840, angle: "front", ease: "easeOutBack",
        body: { sy: 1.03, sx: 0.98 },
        head: { variant: "shock", rot: -6 }, torso: "normal",
        armL: "highOut", armR: "mid", legL: "halfWide", legR: "halfWide",
        prop: { variant: "mushroom", y: -1, sx: 1.05, sy: 1.05 },
        fx: { art: "sparkles", x: 4, y: -2, opacity: 1 },
      },
      {
        ms: 580, hold: 1200, angle: "front", ease: "easeInOutCubic",
        body: { sy: 1, sx: 1 },
        head: { variant: "starry", rot: -9 }, torso: "normal",
        armL: "mid", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "mushroom", y: -2, sx: 1.1, sy: 1.1 },
        fx: { art: "stars", x: 2, y: -2, opacity: 1 },
        fx2: { art: "aura", x: 0, y: 2, opacity: 0.9 },
      },
      {
        ms: 560, hold: 860, angle: "front", ease: "easeInOutCubic",
        head: { variant: "happy", rot: 4 }, torso: "normal",
        armL: "up", armR: "mid",
        prop: "mushroom",
        fx: { art: "hearts", x: 0, y: -2, opacity: 0.95 },
      },
      {
        ms: 520, hold: 600, angle: "front", ease: "easeOutCubic",
        head: "wink", armL: "down", armR: "down", prop: "default",
      },
    ], { ...SCIENTIST_SETTLE, targetFrames: 27 }),

    // 2. 镜片反白光 — 侧面推护目镜 → 正面动漫级白光反光 → 召唤旋转原子光环 → 得意眨眼
    storyClip("atom", "镜片反白光", [
      {
        ms: 520, hold: 680, angle: "side",
        head: { variant: "calm", rot: 3 }, torso: "normal",
        armL: "down", armR: "salute",
        prop: "default",
      },
      {
        ms: 600, hold: 840, angle: "front", ease: "easeOutBack",
        head: { variant: "goggleFlash", rot: -3 }, torso: "normal",
        armL: "down", armR: "salute",
        prop: false,
        fx: { art: "glint", x: 0, y: -4, opacity: 1 },
      },
      {
        ms: 580, hold: 800, angle: "front", ease: "easeInOutCubic",
        body: { y: -1 },
        head: { variant: "goggleFlash", rot: 0 }, torso: "normal",
        armL: "mid", armR: "mid", legL: "halfWide", legR: "halfWide",
        prop: { variant: "atomCrown", y: 0, rot: -10 },
        fx: { art: "aura", x: 0, y: 2, opacity: 0.95 },
      },
      {
        ms: 620, hold: 1200, angle: "front", ease: "easeInOutCubic",
        body: { y: -2 },
        head: { variant: "smug", rot: 4 }, torso: "normal",
        armL: "up", armR: "up", legL: "stand", legR: "stand",
        prop: { variant: "atomCrown", y: -2, rot: 14 },
        fx: { art: "sparkles", x: 0, y: -2, opacity: 1 },
        fx2: { art: "stars", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 560, hold: 840, angle: "front", ease: "easeOutCubic",
        body: { y: 0 },
        head: { variant: "wink", rot: -4 }, torso: "normal",
        armL: "down", armR: "mid",
        prop: "default",
        fx: { art: "sparkle", x: 8, y: 4, opacity: 0.95 },
      },
      {
        ms: 500, hold: 560, angle: "front", ease: "easeOutCubic",
        head: "happy", armL: "down", armR: "down", prop: "default",
      },
    ], { ...SCIENTIST_SETTLE, targetFrames: 27 }),

    // 3. 炸出毛绒头 — 侧面摇晃紫药 → 轻嘭白烟 → 顶着带小星星的毛绒爆炸头 → 淡定拍平
    storyClip("boom", "炸出毛绒头", [
      {
        ms: 520, hold: 680, angle: "side",
        head: { variant: "smug", rot: 3 }, torso: "normal",
        armL: "down", armR: "mid",
        prop: "flaskPurple",
        fx: { art: "bubbles", x: 4, y: 10, opacity: 0.9 },
      },
      {
        ms: 500, hold: 720, angle: "side", ease: "easeInOutCubic",
        head: { variant: "sweat", rot: -4 }, torso: "leanL1",
        armL: "mid", armR: "forwardHigh",
        prop: { variant: "flaskPurple", y: -2 },
        fx: { art: "exclaim", x: 6, y: 0 },
      },
      {
        ms: 480, hold: 780, angle: "front", ease: "easeOutBack",
        body: { sx: 1.07, sy: 0.93 },
        head: { variant: "afro", rot: 0 }, torso: "normal",
        armL: "highOut", armR: "highOut", legL: "halfWide", legR: "halfWide",
        prop: false,
        fx: { art: "smoke", x: 0, y: -4, sx: 1.22, sy: 1.15, opacity: 0.95 },
      },
      {
        ms: 580, hold: 1200, angle: "front", ease: "easeInOutCubic",
        body: { sx: 1, sy: 1 },
        head: { variant: "afro", rot: -4 }, torso: "normal",
        armL: "down", armR: "down", legL: "stand", legR: "stand",
        prop: false,
        fx: { art: "sparkle", x: 0, y: -4, opacity: 1 },
        fx2: { art: "smoke", x: 0, y: -10, sx: 0.85, sy: 0.85, opacity: 0.45 },
      },
      {
        ms: 620, hold: 920, angle: "front", ease: "easeInOutCubic",
        head: { variant: "afroDizzy", rot: 4 }, torso: "normal",
        armL: { variant: "up", rot: 12 }, armR: { variant: "up", rot: -12 },
        prop: false,
        fx: { art: "sweat", x: 0, y: 2, opacity: 0.9 },
      },
      {
        ms: 560, hold: 720, angle: "front", ease: "easeOutCubic",
        head: { variant: "wink", rot: -3 }, torso: "normal",
        armL: "down", armR: "mid", prop: "default",
        fx: { art: "sparkles", x: 0, y: -2, opacity: 0.9 },
      },
    ], { ...SCIENTIST_SETTLE, targetFrames: 27 }),

    // 4. 迷你口袋版 — 侧面小口试喝 → 缩成超萌迷你版挥手 → 左向小碎步 → 啵地弹回脸红
    storyClip("shrink", "迷你口袋版", [
      {
        ms: 520, hold: 680, angle: "side", facing: "right",
        head: { variant: "calm", rot: 4 }, torso: "normal",
        armL: "down", armR: "mid",
        prop: "flaskPurple",
        fx: { art: "bubbles", x: 4, y: 12, opacity: 0.85 },
      },
      {
        ms: 560, hold: 700, angle: "side", facing: "right", ease: "easeInOutCubic",
        head: { variant: "bliss", rot: -10 }, torso: "leanL1",
        armL: "down", armR: "salute",
        prop: { variant: "flaskPurple", x: -4, y: -8, rot: -20 },
      },
      {
        ms: 620, hold: 1180, angle: "front", facing: "right", ease: "easeOutBack",
        body: { sx: 0.56, sy: 0.56, y: 1 }, shadow: "tiny",
        head: { variant: "happy", rot: -6 }, torso: "normal",
        armL: "mid", armR: "up", legL: "halfWide", legR: "halfWide",
        prop: false,
        fx: { art: "hearts", x: 0, y: 12, sx: 0.9, sy: 0.9 },
        fx2: { art: "sparkles", x: 0, y: 10, opacity: 1 },
      },
      {
        ms: 660, hold: 920, angle: "side", facing: "left", ease: "easeInOutCubic",
        body: { sx: 0.58, sy: 0.58, x: -3, y: 1 }, shadow: "tiny",
        head: { variant: "starry", rot: 4 }, torso: "normal",
        armL: "mid", armR: "up", legL: "step", legR: "stand",
        prop: false,
        fx: { art: "stars", x: -4, y: 10, sx: 0.85, sy: 0.85 },
      },
      {
        ms: 600, hold: 880, angle: "front", facing: "right", ease: "easeOutBack",
        body: { sx: 1.03, sy: 0.97, x: 0, y: 0 }, shadow: "keep",
        head: { variant: "bliss", rot: 5 }, torso: "normal",
        armL: "highOut", armR: "highOut", legL: "stand", legR: "stand",
        prop: "default",
        fx: { art: "sparkles", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 520, hold: 620, angle: "front", ease: "easeOutCubic",
        body: { sx: 1, sy: 1 },
        head: "wink", armL: "down", armR: "down", prop: "default",
      },
    ], { ...SCIENTIST_SETTLE, targetFrames: 27 }),

    // 5. 公式飘成河 — 侧面托腮灵光一现 → 背面悬空写满星河公式 → 正面公式化作萤火光环
    storyClip("eureka_eq", "公式飘成河", [
      {
        ms: 520, hold: 680, angle: "side",
        head: { variant: "calm", rot: -5 }, torso: "normal",
        armL: "down", armR: "salute",
        prop: false,
        fx: { art: "question", x: 4, y: 0 },
      },
      {
        ms: 560, hold: 780, angle: "side", ease: "easeInOutCubic",
        head: { variant: "starry", rot: 3 }, torso: "leanR1",
        armL: "mid", armR: { variant: "highOut", rot: -8 },
        prop: false,
        fx: { ...FX_MATH_RIVER, x: 4, y: 2, opacity: 0.92 },
      },
      {
        ms: 680, hold: 960, angle: "back", ease: "easeInOutCubic",
        head: { variant: "starry", rot: -3 }, torso: "normal",
        armL: { variant: "up", rot: -8 }, armR: { variant: "up", rot: 8 },
        legL: "halfWide", legR: "halfWide",
        prop: false,
        fx: { ...FX_MATH_RIVER, x: 0, y: -2, sx: 1.08, sy: 1.08, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 660, hold: 1200, angle: "front", ease: "easeOutBack",
        body: { y: -3 },
        head: { variant: "bliss", rot: -4 }, torso: "normal",
        armL: "highOut", armR: "highOut", legL: "stand", legR: "stand",
        prop: false, shadow: "shrink",
        fx: { art: "halo", x: 0, y: -2, opacity: 1 },
        fx2: { ...FX_MATH_RIVER, x: 0, y: -1, opacity: 0.95 },
      },
      {
        ms: 560, hold: 860, angle: "front", ease: "easeInOutCubic",
        body: { y: 0 },
        head: { variant: "happy", rot: 4 }, torso: "normal",
        armL: "down", armR: "up",
        prop: "default",
        fx: { art: "check", x: 0, y: -2, opacity: 0.95 },
      },
      {
        ms: 500, hold: 580, angle: "front", ease: "easeOutCubic",
        head: "wink", armL: "down", armR: "down", prop: "default",
      },
    ], { ...SCIENTIST_SETTLE, targetFrames: 27 }),
  ],
});

export const ROLE_FACTORIES_1 = { coder, doctor, chef, artist, scientist };
export const ROLE_IDS_1 = Object.freeze(Object.keys(ROLE_FACTORIES_1));
