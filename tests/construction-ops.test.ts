import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildBreakageEntryInput,
  buildSurplusReturnEntryInput,
  buildTripRevenueEntryInput,
  buildVehicleExpenseEntryInput,
  checkShadeMismatch,
  computeCeramicCartonOrder,
  computeDriverWage,
  computeEngineerCustodyBalance,
  computePaintTintTotal,
  computePartialDeliveryBalance,
  computeProgressCertificate,
  computeProjectVariance,
  computeTechInvoiceSummary,
  computeVehicleProfitSummary,
  computeWorkshopDimensionJob,
} from "../src/lib/construction-ops.ts";

function assertBalanced(entry: { lines: { dr: number; cr: number }[] }) {
  const dr = Math.round(entry.lines.reduce((s, l) => s + l.dr, 0) * 100) / 100;
  const cr = Math.round(entry.lines.reduce((s, l) => s + l.cr, 0) * 100) / 100;
  assert.equal(dr, cr, `Expected balanced entry, got dr=${dr}, cr=${cr}`);
}

describe("construction-ops: building materials", () => {
  it("computes driver wages, vehicle net profit, and partial delivery balance", () => {
    assert.equal(computeDriverWage({ mode: "per_trip", rate: 8000, tripRevenue: 60000, tripsCount: 2 }), 16000);
    assert.equal(computeDriverWage({ mode: "percent", rate: 10, tripRevenue: 60000 }), 6000);
    assert.equal(computeDriverWage({ mode: "fixed_monthly", rate: 150000, tripRevenue: 0 }), 150000);

    const summary = computeVehicleProfitSummary(
      "A-1",
      [{ id: "1", date: "2026-12-26", plateNo: "A-1", driverName: "Ali", material: "كري", unit: "رد", qty: 1, zoneOrDistance: "X", tripRevenue: 60000, currency: "YER", driverPayMode: "per_trip", driverRate: 8000, driverWage: 8000 }],
      [{ id: "e1", date: "2026-12-26", plateNo: "A-1", category: "diesel", desc: "fuel", amount: 17000 }],
    );
    assert.equal(summary.netProfit, 35000);

    const bal = computePartialDeliveryBalance({ totalQtyPaid: 100, deliveredQty: 40 });
    assert.equal(bal.remainingQty, 60);
    assert.equal(bal.completionPct, 40);
    assert.equal(bal.completed, false);
  });

  it("builds balanced trip revenue journal entry", () => {
    const entry = buildTripRevenueEntryInput({ date: "2026-12-26", desc: "نقلة", amount: 55000, paymentMode: "credit" });
    assertBalanced(entry);
    assert.equal(entry.lines[0].acc, "1121");
    assert.equal(entry.lines[1].acc, "4101");
  });

  it("builds balanced vehicle expense journal entry (Dr 5204 / Cr 1101)", () => {
    const entry = buildVehicleExpenseEntryInput({
      date: "2026-12-28",
      plateNo: "أ 7412",
      category: "diesel",
      desc: "ديزل 80 لتر",
      amount: 32000,
    });
    assertBalanced(entry);
    assert.equal(entry.lines[0].acc, "5204");
    assert.equal(entry.lines[1].acc, "1101");
  });
});

describe("construction-ops: plumbing, paint & workshops", () => {
  it("computes technician invoice net/commission/points and paint tinting total", () => {
    const inv = computeTechInvoiceSummary({ grossAmount: 100000, returnedAmount: 20000, commissionPct: 5 });
    assert.equal(inv.netAmount, 80000);
    assert.equal(inv.commissionAmount, 4000);
    assert.equal(inv.loyaltyPoints, 80);

    const retEntry = buildSurplusReturnEntryInput({ date: "2026-12-26", desc: "مرتجع", amount: 20000, refundMode: "credit" });
    assertBalanced(retEntry);
    assert.equal(retEntry.lines[0].acc, "4102");

    const paint = computePaintTintTotal({ baseQty: 2, baseUnitPrice: 18000, tinterCost: 3500 });
    assert.equal(paint.totalPrice, 39500);
  });

  it("computes workshop dimensions in m² and linear meter modes with net profit", () => {
    const areaJob = computeWorkshopDimensionJob({
      calcMode: "area_m2", lengthM: 2, widthM: 1.5, qty: 2, unitPrice: 40000,
      depositPaid: 100000, materialCost: 110000, laborInstallCost: 30000,
    });
    assert.equal(areaJob.measuredUnits, 6);
    assert.equal(areaJob.totalPrice, 240000);
    assert.equal(areaJob.remainingBalance, 140000);
    assert.equal(areaJob.netProfit, 100000);

    const linearJob = computeWorkshopDimensionJob({
      calcMode: "linear_m", lengthM: 3.5, widthM: 0.6, qty: 2, unitPrice: 20000,
      depositPaid: 0, materialCost: 50000, laborInstallCost: 10000,
    });
    assert.equal(linearJob.measuredUnits, 7);
    assert.equal(linearJob.totalPrice, 140000);
  });
});

describe("construction-ops: ceramic & contracting", () => {
  it("converts m² to rounded-up cartons and detects shade/tone mixing", () => {
    const order = computeCeramicCartonOrder({
      requiredAreaM2: 25, m2PerCarton: 1.44, wastePct: 0, pricePerM2: 7500, cuttingLinearM: 10, cuttingRatePerM: 1500,
    });
    assert.equal(order.cartonsRequired, 18); // ceil(25 / 1.44) = 18
    assert.equal(order.actualAreaBilledM2, 25.92);
    assert.equal(order.cuttingAmount, 15000);
    assert.equal(order.totalAmount, 209400);

    const lots = [
      { id: "1", skuName: "Porcelain", shadeCode: "A1", m2PerCarton: 1.44, availableCartons: 10, pricePerM2: 7500 },
      { id: "2", skuName: "Porcelain", shadeCode: "B2", m2PerCarton: 1.44, availableCartons: 12, pricePerM2: 7500 },
    ];
    const mix = checkShadeMismatch(lots, "Porcelain", 18);
    assert.equal(mix.singleLotAvailable, false);
    assert.ok(mix.warning);

    const brkEntry = buildBreakageEntryInput({ date: "2026-12-26", desc: "كسر", lossAmount: 21600 });
    assertBalanced(brkEntry);
    assert.equal(brkEntry.lines[0].acc, "5210");
    assert.equal(brkEntry.lines[1].acc, "1131");
  });

  it("computes project variance, progress certificates with deductions, and engineer custody balance", () => {
    const v = computeProjectVariance({ estimatedBudget: 1000000, actualCost: 750000, billedAmount: 820000 });
    assert.equal(v.budgetVariance, 250000);
    assert.equal(v.profitSoFar, 70000);

    const cert = computeProgressCertificate({
      boqValue: 1000000, completionPct: 60, previousBilled: 400000, retentionPct: 5, advanceDeductionPct: 10,
    });
    assert.equal(cert.earnedCumulative, 600000);
    assert.equal(cert.currentGross, 200000);
    assert.equal(cert.retentionAmount, 10000);
    assert.equal(cert.advanceDeductionAmount, 20000);
    assert.equal(cert.netPayable, 170000);

    const cust = computeEngineerCustodyBalance({
      disbursedAmount: 500000,
      expenses: [{ id: "1", date: "2026-12-26", desc: "عمال", amount: 300000 }],
    });
    assert.equal(cust.totalSpent, 300000);
    assert.equal(cust.netBalance, 200000);
  });
});
