import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";

// =============================================================================
// 1. Pesticides, Fertilizers & Seeds (محلات المبيدات والأسمدة والبذور):
//    Active ingredient, crop, pest type, PHI (safety period), batch/expiry,
//    open-pack tracking, instant alternative finder, seasonal farmer credit
// =============================================================================
export type PestCategory = "فطري" | "حشري" | "عشبي" | "تغذية وبذور";

export interface AgriProductRecord {
  id: string;
  name: string;
  activeIngredient: string;
  cropType: string;
  pestType: PestCategory;
  phiDays: number; // فترة الأمان / التحريم بين الرش والحصاد
  batchNo: string;
  expiryDate: string;
  unitLabel: string; // لتر / ربع لتر / جرام / كيلو / شوال / باكت بذور
  qty: number;
  unitPrice: number;
  costPrice?: number;
  currency: CurCode;
  restricted?: boolean; // مبيد مقيد/شديد السمية يتطلب تنبيهاً خاصاً
  openUnitsRemaining?: number; // رصيد العبوات المفكوكة بالمل أو الجرام
  openUnitName?: string; // مثال: مل / جم
  dosageNote?: string; // الجرعة الموصى بها مثال: 20 مل / 20 لتر ماء
}

export interface FarmerSeasonalDebt {
  id: string;
  farmerName: string;
  partyId?: string;
  phone?: string;
  seasonName: string; // موسم القمح الشتوي / عنب صيفي
  cropName?: string;
  harvestDueDate: string;
  currency: CurCode;
  totalPurchases: number;
  paidAmount: number;
  notes: string;
  createdAt?: string;
}

export function findAgriAlternatives(
  products: AgriProductRecord[],
  query: string,
): { matches: AgriProductRecord[]; alternatives: AgriProductRecord[] } {
  const q = query.trim().toLowerCase();
  const matches = products.filter(
    (p) =>
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.activeIngredient.toLowerCase().includes(q) ||
      p.cropType.toLowerCase().includes(q) ||
      p.pestType.toLowerCase().includes(q) ||
      p.batchNo.toLowerCase().includes(q),
  );
  const ingredients = new Set(matches.map((m) => m.activeIngredient.toLowerCase()).filter(Boolean));
  const matchIds = new Set(matches.map((m) => m.id));
  const alternatives = products.filter(
    (p) => !matchIds.has(p.id) && ingredients.has(p.activeIngredient.toLowerCase()) && p.qty > 0,
  );
  return { matches, alternatives };
}

export function computeSeasonalDebtBalance(d: Pick<FarmerSeasonalDebt, "totalPurchases" | "paidAmount">): number {
  return round2(Math.max(0, d.totalPurchases - d.paidAmount));
}

export function buildSeasonalPaymentEntryInput(input: {
  date: string;
  farmerName: string;
  seasonName: string;
  amount: number;
  partyId?: string;
  settlementAccount?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  const cashAcc = input.settlementAccount?.trim() || "1101";
  return {
    date: input.date,
    desc: `سداد دين موسمي (${input.seasonName}) - المزارع ${input.farmerName}`,
    type: "receipt",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: cashAcc, dr: amt, cr: 0, memo: `تحصيل موسمي من المزارع ${input.farmerName}` },
      input.partyId
        ? { acc: "1121", dr: 0, cr: amt, party: input.partyId, memo: `سداد ذمم موسم ${input.seasonName}` }
        : { acc: "4101", dr: 0, cr: amt, memo: `تحصيل مبيعات/موسم ${input.seasonName} (${input.farmerName})` },
    ],
  };
}

// =============================================================================
// 2. Poultry Farms & Feed (مزارع الدواجن والأعلاف):
//    Flock/cycle cost centers, dated daily logs (mortality/feed/water/weight/env),
//    vaccination schedule, withdrawal alerts, broiler settlement & layer eggs
// =============================================================================
export type FeedStage = "بادي" | "نامي" | "ناهي" | "بياض";

export interface PoultryDailyLog {
  id: string;
  date: string;
  ageDays: number;
  mortality: number;
  feedKg: number;
  feedStage: FeedStage;
  feedUnitCost: number;
  waterLiters?: number;
  avgWeightKg?: number;
  tempC?: number;
  humidityPct?: number;
  eggTraysGood?: number;
  eggTraysDamaged?: number;
  medicationNote?: string;
  withdrawalDays?: number;
}

export interface PoultryVaccineItem {
  id: string;
  dayAge: number;
  name: string;
  method: "مياه شرب" | "تقطير" | "رش" | "حقن";
  dueDate: string;
  done: boolean;
  withdrawalDays?: number;
  cost?: number;
}

export interface PoultryFlockRecord {
  id: string;
  cycleName: string; // دورة لاحم #14
  houseName?: string;
  breed?: string;
  kind: "broiler" | "layer";
  startDate: string;
  initialChicks: number;
  mortalityTotal: number;
  chicksCost: number;
  feedCost: number;
  vaccinesCost: number;
  heatingGasCost: number;
  litterAndLaborCost: number;
  feedConsumedKg: number;
  liveWeightSoldKg: number;
  birdSalesRevenue: number;
  manureRevenue: number; // إيراد السماد / السبلة
  eggTraysToday: number;
  eggTraysDamaged?: number;
  eggTrayPrice: number;
  dailyFeedCost: number;
  avgSampleWeightKg?: number;
  defaultFeedUnitCost?: number;
  withdrawalUntil?: string;
  closed: boolean;
  closedDate?: string;
  dailyLogs?: PoultryDailyLog[];
  vaccines?: PoultryVaccineItem[];
}

export function computeFlockMetrics(flock: PoultryFlockRecord): {
  liveBirds: number;
  mortalityPct: number;
  totalCost: number;
  totalRevenue: number;
  fcr: number;
  costPerKg: number;
  netProfit: number;
  dailyEggMargin: number;
} {
  const liveBirds = Math.max(0, flock.initialChicks - flock.mortalityTotal);
  const mortalityPct = flock.initialChicks > 0 ? round2((flock.mortalityTotal / flock.initialChicks) * 100) : 0;
  const totalCost = round2(
    flock.chicksCost + flock.feedCost + flock.vaccinesCost + flock.heatingGasCost + flock.litterAndLaborCost,
  );
  const eggRev = round2(flock.eggTraysToday * flock.eggTrayPrice);
  const totalRevenue = round2(flock.birdSalesRevenue + flock.manureRevenue);
  const fcr = flock.liveWeightSoldKg > 0 ? round2(flock.feedConsumedKg / flock.liveWeightSoldKg) : 0;
  const costPerKg = flock.liveWeightSoldKg > 0 ? round2(totalCost / flock.liveWeightSoldKg) : 0;
  const netProfit = round2(totalRevenue - totalCost);
  const dailyEggMargin = round2(eggRev - flock.dailyFeedCost);
  return { liveBirds, mortalityPct, totalCost, totalRevenue, fcr, costPerKg, netProfit, dailyEggMargin };
}

export function buildFlockFeedIssueEntryInput(input: {
  date: string;
  cycleName: string;
  feedStage: FeedStage;
  kg: number;
  unitCost: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const total = round2(Math.max(0, input.kg) * Math.max(0, input.unitCost));
  if (total <= 0) return null;
  return {
    date: input.date,
    desc: `صرف علف (${input.feedStage}) للدورة: ${input.cycleName} — ${input.kg} كجم`,
    type: "manual",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "5101", dr: total, cr: 0, memo: `تكلفة علف ${input.feedStage} — ${input.cycleName}` },
      { acc: "1131", dr: 0, cr: total, memo: `صرف علف من المخزون (${input.kg} كجم)` },
    ],
  };
}

export function buildFlockSettlementEntryInput(input: {
  date: string;
  cycleName: string;
  totalRevenue: number;
  totalCost: number;
  alreadyExpensedCost?: number;
  settlementAccount?: string;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const rev = round2(Math.max(0, input.totalRevenue));
  const remainingCost = round2(Math.max(0, input.totalCost - Math.max(0, input.alreadyExpensedCost ?? 0)));
  const cashAcc = input.settlementAccount?.trim() || "1101";
  const lines: EntryInput["lines"] = [];
  if (rev > 0) {
    lines.push(
      input.partyId
        ? { acc: "1121", dr: rev, cr: 0, party: input.partyId, memo: `مبيعات آجلة وتصفية ${input.cycleName}` }
        : { acc: cashAcc, dr: rev, cr: 0, memo: `تحصيل مبيعات وتصفية ${input.cycleName}` },
    );
    lines.push({ acc: "4101", dr: 0, cr: rev, memo: `إيرادات ${input.cycleName}` });
  }
  if (remainingCost > 0) {
    lines.push({ acc: "5101", dr: remainingCost, cr: 0, memo: `إقفال تكاليف ${input.cycleName}` });
    lines.push({ acc: "1131", dr: 0, cr: remainingCost, memo: `تحميل تكاليف الكتاكيت والأعلاف والأدوية` });
  }
  return {
    date: input.date,
    desc: `تصفية دورة دواجن: ${input.cycleName}`,
    type: "manual",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines,
  };
}

// =============================================================================
// 3. Livestock Trade & Agri Wholesale Markets (تجارة المواشي والأسواق الزراعية):
//    Herd batch cost/head, individual Ear Tag records, mortality/birth entries,
//    auction farmer settlement (fixed 2101 AP account — never 2102 salaries!),
//    seasonal offset, broker split, and full crate custody lifecycle
// =============================================================================
export interface LivestockBatchRecord {
  id: string;
  batchName: string;
  species: "أغنام" | "أبقار" | "إبل";
  startDate?: string;
  headCount: number;
  birthsCount: number;
  deathsCount: number;
  soldCount?: number;
  avgWeightKg: number;
  purchaseCostTotal: number;
  feedAndGrazingCost: number;
  vetCost: number;
  notes?: string;
}

export interface LivestockEventLog {
  id: string;
  batchId: string;
  date: string;
  kind: "birth" | "death" | "sale" | "feed" | "vet";
  qty: number;
  amount: number;
  note: string;
  entryNo?: string;
}

export interface AnimalTagRecord {
  id: string;
  tagNo: string; // وسم الأذن
  batchId: string;
  species: "أغنام" | "أبقار" | "إبل";
  breed: string;
  sex: "ذكر" | "أنثى";
  ageMonths: number;
  startDate: string;
  purchaseWeightKg: number;
  currentWeightKg: number;
  vaccinated: boolean;
  withdrawalUntil?: string;
  status: "active" | "sold" | "dead";
  notes?: string;
}

export interface AgriAuctionSettlement {
  id: string;
  date: string;
  farmerName: string;
  supplierPartyId?: string;
  cropDesc: string;
  currency?: CurCode;
  grossSales: number;
  commissionPct: number;
  brokerSharePct?: number; // حصة الدلال/السمسار من إجمالي العمولة
  transportAndLoading: number;
  marketFees: number;
  workerTips?: number;
  seasonalOffset?: number; // مقاصة دين موسمي أو سلفة
  commissionAmount: number;
  brokerShareAmount?: number;
  netFarmerPayout: number;
  entryNo?: string;
}

export interface CrateCustodyRecord {
  id: string;
  partyName: string;
  crateType: "صندوق بلاستيك" | "صندوق خشبي" | "سلة";
  delivered: number;
  returned: number;
  damaged?: number;
  depositPerCrate: number;
}

export interface CrateMovementLog {
  id: string;
  custodyId: string;
  date: string;
  kind: "deliver" | "return" | "damage";
  qty: number;
  depositDelta: number;
  note: string;
}

export function computeLivestockBatchMetrics(b: LivestockBatchRecord): {
  actualHeads: number;
  totalCost: number;
  costPerHead: number;
} {
  const actualHeads = Math.max(0, b.headCount + b.birthsCount - b.deathsCount - (b.soldCount ?? 0));
  const totalCost = round2(b.purchaseCostTotal + b.feedAndGrazingCost + b.vetCost);
  const costPerHead = actualHeads > 0 ? round2(totalCost / actualHeads) : 0;
  return { actualHeads, totalCost, costPerHead };
}

export function computeAuctionSettlement(input: {
  grossSales: number;
  commissionPct: number;
  brokerSharePct?: number;
  transportAndLoading: number;
  marketFees: number;
  workerTips?: number;
  seasonalOffset?: number;
}): {
  commissionAmount: number;
  brokerShareAmount: number;
  houseCommissionAmount: number;
  totalDeductions: number;
  netFarmerPayout: number;
} {
  const gross = Math.max(0, input.grossSales);
  const pct = Math.min(40, Math.max(0, input.commissionPct));
  const brokerPct = Math.min(100, Math.max(0, input.brokerSharePct ?? 0));
  const commissionAmount = round2((gross * pct) / 100);
  const brokerShareAmount = round2((commissionAmount * brokerPct) / 100);
  const houseCommissionAmount = round2(Math.max(0, commissionAmount - brokerShareAmount));
  const totalDeductions = round2(
    commissionAmount +
      Math.max(0, input.transportAndLoading) +
      Math.max(0, input.marketFees) +
      Math.max(0, input.workerTips ?? 0) +
      Math.max(0, input.seasonalOffset ?? 0),
  );
  return {
    commissionAmount,
    brokerShareAmount,
    houseCommissionAmount,
    totalDeductions,
    netFarmerPayout: round2(Math.max(0, gross - totalDeductions)),
  };
}

export function computeCrateCustodyBalance(
  c: Pick<CrateCustodyRecord, "delivered" | "returned" | "depositPerCrate"> & { damaged?: number },
): {
  outstanding: number;
  depositHeld: number;
} {
  const outstanding = Math.max(0, c.delivered - c.returned - (c.damaged ?? 0));
  return { outstanding, depositHeld: round2(outstanding * Math.max(0, c.depositPerCrate)) };
}

export function buildAuctionSettlementEntryInput(input: {
  date: string;
  farmerName: string;
  grossSales: number;
  commissionAmount: number;
  transportAndMarket: number;
  netFarmerPayout: number;
  seasonalOffset?: number;
  supplierPartyId?: string;
  customerOffsetPartyId?: string;
  settlementAccount?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const gross = round2(Math.max(0, input.grossSales));
  const comm = round2(Math.max(0, input.commissionAmount));
  const fees = round2(Math.max(0, input.transportAndMarket));
  const offset = round2(Math.max(0, input.seasonalOffset ?? 0));
  const net = round2(Math.max(0, gross - comm - fees - offset));
  const cashAcc = input.settlementAccount?.trim() || "1101";

  const lines: EntryInput["lines"] = [
    { acc: cashAcc, dr: gross, cr: 0, memo: `تحصيل مبيعات الحراج للمزارع ${input.farmerName}` },
  ];
  if (comm > 0) lines.push({ acc: "4101", dr: 0, cr: comm, memo: "عمولة الدلالة والتسويق" });
  if (fees > 0) lines.push({ acc: "5204", dr: 0, cr: fees, memo: "استرداد أجور النقل والتحميلة ورسوم السوق" });
  if (offset > 0) {
    lines.push(
      input.customerOffsetPartyId
        ? { acc: "1121", dr: 0, cr: offset, party: input.customerOffsetPartyId, memo: `مقاصة دين موسمي من تصفية ${input.farmerName}` }
        : { acc: cashAcc, dr: 0, cr: offset, memo: `تسوية/مقاصة نقدية من تصفية ${input.farmerName}` },
    );
  }
  if (net > 0) {
    // Post farmer payables to AP 2101 when linked to a supplier party; otherwise settle net cash directly from cashAcc (never 2102 Salaries Payable).
    lines.push(
      input.supplierPartyId
        ? { acc: "2101", dr: 0, cr: net, party: input.supplierPartyId, memo: `صافي مستحقات المزارع ${input.farmerName}` }
        : { acc: cashAcc, dr: 0, cr: net, memo: `صرف صافي مستحقات المزارع نقداً — ${input.farmerName}` },
    );
  }
  return {
    date: input.date,
    desc: `تصفية حراج ودلالة - ${input.farmerName}`,
    type: "manual",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines,
  };
}

export function buildLivestockLossEntryInput(input: {
  date: string;
  batchName: string;
  heads: number;
  lossAmount: number;
  reason?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const amt = round2(Math.max(0, input.lossAmount));
  if (amt <= 0) return null;
  return {
    date: input.date,
    desc: `خسارة نافق مواشي (${input.heads} رأس) — ${input.batchName}${input.reason ? ` (${input.reason})` : ""}`,
    type: "adjustment",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "5210", dr: amt, cr: 0, memo: `نافق مواشي ${input.batchName}` },
      { acc: "1131", dr: 0, cr: amt, memo: `تخفيض تكلفة القطيع (${input.heads} رأس)` },
    ],
  };
}

export function buildLivestockSaleEntryInput(input: {
  date: string;
  batchName: string;
  heads: number;
  saleTotal: number;
  costTotal: number;
  partyId?: string;
  settlementAccount?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const sale = round2(Math.max(0, input.saleTotal));
  const cost = round2(Math.max(0, input.costTotal));
  if (sale <= 0) return null;
  const cashAcc = input.settlementAccount?.trim() || "1101";
  const lines: EntryInput["lines"] = [
    input.partyId
      ? { acc: "1121", dr: sale, cr: 0, party: input.partyId, memo: `بيع آجل (${input.heads} رأس) — ${input.batchName}` }
      : { acc: cashAcc, dr: sale, cr: 0, memo: `بيع نقدي (${input.heads} رأس) — ${input.batchName}` },
    { acc: "4101", dr: 0, cr: sale, memo: `إيراد بيع مواشي — ${input.batchName}` },
  ];
  if (cost > 0) {
    lines.push({ acc: "5101", dr: cost, cr: 0, memo: `تكلفة مباعة (${input.heads} رأس) — ${input.batchName}` });
    lines.push({ acc: "1131", dr: 0, cr: cost, memo: `خصم تكلفة رؤوس مباعة` });
  }
  return {
    date: input.date,
    desc: `بيع مواشي (${input.heads} رأس) — ${input.batchName}`,
    type: "sales",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines,
  };
}

// =============================================================================
// Per-Company Local Storage State (Zero hardcoded demo data)
// =============================================================================
export interface AgriOpsState {
  products: AgriProductRecord[];
  seasonalDebts: FarmerSeasonalDebt[];
  flocks: PoultryFlockRecord[];
  livestockBatches: LivestockBatchRecord[];
  livestockEvents: LivestockEventLog[];
  animalTags: AnimalTagRecord[];
  auctionSettlements: AgriAuctionSettlement[];
  crateCustody: CrateCustodyRecord[];
  crateMovements: CrateMovementLog[];
}

export const DEFAULT_AGRI_STATE: AgriOpsState = {
  products: [],
  seasonalDebts: [],
  flocks: [],
  livestockBatches: [],
  livestockEvents: [],
  animalTags: [],
  auctionSettlements: [],
  crateCustody: [],
  crateMovements: [],
};

function agriKey(companyId: string): string {
  return `mizan-agri-ops:${companyId || "primary"}`;
}

export function loadAgriState(companyId: string): AgriOpsState {
  if (typeof window === "undefined") return DEFAULT_AGRI_STATE;
  try {
    const raw = window.localStorage.getItem(agriKey(companyId));
    if (!raw) return DEFAULT_AGRI_STATE;
    const p = JSON.parse(raw) as Partial<AgriOpsState>;
    return {
      products: Array.isArray(p.products) ? p.products : [],
      seasonalDebts: Array.isArray(p.seasonalDebts) ? p.seasonalDebts : [],
      flocks: Array.isArray(p.flocks) ? p.flocks : [],
      livestockBatches: Array.isArray(p.livestockBatches) ? p.livestockBatches : [],
      livestockEvents: Array.isArray(p.livestockEvents) ? p.livestockEvents : [],
      animalTags: Array.isArray(p.animalTags) ? p.animalTags : [],
      auctionSettlements: Array.isArray(p.auctionSettlements) ? p.auctionSettlements : [],
      crateCustody: Array.isArray(p.crateCustody) ? p.crateCustody : [],
      crateMovements: Array.isArray(p.crateMovements) ? p.crateMovements : [],
    };
  } catch {
    return DEFAULT_AGRI_STATE;
  }
}

export function saveAgriState(companyId: string, state: AgriOpsState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(agriKey(companyId), JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("[mizan] Failed to persist agri-ops state:", err);
    return false;
  }
}
