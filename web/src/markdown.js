const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const MARK = String.fromCharCode(0);
const escape = (value) =>
  String(value).replace(/[&<>"]/g, (c) => ESCAPES[c]);

const TOKEN = new RegExp(MARK + "(\\d+)" + MARK, "g");
/** Chrome screenshot basename: <32-hex>[-n].webp or live-<tag>-n.webp */
const SCREENSHOT_NAME = /^(?:[a-f\d]{32}(?:-\d+)?|live-[\w-]+)\.(?:webp|png|jpe?g)$/i;
/** Delimiters around a standalone archive URL / screenshot name in report prose. */
const BEFORE = "(^|[\\s：:，、,（【])";
const AFTER = "(?=$|[\\s，。；！？、）】]|[.,;!?](?=\\s|$))";

// Hoisted module-level regexes so renderInline() never compiles new RegExp instances per line.
const ARCHIVE_CORE_PATTERN =
  `(?:\\/api\\/blobs\\/|sqlite:blob\\/)?blob-[a-f\\d]{32}` +
  `|\\/api\\/files\\/(?:[\\w.%-]+\\/)*[\\w.%-]+\\.(?:webp|png|jpe?g|gif|bmp)` +
  `|(?:[A-Za-z]:)?(?:\\/[\\w.-]+)+\\/(?:employees|users|views|groups)\\/(?:[\\w.-]+\\/)+[\\w.-]+\\.(?:webp|png|jpe?g|gif|bmp)`;
const ARCHIVE_URL_RE = new RegExp(`${BEFORE}(${ARCHIVE_CORE_PATTERN})${AFTER}`, "gi");
const ARCHIVE_URL_WITH_BASE_RE = new RegExp(
  `${BEFORE}(${ARCHIVE_CORE_PATTERN}|(?:(?:\\.{3}|…)\\/)?(?:[a-f\\d]{32}(?:-\\d+)?|live-[\\w-]+)\\.(?:webp|png|jpe?g))${AFTER}`,
  "gi",
);
const NEVER_MATCH_MENTION_RE = /(?!)()()/gu;

const MAX_MENTION_CACHE = 64;
const mentionCache = new Map();

const MAX_MARKDOWN_CACHE = 384;
const MAX_MARKDOWN_CACHE_CHARS = 80_000;
const markdownCache = new Map();

/** Deterministic content signature for a mentions people list ({ id, name, link? }) for stable downstream caching. */
export function mentionSignature(people) {
  if (!Array.isArray(people) || !people.length) return "";
  let sig = "";
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    if (!p?.id) continue;
    const name = String(p.name || "").trim();
    if (!name) continue;
    sig += `${p.id}\x1f${name}\x1f${p.link !== false ? "1" : "0"}\x1e`;
  }
  return sig;
}

function resolveMentions(people, sig) {
  if (!sig) return { pattern: undefined, ids: undefined };
  const cached = mentionCache.get(sig);
  if (cached) {
    mentionCache.delete(sig);
    mentionCache.set(sig, cached);
    return cached;
  }
  const ids = new Map();
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    if (!p?.id) continue;
    const name = String(p.name || "").trim();
    if (!name) continue;
    ids.set(name, { id: String(p.id), link: p.link !== false });
  }
  const names = [...ids.keys()]
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  // Longest name first, so "@研发助手处理" finds 研发助手; "@" right after a letter or digit (an email) does not count.
  const pattern = names.length ? new RegExp(`(^|[^\\p{L}\\p{N}_])@(${names.join("|")})`, "gu") : undefined;
  const compiled = { pattern, ids };
  if (mentionCache.size >= MAX_MENTION_CACHE) {
    const oldest = mentionCache.keys().next().value;
    if (oldest !== undefined) mentionCache.delete(oldest);
  }
  mentionCache.set(sig, compiled);
  return compiled;
}

export function clearMarkdownCache() {
  markdownCache.clear();
  mentionCache.clear();
}

/** Task/session files directory as a web prefix, e.g. /api/files/employees/<id>/<taskId> */
export function filesArchiveBase(employeeId, taskId) {
  if (!employeeId || !taskId) return;
  return `/api/files/employees/${encodeURIComponent(String(employeeId))}/${encodeURIComponent(String(taskId))}`;
}

/** Absolute or relative disk path under the files tree → /api/files/… */
function archivePathURL(value) {
  const normalized = String(value || "").replace(/\\/g, "/");
  const match = normalized.match(/(?:^|\/)((?:employees|users|views|groups)\/(?:[\w.-]+\/)+[\w.-]+\.(?:webp|png|jpe?g|gif|bmp))$/i);
  if (!match || /(^|\/)\.\.?(\/|$)/.test(match[1])) return;
  return "/api/files/" + match[1].split("/").map(encodeURIComponent).join("/");
}

/** Task/session-scoped Chrome screenshot filename (optionally prefixed with .../ or …/) → /api/files/… */
function taskScreenshotURL(value) {
  if (!archiveBase) return;
  const bare = String(value || "").replace(/^(?:\.{3}|…)\//, "");
  if (!SCREENSHOT_NAME.test(bare)) return;
  const base = String(archiveBase).replace(/\/+$/, "");
  if (/^\/api\/files\/(?:[\w.%-]+\/)+[\w.%-]+$/i.test(base)) return `${base}/${encodeURIComponent(bare)}`;
}

/** Inline-code archive screenshot path (/api/files/...jpg, /data/files/employees/...jpg, or task-scoped 32-hex / .../32-hex). */
function inlineCodeImageURL(code) {
  const value = String(code || "").trim();
  if (!value || /\s/.test(value)) return;
  if (/^\/api\/files\/(?:[\w.%-]+\/)*[\w.%-]+\.(?:webp|png|jpe?g|gif|bmp)$/i.test(value) && !/(^|\/)\.\.?(\/|$)/.test(value.slice(11))) {
    return value;
  }
  return archivePathURL(value) || taskScreenshotURL(value);
}

function imageURL(value) {
  // Prefer strict 32-hex archive ids (bare blob-… or prefixed); keep prefixed non-hex ids for fixtures/legacy.
  const hex = /^(?:\/api\/blobs\/|sqlite:blob\/)?(blob-[a-f\d]{32})$/i.exec(value);
  if (hex) return "/api/blobs/" + hex[1];
  const archived = /^(?:\/api\/blobs\/|sqlite:blob\/)(blob-[\w-]+)$/.exec(value);
  if (archived) return "/api/blobs/" + archived[1];
  // Archived Chrome screenshots and pure-file images.
  if (/^\/api\/files\/(?:[\w.%-]+\/)*[\w.%-]+\.(?:webp|png|jpe?g|gif|bmp)$/i.test(value) && !/(^|\/)\.\.?(\/|$)/.test(value.slice(11))) return value;
  const fromPath = archivePathURL(value);
  if (fromPath) return fromPath;
  // Bare Chrome screenshot filename when the page knows the task/session files directory.
  const fromTask = taskScreenshotURL(value);
  if (fromTask) return fromTask;
  if (/^data:image\/(?:png|jpeg|gif|webp|bmp|avif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(value))
    return value;
  if (!/^https?:\/\//i.test(value) || /[\u0000-\u001f\u007f\\]/.test(value)) return;
  try {
    const url = new URL(value);
    if (url.hostname && !url.username && !url.password) return url.href;
  } catch {}
}

/**
 * "@名称" of known people, active only during one renderMarkdown call ({ name, id, link? } list; names are unique per
 * user and per group). Employees the reader can open become links; `link: false` (users, other people's employees in
 * a group) renders a highlighted mention only.
 */
let mentionPattern, mentionIds, archiveBase;
function useMentions(people, sig) {
  const resolved = resolveMentions(people, sig);
  mentionPattern = resolved.pattern;
  mentionIds = resolved.ids;
}

function imgTag(url, alt = "存档图片") {
  return `<img src="${escape(url)}" alt="${escape(alt)}" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
}

function formatBold(value) {
  return String(value).replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
}

function parseBareUrl(escapedCandidate) {
  let trimmed = escapedCandidate;
  let suffix = "";
  while (trimmed) {
    const last = trimmed.slice(-1);
    if (/[.,;:!?]/.test(last)) {
      suffix = last + suffix;
      trimmed = trimmed.slice(0, -1);
    } else if (last === ")" || last === "]" || last === "}") {
      const open = last === ")" ? "(" : last === "]" ? "[" : "{";
      const opens = trimmed.split(open).length - 1;
      const closes = trimmed.split(last).length - 1;
      if (closes > opens) {
        suffix = last + suffix;
        trimmed = trimmed.slice(0, -1);
      } else break;
    } else break;
  }
  if (!trimmed) return null;
  const rawUrl = trimmed.replace(/&amp;/g, "&");
  if (rawUrl.includes("\\")) return null;
  try {
    const parsed = new URL(rawUrl);
    if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) return null;
    return { href: trimmed, suffix };
  } catch {
    return null;
  }
}

export function renderInline(text) {
  const fragments = [];
  const protect = (html, plain) => {
    fragments.push({ html, plain });
    return MARK + (fragments.length - 1) + MARK;
  };
  let source = String(text).replace(/\u0000/g, "")
    .replace(/`([^`\n]+)`/g, (_, code) => {
      const src = inlineCodeImageURL(code);
      return src ? protect(imgTag(src), code) : protect(`<code>${escape(code)}</code>`, code);
    })
    .replace(
      /!\[([^\]\n]*)\]\([ \t]*(?:<([^<>\n]+)>|((?:\\[()\\]|[^()\s\\]|\([^()\s]*\))+))(?:[ \t]+(?:"([^"\n]*)"|'([^'\n]*)'))?[ \t]*\)/g,
      (match, alt, bracketed, bare, doubleTitle, singleTitle) => {
        const url = imageURL((bracketed || bare).replace(/\\([()\\])/g, "$1"));
        if (!url) return protect(escape(match), match);
        alt = alt.replace(TOKEN, (_, i) => fragments[i].plain);
        const title = (doubleTitle ?? singleTitle)?.replace(TOKEN, (_, i) => fragments[i].plain);
        return protect(`<img src="${escape(url)}" alt="${escape(alt)}"${title === undefined ? "" : ` title="${escape(title)}"`} loading="lazy" decoding="async" referrerpolicy="no-referrer">`, alt);
      },
    )
    // Older task reports printed archive URLs / Chrome screenshot names instead of Markdown images.
    .replace(
      archiveBase ? ARCHIVE_URL_WITH_BASE_RE : ARCHIVE_URL_RE,
      (match, prefix, url) => {
        const src = imageURL(url);
        return src ? prefix + protect(imgTag(src), url) : match;
      },
    );
  if (mentionPattern && source.includes("@")) {
    source = source.replace(mentionPattern || NEVER_MATCH_MENTION_RE, (match, prefix, name) => {
      const { id, link } = mentionIds.get(name);
      return prefix + protect(link ? `<a class="mention" href="/employees/${encodeURIComponent(id)}" data-employee="${escape(id)}">@${escape(name)}</a>` : `<span class="mention">@${escape(name)}</span>`, "@" + name);
    });
  }
  const escaped = escape(source)
    .replace(
      /\[([^\]\n]+)\]\((https?:\/\/[^\s)\u0000]+|\/preview\/pv-[a-f\d]{32}(?:\/[^\s)\u0000]*)?)\)/g,
      (_, label, url) => {
        const renderedLabel = formatBold(label).replace(TOKEN, (_, i) => fragments[i].html);
        return protect(`<a href="${url}" target="_blank" rel="noopener noreferrer">${renderedLabel}</a>`, label);
      },
    )
    .replace(
      /(^|[^\w/@=&])(https?:\/\/(?:&amp;|[^\s<>&"'\u0000。，；！？、）】》”’])+)/gi,
      (match, prefix, candidate, offset, str) => {
        const urlStart = offset + prefix.length;
        const afterChar = str[offset + match.length];
        if (str.slice(Math.max(0, urlStart - 2), urlStart) === "](" || afterChar === MARK) return match;
        const parsed = parseBareUrl(candidate);
        if (!parsed) return match;
        return prefix + protect(`<a href="${parsed.href}" target="_blank" rel="noopener noreferrer">${parsed.href}</a>`, parsed.href) + parsed.suffix;
      },
    );
  return formatBold(escaped).replace(TOKEN, (_, i) => fragments[i].html);
}

function tableRow(line) {
  if (!line.includes("|")) return;
  const cells = [""];
  let pipes = 0;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === "\\" && ["\\", "|"].includes(line[i + 1]))
      cells[cells.length - 1] += line[++i];
    else if (char === "|") {
      cells.push("");
      pipes++;
    } else cells[cells.length - 1] += char;
  }
  if (!pipes) return;
  if (!cells[0].trim()) cells.shift();
  if (cells.length && !cells[cells.length - 1].trim()) cells.pop();
  if (cells.length) return cells.map((cell) => cell.trim());
}

/**
 * Split streaming Markdown into immutable closed prefix blocks and an active tail block.
 * Every boundary matches renderBlocks() flush points (closed fenced code blocks or blank lines outside fences)
 * so settled prefix DOM nodes stay mounted while only the active tail updates.
 */
export function splitStreamingMarkdown(text) {
  const normalized = String(text || "").replace(/\r\n?/g, "\n");
  if (!normalized) return { settled: [], tail: "" };
  const lines = normalized.split("\n");
  const settled = [];
  let blockStart = 0;
  let inFence = false;

  const pushChunk = (start, end) => {
    if (end <= start) return;
    let hasContent = false;
    for (let k = start; k < end; k++) {
      if (lines[k].trim()) { hasContent = true; break; }
    }
    if (hasContent) settled.push(lines.slice(start, end).join("\n"));
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!inFence) {
      if (/^\s*```/.test(line)) {
        if (i < lines.length - 1) {
          pushChunk(blockStart, i);
          blockStart = i;
        }
        inFence = true;
        continue;
      }
      if (!line.trim() && i < lines.length - 1) {
        pushChunk(blockStart, i);
        blockStart = i + 1;
      }
    } else if (/^\s*```/.test(line) && i < lines.length - 1) {
      inFence = false;
      pushChunk(blockStart, i + 1);
      blockStart = i + 1;
    }
  }

  const tail = lines.slice(blockStart).join("\n");
  return { settled, tail };
}

// shortcut: chat-oriented Markdown subset (no raw HTML or reference-style images);
// upgrade to a full parser if richer message formatting is required.
export function renderMarkdown(text, options = {}) {
  const str = String(text || "");
  if (!str) return { html: "", codes: [] };
  const base = options.archiveBase || "";
  const sig = typeof options.mentionSig === "string" ? options.mentionSig : mentionSignature(options.mentions);
  const useCache = !options.streaming && str.length <= MAX_MARKDOWN_CACHE_CHARS;
  const cacheKey = useCache ? `${sig.length}:${sig}|${base.length}:${base}|${str}` : "";

  if (useCache) {
    const hit = markdownCache.get(cacheKey);
    if (hit) {
      markdownCache.delete(cacheKey);
      markdownCache.set(cacheKey, hit);
      return hit;
    }
  }

  useMentions(options.mentions, sig);
  archiveBase = base || undefined;
  let result;
  try {
    result = renderBlocks(str);
  } finally {
    mentionPattern = undefined;
    mentionIds = undefined;
    archiveBase = undefined;
  }

  if (useCache) {
    if (markdownCache.size >= MAX_MARKDOWN_CACHE) {
      const oldest = markdownCache.keys().next().value;
      if (oldest !== undefined) markdownCache.delete(oldest);
    }
    markdownCache.set(cacheKey, result);
  }
  return result;
}

function renderBlocks(text) {
  const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n"),
    html = [],
    codes = [];
  let paragraph = [],
    list = "",
    quote = [];
  const flush = () => {
    if (paragraph.length) {
      html.push(`<p>${paragraph.map(renderInline).join("<br>")}</p>`);
      paragraph = [];
    }
    if (list) {
      html.push(`</${list}>`);
      list = "";
    }
    if (quote.length) {
      html.push(
        `<blockquote>${quote.map(renderInline).join("<br>")}</blockquote>`,
      );
      quote = [];
    }
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      flush();
      const language = line.trim().slice(3).trim(),
        body = [];
      while (i + 1 < lines.length && !/^\s*```/.test(lines[++i]))
        body.push(lines[i]);
      const code = body.join("\n");
      codes.push(code);
      const block = `<div class="code-block"><div class="code-head"><span>${escape(language || "code")}</span><button type="button" class="code-copy" data-code="${codes.length - 1}">复制</button></div><pre><code>${escape(code)}</code></pre></div>`;
      html.push(
        body.length > 18
          ? `<details class="code-fold"><summary>展开 ${escape(language || "code")} 代码 · ${body.length} 行</summary>${block}</details>`
          : block,
      );
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = line.match(/^\s{0,3}(#{1,4})\s+(.+)$/);
    if (heading) {
      flush();
      html.push(`<h${heading[1].length}>${renderInline(heading[2])}</h${heading[1].length}>`);
      continue;
    }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      html.push("<hr>");
      continue;
    }
    const unordered = line.match(/^\s*[-*+]\s+(.+)$/),
      ordered = line.match(/^\s*(\d+)[.)]\s+(.+)$/);
    if (unordered || ordered) {
      const tag = unordered ? "ul" : "ol",
        item = unordered ? unordered[1] : ordered[2];
      if (paragraph.length || quote.length || (list && list !== tag)) flush();
      if (!list) {
        // Keep the author's numbering when a list resumes after other blocks ("4. …" after bullets).
        const start = ordered ? Number(ordered[1]) : 1;
        html.push(start !== 1 ? `<ol start="${start}">` : `<${tag}>`);
        list = tag;
      }
      html.push(`<li>${renderInline(item)}</li>`);
      continue;
    }
    const quoted = line.match(/^\s*>\s?(.*)$/);
    if (quoted) {
      if (paragraph.length || list) flush();
      quote.push(quoted[1]);
      continue;
    }
    const header = tableRow(line),
      divider = header && tableRow(lines[i + 1] || "");
    if (
      header && divider?.length === header.length &&
      divider.every((cell) => /^:?-+:?$/.test(cell))
    ) {
      flush();
      const align = divider.map((cell) => {
        if (cell.endsWith(":")) return cell.startsWith(":") ? "center" : "right";
        return cell.startsWith(":") ? "left" : "";
      });
      const row = (cells, tag) => `<tr>${header.map((_, column) => {
        const scope = tag === "th" ? ' scope="col"' : "",
          style = align[column] ? ` style="text-align:${align[column]}"` : "";
        return `<${tag}${scope}${style}>${renderInline(cells[column] || "")}</${tag}>`;
      }).join("")}</tr>`;
      const body = [];
      i++;
      while (i + 1 < lines.length) {
        if (/^\s{0,3}(?:```|#{1,4}\s|>|[-*+]\s|\d+[.)]\s)/.test(lines[i + 1])) break;
        const cells = tableRow(lines[i + 1]);
        if (!cells) break;
        body.push(row(cells, "td"));
        i++;
      }
      html.push(`<div class="markdown-table" role="region" aria-label="表格" tabindex="0"><table><thead>${row(header, "th")}</thead><tbody>${body.join("")}</tbody></table></div>`);
      continue;
    }
    if (list || quote.length) flush();
    paragraph.push(line);
  }
  flush();
  return { html: html.join(""), codes };
}
