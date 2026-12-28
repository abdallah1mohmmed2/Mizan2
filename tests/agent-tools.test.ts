import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  executeAgentToolCall,
  executeDraftSaleInvoice,
  executeSearchCustomer,
  executeSearchProducts,
  normalizeArabicText,
  recalculateDraftInvoice,
  type AgentToolContext,
} from "../src/services/ai/agentTools";
import type { Item, JEntry, Party, Warehouse } from "../src/lib/demo-data";

const WAREHOUSES: Warehouse[] = [
  { id: "WH-MAIN", name: "المستودع الرئيسي", location: "صنعاء", active: true },
  { id: "WH-2", name: "مستودع عدن", location: "عدن", active: true },
];

const PARTIES: Party[] = [
  {
    id: "C-42",
    name: "محمد أحمد الحداد",
    kind: "customer",
    phone: "777123456",
    city: "صنعاء",
    limit: 5000,
    active: true,
  },
  {
    id: "C-99",
    name: "عميل موقوف",
    kind: "customer",
    phone: "777000000",
    city: "تعز",
    limit: 1000,
    active: false,
  },
  {
    id: "S-01",
    name: "مورد محمد أحمد",
    kind: "supplier",
    phone: "733111222",
    city: "صنعاء",
    limit: 0,
    active: true,
  },
];

const ITEMS: Item[] = [
  {
    code: "JUICE-1",
    barcode: "2000000000012",
    name: "عصير مانجو 1 لتر",
    unit: "علبة",
    cost: 300,
    price: 500,
    stock: 20,
    reorder: 5,
    sold: 0,
    prevSold: 0,
    active: true,
  },
  {
    code: "JUICE-2",
    barcode: "2000000000029",
    name: "عصير برتقال طبيعي",
    unit: "علبة",
    cost: 250,
    price: 400,
    stock: 3,
    reorder: 5,
    sold: 0,
    prevSold: 0,
    active: true,
  },
  {
    code: "MILK-1",
    barcode: "2000000000036",
    name: "حليب طويل الأجل",
    unit: "كرتون",
    cost: 1200,
    price: 1500,
    stock: 10,
    reorder: 2,
    sold: 0,
    prevSold: 0,
    active: true,
  },
  {
    code: "WATER-1",
    barcode: "2000000000043",
    name: "ماء معدني صغير",
    unit: "كرتون",
    cost: 800,
    price: 1000,
    stock: 50,
    reorder: 5,
    sold: 0,
    prevSold: 0,
    active: true,
  },
];

const ENTRIES: JEntry[] = [
  {
    id: "E-1",
    no: "JE-0001",
    date: "2026-05-01",
    type: "sales",
    status: "posted",
    cur: "YER",
    rate: 1,
    desc: "فاتورة آجل سابقة",
    auto: true,
    user: "النظام",
    lines: [
      { acc: "1121", dr: 2000, cr: 0, party: "C-42" },
      { acc: "4101", dr: 0, cr: 2000 },
    ],
    document: {
      kind: "sale",
      partyId: "C-42",
      partyName: "محمد أحمد الحداد",
      paidAmount: 0,
      dueAmount: 2000,
      warehouseId: "WH-MAIN",
      lines: [
        {
          itemCode: "JUICE-1",
          itemName: "عصير مانجو 1 لتر",
          unit: "علبة",
          quantity: 4,
          unitPrice: 500,
          lineTotal: 2000,
          costTotal: 1200,
        },
      ],
    },
  },
];

const BASE_CTX: AgentToolContext = {
  parties: PARTIES,
  items: ITEMS,
  entries: ENTRIES,
  warehouses: WAREHOUSES,
  warehouseId: "WH-MAIN",
  itemMeta: {
    "JUICE-1": { category: "مشروبات" },
    "JUICE-2": { category: "مشروبات" },
    "MILK-1": { category: "ألبان" },
    "WATER-1": { category: "مشروبات" },
  },
  defaultTaxRate: 0,
};

describe("AI Sales Agent local tools", () => {
  it("normalizes Arabic spelling variants reliably", () => {
    assert.equal(normalizeArabicText("أحمد إسلام آية"), "احمد اسلام ايه");
    assert.equal(normalizeArabicText("مُحَمَّدٌ على"), "محمد علي");
  });

  it("finds active customers only, ignores suppliers, and computes live balance & credit", () => {
    const res = executeSearchCustomer("محمد احمد", BASE_CTX);
    assert.equal(res.totalFound, 1);
    assert.equal(res.matches[0]?.id, "C-42");
    assert.equal(res.matches[0]?.balance, 2000);
    assert.equal(res.matches[0]?.limit, 5000);
    assert.equal(res.matches[0]?.availableCredit, 3000);

    const inactiveRes = executeSearchCustomer("موقوف", BASE_CTX);
    assert.equal(inactiveRes.totalFound, 0);
  });

  it("searches multiple products with exact prices and live warehouse stock", () => {
    const res = executeSearchProducts(["عصير", "حليب", "ماء"], BASE_CTX);
    assert.equal(res.results.length, 3);
    // JUICE-1 started at 20, sold 4 in JE-0001 -> 16 available
    const mango = res.results[0].matches.find((m) => m.code === "JUICE-1");
    assert.ok(mango);
    assert.equal(mango.price, 500);
    assert.equal(mango.stock, 16);
    assert.equal(res.results[0].matches.length, 2);
    assert.equal(res.results[1].matches[0]?.code, "MILK-1");
    assert.equal(res.results[2].matches[0]?.code, "WATER-1");
  });

  it("calculates draft invoice totals programmatically and rejects split payment mode", () => {
    const splitRes = executeDraftSaleInvoice(
      {
        customerId: "C-42",
        paymentType: "split",
        items: [{ productCode: "JUICE-1", quantity: 2 }],
      },
      BASE_CTX,
    );
    assert.equal(splitRes.output.ok, false);

    const cashRes = executeDraftSaleInvoice(
      {
        customerId: "C-42",
        paymentType: "cash",
        items: [
          { productCode: "JUICE-1", quantity: 2 },
          { productCode: "JUICE-1", quantity: 1 }, // merged -> 3 * 500 = 1500
          { productCode: "MILK-1", quantity: 1 }, // 1 * 1500 = 1500
        ],
      },
      { ...BASE_CTX, defaultTaxRate: 10 },
    );
    assert.equal(cashRes.output.ok, true);
    assert.ok(cashRes.draftInvoice);
    assert.equal(cashRes.draftInvoice.subtotal, 3000);
    assert.equal(cashRes.draftInvoice.taxAmount, 300);
    assert.equal(cashRes.draftInvoice.total, 3300);
    assert.equal(cashRes.draftInvoice.paidAmount, 3300);
    assert.equal(cashRes.draftInvoice.dueAmount, 0);
  });

  it("flags stock shortages and credit limit overruns on credit draft invoices", () => {
    const creditRes = executeDraftSaleInvoice(
      {
        customerId: "C-42",
        paymentType: "credit",
        paidAmount: 500,
        items: [
          { productCode: "JUICE-2", quantity: 5 }, // only 3 in stock -> warning, 2000
          { productCode: "WATER-1", quantity: 2 }, // 2000
        ],
      },
      BASE_CTX,
    );
    assert.equal(creditRes.output.ok, true);
    const d = creditRes.draftInvoice!;
    assert.equal(d.total, 4000);
    assert.equal(d.paidAmount, 500);
    assert.equal(d.dueAmount, 3500);
    // balance 2000 + due 3500 = 5500 > limit 5000
    assert.ok(d.lines[0]?.stockWarning);
    assert.equal(d.warnings.length, 2);
  });

  it("requires customer for credit sales and handles recalculations cleanly", () => {
    const noCust = executeDraftSaleInvoice(
      {
        paymentType: "credit",
        items: [{ productCode: "WATER-1", quantity: 1 }],
      },
      BASE_CTX,
    );
    assert.equal(noCust.output.ok, false);

    const drafted = executeAgentToolCall(
      "draft_sale_invoice",
      {
        customerId: "C-42",
        paymentType: "cash",
        items: [{ productCode: "WATER-1", quantity: 2 }],
      },
      BASE_CTX,
    ).draftInvoice!;
    assert.equal(drafted.total, 2000);

    const updated = recalculateDraftInvoice(
      {
        ...drafted,
        paymentType: "credit",
        paidAmount: 700,
        lines: [{ ...drafted.lines[0], quantity: 3 }],
      },
      BASE_CTX,
    );
    assert.equal(updated.total, 3000);
    assert.equal(updated.paidAmount, 700);
    assert.equal(updated.dueAmount, 2300);
    assert.equal(updated.warnings.length, 0);
  });
});
