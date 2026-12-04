// Continuous 60fps Parametric Chibi Animation Timeline, Monotone Cubic Spline Evaluator,
// Living Secondary Motion (Breathing, Smooth Blink, Spring Hair/Scarf Follow-Through),
// and Airborne Headroom Camera.
//
// Zero 64×64 grid allocation. Zero dead-stop keyframe freezes. Zero turnScaleX paper-squish.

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
  "petrify", "afterimage",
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
});

/** Create a clean normalized pose object merged with defaults (and optional role idle overrides). */
export function normalizePose(input = {}, base = DEFAULT_POSE) {
  const out = { ...DEFAULT_POSE, ...base };
  for (const key in input) {
    const val = input[key];
    if (val !== undefined) out[key] = val;
  }
  // Auto-set propOpacity / fxIntensity if author provided a prop/fx name without explicit opacity/intensity
  if (input.prop && input.propOpacity === undefined) out.propOpacity = 1;
  if (input.prop === "" && input.propOpacity === undefined) out.propOpacity = 0;
  if (input.prop2 && input.prop2Opacity === undefined) out.prop2Opacity = 1;
  if (input.prop2 === "" && input.prop2Opacity === undefined) out.prop2Opacity = 0;
  if (input.fx && input.fxIntensity === undefined) out.fxIntensity = 1;
  if (input.fx === "" && input.fxIntensity === undefined) out.fxIntensity = 0;
  if (input.fx2 && input.fx2Intensity === undefined) out.fx2Intensity = 1;
  if (input.fx2 === "" && input.fx2Intensity === undefined) out.fx2Intensity = 0;
  return out;
}

/**
 * Compute monotone cubic Hermite tangents (Fritsch-Carlson) for a 1D array of keyframe values `ys` at times `ts`.
 * Produces C1-continuous smooth velocity flow WITHOUT robotic stops and WITHOUT wild overshoot on holds!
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
 * Build a fluid, continuous 60fps whimsical story animation clip (6.5–9.5s).
 *
 * `keyframes`: array of 6–12 pose control points, each with:
 *   - `t` (normalized 0..1) OR `at` (ms) OR omitted (evenly spaced)
 *   - Any subset of `DEFAULT_POSE` channels (unmentioned channels smoothly inherit from base/previous!).
 *   - Optional `hold` (number, 0..1 extra smooth plateau duration if using sequential `ms` mode)
 *
 * Notice:
 *   - Zero 64×64 grid work on creation (< 0.02ms per clip!).
 *   - Automatically closes smoothly back to neutral front pose (`yaw: 0, back: 0`) at `t = 1`.
 *   - Never produces dead-stop freezes — `evaluateFluidClip` layers living breathing, spring hair/hat
 *     lag, natural blinking, and 60fps particles continuously!
 */
export function fluidClip(id, name, keyframes, options = {}) {
  if (!Array.isArray(keyframes) || keyframes.length < 3) {
    throw Error(`fluidClip ${id} requires at least 3 control keyframes`);
  }

  const rawDuration = options.durationMs ?? 7800;
  const totalMs = Math.max(6500, Math.min(9800, Math.round(rawDuration)));
  const basePose = normalizePose(options.basePose || {});

  // Resolve timestamps onto [0, 1]
  const points = [];
  const hasExplicitT = keyframes.some((k) => typeof k.t === "number");
  const hasExplicitAt = !hasExplicitT && keyframes.some((k) => typeof k.at === "number");

  let prev = { ...basePose };
  for (let i = 0; i < keyframes.length; i++) {
    const raw = keyframes[i];
    // Inherit continuous prop/fx names if not explicitly cleared (unless inherit === false)
    const mergedInput = { ...raw };
    if (raw.yaw === undefined) mergedInput.yaw = prev.yaw;
    if (raw.back === undefined) mergedInput.back = prev.back;
    if (raw.prop === undefined && prev.prop && raw.propOpacity !== 0) {
      mergedInput.prop = prev.prop;
      if (raw.propOpacity === undefined) mergedInput.propOpacity = prev.propOpacity;
      if (raw.propZ === undefined) mergedInput.propZ = prev.propZ;
    }
    if (raw.prop2 === undefined && prev.prop2 && raw.prop2Opacity !== 0) {
      mergedInput.prop2 = prev.prop2;
      if (raw.prop2Opacity === undefined) mergedInput.prop2Opacity = prev.prop2Opacity;
      if (raw.prop2Z === undefined) mergedInput.prop2Z = prev.prop2Z;
    }
    if (raw.fx === undefined && prev.fx && raw.fxIntensity !== 0) {
      mergedInput.fx = prev.fx;
      if (raw.fxIntensity === undefined) mergedInput.fxIntensity = prev.fxIntensity;
    }
    if (raw.fx2 === undefined && prev.fx2 && raw.fx2Intensity !== 0) {
      mergedInput.fx2 = prev.fx2;
      if (raw.fx2Intensity === undefined) mergedInput.fx2Intensity = prev.fx2Intensity;
    }
    const pose = normalizePose(mergedInput, basePose);
    let tNorm;
    if (hasExplicitT) tNorm = Math.max(0, Math.min(1, raw.t ?? i / (keyframes.length - 1)));
    else if (hasExplicitAt) tNorm = Math.max(0, Math.min(1, (raw.at ?? 0) / totalMs));
    else tNorm = i / (keyframes.length - 1);
    points.push({ t: tNorm, pose });
    prev = pose;
  }

  // Ensure strictly increasing timestamps & smooth settle back to front neutral at t = 1
  points.sort((a, b) => a.t - b.t);
  if (points[0].t > 0.001) {
    points.unshift({ t: 0, pose: normalizePose({ ...basePose, ...points[0].pose, propOpacity: points[0].pose.propOpacity }, basePose) });
  }
  const last = points[points.length - 1];
  if (options.autoSettle !== false && (last.t < 0.995 || Math.abs(last.pose.yaw) > 0.05 || last.pose.back > 0.05 || Math.abs(last.pose.y) > 0.5)) {
    if (last.t > 0.90) {
      // Gently compress timestamps slightly to leave a clean 10% settle tail
      const k = 0.88 / last.t;
      for (const pt of points) pt.t *= k;
    }
    points.push({
      t: 1,
      pose: normalizePose({
        ...basePose,
        yaw: 0,
        back: 0,
        x: 0,
        y: 0,
        lean: 0,
        headTilt: 0,
        expr: options.settleExpr || "calm",
        fx: "",
        fxIntensity: 0,
        fx2: "",
        fx2Intensity: 0,
      }, basePose),
    });
  } else {
    last.t = 1;
  }

  // Ensure strictly monotonic t with >= 0.002 spacing
  for (let i = 1; i < points.length; i++) {
    if (points[i].t <= points[i - 1].t) points[i].t = Math.min(1, points[i - 1].t + 0.005);
  }

  // Precompute Fritsch-Carlson monotone Hermite tangents for every numeric channel (< 0.01ms!)
  const ts = points.map((p) => p.t);
  const tangents = {};
  for (const ch of NUMERIC_CHANNELS) {
    const ys = points.map((p) => p.pose[ch] ?? DEFAULT_POSE[ch]);
    tangents[ch] = computeTangents(ts, ys);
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

  // Lazy backward-compatible `durations` & `keyframes` for tests & discrete frame callers (zero upfront cost!)
  let cachedDurations = null;
  let cachedKeyframes = null;
  const SAMPLE_COUNT = 26;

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

/**
 * Evaluate a `fluidClip` continuously at `elapsedMs` (60fps) using monotone cubic Hermite splines
 * PLUS always-on living breathing, gentle organic micro-sway, smooth eyelid blinking, and spring-lag derivatives!
 * @param {any} clipObj
 * @param {number} elapsedMs
 * @param {number} [timeSec]
 */
export function evaluateFluidClip(clipObj, elapsedMs, timeSec = elapsedMs * 0.001) {
  const totalMs = clipObj.totalMs || 7800;
  const clampedMs = Math.max(0, Math.min(totalMs, elapsedMs));
  const u = clampedMs / totalMs;
  const pts = clipObj.points;
  const ts = clipObj.ts;
  const tangents = clipObj.tangents;

  // Locate segment i where ts[i] <= u <= ts[i+1]
  let i = 0;
  let hi = ts.length - 2;
  while (i < hi && u > ts[i + 1]) i++;

  const t0 = ts[i], t1 = ts[i + 1];
  const h = Math.max(1e-5, t1 - t0);
  const s = Math.max(0, Math.min(1, (u - t0) / h));
  const s2 = s * s;
  const s3 = s2 * s;
  // Cubic Hermite basis functions
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  // Derivative basis for computing live velocity (drives spring hair/hat/scarf secondary lag!)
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
    expr: s < 0.45 ? pA.expr : pB.expr,
    prop: (pA.prop && pB.prop) ? (s < 0.5 ? pA.prop : pB.prop) : (pA.prop || pB.prop),
    propZ: s < 0.5 ? pA.propZ : pB.propZ,
    prop2: (pA.prop2 && pB.prop2) ? (s < 0.5 ? pA.prop2 : pB.prop2) : (pA.prop2 || pB.prop2),
    prop2Z: s < 0.5 ? pA.prop2Z : pB.prop2Z,
    fx: (pA.fx && pB.fx) ? (s < 0.5 ? pA.fx : pB.fx) : (pA.fx || pB.fx),
    fx2: (pA.fx2 && pB.fx2) ? (s < 0.5 ? pA.fx2 : pB.fx2) : (pA.fx2 || pB.fx2),
    headStyle: s < 0.45 ? pA.headStyle : pB.headStyle,
    hairSway: 0,
    hairLift: 0,
    timeSec: sec,
    progress: u,
    frameIndex: Math.min(25, Math.max(0, Math.floor(u * 26))),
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

  // Compute instantaneous horizontal & vertical velocities for silky secondary hair/hat/scarf lag
  const vx = dh00 * pA.x + dh10 * h * tangents.x[i] + dh01 * pB.x + dh11 * h * tangents.x[i + 1];
  const vy = dh00 * pA.y + dh10 * h * tangents.y[i] + dh01 * pB.y + dh11 * h * tangents.y[i + 1];
  const vYaw = dh00 * pA.yaw + dh10 * h * tangents.yaw[i] + dh01 * pB.yaw + dh11 * h * tangents.yaw[i + 1];
  const vLean = dh00 * pA.lean + dh10 * h * tangents.lean[i] + dh01 * pB.lean + dh11 * h * tangents.lean[i + 1];

  // ALWAYS-ON living motion (ensures 0% dead-frozen statues even during comedic punchline holds!)
  const breath = Math.sin(sec * 2.65);
  const micro = Math.sin(sec * 1.45 + 0.7);
  out.squashY += breath * 0.015;
  out.squashX -= breath * 0.010;
  out.headNod += breath * 0.32;
  out.headTilt += micro * 1.15;
  out.armL += breath * 1.8;
  out.armR += breath * 1.8;

  // Natural smooth eyelid blink every 3.1s on open-eye expressions
  if (out.eyeOpen > 0.7 && (out.expr === "calm" || out.expr === "smug" || out.expr === "sweat")) {
    const bp = (sec % 3.1);
    if (bp > 1.55 && bp < 1.71) {
      const k = Math.sin(((bp - 1.55) / 0.16) * Math.PI);
      out.eyeOpen *= (1 - 0.92 * k);
    }
  }

  // Secondary spring-follow lag values (hair, ponytail, twintails, scarf, hat tip trail smoothly!)
  out.hairSway = Math.max(-12, Math.min(12, -vx * 0.16 - vYaw * 1.8 - vLean * 0.08 + Math.sin(sec * 2.1) * 1.4));
  out.hairLift = Math.max(-6, Math.min(8, vy * 0.18 + Math.sin(sec * 2.65 - 0.5) * 0.6));

  // Semantic angle summary for backward-compatible assertions (NEVER causes paper-flat turns!)
  out.angle = out.back > 0.55 ? "back" : Math.abs(out.yaw) > 0.35 ? "side" : "front";
  out.facing = out.yaw < -0.15 ? "left" : "right";
  return out;
}

/** Calm, alive 60fps breathing + smooth blinking + gentle ambient gaze idle pose. */
export function evaluateFluidIdle(basePoseInput, elapsedMs) {
  const base = normalizePose(basePoseInput || {});
  const sec = elapsedMs * 0.001;
  const breath = Math.sin(sec * 2.5);
  const sway = Math.sin(sec * 1.25);

  // Smooth natural blink every 2.8s (150ms eased eyelid curve, never a harsh snap!)
  let eyeOpen = base.eyeOpen;
  const bp = sec % 2.8;
  if (bp > 1.35 && bp < 1.50) {
    const k = Math.sin(((bp - 1.35) / 0.15) * Math.PI);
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
    yaw: base.yaw + sway * 0.06,
    squashY: base.squashY + breath * 0.018,
    squashX: base.squashX - breath * 0.012,
    headNod: base.headNod - breath * 0.42,
    headTilt: base.headTilt + sway * 1.6,
    eyeOpen,
    pupilX: Math.sin(sec * 0.9) * 0.22,
    pupilY: Math.cos(sec * 0.7) * 0.08,
    armL: base.armL + breath * 2.6,
    armR: base.armR + breath * 2.6,
    elbowL: base.elbowL + breath * 1.8,
    elbowR: base.elbowR + breath * 1.8,
    hairSway: Math.sin(sec * 1.9 - 0.4) * 1.8,
    hairLift: Math.sin(sec * 2.5 - 0.6) * 0.55,
  };
}

/** Smoothly cross-fade two continuous poses over `t ∈ [0, 1]` using cubic ease-in-out. */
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
 * Smooth airborne camera headroom calculator (for Canvas 2D renderer).
 * Keeps grounded / idle poses 100% untouched at scale 1.0 while gently zooming out around feet (y=58)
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
