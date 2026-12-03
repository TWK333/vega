import { constants } from "node:fs";
import { open, opendir, lstat } from "node:fs/promises";
import { hostname } from "node:os";
import { posix } from "node:path";
import { AuthError, check, type User } from "./auth";
import { cloudEnabled } from "./cloud";

const blocked = (path: string) => /^\/(?:proc|sys|dev|run|root)(?:\/|$)/.test(path) || path.split("/").some(p => p.startsWith(".") || p === "keys");
export function containerPath(raw: string) {
  check(raw.startsWith("/") && raw.length <= 4096 && !/[\\\x00-\x1f\x7f]/.test(raw) && !raw.split("/").some(p => p === "." || p === ".."), 400, "请输入容器内的绝对路径");
  const path = posix.resolve(raw);
  check(!blocked(path), 403, "受保护的目录");
  return path;
}

export async function inspectContainer(user: User, raw: string, archiveRoot: string) {
  check(user.role === "admin", 403, "仅管理员可查看容器目录");
  check(process.platform === "linux" && cloudEnabled(), 403, "仅容器隔离模式可用");
  const path = containerPath(raw), parts = path.split("/").filter(Boolean);
  const flags = constants.O_DIRECTORY | constants.O_NOFOLLOW | constants.O_RDONLY;
  // Pin each traversed directory; a concurrently replaced symlink must never redirect inspection.
  let fd = await open("/", flags);
  try {
    const entry = async (base: string, name: string) => {
      const absolute = posix.join(base, name);
      const st = await lstat(`/proc/self/fd/${fd.fd}/${name}`);
      const kind = st.isDirectory() ? "dir" : st.isFile() ? "file" : st.isSymbolicLink() ? "link" : "special";
      return { name, path: absolute, kind, accessible: kind === "dir" && !blocked(absolute), size: st.size, mode: (st.mode & 0o7777).toString(8), uid: st.uid, gid: st.gid };
    };
    const context = { path, archiveRoot, instance: hostname() };
    for (const [i, part] of parts.entries()) {
      if (i === parts.length - 1) {
        const item = await entry(posix.dirname(path), part);
        if (item.kind !== "dir") return { ...context, items: [item], truncated: false };
      }
      const next = await open(`/proc/self/fd/${fd.fd}/${part}`, flags);
      await fd.close(); fd = next;
    }
    const items = []; let truncated = false;
    for await (const item of await opendir(`/proc/self/fd/${fd.fd}`)) {
      if (items.length === 500) { truncated = true; break; }
      try { items.push(await entry(path, item.name)); } catch (e: any) { if (e.code !== "ENOENT") throw e; }
    }
    items.sort((a, b) => Number(b.kind === "dir") - Number(a.kind === "dir") || a.name.localeCompare(b.name));
    return { ...context, items, truncated };
  } catch (e: any) {
    if (e.code === "ENOENT") throw new AuthError(404, "当前实例没有这个路径");
    if (["EACCES", "EPERM", "ELOOP", "ENOTDIR"].includes(e.code)) throw new AuthError(403, "服务账号不能进入此路径（无权限、非目录或符号链接）");
    throw e;
  } finally { await fd.close(); }
}
