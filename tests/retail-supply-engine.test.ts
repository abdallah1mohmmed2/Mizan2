import assert from "node:assert/strict";
import test from "node:test";
import { buildEntry, partyBalances, validateEntry } from "../src/lib/accounting";
import { buildPosCheckoutPlan } from "../src/lib/batch3-erp";
import type { Item, JEntry, Party, Warehouse } from "../src/lib/demo-data";
import { buildTotalBalanceMap, buildWarehouseBalanceMap, itemWarehouseBalance } from "../src/lib/inventory";
import { parseScaleBarcode } from "../src/lib/retail-food-ops";
import {
  allocateFefoBatches,
  applyLoyaltyAfterSale,
  applyStocktakeToBatches,
  buildCustomerSummaryReport,
  buildItemMovementReport,
  buildItemProfitabilityReport,
  buildPurchaseReturnEntry,
  buildSalesReturnEntry,
  buildSpoilageWriteOffEntry,
  buildStocktakeVarianceEntries,
  buildSupplierPurchasePlan,
  buildSupplierSummaryReport,
  classifyBatchAlerts,
  computeFefoCost,
  computeLoyaltyRedemption,
  computeRemainingReturnableQty,
  deductBatchesFefo,
  deductSpecificBatch,
  evaluateCartPromotions,
  listOriginalSaleBatches,
  restoreBatchQty,
  validatePurchaseReturnBatch,
  type ItemBatch,
  type PromoRule,
} from "../src/lib/retail-supply-engine";

const WH: Warehouse[] = [{ id: "WH-1", name: "المستودع الرئيسي", branch: "رئيسي", active: true }];
const SUPPLIER: Party = { id: "S01", name: "شركة الوفاء للاستيراد", kind: "supplier", city: "الحديدة", phone: "733 200 301", active: true };
const CUSTOMER: Party = { id: "C01", name: "مؤسسة الرحمة التجارية", kind: "customer", city: "صنعاء", phone: "777 100 201", limit: 15_000_000, active: true };

const ITEMS: Item[] = [
  { code: "ITM1", barcode: "6281000000011", name: "حليب طويل الأجل 1 لتر", unit: "علبة", cost: 400, price: 500, stock: 0, reorder: 10, sold: 0, prevSold: 0, active: true },
  { code: "ITM2", barcode: "6281000000028", name: "عصير برتقال 250 مل", unit: "حبة", cost: 100, price: 150, stock: 50, reorder: 10, sold: 0, prevSold: 0, active: true },
];

function postEntry(entries: JEntry[], inp: Parameters<typeof buildEntry>[1], label: string): JEntry {
  const errs = validateEntry(inp, "post");
  assert.deepEqual(errs, [], `Entry validation failed for ${label}: ${errs.join("; ")}`);
  const built = buildEntry(entries, inp, "post", "tester");
  assert.equal(built.ok, true, `buildEntry failed for ${label}`);
  if (!built.ok) throw new Error(built.errors.join("; "));
  const dr = built.entry.lines.reduce((s, l) => s + l.dr, 0);
  const cr = built.entry.lines.reduce((s, l) => s + l.cr, 0);
  assert.equal(Math.round(dr * 100), Math.round(cr * 100), `Entry ${label} is unbalanced: dr=${dr} cr=${cr}`);
  entries.push(built.entry);
  return built.entry;
}

function glNet(entries: JEntry[], acc: string, side: "dr" | "cr"): number {
  let sum = 0;
  for (const e of entries) {
    if (e.status !== "posted" || e.reversedBy || e.reverses) continue;
    for (const l of e.lines) {
      if (l.acc === acc) sum += side === "dr" ? l.dr - l.cr : l.cr - l.dr;
    }
  }
  return Math.round(sum * 100) / 100;
}

test("1. Supplier purchase cycle with alt-unit conversion creates balanced entry, batches, stock & AP 2101", () => {
  const entries: JEntry[] = [];
  const plan = buildSupplierPurchasePlan({
    date: "2027-01-05",
    supplierId: SUPPLIER.id,
    supplierName: SUPPLIER.name,
    warehouseId: "WH-1",
    baseCurrency: "YER",
    taxRate: 5,
    paidAmount: 10000,
    opKey: "PUR-TEST-1",
    lines: [{ itemCode: "ITM1", itemName: ITEMS[0].name, unit: "كرتون", unitFactor: 12, quantity: 5, unitCost: 4800, batchNo: "LOT-JAN", expiryDate: "2027-03-01" }],
  });
  assert.equal(plan.ok, true);
  assert.equal(plan.subtotal, 24000);
  assert.equal(plan.taxAmount, 1200);
  assert.equal(plan.total, 25200);
  assert.equal(plan.dueAmount, 15200);
  assert.equal(plan.batchesToAdd[0].qtyRemaining, 60);
  assert.equal(plan.batchesToAdd[0].unitCost, 400);

  postEntry(entries, plan.entryInput!, "JE-0001");
  assert.equal(itemWarehouseBalance(entries, ITEMS, WH, "ITM1", "WH-1"), 60);
  assert.equal(glNet(entries, "1131", "dr"), 24000);
  assert.equal(glNet(entries, "2103", "dr"), 1200);
  assert.equal(glNet(entries, "1101", "cr"), 10000);
  assert.equal(glNet(entries, "2101", "cr"), 15200);

  const supRep = buildSupplierSummaryReport(entries, [SUPPLIER]);
  assert.equal(supRep.totalPayable, 15200);
  assert.equal(supRep.rows[0].netPayable, partyBalances(entries, "supplier").get(SUPPLIER.id));
});

test("2. Multi-batch FEFO allocation deducts earliest non-expired lot first and blocks expired-only stock", () => {
  const batches: ItemBatch[] = [
    { id: "B-EXP", itemCode: "ITM1", warehouseId: "WH-1", batchNo: "OLD-EXP", expiryDate: "2026-12-20", receivedDate: "2026-10-01", qtyReceived: 5, qtyRemaining: 5, unitCost: 400 },
    { id: "B-LATE", itemCode: "ITM1", warehouseId: "WH-1", batchNo: "LATE", expiryDate: "2027-06-01", receivedDate: "2027-01-02", qtyReceived: 20, qtyRemaining: 20, unitCost: 400 },
    { id: "B-SOON", itemCode: "ITM1", warehouseId: "WH-1", batchNo: "SOON", expiryDate: "2027-01-20", receivedDate: "2027-01-01", qtyReceived: 8, qtyRemaining: 8, unitCost: 400 },
  ];
  const today = "2027-01-10";
  const alerts = classifyBatchAlerts(batches, today);
  assert.equal(alerts.expired.length, 1);
  assert.equal(alerts.soon.length, 1);
  assert.equal(alerts.ok.length, 1);

  const fefo = allocateFefoBatches(batches, "ITM1", "WH-1", 10, today);
  assert.equal(fefo.ok, true);
  assert.deepEqual(fefo.allocations.map((a) => ({ id: a.batchId, qty: a.qty })), [{ id: "B-SOON", qty: 8 }, { id: "B-LATE", qty: 2 }]);

  const afterDed = deductBatchesFefo(batches, fefo.allocations);
  assert.equal(afterDed.find((b) => b.id === "B-EXP")?.qtyRemaining, 5);
  assert.equal(afterDed.find((b) => b.id === "B-SOON")?.qtyRemaining, 0);
  assert.equal(afterDed.find((b) => b.id === "B-LATE")?.qtyRemaining, 18);

  const blocked = allocateFefoBatches([batches[0]], "ITM1", "WH-1", 2, today);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.blockedByExpiry, true);
  const overridden = allocateFefoBatches([batches[0]], "ITM1", "WH-1", 2, today, { allowExpired: true });
  assert.equal(overridden.ok, true);
});

test("3. Live POS promotions (percent & buy_x_get_y) and loyalty redeem/earn integrate with balanced checkout", () => {
  const promos: PromoRule[] = [
    { id: "P1", name: "خصم 10%", active: true, promoType: "percent", scope: "all", percent: 10 },
    { id: "P2", name: "اشتري 2 واحصل على 1", active: true, promoType: "buy_x_get_y", scope: "item", targetCode: "ITM2", buyX: 2, getY: 1 },
  ];
  const evalRes = evaluateCartPromotions([{ itemCode: "ITM2", quantity: 3, unitPrice: 150 }], promos, "2027-01-10");
  assert.equal(evalRes.totalDiscount, 150);

  const lylStart = {
    [CUSTOMER.id]: { partyId: CUSTOMER.id, partyName: CUSTOMER.name, pointsEarned: 50, pointsRedeemed: 0, pointsBalance: 50, history: [] },
  };
  const red = computeLoyaltyRedemption(lylStart[CUSTOMER.id], 20, 300, { enabled: true, spendPerPoint: 100, pointValue: 1, minRedeemPoints: 10 });
  assert.equal(red.discountAmount, 20);

  const entries: JEntry[] = [];
  const planRes = buildPosCheckoutPlan({
    cart: [{ itemCode: "ITM2", quantity: 3, unitPrice: 150 }],
    items: ITEMS,
    entries,
    warehouses: WH,
    warehouseId: "WH-1",
    discount: evalRes.totalDiscount + red.discountAmount,
    taxRate: 0,
    paymentMode: "cash",
    settlementAccount: "1101",
  });
  assert.equal(planRes.ok, true);
  if (!planRes.ok) return;
  assert.equal(planRes.plan.total, 280);

  postEntry(entries, {
    date: "2027-01-10",
    type: "sales",
    cur: "YER",
    rate: 1,
    auto: true,
    desc: "بيع POS مع عرض وولاء",
    lines: planRes.plan.entryLines,
    document: {
      kind: "sale", partyId: CUSTOMER.id, partyName: CUSTOMER.name,
      paidAmount: planRes.plan.paidAmount, dueAmount: planRes.plan.dueAmount, settlementAccount: "1101",
      warehouseId: "WH-1", subtotal: planRes.plan.subtotal, discountTotal: planRes.plan.discount, taxRate: 0, taxAmount: 0,
      lines: planRes.plan.documentLines,
    },
  }, "JE-POS-1");

  const afterLyl = applyLoyaltyAfterSale(lylStart, {
    partyId: CUSTOMER.id, partyName: CUSTOMER.name, date: "2027-01-10",
    netSaleAmount: 280, redeemedPoints: 20, redeemedDiscount: 20, entryNo: "JE-POS-1",
  });
  assert.equal(afterLyl.earnedPoints, 2);
  assert.equal(afterLyl.nextAccounts[CUSTOMER.id].pointsBalance, 32);

  const prof = buildItemProfitabilityReport(entries, ITEMS);
  assert.equal(prof.totalNetRevenue, glNet(entries, "4101", "cr"));
  assert.equal(prof.totalCogs, glNet(entries, "5101", "dr"));
});

test("4. Stocktake shortage/surplus, spoilage write-off, sales return & purchase return stay balanced", () => {
  const entries: JEntry[] = [];
  let batches: ItemBatch[] = [
    { id: "B1", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "L1", expiryDate: "2027-05-01", receivedDate: "2027-01-01", qtyReceived: 50, qtyRemaining: 50, unitCost: 100 },
  ];

  const stk = buildStocktakeVarianceEntries({
    date: "2027-01-11", warehouseId: "WH-1", baseCurrency: "YER", opKeyPrefix: "STK-1",
    lines: [
      { itemCode: "ITM2", itemName: ITEMS[1].name, unit: "حبة", systemQty: 50, countedQty: 47, unitCost: 100 },
      { itemCode: "ITM1", itemName: ITEMS[0].name, unit: "علبة", systemQty: 0, countedQty: 4, unitCost: 400 },
    ],
  });
  postEntry(entries, stk.shortageEntry!, "JE-STK-S");
  postEntry(entries, stk.surplusEntry!, "JE-STK-P");
  assert.equal(glNet(entries, "5210", "dr"), 300);
  assert.equal(glNet(entries, "4202", "cr"), 1600);
  assert.equal(itemWarehouseBalance(entries, ITEMS, WH, "ITM2", "WH-1"), 47);

  const spl = buildSpoilageWriteOffEntry({
    date: "2027-01-12", warehouseId: "WH-1", itemCode: "ITM2", itemName: ITEMS[1].name,
    unit: "حبة", quantity: 2, unitCost: 100, reason: "تلف", batchNo: "L1", baseCurrency: "YER",
  });
  postEntry(entries, spl!, "JE-SPL-1");
  batches = deductSpecificBatch(batches, "B1", 2);
  assert.equal(itemWarehouseBalance(entries, ITEMS, WH, "ITM2", "WH-1"), 45);
  assert.equal(glNet(entries, "5210", "dr"), 500);

  const sret = buildSalesReturnEntry({
    date: "2027-01-13", warehouseId: "WH-1", partyId: CUSTOMER.id, partyName: CUSTOMER.name,
    itemCode: "ITM2", itemName: ITEMS[1].name, unit: "حبة", quantity: 3, unitPrice: 150, unitCost: 100,
    taxRate: 0, refundMode: "credit", baseCurrency: "YER",
  });
  postEntry(entries, sret!, "JE-SR-1");
  batches = restoreBatchQty(batches, { batchId: "B1", itemCode: "ITM2", warehouseId: "WH-1", qty: 3, unitCost: 100, date: "2027-01-13" });
  assert.equal(itemWarehouseBalance(entries, ITEMS, WH, "ITM2", "WH-1"), 48);
  assert.equal(glNet(entries, "4102", "dr"), 450);

  const pret = buildPurchaseReturnEntry({
    date: "2027-01-14", warehouseId: "WH-1", supplierId: SUPPLIER.id, supplierName: SUPPLIER.name,
    itemCode: "ITM2", itemName: ITEMS[1].name, unit: "حبة", quantity: 5, unitCost: 100,
    taxRate: 0, refundMode: "credit", baseCurrency: "YER",
  });
  postEntry(entries, pret!, "JE-PR-1");
  batches = deductSpecificBatch(batches, "B1", 5);
  assert.equal(batches[0].qtyRemaining, 46);
  assert.equal(itemWarehouseBalance(entries, ITEMS, WH, "ITM2", "WH-1"), 43);
  assert.equal(glNet(entries, "2101", "dr"), 500);

  const mov = buildItemMovementReport(entries, ITEMS, WH, "ITM2", "WH-1");
  assert.equal(mov[mov.length - 1].runningBalance, 43);
});

test("5. Scale barcode parser supports prefixes 20, 21, 22, 27, 28, 29", () => {
  assert.equal(parseScaleBarcode("2000123015007")?.value, 1.5);
  assert.equal(parseScaleBarcode("2100045030001")?.value, 3000);
  assert.equal(parseScaleBarcode("2700012007504")?.value, 0.75);
  assert.equal(parseScaleBarcode("2800099022502")?.value, 2.25);
  assert.equal(parseScaleBarcode("2900050045005")?.value, 4500);
});

test("6. Legacy entries without opKey/batches/loyalty keep 100% identical balances & reconcile with reports", () => {
  const legacySale: JEntry = {
    id: "LEGACY-1", no: "JE-LEG-001", date: "2026-11-15", desc: "فاتورة بيع قديمة",
    type: "sales", cur: "YER", rate: 1, status: "posted", auto: true, user: "admin",
    lines: [
      { acc: "1121", dr: 1500, cr: 0, party: CUSTOMER.id, memo: "ذمة عميل قديمة" },
      { acc: "4101", dr: 0, cr: 1500, memo: "مبيعات قديمة" },
      { acc: "5101", dr: 1000, cr: 0, memo: "تكلفة قديمة" },
      { acc: "1131", dr: 0, cr: 1000, memo: "مخزون قديم" },
    ],
    document: {
      kind: "sale", partyId: CUSTOMER.id, partyName: CUSTOMER.name, paidAmount: 0, dueAmount: 1500,
      warehouseId: "WH-1", subtotal: 1500, discountTotal: 0, taxRate: 0, taxAmount: 0,
      lines: [{ itemCode: "ITM2", itemName: ITEMS[1].name, unit: "حبة", quantity: 10, unitPrice: 150, lineTotal: 1500, costTotal: 1000 }],
    },
  };

  assert.equal(buildTotalBalanceMap([legacySale], ITEMS, WH).get("ITM2"), 40);
  assert.equal(partyBalances([legacySale], "customer").get(CUSTOMER.id), 1500);
  assert.equal(allocateFefoBatches([], "ITM2", "WH-1", 5, "2027-01-10").untrackedRemainder, 5);
  assert.equal(buildItemProfitabilityReport([legacySale], ITEMS).totalGrossProfit, 500);
  assert.equal(buildCustomerSummaryReport([legacySale], [CUSTOMER], {}).totalReceivable, 1500);
  assert.equal(buildItemMovementReport([legacySale], ITEMS, WH, "ITM2").slice(-1)[0].runningBalance, 40);
});

test("7. Buy-X-Get-Y extra_bonus promo deducts paid + free qty from warehouse stock, FEFO batches, and COGS", () => {
  const promos: PromoRule[] = [
    { id: "P-BONUS", name: "اشتري 2 واحصل على 1 بونص", active: true, promoType: "buy_x_get_y", bonusMode: "extra_bonus", scope: "item", targetCode: "ITM2", buyX: 2, getY: 1 },
  ];
  const evalRes = evaluateCartPromotions([{ itemCode: "ITM2", quantity: 4, unitPrice: 150 }], promos, "2027-01-10");
  assert.equal(evalRes.totalDiscount, 0);
  assert.equal(evalRes.totalBonusFreeQty, 2);
  assert.deepEqual(evalRes.freeQtyByLine, [2]);

  const batches: ItemBatch[] = [
    { id: "B-1", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "LOT-A", expiryDate: "2027-02-01", receivedDate: "2027-01-01", qtyReceived: 3, qtyRemaining: 3, unitCost: 90 },
    { id: "B-2", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "LOT-B", expiryDate: "2027-06-01", receivedDate: "2027-01-02", qtyReceived: 10, qtyRemaining: 10, unitCost: 110 },
  ];
  const totalDeliveredQty = 4 + evalRes.freeQtyByLine[0];
  const fefo = allocateFefoBatches(batches, "ITM2", "WH-1", totalDeliveredQty, "2027-01-10");
  assert.equal(fefo.allocatedQty, 6);
  const exactCost = computeFefoCost(fefo, ITEMS[1].cost);
  assert.equal(exactCost, 3 * 90 + 3 * 110); // 600

  // Insufficient stock: only 5 on hand while paid(4) + bonus(2) = 6
  const lowItems: Item[] = [ITEMS[0], { ...ITEMS[1], stock: 5 }];
  const blockedPlan = buildPosCheckoutPlan({
    cart: [{ itemCode: "ITM2", quantity: 4, bonusFreeQty: 2, unitPrice: 150, exactCostTotal: exactCost }],
    items: lowItems,
    entries: [],
    warehouses: WH,
    warehouseId: "WH-1",
    discount: 0,
    taxRate: 0,
    paymentMode: "cash",
  });
  assert.equal(blockedPlan.ok, false);

  const entries: JEntry[] = [];
  const planRes = buildPosCheckoutPlan({
    cart: [{
      itemCode: "ITM2",
      quantity: 4,
      bonusFreeQty: 2,
      unitPrice: 150,
      exactCostTotal: exactCost,
      batchAllocations: fefo.allocations.map(({ batchId, batchNo, qty, unitCost }) => ({ batchId, batchNo, qty, unitCost })),
    }],
    items: ITEMS,
    entries,
    warehouses: WH,
    warehouseId: "WH-1",
    discount: 0,
    taxRate: 0,
    paymentMode: "cash",
  });
  assert.equal(planRes.ok, true);
  if (!planRes.ok) return;
  assert.equal(planRes.plan.documentLines[0].quantity, 6);
  assert.equal(planRes.plan.documentLines[0].costTotal, 600);
  assert.equal(planRes.plan.total, 600); // customer pays for 4 × 150 only

  postEntry(entries, {
    date: "2027-01-10", type: "sales", cur: "YER", rate: 1, auto: true, desc: "بيع مع بونص مجاني",
    lines: planRes.plan.entryLines,
    document: {
      kind: "sale", partyId: "", partyName: "عميل نقدي", paidAmount: 600, dueAmount: 0, warehouseId: "WH-1",
      subtotal: 600, discountTotal: 0, taxRate: 0, taxAmount: 0, lines: planRes.plan.documentLines,
    },
  }, "JE-BONUS-1");

  const nextBatches = deductBatchesFefo(batches, fefo.allocations);
  assert.equal(nextBatches.find((b) => b.id === "B-1")?.qtyRemaining, 0);
  assert.equal(nextBatches.find((b) => b.id === "B-2")?.qtyRemaining, 7);
  assert.equal(itemWarehouseBalance(entries, ITEMS, WH, "ITM2", "WH-1"), 44); // 50 - 6
  assert.equal(glNet(entries, "5101", "dr"), 600);
  assert.equal(glNet(entries, "1131", "cr"), 600);
});

test("8. Actual FEFO batch cost drives COGS (5101/1131) and reconciles exactly with item profitability report", () => {
  const catalogItems: Item[] = [
    { code: "MILK", name: "حليب طازج", unit: "علبة", cost: 100, price: 200, stock: 10, reorder: 2, sold: 0, prevSold: 0, active: true },
  ];
  const batches: ItemBatch[] = [
    { id: "BA", itemCode: "MILK", warehouseId: "WH-1", batchNo: "LOT-A", expiryDate: "2027-01-15", receivedDate: "2027-01-01", qtyReceived: 4, qtyRemaining: 4, unitCost: 80 },
    { id: "BB", itemCode: "MILK", warehouseId: "WH-1", batchNo: "LOT-B", expiryDate: "2027-03-15", receivedDate: "2027-01-02", qtyReceived: 6, qtyRemaining: 6, unitCost: 120 },
  ];
  const fefo = allocateFefoBatches(batches, "MILK", "WH-1", 6, "2027-01-10");
  const exactCost = computeFefoCost(fefo, 100);
  assert.equal(exactCost, 4 * 80 + 2 * 120); // 560, NOT catalog 600

  const entries: JEntry[] = [];
  const planRes = buildPosCheckoutPlan({
    cart: [{
      itemCode: "MILK",
      quantity: 6,
      unitPrice: 200,
      exactCostTotal: exactCost,
      batchAllocations: fefo.allocations.map(({ batchId, batchNo, qty, unitCost }) => ({ batchId, batchNo, qty, unitCost })),
    }],
    items: catalogItems,
    entries,
    warehouses: WH,
    warehouseId: "WH-1",
    discount: 0,
    taxRate: 0,
    paymentMode: "cash",
  });
  assert.equal(planRes.ok, true);
  if (!planRes.ok) return;

  postEntry(entries, {
    date: "2027-01-10", type: "sales", cur: "YER", rate: 1, auto: true, desc: "بيع بتكلفة FEFO الفعلية",
    lines: planRes.plan.entryLines,
    document: {
      kind: "sale", partyId: "", partyName: "عميل نقدي", paidAmount: 1200, dueAmount: 0, warehouseId: "WH-1",
      subtotal: 1200, discountTotal: 0, taxRate: 0, taxAmount: 0, lines: planRes.plan.documentLines,
    },
  }, "JE-FEFO-COST");

  assert.equal(glNet(entries, "5101", "dr"), 560);
  assert.equal(glNet(entries, "1131", "cr"), 560);
  const prof = buildItemProfitabilityReport(entries, catalogItems);
  assert.equal(prof.totalCogs, 560);
  assert.equal(prof.totalGrossProfit, 640);
  assert.equal(prof.totalCogs, glNet(entries, "5101", "dr"));
});

test("9. Sales return links to original sale invoice + batch, restores exact batch/cost, and blocks over-return", () => {
  const entries: JEntry[] = [];
  let batches: ItemBatch[] = [
    { id: "B-EARLY", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "EARLY", expiryDate: "2027-02-01", receivedDate: "2027-01-01", qtyReceived: 5, qtyRemaining: 0, unitCost: 85 },
    { id: "B-LATE", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "LATE", expiryDate: "2027-09-01", receivedDate: "2027-01-02", qtyReceived: 10, qtyRemaining: 10, unitCost: 120 },
  ];
  const sale = postEntry(entries, {
    date: "2027-01-10", type: "sales", cur: "YER", rate: 1, auto: true, desc: "بيع أصلي",
    lines: [
      { acc: "1121", dr: 750, cr: 0, party: CUSTOMER.id, memo: "مبيعات آجلة" },
      { acc: "4101", dr: 0, cr: 750, memo: "مبيعات" },
      { acc: "5101", dr: 425, cr: 0, memo: "تكلفة" },
      { acc: "1131", dr: 0, cr: 425, memo: "مخزون" },
    ],
    document: {
      kind: "sale", partyId: CUSTOMER.id, partyName: CUSTOMER.name, paidAmount: 0, dueAmount: 750, warehouseId: "WH-1",
      subtotal: 750, discountTotal: 0, taxRate: 0, taxAmount: 0,
      lines: [{
        itemCode: "ITM2", itemName: ITEMS[1].name, unit: "حبة", quantity: 5, unitPrice: 150, lineTotal: 750, costTotal: 425,
        batchAllocations: [{ batchId: "B-EARLY", batchNo: "EARLY", qty: 5, unitCost: 85 }],
      }],
    },
  }, "JE-ORIG-SALE");

  const origBatches = listOriginalSaleBatches(sale, "ITM2");
  assert.equal(origBatches.length, 1);
  assert.equal(origBatches[0].batchId, "B-EARLY");
  assert.equal(computeRemainingReturnableQty(entries, sale.id, "ITM2"), 5);

  const partial = buildSalesReturnEntry({
    date: "2027-01-11", warehouseId: "WH-1", partyId: CUSTOMER.id, partyName: CUSTOMER.name,
    itemCode: "ITM2", itemName: ITEMS[1].name, unit: "حبة", quantity: 2, unitPrice: 150, unitCost: 85,
    refundMode: "credit", baseCurrency: "YER",
    originalEntryId: sale.id, originalEntryNo: sale.no, batchId: "B-EARLY", batchNo: "EARLY",
    remainingReturnableQty: computeRemainingReturnableQty(entries, sale.id, "ITM2"),
  });
  assert.ok(partial);
  postEntry(entries, partial!, "JE-SRET-1");
  batches = restoreBatchQty(batches, { batchId: "B-EARLY", itemCode: "ITM2", warehouseId: "WH-1", qty: 2, unitCost: 85, date: "2027-01-11", batchNo: "EARLY" });
  assert.equal(batches.find((b) => b.id === "B-EARLY")?.qtyRemaining, 2);
  assert.equal(batches.find((b) => b.id === "B-LATE")?.qtyRemaining, 10);
  assert.equal(glNet(entries, "5101", "dr"), 255); // 425 - 170
  assert.equal(computeRemainingReturnableQty(entries, sale.id, "ITM2"), 3);

  const overReturn = buildSalesReturnEntry({
    date: "2027-01-12", warehouseId: "WH-1", partyId: CUSTOMER.id, partyName: CUSTOMER.name,
    itemCode: "ITM2", itemName: ITEMS[1].name, unit: "حبة", quantity: 4, unitPrice: 150, unitCost: 85,
    refundMode: "credit", baseCurrency: "YER",
    originalEntryId: sale.id, originalEntryNo: sale.no, batchId: "B-EARLY", batchNo: "EARLY",
    remainingReturnableQty: computeRemainingReturnableQty(entries, sale.id, "ITM2"),
  });
  assert.equal(overReturn, null);
});

test("10. Purchase return requires explicit batch selection and checks remaining qty before deducting only chosen batch", () => {
  const batches: ItemBatch[] = [
    { id: "B1", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "LOT-1", expiryDate: "2027-02-01", receivedDate: "2027-01-01", qtyReceived: 5, qtyRemaining: 5, unitCost: 90 },
    { id: "B2", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "LOT-2", expiryDate: "2027-08-01", receivedDate: "2027-01-02", qtyReceived: 8, qtyRemaining: 8, unitCost: 110 },
  ];

  const missingBatch = validatePurchaseReturnBatch(batches, { itemCode: "ITM2", warehouseId: "WH-1", qty: 2 });
  assert.equal(missingBatch.ok, false);

  const overQty = validatePurchaseReturnBatch(batches, { itemCode: "ITM2", warehouseId: "WH-1", batchId: "B1", qty: 6 });
  assert.equal(overQty.ok, false);

  const validPick = validatePurchaseReturnBatch(batches, { itemCode: "ITM2", warehouseId: "WH-1", batchId: "B2", qty: 3 });
  assert.equal(validPick.ok, true);
  if (!validPick.ok || !validPick.batch) return;
  const after = deductSpecificBatch(batches, validPick.batch.id, 3);
  assert.equal(after.find((b) => b.id === "B1")?.qtyRemaining, 5); // untouched
  assert.equal(after.find((b) => b.id === "B2")?.qtyRemaining, 5); // deducted only from chosen batch
});

test("11. Combined atomic stocktake posts ONE balanced entry for shortage + surplus and syncs expired/active batches", () => {
  const entries: JEntry[] = [];
  const batches: ItemBatch[] = [
    { id: "B-EXP", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "OLD", expiryDate: "2026-12-01", receivedDate: "2026-10-01", qtyReceived: 2, qtyRemaining: 2, unitCost: 100 },
    { id: "B-OK", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "NEW", expiryDate: "2027-08-01", receivedDate: "2027-01-01", qtyReceived: 48, qtyRemaining: 48, unitCost: 100 },
  ];
  const stk = buildStocktakeVarianceEntries({
    date: "2027-01-15", warehouseId: "WH-1", baseCurrency: "YER", opKeyPrefix: "STK-ATOM",
    lines: [
      { itemCode: "ITM2", itemName: ITEMS[1].name, unit: "حبة", systemQty: 50, countedQty: 45, unitCost: 100 },
      { itemCode: "ITM1", itemName: ITEMS[0].name, unit: "علبة", systemQty: 0, countedQty: 3, unitCost: 400 },
    ],
  });
  assert.ok(stk.combinedEntry);
  assert.equal(stk.combinedEntry!.lines.length, 4);
  postEntry(entries, stk.combinedEntry!, "JE-STK-ATOM");
  assert.equal(entries.length, 1); // single atomic entry!
  assert.equal(glNet(entries, "5210", "dr"), 500);
  assert.equal(glNet(entries, "4202", "cr"), 1200);
  assert.equal(glNet(entries, "1131", "dr"), 700); // 1200 - 500

  const whMap = buildWarehouseBalanceMap(entries, ITEMS, WH, "WH-1");
  assert.equal(whMap.get("ITM2"), 45);
  assert.equal(whMap.get("ITM1"), 3);

  const movItm2 = buildItemMovementReport(entries, ITEMS, WH, "ITM2", "WH-1");
  assert.equal(movItm2.slice(-1)[0].runningBalance, 45);
  assert.equal(movItm2.slice(-1)[0].label, "عجز جرد");

  const movItm1 = buildItemMovementReport(entries, ITEMS, WH, "ITM1", "WH-1");
  assert.equal(movItm1.slice(-1)[0].runningBalance, 3);
  assert.equal(movItm1.slice(-1)[0].label, "فائض جرد");

  const nextBatches = applyStocktakeToBatches(batches, {
    warehouseId: "WH-1", date: "2027-01-15",
    shortageLines: stk.shortageLines, surplusLines: stk.surplusLines, items: ITEMS,
  });
  // Shortage of 5 reduces active lot first (48 -> 43); if more than active, expired lot is reduced too (allowExpired: true)
  const totalItm2Rem = nextBatches.filter((b) => b.itemCode === "ITM2").reduce((s, b) => s + b.qtyRemaining, 0);
  assert.equal(totalItm2Rem, 45);
  const totalItm1Rem = nextBatches.filter((b) => b.itemCode === "ITM1").reduce((s, b) => s + b.qtyRemaining, 0);
  assert.equal(totalItm1Rem, 3);

  // Explicit expired-only shortage check
  const expOnlyAfter = applyStocktakeToBatches([batches[0]], {
    warehouseId: "WH-1", date: "2027-01-15",
    shortageLines: [{ itemCode: "ITM2", diffQty: 2 }], surplusLines: [], items: ITEMS,
  });
  assert.equal(expOnlyAfter[0].qtyRemaining, 0);
});
