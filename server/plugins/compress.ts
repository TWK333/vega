import { defineNitroPlugin } from "nitropack/runtime/plugin";
import { getRequestHeader, setResponseHeader, removeResponseHeader, type H3Event } from "h3";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const compressGzip = promisify(gzip);
const compressBrotli = promisify(brotliCompress);
export const MIN_BYTES = 2048;

const COMPRESSIBLE_PREVIEW_MIMES = new Set([
  "text/html",
  "text/css",
  "text/javascript",
  "application/javascript",
  "application/x-javascript",
  "application/json",
  "image/svg+xml",
  "text/plain",
  "application/xml",
  "text/xml",
]);

const COMPRESSIBLE_PREVIEW_EXT = /\.(?:html?|css|m?js|json|svg)$/i;

export function isCompressiblePreviewMime(
  contentType: string | number | string[] | undefined,
  path: string,
): boolean {
  const raw = Array.isArray(contentType) ? contentType[0] : contentType;
  const mime = typeof raw === "string" ? raw.split(";")[0].trim().toLowerCase() : "";
  if (mime) return COMPRESSIBLE_PREVIEW_MIMES.has(mime);
  const cleanPath = path.split("?")[0];
  return COMPRESSIBLE_PREVIEW_EXT.test(cleanPath);
}

function appendVaryAcceptEncoding(event: H3Event) {
  const existing = event.node.res.getHeader("vary");
  const list = Array.isArray(existing)
    ? existing.join(", ")
    : typeof existing === "string"
      ? existing
      : "";
  if (!list) {
    setResponseHeader(event, "Vary", "Accept-Encoding");
    return;
  }
  if (!/\baccept-encoding\b/i.test(list)) {
    setResponseHeader(event, "Vary", list + ", Accept-Encoding");
  }
}

async function compressBuffer(input: string | Buffer, useBrotli: boolean): Promise<Buffer> {
  return useBrotli
    ? await compressBrotli(input, {
        params: {
          [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
          [constants.BROTLI_PARAM_QUALITY]: 4,
        },
      })
    : await compressGzip(input, { level: 5 });
}

export async function applyCompression(event: H3Event, response: { body?: unknown }) {
  if (event.node.res.headersSent) return;
  if (event.node.res.getHeader("content-encoding")) return;
  const path = event.path || "";
  const isApi = path.startsWith("/api/");
  const isPreview = path.startsWith("/preview/");
  if (!isApi && !isPreview) return;

  const body = response.body;
  const accept = getRequestHeader(event, "accept-encoding") || "";
  const useBrotli = /\bbr\b/i.test(accept);
  const useGzip = !useBrotli && /\bgzip\b/i.test(accept);
  if (!useBrotli && !useGzip) return;

  if (
    isApi &&
    body &&
    typeof body === "object" &&
    (Array.isArray(body) || Object.getPrototypeOf(body) === Object.prototype)
  ) {
    const json = JSON.stringify(body);
    if (json.length < MIN_BYTES && Buffer.byteLength(json, "utf8") < MIN_BYTES) {
      // Reuse the serialized string so Nitro/H3 skips a second JSON.stringify pass on small responses.
      setResponseHeader(event, "Content-Type", "application/json; charset=utf-8");
      response.body = json;
      return;
    }
    const data = await compressBuffer(json, useBrotli);
    setResponseHeader(event, "Content-Type", "application/json; charset=utf-8");
    setResponseHeader(event, "Content-Encoding", useBrotli ? "br" : "gzip");
    appendVaryAcceptEncoding(event);
    removeResponseHeader(event, "Content-Length");
    response.body = data;
    return;
  }

  if (
    isPreview &&
    event.method === "GET" &&
    event.node.res.statusCode === 200 &&
    !event.node.res.getHeader("content-range") &&
    (Buffer.isBuffer(body) || typeof body === "string")
  ) {
    if (!isCompressiblePreviewMime(event.node.res.getHeader("content-type"), path)) return;
    const size = Buffer.isBuffer(body) ? body.byteLength : Buffer.byteLength(body, "utf8");
    if (size < MIN_BYTES) return;
    const data = await compressBuffer(body, useBrotli);
    setResponseHeader(event, "Content-Encoding", useBrotli ? "br" : "gzip");
    appendVaryAcceptEncoding(event);
    removeResponseHeader(event, "Content-Length");
    response.body = data;
  }
}

/**
 * JSON API responses (session histories, bootstrap) and compressible static preview assets under /preview/** are
 * compressed when the browser accepts Brotli or gzip. Small JSON responses reuse their already-serialized string so
 * Nitro does not run JSON.stringify twice. Runs on the zlib thread pool, never blocking the event loop.
 */
export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook("beforeResponse", async (event, response) => {
    await applyCompression(event, response);
  });

  // Preview routes using h3's send(event, buffer) bypass beforeResponse and write directly to res.end(buffer);
  // intercept single-shot /preview/** GET responses cleanly without double-compressing.
  nitro.hooks.hook("request", (event) => {
    const path = event.path || "";
    if (!path.startsWith("/preview/") || event.method !== "GET") return;
    const accept = getRequestHeader(event, "accept-encoding") || "";
    const useBrotli = /\bbr\b/i.test(accept);
    const useGzip = !useBrotli && /\bgzip\b/i.test(accept);
    if (!useBrotli && !useGzip) return;

    const res = event.node.res;
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    let streamed = false;

    res.write = ((...args: Parameters<typeof res.write>) => {
      streamed = true;
      return origWrite(...args);
    }) as typeof res.write;

    res.end = ((...args: any[]) => {
      res.end = origEnd as typeof res.end;
      res.write = origWrite as typeof res.write;
      const [chunk, encoding, cb] = args;
      const done = typeof encoding === "function" ? encoding : typeof cb === "function" ? cb : undefined;
      const enc = typeof encoding === "string" ? (encoding as BufferEncoding) : undefined;
      if (
        streamed ||
        res.headersSent ||
        res.statusCode !== 200 ||
        res.getHeader("content-encoding") ||
        res.getHeader("content-range") ||
        !(Buffer.isBuffer(chunk) || typeof chunk === "string") ||
        !isCompressiblePreviewMime(res.getHeader("content-type"), path)
      ) {
        return (origEnd as (...a: any[]) => any)(...args);
      }
      const payload = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, enc || "utf8");
      if (payload.byteLength < MIN_BYTES) {
        return (origEnd as (...a: any[]) => any)(...args);
      }
      // Mark the h3 event as handled synchronously before yielding to the zlib thread pool;
      // otherwise h3's send() resolves before origEnd() runs, sees !event.handled, and overwrites
      // the 200 preview response with an empty 204 No Content (blank white page).
      (event as any)._handled = true;
      void compressBuffer(payload, useBrotli).then(
        (compressed) => {
          if (!res.headersSent && !res.destroyed) {
            res.setHeader("Content-Encoding", useBrotli ? "br" : "gzip");
            appendVaryAcceptEncoding(event);
            res.removeHeader("Content-Length");
            if (done) origEnd(compressed, done);
            else origEnd(compressed);
          } else {
            done?.();
          }
        },
        () => {
          if (!res.headersSent && !res.destroyed) {
            if (done) origEnd(payload, done);
            else origEnd(payload);
          } else {
            done?.();
          }
        },
      );
      return res;
    }) as typeof res.end;
  });
});
