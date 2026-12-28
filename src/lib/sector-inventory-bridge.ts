import type { Item } from "./demo-data";
import { round2 } from "./format";

export interface StockMoveRequest {
  code?: string;
  name?: string;
  /** Positive adds to stock (e.g. disassembly output / scrap receipt), negative deducts (sale / consumption / waste). */
  delta: number;
  label?: string;
}

export interface ComputedStockUpdate {
  code: string;
  name: string;
  unit: string;
  prevStock: number;
  delta: number;
  nextStock: number;
  clamped: boolean;
  costImpact: number;
  label?: string;
  itemPayload: Omit<Item, "sold" | "prevSold">;
}

export interface StockBatchPlan {
  updates: ComputedStockUpdate[];
  unmatched: string[];
  summaryAr: string;
}

function normalize(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, " ");
}

function roundQty(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** Finds an active inventory item by exact code first, then exact name, then unique substring match. */
export function findMatchingInventoryItem(
  items: Item[],
  query: { code?: string; name?: string },
): Item | null {
  const active = items.filter((it) => it.active !== false);
  const code = (query.code ?? "").trim().toUpperCase();
  if (code) {
    const byCode = active.find((it) => it.code.trim().toUpperCase() === code);
    if (byCode) return byCode;
  }
  const name = normalize(query.name ?? "");
  if (!name) return null;
  const exact = active.find((it) => normalize(it.name) === name);
  if (exact) return exact;
  const partial = active.filter(
    (it) => normalize(it.name).includes(name) || (name.length >= 4 && name.includes(normalize(it.name))),
  );
  return partial.length === 1 ? partial[0] : null;
}

/** Computes a safe, non-negative stock adjustment payload compatible with `useApp().updateItem`. */
export function computeStockUpdate(
  item: Item,
  delta: number,
  label?: string,
): ComputedStockUpdate {
  const prevStock = roundQty(Math.max(0, Number(item.stock) || 0));
  const rawDelta = roundQty(Number(delta) || 0);
  const rawNext = roundQty(prevStock + rawDelta);
  const clamped = rawNext < 0;
  const nextStock = clamped ? 0 : rawNext;
  const effectiveDelta = roundQty(nextStock - prevStock);
  const costImpact = round2(Math.abs(effectiveDelta) * (Number(item.cost) || 0));
  const { sold: _sold, prevSold: _prevSold, ...rest } = item;
  void _sold;
  void _prevSold;
  return {
    code: item.code,
    name: item.name,
    unit: item.unit,
    prevStock,
    delta: effectiveDelta,
    nextStock,
    clamped,
    costImpact,
    label,
    itemPayload: {
      ...rest,
      stock: nextStock,
    },
  };
}

/** Plans a batch of stock updates across matched inventory items, accumulating deltas per item code safely. */
export function planSectorStockBatch(
  items: Item[],
  moves: StockMoveRequest[],
): StockBatchPlan {
  const working = new Map<string, Item>(items.map((it) => [it.code, { ...it }]));
  const latestByCode = new Map<string, ComputedStockUpdate>();
  const unmatched: string[] = [];

  for (const m of moves) {
    const qtyDelta = roundQty(Number(m.delta) || 0);
    if (qtyDelta === 0) continue;
    const match = findMatchingInventoryItem(Array.from(working.values()), { code: m.code, name: m.name });
    if (!match) {
      unmatched.push(m.name?.trim() || m.code?.trim() || "صنف غير معروف");
      continue;
    }
    const upd = computeStockUpdate(match, qtyDelta, m.label);
    working.set(match.code, { ...match, stock: upd.nextStock });
    const prev = latestByCode.get(match.code);
    if (prev) {
      latestByCode.set(match.code, {
        ...upd,
        prevStock: prev.prevStock,
        delta: roundQty(upd.nextStock - prev.prevStock),
        clamped: prev.clamped || upd.clamped,
        costImpact: round2(prev.costImpact + upd.costImpact),
      });
    } else {
      latestByCode.set(match.code, upd);
    }
  }

  const updates = Array.from(latestByCode.values());
  const parts = updates.map((u) => {
    const sign = u.delta >= 0 ? "+" : "";
    return `${u.name} (${sign}${u.delta} ${u.unit} ← ${u.nextStock})`;
  });
  return {
    updates,
    unmatched,
    summaryAr: parts.join("، "),
  };
}

/** Executes planned stock adjustments via `useApp().updateItem`. */
export function applySectorStockMoves(
  items: Item[],
  updateItem: (code: string, item: Omit<Item, "sold" | "prevSold">) => { ok: boolean; error?: string },
  moves: StockMoveRequest[],
): { updatedCount: number; unmatched: string[]; errors: string[]; summaryAr: string } {
  const plan = planSectorStockBatch(items, moves);
  const errors: string[] = [];
  let updatedCount = 0;

  for (const upd of plan.updates) {
    const res = updateItem(upd.code, upd.itemPayload);
    if (res.ok) {
      updatedCount += 1;
    } else {
      errors.push(res.error || `تعذر تحديث رصيد ${upd.name}`);
    }
  }

  return {
    updatedCount,
    unmatched: plan.unmatched,
    errors,
    summaryAr: plan.summaryAr,
  };
}
