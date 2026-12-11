/**
 * Pure-JS Spec-Compliant 16:9 PPTX Builder (Zero dependencies, CF Workers safe).
 * Packages clean OOXML parts into an uncompressed CRC32 STORE ZIP archive.
 */

const ENC = new TextEncoder();

// Precomputed CRC32 lookup table
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function u16(v) { return [v & 0xff, (v >>> 8) & 0xff]; }
function u32(v) { return [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]; }

function buildZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const { name, data } of files) {
    const nameBytes = ENC.encode(name);
    const body = typeof data === "string" ? ENC.encode(data) : data;
    const crc = crc32(body);

    const lh = new Uint8Array([
      0x50, 0x4b, 0x03, 0x04, // Local file header signature
      20, 0,                  // Version needed
      0, 8,                   // UTF-8 flag (bit 11 = 0x0800)
      0, 0,                   // Compression: 0 (STORE)
      0, 0, 0x21, 0x54,       // Mod time/date
      ...u32(crc),
      ...u32(body.length),
      ...u32(body.length),
      ...u16(nameBytes.length),
      0, 0,                   // Extra length
    ]);
    locals.push(lh, nameBytes, body);

    const ch = new Uint8Array([
      0x50, 0x4b, 0x01, 0x02, // Central file header signature
      20, 0, 20, 0,           // Versions
      0, 8,                   // UTF-8 flag
      0, 0,                   // Compression: STORE
      0, 0, 0x21, 0x54,       // Mod time/date
      ...u32(crc),
      ...u32(body.length),
      ...u32(body.length),
      ...u16(nameBytes.length),
      0, 0, 0, 0, 0, 0,       // Extra, comment, disk
      0, 0, 0, 0, 0, 0,       // Attrs
      ...u32(offset),
    ]);
    centrals.push(ch, nameBytes);
    offset += lh.length + nameBytes.length + body.length;
  }

  let centralSize = 0;
  for (const c of centrals) centralSize += c.length;

  const eocd = new Uint8Array([
    0x50, 0x4b, 0x05, 0x06,
    0, 0, 0, 0,
    ...u16(files.length),
    ...u16(files.length),
    ...u32(centralSize),
    ...u32(offset),
    0, 0,
  ]);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let ptr = 0;
  for (const part of [...locals, ...centrals, eocd]) {
    out.set(part, ptr);
    ptr += part.length;
  }
  return out;
}

function xmlEsc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function normHex(h, fallback = "EA580C") {
  const clean = String(h || "").replace(/^#/, "").trim().toUpperCase();
  return /^[0-9A-F]{6}$/.test(clean) ? clean : fallback;
}

function shapeXml({ id, name, x, y, w, h, fill, line, radius = 0, paragraphs = [] }) {
  const emu = (inches) => Math.round(inches * 914400);
  const prst = radius > 0 ? "roundRect" : "rect";
  const avLst = radius > 0 ? `<a:avLst><a:gd name="adj" fmla="val ${Math.round(radius * 100000)}"/></a:avLst>` : "<a:avLst/>";
  const lnXml = line
    ? `<a:ln w="12700"><a:solidFill><a:srgbClr val="${normHex(line)}"/></a:solidFill></a:ln>`
    : `<a:ln><a:noFill/></a:ln>`;
  const paras = paragraphs.length
    ? paragraphs
        .map(
          ({ text = "", size = 12, color = "0F172A", bold = false, align = "l", spaceAfter = 4 }) => `<a:p>
          <a:pPr algn="${align}" spcAft="${spaceAfter * 100}"/>
          <a:r>
            <a:rPr lang="zh-CN" sz="${size * 100}" b="${bold ? 1 : 0}" dirty="0">
              <a:solidFill><a:srgbClr val="${normHex(color)}"/></a:solidFill>
              <a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/>
            </a:rPr>
            <a:t>${xmlEsc(text)}</a:t>
          </a:r>
        </a:p>`
        )
        .join("")
    : `<a:p><a:endParaRPr lang="zh-CN"/></a:p>`;

  return `<p:sp>
    <p:nvSpPr><p:cNvPr id="${id}" name="${xmlEsc(name)}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>
    <p:spPr>
      <a:xfrm><a:off x="${emu(x)}" y="${emu(y)}"/><a:ext cx="${emu(w)}" cy="${emu(h)}"/></a:xfrm>
      <a:prstGeom prst="${prst}">${avLst}</a:prstGeom>
      <a:solidFill><a:srgbClr val="${normHex(fill)}"/></a:solidFill>
      ${lnXml}
    </p:spPr>
    <p:txBody><a:bodyPr wrap="square" anchor="ctr" lIns="91440" rIns="91440" tIns="45720" bIns="45720"/><a:lstStyle/>${paras}</p:txBody>
  </p:sp>`;
}

export function buildColorBoardPptx(query = "", theme = {}, samples = []) {
  const bg = normHex(theme.background, "FEF7ED");
  const titleC = normHex(theme.title, "1C1917");
  const accent = normHex(theme.accent, "EA580C");
  const muted = normHex(theme.muted, "78716C");
  const swatches = Array.isArray(theme.swatches) ? theme.swatches : [];

  const mapped = [
    ["强调色", accent],
    ["标题色", titleC],
    ["辅助色", muted],
    ["背景", bg],
    ["点缀", normHex(swatches[1], accent)],
  ];

  let nextId = 2;
  const s1Shapes = [
    shapeXml({ id: nextId++, name: "bg", x: 0, y: 0, w: 13.333, h: 7.5, fill: bg }),
    shapeXml({ id: nextId++, name: "bar", x: 0, y: 0, w: 13.333, h: 0.12, fill: accent }),
    shapeXml({
      id: nextId++, name: "head", x: 0.6, y: 0.4, w: 8.4, h: 1.0, fill: bg,
      paragraphs: [{ text: `幻灯雷达 · 配色卡 / ${query || "默认方案"}`, size: 26, color: titleC, bold: true }],
    }),
    shapeXml({
      id: nextId++, name: "sub", x: 0.6, y: 1.25, w: 8.4, h: 0.45, fill: bg,
      paragraphs: [{ text: "由 SlideRadar 边缘实时萃取配色并导出", size: 12, color: muted }],
    }),
  ];

  mapped.forEach(([label, col], idx) => {
    const x = 0.6 + idx * 1.7;
    s1Shapes.push(
      shapeXml({ id: nextId++, name: `sw${idx}`, x, y: 2.0, w: 1.5, h: 2.3, fill: col, radius: 0.08 }),
      shapeXml({
        id: nextId++, name: `cap${idx}`, x, y: 4.45, w: 1.5, h: 0.85, fill: bg,
        paragraphs: [
          { text: label, size: 12, color: titleC, bold: true, align: "ctr", spaceAfter: 2 },
          { text: `#${col}`, size: 11, color: muted, bold: true, align: "ctr" },
        ],
      })
    );
  });

  const panelLines = [
    { text: "课堂用法", size: 15, color: titleC, bold: true, spaceAfter: 6 },
    { text: "浅底 + 深标题 + 单一强调色，勿叠加多套渐变。", size: 11, color: muted, spaceAfter: 8 },
    { text: "参考来源", size: 15, color: titleC, bold: true, spaceAfter: 6 },
    ...(samples || []).slice(0, 6).map((s) => ({ text: `· ${(s.title || "").slice(0, 20)}`, size: 11, color: titleC, spaceAfter: 4 })),
  ];
  s1Shapes.push(
    shapeXml({
      id: nextId++, name: "panel", x: 9.25, y: 0.45, w: 3.5, h: 6.5, fill: "FFFFFF", line: "E5E7EB", radius: 0.06,
      paragraphs: panelLines,
    })
  );

  let id2 = 2;
  const s2Shapes = [
    shapeXml({ id: id2++, name: "bg2", x: 0, y: 0, w: 13.333, h: 7.5, fill: bg }),
    shapeXml({ id: id2++, name: "rail", x: 0, y: 0, w: 0.18, h: 7.5, fill: accent }),
    shapeXml({
      id: id2++, name: "s2title", x: 0.8, y: 1.6, w: 11.5, h: 1.2, fill: bg,
      paragraphs: [{ text: query || "演示标题放这里", size: 36, color: titleC, bold: true }],
    }),
    shapeXml({
      id: id2++, name: "s2body", x: 0.8, y: 3.0, w: 11.5, h: 1.5, fill: bg,
      paragraphs: [{ text: "建议一页只陈述一个核心结论，关键数据使用强调色突出，其余正文保持清晰克制。", size: 18, color: theme.body || titleC }],
    }),
    shapeXml({
      id: id2++, name: "s2chip", x: 0.8, y: 5.1, w: 2.5, h: 0.55, fill: accent, radius: 0.1,
      paragraphs: [{ text: "关键指标 87%", size: 14, color: theme.text_on_accent || "FFFFFF", bold: true, align: "ctr" }],
    }),
  ];

  const slideXml = (shapes) =>
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>${shapes.join("")}</p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;

  const slideRel = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-package.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-package.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-package.theme+xml"/>
  <Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
  <Override PartName="/ppt/slides/slide2.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`;

  const presentationXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" saveSubsetFonts="1">
  <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
  <p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId3"/></p:sldIdLst>
  <p:sldSz cx="12191695" cy="6858000"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`;

  const presRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
</Relationships>`;

  const masterXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`;

  const masterRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`;

  const layoutXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`;

  const layoutRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`;

  const themeXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="SlideRadar">
  <a:themeElements>
    <a:clrScheme name="SlideRadar">
      <a:dk1><a:srgbClr val="1C1917"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="44403C"/></a:dk2><a:lt2><a:srgbClr val="F5F5F4"/></a:lt2>
      <a:accent1><a:srgbClr val="${accent}"/></a:accent1><a:accent2><a:srgbClr val="F59E0B"/></a:accent2>
      <a:accent3><a:srgbClr val="2563EB"/></a:accent3><a:accent4><a:srgbClr val="16A34A"/></a:accent4>
      <a:accent5><a:srgbClr val="7C3AED"/></a:accent5><a:accent6><a:srgbClr val="DC2626"/></a:accent6>
      <a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="SlideRadar"><a:majorFont><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface=""/></a:minorFont></a:fontScheme>
    <a:fmtScheme name="SlideRadar"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme>
  </a:themeElements>
</a:theme>`;

  return buildZip([
    { name: "[Content_Types].xml", data: contentTypes },
    { name: "_rels/.rels", data: rootRels },
    { name: "ppt/presentation.xml", data: presentationXml },
    { name: "ppt/_rels/presentation.xml.rels", data: presRels },
    { name: "ppt/theme/theme1.xml", data: themeXml },
    { name: "ppt/slideMasters/slideMaster1.xml", data: masterXml },
    { name: "ppt/slideMasters/_rels/slideMaster1.xml.rels", data: masterRels },
    { name: "ppt/slideLayouts/slideLayout1.xml", data: layoutXml },
    { name: "ppt/slideLayouts/_rels/slideLayout1.xml.rels", data: layoutRels },
    { name: "ppt/slides/slide1.xml", data: slideXml(s1Shapes) },
    { name: "ppt/slides/_rels/slide1.xml.rels", data: slideRel },
    { name: "ppt/slides/slide2.xml", data: slideXml(s2Shapes) },
    { name: "ppt/slides/_rels/slide2.xml.rels", data: slideRel },
  ]);
}
