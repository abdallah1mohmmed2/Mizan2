import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";

// =============================================================================
// 1. Auto Parts & Motorcycles (محلات قطع غيار السيارات والدراجات):
//    OEM / Aftermarket part numbers, origin, vehicle fitment search,
//    cross-reference alternatives, bin location, returns & warranty
// =============================================================================
export type PartOrigin = "oem_agency" | "japanese" | "korean" | "aftermarket";

export const PART_ORIGIN_LABELS: Record<PartOrigin, string> = {
  oem_agency: "أصلي وكالة",
  japanese: "ياباني",
  korean: "كوري",
  aftermarket: "صيني / تجاري",
};

export interface AutoPartRecord {
  id: string;
  name: string;
  oemNumber: string;
  altNumber: string;
  origin: PartOrigin;
  fitmentMake: string; // تويوتا
  fitmentModel: string; // هايلكس / لاندكروزر
  yearFrom: number;
  yearTo: number;
  engine: string;
  binLocation: string; // ممر 2 - رف B - درج 4
  qty: number;
  unitPrice: number;
  warrantyMonths: number;
  altGroupKey?: string; // shared key linking OEM & alternatives
}

export interface PartReturnRecord {
  id: string;
  date: string;
  mechanicOrCustomer: string;
  oemNumber: string;
  partName: string;
  condition: "intact" | "opened" | "defective";
  qty: number;
  refundAmount: number;
}

export function searchAutoPartsWithAlternatives(
  parts: AutoPartRecord[],
  query: string,
  yearFilter?: number,
): { matches: AutoPartRecord[]; alternatives: AutoPartRecord[] } {
  const q = query.trim().toLowerCase();
  const matches = parts.filter((p) => {
    const yearOk = !yearFilter || (yearFilter >= p.yearFrom && yearFilter <= p.yearTo);
    if (!yearOk) return false;
    if (!q) return true;
    return (
      p.oemNumber.toLowerCase().includes(q) ||
      p.altNumber.toLowerCase().includes(q) ||
      p.name.toLowerCase().includes(q) ||
      p.fitmentMake.toLowerCase().includes(q) ||
      p.fitmentModel.toLowerCase().includes(q) ||
      p.engine.toLowerCase().includes(q)
    );
  });
  const groupKeys = new Set(matches.filter((m) => m.altGroupKey).map((m) => m.altGroupKey!));
  const matchIds = new Set(matches.map((m) => m.id));
  const alternatives = parts.filter(
    (p) => !matchIds.has(p.id) && p.altGroupKey && groupKeys.has(p.altGroupKey),
  );
  return { matches, alternatives };
}

// =============================================================================
// 2. Auto Repair Workshops & Tire Shops (ورش صيانة السيارات والكهرباء والبناشر):
//    Job Cards (plate, VIN, odometer, stage), split parts + labor billing,
//    technician commission %, and maintenance/oil service history
// =============================================================================
export type JobCardStage = "inspecting" | "waiting_parts" | "repairing" | "ready";

export const JOB_STAGE_LABELS: Record<JobCardStage, string> = {
  inspecting: "قيد الفحص",
  waiting_parts: "بانتظار قطع غيار",
  repairing: "قيد الإصلاح",
  ready: "جاهز للتسليم",
};

export interface AutoJobCardRecord {
  id: string;
  date: string;
  plateNo: string;
  vehicleLabel: string;
  vin: string;
  odometerKm: number;
  customerName: string;
  complaint: string;
  technicianName: string;
  partsAmount: number;
  laborAmount: number;
  techCommissionPct: number;
  stage: JobCardStage;
  nextServiceKm?: number;
  serviceItems?: string; // زيت، فلاتر، بواجي، فرامل
}

export function computeJobCardBilling(input: {
  partsAmount: number;
  laborAmount: number;
  techCommissionPct: number;
}): { partsAmount: number; laborAmount: number; totalAmount: number; techCommission: number } {
  const parts = Math.max(0, round2(input.partsAmount));
  const labor = Math.max(0, round2(input.laborAmount));
  const pct = Math.min(100, Math.max(0, input.techCommissionPct));
  return {
    partsAmount: parts,
    laborAmount: labor,
    totalAmount: round2(parts + labor),
    techCommission: round2((labor * pct) / 100),
  };
}

export function buildJobCardEntryInput(input: {
  date: string;
  desc: string;
  totalAmount: number;
  paymentMode: "cash" | "credit";
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.totalAmount));
  return {
    date: input.date,
    desc: input.desc,
    type: "sales",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: input.paymentMode === "cash" ? "1101" : "1121", dr: amt, cr: 0, memo: input.desc },
      { acc: "4101", dr: 0, cr: amt, memo: "إيراد صيانة وقطع غيار" },
    ],
  };
}

// =============================================================================
// 3. Car Showrooms & Rentals (معارض بيع وتأجير السيارات):
//    Vehicle asset cards (VIN + landed cost), consignment/brokerage sale,
//    installment schedules, and rental contracts with excess km & deposit
// =============================================================================
export interface VehicleAssetRecord {
  id: string;
  vin: string;
  engineNo: string;
  plateNo: string;
  makeModel: string;
  year: number;
  color: string;
  customsStatus: "cleared" | "pending" | "local";
  ownership: "owned" | "consignment";
  ownerName?: string;
  purchaseCost: number;
  shippingCost: number;
  customsCost: number;
  detailingCost: number;
  askingPrice: number;
  status: "available" | "rented" | "sold";
}

export interface RentalContractRecord {
  id: string;
  dateOut: string;
  dueDate: string;
  vehicleLabel: string;
  plateNo: string;
  renterName: string;
  period: "daily" | "weekly" | "monthly";
  ratePerPeriod: number;
  periodsCount: number;
  odometerOut: number;
  odometerIn: number;
  allowedKm: number;
  excessKmRate: number;
  fuelLevel: string;
  depositAmount: number;
  returned: boolean;
}

export function computeVehicleLandedCost(v: Pick<VehicleAssetRecord, "purchaseCost" | "shippingCost" | "customsCost" | "detailingCost">): number {
  return round2(
    Math.max(0, v.purchaseCost) +
    Math.max(0, v.shippingCost) +
    Math.max(0, v.customsCost) +
    Math.max(0, v.detailingCost),
  );
}

export function computeConsignmentSale(salePrice: number, commissionPct: number): {
  salePrice: number;
  brokerageFee: number;
  ownerPayout: number;
} {
  const price = Math.max(0, round2(salePrice));
  const fee = round2((price * Math.min(100, Math.max(0, commissionPct))) / 100);
  return { salePrice: price, brokerageFee: fee, ownerPayout: round2(price - fee) };
}

export function computeInstallmentPlan(input: {
  totalPrice: number;
  downPayment: number;
  months: number;
}): { financedAmount: number; monthlyInstallment: number; lastInstallment: number } {
  const total = Math.max(0, round2(input.totalPrice));
  const down = Math.min(total, Math.max(0, round2(input.downPayment)));
  const n = Math.max(1, Math.floor(input.months));
  const financedAmount = round2(total - down);
  const monthlyInstallment = round2(financedAmount / n);
  const lastInstallment = round2(financedAmount - monthlyInstallment * (n - 1));
  return { financedAmount, monthlyInstallment, lastInstallment };
}

export function computeRentalSettlement(c: Pick<RentalContractRecord, "ratePerPeriod" | "periodsCount" | "odometerOut" | "odometerIn" | "allowedKm" | "excessKmRate" | "depositAmount">): {
  baseRental: number;
  drivenKm: number;
  excessKm: number;
  excessCharge: number;
  totalCharge: number;
  refundFromDeposit: number;
} {
  const baseRental = round2(Math.max(0, c.ratePerPeriod) * Math.max(1, c.periodsCount));
  const drivenKm = Math.max(0, round2(c.odometerIn - c.odometerOut));
  const excessKm = Math.max(0, round2(drivenKm - Math.max(0, c.allowedKm)));
  const excessCharge = round2(excessKm * Math.max(0, c.excessKmRate));
  const totalCharge = round2(baseRental + excessCharge);
  const refundFromDeposit = round2(Math.max(0, c.depositAmount - excessCharge));
  return { baseRental, drivenKm, excessKm, excessCharge, totalCharge, refundFromDeposit };
}

// =============================================================================
// 4. Transport, Shipping & Buses (مكاتب النقل والشحن والباصات):
//    Parcel waybills (prepaid/COD + branch clearing), bus trips & seat manifest,
//    and trip settlement (tickets + cargo - expenses - driver/assistant pay)
// =============================================================================
export type WaybillStatus = "in_office" | "in_transit" | "arrived_branch" | "delivered";

export const WAYBILL_STATUS_LABELS: Record<WaybillStatus, string> = {
  in_office: "في المكتب",
  in_transit: "في الطريق",
  arrived_branch: "وصل الفرع",
  delivered: "تم التسليم",
};

export interface WaybillRecord {
  id: string;
  waybillNo: string;
  date: string;
  senderName: string;
  receiverName: string;
  fromBranch: string;
  toBranch: string;
  parcelDesc: string;
  weightKg: number;
  amount: number;
  payMode: "prepaid" | "cod";
  status: WaybillStatus;
}

export interface TransportTripRecord {
  id: string;
  date: string;
  route: string;
  busOrTruck: string;
  driverName: string;
  seatsTotal: number;
  seatsBooked: number;
  ticketRevenue: number;
  cargoRevenue: number;
  dieselCost: number;
  tollsAndTips: number;
  roadMaintenance: number;
  driverAssistantPay: number;
}

export function computeTripSettlement(t: Pick<TransportTripRecord, "ticketRevenue" | "cargoRevenue" | "dieselCost" | "tollsAndTips" | "roadMaintenance" | "driverAssistantPay">): {
  totalRevenue: number;
  totalExpenses: number;
  netProfit: number;
} {
  const totalRevenue = round2(Math.max(0, t.ticketRevenue) + Math.max(0, t.cargoRevenue));
  const totalExpenses = round2(
    Math.max(0, t.dieselCost) +
    Math.max(0, t.tollsAndTips) +
    Math.max(0, t.roadMaintenance) +
    Math.max(0, t.driverAssistantPay),
  );
  return { totalRevenue, totalExpenses, netProfit: round2(totalRevenue - totalExpenses) };
}

export function computeBranchClearingSummary(waybills: WaybillRecord[]): {
  fromBranch: string;
  toBranch: string;
  prepaidTotal: number;
  codTotal: number;
  netDueToDestination: number;
}[] {
  const map = new Map<string, { fromBranch: string; toBranch: string; prepaidTotal: number; codTotal: number }>();
  for (const w of waybills) {
    const key = `${w.fromBranch}__${w.toBranch}`;
    const cur = map.get(key) ?? { fromBranch: w.fromBranch, toBranch: w.toBranch, prepaidTotal: 0, codTotal: 0 };
    if (w.payMode === "prepaid") cur.prepaidTotal = round2(cur.prepaidTotal + w.amount);
    else cur.codTotal = round2(cur.codTotal + w.amount);
    map.set(key, cur);
  }
  return Array.from(map.values()).map((r) => ({
    ...r,
    netDueToDestination: round2(r.prepaidTotal - r.codTotal),
  }));
}

export function buildTripSettlementEntryInput(input: {
  date: string;
  desc: string;
  totalRevenue: number;
  totalExpenses: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const rev = round2(Math.max(0, input.totalRevenue));
  const exp = round2(Math.max(0, input.totalExpenses));
  const netCash = round2(rev - exp);
  const lines: EntryInput["lines"] = [];
  if (netCash >= 0) {
    lines.push({ acc: "1101", dr: netCash, cr: 0, memo: "صافي نقدية تصفية الرحلة" });
  } else {
    lines.push({ acc: "1101", dr: 0, cr: round2(Math.abs(netCash)), memo: "عجز نقدية تغطية مصاريف الرحلة" });
  }
  if (exp > 0) lines.push({ acc: "5204", dr: exp, cr: 0, memo: "مصاريف وديزل وأجور الرحلة" });
  if (rev > 0) lines.push({ acc: "4101", dr: 0, cr: rev, memo: input.desc });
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
// Per-Company Local Storage State
// =============================================================================
export interface AutoOpsState {
  parts: AutoPartRecord[];
  partReturns: PartReturnRecord[];
  jobCards: AutoJobCardRecord[];
  vehicles: VehicleAssetRecord[];
  rentals: RentalContractRecord[];
  waybills: WaybillRecord[];
  trips: TransportTripRecord[];
}

export const DEFAULT_AUTO_STATE: AutoOpsState = {
  parts: [
    {
      id: "AP1", name: "فحمات فرامل أمامية", oemNumber: "04465-0K240", altNumber: "D2315-K",
      origin: "oem_agency", fitmentMake: "تويوتا", fitmentModel: "هايلكس", yearFrom: 2016, yearTo: 2023,
      engine: "2.7 / 2.8", binLocation: "ممر 2 - رف B - درج 4", qty: 0, unitPrice: 48000, warrantyMonths: 6, altGroupKey: "BRK-HLX",
    },
    {
      id: "AP2", name: "فحمات فرامل أمامية (بديل ياباني)", oemNumber: "04465-0K240-JP", altNumber: "AN-742WK",
      origin: "japanese", fitmentMake: "تويوتا", fitmentModel: "هايلكس", yearFrom: 2016, yearTo: 2023,
      engine: "2.7 / 2.8", binLocation: "ممر 2 - رف B - درج 5", qty: 14, unitPrice: 26500, warrantyMonths: 3, altGroupKey: "BRK-HLX",
    },
    {
      id: "AP3", name: "فحمات فرامل أمامية (تجاري)", oemNumber: "04465-0K240-CN", altNumber: "TX-889",
      origin: "aftermarket", fitmentMake: "تويوتا", fitmentModel: "هايلكس", yearFrom: 2016, yearTo: 2023,
      engine: "2.7 / 2.8", binLocation: "ممر 2 - رف C - درج 1", qty: 28, unitPrice: 13500, warrantyMonths: 0, altGroupKey: "BRK-HLX",
    },
  ],
  partReturns: [],
  jobCards: [
    {
      id: "JC1", date: "2026-12-26", plateNo: "1-54820", vehicleLabel: "تويوتا برادو 2019", vin: "JTEBR3FJ0K5011223",
      odometerKm: 118400, customerName: "خالد العليمي", complaint: "صوت في الفرامل وتغيير زيت المحرك",
      technicianName: "وليد الميكانيكي", partsAmount: 62000, laborAmount: 25000, techCommissionPct: 35,
      stage: "repairing", nextServiceKm: 123400, serviceItems: "زيت 5W30 + فلتر زيت + فحمات",
    },
  ],
  vehicles: [
    {
      id: "VA1", vin: "5TFAW5F17PX091122", engineNo: "1GR-88412", plateNo: "مؤقت 2201",
      makeModel: "تويوتا لاندكروزر 2023", year: 2023, color: "أبيض لؤلؤي", customsStatus: "cleared",
      ownership: "owned", purchaseCost: 48000, shippingCost: 2200, customsCost: 5800, detailingCost: 450,
      askingPrice: 61500, status: "available",
    },
    {
      id: "VA2", vin: "KMHD84LF9JU554411", engineNo: "G4FG-11290", plateNo: "2-30114",
      makeModel: "هيونداي إلنترا 2020", year: 2020, color: "فضي", customsStatus: "local",
      ownership: "consignment", ownerName: "عبدالله الشرعبي", purchaseCost: 0, shippingCost: 0, customsCost: 0, detailingCost: 0,
      askingPrice: 12500, status: "available",
    },
  ],
  rentals: [
    {
      id: "RC1", dateOut: "2026-12-24", dueDate: "2026-12-28", vehicleLabel: "كيا سورينتو 2022", plateNo: "2-77810",
      renterName: "م. حسام الحيمي", period: "daily", ratePerPeriod: 28000, periodsCount: 4,
      odometerOut: 42100, odometerIn: 42820, allowedKm: 600, excessKmRate: 150,
      fuelLevel: "3/4", depositAmount: 100000, returned: false,
    },
  ],
  waybills: [
    {
      id: "WB1", waybillNo: "WB-9041", date: "2026-12-26", senderName: "مؤسسة الفجر", receiverName: "محل النخيل",
      fromBranch: "صنعاء", toBranch: "عدن", parcelDesc: "كرتون قطع كهربائية", weightKg: 18,
      amount: 9500, payMode: "prepaid", status: "in_transit",
    },
    {
      id: "WB2", waybillNo: "WB-9042", date: "2026-12-26", senderName: "أحمد سيف", receiverName: "عمر باشرحيل",
      fromBranch: "صنعاء", toBranch: "المكلا", parcelDesc: "طرد أجهزة طبية", weightKg: 6,
      amount: 14000, payMode: "cod", status: "in_office",
    },
  ],
  trips: [
    {
      id: "TP1", date: "2026-12-26", route: "صنعاء ← عدن", busOrTruck: "باص VIP 408", driverName: "صالح المعمري",
      seatsTotal: 45, seatsBooked: 38, ticketRevenue: 950000, cargoRevenue: 140000,
      dieselCost: 260000, tollsAndTips: 45000, roadMaintenance: 20000, driverAssistantPay: 110000,
    },
  ],
};

function autoKey(companyId: string): string {
  return `mizan-auto-ops:${companyId || "primary"}`;
}

export function loadAutoState(companyId: string): AutoOpsState {
  if (typeof window === "undefined") return DEFAULT_AUTO_STATE;
  try {
    const raw = window.localStorage.getItem(autoKey(companyId));
    if (!raw) return DEFAULT_AUTO_STATE;
    const p = JSON.parse(raw) as Partial<AutoOpsState>;
    return {
      parts: Array.isArray(p.parts) && p.parts.length > 0 ? p.parts : DEFAULT_AUTO_STATE.parts,
      partReturns: Array.isArray(p.partReturns) ? p.partReturns : [],
      jobCards: Array.isArray(p.jobCards) ? p.jobCards : DEFAULT_AUTO_STATE.jobCards,
      vehicles: Array.isArray(p.vehicles) && p.vehicles.length > 0 ? p.vehicles : DEFAULT_AUTO_STATE.vehicles,
      rentals: Array.isArray(p.rentals) ? p.rentals : DEFAULT_AUTO_STATE.rentals,
      waybills: Array.isArray(p.waybills) ? p.waybills : DEFAULT_AUTO_STATE.waybills,
      trips: Array.isArray(p.trips) ? p.trips : DEFAULT_AUTO_STATE.trips,
    };
  } catch {
    return DEFAULT_AUTO_STATE;
  }
}

export function saveAutoState(companyId: string, state: AutoOpsState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(autoKey(companyId), JSON.stringify(state));
  } catch {
    // Ignore storage quota.
  }
}
