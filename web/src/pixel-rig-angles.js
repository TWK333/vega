// 64×64 Multi-Angle ("Pixel 2.5D") Sculpted Chibi Part Builders: 3/4 Side Profile & Rear (Back).
// Aligned to the exact same anchor coordinates as Front view (head cy=24, neck y=34, shoulders y=38,
// torso y=35..49, legs y=49..57) so perspective turns never teleport limbs.

import { PIXEL_GRID_SIZE, blank, clone, fill, fillRounded, px, stamp, stamp2x, shade } from "./pixel-rig.js";

// ============================================================================
// Directional 2.5D Volume Lighting Shift per Angle (front → side → back)
// ============================================================================

const SHADABLE_KEYS = ["A", "a", "d", "S", "s", "P", "m", "H", "h", "k", "N", "n", "B", "b", "K", "w", "G", "g"];

export function shadePaletteForAngle(paletteMap, angle = "front") {
  if (!angle || angle === "front") return paletteMap;
  const shift = angle === "side" ? -0.055 : angle === "back" ? -0.115 : 0;
  if (!shift) return paletteMap;
  const out = { ...paletteMap };
  for (const key of SHADABLE_KEYS) {
    const val = out[key];
    if (typeof val === "string" && /^#[0-9a-fA-F]{6}$/.test(val)) {
      const kShift = angle === "side" && (key === "a" || key === "h") ? shift * 0.25 : shift;
      out[key] = shade(val, kShift);
    }
  }
  return out;
}

function normalizeHairStyle(style) {
  if (style === "messy") return "fluffy";
  if (style === "flowing") return "wavy";
  return style || "short";
}

// ============================================================================
// Role-Specific Profile (Side) & Rear (Back) Hat Craft
// ============================================================================

function drawHatByKind(g, kind, view) {
  if (!kind) return;
  if (view === "side") {
    if (kind === "nurse") {
      stamp(g, 24, 6, ["...WWWWWW...", "..WWWWWWWW..", ".WWWWWRRWWW.", ".WWWWWRRWWW.", "..wwwwwwww.."]);
    } else if (kind === "chef") {
      stamp2x(g, 9, 1, ["..WWWWWWWW..", ".wWWWWWWWWW.", ".wWWwWWWWWW.", "..wWWWWWWWW.", "...wwwwwww.."]);
    } else if (kind === "beret") {
      stamp2x(g, 8, 2, [".....d.......", "..ddAAAAAAAA.", ".ddAAAAAAAAa.", "..ddAAAAAAAA."]);
    } else if (kind === "goggles") {
      fill(g, 19, 13, 18, 4, "g");
      fillRounded(g, 35, 11, 8, 7, "g", 1);
      fill(g, 37, 12, 5, 5, "C");
      fill(g, 38, 12, 3, 2, "W");
    } else if (kind === "barista") {
      fill(g, 20, 12, 22, 4, "A");
      fill(g, 20, 12, 6, 4, "d");
      fill(g, 34, 12, 7, 2, "a");
    } else if (kind === "detective") {
      stamp2x(g, 8, 2, ["...bbbbbbbb...", "..Bbbbbbbbbb..", "..BddAAAAAAdd.", "BBBBbbbbbbbbbb"]);
    } else if (kind === "headphones") {
      fill(g, 25, 8, 6, 4, "A");
      fill(g, 24, 12, 4, 10, "A");
      fillRounded(g, 22, 21, 9, 9, "A", 2);
      fill(g, 24, 23, 5, 5, "d");
      fill(g, 25, 24, 3, 3, "a");
    } else if (kind === "fire") {
      stamp2x(g, 7, 2, [".....YYYYYY....", "...YYyYYYYYY...", "..YYYYYYAAAYY..", ".YYYYYYYYYYYYYY", "YYY............"]);
    } else if (kind === "straw") {
      stamp2x(g, 6, 2, [".....bbbbbbbb.....", "....Bbbbbbbbbb....", "....BddAAAAAAdd...", ".BBBbbbbbbbbbbbbb."]);
    } else if (kind === "courier") {
      stamp2x(g, 9, 3, ["..AAAAAAAAAA..", ".dAAAAAAAAAAa.", ".dAAAAAAACCCCC", ".dAAAAAACWWCCC", "..ddAAAACCCCC."]);
    } else if (kind === "wizard") {
      stamp2x(g, 7, 0, ["..A.............", "...AAA..........", "....AAAA........", ".....AAYAAA.....", "....AAAAAAAA....", ".dddYYYYYYYYYdd."]);
    } else if (kind === "headband") {
      fill(g, 20, 14, 22, 4, "A");
      fill(g, 34, 14, 7, 2, "a");
      stamp(g, 13, 15, ["..AAAAA", ".AAd...", "AA.....", "..AAd.."]);
    } else if (kind === "pilot") {
      stamp2x(g, 9, 2, ["..AAAAAAAAA...", ".dAAAAYYAAAA..", ".ddAAAAAAAAAA.", "....OOOOOOOOOO"]);
    } else if (kind === "hardhat") {
      stamp2x(g, 9, 2, ["...YYYYYYY....", "..YYYYyYYYY...", ".YYYYYYYYYYY..", ".YYYYYYYYYYYYY"]);
    } else if (kind === "bow") {
      stamp2x(g, 11, 2, ["..AA..AA", ".AAAaaAA", "..AA..AA"]);
    }
    return;
  }

  // BACK VIEW HATS
  if (kind === "nurse") {
    stamp2x(g, 11, 4, ["..wwwwww..", ".wWWWWWWw.", ".wwwwwwww."]);
  } else if (kind === "chef") {
    stamp2x(g, 10, 1, ["..wWWWWWWw..", ".wWWWWWWWWw.", ".wWWwWWwWWw.", ".wWWWWWWWWw.", "..wwwwwwww.."]);
  } else if (kind === "beret") {
    stamp2x(g, 9, 2, ["......d......", "..ddAAAAAAA..", ".dAAAAAAAAAd.", ".ddAAAAAAAAdd"]);
  } else if (kind === "goggles") {
    fill(g, 18, 15, 28, 4, "g");
    fill(g, 29, 15, 6, 4, "G");
    fill(g, 31, 16, 2, 2, "O");
  } else if (kind === "barista") {
    fill(g, 20, 12, 24, 4, "A"); fill(g, 20, 14, 24, 2, "d");
  } else if (kind === "detective") {
    stamp2x(g, 7, 2, ["....BbbbbbbB....", "...BbbbbbbbbB...", "...ddAAAAAAdd...", ".BBbbbbbbbbbbBB."]);
  } else if (kind === "headphones") {
    stamp2x(g, 8, 4, ["...ddAAAAAAAdd..", "..dd........dd..", ".AA..........AA.", "AA............AA", "dd............dd", "dd............dd"]);
  } else if (kind === "fire") {
    stamp2x(g, 7, 2, [".....YYYYYY.....", "...YYYYYYYYYY...", "..YYYYYYYYYYYY..", ".YYYYYYYYYYYYYY.", ".YYyyyyyyyyyyYY."]);
  } else if (kind === "straw") {
    stamp2x(g, 5, 2, ["......bbbbbbbb......", ".....BbbbbbbbbB.....", ".....ddAAAAAAdd.....", ".BBbbbbbbbbbbbbbbBB."]);
  } else if (kind === "courier") {
    stamp2x(g, 8, 3, ["...dAAAAAAAAd...", "..dAAAAAAAAAAd..", ".dAAAAAAAAAAAAd.", ".dAAYYYYYYYYAAd.", "..ddAAAAAAAAAdd."]);
  } else if (kind === "wizard") {
    stamp2x(g, 7, 0, [".......A........", "......AAA.......", ".....AAAAA......", "....AAAAAAA.....", "...AAAAAAAAA....", "..ddYYYYYYYYYdd."]);
  } else if (kind === "headband") {
    fill(g, 20, 14, 24, 4, "A");
    fill(g, 30, 14, 4, 4, "d");
    stamp(g, 28, 18, [".AA.AA.", "AA...AA", "d.....d"]);
  } else if (kind === "pilot") {
    stamp2x(g, 9, 2, ["...dAAAAAAAd..", "..dAAAAAAAAAd.", ".ddAAAAAAAAAdd", "..ddddddddddd."]);
  } else if (kind === "hardhat") {
    stamp2x(g, 8, 2, ["....YYYYYY....", "..YYYYYYYYYY..", ".YYYYYYYYYYYY.", ".yyyyyyyyyyyy."]);
  } else if (kind === "bow") {
    stamp2x(g, 10, 2, ["dd......dd", "ddAAaaAAdd", "dd..aa..dd"]);
  }
}

// ============================================================================
// 3/4 Side-Profile (Right-Facing) Sculpted 64×64 Head Builder
// ============================================================================

function drawSideHead64(spec, includeHat = true) {
  if (spec.customKind === "astronaut") {
    const g = blank();
    fillRounded(g, 17, 8, 29, 26, "W", 3);
    fill(g, 17, 12, 8, 19, "w");
    fill(g, 23, 19, 4, 5, "G");
    fillRounded(g, 32, 12, 13, 16, "N", 2);
    fill(g, 36, 14, 6, 4, "C"); fill(g, 39, 14, 3, 2, "W");
    return g;
  }
  if (spec.customKind === "ninja") {
    const g = blank();
    fillRounded(g, 19, 10, 25, 24, "N", 3);
    fill(g, 19, 12, 6, 20, "O");
    fill(g, 34, 20, 9, 7, "S");
    stamp(g, 36, 22, ["EEWW", "EEEW", "EEEE", "EkEE"]);
    fill(g, 42, 25, 2, 3, "N");
    fill(g, 19, 16, 25, 4, "A");
    fill(g, 36, 16, 7, 4, "G"); fill(g, 38, 16, 4, 2, "W");
    stamp2x(g, 3, 8, ["aAAd...", "aAA....", "a..d..."]);
    return g;
  }

  const g = blank();
  const isF = spec.gender === "female";
  const hs = normalizeHairStyle(spec.hairStyle);
  const eyeStyle = spec.eyeStyle || (isF ? "sparkle" : "crisp");

  // 1. Back hair trailing cleanly behind ear/neck
  if (hs === "long") {
    fillRounded(g, 15, 16, 14, 24, "H", 2);
    fill(g, 15, 22, 6, 18, "k");
  } else if (hs === "wavy") {
    fillRounded(g, 14, 16, 15, 23, "H", 2);
    fill(g, 13, 24, 8, 13, "H");
    fill(g, 14, 34, 6, 7, "k");
  } else if (hs === "ponytail") {
    stamp2x(g, 5, 9, ["..HHH.", ".HHHHH", "HHkHH.", "Hkk...", ".kk..."]);
    fill(g, 19, 18, 3, 4, "A");
  } else if (hs === "twintails") {
    stamp2x(g, 6, 9, ["..HHH.", ".HHHHH", "HHkHH.", "Hkk...", ".kk..."]);
    fill(g, 20, 18, 3, 4, "A");
    stamp(g, 28, 28, ["HHH", "HHk", "kk."]);
  } else if (hs === "bob") {
    fillRounded(g, 16, 16, 13, 19, "H", 2);
    fill(g, 16, 24, 5, 10, "k");
  }

  // 2. Sculpted 3/4-Profile Chibi Face (rounded cheek & tiny cute nose at x=42..43)
  fillRounded(g, 21, 17, 22, 16, "S", 3);
  fill(g, 24, 32, 17, 2, "S");
  fill(g, 26, 33, 14, 1, "s");
  // Cute tiny chibi nose profile
  fill(g, 42, 25, 2, 3, "S");
  px(g, 43, 25, "."); px(g, 42, 27, "s"); px(g, 43, 27, "s");

  // 3. Profile Hair Crown + Back Skull + Ear
  if (hs === "spiky") {
    fillRounded(g, 18, 12, 24, 8, "H", 2);
    fill(g, 20, 10, 20, 3, "H");
    stamp(g, 18, 7, ["..HH....HHH...HH....", ".HHHH..HHHHH.HHHH...", "HHHHHHHHHHHHHHHHHH.."]);
  } else if (hs === "bun") {
    fillRounded(g, 21, 5, 11, 8, "H", 2);
    fill(g, 24, 6, 5, 2, "h");
    fill(g, 22, 11, 9, 2, "A");
    fillRounded(g, 18, 12, 24, 8, "H", 2);
    fill(g, 20, 10, 20, 3, "H");
  } else if (hs === "fluffy") {
    fillRounded(g, 16, 11, 27, 9, "H", 3);
    fillRounded(g, 19, 9, 22, 4, "H", 2);
  } else if (hs === "sidepart") {
    fillRounded(g, 18, 11, 24, 9, "H", 3);
    fill(g, 20, 10, 20, 2, "H");
  } else {
    fillRounded(g, 18, 12, 24, 8, "H", 3);
    fillRounded(g, 20, 10, 21, 4, "H", 2);
  }
  fill(g, 19, 18, 10, 13, "H");
  fill(g, 19, 20, 5, 11, "k");
  fill(g, 29, 19, 3, 6, "H");
  fill(g, 31, 13, 8, 2, "h");
  fill(g, 33, 18, 9, 2, "k");
  // Cute ear peeking out
  fill(g, 26, 24, 3, 5, "S");
  px(g, 26, 24, "s"); px(g, 27, 26, "s"); px(g, 27, 28, "s");

  // 4. Expressive 3/4 Profile Eye, Blush & Cute Mouth
  if (eyeStyle === "sparkle") {
    stamp(g, 36, 22, ["EEEE", "EEWW", "EEEW", "EWEE", "kEEk"]);
    fill(g, 33, 28, 4, 2, "P");
    stamp(g, 38, 29, ["...m", "mmm."]);
  } else if (eyeStyle === "crisp") {
    fill(g, 36, 20, 4, 1, "k");
    stamp(g, 36, 22, ["EEWW", "EEEW", "EEEE", "EkEE"]);
    fill(g, 34, 28, 3, 1, "P");
    stamp(g, 38, 29, ["mmm."]);
  } else if (eyeStyle === "glasses") {
    fill(g, 27, 23, 9, 1, "O");
    stamp(g, 35, 21, [".OOOOOO.", "OcEEWWcO", "OcEEEWcO", "OcEEEEcO", "OccEEccO", ".OOOOOO."]);
    fill(g, 34, 28, 3, 1, "P");
    stamp(g, 38, 29, ["mmm."]);
  } else if (eyeStyle === "goldglasses") {
    fill(g, 27, 23, 9, 1, "Y");
    stamp(g, 35, 21, [".YYYYYY.", "YcEEWWcY", "YcEEEWcY", "YcEEEEcY", "YccEEccY", ".YYYYYY."]);
    fill(g, 33, 28, 4, 2, "P");
    stamp(g, 38, 29, ["...m", "mmm."]);
  } else if (eyeStyle === "shades") {
    fill(g, 27, 23, 9, 1, "O");
    stamp(g, 35, 21, [".OOOOOOO", "OOOWgOOO", "OOWgOOOO", ".OOOOOO.", "..OOOO.."]);
    fill(g, 33, 28, 3, 2, "P");
    stamp(g, 38, 29, ["mmm."]);
  }

  if (spec.beardKind === "mustache") {
    stamp(g, 37, 27, [".HHHH.", "HHHHHH"]);
  } else if (spec.beardKind === "beard") {
    fill(g, 33, 29, 9, 5, "B");
    px(g, 41, 33, ".");
  }

  if (includeHat && spec.hatKind) drawHatByKind(g, spec.hatKind, "side");
  return g;
}

export function buildSideHeadParts(spec) {
  const normal = drawSideHead64(spec, true);
  const mod = (fn) => { const c = clone(normal); fn(c); return c; };
  const hasGlasses = spec.eyeStyle === "glasses" || spec.eyeStyle === "goldglasses";
  const eyeFill = hasGlasses ? "c" : "S";
  const eyeH = hasGlasses ? 4 : 5;
  const clearEye = (g) => fill(g, 36, 22, 4, eyeH, eyeFill);
  const clearMouth = (g) => {
    if (spec.customKind !== "ninja" && spec.customKind !== "astronaut") fill(g, 36, 28, 6, 4, "S");
  };
  const isMasked = spec.customKind === "ninja" || spec.customKind === "astronaut";

  const parts = {
    normal,
    calm: normal,
    blink: mod((g) => {
      if (spec.customKind === "astronaut") return;
      clearEye(g);
      fill(g, 36, 24, 4, 1, "k");
    }),
    happy: mod((g) => {
      if (spec.customKind === "astronaut") { fill(g, 36, 18, 6, 2, "W"); return; }
      clearEye(g); clearMouth(g);
      stamp(g, 36, 23, [".EE.", "E..E"]);
      if (!isMasked) stamp(g, 37, 28, ["mmmm.", "mWWm.", ".mmm."]);
    }),
    smug: mod((g) => {
      if (spec.customKind === "astronaut") return;
      clearEye(g); clearMouth(g);
      fill(g, 36, 23, 4, 1, "k"); stamp(g, 36, 24, ["EEW", "EEE"]);
      if (!isMasked) stamp(g, 37, 29, ["..mm", "mm.."]);
    }),
    deadpan: mod((g) => {
      if (spec.customKind === "astronaut") return;
      clearEye(g); clearMouth(g);
      fill(g, 36, 24, 4, 2, "E");
      if (!isMasked) fill(g, 37, 30, 4, 1, "m");
    }),
    shock: mod((g) => {
      if (spec.customKind === "astronaut") return;
      clearEye(g); clearMouth(g);
      stamp(g, 36, 22, ["WWWW", "WEEW", "WEEW", "WWWW"]);
      if (!isMasked) stamp(g, 38, 28, [".OOO", "ORRO", "ORRO", ".OOO"]);
    }),
    starry: mod((g) => {
      if (spec.customKind === "astronaut") { stamp(g, 36, 16, [".Y.", "YWY", ".Y."]); return; }
      clearEye(g); clearMouth(g);
      stamp(g, 36, 22, [".YY.", "YWWY", "YYYY", ".YY."]);
      if (!isMasked) stamp(g, 37, 28, ["mmmm.", "mWWm.", ".mmm."]);
    }),
    sweat: mod((g) => {
      if (spec.customKind === "astronaut") return;
      clearEye(g); clearMouth(g);
      stamp(g, 36, 23, [".EE", "EWW", "EEE"]);
      stamp(g, 30, 18, [".C.", "CWC", "CCC"]);
      if (!isMasked) stamp(g, 38, 29, ["m.mm"]);
    }),
    dizzy: mod((g) => {
      if (spec.customKind === "astronaut") return;
      clearEye(g); clearMouth(g);
      stamp(g, 36, 22, ["E..E", ".EE.", ".EE.", "E..E"]);
      if (!isMasked) stamp(g, 38, 29, ["m.mm"]);
    }),
    sleepy: mod((g) => {
      if (spec.customKind === "astronaut") return;
      clearEye(g); clearMouth(g);
      fill(g, 36, 24, 4, 1, "k"); fill(g, 37, 25, 2, 1, "E");
      if (!isMasked) stamp(g, 38, 29, [".mm", "mRm", ".mm"]);
    }),
    angry: mod((g) => {
      if (spec.customKind === "astronaut") return;
      clearMouth(g);
      stamp(g, 36, 20, ["kk..", "..kk"]);
      if (!isMasked) stamp(g, 37, 28, [".RRRR", "RWWWR", "RRRRR", "..RRR"]);
    }),
    cry: mod((g) => {
      if (spec.customKind === "astronaut") return;
      clearEye(g); clearMouth(g);
      stamp(g, 36, 22, ["CCCC", "CWEC", "CWEC", "CCCC"]);
      fill(g, 37, 26, 2, 6, "C");
      if (!isMasked) stamp(g, 38, 29, [".mm", "m.."]);
    }),
    bliss: mod((g) => {
      if (spec.customKind === "astronaut") { fill(g, 36, 18, 6, 2, "W"); return; }
      clearEye(g); clearMouth(g);
      stamp(g, 36, 24, [".EE.", "E..E"]);
      fill(g, 32, 27, 5, 2, "P");
      if (!isMasked) stamp(g, 38, 29, ["m.m", ".m."]);
    }),
    wink: mod((g) => {
      if (spec.customKind === "astronaut") { fill(g, 36, 18, 6, 2, "W"); return; }
      clearEye(g); clearMouth(g);
      stamp(g, 36, 23, ["EE..", "..EE", "EE.."]);
      if (!isMasked) stamp(g, 38, 29, ["...m", "mmm."]);
    }),
    heart: mod((g) => {
      if (spec.customKind === "astronaut") { stamp(g, 36, 16, ["M.M", "MMM", ".M."]); return; }
      clearEye(g); clearMouth(g);
      stamp(g, 36, 22, ["M..M", "MMMM", ".MM."]);
      fill(g, 33, 28, 4, 2, "P");
      if (!isMasked) stamp(g, 37, 28, ["mmmm.", "mWWm.", ".mmm."]);
    }),
    shout: mod((g) => {
      if (!isMasked) stamp(g, 37, 28, [".RRRR", "RWWWR", "RRRRR", "..RRR"]);
    }),
    flash: mod((g) => {
      fill(g, 33, 22, 13, 3, "W");
      fill(g, 35, 25, 11, 1, "c");
    }),
    glow: mod((g) => { fill(g, 36, 22, 4, 4, "Y"); px(g, 38, 23, "W"); }),
    glowF: mod((g) => {
      fill(g, 36, 22, 4, 4, "F"); px(g, 38, 23, "Y");
      if (!isMasked) stamp(g, 37, 28, [".RRRR", "RWWWR", ".RRRR"]);
    }),
    glowC: mod((g) => { fill(g, 36, 22, 4, 4, "C"); px(g, 38, 23, "W"); }),
    glowV: mod((g) => { fill(g, 36, 22, 4, 4, "V"); px(g, 38, 23, "W"); }),
    glowM: mod((g) => { fill(g, 36, 22, 4, 4, "M"); px(g, 38, 23, "W"); }),
    glowR: mod((g) => { fill(g, 36, 22, 4, 4, "R"); px(g, 38, 23, "Y"); }),
  };

  if (spec.hatFn || spec.hatKind) {
    parts.hatless = drawSideHead64(spec, false);
    parts.hatlessShock = (() => {
      const c = clone(parts.hatless);
      clearEye(c);
      stamp(c, 36, 22, ["WWWW", "WEEW", "WEEW", "WWWW"]);
      stamp(c, 38, 28, [".OOO", "ORRO", "ORRO", ".OOO"]);
      return c;
    })();
  }

  // Role-specific extraHead side variants
  if (spec.id === "artist" || spec.extraHeadKinds?.includes("paint")) {
    parts.paint = mod((g) => {
      clearEye(g); stamp(g, 36, 22, ["E..E", ".EE.", ".EE.", "E..E"]);
      stamp2x(g, 15, 11, ["M.Y.", "..C.", "R..M"], false);
    });
  }
  if (spec.extraHeadKinds?.includes("scientist")) {
    parts.goggleFlash = mod((g) => { fill(g, 37, 12, 5, 5, "W"); fill(g, 42, 13, 3, 2, "W"); });
    const afro = mod((g) => {
      stamp2x(g, 7, 1, [
        "...OOOOOOOOOOO...",
        ".OOkOOOkOOOkOOOO.",
        "OOOOOkOOOOOkOOOOO",
        ".OOkOOOOOOOOOkOO.",
        "..OOOOOOOOOOOOO..",
      ]);
      clearEye(g); stamp(g, 36, 22, ["WWWW", "WEEW", "WEEW", "WWWW"]);
      stamp(g, 38, 28, [".OOO", "ORRO", "ORRO", ".OOO"]);
    });
    const afroDizzy = clone(afro);
    clearEye(afroDizzy); stamp(afroDizzy, 36, 22, ["E..E", ".EE.", ".EE.", "E..E"]);
    parts.afro = afro;
    parts.afroDizzy = afroDizzy;
  }
  if (spec.customKind === "astronaut") {
    parts.sweep1 = mod((g) => { fill(g, 35, 14, 5, 3, "W"); fill(g, 34, 17, 5, 2, "C"); });
    parts.sweep2 = mod((g) => { fill(g, 38, 17, 5, 3, "W"); fill(g, 37, 20, 5, 2, "C"); });
    parts.visorHappy = mod((g) => { stamp(g, 36, 17, [".WW.", "W..W"]); });
  }
  if (spec.extraHeadKinds?.includes("disguise")) {
    parts.disguise = mod((g) => {
      fill(g, 27, 23, 9, 1, "O");
      stamp(g, 35, 21, [".OOOOOO", "OOWOOOO", ".OOOOO."]);
      stamp(g, 36, 27, [".KKKKKK", "KKkkkKK", ".KKKKK."]);
    });
  }
  if (spec.extraHeadKinds?.includes("oil")) {
    parts.oil = mod((g) => {
      fill(g, 32, 20, 10, 12, "O");
      stamp(g, 36, 22, ["WWWW", "WEEW", "WEEW", "WWWW"]);
    });
  }
  if (spec.extraHeadKinds?.includes("baker")) {
    parts.cream = mod((g) => { fill(g, 37, 26, 6, 3, "W"); });
    parts.sugar = mod((g) => {
      stamp2x(g, 9, 2, ["..WWWWWWWW..", ".WWWWWWWWWW.", "WWwWWWWWWwWW", ".WWWWWWWWWW."]);
      clearEye(g); stamp(g, 36, 22, ["WWWW", "WEEW", "WEEW", "WWWW"]);
    });
  }
  if (spec.customKind === "ninja") {
    parts.scarfUp = mod((g) => {
      stamp2x(g, 3, 7, ["aAAd...", "aA.....", "_______", "_______"]);
    });
    parts.glowRed = mod((g) => { fill(g, 36, 22, 4, 4, "R"); px(g, 38, 23, "Y"); });
  }
  return parts;
}

// ============================================================================
// Rear-View (Back) Sculpted 64×64 Head Builder
// ============================================================================

function drawBackHead64(spec, includeHat = true) {
  if (spec.customKind === "astronaut") {
    const g = blank();
    fillRounded(g, 16, 8, 32, 26, "W", 3);
    fill(g, 16, 24, 32, 8, "w");
    fill(g, 31, 10, 2, 22, "w");
    fill(g, 26, 27, 12, 4, "G"); fill(g, 29, 28, 6, 2, "A");
    return g;
  }
  if (spec.customKind === "ninja") {
    const g = blank();
    fillRounded(g, 18, 10, 28, 24, "N", 3);
    fill(g, 18, 22, 28, 11, "O");
    fill(g, 18, 16, 28, 4, "A");
    fill(g, 29, 15, 6, 6, "d"); fill(g, 30, 16, 4, 4, "A");
    stamp(g, 25, 21, ["...AA..AA...", "..AAd..dAA..", ".AAd....dAA.", "AAd......dAA", "dd........dd"]);
    return g;
  }

  const g = blank();
  const hs = normalizeHairStyle(spec.hairStyle);

  fill(g, 26, 29, 12, 5, "s");
  fill(g, 17, 24, 2, 5, "S"); px(g, 17, 24, "."); px(g, 17, 28, "."); px(g, 18, 27, "s");
  fill(g, 45, 24, 2, 5, "S"); px(g, 46, 24, "."); px(g, 46, 28, "."); px(g, 45, 27, "s");

  if (hs === "spiky") {
    fillRounded(g, 18, 12, 28, 20, "H", 3);
    stamp(g, 19, 7, ["...HH.....HHH....HH...", "..HHHH...HHHHH..HHHH..", ".HHHHHHHHHHHHHHHHHHHH."]);
    fill(g, 18, 25, 28, 7, "k");
    fill(g, 22, 13, 20, 2, "h");
  } else if (hs === "bun") {
    fillRounded(g, 26, 5, 12, 8, "H", 2);
    fill(g, 28, 6, 6, 2, "h");
    fill(g, 27, 11, 10, 2, "A");
    fillRounded(g, 18, 12, 28, 20, "H", 3);
    fill(g, 18, 25, 28, 7, "k");
    fill(g, 23, 15, 18, 2, "h");
  } else if (hs === "fluffy") {
    fillRounded(g, 16, 11, 32, 21, "H", 3);
    fillRounded(g, 19, 9, 26, 4, "H", 2);
    fill(g, 16, 25, 32, 7, "k");
    fill(g, 21, 13, 22, 2, "h");
  } else if (hs === "long") {
    fillRounded(g, 16, 12, 32, 28, "H", 3);
    fill(g, 15, 20, 34, 18, "H");
    fill(g, 15, 32, 34, 8, "k");
    fill(g, 23, 22, 2, 17, "k"); fill(g, 31, 20, 2, 19, "k"); fill(g, 39, 22, 2, 17, "k");
    fill(g, 22, 13, 20, 2, "h");
  } else if (hs === "wavy") {
    fillRounded(g, 15, 12, 34, 27, "H", 3);
    fill(g, 13, 22, 38, 15, "H");
    fill(g, 14, 33, 36, 7, "k");
    fill(g, 22, 22, 2, 16, "k"); fill(g, 31, 21, 2, 18, "k"); fill(g, 40, 22, 2, 16, "k");
    fill(g, 22, 13, 20, 2, "h");
  } else if (hs === "bob") {
    fillRounded(g, 16, 12, 32, 23, "H", 3);
    fill(g, 15, 20, 34, 13, "H");
    fill(g, 16, 29, 32, 5, "k");
    fill(g, 23, 13, 18, 2, "h");
  } else if (hs === "ponytail") {
    fillRounded(g, 18, 12, 28, 19, "H", 3);
    fill(g, 18, 25, 28, 6, "k");
    fill(g, 23, 13, 18, 2, "h");
    fill(g, 28, 19, 8, 3, "A");
    fillRounded(g, 27, 22, 10, 14, "H", 2);
    fill(g, 28, 31, 8, 6, "k");
    fill(g, 29, 23, 3, 5, "h");
  } else if (hs === "twintails") {
    fillRounded(g, 18, 12, 28, 19, "H", 3);
    fill(g, 18, 25, 28, 6, "k");
    fill(g, 23, 13, 18, 2, "h");
    fill(g, 14, 18, 4, 3, "A"); fill(g, 46, 18, 4, 3, "A");
    fillRounded(g, 10, 21, 8, 14, "H", 2); fillRounded(g, 46, 21, 8, 14, "H", 2);
    fill(g, 11, 30, 6, 5, "k"); fill(g, 47, 30, 6, 5, "k");
  } else {
    fillRounded(g, 18, 12, 28, 20, "H", 3);
    fill(g, 18, 25, 28, 6, "k");
    fill(g, 23, 13, 18, 2, "h");
  }

  if (includeHat && spec.hatKind) drawHatByKind(g, spec.hatKind, "back");
  return g;
}

export function buildBackHeadParts(spec) {
  const normal = drawBackHead64(spec, true);
  const mod = (fn) => { const c = clone(normal); fn(c); return c; };
  const parts = {
    normal,
    calm: normal,
    blink: clone(normal),
    happy: mod((g) => { px(g, 22, 10, "Y"); px(g, 41, 10, "Y"); }),
    smug: clone(normal),
    deadpan: clone(normal),
    shock: mod((g) => { fill(g, 44, 16, 2, 4, "C"); }),
    starry: mod((g) => { fill(g, 22, 11, 20, 2, "Y"); }),
    sweat: mod((g) => { stamp(g, 44, 16, [".C.", "CWC", "CCC"]); }),
    dizzy: mod((g) => { fill(g, 26, 8, 12, 2, "Y"); }),
    sleepy: clone(normal),
    angry: mod((g) => { fill(g, 20, 10, 24, 1, "R"); }),
    cry: mod((g) => { fill(g, 18, 22, 2, 4, "C"); fill(g, 44, 22, 2, 4, "C"); }),
    bliss: mod((g) => { px(g, 22, 10, "P"); px(g, 41, 10, "P"); }),
    wink: clone(normal),
    heart: mod((g) => { px(g, 22, 10, "M"); px(g, 41, 10, "M"); }),
    shout: mod((g) => { fill(g, 20, 10, 24, 1, "W"); }),
    flash: mod((g) => { fill(g, 18, 14, 28, 2, "W"); }),
    glow: mod((g) => { fill(g, 22, 11, 20, 2, "Y"); }),
    glowF: mod((g) => { fill(g, 22, 11, 20, 2, "F"); }),
    glowC: mod((g) => { fill(g, 22, 11, 20, 2, "C"); }),
    glowV: mod((g) => { fill(g, 22, 11, 20, 2, "V"); }),
    glowM: mod((g) => { fill(g, 22, 11, 20, 2, "M"); }),
    glowR: mod((g) => { fill(g, 22, 11, 20, 2, "R"); }),
  };
  if (spec.hatFn || spec.hatKind) {
    parts.hatless = drawBackHead64(spec, false);
    parts.hatlessShock = clone(parts.hatless);
  }
  if (spec.extraHeadKinds?.includes("paint")) parts.paint = clone(normal);
  if (spec.extraHeadKinds?.includes("scientist")) {
    parts.goggleFlash = clone(normal);
    parts.afro = mod((g) => {
      stamp2x(g, 6, 1, [
        "....OOOOOOOOOOOO....", "..OOkOOOkOOOkOOOOO..", ".OOOOOkOOOOOkOOOOOO.",
        ".OOkOOOOOOOOOOOkOOO.", ".OOOOOOOOOOOOOOOOOO.", "..OOOOOOOOOOOOOOOO..",
      ]);
    });
    parts.afroDizzy = clone(parts.afro);
  }
  if (spec.customKind === "astronaut") {
    parts.sweep1 = clone(normal);
    parts.sweep2 = clone(normal);
    parts.visorHappy = clone(normal);
  }
  if (spec.extraHeadKinds?.includes("disguise")) parts.disguise = clone(normal);
  if (spec.extraHeadKinds?.includes("oil")) parts.oil = clone(normal);
  if (spec.extraHeadKinds?.includes("baker")) {
    parts.cream = clone(normal);
    parts.sugar = mod((g) => {
      stamp2x(g, 8, 2, ["..WWWWWWWWWW..", ".WWWWWWWWWWWW.", ".WWWWWWWWWWWW.", "WWwWWWWWWWWwWW", ".WWWWWWWWWWWW."]);
    });
  }
  if (spec.customKind === "ninja") {
    parts.scarfUp = mod((g) => {
      fill(g, 25, 21, 14, 6, "O");
      stamp(g, 22, 16, ["AA..........AA", ".AA........AA.", "..AAd....dAA.."]);
    });
    parts.glowRed = mod((g) => { fill(g, 22, 11, 20, 2, "R"); });
  }
  return parts;
}

// ============================================================================
// Side-Profile & Back-View Sculpted 64×64 Torso Builders (Aligned to y=35..49)
// ============================================================================

function addLeanVariants(g) {
  const makeLean = (dir, mag) => {
    const out = blank();
    for (let y = 33; y <= 51; y++) {
      const shift = y <= 41 ? dir * mag : y <= 45 ? dir * Math.trunc(mag / 2) : 0;
      for (let x = 0; x < PIXEL_GRID_SIZE; x++) {
        if (g[y][x] !== ".") px(out, x + shift, y, g[y][x]);
      }
    }
    return out;
  };
  return { normal: g, leanL1: makeLean(-1, 1), leanL: makeLean(-1, 2), leanR1: makeLean(1, 1), leanR: makeLean(1, 2) };
}

export function buildSideTorsoParts(coat = "hoodie", detail = null) {
  const g = blank();
  fill(g, 28, 33, 7, 3, "s");

  if (coat === "hoodie") {
    fillRounded(g, 23, 35, 18, 15, "A", 2);
    fill(g, 23, 37, 5, 12, "d"); fill(g, 36, 36, 4, 6, "a"); fill(g, 24, 48, 16, 2, "d");
    fillRounded(g, 19, 34, 6, 5, "d", 1); fill(g, 20, 35, 4, 3, "A");
    fill(g, 38, 37, 2, 5, "W");
    fill(g, 33, 44, 7, 4, "d");
  } else if (coat === "labcoat") {
    fillRounded(g, 23, 35, 18, 15, "W", 2);
    fill(g, 23, 37, 6, 12, "w"); fill(g, 37, 36, 4, 13, "A"); fill(g, 38, 36, 2, 5, "a");
    fill(g, 30, 43, 5, 2, "w");
  } else if (coat === "chef") {
    fillRounded(g, 23, 35, 18, 15, "W", 2);
    fill(g, 23, 37, 6, 12, "w"); fill(g, 24, 48, 16, 2, "w");
    fill(g, 26, 34, 14, 3, "A"); fill(g, 36, 34, 4, 2, "a");
    fill(g, 37, 40, 2, 2, "g"); fill(g, 37, 44, 2, 2, "g");
  } else if (coat === "apron") {
    fillRounded(g, 23, 35, 18, 15, "W", 2);
    fill(g, 23, 37, 6, 12, "w");
    fill(g, 31, 36, 10, 14, "A"); fill(g, 36, 36, 4, 5, "a");
    fill(g, 20, 42, 4, 4, "A"); fill(g, 20, 43, 2, 2, "d");
  } else if (coat === "cafe") {
    fillRounded(g, 23, 35, 18, 15, "W", 2);
    fill(g, 23, 37, 5, 12, "w");
    fill(g, 30, 38, 11, 12, "B"); fill(g, 30, 38, 4, 12, "K");
    fill(g, 35, 42, 5, 4, "A");
    fill(g, 20, 42, 4, 4, "B");
  } else if (coat === "trench") {
    fillRounded(g, 23, 35, 18, 15, "b", 2);
    fill(g, 23, 37, 6, 12, "B");
    fill(g, 25, 34, 15, 3, "b");
    fill(g, 37, 36, 4, 7, "W"); fill(g, 39, 36, 2, 7, "A");
    fill(g, 23, 44, 18, 2, "B"); fill(g, 38, 44, 3, 2, "Y");
  } else if (coat === "fire") {
    fillRounded(g, 23, 35, 18, 15, "A", 2);
    fill(g, 23, 37, 5, 12, "d");
    fillRounded(g, 18, 36, 5, 11, "G", 1); fill(g, 19, 37, 3, 9, "g");
    fill(g, 23, 40, 18, 2, "Y"); fill(g, 23, 46, 18, 2, "Y");
  } else if (coat === "vest") {
    fillRounded(g, 23, 35, 18, 15, "W", 2);
    fillRounded(g, 25, 35, 16, 15, "A", 1);
    fill(g, 25, 37, 5, 12, "d"); fill(g, 36, 36, 4, 5, "a");
  } else if (coat === "overalls") {
    fillRounded(g, 23, 35, 18, 15, "W", 2);
    fill(g, 23, 40, 18, 10, "A"); fill(g, 23, 40, 5, 10, "d");
    fill(g, 30, 36, 4, 5, "A"); fill(g, 31, 40, 2, 2, "Y");
  } else if (coat === "robe") {
    fillRounded(g, 20, 35, 21, 17, "A", 2);
    fill(g, 20, 37, 7, 14, "d"); fill(g, 36, 36, 5, 7, "a");
    fill(g, 38, 40, 3, 2, "Y"); fill(g, 38, 44, 3, 2, "Y"); fill(g, 38, 48, 3, 2, "Y");
  } else if (coat === "jersey") {
    fillRounded(g, 23, 35, 18, 15, "A", 2);
    fill(g, 23, 37, 5, 12, "d"); fill(g, 35, 36, 5, 5, "a");
    fill(g, 30, 35, 3, 15, "W");
  } else if (coat === "pilot") {
    fillRounded(g, 23, 35, 18, 15, "A", 2);
    fill(g, 23, 37, 5, 12, "d");
    fill(g, 29, 35, 6, 2, "Y");
    fill(g, 37, 36, 4, 8, "W"); fill(g, 39, 36, 2, 8, "O");
  } else if (coat === "ninja") {
    fillRounded(g, 23, 35, 18, 15, "N", 2);
    fill(g, 23, 37, 6, 12, "O");
    stamp(g, 17, 33, ["OO..", ".GO.", "..OO", "...G"]);
    fill(g, 23, 46, 18, 2, "A");
  } else if (coat === "spacesuit") {
    fillRounded(g, 14, 35, 9, 14, "w", 1); fill(g, 15, 36, 6, 11, "W"); fill(g, 14, 46, 8, 3, "g");
    fillRounded(g, 22, 34, 19, 17, "W", 2); fill(g, 22, 38, 5, 13, "w");
    fill(g, 24, 34, 16, 4, "A");
    fill(g, 36, 40, 5, 6, "g"); fill(g, 38, 41, 2, 2, "R"); fill(g, 38, 44, 2, 2, "C");
    fill(g, 22, 47, 19, 4, "A");
  } else {
    fillRounded(g, 23, 35, 18, 15, "A", 2);
    fill(g, 23, 37, 5, 12, "d"); fill(g, 37, 36, 4, 13, "W");
  }
  if (detail === "stethoscope") {
    fill(g, 27, 35, 11, 2, "g");
    fill(g, 36, 37, 2, 6, "g");
    fill(g, 35, 43, 4, 3, "G");
  }
  return addLeanVariants(g);
}

export function buildBackTorsoParts(coat = "hoodie", detail = null) {
  const g = blank();
  fill(g, 28, 33, 8, 3, "s");

  if (coat === "hoodie") {
    fillRounded(g, 21, 35, 22, 15, "A", 2); fill(g, 21, 44, 22, 6, "d");
    fillRounded(g, 23, 34, 18, 7, "d", 1); fill(g, 25, 35, 14, 5, "A"); fill(g, 27, 35, 10, 2, "a");
  } else if (coat === "labcoat") {
    fillRounded(g, 21, 35, 22, 15, "W", 2); fill(g, 21, 44, 22, 6, "w");
    fill(g, 23, 43, 18, 2, "w"); fill(g, 31, 44, 2, 6, "G");
  } else if (coat === "chef") {
    fillRounded(g, 21, 35, 22, 15, "W", 2); fill(g, 21, 45, 22, 5, "w");
    fill(g, 25, 34, 14, 3, "A"); fill(g, 30, 36, 4, 3, "d");
  } else if (coat === "apron") {
    fillRounded(g, 21, 35, 22, 15, "W", 2); fill(g, 21, 45, 22, 5, "w");
    stamp(g, 24, 36, ["AA............AA", ".AA..........AA.", "..AA........AA..", "...AA......AA...", "....AAAAAAAA....", "...AAAdAAdAAA...", "..AAA..AA..AAA.."]);
  } else if (coat === "cafe") {
    fillRounded(g, 21, 35, 22, 15, "W", 2); fill(g, 21, 45, 22, 5, "w");
    stamp(g, 24, 36, ["BB............BB", ".BB..........BB.", "..BB........BB..", "...BBBBBBBBBB...", "..BBBKBBBBKBBB..", "..BBB..BB..BBB.."]);
  } else if (coat === "trench") {
    fillRounded(g, 21, 35, 22, 15, "b", 2); fill(g, 21, 44, 22, 6, "B");
    fill(g, 23, 36, 18, 5, "B"); fill(g, 24, 36, 16, 4, "b");
    fill(g, 21, 44, 22, 2, "B"); fill(g, 31, 46, 2, 4, "K");
  } else if (coat === "fire") {
    fillRounded(g, 21, 35, 22, 15, "A", 2); fill(g, 21, 40, 22, 2, "Y"); fill(g, 21, 46, 22, 2, "Y");
    fillRounded(g, 26, 36, 12, 12, "G", 1); fill(g, 28, 37, 8, 10, "g"); fill(g, 30, 38, 4, 2, "Y");
  } else if (coat === "vest") {
    fillRounded(g, 21, 35, 22, 15, "W", 2); fillRounded(g, 23, 35, 18, 15, "A", 1); fill(g, 23, 45, 18, 5, "d");
    fill(g, 31, 37, 2, 12, "d");
  } else if (coat === "overalls") {
    fillRounded(g, 21, 35, 22, 15, "W", 2); fill(g, 23, 42, 18, 8, "A"); fill(g, 23, 46, 18, 4, "d");
    stamp(g, 24, 36, ["AAA..........AAA", ".AAA........AAA.", "..AAA......AAA..", "...AAAA..AAAA...", "....AAAAAAAA....", ".....AAAAAA....."]);
  } else if (coat === "robe") {
    fillRounded(g, 19, 35, 26, 17, "A", 2); fill(g, 19, 44, 26, 8, "d");
    fill(g, 21, 49, 22, 2, "Y");
  } else if (coat === "jersey") {
    fillRounded(g, 21, 35, 22, 15, "A", 2); fill(g, 21, 46, 22, 4, "d");
    fill(g, 27, 35, 10, 2, "W");
    stamp(g, 28, 39, ["WWWWWWWW", "WWWWWWWW", ".....WW.", "....WW..", "...WW...", "...WW...", "...WW..."]);
  } else if (coat === "pilot") {
    fillRounded(g, 21, 35, 22, 15, "A", 2); fill(g, 21, 45, 22, 5, "d");
    fill(g, 22, 35, 5, 2, "Y"); fill(g, 37, 35, 5, 2, "Y");
    fill(g, 31, 38, 2, 11, "d");
  } else if (coat === "ninja") {
    fillRounded(g, 21, 35, 22, 15, "N", 2); fill(g, 21, 43, 22, 7, "O");
    fill(g, 21, 46, 22, 2, "A");
    stamp(g, 22, 34, ["..GG................", "...GG...............", "....OOO.............", "......OOO...........", "........OOO.........", "..........OOO.......", "............OOO.....", "..............OOO...", "................OO.."]);
  } else if (coat === "spacesuit") {
    fillRounded(g, 19, 34, 26, 17, "W", 2); fill(g, 19, 47, 26, 4, "A");
    fillRounded(g, 21, 35, 22, 13, "w", 1); fill(g, 23, 36, 18, 10, "W");
    fill(g, 25, 38, 14, 3, "A");
    fill(g, 24, 47, 5, 3, "g"); fill(g, 35, 47, 5, 3, "g");
    fill(g, 26, 43, 2, 2, "R"); fill(g, 36, 43, 2, 2, "C");
  } else {
    fillRounded(g, 21, 35, 22, 15, "A", 2); fill(g, 21, 45, 22, 5, "d");
    fill(g, 31, 37, 2, 12, "d");
  }
  if (detail === "stethoscope") {
    fill(g, 24, 35, 16, 2, "g");
    fill(g, 26, 36, 12, 2, "G");
  }
  return addLeanVariants(g);
}

// ============================================================================
// Side-Profile & Back-View Rounded-Mitten Arm Builders
// ============================================================================

export function buildSideArmParts({ sleeveL = "A", sleeveR = "d", hand = "S", cuff = null } = {}) {
  const drawLimb = (g, segs, s, h) => {
    for (const [x, y, w, hh, col] of segs) {
      const resolved = col === "s" ? s : col === "h" ? h : col;
      if (col === "h" && w >= 4 && hh >= 4) fillRounded(g, x, y, w, hh, resolved, 1);
      else fill(g, x, y, w, hh, resolved);
    }
  };
  const farHand = hand === "S" ? "s" : "w";
  const mkFar = (segs) => { const g = blank(); drawLimb(g, segs, sleeveR, farHand); return g; };
  const mkNear = (segs) => { const g = blank(); drawLimb(g, segs, sleeveL, hand); return g; };
  const cNear = cuff ? [[29, 42, 5, 2, cuff]] : [];

  const armL = {
    back: mkFar([[23, 37, 5, 4, "s"], [19, 40, 5, 4, "s"], [16, 43, 4, 4, "h"]]),
    down: mkFar([[36, 36, 4, 8, "s"], [36, 44, 4, 4, "h"]]),
    lowOut: mkFar([[36, 36, 5, 4, "s"], [39, 39, 5, 4, "s"], [43, 42, 4, 4, "h"]]),
    mid: mkFar([[36, 36, 9, 4, "s"], [45, 36, 4, 4, "h"]]),
    highOut: mkFar([[36, 34, 5, 4, "s"], [40, 30, 5, 5, "s"], [44, 27, 4, 4, "h"]]),
    up: mkFar([[35, 33, 5, 5, "s"], [37, 27, 4, 6, "s"], [38, 23, 4, 4, "h"]]),
    forwardLow: mkFar([[36, 36, 5, 4, "s"], [40, 39, 5, 4, "s"], [44, 41, 4, 4, "h"]]),
    forward: mkFar([[36, 36, 5, 5, "s"], [40, 38, 6, 4, "s"], [45, 38, 4, 4, "h"]]),
    forwardHigh: mkFar([[36, 35, 5, 4, "s"], [40, 33, 6, 4, "s"], [45, 31, 4, 4, "h"]]),
    flex: mkFar([[36, 36, 6, 4, "s"], [40, 31, 4, 6, "s"], [39, 27, 4, 4, "h"]]),
  };

  const armR = {
    back: mkNear([[26, 36, 5, 4, "s"], [21, 39, 5, 4, "s"], [17, 42, 4, 4, "h"]]),
    down: mkNear([[29, 36, 5, 8, "s"], ...cNear, [29, 44, 5, 4, "h"]]),
    lowOut: mkNear([[30, 36, 5, 4, "s"], [33, 40, 5, 4, "s"], [37, 43, 4, 4, "h"]]),
    mid: mkNear([[30, 36, 12, 4, "s"], [42, 36, 4, 4, "h"]]),
    highOut: mkNear([[30, 34, 6, 4, "s"], [35, 30, 6, 5, "s"], [41, 27, 4, 4, "h"]]),
    up: mkNear([[29, 32, 5, 6, "s"], [30, 26, 5, 6, "s"], [31, 22, 5, 4, "h"]]),
    forwardLow: mkNear([[30, 36, 5, 5, "s"], [34, 40, 6, 4, "s"], [40, 41, 4, 4, "h"]]),
    forward: mkNear([[30, 36, 5, 6, "s"], [34, 39, 8, 4, "s"], [42, 39, 4, 4, "h"]]),
    forwardHigh: mkNear([[30, 35, 5, 5, "s"], [34, 33, 7, 4, "s"], [41, 31, 4, 4, "h"]]),
    flex: mkNear([[30, 36, 7, 4, "s"], [35, 31, 4, 6, "s"], [34, 27, 4, 4, "h"]]),
    salute: mkNear([[30, 36, 6, 4, "s"], [35, 30, 5, 7, "s"], [37, 23, 5, 5, "h"]]),
  };

  return { armL, armR };
}

export function buildBackArmParts({ sleeveL = "A", sleeveR = "d", hand = "S", cuff = null } = {}) {
  const drawLimb = (g, segs, s, h) => {
    for (const [x, y, w, hh, col] of segs) {
      const resolved = col === "s" ? s : col === "h" ? h : col;
      if (col === "h" && w >= 4 && hh >= 4) fillRounded(g, x, y, w, hh, resolved, 1);
      else fill(g, x, y, w, hh, resolved);
    }
  };
  const backHand = hand === "S" ? "s" : "w";
  const mkL = (segs) => { const g = blank(); drawLimb(g, segs, sleeveR, backHand); return g; };
  const mkR = (segs) => { const g = blank(); drawLimb(g, segs, sleeveL, backHand); return g; };
  const cL = cuff ? [[17, 42, 4, 2, cuff]] : [];
  const cR = cuff ? [[43, 42, 4, 2, cuff]] : [];

  const armL = {
    back: mkL([[16, 36, 5, 4, "s"], [14, 40, 4, 5, "s"], [12, 44, 4, 4, "h"]]),
    down: mkL([[17, 36, 4, 8, "s"], ...cL, [17, 44, 4, 4, "h"]]),
    lowOut: mkL([[16, 36, 5, 4, "s"], [13, 39, 5, 4, "s"], [11, 42, 4, 4, "h"]]),
    mid: mkL([[13, 36, 8, 4, "s"], [9, 36, 4, 4, "h"]]),
    highOut: mkL([[16, 34, 5, 4, "s"], [13, 30, 4, 5, "s"], [10, 27, 4, 4, "h"]]),
    up: mkL([[15, 34, 6, 4, "s"], [13, 28, 4, 6, "s"], [13, 24, 4, 4, "h"]]),
    forwardLow: mkL([[17, 36, 4, 6, "s"], [18, 42, 4, 4, "h"]]),
    forward: mkL([[17, 36, 4, 5, "s"], [17, 41, 4, 4, "h"]]),
    forwardHigh: mkL([[16, 35, 5, 5, "s"], [16, 31, 4, 4, "h"]]),
    flex: mkL([[15, 36, 6, 4, "s"], [11, 32, 4, 6, "s"], [11, 28, 4, 4, "h"]]),
  };
  const armR = {
    back: mkR([[43, 36, 5, 4, "s"], [46, 40, 4, 5, "s"], [48, 44, 4, 4, "h"]]),
    down: mkR([[43, 36, 4, 8, "s"], ...cR, [43, 44, 4, 4, "h"]]),
    lowOut: mkR([[43, 36, 5, 4, "s"], [46, 39, 5, 4, "s"], [49, 42, 4, 4, "h"]]),
    mid: mkR([[43, 36, 8, 4, "s"], [51, 36, 4, 4, "h"]]),
    highOut: mkR([[43, 34, 5, 4, "s"], [47, 30, 4, 5, "s"], [50, 27, 4, 4, "h"]]),
    up: mkR([[43, 34, 6, 4, "s"], [47, 28, 4, 6, "s"], [47, 24, 4, 4, "h"]]),
    forwardLow: mkR([[43, 36, 4, 6, "s"], [42, 42, 4, 4, "h"]]),
    forward: mkR([[43, 36, 4, 5, "s"], [43, 41, 4, 4, "h"]]),
    forwardHigh: mkR([[43, 35, 5, 5, "s"], [44, 31, 4, 4, "h"]]),
    flex: mkR([[43, 36, 6, 4, "s"], [49, 32, 4, 6, "s"], [49, 28, 4, 4, "h"]]),
    salute: mkR([[43, 36, 6, 4, "s"], [47, 28, 4, 8, "s"], [44, 22, 5, 5, "h"]]),
  };
  return { armL, armR };
}

// ============================================================================
// Side-Profile & Back-View Leg + Cute Rounded Boot Builders (Aligned y=49..57)
// ============================================================================

export function buildSideLegParts({ legs = "pants", boots = "dark", pants = "N", pantsHi = "n" } = {}) {
  const bMain = boots === "white" ? "W" : boots === "brown" ? "B" : boots === "space" ? "W" : "g";
  const bDark = boots === "white" ? "w" : boots === "brown" ? "K" : boots === "space" ? "w" : "O";
  const bSole = boots === "white" ? "w" : boots === "space" ? "g" : "O";

  const drawSideLeg = (g, x, y, h, isNear) => {
    const pCol = isNear ? pants : "O";
    if (legs === "shorts") {
      fill(g, x, y, 7, 2, pCol);
      fill(g, x, y + 2, 7, Math.max(2, h - 2), isNear ? "S" : "s");
    } else {
      fill(g, x, y, 7, h, pCol);
      if (isNear) fill(g, x + 4, y, 3, h, pantsHi);
    }
    fill(g, x, y + h, 9, 2, isNear ? bMain : bDark);
    px(g, x + 8, y + h, ".");
    fill(g, x, y + h + 2, 10, 2, bSole);
    px(g, x + 9, y + h + 3, ".");
  };
  const mk = (fn) => { const g = blank(); fn(g); return g; };

  const legL = {
    stand: mk((g) => drawSideLeg(g, 30, 49, 5, false)),
    halfStep: mk((g) => drawSideLeg(g, 33, 48, 5, false)),
    step: mk((g) => drawSideLeg(g, 36, 47, 5, false)),
    kick: mk((g) => drawSideLeg(g, 39, 46, 4, false)),
    halfWide: mk((g) => drawSideLeg(g, 34, 49, 5, false)),
    wide: mk((g) => drawSideLeg(g, 37, 49, 5, false)),
    halfCrouch: mk((g) => drawSideLeg(g, 32, 50, 4, false)),
    crouch: mk((g) => drawSideLeg(g, 34, 51, 3, false)),
  };
  const legR = {
    stand: mk((g) => drawSideLeg(g, 26, 49, 5, true)),
    halfStep: mk((g) => drawSideLeg(g, 23, 48, 5, true)),
    step: mk((g) => drawSideLeg(g, 20, 48, 5, true)),
    kick: mk((g) => drawSideLeg(g, 17, 47, 4, true)),
    halfWide: mk((g) => drawSideLeg(g, 23, 49, 5, true)),
    wide: mk((g) => drawSideLeg(g, 20, 49, 5, true)),
    halfCrouch: mk((g) => drawSideLeg(g, 25, 50, 4, true)),
    crouch: mk((g) => drawSideLeg(g, 23, 51, 3, true)),
  };
  return { legL, legR };
}

export function buildBackLegParts({ legs = "pants", boots = "dark", pants = "N" } = {}) {
  const bMain = boots === "white" ? "w" : boots === "brown" ? "K" : boots === "space" ? "w" : "g";
  const bSole = boots === "white" ? "G" : boots === "space" ? "g" : "O";
  const drawLeg = (g, x, y, h, footDx) => {
    if (legs === "shorts") {
      fill(g, x, y, 7, 2, pants);
      fill(g, x, y + 2, 7, Math.max(2, h - 2), "s");
    } else {
      fill(g, x, y, 7, h, pants);
      fill(g, x + 2, y, 3, h, pants === "W" ? "w" : "O");
    }
    fill(g, x + footDx, y + h, 7, 2, bMain);
    fill(g, x + footDx, y + h + 2, 7, 2, bSole);
  };
  const mk = (fn) => { const g = blank(); fn(g); return g; };
  const legL = {
    stand: mk((g) => drawLeg(g, 23, 49, 5, 0)),
    halfStep: mk((g) => drawLeg(g, 22, 48, 4, -1)),
    step: mk((g) => drawLeg(g, 21, 47, 3, -2)),
    kick: mk((g) => drawLeg(g, 17, 46, 3, -2)),
    halfWide: mk((g) => drawLeg(g, 21, 49, 5, -1)),
    wide: mk((g) => drawLeg(g, 19, 49, 5, -2)),
    halfCrouch: mk((g) => drawLeg(g, 22, 50, 4, 0)),
    crouch: mk((g) => drawLeg(g, 21, 51, 3, 0)),
  };
  const legR = {
    stand: mk((g) => drawLeg(g, 34, 49, 5, 0)),
    halfStep: mk((g) => drawLeg(g, 35, 48, 4, 1)),
    step: mk((g) => drawLeg(g, 36, 47, 3, 2)),
    kick: mk((g) => drawLeg(g, 40, 46, 3, 2)),
    halfWide: mk((g) => drawLeg(g, 36, 49, 5, 1)),
    wide: mk((g) => drawLeg(g, 38, 49, 5, 2)),
    halfCrouch: mk((g) => drawLeg(g, 35, 50, 4, 0)),
    crouch: mk((g) => drawLeg(g, 36, 51, 3, 0)),
  };
  return { legL, legR };
}

// ============================================================================
// Multi-Angle Prop Adapter
// ============================================================================

function shiftMatrixX(src, dx) {
  if (!dx) return clone(src);
  const n = src.length, out = blank(n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const ch = src[y][x];
      if (ch !== "." && x + dx >= 0 && x + dx < n) out[y][x + dx] = ch;
    }
  }
  return out;
}

export function buildSideProps(frontProps = {}, sideOverrides = {}) {
  const side = {};
  for (const [key, mat] of Object.entries(frontProps)) {
    if (sideOverrides[key]) {
      side[key] = sideOverrides[key];
    } else {
      let sumX = 0, cnt = 0;
      for (let y = 0; y < PIXEL_GRID_SIZE; y++) {
        for (let x = 0; x < PIXEL_GRID_SIZE; x++) {
          if (mat[y][x] !== ".") { sumX += x; cnt++; }
        }
      }
      const cx = cnt ? sumX / cnt : 32;
      const autoShift = cx >= 22 && cx <= 40 ? 7 : 0;
      side[key] = shiftMatrixX(mat, autoShift);
    }
  }
  return side;
}

export function buildBackProps(frontProps = {}, backOverrides = {}) {
  const back = {};
  for (const [key, mat] of Object.entries(frontProps)) {
    back[key] = backOverrides[key] ? backOverrides[key] : clone(mat);
  }
  return back;
}

export function buildAngleProps(frontProps = {}, sideOverrides = {}, backOverrides = {}) {
  return {
    front: frontProps,
    side: buildSideProps(frontProps, sideOverrides),
    back: buildBackProps(frontProps, backOverrides),
  };
}
