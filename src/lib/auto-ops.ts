import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";

export type SettlementMethod = "cash" | "bank" | "credit";

export function settlementAccountCode(method: SettlementMethod): "1101" | "1111" | "1121" {
  if (method === "bank") return "1111";
  if (method === "credit") return "1121";
  return "1101";
}

export function addDaysISO(baseIso: string, days: number): string {
  const safeDays = Math.max(0, Math.floor(Number.isFinite(days) ? days : 0));
  const parts = baseIso.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return baseIso;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + safeDays));
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function dateDiffDays(startIso: string, endIso: string): number {
  const s = startIso.split("-").map(Number);
  const e = endIso.split("-").map(Number);
  if (s.length !== 3 || e.length !== 3) return 0;
  const ms =
    Date.UTC(e[0], e[1] - 1, e[2]) - Date.UTC(s[0], s[1] - 1, s[2]);
  return Math.max(0, Math.round(ms / 86_400_000));
}

export function isValidPhoneBasic(phone: string): boolean {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

// =============================================================================
// 1. Auto Parts & Motorcycles (محلات قطع غيار السيارات والدراجات)
// =============================================================================
export type PartOrigin = "oem_agency" | "japanese" | "korean" | "taiwan" | "aftermarket" | "used_scrap";

export const PART_ORIGIN_LABELS: Record<PartOrigin, string> = {
  oem_agency: "أصلي وكالة",
  japanese: "ياباني",
  korean: "كوري",
  taiwan: "تايلندي / تايواني",
  aftermarket: "صيني / تجاري",
  used_scrap: "مستعمل تشليح",
};

export interface AutoPartRecord {
  id: string;
  name: string;
  oemNumber: string;
  altNumber: string;
  brand?: string;
  barcode?: string;
  invItemCode?: string;
  origin: PartOrigin;
  fitmentMake: string;
  fitmentModel: string;
  yearFrom: number;
  yearTo: number;
  engine: string;
  binLocation: string;
  qty: number;
  minQty?: number;
  costPrice?: number;
  unitPrice: number; // retail price
  workshopPrice?: number;
  wholesalePrice?: number;
  warrantyMonths: number;
  altGroupKey?: string;
}

export interface PartReturnRecord {
  id: string;
  date: string;
  invoiceRef?: string;
  mechanicOrCustomer: string;
  partId?: string;
  oemNumber: string;
  partName: string;
  condition: "intact" | "opened" | "defective";
  qty: number;
  refundAmount: number;
  paymentMode?: SettlementMethod;
  restocked?: boolean;
  entryNo?: string;
  notes?: string;
}

export interface SpecialPartOrderRecord {
  id: string;
  date: string;
  customerName: string;
  phone?: string;
  vehicleInfo: string;
  partDesc: string;
  oemNumber?: string;
  depositAmount: number;
  status: "pending" | "ordered" | "arrived" | "delivered" | "cancelled";
}

export interface PartWarrantyClaimRecord {
  id: string;
  date: string;
  customerName: string;
  partName: string;
  oemNumber: string;
  saleDate: string;
  warrantyMonths: number;
  issue: string;
  status: "open" | "replaced" | "refunded" | "rejected";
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
      (p.brand ?? "").toLowerCase().includes(q) ||
      (p.barcode ?? "").toLowerCase().includes(q) ||
      p.fitmentMake.toLowerCase().includes(q) ||
      p.fitmentModel.toLowerCase().includes(q) ||
      p.engine.toLowerCase().includes(q) ||
      p.binLocation.toLowerCase().includes(q)
    );
  });
  const groupKeys = new Set(matches.filter((m) => m.altGroupKey).map((m) => m.altGroupKey!));
  const matchIds = new Set(matches.map((m) => m.id));
  const alternatives = parts.filter(
    (p) => !matchIds.has(p.id) && p.altGroupKey && groupKeys.has(p.altGroupKey),
  );
  return { matches, alternatives };
}

export function computePartMargin(costPrice: number, salePrice: number): {
  profit: number;
  marginPct: number;
} {
  const cost = Math.max(0, round2(costPrice));
  const sale = Math.max(0, round2(salePrice));
  const profit = round2(sale - cost);
  const marginPct = sale > 0 ? round2((profit / sale) * 100) : 0;
  return { profit, marginPct };
}

export function buildPartReturnEntryInput(input: {
  date: string;
  desc: string;
  refundAmount: number;
  costRestore?: number;
  paymentMode?: SettlementMethod;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const refund = round2(Math.max(0, input.refundAmount));
  const restore = round2(Math.max(0, input.costRestore ?? 0));
  const payAcc = settlementAccountCode(input.paymentMode ?? "cash");
  const lines: EntryInput["lines"] = [
    { acc: "4102", dr: refund, cr: 0, memo: input.desc },
    { acc: payAcc, dr: 0, cr: refund, memo: "رد قيمة مرتجع قطع غيار" },
  ];
  if (restore > 0) {
    lines.push({ acc: "1131", dr: restore, cr: 0, memo: "إعادة قطعة سليمة للمخزون" });
    lines.push({ acc: "5101", dr: 0, cr: restore, memo: "عكس تكلفة البضاعة المرتجعة" });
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

export function buildStarterAutoParts(cur: CurCode): AutoPartRecord[] {
  const scale = cur === "USD" ? 0.002 : cur === "SAR" ? 0.0075 : 1;
  const p = (v: number) => Math.max(1, round2(v * scale));
  return [
    {
      id: "AP-S1", name: "فحمات فرامل أمامية", oemNumber: "04465-0K240", altNumber: "D2315-K",
      brand: "Toyota Genuine", origin: "oem_agency", fitmentMake: "تويوتا", fitmentModel: "هايلكس",
      yearFrom: 2016, yearTo: 2024, engine: "2.7 / 2.8", binLocation: "ممر 2 - رف B - درج 4",
      qty: 6, minQty: 3, costPrice: p(36000), unitPrice: p(48000), workshopPrice: p(44000), wholesalePrice: p(41000),
      warrantyMonths: 6, altGroupKey: "BRK-HLX",
    },
    {
      id: "AP-S2", name: "فحمات فرامل أمامية (بديل ياباني)", oemNumber: "04465-0K240-JP", altNumber: "AN-742WK",
      brand: "Akebono", origin: "japanese", fitmentMake: "تويوتا", fitmentModel: "هايلكس",
      yearFrom: 2016, yearTo: 2024, engine: "2.7 / 2.8", binLocation: "ممر 2 - رف B - درج 5",
      qty: 14, minQty: 4, costPrice: p(18500), unitPrice: p(26500), workshopPrice: p(23500), wholesalePrice: p(21500),
      warrantyMonths: 3, altGroupKey: "BRK-HLX",
    },
    {
      id: "AP-S3", name: "فحمات فرامل أمامية (تجاري)", oemNumber: "04465-0K240-CN", altNumber: "TX-889",
      brand: "Aftermarket", origin: "aftermarket", fitmentMake: "تويوتا", fitmentModel: "هايلكس",
      yearFrom: 2016, yearTo: 2024, engine: "2.7 / 2.8", binLocation: "ممر 2 - رف C - درج 1",
      qty: 20, minQty: 5, costPrice: p(8500), unitPrice: p(13500), workshopPrice: p(11500), wholesalePrice: p(10500),
      warrantyMonths: 0, altGroupKey: "BRK-HLX",
    },
  ];
}

// =============================================================================
// 2. Auto Repair Workshops & Tire Shops (ورش صيانة السيارات والكهرباء والبناشر)
// =============================================================================
export type JobCardStage =
  | "inspecting"
  | "waiting_approval"
  | "waiting_parts"
  | "repairing"
  | "ready"
  | "delivered"
  | "cancelled";

export const JOB_STAGE_LABELS: Record<JobCardStage, string> = {
  inspecting: "قيد الفحص",
  waiting_approval: "بانتظار موافقة العميل",
  waiting_parts: "بانتظار قطع غيار",
  repairing: "قيد الإصلاح",
  ready: "جاهز للتسليم",
  delivered: "تم التسليم والمحاسبة",
  cancelled: "ملغي",
};

const JOB_STAGE_FLOW: JobCardStage[] = [
  "inspecting",
  "waiting_approval",
  "waiting_parts",
  "repairing",
  "ready",
];

/** Advances open job cards without looping delivered/cancelled back to inspecting. */
export function nextJobStage(current: JobCardStage): JobCardStage {
  if (current === "delivered" || current === "cancelled" || current === "ready") {
    return current;
  }
  const idx = JOB_STAGE_FLOW.indexOf(current);
  if (idx < 0 || idx >= JOB_STAGE_FLOW.length - 1) return "ready";
  return JOB_STAGE_FLOW[idx + 1];
}

export type JobCardLineKind = "part" | "labor" | "oil_consumable" | "external";

export interface JobCardLineItem {
  id: string;
  kind: JobCardLineKind;
  desc: string;
  qty: number;
  unitPrice: number;
  unitCost?: number;
  invItemCode?: string;
}

export interface AutoJobCardRecord {
  id: string;
  cardNo?: string;
  date: string;
  plateNo: string;
  vehicleLabel: string;
  vin: string;
  odometerKm: number;
  customerName: string;
  customerPhone?: string;
  complaint: string;
  bayName?: string;
  technicianName: string;
  intakeFuelLevel?: string;
  intakeBodyNotes?: string;
  intakeBelongings?: string;
  estimatedAmount?: number;
  customerApproved?: boolean;
  items?: JobCardLineItem[];
  partsAmount: number;
  laborAmount: number;
  externalAmount?: number;
  techCommissionPct: number;
  taxRate?: number;
  stage: JobCardStage;
  nextServiceKm?: number;
  nextServiceDate?: string;
  serviceItems?: string;
  paymentMode?: SettlementMethod;
  settledAt?: string;
  entryNo?: string;
  commPaid?: boolean;
  cancelReason?: string;
}

export function computeJobCardTotalsFromLines(lines: JobCardLineItem[]): {
  partsAmount: number;
  laborAmount: number;
  externalAmount: number;
  partsCost: number;
} {
  let partsAmount = 0;
  let laborAmount = 0;
  let externalAmount = 0;
  let partsCost = 0;
  for (const l of lines) {
    const lineTotal = round2(Math.max(0, l.qty) * Math.max(0, l.unitPrice));
    if (l.kind === "part" || l.kind === "oil_consumable") {
      partsAmount = round2(partsAmount + lineTotal);
      if (l.unitCost && l.unitCost > 0) {
        partsCost = round2(partsCost + l.qty * l.unitCost);
      }
    } else if (l.kind === "external") {
      externalAmount = round2(externalAmount + lineTotal);
    } else {
      laborAmount = round2(laborAmount + lineTotal);
    }
  }
  return { partsAmount, laborAmount, externalAmount, partsCost };
}

export function computeJobCardBilling(input: {
  partsAmount: number;
  laborAmount: number;
  externalAmount?: number;
  techCommissionPct: number;
  taxRate?: number;
}): {
  partsAmount: number;
  laborAmount: number;
  externalAmount: number;
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  techCommission: number;
} {
  const parts = Math.max(0, round2(input.partsAmount));
  const labor = Math.max(0, round2(input.laborAmount));
  const external = Math.max(0, round2(input.externalAmount ?? 0));
  const pct = Math.min(100, Math.max(0, input.techCommissionPct));
  const taxPct = Math.min(100, Math.max(0, input.taxRate ?? 0));
  const subtotal = round2(parts + labor + external);
  const taxAmount = round2((subtotal * taxPct) / 100);
  const totalAmount = round2(subtotal + taxAmount);
  return {
    partsAmount: parts,
    laborAmount: labor,
    externalAmount: external,
    subtotal,
    taxAmount,
    totalAmount,
    techCommission: round2((labor * pct) / 100),
  };
}

export function buildJobCardEntryInput(input: {
  date: string;
  desc: string;
  totalAmount: number;
  paymentMode: SettlementMethod;
  partsAmount?: number;
  laborAmount?: number;
  externalAmount?: number;
  partsCost?: number;
  taxAmount?: number;
  techCommission?: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const payAcc = settlementAccountCode(input.paymentMode);
  const hasBreakdown =
    input.partsAmount !== undefined ||
    input.laborAmount !== undefined ||
    input.externalAmount !== undefined ||
    input.taxAmount !== undefined;

  const lines: EntryInput["lines"] = [];
  if (hasBreakdown) {
    const parts = round2(Math.max(0, input.partsAmount ?? 0));
    const labor = round2(Math.max(0, input.laborAmount ?? 0));
    const ext = round2(Math.max(0, input.externalAmount ?? 0));
    const tax = round2(Math.max(0, input.taxAmount ?? 0));
    const gross = round2(parts + labor + ext + tax);
    lines.push({ acc: payAcc, dr: gross, cr: 0, memo: input.desc });
    if (parts > 0) lines.push({ acc: "4101", dr: 0, cr: parts, memo: "إيراد قطع غيار وزيوت" });
    if (labor > 0) lines.push({ acc: "4101", dr: 0, cr: labor, memo: "إيراد أجور يد ومصنعية" });
    if (ext > 0) lines.push({ acc: "4101", dr: 0, cr: ext, memo: "إيراد أعمال خارجية" });
    if (tax > 0) lines.push({ acc: "2103", dr: 0, cr: tax, memo: "ضريبة قيمة مضافة" });
  } else {
    const amt = round2(Math.max(0, input.totalAmount));
    lines.push({ acc: payAcc, dr: amt, cr: 0, memo: input.desc });
    lines.push({ acc: "4101", dr: 0, cr: amt, memo: "إيراد صيانة وقطع غيار" });
  }

  const partsCost = round2(Math.max(0, input.partsCost ?? 0));
  if (partsCost > 0) {
    lines.push({ acc: "5101", dr: partsCost, cr: 0, memo: "تكلفة قطع غيار منصرفة" });
    lines.push({ acc: "1131", dr: 0, cr: partsCost, memo: "صرف قطع غيار من المخزون" });
  }

  const comm = round2(Math.max(0, input.techCommission ?? 0));
  if (comm > 0) {
    lines.push({ acc: "5201", dr: comm, cr: 0, memo: "عمولة الفني عن المصنعية" });
    lines.push({ acc: "2102", dr: 0, cr: comm, memo: "عمولات فنيين مستحقة" });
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

export function buildTechCommissionPayoutEntryInput(input: {
  date: string;
  technicianName: string;
  amount: number;
  paymentMode: "cash" | "bank";
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: `صرف عمولات الفني: ${input.technicianName}`,
    type: "payment",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "2102", dr: amt, cr: 0, memo: `تسوية عمولات مستحقة — ${input.technicianName}` },
      { acc: settlementAccountCode(input.paymentMode), dr: 0, cr: amt, memo: `صرف عمولة فني` },
    ],
  };
}

export function computeTechCommissionSummary(jobCards: AutoJobCardRecord[]): {
  technicianName: string;
  jobsCount: number;
  totalLabor: number;
  totalCommission: number;
  unpaidCommission: number;
}[] {
  const map = new Map<string, { jobsCount: number; totalLabor: number; totalCommission: number; unpaidCommission: number }>();
  for (const jc of jobCards) {
    if (jc.stage !== "delivered") continue;
    const name = jc.technicianName.trim() || "فني غير محدد";
    const bill = computeJobCardBilling(jc);
    const cur = map.get(name) ?? { jobsCount: 0, totalLabor: 0, totalCommission: 0, unpaidCommission: 0 };
    cur.jobsCount += 1;
    cur.totalLabor = round2(cur.totalLabor + bill.laborAmount);
    cur.totalCommission = round2(cur.totalCommission + bill.techCommission);
    if (!jc.commPaid) cur.unpaidCommission = round2(cur.unpaidCommission + bill.techCommission);
    map.set(name, cur);
  }
  return Array.from(map.entries()).map(([technicianName, data]) => ({ technicianName, ...data }));
}

// =============================================================================
// 3. Car Showrooms & Rentals (معارض بيع وتأجير السيارات)
// =============================================================================
export interface VehicleAssetRecord {
  id: string;
  vin: string;
  engineNo: string;
  plateNo: string;
  makeModel: string;
  year: number;
  color: string;
  mileageKm?: number;
  customsStatus: "cleared" | "pending" | "local";
  customsDocNo?: string;
  registrationExpiry?: string;
  insuranceExpiry?: string;
  inspectionExpiry?: string;
  ownership: "owned" | "consignment";
  ownerName?: string;
  commissionPct?: number;
  purchaseCost: number;
  shippingCost: number;
  customsCost: number;
  detailingCost: number;
  askingPrice: number;
  dailyRentRate?: number;
  status: "available" | "rented" | "sold";
  purchaseEntryNo?: string;
  notes?: string;
}

export interface InstallmentItem {
  no: number;
  dueDate: string;
  amount: number;
  paidAmount: number;
  paidDate?: string;
  entryNo?: string;
}

export interface VehicleSaleContractRecord {
  id: string;
  contractNo: string;
  date: string;
  vehicleId: string;
  vehicleLabel: string;
  vin: string;
  buyerName: string;
  buyerPhone?: string;
  guarantorName?: string;
  saleType: "cash" | "installment" | "consignment";
  salePrice: number;
  tradeInVehicle?: string;
  tradeInAmount: number;
  downPayment: number;
  brokeragePct?: number;
  brokerageFee?: number;
  ownerPayout?: number;
  paymentMode: SettlementMethod;
  schedule: InstallmentItem[];
  entryNo?: string;
  notes?: string;
}

export interface RentalContractRecord {
  id: string;
  contractNo?: string;
  vehicleId?: string;
  dateOut: string;
  dueDate: string;
  vehicleLabel: string;
  plateNo: string;
  renterName: string;
  renterPhone?: string;
  renterIdNo?: string;
  period: "daily" | "weekly" | "monthly";
  ratePerPeriod: number;
  periodsCount: number;
  odometerOut: number;
  odometerIn: number;
  allowedKm: number;
  excessKmRate: number;
  fuelLevel: string;
  fuelLevelIn?: string;
  depositAmount: number;
  damageCharge?: number;
  trafficFine?: number;
  lateFee?: number;
  notes?: string;
  returned: boolean;
  returnedDate?: string;
  paymentMode?: SettlementMethod;
  depositEntryNo?: string;
  settlementEntryNo?: string;
}

export function computeVehicleLandedCost(
  v: Pick<VehicleAssetRecord, "purchaseCost" | "shippingCost" | "customsCost" | "detailingCost">,
): number {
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

export function buildInstallmentSchedule(input: {
  startDate: string;
  financedAmount: number;
  months: number;
}): InstallmentItem[] {
  const financed = round2(Math.max(0, input.financedAmount));
  if (financed <= 0) return [];
  const n = Math.max(1, Math.floor(input.months));
  const plan = computeInstallmentPlan({ totalPrice: financed, downPayment: 0, months: n });
  const items: InstallmentItem[] = [];
  for (let i = 1; i <= n; i++) {
    items.push({
      no: i,
      dueDate: addDaysISO(input.startDate, i * 30),
      amount: i === n ? plan.lastInstallment : plan.monthlyInstallment,
      paidAmount: 0,
    });
  }
  return items;
}

export function computeRentalSettlement(
  c: Pick<
    RentalContractRecord,
    | "ratePerPeriod"
    | "periodsCount"
    | "odometerOut"
    | "odometerIn"
    | "allowedKm"
    | "excessKmRate"
    | "depositAmount"
    | "damageCharge"
    | "trafficFine"
    | "lateFee"
  >,
): {
  baseRental: number;
  drivenKm: number;
  excessKm: number;
  excessCharge: number;
  extraCharges: number;
  totalCharge: number;
  refundFromDeposit: number;
  additionalDue: number;
} {
  const baseRental = round2(Math.max(0, c.ratePerPeriod) * Math.max(1, c.periodsCount));
  const drivenKm = Math.max(0, round2(c.odometerIn - c.odometerOut));
  const excessKm = Math.max(0, round2(drivenKm - Math.max(0, c.allowedKm)));
  const excessCharge = round2(excessKm * Math.max(0, c.excessKmRate));
  const extraCharges = round2(
    Math.max(0, c.damageCharge ?? 0) +
      Math.max(0, c.trafficFine ?? 0) +
      Math.max(0, c.lateFee ?? 0),
  );
  const deductions = round2(excessCharge + extraCharges);
  const totalCharge = round2(baseRental + deductions);
  const refundFromDeposit = round2(Math.max(0, c.depositAmount - deductions));
  const additionalDue = round2(Math.max(0, deductions - c.depositAmount));
  return {
    baseRental,
    drivenKm,
    excessKm,
    excessCharge,
    extraCharges,
    totalCharge,
    refundFromDeposit,
    additionalDue,
  };
}

export function hasRentalConflict(
  rentals: RentalContractRecord[],
  vehicleId: string,
  dateOut: string,
  dueDate: string,
  ignoreId?: string,
): boolean {
  if (!vehicleId) return false;
  return rentals.some((r) => {
    if (r.returned || r.id === ignoreId || r.vehicleId !== vehicleId) return false;
    return !(dueDate < r.dateOut || dateOut > r.dueDate);
  });
}

export function buildVehiclePurchaseEntryInput(input: {
  date: string;
  desc: string;
  landedCost: number;
  paymentMode: SettlementMethod;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const cost = round2(Math.max(0, input.landedCost));
  const crAcc = input.paymentMode === "credit" ? "2101" : settlementAccountCode(input.paymentMode);
  return {
    date: input.date,
    desc: input.desc,
    type: "purchase",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "1131", dr: cost, cr: 0, memo: "إضافة مركبة لمخزون المعرض بالتكلفة" },
      { acc: crAcc, dr: 0, cr: cost, memo: input.desc },
    ],
  };
}

export function buildVehicleSaleEntryInput(input: {
  date: string;
  desc: string;
  salePrice: number;
  downPayment: number;
  tradeInAmount?: number;
  costBasis?: number;
  paymentMode: "cash" | "bank";
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const sale = round2(Math.max(0, input.salePrice));
  const tradeIn = round2(Math.min(sale, Math.max(0, input.tradeInAmount ?? 0)));
  const down = round2(Math.min(sale - tradeIn, Math.max(0, input.downPayment)));
  const financed = round2(Math.max(0, sale - tradeIn - down));
  const cost = round2(Math.max(0, input.costBasis ?? 0));
  const lines: EntryInput["lines"] = [];
  if (down > 0) lines.push({ acc: settlementAccountCode(input.paymentMode), dr: down, cr: 0, memo: "مقدمة / نقدي بيع مركبة" });
  if (tradeIn > 0) lines.push({ acc: "1131", dr: tradeIn, cr: 0, memo: "سيارة مستبدلة (Trade-In)" });
  if (financed > 0) lines.push({ acc: "1121", dr: financed, cr: 0, memo: "رصيد أقساط بيع مركبة" });
  if (sale > 0) lines.push({ acc: "4101", dr: 0, cr: sale, memo: input.desc });
  if (cost > 0) {
    lines.push({ acc: "5101", dr: cost, cr: 0, memo: "تكلفة المركبة المباعة" });
    lines.push({ acc: "1131", dr: 0, cr: cost, memo: "إخراج مركبة من المخزون" });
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

export function buildConsignmentSaleEntryInput(input: {
  date: string;
  desc: string;
  salePrice: number;
  commissionPct: number;
  paymentMode: "cash" | "bank";
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const { salePrice, brokerageFee, ownerPayout } = computeConsignmentSale(input.salePrice, input.commissionPct);
  const lines: EntryInput["lines"] = [
    { acc: settlementAccountCode(input.paymentMode), dr: salePrice, cr: 0, memo: input.desc },
  ];
  if (brokerageFee > 0) lines.push({ acc: "4101", dr: 0, cr: brokerageFee, memo: "عمولة وساطة المعرض (دلالة)" });
  if (ownerPayout > 0) lines.push({ acc: "2102", dr: 0, cr: ownerPayout, memo: "أمانة مستحقة لمالك السيارة" });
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

export function buildInstallmentPaymentEntryInput(input: {
  date: string;
  desc: string;
  amount: number;
  paymentMode: "cash" | "bank";
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  return {
    date: input.date,
    desc: input.desc,
    type: "receipt",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: settlementAccountCode(input.paymentMode), dr: amt, cr: 0, memo: input.desc },
      { acc: "1121", dr: 0, cr: amt, memo: "سداد قسط سيارة" },
    ],
  };
}

export function buildRentalDepositEntryInput(input: {
  date: string;
  desc: string;
  depositAmount: number;
  paymentMode: "cash" | "bank";
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const dep = round2(Math.max(0, input.depositAmount));
  return {
    date: input.date,
    desc: input.desc,
    type: "receipt",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: settlementAccountCode(input.paymentMode), dr: dep, cr: 0, memo: "تأمين مسترد عقد تأجير" },
      { acc: "2102", dr: 0, cr: dep, memo: "التزام تأمين مستأجر" },
    ],
  };
}

export function buildRentalSettlementEntryInput(input: {
  date: string;
  desc: string;
  baseRental: number;
  excessAndExtras: number;
  depositHeld: number;
  paymentMode: SettlementMethod;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const base = round2(Math.max(0, input.baseRental));
  const extras = round2(Math.max(0, input.excessAndExtras));
  const dep = round2(Math.max(0, input.depositHeld));
  const payAcc = settlementAccountCode(input.paymentMode);
  const refund = round2(Math.max(0, dep - extras));
  const extraCashNeeded = round2(Math.max(0, extras - dep));
  const depositUsed = round2(Math.min(dep, extras));
  const totalRev = round2(base + extras);

  const lines: EntryInput["lines"] = [];
  if (depositUsed > 0) lines.push({ acc: "2102", dr: depositUsed, cr: 0, memo: "خصم كم زائد/أضرار من التأمين" });
  if (refund > 0) lines.push({ acc: "2102", dr: refund, cr: 0, memo: "إرجاع المتبقي من التأمين" });
  if (base + extraCashNeeded > 0) {
    lines.push({ acc: payAcc, dr: round2(base + extraCashNeeded), cr: 0, memo: input.desc });
  }
  if (refund > 0) {
    lines.push({ acc: input.paymentMode === "bank" ? "1111" : "1101", dr: 0, cr: refund, memo: "صرف رد تأمين مستأجر" });
  }
  if (totalRev > 0) lines.push({ acc: "4101", dr: 0, cr: totalRev, memo: "إيراد تأجير ورسوم كم/أضرار" });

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

export function buildStarterVehicles(cur: CurCode): VehicleAssetRecord[] {
  const scale = cur === "USD" ? 1 : cur === "SAR" ? 3.75 : 530;
  const p = (v: number) => round2(v * scale);
  return [
    {
      id: "VA-S1", vin: "5TFAW5F17PX091122", engineNo: "1GR-88412", plateNo: "مؤقت 2201",
      makeModel: "تويوتا لاندكروزر 2023", year: 2023, color: "أبيض لؤلؤي", mileageKm: 18500,
      customsStatus: "cleared", ownership: "owned", purchaseCost: p(48000), shippingCost: p(2200),
      customsCost: p(5800), detailingCost: p(450), askingPrice: p(61500), dailyRentRate: p(95),
      status: "available",
    },
    {
      id: "VA-S2", vin: "KMHD84LF9JU554411", engineNo: "G4FG-11290", plateNo: "2-30114",
      makeModel: "هيونداي إلنترا 2020", year: 2020, color: "فضي", mileageKm: 64200,
      customsStatus: "local", ownership: "consignment", ownerName: "عبدالله الشرعبي", commissionPct: 3,
      purchaseCost: 0, shippingCost: 0, customsCost: 0, detailingCost: 0, askingPrice: p(12500),
      dailyRentRate: p(42), status: "available",
    },
  ];
}

// =============================================================================
// 4. Transport, Shipping & Buses (مكاتب النقل والشحن والباصات)
// =============================================================================
export type WaybillStatus = "in_office" | "in_transit" | "arrived_branch" | "delivered" | "cancelled";

export const WAYBILL_STATUS_LABELS: Record<WaybillStatus, string> = {
  in_office: "في المكتب",
  in_transit: "في الطريق",
  arrived_branch: "وصل الفرع",
  delivered: "تم التسليم",
  cancelled: "ملغاة",
};

const WAYBILL_FLOW: WaybillStatus[] = ["in_office", "in_transit", "arrived_branch", "delivered"];

export function nextWaybillStatus(current: WaybillStatus): WaybillStatus {
  if (current === "delivered" || current === "cancelled") return current;
  const idx = WAYBILL_FLOW.indexOf(current);
  if (idx < 0 || idx >= WAYBILL_FLOW.length - 1) return "delivered";
  return WAYBILL_FLOW[idx + 1];
}

export interface FleetVehicleRecord {
  id: string;
  plateNo: string;
  label: string;
  kind: "bus" | "truck" | "van";
  seatsOrCapacity: string;
  defaultDriver: string;
  status: "active" | "maintenance" | "inactive";
}

export interface WaybillRecord {
  id: string;
  waybillNo: string;
  date: string;
  tripId?: string;
  senderName: string;
  senderPhone?: string;
  receiverName: string;
  receiverPhone?: string;
  fromBranch: string;
  toBranch: string;
  parcelDesc: string;
  weightKg: number;
  amount: number;
  payMode: "prepaid" | "cod";
  status: WaybillStatus;
  podNote?: string;
  deliveredAt?: string;
  entryNo?: string;
}

export interface PassengerTicketRecord {
  id: string;
  seatNo: number;
  name: string;
  phone?: string;
  idNo?: string;
  fare: number;
  paid: boolean;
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
  driverAdvance?: number;
  driverCommissionPct?: number;
  paymentMode?: SettlementMethod;
  passengers?: PassengerTicketRecord[];
  settled?: boolean;
  settledEntryNo?: string;
}

export interface BranchClearingSettlementRecord {
  id: string;
  date: string;
  branchA: string;
  branchB: string;
  amount: number;
  directionNote: string;
  entryNo?: string;
}

export function nextWaybillNo(existing: WaybillRecord[]): string {
  let maxNum = 9000;
  for (const w of existing) {
    const m = w.waybillNo.match(/(\d+)$/);
    if (m) {
      const n = Number(m[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `WB-${maxNum + 1}`;
}

export function computeTripSettlement(
  t: Pick<
    TransportTripRecord,
    | "ticketRevenue"
    | "cargoRevenue"
    | "dieselCost"
    | "tollsAndTips"
    | "roadMaintenance"
    | "driverAssistantPay"
  >,
): {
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
    if (w.status === "cancelled") continue;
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

/** Bidirectional net clearing between any pair of branches (A <-> B). */
export function computeNetBranchClearingSummary(waybills: WaybillRecord[]): {
  branchA: string;
  branchB: string;
  aOwesB: number;
  bOwesA: number;
  netAmount: number;
  debtorBranch: string;
  creditorBranch: string;
}[] {
  const map = new Map<string, { branchA: string; branchB: string; aOwesB: number; bOwesA: number }>();
  for (const w of waybills) {
    if (w.status === "cancelled" || !w.fromBranch || !w.toBranch || w.fromBranch === w.toBranch) continue;
    const [branchA, branchB] = [w.fromBranch, w.toBranch].sort((x, y) => x.localeCompare(y, "ar"));
    const key = `${branchA}|||${branchB}`;
    const cur = map.get(key) ?? { branchA, branchB, aOwesB: 0, bOwesA: 0 };
    const fromIsA = w.fromBranch === branchA;
    if (w.payMode === "prepaid") {
      // Originating branch collected cash; it owes destination branch
      if (fromIsA) cur.aOwesB = round2(cur.aOwesB + w.amount);
      else cur.bOwesA = round2(cur.bOwesA + w.amount);
    } else {
      // Destination collects COD; it owes originating branch
      if (fromIsA) cur.bOwesA = round2(cur.bOwesA + w.amount);
      else cur.aOwesB = round2(cur.aOwesB + w.amount);
    }
    map.set(key, cur);
  }
  return Array.from(map.values()).map((r) => {
    const diff = round2(r.aOwesB - r.bOwesA);
    return {
      ...r,
      netAmount: Math.abs(diff),
      debtorBranch: diff >= 0 ? r.branchA : r.branchB,
      creditorBranch: diff >= 0 ? r.branchB : r.branchA,
    };
  });
}

export function buildWaybillEntryInput(input: {
  date: string;
  desc: string;
  amount: number;
  payMode: "prepaid" | "cod";
  collectionMethod?: "cash" | "bank";
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  const drAcc = input.payMode === "prepaid" ? settlementAccountCode(input.collectionMethod ?? "cash") : "1121";
  return {
    date: input.date,
    desc: input.desc,
    type: "sales",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: drAcc, dr: amt, cr: 0, memo: input.payMode === "prepaid" ? "أجرة شحن مدفوعة مقدماً" : "ذمة تحصيل بوليصة COD" },
      { acc: "4101", dr: 0, cr: amt, memo: input.desc },
    ],
  };
}

export function buildBranchClearingEntryInput(input: {
  date: string;
  debtorBranch: string;
  creditorBranch: string;
  amount: number;
  direction: "pay" | "receive";
  paymentMode: "cash" | "bank";
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.amount));
  const cashAcc = settlementAccountCode(input.paymentMode);
  const desc = `تسوية مقاصة فروع: ${input.debtorBranch} ← ${input.creditorBranch}`;
  return {
    date: input.date,
    desc,
    type: input.direction === "pay" ? "payment" : "receipt",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines:
      input.direction === "pay"
        ? [
            { acc: "2102", dr: amt, cr: 0, memo: desc },
            { acc: cashAcc, dr: 0, cr: amt, memo: "سداد مقاصة فرع" },
          ]
        : [
            { acc: cashAcc, dr: amt, cr: 0, memo: "تحصيل مقاصة فرع" },
            { acc: "1121", dr: 0, cr: amt, memo: desc },
          ],
  };
}

export function buildTripSettlementEntryInput(input: {
  date: string;
  desc: string;
  totalRevenue: number;
  totalExpenses: number;
  driverAssistantPay?: number;
  paymentMode?: SettlementMethod;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const rev = round2(Math.max(0, input.totalRevenue));
  const exp = round2(Math.max(0, input.totalExpenses));
  const driverPay = round2(Math.min(exp, Math.max(0, input.driverAssistantPay ?? 0)));
  const transportExp = round2(Math.max(0, exp - driverPay));
  const netCash = round2(rev - exp);
  const cashAcc = settlementAccountCode(input.paymentMode ?? "cash");
  const lines: EntryInput["lines"] = [];
  if (netCash > 0) {
    lines.push({ acc: cashAcc, dr: netCash, cr: 0, memo: "صافي تصفية الرحلة" });
  } else if (netCash < 0) {
    const coverAcc = input.paymentMode === "bank" ? "1111" : "1101";
    lines.push({ acc: coverAcc, dr: 0, cr: round2(Math.abs(netCash)), memo: "عجز نقدية تغطية مصاريف الرحلة" });
  }
  if (transportExp > 0) lines.push({ acc: "5204", dr: transportExp, cr: 0, memo: "ديزل ونقاط وصيانة طريق" });
  if (driverPay > 0) lines.push({ acc: "5201", dr: driverPay, cr: 0, memo: "أجور وعمولات السائق والمعاون" });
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
// Per-Company Local Storage State (Clean Empty Defaults — Zero Forced Fake Data)
// =============================================================================
export interface AutoOpsState {
  parts: AutoPartRecord[];
  partReturns: PartReturnRecord[];
  specialOrders: SpecialPartOrderRecord[];
  warrantyClaims: PartWarrantyClaimRecord[];
  jobCards: AutoJobCardRecord[];
  vehicles: VehicleAssetRecord[];
  saleContracts: VehicleSaleContractRecord[];
  rentals: RentalContractRecord[];
  fleet: FleetVehicleRecord[];
  waybills: WaybillRecord[];
  trips: TransportTripRecord[];
  clearingSettlements: BranchClearingSettlementRecord[];
}

export const DEFAULT_AUTO_STATE: AutoOpsState = {
  parts: [],
  partReturns: [],
  specialOrders: [],
  warrantyClaims: [],
  jobCards: [],
  vehicles: [],
  saleContracts: [],
  rentals: [],
  fleet: [],
  waybills: [],
  trips: [],
  clearingSettlements: [],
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
      parts: Array.isArray(p.parts) ? p.parts : [],
      partReturns: Array.isArray(p.partReturns) ? p.partReturns : [],
      specialOrders: Array.isArray(p.specialOrders) ? p.specialOrders : [],
      warrantyClaims: Array.isArray(p.warrantyClaims) ? p.warrantyClaims : [],
      jobCards: Array.isArray(p.jobCards) ? p.jobCards : [],
      vehicles: Array.isArray(p.vehicles) ? p.vehicles : [],
      saleContracts: Array.isArray(p.saleContracts) ? p.saleContracts : [],
      rentals: Array.isArray(p.rentals) ? p.rentals : [],
      fleet: Array.isArray(p.fleet) ? p.fleet : [],
      waybills: Array.isArray(p.waybills) ? p.waybills : [],
      trips: Array.isArray(p.trips) ? p.trips : [],
      clearingSettlements: Array.isArray(p.clearingSettlements) ? p.clearingSettlements : [],
    };
  } catch {
    return DEFAULT_AUTO_STATE;
  }
}

export function saveAutoState(companyId: string, state: AutoOpsState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(autoKey(companyId), JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("[mizan] Failed to persist auto-ops state:", err);
    return false;
  }
}
