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

function easeInOutQuad(t) {
  const x = clamp01(t);
  return x < 0.5 ? 2 * x * x : 1 - ((-2 * x + 2) ** 2) / 2;
}

function easeInCubic(t) {
  const x = clamp01(t);
  return x * x * x;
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

const BLUE_CORE = [165, 232, 255];
const BLUE_GLOW = [72, 166, 255];
const BLUE_DEEP = [54, 112, 255];

const GOLD_CORE = [255, 250, 214];
const GOLD_GLOW = [255, 206, 84];
const GOLD_DEEP = [255, 138, 28];

/** Draw a crisp Genshin-inspired 4-point diamond star centered at (x, y). */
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

/** Cubic Bezier point for the meteor flight curve. */
function meteorCurve(t, w, h) {
  const x0 = w * 0.04;
  const y0 = h * 0.12;
  const x1 = w * 0.34;
  const y1 = h * 0.04;
  const x2 = w * 0.78;
  const y2 = h * 0.34;
  const x3 = w * 0.5;
  const y3 = h * 0.48;
  const u = 1 - t;
  const x = u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3;
  const y = u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3;
  return { x, y };
}

/**
 * Create a 60fps HTML5 Canvas 2D renderer for the Genshin-style wish cinematic & reveal stage.
 * Automatically scales to devicePixelRatio and cleans up cleanly on dispose().
 */
export function createSummonCanvas(canvas, { accentHex = "#3878fb", reducedMotion = false } = {}) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return { render() {}, resize() {}, triggerBurst() {}, reset() {}, dispose() {} };

  const accentRgb = hexToRgb(accentHex);
  let width = 1280;
  let height = 720;
  let dpr = 1;

  // Deterministic-feeling rich starfield
  const stars = Array.from({ length: 110 }, (_, i) => ({
    x: ((i * 73.13 + 17.7) % 100) / 100,
    y: ((i * 41.89 + 9.3) % 100) / 100,
    size: 0.7 + ((i * 19) % 10) * 0.22,
    phase: (i * 1.37) % (Math.PI * 2),
    speed: 0.8 + ((i * 7) % 10) * 0.16,
    sparkle: i % 9 === 0,
  }));

  // Soft stylized cloud silhouettes drifting behind the wish meteor
  const clouds = Array.from({ length: 9 }, (_, i) => ({
    x: (i / 9) * 1.35 - 0.15,
    y: 0.56 + (i % 3) * 0.13 + ((i * 13) % 7) * 0.015,
    rx: 0.16 + (i % 4) * 0.055,
    ry: 0.055 + (i % 3) * 0.025,
    speed: 0.008 + (i % 3) * 0.005,
    alpha: 0.14 + (i % 4) * 0.04,
  }));

  // Companion background meteors (classic multi-star sky touch)
  const satellites = [
    { startMs: 120, durMs: 1050, x0: 0.14, y0: 0.04, x1: 0.62, y1: 0.34, scale: 0.52 },
    { startMs: 420, durMs: 1180, x0: 0.02, y0: 0.28, x1: 0.56, y1: 0.56, scale: 0.44 },
    { startMs: 880, durMs: 1150, x0: 0.24, y0: 0.02, x1: 0.74, y1: 0.36, scale: 0.48 },
  ];

  // Dynamic particle pool (comet sparks, impact explosion, ambient reveal stardust)
  let particles = [];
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
    if (particles.length > 260) particles.shift();
    particles.push(p);
  }

  function spawnGoldTurnBurst(x, y) {
    for (let i = 0; i < 42; i++) {
      const angle = (Math.PI * 2 * i) / 42 + (Math.random() - 0.5) * 0.22;
      const speed = 110 + Math.random() * 290;
      spawnParticle({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2.2 + Math.random() * 5.2,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.45,
        rgb: Math.random() > 0.35 ? GOLD_GLOW : GOLD_CORE,
        star: Math.random() > 0.45,
        drag: 0.94,
      });
    }
  }

  function spawnImpactBurst(x, y) {
    for (let i = 0; i < 72; i++) {
      const angle = (Math.PI * 2 * i) / 72 + (Math.random() - 0.5) * 0.25;
      const startR = 36 + Math.random() * 54;
      const speed = 260 + Math.random() * 520;
      const pick = Math.random();
      spawnParticle({
        x: x + Math.cos(angle) * startR,
        y: y + Math.sin(angle) * startR,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 2.0 + Math.random() * 4.8,
        life: 0,
        maxLife: 0.55 + Math.random() * 0.65,
        rgb: pick < 0.55 ? GOLD_GLOW : pick < 0.82 ? GOLD_CORE : accentRgb,
        star: Math.random() > 0.38,
        drag: 0.94,
      });
    }
  }

  function reset() {
    particles = [];
    goldBurstFired = false;
    impactBurstFired = false;
    lastRenderMs = 0;
  }

  function triggerBurst() {
    spawnImpactBurst(width * 0.5, height * 0.48);
  }

  function drawSky(elapsedMs) {
    const goldBlend = clamp01((elapsedMs - (SUMMON_TIMELINE.GOLD_START - 120)) / 520);
    const revealBlend = clamp01((elapsedMs - SUMMON_TIMELINE.SILHOUETTE_AT) / 480);

    const topC = mixRgb(mixRgb([4, 9, 24], [24, 15, 34], goldBlend), [7, 13, 30], revealBlend);
    const midC = mixRgb(mixRgb([13, 29, 66], [68, 39, 18], goldBlend), mixRgb([16, 28, 58], accentRgb, 0.16), revealBlend);
    const botC = mixRgb(mixRgb([26, 52, 108], [126, 74, 24], goldBlend), [10, 18, 38], revealBlend);

    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, rgba(topC, 1));
    grad.addColorStop(0.58, rgba(midC, 1));
    grad.addColorStop(1, rgba(botC, 1));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle cosmic nebula glow
    const nebX = width * (0.5 + Math.sin(elapsedMs * 0.00025) * 0.04);
    const nebY = height * 0.46;
    const nebRadius = Math.max(width, height) * 0.62;
    const nebGrad = ctx.createRadialGradient(nebX, nebY, 10, nebX, nebY, nebRadius);
    const nebColor = revealBlend > 0.2
      ? mixRgb(GOLD_GLOW, accentRgb, 0.48)
      : mixRgb(BLUE_GLOW, GOLD_GLOW, goldBlend);
    nebGrad.addColorStop(0, rgba(nebColor, 0.22));
    nebGrad.addColorStop(0.55, rgba(nebColor, 0.06));
    nebGrad.addColorStop(1, rgba(nebColor, 0));
    ctx.fillStyle = nebGrad;
    ctx.fillRect(0, 0, width, height);
  }

  function drawStarsAndConstellation(elapsedMs) {
    const tSec = elapsedMs * 0.001;
    // Faint Vega constellation geometry lines
    ctx.save();
    ctx.strokeStyle = "rgba(195, 224, 255, 0.09)";
    ctx.lineWidth = 1;
    const pts = [
      [0.16, 0.22],
      [0.24, 0.16],
      [0.31, 0.24],
      [0.25, 0.31],
      [0.16, 0.22],
      [0.11, 0.35],
    ];
    ctx.beginPath();
    pts.forEach(([px, py], i) => {
      const x = px * width;
      const y = py * height;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Right-side twin constellation lines
    const pts2 = [
      [0.74, 0.16],
      [0.83, 0.22],
      [0.89, 0.15],
      [0.81, 0.31],
      [0.74, 0.16],
    ];
    ctx.beginPath();
    pts2.forEach(([px, py], i) => {
      const x = px * width;
      const y = py * height;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();

    for (const s of stars) {
      const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(tSec * s.speed * 2.1 + s.phase));
      const x = s.x * width;
      const y = s.y * height;
      if (s.sparkle) {
        ctx.fillStyle = `rgba(255, 246, 214, ${(twinkle * 0.85).toFixed(3)})`;
        drawFourPointStar(ctx, x, y, s.size * 3.1, s.size * 0.62, tSec * 0.25);
      } else {
        ctx.fillStyle = `rgba(222, 238, 255, ${(twinkle * 0.78).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(x, y, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawClouds(elapsedMs) {
    const revealFade = 1 - clamp01((elapsedMs - SUMMON_TIMELINE.SILHOUETTE_AT) / 550) * 0.72;
    if (revealFade <= 0.02) return;
    const goldBlend = clamp01((elapsedMs - SUMMON_TIMELINE.GOLD_START) / 420);
    const cloudTint = mixRgb([120, 178, 255], [255, 198, 112], goldBlend);
    const tSec = elapsedMs * 0.001;

    ctx.save();
    for (const c of clouds) {
      const cx = (((c.x + tSec * c.speed) % 1.45) - 0.22) * width;
      const cy = c.y * height;
      const rx = c.rx * width;
      const ry = c.ry * height;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const grad = ctx.createRadialGradient(0, 0, rx * 0.05, 0, 0, rx);
      grad.addColorStop(0, rgba(cloudTint, c.alpha * 1.15 * revealFade));
      grad.addColorStop(0.45, rgba(cloudTint, c.alpha * 0.52 * revealFade));
      grad.addColorStop(0.78, rgba(cloudTint, c.alpha * 0.14 * revealFade));
      grad.addColorStop(1, rgba(cloudTint, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawSatellites(elapsedMs) {
    if (elapsedMs >= SUMMON_TIMELINE.IMPACT_AT + 120) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const sat of satellites) {
      const p = (elapsedMs - sat.startMs) / sat.durMs;
      if (p < 0 || p > 1) continue;
      const eased = easeInOutQuad(p);
      const x = lerp(sat.x0, sat.x1, eased) * width;
      const y = lerp(sat.y0, sat.y1, eased) * height;
      const tx = lerp(sat.x0, sat.x1, Math.max(0, eased - 0.16)) * width;
      const ty = lerp(sat.y0, sat.y1, Math.max(0, eased - 0.16)) * height;
      const fade = Math.sin(p * Math.PI);
      const grad = ctx.createLinearGradient(x, y, tx, ty);
      grad.addColorStop(0, `rgba(210, 240, 255, ${(0.8 * fade).toFixed(3)})`);
      grad.addColorStop(1, "rgba(110, 185, 255, 0)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.4 * sat.scale;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      ctx.fillStyle = `rgba(240, 250, 255, ${(0.9 * fade).toFixed(3)})`;
      drawFourPointStar(ctx, x, y, 7 * sat.scale, 1.8 * sat.scale);
    }
    ctx.restore();
  }

  function drawMainMeteor(elapsedMs, dtSec) {
    if (elapsedMs > SUMMON_TIMELINE.IMPACT_AT + 80) return;

    const flightProgress = clamp01(elapsedMs / SUMMON_TIMELINE.IMPACT_AT);
    // Smooth acceleration into the plunge after turning gold
    const curvedT = flightProgress < 0.52
      ? easeOutCubic(flightProgress / 0.52) * 0.58
      : 0.58 + easeInCubic((flightProgress - 0.52) / 0.48) * 0.42;

    const goldBlend = clamp01((elapsedMs - SUMMON_TIMELINE.GOLD_START) / 260);
    const coreRgb = mixRgb(BLUE_CORE, GOLD_CORE, goldBlend);
    const glowRgb = mixRgb(BLUE_GLOW, GOLD_GLOW, goldBlend);
    const deepRgb = mixRgb(BLUE_DEEP, GOLD_DEEP, goldBlend);

    const head = meteorCurve(curvedT, width, height);

    if (!goldBurstFired && elapsedMs >= SUMMON_TIMELINE.GOLD_START) {
      goldBurstFired = true;
      spawnGoldTurnBurst(head.x, head.y);
    }

    // Continuous comet wake sparks
    const spawnCount = goldBlend > 0.3 ? 5 : 3;
    for (let i = 0; i < spawnCount; i++) {
      const spread = goldBlend > 0.3 ? 28 : 16;
      spawnParticle({
        x: head.x + (Math.random() - 0.5) * spread,
        y: head.y + (Math.random() - 0.5) * spread,
        vx: (Math.random() - 0.5) * 65 - 24,
        vy: (Math.random() - 0.5) * 65 - 12,
        size: 1.5 + Math.random() * (goldBlend > 0.3 ? 4.4 : 3.0),
        life: 0,
        maxLife: 0.32 + Math.random() * 0.42,
        rgb: Math.random() > 0.4 ? glowRgb : coreRgb,
        star: Math.random() > 0.55,
        drag: 0.95,
      });
    }

    // Subtle micro-shake right after turning gold
    let shakeX = 0;
    let shakeY = 0;
    if (elapsedMs >= SUMMON_TIMELINE.GOLD_START && elapsedMs < SUMMON_TIMELINE.GOLD_START + 360) {
      const decay = 1 - (elapsedMs - SUMMON_TIMELINE.GOLD_START) / 360;
      shakeX = (Math.random() - 0.5) * 7 * decay;
      shakeY = (Math.random() - 0.5) * 7 * decay;
    }

    ctx.save();
    ctx.translate(shakeX, shakeY);
    ctx.globalCompositeOperation = "lighter";

    // Draw tapering luminous comet tail ribbon along curve history
    const trailSpan = goldBlend > 0.3 ? 0.36 : 0.27;
    const segments = 26;
    for (let i = 0; i < segments; i++) {
      const f0 = i / segments;
      const f1 = (i + 1) / segments;
      const p0 = meteorCurve(Math.max(0, curvedT - f0 * trailSpan), width, height);
      const p1 = meteorCurve(Math.max(0, curvedT - f1 * trailSpan), width, height);
      const fade = (1 - f0) ** 1.65;
      const wScale = 1 + goldBlend * 0.7;

      // Outer atmospheric ribbon
      ctx.strokeStyle = rgba(deepRgb, 0.28 * fade);
      ctx.lineWidth = (28 * fade + 2) * wScale;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      // Mid glowing plasma
      ctx.strokeStyle = rgba(glowRgb, 0.58 * fade);
      ctx.lineWidth = (12 * fade + 1.5) * wScale;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      // White-hot inner core
      ctx.strokeStyle = rgba(coreRgb, 0.9 * fade);
      ctx.lineWidth = (4.5 * fade + 0.8) * wScale;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }

    // Turn-gold shockwave ring expanding from the transformation point
    if (elapsedMs >= SUMMON_TIMELINE.GOLD_START && elapsedMs < SUMMON_TIMELINE.GOLD_START + 680) {
      const p = (elapsedMs - SUMMON_TIMELINE.GOLD_START) / 680;
      const r = easeOutCubic(p) * Math.min(width, height) * 0.36;
      const alpha = (1 - p) ** 1.5;
      ctx.strokeStyle = rgba(GOLD_GLOW, alpha * 0.85);
      ctx.lineWidth = 4 * (1 - p) + 1;
      ctx.beginPath();
      ctx.arc(head.x, head.y, r, 0, Math.PI * 2);
      ctx.stroke();

      // Sharp golden cross flare right at the "出金" moment
      if (p < 0.55) {
        const fp = 1 - p / 0.55;
        ctx.fillStyle = rgba(GOLD_CORE, fp * 0.92);
        drawFourPointStar(ctx, head.x, head.y, 125 * fp + 24, 8 * fp + 2, p * 0.4);
      }
    }

    // Main meteor head halo
    const headRadius = (36 + goldBlend * 28) * (1 + Math.sin(elapsedMs * 0.025) * 0.06);
    const halo = ctx.createRadialGradient(head.x, head.y, 2, head.x, head.y, headRadius * 2.4);
    halo.addColorStop(0, "rgba(255, 255, 255, 1)");
    halo.addColorStop(0.22, rgba(coreRgb, 0.95));
    halo.addColorStop(0.55, rgba(glowRgb, 0.52));
    halo.addColorStop(1, rgba(deepRgb, 0));
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(head.x, head.y, headRadius * 2.4, 0, Math.PI * 2);
    ctx.fill();

    // Horizontal anamorphic flare (signature anime/Genshin bloom)
    const flareW = headRadius * (4.2 + goldBlend * 2.6);
    const flareGrad = ctx.createLinearGradient(head.x - flareW, head.y, head.x + flareW, head.y);
    flareGrad.addColorStop(0, rgba(glowRgb, 0));
    flareGrad.addColorStop(0.5, rgba(coreRgb, 0.88));
    flareGrad.addColorStop(1, rgba(glowRgb, 0));
    ctx.fillStyle = flareGrad;
    ctx.fillRect(head.x - flareW, head.y - 2.6, flareW * 2, 5.2);

    // Rotating 4-point star head
    ctx.fillStyle = "rgba(255, 255, 255, 0.98)";
    drawFourPointStar(ctx, head.x, head.y, headRadius * 1.15, headRadius * 0.22, elapsedMs * 0.0028);

    ctx.restore();
    void dtSec;
  }

  function drawImpactAndRevealRays(elapsedMs) {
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

    // Expanding golden concentric shockwaves
    if (sinceImpact < 950) {
      const p = sinceImpact / 950;
      const maxR = Math.hypot(width, height) * 0.62;
      const r1 = easeOutCubic(p) * maxR;
      const r2 = easeOutCubic(Math.max(0, p - 0.08)) * maxR * 0.85;
      const alpha = (1 - p) ** 1.4;

      ctx.strokeStyle = rgba(GOLD_CORE, alpha * 0.9);
      ctx.lineWidth = 6 * (1 - p) + 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r1, 0, Math.PI * 2);
      ctx.stroke();

      if (r2 > 2) {
        ctx.strokeStyle = rgba(accentRgb, alpha * 0.65);
        ctx.lineWidth = 3 * (1 - p) + 1;
        ctx.beginPath();
        ctx.arc(cx, cy, r2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Rotating celestial god-rays behind the reveal stage
    const rayAlpha = sinceImpact < 420
      ? easeOutCubic(sinceImpact / 420) * 0.34
      : 0.14;
    const rayCount = 14;
    const baseAngle = elapsedMs * 0.00018;
    const rayLen = Math.hypot(width, height) * 0.72;
    for (let i = 0; i < rayCount; i++) {
      const a = baseAngle + (i * Math.PI * 2) / rayCount;
      const spread = i % 2 === 0 ? 0.095 : 0.055;
      const rayColor = i % 3 === 0 ? accentRgb : GOLD_GLOW;
      const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, rayLen);
      grad.addColorStop(0, rgba(rayColor, rayAlpha));
      grad.addColorStop(0.55, rgba(rayColor, rayAlpha * 0.25));
      grad.addColorStop(1, rgba(rayColor, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, rayLen, a - spread, a + spread);
      ctx.closePath();
      ctx.fill();
    }

    // Giant 4-point starburst right at impact peak
    if (sinceImpact < 520) {
      const sp = 1 - sinceImpact / 520;
      const starR = Math.min(width, height) * (0.28 + (1 - sp) * 0.42);
      ctx.fillStyle = rgba(GOLD_CORE, sp * 0.95);
      drawFourPointStar(ctx, cx, cy, starR, starR * 0.12, sinceImpact * 0.0006);
    }

    ctx.restore();
  }

  function updateAndDrawParticles(elapsedMs, dtSec) {
    // Gentle rising golden/accent stardust during reveal
    if (!reducedMotion && elapsedMs >= SUMMON_TIMELINE.REVEAL_AT && Math.random() < 0.38) {
      spawnParticle({
        x: Math.random() * width,
        y: height + 12,
        vx: (Math.random() - 0.5) * 18,
        vy: -(28 + Math.random() * 48),
        size: 1.6 + Math.random() * 3.8,
        life: 0,
        maxLife: 2.2 + Math.random() * 2.0,
        rgb: Math.random() > 0.32 ? GOLD_GLOW : accentRgb,
        star: Math.random() > 0.5,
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
      const alpha = progress < 0.15 ? progress / 0.15 : (1 - progress) ** 1.3;
      const size = p.size * (1 - progress * 0.45);
      ctx.fillStyle = rgba(p.rgb, alpha * 0.92);
      if (p.star) {
        drawFourPointStar(ctx, p.x, p.y, size * 1.9, size * 0.42, p.life * 2.2);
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
    drawStarsAndConstellation(elapsedMs);
    drawClouds(elapsedMs);
    if (!reducedMotion) {
      drawSatellites(elapsedMs);
      drawMainMeteor(elapsedMs, dtSec);
    }
    drawImpactAndRevealRays(elapsedMs);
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
    },
  };
}
