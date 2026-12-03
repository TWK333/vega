import { defineNitroPlugin } from "nitropack/runtime";
import { getRequestHeader, setResponseHeader, removeResponseHeader } from "h3";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const compressGzip = promisify(gzip);
const compressBrotli = promisify(brotliCompress);
const MIN_BYTES = 2048;

/**
 * JSON API responses (session histories, bootstrap) are compressed when the browser accepts it; chat history shrinks
 * to a third or less. Prefers Brotli (quality 4, text mode) over gzip for smaller payloads on slow networks. Runs on
 * the zlib thread pool, so a large history never blocks the event loop. Binary, streamed and already-sent responses
 * are left alone; a proxy that also compresses skips responses that already carry an encoding.
 */
export default defineNitroPlugin((nitro) => {
  nitro.hooks.hook("beforeResponse", async (event, response) => {
    const body = response.body;
    if (!event.path.startsWith("/api/") || event.node.res.headersSent) return;
    if (!body || typeof body !== "object" || !(Array.isArray(body) || Object.getPrototypeOf(body) === Object.prototype)) return;
    const accept = getRequestHeader(event, "accept-encoding") || "";
    const useBrotli = /\bbr\b/i.test(accept);
    const useGzip = !useBrotli && /\bgzip\b/i.test(accept);
    if (!useBrotli && !useGzip) return;
    const json = JSON.stringify(body);
    if (json.length < MIN_BYTES) return;
    const data = useBrotli
      ? await compressBrotli(json, {
          params: {
            [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
            [constants.BROTLI_PARAM_QUALITY]: 4,
          },
        })
      : await compressGzip(json, { level: 5 });
    setResponseHeader(event, "Content-Type", "application/json; charset=utf-8");
    setResponseHeader(event, "Content-Encoding", useBrotli ? "br" : "gzip");
    setResponseHeader(event, "Vary", "Accept-Encoding");
    removeResponseHeader(event, "Content-Length");
    response.body = data;
  });
});
