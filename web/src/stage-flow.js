/**
 * Pure adaptive execution-flow tree layout for Canvas rendering.
 * - Supports `"auto"` (switches to left-to-right when width >= HORIZONTAL_THRESHOLD, otherwise top-to-bottom),
 *   `"horizontal"` (LR), and `"vertical"` (TB).
 * - Represents concurrent stages (sharing the same `phaseSeq`) as explicit fork/merge parallel groups
 *   (side-by-side in TB mode, stacked vertically in LR mode) with dashed group bounds.
 * - Nests child sub-agents underneath their parent stage.
 */

export const NODE_H = 44;
export const ROOT_H = 50;
export const PAD_X = 16;
export const PAD_Y = 18;
export const WAVE_GAP = 22;
export const FORK_GAP = 10;
export const MERGE_DROP = 18;
export const SPINE_X = 24;
export const HORIZONTAL_THRESHOLD = 520;

// Horizontal (LR) metrics
const H_NODE_W = 158;
const H_ROOT_W = 176;
const H_NODE_H = 46;
const H_WAVE_GAP = 36;
const H_FORK_LEAD = 22;
const H_MERGE_TRAIL = 22;
const H_ROW_GAP = 12;

function isRunning(stage) {
  return stage?.status === "running" || stage?.status === "working" || stage?.running === true;
}

function shortTitle(stage) {
  const raw = String(stage.title || "").trim();
  if (stage.kind === "main") return raw || "主控会话";
  return raw || (stage.kind === "code_agent" ? "编码" : stage.kind === "browser_agent" ? "浏览器" : "分身");
}

function orderCompare(a, b) {
  const aSeq = Number.isFinite(a.phaseSeq) ? a.phaseSeq : null;
  const bSeq = Number.isFinite(b.phaseSeq) ? b.phaseSeq : null;
  if (aSeq !== null && bSeq !== null && aSeq !== bSeq) return aSeq - bSeq;
  const aTime = Number(a.updated || 0);
  const bTime = Number(b.updated || 0);
  if (aTime && bTime && aTime !== bTime) return aTime - bTime;
  return a._index - b._index;
}

/**
 * @param {number} width
 * @param {number} [height]
 * @param {'auto' | 'horizontal' | 'vertical'} [requested]
 */
export function resolveFlowDirection(width, height = 0, requested = "auto") {
  if (requested === "horizontal" || requested === "vertical") return requested;
  // Switch to left-to-right only when the panel is both wide enough and landscape-proportioned;
  // tall right-hand sidebars stay top-to-bottom so the flow fills vertical space cleanly.
  if (height > 0) {
    return Number(width) >= HORIZONTAL_THRESHOLD && Number(width) >= height * 0.85
      ? "horizontal"
      : "vertical";
  }
  return Number(width) >= HORIZONTAL_THRESHOLD ? "horizontal" : "vertical";
}

function buildWaves(rawStages) {
  const stages = (rawStages || []).map((s, i) => ({
    ...s,
    _index: i,
    kind: s.kind || (s.phaseRole || "agent"),
    running: isRunning(s),
    current: Boolean(s.current),
    label: shortTitle(s),
    fullTitle: String(s.fullTitle || s.title || "").trim(),
  }));

  if (!stages.length) return null;

  const rootStage = stages.find((s) => s.kind === "main") || stages[0];
  const children = stages.filter((s) => s.id !== rootStage.id);
  const childIds = new Set(children.map((s) => s.id));

  const nestedByParent = new Map();
  const topChildren = [];
  for (const child of children) {
    if (child.parentId && child.parentId !== rootStage.id && childIds.has(child.parentId)) {
      if (!nestedByParent.has(child.parentId)) nestedByParent.set(child.parentId, []);
      nestedByParent.get(child.parentId).push(child);
    } else {
      topChildren.push(child);
    }
  }
  topChildren.sort(orderCompare);
  for (const list of nestedByParent.values()) list.sort(orderCompare);

  const waves = [];
  for (const item of topChildren) {
    const seq = Number.isFinite(item.phaseSeq) ? item.phaseSeq : null;
    const prev = waves.at(-1);
    if (seq !== null && prev && prev.seq === seq) {
      prev.items.push(item);
    } else {
      waves.push({ seq, items: [item] });
    }
  }

  const currentId = stages.find((s) => s.current)?.id || rootStage.id;
  const containsCurrent = (item) =>
    item.id === currentId || (nestedByParent.get(item.id) || []).some(containsCurrent);
  let activeWaveIndex = -1;
  for (let wi = 0; wi < waves.length; wi++) {
    if (waves[wi].items.some(containsCurrent)) {
      activeWaveIndex = wi;
      break;
    }
  }

  return { stages, rootStage, nestedByParent, waves, currentId, activeWaveIndex, containsCurrent };
}

function layoutVertical(built, viewportWidth) {
  const { rootStage, nestedByParent, waves, currentId, activeWaveIndex, containsCurrent } = built;
  const nodes = [];
  const edges = [];
  const junctions = [];
  const parallelGroups = [];
  const nodeById = new Map();

  const contentLeft = SPINE_X + 22;
  const maxCardW = Math.max(180, viewportWidth - contentLeft - PAD_X);
  const rootW = Math.max(210, viewportWidth - PAD_X * 2);

  const rootNode = {
    id: rootStage.id,
    stage: rootStage,
    kind: rootStage.kind,
    label: rootStage.label,
    fullTitle: rootStage.fullTitle,
    seq: null,
    running: rootStage.running,
    current: rootStage.current,
    x: PAD_X,
    y: PAD_Y,
    w: rootW,
    h: ROOT_H,
    depth: 0,
    parallel: false,
  };
  nodes.push(rootNode);
  nodeById.set(rootNode.id, rootNode);

  let cursorY = rootNode.y + rootNode.h + WAVE_GAP;
  let lastSpineY = rootNode.y + rootNode.h;
  let maxX = rootNode.x + rootNode.w + PAD_X;

  const placeNested = (parentNode, list, depth) => {
    for (const child of list) {
      const indent = Math.min(depth, 2) * 18;
      const x = Math.min(parentNode.x + indent + 16, contentLeft + 36);
      const w = Math.max(140, viewportWidth - x - PAD_X);
      const y = cursorY;
      const node = {
        id: child.id,
        stage: child,
        kind: child.kind,
        label: child.label,
        fullTitle: child.fullTitle,
        seq: Number.isFinite(child.phaseSeq) ? child.phaseSeq : null,
        running: child.running,
        current: child.current,
        x,
        y,
        w,
        h: NODE_H - 4,
        depth,
        parallel: false,
      };
      nodes.push(node);
      nodeById.set(node.id, node);
      maxX = Math.max(maxX, node.x + node.w + PAD_X);

      const fromX = parentNode.x + 14;
      const fromY = parentNode.y + parentNode.h;
      const toX = node.x;
      const toY = node.y + node.h / 2;
      edges.push({
        kind: child.kind,
        type: "nested",
        active: node.current || parentNode.current,
        running: node.running,
        from: { x: fromX, y: fromY },
        c1: { x: fromX, y: toY },
        c2: { x: fromX + (toX - fromX) * 0.55, y: toY },
        to: { x: toX, y: toY },
      });

      cursorY += node.h + 10;
      const grandChildren = nestedByParent.get(child.id);
      if (grandChildren?.length) placeNested(node, grandChildren, depth + 1);
    }
  };

  for (let wi = 0; wi < waves.length; wi++) {
    const wave = waves[wi];
    const onActivePath = activeWaveIndex >= 0 && wi <= activeWaveIndex;
    const isParallel = wave.items.length > 1;
    const waveHasRunning = wave.items.some((i) => i.running);

    if (!isParallel) {
      const item = wave.items[0];
      const y = cursorY;
      const node = {
        id: item.id,
        stage: item,
        kind: item.kind,
        label: item.label,
        fullTitle: item.fullTitle,
        seq: Number.isFinite(item.phaseSeq) ? item.phaseSeq : null,
        running: item.running,
        current: item.current,
        x: contentLeft,
        y,
        w: maxCardW,
        h: NODE_H,
        depth: 1,
        parallel: false,
      };
      nodes.push(node);
      nodeById.set(node.id, node);
      maxX = Math.max(maxX, node.x + node.w + PAD_X);

      const midY = node.y + node.h / 2;
      edges.push({
        kind: "main",
        type: "spine",
        active: onActivePath,
        running: waveHasRunning && wi === waves.length - 1,
        from: { x: SPINE_X, y: lastSpineY },
        c1: { x: SPINE_X, y: (lastSpineY + midY) / 2 },
        c2: { x: SPINE_X, y: (lastSpineY + midY) / 2 },
        to: { x: SPINE_X, y: midY },
      });

      edges.push({
        kind: item.kind,
        type: "branch",
        active: containsCurrent(item),
        running: node.running,
        from: { x: SPINE_X, y: Math.max(lastSpineY, midY - 12) },
        c1: { x: SPINE_X, y: midY },
        c2: { x: SPINE_X + 10, y: midY },
        to: { x: node.x, y: midY },
      });

      junctions.push({
        x: SPINE_X,
        y: midY,
        kind: item.kind,
        active: node.current || onActivePath,
        running: node.running,
        fork: false,
        seq: node.seq,
      });

      lastSpineY = midY;
      cursorY = node.y + node.h + WAVE_GAP;

      const sub = nestedByParent.get(item.id);
      if (sub?.length) {
        cursorY -= WAVE_GAP - 10;
        placeNested(node, sub, 2);
        cursorY += WAVE_GAP - 10;
      }
    } else {
      const forkY = cursorY - 4;
      edges.push({
        kind: "main",
        type: "spine",
        active: onActivePath,
        running: false,
        from: { x: SPINE_X, y: lastSpineY },
        c1: { x: SPINE_X, y: (lastSpineY + forkY) / 2 },
        c2: { x: SPINE_X, y: (lastSpineY + forkY) / 2 },
        to: { x: SPINE_X, y: forkY },
      });
      junctions.push({
        x: SPINE_X,
        y: forkY,
        kind: "fork",
        active: onActivePath,
        running: waveHasRunning,
        fork: true,
        seq: wave.seq,
      });

      const cols = Math.min(2, wave.items.length);
      const groupPadX = 8;
      const groupPadTop = 22;
      const groupPadBottom = 8;
      const innerW = Math.max(180, maxCardW - groupPadX * 2);
      const colW = Math.max(88, Math.floor((innerW - FORK_GAP * (cols - 1)) / cols));
      const groupTop = forkY + 12;
      const rowTop = groupTop + groupPadTop;
      const placedInWave = [];

      for (let idx = 0; idx < wave.items.length; idx++) {
        const item = wave.items[idx];
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const x = contentLeft + groupPadX + col * (colW + FORK_GAP);
        const y = rowTop + row * (NODE_H + 10);
        const node = {
          id: item.id,
          stage: item,
          kind: item.kind,
          label: item.label,
          fullTitle: item.fullTitle,
          seq: Number.isFinite(item.phaseSeq) ? item.phaseSeq : null,
          running: item.running,
          current: item.current,
          x,
          y,
          w: colW,
          h: NODE_H,
          depth: 1,
          parallel: true,
        };
        nodes.push(node);
        nodeById.set(node.id, node);
        placedInWave.push(node);
        maxX = Math.max(maxX, node.x + node.w + groupPadX + PAD_X);

        const toX = node.x + node.w / 2;
        const toY = node.y;
        edges.push({
          kind: item.kind,
          type: "fork",
          active: containsCurrent(item),
          running: node.running,
          from: { x: SPINE_X, y: forkY },
          c1: { x: SPINE_X + (toX - SPINE_X) * 0.48, y: forkY },
          c2: { x: toX, y: forkY + (toY - forkY) * 0.42 },
          to: { x: toX, y: toY },
        });
      }

      const waveBottom = Math.max(...placedInWave.map((n) => n.y + n.h));
      const groupBottom = waveBottom + groupPadBottom;
      const groupW = Math.max(maxCardW, cols * colW + (cols - 1) * FORK_GAP + groupPadX * 2);
      parallelGroups.push({
        x: contentLeft,
        y: groupTop,
        w: groupW,
        h: groupBottom - groupTop,
        count: wave.items.length,
        seq: wave.seq,
        running: waveHasRunning,
        active: wave.items.some(containsCurrent),
      });

      const mergeY = groupBottom + MERGE_DROP;
      for (const node of placedInWave) {
        const fromX = node.x + node.w / 2;
        const fromY = node.y + node.h;
        edges.push({
          kind: node.kind,
          type: "merge",
          active: node.current || activeWaveIndex > wi,
          running: false,
          from: { x: fromX, y: fromY },
          c1: { x: fromX, y: mergeY - 4 },
          c2: { x: SPINE_X + (fromX - SPINE_X) * 0.48, y: mergeY },
          to: { x: SPINE_X, y: mergeY },
        });
      }

      edges.push({
        kind: "main",
        type: "spine-faint",
        active: activeWaveIndex > wi,
        running: false,
        from: { x: SPINE_X, y: forkY },
        c1: { x: SPINE_X, y: (forkY + mergeY) / 2 },
        c2: { x: SPINE_X, y: (forkY + mergeY) / 2 },
        to: { x: SPINE_X, y: mergeY },
      });

      junctions.push({
        x: SPINE_X,
        y: mergeY,
        kind: "merge",
        active: activeWaveIndex > wi,
        running: false,
        fork: false,
        seq: null,
      });

      lastSpineY = mergeY;
      cursorY = mergeY + WAVE_GAP;

      for (const node of placedInWave) {
        const sub = nestedByParent.get(node.id);
        if (sub?.length) placeNested(node, sub, 2);
      }
    }
  }

  return {
    direction: "vertical",
    width: Math.max(viewportWidth, maxX),
    height: Math.max(140, cursorY + PAD_Y),
    nodes,
    edges,
    junctions,
    parallelGroups,
    currentNode: nodeById.get(currentId) || rootNode,
    hasRunning: nodes.some((n) => n.running),
  };
}

function layoutHorizontal(built, viewportWidth, viewportHeight) {
  const { rootStage, nestedByParent, waves, currentId, activeWaveIndex, containsCurrent } = built;
  const nodes = [];
  const edges = [];
  const junctions = [];
  const parallelGroups = [];
  const nodeById = new Map();

  // Compute maximum lane height across waves so the center spine sits nicely inside the viewport.
  let maxStackH = ROOT_H;
  for (const wave of waves) {
    if (wave.items.length > 1) {
      const h = wave.items.length * H_NODE_H + (wave.items.length - 1) * H_ROW_GAP + 34;
      if (h > maxStackH) maxStackH = h;
    }
  }
  const canvasH = Math.max(viewportHeight, maxStackH + PAD_Y * 2 + 24);
  const spineY = Math.round(canvasH / 2);

  const rootNode = {
    id: rootStage.id,
    stage: rootStage,
    kind: rootStage.kind,
    label: rootStage.label,
    fullTitle: rootStage.fullTitle,
    seq: null,
    running: rootStage.running,
    current: rootStage.current,
    x: PAD_X,
    y: Math.round(spineY - ROOT_H / 2),
    w: H_ROOT_W,
    h: ROOT_H,
    depth: 0,
    parallel: false,
  };
  nodes.push(rootNode);
  nodeById.set(rootNode.id, rootNode);

  let cursorX = rootNode.x + rootNode.w;
  let maxY = rootNode.y + rootNode.h + PAD_Y;

  for (let wi = 0; wi < waves.length; wi++) {
    const wave = waves[wi];
    const onActivePath = activeWaveIndex >= 0 && wi <= activeWaveIndex;
    const isParallel = wave.items.length > 1;
    const waveHasRunning = wave.items.some((i) => i.running);

    if (!isParallel) {
      const item = wave.items[0];
      const x = cursorX + H_WAVE_GAP;
      const y = Math.round(spineY - H_NODE_H / 2);
      const node = {
        id: item.id,
        stage: item,
        kind: item.kind,
        label: item.label,
        fullTitle: item.fullTitle,
        seq: Number.isFinite(item.phaseSeq) ? item.phaseSeq : null,
        running: item.running,
        current: item.current,
        x,
        y,
        w: H_NODE_W,
        h: H_NODE_H,
        depth: 1,
        parallel: false,
      };
      nodes.push(node);
      nodeById.set(node.id, node);

      const midX = (cursorX + x) / 2;
      edges.push({
        kind: item.kind,
        type: "spine",
        active: onActivePath,
        running: node.running,
        from: { x: cursorX, y: spineY },
        c1: { x: midX, y: spineY },
        c2: { x: midX, y: spineY },
        to: { x: node.x, y: spineY },
      });

      junctions.push({
        x: node.x,
        y: spineY,
        kind: item.kind,
        active: node.current || onActivePath,
        running: node.running,
        fork: false,
        seq: node.seq,
      });

      cursorX = node.x + node.w;
      maxY = Math.max(maxY, node.y + node.h + PAD_Y);

      // Nested sub-agents drop below the parent card cleanly
      const sub = nestedByParent.get(item.id);
      if (sub?.length) {
        let subY = node.y + node.h + 14;
        for (const child of sub) {
          const cNode = {
            id: child.id,
            stage: child,
            kind: child.kind,
            label: child.label,
            fullTitle: child.fullTitle,
            seq: Number.isFinite(child.phaseSeq) ? child.phaseSeq : null,
            running: child.running,
            current: child.current,
            x: node.x + 12,
            y: subY,
            w: H_NODE_W - 12,
            h: H_NODE_H - 4,
            depth: 2,
            parallel: false,
          };
          nodes.push(cNode);
          nodeById.set(cNode.id, cNode);
          edges.push({
            kind: child.kind,
            type: "nested",
            active: cNode.current || node.current,
            running: cNode.running,
            from: { x: node.x + node.w / 2, y: node.y + node.h },
            c1: { x: node.x + node.w / 2, y: cNode.y + cNode.h / 2 },
            c2: { x: cNode.x - 8, y: cNode.y + cNode.h / 2 },
            to: { x: cNode.x, y: cNode.y + cNode.h / 2 },
          });
          subY += cNode.h + 10;
          maxY = Math.max(maxY, subY + PAD_Y);
        }
      }
    } else {
      // Horizontal parallel diamond: fork junction -> vertically stacked concurrent lanes -> merge junction
      const forkX = cursorX + H_FORK_LEAD;
      edges.push({
        kind: "main",
        type: "spine",
        active: onActivePath,
        running: false,
        from: { x: cursorX, y: spineY },
        c1: { x: (cursorX + forkX) / 2, y: spineY },
        c2: { x: (cursorX + forkX) / 2, y: spineY },
        to: { x: forkX, y: spineY },
      });
      junctions.push({
        x: forkX,
        y: spineY,
        kind: "fork",
        active: onActivePath,
        running: waveHasRunning,
        fork: true,
        seq: wave.seq,
      });

      const groupPadX = 10;
      const groupPadTop = 24;
      const groupPadBottom = 10;
      const totalCardsH = wave.items.length * H_NODE_H + (wave.items.length - 1) * H_ROW_GAP;
      const groupH = totalCardsH + groupPadTop + groupPadBottom;
      const groupX = forkX + 24;
      const groupY = Math.max(PAD_Y, Math.round(spineY - groupH / 2));
      const cardX = groupX + groupPadX;
      const cardW = H_NODE_W;
      const placedInWave = [];

      for (let idx = 0; idx < wave.items.length; idx++) {
        const item = wave.items[idx];
        const y = groupY + groupPadTop + idx * (H_NODE_H + H_ROW_GAP);
        const node = {
          id: item.id,
          stage: item,
          kind: item.kind,
          label: item.label,
          fullTitle: item.fullTitle,
          seq: Number.isFinite(item.phaseSeq) ? item.phaseSeq : null,
          running: item.running,
          current: item.current,
          x: cardX,
          y,
          w: cardW,
          h: H_NODE_H,
          depth: 1,
          parallel: true,
        };
        nodes.push(node);
        nodeById.set(node.id, node);
        placedInWave.push(node);
        maxY = Math.max(maxY, node.y + node.h + groupPadBottom + PAD_Y);

        const toY = node.y + node.h / 2;
        edges.push({
          kind: item.kind,
          type: "fork",
          active: containsCurrent(item),
          running: node.running,
          from: { x: forkX, y: spineY },
          c1: { x: forkX + (cardX - forkX) * 0.55, y: spineY },
          c2: { x: forkX + (cardX - forkX) * 0.45, y: toY },
          to: { x: cardX, y: toY },
        });
      }

      const groupW = cardW + groupPadX * 2;
      parallelGroups.push({
        x: groupX,
        y: groupY,
        w: groupW,
        h: groupH,
        count: wave.items.length,
        seq: wave.seq,
        running: waveHasRunning,
        active: wave.items.some(containsCurrent),
      });

      const mergeX = groupX + groupW + H_MERGE_TRAIL;
      for (const node of placedInWave) {
        const fromX = node.x + node.w;
        const fromY = node.y + node.h / 2;
        edges.push({
          kind: node.kind,
          type: "merge",
          active: node.current || activeWaveIndex > wi,
          running: false,
          from: { x: fromX, y: fromY },
          c1: { x: fromX + (mergeX - fromX) * 0.55, y: fromY },
          c2: { x: fromX + (mergeX - fromX) * 0.45, y: spineY },
          to: { x: mergeX, y: spineY },
        });
      }

      junctions.push({
        x: mergeX,
        y: spineY,
        kind: "merge",
        active: activeWaveIndex > wi,
        running: false,
        fork: false,
        seq: null,
      });

      cursorX = mergeX;
    }
  }

  return {
    direction: "horizontal",
    width: Math.max(viewportWidth, cursorX + PAD_X * 2),
    height: Math.max(canvasH, maxY),
    nodes,
    edges,
    junctions,
    parallelGroups,
    currentNode: nodeById.get(currentId) || rootNode,
    hasRunning: nodes.some((n) => n.running),
  };
}

/**
 * Compute adaptive layout nodes, Bezier edges, parallel groups, and junction dots.
 * @param {Array<object>} rawStages
 * @param {{ width?: number, height?: number, direction?: 'auto' | 'horizontal' | 'vertical' }} [opts]
 */
export function layoutStageFlow(rawStages, opts = {}) {
  const viewportWidth = Math.max(260, Number(opts.width) || 308);
  const viewportHeight = Math.max(180, Number(opts.height) || 420);
  const direction = resolveFlowDirection(viewportWidth, viewportHeight, opts.direction || "auto");
  const built = buildWaves(rawStages);
  if (!built) {
    return {
      direction,
      width: viewportWidth,
      height: Math.max(120, viewportHeight),
      nodes: [],
      edges: [],
      junctions: [],
      parallelGroups: [],
      currentNode: null,
      hasRunning: false,
    };
  }
  return direction === "horizontal"
    ? layoutHorizontal(built, viewportWidth, viewportHeight)
    : layoutVertical(built, viewportWidth);
}

/**
 * Hit-test a point in graph coordinates against rendered nodes (topmost first).
 */
export function hitTestStageNode(layout, x, y) {
  if (!layout?.nodes?.length) return null;
  for (let i = layout.nodes.length - 1; i >= 0; i--) {
    const n = layout.nodes[i];
    if (x >= n.x && x <= n.x + n.w && y >= n.y && y <= n.y + n.h) return n;
  }
  return null;
}
