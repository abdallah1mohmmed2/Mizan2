import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";

// =============================================================================
// Sector 9 — Furniture, Home Appliances & Housewares (الأثاث والأجهزة المنزلية)
// 1. furniture_carpets: طلبيات التفصيل والأبعاد والدفعات والتركيب
// 2. home_appliances: تتبع السيريال والضمان والتوصيل والتركيب والأقساط
// 3. housewares: تفكيك الأطقم والقطع وتوزيع التكلفة وكسر الفتح
// =============================================================================

export type CustomOrderCalcMode = "area" | "linear" | "fixed";
export type CustomOrderStage = "quoted" | "in_production" | "ready" | "delivered";

export interface CustomOrderRecord {
  id: string;
  orderNo: string;
  customerName: string;
  phone: string;
  itemDesc: string;
  fabricOrFinish: string;
  calcMode: CustomOrderCalcMode;
  lengthM: number;
  widthM: number;
  heightM?: number;
  quantity: number;
  unitPrice: number;
  total: number;
  deposit: number;
  remaining: number;
  deliveryDate: string;
  installerName: string;
  stage: CustomOrderStage;
  notes: string;
  currency: CurCode;
  date: string;
  depositPosted?: boolean;
  settledPosted?: boolean;
}

export interface CustomOrderCalcResult {
  ok: boolean;
  error?: string;
  quantity: number;
  total: number;
  deposit: number;
  remaining: number;
  depositPct: number;
}

export function computeFurnitureOrderTotals(input: {
  calcMode: CustomOrderCalcMode;
  lengthM: number;
  widthM: number;
  unitPrice: number;
  deposit: number;
}): CustomOrderCalcResult {
  const lengthM = Number(input.lengthM) || 0;
  const widthM = Number(input.widthM) || 0;
  const unitPrice = Number(input.unitPrice) || 0;
  const deposit = Math.max(0, round2(Number(input.deposit) || 0));

  if (unitPrice <= 0) {
    return { ok: false, error: "أدخل سعر وحدة/متر أكبر من صفر.", quantity: 0, total: 0, deposit: 0, remaining: 0, depositPct: 0 };
  }

  let quantity = 1;
  if (input.calcMode === "area") {
    if (lengthM <= 0 || widthM <= 0) {
      return { ok: false, error: "أدخل الطول والعرض بالمتر لحساب المساحة (م²).", quantity: 0, total: 0, deposit: 0, remaining: 0, depositPct: 0 };
    }
    quantity = round2(lengthM * widthM);
  } else if (input.calcMode === "linear") {
    if (lengthM <= 0) {
      return { ok: false, error: "أدخل الطول بالمتر لحساب المتر الطولي.", quantity: 0, total: 0, deposit: 0, remaining: 0, depositPct: 0 };
    }
    quantity = round2(lengthM);
  }

  const total = round2(quantity * unitPrice);
  if (deposit > total + 0.001) {
    return { ok: false, error: "لا يمكن أن يتجاوز العربون إجمالي الطلبية.", quantity, total, deposit, remaining: 0, depositPct: 100 };
  }

  const remaining = round2(Math.max(0, total - deposit));
  const depositPct = total > 0 ? round2((deposit / total) * 100) : 0;
  return { ok: true, quantity, total, deposit, remaining, depositPct };
}

function cashAccountForCurrency(cur: CurCode): string {
  if (cur === "SAR") return "1112";
  if (cur === "USD") return "1113";
  return "1101";
}

export function buildCustomOrderDepositEntry(input: {
  date: string;
  orderNo: string;
  customerName: string;
  amount: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  const cur: CurCode = input.cur ?? "YER";
  return {
    date: input.date,
    desc: `عربون/دفعة طلبية تفصيل ${input.orderNo} — ${input.customerName}`,
    type: "receipt",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: cashAccountForCurrency(cur), dr: amt, cr: 0, memo: `تحصيل عربون ${input.orderNo}` },
      { acc: "4101", dr: 0, cr: amt, memo: `إيراد/دفعة طلبية تفصيل ${input.customerName}` },
    ],
  };
}

export function buildCustomOrderSettlementEntry(input: {
  date: string;
  orderNo: string;
  customerName: string;
  remainingAmount: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.remainingAmount));
  const cur: CurCode = input.cur ?? "YER";
  return {
    date: input.date,
    desc: `تسليم وتصفية متبقي طلبية تفصيل ${input.orderNo} — ${input.customerName}`,
    type: "receipt",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: cashAccountForCurrency(cur), dr: amt, cr: 0, memo: `تحصيل متبقي ${input.orderNo}` },
      { acc: "4101", dr: 0, cr: amt, memo: `تصفية مبيعات تفصيل ${input.customerName}` },
    ],
  };
}

// =============================================================================
// 2. Home Appliances (محلات الأجهزة الكهربائية):
//    Mandatory unique serial number, warranty expiry, delivery & install jobs,
//    optional installment breakdown
// =============================================================================
export type ApplianceStatus = "sold" | "scheduled" | "delivered" | "installed" | "warranty_claim";
export type WarrantyKind = "agent" | "store" | "check";

export interface ApplianceInstallmentPlan {
  months: number;
  downPayment: number;
  financedAmount: number;
  monthlyAmount: number;
}

export interface ApplianceDispatchRecord {
  id: string;
  ticketNo: string;
  serialNo: string;
  brand: string;
  model: string;
  customerName: string;
  phone: string;
  saleDate: string;
  warrantyMonths: number;
  warrantyExpiry: string;
  warrantyKind: WarrantyKind;
  deliveryAddress: string;
  scheduledDate: string;
  technicianName: string;
  price: number;
  deliveryFee: number;
  installFee: number;
  status: ApplianceStatus;
  installmentPlan?: ApplianceInstallmentPlan;
  notes: string;
  currency: CurCode;
  date: string;
  servicePosted?: boolean;
}

export function validateApplianceSerial(
  serialNo: string,
  existing: ApplianceDispatchRecord[],
  excludeId?: string,
): { ok: true; serial: string } | { ok: false; error: string } {
  const clean = serialNo.trim().toUpperCase();
  if (clean.length < 4) {
    return { ok: false, error: "الرقم التسلسلي (Serial) مطلوب ويجب ألا يقل عن 4 أحرف/أرقام." };
  }
  const dup = existing.some((r) => r.id !== excludeId && r.serialNo.trim().toUpperCase() === clean);
  if (dup) {
    return { ok: false, error: `الرقم التسلسلي ${clean} مسجل مسبقاً لجهاز آخر.` };
  }
  return { ok: true, serial: clean };
}

export function computeWarrantyExpiry(saleDate: string, warrantyMonths: number): string {
  const months = Math.max(0, Math.floor(Number(warrantyMonths) || 0));
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(saleDate.trim());
  const base = match
    ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
    : new Date();
  const targetMonth = base.getUTCMonth() + months;
  const target = new Date(Date.UTC(base.getUTCFullYear(), targetMonth, base.getUTCDate()));
  // Handle end-of-month rollover (e.g., Jan 31 + 1 month -> Feb 28/29)
  const expectedMonth = ((targetMonth % 12) + 12) % 12;
  if (target.getUTCMonth() !== expectedMonth) {
    target.setUTCDate(0);
  }
  return target.toISOString().slice(0, 10);
}

export function getWarrantyStatus(
  warrantyExpiry: string,
  todayISO: string,
): { state: "active" | "expiring" | "expired"; label: string; remainingDays: number; tone: "green" | "amber" | "red" } {
  const expMs = Date.parse(`${warrantyExpiry}T00:00:00Z`);
  const nowMs = Date.parse(`${todayISO}T00:00:00Z`);
  if (!Number.isFinite(expMs) || !Number.isFinite(nowMs)) {
    return { state: "expired", label: "غير محدد", remainingDays: 0, tone: "red" };
  }
  const remainingDays = Math.ceil((expMs - nowMs) / 86_400_000);
  if (remainingDays < 0) return { state: "expired", label: "منتهي", remainingDays, tone: "red" };
  if (remainingDays <= 30) return { state: "expiring", label: "ينتهي قريباً", remainingDays, tone: "amber" };
  return { state: "active", label: "ساري", remainingDays, tone: "green" };
}

export function computeInstallmentPlan(
  totalPrice: number,
  downPayment: number,
  months: number,
): ApplianceInstallmentPlan | null {
  const total = Math.max(0, round2(Number(totalPrice) || 0));
  const down = Math.max(0, round2(Number(downPayment) || 0));
  const m = Math.floor(Number(months) || 0);
  if (total <= 0 || m <= 0 || down >= total) return null;
  const financedAmount = round2(total - down);
  const monthlyAmount = round2(financedAmount / m);
  return { months: m, downPayment: down, financedAmount, monthlyAmount };
}

export function buildApplianceServiceEntry(input: {
  date: string;
  ticketNo: string;
  customerName: string;
  deliveryFee: number;
  installFee: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const amt = round2(Math.max(0, input.deliveryFee) + Math.max(0, input.installFee));
  if (amt <= 0) return null;
  const cur: CurCode = input.cur ?? "YER";
  return {
    date: input.date,
    desc: `أجور توصيل وتركيب جهاز ${input.ticketNo} — ${input.customerName}`,
    type: "receipt",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: cashAccountForCurrency(cur), dr: amt, cr: 0, memo: `تحصيل توصيل/تركيب ${input.ticketNo}` },
      { acc: "4101", dr: 0, cr: amt, memo: `إيراد خدمات توصيل وتركيب ${input.customerName}` },
    ],
  };
}

// =============================================================================
// 3. Housewares (محلات الأدوات المنزلية والأواني):
//    Set-to-piece unpacking / splitting with fair-value cost allocation & breakage
// =============================================================================
export interface SetSplitComponentInput {
  id: string;
  name: string;
  qtyPerSet: number;
  unit: string;
  retailUnitPrice: number;
}

export interface SetSplitComponentAllocated extends SetSplitComponentInput {
  totalQty: number;
  salesValueTotal: number;
  allocatedTotalCost: number;
  allocatedUnitCost: number;
  unitMarginPct: number;
}

export interface SetSplitPlanResult {
  ok: boolean;
  error?: string;
  setsOpened: number;
  totalInputCost: number;
  totalOutputUnits: number;
  totalRetailValue: number;
  projectedProfit: number;
  components: SetSplitComponentAllocated[];
}

export function computeSetSplitPlan(input: {
  setsOpened: number;
  costPerSet: number;
  components: SetSplitComponentInput[];
}): SetSplitPlanResult {
  const setsOpened = Math.floor(Number(input.setsOpened) || 0);
  const costPerSet = Number(input.costPerSet) || 0;
  const validComps = input.components.filter((c) => c.name.trim() && (Number(c.qtyPerSet) || 0) > 0);

  if (setsOpened <= 0 || costPerSet <= 0) {
    return { ok: false, error: "أدخل عدد الأطقم وتكلفة الطقم أكبر من صفر.", setsOpened: 0, totalInputCost: 0, totalOutputUnits: 0, totalRetailValue: 0, projectedProfit: 0, components: [] };
  }
  if (validComps.length === 0) {
    return { ok: false, error: "أضف قطعة واحدة على الأقل ناتجة من تفكيك الطقم.", setsOpened, totalInputCost: round2(setsOpened * costPerSet), totalOutputUnits: 0, totalRetailValue: 0, projectedProfit: 0, components: [] };
  }

  const totalInputCost = round2(setsOpened * costPerSet);
  const withValues = validComps.map((c) => {
    const qtyPerSet = Number(c.qtyPerSet) || 0;
    const totalQty = round2(setsOpened * qtyPerSet);
    const retailUnitPrice = Math.max(0, Number(c.retailUnitPrice) || 0);
    const salesValueTotal = round2(totalQty * retailUnitPrice);
    return { ...c, qtyPerSet, totalQty, retailUnitPrice, salesValueTotal };
  });

  const totalRetailValue = round2(withValues.reduce((s, c) => s + c.salesValueTotal, 0));
  const totalOutputUnits = round2(withValues.reduce((s, c) => s + c.totalQty, 0));

  let runningCost = 0;
  const allocated: SetSplitComponentAllocated[] = withValues.map((c, idx) => {
    const share = totalRetailValue > 0 ? c.salesValueTotal / totalRetailValue : c.totalQty / (totalOutputUnits || 1);
    const isLast = idx === withValues.length - 1;
    const allocatedTotalCost = isLast ? round2(totalInputCost - runningCost) : round2(totalInputCost * share);
    runningCost = round2(runningCost + allocatedTotalCost);
    const allocatedUnitCost = c.totalQty > 0 ? round2(allocatedTotalCost / c.totalQty) : 0;
    const unitMarginPct = c.retailUnitPrice > 0 ? round2(((c.retailUnitPrice - allocatedUnitCost) / c.retailUnitPrice) * 100) : 0;
    return {
      ...c,
      allocatedTotalCost,
      allocatedUnitCost,
      unitMarginPct,
    };
  });

  return {
    ok: true,
    setsOpened,
    totalInputCost,
    totalOutputUnits,
    totalRetailValue,
    projectedProfit: round2(totalRetailValue - totalInputCost),
    components: allocated,
  };
}

export interface HousewareSetSplitRecord {
  id: string;
  date: string;
  sourceSetName: string;
  setsOpened: number;
  costPerSet: number;
  totalSetCost: number;
  totalOutputUnits: number;
  totalRetailValue: number;
  brokenQty: number;
  brokenLossCost: number;
  summary: string;
  components: SetSplitComponentAllocated[];
  breakageEntryNo?: string;
}

export function buildHousewareBreakageEntry(input: {
  date: string;
  sourceSetName: string;
  brokenQty: number;
  brokenLossCost: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const amt = round2(Math.max(0, input.brokenLossCost));
  if (input.brokenQty <= 0 || amt <= 0) return null;
  return {
    date: input.date,
    desc: `كسر/تالف أثناء تفكيك طقم ${input.sourceSetName} (${input.brokenQty} قطعة)`,
    type: "adjustment",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "5210", dr: amt, cr: 0, memo: `خسارة كسر ${input.sourceSetName}` },
      { acc: "1131", dr: 0, cr: amt, memo: `تخفيض مخزون ${input.sourceSetName}` },
    ],
  };
}

// =============================================================================
// State & Persistence (mizan-furniture-ops:${companyId}) -> SQLite ops_furniture_appliances
// =============================================================================
export interface FurnitureOpsState {
  customOrders: CustomOrderRecord[];
  appliances: ApplianceDispatchRecord[];
  setSplits: HousewareSetSplitRecord[];
}

export const DEFAULT_FURNITURE_STATE: FurnitureOpsState = {
  customOrders: [
    {
      id: "FO-1",
      orderNo: "CF-1001",
      customerName: "أحمد السعيدي",
      phone: "777123456",
      itemDesc: "مجلس عربي فاخر مبطّن إسفنج ضغط عالي",
      fabricOrFinish: "مخمل بيج + خداديات كحلي",
      calcMode: "linear",
      lengthM: 12,
      widthM: 0,
      heightM: 0.85,
      quantity: 12,
      unitPrice: 45000,
      total: 540000,
      deposit: 200000,
      remaining: 340000,
      deliveryDate: "2027-01-05",
      installerName: "النجار فهد",
      stage: "in_production",
      notes: "توصيل للدور الثاني مع التركيب الكامل",
      currency: "YER",
      date: "2026-12-26",
      depositPosted: false,
      settledPosted: false,
    },
    {
      id: "FO-2",
      orderNo: "CF-1002",
      customerName: "فيلا السلام",
      phone: "733987654",
      itemDesc: "موكيت صالة استقبال + لباد عازل",
      fabricOrFinish: "موكيت تركي رمادي 14 ملم",
      calcMode: "area",
      lengthM: 6,
      widthM: 4.5,
      quantity: 27,
      unitPrice: 8500,
      total: 229500,
      deposit: 100000,
      remaining: 129500,
      deliveryDate: "2027-01-02",
      installerName: "فريق المفروشات",
      stage: "ready",
      notes: "القص واللصق في الموقع",
      currency: "YER",
      date: "2026-12-24",
      depositPosted: false,
      settledPosted: false,
    },
  ],
  appliances: [
    {
      id: "AP-1",
      ticketNo: "AP-2001",
      serialNo: "LG-REF-904812",
      brand: "LG",
      model: "ثلاجة إنفرتر 21 قدم",
      customerName: "خالد المنصور",
      phone: "771223344",
      saleDate: "2026-12-20",
      warrantyMonths: 24,
      warrantyExpiry: computeWarrantyExpiry("2026-12-20", 24),
      warrantyKind: "agent",
      deliveryAddress: "حدة — شارع صفر",
      scheduledDate: "2026-12-28",
      technicianName: "الفني ماجد",
      price: 420000,
      deliveryFee: 8000,
      installFee: 5000,
      status: "scheduled",
      installmentPlan: { months: 6, downPayment: 120000, financedAmount: 300000, monthlyAmount: 50000 },
      notes: "تشغيل وفحص منظم الجهد عند التركيب",
      currency: "YER",
      date: "2026-12-20",
      servicePosted: false,
    },
    {
      id: "AP-2",
      ticketNo: "AP-2002",
      serialNo: "SM-AC-778201",
      brand: "Samsung",
      model: "مكيف سبليت 18 ألف وحدة",
      customerName: "مكتب الرؤية",
      phone: "734556677",
      saleDate: "2026-12-01",
      warrantyMonths: 1,
      warrantyExpiry: computeWarrantyExpiry("2026-12-01", 1),
      warrantyKind: "store",
      deliveryAddress: "شارع الستين الجنوبي",
      scheduledDate: "2026-12-02",
      technicianName: "الفني سامي",
      price: 265000,
      deliveryFee: 6000,
      installFee: 18000,
      status: "installed",
      notes: "شمل تمديد 4 متر نحاس إضافي",
      currency: "YER",
      date: "2026-12-01",
      servicePosted: true,
    },
  ],
  setSplits: [],
};

function furnitureKey(companyId: string): string {
  return `mizan-furniture-ops:${companyId || "primary"}`;
}

export function loadFurnitureState(companyId: string): FurnitureOpsState {
  if (typeof window === "undefined") return DEFAULT_FURNITURE_STATE;
  try {
    const raw = window.localStorage.getItem(furnitureKey(companyId));
    if (!raw) return DEFAULT_FURNITURE_STATE;
    const p = JSON.parse(raw) as Partial<FurnitureOpsState>;
    return {
      customOrders: Array.isArray(p.customOrders) ? p.customOrders : DEFAULT_FURNITURE_STATE.customOrders,
      appliances: Array.isArray(p.appliances) ? p.appliances : DEFAULT_FURNITURE_STATE.appliances,
      setSplits: Array.isArray(p.setSplits) ? p.setSplits : [],
    };
  } catch {
    return DEFAULT_FURNITURE_STATE;
  }
}

export function saveFurnitureState(companyId: string, state: FurnitureOpsState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(furnitureKey(companyId), JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("[mizan] Failed to persist furniture-ops state:", err);
    return false;
  }
}
