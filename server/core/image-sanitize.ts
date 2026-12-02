import sharp, { type Metadata, type Sharp } from "sharp";

export const MODEL_IMAGE_FORMATS = new Set(["png", "jpeg", "webp", "gif"]);
export const MODEL_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
export const DEFAULT_MAX_IMAGE_PIXELS = 512_000_000;
export const DEFAULT_INLINE_IMAGE_BYTES = 25 << 20;
/** Conservative default per-image limits safe for mainstream LLM vision APIs (allows 4K/5K untouched, caps giant boards). */
export const DEFAULT_MODEL_MAX_PIXELS = 16_000_000;
export const DEFAULT_MODEL_MAX_EDGE = 7680;
/** Downscale targets used when an upstream API rejects an image for exceeding pixel/dimension limits. */
export const RECOVERY_DOWNSCALE_MAX_PIXELS = 4_000_000;
export const RECOVERY_DOWNSCALE_MAX_EDGE = 2000;
export const RECOVERY_COMPACT_MAX_PIXELS = 1_000_000;
export const RECOVERY_COMPACT_MAX_EDGE = 1024;

export type SanitizedImage = {
  data: Buffer;
  mime: string;
  width?: number;
  height?: number;
  repaired: boolean;
  transcoded: boolean;
  resized: boolean;
};

/**
 * Compute proportional target dimensions so width*height <= maxOutputPixels and max(width, height) <= maxOutputEdge.
 * Returns undefined when the image already fits within the limits (or limits are disabled / dimensions unknown).
 */
export function fitImageDimensions(
  width?: number,
  height?: number,
  maxOutputPixels?: number,
  maxOutputEdge?: number,
): { width: number; height: number } | undefined {
  if (!(width && height && width > 0 && height > 0)) return undefined;
  let scale = 1;
  if (maxOutputEdge && Number.isFinite(maxOutputEdge) && maxOutputEdge > 0 && Math.max(width, height) > maxOutputEdge) {
    scale = Math.min(scale, maxOutputEdge / Math.max(width, height));
  }
  if (maxOutputPixels && Number.isFinite(maxOutputPixels) && maxOutputPixels > 0 && width * height > maxOutputPixels) {
    scale = Math.min(scale, Math.sqrt(maxOutputPixels / (width * height)));
  }
  if (scale >= 1) return undefined;
  const outW = Math.max(1, Math.floor(width * scale));
  const outH = Math.max(1, Math.floor(height * scale));
  if (outW >= width && outH >= height) return undefined;
  return { width: outW, height: outH };
}

/** Normalize sharp format string to canonical MIME type for LLM vision APIs. */
export function modelImageMime(format?: string): string | undefined {
  const f = (format || "").toLowerCase();
  if (f === "jpg" || f === "jpeg") return "image/jpeg";
  if (f === "png") return "image/png";
  if (f === "webp") return "image/webp";
  if (f === "gif") return "image/gif";
  return undefined;
}

/**
 * Decode standard uncompressed Windows BMP (24-bit or 32-bit BI_RGB) into raw RGBA pixels
 * so sharp (built without ImageMagick) can transcode BMPs into model-supported PNG.
 */
function decodeUncompressedBmp(data: Buffer): { raw: Buffer; width: number; height: number } | undefined {
  if (data.length < 54 || data[0] !== 0x42 || data[1] !== 0x4d) return undefined;
  const pixelOffset = data.readUInt32LE(10);
  const dibSize = data.readUInt32LE(14);
  if (dibSize < 40 || pixelOffset < 14 + dibSize || pixelOffset >= data.length) return undefined;
  const width = data.readInt32LE(18);
  const rawHeight = data.readInt32LE(22);
  const planes = data.readUInt16LE(26);
  const bpp = data.readUInt16LE(28);
  const compression = data.readUInt32LE(30);
  const topDown = rawHeight < 0;
  const height = Math.abs(rawHeight);
  if (planes !== 1 || compression !== 0 || (bpp !== 24 && bpp !== 32)) return undefined;
  if (width <= 0 || height <= 0 || width > 32768 || height > 32768 || width * height > 64_000_000) return undefined;
  const bytesPerPixel = bpp / 8;
  const rowStride = Math.ceil((width * bytesPerPixel) / 4) * 4;
  if (pixelOffset + rowStride * height > data.length) return undefined;
  const raw = Buffer.allocUnsafe(width * height * 4);
  for (let y = 0; y < height; y++) {
    const srcY = topDown ? y : height - 1 - y;
    const srcRow = pixelOffset + srcY * rowStride;
    const dstRow = y * width * 4;
    for (let x = 0; x < width; x++) {
      const s = srcRow + x * bytesPerPixel;
      const d = dstRow + x * 4;
      raw[d] = data[s + 2]; // R
      raw[d + 1] = data[s + 1]; // G
      raw[d + 2] = data[s]; // B
      raw[d + 3] = bytesPerPixel === 4 ? data[s + 3] : 255; // A
    }
  }
  return { raw, width, height };
}

async function encodeValidModelImage(
  pipeline: Sharp,
  preferJpeg: boolean,
  maxBytes: number,
  maxPixels: number,
): Promise<{ data: Buffer; mime: string; width?: number; height?: number }> {
  let outMime = preferJpeg ? "image/jpeg" : "image/png";
  let out = await (preferJpeg ? pipeline.jpeg({ quality: 90 }) : pipeline.png()).toBuffer({ resolveWithObject: true });
  if (out.data.length > maxBytes && outMime !== "image/jpeg") {
    out = await sharp(out.data, { limitInputPixels: maxPixels }).jpeg({ quality: 88 }).toBuffer({ resolveWithObject: true });
    outMime = "image/jpeg";
  }
  // Verify the encoded output passes strict decode so we never emit broken bytes.
  await sharp(out.data, { limitInputPixels: maxPixels, sequentialRead: true, failOn: "truncated" }).stats();
  return {
    data: out.data,
    mime: outMime,
    width: out.info.width,
    height: out.info.height,
  };
}

/**
 * Validate an image buffer for LLM vision APIs (must decode cleanly with no truncation, fit within
 * model pixel/edge limits, and use webp/png/jpeg/gif). Valid supported images within limits are
 * returned untouched (zero re-encoding). Truncated, oversized, or unsupported-format images
 * (e.g. BMP/TIFF/AVIF/SVG) are leniently repaired, resized, or transcoded into a verified valid
 * PNG/JPEG. Completely unreadable data throws an error.
 */
export async function sanitizeImageBuffer(
  data: Buffer,
  options: {
    maxPixels?: number;
    maxBytes?: number;
    maxOutputPixels?: number;
    maxOutputEdge?: number;
    forceReencode?: boolean;
  } = {},
): Promise<SanitizedImage> {
  const maxPixels = options.maxPixels ?? DEFAULT_MAX_IMAGE_PIXELS;
  const maxBytes = options.maxBytes ?? DEFAULT_INLINE_IMAGE_BYTES;
  const maxOutputPixels =
    options.maxOutputPixels === undefined ? DEFAULT_MODEL_MAX_PIXELS : options.maxOutputPixels;
  const maxOutputEdge =
    options.maxOutputEdge === undefined ? DEFAULT_MODEL_MAX_EDGE : options.maxOutputEdge;

  // Handle uncompressed BMP explicitly because sharp does not bundle ImageMagick.
  const bmp = decodeUncompressedBmp(data);
  if (bmp) {
    const bmpResize = fitImageDimensions(bmp.width, bmp.height, maxOutputPixels, maxOutputEdge);
    let pipeline = sharp(bmp.raw, { raw: { width: bmp.width, height: bmp.height, channels: 4 } });
    if (bmpResize) {
      pipeline = pipeline.resize({
        width: bmpResize.width,
        height: bmpResize.height,
        fit: "inside",
        withoutEnlargement: true,
      });
    }
    const encoded = await encodeValidModelImage(pipeline, false, maxBytes, maxPixels);
    return { ...encoded, repaired: false, transcoded: true, resized: Boolean(bmpResize) };
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(data, { limitInputPixels: maxPixels, sequentialRead: true, failOn: "none" }).metadata();
  } catch (error: any) {
    throw new Error(`Invalid or unsupported image: ${error?.message || error}`);
  }

  const supportedMime = modelImageMime(metadata.format);
  const preferJpeg = supportedMime === "image/jpeg";
  const resizeTarget = fitImageDimensions(metadata.width, metadata.height, maxOutputPixels, maxOutputEdge);

  if (!options.forceReencode && supportedMime && !resizeTarget) {
    try {
      // Streaming decode check: catches truncated IDAT/missing IEND, premature JPEG EOF, bad WebP/GIF streams.
      await sharp(data, { limitInputPixels: maxPixels, sequentialRead: true, failOn: "truncated" }).stats();
      return {
        data,
        mime: supportedMime,
        width: metadata.width,
        height: metadata.height,
        repaired: false,
        transcoded: false,
        resized: false,
      };
    } catch {
      // Truncated or partially corrupted image: attempt lenient decode + strict re-encode.
      try {
        const encoded = await encodeValidModelImage(
          sharp(data, { limitInputPixels: maxPixels, sequentialRead: true, failOn: "none" }),
          preferJpeg,
          maxBytes,
          maxPixels,
        );
        return { ...encoded, repaired: true, transcoded: encoded.mime !== supportedMime, resized: false };
      } catch (repairError: any) {
        throw new Error(`Corrupted or truncated image could not be decoded: ${repairError?.message || repairError}`);
      }
    }
  }

  // Either resizeTarget (exceeds model pixel/edge limits), forceReencode (e.g. normalizing to clean
  // 8-bit sRGB after upstream rejection), or an unsupported container format (e.g. tiff, heif/avif, svg).
  let repaired = false;
  if (supportedMime) {
    try {
      await sharp(data, { limitInputPixels: maxPixels, sequentialRead: true, failOn: "truncated" }).stats();
    } catch {
      repaired = true;
    }
  }
  try {
    let pipeline = sharp(data, { limitInputPixels: maxPixels, sequentialRead: true, failOn: "none" });
    if (resizeTarget) {
      pipeline = pipeline.resize({
        width: resizeTarget.width,
        height: resizeTarget.height,
        fit: "inside",
        withoutEnlargement: true,
      });
    }
    if (options.forceReencode) pipeline = pipeline.toColorspace("srgb");
    const encoded = await encodeValidModelImage(pipeline, preferJpeg, maxBytes, maxPixels);
    return {
      ...encoded,
      repaired,
      transcoded: !supportedMime || encoded.mime !== supportedMime,
      resized: Boolean(resizeTarget),
    };
  } catch (error: any) {
    throw new Error(`Unsupported or corrupted image could not be transcoded: ${error?.message || error}`);
  }
}

/** Match HTTP 400 upstream errors caused by image pixel, dimension, resolution, or per-image size limits. */
export function isOversizedImageError(message: string | undefined): boolean {
  if (!message) return false;
  return (
    /image.*(?:exceeds?|over|above|too (?:large|big|many)).*(?:pixel|dimension|resolution|size|width|height|mb|mib|bytes)/i.test(message) ||
    /(?:pixel|dimension|resolution|width|height).*(?:exceeds?|too (?:large|big|many)).*image/i.test(message) ||
    /(?:maximum|max) allowed (?:total )?pixels|too many pixels|image (?:is )?too (?:large|big)/i.test(message)
  );
}

/** Match HTTP 400 upstream errors caused by an unsupported, invalid, corrupted, or oversized image in the request. */
export function isInvalidImageError(message: string | undefined): boolean {
  if (!message) return false;
  return (
    isOversizedImageError(message) ||
    /unsupported image/i.test(message) ||
    /invalid[_ ]image|image.*(?:is )?invalid|corrupt(?:ed)?.*image|image.*corrupt/i.test(message) ||
    /(?:could not|cannot|unable to|failed to) (?:process|decode|parse|load) (?:the )?image/i.test(message) ||
    /image.*(?:could not|cannot|unable to|failed to) be (?:decoded|processed|parsed)/i.test(message) ||
    /invalid base64 image|image_url.*(?:invalid|unsupported)|(?:invalid|unsupported).*image_url/i.test(message)
  );
}

/** Match HTTP 400 upstream errors caused by unsupported or rejected native video_url inputs. */
export function isInvalidVideoError(message: string | undefined): boolean {
  if (!message) return false;
  return (
    /video_url/i.test(message) ||
    /unsupported video|video.*(?:not supported|unsupported|invalid|too (?:large|big|long))/i.test(message) ||
    /(?:does not|doesn't|not) support.*video|invalid.*video|unknown.*type.*video/i.test(message) ||
    /(?:could not|cannot|unable to|failed to) (?:process|decode|parse|load) (?:the )?video/i.test(message)
  );
}
