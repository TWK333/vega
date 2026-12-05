// Authentic FC / NES 热血系列 (Kunio-kun / Nekketsu) 64×64 Pixel-Art Props (91 props)
// & Continuous 60fps Pixel-Art Particle FX Engine (30 FX emitters).
//
// Operates directly on the native 64×64 `PixelBuffer64` rasterizer (`pb`) — ZERO anti-aliasing blur,
// crisp 1px `#111118` black NES sprite outlines via `pb.commitLayer()`, and punchy flat 2-tone NES shading!

/** Stamp a tiny crisp pixel-art bitmap centered at (cx, cy) using `colorMap` (char -> packed Uint32). */
function stampSprite(pb, cx, cy, rows, map) {
  const h = rows.length;
  const w = rows[0].length;
  const ox = Math.round(cx - w * 0.5);
  const oy = Math.round(cy - h * 0.5);
  for (let y = 0; y < h; y++) {
    const row = rows[y];
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      if (ch === "." || ch === " ") continue;
      const col = map[ch];
      if (col) pb.px(ox + x, oy + y, col);
    }
  }
}

const HEART_5 = [
  ".X.X.",
  "XXXXX",
  "XXHXX",
  ".XXX.",
  "..X..",
];

const STAR_5 = [
  "..X..",
  ".XHX.",
  "XXHXX",
  ".XXX.",
  "..X..",
];

const NOTE_6 = [
  "..XXXX",
  "..X..X",
  "..X..X",
  "XXX.XX",
  "XXX.XX",
  ".X...X",
];

/**
 * Draw one of 91 crisp FC / NES pixel-art props centered at local (0, 0) into `pb`'s active scratch layer.
 * `pb` already has the prop transform (`propX`, `propY`, `propRot`, `propScale`) applied,
 * and `pb.commitLayer(pal.O)` adds the crisp 1px black NES pixel outline right after!
 */
export function drawChibiProp(pb, name, pal, timeSec = 0) {
  if (!name) return;
  const { A, a, d, W, w, N, n, B, b, G, g, Y, R, C, V, M, E } = pal;
  const ORANGE = pal.OR;
  const YD = pal.YD;
  const RD = pal.RD;

  switch (name) {
    case "laptop":
    case "laptopGreen":
    case "laptopFire":
    case "laptopBsod": {
      const scr = name === "laptopGreen" ? V : name === "laptopFire" ? ORANGE : name === "laptopBsod" ? pal.BL : C;
      pb.rrect(-9, -6, 18, 11, 1, g);
      pb.rect(-7, -4, 14, 7, scr);
      if (name === "laptopFire") {
        pb.rect(-4, -3, 8, 5, Y);
        pb.rect(-2, -2, 4, 3, W);
        pb.rect(-6, -5, 2, 2, R);
        pb.rect(4, -5, 2, 2, R);
      } else if (name === "laptopBsod") {
        pb.rect(-5, -3, 2, 2, W);
        pb.rect(-1, -3, 2, 2, W);
        pb.rect(-5, 1, 9, 1, W);
      } else {
        pb.rect(-6, -3, 5, 1, W);
        pb.rect(-6, -1, 9, 1, W);
        pb.rect(-6, 1, 6, 1, W);
      }
      pb.rect(-11, 5, 22, 3, G);
      pb.rect(-10, 5, 20, 1, w);
      break;
    }
    case "marshmallow": {
      pb.capsule(-7, 6, 3, -3, 1.0, B);
      pb.rrect(1, -6, 6, 5, 1, W);
      pb.rect(4, -5, 2, 3, b);
      break;
    }
    case "coffee":
    case "espresso": {
      const s = name === "espresso" ? 0.8 : 1;
      pb.rect(Math.round(4 * s), Math.round(-2 * s), Math.round(3 * s), Math.round(5 * s), W);
      pb.rect(Math.round(5 * s), Math.round(-1 * s), Math.round(1 * s), Math.round(3 * s), g);
      pb.rrect(Math.round(-5 * s), Math.round(-4 * s), Math.round(10 * s), Math.round(9 * s), 1, W);
      pb.rect(Math.round(-4 * s), Math.round(-4 * s), Math.round(8 * s), 2, B);
      pb.rect(Math.round(-4 * s), Math.round(0 * s), Math.round(8 * s), 2, A);
      pb.rect(Math.round(-3 * s), Math.round(-3 * s), 1, Math.round(6 * s), w);
      break;
    }
    case "duck": {
      pb.ellipse(0, 2, 6, 4, Y);
      pb.ellipse(1, 3, 4, 2, YD);
      pb.ellipse(-3, -3, 4, 3.5, Y);
      pb.rect(-8, -3, 3, 2, ORANGE);
      pb.px(-4, -4, E);
      pb.px(-4, -5, W);
      break;
    }
    case "extinguisher": {
      pb.rrect(-4, -4, 8, 12, 2, R);
      pb.rect(-2, -2, 2, 8, W);
      pb.rect(-2, -7, 4, 3, G);
      pb.capsule(2, -6, 7, -3, 1.1, E);
      pb.rect(5, -4, 3, 3, G);
      break;
    }
    case "clipboard": {
      pb.rrect(-6, -8, 12, 16, 1, B);
      pb.rect(-4, -5, 8, 11, W);
      pb.rect(-3, -9, 6, 3, G);
      pb.rect(-3, -3, 6, 1, g);
      pb.rect(-3, -1, 5, 1, g);
      pb.rect(-3, 1, 6, 1, g);
      pb.rect(-3, 3, 4, 1, A);
      break;
    }
    case "chartScroll": {
      pb.rect(-5, -9, 10, 18, W);
      pb.rect(-6, -10, 12, 2, b);
      pb.rect(-6, 8, 12, 2, b);
      for (let y = -6; y <= 5; y += 3) {
        pb.line(-3, y, 3, y + 1, A);
      }
      break;
    }
    case "giantPill": {
      pb.rrect(-9, -5, 18, 10, 4, W);
      pb.rrect(-9, -5, 9, 10, 4, R);
      pb.rect(-7, -3, 5, 2, W);
      pb.rect(1, 2, 6, 2, w);
      break;
    }
    case "defib": {
      pb.rrect(-9, -4, 7, 8, 1, G);
      pb.rrect(2, -4, 7, 8, 1, G);
      pb.rect(-8, -2, 5, 4, A);
      pb.rect(3, -2, 5, 4, A);
      pb.rect(-7, 4, 3, 2, Y);
      pb.rect(4, 4, 3, 2, Y);
      break;
    }
    case "ivStand": {
      pb.rect(-1, -13, 2, 25, G);
      pb.rect(-5, 11, 10, 2, g);
      pb.rrect(-6, -12, 6, 8, 1, W);
      pb.rect(-5, -9, 4, 4, B);
      pb.rect(-4, -10, 2, 1, b);
      pb.line(-3, -4, 3, 3, C);
      break;
    }
    case "wok": {
      pb.capsule(-11, -1, -5, 1, 1.3, B);
      pb.ellipse(2, 2, 9, 5, g);
      pb.rect(-7, -2, 18, 3, G);
      pb.ellipse(2, 0, 7, 2.5, E);
      pb.rect(-2, -1, 3, 2, Y);
      pb.rect(2, -2, 3, 2, ORANGE);
      pb.rect(5, 0, 2, 2, V);
      break;
    }
    case "plate": {
      pb.ellipse(0, 2, 10, 4, W);
      pb.ellipse(0, 2, 7, 2.5, w);
      pb.ellipse(0, 0, 5, 3, Y);
      pb.rect(-3, -2, 3, 2, ORANGE);
      pb.px(2, -2, V);
      break;
    }
    case "lid": {
      pb.ellipse(0, 3, 10, 3, G);
      pb.ellipse(0, 0, 8, 5, G);
      pb.rect(-5, -3, 3, 2, W);
      pb.rect(-2, -7, 4, 2, Y);
      break;
    }
    case "knife": {
      pb.rect(-10, -1, 6, 3, B);
      pb.rect(-4, -4, 13, 6, G);
      pb.rect(-3, -3, 11, 2, W);
      break;
    }
    case "radishDuck": {
      pb.ellipse(0, 2, 6, 4, W);
      pb.ellipse(-3, -3, 3.5, 3, W);
      pb.rect(-7, -3, 2, 2, ORANGE);
      pb.rect(2, -3, 4, 3, V);
      pb.px(-4, -4, E);
      break;
    }
    case "cat": {
      pb.tri(-5, -5, -4, -9, -1, -5, ORANGE);
      pb.tri(5, -5, 4, -9, 1, -5, ORANGE);
      pb.ellipse(0, 3, 5, 4, ORANGE);
      pb.ellipse(0, -2, 5.5, 4.5, ORANGE);
      pb.rect(-3, -2, 6, 3, W);
      pb.px(-2, -3, E);
      pb.px(2, -3, E);
      pb.px(0, -1, M);
      break;
    }
    case "catBox": {
      pb.rect(-8, -2, 16, 10, b);
      pb.rect(-8, -2, 16, 2, B);
      pb.tri(-5, -6, -4, -10, -1, -6, ORANGE);
      pb.tri(5, -6, 4, -10, 1, -6, ORANGE);
      pb.ellipse(0, -4, 5, 4, ORANGE);
      pb.px(-2, -5, E);
      pb.px(2, -5, E);
      pb.px(0, -3, M);
      break;
    }
    case "palette": {
      pb.ellipse(0, 0, 8, 6, b);
      pb.ellipse(1, 1, 6, 4, b);
      pb.rect(-5, -3, 2, 2, R);
      pb.rect(-1, -4, 2, 2, Y);
      pb.rect(3, -3, 2, 2, C);
      pb.rect(4, 1, 2, 2, V);
      pb.rect(-4, 2, 2, 2, M);
      pb.rect(-1, 2, 2, 2, B);
      break;
    }
    case "brush": {
      pb.capsule(-8, 7, 4, -4, 1.2, B);
      pb.rect(3, -6, 3, 3, G);
      pb.tri(5, -6, 10, -10, 7, -3, A);
      pb.px(8, -8, W);
      break;
    }
    case "derpyCanvas": {
      pb.rect(-8, -9, 16, 14, B);
      pb.rect(-6, -7, 12, 10, W);
      pb.ellipse(0, -2, 4, 3.5, Y);
      pb.px(-2, -3, E);
      pb.px(2, -2, E);
      pb.rect(-2, 0, 4, 1, R);
      pb.line(-4, 5, -6, 10, B);
      pb.line(4, 5, 6, 10, B);
      break;
    }
    case "flask":
    case "flaskPurple": {
      const liq = name === "flaskPurple" ? M : V;
      pb.rect(-2, -9, 4, 5, w);
      pb.tri(-7, 7, 7, 7, 0, -5, w);
      pb.tri(-6, 6, 6, 6, 0, -1, liq);
      pb.rect(-2, 1, 2, 2, W);
      pb.rect(-3, -10, 6, 2, G);
      break;
    }
    case "mushroom": {
      pb.rect(-3, 0, 6, 7, W);
      pb.ellipse(0, -3, 8, 5, R);
      pb.rect(-5, -5, 2, 2, W);
      pb.rect(1, -6, 2, 2, W);
      pb.rect(4, -3, 2, 2, W);
      break;
    }
    case "atomCrown": {
      pb.ellipse(0, 0, 8, 3, C);
      pb.ellipse(0, 0, 3, 8, C);
      pb.ellipse(0, 0, 3, 3, Y);
      pb.px(0, 0, W);
      break;
    }
    case "fishingRod": {
      pb.capsule(-8, 7, 7, -8, 1.0, B);
      pb.line(7, -8, 9, 7, W);
      pb.rect(8, 6, 3, 3, Y);
      break;
    }
    case "alien": {
      pb.rect(-1, -10, 2, 4, V);
      pb.rect(-2, -11, 4, 2, Y);
      pb.ellipse(0, 4, 4, 4, V);
      pb.ellipse(0, -3, 6, 4.5, V);
      pb.rect(-4, -4, 3, 3, E);
      pb.rect(1, -4, 3, 3, E);
      pb.px(-3, -4, W);
      pb.px(2, -4, W);
      break;
    }
    case "ufo": {
      pb.ellipse(0, -3, 5, 4, C);
      pb.rect(-2, -5, 2, 2, W);
      pb.ellipse(0, 1, 10, 3.5, G);
      pb.rect(-6, 1, 2, 1, Y);
      pb.rect(-1, 2, 2, 1, R);
      pb.rect(4, 1, 2, 1, V);
      break;
    }
    case "flag": {
      pb.rect(-1, -11, 2, 22, G);
      pb.rect(1, -10, 10, 7, A);
      pb.rect(1, -10, 10, 2, a);
      pb.rect(4, -7, 3, 2, Y);
      break;
    }
    case "catLatte": {
      pb.rrect(-6, -2, 12, 9, 2, W);
      pb.rect(6, 0, 2, 5, W);
      pb.rect(-5, 1, 10, 2, A);
      pb.ellipse(0, -4, 5, 4, W);
      pb.tri(-4, -6, -3, -9, -1, -6, W);
      pb.tri(4, -6, 3, -9, 1, -6, W);
      pb.px(-2, -5, E);
      pb.px(2, -5, E);
      pb.px(0, -3, B);
      break;
    }
    case "pitcher": {
      pb.rrect(-5, -5, 10, 11, 1, G);
      pb.rect(-3, -3, 2, 7, W);
      pb.tri(-5, -5, -8, -4, -5, -2, G);
      pb.rect(5, -3, 3, 6, g);
      break;
    }
    case "kettle": {
      pb.rrect(-6, -4, 11, 10, 2, g);
      pb.rect(-4, -2, 2, 6, G);
      pb.capsule(-6, 2, -10, -4, 1.0, g);
      pb.rect(5, -2, 3, 6, E);
      pb.rect(-3, -6, 5, 2, G);
      break;
    }
    case "grinder": {
      pb.rect(-5, -2, 10, 9, B);
      pb.rect(-3, 2, 6, 3, b);
      pb.tri(-6, -7, 6, -7, 0, -2, G);
      pb.rect(0, -10, 6, 2, Y);
      break;
    }
    case "foamCloud":
    case "cloud": {
      pb.ellipse(-5, 1, 5, 4, W);
      pb.ellipse(0, -2, 6, 5, W);
      pb.ellipse(5, 1, 5, 4, W);
      pb.rect(-6, 2, 12, 3, w);
      break;
    }
    case "magnifier": {
      pb.capsule(3, 3, 9, 9, 1.4, B);
      pb.ellipse(-2, -2, 6, 6, G);
      pb.ellipse(-2, -2, 4, 4, C);
      pb.rect(-4, -4, 2, 2, W);
      break;
    }
    case "notebook":
    case "book": {
      const col = name === "book" ? A : B;
      pb.rrect(-6, -7, 12, 14, 1, col);
      pb.rect(-4, -5, 8, 10, W);
      pb.rect(-6, -7, 2, 14, d);
      pb.rect(-2, -3, 5, 1, g);
      pb.rect(-2, 0, 5, 1, g);
      pb.rect(-2, 3, 4, 1, g);
      break;
    }
    case "pipe": {
      pb.capsule(-8, -2, 2, 3, 1.2, B);
      pb.rrect(1, -2, 6, 7, 1, B);
      pb.rect(2, -2, 4, 2, E);
      break;
    }
    case "guitar": {
      pb.capsule(2, -2, 10, -10, 1.3, b);
      pb.rect(8, -11, 3, 3, E);
      pb.ellipse(-3, 3, 6.5, 5.5, A);
      pb.ellipse(-3, 3, 5, 4, a);
      pb.ellipse(-3, 3, 2, 2, E);
      pb.rect(-6, 4, 2, 2, W);
      break;
    }
    case "mic": {
      pb.capsule(-4, 6, 2, -1, 1.2, g);
      pb.ellipse(3, -4, 4, 4, G);
      pb.rect(1, -5, 4, 1, W);
      pb.rect(1, -3, 4, 1, E);
      break;
    }
    case "hose": {
      pb.capsule(-9, 3, 4, -1, 2.0, Y);
      pb.rect(3, -3, 6, 4, R);
      pb.rect(8, -2, 3, 2, G);
      break;
    }
    case "noodles": {
      pb.ellipse(0, 3, 8, 5, R);
      pb.rect(-8, -1, 16, 3, W);
      pb.rect(-6, -2, 12, 3, Y);
      pb.line(-3, -3, 5, -9, B);
      pb.line(0, -3, 7, -8, B);
      break;
    }
    case "ladder": {
      pb.rect(-6, -13, 2, 26, Y);
      pb.rect(4, -13, 2, 26, Y);
      for (let y = -10; y <= 10; y += 5) pb.rect(-5, y, 10, 2, YD);
      break;
    }
    case "snowman": {
      pb.ellipse(0, 5, 6, 5, W);
      pb.ellipse(0, -2, 4.5, 4, W);
      pb.rect(-4, 0, 8, 2, R);
      pb.px(-2, -3, E);
      pb.px(2, -3, E);
      pb.rect(0, -2, 3, 1, ORANGE);
      break;
    }
    case "pointer": {
      pb.capsule(-9, 8, 7, -8, 1.0, b);
      pb.rect(5, -9, 3, 3, R);
      break;
    }
    case "paperCrane": {
      pb.tri(-8, 1, 8, 1, 0, -6, W);
      pb.tri(-5, 1, 5, 1, 0, 5, w);
      pb.rect(5, -3, 3, 2, W);
      break;
    }
    case "starStamp": {
      pb.rect(-2, -8, 4, 6, R);
      pb.rect(-6, -2, 12, 4, B);
      stampSprite(pb, 0, 5, STAR_5, { X: Y, H: W });
      break;
    }
    case "chalk": {
      pb.capsule(-5, 3, 5, -3, 1.5, W);
      pb.rect(-2, -1, 4, 2, C);
      break;
    }
    case "wateringCan": {
      pb.rrect(-5, -3, 10, 9, 1, A);
      pb.rect(-3, -1, 3, 5, a);
      pb.capsule(4, 1, 10, -4, 1.2, A);
      pb.rect(8, -6, 3, 3, G);
      pb.rect(-8, -2, 3, 6, d);
      break;
    }
    case "sunflower": {
      pb.rect(-1, 2, 2, 10, V);
      pb.ellipse(0, -3, 7, 7, Y);
      pb.ellipse(0, -3, 3.5, 3.5, B);
      pb.px(-1, -4, YD);
      break;
    }
    case "flower":
    case "wiltFlower": {
      const col = name === "wiltFlower" ? g : M;
      pb.rect(-1, 1, 2, 9, V);
      pb.ellipse(name === "wiltFlower" ? 2 : 0, -2, 5, 5, col);
      pb.rect(name === "wiltFlower" ? 1 : -1, -3, 2, 2, Y);
      break;
    }
    case "duckBush": {
      pb.ellipse(0, 2, 7, 5, V);
      pb.ellipse(-3, -3, 4.5, 3.5, V);
      pb.rect(-8, -3, 3, 2, ORANGE);
      pb.px(-4, -4, E);
      pb.rect(2, 0, 2, 2, pal.VD);
      break;
    }
    case "carrot": {
      pb.tri(-4, -4, 4, -4, 0, 10, ORANGE);
      pb.rect(-2, -2, 2, 6, Y);
      pb.rect(-4, -9, 8, 5, V);
      break;
    }
    case "camera": {
      pb.rrect(-8, -5, 16, 11, 2, E);
      pb.rect(-6, -7, 5, 2, g);
      pb.ellipse(0, 1, 4.5, 4.5, G);
      pb.ellipse(0, 1, 3, 3, C);
      pb.px(-1, 0, W);
      pb.rect(4, -3, 2, 2, R);
      break;
    }
    case "polaroid": {
      pb.rect(-6, -8, 12, 15, W);
      pb.rect(-5, -7, 10, 9, C);
      pb.rect(-3, -4, 6, 4, Y);
      pb.rect(-2, -2, 4, 2, M);
      break;
    }
    case "parcel": {
      pb.rect(-7, -6, 14, 12, b);
      pb.rect(-7, -1, 14, 2, B);
      pb.rect(-1, -6, 2, 12, B);
      pb.rect(2, -4, 3, 2, W);
      break;
    }
    case "parcelStack": {
      pb.rect(-7, 2, 14, 8, b);
      pb.rect(-6, -6, 12, 8, B);
      pb.rect(-5, -13, 10, 7, b);
      pb.rect(-1, -13, 2, 23, Y);
      break;
    }
    case "scanner": {
      pb.rect(-4, 0, 4, 7, g);
      pb.rrect(-5, -5, 11, 5, 1, E);
      pb.rect(5, -4, 2, 3, R);
      break;
    }
    case "horn": {
      pb.ellipse(-5, 0, 3.5, 3.5, R);
      pb.tri(-2, 0, 8, -5, 8, 5, Y);
      pb.rect(7, -4, 2, 8, YD);
      break;
    }
    case "staff": {
      pb.capsule(-3, 11, 2, -6, 1.2, B);
      pb.ellipse(2, -9, 4.5, 4.5, C);
      pb.rect(1, -11, 2, 2, W);
      break;
    }
    case "orb": {
      pb.rect(-4, 4, 8, 3, Y);
      pb.ellipse(0, -1, 6, 6, C);
      pb.ellipse(-1, -2, 4, 4, M);
      pb.rect(-3, -4, 2, 2, W);
      break;
    }
    case "frog": {
      pb.ellipse(0, 2, 6, 4.5, V);
      pb.rect(-4, -4, 3, 3, V);
      pb.rect(1, -4, 3, 3, V);
      pb.rect(-3, -3, 2, 2, W);
      pb.rect(2, -3, 2, 2, W);
      pb.px(-2, -3, E);
      pb.px(3, -3, E);
      pb.rect(-3, 3, 6, 2, Y);
      break;
    }
    case "broom": {
      pb.capsule(-11, 5, 5, -5, 1.1, B);
      pb.tri(4, -4, 12, -9, 9, 1, Y);
      pb.rect(3, -5, 3, 3, R);
      break;
    }
    case "basketball":
    case "fireball": {
      const col = name === "fireball" ? R : ORANGE;
      pb.ellipse(0, 0, 6.5, 6.5, col);
      if (name === "fireball") {
        pb.ellipse(0, 0, 4, 4, Y);
        pb.rect(-2, -2, 2, 2, W);
      } else {
        pb.rect(-6, 0, 12, 1, E);
        pb.rect(0, -6, 1, 12, E);
      }
      break;
    }
    case "trophy": {
      pb.rect(-4, 6, 8, 3, B);
      pb.rect(-2, 2, 4, 4, YD);
      pb.rrect(-6, -7, 12, 9, 2, Y);
      pb.rect(-8, -5, 2, 4, YD);
      pb.rect(6, -5, 2, 4, YD);
      pb.rect(-4, -5, 2, 5, W);
      break;
    }
    case "sunHalo": {
      pb.ellipse(0, 0, 8, 8, Y);
      pb.ellipse(0, 0, 5, 5, ORANGE);
      pb.ellipse(0, 0, 3, 3, W);
      break;
    }
    case "paperPlane": {
      pb.tri(-9, 2, 10, -4, -3, 6, W);
      pb.tri(-9, 2, 10, -4, -4, 2, w);
      break;
    }
    case "jet": {
      pb.rrect(-10, -3, 18, 6, 2, G);
      pb.tri(-4, -3, 2, -9, 3, -3, A);
      pb.tri(-4, 3, 2, 9, 3, 3, A);
      pb.rect(2, -2, 4, 2, C);
      break;
    }
    case "wrench": {
      pb.capsule(-8, 6, 5, -5, 1.6, G);
      pb.ellipse(6, -6, 4, 4, G);
      pb.rect(6, -8, 3, 3, E);
      pb.rect(-4, 1, 5, 1, W);
      break;
    }
    case "starBolt": {
      stampSprite(pb, 0, 0, STAR_5, { X: Y, H: W });
      pb.ellipse(0, 0, 5, 5, Y);
      pb.rect(-2, -2, 4, 4, G);
      break;
    }
    case "gears": {
      pb.ellipse(-3, 2, 5, 5, G);
      pb.ellipse(-3, 2, 2, 2, E);
      pb.ellipse(4, -3, 4.5, 4.5, Y);
      pb.ellipse(4, -3, 1.5, 1.5, E);
      break;
    }
    case "drill": {
      pb.rect(-5, 0, 4, 6, E);
      pb.rrect(-6, -5, 10, 6, 1, Y);
      pb.tri(4, -4, 4, 0, 11, -2, G);
      break;
    }
    case "heartSculpt": {
      pb.ellipse(-3, -2, 4.5, 4.5, M);
      pb.ellipse(3, -2, 4.5, 4.5, M);
      pb.tri(-7, -1, 7, -1, 0, 7, M);
      pb.rect(-4, -4, 2, 2, W);
      break;
    }
    case "cake":
    case "cake3": {
      pb.rect(-8, 2, 16, 6, W);
      pb.rect(-8, 5, 16, 2, M);
      if (name === "cake3") {
        pb.rect(-6, -3, 12, 5, W);
        pb.rect(-6, 0, 12, 2, Y);
        pb.rect(-4, -7, 8, 4, W);
        pb.rect(-1, -10, 2, 3, R);
      } else {
        pb.rect(-1, -2, 2, 4, R);
      }
      break;
    }
    case "whisk": {
      pb.rect(-1, 2, 2, 7, B);
      pb.ellipse(0, -3, 4.5, 5.5, G);
      pb.ellipse(0, -3, 2, 4, W);
      break;
    }
    case "bread": {
      pb.rrect(-8, -4, 16, 9, 4, b);
      pb.rect(-6, -3, 12, 3, YD);
      pb.line(-4, -3, -2, 0, B);
      pb.line(0, -3, 2, 0, B);
      pb.line(4, -3, 6, 0, B);
      break;
    }
    case "dough": {
      pb.ellipse(0, 0, 9, 3.5, W);
      pb.ellipse(0, 0, 7, 2, b);
      break;
    }
    case "sifter": {
      pb.rrect(-6, -4, 11, 8, 1, G);
      pb.rect(-4, -2, 7, 4, W);
      pb.rect(5, -2, 4, 2, g);
      break;
    }
    case "shuriken": {
      pb.tri(0, -8, 2, -2, -2, -2, G);
      pb.tri(0, 8, 2, 2, -2, 2, G);
      pb.tri(-8, 0, -2, 2, -2, -2, G);
      pb.tri(8, 0, 2, 2, 2, -2, G);
      pb.rect(-2, -2, 4, 4, W);
      pb.rect(-1, -1, 2, 2, E);
      break;
    }
    case "origamiHeart": {
      pb.tri(-6, -1, 6, -1, 0, 6, M);
      pb.tri(-6, -1, -2, -6, 0, -1, M);
      pb.tri(6, -1, 2, -6, 0, -1, R);
      break;
    }
    case "teacup": {
      pb.rrect(-5, -3, 10, 8, 2, V);
      pb.rect(-4, -3, 8, 2, pal.VD);
      pb.rect(-3, 0, 6, 2, W);
      break;
    }
    case "smokePoof": {
      pb.ellipse(-4, 1, 5, 4.5, W);
      pb.ellipse(3, 1, 5, 4.5, w);
      pb.ellipse(0, -3, 5.5, 4.5, W);
      break;
    }
    case "log": {
      pb.rrect(-6, -7, 12, 14, 2, B);
      pb.ellipse(0, -6, 6, 2.5, b);
      pb.rect(-3, -1, 2, 2, E);
      pb.rect(1, -1, 2, 2, E);
      pb.rect(-2, 2, 4, 1, E);
      pb.rect(6, -4, 4, 3, V);
      break;
    }
    case "sweetPotato": {
      pb.ellipse(0, 0, 8, 4, M);
      pb.ellipse(1, 0, 5, 2.5, Y);
      pb.rect(2, -1, 3, 2, ORANGE);
      break;
    }
    case "backpack": {
      // Adventurer canvas & leather rucksack with top bedroll, flap, brass buckles & front pouch
      pb.rrect(-6, -9, 12, 4, 2, b);
      pb.rect(-5, -9, 7, 1.5, Y);
      pb.rect(-4, -9, 2, 4, B);
      pb.rect(2, -9, 2, 4, B);
      pb.rrect(-7, -5, 14, 13, 2, A);
      pb.rect(3, -4, 4, 11, d);
      pb.rect(-6, -4, 4, 2, a);
      pb.rrect(-7, -5, 14, 5, 1.5, d);
      pb.rect(-6, -5, 7, 2, A);
      pb.rect(-4, -1, 2, 2, Y);
      pb.rect(2, -1, 2, 2, Y);
      pb.rrect(-4, 2, 8, 5, 1, b);
      pb.rect(-1, 3, 2, 2, Y);
      break;
    }
    case "questScroll": {
      // Guild parchment bounty scroll with wooden rollers, gold caps, ink lines & crimson wax seal
      pb.rect(-7, -8, 14, 2, B);
      pb.rect(-8, -8, 2, 2, Y);
      pb.rect(6, -8, 2, 2, Y);
      pb.rect(-7, 6, 14, 2, B);
      pb.rect(-8, 6, 2, 2, Y);
      pb.rect(6, 6, 2, 2, Y);
      pb.rect(-6, -6, 12, 12, W);
      pb.rect(4, -6, 2, 12, w);
      pb.rect(-6, 4, 12, 2, w);
      pb.rect(-4, -4, 6, 1, B);
      pb.rect(-4, -2, 7, 1, g);
      pb.rect(-4, 0, 6, 1, g);
      pb.rect(-4, 2, 4, 1, g);
      pb.ellipse(3, 3, 2.2, 2.2, R);
      pb.px(2, 2, Y);
      break;
    }
    case "umbrella": {
      // Cozy Stardew-style wide arched rain umbrella: 34px domed canopy + outer-side wooden shaft
      // Shaft descends along x=+11..+12 straight to the raised right fist, leaving the entire face 100% clear!
      pb.capsule(9, -1, 11, 18, 1.0, B);
      pb.rect(10, 17, 3, 2, b);
      pb.rect(12, 15, 2, 3, b);
      // Golden finial tip at peak
      pb.rect(-1, -11, 2, 3, Y);
      // Wide lush domed canopy (34px span: -17..+17, y: -9..0)
      pb.ellipse(0, -4.5, 14.5, 5.2, A);
      pb.rrect(-16.5, -5.5, 33, 5.2, 2.6, A);
      // Scalloped lower canopy ribs
      pb.ellipse(-12.2, -1.2, 4.4, 1.8, d);
      pb.ellipse(-4.0, -1.0, 4.6, 1.8, A);
      pb.ellipse(4.2, -1.0, 4.6, 1.8, A);
      pb.ellipse(12.2, -1.2, 4.4, 1.8, d);
      // 3-tone sunlit shading (top-left warm light, right side deep shade, crisp rib seams)
      pb.rect(6.5, -6.5, 9.5, 5, d);
      pb.rrect(-13, -8.2, 9.5, 3.0, 1.5, a);
      pb.rect(-10.5, -8.6, 5.5, 1.4, W);
      pb.line(-5.5, -9, -6.5, -1, d);
      pb.line(5.5, -9, 6.5, -1, d);
      pb.line(0, -9, 0, -1, d);
      break;
    }
    case "trophyCup": {
      // Gleaming Work-to-Town champion chalice with winged handles, ruby gem & mahogany base
      pb.rrect(-5, 6, 10, 3, 1, B);
      pb.rect(-4, 5, 8, 1.5, b);
      pb.rect(-2, 7, 4, 1, Y);
      pb.rect(-2, 1, 4, 4, YD);
      pb.rect(-1, 1, 1, 4, Y);
      pb.rrect(-9, -6, 4, 6, 1.5, YD);
      pb.rrect(5, -6, 4, 6, 1.5, YD);
      pb.rrect(-6, -8, 12, 9, 2.5, Y);
      pb.rect(2, -7, 4, 7, YD);
      pb.rect(-7, -8, 14, 2, W);
      pb.rect(-4, -6, 2, 5, W);
      pb.rect(-1, -4, 3, 3, R);
      pb.px(-1, -4, W);
      break;
    }
    case "mailBag": {
      // Vintage leather postman satchel with peeking sealed letters & brass clasp
      pb.line(-7, -8, -4, -3, B);
      pb.line(7, -8, 4, -3, B);
      pb.rect(-5, -7, 6, 4, W);
      pb.px(-2, -6, R);
      pb.rect(0, -6, 5, 4, w);
      pb.px(2, -5, A);
      pb.rrect(-7, -3, 14, 10, 2, B);
      pb.rect(3, 1, 4, 6, E);
      pb.rrect(-7, -3, 14, 5, 1.5, b);
      pb.rect(-6, -3, 6, 2, Y);
      pb.rect(-2, 0, 4, 3, Y);
      pb.px(-1, 0, W);
      break;
    }
    case "servingTray": {
      // Cozy tavern wooden tray carrying a steaming coffee mug & golden croissant
      pb.rrect(-10, 2, 20, 4, 1.5, B);
      pb.rect(-9, 1, 18, 2, b);
      pb.rect(-8, 1, 6, 1, Y);
      pb.rect(-9, -4, 2, 4, W);
      pb.rrect(-7, -6, 7, 7, 1, W);
      pb.rect(-6, -6, 5, 2, B);
      pb.rect(-6, -3, 5, 2, A);
      pb.px(-5, -8, W);
      pb.px(-3, -9, w);
      pb.ellipse(4, -2, 4.5, 3, b);
      pb.rect(2, -4, 4, 2, Y);
      pb.px(2, -2, B);
      pb.px(5, -2, B);
      break;
    }
  }
}

/**
 * Render one of 30 crisp FC / NES 8-bit pixel-art continuous 60fps particle FX emitters directly onto `pb`.
 * Every particle snaps cleanly to integer pixels — ZERO blurry vector circles!
 */
export function drawChibiFx(pb, fxName, intensity, ox, oy, timeSec, pal) {
  if (!fxName || intensity <= 0.03) return;
  const cx = Math.round(32 + ox);
  const cy = Math.round(18 + oy);
  const { A, W, Y, R, C, V, M, E, G, OR, YD } = pal;
  const t = timeSec * 1.45; // Brisk arcade FX tempo!

  switch (fxName) {
    case "sparkles": {
      for (let i = 0; i < 6; i++) {
        const p = (t * 0.9 + i * 0.23) % 1;
        const ang = i * 1.08 + t * 0.9;
        const rad = 8 + p * 12;
        const x = Math.round(cx + Math.cos(ang) * rad);
        const y = Math.round(cy + Math.sin(ang) * rad * 0.7 - p * 4);
        const col = i % 2 === 0 ? Y : W;
        if (p < 0.65) {
          pb.px(x, y, W);
          pb.px(x - 1, y, col); pb.px(x + 1, y, col);
          pb.px(x, y - 1, col); pb.px(x, y + 1, col);
        } else {
          pb.rect(x, y, 2, 2, col);
        }
      }
      break;
    }
    case "stars": {
      for (let i = 0; i < 5; i++) {
        const p = (t * 0.85 + i * 0.2) % 1;
        const ang = i * 1.25 + t * 1.4;
        const x = Math.round(cx + Math.cos(ang) * (10 + p * 7));
        const y = Math.round(cy - 3 + Math.sin(ang) * 5 - p * 5);
        stampSprite(pb, x, y, STAR_5, { X: i % 2 ? Y : OR, H: W });
      }
      break;
    }
    case "hearts": {
      for (let i = 0; i < 4; i++) {
        const p = (t * 0.75 + i * 0.25) % 1;
        const x = Math.round(cx + (i - 1.5) * 9 + Math.sin(t * 4 + i) * 2);
        const y = Math.round(cy + 6 - p * 18);
        stampSprite(pb, x, y, HEART_5, { X: i % 2 ? M : R, H: W });
      }
      break;
    }
    case "fire": {
      for (let i = 0; i < 7; i++) {
        const p = (t * 1.5 + i * 0.14) % 1;
        const x = Math.round(cx + (i - 3) * 4 + Math.sin(t * 9 + i) * 2);
        const y = Math.round(cy + 14 - p * 18);
        const sz = p < 0.45 ? 4 : p < 0.75 ? 3 : 2;
        const col = p < 0.3 ? Y : p < 0.65 ? OR : R;
        pb.rect(x - (sz >> 1), y - (sz >> 1), sz, sz, col);
        if (p < 0.35) pb.px(x, y, W);
      }
      break;
    }
    case "steam":
    case "smoke": {
      const colA = fxName === "smoke" ? G : W;
      const colB = fxName === "smoke" ? pal.g : pal.w;
      for (let i = 0; i < 5; i++) {
        const p = (t * 0.8 + i * 0.2) % 1;
        const x = Math.round(cx + (i - 2) * 5 + Math.sin(t * 3 + i) * 2);
        const y = Math.round(cy + 6 - p * 16);
        const r = p < 0.5 ? 2 : 3;
        pb.ellipse(x, y, r, r, i % 2 ? colA : colB);
      }
      break;
    }
    case "bubbles":
    case "foam": {
      for (let i = 0; i < 6; i++) {
        const p = (t * 0.85 + i * 0.17) % 1;
        const x = Math.round(cx + (i - 2.5) * 6 + Math.sin(t * 4 + i) * 2);
        const y = Math.round(cy + 8 - p * 18);
        pb.rect(x - 1, y - 1, 3, 3, fxName === "foam" ? W : C);
        pb.px(x - 1, y - 1, W);
        if (fxName === "bubbles") pb.px(x, y, pal.w);
      }
      break;
    }
    case "confetti": {
      const cols = [R, Y, V, C, M, A];
      for (let i = 0; i < 10; i++) {
        const p = (t * 0.9 + i * 0.1) % 1;
        const x = Math.round(cx + ((i * 11) % 34) - 17 + Math.sin(t * 6 + i) * 2);
        const y = Math.round(4 + p * 36);
        pb.rect(x, y, 2, (i + Math.floor(t * 8)) % 2 ? 3 : 2, cols[i % cols.length]);
      }
      break;
    }
    case "snow": {
      for (let i = 0; i < 9; i++) {
        const p = (t * 0.65 + i * 0.11) % 1;
        const x = Math.round(cx + ((i * 13) % 38) - 19 + Math.sin(t * 3 + i) * 2);
        const y = Math.round(3 + p * 44);
        pb.rect(x, y, 2, 2, i % 3 === 0 ? C : W);
      }
      break;
    }
    case "leaves":
    case "petals": {
      const col1 = fxName === "leaves" ? V : M;
      const col2 = fxName === "leaves" ? pal.VD : Y;
      for (let i = 0; i < 6; i++) {
        const p = (t * 0.75 + i * 0.17) % 1;
        const x = Math.round(cx + (i - 2.5) * 7 + Math.sin(t * 4 + i) * 4);
        const y = Math.round(6 + p * 34);
        pb.rect(x, y, 3, 2, i % 2 ? col1 : col2);
        pb.px(x + 1, y - 1, col1);
      }
      break;
    }
    case "notes": {
      const cols = [M, C, Y];
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.75 + i * 0.33) % 1;
        const x = Math.round(cx + (i - 1) * 12 + Math.sin(t * 4 + i) * 2);
        const y = Math.round(cy + 4 - p * 14);
        stampSprite(pb, x, y, NOTE_6, { X: cols[i % 3] });
      }
      break;
    }
    case "rainbow": {
      const cols = [R, OR, Y, V, C, M];
      for (let r = 0; r < cols.length; r++) {
        const rad = 18 - r;
        for (let aDeg = 195; aDeg <= 345; aDeg += 6) {
          const radA = (aDeg * Math.PI) / 180;
          pb.px(Math.round(cx + Math.cos(radA) * rad), Math.round(cy + 6 + Math.sin(radA) * rad * 0.75), cols[r]);
        }
      }
      break;
    }
    case "halo": {
      const hy = Math.round(cy - 10 + Math.sin(t * 5) * 1);
      for (let aDeg = 0; aDeg < 360; aDeg += 10) {
        const radA = (aDeg * Math.PI) / 180;
        const hx = Math.round(cx + Math.cos(radA) * 9);
        const yy = Math.round(hy + Math.sin(radA) * 2.5);
        pb.px(hx, yy, Y);
        pb.px(hx, yy - 1, W);
      }
      break;
    }
    case "lightbulb": {
      const by = Math.round(cy - 7 + Math.sin(t * 7) * 1);
      pb.ellipse(cx, by, 4, 4, Y);
      pb.rect(cx - 1, by - 2, 2, 2, W);
      pb.rect(cx - 2, by + 4, 4, 2, G);
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3 + t * 0.5;
        pb.line(Math.round(cx + Math.cos(ang) * 6), Math.round(by + Math.sin(ang) * 6), Math.round(cx + Math.cos(ang) * 8), Math.round(by + Math.sin(ang) * 8), Y);
      }
      break;
    }
    case "question": {
      const qy = Math.round(cy - 8 + Math.sin(t * 6) * 1.5);
      pb.rect(cx - 2, qy - 4, 5, 2, Y);
      pb.rect(cx + 2, qy - 2, 2, 3, Y);
      pb.rect(cx, qy + 1, 2, 2, Y);
      pb.rect(cx, qy + 4, 2, 2, W);
      break;
    }
    case "exclaim": {
      const ey = Math.round(cy - 8 + Math.sin(t * 10) * 1);
      pb.rect(cx - 1, ey - 5, 3, 7, R);
      pb.rect(cx - 1, ey + 4, 3, 2, Y);
      pb.px(cx, ey - 4, W);
      break;
    }
    case "check": {
      const ky = Math.round(cy - 6);
      pb.ellipse(cx, ky, 5, 5, V);
      pb.line(cx - 3, ky, cx - 1, ky + 2, W);
      pb.line(cx - 1, ky + 2, cx + 3, ky - 2, W);
      break;
    }
    case "zzz": {
      for (let i = 0; i < 3; i++) {
        const p = (t * 0.6 + i * 0.33) % 1;
        const zx = Math.round(cx + 5 + i * 4);
        const zy = Math.round(cy + 2 - p * 14);
        pb.rect(zx, zy, 4, 1, C);
        pb.line(zx + 3, zy + 1, zx, zy + 3, C);
        pb.rect(zx, zy + 3, 4, 1, W);
      }
      break;
    }
    case "ghost": {
      const gy = Math.round(cy - 4 - ((t * 5) % 8));
      const gx = Math.round(cx + Math.sin(t * 5) * 3);
      pb.ellipse(gx, gy, 4.5, 5, W);
      pb.rect(gx - 4, gy, 9, 5, W);
      pb.px(gx - 2, gy - 1, E);
      pb.px(gx + 2, gy - 1, E);
      pb.rect(gx - 1, gy + 2, 2, 2, C);
      break;
    }
    case "zap": {
      const flick = Math.floor(t * 16) % 2;
      for (let s = -1; s <= 1; s += 2) {
        const zx = cx + s * (12 + flick * 2);
        const zy = cy + 2;
        pb.line(zx, zy - 6, zx - s * 3, zy, Y);
        pb.line(zx - s * 3, zy, zx + s * 2, zy, W);
        pb.line(zx + s * 2, zy, zx - s * 2, zy + 7, Y);
      }
      break;
    }
    case "radar": {
      const r1 = Math.round(4 + ((t * 14) % 12));
      for (let aDeg = 200; aDeg <= 340; aDeg += 12) {
        const radA = (aDeg * Math.PI) / 180;
        pb.px(Math.round(cx + Math.cos(radA) * r1), Math.round(cy + Math.sin(radA) * r1), C);
      }
      break;
    }
    case "soundwave": {
      for (let k = 0; k < 2; k++) {
        const r = Math.round(6 + ((t * 14 + k * 6) % 12));
        for (let aDeg = -45; aDeg <= 45; aDeg += 12) {
          const radA = (aDeg * Math.PI) / 180;
          pb.px(Math.round(cx + 4 + Math.cos(radA) * r), Math.round(cy + Math.sin(radA) * r), k ? Y : C);
        }
      }
      break;
    }
    case "laser": {
      const lx = Math.round(cx + 6);
      const ly = Math.round(cy + 14);
      pb.rect(lx, ly, 16, 2, R);
      pb.rect(lx, ly, 16, 1, W);
      break;
    }
    case "glint": {
      const gx = Math.round(cx + Math.sin(t * 6) * 4);
      const gy = Math.round(cy + 4);
      pb.line(gx - 6, gy, gx + 6, gy, W);
      pb.line(gx, gy - 6, gx, gy + 6, W);
      pb.rect(gx - 1, gy - 1, 3, 3, Y);
      break;
    }
    case "aura": {
      for (let i = 0; i < 8; i++) {
        const p = (t * 1.4 + i * 0.125) % 1;
        const ax = Math.round(cx + (i - 3.5) * 4);
        const ay = Math.round(52 - p * 34);
        pb.rect(ax, ay, 2, 5, i % 2 ? Y : C);
      }
      break;
    }
    case "musicbars": {
      const cols = [C, M, Y, V];
      for (let i = 0; i < 4; i++) {
        const h = 3 + Math.round(Math.abs(Math.sin(t * 9 + i * 1.2)) * 7);
        pb.rect(cx - 10 + i * 6, cy + 2 - h, 4, h, cols[i]);
      }
      break;
    }
    case "code": {
      for (let i = 0; i < 6; i++) {
        const p = (t * 1.1 + i * 0.17) % 1;
        const bx = Math.round(cx + (i - 2.5) * 6);
        const by = Math.round(cy + 12 - p * 22);
        if (i % 2 === 0) {
          pb.rect(bx, by, 3, 4, V);
          pb.px(bx + 1, by + 1, E);
        } else {
          pb.rect(bx + 1, by, 2, 4, C);
        }
      }
      break;
    }
    case "sweat": {
      for (let i = 0; i < 3; i++) {
        const p = (t * 1.6 + i * 0.33) % 1;
        const sx = Math.round(cx + 12 + p * 7);
        const sy = Math.round(cy - 2 + i * 4 - Math.sin(p * Math.PI) * 5);
        pb.rect(sx, sy, 2, 3, C);
        pb.px(sx, sy, W);
      }
      break;
    }
  }
}
