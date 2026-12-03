import { ref } from "vue";

// Composer attachments: at most 16 per message; inline JSON attachments <= 25MiB each / 64MiB total,
// and video files up to 256MiB stream directly to POST /api/uploads without base64 bloat.
export const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"];
export const ATTACHMENTS_MAX = 16, ATTACHMENT_BYTES = 25 << 20, ATTACHMENTS_BYTES = 64 << 20;
export const VIDEO_UPLOAD_MAX_BYTES = 256 << 20;
const VIDEO_STREAM_THRESHOLD = 10 << 20;
const VIDEO_EXT_RE = /\.(?:mp4|mov|webm|mkv|avi|m4v|flv|ts|wmv|ogv|3gp)$/i;

let uploadCsrfToken = "";
export function setUploadCsrf(token) {
  uploadCsrfToken = token || "";
}

export const isVideo = (item) =>
  Boolean(item && (String(item.mime || item.type || "").toLowerCase().startsWith("video/") || VIDEO_EXT_RE.test(String(item.name || ""))));

async function streamUploadFile(file, csrf) {
  const response = await fetch("/api/uploads", {
    method: "POST",
    credentials: "same-origin",
    headers: {
      ...(csrf ? { "X-CSRF-Token": csrf } : {}),
      "X-File-Name": encodeURIComponent(file.name || "video.mp4"),
      "X-File-Mime": file.type || "application/octet-stream",
      "Content-Type": "application/octet-stream",
    },
    body: file,
  });
  if (!response.ok) {
    let msg = `上传失败（HTTP ${response.status}）`;
    try {
      const err = await response.json();
      msg = err?.message || err?.statusMessage || msg;
    } catch {}
    throw Error(msg);
  }
  return await response.json();
}

/** Reads picked files into composer items `{ name, size, mime, data }` or pre-uploaded `{ name, size, mime, url }`. */
export async function readAttachments(picked, current = [], options = {}) {
  const incoming = [...picked];
  if (current.length + incoming.length > ATTACHMENTS_MAX) throw Error(`每条消息最多 ${ATTACHMENTS_MAX} 个附件`);
  const csrf = options.csrf ?? uploadCsrfToken;
  let inlineTotal = current.reduce((sum, item) => sum + ((item.url || item.blobId) && item.data === undefined ? 0 : item.size || 0), 0);
  const plan = incoming.map((file) => {
    const video = isVideo(file);
    const shouldStream = Boolean(video && (file.size > ATTACHMENT_BYTES || (csrf && file.size > VIDEO_STREAM_THRESHOLD)));
    if (shouldStream) {
      if (file.size > VIDEO_UPLOAD_MAX_BYTES) throw Error("单个视频附件不能超过 256MiB");
    } else {
      if (file.size > ATTACHMENT_BYTES) throw Error("单个附件不能超过 25MiB");
      inlineTotal += file.size;
      if (inlineTotal > ATTACHMENTS_BYTES) throw Error("附件总大小不能超过 64MiB");
    }
    return { file, shouldStream };
  });
  return Promise.all(plan.map(({ file, shouldStream }) => {
    if (shouldStream) return streamUploadFile(file, csrf);
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({ name: file.name, size: file.size, mime: file.type || "application/octet-stream", data: String(reader.result).split(",")[1] || "" });
      reader.onerror = () => reject(Error("读取附件失败：" + file.name));
      reader.readAsDataURL(file);
    });
  }));
}

export const isImage = (item) => IMAGE_MIMES.includes(item.mime);

export function useAttachmentInput(add) {
  const uploading = ref(false);
  async function read(picked) {
    if (!picked.length || uploading.value) return;
    uploading.value = true;
    try { await add(picked); } finally { uploading.value = false; }
  }
  function upload(event) {
    const picked = [...event.target.files];
    event.target.value = "";
    return read(picked);
  }
  function paste(event) {
    const clipboard = event.clipboardData;
    const files = [...(clipboard?.files || [])].filter((file) => file.type.startsWith("image/"));
    const images = files.length ? files : [...(clipboard?.items || [])]
      .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
      .map((item) => item.getAsFile()).filter(Boolean);
    if (!images.length) return;
    event.preventDefault();
    return read(images);
  }
  return { uploading, upload, paste };
}

/** The message body fields for composer items (a file's size is only shown on the unsent copy; the server measures it). */
export function attachmentPayload(items = []) {
  return {
    images: items.filter(isImage).map(({ mime, data }) => ({ mime, data })),
    files: items.filter((item) => !isImage(item)).map(({ name, size, mime, data, url, blobId }) => (
      url && data === undefined
        ? { name, size, mime, url }
        : blobId && data === undefined
          ? { name, size, mime, blobId }
          : { name, size, mime, data }
    )),
  };
}

export function formatSize(bytes = 0) {
  return bytes < 1024 ? `${bytes} B` : bytes < 1 << 20 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1 << 20)).toFixed(1)} MB`;
}

/** Stable key for a stored file attachment (pure-file URL or legacy blobId). */
export const fileKey = (file) => file?.url || file?.blobId || "";

/** Download link of a stored file; the server sends non-image types as an attachment with this name. */
export const fileUrl = (file) => {
  const base = file?.url || (file?.blobId ? `/api/blobs/${encodeURIComponent(file.blobId)}` : "");
  if (!base) return "";
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}name=${encodeURIComponent(file.name || "file")}`;
};

/** Inline streaming URL for video files (supports HTTP Range seeking). */
export const videoUrl = (file) => {
  const base = file?.url || (file?.blobId ? `/api/blobs/${encodeURIComponent(file.blobId)}` : "");
  if (!base) return "";
  const sep = base.includes("?") ? "&" : "?";
  return `${base}${sep}inline=1`;
};
