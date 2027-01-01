import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";

// =============================================================================
// Shared helpers
// =============================================================================
export type FashionPaymentMethod = "cash" | "bank" | "credit";

export function resolveFashionSettlementAcc(cur: CurCode, method: FashionPaymentMethod): string {
  if (method === "credit") return "1121";
  if (cur === "SAR") return "1112";
  if (cur === "USD") return "1113";
  return method === "bank" ? "1111" : "1101";
}

function makeUniqueSuffix(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

/** Generate a valid 13-digit EAN-13 barcode string from a 12-digit numeric body. */
export function computeEan13CheckDigit(digits12: string): string {
  const clean = digits12.replace(/\D/g, "").slice(0, 12).padEnd(12, "0");
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = Number(clean[i]);
    sum += i % 2 === 0 ? d : d * 3;
  }
  const check = (10 - (sum % 10)) % 10;
  return `${clean}${check}`;
}

function numericModelHash(modelCode: string): string {
  const clean = modelCode.trim().toUpperCase();
  let h = 0;
  for (let i = 0; i < clean.length; i++) {
    h = (h * 31 + clean.charCodeAt(i)) % 10000;
  }
  return String(h).padStart(4, "0");
}

// =============================================================================
// 1. Clothing, Shoes & Bags (محلات الملابس والأحذية والشنط)
// =============================================================================
export type FashionSeason = "summer" | "winter" | "eid" | "school" | "all_season";

export const SEASON_LABELS: Record<FashionSeason, string> = {
  summer: "صيفي",
  winter: "شتوي",
  eid: "عيد",
  school: "مدارس",
  all_season: "طوال العام",
};

export interface FashionVariantRecord {
  id: string;
  modelCode: string;
  modelName: string;
  season: FashionSeason;
  size: string;
  color: string;
  sku: string;
  barcode: string;
  qty: number;
  soldQty: number;
  price: number;
  costPrice?: number;
  reorderLevel?: number;
  supplier?: string;
  daysInStock: number;
}

export interface FashionExchangeRecord {
  id: string;
  date: string;
  origInvoiceNo: string;
  daysSincePurchase: number;
  returnedLabel: string;
  returnedAmount: number;
  replacementLabel: string;
  replacementAmount: number;
  netDifference: number; // >0 customer pays, <0 refund customer
  paymentMethod?: FashionPaymentMethod;
  entryNo?: string;
}

export function computeNextBarcodeSeq(variants: FashionVariantRecord[], base = 10001): number {
  let maxSeq = base - 1;
  for (const v of variants) {
    const digits = v.barcode.replace(/\D/g, "");
    if (digits.length >= 12) {
      const seqPart = Number(digits.slice(7, 12));
      if (Number.isFinite(seqPart) && seqPart > maxSeq) maxSeq = seqPart;
    }
  }
  return maxSeq + 1;
}

export function generateVariantMatrix(input: {
  modelCode: string;
  modelName: string;
  season: FashionSeason;
  sizes: string[];
  colors: string[];
  basePrice: number;
  costPrice?: number;
  reorderLevel?: number;
  supplier?: string;
  initialQtyPerVariant: number;
  startBarcodeSeq?: number;
}): FashionVariantRecord[] {
  const cleanCode = input.modelCode.trim().toUpperCase() || "MOD";
  const sizes = input.sizes.map((s) => s.trim()).filter(Boolean);
  const colors = input.colors.map((c) => c.trim()).filter(Boolean);
  const hash4 = numericModelHash(cleanCode);
  let seq = input.startBarcodeSeq ?? 10001;
  const out: FashionVariantRecord[] = [];
  for (const size of sizes) {
    for (const color of colors) {
      const seqNum = seq++;
      const seq5 = String(seqNum).slice(-5).padStart(5, "0");
      const sku = `${cleanCode}-${size.toUpperCase()}-${seq5}`;
      const barcode = computeEan13CheckDigit(`209${hash4}${seq5}`);
      out.push({
        id: `FV-${seq5}-${makeUniqueSuffix()}`,
        modelCode: cleanCode,
        modelName: input.modelName.trim() || "موديل جديد",
        season: input.season,
        size,
        color,
        sku,
        barcode,
        qty: Math.max(0, Math.floor(input.initialQtyPerVariant)),
        soldQty: 0,
        price: round2(Math.max(0, input.basePrice)),
        costPrice: input.costPrice !== undefined ? round2(Math.max(0, input.costPrice)) : undefined,
        reorderLevel: input.reorderLevel !== undefined ? Math.max(0, Math.floor(input.reorderLevel)) : 2,
        supplier: input.supplier?.trim() || undefined,
        daysInStock: 0,
      });
    }
  }
  return out;
}

export function applySeasonDiscount(
  variants: FashionVariantRecord[],
  season: FashionSeason,
  discountPct: number,
): FashionVariantRecord[] {
  const pct = Math.min(90, Math.max(0, discountPct));
  return variants.map((v) =>
    v.season === season ? { ...v, price: round2(v.price * (1 - pct / 100)) } : v,
  );
}

export function computeFashionExchange(input: {
  returnedAmount: number;
  replacementAmount: number;
  daysSincePurchase: number;
  maxExchangeDays: number;
}): { eligible: boolean; netDifference: number; direction: "charge" | "refund" | "even" } {
  const eligible = input.daysSincePurchase <= input.maxExchangeDays && input.daysSincePurchase >= 0;
  const netDifference = round2(input.replacementAmount - input.returnedAmount);
  const direction = netDifference > 0 ? "charge" : netDifference < 0 ? "refund" : "even";
  return { eligible, netDifference, direction };
}

export function findStagnantAndLowVariants(
  variants: FashionVariantRecord[],
  stagnantDays = 45,
  defaultLowQtyThreshold = 2,
): { stagnant: FashionVariantRecord[]; lowSizes: FashionVariantRecord[] } {
  return {
    stagnant: variants.filter((v) => v.qty > 0 && v.daysInStock >= stagnantDays && v.soldQty <= 2),
    lowSizes: variants.filter((v) => v.qty <= (v.reorderLevel ?? defaultLowQtyThreshold)),
  };
}

export function buildFashionExchangeEntryInput(input: {
  date: string;
  desc: string;
  netDifference: number;
  costDelta?: number; // replacementCost - returnedCost
  paymentMethod?: FashionPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const diff = round2(input.netDifference);
  const costDelta = round2(input.costDelta ?? 0);
  if (diff === 0 && costDelta === 0) return null;
  const cur: CurCode = input.cur ?? "YER";
  const method: FashionPaymentMethod = input.paymentMethod ?? "cash";
  const settleAcc = resolveFashionSettlementAcc(cur, method);
  const lines: EntryInput["lines"] = [];

  if (diff > 0) {
    lines.push({
      acc: settleAcc,
      dr: diff,
      cr: 0,
      ...(settleAcc === "1121" && input.partyId ? { party: input.partyId } : {}),
      memo: "فرق استبدال محصل من العميل",
    });
    lines.push({ acc: "4101", dr: 0, cr: diff, memo: input.desc });
  } else if (diff < 0) {
    const abs = Math.abs(diff);
    lines.push({ acc: "4102", dr: abs, cr: 0, memo: "فرق استبدال مرتجع للعميل" });
    lines.push({
      acc: settleAcc,
      dr: 0,
      cr: abs,
      ...(settleAcc === "1121" && input.partyId ? { party: input.partyId } : {}),
      memo: input.desc,
    });
  }

  if (costDelta > 0) {
    lines.push({ acc: "5101", dr: costDelta, cr: 0, memo: "فرق تكلفة استبدال بالزيادة" });
    lines.push({ acc: "1131", dr: 0, cr: costDelta, memo: "صرف فرق مخزون استبدال" });
  } else if (costDelta < 0) {
    const absCost = Math.abs(costDelta);
    lines.push({ acc: "1131", dr: absCost, cr: 0, memo: "رد فرق مخزون استبدال" });
    lines.push({ acc: "5101", dr: 0, cr: absCost, memo: "تخفيض تكلفة المبيعات" });
  }

  return {
    date: input.date,
    desc: input.desc,
    type: diff > 0 ? "sales" : diff < 0 ? "return" : "manual",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines,
  };
}

// =============================================================================
// 2. Fabrics & Textiles (محلات الأقمشة والمنسوجات)
// =============================================================================
export const YARDS_TO_METERS = 0.9144;

export function convertMetersToYards(meters: number): number {
  return round2(Math.max(0, meters) / YARDS_TO_METERS);
}

export function convertYardsToMeters(yards: number): number {
  return round2(Math.max(0, yards) * YARDS_TO_METERS);
}

export interface FabricRollRecord {
  id: string;
  name: string;
  lotNo: string;
  color: string;
  widthType: "single" | "double";
  origin: string;
  material: string;
  unit: "meter" | "yard";
  initialLength: number;
  remainingLength: number;
  pricePerUnit: number;
  costPerUnit: number;
}

export interface FabricCutRecord {
  id: string;
  date: string;
  rollId: string;
  fabricName: string;
  lotNo: string;
  length: number;
  unit: "meter" | "yard";
  saleAmount: number;
  paymentMethod: FashionPaymentMethod;
  entryNo?: string;
}

export interface FabricRemnantRecord {
  id: string;
  date: string;
  sourceRollId: string;
  fabricName: string;
  lotNo: string;
  length: number;
  unit: "meter" | "yard";
  normalValue: number;
  discountedPrice: number;
  costValue?: number;
  lossValue: number;
  sold?: boolean;
  soldDate?: string;
  soldAmount?: number;
}

export function cutFromFabricRoll(
  roll: FabricRollRecord,
  cutLength: number,
): { ok: boolean; remaining: number; saleAmount: number; error?: string } {
  const len = round2(cutLength);
  if (len <= 0) return { ok: false, remaining: roll.remainingLength, saleAmount: 0, error: "أدخل طولاً صحيحاً" };
  if (len > roll.remainingLength) {
    return { ok: false, remaining: roll.remainingLength, saleAmount: 0, error: "الطول المطلوب أكبر من رصيد الطاقة" };
  }
  return {
    ok: true,
    remaining: round2(roll.remainingLength - len),
    saleAmount: round2(len * roll.pricePerUnit),
  };
}

export function convertRollTailToRemnant(
  roll: FabricRollRecord,
  discountPct: number,
  date: string,
): FabricRemnantRecord {
  const pct = Math.min(90, Math.max(0, discountPct));
  const length = round2(roll.remainingLength);
  const normalValue = round2(length * roll.pricePerUnit);
  const costValue = round2(length * roll.costPerUnit);
  const discountedPrice = round2(normalValue * (1 - pct / 100));
  const lossValue = round2(Math.max(0, costValue - discountedPrice));
  return {
    id: `REM-${makeUniqueSuffix()}`,
    date,
    sourceRollId: roll.id,
    fabricName: roll.name,
    lotNo: roll.lotNo,
    length,
    unit: roll.unit,
    normalValue,
    discountedPrice,
    costValue,
    lossValue,
    sold: false,
  };
}

export function buildFabricSaleEntryInput(input: {
  date: string;
  desc: string;
  saleAmount: number;
  costAmount: number;
  taxRate?: number;
  paymentMethod?: FashionPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const sale = round2(Math.max(0, input.saleAmount));
  const cost = round2(Math.max(0, input.costAmount));
  const taxPct = Math.max(0, Math.min(50, Number(input.taxRate) || 0));
  const taxAmt = taxPct > 0 ? round2((sale * taxPct) / 100) : 0;
  const totalWithTax = round2(sale + taxAmt);
  const cur: CurCode = input.cur ?? "YER";
  const settleAcc = resolveFashionSettlementAcc(cur, input.paymentMethod ?? "cash");

  const lines: EntryInput["lines"] = [
    {
      acc: settleAcc,
      dr: totalWithTax,
      cr: 0,
      ...(settleAcc === "1121" && input.partyId ? { party: input.partyId } : {}),
      memo: input.desc,
    },
    { acc: "4101", dr: 0, cr: sale, memo: "مبيعات أقمشة بالمتر/الياردة" },
  ];
  if (taxAmt > 0) {
    lines.push({ acc: "2103", dr: 0, cr: taxAmt, memo: `ضريبة قيمة مضافة (${taxPct}%)` });
  }
  if (cost > 0) {
    lines.push({ acc: "5101", dr: cost, cr: 0, memo: "تكلفة القماش المباع" });
    lines.push({ acc: "1131", dr: 0, cr: cost, memo: "صرف من طاقة القماش" });
  }
  return { date: input.date, desc: input.desc, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

export function buildFabricRemnantWriteDownEntryInput(input: {
  date: string;
  fabricName: string;
  lotNo: string;
  lossValue: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const loss = round2(Math.max(0, input.lossValue));
  if (loss <= 0) return null;
  return {
    date: input.date,
    desc: `تخفيض قيمة فضلة قماش: ${input.fabricName} (${input.lotNo})`,
    type: "manual",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "5210", dr: loss, cr: 0, memo: "خسائر تحويل قصاصات/فضلات قماش" },
      { acc: "1131", dr: 0, cr: loss, memo: `تخفيض مخزون طاقة ${input.lotNo}` },
    ],
  };
}

// =============================================================================
// 3. Tailoring & Bespoke (محلات الخياطة والتفصيل)
// =============================================================================
export type TailoringStage =
  | "cut"
  | "tailor"
  | "embroidery"
  | "fitting"
  | "ironing"
  | "ready"
  | "delivered"
  | "cancelled";

export const TAILORING_STAGE_LABELS: Record<TailoringStage, string> = {
  cut: "تم القص",
  tailor: "عند الخياط",
  embroidery: "عند التطريز",
  fitting: "بروفة قياس",
  ironing: "في الكي",
  ready: "جاهز للاستلام",
  delivered: "تم التسليم",
  cancelled: "ملغى",
};

export const TAILORING_STAGE_ORDER: TailoringStage[] = [
  "cut",
  "tailor",
  "embroidery",
  "fitting",
  "ironing",
  "ready",
  "delivered",
  "cancelled",
];

export interface TailoringMeasurementProfile {
  id: string;
  customerName: string;
  phone: string;
  garmentType: "ثوب رجالي" | "بدلة" | "عباية" | "فستان" | "تعديل";
  lengthCm: number;
  shoulderCm: number;
  sleeveCm: number;
  chestCm: number;
  neckCm: number;
  collarType: string;
  pocketStyle: string;
  cuffType: string;
  embroideryNotes: string;
}

export interface TailoringJobTicket {
  id: string;
  ticketNo: string;
  ticketKind?: "bespoke" | "alteration";
  date: string;
  dueDate: string;
  customerName: string;
  phone: string;
  fabricLot: string;
  fabricRollId?: string;
  fabricMetersUsed?: number;
  garmentType: string;
  tailorName: string;
  pieceWage: number;
  totalPrice: number;
  depositPaid: number;
  depositEntryNo?: string;
  deliveryEntryNo?: string;
  measurementId?: string;
  notes?: string;
  stage: TailoringStage;
  wageSettled: boolean;
}

export function computeTicketBalance(totalPrice: number, depositPaid: number): number {
  return round2(Math.max(0, totalPrice - depositPaid));
}

export function buildTailoringWhatsAppMessage(ticket: TailoringJobTicket): string {
  const balance = computeTicketBalance(ticket.totalPrice, ticket.depositPaid);
  return `مرحباً ${ticket.customerName}، طلبكم رقم ${ticket.ticketNo} (${ticket.garmentType}) ${TAILORING_STAGE_LABELS[ticket.stage]}. المتبقي عند الاستلام: ${balance.toLocaleString("en-US")}. أهلاً بكم!`;
}

export function buildTailoringWhatsAppUrl(ticket: TailoringJobTicket, countryCode = "967"): string {
  const raw = ticket.phone.replace(/\D/g, "");
  const cleanCode = countryCode.replace(/\D/g, "") || "967";
  const full = raw.startsWith(cleanCode) ? raw : raw.startsWith("0") ? `${cleanCode}${raw.slice(1)}` : `${cleanCode}${raw}`;
  const text = encodeURIComponent(buildTailoringWhatsAppMessage(ticket));
  return raw ? `https://wa.me/${full}?text=${text}` : `https://wa.me/?text=${text}`;
}

export function sumUnsettledTailorWages(tickets: TailoringJobTicket[]): { tailorName: string; count: number; totalWage: number }[] {
  const map = new Map<string, { count: number; totalWage: number }>();
  for (const t of tickets) {
    if (t.wageSettled || (t.stage !== "ready" && t.stage !== "delivered")) continue;
    const prev = map.get(t.tailorName) ?? { count: 0, totalWage: 0 };
    map.set(t.tailorName, { count: prev.count + 1, totalWage: round2(prev.totalWage + t.pieceWage) });
  }
  return Array.from(map.entries()).map(([tailorName, v]) => ({ tailorName, ...v }));
}

export function buildTailoringDepositEntryInput(input: {
  date: string;
  ticketNo: string;
  customerName: string;
  depositAmount: number;
  paymentMethod?: "cash" | "bank";
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const amt = round2(Math.max(0, input.depositAmount));
  if (amt <= 0) return null;
  const cur: CurCode = input.cur ?? "YER";
  const settleAcc = resolveFashionSettlementAcc(cur, input.paymentMethod ?? "cash");
  return {
    date: input.date,
    desc: `عربون تفصيل تذكرة ${input.ticketNo} — ${input.customerName}`,
    type: "receipt",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: settleAcc, dr: amt, cr: 0, memo: `تحصيل عربون تذكرة ${input.ticketNo}` },
      { acc: "2102", dr: 0, cr: amt, memo: `أمانات / عربون عميل ${input.customerName}` },
    ],
  };
}

export function buildTailoringDeliveryEntryInput(input: {
  date: string;
  ticketNo: string;
  customerName: string;
  totalPrice: number;
  depositPaid: number;
  paymentMethod?: FashionPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const total = round2(Math.max(0, input.totalPrice));
  const deposit = round2(Math.min(total, Math.max(0, input.depositPaid)));
  const remaining = round2(total - deposit);
  if (total <= 0) return null;
  const cur: CurCode = input.cur ?? "YER";
  const settleAcc = resolveFashionSettlementAcc(cur, input.paymentMethod ?? "cash");
  const lines: EntryInput["lines"] = [];
  if (deposit > 0) {
    lines.push({ acc: "2102", dr: deposit, cr: 0, memo: `تسوية عربون تذكرة ${input.ticketNo}` });
  }
  if (remaining > 0) {
    lines.push({
      acc: settleAcc,
      dr: remaining,
      cr: 0,
      ...(settleAcc === "1121" && input.partyId ? { party: input.partyId } : {}),
      memo: `تحصيل متبقي تذكرة ${input.ticketNo}`,
    });
  }
  lines.push({ acc: "4101", dr: 0, cr: total, memo: `إيراد تفصيل تذكرة ${input.ticketNo} — ${input.customerName}` });
  return {
    date: input.date,
    desc: `تسليم وإقفال تذكرة تفصيل ${input.ticketNo} — ${input.customerName}`,
    type: "sales",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines,
  };
}

export function buildTailoringRefundEntryInput(input: {
  date: string;
  ticketNo: string;
  customerName: string;
  depositAmount: number;
  paymentMethod?: "cash" | "bank";
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const amt = round2(Math.max(0, input.depositAmount));
  if (amt <= 0) return null;
  const cur: CurCode = input.cur ?? "YER";
  const settleAcc = resolveFashionSettlementAcc(cur, input.paymentMethod ?? "cash");
  return {
    date: input.date,
    desc: `رد عربون تذكرة ملغاة ${input.ticketNo} — ${input.customerName}`,
    type: "payment",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "2102", dr: amt, cr: 0, memo: `إقفال عربون تذكرة ملغاة ${input.ticketNo}` },
      { acc: settleAcc, dr: 0, cr: amt, memo: `صرف رد عربون للعميل ${input.customerName}` },
    ],
  };
}

export function buildTailorWageEntryInput(input: {
  date: string;
  tailorName: string;
  totalWage: number;
  count: number;
  paymentMethod?: "cash" | "bank";
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const wage = round2(Math.max(0, input.totalWage));
  const cur: CurCode = input.cur ?? "YER";
  const settleAcc = resolveFashionSettlementAcc(cur, input.paymentMethod ?? "cash");
  return {
    date: input.date,
    desc: `تصفية أجور الخياط ${input.tailorName} (${input.count} قطع)`,
    type: "payment",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "5201", dr: wage, cr: 0, memo: `أجور خياطة بالقطعة - ${input.tailorName}` },
      { acc: settleAcc, dr: 0, cr: wage, memo: "صرف مستحقات الخياط" },
    ],
  };
}

// =============================================================================
// 4. Perfumes & Cosmetics (محلات العطور ومستحضرات التجميل)
// =============================================================================
export const PERFUME_SIZE_PRESETS: { label: string; ml: number }[] = [
  { label: "ربع تولة", ml: 3 },
  { label: "نصف تولة", ml: 6 },
  { label: "تولة", ml: 12 },
  { label: "30 مل", ml: 30 },
  { label: "50 مل", ml: 50 },
  { label: "100 مل", ml: 100 },
];

export interface PerfumeRawMaterial {
  id: string;
  name: string;
  kind: "oil" | "alcohol" | "bottle" | "box";
  unit: "ml" | "pcs";
  qtyOnHand: number;
  unitCost: number;
}

export interface PerfumeBlendProfile {
  id: string;
  date?: string;
  customerName: string;
  blendName: string;
  sizeMl: number;
  oilPct: number;
  oilName: string;
  totalCost?: number;
  salePrice: number;
  paymentMethod?: FashionPaymentMethod;
  entryNo?: string;
}

export interface CosmeticBatchItem {
  id: string;
  name: string;
  brand: string;
  shade: string;
  batchCode: string;
  expiryDate: string;
  qty: number;
  unitCost: number;
  unitPrice: number;
}

export interface PerfumeTesterRecord {
  id: string;
  date: string;
  itemName: string;
  qty: number;
  costAmount: number;
  note: string;
  entryNo?: string;
}

export function getCosmeticExpiryStatus(
  expiryDate: string,
  todayISO: string,
  soonDays = 90,
): { status: "expired" | "soon" | "ok"; daysLeft: number } {
  const expMs = Date.parse(`${expiryDate}T00:00:00Z`);
  const nowMs = Date.parse(`${todayISO}T00:00:00Z`);
  if (!Number.isFinite(expMs) || !Number.isFinite(nowMs)) return { status: "ok", daysLeft: 999 };
  const daysLeft = Math.ceil((expMs - nowMs) / 86_400_000);
  if (daysLeft < 0) return { status: "expired", daysLeft };
  if (daysLeft <= soonDays) return { status: "soon", daysLeft };
  return { status: "ok", daysLeft };
}

export function sortBatchesFEFO(batches: CosmeticBatchItem[]): CosmeticBatchItem[] {
  return [...batches].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));
}

export function computePerfumeCompoundCost(input: {
  sizeMl: number;
  oilPct: number;
  oilCostPerMl: number;
  alcoholCostPerMl: number;
  bottleCost: number;
  boxCost: number;
}): { oilMl: number; alcoholMl: number; totalCost: number } {
  const size = Math.max(0, input.sizeMl);
  const pct = Math.min(100, Math.max(0, input.oilPct));
  const oilMl = round2((size * pct) / 100);
  const alcoholMl = round2(size - oilMl);
  const totalCost = round2(
    oilMl * Math.max(0, input.oilCostPerMl) +
      alcoholMl * Math.max(0, input.alcoholCostPerMl) +
      Math.max(0, input.bottleCost) +
      Math.max(0, input.boxCost),
  );
  return { oilMl, alcoholMl, totalCost };
}

export function buildPerfumeBlendSaleEntryInput(input: {
  date: string;
  desc: string;
  salePrice: number;
  totalCost: number;
  paymentMethod?: FashionPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const sale = round2(Math.max(0, input.salePrice));
  const cost = round2(Math.max(0, input.totalCost));
  const cur: CurCode = input.cur ?? "YER";
  const settleAcc = resolveFashionSettlementAcc(cur, input.paymentMethod ?? "cash");
  const lines: EntryInput["lines"] = [];
  if (sale > 0) {
    lines.push({
      acc: settleAcc,
      dr: sale,
      cr: 0,
      ...(settleAcc === "1121" && input.partyId ? { party: input.partyId } : {}),
      memo: input.desc,
    });
    lines.push({ acc: "4101", dr: 0, cr: sale, memo: "مبيعات تركيب عطور مخصصة" });
  }
  if (cost > 0) {
    lines.push({ acc: "5101", dr: cost, cr: 0, memo: "تكلفة مواد تركيب عطر" });
    lines.push({ acc: "1131", dr: 0, cr: cost, memo: "صرف زيوت وكحول وزجاجة وعلبة" });
  }
  return { date: input.date, desc: input.desc, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

export function buildCosmeticSaleEntryInput(input: {
  date: string;
  desc: string;
  saleAmount: number;
  costAmount: number;
  paymentMethod?: FashionPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const sale = round2(Math.max(0, input.saleAmount));
  const cost = round2(Math.max(0, input.costAmount));
  const cur: CurCode = input.cur ?? "YER";
  const settleAcc = resolveFashionSettlementAcc(cur, input.paymentMethod ?? "cash");
  const lines: EntryInput["lines"] = [
    {
      acc: settleAcc,
      dr: sale,
      cr: 0,
      ...(settleAcc === "1121" && input.partyId ? { party: input.partyId } : {}),
      memo: input.desc,
    },
    { acc: "4101", dr: 0, cr: sale, memo: "مبيعات مستحضرات تجميل" },
  ];
  if (cost > 0) {
    lines.push({ acc: "5101", dr: cost, cr: 0, memo: "تكلفة مستحضر مباع" });
    lines.push({ acc: "1131", dr: 0, cr: cost, memo: "صرف من دفعة مستحضرات" });
  }
  return { date: input.date, desc: input.desc, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

export function buildTesterExpenseEntryInput(input: {
  date: string;
  itemName: string;
  costAmount: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.costAmount));
  return {
    date: input.date,
    desc: `سند تستر (عينة تجربة): ${input.itemName}`,
    type: "manual",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "5205", dr: amt, cr: 0, memo: "مصروف تسويقي - عينات تجربة" },
      { acc: "1131", dr: 0, cr: amt, memo: `سحب عينة تستر من المخزون - ${input.itemName}` },
    ],
  };
}

// =============================================================================
// 5. Gold & Jewelry (محلات الذهب والمجوهرات)
// =============================================================================
export type GoldKarat = 24 | 22 | 21 | 18 | 14;

export const GOLD_KARATS: GoldKarat[] = [24, 22, 21, 18, 14];

export interface GoldPriceBoard {
  updatedAt: string;
  price24: number;
  price22?: number;
  price21: number;
  price18: number;
  price14?: number;
  scrapBuyPct?: number; // e.g., 96%
}

export interface GoldPieceRecord {
  id: string;
  tagNo: string;
  name: string;
  category: "خاتم" | "طقم" | "غويشة" | "سبيكة" | "سلسال" | "أخرى";
  karat: GoldKarat;
  grossWeightGrams?: number;
  stoneWeightGrams?: number;
  weightGrams: number; // net gold weight (3-decimal precision)
  makingFeeMode: "per_gram" | "flat" | "percent";
  makingFeeValue: number;
  wastagePct?: number; // نسبة الجرتي / الهالك %
  costPrice?: number;
  inStock: boolean;
  soldDate?: string;
  soldEntryNo?: string;
}

export interface GoldScrapVaultRecord {
  id: string;
  date: string;
  customerName: string;
  karat: GoldKarat;
  grossWeight: number;
  stoneDeduction: number;
  netWeight: number;
  buyPricePerGram: number;
  scrapValue: number;
  newPiecePrice: number;
  netPayableByCustomer: number; // >0 customer pays, <0 shop pays customer
  paymentMethod?: FashionPaymentMethod;
  entryNo?: string;
  melted?: boolean;
  meltedDate?: string;
}

export interface GoldKarigarLedgerRecord {
  id: string;
  date: string;
  partyName: string;
  direction: "we_owe" | "they_owe";
  karat: GoldKarat;
  weightGrams: number;
  eq21g: number;
  note: string;
}

export interface GoldRepairOrderRecord {
  id: string;
  date: string;
  customerName: string;
  phone: string;
  description: string;
  weightGrams: number;
  feeEstimate: number;
  status: "received" | "in_workshop" | "ready" | "delivered";
}

export function deriveKaratPricesFrom21k(price21: number): {
  price24: number;
  price22: number;
  price21: number;
  price18: number;
  price14: number;
} {
  const base = Math.max(0, price21);
  return {
    price24: round2((base * 24) / 21),
    price22: round2((base * 22) / 21),
    price21: round2(base),
    price18: round2((base * 18) / 21),
    price14: round2((base * 14) / 21),
  };
}

export function getKaratUnitPrice(board: GoldPriceBoard, karat: GoldKarat): number {
  if (karat === 24) return board.price24;
  if (karat === 22) return board.price22 ?? round2((board.price21 * 22) / 21);
  if (karat === 21) return board.price21;
  if (karat === 18) return board.price18;
  return board.price14 ?? round2((board.price21 * 14) / 21);
}

export function computeGoldPieceLivePrice(
  piece: GoldPieceRecord,
  board: GoldPriceBoard,
  opts: { taxRate?: number; bullionVatExempt?: boolean } = {},
): {
  netWeight: number;
  metalValue: number;
  wastageValue: number;
  makingValue: number;
  vatAmount: number;
  totalPrice: number;
} {
  const gramPrice = getKaratUnitPrice(board, piece.karat);
  const netWeight =
    piece.grossWeightGrams !== undefined && piece.stoneWeightGrams !== undefined
      ? Math.round(Math.max(0, piece.grossWeightGrams - piece.stoneWeightGrams) * 1000) / 1000
      : Math.max(0, piece.weightGrams);
  const metalValue = round2(netWeight * gramPrice);
  const wastagePct = Math.max(0, Math.min(50, piece.wastagePct ?? 0));
  const wastageValue = wastagePct > 0 ? round2((metalValue * wastagePct) / 100) : 0;
  const makingValue = round2(
    piece.makingFeeMode === "per_gram"
      ? netWeight * piece.makingFeeValue
      : piece.makingFeeMode === "percent"
        ? (metalValue * Math.max(0, piece.makingFeeValue)) / 100
        : piece.makingFeeValue,
  );
  const subtotal = round2(metalValue + wastageValue + makingValue);
  const taxPct = Math.max(0, Math.min(50, opts.taxRate ?? 0));
  const isExemptBullion = Boolean(opts.bullionVatExempt && piece.karat === 24 && piece.category === "سبيكة");
  const vatBase = taxPct <= 0 ? 0 : isExemptBullion ? round2(makingValue) : subtotal;
  const vatAmount = taxPct > 0 ? round2((vatBase * taxPct) / 100) : 0;
  return {
    netWeight,
    metalValue,
    wastageValue,
    makingValue,
    vatAmount,
    totalPrice: round2(subtotal + vatAmount),
  };
}

export function computeGoldScrapTradeIn(input: {
  grossWeight: number;
  stoneDeduction: number;
  karat: GoldKarat;
  buyPricePerGram: number;
  newPiecePrice: number;
}): { netWeight: number; scrapValue: number; netPayableByCustomer: number } {
  const netWeight = Math.round(Math.max(0, input.grossWeight - input.stoneDeduction) * 1000) / 1000;
  const scrapValue = round2(netWeight * Math.max(0, input.buyPricePerGram));
  const netPayableByCustomer = round2(Math.max(0, input.newPiecePrice) - scrapValue);
  return { netWeight, scrapValue, netPayableByCustomer };
}

export function computeEquivalentGoldWeight(
  entries: { weightGrams: number; karat: GoldKarat }[],
): { pure24g: number; eq21g: number } {
  let pure24 = 0;
  for (const e of entries) {
    pure24 += Math.max(0, e.weightGrams) * (e.karat / 24);
  }
  const pure24g = Math.round(pure24 * 1000) / 1000;
  const eq21g = Math.round(pure24 * (24 / 21) * 1000) / 1000;
  return { pure24g, eq21g };
}

export function buildGoldSaleEntryInput(input: {
  date: string;
  desc: string;
  totalPrice: number;
  vatAmount?: number;
  costAmount?: number;
  paymentMethod?: FashionPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const total = round2(Math.max(0, input.totalPrice));
  const vat = round2(Math.max(0, input.vatAmount ?? 0));
  const revenue = round2(Math.max(0, total - vat));
  const cost = round2(Math.max(0, input.costAmount ?? 0));
  const cur: CurCode = input.cur ?? "YER";
  const settleAcc = resolveFashionSettlementAcc(cur, input.paymentMethod ?? "cash");
  const lines: EntryInput["lines"] = [
    {
      acc: settleAcc,
      dr: total,
      cr: 0,
      ...(settleAcc === "1121" && input.partyId ? { party: input.partyId } : {}),
      memo: input.desc,
    },
    { acc: "4101", dr: 0, cr: revenue, memo: "مبيعات ذهب ومجوهرات" },
  ];
  if (vat > 0) lines.push({ acc: "2103", dr: 0, cr: vat, memo: "ضريبة قيمة مضافة على الذهب/المصنعية" });
  if (cost > 0) {
    lines.push({ acc: "5101", dr: cost, cr: 0, memo: "تكلفة قطعة الذهب المباعة" });
    lines.push({ acc: "1131", dr: 0, cr: cost, memo: "صرف قطعة من خزينة العرض" });
  }
  return { date: input.date, desc: input.desc, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

export function buildGoldTradeInEntryInput(input: {
  date: string;
  desc: string;
  newPiecePrice: number;
  scrapValue: number;
  vatAmount?: number;
  costAmount?: number;
  paymentMethod?: FashionPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const newPrice = round2(Math.max(0, input.newPiecePrice));
  const vat = round2(Math.max(0, input.vatAmount ?? 0));
  const revenue = round2(Math.max(0, newPrice - vat));
  const scrap = round2(Math.max(0, input.scrapValue));
  const cost = round2(Math.max(0, input.costAmount ?? 0));
  const diff = round2(newPrice - scrap);
  const cur: CurCode = input.cur ?? "YER";
  const settleAcc = resolveFashionSettlementAcc(cur, input.paymentMethod ?? "cash");
  const lines: EntryInput["lines"] = [];
  if (scrap > 0) lines.push({ acc: "1131", dr: scrap, cr: 0, memo: "استلام ذهب كسر إلى خزنة التذويب" });
  if (diff > 0) {
    lines.push({
      acc: settleAcc,
      dr: diff,
      cr: 0,
      ...(settleAcc === "1121" && input.partyId ? { party: input.partyId } : {}),
      memo: "فرق استبدال ذهب محصل",
    });
  }
  if (diff < 0) {
    lines.push({
      acc: settleAcc === "1121" ? resolveFashionSettlementAcc(cur, "cash") : settleAcc,
      dr: 0,
      cr: Math.abs(diff),
      memo: "فرق ذهب كسر مدفوع للعميل",
    });
  }
  if (revenue > 0) lines.push({ acc: "4101", dr: 0, cr: revenue, memo: input.desc });
  if (vat > 0) lines.push({ acc: "2103", dr: 0, cr: vat, memo: "ضريبة قيمة مضافة" });
  if (cost > 0) {
    lines.push({ acc: "5101", dr: cost, cr: 0, memo: "تكلفة القطعة الجديدة المباعة" });
    lines.push({ acc: "1131", dr: 0, cr: cost, memo: "صرف قطعة من خزينة العرض" });
  }
  return { date: input.date, desc: input.desc, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

export function buildGoldScrapMeltEntryInput(input: {
  date: string;
  desc: string;
  meltingLossAmount: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const loss = round2(Math.max(0, input.meltingLossAmount));
  if (loss <= 0) return null;
  return {
    date: input.date,
    desc: input.desc,
    type: "manual",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "5210", dr: loss, cr: 0, memo: "فاقد/شوائب تذويب وتكرير ذهب كسر" },
      { acc: "1131", dr: 0, cr: loss, memo: "تسوية رصيد خزنة الكسر" },
    ],
  };
}

// =============================================================================
// 6. Barbershops & Beauty Salons (صالونات الحلاقة والتجميل)
// =============================================================================
export interface SalonStaffMember {
  id: string;
  name: string;
  role: string;
  defaultCommissionPct: number;
  phone?: string;
  active: boolean;
}

export interface SalonServiceItem {
  id: string;
  name: string;
  kind: "service" | "package" | "product";
  price: number;
  defaultCommissionPct: number;
  durationMin?: number;
  sessionsCount?: number;
}

export interface SalonInvoiceLine {
  id: string;
  date: string;
  serviceName: string;
  staffName: string;
  price: number;
  tipAmount?: number;
  commissionPct: number;
  staffShare: number;
  salonShare: number;
  paymentMethod?: FashionPaymentMethod;
  entryNo?: string;
  settled: boolean;
  settledEntryNo?: string;
}

export interface SalonAppointmentRecord {
  id: string;
  date: string;
  time: string;
  durationMin?: number;
  chairLabel?: string;
  customerName: string;
  phone?: string;
  serviceLabel: string;
  staffName: string;
  depositAmount: number;
  totalEstimate: number;
  depositEntryNo?: string;
  refundEntryNo?: string;
  status: "booked" | "completed" | "cancelled";
}

export interface SalonPackagePassRecord {
  id: string;
  date: string;
  customerName: string;
  packageName: string;
  totalSessions: number;
  usedSessions: number;
  pricePaid: number;
}

export interface SalonConsumableRecord {
  id: string;
  date: string;
  itemName: string;
  cost: number;
  paymentMethod?: "cash" | "bank";
  entryNo?: string;
}

export function computeSalonCommissionSplit(price: number, commissionPct: number): {
  staffShare: number;
  salonShare: number;
} {
  const cleanPrice = Math.max(0, price);
  const pct = Math.min(100, Math.max(0, commissionPct));
  const staffShare = round2((cleanPrice * pct) / 100);
  return { staffShare, salonShare: round2(cleanPrice - staffShare) };
}

export function aggregateSalonStaffDues(
  lines: SalonInvoiceLine[],
): { staffName: string; services: number; staffTotal: number; tipsTotal: number; salonTotal: number }[] {
  const map = new Map<string, { services: number; staffTotal: number; tipsTotal: number; salonTotal: number }>();
  for (const l of lines) {
    if (l.settled) continue;
    const prev = map.get(l.staffName) ?? { services: 0, staffTotal: 0, tipsTotal: 0, salonTotal: 0 };
    map.set(l.staffName, {
      services: prev.services + 1,
      staffTotal: round2(prev.staffTotal + l.staffShare + (l.tipAmount ?? 0)),
      tipsTotal: round2(prev.tipsTotal + (l.tipAmount ?? 0)),
      salonTotal: round2(prev.salonTotal + l.salonShare),
    });
  }
  return Array.from(map.entries()).map(([staffName, v]) => ({ staffName, ...v }));
}

function parseTimeToMinutes(t: string): number {
  const [h, m] = t.split(":").map((x) => Number(x) || 0);
  return h * 60 + m;
}

export function hasSalonAppointmentConflict(
  existing: SalonAppointmentRecord[],
  candidate: { date: string; time: string; durationMin?: number; staffName: string; chairLabel?: string; ignoreId?: string },
): SalonAppointmentRecord | null {
  const startA = parseTimeToMinutes(candidate.time);
  const endA = startA + Math.max(15, candidate.durationMin ?? 30);
  for (const appt of existing) {
    if (appt.status !== "booked") continue;
    if (candidate.ignoreId && appt.id === candidate.ignoreId) continue;
    if (appt.date !== candidate.date) continue;
    const sameStaff = appt.staffName.trim() === candidate.staffName.trim();
    const sameChair = Boolean(
      candidate.chairLabel?.trim() &&
        appt.chairLabel?.trim() &&
        appt.chairLabel.trim() === candidate.chairLabel.trim(),
    );
    if (!sameStaff && !sameChair) continue;
    const startB = parseTimeToMinutes(appt.time);
    const endB = startB + Math.max(15, appt.durationMin ?? 30);
    if (startA < endB && startB < endA) return appt;
  }
  return null;
}

export function buildSalonInvoiceEntryInput(input: {
  date: string;
  desc: string;
  totalRevenue: number;
  staffShareTotal: number;
  tipAmount?: number;
  paymentMethod?: FashionPaymentMethod;
  partyId?: string;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const rev = round2(Math.max(0, input.totalRevenue));
  const comm = round2(Math.max(0, input.staffShareTotal));
  const tip = round2(Math.max(0, input.tipAmount ?? 0));
  const collected = round2(rev + tip);
  const cur: CurCode = input.cur ?? "YER";
  const settleAcc = resolveFashionSettlementAcc(cur, input.paymentMethod ?? "cash");
  const lines: EntryInput["lines"] = [
    {
      acc: settleAcc,
      dr: collected,
      cr: 0,
      ...(settleAcc === "1121" && input.partyId ? { party: input.partyId } : {}),
      memo: input.desc,
    },
    { acc: "4101", dr: 0, cr: rev, memo: "إيراد خدمات وباقات الصالون" },
  ];
  if (tip > 0) {
    lines.push({ acc: "2102", dr: 0, cr: tip, memo: "إكراميات مستحقة للكادر" });
  }
  if (comm > 0) {
    lines.push({ acc: "5201", dr: comm, cr: 0, memo: "نسب وعمولات الحلاقين والكادر" });
    lines.push({ acc: "2102", dr: 0, cr: comm, memo: "مستحقات عمولات الكادر" });
  }
  return { date: input.date, desc: input.desc, type: "sales", cur, rate: input.rate ?? 1, auto: true, lines };
}

export function buildSalonStaffSettlementEntryInput(input: {
  date: string;
  staffName: string;
  amount: number;
  servicesCount: number;
  paymentMethod?: "cash" | "bank";
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const amt = round2(Math.max(0, input.amount));
  if (amt <= 0) return null;
  const cur: CurCode = input.cur ?? "YER";
  const settleAcc = resolveFashionSettlementAcc(cur, input.paymentMethod ?? "cash");
  return {
    date: input.date,
    desc: `تسوية وصرف عمولات الكادر: ${input.staffName} (${input.servicesCount} خدمات)`,
    type: "payment",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "2102", dr: amt, cr: 0, memo: `إقفال مستحقات عمولات وإكراميات ${input.staffName}` },
      { acc: settleAcc, dr: 0, cr: amt, memo: `صرف عمولة ${input.staffName}` },
    ],
  };
}

export function buildSalonAppointmentDepositEntryInput(input: {
  date: string;
  customerName: string;
  serviceLabel: string;
  depositAmount: number;
  paymentMethod?: "cash" | "bank";
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const amt = round2(Math.max(0, input.depositAmount));
  if (amt <= 0) return null;
  const cur: CurCode = input.cur ?? "YER";
  const settleAcc = resolveFashionSettlementAcc(cur, input.paymentMethod ?? "cash");
  return {
    date: input.date,
    desc: `عربون حجز صالون: ${input.customerName} (${input.serviceLabel})`,
    type: "receipt",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: settleAcc, dr: amt, cr: 0, memo: `تحصيل عربون موعد ${input.customerName}` },
      { acc: "2102", dr: 0, cr: amt, memo: `عربون حجز عميل ${input.customerName}` },
    ],
  };
}

export function buildSalonAppointmentRefundEntryInput(input: {
  date: string;
  customerName: string;
  depositAmount: number;
  paymentMethod?: "cash" | "bank";
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const amt = round2(Math.max(0, input.depositAmount));
  if (amt <= 0) return null;
  const cur: CurCode = input.cur ?? "YER";
  const settleAcc = resolveFashionSettlementAcc(cur, input.paymentMethod ?? "cash");
  return {
    date: input.date,
    desc: `رد عربون حجز صالون ملغى: ${input.customerName}`,
    type: "payment",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "2102", dr: amt, cr: 0, memo: `إقفال عربون ملغى ${input.customerName}` },
      { acc: settleAcc, dr: 0, cr: amt, memo: `صرف رد عربون للعميل ${input.customerName}` },
    ],
  };
}

export function buildSalonConsumableEntryInput(input: {
  date: string;
  itemName: string;
  cost: number;
  paymentMethod?: "cash" | "bank";
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.cost));
  const cur: CurCode = input.cur ?? "YER";
  const settleAcc = resolveFashionSettlementAcc(cur, input.paymentMethod ?? "cash");
  return {
    date: input.date,
    desc: `استهلاك مواد تشغيلية للصالون: ${input.itemName}`,
    type: "payment",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "5208", dr: amt, cr: 0, memo: `مستهلكات صالون - ${input.itemName}` },
      { acc: settleAcc, dr: 0, cr: amt, memo: "صرف مستهلكات صالون" },
    ],
  };
}

// =============================================================================
// Per-Company Local Storage State (Clean Empty Defaults — No Fake Data!)
// =============================================================================
export interface FashionOpsState {
  maxExchangeDays: number;
  variants: FashionVariantRecord[];
  exchanges: FashionExchangeRecord[];
  remnantThresholdMeters: number;
  fabricRolls: FabricRollRecord[];
  fabricCuts: FabricCutRecord[];
  remnants: FabricRemnantRecord[];
  measurements: TailoringMeasurementProfile[];
  tailoringTickets: TailoringJobTicket[];
  perfumeMaterials: PerfumeRawMaterial[];
  perfumeBlends: PerfumeBlendProfile[];
  cosmeticBatches: CosmeticBatchItem[];
  testers: PerfumeTesterRecord[];
  goldBoard: GoldPriceBoard;
  goldPieces: GoldPieceRecord[];
  goldScrapVault: GoldScrapVaultRecord[];
  goldKarigars: GoldKarigarLedgerRecord[];
  goldRepairs: GoldRepairOrderRecord[];
  salonStaff: SalonStaffMember[];
  salonServices: SalonServiceItem[];
  salonInvoices: SalonInvoiceLine[];
  salonAppointments: SalonAppointmentRecord[];
  salonPackages: SalonPackagePassRecord[];
  salonConsumables: SalonConsumableRecord[];
}

export const DEFAULT_FASHION_STATE: FashionOpsState = {
  maxExchangeDays: 3,
  variants: [],
  exchanges: [],
  remnantThresholdMeters: 2.5,
  fabricRolls: [],
  fabricCuts: [],
  remnants: [],
  measurements: [],
  tailoringTickets: [],
  perfumeMaterials: [],
  perfumeBlends: [],
  cosmeticBatches: [],
  testers: [],
  goldBoard: {
    updatedAt: "",
    price24: 0,
    price22: 0,
    price21: 0,
    price18: 0,
    price14: 0,
    scrapBuyPct: 96,
  },
  goldPieces: [],
  goldScrapVault: [],
  goldKarigars: [],
  goldRepairs: [],
  salonStaff: [],
  salonServices: [],
  salonInvoices: [],
  salonAppointments: [],
  salonPackages: [],
  salonConsumables: [],
};

function fashionKey(companyId: string): string {
  return `mizan-fashion-ops:${companyId || "primary"}`;
}

export function loadFashionState(companyId: string): FashionOpsState {
  if (typeof window === "undefined") return DEFAULT_FASHION_STATE;
  try {
    const raw = window.localStorage.getItem(fashionKey(companyId));
    if (!raw) return DEFAULT_FASHION_STATE;
    const p = JSON.parse(raw) as Partial<FashionOpsState>;
    return {
      maxExchangeDays: typeof p.maxExchangeDays === "number" && p.maxExchangeDays >= 0 ? p.maxExchangeDays : 3,
      variants: Array.isArray(p.variants) ? p.variants : [],
      exchanges: Array.isArray(p.exchanges) ? p.exchanges : [],
      remnantThresholdMeters:
        typeof p.remnantThresholdMeters === "number" && p.remnantThresholdMeters > 0 ? p.remnantThresholdMeters : 2.5,
      fabricRolls: Array.isArray(p.fabricRolls) ? p.fabricRolls : [],
      fabricCuts: Array.isArray(p.fabricCuts) ? p.fabricCuts : [],
      remnants: Array.isArray(p.remnants) ? p.remnants : [],
      measurements: Array.isArray(p.measurements) ? p.measurements : [],
      tailoringTickets: Array.isArray(p.tailoringTickets) ? p.tailoringTickets : [],
      perfumeMaterials: Array.isArray(p.perfumeMaterials) ? p.perfumeMaterials : [],
      perfumeBlends: Array.isArray(p.perfumeBlends) ? p.perfumeBlends : [],
      cosmeticBatches: Array.isArray(p.cosmeticBatches) ? p.cosmeticBatches : [],
      testers: Array.isArray(p.testers) ? p.testers : [],
      goldBoard:
        p.goldBoard && typeof p.goldBoard.price21 === "number"
          ? {
              updatedAt: p.goldBoard.updatedAt || "",
              price24: p.goldBoard.price24 || 0,
              price22: p.goldBoard.price22 ?? round2((p.goldBoard.price21 * 22) / 21),
              price21: p.goldBoard.price21 || 0,
              price18: p.goldBoard.price18 || 0,
              price14: p.goldBoard.price14 ?? round2((p.goldBoard.price21 * 14) / 21),
              scrapBuyPct: typeof p.goldBoard.scrapBuyPct === "number" ? p.goldBoard.scrapBuyPct : 96,
            }
          : DEFAULT_FASHION_STATE.goldBoard,
      goldPieces: Array.isArray(p.goldPieces) ? p.goldPieces : [],
      goldScrapVault: Array.isArray(p.goldScrapVault) ? p.goldScrapVault : [],
      goldKarigars: Array.isArray(p.goldKarigars) ? p.goldKarigars : [],
      goldRepairs: Array.isArray(p.goldRepairs) ? p.goldRepairs : [],
      salonStaff: Array.isArray(p.salonStaff) ? p.salonStaff : [],
      salonServices: Array.isArray(p.salonServices) ? p.salonServices : [],
      salonInvoices: Array.isArray(p.salonInvoices) ? p.salonInvoices : [],
      salonAppointments: Array.isArray(p.salonAppointments) ? p.salonAppointments : [],
      salonPackages: Array.isArray(p.salonPackages) ? p.salonPackages : [],
      salonConsumables: Array.isArray(p.salonConsumables) ? p.salonConsumables : [],
    };
  } catch {
    return DEFAULT_FASHION_STATE;
  }
}

export function saveFashionState(companyId: string, state: FashionOpsState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(fashionKey(companyId), JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("[mizan] Failed to persist fashion-ops state:", err);
    return false;
  }
}
