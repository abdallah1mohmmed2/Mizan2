import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildDoctorRevenueEntryInput,
  buildDosageLabelPrintHtml,
  buildInsuranceSaleEntryInput,
  classifyExpiryStatus,
  classifyWarrantyStatus,
  computeBonusSummary,
  computeDoctorSplit,
  computeInsuranceSplit,
  computeLabPackageSummary,
  computeOpticalOrderBalance,
  computeReferralCommission,
  computeTreatmentPlanProgress,
  findDrugAlternatives,
  formatDosageLabel,
  formatRxEyeSummary,
  mergeInventoryItemsIntoBatches,
  sortBatchesFefo,
  summarizeDrugBatches,
  type DrugBatchRecord,
} from "../src/lib/healthcare-ops";
import { BUSINESS_PROFILES, createStoredProfile, getRetailOpsNavLabel, resolveBusinessProfile } from "../src/lib/business-profiles";
import { SECTION_TAILOR_SPECS } from "../src/lib/section-ui-config";

function sumDrCr(lines: { dr: number; cr: number }[]) {
  const dr = Math.round(lines.reduce((s, l) => s + l.dr, 0) * 100) / 100;
  const cr = Math.round(lines.reduce((s, l) => s + l.cr, 0) * 100) / 100;
  return { dr, cr };
}

describe("healthcare-ops: pharmacy FEFO, alternatives, bonus & insurance", () => {
  const sampleBatches: DrugBatchRecord[] = [
    { id: "1", tradeName: "أموكسيل 500", scientificName: "Amoxicillin", strength: "500mg", dosageForm: "كبسولات", manufacturer: "GSK", batchNo: "B1", expiryDate: "2027-10-01", quantity: 10, unit: "علبة", unitPrice: 1500, shelfLocation: "A1" },
    { id: "2", tradeName: "أوموكس 500", scientificName: "Amoxicillin", strength: "500mg", dosageForm: "كبسولات", manufacturer: "Local", batchNo: "B2", expiryDate: "2027-02-01", quantity: 5, unit: "علبة", unitPrice: 1100, shelfLocation: "A2" },
    { id: "3", tradeName: "منتهي 500", scientificName: "Amoxicillin", strength: "500mg", dosageForm: "كبسولات", manufacturer: "Old", batchNo: "B3", expiryDate: "2026-01-01", quantity: 3, unit: "علبة", unitPrice: 900, shelfLocation: "A3" },
    { id: "4", tradeName: "أموكسيل 250", scientificName: "Amoxicillin", strength: "250mg", dosageForm: "شراب", manufacturer: "GSK", batchNo: "B4", expiryDate: "2027-05-01", quantity: 8, unit: "زجاجة", unitPrice: 1200, shelfLocation: "B1" },
  ];

  it("classifies expiry status and sorts batches FEFO", () => {
    assert.equal(classifyExpiryStatus("2026-12-20", "2026-12-25").status, "expired");
    assert.equal(classifyExpiryStatus("2027-02-15", "2026-12-25", 90).status, "expiring_soon");
    assert.equal(classifyExpiryStatus("2027-10-01", "2026-12-25", 90).status, "ok");

    const sorted = sortBatchesFefo(sampleBatches);
    assert.equal(sorted[0].id, "3");
    assert.equal(sorted[1].id, "2");
    assert.equal(sorted[3].id, "1");
  });

  it("finds valid in-stock alternatives matching active ingredient and strength sorted FEFO", () => {
    const alts = findDrugAlternatives(
      sampleBatches,
      { scientificName: "Amoxicillin", strength: "500mg", excludeId: "1" },
      "2026-12-25",
    );
    assert.equal(alts.length, 1);
    assert.equal(alts[0].id, "2"); // excludes expired id=3 and self id=1 and 250mg id=4
  });

  it("computes wholesale bonus effective cost accurately (10 + 2 free)", () => {
    const res = computeBonusSummary(10, 2, 1200);
    assert.equal(res.totalQty, 12);
    assert.equal(res.totalCost, 12000);
    assert.equal(res.effectiveUnitCost, 1000);
    assert.equal(res.discountPct, 16.67);
  });

  it("splits insurance sale and builds balanced double-entry ledger lines", () => {
    const split = computeInsuranceSplit(10000, 20);
    assert.equal(split.patientShare, 2000);
    assert.equal(split.insuranceShare, 8000);

    const entry = buildInsuranceSaleEntryInput({
      date: "2026-12-25",
      drugName: "أموكسيل",
      patientName: "علي",
      insuranceCompany: "التأمين",
      totalAmount: 10000,
      patientCopayPct: 20,
      baseCurrency: "YER",
    });
    assert.ok(entry);
    const totals = sumDrCr(entry.lines);
    assert.equal(totals.dr, 10000);
    assert.equal(totals.cr, 10000);

    assert.ok(formatDosageLabel({ drugName: "أموكسيل", dose: "كبسولة", everyHours: "8", mealTiming: "بعد الأكل", durationDays: "7" }).includes("بعد الأكل"));
  });

  it("debits accounts receivable (1121) with party when insurancePartyId is supplied", () => {
    const entry = buildInsuranceSaleEntryInput({
      date: "2026-12-25",
      drugName: "أوميبرازول",
      patientName: "سالم",
      insuranceCompany: "التأمين الوطنية",
      insurancePartyId: "P-INS-1",
      totalAmount: 10000,
      patientCopayPct: 25,
      baseCurrency: "YER",
    });
    assert.ok(entry);
    const arLine = entry.lines.find((l) => l.acc === "1121");
    assert.ok(arLine);
    assert.equal(arLine.dr, 7500);
    assert.equal(arLine.party, "P-INS-1");
    const cashLine = entry.lines.find((l) => l.acc === "1101");
    assert.equal(cashLine?.dr, 2500);
    const totals = sumDrCr(entry.lines);
    assert.equal(totals.dr, 10000);
    assert.equal(totals.cr, 10000);
  });

  it("summarizes batches by expiry status and cold-chain count, merges inventory items without duplicates, and escapes dosage HTML", () => {
    const summary = summarizeDrugBatches(
      [
        { ...sampleBatches[0], coldChain: true },
        sampleBatches[1],
        sampleBatches[2],
      ],
      "2026-12-25",
      90,
    );
    assert.equal(summary.totalBatches, 3);
    assert.equal(summary.expiredCount, 1);
    assert.equal(summary.expiredValue, 2700);
    assert.equal(summary.soonCount, 1);
    assert.equal(summary.soonValue, 5500);
    assert.equal(summary.okCount, 1);
    assert.equal(summary.coldChainCount, 1);

    const balances = new Map<string, number>([["D-100", 14], ["D-200", 6]]);
    const merged = mergeInventoryItemsIntoBatches(
      [
        { code: "D-100", name: "إنسولين جلارجين", unit: "قلم", price: 4500, stock: 2 },
        { code: "D-200", name: "أموكسيسيلين مستودع", unit: "علبة", price: 1200, stock: 1 },
        { code: "D-300", name: "شاش معقم", unit: "علبة", price: 300, stock: 50 },
      ],
      {
        "D-100": { expiryDate: "2027-02-01", batchNo: "INS-01", shelfLocation: "ثلاجة 1", specs: { active_ingredient: "Insulin glargine", rx_class: "ثلاجة / تبريد", strength: "100U/ml" } },
        "D-200": { expiryDate: "2027-08-01", specs: { active_ingredient: "Amoxicillin" } },
        "D-300": { category: "مستلزمات طبية" },
      },
      balances,
      [{ ...sampleBatches[0], itemCode: "D-200" }],
    );
    assert.equal(merged.length, 2);
    const ins = merged.find((b) => b.itemCode === "D-100");
    assert.ok(ins);
    assert.equal(ins.source, "inventory");
    assert.equal(ins.coldChain, true);
    assert.equal(ins.quantity, 14);

    const html = buildDosageLabelPrintHtml({
      companyName: "صيدلية <الشفاء>",
      textAr: "كبسولة كل 8 ساعات",
      textEn: "1 capsule q8h",
      patientName: "علي",
      date: "2026-12-30",
    });
    assert.ok(html.includes("&lt;الشفاء&gt;"));
    assert.ok(html.includes("1 capsule q8h"));
  });

  it("configures pharmacy & drug warehouse profile and section UI with price tiers, waste tracking, and expanded categories/units", () => {
    const ph = BUSINESS_PROFILES.pharmacy;
    assert.equal(ph.features.wasteTracking, true);
    assert.equal(ph.features.quickPriceBoard, true);
    assert.equal(ph.features.insuranceBilling, true);
    assert.equal(ph.features.expiryDates, true);
    assert.ok(ph.defaultUnits.length >= 10);
    assert.equal(ph.quickActionIds.length, 9);

    const spec = SECTION_TAILOR_SPECS.pharmacy;
    assert.ok(spec);
    assert.equal(spec.open?.prices, true);
    assert.deepEqual(spec.priceTiers, ["تجزئة", "جملة", "موزع"]);
    assert.ok((spec.suggestedCategories?.length ?? 0) >= 10);
    assert.ok(spec.orderTypes?.includes("توريد صيدلية / جملة"));
    assert.ok(spec.modeChips?.includes("جملة وبونص"));
    assert.equal(getRetailOpsNavLabel(resolveBusinessProfile(createStoredProfile("pharmacy"))), "الأسعار والتوالف والصلاحية");
  });
});

describe("healthcare-ops: clinic, lab, optical & devices", () => {
  it("computes doctor revenue split and builds balanced ledger entry", () => {
    const split = computeDoctorSplit(10000, 40);
    assert.equal(split.doctorShare, 4000);
    assert.equal(split.clinicShare, 6000);

    const entry = buildDoctorRevenueEntryInput({
      date: "2026-12-25",
      doctorName: "أحمد",
      serviceName: "كشفية",
      fee: 10000,
      doctorPct: 40,
      paymentMode: "cash",
      baseCurrency: "YER",
    });
    assert.ok(entry);
    const totals = sumDrCr(entry.lines);
    assert.equal(totals.dr, 14000);
    assert.equal(totals.cr, 14000);

    const prog = computeTreatmentPlanProgress({ totalCost: 200000, paidAmount: 50000 });
    assert.equal(prog.remaining, 150000);
    assert.equal(prog.progressPct, 25);
  });

  it("computes lab package savings, referrals, optical balances & warranty status", () => {
    const pkg = computeLabPackageSummary(20000, 15000);
    assert.equal(pkg.savings, 5000);
    assert.equal(pkg.savingsPct, 25);

    const ref = computeReferralCommission(10000, 15);
    assert.equal(ref.referralShare, 1500);
    assert.equal(ref.labNet, 8500);

    assert.equal(computeOpticalOrderBalance(35000, 15000), 20000);
    assert.ok(formatRxEyeSummary({ sph: "-1.25", cyl: "-0.50", axis: "90", add: "+1.00" }).includes("ADD +1.00"));
    assert.equal(classifyWarrantyStatus("2027-01-10", "2026-12-25", 30).status, "expiring_soon");
  });
});
