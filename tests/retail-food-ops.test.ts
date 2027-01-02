import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildQatCycleEntryInput,
  buildWasteEntryInput,
  classifyExpiryItems,
  computeAmountFromWeight,
  computeBlendSummary,
  computeDisassemblyPlan,
  computeLoyaltyPoints,
  computePriceMargin,
  computePromoDiscount,
  computeQatCycleSettlement,
  computeRepSettlement,
  computeWeightFromAmount,
  ean13CheckDigit,
  findItemsMissingBarcode,
  generateInternalBarcode,
  generateUniqueInternalBarcode,
  parseScaleBarcode,
} from "../src/lib/retail-food-ops";
import { BUSINESS_PROFILES, createStoredProfile, getNavLabel, resolveBusinessProfile } from "../src/lib/business-profiles";
import { getSectionUiConfigById } from "../src/lib/section-ui-config";
import { getAgriSafetyAlert } from "../src/lib/sector-deep-links";
import { isNavSlugVisible } from "../src/lib/ui-visibility";

function sumDrCr(lines: { dr: number; cr: number }[]) {
  const dr = Math.round(lines.reduce((s, l) => s + l.dr, 0) * 100) / 100;
  const cr = Math.round(lines.reduce((s, l) => s + l.cr, 0) * 100) / 100;
  return { dr, cr };
}

describe("retail-food-ops: barcodes & weight calculators", () => {
  it("computes valid EAN-13 check digits and internal barcodes", () => {
    assert.equal(ean13CheckDigit("200000000001"), "5");
    const generated = generateInternalBarcode("12345");
    assert.equal(generated.length, 13);
    assert.ok(generated.startsWith("200"));
    assert.equal(generated[12], ean13CheckDigit(generated.slice(0, 12)));
  });

  it("parses electronic scale barcodes for weight (20/22) and price (21) and rejects invalid EAN-13 check digits", () => {
    const weight20 = parseScaleBarcode("2000101015000");
    assert.ok(weight20);
    assert.equal(weight20.prefix, "20");
    assert.equal(weight20.pluCode, "101");
    assert.equal(weight20.mode, "weight");
    assert.equal(weight20.value, 1.5);

    const weight22 = parseScaleBarcode("2200007002504");
    assert.ok(weight22);
    assert.equal(weight22.mode, "weight");
    assert.equal(weight22.pluCode, "7");
    assert.equal(weight22.value, 0.25);

    const price21 = parseScaleBarcode("2100042030008");
    assert.ok(price21);
    assert.equal(price21.mode, "price");
    assert.equal(price21.pluCode, "42");
    assert.equal(price21.value, 3000);

    // Invalid EAN-13 check digits must be rejected
    assert.equal(parseScaleBarcode("2000101015005"), null);
    assert.equal(parseScaleBarcode("2200007002501"), null);
    assert.equal(parseScaleBarcode("2100042030009"), null);
    assert.equal(parseScaleBarcode("6281000000012"), null);
    assert.equal(parseScaleBarcode("2000101000000"), null);
    assert.equal(parseScaleBarcode("12345"), null);
  });

  it("converts between amount and weight accurately", () => {
    assert.equal(computeWeightFromAmount(3000, 6000), 0.5);
    assert.equal(computeWeightFromAmount(1000, 3000), 0.333);
    assert.equal(computeAmountFromWeight(1.25, 4000), 5000);
    assert.equal(computeWeightFromAmount(0, 5000), 0);
  });
});

describe("retail-food-ops: disassembly & waste vouchers", () => {
  it("allocates carcass disassembly cost fairly with zero rounding drift", () => {
    const plan = computeDisassemblyPlan({
      inputWeightKg: 20,
      inputUnitCost: 4500,
      cuts: [
        { id: "1", name: "لحم هبر", weightKg: 10, valueWeight: 7000 },
        { id: "2", name: "عظم", weightKg: 4, valueWeight: 2000 },
        { id: "3", name: "كبدة", weightKg: 2, valueWeight: 6000 },
      ],
    });
    assert.equal(plan.ok, true);
    assert.equal(plan.inputTotalCost, 90000);
    assert.equal(plan.netOutputKg, 16);
    assert.equal(plan.wasteKg, 4);
    assert.equal(plan.wastePct, 20);
    const allocatedSum = Math.round(plan.cuts.reduce((s, c) => s + c.allocatedCostTotal, 0) * 100) / 100;
    assert.equal(allocatedSum, 90000);
    assert.ok(plan.cuts[0].unitCostPerKg > plan.cuts[1].unitCostPerKg);
  });

  it("rejects disassembly when output weight exceeds input weight", () => {
    const plan = computeDisassemblyPlan({
      inputWeightKg: 10,
      inputUnitCost: 3000,
      cuts: [{ id: "1", name: "لحم", weightKg: 12 }],
    });
    assert.equal(plan.ok, false);
    assert.ok(plan.error);
  });

  it("builds balanced waste journal entry (Dr 5210 / Cr 1131)", () => {
    const entry = buildWasteEntryInput({
      date: "2026-12-25",
      itemName: "طماطم",
      quantity: 3.5,
      unit: "كجم",
      unitCost: 800,
      reason: "تلف يومي",
      baseCurrency: "YER",
    });
    assert.ok(entry);
    const totals = sumDrCr(entry.lines);
    assert.equal(totals.dr, 2800);
    assert.equal(totals.cr, 2800);
    assert.equal(entry.lines[0].acc, "5210");
    assert.equal(entry.lines[1].acc, "1131");
  });
});

describe("retail-food-ops: promos, loyalty, blends & reps", () => {
  it("computes percentage and buy-X-get-Y promo discounts", () => {
    const pct = computePromoDiscount({
      quantity: 4,
      unitPrice: 500,
      promoType: "percent",
      percent: 15,
    });
    assert.equal(pct.gross, 2000);
    assert.equal(pct.discount, 300);
    assert.equal(pct.net, 1700);

    const bogo = computePromoDiscount({
      quantity: 6,
      unitPrice: 500,
      promoType: "buy_x_get_y",
      buyX: 2,
      getY: 1,
    });
    assert.equal(bogo.freeQty, 2);
    assert.equal(bogo.discount, 1000);
    assert.equal(bogo.net, 2000);

    assert.equal(computeLoyaltyPoints(2050, 100), 20);
  });

  it("computes compound spice/honey blend cost per kg and 100g", () => {
    const summary = computeBlendSummary([
      { name: "هيل", grams: 500, costPerKg: 10000 },
      { name: "كمون", grams: 500, costPerKg: 4000 },
    ]);
    assert.equal(summary.totalGrams, 1000);
    assert.equal(summary.totalCost, 7000);
    assert.equal(summary.costPerKg, 7000);
    assert.equal(summary.costPer100g, 700);
  });

  it("computes bakery distributor settlement accurately", () => {
    const res = computeRepSettlement({
      dispatchQty: 100,
      returnedQty: 10,
      unitPrice: 100,
      commissionPct: 10,
    });
    assert.equal(res.soldQty, 90);
    assert.equal(res.returnPct, 10);
    assert.equal(res.grossSales, 9000);
    assert.equal(res.commissionAmount, 900);
    assert.equal(res.netDueFromRep, 8100);
  });
});

describe("retail-food-ops: qat daily market cycle settlement", () => {
  it("handles commission mode with supplier-borne expenses and balanced ledger entry", () => {
    const input = {
      date: "2026-12-25",
      supplierName: "أبو علي",
      mode: "commission" as const,
      directPurchaseCost: 0,
      commissionType: "percent" as const,
      commissionValue: 10,
      cashSales: 60000,
      creditSales: 40000,
      expenses: 5000,
      expenseBearer: "supplier" as const,
    };
    const res = computeQatCycleSettlement(input);
    assert.equal(res.grossSales, 100000);
    assert.equal(res.commissionAmount, 10000);
    assert.equal(res.supplierDue, 85000);
    assert.equal(res.traderNetProfit, 10000);

    const entry = buildQatCycleEntryInput(input, "YER");
    assert.ok(entry);
    const totals = sumDrCr(entry.lines);
    assert.equal(totals.dr, totals.cr);
    // P&L net: 4101 (100k) - 5101 (85k) - 5204 (5k) = 10k exact commission
    const rev = entry.lines.filter((l) => l.acc === "4101").reduce((s, l) => s + l.cr - l.dr, 0);
    const cogs = entry.lines.filter((l) => l.acc === "5101").reduce((s, l) => s + l.dr - l.cr, 0);
    const exp = entry.lines.filter((l) => l.acc === "5204").reduce((s, l) => s + l.dr - l.cr, 0);
    assert.equal(rev - cogs - exp, 10000);
  });

  it("handles commission fixed mode with trader-borne expenses", () => {
    const res = computeQatCycleSettlement({
      date: "2026-12-25",
      supplierName: "مورد",
      mode: "commission",
      directPurchaseCost: 0,
      commissionType: "fixed",
      commissionValue: 12000,
      cashSales: 80000,
      creditSales: 0,
      expenses: 3000,
      expenseBearer: "trader",
    });
    assert.equal(res.supplierDue, 68000);
    assert.equal(res.traderNetProfit, 9000);
  });

  it("handles direct purchase mode with balanced ledger entry", () => {
    const input = {
      date: "2026-12-25",
      supplierName: "مزرعة الوادي",
      mode: "direct" as const,
      directPurchaseCost: 50000,
      commissionType: "percent" as const,
      commissionValue: 0,
      cashSales: 55000,
      creditSales: 20000,
      expenses: 4000,
      expenseBearer: "trader" as const,
    };
    const res = computeQatCycleSettlement(input);
    assert.equal(res.grossSales, 75000);
    assert.equal(res.supplierDue, 50000);
    assert.equal(res.traderGrossProfit, 25000);
    assert.equal(res.traderNetProfit, 21000);

    const entry = buildQatCycleEntryInput(input, "YER");
    assert.ok(entry);
    const totals = sumDrCr(entry.lines);
    assert.equal(totals.dr, totals.cr);
  });
});

describe("grocery & provisions completeness", () => {
  it("enables complete grocery features, units, categories, POS settings, and retail-ops nav", () => {
    const grocery = BUSINESS_PROFILES.grocery;
    assert.equal(grocery.features.barcode, true);
    assert.equal(grocery.features.pos, true);
    assert.equal(grocery.features.inventory, true);
    assert.equal(grocery.features.expiryDates, true);
    assert.equal(grocery.features.batchNumbers, true);
    assert.equal(grocery.features.wasteTracking, true);
    assert.equal(grocery.features.quickPriceBoard, true);
    assert.equal(grocery.features.scaleBarcode, true);
    assert.equal(grocery.features.sellByAmount, true);
    assert.ok(grocery.defaultUnits.length >= 10);

    const cfg = getSectionUiConfigById("grocery");
    assert.ok(cfg.items.suggestedCategories.length >= 10);
    assert.equal(cfg.pos.allowDecimalQty, true);
    assert.equal(cfg.pos.showAmountToQtyCalc, true);
    assert.equal(cfg.pos.showQuickStrip, true);
    assert.equal(cfg.pos.showExpiryWarning, true);
    assert.equal(cfg.pos.showAltUnitsHint, true);
    assert.ok(cfg.pos.priceTiers.includes("تجزئة") && cfg.pos.priceTiers.includes("جملة"));

    const resolved = resolveBusinessProfile(createStoredProfile("grocery"));
    assert.equal(isNavSlugVisible("retail-ops", resolved, "simple"), true);
    assert.equal(getNavLabel("retail-ops", "", resolved), "أدوات البقالة والصلاحية");
  });

  it("classifies expiry items accurately and values stock at risk", () => {
    const items = [
      { code: "G1", name: "لبن", unit: "علبة", cost: 500, price: 650, stock: 10 },
      { code: "G2", name: "زبادي", unit: "علبة", cost: 200, price: 300, stock: 5 },
      { code: "G3", name: "جبن", unit: "عبوة", cost: 1000, price: 1300, stock: 4 },
      { code: "G4", name: "أرز", unit: "كيس", cost: 8000, price: 9000, stock: 2 },
      { code: "G5", name: "مناديل", unit: "شدة", cost: 300, price: 400, stock: 20 },
      { code: "G6", name: "معطل", unit: "حبة", cost: 100, price: 150, stock: 5, active: false },
    ];
    const meta = {
      G1: { expiryDate: "2026-12-20", category: "ألبان" }, // expired (-10d)
      G2: { expiryDate: "2027-01-03", category: "ألبان" }, // critical (+4d)
      G3: { expiryDate: "2027-01-20", category: "أجبان" }, // soon (+21d)
      G4: { expiryDate: "2027-06-01", category: "غذائيات" }, // ok
      G6: { expiryDate: "2026-12-01" }, // inactive -> excluded
    };
    const res = classifyExpiryItems(items, meta, "2026-12-30", {
      criticalDays: 7,
      soonDays: 30,
      balanceMap: { G1: 8, G2: 5, G3: 4, G4: 2 },
    });
    assert.equal(res.expired.length, 1);
    assert.equal(res.expired[0].code, "G1");
    assert.equal(res.expired[0].stock, 8);
    assert.equal(res.expiredValue, 4000);
    assert.equal(res.critical.length, 1);
    assert.equal(res.critical[0].code, "G2");
    assert.equal(res.criticalValue, 1000);
    assert.equal(res.soon.length, 1);
    assert.equal(res.soon[0].code, "G3");
    assert.equal(res.soonValue, 4000);
    assert.equal(res.ok.length, 1);
    assert.equal(res.missingExpiry.length, 1);
    assert.equal(res.missingExpiry[0].code, "G5");
  });

  it("computes price margins and loss alerts accurately", () => {
    const good = computePriceMargin(100, 125);
    assert.equal(good.marginAmount, 25);
    assert.equal(good.marginPct, 25);
    assert.equal(good.isLoss, false);

    const loss = computePriceMargin(100, 90);
    assert.equal(loss.marginAmount, -10);
    assert.equal(loss.marginPct, -10);
    assert.equal(loss.isLoss, true);

    const zeroCost = computePriceMargin(0, 50);
    assert.equal(zeroCost.marginPct, 100);
    assert.equal(zeroCost.isLoss, false);
  });

  it("generates unique barcodes for missing items without collisions", () => {
    const existing = new Set<string>([generateInternalBarcode("1")]);
    const list = [
      { code: "IT-1", barcode: "", active: true },
      { code: "IT-2", barcode: "6281000000012", active: true },
      { code: "IT-3", barcode: "   ", active: true },
      { code: "IT-4", barcode: "", active: false },
    ];
    const missing = findItemsMissingBarcode(list);
    assert.deepEqual(missing.map((m) => m.code), ["IT-1", "IT-3"]);

    const b1 = generateUniqueInternalBarcode("1", existing, 0);
    assert.ok(!existing.has(b1));
    assert.equal(b1.length, 13);
    existing.add(b1);
    const b2 = generateUniqueInternalBarcode("1", existing, 1);
    assert.ok(!existing.has(b2));
    assert.notEqual(b1, b2);
  });

  it("attaches atomic stockOut document on waste entry when itemCode and warehouseId are supplied", () => {
    const entry = buildWasteEntryInput({
      date: "2026-12-30",
      itemName: "حليب المراعي",
      quantity: 3,
      unit: "علبة",
      unitCost: 500,
      reason: "منتهي الصلاحية",
      baseCurrency: "YER",
      itemCode: "gr-001",
      warehouseId: "wh-main",
    });
    assert.ok(entry?.document);
    assert.equal(entry.document.kind, "stockOut");
    assert.equal(entry.document.warehouseId, "wh-main");
    assert.equal(entry.document.lines[0].itemCode, "GR-001");
    assert.equal(entry.document.lines[0].quantity, 3);
    assert.equal(entry.document.lines[0].costTotal, 1500);
    const totals = sumDrCr(entry.lines);
    assert.equal(totals.dr, 1500);
    assert.equal(totals.cr, 1500);
  });

  it("detects meta.expiryDate in POS cart expiry alerts", () => {
    const expired = getAgriSafetyAlert({ expiryDate: "2026-12-20" }, "2026-12-30");
    assert.ok(expired);
    assert.equal(expired.level, "danger");
    assert.equal(expired.title, "منتهي الصلاحية");

    const soon = getAgriSafetyAlert({ expiryDate: "2027-01-10" }, "2026-12-30");
    assert.ok(soon);
    assert.equal(soon.level, "warn");

    assert.equal(getAgriSafetyAlert({ expiryDate: "2027-08-01" }, "2026-12-30"), null);
  });
});
