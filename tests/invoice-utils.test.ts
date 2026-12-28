import test from "node:test";
import assert from "node:assert/strict";
import {
  buildInvoiceJournalLines,
  classifyInvoicePayStatus,
  computeInvoiceTotals,
  filterInvoiceRegister,
  summarizeInvoiceRegister,
} from "../src/lib/invoice-utils";
import type { JEntry } from "../src/lib/demo-data";

test("computeInvoiceTotals handles line discounts, invoice percent discount, tax, extra charges, and below-cost detection", () => {
  const calc = computeInvoiceTotals({
    kind: "sale",
    lines: [
      { itemCode: "I1", itemName: "زيت", unit: "حبة", quantity: 2, unitFactor: 1, unitPrice: 1000, discount: 100, unitCostBase: 1200 },
      { itemCode: "I2", itemName: "خدمة توصيل", unit: "خدمة", quantity: 1, unitFactor: 1, unitPrice: 500, discount: 0, isFree: true },
    ],
    invoiceDiscountValue: 10,
    invoiceDiscountType: "percent",
    taxRate: 15,
    extraCharges: 0,
    paidAmount: 1000,
    rate: 1,
  });

  // Line1: 2000 - 100 = 1900 (< cost 2400 -> below cost!)
  // Line2: 500
  // After line disc = 2400, inv disc 10% = 240, taxable = 2160
  // Tax 15% = 324, grandTotal = 2484
  assert.deepEqual(calc.lineTotals, [1900, 500]);
  assert.deepEqual(calc.belowCostLines, [0]);
  assert.equal(calc.invoiceDiscount, 240);
  assert.equal(calc.taxableBase, 2160);
  assert.equal(calc.taxAmount, 324);
  assert.equal(calc.grandTotal, 2484);
  assert.equal(calc.paidAmount, 1000);
  assert.equal(calc.dueAmount, 1484);

  const lines = buildInvoiceJournalLines({
    kind: "sale",
    calc,
    partyId: "P1",
    settlementAccount: "1101",
    includeCogs: true,
  });
  const dr = Math.round(lines.reduce((s, l) => s + l.dr, 0) * 100) / 100;
  const cr = Math.round(lines.reduce((s, l) => s + l.cr, 0) * 100) / 100;
  assert.equal(dr, cr);
});

test("computeInvoiceTotals & journal plan stay balanced for purchase with extra landed cost and VAT", () => {
  const calc = computeInvoiceTotals({
    kind: "purchase",
    lines: [{ itemCode: "I1", itemName: "دقيق", unit: "كيس", quantity: 10, unitFactor: 1, unitPrice: 5000, discount: 0 }],
    invoiceDiscountValue: 0,
    invoiceDiscountType: "amount",
    taxRate: 5,
    extraCharges: 2500,
    paidAmount: 20000,
    rate: 1,
  });
  // taxable=50000, tax=2500, extra=2500 => grandTotal=55000
  assert.equal(calc.grandTotal, 55000);
  assert.equal(calc.dueAmount, 35000);
  const lines = buildInvoiceJournalLines({
    kind: "purchase",
    calc,
    partyId: "S1",
    settlementAccount: "1101",
    includeCogs: false,
  });
  const dr = lines.reduce((s, l) => s + l.dr, 0);
  const cr = lines.reduce((s, l) => s + l.cr, 0);
  assert.equal(dr, 55000);
  assert.equal(cr, 55000);
});

test("filterInvoiceRegister and summarizeInvoiceRegister classify pay status, drafts, and currency accurately", () => {
  assert.equal(classifyInvoicePayStatus(100, 0), "paid");
  assert.equal(classifyInvoicePayStatus(40, 60), "partial");
  assert.equal(classifyInvoicePayStatus(0, 100), "unpaid");

  const entries: JEntry[] = [
    {
      id: "E1",
      no: "SI-00001",
      date: "2026-12-01",
      desc: "بيع",
      type: "sales",
      cur: "YER",
      rate: 1,
      status: "posted",
      auto: true,
      user: "أحمد",
      lines: [{ acc: "1101", dr: 5000, cr: 0 }, { acc: "4101", dr: 0, cr: 5000 }],
      document: { kind: "sale", partyId: "P1", partyName: "متجر النور", paidAmount: 5000, dueAmount: 0, lines: [] },
    },
    {
      id: "E2",
      no: "SI-00002",
      date: "2026-12-10",
      desc: "بيع جزئي",
      type: "sales",
      cur: "YER",
      rate: 1,
      status: "draft",
      auto: true,
      user: "أحمد",
      lines: [{ acc: "1101", dr: 2000, cr: 0 }, { acc: "1121", dr: 3000, cr: 0, party: "P1" }, { acc: "4101", dr: 0, cr: 5000 }],
      document: { kind: "sale", partyId: "P1", partyName: "متجر النور", paidAmount: 2000, dueAmount: 3000, lines: [] },
    },
  ];

  const partial = filterInvoiceRegister(entries, "sale", {
    search: "النور",
    cur: "YER",
    payStatus: "partial",
    entryStatus: "draft",
    from: "2026-12-01",
    to: "2026-12-31",
  });
  assert.equal(partial.length, 1);
  assert.equal(partial[0].id, "E2");

  const sum = summarizeInvoiceRegister(entries);
  assert.equal(sum.count, 2);
  assert.equal(sum.draftCount, 1);
  assert.equal(sum.paidBase, 5000);
  assert.equal(sum.dueBase, 0);
});
