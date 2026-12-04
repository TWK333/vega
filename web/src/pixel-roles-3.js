// Sculpted 64×64 pixel citizens (Shard 3: roles 11–15): teacher, gardener, photographer, courier, wizard.
// Every clip uses the smooth 60fps `storyClip` skeletal DSL (7.4–9.2s, 3-act comedy pacing, zero twitch).

import {
  SKIN, blank, buildCharacterRig, clone, fill, fillRounded, kf, makePalette, makePropArt, makeRiggedSprite, partNative, partPatch, px, stamp, stamp2x, storyClip,
} from "./pixel-rig.js";

// ============================================================================
// Reusable Bespoke Whimsical FX Art (Native 64×64)
// ============================================================================

const FX_RED_FLOWER_100 = {
  ox: 14, oy: 2, is2x: false,
  lines: [
    "....RRR...........................MM.MM...",
    "..RRRYRRR....R..RRR..RRR.........MMMMMMM..",
    ".RRRYWYRRR...R..R.R..R.R..........MMMMM...",
    "..RRRYRRR....R..R.R..R.R...........MMM....",
    "....RRR......R..RRR..RRR............M.....",
    ".....V....................................",
    "....VVV...................................",
  ],
};

const FX_CHALK_BULLSEYE = {
  ox: 44, oy: 18, is2x: false,
  lines: [
    "....Y....",
    "..Y.W.Y..",
    "Y.WWRWW.Y",
    "..Y.W.Y..",
    "....Y....",
  ],
};

const FX_PURPLE_AURA = {
  ox: 4, oy: 4, is2x: false,
  lines: [
    "...U................................................U...",
    ".u.U................................................U.u.",
    "uU....................................................Uu",
    "U......................................................U",
    "U..u................................................u..U",
    ".u....................................................u.",
    "...u................................................u...",
  ],
};

const FX_WATER_DROPS = {
  ox: 44, oy: 30, is2x: false,
  lines: [
    ".C.....",
    "cC..C..",
    ".C.cC..",
    "....C..",
    "..C...C",
    ".cC..cC",
  ],
};

const FX_LEAF_SNIP = {
  ox: 38, oy: 18, is2x: false,
  lines: [
    "..VV..........vV..",
    ".VVv....VV...VV...",
    "..v....vVV........",
    "................V.",
    ".....VV........VVv",
  ],
};

const FX_BUTTERFLIES = {
  ox: 8, oy: 2, is2x: false,
  lines: [
    ".MM..MM..................................CC..CC.",
    "MMYMMYMM................................CCYCCYCC",
    ".MMYYMM..................................CCYYCC.",
    "..M..M....................................C..C..",
  ],
};

const FX_STAR_FLASH = {
  ox: 8, oy: 6, is2x: false,
  lines: [
    ".......................y.......................",
    ".......................W.......................",
    "......................yWy......................",
    ".....................yWWWy.....................",
    "...............y....yWWWWWy....y...............",
    "................yWWyWWWWWWWyWWy................",
    "...........yWWWWWWWWWWWWWWWWWWWWWWWy...........",
    "......yWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWy......",
    "yWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWy",
    "......yWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWy......",
    "...........yWWWWWWWWWWWWWWWWWWWWWWWy...........",
    "................yWWyWWWWWWWyWWy................",
    "...............y....yWWWWWy....y...............",
    ".....................yWWWy.....................",
    "......................yWy......................",
    ".......................W.......................",
  ],
};

const FX_VIEWFINDER_RED = {
  ox: 6, oy: 6, is2x: false,
  lines: [
    "RRRRRR........................................RRRRRR",
    "RR................................................RR",
    "RR................................................RR",
    "....................................................",
    "....................................................",
    "....................................................",
    "....................................................",
    "....................................................",
    "....................................................",
    "....................................................",
    "....................................................",
    "RR................................................RR",
    "RR................................................RR",
    "RRRRRR........................................RRRRRR",
  ],
};

const FX_VIEWFINDER_GREEN = {
  ox: 10, oy: 8, is2x: false,
  lines: [
    "VVVVVV................................VVVVVV",
    "VV........................................VV",
    "VV........................................VV",
    "............................................",
    "............................................",
    "............................................",
    "............................................",
    "............................................",
    "VV........................................VV",
    "VV........................................VV",
    "VVVVVV................................VVVVVV",
  ],
};

const FX_POLAROID_TWIN = {
  ox: 6, oy: 4, is2x: false,
  lines: [
    "WWWWWWWW................................",
    "WMMMMMMW................................",
    "WMMYYMMW................................",
    "WMMVVMMW................................",
    "WWWWWWWW................................",
    "WWWWWWWW................................",
    "........................................",
    "..............................WWWWWWWW..",
    "..............................WCCCCCCW..",
    "..............................WCCYYCCW..",
    "..............................WCVVVVCW..",
    "..............................WWWWWWWW..",
    "..............................WWWWWWWW..",
  ],
};

const FX_WIND_RIBBONS = {
  ox: 2, oy: 18, is2x: false,
  lines: [
    "ccccCCCCCC..............",
    "........................",
    "..wwwwWWWWWWWW..........",
    "........................",
    "....ccccCCCCCCCC........",
    "........................",
    ".wwwwWWWWWW.............",
  ],
};

const FX_LASER_BEAM = {
  ox: 34, oy: 34, is2x: false,
  lines: [
    "gRR........................",
    "gRRRRRRRRRRRRRRRRRRRRRRRRRR",
    ".rrrrrrrrrrrrrrrrrrrrrrrrrr",
  ],
};

const FX_FIREWORK_BOUQUET = {
  ox: 4, oy: 1, is2x: false,
  lines: [
    ".......Y...................M...................C........",
    ".....Y.W.Y...............M.W.M...............C.W.C......",
    "...Y..WWW..Y...........M..WWW..M...........C..WWW..C....",
    "....YWWYWWY.............MWWMWWM.............CWWCWWC.....",
    ".....Y.W.Y...............M.W.M...............C.W.C......",
    ".......Y.........Y.........M.........Y.........C........",
    "................yWy.................yWy.................",
    ".................Y...................Y..................",
  ],
};

// ============================================================================
// 11. 教师 (女) — 头顶巨灯泡 / 书页变纸鹤 / 暴风贴红花 / 粉笔神射手 / 推镜发圣光
// ============================================================================
const teacherRig = () => buildCharacterRig({
  gender: "female",
  hairStyle: "bun",
  eyeStyle: "goldglasses",
  coat: "vest",
  boots: "dark",
  extraTorso(g) {
    // Crisp white blouse collar + cute crimson ribbon bow + vest gold buttons & pocket
    fill(g, 27, 35, 10, 3, "W");
    stamp(g, 28, 37, ["RR..RR", ".RRRR.", "RR..RR"]);
    px(g, 31, 42, "Y"); px(g, 32, 42, "Y");
    px(g, 31, 46, "Y"); px(g, 32, 46, "Y");
    fill(g, 36, 43, 4, 3, "d");
    px(g, 37, 42, "W"); // tiny chalk peeking from vest pocket
  },
  props: {
    default: (() => {
      const g = blank();
      // Leather textbook with gold ribbon bookmark in left hand + wooden pointer in right hand
      fillRounded(g, 6, 37, 11, 8, "B", 1);
      fill(g, 7, 38, 9, 6, "W");
      fill(g, 8, 39, 7, 1, "G"); fill(g, 8, 41, 6, 1, "G");
      fill(g, 11, 38, 2, 7, "R");
      stamp(g, 46, 26, ["......Y", ".....bY", "....bb.", "...bb..", "..bb...", ".bb....", "bb.....", "b......"]);
      return g;
    })(),
    pointerUp: (() => {
      const g = blank();
      stamp(g, 46, 14, [
        "........Y.",
        ".......bYY",
        "......bb..",
        ".....bb...",
        "....bb....",
        "...bb.....",
        "..bb......",
        ".bb.......",
        "bb........",
      ]);
      return g;
    })(),
    book: (() => {
      const g = blank();
      // Open thick textbook with fluttering page lines & red ribbon
      fillRounded(g, 8, 36, 16, 10, "B", 1);
      fill(g, 9, 37, 6, 8, "W");
      fill(g, 17, 37, 6, 8, "w");
      fill(g, 15, 37, 2, 8, "b");
      fill(g, 10, 39, 4, 1, "G"); fill(g, 10, 41, 4, 1, "G");
      fill(g, 18, 39, 4, 1, "G"); fill(g, 18, 41, 4, 1, "G");
      fill(g, 15, 43, 2, 4, "R");
      return g;
    })(),
    starStamp: (() => {
      const g = blank();
      // Ornate golden star & red-flower teacher's stamp
      fill(g, 44, 18, 6, 5, "R");
      fill(g, 45, 23, 4, 4, "B");
      stamp(g, 41, 10, [
        ".....Y.....",
        "....YYY....",
        "..YYYYYYY..",
        "...YYWYY...",
        "....YYY....",
        "...YY.YY...",
      ]);
      return g;
    })(),
    chalk: partNative(48, 28, [
      "WWWWWW",
      "wwWWWW",
    ]),
  },
  sideProps: {
    book: (() => {
      const g = blank();
      fillRounded(g, 37, 36, 14, 9, "B", 1);
      fill(g, 38, 37, 12, 7, "W");
      fill(g, 39, 39, 9, 1, "G"); fill(g, 39, 41, 8, 1, "G");
      fill(g, 43, 42, 2, 4, "R");
      return g;
    })(),
    chalk: partNative(46, 26, [
      "WWWWWW",
      "wwWWWW",
    ]),
  },
});

const teacher = () => makeRiggedSprite({
  id: "teacher",
  name: "教师",
  gender: "female",
  palette: makePalette(SKIN.warm, { H: "#5e3d2b", h: "#946447", k: "#3a2216" }),
  buildRig: teacherRig,
  buildAnimations: () => [
    // 1. 头顶巨灯泡: back-view writing on board → turns front raising pointer → giant glowing lightbulb blooms overhead → warm proud wink
    storyClip("lecture", "头顶巨灯泡", [
      {
        ms: 450, hold: 550, angle: "back",
        head: { variant: "calm", rot: -4 }, torso: "normal",
        armL: "forward", armR: { variant: "up", rot: -6 }, prop: { variant: "pointerUp", y: 2 },
      },
      {
        ms: 600, hold: 650, ease: "easeInOutCubic", angle: "back",
        head: { variant: "calm", rot: 5 }, torso: { variant: "leanR1", rot: 3 },
        armL: "forward", armR: { variant: "highOut", rot: 10 }, prop: { variant: "pointerUp", x: 3, y: -1, rot: 8 },
        fx: { art: "sparkle", x: 14, y: 4, sx: 0.85, sy: 0.85, opacity: 0.85 },
      },
      {
        ms: 650, hold: 500, ease: "easeInOutCubic", angle: "front",
        head: { variant: "happy", rot: -5, y: -1 }, torso: "normal",
        armL: "forwardLow", armR: { variant: "up", rot: -8 }, prop: { variant: "pointerUp", y: -2, rot: -6 },
        fx: { art: "lightbulb", x: 0, y: 2, sx: 0.72, sy: 0.72, opacity: 0.9 },
      },
      {
        ms: 600, hold: 1150, ease: "easeOutBack", angle: "front",
        body: { y: -2, sx: 0.98, sy: 1.03 },
        head: { variant: "starry", y: -2, rot: -4 }, torso: { variant: "leanR1", rot: 3 },
        armL: "mid", armR: { variant: "up", rot: -12 }, prop: { variant: "pointerUp", y: -5, rot: -10 },
        fx: { art: "lightbulb", x: 0, y: -3, sx: 1.25, sy: 1.25, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 600, hold: 700, ease: "easeInOutCubic", angle: "front",
        body: { y: 0, sx: 1, sy: 1 },
        head: { variant: "bliss", rot: 4 }, torso: "normal",
        armL: "forwardLow", armR: { variant: "salute", rot: 2 }, prop: "default",
        fx: { art: "lightbulb", x: 0, y: -4, sx: 1.05, sy: 1.05, opacity: 0.75 },
        fx2: { art: "sparkle", x: 12, y: -4, opacity: 0.9 },
      },
      {
        ms: 600, hold: 650, ease: "easeOutCubic", angle: "front",
        head: { variant: "wink", rot: -3 }, torso: "normal",
        armL: "down", armR: { variant: "mid", rot: -6 }, prop: "default",
      },
    ], { settleProp: "default" }),

    // 2. 书页变纸鹤: side reading open book → pages flutter upward folding into pixel paper cranes → starry front delight
    storyClip("books", "书页变纸鹤", [
      {
        ms: 450, hold: 550, angle: "side",
        head: { variant: "calm", y: 1, rot: 6 }, torso: { variant: "leanR1", rot: 3 },
        armL: "forward", armR: "forwardLow", prop: "book",
      },
      {
        ms: 600, hold: 600, ease: "easeInOutCubic", angle: "side",
        head: { variant: "happy", y: 0, rot: 2 }, torso: "normal",
        armL: "forward", armR: { variant: "forward", rot: -8 }, prop: { variant: "book", y: -1, rot: -4 },
        fx: { art: "papercrane", x: -4, y: 12, sx: 0.75, sy: 0.75, rot: -10, opacity: 0.9 },
      },
      {
        ms: 650, hold: 650, ease: "easeInOutCubic", angle: "side",
        head: { variant: "starry", y: -1, rot: -6 }, torso: { variant: "leanL1", rot: -3 },
        armL: "forwardHigh", armR: { variant: "highOut", rot: -10 }, prop: { variant: "book", y: -2 },
        fx: { art: "papercrane", x: 2, y: -4, sx: 1.05, sy: 1.05, rot: -16, opacity: 1 },
        fx2: { art: "papercrane", x: -24, y: 2, sx: 0.85, sy: 0.85, rot: 12, opacity: 0.95 },
      },
      {
        ms: 650, hold: 1150, ease: "easeOutBack", angle: "front",
        body: { y: -2, sy: 1.02 },
        head: { variant: "starry", y: -1, rot: -5 }, torso: "normal",
        armL: { variant: "highOut", rot: -10 }, armR: { variant: "highOut", rot: 10 }, prop: { variant: "book", y: -1 },
        fx: { art: "papercrane", x: 4, y: -6, sx: 1.12, sy: 1.12, rot: -12, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -3, opacity: 1 },
      },
      {
        ms: 600, hold: 700, ease: "easeInOutCubic", angle: "front",
        body: { y: 0, sy: 1 },
        head: { variant: "bliss", rot: 5 }, torso: "normal",
        armL: "forward", armR: "forward", prop: "book",
        fx: { art: "papercrane", x: 10, y: -12, sx: 0.95, sy: 0.95, rot: -18, opacity: 0.6 },
        fx2: { art: "heart", x: 0, y: -4, sx: 0.85, sy: 0.85, opacity: 0.9 },
      },
      {
        ms: 600, hold: 600, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "down", armR: "mid", prop: "default",
      },
    ], { settleProp: "default" }),

    // 3. 暴风贴红花: side inspects homework → turns front raising giant stamp → stamps glowing 100-point red flower & confetti → blissful clap
    storyClip("goldstar", "暴风贴红花", [
      {
        ms: 450, hold: 550, angle: "side",
        head: { variant: "calm", y: 1, rot: 8 }, torso: { variant: "leanR1", rot: 4 },
        armL: "forward", armR: "forwardLow", prop: "book",
      },
      {
        ms: 600, hold: 550, ease: "easeInOutCubic", angle: "side",
        head: { variant: "happy", y: 0, rot: -3 }, torso: "normal",
        armL: "down", armR: { variant: "up", rot: -12 }, prop: { variant: "starStamp", y: -3, rot: -10 },
      },
      {
        ms: 600, hold: 450, ease: "easeOutCubic", angle: "front",
        body: { y: 2, sx: 1.04, sy: 0.96 },
        head: { variant: "smug", y: 1, rot: 4 }, torso: { variant: "leanR1", rot: 4 },
        armL: "mid", armR: { variant: "forward", rot: 14 }, prop: { variant: "starStamp", y: 6, rot: 12 },
      },
      {
        ms: 550, hold: 1150, ease: "easeOutBack", angle: "front",
        body: { y: -3, sx: 0.97, sy: 1.04 },
        head: { variant: "starry", y: -2, rot: -5 }, torso: "normal",
        armL: { variant: "up", rot: -10 }, armR: { variant: "up", rot: 10 },
        legL: "halfStep", legR: "stand",
        prop: { variant: "starStamp", y: -4, rot: -8 },
        fx: { ...FX_RED_FLOWER_100, x: 0, y: -2, sx: 1.08, sy: 1.08, opacity: 1 },
        fx2: { art: "confetti", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 600, hold: 750, ease: "easeInOutCubic", angle: "front",
        body: { y: -1, sx: 1, sy: 1 },
        head: { variant: "bliss", rot: 5 }, torso: "normal",
        armL: "forward", armR: "forward",
        legL: "stand", legR: "halfStep",
        prop: { variant: "starStamp", y: 0, opacity: 0.9 },
        fx: { ...FX_RED_FLOWER_100, x: 0, y: -4, opacity: 0.85 },
        fx2: { art: "confetti", x: 0, y: 4, opacity: 0.7 },
      },
      {
        ms: 600, hold: 600, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "down", armR: "mid", prop: "default",
      },
    ], { settleProp: "default" }),

    // 4. 粉笔神射手: back-view notices chatter → smooth turn + anime glasses glint → graceful chalk flick bullseye → calm smug nod
    storyClip("chalk", "粉笔神射手", [
      {
        ms: 450, hold: 550, angle: "back",
        head: { variant: "calm", rot: 0 }, torso: "normal",
        armL: "down", armR: "up", prop: "pointerUp",
      },
      {
        ms: 500, hold: 600, ease: "easeOutBack", angle: "back",
        body: { y: -2, sy: 1.03 },
        head: { variant: "shock", y: -1, rot: 8 }, torso: "normal",
        armL: "lowOut", armR: "mid", prop: false,
        fx: { art: "exclaim", x: 10, y: 0, opacity: 1 },
      },
      {
        ms: 650, hold: 800, ease: "easeInOutCubic", angle: "side",
        body: { y: 0, sy: 1 },
        head: { variant: "flash", rot: -4 }, torso: { variant: "leanL1", rot: -5 },
        armL: "back", armR: { variant: "salute", rot: -10 }, legL: "halfWide", legR: "stand",
        prop: { variant: "chalk", x: -4, y: -2, rot: -15 },
        fx: { art: "glint", x: 10, y: 2, sx: 0.9, sy: 0.9, opacity: 1 },
      },
      {
        ms: 550, hold: 450, ease: "easeOutCubic", angle: "side",
        body: { x: 2, rot: 4 },
        head: { variant: "smug", rot: 3 }, torso: { variant: "leanR", rot: 6 },
        armL: "back", armR: { variant: "mid", rot: 14 }, legL: "stand", legR: "wide",
        prop: { variant: "chalk", x: 14, y: -8, rot: 25 },
      },
      {
        ms: 500, hold: 1100, ease: "easeOutBack", angle: "side",
        body: { x: 0, rot: 0 },
        head: { variant: "smug", rot: -2 }, torso: "normal",
        armL: "down", armR: { variant: "mid", rot: 6 }, legL: "stand", legR: "stand",
        prop: false,
        fx: { ...FX_CHALK_BULLSEYE, x: 4, y: -4, sx: 1.15, sy: 1.15, opacity: 1 },
        fx2: { art: "sparkles", x: 10, y: 4, sx: 0.8, sy: 0.8, opacity: 0.95 },
      },
      {
        ms: 650, hold: 700, ease: "easeInOutCubic", angle: "front",
        head: { variant: "wink", rot: 4 }, torso: "normal",
        armL: "forward", armR: "forward", prop: "default",
        fx: { art: "sparkle", x: 0, y: 12, sx: 0.8, sy: 0.8, opacity: 0.8 },
      },
    ], { settleProp: "default" }),

    // 5. 推镜发圣光: slowly pushes gold glasses → blinding anime reflection bar + purple aura (big freeze!) → melts into warm wink & heart
    storyClip("glasses", "推镜发圣光", [
      {
        ms: 450, hold: 550, angle: "front",
        head: { variant: "calm", y: 1, rot: 5 }, torso: "normal",
        armL: "forward", armR: "down", prop: "book",
      },
      {
        ms: 650, hold: 600, ease: "easeInOutCubic", angle: "front",
        head: { variant: "deadpan", y: 0, rot: 0 }, torso: "normal",
        armL: "forward", armR: { variant: "salute", rot: -4 }, prop: "book",
        fx: { art: "sparkle", x: 8, y: 14, sx: 0.75, sy: 0.75, opacity: 0.85 },
      },
      {
        ms: 600, hold: 1200, ease: "easeOutBack", angle: "front",
        body: { y: -2, sx: 0.98, sy: 1.03 },
        head: { variant: "flash", y: -1, rot: -4 }, torso: "normal",
        armL: "lowOut", armR: { variant: "salute", rot: 4 }, prop: false,
        fx: { art: "glint", x: 0, y: 2, sx: 1.18, sy: 1.18, opacity: 1 },
        fx2: { ...FX_PURPLE_AURA, x: 0, y: 0, sx: 1.05, sy: 1.05, opacity: 1 },
      },
      {
        ms: 600, hold: 750, ease: "easeInOutCubic", angle: "front",
        body: { y: 0, sx: 1, sy: 1 },
        head: { variant: "smug", rot: 4 }, torso: "normal",
        armL: "down", armR: "mid", prop: "default",
        fx: { art: "glint", x: 0, y: 2, sx: 0.9, sy: 0.9, opacity: 0.4 },
        fx2: { ...FX_PURPLE_AURA, x: 0, y: -3, opacity: 0.45 },
      },
      {
        ms: 650, hold: 950, ease: "easeOutCubic", angle: "front",
        head: { variant: "wink", rot: -6 }, torso: { variant: "leanL1", rot: -3 },
        armL: "down", armR: { variant: "highOut", rot: 8 }, prop: "default",
        fx: { art: "heart", x: 10, y: -2, sx: 0.95, sy: 0.95, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -2, opacity: 0.85 },
      },
      {
        ms: 550, hold: 550, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", prop: "default",
      },
    ], { settleProp: "default" }),
  ],
});

// ============================================================================
// 12. 园丁 (男) — 浇水长巨花 / 修剪变小鸭 / 蝴蝶偷草帽 / 拔出巨萝卜 / 洒水造彩虹
// ============================================================================
const gardenerHat = (g) => {
  // Sculpted woven golden straw hat with sunlit highlights, accent ribbon & tiny green sprout leaf
  stamp2x(g, 5, 2, [
    "......bYYYYYYb......",
    ".....bbbbbbbbbb.....",
    ".....ddAAAAAAdd.....",
    ".bbbbbYYYYYYYYbbbbb.",
  ]);
  // Cute tiny sprouting leaf tucked into his straw hat band
  stamp(g, 41, 6, ["..VV", ".VVv", "vV.."]);
};

const gardenerRig = () => buildCharacterRig({
  gender: "male",
  hairStyle: "fluffy",
  eyeStyle: "crisp",
  coat: "overalls",
  boots: "brown",
  hatKind: "straw",
  beardKind: "beard",
  hatFn: gardenerHat,
  beardFn(g) {
    // Cozy rounded friendly beard with warm highlight
    fillRounded(g, 22, 29, 20, 6, "B", 2);
    fill(g, 25, 30, 14, 2, "b");
    fill(g, 27, 29, 10, 2, "S");
    stamp(g, 29, 29, [".mmmm."]);
  },
  extraTorso(g) {
    // Cute green seedling peeking out of his overalls chest pocket!
    stamp(g, 30, 41, [".V.V", "VVVV", "..v."]);
  },
  props: {
    default: (() => {
      const g = blank();
      // Classic green watering can with golden spout & handle
      fillRounded(g, 45, 38, 10, 8, "V", 1);
      fill(g, 46, 39, 4, 3, "v");
      fill(g, 47, 36, 6, 2, "Y");
      stamp(g, 54, 36, ["..YY", ".VV.", "VV.."]);
      return g;
    })(),
    sprout: partNative(46, 48, [
      ".VV..VV.",
      "VVVVVVVV",
      "..vVVv..",
      "...vv...",
      "..BBBB..",
      ".BBBBBB.",
    ]),
    sunflower: (() => {
      const g = blank();
      // Towering grinning sunflower taller than him!
      fill(g, 48, 28, 3, 28, "v");
      stamp(g, 43, 38, ["VVV..", ".VVVV"]);
      stamp(g, 51, 34, ["..VVV", "VVVV."]);
      stamp2x(g, 20, 4, [
        "..YYYYY..",
        ".YYBBBYY.",
        "YYBEBEBY.",
        "YYBPPPBY.",
        ".YYBBBYY.",
        "..YYYYY..",
      ]);
      return g;
    })(),
    shears: partPatch(23, 17, ["G.G", ".G.", "GGG", "B.B"]),
    shearsShut: partPatch(23, 17, [".G.", ".G.", "GGG", "B.B"]),
    duckBush: (() => {
      const g = blank();
      // Cute emerald-green duck-shaped topiary bush with tiny orange beak & eye!
      stamp2x(g, 20, 14, [
        "...VVVV...",
        "..VVEVVV..",
        "..VVVVVVFF",
        ".VVVVVV...",
        "VVVVVVVV..",
        ".vVVVVv...",
        "..BBBB....",
      ]);
      return g;
    })(),
    hatFloat: (() => {
      const g = blank();
      stamp2x(g, 6, 1, [
        ".....bYYYYYYb.....",
        "....bbbbbbbbbb....",
        "....ddAAAAAAdd....",
        ".bbbbYYYYYYYYbbbb.",
      ]);
      stamp(g, 42, 4, ["..VV", ".VVv", "vV.."]);
      return g;
    })(),
    carrotSmall: partPatch(23, 22, ["vVv", ".v.", "FFF"]),
    carrotGiant: (() => {
      const g = blank();
      // Comical giant glowing orange carrot!
      stamp2x(g, 20, 7, [
        ".vVvVvV.",
        "..vVvV..",
        ".FFFFFF.",
        "FFYWWFFF",
        ".FFFFFF.",
        "..FFFF..",
        "...FF...",
        "....F...",
      ]);
      return g;
    })(),
  },
});

const gardener = () => makeRiggedSprite({
  id: "gardener",
  name: "园丁",
  gender: "male",
  palette: makePalette(SKIN.tan, { H: "#5e3e26", h: "#916642", k: "#3a2414" }),
  buildRig: gardenerRig,
  buildAnimations: () => [
    // 1. 浇水长巨花: side crouch watering sprout → grows into towering grinning sunflower taller than him → front applause
    storyClip("bloom", "浇水长巨花", [
      {
        ms: 450, hold: 550, angle: "side",
        body: { y: 2, sy: 0.96 },
        head: { variant: "happy", y: 1, rot: 8 }, torso: { variant: "leanR1", rot: 6 },
        armL: "down", armR: { variant: "forwardLow", rot: 8 },
        legL: "crouch", legR: "crouch", prop: "default",
      },
      {
        ms: 600, hold: 700, ease: "easeInOutCubic", angle: "side",
        body: { y: 1, sy: 0.98 },
        head: { variant: "calm", rot: 5 }, torso: { variant: "leanR1", rot: 4 },
        armL: "down", armR: { variant: "mid", rot: 14 },
        legL: "halfCrouch", legR: "halfCrouch", prop: { variant: "default", y: -2, rot: 18 },
        fx: { ...FX_WATER_DROPS, x: 0, y: 0, opacity: 1 },
      },
      {
        ms: 600, hold: 550, ease: "easeOutBack", angle: "side",
        body: { y: 0, sy: 1 },
        head: { variant: "shock", rot: -8 }, torso: { variant: "leanL1", rot: -5 },
        armL: "mid", armR: "mid", legL: "halfWide", legR: "stand",
        prop: { variant: "sunflower", y: 8, sx: 0.82, sy: 0.72 },
        fx: { art: "sparkle", x: 18, y: 12, opacity: 1 },
      },
      {
        ms: 650, hold: 1150, ease: "easeOutBack", angle: "side",
        body: { y: -2, sx: 0.98, sy: 1.03 },
        head: { variant: "starry", y: -1, rot: -10 }, torso: { variant: "leanL", rot: -6 },
        armL: { variant: "up", rot: -12 }, armR: { variant: "up", rot: 10 },
        legL: "wide", legR: "stand",
        prop: { variant: "sunflower", y: -2, sx: 1.06, sy: 1.08 },
        fx: { art: "sparkles", x: 4, y: -4, opacity: 1 },
        fx2: { art: "sun", x: -12, y: 0, sx: 0.65, sy: 0.65, opacity: 0.9 },
      },
      {
        ms: 650, hold: 900, ease: "easeInOutCubic", angle: "front",
        body: { y: 0, sx: 1, sy: 1 },
        head: { variant: "bliss", rot: 5 }, torso: "normal",
        armL: "forward", armR: "forward", legL: "stand", legR: "stand",
        prop: { variant: "sunflower", y: 0 },
        fx: { art: "hearts", x: 0, y: -3, opacity: 0.9 },
      },
      {
        ms: 600, hold: 550, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", prop: "default",
      },
    ], { settleProp: "default" }),

    // 2. 修剪变小鸭: side snips bush gently → green leaves drift down revealing cute duck-shaped topiary → front proud wink
    storyClip("prune", "修剪变小鸭", [
      {
        ms: 450, hold: 550, angle: "side",
        head: { variant: "calm", rot: 4 }, torso: "normal",
        armL: "back", armR: { variant: "mid", rot: -6 }, prop: "shears",
      },
      {
        ms: 550, hold: 550, ease: "easeInOutCubic", angle: "side",
        head: { variant: "smug", rot: 6 }, torso: { variant: "leanR1", rot: 4 },
        armL: "down", armR: { variant: "mid", rot: 10 }, prop: { variant: "shearsShut", x: 2, rot: 8 },
        fx: { ...FX_LEAF_SNIP, x: 0, y: 0, opacity: 1 },
      },
      {
        ms: 550, hold: 550, ease: "easeInOutCubic", angle: "side",
        head: { variant: "happy", rot: -4 }, torso: { variant: "leanL1", rot: -3 },
        armL: "mid", armR: { variant: "highOut", rot: -12 }, prop: { variant: "shears", x: 1, y: -4, rot: -10 },
        fx: { ...FX_LEAF_SNIP, x: 4, y: 8, rot: 15, opacity: 0.9 },
      },
      {
        ms: 650, hold: 1150, ease: "easeOutBack", angle: "side",
        body: { y: -2, sy: 1.03 },
        head: { variant: "starry", rot: -5 }, torso: "normal",
        armL: "lowOut", armR: { variant: "up", rot: 8 }, prop: { variant: "duckBush", y: 0, sx: 1.05, sy: 1.05 },
        fx: { art: "sparkles", x: 4, y: 2, opacity: 1 },
        fx2: { art: "sparkle", x: 16, y: 12, opacity: 1 },
      },
      {
        ms: 650, hold: 900, ease: "easeInOutCubic", angle: "front",
        body: { y: 0, sy: 1 },
        head: { variant: "wink", rot: -5 }, torso: "normal",
        armL: "down", armR: { variant: "salute", rot: 4 }, prop: "duckBush",
        fx: { art: "heart", x: 14, y: 10, sx: 0.85, sy: 0.85, opacity: 0.95 },
      },
      {
        ms: 600, hold: 550, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", prop: "default",
      },
    ], { settleProp: "default" }),

    // 3. 蝴蝶偷草帽: butterflies flutter down → gently lift his straw hat up → cute hatlessShock freeze → butterflies set it back down!
    storyClip("butterfly", "蝴蝶偷草帽", [
      {
        ms: 450, hold: 600, angle: "front",
        head: { variant: "calm", rot: 4 }, torso: "normal",
        armL: "down", armR: "down", prop: "default",
        fx: { ...FX_BUTTERFLIES, x: 0, y: -4, opacity: 0.95 },
      },
      {
        ms: 600, hold: 600, ease: "easeInOutCubic", angle: "front",
        head: { variant: "happy", rot: -6 }, torso: "normal",
        armL: "lowOut", armR: "lowOut", prop: false,
        fx: { ...FX_BUTTERFLIES, x: 0, y: 4, opacity: 1 },
      },
      {
        ms: 650, hold: 1150, ease: "easeOutBack", angle: "front",
        body: { y: 2, sx: 1.04, sy: 0.96 },
        head: { variant: "hatlessShock", y: 1, rot: 0 }, torso: "normal",
        armL: { variant: "up", rot: -10 }, armR: { variant: "up", rot: 10 },
        legL: "halfWide", legR: "halfWide",
        prop: { variant: "hatFloat", y: -11, rot: -6 },
        fx: { ...FX_BUTTERFLIES, x: 0, y: -5, opacity: 1 },
        fx2: { art: "sweat", x: 2, y: 2, opacity: 1 },
      },
      {
        ms: 650, hold: 650, ease: "easeInOutCubic", angle: "front",
        body: { y: -3, sx: 0.97, sy: 1.04 },
        head: { variant: "hatless", y: -1, rot: -4 }, torso: "normal",
        armL: { variant: "up", rot: -4 }, armR: { variant: "up", rot: 4 },
        legL: "stand", legR: "stand", shadow: "shrink",
        prop: { variant: "hatFloat", y: -4, rot: 3 },
        fx: { ...FX_BUTTERFLIES, x: 0, y: 0, opacity: 1 },
      },
      {
        ms: 650, hold: 950, ease: "easeOutCubic", angle: "front",
        body: { y: 0, sx: 1, sy: 1 },
        head: { variant: "bliss", rot: 4 }, torso: "normal",
        armL: "down", armR: { variant: "salute", rot: 2 },
        shadow: "keep", prop: false,
        fx: { ...FX_BUTTERFLIES, x: 0, y: -6, opacity: 0.85 },
        fx2: { art: "hearts", x: 0, y: 2, opacity: 0.95 },
      },
      {
        ms: 600, hold: 550, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "down", armR: "mid", prop: "default",
      },
    ], { settleProp: "default" }),

    // 4. 拔出巨萝卜: side crouches gripping carrot → leans way back pulling steadily → POP! giant glowing carrot → joyful hug
    storyClip("carrot", "拔出巨萝卜", [
      {
        ms: 450, hold: 550, angle: "side",
        head: { variant: "happy", y: 1, rot: 6 }, torso: { variant: "leanR1", rot: 5 },
        armL: "forward", armR: "forwardLow", legL: "crouch", legR: "crouch",
        prop: "carrotSmall",
      },
      {
        ms: 650, hold: 750, ease: "easeInOutCubic", angle: "side",
        body: { x: -2, rot: -6, sx: 1.03, sy: 0.97 },
        head: { variant: "sweat", rot: -6 }, torso: { variant: "leanL", rot: -8 },
        armL: "forward", armR: "forward", legL: "wide", legR: "crouch",
        prop: { variant: "carrotSmall", y: -2 },
        fx: { art: "sweat", x: -4, y: 2, opacity: 1 },
      },
      {
        ms: 600, hold: 700, ease: "easeInQuad", angle: "side",
        body: { x: -4, rot: -10, sx: 1.05, sy: 0.95 },
        head: { variant: "angry", rot: -10 }, torso: { variant: "leanL", rot: -12 },
        armL: "back", armR: "forward", legL: "wide", legR: "crouch",
        prop: { variant: "carrotSmall", y: -5, rot: -8 },
        fx: { art: "sweat", x: -6, y: 0, opacity: 1 },
      },
      {
        ms: 550, hold: 1150, ease: "easeOutBack", angle: "side",
        body: { x: 0, y: -4, rot: 4, sx: 0.96, sy: 1.05 },
        head: { variant: "starry", y: -1, rot: -6 }, torso: "normal",
        armL: { variant: "up", rot: -10 }, armR: { variant: "up", rot: 10 },
        legL: "step", legR: "stand", shadow: "shrink",
        prop: { variant: "carrotGiant", y: -4, sx: 1.08, sy: 1.08, rot: -6 },
        fx: { art: "sparkles", x: 0, y: -4, opacity: 1 },
        fx2: { art: "exclaim", x: 14, y: 0, opacity: 0.95 },
      },
      {
        ms: 650, hold: 900, ease: "easeInOutCubic", angle: "front",
        body: { x: 0, y: 0, rot: 0, sx: 1, sy: 1 },
        head: { variant: "heart", rot: 5 }, torso: "normal",
        armL: "forward", armR: "forward", legL: "stand", legR: "stand", shadow: "keep",
        prop: { variant: "carrotGiant", x: -8, y: 6, rot: 6 },
        fx: { art: "hearts", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 600, hold: 550, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", prop: "default",
      },
    ], { settleProp: "default" }),

    // 5. 洒水造彩虹: side tilts watering can smoothly → sparkling mist rises into pastel rainbow arch → blissful front smile
    storyClip("rainbow", "洒水造彩虹", [
      {
        ms: 450, hold: 550, angle: "side",
        head: { variant: "calm", rot: 3 }, torso: "normal",
        armL: "down", armR: "lowOut", prop: "default",
      },
      {
        ms: 650, hold: 700, ease: "easeInOutCubic", angle: "side",
        head: { variant: "happy", rot: 4 }, torso: { variant: "leanR1", rot: 4 },
        armL: "back", armR: { variant: "mid", rot: 12 }, prop: { variant: "default", y: -3, rot: 22 },
        fx: { ...FX_WATER_DROPS, x: 2, y: -4, opacity: 1 },
      },
      {
        ms: 650, hold: 650, ease: "easeInOutCubic", angle: "side",
        head: { variant: "starry", rot: -6 }, torso: "normal",
        armL: "mid", armR: { variant: "highOut", rot: -6 }, prop: { variant: "default", y: -2, rot: 10 },
        fx: { art: "rainbow", x: 0, y: 2, sx: 0.85, sy: 0.85, opacity: 0.9 },
        fx2: { art: "sparkles", x: 4, y: 0, opacity: 0.9 },
      },
      {
        ms: 650, hold: 1150, ease: "easeOutBack", angle: "front",
        body: { y: -2, sy: 1.03 },
        head: { variant: "bliss", y: -1, rot: -4 }, torso: "normal",
        armL: { variant: "highOut", rot: -10 }, armR: { variant: "highOut", rot: 10 },
        legL: "halfStep", legR: "stand", prop: "default",
        fx: { art: "rainbow", x: 0, y: -2, sx: 1.08, sy: 1.08, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -3, opacity: 1 },
      },
      {
        ms: 600, hold: 750, ease: "easeInOutCubic", angle: "front",
        body: { y: 0, sy: 1 },
        head: { variant: "happy", rot: 5 }, torso: "normal",
        armL: "down", armR: "mid", legL: "stand", legR: "stand", prop: "default",
        fx: { art: "rainbow", x: 0, y: -3, opacity: 0.8 },
        fx2: { art: "heart", x: 0, y: -2, sx: 0.85, sy: 0.85, opacity: 0.85 },
      },
      {
        ms: 600, hold: 550, ease: "easeOutCubic", angle: "front",
        head: { variant: "calm", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", prop: "default",
      },
    ], { settleProp: "default" }),
  ],
});

// ============================================================================
// 13. 摄影师 (女) — 闪光变墨镜 / 蹲姿找机位 / 看片冒星星 / 连拍飘胶卷 / 比耶自拍光
// ============================================================================
const photographerRig = () => buildCharacterRig({
  gender: "female",
  hairStyle: "bob",
  eyeStyle: "sparkle",
  coat: "jacket",
  boots: "dark",
  extraTorso(g) {
    // Stylish camera neck strap with brass rings + cozy scarf accent
    fill(g, 25, 35, 2, 7, "g");
    fill(g, 37, 35, 2, 7, "g");
    px(g, 25, 41, "Y"); px(g, 38, 41, "Y");
    fill(g, 27, 35, 10, 3, "a");
  },
  extraHeads(normal, mod) {
    return {
      shades: mod((g) => {
        fill(g, 22, 22, 5, 5, "S");
        fill(g, 37, 22, 5, 5, "S");
        fill(g, 27, 28, 10, 4, "S");
        stamp(g, 20, 21, [
          ".OOOOOOO........OOOOOOO.",
          "OOWcOOOOOOOOOOOOOWcOOOOO",
          "OWcOOOOOO......OWcOOOOOO",
          ".OOOOOOO........OOOOOOO.",
          "..OOOOO..........OOOOO..",
        ]);
        stamp(g, 29, 29, ["....mm", ".mmm.."]);
      }),
      shadesWink: mod((g) => {
        fill(g, 22, 22, 5, 5, "S");
        fill(g, 37, 22, 5, 5, "S");
        fill(g, 27, 28, 10, 4, "S");
        stamp(g, 20, 21, [
          ".OOOOOOO........OOOOOOO.",
          "OOWYOOOOOOOOOOOOOWYOOOOO",
          "OWYOOOOOO......OWYOOOOOO",
          ".OOOOOOO........OOOOOOO.",
          "..OOOOO..........OOOOO..",
        ]);
        fill(g, 20, 28, 4, 2, "P"); fill(g, 40, 28, 4, 2, "P");
        stamp(g, 29, 28, ["mmmmmm", "mWWWWm", ".mmmm."]);
      }),
    };
  },
  props: {
    default: (() => {
      const g = blank();
      // Sleek retro rangefinder camera with cyan glass lens & gold shutter dial
      fillRounded(g, 22, 39, 20, 11, "g", 1);
      fill(g, 24, 37, 7, 2, "G");
      fill(g, 36, 37, 3, 2, "Y"); // gold shutter dial
      fill(g, 23, 41, 18, 7, "O");
      fillRounded(g, 28, 40, 8, 8, "G", 2);
      fill(g, 29, 41, 6, 6, "C");
      fill(g, 30, 42, 2, 2, "W"); // lens catchlight
      px(g, 33, 45, "c");
      return g;
    })(),
    peace: (() => {
      const g = blank();
      // Adorable raised peace-sign hand + camera hanging at waist
      fillRounded(g, 23, 40, 18, 9, "g", 1);
      fill(g, 29, 41, 6, 6, "C"); fill(g, 30, 42, 2, 2, "W");
      stamp(g, 47, 20, [
        "SS..SS",
        "SS..SS",
        "SS..SS",
        ".SSSS.",
        ".sSSs.",
      ]);
      return g;
    })(),
  },
  sideProps: {
    default: (() => {
      const g = blank();
      fillRounded(g, 38, 36, 12, 10, "g", 1);
      fill(g, 40, 34, 5, 2, "Y");
      fill(g, 49, 38, 5, 6, "G");
      fill(g, 52, 39, 2, 4, "C");
      px(g, 52, 39, "W");
      return g;
    })(),
  },
});

const photographer = () => makeRiggedSprite({
  id: "photographer",
  name: "摄影师",
  gender: "female",
  palette: makePalette(SKIN.peach, { H: "#25273d", h: "#4c527a", k: "#141524" }),
  buildRig: photographerRig,
  buildIdleKeyframe: () => kf({ armL: "forward", armR: "forward", prop: "default" }),
  buildAnimations: () => [
    // 1. 闪光变墨镜: side frames shot → turns front aims camera → giant star flash fades revealing her in cool shades → playful wink
    storyClip("flash", "闪光变墨镜", [
      {
        ms: 450, hold: 550, angle: "side",
        head: { variant: "calm", rot: 4 }, torso: { variant: "leanR1", rot: 4 },
        armL: "forward", armR: "forward", prop: { variant: "default", y: -2 },
      },
      {
        ms: 650, hold: 600, ease: "easeInOutCubic", angle: "front",
        head: { variant: "smug", rot: -3 }, torso: "normal",
        armL: "forwardHigh", armR: "forwardHigh", prop: { variant: "default", y: -5 },
      },
      {
        ms: 480, hold: 650, ease: "easeOutBack", angle: "front",
        body: { y: -2, sx: 0.97, sy: 1.03 },
        head: { variant: "shock", y: -1 }, torso: "normal",
        armL: "forwardHigh", armR: "forwardHigh", prop: { variant: "default", y: -6 },
        fx: { ...FX_STAR_FLASH, x: 0, y: 4, sx: 1.12, sy: 1.12, opacity: 1 },
        fx2: { art: "glint", x: 0, y: 12, sx: 1.2, sy: 1.2, opacity: 1 },
      },
      {
        ms: 600, hold: 1100, ease: "easeOutCubic", angle: "front",
        body: { y: 0, sx: 1, sy: 1 },
        head: { variant: "shades", rot: -6 }, torso: { variant: "leanL1", rot: -4 },
        armL: "forward", armR: { variant: "mid", rot: 8 }, legL: "halfWide", legR: "stand",
        prop: "default",
        fx: { art: "sparkle", x: 10, y: 12, opacity: 1 },
      },
      {
        ms: 600, hold: 850, ease: "easeInOutCubic", angle: "front",
        head: { variant: "shadesWink", rot: 6 }, torso: "normal",
        armL: "forward", armR: { variant: "up", rot: 8 }, legL: "stand", legR: "halfStep",
        prop: "peace",
        fx: { art: "sparkles", x: 0, y: -2, opacity: 1 },
        fx2: { art: "heart", x: 12, y: 0, sx: 0.85, sy: 0.85, opacity: 0.95 },
      },
      {
        ms: 600, hold: 550, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "forward", armR: "forward", prop: "default",
      },
    ], { settleArmL: "forward", settleArmR: "forward", settleProp: "default" }),

    // 2. 蹲姿找机位: smoothly crouches left/right scouting artsy angle → green viewfinder locks onto floating heart → crisp click!
    storyClip("focus", "蹲姿找机位", [
      {
        ms: 450, hold: 650, angle: "side", facing: "left",
        body: { y: 3, sx: 1.04, sy: 0.95 },
        head: { variant: "calm", rot: 5 }, torso: { variant: "leanR1", rot: 4 },
        armL: "forward", armR: "forward", legL: "crouch", legR: "crouch",
        prop: { variant: "default", y: -1 },
        fx: { ...FX_VIEWFINDER_RED, x: 0, y: 0, opacity: 0.95 },
      },
      {
        ms: 750, hold: 900, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { y: 3, sx: 1.04, sy: 0.95 },
        head: { variant: "calm", rot: -5 }, torso: { variant: "leanR1", rot: 5 },
        armL: "forward", armR: "forward", legL: "crouch", legR: "wide",
        prop: { variant: "default", y: -2 },
        fx: { ...FX_VIEWFINDER_RED, x: 0, y: 0, sx: 0.9, sy: 0.9, opacity: 1 },
      },
      {
        ms: 650, hold: 1100, ease: "easeOutBack", angle: "front", facing: "right",
        body: { y: 2, sx: 1.02, sy: 0.97 },
        head: { variant: "starry", rot: 0 }, torso: "normal",
        armL: "forwardHigh", armR: "forwardHigh", legL: "halfCrouch", legR: "halfCrouch",
        prop: { variant: "default", y: -4 },
        fx: { ...FX_VIEWFINDER_GREEN, x: 0, y: 0, opacity: 1 },
        fx2: { art: "heart", x: 0, y: -4, sx: 1.05, sy: 1.05, opacity: 1 },
      },
      {
        ms: 500, hold: 700, ease: "easeOutCubic", angle: "front",
        body: { y: -2, sx: 0.98, sy: 1.03 },
        head: { variant: "wink", rot: -5 }, torso: "normal",
        armL: "forward", armR: "forward", legL: "stand", legR: "stand",
        prop: { variant: "default", y: -2 },
        fx: { art: "sparkle", x: 0, y: 12, sx: 1.15, sy: 1.15, opacity: 1 },
        fx2: { art: "check", x: 0, y: -4, sx: 0.85, sy: 0.85, opacity: 1 },
      },
      {
        ms: 600, hold: 750, ease: "easeInOutCubic", angle: "front",
        body: { y: 0, sx: 1, sy: 1 },
        head: { variant: "happy", rot: 4 }, torso: "normal",
        armL: "forward", armR: "up", prop: "peace",
        fx: { art: "sparkles", x: 0, y: -2, opacity: 0.9 },
      },
      {
        ms: 550, hold: 500, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "forward", armR: "forward", prop: "default",
      },
    ], { settleArmL: "forward", settleArmR: "forward", settleProp: "default" }),

    // 3. 看片冒星星: side peeks at camera LCD → heart eyes, gently levitates hugging camera → beaming grin
    storyClip("review", "看片冒星星", [
      {
        ms: 450, hold: 550, angle: "side",
        head: { variant: "calm", y: 1, rot: 8 }, torso: { variant: "leanR1", rot: 4 },
        armL: "forward", armR: "forward", prop: "default",
      },
      {
        ms: 600, hold: 650, ease: "easeInOutCubic", angle: "side",
        head: { variant: "starry", y: 0, rot: 2 }, torso: "normal",
        armL: "forward", armR: "forward", prop: { variant: "default", y: -2 },
        fx: { art: "sparkle", x: 14, y: 14, opacity: 1 },
      },
      {
        ms: 650, hold: 1150, ease: "easeOutBack", angle: "front",
        body: { y: -6, sx: 0.98, sy: 1.03 },
        head: { variant: "heart", y: -1, rot: -6 }, torso: "normal",
        armL: "forward", armR: "forward", legL: "halfStep", legR: "halfStep",
        shadow: "shrink", prop: { variant: "default", y: -2, rot: -4 },
        fx: { art: "hearts", x: 0, y: -4, opacity: 1 },
        fx2: { art: "stars", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 650, hold: 800, ease: "easeInOutCubic", angle: "front",
        body: { y: -4, rot: 4, sx: 1, sy: 1 },
        head: { variant: "bliss", rot: 6 }, torso: "normal",
        armL: "forward", armR: "forward", legL: "stand", legR: "halfStep",
        shadow: "shrink", prop: { variant: "default", y: -1, rot: 4 },
        fx: { art: "hearts", x: 0, y: -8, opacity: 0.85 },
        fx2: { art: "sparkles", x: 0, y: -4, opacity: 1 },
      },
      {
        ms: 600, hold: 750, ease: "easeOutCubic", angle: "front",
        body: { y: 0, rot: 0, sx: 1, sy: 1 },
        head: { variant: "happy", rot: -3 }, torso: "normal",
        armL: "forward", armR: "up", legL: "stand", legR: "stand",
        shadow: "keep", prop: "peace",
        fx: { art: "heart", x: 12, y: 0, sx: 0.85, sy: 0.85, opacity: 0.9 },
      },
      {
        ms: 550, hold: 500, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "forward", armR: "forward", prop: "default",
      },
    ], { settleArmL: "forward", settleArmR: "forward", settleProp: "default" }),

    // 4. 连拍飘胶卷: calm triple shutter clicks in side view → cute polaroid frames float upward like balloons → happy pose
    storyClip("burst", "连拍飘胶卷", [
      {
        ms: 450, hold: 550, angle: "side",
        head: { variant: "calm", rot: 2 }, torso: "normal",
        armL: "forward", armR: "forward", prop: { variant: "default", y: -2 },
      },
      {
        ms: 500, hold: 500, ease: "easeOutCubic", angle: "side",
        body: { x: -1, rot: -3 },
        head: { variant: "wink", rot: -3 }, torso: { variant: "leanL1", rot: -3 },
        armL: "forward", armR: "forward", prop: { variant: "default", y: -3, rot: -4 },
        fx: { art: "sparkle", x: 20, y: 16, sx: 0.9, sy: 0.9, opacity: 1 },
      },
      {
        ms: 500, hold: 550, ease: "easeInOutCubic", angle: "side",
        body: { x: 1, rot: 3 },
        head: { variant: "happy", rot: 4 }, torso: { variant: "leanR1", rot: 3 },
        armL: "forward", armR: "forward", prop: { variant: "default", y: -4, rot: 4 },
        fx: { art: "polaroid", x: 0, y: 8, sx: 0.85, sy: 0.85, rot: -8, opacity: 0.95 },
        fx2: { art: "sparkle", x: 20, y: 16, opacity: 0.9 },
      },
      {
        ms: 650, hold: 1150, ease: "easeOutBack", angle: "front",
        body: { x: 0, y: -2, rot: 0, sy: 1.03 },
        head: { variant: "starry", rot: -4 }, torso: "normal",
        armL: "forward", armR: { variant: "up", rot: 8 }, prop: "peace",
        fx: { ...FX_POLAROID_TWIN, x: 0, y: -2, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -3, opacity: 1 },
      },
      {
        ms: 650, hold: 800, ease: "easeInOutCubic", angle: "front",
        body: { y: 0, sy: 1 },
        head: { variant: "bliss", rot: 5 }, torso: "normal",
        armL: "forward", armR: "forward", prop: "default",
        fx: { ...FX_POLAROID_TWIN, x: 2, y: -8, opacity: 0.7 },
        fx2: { art: "confetti", x: 0, y: 2, opacity: 0.85 },
      },
      {
        ms: 600, hold: 550, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "forward", armR: "forward", prop: "default",
      },
    ], { settleArmL: "forward", settleArmR: "forward", settleProp: "default" }),

    // 5. 比耶自拍光: back-view scouting scenic backdrop → smooth turn front with sweet head tilt & peace sign → dreamy sparkle flash → winks!
    storyClip("selfie", "比耶自拍光", [
      {
        ms: 450, hold: 600, angle: "back",
        head: { variant: "calm", rot: -5 }, torso: "normal",
        armL: "forward", armR: "mid", prop: "default",
      },
      {
        ms: 650, hold: 650, ease: "easeInOutCubic", angle: "front",
        head: { variant: "happy", rot: 9 }, torso: { variant: "leanR1", rot: 4 },
        armL: "forward", armR: { variant: "up", rot: 10 }, legL: "stand", legR: "halfStep",
        prop: { variant: "peace", y: -2, rot: 6 },
      },
      {
        ms: 550, hold: 1100, ease: "easeOutBack", angle: "front",
        body: { y: -2, sy: 1.03 },
        head: { variant: "wink", rot: 12 }, torso: { variant: "leanR1", rot: 5 },
        armL: "forward", armR: { variant: "up", rot: 14 }, legL: "stand", legR: "step",
        prop: { variant: "peace", y: -3, rot: 10 },
        fx: { art: "sparkle", x: 0, y: 12, sx: 1.35, sy: 1.35, opacity: 1 },
        fx2: { art: "hearts", x: 0, y: -3, opacity: 1 },
      },
      {
        ms: 650, hold: 750, ease: "easeInOutCubic", angle: "front",
        body: { y: 0, sy: 1 },
        head: { variant: "starry", y: 1, rot: -5 }, torso: "normal",
        armL: "forward", armR: "forward", legL: "stand", legR: "stand",
        prop: "default",
        fx: { art: "sparkles", x: 0, y: -2, opacity: 0.95 },
      },
      {
        ms: 600, hold: 750, ease: "easeOutCubic", angle: "front",
        head: { variant: "wink", rot: -6 }, torso: "normal",
        armL: "forward", armR: "highOut", prop: "peace",
        fx: { art: "heart", x: 12, y: -2, sx: 0.9, sy: 0.9, opacity: 0.95 },
      },
      {
        ms: 550, hold: 500, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "forward", armR: "forward", prop: "default",
      },
    ], { settleArmL: "forward", settleArmR: "forward", settleProp: "default" }),
  ],
});

// ============================================================================
// 14. 骑士 (男) — 风火轮送达 / 扫码出烟花 / 五星好评雨 / 杂技顶高箱 / 按铃叫醒猫
// ============================================================================
const courierRig = () => buildCharacterRig({
  gender: "male",
  hairStyle: "spiky",
  eyeStyle: "crisp",
  coat: "jacket",
  boots: "dark",
  hatKind: "courier",
  hatFn(g) {
    // Sleek aerodynamic delivery helmet with curved glossy cyan visor & sunlit highlight
    stamp2x(g, 8, 3, [
      "...aAAAAAAAAa...",
      "..aAAAAAAAAAAa..",
      ".AAAAAACCCCCCCC.",
      ".AAAAACWWWCCCCC.",
      ".dAAAACCCCCCCCC.",
    ]);
  },
  extraTorso(g) {
    // High-vis yellow-white safety stripe & chest delivery emblem
    fill(g, 21, 44, 22, 2, "Y");
    fill(g, 23, 44, 6, 1, "W");
    fill(g, 24, 38, 4, 3, "Y");
    px(g, 25, 39, "W");
  },
  props: {
    default: (() => {
      const g = blank();
      // Taped cardboard parcel with cute delivery label
      fillRounded(g, 41, 38, 16, 11, "b", 1);
      fill(g, 47, 38, 4, 11, "B");
      fill(g, 43, 41, 4, 4, "W");
      px(g, 44, 42, "R"); px(g, 45, 42, "R");
      return g;
    })(),
    boxHigh: (() => {
      const g = blank();
      fillRounded(g, 40, 22, 16, 10, "b", 1);
      fill(g, 46, 22, 4, 10, "B");
      fill(g, 42, 24, 4, 3, "W");
      return g;
    })(),
    scanner: (() => {
      const g = blank();
      // Parcel in left hand + sleek barcode scanner in right hand
      fillRounded(g, 42, 40, 14, 9, "b", 1);
      fill(g, 47, 40, 4, 9, "B");
      stamp(g, 38, 30, [
        "gggggg",
        "gGGgRR",
        "gg....",
        "gg....",
      ]);
      return g;
    })(),
    stack: (() => {
      const g = blank();
      fillRounded(g, 23, 1, 18, 9, "b", 1);
      fill(g, 30, 1, 4, 9, "B");
      fill(g, 25, 3, 4, 3, "W");
      return g;
    })(),
    stackTall: (() => {
      const g = blank();
      // Towering 3-parcel acrobatic stack with cute red ribbon on top!
      fillRounded(g, 22, 6, 20, 6, "b", 1); fill(g, 30, 6, 4, 6, "B");
      fillRounded(g, 24, 1, 16, 6, "b", 1); fill(g, 30, 1, 4, 6, "B");
      fill(g, 29, 0, 6, 2, "R");
      return g;
    })(),
    horn: (() => {
      const g = blank();
      // Cute golden delivery bell / horn
      stamp(g, 46, 30, [
        "....YY",
        "..YYYY",
        "ggYYyY",
        "..YYYY",
        "....YY",
      ]);
      return g;
    })(),
    catBox: (() => {
      const g = blank();
      // Open delivery parcel with adorable wide-eyed white kitten popping out!
      fillRounded(g, 41, 40, 16, 10, "b", 1);
      fill(g, 47, 40, 4, 10, "B");
      stamp(g, 43, 30, [
        "WW....WW",
        "WWWWWWWW",
        "WWEWWWEW",
        "WWPWWWPW",
        ".WWWWWW.",
        "..WWWW..",
      ]);
      return g;
    })(),
  },
});

const courier = () => makeRiggedSprite({
  id: "courier",
  name: "骑士",
  gender: "male",
  palette: makePalette(SKIN.warm, { H: "#2f241d", h: "#574337", k: "#1a130f" }),
  buildRig: courierRig,
  buildAnimations: () => [
    // 1. 风火轮送达: aerodynamic crouch → smooth cyan wind-ribbon glide with stars → graceful brake & polite bow
    storyClip("dash", "风火轮送达", [
      {
        ms: 450, hold: 550, angle: "side",
        body: { y: 2, rot: 5, sx: 1.04, sy: 0.95 },
        head: { variant: "smug", rot: 4 }, torso: { variant: "leanR", rot: 6 },
        armL: "back", armR: "forward", legL: "crouch", legR: "crouch",
        prop: "default",
      },
      {
        ms: 600, hold: 700, ease: "easeInOutCubic", angle: "side",
        body: { x: 3, y: -2, rot: 8, sx: 0.98, sy: 1.02 },
        head: { variant: "happy", rot: 4 }, torso: { variant: "leanR", rot: 8 },
        armL: "back", armR: "forward", legL: "step", legR: "kick",
        shadow: "shrink", prop: { variant: "default", x: 2, y: -1 },
        afterimage: { dx: -7, dy: 0, tint: "c" },
        fx: { ...FX_WIND_RIBBONS, x: 0, y: 0, opacity: 1 },
      },
      {
        ms: 550, hold: 1050, ease: "easeOutCubic", angle: "side",
        body: { x: 5, y: -3, rot: 10, sx: 0.97, sy: 1.03 },
        head: { variant: "starry", rot: 2 }, torso: { variant: "leanR", rot: 10 },
        armL: "back", armR: "forward", legL: "kick", legR: "step",
        shadow: "tiny", prop: { variant: "default", x: 3, y: -2 },
        afterimage: { dx: -10, dy: 0, tint: "c" },
        fx: { ...FX_WIND_RIBBONS, x: -2, y: -2, sx: 1.1, sy: 1.1, opacity: 1 },
        fx2: { art: "stars", x: -4, y: 0, opacity: 1 },
      },
      {
        ms: 600, hold: 650, ease: "easeOutBack", angle: "side",
        body: { x: 1, y: 1, rot: -7, sx: 1.05, sy: 0.95 },
        head: { variant: "wink", rot: -5 }, torso: { variant: "leanL1", rot: -6 },
        armL: "mid", armR: "forward", legL: "wide", legR: "wide",
        shadow: "keep", prop: "default",
        fx: { art: "smoke", x: -10, y: 24, sx: 0.75, sy: 0.75, opacity: 0.9 },
      },
      {
        ms: 650, hold: 900, ease: "easeInOutCubic", angle: "front",
        body: { x: 0, y: 1, rot: 0, sx: 1, sy: 0.98 },
        head: { variant: "happy", y: 2, rot: 6 }, torso: "normal",
        armL: "forward", armR: "forward", legL: "stand", legR: "stand",
        prop: { variant: "default", x: -6, y: 2 },
        fx: { art: "sparkles", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 550, hold: 550, ease: "easeOutCubic", angle: "front",
        body: { y: 0, sy: 1 },
        head: { variant: "wink", rot: 0 }, torso: "normal",
        armL: "down", armR: "salute", prop: "default",
      },
    ], { settleProp: "default" }),

    // 2. 扫码出烟花: aims scanner → smooth red laser sweep → DING! green checkmark bursts into confetti → cheerful salute
    storyClip("scan", "扫码出烟花", [
      {
        ms: 450, hold: 550, angle: "side",
        head: { variant: "calm", rot: 4 }, torso: "normal",
        armL: "forward", armR: "mid", prop: "scanner",
      },
      {
        ms: 600, hold: 750, ease: "easeInOutCubic", angle: "side",
        head: { variant: "smug", rot: 3 }, torso: { variant: "leanR1", rot: 4 },
        armL: "forward", armR: { variant: "mid", rot: -6 }, prop: { variant: "scanner", y: -1 },
        fx: { ...FX_LASER_BEAM, x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 550, hold: 550, ease: "easeInOutCubic", angle: "side",
        head: { variant: "smug", rot: 5 }, torso: { variant: "leanR1", rot: 5 },
        armL: "forward", armR: { variant: "mid", rot: 8 }, prop: { variant: "scanner", y: 1 },
        fx: { ...FX_LASER_BEAM, x: 0, y: 4, opacity: 1 },
      },
      {
        ms: 550, hold: 1150, ease: "easeOutBack", angle: "side",
        body: { y: -3, sx: 0.98, sy: 1.04 },
        head: { variant: "starry", y: -1, rot: -5 }, torso: "normal",
        armL: "forward", armR: { variant: "up", rot: 10 }, prop: "default",
        fx: { art: "check", x: 0, y: -2, sx: 1.15, sy: 1.15, opacity: 1 },
        fx2: { art: "confetti", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 650, hold: 850, ease: "easeInOutCubic", angle: "front",
        body: { y: 0, sx: 1, sy: 1 },
        head: { variant: "happy", rot: -4 }, torso: "normal",
        armL: "down", armR: { variant: "salute", rot: 4 }, prop: "default",
        fx: { art: "check", x: 0, y: -4, sx: 0.9, sy: 0.9, opacity: 0.7 },
        fx2: { art: "confetti", x: 0, y: 4, opacity: 0.8 },
      },
      {
        ms: 550, hold: 550, ease: "easeOutCubic", angle: "front",
        head: { variant: "wink", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", prop: "default",
      },
    ], { settleProp: "default" }),

    // 3. 五星好评雨: side hands over package → five golden stars descend into glowing crown overhead → blissful smile
    storyClip("fivestar", "五星好评雨", [
      {
        ms: 450, hold: 550, angle: "side",
        head: { variant: "happy", rot: 5 }, torso: { variant: "leanR1", rot: 4 },
        armL: "forward", armR: "forward", prop: "default",
      },
      {
        ms: 650, hold: 650, ease: "easeInOutCubic", angle: "front",
        head: { variant: "calm", rot: -3 }, torso: "normal",
        armL: "forward", armR: "up", prop: "boxHigh",
        fx: { art: "stars", x: 0, y: -4, opacity: 0.95 },
      },
      {
        ms: 600, hold: 700, ease: "easeInOutCubic", angle: "front",
        body: { y: -2, sy: 1.03 },
        head: { variant: "starry", y: -1, rot: 4 }, torso: "normal",
        armL: { variant: "up", rot: -8 }, armR: { variant: "up", rot: 8 },
        legL: "halfStep", legR: "stand", prop: "boxHigh",
        fx: { art: "stars", x: 0, y: 2, sx: 1.1, sy: 1.1, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -2, opacity: 0.9 },
      },
      {
        ms: 600, hold: 1150, ease: "easeOutBack", angle: "front",
        body: { y: -2, sy: 1.02 },
        head: { variant: "bliss", rot: 0 }, torso: "normal",
        armL: "mid", armR: "mid", legL: "stand", legR: "stand", prop: "default",
        fx: { art: "crown", x: 0, y: -5, sx: 1.08, sy: 1.08, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -4, opacity: 1 },
      },
      {
        ms: 600, hold: 800, ease: "easeInOutCubic", angle: "front",
        body: { y: 0, sy: 1 },
        head: { variant: "happy", rot: -5 }, torso: "normal",
        armL: "down", armR: { variant: "salute", rot: 4 }, prop: "default",
        fx: { art: "crown", x: 0, y: -6, opacity: 0.85 },
        fx2: { art: "heart", x: 14, y: 0, sx: 0.85, sy: 0.85, opacity: 0.9 },
      },
      {
        ms: 550, hold: 550, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", prop: "default",
      },
    ], { settleProp: "default" }),

    // 4. 杂技顶高箱: balances gently swaying 3-parcel tower left & right → steadies heroically → relieved sweat grin!
    storyClip("stack", "杂技顶高箱", [
      {
        ms: 450, hold: 550, angle: "front",
        head: { variant: "calm", rot: 0 }, torso: "normal",
        armL: "mid", armR: "mid", prop: "stackTall",
      },
      {
        ms: 700, hold: 850, ease: "easeInOutCubic", angle: "side", facing: "left",
        body: { x: -2, rot: -7 },
        head: { variant: "sweat", rot: -6 }, torso: { variant: "leanL", rot: -6 },
        armL: { variant: "up", rot: -12 }, armR: { variant: "lowOut", rot: 12 },
        legL: "wide", legR: "stand",
        prop: { variant: "stackTall", x: -4, y: 0, rot: -10 },
        fx: { art: "sweat", x: -16, y: 2, opacity: 1 },
      },
      {
        ms: 750, hold: 850, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { x: 2, rot: 7 },
        head: { variant: "shock", rot: 6 }, torso: { variant: "leanR", rot: 6 },
        armL: { variant: "lowOut", rot: -12 }, armR: { variant: "up", rot: 12 },
        legL: "stand", legR: "wide",
        prop: { variant: "stackTall", x: 4, y: 0, rot: 10 },
        fx: { art: "sweat", x: 2, y: 0, opacity: 1 },
      },
      {
        ms: 650, hold: 1100, ease: "easeOutBack", angle: "front", facing: "right",
        body: { x: 0, y: -2, rot: 0, sy: 1.03 },
        head: { variant: "starry", rot: 0 }, torso: "normal",
        armL: { variant: "highOut", rot: -8 }, armR: { variant: "highOut", rot: 8 },
        legL: "halfStep", legR: "stand",
        prop: { variant: "stackTall", x: 0, y: -2, rot: 0 },
        fx: { art: "sparkles", x: 0, y: -4, opacity: 1 },
      },
      {
        ms: 600, hold: 800, ease: "easeInOutCubic", angle: "front",
        body: { y: 0, sy: 1 },
        head: { variant: "sweat", rot: 4 }, torso: "normal",
        armL: "mid", armR: "mid", legL: "stand", legR: "stand",
        prop: "stack",
        fx: { art: "sweat", x: 2, y: 2, opacity: 0.85 },
      },
      {
        ms: 550, hold: 500, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", prop: "default",
      },
    ], { settleProp: "default" }),

    // 5. 按铃叫醒猫: taps cute golden horn → soundwave rings ripple → tiny white cat pops out of delivery box → heart-eyes!
    storyClip("horn", "按铃叫醒猫", [
      {
        ms: 450, hold: 550, angle: "side",
        head: { variant: "calm", rot: 3 }, torso: "normal",
        armL: "forward", armR: "mid", prop: "horn",
      },
      {
        ms: 550, hold: 650, ease: "easeOutBack", angle: "side",
        body: { y: -1, rot: 3 },
        head: { variant: "smug", rot: 4 }, torso: { variant: "leanR1", rot: 4 },
        armL: "down", armR: { variant: "mid", rot: -10 }, prop: { variant: "horn", y: -2, rot: -8 },
        fx: { art: "soundwave", x: 4, y: 12, sx: 1.1, sy: 1.1, opacity: 1 },
      },
      {
        ms: 600, hold: 650, ease: "easeInOutCubic", angle: "side",
        body: { y: 0, rot: -4 },
        head: { variant: "shock", rot: -6 }, torso: { variant: "leanL1", rot: -4 },
        armL: "lowOut", armR: "mid", prop: { variant: "catBox", y: -2, sx: 1.04, sy: 1.04 },
        fx: { art: "exclaim", x: 14, y: 6, sx: 0.85, sy: 0.85, opacity: 1 },
      },
      {
        ms: 650, hold: 1150, ease: "easeOutBack", angle: "front",
        body: { y: -2, rot: 0, sy: 1.03 },
        head: { variant: "heart", rot: -5 }, torso: "normal",
        armL: "forward", armR: "forward", prop: { variant: "catBox", x: -4, y: -1 },
        fx: { art: "hearts", x: 0, y: -4, opacity: 1 },
        fx2: { art: "sparkles", x: 4, y: 2, opacity: 0.95 },
      },
      {
        ms: 600, hold: 800, ease: "easeInOutCubic", angle: "front",
        body: { y: 0, sy: 1 },
        head: { variant: "bliss", rot: 6 }, torso: "normal",
        armL: "down", armR: "forward", prop: { variant: "catBox", x: -4, y: 0 },
        fx: { art: "heart", x: 14, y: 8, sx: 0.9, sy: 0.9, opacity: 1 },
      },
      {
        ms: 550, hold: 550, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", prop: "default",
      },
    ], { settleProp: "default" }),
  ],
});

// ============================================================================
// 15. 魔法师 (女) — 星阵召彩虹 / 魔球变泡泡 / 帽尖放烟花 / 失手变青蛙 / 扫帚慢悠飞
// ============================================================================
const wizardRig = () => buildCharacterRig({
  gender: "female",
  hairStyle: "wavy",
  eyeStyle: "sparkle",
  coat: "robe",
  boots: "dark",
  hatKind: "wizard",
  hatFn(g) {
    // Sculpted starry pointed witch hat with wide curved brim, gold buckle & dangling little star charm!
    stamp2x(g, 7, 0, [
      "........aA......",
      ".......AAA......",
      "......AAYAA.....",
      ".....AAAAAAA....",
      "....aAAAAAAAA...",
      "..ddYYYYYYYYYdd.",
    ]);
    // Cute dangling star charm hanging off the brim
    stamp(g, 13, 12, ["Y", "y"]);
  },
  extraTorso(g) {
    // Golden crescent brooch & starry trim on her mage robe
    fill(g, 30, 36, 4, 2, "C");
    px(g, 31, 36, "W");
    px(g, 24, 47, "Y"); px(g, 39, 47, "Y");
  },
  props: {
    default: (() => {
      const g = blank();
      // Glowing cyan-crystal star staff
      fill(g, 50, 26, 3, 28, "B");
      fill(g, 50, 26, 1, 28, "b");
      stamp(g, 46, 17, [
        "....Y....",
        "...CCC...",
        ".YCCWCCY.",
        "..CCWCC..",
        "...CCC...",
        "....Y....",
      ]);
      return g;
    })(),
    orbMid: (() => {
      const g = blank();
      stamp2x(g, 20, 9, [
        "..uUUUu..",
        ".UWWCWWU.",
        "UWCCWCCWU",
        ".UCWWWCW.",
        "..uUUUu..",
      ]);
      return g;
    })(),
    orbHuge: (() => {
      const g = blank();
      stamp2x(g, 18, 5, [
        "...uUUUUu...",
        "..UWWWWWWU..",
        ".UWCCWWCCWU.",
        ".UWWWWWWWWU.",
        "..UWWWWWWU..",
        "...uUUUUu...",
      ]);
      return g;
    })(),
    frog: (() => {
      const g = blank();
      // Chubby deadpan green frog with rosy cheeks!
      stamp2x(g, 22, 22, [
        ".V..V.",
        "VEVVEV",
        "VVVVVV",
        "VPmmPV",
        ".VVVV.",
      ]);
      return g;
    })(),
    broom: (() => {
      const g = blank();
      // Classic wooden flying broomstick with straw bristles & gold tie (rendered in backProp!)
      fill(g, 16, 42, 38, 3, "B");
      fill(g, 16, 42, 38, 1, "b");
      fill(g, 14, 41, 3, 5, "Y");
      stamp(g, 4, 38, [
        "..bbbbbbbb",
        ".bYYYYbbbb",
        "bbbbbbbbbb",
        "bYYYYbbbbb",
        ".bbbbbbbbb",
        "..bbbbbbbb",
      ]);
      return g;
    })(),
  },
});

const wizard = () => makeRiggedSprite({
  id: "wizard",
  name: "魔法师",
  gender: "female",
  palette: makePalette(SKIN.fair, { H: "#6f58b0", h: "#a58ee6", k: "#463578" }),
  buildRig: wizardRig,
  buildAnimations: () => [
    // 1. 星阵召彩虹: back-view channeling runes → smooth turn front raising crystal staff → luminous rainbow stardust cascade → serene wink
    storyClip("cast", "星阵召彩虹", [
      {
        ms: 450, hold: 600, angle: "back",
        head: { variant: "calm", rot: -3 }, torso: "normal",
        armL: "mid", armR: "mid", prop: "default",
        fx: { ...FX_PURPLE_AURA, x: 0, y: 2, opacity: 0.85 },
      },
      {
        ms: 650, hold: 650, ease: "easeInOutCubic", angle: "front",
        head: { variant: "glowC", rot: -4 }, torso: { variant: "leanL1", rot: -3 },
        armL: { variant: "highOut", rot: -8 }, armR: { variant: "up", rot: -8 },
        prop: { variant: "default", y: -6, rot: -6 },
        fx: { art: "halo", x: 0, y: -2, sx: 1.05, sy: 1.05, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: 0, opacity: 0.9 },
      },
      {
        ms: 650, hold: 1150, ease: "easeOutBack", angle: "front",
        body: { y: -3, sx: 0.98, sy: 1.04 },
        head: { variant: "starry", y: -1, rot: 4 }, torso: "normal",
        armL: { variant: "up", rot: -12 }, armR: { variant: "up", rot: 12 },
        legL: "halfWide", legR: "halfWide", shadow: "shrink",
        prop: { variant: "default", y: -8, rot: 6 },
        fx: { art: "rainbow", x: 0, y: -2, sx: 1.08, sy: 1.08, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -4, opacity: 1 },
      },
      {
        ms: 600, hold: 750, ease: "easeInOutCubic", angle: "front",
        body: { y: -1, sx: 1, sy: 1 },
        head: { variant: "bliss", rot: -4 }, torso: "normal",
        armL: "mid", armR: "highOut", legL: "stand", legR: "stand", shadow: "keep",
        prop: { variant: "default", y: -3 },
        fx: { art: "rainbow", x: 0, y: -4, opacity: 0.75 },
        fx2: { art: "stars", x: 0, y: -2, opacity: 0.95 },
      },
      {
        ms: 600, hold: 800, ease: "easeOutCubic", angle: "front",
        body: { y: 0 },
        head: { variant: "wink", rot: 5 }, torso: "normal",
        armL: "down", armR: "mid", prop: "default",
        fx: { art: "sparkle", x: 16, y: 4, opacity: 0.9 },
      },
      {
        ms: 550, hold: 500, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", prop: "default",
      },
    ], { settleProp: "default" }),

    // 2. 魔球变泡泡: side conjures purple orb → swells lifting her off ground → pops into pastel soap bubbles → cute dizzy smile
    storyClip("orb", "魔球变泡泡", [
      {
        ms: 450, hold: 550, angle: "side",
        head: { variant: "calm", rot: 4 }, torso: "normal",
        armL: "forward", armR: "mid", prop: "orbMid",
      },
      {
        ms: 650, hold: 700, ease: "easeInOutCubic", angle: "side",
        body: { y: -3, rot: -4 },
        head: { variant: "glowM", rot: -4 }, torso: { variant: "leanL1", rot: -4 },
        armL: "mid", armR: "up", shadow: "shrink",
        prop: { variant: "orbMid", y: -3, sx: 1.15, sy: 1.15 },
      },
      {
        ms: 600, hold: 900, ease: "easeOutBack", angle: "side",
        body: { y: -7, rot: -8, sx: 0.97, sy: 1.04 },
        head: { variant: "shock", rot: -8 }, torso: { variant: "leanL", rot: -6 },
        armL: "up", armR: "up", legL: "halfStep", legR: "kick", shadow: "tiny",
        prop: { variant: "orbHuge", y: -4, sx: 1.08, sy: 1.08 },
        fx: { art: "sparkles", x: 6, y: -2, opacity: 0.9 },
      },
      {
        ms: 550, hold: 1100, ease: "easeOutCubic", angle: "front",
        body: { y: 0, rot: 3, sx: 1.03, sy: 0.97 },
        head: { variant: "dizzy", rot: 6 }, torso: "normal",
        armL: "lowOut", armR: "lowOut", legL: "stand", legR: "stand", shadow: "keep",
        prop: false,
        fx: { art: "bubbles", x: -4, y: -2, sx: 1.15, sy: 1.15, opacity: 1 },
        fx2: { art: "bubble", x: -24, y: 2, sx: 1.1, sy: 1.1, opacity: 0.95 },
      },
      {
        ms: 600, hold: 750, ease: "easeInOutCubic", angle: "front",
        body: { y: 0, rot: 0, sx: 1, sy: 1 },
        head: { variant: "happy", rot: -5 }, torso: "normal",
        armL: "down", armR: "mid", prop: "default",
        fx: { art: "bubbles", x: -2, y: -8, opacity: 0.7 },
        fx2: { art: "sparkle", x: 0, y: -4, opacity: 0.85 },
      },
      {
        ms: 550, hold: 500, ease: "easeOutCubic", angle: "front",
        head: { variant: "wink", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", prop: "default",
      },
    ], { settleProp: "default" }),

    // 3. 帽尖放烟花: side playfully taps witch hat tip → turns front as sparks blossom into slow-motion firework bouquet → starry awe
    storyClip("meteor", "帽尖放烟花", [
      {
        ms: 450, hold: 550, angle: "side",
        head: { variant: "smug", rot: 4 }, torso: "normal",
        armL: "down", armR: { variant: "salute", rot: -8 }, prop: "default",
      },
      {
        ms: 600, hold: 600, ease: "easeInOutCubic", angle: "side",
        head: { variant: "wink", rot: -4 }, torso: "normal",
        armL: "lowOut", armR: { variant: "up", rot: -10 }, prop: "default",
        fx: { art: "sparkle", x: 0, y: -4, sx: 0.95, sy: 0.95, opacity: 1 },
      },
      {
        ms: 650, hold: 1150, ease: "easeOutBack", angle: "front",
        body: { y: -2, sy: 1.03 },
        head: { variant: "starry", y: -1, rot: -5 }, torso: "normal",
        armL: { variant: "highOut", rot: -10 }, armR: { variant: "up", rot: 10 },
        legL: "halfStep", legR: "stand", prop: { variant: "default", y: -4 },
        fx: { ...FX_FIREWORK_BOUQUET, x: 0, y: -2, sx: 1.06, sy: 1.06, opacity: 1 },
        fx2: { art: "confetti", x: 0, y: 0, opacity: 1 },
      },
      {
        ms: 650, hold: 800, ease: "easeInOutCubic", angle: "front",
        body: { y: 0, sy: 1 },
        head: { variant: "bliss", rot: 5 }, torso: "normal",
        armL: "up", armR: "highOut", legL: "stand", legR: "halfStep", prop: "default",
        fx: { ...FX_FIREWORK_BOUQUET, x: 0, y: -4, opacity: 0.75 },
        fx2: { art: "sparkles", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 600, hold: 700, ease: "easeOutCubic", angle: "front",
        body: { y: 1, sy: 0.98 },
        head: { variant: "happy", y: 1, rot: 4 }, torso: "normal",
        armL: "lowOut", armR: "lowOut", legL: "stand", legR: "stand", prop: "default",
        fx: { art: "stars", x: 0, y: -3, opacity: 0.85 },
      },
      {
        ms: 550, hold: 500, ease: "easeOutCubic", angle: "front",
        body: { y: 0, sy: 1 },
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", prop: "default",
      },
    ], { settleProp: "default" }),

    // 4. 失手变青蛙: side chants confidently → purple smoke puff → chubby deadpan frog croaks a heart → deliberate deadpan pause → sweat smile!
    storyClip("frog", "失手变青蛙", [
      {
        ms: 450, hold: 550, angle: "side",
        head: { variant: "smug", rot: -4 }, torso: "normal",
        armL: "down", armR: { variant: "up", rot: -8 }, prop: { variant: "default", y: -4 },
        fx: { art: "sparkle", x: 18, y: 8, opacity: 0.95 },
      },
      {
        ms: 550, hold: 600, ease: "easeOutBack", angle: "side",
        body: { y: -1, rot: -3 },
        head: { variant: "shock", rot: -5 }, torso: { variant: "leanL1", rot: -4 },
        armL: "mid", armR: "mid", prop: false,
        fx: { art: "smoke", x: 14, y: 18, sx: 1.05, sy: 1.05, opacity: 1 },
      },
      {
        ms: 600, hold: 1200, ease: "easeOutCubic", angle: "side",
        body: { y: 0, rot: 0 },
        head: { variant: "deadpan", rot: 4 }, torso: "normal",
        armL: "down", armR: "down", prop: { variant: "frog", y: 0 },
        fx: { art: "heart", x: 20, y: 24, sx: 0.72, sy: 0.72, opacity: 1 },
        fx2: { art: "sweat", x: 2, y: 2, opacity: 1 },
      },
      {
        ms: 600, hold: 750, ease: "easeOutBack", angle: "front",
        head: { variant: "sweat", rot: -4 }, torso: "normal",
        armL: "lowOut", armR: "mid", prop: { variant: "frog", y: -6, rot: -6 },
        fx: { art: "heart", x: 18, y: 14, sx: 0.85, sy: 0.85, opacity: 1 },
      },
      {
        ms: 600, hold: 750, ease: "easeInOutCubic", angle: "front",
        head: { variant: "happy", rot: 5 }, torso: "normal",
        armL: "down", armR: "forward", prop: { variant: "frog", y: 0, rot: 0 },
        fx: { art: "hearts", x: 0, y: 2, sx: 0.85, sy: 0.85, opacity: 0.9 },
      },
      {
        ms: 550, hold: 500, ease: "easeOutCubic", angle: "front",
        head: { variant: "wink", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", prop: "default",
      },
    ], { settleProp: "default" }),

    // 5. 扫帚慢悠飞: hops onto backProp broomstick → glides peacefully right & loops left trailing starlight → waves & soft lands
    storyClip("broom", "扫帚慢悠飞", [
      {
        ms: 450, hold: 550, angle: "side", facing: "right",
        body: { y: 1, rot: 3 },
        head: { variant: "happy", rot: 3 }, torso: { variant: "leanR1", rot: 4 },
        armL: "forward", armR: "forward", legL: "halfCrouch", legR: "halfCrouch",
        prop: false, backProp: { variant: "broom", y: 2 },
      },
      {
        ms: 650, hold: 700, ease: "easeInOutCubic", angle: "side", facing: "right",
        body: { x: 2, y: -6, rot: -5 },
        head: { variant: "starry", rot: 4 }, torso: { variant: "leanR1", rot: 4 },
        armL: "forward", armR: { variant: "highOut", rot: -8 }, legL: "crouch", legR: "step",
        shadow: "shrink", prop: false, backProp: { variant: "broom", y: -1, rot: -6 },
        fx: { art: "stars", x: -8, y: 14, opacity: 1 },
      },
      {
        ms: 750, hold: 1100, ease: "easeInOutCubic", angle: "side", facing: "left",
        body: { x: -2, y: -8, rot: 5 },
        head: { variant: "bliss", rot: -5 }, torso: { variant: "leanR1", rot: 3 },
        armL: "forward", armR: { variant: "up", rot: 10 }, legL: "crouch", legR: "step",
        shadow: "tiny", prop: false, backProp: { variant: "broom", y: -2, rot: 5 },
        fx: { art: "stars", x: 4, y: 10, opacity: 1 },
        fx2: { art: "sparkles", x: 0, y: -2, opacity: 1 },
      },
      {
        ms: 650, hold: 750, ease: "easeOutCubic", angle: "side", facing: "left",
        body: { x: 0, y: -3, rot: 2 },
        head: { variant: "happy", rot: -2 }, torso: "normal",
        armL: "forward", armR: "mid", legL: "halfCrouch", legR: "halfCrouch",
        shadow: "shrink", prop: false, backProp: { variant: "broom", y: 0, rot: 2 },
        fx: { art: "sparkle", x: 8, y: 14, opacity: 0.85 },
      },
      {
        ms: 650, hold: 800, ease: "easeOutBack", angle: "front", facing: "right",
        body: { x: 0, y: 0, rot: 0 },
        head: { variant: "wink", rot: -5 }, torso: "normal",
        armL: "down", armR: { variant: "up", rot: 8 }, legL: "stand", legR: "stand",
        shadow: "keep", prop: "default", backProp: false,
        fx: { art: "sparkles", x: 0, y: -3, opacity: 0.95 },
      },
      {
        ms: 550, hold: 500, ease: "easeOutCubic", angle: "front",
        head: { variant: "happy", rot: 0 }, torso: "normal",
        armL: "down", armR: "down", prop: "default", backProp: false,
      },
    ], { settleProp: "default" }),
  ],
});

export const ROLE_FACTORIES_3 = { teacher, gardener, photographer, courier, wizard };
export const ROLE_IDS_3 = Object.freeze(Object.keys(ROLE_FACTORIES_3));
