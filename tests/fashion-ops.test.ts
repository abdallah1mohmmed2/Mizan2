import test from "node:test";
import assert from "node:assert/strict";
import { validateEntry } from "../src/lib/accounting";
import {
  DEFAULT_FASHION_STATE,
  PERFUME_SIZE_PRESETS,
  aggregateSalonStaffDues,
  applySeasonDiscount,
  buildCosmeticSaleEntryInput,
  buildFabricRemnantWriteDownEntryInput,
  buildFabricSaleEntryInput,
  buildFashionExchangeEntryInput,
  buildGoldSaleEntryInput,
  buildGoldScrapMeltEntryInput,
  buildGoldTradeInEntryInput,
  buildPerfumeBlendSaleEntryInput,
  buildSalonAppointmentDepositEntryInput,
  buildSalonAppointmentRefundEntryInput,
  buildSalonConsumableEntryInput,
  buildSalonInvoiceEntryInput,
  buildSalonStaffSettlementEntryInput,
  buildTailorWageEntryInput,
  buildTailoringDeliveryEntryInput,
  buildTailoringDepositEntryInput,
  buildTailoringRefundEntryInput,
  buildTailoringWhatsAppUrl,
  buildTesterExpenseEntryInput,
  computeEan13CheckDigit,
  computeEquivalentGoldWeight,
  computeFashionExchange,
  computeGoldPieceLivePrice,
  computeGoldScrapTradeIn,
  computeNextBarcodeSeq,
  computePerfumeCompoundCost,
  computeSalonCommissionSplit,
  convertMetersToYards,
  convertRollTailToRemnant,
  convertYardsToMeters,
  cutFromFabricRoll,
  deriveKaratPricesFrom21k,
  generateVariantMatrix,
  getCosmeticExpiryStatus,
  hasSalonAppointmentConflict,
  sortBatchesFEFO,
  sumUnsettledTailorWages,
  type FabricRollRecord,
  type TailoringJobTicket,
} from "../src/lib/fashion-ops";

function sumEntry(lines: { dr: number; cr: number }[]) {
  const dr = Math.round(lines.reduce((s, l) => s + l.dr, 0) * 100) / 100;
  const cr = Math.round(lines.reduce((s, l) => s + l.cr, 0) * 100) / 100;
  return { dr, cr };
}

test("DEFAULT_FASHION_STATE ships completely clean without fake demo records", () => {
  assert.equal(DEFAULT_FASHION_STATE.variants.length, 0);
  assert.equal(DEFAULT_FASHION_STATE.fabricRolls.length, 0);
  assert.equal(DEFAULT_FASHION_STATE.tailoringTickets.length, 0);
  assert.equal(DEFAULT_FASHION_STATE.perfumeMaterials.length, 0);
  assert.equal(DEFAULT_FASHION_STATE.goldPieces.length, 0);
  assert.equal(DEFAULT_FASHION_STATE.goldBoard.price21, 0);
  assert.equal(DEFAULT_FASHION_STATE.salonStaff.length, 0);
  assert.equal(DEFAULT_FASHION_STATE.salonServices.length, 0);
});

test("clothing variants generate valid numeric EAN-13 barcodes, monotonic seq, and seasonal discount", () => {
  const matrix = generateVariantMatrix({
    modelCode: "TSH-10",
    modelName: "تيشيرت قطن",
    season: "summer",
    sizes: ["M", "L"],
    colors: ["أبيض", "أزرق"],
    basePrice: 5000,
    costPrice: 3000,
    initialQtyPerVariant: 4,
    startBarcodeSeq: 10001,
  });
  assert.equal(matrix.length, 4);
  assert.equal(new Set(matrix.map((m) => m.barcode)).size, 4);
  for (const v of matrix) {
    assert.match(v.barcode, /^\d{13}$/);
    assert.equal(computeEan13CheckDigit(v.barcode.slice(0, 12)), v.barcode);
  }
  assert.equal(computeNextBarcodeSeq(matrix.slice(0, 2)), 10003);
  const discounted = applySeasonDiscount(matrix, "summer", 20);
  assert.equal(discounted[0].price, 4000);
});

test("clothing direct exchange validates window and posts bank/costDelta balanced entry", () => {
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

  const entry = buildFashionExchangeEntryInput({
    date: "2026-12-28",
    desc: "استبدال",
    netDifference: 2500,
    costDelta: 1200,
    paymentMethod: "bank",
  });
  assert.ok(entry);
  assert.deepEqual(validateEntry(entry, "post"), []);
  const { dr, cr } = sumEntry(entry.lines);
  assert.equal(dr, cr);
});

test("fabric roll cutting, yard/meter conversion, remnant write-down, and sale balance", () => {
  const roll: FabricRollRecord = {
    id: "FR-T1",
    name: "تترون",
    lotNo: "LOT-1",
    color: "أبيض",
    widthType: "double",
    origin: "ياباني",
    material: "قطن",
    unit: "meter",
    initialLength: 10,
    remainingLength: 10,
    pricePerUnit: 3000,
    costPerUnit: 2000,
  };
  assert.equal(convertYardsToMeters(10), 9.14);
  assert.equal(convertMetersToYards(9.144), 10);

  const cut = cutFromFabricRoll(roll, 3.25);
  assert.equal(cut.ok, true);
  assert.equal(cut.remaining, 6.75);
  assert.equal(cut.saleAmount, 9750);

  const tooBig = cutFromFabricRoll(roll, 12);
  assert.equal(tooBig.ok, false);

  const tail = { ...roll, remainingLength: 1.5 };
  const rem = convertRollTailToRemnant(tail, 40, "2026-12-28");
  assert.equal(rem.discountedPrice, 2700);
  assert.equal(rem.lossValue, 300);

  const wd = buildFabricRemnantWriteDownEntryInput({
    date: "2026-12-28",
    fabricName: "تترون",
    lotNo: "LOT-1",
    lossValue: rem.lossValue,
  });
  assert.ok(wd);
  assert.deepEqual(validateEntry(wd, "post"), []);

  const sale = buildFabricSaleEntryInput({
    date: "2026-12-28",
    desc: "قص قماش",
    saleAmount: 9750,
    costAmount: 6500,
    taxRate: 5,
    paymentMethod: "bank",
  });
  assert.deepEqual(validateEntry(sale, "post"), []);
});

test("tailoring deposit, delivery, refund, wages (ready+delivered), and WhatsApp URL", () => {
  const ticket: TailoringJobTicket = {
    id: "TT-1",
    ticketNo: "TL-401",
    date: "2026-12-28",
    dueDate: "2026-12-30",
    customerName: "سالم",
    phone: "777123456",
    fabricLot: "LOT-1",
    garmentType: "ثوب",
    tailorName: "أحمد",
    pieceWage: 5000,
    totalPrice: 25000,
    depositPaid: 10000,
    stage: "delivered",
    wageSettled: false,
  };
  assert.match(buildTailoringWhatsAppUrl(ticket, "967"), /^https:\/\/wa\.me\/967777123456\?text=/);
  const summary = sumUnsettledTailorWages([ticket]);
  assert.equal(summary.length, 1);
  assert.equal(summary[0].totalWage, 5000);

  const dep = buildTailoringDepositEntryInput({
    date: "2026-12-28",
    ticketNo: "TL-401",
    customerName: "سالم",
    depositAmount: 10000,
    paymentMethod: "bank",
  });
  assert.ok(dep);
  assert.deepEqual(validateEntry(dep, "post"), []);

  const del = buildTailoringDeliveryEntryInput({
    date: "2026-12-28",
    ticketNo: "TL-401",
    customerName: "سالم",
    totalPrice: 25000,
    depositPaid: 10000,
    paymentMethod: "cash",
  });
  assert.ok(del);
  assert.deepEqual(validateEntry(del, "post"), []);

  const ref = buildTailoringRefundEntryInput({
    date: "2026-12-28",
    ticketNo: "TL-401",
    customerName: "سالم",
    depositAmount: 10000,
  });
  assert.ok(ref);
  assert.deepEqual(validateEntry(ref, "post"), []);

  const wage = buildTailorWageEntryInput({
    date: "2026-12-28",
    tailorName: "أحمد",
    totalWage: 5000,
    count: 1,
    paymentMethod: "bank",
  });
  assert.deepEqual(validateEntry(wage, "post"), []);
});

test("perfume compounding, tola presets, FEFO expiry status, blend/cosmetic sale, and tester entries", () => {
  assert.ok(PERFUME_SIZE_PRESETS.some((p) => p.label === "تولة" && p.ml === 12));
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

  assert.equal(getCosmeticExpiryStatus("2026-12-01", "2026-12-28").status, "expired");
  assert.equal(getCosmeticExpiryStatus("2027-02-01", "2026-12-28").status, "soon");
  assert.equal(getCosmeticExpiryStatus("2028-05-01", "2026-12-28").status, "ok");

  const sorted = sortBatchesFEFO([
    { id: "B2", name: "ب", brand: "", shade: "", batchCode: "", expiryDate: "2028-01-01", qty: 1, unitCost: 1, unitPrice: 2 },
    { id: "B1", name: "أ", brand: "", shade: "", batchCode: "", expiryDate: "2027-01-01", qty: 1, unitCost: 1, unitPrice: 2 },
  ]);
  assert.equal(sorted[0].id, "B1");

  const blendSale = buildPerfumeBlendSaleEntryInput({
    date: "2026-12-28",
    desc: "توليفة عود",
    salePrice: 9500,
    totalCost: 4350,
  });
  assert.deepEqual(validateEntry(blendSale, "post"), []);

  const cosSale = buildCosmeticSaleEntryInput({
    date: "2026-12-28",
    desc: "بيع كريم",
    saleAmount: 6000,
    costAmount: 3500,
  });
  assert.deepEqual(validateEntry(cosSale, "post"), []);

  const tester = buildTesterExpenseEntryInput({ date: "2026-12-28", itemName: "كريم", costAmount: 4200 });
  assert.deepEqual(validateEntry(tester, "post"), []);
});

test("gold 24/22/21/18/14 pricing, gross-stone net, wastage, percent fee, VAT bullion exemption, sales, and melt", () => {
  const board = { updatedAt: "2026-12-28", ...deriveKaratPricesFrom21k(42000) };
  assert.equal(board.price24, 48000);
  assert.equal(board.price22, 44000);
  assert.equal(board.price18, 36000);
  assert.equal(board.price14, 28000);

  const piecePrice = computeGoldPieceLivePrice(
    {
      id: "P1",
      tagNo: "T1",
      name: "خاتم",
      category: "خاتم",
      karat: 21,
      grossWeightGrams: 11,
      stoneWeightGrams: 1,
      weightGrams: 10,
      makingFeeMode: "percent",
      makingFeeValue: 10,
      wastagePct: 5,
      inStock: true,
    },
    board,
    { taxRate: 15, bullionVatExempt: true },
  );
  assert.equal(piecePrice.netWeight, 10);
  assert.equal(piecePrice.metalValue, 420000);
  assert.equal(piecePrice.wastageValue, 21000);
  assert.equal(piecePrice.makingValue, 42000);
  assert.ok(piecePrice.vatAmount > 0);

  // Bullion 24K exempts metal from VAT, taxes making only
  const bullion = computeGoldPieceLivePrice(
    {
      id: "B1",
      tagNo: "T2",
      name: "سبيكة",
      category: "سبيكة",
      karat: 24,
      weightGrams: 10,
      makingFeeMode: "flat",
      makingFeeValue: 10000,
      inStock: true,
    },
    board,
    { taxRate: 15, bullionVatExempt: true },
  );
  assert.equal(bullion.vatAmount, 1500);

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

  const sale = buildGoldSaleEntryInput({
    date: "2026-12-28",
    desc: "بيع سبيكة",
    totalPrice: bullion.totalPrice,
    vatAmount: bullion.vatAmount,
    costAmount: 450000,
    paymentMethod: "bank",
  });
  assert.deepEqual(validateEntry(sale, "post"), []);

  const trade = buildGoldTradeInEntryInput({
    date: "2026-12-28",
    desc: "استبدال ذهب",
    newPiecePrice: 450000,
    scrapValue: 400000,
    costAmount: 380000,
  });
  assert.deepEqual(validateEntry(trade, "post"), []);

  const melt = buildGoldScrapMeltEntryInput({
    date: "2026-12-28",
    desc: "تذويب كسر",
    meltingLossAmount: 8000,
  });
  assert.ok(melt);
  assert.deepEqual(validateEntry(melt, "post"), []);
});

test("salon tips, settlement closing 2102, conflict detection, and appointment deposit/refund entries", () => {
  const split = computeSalonCommissionSplit(2500, 50);
  assert.equal(split.staffShare, 1250);
  assert.equal(split.salonShare, 1250);

  const dues = aggregateSalonStaffDues([
    { id: "1", date: "2026-12-28", serviceName: "قص", staffName: "أحمد", price: 2000, tipAmount: 500, commissionPct: 50, staffShare: 1000, salonShare: 1000, settled: false },
  ]);
  assert.equal(dues[0].staffTotal, 1500);
  assert.equal(dues[0].tipsTotal, 500);

  const inv = buildSalonInvoiceEntryInput({
    date: "2026-12-28",
    desc: "فاتورة صالون",
    totalRevenue: 7000,
    staffShareTotal: 3275,
    tipAmount: 500,
    paymentMethod: "bank",
  });
  assert.deepEqual(validateEntry(inv, "post"), []);

  const settle = buildSalonStaffSettlementEntryInput({
    date: "2026-12-28",
    staffName: "أحمد",
    amount: 3775,
    servicesCount: 2,
    paymentMethod: "cash",
  });
  assert.ok(settle);
  assert.equal(settle.lines[0].acc, "2102");
  assert.deepEqual(validateEntry(settle, "post"), []);

  const dep = buildSalonAppointmentDepositEntryInput({
    date: "2026-12-28",
    customerName: "علي",
    serviceLabel: "عريس",
    depositAmount: 5000,
  });
  assert.ok(dep);
  assert.deepEqual(validateEntry(dep, "post"), []);

  const ref = buildSalonAppointmentRefundEntryInput({
    date: "2026-12-28",
    customerName: "علي",
    depositAmount: 5000,
  });
  assert.ok(ref);
  assert.deepEqual(validateEntry(ref, "post"), []);

  const cons = buildSalonConsumableEntryInput({ date: "2026-12-28", itemName: "شفرات", cost: 4000 });
  assert.deepEqual(validateEntry(cons, "post"), []);

  const conflict = hasSalonAppointmentConflict(
    [
      {
        id: "A1",
        date: "2026-12-28",
        time: "18:00",
        durationMin: 60,
        chairLabel: "كرسي 1",
        customerName: "سالم",
        serviceLabel: "قص",
        staffName: "أحمد",
        depositAmount: 0,
        totalEstimate: 0,
        status: "booked",
      },
    ],
    { date: "2026-12-28", time: "18:30", durationMin: 30, staffName: "أحمد" },
  );
  assert.ok(conflict);
});
