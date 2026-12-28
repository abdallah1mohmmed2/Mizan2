import test from "node:test";
import assert from "node:assert/strict";
import { validateEntry } from "../src/lib/accounting";
import {
  DEFAULT_SERVICES_STATE,
  buildCarWashEntryInput,
  buildFxDiffEntryInput,
  buildLaundryExpenseEntryInput,
  buildOwnerSettlementEntryInput,
  buildTrainerPayoutEntryInput,
  buildTuitionReceiptEntryInput,
  buildVanSettlementEntryInput,
  buildWhatsAppReadyMessage,
  cashAccForCur,
  computeBrokerageSplit,
  computeCarWashPricing,
  computeCourseMetrics,
  computeFxDifference,
  computeGuardianSummary,
  computeLaundryTicketTotal,
  computeOwnerSettlement,
  computeStudentNetTuition,
  computeVanSettlement,
  computeWholesaleBonus,
  computeWizardFeatureOverrides,
  computeWizardLabelOverrides,
  getNextLaundryStage,
} from "../src/lib/services-ops";

function sumEntry(lines: { dr: number; cr: number }[]) {
  const dr = Math.round(lines.reduce((s, l) => s + l.dr, 0) * 100) / 100;
  const cr = Math.round(lines.reduce((s, l) => s + l.cr, 0) * 100) / 100;
  return { dr, cr };
}

test("van settlement, wholesale bonus, and FX difference stay balanced", () => {
  const sheet = DEFAULT_SERVICES_STATE.vanSheets[0];
  const m = computeVanSettlement(sheet);
  assert.equal(m.qtyLoaded, 100);
  assert.equal(m.qtyRemaining, 13);
  assert.equal(m.cashSales, 22 * 16500 + 35 * 6800); // 601000
  assert.equal(m.creditSales, 10 * 16500 + 15 * 6800); // 267000
  assert.equal(m.commissionAmount, 15025); // 2.5% of collected 601000

  const entry = buildVanSettlementEntryInput({
    date: "2026-12-26",
    repName: sheet.repName,
    sheetNo: sheet.sheetNo,
    cashSales: m.cashSales,
    creditSales: m.creditSales,
    commissionAmount: m.commissionAmount,
  });
  assert.equal(sumEntry(entry.lines).dr, sumEntry(entry.lines).cr);

  const bonus = computeWholesaleBonus(25, 10, 1);
  assert.deepEqual(bonus, { freeUnits: 2, totalDelivered: 27 });

  const fxGain = computeFxDifference(1000, 530, 535);
  assert.equal(fxGain.isGain, true);
  assert.equal(fxGain.absAmount, 5000);
  const fxGainEntry = buildFxDiffEntryInput({ date: "2026-12-26", label: "fx", absAmount: fxGain.absAmount, isGain: true });
  assert.equal(sumEntry(fxGainEntry.lines).dr, sumEntry(fxGainEntry.lines).cr);

  const fxLoss = computeFxDifference(500, 540, 534);
  assert.equal(fxLoss.isLoss, true);
  assert.equal(fxLoss.absAmount, 3000);
  const fxLossEntry = buildFxDiffEntryInput({ date: "2026-12-26", label: "fx", absAmount: fxLoss.absAmount, isGain: false });
  assert.equal(sumEntry(fxLossEntry.lines).dr, sumEntry(fxLossEntry.lines).cr);
});

test("laundry ticket pricing/stages and car wash pricing/entries", () => {
  const expressTotal = computeLaundryTicketTotal({ qty: 2, basePrice: 1000, service: "express" });
  assert.equal(expressTotal, 4000);
  assert.equal(getNextLaundryStage("washing"), "ironing");
  assert.equal(getNextLaundryStage("delivered"), null);

  const wa = buildWhatsAppReadyMessage(DEFAULT_SERVICES_STATE.laundryTickets[0]);
  assert.match(wa, /LD-401/);
  assert.match(wa, /A-12/);

  const cw = computeCarWashPricing("suv", "underbody", 25);
  assert.equal(cw.price, 5500);
  assert.equal(cw.workerCommission, 1375);
  const cwEntry = buildCarWashEntryInput({ date: "2026-12-26", ticketNo: "CW-99", workerName: "أحمد", price: cw.price, workerCommission: cw.workerCommission });
  assert.equal(sumEntry(cwEntry.lines).dr, sumEntry(cwEntry.lines).cr);

  const expEntry = buildLaundryExpenseEntryInput({ date: "2026-12-26", category: "utilities", desc: "فاتورة مياه", amount: 12000 });
  assert.equal(sumEntry(expEntry.lines).dr, sumEntry(expEntry.lines).cr);
});

test("real estate owner settlement and multi-broker commission split", () => {
  const os = computeOwnerSettlement({ collectedRent: 1200, sharedExpenses: 120, officeFeePct: 10 });
  assert.equal(os.officeFee, 120);
  assert.equal(os.netOwnerPayout, 960);
  const osEntry = buildOwnerSettlementEntryInput({
    date: "2026-12-26",
    ownerName: "ناصر",
    unitName: "شقة 4",
    collectedRent: 1200,
    sharedExpenses: 120,
    officeFee: os.officeFee,
    netOwnerPayout: os.netOwnerPayout,
    cur: "SAR",
  });
  assert.equal(sumEntry(osEntry.lines).dr, sumEntry(osEntry.lines).cr);

  const listing = DEFAULT_SERVICES_STATE.listings[0];
  const split = computeBrokerageSplit(listing.askingPrice, listing.commissionPct, listing.brokers);
  assert.equal(split.totalCommission, 12000);
  assert.equal(split.isValidSplit, true);
  assert.equal(split.shares[0].amount, 7200);
  assert.equal(split.shares[1].amount, 4800);
});

test("school guardian combined sibling summary, tuition receipt, and course trainer shares", () => {
  const g = DEFAULT_SERVICES_STATE.guardians[0];
  assert.equal(computeStudentNetTuition(g.students[0]).netTuition, 204000);
  const summary = computeGuardianSummary(g, DEFAULT_SERVICES_STATE.installments, "2026-12-26");
  assert.equal(summary.totalNet, 384000);
  assert.equal(summary.overdueCount, 2);
  assert.equal(summary.totalRemaining, 120000);

  const receipt = buildTuitionReceiptEntryInput({ date: "2026-12-26", guardianName: g.guardianName, studentName: "أحمد", title: "قسط 2", amount: 90000 });
  assert.equal(sumEntry(receipt.lines).dr, sumEntry(receipt.lines).cr);

  const cPercent = computeCourseMetrics(DEFAULT_SERVICES_STATE.courses[0]);
  assert.equal(cPercent.trainerShare, 140000);
  const cHourly = computeCourseMetrics(DEFAULT_SERVICES_STATE.courses[1]);
  assert.equal(cHourly.trainerShare, 1620);

  const trainerEntry = buildTrainerPayoutEntryInput({ date: "2026-12-26", trainerName: "جميل", courseTitle: "محاسبة", amount: 140000 });
  assert.equal(sumEntry(trainerEntry.lines).dr, sumEntry(trainerEntry.lines).cr);
});

test("custom profile wizard maps answers and labels cleanly", () => {
  const features = computeWizardFeatureOverrides({
    hasInventory: false,
    hasBarcodeUnits: true,
    hasExpiryOrSerial: true,
    hasMetering: true,
    hasPos: false,
    hasMultiCurrency: true,
  });
  assert.equal(features.inventory, false);
  assert.equal(features.barcode, false); // disabled automatically when no inventory
  assert.equal(features.meteringDimensions, true);
  assert.equal(features.customProfileWizard, true);

  const labels = computeWizardLabelOverrides({ customer: " متدرب ", item: "دورة", saleInvoice: "" });
  assert.deepEqual(labels, { customer: "متدرب", item: "دورة" });
});

test("all Sector 11 journal builders pass accounting validateEntry in YER and SAR", () => {
  assert.equal(cashAccForCur("YER"), "1101");
  assert.equal(cashAccForCur("SAR"), "1112");
  assert.equal(cashAccForCur("USD"), "1113");

  const entries = [
    buildVanSettlementEntryInput({ date: "2026-12-26", repName: "ماجد", sheetNo: "VAN-1", cashSales: 601000, creditSales: 267000, commissionAmount: 15025, customerPartyId: "C01", cur: "YER" }),
    buildVanSettlementEntryInput({ date: "2026-12-26", repName: "طارق", sheetNo: "VAN-2", cashSales: 2340, creditSales: 936, commissionAmount: 65.52, customerPartyId: "C01", cur: "SAR" }),
    buildFxDiffEntryInput({ date: "2026-12-26", label: "fx", absAmount: 5000, isGain: true, cur: "YER" }),
    buildCarWashEntryInput({ date: "2026-12-26", ticketNo: "CW-1", workerName: "أحمد", price: 5500, workerCommission: 1375, cur: "YER" }),
    buildLaundryExpenseEntryInput({ date: "2026-12-26", category: "detergents", desc: "منظفات", amount: 18000, cur: "YER" }),
    buildOwnerSettlementEntryInput({ date: "2026-12-26", ownerName: "ناصر", unitName: "شقة 4", collectedRent: 1200, sharedExpenses: 120, officeFee: 120, netOwnerPayout: 960, cur: "SAR" }),
    buildTuitionReceiptEntryInput({ date: "2026-12-26", guardianName: "عادل", studentName: "أحمد", title: "قسط", amount: 90000, cur: "YER" }),
    buildTrainerPayoutEntryInput({ date: "2026-12-26", trainerName: "منى", courseTitle: "B1", amount: 1620, cur: "SAR" }),
  ];

  for (const e of entries) {
    assert.deepEqual(validateEntry(e, "post"), [], `Expected zero errors for: ${e.desc}`);
  }
});
