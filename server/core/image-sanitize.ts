import sharp, { type Metadata, type Sharp } from "sharp";

export const MODEL_IMAGE_FORMATS = new Set(["png", "jpeg", "webp", "gif"]);
export const MODEL_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
export const DEFAULT_MAX_IMAGE_PIXELS = 512_000_000;
export const DEFAULT_INLINE_IMAGE_BYTES = 25 << 20;

export type SanitizedImage = {
  data: Buffer;
  mime: string;
  width?: number;
  height?: number;
  repaired: boolean;
  transcoded: boolean;
};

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
 * Validate an image buffer for LLM vision APIs (must decode cleanly with no truncation, and use
 * webp/png/jpeg/gif). Valid supported images are returned untouched (zero re-encoding). Truncated
 * or unsupported-format images (e.g. BMP/TIFF/AVIF/SVG) are leniently repaired or transcoded into
 * a verified valid PNG/JPEG. Completely unreadable data throws an error.
 */
export async function sanitizeImageBuffer(
  data: Buffer,
  options: {
    maxPixels?: number;
    maxBytes?: number;
    forceReencode?: boolean;
  } = {},
): Promise<SanitizedImage> {
  const maxPixels = options.maxPixels ?? DEFAULT_MAX_IMAGE_PIXELS;
  const maxBytes = options.maxBytes ?? DEFAULT_INLINE_IMAGE_BYTES;

  // Handle uncompressed BMP explicitly because sharp does not bundle ImageMagick.
  const bmp = decodeUncompressedBmp(data);
  if (bmp) {
    const encoded = await encodeValidModelImage(
      sharp(bmp.raw, { raw: { width: bmp.width, height: bmp.height, channels: 4 } }),
      false,
      maxBytes,
      maxPixels,
    );
    return { ...encoded, repaired: false, transcoded: true };
  }

  let metadata: Metadata;
  try {
    metadata = await sharp(data, { limitInputPixels: maxPixels, sequentialRead: true, failOn: "none" }).metadata();
  } catch (error: any) {
    throw new Error(`Invalid or unsupported image: ${error?.message || error}`);
  }

  const supportedMime = modelImageMime(metadata.format);
  const preferJpeg = supportedMime === "image/jpeg";

  if (!options.forceReencode && supportedMime) {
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
        return { ...encoded, repaired: true, transcoded: encoded.mime !== supportedMime };
      } catch (repairError: any) {
        throw new Error(`Corrupted or truncated image could not be decoded: ${repairError?.message || repairError}`);
      }
    }
  }

  // Either forceReencode (e.g. normalizing to clean 8-bit sRGB after upstream rejection)
  // or an unsupported container format (e.g. tiff, heif/avif, svg) that sharp can transcode.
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
    if (options.forceReencode) pipeline = pipeline.toColorspace("srgb");
    const encoded = await encodeValidModelImage(pipeline, preferJpeg, maxBytes, maxPixels);
    return {
      ...encoded,
      repaired,
      transcoded: !supportedMime || encoded.mime !== supportedMime,
    };
  } catch (error: any) {
    throw new Error(`Unsupported or corrupted image could not be transcoded: ${error?.message || error}`);
  }
}

/** Match HTTP 400 upstream errors caused by an unsupported, invalid, or corrupted image in the request. */
export function isInvalidImageError(message: string | undefined): boolean {
  if (!message) return false;
  return (
    /unsupported image/i.test(message) ||
    /invalid[_ ]image|image.*(?:is )?invalid|corrupt(?:ed)?.*image|image.*corrupt/i.test(message) ||
    /(?:could not|cannot|unable to|failed to) (?:process|decode|parse|load) (?:the )?image/i.test(message) ||
    /image.*(?:could not|cannot|unable to|failed to) be (?:decoded|processed|parsed)/i.test(message) ||
    /invalid base64 image|image_url.*(?:invalid|unsupported)|(?:invalid|unsupported).*image_url/i.test(message)
  );
}
