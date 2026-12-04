const INDENT = "  ";
const MAX_PARSE_DEPTH = 3;
const MAX_FORMAT_DEPTH = 24;
const MAX_CACHE_ENTRIES = 256;
const MAX_CACHE_LENGTH = 100_000;

const cache = new Map();
const objectCache = new WeakMap();

function normalizeLineEndings(text) {
  return text.replace(/\r\n?/g, "\n");
}

function tryParseJsonContainer(text) {
  const trimmed = text.trim();
  if (trimmed.length < 2) return { ok: false, value: null };
  const first = trimmed[0];
  const last = trimmed[trimmed.length - 1];
  if (!((first === "{" && last === "}") || (first === "[" && last === "]"))) {
    return { ok: false, value: null };
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (parsed !== null && typeof parsed === "object") return { ok: true, value: parsed };
  } catch {
    // Not valid JSON; treat as plain text.
  }
  return { ok: false, value: null };
}

function formatSingleLineString(str) {
  let out = '"';
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const code = str.charCodeAt(i);
    if (ch === "\\") out += "\\\\";
    else if (ch === '"') out += '\\"';
    else if (ch === "\t") out += "\t";
    else if (ch === "\b") out += "\\b";
    else if (ch === "\f") out += "\\f";
    else if (code < 0x20) out += `\\u${code.toString(16).padStart(4, "0")}`;
    else out += ch;
  }
  return out + '"';
}

function formatMultilineString(str, depth) {
  const normalized = normalizeLineEndings(str);
  const body = normalized.endsWith("\n") ? normalized.slice(0, -1) : normalized;
  const indent = INDENT.repeat(depth);
  const lineIndent = INDENT.repeat(depth + 1);
  const lines = body.split("\n").map((line) => (line.length ? lineIndent + line : ""));
  return `"""\n${lines.join("\n")}\n${indent}"""`;
}

function formatJsonValue(value, depth, parseDepth, seen) {
  if (value === null) return "null";
  const type = typeof value;
  if (type === "boolean" || type === "number") return JSON.stringify(value) ?? "null";
  if (type === "string") {
    if (parseDepth < MAX_PARSE_DEPTH) {
      const nested = tryParseJsonContainer(value);
      if (nested.ok) return formatJsonValue(nested.value, depth, parseDepth + 1, seen);
    }
    if (value.includes("\n") || value.includes("\r")) {
      return formatMultilineString(value, depth);
    }
    return formatSingleLineString(value);
  }
  if (type !== "object") return "null";
  if (depth >= MAX_FORMAT_DEPTH || seen.has(value)) return JSON.stringify(String(value));

  seen.add(value);
  try {
    const indent = INDENT.repeat(depth);
    const childIndent = INDENT.repeat(depth + 1);

    if (Array.isArray(value)) {
      if (!value.length) return "[]";
      const items = value.map((item) => {
        const formatted = item === undefined || typeof item === "function" || typeof item === "symbol"
          ? "null"
          : formatJsonValue(item, depth + 1, parseDepth, seen);
        return childIndent + formatted;
      });
      return `[\n${items.join(",\n")}\n${indent}]`;
    }

    const entries = Object.entries(value).filter(
      ([, v]) => v !== undefined && typeof v !== "function" && typeof v !== "symbol",
    );
    if (!entries.length) return "{}";
    const lines = entries.map(
      ([k, v]) => `${childIndent}${JSON.stringify(k)}: ${formatJsonValue(v, depth + 1, parseDepth, seen)}`,
    );
    return `{\n${lines.join(",\n")}\n${indent}}`;
  } finally {
    seen.delete(value);
  }
}

function remember(key, value) {
  if (key.length > MAX_CACHE_LENGTH) return value;
  if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
  return value;
}

function formatObjectCached(value) {
  if (value !== null && typeof value === "object") {
    const hit = objectCache.get(value);
    if (hit !== undefined) return hit;
    const formatted = formatJsonValue(value, 0, 0, new Set());
    if (formatted.length <= MAX_CACHE_LENGTH) objectCache.set(value, formatted);
    return formatted;
  }
  return formatJsonValue(value, 0, 0, new Set());
}

/** Format an arbitrary JS value (such as tool call arguments) as readable JSON with real newlines and tabs. */
export function formatToolValue(value) {
  if (value === undefined) return "";
  if (typeof value === "string") return formatToolText(value);
  return formatObjectCached(value);
}

/** Format a tool result string: pretty-print JSON payloads and render escaped newlines/tabs/carriage returns cleanly. */
export function formatToolText(raw) {
  if (raw == null || raw === "") return "";
  if (typeof raw !== "string") return formatObjectCached(raw);
  if (cache.has(raw)) {
    const hit = cache.get(raw);
    cache.delete(raw);
    cache.set(raw, hit);
    return hit;
  }

  const normalized = normalizeLineEndings(raw);
  const trimmed = normalized.trim();

  // Direct JSON object or array
  const direct = tryParseJsonContainer(trimmed);
  if (direct.ok) {
    return remember(raw, formatJsonValue(direct.value, 0, 0, new Set()));
  }

  // JSON-encoded string literal at top level (e.g. "\"line1\\nline2\"")
  if (trimmed.length >= 2 && trimmed[0] === '"' && trimmed[trimmed.length - 1] === '"') {
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed === "string") {
        const inner = tryParseJsonContainer(parsed);
        if (inner.ok) return remember(raw, formatJsonValue(inner.value, 0, 1, new Set()));
        return remember(raw, normalizeLineEndings(parsed));
      }
    } catch {
      // Fall through to plain text.
    }
  }

  // Prefixed/suffixed JSON payloads produced by history receipts (e.g. "[m12] {...}" or "{...}\n[notice]")
  const splitSuffix = (text) => {
    const match = /^([\s\S]+?)\n(\[[^\n]+\])$/.exec(text);
    if (!match) return null;
    const candidate = tryParseJsonContainer(match[1]);
    return candidate.ok ? { value: candidate.value, suffix: match[2] } : null;
  };

  const directSuffix = splitSuffix(trimmed);
  if (directSuffix) {
    return remember(raw, `${formatJsonValue(directSuffix.value, 0, 0, new Set())}\n${directSuffix.suffix}`);
  }

  const prefixMatch = /^(\[[^\n]+\])\s+([\s\S]+)$/.exec(trimmed);
  if (prefixMatch && !tryParseJsonContainer(prefixMatch[1]).ok) {
    const prefix = prefixMatch[1];
    const rest = prefixMatch[2].trim();
    const withSuffix = splitSuffix(rest);
    if (withSuffix) {
      return remember(raw, `${prefix}\n${formatJsonValue(withSuffix.value, 0, 0, new Set())}\n${withSuffix.suffix}`);
    }
    const candidate = tryParseJsonContainer(rest);
    if (candidate.ok) {
      return remember(raw, `${prefix}\n${formatJsonValue(candidate.value, 0, 0, new Set())}`);
    }
  }

  return remember(raw, normalized);
}
