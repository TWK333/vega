// Snappy 60fps Pixel-Chibi Animation Timeline, Monotone Cubic Spline Evaluator,
// High-Energy Rhythmic Vibe Micro-Actions, Lively Spring Secondary Motion,
// and Airborne Headroom Camera (Round 3).
//
// Zero slow-motion drag. Zero dead-stop freezes. Zero turnScaleX paper-squish.

export const NUMERIC_CHANNELS = Object.freeze([
  "yaw", "back",
  "x", "y", "lean", "squashX", "squashY", "scale",
  "headTilt", "headNod", "eyeOpen", "pupilX", "pupilY", "browTilt", "mouthOpen", "blush",
  "armL", "elbowL", "armR", "elbowR",
  "legL", "kneeL", "legR", "kneeR",
  "hatLift", "hatTilt",
  "propX", "propY", "propRot", "propScale", "propOpacity",
  "prop2X", "prop2Y", "prop2Rot", "prop2Scale", "prop2Opacity",
  "fxIntensity", "fxX", "fxY",
  "fx2Intensity", "fx2X", "fx2Y",
  "petrify", "afterimage", "vibeAmp",
]);

export const DEFAULT_POSE = Object.freeze({
  yaw: 0,
  back: 0,
  x: 0,
  y: 0,
  lean: 0,
  squashX: 1,
  squashY: 1,
  scale: 1,
  headTilt: 0,
  headNod: 0,
  eyeOpen: 1,
  pupilX: 0,
  pupilY: 0,
  browTilt: 0,
  mouthOpen: 0,
  blush: 0.45,
  expr: "calm",
  armL: 14,
  elbowL: 16,
  armR: 14,
  elbowR: 16,
  legL: 0,
  kneeL: 0,
  legR: 0,
  kneeR: 0,
  hatLift: 0,
  hatTilt: 0,
  prop: "",
  propX: 0,
  propY: 0,
  propRot: 0,
  propScale: 1,
  propOpacity: 0,
  propZ: "front",
  prop2: "",
  prop2X: 0,
  prop2Y: 0,
  prop2Rot: 0,
  prop2Scale: 1,
  prop2Opacity: 0,
  prop2Z: "back",
  fx: "",
  fxIntensity: 0,
  fxX: 0,
  fxY: 0,
  fx2: "",
  fx2Intensity: 0,
  fx2X: 0,
  fx2Y: 0,
  petrify: 0,
  afterimage: 0,
  headStyle: "",
  vibe: "",
  vibeAmp: 0,
});

export const VIBE_MODES = Object.freeze([
  "", "type", "chop", "bounce", "shake", "strum", "stir", "sprint", "hop", "wave",
]);

/** Create a clean normalized pose object merged with defaults (and optional role idle overrides). */
export function normalizePose(input = {}, base = DEFAULT_POSE) {
  const out = { ...DEFAULT_POSE, ...base };
  for (const key in input) {
    const val = input[key];
    if (val !== undefined) out[key] = val;
  }
  if (input.prop && input.propOpacity === undefined) out.propOpacity = 1;
  if (input.prop === "" && input.propOpacity === undefined) out.propOpacity = 0;
  if (input.prop2 && input.prop2Opacity === undefined) out.prop2Opacity = 1;
  if (input.prop2 === "" && input.prop2Opacity === undefined) out.prop2Opacity = 0;
  if (input.fx && input.fxIntensity === undefined) out.fxIntensity = 1;
  if (input.fx === "" && input.fxIntensity === undefined) out.fxIntensity = 0;
  if (input.fx2 && input.fx2Intensity === undefined) out.fx2Intensity = 1;
  if (input.fx2 === "" && input.fx2Intensity === undefined) out.fx2Intensity = 0;
  if (input.vibe && input.vibeAmp === undefined) out.vibeAmp = 1;
  if (input.vibe === "" && input.vibeAmp === undefined) out.vibeAmp = 0;
  return out;
}

/**
 * Compute Fritsch-Carlson monotone cubic Hermite tangents for a 1D channel.
 * Guarantees C1 smooth velocity flow without robotic stops or wild overshoots.
 */
function computeTangents(ts, ys) {
  const n = ts.length;
  const m = new Float64Array(n);
  if (n < 2) return m;
  const d = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    const dt = Math.max(1e-4, ts[i + 1] - ts[i]);
    d[i] = (ys[i + 1] - ys[i]) / dt;
  }
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) {
      m[i] = 0;
    } else {
      const w1 = 2 * (ts[i + 1] - ts[i]) + (ts[i] - ts[i - 1]);
      const w2 = (ts[i + 1] - ts[i]) + 2 * (ts[i] - ts[i - 1]);
      m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }
  return m;
}

/**
 * Define a snappy, high-energy continuous spline animation clip (`fluidClip`).
 * Round 3 targets **9,800–11,800ms** (clamped `9,000–13,000ms`) with 16–26 punchy multi-beat
 * control points and optional rhythmic `vibe` modes so gestures snap crisply in 0.20–0.45s!
 *
 * @param {string} id
 * @param {string} name
 * @param {Array<Record<string, any>>} rawKeyframes
 * @param {{ durationMs?: number }} [options]
 */
export function fluidClip(id, name, rawKeyframes, options = {}) {
  const totalMs = Math.max(9000, Math.min(13000, Math.round(options.durationMs ?? 10800)));
  if (!Array.isArray(rawKeyframes) || rawKeyframes.length < 2) {
    throw new Error(`fluidClip "${id}" requires at least 2 keyframes`);
  }

  const keyframes = rawKeyframes.map((k, idx) => {
    const t = typeof k.t === "number" ? Math.max(0, Math.min(1, k.t)) : idx / (rawKeyframes.length - 1);
    return { ...k, t };
  });
  keyframes.sort((a, b) => a.t - b.t);

  // Ensure endpoints at t=0 and t=1, with clean front settle at t=1
  if (keyframes[0].t > 0.001) {
    keyframes.unshift({ t: 0, yaw: 0, back: 0, expr: "calm" });
  } else {
    keyframes[0].t = 0;
  }
  const last = keyframes[keyframes.length - 1];
  if (last.t < 0.999) {
    keyframes.push({ t: 1, yaw: 0, back: 0, x: 0, y: 0, lean: 0, expr: "calm", propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0, vibe: "", vibeAmp: 0 });
  } else {
    last.t = 1;
    last.yaw = 0;
    last.back = 0;
  }

  // Carry forward sticky discrete props/fx/vibe and fade cleanly when omitted
  const points = [];
  let prevProp = "";
  let prevProp2 = "";
  let prevFx = "";
  let prevFx2 = "";
  let prevVibe = "";
  let prevExpr = "calm";

  for (let i = 0; i < keyframes.length; i++) {
    const raw = keyframes[i];
    const pose = normalizePose(raw);
    if (raw.expr === undefined) pose.expr = i === keyframes.length - 1 ? "calm" : prevExpr;
    if (raw.prop === undefined && prevProp) {
      pose.prop = prevProp;
      if (raw.propOpacity === undefined) pose.propOpacity = i === keyframes.length - 1 ? 0 : 0;
    }
    if (raw.prop2 === undefined && prevProp2) {
      pose.prop2 = prevProp2;
      if (raw.prop2Opacity === undefined) pose.prop2Opacity = 0;
    }
    if (raw.fx === undefined && prevFx) {
      pose.fx = prevFx;
      if (raw.fxIntensity === undefined) pose.fxIntensity = 0;
    }
    if (raw.fx2 === undefined && prevFx2) {
      pose.fx2 = prevFx2;
      if (raw.fx2Intensity === undefined) pose.fx2Intensity = 0;
    }
    if (raw.vibe === undefined && prevVibe) {
      pose.vibe = prevVibe;
      if (raw.vibeAmp === undefined) pose.vibeAmp = 0;
    }
    prevExpr = pose.expr;
    if (pose.prop) prevProp = pose.prop;
    if (pose.prop2) prevProp2 = pose.prop2;
    if (pose.fx) prevFx = pose.fx;
    if (pose.fx2) prevFx2 = pose.fx2;
    if (pose.vibe) prevVibe = pose.vibe;
    points.push({ t: raw.t, pose, snap: raw.snap ?? 0 });
  }

  // Guarantee strictly increasing timestamps
  for (let i = 1; i < points.length; i++) {
    if (points[i].t <= points[i - 1].t) {
      points[i].t = Math.min(1, points[i - 1].t + 0.002);
    }
  }
  points[points.length - 1].t = 1;

  const ts = new Float64Array(points.length);
  for (let i = 0; i < points.length; i++) ts[i] = points[i].t;

  const tangents = {};
  const buf = new Float64Array(points.length);
  for (let c = 0; c < NUMERIC_CHANNELS.length; c++) {
    const ch = NUMERIC_CHANNELS[c];
    for (let i = 0; i < points.length; i++) buf[i] = points[i].pose[ch];
    tangents[ch] = computeTangents(ts, buf);
  }

  const clipObj = {
    id,
    name,
    totalMs,
    beatCount: keyframes.length,
    isFluidClip: true,
    isStoryClip: true,
    points,
    ts,
    tangents,
  };

  // Lazy backward-compatible `durations` & `keyframes` (zero upfront allocation!)
  let cachedDurations = null;
  let cachedKeyframes = null;
  const SAMPLE_COUNT = 32;

  Object.defineProperty(clipObj, "durations", {
    enumerable: true,
    configurable: true,
    get() {
      if (!cachedDurations) {
        const step = Math.round(totalMs / SAMPLE_COUNT);
        cachedDurations = Array(SAMPLE_COUNT).fill(step);
        cachedDurations[SAMPLE_COUNT - 1] += totalMs - step * SAMPLE_COUNT;
      }
      return cachedDurations;
    },
  });

  Object.defineProperty(clipObj, "keyframes", {
    enumerable: true,
    configurable: true,
    get() {
      if (!cachedKeyframes) {
        cachedKeyframes = [];
        for (let i = 0; i < SAMPLE_COUNT; i++) {
          const sampleMs = ((i + 0.5) / SAMPLE_COUNT) * totalMs;
          cachedKeyframes.push(evaluateFluidClip(clipObj, sampleMs));
        }
      }
      return cachedKeyframes;
    },
  });

  return clipObj;
}

/** Apply snappy, continuous high-frequency cartoon micro-action rhythm (`vibe`) on top of spline pose. */
function applyVibe(out, vibe, amp, sec) {
  if (!vibe || amp <= 0.02) return;
  const a = Math.min(1.5, amp);
  switch (vibe) {
    case "type": {
      const w = Math.sin(sec * 34);
      const w2 = Math.cos(sec * 34);
      out.armL += w * 18 * a;
      out.elbowL += w2 * 14 * a;
      out.armR -= w * 18 * a;
      out.elbowR -= w2 * 14 * a;
      out.headNod += Math.abs(w) * 0.9 * a;
      out.propY += Math.sin(sec * 34 + 0.8) * 0.55 * a;
      break;
    }
    case "chop": {
      const w = Math.sin(sec * 30);
      out.armR += w * 28 * a;
      out.elbowR += Math.cos(sec * 30) * 20 * a;
      out.propRot += w * 22 * a;
      out.propY += w * 1.4 * a;
      out.squashY -= Math.abs(w) * 0.03 * a;
      break;
    }
    case "bounce": {
      const b = Math.abs(Math.sin(sec * 16));
      const s = Math.sin(sec * 8);
      out.y -= b * 2.6 * a;
      out.squashY += (b - 0.5) * 0.09 * a;
      out.squashX -= (b - 0.5) * 0.07 * a;
      out.headTilt += s * 6.5 * a;
      out.armL += s * 14 * a;
      out.armR -= s * 14 * a;
      break;
    }
    case "shake": {
      const w = Math.sin(sec * 48);
      const w2 = Math.cos(sec * 42);
      out.x += w * 1.4 * a;
      out.headTilt += w2 * 5.5 * a;
      out.hatTilt += w * 8 * a;
      out.propX += w * 0.9 * a;
      break;
    }
    case "strum": {
      const w = Math.sin(sec * 26);
      const groove = Math.sin(sec * 13);
      out.armR += w * 24 * a;
      out.elbowR += Math.cos(sec * 26) * 16 * a;
      out.headTilt += groove * 6 * a;
      out.y -= Math.abs(groove) * 1.4 * a;
      out.propRot += w * 5 * a;
      break;
    }
    case "stir": {
      const c = Math.cos(sec * 22);
      const s = Math.sin(sec * 22);
      out.armR += c * 18 * a;
      out.armL -= s * 14 * a;
      out.propX += c * 2.0 * a;
      out.propY += s * 1.6 * a;
      out.propRot += s * 12 * a;
      out.lean += c * 3.5 * a;
      break;
    }
    case "sprint": {
      const w = Math.sin(sec * 28);
      out.legL += w * 26 * a;
      out.kneeL += Math.max(0, -w) * 24 * a;
      out.legR -= w * 26 * a;
      out.kneeR += Math.max(0, w) * 24 * a;
      out.armL -= w * 24 * a;
      out.armR += w * 24 * a;
      out.y -= Math.abs(w) * 1.8 * a;
      break;
    }
    case "hop": {
      const b = Math.abs(Math.sin(sec * 12));
      out.y -= b * 3.8 * a;
      out.squashY += (b - 0.45) * 0.11 * a;
      out.squashX -= (b - 0.45) * 0.08 * a;
      out.hatLift -= b * 1.6 * a;
      break;
    }
    case "wave": {
      const w = Math.sin(sec * 20);
      out.armR += w * 20 * a;
      out.elbowR += Math.cos(sec * 20) * 14 * a;
      out.headTilt += w * 4.5 * a;
      break;
    }
  }
}

/**
 * Evaluate a `fluidClip` continuously at `elapsedMs` (60fps) using monotone cubic Hermite splines
 * PLUS brisk cartoon breathing, snappy 110ms blinks, lively spring hair/hat whip, and optional `vibe` rhythm!
 * @param {any} clipObj
 * @param {number} elapsedMs
 * @param {number} [timeSec]
 */
export function evaluateFluidClip(clipObj, elapsedMs, timeSec = elapsedMs * 0.001) {
  const totalMs = clipObj.totalMs || 10800;
  const clampedMs = Math.max(0, Math.min(totalMs, elapsedMs));
  const u = clampedMs / totalMs;
  const pts = clipObj.points;
  const ts = clipObj.ts;
  const tangents = clipObj.tangents;

  let i = 0;
  const hi = ts.length - 2;
  while (i < hi && u > ts[i + 1]) i++;

  const t0 = ts[i], t1 = ts[i + 1];
  const h = Math.max(1e-5, t1 - t0);
  let s = Math.max(0, Math.min(1, (u - t0) / h));

  // Optional punchy snap shaping: accelerates transitions slightly so gestures pop briskly without slow-mo drag
  const snapAmt = pts[i + 1].snap || 0;
  if (snapAmt > 0) {
    const k = Math.min(1, snapAmt);
    const shaped = s < 0.5 ? 0.5 * Math.pow(2 * s, 1 + k * 0.9) : 1 - 0.5 * Math.pow(2 * (1 - s), 1 + k * 0.9);
    s = s + (shaped - s) * 0.65;
  }

  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  const dh00 = (6 * s2 - 6 * s) / h;
  const dh10 = (3 * s2 - 4 * s + 1) / h;
  const dh01 = (-6 * s2 + 6 * s) / h;
  const dh11 = (3 * s2 - 2 * s) / h;

  const pA = pts[i].pose;
  const pB = pts[i + 1].pose;
  const sec = typeof timeSec === "number" && Number.isFinite(timeSec) ? timeSec : clampedMs * 0.001;
  const out = {
    ...DEFAULT_POSE,
    isIdle: false,
    expr: s < 0.42 ? pA.expr : pB.expr,
    prop: (pA.prop && pB.prop) ? (s < 0.5 ? pA.prop : pB.prop) : (pA.prop || pB.prop),
    propZ: s < 0.5 ? pA.propZ : pB.propZ,
    prop2: (pA.prop2 && pB.prop2) ? (s < 0.5 ? pA.prop2 : pB.prop2) : (pA.prop2 || pB.prop2),
    prop2Z: s < 0.5 ? pA.prop2Z : pB.prop2Z,
    fx: (pA.fx && pB.fx) ? (s < 0.5 ? pA.fx : pB.fx) : (pA.fx || pB.fx),
    fx2: (pA.fx2 && pB.fx2) ? (s < 0.5 ? pA.fx2 : pB.fx2) : (pA.fx2 || pB.fx2),
    headStyle: s < 0.42 ? pA.headStyle : pB.headStyle,
    vibe: (pA.vibe && pB.vibe) ? (s < 0.5 ? pA.vibe : pB.vibe) : (pA.vibe || pB.vibe),
    hairSway: 0,
    hairLift: 0,
    timeSec: sec,
    progress: u,
    frameIndex: Math.min(31, Math.max(0, Math.floor(u * 32))),
    angle: "front",
    facing: "right",
  };

  for (let c = 0; c < NUMERIC_CHANNELS.length; c++) {
    const ch = NUMERIC_CHANNELS[c];
    const y0 = pA[ch];
    const y1 = pB[ch];
    const m0 = tangents[ch][i];
    const m1 = tangents[ch][i + 1];
    out[ch] = h00 * y0 + h10 * h * m0 + h01 * y1 + h11 * h * m1;
  }

  // Instantaneous velocity drives snappy spring-follow lag on hair/hat/scarf
  const vx = dh00 * pA.x + dh10 * h * tangents.x[i] + dh01 * pB.x + dh11 * h * tangents.x[i + 1];
  const vy = dh00 * pA.y + dh10 * h * tangents.y[i] + dh01 * pB.y + dh11 * h * tangents.y[i + 1];
  const vYaw = dh00 * pA.yaw + dh10 * h * tangents.yaw[i] + dh01 * pB.yaw + dh11 * h * tangents.yaw[i + 1];
  const vLean = dh00 * pA.lean + dh10 * h * tangents.lean[i] + dh01 * pB.lean + dh11 * h * tangents.lean[i + 1];

  // Brisk, lively always-on cartoon energy (~1.7s natural breathing cycle + snappy micro-bounce!)
  const breath = Math.sin(sec * 3.7);
  const micro = Math.sin(sec * 2.3 + 0.6);
  out.squashY += breath * 0.018;
  out.squashX -= breath * 0.012;
  out.headNod += breath * 0.36;
  out.headTilt += micro * 1.45;
  out.armL += breath * 2.4;
  out.armR += breath * 2.4;

  // Apply optional high-energy rhythmic vibe micro-action
  applyVibe(out, out.vibe, out.vibeAmp, sec);

  // Snappy 110ms cartoon blink every 2.6s on open-eye expressions
  if (out.eyeOpen > 0.7 && (out.expr === "calm" || out.expr === "smug" || out.expr === "sweat")) {
    const bp = sec % 2.6;
    if (bp > 1.25 && bp < 1.36) {
      const k = Math.sin(((bp - 1.25) / 0.11) * Math.PI);
      out.eyeOpen *= (1 - 0.94 * k);
    }
  }

  // Snappy spring-damped secondary whip (hair, ponytail, twintails, ninja scarf, wizard hat tip)
  const springBounce = Math.sin(sec * 14.5) * Math.min(1, (Math.abs(vx) + Math.abs(vYaw) * 5) * 0.04) * 1.35;
  out.hairSway = Math.max(-12, Math.min(12, -vx * 0.22 - vYaw * 2.3 - vLean * 0.10 + Math.sin(sec * 3.2) * 1.5 + springBounce));
  out.hairLift = Math.max(-6, Math.min(8, vy * 0.24 + Math.sin(sec * 3.7 - 0.45) * 0.75));

  out.angle = out.back > 0.55 ? "back" : Math.abs(out.yaw) > 0.35 ? "side" : "front";
  out.facing = out.yaw < -0.15 ? "left" : "right";
  return out;
}

/** Calm-but-alert 60fps idle breathing (~1.7s cycle) + snappy 110ms blink + lively gaze. */
export function evaluateFluidIdle(basePoseInput, elapsedMs) {
  const base = normalizePose(basePoseInput || {});
  const sec = elapsedMs * 0.001;
  const breath = Math.sin(sec * 3.6);
  const sway = Math.sin(sec * 1.85);

  let eyeOpen = base.eyeOpen;
  const bp = sec % 2.6;
  if (bp > 1.20 && bp < 1.31) {
    const k = Math.sin(((bp - 1.20) / 0.11) * Math.PI);
    eyeOpen = base.eyeOpen * (1 - 0.94 * k);
  }

  return {
    ...base,
    isIdle: true,
    timeSec: sec,
    progress: 0,
    frameIndex: 0,
    angle: "front",
    facing: "right",
    yaw: base.yaw + sway * 0.07,
    squashY: base.squashY + breath * 0.022,
    squashX: base.squashX - breath * 0.014,
    headNod: base.headNod - breath * 0.48,
    headTilt: base.headTilt + sway * 1.9,
    eyeOpen,
    pupilX: Math.sin(sec * 1.35) * 0.28,
    pupilY: Math.cos(sec * 1.05) * 0.10,
    armL: base.armL + breath * 3.2,
    armR: base.armR + breath * 3.2,
    elbowL: base.elbowL + breath * 2.2,
    elbowR: base.elbowR + breath * 2.2,
    hairSway: Math.sin(sec * 2.7 - 0.35) * 2.1,
    hairLift: Math.sin(sec * 3.6 - 0.5) * 0.65,
  };
}

/** Smoothly cross-fade two continuous poses over `t ∈ [0, 1]` using snappy cubic ease-in-out. */
export function blendFluidPoses(poseA, poseB, t) {
  const c = Math.max(0, Math.min(1, t));
  const e = c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
  const out = {
    ...DEFAULT_POSE,
    ...poseB,
    isIdle: false,
    expr: c < 0.5 ? poseA.expr : poseB.expr,
    prop: c < 0.5 ? (poseA.prop || poseB.prop) : (poseB.prop || poseA.prop),
    propZ: c < 0.5 ? poseA.propZ : poseB.propZ,
    prop2: c < 0.5 ? (poseA.prop2 || poseB.prop2) : (poseB.prop2 || poseA.prop2),
    prop2Z: c < 0.5 ? poseA.prop2Z : poseB.prop2Z,
    fx: c < 0.5 ? (poseA.fx || poseB.fx) : (poseB.fx || poseA.fx),
    fx2: c < 0.5 ? (poseA.fx2 || poseB.fx2) : (poseB.fx2 || poseA.fx2),
    headStyle: c < 0.5 ? poseA.headStyle : poseB.headStyle,
    vibe: c < 0.5 ? (poseA.vibe || "") : (poseB.vibe || ""),
    hairSway: 0,
    hairLift: 0,
    timeSec: 0,
    frameIndex: 0,
    angle: "front",
    facing: "right",
  };
  for (let i = 0; i < NUMERIC_CHANNELS.length; i++) {
    const ch = NUMERIC_CHANNELS[i];
    const a = poseA[ch] ?? DEFAULT_POSE[ch];
    const b = poseB[ch] ?? DEFAULT_POSE[ch];
    out[ch] = a + (b - a) * e;
  }
  out.hairSway = (poseA.hairSway ?? 0) + ((poseB.hairSway ?? 0) - (poseA.hairSway ?? 0)) * e;
  out.hairLift = (poseA.hairLift ?? 0) + ((poseB.hairLift ?? 0) - (poseA.hairLift ?? 0)) * e;
  out.timeSec = poseB.timeSec ?? poseA.timeSec ?? 0;
  out.frameIndex = c < 0.5 ? (poseA.frameIndex ?? 0) : (poseB.frameIndex ?? 0);
  out.angle = out.back > 0.55 ? "back" : Math.abs(out.yaw) > 0.35 ? "side" : "front";
  out.facing = out.yaw < -0.15 ? "left" : "right";
  return out;
}

/**
 * Smooth airborne camera headroom calculator.
 * Keeps grounded / idle poses untouched at scale 1.0 while gently zooming out around feet (y=58)
 * during high jumps, floats, or tall hats so nothing ever clips above y = 0.
 */
export function computeFluidAirborneCamera(pose, hatHeadroomY = 8) {
  const by = pose.y ?? 0;
  const sy = (pose.squashY ?? 1) * (pose.scale ?? 1);
  const hatLift = pose.hatLift ?? 0;
  if (pose.isIdle || (by >= -0.3 && hatLift >= -0.5 && Math.abs(pose.lean ?? 0) < 3)) {
    return { y: by, scale: 1 };
  }
  const pivotY = 58;
  const topLocal = Math.max(0, hatHeadroomY + Math.min(0, pose.headNod ?? 0) + Math.min(0, hatLift * 0.75));
  const rotMargin = Math.abs(Math.sin(((pose.lean ?? 0) * Math.PI) / 180)) * 9;
  const span = Math.max(24, (pivotY - topLocal) * sy + rotMargin);
  const predictedTop = pivotY - span + by;
  const safeTop = 2.0;
  if (predictedTop >= safeTop) return { y: by, scale: 1 };

  const camScale = Math.max(0.76, Math.min(1, (pivotY + by - safeTop) / span));
  const afterTop = pivotY - span * camScale + by;
  const adjY = afterTop < safeTop ? safeTop - (pivotY - span * camScale) : by;
  return { y: adjY, scale: camScale };
}
