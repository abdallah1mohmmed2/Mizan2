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
  applyRetailPendingDelta,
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
  checkOpKeyLedger,
  classifyBatchAlerts,
  commitPosRetailCycleWithOpKey,
  commitRetailPendingOpWithOpKey,
  computeFefoCost,
  computeLoyaltyRedemption,
  computeRemainingReturnableQty,
  computeRemainingReturnableQtyForBatch,
  createEmptyRetailCycleState,
  deductBatchesFefo,
  deductBatchesFefoChecked,
  deductSpecificBatch,
  deductSpecificBatchChecked,
  detectOverReturnedSales,
  evaluateCartPromotions,
  listOriginalSaleBatches,
  loadRetailCycleStateSafe,
  MAX_APPLIED_OP_KEYS,
  mergeRetailCycleStates,
  readRetailCycleSyncBase,
  restoreBatchQty,
  restoreRetailCycleChecked,
  saveRetailCycleStateChecked,
  saveRetailCycleSyncBase,
  validateMergeEntriesNoOverReturns,
  validatePurchaseReturnBatch,
  validateStocktakeBatchAlignment,
  type ItemBatch,
  type PosPendingRetailPayload,
  type PromoRule,
  type RetailCycleState,
  type RetailPendingPayload,
  type RetailStorageLike,
} from "../src/lib/retail-supply-engine";
import { executeTwoPhaseOp, loadPendingOps, makeOpKey, reconcilePendingOp, upsertPendingOp } from "../src/lib/op-tx";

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

test("5. Scale barcode parser supports prefixes 20, 21, 22, 27, 28, 29 and enforces EAN-13 check digit", () => {
  assert.equal(parseScaleBarcode("2000123015002")?.value, 1.5);
  assert.equal(parseScaleBarcode("2100045030005")?.value, 3000);
  assert.equal(parseScaleBarcode("2700012007506")?.value, 0.75);
  assert.equal(parseScaleBarcode("2800099022505")?.value, 2.25);
  assert.equal(parseScaleBarcode("2900050045007")?.value, 4500);
  assert.equal(parseScaleBarcode("2000123015007"), null);
  assert.equal(parseScaleBarcode("2100045030001"), null);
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
    settlementAccount: "1101",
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
    settlementAccount: "1101",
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

function createMemStore(): RetailStorageLike & { failSet: boolean; data: Map<string, string> } {
  const data = new Map<string, string>();
  const store = {
    failSet: false,
    data,
    getItem: (k: string) => (data.has(k) ? data.get(k)! : null),
    setItem: (k: string, v: string) => {
      if (store.failSet) throw new Error("QuotaExceededError");
      data.set(k, v);
    },
    removeItem: (k: string) => { data.delete(k); },
    get length() { return data.size; },
    key: (i: number) => Array.from(data.keys())[i] ?? null,
  };
  return store;
}

test("12. POS sale recovery via opKey reconciles batch & loyalty updates exactly once without double-deduction", () => {
  const store = createMemStore();
  const scope = "test-pos-tx";
  const seed: RetailCycleState = {
    ...createEmptyRetailCycleState(),
    batches: [
      { id: "B-1", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "L1", expiryDate: "2027-06-01", receivedDate: "2027-01-01", qtyReceived: 20, qtyRemaining: 20, unitCost: 100 },
    ],
  };
  assert.equal(saveRetailCycleStateChecked(scope, seed, { storage: store }).ok, true);

  const opKey = makeOpKey("pos", "sale", "SALE-100");
  const entries: JEntry[] = [];
  const sale = postEntry(entries, {
    date: "2027-01-15", type: "sales", cur: "YER", rate: 1, auto: true, opKey, desc: "بيع نقطة بيع قابل للاستعادة",
    lines: [
      { acc: "1101", dr: 450, cr: 0, memo: "نقدي" },
      { acc: "4101", dr: 0, cr: 450, memo: "مبيعات" },
      { acc: "5101", dr: 300, cr: 0, memo: "تكلفة" },
      { acc: "1131", dr: 0, cr: 300, memo: "مخزون" },
    ],
    document: {
      kind: "sale", partyId: CUSTOMER.id, partyName: CUSTOMER.name, paidAmount: 450, dueAmount: 0, warehouseId: "WH-1",
      subtotal: 450, discountTotal: 0, taxRate: 0, taxAmount: 0,
      lines: [{ itemCode: "ITM2", itemName: ITEMS[1].name, unit: "حبة", quantity: 3, unitPrice: 150, lineTotal: 450, costTotal: 300 }],
    },
  }, "JE-POS-TX");

  const payload: PosPendingRetailPayload = {
    opKey,
    allocations: [{ batchId: "B-1", batchNo: "L1", expiryDate: "2027-06-01", qty: 3, unitCost: 100, expired: false }],
    loyalty: { partyId: CUSTOMER.id, partyName: CUSTOMER.name, date: "2027-01-15", netSaleAmount: 450, redeemedPoints: 0, redeemedDiscount: 0, entryNo: sale.no },
  };
  assert.equal(upsertPendingOp(scope, {
    opKey, module: "pos", kind: "sale", label: "فاتورة نقطة بيع", amount: 450,
    createdAt: "2027-01-15T10:00:00Z", status: "journal_posted", entryId: sale.id, entryNo: sale.no, payload,
  }, store), true);

  // First reconcile succeeds and clears pending op
  const op = loadPendingOps(scope, store)[0] as typeof payload extends never ? never : import("../src/lib/op-tx").PendingOpRecord<PosPendingRetailPayload>;
  const r1 = reconcilePendingOp<PosPendingRetailPayload>({
    scopeId: scope,
    op,
    entries,
    storage: store,
    applyFinal: (_entry, pending) => {
      const c = commitPosRetailCycleWithOpKey(scope, pending.payload!, { storage: store });
      return c.ok;
    },
  });
  assert.equal(r1.ok, true);
  assert.equal(loadPendingOps(scope, store).length, 0);

  // Re-running commit with the SAME opKey is a strict no-op (never double-deducts or double-awards loyalty!)
  const r2 = commitPosRetailCycleWithOpKey(scope, payload, { storage: store });
  assert.equal(r2.ok, true);
  assert.equal(r2.alreadyApplied, true);
  assert.equal(r2.state?.batches[0].qtyRemaining, 17);
  assert.equal(r2.state?.loyaltyAccounts[CUSTOMER.id].pointsBalance, 4);
});

test("13. True 3-way merge using persisted sync baseline sums independent sales on the same batch", () => {
  const store = createMemStore();
  const base: RetailCycleState = {
    ...createEmptyRetailCycleState(),
    batches: [
      { id: "B-SHARED", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "SH-1", expiryDate: "2027-08-01", receivedDate: "2027-01-01", qtyReceived: 100, qtyRemaining: 100, unitCost: 100 },
    ],
    revision: 1,
    updatedAt: "2027-01-10T08:00:00Z",
  };
  assert.equal(saveRetailCycleSyncBase("comp1", "ws1", base, store), true);
  const loadedBase = readRetailCycleSyncBase("comp1", "ws1", store);
  assert.ok(loadedBase);

  // Device A sells 7 -> 93; Device B sells 12 -> 88
  const local: RetailCycleState = { ...base, batches: [{ ...base.batches[0], qtyRemaining: 93 }], revision: 2, updatedAt: "2027-01-10T09:00:00Z" };
  const remote: RetailCycleState = { ...base, batches: [{ ...base.batches[0], qtyRemaining: 88 }], revision: 2, updatedAt: "2027-01-10T09:05:00Z" };

  // With saved baseline: 100 + (-7) + (-12) = 81!
  const merged3 = mergeRetailCycleStates(local, remote, loadedBase);
  assert.equal(merged3.batches[0].qtyRemaining, 81);

  // Without baseline (legacy 2-way fallback): takes min(93, 88) = 88
  const merged2 = mergeRetailCycleStates(local, remote, null);
  assert.equal(merged2.batches[0].qtyRemaining, 88);
});

test("14. restoreRetailCycleChecked halts on storage failure and rolls back cleanly if outer restore fails", () => {
  const store = createMemStore();
  const scope = "test-restore";
  const initial: RetailCycleState = {
    ...createEmptyRetailCycleState(),
    promos: [{ id: "OLD", name: "قديم", active: true, promoType: "percent", scope: "all", percent: 5 }],
  };
  assert.equal(saveRetailCycleStateChecked(scope, initial, { storage: store }).ok, true);

  const incoming: RetailCycleState = {
    ...createEmptyRetailCycleState(),
    promos: [{ id: "NEW", name: "جديد", active: true, promoType: "percent", scope: "all", percent: 15 }],
  };

  // Failure path: storage throws quota error -> must return ok: false and keep OLD untouched
  store.failSet = true;
  const failRes = restoreRetailCycleChecked(scope, incoming, store);
  assert.equal(failRes.ok, false);
  store.failSet = false;
  assert.equal(JSON.parse(store.getItem("mizan-retail-cycle:test-restore")!).promos[0].id, "OLD");

  // Rollback path: save succeeds, outer IndexedDB restore throws -> rollback restores OLD
  const okRes = restoreRetailCycleChecked(scope, incoming, store);
  assert.equal(okRes.ok, true);
  assert.equal(JSON.parse(store.getItem("mizan-retail-cycle:test-restore")!).promos[0].id, "NEW");
  if (okRes.ok) okRes.rollback();
  assert.equal(JSON.parse(store.getItem("mizan-retail-cycle:test-restore")!).promos[0].id, "OLD");
});

test("15. Evicted opKeys advance appliedOpKeyCutoffAt watermark and block delayed or post-restore replay", () => {
  assert.ok(MAX_APPLIED_OP_KEYS >= 1000);
  const store = createMemStore();
  const scope = "test-evict";
  const seed: RetailCycleState = {
    ...createEmptyRetailCycleState(),
    batches: [
      { id: "B-E1", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "E1", expiryDate: "2027-12-01", receivedDate: "2027-01-01", qtyReceived: 100, qtyRemaining: 100, unitCost: 100 },
    ],
  };
  assert.equal(saveRetailCycleStateChecked(scope, seed, { storage: store }).ok, true);

  // Use a small maxAppliedKeys=3 to exercise eviction deterministically.
  const ops = [
    { key: makeOpKey("pos", "sale", "OLD-1"), at: "2027-01-10T08:00:00Z" },
    { key: makeOpKey("pos", "sale", "OLD-2"), at: "2027-01-10T08:05:00Z" },
    { key: makeOpKey("pos", "sale", "OLD-3"), at: "2027-01-10T08:10:00Z" },
    { key: makeOpKey("pos", "sale", "NEW-4"), at: "2027-01-10T08:15:00Z" },
  ];
  for (const o of ops) {
    const r = commitPosRetailCycleWithOpKey(
      scope,
      {
        opKey: o.key,
        opCreatedAt: o.at,
        allocations: [{ batchId: "B-E1", batchNo: "E1", expiryDate: "2027-12-01", qty: 1, unitCost: 100, expired: false }],
      },
      { storage: store, nowIso: o.at, maxAppliedKeys: 3 },
    );
    assert.equal(r.ok, true);
  }

  const afterEvict = loadRetailCycleStateSafe(scope, store).state;
  assert.equal(afterEvict.batches[0].qtyRemaining, 96);
  assert.equal(afterEvict.appliedOpKeys?.length, 3);
  assert.equal(afterEvict.appliedOpKeyCutoffAt, "2027-01-10T08:00:00Z");
  assert.equal(checkOpKeyLedger(afterEvict, ops[0].key, ops[0].at), "evicted_unknown");
  assert.equal(checkOpKeyLedger(afterEvict, ops[0].key, undefined), "evicted_unknown");

  // Replaying evicted OLD-1 (with old timestamp OR missing timestamp) is strictly BLOCKED!
  const replayWithTs = commitPosRetailCycleWithOpKey(
    scope,
    {
      opKey: ops[0].key,
      opCreatedAt: ops[0].at,
      allocations: [{ batchId: "B-E1", batchNo: "E1", expiryDate: "2027-12-01", qty: 1, unitCost: 100, expired: false }],
    },
    { storage: store, maxAppliedKeys: 3 },
  );
  assert.equal(replayWithTs.ok, false);
  assert.equal(replayWithTs.reason, "opkey_evicted");

  const replayNoTs = commitPosRetailCycleWithOpKey(
    scope,
    {
      opKey: ops[0].key,
      allocations: [{ batchId: "B-E1", batchNo: "E1", expiryDate: "2027-12-01", qty: 1, unitCost: 100, expired: false }],
    },
    { storage: store, maxAppliedKeys: 3 },
  );
  assert.equal(replayNoTs.ok, false);
  assert.equal(replayNoTs.reason, "opkey_evicted");
  assert.equal(loadRetailCycleStateSafe(scope, store).state.batches[0].qtyRemaining, 96);

  // Restoring an older backup with no cutoff MUST preserve the newer local cutoff so stale ops still cannot replay.
  const olderBackup: RetailCycleState = {
    ...seed,
    appliedOpKeys: [],
  };
  assert.equal(restoreRetailCycleChecked(scope, olderBackup, store).ok, true);
  const afterRestore = loadRetailCycleStateSafe(scope, store).state;
  assert.equal(afterRestore.appliedOpKeyCutoffAt, "2027-01-10T08:00:00Z");
  assert.equal(checkOpKeyLedger(afterRestore, ops[0].key, ops[0].at), "evicted_unknown");

  // Genuinely newer op (created strictly after cutoff) still commits cleanly.
  const brandNew = commitPosRetailCycleWithOpKey(
    scope,
    {
      opKey: makeOpKey("pos", "sale", "BRAND-NEW"),
      opCreatedAt: "2027-01-10T09:00:00Z",
      allocations: [{ batchId: "B-E1", batchNo: "E1", expiryDate: "2027-12-01", qty: 2, unitCost: 100, expired: false }],
    },
    { storage: store, maxAppliedKeys: 3 },
  );
  assert.equal(brandNew.ok, true);
  assert.equal(brandNew.state?.batches[0].qtyRemaining, 98);
});

test("16. deductBatchesFefo and deductSpecificBatch strictly reject shortages, missing batches, and invalid qty", () => {
  const batches: ItemBatch[] = [
    { id: "B-10", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "LOT-10", expiryDate: "2027-09-01", receivedDate: "2027-01-01", qtyReceived: 10, qtyRemaining: 5, unitCost: 100 },
  ];

  // Over-deduction rejected without silent clamping
  const over = deductBatchesFefoChecked(batches, [
    { batchId: "B-10", batchNo: "LOT-10", expiryDate: "2027-09-01", qty: 6, unitCost: 100, expired: false },
  ]);
  assert.equal(over.ok, false);
  if (!over.ok) {
    assert.equal(over.shortages[0].reason, "insufficient_qty");
    assert.equal(over.shortages[0].requestedQty, 6);
    assert.equal(over.shortages[0].availableQty, 5);
  }
  assert.throws(() => deductBatchesFefo(batches, [
    { batchId: "B-10", batchNo: "LOT-10", expiryDate: "2027-09-01", qty: 6, unitCost: 100, expired: false },
  ]));
  assert.throws(() => deductSpecificBatch(batches, "B-10", 6));
  assert.equal(batches[0].qtyRemaining, 5);

  // Missing batch rejected
  const missing = deductBatchesFefoChecked(batches, [
    { batchId: "B-MISSING", batchNo: "GHOST", expiryDate: "", qty: 1, unitCost: 100, expired: false },
  ]);
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.shortages[0].reason, "missing_batch");

  // Negative / NaN qty rejected
  assert.equal(deductSpecificBatchChecked(batches, "B-10", -1).ok, false);
  assert.equal(deductSpecificBatchChecked(batches, "B-10", Number.NaN).ok, false);

  // commitPosRetailCycleWithOpKey surfaces insufficient_batch_qty instead of clamping to zero
  const store = createMemStore();
  saveRetailCycleStateChecked("test-shortage", { ...createEmptyRetailCycleState(), batches }, { storage: store });
  const commitOver = commitPosRetailCycleWithOpKey(
    "test-shortage",
    {
      opKey: makeOpKey("pos", "sale", "OVER-1"),
      opCreatedAt: "2027-01-15T10:00:00Z",
      allocations: [{ batchId: "B-10", batchNo: "LOT-10", expiryDate: "2027-09-01", qty: 8, unitCost: 100, expired: false }],
    },
    { storage: store },
  );
  assert.equal(commitOver.ok, false);
  assert.equal(commitOver.reason, "insufficient_batch_qty");
  assert.equal(loadRetailCycleStateSafe("test-shortage", store).state.batches[0].qtyRemaining, 5);
});

test("17. Two-device offline/reconnect simulation preserves exact stock, loyalty, opKeys & warns on baseline failure", () => {
  const storeA = createMemStore();
  const storeB = createMemStore();
  const scope = "comp-two-dev";
  const wsId = "ws-two-dev";

  const v1: RetailCycleState = {
    ...createEmptyRetailCycleState(),
    batches: [
      { id: "B-SHARED", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "SH-1", expiryDate: "2027-10-01", receivedDate: "2027-01-01", qtyReceived: 100, qtyRemaining: 100, unitCost: 100 },
    ],
    loyaltyAccounts: {
      [CUSTOMER.id]: {
        partyId: CUSTOMER.id,
        partyName: CUSTOMER.name,
        pointsEarned: 20,
        pointsRedeemed: 0,
        pointsBalance: 20,
        history: [{ id: "LYL-SEED", date: "2027-01-01", type: "earn", points: 20, amountValue: 2000 }],
      },
    },
    revision: 1,
    updatedAt: "2027-01-15T08:00:00Z",
  };
  let cloudState: RetailCycleState = structuredClone(v1);

  // Both devices sync v1 online and save their local baseline.
  assert.equal(saveRetailCycleStateChecked(scope, v1, { storage: storeA, deviceId: "DEV-A", nowIso: "2027-01-15T08:00:00Z" }).ok, true);
  assert.equal(saveRetailCycleSyncBase(scope, wsId, v1, storeA), true);
  assert.equal(saveRetailCycleStateChecked(scope, v1, { storage: storeB, deviceId: "DEV-B", nowIso: "2027-01-15T08:00:00Z" }).ok, true);
  assert.equal(saveRetailCycleSyncBase(scope, wsId, v1, storeB), true);

  // --- BOTH DEVICES GO OFFLINE ---
  // Device A makes 2 offline sales: qty 7 + 3 = 10, earns 10 points (netSale 1000)
  const opA1: PosPendingRetailPayload = {
    opKey: makeOpKey("pos", "sale", "A-1"),
    opCreatedAt: "2027-01-15T09:00:00Z",
    allocations: [{ batchId: "B-SHARED", batchNo: "SH-1", expiryDate: "2027-10-01", qty: 7, unitCost: 100, expired: false }],
    loyalty: { partyId: CUSTOMER.id, partyName: CUSTOMER.name, date: "2027-01-15", netSaleAmount: 700, redeemedPoints: 0, redeemedDiscount: 0, entryNo: "A-001" },
  };
  const opA2: PosPendingRetailPayload = {
    opKey: makeOpKey("pos", "sale", "A-2"),
    opCreatedAt: "2027-01-15T09:05:00Z",
    allocations: [{ batchId: "B-SHARED", batchNo: "SH-1", expiryDate: "2027-10-01", qty: 3, unitCost: 100, expired: false }],
    loyalty: { partyId: CUSTOMER.id, partyName: CUSTOMER.name, date: "2027-01-15", netSaleAmount: 300, redeemedPoints: 0, redeemedDiscount: 0, entryNo: "A-002" },
  };
  assert.equal(commitPosRetailCycleWithOpKey(scope, opA1, { storage: storeA, deviceId: "DEV-A", nowIso: opA1.opCreatedAt }).ok, true);
  assert.equal(commitPosRetailCycleWithOpKey(scope, opA2, { storage: storeA, deviceId: "DEV-A", nowIso: opA2.opCreatedAt }).ok, true);

  // Device B makes 2 offline sales: qty 12 (redeems 10 pts) + qty 5 (crashes before commit, recovered via pending op!)
  const opB1: PosPendingRetailPayload = {
    opKey: makeOpKey("pos", "sale", "B-1"),
    opCreatedAt: "2027-01-15T09:02:00Z",
    allocations: [{ batchId: "B-SHARED", batchNo: "SH-1", expiryDate: "2027-10-01", qty: 12, unitCost: 100, expired: false }],
    loyalty: { partyId: CUSTOMER.id, partyName: CUSTOMER.name, date: "2027-01-15", netSaleAmount: 0, redeemedPoints: 10, redeemedDiscount: 10, entryNo: "B-001" },
  };
  const opB2: PosPendingRetailPayload = {
    opKey: makeOpKey("pos", "sale", "B-2"),
    opCreatedAt: "2027-01-15T09:08:00Z",
    allocations: [{ batchId: "B-SHARED", batchNo: "SH-1", expiryDate: "2027-10-01", qty: 5, unitCost: 100, expired: false }],
  };
  assert.equal(commitPosRetailCycleWithOpKey(scope, opB1, { storage: storeB, deviceId: "DEV-B", nowIso: opB1.opCreatedAt }).ok, true);
  // Simulate crash after posting B-2 intent before committing retailCycle
  const entriesB: JEntry[] = [];
  const b2Entry = postEntry(entriesB, {
    date: "2027-01-15", type: "sales", cur: "YER", rate: 1, auto: true, opKey: opB2.opKey, desc: "بيع منقطع ب",
    lines: [
      { acc: "1101", dr: 750, cr: 0, memo: "نقدي" },
      { acc: "4101", dr: 0, cr: 750, memo: "مبيعات" },
    ],
  }, "JE-B2");
  upsertPendingOp(scope, {
    opKey: opB2.opKey, module: "pos", kind: "sale", label: "B-2", amount: 750,
    createdAt: opB2.opCreatedAt!, status: "journal_posted", entryId: b2Entry.id, entryNo: b2Entry.no, payload: opB2,
  }, storeB);
  const recB2 = reconcilePendingOp<PosPendingRetailPayload>({
    scopeId: scope,
    op: loadPendingOps(scope, storeB)[0] as import("../src/lib/op-tx").PendingOpRecord<PosPendingRetailPayload>,
    entries: entriesB,
    storage: storeB,
    applyFinal: (_e, p) => commitPosRetailCycleWithOpKey(scope, p.payload!, { storage: storeB, deviceId: "DEV-B", nowIso: opB2.opCreatedAt }).ok,
  });
  assert.equal(recB2.ok, true);
  assert.equal(loadRetailCycleStateSafe(scope, storeB).state.batches[0].qtyRemaining, 83); // 100 - 12 - 5

  // --- RECONNECT: Device A pushes v2 ---
  cloudState = loadRetailCycleStateSafe(scope, storeA).state;
  assert.equal(cloudState.batches[0].qtyRemaining, 90);
  assert.equal(saveRetailCycleSyncBase(scope, wsId, cloudState, storeA), true);

  // --- RECONNECT: Device B merges 3-way against saved v1 baseline and pushes v3 ---
  const baseB = readRetailCycleSyncBase(scope, wsId, storeB);
  assert.ok(baseB);
  const mergedV3 = mergeRetailCycleStates(
    loadRetailCycleStateSafe(scope, storeB).state,
    cloudState,
    baseB,
    { deviceId: "DEV-B", nowIso: "2027-01-15T10:00:00Z" },
  );
  // Exact sum of independent offline sales: 100 - (7+3) - (12+5) = 73!
  assert.equal(mergedV3.batches[0].qtyRemaining, 73);
  // Exact loyalty: base 20 + A earned 10 - B redeemed 10 = 20!
  assert.equal(mergedV3.loyaltyAccounts[CUSTOMER.id].pointsBalance, 20);
  // All 4 opKeys preserved!
  for (const k of [opA1.opKey, opA2.opKey, opB1.opKey, opB2.opKey]) {
    assert.ok(mergedV3.appliedOpKeys?.includes(k), `Missing opKey after 3-way merge: ${k}`);
  }
  cloudState = mergedV3;
  assert.equal(saveRetailCycleStateChecked(scope, mergedV3, { storage: storeB, deviceId: "DEV-B" }).ok, true);
  assert.equal(saveRetailCycleSyncBase(scope, wsId, mergedV3, storeB), true);

  // --- Device A pulls v3 & tries re-reconciling its old ops -> ZERO double-deduction ---
  assert.equal(restoreRetailCycleChecked(scope, cloudState, storeA).ok, true);
  assert.equal(saveRetailCycleSyncBase(scope, wsId, cloudState, storeA), true);
  const replayA = commitPosRetailCycleWithOpKey(scope, opA1, { storage: storeA, deviceId: "DEV-A" });
  assert.equal(replayA.ok, true);
  assert.equal(replayA.alreadyApplied, true);
  assert.equal(loadRetailCycleStateSafe(scope, storeA).state.batches[0].qtyRemaining, 73);

  // --- Second offline round: A sells 3, B sells 4 -> next 3-way merge yields EXACT 66 ---
  assert.equal(commitPosRetailCycleWithOpKey(scope, {
    opKey: makeOpKey("pos", "sale", "A-3"),
    opCreatedAt: "2027-01-15T11:00:00Z",
    allocations: [{ batchId: "B-SHARED", batchNo: "SH-1", expiryDate: "2027-10-01", qty: 3, unitCost: 100, expired: false }],
  }, { storage: storeA, deviceId: "DEV-A" }).ok, true);
  assert.equal(commitPosRetailCycleWithOpKey(scope, {
    opKey: makeOpKey("pos", "sale", "B-3"),
    opCreatedAt: "2027-01-15T11:01:00Z",
    allocations: [{ batchId: "B-SHARED", batchNo: "SH-1", expiryDate: "2027-10-01", qty: 4, unitCost: 100, expired: false }],
  }, { storage: storeB, deviceId: "DEV-B" }).ok, true);
  const round2Merged = mergeRetailCycleStates(
    loadRetailCycleStateSafe(scope, storeA).state,
    loadRetailCycleStateSafe(scope, storeB).state,
    readRetailCycleSyncBase(scope, wsId, storeA),
    { deviceId: "DEV-A", nowIso: "2027-01-15T11:10:00Z" },
  );
  assert.equal(round2Merged.batches[0].qtyRemaining, 66);

  // --- Quota error when saving sync baseline returns false cleanly (triggers partial-sync warning in CloudManager) ---
  storeA.failSet = true;
  assert.equal(saveRetailCycleSyncBase(scope, wsId, round2Merged, storeA), false);
  storeA.failSet = false;
});

test("18. Stocktake detects ledger-vs-batch tracking drift before posting and blocks uncovered shortages unless explicitly reconciled", () => {
  const batches: ItemBatch[] = [
    { id: "B-STK-1", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "ST-1", expiryDate: "2027-08-01", receivedDate: "2027-01-01", qtyReceived: 10, qtyRemaining: 6, unitCost: 100 },
  ];

  // Ledger says 10, tracked batches sum to 6 (drift = +4), counted = 5 (shortage = 5, only 6 in batch so covered, yet drift exists)
  const driftCheck = validateStocktakeBatchAlignment(batches, "WH-1", [
    { itemCode: "ITM2", itemName: "عصير برتقال 250 مل", unit: "حبة", systemQty: 10, countedQty: 5, unitCost: 100 },
  ]);
  assert.equal(driftCheck.ok, false);
  if (!driftCheck.ok) {
    assert.equal(driftCheck.mismatches.length, 1);
    assert.equal(driftCheck.mismatches[0].trackingDiff, 4);
    assert.equal(driftCheck.mismatches[0].shortageUncovered, 0);
  }

  // Ledger says 10, tracked batches sum to 6, counted = 2 (shortage = 8 > batchQty 6 -> uncovered shortage = 2)
  const uncoveredCheck = validateStocktakeBatchAlignment(batches, "WH-1", [
    { itemCode: "ITM2", itemName: "عصير برتقال 250 مل", unit: "حبة", systemQty: 10, countedQty: 2, unitCost: 100 },
  ]);
  assert.equal(uncoveredCheck.ok, false);
  if (!uncoveredCheck.ok) {
    assert.equal(uncoveredCheck.mismatches[0].trackingDiff, 4);
    assert.equal(uncoveredCheck.mismatches[0].shortageUncovered, 2);
  }

  // Without explicit reconcileBatchToCounted, applyStocktakeToBatches MUST throw on uncovered shortage
  assert.throws(() =>
    applyStocktakeToBatches(batches, {
      warehouseId: "WH-1",
      date: "2027-01-20",
      shortageLines: [{ itemCode: "ITM2", diffQty: 8 }],
      surplusLines: [],
      items: ITEMS,
    }),
  );

  // With explicit user-approved reconciliation, tracked batches align EXACTLY to countedQty (downward: 6 -> 2)
  const reconciledDown = applyStocktakeToBatches(batches, {
    warehouseId: "WH-1",
    date: "2027-01-20",
    shortageLines: [{ itemCode: "ITM2", diffQty: 8 }],
    surplusLines: [],
    items: ITEMS,
    reconcileBatchToCounted: [{ itemCode: "ITM2", countedQty: 2, unitCost: 100 }],
  });
  assert.equal(reconciledDown.reduce((s, b) => s + b.qtyRemaining, 0), 2);

  // Pure tracking-drift upward reconciliation (6 -> 9) creates STK-TRK batch and matches countedQty exactly
  const reconciledUp = applyStocktakeToBatches(batches, {
    warehouseId: "WH-1",
    date: "2027-01-20",
    shortageLines: [],
    surplusLines: [],
    items: ITEMS,
    reconcileBatchToCounted: [{ itemCode: "ITM2", countedQty: 9, unitCost: 100 }],
  });
  assert.equal(reconciledUp.reduce((s, b) => s + b.qtyRemaining, 0), 9);
  assert.ok(reconciledUp.some((b) => b.batchNo.startsWith("STK-TRK-")));
});

test("19. Durable two-phase opKey recovery for purchase, spoilage, stocktake, sales_return, and purchase_return prevents double mutations", () => {
  const store = createMemStore();
  const scope = "comp-retail-rec";
  const entries: JEntry[] = [];

  saveRetailCycleStateChecked(scope, {
    ...createEmptyRetailCycleState(),
    batches: [
      { id: "B-BASE", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "LOT-BASE", expiryDate: "2027-11-01", receivedDate: "2027-01-01", qtyReceived: 20, qtyRemaining: 20, unitCost: 100 },
    ],
  }, { storage: store, nowIso: "2027-01-20T08:00:00Z" });

  // 1) Purchase: crash right after GL posting, then reconcile twice
  const purKey = makeOpKey("retail", "purchase", "PUR-CRASH");
  const purPlan = buildSupplierPurchasePlan({
    date: "2027-01-20",
    supplierId: SUPPLIER.id,
    supplierName: SUPPLIER.name,
    warehouseId: "WH-1",
    baseCurrency: "YER",
    paidAmount: 0,
    opKey: purKey,
    lines: [{ itemCode: "ITM1", itemName: "حليب طويل الأجل 1 لتر", unit: "علبة", unitFactor: 1, quantity: 10, unitCost: 400, batchNo: "LOT-P1", expiryDate: "2027-12-01" }],
  });
  assert.equal(purPlan.ok, true);
  const purEntry = postEntry(entries, purPlan.entryInput!, "JE-PUR-CRASH");
  const purPayload: RetailPendingPayload = {
    kind: "purchase",
    opKey: purKey,
    opCreatedAt: "2027-01-20T09:00:00Z",
    entryNo: purEntry.no,
    batchesToAdd: purPlan.batchesToAdd,
    logRecord: purPlan.logRecord!,
  };
  upsertPendingOp(scope, {
    opKey: purKey, module: "retail", kind: "purchase", label: "فاتورة شراء", amount: purPlan.total,
    createdAt: purPayload.opCreatedAt, status: "journal_posted", entryId: purEntry.id, entryNo: purEntry.no, payload: purPayload,
  }, store);
  const recPur = reconcilePendingOp<RetailPendingPayload>({
    scopeId: scope,
    op: loadPendingOps(scope, store)[0] as import("../src/lib/op-tx").PendingOpRecord<RetailPendingPayload>,
    entries,
    storage: store,
    applyFinal: (_e, p) => commitRetailPendingOpWithOpKey(scope, p.payload!, { storage: store, nowIso: p.createdAt }).ok,
  });
  assert.equal(recPur.ok, true);
  assert.equal(loadPendingOps(scope, store).length, 0);
  // Replay must be idempotent
  const replayPur = commitRetailPendingOpWithOpKey(scope, purPayload, { storage: store });
  assert.equal(replayPur.ok, true);
  assert.equal(replayPur.alreadyApplied, true);
  const afterPur = loadRetailCycleStateSafe(scope, store).state;
  assert.equal(afterPur.batches.filter((b) => b.itemCode === "ITM1").length, 1);
  assert.equal(afterPur.purchases.length, 1);

  // 2) Spoilage via executeTwoPhaseOp + replay
  const splKey = makeOpKey("retail", "spoilage", "SPL-1");
  const splPayload: RetailPendingPayload = {
    kind: "spoilage", opKey: splKey, opCreatedAt: "2027-01-20T09:10:00Z", batchId: "B-BASE", batchNo: "LOT-BASE", qty: 3,
  };
  const splEntryInput = buildSpoilageWriteOffEntry({
    date: "2027-01-20", warehouseId: "WH-1", itemCode: "ITM2", itemName: "عصير", unit: "حبة",
    quantity: 3, unitCost: 100, reason: "كسر", batchNo: "LOT-BASE", baseCurrency: "YER", opKey: splKey,
  })!;
  const splRes = executeTwoPhaseOp<RetailPendingPayload>({
    scopeId: scope,
    opKey: splKey,
    module: "retail",
    kind: "spoilage",
    label: "شطب تالف",
    amount: 300,
    payload: splPayload,
    entryInput: splEntryInput,
    entries,
    now: splPayload.opCreatedAt,
    storage: store,
    submitEntry: (inp) => {
      const built = buildEntry(entries, inp, "post", "tester");
      if (built.ok) {
        entries.push(built.entry);
        return { ok: true, entry: built.entry, errors: [] };
      }
      return { ok: false, errors: built.errors };
    },
    persistFinal: () =>
      commitRetailPendingOpWithOpKey(scope, splPayload, { storage: store, nowIso: splPayload.opCreatedAt }).ok,
  });
  assert.equal(splRes.ok, true);
  assert.equal(commitRetailPendingOpWithOpKey(scope, splPayload, { storage: store }).alreadyApplied, true);
  assert.equal(loadRetailCycleStateSafe(scope, store).state.batches.find((b) => b.id === "B-BASE")?.qtyRemaining, 17);

  // 3) Stocktake via crash recovery (shortage 2 on B-BASE -> 15)
  const stkKey = makeOpKey("retail", "stocktake", "STK-REC");
  const stkBuilt = buildStocktakeVarianceEntries({
    date: "2027-01-20", warehouseId: "WH-1", baseCurrency: "YER", opKeyPrefix: stkKey,
    lines: [{ itemCode: "ITM2", itemName: "عصير", unit: "حبة", systemQty: 17, countedQty: 15, unitCost: 100 }],
  });
  const stkEntry = postEntry(entries, stkBuilt.combinedEntry!, "JE-STK-REC");
  const stkPayload: RetailPendingPayload = {
    kind: "stocktake",
    opKey: stkKey,
    opCreatedAt: "2027-01-20T09:20:00Z",
    warehouseId: "WH-1",
    date: "2027-01-20",
    shortageLines: stkBuilt.shortageLines.map((l) => ({ itemCode: l.itemCode, diffQty: l.diffQty })),
    surplusLines: [],
    itemsSnapshot: ITEMS,
  };
  upsertPendingOp(scope, {
    opKey: stkKey, module: "retail", kind: "stocktake", label: "جرد مخزني", amount: 200,
    createdAt: stkPayload.opCreatedAt, status: "journal_posted", entryId: stkEntry.id, entryNo: stkEntry.no, payload: stkPayload,
  }, store);
  assert.equal(reconcilePendingOp<RetailPendingPayload>({
    scopeId: scope,
    op: loadPendingOps(scope, store)[0] as import("../src/lib/op-tx").PendingOpRecord<RetailPendingPayload>,
    entries,
    storage: store,
    applyFinal: (_e, p) => commitRetailPendingOpWithOpKey(scope, p.payload!, { storage: store, nowIso: p.createdAt }).ok,
  }).ok, true);
  assert.equal(commitRetailPendingOpWithOpKey(scope, stkPayload, { storage: store }).alreadyApplied, true);
  assert.equal(loadRetailCycleStateSafe(scope, store).state.batches.find((b) => b.id === "B-BASE")?.qtyRemaining, 15);

  // 4) Sales Return (+4 to B-BASE -> 19) & idempotent replay
  const srtKey = makeOpKey("retail", "sales_return", "SRT-REC");
  const srtPayload: RetailPendingPayload = {
    kind: "sales_return", opKey: srtKey, opCreatedAt: "2027-01-20T09:30:00Z",
    batchId: "B-BASE", itemCode: "ITM2", warehouseId: "WH-1", qty: 4, unitCost: 100, date: "2027-01-20", batchNo: "LOT-BASE",
  };
  assert.equal(commitRetailPendingOpWithOpKey(scope, srtPayload, { storage: store }).ok, true);
  assert.equal(commitRetailPendingOpWithOpKey(scope, srtPayload, { storage: store }).alreadyApplied, true);
  assert.equal(loadRetailCycleStateSafe(scope, store).state.batches.find((b) => b.id === "B-BASE")?.qtyRemaining, 19);

  // 5) Purchase Return (-5 from B-BASE -> 14) & idempotent replay
  const prtKey = makeOpKey("retail", "purchase_return", "PRT-REC");
  const prtPayload: RetailPendingPayload = {
    kind: "purchase_return", opKey: prtKey, opCreatedAt: "2027-01-20T09:40:00Z",
    batchId: "B-BASE", batchNo: "LOT-BASE", qty: 5,
  };
  assert.equal(commitRetailPendingOpWithOpKey(scope, prtPayload, { storage: store }).ok, true);
  assert.equal(commitRetailPendingOpWithOpKey(scope, prtPayload, { storage: store }).alreadyApplied, true);
  assert.equal(loadRetailCycleStateSafe(scope, store).state.batches.find((b) => b.id === "B-BASE")?.qtyRemaining, 14);
});

test("20. Per-batch returnable qty guard and cross-device over-return detection after merging entries", () => {
  const entries: JEntry[] = [];
  const sale = postEntry(entries, {
    date: "2027-01-21",
    type: "sales",
    cur: "YER",
    rate: 1,
    auto: true,
    opKey: makeOpKey("pos", "sale", "MULTI-BAT"),
    desc: "بيع من دفعتين",
    lines: [
      { acc: "1101", dr: 1500, cr: 0, memo: "نقدي" },
      { acc: "4101", dr: 0, cr: 1500, memo: "مبيعات" },
    ],
    document: {
      kind: "sale",
      partyId: CUSTOMER.id,
      partyName: CUSTOMER.name,
      paidAmount: 1500,
      dueAmount: 0,
      warehouseId: "WH-1",
      lines: [
        {
          itemCode: "ITM2",
          itemName: "عصير برتقال 250 مل",
          unit: "حبة",
          quantity: 10,
          unitPrice: 150,
          lineTotal: 1500,
          batchAllocations: [
            { batchId: "B-A", batchNo: "LA", qty: 4, unitCost: 100 },
            { batchId: "B-B", batchNo: "LB", qty: 6, unitCost: 100 },
          ],
        },
      ],
    },
  }, "JE-SALE-MB");

  // Device A returns 4 from batch B-A (full B-A allocation)
  const retA = buildSalesReturnEntry({
    date: "2027-01-21", warehouseId: "WH-1", partyId: CUSTOMER.id, partyName: CUSTOMER.name,
    itemCode: "ITM2", itemName: "عصير برتقال 250 مل", unit: "حبة", quantity: 4, unitPrice: 150, unitCost: 100,
    refundMode: "cash", baseCurrency: "YER", originalEntryId: sale.id, originalEntryNo: sale.no,
    batchId: "B-A", batchNo: "LA",
    remainingReturnableQty: computeRemainingReturnableQtyForBatch(entries, sale.id, "ITM2", "B-A") ?? undefined,
  });
  assert.ok(retA);
  postEntry(entries, retA!, "JE-RET-A");

  // Batch B-A now has 0 remaining returnable; batch B-B still has 6
  assert.equal(computeRemainingReturnableQtyForBatch(entries, sale.id, "ITM2", "B-A"), 0);
  assert.equal(computeRemainingReturnableQtyForBatch(entries, sale.id, "ITM2", "B-B"), 6);
  assert.equal(detectOverReturnedSales(entries).length, 0);

  // Attempting to build another return from B-A fails the remaining guard
  assert.equal(
    buildSalesReturnEntry({
      date: "2027-01-21", warehouseId: "WH-1", itemCode: "ITM2", itemName: "عصير", unit: "حبة",
      quantity: 1, unitPrice: 150, unitCost: 100, refundMode: "cash", baseCurrency: "YER",
      originalEntryId: sale.id, batchId: "B-A", batchNo: "LA",
      remainingReturnableQty: computeRemainingReturnableQtyForBatch(entries, sale.id, "ITM2", "B-A") ?? undefined,
    }),
    null,
  );

  // Simulate Device B offline returning 3 from B-A AND 5 from B-B (merged entries exceed both B-A [7>4] and invoice? 4+8=12>10)
  const retB = buildSalesReturnEntry({
    date: "2027-01-21", warehouseId: "WH-1", partyId: CUSTOMER.id, partyName: CUSTOMER.name,
    itemCode: "ITM2", itemName: "عصير برتقال 250 مل", unit: "حبة", quantity: 3, unitPrice: 150, unitCost: 100,
    refundMode: "cash", baseCurrency: "YER", originalEntryId: sale.id, originalEntryNo: sale.no,
    batchId: "B-A", batchNo: "LA",
  });
  postEntry(entries, retB!, "JE-RET-B");

  const violations = detectOverReturnedSales(entries);
  assert.equal(violations.length, 1);
  assert.equal(violations[0].batchId, "B-A");
  assert.equal(violations[0].soldQty, 4);
  assert.equal(violations[0].returnedQty, 7);
  assert.equal(violations[0].excessQty, 3);
});

test("21. Improved 2-way merge sums independent concurrent sales via appliedOpDeltas, and MAX_APPLIED_OP_KEYS boundaries hold strictly", () => {
  const storeA = createMemStore();
  const storeB = createMemStore();
  const scope = "comp-2way";

  const seedBatch: ItemBatch = {
    id: "B-2WAY", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "W2", expiryDate: "2027-10-01",
    receivedDate: "2027-01-01", qtyReceived: 100, qtyRemaining: 100, unitCost: 100,
  };
  saveRetailCycleStateChecked(scope, { ...createEmptyRetailCycleState(), batches: [seedBatch] }, { storage: storeA, deviceId: "DEV-A", nowIso: "2027-01-22T08:00:00Z" });
  saveRetailCycleStateChecked(scope, { ...createEmptyRetailCycleState(), batches: [seedBatch] }, { storage: storeB, deviceId: "DEV-B", nowIso: "2027-01-22T08:00:00Z" });

  // Device A sells 7; Device B sells 12 independently (NO sync baseline saved!)
  assert.equal(commitPosRetailCycleWithOpKey(scope, {
    opKey: makeOpKey("pos", "sale", "W2-A"),
    opCreatedAt: "2027-01-22T09:00:00Z",
    allocations: [{ batchId: "B-2WAY", batchNo: "W2", expiryDate: "2027-10-01", qty: 7, unitCost: 100, expired: false }],
  }, { storage: storeA, deviceId: "DEV-A" }).ok, true);
  assert.equal(commitPosRetailCycleWithOpKey(scope, {
    opKey: makeOpKey("pos", "sale", "W2-B"),
    opCreatedAt: "2027-01-22T09:01:00Z",
    allocations: [{ batchId: "B-2WAY", batchNo: "W2", expiryDate: "2027-10-01", qty: 12, unitCost: 100, expired: false }],
  }, { storage: storeB, deviceId: "DEV-B" }).ok, true);

  // 2-way merge (base = null) uses appliedOpDeltas -> 100 - 7 - 12 = 81!
  const merged2Way = mergeRetailCycleStates(
    loadRetailCycleStateSafe(scope, storeA).state,
    loadRetailCycleStateSafe(scope, storeB).state,
    null,
    { deviceId: "DEV-A", nowIso: "2027-01-22T10:00:00Z" },
  );
  assert.equal(merged2Way.batches[0].qtyRemaining, 81);

  // Legacy fallback WITHOUT appliedOpDeltas stays conservative min(93, 88) = 88
  const legacyA: RetailCycleState = { ...loadRetailCycleStateSafe(scope, storeA).state, appliedOpDeltas: undefined };
  const legacyB: RetailCycleState = { ...loadRetailCycleStateSafe(scope, storeB).state, appliedOpDeltas: undefined };
  const mergedLegacy = mergeRetailCycleStates(legacyA, legacyB, null, { deviceId: "DEV-A", nowIso: "2027-01-22T10:00:00Z" });
  assert.equal(mergedLegacy.batches[0].qtyRemaining, 88);

  // --- MAX_APPLIED_OP_KEYS boundary tests ---
  assert.equal(MAX_APPLIED_OP_KEYS, 1000);
  const mkIso = (i: number) => new Date(Date.UTC(2027, 0, 1, 0, 0, i)).toISOString();

  // Exact 1000: NO eviction, NO cutoff
  const keys1000 = Array.from({ length: 1000 }, (_, i) => `K-${i}`);
  const ts1000: Record<string, string> = {};
  keys1000.forEach((k, i) => { ts1000[k] = mkIso(i); });
  const storeBound = createMemStore();
  const s1000 = saveRetailCycleStateChecked("bound-1000", {
    ...createEmptyRetailCycleState(),
    appliedOpKeys: keys1000,
    appliedOpKeyTimestamps: ts1000,
  }, { storage: storeBound });
  assert.equal(s1000.ok, true);
  assert.equal(s1000.state?.appliedOpKeys?.length, 1000);
  assert.equal(s1000.state?.appliedOpKeyCutoffAt, undefined);

  // 1001: evicts exactly 1 oldest key (K-0) and sets cutoff = ts(K-0)
  const keys1001 = [...keys1000, "K-1000"];
  const ts1001 = { ...ts1000, "K-1000": mkIso(1000) };
  const s1001 = saveRetailCycleStateChecked("bound-1001", {
    ...createEmptyRetailCycleState(),
    appliedOpKeys: keys1001,
    appliedOpKeyTimestamps: ts1001,
  }, { storage: storeBound });
  assert.equal(s1001.state?.appliedOpKeys?.length, 1000);
  assert.equal(s1001.state?.appliedOpKeys?.includes("K-0"), false);
  assert.equal(s1001.state?.appliedOpKeyCutoffAt, mkIso(0));
  assert.equal(checkOpKeyLedger(s1001.state!, "K-0", mkIso(0)), "evicted_unknown");

  // 1050: evicts 50 oldest (K-0..K-49), cutoff = ts(K-49)
  const keys1050 = Array.from({ length: 1050 }, (_, i) => `K-${i}`);
  const ts1050: Record<string, string> = {};
  keys1050.forEach((k, i) => { ts1050[k] = mkIso(i); });
  const s1050 = saveRetailCycleStateChecked("bound-1050", {
    ...createEmptyRetailCycleState(),
    appliedOpKeys: keys1050,
    appliedOpKeyTimestamps: ts1050,
  }, { storage: storeBound });
  assert.equal(s1050.state?.appliedOpKeys?.length, 1000);
  assert.equal(s1050.state?.appliedOpKeyCutoffAt, mkIso(49));
  assert.equal(checkOpKeyLedger(s1050.state!, "K-25", mkIso(25)), "evicted_unknown");
  assert.equal(checkOpKeyLedger(s1050.state!, "K-9999", mkIso(2000)), "new");

  // Merge union 600 + 600 disjoint keys = 1200 -> retains 1000 newest & advances cutoff to 200th oldest (index 199)
  const unionA: RetailCycleState = {
    ...createEmptyRetailCycleState(),
    appliedOpKeys: Array.from({ length: 600 }, (_, i) => `UA-${i}`),
    appliedOpKeyTimestamps: Object.fromEntries(Array.from({ length: 600 }, (_, i) => [`UA-${i}`, mkIso(i)])),
  };
  const unionB: RetailCycleState = {
    ...createEmptyRetailCycleState(),
    appliedOpKeys: Array.from({ length: 600 }, (_, i) => `UB-${i}`),
    appliedOpKeyTimestamps: Object.fromEntries(Array.from({ length: 600 }, (_, i) => [`UB-${i}`, mkIso(600 + i)])),
  };
  const mergedUnion = mergeRetailCycleStates(unionA, unionB, null, { nowIso: mkIso(2000) });
  assert.equal(mergedUnion.appliedOpKeys?.length, 1000);
  assert.equal(mergedUnion.appliedOpKeyCutoffAt, mkIso(199));
  assert.equal(checkOpKeyLedger(mergedUnion, "UA-10", mkIso(10)), "evicted_unknown");
  assert.equal(checkOpKeyLedger(mergedUnion, "UB-599", mkIso(1199)), "applied");

  // Legacy timestamp-less array > 1000 sets conservative cutoff watermark and blocks un-dated replay
  const legacyNoTs = Array.from({ length: 1005 }, (_, i) => `LEG-${i}`);
  const sLegacy = saveRetailCycleStateChecked("bound-legacy", {
    ...createEmptyRetailCycleState(),
    appliedOpKeys: legacyNoTs,
  }, { storage: storeBound, nowIso: "2027-01-22T12:00:00Z" });
  assert.equal(sLegacy.state?.appliedOpKeys?.length, 1000);
  assert.equal(sLegacy.state?.appliedOpKeyCutoffAt, "2027-01-22T12:00:00Z");
  assert.equal(checkOpKeyLedger(sLegacy.state!, "LEG-0"), "evicted_unknown");
});

test("22. Mixed stocktake reconciles tracking-drift item A AND applies normal shortage/surplus for items B and C in the same op", () => {
  const mixedItems: Item[] = [
    ...ITEMS,
    { code: "ITM3", barcode: "6281000000035", name: "شاي أحمر", unit: "علبة", cost: 250, price: 350, stock: 5, reorder: 2, sold: 0, prevSold: 0, active: true },
  ];
  const initialBatches: ItemBatch[] = [
    // Item A: ledger says 10, batch says 6 (drift = +4), counted = 7 -> reconciled target = 7 (NOT 7 + surplus or 7 - shortage!)
    { id: "B-A", itemCode: "ITM1", warehouseId: "WH-1", batchNo: "A-1", expiryDate: "2027-10-01", receivedDate: "2027-01-01", qtyReceived: 10, qtyRemaining: 6, unitCost: 400 },
    // Item B: ledger says 20, batch says 20 (aligned), counted = 15 -> normal shortage = 5
    { id: "B-B", itemCode: "ITM2", warehouseId: "WH-1", batchNo: "B-1", expiryDate: "2027-11-01", receivedDate: "2027-01-01", qtyReceived: 20, qtyRemaining: 20, unitCost: 100 },
    // Item C: ledger says 5, batch says 5 (aligned), counted = 8 -> normal surplus = 3
    { id: "B-C", itemCode: "ITM3", warehouseId: "WH-1", batchNo: "C-1", expiryDate: "2027-12-01", receivedDate: "2027-01-01", qtyReceived: 5, qtyRemaining: 5, unitCost: 250 },
  ];

  // Ensure alignment check flags ONLY item A
  const align = validateStocktakeBatchAlignment(initialBatches, "WH-1", [
    { itemCode: "ITM1", itemName: "حليب", unit: "علبة", systemQty: 10, countedQty: 7, unitCost: 400 },
    { itemCode: "ITM2", itemName: "عصير", unit: "حبة", systemQty: 20, countedQty: 15, unitCost: 100 },
    { itemCode: "ITM3", itemName: "شاي", unit: "علبة", systemQty: 5, countedQty: 8, unitCost: 250 },
  ]);
  assert.equal(align.ok, false);
  if (!align.ok) {
    assert.deepEqual(align.mismatches.map((m) => m.itemCode), ["ITM1"]);
  }

  // Apply stocktake directly
  const afterDirect = applyStocktakeToBatches(initialBatches, {
    warehouseId: "WH-1",
    date: "2027-01-25",
    shortageLines: [
      { itemCode: "ITM1", diffQty: 3 }, // included in reconcileBatchToCounted -> must NOT double-deduct!
      { itemCode: "ITM2", diffQty: 5 }, // NOT in reconcileBatchToCounted -> MUST deduct 5!
    ],
    surplusLines: [
      { itemCode: "ITM3", diffQty: 3 }, // NOT in reconcileBatchToCounted -> MUST add 3!
    ],
    items: mixedItems,
    reconcileBatchToCounted: [{ itemCode: "ITM1", countedQty: 7, unitCost: 400 }],
  });
  const totalOf = (arr: ItemBatch[], code: string) =>
    arr.filter((b) => b.itemCode === code).reduce((s, b) => s + b.qtyRemaining, 0);
  assert.equal(totalOf(afterDirect, "ITM1"), 7);
  assert.equal(totalOf(afterDirect, "ITM2"), 15);
  assert.equal(totalOf(afterDirect, "ITM3"), 8);

  // Also verify via applyRetailPendingDelta records exact batch deltas for both B-A (+1) and B-B (-5)
  const opKey = makeOpKey("retail", "stocktake", "MIXED-1");
  const deltaRes = applyRetailPendingDelta(
    { ...createEmptyRetailCycleState(), batches: initialBatches },
    {
      kind: "stocktake",
      opKey,
      opCreatedAt: "2027-01-25T10:00:00Z",
      warehouseId: "WH-1",
      date: "2027-01-25",
      shortageLines: [
        { itemCode: "ITM1", diffQty: 3 },
        { itemCode: "ITM2", diffQty: 5 },
      ],
      surplusLines: [{ itemCode: "ITM3", diffQty: 3 }],
      itemsSnapshot: mixedItems,
      reconcileBatchToCounted: [{ itemCode: "ITM1", countedQty: 7, unitCost: 400 }],
    },
  );
  assert.equal(deltaRes.alreadyApplied, false);
  assert.equal(deltaRes.error, undefined);
  assert.equal(totalOf(deltaRes.state.batches, "ITM1"), 7);
  assert.equal(totalOf(deltaRes.state.batches, "ITM2"), 15);
  assert.equal(totalOf(deltaRes.state.batches, "ITM3"), 8);
  const recorded = deltaRes.state.appliedOpDeltas?.[opKey] ?? [];
  assert.deepEqual(
    recorded.find((d) => d.batchId === "B-B"),
    { batchId: "B-B", delta: -5 },
  );
});

test("23. Pre-commit merge gate blocks local/cloud commit when concurrent returns exceed sold qty and ignores duplicate opKey retries", () => {
  const baseEntries: JEntry[] = [];
  const sale = postEntry(baseEntries, {
    date: "2027-01-26",
    type: "sales",
    cur: "YER",
    rate: 1,
    auto: true,
    opKey: makeOpKey("pos", "sale", "GATE-SALE"),
    desc: "بيع 5 حبات",
    lines: [
      { acc: "1101", dr: 750, cr: 0, memo: "نقدي" },
      { acc: "4101", dr: 0, cr: 750, memo: "مبيعات" },
    ],
    document: {
      kind: "sale",
      partyId: CUSTOMER.id,
      partyName: CUSTOMER.name,
      paidAmount: 750,
      dueAmount: 0,
      warehouseId: "WH-1",
      lines: [
        {
          itemCode: "ITM2",
          itemName: "عصير برتقال 250 مل",
          unit: "حبة",
          quantity: 5,
          unitPrice: 150,
          lineTotal: 750,
          batchAllocations: [{ batchId: "B-GATE", batchNo: "LG", qty: 5, unitCost: 100 }],
        },
      ],
    },
  }, "JE-GATE-SALE");

  // Device A returns 4 offline
  const localEntries: JEntry[] = structuredClone(baseEntries);
  postEntry(localEntries, buildSalesReturnEntry({
    date: "2027-01-26", warehouseId: "WH-1", partyId: CUSTOMER.id, partyName: CUSTOMER.name,
    itemCode: "ITM2", itemName: "عصير", unit: "حبة", quantity: 4, unitPrice: 150, unitCost: 100,
    refundMode: "cash", baseCurrency: "YER", originalEntryId: sale.id, originalEntryNo: sale.no,
    batchId: "B-GATE", batchNo: "LG", opKey: makeOpKey("retail", "sales_return", "DEV-A-RET"),
  })!, "JE-RET-A");

  // Same return synced to remote (same opKey) MUST pass cleanly (deduplicated)
  const sameOpRemote: JEntry[] = structuredClone(localEntries);
  assert.equal(validateMergeEntriesNoOverReturns(localEntries, sameOpRemote).ok, true);

  // Device B returns 3 offline independently (different opKey) -> total 7 > 5 -> MUST block before merge/push!
  const remoteConflictEntries: JEntry[] = structuredClone(baseEntries);
  postEntry(remoteConflictEntries, buildSalesReturnEntry({
    date: "2027-01-26", warehouseId: "WH-1", partyId: CUSTOMER.id, partyName: CUSTOMER.name,
    itemCode: "ITM2", itemName: "عصير", unit: "حبة", quantity: 3, unitPrice: 150, unitCost: 100,
    refundMode: "cash", baseCurrency: "YER", originalEntryId: sale.id, originalEntryNo: sale.no,
    batchId: "B-GATE", batchNo: "LG", opKey: makeOpKey("retail", "sales_return", "DEV-B-RET"),
  })!, "JE-RET-B");

  const gate = validateMergeEntriesNoOverReturns(localEntries, remoteConflictEntries);
  assert.equal(gate.ok, false);
  if (!gate.ok) {
    assert.ok(gate.violations.some((v) => v.soldQty === 5 && v.returnedQty === 7 && v.excessQty === 2));
    assert.match(gate.error, /أُوقف الدمج والرفع قبل الاعتماد/);
  }

  // Non-conflicting return (Device B returns 1 -> total 5 <= 5) passes pre-commit gate
  const remoteOkEntries: JEntry[] = structuredClone(baseEntries);
  postEntry(remoteOkEntries, buildSalesReturnEntry({
    date: "2027-01-26", warehouseId: "WH-1", partyId: CUSTOMER.id, partyName: CUSTOMER.name,
    itemCode: "ITM2", itemName: "عصير", unit: "حبة", quantity: 1, unitPrice: 150, unitCost: 100,
    refundMode: "cash", baseCurrency: "YER", originalEntryId: sale.id, originalEntryNo: sale.no,
    batchId: "B-GATE", batchNo: "LG", opKey: makeOpKey("retail", "sales_return", "DEV-B-OK"),
  })!, "JE-RET-B-OK");
  assert.equal(validateMergeEntriesNoOverReturns(localEntries, remoteOkEntries).ok, true);
});



