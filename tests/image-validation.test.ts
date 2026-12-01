import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { sanitizeImageBuffer, isInvalidImageError } from "../server/core/image-sanitize";
import { storeAttachments } from "../server/core/attachments";
import { Store } from "../server/core/store";
import { Engine } from "../server/core/engine";
import { Catalog } from "../server/core/catalog";
import { Subscriptions } from "../server/core/subscriptions";
import { Chrome } from "../server/core/chrome";
import { ChromeBridge } from "../server/core/chrome-bridge";
import { Tools } from "../server/core/tools";
import { Vault } from "../server/core/vault";
import { ProviderError } from "../server/core/provider";

/** Build a valid uncompressed 24-bit Windows BMP (BI_RGB) buffer. */
function makeBmp24(width: number, height: number, r: number, g: number, b: number): Buffer {
  const rowStride = Math.ceil((width * 3) / 4) * 4;
  const pixelBytes = rowStride * height;
  const headerSize = 54;
  const buf = Buffer.alloc(headerSize + pixelBytes);
  buf[0] = 0x42; // 'B'
  buf[1] = 0x4d; // 'M'
  buf.writeUInt32LE(buf.length, 2);
  buf.writeUInt32LE(headerSize, 10);
  buf.writeUInt32LE(40, 14); // BITMAPINFOHEADER
  buf.writeInt32LE(width, 18);
  buf.writeInt32LE(height, 22);
  buf.writeUInt16LE(1, 26); // planes
  buf.writeUInt16LE(24, 28); // bpp
  buf.writeUInt32LE(0, 30); // BI_RGB
  buf.writeUInt32LE(pixelBytes, 34);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const off = headerSize + y * rowStride + x * 3;
      buf[off] = b;
      buf[off + 1] = g;
      buf[off + 2] = r;
    }
  }
  return buf;
}

async function makeFixture() {
  const store = await Store.open(":memory:");
  const engine = await Engine.create(
    store,
    new Catalog(store, new Subscriptions(store, "")),
    new Chrome(store, new ChromeBridge(), ""),
  );
  engine.employee.closed = true;
  await store.put("config", {
    model: "fixture/model",
    scenes: { lightweight: ["fixture/model"], coding: ["fixture/model"] },
    provider: {
      fixture: {
        api: "openai-completions",
        baseURL: "https://unused.test",
        models: {
          model: {
            modalities: { input: ["text", "image"] },
            limit: { context: 128000, output: 8192 },
          },
        },
      },
    },
  });
  return {
    store,
    engine,
    close: async () => {
      await engine.close();
      await store.close();
    },
  };
}

test("sanitizeImageBuffer validates supported formats, repairs truncated PNG/JPEG, transcodes BMP/TIFF, and rejects garbage", async () => {
  const validPng = await sharp({
    create: { width: 200, height: 150, channels: 3, background: { r: 30, g: 120, b: 210 } },
  })
    .png()
    .toBuffer();
  const validJpg = await sharp({
    create: { width: 200, height: 150, channels: 3, background: { r: 30, g: 120, b: 210 } },
  })
    .jpeg()
    .toBuffer();
  const validWebp = await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 10, g: 20, b: 30 } },
  })
    .webp()
    .toBuffer();
  const validGif = await sharp({
    create: { width: 64, height: 64, channels: 3, background: { r: 10, g: 20, b: 30 } },
  })
    .gif()
    .toBuffer();

  // Valid supported formats pass through byte-for-byte unchanged.
  for (const [buf, expectedMime] of [
    [validPng, "image/png"],
    [validJpg, "image/jpeg"],
    [validWebp, "image/webp"],
    [validGif, "image/gif"],
  ] as const) {
    const res = await sanitizeImageBuffer(buf);
    assert.equal(res.mime, expectedMime);
    assert.equal(res.repaired, false);
    assert.equal(res.transcoded, false);
    assert.equal(res.data, buf);
  }

  // Truncated PNG (missing tail IDAT/IEND) is detected and repaired into a strictly valid PNG.
  const truncatedPng = validPng.subarray(0, Math.floor(validPng.length * 0.85));
  await assert.rejects(sharp(truncatedPng, { failOn: "truncated" }).stats());
  const repairedPng = await sanitizeImageBuffer(truncatedPng);
  assert.equal(repairedPng.mime, "image/png");
  assert.equal(repairedPng.repaired, true);
  assert.equal(repairedPng.width, 200);
  assert.equal(repairedPng.height, 150);
  await sharp(repairedPng.data, { failOn: "truncated" }).stats();

  // Truncated JPEG is repaired into a strictly valid JPEG.
  const truncatedJpg = validJpg.subarray(0, Math.floor(validJpg.length * 0.85));
  const repairedJpg = await sanitizeImageBuffer(truncatedJpg);
  assert.equal(repairedJpg.mime, "image/jpeg");
  assert.equal(repairedJpg.repaired, true);
  await sharp(repairedJpg.data, { failOn: "truncated" }).stats();

  // Uncompressed BMP and TIFF are transcoded into model-supported PNG.
  const bmp = makeBmp24(16, 12, 240, 80, 40);
  const fromBmp = await sanitizeImageBuffer(bmp);
  assert.equal(fromBmp.mime, "image/png");
  assert.equal(fromBmp.transcoded, true);
  assert.equal(fromBmp.width, 16);
  assert.equal(fromBmp.height, 12);
  await sharp(fromBmp.data, { failOn: "truncated" }).stats();

  const tiff = await sharp({
    create: { width: 32, height: 24, channels: 3, background: { r: 80, g: 160, b: 20 } },
  })
    .tiff()
    .toBuffer();
  const fromTiff = await sanitizeImageBuffer(tiff);
  assert.equal(fromTiff.mime, "image/png");
  assert.equal(fromTiff.transcoded, true);
  await sharp(fromTiff.data, { failOn: "truncated" }).stats();

  // Completely unreadable data and truncated WebP fail cleanly.
  await assert.rejects(sanitizeImageBuffer(Buffer.from("<html>not a png</html>")));
  await assert.rejects(sanitizeImageBuffer(validWebp.subarray(0, Math.floor(validWebp.length * 0.6))));
});

test("Tools.read repairs truncated PNGs, transcodes BMPs, and rejects corrupted fake image files", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "vega-img-val-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const store = await Store.open(":memory:");
  t.after(async () => await store.close());
  const session = await store.newSession({ cwd: root, scene: "lightweight" });
  const engine = { store, vault: new Vault(store), mcpFor: () => ({}) } as any;
  const tools = await Tools.create(
    engine,
    session,
    { model: "", provider: {} } as any,
    new AbortController().signal,
    () => {},
  );

  const validPng = await sharp({
    create: { width: 240, height: 180, channels: 3, background: { r: 40, g: 140, b: 200 } },
  })
    .png()
    .toBuffer();
  const truncatedPng = validPng.subarray(0, Math.floor(validPng.length * 0.85));

  const truncPath = join(root, "tapd_bug_5582.png");
  const bmpPath = join(root, "legacy.bmp");
  const fakePngPath = join(root, "corrupt.png");
  await writeFile(truncPath, truncatedPng);
  await writeFile(bmpPath, makeBmp24(20, 10, 12, 34, 56));
  await writeFile(fakePngPath, "not actually a png");

  // Direct read of truncated PNG repairs it before storing in blobs and warns in tool text.
  const readTrunc = await tools.read({ path: truncPath });
  assert.equal(readTrunc.value.repaired, true);
  assert.match(readTrunc.text || "", /truncated or partially corrupted/i);
  assert.equal(readTrunc.images?.length, 1);
  assert.equal(readTrunc.images![0].mime, "image/png");
  const storedTrunc = await store.blobData(readTrunc.images![0].blobId!);
  assert(storedTrunc);
  await sharp(Buffer.from(storedTrunc.data), { failOn: "truncated" }).stats();

  // Crop on truncated PNG also succeeds cleanly with a valid output PNG.
  const croppedTrunc = await tools.read({ path: truncPath, crop: { x: 0, y: 0, width: 100, height: 80 } });
  assert.equal(croppedTrunc.value.repaired, true);
  const storedCrop = await store.blobData(croppedTrunc.images![0].blobId!);
  assert(storedCrop);
  await sharp(Buffer.from(storedCrop.data), { failOn: "truncated" }).stats();

  // Re-reading an existing truncated blob produces a repaired valid PNG blob rather than reusing broken bytes.
  const badBlobId = await store.blob("image/png", truncatedPng);
  await store.grantBlob(badBlobId, session.id);
  const readBadBlob = await tools.read({ path: `sqlite:blob/${badBlobId}` });
  assert.equal(readBadBlob.value.repaired, true);
  assert.notEqual(readBadBlob.images![0].blobId, badBlobId);
  const repairedFromBlob = await store.blobData(readBadBlob.images![0].blobId!);
  await sharp(Buffer.from(repairedFromBlob!.data), { failOn: "truncated" }).stats();

  // BMP file is transcoded to model-supported image/png.
  const readBmp = await tools.read({ path: bmpPath });
  assert.equal(readBmp.images![0].mime, "image/png");
  assert.equal(readBmp.value.transcoded, true);
  const storedBmp = await store.blobData(readBmp.images![0].blobId!);
  await sharp(Buffer.from(storedBmp!.data), { failOn: "truncated" }).stats();

  // Completely corrupted fake PNG fails cleanly.
  await assert.rejects(tools.read({ path: fakePngPath }));
});

test("storeAttachments repairs truncated PNG, transcodes BMP, and rejects invalid image uploads", async () => {
  const store = await Store.open(":memory:");
  try {
    const session = await store.newSession();
    const validPng = await sharp({
      create: { width: 120, height: 90, channels: 3, background: { r: 20, g: 80, b: 160 } },
    })
      .png()
      .toBuffer();
    const truncatedPng = validPng.subarray(0, Math.floor(validPng.length * 0.85));
    const bmp = makeBmp24(10, 10, 255, 0, 0);

    const stored = await storeAttachments(store, session.id, {
      images: [
        { mime: "image/png", data: truncatedPng.toString("base64") },
        { mime: "image/bmp", data: bmp.toString("base64") },
      ],
    });
    assert.equal(stored.images.length, 2);
    assert.equal(stored.images[0].mime, "image/png");
    assert.equal(stored.images[1].mime, "image/png");
    for (const im of stored.images) {
      const blob = await store.blobData(im.blobId!);
      assert(blob);
      await sharp(Buffer.from(blob.data), { failOn: "truncated" }).stats();
    }

    await assert.rejects(
      storeAttachments(store, session.id, {
        images: [{ mime: "image/png", data: Buffer.from("not-an-image").toString("base64") }],
      }),
      /Invalid image/,
    );
  } finally {
    await store.close();
  }
});

test("Engine recovers from HTTP 400 unsupported image by repairing historical truncated blob and caching across turns", async () => {
  const { store, engine, close } = await makeFixture();
  try {
    const session = await store.newSession({ scene: "lightweight" });
    const validPng = await sharp({
      create: { width: 160, height: 120, channels: 3, background: { r: 50, g: 100, b: 150 } },
    })
      .png()
      .toBuffer();
    const truncatedPng = validPng.subarray(0, Math.floor(validPng.length * 0.85));
    const badBlobId = await store.blob("image/png", truncatedPng);
    await store.grantBlob(badBlobId, session.id);

    // Seed historical messages simulating an already-existing session containing the truncated PNG blob.
    await store.append(session.id, { role: "user", text: "Check screenshot" });
    await store.append(session.id, {
      role: "assistant",
      text: "",
      calls: [{ id: "call-read-1", name: "read", arguments: { path: "/tmp/tapd_bug_5582.png" } }],
    });
    await store.append(session.id, {
      role: "tool",
      callId: "call-read-1",
      name: "read",
      text: `Read image file [image/png] (160x120)\npath: /tmp/tapd_bug_5582.png\nurl: /api/blobs/${badBlobId}`,
      images: [{ mime: "image/png", blobId: badBlobId }],
    });

    const seenImageBytes: Buffer[] = [];
    let calls = 0;
    engine.providers.chat = (async (_model: any, _system: string, messages: any[]) => {
      calls++;
      const toolMsg = messages.find((m) => m.role === "tool" && m.callId === "call-read-1");
      assert(toolMsg?.images?.length === 1, "tool image should still be present after repair");
      const im = toolMsg.images[0];
      const rawB64 = im.data || (await engine.providers.resolveImage(im)).data;
      const buf = Buffer.from(rawB64, "base64");
      seenImageBytes.push(buf);
      try {
        await sharp(buf, { failOn: "truncated" }).stats();
      } catch {
        throw new ProviderError(
          '{"error":{"type":"invalid_request_error","message":"Upstream request failed: [invalid_request_error] .messages[38].image[0]: You have uploaded an unsupported image. Please make sure your image is valid and has one of the following formats: webp, png, jpeg, and gif."}} HTTP 400',
          400,
        );
      }
      return { role: "assistant", text: `ok-${calls}` };
    }) as any;

    // First turn hits 400 on the historical truncated blob, repairs it, and succeeds on retry.
    await engine.run(session.id, { role: "user", text: "Continue task" });
    const reply1 = (await store.messages(session.id)).findLast((m) => m.role === "assistant");
    assert.equal(reply1?.text, "ok-2");
    assert.equal(calls, 2);
    assert.equal(seenImageBytes.length, 2);
    await assert.rejects(sharp(seenImageBytes[0], { failOn: "truncated" }).stats());
    await sharp(seenImageBytes[1], { failOn: "truncated" }).stats();

    // Subsequent turn reuses the cached repaired image immediately without hitting HTTP 400 again.
    await engine.run(session.id, { role: "user", text: "Next step" });
    const reply2 = (await store.messages(session.id)).findLast((m) => m.role === "assistant");
    assert.equal(reply2?.text, "ok-3");
    assert.equal(calls, 3);
    await sharp(seenImageBytes[2], { failOn: "truncated" }).stats();
  } finally {
    await close();
  }
});

test("Engine Stage-2 HTTP 400 invalid-image recovery strips images when upstream rejects even after re-encoding", async () => {
  const { store, engine, close } = await makeFixture();
  try {
    const session = await store.newSession({ scene: "lightweight" });
    const validPng = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 10, g: 20, b: 30 } },
    })
      .png()
      .toBuffer();

    const imageCounts: number[] = [];
    engine.providers.chat = (async (_model: any, _system: string, messages: any[]) => {
      const count = messages.reduce((n, m) => n + (m.images?.length || 0), 0);
      imageCounts.push(count);
      if (count > 0) {
        throw new ProviderError("Upstream request failed: You have uploaded an unsupported image. HTTP 400", 400);
      }
      return { role: "assistant", text: "recovered-without-images" };
    }) as any;

    await engine.run(session.id, {
      role: "user",
      text: "Check this image",
      images: [{ mime: "image/png", data: validPng.toString("base64") }],
    });
    const reply = (await store.messages(session.id)).findLast((m) => m.role === "assistant");
    assert.equal(reply?.text, "recovered-without-images");
    // Attempt 1: original image; Attempt 2 (Stage 1): sRGB re-encoded image; Attempt 3 (Stage 2): image stripped.
    assert.deepEqual(imageCounts, [1, 1, 0]);
  } finally {
    await close();
  }
});

test("isInvalidImageError matches image-rejection 400s without matching unrelated 400s", () => {
  assert.equal(
    isInvalidImageError(
      '{"error":{"message":"Upstream request failed: [invalid_request_error] .messages[38].image[0]: You have uploaded an unsupported image."}} HTTP 400',
    ),
    true,
  );
  assert.equal(isInvalidImageError("Could not process image"), true);
  assert.equal(isInvalidImageError("Invalid base64 image data"), true);
  assert.equal(isInvalidImageError("Invalid tool call schema"), false);
  assert.equal(isInvalidImageError("context_length_exceeded"), false);
});
