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

export interface StockOpeningRow {
  code: string;
  name: string;
  unit: string;
  quantity: number;
  unitCost: number;
}

/** Returns uppercase item codes that already have a posted, non-reversed stock opening entry. */
export function getOpenedStockItemCodes(entries: JEntry[]): Set<string> {
  const opened = new Set<string>();
  for (const entry of entries) {
    if (entry.type !== "opening" || entry.status !== "posted" || entry.reversedBy) continue;
    if (entry.document?.kind !== "stockIn") continue;
    for (const line of entry.document.lines) {
      if (line.itemCode) opened.add(line.itemCode.trim().toUpperCase());
    }
  }
  return opened;
}

/** Builds a single balanced opening journal entry + stockIn document for multiple items. */
export function buildBatchStockOpeningEntry(input: {
  date: string;
  warehouseId: string;
  currency?: CurCode;
  counterAccount?: string;
  description?: string;
  rows: StockOpeningRow[];
}): { ok: true; entry: EntryInput; totalValue: number; totalQty: number } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !Number.isFinite(Date.parse(`${input.date}T00:00:00Z`))) {
    errors.push("تاريخ الأرصدة الافتتاحية غير صالح.");
  }
  if (!input.warehouseId.trim()) errors.push("اختر مستودع الأرصدة الافتتاحية.");
  if (input.rows.length === 0) errors.push("أضف صنفاً واحداً على الأقل.");

  const seen = new Set<string>();
  const docLines: NonNullable<EntryInput["document"]>["lines"] = [];
  let totalValue = 0;
  let totalQty = 0;

  input.rows.forEach((row, idx) => {
    const code = row.code.trim().toUpperCase();
    const label = row.name.trim() || code || `سطر ${idx + 1}`;
    if (!code) {
      errors.push(`اختر الصنف في السطر ${idx + 1}.`);
      return;
    }
    if (seen.has(code)) {
      errors.push(`الصنف «${label}» مكرر في القائمة.`);
      return;
    }
    seen.add(code);
    if (!Number.isFinite(row.quantity) || row.quantity <= 0) {
      errors.push(`كمية الصنف «${label}» يجب أن تكون أكبر من صفر.`);
      return;
    }
    if (!Number.isFinite(row.unitCost) || row.unitCost <= 0) {
      errors.push(`تكلفة الوحدة للصنف «${label}» يجب أن تكون أكبر من صفر.`);
      return;
    }
    const lineValue = round2(row.quantity * row.unitCost);
    totalValue = round2(totalValue + lineValue);
    totalQty = round2(totalQty + row.quantity);
    docLines.push({
      itemCode: code,
      itemName: row.name.trim(),
      unit: row.unit.trim() || "قطعة",
      quantity: row.quantity,
      unitPrice: row.unitCost,
      lineTotal: lineValue,
      costTotal: lineValue,
    });
  });

  if (errors.length > 0) return { ok: false, errors };
  if (totalValue <= 0) return { ok: false, errors: ["إجمالي قيمة المخزون الافتتاحي يجب أن يكون أكبر من صفر."] };

  const counterAcc = (input.counterAccount || "3101").trim();
  const sortedCodes = Array.from(seen).sort().join(",");
  return {
    ok: true,
    totalValue,
    totalQty,
    entry: {
      date: input.date,
      desc: input.description?.trim() || `أرصدة افتتاحية للأصناف (${docLines.length})`,
      type: "opening",
      cur: input.currency ?? "YER",
      rate: 1,
      auto: true,
      openingKey: `stock-opening-batch:${input.date}:${input.warehouseId}:${sortedCodes}`,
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

/** Precomputes item balances for a single warehouse in O(items + entries). */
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
      const fromMatch = entry.document.fromWarehouseId === warehouseId;
      const toMatch = entry.document.toWarehouseId === warehouseId;
      if (!fromMatch && !toMatch) continue;
      for (const line of entry.document.lines) {
        const cur = map.get(line.itemCode);
        if (cur === undefined) continue;
        let next = cur;
        if (fromMatch) next -= line.quantity;
        if (toMatch) next += line.quantity;
        map.set(line.itemCode, next);
      }
      continue;
    }
    if (entry.document.warehouseId !== warehouseId) continue;
    const direction = kind === "purchase" || kind === "salesReturn" || kind === "stockIn" ? 1
      : kind === "sale" || kind === "purchaseReturn" || kind === "stockOut" ? -1 : 0;
    if (!direction) continue;
    for (const line of entry.document.lines) {
      const cur = map.get(line.itemCode);
      if (cur === undefined) continue;
      map.set(line.itemCode, cur + direction * line.quantity);
    }
  }
  for (const [code, bal] of map) {
    map.set(code, round2(bal));
  }
  return map;
}

/** Precomputes total item balances across all warehouses in O(items + entries). */
export function buildTotalBalanceMap(
  entries: JEntry[],
  items: Item[],
  warehouses: Warehouse[],
): Map<string, number> {
  const map = new Map<string, number>();
  const knownWh = new Set(warehouses.map((w) => w.id));
  for (const item of items) {
    map.set(item.code, warehouses.length > 0 ? item.stock : 0);
  }
  for (const entry of entries) {
    if (entry.status !== "posted" || entry.reversedBy || !entry.document) continue;
    const kind = entry.document.kind;
    if (kind === "transfer") {
      const fromKnown = Boolean(entry.document.fromWarehouseId && knownWh.has(entry.document.fromWarehouseId));
      const toKnown = Boolean(entry.document.toWarehouseId && knownWh.has(entry.document.toWarehouseId));
      if (fromKnown === toKnown) continue;
      const delta = toKnown ? 1 : -1;
      for (const line of entry.document.lines) {
        const cur = map.get(line.itemCode);
        if (cur === undefined) continue;
        map.set(line.itemCode, cur + delta * line.quantity);
      }
      continue;
    }
    if (!entry.document.warehouseId || !knownWh.has(entry.document.warehouseId)) continue;
    const direction = kind === "purchase" || kind === "salesReturn" || kind === "stockIn" ? 1
      : kind === "sale" || kind === "purchaseReturn" || kind === "stockOut" ? -1 : 0;
    if (!direction) continue;
    for (const line of entry.document.lines) {
      const cur = map.get(line.itemCode);
      if (cur === undefined) continue;
      map.set(line.itemCode, cur + direction * line.quantity);
    }
  }
  for (const [code, bal] of map) {
    map.set(code, round2(bal));
  }
  return map;
}

export function lowStockItems(entries: JEntry[], items: Item[], warehouses: Warehouse[]) {
  const totals = buildTotalBalanceMap(entries, items, warehouses);
  return items.filter((item) => item.active !== false && (totals.get(item.code) ?? 0) <= item.reorder);
}
