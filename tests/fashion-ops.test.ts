import test from "node:test";
import assert from "node:assert/strict";
import {
  applySeasonDiscount,
  buildFabricSaleEntryInput,
  buildFashionExchangeEntryInput,
  buildGoldTradeInEntryInput,
  buildSalonConsumableEntryInput,
  buildSalonInvoiceEntryInput,
  buildTailorWageEntryInput,
  buildTesterExpenseEntryInput,
  computeEquivalentGoldWeight,
  computeFashionExchange,
  computeGoldPieceLivePrice,
  computeGoldScrapTradeIn,
  computePerfumeCompoundCost,
  computeSalonCommissionSplit,
  convertRollTailToRemnant,
  cutFromFabricRoll,
  deriveKaratPricesFrom21k,
  generateVariantMatrix,
  sumUnsettledTailorWages,
  DEFAULT_FASHION_STATE,
} from "../src/lib/fashion-ops";

function sumEntry(lines: { dr: number; cr: number }[]) {
  const dr = Math.round(lines.reduce((s, l) => s + l.dr, 0) * 100) / 100;
  const cr = Math.round(lines.reduce((s, l) => s + l.cr, 0) * 100) / 100;
  return { dr, cr };
}

test("clothing variants matrix generates unique SKUs/barcodes and seasonal discount works", () => {
  const matrix = generateVariantMatrix({
    modelCode: "TSH-10",
    modelName: "تيشيرت قطن",
    season: "summer",
    sizes: ["M", "L"],
    colors: ["أبيض", "أزرق"],
    basePrice: 5000,
    initialQtyPerVariant: 4,
    startBarcodeSeq: 1001,
  });
  assert.equal(matrix.length, 4);
  assert.equal(new Set(matrix.map((m) => m.barcode)).size, 4);
  const discounted = applySeasonDiscount(matrix, "summer", 20);
  assert.equal(discounted[0].price, 4000);
});

test("clothing direct exchange validates window and produces balanced entry", () => {
  const charge = computeFashionExchange({
    returnedAmount: 8000,
    replacementAmount: 10500,
    daysSincePurchase: 2,
    maxExchangeDays: 3,
  });
  assert.equal(charge.eligible, true);
  assert.equal(charge.netDifference, 2500);
  assert.equal(charge.direction, "charge");

  const expired = computeFashionExchange({
    returnedAmount: 8000,
    replacementAmount: 10500,
    daysSincePurchase: 5,
    maxExchangeDays: 3,
  });
  assert.equal(expired.eligible, false);

  const entry = buildFashionExchangeEntryInput({ date: "2026-12-26", desc: "استبدال", netDifference: -1500 });
  assert.ok(entry);
  const { dr, cr } = sumEntry(entry.lines);
  assert.equal(dr, cr);
  assert.equal(dr, 1500);
});

test("fabric roll decimal cutting, remnant conversion, and sale journal balance", () => {
  const roll = { ...DEFAULT_FASHION_STATE.fabricRolls[0], remainingLength: 10, pricePerUnit: 3000, costPerUnit: 2000 };
  const cut = cutFromFabricRoll(roll, 3.25);
  assert.equal(cut.ok, true);
  assert.equal(cut.remaining, 6.75);
  assert.equal(cut.saleAmount, 9750);

  const tooBig = cutFromFabricRoll(roll, 12);
  assert.equal(tooBig.ok, false);

  const tail = { ...roll, remainingLength: 1.5 };
  const rem = convertRollTailToRemnant(tail, 40, "2026-12-26");
  assert.equal(rem.discountedPrice, 2700);
  assert.equal(rem.lossValue, 300);

  const sale = buildFabricSaleEntryInput({ date: "2026-12-26", desc: "قص قماش", saleAmount: 9750, costAmount: 6500 });
  const { dr, cr } = sumEntry(sale.lines);
  assert.equal(dr, cr);
});

test("tailoring piece-rate wages aggregation and balanced payout entry", () => {
  const summary = sumUnsettledTailorWages(DEFAULT_FASHION_STATE.tailoringTickets);
  assert.equal(summary.length, 1);
  assert.equal(summary[0].totalWage, 5000);
  const entry = buildTailorWageEntryInput({ date: "2026-12-26", tailorName: "أحمد", totalWage: 5000, count: 1 });
  const { dr, cr } = sumEntry(entry.lines);
  assert.equal(dr, cr);
});

test("perfume compounding formula cost and tester marketing expense entry", () => {
  const c = computePerfumeCompoundCost({
    sizeMl: 50,
    oilPct: 30,
    oilCostPerMl: 200,
    alcoholCostPerMl: 10,
    bottleCost: 600,
    boxCost: 400,
  });
  assert.equal(c.oilMl, 15);
  assert.equal(c.alcoholMl, 35);
  assert.equal(c.totalCost, 4350);

  const tester = buildTesterExpenseEntryInput({ date: "2026-12-26", itemName: "كريم", costAmount: 4200 });
  assert.equal(tester.lines[0].acc, "5205");
  const { dr, cr } = sumEntry(tester.lines);
  assert.equal(dr, cr);
});

test("gold dynamic karat pricing, scrap trade-in, equivalent 21k/24k report, and balanced entry", () => {
  const board = { updatedAt: "2026-12-26", ...deriveKaratPricesFrom21k(42000) };
  assert.equal(board.price24, 48000);
  assert.equal(board.price18, 36000);

  const piecePrice = computeGoldPieceLivePrice(
    { id: "P1", tagNo: "T1", name: "خاتم", category: "خاتم", karat: 21, weightGrams: 10, makingFeeMode: "per_gram", makingFeeValue: 3000, inStock: true },
    board,
  );
  assert.equal(piecePrice.metalValue, 420000);
  assert.equal(piecePrice.totalPrice, 450000);

  const tradeIn = computeGoldScrapTradeIn({
    grossWeight: 10.5,
    stoneDeduction: 0.5,
    karat: 21,
    buyPricePerGram: 40000,
    newPiecePrice: 450000,
  });
  assert.equal(tradeIn.netWeight, 10);
  assert.equal(tradeIn.scrapValue, 400000);
  assert.equal(tradeIn.netPayableByCustomer, 50000);

  const eq = computeEquivalentGoldWeight([{ weightGrams: 24, karat: 21 }]);
  assert.equal(eq.pure24g, 21);
  assert.equal(eq.eq21g, 24);

  const entry = buildGoldTradeInEntryInput({ date: "2026-12-26", desc: "استبدال ذهب", newPiecePrice: 450000, scrapValue: 400000 });
  const { dr, cr } = sumEntry(entry.lines);
  assert.equal(dr, cr);
});

test("salon commission split and invoice/consumable balanced entries", () => {
  const split = computeSalonCommissionSplit(2500, 50);
  assert.equal(split.staffShare, 1250);
  assert.equal(split.salonShare, 1250);

  const inv = buildSalonInvoiceEntryInput({ date: "2026-12-26", desc: "فاتورة صالون", totalRevenue: 7000, staffShareTotal: 3275 });
  const s1 = sumEntry(inv.lines);
  assert.equal(s1.dr, s1.cr);

  const cons = buildSalonConsumableEntryInput({ date: "2026-12-26", itemName: "شفرات", cost: 4000 });
  assert.equal(cons.lines[0].acc, "5208");
  const s2 = sumEntry(cons.lines);
  assert.equal(s2.dr, s2.cr);
});
