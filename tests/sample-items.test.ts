import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_WAREHOUSES } from "../src/lib/demo-data";
import { buildBatchStockOpeningEntry, buildTotalBalanceMap, buildWarehouseBalanceMap, itemWarehouseBalance } from "../src/lib/inventory";
import { DEFAULT_ITEM_CATEGORIES } from "../src/lib/items-pos-store";
import { buildSampleItemsBatch, SAMPLE_ITEM_PREFIX } from "../src/lib/sample-items";
import { entryTotals } from "../src/lib/accounting";

test("buildSampleItemsBatch generates 1,000 unique items evenly distributed across all categories", () => {
  const categories = [...DEFAULT_ITEM_CATEGORIES, "مخبوزات"];
  const batch = buildSampleItemsBatch({ count: 1000, categories });

  assert.equal(batch.items.length, 1000);
  assert.equal(batch.stockRows.length, 1000);
  assert.equal(new Set(batch.items.map((i) => i.code)).size, 1000);
  assert.equal(new Set(batch.items.map((i) => i.barcode)).size, 1000);
  assert.ok(batch.items.every((i) => i.code.startsWith(SAMPLE_ITEM_PREFIX)));
  assert.ok(batch.items.every((i) => i.barcode.length === 13 && i.price > i.cost));

  const perCat = new Map<string, number>();
  for (const item of batch.items) {
    const cat = batch.metaPatch[item.code]?.category ?? "";
    perCat.set(cat, (perCat.get(cat) ?? 0) + 1);
  }
  assert.equal(perCat.size, categories.length);
  for (const cat of categories) {
    assert.equal(perCat.get(cat), 125, `Expected 125 items in ${cat}`);
  }

  const opening = buildBatchStockOpeningEntry({
    date: "2026-12-25",
    warehouseId: DEFAULT_WAREHOUSES[0].id,
    rows: batch.stockRows,
  });
  assert.equal(opening.ok, true);
  if (!opening.ok) return;
  assert.equal(entryTotals(opening.entry.lines).diff, 0);
});

test("buildWarehouseBalanceMap and buildTotalBalanceMap match itemWarehouseBalance", () => {
  const batch = buildSampleItemsBatch({ count: 20, categories: ["عام", "مشروبات"] });
  const items = batch.items.map((it) => ({ ...it, sold: 0, prevSold: 0 }));
  const opening = buildBatchStockOpeningEntry({
    date: "2026-12-25",
    warehouseId: DEFAULT_WAREHOUSES[0].id,
    rows: batch.stockRows,
  });
  assert.equal(opening.ok, true);
  if (!opening.ok) return;

  const entry = {
    ...opening.entry,
    id: "E1",
    no: "OPN-0001",
    status: "posted" as const,
    user: "test",
  };
  const whMap = buildWarehouseBalanceMap([entry], items, DEFAULT_WAREHOUSES, DEFAULT_WAREHOUSES[0].id);
  const totalMap = buildTotalBalanceMap([entry], items, DEFAULT_WAREHOUSES);

  for (const item of items) {
    const expected = itemWarehouseBalance([entry], items, DEFAULT_WAREHOUSES, item.code, DEFAULT_WAREHOUSES[0].id);
    assert.equal(whMap.get(item.code), expected);
    assert.equal(totalMap.get(item.code), expected);
  }
});
