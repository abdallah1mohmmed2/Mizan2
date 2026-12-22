import type { Item, JEntry, Warehouse } from "@/lib/demo-data";
import type { EntryInput } from "@/lib/accounting";
import { round2, type CurCode } from "@/lib/format";

export function buildStockOpeningEntry(input: {
  code: string; name: string; unit: string; quantity: number; unitCost: number; warehouseId: string; date: string; currency?: CurCode;
}): EntryInput {
  const value = round2(input.quantity * input.unitCost);
  return {
    date: input.date,
    desc: `رصيد افتتاحي للمخزون – ${input.name.trim()}`,
    type: "opening", cur: input.currency ?? "YER", rate: 1, auto: true,
    openingKey: `stock-opening:${input.code.trim().toUpperCase()}`,
    lines: [
      { acc: "1131", dr: value, cr: 0 },
      { acc: "3101", dr: 0, cr: value },
    ],
    document: {
      kind: "stockIn", partyId: "", partyName: "رصيد مخزون افتتاحي",
      paidAmount: 0, dueAmount: 0, warehouseId: input.warehouseId,
      lines: [{ itemCode: input.code.trim().toUpperCase(), itemName: input.name.trim(), unit: input.unit.trim(), quantity: input.quantity, unitPrice: input.unitCost, lineTotal: value, costTotal: value }],
    },
  };
}

export function itemWarehouseBalance(
  entries: JEntry[], items: Item[], warehouses: Warehouse[], itemCode: string, warehouseId: string,
): number {
  const item = items.find((candidate) => candidate.code === itemCode);
  if (!item) return 0;
  const openingWarehouse = warehouses[0]?.id;
  let balance = warehouseId === openingWarehouse ? item.stock : 0;
  for (const entry of entries) {
    if (entry.status !== "posted" || entry.reversedBy || !entry.document) continue;
    const kind = entry.document.kind;
    const direction = kind === "purchase" || kind === "salesReturn" || kind === "stockIn" ? 1
      : kind === "sale" || kind === "purchaseReturn" || kind === "stockOut" ? -1 : 0;
    if (kind === "transfer") {
      for (const line of entry.document.lines) if (line.itemCode === itemCode) {
        if (entry.document.fromWarehouseId === warehouseId) balance -= line.quantity;
        if (entry.document.toWarehouseId === warehouseId) balance += line.quantity;
      }
      continue;
    }
    if (entry.document.warehouseId !== warehouseId || !direction) continue;
    for (const line of entry.document.lines) {
      if (line.itemCode === itemCode) balance += direction * line.quantity;
    }
  }
  return round2(balance);
}

export function itemTotalBalance(entries: JEntry[], items: Item[], warehouses: Warehouse[], itemCode: string): number {
  return round2(warehouses.reduce((sum, warehouse) => sum + itemWarehouseBalance(entries, items, warehouses, itemCode, warehouse.id), 0));
}

export function lowStockItems(entries: JEntry[], items: Item[], warehouses: Warehouse[]) {
  return items.filter((item) => item.active !== false && itemTotalBalance(entries, items, warehouses, item.code) <= item.reorder);
}
