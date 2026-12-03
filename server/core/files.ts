import * as localFs from "node:fs/promises";
import { cp, lstat, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { cloudEnabled, cloudFor, within } from "./cloud";
import type { Session } from "./store";
import { assert } from "./util";

export const IMAGE_TYPES: Record<string, string> = { ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg" };

const TASK_SHOT = /^[a-f\d]{32}(?:-\d+)?\.(?:webp|png|jpe?g)$/i;
const SOM_SHOT = /^([a-f\d]{32}(?:-\d+)?|appuse-[\w.-]+)-som\.(webp|png|jpe?g)$/i;
const TASK_SHOT_URL = /^\/api\/(?:[\w-]+\/)*files\/employees\/([\w%-]+)\/([\w-]+)\/([\w.-]+)([?#].*)?$/;
// shortcut: task reports use inline images, extend alongside the renderer if reference-style images are added.
const INLINE_IMAGE = /(`+)[^\n]*?\1|\\!|(!\[[^\]\n]*\]\([ \t]*)(<[^<>\r\n]+>|[^()<>\s]+)([ \t]*(?:(?:"[^"\r\n]*"|'[^'\r\n]*')[ \t]*)?\))/g;

/**
 * Local files for results too large or too stale for the model context: Chrome screenshots, Chrome DOM records and
 * oversized tool results. History keeps a preview plus the absolute path; `read` loads it back.
 *
 * Layout under root: employees/<employeeId>/<taskId or sessionId>/… for employee sessions (one directory per task, shared
 * by its work and computer sessions), users/<ownerId>/<sessionId>/… for other sessions, views/<userId>/… for the
 * signed-in user's browser view. A session may read anything under its employee (or owner) directory.
 */
export class Files {
  readonly fallbackRoots: readonly string[];
  constructor(readonly root: string, fallbackRoots: readonly string[] = [], readonly temporary = false) {
    const primary = resolve(root);
    this.fallbackRoots = [...new Set(fallbackRoots.map((dir) => resolve(dir)).filter((dir) => dir !== primary))];
  }
  private user(id?: string) { return join(this.root, "users", id || "_"); }
  employee(id: string) { return join(this.root, "employees", id); }
  task(employeeId: string, taskId: string) { return join(this.employee(employeeId), taskId); }
  preview(employeeId: string, taskId: string, previewId: string) { return join(this.task(employeeId, taskId), "previews", previewId); }
  /** Where a session (or "browser-view:<userId>") writes. */
  dir(owner: Session | string) {
    if (typeof owner === "string") {
      assert(owner.startsWith("browser-view:"), "Unknown file owner");
      return join(this.root, "views", owner.slice("browser-view:".length) || "_");
    }
    return owner.employeeId ? this.task(owner.employeeId, owner.taskId || owner.id) : join(this.user(owner.ownerId), owner.id);
  }
  /** What a session may read back. */
  scope(session: Session) { return session.employeeId ? this.employee(session.employeeId) : this.user(session.ownerId); }
  private archiveRel(path: string): string | undefined {
    const full = resolve(path);
    const primary = resolve(this.root);
    if (full.startsWith(primary + sep)) return relative(primary, full);
    const marker = sep + ".vega-files" + sep;
    const idx = full.lastIndexOf(marker);
    if (idx >= 0) {
      const rel = full.slice(idx + marker.length);
      const parts = rel.split(sep);
      if (rel && !parts.some((part) => !part || part === "." || part === "..") && ["employees", "users", "views"].includes(parts[0]!)) {
        return rel;
      }
    }
    return undefined;
  }
  private cloudOwnerFromPath(path: string): string | undefined {
    const normalized = resolve(path).replaceAll("\\", "/");
    return /\/\.vega-users\/([a-zA-Z0-9_-]{1,100})\/workspace\/\.vega-files\//.exec(normalized)?.[1];
  }
  private async workspaceRoot(owner?: Pick<Session, "ownerId" | "cwd" | "localAgent"> | string): Promise<{ root: string; fs: typeof localFs } | undefined> {
    if (!owner || typeof owner === "string" || owner.localAgent) return undefined;
    if (cloudEnabled() && owner.ownerId) {
      const cloud = cloudFor(owner);
      if (cloud) return { root: join((await cloud.identity()).cwd, ".vega-files"), fs: cloud.fs };
    }
    if (!this.temporary) {
      const wsDir = process.env.VEGA_WORKSPACE_DIR?.trim();
      if (wsDir && owner.cwd) {
        const resolvedWs = resolve(wsDir);
        if (within(resolvedWs, resolve(owner.cwd))) return { root: join(resolvedWs, ".vega-files"), fs: localFs };
      }
    }
    return undefined;
  }
  private async workspaceRootByOwner(ownerId?: string): Promise<{ root: string; fs: typeof localFs } | undefined> {
    if (cloudEnabled() && ownerId) {
      const cloud = cloudFor({ ownerId });
      if (cloud) return { root: join((await cloud.identity()).cwd, ".vega-files"), fs: cloud.fs };
    }
    if (!this.temporary) {
      const wsDir = process.env.VEGA_WORKSPACE_DIR?.trim();
      if (wsDir) return { root: join(resolve(wsDir), ".vega-files"), fs: localFs };
    }
    return undefined;
  }
  private async readSafeFile(fsApi: typeof localFs, root: string, target: string): Promise<Buffer> {
    const st = await fsApi.lstat(target);
    assert(st.isFile() && !st.isSymbolicLink(), "Invalid archive file");
    const realRoot = await fsApi.realpath(root);
    const realTarget = await fsApi.realpath(target);
    assert(within(realRoot, realTarget), "Archive path outside workspace root");
    return Buffer.from(await fsApi.readFile(realTarget));
  }
  async write(owner: Session | string, name: string, data: Uint8Array | string) {
    const dir = this.dir(owner), path = join(dir, name);
    const ws = await this.workspaceRoot(owner);
    if (ws) {
      const rel = relative(resolve(this.root), resolve(path));
      const wsPath = join(ws.root, rel);
      await ws.fs.mkdir(dirname(wsPath), { recursive: true, mode: 0o700 });
      await ws.fs.writeFile(wsPath, data, { mode: 0o600 });
      return wsPath;
    }
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(path, data, { mode: 0o600 });
    return path;
  }
  /** The web address of a file under root or a workspace `.vega-files` directory. */
  url(path: string) {
    const rel = this.archiveRel(path) ?? relative(this.root, path);
    return "/api/files/" + rel.split(sep).map(encodeURIComponent).join("/");
  }
  /** Locate a regular file in the user workspace, `root`, or read-only legacy fallback roots without following symlinks. */
  private async existingFile(path: string, ownerId?: string): Promise<string | undefined> {
    const rel = this.archiveRel(path);
    const ws = rel ? await this.workspaceRootByOwner(ownerId || this.cloudOwnerFromPath(path)) : undefined;
    if (ws && rel) {
      const candidate = resolve(ws.root, rel);
      if (candidate.startsWith(resolve(ws.root) + sep)) {
        const ok = await ws.fs.lstat(candidate).then((file) => file.isFile() && !file.isSymbolicLink(), () => false);
        if (ok) return candidate;
      }
    }
    if (await lstat(path).then((file) => file.isFile(), () => false)) return path;
    if (!this.fallbackRoots.length) return undefined;
    const primary = resolve(this.root), full = resolve(path);
    if (!full.startsWith(primary + sep)) return undefined;
    const primaryRel = relative(primary, full);
    for (const fallback of this.fallbackRoots) {
      const alt = resolve(fallback, primaryRel);
      if (!alt.startsWith(fallback + sep)) continue;
      if (await lstat(alt).then((file) => file.isFile(), () => false)) return alt;
    }
    return undefined;
  }
  private async taskShotUrl(employeeId: string, taskId: string, value: string, ownerId?: string) {
    const link = TASK_SHOT_URL.exec(value), rawName = link ? link[3] : value;
    const som = SOM_SHOT.exec(rawName);
    const name = som ? `${som[1]}.${som[2]}` : rawName;
    if (som) {
      if (link && link[1] === encodeURIComponent(employeeId)) {
        const targetTaskId = link[2] || taskId;
        const cleanPath = join(this.task(employeeId, targetTaskId), name);
        if (await this.existingFile(cleanPath, ownerId)) return this.url(cleanPath) + (link[4] || "");
      } else if (!link) {
        const cleanPath = join(this.task(employeeId, taskId), name);
        if (await this.existingFile(cleanPath, ownerId)) return this.url(cleanPath);
      }
      return;
    }
    if (!TASK_SHOT.test(name) || (link && (link[1] !== encodeURIComponent(employeeId) || link[2] === taskId))) return;
    const path = join(this.task(employeeId, taskId), name);
    if (!await this.existingFile(path, ownerId)) return;
    // An explicit link to another real archive wins. Only fix missing targets using this task's actual file.
    if (link && await this.existingFile(join(this.task(employeeId, link[2]), name), ownerId)) return;
    if (link && await lstat(join(this.task(employeeId, link[2]), name)).then(() => true,
      (e: NodeJS.ErrnoException) => e.code !== "ENOENT" && e.code !== "ENOTDIR")) return;
    return this.url(path) + (link?.[4] || "");
  }
  /** Resolve a task-scoped screenshot/archive/blob image reference into a safe web URL, or undefined if invalid/external. */
  async resolveTaskImageUrl(scope: Pick<Session, "employeeId" | "taskId" | "ownerId">, raw: string): Promise<string | undefined> {
    const value = String(raw || "").trim();
    if (!value || /\s|[\u0000-\u001f\u007f]/.test(value) || value.includes("..")) return undefined;
    const blob = /^(?:\/api\/blobs\/|sqlite:blob\/)(blob-[a-f\d]{32})$/i.exec(value);
    if (blob) return "/api/blobs/" + blob[1];
    if (scope.employeeId && scope.taskId) {
      const resolved = await this.taskShotUrl(scope.employeeId, scope.taskId, value, scope.ownerId);
      if (resolved) return resolved;
    }
    if (/^\/api\/files\/(?:[\w.%-]+\/)*[\w.%-]+\.(?:webp|png|jpe?g)$/i.test(value) && !/(^|\/)\.\.?(\/|$)/.test(value.slice(11))) {
      return value;
    }
    const own = this.own(value);
    if (own && this.mime(own) && await this.existingFile(own, scope.ownerId)) {
      return this.url(own);
    }
    return undefined;
  }
  async resolveTaskScreenshots({ employeeId, taskId, ownerId }: Pick<Session, "employeeId" | "taskId" | "ownerId">, text: string) {
    if (!employeeId || !taskId || !text.includes("![")) return text;
    const urls = new Map<string, Promise<string | undefined>>();
    let fence = "";
    const lines = text.split("\n").map((line) => {
      const mark = /^[ \t]*(`{3,}|~{3,})(.*)/.exec(line);
      if (fence) {
        if (mark && mark[1][0] === fence[0] && mark[1].length >= fence.length && !mark[2].trim()) fence = "";
        return line;
      }
      if (mark) { fence = mark[1]; return line; }
      const matches = [...line.matchAll(INLINE_IMAGE)];
      if (!matches.some((m) => m[3])) return line;
      return Promise.all(matches.map(async ([original, , prefix, dest, end]) => {
        if (!dest) return original;
        const value = dest.startsWith("<") ? dest.slice(1, -1) : dest;
        if (!urls.has(value)) urls.set(value, this.taskShotUrl(employeeId, taskId, value, ownerId));
        const url = await urls.get(value);
        return url ? `${prefix}<${url}>${end}` : original;
      })).then((replacements) => {
        let i = 0;
        return line.replace(INLINE_IMAGE, () => replacements[i++]!);
      });
    });
    return (await Promise.all(lines)).join("\n");
  }
  /** A path under root or a user's workspace `.vega-files` archive, or undefined when outside (an ordinary file). */
  own(path: string) {
    const full = resolve(path);
    const primary = resolve(this.root);
    if (full.startsWith(primary + sep)) return full;
    if (!this.archiveRel(full)) return undefined;
    if (cloudEnabled() && this.cloudOwnerFromPath(full)) return full;
    if (!this.temporary) {
      const wsDir = process.env.VEGA_WORKSPACE_DIR?.trim();
      if (wsDir && full.startsWith(resolve(wsDir) + sep)) return full;
    }
    return undefined;
  }
  /** Absolute path for a web address segment list, kept inside root. */
  fromUrl(parts: string[]) {
    const full = resolve(this.root, ...parts.map(decodeURIComponent));
    assert(full.startsWith(this.root + sep), "Invalid file path");
    return full;
  }
  inside(path: string, dir: string) { return resolve(path).startsWith(dir + sep); }
  readable(session: Session, path: string) {
    const full = this.own(path);
    const rel = full ? this.archiveRel(full) : undefined;
    const scopeRel = relative(resolve(this.root), resolve(this.scope(session)));
    const cloudOwner = full ? this.cloudOwnerFromPath(full) : undefined;
    assert(
      full && rel && (rel === scopeRel || rel.startsWith(scopeRel + sep)) && (!cloudOwner || cloudOwner === session.ownerId),
      "只能读取当前热心市民的存档文件（普通会话只能读本人的存档）",
    );
    return full;
  }
  async read(path: string, ownerId?: string) {
    const cloudOwner = this.cloudOwnerFromPath(path);
    if (cloudOwner) {
      const ws = await this.workspaceRootByOwner(cloudOwner);
      assert(ws, "Invalid workspace archive path");
      return await this.readSafeFile(ws.fs, ws.root, path);
    }
    const rel = this.archiveRel(path);
    if (rel) {
      const ws = await this.workspaceRootByOwner(ownerId);
      if (ws) {
        const candidate = resolve(ws.root, rel);
        if (candidate.startsWith(resolve(ws.root) + sep)) {
          try { return await this.readSafeFile(ws.fs, ws.root, candidate); }
          catch (error: any) {
            if (error?.code !== "ENOENT" && error?.code !== "ENOTDIR") throw error;
          }
        }
      }
    }
    try {
      return await readFile(path);
    } catch (error: any) {
      if ((error?.code !== "ENOENT" && error?.code !== "ENOTDIR") || !this.fallbackRoots.length) throw error;
      const primary = resolve(this.root), full = resolve(path);
      if (full.startsWith(primary + sep)) {
        const primaryRel = relative(primary, full);
        for (const fallback of this.fallbackRoots) {
          const alt = resolve(fallback, primaryRel);
          if (!alt.startsWith(fallback + sep)) continue;
          if (await lstat(alt).then((file) => file.isFile(), () => false)) return await readFile(alt);
        }
      }
      throw error;
    }
  }
  /** A message attachment saved for a run (attachments.ts): read like an ordinary file, not as an archive record. */
  attachment(path: string) {
    const rel = this.archiveRel(path) ?? relative(this.root, path);
    return rel.split(sep).includes("attachments");
  }
  mime(path: string) { return IMAGE_TYPES[extname(path).toLowerCase()]; }
  async remove(dir: string, ownerId?: string) {
    assert(this.inside(dir, this.root), "Invalid file directory");
    const rel = relative(resolve(this.root), resolve(dir));
    await rm(dir, { recursive: true, force: true });
    const ws = await this.workspaceRootByOwner(ownerId);
    if (ws && rel && !rel.startsWith("..")) {
      const target = resolve(ws.root, rel);
      if (target.startsWith(resolve(ws.root) + sep)) {
        await ws.fs.rm(target, { recursive: true, force: true }).catch(() => {});
      }
    }
  }
  /** Copy a directory (a forked session's files), if it exists. */
  async copy(from: string, to: string, ownerId?: string) {
    assert(this.inside(from, this.root) && this.inside(to, this.root), "Invalid file directory");
    await cp(from, to, { recursive: true }).catch((e) => { if (e.code !== "ENOENT") throw e; });
    const ws = await this.workspaceRootByOwner(ownerId);
    if (ws) {
      const relFrom = relative(resolve(this.root), resolve(from));
      const relTo = relative(resolve(this.root), resolve(to));
      const wsFrom = resolve(ws.root, relFrom), wsTo = resolve(ws.root, relTo);
      if (wsFrom.startsWith(resolve(ws.root) + sep) && wsTo.startsWith(resolve(ws.root) + sep)) {
        await ws.fs.mkdir(dirname(wsTo), { recursive: true, mode: 0o700 }).catch(() => {});
        await ws.fs.cp(wsFrom, wsTo, { recursive: true }).catch((e: any) => { if (e?.code !== "ENOENT") throw e; });
      }
    }
  }
}
