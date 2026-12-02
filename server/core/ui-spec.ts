// Pure Figma -> Executable Design Spec JSON parser, CSS value normalizer,
// assertion evaluator, pre-flight hard-wall classifier, and Markdown report builder.
import { assert, type Obj } from "./util";

export type RgbaColor = { r: number; g: number; b: number; a: number };

export type DesignSpecBox = {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  tolerancePx?: number;
};

export type DesignSpecItem = {
  id: string;
  selector: string;
  label?: string;
  box?: DesignSpecBox;
  styles?: Record<string, string | number>;
  colorTolerance?: number;
  mustBeVisible?: boolean;
  noOverflowX?: boolean;
  noOverflowY?: boolean;
  count?: number;
  minCount?: number;
  maxCount?: number;
};

export type DesignSpec = {
  version?: string;
  name?: string;
  rootSelector?: string;
  tolerancePx?: number;
  colorTolerance?: number;
  items: DesignSpecItem[];
};

export type ObservedElementSpecData = {
  found: boolean;
  matchCount: number;
  rect?: { x: number; y: number; width: number; height: number };
  relativeRect?: { x: number; y: number; width: number; height: number };
  computedStyles?: Record<string, string>;
  inlineStyles?: Record<string, string>;
  cascadeWinners?: Record<string, { source: string; selector?: string; important?: boolean; blockedByInline?: boolean; sourceUrl?: string }>;
  visible?: boolean;
  occludedRatio?: number;
  occludedBy?: string;
  overflowX?: { overflow: boolean; scrollWidth: number; clientWidth: number };
  overflowY?: { overflow: boolean; scrollHeight: number; clientHeight: number };
  hardWalls?: { kind: string; detail: string; property?: string; recommendation?: string }[];
};

export type SpecAssertionStatus = "PASS" | "FAIL" | "BLOCKED_BY_INLINE_STYLE" | "BLOCKED_BY_HARD_WALL" | "MISSING";

export type SpecAssertionEntry = {
  itemId: string;
  selector: string;
  property: string;
  expected: string;
  actual: string;
  status: SpecAssertionStatus;
  reason?: string;
  blocker?: string;
};

export type PreflightHardWall = {
  itemId: string;
  selector: string;
  kind: string;
  property?: string;
  detail: string;
  recommendation: string;
};

export type SpecEvaluationResult = {
  mode: "assert" | "preflight";
  summary: {
    total: number;
    passed: number;
    failed: number;
    blocked: number;
    missing: number;
    allPassed: boolean;
  };
  assertions: SpecAssertionEntry[];
  lines: string[];
  preflight?: {
    reachableCount: number;
    hardWallCount: number;
    hardWalls: PreflightHardWall[];
    warnings: string[];
  };
  markdown: string;
};

const NAMED_COLORS: Record<string, RgbaColor> = {
  transparent: { r: 0, g: 0, b: 0, a: 0 },
  black: { r: 0, g: 0, b: 0, a: 1 },
  white: { r: 255, g: 255, b: 255, a: 1 },
  red: { r: 255, g: 0, b: 0, a: 1 },
  green: { r: 0, g: 128, b: 0, a: 1 },
  blue: { r: 0, g: 0, b: 255, a: 1 },
  gray: { r: 128, g: 128, b: 128, a: 1 },
  grey: { r: 128, g: 128, b: 128, a: 1 },
};

const FONT_WEIGHT_MAP: Record<string, number> = {
  thin: 100,
  hairline: 100,
  extralight: 200,
  ultralight: 200,
  light: 300,
  normal: 400,
  regular: 400,
  medium: 500,
  semibold: 600,
  demibold: 600,
  bold: 700,
  extrabold: 800,
  ultrabold: 800,
  black: 900,
  heavy: 900,
};

export function toKebabCase(prop: string): string {
  const trimmed = prop.trim();
  if (trimmed.startsWith("--")) return trimmed;
  return trimmed.replace(/[A-Z]/g, (ch) => "-" + ch.toLowerCase());
}

export function parseCssColor(raw: unknown): RgbaColor | undefined {
  if (raw && typeof raw === "object") {
    const obj = raw as Obj;
    if (typeof obj.r === "number" && typeof obj.g === "number" && typeof obj.b === "number") {
      // Figma uses 0..1 floats; CSS objects may use 0..255.
      const scale = obj.r <= 1 && obj.g <= 1 && obj.b <= 1 ? 255 : 1;
      return {
        r: Math.round(Math.max(0, Math.min(255, obj.r * scale))),
        g: Math.round(Math.max(0, Math.min(255, obj.g * scale))),
        b: Math.round(Math.max(0, Math.min(255, obj.b * scale))),
        a: typeof obj.a === "number" ? Math.max(0, Math.min(1, obj.a)) : 1,
      };
    }
    return undefined;
  }
  const str = String(raw ?? "").trim().toLowerCase();
  if (!str) return undefined;
  if (NAMED_COLORS[str]) return { ...NAMED_COLORS[str] };
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(str);
  if (hex) {
    const h = hex[1];
    if (h.length === 3 || h.length === 4) {
      return {
        r: parseInt(h[0] + h[0], 16),
        g: parseInt(h[1] + h[1], 16),
        b: parseInt(h[2] + h[2], 16),
        a: h.length === 4 ? parseInt(h[3] + h[3], 16) / 255 : 1,
      };
    }
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
      a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
    };
  }
  const rgb = /^rgba?\(\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)\s*[,\s]\s*([0-9.]+)(?:\s*[,/]\s*([0-9.]+%?))?\s*\)$/.exec(str);
  if (rgb) {
    let a = 1;
    if (rgb[4] !== undefined) {
      a = rgb[4].endsWith("%") ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4]);
    }
    return {
      r: Math.round(Math.max(0, Math.min(255, parseFloat(rgb[1])))),
      g: Math.round(Math.max(0, Math.min(255, parseFloat(rgb[2])))),
      b: Math.round(Math.max(0, Math.min(255, parseFloat(rgb[3])))),
      a: Number.isFinite(a) ? Math.max(0, Math.min(1, a)) : 1,
    };
  }
  return undefined;
}

export function formatHexColor(c: RgbaColor): string {
  const hex2 = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  if (c.a >= 0.995) return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}`;
  return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${Math.round(c.a * 100) / 100})`;
}

export function parsePxNumber(raw: unknown): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  const str = String(raw ?? "").trim().toLowerCase();
  if (!str) return undefined;
  if (str === "0") return 0;
  const m = /^(-?\d+(?:\.\d+)?)px$/.exec(str);
  if (m) return parseFloat(m[1]);
  const num = /^-?\d+(?:\.\d+)?$/.exec(str);
  if (num) return parseFloat(num[0]);
  return undefined;
}

function parseFontWeight(raw: unknown): number | undefined {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  const s = String(raw ?? "").trim().toLowerCase();
  if (!s) return undefined;
  if (/^\d+$/.test(s)) return Number(s);
  return FONT_WEIGHT_MAP[s.replace(/[\s_-]+/g, "")];
}

const COLOR_PROPS = new Set([
  "color",
  "background-color",
  "border-color",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "outline-color",
  "fill",
  "stroke",
  "caret-color",
]);

const LENGTH_PROPS = new Set([
  "width",
  "height",
  "min-width",
  "max-width",
  "min-height",
  "max-height",
  "font-size",
  "line-height",
  "letter-spacing",
  "border-radius",
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-left-radius",
  "border-bottom-right-radius",
  "border-width",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "gap",
  "row-gap",
  "column-gap",
  "top",
  "right",
  "bottom",
  "left",
]);

function compareCssProperty(
  propKebab: string,
  expectedRaw: string | number,
  actualRaw: string | undefined,
  tolerancePx: number,
  colorTolerance: number,
): { pass: boolean; expectedText: string; actualText: string; diffDetail?: string } {
  const actualStr = String(actualRaw ?? "").trim();
  if (!actualStr) {
    return {
      pass: false,
      expectedText: String(expectedRaw),
      actualText: "(unset)",
      diffDetail: "属性缺失或无法读取",
    };
  }

  if (COLOR_PROPS.has(propKebab)) {
    const expC = parseCssColor(expectedRaw);
    const actC = parseCssColor(actualStr);
    if (expC && actC) {
      if (expC.a <= 0.01 && actC.a <= 0.01) {
        return { pass: true, expectedText: "transparent", actualText: "transparent" };
      }
      const maxChannelDelta = Math.max(
        Math.abs(expC.r - actC.r),
        Math.abs(expC.g - actC.g),
        Math.abs(expC.b - actC.b),
      );
      const alphaDelta = Math.abs(expC.a - actC.a);
      const pass = maxChannelDelta <= colorTolerance && alphaDelta <= 0.04;
      return {
        pass,
        expectedText: formatHexColor(expC),
        actualText: formatHexColor(actC),
        ...(!pass ? { diffDetail: `rgbDelta=${maxChannelDelta}, alphaDelta=${Math.round(alphaDelta * 100) / 100}` } : {}),
      };
    }
  }

  if (propKebab === "font-weight") {
    const expW = parseFontWeight(expectedRaw);
    const actW = parseFontWeight(actualStr);
    if (expW !== undefined && actW !== undefined) {
      return {
        pass: expW === actW,
        expectedText: String(expW),
        actualText: String(actW),
      };
    }
  }

  if (propKebab === "opacity") {
    const expO = Number(expectedRaw);
    const actO = Number(actualStr);
    if (Number.isFinite(expO) && Number.isFinite(actO)) {
      return {
        pass: Math.abs(expO - actO) <= 0.03,
        expectedText: String(expO),
        actualText: String(actO),
      };
    }
  }

  if (LENGTH_PROPS.has(propKebab)) {
    const expPx = parsePxNumber(expectedRaw);
    const actPx = parsePxNumber(actualStr);
    if (expPx !== undefined && actPx !== undefined) {
      const delta = Math.round((actPx - expPx) * 100) / 100;
      return {
        pass: Math.abs(delta) <= tolerancePx,
        expectedText: `${expPx}px ±${tolerancePx}`,
        actualText: `${Math.round(actPx * 100) / 100}px`,
        ...(Math.abs(delta) > tolerancePx ? { diffDetail: `delta=${delta > 0 ? "+" : ""}${delta}px` } : {}),
      };
    }
  }

  if (propKebab === "font-family") {
    const expFirst = String(expectedRaw).split(",")[0].replace(/["']/g, "").trim().toLowerCase();
    const actLower = actualStr.toLowerCase();
    const pass = Boolean(expFirst) && actLower.includes(expFirst);
    return { pass, expectedText: String(expectedRaw), actualText: actualStr };
  }

  const normExp = String(expectedRaw).replace(/\s+/g, " ").trim().toLowerCase();
  const normAct = actualStr.replace(/\s+/g, " ").trim().toLowerCase();
  return {
    pass: normExp === normAct,
    expectedText: String(expectedRaw),
    actualText: actualStr,
  };
}

/**
 * Parse a Figma MCP / REST API node tree into an executable DesignSpec JSON,
 * also surfacing Figma geometry traps (hidden layers, opacity=0, clipped children).
 */
export function parseFigmaToDesignSpec(
  figmaInput: Obj,
  options: {
    selectorMap?: Record<string, string>;
    rootSelector?: string;
    tolerancePx?: number;
    maxItems?: number;
  } = {},
): { spec: DesignSpec; warnings: string[] } {
  assert(figmaInput && typeof figmaInput === "object", "figmaNodes 必须是对象");
  const warnings: string[] = [];
  const selectorMap = options.selectorMap || {};
  const maxItems = Math.max(1, Math.min(80, options.maxItems ?? 40));

  // Unwrap common Figma REST/MCP envelopes: { document }, { nodes: { id: { document } } }, or direct node.
  let rootNode: Obj = figmaInput;
  if (figmaInput.document && typeof figmaInput.document === "object") {
    rootNode = figmaInput.document;
  } else if (figmaInput.nodes && typeof figmaInput.nodes === "object") {
    const first = Object.values(figmaInput.nodes)[0] as Obj | undefined;
    if (first?.document && typeof first.document === "object") rootNode = first.document;
    else if (first && typeof first === "object") rootNode = first;
  }

  const rootBox = rootNode.absoluteBoundingBox as Obj | undefined;
  const originX = typeof rootBox?.x === "number" ? rootBox.x : 0;
  const originY = typeof rootBox?.y === "number" ? rootBox.y : 0;
  const items: DesignSpecItem[] = [];
  const usedIds = new Set<string>();

  const solidFillHex = (fills: unknown): string | undefined => {
    if (!Array.isArray(fills)) return undefined;
    const active = fills.find((f: any) => f && f.visible !== false && f.type === "SOLID" && f.color);
    if (!active) return undefined;
    const c = parseCssColor({
      r: active.color.r,
      g: active.color.g,
      b: active.color.b,
      a: (typeof active.opacity === "number" ? active.opacity : 1) * (typeof active.color.a === "number" ? active.color.a : 1),
    });
    return c ? formatHexColor(c) : undefined;
  };

  const walk = (node: Obj, depth: number) => {
    if (!node || typeof node !== "object" || items.length >= maxItems || depth > 12) return;
    const nodeName = String(node.name || node.id || `node_${items.length + 1}`).trim();
    const nodeId = String(node.id || nodeName);
    if (node.visible === false) {
      warnings.push(`Figma 隐藏图层已跳过：${nodeName} (${nodeId}) — 请勿把隐藏层误当作可见设计要求`);
      return;
    }
    if (typeof node.opacity === "number" && node.opacity <= 0.01) {
      warnings.push(`Figma 透明图层 (opacity=0) 已跳过：${nodeName} (${nodeId})`);
      return;
    }

    const mappedSelector =
      selectorMap[nodeId] ||
      selectorMap[nodeName] ||
      (depth === 0 ? options.rootSelector : undefined);

    const bbox = node.absoluteBoundingBox as Obj | undefined;
    if (bbox && typeof bbox.width === "number" && typeof bbox.height === "number") {
      if (bbox.width <= 0 || bbox.height <= 0) {
        warnings.push(`Figma 节点尺寸异常 (<=0)：${nodeName} (${bbox.width}x${bbox.height})`);
      } else if (rootBox && typeof rootBox.width === "number" && typeof rootBox.height === "number" && depth > 0) {
        if (bbox.x + bbox.width < originX - 2 || bbox.y + bbox.height < originY - 2) {
          warnings.push(`Figma 子节点坐标落在根容器之外：${nodeName} @(x=${Math.round(bbox.x - originX)}, y=${Math.round(bbox.y - originY)})`);
        }
      }
    }

    if (mappedSelector) {
      const styles: Record<string, string | number> = {};
      if (node.type === "TEXT") {
        const fillColor = solidFillHex(node.fills);
        if (fillColor) styles.color = fillColor;
        const st = node.style as Obj | undefined;
        if (st) {
          if (typeof st.fontSize === "number") styles["font-size"] = `${Math.round(st.fontSize * 100) / 100}px`;
          if (typeof st.fontWeight === "number") styles["font-weight"] = st.fontWeight;
          if (typeof st.lineHeightPx === "number") styles["line-height"] = `${Math.round(st.lineHeightPx * 100) / 100}px`;
          if (typeof st.letterSpacing === "number" && Math.abs(st.letterSpacing) > 0.01) {
            styles["letter-spacing"] = `${Math.round(st.letterSpacing * 100) / 100}px`;
          }
          if (typeof st.fontFamily === "string" && st.fontFamily) styles["font-family"] = st.fontFamily;
        }
      } else {
        const bg = solidFillHex(node.fills);
        if (bg) styles["background-color"] = bg;
        const border = solidFillHex(node.strokes);
        if (border) styles["border-color"] = border;
        if (typeof node.strokeWeight === "number" && node.strokeWeight > 0) {
          styles["border-width"] = `${node.strokeWeight}px`;
        }
        if (typeof node.cornerRadius === "number" && node.cornerRadius >= 0) {
          styles["border-radius"] = `${node.cornerRadius}px`;
        }
        for (const [fk, ck] of [
          ["paddingTop", "padding-top"],
          ["paddingRight", "padding-right"],
          ["paddingBottom", "padding-bottom"],
          ["paddingLeft", "padding-left"],
          ["itemSpacing", "gap"],
        ] as const) {
          if (typeof node[fk] === "number" && node[fk] >= 0) {
            styles[ck] = `${node[fk]}px`;
          }
        }
      }

      let itemId = nodeName.replace(/[^A-Za-z0-9_.-]+/g, "_").replace(/^_+|_+$/g, "") || `item_${items.length + 1}`;
      if (usedIds.has(itemId)) itemId = `${itemId}_${items.length + 1}`;
      usedIds.add(itemId);

      const box: DesignSpecBox | undefined =
        bbox && typeof bbox.width === "number" && typeof bbox.height === "number"
          ? {
              ...(depth > 0 ? { x: Math.round((bbox.x - originX) * 10) / 10, y: Math.round((bbox.y - originY) * 10) / 10 } : {}),
              width: Math.round(bbox.width * 10) / 10,
              height: Math.round(bbox.height * 10) / 10,
            }
          : undefined;

      items.push({
        id: itemId,
        selector: mappedSelector,
        label: nodeName,
        ...(box ? { box } : {}),
        ...(Object.keys(styles).length ? { styles } : {}),
        mustBeVisible: true,
      });
    }

    if (Array.isArray(node.children)) {
      for (const child of node.children) walk(child, depth + 1);
    }
  };

  walk(rootNode, 0);

  if (!items.length) {
    warnings.push("未通过 selectorMap 匹配到任何 Figma 节点；请传 selectorMap 将 Figma 节点名/ID 映射到页面 CSS 选择器，或直接传入结构化 spec.items。");
  }

  return {
    spec: {
      version: "1.0",
      name: String(rootNode.name || figmaInput.name || "Figma Design Spec"),
      ...(options.rootSelector ? { rootSelector: options.rootSelector } : {}),
      tolerancePx: options.tolerancePx ?? 1,
      items,
    },
    warnings,
  };
}

/**
 * Evaluate a DesignSpec against observed live DOM measurements & cascade attribution.
 * Supports both `"assert"` (verification) and `"preflight"` (hard-wall detection before writing CSS).
 */
export function evaluateDesignSpec(
  spec: DesignSpec,
  observedByItemId: ReadonlyMap<string, ObservedElementSpecData>,
  options: { mode?: "assert" | "preflight"; figmaWarnings?: string[] } = {},
): SpecEvaluationResult {
  const mode = options.mode || "assert";
  const defaultTolPx = Number.isFinite(spec.tolerancePx) ? Math.max(0, Number(spec.tolerancePx)) : 1;
  const defaultColorTol = Number.isFinite(spec.colorTolerance) ? Math.max(0, Number(spec.colorTolerance)) : 3;

  const assertions: SpecAssertionEntry[] = [];
  const hardWalls: PreflightHardWall[] = [];
  const seenWallKeys = new Set<string>();
  let reachableCount = 0;

  const pushWall = (w: PreflightHardWall) => {
    const key = `${w.itemId}:${w.kind}:${w.property || ""}:${w.detail}`;
    if (seenWallKeys.has(key)) return;
    seenWallKeys.add(key);
    hardWalls.push(w);
  };

  for (const item of spec.items) {
    const obs = observedByItemId.get(item.id);
    const tolPx = Number.isFinite(item.box?.tolerancePx) ? Math.max(0, Number(item.box!.tolerancePx)) : defaultTolPx;
    const colorTol = Number.isFinite(item.colorTolerance) ? Math.max(0, Number(item.colorTolerance)) : defaultColorTol;

    if (!obs || !obs.found) {
      assertions.push({
        itemId: item.id,
        selector: item.selector,
        property: "exists",
        expected: "matched element",
        actual: "not found (0 matches)",
        status: "MISSING",
        reason: `页面中未找到选择器 ${item.selector}`,
      });
      continue;
    }

    let itemHasWall = false;
    for (const hw of obs.hardWalls || []) {
      itemHasWall = true;
      pushWall({
        itemId: item.id,
        selector: item.selector,
        kind: hw.kind,
        property: hw.property,
        detail: hw.detail,
        recommendation: hw.recommendation || "建议评估是否需要调整原组件（暴露 CSS 变量/props）或与需求方确认接受当前偏差",
      });
    }

    // Count assertions (e.g., 7 rows visible vs 8 rows)
    if (typeof item.count === "number") {
      const pass = obs.matchCount === item.count;
      assertions.push({
        itemId: item.id,
        selector: item.selector,
        property: "count",
        expected: String(item.count),
        actual: String(obs.matchCount),
        status: pass ? "PASS" : "FAIL",
      });
    }
    if (typeof item.minCount === "number") {
      const pass = obs.matchCount >= item.minCount;
      assertions.push({
        itemId: item.id,
        selector: item.selector,
        property: "minCount",
        expected: `>=${item.minCount}`,
        actual: String(obs.matchCount),
        status: pass ? "PASS" : "FAIL",
      });
    }
    if (typeof item.maxCount === "number") {
      const pass = obs.matchCount <= item.maxCount;
      assertions.push({
        itemId: item.id,
        selector: item.selector,
        property: "maxCount",
        expected: `<=${item.maxCount}`,
        actual: String(obs.matchCount),
        status: pass ? "PASS" : "FAIL",
      });
    }

    // Geometry assertions (x, y, width, height)
    if (item.box) {
      const rect = obs.relativeRect || obs.rect;
      for (const dim of ["x", "y", "width", "height"] as const) {
        const expVal = item.box[dim];
        if (typeof expVal !== "number") continue;
        const actVal = rect?.[dim];
        if (typeof actVal !== "number") {
          assertions.push({
            itemId: item.id,
            selector: item.selector,
            property: dim,
            expected: `${expVal}px ±${tolPx}`,
            actual: "unavailable",
            status: "FAIL",
          });
          continue;
        }
        const delta = Math.round((actVal - expVal) * 10) / 10;
        const pass = Math.abs(delta) <= tolPx;
        const inlineProp = dim === "width" || dim === "height" ? obs.inlineStyles?.[dim] : (dim === "y" ? obs.inlineStyles?.top || obs.inlineStyles?.transform : obs.inlineStyles?.left);
        const blockedByInline = !pass && Boolean(inlineProp);
        if (blockedByInline) {
          itemHasWall = true;
          pushWall({
            itemId: item.id,
            selector: item.selector,
            kind: "INLINE_STYLE_BLOCKED",
            property: dim,
            detail: `元素带内联样式 ${dim}=${inlineProp}（当前 ${Math.round(actVal * 10) / 10}px vs 目标 ${expVal}px）`,
            recommendation: "该尺寸由 JS 内联样式写死（常见于虚拟列表 itemHeight 或表格列宽）；外层 CSS 强行覆盖易引发错位，建议改组件 props/CSS 变量或提前确认偏差",
          });
        }
        assertions.push({
          itemId: item.id,
          selector: item.selector,
          property: dim,
          expected: `${expVal}px ±${tolPx}`,
          actual: `${Math.round(actVal * 10) / 10}px`,
          status: pass ? "PASS" : blockedByInline ? "BLOCKED_BY_INLINE_STYLE" : "FAIL",
          ...(blockedByInline ? { blocker: `inline style (${dim}: ${inlineProp})` } : {}),
          ...(!pass ? { reason: `delta=${delta > 0 ? "+" : ""}${delta}px` } : {}),
        });
      }
    }

    // Computed CSS property assertions
    for (const [rawProp, expVal] of Object.entries(item.styles || {})) {
      const prop = toKebabCase(rawProp);
      const cmp = compareCssProperty(prop, expVal, obs.computedStyles?.[prop], tolPx, colorTol);
      const winner = obs.cascadeWinners?.[prop];
      const inlineVal = obs.inlineStyles?.[prop];
      const blockedByInline = !cmp.pass && Boolean(inlineVal || winner?.blockedByInline);
      const svgWall = !cmp.pass && (prop === "color" || prop === "fill" || prop === "stroke") && (obs.hardWalls || []).some((w) => w.kind === "INLINE_SVG_COLOR");

      if (blockedByInline) {
        itemHasWall = true;
        pushWall({
          itemId: item.id,
          selector: item.selector,
          kind: "INLINE_STYLE_BLOCKED",
          property: prop,
          detail: `属性 ${prop} 被内联样式写死（inline=${inlineVal || "yes"}，实测 ${cmp.actualText} vs 目标 ${cmp.expectedText}）`,
          recommendation: "内联样式优先级高于普通外层选择器；请核查是否为组件内联写死，优先暴露 CSS 变量或确认是否允许 !important",
        });
      } else if (svgWall) {
        itemHasWall = true;
      }

      const status: SpecAssertionStatus = cmp.pass
        ? "PASS"
        : blockedByInline
          ? "BLOCKED_BY_INLINE_STYLE"
          : svgWall
            ? "BLOCKED_BY_HARD_WALL"
            : "FAIL";
      const blocker = blockedByInline
        ? `inline style (${prop}: ${inlineVal || cmp.actualText})`
        : svgWall
          ? "inline SVG hardcoded fill/stroke"
          : !cmp.pass && winner?.selector
            ? `overridden by ${winner.selector}${winner.important ? " !important" : ""}${winner.sourceUrl ? ` (${winner.sourceUrl})` : ""}`
            : undefined;
      assertions.push({
        itemId: item.id,
        selector: item.selector,
        property: prop,
        expected: cmp.expectedText,
        actual: cmp.actualText,
        status,
        ...(cmp.diffDetail ? { reason: cmp.diffDetail } : {}),
        ...(blocker ? { blocker } : {}),
      });
    }

    // Visibility & occlusion check
    if (item.mustBeVisible) {
      const occluded = typeof obs.occludedRatio === "number" && obs.occludedRatio >= 0.15;
      const pass = obs.visible !== false && !occluded;
      assertions.push({
        itemId: item.id,
        selector: item.selector,
        property: "visible",
        expected: "visible & unobstructed",
        actual: obs.visible === false
          ? "hidden / zero-size"
          : occluded
            ? `occluded ${Math.round((obs.occludedRatio || 0) * 100)}% by ${obs.occludedBy || "other element"}`
            : "visible",
        status: pass ? "PASS" : "FAIL",
      });
    }

    // Overflow checks
    if (item.noOverflowX && obs.overflowX) {
      const pass = !obs.overflowX.overflow;
      assertions.push({
        itemId: item.id,
        selector: item.selector,
        property: "overflowX",
        expected: `scrollWidth <= clientWidth (${obs.overflowX.clientWidth}px)`,
        actual: `scrollWidth ${obs.overflowX.scrollWidth}px vs clientWidth ${obs.overflowX.clientWidth}px`,
        status: pass ? "PASS" : "FAIL",
      });
    }
    if (item.noOverflowY && obs.overflowY) {
      const pass = !obs.overflowY.overflow;
      assertions.push({
        itemId: item.id,
        selector: item.selector,
        property: "overflowY",
        expected: `scrollHeight <= clientHeight (${obs.overflowY.clientHeight}px)`,
        actual: `scrollHeight ${obs.overflowY.scrollHeight}px vs clientHeight ${obs.overflowY.clientHeight}px`,
        status: pass ? "PASS" : "FAIL",
      });
    }

    if (!itemHasWall) reachableCount++;
  }

  let passed = 0, failed = 0, blocked = 0, missing = 0;
  for (const a of assertions) {
    if (a.status === "PASS") passed++;
    else if (a.status === "BLOCKED_BY_INLINE_STYLE" || a.status === "BLOCKED_BY_HARD_WALL") blocked++;
    else if (a.status === "MISSING") missing++;
    else failed++;
  }

  const lines = assertions.map((a) => {
    const tail = [a.reason, a.blocker ? `<- ${a.blocker}` : ""].filter(Boolean).join(" ");
    return `[${a.status}] ${a.itemId}.${a.property}: ${a.actual} (expected ${a.expected})${tail ? " " + tail : ""}`;
  });

  const mdRows = assertions.map(
    (a) => `| \`${a.itemId}\` | \`${a.property}\` | ${a.expected} | ${a.actual} | **${a.status}** | ${a.blocker || a.reason || "-"} |`,
  );
  const mdSections: string[] = [
    `### Design Spec ${mode === "preflight" ? "Pre-flight 预检" : "自动断言"}结果（${passed}/${assertions.length} 通过，${failed} 项失败，${blocked} 项硬墙受阻${missing ? `，${missing} 项未命中` : ""}）`,
    "",
    "| 元素 | 属性 | 设计目标 | 页面实测 | 状态 | 归因/说明 |",
    "|---|---|---|---|---|---|",
    ...mdRows,
  ];
  if (hardWalls.length) {
    mdSections.push(
      "",
      "### 检测到的架构硬墙（建议前置确认）",
      ...hardWalls.map((w, i) => `${i + 1}. **${w.itemId}** (\`${w.selector}\`) [${w.kind}${w.property ? `/${w.property}` : ""}]: ${w.detail} → ${w.recommendation}`),
    );
  }
  if (options.figmaWarnings?.length) {
    mdSections.push("", "### Figma 节点警告", ...options.figmaWarnings.map((w) => `- ${w}`));
  }

  return {
    mode,
    summary: {
      total: assertions.length,
      passed,
      failed,
      blocked,
      missing,
      allPassed: assertions.length > 0 && failed === 0 && blocked === 0 && missing === 0,
    },
    assertions,
    lines,
    ...(mode === "preflight"
      ? {
          preflight: {
            reachableCount,
            hardWallCount: hardWalls.length,
            hardWalls,
            warnings: options.figmaWarnings || [],
          },
        }
      : {}),
    markdown: mdSections.join("\n"),
  };
}
