import { randomBytes } from "node:crypto";
import * as filesystem from "node:fs/promises";
import http, { type IncomingMessage } from "node:http";
import https from "node:https";
import { connect as netConnect, type Socket } from "node:net";
import { basename, extname, join, resolve } from "node:path";
import { connect as tlsConnect } from "node:tls";
import { assert, httpURL, sleep } from "./util";

export type BrowserCookie = {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  expires?: number;
  secure?: boolean;
};

export type RangeDownloadFs = Pick<
  typeof filesystem,
  "mkdir" | "stat" | "rename" | "rm" | "writeFile"
> &
  Partial<Pick<typeof filesystem, "open">>;

export type RangeDownloadOptions = {
  url: string;
  directory: string;
  filename?: string;
  cookies?: BrowserCookie[];
  referer?: string;
  userAgent?: string;
  proxy?: string;
  chunkBytes?: number;
  maxChunkRetries?: number;
  maxUrlRefreshes?: number;
  requestTimeoutMs?: number;
  maxBytes?: number;
  retryBaseMs?: number;
  signal?: AbortSignal;
  fs?: RangeDownloadFs;
};

export type RangeDownloadResult = {
  url: string;
  finalUrl: string;
  savedPath: string;
  bytesReceived: number;
  totalBytes: number;
  mime: string;
  chunkCount: number;
  chunkRetries: number;
  urlRefreshes: number;
  usedRange: boolean;
};

const DEFAULT_CHUNK_BYTES = 1 << 20; // 1 MiB
const DEFAULT_MAX_BYTES = 128 << 20; // 128 MiB
const DEFAULT_MAX_CHUNK_RETRIES = 4;
const DEFAULT_MAX_URL_REFRESHES = 3;
const DEFAULT_REQUEST_TIMEOUT_MS = 30_000;
const DEFAULT_RETRY_BASE_MS = 300;
const MAX_REDIRECTS = 10;

const RETRYABLE_HTTP_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

export function cookieHeaderForUrl(targetUrl: string, cookies: BrowserCookie[] = []): string {
  if (!cookies.length) return "";
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return "";
  }
  const host = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname || "/";
  const isHttps = parsed.protocol === "https:";
  const nowSec = Date.now() / 1000;
  const matched: string[] = [];
  for (const c of cookies) {
    if (!c?.name) continue;
    if (c.secure && !isHttps) continue;
    if (typeof c.expires === "number" && c.expires > 0 && c.expires < nowSec) continue;
    const domain = String(c.domain || "").toLowerCase();
    if (domain) {
      if (domain.startsWith(".")) {
        const bare = domain.slice(1);
        if (host !== bare && !host.endsWith(domain)) continue;
      } else if (host !== domain) {
        continue;
      }
    }
    const cPath = c.path || "/";
    if (cPath !== "/") {
      const normalized = cPath.endsWith("/") ? cPath : cPath + "/";
      if (pathname !== cPath && !pathname.startsWith(normalized)) continue;
    }
    matched.push(`${c.name}=${c.value ?? ""}`);
  }
  return matched.join("; ");
}

function sanitizeFilename(raw: string): string {
  const cleaned = raw
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\.\.+/g, ".")
    .trim();
  if (!cleaned || cleaned === "." || cleaned === "..") return "download.bin";
  return cleaned.slice(0, 180);
}

function parseContentDispositionFilename(header?: string): string | undefined {
  if (!header) return undefined;
  const star = /filename\*\s*=\s*(?:UTF-8''|utf-8'')([^;]+)/i.exec(header);
  if (star?.[1]) {
    try {
      return sanitizeFilename(decodeURIComponent(star[1].trim().replace(/^["']|["']$/g, "")));
    } catch {}
  }
  const plain = /filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;\s]+)/i.exec(header);
  const raw = plain?.[1] || plain?.[2];
  return raw ? sanitizeFilename(raw.trim()) : undefined;
}

function filenameFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const base = basename(decodeURIComponent(parsed.pathname || ""));
    if (base && base !== "/" && base !== ".") return sanitizeFilename(base);
  } catch {}
  return "download.bin";
}

function parseContentRange(header?: string): { start: number; end: number; total: number } | undefined {
  if (!header) return undefined;
  const m = /^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i.exec(header.trim());
  if (!m) return undefined;
  const start = Number(m[1]), end = Number(m[2]), total = m[3] === "*" ? -1 : Number(m[3]);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || end < start) return undefined;
  return { start, end, total };
}

function readSocketBytes(socket: Socket, length: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      socket.off("readable", read);
      socket.off("close", closed);
      socket.off("error", failed);
    };
    const failed = (err: Error) => {
      cleanup();
      reject(err);
    };
    const closed = () => failed(new Error("SOCKS5 proxy connection closed"));
    const read = () => {
      const data = socket.read(length);
      if (data) {
        cleanup();
        resolve(data);
      } else if (socket.destroyed || socket.readableEnded) {
        closed();
      }
    };
    socket.on("readable", read).once("close", closed).once("error", failed);
    read();
  });
}

async function connectSocks5(
  proxyUrl: string,
  targetHost: string,
  targetPort: number,
  isTls: boolean,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<Socket> {
  const parsed = new URL(proxyUrl);
  assert(parsed.protocol === "socks5:", "Only socks5:// proxy is supported");
  const proxyHost = parsed.hostname;
  const proxyPort = Number(parsed.port);
  assert(proxyHost && Number.isInteger(proxyPort) && proxyPort > 0 && proxyPort <= 65535, "Invalid SOCKS5 proxy");

  const socket = netConnect({ host: proxyHost, port: proxyPort });
  const onAbort = () => socket.destroy(new Error("Download aborted"));
  signal?.addEventListener("abort", onAbort, { once: true });
  socket.setTimeout(timeoutMs, () => socket.destroy(new Error("SOCKS5 handshake timeout")));

  try {
    await new Promise<void>((res, rej) => {
      socket.once("connect", res);
      socket.once("error", rej);
    });
    socket.write(Buffer.from([5, 1, 0]));
    const greet = await readSocketBytes(socket, 2);
    assert(greet[0] === 5 && greet[1] === 0, "SOCKS5 authentication rejected");

    const hostBuf = Buffer.from(targetHost, "utf8");
    assert(hostBuf.length > 0 && hostBuf.length <= 255, "Invalid target hostname");
    const req = Buffer.alloc(7 + hostBuf.length);
    req.set([5, 1, 0, 3, hostBuf.length]);
    hostBuf.copy(req, 5);
    req.writeUInt16BE(targetPort, 5 + hostBuf.length);
    socket.write(req);

    const head = await readSocketBytes(socket, 4);
    assert(head[0] === 5 && head[1] === 0, `SOCKS5 CONNECT failed (code ${head[1]})`);
    if (head[3] === 1) await readSocketBytes(socket, 6);
    else if (head[3] === 4) await readSocketBytes(socket, 18);
    else if (head[3] === 3) {
      const len = (await readSocketBytes(socket, 1))[0];
      await readSocketBytes(socket, len + 2);
    } else {
      throw new Error("Unsupported SOCKS5 reply address type");
    }

    socket.setTimeout(0);
    if (!isTls) {
      signal?.removeEventListener("abort", onAbort);
      return socket;
    }

    const tlsSocket = tlsConnect({ socket, servername: targetHost });
    await new Promise<void>((res, rej) => {
      tlsSocket.once("secureConnect", res);
      tlsSocket.once("error", rej);
    });
    signal?.removeEventListener("abort", onAbort);
    return tlsSocket;
  } catch (err) {
    signal?.removeEventListener("abort", onAbort);
    socket.destroy();
    throw err;
  }
}

type HttpResponseData = {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
};

async function requestOnce(
  targetUrl: string,
  headers: Record<string, string>,
  opts: { proxy?: string; timeoutMs: number; maxBodyBytes: number; signal?: AbortSignal },
): Promise<HttpResponseData> {
  opts.signal?.throwIfAborted();
  const parsed = new URL(targetUrl);
  const isHttps = parsed.protocol === "https:";
  const port = Number(parsed.port) || (isHttps ? 443 : 80);

  let preconnected: Socket | undefined;
  if (opts.proxy) {
    preconnected = await connectSocks5(opts.proxy, parsed.hostname, port, isHttps, opts.timeoutMs, opts.signal);
  }

  return await new Promise<HttpResponseData>((resolvePromise, rejectPromise) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (err?: Error, res?: HttpResponseData) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      if (err) rejectPromise(err);
      else resolvePromise(res!);
    };

    const reqOptions: https.RequestOptions = {
      protocol: parsed.protocol,
      hostname: parsed.hostname,
      port,
      path: `${parsed.pathname}${parsed.search}`,
      method: "GET",
      headers,
      ...(preconnected
        ? {
            createConnection: () => preconnected!,
            agent: false,
          }
        : {}),
    };

    const req = (isHttps ? https : http).request(reqOptions, (res: IncomingMessage) => {
      const chunks: Buffer[] = [];
      let total = 0;
      const resetTimer = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          res.destroy(new Error("Download chunk read timeout"));
          finish(new Error("Download chunk read timeout"));
        }, opts.timeoutMs);
      };
      resetTimer();

      res.on("data", (chunk: Buffer) => {
        resetTimer();
        total += chunk.length;
        if (total > opts.maxBodyBytes) {
          res.destroy(new Error(`Download exceeded maximum allowed size (${opts.maxBodyBytes} bytes)`));
          finish(new Error(`Download exceeded maximum allowed size (${opts.maxBodyBytes} bytes)`));
          return;
        }
        chunks.push(chunk);
      });

      res.on("end", () => {
        if (!res.complete) {
          finish(new Error("Premature close before complete HTTP response"));
          return;
        }
        finish(undefined, {
          status: res.statusCode || 0,
          headers: res.headers,
          body: Buffer.concat(chunks, total),
        });
      });

      res.on("aborted", () => finish(new Error("HTTP response aborted by remote")));
      res.on("error", (err) => finish(err));
    });

    const onAbort = () => {
      req.destroy(new Error("Download aborted"));
      finish(new Error("Download aborted"));
    };
    opts.signal?.addEventListener("abort", onAbort, { once: true });

    timer = setTimeout(() => {
      req.destroy(new Error("Download request timeout"));
      finish(new Error("Download request timeout"));
    }, opts.timeoutMs);

    req.on("error", (err) => finish(err));
    req.end();
  });
}

async function uniqueTargetPath(directory: string, desiredName: string, fs: RangeDownloadFs): Promise<string> {
  const safe = sanitizeFilename(desiredName);
  const ext = extname(safe);
  const stem = ext ? safe.slice(0, -ext.length) : safe;
  for (let i = 0; i < 1000; i++) {
    const candidate = join(directory, i === 0 ? safe : `${stem} (${i})${ext}`);
    try {
      await fs.stat(candidate);
    } catch {
      return candidate;
    }
  }
  return join(directory, `${stem}-${randomBytes(4).toString("hex")}${ext}`);
}

type ProbeResult = {
  finalUrl: string;
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
  totalBytes: number;
  acceptsRanges: boolean;
  mime: string;
  suggestedName?: string;
};

async function probeWithRedirects(
  originalUrl: string,
  opts: {
    cookies?: BrowserCookie[];
    referer?: string;
    userAgent?: string;
    proxy?: string;
    timeoutMs: number;
    maxBytes: number;
    signal?: AbortSignal;
    rangeHeader?: string;
  },
): Promise<ProbeResult> {
  let currentUrl = httpURL(originalUrl).href;
  const initialOrigin = new URL(currentUrl).origin;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const headers: Record<string, string> = {
      Accept: "*/*",
      "Accept-Encoding": "identity",
      ...(opts.userAgent ? { "User-Agent": opts.userAgent } : {}),
      ...(opts.rangeHeader ? { Range: opts.rangeHeader } : {}),
    };
    const cookie = cookieHeaderForUrl(currentUrl, opts.cookies);
    if (cookie) headers.Cookie = cookie;
    if (opts.referer && (hop === 0 || new URL(currentUrl).origin === initialOrigin)) {
      headers.Referer = opts.referer;
    }

    const res = await requestOnce(currentUrl, headers, {
      proxy: opts.proxy,
      timeoutMs: opts.timeoutMs,
      maxBodyBytes: opts.maxBytes,
      signal: opts.signal,
    });

    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.location) {
      const loc = Array.isArray(res.headers.location) ? res.headers.location[0] : res.headers.location;
      currentUrl = httpURL(new URL(loc, currentUrl).href).href;
      continue;
    }

    const contentType = String(res.headers["content-type"] || "application/octet-stream").split(";")[0].trim();
    const disp = Array.isArray(res.headers["content-disposition"])
      ? res.headers["content-disposition"][0]
      : res.headers["content-disposition"];
    const suggestedName = parseContentDispositionFilename(disp);
    const contentRange = parseContentRange(
      Array.isArray(res.headers["content-range"]) ? res.headers["content-range"][0] : res.headers["content-range"],
    );
    const contentLength = Number(res.headers["content-length"]);
    const acceptRanges = String(res.headers["accept-ranges"] || "").toLowerCase();

    let totalBytes = -1;
    if (res.status === 206 && contentRange && contentRange.total >= 0) {
      totalBytes = contentRange.total;
    } else if (res.status === 416) {
      const starMatch = /^bytes\s+\*\/(\d+)$/i.exec(String(res.headers["content-range"] || "").trim());
      if (starMatch) totalBytes = Number(starMatch[1]);
    } else if (Number.isSafeInteger(contentLength) && contentLength >= 0) {
      totalBytes = contentLength;
    }

    const acceptsRanges = res.status === 206 || acceptRanges.includes("bytes");
    return {
      finalUrl: currentUrl,
      status: res.status,
      headers: res.headers,
      body: res.body,
      totalBytes,
      acceptsRanges,
      mime: contentType || "application/octet-stream",
      suggestedName,
    };
  }
  throw new Error("Too many HTTP redirects while resolving download URL");
}

function isRetryableError(err: unknown): boolean {
  const msg = String((err as Error)?.message || err || "");
  if (/aborted/i.test(msg)) return false;
  if (/exceeded maximum allowed size/i.test(msg)) return false;
  return true;
}

/**
 * Resilient HTTP Range chunked downloader with browser Cookie/Referer forwarding,
 * per-chunk exponential backoff retry, 302 signed-URL refresh on 403/410, and atomic .part -> target commit.
 */
export async function rangeDownload(options: RangeDownloadOptions): Promise<RangeDownloadResult> {
  const originalUrl = httpURL(options.url).href;
  const fs = options.fs || filesystem;
  const directory = resolve(options.directory);
  const chunkBytes = Math.max(4096, options.chunkBytes ?? DEFAULT_CHUNK_BYTES);
  const maxChunkRetries = Math.max(0, options.maxChunkRetries ?? DEFAULT_MAX_CHUNK_RETRIES);
  const maxUrlRefreshes = Math.max(0, options.maxUrlRefreshes ?? DEFAULT_MAX_URL_REFRESHES);
  const timeoutMs = Math.max(1000, options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS);
  const maxBytes = Math.max(chunkBytes, options.maxBytes ?? DEFAULT_MAX_BYTES);
  const retryBaseMs = Math.max(10, options.retryBaseMs ?? DEFAULT_RETRY_BASE_MS);

  await fs.mkdir(directory, { recursive: true });

  // Step 1: Probe with Range: bytes=0-0 (uses GET so COS/S3 GET-only signed URLs work cleanly).
  let probe!: ProbeResult;
  let chunkRetries = 0;
  for (let attempt = 0; ; attempt++) {
    try {
      probe = await probeWithRedirects(originalUrl, {
        cookies: options.cookies,
        referer: options.referer,
        userAgent: options.userAgent,
        proxy: options.proxy,
        timeoutMs,
        maxBytes,
        signal: options.signal,
        rangeHeader: "bytes=0-0",
      });
      if (RETRYABLE_HTTP_STATUSES.has(probe.status) && attempt < maxChunkRetries) {
        chunkRetries++;
        await sleep(retryBaseMs * (1 << attempt), options.signal);
        continue;
      }
      break;
    } catch (err) {
      if (attempt >= maxChunkRetries || !isRetryableError(err)) throw err;
      chunkRetries++;
      await sleep(retryBaseMs * (1 << attempt), options.signal);
    }
  }

  if (probe.status === 416 && probe.totalBytes === 0) {
    const targetName = options.filename || probe.suggestedName || filenameFromUrl(probe.finalUrl);
    const savedPath = await uniqueTargetPath(directory, targetName, fs);
    const partPath = `${savedPath}.part.${randomBytes(4).toString("hex")}`;
    try {
      await fs.writeFile(partPath, Buffer.alloc(0));
      await fs.rename(partPath, savedPath);
    } catch (err) {
      await fs.rm(partPath, { force: true }).catch(() => {});
      throw err;
    }
    return {
      url: originalUrl,
      finalUrl: probe.finalUrl,
      savedPath,
      bytesReceived: 0,
      totalBytes: 0,
      mime: probe.mime,
      chunkCount: 0,
      chunkRetries,
      urlRefreshes: 0,
      usedRange: true,
    };
  }

  if (probe.status !== 206 && probe.status !== 200) {
    throw new Error(`Range probe failed with HTTP ${probe.status}`);
  }

  const targetName = options.filename || probe.suggestedName || filenameFromUrl(probe.finalUrl);
  const savedPath = await uniqueTargetPath(directory, targetName, fs);
  const partPath = `${savedPath}.part.${randomBytes(4).toString("hex")}`;

  // Case A: Server does not support Range (returned full 200 OK on probe).
  if (probe.status === 200 || !probe.acceptsRanges || probe.totalBytes <= 0) {
    let body = probe.body;
    const expected = probe.totalBytes;
    if (expected > 0 && body.length !== expected) {
      // Retry plain GET if truncated.
      let ok = false;
      for (let attempt = 0; attempt < maxChunkRetries; attempt++) {
        chunkRetries++;
        await sleep(retryBaseMs * (1 << attempt), options.signal);
        try {
          const retryRes = await probeWithRedirects(originalUrl, {
            cookies: options.cookies,
            referer: options.referer,
            userAgent: options.userAgent,
            proxy: options.proxy,
            timeoutMs,
            maxBytes,
            signal: options.signal,
          });
          if (retryRes.status === 200 && (retryRes.totalBytes <= 0 || retryRes.body.length === retryRes.totalBytes)) {
            body = retryRes.body;
            ok = true;
            break;
          }
        } catch {}
      }
      if (!ok && body.length !== expected) {
        throw new Error(`Incomplete non-range download (${body.length}/${expected} bytes)`);
      }
    }
    try {
      await fs.writeFile(partPath, body);
      await fs.rename(partPath, savedPath);
    } catch (err) {
      await fs.rm(partPath, { force: true }).catch(() => {});
      throw err;
    }
    return {
      url: originalUrl,
      finalUrl: probe.finalUrl,
      savedPath,
      bytesReceived: body.length,
      totalBytes: body.length,
      mime: probe.mime,
      chunkCount: 1,
      chunkRetries,
      urlRefreshes: 0,
      usedRange: false,
    };
  }

  // Case B: Server supports Range (206 with known totalBytes).
  const totalBytes = probe.totalBytes;
  assert(totalBytes <= maxBytes, `File exceeds maximum downloadable size (${totalBytes} > ${maxBytes})`);

  let activeUrl = probe.finalUrl;
  let urlRefreshes = 0;
  let chunkCount = 0;
  let written = 0;
  const collectedChunks: Buffer[] = [];
  let handle: filesystem.FileHandle | undefined;

  try {
    if (typeof fs.open === "function") {
      handle = await fs.open(partPath, "w");
    }

    const writeChunkData = async (buf: Buffer, offset: number) => {
      if (handle) {
        let pos = 0;
        while (pos < buf.length) {
          const res = await handle.write(buf, pos, buf.length - pos, offset + pos);
          pos += res.bytesWritten;
        }
      } else {
        collectedChunks.push(buf);
      }
      written += buf.length;
    };

    // Reuse bytes already received from the 0-0 probe.
    if (probe.body.length > 0) {
      const usable = probe.body.subarray(0, Math.min(probe.body.length, totalBytes));
      await writeChunkData(usable, 0);
      chunkCount++;
    }

    while (written < totalBytes) {
      options.signal?.throwIfAborted();
      const start = written;
      const end = Math.min(totalBytes - 1, start + chunkBytes - 1);
      const expectedLen = end - start + 1;

      let chunkBuf: Buffer | undefined;
      let lastErr: Error | undefined;

      for (let attempt = 0; attempt <= maxChunkRetries; attempt++) {
        options.signal?.throwIfAborted();
        try {
          const headers: Record<string, string> = {
            Accept: "*/*",
            "Accept-Encoding": "identity",
            Range: `bytes=${start}-${end}`,
            ...(options.userAgent ? { "User-Agent": options.userAgent } : {}),
          };
          const cookie = cookieHeaderForUrl(activeUrl, options.cookies);
          if (cookie) headers.Cookie = cookie;
          if (options.referer && new URL(activeUrl).origin === new URL(originalUrl).origin) {
            headers.Referer = options.referer;
          }

          const res = await requestOnce(activeUrl, headers, {
            proxy: options.proxy,
            timeoutMs,
            maxBodyBytes: expectedLen + 65536,
            signal: options.signal,
          });

          // Handle 302 redirect on a chunk request.
          if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.location) {
            const loc = Array.isArray(res.headers.location) ? res.headers.location[0] : res.headers.location;
            activeUrl = httpURL(new URL(loc, activeUrl).href).href;
            attempt--; // Follow redirect without burning a retry if bounded by urlRefreshes
            if (++urlRefreshes > maxUrlRefreshes + MAX_REDIRECTS) {
              throw new Error("Too many redirects during chunk download");
            }
            continue;
          }

          // Handle expired temporary signed URL (403 / 410) by re-resolving original URL for fresh 302 Location.
          if ((res.status === 403 || res.status === 410) && activeUrl !== originalUrl && urlRefreshes < maxUrlRefreshes) {
            urlRefreshes++;
            const refreshed = await probeWithRedirects(originalUrl, {
              cookies: options.cookies,
              referer: options.referer,
              userAgent: options.userAgent,
              proxy: options.proxy,
              timeoutMs,
              maxBytes: chunkBytes + 65536,
              signal: options.signal,
              rangeHeader: `bytes=${start}-${start}`,
            });
            if (refreshed.finalUrl) activeUrl = refreshed.finalUrl;
            if (refreshed.status === 206 || refreshed.status === 200) {
              chunkRetries++;
              continue;
            }
            lastErr = new Error(`Signed URL refresh failed with HTTP ${refreshed.status}`);
            if (!RETRYABLE_HTTP_STATUSES.has(refreshed.status)) break;
          } else if (res.status === 206) {
            const cr = parseContentRange(
              Array.isArray(res.headers["content-range"]) ? res.headers["content-range"][0] : res.headers["content-range"],
            );
            if (cr && (cr.start !== start || (cr.total >= 0 && cr.total !== totalBytes))) {
              throw new Error(`Content-Range mismatch: expected start=${start}/${totalBytes}, got ${cr.start}/${cr.total}`);
            }
            if (res.body.length !== expectedLen) {
              throw new Error(`Short chunk read: got ${res.body.length}/${expectedLen} bytes`);
            }
            chunkBuf = res.body;
            break;
          } else if (RETRYABLE_HTTP_STATUSES.has(res.status)) {
            lastErr = new Error(`HTTP ${res.status} on chunk ${start}-${end}`);
          } else if (!(res.status === 403 || res.status === 410)) {
            throw new Error(`Unexpected HTTP ${res.status} on chunk ${start}-${end}`);
          } else if (!lastErr) {
            throw new Error(`Unexpected HTTP ${res.status} on chunk ${start}-${end}`);
          }
        } catch (err: any) {
          lastErr = err instanceof Error ? err : new Error(String(err));
          if (!isRetryableError(lastErr)) throw lastErr;
        }

        if (attempt < maxChunkRetries) {
          chunkRetries++;
          await sleep(retryBaseMs * (1 << attempt), options.signal);
        }
      }

      if (!chunkBuf) {
        throw lastErr || new Error(`Failed to download chunk ${start}-${end}`);
      }
      await writeChunkData(chunkBuf, start);
      chunkCount++;
    }

    assert(written === totalBytes, `Download size mismatch (${written}/${totalBytes})`);
    if (handle) {
      await handle.close();
      handle = undefined;
    } else {
      await fs.writeFile(partPath, Buffer.concat(collectedChunks, written));
    }
    await fs.rename(partPath, savedPath);

    return {
      url: originalUrl,
      finalUrl: activeUrl,
      savedPath,
      bytesReceived: written,
      totalBytes,
      mime: probe.mime,
      chunkCount,
      chunkRetries,
      urlRefreshes,
      usedRange: true,
    };
  } catch (err) {
    if (handle) await handle.close().catch(() => {});
    await fs.rm(partPath, { force: true }).catch(() => {});
    throw err;
  }
}
