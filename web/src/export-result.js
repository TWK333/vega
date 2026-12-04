import { renderMarkdown } from "./markdown.js";
import { formatBeijing } from "../../shared/time";
import { canPreviewHtml, exportTitleOf, getPreviewCsrf, setPreviewCsrf } from "./export-meta.js";

export { canPreviewHtml, exportTitleOf, setPreviewCsrf };

let cachedFflate = null;
async function loadFflate() {
  if (!cachedFflate) cachedFflate = await import("fflate");
  return cachedFflate;
}

const textEncoder = new TextEncoder();
const toU8 = (text) => textEncoder.encode(String(text));

let crcTable = null;
function crc32(bytes) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      crcTable[i] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Tiny standards-compliant ZIP (STORE method 0) fallback for sync callers before fflate is dynamically imported. */
function zipStoreSync(files) {
  const entries = Object.entries(files).map(([name, data]) => {
    const nameBytes = toU8(name);
    const body = data instanceof Uint8Array ? data : toU8(data);
    return { nameBytes, body, crc: crc32(body) };
  });
  let localTotal = 0;
  let cdTotal = 0;
  for (const e of entries) {
    localTotal += 30 + e.nameBytes.length + e.body.length;
    cdTotal += 46 + e.nameBytes.length;
  }
  const out = new Uint8Array(localTotal + cdTotal + 22);
  const view = new DataView(out.buffer);
  let offset = 0;
  const offsets = [];
  for (const e of entries) {
    offsets.push(offset);
    view.setUint32(offset, 0x04034b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 0x0800, true);
    view.setUint16(offset + 8, 0, true);
    view.setUint32(offset + 14, e.crc, true);
    view.setUint32(offset + 18, e.body.length, true);
    view.setUint32(offset + 22, e.body.length, true);
    view.setUint16(offset + 26, e.nameBytes.length, true);
    out.set(e.nameBytes, offset + 30);
    out.set(e.body, offset + 30 + e.nameBytes.length);
    offset += 30 + e.nameBytes.length + e.body.length;
  }
  const cdOffset = offset;
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    view.setUint32(offset, 0x02014b50, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 20, true);
    view.setUint16(offset + 8, 0x0800, true);
    view.setUint16(offset + 10, 0, true);
    view.setUint32(offset + 16, e.crc, true);
    view.setUint32(offset + 20, e.body.length, true);
    view.setUint32(offset + 24, e.body.length, true);
    view.setUint16(offset + 28, e.nameBytes.length, true);
    view.setUint32(offset + 42, offsets[i], true);
    out.set(e.nameBytes, offset + 46);
    offset += 46 + e.nameBytes.length;
  }
  view.setUint32(offset, 0x06054b50, true);
  view.setUint16(offset + 8, entries.length, true);
  view.setUint16(offset + 10, entries.length, true);
  view.setUint32(offset + 12, cdTotal, true);
  view.setUint32(offset + 16, cdOffset, true);
  return out;
}

function packZip(files, fflateMod = cachedFflate) {
  return fflateMod?.zipSync ? fflateMod.zipSync(files) : zipStoreSync(files);
}

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escapeXml = (value) => String(value ?? "").replace(/[&<>"]/g, (c) => ESC[c]);

function stamp(at = Date.now()) {
  return formatBeijing(at).replace(/[/: ]/g, (c) => (c === " " ? "_" : "-")) || String(at);
}

export function exportBasename(title = "任务结果", at = Date.now()) {
  const slug = String(title || "任务结果")
    .replace(/[\\/:*?"<>|\s]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 48) || "任务结果";
  return `${slug}_${stamp(at)}`;
}

function absoluteBlobSrc(html, origin = typeof location !== "undefined" ? location.origin : "") {
  return String(html || "").replace(
    /(<img\b[^>]*\bsrc=")(\/api\/(?:blobs|files)\/[^"]+)(")/gi,
    (_, a, path, b) => a + origin + path + b,
  );
}

// Mirrors the app's .markdown-body styles (style.css) so exports read like the result did on screen.
const PRINT_CSS = `
body{font:14px/1.65 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:#1b1f2a;margin:24px auto;padding:0 24px;max-width:960px;overflow-wrap:anywhere}
.doc-title{font-size:20px;line-height:1.4;margin:0 0 12px}
.markdown-body>:first-child{margin-top:0}
.markdown-body>:last-child{margin-bottom:0}
p{margin:0 0 8px}
h1,h2,h3,h4{line-height:1.35;margin:14px 0 6px}
.markdown-body h1{font-size:18px}
.markdown-body h2{font-size:16px}
.markdown-body h3,.markdown-body h4{font-size:14px}
ul,ol{margin:0 0 8px;padding-left:20px}
li{margin:2px 0}
hr{margin:14px 0;border:0;border-top:1px solid #e3e6ee}
a{color:#2860e1}
table{border-collapse:collapse;width:100%;font-size:13px}
th,td{border:1px solid #d0d5e0;padding:6px 10px;text-align:left;vertical-align:top}
th{background:#f3f5fa;font-weight:600}
img{max-width:100%;height:auto;display:block;margin:8px 0;border-radius:8px}
.markdown-body img{cursor:zoom-in;transition:opacity .15s,box-shadow .15s}
.markdown-body img:hover{box-shadow:0 0 0 2px rgba(40,96,225,.28)}
.markdown-body a img{cursor:pointer}
code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.88em}
:is(p,li,h3,h4,td,th,blockquote) code{background:#eef0f7;color:#3a3f8f;padding:1px 5px;border-radius:4px}
pre{background:#1b1f2a;color:#e3e7f2;padding:10px 12px;margin:0;overflow:auto;border-radius:0 0 8px 8px;white-space:pre-wrap}
.code-block{margin:8px 0;break-inside:avoid}
.code-head{background:#2a2f3d;color:#aab1c4;font-size:12px;padding:4px 12px;border-radius:8px 8px 0 0}
.code-copy{display:none}
.code-fold>summary{display:none}
blockquote{margin:0 0 8px;padding-left:12px;border-left:3px solid #c5cad8;color:#4b5568}
.markdown-table{overflow-x:auto;margin:8px 0 10px}
.request{margin:0 0 20px;padding:10px 14px;border-left:3px solid #c5cad8;background:#f6f7fb;border-radius:0 8px 8px 0;color:#3b4354}
.request-label{font-size:12px;font-weight:600;color:#6b7385;margin-bottom:4px}
.missing-image{display:block;margin:8px 0;padding:8px 10px;border:1px dashed #c5cad8;color:#8a4b00;background:#fff8ec}
.img-lightbox{position:fixed;inset:0;z-index:1200;display:grid;grid-template-rows:auto minmax(0,1fr);background:rgba(15,20,30,.84);backdrop-filter:blur(4px);color:#f3f5fa}
.img-lightbox[hidden],.img-lightbox [hidden]{display:none!important}
.img-lightbox-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 16px;background:linear-gradient(180deg,rgba(10,14,22,.72),rgba(10,14,22,0))}
.img-lightbox-meta{display:flex;align-items:center;gap:10px;min-width:0;font-size:13px;color:#d8deec}
.img-lightbox-count{flex:none;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.14);font-size:12px;font-variant-numeric:tabular-nums}
.img-lightbox-caption{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.img-lightbox-actions{display:flex;align-items:center;gap:8px;flex:none}
.img-lightbox-btn{min-height:30px;padding:0 11px;border:1px solid rgba(255,255,255,.22);border-radius:8px;background:rgba(255,255,255,.1);color:#fff;font:500 12px/1 inherit;cursor:pointer}
.img-lightbox-btn:hover{border-color:rgba(255,255,255,.45);background:rgba(255,255,255,.2)}
.img-lightbox-close{width:32px;padding:0;font-size:20px;line-height:1}
.img-lightbox-stage{display:flex;align-items:center;justify-content:center;overflow:auto;padding:12px 56px 24px}
.img-lightbox-stage.zoomed{align-items:flex-start;justify-content:flex-start;padding:20px}
.img-lightbox-img{display:block;max-width:min(94vw,1800px);max-height:calc(100vh - 96px);width:auto;height:auto;margin:auto;border-radius:8px;background:#fff;box-shadow:0 16px 48px rgba(0,0,0,.45);object-fit:contain;cursor:zoom-in}
.img-lightbox-img.zoomed{max-width:none;max-height:none;cursor:zoom-out}
.img-lightbox-nav{position:fixed;top:50%;transform:translateY(-50%);display:grid;place-items:center;width:40px;height:48px;padding:0;border:1px solid rgba(255,255,255,.2);border-radius:10px;background:rgba(15,20,30,.62);color:#fff;font-size:26px;line-height:1;cursor:pointer}
.img-lightbox-nav:hover{border-color:rgba(255,255,255,.45);background:rgba(15,20,30,.85)}
.img-lightbox-nav.prev{left:12px}
.img-lightbox-nav.next{right:12px}
@media print{body{margin:0;padding:0}.img-lightbox{display:none!important}}
`;

const LIGHTBOX_SCRIPT = `(function(){
var root,countEl,captionEl,zoomBtn,openBtn,closeBtn,stage,imgEl,prevBtn,nextBtn;
var items=[],current=0,zoomed=false,prevOverflow="",trigger=null,blobUrls=[];
function dataToBlobUrl(src){
  var m=/^data:([^;,]+);base64,([A-Za-z0-9+/=]+)$/i.exec(String(src||""));
  if(!m)return "";
  try{
    var raw=atob(m[2]),bytes=new Uint8Array(raw.length);
    for(var i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    var u=URL.createObjectURL(new Blob([bytes],{type:m[1]}));
    blobUrls.push(u);
    if(blobUrls.length>16){try{URL.revokeObjectURL(blobUrls.shift());}catch(e){}}
    return u;
  }catch(e){return "";}
}
function ensure(){
  if(root)return;
  root=document.createElement("div");
  root.className="img-lightbox";
  root.setAttribute("role","dialog");
  root.setAttribute("aria-modal","true");
  root.setAttribute("aria-label","查看大图");
  root.hidden=true;
  var bar=document.createElement("div");bar.className="img-lightbox-bar";
  var meta=document.createElement("div");meta.className="img-lightbox-meta";
  countEl=document.createElement("span");countEl.className="img-lightbox-count";
  captionEl=document.createElement("span");captionEl.className="img-lightbox-caption";
  meta.appendChild(countEl);meta.appendChild(captionEl);
  var actions=document.createElement("div");actions.className="img-lightbox-actions";
  zoomBtn=document.createElement("button");zoomBtn.type="button";zoomBtn.className="img-lightbox-btn";zoomBtn.textContent="原始尺寸";
  openBtn=document.createElement("button");openBtn.type="button";openBtn.className="img-lightbox-btn";openBtn.textContent="新窗口打开";
  closeBtn=document.createElement("button");closeBtn.type="button";closeBtn.className="img-lightbox-btn img-lightbox-close";closeBtn.setAttribute("aria-label","关闭大图预览");closeBtn.title="关闭 (Esc)";closeBtn.textContent="×";
  actions.appendChild(zoomBtn);actions.appendChild(openBtn);actions.appendChild(closeBtn);
  bar.appendChild(meta);bar.appendChild(actions);
  stage=document.createElement("div");stage.className="img-lightbox-stage";
  imgEl=document.createElement("img");imgEl.className="img-lightbox-img";imgEl.alt="";
  stage.appendChild(imgEl);
  prevBtn=document.createElement("button");prevBtn.type="button";prevBtn.className="img-lightbox-nav prev";prevBtn.setAttribute("aria-label","上一张图片");prevBtn.textContent="‹";
  nextBtn=document.createElement("button");nextBtn.type="button";nextBtn.className="img-lightbox-nav next";nextBtn.setAttribute("aria-label","下一张图片");nextBtn.textContent="›";
  root.appendChild(bar);root.appendChild(stage);root.appendChild(prevBtn);root.appendChild(nextBtn);
  closeBtn.addEventListener("click",close);
  zoomBtn.addEventListener("click",function(){setZoom(!zoomed);});
  openBtn.addEventListener("click",function(){
    var item=items[current];if(!item||!item.src)return;
    var target=/^data:/i.test(item.src)?(dataToBlobUrl(item.src)||item.src):item.src;
    var w=window.open(target,"_blank","noopener,noreferrer");
    if(w){try{w.opener=null;}catch(e){}}
  });
  prevBtn.addEventListener("click",function(){step(-1);});
  nextBtn.addEventListener("click",function(){step(1);});
  imgEl.addEventListener("click",function(){setZoom(!zoomed);});
  stage.addEventListener("click",function(e){if(e.target===stage)close();});
  root.addEventListener("click",function(e){if(e.target===root)close();});
  document.body.appendChild(root);
}
function setZoom(next){
  zoomed=Boolean(next);
  stage.classList.toggle("zoomed",zoomed);
  imgEl.classList.toggle("zoomed",zoomed);
  zoomBtn.textContent=zoomed?"适应屏幕":"原始尺寸";
  zoomBtn.setAttribute("aria-pressed",String(zoomed));
}
function render(){
  var item=items[current];if(!item)return;
  imgEl.src=item.src;
  imgEl.alt=item.alt||"查看大图";
  captionEl.textContent=item.alt||"";
  captionEl.hidden=!item.alt;
  var multi=items.length>1;
  countEl.textContent=multi?(current+1)+" / "+items.length:"";
  countEl.hidden=!multi;
  prevBtn.hidden=!multi;
  nextBtn.hidden=!multi;
  setZoom(false);
  stage.scrollTop=0;stage.scrollLeft=0;
}
function step(delta){
  if(items.length<=1)return;
  current=(current+delta+items.length)%items.length;
  render();
}
function close(){
  if(!root||root.hidden)return;
  root.hidden=true;
  document.body.style.overflow=prevOverflow;
  if(trigger&&typeof trigger.focus==="function"&&trigger.isConnected){try{trigger.focus();}catch(e){}}
  trigger=null;
}
document.addEventListener("click",function(e){
  if(e.ctrlKey||e.metaKey||e.shiftKey)return;
  var img=e.target&&e.target.closest?e.target.closest(".markdown-body img"):null;
  if(!img||img.closest("a")||img.closest(".img-lightbox"))return;
  var src=img.currentSrc||img.getAttribute("src");
  if(!src)return;
  var nodes=Array.prototype.slice.call(document.querySelectorAll(".markdown-body img")).filter(function(n){return !n.closest("a")&&(n.currentSrc||n.getAttribute("src"));});
  items=nodes.map(function(n){return {src:n.currentSrc||n.getAttribute("src"),alt:n.getAttribute("alt")||""};});
  current=Math.max(0,nodes.indexOf(img));
  trigger=img;
  ensure();
  prevOverflow=document.body.style.overflow;
  document.body.style.overflow="hidden";
  root.hidden=false;
  render();
  try{closeBtn.focus();}catch(err){}
});
document.addEventListener("keydown",function(e){
  if(!root||root.hidden)return;
  if(e.key==="Escape"){e.preventDefault();close();}
  else if(e.key==="ArrowLeft"&&items.length>1){e.preventDefault();step(-1);}
  else if(e.key==="ArrowRight"&&items.length>1){e.preventDefault();step(1);}
});
})();`;

const ARCHIVED_IMG = /<img\b[^>]*\bsrc="(\/api\/(?:blobs|files)\/[^"]+)"[^>]*>/gi;

function base64(bytes) {
  let text = "";
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
}

export function archivedImagePaths(markdown, archiveBase) {
  const { html } = renderMarkdown(markdown || "", { archiveBase });
  return [...new Set([...html.matchAll(ARCHIVED_IMG)].map((m) => m[1].replace(/&amp;/g, "&")))];
}

/**
 * Fetch every archived image (/api/blobs/…, /api/files/…) the result shows, while the signed-in page can still read it.
 * The exported file is opened elsewhere (file://, mail, another browser) where the strict session cookie is not
 * sent, so linked archive images would break; the map holds a data: URI, or null when the image is unavailable.
 */
export async function fetchArchivedImages(markdown, fetcher = fetch, archiveBase) {
  const paths = archivedImagePaths(markdown, archiveBase);
  const images = new Map();
  await Promise.all(paths.map(async (path) => {
    try {
      const response = await fetcher(path, { credentials: "same-origin" });
      const mime = (response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (!response.ok || !/^image\/(?:png|jpeg|gif|webp|bmp|avif)$/.test(mime)) throw Error(String(response.status));
      images.set(path, `data:${mime};base64,${base64(new Uint8Array(await response.arrayBuffer()))}`);
    } catch { images.set(path, null); }
  }));
  return images;
}

function inlineArchivedImages(html, images, origin) {
  return html.replace(ARCHIVED_IMG, (tag, src) => {
    const path = src.replace(/&amp;/g, "&"), data = images.get(path);
    if (data) return tag.replace(`src="${src}"`, `src="${data}"`).replace(/\sloading="lazy"/, "");
    const alt = /\balt="([^"]*)"/.exec(tag)?.[1] || "图片";
    // Never drop an image silently: say what is missing and where it was.
    return `<span class="missing-image">[图片无法导出：${alt}；原地址 ${escapeXml(origin + path)}]</span>`;
  });
}

// Exports are static: collapsed code folds open (print would hide them) and archived images are inlined or absolute.
function exportBody(markdown, images, base, archiveBase, relativeArchives = false) {
  const html = renderMarkdown(markdown || "", { archiveBase }).html.replace(/<details class="code-fold">/g, '<details class="code-fold" open>');
  if (images) return inlineArchivedImages(html, images, base);
  return relativeArchives ? html : absoluteBlobSrc(html, base);
}

/**
 * title: a short heading; request: the task's original request (Markdown), shown as a quoted block under it;
 * images: from fetchArchivedImages, to embed archived images; without it they stay absolute links to this server
 * (or relative /api/... paths when relativeArchives is true for server-hosted HTML previews).
 */
export function buildResultHtmlDocument({ title, request, markdown, origin, images, archiveBase, relativeArchives } = {}) {
  const base = origin || (typeof location !== "undefined" ? location.origin : "");
  const heading = escapeXml(title || "任务结果");
  const asked = String(request || "").trim()
    ? `<section class="request markdown-body"><div class="request-label">原始要求</div>${exportBody(request, images, base, archiveBase, Boolean(relativeArchives))}</section>`
    : "";
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>${heading}</title><style>${PRINT_CSS}</style></head>` +
    `<body><h1 class="doc-title">${heading}</h1>${asked}<main class="markdown-body">${exportBody(markdown, images, base, archiveBase, Boolean(relativeArchives))}</main><script>${LIGHTBOX_SCRIPT}</script></body></html>`;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadHtml({ title, request, markdown, filename, archiveBase } = {}) {
  const doc = buildResultHtmlDocument({ title, request, markdown, archiveBase, images: await fetchArchivedImages(`${request || ""}\n\n${markdown || ""}`, fetch, archiveBase) });
  downloadBlob(new Blob([doc], { type: "text/html;charset=utf-8" }), (filename || exportBasename(title)) + ".html");
}

/**
 * Publish the rendered HTML preview to a shareable server URL (/preview/html/hp-...) and open it in a new tab.
 * Opens the tab synchronously within the user gesture first so popup blockers allow it, then navigates to the
 * server-hosted URL (no blob: URL). Non-owner / non-group visitors expire after 30 minutes by default.
 */
export async function previewHtml(
  { title, request, markdown, archiveBase, origin, employeeId, taskId, groupId, csrf } = {},
  { open = (...args) => window.open(...args), fetcher = fetch } = {},
) {
  if (!canPreviewHtml(markdown)) throw Error("当前产物不支持 HTML 预览");
  const win = open("", "_blank");
  if (!win) throw Error("浏览器拦截了预览窗口，请允许弹出窗口后重试");
  try {
    const heading = escapeXml(title || "任务结果");
    win.document.open();
    win.document.write(
      `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>${heading}</title>` +
      `<style>body{font:14px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;color:#5a6275;margin:48px auto;text-align:center}</style>` +
      `</head><body>正在生成 HTML 预览…</body></html>`,
    );
    win.document.close();
  } catch {}
  try {
    const doc = buildResultHtmlDocument({ title, request, markdown, origin, archiveBase, relativeArchives: true });
    const token = csrf ?? getPreviewCsrf();
    const response = await fetcher("/api/previews/html", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "X-CSRF-Token": token } : {}),
      },
      body: JSON.stringify({
        title: title || "任务结果",
        html: doc,
        ...(employeeId ? { employeeId } : {}),
        ...(taskId ? { taskId } : {}),
        ...(groupId ? { groupId } : {}),
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.url) {
      throw Error(data?.statusMessage || data?.message || `生成 HTML 预览失败（${response.status}）`);
    }
    const url = String(data.url);
    if (win.closed) return url;
    try { win.opener = null; } catch {}
    if (win.location?.replace) win.location.replace(url);
    else if (win.location) win.location.href = url;
    try { win.focus(); } catch {}
    return url;
  } catch (error) {
    try { if (!win.closed) win.close(); } catch {}
    throw error;
  }
}

export async function printPdf({ title, request, markdown, archiveBase } = {}) {
  // Embedded images are already decoded when print runs; lazy archive links in a hidden frame may never load.
  const doc = buildResultHtmlDocument({ title, request, markdown, archiveBase, images: await fetchArchivedImages(`${request || ""}\n\n${markdown || ""}`, fetch, archiveBase) });
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { position: "fixed", right: "0", bottom: "0", width: "0", height: "0", border: "0" });
  document.body.appendChild(frame);
  const win = frame.contentWindow;
  const finish = () => { try { frame.remove(); } catch {} };
  if (!win) { finish(); throw Error("无法打开打印预览"); }
  win.document.open();
  win.document.write(doc);
  win.document.close();
  const run = () => {
    try {
      win.focus();
      win.print();
    } finally {
      setTimeout(finish, 1000);
    }
  };
  if (win.document.readyState === "complete") setTimeout(run, 50);
  else win.addEventListener("load", () => setTimeout(run, 50), { once: true });
}

function parseMarkdownTables(markdown) {
  const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
  const tables = [];
  const row = (line) => {
    if (!line.includes("|")) return;
    const cells = [""];
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === "\\" && ["\\", "|"].includes(line[i + 1])) cells[cells.length - 1] += line[++i];
      else if (ch === "|") cells.push("");
      else cells[cells.length - 1] += ch;
    }
    if (cells.length < 2) return;
    if (!cells[0].trim()) cells.shift();
    if (cells.length && !cells.at(-1).trim()) cells.pop();
    return cells.map((cell) => cell.trim());
  };
  for (let i = 0; i < lines.length; i++) {
    const header = row(lines[i]);
    const divider = header && row(lines[i + 1] || "");
    if (!header || !divider || divider.length !== header.length || !divider.every((cell) => /^:?-+:?$/.test(cell))) continue;
    const body = [];
    i++;
    while (i + 1 < lines.length) {
      const cells = row(lines[i + 1]);
      if (!cells) break;
      body.push(cells);
      i++;
    }
    tables.push({ header, rows: body });
  }
  return tables;
}

function sheetXml(rows) {
  const built = rows.map((row, r) => {
    const cols = row.map((value, c) => {
      const ref = `${colName(c)}${r + 1}`;
      const text = String(value ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
      return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(text)}</t></is></c>`;
    }).join("");
    return `<row r="${r + 1}">${cols}</row>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${built}</sheetData></worksheet>`;
}

function colName(index) {
  let n = index, s = "";
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

export function buildXlsxBytes(markdown, fflateMod = cachedFflate) {
  const encode = fflateMod?.strToU8 || toU8;
  const tables = parseMarkdownTables(markdown);
  const rows = tables.length
    ? tables.flatMap((table, index) => {
        const block = [table.header, ...table.rows.map((row) => {
          const padded = [...row];
          while (padded.length < table.header.length) padded.push("");
          return padded.slice(0, table.header.length);
        })];
        return index ? [[""], ...block] : block;
      })
    : String(markdown || "").split(/\r\n?|\n/).map((line) => [line]);
  const width = Math.max(1, ...rows.map((row) => row.length));
  const normalized = rows.map((row) => {
    const next = [...row];
    while (next.length < width) next.push("");
    return next;
  });
  const files = {
    "[Content_Types].xml": encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
      `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
      `</Types>`),
    "_rels/.rels": encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
      `</Relationships>`),
    "xl/workbook.xml": encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
      `<sheets><sheet name="结果" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
      `</Relationships>`),
    "xl/worksheets/sheet1.xml": encode(sheetXml(normalized)),
  };
  return packZip(files, fflateMod);
}

export async function downloadXlsx({ title, markdown, filename } = {}) {
  const fflateMod = await loadFflate();
  const bytes = buildXlsxBytes(markdown, fflateMod);
  downloadBlob(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), (filename || exportBasename(title)) + ".xlsx");
}

function htmlToDocxParagraphs(markdown) {
  // Keep a readable plain-text-ish Word document; embed absolute image links as text when images are present.
  const lines = String(markdown || "").replace(/\r\n?/g, "\n").split("\n");
  const origin = typeof location !== "undefined" ? location.origin : "";
  const paras = [];
  for (const line of lines) {
    const trimmed = line.trimEnd();
    if (!trimmed) {
      paras.push('<w:p><w:r><w:t></w:t></w:r></w:p>');
      continue;
    }
    const withLinks = trimmed
      .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) => {
        const clean = url.replace(/^<|>$/g, "");
        const src = /^(?:\/api\/blobs\/|sqlite:blob\/)?blob-[a-f\d]{32}$/i.test(clean)
          ? `${origin}/api/blobs/${clean.replace(/^(?:\/api\/blobs\/|sqlite:blob\/)/, "")}`
          : /^\/api\/(?:blobs|files)\//.test(clean) ? origin + clean : clean;
        return `${alt || "图片"}（${src}）`;
      })
      .replace(/(^|[\s：:，、,（【])((?:\/api\/blobs\/|sqlite:blob\/)?blob-[a-f\d]{32}|\/api\/files\/(?:[\w.%-]+\/)*[\w.%-]+\.(?:webp|png|jpe?g|gif|bmp))(?=$|[\s，。；！？、）】]|[.,;!?](?=\s|$))/gi, (_, prefix, id) => {
        const src = /^(?:\/api\/blobs\/|sqlite:blob\/)?blob-/i.test(id)
          ? `${origin}/api/blobs/${id.replace(/^(?:\/api\/blobs\/|sqlite:blob\/)/, "")}`
          : origin + id;
        return `${prefix}${src}`;
      });
    paras.push(`<w:p><w:r><w:t xml:space="preserve">${escapeXml(withLinks)}</w:t></w:r></w:p>`);
  }
  return paras.join("");
}

export function buildDocxBytes({ title, request, markdown } = {}, fflateMod = cachedFflate) {
  const encode = fflateMod?.strToU8 || toU8;
  const body = (String(request || "").trim() ? htmlToDocxParagraphs(`原始要求：\n${request}\n`) : "") + htmlToDocxParagraphs(markdown);
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:body><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>${escapeXml(title || "任务结果")}</w:t></w:r></w:p>${body}` +
    `<w:sectPr/></w:body></w:document>`;
  const files = {
    "[Content_Types].xml": encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      `<Default Extension="xml" ContentType="application/xml"/>` +
      `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
      `</Types>`),
    "_rels/.rels": encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
      `</Relationships>`),
    "word/document.xml": encode(document),
  };
  return packZip(files, fflateMod);
}

export async function downloadDocx({ title, request, markdown, filename } = {}) {
  const fflateMod = await loadFflate();
  const bytes = buildDocxBytes({ title, request, markdown }, fflateMod);
  downloadBlob(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), (filename || exportBasename(title)) + ".docx");
}

/** HTML and PDF fetch archived images first, so this returns a promise for every format. */
export async function exportResult(format, { title, request, markdown, archiveBase } = {}) {
  const filename = exportBasename(title);
  if (format === "md") return downloadBlob(new Blob([String(markdown || "")], { type: "text/markdown;charset=utf-8" }), filename + ".md");
  if (format === "html") return downloadHtml({ title, request, markdown, filename, archiveBase });
  if (format === "pdf") return printPdf({ title, request, markdown, archiveBase });
  if (format === "docx") return downloadDocx({ title, request, markdown, filename });
  if (format === "xlsx") return downloadXlsx({ title, markdown, filename });
  throw Error("不支持的导出格式");
}
