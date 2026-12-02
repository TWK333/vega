import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { unzipSync } from "fflate";
import { Auth, type User } from "../server/core/auth";
import { deleteUserPreview, listUserPreviews, materializePreview, zipUserPreview } from "../server/core/previews";
import { Store } from "../server/core/store";
import { sleep } from "../server/core/util";
import {
  classifyFile,
  createWorkspaceFile,
  createWorkspaceFolder,
  createWorkspaceZip,
  deleteWorkspaceEntries,
  listWorkspaceDir,
  moveOrCopyWorkspaceEntries,
  normalizeRelPath,
  readWorkspaceDownload,
  readWorkspaceText,
  renameWorkspaceEntry,
  resolveWorkspace,
  runStartupWorkspaceMigrationOnce,
  runWorkspaceMigration,
  saveWorkspaceText,
  searchWorkspace,
  uploadWorkspaceFiles,
  validateEntryName,
} from "../server/core/workspace-files";

const operatorUser: User = {
  id: "u_alice",
  username: "alice",
  role: "operator",
  disabled: false,
  createdAt: Date.now(),
  lastLogin: Date.now(),
};

const viewerUser: User = {
  id: "u_bob",
  username: "bob",
  role: "viewer",
  disabled: false,
  createdAt: Date.now(),
  lastLogin: Date.now(),
};

test("workspace-files: path normalization and filename validation reject traversal and illegal chars", () => {
  assert.equal(normalizeRelPath(""), "");
  assert.equal(normalizeRelPath("/docs/sub/"), "docs/sub");
  for (const bad of ["..", "a/../b", "../secret", "a\\b", "a\0b", "C:/Windows"]) {
    assert.throws(() => normalizeRelPath(bad), bad);
  }
  assert.equal(validateEntryName("  项目报告.md  "), "项目报告.md");
  for (const bad of ["", "   ", ".", "..", "a/b", "a\\b", "a:b", "a*b", "bad\nname"]) {
    assert.throws(() => validateEntryName(bad), JSON.stringify(bad));
  }
  assert.equal(classifyFile("photo.png", "file").inlinePreview, true);
  assert.equal(classifyFile("xss.svg", "file").inlinePreview, false);
  assert.equal(classifyFile("index.html", "file").inlinePreview, false);
  assert.equal(classifyFile("notes.md", "file").editable, true);
});

test("workspace-files: full CRUD, folder upload, move/copy, search, zip export, and employee shortcuts", async (t) => {
  const root = await fs.mkdtemp(join(tmpdir(), "vega-ws-files-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const botDir = join(root, "bots", "e_dev01");
  await fs.mkdir(botDir, { recursive: true });
  await fs.writeFile(join(root, ".secret-env"), "TOKEN=1");
  await fs.mkdir(join(root, "node_modules", "pkg"), { recursive: true });
  await fs.writeFile(join(root, "node_modules", "pkg", "needle.txt"), "skip me");

  const ctx = await resolveWorkspace(operatorUser, {
    root,
    isolated: true,
    employees: [{ id: "e_dev01", name: "研发助手", cwd: botDir }],
  });

  // 1. Listing hides dotfiles by default and surfaces employee shortcuts
  const initial = await listWorkspaceDir(ctx, "");
  assert.equal(initial.isolated, true);
  assert.equal(initial.readonly, false);
  assert.equal(initial.shortcuts.length, 1);
  assert.equal(initial.shortcuts[0]!.name, "研发助手");
  assert.equal(initial.shortcuts[0]!.path, "bots/e_dev01");
  assert(!initial.items.some((i) => i.name === ".secret-env"));
  assert.equal(initial.stats.hiddenCount, 1);

  const withHidden = await listWorkspaceDir(ctx, "", { showHidden: true });
  assert(withHidden.items.some((i) => i.name === ".secret-env" && i.hidden));

  const botsList = await listWorkspaceDir(ctx, "bots");
  assert.equal(botsList.items[0]?.employeeName, "研发助手");

  // 2. Create folder & file, read & save text
  const docs = await createWorkspaceFolder(ctx, "", "docs");
  assert.equal(docs?.kind, "dir");
  assert.equal(docs?.path, "docs");
  await assert.rejects(() => createWorkspaceFolder(ctx, "", "docs"), { statusCode: 409 });

  const note = await createWorkspaceFile(ctx, "docs", "readme.md", "# Hello\n");
  assert.equal(note?.path, "docs/readme.md");
  const read1 = await readWorkspaceText(ctx, "docs/readme.md");
  assert.equal(read1.content, "# Hello\n");
  assert.equal(read1.binary, false);
  assert.equal(read1.editable, true);

  await saveWorkspaceText(ctx, "docs/readme.md", "# Updated\nLine 2\n");
  const read2 = await readWorkspaceText(ctx, "docs/readme.md");
  assert.equal(read2.content, "# Updated\nLine 2\n");

  // 3. Upload single file with conflict auto-rename + nested folder upload
  const pngStub = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01, 0x02]);
  const up1 = await uploadWorkspaceFiles(ctx, "docs", [
    { name: "logo.png", data: pngStub.toString("base64") },
    { name: "logo.png", data: pngStub.toString("base64") },
    { name: "deep.txt", relPath: "nested/sub/deep.txt", data: Buffer.from("deep content").toString("base64") },
    { name: "page.html", data: Buffer.from("<script>alert(1)</script>").toString("base64") },
  ]);
  assert.equal(up1.uploaded.length, 4);
  assert.equal(up1.uploaded[0]!.name, "logo.png");
  assert.equal(up1.uploaded[1]!.name, "logo (1).png");
  assert.equal(up1.uploaded[2]!.path, "docs/nested/sub/deep.txt");

  // Binary detection on PNG
  const binRead = await readWorkspaceText(ctx, "docs/logo.png");
  assert.equal(binRead.binary, true);
  assert.equal(binRead.editable, false);

  // Download inline safety: PNG inline allowed, HTML forced attachment
  const pngDl = await readWorkspaceDownload(ctx, "docs/logo.png", true);
  assert.equal(pngDl.inline, true);
  assert.equal(pngDl.mime, "image/png");
  const htmlDl = await readWorkspaceDownload(ctx, "docs/page.html", true);
  assert.equal(htmlDl.inline, false);
  assert.equal(htmlDl.mime, "application/octet-stream");

  // 4. Rename, copy, move, and self-move guard
  const renamed = await renameWorkspaceEntry(ctx, "docs/logo (1).png", "banner.png");
  assert.equal(renamed?.path, "docs/banner.png");

  await createWorkspaceFolder(ctx, "", "archive");
  const copied = await moveOrCopyWorkspaceEntries(ctx, ["docs/readme.md"], "docs", { copy: true });
  assert.equal(copied.items[0]?.name, "readme - 副本.md");

  await moveOrCopyWorkspaceEntries(ctx, ["docs/banner.png"], "archive", { copy: false });
  const archiveList = await listWorkspaceDir(ctx, "archive");
  assert(archiveList.items.some((i) => i.name === "banner.png"));

  await assert.rejects(
    () => moveOrCopyWorkspaceEntries(ctx, ["docs"], "docs/nested", { copy: false }),
    { statusCode: 400 },
  );

  // 5. Search skips node_modules and finds nested files + employee folder names
  const foundDeep = await searchWorkspace(ctx, "deep", "");
  assert.equal(foundDeep.items.length, 1);
  assert.equal(foundDeep.items[0]!.path, "docs/nested/sub/deep.txt");

  const skippedNodeModules = await searchWorkspace(ctx, "needle", "");
  assert.equal(skippedNodeModules.items.length, 0);

  const foundBot = await searchWorkspace(ctx, "研发助手", "");
  assert(foundBot.items.some((i) => i.path === "bots/e_dev01"));

  // 6. ZIP archive export
  const zip = await createWorkspaceZip(ctx, ["docs", "archive/banner.png"]);
  const unpacked = unzipSync(new Uint8Array(zip.data));
  assert("docs/readme.md" in unpacked);
  assert("docs/nested/sub/deep.txt" in unpacked);
  assert("banner.png" in unpacked);
  assert.equal(Buffer.from(unpacked["docs/nested/sub/deep.txt"]!).toString("utf8"), "deep content");

  // 7. Delete and root deletion guard
  await assert.rejects(() => deleteWorkspaceEntries(ctx, [""]), { statusCode: 400 });
  const del = await deleteWorkspaceEntries(ctx, ["archive"]);
  assert.deepEqual(del.deleted, ["archive"]);
  await assert.rejects(() => listWorkspaceDir(ctx, "archive"), { statusCode: 404 });
});

test("workspace-files: viewer role is strictly read-only", async (t) => {
  const root = await fs.mkdtemp(join(tmpdir(), "vega-ws-viewer-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(join(root, "hello.txt"), "hi");

  const ctx = await resolveWorkspace(viewerUser, { root });
  assert.equal(ctx.readonly, true);

  // Read operations succeed
  const listed = await listWorkspaceDir(ctx, "");
  assert.equal(listed.items.length, 1);
  const text = await readWorkspaceText(ctx, "hello.txt");
  assert.equal(text.content, "hi");
  assert.equal(text.editable, false);
  const dl = await readWorkspaceDownload(ctx, "hello.txt");
  assert.equal(dl.data.toString("utf8"), "hi");
  const zip = await createWorkspaceZip(ctx, ["hello.txt"]);
  assert(zip.data.length > 0);

  // Write operations fail with 403
  await assert.rejects(() => createWorkspaceFolder(ctx, "", "dir"), { statusCode: 403 });
  await assert.rejects(() => createWorkspaceFile(ctx, "", "new.txt", "x"), { statusCode: 403 });
  await assert.rejects(() => saveWorkspaceText(ctx, "hello.txt", "changed"), { statusCode: 403 });
  await assert.rejects(() => uploadWorkspaceFiles(ctx, "", [{ name: "a.txt", data: Buffer.from("a").toString("base64") }]), { statusCode: 403 });
  await assert.rejects(() => renameWorkspaceEntry(ctx, "hello.txt", "b.txt"), { statusCode: 403 });
  await assert.rejects(() => moveOrCopyWorkspaceEntries(ctx, ["hello.txt"], "", { copy: true }), { statusCode: 403 });
  await assert.rejects(() => deleteWorkspaceEntries(ctx, ["hello.txt"]), { statusCode: 403 });
});

test("workspace-files: escaping symlinks cannot be read or downloaded", async (t) => {
  const outer = await fs.mkdtemp(join(tmpdir(), "vega-ws-outer-"));
  const root = join(outer, "workspace");
  await fs.mkdir(root, { recursive: true });
  await fs.writeFile(join(outer, "secret.txt"), "top-secret");
  t.after(() => fs.rm(outer, { recursive: true, force: true }));

  const linkPath = join(root, "escape.txt");
  try {
    await fs.symlink(join(outer, "secret.txt"), linkPath);
  } catch {
    // Windows without Developer Mode / admin privileges may refuse file symlinks; skip gracefully.
    return;
  }

  const ctx = await resolveWorkspace(operatorUser, { root });
  const listed = await listWorkspaceDir(ctx, "");
  const sym = listed.items.find((i) => i.name === "escape.txt");
  assert.equal(sym?.kind, "symlink");
  assert.equal(sym?.previewable, false);

  await assert.rejects(() => readWorkspaceText(ctx, "escape.txt"), { statusCode: 403 });
  await assert.rejects(() => readWorkspaceDownload(ctx, "escape.txt"), { statusCode: 403 });
  // Deleting the symlink itself removes only the link, never the target file.
  await deleteWorkspaceEntries(ctx, ["escape.txt"]);
  assert.equal(await fs.readFile(join(outer, "secret.txt"), "utf8"), "top-secret");
});

test("workspace-files: missing bot dirs self-heal on list, chains get readable labels, and standardized migration cleans legacy dirs", async (t) => {
  const outer = await fs.mkdtemp(join(tmpdir(), "vega-ws-migrate-"));
  const root = join(outer, "workspace");
  const homeDir = join(outer, "home");
  await fs.mkdir(root, { recursive: true });
  await fs.mkdir(join(homeDir, "Downloads"), { recursive: true });
  await fs.writeFile(join(homeDir, "Downloads", "invoice.pdf"), "pdf-bytes");
  await fs.writeFile(join(root, "loose-note.txt"), "old root note");
  t.after(() => fs.rm(outer, { recursive: true, force: true }));

  const adminUser: User = { ...operatorUser, id: "u_admin", username: "admin", role: "admin" };
  const botDir = join(root, "bots", "e_chen");
  // Notice: botDir does NOT exist on disk yet (simulating recreated /workspace with persisted DB)!
  const ctx = await resolveWorkspace(adminUser, {
    root,
    homeDir,
    isolated: true,
    employees: [
      {
        id: "e_chen",
        name: "热心市民小陈",
        cwd: botDir,
        tasks: [{ id: "t_01", title: "重构网盘文件管理", workspaceId: "t_01" }],
      },
    ],
  });

  // 1. Listing root auto-heals missing bots/e_chen so clicking the shortcut never 404s
  const listed = await listWorkspaceDir(ctx, "");
  assert(listed.items.some((i) => i.name === "bots" && i.employeeName === "热心市民工作区"));
  assert.equal(listed.shortcuts.length, 1);
  assert.equal(listed.shortcuts[0]!.path, "bots/e_chen");
  const botListed = await listWorkspaceDir(ctx, "bots/e_chen");
  assert.equal(botListed.path, "bots/e_chen");

  // Task-chain folder gets human-readable task title label
  await fs.mkdir(join(botDir, "chains", "t_01"), { recursive: true });
  const chainsListed = await listWorkspaceDir(ctx, "bots/e_chen/chains");
  assert.equal(chainsListed.items[0]?.employeeName, "重构网盘文件管理");

  // 3. Standardized migration moves ~/Downloads -> downloads/, runs legacy cloud migrator, organizes loose root -> legacy/, creates shared/
  let migratedOwner = "";
  const receipt = await runWorkspaceMigration(ctx, adminUser, {
    migrateLegacyCloud: true,
    targetUserId: adminUser.id,
    organizeRoot: true,
    legacyMigrator: async (owner) => {
      migratedOwner = owner;
      return {
        owner,
        movedWorkspace: [{ from: "old-repo", to: "legacy/old-repo" }],
        movedDownloads: [{ from: "report.xlsx", to: "downloads/report.xlsx" }],
      };
    },
  });
  assert.equal(migratedOwner, adminUser.id);
  assert.equal(receipt.migratedHomeDownloads.length, 1);
  assert.equal(receipt.migratedLegacyWorkspace.length, 1);
  assert.equal(receipt.migratedLegacyDownloads.length, 1);
  assert.equal(receipt.organizedRoot.length, 1);

  assert.equal(await fs.readFile(join(root, "downloads", "invoice.pdf"), "utf8"), "pdf-bytes");
  assert.equal(await fs.readFile(join(root, "legacy", "loose-note.txt"), "utf8"), "old root note");
  assert.equal((await fs.stat(join(botDir, "shared"))).isDirectory(), true);
  await assert.rejects(() => fs.stat(join(homeDir, "Downloads")), { code: "ENOENT" });

  // Viewer cannot run migration
  const viewerCtx = await resolveWorkspace(viewerUser, { root, homeDir, isolated: true });
  await assert.rejects(() => runWorkspaceMigration(viewerCtx, viewerUser), { statusCode: 403 });
});

test("workspace-files: startup one-time auto-migration runs strictly once before schedulers start", async (t) => {
  const outer = await fs.mkdtemp(join(tmpdir(), "vega-ws-startup-"));
  const adminRoot = join(outer, "admin", "workspace");
  const adminHome = join(outer, "admin", "home");
  const opRoot = join(outer, "op", "workspace");
  const opHome = join(outer, "op", "home");
  await fs.mkdir(adminRoot, { recursive: true });
  await fs.mkdir(join(adminHome, "Downloads"), { recursive: true });
  await fs.writeFile(join(adminHome, "Downloads", "a.txt"), "admin-dl");
  await fs.mkdir(opRoot, { recursive: true });
  await fs.mkdir(join(opHome, "Downloads"), { recursive: true });
  await fs.writeFile(join(opHome, "Downloads", "b.txt"), "op-dl");

  const store = await Store.open(":memory:");
  t.after(async () => {
    await store.close();
    await fs.rm(outer, { recursive: true, force: true });
  });

  const auth = new Auth(store, "startup-migration-token-123456");
  const admin = (await auth.setup({ setupToken: "startup-migration-token-123456", username: "admin", password: "startup-password-123" })).principal.user;
  const op = await auth.add({ username: "operator", password: "startup-password-123", role: "operator" });
  await auth.add({ username: "viewer", password: "startup-password-123", role: "viewer" });

  let legacyMigrateCalls = 0;
  const mockEngine = {
    employee: {
      async all() {
        return [
          { profile: async () => ({ id: "default", name: "热心市民小陈", ownerId: admin.id, cwd: join(adminRoot, "bots", "default") }) },
          { profile: async () => ({ id: "e_op1", name: "助手一号", ownerId: op.id, cwd: join(opRoot, "bots", "e_op1") }) },
        ];
      },
    },
  };

  const resolveForUser = async (user: User, employees: any[]) =>
    resolveWorkspace(user, {
      root: user.id === admin.id ? adminRoot : opRoot,
      homeDir: user.id === admin.id ? adminHome : opHome,
      isolated: true,
      employees,
    });

  const first = await runStartupWorkspaceMigrationOnce(store, mockEngine, {
    cloudMode: true,
    legacyScanner: async () => ({
      supported: true,
      workspace: [{ name: "old-proj", kind: "dir", size: 0, mtimeMs: 1 }],
      downloads: [{ name: "old.zip", kind: "file", size: 10, mtimeMs: 1 }],
    }),
    legacyMigrator: async (owner) => {
      legacyMigrateCalls++;
      assert.equal(owner, admin.id);
      return {
        owner,
        movedWorkspace: [{ from: "old-proj", to: "legacy/old-proj" }],
        movedDownloads: [{ from: "old.zip", to: "downloads/old.zip" }],
      };
    },
    resolveForUser,
  });

  assert.equal(first.ran, true);
  assert.equal(first.adminId, admin.id);
  assert.equal(first.usersProcessed, 2);
  assert.equal(first.ensuredBots, 2);
  assert.equal(first.migratedHomeDownloads, 2);
  assert.equal(first.migratedLegacyWorkspace, 1);
  assert.equal(first.migratedLegacyDownloads, 1);
  assert.equal(legacyMigrateCalls, 1);
  assert.equal(await fs.readFile(join(adminRoot, "downloads", "a.txt"), "utf8"), "admin-dl");
  assert.equal(await fs.readFile(join(opRoot, "downloads", "b.txt"), "utf8"), "op-dl");
  assert.equal((await fs.stat(join(adminRoot, "bots", "default", "shared"))).isDirectory(), true);
  assert.equal((await fs.stat(join(opRoot, "bots", "e_op1", "shared"))).isDirectory(), true);

  // Second boot skips completely without scanning or migrating again
  const second = await runStartupWorkspaceMigrationOnce(store, mockEngine, {
    cloudMode: true,
    legacyScanner: async () => { throw Error("should not scan again"); },
    legacyMigrator: async () => { throw Error("should not migrate again"); },
    resolveForUser,
  });
  assert.deepEqual(second, { ran: false, skipped: "already-migrated" });

  // Verify application.ts strictly awaits startup migration BEFORE starting any scheduler
  const appSource = await fs.readFile("server/core/application.ts", "utf8");
  const migIdx = appSource.indexOf("await runStartupWorkspaceMigrationOnce(store, engine)");
  const empStartIdx = appSource.indexOf("await engine.employee.start()");
  const thoughtsStartIdx = appSource.indexOf("await engine.thoughts.start()");
  assert(migIdx > 0 && empStartIdx > migIdx && thoughtsStartIdx > empStartIdx, "migration must complete strictly before schedulers start");
});

test("workspace previews: per-user listing, ZIP export, deletion, and strict owner isolation", async (t) => {
  const dir = await fs.mkdtemp(join(tmpdir(), "vega-ws-previews-"));
  const store = await Store.open(join(dir, "previews.db"));
  t.after(async () => {
    await store.close();
    await fs.rm(dir, { recursive: true, force: true });
  });

  const pvAliceV1 = await materializePreview(store, {
    employeeId: "e_a",
    taskId: "t_a",
    ownerId: "u_alice",
    collected: {
      title: "季度营收看板",
      entry: "index.html",
      totalBytes: 24,
      files: [
        { relPath: "index.html", data: Buffer.from("<h1>Dashboard v1</h1>") },
        { relPath: "app.js", data: Buffer.from("console.log(1)") },
      ],
    },
  });
  await sleep(5);
  const pvAliceV2 = await materializePreview(store, {
    employeeId: "e_a",
    taskId: "t_a_followup",
    ownerId: "u_alice",
    collected: {
      title: "季度营收看板（14页）",
      entry: "index.html",
      totalBytes: 30,
      files: [
        { relPath: "index.html", data: Buffer.from("<h1>Dashboard v2</h1>") },
        { relPath: "app.js", data: Buffer.from("console.log(2)") },
      ],
    },
  });
  const pvBob = await materializePreview(store, {
    employeeId: "e_b",
    taskId: "t_b",
    ownerId: "u_bob",
    collected: {
      title: "Bob Private",
      entry: "index.html",
      totalBytes: 10,
      files: [{ relPath: "index.html", data: Buffer.from("<h1>B</h1>") }],
    },
  });

  const aliceList = await listUserPreviews(store, "u_alice", {
    employeeNames: new Map([["e_a", "研发助手"]]),
    taskTitles: new Map([["t_a", "制作季度营收页面"], ["t_a_followup", "制作季度营收页面"]]),
    taskGroupKeys: new Map([
      ["e_a:t_a", "e_a:chain:c1"],
      ["e_a:t_a_followup", "e_a:chain:c1"],
    ]),
  });
  assert.equal(aliceList.totalCount, 2);
  assert.equal(aliceList.groupCount, 1);
  assert.equal(aliceList.groups.length, 1);
  const group = aliceList.groups[0]!;
  assert.equal(group.latestId, pvAliceV2.id);
  assert.equal(group.versions.length, 2);
  assert.equal(group.versions[0]!.id, pvAliceV2.id);
  assert.equal(group.versions[0]!.version, 2);
  assert.equal(group.versions[1]!.id, pvAliceV1.id);
  assert.equal(group.versions[1]!.version, 1);
  assert.equal(group.employeeName, "研发助手");
  assert.equal(group.taskTitle, "制作季度营收页面");

  // Alice can zip either version, cannot zip or delete Bob's
  const zip = await zipUserPreview(store, "u_alice", pvAliceV1.id);
  const unpacked = unzipSync(new Uint8Array(zip.data));
  assert.equal(Buffer.from(unpacked["index.html"]!).toString("utf8"), "<h1>Dashboard v1</h1>");
  assert.equal(Buffer.from(unpacked["app.js"]!).toString("utf8"), "console.log(1)");

  await assert.rejects(() => zipUserPreview(store, "u_alice", pvBob.id), { statusCode: 404 });
  await assert.rejects(() => deleteUserPreview(store, "u_alice", pvBob.id), { statusCode: 404 });

  // Deleting v1 removes only v1 and keeps v2 intact in the group
  const pvDirV1 = store.files.preview("e_a", "t_a", pvAliceV1.id);
  await deleteUserPreview(store, "u_alice", pvAliceV1.id);
  await assert.rejects(() => fs.stat(pvDirV1), { code: "ENOENT" });
  const afterDelV1 = await listUserPreviews(store, "u_alice", {
    taskGroupKeys: new Map([["e_a:t_a_followup", "e_a:chain:c1"]]),
  });
  assert.equal(afterDelV1.totalCount, 1);
  assert.equal(afterDelV1.groupCount, 1);
  assert.equal(afterDelV1.groups[0]!.latestId, pvAliceV2.id);
  assert.equal((await listUserPreviews(store, "u_bob")).totalCount, 1);
});

test(
  "deployed workspace files HTTP API: SPA fallback, RBAC, CSRF, upload/edit/download/zip/delete",
  { timeout: 60000, skip: process.env.VEGA_TEST_DEPLOYED !== "1" },
  async () => {
    const dir = await fs.mkdtemp(join(tmpdir(), "vega-ws-http-"));
    const wsRoot = join(dir, "workspace");
    await fs.mkdir(wsRoot, { recursive: true });
    const db = join(dir, "ws.db"), token = "workspace-fixture-initial-token", password = "workspace-fixture-password";
    let child: ReturnType<typeof spawn> | undefined;
    try {
      const store = await Store.open(db), auth = new Auth(store, token);
      await auth.setup({ setupToken: token, username: "admin", password });
      const opUser = await auth.add({ username: "operator", password, role: "operator" });
      await auth.add({ username: "viewer", password, role: "viewer" });
      const seededPreview = await materializePreview(store, {
        employeeId: "e_http",
        taskId: "t_http",
        ownerId: opUser.id,
        collected: {
          title: "HTTP 预览测试",
          entry: "index.html",
          totalBytes: 15,
          files: [{ relPath: "index.html", data: Buffer.from("<h1>Preview</h1>") }],
        },
      });
      await store.close();

      const reserve = createServer();
      await new Promise<void>((yes) => reserve.listen(0, "127.0.0.1", yes));
      const port = (reserve.address() as any).port;
      await new Promise<void>((yes) => reserve.close(() => yes()));
      const base = `http://127.0.0.1:${port}`;

      child = spawn(process.execPath, [resolve(".output/server/index.mjs")], {
        windowsHide: true,
        env: {
          ...process.env,
          DB_TYPE: "sqlite",
          VEGA_DB: db,
          VEGA_TOKEN: token,
          VEGA_PUBLIC_URL: base,
          VEGA_WORKSPACE_ROOT: wsRoot,
          VEGA_CHROMIUM_EXTERNAL: "1",
          NITRO_HOST: "127.0.0.1",
          NITRO_PORT: String(port),
        },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let logs = "";
      child.stdout!.on("data", (d) => { logs += String(d); });
      child.stderr!.on("data", (d) => { logs += String(d); });
      let ready = false;
      for (let n = 0; n < 120; n++) {
        if (child.exitCode !== null) throw Error(logs);
        try {
          const res = await fetch(base + "/api/health", { headers: { Authorization: "Bearer " + token }, signal: AbortSignal.timeout(1000) });
          if (res.ok) { ready = true; break; }
        } catch {}
        await sleep(100);
      }
      assert(ready, logs);

      // Unauthenticated request denied; SPA route /workspace serves index.html
      assert.equal((await fetch(base + "/api/me/workspace/list")).status, 401);
      const spa = await fetch(base + "/workspace");
      assert.equal(spa.status, 200);
      assert.match(await spa.text(), /<html/i);

      const loginAs = async (username: string) => {
        const res = await fetch(base + "/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, password }),
        });
        assert.equal(res.status, 200, await res.clone().text());
        const cookie = res.headers.get("set-cookie")!.split(";")[0]!;
        const body = await res.json() as any;
        return { cookie, csrf: body.csrfToken as string };
      };

      // Operator full workflow
      const op = await loginAs("operator");
      const h = (json = true) => ({
        Cookie: op.cookie,
        "X-CSRF-Token": op.csrf,
        ...(json ? { "Content-Type": "application/json" } : {}),
      });

      const mk = await fetch(base + "/api/me/workspace/mkdir", { method: "POST", headers: h(), body: JSON.stringify({ path: "", name: "项目文档" }) });
      assert.equal(mk.status, 200, await mk.clone().text());

      const up = await fetch(base + "/api/me/workspace/upload", {
        method: "POST",
        headers: h(),
        body: JSON.stringify({
          dir: "项目文档",
          files: [{ name: "说明.md", data: Buffer.from("# 标题\n内容").toString("base64") }],
        }),
      });
      assert.equal(up.status, 200, await up.clone().text());

      const readRes = await fetch(base + "/api/me/workspace/content?path=" + encodeURIComponent("项目文档/说明.md"), { headers: { Cookie: op.cookie } });
      assert.equal(readRes.status, 200);
      assert.equal((await readRes.json() as any).content, "# 标题\n内容");

      const saveRes = await fetch(base + "/api/me/workspace/content", {
        method: "PUT",
        headers: h(),
        body: JSON.stringify({ path: "项目文档/说明.md", content: "# 已更新" }),
      });
      assert.equal(saveRes.status, 200);

      const dlRes = await fetch(base + "/api/me/workspace/download?path=" + encodeURIComponent("项目文档/说明.md"), { headers: { Cookie: op.cookie } });
      assert.equal(dlRes.status, 200);
      assert.equal(await dlRes.text(), "# 已更新");
      assert.match(dlRes.headers.get("content-disposition") || "", /attachment/);

      const zipRes = await fetch(base + "/api/me/workspace/zip", {
        method: "POST",
        headers: h(),
        body: JSON.stringify({ paths: ["项目文档"] }),
      });
      assert.equal(zipRes.status, 200);
      const zipFiles = unzipSync(new Uint8Array(await zipRes.arrayBuffer()));
      assert.equal(Buffer.from(zipFiles["项目文档/说明.md"]!).toString("utf8"), "# 已更新");

      // Viewer can browse, read, download and zip, but cannot mutate
      const vw = await loginAs("viewer");
      assert.equal((await fetch(base + "/api/me/workspace/list", { headers: { Cookie: vw.cookie } })).status, 200);
      assert.equal((await fetch(base + "/api/me/workspace/zip", {
        method: "POST",
        headers: { Cookie: vw.cookie, "X-CSRF-Token": vw.csrf, "Content-Type": "application/json" },
        body: JSON.stringify({ paths: ["项目文档"] }),
      })).status, 200);
      assert.equal((await fetch(base + "/api/me/workspace/mkdir", {
        method: "POST",
        headers: { Cookie: vw.cookie, "X-CSRF-Token": vw.csrf, "Content-Type": "application/json" },
        body: JSON.stringify({ path: "", name: "forbidden" }),
      })).status, 403);
      assert.equal((await fetch(base + "/api/me/workspace/delete", {
        method: "POST",
        headers: { Cookie: vw.cookie, "X-CSRF-Token": vw.csrf, "Content-Type": "application/json" },
        body: JSON.stringify({ paths: ["项目文档"] }),
      })).status, 403);

      // Operator cleans up
      const delRes = await fetch(base + "/api/me/workspace/delete", {
        method: "POST",
        headers: h(),
        body: JSON.stringify({ paths: ["项目文档"] }),
      });
      assert.equal(delRes.status, 200);

      // Preview management via /api/me/workspace/previews: owner lists/zips/deletes; viewer cannot see or delete
      const pvListOp = await fetch(base + "/api/me/workspace/previews", { headers: { Cookie: op.cookie } });
      assert.equal(pvListOp.status, 200);
      assert.equal((await pvListOp.json() as any).previews.length, 1);

      const pvZipOp = await fetch(base + `/api/me/workspace/previews/${seededPreview.id}/zip`, { headers: { Cookie: op.cookie } });
      assert.equal(pvZipOp.status, 200);
      const pvUnpacked = unzipSync(new Uint8Array(await pvZipOp.arrayBuffer()));
      assert.equal(Buffer.from(pvUnpacked["index.html"]!).toString("utf8"), "<h1>Preview</h1>");

      const pvListVw = await fetch(base + "/api/me/workspace/previews", { headers: { Cookie: vw.cookie } });
      assert.equal(pvListVw.status, 200);
      assert.equal((await pvListVw.json() as any).previews.length, 0);

      const pvDelVw = await fetch(base + `/api/me/workspace/previews/${seededPreview.id}`, {
        method: "DELETE",
        headers: { Cookie: vw.cookie, "X-CSRF-Token": vw.csrf },
      });
      assert.equal(pvDelVw.status, 403);

      const pvDelOp = await fetch(base + `/api/me/workspace/previews/${seededPreview.id}`, {
        method: "DELETE",
        headers: { Cookie: op.cookie, "X-CSRF-Token": op.csrf },
      });
      assert.equal(pvDelOp.status, 200);
      const pvListAfter = await fetch(base + "/api/me/workspace/previews", { headers: { Cookie: op.cookie } });
      assert.equal((await pvListAfter.json() as any).previews.length, 0);
    } finally {
      if (child && child.exitCode === null) {
        child.kill();
        await Promise.race([once(child, "exit"), sleep(3000)]);
      }
      await fs.rm(dir, { recursive: true, force: true });
    }
  },
);
