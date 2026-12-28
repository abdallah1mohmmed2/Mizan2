import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMobileTradeInEntryInput,
  buildRepairEntryInput,
  buildWifiSettlementEntryInput,
  computeAdBannerQuote,
  computeAirtimeSale,
  computeCopierAudit,
  computeMobileTradeIn,
  computePcBuildTotal,
  computeRepairBilling,
  computeWifiBatchRemaining,
  computeWifiPosSettlement,
  hasPhotographerConflict,
  isWifiSubscriberOverdue,
  validateImei,
} from "../src/lib/tech-ops";

function sumEntry(lines: { dr: number; cr: number }[]) {
  const dr = Math.round(lines.reduce((s, l) => s + l.dr, 0) * 100) / 100;
  const cr = Math.round(lines.reduce((s, l) => s + l.cr, 0) * 100) / 100;
  return { dr, cr };
}

test("mobile IMEI validation, trade-in ID guard, repair billing, and airtime commission", () => {
  assert.equal(validateImei("356938035643809"), true);
  assert.equal(validateImei("abc"), false);

  assert.equal(computeMobileTradeIn({ newDevicePrice: 500000, usedDeviceValue: 180000, sellerName: "", sellerIdNo: "" }).ok, false);
  const ti = computeMobileTradeIn({ newDevicePrice: 500000, usedDeviceValue: 180000, sellerName: "سالم", sellerIdNo: "12345" });
  assert.equal(ti.ok, true);
  assert.equal(ti.netPayable, 320000);

  const tiEntry = buildMobileTradeInEntryInput({ date: "2026-12-26", desc: "Trade-in", newPrice: 500000, usedValue: 180000 });
  assert.equal(sumEntry(tiEntry.lines).dr, sumEntry(tiEntry.lines).cr);

  const rep = computeRepairBilling({ partsCost: 40000, laborFee: 10000, techCommissionPct: 40 });
  assert.equal(rep.total, 50000);
  assert.equal(rep.techShare, 4000);
  const repEntry = buildRepairEntryInput({ date: "2026-12-26", desc: "صيانة", total: rep.total, techShare: rep.techShare });
  assert.equal(sumEntry(repEntry.lines).dr, sumEntry(repEntry.lines).cr);

  const air = computeAirtimeSale(10000, 3.5);
  assert.equal(air.commissionEarned, 350);
});

test("pc build total sums parts and assembly fee accurately", () => {
  const total = computePcBuildTotal([{ price: 100000 }, { price: 50000 }], 15000);
  assert.equal(total, 165000);
});

test("wifi voucher batches, POS consignment settlement, overdue check, and balanced entry", () => {
  const rem = computeWifiBatchRemaining({ id: "W1", denom: 200, fromSerial: 10001, toSerial: 11000, soldCount: 640 });
  assert.equal(rem.total, 1000);
  assert.equal(rem.remaining, 360);

  const pos = computeWifiPosSettlement({ deliveredCards: 300, returnedCards: 50, denom: 200, commissionPct: 10 });
  assert.equal(pos.soldCards, 250);
  assert.equal(pos.grossAmount, 50000);
  assert.equal(pos.shopCommission, 5000);
  assert.equal(pos.netDue, 45000);

  const entry = buildWifiSettlementEntryInput({ date: "2026-12-26", shopName: "بقالة", grossAmount: 50000, shopCommission: 5000 });
  assert.equal(sumEntry(entry.lines).dr, sumEntry(entry.lines).cr);
  assert.equal(isWifiSubscriberOverdue("2026-12-20", "2026-12-26"), true);
  assert.equal(isWifiSubscriberOverdue("2027-01-10", "2026-12-26"), false);
});

test("copier meter audit detects shortage and rejects reversed reading", () => {
  assert.equal(computeCopierAudit({ prevMeter: 500, currMeter: 400, pricePerCopy: 30, actualCash: 0 }).ok, false);
  const ok = computeCopierAudit({ prevMeter: 1000, currMeter: 1500, pricePerCopy: 30, actualCash: 14500 });
  assert.equal(ok.copies, 500);
  assert.equal(ok.expectedCash, 15000);
  assert.equal(ok.variance, -500);
});

test("ad banner metering and photographer double-booking guard", () => {
  const q = computeAdBannerQuote({ lengthM: 4, widthM: 2, qty: 2, ratePerSqm: 5000, designFee: 10000, frameFee: 0, ledFee: 0, installFee: 15000 });
  assert.equal(q.areaSqm, 16);
  assert.equal(q.totalPrice, 105000);

  const existing = [{ date: "2026-12-28", timeSlot: "17:00", photographer: "عدنان" }];
  assert.equal(hasPhotographerConflict(existing, { date: "2026-12-28", timeSlot: "17:00", photographer: "عدنان" }), true);
  assert.equal(hasPhotographerConflict(existing, { date: "2026-12-28", timeSlot: "19:00", photographer: "عدنان" }), false);
});
