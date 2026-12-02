import * as filesystem from "node:fs/promises";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";
import { zipSync } from "fflate";
import { AuthError, check, type User } from "./auth";
import { safeFileName } from "./attachments";
import type { Store } from "./store";
import {
  botWorkspaceRel,
  cloudEnabled,
  cloudFor,
  cloudLegacyMigrate,
  cloudLegacyScan,
  isBotWorkspace,
  within,
  type LegacyCloudEntry,
  type LegacyCloudMigration,
  type LegacyCloudScan,
} from "./cloud";
import type { Obj } from "./util";

export type WorkspaceFs = Pick<
  typeof filesystem,
  "access" | "readFile" | "writeFile" | "stat" | "lstat" | "mkdir" | "rm" | "realpath" | "rename" | "unlink" | "readdir" | "cp"
>;

export type WorkspaceEmployeeTaskInfo = {
  id: string;
  title?: string;
  text?: string;
  workspaceId?: string;
};

export type WorkspaceEmployeeInfo = {
  id: string;
  name: string;
  cwd?: string;
  tasks?: WorkspaceEmployeeTaskInfo[];
};

export type WorkspaceContext = {
  root: string;
  homeDir?: string;
  fs: WorkspaceFs;
  isolated: boolean;
  readonly: boolean;
  rootLabel: string;
  employees: WorkspaceEmployeeInfo[];
};

export type FileCategory = "folder" | "image" | "document" | "code" | "archive" | "video" | "audio" | "other";

export type WorkspaceEntry = {
  name: string;
  path: string;
  kind: "dir" | "file" | "symlink";
  size: number;
  mtimeMs: number;
  ext: string;
  category: FileCategory;
  mime: string;
  previewable: boolean;
  inlinePreview: boolean;
  editable: boolean;
  hidden: boolean;
  employeeName?: string;
};

export const MAX_TEXT_PREVIEW_BYTES = 2 << 20; // 2 MiB
export const MAX_TEXT_SAVE_BYTES = 2 << 20; // 2 MiB
export const MAX_DOWNLOAD_BYTES = 64 << 20; // 64 MiB (matches cloud-worker readFile limit)
export const MAX_UPLOAD_FILE_BYTES = 48 << 20; // 48 MiB raw (~64 MiB base64)
export const MAX_UPLOAD_BATCH_BYTES = 64 << 20; // 64 MiB raw per request
export const MAX_UPLOAD_BATCH_FILES = 32;
export const MAX_ZIP_BYTES = 64 << 20; // 64 MiB total uncompressed
export const MAX_ZIP_FILES = 500;
const MAX_LIST_ENTRIES = 2000;
const MAX_SEARCH_RESULTS = 200;
const MAX_SEARCH_DIRS = 1500;
const MAX_SEARCH_DEPTH = 8;

const INLINE_MIMES: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".bmp": "image/bmp",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".flac": "audio/flac",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
};

const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".ico", ".svg", ".avif", ".tif", ".tiff"]);
const VIDEO_EXTS = new Set([".mp4", ".webm", ".mov", ".mkv", ".avi", ".m4v"]);
const AUDIO_EXTS = new Set([".mp3", ".wav", ".ogg", ".m4a", ".flac", ".aac", ".opus"]);
const ARCHIVE_EXTS = new Set([".zip", ".tar", ".gz", ".tgz", ".bz2", ".xz", ".7z", ".rar"]);
const DOCUMENT_EXTS = new Set([".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".md", ".markdown", ".txt", ".rtf", ".csv", ".tsv", ".epub", ".log"]);
const CODE_EXTS = new Set([
  ".js", ".mjs", ".cjs", ".jsx", ".ts", ".mts", ".cts", ".tsx", ".vue", ".svelte",
  ".py", ".rb", ".go", ".rs", ".java", ".kt", ".scala", ".c", ".h", ".cpp", ".hpp", ".cc", ".cs", ".php", ".swift",
  ".html", ".htm", ".css", ".scss", ".sass", ".less", ".xml", ".svg",
  ".json", ".jsonc", ".jsonl", ".yaml", ".yml", ".toml", ".ini", ".conf", ".cfg", ".env", ".properties",
  ".sh", ".bash", ".zsh", ".fish", ".ps1", ".bat", ".cmd",
  ".sql", ".graphql", ".gql", ".proto", ".prisma", ".dockerfile", ".makefile", ".cmake", ".gradle",
]);
const TEXT_EXTS = new Set([
  ...CODE_EXTS,
  ".md", ".markdown", ".txt", ".csv", ".tsv", ".log", ".gitignore", ".gitattributes", ".editorconfig", ".npmrc", ".prettierrc", ".eslintrc", ".lock",
]);
const TEXT_BASENAMES = new Set([
  "makefile", "dockerfile", "readme", "license", "licence", "changelog", "notice", "authors",
  ".gitignore", ".gitattributes", ".env", ".env.example", ".env.local", ".editorconfig", ".npmrc", ".dockerignore",
]);

const MIME_BY_EXT: Record<string, string> = {
  ...INLINE_MIMES,
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".markdown": "text/markdown; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".htm": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".ts": "text/typescript; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".zip": "application/zip",
  ".gz": "application/gzip",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

function toPosix(rel: string) {
  return rel ? rel.split(sep).join("/") : "";
}

export function normalizeRelPath(raw: unknown): string {
  if (raw == null || raw === "") return "";
  check(typeof raw === "string", 400, "路径参数无效");
  check(!raw.includes("\0") && !raw.includes("\\"), 400, "路径包含非法字符");
  const trimmed = raw.replace(/^\/+|\/+$/g, "");
  if (!trimmed) return "";
  const parts = trimmed.split("/").filter(Boolean);
  for (const part of parts) {
    check(part !== "." && part !== "..", 400, "路径不能包含 . 或 ..");
    check(!/[\u0000-\u001f\u007f]/.test(part), 400, "路径包含非法控制字符");
    check(!/^[a-zA-Z]:$/.test(part), 400, "路径格式无效");
  }
  return parts.join("/");
}

export function validateEntryName(raw: unknown): string {
  check(typeof raw === "string", 400, "名称不能为空");
  const name = raw.trim();
  check(name.length > 0 && name.length <= 200, 400, "名称长度须在 1–200 个字符之间");
  check(name !== "." && name !== "..", 400, "名称不能为 . 或 ..");
  check(!/[\\/\u0000-\u001f\u007f<>:"|?*]/.test(name), 400, "名称不能包含 / \\ : * ? \" < > | 或控制字符");
  return name;
}

export function classifyFile(name: string, kind: "dir" | "file" | "symlink") {
  if (kind === "dir") {
    return { ext: "", category: "folder" as FileCategory, mime: "inode/directory", previewable: false, inlinePreview: false, editable: false };
  }
  const lower = name.toLowerCase();
  const ext = extname(lower);
  const inlineMime = INLINE_MIMES[ext];
  const isText = TEXT_EXTS.has(ext) || TEXT_BASENAMES.has(lower);
  let category: FileCategory = "other";
  if (IMAGE_EXTS.has(ext)) category = "image";
  else if (VIDEO_EXTS.has(ext)) category = "video";
  else if (AUDIO_EXTS.has(ext)) category = "audio";
  else if (ARCHIVE_EXTS.has(ext)) category = "archive";
  else if (CODE_EXTS.has(ext)) category = "code";
  else if (DOCUMENT_EXTS.has(ext)) category = "document";
  const mime = MIME_BY_EXT[ext] || (isText ? "text/plain; charset=utf-8" : "application/octet-stream");
  const inlinePreview = kind === "file" && !!inlineMime;
  const editable = kind === "file" && isText;
  const previewable = kind === "file" && (inlinePreview || editable);
  return { ext: ext.replace(/^\./, ""), category, mime, previewable, inlinePreview, editable };
}

export function isProbablyBinary(buf: Uint8Array): boolean {
  const sample = buf.subarray(0, Math.min(buf.length, 8192));
  let suspicious = 0;
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i]!;
    if (b === 0) return true;
    if (b < 7 || (b > 14 && b < 32 && b !== 27)) suspicious++;
  }
  return sample.length > 0 && suspicious / sample.length > 0.15;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const i = cursor++;
      out[i] = await fn(items[i]!);
    }
  });
  await Promise.all(workers);
  return out;
}

/** Resolve the authenticated user's workspace root and filesystem adapter. */
export async function resolveWorkspace(
  user: User,
  opts?: { root?: string; homeDir?: string; fs?: WorkspaceFs; isolated?: boolean; employees?: WorkspaceEmployeeInfo[] },
): Promise<WorkspaceContext> {
  const employees = opts?.employees || [];
  if (opts?.root) {
    const fs = opts.fs || filesystem;
    const root = await fs.realpath(resolve(opts.root));
    const homeDir = opts.homeDir ? await fs.realpath(resolve(opts.homeDir)).catch(() => resolve(opts.homeDir!)) : undefined;
    return {
      root,
      homeDir,
      fs,
      isolated: Boolean(opts.isolated),
      readonly: user.role === "viewer",
      rootLabel: opts.isolated ? "我的云端工作区" : basename(root) || root,
      employees,
    };
  }
  if (cloudEnabled()) {
    const cloud = cloudFor({ ownerId: user.id });
    check(cloud, 500, "无法解析用户云端工作区");
    const [root, identity] = await Promise.all([cloud.rootCwd(), cloud.identity()]);
    return {
      root,
      homeDir: identity.home,
      fs: cloud.fs,
      isolated: true,
      readonly: user.role === "viewer",
      rootLabel: "我的云端工作区",
      employees,
    };
  }
  const configured = resolve(process.env.VEGA_WORKSPACE_ROOT || process.cwd());
  const root = await filesystem.realpath(configured);
  return {
    root,
    fs: filesystem,
    isolated: false,
    readonly: user.role === "viewer",
    rootLabel: basename(root) || root,
    employees,
  };
}

/** Resolve an existing path inside the workspace, rejecting traversal and escaping symlinks. */
async function resolveExisting(ctx: WorkspaceContext, rawPath: unknown, opts?: { allowRoot?: boolean; allowSymlink?: boolean }) {
  const rel = normalizeRelPath(rawPath);
  if (!rel) {
    check(opts?.allowRoot, 400, "不能对工作区根目录执行此操作");
    return { rel: "", abs: ctx.root, stat: await ctx.fs.lstat(ctx.root) };
  }
  const candidate = resolve(ctx.root, ...rel.split("/"));
  check(within(ctx.root, candidate), 403, "路径超出当前工作区范围");
  let st: Awaited<ReturnType<WorkspaceFs["lstat"]>>;
  try {
    st = await ctx.fs.lstat(candidate);
  } catch (e: any) {
    if (e?.code === "ENOENT" || e?.code === "ENOTDIR") throw new AuthError(404, "文件或目录不存在");
    throw e;
  }
  if (st.isSymbolicLink()) {
    if (opts?.allowSymlink) {
      const parentReal = await ctx.fs.realpath(dirname(candidate));
      check(within(ctx.root, parentReal), 403, "路径超出当前工作区范围");
      return { rel, abs: candidate, stat: st };
    }
    let real: string;
    try {
      real = await ctx.fs.realpath(candidate);
    } catch {
      throw new AuthError(404, "符号链接目标不存在");
    }
    check(within(ctx.root, real), 403, "不能访问指向工作区外的符号链接");
    const targetStat = await ctx.fs.stat(real);
    return { rel, abs: real, stat: targetStat };
  }
  const real = await ctx.fs.realpath(candidate);
  check(within(ctx.root, real), 403, "路径超出当前工作区范围");
  return { rel, abs: real, stat: st };
}

/** Resolve a target path whose parent directory must already exist inside the workspace. */
async function resolveTarget(ctx: WorkspaceContext, parentRelRaw: unknown, nameRaw: unknown) {
  const parent = await resolveExisting(ctx, parentRelRaw, { allowRoot: true });
  check(parent.stat.isDirectory(), 400, "目标父路径不是目录");
  const name = validateEntryName(nameRaw);
  const abs = resolve(parent.abs, name);
  check(within(ctx.root, abs) && dirname(abs) === parent.abs, 403, "目标路径超出工作区范围");
  const rel = parent.rel ? `${parent.rel}/${name}` : name;
  return { parent, name, abs, rel };
}

/** Ensure nested relative subdirectories exist under a parent inside the workspace (for folder upload). */
async function ensureNestedDir(ctx: WorkspaceContext, baseRel: string, subParts: string[]) {
  let current = await resolveExisting(ctx, baseRel, { allowRoot: true });
  check(current.stat.isDirectory(), 400, "目标父路径不是目录");
  let rel = current.rel;
  for (const rawPart of subParts) {
    const part = validateEntryName(rawPart);
    const nextAbs = resolve(current.abs, part);
    check(within(ctx.root, nextAbs), 403, "路径超出工作区范围");
    let st: any;
    try {
      st = await ctx.fs.lstat(nextAbs);
    } catch (e: any) {
      if (e?.code !== "ENOENT") throw e;
    }
    if (!st) {
      await ctx.fs.mkdir(nextAbs, ctx.isolated ? { mode: 0o700 } : undefined);
      st = await ctx.fs.lstat(nextAbs);
    }
    check(!st.isSymbolicLink() && st.isDirectory(), 409, `路径「${part}」已存在且不是文件夹`);
    const real = await ctx.fs.realpath(nextAbs);
    check(within(ctx.root, real), 403, "路径超出工作区范围");
    rel = rel ? `${rel}/${part}` : part;
    current = { rel, abs: real, stat: st };
  }
  return current;
}

async function existsAt(ctx: WorkspaceContext, abs: string) {
  try {
    await ctx.fs.lstat(abs);
    return true;
  } catch (e: any) {
    if (e?.code === "ENOENT") return false;
    throw e;
  }
}

async function uniqueNameInDir(ctx: WorkspaceContext, dirAbs: string, desired: string, copySuffix = false): Promise<string> {
  const safe = validateEntryName(desired);
  if (!copySuffix && !(await existsAt(ctx, resolve(dirAbs, safe)))) return safe;
  const ext = extname(safe);
  const stem = ext && safe !== ext ? safe.slice(0, -ext.length) : safe;
  if (copySuffix) {
    const first = `${stem} - 副本${ext}`;
    if (!(await existsAt(ctx, resolve(dirAbs, first)))) return first;
    for (let i = 2; i < 1000; i++) {
      const candidate = `${stem} - 副本 (${i})${ext}`;
      if (!(await existsAt(ctx, resolve(dirAbs, candidate)))) return candidate;
    }
  } else {
    for (let i = 1; i < 1000; i++) {
      const candidate = `${stem} (${i})${ext}`;
      if (!(await existsAt(ctx, resolve(dirAbs, candidate)))) return candidate;
    }
  }
  throw new AuthError(409, "同名文件过多，请先重命名");
}

const CANONICAL_TOP_DIRS = new Set(["bots", "downloads", "legacy"]);

function compactTaskLabel(task: WorkspaceEmployeeTaskInfo) {
  const raw = String(task.title || task.text || "").replace(/\s+/g, " ").trim();
  if (!raw) return "";
  return raw.length > 28 ? raw.slice(0, 28) + "…" : raw;
}

/** Ensure managed bot directories exist on disk (e.g. after container rebuild / fresh workspace volume). */
export async function ensureManagedBotDirs(ctx: WorkspaceContext, opts?: { withShared?: boolean }): Promise<string[]> {
  if (ctx.readonly) return [];
  const created: string[] = [];
  for (const emp of ctx.employees) {
    if (!emp.cwd || !isBotWorkspace(emp.cwd, emp.id)) continue;
    const rel = botWorkspaceRel(emp.id);
    const botAbs = resolve(ctx.root, ...rel.split("/"));
    if (!within(ctx.root, botAbs)) continue;
    const existed = await existsAt(ctx, botAbs);
    if (!existed) {
      await ensureNestedDir(ctx, "", rel.split("/"));
      created.push(rel);
    }
    if (opts?.withShared) {
      const sharedAbs = resolve(botAbs, "shared");
      if (!(await existsAt(ctx, sharedAbs))) {
        await ensureNestedDir(ctx, rel, ["shared"]);
      }
    }
  }
  return created;
}

async function buildShortcuts(ctx: WorkspaceContext) {
  const shortcuts: { id: string; name: string; path: string; kind?: "employee" | "downloads" | "legacy" }[] = [];
  const labelByPath = new Map<string, string>([
    ["bots", "热心市民工作区"],
    ["downloads", "浏览器下载"],
    ["legacy", "旧版迁移数据"],
  ]);
  for (const emp of ctx.employees) {
    if (!emp.cwd) continue;
    let resolvedCwd: string;
    let exists = true;
    try {
      resolvedCwd = await ctx.fs.realpath(emp.cwd);
    } catch {
      exists = false;
      resolvedCwd = resolve(emp.cwd);
    }
    if (!within(ctx.root, resolvedCwd) || resolvedCwd === ctx.root) continue;
    const rel = toPosix(relative(ctx.root, resolvedCwd));
    if (!rel || rel.startsWith("..")) continue;
    labelByPath.set(rel, emp.name);
    labelByPath.set(`${rel}/shared`, "共享项目");
    labelByPath.set(`${rel}/chains`, "任务工作区");
    for (const task of emp.tasks || []) {
      const wsId = task.workspaceId || task.id;
      const label = compactTaskLabel(task);
      if (wsId && label) labelByPath.set(`${rel}/chains/${wsId}`, label);
    }
    if (exists) {
      shortcuts.push({ id: emp.id, name: emp.name, path: rel, kind: "employee" });
    }
  }
  return { shortcuts, labelByPath };
}

function buildBreadcrumbs(rel: string, labelByPath: Map<string, string>) {
  if (!rel) return [];
  const parts = rel.split("/");
  const crumbs: { name: string; path: string; label?: string }[] = [];
  let acc = "";
  for (const part of parts) {
    acc = acc ? `${acc}/${part}` : part;
    const label = labelByPath.get(acc);
    crumbs.push({ name: part, path: acc, ...(label ? { label } : {}) });
  }
  return crumbs;
}

async function makeEntry(
  ctx: WorkspaceContext,
  rel: string,
  name: string,
  abs: string,
  labelByPath: Map<string, string>,
): Promise<WorkspaceEntry | null> {
  let st: any;
  try {
    st = await ctx.fs.lstat(abs);
  } catch {
    return null;
  }
  let kind: "dir" | "file" | "symlink" = st.isDirectory() ? "dir" : st.isFile() ? "file" : "symlink";
  let size = Number(st.size) || 0;
  let mtimeMs = Number(st.mtimeMs) || 0;
  if (st.isSymbolicLink()) {
    try {
      const real = await ctx.fs.realpath(abs);
      if (within(ctx.root, real)) {
        const target = await ctx.fs.stat(real);
        if (target.isDirectory()) kind = "dir";
        else if (target.isFile()) {
          kind = "file";
          size = Number(target.size) || 0;
          mtimeMs = Number(target.mtimeMs) || mtimeMs;
        }
      }
    } catch {
      // Broken or escaping symlink stays marked as non-previewable symlink.
    }
  }
  const info = classifyFile(name, kind);
  const employeeName = kind === "dir" ? labelByPath.get(rel) : undefined;
  return {
    name,
    path: rel,
    kind,
    size: kind === "dir" ? 0 : size,
    mtimeMs,
    ...info,
    hidden: name.startsWith("."),
    ...(employeeName ? { employeeName } : {}),
  };
}

export async function listWorkspaceDir(ctx: WorkspaceContext, rawPath: unknown, opts?: { showHidden?: boolean }) {
  const relRequested = normalizeRelPath(rawPath);
  if (!ctx.readonly && (!relRequested || relRequested === "bots" || relRequested.startsWith("bots/"))) {
    await ensureManagedBotDirs(ctx).catch(() => {});
  }
  const dir = await resolveExisting(ctx, rawPath, { allowRoot: true });
  check(dir.stat.isDirectory(), 400, "指定路径不是目录");
  const { shortcuts, labelByPath } = await buildShortcuts(ctx);
  const rawNames = await ctx.fs.readdir(dir.abs);
  const showHidden = opts?.showHidden === true;
  const filtered = showHidden ? rawNames : rawNames.filter((name) => !name.startsWith("."));
  const truncated = filtered.length > MAX_LIST_ENTRIES;
  const slice = truncated ? filtered.slice(0, MAX_LIST_ENTRIES) : filtered;
  const concurrency = ctx.isolated ? 8 : 32;
  const entries = (await mapLimit(slice, concurrency, async (name) => {
    const rel = dir.rel ? `${dir.rel}/${name}` : name;
    return await makeEntry(ctx, rel, name, join(dir.abs, name), labelByPath);
  })).filter((item): item is WorkspaceEntry => !!item);

  entries.sort((a, b) => {
    if (a.kind === "dir" && b.kind !== "dir") return -1;
    if (a.kind !== "dir" && b.kind === "dir") return 1;
    return a.name.localeCompare(b.name, "zh-CN", { numeric: true, sensitivity: "base" });
  });

  let dirCount = 0, fileCount = 0, totalSize = 0;
  for (const item of entries) {
    if (item.kind === "dir") dirCount++;
    else {
      fileCount++;
      totalSize += item.size;
    }
  }

  return {
    path: dir.rel,
    breadcrumbs: buildBreadcrumbs(dir.rel, labelByPath),
    isolated: ctx.isolated,
    readonly: ctx.readonly,
    rootLabel: ctx.rootLabel,
    shortcuts,
    items: entries,
    truncated,
    stats: {
      totalItems: entries.length,
      hiddenCount: rawNames.length - filtered.length,
      dirCount,
      fileCount,
      totalSize,
    },
  };
}

const SKIP_SEARCH_DIRS = new Set(["node_modules", ".git", ".nitro", ".output", "__pycache__", ".venv", "venv"]);

export async function searchWorkspace(ctx: WorkspaceContext, queryRaw: unknown, rawBase?: unknown, opts?: { showHidden?: boolean }) {
  const query = typeof queryRaw === "string" ? queryRaw.trim() : "";
  check(query.length > 0 && query.length <= 200, 400, "请输入搜索关键词（最多 200 字符）");
  const needle = query.toLowerCase();
  const base = await resolveExisting(ctx, rawBase, { allowRoot: true });
  check(base.stat.isDirectory(), 400, "搜索目录不存在");
  const { labelByPath } = await buildShortcuts(ctx);
  const showHidden = opts?.showHidden === true;

  const matches: WorkspaceEntry[] = [];
  let visitedDirs = 0;
  let truncated = false;
  const queue: { abs: string; rel: string; depth: number }[] = [{ abs: base.abs, rel: base.rel, depth: 0 }];

  while (queue.length && matches.length < MAX_SEARCH_RESULTS && visitedDirs < MAX_SEARCH_DIRS) {
    const current = queue.shift()!;
    visitedDirs++;
    let dirents: any[];
    try {
      dirents = await ctx.fs.readdir(current.abs, { withFileTypes: true } as any) as any[];
    } catch {
      continue;
    }
    for (const d of dirents as any[]) {
      const name = typeof d === "string" ? d : String(d.name || "");
      if (!name) continue;
      if (!showHidden && name.startsWith(".")) continue;
      const childRel = current.rel ? `${current.rel}/${name}` : name;
      const childAbs = join(current.abs, name);
      const isDir = typeof d === "object" && typeof d.isDirectory === "function" && d.isDirectory();
      const isSymlink = typeof d === "object" && typeof d.isSymbolicLink === "function" && d.isSymbolicLink();
      const label = labelByPath.get(childRel) || "";
      if (name.toLowerCase().includes(needle) || (label && label.toLowerCase().includes(needle))) {
        const entry = await makeEntry(ctx, childRel, name, childAbs, labelByPath);
        if (entry) matches.push(entry);
        if (matches.length >= MAX_SEARCH_RESULTS) {
          truncated = true;
          break;
        }
      }
      if (isDir && !isSymlink && current.depth < MAX_SEARCH_DEPTH && !SKIP_SEARCH_DIRS.has(name)) {
        queue.push({ abs: childAbs, rel: childRel, depth: current.depth + 1 });
      }
    }
  }
  if (queue.length > 0 && visitedDirs >= MAX_SEARCH_DIRS) truncated = true;

  matches.sort((a, b) => {
    if (a.kind === "dir" && b.kind !== "dir") return -1;
    if (a.kind !== "dir" && b.kind === "dir") return 1;
    return a.path.localeCompare(b.path, "zh-CN", { numeric: true, sensitivity: "base" });
  });

  return {
    query,
    basePath: base.rel,
    items: matches,
    truncated,
  };
}

export async function readWorkspaceText(ctx: WorkspaceContext, rawPath: unknown) {
  const target = await resolveExisting(ctx, rawPath);
  check(target.stat.isFile(), 400, "只能预览普通文件");
  const name = basename(target.abs);
  const info = classifyFile(name, "file");
  const size = Number(target.stat.size) || 0;
  if (size > MAX_TEXT_PREVIEW_BYTES) {
    return {
      path: target.rel,
      name,
      size,
      mtimeMs: Number(target.stat.mtimeMs) || 0,
      mime: info.mime,
      ext: info.ext,
      category: info.category,
      binary: false,
      tooLarge: true,
      editable: false,
      content: "",
    };
  }
  const raw = await ctx.fs.readFile(target.abs);
  const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
  if (isProbablyBinary(buf)) {
    return {
      path: target.rel,
      name,
      size: buf.length,
      mtimeMs: Number(target.stat.mtimeMs) || 0,
      mime: info.mime,
      ext: info.ext,
      category: info.category,
      binary: true,
      tooLarge: false,
      editable: false,
      content: "",
    };
  }
  return {
    path: target.rel,
    name,
    size: buf.length,
    mtimeMs: Number(target.stat.mtimeMs) || 0,
    mime: info.mime,
    ext: info.ext,
    category: info.category,
    binary: false,
    tooLarge: false,
    editable: !ctx.readonly,
    content: buf.toString("utf8"),
  };
}

export async function saveWorkspaceText(ctx: WorkspaceContext, rawPath: unknown, content: unknown) {
  check(!ctx.readonly, 403, "只读账号不能修改工作区文件");
  check(typeof content === "string", 400, "文件内容必须是文本");
  const data = Buffer.from(content, "utf8");
  check(data.length <= MAX_TEXT_SAVE_BYTES, 413, `在线编辑文件不能超过 ${Math.round(MAX_TEXT_SAVE_BYTES / (1 << 20))} MiB`);
  const target = await resolveExisting(ctx, rawPath);
  check(target.stat.isFile(), 400, "只能编辑普通文件");
  await ctx.fs.writeFile(target.abs, data, ctx.isolated ? { mode: 0o600 } : undefined);
  const updated = await ctx.fs.stat(target.abs);
  return {
    path: target.rel,
    name: basename(target.abs),
    size: Number(updated.size) || data.length,
    mtimeMs: Number(updated.mtimeMs) || Date.now(),
  };
}

export async function readWorkspaceDownload(ctx: WorkspaceContext, rawPath: unknown, inline = false) {
  const target = await resolveExisting(ctx, rawPath);
  check(target.stat.isFile(), 400, "只能下载普通文件（文件夹请使用打包下载）");
  const size = Number(target.stat.size) || 0;
  check(size <= MAX_DOWNLOAD_BYTES, 413, `单个文件下载不能超过 ${Math.round(MAX_DOWNLOAD_BYTES / (1 << 20))} MiB`);
  const raw = await ctx.fs.readFile(target.abs);
  const data = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
  const name = basename(target.abs);
  const ext = extname(name).toLowerCase();
  const safeInlineMime = inline ? INLINE_MIMES[ext] : undefined;
  return {
    name: safeFileName(name),
    data,
    mime: safeInlineMime || "application/octet-stream",
    inline: !!safeInlineMime,
  };
}

export async function createWorkspaceZip(ctx: WorkspaceContext, rawPaths: unknown) {
  check(Array.isArray(rawPaths) && rawPaths.length > 0 && rawPaths.length <= 200, 400, "请选择要打包的文件或文件夹");
  const archive: Record<string, Uint8Array> = {};
  let totalBytes = 0;
  let totalFiles = 0;

  async function addPath(abs: string, zipRel: string) {
    const st = await ctx.fs.lstat(abs);
    if (st.isSymbolicLink()) return; // Never follow symlinks into ZIP exports.
    if (st.isFile()) {
      const size = Number(st.size) || 0;
      totalFiles++;
      check(totalFiles <= MAX_ZIP_FILES, 413, `打包文件数量不能超过 ${MAX_ZIP_FILES} 个`);
      totalBytes += size;
      check(totalBytes <= MAX_ZIP_BYTES, 413, `打包总大小不能超过 ${Math.round(MAX_ZIP_BYTES / (1 << 20))} MiB`);
      const raw = await ctx.fs.readFile(abs);
      archive[zipRel] = Buffer.isBuffer(raw) ? new Uint8Array(raw) : new Uint8Array(Buffer.from(raw));
      return;
    }
    if (st.isDirectory()) {
      const children = await ctx.fs.readdir(abs);
      if (!children.length) {
        archive[zipRel.replace(/\/?$/, "/")] = new Uint8Array(0);
        return;
      }
      for (const child of children) {
        await addPath(join(abs, child), `${zipRel}/${child}`);
      }
    }
  }

  const usedTop = new Set<string>();
  const resolved = [];
  for (const raw of rawPaths) {
    const item = await resolveExisting(ctx, raw);
    resolved.push(item);
  }
  for (const item of resolved) {
    let topName = basename(item.abs);
    if (usedTop.has(topName)) {
      const ext = extname(topName);
      const stem = ext && topName !== ext ? topName.slice(0, -ext.length) : topName;
      let i = 2;
      while (usedTop.has(`${stem} (${i})${ext}`)) i++;
      topName = `${stem} (${i})${ext}`;
    }
    usedTop.add(topName);
    await addPath(item.abs, topName);
  }

  const zipped = zipSync(archive, { level: 6 });
  const zipName = resolved.length === 1
    ? `${safeFileName(basename(resolved[0]!.abs))}.zip`
    : `workspace-files-${resolved.length}.zip`;
  return { name: zipName, data: Buffer.from(zipped) };
}

export async function createWorkspaceFolder(ctx: WorkspaceContext, parentRelRaw: unknown, nameRaw: unknown) {
  check(!ctx.readonly, 403, "只读账号不能新建文件夹");
  const target = await resolveTarget(ctx, parentRelRaw, nameRaw);
  check(!(await existsAt(ctx, target.abs)), 409, `「${target.name}」已存在`);
  await ctx.fs.mkdir(target.abs, ctx.isolated ? { mode: 0o700 } : undefined);
  const { labelByPath } = await buildShortcuts(ctx);
  return await makeEntry(ctx, target.rel, target.name, target.abs, labelByPath);
}

export async function createWorkspaceFile(ctx: WorkspaceContext, parentRelRaw: unknown, nameRaw: unknown, contentRaw?: unknown, overwrite = false) {
  check(!ctx.readonly, 403, "只读账号不能新建文件");
  const target = await resolveTarget(ctx, parentRelRaw, nameRaw);
  if (!overwrite) check(!(await existsAt(ctx, target.abs)), 409, `「${target.name}」已存在`);
  const content = typeof contentRaw === "string" ? contentRaw : "";
  const data = Buffer.from(content, "utf8");
  check(data.length <= MAX_TEXT_SAVE_BYTES, 413, `文件内容不能超过 ${Math.round(MAX_TEXT_SAVE_BYTES / (1 << 20))} MiB`);
  await ctx.fs.writeFile(target.abs, data, ctx.isolated ? { mode: 0o600 } : undefined);
  const { labelByPath } = await buildShortcuts(ctx);
  return await makeEntry(ctx, target.rel, target.name, target.abs, labelByPath);
}

export async function uploadWorkspaceFiles(
  ctx: WorkspaceContext,
  dirRaw: unknown,
  filesRaw: unknown,
  opts?: { conflict?: "rename" | "overwrite" | "error" },
) {
  check(!ctx.readonly, 403, "只读账号不能上传文件");
  check(Array.isArray(filesRaw) && filesRaw.length > 0 && filesRaw.length <= MAX_UPLOAD_BATCH_FILES, 400, `单次请求最多上传 ${MAX_UPLOAD_BATCH_FILES} 个文件`);
  const baseDir = await resolveExisting(ctx, dirRaw, { allowRoot: true });
  check(baseDir.stat.isDirectory(), 400, "上传目标不是有效目录");
  const conflict = opts?.conflict || "rename";
  let batchBytes = 0;
  const saved: WorkspaceEntry[] = [];
  const { labelByPath } = await buildShortcuts(ctx);

  for (const item of filesRaw as Obj[]) {
    check(item && typeof item === "object", 400, "上传项格式无效");
    check(typeof item.data === "string" && /^[A-Za-z0-9+/]*={0,2}$/.test(item.data), 400, "上传文件数据编码无效");
    const buf = Buffer.from(item.data, "base64");
    check(buf.length <= MAX_UPLOAD_FILE_BYTES, 413, `单个文件不能超过 ${Math.round(MAX_UPLOAD_FILE_BYTES / (1 << 20))} MiB`);
    batchBytes += buf.length;
    check(batchBytes <= MAX_UPLOAD_BATCH_BYTES, 413, `单次上传总大小不能超过 ${Math.round(MAX_UPLOAD_BATCH_BYTES / (1 << 20))} MiB`);

    // Support folder upload via optional `relPath` (e.g. "my-folder/sub/doc.txt").
    let targetDir = baseDir;
    let desiredName: string;
    if (typeof item.relPath === "string" && item.relPath.trim()) {
      const norm = normalizeRelPath(item.relPath.replaceAll("\\", "/"));
      const segments = norm.split("/").filter(Boolean);
      check(segments.length > 0, 400, "上传文件路径无效");
      desiredName = validateEntryName(segments.pop()!);
      if (segments.length) targetDir = await ensureNestedDir(ctx, baseDir.rel, segments);
    } else {
      desiredName = validateEntryName(item.name);
    }

    let finalName = desiredName;
    const candidate = resolve(targetDir.abs, finalName);
    if (await existsAt(ctx, candidate)) {
      const existingStat = await ctx.fs.lstat(candidate);
      if (conflict === "error" || existingStat.isDirectory()) {
        if (existingStat.isDirectory()) throw new AuthError(409, `「${finalName}」是已存在的文件夹，无法覆盖`);
        throw new AuthError(409, `「${finalName}」已存在`);
      }
      if (conflict === "rename") {
        finalName = await uniqueNameInDir(ctx, targetDir.abs, desiredName, false);
      }
    }

    const finalAbs = resolve(targetDir.abs, finalName);
    check(within(ctx.root, finalAbs), 403, "上传路径超出工作区范围");
    await ctx.fs.writeFile(finalAbs, buf, ctx.isolated ? { mode: 0o600 } : undefined);
    const finalRel = targetDir.rel ? `${targetDir.rel}/${finalName}` : finalName;
    const entry = await makeEntry(ctx, finalRel, finalName, finalAbs, labelByPath);
    if (entry) saved.push(entry);
  }

  return { uploaded: saved };
}

export async function renameWorkspaceEntry(ctx: WorkspaceContext, rawPath: unknown, newNameRaw: unknown) {
  check(!ctx.readonly, 403, "只读账号不能重命名");
  const src = await resolveExisting(ctx, rawPath, { allowSymlink: true });
  const newName = validateEntryName(newNameRaw);
  const parentAbs = dirname(src.abs);
  const destAbs = resolve(parentAbs, newName);
  check(within(ctx.root, destAbs) && dirname(destAbs) === parentAbs, 403, "目标路径超出工作区范围");
  if (destAbs !== src.abs) {
    check(!(await existsAt(ctx, destAbs)), 409, `「${newName}」已存在`);
    await ctx.fs.rename(src.abs, destAbs);
  }
  const parentRel = src.rel.includes("/") ? src.rel.slice(0, src.rel.lastIndexOf("/")) : "";
  const destRel = parentRel ? `${parentRel}/${newName}` : newName;
  const { labelByPath } = await buildShortcuts(ctx);
  return await makeEntry(ctx, destRel, newName, destAbs, labelByPath);
}

export async function moveOrCopyWorkspaceEntries(
  ctx: WorkspaceContext,
  rawPaths: unknown,
  destDirRaw: unknown,
  opts?: { copy?: boolean; overwrite?: boolean },
) {
  const isCopy = opts?.copy === true;
  check(!ctx.readonly, 403, isCopy ? "只读账号不能复制文件" : "只读账号不能移动文件");
  check(Array.isArray(rawPaths) && rawPaths.length > 0 && rawPaths.length <= 200, 400, "请选择要操作的项目");
  const destDir = await resolveExisting(ctx, destDirRaw, { allowRoot: true });
  check(destDir.stat.isDirectory(), 400, "目标位置不是目录");

  const results: WorkspaceEntry[] = [];
  const { labelByPath } = await buildShortcuts(ctx);

  for (const rawPath of rawPaths) {
    const src = await resolveExisting(ctx, rawPath, { allowSymlink: !isCopy });
    const srcName = basename(src.abs);
    if (src.stat.isDirectory() && within(src.abs, destDir.abs)) {
      throw new AuthError(400, `不能将文件夹「${srcName}」${isCopy ? "复制" : "移动"}到自身或其子目录中`);
    }
    let destName = srcName;
    let destAbs = resolve(destDir.abs, destName);
    check(within(ctx.root, destAbs), 403, "目标路径超出工作区范围");

    if (isCopy) {
      if (destAbs === src.abs || (!opts?.overwrite && (await existsAt(ctx, destAbs)))) {
        destName = await uniqueNameInDir(ctx, destDir.abs, srcName, true);
        destAbs = resolve(destDir.abs, destName);
      }
      await ctx.fs.cp(src.abs, destAbs, { recursive: true, force: Boolean(opts?.overwrite), errorOnExist: !opts?.overwrite });
    } else {
      if (destAbs === src.abs) continue;
      if (await existsAt(ctx, destAbs)) {
        check(opts?.overwrite, 409, `目标目录中已存在同名项「${destName}」`);
        await ctx.fs.rm(destAbs, { recursive: true, force: true });
      }
      await ctx.fs.rename(src.abs, destAbs);
    }

    const destRel = destDir.rel ? `${destDir.rel}/${destName}` : destName;
    const entry = await makeEntry(ctx, destRel, destName, destAbs, labelByPath);
    if (entry) results.push(entry);
  }

  return { items: results, destDir: destDir.rel };
}

export async function deleteWorkspaceEntries(ctx: WorkspaceContext, rawPaths: unknown) {
  check(!ctx.readonly, 403, "只读账号不能删除工作区文件");
  check(Array.isArray(rawPaths) && rawPaths.length > 0 && rawPaths.length <= 200, 400, "请选择要删除的项目");
  const deleted: string[] = [];
  for (const rawPath of rawPaths) {
    const target = await resolveExisting(ctx, rawPath, { allowSymlink: true });
    check(target.abs !== ctx.root && within(ctx.root, target.abs), 403, "不能删除工作区根目录");
    if (target.stat.isSymbolicLink()) {
      await ctx.fs.unlink(target.abs);
    } else {
      await ctx.fs.rm(target.abs, { recursive: true, force: true });
    }
    deleted.push(target.rel);
  }
  return { deleted };
}

async function listHomeDownloads(ctx: WorkspaceContext): Promise<LegacyCloudEntry[]> {
  if (!ctx.homeDir) return [];
  const downloadsAbs = resolve(ctx.homeDir, "Downloads");
  let names: string[] = [];
  try {
    const st = await ctx.fs.lstat(downloadsAbs);
    if (st.isSymbolicLink() || !st.isDirectory()) return [];
    names = await ctx.fs.readdir(downloadsAbs);
  } catch {
    return [];
  }
  const items: LegacyCloudEntry[] = [];
  for (const name of names) {
    try {
      const st = await ctx.fs.lstat(join(downloadsAbs, name));
      if (st.isSymbolicLink()) continue;
      items.push({
        name,
        kind: st.isDirectory() ? "dir" : "file",
        size: st.isFile() ? Number(st.size) || 0 : 0,
        mtimeMs: Number(st.mtimeMs) || 0,
      });
    } catch {}
  }
  return items;
}

export async function inspectWorkspaceMigration(
  ctx: WorkspaceContext,
  user: User,
  opts?: { legacyScanner?: () => Promise<LegacyCloudScan> },
) {
  const missingBots: { id: string; name: string; path: string }[] = [];
  for (const emp of ctx.employees) {
    if (!emp.cwd || !isBotWorkspace(emp.cwd, emp.id)) continue;
    const rel = botWorkspaceRel(emp.id);
    const botAbs = resolve(ctx.root, ...rel.split("/"));
    if (within(ctx.root, botAbs) && !(await existsAt(ctx, botAbs))) {
      missingBots.push({ id: emp.id, name: emp.name, path: rel });
    }
  }

  const homeDownloads = await listHomeDownloads(ctx);

  const looseRootItems: LegacyCloudEntry[] = [];
  try {
    for (const name of await ctx.fs.readdir(ctx.root)) {
      if (name.startsWith(".") || CANONICAL_TOP_DIRS.has(name)) continue;
      try {
        const st = await ctx.fs.lstat(join(ctx.root, name));
        if (st.isSymbolicLink()) continue;
        looseRootItems.push({
          name,
          kind: st.isDirectory() ? "dir" : "file",
          size: st.isFile() ? Number(st.size) || 0 : 0,
          mtimeMs: Number(st.mtimeMs) || 0,
        });
      } catch {}
    }
  } catch {}

  const legacyCloud: LegacyCloudScan =
    user.role === "admin" && ctx.isolated
      ? await (opts?.legacyScanner ? opts.legacyScanner() : cloudLegacyScan())
      : { workspace: [], downloads: [], supported: false };

  const legacyTotal =
    missingBots.length +
    homeDownloads.length +
    legacyCloud.workspace.length +
    legacyCloud.downloads.length;

  return {
    isolated: ctx.isolated,
    readonly: ctx.readonly,
    canMigrateLegacyCloud: user.role === "admin" && ctx.isolated && legacyCloud.supported,
    needsAttention: legacyTotal > 0,
    legacyTotal,
    missingBots,
    homeDownloads,
    looseRootItems,
    legacyCloud,
  };
}

export async function runWorkspaceMigration(
  ctx: WorkspaceContext,
  user: User,
  opts?: {
    migrateLegacyCloud?: boolean;
    targetUserId?: string;
    organizeRoot?: boolean;
    legacyMigrator?: (owner: string) => Promise<LegacyCloudMigration>;
  },
) {
  check(!ctx.readonly, 403, "只读账号不能执行工作区迁移");

  // 1. Ensure canonical bot directories and shared/ subdirs exist.
  const ensuredBots = await ensureManagedBotDirs(ctx, { withShared: true });

  // 2. Migrate legacy per-user ~/Downloads -> workspace/downloads.
  const migratedHomeDownloads: { from: string; to: string }[] = [];
  if (ctx.homeDir) {
    const homeDownloads = await listHomeDownloads(ctx);
    if (homeDownloads.length) {
      const destDir = await ensureNestedDir(ctx, "", ["downloads"]);
      const srcBase = resolve(ctx.homeDir, "Downloads");
      for (const item of homeDownloads) {
        const srcAbs = join(srcBase, item.name);
        const destName = await uniqueNameInDir(ctx, destDir.abs, item.name, false);
        const destAbs = resolve(destDir.abs, destName);
        check(within(ctx.root, destAbs), 403, "目标路径超出工作区范围");
        await ctx.fs.rename(srcAbs, destAbs);
        migratedHomeDownloads.push({ from: item.name, to: `downloads/${destName}` });
      }
      // Remove empty ~/Downloads directory once drained.
      try {
        const remaining = await ctx.fs.readdir(srcBase);
        if (!remaining.length) await ctx.fs.rm(srcBase, { recursive: true, force: true });
      } catch {}
    }
  }

  // 3. Optional: admin migrates pre-isolation legacy /workspace/* and /data/downloads/*.
  let migratedLegacyWorkspace: { from: string; to: string }[] = [];
  let migratedLegacyDownloads: { from: string; to: string }[] = [];
  if (opts?.migrateLegacyCloud) {
    check(user.role === "admin", 403, "只有管理员可以迁移旧版全局工作区数据");
    check(ctx.isolated, 400, "当前未开启云端隔离模式，无需执行跨目录迁移");
    const targetOwner = typeof opts.targetUserId === "string" && opts.targetUserId.trim() ? opts.targetUserId.trim() : user.id;
    const migrated = await (opts.legacyMigrator ? opts.legacyMigrator(targetOwner) : cloudLegacyMigrate(targetOwner));
    migratedLegacyWorkspace = migrated.movedWorkspace || [];
    migratedLegacyDownloads = migrated.movedDownloads || [];
  }

  // 4. Optional: organize loose top-level root items into legacy/.
  const organizedRoot: { from: string; to: string }[] = [];
  if (opts?.organizeRoot) {
    const names = await ctx.fs.readdir(ctx.root);
    const loose = names.filter((name) => !name.startsWith(".") && !CANONICAL_TOP_DIRS.has(name));
    if (loose.length) {
      const legacyDir = await ensureNestedDir(ctx, "", ["legacy"]);
      for (const name of loose) {
        const srcAbs = join(ctx.root, name);
        const st = await ctx.fs.lstat(srcAbs);
        if (st.isSymbolicLink()) continue;
        const destName = await uniqueNameInDir(ctx, legacyDir.abs, name, false);
        const destAbs = resolve(legacyDir.abs, destName);
        check(within(ctx.root, destAbs), 403, "目标路径超出工作区范围");
        await ctx.fs.rename(srcAbs, destAbs);
        organizedRoot.push({ from: name, to: `legacy/${destName}` });
      }
    }
  }

  return {
    ensuredBots,
    migratedHomeDownloads,
    migratedLegacyWorkspace,
    migratedLegacyDownloads,
    organizedRoot,
  };
}

export const WORKSPACE_MIGRATION_VERSION = 1;
const WORKSPACE_MIGRATION_KEY = "workspace-migration";

export type StartupWorkspaceMigrationEngine = {
  employee: {
    all(): Promise<{ profile(): Promise<{ id: string; name: string; ownerId?: string; cwd?: string }> }[]>;
  };
};

export type StartupWorkspaceMigrationResult = {
  ran: boolean;
  skipped?: "non-cloud" | "already-migrated" | "no-admin";
  adminId?: string;
  usersProcessed?: number;
  ensuredBots?: number;
  migratedHomeDownloads?: number;
  migratedLegacyWorkspace?: number;
  migratedLegacyDownloads?: number;
};

/**
 * One-time startup standardization migration for cloud-isolated workspaces.
 * Must be awaited strictly BEFORE employee/thought schedulers start, and persists a sentinel
 * in `store` so it runs only once across future restarts.
 */
export async function runStartupWorkspaceMigrationOnce(
  store: Store,
  engine: StartupWorkspaceMigrationEngine,
  opts?: {
    cloudMode?: boolean;
    legacyScanner?: () => Promise<LegacyCloudScan>;
    legacyMigrator?: (owner: string) => Promise<LegacyCloudMigration>;
    resolveForUser?: (user: User, employees: WorkspaceEmployeeInfo[]) => Promise<WorkspaceContext>;
  },
): Promise<StartupWorkspaceMigrationResult> {
  const isCloud = opts?.cloudMode ?? cloudEnabled();
  if (!isCloud) return { ran: false, skipped: "non-cloud" };

  const saved = await store.get<{ version?: number }>(WORKSPACE_MIGRATION_KEY, {});
  if ((saved?.version || 0) >= WORKSPACE_MIGRATION_VERSION) {
    return { ran: false, skipped: "already-migrated" };
  }

  const rows = await store.all(
    "SELECT id, username, role, disabled, createdAt, lastLogin FROM web_users ORDER BY createdAt, id",
  );
  const users: User[] = rows.map((row) => ({
    id: String(row.id),
    username: String(row.username),
    role: String(row.role) as User["role"],
    disabled: Boolean(row.disabled),
    createdAt: Number(row.createdAt) || 0,
    lastLogin: Number(row.lastLogin) || 0,
  }));
  const admin = users.find((u) => u.role === "admin" && !u.disabled) || users.find((u) => u.role === "admin");
  if (!admin) return { ran: false, skipped: "no-admin" };

  const startedAt = Date.now();
  let migratedLegacyWorkspace = 0;
  let migratedLegacyDownloads = 0;
  let ensuredBots = 0;
  let migratedHomeDownloads = 0;
  let usersProcessed = 0;

  // 1. Migrate pre-isolation global legacy /workspace/* and /data/downloads/* to the first admin.
  const scan = await (opts?.legacyScanner ? opts.legacyScanner() : cloudLegacyScan());
  if (scan.supported && (scan.workspace.length > 0 || scan.downloads.length > 0)) {
    const moved = await (opts?.legacyMigrator ? opts.legacyMigrator(admin.id) : cloudLegacyMigrate(admin.id));
    migratedLegacyWorkspace = moved.movedWorkspace?.length || 0;
    migratedLegacyDownloads = moved.movedDownloads?.length || 0;
  }

  // 2. Normalize every employee's profile cwd -> bots/<id> before schedulers start.
  const employeesByOwner = new Map<string, WorkspaceEmployeeInfo[]>();
  for (const emp of await engine.employee.all()) {
    const profile = await emp.profile();
    if (!profile.ownerId) continue;
    const list = employeesByOwner.get(profile.ownerId) || [];
    list.push({ id: profile.id, name: profile.name, cwd: profile.cwd });
    employeesByOwner.set(profile.ownerId, list);
  }

  // 3. Standardize each active non-viewer user's workspace (bots/<id>/shared + ~/Downloads -> downloads/).
  for (const user of users) {
    if (user.disabled || user.role === "viewer") continue;
    const owned = employeesByOwner.get(user.id) || [];
    if (user.id !== admin.id && !owned.length) continue;
    const ctx = opts?.resolveForUser
      ? await opts.resolveForUser(user, owned)
      : await resolveWorkspace(user, { employees: owned });
    const receipt = await runWorkspaceMigration(ctx, user, {
      migrateLegacyCloud: false,
      organizeRoot: false,
    });
    usersProcessed++;
    ensuredBots += receipt.ensuredBots.length;
    migratedHomeDownloads += receipt.migratedHomeDownloads.length;
  }

  const result: StartupWorkspaceMigrationResult = {
    ran: true,
    adminId: admin.id,
    usersProcessed,
    ensuredBots,
    migratedHomeDownloads,
    migratedLegacyWorkspace,
    migratedLegacyDownloads,
  };
  await store.put(WORKSPACE_MIGRATION_KEY, {
    version: WORKSPACE_MIGRATION_VERSION,
    completedAt: Date.now(),
    elapsedMs: Date.now() - startedAt,
    ...result,
  });
  console.info(
    `[Vega] 工作区一次性标准化迁移完成（${Date.now() - startedAt}ms）：处理 ${usersProcessed} 位用户，补建 ${ensuredBots} 个热心市民目录，迁移旧工作区 ${migratedLegacyWorkspace} 项、旧全局下载 ${migratedLegacyDownloads} 项、旧 ~/Downloads ${migratedHomeDownloads} 项。`,
  );
  return result;
}
