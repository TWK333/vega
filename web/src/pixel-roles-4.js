// Sculpted 64×64 pixel citizens (Shard 4: roles 16–20): athlete, pilot, mechanic, baker, ninja.
// Phase-2 Redesigned Characters & Smooth 60fps Long-Form Whimsical Story Clips (7.2–9.2s).

import {
  SKIN, blank, buildCharacterRig, clone, fill, fillRounded, kf, makePalette, makePropArt, makeRiggedSprite, partNative, partPatch, px, stamp, stamp2x, storyClip,
} from "./pixel-rig.js";

// ============================================================================
// 16. 运动员 (男) — 指尖转火球 / 弹跳摘云朵 / 捧杯下彩带 / 慢动作暴扣 / 爆气变太阳
// ============================================================================

const ATHLETE_BALL = partNative(43, 40, [
  "...FFFFFF...",
  ".FFyFFFFKFF.",
  ".FyFFFFFFKF.",
  "FFFFKKKKFFFF",
  "FFFKFFFFKFFF",
  "FFFKFFFFKFFF",
  "FFFFKKKKFFFF",
  ".FFKFFFFBFF.",
  ".FFBFFFFBFF.",
  "...BBBBBB...",
]);

const ATHLETE_FIREBALL = partNative(41, 36, [
  "......RR......",
  "....RRFFRR....",
  "..RRFFYYFFRR..",
  ".RFFyFFFFKFFR.",
  ".RFyFFFFFFKFR.",
  "RFFFFKKKKFFFFR",
  "RFFFKFFFFKFFFR",
  "RFFFKFFFFKFFFR",
  "RFFFFKKKKFFFFR",
  ".RFFKFFFFBFFR.",
  "..RRBBBBBBFR..",
  "....RRFFRR....",
]);

const ATHLETE_TROPHY = partNative(40, 22, [
  "..YYYYYYYYYY..",
  "YY.YYyWWyYY.YY",
  "Y..YYYYYYYY..Y",
  "YY..YYYYYY..YY",
  "..YY.YYYY.YY..",
  ".....YYYY.....",
  "......YY......",
  "....YYYYYY....",
  "...BBYYYYBB...",
]);

const ATHLETE_HOOP = partNative(44, 10, [
  ".WWWWWWWWWWWW.",
  "WggggggggggggW",
  "WgWWWWWWWWWWgW",
  "WgWWRRRRRRWWgW",
  "WgWWRWWWWWRWgW",
  "WgWWRRRRRRWWgW",
  "WggggggggggggW",
  "..FFFFFFFFFF..",
  "...W.W.W.W.W..",
  "....W.W.W.W...",
  "....w.w.w.w...",
]);

const ATHLETE_SUN_HALO = partNative(10, 4, [
  ".....................YY.....................",
  ".....................YY.....................",
  "........YY...........yy...........YY........",
  ".........YY......YYYYYYYYYY......YY.........",
  "..........yy..YYYYyWWWWWWyYYYY..yy..........",
  "............YYYYyWWyyyyyyWWyYYYY............",
  "...........YYYyyyyYYYYYYYYyyyyYYY...........",
  ".....YY...YYYyyYYYYYYYYYYYYYYyyYYY...YY.....",
  "....YYYY..YYyyYYYYYYYYYYYYYYYYyyYY..YYYY....",
  ".........YYYyyYYYYYYYYYYYYYYYYyyYYY.........",
  ".........YYYyyYYYYYYYYYYYYYYYYyyYYY.........",
  "....YYYY..YYyyYYYYYYYYYYYYYYYYyyYY..YYYY....",
  ".....YY...YYYyyYYYYYYYYYYYYYYyyYYY...YY.....",
  "...........YYYyyyyYYYYYYYYyyyyYYY...........",
  "............YYYYyWWyyyyyyWWyYYYY............",
]);

const athleteRig = () => buildCharacterRig({
  gender: "male",
  hairStyle: "spiky",
  eyeStyle: "crisp",
  coat: "jersey",
  legs: "shorts",
  boots: "white",
  hatKind: "headband",
  hatFn(g) {
    // Sculpted athletic sweatband with bright highlight stripe & star badge
    fill(g, 19, 14, 26, 4, "A");
    fill(g, 20, 14, 24, 1, "a");
    fill(g, 20, 17, 24, 1, "d");
    fill(g, 30, 14, 4, 4, "W");
    px(g, 31, 15, "Y"); px(g, 32, 15, "Y");
    // Cute side knot tail peeking on the left
    stamp(g, 15, 15, ["..AAA", ".AAd.", "AA..."]);
  },
  extraTorso(g) {
    // Sporty striped trim along jersey sides & collar
    fill(g, 21, 37, 2, 12, "W");
    fill(g, 41, 37, 2, 12, "W");
    fill(g, 27, 36, 10, 1, "a");
  },
  props: {
    default: ATHLETE_BALL,
    fireball: ATHLETE_FIREBALL,
    trophy: ATHLETE_TROPHY,
    hoop: ATHLETE_HOOP,
    sunHalo: ATHLETE_SUN_HALO,
  },
  sideProps: {
    hoop: clone(ATHLETE_HOOP),
    sunHalo: clone(ATHLETE_SUN_HALO),
  },
  backProps: {
    sunHalo: clone(ATHLETE_SUN_HALO),
  },
});

const athlete = () => makeRiggedSprite({
  id: "athlete",
  name: "运动员",
  gender: "male",
  palette: makePalette(SKIN.deep, { H: "#211d2b", h: "#494060", k: "#120f1a" }),
  buildRig: athleteRig,
  buildAnimations: () => [
    // 1. 指尖转火球: calm rhythmic side dribble → ball ignites → front fingertip flame-spin freeze → starry wink!
    storyClip("dribble", "指尖转火球", [
      {
        ms: 500, hold: 450, angle: "side",
        body: { y: 0, sx: 1, sy: 1 }, head: { variant: "calm", rot: 4 },
        armL: "back", armR: { variant: "down", rot: 6 }, legL: "halfWide", legR: "halfWide",
        prop: { variant: "default", x: 1, y: 2 },
      },
      {
        ms: 520, hold: 420, ease: "easeInOutCubic",
        body: { y: 2, sx: 1.05, sy: 0.94 }, head: { variant: "smug", rot: 7 }, torso: "leanR1",
        armL: "back", armR: { variant: "forwardLow", rot: 12 }, legL: "halfCrouch", legR: "halfCrouch",
        prop: { variant: "default", x: 3, y: 8, sx: 1.08, sy: 0.90 },
      },
      {
        ms: 540, hold: 480, ease: "easeOutCubic",
        body: { y: -2, sx: 0.97, sy: 1.04 }, head: { variant: "happy", rot: -4 }, torso: "normal",
        armL: "mid", armR: { variant: "mid", rot: -12 }, legL: "wide", legR: "step",
        prop: { variant: "fireball", x: 3, y: -6, rot: 90 },
        fx: { art: "flame", x: 16, y: 12, sx: 0.85, sy: 0.85, opacity: 0.95 },
      },
      {
        ms: 680, hold: 520, ease: "easeInOutCubic", angle: "front",
        body: { y: -1, sx: 0.99, sy: 1.02 }, head: { variant: "starry", rot: -6 },
        armL: { variant: "lowOut", rot: 8 }, armR: { variant: "up", rot: -6 }, legL: "halfWide", legR: "stand",
        prop: { variant: "fireball", x: 1, y: -22, rot: 220 },
        fx: { art: "sparkles", x: 0, y: -4, opacity: 1 },
        fx2: { art: "flame", x: 19, y: -6, sx: 0.75, sy: 0.75, opacity: 0.9 },
      },
      {
        ms: 600, hold: 1150, ease: "easeOutBack",
        body: { y: 0, sx: 1.02, sy: 0.99 }, head: { variant: "wink", rot: 6 },
        armL: { variant: "flex", rot: -8 }, armR: { variant: "up", rot: -4 }, legL: "stand", legR: "halfWide",
        prop: { variant: "fireball", x: 1, y: -23, rot: 360, sx: 1.05, sy: 1.05 },
        fx: { art: "sparkles", x: 0, y: -6, sx: 1.06, sy: 1.06, opacity: 1 },
        fx2: { art: "star", x: 18, y: -4, rot: 12, opacity: 1 },
      },
      {
        ms: 560, hold: 480, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "happy", rot: 2 },
        armL: "down", armR: { variant: "down", rot: 4 }, legL: "stand", legR: "stand",
        prop: { variant: "default", x: 0, y: 0, rot: 0 },
        fx: { art: "sparkles", x: 0, y: -8, opacity: 0 },
      },
    ], { settleProp: "default" }),

    // 2. 弹跳摘云朵: deep calm squat → joyful spring up to boop a fluffy floating cloud → soft heroic landing!
    storyClip("warmup", "弹跳摘云朵", [
      {
        ms: 500, hold: 450, angle: "side",
        body: { y: 0 }, head: { variant: "calm", rot: -10 },
        armL: "down", armR: "down", legL: "stand", legR: "stand", prop: false,
        fx: { art: "cloud", x: 6, y: -2, opacity: 0.95 },
      },
      {
        ms: 620, hold: 580, ease: "easeInOutCubic",
        body: { y: 3, sx: 1.09, sy: 0.89 }, head: { variant: "smug", rot: -8 }, torso: "leanR1",
        armL: { variant: "back", rot: 14 }, armR: { variant: "back", rot: 14 }, legL: "crouch", legR: "crouch", prop: false,
        fx: { art: "cloud", x: 4, y: -1, opacity: 1 },
      },
      {
        ms: 540, hold: 450, ease: "easeOutCubic",
        body: { y: -10, sx: 0.93, sy: 1.09, rot: -4 }, head: { variant: "happy", rot: -12 }, torso: "normal",
        armL: { variant: "up", rot: -10 }, armR: { variant: "up", rot: -12 }, legL: "step", legR: "kick", prop: false,
        shadow: "tiny",
        fx: { art: "cloud", x: 2, y: -2, sx: 1.05, sy: 0.95, opacity: 1 },
      },
      {
        ms: 520, hold: 1100, ease: "easeOutBack",
        body: { y: -12, sx: 0.96, sy: 1.05, rot: -2 }, head: { variant: "starry", rot: -6 },
        armL: { variant: "up", rot: -6 }, armR: { variant: "up", rot: -4 }, legL: "kick", legR: "step", prop: false,
        shadow: "tiny",
        fx: { art: "cloud", x: 2, y: -5, sx: 1.12, sy: 0.88, opacity: 1 },
        fx2: { art: "sparkles", x: 2, y: -4, opacity: 1 },
      },
      {
        ms: 600, hold: 460, ease: "easeInOutCubic",
        body: { y: 2, sx: 1.08, sy: 0.92, rot: 0 }, head: { variant: "happy", rot: 4 },
        armL: "lowOut", armR: "lowOut", legL: "wide", legR: "wide", prop: false,
        shadow: "keep",
        fx: { art: "cloud", x: 10, y: -8, opacity: 0.7 },
        fx2: { art: "sparkles", x: 2, y: -6, opacity: 0 },
      },
      {
        ms: 620, hold: 620, ease: "easeOutCubic", angle: "front",
        body: { y: 0, sx: 1, sy: 1 }, head: { variant: "wink", rot: 5 },
        armL: "down", armR: "salute", legL: "stand", legR: "stand", prop: false,
        fx: { art: "cloud", x: 14, y: -10, opacity: 0 },
        fx2: { art: "star", x: 16, y: 2, opacity: 1 },
      },
    ], { settleProp: "default" }),

    // 3. 捧杯下彩带: proud back #7 jersey reveal → side:left victory parade → front blissful confetti rain!
    storyClip("trophy", "捧杯下彩带", [
      {
        ms: 500, hold: 550, angle: "back",
        body: { y: 0 }, head: { variant: "happy", rot: -4 },
        armL: "flex", armR: { variant: "up", rot: -6 }, legL: "halfWide", legR: "halfWide",
        prop: { variant: "trophy", x: 0, y: -4 },
        fx: { art: "sparkles", x: 0, y: -4, opacity: 0.85 },
      },
      {
        ms: 700, hold: 850, ease: "easeInOutCubic", angle: "side", facing: "left",
        body: { y: -2, sx: 0.99, sy: 1.03 }, head: { variant: "starry", rot: -6 }, torso: "leanL1",
        armL: "up", armR: "up", legL: "step", legR: "stand",
        prop: { variant: "trophy", x: -4, y: -8, rot: -6 },
        fx: { art: "confetti", x: 0, y: -6, opacity: 1 },
      },
      {
        ms: 720, hold: 550, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { y: -3, sx: 0.97, sy: 1.04 }, head: { variant: "happy", rot: 4 },
        armL: { variant: "up", rot: -10 }, armR: { variant: "up", rot: 10 }, legL: "halfWide", legR: "halfWide",
        prop: { variant: "trophy", x: -12, y: -14, rot: 4, sx: 1.06, sy: 1.06 },
        fx: { art: "confetti", x: 0, y: 2, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -4, opacity: 1 },
      },
      {
        ms: 560, hold: 1200, ease: "easeOutBack",
        body: { y: 0, sx: 1.02, sy: 0.99 }, head: { variant: "bliss", rot: -5 },
        armL: { variant: "highOut", rot: -6 }, armR: { variant: "up", rot: 4 }, legL: "stand", legR: "stand",
        prop: { variant: "trophy", x: -12, y: -16, rot: 0, sx: 1.08, sy: 1.08 },
        fx: { art: "confetti", x: 0, y: 12, opacity: 0.95 },
        fx2: { art: "crown", x: 0, y: -4, opacity: 0.95 },
      },
      {
        ms: 580, hold: 520, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "happy", rot: 2 },
        armL: "down", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "trophy", x: -2, y: -2, sx: 1, sy: 1 },
        fx: { art: "confetti", x: 0, y: 20, opacity: 0 },
        fx2: { art: "crown", x: 0, y: -6, opacity: 0 },
      },
    ], { settleProp: "default" }),

    // 4. 慢动作暴扣: side gather crouch → cinematic slow-mo hang-time with golden star trail → soft heroic touchdown!
    storyClip("dunk", "慢动作暴扣", [
      {
        ms: 480, hold: 480, angle: "side",
        body: { y: 0 }, head: { variant: "calm", rot: 4 }, torso: "leanR1",
        armL: "back", armR: "forwardLow", legL: "step", legR: "stand",
        prop: { variant: "default", x: 2, y: 0 },
        backProp: { variant: "hoop", x: 2, y: -2, opacity: 0.95 },
      },
      {
        ms: 560, hold: 520, ease: "easeInOutCubic",
        body: { y: 3, sx: 1.08, sy: 0.90 }, head: { variant: "angry", rot: -4 }, torso: "leanR",
        armL: "back", armR: "back", legL: "crouch", legR: "crouch",
        prop: { variant: "default", x: -10, y: 4 },
        backProp: { variant: "hoop", x: 2, y: -2, opacity: 1 },
      },
      {
        ms: 720, hold: 1180, ease: "easeOutCubic",
        body: { y: -12, x: 2, rot: -10, sx: 0.95, sy: 1.07 }, head: { variant: "starry", rot: -6 }, torso: "normal",
        armL: { variant: "highOut", rot: -12 }, armR: { variant: "up", rot: -16 }, legL: "kick", legR: "step",
        prop: { variant: "fireball", x: -6, y: -22, rot: -15 },
        backProp: { variant: "hoop", x: 2, y: -2, opacity: 1 },
        shadow: "tiny",
        fx: { art: "stars", x: -4, y: 4, opacity: 1 },
        fx2: { art: "sparkles", x: 8, y: -4, opacity: 1 },
      },
      {
        ms: 540, hold: 520, ease: "easeInQuad",
        body: { y: 2, x: 0, rot: 0, sx: 1.09, sy: 0.91 }, head: { variant: "happy", rot: 4 },
        armL: "lowOut", armR: { variant: "mid", rot: 14 }, legL: "wide", legR: "wide",
        prop: { variant: "default", x: 4, y: 6 },
        backProp: { variant: "hoop", x: 2, y: 0, rot: 4, opacity: 0.85 },
        shadow: "keep",
        fx: { art: "sparkles", x: 6, y: 8, sx: 1.15, sy: 1.15, opacity: 1 },
      },
      {
        ms: 660, hold: 880, ease: "easeOutBack", angle: "front",
        body: { y: 0, sx: 1.02, sy: 1 }, head: { variant: "smug", rot: -4 },
        armL: "flex", armR: "flex", legL: "halfWide", legR: "halfWide",
        prop: { variant: "default", x: 0, y: 0 },
        backProp: false,
        fx: { art: "star", x: -16, y: 0, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -4, opacity: 0 },
      },
    ], { settleProp: "default" }),

    // 5. 爆气变太阳: back #7 flex → front double-bicep power-up → golden aura rises into smiling sun halo behind him!
    storyClip("flex", "爆气变太阳", [
      {
        ms: 500, hold: 620, angle: "back",
        body: { y: 0 }, head: { variant: "calm", rot: 0 },
        armL: "flex", armR: "flex", legL: "halfWide", legR: "halfWide", prop: false,
      },
      {
        ms: 680, hold: 540, ease: "easeInOutCubic", angle: "front",
        body: { y: 1, sx: 1.05, sy: 0.95 }, head: { variant: "angry", rot: 0 },
        armL: { variant: "flex", rot: -8 }, armR: { variant: "flex", rot: 8 }, legL: "wide", legR: "wide", prop: false,
        fx: { art: "aura", x: 0, y: 4, opacity: 0.85 },
      },
      {
        ms: 640, hold: 580, ease: "easeOutCubic",
        body: { y: -2, sx: 1.04, sy: 1.03 }, head: { variant: "glow", rot: -3 },
        armL: { variant: "flex", rot: -14 }, armR: { variant: "flex", rot: 14 }, legL: "wide", legR: "wide", prop: false,
        backProp: { variant: "sunHalo", x: 0, y: 6, sx: 0.72, sy: 0.72, opacity: 0.9 },
        fx: { art: "aura", x: 0, y: 0, sx: 1.06, sy: 1.06, opacity: 1 },
      },
      {
        ms: 680, hold: 1220, ease: "easeOutBack",
        body: { y: -1, sx: 1.03, sy: 1.02 }, head: { variant: "wink", rot: 5 },
        armL: { variant: "flex", rot: -10 }, armR: { variant: "flex", rot: 10 }, legL: "wide", legR: "wide", prop: false,
        backProp: { variant: "sunHalo", x: 0, y: -2, sx: 1.06, sy: 1.06, rot: 12, opacity: 1 },
        fx: { art: "sun", x: 0, y: -5, sx: 1.05, sy: 1.05, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 600, hold: 560, ease: "easeInOutCubic",
        body: { y: 0, sx: 1, sy: 1 }, head: { variant: "happy", rot: 0 },
        armL: "down", armR: "flex", legL: "stand", legR: "stand", prop: "default",
        backProp: { variant: "sunHalo", x: 0, y: -4, sx: 1.1, sy: 1.1, opacity: 0 },
        fx: { art: "sun", x: 0, y: -8, opacity: 0 },
        fx2: { art: "sparkles", x: 0, y: -4, opacity: 0 },
      },
    ], { settleProp: "default" }),
  ],
});

// ============================================================================
// 17. 机长 (女) — 墨镜反星光 / 纸飞机冲天 / 塔台报天气 / 云海兜个风 / 稳如老机长
// ============================================================================

const PILOT_PAPER_PLANE = partNative(40, 26, [
  "........WWWW..",
  ".....WWWCCWW..",
  "..WWWWCCCWWW..",
  "WWWWwCCCCWW...",
  "..wwwCCWWW....",
  "....wwWW......",
  ".....wW.......",
]);

const PILOT_MINI_JET = partNative(22, 10, [
  "........WW........",
  ".......WAAW.......",
  "....WWWACCAWWW....",
  ".WWWWAAAAAAAAWWWW.",
  "wWWAAAYYAAAYYAAWW.",
  "...wwwwAAAAwwww...",
  "......AA..AA......",
]);

const PILOT_CLOUD = partNative(4, 6, [
  ".....WWWWWW.....",
  "...WWWWWWWWWW...",
  "..WWWWWWWWWWWW..",
  ".wWWWWWWWWWWWWw.",
  "..wwwwwwwwwwww..",
]);

const pilotRig = () => buildCharacterRig({
  gender: "female",
  hairStyle: "bob",
  eyeStyle: "shades",
  coat: "pilot",
  hatKind: "pilot",
  boots: "dark",
  hatFn(g) {
    // Sculpted captain's peaked cap with golden winged emblem & gleaming visor
    fillRounded(g, 18, 4, 28, 8, "A", 2);
    fill(g, 20, 4, 24, 2, "a");
    fill(g, 19, 10, 26, 2, "d");
    // Golden braided band & center wings emblem
    fill(g, 20, 11, 24, 2, "Y");
    stamp(g, 26, 6, ["Y...YY...Y", ".YYyWWyYY.", "...YYYY..."]);
    // Shiny peaked visor
    fill(g, 19, 13, 26, 3, "O");
    fill(g, 22, 13, 8, 1, "g");
  },
  extraTorso(g) {
    // Golden aviator wings pin + crisp double-breasted buttons
    stamp(g, 23, 40, ["Y.YY.Y", ".YYYY."]);
    px(g, 27, 45, "Y"); px(g, 36, 45, "Y");
  },
  props: {
    paperPlane: PILOT_PAPER_PLANE,
    miniJet: PILOT_MINI_JET,
    cloud: PILOT_CLOUD,
  },
  sideProps: {
    paperPlane: clone(PILOT_PAPER_PLANE),
    miniJet: clone(PILOT_MINI_JET),
    cloud: clone(PILOT_CLOUD),
  },
  backProps: {
    cloud: clone(PILOT_CLOUD),
  },
});

const pilot = () => makeRiggedSprite({
  id: "pilot",
  name: "机长",
  gender: "female",
  palette: makePalette(SKIN.peach, { H: "#3a2622", h: "#6b473e", k: "#201311" }),
  buildRig: pilotRig,
  buildIdleKeyframe: () => kf({ prop: false }),
  buildAnimations: () => [
    // 1. 墨镜反星光: adjusts cap in side profile → crisp front salute as shimmering glint sweeps shades while clouds drift!
    storyClip("salute", "墨镜反星光", [
      {
        ms: 500, hold: 520, angle: "side",
        body: { y: 0 }, head: { variant: "calm", rot: -3 },
        armL: "down", armR: "salute", legL: "stand", legR: "stand", prop: false,
        backProp: { variant: "cloud", x: -4, y: 2, opacity: 0.9 },
      },
      {
        ms: 680, hold: 480, ease: "easeInOutCubic", angle: "front",
        body: { y: -1, sx: 0.99, sy: 1.02 }, head: { variant: "calm", rot: -4 },
        armL: "back", armR: "salute", legL: "stand", legR: "stand", prop: false,
        backProp: { variant: "cloud", x: 10, y: 0, opacity: 0.95 },
        fx: { art: "glint", x: -8, y: 3, sx: 0.85, opacity: 0.95 },
      },
      {
        ms: 640, hold: 1120, ease: "easeOutCubic",
        body: { y: -1, sx: 1, sy: 1.02 }, head: { variant: "flash", rot: 4 }, torso: "leanL1",
        armL: "back", armR: { variant: "salute", rot: -4 }, legL: "stand", legR: "halfWide", prop: false,
        backProp: { variant: "cloud", x: 24, y: -1, opacity: 0.95 },
        fx: { art: "glint", x: 8, y: 3, sx: 1.05, opacity: 1 },
        fx2: { art: "sparkles", x: 2, y: -2, opacity: 1 },
      },
      {
        ms: 580, hold: 880, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "smug", rot: 3 }, torso: "normal",
        armL: "down", armR: "salute", legL: "stand", legR: "stand", prop: false,
        backProp: { variant: "cloud", x: 36, y: 0, opacity: 0.5 },
        fx: { art: "glint", x: 14, y: 3, opacity: 0 },
        fx2: { art: "star", x: 15, y: 4, rot: 15, opacity: 1 },
      },
      {
        ms: 560, hold: 480, ease: "easeOutCubic",
        body: { y: 0 }, head: { variant: "happy", rot: 0 },
        armL: "down", armR: "down", legL: "stand", legR: "stand", prop: false,
        backProp: false,
        fx2: { art: "star", x: 16, y: 2, opacity: 0 },
      },
    ], { settleProp: false }),

    // 2. 纸飞机冲天: carefully aims paper plane → launches it soaring up leaving a fluffy cloud ribbon → proud salute!
    storyClip("takeoff", "纸飞机冲天", [
      {
        ms: 500, hold: 520, angle: "side",
        body: { y: 0 }, head: { variant: "calm", rot: -3 }, torso: "leanL1",
        armL: "forwardLow", armR: { variant: "highOut", rot: -10 }, legL: "halfWide", legR: "stand",
        prop: { variant: "paperPlane", x: -4, y: 2, rot: -12 },
      },
      {
        ms: 540, hold: 460, ease: "easeInOutCubic",
        body: { y: 1, sx: 1.03, sy: 0.97 }, head: { variant: "smug", rot: -6 }, torso: "leanL",
        armL: "back", armR: { variant: "highOut", rot: -18 }, legL: "wide", legR: "stand",
        prop: { variant: "paperPlane", x: -8, y: 3, rot: -18 },
      },
      {
        ms: 620, hold: 500, ease: "easeOutCubic",
        body: { y: -1, sx: 0.98, sy: 1.03 }, head: { variant: "happy", rot: -10 }, torso: "leanR1",
        armL: "back", armR: { variant: "forwardHigh", rot: -10 }, legL: "step", legR: "wide",
        prop: { variant: "paperPlane", x: 6, y: -10, rot: -26 },
        fx: { art: "cloud", x: 2, y: 10, sx: 0.65, sy: 0.65, opacity: 0.9 },
      },
      {
        ms: 720, hold: 1050, ease: "easeOutCubic",
        body: { y: 0 }, head: { variant: "starry", rot: -14 }, torso: "normal",
        armL: "down", armR: "up", legL: "stand", legR: "stand",
        prop: { variant: "paperPlane", x: 14, y: -22, rot: -32, sx: 0.85, sy: 0.85 },
        fx: { art: "cloud", x: 8, y: 2, sx: 0.85, sy: 0.85, opacity: 0.95 },
        fx2: { art: "stars", x: 6, y: -2, opacity: 1 },
      },
      {
        ms: 660, hold: 880, ease: "easeInOutCubic", angle: "front",
        body: { y: 0 }, head: { variant: "flash", rot: 4 },
        armL: "back", armR: "salute", legL: "stand", legR: "stand",
        prop: false,
        fx: { art: "cloud", x: 14, y: -4, opacity: 0 },
        fx2: { art: "sparkles", x: 0, y: -3, opacity: 1 },
      },
    ], { settleProp: false }),

    // 3. 塔台报天气: taps headset → gentle cyan radio waves pulse → sunny mini cloud pops in → happy thumbs-up!
    storyClip("radio", "塔台报天气", [
      {
        ms: 500, hold: 520, angle: "side",
        body: { y: 0 }, head: { variant: "calm", rot: 3 },
        armL: "down", armR: "salute", legL: "stand", legR: "stand", prop: false,
      },
      {
        ms: 540, hold: 560, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "calm", rot: -2 }, torso: "leanR1",
        armL: "forwardLow", armR: "salute", legL: "stand", legR: "stand", prop: false,
        fx: { art: "soundwave", x: 2, y: 2, sx: 0.85, sy: 0.85, opacity: 0.95 },
      },
      {
        ms: 600, hold: 620, ease: "easeOutCubic",
        body: { y: -1 }, head: { variant: "happy", rot: -4 }, torso: "normal",
        armL: "forward", armR: "salute", legL: "stand", legR: "halfWide", prop: false,
        fx: { art: "soundwave", x: 7, y: 0, sx: 1.15, sy: 1.15, opacity: 1 },
        fx2: { art: "cloud", x: 6, y: -2, sx: 0.8, sy: 0.8, opacity: 0.95 },
      },
      {
        ms: 640, hold: 1150, ease: "easeOutBack", angle: "front",
        body: { y: -1, sx: 1.02, sy: 1.02 }, head: { variant: "starry", rot: 5 },
        armL: "down", armR: { variant: "up", rot: 6 }, legL: "stand", legR: "stand", prop: false,
        fx: { art: "sun", x: 10, y: -3, sx: 0.82, sy: 0.82, opacity: 1 },
        fx2: { art: "cloud", x: 4, y: 1, sx: 0.85, sy: 0.85, opacity: 1 },
      },
      {
        ms: 580, hold: 700, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "wink", rot: -3 },
        armL: "down", armR: "salute", legL: "stand", legR: "stand", prop: false,
        fx: { art: "sun", x: 10, y: -5, opacity: 0.4 },
        fx2: { art: "sparkles", x: 0, y: -4, opacity: 1 },
      },
    ], { settleProp: false }),

    // 4. 云海兜个风: mini jet loops in a wide graceful arc across the sky → she tracks smiling & salutes!
    storyClip("barrel", "云海兜个风", [
      {
        ms: 500, hold: 560, angle: "side", facing: "left",
        body: { y: 0 }, head: { variant: "calm", rot: -8 },
        armL: "down", armR: "highOut", legL: "stand", legR: "stand",
        prop: { variant: "miniJet", x: -16, y: 4, rot: -20 },
        fx: { art: "cloud", x: -10, y: 2, sx: 0.8, sy: 0.8, opacity: 0.85 },
      },
      {
        ms: 780, hold: 540, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { y: -1 }, head: { variant: "happy", rot: -12 }, torso: "leanL1",
        armL: "mid", armR: "up", legL: "halfWide", legR: "stand",
        prop: { variant: "miniJet", x: 2, y: -9, rot: 8 },
        fx: { art: "cloud", x: 0, y: -2, sx: 0.9, sy: 0.9, opacity: 0.95 },
        fx2: { art: "stars", x: 0, y: -2, opacity: 0.95 },
      },
      {
        ms: 700, hold: 880, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "starry", rot: -6 }, torso: "leanR1",
        armL: "down", armR: "highOut", legL: "stand", legR: "halfWide",
        prop: { variant: "miniJet", x: 18, y: -2, rot: 26 },
        fx: { art: "cloud", x: 12, y: 1, sx: 0.8, sy: 0.8, opacity: 0.85 },
        fx2: { art: "sparkles", x: 8, y: -2, opacity: 1 },
      },
      {
        ms: 680, hold: 1080, ease: "easeOutBack", angle: "front", facing: "right",
        body: { y: 0, sx: 1.02, sy: 1.01 }, head: { variant: "wink", rot: 4 }, torso: "normal",
        armL: "back", armR: "salute", legL: "stand", legR: "stand",
        prop: false,
        fx: { art: "stars", x: 0, y: -4, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -4, opacity: 0 },
      },
      {
        ms: 520, hold: 460, ease: "easeOutCubic",
        body: { y: 0 }, head: { variant: "happy", rot: 0 },
        armL: "down", armR: "down", legL: "stand", legR: "stand", prop: false,
        fx: { art: "stars", x: 0, y: -6, opacity: 0 },
      },
    ], { settleProp: false }),

    // 5. 稳如老机长: gentle cloud-gust sway left/right holding cap utterly deadpan → sunbeams break through → smug wink!
    storyClip("turbulence", "稳如老机长", [
      {
        ms: 500, hold: 480, angle: "front",
        body: { y: 0, rot: 0 }, head: { variant: "calm", rot: 0 },
        armL: "down", armR: "salute", legL: "halfWide", legR: "halfWide", prop: false,
        backProp: { variant: "cloud", x: 18, y: 0, opacity: 0.9 },
      },
      {
        ms: 680, hold: 620, ease: "easeInOutCubic",
        body: { x: -2, y: 1, rot: -7 }, head: { variant: "deadpan", rot: 5 }, torso: "leanL1",
        armL: { variant: "lowOut", rot: 12 }, armR: "salute", legL: "wide", legR: "wide", prop: false,
        backProp: { variant: "cloud", x: -8, y: 2, opacity: 1 },
        fx: { art: "cloud", x: -12, y: 4, sx: 0.75, sy: 0.75, opacity: 0.85 },
      },
      {
        ms: 720, hold: 640, ease: "easeInOutCubic",
        body: { x: 2, y: 1, rot: 7 }, head: { variant: "deadpan", rot: -5 }, torso: "leanR1",
        armL: { variant: "lowOut", rot: -10 }, armR: "salute", legL: "wide", legR: "wide", prop: false,
        backProp: { variant: "cloud", x: 16, y: 1, opacity: 0.9 },
        fx: { art: "cloud", x: 14, y: 2, sx: 0.75, sy: 0.75, opacity: 0.75 },
      },
      {
        ms: 640, hold: 1120, ease: "easeOutBack",
        body: { x: 0, y: 0, rot: 0, sx: 1.02, sy: 1.02 }, head: { variant: "smug", rot: 4 }, torso: "normal",
        armL: "back", armR: "salute", legL: "stand", legR: "stand", prop: false,
        backProp: false,
        fx: { art: "sun", x: 0, y: -4, sx: 0.9, sy: 0.9, opacity: 1 },
        fx2: { art: "glint", x: 0, y: 3, sx: 0.95, opacity: 0.95 },
      },
      {
        ms: 560, hold: 680, ease: "easeInOutCubic",
        body: { x: 0, y: 0, rot: 0 }, head: { variant: "wink", rot: -3 },
        armL: "down", armR: "salute", legL: "stand", legR: "stand", prop: false,
        fx: { art: "sun", x: 0, y: -6, opacity: 0 },
        fx2: { art: "sparkles", x: 0, y: -3, opacity: 1 },
      },
    ], { settleProp: false }),
  ],
});

// ============================================================================
// 18. 工程师 (男) — 扳手拧星星 / 齿轮奏交响 / 一敲就修好 / 电钻雕爱心 / 机油画腮红
// ============================================================================

const MECH_WRENCH = partNative(44, 24, [
  "..GG..GG..",
  ".GWWGGWWG.",
  ".GG....GG.",
  "..GG..GG..",
  "...GGGG...",
  "...GWWG...",
  "...GggG...",
  "...GWWG...",
  "...GggG...",
  "...GGGG...",
  "..GGggGG..",
  "...GGGG...",
]);

const MECH_STAR_BOLT = partNative(42, 18, [
  ".....YY.....",
  "....YWWY....",
  "YYYYYWWYYYYY",
  ".YYYWWWWYYY.",
  "..YYYYYYYY..",
  "..YY.gg.YY..",
  ".YY..GG..YY.",
  ".....gg.....",
]);

const MECH_GEAR_GOLD = partNative(24, 20, [
  "....YY..YY....",
  "..YYYYYYYYYY..",
  ".YYyYYYYYYyYY.",
  "YYYY..WW..YYYY",
  "YYY.WW..WW.YYY",
  "YYYY..WW..YYYY",
  ".YYyYYYYYYyYY.",
  "..YYYYYYYYYY..",
  "....YY..YY....",
]);

const MECH_GEAR_CYAN = partNative(36, 28, [
  "...CC..CC...",
  ".CCCCCCCCCC.",
  "CCcCCCCCCcCC",
  "CCC..WW..CCC",
  "CCcCCCCCCcCC",
  ".CCCCCCCCCC.",
  "...CC..CC...",
]);

const MECH_DRILL = partNative(42, 32, [
  ".YYYYYYg......",
  "YYyYYYYgGGGGG.",
  "YYYYYYYgWWWWW.",
  ".YYYYYYg......",
  "..YYgg........",
  "..YY..........",
]);

const MECH_HEART_SCULPT = partNative(40, 22, [
  "..MMMM..MMMM..",
  ".MMWWMMMMWWMM.",
  "MMWMMMMMMMMMMM",
  "MMMMMMMMMMMMMM",
  ".MMMMMMMMMMMM.",
  "..MMMMMMMMMM..",
  "...MMMMMMMM...",
  "....MMMMMM....",
  ".....MMMM.....",
  "......MM......",
]);

const MECH_WARN_BOX = partNative(44, 30, [
  "....RRRR....",
  "...RRWWRR...",
  "..RRRRRRRR..",
  ".gggggggggg.",
  ".gGGGGGGGGg.",
  ".gGRRggRRGg.",
  ".gggggggggg.",
]);

const MECH_PIPE = partNative(45, 28, [
  "....gggg..",
  "...gGGGGg.",
  ".ggggGGgg.",
  "gGGGGGGgg.",
  "gGGgggggg.",
  ".gg..OO...",
  ".....OO...",
]);

const mechanicRig = () => buildCharacterRig({
  gender: "male",
  hairStyle: "short",
  eyeStyle: "crisp",
  coat: "overalls",
  hatKind: "hardhat",
  boots: "brown",
  extraHeadKinds: ["oil"],
  hatFn(g) {
    // Sculpted yellow safety hardhat with central reinforced ridge & bright sheen
    fillRounded(g, 18, 5, 28, 10, "Y", 3);
    fill(g, 28, 3, 8, 9, "y");
    fill(g, 30, 4, 4, 6, "W");
    fill(g, 16, 13, 32, 3, "Y");
    fill(g, 17, 15, 30, 1, "F");
  },
  extraTorso(g) {
    // Brass buttons + tiny red pocket hanky/pencil on overalls bib
    fill(g, 29, 43, 6, 4, "d");
    px(g, 30, 42, "R"); px(g, 31, 42, "R"); px(g, 33, 41, "Y");
  },
  extraHeads(normal, mod) {
    const oil = mod((g) => {
      stamp2x(g, 10, 10, ["OO.OO..OOO", "OWEOOOWEOO", "OEEOOOEEOO", ".OO..OOOO."], false);
    });
    // Comical tiny oil plop on nose + flat deadpan eyes!
    const oilPlop = mod((g) => {
      fill(g, 22, 22, 5, 5, "S"); fill(g, 37, 22, 5, 5, "S");
      fill(g, 27, 28, 10, 4, "S");
      fill(g, 22, 24, 5, 2, "E"); fill(g, 37, 24, 5, 2, "E");
      fill(g, 29, 30, 6, 1, "m");
      // Tiny black oil drop right on his nose bridge!
      stamp(g, 29, 25, [".OO.", "OOwO", "OOOO", ".OO."]);
    });
    // Cool wiped grease-paint cheek stripe + confident grin!
    const oilStripe = mod((g) => {
      fill(g, 22, 22, 5, 5, "S"); fill(g, 37, 22, 5, 5, "S");
      fill(g, 27, 28, 10, 4, "S");
      fill(g, 22, 23, 5, 1, "k"); stamp(g, 23, 24, ["WEE", "EEE"]);
      stamp(g, 37, 23, ["EE...", "..EE.", "EE..."]);
      stamp(g, 29, 28, ["mmmmmm", "mWWWWm", ".mmmm."]);
      // Stylish cool black swipe across left cheek
      fill(g, 20, 27, 6, 2, "O");
      fill(g, 21, 29, 4, 1, "g");
    });
    return { oil, oilPlop, oilStripe };
  },
  props: {
    default: MECH_WRENCH,
    starBolt: MECH_STAR_BOLT,
    gearGold: MECH_GEAR_GOLD,
    gearCyan: MECH_GEAR_CYAN,
    drill: MECH_DRILL,
    heartSculpt: MECH_HEART_SCULPT,
    warnBox: MECH_WARN_BOX,
    pipe: MECH_PIPE,
  },
  sideProps: {
    default: clone(MECH_WRENCH),
    starBolt: clone(MECH_STAR_BOLT),
    drill: clone(MECH_DRILL),
    warnBox: clone(MECH_WARN_BOX),
    pipe: clone(MECH_PIPE),
  },
});

const mechanic = () => makeRiggedSprite({
  id: "mechanic",
  name: "工程师",
  gender: "male",
  palette: makePalette(SKIN.warm, { H: "#483226", h: "#785540", k: "#281b14" }),
  buildRig: mechanicRig,
  buildAnimations: () => [
    // 1. 扳手拧星星: fits wrench smoothly → steady turn with warm sparks → shiny star bolt pops out → proud nod!
    storyClip("wrench", "扳手拧星星", [
      {
        ms: 540, hold: 560, angle: "side",
        body: { y: 0 }, head: { variant: "calm", rot: 5 },
        armL: "forwardLow", armR: { variant: "mid", rot: -8 }, legL: "halfWide", legR: "stand",
        prop: { variant: "default", x: 1, y: 2, rot: -15 },
      },
      {
        ms: 620, hold: 540, ease: "easeInOutCubic",
        body: { y: 1, sx: 1.03, sy: 0.97 }, head: { variant: "angry", rot: 6 }, torso: "leanR1",
        armL: "forward", armR: { variant: "mid", rot: 22 }, legL: "wide", legR: "stand",
        prop: { variant: "default", x: 3, y: 4, rot: 28 },
        fx: { art: "sparkles", x: 14, y: 8, sx: 0.85, sy: 0.85, opacity: 0.95 },
      },
      {
        ms: 600, hold: 540, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "calm", rot: -2 }, torso: "leanL1",
        armL: "mid", armR: { variant: "highOut", rot: -16 }, legL: "halfWide", legR: "halfWide",
        prop: { variant: "default", x: 2, y: -4, rot: -24 },
        fx: { art: "sparkles", x: 14, y: 6, sx: 1.05, sy: 1.05, opacity: 1 },
      },
      {
        ms: 600, hold: 1180, ease: "easeOutBack", angle: "front",
        body: { y: -1, sx: 0.99, sy: 1.03 }, head: { variant: "starry", rot: -5 }, torso: "normal",
        armL: "lowOut", armR: "highOut", legL: "stand", legR: "stand",
        prop: { variant: "starBolt", x: 2, y: -6, rot: 12, sx: 1.1, sy: 1.1 },
        fx: { art: "sparkles", x: 0, y: -4, opacity: 1 },
        fx2: { art: "star", x: -16, y: 2, rot: -12, opacity: 1 },
      },
      {
        ms: 600, hold: 680, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "smug", rot: 4 },
        armL: "down", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "default", x: 0, y: 0, rot: 0 },
        fx: { art: "sparkles", x: 0, y: -6, opacity: 0 },
        fx2: { art: "star", x: -16, y: 0, opacity: 0 },
      },
    ], { settleProp: "default" }),

    // 2. 齿轮奏交响: places twin interlocking gears → spin smoothly in sync emitting musical notes → starry bliss!
    storyClip("gears", "齿轮奏交响", [
      {
        ms: 500, hold: 480, angle: "front",
        body: { y: 0 }, head: { variant: "calm", rot: 4 },
        armL: "forward", armR: "forward", legL: "stand", legR: "stand",
        prop: { variant: "gearGold", x: -8, y: -8, rot: 0 },
        backProp: { variant: "gearCyan", x: 6, y: -4, rot: 0 },
      },
      {
        ms: 720, hold: 460, ease: "linear",
        body: { y: -1 }, head: { variant: "happy", rot: -5 },
        armL: { variant: "mid", rot: -8 }, armR: { variant: "mid", rot: 8 }, legL: "stand", legR: "stand",
        prop: { variant: "gearGold", x: -8, y: -12, rot: 120 },
        backProp: { variant: "gearCyan", x: 6, y: -8, rot: -120 },
        fx: { art: "note", x: -4, y: -2, opacity: 0.95 },
      },
      {
        ms: 760, hold: 520, ease: "linear",
        body: { y: -2, rot: -3 }, head: { variant: "starry", rot: 6 },
        armL: { variant: "highOut", rot: -10 }, armR: { variant: "highOut", rot: 10 }, legL: "halfWide", legR: "stand",
        prop: { variant: "gearGold", x: -8, y: -14, rot: 240 },
        backProp: { variant: "gearCyan", x: 6, y: -10, rot: -240 },
        fx: { art: "notes", x: 0, y: -4, opacity: 1 },
        fx2: { art: "music_bars", x: 0, y: 0, opacity: 0.95 },
      },
      {
        ms: 760, hold: 1120, ease: "easeOutCubic",
        body: { y: 0, rot: 2 }, head: { variant: "bliss", rot: -6 },
        armL: { variant: "highOut", rot: -4 }, armR: { variant: "highOut", rot: 4 }, legL: "stand", legR: "halfWide",
        prop: { variant: "gearGold", x: -8, y: -14, rot: 360 },
        backProp: { variant: "gearCyan", x: 6, y: -10, rot: -360 },
        fx: { art: "notes", x: 0, y: -8, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -4, opacity: 1 },
      },
      {
        ms: 580, hold: 520, ease: "easeInOutCubic",
        body: { y: 0, rot: 0 }, head: { variant: "happy", rot: 0 },
        armL: "down", armR: "down", legL: "stand", legR: "stand",
        prop: { variant: "default", x: 0, y: 0, rot: 0 },
        backProp: false,
        fx: { art: "notes", x: 0, y: -12, opacity: 0 },
        fx2: { art: "sparkles", x: 0, y: -6, opacity: 0 },
      },
    ], { settleProp: "default" }),

    // 3. 一敲就修好: inspects red warning → one calm gentle boop → instant giant green checkmark & halo → smug shrug!
    storyClip("greenlight", "一敲就修好", [
      {
        ms: 540, hold: 640, angle: "side",
        body: { y: 0 }, head: { variant: "sweat", rot: 7 }, torso: "leanR1",
        armL: "forwardLow", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "warnBox", x: 2, y: 2 },
        fx: { art: "cross", x: 6, y: 4, opacity: 0.95 },
      },
      {
        ms: 600, hold: 600, ease: "easeInOutCubic",
        body: { y: -1 }, head: { variant: "deadpan", rot: 0 }, torso: "normal",
        armL: "down", armR: { variant: "highOut", rot: -14 }, legL: "stand", legR: "stand",
        prop: { variant: "default", x: -2, y: -8, rot: -22 },
        backProp: { variant: "warnBox", x: 2, y: 2 },
        fx: { art: "cross", x: 6, y: 4, opacity: 0.7 },
      },
      {
        ms: 500, hold: 520, ease: "easeInQuad",
        body: { y: 1, sx: 1.03, sy: 0.97 }, head: { variant: "deadpan", rot: 4 }, torso: "leanR1",
        armL: "down", armR: { variant: "mid", rot: 14 }, legL: "stand", legR: "stand",
        prop: { variant: "default", x: 2, y: 4, rot: 18 },
        backProp: { variant: "warnBox", x: 2, y: 3 },
        fx: { art: "sparkle", x: 16, y: 14, sx: 1.1, sy: 1.1, opacity: 1 },
      },
      {
        ms: 620, hold: 1220, ease: "easeOutBack", angle: "front",
        body: { y: -1, sx: 1.01, sy: 1.02 }, head: { variant: "smug", rot: -6 }, torso: "normal",
        armL: { variant: "mid", rot: -10 }, armR: { variant: "mid", rot: 10 }, legL: "halfWide", legR: "halfWide",
        prop: { variant: "default", x: 2, y: 2, rot: 8 },
        backProp: false,
        fx: { art: "check", x: 0, y: -3, sx: 1.12, sy: 1.12, opacity: 1 },
        fx2: { art: "halo", x: 0, y: -3, opacity: 1 },
      },
      {
        ms: 580, hold: 620, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "wink", rot: 3 },
        armL: "down", armR: "salute", legL: "stand", legR: "stand",
        prop: { variant: "default", x: 0, y: 0, rot: 0 },
        fx: { art: "check", x: 0, y: -6, opacity: 0 },
        fx2: { art: "halo", x: 0, y: -5, opacity: 0 },
      },
    ], { settleProp: "default" }),

    // 4. 电钻雕爱心: gently aims power drill → smooth sculpting sparkles → reveals glowing heart sculpture → blushing grin!
    storyClip("drill", "电钻雕爱心", [
      {
        ms: 500, hold: 500, angle: "side",
        body: { y: 0 }, head: { variant: "calm", rot: 3 },
        armL: "forward", armR: "mid", legL: "halfWide", legR: "stand",
        prop: { variant: "drill", x: 1, y: 0 },
      },
      {
        ms: 620, hold: 520, ease: "easeInOutCubic",
        body: { y: 1 }, head: { variant: "smug", rot: -3 }, torso: "leanR1",
        armL: "forwardHigh", armR: { variant: "forwardHigh", rot: -8 }, legL: "halfWide", legR: "halfWide",
        prop: { variant: "drill", x: 3, y: -6, rot: -12 },
        fx: { art: "sparkles", x: 16, y: 6, sx: 0.85, sy: 0.85, opacity: 1 },
      },
      {
        ms: 620, hold: 500, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "happy", rot: 4 }, torso: "normal",
        armL: "forwardLow", armR: { variant: "forwardLow", rot: 10 }, legL: "halfWide", legR: "stand",
        prop: { variant: "drill", x: 3, y: 2, rot: 10 },
        fx: { art: "sparkles", x: 16, y: 12, sx: 1.05, sy: 1.05, opacity: 1 },
      },
      {
        ms: 680, hold: 1150, ease: "easeOutBack", angle: "front",
        body: { y: -1, sx: 1.02, sy: 1.01 }, head: { variant: "heart", rot: -6 },
        armL: "lowOut", armR: "highOut", legL: "stand", legR: "stand",
        prop: { variant: "heartSculpt", x: 1, y: -4, sx: 1.08, sy: 1.08 },
        fx: { art: "hearts", x: 0, y: -4, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 560, hold: 560, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "bliss", rot: 4 },
        armL: "down", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "default", x: 0, y: 0 },
        fx: { art: "hearts", x: 0, y: -8, opacity: 0 },
        fx2: { art: "sparkles", x: 0, y: -6, opacity: 0 },
      },
    ], { settleProp: "default" }),

    // 5. 机油画腮红: peeks at pipe → tiny oil plop on nose → hilarious deadpan freeze → wipes into cool stripe & grins!
    storyClip("oil", "机油画腮红", [
      {
        ms: 500, hold: 520, angle: "side",
        body: { y: 0 }, head: { variant: "calm", rot: 8 }, torso: "leanR1",
        armL: "forwardLow", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "pipe", x: 2, y: 0 },
      },
      {
        ms: 520, hold: 460, ease: "easeOutCubic",
        body: { y: -1, x: -2 }, head: { variant: "shock", rot: -8 }, torso: "leanL1",
        armL: "highOut", armR: "mid", legL: "halfWide", legR: "stand",
        prop: { variant: "pipe", x: 3, y: -1 },
        fx: { art: "exclaim", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 620, hold: 1180, ease: "easeInOutCubic", angle: "front",
        body: { y: 1, x: 0, sx: 1.03, sy: 0.97 }, head: { variant: "oilPlop", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", legL: "stand", legR: "stand",
        prop: { variant: "default", x: 0, y: 2 },
        fx: { art: "sweat", x: 2, y: 2, opacity: 1 },
      },
      {
        ms: 580, hold: 520, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "oilPlop", rot: -4 },
        armL: "down", armR: { variant: "salute", rot: 6 }, legL: "stand", legR: "stand",
        prop: false,
        fx: { art: "sweat", x: 2, y: 4, opacity: 0 },
      },
      {
        ms: 540, hold: 1050, ease: "easeOutBack",
        body: { y: -1, sx: 1.02, sy: 1.02 }, head: { variant: "oilStripe", rot: 6 },
        armL: "flex", armR: "salute", legL: "halfWide", legR: "stand",
        prop: { variant: "default", x: 0, y: 0 },
        fx: { art: "sparkles", x: 0, y: -3, opacity: 1 },
      },
    ], { settleProp: "default" }),
  ],
});

// ============================================================================
// 19. 烘焙师 (女) — 堆出三层塔 / 打发云朵霜 / 面包香起飞 / 甩饼飞上天 / 糖粉变雪人
// ============================================================================

const BAKER_CAKE1 = partNative(43, 34, [
  ".....RR.....",
  "....RRWR....",
  "..MMMMMMMM..",
  ".MMMWWWMMMM.",
  ".WWWWWWWWWW.",
  ".WWbbbbbbWW.",
  "..bbbbbbbb..",
  ".wwwwwwwwww.",
]);

const BAKER_CAKE2 = partNative(42, 24, [
  "......RR......",
  ".....RRWR.....",
  "...MMMMMMMM...",
  "..MMWWMMMMMM..",
  "..WWWWWWWWWW..",
  ".MMMMMMMMMMMM.",
  "MMMWWWMMMMMMMM",
  "WWWWWWWWWWWWWW",
  ".bbbbbbbbbbbb.",
  ".wwwwwwwwwwww.",
]);

const BAKER_CAKE3 = partNative(40, 12, [
  ".......RR.......",
  "......RRWR......",
  "....MMMMMMMM....",
  "...MMWWMMMMMM...",
  "...WWWWWWWWWW...",
  "..MMMMMMMMMMMM..",
  ".MMMWWMMMMMMMMM.",
  ".WWWWWWWWWWWWWW.",
  ".MMMMMMMMMMMMMM.",
  "MMMWWWMMMMMMMMMM",
  "WWWWWWWWWWWWWWWW",
  ".bbbbbbbbbbbbbb.",
  ".wwwwwwwwwwwwww.",
]);

const BAKER_WHISK = partNative(44, 28, [
  "..WWWWWW..",
  ".WWyWWyWW.",
  ".W.G..G.W.",
  "..G.GG.G..",
  "...GGGG...",
  "...gGGg...",
  "...gggg...",
  "...gGGg...",
]);

const BAKER_BREAD = partNative(42, 32, [
  "...bbbbbb...",
  ".bbFFyFFFbb.",
  "bFFyFFyFFFFb",
  "bFFFFFFFFFFb",
  ".bbbbbbbbbb.",
]);

const BAKER_DOUGH = partNative(20, 6, [
  "....WWWWWWWWWWWWWWWW....",
  "..WWbbbbbbbbbbbbbbbbWW..",
  ".WWbbyyyyyyyyyyyyyybbWW.",
  "..WWbbbbbbbbbbbbbbbbWW..",
  "....WWWWWWWWWWWWWWWW....",
]);

const BAKER_SIFTER = partNative(42, 20, [
  "..gggggggg..",
  ".gGGGGGGGGg.",
  ".gGGWWWWGGg.",
  ".gggggggggg.",
  "..W..W..W...",
  "...W..W..W..",
]);

const bakerRig = () => buildCharacterRig({
  gender: "female",
  hairStyle: "twintails",
  eyeStyle: "sparkle",
  coat: "apron",
  hatKind: "bow",
  boots: "brown",
  extraHeadKinds: ["baker"],
  hatFn(g) {
    // Adorable oversized pastry ribbon bow with soft highlights & white lace edge
    stamp(g, 20, 4, [
      ".AAAA..........AAAA.",
      "AAaaAA........AAaaAA",
      "AAAaaAA.AAAA.AAaaAAA",
      "AAAAAAaAAaaAAaAAAAAA",
      ".AAAAA.AAAAAA.AAAAA.",
      "..AAd...dddd...dAA..",
    ]);
  },
  extraTorso(g) {
    // Cute scalloped lace apron trim + tiny strawberry pocket patch
    fill(g, 25, 48, 14, 2, "W");
    px(g, 31, 44, "R"); px(g, 32, 44, "R"); px(g, 31, 43, "V"); px(g, 32, 43, "V");
  },
  extraHeads(normal, mod) {
    // Fluffy white whipped cream booped right onto her nose!
    const cream = mod((g) => {
      fill(g, 22, 22, 5, 5, "S"); fill(g, 37, 22, 5, 5, "S");
      fill(g, 27, 28, 10, 4, "S");
      stamp(g, 22, 22, [".WWW.", "WWWWW", "WWEWW", "WWWWW", ".WWW."]);
      stamp(g, 37, 22, [".WWW.", "WWWWW", "WWEWW", "WWWWW", ".WWW."]);
      stamp(g, 30, 29, [".mm.", "mRRm", ".mm."]);
      stamp(g, 28, 23, ["...WW...", "..WWWW..", ".WWwWWW.", "..WWWW.."]);
    });
    // Snowy powdered sugar dusted across crown, bow & cheeks with cute wide blinking eyes!
    const sugar = mod((g) => {
      fillRounded(g, 17, 5, 30, 12, "W", 3);
      fill(g, 20, 14, 24, 3, "w");
      px(g, 21, 9, "w"); px(g, 41, 10, "w"); px(g, 31, 7, "w");
      fill(g, 22, 22, 5, 5, "S"); fill(g, 37, 22, 5, 5, "S");
      stamp(g, 22, 22, [".EEE.", "EWWEE", "EWEEE", "EEEWE", ".kEEk"]);
      stamp(g, 37, 22, [".EEE.", "EEWWE", "EEEWE", "EWEEE", "kEEk."]);
      px(g, 19, 28, "W"); px(g, 43, 28, "W");
    });
    return { cream, sugar };
  },
  props: {
    default: BAKER_CAKE1,
    cake2: BAKER_CAKE2,
    cake3: BAKER_CAKE3,
    whisk: BAKER_WHISK,
    bread: BAKER_BREAD,
    dough: BAKER_DOUGH,
    sifter: BAKER_SIFTER,
  },
  sideProps: {
    dough: clone(BAKER_DOUGH),
    cake3: clone(BAKER_CAKE3),
  },
  backProps: {
    dough: clone(BAKER_DOUGH),
  },
});

const baker = () => makeRiggedSprite({
  id: "baker",
  name: "烘焙师",
  gender: "female",
  palette: makePalette(SKIN.fair, { H: "#b5623f", h: "#e58f65", k: "#7a3b22" }),
  buildRig: bakerRig,
  buildAnimations: () => [
    // 1. 堆出三层塔: pipes frosting smoothly → rises into towering 3-tier strawberry cake with cherry → blissful reveal!
    storyClip("frosting", "堆出三层塔", [
      {
        ms: 500, hold: 480, angle: "side",
        body: { y: 0 }, head: { variant: "calm", rot: 4 },
        armL: "forwardLow", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "default", x: 1, y: 0 },
        fx: { art: "sparkle", x: 18, y: 16, sx: 0.8, sy: 0.8, opacity: 0.9 },
      },
      {
        ms: 600, hold: 520, ease: "easeOutCubic",
        body: { y: -1 }, head: { variant: "happy", rot: -3 }, torso: "leanL1",
        armL: "forward", armR: "highOut", legL: "halfWide", legR: "stand",
        prop: { variant: "cake2", x: 1, y: 0, sx: 1.03, sy: 1.03 },
        fx: { art: "sparkles", x: 12, y: 4, sx: 0.9, sy: 0.9, opacity: 1 },
      },
      {
        ms: 640, hold: 560, ease: "easeOutBack",
        body: { y: -2, sx: 0.98, sy: 1.04 }, head: { variant: "starry", rot: -6 }, torso: "normal",
        armL: "highOut", armR: "up", legL: "step", legR: "stand",
        prop: { variant: "cake3", x: 0, y: 0, sx: 1.05, sy: 1.05 },
        fx: { art: "sparkles", x: 6, y: -4, opacity: 1 },
      },
      {
        ms: 680, hold: 1180, ease: "easeOutBack", angle: "front",
        body: { y: 0, sx: 1.02, sy: 1.01 }, head: { variant: "bliss", rot: 5 },
        armL: "lowOut", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "cake3", x: 1, y: 0, sx: 1.05, sy: 1.05 },
        fx: { art: "sparkles", x: 0, y: -4, opacity: 1 },
        fx2: { art: "hearts", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 560, hold: 500, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "wink", rot: -3 },
        armL: "down", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "default", x: 0, y: 0 },
        fx: { art: "sparkles", x: 0, y: -6, opacity: 0 },
        fx2: { art: "hearts", x: 0, y: -6, opacity: 0 },
      },
    ], { settleProp: "default" }),

    // 2. 打发云朵霜: whisks smoothly → fluffy cream cloud swells up and boops her nose → tastes it with heart-eyes!
    storyClip("whisk", "打发云朵霜", [
      {
        ms: 500, hold: 480, angle: "side",
        body: { y: 0 }, head: { variant: "calm", rot: 5 },
        armL: "forward", armR: { variant: "mid", rot: -10 }, legL: "stand", legR: "stand",
        prop: { variant: "whisk", x: 1, y: 2, rot: -10 },
      },
      {
        ms: 560, hold: 460, ease: "easeInOutCubic",
        body: { y: -1, rot: -2 }, head: { variant: "happy", rot: -2 }, torso: "leanR1",
        armL: "forward", armR: { variant: "highOut", rot: 14 }, legL: "halfWide", legR: "stand",
        prop: { variant: "whisk", x: 2, y: -2, rot: 18 },
        fx: { art: "cloud", x: 12, y: 12, sx: 0.72, sy: 0.72, opacity: 0.95 },
      },
      {
        ms: 580, hold: 440, ease: "easeOutCubic",
        body: { y: 0 }, head: { variant: "happy", rot: -6 }, torso: "normal",
        armL: "mid", armR: { variant: "up", rot: -8 }, legL: "stand", legR: "stand",
        prop: { variant: "whisk", x: 1, y: -6, rot: -10 },
        fx: { art: "cloud", x: 6, y: 4, sx: 0.92, sy: 0.92, opacity: 1 },
      },
      {
        ms: 620, hold: 960, ease: "easeOutBack", angle: "front",
        body: { y: 1, sx: 1.04, sy: 0.96 }, head: { variant: "cream", rot: 5 },
        armL: "lowOut", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "whisk", x: 0, y: 0, rot: 0 },
        fx: { art: "cloud", x: 0, y: -6, sx: 0.85, sy: 0.85, opacity: 0.5 },
      },
      {
        ms: 560, hold: 1080, ease: "easeOutBack",
        body: { y: -1, sx: 1.01, sy: 1.02 }, head: { variant: "heart", rot: -6 },
        armL: "lowOut", armR: "salute", legL: "stand", legR: "stand",
        prop: { variant: "default", x: 0, y: 0 },
        fx: { art: "hearts", x: 0, y: -4, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -2, opacity: 1 },
      },
    ], { settleProp: "default" }),

    // 3. 面包香起飞: back-view pulls warm loaf → side inhales aroma → front floating onto tiptoes lifted by heart steam!
    storyClip("fresh", "面包香起飞", [
      {
        ms: 500, hold: 560, angle: "back",
        body: { y: 0 }, head: { variant: "calm", rot: 0 },
        armL: "forward", armR: "forward", legL: "stand", legR: "stand",
        prop: { variant: "bread", x: 0, y: 2 },
        fx: { art: "smoke", x: 0, y: 4, sx: 0.7, sy: 0.7, opacity: 0.75 },
      },
      {
        ms: 680, hold: 620, ease: "easeInOutCubic", angle: "side",
        body: { y: -1 }, head: { variant: "bliss", rot: -8 }, torso: "leanL1",
        armL: "forward", armR: "forwardHigh", legL: "stand", legR: "stand",
        prop: { variant: "bread", x: 2, y: -2 },
        fx: { art: "hearts", x: 6, y: 2, sx: 0.85, sy: 0.85, opacity: 0.95 },
      },
      {
        ms: 680, hold: 1180, ease: "easeOutCubic", angle: "front",
        body: { y: -7, sx: 0.97, sy: 1.05, rot: 3 }, head: { variant: "bliss", rot: -7 }, torso: "normal",
        armL: { variant: "highOut", rot: -10 }, armR: { variant: "highOut", rot: 10 }, legL: "step", legR: "step",
        prop: { variant: "bread", x: -12, y: -6, rot: -6 },
        shadow: "shrink",
        fx: { art: "hearts", x: 0, y: -4, sx: 1.08, sy: 1.08, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 640, hold: 680, ease: "easeInOutCubic",
        body: { y: 0, sx: 1.02, sy: 0.98, rot: 0 }, head: { variant: "happy", rot: 4 },
        armL: "down", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "bread", x: 0, y: 0, rot: 0 },
        shadow: "keep",
        fx: { art: "hearts", x: 0, y: -10, opacity: 0 },
        fx2: { art: "sparkles", x: 0, y: -6, opacity: 0.5 },
      },
      {
        ms: 520, hold: 460, ease: "easeOutCubic",
        body: { y: 0 }, head: { variant: "wink", rot: 0 },
        armL: "down", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "default", x: 0, y: 0 },
        fx2: { art: "sparkles", x: 0, y: -8, opacity: 0 },
      },
    ], { settleProp: "default" }),

    // 4. 甩饼飞上天: tosses dough overhead → spins calmly like a glowing halo → clean catch with a playful wink!
    storyClip("dough", "甩饼飞上天", [
      {
        ms: 500, hold: 500, angle: "front",
        body: { y: 2, sx: 1.05, sy: 0.94 }, head: { variant: "calm", rot: 0 },
        armL: "forward", armR: "forward", legL: "halfCrouch", legR: "halfCrouch",
        prop: { variant: "dough", x: 0, y: 26, sx: 0.85, sy: 0.85 },
      },
      {
        ms: 620, hold: 540, ease: "easeOutCubic", angle: "side",
        body: { y: -2, sx: 0.97, sy: 1.04 }, head: { variant: "happy", rot: -12 },
        armL: "up", armR: "up", legL: "step", legR: "stand",
        prop: { variant: "dough", x: 0, y: -2, rot: 120, sx: 1, sy: 1 },
        fx: { art: "sparkles", x: 0, y: -4, opacity: 0.9 },
      },
      {
        ms: 700, hold: 1100, ease: "easeInOutCubic",
        body: { y: -1 }, head: { variant: "starry", rot: -10 },
        armL: { variant: "up", rot: -8 }, armR: { variant: "up", rot: 8 }, legL: "stand", legR: "stand",
        prop: { variant: "dough", x: 0, y: -5, rot: 360, sx: 1.08, sy: 0.92 },
        fx: { art: "halo", x: 0, y: -2, opacity: 0.9 },
        fx2: { art: "sparkles", x: 0, y: -6, opacity: 1 },
      },
      {
        ms: 660, hold: 620, ease: "easeInOutCubic", angle: "front",
        body: { y: 2, sx: 1.05, sy: 0.95 }, head: { variant: "happy", rot: 3 },
        armL: "forward", armR: "forward", legL: "halfWide", legR: "halfWide",
        prop: { variant: "dough", x: 0, y: 24, rot: 360, sx: 1, sy: 1 },
        fx: { art: "halo", x: 0, y: -4, opacity: 0 },
        fx2: { art: "star", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 560, hold: 780, ease: "easeOutBack",
        body: { y: 0, sx: 1, sy: 1 }, head: { variant: "wink", rot: -5 },
        armL: "lowOut", armR: "highOut", legL: "stand", legR: "stand",
        prop: { variant: "default", x: 0, y: 0, rot: 0 },
        fx2: { art: "star", x: 0, y: -4, opacity: 0 },
      },
    ], { settleProp: "default" }),

    // 5. 糖粉变雪人: shakes sifter → soft snowy sugar drifts down dusting hair & bow → cute snowy blink & giggle!
    storyClip("sugar", "糖粉变雪人", [
      {
        ms: 500, hold: 480, angle: "side",
        body: { y: 0 }, head: { variant: "happy", rot: -4 },
        armL: "down", armR: "up", legL: "stand", legR: "stand",
        prop: { variant: "sifter", x: -4, y: -6, rot: -12 },
      },
      {
        ms: 600, hold: 560, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "shock", rot: -6 },
        armL: "mid", armR: { variant: "up", rot: 14 }, legL: "stand", legR: "stand",
        prop: { variant: "sifter", x: -6, y: -8, rot: 16 },
        fx: { art: "smoke", x: 0, y: -4, sx: 1.05, sy: 0.9, opacity: 0.9 },
      },
      {
        ms: 680, hold: 1180, ease: "easeInOutCubic", angle: "front",
        body: { y: 1, sx: 1.03, sy: 0.97 }, head: { variant: "sugar", rot: 0 },
        armL: "lowOut", armR: "lowOut", legL: "stand", legR: "stand",
        prop: false,
        fx: { art: "snowman", x: 2, y: 4, sx: 0.85, sy: 0.85, opacity: 0.95 },
        fx2: { art: "sparkles", x: 0, y: -4, opacity: 0.95 },
      },
      {
        ms: 560, hold: 640, ease: "easeOutBack",
        body: { y: -1, rot: -4 }, head: { variant: "sugar", rot: 6 },
        armL: "mid", armR: "mid", legL: "stand", legR: "stand",
        prop: false,
        fx: { art: "snowman", x: 4, y: 4, opacity: 0.5 },
        fx2: { art: "sparkles", x: 0, y: -6, opacity: 0.5 },
      },
      {
        ms: 580, hold: 640, ease: "easeOutCubic",
        body: { y: 0, rot: 0 }, head: { variant: "happy", rot: -4 },
        armL: "down", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "default", x: 0, y: 0 },
        fx: { art: "snowman", x: 6, y: 4, opacity: 0 },
        fx2: { art: "sparkles", x: 0, y: -8, opacity: 0 },
      },
    ], { settleProp: "default" }),
  ],
});

// ============================================================================
// 20. 忍者 (男) — 手里剑折纸 / 烟雾遁喝茶 / 影分身猜拳 / 替身变萌桩 / 火球烤红薯
// ============================================================================

const NINJA_SHURIKEN = partNative(46, 34, [
  "....GG....",
  "....Gw....",
  "....GG....",
  "GGGGWWGGGG",
  "GwwWGgWwwG",
  "GGGGWWGGGG",
  "....GG....",
  "....wG....",
  "....GG....",
]);

const NINJA_SHURIKEN_X = partNative(46, 34, [
  ".GG....GG.",
  ".GWG..GWG.",
  "..GGWWGG..",
  "...WGGW...",
  "..GGWWGG..",
  ".GWG..GWG.",
  ".GG....GG.",
]);

const NINJA_ORIGAMI_HEART = partNative(40, 18, [
  "..MMM..MMM..",
  ".MWWMMMMWMM.",
  "MMWMMWWMMMMM",
  "MMMMMMMMMMMM",
  ".MMMWWWMMMM.",
  "..MMMMMMMM..",
  "...MMMMMM...",
  "....MMMM....",
  ".....MM.....",
]);

const NINJA_TEACUP = partNative(26, 34, [
  "...w....w...",
  "....w..w....",
  "..VVVVVVVV..",
  ".WWWWWWWWWW.",
  ".WWwWWWWwWW.",
  ".WWwWWWWwWW.",
  "..WWWWWWWW..",
  "...wwwwww...",
]);

const NINJA_SMOKE_BIG = partNative(12, 12, [
  "..........wwwwWWWWWWWWwwww..........",
  "......wwwWWWWWWWWWWWWWWWWWWwww......",
  "....wwWWWWWWWWwWWWWWWwWWWWWWWWww....",
  "..wwWWWWWWWWWWWWWWWWWWWWWWWWWWWWww..",
  ".wWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWw.",
  "wWWWWWWwWWWWWWWWWWWWWWWWWWWWwWWWWWWw",
  "wWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWw",
  "wWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWw",
  ".wWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWw.",
  "..wwWWWWWWWWwWWWWWWWWWWwWWWWWWWWww..",
  "....wwWWWWWWWWWWWWWWWWWWWWWWWWww....",
  "......wwwWWWWWWWWWWWWWWWWWWwww......",
  "..........wwwwWWWWWWWWwwww..........",
]);

const NINJA_LOG = partNative(20, 28, [
  ".........vV.........",
  "........vvV.........",
  "........vv..........",
  "..bbbbbbbbbbbbbbbb..",
  ".bbBBBBBBBBBBBBBBbb.",
  "bbBBbbBBBBBBBBbbBBbb",
  "BBBBBBBBBBBBBBBBBBBB",
  "BBBBEEBBBBBBBBEEBBBB",
  "BBBBEEBBBBBBBBEEBBBB",
  "BBBBBBBBmmmmBBBBBBBB",
  "BBBBBBBBBBBBBBBBBBBB",
  "BBBKKBBBBBBBBBBKKBBB",
  "BBBBBBBBBBBBBBBBBBBB",
  ".BBBBBBBBBBBBBBBBBB.",
  "..KKKKKKKKKKKKKKKK..",
]);

const NINJA_CLONE_CYAN = partNative(14, 12, [
  "......cccccccc......",
  "....ccCCCCCCCCcc....",
  "....cCCCCCCCCCCc....",
  "....cCCWWCCWWCCc....",
  "....ccCCCCCCCCcc....",
  "......cccccccc......",
  ".....ccCCCCCCcc.....",
  "...ccCCCCCCCCCCcc...",
  "...cCCCCCCCCCCCCc...",
  "...cCCCCCCCCCCCCc...",
  "....ccCCCCCCCCcc....",
  ".....cCCCccCCCc.....",
  ".....cCCC..CCCc.....",
  ".....cccc..cccc.....",
]);

const NINJA_FIREBALL = partNative(42, 24, [
  "....RRRR....",
  "..RRFFFFRR..",
  ".RFFYYYYFFR.",
  "RFYYWWWWYYFR",
  "RFYYWWWWYYFR",
  ".RFFYYYYFFR.",
  "..RRFFFFRR..",
  "....RRRR....",
]);

const NINJA_SWEET_POTATO = partNative(40, 22, [
  "...w....w...",
  "....w..w....",
  "...UUUUUU...",
  "..UUYYYYUU..",
  ".UYYWWWWYYU.",
  ".UYYWWWWYYU.",
  "..UUYYYYUU..",
  "...UUUUUU...",
]);

const ninjaRig = () => buildCharacterRig({
  gender: "male",
  coat: "ninja",
  customKind: "ninja",
  boots: "dark",
  customHead() {
    const g = blank();
    // Sculpted rounded chibi shinobi hood with subtle highlight sheen
    fillRounded(g, 18, 10, 28, 24, "N", 3);
    fill(g, 22, 11, 18, 2, "n");
    fill(g, 18, 26, 28, 8, "O");
    // Warm eye slit with subtle blush corners
    fillRounded(g, 20, 20, 24, 8, "S", 1);
    px(g, 21, 26, "P"); px(g, 42, 26, "P");
    // Focused-cute brows & catchlight eyes
    fill(g, 22, 21, 4, 1, "k"); fill(g, 38, 21, 4, 1, "k");
    stamp(g, 22, 22, ["WWEE", "WEEE", "EEEE", "EEWE"]);
    stamp(g, 38, 22, ["WWEE", "WEEE", "EEEE", "EEWE"]);
    // Sleek lower face mask (always intact!)
    fill(g, 19, 28, 26, 6, "N");
    fill(g, 20, 32, 24, 2, "O");
    // Forehead protector headband + gleaming steel plate + tiny golden crest
    fill(g, 18, 16, 28, 4, "A");
    fill(g, 18, 16, 28, 1, "a");
    fill(g, 26, 15, 12, 5, "G");
    fill(g, 28, 16, 6, 2, "W");
    px(g, 31, 17, "Y"); px(g, 32, 17, "Y");
    // Dynamic fluttering headband tails
    stamp2x(g, 3, 8, ["aAAd..", "aAA...", "a....."]);
    return g;
  },
  extraTorso(g) {
    // Leather kunai pouch & gold buckle clasp on shinobi sash
    fill(g, 30, 45, 4, 4, "B");
    fill(g, 31, 46, 2, 2, "Y");
    fill(g, 23, 45, 3, 3, "b");
  },
  extraHeads(normal, mod) {
    // Mask-preserving shinobi eye expressions so front-view expressions NEVER break the lower face mask!
    const clearEyeSlit = (g) => {
      fill(g, 21, 21, 7, 6, "S");
      fill(g, 36, 21, 7, 6, "S");
    };
    const scarfUp = mod((g) => {
      stamp2x(g, 3, 7, ["aAAd..", "aA....", "______", "______"]);
    });
    const glowRed = mod((g) => {
      clearEyeSlit(g);
      fill(g, 22, 22, 4, 4, "R"); fill(g, 38, 22, 4, 4, "R");
      px(g, 23, 23, "Y"); px(g, 39, 23, "Y");
    });
    const happy = mod((g) => {
      clearEyeSlit(g);
      stamp(g, 22, 23, [".EEE.", "E...E"]);
      stamp(g, 37, 23, [".EEE.", "E...E"]);
    });
    const smug = mod((g) => {
      clearEyeSlit(g);
      fill(g, 22, 23, 5, 1, "O"); stamp(g, 23, 24, ["WEE", "EEE"]);
      fill(g, 37, 23, 5, 1, "O"); stamp(g, 38, 24, ["WEE", "EEE"]);
    });
    const deadpan = mod((g) => {
      clearEyeSlit(g);
      fill(g, 22, 24, 5, 2, "E");
      fill(g, 37, 24, 5, 2, "E");
    });
    const shock = mod((g) => {
      clearEyeSlit(g);
      stamp(g, 22, 22, ["WWWW", "WEEW", "WEEW", "WWWW"]);
      stamp(g, 38, 22, ["WWWW", "WEEW", "WEEW", "WWWW"]);
    });
    const starry = mod((g) => {
      clearEyeSlit(g);
      stamp(g, 22, 22, ["..Y..", ".YWY.", "YYYYY", ".YWY.", "..Y.."]);
      stamp(g, 37, 22, ["..Y..", ".YWY.", "YYYYY", ".YWY.", "..Y.."]);
    });
    const bliss = mod((g) => {
      clearEyeSlit(g);
      stamp(g, 22, 24, [".EEE.", "E...E"]);
      stamp(g, 37, 24, [".EEE.", "E...E"]);
      fill(g, 21, 26, 3, 1, "P"); fill(g, 40, 26, 3, 1, "P");
    });
    const wink = mod((g) => {
      fill(g, 36, 21, 7, 6, "S");
      stamp(g, 37, 23, ["EE...", "..EE.", "EE..."]);
    });
    const heart = mod((g) => {
      clearEyeSlit(g);
      stamp(g, 22, 22, ["MM.MM", "MMMMM", ".MMM.", "..M.."]);
      stamp(g, 37, 22, ["MM.MM", "MMMMM", ".MMM.", "..M.."]);
    });
    const sweat = mod((g) => {
      clearEyeSlit(g);
      stamp(g, 22, 23, [".EE.", "EWW.", "EEE."]);
      stamp(g, 38, 23, [".EE.", "EWW.", "EEE."]);
      stamp(g, 42, 18, [".C.", "CWC", "CCC"]);
    });
    return { scarfUp, glowRed, happy, smug, deadpan, shock, starry, bliss, wink, heart, sweat };
  },
  props: {
    default: NINJA_SHURIKEN,
    shurikenX: NINJA_SHURIKEN_X,
    origamiHeart: NINJA_ORIGAMI_HEART,
    teacup: NINJA_TEACUP,
    smokeBig: NINJA_SMOKE_BIG,
    log: NINJA_LOG,
    cloneCyan: NINJA_CLONE_CYAN,
    fireball: NINJA_FIREBALL,
    sweetPotato: NINJA_SWEET_POTATO,
  },
  sideProps: {
    smokeBig: clone(NINJA_SMOKE_BIG),
    log: clone(NINJA_LOG),
    cloneCyan: clone(NINJA_CLONE_CYAN),
    teacup: clone(NINJA_TEACUP),
  },
  backProps: {
    cloneCyan: clone(NINJA_CLONE_CYAN),
    smokeBig: clone(NINJA_SMOKE_BIG),
  },
});

const ninja = () => makeRiggedSprite({
  id: "ninja",
  name: "忍者",
  gender: "male",
  palette: makePalette(SKIN.peach, { H: "#1c2233", h: "#384461", k: "#0f131f" }),
  buildRig: ninjaRig,
  buildAnimations: () => [
    // 1. 手里剑折纸: spins steel shuriken → throws gleaming arc → unfolds mid-air into cute origami heart → cool nod!
    storyClip("shuriken", "手里剑折纸", [
      {
        ms: 540, hold: 560, angle: "side",
        body: { y: 0 }, head: { variant: "calm", rot: 3 },
        armL: "back", armR: "mid", legL: "halfWide", legR: "stand",
        prop: { variant: "default", x: 0, y: 0, rot: 0 },
      },
      {
        ms: 580, hold: 540, ease: "easeInOutCubic",
        body: { y: 1, sx: 1.03, sy: 0.97 }, head: { variant: "scarfUp", rot: -5 }, torso: "leanL1",
        armL: "back", armR: { variant: "highOut", rot: -16 }, legL: "wide", legR: "stand",
        prop: { variant: "shurikenX", x: -4, y: -10, rot: 140 },
      },
      {
        ms: 600, hold: 520, ease: "easeOutCubic",
        body: { y: -1 }, head: { variant: "glowRed", rot: 4 }, torso: "leanR1",
        armL: "back", armR: { variant: "forwardHigh", rot: 8 }, legL: "stand", legR: "wide",
        prop: { variant: "shurikenX", x: 8, y: -14, rot: 320 },
        fx: { art: "sparkles", x: 14, y: -2, opacity: 1 },
      },
      {
        ms: 700, hold: 1180, ease: "easeOutBack", angle: "front",
        body: { y: 0 }, head: { variant: "smug", rot: -5 }, torso: "normal",
        armL: "down", armR: "highOut", legL: "stand", legR: "stand",
        prop: { variant: "origamiHeart", x: 2, y: -6, rot: 0, sx: 1.08, sy: 1.08 },
        fx: { art: "heart", x: 16, y: -4, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -4, opacity: 1 },
      },
      {
        ms: 580, hold: 660, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "wink", rot: 4 },
        armL: "forward", armR: "forward", legL: "stand", legR: "stand",
        prop: { variant: "default", x: 0, y: 0, rot: 0 },
        fx: { art: "heart", x: 16, y: -8, opacity: 0 },
        fx2: { art: "sparkles", x: 0, y: -6, opacity: 0 },
      },
    ], { settleProp: "default" }),

    // 2. 烟雾遁喝茶: dramatic back-view seals → giant fluffy smoke poof → clears revealing him serenely sipping green tea!
    storyClip("smoke", "烟雾遁喝茶", [
      {
        ms: 500, hold: 560, angle: "back",
        body: { y: 0 }, head: { variant: "scarfUp", rot: 0 },
        armL: "forward", armR: "forward", legL: "halfWide", legR: "halfWide", prop: false,
        fx: { art: "sparkles", x: 0, y: 4, opacity: 0.85 },
      },
      {
        ms: 520, hold: 560, ease: "easeOutBack", angle: "front",
        body: { y: 0 }, head: false, torso: false, armL: false, armR: false, legL: false, legR: false,
        prop: { variant: "smokeBig", x: 0, y: 0, sx: 1.08, sy: 1.08 },
        shadow: "shrink",
        fx: { art: "smoke", x: 0, y: -2, sx: 1.15, sy: 1.15, opacity: 1 },
      },
      {
        ms: 660, hold: 1220, ease: "easeOutCubic",
        body: { y: 0, sx: 1, sy: 1 }, head: { variant: "deadpan", rot: -3 }, torso: "normal",
        armL: "forward", armR: "forward", legL: "stand", legR: "stand",
        prop: { variant: "teacup", x: 0, y: -2, rot: 0 },
        shadow: "keep",
        fx: { art: "smoke", x: 0, y: -10, opacity: 0 },
        fx2: { art: "sparkles", x: 0, y: -2, opacity: 0.9 },
      },
      {
        ms: 560, hold: 780, ease: "easeInOutCubic",
        body: { y: -1 }, head: { variant: "bliss", rot: 5 },
        armL: "forwardHigh", armR: "forwardHigh", legL: "stand", legR: "stand",
        prop: { variant: "teacup", x: 0, y: -6, rot: -6 },
        fx2: { art: "sparkles", x: 0, y: -4, opacity: 1 },
      },
      {
        ms: 560, hold: 520, ease: "easeOutCubic",
        body: { y: 0 }, head: { variant: "calm", rot: 0 },
        armL: "down", armR: "down", legL: "stand", legR: "stand",
        prop: { variant: "default", x: 0, y: 0, rot: 0 },
        fx2: { art: "sparkles", x: 0, y: -6, opacity: 0 },
      },
    ], { settleProp: "default" }),

    // 3. 影分身猜拳 (FLAGSHIP 4-HEADING TURNTABLE): front:right → side:left → side:right → back:right → front:right peace-sign!
    storyClip("shadowstep", "影分身猜拳", [
      {
        ms: 480, hold: 520, angle: "front", facing: "right",
        body: { y: 1, sx: 1.03, sy: 0.96 }, head: { variant: "glowRed", rot: 0 },
        armL: "forward", armR: "forward", legL: "halfCrouch", legR: "halfCrouch", prop: false,
        fx: { art: "sparkles", x: 0, y: 4, opacity: 0.8 },
      },
      {
        ms: 700, hold: 820, ease: "easeInOutCubic", angle: "side", facing: "left",
        body: { x: -3, y: -1 }, head: { variant: "scarfUp", rot: 4 }, torso: "leanR1",
        armL: "back", armR: "forward", legL: "step", legR: "halfWide", prop: false,
        backProp: { variant: "cloneCyan", x: 12, y: 0, opacity: 0.78 },
        afterimage: { dx: 12, dy: 0, tint: "c" },
        fx: { art: "sparkles", x: -6, y: 2, opacity: 0.95 },
      },
      {
        ms: 720, hold: 840, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { x: 3, y: -1 }, head: { variant: "smug", rot: -4 }, torso: "leanR1",
        armL: "back", armR: "forwardHigh", legL: "halfWide", legR: "step", prop: false,
        backProp: { variant: "cloneCyan", x: -12, y: 0, opacity: 0.78 },
        afterimage: { dx: -12, dy: 0, tint: "c" },
        fx: { art: "exclaim", x: 0, y: -2, opacity: 0.95 },
      },
      {
        ms: 700, hold: 820, ease: "easeInOutCubic", angle: "back", facing: "right",
        body: { x: 0, y: 0 }, head: { variant: "scarfUp", rot: 0 }, torso: "normal",
        armL: "mid", armR: "mid", legL: "halfWide", legR: "halfWide",
        prop: { variant: "shurikenX", x: 0, y: 0 },
        backProp: false,
        afterimage: { dx: 8, dy: 0, tint: "w" },
        fx: { art: "smoke", x: 0, y: 2, sx: 0.85, sy: 0.85, opacity: 0.7 },
      },
      {
        ms: 700, hold: 1150, ease: "easeOutBack", angle: "front", facing: "right",
        body: { x: 0, y: -1, sx: 1.02, sy: 1.02 }, head: { variant: "wink", rot: -6 },
        armL: "back", armR: { variant: "up", rot: 8 }, legL: "stand", legR: "halfWide",
        prop: { variant: "default", x: 0, y: 0 },
        afterimage: [{ dx: -10, dy: 0, tint: "c" }, { dx: 10, dy: 0, tint: "c" }],
        fx: { art: "star", x: 14, y: -2, rot: 12, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -4, opacity: 1 },
      },
    ], { settleProp: "default", targetFrames: 30 }),

    // 4. 替身变萌桩: hand seal → gentle smoke poof → cute sprouting wooden log with sweat-drop → ninja peeks from side winking!
    storyClip("log", "替身变萌桩", [
      {
        ms: 500, hold: 480, angle: "front",
        body: { y: 0 }, head: { variant: "shock", rot: 0 },
        armL: "forward", armR: "forward", legL: "halfWide", legR: "halfWide", prop: false,
        fx: { art: "exclaim", x: 0, y: -3, opacity: 1 },
      },
      {
        ms: 500, hold: 520, ease: "easeOutBack",
        body: { y: 0 }, head: false, torso: false, armL: false, armR: false, legL: false, legR: false,
        prop: { variant: "smokeBig", x: 0, y: 0, sx: 1.06, sy: 1.06 },
        shadow: "shrink",
        fx: { art: "smoke", x: 0, y: -2, sx: 1.1, sy: 1.1, opacity: 1 },
      },
      {
        ms: 580, hold: 1180, ease: "easeOutBack",
        body: { y: 0 }, head: false, torso: false, armL: false, armR: false, legL: false, legR: false,
        prop: { variant: "log", x: 0, y: 0, rot: -4 },
        shadow: "keep",
        fx: { art: "sweat", x: 2, y: 12, opacity: 1 },
      },
      {
        ms: 620, hold: 960, ease: "easeOutCubic", angle: "side", facing: "left",
        body: { x: 6, y: 0 }, head: { variant: "wink", rot: -6 }, torso: "leanL1",
        armL: "down", armR: "salute", legL: "stand", legR: "stand",
        prop: false,
        backProp: { variant: "log", x: -10, y: 2, opacity: 0.95 },
        fx: { art: "sparkles", x: 4, y: -2, opacity: 1 },
      },
      {
        ms: 620, hold: 540, ease: "easeInOutCubic", angle: "front", facing: "right",
        body: { x: 0, y: 0 }, head: { variant: "smug", rot: 3 }, torso: "normal",
        armL: "down", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "default", x: 0, y: 0 },
        backProp: false,
        fx: { art: "sparkles", x: 0, y: -4, opacity: 0 },
      },
    ], { settleProp: "default" }),

    // 5. 火球烤红薯: solemn deep breath & seal → warm fireball gently roasts floating sweet potato → starry eyes!
    storyClip("fireball", "火球烤红薯", [
      {
        ms: 500, hold: 500, angle: "side",
        body: { y: 0 }, head: { variant: "calm", rot: -4 }, torso: "leanL1",
        armL: "forward", armR: "forward", legL: "halfWide", legR: "halfWide", prop: false,
      },
      {
        ms: 560, hold: 520, ease: "easeInOutCubic",
        body: { y: 1, x: -2, sx: 1.04, sy: 0.96 }, head: { variant: "glowRed", rot: -8 }, torso: "leanL",
        armL: "forward", armR: "forward", legL: "wide", legR: "wide",
        prop: { variant: "fireball", x: 2, y: 2, sx: 0.85, sy: 0.85 },
        fx: { art: "flame", x: 16, y: 10, sx: 0.85, sy: 0.85, opacity: 0.95 },
      },
      {
        ms: 640, hold: 780, ease: "easeOutCubic",
        body: { y: 0, x: -2 }, head: { variant: "happy", rot: 2 }, torso: "normal",
        armL: "forwardLow", armR: "mid", legL: "wide", legR: "stand",
        prop: { variant: "sweetPotato", x: 2, y: -2, rot: -6 },
        fx: { art: "flame", x: 18, y: 16, sx: 0.95, sy: 0.95, opacity: 1 },
        fx2: { art: "sparkles", x: 14, y: -2, opacity: 0.95 },
      },
      {
        ms: 680, hold: 1180, ease: "easeOutBack", angle: "front",
        body: { y: -1, x: 0, sx: 1.02, sy: 1.02 }, head: { variant: "starry", rot: -5 },
        armL: "forward", armR: "highOut", legL: "stand", legR: "stand",
        prop: { variant: "sweetPotato", x: 0, y: 0, sx: 1.08, sy: 1.08 },
        fx: { art: "sparkles", x: 0, y: -4, opacity: 1 },
        fx2: { art: "heart", x: 16, y: -2, opacity: 1 },
      },
      {
        ms: 560, hold: 620, ease: "easeInOutCubic",
        body: { y: 0 }, head: { variant: "bliss", rot: 4 },
        armL: "down", armR: "mid", legL: "stand", legR: "stand",
        prop: { variant: "sweetPotato", x: 0, y: 2 },
        fx: { art: "sparkles", x: 0, y: -6, opacity: 0 },
        fx2: { art: "heart", x: 16, y: -6, opacity: 0 },
      },
    ], { settleProp: "default" }),
  ],
});

export const ROLE_FACTORIES_4 = { athlete, pilot, mechanic, baker, ninja };
export const ROLE_IDS_4 = Object.freeze(Object.keys(ROLE_FACTORIES_4));
