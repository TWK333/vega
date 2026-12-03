import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { containerPath, inspectContainer } from "../server/core/container-directory";
import type { User } from "../server/core/auth";

test("container listing is admin-only and rejects protected or ambiguous paths", async () => {
  for (const path of ["relative", "/data/../proc", "/dev/fd", "/sys", "/etc/.private", "/data/files/keys", "/bad\\name"]) assert.throws(() => containerPath(path));
  assert.equal(containerPath("/data/files/"), "/data/files");
  for (const role of ["operator", "viewer"]) await assert.rejects(inspectContainer({ role } as User, "/", "/data/files"), {statusCode:403});
});

test("container inspection lists metadata only and never follows a symlink", {skip:process.platform !== "linux"}, async t => {
  const root = await mkdtemp(join(tmpdir(), "container-dir-")), admin = {role:"admin"} as User;
  const prev = process.env.VEGA_CLOUD_ISOLATION;
  t.after(async () => { if (prev === undefined) delete process.env.VEGA_CLOUD_ISOLATION; else process.env.VEGA_CLOUD_ISOLATION = prev; await rm(root,{recursive:true,force:true}); });
  delete process.env.VEGA_CLOUD_ISOLATION;
  await assert.rejects(inspectContainer(admin, root, root), {statusCode:403});
  process.env.VEGA_CLOUD_ISOLATION = "1";
  await writeFile(join(root, "test.txt"), "secret fixture"); await symlink("/proc", join(root,"link"));
  const listing = await inspectContainer(admin, root, root);
  assert.equal(listing.items.length, 2); assert.equal(listing.items.find(e => e.name === "link")?.accessible, false);
  assert(!JSON.stringify(listing).includes("secret fixture"));
  await assert.rejects(inspectContainer(admin, join(root, "link/self"), root), {statusCode:403});
});
