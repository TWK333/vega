import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, link, lstat, mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve, sep } from "node:path";

const stat = (path: string) => lstat(path, { bigint: true }).catch((e: NodeJS.ErrnoException) => {
  if (e.code !== "ENOENT") throw e;
  return undefined;
});

/** Copy service-owned archives, never temporary keys, links or devices. Leave the source intact. */
export async function migrateDataArchives(target: string, source = "/data/files") {
  source = resolve(source); target = resolve(target);
  if (source === target) return;
  const src = await stat(source);
  if (!src) return;
  if (!src.isDirectory() || target.startsWith(source + sep) || source.startsWith(target + sep)) throw Error("Unsafe archive migration roots");
  const dir = async (path: string) => {
    await mkdir(path, { recursive: true, mode: 0o700 });
    const st = await lstat(path, { bigint: true });
    if (!st.isDirectory()) throw Error("Unsafe archive migration directory");
    return st;
  };
  const dst = await dir(target);
  if (dst.dev === src.dev && dst.ino === src.ino) return;
  // Different Pods may have distinct /data volumes but share the destination.
  const marker = join(target, `.data-archives-v1-${src.dev}-${src.ino}.done`);
  if (await stat(marker)) return;
  let found = false;
  async function merge(from: string, to: string) {
    await dir(to);
    for (const item of await readdir(from, { withFileTypes: true })) {
      const a = join(from, item.name), b = join(to, item.name);
      if (item.isDirectory()) { await merge(a, b); continue; }
      if (!item.isFile()) continue;
      found = true;
      const existing = await stat(b);
      if (existing?.isFile()) continue;
      if (existing) throw Error("Conflicting archive migration entry");
      // Publish only complete files; concurrent starters must never overwrite the winner.
      const tmp = join(to, `.archive-copy-${randomUUID()}`);
      try {
        await copyFile(a, tmp, constants.COPYFILE_EXCL);
        await link(tmp, b).catch(async (e: NodeJS.ErrnoException) => {
          if (e.code !== "EEXIST" || !(await stat(b))?.isFile()) throw e;
        });
      } finally { await rm(tmp, { force: true }); }
    }
  }
  for (const tree of ["employees", "users", "views"]) {
    const from = join(source, tree);
    if ((await stat(from))?.isDirectory()) await merge(from, join(target, tree));
  }
  if (found) await writeFile(marker, "", { mode: 0o600, flag: "wx" }).catch((e: NodeJS.ErrnoException) => {
    if (e.code !== "EEXIST") throw e;
  });
}
