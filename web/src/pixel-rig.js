// Lightweight compatibility facade & declarative role factory for the Smooth Vector Chibi Engine.
// Zero 64×64 pixel-grid allocation at runtime!

import { CHIBI_SKINS, buildChibiPalette, shadeHex } from "./chibi-renderer.js";
import {
  DEFAULT_POSE,
  NUMERIC_CHANNELS,
  VIBE_MODES,
  blendFluidPoses,
  computeFluidAirborneCamera,
  evaluateFluidClip,
  evaluateFluidIdle,
  fluidClip,
  normalizePose,
} from "./chibi-timeline.js";
import { shadePaletteForAngle } from "./pixel-rig-angles.js";

export {
  CHIBI_SKINS,
  DEFAULT_POSE,
  NUMERIC_CHANNELS,
  VIBE_MODES,
  blendFluidPoses,
  buildChibiPalette,
  computeFluidAirborneCamera,
  evaluateFluidClip,
  evaluateFluidIdle,
  fluidClip,
  normalizePose,
  shadePaletteForAngle,
};

export const PIXEL_GRID_SIZE = 64;
export const RIG_PARTS = Object.freeze(["head", "torso", "armL", "armR", "legL", "legR", "prop"]);
export const RIG_ANGLES = Object.freeze(["front", "side", "back"]);

export const HEAD_EXPRESSIONS = Object.freeze([
  "calm", "happy", "smug", "deadpan", "shock", "starry", "sweat",
  "dizzy", "sleepy", "angry", "cry", "bliss", "wink", "heart", "glint",
]);

export const HAIR_STYLES = Object.freeze([
  "short", "spiky", "long", "wavy", "ponytail", "twintails", "bob", "fluffy", "bun", "sidepart",
]);

export const COAT_STYLES = Object.freeze([
  "hoodie", "labcoat", "chef", "apron", "cafe", "trench", "fire",
  "vest", "overalls", "robe", "jersey", "pilot", "ninja", "spacesuit", "jacket",
]);

export const SKIN = CHIBI_SKINS;
export const shade = shadeHex;

function defineLazy(target, key, compute) {
  Object.defineProperty(target, key, {
    enumerable: true,
    configurable: true,
    get() {
      const value = compute();
      Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
      return value;
    },
  });
}

/**
 * Create a lightweight, instant-loading (< 0.05ms) declarative chibi role entry.
 *
 * `spec`: {
 *   gender, skin, hairStyle, hairColor, hairHi?, hairShade?, eyeStyle?, coat, hatKind?,
 *   legs?, boots?, beardKind?, torsoDetail?, customKind?
 * }
 */
export function makeChibiRole({
  id,
  name,
  gender,
  spec,
  idlePose = {},
  animations,
  buildAnimations,
  actions,
}) {
  const fullSpec = { id, gender, ...spec };
  const idle = normalizePose(idlePose);
  const role = {
    id,
    name,
    gender,
    spec: fullSpec,
    idlePose: idle,
    idleKeyframe: idle,
    palette: (hex) => buildChibiPalette(fullSpec, hex, 0),
  };

  if (animations !== undefined) {
    role.animations = animations;
    role.action = animations[0].name;
    role.actions = animations.map((a) => a.name);
    role.durations = animations[0].durations;
  } else {
    defineLazy(role, "animations", buildAnimations);
    if (Array.isArray(actions) && actions.length) {
      role.action = actions[0];
      role.actions = actions;
    } else {
      defineLazy(role, "action", () => role.animations[0].name);
      defineLazy(role, "actions", () => role.animations.map((a) => a.name));
    }
    defineLazy(role, "durations", () => role.animations[0].durations);
  }
  return role;
}
