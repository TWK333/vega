// Role Shard 1 (coder, doctor, chef, artist, scientist) — Smooth Vector Chibi Engine (Round 2)
// 5 redesigned volumetric chibi specs × 5 continuous 60fps fluidClip whimsical stories (25 clips total).

import { fluidClip, makeChibiRole } from "./pixel-rig.js";

// ============================================================================
// 1. 程序员 (coder, male) — 键盘起火啦 / 咖啡升天 / 玄学求通过 / 蓝屏魂飞 / 橡皮鸭捉虫
// ============================================================================
function createCoder() {
  return makeChibiRole({
    id: "coder",
    name: "程序员",
    gender: "male",
    spec: {
      skin: "peach",
      hairStyle: "spiky",
      hairColor: "#2d263d",
      hairHi: "#5a4d78",
      eyeStyle: "glasses",
      coat: "hoodie",
      legs: "pants",
      boots: "sneakers",
    },
    idlePose: {
      armL: -8,
      elbowL: 38,
      armR: -8,
      elbowR: 38,
      pupilY: 0.15,
    },
    animations: [
      // 1. 键盘起火啦 — 专注码字 → 键盘燃起熊熊烈火 → 淡定掏出棉花糖烤着吃 → 顺手灭火眨眼
      fluidClip("typing", "键盘起火啦", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: -8, elbowL: 38, armR: -8, elbowR: 38, prop: "laptop", propX: 9, propY: 5, propScale: 0.85, propOpacity: 0 },
        { t: 0.08, yaw: 0.56, x: -1.5, y: 0.8, lean: 6, headTilt: 5, pupilX: 0.55, pupilY: 0.25, expr: "calm", armL: -18, elbowL: 62, armR: 48, elbowR: 68, prop: "laptop", propX: 11, propY: 4, propScale: 0.94, propOpacity: 1, fx: "code", fxIntensity: 0.7, fxX: 6, fxY: 2 },
        { t: 0.18, yaw: 0.62, x: -1.8, y: 1.2, lean: 9, headTilt: 7, pupilX: 0.65, pupilY: 0.2, expr: "smug", armL: -12, elbowL: 78, armR: 62, elbowR: 52, prop: "laptop", propX: 11, propY: 3.5, propScale: 0.98, propOpacity: 1, fx: "code", fxIntensity: 1, fxX: 8, fxY: 0 },
        { t: 0.27, yaw: 0.52, x: -2.2, y: 0.2, lean: 4, headTilt: -3, expr: "smug", armL: -20, elbowL: 58, armR: 54, elbowR: 76, prop: "laptopFire", propX: 11, propY: 3, propScale: 1.02, propOpacity: 1, fx: "fire", fxIntensity: 0.85, fxX: 11, fxY: 1, fx2: "code", fx2Intensity: 0.3 },
        { t: 0.36, yaw: 0.14, x: -4.2, y: -4.4, lean: -12, squashX: 0.94, squashY: 1.07, headTilt: -10, mouthOpen: 0.75, expr: "shock", armL: 138, elbowL: 24, armR: 132, elbowR: 28, legL: 20, kneeL: 26, legR: -18, kneeR: 22, prop: "laptopFire", propX: 12, propY: 4, propRot: 8, propScale: 1.05, propOpacity: 1, fx: "fire", fxIntensity: 1, fxX: 11, fxY: 0, fx2: "exclaim", fx2Intensity: 1, fx2X: -4, fx2Y: 0 },
        { t: 0.46, yaw: 0.42, x: -1.6, y: 0.6, lean: 4, squashX: 1.04, squashY: 0.96, headTilt: 4, pupilX: 0.65, pupilY: 0.15, expr: "deadpan", armL: 18, elbowL: 34, armR: 68, elbowR: 48, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "laptopFire", propX: 12, propY: 5, propRot: 0, propScale: 1, propOpacity: 1, prop2: "marshmallow", prop2Z: "front", prop2X: 8, prop2Y: -4, prop2Rot: -10, prop2Scale: 1.05, prop2Opacity: 1, fx: "fire", fxIntensity: 1, fxX: 11, fxY: 2, fx2Intensity: 0 },
        { t: 0.56, yaw: 0.48, x: -1.4, y: 0.2, lean: 6, headTilt: 7, pupilX: 0.7, pupilY: 0.1, expr: "deadpan", armL: 16, elbowL: 32, armR: 74, elbowR: 42, prop: "laptopFire", propX: 12, propY: 5, propOpacity: 1, prop2: "marshmallow", prop2Z: "front", prop2X: 9.5, prop2Y: -6, prop2Rot: 6, prop2Scale: 1.08, prop2Opacity: 1, fx: "fire", fxIntensity: 0.95, fxX: 11, fxY: 2, fx2: "sparkles", fx2Intensity: 0.7, fx2X: 8, fx2Y: -2 },
        { t: 0.66, yaw: 0.38, x: -1.0, y: -0.6, lean: 2, headTilt: -5, blush: 0.75, expr: "bliss", armL: 22, elbowL: 36, armR: 86, elbowR: 76, prop: "laptopFire", propX: 12, propY: 5, propOpacity: 0.85, prop2: "marshmallow", prop2Z: "front", prop2X: 6, prop2Y: -8, prop2Rot: -16, prop2Scale: 1.05, prop2Opacity: 0.9, fx: "fire", fxIntensity: 0.65, fxX: 11, fxY: 2, fx2: "hearts", fx2Intensity: 0.85, fx2X: 4, fx2Y: -4 },
        { t: 0.77, yaw: 0.46, x: -0.8, y: 0.4, lean: -3, headTilt: -2, expr: "smug", armL: 24, elbowL: 38, armR: 62, elbowR: 48, prop: "extinguisher", propX: 11, propY: 2, propRot: 12, propScale: 1.02, propOpacity: 1, prop2: "marshmallow", prop2Opacity: 0, fx: "smoke", fxIntensity: 1, fxX: 12, fxY: 2, fx2Intensity: 0 },
        { t: 0.88, yaw: 0.12, x: 0, y: -0.8, lean: -2, headTilt: -5, expr: "wink", armL: 34, elbowL: 34, armR: 78, elbowR: 46, prop: "extinguisher", propX: 11, propY: 4, propRot: 0, propOpacity: 0.35, fx: "sparkles", fxIntensity: 0.65, fxX: 0, fxY: -4 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, headTilt: 0, expr: "calm", armL: -8, elbowL: 38, armR: -8, elbowR: 38, prop: "laptop", propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 2. 咖啡升天 — 困到打盹 → 吨吨灌咖啡 → 瞳孔放星光 → 顶着天使光环灵魂升空
      fluidClip("coffee", "咖啡升天", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 12, elbowL: 20, armR: 12, elbowR: 20, prop: "coffee", propX: 12, propY: 5, propOpacity: 0 },
        { t: 0.10, yaw: -0.46, x: -1.4, y: 2.4, lean: -11, squashX: 1.06, squashY: 0.94, headTilt: 14, eyeOpen: 0.25, expr: "sleepy", armL: 6, elbowL: 14, armR: 8, elbowR: 16, legL: 8, kneeL: 28, legR: -8, kneeR: 28, fx: "zzz", fxIntensity: 0.95, fxX: -2, fxY: 2 },
        { t: 0.21, yaw: 0.32, x: 0.6, y: 1.2, lean: 3, headTilt: 5, pupilX: 0.65, eyeOpen: 0.7, expr: "calm", armL: 14, elbowL: 22, armR: 62, elbowR: 56, legL: 0, kneeL: 8, legR: 0, kneeR: 8, prop: "coffee", propX: 11, propY: 3, propScale: 0.95, propOpacity: 1, fx: "zzz", fxIntensity: 0.2, fx2: "steam", fx2Intensity: 0.9, fx2X: 11, fx2Y: -2 },
        { t: 0.32, yaw: 0.44, x: 1.0, y: 0.4, lean: -5, headTilt: -15, expr: "bliss", armL: 18, elbowL: 34, armR: 96, elbowR: 92, prop: "coffee", propX: 7.5, propY: -7.5, propRot: -34, propScale: 1, propOpacity: 1, fx: "steam", fxIntensity: 0.7, fxX: 7, fxY: -6, fx2Intensity: 0 },
        { t: 0.42, yaw: 0.05, x: 0, y: -2.4, lean: 0, squashX: 0.94, squashY: 1.08, headTilt: -4, mouthOpen: 0.45, expr: "starry", armL: 118, elbowL: 26, armR: 122, elbowR: 26, legL: 12, kneeL: 14, legR: -12, kneeR: 14, prop: "coffee", propX: 13, propY: 4, propRot: 0, propOpacity: 0.65, fx: "aura", fxIntensity: 0.9, fx2: "sparkles", fx2Intensity: 0.9 },
        { t: 0.54, yaw: -0.26, x: -2.0, y: -9.8, lean: -5, headTilt: -6, expr: "bliss", armL: 142, elbowL: 18, armR: 142, elbowR: 18, legL: -10, kneeL: 22, legR: 14, kneeR: 16, prop: "coffee", propOpacity: 0, fx: "halo", fxIntensity: 1, fxY: -4, fx2: "sparkles", fx2Intensity: 1, fx2Y: -4 },
        { t: 0.66, yaw: 0.28, x: 2.0, y: -10.4, lean: 5, headTilt: 6, blush: 0.75, expr: "starry", armL: 148, elbowL: 14, armR: 148, elbowR: 14, legL: 14, kneeL: 16, legR: -10, kneeR: 22, fx: "halo", fxIntensity: 1, fxY: -5, fx2: "sparkles", fx2Intensity: 1, fx2Y: -5 },
        { t: 0.77, yaw: 0.14, x: 0.8, y: -5.2, lean: 2, headTilt: 3, expr: "happy", armL: 92, elbowL: 28, armR: 102, elbowR: 28, legL: 4, kneeL: 10, legR: -4, kneeR: 10, prop: "coffee", propX: 12, propY: 2, propOpacity: 0.85, fx: "halo", fxIntensity: 0.6, fxY: -3, fx2: "stars", fx2Intensity: 0.75 },
        { t: 0.88, yaw: -0.06, x: 0, y: 1.0, lean: -2, squashX: 1.07, squashY: 0.93, headTilt: -4, expr: "smug", armL: 24, elbowL: 28, armR: 72, elbowR: 52, legL: 0, kneeL: 12, legR: 0, kneeR: 12, prop: "coffee", propX: 11, propY: 3, propOpacity: 0.75, fx: "stars", fxIntensity: 0.4, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: -8, elbowL: 38, armR: -8, elbowR: 38, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "coffee", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 3. 玄学求通过 — 紧张祈祷 → 转身朝拜服务器神龛 → 全绿通关彩带喷发
      fluidClip("deploy", "玄学求通过", [
        { t: 0.00, yaw: 0, back: 0, x: 0, y: 0, expr: "calm", armL: -8, elbowL: 38, armR: -8, elbowR: 38, prop: "laptop", propX: 0, propY: 6, propOpacity: 0 },
        { t: 0.10, yaw: 0.52, x: -1.2, y: 0.8, lean: 6, headTilt: 6, pupilX: 0.6, expr: "sweat", armL: -14, elbowL: 58, armR: 48, elbowR: 62, prop: "laptop", propX: 11, propY: 5, propScale: 0.95, propOpacity: 1, fx: "sweat", fxIntensity: 0.95 },
        { t: 0.22, yaw: 0.04, x: 0, y: 1.2, lean: 4, headTilt: 9, eyeOpen: 0.15, expr: "bliss", armL: -26, elbowL: 88, armR: -26, elbowR: 88, prop: "laptop", propX: 0, propY: 8, propScale: 0.9, propOpacity: 0.95, fx: "aura", fxIntensity: 0.8, fx2Intensity: 0 },
        { t: 0.34, yaw: 0.78, back: 0.35, x: 1.0, y: 0.4, lean: 2, headTilt: 4, expr: "bliss", armL: 78, elbowL: 42, armR: 78, elbowR: 42, prop: "laptop", propX: 0, propY: 8, propOpacity: 0.4, fx: "aura", fxIntensity: 0.95, fx2: "sparkles", fx2Intensity: 0.5 },
        { t: 0.46, yaw: 0.18, back: 1, x: 0, y: -2.2, lean: -4, headTilt: -6, expr: "starry", armL: 152, elbowL: 16, armR: 152, elbowR: 16, legL: 12, legR: -12, prop: "laptop", propOpacity: 0, fx: "aura", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.56, yaw: -0.78, back: 0.3, x: -1.0, y: -1.2, lean: 3, headTilt: -3, expr: "starry", armL: 122, elbowL: 24, armR: 122, elbowR: 24, prop: "laptopGreen", propX: 0, propY: 4, propScale: 0.85, propOpacity: 0.55, fx: "sparkles", fxIntensity: 0.9 },
        { t: 0.66, yaw: 0, back: 0, x: 0, y: -6.4, lean: -4, squashX: 0.94, squashY: 1.08, headTilt: -6, mouthOpen: 0.55, expr: "starry", armL: 150, elbowL: 18, armR: 150, elbowR: 18, legL: 22, kneeL: 24, legR: -22, kneeR: 24, prop: "laptopGreen", propX: 0, propY: 3, propScale: 1.12, propOpacity: 1, fx: "confetti", fxIntensity: 1, fx2: "check", fx2Intensity: 1 },
        { t: 0.78, yaw: 0.22, back: 0, x: 1.2, y: -2.2, lean: 5, headTilt: 5, expr: "happy", armL: 126, elbowL: 26, armR: 142, elbowR: 22, legL: 8, kneeL: 10, legR: -8, kneeR: 10, prop: "laptopGreen", propX: 2, propY: 4, propRot: 6, propScale: 1.06, propOpacity: 1, fx: "confetti", fxIntensity: 0.9, fx2: "check", fx2Intensity: 0.95 },
        { t: 0.89, yaw: -0.1, x: -0.4, y: 0.8, lean: -2, squashX: 1.05, squashY: 0.95, headTilt: -4, expr: "wink", armL: 38, elbowL: 34, armR: 92, elbowR: 46, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "laptopGreen", propX: 1, propY: 5, propRot: 0, propOpacity: 0.55, fx: "stars", fxIntensity: 0.5, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: -8, elbowL: 38, armR: -8, elbowR: 38, prop: "laptopGreen", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8800 }),

      // 4. 蓝屏魂飞 — 自信敲回车 → 蓝屏石化 → 灵魂小幽灵飘走 → 灵魂猛吸回窍晕乎乎
      fluidClip("bsod", "蓝屏魂飞", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: -8, elbowL: 38, armR: -8, elbowR: 38, prop: "laptop", propX: 10, propY: 5, propOpacity: 0 },
        { t: 0.10, yaw: 0.58, x: -1.0, y: -0.4, lean: 6, headTilt: -5, expr: "smug", armL: -12, elbowL: 54, armR: 108, elbowR: 36, prop: "laptop", propX: 11, propY: 4, propScale: 0.96, propOpacity: 1 },
        { t: 0.19, yaw: 0.42, x: -0.8, y: 1.0, lean: 10, headTilt: 4, expr: "smug", armL: -14, elbowL: 62, armR: 48, elbowR: 54, prop: "laptopBsod", propX: 11, propY: 4.5, propScale: 1, propOpacity: 1 },
        { t: 0.28, yaw: 0.05, x: -2.2, y: -3.6, lean: -11, squashX: 1.08, squashY: 0.92, headTilt: -8, mouthOpen: 0.8, expr: "shock", armL: 126, elbowL: 28, armR: 126, elbowR: 28, legL: 16, legR: -16, prop: "laptopBsod", propX: 0, propY: 6, propScale: 1.08, propOpacity: 1, fx2: "exclaim", fx2Intensity: 1 },
        { t: 0.40, yaw: 0, x: 0, y: 2.6, lean: 3, squashX: 1.05, squashY: 0.94, headTilt: 5, pupilY: -0.4, petrify: 0.88, expr: "deadpan", armL: 8, elbowL: 12, armR: 8, elbowR: 12, legL: 6, kneeL: 34, legR: -6, kneeR: 34, prop: "laptopBsod", propX: 0, propY: 7, propOpacity: 1, fx: "ghost", fxIntensity: 0.85, fxX: -8, fxY: 6, fx2: "sweat", fx2Intensity: 0.8 },
        { t: 0.53, yaw: -0.06, x: 0, y: 3.0, lean: 4, headTilt: 7, pupilX: 0.35, pupilY: -0.75, petrify: 0.95, expr: "deadpan", armL: 6, elbowL: 10, armR: 6, elbowR: 10, legL: 6, kneeL: 38, legR: -6, kneeR: 38, prop: "laptopBsod", propX: 0, propY: 7, propOpacity: 1, fx: "ghost", fxIntensity: 1, fxX: 2, fxY: -4, fx2: "sweat", fx2Intensity: 0.9 },
        { t: 0.65, yaw: 0.06, x: 0, y: 2.8, lean: 3, headTilt: 3, pupilX: 0.55, pupilY: -0.85, petrify: 0.92, expr: "deadpan", armL: 6, elbowL: 10, armR: 6, elbowR: 10, legL: 6, kneeL: 36, legR: -6, kneeR: 36, prop: "laptopBsod", propX: 0, propY: 7, propOpacity: 0.95, fx: "ghost", fxIntensity: 1, fxX: 5, fxY: -8, fx2: "sweat", fx2Intensity: 0.7 },
        { t: 0.76, yaw: 0, x: 0, y: -1.4, lean: -6, squashX: 0.94, squashY: 1.07, headTilt: -12, petrify: 0.15, expr: "dizzy", armL: 76, elbowL: 48, armR: 76, elbowR: 48, legL: 0, kneeL: 8, legR: 0, kneeR: 8, prop: "laptop", propX: 0, propY: 6, propOpacity: 0.85, fx: "ghost", fxIntensity: 0.3, fxX: -6, fxY: 4, fx2Intensity: 0 },
        { t: 0.87, yaw: 0.12, x: 0.5, y: 0.6, lean: 4, headTilt: 8, petrify: 0, expr: "sweat", armL: 24, elbowL: 34, armR: 82, elbowR: 78, prop: "laptop", propX: 0, propY: 6, propOpacity: 0.5, fx: "sweat", fxIntensity: 0.85 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, petrify: 0, expr: "calm", armL: -8, elbowL: 38, armR: -8, elbowR: 38, prop: "laptop", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 5. 橡皮鸭捉虫 — 认真请教小黄鸭 → 灵光乍现 → 左右包抄鸭鸭一敲爆彩星
      fluidClip("debug", "橡皮鸭捉虫", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: -8, elbowL: 38, armR: -8, elbowR: 38, prop: "duck", propX: -12, propY: 3, propOpacity: 0 },
        { t: 0.11, yaw: -0.60, x: 1.4, y: 0.6, lean: -6, headTilt: -6, pupilX: -0.65, pupilY: 0.1, expr: "calm", armL: 62, elbowL: 58, armR: 18, elbowR: 30, prop: "duck", propX: -12, propY: 2, propRot: 6, propScale: 0.96, propOpacity: 1, fx: "question", fxIntensity: 0.9, fxX: -24, fxY: 2 },
        { t: 0.23, yaw: -0.52, x: 1.0, y: -2.6, lean: -3, headTilt: -10, pupilX: -0.4, pupilY: -0.5, expr: "shock", armL: 86, elbowL: 48, armR: 42, elbowR: 42, prop: "duck", propX: -12, propY: -2, propRot: -8, propScale: 1.05, propOpacity: 1, fx: "lightbulb", fxIntensity: 1, fxY: -1, fx2: "sparkles", fx2Intensity: 0.6 },
        { t: 0.36, yaw: 0.12, x: -0.5, y: -1.4, lean: 5, headTilt: 4, expr: "smug", armL: 45, elbowL: 38, armR: 122, elbowR: 36, legL: -14, kneeL: 16, legR: 14, kneeR: 14, prop: "duck", propX: 6, propY: -10, propRot: -18, propScale: 1.08, propOpacity: 1, fx: "lightbulb", fxIntensity: 0.35, fx2: "sparkles", fx2Intensity: 0.7 },
        { t: 0.48, yaw: 0.72, x: 3.2, y: -2.2, lean: -7, headTilt: -5, expr: "angry", armL: 34, elbowL: 32, armR: 148, elbowR: 26, legL: 22, kneeL: 20, legR: -22, kneeR: 18, prop: "duck", propX: 11, propY: -13, propRot: -28, propScale: 1.12, propOpacity: 1, fx: "sparkles", fxIntensity: 0.8, fxX: 10, fxY: -4, fx2Intensity: 0 },
        { t: 0.59, yaw: 0.66, x: 4.0, y: 1.4, lean: 14, squashX: 1.08, squashY: 0.92, headTilt: 8, expr: "starry", armL: 26, elbowL: 28, armR: 56, elbowR: 38, legL: 18, kneeL: 26, legR: -18, kneeR: 18, prop: "duck", propX: 14, propY: 4, propRot: 24, propScale: 1.16, propOpacity: 1, fx: "sparkles", fxIntensity: 1, fxX: 14, fxY: 6, fx2: "check", fx2Intensity: 1 },
        { t: 0.72, yaw: 0.08, x: 0.6, y: -3.2, lean: -3, headTilt: -6, blush: 0.7, expr: "happy", armL: 86, elbowL: 58, armR: 86, elbowR: 58, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "duck", propX: 0, propY: 1, propRot: -6, propScale: 1.12, propOpacity: 1, fx: "sparkles", fxIntensity: 0.9, fx2: "hearts", fx2Intensity: 0.95 },
        { t: 0.85, yaw: -0.14, x: -0.4, y: 0.2, lean: -3, headTilt: 5, expr: "wink", armL: 48, elbowL: 52, armR: 72, elbowR: 56, prop: "duck", propX: -2, propY: 2, propRot: 6, propScale: 1.04, propOpacity: 0.8, fx: "hearts", fxIntensity: 0.6, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: -8, elbowL: 38, armR: -8, elbowR: 38, prop: "duck", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),
    ],
  });
}

// ============================================================================
// 2. 医生 (doctor, female) — 听诊蹦迪 / 天书狂草 / 巨型糖丸 / 爱之电击 / 续命吊瓶
// ============================================================================
function createDoctor() {
  return makeChibiRole({
    id: "doctor",
    name: "医生",
    gender: "female",
    spec: {
      skin: "fair",
      hairStyle: "ponytail",
      hairColor: "#5c3627",
      hairHi: "#96614a",
      coat: "labcoat",
      hatKind: "nurse",
      torsoDetail: "stethoscope",
      legs: "skirt",
      boots: "shoes",
    },
    idlePose: {
      armL: 16,
      elbowL: 24,
      armR: 16,
      elbowR: 24,
      blush: 0.55,
    },
    animations: [
      // 1. 听诊蹦迪 — 认真听诊 → 律动心跳响起 → 忍不住跟着蹦迪摇摆 → 害羞捂脸眨眼
      fluidClip("heartbeat", "听诊蹦迪", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 24, armR: 16, elbowR: 24 },
        { t: 0.11, yaw: 0.56, x: 1.0, y: 0.8, lean: 9, headTilt: 8, pupilX: 0.65, expr: "calm", armL: 20, elbowL: 34, armR: 72, elbowR: 52, fx: "notes", fxIntensity: 0.45, fxX: 6, fxY: 2 },
        { t: 0.21, yaw: 0.22, x: 0, y: -2.8, lean: -5, hatLift: -2.2, hatTilt: -8, mouthOpen: 0.55, expr: "shock", armL: 92, elbowL: 42, armR: 98, elbowR: 38, fx: "musicbars", fxIntensity: 0.95, fx2: "hearts", fx2Intensity: 0.8 },
        { t: 0.34, yaw: -0.45, x: -3.2, y: -3.6, lean: -11, headTilt: -10, hatTilt: -10, expr: "happy", armL: 142, elbowL: 28, armR: 58, elbowR: 68, legL: 20, kneeL: 22, legR: -14, kneeR: 14, fx: "musicbars", fxIntensity: 1, fx2: "hearts", fx2Intensity: 1 },
        { t: 0.46, yaw: 0.02, x: 0, y: 1.2, lean: 0, squashX: 1.06, squashY: 0.94, headTilt: 4, expr: "happy", armL: 82, elbowL: 64, armR: 82, elbowR: 64, legL: 6, kneeL: 20, legR: -6, kneeR: 20, fx: "musicbars", fxIntensity: 1, fx2: "notes", fx2Intensity: 1 },
        { t: 0.58, yaw: 0.48, x: 3.2, y: -3.8, lean: 11, headTilt: 10, hatTilt: 10, blush: 0.8, expr: "bliss", armL: 58, elbowL: 68, armR: 142, elbowR: 28, legL: -14, kneeL: 14, legR: 20, kneeR: 22, fx: "musicbars", fxIntensity: 1, fx2: "hearts", fx2Intensity: 1 },
        { t: 0.70, yaw: -0.32, x: -2.0, y: -2.6, lean: -8, headTilt: -8, blush: 0.85, expr: "starry", armL: 132, elbowL: 34, armR: 72, elbowR: 58, legL: 12, kneeL: 14, legR: -12, kneeR: 14, fx: "notes", fxIntensity: 0.9, fx2: "hearts", fx2Intensity: 0.95 },
        { t: 0.82, yaw: 0.08, x: 0, y: 0.5, lean: 2, headTilt: 7, blush: 0.95, expr: "wink", armL: -14, elbowL: 86, armR: -14, elbowR: 86, legL: 0, kneeL: 0, legR: 0, kneeR: 0, fx: "hearts", fxIntensity: 0.7, fx2: "sparkles", fx2Intensity: 0.6 },
        { t: 0.92, yaw: -0.04, x: 0, y: 0, lean: -1, headTilt: -3, expr: "happy", armL: 24, elbowL: 32, armR: 48, elbowR: 46, fx: "sparkles", fxIntensity: 0.3, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, hatTilt: 0, expr: "calm", armL: 16, elbowL: 24, armR: 16, elbowR: 24, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 2. 天书狂草 — 提笔凝神 → 龙飞凤舞狂草 → 展开闪光天书处方 → 得意盖绿勾
      fluidClip("chart", "天书狂草", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 24, armR: 16, elbowR: 24, prop: "clipboard", propX: 11, propY: 4, propOpacity: 0 },
        { t: 0.10, yaw: 0.54, x: -1.2, y: 0.4, lean: 5, headTilt: 5, pupilX: 0.6, pupilY: 0.2, expr: "calm", armL: -10, elbowL: 58, armR: 72, elbowR: 62, prop: "clipboard", propX: 11, propY: 3, propScale: 0.95, propOpacity: 1 },
        { t: 0.22, yaw: 0.62, x: -1.4, y: 0.8, lean: 8, headTilt: 8, expr: "smug", armL: -12, elbowL: 60, armR: 108, elbowR: 48, prop: "clipboard", propX: 11, propY: 2.5, propRot: -6, propOpacity: 1, fx: "sparkles", fxIntensity: 0.75, fxX: 10, fxY: 2 },
        { t: 0.34, yaw: 0.56, x: -1.0, y: 0.2, lean: 5, headTilt: 3, expr: "smug", armL: -10, elbowL: 58, armR: 54, elbowR: 84, prop: "clipboard", propX: 11, propY: 3.5, propRot: 8, propOpacity: 1, fx: "sparkles", fxIntensity: 0.95, fxX: 10, fxY: 0 },
        { t: 0.46, yaw: 0.48, x: -0.6, y: -1.0, lean: -3, headTilt: -5, expr: "starry", armL: 24, elbowL: 42, armR: 128, elbowR: 32, prop: "chartScroll", propX: 8, propY: 1, propRot: -10, propScale: 1.05, propOpacity: 1, fx: "aura", fxIntensity: 0.8, fx2: "sparkles", fx2Intensity: 0.9 },
        { t: 0.59, yaw: -0.06, x: 0, y: -1.8, lean: -3, headTilt: -6, expr: "starry", armL: 48, elbowL: 56, armR: 48, elbowR: 56, prop: "chartScroll", propX: 0, propY: 2, propRot: 4, propScale: 1.18, propOpacity: 1, fx: "aura", fxIntensity: 1, fx2: "question", fx2Intensity: 1, fx2X: 2, fx2Y: 0 },
        { t: 0.72, yaw: 0.14, x: 0.8, y: -1.0, lean: 4, headTilt: 6, expr: "smug", armL: 52, elbowL: 52, armR: 52, elbowR: 52, prop: "chartScroll", propX: 1, propY: 2.5, propRot: -4, propScale: 1.16, propOpacity: 1, fx: "sparkles", fxIntensity: 0.9, fx2: "question", fx2Intensity: 0.9, fx2X: 3, fx2Y: -2 },
        { t: 0.84, yaw: 0.04, x: 0, y: -0.4, lean: 0, headTilt: -4, expr: "wink", armL: 26, elbowL: 34, armR: 118, elbowR: 34, prop: "chartScroll", propX: 0, propY: 4, propRot: 0, propScale: 1, propOpacity: 0.6, fx: "check", fxIntensity: 1, fx2Intensity: 0 },
        { t: 0.93, yaw: 0, x: 0, y: 0.3, lean: 0, headTilt: 0, expr: "happy", armL: 18, elbowL: 26, armR: 42, elbowR: 36, prop: "chartScroll", propOpacity: 0.15, fx: "check", fxIntensity: 0.3 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, headTilt: 0, expr: "calm", armL: 16, elbowL: 24, armR: 16, elbowR: 24, prop: "chartScroll", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8000 }),

      // 3. 巨型糖丸 — 深蹲蓄力 → 举起巨型彩虹胶囊 → 得意炫耀 → 啵地爆成满天治愈爱心
      fluidClip("remedy", "巨型糖丸", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 24, armR: 16, elbowR: 24, prop: "giantPill", propX: 0, propY: 8, propScale: 0.6, propOpacity: 0 },
        { t: 0.13, yaw: 0.35, x: 0, y: 3.4, lean: 8, squashX: 1.09, squashY: 0.91, headTilt: 8, expr: "sweat", armL: -18, elbowL: 52, armR: -18, elbowR: 52, legL: 12, kneeL: 44, legR: -12, kneeR: 44, prop: "giantPill", propX: 2, propY: 8, propScale: 0.85, propOpacity: 0.85, fx: "sweat", fxIntensity: 0.9 },
        { t: 0.25, yaw: 0.10, x: 0, y: 1.8, lean: 2, squashX: 1.05, squashY: 0.95, headTilt: 2, expr: "angry", armL: 62, elbowL: 54, armR: 62, elbowR: 54, legL: 10, kneeL: 28, legR: -10, kneeR: 28, prop: "giantPill", propX: 0, propY: -4, propRot: -12, propScale: 1.1, propOpacity: 1, fx: "sweat", fxIntensity: 0.35 },
        { t: 0.37, yaw: -0.18, x: -0.8, y: -3.2, lean: -4, squashX: 0.94, squashY: 1.07, headTilt: -7, hatLift: -2.0, expr: "starry", armL: 152, elbowL: 16, armR: 152, elbowR: 16, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "giantPill", propX: 0, propY: -22, propRot: -8, propScale: 1.28, propOpacity: 1, fx: "sparkles", fxIntensity: 0.95, fxY: -10 },
        { t: 0.50, yaw: 0.34, x: 1.2, y: -2.2, lean: 5, headTilt: 6, hatLift: -1.0, expr: "happy", armL: 146, elbowL: 20, armR: 146, elbowR: 20, prop: "giantPill", propX: 1, propY: -21, propRot: 12, propScale: 1.32, propOpacity: 1, fx: "sparkles", fxIntensity: 1, fxY: -8, fx2: "stars", fx2Intensity: 0.85 },
        { t: 0.62, yaw: -0.22, x: -0.8, y: -2.6, lean: -4, headTilt: -5, expr: "starry", armL: 150, elbowL: 18, armR: 150, elbowR: 18, prop: "giantPill", propX: 0, propY: -23, propRot: -10, propScale: 1.38, propOpacity: 1, fx: "sparkles", fxIntensity: 1, fxY: -10, fx2: "stars", fx2Intensity: 1 },
        { t: 0.72, yaw: 0, x: 0, y: -5.4, lean: 0, squashX: 0.95, squashY: 1.06, headTilt: -6, blush: 0.8, expr: "bliss", armL: 132, elbowL: 24, armR: 132, elbowR: 24, legL: 16, kneeL: 18, legR: -16, kneeR: 18, prop: "giantPill", propX: 0, propY: -26, propScale: 0.2, propOpacity: 0, fx: "hearts", fxIntensity: 1, fxY: -6, fx2: "stars", fx2Intensity: 1, fx2Y: -4 },
        { t: 0.85, yaw: 0.12, x: 0.5, y: 0.8, lean: 2, squashX: 1.05, squashY: 0.95, headTilt: 5, expr: "wink", armL: 34, elbowL: 36, armR: 96, elbowR: 48, legL: 0, kneeL: 0, legR: 0, kneeR: 0, fx: "hearts", fxIntensity: 0.65, fx2: "sparkles", fx2Intensity: 0.5 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 16, elbowL: 24, armR: 16, elbowR: 24, prop: "giantPill", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 4. 爱之电击 — 发现蔫掉小花 → 摩擦电极板充电 → 温柔一电 → 爆开巨型向日葵冒爱心眼
      fluidClip("defib", "爱之电击", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 24, armR: 16, elbowR: 24, prop2: "wiltFlower", prop2Z: "front", prop2X: -14, prop2Y: 7, prop2Opacity: 0 },
        { t: 0.12, yaw: -0.58, x: 1.8, y: 2.0, lean: -9, headTilt: -8, pupilX: -0.65, pupilY: 0.45, expr: "sweat", armL: 48, elbowL: 48, armR: 18, elbowR: 32, legL: 8, kneeL: 24, legR: -8, kneeR: 24, prop2: "wiltFlower", prop2Z: "front", prop2X: -14, prop2Y: 6, prop2Scale: 0.95, prop2Opacity: 1, fx: "sweat", fxIntensity: 0.85 },
        { t: 0.25, yaw: 0.06, x: 0.5, y: 0.2, lean: 0, headTilt: 3, expr: "smug", armL: -18, elbowL: 72, armR: -18, elbowR: 72, legL: 12, kneeL: 10, legR: -12, kneeR: 10, prop: "defib", propX: 0, propY: 3, propScale: 0.96, propOpacity: 1, prop2: "wiltFlower", prop2Z: "front", prop2X: -15, prop2Y: 7, prop2Opacity: 1, fx: "zap", fxIntensity: 0.75, fxY: 6 },
        { t: 0.36, yaw: -0.10, x: 0.8, y: -1.4, lean: -3, squashX: 0.96, squashY: 1.05, headTilt: -5, expr: "smug", armL: 72, elbowL: 46, armR: 72, elbowR: 46, prop: "defib", propX: 0, propY: -1, propRot: 12, propScale: 1.08, propOpacity: 1, prop2: "wiltFlower", prop2Z: "front", prop2X: -15, prop2Y: 7, prop2Opacity: 1, fx: "zap", fxIntensity: 1, fxY: 2 },
        { t: 0.47, yaw: -0.50, x: 1.5, y: 1.0, lean: -11, squashX: 1.06, squashY: 0.94, mouthOpen: 0.65, expr: "angry", armL: 64, elbowL: 34, armR: 32, elbowR: 52, legL: 18, kneeL: 22, legR: -16, kneeR: 16, prop: "defib", propX: -9, propY: 3, propRot: -18, propOpacity: 1, prop2: "wiltFlower", prop2Z: "front", prop2X: -15, prop2Y: 6, prop2Opacity: 0.7, fx: "zap", fxIntensity: 1, fxX: -10, fxY: 4, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.58, yaw: -0.22, x: 2.2, y: -4.2, lean: 5, hatLift: -2.2, blush: 0.85, expr: "heart", armL: 126, elbowL: 26, armR: 136, elbowR: 26, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "defib", propOpacity: 0, prop2: "sunflower", prop2Z: "front", prop2X: -13, prop2Y: -1, prop2Rot: -6, prop2Scale: 1.28, prop2Opacity: 1, fx: "sparkles", fxIntensity: 1, fx2: "hearts", fx2Intensity: 1 },
        { t: 0.72, yaw: -0.32, x: 2.4, y: -1.4, lean: -4, headTilt: -8, pupilX: -0.6, blush: 0.9, expr: "heart", armL: 88, elbowL: 58, armR: 108, elbowR: 54, prop2: "sunflower", prop2Z: "front", prop2X: -13, prop2Y: -2, prop2Rot: 7, prop2Scale: 1.32, prop2Opacity: 1, fx: "petals", fxIntensity: 0.9, fx2: "hearts", fx2Intensity: 1 },
        { t: 0.86, yaw: -0.08, x: 0.8, y: 0.2, lean: 2, headTilt: 5, expr: "bliss", armL: 42, elbowL: 44, armR: 62, elbowR: 48, prop2: "sunflower", prop2Z: "front", prop2X: -13, prop2Y: 1, prop2Rot: 0, prop2Scale: 1.08, prop2Opacity: 0.55, fx: "hearts", fxIntensity: 0.5, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 16, elbowL: 24, armR: 16, elbowR: 24, prop: "defib", propOpacity: 0, prop2: "sunflower", prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 5. 续命吊瓶 — 背面疲惫拖步 → 转正挂上绿光吊瓶 → 瞬间满血弹跳飞起
      fluidClip("coffee_iv", "续命吊瓶", [
        { t: 0.00, yaw: 0, back: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 24, armR: 16, elbowR: 24, prop2: "ivStand", prop2Z: "back", prop2X: 14, prop2Y: -2, prop2Opacity: 0 },
        { t: 0.12, yaw: -0.82, back: 0.55, x: -1.5, y: 2.2, lean: 7, headTilt: 10, expr: "sleepy", armL: 8, elbowL: 14, armR: 26, elbowR: 32, legL: -12, kneeL: 26, legR: 10, kneeR: 22, prop2: "ivStand", prop2Z: "back", prop2X: 14, prop2Y: -2, prop2Opacity: 1, fx: "zzz", fxIntensity: 0.85 },
        { t: 0.24, yaw: -0.22, back: 1, x: -0.6, y: 2.6, lean: 9, headTilt: 12, expr: "sleepy", armL: 6, elbowL: 12, armR: 28, elbowR: 34, legL: 10, kneeL: 28, legR: -10, kneeR: 26, prop2: "ivStand", prop2Z: "back", prop2X: 14, prop2Y: -2, prop2Opacity: 1, fx: "zzz", fxIntensity: 0.95 },
        { t: 0.36, yaw: 0.72, back: 0.25, x: 0.6, y: 1.4, lean: 4, headTilt: 11, expr: "dizzy", armL: 14, elbowL: 22, armR: 48, elbowR: 48, legL: 0, kneeL: 14, legR: 0, kneeR: 14, prop2: "ivStand", prop2Z: "back", prop2X: 14, prop2Y: -2, prop2Opacity: 1, fx: "zzz", fxIntensity: 0.25, fx2: "aura", fx2Intensity: 0.5 },
        { t: 0.48, yaw: 0.08, back: 0, x: 0, y: -1.2, lean: -2, squashX: 0.96, squashY: 1.05, headTilt: -3, expr: "starry", armL: 84, elbowL: 36, armR: 84, elbowR: 36, prop2: "ivStand", prop2Z: "back", prop2X: 14, prop2Y: -2, prop2Opacity: 1, fx: "aura", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.9 },
        { t: 0.60, yaw: -0.18, back: 0, x: -1.2, y: -8.6, lean: -5, headTilt: -8, hatLift: -2.4, blush: 0.8, expr: "bliss", armL: 148, elbowL: 18, armR: 148, elbowR: 18, legL: 18, kneeL: 24, legR: -18, kneeR: 20, prop2: "ivStand", prop2Z: "back", prop2X: 14, prop2Y: -4, prop2Opacity: 1, fx: "halo", fxIntensity: 1, fxY: -3, fx2: "sparkles", fx2Intensity: 1 },
        { t: 0.73, yaw: 0.20, back: 0, x: 1.2, y: -6.8, lean: 5, headTilt: 6, hatLift: -1.2, expr: "starry", armL: 138, elbowL: 24, armR: 138, elbowR: 24, legL: -14, kneeL: 20, legR: 16, kneeR: 22, prop2: "ivStand", prop2Z: "back", prop2X: 14, prop2Y: -3, prop2Opacity: 1, fx: "stars", fxIntensity: 1, fx2: "hearts", fx2Intensity: 0.95 },
        { t: 0.86, yaw: 0.04, back: 0, x: 0, y: 0.8, lean: 0, squashX: 1.06, squashY: 0.94, headTilt: -4, expr: "happy", armL: 98, elbowL: 94, armR: 98, elbowR: 94, legL: 10, kneeL: 0, legR: -10, kneeR: 0, prop2: "ivStand", prop2Z: "back", prop2X: 14, prop2Y: -2, prop2Opacity: 0.55, fx: "check", fxIntensity: 0.9, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 16, elbowL: 24, armR: 16, elbowR: 24, legL: 0, legR: 0, prop2: "ivStand", prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),
    ],
  });
}

// ============================================================================
// 3. 厨师 (chef, male) — 颠锅炒星星 / 撒盐撒出雪 / 中华小当家 / 无影雕萝卜 / 帽里藏小猫
// ============================================================================
function createChef() {
  return makeChibiRole({
    id: "chef",
    name: "厨师",
    gender: "male",
    spec: {
      skin: "warm",
      hairStyle: "short",
      hairColor: "#38231a",
      hairHi: "#6e4937",
      coat: "chef",
      hatKind: "chef",
      beardKind: "mustache",
      legs: "pants",
      boots: "boots",
    },
    idlePose: {
      armL: 16,
      elbowL: 22,
      armR: 22,
      elbowR: 30,
    },
    animations: [
      // 1. 颠锅炒星星 — 侧面扎马步烈焰颠锅 → 接住天降流星 → 转正面端出金光星盘
      fluidClip("wok", "颠锅炒星星", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 22, armR: 22, elbowR: 30, prop: "wok", propX: 12, propY: 5, propOpacity: 0 },
        { t: 0.11, yaw: 0.66, x: -1.8, y: 2.4, lean: 8, squashX: 1.07, squashY: 0.93, headTilt: 5, pupilX: 0.65, expr: "calm", armL: 18, elbowL: 34, armR: 48, elbowR: 42, legL: 16, kneeL: 30, legR: -16, kneeR: 30, prop: "wok", propX: 13, propY: 5, propRot: 8, propScale: 1, propOpacity: 1 },
        { t: 0.24, yaw: 0.72, x: -2.2, y: -3.2, lean: -8, squashX: 0.94, squashY: 1.07, headTilt: -10, hatLift: -2.0, hatTilt: -8, mouthOpen: 0.6, expr: "angry", armL: 78, elbowL: 36, armR: 132, elbowR: 28, legL: 18, kneeL: 12, legR: -18, kneeR: 12, prop: "wok", propX: 12, propY: -5, propRot: -26, propScale: 1.08, propOpacity: 1, fx: "fire", fxIntensity: 1, fxX: 13, fxY: 4, fx2: "stars", fx2Intensity: 0.5, fx2X: 8, fx2Y: -8 },
        { t: 0.37, yaw: 0.62, x: -1.4, y: -4.8, lean: -6, headTilt: -14, pupilX: 0.55, pupilY: -0.8, hatLift: -2.5, expr: "starry", armL: 92, elbowL: 32, armR: 142, elbowR: 22, legL: 12, kneeL: 16, legR: -12, kneeR: 16, prop: "wok", propX: 11, propY: -7, propRot: -18, propScale: 1.1, propOpacity: 1, fx: "fire", fxIntensity: 0.85, fxX: 12, fxY: 2, fx2: "stars", fx2Intensity: 1, fx2X: 10, fx2Y: -6 },
        { t: 0.50, yaw: 0.56, x: -1.0, y: 1.8, lean: 6, squashX: 1.08, squashY: 0.92, headTilt: 3, expr: "smug", armL: 38, elbowL: 42, armR: 68, elbowR: 48, legL: 14, kneeL: 28, legR: -14, kneeR: 28, prop: "wok", propX: 13, propY: 3, propRot: 10, propScale: 1.06, propOpacity: 1, fx: "sparkles", fxIntensity: 1, fxX: 12, fxY: 0, fx2: "stars", fx2Intensity: 0.9, fx2X: 12, fx2Y: 2 },
        { t: 0.62, yaw: 0.14, x: 0, y: -1.2, lean: -3, headTilt: -4, expr: "bliss", armL: 52, elbowL: 48, armR: 68, elbowR: 52, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "plate", propX: 2, propY: 2, propRot: -4, propScale: 1.15, propOpacity: 1, fx: "sparkles", fxIntensity: 1, fx2: "stars", fx2Intensity: 1 },
        { t: 0.76, yaw: -0.14, x: 0.5, y: -1.8, lean: 3, headTilt: 5, blush: 0.7, expr: "happy", armL: 58, elbowL: 46, armR: 118, elbowR: 44, prop: "plate", propX: 0, propY: 1.5, propRot: 4, propScale: 1.18, propOpacity: 1, fx: "sparkles", fxIntensity: 0.95, fx2: "hearts", fx2Intensity: 0.85 },
        { t: 0.89, yaw: 0.04, x: 0, y: 0.4, lean: 0, headTilt: -3, expr: "wink", armL: 26, elbowL: 30, armR: 64, elbowR: 44, prop: "plate", propX: 0, propY: 3, propRot: 0, propScale: 1, propOpacity: 0.5, fx: "stars", fxIntensity: 0.4, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, hatTilt: 0, expr: "calm", armL: 16, elbowL: 22, armR: 22, elbowR: 30, prop: "plate", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 2. 撒盐撒出雪 — 招牌起范撒盐 → 盐花变大雪 → 帽顶积雪+盘里堆出小雪人淡定眨眼
      fluidClip("salt", "撒盐撒出雪", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 22, armR: 22, elbowR: 30, prop: "plate", propX: 12, propY: 7, propOpacity: 0 },
        { t: 0.12, yaw: 0.72, x: -1.5, y: 0.2, lean: -6, headTilt: -10, pupilX: 0.6, expr: "smug", armL: 14, elbowL: 26, armR: 128, elbowR: 88, prop: "plate", propX: 13, propY: 7, propScale: 0.96, propOpacity: 1 },
        { t: 0.24, yaw: 0.76, x: -1.8, y: -0.6, lean: -8, headTilt: -12, expr: "smug", armL: 18, elbowL: 30, armR: 142, elbowR: 72, prop: "plate", propX: 13, propY: 7, propOpacity: 1, fx: "sparkles", fxIntensity: 0.9, fxX: 12, fxY: -2 },
        { t: 0.36, yaw: 0.62, x: -1.0, y: 0.4, lean: -4, headTilt: -8, expr: "bliss", armL: 22, elbowL: 34, armR: 122, elbowR: 94, prop: "plate", propX: 13, propY: 7, propOpacity: 1, fx: "snow", fxIntensity: 0.85, fx2: "sparkles", fx2Intensity: 0.8 },
        { t: 0.49, yaw: 0.14, x: 0, y: -0.8, lean: 2, headTilt: -4, expr: "happy", armL: 62, elbowL: 42, armR: 136, elbowR: 78, prop: "plate", propX: 12, propY: 7, propOpacity: 0.85, prop2: "cloud", prop2Z: "front", prop2X: 0, prop2Y: -25, prop2Scale: 1.05, prop2Opacity: 1, fx: "snow", fxIntensity: 1, fx2Intensity: 0 },
        { t: 0.62, yaw: -0.06, x: 0, y: 0.8, lean: 0, squashX: 1.04, squashY: 0.96, headTilt: 0, pupilX: 0.65, pupilY: -0.3, expr: "deadpan", headStyle: "sugar", armL: 16, elbowL: 20, armR: 16, elbowR: 20, prop: "snowman", propX: 13, propY: 5, propScale: 1.06, propOpacity: 1, prop2: "cloud", prop2Z: "front", prop2X: 2, prop2Y: -25, prop2Opacity: 0.8, fx: "snow", fxIntensity: 0.95 },
        { t: 0.75, yaw: 0.08, x: 0, y: 1.0, lean: 2, headTilt: 4, pupilX: 0.7, pupilY: 0.2, expr: "deadpan", headStyle: "sugar", armL: 14, elbowL: 18, armR: 14, elbowR: 18, prop: "snowman", propX: 13, propY: 5, propRot: 4, propScale: 1.08, propOpacity: 1, prop2: "cloud", prop2Opacity: 0, fx: "snow", fxIntensity: 0.65 },
        { t: 0.87, yaw: 0, x: 0, y: 0, lean: -2, headTilt: -5, expr: "sweat", headStyle: "sugar", armL: 32, elbowL: 34, armR: 112, elbowR: 74, prop: "snowman", propX: 13, propY: 6, propOpacity: 0.45, fx: "sweat", fxIntensity: 0.8 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", headStyle: "", armL: 16, elbowL: 22, armR: 22, elbowR: 30, prop: "snowman", propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 3. 中华小当家 — 背面神秘揭盖 → 转正面彩虹金光爆发 → 陶醉浮空发光 → 优雅鞠躬献盘
      fluidClip("taste", "中华小当家", [
        { t: 0.00, yaw: 0, back: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 22, armR: 22, elbowR: 30, prop: "lid", propX: 0, propY: 5, propOpacity: 0 },
        { t: 0.13, yaw: 0.82, back: 0.55, x: 1.0, y: 0.5, lean: 4, expr: "calm", armL: 26, elbowL: 34, armR: 68, elbowR: 46, prop: "lid", propX: 4, propY: 4, propOpacity: 0.85, fx: "sparkles", fxIntensity: 0.4 },
        { t: 0.25, yaw: 0.12, back: 1, x: 0, y: 0.8, lean: 5, expr: "calm", armL: 34, elbowL: 38, armR: 84, elbowR: 42, prop: "lid", propX: 0, propY: 2, propOpacity: 0.9, fx: "aura", fxIntensity: 0.7 },
        { t: 0.37, yaw: -0.78, back: 0.25, x: -1.0, y: -1.6, lean: -4, headTilt: -5, expr: "shock", armL: 78, elbowL: 34, armR: 146, elbowR: 20, prop: "lid", propX: 8, propY: -14, propRot: 18, propScale: 1.05, propOpacity: 1, fx: "rainbow", fxIntensity: 0.85, fx2: "sparkles", fx2Intensity: 0.8 },
        { t: 0.49, yaw: 0, back: 0, x: 0, y: -6.8, lean: -4, squashX: 0.95, squashY: 1.07, headTilt: -8, hatLift: -2.4, expr: "starry", armL: 142, elbowL: 20, armR: 152, elbowR: 18, legL: 14, kneeL: 16, legR: -14, kneeR: 16, prop: "lid", propX: 12, propY: -18, propRot: 28, propOpacity: 0.55, fx: "rainbow", fxIntensity: 1, fx2: "halo", fx2Intensity: 1, fx2Y: -4 },
        { t: 0.63, yaw: 0.22, back: 0, x: 1.5, y: -8.2, lean: 5, headTilt: 6, hatLift: -1.6, blush: 0.8, expr: "bliss", armL: 146, elbowL: 16, armR: 146, elbowR: 16, legL: -10, kneeL: 18, legR: 12, kneeR: 18, prop: "lid", propOpacity: 0, fx: "rainbow", fxIntensity: 1, fx2: "halo", fx2Intensity: 1, fx2Y: -5 },
        { t: 0.76, yaw: -0.14, back: 0, x: -0.8, y: -2.6, lean: -2, headTilt: -3, expr: "happy", armL: 58, elbowL: 48, armR: 68, elbowR: 50, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "plate", propX: 0, propY: 2, propScale: 1.15, propOpacity: 1, fx: "stars", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.9 },
        { t: 0.88, yaw: 0, back: 0, x: 0, y: 0.8, lean: 10, headTilt: 10, expr: "happy", armL: 42, elbowL: 42, armR: 42, elbowR: 42, prop: "plate", propX: 0, propY: 3, propScale: 1.08, propOpacity: 0.75, fx: "stars", fxIntensity: 0.45, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 16, elbowL: 22, armR: 22, elbowR: 30, prop: "plate", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 4. 无影雕萝卜 — 侧面凝神挥刀 → 流畅左转收刀 → 正面秀出萌萌萝卜鸭飞吻
      fluidClip("chop", "无影雕萝卜", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 22, armR: 22, elbowR: 30, prop: "knife", propX: 12, propY: 2, propOpacity: 0 },
        { t: 0.11, yaw: 0.62, x: -1.4, y: 0.8, lean: 6, headTilt: 5, pupilX: 0.65, expr: "calm", armL: 24, elbowL: 42, armR: 112, elbowR: 36, prop: "knife", propX: 13, propY: -2, propRot: -24, propScale: 1, propOpacity: 1, prop2: "carrot", prop2Z: "front", prop2X: 14, prop2Y: 8, prop2Scale: 0.95, prop2Opacity: 1 },
        { t: 0.22, yaw: 0.66, x: -1.0, y: 1.4, lean: 11, headTilt: 7, expr: "glint", armL: 22, elbowL: 46, armR: 54, elbowR: 48, prop: "knife", propX: 14, propY: 5, propRot: 22, propOpacity: 1, prop2: "carrot", prop2Z: "front", prop2X: 14, prop2Y: 8, prop2Opacity: 1, fx: "glint", fxIntensity: 1, fxX: 10, fxY: 4, fx2: "sparkles", fx2Intensity: 0.8 },
        { t: 0.34, yaw: 0.56, x: -1.2, y: -0.6, lean: 3, headTilt: -3, expr: "glint", armL: 28, elbowL: 38, armR: 126, elbowR: 28, prop: "knife", propX: 12, propY: -4, propRot: -28, propOpacity: 1, prop2: "carrot", prop2Z: "front", prop2X: 14, prop2Y: 8, prop2Opacity: 0.85, fx: "sparkles", fxIntensity: 1, fxX: 12, fxY: 2, fx2: "glint", fx2Intensity: 0.9 },
        { t: 0.48, yaw: -0.64, x: 1.8, y: -1.2, lean: -7, headTilt: -6, expr: "wink", armL: 118, elbowL: 36, armR: 46, elbowR: 44, legL: -14, legR: 14, prop: "knife", propX: -12, propY: -3, propRot: 26, propOpacity: 0.9, prop2: "radishDuck", prop2Z: "front", prop2X: -13, prop2Y: 6, prop2Scale: 0.85, prop2Opacity: 0.85, fx: "sparkles", fxIntensity: 0.95, fxX: -10, fxY: 2 },
        { t: 0.62, yaw: 0.04, x: 0, y: -2.0, lean: -2, headTilt: -5, expr: "starry", armL: 58, elbowL: 48, armR: 58, elbowR: 48, legL: 0, legR: 0, prop: "knife", propOpacity: 0, prop2: "radishDuck", prop2Z: "front", prop2X: 0, prop2Y: 2, prop2Rot: -6, prop2Scale: 1.24, prop2Opacity: 1, fx: "sparkles", fxIntensity: 1, fx2: "stars", fx2Intensity: 0.95 },
        { t: 0.76, yaw: 0.16, x: 0.6, y: -0.8, lean: 4, headTilt: 6, expr: "smug", armL: 46, elbowL: 52, armR: 98, elbowR: 96, prop2: "radishDuck", prop2Z: "front", prop2X: -3, prop2Y: 2.5, prop2Rot: 6, prop2Scale: 1.22, prop2Opacity: 1, fx: "hearts", fxIntensity: 1, fxX: 6, fxY: -2, fx2: "sparkles", fx2Intensity: 0.8 },
        { t: 0.89, yaw: -0.04, x: 0, y: 0.2, lean: 0, headTilt: -3, expr: "wink", armL: 28, elbowL: 34, armR: 84, elbowR: 54, prop2: "radishDuck", prop2Z: "front", prop2X: 0, prop2Y: 4, prop2Rot: 0, prop2Scale: 1, prop2Opacity: 0.5, fx: "hearts", fxIntensity: 0.45, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, headTilt: 0, expr: "calm", armL: 16, elbowL: 22, armR: 22, elbowR: 30, prop: "knife", propOpacity: 0, prop2: "radishDuck", prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 5. 帽里藏小猫 — 哼歌做菜 → 头顶发痒 → 厨师帽缓缓升起露出头顶小白猫 → 温柔按回偷笑
      fluidClip("hat_pop", "帽里藏小猫", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 22, armR: 22, elbowR: 30, prop: "cat", propX: 0, propY: -21, propScale: 0.5, propOpacity: 0 },
        { t: 0.12, yaw: 0.46, x: 1.0, y: -0.8, lean: 4, headTilt: 5, expr: "happy", armL: 34, elbowL: 36, armR: 56, elbowR: 48, fx: "notes", fxIntensity: 0.85 },
        { t: 0.24, yaw: 0.04, x: 0, y: 0.4, lean: 0, headTilt: -5, pupilY: -0.9, hatLift: -1.6, hatTilt: -4, expr: "calm", armL: 22, elbowL: 26, armR: 22, elbowR: 26, fx: "question", fxIntensity: 0.95, fx2Intensity: 0 },
        { t: 0.36, yaw: -0.06, x: 0, y: -2.4, lean: -3, squashX: 0.96, squashY: 1.05, headTilt: 0, pupilY: -0.85, hatLift: -7.6, hatTilt: -16, mouthOpen: 0.65, expr: "shock", armL: 108, elbowL: 36, armR: 108, elbowR: 36, prop: "cat", propX: 0, propY: -22, propRot: -4, propScale: 0.88, propOpacity: 1, fx: "exclaim", fxIntensity: 0.9, fx2: "sparkles", fx2Intensity: 0.7 },
        { t: 0.50, yaw: 0.16, x: 0.6, y: -1.2, lean: 3, headTilt: -6, pupilY: -0.75, hatLift: -7.8, hatTilt: 14, blush: 0.85, expr: "heart", armL: 86, elbowL: 58, armR: 86, elbowR: 58, prop: "cat", propX: 0, propY: -22.5, propRot: 6, propScale: 0.92, propOpacity: 1, fx: "hearts", fxIntensity: 1, fxY: -4, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.64, yaw: -0.14, x: -0.6, y: -1.8, lean: -3, headTilt: 6, pupilY: -0.7, hatLift: -7.2, hatTilt: -10, blush: 0.9, expr: "bliss", armL: 94, elbowL: 62, armR: 94, elbowR: 62, prop: "cat", propX: 0, propY: -22, propRot: -5, propScale: 0.92, propOpacity: 1, fx: "hearts", fxIntensity: 1, fxY: -5, fx2: "stars", fx2Intensity: 0.8 },
        { t: 0.78, yaw: 0.08, x: 0, y: 0.4, lean: 1, headTilt: 3, hatLift: -1.8, hatTilt: 4, expr: "wink", armL: 24, elbowL: 28, armR: 136, elbowR: 68, prop: "cat", propX: 0, propY: -20, propScale: 0.65, propOpacity: 0.35, fx: "sparkles", fxIntensity: 0.7, fx2Intensity: 0 },
        { t: 0.90, yaw: 0, x: 0, y: 0.2, lean: 0, headTilt: -4, hatLift: 0, hatTilt: 0, expr: "smug", armL: 18, elbowL: 24, armR: 48, elbowR: 42, prop: "cat", propOpacity: 0, fx: "notes", fxIntensity: 0.45 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, hatTilt: 0, expr: "calm", armL: 16, elbowL: 22, armR: 22, elbowR: 30, prop: "cat", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),
    ],
  });
}

// ============================================================================
// 4. 画家 (artist, female) — 甩笔彩虹雨 / 灵感撞飞帽 / 调色变魔术 / 灵魂简笔画 / 颜料变猫胡
// ============================================================================
function createArtist() {
  return makeChibiRole({
    id: "artist",
    name: "画家",
    gender: "female",
    spec: {
      skin: "fair",
      hairStyle: "wavy",
      hairColor: "#9c3c2e",
      hairHi: "#d46652",
      coat: "apron",
      hatKind: "beret",
      legs: "skirt",
      boots: "boots",
    },
    idlePose: {
      armL: 22,
      elbowL: 34,
      armR: 16,
      elbowR: 26,
      blush: 0.55,
    },
    animations: [
      // 1. 甩笔彩虹雨 — 蘸彩起势 → 豪迈挥毫甩彩 → 彩虹雨环绕起舞 → 优雅谢幕
      fluidClip("splash", "甩笔彩虹雨", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 22, elbowL: 34, armR: 16, elbowR: 26, prop: "brush", propX: 11, propY: 0, propOpacity: 0 },
        { t: 0.11, yaw: -0.56, x: -1.2, y: 0.6, lean: -6, headTilt: -6, pupilX: -0.55, expr: "calm", armL: 58, elbowL: 56, armR: 48, elbowR: 62, prop: "brush", propX: -4, propY: 2, propRot: 18, propOpacity: 1, prop2: "palette", prop2Z: "front", prop2X: -12, prop2Y: 4, prop2Scale: 0.96, prop2Opacity: 1 },
        { t: 0.24, yaw: -0.22, x: -0.6, y: -1.4, lean: -8, headTilt: -8, expr: "happy", armL: 64, elbowL: 48, armR: 118, elbowR: 32, prop: "brush", propX: 4, propY: -8, propRot: -22, propScale: 1.08, propOpacity: 1, prop2: "palette", prop2Z: "front", prop2X: -13, prop2Y: 4, prop2Opacity: 1, fx: "sparkles", fxIntensity: 0.85 },
        { t: 0.37, yaw: 0.64, x: 2.2, y: -3.2, lean: 11, headTilt: 7, expr: "starry", armL: 82, elbowL: 36, armR: 148, elbowR: 18, legL: -14, kneeL: 16, legR: 18, kneeR: 18, prop: "brush", propX: 12, propY: -10, propRot: 28, propScale: 1.12, propOpacity: 1, prop2: "palette", prop2Opacity: 0.35, fx: "rainbow", fxIntensity: 0.9, fx2: "confetti", fx2Intensity: 0.85 },
        { t: 0.51, yaw: -0.18, x: -1.2, y: -4.8, lean: -6, hatTilt: -8, blush: 0.75, expr: "bliss", armL: 142, elbowL: 22, armR: 142, elbowR: 22, legL: 16, kneeL: 20, legR: -16, kneeR: 20, prop: "brush", propX: 12, propY: -12, propRot: -12, propOpacity: 0.95, prop2: "palette", prop2Opacity: 0, fx: "rainbow", fxIntensity: 1, fx2: "confetti", fx2Intensity: 1 },
        { t: 0.65, yaw: 0.24, x: 1.4, y: -3.6, lean: 6, hatTilt: 8, blush: 0.8, expr: "starry", armL: 132, elbowL: 28, armR: 136, elbowR: 26, legL: -12, kneeL: 16, legR: 14, kneeR: 16, prop: "brush", propX: 11, propY: -9, propRot: 14, propOpacity: 0.9, fx: "rainbow", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 1 },
        { t: 0.79, yaw: -0.08, x: 0, y: 0.8, lean: 6, squashX: 1.05, squashY: 0.95, headTilt: 6, expr: "wink", armL: 48, elbowL: 42, armR: 62, elbowR: 48, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "brush", propX: 10, propY: 1, propRot: 0, propOpacity: 0.65, fx: "hearts", fxIntensity: 0.85, fx2Intensity: 0 },
        { t: 0.91, yaw: 0, x: 0, y: 0, lean: 0, headTilt: -3, expr: "happy", armL: 26, elbowL: 34, armR: 32, elbowR: 34, prop: "brush", propOpacity: 0.2, fx: "sparkles", fxIntensity: 0.35 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatTilt: 0, expr: "calm", armL: 22, elbowL: 34, armR: 16, elbowR: 26, prop: "brush", propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 2. 灵感撞飞帽 — 托腮卡壳发呆 → 巨型灵感灯泡顶飞贝雷帽 → 仰望轨道帽 → 稳稳接回
      fluidClip("eureka", "灵感撞飞帽", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 22, elbowL: 34, armR: 16, elbowR: 26 },
        { t: 0.13, yaw: 0.48, x: 0.8, y: 1.0, lean: 5, headTilt: -10, pupilX: 0.4, pupilY: -0.2, expr: "deadpan", armL: 16, elbowL: 26, armR: 74, elbowR: 94, fx: "question", fxIntensity: 0.95 },
        { t: 0.25, yaw: 0.12, x: 0, y: -5.2, lean: -4, squashX: 0.93, squashY: 1.09, headTilt: -4, hatLift: -8.0, hatTilt: -24, mouthOpen: 0.7, expr: "shock", armL: 138, elbowL: 24, armR: 138, elbowR: 24, legL: 16, kneeL: 18, legR: -16, kneeR: 18, fx: "lightbulb", fxIntensity: 1, fxY: -1, fx2: "sparkles", fx2Intensity: 0.9 },
        { t: 0.40, yaw: -0.18, x: -0.8, y: -1.4, lean: -3, headTilt: -10, pupilY: -0.85, hatLift: -7.8, hatTilt: 22, expr: "starry", armL: 86, elbowL: 42, armR: 112, elbowR: 38, legL: 0, kneeL: 0, legR: 0, kneeR: 0, fx: "lightbulb", fxIntensity: 1, fxY: -2, fx2: "stars", fx2Intensity: 1 },
        { t: 0.56, yaw: 0.20, x: 0.8, y: -0.8, lean: 3, headTilt: 10, pupilY: -0.8, hatLift: -6.8, hatTilt: -18, expr: "starry", armL: 108, elbowL: 38, armR: 86, elbowR: 42, fx: "lightbulb", fxIntensity: 0.95, fxY: -2, fx2: "stars", fx2Intensity: 1 },
        { t: 0.70, yaw: 0, x: 0, y: 1.4, lean: 0, squashX: 1.07, squashY: 0.93, headTilt: 0, hatLift: 0, hatTilt: 4, expr: "happy", armL: 48, elbowL: 46, armR: 48, elbowR: 46, fx: "sparkles", fxIntensity: 0.95, fx2Intensity: 0 },
        { t: 0.83, yaw: -0.14, x: -0.5, y: -1.6, lean: -4, headTilt: -6, hatTilt: 0, expr: "wink", armL: 42, elbowL: 42, armR: 136, elbowR: 26, prop: "brush", propX: 11, propY: -10, propRot: -18, propScale: 1.08, propOpacity: 1, fx: "stars", fxIntensity: 0.8 },
        { t: 0.93, yaw: 0, x: 0, y: 0, lean: 0, headTilt: 0, expr: "happy", armL: 24, elbowL: 34, armR: 42, elbowR: 38, prop: "brush", propX: 10, propY: 0, propOpacity: 0.3, fx: "stars", fxIntensity: 0.25 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, hatTilt: 0, expr: "calm", armL: 22, elbowL: 34, armR: 16, elbowR: 26, prop: "brush", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8200 }),

      // 3. 调色变魔术 — 轻搅调色盘 → 魔幻彩瓣旋涡飞出 → 落到鼻尖冒爱心眼 → 温柔挥别
      fluidClip("palette", "调色变魔术", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 22, elbowL: 34, armR: 16, elbowR: 26, prop: "palette", propX: -10, propY: 4, propOpacity: 0 },
        { t: 0.12, yaw: 0.22, x: 0, y: 0.4, lean: 3, headTilt: 5, pupilX: -0.45, pupilY: 0.25, expr: "calm", armL: 54, elbowL: 62, armR: -10, elbowR: 68, prop: "palette", propX: -9, propY: 4, propScale: 1, propOpacity: 1, prop2: "brush", prop2Z: "front", prop2X: -3, prop2Y: 1, prop2Rot: 20, prop2Opacity: 1, fx: "sparkles", fxIntensity: 0.6, fxX: -6, fxY: 6 },
        { t: 0.25, yaw: 0.60, x: 1.2, y: -0.8, lean: 6, headTilt: -4, expr: "starry", armL: 42, elbowL: 54, armR: 88, elbowR: 46, prop: "palette", propX: 6, propY: 3, propRot: -12, propScale: 1.06, propOpacity: 1, prop2: "brush", prop2Z: "front", prop2X: 11, prop2Y: -4, prop2Rot: -24, prop2Opacity: 0.9, fx: "aura", fxIntensity: 0.95, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.39, yaw: -0.18, x: -1.0, y: -2.4, lean: -5, headTilt: -6, expr: "happy", armL: 92, elbowL: 38, armR: 112, elbowR: 34, prop: "palette", propX: -11, propY: 2, propRot: 10, propOpacity: 0.95, prop2: "brush", prop2Opacity: 0, fx: "petals", fxIntensity: 1, fx2: "rainbow", fx2Intensity: 0.85 },
        { t: 0.54, yaw: 0.04, x: 0, y: -1.0, lean: 2, headTilt: -8, pupilX: 0.15, pupilY: 0.2, blush: 0.95, expr: "heart", armL: -12, elbowL: 78, armR: -12, elbowR: 78, prop: "palette", propX: -11, propY: 5, propOpacity: 0.65, fx: "petals", fxIntensity: 1, fx2: "hearts", fx2Intensity: 1 },
        { t: 0.68, yaw: -0.06, x: 0, y: -0.6, lean: -2, headTilt: 8, pupilX: -0.15, pupilY: 0.2, blush: 0.95, expr: "heart", armL: -10, elbowL: 80, armR: -10, elbowR: 80, prop: "palette", propX: -11, propY: 5, propOpacity: 0.55, fx: "hearts", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.82, yaw: 0.14, x: 0.6, y: -1.4, lean: 3, headTilt: -5, expr: "bliss", armL: 34, elbowL: 38, armR: 132, elbowR: 32, prop: "palette", propOpacity: 0.25, fx: "petals", fxIntensity: 0.65, fx2: "sparkles", fx2Intensity: 0.6 },
        { t: 0.92, yaw: 0, x: 0, y: 0, lean: 0, headTilt: 3, expr: "wink", armL: 24, elbowL: 34, armR: 62, elbowR: 46, prop: "palette", propOpacity: 0, fx: "sparkles", fxIntensity: 0.25, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, headTilt: 0, expr: "calm", armL: 22, elbowL: 34, armR: 16, elbowR: 26, prop: "palette", propOpacity: 0, prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 4. 灵魂简笔画 — 背面大师级狂画 → 侧面吹干审视 → 正面骄傲举起魔性火柴人画作
      fluidClip("portrait", "灵魂简笔画", [
        { t: 0.00, yaw: 0, back: 0, x: 0, y: 0, expr: "calm", armL: 22, elbowL: 34, armR: 16, elbowR: 26, prop: "brush", propX: 10, propY: -2, propOpacity: 0 },
        { t: 0.12, yaw: 0.80, back: 0.5, x: 1.0, y: -0.4, lean: 5, expr: "starry", armL: 36, elbowL: 42, armR: 122, elbowR: 38, prop: "brush", propX: 11, propY: -6, propRot: -18, propOpacity: 1, fx: "sparkles", fxIntensity: 0.7 },
        { t: 0.25, yaw: 0.14, back: 1, x: 0, y: -1.0, lean: -4, expr: "starry", armL: 48, elbowL: 44, armR: 142, elbowR: 26, prop: "brush", propX: 10, propY: -10, propRot: 22, propOpacity: 1, fx: "sparkles", fxIntensity: 1 },
        { t: 0.37, yaw: 0.68, back: 0.1, x: -1.0, y: 0.4, lean: -4, headTilt: 4, expr: "smug", armL: 24, elbowL: 36, armR: 78, elbowR: 62, prop: "derpyCanvas", propX: 12, propY: 2, propScale: 0.95, propOpacity: 1, fx: "steam", fxIntensity: 0.75, fxX: 10, fxY: -4 },
        { t: 0.50, yaw: 0.02, back: 0, x: 0, y: -2.4, lean: -3, squashX: 0.96, squashY: 1.05, headTilt: -6, expr: "smug", armL: 58, elbowL: 52, armR: 58, elbowR: 52, prop: "derpyCanvas", propX: 0, propY: 1.5, propRot: -4, propScale: 1.22, propOpacity: 1, fx: "stars", fxIntensity: 1, fx2: "sweat", fx2Intensity: 0.9 },
        { t: 0.66, yaw: -0.14, back: 0, x: -0.8, y: -1.6, lean: 4, headTilt: 7, expr: "wink", armL: 64, elbowL: 48, armR: 64, elbowR: 48, prop: "derpyCanvas", propX: -1, propY: 1, propRot: 5, propScale: 1.24, propOpacity: 1, fx: "sparkles", fxIntensity: 1, fx2: "sweat", fx2Intensity: 0.85 },
        { t: 0.80, yaw: 0.12, back: 0, x: 0.6, y: -0.6, lean: -2, headTilt: -5, blush: 0.8, expr: "bliss", armL: 52, elbowL: 56, armR: 52, elbowR: 56, prop: "derpyCanvas", propX: 0, propY: 2.5, propRot: 0, propScale: 1.12, propOpacity: 0.9, fx: "hearts", fxIntensity: 0.9, fx2Intensity: 0 },
        { t: 0.91, yaw: 0, x: 0, y: 0.2, lean: 0, headTilt: 0, expr: "happy", armL: 28, elbowL: 38, armR: 28, elbowR: 38, prop: "derpyCanvas", propX: 0, propY: 5, propOpacity: 0.3, fx: "hearts", fxIntensity: 0.3 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 22, elbowL: 34, armR: 16, elbowR: 26, prop: "derpyCanvas", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 5. 颜料变猫胡 — 凑近细画 → 憋喷嚏 → 颜料溅出可爱猫胡子 → 顺势比猫爪卖萌
      fluidClip("paint_face", "颜料变猫胡", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 22, elbowL: 34, armR: 16, elbowR: 26, prop: "brush", propX: 11, propY: 1, propOpacity: 0 },
        { t: 0.12, yaw: 0.56, x: 1.0, y: 0.6, lean: 8, headTilt: 7, pupilX: 0.6, expr: "calm", armL: 26, elbowL: 42, armR: 78, elbowR: 58, prop: "brush", propX: 12, propY: -1, propRot: -16, propOpacity: 1 },
        { t: 0.24, yaw: 0.36, x: -0.6, y: -1.4, lean: -12, squashX: 0.94, squashY: 1.08, headTilt: -14, eyeOpen: 0.1, expr: "sleepy", armL: 46, elbowL: 52, armR: 98, elbowR: 78, prop: "brush", propX: 8, propY: -6, propRot: -32, propOpacity: 1, fx: "exclaim", fxIntensity: 0.9 },
        { t: 0.35, yaw: 0.04, x: 0.5, y: 1.6, lean: 12, squashX: 1.1, squashY: 0.9, headTilt: 8, hatLift: -2.2, mouthOpen: 0.8, expr: "shock", headStyle: "paint", armL: 118, elbowL: 32, armR: 118, elbowR: 32, prop: "brush", propX: 13, propY: 2, propRot: 36, propOpacity: 0.7, fx: "confetti", fxIntensity: 1 },
        { t: 0.48, yaw: -0.14, x: -0.6, y: -0.6, lean: -4, squashX: 1, squashY: 1, headTilt: -10, blush: 0.85, expr: "happy", headStyle: "paint", armL: 78, elbowL: 98, armR: 78, elbowR: 98, prop: "brush", propOpacity: 0, fx: "sparkles", fxIntensity: 0.95, fx2: "hearts", fx2Intensity: 0.95 },
        { t: 0.62, yaw: 0.18, x: 0.8, y: -1.6, lean: 5, headTilt: 10, blush: 0.9, expr: "wink", headStyle: "paint", armL: 86, elbowL: 96, armR: 86, elbowR: 96, fx: "hearts", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 1 },
        { t: 0.76, yaw: -0.12, x: -0.4, y: -1.0, lean: -4, headTilt: -8, blush: 0.85, expr: "heart", headStyle: "paint", armL: 76, elbowL: 94, armR: 76, elbowR: 94, fx: "hearts", fxIntensity: 0.9, fx2: "stars", fx2Intensity: 0.8 },
        { t: 0.88, yaw: 0.04, x: 0, y: 0.2, lean: 0, headTilt: 4, expr: "bliss", headStyle: "", armL: 32, elbowL: 44, armR: 32, elbowR: 44, fx: "sparkles", fxIntensity: 0.45, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, headTilt: 0, hatLift: 0, expr: "calm", headStyle: "", armL: 22, elbowL: 34, armR: 16, elbowR: 26, prop: "brush", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8000 }),
    ],
  });
}

// ============================================================================
// 5. 科学家 (scientist, female) — 药水长蘑菇 / 镜片反白光 / 炸出毛绒头 / 迷你口袋版 / 公式飘成河
// ============================================================================
function createScientist() {
  return makeChibiRole({
    id: "scientist",
    name: "科学家",
    gender: "female",
    spec: {
      skin: "peach",
      hairStyle: "fluffy",
      hairColor: "#483c6b",
      hairHi: "#806fb8",
      coat: "labcoat",
      hatKind: "goggles",
      legs: "pants",
      boots: "shoes",
    },
    idlePose: {
      armL: 16,
      elbowL: 24,
      armR: 24,
      elbowR: 34,
      pupilY: -0.05,
    },
    animations: [
      // 1. 药水长蘑菇 — 小心摇瓶冒泡 → 啵地长出巨型发光蘑菇 → 星星眼崇拜拍手
      fluidClip("flask", "药水长蘑菇", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 24, armR: 24, elbowR: 34, prop: "flaskPurple", propX: 12, propY: 4, propOpacity: 0 },
        { t: 0.12, yaw: 0.58, x: -1.2, y: 0.6, lean: 6, headTilt: 6, pupilX: 0.65, pupilY: 0.2, expr: "calm", armL: 22, elbowL: 34, armR: 62, elbowR: 54, prop: "flaskPurple", propX: 12, propY: 3, propRot: -10, propOpacity: 1, fx: "bubbles", fxIntensity: 0.75, fxX: 12, fxY: 2 },
        { t: 0.25, yaw: 0.62, x: -1.4, y: 0.2, lean: 4, headTilt: 3, expr: "starry", armL: 32, elbowL: 42, armR: 78, elbowR: 48, prop: "flaskPurple", propX: 12, propY: 1, propRot: 12, propScale: 1.06, propOpacity: 1, fx: "bubbles", fxIntensity: 1, fxX: 12, fxY: 0 },
        { t: 0.38, yaw: 0.14, x: -2.2, y: -3.2, lean: -7, squashX: 0.95, squashY: 1.07, headTilt: -8, hatLift: -2.0, mouthOpen: 0.65, expr: "shock", armL: 112, elbowL: 32, armR: 68, elbowR: 46, prop: "flaskPurple", propX: 12, propY: 5, propRot: 0, propOpacity: 1, prop2: "mushroom", prop2Z: "front", prop2X: 12, prop2Y: -4, prop2Scale: 1.24, prop2Opacity: 1, fx: "sparkles", fxIntensity: 1, fxX: 10, fxY: -4, fx2: "bubbles", fx2Intensity: 0.6 },
        { t: 0.54, yaw: 0.24, x: -1.8, y: -1.2, lean: -4, headTilt: -12, pupilX: 0.65, pupilY: -0.5, expr: "starry", armL: 82, elbowL: 52, armR: 54, elbowR: 56, prop: "flaskPurple", propX: 12, propY: 6, propOpacity: 0.95, prop2: "mushroom", prop2Z: "front", prop2X: 12, prop2Y: -5, prop2Rot: -6, prop2Scale: 1.32, prop2Opacity: 1, fx: "stars", fxIntensity: 1, fx2: "aura", fx2Intensity: 0.85 },
        { t: 0.69, yaw: 0.16, x: -1.4, y: -2.4, lean: 2, headTilt: -8, blush: 0.75, expr: "happy", armL: 118, elbowL: 42, armR: 72, elbowR: 52, prop: "flaskPurple", propX: 12, propY: 6, propOpacity: 0.9, prop2: "mushroom", prop2Z: "front", prop2X: 12, prop2Y: -5.5, prop2Rot: 6, prop2Scale: 1.3, prop2Opacity: 1, fx: "hearts", fxIntensity: 0.95, fx2: "sparkles", fx2Intensity: 0.95 },
        { t: 0.84, yaw: 0.04, x: -0.4, y: 0.4, lean: 0, headTilt: 4, expr: "wink", armL: 32, elbowL: 36, armR: 52, elbowR: 44, prop: "flaskPurple", propX: 12, propY: 5, propOpacity: 0.5, prop2: "mushroom", prop2Z: "front", prop2X: 12, prop2Y: -2, prop2Scale: 0.9, prop2Opacity: 0.45, fx: "sparkles", fxIntensity: 0.45, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, hatLift: 0, expr: "calm", armL: 16, elbowL: 24, armR: 24, elbowR: 34, prop: "flaskPurple", propOpacity: 0, prop2: "mushroom", prop2Opacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),

      // 2. 镜片反白光 — 优雅推护目镜 → 动漫级白光横扫 → 召唤旋转原子光环 → 得意眨眼
      fluidClip("atom", "镜片反白光", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 24, armR: 24, elbowR: 34, prop: "atomCrown", propX: 0, propY: -22, propScale: 0.4, propOpacity: 0 },
        { t: 0.13, yaw: 0.58, x: 1.0, y: 0.2, lean: -3, headTilt: 4, expr: "calm", armL: 18, elbowL: 28, armR: 118, elbowR: 92 },
        { t: 0.26, yaw: 0.06, x: 0, y: -0.8, lean: -2, headTilt: -6, hatTilt: -6, expr: "glint", armL: 22, elbowL: 32, armR: 122, elbowR: 88, fx: "glint", fxIntensity: 1, fxY: -2 },
        { t: 0.39, yaw: -0.06, x: 0, y: -2.2, lean: 0, headTilt: -3, hatTilt: 0, expr: "glint", armL: 108, elbowL: 36, armR: 108, elbowR: 36, prop: "atomCrown", propX: 0, propY: -22, propScale: 1.08, propOpacity: 1, fx: "glint", fxIntensity: 0.9, fx2: "aura", fx2Intensity: 0.9 },
        { t: 0.54, yaw: -0.32, x: -1.4, y: -3.6, lean: -5, headTilt: -5, expr: "smug", armL: 136, elbowL: 26, armR: 128, elbowR: 28, prop: "atomCrown", propX: 0, propY: -23, propScale: 1.2, propOpacity: 1, fx: "aura", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 1 },
        { t: 0.69, yaw: 0.32, x: 1.4, y: -3.2, lean: 5, headTilt: 5, expr: "smug", armL: 128, elbowL: 28, armR: 136, elbowR: 26, prop: "atomCrown", propX: 0, propY: -23, propScale: 1.2, propOpacity: 1, fx: "stars", fxIntensity: 1, fx2: "aura", fx2Intensity: 0.95 },
        { t: 0.84, yaw: 0.06, x: 0, y: 0.4, lean: 0, headTilt: -5, expr: "wink", armL: 32, elbowL: 36, armR: 82, elbowR: 52, prop: "atomCrown", propX: 0, propY: -21, propScale: 0.8, propOpacity: 0.4, fx: "sparkles", fxIntensity: 0.6, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, headTilt: 0, hatTilt: 0, expr: "calm", armL: 16, elbowL: 24, armR: 24, elbowR: 34, prop: "atomCrown", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8000 }),

      // 3. 炸出毛绒头 — 得意摇绿药 → 轻嘭白烟 → 炸出巨型毛绒爆炸头摇晃 → 淡定拍平
      fluidClip("boom", "炸出毛绒头", [
        { t: 0.00, yaw: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 24, armR: 24, elbowR: 34, prop: "flask", propX: -12, propY: 3, propOpacity: 0 },
        { t: 0.12, yaw: -0.56, x: 1.2, y: 0.4, lean: -5, headTilt: -5, expr: "smug", armL: 64, elbowL: 52, armR: 22, elbowR: 30, prop: "flask", propX: -12, propY: 2, propRot: 12, propOpacity: 1, fx: "bubbles", fxIntensity: 0.85, fxX: -12, fxY: 2 },
        { t: 0.24, yaw: -0.42, x: 1.8, y: -0.6, lean: 8, headTilt: 6, expr: "sweat", armL: 78, elbowL: 42, armR: 48, elbowR: 44, prop: "flask", propX: -12, propY: -1, propRot: -16, propScale: 1.08, propOpacity: 1, fx: "bubbles", fxIntensity: 1, fxX: -12, fxY: 0, fx2: "exclaim", fx2Intensity: 1 },
        { t: 0.36, yaw: 0, x: 0, y: -5.4, lean: 0, squashX: 1.1, squashY: 0.9, mouthOpen: 0.8, expr: "shock", headStyle: "afro", armL: 136, elbowL: 24, armR: 136, elbowR: 24, legL: 18, kneeL: 18, legR: -18, kneeR: 18, prop: "flask", propOpacity: 0, fx: "smoke", fxIntensity: 1, fx2: "stars", fx2Intensity: 0.7 },
        { t: 0.50, yaw: -0.16, x: -0.8, y: 1.2, lean: -5, squashX: 1.04, squashY: 0.96, headTilt: -10, expr: "dizzy", headStyle: "afro", armL: 26, elbowL: 24, armR: 26, elbowR: 24, legL: 0, kneeL: 12, legR: 0, kneeR: 12, fx: "smoke", fxIntensity: 0.75, fxY: -6, fx2: "stars", fx2Intensity: 1, fx2Y: -4 },
        { t: 0.64, yaw: 0.16, x: 0.8, y: 0.8, lean: 5, headTilt: 10, expr: "deadpan", headStyle: "afro", armL: 22, elbowL: 22, armR: 22, elbowR: 22, legL: 0, kneeL: 8, legR: 0, kneeR: 8, fx: "smoke", fxIntensity: 0.4, fxY: -10, fx2: "stars", fx2Intensity: 0.85, fx2Y: -5 },
        { t: 0.78, yaw: 0, x: 0, y: 0.4, lean: 0, headTilt: -3, expr: "sweat", headStyle: "afro", armL: 138, elbowL: 78, armR: 138, elbowR: 78, legL: 0, kneeL: 0, legR: 0, kneeR: 0, fx: "sweat", fxIntensity: 0.9, fx2Intensity: 0 },
        { t: 0.89, yaw: 0.08, x: 0, y: -0.6, lean: 2, headTilt: 5, expr: "wink", headStyle: "", armL: 34, elbowL: 36, armR: 78, elbowR: 52, fx: "sparkles", fxIntensity: 0.7 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", headStyle: "", armL: 16, elbowL: 24, armR: 24, elbowR: 34, prop: "flask", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 4. 迷你口袋版 — 试喝紫药 → 缩成超萌迷你口袋版挥手小跑 → 啵地弹回脸红
      fluidClip("shrink", "迷你口袋版", [
        { t: 0.00, yaw: 0, x: 0, y: 0, scale: 1, expr: "calm", armL: 16, elbowL: 24, armR: 24, elbowR: 34, prop: "flaskPurple", propX: 12, propY: 3, propOpacity: 0 },
        { t: 0.11, yaw: 0.56, x: -0.8, y: 0.2, scale: 1, headTilt: 4, pupilX: 0.6, expr: "calm", armL: 20, elbowL: 28, armR: 68, elbowR: 52, prop: "flaskPurple", propX: 12, propY: 2, propOpacity: 1, fx: "bubbles", fxIntensity: 0.8, fxX: 12, fxY: 2 },
        { t: 0.23, yaw: 0.42, x: -0.4, y: 0, scale: 1, lean: -5, headTilt: -14, expr: "bliss", armL: 22, elbowL: 32, armR: 98, elbowR: 92, prop: "flaskPurple", propX: 7, propY: -8, propRot: -28, propOpacity: 1, fx: "sparkles", fxIntensity: 0.8 },
        { t: 0.36, yaw: 0, x: 0, y: 1.0, scale: 0.54, squashX: 1.06, squashY: 0.94, headTilt: -6, mouthOpen: 0.6, expr: "shock", armL: 126, elbowL: 28, armR: 126, elbowR: 28, prop: "flaskPurple", propOpacity: 0, fx: "sparkles", fxIntensity: 1, fxY: 10, fx2: "bubbles", fx2Intensity: 0.9, fx2Y: 10 },
        { t: 0.50, yaw: 0.14, x: 1.5, y: 0.4, scale: 0.54, headTilt: 8, expr: "happy", armL: 48, elbowL: 38, armR: 148, elbowR: 24, legL: 12, legR: -12, fx: "hearts", fxIntensity: 1, fxY: 10, fx2: "sparkles", fx2Intensity: 0.9, fx2Y: 10 },
        { t: 0.64, yaw: -0.64, x: -4.8, y: -0.8, scale: 0.56, lean: -8, headTilt: -6, expr: "starry", armL: 128, elbowL: 32, armR: 56, elbowR: 46, legL: -24, kneeL: 24, legR: 24, kneeR: 20, fx: "stars", fxIntensity: 1, fxX: -4, fxY: 10, fx2: "hearts", fx2Intensity: 0.85, fx2Y: 10 },
        { t: 0.77, yaw: 0, x: 0, y: -2.8, scale: 1.06, squashX: 0.94, squashY: 1.07, lean: 0, headTilt: 4, blush: 0.9, expr: "bliss", armL: 118, elbowL: 28, armR: 118, elbowR: 28, legL: 0, kneeL: 0, legR: 0, kneeR: 0, fx: "sparkles", fxIntensity: 1, fx2Intensity: 0 },
        { t: 0.89, yaw: 0.08, x: 0, y: 0.6, scale: 1, squashX: 1.04, squashY: 0.96, headTilt: -5, blush: 0.8, expr: "wink", armL: 28, elbowL: 34, armR: 62, elbowR: 48, fx: "hearts", fxIntensity: 0.65 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, scale: 1, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 16, elbowL: 24, armR: 24, elbowR: 34, prop: "flaskPurple", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8600 }),

      // 5. 公式飘成河 — 托腮灵光一现 → 背面悬空写满星河公式 → 公式化作萤火光环欢呼
      fluidClip("eureka_eq", "公式飘成河", [
        { t: 0.00, yaw: 0, back: 0, x: 0, y: 0, expr: "calm", armL: 16, elbowL: 24, armR: 24, elbowR: 34 },
        { t: 0.12, yaw: 0.52, x: -0.8, y: 0.4, lean: 4, headTilt: -6, pupilX: 0.4, pupilY: -0.3, expr: "calm", armL: 18, elbowL: 28, armR: 84, elbowR: 94, fx: "question", fxIntensity: 0.9 },
        { t: 0.24, yaw: 0.58, x: -0.4, y: -1.6, lean: -3, headTilt: -5, expr: "starry", armL: 42, elbowL: 38, armR: 136, elbowR: 28, fx: "code", fxIntensity: 0.95, fx2: "lightbulb", fx2Intensity: 1 },
        { t: 0.38, yaw: 0.84, back: 0.55, x: 1.0, y: -1.0, lean: 4, expr: "starry", armL: 112, elbowL: 32, armR: 146, elbowR: 22, fx: "code", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 0.85 },
        { t: 0.51, yaw: 0.16, back: 1, x: 0, y: -1.8, lean: -4, expr: "starry", armL: 146, elbowL: 22, armR: 146, elbowR: 22, legL: 10, legR: -10, fx: "code", fxIntensity: 1, fx2: "sparkles", fx2Intensity: 1 },
        { t: 0.63, yaw: -0.78, back: 0.25, x: -1.0, y: -1.2, lean: 2, expr: "bliss", armL: 122, elbowL: 28, armR: 122, elbowR: 28, fx: "code", fxIntensity: 0.9, fx2: "halo", fx2Intensity: 0.7 },
        { t: 0.75, yaw: 0, back: 0, x: 0, y: -4.8, lean: -3, squashX: 0.96, squashY: 1.05, headTilt: -6, blush: 0.75, expr: "bliss", armL: 138, elbowL: 24, armR: 138, elbowR: 24, legL: 14, kneeL: 16, legR: -14, kneeR: 16, prop: "clipboard", propX: 11, propY: 3, propScale: 0.95, propOpacity: 0.95, fx: "code", fxIntensity: 0.85, fx2: "halo", fx2Intensity: 1, fx2Y: -2 },
        { t: 0.88, yaw: 0.10, back: 0, x: 0.4, y: 0.6, lean: 2, squashX: 1.04, squashY: 0.96, headTilt: 5, expr: "wink", armL: 34, elbowL: 36, armR: 88, elbowR: 48, legL: 0, kneeL: 0, legR: 0, kneeR: 0, prop: "clipboard", propX: 11, propY: 4, propOpacity: 0.5, fx: "check", fxIntensity: 0.9, fx2Intensity: 0 },
        { t: 1.00, yaw: 0, back: 0, x: 0, y: 0, lean: 0, squashX: 1, squashY: 1, headTilt: 0, expr: "calm", armL: 16, elbowL: 24, armR: 24, elbowR: 34, prop: "clipboard", propOpacity: 0, fxIntensity: 0, fx2Intensity: 0 },
      ], { durationMs: 8400 }),
    ],
  });
}

export const ROLE_FACTORIES_1 = {
  coder: createCoder,
  doctor: createDoctor,
  chef: createChef,
  artist: createArtist,
  scientist: createScientist,
};

export const ROLE_IDS_1 = Object.freeze(["coder", "doctor", "chef", "artist", "scientist"]);
