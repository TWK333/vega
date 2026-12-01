import {
  PIXEL_AVATAR_COLORS,
  PIXEL_AVATAR_ROLES,
  resolvePixelAvatar,
} from "../../shared/employee-avatars";

/**
 * Genshin-inspired summoning timeline (milliseconds).
 * Act 1 (0..1200): Blue starfall meteor gliding across cosmic clouds.
 * Act 2 (1200..2350): Iconic "turn gold!" burst & roaring 5-star meteor plunge.
 * Act 3 (2350..2680): Blinding golden-white 4-point starburst impact.
 * Act 4a (2680..3020): Dramatic dark silhouette slam with accent rim light.
 * Act 4b (3020+): Full luminous pixel-citizen reveal & 5-star cascade.
 */
export const SUMMON_TIMELINE = Object.freeze({
  GOLD_START: 1200,
  IMPACT_AT: 2350,
  SILHOUETTE_AT: 2680,
  REVEAL_AT: 3020,
  STAR_STEP_MS: 95,
});

export const ROLE_SUMMON_META = Object.freeze({
  coder: {
    epithet: "星码织梦",
    constellation: "织码座",
    quote: "代码与逻辑已上线，随时可以开始攻克难题。",
  },
  doctor: {
    epithet: "仁心妙手",
    constellation: "悬壶座",
    quote: "脉象清晰、思路稳健，疑难杂症交给我来诊断。",
  },
  chef: {
    epithet: "烈焰食神",
    constellation: "赤焰座",
    quote: "火候已到、灵感满锅，马上为你端出好结果！",
  },
  artist: {
    epithet: "虹彩绘星",
    constellation: "彩翼座",
    quote: "星尘作墨、想象成画，一起勾勒最出彩的方案。",
  },
  scientist: {
    epithet: "真理探微",
    constellation: "格物座",
    quote: "假设成立、仪器就位，让我们用验证推进每一步。",
  },
  astronaut: {
    epithet: "逐星行者",
    constellation: "天航座",
    quote: "轨道校准完毕，跨越未知的探索任务现在启航。",
  },
  barista: {
    epithet: "醇香唤醒",
    constellation: "醇香座",
    quote: "特调灵感已萃取完毕，保持清醒与高效节奏。",
  },
  detective: {
    epithet: "破雾寻真",
    constellation: "明察座",
    quote: "蛛丝马迹尽收眼底，真相与根因绝不会溜走。",
  },
  musician: {
    epithet: "天籁律动",
    constellation: "天籁座",
    quote: "节拍已合上星辉，让复杂任务奏出流畅乐章。",
  },
  firefighter: {
    epithet: "逆火先锋",
    constellation: "烈勋座",
    quote: "再棘手的紧急状况也能稳住阵脚，立刻冲锋！",
  },
  teacher: {
    epithet: "明灯引路",
    constellation: "启明座",
    quote: "要点清晰拆解，一步一步带你把目标稳稳落地。",
  },
  gardener: {
    epithet: "繁花守望",
    constellation: "青岚座",
    quote: "悉心耕耘每个细节，静待好成果破土盛放。",
  },
  photographer: {
    epithet: "光影定格",
    constellation: "浮光座",
    quote: "焦点锁定关键瞬间，绝不错过任何重要细节。",
  },
  courier: {
    epithet: "疾风必达",
    constellation: "疾风座",
    quote: "风驰电掣、使命必达，你的托付马上送达终点！",
  },
  wizard: {
    epithet: "星辉秘术",
    constellation: "秘星座",
    quote: "织女星阵响应召唤，化繁为简的魔法已经就绪。",
  },
  athlete: {
    epithet: "燃焰破风",
    constellation: "燃锋座",
    quote: "状态拉满、全力冲刺，今天也要刷新最佳纪录！",
  },
  pilot: {
    epithet: "云霄领航",
    constellation: "凌霄座",
    quote: "航线清晰、仪表全绿，准备带你平稳穿越云海。",
  },
  mechanic: {
    epithet: "巧械匠心",
    constellation: "天工座",
    quote: "工具齐备、齿轮咬合，卡壳的环节交给我修好。",
  },
  baker: {
    epithet: "蜜语烘光",
    constellation: "蜜糖座",
    quote: "温暖出炉、香气四溢，细致打磨每一份交付。",
  },
  ninja: {
    epithet: "疾影无踪",
    constellation: "暗月座",
    quote: "悄然潜行、利落收工，眨眼间把杂事一扫而空。",
  },
});

/** Determine the current animation phase from elapsed ms. */
export function summonPhaseAt(elapsedMs, reducedMotion = false) {
  if (reducedMotion) return "reveal";
  const t = Math.max(0, Number(elapsedMs) || 0);
  if (t < SUMMON_TIMELINE.GOLD_START) return "descent";
  if (t < SUMMON_TIMELINE.IMPACT_AT) return "gold";
  if (t < SUMMON_TIMELINE.SILHOUETTE_AT) return "impact";
  if (t < SUMMON_TIMELINE.REVEAL_AT) return "silhouette";
  return "reveal";
}

/** Resolve all display & visual metadata for a newly summoned citizen. */
export function resolveSummonProfile(employee) {
  const id = employee?.id || "";
  const name = (employee?.name || "热心市民").trim() || "热心市民";
  const avatar = employee?.avatar || "";
  const pixel = resolvePixelAvatar(avatar, id || name);
  const roleMeta = PIXEL_AVATAR_ROLES.find((r) => r.id === pixel.role) || PIXEL_AVATAR_ROLES[0];
  const colorMeta = PIXEL_AVATAR_COLORS.find((c) => c.id === pixel.color) || PIXEL_AVATAR_COLORS[0];
  const summonMeta = ROLE_SUMMON_META[roleMeta.id] || {
    epithet: "织星同行",
    constellation: "织女星座",
    quote: "已响应你的召唤，随时可以开始协作。",
  };
  const rawInstruction = typeof employee?.instruction === "string" ? employee.instruction.trim() : "";
  const instructionPreview = rawInstruction.length > 96
    ? `${rawInstruction.slice(0, 95).trimEnd()}…`
    : rawInstruction;

  return {
    id,
    name,
    avatar,
    pixel,
    roleId: roleMeta.id,
    roleName: roleMeta.name,
    genderLabel: roleMeta.gender === "female" ? "女" : "男",
    actions: [...roleMeta.actions],
    colorId: colorMeta.id,
    colorName: colorMeta.name,
    accentHex: pixel.hex,
    epithet: summonMeta.epithet,
    constellation: summonMeta.constellation,
    quote: summonMeta.quote,
    instructionPreview,
    stars: 5,
  };
}

/**
 * Lightweight Web Audio synthesizer for the wish animation (zero external assets).
 * Produces airy starfall wind, rising crystalline "turn gold" harmonic swell,
 * radiant golden celesta/harp impact chord, and 5-star bell ticks.
 */
export function createSummonAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  const activeNodes = new Set();

  function ensureContext() {
    if (muted || typeof window === "undefined") return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      if (!ctx) {
        ctx = new AudioCtx();
        master = ctx.createGain();
        master.gain.value = 0.28;
        master.connect(ctx.destination);
      }
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }
      return ctx;
    } catch {
      return null;
    }
  }

  function track(node) {
    activeNodes.add(node);
    if (typeof node.onended !== "undefined") {
      const prev = node.onended;
      node.onended = () => {
        activeNodes.delete(node);
        if (typeof prev === "function") prev();
      };
    }
    return node;
  }

  function tone(audioCtx, { freq, endFreq, type = "sine", start = 0, duration = 0.6, gain = 0.16, attack = 0.015 }) {
    const now = audioCtx.currentTime + start;
    const osc = track(audioCtx.createOscillator());
    const env = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gain, now + Math.min(attack, duration * 0.4));
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(env);
    env.connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  function noiseSweep(audioCtx, { start = 0, duration = 1.1, freqStart = 320, freqEnd = 1800, gain = 0.14, q = 1.6 }) {
    const sampleRate = audioCtx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * duration));
    const buffer = audioCtx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

    const src = track(audioCtx.createBufferSource());
    src.buffer = buffer;

    const filter = audioCtx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.value = q;
    const now = audioCtx.currentTime + start;
    filter.frequency.setValueAtTime(freqStart, now);
    filter.frequency.exponentialRampToValueAtTime(freqEnd, now + duration);

    const env = audioCtx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gain, now + duration * 0.45);
    env.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(env);
    env.connect(master);
    src.start(now);
    src.stop(now + duration + 0.03);
  }

  return {
    isMuted() {
      return muted;
    },
    setMuted(next) {
      muted = !!next;
      if (master && ctx) {
        try {
          master.gain.setTargetAtTime(muted ? 0 : 0.28, ctx.currentTime, 0.02);
        } catch {
          // ignore
        }
      }
    },
    playDescent() {
      const audioCtx = ensureContext();
      if (!audioCtx) return;
      // Ethereal starfall wind & high crystalline twinkle
      noiseSweep(audioCtx, { duration: 1.25, freqStart: 280, freqEnd: 1350, gain: 0.13, q: 1.9 });
      tone(audioCtx, { freq: 523.25, endFreq: 659.25, type: "sine", duration: 1.1, gain: 0.08, attack: 0.2 });
      tone(audioCtx, { freq: 1046.5, type: "triangle", start: 0.18, duration: 0.55, gain: 0.05 });
      tone(audioCtx, { freq: 1318.5, type: "sine", start: 0.48, duration: 0.55, gain: 0.045 });
    },
    playTurnGold() {
      const audioCtx = ensureContext();
      if (!audioCtx) return;
      // Iconic golden transformation swell!
      noiseSweep(audioCtx, { duration: 1.15, freqStart: 700, freqEnd: 3400, gain: 0.18, q: 1.3 });
      tone(audioCtx, { freq: 587.33, endFreq: 880, type: "triangle", duration: 0.9, gain: 0.12, attack: 0.06 });
      tone(audioCtx, { freq: 880, endFreq: 1760, type: "sine", start: 0.04, duration: 1.0, gain: 0.11, attack: 0.05 });
      tone(audioCtx, { freq: 1318.51, type: "sine", start: 0.1, duration: 0.85, gain: 0.09, attack: 0.03 });
      tone(audioCtx, { freq: 1975.53, type: "sine", start: 0.25, duration: 0.75, gain: 0.06, attack: 0.02 });
    },
    playImpact() {
      const audioCtx = ensureContext();
      if (!audioCtx) return;
      // Warm luminous bloom + radiant golden major-9th celesta chord
      tone(audioCtx, { freq: 164.81, endFreq: 55, type: "sine", duration: 0.75, gain: 0.26, attack: 0.008 });
      noiseSweep(audioCtx, { duration: 0.55, freqStart: 2200, freqEnd: 520, gain: 0.14, q: 0.8 });
      const chord = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
      chord.forEach((freq, idx) => {
        tone(audioCtx, {
          freq,
          type: idx % 2 === 0 ? "triangle" : "sine",
          start: idx * 0.045,
          duration: 1.35 - idx * 0.08,
          gain: 0.085 - idx * 0.006,
          attack: 0.012,
        });
      });
    },
    playStarTick(index = 0) {
      const audioCtx = ensureContext();
      if (!audioCtx) return;
      const scale = [1046.5, 1174.66, 1318.51, 1567.98, 2093.0];
      const freq = scale[Math.min(scale.length - 1, Math.max(0, index))];
      tone(audioCtx, { freq, type: "sine", duration: 0.34, gain: 0.065, attack: 0.008 });
      tone(audioCtx, { freq: freq * 2, type: "sine", duration: 0.22, gain: 0.025, attack: 0.006 });
    },
    stop() {
      for (const node of activeNodes) {
        try {
          node.stop();
        } catch {
          // ignore
        }
      }
      activeNodes.clear();
    },
    dispose() {
      this.stop();
      if (ctx) {
        try {
          void ctx.close();
        } catch {
          // ignore
        }
        ctx = null;
        master = null;
      }
    },
  };
}
