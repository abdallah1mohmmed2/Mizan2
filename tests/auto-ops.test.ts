import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_AUTO_STATE,
  addDaysISO,
  buildBranchClearingEntryInput,
  buildConsignmentSaleEntryInput,
  buildInstallmentPaymentEntryInput,
  buildInstallmentSchedule,
  buildJobCardEntryInput,
  buildPartReturnEntryInput,
  buildRentalDepositEntryInput,
  buildRentalSettlementEntryInput,
  buildTechCommissionPayoutEntryInput,
  buildTripSettlementEntryInput,
  buildVehiclePurchaseEntryInput,
  buildVehicleSaleEntryInput,
  buildWaybillEntryInput,
  computeBranchClearingSummary,
  computeConsignmentSale,
  computeInstallmentPlan,
  computeJobCardBilling,
  computeJobCardTotalsFromLines,
  computeNetBranchClearingSummary,
  computePartMargin,
  computeRentalSettlement,
  computeTripSettlement,
  computeVehicleLandedCost,
  hasRentalConflict,
  nextJobStage,
  nextWaybillNo,
  nextWaybillStatus,
  searchAutoPartsWithAlternatives,
} from "../src/lib/auto-ops.ts";

function assertBalanced(entry: { lines: { dr: number; cr: number }[] }) {
  const dr = Math.round(entry.lines.reduce((s, l) => s + l.dr, 0) * 100) / 100;
  const cr = Math.round(entry.lines.reduce((s, l) => s + l.cr, 0) * 100) / 100;
  assert.equal(dr, cr, `Expected balanced entry, got dr=${dr}, cr=${cr}`);
}

describe("auto-ops: clean defaults & parts", () => {
  it("starts completely empty with zero forced demo records", () => {
    assert.equal(DEFAULT_AUTO_STATE.parts.length, 0);
    assert.equal(DEFAULT_AUTO_STATE.jobCards.length, 0);
    assert.equal(DEFAULT_AUTO_STATE.vehicles.length, 0);
    assert.equal(DEFAULT_AUTO_STATE.rentals.length, 0);
    assert.equal(DEFAULT_AUTO_STATE.waybills.length, 0);
    assert.equal(DEFAULT_AUTO_STATE.trips.length, 0);
  });

  it("finds matching parts and suggests cross-reference alternatives", () => {
    const parts = [
      { id: "1", name: "فحمات", oemNumber: "04465-0K", altNumber: "A1", origin: "oem_agency" as const, fitmentMake: "تويوتا", fitmentModel: "هايلكس", yearFrom: 2016, yearTo: 2023, engine: "2.7", binLocation: "A1", qty: 0, unitPrice: 48000, warrantyMonths: 6, altGroupKey: "G1" },
      { id: "2", name: "فحمات بديل", oemNumber: "JP-0K", altNumber: "B2", origin: "japanese" as const, fitmentMake: "تويوتا", fitmentModel: "هايلكس", yearFrom: 2016, yearTo: 2023, engine: "2.7", binLocation: "A2", qty: 10, unitPrice: 25000, warrantyMonths: 3, altGroupKey: "G1" },
    ];
    const res = searchAutoPartsWithAlternatives(parts, "04465", 2020);
    assert.equal(res.matches.length, 1);
    assert.equal(res.alternatives.length, 1);
    assert.equal(res.alternatives[0].id, "2");
    assert.equal(computePartMargin(20000, 25000).marginPct, 20);
  });

  it("builds balanced part return entries with inventory restock", () => {
    const entry = buildPartReturnEntryInput({
      date: "2026-12-28",
      desc: "مرتجع فحمات",
      refundAmount: 25000,
      costRestore: 18000,
      paymentMode: "cash",
    });
    assertBalanced(entry);
    assert.equal(entry.lines.length, 4);
  });
});

describe("auto-ops: workshop lifecycle & commissions", () => {
  it("computes multi-line totals, split billing, tax, and non-looping job stages", () => {
    const totals = computeJobCardTotalsFromLines([
      { id: "1", kind: "part", desc: "فحمات", qty: 1, unitPrice: 60000, unitCost: 40000 },
      { id: "2", kind: "labor", desc: "تركيب", qty: 1, unitPrice: 20000 },
    ]);
    assert.equal(totals.partsAmount, 60000);
    assert.equal(totals.laborAmount, 20000);
    assert.equal(totals.partsCost, 40000);

    const bill = computeJobCardBilling({ partsAmount: 60000, laborAmount: 20000, techCommissionPct: 35, taxRate: 5 });
    assert.equal(bill.subtotal, 80000);
    assert.equal(bill.taxAmount, 4000);
    assert.equal(bill.totalAmount, 84000);
    assert.equal(bill.techCommission, 7000);

    const entry = buildJobCardEntryInput({
      date: "2026-12-28",
      desc: "تسليم كرت",
      totalAmount: bill.totalAmount,
      paymentMode: "bank",
      partsAmount: bill.partsAmount,
      laborAmount: bill.laborAmount,
      partsCost: totals.partsCost,
      taxAmount: bill.taxAmount,
      techCommission: bill.techCommission,
    });
    assertBalanced(entry);

    const payout = buildTechCommissionPayoutEntryInput({ date: "2026-12-28", technicianName: "وليد", amount: 7000, paymentMode: "cash" });
    assertBalanced(payout);

    assert.equal(nextJobStage("inspecting"), "waiting_approval");
    assert.equal(nextJobStage("ready"), "ready");
    assert.equal(nextJobStage("delivered"), "delivered");
    assert.equal(nextJobStage("cancelled"), "cancelled");
  });
});

describe("auto-ops: showroom, installments & rental", () => {
  it("computes landed cost, consignment, trade-in sales, and installment schedule", () => {
    assert.equal(computeVehicleLandedCost({ purchaseCost: 40000, shippingCost: 2000, customsCost: 5000, detailingCost: 500 }), 47500);
    assertBalanced(buildVehiclePurchaseEntryInput({ date: "2026-12-28", desc: "شراء سيارة", landedCost: 47500, paymentMode: "bank" }));

    const cons = computeConsignmentSale(10000, 3);
    assert.equal(cons.brokerageFee, 300);
    assert.equal(cons.ownerPayout, 9700);
    assertBalanced(buildConsignmentSaleEntryInput({ date: "2026-12-28", desc: "وساطة", salePrice: 10000, commissionPct: 3, paymentMode: "cash" }));

    const inst = computeInstallmentPlan({ totalPrice: 10000, downPayment: 1000, months: 3 });
    assert.equal(inst.financedAmount, 9000);
    assert.equal(inst.monthlyInstallment, 3000);
    assert.equal(buildInstallmentSchedule({ startDate: "2026-12-28", financedAmount: 9000, months: 3 }).length, 3);
    assertBalanced(buildVehicleSaleEntryInput({ date: "2026-12-28", desc: "بيع أقساط", salePrice: 50000, downPayment: 10000, tradeInAmount: 5000, costBasis: 40000, paymentMode: "bank" }));
    assertBalanced(buildInstallmentPaymentEntryInput({ date: "2026-12-28", desc: "سداد قسط", amount: 3000, paymentMode: "cash" }));
  });

  it("handles rental date math, conflict guard, deposit liability, and settlement refund/overage", () => {
    assert.equal(addDaysISO("2026-12-28", 5), "2027-01-02");
    const existing = [
      { id: "R1", vehicleId: "V1", dateOut: "2026-12-28", dueDate: "2026-12-31", vehicleLabel: "A", plateNo: "1", renterName: "X", period: "daily" as const, ratePerPeriod: 100, periodsCount: 3, odometerOut: 0, odometerIn: 0, allowedKm: 600, excessKmRate: 1, fuelLevel: "Full", depositAmount: 500, returned: false },
    ];
    assert.equal(hasRentalConflict(existing, "V1", "2026-12-30", "2027-01-02"), true);
    assert.equal(hasRentalConflict(existing, "V1", "2027-01-01", "2027-01-03"), false);

    const rent = computeRentalSettlement({
      ratePerPeriod: 25000, periodsCount: 4, odometerOut: 1000, odometerIn: 1750, allowedKm: 600, excessKmRate: 100, depositAmount: 50000, damageCharge: 5000,
    });
    assert.equal(rent.excessKm, 150);
    assert.equal(rent.excessCharge, 15000);
    assert.equal(rent.extraCharges, 5000);
    assert.equal(rent.refundFromDeposit, 30000);

    assertBalanced(buildRentalDepositEntryInput({ date: "2026-12-28", desc: "تأمين", depositAmount: 50000, paymentMode: "cash" }));
    assertBalanced(buildRentalSettlementEntryInput({ date: "2026-12-28", desc: "تصفية إيجار", baseRental: 100000, excessAndExtras: 20000, depositHeld: 50000, paymentMode: "cash" }));
    assertBalanced(buildRentalSettlementEntryInput({ date: "2026-12-28", desc: "أضرار تفوق التأمين", baseRental: 100000, excessAndExtras: 80000, depositHeld: 50000, paymentMode: "bank" }));
  });
});

describe("auto-ops: transport, waybills & bidirectional clearing", () => {
  it("generates safe sequential waybill numbers and avoids status looping", () => {
    const wbs = [
      { id: "1", waybillNo: "WB-9050", date: "2026-12-28", senderName: "A", receiverName: "B", fromBranch: "صنعاء", toBranch: "عدن", parcelDesc: "X", weightKg: 5, amount: 10000, payMode: "prepaid" as const, status: "in_office" as const },
      { id: "2", waybillNo: "WB-9042", date: "2026-12-28", senderName: "C", receiverName: "D", fromBranch: "عدن", toBranch: "صنعاء", parcelDesc: "Y", weightKg: 5, amount: 4000, payMode: "prepaid" as const, status: "delivered" as const },
    ];
    assert.equal(nextWaybillNo(wbs), "WB-9051");
    assert.equal(nextWaybillStatus("delivered"), "delivered");
    assert.equal(nextWaybillStatus("cancelled"), "cancelled");

    const dir = computeBranchClearingSummary([wbs[0]]);
    assert.equal(dir[0].netDueToDestination, 10000);

    // Bidirectional net clearing: صنعاء->عدن prepaid 10000 minus عدن->صنعاء prepaid 4000 => صنعاء owes عدن 6000
    const net = computeNetBranchClearingSummary(wbs);
    assert.equal(net.length, 1);
    assert.equal(net[0].netAmount, 6000);
    assert.equal(net[0].debtorBranch, "صنعاء");
    assert.equal(net[0].creditorBranch, "عدن");

    assertBalanced(buildWaybillEntryInput({ date: "2026-12-28", desc: "بوليصة", amount: 10000, payMode: "cod" }));
    assertBalanced(buildBranchClearingEntryInput({ date: "2026-12-28", debtorBranch: "صنعاء", creditorBranch: "عدن", amount: 6000, direction: "receive", paymentMode: "cash" }));
  });

  it("computes trip settlement separating driver wages and road expenses", () => {
    const trip = computeTripSettlement({
      ticketRevenue: 900000, cargoRevenue: 100000, dieselCost: 250000, tollsAndTips: 50000, roadMaintenance: 20000, driverAssistantPay: 100000,
    });
    assert.equal(trip.totalRevenue, 1000000);
    assert.equal(trip.totalExpenses, 420000);
    assert.equal(trip.netProfit, 580000);
    const entry = buildTripSettlementEntryInput({
      date: "2026-12-28",
      desc: "رحلة",
      totalRevenue: trip.totalRevenue,
      totalExpenses: trip.totalExpenses,
      driverAssistantPay: 100000,
      paymentMode: "bank",
    });
    assertBalanced(entry);
    assert.ok(entry.lines.some((l) => l.acc === "5201" && l.dr === 100000));
    assert.ok(entry.lines.some((l) => l.acc === "5204" && l.dr === 320000));
  });
});
