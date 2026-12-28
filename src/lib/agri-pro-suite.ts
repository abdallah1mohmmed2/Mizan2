import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";
import type {
  AgriProductRecord,
  FarmerSeasonalDebt,
  PoultryFlockRecord,
  PoultryVaccineItem,
} from "./agri-ops";

// =============================================================================
// Date Helpers (local ISO strings YYYY-MM-DD)
// =============================================================================
export function addDaysToIso(isoDate: string, days: number): string {
  const parts = isoDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2] + Math.round(days));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const a = fromIso.split("-").map(Number);
  const b = toIso.split("-").map(Number);
  if (a.length !== 3 || b.length !== 3) return 0;
  const t1 = Date.UTC(a[0], a[1] - 1, a[2]);
  const t2 = Date.UTC(b[0], b[1] - 1, b[2]);
  return Math.round((t2 - t1) / 86_400_000);
}

// =============================================================================
// 1. Agri Supplies Pro Helpers (FEFO, Dosage Calculator, Guidance Sheet, Aging)
// =============================================================================
export type AreaUnit = "لبنة" | "معاد" | "فدان" | "هكتار" | "م²";

export const AREA_UNIT_TO_SQM: Record<AreaUnit, number> = {
  "م²": 1,
  "لبنة": 44.44, // اللبنة العشاري اليمنية التقريبية
  "معاد": 4444.4, // المعاد ≈ 100 لبنة
  "فدان": 4200,
  "هكتار": 10000,
};

export interface SprayPlanResult {
  areaSqm: number;
  areaHectares: number;
  totalWaterLiters: number;
  tanksCount: number;
  totalProductQty: number;
  estimatedCost: number;
}

export function computeSprayPlan(input: {
  area: number;
  areaUnit: AreaUnit;
  waterPerHectareLiters: number;
  tankSizeLiters: number;
  dosePerTank: number; // ml or g per sprayer tank
  productUnitPrice?: number;
  pricePerQtyUnit?: number; // e.g., 1000 if price is per Liter/Kg while dose is ml/g
}): SprayPlanResult {
  const sqm = Math.max(0, input.area) * (AREA_UNIT_TO_SQM[input.areaUnit] ?? 1);
  const ha = sqm / 10000;
  const waterL = round2(ha * Math.max(0, input.waterPerHectareLiters));
  const tankSize = Math.max(1, input.tankSizeLiters || 20);
  const tanksCount = waterL > 0 ? Math.max(1, Math.ceil(waterL / tankSize)) : 0;
  const totalProductQty = round2(tanksCount * Math.max(0, input.dosePerTank));
  const divisor = Math.max(1, input.pricePerQtyUnit ?? 1000);
  const estimatedCost = round2((totalProductQty / divisor) * Math.max(0, input.productUnitPrice ?? 0));
  return {
    areaSqm: round2(sqm),
    areaHectares: round2(ha),
    totalWaterLiters: waterL,
    tanksCount,
    totalProductQty,
    estimatedCost,
  };
}

export function sortProductsByFefo(products: AgriProductRecord[]): AgriProductRecord[] {
  return [...products].sort((a, b) => {
    const ad = a.expiryDate || "9999-12-31";
    const bd = b.expiryDate || "9999-12-31";
    return ad.localeCompare(bd);
  });
}

export function getExpiryStatus(
  expiryDate: string,
  today: string,
  warnDays = 60,
): "expired" | "expiring" | "ok" | "none" {
  if (!expiryDate) return "none";
  const days = diffDaysIso(today, expiryDate);
  if (days < 0) return "expired";
  if (days <= warnDays) return "expiring";
  return "ok";
}

export function buildSprayGuidanceText(input: {
  companyName: string;
  product: AgriProductRecord;
  today: string;
  areaLabel: string;
  tanksCount: number;
  dosePerTank: number;
  doseUnit: string;
}): string {
  const safeHarvestDate =
    input.product.phiDays > 0 ? addDaysToIso(input.today, input.product.phiDays) : input.today;
  const lines = [
    `📋 إرشاد رش زراعي — ${input.companyName}`,
    `الصنف: ${input.product.name}`,
    `المادة الفعالة: ${input.product.activeIngredient || "—"}`,
    `الآفة / المحصول: ${input.product.pestType} — ${input.product.cropType || "عام"}`,
    `المساحة: ${input.areaLabel} | عدد الرشاشات (20 لتر): ${input.tanksCount}`,
    `الجرعة لكل رشاشة: ${input.dosePerTank} ${input.doseUnit}`,
    input.product.phiDays > 0
      ? `⚠️ فترة الأمان/التحريم (PHI): ${input.product.phiDays} يوم (الحصاد الآمن بعد: ${safeHarvestDate})`
      : `✅ بدون فترة تحريم قبل الحصاد.`,
    input.product.restricted
      ? `🚨 تحذير: مبيد مقيد/شديد السمية — التزم بالكمامة والقفازات وعدم الرش وقت الرياح.`
      : `التزم بالوقاية الشخصية والرش في الصباح الباكر أو المساء.`,
  ];
  return lines.join("\n");
}

export type DebtAgingBucket = "paid" | "overdue" | "dueSoon" | "upcoming";

export function classifySeasonalDebtAging(
  debt: FarmerSeasonalDebt,
  today: string,
): DebtAgingBucket {
  const balance = round2(Math.max(0, debt.totalPurchases - debt.paidAmount));
  if (balance <= 0.005) return "paid";
  if (!debt.harvestDueDate) return "upcoming";
  const daysLeft = diffDaysIso(today, debt.harvestDueDate);
  if (daysLeft < 0) return "overdue";
  if (daysLeft <= 30) return "dueSoon";
  return "upcoming";
}

export function buildAgriWasteEntryInput(input: {
  date: string;
  productName: string;
  qty: number;
  unitCost: number;
  reason: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const amount = round2(Math.max(0, input.qty) * Math.max(0, input.unitCost));
  if (amount <= 0) return null;
  return {
    date: input.date,
    desc: `إتلاف/هالك زراعي — ${input.productName} (${input.qty}) — ${input.reason}`,
    type: "adjustment",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "5210", dr: amount, cr: 0, memo: `خسارة تلف/انتهاء ${input.productName}` },
      { acc: "1131", dr: 0, cr: amount, memo: `شطب مخزون تالف (${input.qty})` },
    ],
  };
}

// =============================================================================
// 2. Poultry Farm Pro Helpers (EPEF, Layer Hen-Day %, Alerts, Tare Weight)
// =============================================================================
export function computeBroilerEpef(input: {
  livabilityPct: number;
  avgWeightKg: number;
  ageDays: number;
  fcr: number;
}): number {
  if (input.ageDays <= 0 || input.fcr <= 0 || input.avgWeightKg <= 0) return 0;
  return round2(((input.livabilityPct * input.avgWeightKg) / (input.ageDays * input.fcr)) * 100);
}

export function computeLayerMetrics(input: {
  liveBirds: number;
  goodTraysToday: number;
  damagedTraysToday?: number;
  eggsPerTray?: number;
  trayPrice: number;
  dailyFeedCost: number;
}): {
  totalEggs: number;
  henDayPct: number;
  damagedPct: number;
  costPerTray: number;
  dailyRevenue: number;
  dailyMargin: number;
} {
  const ept = Math.max(1, input.eggsPerTray ?? 30);
  const good = Math.max(0, input.goodTraysToday);
  const damaged = Math.max(0, input.damagedTraysToday ?? 0);
  const totalTrays = good + damaged;
  const totalEggs = Math.round(totalTrays * ept);
  const henDayPct = input.liveBirds > 0 ? round2((totalEggs / input.liveBirds) * 100) : 0;
  const damagedPct = totalTrays > 0 ? round2((damaged / totalTrays) * 100) : 0;
  const costPerTray = good > 0 ? round2(input.dailyFeedCost / good) : 0;
  const dailyRevenue = round2(good * Math.max(0, input.trayPrice));
  const dailyMargin = round2(dailyRevenue - Math.max(0, input.dailyFeedCost));
  return { totalEggs, henDayPct, damagedPct, costPerTray, dailyRevenue, dailyMargin };
}

export function computeNetPoultryWeight(input: {
  grossWeightKg: number;
  cratesCount: number;
  crateTareKg: number;
}): number {
  return round2(Math.max(0, input.grossWeightKg - Math.max(0, input.cratesCount) * Math.max(0, input.crateTareKg)));
}

export function generateStandardBroilerVaccines(startDate: string, prefix = "VX"): PoultryVaccineItem[] {
  const plan: { dayAge: number; name: string; method: PoultryVaccineItem["method"]; withdrawalDays?: number }[] = [
    { dayAge: 1, name: "نيوكاسل + IB (عمر يوم)", method: "تقطير" },
    { dayAge: 7, name: "نيوكاسل هتشنر B1", method: "مياه شرب" },
    { dayAge: 12, name: "جامبورو (جرعة أولى)", method: "مياه شرب" },
    { dayAge: 18, name: "نيوكاسل لاسوتا", method: "مياه شرب" },
    { dayAge: 21, name: "جامبورو (جرعة منشطة)", method: "مياه شرب" },
    { dayAge: 28, name: "مضاد وقائي (تحقق من فترة السحب)", method: "مياه شرب", withdrawalDays: 7 },
  ];
  return plan.map((item, idx) => ({
    id: `${prefix}-${idx + 1}`,
    dayAge: item.dayAge,
    name: item.name,
    method: item.method,
    dueDate: addDaysToIso(startDate, item.dayAge),
    done: false,
    withdrawalDays: item.withdrawalDays,
  }));
}

export interface FlockAlert {
  level: "warn" | "critical";
  message: string;
}

export function buildFlockAlerts(flock: PoultryFlockRecord, today: string): FlockAlert[] {
  if (flock.closed) return [];
  const alerts: FlockAlert[] = [];
  const mortPct = flock.initialChicks > 0 ? (flock.mortalityTotal / flock.initialChicks) * 100 : 0;
  if (mortPct >= 8) {
    alerts.push({ level: "critical", message: `نسبة النفوق مرتفعة جداً (${round2(mortPct)}%) — يتطلب تدخلاً بيطرياً فورياً.` });
  } else if (mortPct >= 5) {
    alerts.push({ level: "warn", message: `نسبة النفوق تجاوزت الحد الطبيعي (${round2(mortPct)}%).` });
  }

  if (flock.kind === "broiler" && flock.liveWeightSoldKg > 0) {
    const fcr = flock.feedConsumedKg / flock.liveWeightSoldKg;
    if (fcr > 1.95) {
      alerts.push({ level: "critical", message: `معامل التحويل الغذائي FCR مرتفع (${round2(fcr)}) — راجع جودة العلف والتهوية.` });
    } else if (fcr > 1.8) {
      alerts.push({ level: "warn", message: `معامل FCR أعلى من المثالي (${round2(fcr)}).` });
    }
  }

  if (flock.withdrawalUntil && flock.withdrawalUntil >= today) {
    alerts.push({ level: "critical", message: `فترة سحب مضاد حيوي نشطة حتى ${flock.withdrawalUntil} — يُمنع الذبح/البيع قبل هذا التاريخ.` });
  }

  const lastLog = flock.dailyLogs?.[0];
  if (lastLog?.tempC !== undefined && (lastLog.tempC > 33 || lastLog.tempC < 17)) {
    alerts.push({ level: "warn", message: `حرارة العنبر غير مستقرة (${lastLog.tempC}°م).` });
  }

  const overdueVaccines = (flock.vaccines ?? []).filter((v) => !v.done && v.dueDate < today);
  if (overdueVaccines.length > 0) {
    alerts.push({ level: "warn", message: `يوجد ${overdueVaccines.length} تحصين متأخر عن موعده.` });
  }

  return alerts;
}

// =============================================================================
// 3. Livestock Pro Helpers (Ear Tag ADG & Withdrawal)
// =============================================================================
export function computeAnimalAdg(input: {
  startDate: string;
  asOfDate: string;
  purchaseWeightKg: number;
  currentWeightKg: number;
}): { daysElapsed: number; totalGainKg: number; adgKgPerDay: number } {
  const daysElapsed = Math.max(0, diffDaysIso(input.startDate, input.asOfDate));
  const totalGainKg = round2(Math.max(0, input.currentWeightKg - input.purchaseWeightKg));
  const adgKgPerDay = daysElapsed > 0 ? round2(totalGainKg / daysElapsed) : 0;
  return { daysElapsed, totalGainKg, adgKgPerDay };
}

export function isWithdrawalActive(withdrawalUntil: string | undefined, today: string): boolean {
  if (!withdrawalUntil) return false;
  return withdrawalUntil >= today;
}
