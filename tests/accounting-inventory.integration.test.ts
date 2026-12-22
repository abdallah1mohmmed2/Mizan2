import test from "node:test";
import assert from "node:assert/strict";
import type { JEntry, JLine, SourceDocument } from "@/lib/demo-data";
import { accountBalance, buildAlerts, buildEntry, buildReversalEntry, entryTotals, partyBalances, rangeFor, validateEntry } from "@/lib/accounting";
import { buildStockOpeningEntry, itemTotalBalance, itemWarehouseBalance } from "@/lib/inventory";

const warehouse = { id: "WH-TEST", name: "مستودع الاختبار", location: "", active: true };
const item = { code: "T-001", barcode: "", name: "صنف اختبار", unit: "قطعة", cost: 60, price: 100, stock: 0, reorder: 0, sold: 0, prevSold: 0, active: true };
const customerId = "C01";
const supplierId = "S01";

function entry(
  id: string,
  type: JEntry["type"],
  lines: JLine[],
  document?: SourceDocument,
  reversedBy?: string,
): JEntry {
  return {
    id, no: id, date: "2026-02-10", desc: id, type, cur: "YER", rate: 1,
    lines, status: "posted", auto: true, user: "test", document, reversedBy,
  };
}
function doc(
  kind: SourceDocument["kind"],
  partyId: string,
  lines: SourceDocument["lines"],
  originalEntryId?: string,
): SourceDocument {
  return {
    kind, partyId, partyName: partyId, paidAmount: 0, dueAmount: 0,
    warehouseId: warehouse.id, originalEntryId, lines,
  };
}
function balanced(e: JEntry) {
  assert.equal(entryTotals(e.lines).diff, 0, `القيد ${e.id} غير متوازن`);
}
function reverse(original: JEntry, entries: JEntry[]): JEntry {
  const result = buildReversalEntry(original, entries, "2026-02-11", "test", "اختبار عكس المستند");
  if (!result.ok) throw new Error(result.error);
  return result.entry;
}
function stock(entries: JEntry[]) {
  return itemTotalBalance(entries, [item], [warehouse], item.code);
}
function inventoryLedger(entries: JEntry[]) {
  return accountBalance(entries, "1131");
}

test("تطابق الأستاذ والمخزون وذمم الأطراف خلال الشراء والبيع والمرتجعات والسداد والعكس", () => {
  const purchase = entry("E00001", "purchase", [
    { acc: "1131", dr: 1200, cr: 0 },
    { acc: "2101", dr: 0, cr: 1200, party: supplierId },
  ], doc("purchase", supplierId, [{
    itemCode: item.code, itemName: item.name, unit: item.unit,
    quantity: 20, unitPrice: 60, lineTotal: 1200,
  }]));
  const purchaseReturn = entry("E00002", "return", [
    { acc: "2101", dr: 120, cr: 0, party: supplierId },
    { acc: "1131", dr: 0, cr: 120 },
  ], doc("purchaseReturn", supplierId, [{
    itemCode: item.code, itemName: item.name, unit: item.unit,
    quantity: 2, unitPrice: 60, lineTotal: 120,
  }], purchase.id));
  const sale = entry("E00003", "sales", [
    { acc: "1121", dr: 1000, cr: 0, party: customerId },
    { acc: "4101", dr: 0, cr: 1000 },
    { acc: "5101", dr: 600, cr: 0 },
    { acc: "1131", dr: 0, cr: 600 },
  ], doc("sale", customerId, [{
    itemCode: item.code, itemName: item.name, unit: item.unit,
    quantity: 10, unitPrice: 100, lineTotal: 1000, costTotal: 600,
  }]));
  const salesReturn = entry("E00004", "return", [
    { acc: "4102", dr: 100, cr: 0 },
    { acc: "1121", dr: 0, cr: 100, party: customerId },
    { acc: "1131", dr: 60, cr: 0 },
    { acc: "5101", dr: 0, cr: 60 },
  ], doc("salesReturn", customerId, [{
    itemCode: item.code, itemName: item.name, unit: item.unit,
    quantity: 1, unitPrice: 100, lineTotal: 100, costTotal: 60,
  }], sale.id));
  const receipt = entry("E00005", "receipt", [
    { acc: "1101", dr: 400, cr: 0 },
    { acc: "1121", dr: 0, cr: 400, party: customerId },
  ], {
    ...doc("receipt", customerId, [], sale.id), allocatedAmount: 400,
  });

  const base = [purchase, purchaseReturn, sale, salesReturn, receipt];
  base.forEach(balanced);
  assert.equal(stock(base), 9, "المخزون بعد الشراء والبيع والمرتجعين");
  assert.equal(inventoryLedger(base), 540, "قيمة المخزون في الأستاذ يجب أن تساوي 9 × 60");
  assert.equal(partyBalances(base, "customer").get(customerId), 500);
  assert.equal(partyBalances(base, "supplier").get(supplierId), 1080);

  const receiptReversal = reverse(receipt, base);
  balanced(receiptReversal);
  const afterReceiptReversal = [
    ...base.map((e) => e.id === receipt.id ? { ...e, reversedBy: receiptReversal.id } : e),
    receiptReversal,
  ];
  assert.equal(partyBalances(afterReceiptReversal, "customer").get(customerId), 900);
  assert.equal(stock(afterReceiptReversal), 9);
  assert.equal(inventoryLedger(afterReceiptReversal), 540);

  const salesReturnReversal = reverse(salesReturn, afterReceiptReversal);
  const afterSalesReturnReversal = [
    ...base.map((e) => e.id === salesReturn.id ? { ...e, reversedBy: salesReturnReversal.id } : e),
    receiptReversal, salesReturnReversal,
  ];
  assert.equal(stock(afterSalesReturnReversal), 8);
  assert.equal(inventoryLedger(afterSalesReturnReversal), 480);
  assert.equal(partyBalances(afterSalesReturnReversal, "customer").get(customerId), 1000);

  const saleReversal = reverse(sale, afterSalesReturnReversal);
  const afterSaleReversal = [
    ...afterSalesReturnReversal.map((e) => e.id === sale.id ? { ...e, reversedBy: saleReversal.id } : e),
    saleReversal,
  ];
  assert.equal(stock(afterSaleReversal), 18);
  assert.equal(inventoryLedger(afterSaleReversal), 1080);
  assert.equal(partyBalances(afterSaleReversal, "customer").get(customerId), 0);

  const purchaseReturnReversal = reverse(purchaseReturn, afterSaleReversal);
  const finalEntries = [
    ...afterSaleReversal.map((e) => e.id === purchaseReturn.id ? { ...e, reversedBy: purchaseReturnReversal.id } : e),
    purchaseReturnReversal,
  ];
  assert.equal(stock(finalEntries), 20);
  assert.equal(inventoryLedger(finalEntries), 1200);
  assert.equal(partyBalances(finalEntries, "supplier").get(supplierId), 1200);
});

test("يرفض النظام أي قيد عكسي غير متوازن قبل الترحيل", () => {
  const invalid = {
    date: "2026-02-10", desc: "اختبار قيد غير متوازن", type: "reversal" as const,
    cur: "YER" as const, rate: 1, auto: true,
    lines: [{ acc: "1131", dr: 10, cr: 0 }, { acc: "3101", dr: 0, cr: 9 }],
  };
  assert.ok(validateEntry(invalid, "post").some((message) => message.includes("غير متوازن")));
});


test("منشئ العكس الفعلي يربط القيدين ويمنع العكس المكرر أو عكس القيد العكسي", () => {
  const original = entry("E00010", "sales", [
    { acc: "1121", dr: 250, cr: 0, party: "C01" },
    { acc: "4101", dr: 0, cr: 250 },
  ]);
  const initial = [original];
  const built = buildReversalEntry(original, initial, "2026-02-11", "test", "تصحيح اختبار");
  assert.equal(built.ok, true);
  if (!built.ok) return;
  assert.equal(built.entry.reverses, original.id);
  assert.equal(built.entry.type, "reversal");
  assert.equal(entryTotals(built.entry.lines).diff, 0);
  assert.deepEqual(
    built.entry.lines.map(({ acc, dr, cr, party }) => ({ acc, dr, cr, party })),
    [
      { acc: "1121", dr: 0, cr: 250, party: "C01" },
      { acc: "4101", dr: 250, cr: 0, party: undefined },
    ],
  );

  const linkedOriginal = { ...original, reversedBy: built.entry.id };
  const posted = [linkedOriginal, built.entry];
  assert.equal(accountBalance(posted, "1121"), 0);
  assert.equal(partyBalances(posted, "customer").get("C01"), 0);
  assert.equal(buildReversalEntry(linkedOriginal, posted, "2026-02-12", "test").ok, false);
  assert.equal(buildReversalEntry(built.entry, posted, "2026-02-12", "test").ok, false);
  assert.equal(buildReversalEntry(original, [...initial, built.entry], "2026-02-12", "test").ok, false);
});


test("تطابق أرصدة المستودعات والتحويل الداخلي وعكسه", () => {
  const secondWarehouse = { id: "WH-SECOND", name: "المستودع الثاني", location: "", active: true };
  const warehouses = [warehouse, secondWarehouse];
  const purchase = entry("E00020", "purchase", [
    { acc: "1131", dr: 720, cr: 0 },
    { acc: "2101", dr: 0, cr: 720, party: supplierId },
  ], {
    ...doc("purchase", supplierId, [{
      itemCode: item.code, itemName: item.name, unit: item.unit,
      quantity: 12, unitPrice: 60, lineTotal: 720,
    }]),
    warehouseId: warehouse.id,
  });
  const transfer = entry("E00021", "transfer", [
    { acc: "1131", dr: 300, cr: 0 },
    { acc: "1131", dr: 0, cr: 300 },
  ], {
    kind: "transfer", partyId: "", partyName: "تحويل داخلي",
    paidAmount: 0, dueAmount: 0,
    fromWarehouseId: warehouse.id, toWarehouseId: secondWarehouse.id,
    lines: [{
      itemCode: item.code, itemName: item.name, unit: item.unit,
      quantity: 5, unitPrice: 60, lineTotal: 300, costTotal: 300,
    }],
  });
  const initial = [purchase, transfer];
  assert.equal(itemWarehouseBalance(initial, [item], warehouses, item.code, warehouse.id), 7);
  assert.equal(itemWarehouseBalance(initial, [item], warehouses, item.code, secondWarehouse.id), 5);
  assert.equal(itemTotalBalance(initial, [item], warehouses, item.code), 12);

  const transferReversal = reverse(transfer, initial);
  const afterTransferReversal = [
    ...initial.map((e) => e.id === transfer.id ? { ...e, reversedBy: transferReversal.id } : e),
    transferReversal,
  ];
  assert.equal(itemWarehouseBalance(afterTransferReversal, [item], warehouses, item.code, warehouse.id), 12);
  assert.equal(itemWarehouseBalance(afterTransferReversal, [item], warehouses, item.code, secondWarehouse.id), 0);
  assert.equal(itemTotalBalance(afterTransferReversal, [item], warehouses, item.code), 12);

  const purchaseReversal = reverse(purchase, afterTransferReversal);
  const finalEntries = [
    ...afterTransferReversal.map((e) => e.id === purchase.id ? { ...e, reversedBy: purchaseReversal.id } : e),
    purchaseReversal,
  ];
  assert.equal(itemTotalBalance(finalEntries, [item], warehouses, item.code), 0);
  assert.equal(accountBalance(finalEntries, "1131"), 0);
  assert.equal(partyBalances(finalEntries, "supplier").get(supplierId), 0);
});


test("تستخدم الفترات بداية السنة المالية المحفوظة ولا تعرض تنبيهات مخزون تجريبية", () => {
  assert.equal(rangeFor("ytd", "2026-04-01").cur.from, "2026-04-01");
  assert.equal(buildAlerts([], [], [warehouse]).some((alert) => alert.id === "low-stock"), false);
});

test("إنشاء رصيد صنف افتتاحي ينتج مستند حركة وقيداً متوازناً بالقيمة نفسها", () => {
  const opening = buildStockOpeningEntry({ code: " T-002 ", name: "صنف جديد", unit: "قطعة", quantity: 3, unitCost: 25.5, warehouseId: warehouse.id, date: "2026-02-10" });
  assert.equal(opening.openingKey, "stock-opening:T-002");
  assert.equal(opening.document?.kind, "stockIn");
  assert.equal(opening.document?.lines[0].quantity, 3);
  assert.equal(opening.document?.lines[0].lineTotal, 76.5);
  assert.equal(entryTotals(opening.lines).diff, 0);
  assert.equal(validateEntry(opening, "post").length, 0);
});


test("إنشاء قيدين متتابعين من أحدث لقطة لا يكرر المعرّف أو الرقم", () => {
  const input = {
    date: "2026-02-10", desc: "قيد متتابع", type: "manual" as const,
    cur: "YER" as const, rate: 1, auto: false,
    lines: [{ acc: "1101", dr: 100, cr: 0 }, { acc: "3101", dr: 0, cr: 100 }],
  };
  let latest: JEntry[] = [];
  const first = buildEntry(latest, input, "post", "test");
  assert.equal(first.ok, true);
  if (!first.ok) return;
  latest = [...latest, first.entry];
  const second = buildEntry(latest, input, "post", "test");
  assert.equal(second.ok, true);
  if (!second.ok) return;
  latest = [...latest, second.entry];
  assert.equal(new Set(latest.map((entry) => entry.id)).size, 2);
  assert.equal(new Set(latest.map((entry) => entry.no)).size, 2);
  assert.deepEqual(latest.map((entry) => entry.id), ["E00001", "E00002"]);
  assert.deepEqual(latest.map((entry) => entry.no), ["JV-00001", "JV-00002"]);
});
