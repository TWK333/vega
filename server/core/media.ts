import { spawn } from "node:child_process";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import sharp, { type Metadata, type OverlayOptions } from "sharp";
import {
  DEFAULT_MAX_IMAGE_PIXELS,
  DEFAULT_MODEL_MAX_EDGE,
  DEFAULT_MODEL_MAX_PIXELS,
  fitImageDimensions,
} from "./image-sanitize";
import { assert } from "./util";

/** Video container extensions recognized by `read` and attachment projection. */
export const VIDEO_EXTENSIONS = new Set([
  ".mp4",
  ".mov",
  ".webm",
  ".mkv",
  ".avi",
  ".m4v",
  ".flv",
  ".ts",
  ".wmv",
  ".ogv",
  ".3gp",
]);

/** Canonical video MIME types. */
export const VIDEO_MIMES = new Set([
  "video/mp4",
  "video/quicktime",
  "video/webm",
  "video/x-matroska",
  "video/x-msvideo",
  "video/x-m4v",
  "video/x-flv",
  "video/mp2t",
  "video/x-ms-wmv",
  "video/ogg",
  "video/3gpp",
]);

const VIDEO_EXT_TO_MIME: Record<string, string> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".avi": "video/x-msvideo",
  ".flv": "video/x-flv",
  ".ts": "video/mp2t",
  ".wmv": "video/x-ms-wmv",
  ".ogv": "video/ogg",
  ".3gp": "video/3gpp",
};

/** Max raw byte size for sending a video inline as base64 `video_url` to a native video model. */
export const VIDEO_INLINE_MAX_BYTES = 20 << 20;
/** Max raw byte size for streaming video uploads via `/api/uploads`. */
export const VIDEO_UPLOAD_MAX_BYTES = 256 << 20;
/** Max video file size accepted by the `read` tool. */
export const MAX_VIDEO_FILE_BYTES = 512 << 20;
/** Default max frames sampled into an animated GIF/WebP contact sheet. */
export const DEFAULT_ANIMATED_OVERVIEW_FRAMES = 9;
/** Default max frames sampled into a video contact sheet. */
export const DEFAULT_VIDEO_OVERVIEW_FRAMES = 12;
/** Max individual frames returned by a single targeted `read(timestamps/startSec..endSec)` call. */
export const MAX_VIDEO_DETAIL_FRAMES = 8;

export function isVideoExtension(ext: string): boolean {
  return VIDEO_EXTENSIONS.has(ext.toLowerCase());
}

export function isVideoMime(mime?: string): boolean {
  if (!mime) return false;
  const lower = mime.toLowerCase().split(";")[0].trim();
  return VIDEO_MIMES.has(lower) || lower.startsWith("video/");
}

export function videoMimeForPath(path: string, fallback = "video/mp4"): string {
  return VIDEO_EXT_TO_MIME[extname(path).toLowerCase()] || fallback;
}

/** Sniff common video container magic headers so extensionless files/blobs are detected cleanly. */
export function sniffVideoBytes(data: Buffer): string | undefined {
  if (data.length >= 12 && data.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = data.subarray(8, 12).toString("ascii");
    if (brand === "qt  ") return "video/quicktime";
    if (brand.startsWith("3gp")) return "video/3gpp";
    return "video/mp4";
  }
  if (data.length >= 4 && data[0] === 0x1a && data[1] === 0x45 && data[2] === 0xdf && data[3] === 0xa3) {
    // EBML container (WebM or Matroska)
    const headText = data.subarray(0, Math.min(data.length, 64)).toString("latin1");
    return headText.includes("webm") ? "video/webm" : "video/x-matroska";
  }
  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString("ascii") === "RIFF" &&
    data.subarray(8, 12).toString("ascii") === "AVI "
  ) {
    return "video/x-msvideo";
  }
  if (data.length >= 4 && data.subarray(0, 3).toString("ascii") === "FLV") {
    return "video/x-flv";
  }
  if (
    data.length >= 16 &&
    data[0] === 0x30 &&
    data[1] === 0x26 &&
    data[2] === 0xb2 &&
    data[3] === 0x75
  ) {
    return "video/x-ms-wmv";
  }
  return undefined;
}

/** Format seconds into compact `MM:SS.t` or `HH:MM:SS.t`. */
export function formatMediaTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds >= 0 ? seconds : 0;
  const totalTenths = Math.round(safe * 10);
  const tenths = totalTenths % 10;
  const totalSec = Math.floor(totalTenths / 10);
  const sec = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const min = totalMin % 60;
  const hrs = Math.floor(totalMin / 60);
  const pad2 = (n: number) => String(n).padStart(2, "0");
  return hrs > 0
    ? `${pad2(hrs)}:${pad2(min)}:${pad2(sec)}.${tenths}`
    : `${pad2(min)}:${pad2(sec)}.${tenths}`;
}

// ---------------------------------------------------------------------------
// Zero-dependency 5x7 pixel bitmap font for crisp frame/timestamp labels on
// every OS (avoids librsvg/fontconfig warnings on Windows & minimal containers).
// ---------------------------------------------------------------------------
const FONT_5X7: Record<string, string[]> = {
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  ":": ["00000", "00100", "00100", "00000", "00100", "00100", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
};

function renderLabelBadge(text: string, scale = 2): { raw: Buffer; width: number; height: number } {
  const upper = text.toUpperCase();
  const charW = 5 * scale;
  const charH = 7 * scale;
  const gap = scale;
  const padX = 5 * scale;
  const padY = 3 * scale;
  const width = Math.max(1, padX * 2 + upper.length * charW + Math.max(0, upper.length - 1) * gap);
  const height = Math.max(1, padY * 2 + charH);
  const raw = Buffer.alloc(width * height * 4);
  // Semi-opaque dark pill background
  for (let i = 0; i < width * height; i++) {
    raw[i * 4] = 16;
    raw[i * 4 + 1] = 18;
    raw[i * 4 + 2] = 24;
    raw[i * 4 + 3] = 215;
  }
  for (let idx = 0; idx < upper.length; idx++) {
    const glyph = FONT_5X7[upper[idx]] || FONT_5X7[" "];
    const baseX = padX + idx * (charW + gap);
    for (let gy = 0; gy < 7; gy++) {
      const row = glyph[gy];
      for (let gx = 0; gx < 5; gx++) {
        if (row[gx] !== "1") continue;
        for (let sy = 0; sy < scale; sy++) {
          const y = padY + gy * scale + sy;
          for (let sx = 0; sx < scale; sx++) {
            const x = baseX + gx * scale + sx;
            const off = (y * width + x) * 4;
            raw[off] = 255;
            raw[off + 1] = 255;
            raw[off + 2] = 255;
            raw[off + 3] = 255;
          }
        }
      }
    }
  }
  return { raw, width, height };
}

export type ContactSheetTile = {
  buffer: Buffer;
  label: string;
};

export type ContactSheetResult = {
  data: Buffer;
  mime: "image/jpeg";
  width: number;
  height: number;
  cols: number;
  rows: number;
  tileWidth: number;
  tileHeight: number;
  tileCount: number;
};

/**
 * Compose an ordered sequence of frame images into a single labeled contact sheet JPEG.
 * Each tile keeps its aspect ratio (letterboxed inside uniform cells) with a crisp
 * top-left label badge so models can correlate frame indices/timestamps accurately.
 */
export async function renderContactSheet(
  tiles: ContactSheetTile[],
  options: { maxSheetEdge?: number; maxTileEdge?: number; cols?: number } = {},
): Promise<ContactSheetResult> {
  assert(tiles.length > 0, "Contact sheet requires at least one frame");
  const count = tiles.length;
  const cols = options.cols ?? (count <= 2 ? count : count <= 4 ? 2 : count <= 9 ? 3 : 4);
  const rows = Math.ceil(count / cols);
  const gap = 8;
  const maxSheetEdge = options.maxSheetEdge ?? 1920;

  // Measure first frame to match aspect ratio cleanly.
  const firstMeta = await sharp(tiles[0].buffer, { limitInputPixels: DEFAULT_MAX_IMAGE_PIXELS }).metadata();
  const srcW = Math.max(1, firstMeta.width || 320);
  const srcH = Math.max(1, firstMeta.height || 240);
  const aspect = srcW / srcH;

  const maxTileW = Math.floor((maxSheetEdge - gap * (cols + 1)) / cols);
  const maxTileH = Math.floor((maxSheetEdge - gap * (rows + 1)) / rows);
  const tileEdgeCap = options.maxTileEdge ?? 640;

  let tileW = Math.min(tileEdgeCap, maxTileW, Math.max(160, srcW));
  let tileH = Math.round(tileW / aspect);
  if (tileH > Math.min(tileEdgeCap, maxTileH)) {
    tileH = Math.min(tileEdgeCap, maxTileH);
    tileW = Math.round(tileH * aspect);
  }
  tileW = Math.max(96, Math.min(maxTileW, tileW));
  tileH = Math.max(72, Math.min(maxTileH, tileH));

  const sheetW = cols * tileW + (cols + 1) * gap;
  const sheetH = rows * tileH + (rows + 1) * gap;
  const badgeScale = tileW >= 280 ? 2 : 1;

  const composites: OverlayOptions[] = [];
  for (let i = 0; i < count; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const left = gap + col * (tileW + gap);
    const top = gap + row * (tileH + gap);

    const tileBuf = await sharp(tiles[i].buffer, {
      limitInputPixels: DEFAULT_MAX_IMAGE_PIXELS,
      failOn: "none",
    })
      .resize({
        width: tileW,
        height: tileH,
        fit: "contain",
        background: { r: 24, g: 26, b: 32, alpha: 1 },
      })
      .png()
      .toBuffer();

    composites.push({ input: tileBuf, left, top });

    if (tiles[i].label) {
      const badge = renderLabelBadge(tiles[i].label, badgeScale);
      const bx = left + 4;
      const by = top + 4;
      if (badge.width <= tileW - 4 && badge.height <= tileH - 4) {
        composites.push({
          input: badge.raw,
          raw: { width: badge.width, height: badge.height, channels: 4 },
          left: bx,
          top: by,
        });
      }
    }
  }

  const out = await sharp({
    create: {
      width: sheetW,
      height: sheetH,
      channels: 4,
      background: { r: 15, g: 17, b: 22, alpha: 1 },
    },
  })
    .composite(composites)
    .jpeg({ quality: 86 })
    .toBuffer({ resolveWithObject: true });

  return {
    data: out.data,
    mime: "image/jpeg",
    width: out.info.width,
    height: out.info.height,
    cols,
    rows,
    tileWidth: tileW,
    tileHeight: tileH,
    tileCount: count,
  };
}

// ---------------------------------------------------------------------------
// Animated GIF / WebP multi-frame inspection & extraction (pure sharp)
// ---------------------------------------------------------------------------
export type AnimatedImageInfo = {
  isAnimated: boolean;
  format: string;
  pages: number;
  width: number;
  height: number;
  delaysMs: number[];
  totalDurationMs: number;
};

/** Inspect an image buffer/path to determine whether it is multi-frame animated (GIF / animated WebP). */
export async function inspectAnimatedImage(
  source: Buffer | string,
): Promise<AnimatedImageInfo | undefined> {
  let meta: Metadata;
  try {
    meta = await sharp(source, {
      animated: true,
      limitInputPixels: DEFAULT_MAX_IMAGE_PIXELS,
      failOn: "none",
    }).metadata();
  } catch {
    return undefined;
  }
  const format = (meta.format || "").toLowerCase();
  const pages = Number(meta.pages) || 1;
  const width = Number(meta.width) || 0;
  const height = pages > 1
    ? Number(meta.pageHeight) || Math.max(1, Math.round((Number(meta.height) || 0) / pages))
    : Number(meta.height) || 0;
  const rawDelays = Array.isArray(meta.delay) ? meta.delay : [];
  const delaysMs = Array.from({ length: pages }, (_, i) => {
    const d = Number(rawDelays[i]);
    return Number.isFinite(d) && d > 0 ? d : 100;
  });
  const totalDurationMs = delaysMs.reduce((sum, d) => sum + d, 0);
  return {
    isAnimated: pages > 1 && (format === "gif" || format === "webp"),
    format,
    pages,
    width,
    height,
    delaysMs,
    totalDurationMs,
  };
}

/** Pick evenly spaced 1-based frame indices across `1..totalFrames`, always including first and last. */
export function sampleFrameIndices(totalFrames: number, maxFrames: number): number[] {
  if (totalFrames <= 0) return [];
  if (totalFrames <= maxFrames) {
    return Array.from({ length: totalFrames }, (_, i) => i + 1);
  }
  if (maxFrames <= 1) return [1];
  const indices: number[] = [];
  for (let i = 0; i < maxFrames; i++) {
    const idx = Math.round((i * (totalFrames - 1)) / (maxFrames - 1)) + 1;
    if (indices.at(-1) !== idx) indices.push(idx);
  }
  return indices;
}

export function frameTimestampMs(delaysMs: number[], frame1Based: number): number {
  let ms = 0;
  for (let i = 0; i < Math.min(frame1Based - 1, delaysMs.length); i++) {
    ms += delaysMs[i];
  }
  return ms;
}

export type AnimatedOverviewResult = {
  info: AnimatedImageInfo;
  contactSheet: ContactSheetResult;
  sampledFrames: Array<{ frame: number; timestampMs: number }>;
};

/** Build a labeled contact sheet summarizing an animated GIF or WebP. */
export async function buildAnimatedOverview(
  source: Buffer | string,
  options: { maxFrames?: number; info?: AnimatedImageInfo } = {},
): Promise<AnimatedOverviewResult> {
  const info = options.info ?? (await inspectAnimatedImage(source));
  assert(info && info.isAnimated, "Image is not animated");
  const indices = sampleFrameIndices(info.pages, options.maxFrames ?? DEFAULT_ANIMATED_OVERVIEW_FRAMES);
  const tiles: ContactSheetTile[] = [];
  const sampledFrames: Array<{ frame: number; timestampMs: number }> = [];

  for (const frame of indices) {
    const timestampMs = frameTimestampMs(info.delaysMs, frame);
    const frameBuf = await sharp(source, {
      page: frame - 1,
      pages: 1,
      limitInputPixels: DEFAULT_MAX_IMAGE_PIXELS,
      failOn: "none",
    })
      .png()
      .toBuffer();
    tiles.push({
      buffer: frameBuf,
      label: `#${frame} ${formatMediaTime(timestampMs / 1000)}`,
    });
    sampledFrames.push({ frame, timestampMs });
  }

  const contactSheet = await renderContactSheet(tiles);
  return { info, contactSheet, sampledFrames };
}

export type ExtractedAnimatedFrame = {
  data: Buffer;
  mime: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  frame: number;
  totalFrames: number;
  timestampMs: number;
  resized: boolean;
  crop?: { x: number; y: number; width: number; height: number };
};

/** Extract a single 1-based frame from an animated GIF/WebP at full resolution (with optional crop). */
export async function extractAnimatedFrame(
  source: Buffer | string,
  frame1Based: number,
  options: {
    info?: AnimatedImageInfo;
    crop?: { x: number; y: number; width: number; height: number };
    maxBytes?: number;
  } = {},
): Promise<ExtractedAnimatedFrame> {
  const info = options.info ?? (await inspectAnimatedImage(source));
  assert(info && info.pages >= 1, "Animated image metadata unavailable");
  assert(
    Number.isInteger(frame1Based) && frame1Based >= 1 && frame1Based <= info.pages,
    `frame must be an integer between 1 and ${info.pages}`,
  );
  let pipeline = sharp(source, {
    page: frame1Based - 1,
    pages: 1,
    limitInputPixels: DEFAULT_MAX_IMAGE_PIXELS,
    failOn: "none",
  });

  let regionW = info.width;
  let regionH = info.height;
  let appliedCrop: { x: number; y: number; width: number; height: number } | undefined;
  if (options.crop) {
    const { x, y, width, height } = options.crop;
    assert(x < info.width && y < info.height, `crop origin (${x},${y}) exceeds frame bounds (${info.width}x${info.height})`);
    const w = Math.min(width, info.width - x);
    const h = Math.min(height, info.height - y);
    pipeline = pipeline.extract({ left: x, top: y, width: w, height: h });
    regionW = w;
    regionH = h;
    appliedCrop = { x, y, width: w, height: h };
  }

  const resize = fitImageDimensions(regionW, regionH, DEFAULT_MODEL_MAX_PIXELS, DEFAULT_MODEL_MAX_EDGE);
  if (resize) {
    pipeline = pipeline.resize({
      width: resize.width,
      height: resize.height,
      fit: "inside",
      withoutEnlargement: true,
    });
  }

  const maxBytes = options.maxBytes ?? (25 << 20);
  let outMime = "image/png";
  let out = await pipeline.png().toBuffer({ resolveWithObject: true });
  if (out.data.length > maxBytes) {
    out = await sharp(out.data, { limitInputPixels: DEFAULT_MAX_IMAGE_PIXELS })
      .jpeg({ quality: 88 })
      .toBuffer({ resolveWithObject: true });
    outMime = "image/jpeg";
  }

  return {
    data: out.data,
    mime: outMime,
    width: out.info.width,
    height: out.info.height,
    originalWidth: info.width,
    originalHeight: info.height,
    frame: frame1Based,
    totalFrames: info.pages,
    timestampMs: frameTimestampMs(info.delaysMs, frame1Based),
    resized: Boolean(resize),
    crop: appliedCrop,
  };
}

// ---------------------------------------------------------------------------
// Video probing & frame extraction via ffmpeg / ffprobe
// ---------------------------------------------------------------------------
export type VideoProbe = {
  durationSec: number;
  width: number;
  height: number;
  fps?: number;
  videoCodec?: string;
  hasAudio: boolean;
  audioCodec?: string;
  audioChannels?: number;
  audioSampleRate?: number;
  formatName?: string;
  fileSize: number;
};

let cachedBinaries: { ffmpeg: string; ffprobe: string } | null | undefined;

export function resetFfmpegBinaryCache() {
  cachedBinaries = undefined;
}

function runProcess(
  command: string,
  args: string[],
  options: { signal?: AbortSignal; timeoutMs?: number; maxBufferBytes?: number } = {},
): Promise<{ stdout: Buffer; stderr: string; exitCode: number }> {
  return new Promise((resolve, reject) => {
    const isNodeScript = /\.(?:mjs|cjs|js)$/i.test(command);
    const bin = isNodeScript ? process.execPath : command;
    const binArgs = isNodeScript ? [command, ...args] : args;
    const child = spawn(bin, binArgs, {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    const outChunks: Buffer[] = [];
    const errChunks: Buffer[] = [];
    let outLen = 0;
    const maxOut = options.maxBufferBytes ?? (64 << 20);
    let settled = false;

    const finish = (err?: Error, code?: number) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      options.signal?.removeEventListener("abort", onAbort);
      if (err) reject(err);
      else resolve({ stdout: Buffer.concat(outChunks), stderr: Buffer.concat(errChunks).toString("utf8"), exitCode: code ?? 0 });
    };

    const onAbort = () => {
      try { child.kill(); } catch {}
      finish(new Error("Video processing aborted"));
    };
    if (options.signal?.aborted) {
      onAbort();
      return;
    }
    options.signal?.addEventListener("abort", onAbort, { once: true });

    const timer = options.timeoutMs
      ? setTimeout(() => {
          try { child.kill(); } catch {}
          finish(new Error(`${command} timed out after ${options.timeoutMs}ms`));
        }, options.timeoutMs)
      : undefined;

    child.stdout.on("data", (chunk: Buffer) => {
      outLen += chunk.length;
      if (outLen > maxOut) {
        try { child.kill(); } catch {}
        finish(new Error(`${command} output exceeded ${maxOut} bytes`));
        return;
      }
      outChunks.push(chunk);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      if (errChunks.reduce((n, b) => n + b.length, 0) < 64 * 1024) {
        errChunks.push(chunk);
      }
    });
    child.on("error", (err) => finish(err));
    child.on("close", (code) => finish(undefined, code ?? 1));
  });
}

/** Check whether `ffmpeg` and `ffprobe` are available on PATH or via FFMPEG_PATH/FFPROBE_PATH. */
export async function findFfmpegBinaries(): Promise<{ ffmpeg: string; ffprobe: string } | undefined> {
  if (cachedBinaries !== undefined) return cachedBinaries || undefined;
  const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
  const ffprobe = process.env.FFPROBE_PATH || "ffprobe";
  try {
    const [r1, r2] = await Promise.all([
      runProcess(ffmpeg, ["-version"], { timeoutMs: 5000 }),
      runProcess(ffprobe, ["-version"], { timeoutMs: 5000 }),
    ]);
    if (r1.exitCode === 0 && r2.exitCode === 0) {
      cachedBinaries = { ffmpeg, ffprobe };
      return cachedBinaries;
    }
  } catch {
    // Not installed or not on PATH.
  }
  cachedBinaries = null;
  return undefined;
}

function parseRationalFps(raw?: string): number | undefined {
  if (!raw || typeof raw !== "string") return undefined;
  const [numStr, denStr] = raw.split("/");
  const num = Number(numStr);
  const den = denStr === undefined ? 1 : Number(denStr);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0 || num <= 0) return undefined;
  const val = num / den;
  return val > 0 && val <= 1000 ? Math.round(val * 100) / 100 : undefined;
}

/** Probe video metadata using `ffprobe`. */
export async function probeVideo(filePath: string, signal?: AbortSignal): Promise<VideoProbe> {
  const bins = await findFfmpegBinaries();
  assert(
    bins,
    "视频处理需要 ffmpeg / ffprobe（当前环境未检测到）；请安装 ffmpeg（或在带 ffmpeg 的 Docker 镜像中运行）",
  );
  const res = await runProcess(
    bins.ffprobe,
    ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", filePath],
    { signal, timeoutMs: 20_000 },
  );
  assert(res.exitCode === 0, `ffprobe failed: ${res.stderr.trim() || `exit ${res.exitCode}`}`);
  let parsed: any;
  try {
    parsed = JSON.parse(res.stdout.toString("utf8"));
  } catch {
    assert(false, "ffprobe returned invalid JSON");
  }
  const streams: any[] = Array.isArray(parsed.streams) ? parsed.streams : [];
  const videoStream = streams.find((s) => s.codec_type === "video");
  const audioStream = streams.find((s) => s.codec_type === "audio");
  assert(videoStream, "No video stream found in file");

  const durationCandidates = [
    Number(parsed.format?.duration),
    Number(videoStream.duration),
    Number(audioStream?.duration),
  ].filter((n) => Number.isFinite(n) && n >= 0);
  const durationSec = durationCandidates[0] ?? 0;

  let fileSize = Number(parsed.format?.size);
  if (!Number.isFinite(fileSize) || fileSize <= 0) {
    try {
      fileSize = (await stat(filePath)).size;
    } catch {
      fileSize = 0;
    }
  }

  // Respect rotation metadata if present (e.g. phone portrait videos with 90/270 deg displaymatrix).
  let width = Number(videoStream.width) || 0;
  let height = Number(videoStream.height) || 0;
  const rotation = Number(
    videoStream.tags?.rotate ??
      videoStream.side_data_list?.find((d: any) => typeof d?.rotation === "number")?.rotation ??
      0,
  );
  if (Math.abs(rotation) === 90 || Math.abs(rotation) === 270) {
    [width, height] = [height, width];
  }

  return {
    durationSec: Math.round(durationSec * 100) / 100,
    width,
    height,
    fps: parseRationalFps(videoStream.avg_frame_rate) ?? parseRationalFps(videoStream.r_frame_rate),
    videoCodec: typeof videoStream.codec_name === "string" ? videoStream.codec_name : undefined,
    hasAudio: Boolean(audioStream),
    audioCodec: typeof audioStream?.codec_name === "string" ? audioStream.codec_name : undefined,
    audioChannels: Number(audioStream?.channels) || undefined,
    audioSampleRate: Number(audioStream?.sample_rate) || undefined,
    formatName: typeof parsed.format?.format_name === "string" ? parsed.format.format_name : undefined,
    fileSize,
  };
}

/** Pick evenly spaced timestamps (seconds) across a video or window `[startSec, endSec]`. */
export function sampleVideoTimestamps(
  durationSec: number,
  maxFrames: number,
  window?: { startSec?: number; endSec?: number },
): number[] {
  const safeDuration = Math.max(0, Number.isFinite(durationSec) ? durationSec : 0);
  const start = Math.max(0, Math.min(safeDuration, window?.startSec ?? 0));
  const rawEnd = window?.endSec !== undefined ? Math.min(safeDuration, window.endSec) : safeDuration;
  const end = Math.max(start, rawEnd);
  const span = end - start;
  const count = Math.max(1, Math.min(maxFrames, span <= 0.2 ? 1 : maxFrames));
  if (count === 1 || span <= 0.05) {
    return [Math.round(start * 100) / 100];
  }
  // Avoid landing past the very last keyframe/EOS by nudging the tail slightly inward.
  const effectiveEnd = span > 0.4 ? Math.max(start, end - Math.min(0.15, span * 0.02)) : end;
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = start + ((effectiveEnd - start) * i) / (count - 1);
    const rounded = Math.round(t * 100) / 100;
    if (out.at(-1) !== rounded) out.push(rounded);
  }
  return out;
}

async function extractSingleVideoFrame(
  ffmpegBin: string,
  filePath: string,
  timestampSec: number,
  options: { maxEdge?: number; signal?: AbortSignal } = {},
): Promise<Buffer | undefined> {
  const args = [
    "-hide_banner",
    "-loglevel",
    "error",
    "-ss",
    String(Math.max(0, timestampSec)),
    "-i",
    filePath,
    "-frames:v",
    "1",
  ];
  if (options.maxEdge && options.maxEdge > 0) {
    args.push(
      "-vf",
      `scale='min(${options.maxEdge},iw)':'min(${options.maxEdge},ih)':force_original_aspect_ratio=decrease`,
    );
  }
  args.push("-f", "image2pipe", "-vcodec", "png", "pipe:1");
  const res = await runProcess(ffmpegBin, args, { signal: options.signal, timeoutMs: 25_000 });
  if (res.exitCode !== 0 || !res.stdout.length) return undefined;
  return res.stdout;
}

export type ExtractedVideoFrame = {
  timestampSec: number;
  buffer: Buffer;
};

/** Extract frames at specific timestamps (seconds) with bounded parallelism. */
export async function extractVideoFrames(
  filePath: string,
  timestampsSec: number[],
  options: { durationSec?: number; maxEdge?: number; signal?: AbortSignal } = {},
): Promise<ExtractedVideoFrame[]> {
  const bins = await findFfmpegBinaries();
  assert(
    bins,
    "视频处理需要 ffmpeg / ffprobe（当前环境未检测到）；请安装 ffmpeg（或在带 ffmpeg 的 Docker 镜像中运行）",
  );
  const results: Array<ExtractedVideoFrame | undefined> = new Array(timestampsSec.length);
  let cursor = 0;
  const concurrency = Math.min(3, timestampsSec.length);
  const workers = Array.from({ length: concurrency }, async () => {
    while (cursor < timestampsSec.length) {
      const idx = cursor++;
      const t = Math.max(0, timestampsSec[idx]);
      let buf = await extractSingleVideoFrame(bins.ffmpeg, filePath, t, options);
      // Fallback near EOF: step back slightly if seeking landed after last decodable frame.
      if (!buf && t > 0) {
        const retryT = Math.max(0, Math.min(t - 0.25, (options.durationSec ?? t) - 0.25));
        buf = await extractSingleVideoFrame(bins.ffmpeg, filePath, retryT, options);
      }
      if (!buf && idx === 0) {
        buf = await extractSingleVideoFrame(bins.ffmpeg, filePath, 0, options);
      }
      if (buf) results[idx] = { timestampSec: t, buffer: buf };
    }
  });
  await Promise.all(workers);
  return results.filter((item): item is ExtractedVideoFrame => Boolean(item));
}

export type VideoOverviewResult = {
  probe: VideoProbe;
  contactSheet: ContactSheetResult;
  sampledTimestamps: number[];
};

/** Probe a video and render a labeled contact sheet summarizing its timeline. */
export async function buildVideoOverview(
  filePath: string,
  options: { maxFrames?: number; signal?: AbortSignal } = {},
): Promise<VideoOverviewResult> {
  const probe = await probeVideo(filePath, options.signal);
  const maxFrames =
    options.maxFrames ??
    (probe.durationSec <= 2 ? 4 : probe.durationSec <= 8 ? 6 : probe.durationSec <= 20 ? 9 : DEFAULT_VIDEO_OVERVIEW_FRAMES);
  const timestamps = sampleVideoTimestamps(probe.durationSec, maxFrames);
  const extracted = await extractVideoFrames(filePath, timestamps, {
    durationSec: probe.durationSec,
    maxEdge: 720,
    signal: options.signal,
  });
  assert(extracted.length > 0, "Failed to extract any video frames");
  const tiles: ContactSheetTile[] = extracted.map((item) => ({
    buffer: item.buffer,
    label: formatMediaTime(item.timestampSec),
  }));
  const contactSheet = await renderContactSheet(tiles);
  return {
    probe,
    contactSheet,
    sampledTimestamps: extracted.map((item) => item.timestampSec),
  };
}

/** Run `fn` against a temporary on-disk copy of a video buffer (required for MP4 moov seeking). */
export async function withTempVideoFile<T>(
  data: Uint8Array,
  extHint: string,
  fn: (filePath: string) => Promise<T>,
): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "vega-video-"));
  const safeExt = /^\.[a-z0-9]{1,8}$/i.test(extHint) ? extHint.toLowerCase() : ".mp4";
  const filePath = join(dir, `clip${safeExt}`);
  try {
    await writeFile(filePath, data);
    return await fn(filePath);
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

export function formatVideoMetadataSummary(probe: VideoProbe): string {
  const parts = [
    `duration=${formatMediaTime(probe.durationSec)} (${probe.durationSec}s)`,
    probe.width && probe.height ? `${probe.width}x${probe.height}` : "",
    probe.fps ? `${probe.fps}fps` : "",
    probe.videoCodec ? `video=${probe.videoCodec}` : "",
    probe.hasAudio
      ? `audio=${probe.audioCodec || "yes"}${probe.audioSampleRate ? `/${probe.audioSampleRate}Hz` : ""}`
      : "audio=none",
  ].filter(Boolean);
  return parts.join(", ");
}
