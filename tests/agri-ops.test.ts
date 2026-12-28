import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_AGRI_STATE,
  buildAuctionSettlementEntryInput,
  buildFlockFeedIssueEntryInput,
  buildFlockSettlementEntryInput,
  buildLivestockLossEntryInput,
  buildLivestockSaleEntryInput,
  buildSeasonalPaymentEntryInput,
  computeAuctionSettlement,
  computeCrateCustodyBalance,
  computeFlockMetrics,
  computeLivestockBatchMetrics,
  computeSeasonalDebtBalance,
  findAgriAlternatives,
  type AgriProductRecord,
  type LivestockBatchRecord,
  type PoultryFlockRecord,
} from "../src/lib/agri-ops";

function sumEntry(lines: { dr: number; cr: number }[]) {
  const dr = Math.round(lines.reduce((s, l) => s + l.dr, 0) * 100) / 100;
  const cr = Math.round(lines.reduce((s, l) => s + l.cr, 0) * 100) / 100;
  return { dr, cr };
}

const SAMPLE_PRODUCTS: AgriProductRecord[] = [
  {
    id: "AG1",
    name: "مبيد حشري أ",
    activeIngredient: "إيميداكلوبريد 35%",
    cropType: "طماطم",
    pestType: "حشري",
    phiDays: 7,
    batchNo: "B-101",
    expiryDate: "2027-06-01",
    unitLabel: "لتر",
    qty: 12,
    unitPrice: 8500,
    currency: "YER",
  },
  {
    id: "AG2",
    name: "بديل حشري ب",
    activeIngredient: "إيميداكلوبريد 35%",
    cropType: "خضروات",
    pestType: "حشري",
    phiDays: 7,
    batchNo: "B-202",
    expiryDate: "2027-08-15",
    unitLabel: "لتر",
    qty: 6,
    unitPrice: 7900,
    currency: "YER",
  },
  {
    id: "AG3",
    name: "مبيد فطري نافد",
    activeIngredient: "إيميداكلوبريد 35%",
    cropType: "عنب",
    pestType: "فطري",
    phiDays: 14,
    batchNo: "B-303",
    expiryDate: "2027-09-01",
    unitLabel: "لتر",
    qty: 0,
    unitPrice: 9000,
    currency: "YER",
  },
];

const SAMPLE_BROILER: PoultryFlockRecord = {
  id: "FL1",
  cycleName: "دورة لاحم #14",
  kind: "broiler",
  startDate: "2026-11-15",
  initialChicks: 5000,
  mortalityTotal: 195,
  chicksCost: 1400000,
  feedCost: 3500000,
  vaccinesCost: 320000,
  heatingGasCost: 230000,
  litterAndLaborCost: 200000,
  feedConsumedKg: 14280,
  liveWeightSoldKg: 8400,
  birdSalesRevenue: 6550000,
  manureRevenue: 160000,
  eggTraysToday: 0,
  eggTrayPrice: 0,
  dailyFeedCost: 0,
  closed: false,
};

const SAMPLE_LAYER: PoultryFlockRecord = {
  id: "FL2",
  cycleName: "عنبر بياض #2",
  kind: "layer",
  startDate: "2026-08-01",
  initialChicks: 2000,
  mortalityTotal: 40,
  chicksCost: 0,
  feedCost: 0,
  vaccinesCost: 0,
  heatingGasCost: 0,
  litterAndLaborCost: 0,
  feedConsumedKg: 0,
  liveWeightSoldKg: 0,
  birdSalesRevenue: 0,
  manureRevenue: 0,
  eggTraysToday: 52,
  eggTrayPrice: 1950,
  dailyFeedCost: 42000,
  closed: false,
};

const SAMPLE_BATCH: LivestockBatchRecord = {
  id: "LB1",
  batchName: "قطيع أغنام بلدي",
  species: "أغنام",
  headCount: 42,
  birthsCount: 5,
  deathsCount: 1,
  avgWeightKg: 34,
  purchaseCostTotal: 3900000,
  feedAndGrazingCost: 450000,
  vetCost: 135000,
};

test("DEFAULT_AGRI_STATE contains zero hardcoded demo data", () => {
  assert.equal(DEFAULT_AGRI_STATE.products.length, 0);
  assert.equal(DEFAULT_AGRI_STATE.seasonalDebts.length, 0);
  assert.equal(DEFAULT_AGRI_STATE.flocks.length, 0);
  assert.equal(DEFAULT_AGRI_STATE.livestockBatches.length, 0);
  assert.equal(DEFAULT_AGRI_STATE.livestockEvents.length, 0);
  assert.equal(DEFAULT_AGRI_STATE.animalTags.length, 0);
  assert.equal(DEFAULT_AGRI_STATE.auctionSettlements.length, 0);
  assert.equal(DEFAULT_AGRI_STATE.crateCustody.length, 0);
  assert.equal(DEFAULT_AGRI_STATE.crateMovements.length, 0);
});

test("agri supplies alternative lookup and seasonal farmer debt payment credits 1121 with partyId", () => {
  const res = findAgriAlternatives(SAMPLE_PRODUCTS, "مبيد حشري أ");
  assert.equal(res.matches.length, 1);
  assert.equal(res.alternatives.length, 1);
  assert.equal(res.alternatives[0].id, "AG2");

  const bal = computeSeasonalDebtBalance({ totalPurchases: 640000, paidAmount: 200000 });
  assert.equal(bal, 440000);

  const entryWithParty = buildSeasonalPaymentEntryInput({
    date: "2026-12-26",
    farmerName: "سعيد",
    seasonName: "شتوي",
    amount: 150000,
    partyId: "C-10",
  });
  assert.equal(sumEntry(entryWithParty.lines).dr, sumEntry(entryWithParty.lines).cr);
  const arLine = entryWithParty.lines.find((l) => l.acc === "1121");
  assert.ok(arLine, "Expected credit line on AR 1121 when partyId is provided");
  assert.equal(arLine.cr, 150000);
  assert.equal(arLine.party, "C-10");

  const entryWithoutParty = buildSeasonalPaymentEntryInput({
    date: "2026-12-26",
    farmerName: "سعيد",
    seasonName: "شتوي",
    amount: 150000,
  });
  assert.equal(sumEntry(entryWithoutParty.lines).dr, sumEntry(entryWithoutParty.lines).cr);
  assert.ok(entryWithoutParty.lines.some((l) => l.acc === "4101" && l.cr === 150000));
});

test("poultry flock metrics, feed issue, and settlement avoid double-expensing cost", () => {
  const m = computeFlockMetrics(SAMPLE_BROILER);
  assert.equal(m.liveBirds, 4805);
  assert.equal(m.mortalityPct, 3.9);
  assert.equal(m.fcr, 1.7);
  assert.equal(m.totalRevenue, 6710000);
  assert.equal(m.totalCost, 5650000);
  assert.equal(m.netProfit, 1060000);

  const feedEntry = buildFlockFeedIssueEntryInput({
    date: "2026-12-26",
    cycleName: SAMPLE_BROILER.cycleName,
    feedStage: "نامي",
    kg: 200,
    unitCost: 260,
  });
  assert.ok(feedEntry);
  assert.equal(sumEntry(feedEntry.lines).dr, 52000);
  assert.equal(sumEntry(feedEntry.lines).cr, 52000);

  const settlement = buildFlockSettlementEntryInput({
    date: "2026-12-26",
    cycleName: SAMPLE_BROILER.cycleName,
    totalRevenue: m.totalRevenue,
    totalCost: m.totalCost,
    alreadyExpensedCost: 2500000,
  });
  assert.equal(sumEntry(settlement.lines).dr, sumEntry(settlement.lines).cr);
  const cogsLine = settlement.lines.find((l) => l.acc === "5101");
  assert.equal(cogsLine?.dr, 3150000);

  const lm = computeFlockMetrics(SAMPLE_LAYER);
  assert.equal(lm.dailyEggMargin, 59400);
});

test("livestock batch, mortality loss, sale, auction settlement posts to 2101 (never 2102), and crate custody", () => {
  const b = computeLivestockBatchMetrics(SAMPLE_BATCH);
  assert.equal(b.actualHeads, 46); // 42 + 5 - 1
  assert.equal(b.totalCost, 4485000);
  assert.equal(b.costPerHead, 97500);

  const lossEntry = buildLivestockLossEntryInput({
    date: "2026-12-26",
    batchName: SAMPLE_BATCH.batchName,
    heads: 2,
    lossAmount: 195000,
    reason: "مرض",
  });
  assert.ok(lossEntry);
  assert.equal(sumEntry(lossEntry.lines).dr, 195000);
  assert.equal(sumEntry(lossEntry.lines).cr, 195000);

  const saleEntry = buildLivestockSaleEntryInput({
    date: "2026-12-26",
    batchName: SAMPLE_BATCH.batchName,
    heads: 4,
    saleTotal: 600000,
    costTotal: 390000,
    partyId: "C-2",
  });
  assert.ok(saleEntry);
  assert.equal(sumEntry(saleEntry.lines).dr, sumEntry(saleEntry.lines).cr);
  assert.ok(saleEntry.lines.some((l) => l.acc === "1121" && l.dr === 600000 && l.party === "C-2"));

  const auc = computeAuctionSettlement({
    grossSales: 500000,
    commissionPct: 6,
    brokerSharePct: 25,
    transportAndLoading: 20000,
    marketFees: 5000,
    workerTips: 2000,
    seasonalOffset: 43000,
  });
  assert.equal(auc.commissionAmount, 30000);
  assert.equal(auc.brokerShareAmount, 7500);
  assert.equal(auc.houseCommissionAmount, 22500);
  assert.equal(auc.netFarmerPayout, 400000);

  const entryLinked = buildAuctionSettlementEntryInput({
    date: "2026-12-26",
    farmerName: "ريدان",
    grossSales: 500000,
    commissionAmount: auc.commissionAmount,
    transportAndMarket: 27000,
    seasonalOffset: 43000,
    netFarmerPayout: auc.netFarmerPayout,
    supplierPartyId: "S01",
    customerOffsetPartyId: "C-7",
  });
  assert.equal(sumEntry(entryLinked.lines).dr, sumEntry(entryLinked.lines).cr);
  assert.ok(entryLinked.lines.every((l) => l.acc !== "2102"), "Auction payout must never post to salaries payable 2102");
  assert.ok(entryLinked.lines.some((l) => l.acc === "2101" && l.cr === 400000 && l.party === "S01"));
  assert.ok(entryLinked.lines.some((l) => l.acc === "1121" && l.cr === 43000 && l.party === "C-7"));
  assert.ok(entryLinked.lines.some((l) => l.acc === "5204" && l.cr === 27000));

  const entryCash = buildAuctionSettlementEntryInput({
    date: "2026-12-26",
    farmerName: "ريدان",
    grossSales: 500000,
    commissionAmount: auc.commissionAmount,
    transportAndMarket: 27000,
    netFarmerPayout: 443000,
  });
  assert.equal(sumEntry(entryCash.lines).dr, sumEntry(entryCash.lines).cr);
  assert.ok(entryCash.lines.every((l) => l.acc !== "2102"), "Unlinked auction payout must never post to salaries payable 2102");
  assert.ok(entryCash.lines.some((l) => l.acc === "1101" && l.cr === 443000));

  const crate = computeCrateCustodyBalance({ delivered: 120, returned: 75, damaged: 5, depositPerCrate: 1500 });
  assert.equal(crate.outstanding, 40);
  assert.equal(crate.depositHeld, 60000);
});
