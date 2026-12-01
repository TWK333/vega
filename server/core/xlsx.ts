import { unzipSync } from "fflate";

export interface XlsxImageRef {
  row: number; // 1-based; 0 means sheet-level / unanchored
  col: number; // 1-based; 0 means sheet-level / unanchored
  cellRef: string; // e.g. "C18" or "sheet"
  mediaPath: string; // normalized zip path, e.g. "xl/media/image1.png"
  source: "drawing" | "dispimg" | "richdata" | "unanchored";
  name?: string;
}

export interface XlsxRow {
  row: number; // 1-based Excel row number
  cells: Map<number, string>; // 1-based col -> text
}

export interface XlsxSheet {
  index: number; // 1-based sheet index
  name: string;
  hidden: boolean;
  maxRow: number;
  maxCol: number;
  rows: XlsxRow[];
  images: XlsxImageRef[];
  merges: string[];
}

export interface XlsxMediaEntry {
  path: string;
  mime: string;
  data: Uint8Array;
}

export interface XlsxWorkbook {
  sheets: XlsxSheet[];
  media: Map<string, XlsxMediaEntry>;
  unanchoredMedia: string[];
  warnings: string[];
}

const MAX_ZIP_ENTRIES = 2500;
const MAX_ZIP_ENTRY_BYTES = 48 << 20;
const MAX_ZIP_TOTAL_BYTES = 160 << 20;
const MAX_MEDIA_ITEMS = 500;

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  jfif: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  tif: "image/tiff",
  tiff: "image/tiff",
};

/** Quick check for ZIP/OOXML magic header (PK\x03\x04). */
export function isZipBuffer(data: Uint8Array): boolean {
  return data.length >= 4 && data[0] === 0x50 && data[1] === 0x4b && data[2] === 0x03 && data[3] === 0x04;
}

export function isXlsxExtension(ext: string): boolean {
  const lower = ext.toLowerCase();
  return lower === ".xlsx" || lower === ".xlsm";
}

export function colToLetters(col: number): string {
  if (!Number.isInteger(col) || col < 1) return "";
  let n = col;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function lettersToCol(letters: string): number {
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    const code = letters.charCodeAt(i);
    if (code >= 65 && code <= 90) col = col * 26 + (code - 64);
    else if (code >= 97 && code <= 122) col = col * 26 + (code - 96);
    else return 0;
  }
  return col;
}

export function parseCellRef(ref: string): { row: number; col: number } | null {
  const m = /^\$?([A-Za-z]{1,3})\$?(\d+)$/.exec(ref.trim());
  if (!m) return null;
  const col = lettersToCol(m[1]);
  const row = Number(m[2]);
  if (!col || !Number.isInteger(row) || row < 1) return null;
  return { row, col };
}

function normZipPath(p: string): string {
  const parts = p.replace(/\\/g, "/").replace(/^\/+/, "").split("/");
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

function resolveRelTarget(baseFilePath: string, target: string): string {
  const cleanTarget = target.replace(/\\/g, "/").trim();
  if (!cleanTarget) return "";
  if (cleanTarget.startsWith("/")) return normZipPath(cleanTarget.slice(1));
  const slash = baseFilePath.lastIndexOf("/");
  const baseDir = slash >= 0 ? baseFilePath.slice(0, slash + 1) : "";
  return normZipPath(baseDir + cleanTarget);
}

function relsPathFor(partPath: string): string {
  const norm = normZipPath(partPath);
  const slash = norm.lastIndexOf("/");
  if (slash < 0) return `_rels/${norm}.rels`;
  return `${norm.slice(0, slash)}/_rels/${norm.slice(slash + 1)}.rels`;
}

function decodeXmlEntities(input: string): string {
  if (!input) return "";
  let text = input.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (full, ent: string) => {
    switch (ent) {
      case "amp":
        return "&";
      case "lt":
        return "<";
      case "gt":
        return ">";
      case "quot":
        return '"';
      case "apos":
        return "'";
      default: {
        const cp = ent.startsWith("#x") || ent.startsWith("#X")
          ? parseInt(ent.slice(2), 16)
          : parseInt(ent.slice(1), 10);
        if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff) return full;
        try {
          return String.fromCodePoint(cp);
        } catch {
          return full;
        }
      }
    }
  });
  // Excel escapes control chars like _x000A_ / _x000D_ inside sharedStrings
  if (text.includes("_x00")) {
    text = text.replace(/_x([0-9A-Fa-f]{4})_/g, (full, hex: string) => {
      const code = parseInt(hex, 16);
      if (code === 0x0a) return "\n";
      if (code === 0x0d) return "";
      if (code === 0x09) return "\t";
      return full;
    });
  }
  return text;
}

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const key = m[1];
    const val = decodeXmlEntities(m[2] ?? m[3] ?? "");
    attrs[key] = val;
    const colon = key.indexOf(":");
    if (colon >= 0) {
      const local = key.slice(colon + 1);
      if (!(local in attrs)) attrs[local] = val;
    }
  }
  return attrs;
}

function extractTextTags(xml: string): string {
  // Strip ruby phonetic runs (<rPh>...</rPh>) so CJK phonetic annotations are not duplicated.
  const cleaned = xml.includes("rPh")
    ? xml.replace(/<(?:\w+:)?rPh\b[^>]*>[\s\S]*?<\/(?:\w+:)?rPh>/g, "")
    : xml;
  const parts: string[] = [];
  const re = /<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cleaned))) {
    parts.push(decodeXmlEntities(m[1]));
  }
  return parts.join("");
}

function parseRels(xml: string, basePartPath: string): Map<string, { target: string; type: string }> {
  const map = new Map<string, { target: string; type: string }>();
  const re = /<(?:\w+:)?Relationship\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const attrs = parseAttrs(m[1]);
    const id = attrs.Id || attrs.id;
    const target = attrs.Target || attrs.target;
    const type = attrs.Type || attrs.type || "";
    const mode = attrs.TargetMode || "";
    if (!id || !target || mode.toLowerCase() === "external") continue;
    map.set(id, { target: resolveRelTarget(basePartPath, target), type });
  }
  return map;
}

function parseDateStyleIndices(stylesXml: string): Set<number> {
  const dateXfIndices = new Set<number>();
  if (!stylesXml) return dateXfIndices;

  const customDateFmtIds = new Set<number>();
  const fmtRe = /<(?:\w+:)?numFmt\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = fmtRe.exec(stylesXml))) {
    const attrs = parseAttrs(m[1]);
    const id = Number(attrs.numFmtId);
    const code = (attrs.formatCode || "")
      .replace(/"[^"]*"/g, "")
      .replace(/\[[^\]]*\]/g, "")
      .toLowerCase();
    if (Number.isInteger(id) && /[ymd]/.test(code) && !/^[#0.,e%?\s+-]+$/.test(code)) {
      customDateFmtIds.add(id);
    }
  }

  const cellXfsMatch = /<(?:\w+:)?cellXfs\b[^>]*>([\s\S]*?)<\/(?:\w+:)?cellXfs>/.exec(stylesXml);
  if (!cellXfsMatch) return dateXfIndices;

  const xfRe = /<(?:\w+:)?xf\b([^>]*?)(?:\/>|>[\s\S]*?<\/(?:\w+:)?xf>)/g;
  let idx = 0;
  while ((m = xfRe.exec(cellXfsMatch[1]))) {
    const attrs = parseAttrs(m[1]);
    const fmtId = Number(attrs.numFmtId);
    const isBuiltInDate =
      (fmtId >= 14 && fmtId <= 22) ||
      (fmtId >= 45 && fmtId <= 47) ||
      fmtId === 27 ||
      fmtId === 30 ||
      fmtId === 36 ||
      fmtId === 50 ||
      fmtId === 57;
    if (Number.isInteger(fmtId) && (isBuiltInDate || customDateFmtIds.has(fmtId))) {
      dateXfIndices.add(idx);
    }
    idx++;
  }
  return dateXfIndices;
}

function formatExcelDate(serial: number, date1904: boolean): string | null {
  if (!Number.isFinite(serial) || serial < 1 || serial > 2958465) return null;
  const baseEpoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const wholeDays = Math.floor(serial);
  const frac = serial - wholeDays;
  const ms = baseEpoch + wholeDays * 86400_000 + Math.round(frac * 86400_000);
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  if (frac > 0.0001) {
    const hh = String(d.getUTCHours()).padStart(2, "0");
    const mi = String(d.getUTCMinutes()).padStart(2, "0");
    const ss = String(d.getUTCSeconds()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
  }
  return `${yyyy}-${mm}-${dd}`;
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  if (!xml) return out;
  const re = /<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    out.push(extractTextTags(m[1]));
  }
  return out;
}

function parseComments(xml: string): Map<string, string> {
  const out = new Map<string, string>();
  if (!xml) return out;
  const re = /<(?:\w+:)?comment\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?comment>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const attrs = parseAttrs(m[1]);
    const ref = attrs.ref?.toUpperCase();
    if (!ref) continue;
    const text = extractTextTags(m[2]).replace(/\s+/g, " ").trim();
    if (text) out.set(ref, text);
  }
  return out;
}

/** Parse WPS / Tencent Docs `xl/cellimages.xml` -> Map<imageId, mediaPath>. */
function parseCellImages(
  cellImagesXml: string,
  cellImagesRels: Map<string, { target: string; type: string }>,
): Map<string, string> {
  const out = new Map<string, string>();
  if (!cellImagesXml || !cellImagesRels.size) return out;
  const re = /<(?:\w+:)?cellImage\b[^>]*>([\s\S]*?)<\/(?:\w+:)?cellImage>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cellImagesXml))) {
    const block = m[1];
    const cNvPr = /<(?:\w+:)?cNvPr\b([^>]*?)\/?>/.exec(block);
    const blip = /<(?:\w+:)?blip\b([^>]*?)\/?>/.exec(block);
    if (!cNvPr || !blip) continue;
    const cAttrs = parseAttrs(cNvPr[1]);
    const bAttrs = parseAttrs(blip[1]);
    const imgId = cAttrs.name || cAttrs.id || "";
    const rId = bAttrs.embed || bAttrs["r:embed"] || bAttrs.link || "";
    const rel = rId ? cellImagesRels.get(rId) : undefined;
    if (imgId && rel?.target) {
      out.set(imgId, rel.target);
    }
  }
  return out;
}

/** Parse Microsoft 365 RichData cell images: vm (1-based) -> mediaPath. */
function parseRichDataImages(
  getText: (path: string) => string,
  getRels: (path: string) => Map<string, { target: string; type: string }>,
): Map<number, string> {
  const vmToMedia = new Map<number, string>();
  const metadataXml = getText("xl/metadata.xml");
  const richValueXml = getText("xl/richData/rdrichvalue.xml");
  const richValueRelXml = getText("xl/richData/richValueRel.xml");
  if (!metadataXml || !richValueXml || !richValueRelXml) return vmToMedia;

  const rels = getRels("xl/richData/richValueRel.xml");
  if (!rels.size) return vmToMedia;

  // Ordered list of <rel r:id="rIdN"/> inside richValueRel.xml -> mediaPath
  const relTargets: string[] = [];
  const relRe = /<(?:\w+:)?rel\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = relRe.exec(richValueRelXml))) {
    const attrs = parseAttrs(m[1]);
    const rId = attrs.id || attrs["r:id"] || "";
    const entry = rId ? rels.get(rId) : undefined;
    relTargets.push(entry?.target || "");
  }

  // Ordered list of <rv> inside rdrichvalue.xml -> first integer <v> that points to a valid image rel
  const rvMedia: string[] = [];
  const rvRe = /<(?:\w+:)?rv\b[^>]*>([\s\S]*?)<\/(?:\w+:)?rv>/g;
  while ((m = rvRe.exec(richValueXml))) {
    const vRe = /<(?:\w+:)?v\b[^>]*>([^<]*)<\/(?:\w+:)?v>/g;
    let found = "";
    let vm: RegExpExecArray | null;
    while ((vm = vRe.exec(m[1]))) {
      const idx = Number(vm[1].trim());
      if (Number.isInteger(idx) && idx >= 0 && idx < relTargets.length && relTargets[idx]) {
        found = relTargets[idx];
        break;
      }
    }
    rvMedia.push(found);
  }

  // valueMetadata <bk> entries (1-based index matches cell vm="N")
  const vmSection = /<(?:\w+:)?valueMetadata\b[^>]*>([\s\S]*?)<\/(?:\w+:)?valueMetadata>/.exec(metadataXml);
  if (!vmSection) return vmToMedia;
  const bkRe = /<(?:\w+:)?bk\b[^>]*>([\s\S]*?)<\/(?:\w+:)?bk>/g;
  let bkIndex = 0;
  while ((m = bkRe.exec(vmSection[1]))) {
    bkIndex++;
    const rc = /<(?:\w+:)?rc\b([^>]*?)\/?>/.exec(m[1]);
    if (!rc) continue;
    const attrs = parseAttrs(rc[1]);
    const rvIdx = Number(attrs.v);
    if (Number.isInteger(rvIdx) && rvIdx >= 0 && rvIdx < rvMedia.length && rvMedia[rvIdx]) {
      vmToMedia.set(bkIndex, rvMedia[rvIdx]);
    }
  }
  return vmToMedia;
}

/** Parse drawing XML (`twoCellAnchor` / `oneCellAnchor` / `absoluteAnchor`) -> anchored image refs. */
function parseDrawingImages(
  drawingXml: string,
  drawingRels: Map<string, { target: string; type: string }>,
): XlsxImageRef[] {
  const out: XlsxImageRef[] = [];
  if (!drawingXml || !drawingRels.size) return out;
  const anchorRe = /<(?:\w+:)?(twoCellAnchor|oneCellAnchor|absoluteAnchor)\b[^>]*>([\s\S]*?)<\/(?:\w+:)?\1>/g;
  let m: RegExpExecArray | null;
  while ((m = anchorRe.exec(drawingXml))) {
    const kind = m[1];
    const block = m[2];
    let row = 0;
    let col = 0;
    if (kind !== "absoluteAnchor") {
      const fromMatch = /<(?:\w+:)?from\b[^>]*>([\s\S]*?)<\/(?:\w+:)?from>/.exec(block);
      if (fromMatch) {
        const colM = /<(?:\w+:)?col\b[^>]*>\s*(\d+)\s*<\/(?:\w+:)?col>/.exec(fromMatch[1]);
        const rowM = /<(?:\w+:)?row\b[^>]*>\s*(\d+)\s*<\/(?:\w+:)?row>/.exec(fromMatch[1]);
        if (colM && rowM) {
          col = Number(colM[1]) + 1;
          row = Number(rowM[1]) + 1;
        }
      }
    }
    const cNvPr = /<(?:\w+:)?cNvPr\b([^>]*?)\/?>/.exec(block);
    const name = cNvPr ? (parseAttrs(cNvPr[1]).descr || parseAttrs(cNvPr[1]).name || undefined) : undefined;
    // A group/anchor may contain one or more <blip> tags.
    const blipRe = /<(?:\w+:)?blip\b([^>]*?)\/?>/g;
    let bm: RegExpExecArray | null;
    while ((bm = blipRe.exec(block))) {
      const bAttrs = parseAttrs(bm[1]);
      const rId = bAttrs.embed || bAttrs["r:embed"] || bAttrs.link || "";
      const rel = rId ? drawingRels.get(rId) : undefined;
      if (!rel?.target) continue;
      out.push({
        row,
        col,
        cellRef: row > 0 && col > 0 ? `${colToLetters(col)}${row}` : "sheet",
        mediaPath: rel.target,
        source: "drawing",
        name,
      });
    }
  }
  return out;
}

function sniffImageMime(path: string, data: Uint8Array): string | null {
  if (data.length >= 4) {
    if (data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47) return "image/png";
    if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
    if (data[0] === 0x47 && data[1] === 0x49 && data[2] === 0x46 && data[3] === 0x38) return "image/gif";
    if (
      data.length >= 12 &&
      data[0] === 0x52 &&
      data[1] === 0x49 &&
      data[2] === 0x46 &&
      data[3] === 0x46 &&
      data[8] === 0x57 &&
      data[9] === 0x45 &&
      data[10] === 0x42 &&
      data[11] === 0x50
    ) {
      return "image/webp";
    }
    if (data[0] === 0x42 && data[1] === 0x4d) return "image/bmp";
  }
  const dot = path.lastIndexOf(".");
  if (dot >= 0) {
    const ext = path.slice(dot + 1).toLowerCase();
    if (IMAGE_MIME_BY_EXT[ext]) return IMAGE_MIME_BY_EXT[ext];
  }
  return null;
}

function extractDispImgIds(text: string): string[] {
  if (!text || !text.includes("DISPIMG")) return [];
  const ids: string[] = [];
  const re = /DISPIMG\s*\(\s*["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[1]) ids.push(m[1]);
  }
  return ids;
}

export function parseXlsxBuffer(input: Uint8Array): XlsxWorkbook {
  if (!isZipBuffer(input)) {
    throw Error("Not a valid .xlsx (ZIP) archive");
  }
  let entryCount = 0;
  let totalUncompressed = 0;
  const warnings: string[] = [];

  const rawFiles = unzipSync(input, {
    filter(file) {
      entryCount++;
      if (entryCount > MAX_ZIP_ENTRIES) {
        throw Error(`XLSX archive exceeds ${MAX_ZIP_ENTRIES} entries`);
      }
      if (file.originalSize > MAX_ZIP_ENTRY_BYTES) {
        warnings.push(`跳过过大条目 ${file.name} (${file.originalSize} bytes)`);
        return false;
      }
      totalUncompressed += file.originalSize;
      if (totalUncompressed > MAX_ZIP_TOTAL_BYTES) {
        throw Error(`XLSX uncompressed content exceeds ${MAX_ZIP_TOTAL_BYTES >> 20}MiB`);
      }
      return true;
    },
  });

  // Case-insensitive lookup index preserving normalized paths.
  const entries = new Map<string, { path: string; data: Uint8Array }>();
  for (const [rawName, data] of Object.entries(rawFiles)) {
    const norm = normZipPath(rawName);
    if (!norm) continue;
    entries.set(norm.toLowerCase(), { path: norm, data });
  }

  const decoder = new TextDecoder("utf-8", { fatal: false });
  const getEntry = (p: string) => entries.get(normZipPath(p).toLowerCase());
  const getText = (p: string) => {
    const e = getEntry(p);
    return e ? decoder.decode(e.data) : "";
  };
  const getRels = (p: string) => {
    const xml = getText(relsPathFor(p));
    return xml ? parseRels(xml, normZipPath(p)) : new Map<string, { target: string; type: string }>();
  };

  const workbookXml = getText("xl/workbook.xml");
  if (!workbookXml) {
    throw Error("ZIP archive is not an .xlsx workbook (missing xl/workbook.xml)");
  }

  const date1904 = /<(?:\w+:)?workbookPr\b[^>]*\bdate1904="(?:1|true)"/i.test(workbookXml);
  const workbookRels = getRels("xl/workbook.xml");
  const sharedStrings = parseSharedStrings(getText("xl/sharedStrings.xml"));
  const dateStyleIndices = parseDateStyleIndices(getText("xl/styles.xml"));
  const cellImageMap = parseCellImages(getText("xl/cellimages.xml"), getRels("xl/cellimages.xml"));
  const richDataMap = parseRichDataImages(getText, getRels);

  // Collect all supported image media inside xl/media/*
  const media = new Map<string, XlsxMediaEntry>();
  for (const entry of entries.values()) {
    if (!entry.path.toLowerCase().startsWith("xl/media/")) continue;
    if (media.size >= MAX_MEDIA_ITEMS) {
      warnings.push(`工作簿内嵌媒体超过 ${MAX_MEDIA_ITEMS} 个，已截断剩余媒体`);
      break;
    }
    const mime = sniffImageMime(entry.path, entry.data);
    if (!mime) continue;
    media.set(entry.path.toLowerCase(), { path: entry.path, mime, data: entry.data });
  }

  // Extract ordered sheets from workbook.xml
  const sheetSpecs: Array<{ name: string; target: string; hidden: boolean }> = [];
  const sheetRe = /<(?:\w+:)?sheet\b([^>]*?)\/?>/g;
  let sm: RegExpExecArray | null;
  while ((sm = sheetRe.exec(workbookXml))) {
    const attrs = parseAttrs(sm[1]);
    const name = attrs.name || `Sheet${sheetSpecs.length + 1}`;
    const rId = attrs["r:id"] || attrs.id || "";
    const rel = rId ? workbookRels.get(rId) : undefined;
    if (!rel?.target) continue;
    const state = (attrs.state || "").toLowerCase();
    sheetSpecs.push({
      name,
      target: rel.target,
      hidden: state === "hidden" || state === "veryhidden",
    });
  }

  const referencedMedia = new Set<string>();
  const sheets: XlsxSheet[] = [];

  for (let i = 0; i < sheetSpecs.length; i++) {
    const spec = sheetSpecs[i];
    const sheetXml = getText(spec.target);
    if (!sheetXml) continue;

    const sheetRels = getRels(spec.target);
    const comments = new Map<string, string>();
    const images: XlsxImageRef[] = [];

    // 1) Drawing-based floating images & comments
    for (const rel of sheetRels.values()) {
      const lowerType = rel.type.toLowerCase();
      if (lowerType.includes("/drawing")) {
        const drawingXml = getText(rel.target);
        const drawingRels = getRels(rel.target);
        for (const img of parseDrawingImages(drawingXml, drawingRels)) {
          const mediaEntry = media.get(img.mediaPath.toLowerCase());
          if (!mediaEntry) continue;
          img.mediaPath = mediaEntry.path;
          referencedMedia.add(mediaEntry.path.toLowerCase());
          images.push(img);
        }
      } else if (lowerType.includes("/comments")) {
        for (const [ref, note] of parseComments(getText(rel.target))) {
          comments.set(ref, note);
        }
      }
    }

    // 2) Merge ranges
    const merges: string[] = [];
    const mergeRe = /<(?:\w+:)?mergeCell\b([^>]*?)\/?>/g;
    let mm: RegExpExecArray | null;
    while ((mm = mergeRe.exec(sheetXml))) {
      const ref = parseAttrs(mm[1]).ref;
      if (ref) merges.push(ref);
    }

    // 3) Cells (and DISPIMG / RichData image bindings)
    const rowMap = new Map<number, Map<number, string>>();
    const setCell = (r: number, c: number, text: string) => {
      let row = rowMap.get(r);
      if (!row) {
        row = new Map<number, string>();
        rowMap.set(r, row);
      }
      row.set(c, text);
    };

    const sheetDataMatch = /<(?:\w+:)?sheetData\b[^>]*>([\s\S]*?)<\/(?:\w+:)?sheetData>/.exec(sheetXml);
    const sheetData = sheetDataMatch ? sheetDataMatch[1] : sheetXml;

    const cellRe = /<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g;
    let cm: RegExpExecArray | null;
    while ((cm = cellRe.exec(sheetData))) {
      const attrs = parseAttrs(cm[1]);
      const inner = cm[2] || "";
      const ref = attrs.r;
      if (!ref) continue;
      const coord = parseCellRef(ref);
      if (!coord) continue;

      const cellType = attrs.t || "";
      const styleIdx = attrs.s !== undefined ? Number(attrs.s) : -1;
      const vmIdx = attrs.vm !== undefined ? Number(attrs.vm) : 0;

      const fMatch = /<(?:\w+:)?f\b[^>]*>([\s\S]*?)<\/(?:\w+:)?f>/.exec(inner);
      const formula = fMatch ? decodeXmlEntities(fMatch[1]) : "";
      const vMatch = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(inner);
      const rawVal = vMatch ? decodeXmlEntities(vMatch[1]) : "";

      let text = "";
      if (cellType === "s") {
        const sIdx = Number(rawVal);
        if (Number.isInteger(sIdx) && sIdx >= 0 && sIdx < sharedStrings.length) {
          text = sharedStrings[sIdx];
        }
      } else if (cellType === "inlineStr") {
        const isMatch = /<(?:\w+:)?is\b[^>]*>([\s\S]*?)<\/(?:\w+:)?is>/.exec(inner);
        text = isMatch ? extractTextTags(isMatch[1]) : extractTextTags(inner);
      } else if (cellType === "b") {
        text = rawVal === "1" || rawVal.toLowerCase() === "true" ? "TRUE" : "FALSE";
      } else if (cellType === "str" || cellType === "e") {
        text = rawVal;
      } else if (rawVal) {
        if (styleIdx >= 0 && dateStyleIndices.has(styleIdx)) {
          const formatted = formatExcelDate(Number(rawVal), date1904);
          text = formatted ?? rawVal;
        } else {
          text = rawVal;
        }
      }

      // Check WPS / Tencent Docs DISPIMG("ID_xxx", 1) in formula or cached text
      const dispIds = [...new Set([...extractDispImgIds(formula), ...extractDispImgIds(text)])];
      let boundDispImg = false;
      for (const imgId of dispIds) {
        const target = cellImageMap.get(imgId);
        const mediaEntry = target ? media.get(target.toLowerCase()) : undefined;
        if (mediaEntry) {
          boundDispImg = true;
          referencedMedia.add(mediaEntry.path.toLowerCase());
          images.push({
            row: coord.row,
            col: coord.col,
            cellRef: `${colToLetters(coord.col)}${coord.row}`,
            mediaPath: mediaEntry.path,
            source: "dispimg",
            name: imgId,
          });
        }
      }
      if (boundDispImg && /^\s*=?(_xlfn\.)?DISPIMG\s*\(/i.test(text.trim())) {
        text = "";
      }

      // Check Microsoft 365 RichData cell image via vm attribute
      if (vmIdx > 0 && richDataMap.has(vmIdx)) {
        const target = richDataMap.get(vmIdx)!;
        const mediaEntry = media.get(target.toLowerCase());
        if (mediaEntry) {
          referencedMedia.add(mediaEntry.path.toLowerCase());
          images.push({
            row: coord.row,
            col: coord.col,
            cellRef: `${colToLetters(coord.col)}${coord.row}`,
            mediaPath: mediaEntry.path,
            source: "richdata",
          });
          // RichData cells often store "#VALUE!" as fallback cached text in older Excel schemas
          if (text === "#VALUE!") text = "";
        }
      }

      const comment = comments.get(ref.toUpperCase());
      if (comment) {
        text = text ? `${text} [批注: ${comment}]` : `[批注: ${comment}]`;
      }

      if (text !== "") {
        setCell(coord.row, coord.col, text);
      }
    }

    // Fill vertical merge continuation markers for non-empty master cells so sub-rows don't lose group labels
    // (e.g., merged column A "可视化图表" across A18:A21).
    for (const range of merges) {
      const [startRef, endRef] = range.split(":");
      if (!startRef || !endRef) continue;
      const start = parseCellRef(startRef);
      const end = parseCellRef(endRef);
      if (!start || !end) continue;
      if (start.col !== end.col || end.row <= start.row || end.row - start.row > 200) continue;
      const masterText = rowMap.get(start.row)?.get(start.col);
      if (!masterText) continue;
      const shortMaster = masterText.replace(/\s+/g, " ").trim().slice(0, 24);
      for (let r = start.row + 1; r <= end.row; r++) {
        // Only annotate rows that already have other content or an image anchored on that row.
        const hasRowContent = rowMap.has(r) || images.some((im) => im.row === r);
        if (!hasRowContent) continue;
        if (!rowMap.get(r)?.has(start.col)) {
          setCell(r, start.col, `↳(${shortMaster})`);
        }
      }
    }

    // Ensure rows that only contain anchored images (no text) still appear in output.
    for (const img of images) {
      if (img.row > 0 && !rowMap.has(img.row)) {
        rowMap.set(img.row, new Map<number, string>());
      }
    }

    // Deduplicate identical (row, col, mediaPath) image bindings.
    const seenImg = new Set<string>();
    const uniqueImages: XlsxImageRef[] = [];
    for (const img of images) {
      const key = `${img.row}:${img.col}:${img.mediaPath.toLowerCase()}`;
      if (seenImg.has(key)) continue;
      seenImg.add(key);
      uniqueImages.push(img);
    }
    uniqueImages.sort((a, b) => a.row - b.row || a.col - b.col || a.mediaPath.localeCompare(b.mediaPath));

    let maxRow = 0;
    let maxCol = 0;
    const sortedRowNums = [...rowMap.keys()].sort((a, b) => a - b);
    const rows: XlsxRow[] = [];
    for (const r of sortedRowNums) {
      const cells = rowMap.get(r)!;
      if (r > maxRow) maxRow = r;
      for (const c of cells.keys()) {
        if (c > maxCol) maxCol = c;
      }
      rows.push({ row: r, cells });
    }
    for (const img of uniqueImages) {
      if (img.row > maxRow) maxRow = img.row;
      if (img.col > maxCol) maxCol = img.col;
    }

    sheets.push({
      index: i + 1,
      name: spec.name,
      hidden: spec.hidden,
      maxRow,
      maxCol,
      rows,
      images: uniqueImages,
      merges,
    });
  }

  const unanchoredMedia: string[] = [];
  for (const [key, entry] of media) {
    if (!referencedMedia.has(key)) unanchoredMedia.push(entry.path);
  }
  unanchoredMedia.sort();

  return { sheets, media, unanchoredMedia, warnings };
}

export interface MaterializedXlsxImage {
  url: string;
  mime: string;
  width?: number;
  height?: number;
}

export interface FormatXlsxOptions {
  path: string;
  sheet?: string;
  imagesByMedia: Map<string, MaterializedXlsxImage>;
}

function escapeCell(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\n+/g, " ↵ ")
    .replace(/\|/g, "\\|")
    .trim();
}

/** Render parsed workbook into structured Markdown text with inline blob image refs and image index. */
export function formatXlsxMarkdown(wb: XlsxWorkbook, opts: FormatXlsxOptions): {
  text: string;
  selectedSheets: string[];
  allSheets: Array<{ index: number; name: string; rows: number; cols: number; images: number; hidden?: boolean }>;
  imageCount: number;
} {
  const allSheets = wb.sheets.map((s) => ({
    index: s.index,
    name: s.name,
    rows: s.rows.length,
    cols: s.maxCol,
    images: s.images.length,
    ...(s.hidden ? { hidden: true } : {}),
  }));

  let targetSheets = wb.sheets;
  const sheetQuery = typeof opts.sheet === "string" ? opts.sheet.trim() : "";
  if (sheetQuery) {
    const byExact = wb.sheets.filter((s) => s.name === sheetQuery);
    const byLower = byExact.length ? byExact : wb.sheets.filter((s) => s.name.toLowerCase() === sheetQuery.toLowerCase());
    const byIdx =
      byLower.length
        ? byLower
        : /^\d+$/.test(sheetQuery)
          ? wb.sheets.filter((s) => s.index === Number(sheetQuery))
          : [];
    const bySub = byIdx.length ? byIdx : wb.sheets.filter((s) => s.name.toLowerCase().includes(sheetQuery.toLowerCase()));
    if (!bySub.length) {
      const names = wb.sheets.map((s) => `${s.index}:${s.name}`).join(", ");
      throw Error(`Worksheet "${sheetQuery}" not found. Available sheets: ${names}`);
    }
    targetSheets = bySub;
  }

  const lines: string[] = [];
  lines.push(`# XLSX Workbook: ${opts.path}`);
  lines.push(`Sheets (${wb.sheets.length}): ${wb.sheets.map((s) => `[${s.index}] ${s.name}${s.hidden ? " (hidden)" : ""} (${s.rows.length} rows, ${s.images.length} images)`).join(" | ")}`);
  if (wb.warnings.length) {
    lines.push(`Warnings: ${wb.warnings.join("; ")}`);
  }
  if (!sheetQuery && wb.sheets.length > 1) {
    lines.push(`Tip: Pass sheet="<sheet name or 1-based index>" to read a specific worksheet directly, and call read(path="/api/blobs/...") on any image ref below to inspect high-res details.`);
  } else {
    lines.push(`Tip: Call read(path="/api/blobs/...") on any image ref below to inspect high-res details (supports crop for large images).`);
  }

  let totalRenderedImages = 0;

  for (const sheet of targetSheets) {
    lines.push("");
    lines.push(`## Sheet ${sheet.index}: ${sheet.name}${sheet.hidden ? " (hidden)" : ""}`);
    lines.push(`Range: ${sheet.rows.length} non-empty rows (maxRow=${sheet.maxRow}), cols A..${colToLetters(Math.max(1, sheet.maxCol))}, images=${sheet.images.length}`);

    if (!sheet.rows.length && !sheet.images.length) {
      lines.push("(empty sheet)");
      continue;
    }

    // Group images by (row, col)
    const cellImgs = new Map<string, XlsxImageRef[]>();
    const sheetLevelImgs: XlsxImageRef[] = [];
    for (const img of sheet.images) {
      if (img.row > 0 && img.col > 0) {
        const key = `${img.row}:${img.col}`;
        const list = cellImgs.get(key) || [];
        list.push(img);
        cellImgs.set(key, list);
      } else {
        sheetLevelImgs.push(img);
      }
    }

    // Determine active columns (columns that actually have text or images) to avoid wide blank gaps
    const activeColSet = new Set<number>();
    for (const row of sheet.rows) {
      for (const c of row.cells.keys()) activeColSet.add(c);
    }
    for (const img of sheet.images) {
      if (img.col > 0) activeColSet.add(img.col);
    }
    const activeCols = [...activeColSet].sort((a, b) => a - b);

    if (activeCols.length) {
      const header = ["Row", ...activeCols.map((c) => colToLetters(c))];
      lines.push(`| ${header.join(" | ")} |`);
      lines.push(`| ${header.map(() => "---").join(" | ")} |`);

      for (const row of sheet.rows) {
        const vals: string[] = [String(row.row)];
        for (const c of activeCols) {
          const text = row.cells.get(c) || "";
          const imgs = cellImgs.get(`${row.row}:${c}`) || [];
          const imgTags = imgs.map((im) => {
            const mat = opts.imagesByMedia.get(im.mediaPath.toLowerCase());
            if (!mat) return `[img: ${im.mediaPath}]`;
            const dim = mat.width && mat.height ? ` ${mat.width}x${mat.height}` : "";
            return `[img: ${mat.url}${dim}]`;
          });
          const combined = [escapeCell(text), ...imgTags].filter(Boolean).join(" ");
          vals.push(combined);
        }
        lines.push(`| ${vals.join(" | ")} |`);
      }
    }

    if (sheet.images.length) {
      lines.push("");
      lines.push(`### Images in "${sheet.name}" (${sheet.images.length})`);
      for (const im of sheet.images) {
        const mat = opts.imagesByMedia.get(im.mediaPath.toLowerCase());
        if (!mat) continue;
        totalRenderedImages++;
        const dim = mat.width && mat.height ? `${mat.width}x${mat.height}` : "unknown";
        // Include a compact snippet from the same row so AI can quickly filter which images to inspect.
        const rowObj = im.row > 0 ? sheet.rows.find((r) => r.row === im.row) : undefined;
        const rowPreview = rowObj
          ? [...rowObj.cells.entries()]
              .sort((a, b) => a[0] - b[0])
              .map(([, v]) => escapeCell(v))
              .filter(Boolean)
              .join(" | ")
              .slice(0, 120)
          : "";
        lines.push(
          `- ${im.cellRef} (${im.source}, ${dim}): ${mat.url}${rowPreview ? ` — ${rowPreview}` : ""}`,
        );
      }
    }

    if (sheetLevelImgs.length && !activeCols.length) {
      // Already listed in Images section above.
    }
  }

  if (!sheetQuery && wb.unanchoredMedia.length) {
    lines.push("");
    lines.push(`## Unanchored Workbook Images (${wb.unanchoredMedia.length})`);
    for (const p of wb.unanchoredMedia) {
      const mat = opts.imagesByMedia.get(p.toLowerCase());
      if (!mat) continue;
      totalRenderedImages++;
      const dim = mat.width && mat.height ? `${mat.width}x${mat.height}` : "unknown";
      lines.push(`- ${p} (${dim}): ${mat.url}`);
    }
  }

  return {
    text: lines.join("\n"),
    selectedSheets: targetSheets.map((s) => s.name),
    allSheets,
    imageCount: totalRenderedImages,
  };
}
