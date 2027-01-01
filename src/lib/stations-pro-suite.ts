import { round2 } from "./format";
import type { EntryInput } from "./accounting";
import type {
  GasCylinderSize,
  GasStockRecord,
  PowerSubscriberRecord,
  SolarBundleLine,
} from "./stations-ops";

// =============================================================================
// 1. Water Station Pro Helpers
// =============================================================================
export interface WaterSubscriberRecord {
  id: string;
  name: string;
  phone: string;
  meterNo: string;
  previousReading: number;
  currentReading: number;
  fixedFee: number;
  tier1LimitM3: number;
  tier1Rate: number;
  tier2Rate: number;
  arrears: number;
  lastBilledDate: string;
}

export interface WaterTankerDispatchRecord {
  id: string;
  date: string;
  driverName: string;
  area: string;
  capacityM3: number;
  amount: number;
  paid: boolean;
}

export interface WaterMaintenanceRecord {
  id: string;
  date: string;
  kind: "filter" | "pump_oil" | "tds_test" | "repair";
  readingText: string;
  runtimeHours: number;
  nextDueHours: number;
  notes: string;
}

export const WATER_MAINT_LABELS: Record<WaterMaintenanceRecord["kind"], string> = {
  filter: "تغيير فلاتر",
  pump_oil: "زيت وصيانة مضخة",
  tds_test: "فحص جودة (TDS/pH)",
  repair: "صيانة بئر / أنابيب",
};

export function resolveEffectivePumpRate(
  baseRate: number,
  shareholderRate: number,
  isShareholder: boolean,
): number {
  const base = Math.max(0, round2(baseRate));
  const sh = Math.max(0, round2(shareholderRate));
  return isShareholder && sh > 0 ? sh : base;
}

export function buildPartnerPayoutEntry(input: {
  date: string;
  partnerName: string;
  amount: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: `صرف حصة أرباح الشريك: ${input.partnerName}`,
    type: "manual",
    cur: "YER",
    rate: 1,
    auto: true,
    lines: [
      { acc: "3201", dr: amt, cr: 0, memo: `مسحوبات / توزيع أرباح ${input.partnerName}` },
      { acc: "1101", dr: 0, cr: amt, memo: "صرف نقدي من الصندوق" },
    ],
  };
}

export function buildWorkerWageEntry(input: {
  date: string;
  workerName: string;
  amount: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: `صرف أجر المشغل / العامل: ${input.workerName}`,
    type: "manual",
    cur: "YER",
    rate: 1,
    auto: true,
    lines: [
      { acc: "5101", dr: amt, cr: 0, memo: `أجور تشغيل محطة المياه — ${input.workerName}` },
      { acc: "1101", dr: 0, cr: amt, memo: "صرف نقدي من الصندوق" },
    ],
  };
}

// =============================================================================
// 2. Power Station Pro Helpers
// =============================================================================
export interface GeneratorRecord {
  id: string;
  name: string;
  capacityKva: number;
  status: "active" | "standby" | "maintenance";
  runtimeHours: number;
  oilServiceEveryHours: number;
  lastOilServiceHours: number;
  fuelLitersUsed: number;
  kwhProduced: number;
}

export interface FeederLossRow {
  feederLine: string;
  subscribersCount: number;
  billedKwh: number;
  injectedKwh: number;
  lossKwh: number;
  lossPct: number;
  status: "ok" | "warn" | "critical";
}

export interface PrepaidRechargeRecord {
  id: string;
  date: string;
  subscriberId: string;
  subscriberName: string;
  amountPaid: number;
  arrearsDeducted: number;
  netCreditAmount: number;
  tokenCode: string;
}

export interface PowerAnomalyRecord {
  id: string;
  date: string;
  feederLine: string;
  meterNo: string;
  kind: "outage" | "tamper" | "reverse_meter" | "broken_seal";
  notes: string;
  resolved: boolean;
}

export const GENERATOR_STATUS_LABELS: Record<GeneratorRecord["status"], string> = {
  active: "يعمل الآن",
  standby: "احتياطي",
  maintenance: "صيانة",
};

export const POWER_ANOMALY_LABELS: Record<PowerAnomalyRecord["kind"], string> = {
  outage: "انقطاع خط",
  tamper: "اشتباه تلاعب/سرقة",
  reverse_meter: "قراءة عكسية",
  broken_seal: "كسر ختم عداد",
};

export function computeGeneratorMetrics(gen: GeneratorRecord): {
  litersPerKwh: number;
  hoursUntilOilService: number;
  oilServiceDue: boolean;
} {
  const litersPerKwh = gen.kwhProduced > 0 ? round2(gen.fuelLitersUsed / gen.kwhProduced) : 0;
  const elapsed = Math.max(0, gen.runtimeHours - gen.lastOilServiceHours);
  const hoursUntilOilService = round2(gen.oilServiceEveryHours - elapsed);
  return {
    litersPerKwh,
    hoursUntilOilService,
    oilServiceDue: hoursUntilOilService <= 0,
  };
}

export function computeFeederLossBreakdown(
  subscribers: PowerSubscriberRecord[],
  feederInjectedKwhMap: Record<string, number>,
): FeederLossRow[] {
  const groups = new Map<string, { count: number; billed: number }>();
  for (const s of subscribers) {
    const key = (s.feederLine || "خط عام").trim();
    const cur = groups.get(key) ?? { count: 0, billed: 0 };
    cur.count += 1;
    cur.billed = round2(cur.billed + Math.max(0, s.currentReading - s.previousReading));
    groups.set(key, cur);
  }
  return Array.from(groups.entries()).map(([feederLine, g]) => {
    const injectedKwh = Math.max(0, round2(feederInjectedKwhMap[feederLine] ?? 0));
    const lossKwh = injectedKwh > 0 ? round2(Math.max(0, injectedKwh - g.billed)) : 0;
    const lossPct = injectedKwh > 0 ? round2((lossKwh / injectedKwh) * 100) : 0;
    const status: FeederLossRow["status"] = lossPct >= 18 ? "critical" : lossPct >= 10 ? "warn" : "ok";
    return {
      feederLine,
      subscribersCount: g.count,
      billedKwh: g.billed,
      injectedKwh,
      lossKwh,
      lossPct,
      status,
    };
  });
}

export function computePrepaidTopUpSplit(input: {
  amountPaid: number;
  arrears: number;
  arrearsDeductPct: number;
}): { arrearsDeducted: number; netCreditAmount: number; remainingArrears: number } {
  const paid = Math.max(0, round2(input.amountPaid));
  const arr = Math.max(0, round2(input.arrears));
  const pct = Math.min(100, Math.max(0, input.arrearsDeductPct));
  const maxDeduct = round2((paid * pct) / 100);
  const arrearsDeducted = round2(Math.min(arr, maxDeduct));
  const netCreditAmount = round2(Math.max(0, paid - arrearsDeducted));
  const remainingArrears = round2(Math.max(0, arr - arrearsDeducted));
  return { arrearsDeducted, netCreditAmount, remainingArrears };
}

// =============================================================================
// 3. Fuel Station Pro Helpers
// =============================================================================
export interface TankDeliveryRecord {
  id: string;
  date: string;
  tankId: string;
  tankLabel: string;
  invoiceLiters: number;
  preDipLiters: number;
  postDipLiters: number;
  measuredReceived: number;
  varianceLiters: number;
  waterLevelMm: number;
  supplier: string;
}

export interface FuelPriceChangeRecord {
  id: string;
  timestamp: string;
  fuelType: "petrol" | "diesel" | "kerosene";
  oldPrice: number;
  newPrice: number;
  reason: string;
}

export interface FuelShiftMetaRecord {
  shiftId: string;
  attendantName: string;
  period: "morning" | "evening" | "night";
  calibrationTestLiters: number;
  managerApproved: boolean;
  managerPinNote: string;
}

export const SHIFT_PERIOD_LABELS: Record<FuelShiftMetaRecord["period"], string> = {
  morning: "صباحية",
  evening: "مسائية",
  night: "ليلية",
};

export function computeTankFillStatus(input: {
  bookBalance: number;
  capacityLiters: number;
  varianceLiters: number;
  waterLevelMm?: number;
}): {
  fillPct: number;
  ullageLiters: number;
  evaporationPct: number;
  evaporationStatus: "ok" | "warn" | "leak_alert";
  waterAlert: boolean;
} {
  const cap = Math.max(1, input.capacityLiters);
  const bal = Math.max(0, input.bookBalance);
  const fillPct = Math.min(100, round2((bal / cap) * 100));
  const ullageLiters = round2(Math.max(0, cap - bal));
  const base = Math.max(bal, cap * 0.25, 1);
  const evaporationPct = input.varianceLiters < 0 ? round2((Math.abs(input.varianceLiters) / base) * 100) : 0;
  const evaporationStatus: "ok" | "warn" | "leak_alert" =
    evaporationPct > 0.5 ? "leak_alert" : evaporationPct >= 0.3 ? "warn" : "ok";
  const waterAlert = (input.waterLevelMm ?? 0) >= 15;
  return { fillPct, ullageLiters, evaporationPct, evaporationStatus, waterAlert };
}

export function computeTankerDeliveryVariance(input: {
  invoiceLiters: number;
  preDipLiters: number;
  postDipLiters: number;
}): { measuredReceived: number; varianceLiters: number; shortage: boolean } {
  const measuredReceived = round2(Math.max(0, input.postDipLiters - input.preDipLiters));
  const varianceLiters = round2(measuredReceived - Math.max(0, input.invoiceLiters));
  return { measuredReceived, varianceLiters, shortage: varianceLiters < -20 };
}

export function computeNetPumpLitersAfterCalibration(
  openingMeter: number,
  closingMeter: number,
  calibrationTestLiters: number,
): number {
  const raw = Math.max(0, round2(closingMeter - openingMeter));
  const test = Math.max(0, round2(calibrationTestLiters));
  return round2(Math.max(0, raw - test));
}

export function sumCashDenominations(counts: Record<string, number>): number {
  let total = 0;
  for (const [denom, qty] of Object.entries(counts)) {
    const d = Number(denom);
    const q = Math.max(0, Math.floor(Number(qty) || 0));
    if (Number.isFinite(d) && d > 0) total += d * q;
  }
  return round2(total);
}

// =============================================================================
// 4. Gas Station Pro Helpers
// =============================================================================
export interface GasRefillBatchRecord {
  id: string;
  date: string;
  size: GasCylinderSize;
  kgDelivered: number;
  cylindersFilled: number;
  expectedKgUsed: number;
  lossKg: number;
}

export interface GasCylinderTagRecord {
  id: string;
  tagCode: string;
  size: GasCylinderSize;
  status: "full" | "empty" | "damaged" | "in_repair";
  valveCheckedDate: string;
  notes: string;
}

export const CYLINDER_KG_MAP: Record<GasCylinderSize, number> = {
  domestic: 12,
  commercial: 25,
  large: 45,
};

export function applyGasStockForCustodyOut(
  stocks: GasStockRecord[],
  size: GasCylinderSize,
  qty: number,
): GasStockRecord[] {
  const q = Math.max(0, Math.floor(qty));
  return stocks.map((s) =>
    s.size === size ? { ...s, full: Math.max(0, s.full - q) } : s,
  );
}

export function applyGasStockForCustodyReturn(
  stocks: GasStockRecord[],
  size: GasCylinderSize,
  qty: number,
): GasStockRecord[] {
  const q = Math.max(0, Math.floor(qty));
  return stocks.map((s) =>
    s.size === size ? { ...s, empty: s.empty + q } : s,
  );
}

export function applyGasStockForTruckSettlement(
  stocks: GasStockRecord[],
  input: { size: GasCylinderSize; soldCash: number; soldCredit: number; returnedEmpty: number },
): GasStockRecord[] {
  const sold = Math.max(0, Math.floor(input.soldCash)) + Math.max(0, Math.floor(input.soldCredit));
  const ret = Math.max(0, Math.floor(input.returnedEmpty));
  return stocks.map((s) =>
    s.size === input.size
      ? { ...s, full: Math.max(0, s.full - sold), empty: s.empty + ret }
      : s,
  );
}

export function repairDamagedCylinderStock(
  stocks: GasStockRecord[],
  size: GasCylinderSize,
  qty: number,
): GasStockRecord[] {
  const q = Math.max(0, Math.floor(qty));
  return stocks.map((s) => {
    if (s.size !== size) return s;
    const moved = Math.min(s.damaged, q);
    return { ...s, damaged: s.damaged - moved, empty: s.empty + moved };
  });
}

export function computeGasRefillConversion(input: {
  size: GasCylinderSize;
  cylindersFilled: number;
  kgWithdrawn: number;
}): { expectedKgUsed: number; lossKg: number; lossPct: number } {
  const expectedKgUsed = round2(Math.max(0, input.cylindersFilled) * CYLINDER_KG_MAP[input.size]);
  const withdrawn = Math.max(0, round2(input.kgWithdrawn));
  const lossKg = round2(Math.max(0, withdrawn - expectedKgUsed));
  const lossPct = withdrawn > 0 ? round2((lossKg / withdrawn) * 100) : 0;
  return { expectedKgUsed, lossKg, lossPct };
}

export function computeDaysHeld(startIso: string, todayIso: string): number {
  const s = Date.parse(`${startIso.slice(0, 10)}T00:00:00Z`);
  const t = Date.parse(`${todayIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(s) || !Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((t - s) / 86_400_000));
}

export function buildGasTruckSettlementEntry(input: {
  date: string;
  driverName: string;
  cashDue: number;
  creditDue: number;
  partyId?: string;
}): EntryInput {
  const cash = round2(Math.max(0, input.cashDue));
  const credit = round2(Math.max(0, input.creditDue));
  const total = round2(cash + credit);
  const lines: EntryInput["lines"] = [];
  if (cash > 0) lines.push({ acc: "1101", dr: cash, cr: 0, memo: `تحصيل سيارة توزيع الغاز — ${input.driverName}` });
  if (credit > 0) lines.push({ acc: "1121", dr: credit, cr: 0, ...(input.partyId ? { party: input.partyId } : {}), memo: `آجل سيارة توزيع الغاز — ${input.driverName}` });
  lines.push({ acc: "4101", dr: 0, cr: total, memo: `إيرادات توزيع الغاز — ${input.driverName}` });
  return {
    date: input.date,
    desc: `تسوية سيارة توزيع غاز: ${input.driverName}`,
    type: "sales",
    cur: "YER",
    rate: 1,
    auto: true,
    lines,
  };
}

// =============================================================================
// 5. Solar Energy Pro Helpers
// =============================================================================
export interface SolarScrapEntry {
  id: string;
  date: string;
  customerName: string;
  batteryType: string;
  qty: number;
  weightKg: number;
  condition: "weak" | "dead" | "swollen";
  deductionValue: number;
}

export interface SolarWarrantyClaim {
  id: string;
  date: string;
  serialNo: string;
  customerName: string;
  issue: string;
  status: "inspecting" | "replaced" | "rejected";
}

export const SOLAR_CLAIM_LABELS: Record<SolarWarrantyClaim["status"], string> = {
  inspecting: "قيد الفحص",
  replaced: "تم الاستبدال",
  rejected: "مرفوض",
};

export interface SolarCommissioningChecklist {
  id: string;
  date: string;
  customerName: string;
  earthingOk: boolean;
  breakersOk: boolean;
  polarityOk: boolean;
  stringVoltage: string;
  signedBy: string;
}

export const SOLAR_PRESET_TEMPLATES: Record<"3kw" | "5kw" | "10kw" | "agri", { label: string; lines: SolarBundleLine[]; installFee: number }> = {
  "3kw": {
    label: "منظومة منزلية 3kW",
    lines: [
      { name: "ألواح شمسية 550W Mono", qty: 4, unitPrice: 52000 },
      { name: "بطاريات جل 200Ah", qty: 2, unitPrice: 135000 },
      { name: "إنفرتر هجين 3kW", qty: 1, unitPrice: 195000 },
      { name: "قواعد وكوابل وقواطع", qty: 1, unitPrice: 65000 },
    ],
    installFee: 55000,
  },
  "5kw": {
    label: "منظومة متكاملة 5kW",
    lines: [
      { name: "ألواح شمسية 550W Mono", qty: 8, unitPrice: 52000 },
      { name: "بطارية ليثيوم 5kWh LiFePO4", qty: 1, unitPrice: 620000 },
      { name: "إنفرتر هجين 5kW", qty: 1, unitPrice: 285000 },
      { name: "قواعد وكوابل وقواطع", qty: 1, unitPrice: 95000 },
    ],
    installFee: 85000,
  },
  "10kw": {
    label: "منظومة تجارية 10kW",
    lines: [
      { name: "ألواح شمسية 550W Mono", qty: 16, unitPrice: 51000 },
      { name: "بطارية ليثيوم 5kWh LiFePO4", qty: 2, unitPrice: 610000 },
      { name: "إنفرتر هجين 10kW", qty: 1, unitPrice: 540000 },
      { name: "لوحة حماية وتأريض وكوابل", qty: 1, unitPrice: 175000 },
    ],
    installFee: 145000,
  },
  agri: {
    label: "منظومة ري شمسي زراعية",
    lines: [
      { name: "ألواح شمسية 550W Mono", qty: 20, unitPrice: 50000 },
      { name: "إنفرتر مضخة VFD 7.5kW", qty: 1, unitPrice: 410000 },
      { name: "هياكل حديد مجلفن وكوابل غاطسة", qty: 1, unitPrice: 220000 },
    ],
    installFee: 120000,
  },
};

export function computeSolarSystemSizing(input: {
  dailyLoadWh: number;
  peakLoadW: number;
  autonomyHours: number;
  batteryType: "lifepo4" | "gel";
  sunHours?: number;
  systemVoltage?: 12 | 24 | 48;
}): {
  recommendedInverterKw: number;
  recommendedPanelsCount: number;
  panelWatts: number;
  batteryKwh: number;
  batteryAh: number;
  dailyProductionWh: number;
} {
  const daily = Math.max(0, input.dailyLoadWh);
  const peak = Math.max(0, input.peakLoadW);
  const sunH = Math.max(2, input.sunHours ?? 5);
  const dod = input.batteryType === "lifepo4" ? 0.8 : 0.5;
  const voltage = input.systemVoltage ?? (peak >= 3500 ? 48 : peak >= 1500 ? 24 : 12);

  // Inverter safety factor 1.25 rounded up to 0.5 kW step
  const rawInvKw = (peak * 1.25) / 1000;
  const recommendedInverterKw = Math.max(1, Math.ceil(rawInvKw * 2) / 2);

  // Panels cover daily load with 25% system losses
  const panelWatts = 550;
  const requiredArrayW = (daily * 1.25) / sunH;
  const recommendedPanelsCount = Math.max(1, Math.ceil(requiredArrayW / panelWatts));
  const dailyProductionWh = round2(recommendedPanelsCount * panelWatts * sunH * 0.8);

  // Battery bank for autonomy hours
  const backupWh = daily * (Math.max(1, input.autonomyHours) / 24);
  const batteryKwh = round2(Math.max(1.2, backupWh / dod / 1000));
  const batteryAh = Math.ceil((batteryKwh * 1000) / voltage);

  return {
    recommendedInverterKw,
    recommendedPanelsCount,
    panelWatts,
    batteryKwh,
    batteryAh,
    dailyProductionWh,
  };
}

export function buildSolarWarrantyCertificateHtml(input: {
  companyName: string;
  serialNo: string;
  categoryLabel: string;
  model: string;
  customerName: string;
  soldDate: string;
  expiryDate: string;
  warrantyMonths: number;
}): string {
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>شهادة ضمان — ${input.serialNo}</title><style>body{font-family:Tajawal,Arial,sans-serif;padding:32px;color:#0f172a;max-width:720px;margin:auto}h1{margin:0 0 6px;color:#0369a1}table{width:100%;border-collapse:collapse;margin:18px 0}td,th{border:1px solid #cbd5e1;padding:10px;text-align:right}.box{border:2px solid #0284c7;border-radius:12px;padding:24px}</style></head><body><div class="box"><h1>شهادة ضمان منظومة / قطعة طاقة شمسية</h1><p>${input.companyName}</p><table><tr><th>الرقم التسلسلي (SN)</th><td dir="ltr">${input.serialNo}</td></tr><tr><th>الفئة والموديل</th><td>${input.categoryLabel} — ${input.model}</td></tr><tr><th>العميل</th><td>${input.customerName}</td></tr><tr><th>تاريخ البيع</th><td>${input.soldDate}</td></tr><tr><th>مدة الضمان</th><td>${input.warrantyMonths} شهر</td></tr><tr><th>تاريخ الانتهاء</th><td>${input.expiryDate}</td></tr></table><p style="font-size:12px;color:#475569">يشمل الضمان العيوب المصنعية فقط ولا يشمل سوء التركيب خارج إشراف الفنيين المعتمدين أو التعرض للمياه والكسر.</p><div style="display:flex;justify-content:space-between;margin-top:40px"><div>توقيع المستلم: ______________</div><div>ختم المؤسسة: ______________</div></div></div></body></html>`;
}

export function buildGasManifestHtml(input: {
  companyName: string;
  date: string;
  driverName: string;
  sizeLabel: string;
  dispatchedFull: number;
  soldCash: number;
  soldCredit: number;
  returnedEmpty: number;
  remainingFull: number;
  cashDueLabel: string;
}): string {
  return `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>كشف تسوية سيارة غاز</title><style>body{font-family:Tajawal,Arial,sans-serif;padding:30px;color:#0f172a;max-width:720px;margin:auto}table{width:100%;border-collapse:collapse;margin:18px 0}td,th{border:1px solid #cbd5e1;padding:9px;text-align:right}</style></head><body><h2>${input.companyName} — كشف تحميل وتسوية سيارة توزيع غاز</h2><p>التاريخ: ${input.date} &nbsp;|&nbsp; السائق: <strong>${input.driverName}</strong></p><table><tr><th>الحجم</th><td>${input.sizeLabel}</td></tr><tr><th>المحمّل صباحاً (ممتلئ)</th><td>${input.dispatchedFull}</td></tr><tr><th>المباع نقداً</th><td>${input.soldCash}</td></tr><tr><th>المباع آجلاً</th><td>${input.soldCredit}</td></tr><tr><th>الفارغ المرتجع</th><td>${input.returnedEmpty}</td></tr><tr><th>المتبقي ممتلئ</th><td>${input.remainingFull}</td></tr><tr><th>المطلوب نقداً</th><td><strong>${input.cashDueLabel}</strong></td></tr></table><div style="display:flex;justify-content:space-between;margin-top:40px"><div>توقيع السائق: ______________</div><div>أمين المستودع: ______________</div></div></body></html>`;
}

// =============================================================================
// Per-Company Scoped Persistence
// =============================================================================
export interface StationsProSuiteState {
  // Water
  waterSubscribers: WaterSubscriberRecord[];
  waterTankers: WaterTankerDispatchRecord[];
  waterMaintenance: WaterMaintenanceRecord[];
  waterShareholderRate: number;
  // Power
  generators: GeneratorRecord[];
  feederInjectedKwhMap: Record<string, number>;
  prepaidRecharges: PrepaidRechargeRecord[];
  powerAnomalies: PowerAnomalyRecord[];
  // Fuel
  tankCapacities: Record<string, number>;
  tankWaterLevelsMm: Record<string, number>;
  tankDeliveries: TankDeliveryRecord[];
  fuelPriceHistory: FuelPriceChangeRecord[];
  fuelShiftMeta: FuelShiftMetaRecord[];
  // Gas
  gasRefillBatches: GasRefillBatchRecord[];
  gasCylinderTags: GasCylinderTagRecord[];
  // Solar
  solarScrapLog: SolarScrapEntry[];
  solarClaims: SolarWarrantyClaim[];
  solarChecklists: SolarCommissioningChecklist[];
}

export const EMPTY_STATIONS_PRO_STATE: StationsProSuiteState = {
  waterSubscribers: [],
  waterTankers: [],
  waterMaintenance: [],
  waterShareholderRate: 0,
  generators: [],
  feederInjectedKwhMap: {},
  prepaidRecharges: [],
  powerAnomalies: [],
  tankCapacities: {},
  tankWaterLevelsMm: {},
  tankDeliveries: [],
  fuelPriceHistory: [],
  fuelShiftMeta: [],
  gasRefillBatches: [],
  gasCylinderTags: [],
  solarScrapLog: [],
  solarClaims: [],
  solarChecklists: [],
};

function proStorageKey(companyId: string): string {
  return `mizan-stations-pro:${companyId || "primary"}`;
}

export function loadStationsProState(companyId: string): StationsProSuiteState {
  if (typeof window === "undefined") return EMPTY_STATIONS_PRO_STATE;
  try {
    const raw = window.localStorage.getItem(proStorageKey(companyId));
    if (!raw) return EMPTY_STATIONS_PRO_STATE;
    const p = JSON.parse(raw) as Partial<StationsProSuiteState>;
    return {
      waterSubscribers: Array.isArray(p.waterSubscribers) ? p.waterSubscribers : [],
      waterTankers: Array.isArray(p.waterTankers) ? p.waterTankers : [],
      waterMaintenance: Array.isArray(p.waterMaintenance) ? p.waterMaintenance : [],
      waterShareholderRate: typeof p.waterShareholderRate === "number" ? p.waterShareholderRate : 0,
      generators: Array.isArray(p.generators) ? p.generators : [],
      feederInjectedKwhMap: p.feederInjectedKwhMap && typeof p.feederInjectedKwhMap === "object" ? p.feederInjectedKwhMap : {},
      prepaidRecharges: Array.isArray(p.prepaidRecharges) ? p.prepaidRecharges : [],
      powerAnomalies: Array.isArray(p.powerAnomalies) ? p.powerAnomalies : [],
      tankCapacities: p.tankCapacities && typeof p.tankCapacities === "object" ? p.tankCapacities : {},
      tankWaterLevelsMm: p.tankWaterLevelsMm && typeof p.tankWaterLevelsMm === "object" ? p.tankWaterLevelsMm : {},
      tankDeliveries: Array.isArray(p.tankDeliveries) ? p.tankDeliveries : [],
      fuelPriceHistory: Array.isArray(p.fuelPriceHistory) ? p.fuelPriceHistory : [],
      fuelShiftMeta: Array.isArray(p.fuelShiftMeta) ? p.fuelShiftMeta : [],
      gasRefillBatches: Array.isArray(p.gasRefillBatches) ? p.gasRefillBatches : [],
      gasCylinderTags: Array.isArray(p.gasCylinderTags) ? p.gasCylinderTags : [],
      solarScrapLog: Array.isArray(p.solarScrapLog) ? p.solarScrapLog : [],
      solarClaims: Array.isArray(p.solarClaims) ? p.solarClaims : [],
      solarChecklists: Array.isArray(p.solarChecklists) ? p.solarChecklists : [],
    };
  } catch {
    return EMPTY_STATIONS_PRO_STATE;
  }
}

export function saveStationsProState(companyId: string, state: StationsProSuiteState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(proStorageKey(companyId), JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("[mizan] Failed to persist stations-pro state:", err);
    return false;
  }
}
