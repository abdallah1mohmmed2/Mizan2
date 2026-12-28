import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildFuelShiftEntryInput,
  buildWaterBillingEntryInput,
  computeCostPerKwh,
  computeGasCustodyBalance,
  computeGasTruckSettlement,
  computePartnerDistribution,
  computePowerLoss,
  computePumpSessionBilling,
  computePumpShiftReconciliation,
  computeSolarBundleTotal,
  computeSubscriberBill,
  computeTankDipstickVariance,
  computeWaterMeterTieredBill,
  computeWorkerWage,
  lookupWarrantyBySerial,
  validatePowerMeterReading,
} from "../src/lib/stations-ops.ts";

function assertBalanced(entry: { lines: { dr: number; cr: number }[] }) {
  const dr = Math.round(entry.lines.reduce((s, l) => s + l.dr, 0) * 100) / 100;
  const cr = Math.round(entry.lines.reduce((s, l) => s + l.cr, 0) * 100) / 100;
  assert.equal(dr, cr, `Expected balanced entry, got dr=${dr}, cr=${cr}`);
}

describe("stations-ops: water stations", () => {
  it("computes cloud/weak-sun deduction for solar and ignores it for diesel", () => {
    const solar = computePumpSessionBilling({
      energyMode: "solar",
      rawMinutes: 120,
      cloudDeductionMinutes: 15,
      cloudDeductionPct: 10,
      hourlyRate: 4000,
    });
    assert.equal(solar.deductedMinutes, 27); // 15 + 12
    assert.equal(solar.effectiveMinutes, 93);
    assert.equal(solar.totalAmount, 6200);

    const diesel = computePumpSessionBilling({
      energyMode: "diesel",
      rawMinutes: 120,
      cloudDeductionMinutes: 30,
      cloudDeductionPct: 20,
      hourlyRate: 4000,
    });
    assert.equal(diesel.deductedMinutes, 0);
    assert.equal(diesel.effectiveMinutes, 120);
    assert.equal(diesel.totalAmount, 8000);
  });

  it("computes tiered drinking water bills and rejects reversed readings", () => {
    const bad = computeWaterMeterTieredBill({
      previousReading: 200, currentReading: 190, fixedFee: 1000, tier1LimitM3: 15, tier1Rate: 300, tier2Rate: 500,
    });
    assert.equal(bad.valid, false);
    const ok = computeWaterMeterTieredBill({
      previousReading: 100, currentReading: 125, fixedFee: 1000, tier1LimitM3: 15, tier1Rate: 300, tier2Rate: 500,
    });
    assert.equal(ok.valid, true);
    assert.equal(ok.consumedM3, 25);
    assert.equal(ok.tier1M3, 15);
    assert.equal(ok.tier2M3, 10);
    assert.equal(ok.totalDue, 10500);
  });

  it("distributes net profit across partners with remainder safety", () => {
    const dist = computePartnerDistribution({
      totalRevenue: 1000,
      totalExpenses: 0,
      partners: [
        { name: "A", sharePct: 33.33 },
        { name: "B", sharePct: 33.33 },
        { name: "C", sharePct: 33.34 },
      ],
    });
    const sum = Math.round(dist.shares.reduce((s, p) => s + p.amount, 0) * 100) / 100;
    assert.equal(sum, 1000);
  });

  it("computes worker wages for fixed, hourly, and percent modes", () => {
    assert.equal(computeWorkerWage({ mode: "fixed", value: 90000, hoursWorked: 0, revenue: 0 }), 90000);
    assert.equal(computeWorkerWage({ mode: "hourly", value: 1500, hoursWorked: 12, revenue: 0 }), 18000);
    assert.equal(computeWorkerWage({ mode: "percent", value: 10, hoursWorked: 0, revenue: 250000 }), 25000);
  });

  it("builds balanced water billing journal entry", () => {
    const entry = buildWaterBillingEntryInput({
      date: "2026-12-25", desc: "ضخ", amount: 12500, paymentMode: "credit", partyId: "P1",
    });
    assertBalanced(entry);
    assert.equal(entry.lines[0].acc, "1121");
    assert.equal(entry.lines[1].acc, "4101");
  });
});

describe("stations-ops: power stations", () => {
  it("validates meter readings and flags abnormal jumps", () => {
    assert.equal(validatePowerMeterReading(500, 490).valid, false);
    const jump = validatePowerMeterReading(100, 2600, 2000);
    assert.equal(jump.valid, true);
    assert.equal(jump.consumed, 2500);
    assert.ok(jump.warning);
  });

  it("computes power loss %, cost per kWh, and subscriber bill", () => {
    const loss = computePowerLoss(10000, 8500);
    assert.equal(loss.lossKwh, 1500);
    assert.equal(loss.lossPct, 15);
    assert.equal(computeCostPerKwh(250000, 1000), 250);
    const bill = computeSubscriberBill({ consumed: 100, rate: 300, monthlyFee: 1000, arrears: 5000, reconnectFee: 3000 });
    assert.equal(bill.energyCharge, 30000);
    assert.equal(bill.totalDue, 39000);
  });
});

describe("stations-ops: fuel stations", () => {
  it("reconciles pump shifts and computes dipstick evaporation variance", () => {
    const shift = computePumpShiftReconciliation({
      openingMeter: 1000, closingMeter: 1100, unitPrice: 900, cash: 80000, creditCoupons: 8000, card: 0,
    });
    assert.equal(shift.valid, true);
    assert.equal(shift.litersSold, 100);
    assert.equal(shift.expectedAmount, 90000);
    assert.equal(shift.variance, -2000);

    const tank = computeTankDipstickVariance({
      openingLiters: 10000, deliveriesLiters: 5000, pumpSalesLiters: 4000, measuredLiters: 10890,
    });
    assert.equal(tank.bookBalance, 11000);
    assert.equal(tank.varianceLiters, -110);
    assert.ok(tank.evaporationPct > 0);
  });

  it("builds balanced fuel shift entries for shortage and overage", () => {
    const shortage = buildFuelShiftEntryInput({
      date: "2026-12-25", desc: "وردية 1", cash: 80000, creditCoupons: 8000, expectedAmount: 90000,
    });
    assertBalanced(shortage);
    assert.ok(shortage.lines.some((l) => l.acc === "5210" && l.dr === 2000));

    const overage = buildFuelShiftEntryInput({
      date: "2026-12-25", desc: "وردية 2", cash: 92000, creditCoupons: 0, expectedAmount: 90000,
    });
    assertBalanced(overage);
    assert.ok(overage.lines.some((l) => l.acc === "4202" && l.cr === 2000));
  });
});

describe("stations-ops: gas & solar", () => {
  it("computes gas custody totals and truck evening settlement", () => {
    const bal = computeGasCustodyBalance([
      { full: 100, empty: 50, damaged: 2 },
      { full: 20, empty: 10, damaged: 1 },
    ]);
    assert.equal(bal.grandTotal, 183);
    const truck = computeGasTruckSettlement({
      dispatchedFull: 50, soldCash: 30, soldCredit: 10, returnedEmpty: 38, remainingFull: 9, unitPrice: 7500,
    });
    assert.equal(truck.totalSold, 40);
    assert.equal(truck.missingEmpty, 2);
    assert.equal(truck.missingCylinders, 1);
    assert.equal(truck.cashDue, 225000);
  });

  it("checks solar warranty expiry status and bundle quote with scrap trade-in", () => {
    const res = lookupWarrantyBySerial([
      { id: "1", serialNo: "SN-A", category: "battery", model: "Gel 200", customerName: "Ali", soldDate: "2025-12-01", warrantyMonths: 12 },
      { id: "2", serialNo: "SN-B", category: "panel", model: "550W", customerName: "Omar", soldDate: "2026-01-01", warrantyMonths: 120 },
    ], "", "2026-12-25");
    assert.equal(res[0].status, "expired");
    assert.equal(res[1].status, "active");

    const bundle = computeSolarBundleTotal([{ name: "Panel", qty: 4, unitPrice: 50000 }], 25000, 30000);
    assert.equal(bundle.grossTotal, 225000);
    assert.equal(bundle.netAfterScrap, 195000);
  });
});
