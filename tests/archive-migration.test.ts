import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { migrateDataArchives } from "../server/core/archive-migration";

test("startup merges historical archives once without replacing new files or copying keys", async t => {
  const root = await mkdtemp(join(tmpdir(), "archive-migration-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const src = join(root, "old"), dst = join(root, "new"), rel = join("employees", "e1", "t1");
  await migrateDataArchives(dst, src);
  for (const base of [src, dst]) await mkdir(join(base, rel), { recursive: true });
  await migrateDataArchives(dst, src); // empty tree must not mark the migration complete
  await mkdir(join(src, "keys"));
  await writeFile(join(src, "keys", "tmp"), "skip");
  await writeFile(join(src, rel, "shot.jpg"), "legacy");
  await writeFile(join(src, rel, "other.png"), "old");
  await writeFile(join(dst, rel, "other.png"), "new");
  await writeFile(join(dst, rel, "shot.jpg" + ".unused"), "unrelated");
  await Promise.all([migrateDataArchives(dst, src), migrateDataArchives(dst, src)]);
  assert.equal(await readFile(join(dst, rel, "shot.jpg"), "utf8"), "legacy");
  assert.equal(await readFile(join(dst, rel, "other.png"), "utf8"), "new");
  assert.equal(await readFile(join(src, rel, "shot.jpg"), "utf8"), "legacy");
  await assert.rejects(readFile(join(dst, "keys", "tmp")), { code: "ENOENT" });
  await rm(join(dst, rel, "shot.jpg"));
  await migrateDataArchives(dst, src);
  await assert.rejects(readFile(join(dst, rel, "shot.jpg")), { code: "ENOENT" });
});
