import test from "node:test";
import assert from "node:assert/strict";
import type { Item, JEntry, Warehouse } from "../src/lib/demo-data";
import { itemTotalBalance, itemWarehouseBalance } from "../src/lib/inventory";

const item: Item = {
  code: "I-1", barcode: "", name: "صنف", unit: "حبة",
  cost: 10, price: 15, stock: 10, reorder: 1, sold: 0, prevSold: 0,
};
const warehouses: Warehouse[] = [
  { id: "WH-1", name: "الرئيسي", location: "", active: true },
  { id: "WH-2", name: "الفرعي", location: "", active: true },
];

function inventoryEntry(id: string, kind: "transfer" | "stockIn" | "stockOut", quantity: number): JEntry {
  return {
    id, no: id, date: "2026-12-01", desc: "حركة مخزون", type: kind === "transfer" ? "transfer" : "adjustment",
    cur: "YER", rate: 1, status: "posted", auto: true, user: "test", lines: [],
    document: {
      kind, partyId: "", partyName: "حركة اختبار", paidAmount: 0, dueAmount: 0,
      ...(kind === "transfer" ? { fromWarehouseId: "WH-1", toWarehouseId: "WH-2" } : { warehouseId: "WH-2" }),
      lines: [{ itemCode: "I-1", itemName: "صنف", unit: "حبة", quantity, unitPrice: 10, lineTotal: quantity * 10 }],
    },
  };
}

test("warehouse transfer preserves total stock and moves quantities between locations", () => {
  const transfer = inventoryEntry("TR-1", "transfer", 4);
  const entries = [transfer];
  assert.equal(itemWarehouseBalance(entries, [item], warehouses, "I-1", "WH-1"), 6);
  assert.equal(itemWarehouseBalance(entries, [item], warehouses, "I-1", "WH-2"), 4);
  assert.equal(itemTotalBalance(entries, [item], warehouses, "I-1"), 10);

  const reversed = { ...transfer, reversedBy: "REV-1" };
  const reversal: JEntry = {
    id: "REV-1", no: "REV-1", date: "2026-12-02", desc: "عكس التحويل", type: "reversal",
    cur: "YER", rate: 1, status: "posted", auto: true, user: "test", lines: [], reverses: "TR-1",
  };
  assert.equal(itemWarehouseBalance([reversed, reversal], [item], warehouses, "I-1", "WH-1"), 10);
  assert.equal(itemWarehouseBalance([reversed, reversal], [item], warehouses, "I-1", "WH-2"), 0);
});

test("stock-in and stock-out vouchers affect only their selected warehouse", () => {
  const stockOut = inventoryEntry("OUT-1", "stockOut", 2);
  const stockIn = inventoryEntry("IN-1", "stockIn", 3);
  const entries = [stockOut, stockIn];
  assert.equal(itemWarehouseBalance(entries, [item], warehouses, "I-1", "WH-1"), 10);
  assert.equal(itemWarehouseBalance(entries, [item], warehouses, "I-1", "WH-2"), 1);
  assert.equal(itemTotalBalance(entries, [item], warehouses, "I-1"), 11);
});
