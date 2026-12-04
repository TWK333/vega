import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";
import {
  createError,
  defineEventHandler,
  getRequestHeader,
  getRequestURL,
  setHeader,
  setResponseStatus,
  type H3Event,
} from "h3";
import { spaPage } from "../core/spa";

const compressGzip = promisify(gzip);
const compressBrotli = promisify(brotliCompress);

type CachedIndex = {
  html: string;
  etag: string;
  br?: Buffer;
  gz?: Buffer;
};

/** RFC 9110 weak ETag comparison for If-None-Match headers. */
export function etagMatches(header: string | undefined, etag: string): boolean {
  if (!header) return false;
  const trimmed = header.trim();
  if (trimmed === "*") return true;
  const target = etag.replace(/^W\//, "");
  for (const part of trimmed.split(",")) {
    const candidate = part.trim().replace(/^W\//, "");
    if (candidate && candidate === target) return true;
  }
  return false;
}

export function createSpaHandler(loadIndex: () => Promise<string>) {
  let cached: CachedIndex | undefined;
  let loading: Promise<CachedIndex> | undefined;

  async function getIndex(): Promise<CachedIndex> {
    if (cached) return cached;
    if (!loading) {
      loading = (async () => {
        const html = await loadIndex();
        const etag = 'W/"' + createHash("sha256").update(html).digest("base64url").slice(0, 22) + '"';
        const bytes = Buffer.byteLength(html, "utf8");
        let br: Buffer | undefined;
        let gz: Buffer | undefined;
        if (bytes >= 512) {
          [br, gz] = await Promise.all([
            compressBrotli(html, {
              params: {
                [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
                [constants.BROTLI_PARAM_QUALITY]: 4,
              },
            }),
            compressGzip(html, { level: 5 }),
          ]);
        }
        const entry: CachedIndex = { html, etag, br, gz };
        cached = entry;
        return entry;
      })().finally(() => {
        loading = undefined;
      });
    }
    return await loading;
  }

  return async (event: H3Event) => {
    if (!spaPage(event.method, getRequestURL(event).pathname)) {
      throw createError({ statusCode: 404, statusMessage: "Not Found" });
    }
    const entry = await getIndex();
    setHeader(event, "Cache-Control", "no-cache");
    setHeader(event, "ETag", entry.etag);
    setHeader(event, "Vary", "Accept-Encoding");
    if (etagMatches(getRequestHeader(event, "if-none-match"), entry.etag)) {
      setResponseStatus(event, 304);
      return null;
    }
    setHeader(event, "Content-Type", "text/html; charset=utf-8");
    if (event.method === "HEAD") return "";
    const accept = getRequestHeader(event, "accept-encoding") || "";
    if (entry.br && /\bbr\b/i.test(accept)) {
      setHeader(event, "Content-Encoding", "br");
      return entry.br;
    }
    if (entry.gz && /\bgzip\b/i.test(accept)) {
      setHeader(event, "Content-Encoding", "gzip");
      return entry.gz;
    }
    return entry.html;
  };
}

// Unmatched non-API paths: app pages get cached index.html + ETag (with 304 and pre-compressed payloads), the rest 404.
export default defineEventHandler(
  createSpaHandler(() => $fetch<string>("/index.html", { responseType: "text" })),
);
