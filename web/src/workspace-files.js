import { formatBeijing } from "../../shared/time";

export const MAX_CLIENT_UPLOAD_BYTES = 48 * 1024 * 1024; // 48 MiB

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(n < 10 * 1024 * 1024 ? 2 : 1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatFileTime(ms) {
  if (!ms) return "—";
  const diff = Date.now() - ms;
  if (diff >= 0 && diff < 60_000) return "刚刚";
  if (diff >= 0 && diff < 3600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  return formatBeijing(ms);
}

export function downloadUrl(path, inline = false) {
  const params = new URLSearchParams({ path: String(path || "") });
  if (inline) params.set("inline", "1");
  return `/api/me/workspace/download?${params.toString()}`;
}

export function itemVisual(item) {
  if (!item) return { icon: "file", tone: "other", badge: "" };
  if (item.kind === "dir") return { icon: "folder", tone: "folder", badge: "文件夹" };
  const ext = String(item.ext || "").toLowerCase();
  if (ext === "pdf") return { icon: "file-text", tone: "pdf", badge: "PDF" };
  if (["xls", "xlsx", "csv", "tsv"].includes(ext)) return { icon: "file-text", tone: "sheet", badge: ext.toUpperCase() };
  if (["ppt", "pptx"].includes(ext)) return { icon: "file-text", tone: "slide", badge: ext.toUpperCase() };
  if (["md", "markdown"].includes(ext)) return { icon: "file-text", tone: "doc", badge: "MD" };
  switch (item.category) {
    case "image": return { icon: "image", tone: "image", badge: ext ? ext.toUpperCase() : "图片" };
    case "code": return { icon: "code", tone: "code", badge: ext ? ext.toUpperCase() : "代码" };
    case "document": return { icon: "file-text", tone: "doc", badge: ext ? ext.toUpperCase() : "文档" };
    case "archive": return { icon: "archive", tone: "archive", badge: ext ? ext.toUpperCase() : "压缩包" };
    case "video": return { icon: "video", tone: "video", badge: ext ? ext.toUpperCase() : "视频" };
    case "audio": return { icon: "audio", tone: "audio", badge: ext ? ext.toUpperCase() : "音频" };
    default: return { icon: "file", tone: "other", badge: ext ? ext.toUpperCase() : "文件" };
  }
}

export function sortEntries(items, sortBy = "name", sortDir = "asc") {
  const factor = sortDir === "desc" ? -1 : 1;
  return [...(items || [])].sort((a, b) => {
    if (a.kind === "dir" && b.kind !== "dir") return -1;
    if (a.kind !== "dir" && b.kind === "dir") return 1;
    let cmp = 0;
    if (sortBy === "mtime") cmp = (a.mtimeMs || 0) - (b.mtimeMs || 0);
    else if (sortBy === "size") cmp = (a.size || 0) - (b.size || 0);
    else cmp = a.name.localeCompare(b.name, "zh-CN", { numeric: true, sensitivity: "base" });
    if (cmp === 0) cmp = a.name.localeCompare(b.name, "zh-CN", { numeric: true, sensitivity: "base" });
    return cmp * factor;
  });
}

export function isMarkdownFile(name) {
  return /\.(?:md|markdown)$/i.test(String(name || ""));
}

export function isImagePreview(item) {
  return Boolean(item?.inlinePreview && item?.category === "image");
}

export function isPdfPreview(item) {
  return Boolean(item?.inlinePreview && String(item?.ext || "").toLowerCase() === "pdf");
}

export function isVideoPreview(item) {
  return Boolean(item?.inlinePreview && item?.category === "video");
}

export function isAudioPreview(item) {
  return Boolean(item?.inlinePreview && item?.category === "audio");
}

export function readFileBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const value = String(reader.result || "");
      const comma = value.indexOf(",");
      resolve(comma >= 0 ? value.slice(comma + 1) : value);
    };
    reader.onerror = () => reject(Error(`读取文件「${file.name}」失败`));
    reader.readAsDataURL(file);
  });
}

function readAllDirectoryEntries(reader) {
  return new Promise((resolve, reject) => {
    const all = [];
    const next = () => {
      reader.readEntries((batch) => {
        if (!batch.length) return resolve(all);
        all.push(...batch);
        next();
      }, reject);
    };
    next();
  });
}

async function traverseEntry(entry, prefix = "", out = []) {
  if (!entry) return out;
  if (entry.isFile) {
    const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    out.push({ file, relPath });
    return out;
  }
  if (entry.isDirectory) {
    const reader = entry.createReader();
    const children = await readAllDirectoryEntries(reader);
    const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    for (const child of children) {
      await traverseEntry(child, nextPrefix, out);
    }
  }
  return out;
}

/** Collect dragged files and nested folder entries with relative paths preserved. */
export async function collectDroppedFiles(dataTransfer) {
  const items = [...(dataTransfer?.items || [])];
  const entries = items.map((item) => item.webkitGetAsEntry?.()).filter(Boolean);
  if (entries.length) {
    const out = [];
    for (const entry of entries) {
      await traverseEntry(entry, "", out);
    }
    if (out.length) return out;
  }
  return [...(dataTransfer?.files || [])].map((file) => ({
    file,
    relPath: file.webkitRelativePath || file.name,
  }));
}
