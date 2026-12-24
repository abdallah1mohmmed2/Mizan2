import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";

import { ACCOUNTS, DEFAULT_RATES, DEFAULT_WAREHOUSES, type JEntry } from "../src/lib/demo-data";
import { buildConsolidatedReport } from "../src/lib/consolidation";
import { buildVatRateBreakdown, encodeTlvQrBase64 } from "../src/lib/tax-utils";
import { readXlsxToCsv } from "../src/lib/xlsx-reader";
import { validateItemCsv } from "../src/lib/batch3-erp";
import { buildCurrencyMigration } from "../src/lib/currency-migration";
import type { LocalSnapshot } from "../src/lib/local-store";

function makeMinimalZip(files: { name: string; content: string; deflate?: boolean }[]): Uint8Array {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const f of files) {
    const nameBuf = Buffer.from(f.name, "utf8");
    const rawBuf = Buffer.from(f.content, "utf8");
    const method = f.deflate ? 8 : 0;
    const compBuf = f.deflate ? zlib.deflateRawSync(rawBuf) : rawBuf;

    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(compBuf.length, 18);
    lh.writeUInt32LE(rawBuf.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(compBuf.length, 20);
    ch.writeUInt32LE(rawBuf.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);

    localParts.push(lh, nameBuf, compBuf);
    centralParts.push(ch, nameBuf);
    offset += lh.length + nameBuf.length + compBuf.length;
  }

  const cdBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return new Uint8Array(Buffer.concat([...localParts, cdBuf, eocd]));
}

test("buildConsolidatedReport aggregates isolated companies with mixed currencies into USD", () => {
  const snapYer: LocalSnapshot = {
    schemaVersion: 9,
    company: { name: "شركة اليمن", activity: "تجارة", phone: "", address: "", baseCurrency: "YER", fiscalYearStart: "2026-01-01", branch: "رئيسي", user: "أ", role: "م" },
    accounts: ACCOUNTS,
    entries: [
      { id: "Y1", no: "SL-1", date: "2026-02-01", desc: "بيع", type: "sales", cur: "YER", rate: 1, status: "posted", auto: true, user: "أ",
        lines: [{ acc: "1101", dr: 160000, cr: 0 }, { acc: "4101", dr: 0, cr: 160000 }] },
    ],
    rates: DEFAULT_RATES,
    displayCur: "YER",
    updatedAt: "2026-02-01",
  };
  const snapSar: LocalSnapshot = {
    schemaVersion: 9,
    company: { name: "شركة الرياض", activity: "تجارة", phone: "", address: "", baseCurrency: "SAR", fiscalYearStart: "2026-01-01", branch: "رئيسي", user: "أ", role: "م" },
    accounts: ACCOUNTS,
    entries: [
      { id: "S1", no: "SL-1", date: "2026-02-01", desc: "بيع", type: "sales", cur: "SAR", rate: 1, status: "posted", auto: true, user: "أ",
        lines: [{ acc: "1101", dr: 431.25, cr: 0 }, { acc: "4101", dr: 0, cr: 375 }, { acc: "2103", dr: 0, cr: 56.25 }] },
    ],
    rates: { YER: 0.00235, SAR: 1, USD: 3.75 },
    displayCur: "SAR",
    updatedAt: "2026-02-01",
  };

  const report = buildConsolidatedReport(
    [
      { companyId: "primary", fallbackName: "يمن", fallbackCurrency: "YER", snapshot: snapYer },
      { companyId: "co-2", fallbackName: "رياض", fallbackCurrency: "SAR", snapshot: snapSar },
    ],
    "USD",
    { YER: 1 / 1600, SAR: 1 / 3.75, USD: 1 },
    { from: "2026-01-01", to: "2026-12-31" },
  );

  // 160000 YER -> 100 USD, 375 SAR -> 100 USD, VAT 56.25 SAR -> 15 USD
  assert.equal(report.rows.length, 2);
  assert.equal(report.totals.netSales, 200);
  assert.equal(report.totals.vatPayable, 15);
  assert.equal(report.totals.cashBalance, 215);
});

test("buildVatRateBreakdown groups multiple VAT rates and encodeTlvQrBase64 encodes valid ZATCA TLV tags", () => {
  const entries: JEntry[] = [
    { id: "E1", no: "SL-1", date: "2026-03-01", desc: "بيع POS", type: "sales", cur: "SAR", rate: 1, status: "posted", auto: true, user: "ك",
      lines: [{ acc: "1101", dr: 115, cr: 0 }, { acc: "4101", dr: 0, cr: 100 }, { acc: "2103", dr: 0, cr: 15, memo: "ضريبة القيمة المضافة (15%)" }] },
    { id: "E2", no: "SL-2", date: "2026-03-02", desc: "بيع مخفض", type: "sales", cur: "SAR", rate: 1, status: "posted", auto: true, user: "ك",
      lines: [{ acc: "1101", dr: 105, cr: 0 }, { acc: "4101", dr: 0, cr: 100 }, { acc: "2103", dr: 0, cr: 5, memo: "ضريبة مخفضة (5%)" }] },
  ];
  const buckets = buildVatRateBreakdown(entries, ACCOUNTS, { from: "2026-03-01", to: "2026-03-31" }, 15);
  assert.equal(buckets.length, 2);
  assert.equal(buckets[0].ratePct, 15);
  assert.equal(buckets[0].outputVat, 15);
  assert.equal(buckets[1].ratePct, 5);
  assert.equal(buckets[1].outputVat, 5);

  const b64 = encodeTlvQrBase64({
    sellerName: "شركة الميزان",
    taxNumber: "300000000000003",
    timestamp: "2026-03-01T12:00:00Z",
    totalWithVat: 115,
    vatAmount: 15,
  });
  const decoded = Buffer.from(b64, "base64");
  assert.equal(decoded[0], 1); // Tag 1
  const len1 = decoded[1];
  assert.equal(decoded.subarray(2, 2 + len1).toString("utf8"), "شركة الميزان");
});

test("readXlsxToCsv parses deflated Excel .xlsx binary with shared strings and validates items", async () => {
  const sharedStrings = `<?xml version="1.0" encoding="UTF-8"?>
  <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
    <si><t>code</t></si><si><t>name</t></si><si><t>unit</t></si>
    <si><t>cost</t></si><si><t>price</t></si><si><t>reorder</t></si><si><t>barcode</t></si>
    <si><t>XLS-1</t></si><si><t>سكر أبيض 5 كجم</t></si><si><t>كيس</t></si>
  </sst>`;
  const sheet1 = `<?xml version="1.0" encoding="UTF-8"?>
  <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
    <row r="1">
      <c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c>
      <c r="D1" t="s"><v>3</v></c><c r="E1" t="s"><v>4</v></c><c r="F1" t="s"><v>5</v></c><c r="G1" t="s"><v>6</v></c>
    </row>
    <row r="2">
      <c r="A2" t="s"><v>7</v></c><c r="B2" t="s"><v>8</v></c><c r="C2" t="s"><v>9</v></c>
      <c r="D2"><v>2500</v></c><c r="E2"><v>3200</v></c><c r="F2"><v>10</v></c>
      <c r="G2" t="inlineStr"><is><t>6289990001112</t></is></c>
    </row>
  </sheetData></worksheet>`;

  const xlsxBytes = makeMinimalZip([
    { name: "xl/sharedStrings.xml", content: sharedStrings, deflate: true },
    { name: "xl/worksheets/sheet1.xml", content: sheet1, deflate: true },
  ]);

  const parsed = await readXlsxToCsv(xlsxBytes);
  assert.equal(parsed.rows.length, 2);
  const validated = validateItemCsv(parsed.csv, []);
  assert.equal(validated.errors.length, 0);
  assert.equal(validated.validRows.length, 1);
  assert.equal(validated.validRows[0].code, "XLS-1");
  assert.equal(validated.validRows[0].name, "سكر أبيض 5 كجم");
  assert.equal(validated.validRows[0].cost, 2500);
});

test("buildCurrencyMigration scales posShifts, boms, and productionOrders monetary amounts", () => {
  const res = buildCurrencyMigration({
    company: { name: "شركة", activity: "تجارة", phone: "", address: "", baseCurrency: "YER", fiscalYearStart: "2026-01-01", branch: "رئيسي", user: "م", role: "م" },
    ledgerBaseCurrency: "YER",
    rates: { YER: 1, SAR: 400, USD: 1600 },
    entries: [],
    items: [],
    parties: [],
    posShifts: [{
      id: "SH-1", openedAt: "2026-05-01T08:00:00Z", openedBy: "م", warehouseId: DEFAULT_WAREHOUSES[0].id, cashAccount: "1101",
      openingCash: 40000, cashSales: 80000, creditSales: 20000, taxCollected: 12000, salesCount: 3, entryIds: [],
      status: "closed", countedCash: 118000, expectedCash: 120000, variance: -2000,
    }],
    boms: [{ id: "BOM-1", code: "B1", name: "منتج", finishedItemCode: "F1", outputQty: 1, overheadCost: 8000, components: [], active: true }],
    productionOrders: [{
      id: "PO-1", no: "PRD-0001", date: "2026-05-01", bomId: "BOM-1", bomName: "منتج", finishedItemCode: "F1",
      outputQty: 1, warehouseId: DEFAULT_WAREHOUSES[0].id, batches: 1, rawCost: 32000, overheadCost: 8000, totalCost: 40000,
      issueEntryId: "E1", receiptEntryId: "E2",
    }],
    target: "SAR",
    approvedBy: "مدير",
    auditId: "AUD-B5",
    at: "2026-05-02T00:00:00Z",
  });

  assert.equal(res.posShifts?.[0].openingCash, 100);
  assert.equal(res.posShifts?.[0].cashSales, 200);
  assert.equal(res.posShifts?.[0].variance, -5);
  assert.equal(res.boms?.[0].overheadCost, 20);
  assert.equal(res.productionOrders?.[0].rawCost, 80);
  assert.equal(res.productionOrders?.[0].totalCost, 100);
});
