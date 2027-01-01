import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";
import { buildWhatsAppUrl } from "./app-prefs";

// =============================================================================
// Shared Settlement & Helpers (Currency-Safe)
// =============================================================================
export type TechPaymentMethod = "cash" | "bank" | "credit";

export function resolveTechSettlementAcc(cur: CurCode, method: TechPaymentMethod): string {
  if (method === "credit") return "1121";
  if (method === "bank") {
    if (cur === "SAR") return "1112";
    if (cur === "USD") return "1113";
    return "1111";
  }
  return cur === "SAR" ? "1112" : cur === "USD" ? "1113" : "1101";
}

export function addMonthsIso(dateIso: string, months: number): string {
  const m = Math.max(0, Math.floor(Number(months) || 0));
  if (m === 0) return dateIso;
  const ms = Date.parse(`${dateIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(ms)) return dateIso;
  const d = new Date(ms);
  d.setUTCMonth(d.getUTCMonth() + m);
  return d.toISOString().slice(0, 10);
}

export function buildTechWhatsAppUrl(phone: string, text: string, countryCode = "967"): string | null {
  const url = buildWhatsAppUrl(phone, text, countryCode);
  return url || null;
}

// =============================================================================
// 1. Mobile & Electronics (محلات الجوالات والإلكترونيات):
//    IMEI & warranty, Trade-in with seller ID, repair tickets + deposits +
//    tech commission settlement (2102), SIM balances & airtime top-up ledger
// =============================================================================
export type RepairStage = "inspecting" | "waiting_parts" | "repaired" | "unrepairable" | "delivered" | "cancelled";

export const REPAIR_STAGE_LABELS: Record<RepairStage, string> = {
  inspecting: "قيد الفحص",
  waiting_parts: "بانتظار قطعة غيار",
  repaired: "تم الإصلاح",
  unrepairable: "غير قابل للإصلاح",
  delivered: "تم التسليم",
  cancelled: "ملغي",
};

export interface MobileDeviceRecord {
  id: string;
  kind: "device" | "accessory";
  recordKind?: "stock" | "sold";
  inStock?: boolean;
  model: string;
  imeiOrBarcode: string;
  condition: "new" | "used";
  warrantyLabel: string;
  warrantyMonths?: number;
  warrantyExpiry?: string;
  costPrice?: number;
  price: number;
  qty: number;
  sellerName?: string;
  sellerIdNo?: string;
  sellerPhone?: string;
  buyerName?: string;
  buyerPhone?: string;
  soldDate?: string;
  entryNo?: string;
}

export interface MobileRepairTicket {
  id: string;
  ticketNo: string;
  date: string;
  dueDate?: string;
  customerName: string;
  customerPhone?: string;
  deviceModel: string;
  imei: string;
  faultDesc: string;
  deviceState: "working" | "dead" | "cracked_screen";
  lockCode: string;
  partsCost: number;
  laborFee: number;
  depositPaid?: number;
  techName: string;
  techCommissionPct: number;
  stage: RepairStage;
  depositEntryNo?: string;
  deliveryEntryNo?: string;
  refundEntryNo?: string;
  wageSettled?: boolean;
  wageEntryNo?: string;
  paymentMethod?: TechPaymentMethod;
}

export interface TelecomSimBalance {
  id: string;
  carrier: "يمن موبايل" | "سبأفون" | "يو (YOU)" | "واي (Y)" | string;
  simLabel?: string;
  balance: number;
  commissionPct: number;
}

export interface AirtimeSaleLog {
  id: string;
  date: string;
  simId: string;
  carrier: string;
  amount: number;
  commissionEarned: number;
  paymentMethod: TechPaymentMethod;
  entryNo?: string;
}

export function validateImei(imei: string): boolean {
  const digits = imei.replace(/\s+/g, "");
  return /^\d{8,17}$/.test(digits);
}

export function isImeiDuplicate(devices: MobileDeviceRecord[], imei: string, excludeId?: string): boolean {
  const clean = imei.trim().toUpperCase();
  if (!clean) return false;
  return devices.some(
    (d) =>
      d.id !== excludeId &&
      d.recordKind !== "sold" &&
      d.inStock !== false &&
      d.imeiOrBarcode.trim().toUpperCase() === clean,
  );
}

export function computeMobileTradeIn(input: {
  newDevicePrice: number;
  usedDeviceValue: number;
  sellerName: string;
  sellerIdNo: string;
}): { ok: boolean; netPayable: number; error?: string } {
  if (!input.sellerName.trim() || !input.sellerIdNo.trim()) {
    return { ok: false, netPayable: 0, error: "يجب تسجيل اسم بائع الجهاز المستعمل ورقم الهوية." };
  }
  const netPayable = round2(Math.max(0, input.newDevicePrice) - Math.max(0, input.usedDeviceValue));
  return { ok: true, netPayable };
}

export function computeRepairBilling(input: {
  partsCost: number;
  laborFee: number;
  techCommissionPct: number;
}): { total: number; techShare: number; shopNetLabor: number } {
  const parts = Math.max(0, input.partsCost);
  const labor = Math.max(0, input.laborFee);
  const pct = Math.min(100, Math.max(0, input.techCommissionPct));
  const techShare = round2((labor * pct) / 100);
  return {
    total: round2(parts + labor),
    techShare,
    shopNetLabor: round2(labor - techShare),
  };
}

export function computeAirtimeSale(amount: number, commissionPct: number): {
  deductedFromSim: number;
  commissionEarned: number;
} {
  const amt = Math.max(0, amount);
  const pct = Math.min(50, Math.max(0, commissionPct));
  return {
    deductedFromSim: round2(amt),
    commissionEarned: round2((amt * pct) / 100),
  };
}

export function buildMobileDeviceSaleEntryInput(input: {
  date: string;
  desc: string;
  price: number;
  costPrice?: number;
  paymentMethod?: TechPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const price = round2(Math.max(0, input.price));
  const cost = round2(Math.max(0, input.costPrice ?? 0));
  const lines: EntryInput["lines"] = [
    { acc, dr: price, cr: 0, memo: input.desc, ...(method === "credit" && input.partyId ? { party: input.partyId } : {}) },
    { acc: "4101", dr: 0, cr: price, memo: "مبيعات أجهزة / إكسسوارات" },
  ];
  if (cost > 0) {
    lines.push({ acc: "5101", dr: cost, cr: 0, memo: `تكلفة مباعة — ${input.desc}` });
    lines.push({ acc: "1131", dr: 0, cr: cost, memo: "صرف جهاز من المخزون" });
  }
  return { date: input.date, desc: input.desc, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

export function buildMobileTradeInEntryInput(input: {
  date: string;
  desc: string;
  newPrice: number;
  usedValue: number;
  newCostPrice?: number;
  paymentMethod?: TechPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const cashOrBankAcc = resolveTechSettlementAcc(cur, method === "credit" ? (cur === "YER" ? "cash" : "bank") : method);
  const n = round2(Math.max(0, input.newPrice));
  const u = round2(Math.max(0, input.usedValue));
  const cost = round2(Math.max(0, input.newCostPrice ?? 0));
  const diff = round2(n - u);
  const lines: EntryInput["lines"] = [];
  if (u > 0) lines.push({ acc: "1131", dr: u, cr: 0, memo: "استلام جهاز مستعمل (Trade-in)" });
  if (diff > 0) {
    lines.push({
      acc,
      dr: diff,
      cr: 0,
      memo: method === "credit" ? "فرق استبدال آجل على العميل" : "فرق استبدال محصّل",
      ...(method === "credit" && input.partyId ? { party: input.partyId } : {}),
    });
  }
  if (diff < 0) lines.push({ acc: cashOrBankAcc, dr: 0, cr: Math.abs(diff), memo: "فرق استبدال مدفوع للعميل" });
  if (n > 0) lines.push({ acc: "4101", dr: 0, cr: n, memo: input.desc });
  if (cost > 0) {
    lines.push({ acc: "5101", dr: cost, cr: 0, memo: `تكلفة الجهاز الجديد — ${input.desc}` });
    lines.push({ acc: "1131", dr: 0, cr: cost, memo: "صرف جهاز جديد من المخزون" });
  }
  return { date: input.date, desc: input.desc, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

export function buildRepairDepositEntryInput(input: {
  date: string;
  desc: string;
  deposit: number;
  paymentMethod?: Exclude<TechPaymentMethod, "credit">;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const dep = round2(Math.max(0, input.deposit));
  return {
    date: input.date,
    desc: input.desc,
    type: "receipt",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc, dr: dep, cr: 0, memo: input.desc },
      { acc: "2102", dr: 0, cr: dep, memo: "عربون صيانة مستلم مقدماً" },
    ],
  };
}

export function buildRepairEntryInput(input: {
  date: string;
  desc: string;
  total: number;
  depositPaid?: number;
  techShare: number;
  paymentMethod?: TechPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const total = round2(Math.max(0, input.total));
  const dep = round2(Math.min(total, Math.max(0, input.depositPaid ?? 0)));
  const balance = round2(total - dep);
  const tech = round2(Math.max(0, input.techShare));
  const lines: EntryInput["lines"] = [];
  if (dep > 0) lines.push({ acc: "2102", dr: dep, cr: 0, memo: "تسوية عربون الصيانة" });
  if (balance > 0) {
    lines.push({
      acc,
      dr: balance,
      cr: 0,
      memo: input.desc,
      ...(method === "credit" && input.partyId ? { party: input.partyId } : {}),
    });
  }
  lines.push({ acc: "4101", dr: 0, cr: total, memo: "إيراد صيانة وقطع غيار" });
  if (tech > 0) {
    lines.push({ acc: "5201", dr: tech, cr: 0, memo: "نسبة فني الصيانة" });
    lines.push({ acc: "2102", dr: 0, cr: tech, memo: "مستحقات فني الصيانة" });
  }
  return { date: input.date, desc: input.desc, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

export function buildRepairRefundEntryInput(input: {
  date: string;
  desc: string;
  deposit: number;
  paymentMethod?: Exclude<TechPaymentMethod, "credit">;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const dep = round2(Math.max(0, input.deposit));
  return {
    date: input.date,
    desc: input.desc,
    type: "payment",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "2102", dr: dep, cr: 0, memo: "إلغاء ورد عربون صيانة" },
      { acc, dr: 0, cr: dep, memo: input.desc },
    ],
  };
}

export function buildRepairWageSettlementEntryInput(input: {
  date: string;
  techName: string;
  amount: number;
  paymentMethod?: Exclude<TechPaymentMethod, "credit">;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: `صرف مستحقات فني الصيانة — ${input.techName}`,
    type: "payment",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "2102", dr: amt, cr: 0, memo: `إقفال عمولة الفني ${input.techName}` },
      { acc, dr: 0, cr: amt, memo: "صرف نقدي/بنكي للفني" },
    ],
  };
}

export function buildSimRechargeEntryInput(input: {
  date: string;
  carrier: string;
  amount: number;
  paymentMethod?: Exclude<TechPaymentMethod, "credit">;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: `تغذية رصيد شريحة ${input.carrier}`,
    type: "purchase",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "1131", dr: amt, cr: 0, memo: `رصيد شحن ${input.carrier}` },
      { acc, dr: 0, cr: amt, memo: "دفع تغذية رصيد الشريحة" },
    ],
  };
}

export function buildAirtimeTopupEntryInput(input: {
  date: string;
  carrier: string;
  amount: number;
  commissionEarned: number;
  paymentMethod?: TechPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const amt = round2(Math.max(0, input.amount));
  const comm = round2(Math.max(0, input.commissionEarned));
  const lines: EntryInput["lines"] = [
    {
      acc,
      dr: round2(amt + comm),
      cr: 0,
      memo: `شحن رصيد / باقة ${input.carrier}`,
      ...(method === "credit" && input.partyId ? { party: input.partyId } : {}),
    },
    { acc: "1131", dr: 0, cr: amt, memo: `خصم رصيد شريحة ${input.carrier}` },
  ];
  if (comm > 0) lines.push({ acc: "4101", dr: 0, cr: comm, memo: `عمولة شحن ${input.carrier}` });
  return { date: input.date, desc: `عملية شحن ${input.carrier}`, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

export function sumUnsettledTechWages(repairs: MobileRepairTicket[]): { techName: string; amount: number; count: number }[] {
  const map = new Map<string, { amount: number; count: number }>();
  for (const r of repairs) {
    if (r.stage !== "delivered" || r.wageSettled) continue;
    const share = computeRepairBilling({ partsCost: r.partsCost, laborFee: r.laborFee, techCommissionPct: r.techCommissionPct }).techShare;
    if (share <= 0) continue;
    const key = r.techName.trim() || "غير محدد";
    const cur = map.get(key) ?? { amount: 0, count: 0 };
    map.set(key, { amount: round2(cur.amount + share), count: cur.count + 1 });
  }
  return Array.from(map.entries()).map(([techName, v]) => ({ techName, amount: v.amount, count: v.count }));
}

// =============================================================================
// 2. Computer & Networks (محلات الكمبيوتر والشبكات):
//    PC Builds with per-part serial & warranty, SLA maintenance contracts,
//    official corporate quotes with status, VAT, and conversion to sale
// =============================================================================
export interface PcPartItem {
  id: string;
  partType: "CPU" | "Motherboard" | "RAM" | "SSD" | "GPU" | "Case/PSU" | "Monitor" | "Other";
  name: string;
  serialNo: string;
  warrantyMonths: number;
  price: number;
  costPrice?: number;
}

export interface PcBuildRecord {
  id: string;
  buildName: string;
  parts: PcPartItem[];
  assemblyFee: number;
  totalPrice: number;
  costTotal?: number;
  sold?: boolean;
  soldDate?: string;
  customerName?: string;
  entryNo?: string;
}

export type QuoteStatus = "draft" | "sent" | "accepted" | "rejected";

export const QUOTE_STATUS_LABELS: Record<QuoteStatus, string> = {
  draft: "مسودة",
  sent: "مُرسل",
  accepted: "مقبول",
  rejected: "مرفوض",
};

export interface CorporateQuoteRecord {
  id: string;
  quoteNo: string;
  date: string;
  validUntil?: string;
  companyName: string;
  partyId?: string;
  specsSummary: string;
  qty: number;
  unitPrice: number;
  taxRate?: number;
  subtotal?: number;
  taxAmount?: number;
  total: number;
  status: QuoteStatus;
  notes?: string;
  convertedEntryNo?: string;
}

export interface MaintenanceContractRecord {
  id: string;
  contractNo: string;
  clientName: string;
  phone?: string;
  devicesCount: number;
  monthlyFee: number;
  startDate: string;
  endDate: string;
  status: "active" | "expired" | "cancelled";
  entryNo?: string;
}

export function computePcBuildTotal(parts: Pick<PcPartItem, "price">[], assemblyFee: number): number {
  const sum = parts.reduce((s, p) => s + Math.max(0, p.price), 0);
  return round2(sum + Math.max(0, assemblyFee));
}

export function computeCorporateQuoteTotals(qty: number, unitPrice: number, taxRate = 0): {
  subtotal: number;
  taxAmount: number;
  total: number;
} {
  const q = Math.max(1, Number(qty) || 1);
  const u = Math.max(0, Number(unitPrice) || 0);
  const t = Math.max(0, Math.min(50, Number(taxRate) || 0));
  const subtotal = round2(q * u);
  const taxAmount = round2((subtotal * t) / 100);
  return { subtotal, taxAmount, total: round2(subtotal + taxAmount) };
}

export function buildPcBuildSaleEntryInput(input: {
  date: string;
  desc: string;
  total: number;
  costTotal?: number;
  paymentMethod?: TechPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const total = round2(Math.max(0, input.total));
  const cost = round2(Math.max(0, input.costTotal ?? 0));
  const lines: EntryInput["lines"] = [
    { acc, dr: total, cr: 0, memo: input.desc, ...(method === "credit" && input.partyId ? { party: input.partyId } : {}) },
    { acc: "4101", dr: 0, cr: total, memo: "مبيعات أجهزة وتجميعات كمبيوتر" },
  ];
  if (cost > 0) {
    lines.push({ acc: "5101", dr: cost, cr: 0, memo: `تكلفة تجميعة — ${input.desc}` });
    lines.push({ acc: "1131", dr: 0, cr: cost, memo: "صرف قطع التجميعة من المخزون" });
  }
  return { date: input.date, desc: input.desc, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

export function buildMaintenanceContractEntryInput(input: {
  date: string;
  clientName: string;
  amount: number;
  paymentMethod?: TechPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: `عقد صيانة دورية SLA — ${input.clientName}`,
    type: "sales",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc, dr: amt, cr: 0, memo: `تحصيل عقد صيانة ${input.clientName}`, ...(method === "credit" && input.partyId ? { party: input.partyId } : {}) },
      { acc: "4101", dr: 0, cr: amt, memo: "إيراد عقود صيانة وشبكات" },
    ],
  };
}

// =============================================================================
// 3. Wireless Internet Networks (شبكات الإنترنت اللاسلكية Wi-Fi):
//    Card batches (serial range + overlap guard), POS consignment settlement
//    history, monthly subscribers renewal + WhatsApp, tower/bandwidth expenses
// =============================================================================
export interface WifiVoucherBatch {
  id: string;
  denom: number;
  fromSerial: number;
  toSerial: number;
  soldCount: number;
  unitCost?: number;
  notes?: string;
}

export interface WifiPosAccount {
  id: string;
  shopName: string;
  phone?: string;
  denom: number;
  batchId?: string;
  deliveredCards: number;
  returnedCards: number;
  commissionPct: number;
  lastSettledDate?: string;
}

export interface WifiSettlementLog {
  id: string;
  date: string;
  shopId: string;
  shopName: string;
  denom: number;
  deliveredCards: number;
  returnedCards: number;
  soldCards: number;
  grossAmount: number;
  shopCommission: number;
  netDue: number;
  paymentMethod: TechPaymentMethod;
  entryNo?: string;
}

export interface WifiSubscriberRecord {
  id: string;
  name: string;
  phone?: string;
  planSpeed: string;
  monthlyFee: number;
  expiryDate: string;
  paid: boolean;
  active?: boolean;
  lastRenewedDate?: string;
}

export interface WifiExpenseRecord {
  id: string;
  date: string;
  category: string;
  amount: number;
  paymentMethod?: Exclude<TechPaymentMethod, "credit">;
  entryNo?: string;
}

export function computeWifiBatchRemaining(batch: WifiVoucherBatch): { total: number; remaining: number } {
  const total = Math.max(0, batch.toSerial - batch.fromSerial + 1);
  return { total, remaining: Math.max(0, total - batch.soldCount) };
}

export function hasWifiSerialOverlap(
  batches: WifiVoucherBatch[],
  candidate: { denom: number; fromSerial: number; toSerial: number },
  excludeId?: string,
): boolean {
  return batches.some(
    (b) =>
      b.id !== excludeId &&
      b.denom === candidate.denom &&
      candidate.fromSerial <= b.toSerial &&
      candidate.toSerial >= b.fromSerial,
  );
}

export function computeWifiPosSettlement(input: {
  deliveredCards: number;
  returnedCards: number;
  denom: number;
  commissionPct: number;
}): { soldCards: number; grossAmount: number; shopCommission: number; netDue: number } {
  const delivered = Math.max(0, input.deliveredCards);
  const returned = Math.min(delivered, Math.max(0, input.returnedCards));
  const soldCards = Math.max(0, delivered - returned);
  const grossAmount = round2(soldCards * Math.max(0, input.denom));
  const shopCommission = round2((grossAmount * Math.min(50, Math.max(0, input.commissionPct))) / 100);
  return { soldCards, grossAmount, shopCommission, netDue: round2(grossAmount - shopCommission) };
}

export function computeWifiActualProfit(
  settlements: WifiSettlementLog[],
  subscribers: WifiSubscriberRecord[],
  expenses: WifiExpenseRecord[],
): { settledCardsNet: number; paidSubsTotal: number; totalRevenue: number; totalExpenses: number; netProfit: number } {
  const settledCardsNet = round2(settlements.reduce((s, l) => s + l.netDue, 0));
  const paidSubsTotal = round2(subscribers.filter((sub) => sub.paid).reduce((s, sub) => s + sub.monthlyFee, 0));
  const totalRevenue = round2(settledCardsNet + paidSubsTotal);
  const totalExpenses = round2(expenses.reduce((s, e) => s + e.amount, 0));
  return { settledCardsNet, paidSubsTotal, totalRevenue, totalExpenses, netProfit: round2(totalRevenue - totalExpenses) };
}

export function isWifiSubscriberOverdue(expiryDate: string, today: string): boolean {
  return expiryDate < today;
}

export function buildWifiSettlementEntryInput(input: {
  date: string;
  shopName: string;
  grossAmount: number;
  shopCommission: number;
  paymentMethod?: TechPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const gross = round2(Math.max(0, input.grossAmount));
  const comm = round2(Math.max(0, input.shopCommission));
  const netCash = round2(gross - comm);
  const lines: EntryInput["lines"] = [
    {
      acc,
      dr: netCash,
      cr: 0,
      memo: `تحصيل تصفية كروت Wi-Fi - ${input.shopName}`,
      ...(method === "credit" && input.partyId ? { party: input.partyId } : {}),
    },
  ];
  if (comm > 0) lines.push({ acc: "5208", dr: comm, cr: 0, memo: `عمولة نقطة بيع - ${input.shopName}` });
  lines.push({ acc: "4101", dr: 0, cr: gross, memo: `إيراد مبيعات كروت Wi-Fi - ${input.shopName}` });
  return { date: input.date, desc: `تصفية نقطة بيع ${input.shopName}`, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

export function buildWifiSubscriptionEntryInput(input: {
  date: string;
  subscriberName: string;
  planSpeed: string;
  amount: number;
  paymentMethod?: TechPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: `تجديد اشتراك Wi-Fi — ${input.subscriberName} (${input.planSpeed})`,
    type: "sales",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc, dr: amt, cr: 0, memo: `اشتراك ${input.subscriberName}`, ...(method === "credit" && input.partyId ? { party: input.partyId } : {}) },
      { acc: "4101", dr: 0, cr: amt, memo: "إيراد اشتراكات إنترنت شهرية" },
    ],
  };
}

export function buildWifiExpenseEntryInput(input: {
  date: string;
  category: string;
  amount: number;
  paymentMethod?: Exclude<TechPaymentMethod, "credit">;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: `مصروف شبكة Wi-Fi — ${input.category}`,
    type: "expense",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "5208", dr: amt, cr: 0, memo: input.category },
      { acc, dr: 0, cr: amt, memo: `دفع مصروف ${input.category}` },
    ],
  };
}

// =============================================================================
// 4. Stationery, Copiers & Print Press (المكتبات والقرطاسية والمطابع):
//    School bundles, copier daily meter audit (B&W/color + balanced entry),
//    print press orders full lifecycle with deposits/delivery/refund
// =============================================================================
export interface CopierAuditRecord {
  id: string;
  date: string;
  machineName: string;
  colorMode?: "bw" | "color";
  duplex?: boolean;
  prevMeter: number;
  currMeter: number;
  pricePerCopy: number;
  copies: number;
  expectedCash: number;
  actualCash: number;
  variance: number;
  paymentMethod?: Exclude<TechPaymentMethod, "credit">;
  entryNo?: string;
}

export type PrintStage = "design" | "montage" | "printing" | "binding" | "ready" | "delivered" | "cancelled";

export const PRINT_STAGE_LABELS: Record<PrintStage, string> = {
  design: "تصميم",
  montage: "مونتاج",
  printing: "طباعة",
  binding: "قص وتجليد",
  ready: "جاهز للتسليم",
  delivered: "تم التسليم",
  cancelled: "ملغي",
};

export interface PrintPressOrder {
  id: string;
  orderNo: string;
  date?: string;
  dueDate?: string;
  customerName: string;
  customerPhone?: string;
  jobTitle: string;
  paperGsm: string;
  copies: number;
  totalPrice: number;
  depositPaid: number;
  stage: PrintStage;
  depositEntryNo?: string;
  deliveryEntryNo?: string;
  refundEntryNo?: string;
  paymentMethod?: TechPaymentMethod;
}

export interface SchoolBundleRecord {
  id: string;
  name: string;
  gradeLabel: string;
  itemsSummary: string;
  price: number;
  costPrice?: number;
  soldCount: number;
}

export function computeCopierAudit(input: {
  prevMeter: number;
  currMeter: number;
  pricePerCopy: number;
  actualCash: number;
}): { ok: boolean; copies: number; expectedCash: number; variance: number; error?: string } {
  if (input.currMeter < input.prevMeter) {
    return { ok: false, copies: 0, expectedCash: 0, variance: 0, error: "القراءة الحالية أقل من القراءة السابقة." };
  }
  const copies = input.currMeter - input.prevMeter;
  const expectedCash = round2(copies * Math.max(0, input.pricePerCopy));
  const variance = round2(input.actualCash - expectedCash);
  return { ok: true, copies, expectedCash, variance };
}

export function buildCopierAuditEntryInput(input: {
  date: string;
  machineName: string;
  copies: number;
  expectedCash: number;
  actualCash: number;
  paymentMethod?: Exclude<TechPaymentMethod, "credit">;
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const expected = round2(Math.max(0, input.expectedCash));
  const actual = round2(Math.max(0, input.actualCash));
  if (expected <= 0 && actual <= 0) return null;
  const variance = round2(actual - expected);
  const lines: EntryInput["lines"] = [];
  if (actual > 0) lines.push({ acc, dr: actual, cr: 0, memo: `تحصيل عداد تصوير ${input.machineName} (${input.copies} ورقة)` });
  if (variance < 0) lines.push({ acc: "5210", dr: Math.abs(variance), cr: 0, memo: `عجز عداد تصوير ${input.machineName}` });
  const revenueCredit = variance > 0 ? actual : expected;
  if (revenueCredit > 0) lines.push({ acc: "4101", dr: 0, cr: revenueCredit, memo: variance > 0 ? `إيراد تصوير شامل زيادة ${variance}` : "إيراد تصوير ونسخ" });
  return { date: input.date, desc: `جرد عداد تصوير — ${input.machineName}`, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

export function buildPrintDepositEntryInput(input: {
  date: string;
  desc: string;
  deposit: number;
  paymentMethod?: Exclude<TechPaymentMethod, "credit">;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const dep = round2(Math.max(0, input.deposit));
  return {
    date: input.date,
    desc: input.desc,
    type: "receipt",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc, dr: dep, cr: 0, memo: input.desc },
      { acc: "2102", dr: 0, cr: dep, memo: "عربون أمر مطبعة مستلم" },
    ],
  };
}

export function buildPrintDeliveryEntryInput(input: {
  date: string;
  desc: string;
  totalPrice: number;
  depositPaid: number;
  paymentMethod?: TechPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const total = round2(Math.max(0, input.totalPrice));
  const dep = round2(Math.min(total, Math.max(0, input.depositPaid)));
  const balance = round2(total - dep);
  const lines: EntryInput["lines"] = [];
  if (dep > 0) lines.push({ acc: "2102", dr: dep, cr: 0, memo: "تسوية عربون أمر مطبعة" });
  if (balance > 0) {
    lines.push({ acc, dr: balance, cr: 0, memo: input.desc, ...(method === "credit" && input.partyId ? { party: input.partyId } : {}) });
  }
  lines.push({ acc: "4101", dr: 0, cr: total, memo: "إيراد طباعة ومطابع" });
  return { date: input.date, desc: input.desc, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

export function buildPrintRefundEntryInput(input: {
  date: string;
  desc: string;
  deposit: number;
  paymentMethod?: Exclude<TechPaymentMethod, "credit">;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const dep = round2(Math.max(0, input.deposit));
  return {
    date: input.date,
    desc: input.desc,
    type: "payment",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "2102", dr: dep, cr: 0, memo: "رد عربون أمر مطبعة ملغي" },
      { acc, dr: 0, cr: dep, memo: input.desc },
    ],
  };
}

export function buildSchoolBundleSaleEntryInput(input: {
  date: string;
  bundleName: string;
  qty: number;
  unitPrice: number;
  unitCost?: number;
  paymentMethod?: TechPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const qty = Math.max(1, Math.floor(input.qty));
  const total = round2(qty * Math.max(0, input.unitPrice));
  const cost = round2(qty * Math.max(0, input.unitCost ?? 0));
  const lines: EntryInput["lines"] = [
    { acc, dr: total, cr: 0, memo: `بيع باقة مدرسية ${input.bundleName} (×${qty})`, ...(method === "credit" && input.partyId ? { party: input.partyId } : {}) },
    { acc: "4101", dr: 0, cr: total, memo: "مبيعات قرطاسية وباقات مدرسية" },
  ];
  if (cost > 0) {
    lines.push({ acc: "5101", dr: cost, cr: 0, memo: `تكلفة باقة ${input.bundleName}` });
    lines.push({ acc: "1131", dr: 0, cr: cost, memo: "صرف مستلزمات باقة مدرسية" });
  }
  return { date: input.date, desc: `بيع باقة ${input.bundleName}`, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

// =============================================================================
// 5. Advertising & Photo Studios (مكاتب الدعاية والإعلان واستوديوهات التصوير):
//    Billboard/banner area metering + ALL 4 add-ons + full job ledger,
//    editable studio photographers + bookings lifecycle + deposit/settlement
// =============================================================================
export type AdJobStatus = "draft" | "in_production" | "delivered" | "cancelled";

export const AD_JOB_STATUS_LABELS: Record<AdJobStatus, string> = {
  draft: "طلب جديد",
  in_production: "قيد التنفيذ",
  delivered: "تم التسليم",
  cancelled: "ملغي",
};

export interface AdBannerJob {
  id: string;
  date: string;
  dueDate?: string;
  customerName: string;
  customerPhone?: string;
  material: "بنر" | "فلكس" | "إستيكر" | "لوحة LED";
  lengthM: number;
  widthM: number;
  qty: number;
  ratePerSqm: number;
  designFee?: number;
  frameFee?: number;
  ledFee?: number;
  installFee?: number;
  addonsTotal: number;
  areaSqm: number;
  totalPrice: number;
  depositPaid?: number;
  status?: AdJobStatus;
  depositEntryNo?: string;
  deliveryEntryNo?: string;
  refundEntryNo?: string;
  paymentMethod?: TechPaymentMethod;
}

export interface StudioStaffRecord {
  id: string;
  name: string;
  role: string;
  phone?: string;
}

export type StudioBookingStatus = "booked" | "completed" | "cancelled";

export const STUDIO_BOOKING_STATUS_LABELS: Record<StudioBookingStatus, string> = {
  booked: "محجوز",
  completed: "مكتمل",
  cancelled: "ملغي",
};

export interface StudioBookingRecord {
  id: string;
  date: string;
  timeSlot: string;
  photographer: string;
  customerName: string;
  customerPhone?: string;
  packageName: string;
  totalPrice: number;
  depositPaid: number;
  deliveryDate: string;
  status?: StudioBookingStatus;
  depositEntryNo?: string;
  deliveryEntryNo?: string;
  refundEntryNo?: string;
  paymentMethod?: TechPaymentMethod;
}

export function computeAdBannerQuote(input: {
  lengthM: number;
  widthM: number;
  qty: number;
  ratePerSqm: number;
  designFee: number;
  frameFee: number;
  ledFee: number;
  installFee: number;
}): { areaSqm: number; materialTotal: number; addonsTotal: number; totalPrice: number } {
  const areaSqm = round2(Math.max(0, input.lengthM) * Math.max(0, input.widthM) * Math.max(1, input.qty));
  const materialTotal = round2(areaSqm * Math.max(0, input.ratePerSqm));
  const addonsTotal = round2(
    Math.max(0, input.designFee) + Math.max(0, input.frameFee) + Math.max(0, input.ledFee) + Math.max(0, input.installFee),
  );
  return { areaSqm, materialTotal, addonsTotal, totalPrice: round2(materialTotal + addonsTotal) };
}

export function hasPhotographerConflict(
  existing: Pick<StudioBookingRecord, "date" | "timeSlot" | "photographer" | "status">[],
  candidate: Pick<StudioBookingRecord, "date" | "timeSlot" | "photographer">,
): boolean {
  return existing.some(
    (b) =>
      b.status !== "cancelled" &&
      b.date === candidate.date &&
      b.timeSlot === candidate.timeSlot &&
      b.photographer === candidate.photographer,
  );
}

export function buildAdOrStudioDepositEntryInput(input: {
  date: string;
  desc: string;
  deposit: number;
  paymentMethod?: Exclude<TechPaymentMethod, "credit">;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  return buildPrintDepositEntryInput(input);
}

export function buildAdOrStudioDeliveryEntryInput(input: {
  date: string;
  desc: string;
  totalPrice: number;
  depositPaid: number;
  label: string;
  paymentMethod?: TechPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cur = input.cur ?? "YER";
  const method = input.paymentMethod ?? (cur === "YER" ? "cash" : "bank");
  const acc = resolveTechSettlementAcc(cur, method);
  const total = round2(Math.max(0, input.totalPrice));
  const dep = round2(Math.min(total, Math.max(0, input.depositPaid)));
  const balance = round2(total - dep);
  const lines: EntryInput["lines"] = [];
  if (dep > 0) lines.push({ acc: "2102", dr: dep, cr: 0, memo: `تسوية عربون — ${input.label}` });
  if (balance > 0) {
    lines.push({ acc, dr: balance, cr: 0, memo: input.desc, ...(method === "credit" && input.partyId ? { party: input.partyId } : {}) });
  }
  lines.push({ acc: "4101", dr: 0, cr: total, memo: input.label });
  return { date: input.date, desc: input.desc, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

export function buildAdOrStudioRefundEntryInput(input: {
  date: string;
  desc: string;
  deposit: number;
  paymentMethod?: Exclude<TechPaymentMethod, "credit">;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  return buildPrintRefundEntryInput(input);
}

// =============================================================================
// Per-Company Local Storage State (Clean Empty Defaults — No Fake Demo Data)
// =============================================================================
export interface TechOpsState {
  devices: MobileDeviceRecord[];
  repairs: MobileRepairTicket[];
  sims: TelecomSimBalance[];
  airtimeLogs: AirtimeSaleLog[];
  pcBuilds: PcBuildRecord[];
  corporateQuotes: CorporateQuoteRecord[];
  maintenanceContracts: MaintenanceContractRecord[];
  wifiBatches: WifiVoucherBatch[];
  wifiPosAccounts: WifiPosAccount[];
  wifiSettlements: WifiSettlementLog[];
  wifiSubscribers: WifiSubscriberRecord[];
  wifiExpenses: WifiExpenseRecord[];
  copierAudits: CopierAuditRecord[];
  printOrders: PrintPressOrder[];
  schoolBundles: SchoolBundleRecord[];
  adJobs: AdBannerJob[];
  studioStaff: StudioStaffRecord[];
  studioBookings: StudioBookingRecord[];
}

export const DEFAULT_TECH_STATE: TechOpsState = {
  devices: [],
  repairs: [],
  sims: [],
  airtimeLogs: [],
  pcBuilds: [],
  corporateQuotes: [],
  maintenanceContracts: [],
  wifiBatches: [],
  wifiPosAccounts: [],
  wifiSettlements: [],
  wifiSubscribers: [],
  wifiExpenses: [],
  copierAudits: [],
  printOrders: [],
  schoolBundles: [],
  adJobs: [],
  studioStaff: [],
  studioBookings: [],
};

function techKey(companyId: string): string {
  return `mizan-tech-ops:${companyId || "primary"}`;
}

export function loadTechState(companyId: string): TechOpsState {
  if (typeof window === "undefined") return DEFAULT_TECH_STATE;
  try {
    const raw = window.localStorage.getItem(techKey(companyId));
    if (!raw) return DEFAULT_TECH_STATE;
    const p = JSON.parse(raw) as Partial<TechOpsState>;
    return {
      devices: Array.isArray(p.devices) ? p.devices : [],
      repairs: Array.isArray(p.repairs) ? p.repairs : [],
      sims: Array.isArray(p.sims) ? p.sims : [],
      airtimeLogs: Array.isArray(p.airtimeLogs) ? p.airtimeLogs : [],
      pcBuilds: Array.isArray(p.pcBuilds) ? p.pcBuilds : [],
      corporateQuotes: Array.isArray(p.corporateQuotes) ? p.corporateQuotes : [],
      maintenanceContracts: Array.isArray(p.maintenanceContracts) ? p.maintenanceContracts : [],
      wifiBatches: Array.isArray(p.wifiBatches) ? p.wifiBatches : [],
      wifiPosAccounts: Array.isArray(p.wifiPosAccounts) ? p.wifiPosAccounts : [],
      wifiSettlements: Array.isArray(p.wifiSettlements) ? p.wifiSettlements : [],
      wifiSubscribers: Array.isArray(p.wifiSubscribers) ? p.wifiSubscribers : [],
      wifiExpenses: Array.isArray(p.wifiExpenses) ? p.wifiExpenses : [],
      copierAudits: Array.isArray(p.copierAudits) ? p.copierAudits : [],
      printOrders: Array.isArray(p.printOrders) ? p.printOrders : [],
      schoolBundles: Array.isArray(p.schoolBundles) ? p.schoolBundles : [],
      adJobs: Array.isArray(p.adJobs) ? p.adJobs : [],
      studioStaff: Array.isArray(p.studioStaff) ? p.studioStaff : [],
      studioBookings: Array.isArray(p.studioBookings) ? p.studioBookings : [],
    };
  } catch {
    return DEFAULT_TECH_STATE;
  }
}

export function saveTechState(companyId: string, state: TechOpsState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(techKey(companyId), JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("[mizan] Failed to persist tech-ops state:", err);
    return false;
  }
}
