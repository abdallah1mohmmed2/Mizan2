import test from "node:test";
import assert from "node:assert/strict";
import { ACCOUNTS, DEFAULT_WAREHOUSES, type BillOfMaterial, type Item, type PosShift } from "../src/lib/demo-data";
import { entryTotals, registerAccounts } from "../src/lib/accounting";
import {
  buildPosCheckoutPlan,
  buildProductionPlan,
  buildShiftCloseSummary,
  parseCsvText,
  validateAccountCsv,
  validateItemCsv,
  validatePartyCsv,
} from "../src/lib/batch3-erp";
import { buildBackupEnvelope, validateBackupJson } from "../src/lib/backup";

registerAccounts(ACCOUNTS);

test("POS: checkout calculates discount, VAT to 2103, COGS, and rejects overselling", () => {
  const items: Item[] = [
    { code: "A1", barcode: "111", name: "سكر", unit: "كيس", cost: 100, price: 200, stock: 5, reorder: 1, sold: 0, prevSold: 0, active: true },
  ];

  const bad = buildPosCheckoutPlan({
    cart: [{ itemCode: "A1", quantity: 6, unitPrice: 200 }],
    items, entries: [], warehouses: DEFAULT_WAREHOUSES, warehouseId: "WH-MAIN",
    discount: 0, taxRate: 15, paymentMode: "cash", settlementAccount: "1101",
  });
  assert.equal(bad.ok, false);

  const ok = buildPosCheckoutPlan({
    cart: [{ itemCode: "A1", quantity: 2, unitPrice: 200 }],
    items, entries: [], warehouses: DEFAULT_WAREHOUSES, warehouseId: "WH-MAIN",
    discount: 50, taxRate: 10, paymentMode: "cash", settlementAccount: "1101",
  });
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  assert.equal(ok.plan.subtotal, 400);
  assert.equal(ok.plan.taxable, 350);
  assert.equal(ok.plan.taxAmount, 35);
  assert.equal(ok.plan.total, 385);
  assert.equal(ok.plan.costTotal, 200);
  assert.equal(entryTotals(ok.plan.entryLines).diff, 0);
  assert.ok(ok.plan.entryLines.some((l) => l.acc === "2103" && l.cr === 35));
  assert.ok(ok.plan.entryLines.some((l) => l.acc === "1101" && l.dr === 385));

  const shift: PosShift = {
    id: "SH-1", openedAt: "2026-05-18T08:00:00Z", openedBy: "u",
    warehouseId: "WH-MAIN", cashAccount: "1101", openingCash: 100,
    cashSales: 385, creditSales: 0, taxCollected: 35, salesCount: 1, entryIds: ["E1"], status: "open",
  };
  const closeShort = buildShiftCloseSummary(shift, 470);
  assert.equal(closeShort.expected, 485);
  assert.equal(closeShort.variance, -15);
  assert.equal(entryTotals(closeShort.adjustmentLines).diff, 0);
  assert.ok(closeShort.adjustmentLines.some((l) => l.acc === "5210" && l.dr === 15));
});

test("Manufacturing BOM: verifies raw stock and generates balanced issue + receipt entries", () => {
  const items: Item[] = [
    { code: "RAW1", barcode: "", name: "دقيق", unit: "كجم", cost: 10, price: 0, stock: 10, reorder: 0, sold: 0, prevSold: 0, active: true },
    { code: "FG1", barcode: "", name: "خبز", unit: "كرتون", cost: 0, price: 100, stock: 0, reorder: 0, sold: 0, prevSold: 0, active: true },
  ];
  const bom: BillOfMaterial = {
    id: "B1", code: "BOM-1", name: "إنتاج خبز", finishedItemCode: "FG1",
    outputQty: 2, overheadCost: 20, components: [{ itemCode: "RAW1", quantity: 4 }], active: true,
  };

  const tooMany = buildProductionPlan({ bom, batches: 3, items, entries: [], warehouses: DEFAULT_WAREHOUSES, warehouseId: "WH-MAIN" });
  assert.equal(tooMany.ok, false);

  const ok = buildProductionPlan({ bom, batches: 2, items, entries: [], warehouses: DEFAULT_WAREHOUSES, warehouseId: "WH-MAIN" });
  assert.equal(ok.ok, true);
  if (!ok.ok) return;
  assert.equal(ok.plan.rawCost, 80); // 2 batches * 4 * 10
  assert.equal(ok.plan.overheadCost, 40);
  assert.equal(ok.plan.totalFinishedCost, 120);
  assert.equal(ok.plan.unitFinishedCost, 30); // 120 / 4
  assert.equal(entryTotals(ok.plan.issueEntryLines).diff, 0);
  assert.equal(entryTotals(ok.plan.receiptEntryLines).diff, 0);
});

test("CSV Import: handles BOM/quotes and validates accounts, parties, and items", () => {
  const parsed = parseCsvText('\uFEFFcode,name\n"5211","صيانة, ومرافق"\n');
  assert.equal(parsed.length, 2);
  assert.equal(parsed[1][1], "صيانة, ومرافق");

  const accRes = validateAccountCsv("code,name,type,parent,currency\n5211,صيانة,expense,52,\n5201,مكرر,expense,52,\nbad,خطأ,expense,52,", ACCOUNTS);
  assert.equal(accRes.validRows.length, 1);
  assert.equal(accRes.errors.length, 2);

  const partyRes = validatePartyCsv("name,kind,city,phone,limit,currency\nشركة النور,عميل,صنعاء,777,5000,SAR\nبدون مدينة,supplier,,733,0,", []);
  assert.equal(partyRes.validRows.length, 1);
  assert.equal(partyRes.errors.length, 1);

  const itemRes = validateItemCsv("code,name,unit,cost,price,reorder,barcode\nI1,أرز,كيس,100,150,5,999\nI2,مكرر باركود,كيس,10,20,1,999", []);
  assert.equal(itemRes.validRows.length, 1);
  assert.equal(itemRes.errors.length, 1);
});

test("Backup v8 validates POS shifts, BOMs, production orders, and local users", async () => {
  const env = await buildBackupEnvelope({
    schemaVersion: 8,
    company: { name: "شركة", activity: "تجارة", phone: "", address: "", baseCurrency: "YER", fiscalYearStart: "2026-01-01", defaultTaxRate: 5, branch: "رئيسي", user: "مدير", role: "مدير" },
    accounts: ACCOUNTS,
    parties: [],
    items: [],
    warehouses: DEFAULT_WAREHOUSES,
    posShifts: [{ id: "SH-1", openedAt: "2026-05-18T00:00:00Z", openedBy: "u", warehouseId: "WH-MAIN", cashAccount: "1101", openingCash: 0, cashSales: 0, creditSales: 0, taxCollected: 0, salesCount: 0, entryIds: [], status: "open" }],
    boms: [{ id: "B1", code: "BOM-1", name: "وصفة", finishedItemCode: "FG", outputQty: 1, overheadCost: 0, components: [], active: true }],
    productionOrders: [],
    localUsers: [{ id: "U1", username: "admin", displayName: "المدير", role: "admin", active: true, createdAt: "2026-05-18T00:00:00Z" }],
    entries: [],
    rates: { YER: 1, SAR: 425, USD: 1600 },
    displayCur: "YER",
  });
  const res = await validateBackupJson(JSON.stringify(env));
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.summary.posShifts, 1);
  assert.equal(res.summary.boms, 1);
  assert.equal(res.summary.localUsers, 1);
});

test("POS: credit sale supports paidAmount = 0, partial payment with cashAllocations, full payment, and rejects overpayment", () => {
  const items: Item[] = [
    { code: "A1", barcode: "111", name: "سكر", unit: "كيس", cost: 100, price: 250, stock: 10, reorder: 1, sold: 0, prevSold: 0, active: true },
  ];

  // 1) Full credit (paidAmount omitted / 0)
  const fullCredit = buildPosCheckoutPlan({
    cart: [{ itemCode: "A1", quantity: 4, unitPrice: 250 }],
    items, entries: [], warehouses: DEFAULT_WAREHOUSES, warehouseId: "WH-MAIN",
    discount: 0, taxRate: 0, paymentMode: "credit", partyId: "C1",
  });
  assert.equal(fullCredit.ok, true);
  if (!fullCredit.ok) return;
  assert.equal(fullCredit.plan.paidAmount, 0);
  assert.equal(fullCredit.plan.dueAmount, 1000);
  assert.equal(entryTotals(fullCredit.plan.entryLines).diff, 0);
  assert.ok(fullCredit.plan.entryLines.some((l) => l.acc === "1121" && l.dr === 1000 && l.party === "C1"));

  // 2) Partial payment (400 paid into category fund 1103, 600 remaining AR)
  const partial = buildPosCheckoutPlan({
    cart: [{ itemCode: "A1", quantity: 4, unitPrice: 250 }],
    items, entries: [], warehouses: DEFAULT_WAREHOUSES, warehouseId: "WH-MAIN",
    discount: 0, taxRate: 0, paymentMode: "credit", partyId: "C1",
    paidAmount: 400,
    cashAllocations: [{ acc: "1103", dr: 400, memo: "تحصيل نقدي – صندوق عام" }],
  });
  assert.equal(partial.ok, true);
  if (!partial.ok) return;
  assert.equal(partial.plan.paidAmount, 400);
  assert.equal(partial.plan.dueAmount, 600);
  assert.equal(entryTotals(partial.plan.entryLines).diff, 0);
  assert.ok(partial.plan.entryLines.some((l) => l.acc === "1103" && l.dr === 400));
  assert.ok(partial.plan.entryLines.some((l) => l.acc === "1121" && l.dr === 600 && l.party === "C1"));

  // 3) Full upfront payment on credit invoice (1000 paid, 0 remaining)
  const fullyPaid = buildPosCheckoutPlan({
    cart: [{ itemCode: "A1", quantity: 4, unitPrice: 250 }],
    items, entries: [], warehouses: DEFAULT_WAREHOUSES, warehouseId: "WH-MAIN",
    discount: 0, taxRate: 0, paymentMode: "credit", partyId: "C1",
    paidAmount: 1000, settlementAccount: "1101",
  });
  assert.equal(fullyPaid.ok, true);
  if (!fullyPaid.ok) return;
  assert.equal(fullyPaid.plan.paidAmount, 1000);
  assert.equal(fullyPaid.plan.dueAmount, 0);
  assert.equal(entryTotals(fullyPaid.plan.entryLines).diff, 0);
  assert.ok(fullyPaid.plan.entryLines.some((l) => l.acc === "1101" && l.dr === 1000));
  assert.ok(!fullyPaid.plan.entryLines.some((l) => l.acc === "1121"));

  // 4) Overpayment rejected
  const overpaid = buildPosCheckoutPlan({
    cart: [{ itemCode: "A1", quantity: 4, unitPrice: 250 }],
    items, entries: [], warehouses: DEFAULT_WAREHOUSES, warehouseId: "WH-MAIN",
    discount: 0, taxRate: 0, paymentMode: "credit", partyId: "C1",
    paidAmount: 1200, settlementAccount: "1101",
  });
  assert.equal(overpaid.ok, false);
});

