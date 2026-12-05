// Zero-GC Procedural Locomotion & Town Activity Pose Evaluator for 「织星佣兵镇 (Vega Mercenary Town)」.
//
// Features:
//   - 15 rich town locomotion & activity loops (`idle`, `walk`, `run`, `stroll`, `sit_coffee`, `work_desk`,
//     `nap`, `sleeping_mode`, `carry_depart`, `alert_help`, `cheer_deliver`, `chat_pair`, `inspect_board`,
//     `read_memory`, `talking_to_player`) with clean 4-direction (`down`, `up`, `left`, `right`) support.
//   - Bespoke `work_desk` prop + motion mappings across ALL 20 citizen professions!
//   - Cozy outdoor rain `umbrella` overlay synced to town weather (`rain` / `drizzle` / `thunder`).
//   - Smooth cross-fade into/out of the existing 100 quirky profession skits (`blendLocomotionWithClip`).
//   - Stable `resolveTownAvatar(avatar, employeeId)` mapping for residents, `pixel:*`, `bot:*`, `zodiac:*`,
//     and uploaded image avatars.
//   - Strict zero-GC hot-path when callers pass a reusable `opts.out` from `createPoseScratch()`.

import {
  DEFAULT_POSE,
  NUMERIC_CHANNELS,
  blendFluidPoses,
  evaluateFluidClip,
} from "./chibi-timeline.js";
import { getPixelSprite, pickRandomAnimation } from "./pixel-avatar.js";
import {
  parseBotAvatar,
  parsePixelAvatar,
  resolvePixelAvatar,
} from "../../shared/employee-avatars";
import {
  TOWN_RESIDENT_BY_ID,
  isTownResidentId,
} from "../../shared/town-residents";

export const LOCOMOTION_STATES = Object.freeze([
  "idle",
  "walk",
  "run",
  "stroll",
  "sit_coffee",
  "work_desk",
  "nap",
  "sleeping_mode",
  "carry_depart",
  "alert_help",
  "cheer_deliver",
  "chat_pair",
  "inspect_board",
  "read_memory",
  "talking_to_player",
]);

const STATE_ALIASES = Object.freeze({
  standing: "idle",
  waiting_idle: "idle",
  greet: "idle",
  walking: "walk",
  patrol: "walk",
  commute: "walk",
  wandering: "stroll",
  running: "run",
  rush: "run",
  sprint: "run",
  dash: "run",
  drinking_coffee: "sit_coffee",
  tavern_chill: "sit_coffee",
  sit: "sit_coffee",
  resting_tavern: "sit_coffee",
  working: "work_desk",
  working_task: "work_desk",
  crafting: "work_desk",
  coding: "work_desk",
  napping: "nap",
  doze: "nap",
  resting: "nap",
  sleeping: "sleeping_mode",
  dormant: "sleeping_mode",
  locked_sleep: "sleeping_mode",
  departing: "carry_depart",
  expedition: "carry_depart",
  carrying: "carry_depart",
  march: "carry_depart",
  waiting: "alert_help",
  approval: "alert_help",
  need_help: "alert_help",
  urgent: "alert_help",
  celebrating: "cheer_deliver",
  delivering: "cheer_deliver",
  victory: "cheer_deliver",
  done: "cheer_deliver",
  chatting: "chat_pair",
  encounter: "chat_pair",
  social: "chat_pair",
  gossip: "chat_pair",
  tavern_talk: "chat_pair",
  inspecting_board: "inspect_board",
  reading_board: "inspect_board",
  bidding: "inspect_board",
  reading_memory: "read_memory",
  library_study: "read_memory",
  studying: "read_memory",
});

/**
 * Tailored `work_desk` prop, posture, rhythm & ambient FX across all 20 citizen professions.
 * `sit`: 0 for standing crafts (chef/barista/mechanic/gardener/firefighter/baker), 0.85–1 for seated desks!
 */
export const WORK_DESK_PROFILES = Object.freeze({
  coder:        { prop: "laptop",      propX: 11, propY: 5,  fx: "code",      vibe: "type",   sit: 0.9,  expr: "calm" },
  doctor:       { prop: "clipboard",   propX: 10, propY: 4,  fx: "sparkles",  vibe: "chop",   sit: 0.85, expr: "calm" },
  chef:         { prop: "wok",         propX: 11, propY: 5,  fx: "steam",     vibe: "stir",   sit: 0,    expr: "happy" },
  artist:       { prop: "palette",     propX: -10, propY: 5, prop2: "brush",  prop2X: 11, prop2Y: 1, fx: "sparkles", vibe: "chop", sit: 0, expr: "bliss" },
  scientist:    { prop: "flask",       propX: 11, propY: 4,  fx: "bubbles",   vibe: "stir",   sit: 0.85, expr: "glint" },
  astronaut:    { prop: "orb",         propX: 11, propY: 3,  fx: "radar",     vibe: "type",   sit: 0.85, expr: "calm" },
  barista:      { prop: "catLatte",    propX: 11, propY: 4,  fx: "steam",     vibe: "stir",   sit: 0,    expr: "bliss" },
  detective:    { prop: "magnifier",   propX: 11, propY: 1,  prop2: "notebook", prop2X: -10, prop2Y: 5, fx: "question", vibe: "chop", sit: 0.85, expr: "smug" },
  musician:     { prop: "guitar",      propX: 6,  propY: 7,  fx: "notes",     vibe: "strum",  sit: 0.85, expr: "happy" },
  firefighter:  { prop: "wrench",      propX: 11, propY: 4,  fx: "sparkles",  vibe: "chop",   sit: 0,    expr: "smug" },
  teacher:      { prop: "book",        propX: 10, propY: 5,  prop2: "pointer", prop2X: -10, prop2Y: 0, fx: "lightbulb", vibe: "type", sit: 0.9, expr: "calm" },
  gardener:     { prop: "wateringCan", propX: 12, propY: 5,  fx: "leaves",    vibe: "stir",   sit: 0,    expr: "happy" },
  photographer: { prop: "camera",      propX: 10, propY: 1,  fx: "glint",     vibe: "chop",   sit: 0,    expr: "smug" },
  courier:      { prop: "parcel",      propX: 10, propY: 6,  prop2: "scanner", prop2X: -9, prop2Y: 3, fx: "check", vibe: "chop", sit: 0, expr: "calm" },
  wizard:       { prop: "staff",       propX: 11, propY: 1,  prop2: "orb",    prop2X: -10, prop2Y: 3, fx: "sparkles", vibe: "stir", sit: 0, expr: "starry" },
  athlete:      { prop: "basketball",  propX: 11, propY: 5,  fx: "aura",      vibe: "bounce", sit: 0,    expr: "smug" },
  pilot:        { prop: "clipboard",   propX: 10, propY: 4,  fx: "radar",     vibe: "type",   sit: 0.9,  expr: "calm" },
  mechanic:     { prop: "wrench",      propX: 11, propY: 4,  prop2: "gears",  prop2X: -10, prop2Y: 5, fx: "zap", vibe: "chop", sit: 0, expr: "smug" },
  baker:        { prop: "whisk",       propX: 11, propY: 2,  prop2: "dough",  prop2X: 0, prop2Y: 9, fx: "steam", vibe: "stir", sit: 0, expr: "happy" },
  ninja:        { prop: "questScroll", propX: 10, propY: 4,  fx: "smoke",     vibe: "type",   sit: 0.85, expr: "calm" },
});

const OUTDOOR_UMBRELLA_STATES = new Set([
  "idle",
  "walk",
  "run",
  "stroll",
  "carry_depart",
  "chat_pair",
  "inspect_board",
  "talking_to_player",
]);

/** Allocate one reusable mutable pose object for zero-GC hot loops (`opts.out`). */
export function createPoseScratch() {
  return {
    ...DEFAULT_POSE,
    sit: 0,
    isIdle: false,
    hairSway: 0,
    hairLift: 0,
    timeSec: 0,
    progress: 0,
    frameIndex: 0,
    angle: "front",
    facing: "right",
  };
}

function resetPoseInPlace(out) {
  out.yaw = 0;
  out.back = 0;
  out.x = 0;
  out.y = 0;
  out.lean = 0;
  out.squashX = 1;
  out.squashY = 1;
  out.scale = 1;
  out.headTilt = 0;
  out.headNod = 0;
  out.eyeOpen = 1;
  out.pupilX = 0;
  out.pupilY = 0;
  out.browTilt = 0;
  out.mouthOpen = 0;
  out.blush = 0.42;
  out.expr = "calm";
  out.armL = 14;
  out.elbowL = 16;
  out.armR = 14;
  out.elbowR = 16;
  out.legL = 0;
  out.kneeL = 0;
  out.legR = 0;
  out.kneeR = 0;
  out.sit = 0;
  out.hatLift = 0;
  out.hatTilt = 0;
  out.prop = "";
  out.propX = 0;
  out.propY = 0;
  out.propRot = 0;
  out.propScale = 1;
  out.propOpacity = 0;
  out.propZ = "front";
  out.prop2 = "";
  out.prop2X = 0;
  out.prop2Y = 0;
  out.prop2Rot = 0;
  out.prop2Scale = 1;
  out.prop2Opacity = 0;
  out.prop2Z = "back";
  out.fx = "";
  out.fxIntensity = 0;
  out.fxX = 0;
  out.fxY = 0;
  out.fx2 = "";
  out.fx2Intensity = 0;
  out.fx2X = 0;
  out.fx2Y = 0;
  out.petrify = 0;
  out.afterimage = 0;
  out.headStyle = "";
  out.vibe = "";
  out.vibeAmp = 0;
  out.isIdle = false;
  out.hairSway = 0;
  out.hairLift = 0;
  out.timeSec = 0;
  out.progress = 0;
  out.frameIndex = 0;
  out.angle = "front";
  out.facing = "right";
}

function normalizeDir(dir) {
  if (typeof dir === "string") {
    const d = dir.toLowerCase();
    if (d === "up" || d === "north" || d === "n" || d === "back") return "up";
    if (d === "left" || d === "west" || d === "w") return "left";
    if (d === "right" || d === "east" || d === "e") return "right";
    return "down";
  }
  if (dir && typeof dir === "object") {
    const dx = dir.dx ?? dir.x ?? 0;
    const dy = dir.dy ?? dir.y ?? 0;
    if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? "left" : "right";
    return dy < 0 ? "up" : "down";
  }
  return "down";
}

function normalizeState(state) {
  if (!state || typeof state !== "string") return "idle";
  const key = state.trim().toLowerCase();
  return STATE_ALIASES[key] || key;
}

function seedPhase(seed) {
  if (typeof seed === "number" && Number.isFinite(seed)) return (Math.abs(seed) % 1000) * 0.017;
  if (typeof seed === "string" && seed.length > 0) {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0;
    }
    return (h % 1000) * 0.00628;
  }
  return 0;
}

function applyBlink(out, sec, phase) {
  const period = 3.15;
  const bp = (sec + phase * 1.7) % period;
  if (bp > 1.45 && bp < 1.58) {
    const k = Math.sin(((bp - 1.45) / 0.13) * Math.PI);
    out.eyeOpen *= 1 - 0.94 * k;
  }
}

function applyDirectionBase(out, dir) {
  if (dir === "up") {
    out.yaw = 0;
    out.back = 1;
    out.angle = "back";
    out.facing = "right";
  } else if (dir === "left") {
    out.yaw = -0.78;
    out.back = 0;
    out.angle = "side";
    out.facing = "left";
  } else if (dir === "right") {
    out.yaw = 0.78;
    out.back = 0;
    out.angle = "side";
    out.facing = "right";
  } else {
    out.yaw = 0;
    out.back = 0;
    out.angle = "front";
    out.facing = "right";
  }
}

function applyHeldProp(out, propName, dir, sec, isWalking) {
  if (!propName) return;
  const sideSign = dir === "left" ? -1 : 1;
  const bob = isWalking ? Math.sin(sec * 8.2) * 0.8 : Math.sin(sec * 2.1) * 0.35;
  if (propName === "servingTray") {
    out.armR = 54;
    out.elbowR = 56;
    out.prop = "servingTray";
    out.propX = dir === "up" ? 10 : sideSign * 11;
    out.propY = 1 + bob;
    out.propRot = 0;
    out.propScale = 0.92;
    out.propOpacity = 1;
    out.propZ = dir === "up" ? "back" : "front";
  } else if (propName === "mailBag") {
    out.prop = "mailBag";
    out.propX = dir === "left" ? 8 : dir === "right" ? -8 : 10;
    out.propY = 9 + bob * 0.6;
    out.propRot = dir === "left" ? 8 : -8;
    out.propScale = 0.86;
    out.propOpacity = 1;
    out.propZ = dir === "up" ? "front" : "front";
  } else if (propName === "questScroll" || propName === "clipboard") {
    out.armR = 46;
    out.elbowR = 48;
    out.prop = propName;
    out.propX = sideSign * 11;
    out.propY = 4 + bob;
    out.propRot = sideSign * -6;
    out.propScale = 0.88;
    out.propOpacity = 1;
    out.propZ = dir === "up" ? "back" : "front";
  } else {
    out.armR = 48;
    out.elbowR = 46;
    out.prop = propName;
    out.propX = sideSign * 11;
    out.propY = 4 + bob;
    out.propScale = 0.88;
    out.propOpacity = 1;
    out.propZ = dir === "up" ? "back" : "front";
  }
}

function applyUmbrellaOverlay(out, dir, sec) {
  // Carry a wide cozy Stardew rain umbrella cleanly ABOVE the head with shaft meeting the raised outer right hand!
  const sway = Math.sin(sec * 2.6) * 1.8;
  out.armR = 96;
  out.elbowR = 44;
  // Local prop origin (0,0) maps to world (32 + propX, 36 + propY); canopy spans y: -11..0 -> world y = 0..11!
  const ux = dir === "left" ? 1.0 : 2.0;
  const uy = -25.2 + Math.sin(sec * 5.2) * 0.4;
  if (!out.prop || out.propOpacity <= 0.05) {
    out.prop = "umbrella";
    out.propX = ux;
    out.propY = uy;
    out.propRot = sway;
    out.propScale = 1.02;
    out.propOpacity = 1;
    out.propZ = "front";
  } else {
    out.prop2 = "umbrella";
    out.prop2X = ux;
    out.prop2Y = uy;
    out.prop2Rot = sway;
    out.prop2Scale = 1.02;
    out.prop2Opacity = 1;
    out.prop2Z = "front";
  }
}

/**
 * Zero-GC procedural pose evaluator for all town locomotion and living-world activity loops.
 *
 * @param {string} state - One of `LOCOMOTION_STATES` (or backend `NpcActivity` aliases).
 * @param {"down"|"up"|"left"|"right"|{dx?:number,dy?:number}} [dir="down"]
 * @param {number} [timeMs=0]
 * @param {string|{id?:string}} [role="coder"]
 * @param {{
 *   out?: ReturnType<typeof createPoseScratch>,
 *   seed?: string|number,
 *   weather?: string,
 *   indoor?: boolean,
 *   umbrella?: boolean,
 *   sit?: number,
 *   speaking?: boolean,
 *   mood?: string,
 *   urgent?: boolean,
 *   heldProp?: string,
 *   facingPlayer?: boolean,
 *   phaseOffset?: number,
 * }} [opts=null]
 */
export function getLocomotionPose(state, dir = "down", timeMs = 0, role = "coder", opts = null) {
  const out = opts && opts.out ? opts.out : createPoseScratch();
  resetPoseInPlace(out);

  const canonState = normalizeState(state);
  const canonDir = canonState === "talking_to_player" || opts?.facingPlayer
    ? "down"
    : normalizeDir(dir);
  const roleId = typeof role === "string" ? role : (role?.id || "coder");
  const sec = (Number.isFinite(timeMs) ? timeMs : 0) * 0.001;
  const phase = (opts?.phaseOffset ?? 0) + seedPhase(opts?.seed);
  const t = sec + phase;

  out.timeSec = sec;
  applyDirectionBase(out, canonDir);

  const sideSign = canonDir === "left" ? -1 : 1;

  switch (canonState) {
    case "walk":
    case "stroll": {
      const isStroll = canonState === "stroll";
      const freq = isStroll ? 6.4 : 8.6;
      const w = Math.sin(t * freq);
      const stepBob = Math.abs(w);
      const stride = isStroll ? 17 : 24;
      const kneeAmp = isStroll ? 14 : 22;
      const armAmp = isStroll ? 15 : 22;

      out.legL = w * stride;
      out.legR = -w * stride;
      out.kneeL = Math.max(0, -w) * kneeAmp;
      out.kneeR = Math.max(0, w) * kneeAmp;
      out.armL = 10 - w * armAmp;
      out.armR = 10 + w * armAmp;
      out.elbowL = 18 + Math.max(0, w) * 14;
      out.elbowR = 18 + Math.max(0, -w) * 14;
      out.y = -stepBob * (isStroll ? 1.2 : 1.85);
      out.lean = canonDir === "left" ? -3.5 : canonDir === "right" ? 3.5 : 0;
      out.hairSway = (canonDir === "left" ? 2.4 : canonDir === "right" ? -2.4 : 0) + w * 1.4;
      out.hairLift = -stepBob * 1.1;
      out.hatLift = -stepBob * 0.45;
      out.expr = isStroll ? (opts?.mood === "happy" ? "happy" : "calm") : "calm";
      applyBlink(out, sec, phase);
      if (opts?.heldProp) applyHeldProp(out, opts.heldProp, canonDir, t, true);
      break;
    }

    case "run": {
      const w = Math.sin(t * 13.6);
      const stepBob = Math.abs(w);
      out.legL = w * 33;
      out.legR = -w * 33;
      out.kneeL = Math.max(0, -w) * 32;
      out.kneeR = Math.max(0, w) * 32;
      out.armL = 16 - w * 34;
      out.armR = 16 + w * 34;
      out.elbowL = 44 + Math.max(0, w) * 18;
      out.elbowR = 44 + Math.max(0, -w) * 18;
      out.y = -stepBob * 2.7;
      out.lean = canonDir === "left" ? -9.5 : canonDir === "right" ? 9.5 : 4;
      out.squashX = 1 - stepBob * 0.04;
      out.squashY = 1 + stepBob * 0.04;
      out.hairSway = (canonDir === "left" ? 5.2 : canonDir === "right" ? -5.2 : 0) + w * 2.2;
      out.hairLift = -stepBob * 2.0;
      out.hatLift = -stepBob * 0.85;
      out.afterimage = 0.28;
      out.expr = opts?.urgent ? "angry" : "smug";
      if (opts?.urgent) {
        out.fx = "sweat";
        out.fxIntensity = 0.85;
      }
      if (opts?.heldProp) applyHeldProp(out, opts.heldProp, canonDir, t, true);
      break;
    }

    case "sit_coffee": {
      out.sit = opts?.sit ?? 1;
      const sipCycle = (t * 0.28) % 1;
      const sipping = sipCycle > 0.52 && sipCycle < 0.84;
      const sipEase = sipping ? Math.sin(((sipCycle - 0.52) / 0.32) * Math.PI) : 0;
      const drinkProp = roleId === "barista" ? "catLatte" : roleId === "ninja" || roleId === "teacher" ? "teacup" : "coffee";

      out.armL = 18 + Math.sin(t * 1.8) * 2.5;
      out.elbowL = 32;
      out.armR = 44 + sipEase * 44;
      out.elbowR = 46 + sipEase * 32;
      out.headTilt = sipEase * (canonDir === "left" ? 6 : -6);
      out.headNod = sipEase * -0.6;
      out.expr = sipEase > 0.35 ? "bliss" : "calm";
      out.blush = sipEase > 0.35 ? 0.72 : 0.45;

      out.prop = drinkProp;
      out.propX = sideSign * (12.5 - sipEase * 2.5);
      out.propY = 5.5 - sipEase * 7.5;
      out.propRot = sideSign * (-sipEase * 20);
      out.propScale = 0.82;
      out.propOpacity = 1;
      out.propZ = canonDir === "up" ? "back" : "front";

      // Steam rises cleanly from above the cup rim (`drawChibiFx` anchor is `y = 18 + fxY`)
      out.fx = "steam";
      out.fxIntensity = 0.65;
      out.fxX = out.propX;
      out.fxY = out.propY + 12;
      if (sipEase <= 0.35) applyBlink(out, sec, phase);
      break;
    }

    case "work_desk": {
      // Resident tavern keeper serves & brews warmly at the tavern bar!
      if (roleId === "resident:tavern_keeper") {
        const stir = Math.sin(t * 7.2);
        out.sit = opts?.sit ?? 0;
        out.armL = 22 + stir * 8;
        out.elbowL = 34;
        out.armR = 54 - stir * 10;
        out.elbowR = 52;
        out.headTilt = Math.sin(t * 2.2) * 3;
        out.expr = "happy";
        out.prop = "servingTray";
        out.propX = sideSign * 12;
        out.propY = 3 + Math.cos(t * 7.2) * 0.7;
        out.propScale = 0.92;
        out.propOpacity = 1;
        out.propZ = canonDir === "up" ? "back" : "front";
        out.fx = "steam";
        out.fxIntensity = 0.6;
        out.fxX = sideSign * 9;
        out.fxY = 12;
        applyBlink(out, sec, phase);
        break;
      }

      const prof = WORK_DESK_PROFILES[roleId] || WORK_DESK_PROFILES.coder;
      out.sit = opts?.sit !== undefined ? opts.sit : prof.sit;
      out.expr = prof.expr || "calm";
      out.headNod = 0.8;
      out.pupilY = 0.25;
      if (canonDir === "down") out.yaw = 0.28; // natural 3/4 desk focus

      const vibe = prof.vibe;
      if (vibe === "type") {
        const w = Math.sin(t * 13.4);
        const w2 = Math.cos(t * 13.4);
        out.armL = 36 + w * 11;
        out.elbowL = 56 + w2 * 8;
        out.armR = 46 - w * 11;
        out.elbowR = 58 - w2 * 8;
      } else if (vibe === "stir") {
        const c = Math.cos(t * 9.6);
        const s = Math.sin(t * 9.6);
        out.armL = 28 - s * 8;
        out.elbowL = 40;
        out.armR = 56 + c * 13;
        out.elbowR = 48 + s * 9;
      } else if (vibe === "strum") {
        const w = Math.sin(t * 11.8);
        out.armL = 42;
        out.elbowL = 56;
        out.armR = 48 + w * 16;
        out.elbowR = 46 + Math.cos(t * 11.8) * 10;
        out.headTilt = Math.sin(t * 4.2) * 3.5;
      } else if (vibe === "bounce") {
        const b = (1 - Math.cos(t * 9.2)) * 0.5;
        out.y = -b * 1.4;
        out.armL = 32 + Math.sin(t * 9.2) * 10;
        out.armR = 42 - Math.sin(t * 9.2) * 10;
      } else {
        // chop / craft / inspect
        const w = Math.sin(t * 10.6);
        out.armL = 26;
        out.elbowL = 38;
        out.armR = 58 + w * 16;
        out.elbowR = 46 + Math.cos(t * 10.6) * 10;
      }

      const pSign = canonDir === "left" ? -1 : 1;
      out.prop = prof.prop;
      out.propX = pSign * Math.abs(prof.propX) * (prof.propX < 0 ? -1 : 1);
      out.propY = prof.propY + Math.sin(t * 9.6) * 0.55;
      out.propScale = 0.92;
      out.propOpacity = 1;
      out.propZ = canonDir === "up" ? "back" : "front";

      if (prof.prop2) {
        out.prop2 = prof.prop2;
        out.prop2X = pSign * prof.prop2X;
        out.prop2Y = prof.prop2Y;
        out.prop2Scale = 0.86;
        out.prop2Opacity = 1;
        out.prop2Z = canonDir === "up" ? "back" : "front";
      }

      if (prof.fx) {
        out.fx = prof.fx;
        out.fxIntensity = 0.72;
        out.fxX = pSign * 8;
        out.fxY = -2;
      }
      applyBlink(out, sec, phase);
      break;
    }

    case "nap": {
      // Cozy breezy outdoor bench / tavern power-nap (visually distinct from locked `sleeping_mode`!)
      out.sit = opts?.sit !== undefined ? opts.sit : 1;
      const breathe = Math.sin(t * 1.85);
      out.y = breathe * 0.45;
      out.headNod = 2.0 + breathe * 0.5;
      out.headTilt = 8.5 + breathe * 2.2;
      out.eyeOpen = 0.1;
      out.expr = "sleepy";
      out.armL = 8;
      out.elbowL = 24;
      out.armR = 8;
      out.elbowR = 24;
      out.fx = "zzz";
      out.fxIntensity = 0.85;
      out.fxX = 4;
      out.fxY = -4;
      break;
    }

    case "sleeping_mode": {
      // Manual sleep-lock state: peaceful muted moonlit stillness inside residence (distinct from `nap`!)
      out.sit = opts?.sit !== undefined ? opts.sit : 0.75;
      const slowBreath = Math.sin(t * 1.15);
      out.y = slowBreath * 0.25;
      out.headNod = 1.2;
      out.headTilt = -3.5;
      out.eyeOpen = 0.08;
      out.expr = "deadpan";
      out.blush = 0.12;
      out.armL = -10;
      out.elbowL = 56;
      out.armR = -10;
      out.elbowR = 56;
      out.petrify = 0.22; // subtle hushed twilight coolness distinguishing locked sleep!
      out.fx = "zzz";
      out.fxIntensity = 0.5;
      out.fxX = 6;
      out.fxY = -6;
      break;
    }

    case "carry_depart": {
      // Expedition departure: brisk adventurer march + backpack on back (+ optional quest scroll in hand!)
      const w = Math.sin(t * 9.4);
      const bob = Math.abs(w);
      out.legL = w * 26;
      out.legR = -w * 26;
      out.kneeL = Math.max(0, -w) * 24;
      out.kneeR = Math.max(0, w) * 24;
      out.armL = 12 - w * 20;
      out.armR = 32 + w * 14;
      out.elbowL = 24;
      out.elbowR = 44;
      out.y = -bob * 2.0;
      out.lean = canonDir === "left" ? -5.5 : canonDir === "right" ? 5.5 : 2;
      out.hairSway = (canonDir === "left" ? 3.2 : canonDir === "right" ? -3.2 : 0) + w * 1.5;
      out.expr = "smug";

      // Backpack rides cleanly behind torso when facing front/side, and ON TOP of back when walking UP!
      out.prop = "backpack";
      out.propX = canonDir === "left" ? 9 : canonDir === "right" ? -9 : 0;
      out.propY = 4 - bob * 0.8;
      out.propRot = canonDir === "left" ? 6 : canonDir === "right" ? -6 : 0;
      out.propScale = 0.96;
      out.propOpacity = 1;
      out.propZ = canonDir === "up" ? "front" : "back";

      if (canonDir !== "up") {
        out.prop2 = "questScroll";
        out.prop2X = sideSign * 11;
        out.prop2Y = 4 - bob * 0.5;
        out.prop2Rot = sideSign * -10;
        out.prop2Scale = 0.82;
        out.prop2Opacity = 1;
        out.prop2Z = "front";
      }
      applyBlink(out, sec, phase);
      break;
    }

    case "alert_help": {
      // Front-line waiting/approval urgent plaza wave!
      out.yaw = Math.sin(t * 4.5) * 0.14;
      out.back = 0;
      out.angle = "front";
      const hop = (1 - Math.cos(t * 11.4)) * 0.5;
      const wave = Math.sin(t * 13.0);
      out.y = -hop * 2.2;
      out.armL = 136 + wave * 18;
      out.elbowL = 26 + Math.cos(t * 13.0) * 14;
      out.armR = 136 - wave * 18;
      out.elbowR = 26 - Math.cos(t * 13.0) * 14;
      out.legL = hop * 10;
      out.legR = -hop * 10;
      out.headTilt = wave * 5;
      out.hatLift = -hop * 1.0;
      out.mouthOpen = 0.75;
      out.expr = Math.floor(t * 2) % 2 === 0 ? "shock" : "sweat";
      out.fx = "exclaim";
      out.fxIntensity = 1;
      out.fxX = 16;
      out.fxY = -1;
      out.fx2 = "sweat";
      out.fx2Intensity = 0.85;
      break;
    }

    case "cheer_deliver": {
      // Triumphant quest delivery celebration: trophy cup raised + confetti + starry joy!
      const hop = (1 - Math.cos(t * 10.6)) * 0.5;
      const sway = Math.sin(t * 5.3);
      out.yaw = sway * 0.22;
      out.back = 0;
      out.angle = "front";
      out.y = -hop * 3.8;
      out.squashX = 1 - hop * 0.05;
      out.squashY = 1 + hop * 0.05;
      out.armL = 142 + sway * 10;
      out.elbowL = 22;
      out.armR = 148 - sway * 8;
      out.elbowR = 20;
      out.legL = hop * 14;
      out.legR = -hop * 14;
      out.headTilt = sway * 6;
      out.hatLift = -hop * 1.4;
      out.mouthOpen = 0.7;
      out.blush = 0.8;
      out.expr = Math.floor(t * 1.8) % 2 === 0 ? "starry" : "happy";

      out.prop = "trophyCup";
      out.propX = 14.5;
      out.propY = -13 - hop * 1.6;
      out.propRot = sway * 8;
      out.propScale = 0.86;
      out.propOpacity = 1;
      out.propZ = "front";

      out.fx = "confetti";
      out.fxIntensity = 1;
      out.fx2 = "sparkles";
      out.fx2Intensity = 0.9;
      break;
    }

    case "chat_pair": {
      // Expressive face-to-face NPC encounter / tavern roundtable banter!
      out.sit = opts?.sit ?? 0;
      const speaking = opts?.speaking !== undefined ? !!opts.speaking : (Math.floor(t * 0.9) % 2 === 0);
      const talkBeat = Math.sin(t * 12.0);
      if (speaking) {
        out.mouthOpen = talkBeat > 0.1 ? 0.65 : 0.1;
        out.armR = 46 + Math.sin(t * 7.8) * 18;
        out.elbowR = 44 + Math.cos(t * 7.8) * 14;
        out.armL = 22 + Math.sin(t * 5.2) * 8;
        out.elbowL = 28;
        out.headTilt = Math.sin(t * 4.4) * 4.5;
        out.expr = opts?.mood === "excited" ? "happy" : opts?.mood === "smug" ? "smug" : "happy";
      } else {
        // Attentive listening nods
        const nod = Math.max(0, Math.sin(t * 3.4));
        out.headNod = nod * 1.6;
        out.armL = 16;
        out.elbowL = 26;
        out.armR = 18;
        out.elbowR = 28;
        out.expr = opts?.mood === "happy" ? "happy" : "calm";
      }
      applyBlink(out, sec, phase);
      if (opts?.heldProp) applyHeldProp(out, opts.heldProp, canonDir, t, false);
      break;
    }

    case "inspect_board": {
      // Gathering around / studying the cork Guild Notice Board!
      const look = Math.sin(t * 1.9);
      if (canonDir === "up") {
        out.yaw = look * 0.22;
        out.back = 1;
      } else {
        out.yaw = canonDir === "left" ? -0.52 : canonDir === "right" ? 0.52 : look * 0.28;
        out.back = 0;
      }
      out.lean = 3.5;
      out.headNod = -0.6 + Math.sin(t * 2.5) * 0.8;
      out.pupilY = -0.35;
      out.armL = 16;
      out.elbowL = 26;
      out.armR = 76 + Math.sin(t * 3.2) * 8;
      out.elbowR = 54;
      out.expr = opts?.mood === "excited" ? "starry" : "calm";

      const boardProp = opts?.heldProp || (roleId === "resident:guild_maid" ? "questScroll" : "");
      if (boardProp) {
        out.prop = boardProp;
        out.propX = sideSign * 11;
        out.propY = 3;
        out.propScale = 0.88;
        out.propOpacity = 1;
        out.propZ = out.back >= 0.5 ? "back" : "front";
      }
      applyBlink(out, sec, phase);
      break;
    }

    case "read_memory": {
      // Cozy study pose in Starfall Memory Library
      out.sit = opts?.sit !== undefined ? opts.sit : 0.85;
      const pageTurn = (t * 0.35) % 1;
      const turning = pageTurn > 0.78;
      const turnEase = turning ? Math.sin(((pageTurn - 0.78) / 0.22) * Math.PI) : 0;

      out.headNod = 1.6;
      out.headTilt = Math.sin(t * 1.4) * 2.0;
      out.pupilY = 0.45;
      out.armL = 36;
      out.elbowL = 52;
      out.armR = 40 + turnEase * 24;
      out.elbowR = 54 - turnEase * 14;
      out.expr = "calm";

      out.prop = "book";
      out.propX = sideSign * 9;
      out.propY = 5;
      out.propRot = sideSign * (8 - turnEase * 10);
      out.propScale = 0.9;
      out.propOpacity = 1;
      out.propZ = canonDir === "up" ? "back" : "front";

      if (pageTurn > 0.45 && pageTurn < 0.72) {
        out.fx = "sparkles";
        out.fxIntensity = 0.55;
        out.fxX = sideSign * 8;
        out.fxY = -3;
      }
      applyBlink(out, sec, phase);
      break;
    }

    case "talking_to_player": {
      // Warm attentive 1v1 drawer listening/chatting pose — ZERO goofy bounce (anti-Tone-Whiplash!)
      out.yaw = 0;
      out.back = 0;
      out.angle = "front";
      out.sit = opts?.sit ?? 0;
      const breath = Math.sin(t * 2.0);
      out.armL = 16 + breath * 1.4;
      out.armR = 20 + breath * 1.6;
      out.elbowL = 24;
      out.elbowR = 28;
      if (opts?.speaking) {
        out.mouthOpen = Math.sin(t * 11.0) > 0.15 ? 0.55 : 0.08;
        out.armR = 38 + Math.sin(t * 5.8) * 10;
        out.elbowR = 40;
      }
      out.expr = opts?.mood === "happy" ? "happy" : "calm";
      applyBlink(out, sec, phase);
      if (opts?.heldProp) applyHeldProp(out, opts.heldProp, "down", t, false);
      break;
    }

    case "idle":
    default: {
      // Living town standing idle: calm breath, gentle occasional look, phase-offset blink
      out.isIdle = true;
      out.sit = opts?.sit ?? 0;
      const breath = Math.sin(t * 2.2);
      out.armL = 14 + (breath > 0.35 ? 2.2 : 0);
      out.armR = 14 + (breath > 0.35 ? 2.2 : 0);
      out.elbowL = 16;
      out.elbowR = 16;
      const glance = Math.sin(t * 0.55);
      if (canonDir === "down" && Math.abs(glance) > 0.85) {
        out.pupilX = Math.sign(glance) * 0.45;
      }
      out.expr = opts?.mood === "happy" ? "happy" : "calm";
      applyBlink(out, sec, phase);
      if (opts?.heldProp) applyHeldProp(out, opts.heldProp, canonDir, t, false);
      break;
    }
  }

  // Automatic rainy-weather umbrella overlay for outdoor states
  const weather = opts?.weather || "";
  const wantsUmbrella =
    opts?.umbrella === true ||
    (!opts?.indoor &&
      (weather === "rain" || weather === "drizzle" || weather === "thunder") &&
      OUTDOOR_UMBRELLA_STATES.has(canonState));
  if (wantsUmbrella) {
    applyUmbrellaOverlay(out, canonDir, t);
  }

  out.angle = out.back >= 0.5 ? "back" : Math.abs(out.yaw) > 0.35 ? "side" : "front";
  out.facing = out.yaw < -0.15 ? "left" : "right";
  return out;
}

/**
 * Smoothly cross-fade a town locomotion pose into/out of one of the existing 100 quirky profession
 * `fluidClip` animations (`blendWeight` in `0..1`: 0 = pure locomotion, 1 = pure profession skit).
 */
export function blendLocomotionWithClip(
  locoPose,
  clipObj,
  clipElapsedMs = 0,
  blendWeight = 1,
  timeSec = clipElapsedMs * 0.001,
  out = null,
) {
  if (!clipObj || blendWeight <= 0.001) return locoPose;
  const clipPose = evaluateFluidClip(clipObj, clipElapsedMs, timeSec);
  if (blendWeight >= 0.999) {
    if (out) {
      Object.assign(out, clipPose);
      out.sit = 0;
      return out;
    }
    return { ...clipPose, sit: 0 };
  }
  const blended = blendFluidPoses(locoPose, clipPose, blendWeight);
  const w = Math.max(0, Math.min(1, blendWeight));
  const ease = w < 0.5 ? 4 * w * w * w : 1 - Math.pow(-2 * w + 2, 3) / 2;
  blended.sit = (locoPose.sit ?? 0) * (1 - ease);
  if (out) {
    Object.assign(out, blended);
    return out;
  }
  return blended;
}

/** Pick a whimsical profession animation clip from the existing 100-clip library without immediate repeats. */
export function pickQuirkyClip(roleId, excludeClipId = "", random = Math.random) {
  return pickRandomAnimation(roleId, excludeClipId, random);
}

// Cached custom sprite definitions for the 3 zero-token Resident Anchor NPCs
const residentSpriteCache = new Map();

function getResidentSprite(residentId) {
  let cached = residentSpriteCache.get(residentId);
  if (cached) return cached;
  const def = TOWN_RESIDENT_BY_ID[residentId];
  if (!def) return getPixelSprite("coder");
  const baseSprite = getPixelSprite(def.role);
  cached = {
    id: def.id,
    name: def.name,
    gender: def.gender,
    spec: { ...def.spec },
    idlePose: { ...DEFAULT_POSE, ...def.idlePose },
    idleKeyframe: { ...DEFAULT_POSE, ...def.idlePose },
    animations: baseSprite.animations,
    action: baseSprite.action,
    actions: baseSprite.actions,
  };
  residentSpriteCache.set(residentId, cached);
  return cached;
}

/**
 * Resolve any employee or resident avatar (`resident:*`, `pixel:*`, `bot:*`, `zodiac:*`, uploaded
 * `avatar-*`/`blob-*`, or empty string) stably to a town-ready pixel avatar `{ role, color, hex, gender, sprite, source, isFallback }`.
 */
export function resolveTownAvatar(avatar, employeeId = "") {
  if (isTownResidentId(avatar)) {
    const def = TOWN_RESIDENT_BY_ID[avatar];
    return {
      role: def.role,
      color: def.color,
      hex: def.hex,
      gender: def.gender,
      sprite: getResidentSprite(def.id),
      source: "resident",
      isFallback: false,
    };
  }
  if (isTownResidentId(employeeId)) {
    const def = TOWN_RESIDENT_BY_ID[employeeId];
    return {
      role: def.role,
      color: def.color,
      hex: def.hex,
      gender: def.gender,
      sprite: getResidentSprite(def.id),
      source: "resident",
      isFallback: false,
    };
  }

  const raw = typeof avatar === "string" ? avatar : "";
  const seed = employeeId || raw || "citizen";

  const parsedPixel = parsePixelAvatar(raw);
  if (parsedPixel) {
    return {
      ...parsedPixel,
      sprite: getPixelSprite(parsedPixel.role),
      source: "pixel",
      isFallback: false,
    };
  }

  const parsedBot = parseBotAvatar(raw);
  if (parsedBot) {
    const resolved = resolvePixelAvatar(raw, seed);
    return {
      ...resolved,
      sprite: getPixelSprite(resolved.role),
      source: "bot",
      isFallback: false,
    };
  }

  const source = raw.startsWith("zodiac:")
    ? "zodiac"
    : /^(?:avatar|blob)-[a-f\d]{32}$/.test(raw)
      ? "upload"
      : "default";

  // Stable mapping via `resolvePixelAvatar` (matches `avatarBubble` & server metadata!)
  const resolved = resolvePixelAvatar(raw, seed);
  return {
    ...resolved,
    sprite: getPixelSprite(resolved.role),
    source,
    isFallback: true,
  };
}

export { NUMERIC_CHANNELS };
