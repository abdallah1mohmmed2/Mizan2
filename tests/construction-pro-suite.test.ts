import assert from "node:assert/strict";
import test from "node:test";
import { validateEntry } from "../src/lib/accounting";
import {
  DEFAULT_CONSTRUCTION_STATE,
  buildSurplusReturnEntryInput,
  buildTripRevenueEntryInput,
} from "../src/lib/construction-ops";
import {
  buildCustodyExpenseEntry,
  buildDriverPayoutEntry,
  buildPrepaidAdvanceEntry,
  buildProgressCertificateEntry,
  buildTechCommissionPayoutEntry,
  buildWorkshopDepositEntry,
  computeBoqItemSummary,
  computeDriverAccountSummary,
  computeMultiRoomCartons,
  computeProjectBoqTotals,
  computeSubcontractorBalance,
  computeUnitConversion,
  computeWeighbridgeNetKg,
  deductCartonsFromLot,
  optimizeLinearCuts,
} from "../src/lib/construction-pro-suite";

test("DEFAULT_CONSTRUCTION_STATE contains zero hardcoded demo records", () => {
  assert.equal(DEFAULT_CONSTRUCTION_STATE.trips.length, 0);
  assert.equal(DEFAULT_CONSTRUCTION_STATE.vehicleExpenses.length, 0);
  assert.equal(DEFAULT_CONSTRUCTION_STATE.prepaidOrders.length, 0);
  assert.equal(DEFAULT_CONSTRUCTION_STATE.techInvoices.length, 0);
  assert.equal(DEFAULT_CONSTRUCTION_STATE.paintRecipes.length, 0);
  assert.equal(DEFAULT_CONSTRUCTION_STATE.workshopJobs.length, 0);
  assert.equal(DEFAULT_CONSTRUCTION_STATE.ceramicLots.length, 0);
  assert.equal(DEFAULT_CONSTRUCTION_STATE.projects.length, 0);
  assert.equal(DEFAULT_CONSTRUCTION_STATE.custodies.length, 0);
});

test("building materials pro: weighbridge net kg, driver summary, balanced entries", () => {
  assert.equal(computeWeighbridgeNetKg(32000, 12500), 19500);
  assert.equal(computeWeighbridgeNetKg(10000, 12000), 0);

  const summary = computeDriverAccountSummary(
    [
      {
        id: "t1", date: "2026-12-27", plateNo: "أ 1", driverName: "خالد",
        material: "كري", unit: "رد", qty: 1, zoneOrDistance: "X",
        tripRevenue: 60000, currency: "YER", driverPayMode: "per_trip", driverRate: 8000, driverWage: 8000,
      },
      {
        id: "t2", date: "2026-12-27", plateNo: "أ 1", driverName: "خالد",
        material: "نيس", unit: "رد", qty: 1, zoneOrDistance: "Y",
        tripRevenue: 50000, currency: "YER", driverPayMode: "per_trip", driverRate: 8000, driverWage: 8000,
      },
    ],
    [{ id: "p1", date: "2026-12-27", driverName: "خالد", amount: 10000 }],
  );
  assert.equal(summary[0].earned, 16000);
  assert.equal(summary[0].paid, 10000);
  assert.equal(summary[0].balance, 6000);

  assert.equal(validateEntry(buildDriverPayoutEntry({ date: "2026-12-27", driverName: "خالد", amount: 6000 }), "post").length, 0);
  assert.equal(validateEntry(buildPrepaidAdvanceEntry({ date: "2026-12-27", customerName: "عميل", material: "إسمنت", amount: 250000 }), "post").length, 0);
  assert.equal(validateEntry(buildTripRevenueEntryInput({ date: "2026-12-27", desc: "نقلة", amount: 60000, paymentMode: "credit", partyId: "C01" }), "post").length, 0);
});

test("plumbing & paint pro: unit conversion and balanced entries", () => {
  assert.equal(computeUnitConversion(2, 100), 200);
  assert.equal(validateEntry(buildTechCommissionPayoutEntry({ date: "2026-12-27", technicianName: "عادل", amount: 12000 }), "post").length, 0);
  assert.equal(validateEntry(buildSurplusReturnEntryInput({ date: "2026-12-27", desc: "مرتجع", amount: 15000, refundMode: "credit", partyId: "C01" }), "post").length, 0);
});

test("workshop pro: 1D cutting optimizer respects kerf and minimizes bars", () => {
  const res = optimizeLinearCuts({
    stockLengthMm: 6000,
    kerfMm: 4,
    pieces: [
      { lengthMm: 3000, qty: 2 },
      { lengthMm: 2990, qty: 2 },
    ],
  });
  // 3000 + 4 + 2990 = 5994 <= 6000 → fits in exactly 2 bars!
  assert.equal(res.barsCount, 2);
  assert.equal(res.bars[0].wasteMm, 6);
  assert.ok(res.efficiencyPct > 99);
  assert.equal(validateEntry(buildWorkshopDepositEntry({ date: "2026-12-27", customerName: "عميل", profileSpec: "دبل", amount: 100000 }), "post").length, 0);
});

test("ceramic pro: multi-room carton calculation and immutable stock deduction", () => {
  const mr = computeMultiRoomCartons({
    rooms: [
      { id: "1", name: "غرفة 1", lengthM: 5, widthM: 4, deductAreaM2: 0 },
      { id: "2", name: "غرفة 2", lengthM: 4, widthM: 3, deductAreaM2: 2 },
    ],
    m2PerCarton: 1.44,
    wastePct: 5,
    pricePerM2: 7500,
  });
  assert.equal(mr.netAreaM2, 30);
  assert.equal(mr.areaWithWasteM2, 31.5);
  assert.equal(mr.cartonsRequired, 22);

  const after = deductCartonsFromLot(
    [{ id: "L1", skuName: "بورسلان", shadeCode: "A1", m2PerCarton: 1.44, availableCartons: 30, pricePerM2: 7500 }],
    "بورسلان",
    "A1",
    8,
  );
  assert.equal(after[0].availableCartons, 22);
});

test("contracting pro: BOQ totals, subcontractor balance, and balanced entries", () => {
  const item = {
    id: "B1", projectId: "P1", code: "1.1", description: "خرسانة", unit: "م³",
    contractQty: 100, unitRate: 50000, prevExecutedQty: 40, currExecutedQty: 20,
  };
  const s = computeBoqItemSummary(item);
  assert.equal(s.contractTotal, 5000000);
  assert.equal(s.cumExecutedQty, 60);
  assert.equal(s.pct, 60);

  const tot = computeProjectBoqTotals([item]);
  assert.equal(tot.completionPct, 60);
  assert.equal(tot.currentTotal, 1000000);

  const sub = computeSubcontractorBalance({
    id: "S1", projectId: "P1", name: "سباك", scope: "صحي",
    contractValue: 1000000, certifiedAmount: 400000, paidAmount: 300000, retentionPct: 5,
  });
  assert.equal(sub.retentionHeld, 20000);
  assert.equal(sub.netPayable, 80000);

  assert.equal(validateEntry(buildProgressCertificateEntry({ date: "2026-12-27", certNo: "IPC-1", projectName: "برج", netPayable: 850000, partyId: "C01" }), "post").length, 0);
  assert.equal(validateEntry(buildCustodyExpenseEntry({ date: "2026-12-27", engineerName: "طارق", projectName: "برج", desc: "أجور", amount: 50000 }), "post").length, 0);
});
