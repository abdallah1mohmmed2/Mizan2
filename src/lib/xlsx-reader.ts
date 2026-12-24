/**
 * قارئ ملفات Excel (.xlsx) الثنائية محلياً بدون أي مكتبات خارجية.
 * يدعم ضغط Store (0) و Deflate (8) عبر DecompressionStream القياسية في المتصفحات الحديثة وNode.
 * يُحوّل الورقة الأولى إلى نص CSV آمن متوافق مع دوال التحقق الحالية.
 */

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  localHeaderOffset: number;
}

function readU16(view: DataView, offset: number): number {
  return view.getUint16(offset, true);
}

function readU32(view: DataView, offset: number): number {
  return view.getUint32(offset, true);
}

function parseCentralDirectory(bytes: Uint8Array): Map<string, ZipEntry> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // البحث عن سجل End of Central Directory (0x06054b50) من النهاية
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (readU32(view, i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error("الملف ليس أرشيف Excel (.xlsx) صالحاً.");

  const cdOffset = readU32(view, eocdOffset + 16);
  const totalEntries = readU16(view, eocdOffset + 10);
  const decoder = new TextDecoder("utf-8");
  const entries = new Map<string, ZipEntry>();
  let pos = cdOffset;

  for (let i = 0; i < totalEntries; i++) {
    if (readU32(view, pos) !== 0x02014b50) break;
    const method = readU16(view, pos + 10);
    const compressedSize = readU32(view, pos + 20);
    const nameLen = readU16(view, pos + 28);
    const extraLen = readU16(view, pos + 30);
    const commentLen = readU16(view, pos + 32);
    const localHeaderOffset = readU32(view, pos + 42);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    entries.set(name, { name, method, compressedSize, localHeaderOffset });
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function extractZipEntryText(bytes: Uint8Array, entry: ZipEntry): Promise<string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const lh = entry.localHeaderOffset;
  if (readU32(view, lh) !== 0x04034b50) throw new Error(`تعذر قراءة الملف الداخلي ${entry.name}.`);
  const nameLen = readU16(view, lh + 26);
  const extraLen = readU16(view, lh + 28);
  const dataStart = lh + 30 + nameLen + extraLen;
  const compressed = bytes.subarray(dataStart, dataStart + entry.compressedSize);

  let rawBytes: Uint8Array;
  if (entry.method === 0) {
    rawBytes = compressed;
  } else if (entry.method === 8) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("المتصفح الحالي لا يدعم فك ضغط ملفات .xlsx مباشرة؛ صدّر الملف بصيغة CSV (UTF-8).");
    }
    const stream = new Blob([compressed.slice().buffer]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    rawBytes = new Uint8Array(await new Response(stream).arrayBuffer());
  } else {
    throw new Error(`طريقة ضغط غير مدعومة داخل ملف Excel (${entry.method}).`);
  }
  return new TextDecoder("utf-8").decode(rawBytes);
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, "&");
}

function parseSharedStrings(xml: string): string[] {
  const out: string[] = [];
  const siMatches = xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g);
  for (const m of siMatches) {
    const inner = m[1];
    let text = "";
    for (const t of inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)) {
      text += decodeXmlEntities(t[1]);
    }
    out.push(text);
  }
  return out;
}

function colRefToIndex(ref: string): number {
  const letters = ref.match(/^[A-Za-z]+/)?.[0].toUpperCase() ?? "";
  let idx = 0;
  for (let i = 0; i < letters.length; i++) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

function parseSheetRows(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  for (const rm of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const cm of rm[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cm[1];
      const body = cm[2];
      const refMatch = attrs.match(/\br="([^"]+)"/);
      const typeMatch = attrs.match(/\bt="([^"]+)"/);
      const colIdx = refMatch ? colRefToIndex(refMatch[1]) : cells.length;
      const cellType = typeMatch?.[1] ?? "";
      let value = "";
      if (cellType === "inlineStr") {
        const tm = body.match(/<t\b[^>]*>([\s\S]*?)<\/t>/);
        value = tm ? decodeXmlEntities(tm[1]) : "";
      } else {
        const vm = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
        const raw = vm ? decodeXmlEntities(vm[1]) : "";
        if (cellType === "s") {
          value = shared[Number(raw)] ?? "";
        } else {
          value = raw;
        }
      }
      while (cells.length < colIdx) cells.push("");
      cells[colIdx] = value;
    }
    if (cells.some((c) => c.trim() !== "")) rows.push(cells);
  }
  return rows;
}

function escapeCsvCell(v: string): string {
  if (/[",\r\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
  return v;
}

/** تحويل محتوى ملف Excel (.xlsx) الثنائي إلى صفوف ونص CSV جاهز للتحقق والاستيراد */
export async function readXlsxToCsv(buffer: ArrayBuffer | Uint8Array): Promise<{ rows: string[][]; csv: string }> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const entries = parseCentralDirectory(bytes);

  const sharedEntry = entries.get("xl/sharedStrings.xml");
  const shared = sharedEntry ? parseSharedStrings(await extractZipEntryText(bytes, sharedEntry)) : [];

  const sheetEntry =
    entries.get("xl/worksheets/sheet1.xml") ??
    Array.from(entries.values()).find((e) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(e.name));
  if (!sheetEntry) throw new Error("لم يُعثر على ورقة عمل داخل ملف Excel.");

  const sheetXml = await extractZipEntryText(bytes, sheetEntry);
  const rows = parseSheetRows(sheetXml, shared);
  const csv = rows.map((r) => r.map(escapeCsvCell).join(",")).join("\n");
  return { rows, csv };
}
