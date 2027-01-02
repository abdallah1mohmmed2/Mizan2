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
    if (entry.document.warehouseId !== warehouseId) continue;
    for (const line of entry.document.lines) {
      if (line.itemCode !== itemCode) continue;
      const lineDir = line.direction === "in" ? 1 : line.direction === "out" ? -1 : direction;
      if (!lineDir) continue;
      balance += lineDir * line.quantity;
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

export interface StockOpeningRow {
  code: string;
  name: string;
  unit: string;
  quantity: number;
  unitCost: number;
}

export function buildBatchStockOpeningEntry(input: {
  date: string;
  warehouseId: string;
  rows: StockOpeningRow[];
  currency?: CurCode;
  counterAccount?: string;
  description?: string;
}): { ok: true; entry: EntryInput; totalQty: number; totalValue: number } | { ok: false; error: string; errors: string[] } {
  const fail = (error: string) => ({ ok: false as const, error, errors: [error] });
  if (!input.rows.length) {
    return fail("أضف صنفاً واحداً على الأقل لتسجيل الأرصدة الافتتاحية للمخزون.");
  }
  const seen = new Set<string>();
  const docLines: NonNullable<EntryInput["document"]>["lines"] = [];
  let totalQty = 0;
  let totalValue = 0;

  for (const row of input.rows) {
    const code = row.code.trim().toUpperCase();
    if (!code) return fail("رمز الصنف مطلوب في كل سطر.");
    if (seen.has(code)) return fail(`الصنف ${code} مكرر في القائمة.`);
    if (!Number.isFinite(row.quantity) || row.quantity <= 0) {
      return fail(`كمية الصنف ${code} يجب أن تكون أكبر من صفر.`);
    }
    if (!Number.isFinite(row.unitCost) || row.unitCost <= 0) {
      return fail(`تكلفة الوحدة للصنف ${code} يجب أن تكون أكبر من صفر.`);
    }
    seen.add(code);
    const val = round2(row.quantity * row.unitCost);
    totalQty = round2(totalQty + row.quantity);
    totalValue = round2(totalValue + val);
    docLines.push({
      itemCode: code,
      itemName: row.name.trim() || code,
      unit: row.unit.trim() || "حبة",
      quantity: row.quantity,
      unitPrice: row.unitCost,
      lineTotal: val,
      costTotal: val,
    });
  }

  const counterAcc = input.counterAccount?.trim() || "3101";
  const desc = input.description?.trim() || `أرصدة افتتاحية للمخزون (${docLines.length} صنف)`;
  return {
    ok: true,
    totalQty,
    totalValue,
    entry: {
      date: input.date,
      desc,
      type: "opening",
      cur: input.currency ?? "YER",
      rate: 1,
      auto: true,
      openingKey: `stock-opening-batch:${input.warehouseId}:${Date.now()}`,
      lines: [
        { acc: "1131", dr: totalValue, cr: 0 },
        { acc: counterAcc, dr: 0, cr: totalValue },
      ],
      document: {
        kind: "stockIn",
        partyId: "",
        partyName: "رصيد مخزون افتتاحي",
        paidAmount: 0,
        dueAmount: 0,
        warehouseId: input.warehouseId,
        lines: docLines,
      },
    },
  };
}

export function getOpenedStockItemCodes(entries: JEntry[]): Set<string> {
  const opened = new Set<string>();
  for (const entry of entries) {
    if (entry.type !== "opening" || entry.status !== "posted" || entry.reversedBy) continue;
    if (entry.document?.kind !== "stockIn") continue;
    for (const line of entry.document.lines) {
      const code = line.itemCode.trim().toUpperCase();
      if (code) opened.add(code);
    }
  }
  return opened;
}

export function buildWarehouseBalanceMap(
  entries: JEntry[],
  items: Item[],
  warehouses: Warehouse[],
  warehouseId: string,
): Map<string, number> {
  const map = new Map<string, number>();
  const openingWarehouse = warehouses[0]?.id;
  for (const item of items) {
    map.set(item.code, warehouseId === openingWarehouse ? item.stock : 0);
  }
  for (const entry of entries) {
    if (entry.status !== "posted" || entry.reversedBy || !entry.document) continue;
    const kind = entry.document.kind;
    if (kind === "transfer") {
      for (const line of entry.document.lines) {
        if (!map.has(line.itemCode)) continue;
        if (entry.document.fromWarehouseId === warehouseId) {
          map.set(line.itemCode, (map.get(line.itemCode) ?? 0) - line.quantity);
        }
        if (entry.document.toWarehouseId === warehouseId) {
          map.set(line.itemCode, (map.get(line.itemCode) ?? 0) + line.quantity);
        }
      }
      continue;
    }
    const direction =
      kind === "purchase" || kind === "salesReturn" || kind === "stockIn"
        ? 1
        : kind === "sale" || kind === "purchaseReturn" || kind === "stockOut"
          ? -1
          : 0;
    if (entry.document.warehouseId !== warehouseId) continue;
    for (const line of entry.document.lines) {
      if (!map.has(line.itemCode)) continue;
      const lineDir = line.direction === "in" ? 1 : line.direction === "out" ? -1 : direction;
      if (!lineDir) continue;
      map.set(line.itemCode, (map.get(line.itemCode) ?? 0) + lineDir * line.quantity);
    }
  }
  for (const [code, val] of map.entries()) map.set(code, round2(val));
  return map;
}

export function buildTotalBalanceMap(
  entries: JEntry[],
  items: Item[],
  warehouses: Warehouse[],
): Map<string, number> {
  const total = new Map<string, number>();
  for (const item of items) total.set(item.code, item.stock);
  for (const entry of entries) {
    if (entry.status !== "posted" || entry.reversedBy || !entry.document) continue;
    const kind = entry.document.kind;
    if (kind === "transfer") continue;
    const direction =
      kind === "purchase" || kind === "salesReturn" || kind === "stockIn"
        ? 1
        : kind === "sale" || kind === "purchaseReturn" || kind === "stockOut"
          ? -1
          : 0;
    if (!warehouses.some((w) => w.id === entry.document?.warehouseId)) continue;
    for (const line of entry.document.lines) {
      if (!total.has(line.itemCode)) continue;
      const lineDir = line.direction === "in" ? 1 : line.direction === "out" ? -1 : direction;
      if (!lineDir) continue;
      total.set(line.itemCode, (total.get(line.itemCode) ?? 0) + lineDir * line.quantity);
    }
  }
  for (const [code, val] of total.entries()) total.set(code, round2(val));
  return total;
}
