import { test } from "node:test";
import assert from "node:assert/strict";
import { Store, type Message } from "../server/core/store";
import { Vault } from "../server/core/vault";
import { Employee } from "../server/core/employee";
import { promptHistory, historyImages, epochPruneCount, HISTORY_RETENTION_EPOCH } from "../server/core/history";
test("completed records and business keys are not silently deleted when history exceeds200", async () => {
  const store = await Store.open(":memory:"),
    employee = new Employee(store, new Vault(store), {
      run: async () => {},
      cancel: () => {},
      isRunning: () => false,
      emit: () => {},
      config: () => ({ scenes: { lightweight: ["p/m"], coding: ["p/m"], computer: ["p/m"] }, model: "p/m" }),
    });
  employee.closed = true;
  try {
    await employee.update((s) => {
            for (let i = 0; i < 201; i++)
              s.tasks.push({
                id: "old-" + i,
                key: "business-" + i,
                text: "finished task " + i,
                status: "done",
                profile: "lightweight",
                cwd: process.cwd(),
                owner: { token: "", name: "" },
                createdAt: i,
                finishedAt: i,
              });
          });
    const added = await employee.execute("", {
      action: "add",
      kind: "todo",
      text: "new task",
    });
    await employee.update(
            (s) => (s.tasks.find((t) => t.id === added.value.id)!.status = "running"),
          );
    const job = (await employee.state()).tasks.find((t) => t.id === added.value.id)!;
    employee.busy.set(job.id, { computer: false, session: "" });
    await employee.run(job);
    const duplicate = await employee.execute("", {
      action: "add",
      kind: "todo",
      key: "business-0",
      text: "must not repeat",
    });
    assert.equal(duplicate.value.id, "old-0");
    assert.equal(duplicate.value.exists, true);
    assert.equal((await employee.state()).tasks.length, 202);
    assert((await employee.state()).tasks.some((t) => t.id === "old-0"));
  } finally {
    employee.close();
    await store.close();
  }
});

test("promptHistory rolls off old browser elements/text and appuse controls/images per stream", () => {
  const rows: Message[] = [];
  const pushBrowser = (id: string, tab: string) => {
    rows.push(
      { role: "assistant", calls: [{ id, name: "browser_view", arguments: {} }] },
      {
        role: "tool",
        name: "browser_view",
        callId: id,
        text: `[m${String(rows.length + 1).padStart(5, "0")}] ` + JSON.stringify({
          tab,
          snapshotId: id,
          elements: `[1] button "Btn ${id}" @(10,20)`,
          text: `body ${id}`,
          images: [{ path: `${id}.jpg`, frameStream: `${tab}:viewport` }],
        }),
        images: [{ mime: "image/jpeg", path: `${id}.jpg` }],
      },
    );
  };
  const pushAppuse = (id: string, stream: string, asString: boolean) => {
    rows.push(
      { role: "assistant", calls: [{ id, name: "appuse_view", arguments: {} }] },
      {
        role: "tool",
        name: "appuse_view",
        callId: id,
        text: JSON.stringify({
          snapshotId: id,
          status: "executed",
          elements: asString ? `[1] button "${id}" @(100,80)` : [`[1] button "${id}" @(100,80)`],
          images: [{ imageId: stream, frameStream: stream, path: `${id}.jpg` }],
        }),
        images: [{ mime: "image/jpeg", path: `${id}.jpg` }],
      },
    );
  };

  for (let i = 1; i <= 6; i++) pushBrowser(`b${i}`, "C1");
  pushAppuse("a1", "monitor-0", false);
  pushAppuse("a-other", "monitor-1", true);
  for (let i = 2; i <= 6; i++) pushAppuse(`a${i}`, "monitor-0", i % 2 === 0);

  const projected = promptHistory(rows);
  // Quantized epoch pruning (minKeep=2, stride=4): at 6 captures, oldest 4 flush while latest 2 stay.
  const oldBrowser = JSON.parse(projected[1].text!.replace(/^\[m\d+\]\s*/, ""));
  assert.equal(oldBrowser.elements, undefined);
  assert.equal(oldBrowser.text, undefined);
  assert.equal(oldBrowser.domOmitted, "该标签仅保留最近两次 DOM；旧观察正文已省略。");
  assert.deepEqual(oldBrowser.images, [{ path: "b1.jpg" }]);
  assert.match(oldBrowser.imagesOmitted, /截图已移出上下文：b1\.jpg/);
  assert.equal(projected[1].images?.length, 0);

  const keptBrowser = JSON.parse(projected[9].text!.replace(/^\[m\d+\]\s*/, ""));
  assert.match(keptBrowser.elements, /Btn b5/);
  assert.equal(projected[9].images?.length, 1);

  const oldAppuse = JSON.parse(projected[13].text!);
  assert.equal(oldAppuse.elements, undefined);
  assert.equal(oldAppuse.elementsOmitted, "仅保留最近两次桌面控件清单；旧控件列表已省略。");
  assert.deepEqual(oldAppuse.images, [{ imageId: "monitor-0", path: "a1.jpg" }]);
  assert.match(oldAppuse.imagesOmitted, /桌面截图已移出上下文：a1\.jpg/);
  assert.equal(projected[13].images?.length, 0);

  const otherMonitor = JSON.parse(projected[15].text!);
  assert.match(otherMonitor.elements, /a-other/);
  assert.equal(projected[15].images?.length, 1);

  const recentAppuse = JSON.parse(projected[25].text!);
  assert.match(recentAppuse.elements, /a6/);
  assert.equal(projected[25].images?.length, 1);
  assert.deepEqual(promptHistory(projected), projected);
});

test("historyImages retains up to 6 distinct mediaReady URLs in one tab while preserving 2-frame cap for regular pages", () => {
  const rows: Message[] = [];
  const pushMedia = (id: string, url: string) => {
    rows.push(
      { role: "assistant", calls: [{ id, name: "browser_tabs", arguments: { action: "goto", url } }] },
      {
        role: "tool",
        name: "browser_tabs",
        callId: id,
        text: JSON.stringify({
          tab: "C7",
          url,
          snapshotId: id,
          mediaReady: { contentType: "image/png", naturalWidth: 1000, naturalHeight: 800 },
          images: [{ path: `${id}.jpg`, frameStream: "C7:viewport" }],
        }),
        images: [{ mime: "image/jpeg", path: `${id}.jpg` }],
      },
    );
  };
  const pushPage = (id: string, url: string) => {
    rows.push(
      { role: "assistant", calls: [{ id, name: "browser_view", arguments: { tab: "C7" } }] },
      {
        role: "tool",
        name: "browser_view",
        callId: id,
        text: JSON.stringify({
          tab: "C7",
          url,
          snapshotId: id,
          elements: `[1] button "${id}"`,
          text: `page ${id}`,
          images: [{ path: `${id}.jpg`, frameStream: "C7:viewport" }],
        }),
        images: [{ mime: "image/jpeg", path: `${id}.jpg` }],
      },
    );
  };

  pushMedia("m-dup-old", "https://example.test/1.png");
  pushMedia("m-1", "https://example.test/1.png");
  pushMedia("m-2", "https://example.test/2.png");
  pushMedia("m-3", "https://example.test/3.png");
  for (let i = 1; i <= 6; i++) pushPage(`p-${i}`, `https://example.test/p${i}`);

  const projected = promptHistory(rows);
  const kept = projected.flatMap((m) => (m.images || []).map((im) => im.path));
  assert.deepEqual(kept, ["m-1.jpg", "m-2.jpg", "m-3.jpg", "p-5.jpg", "p-6.jpg"]);
  assert.deepEqual(promptHistory(projected), projected);
});

test("historyImages drops older browser pixels from payload while preserving clean evidence url/path refs", () => {
  const rows: Message[] = [];
  for (let i = 1; i <= 6; i++) {
    const id = `snap000000000000000000000000000${i}`;
    rows.push(
      { role: "assistant", calls: [{ id: `act-${i}`, name: "browser_act", arguments: {} }] },
      {
        role: "tool",
        name: "browser_act",
        callId: `act-${i}`,
        text: JSON.stringify({
          tab: "C1-abc",
          snapshotId: id,
          url: `http://databrain-dev.test/page-${i}`,
          images: [{
            imageId: `${id}-0`,
            snapshotId: id,
            path: `/device/files/employees/e/t/${id}.jpg`,
            url: `/api/files/employees/e/t/${id}.jpg`,
            mime: "image/jpeg",
            pixelWidth: 1445,
            pixelHeight: 796,
            x: 0,
            y: 0,
            width: 1920,
            height: 1057,
            frameStream: "C1-abc:viewport",
          }],
        }),
        images: [{
          mime: "image/jpeg",
          path: `/device/files/employees/e/t/${id}-som.jpg`,
          url: `/api/files/employees/e/t/${id}-som.jpg`,
        }],
      },
    );
  }

  const projected = promptHistory(rows);
  // Request body still carries only the latest 2 pixel attachments.
  assert.deepEqual(
    projected.flatMap((m) => (m.images || []).map((im) => im.path)),
    [
      "/device/files/employees/e/t/snap0000000000000000000000000005-som.jpg",
      "/device/files/employees/e/t/snap0000000000000000000000000006-som.jpg",
    ],
  );
  // Older frames keep compact clean evidence refs (url/path/snapshotId/imageId) without bloated layout metadata.
  const first = JSON.parse(projected[1].text!);
  assert.equal(projected[1].images?.length, 0);
  assert.deepEqual(first.images, [{
    imageId: "snap0000000000000000000000000001-0",
    snapshotId: "snap0000000000000000000000000001",
    url: "/api/files/employees/e/t/snap0000000000000000000000000001.jpg",
    path: "/device/files/employees/e/t/snap0000000000000000000000000001.jpg",
  }]);
  assert.match(first.imagesOmitted, /snap0000000000000000000000000001\.jpg/);
  assert.doesNotMatch(first.imagesOmitted, /-som\.jpg/);
  assert.deepEqual(promptHistory(projected), projected);
});

test("historyImages applies bounded epoch retention to read-tool images even without trimImages", () => {
  assert.equal(HISTORY_RETENTION_EPOCH, 4);
  assert.equal(epochPruneCount(5, 2, 4), 0);
  assert.equal(epochPruneCount(6, 2, 4), 4);
  assert.equal(epochPruneCount(9, 2, 4), 4);
  assert.equal(epochPruneCount(10, 2, 4), 8);
  assert.equal(epochPruneCount(5, 2, 4, true), 3);

  const rows: Message[] = [];
  for (let i = 1; i <= 10; i++) {
    rows.push(
      { role: "assistant", calls: [{ id: `r-${i}`, name: "read", arguments: { path: `/tmp/shot-${i}.png` } }] },
      {
        role: "tool",
        name: "read",
        callId: `r-${i}`,
        text: `Read file [image/png]\npath: /tmp/shot-${i}.png`,
        images: [{ mime: "image/png", path: `/tmp/shot-${i}.png` }],
      },
    );
  }

  // At 7 read images (minKeep=3, stride=4): oldest 4 flush, keeping 5..7.
  const at7 = historyImages(rows.slice(0, 14));
  assert.deepEqual(
    at7.flatMap((m) => (m.images || []).map((im) => im.path)),
    ["/tmp/shot-5.png", "/tmp/shot-6.png", "/tmp/shot-7.png"],
  );
  assert.match(at7[1].text!, /imagesOmitted/);
  assert.equal(at7[1].images?.length, 0);

  // Adding reads 8, 9, 10 keeps cutoff fixed at 4 -> prefix 0..13 stays byte-identical for prompt cache!
  const at8 = historyImages(rows.slice(0, 16));
  const at9 = historyImages(rows.slice(0, 18));
  const at10 = historyImages(rows.slice(0, 20));
  assert.deepEqual(at8.slice(0, at7.length), at7);
  assert.deepEqual(at9.slice(0, at8.length), at8);
  assert.deepEqual(at10.slice(0, at9.length), at9);
  assert.deepEqual(historyImages(at10), at10, "read-image pruning must be idempotent");

  // With trimImages=true (413 / no output budget recovery), tightly cap to latest 2 read images.
  const tight = historyImages(rows, { trimImages: true });
  assert.deepEqual(
    tight.flatMap((m) => (m.images || []).map((im) => im.path)),
    ["/tmp/shot-9.png", "/tmp/shot-10.png"],
  );
});
