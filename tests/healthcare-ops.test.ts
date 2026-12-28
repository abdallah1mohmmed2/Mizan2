import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildDoctorRevenueEntryInput,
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
  sortBatchesFefo,
  type DrugBatchRecord,
} from "../src/lib/healthcare-ops";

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
