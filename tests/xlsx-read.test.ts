import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { strToU8, zipSync } from "fflate";
import sharp from "sharp";
import { createBufferXlsxSource, formatXlsxMarkdown, parseXlsxBuffer, parseXlsxSource, type XlsxByteSource } from "../server/core/xlsx";
import { Tools } from "../server/core/tools";
import { Store } from "../server/core/store";
import { Engine } from "../server/core/engine";
import { Catalog } from "../server/core/catalog";
import { Subscriptions } from "../server/core/subscriptions";
import { Chrome } from "../server/core/chrome";
import { ChromeBridge } from "../server/core/chrome-bridge";
import { createProgressWatchdog, specialistSystemPrompt } from "../server/core/agent-phase";

async function makePng(width: number, height: number, r: number, g: number, b: number): Promise<Uint8Array> {
  const buf = await sharp({
    create: { width, height, channels: 3, background: { r, g, b } },
  })
    .png()
    .toBuffer();
  return new Uint8Array(buf);
}

async function buildRichTestWorkbook(): Promise<Uint8Array> {
  const imgFloating = await makePng(64, 32, 220, 40, 40);
  const imgDisp = await makePng(48, 24, 40, 180, 60);
  const imgRich = await makePng(36, 18, 40, 90, 220);
  const imgUnanchored = await makePng(20, 20, 200, 160, 20);

  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
</Types>`),
    "xl/workbook.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Top charts走查单" sheetId="1" r:id="rId1"/>
    <sheet name="月度走查" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
</Relationships>`),
    "xl/sharedStrings.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="10" uniqueCount="10">
  <si><t>组件类型</t></si>
  <si><t>问题描述</t></si>
  <si><t>问题截图</t></si>
  <si><t>优先级</t></si>
  <si><t>可视化图表</t></si>
  <si><r><t>折线图hover态线不统一</t></r><r><t>_x000A_标准应为实线</t></r></si>
  <si><t>P0</t></si>
  <si><t>X轴字号不一致</t></si>
  <si><t>P1</t></si>
  <si><t>大宽表箭头颜色</t></si>
</sst>`),
    "xl/styles.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cellXfs count="2">
    <xf numFmtId="0"/>
    <xf numFmtId="14"/>
  </cellXfs>
</styleSheet>`),
    // Sheet 1: floating drawing image on C2, WPS DISPIMG on C3, RichData image on C4, vertical merge A2:A3, date on E2, comment on B2
    "xl/worksheets/sheet1.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
           xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetData>
    <row r="1">
      <c r="A1" t="s"><v>0</v></c>
      <c r="B1" t="s"><v>1</v></c>
      <c r="C1" t="s"><v>2</v></c>
      <c r="D1" t="s"><v>3</v></c>
      <c r="E1" t="inlineStr"><is><t>日期</t></is></c>
    </row>
    <row r="2">
      <c r="A2" t="s"><v>4</v></c>
      <c r="B2" t="s"><v>5</v></c>
      <c r="D2" t="s"><v>6</v></c>
      <c r="E2" s="1"><v>46023</v></c>
    </row>
    <row r="3">
      <c r="B3" t="s"><v>7</v></c>
      <c r="C3" t="str"><f>_xlfn.DISPIMG("ID_WPS_001",1)</f><v>=DISPIMG("ID_WPS_001",1)</v></c>
      <c r="D3" t="s"><v>8</v></c>
    </row>
    <row r="4">
      <c r="A4" t="s"><v>9</v></c>
      <c r="B4" t="inlineStr"><is><t>箭头统一换黑色</t></is></c>
      <c r="C4" t="e" vm="1"><v>#VALUE!</v></c>
      <c r="D4" t="s"><v>6</v></c>
    </row>
  </sheetData>
  <mergeCells count="1">
    <mergeCell ref="A2:A3"/>
  </mergeCells>
  <drawing r:id="rIdDrawing"/>
</worksheet>`),
    "xl/worksheets/_rels/sheet1.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdDrawing" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
  <Relationship Id="rIdComments" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="../comments1.xml"/>
</Relationships>`),
    "xl/drawings/drawing1.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"
          xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <xdr:twoCellAnchor>
    <xdr:from><xdr:col>2</xdr:col><xdr:row>1</xdr:row></xdr:from>
    <xdr:to><xdr:col>3</xdr:col><xdr:row>2</xdr:row></xdr:to>
    <xdr:pic>
      <xdr:nvPicPr><xdr:cNvPr id="2" name="Picture 1" descr="hover态截图"/></xdr:nvPicPr>
      <xdr:blipFill><a:blip r:embed="rIdImg1"/></xdr:blipFill>
    </xdr:pic>
  </xdr:twoCellAnchor>
</xdr:wsDr>`),
    "xl/drawings/_rels/drawing1.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>
</Relationships>`),
    "xl/comments1.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<comments xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <commentList>
    <comment ref="B2"><text><t>设计师重点确认</t></text></comment>
  </commentList>
</comments>`),
    // WPS / Tencent Docs embedded cell image mapping
    "xl/cellimages.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<etc:cellImages xmlns:etc="http://www.wps.cn/officeDocument/2017/etCustomData"
                xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"
                xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
                xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <etc:cellImage>
    <xdr:pic>
      <xdr:nvPicPr><xdr:cNvPr id="10" name="ID_WPS_001"/></xdr:nvPicPr>
      <xdr:blipFill><a:blip r:embed="rIdDisp1"/></xdr:blipFill>
    </xdr:pic>
  </etc:cellImage>
</etc:cellImages>`),
    "xl/_rels/cellimages.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdDisp1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image2.png"/>
</Relationships>`),
    // Microsoft 365 RichData cell image mapping (vm="1" -> rv[0] -> rel[0] -> media/image3.png)
    "xl/metadata.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<metadata xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <valueMetadata count="1"><bk><rc t="1" v="0"/></bk></valueMetadata>
</metadata>`),
    "xl/richData/rdrichvalue.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<rvData xmlns="http://schemas.microsoft.com/office/spreadsheetml/2017/richdata">
  <rv s="0"><v>0</v><v>5</v></rv>
</rvData>`),
    "xl/richData/richValueRel.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<richValueRels xmlns="http://schemas.microsoft.com/office/spreadsheetml/2022/richvaluerel"
               xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <rel r:id="rIdRich1"/>
</richValueRels>`),
    "xl/richData/_rels/richValueRel.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdRich1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image3.png"/>
</Relationships>`),
    // Sheet 2: simple text sheet
    "xl/worksheets/sheet2.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="inlineStr"><is><t>月份</t></is></c>
      <c r="B1" t="inlineStr"><is><t>结论</t></is></c>
    </row>
    <row r="2">
      <c r="A2" t="inlineStr"><is><t>11-12月</t></is></c>
      <c r="B2" t="inlineStr"><is><t>无 Top Charts P0</t></is></c>
    </row>
  </sheetData>
</worksheet>`),
    "xl/media/image1.png": imgFloating,
    "xl/media/image2.png": imgDisp,
    "xl/media/image3.png": imgRich,
    "xl/media/image4.png": imgUnanchored,
  };

  return zipSync(files);
}

test("parseXlsxBuffer extracts text, merges, dates, comments, and all 3 embedded image anchor formats", async () => {
  const xlsx = await buildRichTestWorkbook();
  const wb = parseXlsxBuffer(xlsx);

  assert.equal(wb.sheets.length, 2);
  const s1 = wb.sheets[0];
  assert.equal(s1.name, "Top charts走查单");
  assert.equal(s1.images.length, 3);

  // Floating drawing image anchored to C2
  assert.deepEqual(
    s1.images.map((im) => ({ cellRef: im.cellRef, source: im.source, mediaPath: im.mediaPath })),
    [
      { cellRef: "C2", source: "drawing", mediaPath: "xl/media/image1.png" },
      { cellRef: "C3", source: "dispimg", mediaPath: "xl/media/image2.png" },
      { cellRef: "C4", source: "richdata", mediaPath: "xl/media/image3.png" },
    ],
  );

  // Vertical merge A2:A3 propagates group label into row 3, comment preserved on B2, Excel date formatted on E2
  const row2 = s1.rows.find((r) => r.row === 2)!;
  const row3 = s1.rows.find((r) => r.row === 3)!;
  assert.match(row2.cells.get(2) || "", /折线图hover态线不统一\n标准应为实线 \[批注: 设计师重点确认\]/);
  assert.equal(row2.cells.get(5), "2026-01-01");
  assert.equal(row3.cells.get(1), "↳(可视化图表)");
  // DISPIMG formula text suppressed once bound as image
  assert.equal(row3.cells.get(3), undefined);

  // Unanchored media kept in fallback list
  assert.deepEqual(wb.unanchoredMedia, ["xl/media/image4.png"]);
});

test("Tools.read natively parses .xlsx workbooks, filters by sheet, and materializes inspectable image blobs", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vega-xlsx-read-"));
  const store = await Store.open(":memory:");
  const engine = await Engine.create(store, new Catalog(store, new Subscriptions(store, "")), new Chrome(store, new ChromeBridge(), ""));
  engine.employee.closed = true;
  try {
    const xlsxPath = join(dir, "design-review.xlsx");
    const xlsxBytes = await buildRichTestWorkbook();
    await writeFile(xlsxPath, xlsxBytes);

    const cfg: any = {
      scenes: { lightweight: ["fixture/light"], computer: ["fixture/light"] },
      provider: {
        fixture: {
          api: "openai-completions",
          baseURL: "http://127.0.0.1:1",
          models: { light: { limit: { context: 128000, output: 4096 }, modalities: { input: ["text", "image"] } } },
        },
      },
    };
    await store.put("config", cfg);
    const session = await store.newSession({ cwd: dir, scene: "computer", model: "fixture/light" });
    const tools = await Tools.create(engine, session, cfg, new AbortController().signal, () => {});
    const model = await engine.catalog.resolve(cfg, "fixture/light");

    // 1) Read full workbook with sheet filter
    const res = await tools.execute(
      { id: "r-xlsx", name: "read", arguments: { path: xlsxPath, sheet: "Top charts走查单" } },
      model,
    );
    assert.equal(res.error, undefined);
    assert.equal(res.value.format, "xlsx");
    assert.deepEqual(res.value.selectedSheets, ["Top charts走查单"]);
    assert.equal(res.value.imageCount, 3);
    assert.match(res.value.text, /\| 2 \| 可视化图表 \| 折线图hover态线不统一 ↵ 标准应为实线 \[批注: 设计师重点确认\] \| \[img: \/api\/files\/[^\]]+ 64x32\] \| P0 \| 2026-01-01 \|/);
    assert.match(res.value.text, /\| 3 \| ↳\(可视化图表\) \| X轴字号不一致 \| \[img: \/api\/files\/[^\]]+ 48x24\] \| P1 \|/);
    assert.match(res.value.text, /\| 4 \| 大宽表箭头颜色 \| 箭头统一换黑色 \| \[img: \/api\/files\/[^\]]+ 36x18\] \| P0 \|/);

    // 2) Follow-up read on an extracted image file returns high-res pixels & dimensions
    const fileMatch = /\/api\/files\/[A-Za-z0-9_./%-]+\.(?:png|jpe?g|webp|gif)/.exec(res.value.text);
    assert.ok(fileMatch, "extracted image file URL should be present");
    const imgRes = await tools.execute(
      { id: "r-img", name: "read", arguments: { path: fileMatch[0] } },
      model,
    );
    assert.equal(imgRes.error, undefined);
    assert.equal(imgRes.value.width, 64);
    assert.equal(imgRes.value.height, 32);
    assert.equal(imgRes.images?.length, 1);

    // 3) Read second sheet by 1-based index
    const res2 = await tools.execute(
      { id: "r-xlsx-2", name: "read", arguments: { path: xlsxPath, sheet: "2" } },
      model,
    );
    assert.deepEqual(res2.value.selectedSheets, ["月度走查"]);
    assert.match(res2.value.text, /无 Top Charts P0/);

    // 4) Stored .xlsx blob attachment (/api/blobs/...) also parses natively
    const xlsxBlobId = await store.blob(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      Buffer.from(xlsxBytes),
    );
    await store.grantBlob(xlsxBlobId, session.id);
    const blobRead = await tools.execute(
      { id: "r-blob-xlsx", name: "read", arguments: { path: `/api/blobs/${xlsxBlobId}`, sheet: "1" } },
      model,
    );
    assert.equal(blobRead.value.format, "xlsx");
    assert.equal(blobRead.value.imageCount, 3);
  } finally {
    await engine.close();
    await store.close();
    await rm(dir, { recursive: true, force: true });
  }
});

test("browser_agent progress guard recognizes reading distinct sheets/crops of the same file as progress", () => {
  const guard = createProgressWatchdog({ role: "browser_agent", nudgeAfter: 1, breakAfterNudge: 1 });
  const r1 = guard.observe(
    [{ name: "read", arguments: { path: "/tmp/sheet.xlsx", sheet: "Sheet1" } }],
    [{ value: { path: "/tmp/sheet.xlsx", text: "ok" } }],
  );
  assert.equal(r1.action, "ok");

  const r2 = guard.observe(
    [{ name: "read", arguments: { path: "/tmp/sheet.xlsx", sheet: "Sheet2" } }],
    [{ value: { path: "/tmp/sheet.xlsx", text: "ok" } }],
  );
  assert.equal(r2.action, "ok");

  const r3 = guard.observe(
    [{ name: "read", arguments: { path: "/api/blobs/img1", crop: { x: 0, y: 0, width: 400, height: 400 } } }],
    [{ value: { path: "/api/blobs/img1" } }],
  );
  assert.equal(r3.action, "ok");

  const r4 = guard.observe(
    [{ name: "read", arguments: { path: "/api/blobs/img1", crop: { x: 400, y: 0, width: 400, height: 400 } } }],
    [{ value: { path: "/api/blobs/img1" } }],
  );
  assert.equal(r4.action, "ok");
});

test("parseXlsxSource selectively reads only target sheet and skips huge unrelated sheets' media", async () => {
  const smallPng = await makePng(32, 16, 20, 120, 220);
  // 256 KiB stored pseudo-image payload on an unrelated sheet (valid PNG header + large trailing chunk)
  const hugePng = new Uint8Array(256 * 1024);
  hugePng.set(smallPng, 0);

  const files: Record<string, Uint8Array> = {
    "xl/workbook.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="历史月度走查" sheetId="1" r:id="rId1"/>
    <sheet name="Top charts走查单" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
</Relationships>`),
    "xl/worksheets/sheet1.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
           xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>历史记录</t></is></c></row></sheetData>
  <drawing r:id="rIdD1"/>
</worksheet>`),
    "xl/worksheets/_rels/sheet1.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdD1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`),
    "xl/drawings/drawing1.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"
          xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <xdr:twoCellAnchor>
    <xdr:from><xdr:col>1</xdr:col><xdr:row>0</xdr:row></xdr:from>
    <xdr:to><xdr:col>2</xdr:col><xdr:row>1</xdr:row></xdr:to>
    <xdr:pic><xdr:nvPicPr><xdr:cNvPr id="1" name="Huge"/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rIdHuge"/></xdr:blipFill></xdr:pic>
  </xdr:twoCellAnchor>
</xdr:wsDr>`),
    "xl/drawings/_rels/drawing1.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdHuge" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/huge.png"/>
</Relationships>`),
    "xl/worksheets/sheet2.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
           xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetData>
    <row r="1">
      <c r="A1" t="inlineStr"><is><t>Segment</t></is></c>
      <c r="B1" t="inlineStr"><is><t>无需换行</t></is></c>
    </row>
  </sheetData>
  <drawing r:id="rIdD2"/>
</worksheet>`),
    "xl/worksheets/_rels/sheet2.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdD2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing2.xml"/>
</Relationships>`),
    "xl/drawings/drawing2.xml": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"
          xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <xdr:twoCellAnchor>
    <xdr:from><xdr:col>2</xdr:col><xdr:row>0</xdr:row></xdr:from>
    <xdr:to><xdr:col>3</xdr:col><xdr:row>1</xdr:row></xdr:to>
    <xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Target"/></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rIdSmall"/></xdr:blipFill></xdr:pic>
  </xdr:twoCellAnchor>
</xdr:wsDr>`),
    "xl/drawings/_rels/drawing2.xml.rels": strToU8(`<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdSmall" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/small.png"/>
</Relationships>`),
    // Put huge.png first (stored) and small.png later so we also verify ZIP stored (method=0) & selective skipping.
    "xl/media/huge.png": hugePng,
    "xl/media/small.png": smallPng,
  };

  // Store with level=0 to keep huge.png truly 256 KiB in the archive
  const archive = zipSync(files, { level: 0 });
  const rawSource = createBufferXlsxSource(archive);
  let bytesRead = 0;
  const trackingSource: XlsxByteSource = {
    size: rawSource.size,
    async read(offset: number, length: number) {
      const chunk = await rawSource.read(offset, length);
      bytesRead += chunk.byteLength;
      return chunk;
    },
  };

  // 1) Selecting only "Top charts走查单" succeeds even with a tight 64 KiB extraction budget
  // and skips reading the 256 KiB image from "历史月度走查".
  const wbSelected = await parseXlsxSource(trackingSource, {
    sheet: "Top charts走查单",
    maxExtractedBytes: 64 * 1024,
  });
  assert.equal(wbSelected.sheets.length, 2);
  assert.equal(wbSelected.sheets[0].loaded, false);
  assert.equal(wbSelected.sheets[1].loaded, true);
  assert.equal(wbSelected.sheets[1].images.length, 1);
  assert.equal(wbSelected.sheets[1].images[0].mediaPath, "xl/media/small.png");
  assert.equal(wbSelected.media.size, 1);
  assert.ok(wbSelected.media.has("xl/media/small.png"));
  assert.ok(!wbSelected.media.has("xl/media/huge.png"));
  assert.ok(bytesRead < archive.byteLength / 2, `expected selective read (< ${archive.byteLength / 2}B), got ${bytesRead}B`);

  const mdSelected = formatXlsxMarkdown(wbSelected, {
    path: "/tmp/big.xlsx",
    sheet: "Top charts走查单",
    imagesByMedia: new Map([["xl/media/small.png", { url: "/api/blobs/b1", mime: "image/png", width: 32, height: 16 }]]),
  });
  assert.match(mdSelected.text, /\[1\] 历史月度走查 \(not loaded\)/);
  assert.match(mdSelected.text, /\[img: \/api\/blobs\/b1 32x16\]/);

  // 2) Reading without `sheet` when total media exceeds budget gracefully defers media instead of throwing,
  // preserving text & image anchors across all sheets and guiding caller to pass `sheet`.
  const wbDeferred = await parseXlsxSource(createBufferXlsxSource(archive), {
    maxExtractedBytes: 64 * 1024,
  });
  assert.equal(wbDeferred.mediaDeferred, true);
  assert.equal(wbDeferred.media.size, 0);
  assert.equal(wbDeferred.sheets[0].images.length, 1);
  assert.equal(wbDeferred.sheets[1].images.length, 1);
  assert.ok(wbDeferred.warnings.some((w) => w.includes("sheet=")));

  const mdDeferred = formatXlsxMarkdown(wbDeferred, {
    path: "/tmp/big.xlsx",
    imagesByMedia: new Map(),
  });
  assert.match(mdDeferred.text, /pass sheet="Top charts走查单" to load/);
  assert.match(mdDeferred.text, /无需换行/);
});

test("browser_agent prompt forbids CSV fallback for sheets with images and requires re-checking downloads", () => {
  const prompt = specialistSystemPrompt("browser_agent", {});
  assert.match(prompt, /严禁改选导出 `\.csv`/);
  assert.match(prompt, /必须再次调用 `browser_debug\(kind="downloads"\)` 复查/);
});
