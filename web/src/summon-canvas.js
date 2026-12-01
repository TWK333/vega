import { SUMMON_TIMELINE } from "./summon-fx.js";

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  const x = clamp01(t);
  return 1 - (1 - x) ** 3;
}

function easeInOutCubic(t) {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - ((-2 * x + 2) ** 3) / 2;
}

function easeInQuart(t) {
  const x = clamp01(t);
  return x * x * x * x;
}

function hexToRgb(hex) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex || "") ? hex : "#3878fb";
  return [
    Number.parseInt(clean.slice(1, 3), 16),
    Number.parseInt(clean.slice(3, 5), 16),
    Number.parseInt(clean.slice(5, 7), 16),
  ];
}

function rgba(rgb, alpha) {
  return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${clamp01(alpha).toFixed(4)})`;
}

function mixRgb(a, b, t) {
  const k = clamp01(t);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

const BLUE_CORE = [222, 248, 255];
const BLUE_GLOW = [90, 198, 255];
const BLUE_DEEP = [64, 114, 255];

const VIOLET_CORE = [252, 224, 255];
const VIOLET_GLOW = [198, 112, 255];
const VIOLET_DEEP = [128, 56, 255];

const GOLD_CORE = [255, 252, 226];
const GOLD_GLOW = [255, 212, 78];
const GOLD_DEEP = [255, 132, 22];

/** Draw a crisp Genshin-style 4-point Primogem diamond star. */
function drawFourPointStar(ctx, x, y, outerR, innerR, rotation = 0) {
  ctx.save();
  ctx.translate(x, y);
  if (rotation) ctx.rotate(rotation);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Draw a jagged electric lightning arc radiating from (x, y). */
function drawLightningArc(ctx, x, y, angle, length, seed, color, alpha, width = 2) {
  ctx.save();
  ctx.strokeStyle = rgba(color, alpha);
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x, y);
  const steps = 6;
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  for (let i = 1; i <= steps; i++) {
    const f = i / steps;
    const jitter = i === steps ? 0 : Math.sin(seed * 19.3 + i * 7.7) * (length * 0.14) * (1 - f * 0.4);
    const px = x + Math.cos(angle) * length * f + nx * jitter;
    const py = y + Math.sin(angle) * length * f + ny * jitter;
    ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

/**
 * Evaluate the hero meteor's 2D screen position and 3D zoom scale across the wish flight:
 * - 0..0.52 (Act 1 + Tease): graceful upward-right soaring arc across the twilight cloud sea
 * - 0.52..1.0 (Act 2 Gold Dive): whips downward and plunges straight toward the camera at center!
 */
function heroMeteorAt(progress, w, h) {
  const p = clamp01(progress);
  if (p <= 0.56) {
    const t = easeOutCubic(p / 0.56);
    // Cubic Bezier soaring from left sky up-right with smooth downward exit tangent
    const x0 = w * 0.03, y0 = h * 0.34;
    const x1 = w * 0.24, y1 = h * 0.06;
    const x2 = w * 0.58, y2 = h * 0.05;
    const x3 = w * 0.74, y3 = h * 0.24;
    const u = 1 - t;
    const x = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
    const y = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
    return { x, y, depthScale: lerp(0.75, 1.16, t) };
  }
  const t = (p - 0.56) / 0.44;
  const eased = easeInOutCubic(t);
  // Matches the exact exit tangent of Act 1, sweeping gracefully into a direct camera plunge
  const x0 = w * 0.74, y0 = h * 0.24;
  const x1 = w * 0.88, y1 = h * 0.41;
  const x2 = w * 0.70, y2 = h * 0.58;
  const x3 = w * 0.50, y3 = h * 0.48;
  const u = 1 - eased;
  const x = u * u * u * x0 + 3 * u * u * eased * x1 + 3 * u * eased * eased * x2 + eased * eased * eased * x3;
  const y = u * u * u * y0 + 3 * u * u * eased * y1 + 3 * u * eased * eased * y2 + eased * eased * eased * y3;
  const depthScale = 1.16 + easeInQuart(t) * 3.35;
  return { x, y, depthScale };
}

/**
 * Compute current meteor RGB palette: Blue -> Electric Violet Tease -> Blazing 5-Star Gold!
 */
function meteorColorsAt(elapsedMs) {
  const teaseBlend = clamp01((elapsedMs - SUMMON_TIMELINE.TEASE_START) / 110);
  const goldBlend = clamp01((elapsedMs - SUMMON_TIMELINE.GOLD_START) / 90);
  const core = mixRgb(mixRgb(BLUE_CORE, VIOLET_CORE, teaseBlend), GOLD_CORE, goldBlend);
  const glow = mixRgb(mixRgb(BLUE_GLOW, VIOLET_GLOW, teaseBlend), GOLD_GLOW, goldBlend);
  const deep = mixRgb(mixRgb(BLUE_DEEP, VIOLET_DEEP, teaseBlend), GOLD_DEEP, goldBlend);
  return { core, glow, deep, teaseBlend, goldBlend };
}

/**
 * Create a 60fps HTML5 Canvas 2D renderer inspired by Genshin Impact's 5-star wish cinematic:
 * 3D parallax parting cloud sea, warp starfield, meteor shower formation, purple-to-gold ignition
 * with lightning arcs, double-helix comet plasma tail, anamorphic lens-flare ghosts, camera dive,
 * Primogem starburst impact, and diagonal silhouette light slashes.
 */
export function createSummonCanvas(canvas, { accentHex = "#3878fb", reducedMotion = false } = {}) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { render() {}, resize() {}, triggerBurst() {}, reset() {}, dispose() {} };

  const accentRgb = hexToRgb(accentHex);
  let width = 1280;
  let height = 720;
  let dpr = 1;

  // 3D warp starfield (z in 0.1..1.0 flying toward viewer)
  const warpStars = Array.from({ length: 130 }, (_, i) => ({
    ax: (((i * 73.13 + 17.7) % 100) / 100 - 0.5) * 2.1,
    ay: (((i * 41.89 + 9.3) % 100) / 100 - 0.5) * 2.1,
    z: ((i * 29.7) % 100) / 100 + 0.08,
    size: 0.7 + ((i * 19) % 10) * 0.2,
    phase: (i * 1.37) % (Math.PI * 2),
    sparkle: i % 8 === 0,
  }));

  // Multi-lobe volumetric cloud banks in 3 parallax layers
  const cloudBanks = Array.from({ length: 14 }, (_, i) => {
    const layer = i % 3; // 0 = far horizon, 1 = mid, 2 = foreground parting sides
    const side = i % 2 === 0 ? -1 : 1;
    const lobes = Array.from({ length: 5 }, (_, k) => ({
      ox: (k - 2) * (0.28 + (k % 2) * 0.08),
      oy: -Math.cos((k - 2) * 0.65) * 0.22 + (k % 2) * 0.08,
      r: 0.44 + (1 - Math.abs(k - 2) * 0.22) * 0.34,
    }));
    return {
      baseX: layer === 2 ? (side < 0 ? 0.14 : 0.86) : (i / 14) * 1.25 - 0.12,
      baseY: layer === 0 ? 0.62 + (i % 3) * 0.04 : layer === 1 ? 0.72 + (i % 3) * 0.05 : 0.82 + (i % 2) * 0.06,
      scale: layer === 0 ? 0.18 : layer === 1 ? 0.24 : 0.31,
      side,
      layer,
      drift: (0.006 + layer * 0.005) * (i % 2 === 0 ? 1 : -0.7),
      lobes,
    };
  });

  // Companion meteor shower formation (7 cyan-blue shooting stars streaking in Act 1)
  const showerStars = [
    { startMs: 40, durMs: 1220, x0: 0.02, y0: 0.14, x1: 0.66, y1: 0.34, scale: 0.62 },
    { startMs: 160, durMs: 1180, x0: 0.12, y0: 0.04, x1: 0.78, y1: 0.28, scale: 0.56 },
    { startMs: 280, durMs: 1260, x0: -0.02, y0: 0.42, x1: 0.54, y1: 0.56, scale: 0.5 },
    { startMs: 430, durMs: 1140, x0: 0.20, y0: 0.02, x1: 0.84, y1: 0.24, scale: 0.48 },
    { startMs: 560, durMs: 1160, x0: 0.06, y0: 0.24, x1: 0.72, y1: 0.44, scale: 0.58 },
    { startMs: 720, durMs: 1120, x0: 0.16, y0: 0.10, x1: 0.82, y1: 0.36, scale: 0.46 },
    { startMs: 900, durMs: 1080, x0: 0.00, y0: 0.32, x1: 0.64, y1: 0.52, scale: 0.52 },
  ];

  // Radial anime speed lines for the golden dive
  const speedLines = Array.from({ length: 44 }, (_, i) => ({
    angle: (Math.PI * 2 * i) / 44 + ((i * 17) % 10) * 0.012,
    inner: 0.16 + ((i * 13) % 10) * 0.032,
    len: 0.26 + ((i * 23) % 10) * 0.036,
    width: 1.0 + (i % 3) * 0.8,
    phase: (i * 0.73) % 1,
  }));

  let particles = [];
  let shards = [];
  let teaseBurstFired = false;
  let goldBurstFired = false;
  let impactBurstFired = false;
  let lastRenderMs = 0;

  function resize() {
    const rect = canvas.getBoundingClientRect();
    width = Math.max(320, Math.round(rect.width || window.innerWidth || 1280));
    height = Math.max(240, Math.round(rect.height || window.innerHeight || 720));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function spawnParticle(p) {
    if (particles.length > 340) particles.shift();
    particles.push(p);
  }

  function spawnTeaseBurst(x, y) {
    for (let i = 0; i < 28; i++) {
      const angle = (Math.PI * 2 * i) / 28 + (Math.random() - 0.5) * 0.2;
      const speed = 90 + Math.random() * 210;
      spawnParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 1.8 + Math.random() * 3.6,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.25,
        rgb: Math.random() > 0.35 ? VIOLET_GLOW : VIOLET_CORE,
        star: Math.random() > 0.4,
        drag: 0.93,
      });
    }
  }

  function spawnGoldIgnitionBurst(x, y) {
    for (let i = 0; i < 64; i++) {
      const angle = (Math.PI * 2 * i) / 64 + (Math.random() - 0.5) * 0.18;
      const speed = 150 + Math.random() * 420;
      spawnParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2.2 + Math.random() * 5.8,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.55,
        rgb: Math.random() > 0.35 ? GOLD_GLOW : GOLD_CORE,
        star: Math.random() > 0.35,
        drag: 0.94,
      });
    }
  }

  function spawnImpactBurst(x, y) {
    for (let i = 0; i < 96; i++) {
      const angle = (Math.PI * 2 * i) / 96 + (Math.random() - 0.5) * 0.2;
      const startR = 32 + Math.random() * 56;
      const speed = 280 + Math.random() * 580;
      const pick = Math.random();
      spawnParticle({
        x: x + Math.cos(angle) * startR,
        y: y + Math.sin(angle) * startR,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2.0 + Math.random() * 5.0,
        life: 0,
        maxLife: 0.58 + Math.random() * 0.72,
        rgb: pick < 0.55 ? GOLD_GLOW : pick < 0.82 ? GOLD_CORE : accentRgb,
        star: Math.random() > 0.3,
        drag: 0.94,
      });
    }
    // Luminous prism shards streaking out from the starburst
    shards = Array.from({ length: 28 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 28 + (Math.random() - 0.5) * 0.16;
      return {
        x: x + Math.cos(angle) * 40,
        y: y + Math.sin(angle) * 40,
        vx: Math.cos(angle) * (420 + Math.random() * 520),
        vy: Math.sin(angle) * (420 + Math.random() * 520),
        angle,
        len: 16 + Math.random() * 28,
        wid: 3 + Math.random() * 4.5,
        life: 0,
        maxLife: 0.52 + Math.random() * 0.35,
        rgb: i % 3 === 0 ? accentRgb : i % 2 === 0 ? GOLD_CORE : GOLD_GLOW,
      };
    });
  }

  function reset() {
    particles = [];
    shards = [];
    teaseBurstFired = false;
    goldBurstFired = false;
    impactBurstFired = false;
    lastRenderMs = 0;
  }

  function triggerBurst() {
    spawnImpactBurst(width * 0.5, height * 0.48);
  }

  function drawSky(elapsedMs) {
    const { teaseBlend, goldBlend } = meteorColorsAt(elapsedMs);
    const revealBlend = clamp01((elapsedMs - SUMMON_TIMELINE.SILHOUETTE_AT) / 520);

    // Rich Genshin twilight indigo -> royal blue -> sunlit cerulean/gold cloud horizon
    const topBlue = [5, 13, 38];
    const midBlue = [18, 44, 102];
    const botBlue = [64, 118, 198];

    const topGold = [12, 16, 44];
    const midGold = [54, 42, 74];
    const botGold = [184, 114, 42];

    const topRev = [6, 11, 28];
    const midRev = mixRgb([15, 25, 56], accentRgb, 0.18);
    const botRev = [9, 16, 36];

    const topC = mixRgb(mixRgb(mixRgb(topBlue, [24, 14, 58], teaseBlend * 0.65), topGold, goldBlend), topRev, revealBlend);
    const midC = mixRgb(mixRgb(mixRgb(midBlue, [64, 34, 128], teaseBlend * 0.55), midGold, goldBlend), midRev, revealBlend);
    const botC = mixRgb(mixRgb(mixRgb(botBlue, [122, 64, 194], teaseBlend * 0.45), botGold, goldBlend), botRev, revealBlend);

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, rgba(topC, 1));
    grad.addColorStop(0.56, rgba(midC, 1));
    grad.addColorStop(1, rgba(botC, 1));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Horizon backlit glow (cyan-silver in Act 1, blazing sunrise-gold in Act 2!)
    const hGlowY = height * (0.78 - goldBlend * 0.16);
    const hGlowR = Math.max(width, height) * (0.62 + goldBlend * 0.18);
    const hGrad = ctx.createRadialGradient(width * 0.5, hGlowY, 10, width * 0.5, hGlowY, hGlowR);
    const hColor = revealBlend > 0.25
      ? mixRgb(GOLD_GLOW, accentRgb, 0.52)
      : mixRgb(mixRgb([124, 206, 255], [208, 134, 255], teaseBlend), [255, 202, 92], goldBlend);
    hGrad.addColorStop(0, rgba(hColor, revealBlend > 0.25 ? 0.22 : 0.32 + goldBlend * 0.24));
    hGrad.addColorStop(0.5, rgba(hColor, 0.08));
    hGrad.addColorStop(1, rgba(hColor, 0));
    ctx.fillStyle = hGrad;
    ctx.fillRect(0, 0, width, height);
  }

  function drawWarpStarsAndConstellation(elapsedMs, dtSec) {
    const cx = width * 0.5;
    const cy = height * 0.46;
    const diveFactor = elapsedMs < SUMMON_TIMELINE.IMPACT_AT
      ? clamp01((elapsedMs - SUMMON_TIMELINE.GOLD_START) / (SUMMON_TIMELINE.IMPACT_AT - SUMMON_TIMELINE.GOLD_START))
      : 0;
    const speed = reducedMotion
      ? 0
      : elapsedMs < SUMMON_TIMELINE.GOLD_START
        ? 0.09
        : elapsedMs < SUMMON_TIMELINE.IMPACT_AT
          ? 0.22 + diveFactor * 1.45
          : 0.025;

    // Subtle Vega constellation wireframe
    ctx.save();
    const constAlpha = elapsedMs >= SUMMON_TIMELINE.REVEAL_AT ? 0.11 : 0.075 * (1 - diveFactor * 0.7);
    ctx.strokeStyle = `rgba(205, 232, 255, ${constAlpha.toFixed(3)})`;
    ctx.lineWidth = 1;
    const shapes = [
      [[0.14, 0.20], [0.23, 0.14], [0.30, 0.23], [0.24, 0.30], [0.14, 0.20], [0.09, 0.34]],
      [[0.73, 0.15], [0.83, 0.21], [0.90, 0.14], [0.81, 0.30], [0.73, 0.15]],
    ];
    for (const poly of shapes) {
      ctx.beginPath();
      poly.forEach(([px, py], idx) => {
        if (idx === 0) ctx.moveTo(px * width, py * height);
        else ctx.lineTo(px * width, py * height);
      });
      ctx.stroke();
    }
    ctx.restore();

    const tSec = elapsedMs * 0.001;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const s of warpStars) {
      const prevZ = s.z;
      if (speed > 0) {
        s.z -= speed * dtSec;
        if (s.z <= 0.06) s.z += 0.96;
      }
      const x = cx + (s.ax / s.z) * width * 0.48;
      const y = cy + (s.ay / s.z) * height * 0.48;
      if (x < -40 || x > width + 40 || y < -40 || y > height + 40) continue;

      const depthAlpha = clamp01((1.05 - s.z) * 1.2);
      const twinkle = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(tSec * 2.4 + s.phase));

      if (diveFactor > 0.08 && prevZ > s.z) {
        // Stretch stars into dramatic 3D warp streaks during golden plunge!
        const streakZ = Math.min(1.1, s.z + 0.04 + diveFactor * 0.18);
        const px = cx + (s.ax / streakZ) * width * 0.48;
        const py = cy + (s.ay / streakZ) * height * 0.48;
        const col = mixRgb([210, 238, 255], GOLD_CORE, diveFactor);
        ctx.strokeStyle = rgba(col, depthAlpha * (0.38 + diveFactor * 0.5));
        ctx.lineWidth = Math.max(0.8, s.size * (1.2 - s.z * 0.6));
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(px, py);
        ctx.stroke();
      } else if (s.sparkle) {
        ctx.fillStyle = `rgba(255, 246, 214, ${(depthAlpha * twinkle * 0.85).toFixed(3)})`;
        drawFourPointStar(ctx, x, y, s.size * 3.0, s.size * 0.58, tSec * 0.3);
      } else {
        ctx.fillStyle = `rgba(225, 240, 255, ${(depthAlpha * twinkle * 0.78).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.6, s.size * (1.05 - s.z * 0.45)), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** Multi-lobe volumetric cloud sea with dynamic blue/violet/gold rim-lighting & parting zoom! */
  function drawVolumetricClouds(elapsedMs) {
    const revealFade = 1 - clamp01((elapsedMs - SUMMON_TIMELINE.SILHOUETTE_AT) / 520) * 0.82;
    if (revealFade <= 0.02) return;

    const { teaseBlend, goldBlend } = meteorColorsAt(elapsedMs);
    const diveFactor = elapsedMs < SUMMON_TIMELINE.IMPACT_AT
      ? clamp01((elapsedMs - SUMMON_TIMELINE.GOLD_START) / (SUMMON_TIMELINE.IMPACT_AT - SUMMON_TIMELINE.GOLD_START))
      : 1;
    const tSec = elapsedMs * 0.001;

    // Cloud base shadow vs glowing backlit top rim
    const bodyColor = mixRgb(mixRgb([36, 68, 134], [76, 44, 136], teaseBlend * 0.6), [118, 66, 28], goldBlend);
    const rimColor = mixRgb(mixRgb([166, 224, 255], [226, 152, 255], teaseBlend * 0.7), [255, 224, 126], goldBlend);

    // Subtle upward golden cloud-break light shafts during golden plunge
    if (goldBlend > 0.08 && elapsedMs < SUMMON_TIMELINE.SILHOUETTE_AT) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const shafts = 7;
      for (let i = 0; i < shafts; i++) {
        const sx = width * (0.12 + (i / (shafts - 1)) * 0.76);
        const tilt = (i - 3) * width * 0.09;
        const grad = ctx.createLinearGradient(sx, height, sx + tilt, height * 0.16);
        grad.addColorStop(0, rgba(GOLD_GLOW, 0.18 * goldBlend * revealFade));
        grad.addColorStop(0.55, rgba(GOLD_CORE, 0.07 * goldBlend * revealFade));
        grad.addColorStop(1, rgba(GOLD_CORE, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(sx - 28, height);
        ctx.lineTo(sx + 28, height);
        ctx.lineTo(sx + tilt + 72, height * 0.12);
        ctx.lineTo(sx + tilt - 72, height * 0.12);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.save();
    for (const bank of cloudBanks) {
      // Clouds part outward & push downward as the camera dives through them!
      const partX = bank.side * diveFactor * (0.12 + bank.layer * 0.16);
      const partY = diveFactor * (0.06 + bank.layer * 0.12);
      const zoom = 1 + diveFactor * (0.18 + bank.layer * 0.28);

      const bx = ((((bank.baseX + tSec * bank.drift) % 1.4) + 1.4) % 1.4 - 0.2 + partX) * width;
      const by = (bank.baseY + partY) * height;
      const unit = Math.min(width, height) * bank.scale * zoom;
      const layerAlpha = (0.28 + bank.layer * 0.11) * revealFade;

      for (const lobe of bank.lobes) {
        const lx = bx + lobe.ox * unit;
        const ly = by + lobe.oy * unit;
        const r = lobe.r * unit;

        // Backlit rim highlight slightly above each cumulus puff
        const rimGrad = ctx.createRadialGradient(lx, ly - r * 0.22, r * 0.08, lx, ly, r * 1.06);
        rimGrad.addColorStop(0, rgba(rimColor, layerAlpha * (0.68 + goldBlend * 0.35)));
        rimGrad.addColorStop(0.5, rgba(rimColor, layerAlpha * 0.26));
        rimGrad.addColorStop(1, rgba(rimColor, 0));
        ctx.fillStyle = rimGrad;
        ctx.beginPath();
        ctx.arc(lx, ly, r * 1.06, 0, Math.PI * 2);
        ctx.fill();

        // Soft shaded cumulus body slightly lower
        const bodyGrad = ctx.createRadialGradient(lx, ly + r * 0.14, r * 0.08, lx, ly + r * 0.14, r * 0.96);
        bodyGrad.addColorStop(0, rgba(bodyColor, layerAlpha * 0.92));
        bodyGrad.addColorStop(0.6, rgba(bodyColor, layerAlpha * 0.42));
        bodyGrad.addColorStop(1, rgba(bodyColor, 0));
        ctx.fillStyle = bodyGrad;
        ctx.beginPath();
        ctx.arc(lx, ly + r * 0.14, r * 0.96, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** Companion shooting-star shower streaking across the sky in Act 1. */
  function drawMeteorShower(elapsedMs) {
    if (elapsedMs >= SUMMON_TIMELINE.IMPACT_AT) return;
    const fadeOut = 1 - clamp01((elapsedMs - SUMMON_TIMELINE.GOLD_START) / 480);
    if (fadeOut <= 0.02) return;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const sat of showerStars) {
      const p = (elapsedMs - sat.startMs) / sat.durMs;
      if (p < 0 || p > 1) continue;
      const eased = easeOutCubic(p);
      const x = lerp(sat.x0, sat.x1, eased) * width;
      const y = lerp(sat.y0, sat.y1, eased) * height - Math.sin(eased * Math.PI) * height * 0.06;
      const tp = Math.max(0, eased - 0.2);
      const tx = lerp(sat.x0, sat.x1, tp) * width;
      const ty = lerp(sat.y0, sat.y1, tp) * height - Math.sin(tp * Math.PI) * height * 0.06;
      const alpha = Math.sin(p * Math.PI) * fadeOut;

      const grad = ctx.createLinearGradient(x, y, tx, ty);
      grad.addColorStop(0, rgba(BLUE_CORE, 0.95 * alpha));
      grad.addColorStop(0.4, rgba(BLUE_GLOW, 0.6 * alpha));
      grad.addColorStop(1, rgba(BLUE_DEEP, 0));
      ctx.strokeStyle = grad;
      ctx.lineWidth = 4.2 * sat.scale;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      ctx.fillStyle = rgba(BLUE_CORE, 0.95 * alpha);
      drawFourPointStar(ctx, x, y, 10 * sat.scale, 2.2 * sat.scale, p * 2.5);
    }
    ctx.restore();
  }

  /** Radial anime speed lines around the screen perimeter during the golden camera dive! */
  function drawDiveSpeedLines(elapsedMs) {
    if (elapsedMs < SUMMON_TIMELINE.GOLD_START || elapsedMs > SUMMON_TIMELINE.IMPACT_AT + 120) return;
    const dive = clamp01((elapsedMs - SUMMON_TIMELINE.GOLD_START) / (SUMMON_TIMELINE.IMPACT_AT - SUMMON_TIMELINE.GOLD_START));
    const cx = width * 0.5;
    const cy = height * 0.48;
    const maxR = Math.hypot(width, height) * 0.68;
    const tSec = elapsedMs * 0.004;

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const line of speedLines) {
      const cycle = (line.phase + tSec * (1.2 + dive * 2.2)) % 1;
      const r0 = maxR * (line.inner + cycle * 0.14);
      const r1 = maxR * Math.min(1.05, line.inner + line.len + cycle * 0.26);
      const x0 = cx + Math.cos(line.angle) * r0;
      const y0 = cy + Math.sin(line.angle) * r0;
      const x1 = cx + Math.cos(line.angle) * r1;
      const y1 = cy + Math.sin(line.angle) * r1;
      const alpha = (0.14 + dive * 0.46) * Math.sin(cycle * Math.PI);
      const grad = ctx.createLinearGradient(x0, y0, x1, y1);
      grad.addColorStop(0, rgba(GOLD_CORE, 0));
      grad.addColorStop(0.45, rgba(GOLD_GLOW, alpha));
      grad.addColorStop(1, rgba(GOLD_CORE, alpha * 0.4));
      ctx.strokeStyle = grad;
      ctx.lineWidth = line.width * (0.8 + dive * 0.9);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Hero wish meteor: soaring arc -> purple tease crackle -> blazing gold camera-dive + double-helix tail + lens flares! */
  function drawMainMeteor(elapsedMs) {
    if (elapsedMs > SUMMON_TIMELINE.IMPACT_AT + 90) return;

    const progress = clamp01(elapsedMs / SUMMON_TIMELINE.IMPACT_AT);
    const { core, glow, deep, teaseBlend, goldBlend } = meteorColorsAt(elapsedMs);
    const head = heroMeteorAt(progress, width, height);

    if (!teaseBurstFired && elapsedMs >= SUMMON_TIMELINE.TEASE_START) {
      teaseBurstFired = true;
      spawnTeaseBurst(head.x, head.y);
    }
    if (!goldBurstFired && elapsedMs >= SUMMON_TIMELINE.GOLD_START) {
      goldBurstFired = true;
      spawnGoldIgnitionBurst(head.x, head.y);
    }

    // Continuous shimmering stardust & fiery embers off the comet head
    const spawnCount = goldBlend > 0.25 ? 7 : teaseBlend > 0.2 ? 5 : 4;
    for (let i = 0; i < spawnCount; i++) {
      const spread = (18 + goldBlend * 26) * Math.min(2.2, head.depthScale);
      spawnParticle({
        x: head.x + (Math.random() - 0.5) * spread,
        y: head.y + (Math.random() - 0.5) * spread,
        vx: (Math.random() - 0.5) * (95 + goldBlend * 90),
        vy: (Math.random() - 0.5) * (95 + goldBlend * 90),
        size: 1.5 + Math.random() * (goldBlend > 0.25 ? 5.0 : 3.2),
        life: 0,
        maxLife: 0.34 + Math.random() * 0.46,
        rgb: Math.random() > 0.38 ? glow : core,
        star: Math.random() > 0.45,
        drag: 0.945,
      });
    }

    // Dynamic camera shake: crisp jolt on gold ignition + intensifying rumble during dive!
    let shakeX = 0;
    let shakeY = 0;
    if (elapsedMs >= SUMMON_TIMELINE.GOLD_START) {
      const ignitionDecay = clamp01(1 - (elapsedMs - SUMMON_TIMELINE.GOLD_START) / 380);
      const diveRumble = clamp01((elapsedMs - (SUMMON_TIMELINE.IMPACT_AT - 550)) / 550);
      const mag = ignitionDecay * 10 + diveRumble * 9;
      shakeX = (Math.random() - 0.5) * mag;
      shakeY = (Math.random() - 0.5) * mag;
    }

    ctx.save();
    ctx.translate(shakeX, shakeY);
    ctx.globalCompositeOperation = "lighter";

    // Sample trail curve points for layered ribbon + spiraling double-helix plasma strands
    const trailSpan = goldBlend > 0.25 ? 0.38 : 0.28;
    const segments = 32;
    const pts = [];
    for (let i = 0; i <= segments; i++) {
      const f = i / segments;
      pts.push(heroMeteorAt(Math.max(0, progress - f * trailSpan), width, height));
    }

    for (let i = 0; i < segments; i++) {
      const f = i / segments;
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const fade = (1 - f) ** 1.55;
      const wScale = (0.85 + goldBlend * 0.85) * Math.min(2.4, p0.depthScale);

      // Outer atmospheric flame aura
      ctx.strokeStyle = rgba(deep, 0.32 * fade);
      ctx.lineWidth = (32 * fade + 3) * wScale;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      // Mid plasma ribbon
      ctx.strokeStyle = rgba(glow, 0.64 * fade);
      ctx.lineWidth = (14 * fade + 1.8) * wScale;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      // White-hot core filament
      ctx.strokeStyle = rgba(core, 0.94 * fade);
      ctx.lineWidth = (5 * fade + 0.9) * wScale;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }

    // Spiraling double-helix plasma strands wrapping around the comet tail!
    for (const sign of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i <= segments; i++) {
        const f = i / segments;
        const p = pts[i];
        const prev = pts[Math.max(0, i - 1)];
        const next = pts[Math.min(segments, i + 1)];
        const dx = next.x - prev.x;
        const dy = next.y - prev.y;
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len;
        const ny = dx / len;
        const amp = (1 - f) * (10 + goldBlend * 14) * Math.min(2.0, p.depthScale);
        const wave = Math.sin(f * 15 - elapsedMs * 0.022 + (sign < 0 ? Math.PI : 0)) * amp;
        const hx = p.x + nx * wave;
        const hy = p.y + ny * wave;
        if (i === 0) ctx.moveTo(hx, hy);
        else ctx.lineTo(hx, hy);
      }
      ctx.strokeStyle = rgba(core, 0.42 + goldBlend * 0.25);
      ctx.lineWidth = 2.2 + goldBlend * 1.4;
      ctx.stroke();
    }

    // Electric violet crackle during the brief 4-star tease!
    if (elapsedMs >= SUMMON_TIMELINE.TEASE_START && elapsedMs < SUMMON_TIMELINE.GOLD_START + 120) {
      const p = clamp01((elapsedMs - SUMMON_TIMELINE.TEASE_START) / 260);
      const bolts = 6;
      for (let b = 0; b < bolts; b++) {
        const ang = (Math.PI * 2 * b) / bolts + elapsedMs * 0.015;
        drawLightningArc(ctx, head.x, head.y, ang, 55 + p * 65, elapsedMs * 0.04 + b, VIOLET_CORE, 0.78 * (1 - goldBlend * 0.7), 2.1);
      }
    }

    // Iconic GOLDEN IGNITION shockwaves + golden lightning forks + Primogem flare!
    if (elapsedMs >= SUMMON_TIMELINE.GOLD_START && elapsedMs < SUMMON_TIMELINE.GOLD_START + 780) {
      const p = (elapsedMs - SUMMON_TIMELINE.GOLD_START) / 780;
      const r1 = easeOutCubic(p) * Math.min(width, height) * 0.46;
      const r2 = easeOutCubic(Math.max(0, p - 0.08)) * Math.min(width, height) * 0.34;
      const alpha = (1 - p) ** 1.4;

      ctx.strokeStyle = rgba(GOLD_CORE, alpha * 0.95);
      ctx.lineWidth = 5.5 * (1 - p) + 1;
      ctx.beginPath();
      ctx.arc(head.x, head.y, r1, 0, Math.PI * 2);
      ctx.stroke();

      if (r2 > 2) {
        ctx.strokeStyle = rgba(GOLD_DEEP, alpha * 0.72);
        ctx.lineWidth = 3 * (1 - p) + 1;
        ctx.beginPath();
        ctx.arc(head.x, head.y, r2, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (p < 0.58) {
        const fp = 1 - p / 0.58;
        ctx.fillStyle = rgba(GOLD_CORE, fp * 0.96);
        drawFourPointStar(ctx, head.x, head.y, 170 * fp + 32, 11 * fp + 2, p * 0.5);
        for (let b = 0; b < 8; b++) {
          const ang = (Math.PI * 2 * b) / 8 + p * 0.9;
          drawLightningArc(ctx, head.x, head.y, ang, 110 * fp + 40, elapsedMs * 0.05 + b * 3, GOLD_CORE, fp * 0.88, 2.4);
        }
      }
    }

    // Meteor head blazing core + halo (scales dynamically with 3D camera dive!)
    const headR = (28 + goldBlend * 26) * head.depthScale * (1 + Math.sin(elapsedMs * 0.03) * 0.05);
    const halo = ctx.createRadialGradient(head.x, head.y, 2, head.x, head.y, headR * 2.5);
    halo.addColorStop(0, "rgba(255, 255, 255, 1)");
    halo.addColorStop(0.2, rgba(core, 0.96));
    halo.addColorStop(0.52, rgba(glow, 0.56));
    halo.addColorStop(1, rgba(deep, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(head.x, head.y, headR * 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Cinema anamorphic horizontal streak
    const flareW = headR * (4.4 + goldBlend * 2.4);
    const flareH = 2.6 + goldBlend * 2.4;
    const flareGrad = ctx.createLinearGradient(head.x - flareW, head.y, head.x + flareW, head.y);
    flareGrad.addColorStop(0, rgba(glow, 0));
    flareGrad.addColorStop(0.5, rgba(core, 0.95));
    flareGrad.addColorStop(1, rgba(glow, 0));
    ctx.fillStyle = flareGrad;
    ctx.fillRect(head.x - flareW, head.y - flareH, flareW * 2, flareH * 2);

    // Anamorphic bokeh lens-flare ghosts along the optical axis through screen center
    const cx = width * 0.5;
    const cy = height * 0.48;
    const ghosts = [
      { t: -0.45, r: 18, a: 0.16 },
      { t: -0.9, r: 34, a: 0.11 },
      { t: 0.55, r: 14, a: 0.14 },
    ];
    for (const g of ghosts) {
      const gx = cx + (head.x - cx) * g.t;
      const gy = cy + (head.y - cy) * g.t;
      const gr = g.r * (0.8 + goldBlend * 0.6);
      const gGrad = ctx.createRadialGradient(gx, gy, gr * 0.4, gx, gy, gr);
      gGrad.addColorStop(0, rgba(glow, g.a * 0.4));
      gGrad.addColorStop(0.82, rgba(core, g.a));
      gGrad.addColorStop(1, rgba(core, 0));
      ctx.fillStyle = gGrad;
      ctx.beginPath();
      ctx.arc(gx, gy, gr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp rotating 4-point Primogem star head
    ctx.fillStyle = "rgba(255, 255, 255, 0.99)";
    drawFourPointStar(ctx, head.x, head.y, headR * 1.25, headR * 0.2, elapsedMs * 0.0032);
    ctx.fillStyle = rgba(core, 0.65);
    drawFourPointStar(ctx, head.x, head.y, headR * 0.85, headR * 0.16, elapsedMs * 0.0032 + Math.PI / 4);

    ctx.restore();
  }

  /** Blinding Primogem starburst, shockwaves, silhouette slashes & rotating reveal god-rays. */
  function drawImpactAndRevealStage(elapsedMs, dtSec) {
    if (elapsedMs < SUMMON_TIMELINE.IMPACT_AT) return;

    const cx = width * 0.5;
    const cy = height * 0.48;

    if (!impactBurstFired) {
      impactBurstFired = true;
      spawnImpactBurst(cx, cy);
    }

    const sinceImpact = elapsedMs - SUMMON_TIMELINE.IMPACT_AT;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";

    // Triple expanding shockwave rings
    if (sinceImpact < 1050) {
      const p = sinceImpact / 1050;
      const maxR = Math.hypot(width, height) * 0.68;
      const rings = [
        [0, 1.0, GOLD_CORE, 7],
        [0.07, 0.88, GOLD_GLOW, 4.5],
        [0.14, 0.76, accentRgb, 3],
      ];
      for (const [delay, scale, col, lw] of rings) {
        const rp = clamp01((p - delay) / (1 - delay));
        if (rp <= 0) continue;
        const alpha = (1 - rp) ** 1.45;
        ctx.strokeStyle = rgba(col, alpha * 0.92);
        ctx.lineWidth = lw * (1 - rp) + 1;
        ctx.beginPath();
        ctx.arc(cx, cy, easeOutCubic(rp) * maxR * scale, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Rotating celestial god-rays
    const rayAlpha = sinceImpact < 460
      ? easeOutCubic(sinceImpact / 460) * 0.4
      : 0.14;
    const rayCount = 16;
    const baseAngle = elapsedMs * 0.00018;
    const rayLen = Math.hypot(width, height) * 0.76;
    for (let i = 0; i < rayCount; i++) {
      const a = baseAngle + (i * Math.PI * 2) / rayCount;
      const spread = i % 2 === 0 ? 0.088 : 0.048;
      const rayColor = i % 3 === 0 ? accentRgb : GOLD_GLOW;
      const grad = ctx.createRadialGradient(cx, cy, 10, cx, cy, rayLen);
      grad.addColorStop(0, rgba(rayColor, rayAlpha));
      grad.addColorStop(0.55, rgba(rayColor, rayAlpha * 0.24));
      grad.addColorStop(1, rgba(rayColor, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, rayLen, a - spread, a + spread);
      ctx.closePath();
      ctx.fill();
    }

    // Giant 8-point Primogem starburst at impact peak
    if (sinceImpact < 560) {
      const sp = 1 - sinceImpact / 560;
      const starR = Math.min(width, height) * (0.34 + (1 - sp) * 0.48);
      ctx.fillStyle = rgba(GOLD_CORE, sp * 0.96);
      drawFourPointStar(ctx, cx, cy, starR, starR * 0.11, sinceImpact * 0.0007);
      ctx.fillStyle = rgba(GOLD_GLOW, sp * 0.72);
      drawFourPointStar(ctx, cx, cy, starR * 0.74, starR * 0.09, sinceImpact * 0.0007 + Math.PI / 4);
    }

    // Dramatic diagonal anime light slashes during the silhouette reveal beat!
    if (elapsedMs >= SUMMON_TIMELINE.SILHOUETTE_AT && elapsedMs < SUMMON_TIMELINE.REVEAL_AT + 320) {
      const sp = clamp01((elapsedMs - SUMMON_TIMELINE.SILHOUETTE_AT) / (SUMMON_TIMELINE.REVEAL_AT - SUMMON_TIMELINE.SILHOUETTE_AT + 320));
      const slashAlpha = Math.sin(sp * Math.PI) * 0.72;
      const slashes = [
        { ang: -0.34, offY: -height * 0.14, col: GOLD_CORE, h: 4.5 },
        { ang: -0.34, offY: height * 0.12, col: accentRgb, h: 3.5 },
        { ang: 0.26, offY: 0, col: GOLD_GLOW, h: 3.0 },
      ];
      for (const sl of slashes) {
        ctx.save();
        ctx.translate(cx, cy + sl.offY);
        ctx.rotate(sl.ang);
        const span = width * (0.7 + sp * 0.55);
        const grad = ctx.createLinearGradient(-span, 0, span, 0);
        grad.addColorStop(0, rgba(sl.col, 0));
        grad.addColorStop(0.5, rgba(sl.col, slashAlpha));
        grad.addColorStop(1, rgba(sl.col, 0));
        ctx.fillStyle = grad;
        ctx.fillRect(-span, -sl.h * 0.5, span * 2, sl.h);
        ctx.restore();
      }
    }

    // Update & render luminous prism shards
    if (shards.length) {
      const nextShards = [];
      for (const sh of shards) {
        sh.life += dtSec;
        if (sh.life >= sh.maxLife) continue;
        const drag = Math.pow(0.93, dtSec * 60);
        sh.vx *= drag;
        sh.vy *= drag;
        sh.x += sh.vx * dtSec;
        sh.y += sh.vy * dtSec;
        const p = sh.life / sh.maxLife;
        const alpha = (1 - p) ** 1.25;
        ctx.save();
        ctx.translate(sh.x, sh.y);
        ctx.rotate(sh.angle);
        ctx.fillStyle = rgba(sh.rgb, alpha * 0.92);
        ctx.beginPath();
        ctx.moveTo(sh.len * 0.6, 0);
        ctx.lineTo(0, sh.wid);
        ctx.lineTo(-sh.len * 0.6, 0);
        ctx.lineTo(0, -sh.wid);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        nextShards.push(sh);
      }
      shards = nextShards;
    }

    ctx.restore();
  }

  function updateAndDrawParticles(elapsedMs, dtSec) {
    // Ambient floating golden & accent-tinted stardust during reveal
    if (!reducedMotion && elapsedMs >= SUMMON_TIMELINE.REVEAL_AT && Math.random() < 0.42) {
      spawnParticle({
        x: Math.random() * width,
        y: height + 12,
        vx: (Math.random() - 0.5) * 20,
        vy: -(30 + Math.random() * 52),
        size: 1.6 + Math.random() * 3.8,
        life: 0,
        maxLife: 2.2 + Math.random() * 2.1,
        rgb: Math.random() > 0.34 ? GOLD_GLOW : accentRgb,
        star: Math.random() > 0.48,
        drag: 0.996,
      });
    }

    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const next = [];
    for (const p of particles) {
      p.life += dtSec;
      if (p.life >= p.maxLife) continue;
      const dragPow = Math.pow(p.drag, dtSec * 60);
      p.vx *= dragPow;
      p.vy *= dragPow;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      const progress = p.life / p.maxLife;
      const alpha = progress < 0.14 ? progress / 0.14 : (1 - progress) ** 1.3;
      const size = p.size * (1 - progress * 0.45);
      ctx.fillStyle = rgba(p.rgb, alpha * 0.92);
      if (p.star) {
        drawFourPointStar(ctx, p.x, p.y, size * 1.9, size * 0.42, p.life * 2.4);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.6, size), 0, Math.PI * 2);
        ctx.fill();
      }
      next.push(p);
    }
    particles = next;
    ctx.restore();
  }

  function render(elapsedMs) {
    const dtSec = lastRenderMs > 0 ? Math.min(0.05, Math.max(0.004, (elapsedMs - lastRenderMs) / 1000)) : 0.016;
    lastRenderMs = elapsedMs;

    drawSky(elapsedMs);
    drawWarpStarsAndConstellation(elapsedMs, dtSec);
    drawVolumetricClouds(elapsedMs);
    if (!reducedMotion) {
      drawMeteorShower(elapsedMs);
      drawDiveSpeedLines(elapsedMs);
      drawMainMeteor(elapsedMs);
    }
    drawImpactAndRevealStage(elapsedMs, dtSec);
    updateAndDrawParticles(elapsedMs, dtSec);
  }

  resize();

  return {
    render,
    resize,
    triggerBurst,
    reset,
    dispose() {
      particles = [];
      shards = [];
    },
  };
}
