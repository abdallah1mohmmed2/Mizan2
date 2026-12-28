import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildJobCardEntryInput,
  buildTripSettlementEntryInput,
  computeBranchClearingSummary,
  computeConsignmentSale,
  computeInstallmentPlan,
  computeJobCardBilling,
  computeRentalSettlement,
  computeTripSettlement,
  computeVehicleLandedCost,
  searchAutoPartsWithAlternatives,
} from "../src/lib/auto-ops.ts";

function assertBalanced(entry: { lines: { dr: number; cr: number }[] }) {
  const dr = Math.round(entry.lines.reduce((s, l) => s + l.dr, 0) * 100) / 100;
  const cr = Math.round(entry.lines.reduce((s, l) => s + l.cr, 0) * 100) / 100;
  assert.equal(dr, cr, `Expected balanced entry, got dr=${dr}, cr=${cr}`);
}

describe("auto-ops: parts & workshop", () => {
  it("finds matching parts and suggests cross-reference alternatives", () => {
    const parts = [
      { id: "1", name: "فحمات", oemNumber: "04465-0K", altNumber: "A1", origin: "oem_agency" as const, fitmentMake: "تويوتا", fitmentModel: "هايلكس", yearFrom: 2016, yearTo: 2023, engine: "2.7", binLocation: "A1", qty: 0, unitPrice: 48000, warrantyMonths: 6, altGroupKey: "G1" },
      { id: "2", name: "فحمات بديل", oemNumber: "JP-0K", altNumber: "B2", origin: "japanese" as const, fitmentMake: "تويوتا", fitmentModel: "هايلكس", yearFrom: 2016, yearTo: 2023, engine: "2.7", binLocation: "A2", qty: 10, unitPrice: 25000, warrantyMonths: 3, altGroupKey: "G1" },
    ];
    const res = searchAutoPartsWithAlternatives(parts, "04465", 2020);
    assert.equal(res.matches.length, 1);
    assert.equal(res.alternatives.length, 1);
    assert.equal(res.alternatives[0].id, "2");
  });

  it("computes split job card billing, tech commission, and balanced entry", () => {
    const bill = computeJobCardBilling({ partsAmount: 60000, laborAmount: 20000, techCommissionPct: 35 });
    assert.equal(bill.totalAmount, 80000);
    assert.equal(bill.techCommission, 7000);
    const entry = buildJobCardEntryInput({ date: "2026-12-26", desc: "كرت صيانة", totalAmount: bill.totalAmount, paymentMode: "cash" });
    assertBalanced(entry);
  });
});

describe("auto-ops: showroom, rental & transport", () => {
  it("computes landed cost, consignment brokerage, installment plan, and rental settlement", () => {
    assert.equal(computeVehicleLandedCost({ purchaseCost: 40000, shippingCost: 2000, customsCost: 5000, detailingCost: 500 }), 47500);
    const cons = computeConsignmentSale(10000, 3);
    assert.equal(cons.brokerageFee, 300);
    assert.equal(cons.ownerPayout, 9700);
    const inst = computeInstallmentPlan({ totalPrice: 10000, downPayment: 1000, months: 3 });
    assert.equal(inst.financedAmount, 9000);
    assert.equal(inst.monthlyInstallment, 3000);

    const rent = computeRentalSettlement({
      ratePerPeriod: 25000, periodsCount: 4, odometerOut: 1000, odometerIn: 1750, allowedKm: 600, excessKmRate: 100, depositAmount: 50000,
    });
    assert.equal(rent.baseRental, 100000);
    assert.equal(rent.excessKm, 150);
    assert.equal(rent.excessCharge, 15000);
    assert.equal(rent.refundFromDeposit, 35000);
  });

  it("computes branch clearing, trip settlement net profit, and balanced trip entries", () => {
    const clearing = computeBranchClearingSummary([
      { id: "1", waybillNo: "W1", date: "2026-12-26", senderName: "A", receiverName: "B", fromBranch: "صنعاء", toBranch: "عدن", parcelDesc: "X", weightKg: 5, amount: 10000, payMode: "prepaid", status: "in_office" },
      { id: "2", waybillNo: "W2", date: "2026-12-26", senderName: "C", receiverName: "D", fromBranch: "صنعاء", toBranch: "عدن", parcelDesc: "Y", weightKg: 5, amount: 4000, payMode: "cod", status: "in_office" },
    ]);
    assert.equal(clearing[0].netDueToDestination, 6000);

    const trip = computeTripSettlement({
      ticketRevenue: 900000, cargoRevenue: 100000, dieselCost: 250000, tollsAndTips: 50000, roadMaintenance: 0, driverAssistantPay: 100000,
    });
    assert.equal(trip.totalRevenue, 1000000);
    assert.equal(trip.totalExpenses, 400000);
    assert.equal(trip.netProfit, 600000);
    const entry = buildTripSettlementEntryInput({ date: "2026-12-26", desc: "رحلة", totalRevenue: trip.totalRevenue, totalExpenses: trip.totalExpenses });
    assertBalanced(entry);
  });
});
