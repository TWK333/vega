// Role Shard 3 (teacher, gardener, photographer, courier, wizard) — Smooth Vector Chibi Engine (Round 2)
// 5 distinct sculpted chibi character specs × 5 bespoke fluid C1-spline whimsical stories (25 clips).
// Zero 64×64 grid allocation · Zero dead freezes · Volumetric Live2D 2.5D yaw/back turns.

import { fluidClip, makeChibiRole } from "./pixel-rig.js";

// ============================================================================
// 11. 教师 (女) — 头顶巨灯泡 / 书页变纸鹤 / 暴风贴红花 / 粉笔神射手 / 推镜发圣光
// ============================================================================
function createTeacher() {
  return makeChibiRole({
    id: "teacher",
    name: "教师",
    gender: "female",
    spec: {
      skin: "warm",
      hairStyle: "bun",
      hairColor: "#543425",
      eyeStyle: "goldglasses",
      coat: "vest",
      legs: "skirt",
      boots: "shoes",
    },
    idlePose: {
      headTilt: -2,
      armL: 22,
      elbowL: 34,
      armR: 18,
      elbowR: 26,
      blush: 0.45,
    },
    animations: [
      // 1. 头顶巨灯泡: rear-view chalkboard writing → smooth turnaround → giant glowing lightbulb blooms overhead → warm proud wink
      fluidClip("lecture", "头顶巨灯泡", [
        { t: 0.00, yaw: 0.05, back: 0, expr: "calm", armL: 22, elbowL: 32, armR: 26, elbowR: 34, prop: "pointer", propX: 11, propY: 3, propRot: 15, propOpacity: 0 },
        { t: 0.09, yaw: 0.78, back: 0.35, lean: 4, headTilt: -4, expr: "calm", armL: 32, elbowL: 36, armR: 118, elbowR: 34, prop: "pointer", propX: 13, propY: -8, propRot: -12, propOpacity: 1 },
        { t: 0.19, yaw: 0.25, back: 1, x: -1.5, lean: -3, headTilt: -6, expr: "calm", armL: 26, elbowL: 30, armR: 136, elbowR: 24, prop: "pointer", propX: 10, propY: -12, propRot: -22, propOpacity: 1, fx: "sparkles", fxIntensity: 0.35, fxX: 8, fxY: -10 },
        { t: 0.29, yaw: -0.35, back: 1, x: 1.5, lean: 4, headTilt: 5, expr: "calm", armL: 28, elbowL: 32, armR: 122, elbowR: 36, prop: "pointer", propX: 14, propY: -9, propRot: 8, propOpacity: 1, fx: "sparkles", fxIntensity: 0.45, fxX: 12, fxY: -8 },
        { t: 0.40, yaw: -0.78, back: 0.3, x: 0.5, y: -1, lean: -4, headTilt: -5, expr: "happy", pupilY: -0.4, armL: 38, elbowL: 32, armR: 130, elbowR: 28, prop: "pointer", propX: 11, propY: -10, propRot: -14, propOpacity: 1, fx: "lightbulb", fxIntensity: 0.45, fxY: -4 },
        { t: 0.52, yaw: -0.10, back: 0, x: 0, y: -4.5, lean: -5, squashX: 0.94, squashY: 1.07, headTilt: -8, expr: "starry", mouthOpen: 0.45, pupilY: -0.75, armL: 78, elbowL: 26, armR: 150, elbowR: 18, legL: 16, kneeL: 22, legR: -14, kneeR: 16, prop: "pointer", propX: 12, propY: -14, propRot: -26, propOpacity: 1, fx: "lightbulb", fxIntensity: 1, fxY: -5, fx2: "sparkles", fx2Intensity: 1, fx2Y: -4 },
        { t: 0.65, yaw: 0.16, back: 0, x: 0.8, y: -1.8, lean: 4, squashX: 1.02, squashY: 0.98, headTilt: 6, expr: "bliss", pupilY: -0.5, armL: 62, elbowL: 34, armR: 138, elbowR: 26, legL: 4, kneeL: 6, legR: -6, kneeR: 6, prop: "pointer", propX: 13, propY: -11, propRot: -8, propOpacity: 1, fx: "lightbulb", fxIntensity: 0.92, fxY: -6, fx2: "sparkles", fx2Intensity: 0.85 },
        { t: 0.78, yaw: -0.14, back: 0, x: -0.5, y: -0.5, lean: -2, headTilt: -5, expr: "wink", blush: 0.7, armL: 28, elbowL: 36, armR: 102, elbowR: 54, prop: "pointer", propX: 12, propY: -5, propRot: 12, propOpacity: 0.9, fx: "lightbulb", fxIntensity: 0.55, fxY: -7, fx2: "sparkles", fx2Intensity: 0.4 },
        { t: 0.90, yaw: 0.05, back: 0, x: 0, y: 0.4, lean: 1, headTilt: 2, expr: "happy", armL: 22, elbowL: 34, armR: 48, elbowR: 36, prop: "pointer", propX: 11, propY: 2, propRot: 18, propOpacity: 0.35, fx: "lightbulb", fxIntensity: 0.15, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: -2, expr: "calm", armL: 22, elbowL: 34, armR: 18, elbowR: 26, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "pointer", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 2. 书页变纸鹤: reads open textbook in 3/4 → flips page launching soaring origami crane in figure-8 → starry delight
      fluidClip("books", "书页变纸鹤", [
        { t: 0.00, yaw: 0.06, back: 0, expr: "calm", armL: 26, elbowL: 38, armR: 26, elbowR: 38, prop: "book", propX: 8, propY: 5, propOpacity: 0 },
        { t: 0.07, yaw: 0.34, back: 0, x: -0.6, y: 0.2, lean: 4, headTilt: 4, expr: "calm", armL: 38, elbowL: 48, armR: 42, elbowR: 46, prop: "book", propX: 10, propY: 5, propRot: 4, propOpacity: 0.85 },
        { t: 0.16, yaw: 0.58, back: 0, x: -1, y: 0.5, lean: 6, headTilt: 6, headNod: 1.5, pupilX: 0.55, pupilY: 0.5, expr: "calm", armL: 48, elbowL: 58, armR: 54, elbowR: 52, prop: "book", propX: 11, propY: 4, propRot: 8, propOpacity: 1 },
        { t: 0.22, yaw: 0.62, back: 0, x: -0.5, y: -0.5, lean: 3, headTilt: 2, pupilX: 0.5, pupilY: 0.2, expr: "happy", armL: 52, elbowL: 54, armR: 96, elbowR: 38, prop: "book", propX: 10, propY: 2, propRot: -4, propOpacity: 1, prop2: "paperCrane", prop2Z: "front", prop2X: 10, prop2Y: 0, prop2Rot: -24, prop2Scale: 0.55, prop2Opacity: 0.35, fx: "sparkles", fxIntensity: 0.45, fxX: 8, fxY: 2 },
        { t: 0.36, yaw: 0.28, back: 0, x: 0.8, y: -2.2, lean: -4, headTilt: -6, pupilX: 0.2, pupilY: -0.55, expr: "starry", mouthOpen: 0.35, armL: 64, elbowL: 48, armR: 124, elbowR: 26, prop: "book", propX: -6, propY: 4, propRot: -8, propOpacity: 1, prop2: "paperCrane", prop2Z: "front", prop2X: 12, prop2Y: -13, prop2Rot: -16, prop2Scale: 0.95, prop2Opacity: 1, fx: "sparkles", fxIntensity: 0.9, fx2: "petals", fx2Intensity: 0.7 },
        { t: 0.50, yaw: -0.42, back: 0, x: -1.4, y: -3.2, lean: -7, squashX: 0.96, squashY: 1.04, headTilt: -10, pupilX: -0.65, pupilY: -0.75, expr: "starry", mouthOpen: 0.4, armL: 112, elbowL: 28, armR: 84, elbowR: 40, legL: 12, kneeL: 14, legR: -10, kneeR: 10, prop: "book", propX: -10, propY: 5, propRot: -12, propOpacity: 1, prop2: "paperCrane", prop2Z: "front", prop2X: -13, prop2Y: -17, prop2Rot: 18, prop2Scale: 1.08, prop2Opacity: 1, fx: "sparkles", fxIntensity: 1, fx2: "petals", fx2Intensity: 0.95 },
        { t: 0.64, yaw: 0.22, back: 0, x: 1.2, y: -1.8, lean: 5, headTilt: 7, pupilX: 0.55, pupilY: -0.7, expr: "bliss", blush: 0.75, armL: 86, elbowL: 38, armR: 118, elbowR: 24, legL: -8, kneeL: 8, legR: 12, kneeR: 12, prop: "book", propX: -8, propY: 5, propRot: -4, propOpacity: 1, prop2: "paperCrane", prop2Z: "front", prop2X: 10, prop2Y: -19, prop2Rot: -12, prop2Scale: 1.05, prop2Opacity: 1, fx: "sparkles", fxIntensity: 0.85, fx2: "petals", fx2Intensity: 0.8 },
        { t: 0.78, yaw: -0.10, back: 0, x: 0, y: -0.6, lean: -2, headTilt: -5, pupilX: 0.2, pupilY: -0.4, expr: "wink", blush: 0.7, armL: -10, elbowL: 64, armR: -10, elbowR: 64, prop: "book", propX: 0, propY: 5, propRot: 0, propOpacity: 0.9, prop2: "paperCrane", prop2Z: "front", prop2X: 18, prop2Y: -24, prop2Rot: -22, prop2Scale: 0.85, prop2Opacity: 0.45, fx: "sparkles", fxIntensity: 0.45, fx2: "petals", fx2Intensity: 0.35 },
        { t: 0.90, yaw: 0.05, back: 0, x: 0, y: 0.3, lean: 1, headTilt: 2, expr: "happy", armL: 24, elbowL: 40, armR: 24, elbowR: 40, prop: "book", propX: 4, propY: 6, propOpacity: 0.3, prop2: "paperCrane", prop2Opacity: 0, fxIntensity: 0.15, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: -2, expr: "calm", armL: 22, elbowL: 34, armR: 18, elbowR: 26, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "book", propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 3. 暴风贴红花: inspects homework → winds up golden starStamp → rhythmic joyful triple-stamp confetti celebration → blissful clap
      fluidClip("goldstar", "暴风贴红花", [
        { t: 0.00, yaw: 0.05, back: 0, expr: "calm", armL: 24, elbowL: 34, armR: 24, elbowR: 34, prop: "starStamp", propX: 12, propY: 2, propOpacity: 0, prop2: "book", prop2Z: "front", prop2X: -10, prop2Y: 6, prop2Opacity: 0 },
        { t: 0.07, yaw: 0.36, back: 0, lean: 4, headTilt: 3, expr: "calm", armL: 36, elbowL: 44, armR: 42, elbowR: 42, prop: "starStamp", propX: 12, propY: 2, propScale: 0.78, propOpacity: 0.7, prop2: "book", prop2Z: "front", prop2X: 4, prop2Y: 7, prop2Opacity: 0.8 },
        { t: 0.15, yaw: 0.62, back: 0, lean: 7, headTilt: 6, headNod: 1.8, pupilX: 0.5, pupilY: 0.5, expr: "calm", armL: 48, elbowL: 52, armR: 58, elbowR: 48, prop: "starStamp", propX: 12, propY: 2, propScale: 0.85, propOpacity: 0.9, prop2: "book", prop2Z: "front", prop2X: 8, prop2Y: 8, prop2Opacity: 1 },
        { t: 0.24, yaw: 0.25, back: 0, y: -2, lean: -6, squashX: 0.95, squashY: 1.06, headTilt: -7, expr: "starry", pupilY: -0.35, armL: 56, elbowL: 46, armR: 152, elbowR: 24, prop: "starStamp", propX: 13, propY: -14, propRot: -25, propScale: 1.15, propOpacity: 1, prop2: "book", prop2Z: "front", prop2X: -11, prop2Y: 6, prop2Opacity: 1, fx: "sparkles", fxIntensity: 0.5 },
        { t: 0.35, yaw: -0.08, back: 0, y: 2.2, lean: 9, squashX: 1.09, squashY: 0.91, headTilt: 6, expr: "happy", mouthOpen: 0.45, armL: 64, elbowL: 40, armR: 54, elbowR: 38, legL: -10, kneeL: 18, legR: 12, kneeR: 18, prop: "starStamp", propX: 6, propY: 4, propRot: 18, propScale: 1.28, propOpacity: 1, prop2: "book", prop2Z: "front", prop2X: -11, prop2Y: 7, prop2Opacity: 0.9, fx: "stars", fxIntensity: 0.9, fx2: "confetti", fx2Intensity: 0.65 },
        { t: 0.48, yaw: -0.25, back: 0, y: -5.2, lean: -7, squashX: 0.93, squashY: 1.08, headTilt: -9, expr: "starry", mouthOpen: 0.55, armL: 136, elbowL: 24, armR: 148, elbowR: 22, legL: 22, kneeL: 26, legR: -20, kneeR: 22, prop: "starStamp", propX: 10, propY: -15, propRot: -20, propScale: 1.32, propOpacity: 1, prop2: "book", prop2Opacity: 0.3, fx: "stars", fxIntensity: 1, fxY: -5, fx2: "confetti", fx2Intensity: 1 },
        { t: 0.61, yaw: 0.22, back: 0, y: -1.2, lean: 6, squashX: 1.03, squashY: 0.97, headTilt: 7, expr: "happy", mouthOpen: 0.4, armL: 126, elbowL: 28, armR: 112, elbowR: 32, legL: -14, kneeL: 14, legR: 18, kneeR: 18, prop: "starStamp", propX: 12, propY: -8, propRot: 16, propScale: 1.2, propOpacity: 1, prop2Opacity: 0, fx: "stars", fxIntensity: 0.95, fx2: "confetti", fx2Intensity: 0.95 },
        { t: 0.74, yaw: -0.08, back: 0, y: -2.4, lean: -3, headTilt: -5, expr: "bliss", blush: 0.8, armL: -18, elbowL: 72, armR: -18, elbowR: 72, legL: 8, kneeL: 10, legR: -8, kneeR: 10, prop: "starStamp", propX: 0, propY: -16, propRot: 0, propScale: 1.05, propOpacity: 0.9, fx: "stars", fxIntensity: 0.75, fx2: "confetti", fx2Intensity: 0.75 },
        { t: 0.88, yaw: 0.05, back: 0, y: 0.4, lean: 1, headTilt: 2, expr: "happy", armL: 28, elbowL: 42, armR: 28, elbowR: 42, prop: "starStamp", propX: 8, propY: -6, propOpacity: 0.35, fx: "stars", fxIntensity: 0.25, fx2Intensity: 0.2 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: -2, expr: "calm", armL: 22, elbowL: 34, armR: 18, elbowR: 26, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "starStamp", propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 4. 粉笔神射手: back-view lecturing → hears chatter (!) → sharp turn + glasses glint → graceful chalk arc bullseye → calm smug nod
      fluidClip("chalk", "粉笔神射手", [
        { t: 0.00, yaw: 0.12, back: 0, expr: "calm", armL: 22, elbowL: 32, armR: 24, elbowR: 32, prop: "chalk", propX: 12, propY: -2, propOpacity: 0 },
        { t: 0.11, yaw: 0.78, back: 0.92, lean: 3, headTilt: -3, expr: "calm", armL: 26, elbowL: 30, armR: 126, elbowR: 28, prop: "chalk", propX: 12, propY: -10, propOpacity: 0.7 },
        { t: 0.21, yaw: 0.35, back: 1, y: -2.8, squashX: 0.95, squashY: 1.06, headTilt: -10, expr: "shock", armL: 58, elbowL: 36, armR: 86, elbowR: 42, prop: "chalk", propX: 10, propY: -4, propOpacity: 1, fx: "exclaim", fxIntensity: 1, fxX: 4, fxY: -2 },
        { t: 0.34, yaw: -0.78, back: 0, x: -2.2, y: 0.5, lean: -11, squashX: 1.04, squashY: 0.96, headTilt: -6, pupilX: 0.7, expr: "glint", armL: 62, elbowL: 44, armR: 132, elbowR: 74, legL: -18, kneeL: 16, legR: 14, kneeR: 20, prop: "chalk", propX: -8, propY: -6, propRot: -25, propOpacity: 1, fx: "glint", fxIntensity: 1, fxX: -4, fxY: 1 },
        { t: 0.45, yaw: -0.25, back: 0, x: 0.4, y: -1.4, lean: 4, headTilt: 2, pupilX: 0.85, expr: "smug", armL: 44, elbowL: 34, armR: 96, elbowR: 24, legL: -8, kneeL: 10, legR: 16, kneeR: 12, prop: "chalk", propX: 6, propY: -11, propRot: 45, propOpacity: 1, fx: "glint", fxIntensity: 0.55 },
        { t: 0.56, yaw: 0.65, back: 0, x: 3.2, y: -0.6, lean: 14, squashX: 0.96, squashY: 1.04, headTilt: 5, pupilX: 0.9, expr: "smug", armL: 28, elbowL: 24, armR: 82, elbowR: 12, legL: -20, kneeL: 12, legR: 24, kneeR: 18, prop: "chalk", propX: 21, propY: -5, propRot: 175, propOpacity: 0.95, fx: "stars", fxIntensity: 1, fxX: 15, fxY: -4 },
        { t: 0.68, yaw: 0.42, back: 0, x: 1.4, y: 0.2, lean: 4, headTilt: -4, pupilX: 0.55, expr: "smug", armL: 30, elbowL: 34, armR: 62, elbowR: 32, legL: -6, kneeL: 6, legR: 8, kneeR: 6, prop: "chalk", propX: 22, propY: -4, propOpacity: 0, fx: "stars", fxIntensity: 0.8, fxX: 14, fxY: -5, fx2: "sparkles", fx2Intensity: 0.7 },
        { t: 0.82, yaw: -0.10, back: 0, x: 0, y: -0.4, lean: -2, headTilt: -5, expr: "wink", blush: 0.65, armL: -14, elbowL: 66, armR: -14, elbowR: 66, fx: "sparkles", fxIntensity: 0.55, fx2Intensity: 0.25 },
        { t: 0.92, yaw: 0.04, back: 0, x: 0, y: 0.2, lean: 1, headTilt: 1, expr: "happy", armL: 22, elbowL: 34, armR: 22, elbowR: 32, fxIntensity: 0.15, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: -2, expr: "calm", armL: 22, elbowL: 34, armR: 18, elbowR: 26, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "chalk", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 5. 推镜发圣光: calmly tilts chin down → slowly pushes gold glasses → blinding anime glint + golden halo intimidation → melts into warm wink & hearts
      fluidClip("glasses", "推镜发圣光", [
        { t: 0.00, yaw: 0.04, back: 0, expr: "calm", armL: 22, elbowL: 34, armR: 20, elbowR: 28, prop: "book", propX: -11, propY: 5, propOpacity: 0 },
        { t: 0.07, yaw: 0.22, back: 0, lean: 2, headTilt: 3, headNod: 1.0, expr: "calm", armL: 32, elbowL: 44, armR: 38, elbowR: 46, prop: "book", propX: -11, propY: 5, propOpacity: 0.8 },
        { t: 0.15, yaw: 0.34, back: 0, lean: 3, headTilt: 5, headNod: 2.0, pupilY: 0.35, expr: "deadpan", armL: 38, elbowL: 54, armR: 58, elbowR: 62, prop: "book", propX: -10, propY: 5, propOpacity: 1 },
        { t: 0.25, yaw: 0.16, back: 0, lean: -2, headTilt: -3, headNod: 0.5, expr: "deadpan", armL: 34, elbowL: 52, armR: 124, elbowR: 94, prop: "book", propX: -11, propY: 5, propOpacity: 1, fx: "glint", fxIntensity: 0.45 },
        { t: 0.38, yaw: -0.10, back: 0, y: -2.4, lean: -6, squashX: 0.96, squashY: 1.04, headTilt: -8, expr: "glint", armL: 42, elbowL: 44, armR: 132, elbowR: 96, prop: "book", propX: -12, propY: 5, propOpacity: 0.9, fx: "glint", fxIntensity: 1, fx2: "halo", fx2Intensity: 1, fx2Y: -2 },
        { t: 0.53, yaw: 0.18, back: 0, y: -3.2, lean: -3, headTilt: -5, expr: "glint", armL: 52, elbowL: 38, armR: 126, elbowR: 90, prop: "book", propX: -12, propY: 4, propOpacity: 0.85, fx: "glint", fxIntensity: 1, fx2: "halo", fx2Intensity: 1, fx2Y: -3 },
        { t: 0.66, yaw: -0.14, back: 0, y: -1.4, lean: 3, headTilt: 4, expr: "smug", armL: 34, elbowL: 44, armR: 84, elbowR: 52, prop: "book", propX: -11, propY: 5, propOpacity: 0.8, fx: "glint", fxIntensity: 0.45, fx2: "halo", fx2Intensity: 0.55 },
        { t: 0.79, yaw: 0.14, back: 0, y: -0.8, lean: 5, headTilt: 10, expr: "wink", blush: 0.85, armL: 32, elbowL: 44, armR: 112, elbowR: 40, prop: "book", propX: -11, propY: 5, propOpacity: 0.65, fx: "hearts", fxIntensity: 0.95, fx2: "sparkles", fx2Intensity: 0.75 },
        { t: 0.90, yaw: -0.04, back: 0, y: 0.2, lean: -1, headTilt: -3, expr: "happy", blush: 0.65, armL: 24, elbowL: 38, armR: 48, elbowR: 34, prop: "book", propOpacity: 0.25, fx: "hearts", fxIntensity: 0.3, fx2Intensity: 0.2 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: -2, headNod: 0, expr: "calm", armL: 22, elbowL: 34, armR: 18, elbowR: 26, prop: "book", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),
    ],
  });
}

// ============================================================================
// 12. 园丁 (男) — 浇水长巨花 / 修剪变小鸭 / 蝴蝶偷草帽 / 拔出巨萝卜 / 洒水造彩虹
// ============================================================================
function createGardener() {
  return makeChibiRole({
    id: "gardener",
    name: "园丁",
    gender: "male",
    spec: {
      skin: "tan",
      hairStyle: "fluffy",
      hairColor: "#5e3d24",
      coat: "overalls",
      hatKind: "straw",
      beardKind: "beard",
      legs: "pants",
      boots: "boots",
    },
    idlePose: {
      armL: 16,
      elbowL: 18,
      armR: 20,
      elbowR: 24,
      blush: 0.5,
    },
    animations: [
      // 1. 浇水长巨花: crouches watering tiny sprout → towering grinning sunflower rockets up → joyful applause
      fluidClip("bloom", "浇水长巨花", [
        { t: 0.00, yaw: 0.08, back: 0, expr: "calm", armL: 18, elbowL: 20, armR: 26, elbowR: 28, prop: "wateringCan", propX: 11, propY: 6, propOpacity: 0, prop2: "flower", prop2Z: "front", prop2X: 15, prop2Y: 12, prop2Scale: 0.35, prop2Opacity: 0 },
        { t: 0.07, yaw: 0.42, back: 0, x: -1.2, y: 1.8, lean: 6, headTilt: 4, expr: "happy", armL: 22, elbowL: 28, armR: 52, elbowR: 32, legL: -6, kneeL: 24, legR: 8, kneeR: 22, prop: "wateringCan", propX: 9, propY: 5, propRot: 12, propOpacity: 0.85, prop2: "flower", prop2Z: "front", prop2X: 15, prop2Y: 12, prop2Scale: 0.38, prop2Opacity: 0.85 },
        { t: 0.15, yaw: 0.65, back: 0, x: -2.2, y: 3.4, lean: 11, squashX: 1.05, squashY: 0.94, headTilt: 7, pupilX: 0.65, pupilY: 0.55, expr: "happy", armL: 26, elbowL: 34, armR: 72, elbowR: 34, legL: -12, kneeL: 44, legR: 14, kneeR: 42, prop: "wateringCan", propX: 7, propY: 3, propRot: 26, propOpacity: 1, prop2: "flower", prop2Z: "front", prop2X: 15, prop2Y: 11, prop2Scale: 0.42, prop2Opacity: 1 },
        { t: 0.25, yaw: 0.68, back: 0, x: -2.0, y: 2.2, lean: 8, headTilt: 5, pupilX: 0.7, pupilY: 0.35, expr: "happy", armL: 28, elbowL: 32, armR: 84, elbowR: 32, legL: -10, kneeL: 32, legR: 12, kneeR: 32, prop: "wateringCan", propX: 7, propY: 1, propRot: 32, propOpacity: 1, prop2: "flower", prop2Z: "front", prop2X: 15, prop2Y: 8, prop2Scale: 0.62, prop2Opacity: 1, fx: "bubbles", fxIntensity: 0.9, fxX: 12, fxY: 8 },
        { t: 0.38, yaw: 0.45, back: 0, x: -3.4, y: -3.2, lean: -11, squashX: 0.93, squashY: 1.07, headTilt: -10, hatLift: -4.2, hatTilt: -14, pupilX: 0.75, pupilY: -0.45, expr: "shock", mouthOpen: 0.7, armL: 112, elbowL: 24, armR: 108, elbowR: 28, legL: -18, kneeL: 18, legR: 14, kneeR: 16, prop: "wateringCan", propX: -12, propY: 6, propRot: -18, propOpacity: 0.85, prop2: "sunflower", prop2Z: "front", prop2X: 14, prop2Y: -4, prop2Scale: 1.15, prop2Opacity: 1, fx: "sparkles", fxIntensity: 0.85, fxX: 10, fxY: -4 },
        { t: 0.53, yaw: -0.18, back: 0, x: -3.2, y: -4.8, lean: -6, squashX: 0.95, squashY: 1.05, headTilt: -8, hatLift: -2, hatTilt: -8, pupilX: 0.65, pupilY: -0.65, expr: "starry", mouthOpen: 0.5, armL: 138, elbowL: 24, armR: 144, elbowR: 22, legL: 16, kneeL: 20, legR: -16, kneeR: 18, prop: "wateringCan", propOpacity: 0, prop2: "sunflower", prop2Z: "front", prop2X: 13, prop2Y: -7, prop2Rot: -6, prop2Scale: 1.42, prop2Opacity: 1, fx: "petals", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 1 },
        { t: 0.67, yaw: 0.14, back: 0, x: -2.4, y: -1.2, lean: 4, headTilt: 6, hatLift: 0, hatTilt: 5, pupilX: 0.5, pupilY: -0.35, expr: "bliss", blush: 0.8, armL: -16, elbowL: 68, armR: -16, elbowR: 68, legL: 6, kneeL: 8, legR: -6, kneeR: 8, prop2: "sunflower", prop2Z: "front", prop2X: 13, prop2Y: -5, prop2Rot: 7, prop2Scale: 1.38, prop2Opacity: 1, fx: "petals", fxIntensity: 0.85, fx2: "sparkles", fx2Intensity: 0.8 },
        { t: 0.80, yaw: -0.06, back: 0, x: -1.2, y: -0.4, lean: -2, headTilt: -4, expr: "happy", armL: 48, elbowL: 44, armR: 64, elbowR: 42, prop2: "sunflower", prop2Z: "front", prop2X: 14, prop2Y: -3, prop2Rot: 2, prop2Scale: 1.2, prop2Opacity: 0.75, fx: "petals", fxIntensity: 0.4, fx2Intensity: 0.35 },
        { t: 0.91, yaw: 0.04, back: 0, x: 0, y: 0.3, lean: 1, headTilt: 1, expr: "happy", armL: 22, elbowL: 24, armR: 28, elbowR: 26, prop2: "sunflower", prop2X: 15, prop2Y: 2, prop2Scale: 0.9, prop2Opacity: 0.25, fxIntensity: 0.12, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, hatTilt: 0, expr: "calm", armL: 16, elbowL: 18, armR: 20, elbowR: 24, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "wateringCan", propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 2. 修剪变小鸭: snips leafy hedge rhythmically → leaves drift down revealing cute duck-shaped topiary → proud hat-tip wink
      fluidClip("prune", "修剪变小鸭", [
        { t: 0.00, yaw: 0.08, back: 0, expr: "calm", armL: 18, elbowL: 22, armR: 24, elbowR: 26, prop: "duckBush", propX: 13, propY: 4, propScale: 0.7, propOpacity: 0 },
        { t: 0.07, yaw: 0.38, back: 0, x: -1.2, lean: 4, headTilt: 3, expr: "calm", armL: 40, elbowL: 40, armR: 54, elbowR: 38, prop: "duckBush", propX: 12, propY: 4, propScale: 0.76, propOpacity: 0.85 },
        { t: 0.15, yaw: 0.62, back: 0, x: -2.2, lean: 7, headTilt: 5, pupilX: 0.6, expr: "smug", armL: 58, elbowL: 54, armR: 78, elbowR: 48, prop: "duckBush", propX: 12, propY: 4, propScale: 0.82, propOpacity: 1, fx: "leaves", fxIntensity: 0.45, fxX: 10, fxY: 2 },
        { t: 0.25, yaw: 0.45, back: 0, x: -1.8, y: -1.2, lean: -4, headTilt: -5, hatTilt: -6, pupilX: 0.55, expr: "happy", armL: 84, elbowL: 44, armR: 112, elbowR: 38, prop: "duckBush", propX: 12, propY: 2, propRot: -6, propScale: 0.94, propOpacity: 1, fx: "leaves", fxIntensity: 0.95, fxX: 8, fxY: -2 },
        { t: 0.38, yaw: 0.65, back: 0, x: -2.4, y: 0.8, lean: 9, headTilt: 6, hatTilt: 8, pupilX: 0.65, expr: "smug", armL: 66, elbowL: 56, armR: 88, elbowR: 62, prop: "duckBush", propX: 12, propY: 1, propRot: 7, propScale: 1.06, propOpacity: 1, fx: "leaves", fxIntensity: 1, fxX: 10, fxY: 0 },
        { t: 0.52, yaw: -0.22, back: 0, x: -2.8, y: -3.2, lean: -7, squashX: 0.95, squashY: 1.05, headTilt: -8, hatLift: -2, pupilX: 0.55, expr: "starry", mouthOpen: 0.35, armL: 116, elbowL: 28, armR: 132, elbowR: 26, legL: 14, kneeL: 16, legR: -12, kneeR: 14, prop: "duckBush", propX: 11, propY: -1, propRot: -5, propScale: 1.24, propOpacity: 1, fx: "sparkles", fxIntensity: 1, fx2: "leaves", fx2Intensity: 0.5 },
        { t: 0.66, yaw: 0.14, back: 0, x: -2.0, y: -0.8, lean: 3, headTilt: 5, hatLift: 0, hatTilt: -8, pupilX: 0.4, expr: "wink", blush: 0.7, armL: 34, elbowL: 34, armR: 132, elbowR: 78, prop: "duckBush", propX: 12, propY: 0, propRot: 5, propScale: 1.22, propOpacity: 1, fx: "sparkles", fxIntensity: 0.9, fx2: "hearts", fx2Intensity: 0.6 },
        { t: 0.80, yaw: -0.06, back: 0, x: -0.8, y: 0.2, lean: -2, headTilt: -3, hatTilt: -4, expr: "happy", armL: 24, elbowL: 26, armR: 72, elbowR: 48, prop: "duckBush", propX: 13, propY: 2, propRot: 0, propScale: 1.1, propOpacity: 0.7, fx: "sparkles", fxIntensity: 0.4, fx2Intensity: 0.25 },
        { t: 0.91, yaw: 0.04, back: 0, x: 0, y: 0.2, lean: 1, headTilt: 1, expr: "happy", armL: 18, elbowL: 20, armR: 32, elbowR: 28, prop: "duckBush", propOpacity: 0.25, fxIntensity: 0.1, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, hatTilt: 0, expr: "calm", armL: 16, elbowL: 18, armR: 20, elbowR: 24, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "duckBush", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 3. 蝴蝶偷草帽: butterflies flutter around straw hat → lift hat high off his head (hatLift -7.8!) → comical chase → gently set it back down!
      fluidClip("butterfly", "蝴蝶偷草帽", [
        { t: 0.00, yaw: -0.08, back: 0, expr: "calm", armL: 18, elbowL: 20, armR: 24, elbowR: 24, prop: "flower", propX: 12, propY: 4, propOpacity: 0 },
        { t: 0.07, yaw: 0.14, back: 0, lean: 2, headTilt: 3, pupilY: -0.3, expr: "happy", armL: 22, elbowL: 24, armR: 44, elbowR: 30, prop: "flower", propX: 12, propY: 3, propOpacity: 0.85, fx: "petals", fxIntensity: 0.45, fxY: -8 },
        { t: 0.15, yaw: 0.28, back: 0, lean: 4, headTilt: 5, pupilX: 0.4, pupilY: -0.5, expr: "happy", armL: 26, elbowL: 26, armR: 62, elbowR: 34, prop: "flower", propX: 12, propY: 2, propOpacity: 1, fx: "petals", fxIntensity: 0.8, fxY: -8 },
        { t: 0.25, yaw: -0.20, back: 0, y: -1.5, lean: -4, headTilt: -6, hatLift: -3.2, hatTilt: -10, pupilX: -0.2, pupilY: -0.85, expr: "shock", mouthOpen: 0.55, armL: 92, elbowL: 34, armR: 96, elbowR: 34, prop: "flower", propX: 13, propY: 6, propOpacity: 0.7, fx: "petals", fxIntensity: 1, fxY: -10 },
        { t: 0.39, yaw: -0.42, back: 0, x: -2.2, y: -5.4, lean: -9, squashX: 0.94, squashY: 1.07, headTilt: -11, hatLift: -7.8, hatTilt: -18, pupilX: -0.5, pupilY: -0.95, expr: "shock", mouthOpen: 0.85, armL: 152, elbowL: 18, armR: 146, elbowR: 22, legL: 20, kneeL: 26, legR: -18, kneeR: 22, prop: "flower", propOpacity: 0, fx: "petals", fxIntensity: 1, fxY: -12, fx2: "sweat", fx2Intensity: 1 },
        { t: 0.54, yaw: 0.42, back: 0, x: 2.2, y: -3.2, lean: 9, squashX: 0.97, squashY: 1.03, headTilt: 10, hatLift: -7.2, hatTilt: 16, pupilX: 0.5, pupilY: -0.9, expr: "sweat", mouthOpen: 0.5, armL: 142, elbowL: 26, armR: 154, elbowR: 18, legL: -18, kneeL: 20, legR: 20, kneeR: 24, fx: "petals", fxIntensity: 1, fxY: -11, fx2: "sweat", fx2Intensity: 0.85 },
        { t: 0.68, yaw: -0.10, back: 0, x: 0, y: -1.4, lean: -3, headTilt: -4, hatLift: -3.0, hatTilt: -7, pupilY: -0.65, expr: "happy", armL: 124, elbowL: 38, armR: 126, elbowR: 38, legL: 6, kneeL: 10, legR: -6, kneeR: 10, fx: "petals", fxIntensity: 0.9, fxY: -8, fx2: "sparkles", fx2Intensity: 0.7 },
        { t: 0.81, yaw: 0.12, back: 0, x: 0.4, y: 0.8, lean: 2, squashX: 1.04, squashY: 0.96, headTilt: 5, hatLift: 0, hatTilt: 4, expr: "bliss", blush: 0.8, armL: 118, elbowL: 78, armR: 118, elbowR: 78, fx: "hearts", fxIntensity: 0.95, fx2: "petals", fx2Intensity: 0.45 },
        { t: 0.91, yaw: -0.04, back: 0, x: 0, y: 0, lean: 0, headTilt: -2, hatLift: 0, hatTilt: 0, expr: "happy", armL: 42, elbowL: 34, armR: 54, elbowR: 34, fx: "hearts", fxIntensity: 0.3, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, hatTilt: 0, expr: "calm", armL: 16, elbowL: 18, armR: 20, elbowR: 24, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "flower", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 4. 拔出巨萝卜: crouches gripping carrot → intense leaning tug-of-war → POP! launches up clutching giant glowing carrot → joyful hug
      fluidClip("carrot", "拔出巨萝卜", [
        { t: 0.00, yaw: 0.10, back: 0, expr: "calm", armL: 20, elbowL: 24, armR: 24, elbowR: 24, prop: "carrot", propX: 14, propY: 14, propScale: 0.55, propOpacity: 0 },
        { t: 0.07, yaw: 0.48, back: 0, x: -1.2, y: 2.0, lean: 8, headTilt: 5, pupilX: 0.5, pupilY: 0.4, expr: "happy", armL: 34, elbowL: 30, armR: 38, elbowR: 30, legL: -8, kneeL: 26, legR: 10, kneeR: 24, prop: "carrot", propX: 13, propY: 13, propScale: 0.58, propOpacity: 0.85 },
        { t: 0.15, yaw: 0.72, back: 0, x: -2.0, y: 3.8, lean: 14, squashX: 1.06, squashY: 0.93, headTilt: 8, pupilX: 0.7, pupilY: 0.6, expr: "smug", armL: 42, elbowL: 36, armR: 48, elbowR: 32, legL: -14, kneeL: 48, legR: 16, kneeR: 46, prop: "carrot", propX: 13, propY: 13, propRot: -12, propScale: 0.62, propOpacity: 1 },
        { t: 0.24, yaw: 0.68, back: 0, x: -3.6, y: 2.6, lean: -14, squashX: 1.07, squashY: 0.92, headTilt: -10, hatTilt: -12, pupilX: 0.65, pupilY: 0.35, expr: "sweat", armL: 58, elbowL: 28, armR: 62, elbowR: 24, legL: -22, kneeL: 38, legR: 24, kneeR: 30, prop: "carrot", propX: 11, propY: 10, propRot: -18, propScale: 0.75, propOpacity: 1, fx: "sweat", fxIntensity: 0.85 },
        { t: 0.37, yaw: 0.62, back: 0, x: -5.2, y: 2.2, lean: -22, squashX: 1.09, squashY: 0.91, headTilt: -15, hatTilt: -18, pupilX: 0.6, expr: "angry", mouthOpen: 0.65, armL: 68, elbowL: 22, armR: 72, elbowR: 18, legL: -28, kneeL: 42, legR: 28, kneeR: 28, prop: "carrot", propX: 10, propY: 6, propRot: -24, propScale: 0.95, propOpacity: 1, fx: "sweat", fxIntensity: 1, fx2: "leaves", fx2Intensity: 0.65 },
        { t: 0.49, yaw: 0.10, back: 0, x: -1.8, y: -7.2, lean: -14, squashX: 0.92, squashY: 1.09, headTilt: -12, hatLift: -5.5, hatTilt: -16, expr: "shock", mouthOpen: 0.85, armL: 146, elbowL: 22, armR: 148, elbowR: 20, legL: 26, kneeL: 32, legR: -24, kneeR: 26, prop: "carrot", propX: 2, propY: -10, propRot: -16, propScale: 1.48, propOpacity: 1, fx: "stars", fxIntensity: 1, fx2: "leaves", fx2Intensity: 1 },
        { t: 0.63, yaw: -0.22, back: 0, x: 0.6, y: -2.4, lean: 7, squashX: 0.98, squashY: 1.02, headTilt: 7, hatLift: -1, hatTilt: 8, expr: "starry", mouthOpen: 0.5, armL: 132, elbowL: 28, armR: 136, elbowR: 26, legL: -10, kneeL: 12, legR: 12, kneeR: 14, prop: "carrot", propX: 6, propY: -8, propRot: 14, propScale: 1.44, propOpacity: 1, fx: "stars", fxIntensity: 0.9, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.77, yaw: 0.10, back: 0, x: 0, y: 0.6, lean: -2, squashX: 1.03, squashY: 0.97, headTilt: -6, hatLift: 0, hatTilt: -4, expr: "heart", blush: 0.88, armL: -20, elbowL: 74, armR: -20, elbowR: 74, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "carrot", propX: 0, propY: 2, propRot: 8, propScale: 1.26, propOpacity: 1, fx: "hearts", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.45 },
        { t: 0.90, yaw: -0.04, back: 0, x: 0, y: 0.2, lean: 1, headTilt: 2, expr: "happy", armL: 24, elbowL: 36, armR: 26, elbowR: 36, prop: "carrot", propX: 4, propY: 5, propRot: 0, propScale: 0.95, propOpacity: 0.3, fx: "hearts", fxIntensity: 0.3, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, hatTilt: 0, expr: "calm", armL: 16, elbowL: 18, armR: 20, elbowR: 24, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "carrot", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8800 }),

      // 5. 洒水造彩虹: sweeps watering can in wide arc spraying sparkling mist → pastel rainbow blooms overhead → blissful smile
      fluidClip("rainbow", "洒水造彩虹", [
        { t: 0.00, yaw: 0.08, back: 0, expr: "calm", armL: 18, elbowL: 20, armR: 26, elbowR: 28, prop: "wateringCan", propX: 12, propY: 4, propOpacity: 0 },
        { t: 0.07, yaw: 0.42, back: 0, x: -0.9, lean: 5, headTilt: 3, expr: "happy", armL: 22, elbowL: 24, armR: 58, elbowR: 30, prop: "wateringCan", propX: 12, propY: 1, propRot: 12, propOpacity: 0.85, fx: "bubbles", fxIntensity: 0.35, fxX: 12, fxY: 4 },
        { t: 0.16, yaw: 0.65, back: 0, x: -1.5, lean: 8, headTilt: 5, pupilX: 0.6, expr: "happy", armL: 26, elbowL: 28, armR: 86, elbowR: 32, prop: "wateringCan", propX: 12, propY: -2, propRot: 24, propOpacity: 1, fx: "bubbles", fxIntensity: 0.75, fxX: 12, fxY: 2 },
        { t: 0.28, yaw: 0.25, back: 0, x: 0, y: -1.8, lean: 2, headTilt: -5, pupilX: 0.2, pupilY: -0.55, expr: "happy", armL: 48, elbowL: 34, armR: 124, elbowR: 26, prop: "wateringCan", propX: 8, propY: -10, propRot: 14, propOpacity: 1, fx: "bubbles", fxIntensity: 0.85, fxX: 4, fxY: -6, fx2: "rainbow", fx2Intensity: 0.45 },
        { t: 0.41, yaw: -0.42, back: 0, x: 1.5, y: -2.8, lean: -7, headTilt: -8, pupilX: -0.4, pupilY: -0.7, expr: "starry", armL: 78, elbowL: 32, armR: 138, elbowR: 24, prop: "wateringCan", propX: -10, propY: -9, propRot: -20, propOpacity: 0.95, fx: "rainbow", fxIntensity: 1, fxY: -3, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.54, yaw: 0.14, back: 0, x: 0, y: -3.5, lean: 4, squashX: 0.96, squashY: 1.04, headTilt: 7, hatLift: -1.5, pupilY: -0.65, expr: "bliss", blush: 0.8, armL: 126, elbowL: 26, armR: 128, elbowR: 26, legL: 12, kneeL: 14, legR: -10, kneeR: 12, prop: "wateringCan", propX: 12, propY: 2, propRot: 8, propOpacity: 0.85, fx: "rainbow", fxIntensity: 1, fxY: -4, fx2: "sparkles", fx2Intensity: 1 },
        { t: 0.66, yaw: -0.18, back: 0, x: -0.8, y: -2.0, lean: -4, headTilt: -6, hatLift: -0.5, pupilY: -0.55, expr: "starry", blush: 0.75, armL: 112, elbowL: 30, armR: 118, elbowR: 28, legL: -6, kneeL: 8, legR: 8, kneeR: 8, prop: "wateringCan", propX: 12, propY: 3, propRot: 4, propOpacity: 0.85, fx: "rainbow", fxIntensity: 0.95, fxY: -4, fx2: "sparkles", fx2Intensity: 0.85 },
        { t: 0.74, yaw: -0.14, back: 0, x: -0.6, y: -0.8, lean: -3, headTilt: -5, hatLift: 0, pupilY: -0.45, expr: "happy", armL: 84, elbowL: 36, armR: 92, elbowR: 34, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "wateringCan", propX: 12, propY: 4, propRot: 0, propOpacity: 0.8, fx: "rainbow", fxIntensity: 0.8, fxY: -4, fx2: "sparkles", fx2Intensity: 0.6 },
        { t: 0.88, yaw: 0.05, back: 0, x: 0, y: 0.2, lean: 1, headTilt: 2, expr: "happy", armL: 24, elbowL: 24, armR: 36, elbowR: 28, prop: "wateringCan", propX: 12, propY: 5, propOpacity: 0.3, fx: "rainbow", fxIntensity: 0.3, fx2Intensity: 0.15 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, hatTilt: 0, expr: "calm", armL: 16, elbowL: 18, armR: 20, elbowR: 24, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "wateringCan", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),
    ],
  });
}

// ============================================================================
// 13. 摄影师 (女) — 闪光变墨镜 / 蹲姿找机位 / 看片冒星星 / 连拍飘胶卷 / 比耶自拍光
// ============================================================================
function createPhotographer() {
  return makeChibiRole({
    id: "photographer",
    name: "摄影师",
    gender: "female",
    spec: {
      skin: "peach",
      hairStyle: "bob",
      hairColor: "#25263d",
      coat: "jacket",
      hatKind: "beret",
      legs: "pants",
      boots: "sneakers",
    },
    idlePose: {
      yaw: 0.06,
      headTilt: 3,
      armL: 26,
      elbowL: 44,
      armR: 26,
      elbowR: 44,
      blush: 0.5,
    },
    animations: [
      // 1. 闪光变墨镜: frames shot → dazzling star-flash blinds screen → reveals her wearing cool shades (`headStyle: "shades"`) → playful wink
      fluidClip("flash", "闪光变墨镜", [
        { t: 0.00, yaw: 0.08, back: 0, expr: "calm", armL: 28, elbowL: 44, armR: 28, elbowR: 44, prop: "camera", propX: 0, propY: 4, propOpacity: 0 },
        { t: 0.12, yaw: 0.58, back: 0, lean: 5, headTilt: 6, pupilX: 0.55, expr: "smug", armL: 78, elbowL: 66, armR: 84, elbowR: 62, prop: "camera", propX: 8, propY: -5, propRot: -4, propOpacity: 1 },
        { t: 0.25, yaw: 0.08, back: 0, y: -0.8, lean: -2, headTilt: -3, expr: "wink", armL: 88, elbowL: 72, armR: 88, elbowR: 72, prop: "camera", propX: 1, propY: -7, propRot: 0, propOpacity: 1, fx: "glint", fxIntensity: 0.45 },
        { t: 0.36, yaw: 0.00, back: 0, y: -3.2, lean: -5, squashX: 0.94, squashY: 1.07, headTilt: -6, hatLift: -2, expr: "shock", mouthOpen: 0.5, armL: 92, elbowL: 68, armR: 92, elbowR: 68, prop: "camera", propX: 0, propY: -8, propScale: 1.15, propOpacity: 1, fx: "glint", fxIntensity: 1, fx2: "stars", fx2Intensity: 1 },
        { t: 0.49, yaw: -0.35, back: 0, x: -1.4, y: 0.4, lean: -9, squashX: 1.03, squashY: 0.97, headTilt: -10, hatTilt: -8, expr: "smug", headStyle: "shades", armL: 34, elbowL: 48, armR: 82, elbowR: 42, legL: -12, kneeL: 10, legR: 12, kneeR: 14, prop: "camera", propX: -6, propY: 5, propRot: -12, propScale: 0.95, propOpacity: 1, fx: "sparkles", fxIntensity: 0.95, fx2: "glint", fx2Intensity: 0.55 },
        { t: 0.64, yaw: 0.26, back: 0, x: 1.4, y: -1.2, lean: 7, headTilt: 9, hatTilt: 8, expr: "smug", headStyle: "shades", armL: 42, elbowL: 44, armR: 128, elbowR: 54, legL: 10, kneeL: 12, legR: -10, kneeR: 10, prop: "camera", propX: -5, propY: 4, propRot: 8, propOpacity: 1, fx: "sparkles", fxIntensity: 1, fx2: "stars", fx2Intensity: 0.65 },
        { t: 0.78, yaw: -0.10, back: 0, x: 0, y: -0.4, lean: -3, headTilt: -6, hatTilt: -4, expr: "wink", headStyle: "shades", blush: 0.75, armL: 34, elbowL: 46, armR: 138, elbowR: 46, prop: "camera", propX: -2, propY: 4, propOpacity: 0.85, fx: "sparkles", fxIntensity: 0.65, fx2: "hearts", fx2Intensity: 0.65 },
        { t: 0.90, yaw: 0.05, back: 0, x: 0, y: 0.2, lean: 1, headTilt: 2, hatTilt: 0, expr: "happy", headStyle: "", armL: 28, elbowL: 44, armR: 46, elbowR: 44, prop: "camera", propX: 0, propY: 4, propOpacity: 0.3, fxIntensity: 0.2, fx2Intensity: 0 },
        { t: 1.00, yaw: 0.06, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 3, hatLift: 0, hatTilt: 0, expr: "calm", headStyle: "", armL: 26, elbowL: 44, armR: 26, elbowR: 44, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "camera", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 2. 蹲姿找机位: ultra-low artsy squat left → glides across to right 3/4 → locks green checkmark onto floating heart → shutter sparkle!
      fluidClip("focus", "蹲姿找机位", [
        { t: 0.00, yaw: 0.04, back: 0, expr: "calm", armL: 28, elbowL: 44, armR: 28, elbowR: 44, prop: "camera", propX: 0, propY: 4, propOpacity: 0 },
        { t: 0.07, yaw: -0.42, back: 0, x: -1.8, y: 2.4, lean: -6, headTilt: -5, expr: "calm", armL: 58, elbowL: 58, armR: 62, elbowR: 56, legL: -10, kneeL: 30, legR: 10, kneeR: 28, prop: "camera", propX: -5, propY: 0, propRot: -8, propOpacity: 0.85 },
        { t: 0.16, yaw: -0.78, back: 0, x: -3.2, y: 4.5, lean: -11, squashX: 1.07, squashY: 0.92, headTilt: -8, pupilX: -0.65, pupilY: -0.35, expr: "calm", armL: 82, elbowL: 68, armR: 86, elbowR: 64, legL: -18, kneeL: 58, legR: 20, kneeR: 54, prop: "camera", propX: -9, propY: -3, propRot: -14, propOpacity: 1, fx: "sparkles", fxIntensity: 0.4, fxX: -8, fxY: -4 },
        { t: 0.29, yaw: -0.62, back: 0, x: -2.2, y: 3.6, lean: -6, headTilt: -12, pupilX: -0.5, pupilY: -0.55, expr: "wink", armL: 88, elbowL: 68, armR: 88, elbowR: 68, legL: -14, kneeL: 50, legR: 16, kneeR: 48, prop: "camera", propX: -7, propY: -5, propRot: -18, propOpacity: 1, fx: "sparkles", fxIntensity: 0.65 },
        { t: 0.46, yaw: 0.78, back: 0, x: 3.2, y: 4.4, lean: 11, squashX: 1.06, squashY: 0.93, headTilt: 10, hatTilt: 8, pupilX: 0.65, pupilY: -0.35, expr: "smug", armL: 84, elbowL: 66, armR: 82, elbowR: 68, legL: -20, kneeL: 54, legR: 18, kneeR: 58, prop: "camera", propX: 9, propY: -3, propRot: 14, propOpacity: 1, fx: "sparkles", fxIntensity: 0.75, fxX: 8, fxY: -4 },
        { t: 0.61, yaw: 0.08, back: 0, x: 0, y: 1.6, lean: 2, squashX: 1.02, squashY: 0.98, headTilt: -4, pupilY: -0.5, expr: "starry", armL: 92, elbowL: 72, armR: 92, elbowR: 72, legL: -6, kneeL: 24, legR: 6, kneeR: 24, prop: "camera", propX: 0, propY: -7, propRot: 0, propScale: 1.1, propOpacity: 1, fx: "glint", fxIntensity: 1, fx2: "check", fx2Intensity: 1 },
        { t: 0.74, yaw: -0.18, back: 0, x: -0.6, y: -3.2, lean: -5, squashX: 0.95, squashY: 1.05, headTilt: -8, hatLift: -2, expr: "happy", mouthOpen: 0.4, armL: 68, elbowL: 48, armR: 138, elbowR: 38, legL: 12, kneeL: 16, legR: -10, kneeR: 12, prop: "camera", propX: -4, propY: 2, propRot: -8, propScale: 1, propOpacity: 0.95, fx: "hearts", fxIntensity: 0.95, fx2: "check", fx2Intensity: 0.6 },
        { t: 0.88, yaw: 0.08, back: 0, x: 0, y: 0.2, lean: 2, headTilt: 4, hatLift: 0, expr: "wink", armL: 34, elbowL: 44, armR: 54, elbowR: 44, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "camera", propX: 0, propY: 4, propOpacity: 0.35, fx: "hearts", fxIntensity: 0.3, fx2Intensity: 0 },
        { t: 1.00, yaw: 0.06, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 3, hatLift: 0, hatTilt: 0, expr: "calm", armL: 26, elbowL: 44, armR: 26, elbowR: 44, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "camera", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 3. 看片冒星星: inspects polaroid & camera → starry heart eyes → gently levitates hugging photo in artistic bliss
      fluidClip("review", "看片冒星星", [
        { t: 0.00, yaw: 0.06, back: 0, expr: "calm", armL: 28, elbowL: 44, armR: 28, elbowR: 44, prop: "polaroid", propX: 8, propY: 4, propOpacity: 0, prop2: "camera", prop2Z: "front", prop2X: -10, prop2Y: 6, prop2Scale: 0.82, prop2Opacity: 0 },
        { t: 0.07, yaw: 0.30, back: 0, lean: 3, headTilt: 5, headNod: 1.0, expr: "calm", armL: 38, elbowL: 50, armR: 44, elbowR: 50, prop: "polaroid", propX: 9, propY: 4, propRot: 4, propOpacity: 0.85, prop2: "camera", prop2Z: "front", prop2X: -9, prop2Y: 7, prop2Scale: 0.82, prop2Opacity: 0.75 },
        { t: 0.16, yaw: 0.48, back: 0, lean: 5, headTilt: 7, headNod: 1.8, pupilX: 0.55, pupilY: 0.55, expr: "calm", armL: 46, elbowL: 56, armR: 56, elbowR: 54, prop: "polaroid", propX: 9, propY: 3, propRot: 8, propOpacity: 1, prop2: "camera", prop2Z: "front", prop2X: -9, prop2Y: 7, prop2Scale: 0.82, prop2Opacity: 0.9 },
        { t: 0.27, yaw: 0.20, back: 0, y: -1.4, lean: -2, headTilt: -4, headNod: 0, pupilX: 0.2, pupilY: 0.1, expr: "starry", mouthOpen: 0.4, armL: 52, elbowL: 58, armR: 66, elbowR: 56, prop: "polaroid", propX: 6, propY: 0, propRot: -6, propScale: 1.12, propOpacity: 1, prop2: "camera", prop2Z: "front", prop2X: -10, prop2Y: 7, prop2Opacity: 0.75, fx: "stars", fxIntensity: 0.7 },
        { t: 0.43, yaw: -0.28, back: 0, x: -1.2, y: -6.2, lean: -7, squashX: 0.96, squashY: 1.05, headTilt: -10, hatLift: -2, expr: "heart", blush: 0.9, mouthOpen: 0.45, armL: -16, elbowL: 72, armR: -16, elbowR: 72, legL: 16, kneeL: 26, legR: -14, kneeR: 22, prop: "polaroid", propX: 0, propY: 1, propRot: -10, propScale: 1.18, propOpacity: 1, prop2: "camera", prop2Opacity: 0, fx: "hearts", fxIntensity: 1, fx2: "stars", fx2Intensity: 1 },
        { t: 0.59, yaw: 0.30, back: 0, x: 1.2, y: -5.4, lean: 7, headTilt: 10, hatTilt: 7, expr: "bliss", blush: 0.92, armL: -14, elbowL: 70, armR: -14, elbowR: 70, legL: -12, kneeL: 20, legR: 16, kneeR: 26, prop: "polaroid", propX: 1, propY: 0, propRot: 10, propScale: 1.16, propOpacity: 1, fx: "hearts", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.74, yaw: -0.10, back: 0, x: 0, y: -2.2, lean: -3, headTilt: -5, hatLift: 0, hatTilt: -3, expr: "starry", blush: 0.75, armL: 54, elbowL: 48, armR: 124, elbowR: 32, legL: 4, kneeL: 8, legR: -4, kneeR: 8, prop: "polaroid", propX: 10, propY: -8, propRot: -8, propScale: 1.08, propOpacity: 0.95, fx: "stars", fxIntensity: 0.75, fx2: "hearts", fx2Intensity: 0.65 },
        { t: 0.88, yaw: 0.08, back: 0, x: 0, y: 0.4, lean: 1, headTilt: 4, expr: "happy", armL: 30, elbowL: 46, armR: 48, elbowR: 44, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "polaroid", propX: 8, propY: 2, propOpacity: 0.3, fx: "stars", fxIntensity: 0.25, fx2Intensity: 0.15 },
        { t: 1.00, yaw: 0.06, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 3, hatLift: 0, hatTilt: 0, expr: "calm", armL: 26, elbowL: 44, armR: 26, elbowR: 44, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "polaroid", propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 4. 连拍飘胶卷: poised triple shutter click → polaroids float upward like balloons amidst confetti → joyful celebration
      fluidClip("burst", "连拍飘胶卷", [
        { t: 0.00, yaw: 0.06, back: 0, expr: "calm", armL: 28, elbowL: 44, armR: 28, elbowR: 44, prop: "camera", propX: 4, propY: 2, propOpacity: 0 },
        { t: 0.12, yaw: 0.62, back: 0, x: -1, lean: 5, headTilt: 5, pupilX: 0.6, expr: "wink", armL: 80, elbowL: 66, armR: 84, elbowR: 62, prop: "camera", propX: 9, propY: -5, propRot: -4, propOpacity: 1, fx: "glint", fxIntensity: 0.8, fxX: 10, fxY: -4 },
        { t: 0.24, yaw: 0.48, back: 0, x: -1.6, y: -1.2, lean: -3, headTilt: -4, expr: "happy", armL: 86, elbowL: 64, armR: 88, elbowR: 64, prop: "camera", propX: 8, propY: -7, propRot: 6, propOpacity: 1, prop2: "polaroid", prop2Z: "front", prop2X: 12, prop2Y: -4, prop2Rot: -16, prop2Scale: 0.72, prop2Opacity: 0.8, fx: "glint", fxIntensity: 0.9, fxX: 8, fxY: -6 },
        { t: 0.37, yaw: 0.65, back: 0, x: -0.6, y: 0.5, lean: 7, headTilt: 6, expr: "wink", armL: 82, elbowL: 68, armR: 86, elbowR: 64, prop: "camera", propX: 9, propY: -4, propRot: -6, propOpacity: 1, prop2: "polaroid", prop2Z: "front", prop2X: 4, prop2Y: -13, prop2Rot: 14, prop2Scale: 0.95, prop2Opacity: 1, fx: "glint", fxIntensity: 1, fx2: "confetti", fx2Intensity: 0.65 },
        { t: 0.52, yaw: -0.22, back: 0, x: 0.4, y: -3.6, lean: -6, squashX: 0.95, squashY: 1.05, headTilt: -8, pupilY: -0.6, expr: "starry", mouthOpen: 0.45, armL: 68, elbowL: 48, armR: 144, elbowR: 26, legL: 14, kneeL: 18, legR: -12, kneeR: 14, prop: "camera", propX: -6, propY: 4, propRot: -8, propOpacity: 1, prop2: "polaroid", prop2Z: "front", prop2X: -11, prop2Y: -17, prop2Rot: -18, prop2Scale: 1.08, prop2Opacity: 1, fx: "confetti", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 1 },
        { t: 0.67, yaw: 0.22, back: 0, x: 1.0, y: -1.4, lean: 5, headTilt: 7, pupilY: -0.5, expr: "bliss", blush: 0.75, armL: 128, elbowL: 30, armR: 78, elbowR: 42, legL: -8, kneeL: 10, legR: 12, kneeR: 12, prop: "camera", propX: 4, propY: 4, propRot: 6, propOpacity: 1, prop2: "polaroid", prop2Z: "front", prop2X: 11, prop2Y: -19, prop2Rot: 16, prop2Scale: 1.02, prop2Opacity: 0.95, fx: "confetti", fxIntensity: 0.9, fx2: "sparkles", fx2Intensity: 0.8 },
        { t: 0.80, yaw: -0.06, back: 0, x: 0, y: -0.2, lean: -2, headTilt: -4, expr: "wink", armL: 44, elbowL: 48, armR: 96, elbowR: 44, prop: "camera", propX: 0, propY: 4, propOpacity: 0.8, prop2: "polaroid", prop2Z: "front", prop2X: 16, prop2Y: -24, prop2Rot: 24, prop2Scale: 0.85, prop2Opacity: 0.35, fx: "confetti", fxIntensity: 0.4, fx2Intensity: 0.3 },
        { t: 0.91, yaw: 0.06, back: 0, x: 0, y: 0.2, lean: 1, headTilt: 3, expr: "happy", armL: 28, elbowL: 44, armR: 36, elbowR: 44, prop: "camera", propOpacity: 0.25, prop2Opacity: 0, fxIntensity: 0.12, fx2Intensity: 0 },
        { t: 1.00, yaw: 0.06, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 3, expr: "calm", armL: 26, elbowL: 44, armR: 26, elbowR: 44, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "camera", propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 5. 比耶自拍光: back-view checks backdrop → graceful turn to front with sweet head tilt + selfie pose → dreamy sparkle flash → checks selfie & winks
      fluidClip("selfie", "比耶自拍光", [
        { t: 0.00, yaw: -0.08, back: 0, expr: "calm", armL: 28, elbowL: 44, armR: 28, elbowR: 44, prop: "camera", propX: -8, propY: 2, propOpacity: 0 },
        { t: 0.12, yaw: -0.80, back: 0.95, lean: -4, headTilt: -7, expr: "calm", armL: 58, elbowL: 40, armR: 42, elbowR: 36, prop: "camera", propX: -12, propY: -2, propOpacity: 0.85 },
        { t: 0.24, yaw: -0.75, back: 0.25, lean: 3, headTilt: 6, expr: "happy", armL: 92, elbowL: 28, armR: 98, elbowR: 46, prop: "camera", propX: -12, propY: -6, propRot: -10, propOpacity: 1 },
        { t: 0.38, yaw: 0.22, back: 0, x: 0.8, y: -1.4, lean: 7, headTilt: 13, hatTilt: 8, blush: 0.78, expr: "happy", armL: 112, elbowL: 20, armR: 146, elbowR: 54, legL: -8, kneeL: 10, legR: 18, kneeR: 28, prop: "camera", propX: -13, propY: -7, propRot: -14, propOpacity: 1, fx: "sparkles", fxIntensity: 0.7 },
        { t: 0.52, yaw: 0.26, back: 0, x: 1.0, y: -2.8, lean: 9, squashX: 0.96, squashY: 1.04, headTilt: 15, hatTilt: 10, blush: 0.88, expr: "wink", armL: 116, elbowL: 18, armR: 152, elbowR: 48, legL: -10, kneeL: 12, legR: 22, kneeR: 32, prop: "camera", propX: -13, propY: -8, propRot: -12, propOpacity: 1, fx: "glint", fxIntensity: 1, fxX: -8, fxY: -4, fx2: "hearts", fx2Intensity: 1 },
        { t: 0.67, yaw: -0.18, back: 0, x: -0.6, y: -0.6, lean: -4, headTilt: -6, headNod: 1.5, hatTilt: -4, pupilX: -0.5, pupilY: 0.45, expr: "starry", blush: 0.75, armL: 62, elbowL: 58, armR: 62, elbowR: 58, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "camera", propX: -4, propY: 2, propRot: 6, propOpacity: 1, fx: "sparkles", fxIntensity: 0.9, fx2: "hearts", fx2Intensity: 0.7 },
        { t: 0.81, yaw: 0.14, back: 0, x: 0.4, y: -0.4, lean: 3, headTilt: 8, headNod: 0, expr: "wink", blush: 0.75, armL: 42, elbowL: 48, armR: 122, elbowR: 46, prop: "camera", propX: -2, propY: 4, propOpacity: 0.75, fx: "hearts", fxIntensity: 0.6, fx2: "sparkles", fx2Intensity: 0.4 },
        { t: 0.91, yaw: 0.06, back: 0, x: 0, y: 0.2, lean: 0, headTilt: 3, expr: "happy", armL: 28, elbowL: 44, armR: 38, elbowR: 44, prop: "camera", propOpacity: 0.25, fxIntensity: 0.15, fx2Intensity: 0 },
        { t: 1.00, yaw: 0.06, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 3, hatTilt: 0, expr: "calm", armL: 26, elbowL: 44, armR: 26, elbowR: 44, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "camera", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),
    ],
  });
}

// ============================================================================
// 14. 骑士 (男) — 风火轮送达 / 扫码出烟花 / 五星好评雨 / 杂技顶高箱 / 按铃叫醒猫
// ============================================================================
function createCourier() {
  return makeChibiRole({
    id: "courier",
    name: "骑士",
    gender: "male",
    spec: {
      skin: "warm",
      hairStyle: "spiky",
      hairColor: "#2e221b",
      coat: "jacket",
      hatKind: "courier",
      legs: "pants",
      boots: "sneakers",
    },
    idlePose: {
      lean: 2,
      armL: 20,
      elbowL: 24,
      armR: 24,
      elbowR: 32,
      blush: 0.4,
    },
    animations: [
      // 1. 风火轮送达: sleek sprinter crouch → turbo wind-wheel glide with afterimage & stars → drifting brake smoke → polite parcel bow
      fluidClip("dash", "风火轮送达", [
        { t: 0.00, yaw: 0.10, back: 0, expr: "calm", armL: 20, elbowL: 26, armR: 26, elbowR: 34, prop: "parcel", propX: 11, propY: 4, propOpacity: 0 },
        { t: 0.06, yaw: 0.50, back: 0, x: -1.8, y: 1.8, lean: 10, headTilt: 4, expr: "smug", armL: -4, elbowL: 36, armR: 46, elbowR: 44, legL: -12, kneeL: 28, legR: 12, kneeR: 24, prop: "parcel", propX: 10, propY: 4, propRot: 6, propOpacity: 0.85 },
        { t: 0.14, yaw: 0.80, back: 0, x: -3.2, y: 3.4, lean: 17, squashX: 1.07, squashY: 0.92, headTilt: 6, pupilX: 0.75, expr: "smug", armL: -18, elbowL: 44, armR: 62, elbowR: 52, legL: -24, kneeL: 52, legR: 24, kneeR: 44, prop: "parcel", propX: 10, propY: 4, propRot: 12, propOpacity: 1 },
        { t: 0.25, yaw: 0.84, back: 0, x: -1.0, y: -3.2, lean: 22, squashX: 0.95, squashY: 1.05, headTilt: 4, pupilX: 0.85, expr: "happy", afterimage: 0.9, armL: -26, elbowL: 38, armR: 78, elbowR: 44, legL: 32, kneeL: 34, legR: -32, kneeR: 28, prop: "parcel", propX: 12, propY: 1, propRot: 16, propOpacity: 1, fx: "fire", fxIntensity: 0.9, fxX: -12, fxY: 12, fx2: "stars", fx2Intensity: 0.8 },
        { t: 0.40, yaw: 0.86, back: 0, x: 4.8, y: -4.2, lean: 24, squashX: 0.94, squashY: 1.06, headTilt: 2, pupilX: 0.9, expr: "starry", mouthOpen: 0.45, afterimage: 1, armL: -28, elbowL: 34, armR: 84, elbowR: 42, legL: -34, kneeL: 28, legR: 34, kneeR: 36, prop: "parcel", propX: 13, propY: 0, propRot: 18, propOpacity: 1, fx: "fire", fxIntensity: 1, fxX: -14, fxY: 13, fx2: "stars", fx2Intensity: 1 },
        { t: 0.54, yaw: 0.72, back: 0, x: 5.6, y: 1.4, lean: -14, squashX: 1.09, squashY: 0.91, headTilt: -9, hatTilt: -8, expr: "wink", afterimage: 0.2, armL: 64, elbowL: 34, armR: 72, elbowR: 48, legL: -24, kneeL: 26, legR: 26, kneeR: 22, prop: "parcel", propX: 10, propY: 3, propRot: -12, propOpacity: 1, fx: "smoke", fxIntensity: 1, fxX: -8, fxY: 16, fx2: "stars", fx2Intensity: 0.45 },
        { t: 0.69, yaw: 0.08, back: 0, x: 0.6, y: 1.2, lean: 9, squashX: 1.02, squashY: 0.98, headTilt: 6, headNod: 2.2, hatTilt: 4, expr: "happy", afterimage: 0, armL: 58, elbowL: 48, armR: 62, elbowR: 48, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "parcel", propX: 0, propY: 6, propRot: 0, propOpacity: 1, fx: "sparkles", fxIntensity: 0.95, fx2Intensity: 0 },
        { t: 0.83, yaw: -0.10, back: 0, x: 0, y: -0.6, lean: -2, headTilt: -5, headNod: 0, hatTilt: 0, expr: "wink", armL: 34, elbowL: 46, armR: 136, elbowR: 86, prop: "parcel", propX: -8, propY: 5, propOpacity: 0.8, fx: "sparkles", fxIntensity: 0.5 },
        { t: 0.92, yaw: 0.04, back: 0, x: 0, y: 0.2, lean: 2, headTilt: 1, expr: "happy", armL: 22, elbowL: 28, armR: 44, elbowR: 38, prop: "parcel", propOpacity: 0.25, fxIntensity: 0.12 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 2, squashX: 1, squashY: 1, headTilt: 0, hatTilt: 0, expr: "calm", afterimage: 0, armL: 20, elbowL: 24, armR: 24, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "parcel", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 2. 扫码出烟花: aims scanner at parcel → smooth red laser sweep → DING! green checkmark explodes into confetti → cheerful salute
      fluidClip("scan", "扫码出烟花", [
        { t: 0.00, yaw: 0.08, back: 0, expr: "calm", armL: 24, elbowL: 32, armR: 28, elbowR: 34, prop: "scanner", propX: 10, propY: 2, propOpacity: 0, prop2: "parcel", prop2Z: "front", prop2X: -10, prop2Y: 6, prop2Opacity: 0 },
        { t: 0.07, yaw: 0.40, back: 0, x: -1.0, lean: 3, headTilt: 2, expr: "calm", armL: 40, elbowL: 42, armR: 58, elbowR: 38, prop: "scanner", propX: 9, propY: 1, propOpacity: 0.8, prop2: "parcel", prop2Z: "front", prop2X: 14, prop2Y: 6, prop2Scale: 0.85, prop2Opacity: 0.85 },
        { t: 0.15, yaw: 0.65, back: 0, x: -1.8, lean: 6, headTilt: 4, pupilX: 0.65, expr: "calm", armL: 52, elbowL: 52, armR: 82, elbowR: 42, prop: "scanner", propX: 8, propY: 0, propRot: -4, propOpacity: 1, prop2: "parcel", prop2Z: "front", prop2X: 16, prop2Y: 6, prop2Scale: 0.85, prop2Opacity: 1 },
        { t: 0.26, yaw: 0.68, back: 0, x: -1.6, lean: 8, headTilt: 2, pupilX: 0.7, expr: "smug", armL: 54, elbowL: 50, armR: 92, elbowR: 36, prop: "scanner", propX: 8, propY: -2, propRot: -10, propOpacity: 1, prop2: "parcel", prop2Z: "front", prop2X: 16, prop2Y: 5, prop2Scale: 0.85, prop2Opacity: 1, fx: "laser", fxIntensity: 1, fxX: -2, fxY: -3 },
        { t: 0.39, yaw: 0.64, back: 0, x: -1.4, lean: 5, headTilt: 6, pupilX: 0.7, pupilY: 0.2, expr: "smug", armL: 52, elbowL: 52, armR: 72, elbowR: 44, prop: "scanner", propX: 8, propY: 3, propRot: 12, propOpacity: 1, prop2: "parcel", prop2Z: "front", prop2X: 16, prop2Y: 6, prop2Scale: 0.85, prop2Opacity: 1, fx: "laser", fxIntensity: 1, fxX: -2, fxY: 3 },
        { t: 0.53, yaw: -0.14, back: 0, x: 0, y: -4.6, lean: -6, squashX: 0.94, squashY: 1.07, headTilt: -8, hatLift: -2, expr: "starry", mouthOpen: 0.5, armL: 64, elbowL: 44, armR: 148, elbowR: 22, legL: 16, kneeL: 20, legR: -14, kneeR: 16, prop: "scanner", propX: 12, propY: -12, propRot: -24, propOpacity: 0.9, prop2: "parcel", prop2Z: "front", prop2X: -10, prop2Y: 5, prop2Scale: 0.95, prop2Opacity: 1, fx: "check", fxIntensity: 1, fx2: "confetti", fx2Intensity: 1 },
        { t: 0.68, yaw: 0.16, back: 0, x: 0.6, y: -1.2, lean: 4, headTilt: 5, hatLift: 0, expr: "happy", mouthOpen: 0.35, armL: 54, elbowL: 48, armR: 136, elbowR: 84, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "scanner", propOpacity: 0, prop2: "parcel", prop2Z: "front", prop2X: -9, prop2Y: 5, prop2Opacity: 1, fx: "check", fxIntensity: 0.85, fx2: "confetti", fx2Intensity: 0.9 },
        { t: 0.82, yaw: -0.06, back: 0, x: 0, y: -0.2, lean: -1, headTilt: -4, expr: "wink", armL: 42, elbowL: 46, armR: 138, elbowR: 88, prop2: "parcel", prop2Z: "front", prop2X: -8, prop2Y: 5, prop2Opacity: 0.75, fx: "check", fxIntensity: 0.4, fx2: "confetti", fx2Intensity: 0.45 },
        { t: 0.92, yaw: 0.04, back: 0, x: 0, y: 0.2, lean: 2, headTilt: 1, expr: "happy", armL: 24, elbowL: 30, armR: 48, elbowR: 40, prop2: "parcel", prop2Opacity: 0.2, fxIntensity: 0.1, fx2Intensity: 0.1 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 2, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 20, elbowL: 24, armR: 24, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "scanner", propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 3. 五星好评雨: presents parcel politely → five golden stars rain down forming radiant halo overhead → blissful hero float
      fluidClip("fivestar", "五星好评雨", [
        { t: 0.00, yaw: 0.08, back: 0, expr: "calm", armL: 24, elbowL: 30, armR: 26, elbowR: 32, prop: "parcel", propX: 10, propY: 4, propOpacity: 0 },
        { t: 0.07, yaw: 0.36, back: 0, lean: 5, headTilt: 3, expr: "happy", armL: 48, elbowL: 38, armR: 54, elbowR: 38, prop: "parcel", propX: 10, propY: 4, propRot: 3, propOpacity: 0.85 },
        { t: 0.16, yaw: 0.58, back: 0, lean: 8, headTilt: 5, pupilX: 0.55, expr: "happy", armL: 68, elbowL: 42, armR: 74, elbowR: 42, prop: "parcel", propX: 11, propY: 3, propRot: 6, propOpacity: 1 },
        { t: 0.28, yaw: 0.08, back: 0, y: -1.4, lean: -2, headTilt: -4, pupilY: -0.5, expr: "starry", armL: 92, elbowL: 34, armR: 96, elbowR: 34, prop: "parcel", propX: 0, propY: -6, propRot: -4, propOpacity: 1, fx: "stars", fxIntensity: 0.8, fxY: -4 },
        { t: 0.41, yaw: -0.22, back: 0, y: -4.8, lean: -5, squashX: 0.95, squashY: 1.06, headTilt: -8, hatLift: -1.5, pupilY: -0.7, expr: "starry", mouthOpen: 0.45, armL: 138, elbowL: 24, armR: 142, elbowR: 24, legL: 14, kneeL: 18, legR: -14, kneeR: 16, prop: "parcel", propX: 0, propY: -12, propRot: 5, propOpacity: 0.9, fx: "stars", fxIntensity: 1, fxY: -4, fx2: "halo", fx2Intensity: 0.85, fx2Y: -2 },
        { t: 0.54, yaw: 0.20, back: 0, y: -4.2, lean: 5, headTilt: 8, hatLift: -1, expr: "bliss", blush: 0.85, armL: 122, elbowL: 30, armR: 124, elbowR: 30, legL: -8, kneeL: 12, legR: 10, kneeR: 14, prop: "parcel", propX: 0, propY: 5, propRot: 0, propOpacity: 0.95, fx: "stars", fxIntensity: 1, fx2: "halo", fx2Intensity: 1, fx2Y: -3 },
        { t: 0.65, yaw: -0.16, back: 0, y: -2.6, lean: -4, headTilt: -6, hatLift: -0.4, expr: "starry", blush: 0.8, armL: 108, elbowL: 34, armR: 118, elbowR: 32, legL: 4, kneeL: 6, legR: -4, kneeR: 6, prop: "parcel", propX: -4, propY: 5, propOpacity: 0.95, fx: "stars", fxIntensity: 0.9, fx2: "halo", fx2Intensity: 0.9, fx2Y: -3 },
        { t: 0.73, yaw: -0.10, back: 0, y: -1.2, lean: -2, headTilt: -5, hatLift: 0, expr: "happy", blush: 0.7, armL: 42, elbowL: 46, armR: 136, elbowR: 86, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "parcel", propX: -9, propY: 5, propOpacity: 0.9, fx: "confetti", fxIntensity: 0.85, fx2: "halo", fx2Intensity: 0.75, fx2Y: -3 },
        { t: 0.87, yaw: 0.05, back: 0, y: 0.2, lean: 2, headTilt: 2, expr: "wink", armL: 26, elbowL: 34, armR: 62, elbowR: 44, prop: "parcel", propX: -6, propY: 5, propOpacity: 0.35, fx: "confetti", fxIntensity: 0.3, fx2: "halo", fx2Intensity: 0.25 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 2, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 20, elbowL: 24, armR: 24, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "parcel", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 4. 杂技顶高箱: balances swaying 3-parcel tower surfing left 3/4 → right 3/4 → steadies heroically at center → relieved sweat grin
      fluidClip("stack", "杂技顶高箱", [
        { t: 0.00, yaw: 0.00, back: 0, expr: "calm", armL: 86, elbowL: 44, armR: 86, elbowR: 44, prop: "parcelStack", propX: 0, propY: -12, propOpacity: 0 },
        { t: 0.07, yaw: -0.04, back: 0, y: 0.8, expr: "calm", pupilY: -0.45, armL: 118, elbowL: 38, armR: 118, elbowR: 38, prop: "parcelStack", propX: 0, propY: -13, propRot: -2, propOpacity: 0.85 },
        { t: 0.15, yaw: -0.06, back: 0, y: 1.2, squashX: 1.04, squashY: 0.96, expr: "calm", pupilY: -0.6, armL: 136, elbowL: 34, armR: 136, elbowR: 34, prop: "parcelStack", propX: 0, propY: -13, propRot: -3, propOpacity: 1 },
        { t: 0.25, yaw: -0.68, back: 0, x: -4.2, y: 0.4, lean: -14, headTilt: -10, hatTilt: -10, pupilX: -0.4, pupilY: -0.8, expr: "sweat", armL: 146, elbowL: 24, armR: 112, elbowR: 38, legL: -24, kneeL: 26, legR: 22, kneeR: 18, prop: "parcelStack", propX: -6, propY: -13, propRot: -16, propOpacity: 1, fx: "sweat", fxIntensity: 0.9 },
        { t: 0.41, yaw: 0.00, back: 0, x: 0, y: -1.8, lean: 2, headTilt: 3, pupilY: -0.85, expr: "sweat", armL: 132, elbowL: 32, armR: 134, elbowR: 32, legL: 8, kneeL: 12, legR: -8, kneeR: 12, prop: "parcelStack", propX: 1, propY: -15, propRot: 4, propOpacity: 1, fx: "sweat", fxIntensity: 0.7 },
        { t: 0.56, yaw: 0.68, back: 0, x: 4.4, y: 0.6, lean: 15, headTilt: 11, hatTilt: 11, pupilX: 0.4, pupilY: -0.8, expr: "shock", mouthOpen: 0.6, armL: 110, elbowL: 38, armR: 148, elbowR: 24, legL: 22, kneeL: 18, legR: -24, kneeR: 26, prop: "parcelStack", propX: 6, propY: -13, propRot: 17, propOpacity: 1, fx: "sweat", fxIntensity: 1 },
        { t: 0.71, yaw: 0.00, back: 0, x: 0, y: -3.4, lean: 0, squashX: 0.96, squashY: 1.05, headTilt: -4, hatTilt: 0, expr: "smug", armL: 140, elbowL: 28, armR: 140, elbowR: 28, legL: 12, kneeL: 18, legR: -10, kneeR: 10, prop: "parcelStack", propX: 0, propY: -15, propRot: 0, propOpacity: 1, fx: "sparkles", fxIntensity: 1, fxY: -8 },
        { t: 0.84, yaw: 0.12, back: 0, x: 0.4, y: 0.4, lean: 3, headTilt: 5, expr: "sweat", blush: 0.6, armL: 126, elbowL: 36, armR: 126, elbowR: 36, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "parcelStack", propX: 0, propY: -13, propRot: 3, propOpacity: 0.8, fx: "sweat", fxIntensity: 0.55, fx2: "sparkles", fx2Intensity: 0.45 },
        { t: 0.92, yaw: -0.04, back: 0, x: 0, y: 0.2, lean: 1, headTilt: -2, expr: "happy", armL: 48, elbowL: 34, armR: 48, elbowR: 34, prop: "parcelStack", propY: -10, propOpacity: 0.25, fxIntensity: 0.1, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 2, squashX: 1, squashY: 1, headTilt: 0, hatTilt: 0, expr: "calm", armL: 20, elbowL: 24, armR: 24, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "parcelStack", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8800 }),

      // 5. 按铃叫醒猫: taps cute golden horn → soundwave rings ripple → tiny cat pops out of delivery box (`catBox`) → heart-eyes!
      fluidClip("horn", "按铃叫醒猫", [
        { t: 0.00, yaw: 0.08, back: 0, expr: "calm", armL: 22, elbowL: 28, armR: 28, elbowR: 34, prop: "horn", propX: 10, propY: 0, propOpacity: 0, prop2: "parcel", prop2Z: "front", prop2X: 14, prop2Y: 8, prop2Opacity: 0 },
        { t: 0.07, yaw: 0.38, back: 0, x: -1.1, lean: 3, headTilt: 2, expr: "calm", armL: 28, elbowL: 32, armR: 64, elbowR: 36, prop: "horn", propX: 10, propY: -2, propRot: -4, propOpacity: 0.85, prop2: "parcel", prop2Z: "front", prop2X: 15, prop2Y: 9, prop2Scale: 0.88, prop2Opacity: 0.85 },
        { t: 0.15, yaw: 0.62, back: 0, x: -2.0, lean: 5, headTilt: 3, pupilX: 0.6, expr: "smug", armL: 34, elbowL: 36, armR: 92, elbowR: 38, prop: "horn", propX: 10, propY: -3, propRot: -8, propOpacity: 1, prop2: "parcel", prop2Z: "front", prop2X: 15, prop2Y: 9, prop2Scale: 0.88, prop2Opacity: 1 },
        { t: 0.25, yaw: 0.66, back: 0, x: -1.6, y: -1.4, lean: 9, squashX: 0.96, squashY: 1.04, headTilt: -4, pupilX: 0.7, expr: "happy", armL: 38, elbowL: 34, armR: 108, elbowR: 32, prop: "horn", propX: 12, propY: -5, propRot: -14, propScale: 1.16, propOpacity: 1, prop2: "parcel", prop2Z: "front", prop2X: 15, prop2Y: 8, prop2Scale: 0.9, prop2Opacity: 1, fx: "soundwave", fxIntensity: 1, fxX: 4, fxY: -2 },
        { t: 0.39, yaw: 0.42, back: 0, x: -3.0, y: -3.2, lean: -10, squashX: 0.94, squashY: 1.07, headTilt: -9, hatLift: -3, pupilX: 0.7, pupilY: 0.15, expr: "shock", mouthOpen: 0.65, armL: 96, elbowL: 30, armR: 92, elbowR: 38, prop: "horn", propX: -12, propY: 5, propOpacity: 0.3, prop2: "catBox", prop2Z: "front", prop2X: 13, prop2Y: 4, prop2Rot: -8, prop2Scale: 1.15, prop2Opacity: 1, fx: "exclaim", fxIntensity: 0.95, fxX: 4, fxY: -2 },
        { t: 0.54, yaw: -0.14, back: 0, x: -1.4, y: -2.4, lean: -4, headTilt: -8, hatLift: 0, pupilX: 0.5, pupilY: 0.2, expr: "heart", blush: 0.92, mouthOpen: 0.4, armL: 58, elbowL: 56, armR: 62, elbowR: 54, legL: 10, kneeL: 14, legR: -8, kneeR: 12, prop: "horn", propOpacity: 0, prop2: "catBox", prop2Z: "front", prop2X: 10, prop2Y: 2, prop2Rot: 6, prop2Scale: 1.24, prop2Opacity: 1, fx: "hearts", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.9 },
        { t: 0.69, yaw: 0.20, back: 0, x: -0.6, y: -0.6, lean: 5, headTilt: 9, pupilX: 0.45, pupilY: 0.3, expr: "bliss", blush: 0.9, armL: 42, elbowL: 52, armR: 78, elbowR: 48, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop2: "catBox", prop2Z: "front", prop2X: 10, prop2Y: 4, prop2Rot: -4, prop2Scale: 1.22, prop2Opacity: 1, fx: "hearts", fxIntensity: 0.95, fx2: "sparkles", fx2Intensity: 0.6 },
        { t: 0.82, yaw: -0.06, back: 0, x: 0, y: 0.2, lean: -2, headTilt: -4, expr: "happy", blush: 0.7, armL: 28, elbowL: 38, armR: 54, elbowR: 44, prop2: "catBox", prop2Z: "front", prop2X: 11, prop2Y: 6, prop2Rot: 0, prop2Scale: 1.05, prop2Opacity: 0.65, fx: "hearts", fxIntensity: 0.45, fx2Intensity: 0.2 },
        { t: 0.92, yaw: 0.04, back: 0, x: 0, y: 0.2, lean: 2, headTilt: 1, expr: "happy", armL: 22, elbowL: 28, armR: 32, elbowR: 34, prop2: "catBox", prop2Opacity: 0.2, fxIntensity: 0.12, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 2, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 20, elbowL: 24, armR: 24, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "horn", propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),
    ],
  });
}

// ============================================================================
// 15. 魔法师 (女) — 星阵召彩虹 / 魔球变泡泡 / 帽尖放烟花 / 失手变青蛙 / 扫帚慢悠飞
// ============================================================================
function createWizard() {
  return makeChibiRole({
    id: "wizard",
    name: "魔法师",
    gender: "female",
    spec: {
      skin: "fair",
      hairStyle: "wavy",
      hairColor: "#63489c",
      coat: "robe",
      hatKind: "wizard",
      legs: "skirt",
      boots: "boots",
    },
    idlePose: {
      headTilt: -3,
      armL: 20,
      elbowL: 22,
      armR: 28,
      elbowR: 32,
      blush: 0.55,
    },
    animations: [
      // 1. 星阵召彩虹: rear-view channeling runes → graceful turn lifting crystal staff → levitates summoning rainbow & magic circle → serene wink
      fluidClip("cast", "星阵召彩虹", [
        { t: 0.00, yaw: -0.08, back: 0, expr: "calm", armL: 22, elbowL: 24, armR: 32, elbowR: 34, prop: "staff", propX: 12, propY: 2, propOpacity: 0 },
        { t: 0.07, yaw: -0.52, back: 0.45, lean: -2, headTilt: -3, expr: "calm", armL: 36, elbowL: 30, armR: 66, elbowR: 32, prop: "staff", propX: 12, propY: -1, propRot: -6, propOpacity: 0.85, fx: "aura", fxIntensity: 0.35 },
        { t: 0.16, yaw: -0.82, back: 0.95, lean: -3, headTilt: -5, expr: "calm", armL: 48, elbowL: 34, armR: 92, elbowR: 30, prop: "staff", propX: 13, propY: -3, propRot: -10, propOpacity: 1, fx: "aura", fxIntensity: 0.65 },
        { t: 0.28, yaw: -0.78, back: 0.3, y: -2.2, lean: -6, headTilt: -7, expr: "smug", armL: 84, elbowL: 28, armR: 134, elbowR: 22, prop: "staff", propX: 12, propY: -8, propRot: -14, propOpacity: 1, fx: "aura", fxIntensity: 0.95, fx2: "sparkles", fx2Intensity: 0.7 },
        { t: 0.42, yaw: 0.16, back: 0, y: -6.2, lean: 4, squashX: 0.95, squashY: 1.05, headTilt: 6, hatLift: -2, hatTilt: 6, pupilY: -0.5, expr: "starry", mouthOpen: 0.4, armL: 136, elbowL: 20, armR: 154, elbowR: 16, legL: 14, kneeL: 20, legR: -12, kneeR: 16, prop: "staff", propX: 13, propY: -12, propRot: 10, propOpacity: 1, fx: "rainbow", fxIntensity: 1, fxY: -3, fx2: "aura", fx2Intensity: 1 },
        { t: 0.56, yaw: -0.24, back: 0, y: -5.4, lean: -5, headTilt: -8, hatLift: -1, hatTilt: -8, pupilY: -0.4, expr: "bliss", blush: 0.78, armL: 124, elbowL: 24, armR: 144, elbowR: 20, legL: -10, kneeL: 16, legR: 14, kneeR: 18, prop: "staff", propX: 12, propY: -10, propRot: -8, propOpacity: 1, fx: "rainbow", fxIntensity: 1, fxY: -4, fx2: "sparkles", fx2Intensity: 1 },
        { t: 0.68, yaw: 0.18, back: 0, y: -3.6, lean: 4, headTilt: 5, hatLift: -0.5, hatTilt: 5, expr: "starry", blush: 0.72, armL: 92, elbowL: 28, armR: 130, elbowR: 24, legL: 6, kneeL: 10, legR: -6, kneeR: 10, prop: "staff", propX: 13, propY: -7, propRot: 8, propOpacity: 1, fx: "rainbow", fxIntensity: 0.88, fxY: -4, fx2: "sparkles", fx2Intensity: 0.85 },
        { t: 0.75, yaw: 0.12, back: 0, y: -1.8, lean: 3, headTilt: 5, hatLift: 0, hatTilt: 4, expr: "wink", blush: 0.7, armL: 52, elbowL: 32, armR: 108, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "staff", propX: 13, propY: -4, propRot: 6, propOpacity: 0.95, fx: "rainbow", fxIntensity: 0.65, fx2: "sparkles", fx2Intensity: 0.65 },
        { t: 0.89, yaw: -0.04, back: 0, y: 0.2, lean: -1, headTilt: -3, hatTilt: 0, expr: "happy", armL: 24, elbowL: 26, armR: 46, elbowR: 34, prop: "staff", propX: 12, propY: 1, propRot: 0, propOpacity: 0.35, fx: "rainbow", fxIntensity: 0.2, fx2Intensity: 0.15 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: -3, hatLift: 0, hatTilt: 0, expr: "calm", armL: 20, elbowL: 22, armR: 28, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "staff", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8800 }),

      // 2. 魔球变泡泡: conjures glowing purple orb → swells lifting her gently off ground → pops into pastel soap bubbles → cute dizzy smile
      fluidClip("orb", "魔球变泡泡", [
        { t: 0.00, yaw: 0.08, back: 0, expr: "calm", armL: 26, elbowL: 34, armR: 28, elbowR: 34, prop: "orb", propX: 8, propY: 2, propScale: 0.5, propOpacity: 0 },
        { t: 0.07, yaw: 0.36, back: 0, lean: 2, headTilt: 3, expr: "smug", armL: 46, elbowL: 46, armR: 52, elbowR: 46, prop: "orb", propX: 9, propY: 1, propScale: 0.62, propOpacity: 0.85, fx: "sparkles", fxIntensity: 0.3 },
        { t: 0.16, yaw: 0.56, back: 0, lean: 4, headTilt: 5, pupilX: 0.5, expr: "smug", armL: 62, elbowL: 54, armR: 68, elbowR: 52, prop: "orb", propX: 10, propY: 0, propScale: 0.72, propOpacity: 1, fx: "sparkles", fxIntensity: 0.5, fxX: 8, fxY: 0 },
        { t: 0.27, yaw: 0.42, back: 0, y: -3.2, lean: -5, headTilt: -6, hatLift: -1.5, pupilX: 0.4, pupilY: -0.35, expr: "starry", armL: 88, elbowL: 42, armR: 96, elbowR: 40, legL: 10, kneeL: 14, legR: -8, kneeR: 12, prop: "orb", propX: 10, propY: -6, propScale: 1.12, propOpacity: 1, fx: "sparkles", fxIntensity: 0.85 },
        { t: 0.41, yaw: 0.22, back: 0, y: -7.2, lean: -10, squashX: 0.95, squashY: 1.06, headTilt: -10, hatLift: -4.2, hatTilt: -12, pupilY: -0.65, expr: "shock", mouthOpen: 0.7, armL: 132, elbowL: 26, armR: 138, elbowR: 24, legL: 24, kneeL: 28, legR: -22, kneeR: 22, prop: "orb", propX: 8, propY: -12, propScale: 1.46, propOpacity: 1, fx: "sparkles", fxIntensity: 1, fx2: "aura", fx2Intensity: 0.7 },
        { t: 0.55, yaw: -0.18, back: 0, y: 1.2, lean: 6, squashX: 1.06, squashY: 0.94, headTilt: 10, hatLift: 0, hatTilt: 9, expr: "dizzy", blush: 0.75, armL: 68, elbowL: 34, armR: 72, elbowR: 34, legL: -8, kneeL: 14, legR: 8, kneeR: 14, prop: "orb", propX: 8, propY: -12, propScale: 1.6, propOpacity: 0, fx: "bubbles", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.70, yaw: 0.16, back: 0, y: -0.8, lean: -4, squashX: 1, squashY: 1, headTilt: -9, hatTilt: -7, expr: "dizzy", blush: 0.75, armL: 48, elbowL: 42, armR: 112, elbowR: 34, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "orb", propOpacity: 0, fx: "bubbles", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.7 },
        { t: 0.83, yaw: -0.06, back: 0, y: -0.2, lean: 2, headTilt: 5, hatTilt: 2, expr: "happy", armL: 34, elbowL: 32, armR: 122, elbowR: 28, fx: "bubbles", fxIntensity: 0.6, fx2: "sparkles", fx2Intensity: 0.35 },
        { t: 0.92, yaw: 0.04, back: 0, y: 0.2, lean: 0, headTilt: -2, hatTilt: 0, expr: "wink", armL: 22, elbowL: 24, armR: 48, elbowR: 34, fx: "bubbles", fxIntensity: 0.2, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: -3, hatLift: 0, hatTilt: 0, expr: "calm", armL: 20, elbowL: 22, armR: 28, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "orb", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 3. 帽尖放烟花: playfully taps witch hat tip with staff → sparks erupt into slow-motion firework bouquet → starry awe & curtsy
      fluidClip("meteor", "帽尖放烟花", [
        { t: 0.00, yaw: 0.06, back: 0, expr: "calm", armL: 22, elbowL: 24, armR: 30, elbowR: 34, prop: "staff", propX: 12, propY: 2, propOpacity: 0 },
        { t: 0.07, yaw: 0.34, back: 0, lean: 2, headTilt: 4, expr: "smug", armL: 28, elbowL: 28, armR: 96, elbowR: 52, hatTilt: 4, prop: "staff", propX: 9, propY: -8, propRot: -16, propOpacity: 0.85 },
        { t: 0.16, yaw: 0.52, back: 0, lean: 4, headTilt: 6, pupilY: -0.45, expr: "smug", armL: 34, elbowL: 32, armR: 142, elbowR: 62, hatTilt: 8, prop: "staff", propX: 6, propY: -16, propRot: -28, propOpacity: 1 },
        { t: 0.28, yaw: 0.32, back: 0, y: -1.4, lean: -3, headTilt: -6, hatLift: -3.2, hatTilt: -10, pupilY: -0.7, expr: "wink", armL: 48, elbowL: 34, armR: 150, elbowR: 44, prop: "staff", propX: 4, propY: -18, propRot: -18, propOpacity: 1, fx: "sparkles", fxIntensity: 0.9, fxY: -12 },
        { t: 0.42, yaw: -0.14, back: 0, y: -5.2, lean: -6, squashX: 0.94, squashY: 1.07, headTilt: -9, hatLift: -2, hatTilt: -8, pupilY: -0.85, expr: "starry", mouthOpen: 0.5, armL: 136, elbowL: 22, armR: 146, elbowR: 22, legL: 18, kneeL: 22, legR: -16, kneeR: 18, prop: "staff", propX: 13, propY: -10, propRot: 14, propOpacity: 1, fx: "confetti", fxIntensity: 1, fxY: -6, fx2: "stars", fx2Intensity: 1, fx2Y: -6 },
        { t: 0.55, yaw: 0.22, back: 0, y: -2.2, lean: 6, headTilt: 8, hatLift: 0, hatTilt: 8, pupilY: -0.75, expr: "starry", mouthOpen: 0.35, armL: 126, elbowL: 26, armR: 134, elbowR: 26, legL: -10, kneeL: 12, legR: 14, kneeR: 14, prop: "staff", propX: 14, propY: -7, propRot: 8, propOpacity: 1, fx: "confetti", fxIntensity: 1, fx2: "stars", fx2Intensity: 0.95 },
        { t: 0.66, yaw: -0.16, back: 0, y: -1.6, lean: -4, headTilt: -6, hatTilt: -5, pupilY: -0.55, expr: "bliss", blush: 0.78, armL: 106, elbowL: 30, armR: 112, elbowR: 30, legL: 4, kneeL: 6, legR: -4, kneeR: 6, prop: "staff", propX: 13, propY: -4, propRot: 6, propOpacity: 0.95, fx: "confetti", fxIntensity: 0.85, fx2: "sparkles", fx2Intensity: 0.9 },
        { t: 0.73, yaw: -0.08, back: 0, y: -0.8, lean: -3, headTilt: -5, hatTilt: -4, expr: "bliss", blush: 0.78, armL: 78, elbowL: 34, armR: 86, elbowR: 34, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "staff", propX: 13, propY: -2, propRot: 4, propOpacity: 0.9, fx: "confetti", fxIntensity: 0.7, fx2: "sparkles", fx2Intensity: 0.8 },
        { t: 0.86, yaw: 0.06, back: 0, y: 1.8, lean: 4, squashX: 1.04, squashY: 0.96, headTilt: 6, headNod: 2.0, hatTilt: 4, expr: "happy", armL: 48, elbowL: 38, armR: 52, elbowR: 38, legL: -8, kneeL: 20, legR: 10, kneeR: 20, prop: "staff", propX: 12, propY: 2, propOpacity: 0.45, fx: "confetti", fxIntensity: 0.25, fx2Intensity: 0.25 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: -3, headNod: 0, hatLift: 0, hatTilt: 0, expr: "calm", armL: 20, elbowL: 22, armR: 28, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "staff", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 4. 失手变青蛙: chants confidently → smoke poof! → chubby deadpan frog hops out croaking a heart → deadpan-to-sweat smile!
      fluidClip("frog", "失手变青蛙", [
        { t: 0.00, yaw: 0.08, back: 0, expr: "calm", armL: 22, elbowL: 26, armR: 32, elbowR: 34, prop: "staff", propX: 12, propY: 2, propOpacity: 0, prop2: "frog", prop2Z: "front", prop2X: 14, prop2Y: 10, prop2Opacity: 0 },
        { t: 0.07, yaw: 0.38, back: 0, x: -1.0, lean: -2, headTilt: -3, expr: "smug", armL: 36, elbowL: 32, armR: 88, elbowR: 28, prop: "staff", propX: 11, propY: -3, propRot: -8, propOpacity: 0.85, fx: "sparkles", fxIntensity: 0.45 },
        { t: 0.16, yaw: 0.62, back: 0, x: -1.8, lean: -4, headTilt: -5, pupilX: 0.55, expr: "smug", armL: 48, elbowL: 36, armR: 138, elbowR: 24, prop: "staff", propX: 10, propY: -8, propRot: -16, propOpacity: 1, fx: "sparkles", fxIntensity: 0.85, fxX: 10, fxY: -6 },
        { t: 0.26, yaw: 0.68, back: 0, x: -1.2, y: -1.6, lean: 10, headTilt: 4, pupilX: 0.7, expr: "smug", armL: 52, elbowL: 32, armR: 92, elbowR: 28, prop: "staff", propX: 12, propY: -2, propRot: 22, propOpacity: 1, fx: "smoke", fxIntensity: 0.9, fxX: 12, fxY: 6 },
        { t: 0.39, yaw: 0.45, back: 0, x: -3.2, y: -2.8, lean: -11, squashX: 0.95, squashY: 1.06, headTilt: -9, hatLift: -3.8, hatTilt: -12, pupilX: 0.7, pupilY: 0.3, expr: "shock", mouthOpen: 0.7, armL: 86, elbowL: 36, armR: 88, elbowR: 38, prop: "staff", propX: -12, propY: 4, propRot: -24, propOpacity: 0.75, prop2: "frog", prop2Z: "front", prop2X: 13, prop2Y: 9, prop2Scale: 1.08, prop2Opacity: 1, fx: "smoke", fxIntensity: 1, fxX: 10, fxY: 8 },
        { t: 0.54, yaw: 0.24, back: 0, x: -2.2, y: 0.2, lean: 3, squashX: 1, squashY: 1, headTilt: 8, hatLift: 0, hatTilt: 6, pupilX: 0.6, pupilY: 0.5, expr: "deadpan", armL: 24, elbowL: 28, armR: 32, elbowR: 32, prop: "staff", propX: -12, propY: 4, propRot: -10, propOpacity: 0.8, prop2: "frog", prop2Z: "front", prop2X: 12, prop2Y: 0, prop2Rot: -10, prop2Scale: 1.18, prop2Opacity: 1, fx: "sweat", fxIntensity: 1, fx2: "hearts", fx2Intensity: 0.85, fx2X: 12, fx2Y: 2 },
        { t: 0.69, yaw: -0.10, back: 0, x: -1.4, y: 0.4, lean: -2, headTilt: 11, pupilX: 0.55, pupilY: 0.45, expr: "sweat", blush: 0.65, armL: 28, elbowL: 32, armR: 54, elbowR: 48, prop: "staff", propX: -12, propY: 4, propOpacity: 0.75, prop2: "frog", prop2Z: "front", prop2X: 12, prop2Y: 8, prop2Rot: 6, prop2Scale: 1.15, prop2Opacity: 1, fx: "sweat", fxIntensity: 0.8, fx2: "hearts", fx2Intensity: 0.9, fx2X: 12, fx2Y: 4 },
        { t: 0.82, yaw: 0.08, back: 0, x: -0.4, y: -0.4, lean: 2, headTilt: -5, expr: "happy", blush: 0.75, armL: 26, elbowL: 30, armR: 96, elbowR: 42, prop: "staff", propOpacity: 0.4, prop2: "frog", prop2Z: "front", prop2X: 14, prop2Y: 5, prop2Rot: -4, prop2Scale: 1.0, prop2Opacity: 0.7, fx: "hearts", fxIntensity: 0.55, fx2Intensity: 0.2 },
        { t: 0.92, yaw: -0.04, back: 0, x: 0, y: 0.2, lean: 0, headTilt: -2, expr: "wink", armL: 22, elbowL: 24, armR: 42, elbowR: 34, prop: "staff", propOpacity: 0, prop2: "frog", prop2Opacity: 0.2, fxIntensity: 0.15, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: -3, hatLift: 0, hatTilt: 0, expr: "calm", armL: 20, elbowL: 22, armR: 28, elbowR: 32, prop: "staff", propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 5. 扫帚慢悠飞: hops onto back-layer broomstick → glides right trailing starlight → dreamy figure-8 loop left waving → soft landing
      fluidClip("broom", "扫帚慢悠飞", [
        { t: 0.00, yaw: 0.12, back: 0, expr: "calm", armL: 22, elbowL: 26, armR: 28, elbowR: 32, prop: "broom", propZ: "back", propX: 0, propY: 6, propRot: 0, propOpacity: 0 },
        { t: 0.07, yaw: 0.48, back: 0, x: -1.2, y: 0.8, lean: 4, headTilt: 2, expr: "happy", armL: 36, elbowL: 38, armR: 42, elbowR: 40, legL: -8, kneeL: 24, legR: 8, kneeR: 20, prop: "broom", propZ: "back", propX: 0, propY: 6, propRot: -2, propOpacity: 0.85 },
        { t: 0.16, yaw: 0.74, back: 0, x: -2.0, y: 1.4, lean: 6, squashX: 1.04, squashY: 0.95, headTilt: 4, pupilX: 0.6, expr: "happy", armL: 48, elbowL: 48, armR: 54, elbowR: 48, legL: -14, kneeL: 44, legR: 16, kneeR: 38, prop: "broom", propZ: "back", propX: 0, propY: 6, propRot: -4, propOpacity: 1 },
        { t: 0.28, yaw: 0.82, back: 0, x: 1.5, y: -7.8, lean: 11, squashX: 0.96, squashY: 1.04, headTilt: 5, hatTilt: -8, pupilX: 0.7, expr: "starry", armL: 56, elbowL: 52, armR: 122, elbowR: 28, legL: -20, kneeL: 48, legR: 14, kneeR: 42, prop: "broom", propZ: "back", propX: -1, propY: 4, propRot: -12, propOpacity: 1, fx: "stars", fxIntensity: 0.95, fxX: -10, fxY: 6, fx2: "sparkles", fx2Intensity: 0.8 },
        { t: 0.41, yaw: 0.65, back: 0, x: 4.8, y: -9.8, lean: 8, headTilt: -4, hatTilt: -10, pupilX: 0.5, expr: "bliss", blush: 0.78, armL: 54, elbowL: 54, armR: 144, elbowR: 24, legL: -18, kneeL: 46, legR: 16, kneeR: 40, prop: "broom", propZ: "back", propX: -1, propY: 3, propRot: -8, propOpacity: 1, fx: "stars", fxIntensity: 1, fxX: -8, fxY: 4, fx2: "sparkles", fx2Intensity: 1 },
        { t: 0.52, yaw: -0.08, back: 0, x: 0.4, y: -9.2, lean: -2, headTilt: -6, hatTilt: 2, expr: "starry", armL: 112, elbowL: 34, armR: 114, elbowR: 34, legL: -4, kneeL: 38, legR: 6, kneeR: 38, prop: "broom", propZ: "back", propX: 0, propY: 3, propRot: 3, propOpacity: 1, fx: "stars", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 1 },
        { t: 0.64, yaw: -0.78, back: 0, x: -4.4, y: -8.6, lean: -9, headTilt: -7, hatTilt: 9, pupilX: -0.65, expr: "happy", mouthOpen: 0.35, armL: 142, elbowL: 24, armR: 54, elbowR: 52, legL: 16, kneeL: 42, legR: -20, kneeR: 48, prop: "broom", propZ: "back", propX: 1, propY: 4, propRot: 12, propOpacity: 1, fx: "stars", fxIntensity: 1, fxX: 8, fxY: 5, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.74, yaw: -0.52, back: 0, x: -2.0, y: -4.2, lean: -4, headTilt: 4, hatTilt: 5, expr: "bliss", armL: 112, elbowL: 34, armR: 52, elbowR: 48, legL: 10, kneeL: 30, legR: -12, kneeR: 32, prop: "broom", propZ: "back", propX: 1, propY: 5, propRot: 5, propOpacity: 0.9, fx: "stars", fxIntensity: 0.65, fx2: "sparkles", fx2Intensity: 0.55 },
        { t: 0.87, yaw: 0.08, back: 0, x: 0, y: 0.6, lean: 2, squashX: 1.04, squashY: 0.96, headTilt: -5, hatTilt: 0, expr: "wink", blush: 0.7, armL: 34, elbowL: 32, armR: 118, elbowR: 34, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "broom", propZ: "back", propX: 0, propY: 6, propRot: 0, propOpacity: 0.35, fx: "sparkles", fxIntensity: 0.35, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: -3, hatTilt: 0, expr: "calm", armL: 20, elbowL: 22, armR: 28, elbowR: 32, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "broom", propZ: "back", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 9000 }),
    ],
  });
}

export const ROLE_FACTORIES_3 = {
  teacher: createTeacher,
  gardener: createGardener,
  photographer: createPhotographer,
  courier: createCourier,
  wizard: createWizard,
};

export const ROLE_IDS_3 = Object.freeze(["teacher", "gardener", "photographer", "courier", "wizard"]);
