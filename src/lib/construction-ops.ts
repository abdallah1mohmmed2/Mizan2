import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";

// =============================================================================
// 1. Building Materials Yards (مطاريح ومواد البناء):
//    Trips, trucks/loaders, fuel/oil/maintenance per vehicle, driver pay,
//    multi-currency pricing, and partial delivery (prepaid balance) tracking
// =============================================================================
export type MaterialUnit = "قلاب" | "رد" | "متر مكعب" | "كيس" | "طن" | "ألف بلكة" | "سيخ";
export type DriverPayMode = "per_trip" | "percent" | "fixed_monthly";

export const DRIVER_PAY_LABELS: Record<DriverPayMode, string> = {
  per_trip: "بالرد / النقلة",
  percent: "نسبة من النقلة %",
  fixed_monthly: "راتب شهري ثابت",
};

export interface TruckTripRecord {
  id: string;
  date: string;
  plateNo: string;
  driverName: string;
  material: string;
  unit: MaterialUnit;
  qty: number;
  zoneOrDistance: string;
  tripRevenue: number;
  currency: CurCode;
  driverPayMode: DriverPayMode;
  driverRate: number; // per-trip amount, % (0-100), or monthly fixed
  driverWage: number;
}

export interface VehicleExpenseRecord {
  id: string;
  date: string;
  plateNo: string;
  category: "diesel" | "oil" | "tires" | "maintenance";
  desc: string;
  amount: number;
}

export const VEHICLE_EXPENSE_LABELS: Record<VehicleExpenseRecord["category"], string> = {
  diesel: "ديزل / وقود",
  oil: "زيوت وفلاتر",
  tires: "إطارات",
  maintenance: "صيانة وإصلاح",
};

export interface PrepaidDeliveryOrder {
  id: string;
  date: string;
  customerName: string;
  material: string;
  unit: MaterialUnit;
  totalQtyPaid: number;
  deliveredQty: number;
  currency: CurCode;
  totalAmountPaid: number;
  deliveries: { id: string; date: string; qty: number; plateNo: string; note?: string }[];
}

export function computeDriverWage(input: {
  mode: DriverPayMode;
  rate: number;
  tripRevenue: number;
  tripsCount?: number;
}): number {
  const r = Math.max(0, input.rate);
  if (input.mode === "fixed_monthly") return round2(r);
  if (input.mode === "per_trip") return round2(r * Math.max(1, input.tripsCount ?? 1));
  return round2((Math.max(0, input.tripRevenue) * Math.min(100, r)) / 100);
}

export function computeVehicleProfitSummary(
  plateNo: string,
  trips: TruckTripRecord[],
  expenses: VehicleExpenseRecord[],
): { tripsCount: number; revenue: number; driverWages: number; vehicleExpenses: number; netProfit: number } {
  const matchTrips = trips.filter((t) => t.plateNo === plateNo);
  const matchExp = expenses.filter((e) => e.plateNo === plateNo);
  const revenue = round2(matchTrips.reduce((s, t) => s + t.tripRevenue, 0));
  const driverWages = round2(matchTrips.reduce((s, t) => s + t.driverWage, 0));
  const vehicleExpenses = round2(matchExp.reduce((s, e) => s + e.amount, 0));
  return {
    tripsCount: matchTrips.length,
    revenue,
    driverWages,
    vehicleExpenses,
    netProfit: round2(revenue - driverWages - vehicleExpenses),
  };
}

export function computePartialDeliveryBalance(order: Pick<PrepaidDeliveryOrder, "totalQtyPaid" | "deliveredQty">): {
  remainingQty: number;
  completionPct: number;
  completed: boolean;
} {
  const total = Math.max(0, round2(order.totalQtyPaid));
  const delivered = Math.max(0, round2(order.deliveredQty));
  const remainingQty = round2(Math.max(0, total - delivered));
  const completionPct = total > 0 ? round2(Math.min(100, (delivered / total) * 100)) : 0;
  return { remainingQty, completionPct, completed: remainingQty <= 0.001 };
}

export function buildTripRevenueEntryInput(input: {
  date: string;
  desc: string;
  amount: number;
  paymentMode: "cash" | "credit";
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: input.desc,
    type: "sales",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      {
        acc: input.paymentMode === "cash" ? "1101" : "1121",
        dr: amt,
        cr: 0,
        ...(input.paymentMode === "credit" && input.partyId ? { party: input.partyId } : {}),
        memo: input.desc,
      },
      { acc: "4101", dr: 0, cr: amt, memo: "إيراد نقل ومواد بناء" },
    ],
  };
}

/** Balanced truck/loader operating expense entry (Dr 5204 Transport & Fuel / Cr 1101 Cash). */
export function buildVehicleExpenseEntryInput(input: {
  date: string;
  plateNo: string;
  category: VehicleExpenseRecord["category"];
  desc?: string;
  amount: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  const label = VEHICLE_EXPENSE_LABELS[input.category];
  const fullDesc = `مصروف قلاب ${input.plateNo} (${label})${input.desc?.trim() ? ` — ${input.desc.trim()}` : ""}`;
  return {
    date: input.date,
    desc: fullDesc,
    type: "manual",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "5204", dr: amt, cr: 0, memo: fullDesc },
      { acc: "1101", dr: 0, cr: amt, memo: `صرف نقدي — ${fullDesc}` },
    ],
  };
}

// =============================================================================
// 2. Plumbing, Electrical & Paint (السباكة والكهرباء والدهانات):
//    Project invoice linked to technician, one-click surplus return,
//    technician commission/points, and computer paint tinting recipes
// =============================================================================
export interface TechProjectInvoiceRecord {
  id: string;
  date: string;
  projectOwner: string;
  technicianName: string;
  itemsSummary: string;
  grossAmount: number;
  returnedAmount: number;
  commissionPct: number;
}

export interface PaintTintRecipeRecord {
  id: string;
  date: string;
  customerName: string;
  colorCode: string; // e.g. RAL-9010 / NCS-S1005
  colorName: string;
  baseItem: string;
  baseQty: number;
  basePrice: number;
  tinters: string; // e.g. أصفر 12ml + أسود 3ml
  tinterCost: number;
  totalPrice: number;
}

export function computeTechInvoiceSummary(inv: Pick<TechProjectInvoiceRecord, "grossAmount" | "returnedAmount" | "commissionPct">): {
  netAmount: number;
  commissionAmount: number;
  loyaltyPoints: number;
} {
  const gross = Math.max(0, round2(inv.grossAmount));
  const ret = Math.min(gross, Math.max(0, round2(inv.returnedAmount)));
  const netAmount = round2(gross - ret);
  const commissionAmount = round2((netAmount * Math.min(100, Math.max(0, inv.commissionPct))) / 100);
  const loyaltyPoints = Math.floor(netAmount / 1000);
  return { netAmount, commissionAmount, loyaltyPoints };
}

export function computePaintTintTotal(input: {
  baseQty: number;
  baseUnitPrice: number;
  tinterCost: number;
}): { baseTotal: number; tinterTotal: number; totalPrice: number } {
  const qty = Math.max(0, input.baseQty);
  const baseTotal = round2(qty * Math.max(0, input.baseUnitPrice));
  const tinterTotal = round2(Math.max(0, input.tinterCost));
  return { baseTotal, tinterTotal, totalPrice: round2(baseTotal + tinterTotal) };
}

/** Balanced sales return journal entry (Dr 4102 Sales Return / Cr Cash or AR). */
export function buildSurplusReturnEntryInput(input: {
  date: string;
  desc: string;
  amount: number;
  refundMode: "cash" | "credit";
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: input.desc,
    type: "return",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "4102", dr: amt, cr: 0, memo: input.desc },
      {
        acc: input.refundMode === "cash" ? "1101" : "1121",
        dr: 0,
        cr: amt,
        ...(input.refundMode === "credit" && input.partyId ? { party: input.partyId } : {}),
        memo: "مرتجع زائد من عمل المشروع",
      },
    ],
  };
}

// =============================================================================
// 3. Aluminum, Welding & Carpentry Workshops (ورش الألمنيوم والحدادة والنجارة):
//    Smart dimension calculator (m² or linear m), work order stages, deposit & net profit
// =============================================================================
export type WorkshopStage = "measure" | "cutting" | "assembly" | "finishing" | "ready" | "delivered";
export type DimensionCalcMode = "area_m2" | "linear_m";
export type WorkshopCraftType = "aluminum" | "welding" | "carpentry";

export const WORKSHOP_STAGE_LABELS: Record<WorkshopStage, string> = {
  measure: "أخذ المقاسات",
  cutting: "قص وتفصيل",
  assembly: "تجميع ولحام",
  finishing: "زجاج / دهان / تشطيب",
  ready: "جاهز للتركيب",
  delivered: "تم التسليم",
};

export interface WorkshopJobRecord {
  id: string;
  date: string;
  expectedDelivery: string;
  customerName: string;
  craftType?: WorkshopCraftType;
  profileSpec: string; // قطاع ألمنيوم دبل / حديد مشغول / خشب زان
  glassThickness?: string;
  calcMode: DimensionCalcMode;
  lengthM: number;
  widthM: number;
  qty: number;
  unitPrice: number;
  measuredUnits: number;
  totalPrice: number;
  depositPaid: number;
  materialCost: number;
  laborInstallCost: number;
  stage: WorkshopStage;
  sketchNote?: string;
}

export function computeWorkshopDimensionJob(input: {
  calcMode: DimensionCalcMode;
  lengthM: number;
  widthM: number;
  qty: number;
  unitPrice: number;
  depositPaid: number;
  materialCost: number;
  laborInstallCost: number;
}): {
  measuredUnits: number;
  totalPrice: number;
  remainingBalance: number;
  totalCost: number;
  netProfit: number;
} {
  const len = Math.max(0, input.lengthM);
  const wid = Math.max(0, input.widthM);
  const qty = Math.max(1, Math.floor(input.qty));
  const measuredUnits = input.calcMode === "area_m2" ? round2(len * wid * qty) : round2(len * qty);
  const totalPrice = round2(measuredUnits * Math.max(0, input.unitPrice));
  const remainingBalance = round2(Math.max(0, totalPrice - Math.max(0, input.depositPaid)));
  const totalCost = round2(Math.max(0, input.materialCost) + Math.max(0, input.laborInstallCost));
  const netProfit = round2(totalPrice - totalCost);
  return { measuredUnits, totalPrice, remainingBalance, totalCost, netProfit };
}

// =============================================================================
// 4. Marble, Ceramic & Glass (محلات الرخام والسيراميك والزجاج):
//    m² ↔ Carton ceiling calculator, Batch/Shade/Tone mismatch guard,
//    breakage/waste voucher, cutting/beveling/polishing fees
// =============================================================================
export interface CeramicLotRecord {
  id: string;
  skuName: string;
  shadeCode: string; // رقم الطبعة/التون
  caliber?: string; // العيار (مثال: 600×600mm-A)
  m2PerCarton: number;
  availableCartons: number;
  pricePerM2: number;
}

export interface BreakageVoucherRecord {
  id: string;
  date: string;
  skuName: string;
  shadeCode: string;
  brokenQty: number;
  reason: string;
  estimatedLoss: number;
}

export function computeCeramicCartonOrder(input: {
  requiredAreaM2: number;
  m2PerCarton: number;
  wastePct?: number;
  pricePerM2: number;
  cuttingLinearM?: number;
  cuttingRatePerM?: number;
}): {
  areaWithWasteM2: number;
  cartonsRequired: number;
  actualAreaBilledM2: number;
  materialAmount: number;
  cuttingAmount: number;
  totalAmount: number;
} {
  const req = Math.max(0, input.requiredAreaM2);
  const perCarton = Math.max(0.01, input.m2PerCarton);
  const waste = Math.min(50, Math.max(0, input.wastePct ?? 0));
  const areaWithWasteM2 = round2(req * (1 + waste / 100));
  const cartonsRequired = Math.ceil(areaWithWasteM2 / perCarton);
  const actualAreaBilledM2 = round2(cartonsRequired * perCarton);
  const materialAmount = round2(actualAreaBilledM2 * Math.max(0, input.pricePerM2));
  const cuttingAmount = round2(Math.max(0, input.cuttingLinearM ?? 0) * Math.max(0, input.cuttingRatePerM ?? 0));
  return {
    areaWithWasteM2,
    cartonsRequired,
    actualAreaBilledM2,
    materialAmount,
    cuttingAmount,
    totalAmount: round2(materialAmount + cuttingAmount),
  };
}

/** Checks if fulfilling requested cartons requires mixing multiple shade/tone batches. */
export function checkShadeMismatch(
  lots: CeramicLotRecord[],
  skuName: string,
  requestedCartons: number,
): { singleLotAvailable: boolean; matchedLots: CeramicLotRecord[]; warning?: string } {
  const matched = lots.filter((l) => l.skuName === skuName && l.availableCartons > 0);
  const single = matched.find((l) => l.availableCartons >= requestedCartons);
  if (single) return { singleLotAvailable: true, matchedLots: matched };
  const totalAvail = matched.reduce((s, l) => s + l.availableCartons, 0);
  if (totalAvail >= requestedCartons && matched.length > 1) {
    return {
      singleLotAvailable: false,
      matchedLots: matched,
      warning: `الكمية المطلوبة (${requestedCartons} كرتون) تتطلب خلط أكثر من طبعة/درجة لون — أبلغ العميل قبل الشحن.`,
    };
  }
  return {
    singleLotAvailable: false,
    matchedLots: matched,
    warning: `المتوفر (${totalAvail} كرتون) أقل من المطلوب (${requestedCartons} كرتون).`,
  };
}

/** Balanced breakage/waste voucher entry (Dr 5210 / Cr 1131). */
export function buildBreakageEntryInput(input: {
  date: string;
  desc: string;
  lossAmount: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.lossAmount));
  return {
    date: input.date,
    desc: input.desc,
    type: "adjustment",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "5210", dr: amt, cr: 0, memo: input.desc },
      { acc: "1131", dr: 0, cr: amt, memo: "سند كسر وهالك رخام/سيراميك/زجاج" },
    ],
  };
}

// =============================================================================
// 5. Contracting & Engineering Firms (شركات المقاولات والمكاتب الهندسية):
//    Projects as cost centers (budget vs actual), progress billing (المستخلصات)
//    with retention & advance deduction, and engineer petty-cash custody (العُهد)
// =============================================================================
export interface ContractingProjectRecord {
  id: string;
  name: string;
  clientName: string;
  estimatedBudget: number;
  actualCost: number;
  billedAmount: number;
  completionPct: number;
}

export interface ProgressCertificateRecord {
  id: string;
  date: string;
  projectId: string;
  projectName: string;
  certNo: string; // مستخلص جاري 1 / ختامي
  kind: "interim" | "final";
  boqValue: number;
  completionPct: number;
  previousBilled: number;
  retentionPct: number; // 5% or 10%
  advanceDeductionPct: number;
  netPayable: number;
}

export interface EngineerCustodyRecord {
  id: string;
  engineerName: string;
  projectName: string;
  disbursedAmount: number;
  expenses: { id: string; date: string; desc: string; amount: number }[];
}

export function computeProjectVariance(p: Pick<ContractingProjectRecord, "estimatedBudget" | "actualCost" | "billedAmount">): {
  budgetVariance: number; // positive = under budget, negative = overrun
  profitSoFar: number;
  budgetUsedPct: number;
} {
  const budget = Math.max(0, round2(p.estimatedBudget));
  const actual = Math.max(0, round2(p.actualCost));
  const billed = Math.max(0, round2(p.billedAmount));
  return {
    budgetVariance: round2(budget - actual),
    profitSoFar: round2(billed - actual),
    budgetUsedPct: budget > 0 ? round2((actual / budget) * 100) : 0,
  };
}

export function computeProgressCertificate(input: {
  boqValue: number;
  completionPct: number;
  previousBilled: number;
  retentionPct: number;
  advanceDeductionPct: number;
}): {
  earnedCumulative: number;
  currentGross: number;
  retentionAmount: number;
  advanceDeductionAmount: number;
  netPayable: number;
} {
  const boq = Math.max(0, round2(input.boqValue));
  const pct = Math.min(100, Math.max(0, input.completionPct));
  const earnedCumulative = round2((boq * pct) / 100);
  const currentGross = round2(Math.max(0, earnedCumulative - Math.max(0, input.previousBilled)));
  const retentionAmount = round2((currentGross * Math.min(50, Math.max(0, input.retentionPct))) / 100);
  const advanceDeductionAmount = round2((currentGross * Math.min(100, Math.max(0, input.advanceDeductionPct))) / 100);
  const netPayable = round2(Math.max(0, currentGross - retentionAmount - advanceDeductionAmount));
  return { earnedCumulative, currentGross, retentionAmount, advanceDeductionAmount, netPayable };
}

export function computeEngineerCustodyBalance(custody: Pick<EngineerCustodyRecord, "disbursedAmount" | "expenses">): {
  totalSpent: number;
  netBalance: number; // positive = still held by engineer (عليه), negative = reimbursed owed to engineer (له)
} {
  const totalSpent = round2(custody.expenses.reduce((s, e) => s + Math.max(0, e.amount), 0));
  const netBalance = round2(round2(custody.disbursedAmount) - totalSpent);
  return { totalSpent, netBalance };
}

// =============================================================================
// Per-Company Local Storage State
// =============================================================================
export interface ConstructionOpsState {
  // 1. Building materials
  trips: TruckTripRecord[];
  vehicleExpenses: VehicleExpenseRecord[];
  prepaidOrders: PrepaidDeliveryOrder[];
  // 2. Plumbing & Paint
  techInvoices: TechProjectInvoiceRecord[];
  paintRecipes: PaintTintRecipeRecord[];
  // 3. Workshops
  workshopJobs: WorkshopJobRecord[];
  // 4. Marble / Ceramic / Glass
  ceramicLots: CeramicLotRecord[];
  breakages: BreakageVoucherRecord[];
  // 5. Contracting
  projects: ContractingProjectRecord[];
  certificates: ProgressCertificateRecord[];
  custodies: EngineerCustodyRecord[];
}

export const DEFAULT_CONSTRUCTION_STATE: ConstructionOpsState = {
  trips: [],
  vehicleExpenses: [],
  prepaidOrders: [],
  techInvoices: [],
  paintRecipes: [],
  workshopJobs: [],
  ceramicLots: [],
  breakages: [],
  projects: [],
  certificates: [],
  custodies: [],
};

function constructionKey(companyId: string): string {
  return `mizan-construction-ops:${companyId || "primary"}`;
}

export function loadConstructionState(companyId: string): ConstructionOpsState {
  if (typeof window === "undefined") return DEFAULT_CONSTRUCTION_STATE;
  try {
    const raw = window.localStorage.getItem(constructionKey(companyId));
    if (!raw) return DEFAULT_CONSTRUCTION_STATE;
    const p = JSON.parse(raw) as Partial<ConstructionOpsState>;
    return {
      trips: Array.isArray(p.trips) ? p.trips : [],
      vehicleExpenses: Array.isArray(p.vehicleExpenses) ? p.vehicleExpenses : [],
      prepaidOrders: Array.isArray(p.prepaidOrders) ? p.prepaidOrders : [],
      techInvoices: Array.isArray(p.techInvoices) ? p.techInvoices : [],
      paintRecipes: Array.isArray(p.paintRecipes) ? p.paintRecipes : [],
      workshopJobs: Array.isArray(p.workshopJobs) ? p.workshopJobs : [],
      ceramicLots: Array.isArray(p.ceramicLots) ? p.ceramicLots : [],
      breakages: Array.isArray(p.breakages) ? p.breakages : [],
      projects: Array.isArray(p.projects) ? p.projects : [],
      certificates: Array.isArray(p.certificates) ? p.certificates : [],
      custodies: Array.isArray(p.custodies) ? p.custodies : [],
    };
  } catch {
    return DEFAULT_CONSTRUCTION_STATE;
  }
}

export function saveConstructionState(companyId: string, state: ConstructionOpsState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(constructionKey(companyId), JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("[mizan] Failed to persist construction-ops state:", err);
    return false;
  }
}
