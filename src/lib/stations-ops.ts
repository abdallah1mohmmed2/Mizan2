import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";

// =============================================================================
// 1. Water Stations & Wells (محطات المياه والآبار): Pump sessions, cloud deduction,
//    tiered drinking-water meters, partner profit sharing, worker wages & diesel log
// =============================================================================
export type WaterEnergyMode = "diesel" | "solar" | "hybrid";

export const WATER_ENERGY_LABELS: Record<WaterEnergyMode, string> = {
  diesel: "ديزل",
  solar: "طاقة شمسية",
  hybrid: "هجين (ديزل + شمسية)",
};

export interface PumpSessionRecord {
  id: string;
  date: string;
  customerName: string;
  isShareholder: boolean;
  energyMode: WaterEnergyMode;
  rawMinutes: number;
  cloudDeductionMinutes: number;
  cloudDeductionPct: number;
  effectiveMinutes: number;
  hourlyRate: number;
  totalAmount: number;
  settled: boolean;
  notes?: string;
}

export interface WaterPartnerRecord {
  id: string;
  name: string;
  sharePct: number; // percentage of shares (e.g. 25 means 25%)
}

export type WorkerWageMode = "fixed" | "hourly" | "percent";

export const WORKER_WAGE_LABELS: Record<WorkerWageMode, string> = {
  fixed: "راتب شهري ثابت",
  hourly: "بالساعة التشغيلية",
  percent: "نسبة من الدخل",
};

export interface WaterWorkerRecord {
  id: string;
  name: string;
  mode: WorkerWageMode;
  value: number; // amount (fixed/hourly) or percentage (0-100)
  hoursWorked: number;
}

export interface WaterExpenseRecord {
  id: string;
  date: string;
  category: "diesel" | "oil" | "maintenance" | "other";
  desc: string;
  amount: number;
}

export const WATER_EXPENSE_LABELS: Record<WaterExpenseRecord["category"], string> = {
  diesel: "ديزل / وقود",
  oil: "زيوت وفلاتر",
  maintenance: "صيانة مضخة / بئر",
  other: "مصاريف تشغيل أخرى",
};

/** Computes effective pump duration and charge after cloud/weak-sun deduction. */
export function computePumpSessionBilling(input: {
  energyMode: WaterEnergyMode;
  rawMinutes: number;
  cloudDeductionMinutes?: number;
  cloudDeductionPct?: number;
  hourlyRate: number;
}): {
  rawMinutes: number;
  deductedMinutes: number;
  effectiveMinutes: number;
  effectiveHours: number;
  totalAmount: number;
} {
  const raw = Math.max(0, round2(input.rawMinutes));
  const rate = Math.max(0, round2(input.hourlyRate));
  // Cloud deduction applies to solar or hybrid modes.
  const canDeduct = input.energyMode === "solar" || input.energyMode === "hybrid";
  const pct = canDeduct ? Math.min(100, Math.max(0, input.cloudDeductionPct ?? 0)) : 0;
  const fixedMin = canDeduct ? Math.max(0, input.cloudDeductionMinutes ?? 0) : 0;
  const pctMin = round2((raw * pct) / 100);
  const deductedMinutes = Math.min(raw, round2(fixedMin + pctMin));
  const effectiveMinutes = Math.max(0, round2(raw - deductedMinutes));
  const effectiveHours = round2(effectiveMinutes / 60);
  const totalAmount = round2((effectiveMinutes / 60) * rate);
  return { rawMinutes: raw, deductedMinutes, effectiveMinutes, effectiveHours, totalAmount };
}

/** Tiered drinking-water meter bill with fixed monthly subscription fee. */
export function computeWaterMeterTieredBill(input: {
  previousReading: number;
  currentReading: number;
  fixedFee: number;
  tier1LimitM3: number;
  tier1Rate: number;
  tier2Rate: number;
}): { consumedM3: number; tier1M3: number; tier2M3: number; usageCharge: number; totalDue: number; valid: boolean } {
  if (input.currentReading < input.previousReading) {
    return { consumedM3: 0, tier1M3: 0, tier2M3: 0, usageCharge: 0, totalDue: 0, valid: false };
  }
  const consumedM3 = round2(input.currentReading - input.previousReading);
  const limit = Math.max(0, input.tier1LimitM3);
  const tier1M3 = Math.min(consumedM3, limit);
  const tier2M3 = Math.max(0, round2(consumedM3 - limit));
  const usageCharge = round2(tier1M3 * Math.max(0, input.tier1Rate) + tier2M3 * Math.max(0, input.tier2Rate));
  const totalDue = round2(usageCharge + Math.max(0, input.fixedFee));
  return { consumedM3, tier1M3, tier2M3, usageCharge, totalDue, valid: true };
}

/** Remainder-safe partner profit/expense distribution by ownership percentage. */
export function computePartnerDistribution(input: {
  totalRevenue: number;
  totalExpenses: number;
  partners: Pick<WaterPartnerRecord, "name" | "sharePct">[];
}): {
  netProfit: number;
  totalSharePct: number;
  shares: { name: string; sharePct: number; amount: number }[];
} {
  const netProfit = round2(input.totalRevenue - input.totalExpenses);
  const totalSharePct = round2(input.partners.reduce((s, p) => s + Math.max(0, p.sharePct), 0));
  if (input.partners.length === 0 || totalSharePct <= 0) {
    return { netProfit, totalSharePct, shares: [] };
  }
  let allocated = 0;
  const shares = input.partners.map((p, idx) => {
    const pct = Math.max(0, p.sharePct);
    if (idx === input.partners.length - 1 && Math.abs(totalSharePct - 100) < 0.01) {
      return { name: p.name, sharePct: pct, amount: round2(netProfit - allocated) };
    }
    const amt = round2((netProfit * pct) / totalSharePct);
    allocated = round2(allocated + amt);
    return { name: p.name, sharePct: pct, amount: amt };
  });
  return { netProfit, totalSharePct, shares };
}

export function computeWorkerWage(input: {
  mode: WorkerWageMode;
  value: number;
  hoursWorked: number;
  revenue: number;
}): number {
  const v = Math.max(0, input.value);
  if (input.mode === "fixed") return round2(v);
  if (input.mode === "hourly") return round2(v * Math.max(0, input.hoursWorked));
  return round2((Math.max(0, input.revenue) * Math.min(100, v)) / 100);
}

/** Balanced journal entry for water station billing (Dr Cash/AR, Cr Sales). */
export function buildWaterBillingEntryInput(input: {
  date: string;
  desc: string;
  amount: number;
  paymentMode: "cash" | "credit";
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  const debitAcc = input.paymentMode === "cash" ? "1101" : "1121";
  return {
    date: input.date,
    desc: input.desc,
    type: "sales",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: debitAcc, dr: amt, cr: 0, ...(input.paymentMode === "credit" && input.partyId ? { party: input.partyId } : {}), memo: input.desc },
      { acc: "4101", dr: 0, cr: amt, memo: "إيرادات محطة المياه والسقاية" },
    ],
  };
}

// =============================================================================
// 2. Commercial Power Stations (محطات الكهرباء التجارية): Lines/feeders,
//    meter validation, billing, prepaid, power loss %, cost per kWh, reconnect
// =============================================================================
export type PowerMeterType = "residential" | "commercial";

export interface PowerSubscriberRecord {
  id: string;
  name: string;
  feederLine: string; // خط أ، خط ب...
  meterNo: string;
  meterType: PowerMeterType;
  breakerAmps: number;
  depositAmount: number;
  previousReading: number;
  currentReading: number;
  ratePerKwh: number;
  monthlyFee: number;
  arrears: number;
  prepaidCredit: boolean;
  disconnected: boolean;
  reconnectFee: number;
}

export function validatePowerMeterReading(
  previousReading: number,
  currentReading: number,
  maxJumpKwh = 2000,
): { valid: boolean; consumed: number; warning?: string } {
  const prev = round2(previousReading);
  const curr = round2(currentReading);
  if (curr < prev) {
    return {
      valid: false,
      consumed: 0,
      warning: `القراءة الحالية (${curr}) أقل من السابقة (${prev}) — تحقق من العداد.`,
    };
  }
  const consumed = round2(curr - prev);
  if (consumed > maxJumpKwh) {
    return {
      valid: true,
      consumed,
      warning: `قفزة استهلاك غير معتادة (${consumed} ك.و.س) تتجاوز الحد المرجعي (${maxJumpKwh}).`,
    };
  }
  return { valid: true, consumed };
}

export function computePowerLoss(
  generatedKwh: number,
  billedKwh: number,
): { generatedKwh: number; billedKwh: number; lossKwh: number; lossPct: number } {
  const gen = Math.max(0, round2(generatedKwh));
  const billed = Math.max(0, round2(billedKwh));
  if (gen <= 0) return { generatedKwh: gen, billedKwh: billed, lossKwh: 0, lossPct: 0 };
  const lossKwh = round2(Math.max(0, gen - billed));
  const lossPct = round2((lossKwh / gen) * 100);
  return { generatedKwh: gen, billedKwh: billed, lossKwh, lossPct };
}

export function computeCostPerKwh(fuelAndOilCost: number, generatedKwh: number): number {
  const gen = Math.max(0, generatedKwh);
  if (gen <= 0) return 0;
  return round2(Math.max(0, fuelAndOilCost) / gen);
}

export function computeSubscriberBill(input: {
  consumed: number;
  rate: number;
  monthlyFee: number;
  arrears: number;
  reconnectFee?: number;
}): { energyCharge: number; totalDue: number } {
  const energyCharge = round2(Math.max(0, input.consumed) * Math.max(0, input.rate));
  const totalDue = round2(
    energyCharge + Math.max(0, input.monthlyFee) + Math.max(0, input.arrears) + Math.max(0, input.reconnectFee ?? 0),
  );
  return { energyCharge, totalDue };
}

// =============================================================================
// 3. Fuel Stations (محطات الوقود): Pump shift meter reconciliation, tank dipstick
//    variance (evaporation/leakage), corporate credit coupon books (بونات)
// =============================================================================
export type FuelType = "petrol" | "diesel" | "kerosene";

export const FUEL_TYPE_LABELS: Record<FuelType, string> = {
  petrol: "بترول / بنزين",
  diesel: "ديزل / سولار",
  kerosene: "كيروسين / جاز",
};

export interface FuelTankRecord {
  id: string;
  label: string;
  fuelType: FuelType;
  openingLiters: number;
  deliveriesLiters: number;
  pumpSalesLiters: number;
  measuredDipstickLiters: number;
  unitPrice: number;
}

export interface FuelShiftRecord {
  id: string;
  date: string;
  pumpLabel: string;
  fuelType: FuelType;
  openingMeter: number;
  closingMeter: number;
  unitPrice: number;
  cashCollected: number;
  creditCoupons: number;
  cardCollected: number;
  litersSold: number;
  expectedAmount: number;
  collectedAmount: number;
  variance: number; // positive = overage, negative = shortage
  priceChangeNote?: string;
}

export interface FuelCouponRecord {
  id: string;
  date: string;
  couponBookNo: string;
  companyName: string;
  plateNumber: string;
  driverName: string;
  fuelType: FuelType;
  liters: number;
  amount: number;
}

export function computePumpShiftReconciliation(input: {
  openingMeter: number;
  closingMeter: number;
  unitPrice: number;
  cash: number;
  creditCoupons: number;
  card: number;
}): {
  valid: boolean;
  litersSold: number;
  expectedAmount: number;
  collectedAmount: number;
  variance: number; // collected - expected (negative = shortage/عجز, positive = overage/فائض)
} {
  if (input.closingMeter < input.openingMeter) {
    return { valid: false, litersSold: 0, expectedAmount: 0, collectedAmount: 0, variance: 0 };
  }
  const litersSold = round2(input.closingMeter - input.openingMeter);
  const expectedAmount = round2(litersSold * Math.max(0, input.unitPrice));
  const collectedAmount = round2(Math.max(0, input.cash) + Math.max(0, input.creditCoupons) + Math.max(0, input.card));
  const variance = round2(collectedAmount - expectedAmount);
  return { valid: true, litersSold, expectedAmount, collectedAmount, variance };
}

export function computeTankDipstickVariance(input: {
  openingLiters: number;
  deliveriesLiters: number;
  pumpSalesLiters: number;
  measuredLiters: number;
}): { bookBalance: number; varianceLiters: number; evaporationPct: number } {
  const bookBalance = round2(Math.max(0, input.openingLiters) + Math.max(0, input.deliveriesLiters) - Math.max(0, input.pumpSalesLiters));
  const varianceLiters = round2(input.measuredLiters - bookBalance); // negative = shortage/evaporation
  const base = Math.max(bookBalance, input.openingLiters + input.deliveriesLiters);
  const evaporationPct = base > 0 && varianceLiters < 0 ? round2((Math.abs(varianceLiters) / base) * 100) : 0;
  return { bookBalance, varianceLiters, evaporationPct };
}

/**
 * Balanced double-entry for a fuel shift settlement.
 * Posts shortage to 5210 (خسائر وتسويات المخزون) or overage to 4202 (أرباح تسوية المخزون).
 */
export function buildFuelShiftEntryInput(input: {
  date: string;
  desc: string;
  cash: number;
  creditCoupons: number;
  card?: number;
  expectedAmount: number;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cashTotal = round2(Math.max(0, input.cash) + Math.max(0, input.card ?? 0));
  const credit = round2(Math.max(0, input.creditCoupons));
  const expected = round2(Math.max(0, input.expectedAmount));
  const collected = round2(cashTotal + credit);
  const variance = round2(collected - expected);

  const lines: EntryInput["lines"] = [];
  if (cashTotal > 0) lines.push({ acc: "1101", dr: cashTotal, cr: 0, memo: "مبيعات نقد/بطاقة وردية محطة الوقود" });
  if (credit > 0) {
    lines.push({ acc: "1121", dr: credit, cr: 0, ...(input.partyId ? { party: input.partyId } : {}), memo: "بونات وآجل شركات" });
  }
  if (variance < 0) {
    lines.push({ acc: "5210", dr: round2(Math.abs(variance)), cr: 0, memo: "عجز تسوية وردية وقود" });
  }
  lines.push({ acc: "4101", dr: 0, cr: expected, memo: input.desc });
  if (variance > 0) {
    lines.push({ acc: "4202", dr: 0, cr: variance, memo: "فائض تسوية وردية وقود" });
  }
  return {
    date: input.date,
    desc: input.desc,
    type: "sales",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines,
  };
}

// =============================================================================
// 4. Gas Stations & Agencies (محطات ووكالات الغاز): Dual custody inventory
//    (full/empty/damaged), customer deposit custody, central tank, truck settlement
// =============================================================================
export type GasCylinderSize = "domestic" | "commercial" | "large";

export const GAS_SIZE_LABELS: Record<GasCylinderSize, string> = {
  domestic: "منزلي (12 كجم)",
  commercial: "تجاري (25 كجم)",
  large: "كبير (45 كجم)",
};

export interface GasStockRecord {
  size: GasCylinderSize;
  full: number;
  empty: number;
  damaged: number;
  unitPrice: number;
  depositValue: number;
}

export interface GasCustodyRecord {
  id: string;
  partyName: string;
  size: GasCylinderSize;
  cylindersHeld: number;
  depositPaid: number;
  date: string;
}

export interface GasTruckDispatchRecord {
  id: string;
  date: string;
  driverName: string;
  size: GasCylinderSize;
  dispatchedFull: number;
  soldCash: number;
  soldCredit: number;
  returnedEmpty: number;
  remainingFull: number;
  unitPrice: number;
}

export function computeGasCustodyBalance(stocks: Pick<GasStockRecord, "full" | "empty" | "damaged">[]): {
  totalFull: number;
  totalEmpty: number;
  totalDamaged: number;
  grandTotal: number;
} {
  const totalFull = stocks.reduce((s, r) => s + Math.max(0, r.full), 0);
  const totalEmpty = stocks.reduce((s, r) => s + Math.max(0, r.empty), 0);
  const totalDamaged = stocks.reduce((s, r) => s + Math.max(0, r.damaged), 0);
  return { totalFull, totalEmpty, totalDamaged, grandTotal: totalFull + totalEmpty + totalDamaged };
}

export function computeGasTruckSettlement(input: {
  dispatchedFull: number;
  soldCash: number;
  soldCredit: number;
  returnedEmpty: number;
  remainingFull: number;
  unitPrice: number;
}): {
  totalSold: number;
  expectedEmpty: number;
  missingCylinders: number;
  missingEmpty: number;
  cashDue: number;
  creditDue: number;
} {
  const dispatched = Math.max(0, Math.floor(input.dispatchedFull));
  const soldCash = Math.max(0, Math.floor(input.soldCash));
  const soldCredit = Math.max(0, Math.floor(input.soldCredit));
  const returnedEmpty = Math.max(0, Math.floor(input.returnedEmpty));
  const remainingFull = Math.max(0, Math.floor(input.remainingFull));
  const totalSold = soldCash + soldCredit;
  const missingCylinders = dispatched - (totalSold + remainingFull);
  const missingEmpty = Math.max(0, totalSold - returnedEmpty);
  const unitPrice = Math.max(0, round2(input.unitPrice));
  return {
    totalSold,
    expectedEmpty: totalSold,
    missingCylinders,
    missingEmpty,
    cashDue: round2(soldCash * unitPrice),
    creditDue: round2(soldCredit * unitPrice),
  };
}

// =============================================================================
// 5. Solar Energy & Batteries (محلات الطاقة الشمسية والبطاريات): Serial/warranty,
//    bundle quotes, used battery scrap trade-in deduction, technician schedule
// =============================================================================
export type SolarDeviceCategory = "panel" | "battery" | "inverter" | "controller";

export const SOLAR_CATEGORY_LABELS: Record<SolarDeviceCategory, string> = {
  panel: "لوح شمسي",
  battery: "بطارية",
  inverter: "إنفرتر / محول",
  controller: "منظم شحن",
};

export interface SolarSerialWarrantyRecord {
  id: string;
  serialNo: string;
  category: SolarDeviceCategory;
  model: string;
  customerName: string;
  soldDate: string; // YYYY-MM-DD
  warrantyMonths: number;
}

export interface SolarWarrantyResult extends SolarSerialWarrantyRecord {
  expiryDate: string;
  daysRemaining: number;
  status: "active" | "expiring_soon" | "expired";
}

function addMonthsISO(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(Date.UTC(y, m - 1 + months, d));
  return dt.toISOString().slice(0, 10);
}

export function lookupWarrantyBySerial(
  devices: SolarSerialWarrantyRecord[],
  query: string,
  todayIso: string,
): SolarWarrantyResult[] {
  const q = query.trim().toLowerCase();
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  return devices
    .filter((d) => !q || d.serialNo.toLowerCase().includes(q) || d.customerName.toLowerCase().includes(q) || d.model.toLowerCase().includes(q))
    .map((d) => {
      const expiryDate = addMonthsISO(d.soldDate, d.warrantyMonths);
      const expMs = Date.parse(`${expiryDate}T00:00:00Z`);
      const daysRemaining = Number.isFinite(todayMs) && Number.isFinite(expMs)
        ? Math.floor((expMs - todayMs) / 86_400_000)
        : 0;
      const status: SolarWarrantyResult["status"] =
        daysRemaining < 0 ? "expired" : daysRemaining <= 30 ? "expiring_soon" : "active";
      return { ...d, expiryDate, daysRemaining, status };
    });
}

export interface SolarBundleLine {
  name: string;
  qty: number;
  unitPrice: number;
}

export interface SolarTechVisitRecord {
  id: string;
  date: string;
  customerName: string;
  technicianName: string;
  systemKw: string;
  taskType: "install" | "maintenance" | "warranty";
  status: "scheduled" | "done";
}

export function computeSolarBundleTotal(
  items: SolarBundleLine[],
  installFee: number,
  scrapTradeInValue: number,
): { equipmentTotal: number; installFee: number; grossTotal: number; scrapTradeInValue: number; netAfterScrap: number } {
  const equipmentTotal = round2(items.reduce((s, it) => s + Math.max(0, it.qty) * Math.max(0, it.unitPrice), 0));
  const fee = round2(Math.max(0, installFee));
  const grossTotal = round2(equipmentTotal + fee);
  const scrap = round2(Math.max(0, scrapTradeInValue));
  const netAfterScrap = round2(Math.max(0, grossTotal - scrap));
  return { equipmentTotal, installFee: fee, grossTotal, scrapTradeInValue: scrap, netAfterScrap };
}

// =============================================================================
// Per-Company Local Storage State
// =============================================================================
export interface StationsOpsState {
  // Water
  pumpSessions: PumpSessionRecord[];
  waterPartners: WaterPartnerRecord[];
  waterWorkers: WaterWorkerRecord[];
  waterExpenses: WaterExpenseRecord[];
  // Power
  powerSubscribers: PowerSubscriberRecord[];
  powerGeneratedKwh: number;
  powerFuelOilCost: number;
  // Fuel
  fuelTanks: FuelTankRecord[];
  fuelShifts: FuelShiftRecord[];
  fuelCoupons: FuelCouponRecord[];
  // Gas
  gasStock: GasStockRecord[];
  gasCustody: GasCustodyRecord[];
  gasTrucks: GasTruckDispatchRecord[];
  centralTankKgBook: number;
  centralTankKgMeasured: number;
  // Solar
  solarDevices: SolarSerialWarrantyRecord[];
  solarScrapCount: number;
  solarTechVisits: SolarTechVisitRecord[];
}

export const DEFAULT_STATIONS_STATE: StationsOpsState = {
  pumpSessions: [],
  waterPartners: [],
  waterWorkers: [],
  waterExpenses: [],
  powerSubscribers: [],
  powerGeneratedKwh: 0,
  powerFuelOilCost: 0,
  fuelTanks: [],
  fuelShifts: [],
  fuelCoupons: [],
  gasStock: [
    { size: "domestic", full: 0, empty: 0, damaged: 0, unitPrice: 0, depositValue: 0 },
    { size: "commercial", full: 0, empty: 0, damaged: 0, unitPrice: 0, depositValue: 0 },
    { size: "large", full: 0, empty: 0, damaged: 0, unitPrice: 0, depositValue: 0 },
  ],
  gasCustody: [],
  gasTrucks: [],
  centralTankKgBook: 0,
  centralTankKgMeasured: 0,
  solarDevices: [],
  solarScrapCount: 0,
  solarTechVisits: [],
};

function stationsKey(companyId: string): string {
  return `mizan-stations-ops:${companyId || "primary"}`;
}

export function loadStationsState(companyId: string): StationsOpsState {
  if (typeof window === "undefined") return DEFAULT_STATIONS_STATE;
  try {
    const raw = window.localStorage.getItem(stationsKey(companyId));
    if (!raw) return DEFAULT_STATIONS_STATE;
    const p = JSON.parse(raw) as Partial<StationsOpsState>;
    return {
      pumpSessions: Array.isArray(p.pumpSessions) ? p.pumpSessions : [],
      waterPartners: Array.isArray(p.waterPartners) && p.waterPartners.length > 0 ? p.waterPartners : DEFAULT_STATIONS_STATE.waterPartners,
      waterWorkers: Array.isArray(p.waterWorkers) ? p.waterWorkers : DEFAULT_STATIONS_STATE.waterWorkers,
      waterExpenses: Array.isArray(p.waterExpenses) ? p.waterExpenses : [],
      powerSubscribers: Array.isArray(p.powerSubscribers) && p.powerSubscribers.length > 0 ? p.powerSubscribers : DEFAULT_STATIONS_STATE.powerSubscribers,
      powerGeneratedKwh: typeof p.powerGeneratedKwh === "number" ? p.powerGeneratedKwh : DEFAULT_STATIONS_STATE.powerGeneratedKwh,
      powerFuelOilCost: typeof p.powerFuelOilCost === "number" ? p.powerFuelOilCost : DEFAULT_STATIONS_STATE.powerFuelOilCost,
      fuelTanks: Array.isArray(p.fuelTanks) && p.fuelTanks.length > 0 ? p.fuelTanks : DEFAULT_STATIONS_STATE.fuelTanks,
      fuelShifts: Array.isArray(p.fuelShifts) ? p.fuelShifts : [],
      fuelCoupons: Array.isArray(p.fuelCoupons) ? p.fuelCoupons : [],
      gasStock: Array.isArray(p.gasStock) && p.gasStock.length > 0 ? p.gasStock : DEFAULT_STATIONS_STATE.gasStock,
      gasCustody: Array.isArray(p.gasCustody) ? p.gasCustody : [],
      gasTrucks: Array.isArray(p.gasTrucks) ? p.gasTrucks : [],
      centralTankKgBook: typeof p.centralTankKgBook === "number" ? p.centralTankKgBook : DEFAULT_STATIONS_STATE.centralTankKgBook,
      centralTankKgMeasured: typeof p.centralTankKgMeasured === "number" ? p.centralTankKgMeasured : DEFAULT_STATIONS_STATE.centralTankKgMeasured,
      solarDevices: Array.isArray(p.solarDevices) ? p.solarDevices : DEFAULT_STATIONS_STATE.solarDevices,
      solarScrapCount: typeof p.solarScrapCount === "number" ? p.solarScrapCount : DEFAULT_STATIONS_STATE.solarScrapCount,
      solarTechVisits: Array.isArray(p.solarTechVisits) ? p.solarTechVisits : DEFAULT_STATIONS_STATE.solarTechVisits,
    };
  } catch {
    return DEFAULT_STATIONS_STATE;
  }
}

export function saveStationsState(companyId: string, state: StationsOpsState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(stationsKey(companyId), JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("[mizan] Failed to persist stations-ops state:", err);
    return false;
  }
}
