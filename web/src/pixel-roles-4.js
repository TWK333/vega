// Role Shard 4 (athlete, pilot, mechanic, baker, ninja) — Smooth Vector Chibi Engine (Round 2)
// Bespoke Live2D-style volumetric 2.5D characters & 25 ultra-fluid 60fps whimsical spline clips.

import { fluidClip, makeChibiRole } from "./pixel-rig.js";

// ============================================================================
// 16. 运动员 (男) — 指尖转火球 / 弹跳摘云朵 / 捧杯下彩带 / 慢动作暴扣 / 爆气变太阳
// ============================================================================

function createAthlete() {
  return makeChibiRole({
    id: "athlete",
    name: "运动员",
    gender: "male",
    spec: {
      skin: "deep",
      hairStyle: "spiky",
      hairColor: "#1d1a26",
      coat: "jersey",
      hatKind: "headband",
      legs: "shorts",
      boots: "white",
    },
    idlePose: {
      armL: 18,
      elbowL: 24,
      armR: 18,
      elbowR: 24,
      blush: 0.35,
    },
    animations: [
      // 1. 指尖转火球: rhythmic crossover dribble → ball ignites → high fingertip flame-spin balance → starry wink!
      fluidClip("dribble", "指尖转火球", [
        { t: 0.00, yaw: 0.12, y: 0, expr: "calm", armL: 20, elbowL: 26, armR: 32, elbowR: 30, prop: "basketball", propX: 13, propY: 4, propOpacity: 0 },
        { t: 0.08, yaw: 0.48, x: 1.5, y: 2.2, lean: 7, squashX: 1.07, squashY: 0.93, headTilt: -5, expr: "smug", pupilX: 0.5, pupilY: 0.5, armL: 42, elbowL: 44, armR: 48, elbowR: 22, legL: 14, kneeL: 24, legR: -16, kneeR: 20, prop: "basketball", propX: 14, propY: 12, propRot: 45, propOpacity: 1 },
        { t: 0.18, yaw: 0.55, x: 2.2, y: -1.4, lean: 4, squashX: 0.96, squashY: 1.04, headTilt: -3, expr: "happy", pupilX: 0.55, pupilY: 0.1, armL: 52, elbowL: 36, armR: 72, elbowR: 42, legL: 10, kneeL: 12, legR: -12, kneeR: 12, prop: "basketball", propX: 15, propY: 2, propRot: 140, propOpacity: 1 },
        { t: 0.28, yaw: -0.32, x: -1.6, y: 2.6, lean: -8, squashX: 1.09, squashY: 0.91, headTilt: 6, expr: "smug", pupilX: -0.4, pupilY: 0.4, armL: 56, elbowL: 34, armR: 42, elbowR: 26, legL: 18, kneeL: 28, legR: -18, kneeR: 26, prop: "basketball", propX: 12, propY: 13, propRot: 230, propOpacity: 1, fx: "fire", fxX: 12, fxY: 6, fxIntensity: 0.45 },
        { t: 0.39, yaw: -0.18, x: -0.8, y: -2.2, lean: -4, squashX: 0.95, squashY: 1.06, headTilt: 5, expr: "starry", pupilX: 0.35, pupilY: -0.5, armL: 62, elbowL: 42, armR: 132, elbowR: 26, legL: 10, kneeL: 10, legR: -12, kneeR: 12, prop: "basketball", propX: 12, propY: -10, propOpacity: 0, prop2: "fireball", prop2Z: "front", prop2X: 12, prop2Y: -12, prop2Rot: 40, prop2Scale: 0.85, prop2Opacity: 1, fx: "fire", fxX: 12, fxY: -12, fxIntensity: 0.95 },
        { t: 0.50, yaw: 0.12, x: 0.6, y: -3.2, lean: -5, squashX: 0.97, squashY: 1.03, headTilt: -8, hatLift: -1.2, expr: "starry", pupilX: 0.45, pupilY: -0.75, mouthOpen: 0.35, armL: 78, elbowL: 78, armR: 154, elbowR: 14, legL: 12, kneeL: 8, legR: -10, kneeR: 10, prop2: "fireball", prop2Z: "front", prop2X: 10, prop2Y: -21, prop2Rot: 190, prop2Scale: 1.06, prop2Opacity: 1, fx: "fire", fxX: 10, fxY: -22, fxIntensity: 1, fx2: "sparkles", fx2Y: -10, fx2Intensity: 0.9 },
        { t: 0.62, yaw: -0.10, x: -0.5, y: -1.6, lean: 5, squashX: 1.02, squashY: 0.98, headTilt: 7, hatLift: -0.6, expr: "smug", pupilX: 0.35, pupilY: -0.65, armL: 84, elbowL: 86, armR: 150, elbowR: 18, legL: 8, kneeL: 10, legR: -14, kneeR: 8, prop2: "fireball", prop2Z: "front", prop2X: 11, prop2Y: -20, prop2Rot: 360, prop2Scale: 1.04, prop2Opacity: 1, fx: "fire", fxX: 11, fxY: -20, fxIntensity: 0.9, fx2: "sparkles", fx2Y: -10, fx2Intensity: 1 },
        { t: 0.74, yaw: 0.08, x: 0.3, y: -2.2, lean: -3, headTilt: -5, expr: "wink", pupilX: 0.15, pupilY: -0.25, armL: 72, elbowL: 82, armR: 148, elbowR: 18, legL: 10, kneeL: 6, legR: -10, kneeR: 6, prop2: "fireball", prop2Z: "front", prop2X: 10, prop2Y: -19, prop2Rot: 520, prop2Scale: 1.0, prop2Opacity: 0.95, fx: "fire", fxX: 10, fxY: -19, fxIntensity: 0.7, fx2: "sparkles", fx2Y: -8, fx2Intensity: 0.8 },
        { t: 0.87, yaw: 0.04, x: 0, y: 0.6, lean: 2, squashX: 1.03, squashY: 0.97, headTilt: 2, expr: "happy", armL: 34, elbowL: 32, armR: 54, elbowR: 38, legL: 4, kneeL: 6, legR: -4, kneeR: 6, prop2: "fireball", prop2Z: "front", prop2X: 13, prop2Y: 0, prop2Rot: 600, prop2Scale: 0.8, prop2Opacity: 0.35, fx: "fire", fxIntensity: 0.2, fx2: "sparkles", fx2Intensity: 0.25 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 18, elbowL: 24, armR: 18, elbowR: 24, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 2. 弹跳摘云朵: spots overhead cloud → deep elastic squat → joyful sky-high leap to boop cloud → soft heroic landing!
      fluidClip("warmup", "弹跳摘云朵", [
        { t: 0.00, yaw: 0.1, y: 0, expr: "calm", armL: 18, elbowL: 24, armR: 18, elbowR: 24, prop: "cloud", propX: 10, propY: -22, propScale: 0.85, propOpacity: 0 },
        { t: 0.09, yaw: 0.42, x: 0.8, y: -0.6, headTilt: -10, expr: "happy", pupilX: 0.4, pupilY: -0.8, armL: 36, elbowL: 30, armR: 56, elbowR: 36, prop: "cloud", propX: 8, propY: -22, propScale: 0.98, propOpacity: 1 },
        { t: 0.20, yaw: 0.52, x: 1.2, y: 3.8, lean: 12, squashX: 1.15, squashY: 0.85, headTilt: -6, expr: "smug", pupilX: 0.35, pupilY: -0.85, armL: -18, elbowL: 24, armR: -16, elbowR: 24, legL: 24, kneeL: 48, legR: -22, kneeR: 46, prop: "cloud", propX: 6, propY: -21, propScale: 1.0, propOpacity: 1 },
        { t: 0.30, yaw: 0.45, x: 0.8, y: 4.2, lean: 14, squashX: 1.16, squashY: 0.84, headTilt: -9, expr: "angry", pupilY: -0.9, armL: -24, elbowL: 30, armR: -22, elbowR: 30, legL: 26, kneeL: 52, legR: -24, kneeR: 50, prop: "cloud", propX: 5, propY: -21, propScale: 1.02, propOpacity: 1 },
        { t: 0.42, yaw: 0.22, x: 0.2, y: -12.5, lean: -7, squashX: 0.90, squashY: 1.12, headTilt: -12, hatLift: -2.2, hatTilt: -8, expr: "starry", mouthOpen: 0.65, pupilY: -0.85, armL: 142, elbowL: 16, armR: 162, elbowR: 10, legL: 22, kneeL: 38, legR: -28, kneeR: 44, prop: "cloud", propX: 4, propY: -23, propScale: 1.16, propRot: -8, propOpacity: 1, fx: "sparkles", fxY: -12, fxIntensity: 1, fx2: "stars", fx2Y: -10, fx2Intensity: 0.85 },
        { t: 0.55, yaw: -0.18, x: -0.8, y: -11.2, lean: 5, squashX: 0.95, squashY: 1.06, headTilt: 7, hatLift: -1.4, hatTilt: 6, expr: "happy", mouthOpen: 0.45, pupilX: -0.2, pupilY: -0.65, armL: 152, elbowL: 18, armR: 146, elbowR: 22, legL: -18, kneeL: 32, legR: 24, kneeR: 38, prop: "cloud", propX: -2, propY: -24, propScale: 1.12, propRot: 8, propOpacity: 1, fx: "sparkles", fxY: -10, fxIntensity: 1, fx2: "stars", fx2Y: -8, fx2Intensity: 1 },
        { t: 0.68, yaw: -0.12, x: -0.4, y: -5.5, lean: 2, squashX: 0.98, squashY: 1.03, headTilt: 4, expr: "bliss", armL: 118, elbowL: 28, armR: 122, elbowR: 26, legL: 10, kneeL: 16, legR: -12, kneeR: 16, prop: "cloud", propX: -8, propY: -23, propScale: 1.0, propRot: 4, propOpacity: 0.9, fx: "sparkles", fxIntensity: 0.65, fx2: "stars", fx2Intensity: 0.55 },
        { t: 0.78, yaw: 0.04, x: 0, y: 2.8, lean: 4, squashX: 1.12, squashY: 0.88, headTilt: 3, hatLift: 0.5, expr: "happy", armL: 58, elbowL: 38, armR: 62, elbowR: 36, legL: 20, kneeL: 36, legR: -20, kneeR: 36, prop: "cloud", propX: -14, propY: -22, propScale: 0.85, propOpacity: 0.45, fx: "sparkles", fxIntensity: 0.3, fx2: "stars", fx2Intensity: 0.2 },
        { t: 0.89, yaw: 0.06, x: 0, y: -0.6, lean: -2, squashX: 0.99, squashY: 1.02, headTilt: -4, expr: "wink", armL: 24, elbowL: 28, armR: 124, elbowR: 88, legL: 4, kneeL: 4, legR: -4, kneeR: 4, prop: "cloud", propX: -18, propY: -22, propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, hatTilt: 0, expr: "calm", armL: 18, elbowL: 24, armR: 18, elbowR: 24, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 3. 捧杯下彩带: volumetric back #7 jersey reveal → sweeping 360° victory parade → front blissful confetti celebration!
      fluidClip("trophy", "捧杯下彩带", [
        { t: 0.00, yaw: 0.15, back: 0, y: 0, expr: "happy", armL: 32, elbowL: 34, armR: 52, elbowR: 34, prop: "trophy", propX: 10, propY: -4, propOpacity: 0 },
        { t: 0.10, yaw: 0.78, back: 0.2, x: 1.2, y: -1.4, lean: 5, headTilt: -5, expr: "happy", armL: 92, elbowL: 46, armR: 132, elbowR: 28, prop: "trophy", propX: 8, propY: -12, propRot: 8, propOpacity: 1, fx: "sparkles", fxIntensity: 0.45 },
        { t: 0.23, yaw: 0.42, back: 1, x: 0.6, y: -2.6, lean: -3, headTilt: 4, expr: "starry", armL: 142, elbowL: 22, armR: 148, elbowR: 20, legL: 14, kneeL: 10, legR: -14, kneeR: 10, prop: "trophy", propX: 0, propY: -18, propRot: -6, propScale: 1.08, propOpacity: 1, fx: "confetti", fxIntensity: 0.65, fx2: "sparkles", fx2Intensity: 0.7 },
        { t: 0.36, yaw: -0.78, back: 0.35, x: -1.8, y: -1.8, lean: -7, headTilt: 6, expr: "starry", armL: 148, elbowL: 18, armR: 142, elbowR: 22, legL: -14, kneeL: 18, legR: 16, kneeR: 14, prop: "trophy", propX: -6, propY: -17, propRot: -10, propScale: 1.12, propOpacity: 1, fx: "confetti", fxIntensity: 0.95, fx2: "stars", fx2Intensity: 0.85 },
        { t: 0.49, yaw: -0.18, back: 0, x: -0.8, y: -4.8, lean: -6, squashX: 0.95, squashY: 1.06, headTilt: -8, hatLift: -1.6, expr: "starry", mouthOpen: 0.55, armL: 152, elbowL: 18, armR: 152, elbowR: 18, legL: 18, kneeL: 24, legR: -18, kneeR: 24, prop: "trophy", propX: 0, propY: -20, propRot: 8, propScale: 1.18, propOpacity: 1, fx: "confetti", fxIntensity: 1, fx2: "stars", fx2Intensity: 1 },
        { t: 0.62, yaw: 0.16, back: 0, x: 0.8, y: -2.0, lean: 6, squashX: 1.02, squashY: 0.98, headTilt: 8, expr: "bliss", blush: 0.8, armL: 144, elbowL: 24, armR: 144, elbowR: 24, legL: 12, kneeL: 8, legR: -12, kneeR: 8, prop: "trophy", propX: 0, propY: -19, propRot: -8, propScale: 1.15, propOpacity: 1, fx: "confetti", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.75, yaw: -0.08, back: 0, x: -0.4, y: -3.4, lean: -4, headTilt: -5, expr: "happy", mouthOpen: 0.4, armL: 138, elbowL: 28, armR: 146, elbowR: 22, legL: 10, kneeL: 12, legR: -10, kneeR: 12, prop: "trophy", propX: 1, propY: -17, propRot: 5, propScale: 1.1, propOpacity: 1, fx: "confetti", fxIntensity: 0.85, fx2: "sparkles", fx2Intensity: 0.7 },
        { t: 0.88, yaw: 0.04, back: 0, x: 0, y: 0.4, lean: 2, expr: "happy", armL: 52, elbowL: 34, armR: 64, elbowR: 34, legL: 4, kneeL: 4, legR: -4, kneeR: 4, prop: "trophy", propX: 8, propY: -5, propRot: 0, propScale: 0.95, propOpacity: 0.45, fx: "confetti", fxIntensity: 0.3, fx2: "sparkles", fx2Intensity: 0.2 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 18, elbowL: 24, armR: 18, elbowR: 24, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8500 }),

      // 4. 慢动作暴扣: 3/4 drive → deep crouch gather → cinematic slow-mo hang-time with afterimage → booming dunk & flex!
      fluidClip("dunk", "慢动作暴扣", [
        { t: 0.00, yaw: 0.25, x: -2, y: 0, expr: "calm", armL: 24, elbowL: 32, armR: 44, elbowR: 36, prop: "basketball", propX: 13, propY: 3, propOpacity: 0 },
        { t: 0.09, yaw: 0.62, x: -4.2, y: -1.0, lean: 10, headTilt: -5, expr: "smug", pupilX: 0.65, armL: -18, elbowL: 44, armR: 66, elbowR: 42, legL: -20, kneeL: 24, legR: 22, kneeR: 18, prop: "basketball", propX: 14, propY: 2, propRot: 30, propOpacity: 1 },
        { t: 0.20, yaw: 0.68, x: -2.8, y: 3.6, lean: 15, squashX: 1.14, squashY: 0.86, headTilt: -8, expr: "angry", pupilX: 0.7, pupilY: -0.5, armL: -24, elbowL: 52, armR: 26, elbowR: 68, legL: 24, kneeL: 50, legR: -22, kneeR: 48, prop: "basketball", propX: 10, propY: 8, propRot: -20, propOpacity: 1 },
        { t: 0.34, yaw: 0.52, x: -0.6, y: -12.6, lean: -12, squashX: 0.91, squashY: 1.10, headTilt: -10, hatLift: -2, expr: "angry", mouthOpen: 0.7, pupilX: 0.55, pupilY: -0.75, armL: 126, elbowL: 24, armR: 162, elbowR: 14, legL: 28, kneeL: 44, legR: -32, kneeR: 38, prop: "fireball", propX: 11, propY: -22, propRot: -25, propScale: 1.08, propOpacity: 1, fx: "stars", fxY: -8, fxIntensity: 0.9, fx2: "zap", fx2Intensity: 0.85, afterimage: 0.85 },
        { t: 0.48, yaw: 0.24, x: 1.8, y: -13.4, lean: -14, squashX: 0.93, squashY: 1.08, headTilt: -8, hatLift: -2.4, expr: "starry", mouthOpen: 0.6, pupilX: 0.4, pupilY: -0.6, armL: 134, elbowL: 20, armR: 164, elbowR: 10, legL: 24, kneeL: 48, legR: -36, kneeR: 42, prop: "fireball", propX: 10, propY: -23, propRot: 45, propScale: 1.14, propOpacity: 1, fx: "stars", fxY: -10, fxIntensity: 1, fx2: "zap", fx2Intensity: 1, afterimage: 1 },
        { t: 0.60, yaw: 0.14, x: 3.4, y: -10.2, lean: 6, squashX: 0.96, squashY: 1.04, headTilt: 4, expr: "angry", mouthOpen: 0.75, armL: 102, elbowL: 34, armR: 116, elbowR: 20, legL: 16, kneeL: 28, legR: -22, kneeR: 26, prop: "fireball", propX: 14, propY: -9, propRot: 130, propScale: 1.06, propOpacity: 1, fx: "fire", fxX: 14, fxY: -4, fxIntensity: 0.95, fx2: "zap", fx2Intensity: 0.8, afterimage: 0.75 },
        { t: 0.70, yaw: 0.12, x: 2.2, y: 3.0, lean: 10, squashX: 1.15, squashY: 0.85, headTilt: 6, expr: "happy", armL: 68, elbowL: 40, armR: 38, elbowR: 26, legL: 24, kneeL: 42, legR: -24, kneeR: 42, prop: "basketball", propX: 15, propY: 13, propRot: 220, propScale: 1.0, propOpacity: 1, fx: "sparkles", fxY: 6, fxIntensity: 1, fx2: "stars", fx2Intensity: 0.8, afterimage: 0.2 },
        { t: 0.83, yaw: -0.10, x: 0.4, y: -1.0, lean: -4, squashX: 1.02, squashY: 0.99, headTilt: -6, expr: "smug", armL: 88, elbowL: 94, armR: 88, elbowR: 94, legL: 14, kneeL: 8, legR: -14, kneeR: 8, prop: "basketball", propX: 14, propY: 10, propOpacity: 0.6, fx: "sparkles", fxIntensity: 0.5, fx2: "stars", fx2Intensity: 0.35, afterimage: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 18, elbowL: 24, armR: 18, elbowR: 24, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, fxIntensity: 0, fx2Intensity: 0, afterimage: 0 },
      ], { durationMs: 8600 }),

      // 5. 爆气变太阳: rear #7 back-flex → spin front power-up → golden sunHalo blooms behind him like a smiling sun → proud wink!
      fluidClip("flex", "爆气变太阳", [
        { t: 0.00, yaw: 0.2, back: 0, y: 0, expr: "calm", armL: 34, elbowL: 44, armR: 34, elbowR: 44 },
        { t: 0.11, yaw: 0.80, back: 0.4, y: 0.8, lean: 5, expr: "smug", armL: 76, elbowL: 84, armR: 76, elbowR: 84, legL: 14, legR: -14 },
        { t: 0.22, yaw: 0.15, back: 1, y: 0.5, squashX: 1.05, squashY: 0.96, expr: "smug", armL: 88, elbowL: 96, armR: 88, elbowR: 96, legL: 18, kneeL: 12, legR: -18, kneeR: 12, fx: "aura", fxIntensity: 0.45 },
        { t: 0.34, yaw: -0.76, back: 0.25, y: 1.8, squashX: 1.09, squashY: 0.91, headTilt: -5, expr: "angry", browTilt: 1, armL: 78, elbowL: 92, armR: 78, elbowR: 92, legL: 20, kneeL: 22, legR: -20, kneeR: 22, prop: "sunHalo", propZ: "back", propX: 0, propY: -8, propScale: 0.45, propOpacity: 0.45, fx: "aura", fxIntensity: 0.8 },
        { t: 0.46, yaw: 0.04, back: 0, y: -3.0, lean: -3, squashX: 1.04, squashY: 1.02, headTilt: -6, hatLift: -1.4, expr: "glint", mouthOpen: 0.45, armL: 92, elbowL: 98, armR: 92, elbowR: 98, legL: 20, kneeL: 10, legR: -20, kneeR: 10, prop: "sunHalo", propZ: "back", propX: 0, propY: -13, propScale: 1.24, propOpacity: 1, fx: "aura", fxIntensity: 1, fx2: "halo", fx2Y: -4, fx2Intensity: 0.95 },
        { t: 0.60, yaw: -0.10, back: 0, y: -4.0, lean: 4, squashX: 1.02, squashY: 1.03, headTilt: 7, hatLift: -1.0, expr: "starry", blush: 0.65, armL: 98, elbowL: 100, armR: 98, elbowR: 100, legL: 18, kneeL: 8, legR: -18, kneeR: 8, prop: "sunHalo", propZ: "back", propX: 0, propY: -14, propScale: 1.38, propOpacity: 1, fx: "aura", fxIntensity: 1, fx2: "sparkles", fx2Y: -6, fx2Intensity: 1 },
        { t: 0.74, yaw: 0.12, back: 0, y: -1.8, lean: -3, headTilt: -5, expr: "wink", armL: 88, elbowL: 96, armR: 88, elbowR: 96, legL: 14, kneeL: 6, legR: -14, kneeR: 6, prop: "sunHalo", propZ: "back", propX: 0, propY: -13, propScale: 1.26, propOpacity: 0.95, fx: "aura", fxIntensity: 0.75, fx2: "sparkles", fx2Intensity: 0.8 },
        { t: 0.87, yaw: 0.04, back: 0, y: 0.4, lean: 0, headTilt: 2, expr: "smug", armL: 42, elbowL: 44, armR: 42, elbowR: 44, legL: 6, legR: -6, prop: "sunHalo", propZ: "back", propX: 0, propY: -10, propScale: 0.85, propOpacity: 0.35, fx: "aura", fxIntensity: 0.25, fx2: "sparkles", fx2Intensity: 0.2 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 18, elbowL: 24, armR: 18, elbowR: 24, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),
    ],
  });
}

// ============================================================================
// 17. 机长 (女) — 墨镜反星光 / 纸飞机冲天 / 塔台报天气 / 云海兜个风 / 稳如老机长
// ============================================================================

function createPilot() {
  return makeChibiRole({
    id: "pilot",
    name: "机长",
    gender: "female",
    spec: {
      skin: "peach",
      hairStyle: "ponytail",
      hairColor: "#38251e",
      eyeStyle: "shades",
      coat: "pilot",
      hatKind: "pilot",
      legs: "pants",
      boots: "dark",
    },
    idlePose: {
      armL: 12,
      elbowL: 22,
      armR: 14,
      elbowR: 22,
      blush: 0.38,
    },
    animations: [
      // 1. 墨镜反星光: adjusts cap brim → crisp captain salute → blinding anime glint sweeps shades while clouds drift!
      fluidClip("salute", "墨镜反星光", [
        { t: 0.00, yaw: 0.14, y: 0, expr: "calm", armL: 12, elbowL: 22, armR: 32, elbowR: 34, prop2: "cloud", prop2Z: "back", prop2X: -18, prop2Y: -14, prop2Scale: 0.85, prop2Opacity: 0 },
        { t: 0.10, yaw: 0.52, x: 1.2, y: -0.6, lean: 4, headTilt: -5, hatTilt: -6, expr: "calm", armL: -10, elbowL: 38, armR: 120, elbowR: 88, prop2: "cloud", prop2Z: "back", prop2X: -14, prop2Y: -15, prop2Scale: 0.92, prop2Opacity: 0.85 },
        { t: 0.24, yaw: 0.22, x: 0.4, y: -1.2, lean: -2, headTilt: 3, hatTilt: 2, expr: "smug", armL: -18, elbowL: 52, armR: 124, elbowR: 96, prop2: "cloud", prop2Z: "back", prop2X: -5, prop2Y: -16, prop2Scale: 0.98, prop2Opacity: 0.95, fx: "glint", fxIntensity: 0.35 },
        { t: 0.38, yaw: -0.14, x: -0.6, y: -1.6, lean: -4, squashX: 0.99, squashY: 1.02, headTilt: -6, hatLift: -0.8, expr: "glint", armL: -20, elbowL: 56, armR: 122, elbowR: 98, legL: 6, legR: -10, prop2: "cloud", prop2Z: "back", prop2X: 5, prop2Y: -17, prop2Scale: 1.02, prop2Opacity: 1, fx: "glint", fxIntensity: 1, fx2: "stars", fx2Y: -6, fx2Intensity: 0.85 },
        { t: 0.54, yaw: 0.10, x: 0.4, y: -1.2, lean: 3, headTilt: 6, hatLift: -0.5, expr: "glint", armL: -18, elbowL: 52, armR: 120, elbowR: 94, legL: 8, legR: -8, prop2: "cloud", prop2Z: "back", prop2X: 13, prop2Y: -15, prop2Scale: 0.98, prop2Opacity: 0.95, fx: "glint", fxIntensity: 1, fx2: "sparkles", fx2Y: -6, fx2Intensity: 1 },
        { t: 0.69, yaw: -0.08, x: -0.2, y: -0.6, lean: -2, headTilt: -4, expr: "smug", blush: 0.5, armL: -14, elbowL: 44, armR: 118, elbowR: 92, prop2: "cloud", prop2Z: "back", prop2X: 19, prop2Y: -14, prop2Scale: 0.88, prop2Opacity: 0.65, fx: "glint", fxIntensity: 0.55, fx2: "sparkles", fx2Intensity: 0.7 },
        { t: 0.84, yaw: 0.05, x: 0, y: 0, lean: 1, headTilt: 3, expr: "happy", armL: 16, elbowL: 28, armR: 72, elbowR: 54, prop2: "cloud", prop2Z: "back", prop2X: 23, prop2Y: -14, prop2Opacity: 0.2, fx: "glint", fxIntensity: 0.1, fx2: "sparkles", fx2Intensity: 0.2 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, hatTilt: 0, expr: "calm", armL: 12, elbowL: 22, armR: 14, elbowR: 22, legL: 0, legR: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8000 }),

      // 2. 纸飞机冲天: carefully aims paper plane → launches it soaring & looping sky-high → starry gaze & salute!
      fluidClip("takeoff", "纸飞机冲天", [
        { t: 0.00, yaw: 0.16, y: 0, expr: "calm", armL: 14, elbowL: 24, armR: 48, elbowR: 38, prop: "paperPlane", propX: 11, propY: -2, propRot: -12, propOpacity: 0 },
        { t: 0.10, yaw: 0.58, x: -1.0, y: 0.6, lean: -7, headTilt: -5, expr: "smug", pupilX: 0.55, armL: 32, elbowL: 44, armR: 112, elbowR: 58, legL: 14, legR: -12, prop: "paperPlane", propX: 8, propY: -6, propRot: -18, propOpacity: 1 },
        { t: 0.22, yaw: 0.68, x: -2.2, y: 1.6, lean: -13, squashX: 1.06, squashY: 0.94, headTilt: -9, expr: "smug", pupilX: 0.65, pupilY: -0.25, armL: 42, elbowL: 34, armR: 138, elbowR: 52, legL: 20, kneeL: 22, legR: -18, kneeR: 16, prop: "paperPlane", propX: 3, propY: -9, propRot: -26, propOpacity: 1 },
        { t: 0.34, yaw: 0.54, x: 2.2, y: -2.0, lean: 11, squashX: 0.95, squashY: 1.06, headTilt: -10, expr: "happy", mouthOpen: 0.4, pupilX: 0.75, pupilY: -0.55, armL: -16, elbowL: 32, armR: 96, elbowR: 12, legL: -16, kneeL: 16, legR: 20, kneeR: 14, prop: "paperPlane", propX: 16, propY: -12, propRot: -34, propOpacity: 1, fx: "sparkles", fxX: 12, fxY: -10, fxIntensity: 0.9 },
        { t: 0.48, yaw: 0.25, x: 0.8, y: -3.2, lean: -4, headTilt: -13, hatLift: -1.2, expr: "starry", pupilX: 0.35, pupilY: -0.85, armL: 44, elbowL: 32, armR: 142, elbowR: 16, legL: 8, legR: -10, prop: "paperPlane", propX: 14, propY: -22, propRot: -18, propScale: 0.96, propOpacity: 1, fx: "sparkles", fxX: 4, fxY: -14, fxIntensity: 1, fx2: "stars", fx2Y: -12, fx2Intensity: 0.9 },
        { t: 0.62, yaw: -0.30, x: -0.8, y: -1.8, lean: 4, headTilt: 10, expr: "starry", pupilX: -0.45, pupilY: -0.8, armL: 128, elbowL: 24, armR: 118, elbowR: 86, prop: "paperPlane", propX: -12, propY: -23, propRot: 18, propScale: 0.9, propOpacity: 1, fx: "sparkles", fxX: -8, fxY: -14, fxIntensity: 0.95, fx2: "stars", fx2Y: -10, fx2Intensity: 1 },
        { t: 0.76, yaw: -0.08, x: -0.2, y: -0.6, lean: -2, headTilt: -4, expr: "glint", armL: -14, elbowL: 48, armR: 122, elbowR: 94, prop: "paperPlane", propX: -22, propY: -20, propRot: 28, propScale: 0.7, propOpacity: 0.3, fx: "sparkles", fxIntensity: 0.5, fx2: "stars", fx2Intensity: 0.6 },
        { t: 0.88, yaw: 0.04, x: 0, y: 0, lean: 0, headTilt: 2, expr: "happy", armL: 16, elbowL: 26, armR: 72, elbowR: 54, prop: "paperPlane", propX: -24, propY: -18, propOpacity: 0, fxIntensity: 0.15, fx2Intensity: 0.15 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 12, elbowL: 22, armR: 14, elbowR: 22, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 3. 塔台报天气: taps headset → cyan radar waves pulse → sunny cloud & rainbow bloom overhead → happy thumbs-up!
      fluidClip("radio", "塔台报天气", [
        { t: 0.00, yaw: 0.12, y: 0, expr: "calm", armL: 14, elbowL: 24, armR: 34, elbowR: 36 },
        { t: 0.10, yaw: 0.50, x: 0.8, y: -0.4, lean: 4, headTilt: -5, expr: "calm", pupilX: 0.6, armL: 28, elbowL: 44, armR: 124, elbowR: 98, fx: "radar", fxX: 2, fxY: -2, fxIntensity: 0.5 },
        { t: 0.24, yaw: 0.56, x: 1.2, y: -0.8, lean: 6, headTilt: 3, headNod: 1.2, expr: "happy", mouthOpen: 0.45, pupilX: 0.65, armL: 52, elbowL: 48, armR: 126, elbowR: 100, fx: "radar", fxX: 4, fxY: -2, fxIntensity: 1 },
        { t: 0.36, yaw: 0.44, x: 0.6, y: -0.4, lean: 3, headTilt: -4, headNod: -0.8, expr: "happy", mouthOpen: 0.3, pupilX: 0.4, armL: 46, elbowL: 44, armR: 124, elbowR: 98, prop: "cloud", propX: -14, propY: -17, propScale: 0.6, propOpacity: 0.7, fx: "radar", fxIntensity: 0.85, fx2: "rainbow", fx2Y: -6, fx2Intensity: 0.4 },
        { t: 0.50, yaw: -0.14, x: -0.6, y: -2.4, lean: -5, squashX: 0.98, squashY: 1.03, headTilt: 7, expr: "starry", mouthOpen: 0.45, pupilX: -0.2, pupilY: -0.45, armL: 136, elbowL: 24, armR: 118, elbowR: 88, prop: "cloud", propX: -14, propY: -18, propScale: 0.96, propOpacity: 1, fx: "sparkles", fxY: -8, fxIntensity: 0.9, fx2: "rainbow", fx2Y: -6, fx2Intensity: 1 },
        { t: 0.66, yaw: 0.12, x: 0.5, y: -1.4, lean: 4, headTilt: -6, expr: "wink", blush: 0.6, armL: 128, elbowL: 28, armR: 122, elbowR: 92, prop: "cloud", propX: -12, propY: -19, propScale: 0.94, propRot: 6, propOpacity: 1, fx: "sparkles", fxY: -8, fxIntensity: 0.95, fx2: "rainbow", fx2Y: -6, fx2Intensity: 1 },
        { t: 0.80, yaw: -0.05, x: 0, y: -0.4, lean: -2, headTilt: 3, expr: "happy", armL: 82, elbowL: 38, armR: 86, elbowR: 62, prop: "cloud", propX: -15, propY: -20, propScale: 0.78, propOpacity: 0.5, fx: "sparkles", fxIntensity: 0.4, fx2: "rainbow", fx2Intensity: 0.45 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, headNod: 0, expr: "calm", armL: 12, elbowL: 22, armR: 14, elbowR: 22, propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8000 }),

      // 4. 云海兜个风: tracks mini stunt jet carving a wide 360° loop-the-loop across drifting clouds → joyful cheer & salute!
      fluidClip("barrel", "云海兜个风", [
        { t: 0.00, yaw: -0.2, y: 0, expr: "calm", armL: 26, elbowL: 30, armR: 16, elbowR: 24, prop: "jet", propX: -22, propY: -8, propRot: -15, propOpacity: 0, prop2: "cloud", prop2Z: "back", prop2X: 14, prop2Y: -12, prop2Scale: 0.85, prop2Opacity: 0 },
        { t: 0.10, yaw: -0.68, x: -1.4, y: -0.6, lean: -6, headTilt: -8, expr: "happy", pupilX: -0.75, pupilY: -0.4, armL: 112, elbowL: 26, armR: 28, elbowR: 34, prop: "jet", propX: -17, propY: -13, propRot: -25, propOpacity: 1, prop2: "cloud", prop2Z: "back", prop2X: 10, prop2Y: -13, prop2Scale: 0.95, prop2Opacity: 0.9, fx: "sparkles", fxX: -12, fxY: -10, fxIntensity: 0.65 },
        { t: 0.25, yaw: -0.22, x: -0.4, y: -1.6, lean: -2, headTilt: -12, expr: "starry", pupilX: -0.1, pupilY: -0.85, armL: 138, elbowL: 18, armR: 98, elbowR: 28, prop: "jet", propX: -2, propY: -22, propRot: 10, propScale: 1.05, propOpacity: 1, prop2: "cloud", prop2Z: "back", prop2X: 2, prop2Y: -14, prop2Scale: 1.0, prop2Opacity: 0.95, fx: "sparkles", fxY: -14, fxIntensity: 1, fx2: "stars", fx2Y: -12, fx2Intensity: 0.85 },
        { t: 0.40, yaw: 0.56, x: 1.4, y: -2.0, lean: 7, headTilt: 8, expr: "starry", pupilX: 0.65, pupilY: -0.55, armL: 78, elbowL: 34, armR: 146, elbowR: 18, prop: "jet", propX: 15, propY: -15, propRot: 145, propScale: 1.02, propOpacity: 1, prop2: "cloud", prop2Z: "back", prop2X: -6, prop2Y: -13, prop2Scale: 0.98, prop2Opacity: 0.95, fx: "sparkles", fxX: 10, fxY: -10, fxIntensity: 1, fx2: "stars", fx2Y: -8, fx2Intensity: 1 },
        { t: 0.54, yaw: 0.34, x: 0.8, y: -5.4, lean: 4, squashX: 0.95, squashY: 1.06, headTilt: -7, hatLift: -1.4, expr: "happy", mouthOpen: 0.5, pupilX: 0.3, pupilY: -0.7, armL: 144, elbowL: 20, armR: 150, elbowR: 18, legL: 16, kneeL: 22, legR: -18, kneeR: 24, prop: "jet", propX: 3, propY: -21, propRot: 315, propScale: 1.04, propOpacity: 1, prop2: "cloud", prop2Z: "back", prop2X: -12, prop2Y: -14, prop2Scale: 0.92, prop2Opacity: 0.85, fx: "sparkles", fxY: -12, fxIntensity: 1, fx2: "stars", fx2Y: -10, fx2Intensity: 1 },
        { t: 0.69, yaw: 0.14, x: 0.2, y: -1.4, lean: -3, headTilt: 5, expr: "glint", armL: -16, elbowL: 50, armR: 122, elbowR: 94, legL: 6, legR: -8, prop: "jet", propX: 22, propY: -17, propRot: 350, propScale: 0.8, propOpacity: 0.45, prop2: "cloud", prop2Z: "back", prop2X: -18, prop2Y: -14, prop2Opacity: 0.45, fx: "sparkles", fxIntensity: 0.6, fx2: "stars", fx2Intensity: 0.7 },
        { t: 0.84, yaw: -0.06, x: 0, y: 0, lean: 1, headTilt: -3, expr: "smug", armL: -10, elbowL: 38, armR: 118, elbowR: 90, prop: "jet", propX: 26, propY: -16, propOpacity: 0, prop2Opacity: 0, fxIntensity: 0.2, fx2Intensity: 0.2 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 12, elbowL: 22, armR: 14, elbowR: 22, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 5. 稳如老机长: turbulence sways her smoothly left & right while coffee stays 100% level & expression stays deadpan cool → smug sip!
      fluidClip("turbulence", "稳如老机长", [
        { t: 0.00, yaw: 0, y: 0, expr: "calm", armL: 14, elbowL: 24, armR: 54, elbowR: 56, prop: "coffee", propX: 12, propY: 2, propRot: 0, propOpacity: 0, prop2: "cloud", prop2Z: "back", prop2X: 18, prop2Y: -12, prop2Scale: 0.9, prop2Opacity: 0 },
        { t: 0.10, yaw: -0.14, x: -1.0, y: 0.4, lean: -6, headTilt: 5, expr: "deadpan", armL: 114, elbowL: 86, armR: 64, elbowR: 62, legL: 16, legR: -16, prop: "coffee", propX: 12, propY: 1, propRot: 6, propOpacity: 1, prop2: "cloud", prop2Z: "back", prop2X: 10, prop2Y: -12, prop2Scale: 1.0, prop2Opacity: 0.9, fx: "steam", fxX: 12, fxY: -4, fxIntensity: 0.75 },
        { t: 0.24, yaw: -0.32, x: -3.6, y: 1.2, lean: -14, squashX: 1.03, squashY: 0.97, headTilt: 13, hatTilt: 2, expr: "deadpan", pupilX: 0.2, armL: 124, elbowL: 96, armR: 72, elbowR: 68, legL: 24, kneeL: 20, legR: -20, kneeR: 12, prop: "coffee", propX: 13, propY: 0, propRot: 14, propOpacity: 1, prop2: "cloud", prop2Z: "back", prop2X: -12, prop2Y: -11, prop2Scale: 1.08, prop2Opacity: 1, fx: "steam", fxX: 10, fxY: -4, fxIntensity: 0.9 },
        { t: 0.42, yaw: 0.32, x: 3.6, y: 1.2, lean: 14, squashX: 1.03, squashY: 0.97, headTilt: -13, hatTilt: -2, expr: "deadpan", pupilX: -0.2, armL: 122, elbowL: 94, armR: 62, elbowR: 64, legL: 20, kneeL: 12, legR: -24, kneeR: 20, prop: "coffee", propX: 11, propY: 1, propRot: -14, propOpacity: 1, prop2: "cloud", prop2Z: "back", prop2X: 14, prop2Y: -13, prop2Scale: 1.02, prop2Opacity: 0.95, fx: "steam", fxX: 14, fxY: -4, fxIntensity: 0.9 },
        { t: 0.56, yaw: -0.16, x: -1.4, y: 0.5, lean: -6, headTilt: 6, expr: "smug", armL: 118, elbowL: 90, armR: 68, elbowR: 70, legL: 14, kneeL: 8, legR: -14, kneeR: 8, prop: "coffee", propX: 12, propY: 0, propRot: 6, propOpacity: 1, prop2: "cloud", prop2Z: "back", prop2X: 20, prop2Y: -15, prop2Scale: 0.8, prop2Opacity: 0.45, fx: "steam", fxX: 12, fxY: -4, fxIntensity: 0.8 },
        { t: 0.70, yaw: 0.12, x: 0, y: -0.8, lean: 2, headTilt: -5, expr: "glint", armL: -16, elbowL: 52, armR: 84, elbowR: 92, legL: 6, legR: -6, prop: "coffee", propX: 6, propY: -5, propRot: -12, propOpacity: 1, prop2Opacity: 0, fx: "steam", fxX: 6, fxY: -9, fxIntensity: 0.7, fx2: "glint", fx2Intensity: 1 },
        { t: 0.84, yaw: -0.04, x: 0, y: 0, lean: -1, headTilt: 4, expr: "wink", armL: 12, elbowL: 24, armR: 62, elbowR: 58, prop: "coffee", propX: 12, propY: 2, propRot: 0, propOpacity: 0.55, fx: "steam", fxIntensity: 0.25, fx2: "sparkles", fx2Intensity: 0.55 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatTilt: 0, expr: "calm", armL: 12, elbowL: 22, armR: 14, elbowR: 22, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),
    ],
  });
}

// ============================================================================
// 18. 工程师 (男) — 扳手拧星星 / 齿轮奏交响 / 一敲就修好 / 电钻雕爱心 / 机油画腮红
// ============================================================================

function createMechanic() {
  return makeChibiRole({
    id: "mechanic",
    name: "工程师",
    gender: "male",
    spec: {
      skin: "tan",
      hairStyle: "short",
      hairColor: "#2d231e",
      coat: "overalls",
      hatKind: "hardhat",
      legs: "pants",
      boots: "brown",
    },
    idlePose: {
      armL: 16,
      elbowL: 24,
      armR: 20,
      elbowR: 30,
      blush: 0.32,
    },
    animations: [
      // 1. 扳手拧星星: fits wrench smoothly → two strong torquing pulls with sparks → shiny star bolt pops skyward → proud nod!
      fluidClip("wrench", "扳手拧星星", [
        { t: 0.00, yaw: 0.14, y: 0, expr: "calm", armL: 18, elbowL: 26, armR: 48, elbowR: 38, prop: "wrench", propX: 13, propY: 1, propRot: -15, propOpacity: 0 },
        { t: 0.10, yaw: 0.56, x: 1.0, y: 0.6, lean: 7, headTilt: 6, expr: "calm", pupilX: 0.6, armL: 44, elbowL: 48, armR: 108, elbowR: 42, legL: 14, legR: -14, prop: "wrench", propX: 14, propY: -3, propRot: -34, propOpacity: 1 },
        { t: 0.23, yaw: 0.62, x: 1.8, y: 1.8, lean: 12, squashX: 1.06, squashY: 0.94, headTilt: 9, expr: "angry", browTilt: 0.8, pupilX: 0.65, armL: 38, elbowL: 54, armR: 54, elbowR: 32, legL: 18, kneeL: 22, legR: -18, kneeR: 20, prop: "wrench", propX: 15, propY: 4, propRot: 42, propOpacity: 1, fx: "sparkles", fxX: 14, fxY: 2, fxIntensity: 0.85 },
        { t: 0.35, yaw: 0.52, x: 0.6, y: 0.2, lean: -5, squashX: 0.98, squashY: 1.02, headTilt: -5, expr: "angry", pupilX: 0.55, armL: 48, elbowL: 46, armR: 118, elbowR: 38, legL: 14, kneeL: 12, legR: -16, kneeR: 12, prop: "wrench", propX: 14, propY: -5, propRot: -36, propOpacity: 1, fx: "sparkles", fxX: 14, fxY: -2, fxIntensity: 0.7 },
        { t: 0.47, yaw: 0.56, x: 1.6, y: 1.6, lean: 10, squashX: 1.07, squashY: 0.93, headTilt: 7, expr: "happy", armL: 42, elbowL: 48, armR: 62, elbowR: 36, legL: 16, kneeL: 18, legR: -18, kneeR: 18, prop: "wrench", propX: 14, propY: 3, propRot: 36, propOpacity: 1, prop2: "starBolt", prop2Z: "front", prop2X: 15, prop2Y: -2, prop2Scale: 0.5, prop2Rot: 0, prop2Opacity: 0.85, fx: "sparkles", fxX: 15, fxY: 0, fxIntensity: 1 },
        { t: 0.60, yaw: -0.14, x: -0.6, y: -2.4, lean: -5, squashX: 0.97, squashY: 1.04, headTilt: -8, hatLift: -1.4, expr: "starry", mouthOpen: 0.45, pupilX: 0.35, pupilY: -0.65, armL: 64, elbowL: 42, armR: 138, elbowR: 26, legL: 8, legR: -10, prop: "wrench", propX: 15, propY: 4, propRot: 12, propOpacity: 0.85, prop2: "starBolt", prop2Z: "front", prop2X: 12, prop2Y: -17, prop2Scale: 1.18, prop2Rot: 180, prop2Opacity: 1, fx: "stars", fxY: -8, fxIntensity: 1, fx2: "sparkles", fx2Y: -6, fx2Intensity: 0.95 },
        { t: 0.75, yaw: 0.10, x: 0.4, y: -0.8, lean: 3, headTilt: 6, expr: "smug", pupilX: 0.25, pupilY: -0.4, armL: 42, elbowL: 38, armR: 124, elbowR: 36, prop: "wrench", propX: 14, propY: 3, propRot: 6, propOpacity: 0.8, prop2: "starBolt", prop2Z: "front", prop2X: 11, prop2Y: -15, prop2Scale: 1.12, prop2Rot: 320, prop2Opacity: 0.95, fx: "stars", fxY: -8, fxIntensity: 0.8, fx2: "sparkles", fx2Intensity: 0.75 },
        { t: 0.88, yaw: 0.04, x: 0, y: 0, lean: 0, headTilt: -2, expr: "happy", armL: 20, elbowL: 28, armR: 62, elbowR: 40, prop: "wrench", propX: 13, propY: 2, propRot: 0, propOpacity: 0.35, prop2: "starBolt", prop2Z: "front", prop2X: 11, prop2Y: -18, prop2Opacity: 0.2, fx: "stars", fxIntensity: 0.2, fx2: "sparkles", fx2Intensity: 0.15 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 16, elbowL: 24, armR: 20, elbowR: 30, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 2. 齿轮奏交响: places overhead spinning gears → conducts a musical mechanical symphony with floating notes & beat bars!
      fluidClip("gears", "齿轮奏交响", [
        { t: 0.00, yaw: 0, y: 0, expr: "calm", armL: 26, elbowL: 34, armR: 26, elbowR: 34, prop: "gears", propX: 0, propY: -17, propScale: 0.55, propOpacity: 0 },
        { t: 0.11, yaw: -0.22, x: -0.6, y: -0.8, lean: -4, headTilt: -7, expr: "happy", pupilY: -0.65, armL: 116, elbowL: 48, armR: 116, elbowR: 48, prop: "gears", propX: 0, propY: -18, propScale: 1.05, propOpacity: 1, fx: "notes", fxY: -6, fxIntensity: 0.45 },
        { t: 0.25, yaw: 0.24, x: 0.8, y: -1.6, lean: 6, headTilt: 8, expr: "happy", pupilY: -0.5, armL: 142, elbowL: 26, armR: 84, elbowR: 52, legL: 10, legR: -10, prop: "gears", propX: 1, propY: -19, propScale: 1.16, propOpacity: 1, fx: "notes", fxY: -6, fxIntensity: 0.9, fx2: "musicbars", fx2Y: -4, fx2Intensity: 0.75 },
        { t: 0.40, yaw: -0.26, x: -0.8, y: -2.2, lean: -7, headTilt: -9, expr: "starry", mouthOpen: 0.4, armL: 82, elbowL: 54, armR: 146, elbowR: 22, legL: 12, kneeL: 10, legR: -12, kneeR: 10, prop: "gears", propX: -1, propY: -20, propScale: 1.22, propOpacity: 1, fx: "notes", fxY: -8, fxIntensity: 1, fx2: "musicbars", fx2Y: -4, fx2Intensity: 1 },
        { t: 0.55, yaw: 0.22, x: 0.8, y: -1.4, lean: 7, headTilt: 9, expr: "bliss", blush: 0.7, armL: 146, elbowL: 22, armR: 86, elbowR: 50, legL: 10, legR: -10, prop: "gears", propX: 1, propY: -19, propScale: 1.2, propOpacity: 1, fx: "notes", fxY: -8, fxIntensity: 1, fx2: "sparkles", fx2Y: -8, fx2Intensity: 0.95 },
        { t: 0.70, yaw: -0.14, x: -0.4, y: -2.0, lean: -5, headTilt: -7, expr: "starry", armL: 134, elbowL: 30, armR: 136, elbowR: 30, prop: "gears", propX: 0, propY: -19, propScale: 1.15, propOpacity: 1, fx: "notes", fxY: -8, fxIntensity: 0.9, fx2: "sparkles", fx2Y: -8, fx2Intensity: 0.9 },
        { t: 0.84, yaw: 0.06, x: 0, y: 0.2, lean: 2, headTilt: 4, expr: "wink", armL: 58, elbowL: 42, armR: 62, elbowR: 42, prop: "gears", propX: 0, propY: -17, propScale: 0.9, propOpacity: 0.45, fx: "notes", fxIntensity: 0.3, fx2: "sparkles", fx2Intensity: 0.3 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 16, elbowL: 24, armR: 20, elbowR: 30, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 3. 一敲就修好: inspects sparking gear → one calm gentle wrench boop → instant green checkmark & confetti → smug shrug!
      fluidClip("greenlight", "一敲就修好", [
        { t: 0.00, yaw: 0.14, y: 0, expr: "calm", armL: 18, elbowL: 26, armR: 36, elbowR: 36, prop2: "gears", prop2Z: "front", prop2X: 15, prop2Y: 4, prop2Scale: 0.85, prop2Opacity: 0 },
        { t: 0.11, yaw: 0.54, x: 0.8, y: 0.6, lean: 8, headTilt: 8, expr: "sweat", pupilX: 0.65, pupilY: 0.3, armL: 48, elbowL: 78, armR: 44, elbowR: 36, prop: "wrench", propX: 10, propY: 4, propRot: -10, propOpacity: 0.9, prop2: "gears", prop2Z: "front", prop2X: 16, prop2Y: 5, prop2Scale: 0.92, prop2Opacity: 1, fx: "zap", fxX: 14, fxY: 6, fxIntensity: 0.9 },
        { t: 0.25, yaw: 0.52, x: 0.4, y: -0.4, lean: -2, headTilt: -2, expr: "deadpan", pupilX: 0.6, armL: 24, elbowL: 34, armR: 126, elbowR: 40, prop: "wrench", propX: 12, propY: -8, propRot: -36, propOpacity: 1, prop2: "gears", prop2Z: "front", prop2X: 16, prop2Y: 5, prop2Scale: 0.92, prop2Opacity: 1, fx: "zap", fxX: 14, fxY: 6, fxIntensity: 0.85 },
        { t: 0.36, yaw: 0.56, x: 1.2, y: 1.4, lean: 8, squashX: 1.06, squashY: 0.94, headTilt: 5, expr: "deadpan", armL: 20, elbowL: 30, armR: 60, elbowR: 28, prop: "wrench", propX: 14, propY: 2, propRot: 30, propOpacity: 1, prop2: "gears", prop2Z: "front", prop2X: 16, prop2Y: 6, prop2Scale: 0.96, prop2Opacity: 1, fx: "sparkles", fxX: 15, fxY: 4, fxIntensity: 1 },
        { t: 0.49, yaw: -0.14, x: -0.6, y: -2.0, lean: -5, squashX: 0.98, squashY: 1.03, headTilt: -8, hatLift: -1.0, expr: "smug", armL: 86, elbowL: 62, armR: 88, elbowR: 60, legL: 12, legR: -12, prop: "wrench", propX: 15, propY: 2, propRot: 12, propOpacity: 0.95, prop2: "gears", prop2Z: "front", prop2X: 16, prop2Y: 5, prop2Opacity: 0, fx: "check", fxY: -2, fxIntensity: 1, fx2: "confetti", fx2Intensity: 0.95 },
        { t: 0.65, yaw: 0.14, x: 0.6, y: -1.0, lean: 5, headTilt: 7, expr: "smug", armL: 92, elbowL: 66, armR: 92, elbowR: 66, legL: 12, legR: -12, prop: "wrench", propX: 15, propY: 1, propRot: -8, propOpacity: 0.9, fx: "check", fxY: -2, fxIntensity: 1, fx2: "confetti", fx2Intensity: 1 },
        { t: 0.79, yaw: -0.05, x: 0, y: -0.4, lean: -2, headTilt: -4, expr: "wink", armL: 42, elbowL: 38, armR: 114, elbowR: 78, prop: "wrench", propX: 14, propY: 2, propRot: 0, propOpacity: 0.55, fx: "check", fxIntensity: 0.55, fx2: "confetti", fx2Intensity: 0.45 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 16, elbowL: 24, armR: 20, elbowR: 30, legL: 0, legR: 0, propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8000 }),

      // 4. 电钻雕爱心: smooth artistic curving drill strokes with golden sparkles → steps back revealing glowing pink heart sculpture → blushing grin!
      fluidClip("drill", "电钻雕爱心", [
        { t: 0.00, yaw: 0.16, y: 0, expr: "calm", armL: 24, elbowL: 34, armR: 54, elbowR: 40, prop: "drill", propX: 13, propY: 2, propOpacity: 0 },
        { t: 0.10, yaw: 0.58, x: -1.2, y: 0.4, lean: 6, headTilt: 4, expr: "smug", pupilX: 0.65, armL: 52, elbowL: 52, armR: 88, elbowR: 36, legL: 14, legR: -14, prop: "drill", propX: 14, propY: -2, propRot: -12, propOpacity: 1, fx: "sparkles", fxX: 16, fxY: -2, fxIntensity: 0.6 },
        { t: 0.23, yaw: 0.62, x: -0.8, y: -1.0, lean: 2, headTilt: -5, expr: "happy", pupilX: 0.65, pupilY: -0.3, armL: 64, elbowL: 48, armR: 112, elbowR: 30, legL: 12, legR: -14, prop: "drill", propX: 15, propY: -7, propRot: -22, propOpacity: 1, fx: "sparkles", fxX: 16, fxY: -6, fxIntensity: 1 },
        { t: 0.36, yaw: 0.56, x: -1.4, y: 0.8, lean: 8, headTilt: 6, expr: "happy", pupilX: 0.6, pupilY: 0.25, armL: 48, elbowL: 54, armR: 66, elbowR: 42, legL: 16, kneeL: 14, legR: -14, kneeR: 14, prop: "drill", propX: 15, propY: 3, propRot: 16, propOpacity: 1, fx: "sparkles", fxX: 16, fxY: 2, fxIntensity: 1 },
        { t: 0.49, yaw: -0.18, x: -4.2, y: -1.4, lean: -6, headTilt: -7, expr: "heart", blush: 0.9, pupilX: 0.5, armL: 118, elbowL: 92, armR: 72, elbowR: 42, legL: 10, legR: -10, prop: "drill", propX: 12, propY: 6, propOpacity: 0, prop2: "heartSculpt", prop2Z: "front", prop2X: 14, prop2Y: -4, prop2Scale: 0.65, prop2Opacity: 0.9, fx: "sparkles", fxX: 12, fxY: -4, fxIntensity: 0.9, fx2: "hearts", fx2X: 8, fx2Y: -4, fx2Intensity: 0.8 },
        { t: 0.64, yaw: 0.08, x: -3.4, y: -2.0, lean: 4, headTilt: 8, expr: "heart", blush: 1, pupilX: 0.45, armL: 122, elbowL: 98, armR: 88, elbowR: 48, prop2: "heartSculpt", prop2Z: "front", prop2X: 14, prop2Y: -6, prop2Scale: 1.18, prop2Rot: 6, prop2Opacity: 1, fx: "sparkles", fxY: -4, fxIntensity: 0.95, fx2: "hearts", fx2Y: -6, fx2Intensity: 1 },
        { t: 0.78, yaw: -0.06, x: -1.8, y: -0.6, lean: -3, headTilt: -5, expr: "bliss", blush: 0.85, armL: 94, elbowL: 74, armR: 68, elbowR: 44, prop2: "heartSculpt", prop2Z: "front", prop2X: 14, prop2Y: -5, prop2Scale: 1.08, prop2Rot: -4, prop2Opacity: 0.9, fx: "sparkles", fxIntensity: 0.55, fx2: "hearts", fx2Intensity: 0.7 },
        { t: 0.90, yaw: 0, x: -0.4, y: 0, lean: 0, headTilt: 2, expr: "happy", armL: 34, elbowL: 34, armR: 36, elbowR: 34, prop2: "heartSculpt", prop2Z: "front", prop2X: 14, prop2Y: -3, prop2Scale: 0.85, prop2Opacity: 0.25, fxIntensity: 0.15, fx2Intensity: 0.2 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, blush: 0.32, expr: "calm", armL: 16, elbowL: 24, armR: 20, elbowR: 30, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 5. 机油画腮红: peers curiously → comical oil plop recoil → deadpan freeze checking smudge → owns it with smug wink!
      fluidClip("oil", "机油画腮红", [
        { t: 0.00, yaw: 0.14, y: 0, expr: "calm", armL: 18, elbowL: 26, armR: 42, elbowR: 36, prop: "wrench", propX: 13, propY: 3, propOpacity: 0 },
        { t: 0.11, yaw: 0.56, x: 1.4, y: 0.8, lean: 11, headTilt: 9, expr: "calm", pupilX: 0.7, armL: 38, elbowL: 48, armR: 72, elbowR: 44, prop: "wrench", propX: 14, propY: 2, propRot: -14, propOpacity: 1 },
        { t: 0.22, yaw: 0.42, x: -2.8, y: -3.2, lean: -12, squashX: 0.93, squashY: 1.08, headTilt: -10, hatLift: -3.0, hatTilt: -12, expr: "shock", headStyle: "oil", mouthOpen: 0.78, armL: 118, elbowL: 44, armR: 114, elbowR: 48, legL: 16, kneeL: 18, legR: -14, kneeR: 16, prop: "wrench", propX: 15, propY: -5, propRot: 28, propOpacity: 1, fx: "exclaim", fxIntensity: 1 },
        { t: 0.35, yaw: 0.04, x: -0.6, y: 1.0, lean: -2, squashX: 1.04, squashY: 0.96, headTilt: -6, hatLift: 0, hatTilt: -4, expr: "deadpan", headStyle: "oil", pupilX: 0.35, pupilY: 0.35, armL: 16, elbowL: 24, armR: 24, elbowR: 26, legL: 6, legR: -6, prop: "wrench", propX: 13, propY: 6, propRot: 8, propOpacity: 0.9, fx: "sweat", fxIntensity: 0.95 },
        { t: 0.50, yaw: -0.10, x: 0.2, y: 0.6, lean: 3, headTilt: 7, expr: "sweat", headStyle: "oil", pupilX: 0.45, pupilY: 0.4, armL: 20, elbowL: 28, armR: 92, elbowR: 96, prop: "wrench", propX: 13, propY: 7, propOpacity: 0.4, fx: "sweat", fxIntensity: 1 },
        { t: 0.64, yaw: 0.14, x: 0.4, y: -0.8, lean: -4, headTilt: -6, hatTilt: 6, expr: "smug", headStyle: "oil", blush: 0.6, armL: 78, elbowL: 86, armR: 114, elbowR: 94, propOpacity: 0, fx: "sparkles", fxY: -4, fxIntensity: 0.9 },
        { t: 0.78, yaw: -0.06, x: 0, y: -1.4, lean: 3, headTilt: 5, hatTilt: 4, expr: "wink", headStyle: "oil", blush: 0.75, armL: 82, elbowL: 88, armR: 122, elbowR: 84, fx: "sparkles", fxY: -4, fxIntensity: 1, fx2: "hearts", fx2Y: -4, fx2Intensity: 0.75 },
        { t: 0.90, yaw: 0, x: 0, y: 0, lean: 0, headTilt: 0, hatTilt: 0, expr: "happy", headStyle: "", armL: 30, elbowL: 32, armR: 44, elbowR: 38, fx: "sparkles", fxIntensity: 0.25, fx2: "hearts", fx2Intensity: 0.2 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, hatTilt: 0, expr: "calm", headStyle: "", armL: 16, elbowL: 24, armR: 20, elbowR: 30, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8000 }),
    ],
  });
}

// ============================================================================
// 19. 烘焙师 (女) — 堆出三层塔 / 打发云朵霜 / 面包香起飞 / 甩饼飞上天 / 糖粉变雪人
// ============================================================================

function createBaker() {
  return makeChibiRole({
    id: "baker",
    name: "烘焙师",
    gender: "female",
    spec: {
      skin: "fair",
      hairStyle: "twintails",
      hairColor: "#9c4d2e",
      coat: "apron",
      hatKind: "bow",
      legs: "skirt",
      boots: "brown",
    },
    idlePose: {
      armL: 16,
      elbowL: 26,
      armR: 18,
      elbowR: 28,
      blush: 0.55,
    },
    animations: [
      // 1. 堆出三层塔: pipes pink frosting onto 1-tier cake → rises into glorious 3-tier strawberry cake → blissful sparkle presentation!
      fluidClip("frosting", "堆出三层塔", [
        { t: 0.00, yaw: 0.12, y: 0, expr: "happy", armL: 24, elbowL: 34, armR: 42, elbowR: 42, prop: "cake", propX: 14, propY: 4, propOpacity: 0 },
        { t: 0.10, yaw: 0.48, x: -0.8, y: 0.4, lean: 5, headTilt: 5, expr: "happy", pupilX: 0.55, pupilY: 0.2, armL: 62, elbowL: 58, armR: 96, elbowR: 56, prop: "cake", propX: 15, propY: 4, propScale: 0.96, propOpacity: 1, fx: "sparkles", fxX: 14, fxY: 2, fxIntensity: 0.55 },
        { t: 0.24, yaw: 0.52, x: -1.2, y: -0.8, lean: 2, headTilt: -4, expr: "happy", pupilX: 0.55, pupilY: -0.1, armL: 78, elbowL: 52, armR: 118, elbowR: 46, prop: "cake", propX: 15, propY: 2, propScale: 1.08, propOpacity: 0.9, fx: "sparkles", fxX: 14, fxY: -2, fxIntensity: 0.9 },
        { t: 0.37, yaw: 0.36, x: -1.4, y: -2.0, lean: -4, squashX: 0.97, squashY: 1.04, headTilt: -8, hatLift: -1.0, expr: "starry", mouthOpen: 0.45, pupilX: 0.45, pupilY: -0.45, armL: 96, elbowL: 44, armR: 138, elbowR: 32, prop: "cake", propX: 15, propY: 2, propOpacity: 0, prop2: "cake3", prop2Z: "front", prop2X: 15, prop2Y: -2, prop2Scale: 0.85, prop2Opacity: 1, fx: "sparkles", fxX: 12, fxY: -6, fxIntensity: 1 },
        { t: 0.52, yaw: -0.16, x: -2.4, y: -2.8, lean: -6, headTilt: 8, expr: "starry", blush: 0.85, pupilX: 0.35, armL: 128, elbowL: 28, armR: 108, elbowR: 42, legL: 10, legR: -10, prop2: "cake3", prop2Z: "front", prop2X: 15, prop2Y: -4, prop2Scale: 1.14, prop2Rot: 4, prop2Opacity: 1, fx: "sparkles", fxY: -6, fxIntensity: 1, fx2: "hearts", fx2Y: -6, fx2Intensity: 0.95 },
        { t: 0.67, yaw: 0.14, x: -1.8, y: -1.4, lean: 5, headTilt: -7, expr: "bliss", blush: 0.95, armL: 116, elbowL: 34, armR: 118, elbowR: 38, legL: 8, legR: -8, prop2: "cake3", prop2Z: "front", prop2X: 15, prop2Y: -3, prop2Scale: 1.12, prop2Rot: -4, prop2Opacity: 1, fx: "sparkles", fxY: -6, fxIntensity: 0.95, fx2: "hearts", fx2Y: -6, fx2Intensity: 1 },
        { t: 0.82, yaw: -0.04, x: -0.6, y: -0.4, lean: -2, headTilt: 4, expr: "wink", armL: 62, elbowL: 38, armR: 72, elbowR: 42, prop2: "cake3", prop2Z: "front", prop2X: 15, prop2Y: 0, prop2Scale: 0.95, prop2Rot: 0, prop2Opacity: 0.55, fx: "sparkles", fxIntensity: 0.4, fx2: "hearts", fx2Intensity: 0.4 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, blush: 0.55, expr: "calm", armL: 16, elbowL: 26, armR: 18, elbowR: 28, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 2. 打发云朵霜: smooth whisking whips up a fluffy cream cloud → boops her nose → tastes it with heart-eyes!
      fluidClip("whisk", "打发云朵霜", [
        { t: 0.00, yaw: 0.12, y: 0, expr: "calm", armL: 22, elbowL: 34, armR: 48, elbowR: 44, prop: "whisk", propX: 13, propY: 3, propOpacity: 0 },
        { t: 0.10, yaw: 0.48, x: 0.6, y: 0.4, lean: 6, headTilt: 4, expr: "happy", pupilX: 0.55, armL: 48, elbowL: 60, armR: 98, elbowR: 62, prop: "whisk", propX: 14, propY: 2, propRot: -18, propOpacity: 1, fx: "foam", fxX: 12, fxY: 4, fxIntensity: 0.55 },
        { t: 0.22, yaw: 0.54, x: 1.0, y: -0.6, lean: -4, headTilt: -5, expr: "happy", pupilX: 0.5, armL: 54, elbowL: 54, armR: 66, elbowR: 48, prop: "whisk", propX: 15, propY: -2, propRot: 24, propOpacity: 1, prop2: "foamCloud", prop2Z: "front", prop2X: 14, prop2Y: 2, prop2Scale: 0.55, prop2Opacity: 0.9, fx: "foam", fxX: 12, fxY: 0, fxIntensity: 1 },
        { t: 0.34, yaw: 0.34, x: 0.2, y: -1.4, lean: 4, headTilt: -7, expr: "happy", pupilX: 0.35, pupilY: -0.45, armL: 64, elbowL: 52, armR: 112, elbowR: 46, prop: "whisk", propX: 14, propY: -6, propRot: -14, propOpacity: 0.95, prop2: "foamCloud", prop2Z: "front", prop2X: 8, prop2Y: -13, prop2Scale: 1.05, prop2Opacity: 1, fx: "foam", fxX: 6, fxY: -8, fxIntensity: 0.9 },
        { t: 0.46, yaw: -0.06, x: 0, y: 1.4, lean: -4, squashX: 1.06, squashY: 0.94, headTilt: 6, hatLift: -2.0, expr: "shock", headStyle: "cream", mouthOpen: 0.55, pupilY: 0.55, armL: 78, elbowL: 42, armR: 76, elbowR: 44, prop: "whisk", propX: 14, propY: 4, propRot: 10, propOpacity: 0.85, prop2: "foamCloud", prop2Z: "front", prop2X: 2, prop2Y: -16, prop2Scale: 0.6, prop2Opacity: 0, fx: "foam", fxIntensity: 0.35 },
        { t: 0.59, yaw: 0.08, x: 0, y: 0.4, lean: 3, headTilt: -6, hatLift: 0, expr: "sweat", headStyle: "cream", pupilY: 0.6, armL: 34, elbowL: 42, armR: 96, elbowR: 104, prop: "whisk", propX: 14, propY: 6, propOpacity: 0.25, fx: "sparkles", fxY: -4, fxIntensity: 0.45 },
        { t: 0.72, yaw: -0.10, x: -0.4, y: -2.2, lean: -5, headTilt: 8, expr: "heart", headStyle: "cream", blush: 1, mouthOpen: 0.45, armL: 112, elbowL: 66, armR: 114, elbowR: 68, propOpacity: 0, fx: "hearts", fxY: -6, fxIntensity: 1, fx2: "sparkles", fx2Y: -6, fx2Intensity: 0.95 },
        { t: 0.86, yaw: 0.05, x: 0, y: -0.6, lean: 2, headTilt: -4, expr: "wink", headStyle: "", blush: 0.75, armL: 48, elbowL: 44, armR: 54, elbowR: 44, fx: "hearts", fxIntensity: 0.4, fx2: "sparkles", fx2Intensity: 0.35 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, blush: 0.55, expr: "calm", headStyle: "", armL: 16, elbowL: 26, armR: 18, elbowR: 28, propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 3. 面包香起飞: rear oven pull → turns front cradling warm golden bread → floating aroma hearts lift her skyward in bliss!
      fluidClip("fresh", "面包香起飞", [
        { t: 0.00, yaw: 0.2, back: 0, y: 0, expr: "calm", armL: 26, elbowL: 34, armR: 26, elbowR: 34, prop: "bread", propX: 0, propY: 4, propOpacity: 0 },
        { t: 0.11, yaw: 0.78, back: 0.85, x: 0.6, y: 0.8, lean: 6, expr: "happy", armL: 34, elbowL: 62, armR: 34, elbowR: 62, prop: "bread", propX: 4, propY: 4, propOpacity: 0.85, fx: "steam", fxY: 2, fxIntensity: 0.55 },
        { t: 0.25, yaw: 0.42, back: 0, x: 0.8, y: -0.6, lean: -3, headTilt: -6, expr: "happy", pupilY: 0.35, armL: -10, elbowL: 78, armR: -10, elbowR: 78, prop: "bread", propX: 0, propY: 4, propScale: 1.04, propOpacity: 1, fx: "steam", fxY: 0, fxIntensity: 0.95 },
        { t: 0.39, yaw: -0.14, back: 0, x: -0.6, y: -6.2, lean: -7, squashX: 0.96, squashY: 1.05, headTilt: -9, hatLift: -1.2, expr: "bliss", blush: 0.9, armL: 112, elbowL: 44, armR: 112, elbowR: 44, legL: 16, kneeL: 30, legR: -18, kneeR: 26, prop: "bread", propX: 0, propY: 2, propRot: -6, propScale: 1.08, propOpacity: 1, fx: "steam", fxY: -4, fxIntensity: 1, fx2: "hearts", fx2Y: -6, fx2Intensity: 0.9 },
        { t: 0.54, yaw: 0.16, back: 0, x: 0.8, y: -9.8, lean: 7, squashX: 0.97, squashY: 1.04, headTilt: 9, hatLift: -1.6, expr: "heart", blush: 1, armL: 132, elbowL: 34, armR: 132, elbowR: 34, legL: -16, kneeL: 28, legR: 20, kneeR: 34, prop: "bread", propX: 0, propY: 1, propRot: 7, propScale: 1.12, propOpacity: 1, fx: "steam", fxY: -6, fxIntensity: 0.95, fx2: "hearts", fx2Y: -8, fx2Intensity: 1 },
        { t: 0.69, yaw: -0.10, back: 0, x: -0.4, y: -7.4, lean: -5, headTilt: -7, expr: "bliss", blush: 0.9, armL: 122, elbowL: 42, armR: 122, elbowR: 42, legL: 12, kneeL: 22, legR: -14, kneeR: 24, prop: "bread", propX: 0, propY: 2, propRot: -4, propScale: 1.08, propOpacity: 1, fx: "steam", fxY: -4, fxIntensity: 0.75, fx2: "hearts", fx2Y: -6, fx2Intensity: 0.85 },
        { t: 0.83, yaw: 0.04, back: 0, x: 0, y: 0.8, lean: 2, squashX: 1.05, squashY: 0.95, headTilt: 4, expr: "happy", armL: 28, elbowL: 58, armR: 28, elbowR: 58, legL: 6, kneeL: 10, legR: -6, kneeR: 10, prop: "bread", propX: 0, propY: 4, propRot: 0, propScale: 0.95, propOpacity: 0.5, fx: "steam", fxIntensity: 0.25, fx2: "hearts", fx2Intensity: 0.3 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, blush: 0.55, expr: "calm", armL: 16, elbowL: 26, armR: 18, elbowR: 28, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 4. 甩饼飞上天: kneads dough → launches it high overhead spinning like a halo → spins smoothly underneath → clean catch & wink!
      fluidClip("dough", "甩饼飞上天", [
        { t: 0.00, yaw: 0, y: 0, expr: "calm", armL: 26, elbowL: 52, armR: 26, elbowR: 52, prop: "dough", propX: 0, propY: 6, propOpacity: 0 },
        { t: 0.11, yaw: 0.12, y: 2.6, squashX: 1.10, squashY: 0.90, headTilt: 4, expr: "happy", pupilY: 0.45, armL: 36, elbowL: 72, armR: 36, elbowR: 72, legL: 16, kneeL: 28, legR: -16, kneeR: 28, prop: "dough", propX: 0, propY: 7, propScale: 0.95, propOpacity: 1 },
        { t: 0.23, yaw: 0.38, y: -4.6, lean: -4, squashX: 0.93, squashY: 1.08, headTilt: -10, hatLift: -1.4, expr: "happy", mouthOpen: 0.45, pupilY: -0.85, armL: 148, elbowL: 16, armR: 152, elbowR: 16, legL: 10, kneeL: 16, legR: -12, kneeR: 16, prop: "dough", propX: 1, propY: -20, propRot: 140, propScale: 1.12, propOpacity: 1, fx: "sparkles", fxY: -12, fxIntensity: 0.85 },
        { t: 0.38, yaw: 0.68, x: 1.4, y: -2.0, lean: 6, headTilt: -12, expr: "starry", pupilY: -0.85, armL: 132, elbowL: 26, armR: 138, elbowR: 24, prop: "dough", propX: 2, propY: -23, propRot: 320, propScale: 1.18, propOpacity: 1, fx: "stars", fxY: -14, fxIntensity: 1, fx2: "sparkles", fx2Y: -12, fx2Intensity: 0.95 },
        { t: 0.54, yaw: -0.64, x: -1.4, y: -2.4, lean: -6, headTilt: 10, expr: "starry", pupilY: -0.8, armL: 138, elbowL: 24, armR: 132, elbowR: 26, prop: "dough", propX: -1, propY: -23, propRot: 520, propScale: 1.16, propOpacity: 1, fx: "stars", fxY: -14, fxIntensity: 1, fx2: "sparkles", fx2Y: -12, fx2Intensity: 1 },
        { t: 0.68, yaw: -0.10, x: 0, y: -0.6, lean: 2, headTilt: -5, expr: "shock", mouthOpen: 0.4, pupilY: -0.5, armL: 112, elbowL: 38, armR: 112, elbowR: 38, prop: "dough", propX: 0, propY: -9, propRot: 660, propScale: 1.06, propOpacity: 1, fx: "stars", fxIntensity: 0.6, fx2: "sparkles", fx2Intensity: 0.55 },
        { t: 0.78, yaw: 0.04, x: 0, y: 2.4, lean: 0, squashX: 1.10, squashY: 0.90, headTilt: 4, expr: "happy", armL: 42, elbowL: 64, armR: 42, elbowR: 64, legL: 14, kneeL: 22, legR: -14, kneeR: 22, prop: "dough", propX: 0, propY: 6, propRot: 720, propScale: 1.02, propOpacity: 1, fx: "sparkles", fxY: 2, fxIntensity: 0.9, fx2: "stars", fx2Intensity: 0.5 },
        { t: 0.89, yaw: 0.06, x: 0, y: -0.6, lean: -3, squashX: 0.99, squashY: 1.02, headTilt: -6, expr: "wink", armL: 68, elbowL: 48, armR: 118, elbowR: 34, prop: "dough", propX: 0, propY: 6, propRot: 720, propOpacity: 0.35, fx: "sparkles", fxIntensity: 0.25, fx2: "stars", fx2Intensity: 0.1 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 16, elbowL: 26, armR: 18, elbowR: 28, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 5. 糖粉变雪人: shakes flour sifter overhead → dreamy sugar snow dusts her crown & bow → mini snowman pops out + cute snowy giggle!
      fluidClip("sugar", "糖粉变雪人", [
        { t: 0.00, yaw: 0.12, y: 0, expr: "happy", armL: 18, elbowL: 26, armR: 86, elbowR: 44, prop: "sifter", propX: 8, propY: -16, propOpacity: 0 },
        { t: 0.11, yaw: 0.44, x: 0.6, y: -0.6, lean: 4, headTilt: -6, expr: "happy", pupilY: -0.5, armL: 28, elbowL: 34, armR: 146, elbowR: 36, prop: "sifter", propX: 4, propY: -20, propRot: -18, propOpacity: 1, fx: "snow", fxY: -4, fxIntensity: 0.55 },
        { t: 0.23, yaw: 0.36, x: -0.4, y: 0, lean: -4, headTilt: 5, expr: "happy", armL: 38, elbowL: 40, armR: 142, elbowR: 42, prop: "sifter", propX: -2, propY: -21, propRot: 20, propOpacity: 1, fx: "snow", fxY: -4, fxIntensity: 1 },
        { t: 0.35, yaw: 0.18, x: 0.2, y: 0.8, lean: 3, headTilt: -5, expr: "shock", mouthOpen: 0.45, armL: 62, elbowL: 44, armR: 134, elbowR: 44, prop: "sifter", propX: 3, propY: -20, propRot: -16, propOpacity: 0.85, fx: "snow", fxY: -2, fxIntensity: 1 },
        { t: 0.48, yaw: -0.06, x: 1.6, y: 1.2, lean: -3, squashX: 1.04, squashY: 0.96, headTilt: -7, expr: "shock", headStyle: "sugar", mouthOpen: 0.3, armL: 58, elbowL: 48, armR: 58, elbowR: 48, prop: "sifter", propX: 8, propY: -18, propOpacity: 0, prop2: "snowman", prop2Z: "front", prop2X: -15, prop2Y: 5, prop2Scale: 0.7, prop2Opacity: 0.9, fx: "snow", fxIntensity: 0.95, fx2: "sparkles", fx2Y: -4, fx2Intensity: 0.7 },
        { t: 0.63, yaw: 0.12, x: 2.0, y: -1.4, lean: 5, headTilt: 8, hatTilt: 6, expr: "happy", headStyle: "sugar", blush: 0.85, armL: 92, elbowL: 44, armR: 98, elbowR: 42, prop2: "snowman", prop2Z: "front", prop2X: -15, prop2Y: 4, prop2Scale: 1.05, prop2Rot: -6, prop2Opacity: 1, fx: "snow", fxIntensity: 0.85, fx2: "sparkles", fx2Y: -4, fx2Intensity: 1 },
        { t: 0.77, yaw: -0.08, x: 1.2, y: -0.8, lean: -4, headTilt: -6, hatTilt: -4, expr: "wink", headStyle: "sugar", blush: 0.8, armL: 84, elbowL: 52, armR: 92, elbowR: 48, prop2: "snowman", prop2Z: "front", prop2X: -15, prop2Y: 4, prop2Scale: 1.0, prop2Rot: 5, prop2Opacity: 0.9, fx: "snow", fxIntensity: 0.55, fx2: "sparkles", fx2Intensity: 0.7 },
        { t: 0.89, yaw: 0, x: 0.2, y: 0, lean: 0, headTilt: 2, hatTilt: 0, expr: "happy", headStyle: "", armL: 34, elbowL: 34, armR: 34, elbowR: 34, prop2: "snowman", prop2Z: "front", prop2X: -15, prop2Y: 5, prop2Opacity: 0.25, fx: "snow", fxIntensity: 0.15, fx2: "sparkles", fx2Intensity: 0.2 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatTilt: 0, blush: 0.55, expr: "calm", headStyle: "", armL: 16, elbowL: 26, armR: 18, elbowR: 28, propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),
    ],
  });
}

// ============================================================================
// 20. 忍者 (男) — 手里剑折纸 / 烟雾遁喝茶 / 影分身猜拳 / 替身变萌桩 / 火球烤红薯
// ============================================================================

function createNinja() {
  return makeChibiRole({
    id: "ninja",
    name: "忍者",
    gender: "male",
    spec: {
      skin: "peach",
      hairStyle: "spiky",
      hairColor: "#1d1a2e",
      coat: "ninja",
      customKind: "ninja",
      legs: "pants",
      boots: "dark",
    },
    idlePose: {
      armL: 14,
      elbowL: 28,
      armR: 18,
      elbowR: 32,
      blush: 0.2,
    },
    animations: [
      // 1. 手里剑折纸: throws spinning steel shuriken in gleaming arc → unfolds mid-air into cute origami heart → cool shinobi wink!
      fluidClip("shuriken", "手里剑折纸", [
        { t: 0.00, yaw: 0.14, y: 0, expr: "calm", armL: 16, elbowL: 28, armR: 46, elbowR: 42, prop: "shuriken", propX: 13, propY: 0, propOpacity: 0 },
        { t: 0.10, yaw: 0.56, x: -1.0, y: 1.4, lean: -8, squashX: 1.04, squashY: 0.96, headTilt: -5, expr: "angry", pupilX: 0.65, armL: -18, elbowL: 42, armR: 136, elbowR: 44, legL: 18, kneeL: 22, legR: -18, kneeR: 20, prop: "shuriken", propX: 9, propY: -8, propOpacity: 1 },
        { t: 0.23, yaw: 0.66, x: 2.0, y: -1.6, lean: 12, squashX: 0.96, squashY: 1.04, headTilt: 5, expr: "angry", pupilX: 0.75, armL: -22, elbowL: 34, armR: 92, elbowR: 14, legL: -18, kneeL: 18, legR: 22, kneeR: 16, prop: "shuriken", propX: 17, propY: -12, propScale: 1.08, propOpacity: 1, fx: "sparkles", fxX: 14, fxY: -10, fxIntensity: 0.95 },
        { t: 0.36, yaw: 0.38, x: 0.8, y: -1.0, lean: 4, headTilt: -6, expr: "calm", pupilX: 0.45, pupilY: -0.4, armL: 22, elbowL: 34, armR: 114, elbowR: 26, prop: "shuriken", propX: 14, propY: -18, propScale: 0.9, propOpacity: 0.2, prop2: "origamiHeart", prop2Z: "front", prop2X: 14, prop2Y: -18, prop2Scale: 0.5, prop2Opacity: 0.85, fx: "sparkles", fxX: 12, fxY: -12, fxIntensity: 1 },
        { t: 0.50, yaw: -0.14, x: -0.6, y: -1.2, lean: -4, headTilt: -7, expr: "happy", pupilX: 0.35, armL: -12, elbowL: 54, armR: 108, elbowR: 44, legL: 8, legR: -8, prop: "shuriken", propOpacity: 0, prop2: "origamiHeart", prop2Z: "front", prop2X: 13, prop2Y: -10, prop2Scale: 1.18, prop2Rot: -10, prop2Opacity: 1, fx: "hearts", fxX: 10, fxY: -6, fxIntensity: 0.95, fx2: "sparkles", fx2Y: -8, fx2Intensity: 0.95 },
        { t: 0.66, yaw: 0.10, x: 0.4, y: -0.6, lean: 3, headTilt: 6, expr: "wink", armL: -14, elbowL: 58, armR: 98, elbowR: 52, prop2: "origamiHeart", prop2Z: "front", prop2X: 13, prop2Y: -7, prop2Scale: 1.14, prop2Rot: 10, prop2Opacity: 1, fx: "hearts", fxX: 10, fxY: -6, fxIntensity: 1, fx2: "sparkles", fx2Y: -6, fx2Intensity: 0.85 },
        { t: 0.81, yaw: -0.04, x: 0, y: 0, lean: -1, headTilt: -3, expr: "happy", armL: -16, elbowL: 64, armR: -16, elbowR: 64, prop2: "origamiHeart", prop2Z: "front", prop2X: 14, prop2Y: -4, prop2Scale: 0.9, prop2Rot: 0, prop2Opacity: 0.45, fx: "hearts", fxIntensity: 0.4, fx2: "sparkles", fx2Intensity: 0.3 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 14, elbowL: 28, armR: 18, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 2. 烟雾遁喝茶: solemn hand seals & rear spin → giant smoke poof → clears revealing him deadpan-sipping hot matcha tea!
      fluidClip("smoke", "烟雾遁喝茶", [
        { t: 0.00, yaw: 0, back: 0, y: 0, expr: "calm", armL: -16, elbowL: 78, armR: -16, elbowR: 78 },
        { t: 0.11, yaw: 0.72, back: 0.35, y: 1.0, lean: 5, expr: "angry", armL: -20, elbowL: 86, armR: -20, elbowR: 86, legL: 14, legR: -14, fx: "smoke", fxIntensity: 0.45 },
        { t: 0.23, yaw: 0.20, back: 1, y: 0.6, lean: -3, expr: "angry", armL: -18, elbowL: 82, armR: -18, elbowR: 82, legL: 16, legR: -16, prop2: "smokePoof", prop2Z: "front", prop2X: 0, prop2Y: -2, prop2Scale: 0.45, prop2Opacity: 0.55, fx: "smoke", fxIntensity: 0.9 },
        { t: 0.35, yaw: -0.72, back: 0.25, y: -1.0, lean: 0, squashX: 1.05, squashY: 0.95, expr: "calm", armL: -14, elbowL: 78, armR: -14, elbowR: 78, prop2: "smokePoof", prop2Z: "front", prop2X: 0, prop2Y: -4, prop2Scale: 1.52, prop2Opacity: 1, fx: "smoke", fxIntensity: 1 },
        { t: 0.48, yaw: 0.04, back: 0, y: 0, lean: -3, headTilt: -5, expr: "deadpan", armL: -12, elbowL: 80, armR: -12, elbowR: 80, legL: 6, legR: -6, prop: "teacup", propX: 0, propY: 3, propScale: 1.06, propOpacity: 1, prop2: "smokePoof", prop2Z: "front", prop2X: 0, prop2Y: -8, prop2Scale: 1.15, prop2Opacity: 0.25, fx: "smoke", fxIntensity: 0.35, fx2: "steam", fx2Y: -2, fx2Intensity: 0.9 },
        { t: 0.63, yaw: -0.10, back: 0, y: -1.4, lean: 4, headTilt: 6, expr: "bliss", armL: -8, elbowL: 92, armR: -8, elbowR: 92, prop: "teacup", propX: 0, propY: -2, propRot: -7, propScale: 1.1, propOpacity: 1, prop2Opacity: 0, fx: "sparkles", fxY: -6, fxIntensity: 0.8, fx2: "steam", fx2Y: -6, fx2Intensity: 1 },
        { t: 0.78, yaw: 0.08, back: 0, y: -0.4, lean: -2, headTilt: -4, expr: "deadpan", armL: -12, elbowL: 80, armR: -12, elbowR: 80, prop: "teacup", propX: 0, propY: 3, propRot: 0, propScale: 1.04, propOpacity: 0.95, fx: "sparkles", fxIntensity: 0.5, fx2: "steam", fx2Y: -2, fx2Intensity: 0.75 },
        { t: 0.90, yaw: 0, back: 0, y: 0, lean: 0, headTilt: 0, expr: "happy", armL: 10, elbowL: 42, armR: 10, elbowR: 42, prop: "teacup", propX: 0, propY: 5, propOpacity: 0.3, fxIntensity: 0.15, fx2Intensity: 0.2 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 14, elbowL: 28, armR: 18, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 3. 影分身猜拳 (FLAGSHIP 4-HEADING TURNTABLE): front → left 3/4 dash → right 3/4 counter → rear spin → front victory pose!
      fluidClip("shadowstep", "影分身猜拳", [
        { t: 0.00, yaw: 0, back: 0, x: 0, y: 0, expr: "calm", armL: -16, elbowL: 78, armR: -16, elbowR: 78 },
        { t: 0.09, yaw: 0.10, back: 0, x: 0, y: 2.6, lean: 5, squashX: 1.09, squashY: 0.91, expr: "angry", armL: -20, elbowL: 86, armR: -20, elbowR: 86, legL: 18, kneeL: 34, legR: -18, kneeR: 34, fx: "sparkles", fxIntensity: 0.55 },
        { t: 0.22, yaw: -0.82, back: 0, x: -9.2, y: -2.4, lean: -14, squashX: 0.96, squashY: 1.04, headTilt: 8, expr: "angry", armL: 118, elbowL: 24, armR: -22, elbowR: 48, legL: 28, kneeL: 32, legR: -28, kneeR: 26, fx: "sparkles", fxX: -8, fxIntensity: 0.95, afterimage: 1 },
        { t: 0.34, yaw: -0.68, back: 0, x: -7.5, y: -1.0, lean: -8, headTilt: 5, expr: "smug", armL: 92, elbowL: 42, armR: 54, elbowR: 62, legL: 20, kneeL: 22, legR: -20, kneeR: 22, fx: "exclaim", fxX: -12, fxIntensity: 0.85, afterimage: 0.85 },
        { t: 0.48, yaw: 0.82, back: 0, x: 9.2, y: -2.8, lean: 14, squashX: 0.96, squashY: 1.04, headTilt: -8, expr: "angry", armL: -22, elbowL: 48, armR: 120, elbowR: 22, legL: -28, kneeL: 26, legR: 28, kneeR: 32, prop: "shuriken", propX: 15, propY: -4, propOpacity: 1, fx: "stars", fxX: 8, fxIntensity: 1, afterimage: 1 },
        { t: 0.62, yaw: 0.52, back: 1, x: 1.8, y: -2.2, lean: -4, expr: "calm", armL: 96, elbowL: 38, armR: 96, elbowR: 38, legL: 18, kneeL: 14, legR: -18, kneeR: 14, prop: "shuriken", propX: 10, propY: -8, propOpacity: 0.8, fx: "smoke", fxIntensity: 0.65, fx2: "sparkles", fx2Intensity: 0.85, afterimage: 0.75 },
        { t: 0.74, yaw: -0.56, back: 0.35, x: -1.4, y: -1.4, lean: 4, headTilt: -6, expr: "starry", armL: -14, elbowL: 62, armR: 142, elbowR: 22, legL: 12, kneeL: 10, legR: -12, kneeR: 10, prop: "shuriken", propX: 12, propY: -6, propOpacity: 0.4, fx: "stars", fxY: -8, fxIntensity: 0.95, fx2: "sparkles", fx2Y: -6, fx2Intensity: 0.95, afterimage: 0.45 },
        { t: 0.85, yaw: 0.08, back: 0, x: 0, y: -2.0, lean: -4, headTilt: -7, expr: "wink", armL: -18, elbowL: 66, armR: 152, elbowR: 16, legL: 8, kneeL: 6, legR: -12, kneeR: 6, propOpacity: 0, fx: "stars", fxY: -8, fxIntensity: 0.9, fx2: "sparkles", fx2Y: -6, fx2Intensity: 0.85, afterimage: 0.15 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 14, elbowL: 28, armR: 18, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, fxIntensity: 0, fx2Intensity: 0, afterimage: 0 },
      ], { durationMs: 8800 }),

      // 4. 替身变萌桩: ambush shock → smoke poof → cute sprouting log sits center while ninja peeks slyly from side winking!
      fluidClip("log", "替身变萌桩", [
        { t: 0.00, yaw: 0, y: 0, expr: "calm", armL: 18, elbowL: 30, armR: 18, elbowR: 30 },
        { t: 0.10, yaw: -0.18, x: -0.6, y: -2.6, lean: -6, squashX: 0.94, squashY: 1.07, headTilt: 6, expr: "shock", armL: 112, elbowL: 44, armR: 112, elbowR: 44, fx: "exclaim", fxIntensity: 1 },
        { t: 0.21, yaw: 0.25, x: 0.4, y: 1.0, lean: 4, expr: "angry", armL: -18, elbowL: 84, armR: -18, elbowR: 84, prop2: "smokePoof", prop2Z: "front", prop2X: 0, prop2Y: -2, prop2Scale: 1.48, prop2Opacity: 1, fx: "smoke", fxIntensity: 1, fx2: "leaves", fx2Intensity: 0.7 },
        { t: 0.35, yaw: -0.78, x: 11.5, y: 1.2, scale: 0.76, lean: -10, headTilt: -8, expr: "wink", armL: 64, elbowL: 52, armR: 118, elbowR: 84, prop: "log", propZ: "front", propX: -14, propY: 4, propRot: -7, propScale: 1.28, propOpacity: 1, prop2: "smokePoof", prop2Z: "front", prop2X: -12, prop2Y: -4, prop2Scale: 1.1, prop2Opacity: 0.2, fx: "leaves", fxIntensity: 0.95, fx2: "sweat", fx2X: -18, fx2Y: 8, fx2Intensity: 0.9 },
        { t: 0.50, yaw: -0.82, x: 11.2, y: 0.4, scale: 0.78, lean: -6, headTilt: 7, expr: "happy", armL: 72, elbowL: 48, armR: 124, elbowR: 88, prop: "log", propZ: "front", propX: -14, propY: 4, propRot: 7, propScale: 1.3, propOpacity: 1, prop2Opacity: 0, fx: "leaves", fxIntensity: 0.95, fx2: "sweat", fx2X: -18, fx2Y: 8, fx2Intensity: 1 },
        { t: 0.63, yaw: -0.72, x: 10.6, y: -0.4, scale: 0.80, lean: -4, headTilt: -5, expr: "wink", armL: 58, elbowL: 44, armR: 120, elbowR: 80, prop: "log", propZ: "front", propX: -14, propY: 4, propRot: -4, propScale: 1.24, propOpacity: 0.9, fx: "leaves", fxIntensity: 0.7, fx2: "sparkles", fx2X: 8, fx2Y: -4, fx2Intensity: 0.85 },
        { t: 0.76, yaw: -0.18, x: 1.4, y: -5.4, scale: 1.0, lean: -6, squashX: 0.95, squashY: 1.06, headTilt: -5, expr: "happy", armL: 122, elbowL: 28, armR: 132, elbowR: 26, legL: 20, kneeL: 30, legR: -20, kneeR: 28, prop: "log", propZ: "front", propX: -16, propY: 6, propScale: 0.8, propOpacity: 0.35, fx: "sparkles", fxY: -4, fxIntensity: 0.85, fx2: "sparkles", fx2Intensity: 0.4, afterimage: 0.65 },
        { t: 0.88, yaw: 0.08, x: 0, y: 1.2, scale: 1.0, lean: 2, squashX: 1.06, squashY: 0.94, headTilt: 4, expr: "wink", armL: 28, elbowL: 40, armR: 108, elbowR: 72, legL: 10, kneeL: 14, legR: -10, kneeR: 14, propOpacity: 0, fx: "sparkles", fxIntensity: 0.35, afterimage: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, scale: 1, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 14, elbowL: 28, armR: 18, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0, afterimage: 0 },
      ], { durationMs: 8400 }),

      // 5. 火球烤红薯: dramatic shinobi fire jutsu → gently roasts a floating sweet potato over the fireball → starry-eyed snack bliss!
      fluidClip("fireball", "火球烤红薯", [
        { t: 0.00, yaw: 0.14, y: 0, expr: "calm", armL: -14, elbowL: 78, armR: -14, elbowR: 78 },
        { t: 0.11, yaw: 0.58, x: -1.4, y: 0.6, lean: -9, squashX: 0.96, squashY: 1.05, headTilt: -8, expr: "angry", armL: -18, elbowL: 86, armR: -18, elbowR: 86, legL: 16, legR: -16 },
        { t: 0.23, yaw: 0.66, x: -2.2, y: 1.4, lean: -13, squashX: 1.05, squashY: 0.95, headTilt: -10, expr: "angry", armL: -20, elbowL: 88, armR: -20, elbowR: 88, legL: 20, kneeL: 24, legR: -20, kneeR: 22, prop2: "fireball", prop2Z: "front", prop2X: 15, prop2Y: 4, prop2Scale: 0.55, prop2Opacity: 0.85, fx: "fire", fxX: 14, fxY: 4, fxIntensity: 0.75 },
        { t: 0.36, yaw: 0.62, x: -1.6, y: 0.4, lean: 8, headTilt: 3, expr: "happy", pupilX: 0.65, armL: 52, elbowL: 54, armR: 82, elbowR: 36, legL: 18, kneeL: 16, legR: -18, kneeR: 16, prop: "sweetPotato", propZ: "front", propX: 15, propY: -6, propRot: -12, propScale: 0.85, propOpacity: 1, prop2: "fireball", prop2Z: "front", prop2X: 15, prop2Y: 5, prop2Scale: 1.08, prop2Opacity: 1, fx: "fire", fxX: 14, fxY: 4, fxIntensity: 1 },
        { t: 0.50, yaw: 0.44, x: -0.8, y: -0.6, lean: 3, headTilt: -5, expr: "starry", pupilX: 0.55, armL: 48, elbowL: 58, armR: 88, elbowR: 42, prop: "sweetPotato", propZ: "front", propX: 14, propY: -5, propRot: 12, propScale: 1.05, propOpacity: 1, prop2: "fireball", prop2Z: "front", prop2X: 15, prop2Y: 6, prop2Scale: 0.9, prop2Opacity: 0.75, fx: "fire", fxX: 14, fxY: 5, fxIntensity: 0.8, fx2: "steam", fx2X: 14, fx2Y: -8, fx2Intensity: 0.8 },
        { t: 0.64, yaw: -0.14, x: -0.4, y: -2.0, lean: -5, headTilt: -7, expr: "starry", armL: -10, elbowL: 80, armR: -10, elbowR: 80, legL: 8, legR: -8, prop: "sweetPotato", propZ: "front", propX: 0, propY: 3, propRot: -6, propScale: 1.15, propOpacity: 1, prop2: "fireball", prop2Opacity: 0, fx: "sparkles", fxY: -6, fxIntensity: 0.95, fx2: "steam", fx2Y: -2, fx2Intensity: 1 },
        { t: 0.78, yaw: 0.10, x: 0.4, y: -1.0, lean: 4, headTilt: 7, expr: "bliss", armL: -8, elbowL: 86, armR: -8, elbowR: 86, prop: "sweetPotato", propZ: "front", propX: 0, propY: 1, propRot: 6, propScale: 1.12, propOpacity: 1, fx: "sparkles", fxY: -6, fxIntensity: 0.85, fx2: "steam", fx2Y: -4, fx2Intensity: 0.9 },
        { t: 0.90, yaw: 0, x: 0, y: 0, lean: 0, headTilt: 0, expr: "happy", armL: 12, elbowL: 42, armR: 12, elbowR: 42, prop: "sweetPotato", propZ: "front", propX: 0, propY: 4, propOpacity: 0.35, fx: "sparkles", fxIntensity: 0.2, fx2: "steam", fx2Intensity: 0.25 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 14, elbowL: 28, armR: 18, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),
    ],
  });
}

export const ROLE_FACTORIES_4 = {
  athlete: createAthlete,
  pilot: createPilot,
  mechanic: createMechanic,
  baker: createBaker,
  ninja: createNinja,
};

export const ROLE_IDS_4 = Object.freeze(["athlete", "pilot", "mechanic", "baker", "ninja"]);
