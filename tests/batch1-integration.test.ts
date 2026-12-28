import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateEntry } from "../src/lib/accounting";
import type { Item } from "../src/lib/demo-data";
import {
  buildDoctorRevenueEntryInput,
  buildInsuranceSaleEntryInput,
} from "../src/lib/healthcare-ops";
import { buildSalonInvoiceEntryInput } from "../src/lib/fashion-ops";
import { buildRepairEntryInput } from "../src/lib/tech-ops";
import {
  buildAuctionSettlementEntryInput,
  buildSeasonalPaymentEntryInput,
} from "../src/lib/agri-ops";
import { buildQatCycleEntryInput } from "../src/lib/retail-food-ops";
import {
  createArchivedPrintDoc,
  filterArchivedPrintDocs,
} from "../src/lib/print-archive";
import {
  applySectorStockMoves,
  findMatchingInventoryItem,
  planSectorStockBatch,
} from "../src/lib/sector-inventory-bridge";

const SAMPLE_ITEMS: Item[] = [
  { code: "ITM-1", barcode: "1001", name: "إسمنت بورتلاندي 50 كجم", unit: "كيس", cost: 4000, price: 4800, stock: 100, reorder: 10, sold: 0, prevSold: 0, active: true },
  { code: "ITM-2", barcode: "1002", name: "فلتر زيت تويوتا", unit: "حبة", cost: 1500, price: 2500, stock: 5, reorder: 2, sold: 0, prevSold: 0, active: true },
  { code: "ITM-3", barcode: "1003", name: "طقم أواني 12 قطعة", unit: "طقم", cost: 18000, price: 24000, stock: 3, reorder: 1, sold: 0, prevSold: 0, active: true },
];

describe("Batch 1: Posting integrity, unified stock bridge, and multi-sector print archive", () => {
  it("validates all previously failing 2101/1121 sector entries against validateEntry", () => {
    const docCash = buildDoctorRevenueEntryInput({
      date: "2026-12-27",
      doctorName: "د. علي",
      serviceName: "كشفية",
      fee: 10000,
      doctorPct: 40,
      paymentMode: "credit",
      baseCurrency: "YER",
    });
    assert.ok(docCash);
    assert.deepEqual(validateEntry(docCash, "post"), []);
    assert.ok(docCash.lines.some((l) => l.acc === "2102" && l.cr === 4000));

    const ins = buildInsuranceSaleEntryInput({
      date: "2026-12-27",
      drugName: "باراسيتامول",
      patientName: "خالد",
      insuranceCompany: "تأمين الشفاء",
      totalAmount: 5000,
      patientCopayPct: 20,
      baseCurrency: "YER",
    });
    assert.ok(ins);
    assert.deepEqual(validateEntry(ins, "post"), []);

    const salon = buildSalonInvoiceEntryInput({
      date: "2026-12-27",
      desc: "حلاقة وعناية",
      totalRevenue: 6000,
      staffShareTotal: 2000,
    });
    assert.deepEqual(validateEntry(salon, "post"), []);

    const repair = buildRepairEntryInput({
      date: "2026-12-27",
      desc: "تغيير شاشة",
      total: 15000,
      techShare: 4500,
    });
    assert.deepEqual(validateEntry(repair, "post"), []);

    const seasonPay = buildSeasonalPaymentEntryInput({
      date: "2026-12-27",
      farmerName: "سالم",
      seasonName: "الذرة 2026",
      amount: 25000,
    });
    assert.deepEqual(validateEntry(seasonPay, "post"), []);

    const auction = buildAuctionSettlementEntryInput({
      date: "2026-12-27",
      farmerName: "سالم",
      grossSales: 100000,
      commissionAmount: 5000,
      transportAndMarket: 3000,
      netFarmerPayout: 92000,
    });
    assert.deepEqual(validateEntry(auction, "post"), []);

    const qat = buildQatCycleEntryInput(
      {
        date: "2026-12-27",
        supplierName: "مورد الحديدة",
        mode: "commission",
        commissionPct: 10,
        cashSales: 40000,
        creditSales: 10000,
        directCost: 0,
        expenses: 2000,
        expenseBearer: "supplier",
      },
      "YER",
    );
    assert.ok(qat);
    assert.deepEqual(validateEntry(qat, "post"), []);
  });

  it("matches inventory items accurately, clamps negative stock, and applies batch updates safely", () => {
    const byCode = findMatchingInventoryItem(SAMPLE_ITEMS, { code: "itm-2" });
    assert.equal(byCode?.code, "ITM-2");

    const byName = findMatchingInventoryItem(SAMPLE_ITEMS, { name: "إسمنت" });
    assert.equal(byName?.code, "ITM-1");

    const plan = planSectorStockBatch(SAMPLE_ITEMS, [
      { code: "ITM-1", delta: -15 },
      { code: "ITM-1", delta: -5 },
      { code: "ITM-2", delta: -99 }, // clamped to 0
      { name: "صنف غير موجود", delta: -1 },
    ]);
    assert.equal(plan.updates.length, 2);
    assert.equal(plan.updates.find((u) => u.code === "ITM-1")?.nextStock, 80);
    assert.equal(plan.updates.find((u) => u.code === "ITM-2")?.nextStock, 0);
    assert.equal(plan.updates.find((u) => u.code === "ITM-2")?.clamped, true);
    assert.equal(plan.unmatched.length, 1);

    const applied: Record<string, number> = {};
    const exec = applySectorStockMoves(
      SAMPLE_ITEMS,
      (code, payload) => {
        applied[code] = payload.stock;
        return { ok: true };
      },
      [{ code: "ITM-3", delta: -1 }],
    );
    assert.equal(exec.updatedCount, 1);
    assert.equal(applied["ITM-3"], 2);
  });

  it("creates, auto-numbers, and filters official sector_doc print archive records per sector", () => {
    const r1 = createArchivedPrintDoc(
      {
        kind: "sector_doc",
        subjectName: "أحمد علي",
        date: "2026-12-27",
        companyName: "مؤسسة الأمل",
        payload: {
          kind: "sector_doc",
          data: {
            sector: "auto",
            docTitle: "كرت صيانة واستلام مركبة",
            fields: [{ label: "المركبة", value: "كامري 2020" }],
          },
        },
      },
      [],
    );
    assert.equal(r1.doc.refNo, "AUT-0001");

    const r2 = createArchivedPrintDoc(
      {
        kind: "sector_doc",
        subjectName: "محمد سعيد",
        date: "2026-12-27",
        companyName: "مؤسسة الأمل",
        payload: {
          kind: "sector_doc",
          data: {
            sector: "furniture",
            docTitle: "عقد طلبية تفصيل أثاث بالأبعاد",
            fields: [{ label: "الأبعاد", value: "3x2 م" }],
          },
        },
      },
      r1.docs,
    );
    assert.equal(r2.doc.refNo, "FRN-0001");

    const autoOnly = filterArchivedPrintDocs(r2.docs, { kinds: ["sector_doc"], sector: "auto" });
    assert.equal(autoOnly.length, 1);
    assert.equal(autoOnly[0].refNo, "AUT-0001");

    const bySearch = filterArchivedPrintDocs(r2.docs, { kinds: ["sector_doc"], sector: "furniture", query: "3x2" });
    assert.equal(bySearch.length, 1);
  });
});
