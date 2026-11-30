/**
 * Nova-parity atomic file editing engine:
 * - Preserves UTF-8 BOM and CRLF/LF line endings transparently
 * - Exact matching with automatic fuzzy fallback (NFKC, trailing whitespace, smart quotes/dashes, Unicode spaces)
 *   while copying every untouched line verbatim from the original file
 * - Self-healing error messages (bigram Dice closest-line excerpt, duplicate line numbers, overlapping edit indices)
 * - Per-file in-process mutex serialization
 * - Returns unified display diff with 4 lines of context so callers do not need to re-read after editing
 */
import * as filesystem from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { assert, id, type Obj } from "./util";

export type EditInput = {
  oldText: string;
  newText: string;
};

type Replacement = {
  editIndex: number;
  matchIndex: number;
  matchLength: number;
  newText: string;
};

const fileQueues = new Map<string, Promise<void>>();

async function withFileLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = fileQueues.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((r) => {
    release = r;
  });
  const chained = prev.then(() => current, () => current);
  fileQueues.set(key, chained);
  await prev.catch(() => {});
  try {
    return await fn();
  } finally {
    release();
    if (fileQueues.get(key) === chained) fileQueues.delete(key);
  }
}

export function normalizeToLf(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

export function detectLineEnding(text: string): "\r\n" | "\n" {
  const crlf = text.indexOf("\r\n");
  const lf = text.indexOf("\n");
  return crlf >= 0 && (lf < 0 || crlf <= lf) ? "\r\n" : "\n";
}

export function restoreLineEndings(text: string, ending: "\r\n" | "\n"): string {
  return ending === "\r\n" ? text.replace(/\n/g, "\r\n") : text;
}

/** Match Nova/PI fuzzy normalization: NFKC, trim line endings, typographic quotes/dashes and Unicode spaces. */
export function normalizeForFuzzyMatch(text: string): string {
  return text
    .normalize("NFKC")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/[\u2018\u2019\u201a\u201b]/g, "'")
    .replace(/[\u201c\u201d\u201e\u201f]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u00a0\u2002-\u200a\u202f\u205f\u3000]/g, " ");
}

function lineSimilarity(a: string, b: string): number {
  if (a === b) return 1.0;
  const charsA = [...a];
  const charsB = [...b];
  if (charsA.length < 2 || charsB.length < 2) return 0;
  const bigramsA: string[] = [];
  for (let i = 0; i < charsA.length - 1; i++) bigramsA.push(charsA[i] + charsA[i + 1]);
  const countsB = new Map<string, number>();
  for (let i = 0; i < charsB.length - 1; i++) {
    const bg = charsB[i] + charsB[i + 1];
    countsB.set(bg, (countsB.get(bg) || 0) + 1);
  }
  let overlap = 0;
  for (const bg of bigramsA) {
    const count = countsB.get(bg) || 0;
    if (count > 0) {
      overlap++;
      countsB.set(bg, count - 1);
    }
  }
  return (2 * overlap) / (bigramsA.length + (charsB.length - 1));
}

function bestMatchLine(content: string, oldText: string): number | undefined {
  let anchor = "";
  for (const raw of oldText.split("\n")) {
    const trimmed = raw.trim();
    if ([...trimmed].length > [...anchor].length) anchor = trimmed;
  }
  if (!anchor) return undefined;
  const lines = content.split("\n");
  let bestIdx = -1;
  let bestScore = 0;
  for (let i = 0; i < lines.length; i++) {
    const score = lineSimilarity(anchor, lines[i].trim());
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestScore >= 0.4 ? bestIdx : undefined;
}

function notFoundError(content: string, oldText: string, path: string, editIndex: number, total: number): string {
  const head =
    total === 1
      ? `Could not find the exact text in ${path}.`
      : `Could not find edits[${editIndex}] in ${path}.`;
  const center = bestMatchLine(content, oldText);
  if (center === undefined) {
    return `${head} The old text must match exactly including all whitespace and newlines; no file changed.`;
  }
  const lines = content.split("\n");
  const start = Math.max(0, center - 2);
  const end = Math.min(lines.length, center + 3);
  const excerpt = lines
    .slice(start, end)
    .map((line, offset) => {
      const num = start + offset + 1;
      const marker = start + offset === center ? ">" : " ";
      const clipped = [...line].slice(0, 160).join("");
      return `\n${marker} ${num} | ${clipped}`;
    })
    .join("");
  return `${head} Closest existing match is line ${center + 1} (marked >):${excerpt}\nUse the real content above to fix oldText and retry once; do not re-read the whole file.`;
}

function duplicateError(path: string, editIndex: number, total: number, lines: number[]): string {
  const list = lines.join(", ");
  if (total === 1) {
    return `Found ${lines.length} occurrences of the text in ${path} (starting at lines: ${list}). The text must be unique; no file changed. Please provide more context to make it unique.`;
  }
  return `Found ${lines.length} occurrences of edits[${editIndex}] in ${path} (starting at lines: ${list}). Each oldText must be unique; no file changed. Please provide more context to make it unique.`;
}

function splitLinesWithEndings(content: string): string[] {
  const lines: string[] = [];
  let start = 0;
  for (let i = 0; i < content.length; i++) {
    if (content.charCodeAt(i) === 10) {
      lines.push(content.slice(start, i + 1));
      start = i + 1;
    }
  }
  if (start < content.length) lines.push(content.slice(start));
  return lines;
}

function lineSpans(content: string): Array<[number, number]> {
  let offset = 0;
  return splitLinesWithEndings(content).map((line) => {
    const span: [number, number] = [offset, offset + line.length];
    offset = span[1];
    return span;
  });
}

function findAllOccurrences(haystack: string, needle: string): number[] {
  if (!needle) return [];
  const positions: number[] = [];
  let from = 0;
  while (from <= haystack.length - needle.length) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) break;
    positions.push(at);
    // Advance by 1 so overlapping duplicates (e.g. "aaa" in "aaaa") are caught.
    from = at + 1;
  }
  return positions;
}

function applyReplacements(content: string, replacements: Replacement[], offset = 0): string {
  let result = content;
  for (let i = replacements.length - 1; i >= 0; i--) {
    const r = replacements[i];
    const start = r.matchIndex - offset;
    result = result.slice(0, start) + r.newText + result.slice(start + r.matchLength);
  }
  return result;
}

function replacementLineRange(spans: Array<[number, number]>, r: Replacement): [number, number] {
  const start = r.matchIndex;
  const end = start + r.matchLength;
  const startLine = spans.findIndex(([lo, hi]) => start >= lo && start < hi);
  assert(startLine >= 0, "Replacement range is outside the base content.");
  let endLine = startLine;
  while (endLine < spans.length && spans[endLine][1] < end) endLine++;
  assert(endLine < spans.length, "Replacement range is outside the base content.");
  return [startLine, endLine + 1];
}

function applyReplacementsPreservingUnchangedLines(
  original: string,
  base: string,
  replacements: Replacement[],
): string {
  const originalLines = splitLinesWithEndings(original);
  const spans = lineSpans(base);
  assert(
    originalLines.length === spans.length,
    "Cannot preserve unchanged lines because the base content has a different line count.",
  );
  const groups: Array<{ startLine: number; endLine: number; items: Replacement[] }> = [];
  for (const r of replacements) {
    const [startLine, endLine] = replacementLineRange(spans, r);
    const last = groups.at(-1);
    if (last && startLine < last.endLine) {
      last.endLine = Math.max(last.endLine, endLine);
      last.items.push(r);
    } else {
      groups.push({ startLine, endLine, items: [r] });
    }
  }
  let origIdx = 0;
  let result = "";
  for (const group of groups) {
    result += originalLines.slice(origIdx, group.startLine).join("");
    const startOffset = spans[group.startLine][0];
    const endOffset = spans[group.endLine - 1][1];
    result += applyReplacements(base.slice(startOffset, endOffset), group.items, startOffset);
    origIdx = group.endLine;
  }
  result += originalLines.slice(origIdx).join("");
  return result;
}

/** Generate a compact unified-style numbered diff with 4 lines of surrounding context. */
export function generateDisplayDiff(
  oldText: string,
  newText: string,
  contextLines = 4,
): { diff: string; firstChangedLine: number } {
  const oldLines = oldText.split("\n");
  const newLines = newText.split("\n");
  const maxLine = Math.max(oldLines.length, newLines.length, 1);
  const width = String(maxLine).length;

  // Bounded Myers/LCS diff for moderate files; trim common prefix/suffix first so large files diff fast.
  let prefix = 0;
  const minLen = Math.min(oldLines.length, newLines.length);
  while (prefix < minLen && oldLines[prefix] === newLines[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix++;
  }

  type Op = { tag: "=" | "-" | "+"; oldLine?: number; newLine?: number; text: string };
  const ops: Op[] = [];
  for (let i = 0; i < prefix; i++) ops.push({ tag: "=", oldLine: i + 1, newLine: i + 1, text: oldLines[i] });

  const midOld = oldLines.slice(prefix, oldLines.length - suffix);
  const midNew = newLines.slice(prefix, newLines.length - suffix);

  if (midOld.length * midNew.length <= 250_000) {
    // Classic DP LCS on the changed middle slice only (tiny even for 10k-line files with local edits).
    const m = midOld.length;
    const n = midNew.length;
    const dp = new Int32Array((m + 1) * (n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        dp[i * (n + 1) + j] =
          midOld[i] === midNew[j]
            ? dp[(i + 1) * (n + 1) + (j + 1)] + 1
            : Math.max(dp[(i + 1) * (n + 1) + j], dp[i * (n + 1) + (j + 1)]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (midOld[i] === midNew[j]) {
        ops.push({ tag: "=", oldLine: prefix + i + 1, newLine: prefix + j + 1, text: midOld[i] });
        i++;
        j++;
      } else if (dp[(i + 1) * (n + 1) + j] >= dp[i * (n + 1) + (j + 1)]) {
        ops.push({ tag: "-", oldLine: prefix + i + 1, text: midOld[i] });
        i++;
      } else {
        ops.push({ tag: "+", newLine: prefix + j + 1, text: midNew[j] });
        j++;
      }
    }
    while (i < m) {
      ops.push({ tag: "-", oldLine: prefix + i + 1, text: midOld[i] });
      i++;
    }
    while (j < n) {
      ops.push({ tag: "+", newLine: prefix + j + 1, text: midNew[j] });
      j++;
    }
  } else {
    for (let i = 0; i < midOld.length; i++) ops.push({ tag: "-", oldLine: prefix + i + 1, text: midOld[i] });
    for (let j = 0; j < midNew.length; j++) ops.push({ tag: "+", newLine: prefix + j + 1, text: midNew[j] });
  }

  for (let i = 0; i < suffix; i++) {
    const oldIdx = oldLines.length - suffix + i;
    const newIdx = newLines.length - suffix + i;
    ops.push({ tag: "=", oldLine: oldIdx + 1, newLine: newIdx + 1, text: oldLines[oldIdx] });
  }

  const changedIdx: number[] = [];
  let firstChangedLine = 1;
  let foundFirst = false;
  for (let i = 0; i < ops.length; i++) {
    if (ops[i].tag !== "=") {
      changedIdx.push(i);
      if (!foundFirst) {
        firstChangedLine = ops[i].newLine ?? ops[i].oldLine ?? 1;
        foundFirst = true;
      }
    }
  }

  const out: string[] = [];
  let skipped = false;
  let ptr = 0;
  for (let i = 0; i < ops.length; i++) {
    while (ptr < changedIdx.length && changedIdx[ptr] < i - contextLines) ptr++;
    const visible =
      ops[i].tag !== "=" ||
      (ptr < changedIdx.length && Math.abs(changedIdx[ptr] - i) <= contextLines);
    if (!visible) {
      skipped = true;
      continue;
    }
    if (skipped) {
      out.push(` ${" ".repeat(width)} ...`);
      skipped = false;
    }
    const op = ops[i];
    if (op.tag === "-") out.push(`-${String(op.oldLine ?? 0).padStart(width)} ${op.text}`);
    else if (op.tag === "+") out.push(`+${String(op.newLine ?? 0).padStart(width)} ${op.text}`);
    else out.push(` ${String(op.newLine ?? op.oldLine ?? 0).padStart(width)} ${op.text}`);
  }
  if (skipped) out.push(` ${" ".repeat(width)} ...`);

  const joined = out.join("\n");
  return {
    diff: joined.length > 24_000 ? joined.slice(0, 24_000) + "\n...[diff truncated]" : joined,
    firstChangedLine,
  };
}

export function applyEditsToText(
  normalizedContent: string,
  rawEdits: EditInput[],
  path: string,
): { edited: string; changes: Array<{ line: number; oldText: string; newText: string }>; usedFuzzy: boolean } {
  assert(Array.isArray(rawEdits) && rawEdits.length > 0, "edits required");
  const edits = rawEdits.map((e, idx) => {
    assert(
      e && typeof e.oldText === "string" && e.oldText.length > 0 && typeof e.newText === "string",
      rawEdits.length === 1
        ? `oldText must not be empty in ${path}.`
        : `edits[${idx}].oldText must not be empty in ${path}.`,
    );
    return {
      oldText: normalizeToLf(e.oldText),
      newText: normalizeToLf(e.newText),
    };
  });

  let fuzzyContent: string | undefined;
  const getFuzzyContent = () => (fuzzyContent ??= normalizeForFuzzyMatch(normalizedContent));

  const usedFuzzy = edits.some(
    (e) => !normalizedContent.includes(e.oldText) && getFuzzyContent().includes(normalizeForFuzzyMatch(e.oldText)),
  );
  const replacementBase = usedFuzzy ? getFuzzyContent() : normalizedContent;
  const spans = lineSpans(replacementBase);

  const replacements: Replacement[] = [];
  const changes: Array<{ line: number; oldText: string; newText: string }> = [];

  for (let i = 0; i < edits.length; i++) {
    const edit = edits[i];
    const needle = usedFuzzy ? normalizeForFuzzyMatch(edit.oldText) : edit.oldText;
    const positions = findAllOccurrences(replacementBase, needle);
    if (positions.length === 0) {
      throw new Error(notFoundError(normalizedContent, edit.oldText, path, i, edits.length));
    }
    if (positions.length > 1) {
      const hitLines = positions.map((pos) => {
        const lineIdx = spans.findIndex(([lo, hi]) => pos >= lo && pos < hi);
        return (lineIdx >= 0 ? lineIdx : 0) + 1;
      });
      throw new Error(duplicateError(path, i, edits.length, hitLines));
    }
    const start = positions[0];
    const lineIdx = spans.findIndex(([lo, hi]) => start >= lo && start < hi);
    changes.push({
      line: (lineIdx >= 0 ? lineIdx : 0) + 1,
      oldText: rawEdits[i].oldText,
      newText: rawEdits[i].newText,
    });
    replacements.push({
      editIndex: i,
      matchIndex: start,
      matchLength: needle.length,
      newText: edit.newText,
    });
  }

  replacements.sort((a, b) => a.matchIndex - b.matchIndex);
  for (let i = 1; i < replacements.length; i++) {
    const prev = replacements[i - 1];
    const curr = replacements[i];
    if (prev.matchIndex + prev.matchLength > curr.matchIndex) {
      throw new Error(
        `Overlapping edits: edits[${prev.editIndex}] and edits[${curr.editIndex}] overlap in ${path}; no file changed. Merge them into one edit or target disjoint regions.`,
      );
    }
  }

  const edited = usedFuzzy
    ? applyReplacementsPreservingUnchangedLines(normalizedContent, replacementBase, replacements)
    : applyReplacements(replacementBase, replacements, 0);

  if (edited === normalizedContent) {
    throw new Error(
      edits.length === 1
        ? `No changes made to ${path}. The replacement produced identical content.`
        : `No changes made to ${path}. The replacements produced identical content.`,
    );
  }

  return { edited, changes, usedFuzzy };
}

export type MutateFileResult = {
  path: string;
  bytes: number;
  message?: string;
  diff?: string;
  firstChangedLine?: number;
  fuzzyMatched?: boolean;
  changes?: Array<{ line: number; oldText: string; newText: string }>;
};

export async function mutateFile(cwd: string, name: string, a: Obj, fs = filesystem): Promise<MutateFileResult> {
  const { realpath, stat, mkdir, readFile, writeFile, rename, unlink } = fs;
  assert(typeof a.path === "string" && a.path, "path required");
  let path = resolve(cwd, a.path);
  let mode = fs === filesystem ? 0o644 : 0o600;
  try {
    path = await realpath(path);
    const st = await stat(path);
    assert(st.isFile(), "Regular file required");
    mode = st.mode;
  } catch (e: any) {
    if (e.code !== "ENOENT") throw e;
  }

  return withFileLock(path, async () => {
    let finalValue: string;
    let extra: Omit<MutateFileResult, "path" | "bytes"> = {};
    if (name === "write") {
      assert(typeof a.content === "string", "content required");
      finalValue = a.content;
      await mkdir(dirname(path), { recursive: true });
    } else {
      const bytes = await readFile(path);
      assert(bytes.length <= 32 << 20, "Edit file exceeds32MiB");
      // ignoreBOM: true keeps U+FEFF intact so we detect and preserve the original file's BOM on writeback.
      const raw = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
      const bom = raw.startsWith("\ufeff") ? "\ufeff" : "";
      const body = bom ? raw.slice(1) : raw;
      const ending = detectLineEnding(body);
      const normalized = normalizeToLf(body);
      const { edited, changes, usedFuzzy } = applyEditsToText(normalized, a.edits, path);
      finalValue = bom + restoreLineEndings(edited, ending);
      const { diff, firstChangedLine } = generateDisplayDiff(normalized, edited, 4);
      extra = {
        message: `Successfully replaced ${a.edits.length} block(s) in ${path}.`,
        diff,
        firstChangedLine,
        ...(usedFuzzy ? { fuzzyMatched: true } : {}),
        changes,
      };
    }

    const temp = resolve(dirname(path), ".vega-" + id());
    try {
      await writeFile(temp, finalValue, { flag: "wx", mode });
      await rename(temp, path);
    } finally {
      await unlink(temp).catch(() => {});
    }
    return {
      path,
      bytes: Buffer.byteLength(finalValue),
      ...extra,
    };
  });
}

export function formatMutateText(name: string, res: Obj): string {
  if (name === "write") {
    const bytes = typeof res.bytes === "number" ? `（${res.bytes} 字节）` : "";
    return `已写入 ${res.path || ""}${bytes}`;
  }
  const head =
    typeof res.message === "string" && res.message.trim()
      ? res.message.trim()
      : `Successfully edited ${res.path || "file"}.`;
  const fuzzy = res.fuzzyMatched ? " (fuzzy matched)" : "";
  const diff = typeof res.diff === "string" && res.diff.trim() ? `\n${res.diff}` : "";
  return `${head}${fuzzy}${diff}`;
}
