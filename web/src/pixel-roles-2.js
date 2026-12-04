// Role Shard 2 (astronaut, barista, detective, musician, firefighter) — Smooth Vector Chibi Engine (Round 2)
// Declarative 2.5D volumetric appearances + 25 hand-choreographed fluid spline stories (10–12 control points each).

import { fluidClip, makeChibiRole } from "./pixel-rig.js";

// ============================================================================
// 6. 宇航员 (男) — 失重翻跟头 / 太空钓鱼乐 / 背包喷彩虹 / 外星碰拳礼 / 月球太空步
// ============================================================================

function createAstronaut() {
  return makeChibiRole({
    id: "astronaut",
    name: "宇航员",
    gender: "male",
    spec: {
      skin: "warm",
      hairStyle: "short",
      hairColor: "#2d3748",
      coat: "spacesuit",
      hatKind: "astronaut",
      customKind: "astronaut",
      legs: "pants",
      boots: "boots",
    },
    idlePose: {
      armL: 16, elbowL: 18, armR: 16, elbowR: 18,
    },
    animations: [
      // 1. 失重翻跟头 — Flagship dreamy 360° zero-G somersault across all volumetric angles!
      fluidClip("float", "失重翻跟头", [
        { t: 0.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18 },
        { t: 0.08, yaw: 0.14, y: 2.2, squashX: 1.07, squashY: 0.92, lean: -5, headTilt: 6, expr: "calm", armL: 34, elbowL: 36, armR: 34, elbowR: 36, legL: 8, kneeL: 28, legR: -8, kneeR: 28 },
        { t: 0.18, yaw: 0.48, back: 0, x: 1.5, y: -6.5, squashX: 0.94, squashY: 1.06, lean: -14, headTilt: 10, expr: "happy", armL: 118, elbowL: 24, armR: 86, elbowR: 34, legL: 24, kneeL: 30, legR: -16, kneeR: 18, fx: "stars", fxIntensity: 0.7 },
        { t: 0.30, yaw: 0.88, back: 0.2, x: 2.4, y: -10.4, squashX: 0.98, squashY: 1.02, lean: 15, headTilt: -12, expr: "starry", armL: 140, elbowL: 20, armR: 112, elbowR: 28, legL: 28, kneeL: 36, legR: -22, kneeR: 24, fx: "stars", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.75 },
        { t: 0.42, yaw: 0.42, back: 0.92, x: 0.8, y: -11.6, lean: -8, headTilt: 6, expr: "starry", armL: 148, elbowL: 18, armR: 144, elbowR: 20, legL: -14, kneeL: 24, legR: 24, kneeR: 32, fx: "stars", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.9 },
        { t: 0.53, yaw: -0.22, back: 1, x: -0.8, y: -11.0, lean: -16, headTilt: 11, expr: "starry", armL: 144, elbowL: 20, armR: 150, elbowR: 18, legL: -22, kneeL: 28, legR: 26, kneeR: 36, fx: "stars", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.65, yaw: -0.88, back: 0.15, x: -2.4, y: -9.0, lean: -18, headTilt: 14, expr: "happy", armL: 114, elbowL: 28, armR: 144, elbowR: 20, legL: 22, kneeL: 28, legR: -24, kneeR: 32, fx: "stars", fxIntensity: 0.95, fx2: "sparkles", fx2Intensity: 0.85 },
        { t: 0.76, yaw: -0.26, back: 0, x: -0.8, y: -4.8, lean: 7, headTilt: -8, expr: "starry", armL: 62, elbowL: 32, armR: 144, elbowR: 56, legL: 12, kneeL: 16, legR: -12, kneeR: 16, fx: "stars", fxIntensity: 0.85, fx2: "sparkles", fx2Intensity: 1 },
        { t: 0.85, yaw: 0.08, back: 0, x: 0.2, y: -1.4, lean: -3, headTilt: 5, expr: "happy", armL: 36, elbowL: 28, armR: 138, elbowR: 64, legL: 4, kneeL: 8, legR: -4, kneeR: 8, fx: "stars", fxIntensity: 0.55, fx2: "sparkles", fx2Intensity: 0.7 },
        { t: 0.93, yaw: 0, back: 0, x: 0, y: 0.8, squashX: 1.04, squashY: 0.96, lean: 1, headTilt: 2, expr: "happy", armL: 20, elbowL: 20, armR: 62, elbowR: 34, legL: 0, kneeL: 8, legR: 0, kneeR: 8, fx: "stars", fxIntensity: 0.15, fx2: "sparkles", fx2Intensity: 0.2 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, legL: 0, kneeL: 0, legR: 0, kneeR: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 9000 }),

      // 2. 太空钓鱼乐 — Casts star-rod into the cosmos → sudden tug! → reels up a beaming UFO!
      fluidClip("wave", "太空钓鱼乐", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, prop: "fishingRod", propX: 12, propY: -2, propOpacity: 0 },
        { t: 0.09, yaw: 0.64, x: -1.5, y: -0.8, lean: -10, headTilt: -8, pupilX: 0.6, expr: "happy", armL: 38, elbowL: 34, armR: 138, elbowR: 28, prop: "fishingRod", propX: 10, propY: -7, propRot: -34, propOpacity: 1 },
        { t: 0.20, yaw: 0.72, x: 1.2, y: -0.4, lean: 11, headTilt: 6, pupilX: 0.85, expr: "calm", armL: 24, elbowL: 26, armR: 84, elbowR: 18, prop: "fishingRod", propX: 15, propY: -2, propRot: 18, propOpacity: 1, fx: "sparkles", fxIntensity: 0.6, fxX: 10, fxY: -2 },
        { t: 0.31, yaw: 0.68, x: 0.8, y: -1.5, lean: 5, headTilt: 4, pupilX: 0.9, expr: "calm", armL: 28, elbowL: 30, armR: 78, elbowR: 24, prop: "fishingRod", propX: 15, propY: -3, propRot: 24, propOpacity: 1, fx: "stars", fxIntensity: 0.45 },
        { t: 0.42, yaw: 0.56, x: -3.2, y: 1.2, squashX: 1.06, squashY: 0.94, lean: -16, headTilt: -10, pupilX: 0.7, expr: "shock", armL: 78, elbowL: 38, armR: 64, elbowR: 32, legL: 22, kneeL: 20, legR: -14, prop: "fishingRod", propX: 13, propY: 3, propRot: 48, propOpacity: 1, fx: "exclaim", fxIntensity: 1, fxX: -8 },
        { t: 0.53, yaw: 0.48, x: -2.4, y: -2.0, squashX: 0.95, squashY: 1.05, lean: -13, headTilt: -7, pupilX: 0.65, expr: "starry", armL: 116, elbowL: 34, armR: 138, elbowR: 28, legL: 16, legR: -18, prop: "fishingRod", propX: 10, propY: -5, propRot: -22, propOpacity: 1, prop2: "ufo", prop2X: 14, prop2Y: 9, prop2Scale: 0.55, prop2Z: "front", prop2Opacity: 0.75, fx: "stars", fxIntensity: 0.9 },
        { t: 0.64, yaw: 0.24, x: -0.8, y: -3.8, lean: -5, headTilt: -11, pupilX: 0.45, expr: "starry", armL: 128, elbowL: 28, armR: 148, elbowR: 22, legL: 10, legR: -12, prop: "fishingRod", propX: 9, propY: -8, propRot: -36, propOpacity: 0.95, prop2: "ufo", prop2X: 13, prop2Y: -16, prop2Rot: -12, prop2Scale: 1.05, prop2Z: "front", prop2Opacity: 1, fx: "stars", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.75, yaw: -0.06, x: 0.2, y: -2.8, lean: 4, headTilt: -6, pupilX: 0.2, expr: "happy", armL: 136, elbowL: 30, armR: 122, elbowR: 32, legL: 0, legR: 0, prop: "fishingRod", propX: 10, propY: -6, propRot: -20, propOpacity: 0.75, prop2: "ufo", prop2X: 12, prop2Y: -18, prop2Rot: 10, prop2Scale: 1.05, prop2Z: "front", prop2Opacity: 1, fx: "sparkles", fxIntensity: 0.95, fx2: "stars", fx2Intensity: 0.85 },
        { t: 0.87, yaw: 0, x: 0, y: -0.6, lean: 2, headTilt: 4, expr: "bliss", armL: 78, elbowL: 34, armR: 54, elbowR: 32, prop: "fishingRod", propX: 12, propY: -1, propRot: -6, propOpacity: 0.3, prop2: "ufo", prop2X: 19, prop2Y: -21, prop2Rot: 16, prop2Scale: 0.75, prop2Z: "front", prop2Opacity: 0.4, fx: "sparkles", fxIntensity: 0.45, fx2: "stars", fx2Intensity: 0.25 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, legL: 0, kneeL: 0, legR: 0, prop: "", propOpacity: 0, prop2: "", prop2Opacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 3. 背包喷彩虹 — Crouches showing jetpack → blasts glorious rainbow hover → silky front touchdown!
      fluidClip("boost", "背包喷彩虹", [
        { t: 0.00, yaw: 0, back: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18 },
        { t: 0.10, yaw: 0.82, back: 0.35, y: 0.8, lean: 6, armL: 28, elbowL: 34, armR: -12, elbowR: 40 },
        { t: 0.19, yaw: 0.1, back: 1, y: 2.6, squashX: 1.08, squashY: 0.91, lean: 0, armL: -18, elbowL: 42, armR: -18, elbowR: 42, legL: 10, kneeL: 32, legR: -10, kneeR: 32 },
        { t: 0.29, yaw: 0, back: 1, y: -3.2, squashX: 0.93, squashY: 1.08, lean: -4, armL: 62, elbowL: 26, armR: 62, elbowR: 26, legL: 6, kneeL: 10, legR: -6, kneeR: 10, fx: "fire", fxIntensity: 0.95, fxY: 16 },
        { t: 0.41, yaw: -0.1, back: 1, x: -1.4, y: -11.2, squashX: 0.95, squashY: 1.05, lean: -7, armL: 132, elbowL: 22, armR: 132, elbowR: 22, legL: 18, kneeL: 22, legR: -16, kneeR: 18, fx: "rainbow", fxIntensity: 0.95, fx2: "stars", fx2Intensity: 0.85 },
        { t: 0.53, yaw: -0.78, back: 0.45, x: 1.2, y: -10.2, lean: 8, headTilt: -8, expr: "starry", armL: 124, elbowL: 28, armR: 138, elbowR: 24, legL: -16, kneeL: 20, legR: 20, kneeR: 24, fx: "rainbow", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.66, yaw: -0.18, back: 0, x: 0.8, y: -7.4, lean: 5, headTilt: -6, expr: "bliss", armL: 108, elbowL: 30, armR: 124, elbowR: 26, legL: 12, kneeL: 14, legR: -12, kneeR: 14, fx: "rainbow", fxIntensity: 1, fx2: "stars", fx2Intensity: 0.9 },
        { t: 0.78, yaw: 0.08, back: 0, x: -0.2, y: -3.6, lean: -3, headTilt: 4, expr: "happy", armL: 64, elbowL: 28, armR: 140, elbowR: 64, legL: 4, kneeL: 8, legR: -4, kneeR: 8, fx: "rainbow", fxIntensity: 0.85, fx2: "sparkles", fx2Intensity: 0.8 },
        { t: 0.89, yaw: 0, back: 0, x: 0, y: 1.0, squashX: 1.05, squashY: 0.95, lean: 0, headTilt: 3, expr: "happy", armL: 22, elbowL: 22, armR: 128, elbowR: 66, legL: 0, kneeL: 10, legR: 0, kneeR: 10, fx: "rainbow", fxIntensity: 0.35, fx2: "sparkles", fx2Intensity: 0.45 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, legL: 0, kneeL: 0, legR: 0, kneeR: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 4. 外星碰拳礼 — Tiny green alien pops out → cosmic shock → friendly fist-bump + hearts!
      fluidClip("alien", "外星碰拳礼", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, prop: "alien", propX: 18, propY: 14, propScale: 0.4, propOpacity: 0 },
        { t: 0.10, yaw: 0.65, x: -2.0, y: -0.5, lean: 4, pupilX: 0.7, expr: "calm", armL: 22, elbowL: 24, armR: 130, elbowR: 68, prop: "alien", propX: 17, propY: 10, propScale: 0.65, propOpacity: 0.45 },
        { t: 0.22, yaw: 0.58, x: -4.4, y: -1.6, squashX: 0.94, squashY: 1.06, lean: -15, headTilt: -10, pupilX: 0.85, expr: "shock", armL: 118, elbowL: 30, armR: 102, elbowR: 38, legL: 22, legR: -14, prop: "alien", propX: 16, propY: 0, propRot: -10, propScale: 1.05, propOpacity: 1, fx: "exclaim", fxIntensity: 1, fxX: -10 },
        { t: 0.34, yaw: 0.68, x: -2.2, y: 0.4, lean: 6, headTilt: 7, pupilX: 0.8, expr: "calm", armL: 28, elbowL: 28, armR: 72, elbowR: 30, legL: 6, legR: -6, prop: "alien", propX: 15, propY: -2, propRot: 12, propScale: 1.0, propOpacity: 1, fx: "question", fxIntensity: 0.85, fxX: -6 },
        { t: 0.46, yaw: 0.64, x: -0.6, y: -2.2, squashX: 0.96, squashY: 1.05, lean: 9, headTilt: -5, pupilX: 0.65, expr: "heart", armL: 52, elbowL: 34, armR: 92, elbowR: 16, legL: -10, legR: 16, prop: "alien", propX: 12, propY: -1, propRot: -12, propScale: 1.12, propOpacity: 1, fx: "sparkles", fxIntensity: 1, fx2: "hearts", fx2Intensity: 0.95 },
        { t: 0.58, yaw: 0.42, x: -1.2, y: -3.2, lean: -4, headTilt: 6, pupilX: 0.4, expr: "heart", armL: 124, elbowL: 28, armR: 108, elbowR: 26, legL: 14, legR: -14, prop: "alien", propX: 14, propY: -5, propRot: 10, propScale: 1.08, propOpacity: 1, fx: "hearts", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.9 },
        { t: 0.70, yaw: 0.12, x: -0.2, y: -2.0, lean: 4, headTilt: -6, pupilX: 0.2, expr: "starry", armL: 142, elbowL: 26, armR: 96, elbowR: 30, legL: 6, legR: -6, prop: "alien", propX: 15, propY: -8, propRot: -10, propScale: 1.02, propOpacity: 1, fx: "hearts", fxIntensity: 0.9, fx2: "sparkles", fx2Intensity: 0.85 },
        { t: 0.81, yaw: 0, x: 0, y: -0.6, lean: -2, headTilt: 4, expr: "happy", armL: 128, elbowL: 32, armR: 54, elbowR: 32, legL: 0, legR: 0, prop: "alien", propX: 17, propY: -10, propRot: 6, propScale: 0.9, propOpacity: 0.75, fx: "hearts", fxIntensity: 0.5, fx2: "sparkles", fx2Intensity: 0.45 },
        { t: 0.91, yaw: 0, x: 0, y: 0.2, lean: 0, headTilt: 1, expr: "happy", armL: 46, elbowL: 24, armR: 26, elbowR: 22, prop: "alien", propX: 20, propY: -15, propScale: 0.6, propOpacity: 0.2, fx: "sparkles", fxIntensity: 0.2, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, prop: "", propOpacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 5. 月球太空步 — Plants flag → buttery moonwalk glide while UFO photobombs overhead → cool salute!
      fluidClip("moonwalk", "月球太空步", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, prop: "flag", propX: 14, propY: 2, propOpacity: 0 },
        { t: 0.11, yaw: 0.74, x: 3.5, y: 0.6, lean: 8, headTilt: 4, expr: "happy", armL: 22, elbowL: 26, armR: 76, elbowR: 24, prop: "flag", propX: 15, propY: 3, propRot: 6, propOpacity: 1, fx: "sparkles", fxIntensity: 0.55, fxX: 10 },
        { t: 0.23, yaw: 0.82, x: 1.8, y: -1.4, lean: 11, headTilt: -6, expr: "happy", armL: 64, elbowL: 34, armR: -22, elbowR: 46, legL: 28, kneeL: 34, legR: -24, kneeR: 14, prop: "flag", propX: 16, propY: 3, propOpacity: 0.75, prop2: "ufo", prop2X: -20, prop2Y: -20, prop2Rot: 8, prop2Scale: 0.85, prop2Z: "back", prop2Opacity: 0.75, fx: "notes", fxIntensity: 0.65 },
        { t: 0.36, yaw: 0.80, x: -3.2, y: 0.4, lean: 9, headTilt: 5, expr: "bliss", armL: -20, elbowL: 44, armR: 68, elbowR: 32, legL: -24, kneeL: 14, legR: 28, kneeR: 34, prop: "flag", propX: 17, propY: 3, propOpacity: 0.35, prop2: "ufo", prop2X: -5, prop2Y: -18, prop2Rot: -6, prop2Scale: 1.0, prop2Z: "back", prop2Opacity: 1, fx: "notes", fxIntensity: 0.9 },
        { t: 0.49, yaw: 0.78, x: -7.2, y: -1.8, lean: 12, headTilt: -5, expr: "happy", armL: 66, elbowL: 34, armR: -18, elbowR: 44, legL: 26, kneeL: 32, legR: -22, kneeR: 16, prop: "flag", propOpacity: 0, prop2: "ufo", prop2X: 6, prop2Y: -19, prop2Rot: 8, prop2Scale: 1.06, prop2Z: "back", prop2Opacity: 1, fx: "notes", fxIntensity: 0.95, fx2: "stars", fx2Intensity: 0.85 },
        { t: 0.61, yaw: 0.62, x: -5.4, y: 0.2, lean: -5, headTilt: -10, pupilX: 0.55, expr: "shock", armL: 46, elbowL: 34, armR: 108, elbowR: 30, legL: -10, kneeL: 12, legR: 16, kneeR: 16, prop: "flag", propX: 14, propY: 3, propOpacity: 0.35, prop2: "ufo", prop2X: 14, prop2Y: -20, prop2Rot: -8, prop2Scale: 0.96, prop2Z: "back", prop2Opacity: 0.9, fx: "stars", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.7 },
        { t: 0.72, yaw: 0.26, x: -2.0, y: -0.8, lean: -7, headTilt: -12, pupilX: 0.4, expr: "starry", armL: 34, elbowL: 30, armR: 138, elbowR: 26, legL: 6, legR: -6, prop: "flag", propX: 13, propY: 3, propOpacity: 0.75, prop2: "ufo", prop2X: 22, prop2Y: -23, prop2Rot: -16, prop2Scale: 0.7, prop2Z: "back", prop2Opacity: 0.35, fx: "stars", fxIntensity: 0.95, fx2: "sparkles", fx2Intensity: 0.9 },
        { t: 0.83, yaw: 0, x: 0, y: -0.4, lean: 0, headTilt: 4, expr: "happy", armL: 20, elbowL: 20, armR: 136, elbowR: 68, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "flag", propX: 13, propY: 3, propRot: -4, propOpacity: 1, prop2: "ufo", prop2X: 25, prop2Y: -25, prop2Opacity: 0, fx: "sparkles", fxIntensity: 0.75, fx2: "stars", fx2Intensity: 0.4 },
        { t: 0.92, yaw: 0, x: 0, y: 0, lean: 0, headTilt: 0, expr: "bliss", armL: 18, elbowL: 18, armR: 72, elbowR: 42, prop: "flag", propX: 13, propY: 4, propOpacity: 0.45, fx: "sparkles", fxIntensity: 0.25, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, headTilt: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, prop: "", propOpacity: 0, prop2: "", prop2Opacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8600 }),
    ],
  });
}

// ============================================================================
// 7. 咖啡师 (女) — 拉花拉出猫 / 咖啡豆蹦迪 / 圣光手冲壶 / 奶泡变云朵 / 浓缩瞬间醒
// ============================================================================

function createBarista() {
  return makeChibiRole({
    id: "barista",
    name: "咖啡师",
    gender: "female",
    spec: {
      skin: "peach",
      hairStyle: "bun",
      hairColor: "#543224",
      hairHi: "#8c5740",
      coat: "cafe",
      hatKind: "barista",
      legs: "skirt",
      boots: "shoes",
    },
    idlePose: {
      armL: 16, elbowL: 22, armR: 18, elbowR: 24, blush: 0.55,
    },
    animations: [
      // 1. 拉花拉出猫 — Graceful milk pour → 3D foamy cat rises from latte → melts into heart-eyes!
      fluidClip("latte", "拉花拉出猫", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 22, armR: 18, elbowR: 24, prop: "pitcher", propX: 13, propY: -4, propOpacity: 0 },
        { t: 0.10, yaw: 0.62, x: -1.0, y: -0.6, lean: 5, headTilt: 4, pupilX: 0.65, expr: "happy", armL: 58, elbowL: 46, armR: 106, elbowR: 42, prop: "pitcher", propX: 14, propY: -5, propRot: -10, propOpacity: 1, prop2: "catLatte", prop2X: 10, prop2Y: 6, prop2Scale: 0.72, prop2Z: "front", prop2Opacity: 0.85 },
        { t: 0.22, yaw: 0.68, x: 0.5, y: 0.4, lean: 10, headTilt: 9, pupilX: 0.75, pupilY: 0.4, expr: "bliss", armL: 62, elbowL: 50, armR: 92, elbowR: 54, prop: "pitcher", propX: 13, propY: -4, propRot: 36, propOpacity: 1, prop2: "catLatte", prop2X: 11, prop2Y: 5, prop2Scale: 0.88, prop2Z: "front", prop2Opacity: 1, fx2: "steam", fx2Intensity: 0.75, fx2X: 8, fx2Y: 4 },
        { t: 0.34, yaw: 0.56, x: 0, y: -1.2, lean: -4, headTilt: -6, pupilX: 0.55, expr: "shock", hatLift: -1.5, armL: 72, elbowL: 48, armR: 114, elbowR: 42, prop: "pitcher", propX: 16, propY: -7, propRot: 12, propOpacity: 0.7, prop2: "catLatte", prop2X: 11, prop2Y: 3, prop2Scale: 1.06, prop2Z: "front", prop2Opacity: 1, fx: "sparkles", fxIntensity: 0.8, fx2: "steam", fx2Intensity: 0.9, fx2X: 8 },
        { t: 0.46, yaw: -0.18, x: -1.6, y: -3.0, squashX: 0.95, squashY: 1.05, lean: -6, headTilt: -9, pupilX: 0.55, blush: 0.95, expr: "heart", armL: 62, elbowL: 48, armR: 106, elbowR: 42, prop: "pitcher", propX: 19, propY: -7, propOpacity: 0, prop2: "catLatte", prop2X: 12, prop2Y: 0, prop2Rot: -7, prop2Scale: 1.15, prop2Z: "front", prop2Opacity: 1, fx: "hearts", fxIntensity: 1, fx2: "steam", fx2Intensity: 0.85, fx2X: 9 },
        { t: 0.58, yaw: 0.16, x: -1.0, y: -2.2, lean: 6, headTilt: 8, pupilX: 0.65, blush: 0.95, expr: "heart", armL: 58, elbowL: 44, armR: 112, elbowR: 38, prop2: "catLatte", prop2X: 12.5, prop2Y: -1, prop2Rot: 7, prop2Scale: 1.16, prop2Z: "front", prop2Opacity: 1, fx: "hearts", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.9 },
        { t: 0.70, yaw: -0.1, x: -0.8, y: -1.2, lean: -4, headTilt: -5, pupilX: 0.5, blush: 0.9, expr: "starry", armL: 54, elbowL: 42, armR: 102, elbowR: 44, prop2: "catLatte", prop2X: 12, prop2Y: 1, prop2Rot: -4, prop2Scale: 1.1, prop2Z: "front", prop2Opacity: 1, fx: "hearts", fxIntensity: 0.8, fx2: "sparkles", fx2Intensity: 0.85 },
        { t: 0.81, yaw: 0.06, x: -0.2, y: -0.4, lean: 2, headTilt: 4, blush: 0.75, expr: "bliss", armL: 44, elbowL: 38, armR: 84, elbowR: 44, prop2: "catLatte", prop2X: 11.5, prop2Y: 3, prop2Rot: 2, prop2Scale: 0.98, prop2Z: "front", prop2Opacity: 0.8, fx: "hearts", fxIntensity: 0.4, fx2: "sparkles", fx2Intensity: 0.45 },
        { t: 0.91, yaw: 0, x: 0, y: 0.2, lean: 0, headTilt: 2, expr: "happy", armL: 28, elbowL: 28, armR: 46, elbowR: 34, prop2: "catLatte", prop2X: 11, prop2Y: 5, prop2Scale: 0.85, prop2Z: "front", prop2Opacity: 0.3, fx: "hearts", fxIntensity: 0, fx2: "sparkles", fx2Intensity: 0.15 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, blush: 0.55, expr: "calm", armL: 16, elbowL: 22, armR: 18, elbowR: 24, prop: "", propOpacity: 0, prop2: "", prop2Opacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 2. 咖啡豆蹦迪 — Cranks wooden grinder with bouncy disco groove → catches fresh mug with smug wink!
      fluidClip("grind", "咖啡豆蹦迪", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 22, armR: 18, elbowR: 24, prop: "grinder", propX: 10, propY: 4, propOpacity: 0 },
        { t: 0.10, yaw: 0.56, x: -0.8, y: -0.8, lean: 5, headTilt: -5, expr: "happy", armL: 58, elbowL: 48, armR: 92, elbowR: 46, prop: "grinder", propX: 11, propY: 3, propRot: -8, propOpacity: 1 },
        { t: 0.21, yaw: 0.62, x: 1.4, y: -2.4, squashX: 0.96, squashY: 1.04, lean: 10, headTilt: 9, expr: "happy", armL: 62, elbowL: 50, armR: 124, elbowR: 32, legL: 16, legR: -14, prop: "grinder", propX: 11, propY: 1, propRot: 12, propOpacity: 1, fx: "notes", fxIntensity: 0.8 },
        { t: 0.33, yaw: 0.48, x: -1.4, y: 0.8, squashX: 1.05, squashY: 0.95, lean: -9, headTilt: -10, expr: "starry", armL: 66, elbowL: 52, armR: 72, elbowR: 56, legL: -16, legR: 16, prop: "grinder", propX: 10, propY: 3, propRot: -14, propOpacity: 1, fx: "notes", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.8 },
        { t: 0.45, yaw: 0.58, x: 1.6, y: -3.6, squashX: 0.94, squashY: 1.06, lean: 11, headTilt: 10, expr: "happy", armL: 72, elbowL: 48, armR: 132, elbowR: 28, legL: 20, kneeL: 24, legR: -18, prop: "grinder", propX: 10, propY: -2, propRot: 16, propOpacity: 0.95, fx: "notes", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.57, yaw: -0.28, x: -1.0, y: -4.2, lean: -7, headTilt: -7, expr: "smug", armL: 52, elbowL: 34, armR: 136, elbowR: 26, legL: 12, legR: -12, prop: "grinder", propX: 14, propY: -10, propRot: 28, propOpacity: 0, prop2: "coffee", prop2X: 10, prop2Y: -6, prop2Rot: -12, prop2Scale: 1.08, prop2Z: "front", prop2Opacity: 1, fx: "confetti", fxIntensity: 0.95, fx2: "notes", fx2Intensity: 0.8 },
        { t: 0.69, yaw: 0.16, x: 0.6, y: -1.2, lean: 5, headTilt: 7, expr: "wink", armL: 38, elbowL: 34, armR: 112, elbowR: 38, legL: 0, kneeL: 0, legR: 0, prop2: "coffee", prop2X: 11, prop2Y: -1, prop2Rot: 7, prop2Scale: 1.06, prop2Z: "front", prop2Opacity: 1, fx: "sparkles", fxIntensity: 0.95, fx2: "confetti", fx2Intensity: 0.7 },
        { t: 0.80, yaw: -0.08, x: -0.3, y: -0.2, lean: -3, headTilt: -5, expr: "happy", armL: 32, elbowL: 30, armR: 92, elbowR: 44, prop2: "coffee", prop2X: 10, prop2Y: 1, prop2Rot: -4, prop2Scale: 1.0, prop2Z: "front", prop2Opacity: 0.85, fx: "sparkles", fxIntensity: 0.6, fx2: "confetti", fx2Intensity: 0.25 },
        { t: 0.90, yaw: 0, x: 0, y: 0.2, lean: 0, headTilt: 2, expr: "happy", armL: 22, elbowL: 26, armR: 54, elbowR: 36, prop2: "coffee", prop2X: 11, prop2Y: 4, prop2Rot: 0, prop2Scale: 0.9, prop2Z: "front", prop2Opacity: 0.35, fx: "sparkles", fxIntensity: 0.25, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 16, elbowL: 22, armR: 18, elbowR: 24, prop: "", propOpacity: 0, prop2: "", prop2Opacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 3. 圣光手冲壶 — Zen pour-over from back/side → golden halo & aura lift sacred coffee mug → graceful bow!
      fluidClip("serve", "圣光手冲壶", [
        { t: 0.00, yaw: 0, back: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 22, armR: 18, elbowR: 24, prop: "kettle", propX: 12, propY: -2, propOpacity: 0 },
        { t: 0.12, yaw: 0.80, back: 0.85, y: -0.4, lean: 4, armL: 48, elbowL: 44, armR: 90, elbowR: 42, prop: "kettle", propX: 12, propY: -3, propOpacity: 0.8, fx2: "steam", fx2Intensity: 0.45 },
        { t: 0.25, yaw: 0.72, back: 0, x: 1.0, y: -0.6, lean: 9, headTilt: 8, pupilX: 0.7, expr: "bliss", armL: 58, elbowL: 48, armR: 96, elbowR: 48, prop: "kettle", propX: 13, propY: -3, propRot: 28, propOpacity: 1, fx2: "steam", fx2Intensity: 0.85, fx2X: 8 },
        { t: 0.37, yaw: 0.28, back: 0, x: -0.4, y: -1.4, lean: 2, headTilt: -4, expr: "starry", armL: 76, elbowL: 44, armR: 114, elbowR: 36, prop: "kettle", propX: 16, propY: -5, propRot: 10, propOpacity: 0.35, prop2: "coffee", prop2X: 12, prop2Y: 0, prop2Scale: 0.95, prop2Z: "front", prop2Opacity: 0.85, fx: "aura", fxIntensity: 0.7, fx2: "steam", fx2Intensity: 0.8, fx2X: 10 },
        { t: 0.49, yaw: -0.08, back: 0, x: -1.4, y: -3.4, squashX: 0.96, squashY: 1.04, lean: -3, headTilt: -8, blush: 0.9, expr: "bliss", armL: 118, elbowL: 36, armR: 132, elbowR: 28, prop: "kettle", propOpacity: 0, prop2: "coffee", prop2X: 13, prop2Y: -6, prop2Rot: -6, prop2Scale: 1.12, prop2Z: "front", prop2Opacity: 1, fx: "halo", fxIntensity: 1, fx2: "aura", fx2Intensity: 0.95 },
        { t: 0.61, yaw: 0.1, back: 0, x: -1.0, y: -2.4, lean: 4, headTilt: -5, blush: 0.9, expr: "starry", armL: 112, elbowL: 38, armR: 126, elbowR: 30, prop2: "coffee", prop2X: 13, prop2Y: -4, prop2Rot: 6, prop2Scale: 1.14, prop2Z: "front", prop2Opacity: 1, fx: "halo", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.72, yaw: 0, back: 0, x: -0.4, y: -1.2, lean: -2, headTilt: -3, blush: 0.85, expr: "bliss", armL: 86, elbowL: 42, armR: 108, elbowR: 36, prop2: "coffee", prop2X: 12, prop2Y: -1, prop2Rot: -2, prop2Scale: 1.06, prop2Z: "front", prop2Opacity: 1, fx: "halo", fxIntensity: 0.75, fx2: "sparkles", fx2Intensity: 0.9 },
        { t: 0.82, yaw: 0.12, back: 0, x: 0.2, y: 0.8, lean: 13, headTilt: 11, expr: "happy", armL: 58, elbowL: 44, armR: 84, elbowR: 40, prop2: "coffee", prop2X: 11, prop2Y: 2, prop2Rot: 0, prop2Scale: 1.0, prop2Z: "front", prop2Opacity: 0.85, fx: "sparkles", fxIntensity: 0.75, fx2: "hearts", fx2Intensity: 0.65 },
        { t: 0.91, yaw: 0, back: 0, x: 0, y: 0.2, lean: 4, headTilt: 3, expr: "happy", armL: 32, elbowL: 30, armR: 36, elbowR: 30, prop2: "coffee", prop2X: 9, prop2Y: 4, prop2Opacity: 0.3, fx: "sparkles", fxIntensity: 0.25, fx2: "hearts", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, blush: 0.55, expr: "calm", armL: 16, elbowL: 22, armR: 18, elbowR: 24, prop: "", propOpacity: 0, prop2: "", prop2Opacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 4. 奶泡变云朵 — Froths milk → fluffy cloud floats onto her head as cloud hat + cream nose boop!
      fluidClip("foam", "奶泡变云朵", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 22, armR: 18, elbowR: 24, prop: "pitcher", propX: 12, propY: 4, propOpacity: 0 },
        { t: 0.11, yaw: 0.58, x: -0.8, y: -0.4, lean: 5, headTilt: 4, expr: "happy", armL: 52, elbowL: 46, armR: 84, elbowR: 48, prop: "pitcher", propX: 12, propY: 4, propRot: -8, propOpacity: 1, fx: "foam", fxIntensity: 0.65, fxX: 8, fxY: 6 },
        { t: 0.23, yaw: 0.52, x: -1.4, y: -1.4, squashX: 0.96, squashY: 1.04, lean: -7, headTilt: -9, pupilX: 0.5, pupilY: -0.6, expr: "shock", hatLift: -2, armL: 78, elbowL: 42, armR: 112, elbowR: 36, prop: "pitcher", propX: 13, propY: 2, propRot: 12, propOpacity: 0.9, prop2: "foamCloud", prop2X: 10, prop2Y: -10, prop2Scale: 0.85, prop2Z: "front", prop2Opacity: 0.95, fx: "foam", fxIntensity: 1, fxX: 4 },
        { t: 0.36, yaw: 0, x: 0, y: 0.8, squashX: 1.05, squashY: 0.95, lean: -3, headTilt: -6, expr: "shock", headStyle: "cream", hatLift: -1, armL: 118, elbowL: 44, armR: 118, elbowR: 44, prop: "pitcher", propOpacity: 0, prop2: "foamCloud", prop2X: 0, prop2Y: -22, prop2Rot: -6, prop2Scale: 1.24, prop2Z: "front", prop2Opacity: 1, fx: "foam", fxIntensity: 0.75, fx2: "sparkles", fx2Intensity: 0.75 },
        { t: 0.49, yaw: -0.18, x: -0.6, y: -1.4, lean: -5, headTilt: 8, blush: 0.95, expr: "starry", headStyle: "cream", armL: 128, elbowL: 58, armR: 82, elbowR: 48, prop2: "foamCloud", prop2X: -1, prop2Y: -21, prop2Rot: 6, prop2Scale: 1.26, prop2Z: "front", prop2Opacity: 1, fx: "sparkles", fxIntensity: 0.95, fx2: "hearts", fx2Intensity: 0.85 },
        { t: 0.62, yaw: 0.18, x: 0.6, y: -0.6, lean: 5, headTilt: -7, blush: 0.95, expr: "bliss", headStyle: "cream", armL: 84, elbowL: 48, armR: 128, elbowR: 58, prop2: "foamCloud", prop2X: 1, prop2Y: -22, prop2Rot: -5, prop2Scale: 1.22, prop2Z: "front", prop2Opacity: 1, fx: "hearts", fxIntensity: 0.95, fx2: "sparkles", fx2Intensity: 0.85 },
        { t: 0.74, yaw: -0.08, x: -0.2, y: -0.4, lean: -2, headTilt: 4, blush: 0.85, expr: "happy", headStyle: "cream", armL: 62, elbowL: 44, armR: 118, elbowR: 68, prop2: "foamCloud", prop2X: 0, prop2Y: -24, prop2Rot: 4, prop2Scale: 1.12, prop2Z: "front", prop2Opacity: 0.85, fx: "sparkles", fxIntensity: 0.75, fx2: "hearts", fx2Intensity: 0.55 },
        { t: 0.84, yaw: 0, x: 0, y: 0, lean: 0, headTilt: -4, expr: "wink", headStyle: "", armL: 34, elbowL: 32, armR: 106, elbowR: 64, prop2: "foamCloud", prop2X: 2, prop2Y: -28, prop2Scale: 0.9, prop2Z: "front", prop2Opacity: 0.35, fx: "sparkles", fxIntensity: 0.45, fx2: "hearts", fx2Intensity: 0.15 },
        { t: 0.92, yaw: 0, x: 0, y: 0.1, lean: 0, headTilt: 2, expr: "happy", armL: 22, elbowL: 24, armR: 48, elbowR: 34, prop2: "foamCloud", prop2X: 3, prop2Y: -30, prop2Opacity: 0, fx: "sparkles", fxIntensity: 0.15, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, blush: 0.55, expr: "calm", headStyle: "", armL: 16, elbowL: 22, armR: 18, elbowR: 24, prop: "", propOpacity: 0, prop2: "", prop2Opacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 5. 浓缩瞬间醒 — Drowsy Zzz slouch → sips tiny espresso → instant electric starry levitation!
      fluidClip("espresso", "浓缩瞬间醒", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "sleepy", eyeOpen: 0.45, armL: 14, elbowL: 18, armR: 22, elbowR: 28, prop: "espresso", propX: 11, propY: 5, propOpacity: 0 },
        { t: 0.12, yaw: -0.18, x: -0.5, y: 2.2, squashX: 1.04, squashY: 0.94, lean: 7, headTilt: 14, eyeOpen: 0.2, mouthOpen: 0.4, expr: "sleepy", armL: 12, elbowL: 22, armR: 48, elbowR: 44, prop: "espresso", propX: 11, propY: 5, propRot: 8, propOpacity: 1, fx: "zzz", fxIntensity: 0.95 },
        { t: 0.25, yaw: 0.14, x: 0.4, y: 0.6, lean: -4, headTilt: -12, eyeOpen: 0.15, mouthOpen: 0.15, expr: "sleepy", armL: 20, elbowL: 24, armR: 118, elbowR: 78, prop: "espresso", propX: 5, propY: -7, propRot: -34, propOpacity: 1, fx: "zzz", fxIntensity: 0.25 },
        { t: 0.36, yaw: 0, x: 0, y: 1.8, squashX: 1.09, squashY: 0.90, lean: 0, headTilt: 0, eyeOpen: 1.15, pupilY: -0.3, expr: "shock", armL: 42, elbowL: 34, armR: 42, elbowR: 34, legL: 10, kneeL: 24, legR: -10, kneeR: 24, prop: "espresso", propX: 12, propY: 4, propRot: 0, propOpacity: 0.6, fx: "", fxIntensity: 0 },
        { t: 0.47, yaw: -0.14, x: 0, y: -8.6, squashX: 0.92, squashY: 1.09, lean: -6, headTilt: -7, eyeOpen: 1, expr: "starry", hatLift: -3.5, hatTilt: -10, armL: 152, elbowL: 18, armR: 152, elbowR: 18, legL: 24, kneeL: 26, legR: -24, kneeR: 26, prop: "espresso", propOpacity: 0, fx: "zap", fxIntensity: 1, fx2: "stars", fx2Intensity: 1 },
        { t: 0.59, yaw: 0.16, x: 0, y: -6.8, squashX: 0.96, squashY: 1.04, lean: 6, headTilt: 7, expr: "starry", hatLift: -2.2, hatTilt: 8, armL: 144, elbowL: 24, armR: 144, elbowR: 24, legL: -16, kneeL: 20, legR: 16, kneeR: 20, fx: "zap", fxIntensity: 0.95, fx2: "sparkles", fx2Intensity: 1 },
        { t: 0.70, yaw: -0.08, x: 0, y: -3.2, lean: -3, headTilt: -4, expr: "starry", hatLift: -1, hatTilt: -3, armL: 118, elbowL: 34, armR: 124, elbowR: 34, legL: 6, kneeL: 10, legR: -6, kneeR: 10, fx: "halo", fxIntensity: 0.75, fx2: "sparkles", fx2Intensity: 0.85 },
        { t: 0.81, yaw: 0, x: 0, y: 1.0, squashX: 1.05, squashY: 0.95, lean: 0, headTilt: -3, expr: "smug", hatLift: 0, hatTilt: 0, armL: 42, elbowL: 44, armR: 108, elbowR: 52, legL: 0, kneeL: 8, legR: 0, kneeR: 8, prop2: "coffee", prop2X: 11, prop2Y: 1, prop2Z: "front", prop2Opacity: 0.95, fx: "halo", fxIntensity: 0.85, fx2: "sparkles", fx2Intensity: 0.5 },
        { t: 0.91, yaw: 0, x: 0, y: 0, lean: 0, headTilt: 3, expr: "happy", armL: 24, elbowL: 26, armR: 54, elbowR: 34, prop2: "coffee", prop2X: 11, prop2Y: 4, prop2Opacity: 0.35, fx: "halo", fxIntensity: 0.25, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, eyeOpen: 1, mouthOpen: 0, expr: "calm", armL: 16, elbowL: 22, armR: 18, elbowR: 24, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "", propOpacity: 0, prop2: "", prop2Opacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8200 }),
    ],
  });
}

// ============================================================================
// 8. 侦探 (男) — 放大镜找猫 / 真相只有一个 / 问号排排站 / 泡泡烟斗术 / 秒戴假胡子
// ============================================================================

function createDetective() {
  return makeChibiRole({
    id: "detective",
    name: "侦探",
    gender: "male",
    spec: {
      skin: "peach",
      hairStyle: "sidepart",
      hairColor: "#422e23",
      hairHi: "#70503e",
      coat: "trench",
      hatKind: "detective",
      legs: "pants",
      boots: "shoes",
    },
    idlePose: {
      armL: 14, elbowL: 18, armR: 18, elbowR: 22,
    },
    animations: [
      // 1. 放大镜找猫 — Crouches peering through giant magnifier → cat pops out of box → melts into heart-eyes!
      fluidClip("inspect", "放大镜找猫", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 14, elbowL: 18, armR: 18, elbowR: 22, prop: "magnifier", propX: 12, propY: 2, propOpacity: 0 },
        { t: 0.11, yaw: 0.72, x: -1.5, y: 1.8, lean: 14, headTilt: 8, pupilX: 0.85, pupilY: 0.35, expr: "deadpan", armL: -18, elbowL: 34, armR: 84, elbowR: 38, legL: 14, kneeL: 26, legR: -12, kneeR: 22, prop: "magnifier", propX: 13, propY: 0, propScale: 1.12, propOpacity: 1 },
        { t: 0.24, yaw: 0.76, x: 0.5, y: 1.2, lean: 16, headTilt: 10, pupilX: 0.9, pupilY: 0.4, expr: "deadpan", armL: -20, elbowL: 36, armR: 92, elbowR: 34, legL: 16, kneeL: 24, legR: -14, kneeR: 20, prop: "magnifier", propX: 14, propY: -1, propScale: 1.28, propOpacity: 1, prop2: "catBox", prop2X: 18, prop2Y: 12, prop2Scale: 0.92, prop2Z: "front", prop2Opacity: 0.9, fx: "question", fxIntensity: 0.85, fxX: -4 },
        { t: 0.37, yaw: 0.54, x: -3.6, y: -1.8, squashX: 0.94, squashY: 1.06, lean: -12, headTilt: -10, hatLift: -3.8, hatTilt: -12, pupilX: 0.75, expr: "shock", armL: 108, elbowL: 34, armR: 98, elbowR: 36, legL: 20, kneeL: 14, legR: -16, kneeR: 12, prop: "magnifier", propX: 11, propY: -5, propRot: -24, propScale: 1.0, propOpacity: 0.85, prop2: "catBox", prop2X: 15, prop2Y: 5, prop2Rot: -8, prop2Scale: 1.08, prop2Z: "front", prop2Opacity: 1, fx: "exclaim", fxIntensity: 1, fxX: -8 },
        { t: 0.50, yaw: -0.14, x: -1.4, y: -1.4, lean: -5, headTilt: -8, pupilX: 0.55, blush: 0.95, expr: "heart", hatLift: 0, hatTilt: 4, armL: 58, elbowL: 48, armR: 88, elbowR: 46, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "magnifier", propOpacity: 0, prop2: "catBox", prop2X: 12, prop2Y: 5, prop2Rot: 6, prop2Scale: 1.05, prop2Z: "front", prop2Opacity: 1, fx: "hearts", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.85 },
        { t: 0.63, yaw: 0.16, x: -0.8, y: -0.6, lean: 5, headTilt: 7, pupilX: 0.6, blush: 0.95, expr: "bliss", armL: 56, elbowL: 46, armR: 92, elbowR: 44, prop2: "catBox", prop2X: 12, prop2Y: 4, prop2Rot: -6, prop2Scale: 1.06, prop2Z: "front", prop2Opacity: 1, fx: "hearts", fxIntensity: 0.95, fx2: "sparkles", fx2Intensity: 0.8 },
        { t: 0.74, yaw: -0.06, x: -0.6, y: -0.4, lean: -2, headTilt: -4, blush: 0.85, expr: "happy", armL: 52, elbowL: 44, armR: 84, elbowR: 46, prop2: "catBox", prop2X: 12, prop2Y: 6, prop2Rot: 3, prop2Scale: 1.0, prop2Z: "front", prop2Opacity: 0.9, fx: "hearts", fxIntensity: 0.6, fx2: "sparkles", fx2Intensity: 0.55 },
        { t: 0.84, yaw: 0, x: 0, y: 0.2, lean: 0, headTilt: -4, blush: 0.65, expr: "sweat", armL: 24, elbowL: 26, armR: 126, elbowR: 76, prop2: "catBox", prop2X: 12, prop2Y: 8, prop2Scale: 0.85, prop2Z: "front", prop2Opacity: 0.45, fx: "sweat", fxIntensity: 0.65, fx2: "hearts", fx2Intensity: 0.15 },
        { t: 0.92, yaw: 0, x: 0, y: 0, lean: 0, headTilt: 2, blush: 0.5, expr: "smug", armL: 16, elbowL: 20, armR: 54, elbowR: 38, prop2: "catBox", prop2X: 16, prop2Y: 12, prop2Opacity: 0, fx: "sweat", fxIntensity: 0.15, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, hatTilt: 0, blush: 0.45, expr: "calm", armL: 14, elbowL: 18, armR: 18, elbowR: 22, prop: "", propOpacity: 0, prop2: "", prop2Opacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 2. 真相只有一个 — Back-view brooding → lightbulb flash → dramatic spin + iconic finger point + anime glint!
      fluidClip("aha", "真相只有一个", [
        { t: 0.00, yaw: 0, back: 0, x: 0, y: 0, expr: "calm", armL: 14, elbowL: 18, armR: 18, elbowR: 22 },
        { t: 0.11, yaw: 0.82, back: 0.45, y: 0.4, lean: 5, armL: -14, elbowL: 34, armR: -14, elbowR: 34 },
        { t: 0.22, yaw: 0.12, back: 1, y: 0.6, lean: 4, headTilt: -6, armL: -20, elbowL: 42, armR: -20, elbowR: 42 },
        { t: 0.33, yaw: -0.15, back: 1, y: -2.0, lean: -3, headTilt: 7, hatLift: -2.2, armL: 36, elbowL: 30, armR: 84, elbowR: 34, fx: "lightbulb", fxIntensity: 1 },
        { t: 0.44, yaw: -0.78, back: 0.25, x: -1.5, y: -3.2, squashX: 0.94, squashY: 1.06, lean: -11, headTilt: 8, hatLift: -5.5, hatTilt: -15, expr: "glint", armL: -18, elbowL: 36, armR: 144, elbowR: 16, legL: 22, legR: -20, fx: "exclaim", fxIntensity: 1, fx2: "glint", fx2Intensity: 1 },
        { t: 0.56, yaw: 0.18, back: 0, x: 0.8, y: -1.6, lean: -7, headTilt: -6, hatLift: -4.2, hatTilt: -10, expr: "glint", armL: -16, elbowL: 36, armR: 146, elbowR: 14, legL: 20, legR: -18, fx: "exclaim", fxIntensity: 0.95, fx2: "glint", fx2Intensity: 1 },
        { t: 0.67, yaw: 0.26, back: 0, x: 1.0, y: -2.2, lean: -4, headTilt: 4, hatLift: -2.6, hatTilt: -5, expr: "starry", armL: -12, elbowL: 34, armR: 140, elbowR: 20, legL: 14, legR: -14, fx: "sparkles", fxIntensity: 0.9, fx2: "glint", fx2Intensity: 0.85 },
        { t: 0.78, yaw: 0.08, back: 0, x: 0, y: 0.4, squashX: 1.04, squashY: 0.96, lean: 3, headTilt: -6, hatLift: 0, hatTilt: 5, expr: "smug", armL: 58, elbowL: 46, armR: 130, elbowR: 74, legL: 0, legR: 0, prop: "notebook", propX: -11, propY: 3, propOpacity: 0.9, fx: "sparkles", fxIntensity: 0.85, fx2: "glint", fx2Intensity: 0.25 },
        { t: 0.89, yaw: 0, back: 0, x: 0, y: 0, lean: 0, headTilt: 3, hatTilt: 0, expr: "wink", armL: 26, elbowL: 24, armR: 54, elbowR: 36, prop: "notebook", propX: -12, propY: 5, propOpacity: 0.35, fx: "sparkles", fxIntensity: 0.3, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, hatTilt: 0, expr: "calm", armL: 14, elbowL: 18, armR: 18, elbowR: 22, prop: "", propOpacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 3. 问号排排站 — Suspicious left/right scans → ? pile up → snaps fingers turning into lightbulb & checkmark!
      fluidClip("clues", "问号排排站", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 14, elbowL: 18, armR: 18, elbowR: 22, prop: "notebook", propX: -10, propY: 4, propOpacity: 0 },
        { t: 0.11, yaw: -0.78, x: -2.0, y: 0.4, lean: -7, headTilt: 6, pupilX: -0.9, expr: "calm", armL: 74, elbowL: 50, armR: 26, elbowR: 30, prop: "notebook", propX: -11, propY: 3, propRot: -8, propOpacity: 1, fx: "question", fxIntensity: 0.9, fxX: -26 },
        { t: 0.24, yaw: 0.78, x: 2.0, y: 0.4, lean: 8, headTilt: -6, pupilX: 0.9, expr: "sweat", armL: 28, elbowL: 32, armR: 86, elbowR: 48, prop: "notebook", propX: 11, propY: 2, propRot: 8, propOpacity: 1, fx: "question", fxIntensity: 1, fxX: 0 },
        { t: 0.36, yaw: -0.35, x: -0.8, y: 0.8, lean: -5, headTilt: 8, pupilX: -0.6, expr: "sweat", armL: 68, elbowL: 50, armR: 118, elbowR: 82, prop: "notebook", propX: -10, propY: 3, propRot: -5, propOpacity: 1, fx: "question", fxIntensity: 1, fx2: "sweat", fx2Intensity: 0.75 },
        { t: 0.47, yaw: 0, x: 0, y: 1.2, squashX: 1.04, squashY: 0.96, lean: -4, headTilt: -11, expr: "dizzy", hatTilt: -8, armL: 62, elbowL: 52, armR: 132, elbowR: 86, prop: "notebook", propX: -10, propY: 4, propRot: -4, propOpacity: 1, fx: "question", fxIntensity: 1, fx2: "sweat", fx2Intensity: 0.9 },
        { t: 0.58, yaw: 0.12, x: 0, y: -4.8, squashX: 0.93, squashY: 1.08, lean: 4, headTilt: 6, hatLift: -3, hatTilt: 6, expr: "starry", armL: 86, elbowL: 38, armR: 150, elbowR: 20, legL: 18, legR: -18, prop: "notebook", propX: -11, propY: -1, propRot: -12, propOpacity: 1, fx: "lightbulb", fxIntensity: 1, fx2: "check", fx2Intensity: 0.95 },
        { t: 0.70, yaw: -0.1, x: 0, y: -1.4, lean: -2, headTilt: -4, hatLift: 0, hatTilt: 0, expr: "smug", armL: 74, elbowL: 48, armR: 118, elbowR: 34, legL: 0, legR: 0, prop: "notebook", propX: -8, propY: 2, propRot: 4, propOpacity: 1, fx: "check", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.9 },
        { t: 0.81, yaw: 0.08, x: 0.2, y: -0.4, lean: 3, headTilt: 4, expr: "smug", armL: 66, elbowL: 48, armR: 86, elbowR: 46, prop: "notebook", propX: -8, propY: 3, propRot: -2, propOpacity: 0.85, fx: "check", fxIntensity: 0.65, fx2: "sparkles", fx2Intensity: 0.65 },
        { t: 0.91, yaw: 0, x: 0, y: 0.2, lean: 1, headTilt: 2, expr: "wink", armL: 38, elbowL: 34, armR: 48, elbowR: 36, prop: "notebook", propX: -9, propY: 5, propRot: 0, propOpacity: 0.35, fx: "sparkles", fxIntensity: 0.3, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 14, elbowL: 18, armR: 18, elbowR: 22, prop: "", propOpacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 4. 泡泡烟斗术 — Solemnly puffs wooden pipe → blows iridescent soap bubbles with deadpan pride → pops one!
      fluidClip("pipe", "泡泡烟斗术", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 14, elbowL: 18, armR: 18, elbowR: 22, prop: "pipe", propX: 11, propY: -3, propOpacity: 0 },
        { t: 0.11, yaw: 0.68, x: -0.8, y: 0, lean: -3, headTilt: -5, expr: "calm", armL: -18, elbowL: 38, armR: 108, elbowR: 66, prop: "pipe", propX: 11, propY: -5, propRot: -8, propOpacity: 1 },
        { t: 0.23, yaw: 0.72, x: -1.0, y: 0.6, squashX: 0.98, squashY: 1.04, lean: -5, headTilt: -8, eyeOpen: 0.16, expr: "calm", armL: -20, elbowL: 40, armR: 112, elbowR: 72, prop: "pipe", propX: 10, propY: -6, propRot: -12, propOpacity: 1 },
        { t: 0.36, yaw: 0.68, x: -0.4, y: -0.6, lean: -4, headTilt: -6, pupilX: 0.6, pupilY: -0.5, expr: "deadpan", armL: -16, elbowL: 36, armR: 98, elbowR: 56, prop: "pipe", propX: 12, propY: -5, propRot: -4, propOpacity: 1, fx: "bubbles", fxIntensity: 0.9, fxX: 6 },
        { t: 0.49, yaw: 0.60, x: 0.2, y: -1.2, lean: -7, headTilt: -10, pupilX: 0.5, pupilY: -0.7, expr: "deadpan", armL: 18, elbowL: 28, armR: 94, elbowR: 52, prop: "pipe", propX: 12, propY: -5, propRot: -6, propOpacity: 1, fx: "bubbles", fxIntensity: 1, fxX: 4, fx2: "sparkles", fx2Intensity: 0.45 },
        { t: 0.62, yaw: 0.50, x: 0.6, y: -0.8, lean: -3, headTilt: -7, pupilX: 0.45, pupilY: -0.6, expr: "deadpan", armL: 78, elbowL: 36, armR: 90, elbowR: 50, prop: "pipe", propX: 12, propY: -4, propRot: -2, propOpacity: 1, fx: "bubbles", fxIntensity: 1, fxX: 2, fx2: "sparkles", fx2Intensity: 0.7 },
        { t: 0.74, yaw: 0.32, x: 0.8, y: -1.6, lean: 5, headTilt: 5, pupilX: 0.4, expr: "smug", armL: 138, elbowL: 22, armR: 76, elbowR: 48, prop: "pipe", propX: 11, propY: -2, propRot: 4, propOpacity: 0.95, fx: "bubbles", fxIntensity: 0.7, fx2: "sparkles", fx2Intensity: 1 },
        { t: 0.84, yaw: 0.08, x: 0.2, y: -0.4, lean: 2, headTilt: -4, expr: "wink", armL: 84, elbowL: 34, armR: 56, elbowR: 42, prop: "pipe", propX: 11, propY: 0, propOpacity: 0.65, fx: "bubbles", fxIntensity: 0.4, fx2: "sparkles", fx2Intensity: 0.55 },
        { t: 0.92, yaw: 0, x: 0, y: 0, lean: 0, headTilt: 1, expr: "happy", armL: 32, elbowL: 24, armR: 34, elbowR: 30, prop: "pipe", propX: 11, propY: 2, propOpacity: 0.25, fx: "bubbles", fxIntensity: 0.15, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, eyeOpen: 1, expr: "calm", armL: 14, elbowL: 18, armR: 18, elbowR: 22, prop: "", propOpacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 5. 秒戴假胡子 — Trench-coat swirl + smoke poof → emerges in cool shades & curly mustache → cheeky wink!
      fluidClip("disguise", "秒戴假胡子", [
        { t: 0.00, yaw: 0, back: 0, x: 0, y: 0, expr: "calm", armL: 14, elbowL: 18, armR: 18, elbowR: 22 },
        { t: 0.11, yaw: 0.84, back: 0.5, y: 0.6, lean: -5, armL: 78, elbowL: 34, armR: 78, elbowR: 34 },
        { t: 0.22, yaw: 0.1, back: 1, y: -0.6, lean: 5, armL: 98, elbowL: 24, armR: 98, elbowR: 24, fx: "smoke", fxIntensity: 0.65 },
        { t: 0.33, yaw: -0.82, back: 0.35, y: -2.4, squashX: 0.94, squashY: 1.06, lean: -8, armL: 124, elbowL: 22, armR: 124, elbowR: 22, prop2: "smokePoof", prop2X: 0, prop2Y: 0, prop2Scale: 1.48, prop2Z: "front", prop2Opacity: 1, fx: "smoke", fxIntensity: 1 },
        { t: 0.45, yaw: -0.22, back: 0, x: -1.0, y: -1.2, lean: -7, headTilt: -8, hatTilt: -8, expr: "smug", headStyle: "disguise", armL: -18, elbowL: 38, armR: 128, elbowR: 62, prop: "magnifier", propX: 13, propY: -2, propRot: -10, propOpacity: 1, prop2: "smokePoof", prop2X: 0, prop2Y: -4, prop2Scale: 1.15, prop2Z: "front", prop2Opacity: 0, fx: "glint", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.9 },
        { t: 0.58, yaw: 0.24, back: 0, x: 1.2, y: -0.6, lean: 7, headTilt: 8, hatTilt: 8, expr: "smug", headStyle: "disguise", armL: 52, elbowL: 44, armR: 118, elbowR: 52, prop: "magnifier", propX: 13, propY: -3, propRot: 10, propOpacity: 1, fx: "sparkles", fxIntensity: 0.95, fx2: "glint", fx2Intensity: 0.8 },
        { t: 0.69, yaw: -0.14, back: 0, x: -0.5, y: -1.0, lean: -4, headTilt: -5, hatTilt: -5, expr: "smug", headStyle: "disguise", armL: 36, elbowL: 36, armR: 124, elbowR: 66, prop: "magnifier", propX: 13, propY: -1, propRot: -6, propOpacity: 1, fx: "sparkles", fxIntensity: 0.85, fx2: "glint", fx2Intensity: 0.55 },
        { t: 0.80, yaw: 0, back: 0, x: 0, y: -1.8, lean: -2, headTilt: 5, hatLift: -2.2, hatTilt: 0, expr: "wink", headStyle: "", armL: 30, elbowL: 28, armR: 92, elbowR: 48, prop: "magnifier", propX: 12, propY: 0, propOpacity: 0.7, fx: "sparkles", fxIntensity: 0.8, fx2: "", fx2Intensity: 0 },
        { t: 0.91, yaw: 0, back: 0, x: 0, y: 0, lean: 0, headTilt: 2, hatLift: 0, expr: "happy", armL: 18, elbowL: 22, armR: 42, elbowR: 32, prop: "magnifier", propX: 12, propY: 3, propOpacity: 0.25, fx: "sparkles", fxIntensity: 0.25 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", headStyle: "", armL: 14, elbowL: 18, armR: 18, elbowR: 22, prop: "", propOpacity: 0, prop2: "", prop2Opacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8600 }),
    ],
  });
}

// ============================================================================
// 9. 音乐家 (女) — 吉他弹飞音 / 耳机摇摆魂 / 电吉他召唤 / 飙高音震云 / 节奏摇摇乐
// ============================================================================

function createMusician() {
  return makeChibiRole({
    id: "musician",
    name: "音乐家",
    gender: "female",
    spec: {
      skin: "fair",
      hairStyle: "twintails",
      hairColor: "#7c2d6e",
      hairHi: "#b84ca4",
      coat: "jacket",
      hatKind: "headphones",
      legs: "skirt",
      boots: "boots",
    },
    idlePose: {
      armL: 18, elbowL: 20, armR: 18, elbowR: 20, blush: 0.5,
    },
    animations: [
      // 1. 吉他弹飞音 — Smooth guitar strum → colorful notes lift her floating off the ground like balloons!
      fluidClip("strum", "吉他弹飞音", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 18, elbowL: 20, armR: 18, elbowR: 20, prop: "guitar", propX: 4, propY: 4, propOpacity: 0 },
        { t: 0.10, yaw: 0.52, x: -0.8, y: 0.4, lean: 4, headTilt: 5, expr: "happy", armL: 64, elbowL: 52, armR: 50, elbowR: 60, prop: "guitar", propX: 4, propY: 4, propRot: 12, propOpacity: 1, fx: "notes", fxIntensity: 0.45 },
        { t: 0.22, yaw: 0.58, x: 0.6, y: -1.4, lean: -7, headTilt: -7, expr: "happy", armL: 72, elbowL: 48, armR: 98, elbowR: 36, prop: "guitar", propX: 4, propY: 2, propRot: -10, propOpacity: 1, fx: "notes", fxIntensity: 0.9 },
        { t: 0.35, yaw: 0.40, x: 1.5, y: -7.8, squashX: 0.95, squashY: 1.05, lean: -9, headTilt: -10, blush: 0.85, expr: "bliss", armL: 84, elbowL: 44, armR: 112, elbowR: 34, legL: 24, kneeL: 34, legR: -18, kneeR: 24, prop: "guitar", propX: 3, propY: 0, propRot: -18, propOpacity: 1, fx: "notes", fxIntensity: 1, fx2: "hearts", fx2Intensity: 0.85 },
        { t: 0.49, yaw: -0.34, x: -1.6, y: -9.2, lean: 9, headTilt: 10, blush: 0.9, expr: "starry", armL: 92, elbowL: 40, armR: 124, elbowR: 30, legL: -20, kneeL: 24, legR: 26, kneeR: 34, prop: "guitar", propX: 1, propY: -1, propRot: 12, propOpacity: 1, fx: "notes", fxIntensity: 1, fx2: "hearts", fx2Intensity: 0.95 },
        { t: 0.62, yaw: 0.22, x: 1.0, y: -7.4, lean: -6, headTilt: -8, blush: 0.85, expr: "bliss", armL: 118, elbowL: 32, armR: 134, elbowR: 28, legL: 16, kneeL: 22, legR: -16, kneeR: 22, prop: "guitar", propX: 3, propY: -2, propRot: -14, propOpacity: 1, fx: "notes", fxIntensity: 0.95, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.75, yaw: -0.06, x: -0.2, y: -3.2, lean: 3, headTilt: 5, expr: "happy", armL: 102, elbowL: 36, armR: 116, elbowR: 34, legL: 6, kneeL: 10, legR: -6, kneeR: 10, prop: "guitar", propX: 4, propY: 0, propRot: 6, propOpacity: 1, fx: "sparkles", fxIntensity: 0.9, fx2: "notes", fx2Intensity: 0.65 },
        { t: 0.85, yaw: 0, x: 0, y: 0.8, squashX: 1.05, squashY: 0.95, lean: 2, headTilt: -4, expr: "wink", armL: 58, elbowL: 44, armR: 62, elbowR: 44, legL: 0, kneeL: 8, legR: 0, kneeR: 8, prop: "guitar", propX: 4, propY: 4, propRot: 4, propOpacity: 0.6, fx: "sparkles", fxIntensity: 0.55, fx2: "notes", fx2Intensity: 0.2 },
        { t: 0.93, yaw: 0, x: 0, y: 0, lean: 0, headTilt: 2, expr: "happy", armL: 32, elbowL: 28, armR: 34, elbowR: 28, prop: "guitar", propX: 4, propY: 5, propOpacity: 0.2, fx: "sparkles", fxIntensity: 0.2, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, blush: 0.5, expr: "calm", armL: 18, elbowL: 20, armR: 18, elbowR: 20, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "", propOpacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 2. 耳机摇摆魂 — Hands on headphones → silky slow groove sway with glowing equalizer bars!
      fluidClip("bass", "耳机摇摆魂", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 18, elbowL: 20, armR: 18, elbowR: 20 },
        { t: 0.11, yaw: -0.18, x: -0.6, y: -0.4, lean: -4, headTilt: -5, expr: "happy", armL: 132, elbowL: 84, armR: 132, elbowR: 84, fx: "musicbars", fxIntensity: 0.6 },
        { t: 0.23, yaw: -0.62, x: -3.2, y: 1.4, squashX: 1.04, squashY: 0.96, lean: -12, headTilt: -14, blush: 0.8, expr: "bliss", armL: 134, elbowL: 86, armR: 130, elbowR: 82, legL: 16, kneeL: 20, legR: -10, kneeR: 12, fx: "musicbars", fxIntensity: 1, fx2: "soundwave", fx2Intensity: 0.9, fx2X: -12 },
        { t: 0.36, yaw: 0.08, x: 0.2, y: -2.0, squashX: 0.96, squashY: 1.04, lean: 3, headTilt: 4, expr: "bliss", armL: 130, elbowL: 82, armR: 134, elbowR: 86, legL: 0, kneeL: 6, legR: 0, kneeR: 6, fx: "musicbars", fxIntensity: 1, fx2: "notes", fx2Intensity: 0.85 },
        { t: 0.50, yaw: 0.62, x: 3.2, y: 1.2, squashX: 1.04, squashY: 0.96, lean: 12, headTilt: 14, blush: 0.85, expr: "bliss", armL: 130, elbowL: 82, armR: 134, elbowR: 86, legL: 10, kneeL: 12, legR: -16, kneeR: 20, fx: "musicbars", fxIntensity: 1, fx2: "notes", fx2Intensity: 1 },
        { t: 0.63, yaw: -0.42, x: -2.0, y: -1.4, lean: -9, headTilt: -11, blush: 0.85, expr: "starry", armL: 132, elbowL: 84, armR: 136, elbowR: 78, legL: 12, kneeL: 14, legR: -8, kneeR: 10, fx: "musicbars", fxIntensity: 0.95, fx2: "sparkles", fx2Intensity: 0.85 },
        { t: 0.75, yaw: 0.16, x: 0.6, y: -2.0, lean: 5, headTilt: 7, blush: 0.85, expr: "heart", armL: 128, elbowL: 78, armR: 146, elbowR: 28, legL: 0, kneeL: 0, legR: 0, kneeR: 0, fx: "sparkles", fxIntensity: 0.95, fx2: "notes", fx2Intensity: 0.75 },
        { t: 0.85, yaw: 0, x: 0, y: 0.2, lean: -2, headTilt: -4, expr: "wink", armL: 78, elbowL: 52, armR: 88, elbowR: 44, fx: "sparkles", fxIntensity: 0.55, fx2: "notes", fx2Intensity: 0.3 },
        { t: 0.93, yaw: 0, x: 0, y: 0, lean: 0, headTilt: 2, expr: "happy", armL: 36, elbowL: 30, armR: 40, elbowR: 30, fx: "sparkles", fxIntensity: 0.2, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, blush: 0.5, expr: "calm", armL: 18, elbowL: 20, armR: 18, elbowR: 20, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 3. 电吉他召唤 — Wide rock stance → summons crackling lightning & starlight aura → rockstar bow!
      fluidClip("solo", "电吉他召唤", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 18, elbowL: 20, armR: 18, elbowR: 20, prop: "guitar", propX: 3, propY: 4, propOpacity: 0 },
        { t: 0.11, yaw: -0.48, x: -1.2, y: 1.6, squashX: 1.06, squashY: 0.94, lean: -6, headTilt: 6, expr: "smug", armL: 68, elbowL: 48, armR: 58, elbowR: 54, legL: 22, kneeL: 18, legR: -22, kneeR: 18, prop: "guitar", propX: 2, propY: 4, propRot: 14, propOpacity: 1 },
        { t: 0.23, yaw: 0.56, x: 1.2, y: -1.8, lean: -12, headTilt: -10, expr: "starry", armL: 122, elbowL: 32, armR: 134, elbowR: 26, legL: 18, legR: -20, prop: "guitar", propX: 5, propY: -5, propRot: -28, propOpacity: 1, fx: "zap", fxIntensity: 0.85 },
        { t: 0.36, yaw: 0.26, x: 0.4, y: -8.6, squashX: 0.93, squashY: 1.08, lean: 10, headTilt: -12, expr: "starry", armL: 146, elbowL: 20, armR: 150, elbowR: 18, legL: 32, kneeL: 42, legR: -26, kneeR: 28, prop: "guitar", propX: 11, propY: -3, propRot: -28, propOpacity: 1, fx: "zap", fxIntensity: 1, fx2: "stars", fx2Intensity: 1 },
        { t: 0.50, yaw: -0.34, x: -1.2, y: -7.2, lean: -11, headTilt: 11, expr: "starry", armL: 140, elbowL: 24, armR: 146, elbowR: 22, legL: -24, kneeL: 28, legR: 28, kneeR: 36, prop: "guitar", propX: 10, propY: -2, propRot: -14, propOpacity: 1, fx: "zap", fxIntensity: 0.95, fx2: "aura", fx2Intensity: 1 },
        { t: 0.63, yaw: 0.14, x: 0.2, y: -4.2, lean: 6, headTilt: -6, expr: "happy", armL: 132, elbowL: 28, armR: 138, elbowR: 26, legL: 14, kneeL: 18, legR: -14, kneeR: 18, prop: "guitar", propX: 9, propY: 0, propRot: -16, propOpacity: 1, fx: "stars", fxIntensity: 1, fx2: "aura", fx2Intensity: 0.8 },
        { t: 0.75, yaw: 0, x: 0, y: 1.2, squashX: 1.05, squashY: 0.95, lean: 15, headTilt: 12, expr: "happy", armL: 34, elbowL: 30, armR: 116, elbowR: 28, legL: 8, kneeL: 12, legR: -8, kneeR: 12, prop: "guitar", propX: 4, propY: 4, propRot: 18, propOpacity: 0.95, fx: "stars", fxIntensity: 0.85, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.85, yaw: 0, x: 0, y: 0, lean: 4, headTilt: -5, expr: "wink", armL: 30, elbowL: 28, armR: 72, elbowR: 40, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "guitar", propX: 4, propY: 4, propRot: 8, propOpacity: 0.6, fx: "sparkles", fxIntensity: 0.5, fx2: "stars", fx2Intensity: 0.3 },
        { t: 0.93, yaw: 0, x: 0, y: 0, lean: 0, headTilt: 2, expr: "happy", armL: 22, elbowL: 22, armR: 36, elbowR: 28, prop: "guitar", propX: 4, propY: 5, propOpacity: 0.2, fx: "sparkles", fxIntensity: 0.15, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 18, elbowL: 20, armR: 18, elbowR: 20, prop: "", propOpacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8800 }),

      // 4. 飙高音震云 — Clears throat with retro mic → belts operatic high note shaking a cloud overhead → shy blush!
      fluidClip("mic", "飙高音震云", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 18, elbowL: 20, armR: 18, elbowR: 20, prop: "mic", propX: 11, propY: -1, propOpacity: 0 },
        { t: 0.11, yaw: 0.62, x: -0.8, y: 0, lean: 3, headTilt: 4, expr: "calm", armL: 26, elbowL: 28, armR: 102, elbowR: 62, prop: "mic", propX: 11, propY: -2, propRot: -8, propOpacity: 1 },
        { t: 0.22, yaw: 0.66, x: -1.0, y: -0.6, squashX: 0.94, squashY: 1.07, lean: -4, headTilt: -8, eyeOpen: 0.18, expr: "calm", armL: 78, elbowL: 42, armR: 108, elbowR: 68, prop: "mic", propX: 10, propY: -3, propRot: -12, propOpacity: 1 },
        { t: 0.34, yaw: 0.60, x: -1.8, y: -2.4, squashX: 0.95, squashY: 1.06, lean: -14, headTilt: -15, mouthOpen: 0.95, expr: "angry", armL: 146, elbowL: 22, armR: 114, elbowR: 64, legL: 18, legR: -16, prop: "mic", propX: 10, propY: -4, propRot: -18, propOpacity: 1, prop2: "cloud", prop2X: 0, prop2Y: -22, prop2Rot: -12, prop2Scale: 0.95, prop2Z: "back", prop2Opacity: 0.85, fx: "soundwave", fxIntensity: 1, fx2: "notes", fx2Intensity: 0.75 },
        { t: 0.47, yaw: 0.56, x: -1.4, y: -3.0, lean: -16, headTilt: -18, mouthOpen: 1.0, expr: "shock", armL: 152, elbowL: 18, armR: 118, elbowR: 62, legL: 22, legR: -18, prop: "mic", propX: 9, propY: -4, propRot: -22, propOpacity: 1, prop2: "cloud", prop2X: 1, prop2Y: -22, prop2Rot: 14, prop2Scale: 1.18, prop2Z: "back", prop2Opacity: 1, fx: "soundwave", fxIntensity: 1, fx2: "notes", fx2Intensity: 1 },
        { t: 0.59, yaw: 0.48, x: -1.0, y: -2.2, lean: -12, headTilt: -14, mouthOpen: 0.85, expr: "shock", armL: 142, elbowL: 24, armR: 112, elbowR: 60, legL: 14, legR: -12, prop: "mic", propX: 10, propY: -3, propRot: -16, propOpacity: 1, prop2: "cloud", prop2X: -1, prop2Y: -23, prop2Rot: -12, prop2Scale: 1.14, prop2Z: "back", prop2Opacity: 1, fx: "soundwave", fxIntensity: 0.9, fx2: "stars", fx2Intensity: 0.9 },
        { t: 0.71, yaw: 0.14, x: -0.2, y: 0.2, lean: 3, headTilt: 8, mouthOpen: 0, blush: 0.95, expr: "sweat", armL: 62, elbowL: 78, armR: 92, elbowR: 56, legL: 0, legR: 0, prop: "mic", propX: 11, propY: -1, propRot: 0, propOpacity: 0.95, prop2: "cloud", prop2X: 0, prop2Y: -25, prop2Rot: 6, prop2Scale: 0.88, prop2Z: "back", prop2Opacity: 0.4, fx: "sparkles", fxIntensity: 0.85, fx2: "sweat", fx2Intensity: 0.75 },
        { t: 0.82, yaw: 0, x: 0, y: -0.4, lean: -2, headTilt: -6, blush: 0.9, expr: "bliss", armL: 52, elbowL: 66, armR: 68, elbowR: 48, prop: "mic", propX: 11, propY: 1, propOpacity: 0.65, prop2: "cloud", prop2X: 0, prop2Y: -28, prop2Opacity: 0, fx: "hearts", fxIntensity: 0.7, fx2: "sparkles", fx2Intensity: 0.45 },
        { t: 0.92, yaw: 0, x: 0, y: 0, lean: 0, headTilt: 2, blush: 0.65, expr: "happy", armL: 28, elbowL: 30, armR: 34, elbowR: 30, prop: "mic", propX: 11, propY: 3, propOpacity: 0.25, fx: "hearts", fxIntensity: 0.2, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, mouthOpen: 0, blush: 0.5, expr: "calm", armL: 18, elbowL: 20, armR: 18, elbowR: 20, prop: "", propOpacity: 0, prop2: "", prop2Opacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 5. 节奏摇摇乐 — Smooth rhythmic rock sway & bouncy twintails (zero twitch!) with equalizer bars & confetti!
      fluidClip("headbang", "节奏摇摇乐", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 18, elbowL: 20, armR: 18, elbowR: 20, prop: "mic", propX: 11, propY: 0, propOpacity: 0 },
        { t: 0.10, yaw: -0.22, x: -0.6, y: 0.6, lean: -4, headTilt: -6, expr: "happy", armL: 48, elbowL: 40, armR: 98, elbowR: 58, legL: 16, legR: -16, prop: "mic", propX: 11, propY: 0, propOpacity: 1, fx: "musicbars", fxIntensity: 0.7 },
        { t: 0.22, yaw: -0.58, x: -2.4, y: 1.8, squashX: 1.06, squashY: 0.94, lean: -12, headTilt: -16, expr: "happy", armL: 78, elbowL: 42, armR: 92, elbowR: 62, legL: 22, kneeL: 24, legR: -18, kneeR: 22, prop: "mic", propX: 10, propY: 1, propRot: -14, propOpacity: 1, fx: "musicbars", fxIntensity: 1 },
        { t: 0.35, yaw: 0.58, x: 2.4, y: -5.8, squashX: 0.94, squashY: 1.07, lean: 12, headTilt: 16, expr: "starry", armL: 148, elbowL: 20, armR: 138, elbowR: 32, legL: -18, kneeL: 22, legR: 24, kneeR: 28, prop: "mic", propX: 12, propY: -5, propRot: 18, propOpacity: 1, fx: "musicbars", fxIntensity: 1, fx2: "confetti", fx2Intensity: 0.9 },
        { t: 0.48, yaw: -0.46, x: -2.0, y: 1.2, squashX: 1.05, squashY: 0.95, lean: -10, headTilt: -14, expr: "happy", armL: 84, elbowL: 44, armR: 102, elbowR: 54, legL: 20, kneeL: 22, legR: -18, kneeR: 20, prop: "mic", propX: 10, propY: 0, propRot: -12, propOpacity: 1, fx: "musicbars", fxIntensity: 1, fx2: "notes", fx2Intensity: 0.95 },
        { t: 0.61, yaw: 0.34, x: 1.2, y: -4.8, squashX: 0.95, squashY: 1.06, lean: 8, headTilt: 10, expr: "starry", armL: 146, elbowL: 22, armR: 144, elbowR: 26, legL: -14, kneeL: 18, legR: 18, kneeR: 22, prop: "mic", propX: 12, propY: -5, propRot: 14, propOpacity: 1, fx: "confetti", fxIntensity: 1, fx2: "musicbars", fx2Intensity: 0.95 },
        { t: 0.73, yaw: -0.1, x: -0.3, y: -1.6, lean: -4, headTilt: -6, expr: "wink", armL: 136, elbowL: 28, armR: 138, elbowR: 30, legL: 6, kneeL: 8, legR: -6, kneeR: 8, prop: "mic", propX: 11, propY: -2, propRot: -6, propOpacity: 0.95, fx: "confetti", fxIntensity: 0.9, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.84, yaw: 0, x: 0, y: 0.6, squashX: 1.03, squashY: 0.97, lean: 2, headTilt: 4, expr: "happy", armL: 58, elbowL: 38, armR: 72, elbowR: 44, legL: 0, kneeL: 6, legR: 0, kneeR: 6, prop: "mic", propX: 11, propY: 1, propOpacity: 0.55, fx: "sparkles", fxIntensity: 0.5, fx2: "confetti", fx2Intensity: 0.3 },
        { t: 0.93, yaw: 0, x: 0, y: 0, lean: 0, headTilt: -1, expr: "happy", armL: 28, elbowL: 26, armR: 32, elbowR: 28, prop: "mic", propX: 11, propY: 3, propOpacity: 0.2, fx: "sparkles", fxIntensity: 0.15, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 18, elbowL: 20, armR: 18, elbowR: 20, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "", propOpacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8200 }),
    ],
  });
}

// ============================================================================
// 10. 消防员 (男) — 水炮变彩虹 / 头盔迪斯科 / 浓烟里吃面 / 云梯摘星星 / 泡沫堆雪人
// ============================================================================

function createFirefighter() {
  return makeChibiRole({
    id: "firefighter",
    name: "消防员",
    gender: "male",
    spec: {
      skin: "warm",
      hairStyle: "spiky",
      hairColor: "#2b211c",
      coat: "fire",
      hatKind: "fire",
      legs: "pants",
      boots: "boots",
    },
    idlePose: {
      armL: 16, elbowL: 18, armR: 16, elbowR: 18,
    },
    animations: [
      // 1. 水炮变彩虹 — Braces wide aiming fire hose → sparkling water spray paints a full rainbow overhead → proud salute!
      fluidClip("hose", "水炮变彩虹", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, prop: "hose", propX: 11, propY: 4, propOpacity: 0 },
        { t: 0.11, yaw: 0.72, x: -1.0, y: 0.8, lean: 4, headTilt: 4, pupilX: 0.7, expr: "calm", armL: 62, elbowL: 48, armR: 78, elbowR: 40, legL: 22, kneeL: 16, legR: -20, kneeR: 14, prop: "hose", propX: 12, propY: 4, propRot: 0, propOpacity: 1 },
        { t: 0.23, yaw: 0.74, x: -3.2, y: 1.0, squashX: 1.06, squashY: 0.94, lean: -12, headTilt: -5, mouthOpen: 0.55, expr: "angry", armL: 68, elbowL: 46, armR: 84, elbowR: 34, legL: 26, kneeL: 22, legR: -22, kneeR: 18, prop: "hose", propX: 12, propY: 3, propRot: -12, propOpacity: 1, fx2: "bubbles", fx2Intensity: 0.95, fx2X: 12, fx2Y: 4 },
        { t: 0.36, yaw: 0.68, x: -2.6, y: -0.4, lean: -9, headTilt: -8, mouthOpen: 0.2, expr: "starry", armL: 74, elbowL: 42, armR: 96, elbowR: 30, legL: 22, kneeL: 16, legR: -18, kneeR: 14, prop: "hose", propX: 12, propY: 1, propRot: -22, propOpacity: 1, fx: "rainbow", fxIntensity: 0.75, fx2: "bubbles", fx2Intensity: 0.85, fx2X: 10 },
        { t: 0.49, yaw: 0.52, x: -1.6, y: -1.4, lean: -3, headTilt: -12, pupilY: -0.6, expr: "starry", armL: 78, elbowL: 38, armR: 108, elbowR: 28, legL: 12, kneeL: 8, legR: -12, kneeR: 8, prop: "hose", propX: 12, propY: 0, propRot: -26, propOpacity: 1, fx: "rainbow", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.62, yaw: 0.26, x: -0.4, y: -1.0, lean: 2, headTilt: -8, pupilY: -0.4, expr: "happy", armL: 52, elbowL: 32, armR: 124, elbowR: 48, legL: 4, legR: -4, prop: "hose", propX: 12, propY: 3, propRot: -10, propOpacity: 0.9, fx: "rainbow", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.74, yaw: 0, x: 0, y: -0.6, lean: -2, headTilt: 4, expr: "happy", armL: 28, elbowL: 24, armR: 138, elbowR: 72, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "hose", propX: 12, propY: 5, propRot: 4, propOpacity: 0.65, fx: "rainbow", fxIntensity: 0.9, fx2: "sparkles", fx2Intensity: 0.8 },
        { t: 0.85, yaw: 0, x: 0, y: 0, lean: 0, headTilt: -3, expr: "wink", armL: 20, elbowL: 20, armR: 134, elbowR: 72, prop: "hose", propX: 12, propY: 6, propOpacity: 0.3, fx: "rainbow", fxIntensity: 0.45, fx2: "sparkles", fx2Intensity: 0.35 },
        { t: 0.93, yaw: 0, x: 0, y: 0, lean: 0, headTilt: 1, expr: "happy", armL: 18, elbowL: 18, armR: 58, elbowR: 38, prop: "hose", propX: 12, propY: 7, propOpacity: 0, fx: "rainbow", fxIntensity: 0.15, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, mouthOpen: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, prop: "", propOpacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 2. 头盔迪斯科 — Taps helmet → silky disco point-up/point-down poses with confetti & music bars!
      fluidClip("siren", "头盔迪斯科", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18 },
        { t: 0.10, yaw: 0.14, x: 0, y: -0.4, lean: -3, headTilt: -4, hatTilt: -8, expr: "smug", armL: 24, elbowL: 28, armR: 138, elbowR: 78, fx: "sparkles", fxIntensity: 0.65 },
        { t: 0.23, yaw: 0.64, x: 1.8, y: -2.0, squashX: 0.96, squashY: 1.04, lean: -10, headTilt: -9, hatTilt: -10, expr: "smug", armL: 34, elbowL: 58, armR: 152, elbowR: 14, legL: 22, kneeL: 16, legR: -18, kneeR: 12, fx: "sparkles", fxIntensity: 0.95, fx2: "notes", fx2Intensity: 0.9 },
        { t: 0.36, yaw: 0, x: 0, y: 1.0, squashX: 1.05, squashY: 0.95, lean: 0, headTilt: 0, hatTilt: 0, expr: "happy", armL: 86, elbowL: 42, armR: 86, elbowR: 42, legL: 10, kneeL: 16, legR: -10, kneeR: 16, fx: "confetti", fxIntensity: 0.85, fx2: "musicbars", fx2Intensity: 0.9 },
        { t: 0.50, yaw: -0.64, x: -1.8, y: -3.2, squashX: 0.95, squashY: 1.05, lean: 10, headTilt: 10, hatTilt: 10, expr: "wink", armL: 152, elbowL: 14, armR: 34, elbowR: 58, legL: -18, kneeL: 14, legR: 22, kneeR: 18, fx: "confetti", fxIntensity: 1, fx2: "musicbars", fx2Intensity: 1 },
        { t: 0.63, yaw: 0.42, x: 1.2, y: -2.6, lean: -7, headTilt: -7, hatTilt: -7, expr: "starry", armL: 42, elbowL: 52, armR: 148, elbowR: 18, legL: 16, kneeL: 12, legR: -14, kneeR: 12, fx: "stars", fxIntensity: 1, fx2: "confetti", fx2Intensity: 0.95 },
        { t: 0.75, yaw: -0.1, x: -0.2, y: -1.4, lean: 4, headTilt: 5, hatTilt: 4, expr: "happy", armL: 136, elbowL: 24, armR: 136, elbowR: 24, legL: 8, kneeL: 8, legR: -8, kneeR: 8, fx: "stars", fxIntensity: 0.85, fx2: "sparkles", fx2Intensity: 0.9 },
        { t: 0.85, yaw: 0, x: 0, y: 0.4, lean: 0, headTilt: -3, hatTilt: 0, expr: "wink", armL: 24, elbowL: 22, armR: 138, elbowR: 72, legL: 0, kneeL: 0, legR: 0, kneeR: 0, fx: "sparkles", fxIntensity: 0.55, fx2: "stars", fx2Intensity: 0.35 },
        { t: 0.93, yaw: 0, x: 0, y: 0, lean: 0, headTilt: 1, expr: "happy", armL: 18, elbowL: 18, armR: 64, elbowR: 38, fx: "sparkles", fxIntensity: 0.2, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatTilt: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 3. 浓烟里吃面 — Marches bravely into thick smoke from back → emerges deadpan calmly eating steaming ramen!
      fluidClip("victory", "浓烟里吃面", [
        { t: 0.00, yaw: 0, back: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18 },
        { t: 0.12, yaw: 0.80, back: 0.55, y: 0.4, lean: 5, armL: 52, elbowL: 34, armR: 76, elbowR: 32, legL: 18, legR: -16, fx: "smoke", fxIntensity: 0.6 },
        { t: 0.23, yaw: 0.1, back: 1, y: -0.6, lean: 4, armL: 72, elbowL: 30, armR: 92, elbowR: 28, legL: -16, legR: 18, prop2: "smokePoof", prop2X: 0, prop2Y: 2, prop2Scale: 1.2, prop2Z: "front", prop2Opacity: 0.85, fx: "smoke", fxIntensity: 1 },
        { t: 0.35, yaw: -0.78, back: 0.4, y: -0.8, lean: -4, armL: 64, elbowL: 48, armR: 78, elbowR: 44, legL: 6, legR: -6, prop2: "smokePoof", prop2X: 0, prop2Y: 0, prop2Scale: 1.5, prop2Z: "front", prop2Opacity: 1, fx: "smoke", fxIntensity: 1 },
        { t: 0.47, yaw: 0, back: 0, x: 0, y: 0, lean: 0, headTilt: 4, expr: "deadpan", armL: 58, elbowL: 54, armR: 78, elbowR: 50, legL: 0, legR: 0, prop: "noodles", propX: 10, propY: 4, propRot: -4, propOpacity: 1, prop2: "smokePoof", prop2X: 0, prop2Y: -6, prop2Scale: 1.2, prop2Z: "front", prop2Opacity: 0, fx: "smoke", fxIntensity: 0.35, fx2: "steam", fx2Intensity: 0.95, fx2X: 8, fx2Y: 2 },
        { t: 0.59, yaw: 0.12, back: 0, x: 0.4, y: -0.6, lean: -3, headTilt: -6, blush: 0.8, expr: "bliss", armL: 60, elbowL: 54, armR: 98, elbowR: 66, prop: "noodles", propX: 9, propY: 2, propRot: 5, propOpacity: 1, fx: "hearts", fxIntensity: 0.9, fx2: "steam", fx2Intensity: 1, fx2X: 8 },
        { t: 0.71, yaw: -0.1, back: 0, x: -0.3, y: -1.0, lean: 4, headTilt: 6, blush: 0.85, expr: "starry", armL: 112, elbowL: 34, armR: 84, elbowR: 56, prop: "noodles", propX: 10, propY: 3, propRot: -4, propOpacity: 1, fx: "hearts", fxIntensity: 0.85, fx2: "steam", fx2Intensity: 0.9, fx2X: 8 },
        { t: 0.82, yaw: 0, back: 0, x: 0, y: -1.4, lean: -2, headTilt: -4, blush: 0.7, expr: "happy", armL: 138, elbowL: 24, armR: 72, elbowR: 52, prop: "noodles", propX: 10, propY: 4, propRot: 0, propOpacity: 0.85, fx: "sparkles", fxIntensity: 0.85, fx2: "steam", fx2Intensity: 0.6, fx2X: 8 },
        { t: 0.92, yaw: 0, back: 0, x: 0, y: 0, lean: 0, headTilt: 0, expr: "happy", armL: 34, elbowL: 26, armR: 38, elbowR: 30, prop: "noodles", propX: 11, propY: 6, propOpacity: 0.3, fx: "sparkles", fxIntensity: 0.25, fx2: "steam", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, headTilt: 0, blush: 0.45, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, prop: "", propOpacity: 0, prop2: "", prop2Opacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 4. 云梯摘星星 — Climbs back ladder rung-by-rung → plucks twinkling star at top & waves!
      fluidClip("ladder", "云梯摘星星", [
        { t: 0.00, yaw: 0, back: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, prop: "ladder", propX: 0, propY: 4, propZ: "back", propOpacity: 0 },
        { t: 0.12, yaw: 0.80, back: 0.65, y: 0, armL: 118, elbowL: 38, armR: 118, elbowR: 38, prop: "ladder", propX: 0, propY: 4, propZ: "back", propOpacity: 0.95, fx: "stars", fxIntensity: 0.55 },
        { t: 0.24, yaw: 0.05, back: 1, y: -3.2, lean: -3, armL: 144, elbowL: 32, armR: 92, elbowR: 52, legL: 20, kneeL: 36, legR: -8, kneeR: 12, prop: "ladder", propX: 0, propY: 7.2, propZ: "back", propOpacity: 1, fx: "stars", fxIntensity: 0.75 },
        { t: 0.37, yaw: -0.05, back: 1, y: -6.8, lean: 3, armL: 92, elbowL: 52, armR: 146, elbowR: 30, legL: -8, kneeL: 12, legR: 20, kneeR: 36, prop: "ladder", propX: 0, propY: 10.8, propZ: "back", propOpacity: 1, fx: "stars", fxIntensity: 0.9 },
        { t: 0.50, yaw: 0.64, back: 0, y: -9.4, lean: -6, headTilt: -9, pupilY: -0.5, expr: "starry", armL: 96, elbowL: 48, armR: 154, elbowR: 16, legL: 10, kneeL: 18, legR: -10, kneeR: 18, prop: "ladder", propX: 0, propY: 13.4, propZ: "back", propOpacity: 1, fx: "stars", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 1 },
        { t: 0.63, yaw: 0.48, back: 0, y: -8.6, lean: 4, headTilt: 6, expr: "happy", armL: 92, elbowL: 46, armR: 142, elbowR: 28, legL: 6, kneeL: 12, legR: -6, kneeR: 12, prop: "ladder", propX: 0, propY: 12.6, propZ: "back", propOpacity: 1, fx: "stars", fxIntensity: 0.95, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.74, yaw: 0.16, back: 0, y: -5.0, lean: -2, headTilt: -4, expr: "happy", armL: 64, elbowL: 38, armR: 138, elbowR: 54, legL: 4, kneeL: 8, legR: -4, kneeR: 8, prop: "ladder", propX: 0, propY: 9.0, propZ: "back", propOpacity: 0.85, fx: "sparkles", fxIntensity: 0.8, fx2: "stars", fx2Intensity: 0.75 },
        { t: 0.84, yaw: 0, back: 0, y: -1.0, lean: 0, headTilt: 3, expr: "wink", armL: 24, elbowL: 24, armR: 138, elbowR: 70, legL: 0, kneeL: 4, legR: 0, kneeR: 4, prop: "ladder", propX: 0, propY: 5.0, propZ: "back", propOpacity: 0.4, fx: "sparkles", fxIntensity: 0.55, fx2: "stars", fx2Intensity: 0.35 },
        { t: 0.92, yaw: 0, back: 0, y: 0.4, squashX: 1.03, squashY: 0.97, lean: 0, headTilt: 1, expr: "happy", armL: 18, elbowL: 20, armR: 62, elbowR: 36, prop: "ladder", propX: 0, propY: 4, propZ: "back", propOpacity: 0, fx: "sparkles", fxIntensity: 0.2, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "", propOpacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 5. 泡沫堆雪人 — Sprays fluffy white extinguisher foam → sculpts adorable smiling snowman → proud salute!
      fluidClip("extinguish", "泡沫堆雪人", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, prop: "extinguisher", propX: 10, propY: 4, propOpacity: 0 },
        { t: 0.11, yaw: 0.68, x: -1.2, y: 0.4, lean: 4, headTilt: 4, pupilX: 0.7, expr: "calm", armL: 58, elbowL: 48, armR: 78, elbowR: 42, legL: 18, legR: -14, prop: "extinguisher", propX: 10, propY: 4, propRot: 0, propOpacity: 1 },
        { t: 0.23, yaw: 0.70, x: -2.8, y: 0.8, squashX: 1.05, squashY: 0.95, lean: -9, headTilt: -4, expr: "smug", armL: 62, elbowL: 46, armR: 84, elbowR: 38, legL: 22, kneeL: 16, legR: -18, kneeR: 14, prop: "extinguisher", propX: 10, propY: 3, propRot: -10, propOpacity: 1, prop2: "snowman", prop2X: 17, prop2Y: 13, prop2Scale: 0.35, prop2Z: "front", prop2Opacity: 0.55, fx: "foam", fxIntensity: 1, fxX: 12, fxY: 2 },
        { t: 0.36, yaw: 0.62, x: -2.6, y: -0.4, lean: -6, headTilt: 4, pupilX: 0.75, expr: "happy", armL: 56, elbowL: 44, armR: 82, elbowR: 38, legL: 16, legR: -14, prop: "extinguisher", propX: 9, propY: 3, propRot: -6, propOpacity: 0.95, prop2: "snowman", prop2X: 16, prop2Y: 9, prop2Rot: -4, prop2Scale: 0.92, prop2Z: "front", prop2Opacity: 1, fx: "foam", fxIntensity: 0.9, fxX: 10, fx2: "snow", fx2Intensity: 0.65 },
        { t: 0.49, yaw: 0.32, x: -2.0, y: -1.4, lean: 4, headTilt: 8, pupilX: 0.55, expr: "starry", armL: 34, elbowL: 30, armR: 118, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "extinguisher", propOpacity: 0, prop2: "snowman", prop2X: 15, prop2Y: 7, prop2Rot: 7, prop2Scale: 1.08, prop2Z: "front", prop2Opacity: 1, fx: "sparkles", fxIntensity: 0.95, fx2: "snow", fx2Intensity: 0.9 },
        { t: 0.62, yaw: 0.08, x: -1.6, y: -0.8, lean: -3, headTilt: -6, expr: "happy", armL: 26, elbowL: 24, armR: 134, elbowR: 62, prop2: "snowman", prop2X: 15, prop2Y: 7, prop2Rot: -6, prop2Scale: 1.1, prop2Z: "front", prop2Opacity: 1, fx: "sparkles", fxIntensity: 0.95, fx2: "snow", fx2Intensity: 0.9 },
        { t: 0.74, yaw: -0.06, x: -1.2, y: -0.4, lean: 2, headTilt: 5, expr: "wink", armL: 22, elbowL: 22, armR: 138, elbowR: 72, prop2: "snowman", prop2X: 15, prop2Y: 7, prop2Rot: 4, prop2Scale: 1.06, prop2Z: "front", prop2Opacity: 1, fx: "sparkles", fxIntensity: 0.85, fx2: "snow", fx2Intensity: 0.8 },
        { t: 0.85, yaw: 0, x: -0.4, y: 0.2, lean: 0, headTilt: 2, expr: "happy", armL: 18, elbowL: 20, armR: 84, elbowR: 48, prop2: "snowman", prop2X: 16, prop2Y: 9, prop2Rot: 0, prop2Scale: 0.9, prop2Z: "front", prop2Opacity: 0.5, fx: "sparkles", fxIntensity: 0.4, fx2: "snow", fx2Intensity: 0.35 },
        { t: 0.93, yaw: 0, x: 0, y: 0, lean: 0, headTilt: 0, expr: "happy", armL: 16, elbowL: 18, armR: 36, elbowR: 28, prop2: "snowman", prop2X: 17, prop2Y: 11, prop2Opacity: 0.15, fx: "sparkles", fxIntensity: 0.15, fx2: "", fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 16, elbowL: 18, armR: 16, elbowR: 18, prop: "", propOpacity: 0, prop2: "", prop2Opacity: 0, fx: "", fxIntensity: 0, fx2: "", fx2Intensity: 0 },
      ], { durationMs: 8400 }),
    ],
  });
}

export const ROLE_FACTORIES_2 = {
  astronaut: createAstronaut,
  barista: createBarista,
  detective: createDetective,
  musician: createMusician,
  firefighter: createFirefighter,
};

export const ROLE_IDS_2 = Object.freeze(["astronaut", "barista", "detective", "musician", "firefighter"]);
