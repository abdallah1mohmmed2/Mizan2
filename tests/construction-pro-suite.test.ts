import assert from "node:assert/strict";
import test from "node:test";
import { validateEntry } from "../src/lib/accounting";
import {
  DEFAULT_CONSTRUCTION_STATE,
  buildSurplusReturnEntryInput,
  buildTripRevenueEntryInput,
} from "../src/lib/construction-ops";
import {
  buildCrusherPaymentEntry,
  buildCrusherPurchaseEntry,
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
  summarizeBuildingMaterialsOps,
} from "../src/lib/construction-pro-suite";
import { createStoredProfile, getRetailOpsNavLabel, resolveBusinessProfile } from "../src/lib/business-profiles";
import { getSectionUiConfig } from "../src/lib/section-ui-config";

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

test("building materials pro: crusher purchase/payment entries and KPI summary", () => {
  // Full cash
  const cashBuy = buildCrusherPurchaseEntry({
    date: "2026-12-28",
    supplierName: "كسارة جبل حدة",
    material: "كري 3/4",
    qtyText: "4 ردود",
    amount: 200000,
    paidAmount: 200000,
  });
  assert.equal(validateEntry(cashBuy, "post").length, 0);
  assert.equal(cashBuy.lines.length, 2);
  assert.equal(cashBuy.lines[0].acc, "1131");
  assert.equal(cashBuy.lines[1].acc, "1101");

  // Partial credit with supplierPartyId
  const partialBuy = buildCrusherPurchaseEntry({
    date: "2026-12-28",
    supplierName: "مصنع الإسمنت الوطني",
    supplierPartyId: "S01",
    material: "إسمنت",
    amount: 500000,
    paidAmount: 200000,
  });
  assert.equal(validateEntry(partialBuy, "post").length, 0);
  assert.equal(partialBuy.lines.length, 3);
  assert.equal(partialBuy.lines[2].acc, "2101");
  assert.equal(partialBuy.lines[2].party, "S01");
  assert.equal(partialBuy.lines[2].cr, 300000);

  // Full credit
  const creditBuy = buildCrusherPurchaseEntry({
    date: "2026-12-28",
    supplierName: "كسارة النصر",
    supplierPartyId: "S02",
    material: "رمل ناعم",
    amount: 120000,
    paidAmount: 0,
  });
  assert.equal(validateEntry(creditBuy, "post").length, 0);
  assert.equal(creditBuy.lines.length, 2);
  assert.equal(creditBuy.lines[1].acc, "2101");

  // Payable settlement
  const pay = buildCrusherPaymentEntry({
    date: "2026-12-28",
    supplierName: "مصنع الإسمنت الوطني",
    supplierPartyId: "S01",
    amount: 150000,
    note: "دفعة أولى",
  });
  assert.equal(validateEntry(pay, "post").length, 0);
  assert.equal(pay.lines[0].acc, "2101");
  assert.equal(pay.lines[0].party, "S01");
  assert.equal(pay.lines[1].acc, "1101");

  const summary = summarizeBuildingMaterialsOps(
    {
      trips: [
        {
          id: "t1", date: "2026-12-28", plateNo: "أ 7412", driverName: "سالم",
          material: "كري", unit: "رد", qty: 1, zoneOrDistance: "حدة",
          tripRevenue: 80000, currency: "YER", driverPayMode: "per_trip", driverRate: 10000, driverWage: 10000,
        },
      ],
      vehicleExpenses: [{ id: "e1", date: "2026-12-28", plateNo: "أ 7412", category: "diesel", desc: "ديزل", amount: 25000 }],
      prepaidOrders: [
        { id: "po1", date: "2026-12-28", customerName: "مقاول", material: "إسمنت", unit: "كيس", totalQtyPaid: 100, deliveredQty: 40, currency: "YER", totalAmountPaid: 400000, deliveries: [] },
        { id: "po2", date: "2026-12-28", customerName: "مقاول 2", material: "رمل", unit: "رد", totalQtyPaid: 2, deliveredQty: 2, currency: "YER", totalAmountPaid: 90000, deliveries: [] },
      ],
    },
    {
      driverPayouts: [{ id: "dp1", date: "2026-12-28", driverName: "سالم", amount: 4000 }],
      crusherAccounts: [{ id: "cr1", date: "2026-12-28", supplierName: "كسارة", material: "كري", qtyText: "5 ردود", amount: 300000, paidAmount: 100000 }],
      weighTickets: [{ id: "wb1", date: "2026-12-28", plateNo: "أ 7412", driverName: "سالم", material: "كري", supplierOrCrusher: "كسارة", grossKg: 30000, tareKg: 12000, netKg: 18000 }],
    },
  );
  assert.equal(summary.totalTrips, 1);
  assert.equal(summary.totalRevenue, 80000);
  assert.equal(summary.netFleetProfit, 45000);
  assert.equal(summary.unpaidDriverBalance, 6000);
  assert.equal(summary.openPrepaidOrders, 1);
  assert.equal(summary.totalCrusherDue, 200000);
  assert.equal(summary.totalWeighTickets, 1);
});

test("building_materials profile and section config completeness", () => {
  const profile = resolveBusinessProfile(createStoredProfile("building_materials"));
  assert.equal(profile.features.quickPriceBoard, true);
  assert.equal(profile.features.wasteTracking, true);
  assert.equal(getRetailOpsNavLabel(profile), "أسعار اليوم والتالف");
  assert.ok(profile.defaultUnits.length >= 10);

  const cfg = getSectionUiConfig(profile);
  assert.equal(cfg.items.defaultOpenSections.prices, true);
  assert.ok(cfg.items.suggestedCategories.length >= 10);
  assert.equal(cfg.pos.modeChips.length, 5);
  assert.ok(cfg.pos.modeChips.includes("ميزان بسكول"));
});
