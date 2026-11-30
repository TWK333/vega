import * as filesystem from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { cloudRequest } from "../../shared/cloud-wire.mjs";
import type { Session } from "./store";

export type CloudIdentity = { owner: string; uid: number; name: string; home: string; cwd: string; tmp: string };
export const cloudEnabled = () => process.env.VEGA_CLOUD_ISOLATION === "1";
const socketPath = () => process.env.VEGA_CLOUD_SOCKET || "/run/vega/cloud.sock";
export const cloudHealthy = () => cloudRequest(socketPath(), { kind: "health" });
const identities = new Map<string, Promise<CloudIdentity>>();
const rootCwds = new Map<string, Promise<string>>();
const methods = ["access", "readFile", "writeFile", "stat", "lstat", "mkdir", "rm", "realpath", "rename", "unlink", "chmod", "readdir", "cp", "mkdtemp", "readlink"];
function entry(value: any) {
  return { ...value, isFile: () => value.file, isDirectory: () => value.directory, isSymbolicLink: () => value.symlink };
}
export function within(root: string, path: string) {
  const part = relative(root, path);
  return part === "" || (part !== ".." && !part.startsWith(".." + sep) && !isAbsolute(part));
}

/** Files and commands never fall back to the service UID when the Docker executor fails. */
export class CloudRuntime {
  fs: typeof filesystem;
  constructor(readonly owner: string) {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(owner || "")) throw Error("云端执行缺少所属用户；请先确认历史会话或热心市民归属哪个账号");
    this.fs = Object.fromEntries(methods.map((method) => [method, async (...args: unknown[]) => {
      const value: any = await cloudRequest(socketPath(), { kind: "fs", owner, method, args });
      if (method === "stat" || method === "lstat") return entry(value);
      if (method === "readdir" && (args[1] as any)?.withFileTypes) return value.map(entry);
      return value;
    }])) as unknown as typeof filesystem;
  }
  signal(pid: number, signal: number | NodeJS.Signals) {
    return cloudRequest(socketPath(), { kind: "fs", owner: this.owner, method: "signal", args: [pid, signal] });
  }
  identity() {
    const key = socketPath() + ":" + this.owner;
    let pending = identities.get(key);
    if (!pending) {
      pending = cloudRequest(socketPath(), { kind: "ensure", owner: this.owner }) as Promise<CloudIdentity>;
      identities.set(key, pending);
      pending.catch(() => identities.delete(key));
    }
    return pending;
  }
  async cwd(input?: string) {
    const identity = await this.identity(), path = resolve(identity.cwd, input || ".");
    if (!within(identity.cwd, path)) throw Error("云端工作目录必须位于当前用户的私有工作区；旧公共目录需管理员确认归属后迁移");
    const actual = await this.fs.realpath(path);
    if (!within(identity.cwd, actual) || !(await this.fs.stat(actual)).isDirectory()) throw Error("云端工作目录越界或不存在");
    return actual;
  }
  rootCwd() {
    const key = socketPath() + ":" + this.owner;
    let pending = rootCwds.get(key);
    if (!pending) {
      pending = this.cwd();
      rootCwds.set(key, pending);
      pending.catch(() => rootCwds.delete(key));
    }
    return pending;
  }
  /** 在用户私有工作区内逐级创建子目录，拒绝链接与越界路径；用于新建 bot 等隔离目录。 */
  async ensureDir(rel: string) {
    const identity = await this.identity();
    const parts = rel.split("/").filter(Boolean);
    if (!parts.length || parts.some((part) => part === "." || part === ".." || part.includes("\\")))
      throw Error("云端工作目录路径无效");
    let current = identity.cwd;
    for (const part of parts) {
      current = resolve(current, part);
      if (!within(identity.cwd, current)) throw Error("云端工作目录越界");
      let info: any;
      try {
        info = await this.fs.lstat(current);
      } catch (error: any) {
        if (error?.code !== "ENOENT") throw error;
      }
      if (!info) {
        try { await this.fs.mkdir(current, { mode: 0o700 }); }
        catch (error: any) { if (error?.code !== "EEXIST") throw error; }
        info = await this.fs.lstat(current);
      }
      if (info.isSymbolicLink() || !info.isDirectory()) throw Error("云端工作目录越界或不存在");
    }
    return this.cwd(current);
  }
  launch(command: string, args: string[], cwd: string, env: Record<string, string> = {}, pipes = false) {
    return {
      command: process.execPath,
      args: [process.env.VEGA_CLOUD_EXEC || "/app/docker/cloud-exec.mjs"],
      cwd: "/",
      env: { PATH: process.env.PATH || "", VEGA_CLOUD_SOCKET: socketPath(),
        VEGA_CLOUD_REQUEST: JSON.stringify({ kind: "exec", owner: this.owner, command, args, cwd, env, pipes }) },
    };
  }
}
export function cloudFor(session: Pick<Session, "ownerId" | "localAgent">): CloudRuntime | undefined {
  if (!cloudEnabled() || session.localAgent) return;
  return new CloudRuntime(session.ownerId || "");
}
