import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBatchStockOpeningEntry,
  getOpenedStockItemCodes,
  itemWarehouseBalance,
} from "../src/lib/inventory";
import type { Item, JEntry, Warehouse } from "../src/lib/demo-data";

const WH: Warehouse[] = [{ id: "WH-1", name: "الرئيسي", location: "", active: true }];
const ITEMS: Item[] = [
  { code: "IT-1", barcode: "", name: "سكر", unit: "كيس", cost: 100, price: 150, stock: 0, reorder: 1, sold: 0, prevSold: 0, active: true },
  { code: "IT-2", barcode: "", name: "أرز", unit: "كيس", cost: 200, price: 260, stock: 0, reorder: 1, sold: 0, prevSold: 0, active: true },
];

test("buildBatchStockOpeningEntry builds a balanced compound entry matching itemWarehouseBalance", () => {
  const res = buildBatchStockOpeningEntry({
    date: "2026-01-01",
    warehouseId: "WH-1",
    currency: "YER",
    counterAccount: "3101",
    rows: [
      { code: "it-1", name: "سكر", unit: "كيس", quantity: 10, unitCost: 100 },
      { code: "IT-2", name: "أرز", unit: "كيس", quantity: 5, unitCost: 200 },
    ],
  });
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.totalQty, 15);
  assert.equal(res.totalValue, 2000);
  assert.deepEqual(res.entry.lines, [
    { acc: "1131", dr: 2000, cr: 0 },
    { acc: "3101", dr: 0, cr: 2000 },
  ]);
  assert.equal(res.entry.document?.kind, "stockIn");
  assert.equal(res.entry.document?.lines.length, 2);

  const posted: JEntry = {
    id: "E1",
    no: "OP-1",
    date: res.entry.date,
    desc: res.entry.desc,
    type: res.entry.type,
    cur: res.entry.cur,
    rate: res.entry.rate,
    lines: res.entry.lines,
    status: "posted",
    auto: true,
    user: "tester",
    openingKey: res.entry.openingKey,
    document: res.entry.document,
  };
  assert.equal(itemWarehouseBalance([posted], ITEMS, WH, "IT-1", "WH-1"), 10);
  assert.equal(itemWarehouseBalance([posted], ITEMS, WH, "IT-2", "WH-1"), 5);
});

test("buildBatchStockOpeningEntry rejects duplicate items, invalid quantities/costs, and empty rows", () => {
  assert.equal(buildBatchStockOpeningEntry({ date: "2026-01-01", warehouseId: "WH-1", rows: [] }).ok, false);
  assert.equal(
    buildBatchStockOpeningEntry({
      date: "2026-01-01",
      warehouseId: "WH-1",
      rows: [
        { code: "IT-1", name: "سكر", unit: "كيس", quantity: 2, unitCost: 100 },
        { code: "it-1", name: "سكر", unit: "كيس", quantity: 3, unitCost: 100 },
      ],
    }).ok,
    false,
  );
  assert.equal(
    buildBatchStockOpeningEntry({
      date: "2026-01-01",
      warehouseId: "WH-1",
      rows: [{ code: "IT-1", name: "سكر", unit: "كيس", quantity: 0, unitCost: 100 }],
    }).ok,
    false,
  );
  assert.equal(
    buildBatchStockOpeningEntry({
      date: "2026-01-01",
      warehouseId: "WH-1",
      rows: [{ code: "IT-1", name: "سكر", unit: "كيس", quantity: 2, unitCost: 0 }],
    }).ok,
    false,
  );
});

test("getOpenedStockItemCodes tracks posted non-reversed stock opening entries only", () => {
  const entries: JEntry[] = [
    {
      id: "E1", no: "OP-1", date: "2026-01-01", desc: "", type: "opening", cur: "YER", rate: 1,
      status: "posted", auto: true, user: "u", lines: [],
      document: { kind: "stockIn", partyId: "", partyName: "", paidAmount: 0, dueAmount: 0, warehouseId: "WH-1", lines: [{ itemCode: "it-1", itemName: "سكر", unit: "كيس", quantity: 10, unitPrice: 100, lineTotal: 1000 }] },
    },
    {
      id: "E2", no: "OP-2", date: "2026-01-01", desc: "", type: "opening", cur: "YER", rate: 1,
      status: "posted", reversedBy: "E3", auto: true, user: "u", lines: [],
      document: { kind: "stockIn", partyId: "", partyName: "", paidAmount: 0, dueAmount: 0, warehouseId: "WH-1", lines: [{ itemCode: "IT-2", itemName: "أرز", unit: "كيس", quantity: 5, unitPrice: 200, lineTotal: 1000 }] },
    },
    {
      id: "E4", no: "OP-3", date: "2026-01-01", desc: "", type: "opening", cur: "YER", rate: 1,
      status: "draft", auto: true, user: "u", lines: [],
      document: { kind: "stockIn", partyId: "", partyName: "", paidAmount: 0, dueAmount: 0, warehouseId: "WH-1", lines: [{ itemCode: "IT-3", itemName: "زيت", unit: "علبة", quantity: 4, unitPrice: 300, lineTotal: 1200 }] },
    },
  ];
  const codes = getOpenedStockItemCodes(entries);
  assert.deepEqual(Array.from(codes), ["IT-1"]);
});
