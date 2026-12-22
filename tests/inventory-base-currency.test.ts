import test from "node:test";
import assert from "node:assert/strict";
import { buildStockOpeningEntry } from "../src/lib/inventory";

test("قيود افتتاح وتسوية المخزون تتبع العملة الأساسية الحالية", () => {
  const sar = buildStockOpeningEntry({
    code: "SKU-1", name: "صنف اختبار", unit: "قطعة", quantity: 2,
    unitCost: 12.5, warehouseId: "WH-1", date: "2026-12-22", currency: "SAR",
  });
  assert.equal(sar.cur, "SAR");
  assert.equal(sar.rate, 1);
  assert.equal(sar.lines[0].dr, 25);
  assert.equal(sar.lines[1].cr, 25);
});
