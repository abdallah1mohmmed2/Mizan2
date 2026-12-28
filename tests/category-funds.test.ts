import test from "node:test";
import assert from "node:assert/strict";
import {
  allocateAmountByWeights,
  buildDailyCashSummary,
  defaultFundName,
  nextCashAccountCode,
} from "../src/lib/category-funds";
import type { Account, Item, JEntry } from "../src/lib/demo-data";

const baseAccounts: Account[] = [
  { code: "1", name: "الأصول", type: "asset", leaf: false },
  { code: "11", name: "الأصول المتداولة", type: "asset", parent: "1", leaf: false },
  { code: "1101", name: "الصندوق الرئيسي", type: "asset", parent: "11", leaf: true, role: "cash", cur: "YER" },
  { code: "1102", name: "صندوق فرع عدن", type: "asset", parent: "11", leaf: true, role: "cash", cur: "YER" },
  { code: "111", name: "البنوك", type: "asset", parent: "11", leaf: false },
  { code: "1121", name: "العملاء", type: "asset", parent: "11", leaf: true, role: "ar" },
  { code: "1131", name: "المخزون", type: "asset", parent: "11", leaf: true, role: "inventory" },
  { code: "4101", name: "المبيعات", type: "revenue", parent: "41", leaf: true, role: "sales" },
];

test("defaultFundName prefixes category cleanly without duplication", () => {
  assert.equal(defaultFundName("مشروبات"), "صندوق مشروبات");
  assert.equal(defaultFundName("صندوق منظفات"), "صندوق منظفات");
  assert.equal(defaultFundName(""), "صندوق عام");
});

test("nextCashAccountCode skips existing codes and avoids 111/1121/1131", () => {
  assert.equal(nextCashAccountCode(baseAccounts), "1103");
  const full = [
    ...baseAccounts,
    ...["1103", "1104", "1105", "1106", "1107", "1108", "1109"].map((code) => ({
      code, name: `صندوق ${code}`, type: "asset" as const, parent: "11", leaf: true, role: "cash" as const, cur: "YER" as const,
    })),
  ];
  assert.equal(nextCashAccountCode(full), "1141");
});

test("allocateAmountByWeights splits discount/tax proportionally and sums exactly", () => {
  const split = allocateAmountByWeights(100, [
    { key: "1103", weight: 1 },
    { key: "1104", weight: 1 },
    { key: "1105", weight: 1 },
  ]);
  const sum = split.reduce((s, r) => s + r.amount, 0);
  assert.equal(Number(sum.toFixed(2)), 100);
  assert.deepEqual(split, [
    { key: "1103", amount: 33.34 },
    { key: "1104", amount: 33.33 },
    { key: "1105", amount: 33.33 },
  ]);
});

test("buildDailyCashSummary aggregates cash inflows per fund for selected date only", () => {
  const accounts: Account[] = [
    ...baseAccounts,
    { code: "1103", name: "صندوق مشروبات", type: "asset", parent: "11", leaf: true, role: "cash", cur: "YER" },
    { code: "1104", name: "صندوق منظفات", type: "asset", parent: "11", leaf: true, role: "cash", cur: "YER" },
  ];
  const items: Item[] = [
    { code: "IT-1", barcode: "", name: "عصير", unit: "حبة", cost: 300, price: 500, stock: 10, reorder: 1, sold: 0, prevSold: 0 },
    { code: "IT-2", barcode: "", name: "صابون", unit: "حبة", cost: 600, price: 1000, stock: 10, reorder: 1, sold: 0, prevSold: 0 },
  ];
  const itemMeta = {
    "IT-1": { category: "مشروبات" },
    "IT-2": { category: "منظفات" },
  };
  const categoryFundMap = {
    "مشروبات": "1103",
    "منظفات": "1104",
  };
  const entries: JEntry[] = [
    {
      id: "e1",
      no: "JV-00001",
      date: "2026-12-25",
      desc: "بيع نقدي",
      type: "sales",
      status: "posted",
      cur: "YER",
      rate: 1,
      auto: true,
      user: "test",
      lines: [
        { acc: "1103", dr: 500, cr: 0 },
        { acc: "1104", dr: 1000, cr: 0 },
        { acc: "4101", dr: 0, cr: 1500 },
      ],
      document: {
        kind: "sale",
        partyId: "",
        partyName: "عميل نقدي (POS)",
        paidAmount: 1500,
        dueAmount: 0,
        subtotal: 1500,
        discountTotal: 0,
        taxRate: 0,
        taxAmount: 0,
        lines: [
          { itemCode: "IT-1", itemName: "عصير", unit: "حبة", quantity: 1, unitPrice: 500, lineTotal: 500, costTotal: 300 },
          { itemCode: "IT-2", itemName: "صابون", unit: "حبة", quantity: 1, unitPrice: 1000, lineTotal: 1000, costTotal: 600 },
        ],
      },
    },
    {
      id: "e2",
      no: "JV-00002",
      date: "2026-12-24",
      desc: "بيع يوم سابق",
      type: "sales",
      status: "posted",
      cur: "YER",
      rate: 1,
      auto: true,
      user: "test",
      lines: [
        { acc: "1103", dr: 999, cr: 0 },
        { acc: "4101", dr: 0, cr: 999 },
      ],
    },
    {
      id: "e3",
      no: "JV-00003",
      date: "2026-12-25",
      desc: "بيع آجل",
      type: "sales",
      status: "posted",
      cur: "YER",
      rate: 1,
      auto: true,
      user: "test",
      lines: [
        { acc: "1121", dr: 400, cr: 0, party: "p1" },
        { acc: "4101", dr: 0, cr: 400 },
      ],
      document: {
        kind: "sale",
        partyId: "p1",
        partyName: "أحمد",
        paidAmount: 0,
        dueAmount: 400,
        subtotal: 400,
        discountTotal: 0,
        taxRate: 0,
        taxAmount: 0,
        lines: [
          { itemCode: "IT-1", itemName: "عصير", unit: "حبة", quantity: 1, unitPrice: 400, lineTotal: 400, costTotal: 300 },
        ],
      },
    },
  ];

  const summary = buildDailyCashSummary({
    entries,
    date: "2026-12-25",
    accounts,
    items,
    itemMeta,
    categoryFundMap,
    categories: ["مشروبات", "منظفات"],
    baseCurrency: "YER",
  });

  assert.equal(summary.totalSalesIn, 1500);
  assert.equal(summary.totalCashSaleItems, 2);
  assert.equal(summary.funds.find((f) => f.accountCode === "1103")?.salesIn, 500);
  assert.equal(summary.funds.find((f) => f.accountCode === "1104")?.salesIn, 1000);
  assert.equal(summary.funds.find((f) => f.accountCode === "1101")?.salesIn, 0);
});
