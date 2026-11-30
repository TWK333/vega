<script setup vapor>
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import Icon from "./Icon.vue";
import { formatBeijing } from "../../shared/time";
import { HORIZONTAL_THRESHOLD, hitTestStageNode, layoutStageFlow } from "./stage-flow.js";

const props = defineProps({
  stages: { type: Array, default: () => [] },
  open: { type: Boolean, default: true },
  overlay: { type: Boolean, default: false },
});
const emit = defineEmits(["open", "close"]);

const asideEl = ref(null);
const canvasEl = ref(null);
const viewportEl = ref(null);
const panelWidth = ref(0); // 0 = adaptive default width from CSS / available container space
const viewWidth = ref(304);
const viewHeight = ref(480);
const directionMode = ref("auto"); // 'auto' | 'horizontal' | 'vertical'
const zoom = ref(1);
const scrollY = ref(0);
const scrollX = ref(0);
const filterKind = ref("");
const hovered = ref(null);
const tooltipPos = ref({ x: 0, y: 0 });
const dragging = ref(false);
const resizing = ref(false);

const ROLE_META = {
  main: { label: "主控", accent: "#4f46e5", soft: "#eef2ff", border: "#c7d2fe" },
  browser_agent: { label: "浏览器", accent: "#0284c7", soft: "#e0f2fe", border: "#bae6fd" },
  code_agent: { label: "编码", accent: "#059669", soft: "#ecfdf5", border: "#a7f3d0" },
  agent: { label: "分身", accent: "#7c3aed", soft: "#f5f3ff", border: "#ddd6fe" },
};
const roleOf = (kind) => ROLE_META[kind] || ROLE_META.agent;

const counts = computed(() => {
  const c = { browser_agent: 0, code_agent: 0, agent: 0, running: 0, parallelWaves: 0 };
  for (const s of props.stages) {
    if (s.kind === "browser_agent") c.browser_agent++;
    else if (s.kind === "code_agent") c.code_agent++;
    else if (s.kind !== "main") c.agent++;
    if (s.status === "running" || s.status === "working" || s.running) c.running++;
  }
  c.parallelWaves = layout.value.parallelGroups?.length || 0;
  return c;
});

const layout = computed(() =>
  layoutStageFlow(props.stages, {
    width: Math.max(264, viewWidth.value),
    height: Math.max(180, viewHeight.value),
    direction: directionMode.value,
  }),
);

const effectiveDirection = computed(() => layout.value.direction);
const directionLabel = computed(() =>
  directionMode.value === "auto"
    ? (effectiveDirection.value === "horizontal" ? "自动·横" : "自动·竖")
    : directionMode.value === "horizontal" ? "横排 →" : "竖排 ↓",
);

const asideStyle = computed(() => {
  if (props.overlay || !panelWidth.value) return undefined;
  return { width: panelWidth.value + "px" };
});

function cycleDirection() {
  const order = ["auto", "horizontal", "vertical"];
  const next = order[(order.indexOf(directionMode.value) + 1) % order.length];
  directionMode.value = next;
  // When user explicitly picks horizontal while sidebar is narrow, widen gently if room allows.
  if (next === "horizontal" && !props.overlay && viewWidth.value < HORIZONTAL_THRESHOLD) {
    const parentW = asideEl.value?.parentElement?.getBoundingClientRect()?.width || 0;
    if (parentW >= 1040) {
      panelWidth.value = Math.min(Math.round(parentW * 0.48), Math.max(HORIZONTAL_THRESHOLD + 40, 560));
    }
  }
  centerOnCurrent(true);
}

function clampScroll() {
  const z = zoom.value;
  const maxY = Math.max(0, layout.value.height * z - viewHeight.value);
  const maxX = Math.max(0, layout.value.width * z - viewWidth.value);
  scrollY.value = Math.max(0, Math.min(maxY, scrollY.value));
  scrollX.value = Math.max(0, Math.min(maxX, scrollX.value));
}

function centerOnCurrent(instant = false) {
  const cur = layout.value.currentNode;
  if (!cur) return;
  const z = zoom.value;
  const maxX = Math.max(0, layout.value.width * z - viewWidth.value);
  const maxY = Math.max(0, layout.value.height * z - viewHeight.value);
  const targetX = Math.max(0, Math.min(maxX, (cur.x + cur.w / 2) * z - viewWidth.value * 0.45));
  const targetY = Math.max(0, Math.min(maxY, (cur.y + cur.h / 2) * z - viewHeight.value * 0.45));
  if (instant || (Math.abs(targetX - scrollX.value) < 2 && Math.abs(targetY - scrollY.value) < 2)) {
    scrollX.value = targetX;
    scrollY.value = targetY;
    clampScroll();
    scheduleDraw();
    return;
  }
  animScrollTarget = { x: targetX, y: targetY };
  ensureLoop();
}

function setZoom(next) {
  const prev = zoom.value;
  const clamped = Math.max(0.6, Math.min(1.45, Math.round(next * 100) / 100));
  if (clamped === prev) return;
  const midX = (scrollX.value + viewWidth.value / 2) / prev;
  const midY = (scrollY.value + viewHeight.value / 2) / prev;
  zoom.value = clamped;
  scrollX.value = midX * clamped - viewWidth.value / 2;
  scrollY.value = midY * clamped - viewHeight.value / 2;
  clampScroll();
  scheduleDraw();
}

function resetView() {
  zoom.value = 1;
  centerOnCurrent(true);
}

function toggleFilter(kind) {
  filterKind.value = filterKind.value === kind ? "" : kind;
  scheduleDraw();
}

// ---------- Resize handle (drag left edge to widen into horizontal LR flow) ----------
let resizeState = null;

function onResizeDown(e) {
  if (props.overlay || e.button !== 0) return;
  e.preventDefault();
  const rect = asideEl.value?.getBoundingClientRect();
  if (!rect) return;
  resizing.value = true;
  resizeState = { id: e.pointerId, startX: e.clientX, startW: rect.width };
  e.currentTarget?.setPointerCapture?.(e.pointerId);
}

function onResizeMove(e) {
  if (!resizeState || resizeState.id !== e.pointerId) return;
  const parentW = asideEl.value?.parentElement?.getBoundingClientRect()?.width || window.innerWidth;
  const maxW = Math.max(320, Math.min(780, Math.floor(parentW * 0.62)));
  const next = Math.max(268, Math.min(maxW, Math.round(resizeState.startW + (resizeState.startX - e.clientX))));
  panelWidth.value = next;
}

function onResizeUp(e) {
  if (!resizeState || resizeState.id !== e.pointerId) return;
  resizeState = null;
  resizing.value = false;
  e.currentTarget?.releasePointerCapture?.(e.pointerId);
}

// ---------- Canvas drawing helpers ----------
function roundedRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function bezierPoint(p0, p1, p2, p3, t) {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
}

function drawRoleGlyph(ctx, kind, cx, cy, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.45;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (kind === "main") {
    ctx.beginPath();
    ctx.arc(cx, cy, 4.8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 2, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "browser_agent") {
    ctx.beginPath();
    ctx.arc(cx, cy, 5.2, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 5, cy);
    ctx.lineTo(cx + 5, cy);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, cy, 2.4, 5.2, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (kind === "code_agent") {
    ctx.beginPath();
    ctx.moveTo(cx - 2.3, cy - 3.6);
    ctx.lineTo(cx - 5.3, cy);
    ctx.lineTo(cx - 2.3, cy + 3.6);
    ctx.moveTo(cx + 2.3, cy - 3.6);
    ctx.lineTo(cx + 5.3, cy);
    ctx.lineTo(cx + 2.3, cy + 3.6);
    ctx.moveTo(cx + 0.9, cy - 4.2);
    ctx.lineTo(cx - 0.9, cy + 4.2);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(cx, cy - 5.2);
    ctx.lineTo(cx + 4.2, cy);
    ctx.lineTo(cx, cy + 5.2);
    ctx.lineTo(cx - 4.2, cy);
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

function clipText(ctx, text, maxWidth) {
  if (!text || maxWidth <= 8) return "";
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(text.slice(0, mid) + "…").width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return lo > 0 ? text.slice(0, lo) + "…" : "…";
}

function readTheme() {
  const el = viewportEl.value || document.documentElement;
  const cs = typeof getComputedStyle === "function" ? getComputedStyle(el) : null;
  const pick = (name, fallback) => cs?.getPropertyValue(name)?.trim() || fallback;
  return {
    bg: pick("--bg", "#f8fafc"),
    surface: pick("--surface", "#ffffff"),
    surface2: pick("--surface-2", "#f1f5f9"),
    border: pick("--border", "#e2e8f0"),
    borderStrong: pick("--border-strong", "#cbd5e1"),
    text: pick("--text", "#0f172a"),
    text2: pick("--text-2", "#334155"),
    muted: pick("--muted", "#64748b"),
    faint: pick("--faint", "#94a3b8"),
    accent: pick("--accent", "#3b82f6"),
    ok: pick("--ok", "#10b981"),
  };
}

let rafId = 0;
let needsRedraw = false;
let animScrollTarget = null;

function draw(now = performance.now()) {
  rafId = 0;
  needsRedraw = false;
  const canvas = canvasEl.value;
  if (!canvas) return;
  const W = Math.max(1, Math.floor(viewWidth.value));
  const H = Math.max(1, Math.floor(viewHeight.value));
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const targetW = Math.round(W * dpr);
  const targetH = Math.round(H * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  if (animScrollTarget !== null) {
    const dx = animScrollTarget.x - scrollX.value;
    const dy = animScrollTarget.y - scrollY.value;
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {
      scrollX.value = animScrollTarget.x;
      scrollY.value = animScrollTarget.y;
      animScrollTarget = null;
    } else {
      scrollX.value += dx * 0.24;
      scrollY.value += dy * 0.24;
    }
    clampScroll();
  }

  const theme = readTheme();
  const z = zoom.value;
  const sx = scrollX.value;
  const sy = scrollY.value;
  const graph = layout.value;
  const filter = filterKind.value;
  const hoverId = hovered.value?.id || "";
  const pulse = (Math.sin(now / 360) + 1) / 2;
  const flowT = (now % 1600) / 1600;

  ctx.save();
  ctx.scale(dpr, dpr);

  // Subtle dot-grid canvas backdrop
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);
  const step = 18 * z;
  if (step >= 10) {
    ctx.fillStyle = theme.border;
    const ox = ((-sx % step) + step) % step;
    const oy = ((-sy % step) + step) % step;
    for (let x = ox; x < W; x += step) {
      for (let y = oy; y < H; y += step) {
        ctx.fillRect(x - 0.6, y - 0.6, 1.3, 1.3);
      }
    }
  }

  ctx.save();
  ctx.translate(-sx, -sy);
  ctx.scale(z, z);

  // 0) Concurrent / parallel group containers
  for (const grp of graph.parallelGroups || []) {
    ctx.save();
    roundedRect(ctx, grp.x, grp.y, grp.w, grp.h, 12);
    ctx.fillStyle = grp.running
      ? "rgba(79, 70, 229, 0.075)"
      : grp.active
        ? "rgba(79, 70, 229, 0.055)"
        : "rgba(99, 102, 241, 0.035)";
    ctx.fill();
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = grp.running || grp.active ? "#818cf8" : theme.borderStrong;
    ctx.lineWidth = grp.running ? 1.5 : 1.15;
    ctx.stroke();
    ctx.setLineDash([]);

    // Parallel badge at top-left of the group frame
    const badge = `并发 ×${grp.count}${grp.seq !== null ? " · #" + grp.seq : ""}`;
    ctx.font = "600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace";
    const bw = Math.ceil(ctx.measureText(badge).width) + 12;
    roundedRect(ctx, grp.x + 8, grp.y + 4, bw, 15, 7.5);
    ctx.fillStyle = grp.running || grp.active ? "#eef2ff" : theme.surface;
    ctx.fill();
    ctx.strokeStyle = grp.running || grp.active ? "#a5b4fc" : theme.border;
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.fillStyle = grp.running || grp.active ? "#4f46e5" : theme.muted;
    ctx.textBaseline = "middle";
    ctx.fillText(badge, grp.x + 14, grp.y + 11.8);
    ctx.restore();
  }

  // 1) Edges (inactive first, then active/running on top)
  const sortedEdges = [...graph.edges].sort((a, b) => Number(a.active || a.running) - Number(b.active || b.running));
  for (const edge of sortedEdges) {
    const meta = roleOf(edge.kind);
    const dimmed = filter && edge.kind !== "main" && edge.kind !== filter && !edge.active;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(edge.from.x, edge.from.y);
    ctx.bezierCurveTo(edge.c1.x, edge.c1.y, edge.c2.x, edge.c2.y, edge.to.x, edge.to.y);

    if (edge.type === "spine-faint") {
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = edge.active ? meta.accent : theme.borderStrong;
      ctx.globalAlpha = edge.active ? 0.55 : 0.45;
      ctx.lineWidth = 1.25;
      ctx.stroke();
    } else if (edge.running) {
      ctx.strokeStyle = meta.accent;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = 1.9;
      ctx.stroke();

      const pt = bezierPoint(edge.from, edge.c1, edge.c2, edge.to, flowT);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = meta.accent;
      ctx.globalAlpha = 0.95;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 6, 0, Math.PI * 2);
      ctx.globalAlpha = 0.24;
      ctx.fill();
    } else if (edge.active) {
      ctx.strokeStyle = edge.kind === "main" ? theme.accent : meta.accent;
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 4.5;
      ctx.stroke();
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1.85;
      ctx.stroke();
    } else {
      ctx.strokeStyle = theme.borderStrong;
      ctx.globalAlpha = dimmed ? 0.3 : 0.85;
      ctx.lineWidth = 1.35;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 2) Spine junction dots / fork diamonds
  for (const j of graph.junctions) {
    const meta = j.kind === "fork" || j.kind === "merge" ? ROLE_META.main : roleOf(j.kind);
    ctx.save();
    if (j.fork) {
      ctx.translate(j.x, j.y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = j.active || j.running ? meta.accent : theme.surface;
      ctx.strokeStyle = j.active || j.running ? meta.accent : theme.borderStrong;
      ctx.lineWidth = 1.5;
      ctx.fillRect(-3.8, -3.8, 7.6, 7.6);
      ctx.strokeRect(-3.8, -3.8, 7.6, 7.6);
    } else {
      ctx.beginPath();
      ctx.arc(j.x, j.y, j.active ? 3.8 : 2.8, 0, Math.PI * 2);
      ctx.fillStyle = j.active || j.running ? meta.accent : theme.surface;
      ctx.strokeStyle = j.active || j.running ? meta.accent : theme.borderStrong;
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3) Stage nodes
  for (const node of graph.nodes) {
    const meta = roleOf(node.kind);
    const isHover = node.id === hoverId;
    const isActive = node.current;
    const isMatch = !filter || node.kind === "main" || node.kind === filter;

    ctx.save();
    if (!isMatch && !isActive && !isHover) ctx.globalAlpha = 0.32;

    if (isActive || isHover) {
      ctx.shadowColor = isActive ? meta.accent + "38" : "rgba(15, 23, 42, 0.12)";
      ctx.shadowBlur = isActive ? 14 : 10;
      ctx.shadowOffsetY = isActive ? 3 : 2;
    } else {
      ctx.shadowColor = "rgba(15, 23, 42, 0.04)";
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 1;
    }

    roundedRect(ctx, node.x, node.y, node.w, node.h, 10);
    ctx.fillStyle = isActive ? meta.soft : theme.surface;
    ctx.fill();

    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    ctx.strokeStyle = isActive || isHover ? meta.accent : theme.border;
    ctx.lineWidth = isActive ? 1.8 : isHover ? 1.4 : 1;
    ctx.stroke();

    // Left colored accent strip
    ctx.save();
    roundedRect(ctx, node.x, node.y, node.w, node.h, 10);
    ctx.clip();
    ctx.fillStyle = meta.accent;
    ctx.globalAlpha = (isMatch || isActive || isHover ? 1 : 0.32) * (isActive ? 1 : 0.72);
    ctx.fillRect(node.x, node.y, 3.5, node.h);
    ctx.restore();

    const compact = node.w < 165;
    const iconBgX = node.x + (compact ? 10 : 12);
    const iconSize = compact ? 20 : 24;
    const iconBgY = node.y + (node.h - iconSize) / 2;
    roundedRect(ctx, iconBgX, iconBgY, iconSize, iconSize, 7);
    ctx.fillStyle = isActive ? theme.surface : meta.soft;
    ctx.fill();
    drawRoleGlyph(ctx, node.kind, iconBgX + iconSize / 2, iconBgY + iconSize / 2, meta.accent);

    const textX = iconBgX + iconSize + (compact ? 6 : 8);
    const rightReserve = node.running ? 18 : 8;
    const availW = node.x + node.w - textX - rightReserve;

    if (node.kind === "main") {
      ctx.font = "600 12px system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.fillStyle = theme.text;
      ctx.textBaseline = "middle";
      ctx.fillText(clipText(ctx, node.label, availW), textX, node.y + node.h * 0.37);

      ctx.font = "500 10.5px system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.fillStyle = meta.accent;
      const sub = node.running ? "主控 · 执行中" : `主控 · ${props.stages.length - 1} 阶段`;
      ctx.fillText(clipText(ctx, sub, availW), textX, node.y + node.h * 0.71);
    } else if (compact) {
      ctx.font = "600 11.5px system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.fillStyle = isActive ? meta.accent : theme.text;
      ctx.textBaseline = "middle";
      const titleText = node.seq !== null ? `${meta.label} #${node.seq}` : node.label;
      ctx.fillText(clipText(ctx, titleText, availW), textX, node.y + node.h * 0.37);

      ctx.font = "500 10px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = theme.muted;
      const timeStr = node.stage.updated ? formatBeijing(node.stage.updated).slice(11, 19) : "";
      const sub = node.running ? "运行中" : node.parallel ? (timeStr || "并发分支") : (timeStr || meta.label);
      ctx.fillText(clipText(ctx, sub, availW), textX, node.y + node.h * 0.72);
    } else {
      ctx.font = "600 12px system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.fillStyle = isActive ? meta.accent : theme.text;
      ctx.textBaseline = "middle";
      const seqLabel = node.seq !== null ? `#${node.seq}` : "";
      let seqPillW = 0;
      if (seqLabel) {
        ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
        seqPillW = Math.ceil(ctx.measureText(seqLabel).width) + 12;
      }
      ctx.font = "600 12px system-ui, -apple-system, 'Segoe UI', sans-serif";
      const cleaned = node.fullTitle.replace(/^\[(?:浏览器|编码)阶段\]\s*/, "") || node.label;
      const primaryLine = node.kind === "browser_agent" || node.kind === "code_agent"
        ? `${meta.label}阶段`
        : cleaned;
      ctx.fillText(clipText(ctx, primaryLine, Math.max(40, availW - seqPillW - 6)), textX, node.y + node.h * 0.37);

      ctx.font = "400 10.5px system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.fillStyle = theme.muted;
      const timeStr = node.stage.updated ? formatBeijing(node.stage.updated).slice(11, 19) : "";
      const subText = node.running ? `执行中${timeStr ? " · " + timeStr : ""}` : (timeStr || cleaned);
      ctx.fillText(clipText(ctx, subText, Math.max(40, availW - seqPillW - 6)), textX, node.y + node.h * 0.72);

      if (seqLabel) {
        const px = node.x + node.w - rightReserve - seqPillW;
        const py = node.y + (node.h - 18) / 2;
        roundedRect(ctx, px, py, seqPillW, 18, 9);
        ctx.fillStyle = isActive ? theme.surface : theme.surface2;
        ctx.fill();
        ctx.font = "600 10px ui-monospace, SFMono-Regular, Menlo, monospace";
        ctx.fillStyle = isActive ? meta.accent : theme.muted;
        ctx.textAlign = "center";
        ctx.fillText(seqLabel, px + seqPillW / 2, py + 9.5);
        ctx.textAlign = "left";
      }
    }

    if (node.running) {
      const dx = node.x + node.w - 11;
      const dy = node.y + node.h / 2;
      ctx.beginPath();
      ctx.arc(dx, dy, 3.5 + pulse * 4.2, 0, Math.PI * 2);
      ctx.fillStyle = meta.accent;
      ctx.globalAlpha = 0.28 * (1 - pulse * 0.6);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(dx, dy, 3.2, 0, Math.PI * 2);
      ctx.globalAlpha = 1;
      ctx.fill();
    }

    ctx.restore();
  }

  ctx.restore();

  // 4) Minimalist scrollbar indicators (vertical and/or horizontal)
  const contentW = graph.width * z;
  const contentH = graph.height * z;
  if (contentH > H + 2) {
    const pad = 6;
    const trackH = H - pad * 2 - (contentW > W + 2 ? 8 : 0);
    const thumbH = Math.max(26, (H / contentH) * trackH);
    const ratio = sy / Math.max(1, contentH - H);
    roundedRect(ctx, W - 7, pad + ratio * (trackH - thumbH), 4, thumbH, 2);
    ctx.fillStyle = theme.faint;
    ctx.globalAlpha = dragging.value ? 0.65 : 0.35;
    ctx.fill();
  }
  if (contentW > W + 2) {
    const pad = 6;
    const trackW = W - pad * 2 - (contentH > H + 2 ? 8 : 0);
    const thumbW = Math.max(26, (W / contentW) * trackW);
    const ratio = sx / Math.max(1, contentW - W);
    roundedRect(ctx, pad + ratio * (trackW - thumbW), H - 7, thumbW, 4, 2);
    ctx.fillStyle = theme.faint;
    ctx.globalAlpha = dragging.value ? 0.65 : 0.35;
    ctx.fill();
  }

  ctx.restore();

  if (graph.hasRunning || animScrollTarget !== null) {
    ensureLoop();
  }
}

function scheduleDraw() {
  if (rafId || needsRedraw) return;
  needsRedraw = true;
  rafId = requestAnimationFrame(draw);
}

function ensureLoop() {
  if (!rafId) rafId = requestAnimationFrame(draw);
}

// ---------- Pointer & wheel interaction ----------
let pointerState = null;

function eventToGraph(e) {
  const rect = canvasEl.value?.getBoundingClientRect();
  if (!rect) return { gx: 0, gy: 0, lx: 0, ly: 0 };
  const lx = e.clientX - rect.left;
  const ly = e.clientY - rect.top;
  return {
    lx,
    ly,
    gx: (lx + scrollX.value) / zoom.value,
    gy: (ly + scrollY.value) / zoom.value,
  };
}

function onPointerDown(e) {
  if (e.button !== 0) return;
  animScrollTarget = null;
  pointerState = {
    id: e.pointerId,
    startX: e.clientX,
    startY: e.clientY,
    startScrollX: scrollX.value,
    startScrollY: scrollY.value,
    moved: false,
  };
  canvasEl.value?.setPointerCapture?.(e.pointerId);
}

function onPointerMove(e) {
  if (pointerState && pointerState.id === e.pointerId) {
    const dx = e.clientX - pointerState.startX;
    const dy = e.clientY - pointerState.startY;
    if (!pointerState.moved && Math.hypot(dx, dy) > 4) {
      pointerState.moved = true;
      dragging.value = true;
      hovered.value = null;
    }
    if (pointerState.moved) {
      scrollX.value = pointerState.startScrollX - dx;
      scrollY.value = pointerState.startScrollY - dy;
      clampScroll();
      scheduleDraw();
      return;
    }
  }
  const { gx, gy, lx, ly } = eventToGraph(e);
  const hit = hitTestStageNode(layout.value, gx, gy);
  if (hit?.id !== hovered.value?.id) {
    hovered.value = hit;
    scheduleDraw();
  }
  if (hit) {
    tooltipPos.value = { x: lx, y: Math.max(76, Math.min(viewHeight.value - 10, ly - 10)) };
  }
}

function onPointerUp(e) {
  if (!pointerState || pointerState.id !== e.pointerId) return;
  const moved = pointerState.moved;
  pointerState = null;
  dragging.value = false;
  canvasEl.value?.releasePointerCapture?.(e.pointerId);
  if (!moved) {
    const { gx, gy } = eventToGraph(e);
    const hit = hitTestStageNode(layout.value, gx, gy);
    if (hit && !hit.current) emit("open", hit.id);
  }
  scheduleDraw();
}

function onPointerLeave() {
  if (hovered.value) {
    hovered.value = null;
    scheduleDraw();
  }
}

function onWheel(e) {
  animScrollTarget = null;
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    setZoom(zoom.value + (e.deltaY < 0 ? 0.1 : -0.1));
    return;
  }
  e.preventDefault();
  const z = zoom.value;
  const canScrollX = layout.value.width * z > viewWidth.value + 2;
  const canScrollY = layout.value.height * z > viewHeight.value + 2;
  if (effectiveDirection.value === "horizontal" && canScrollX && !e.shiftKey && Math.abs(e.deltaX) < Math.abs(e.deltaY) && !canScrollY) {
    scrollX.value += e.deltaY;
  } else if (effectiveDirection.value === "horizontal" && e.shiftKey) {
    scrollX.value += e.deltaY;
  } else if (effectiveDirection.value === "horizontal" && canScrollX && Math.abs(e.deltaX) === 0) {
    // In horizontal LR mode, vertical wheel pans smoothly along the primary left-to-right flow axis.
    scrollX.value += e.deltaY;
  } else {
    scrollY.value += e.deltaY;
    scrollX.value += e.deltaX;
  }
  clampScroll();
  scheduleDraw();
}

let ro;
onMounted(() => {
  const el = viewportEl.value;
  if (el) {
    const syncSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const prevDir = effectiveDirection.value;
        viewWidth.value = rect.width;
        viewHeight.value = rect.height;
        clampScroll();
        if (effectiveDirection.value !== prevDir) centerOnCurrent(true);
        scheduleDraw();
      }
    };
    syncSize();
    if (typeof ResizeObserver === "function") {
      ro = new ResizeObserver(syncSize);
      ro.observe(el);
    }
  }
  centerOnCurrent(true);
  scheduleDraw();
});

onBeforeUnmount(() => {
  ro?.disconnect();
  if (rafId) cancelAnimationFrame(rafId);
  rafId = 0;
});

watch(
  () => props.stages.map((s) => `${s.id}:${s.current}:${s.status}:${s.phaseSeq}`).join("|"),
  (_next, prev) => {
    clampScroll();
    if (!prev) centerOnCurrent(true);
    else centerOnCurrent(false);
    scheduleDraw();
  },
);

watch(() => props.open, (isOpen) => {
  if (isOpen) {
    setTimeout(() => {
      const rect = viewportEl.value?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        viewWidth.value = rect.width;
        viewHeight.value = rect.height;
      }
      centerOnCurrent(true);
      scheduleDraw();
    }, 0);
  }
});
</script>

<template>
  <aside
    v-if="open"
    ref="asideEl"
    class="stage-flow-aside"
    :class="{ overlay, resizing }"
    :style="asideStyle"
    aria-label="执行流程树"
  >
    <div
      v-if="!overlay"
      class="flow-resizer"
      title="拖动调整宽度（拉宽自动切换为从左到右横排）"
      aria-hidden="true"
      @pointerdown="onResizeDown"
      @pointermove="onResizeMove"
      @pointerup="onResizeUp"
      @pointercancel="onResizeUp"
    ></div>

    <header class="flow-head">
      <div class="flow-title">
        <Icon name="graph" :size="15" />
        <strong>执行流程树</strong>
        <span class="flow-count">{{ stages.length }}</span>
      </div>
      <div class="flow-actions">
        <button
          type="button"
          class="dir-btn"
          :title="directionMode === 'auto' ? '自适应方向（宽屏从左到右，窄栏从上到下）；点击手动切换' : '点击切换方向（自动 / 横排 / 竖排）'"
          @click="cycleDirection"
        >{{ directionLabel }}</button>
        <button type="button" class="icon sm" title="定位到当前节点" aria-label="定位到当前节点" @click="centerOnCurrent(false)"><Icon name="maximize" :size="13" /></button>
        <button type="button" class="icon sm" title="收起流程树" aria-label="收起流程树" @click="emit('close')"><Icon name="close" :size="14" /></button>
      </div>
    </header>

    <div class="flow-legend">
      <button
        v-if="counts.browser_agent"
        type="button"
        class="legend-pill browser"
        :class="{ active: filterKind === 'browser_agent' }"
        @click="toggleFilter('browser_agent')"
      ><i aria-hidden="true"></i>浏览器 {{ counts.browser_agent }}</button>
      <button
        v-if="counts.code_agent"
        type="button"
        class="legend-pill code"
        :class="{ active: filterKind === 'code_agent' }"
        @click="toggleFilter('code_agent')"
      ><i aria-hidden="true"></i>编码 {{ counts.code_agent }}</button>
      <button
        v-if="counts.agent"
        type="button"
        class="legend-pill agent"
        :class="{ active: filterKind === 'agent' }"
        @click="toggleFilter('agent')"
      ><i aria-hidden="true"></i>分身 {{ counts.agent }}</button>
      <span v-if="counts.parallelWaves" class="legend-parallel" title="同一序号并发执行的阶段">并发 {{ counts.parallelWaves }}</span>
      <span class="zoom-controls">
        <button type="button" class="zoom-btn" title="缩小" aria-label="缩小" @click="setZoom(zoom - 0.15)">−</button>
        <button type="button" class="zoom-reset" title="重置视图" @click="resetView">{{ Math.round(zoom * 100) }}%</button>
        <button type="button" class="zoom-btn" title="放大" aria-label="放大" @click="setZoom(zoom + 0.15)">+</button>
      </span>
    </div>

    <div
      ref="viewportEl"
      class="flow-canvas-wrap"
      :class="{ dragging, hovering: !!hovered && !hovered.current }"
    >
      <canvas
        ref="canvasEl"
        class="flow-canvas"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @pointerleave="onPointerLeave"
        @wheel="onWheel"
      ></canvas>

      <div
        v-if="hovered"
        class="flow-tooltip"
        :style="{ top: tooltipPos.y + 'px' }"
        role="tooltip"
      >
        <div class="tooltip-head">
          <span class="tooltip-role" :style="{ color: roleOf(hovered.kind).accent }">{{ roleOf(hovered.kind).label }}</span>
          <span v-if="hovered.seq !== null" class="tooltip-seq">#{{ hovered.seq }}</span>
          <span v-if="hovered.parallel" class="tooltip-par">并发</span>
          <span v-if="hovered.running" class="tooltip-live">运行中</span>
          <span v-else-if="hovered.current" class="tooltip-cur">当前查看</span>
        </div>
        <p class="tooltip-title">{{ hovered.fullTitle || hovered.label }}</p>
        <time v-if="hovered.stage.updated" class="tooltip-time">{{ formatBeijing(hovered.stage.updated) }}</time>
      </div>
    </div>

    <nav class="sr-only" aria-label="会话与分身">
      <button
        v-for="item in stages"
        :key="item.id"
        type="button"
        :aria-current="item.current ? 'page' : undefined"
        :disabled="item.current"
        @click="emit('open', item.id)"
      >{{ item.title }}</button>
    </nav>
  </aside>
</template>

<style scoped>
.stage-flow-aside {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: none;
  width: clamp(300px, 34%, 560px);
  min-width: 268px;
  min-height: 0;
  border-left: 1px solid var(--border);
  background: var(--bg);
}
.stage-flow-aside.resizing { user-select: none; }
.stage-flow-aside.overlay {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 25;
  width: min(360px, 92vw);
  box-shadow: var(--sh-lg, 0 12px 32px rgba(15, 23, 42, 0.16));
}
.flow-resizer {
  position: absolute;
  top: 0;
  bottom: 0;
  left: -3px;
  z-index: 10;
  width: 6px;
  cursor: col-resize;
  transition: background .15s;
}
.flow-resizer:hover, .stage-flow-aside.resizing .flow-resizer { background: color-mix(in srgb, var(--accent) 45%, transparent); }
.flow-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex: none;
  height: 44px;
  padding: 0 8px 0 14px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
}
.flow-title {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  color: var(--text);
  font-size: 13px;
}
.flow-title > .icon-svg { color: var(--accent); flex: none; }
.flow-count {
  padding: 0 6px;
  border-radius: 999px;
  background: var(--surface-2);
  color: var(--muted);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.flow-actions { display: flex; align-items: center; gap: 3px; flex: none; }
.dir-btn {
  height: 24px;
  min-height: 24px;
  padding: 0 7px;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface-2);
  color: var(--text-2);
  font-size: 11px;
  font-weight: 500;
  white-space: nowrap;
}
.dir-btn:hover { background: var(--surface); border-color: var(--border-strong, var(--border)); color: var(--text); }
.flow-legend {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  flex: none;
  padding: 7px 10px;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
}
.legend-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  min-height: 22px;
  padding: 0 7px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
  color: var(--text-2);
  font-size: 11px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.legend-pill i { width: 6px; height: 6px; border-radius: 50%; }
.legend-pill.browser i { background: #0284c7; }
.legend-pill.code i { background: #059669; }
.legend-pill.agent i { background: #7c3aed; }
.legend-pill.active.browser { border-color: #0284c7; background: #e0f2fe; color: #0369a1; }
.legend-pill.active.code { border-color: #059669; background: #ecfdf5; color: #047857; }
.legend-pill.active.agent { border-color: #7c3aed; background: #f5f3ff; color: #6d28d9; }
.legend-parallel {
  padding: 0 6px;
  height: 20px;
  line-height: 20px;
  border-radius: 999px;
  border: 1px dashed #a5b4fc;
  background: #eef2ff;
  color: #4f46e5;
  font-size: 10.5px;
  font-weight: 600;
}
.zoom-controls {
  display: inline-flex;
  align-items: center;
  margin-left: auto;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--surface-2);
  overflow: hidden;
}
.zoom-btn, .zoom-reset {
  min-height: 20px;
  height: 20px;
  padding: 0 5px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--muted);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.zoom-btn:hover, .zoom-reset:hover { background: var(--surface); color: var(--text); }
.flow-canvas-wrap {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  user-select: none;
  touch-action: none;
  cursor: grab;
}
.flow-canvas-wrap.dragging { cursor: grabbing; }
.flow-canvas-wrap.hovering { cursor: pointer; }
.flow-canvas { display: block; width: 100%; height: 100%; }
.flow-tooltip {
  position: absolute;
  left: 10px;
  right: 10px;
  z-index: 5;
  pointer-events: none;
  padding: 8px 10px;
  border: 1px solid var(--border-strong, var(--border));
  border-radius: 9px;
  background: color-mix(in srgb, var(--surface) 95%, transparent);
  backdrop-filter: blur(6px);
  box-shadow: 0 6px 20px rgba(15, 23, 42, 0.12);
  transform: translateY(-100%);
}
.tooltip-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 3px;
  font-size: 11px;
  font-weight: 600;
}
.tooltip-seq { color: var(--muted); font-family: var(--mono); }
.tooltip-par { padding: 0 5px; border-radius: 4px; background: #eef2ff; color: #4f46e5; font-size: 10px; }
.tooltip-live { margin-left: auto; color: var(--ok); }
.tooltip-cur { margin-left: auto; color: var(--accent); }
.tooltip-title {
  margin: 0;
  color: var(--text);
  font-size: 11.5px;
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}
.tooltip-time { display: block; margin-top: 4px; color: var(--muted); font-size: 10.5px; font-variant-numeric: tabular-nums; }
</style>
