import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";

// =============================================================================
// 1. Clothing, Shoes & Bags (محلات الملابس والأحذية والشنط):
//    Variants matrix (size × color), independent barcodes, hang tags,
//    direct same-invoice exchange within return window, seasonal discounts,
//    stagnant & low-stock size alerts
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
}

export function generateVariantMatrix(input: {
  modelCode: string;
  modelName: string;
  season: FashionSeason;
  sizes: string[];
  colors: string[];
  basePrice: number;
  initialQtyPerVariant: number;
  startBarcodeSeq?: number;
}): FashionVariantRecord[] {
  const cleanCode = input.modelCode.trim().toUpperCase() || "MOD";
  const sizes = input.sizes.map((s) => s.trim()).filter(Boolean);
  const colors = input.colors.map((c) => c.trim()).filter(Boolean);
  let seq = input.startBarcodeSeq ?? 1001;
  const out: FashionVariantRecord[] = [];
  for (const size of sizes) {
    for (const color of colors) {
      const code = String(seq++);
      const sku = `${cleanCode}-${size.toUpperCase()}-${code.slice(-3)}`;
      out.push({
        id: `FV-${Date.now()}-${code}`,
        modelCode: cleanCode,
        modelName: input.modelName.trim() || "موديل جديد",
        season: input.season,
        size,
        color,
        sku,
        barcode: `209${cleanCode.replace(/[^A-Z0-9]/g, "").slice(0, 3).padEnd(3, "0")}${code}`.slice(0, 12),
        qty: Math.max(0, Math.floor(input.initialQtyPerVariant)),
        soldQty: 0,
        price: round2(Math.max(0, input.basePrice)),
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
  lowQtyThreshold = 2,
): { stagnant: FashionVariantRecord[]; lowSizes: FashionVariantRecord[] } {
  return {
    stagnant: variants.filter((v) => v.qty > 0 && v.daysInStock >= stagnantDays && v.soldQty <= 2),
    lowSizes: variants.filter((v) => v.qty <= lowQtyThreshold),
  };
}

export function buildFashionExchangeEntryInput(input: {
  date: string;
  desc: string;
  netDifference: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const diff = round2(input.netDifference);
  if (diff === 0) return null;
  const abs = Math.abs(diff);
  return {
    date: input.date,
    desc: input.desc,
    type: diff > 0 ? "sales" : "return",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines:
      diff > 0
        ? [
            { acc: "1101", dr: abs, cr: 0, memo: "فرق استبدال محصل من العميل" },
            { acc: "4101", dr: 0, cr: abs, memo: input.desc },
          ]
        : [
            { acc: "4102", dr: abs, cr: 0, memo: "فرق استبدال مرتجع للعميل" },
            { acc: "1101", dr: 0, cr: abs, memo: input.desc },
          ],
  };
}

// =============================================================================
// 2. Fabrics & Textiles (محلات الأقمشة والمنسوجات):
//    Roll/Lot tracking, decimal meter/yard cutting, remnant conversion,
//    width/origin/material metadata
// =============================================================================
export interface FabricRollRecord {
  id: string;
  name: string;
  lotNo: string;
  color: string;
  widthType: "single" | "double"; // عرض واحد / عرضين
  origin: string; // ياباني / كوري / هندي / إندونيسي
  material: string; // قطن / بوليستر / حرير
  unit: "meter" | "yard";
  initialLength: number;
  remainingLength: number;
  pricePerUnit: number;
  costPerUnit: number;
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
  lossValue: number;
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
  const discountedPrice = round2(normalValue * (1 - pct / 100));
  const lossValue = round2(Math.max(0, length * roll.costPerUnit - discountedPrice));
  return {
    id: `REM-${Date.now()}`,
    date,
    sourceRollId: roll.id,
    fabricName: roll.name,
    lotNo: roll.lotNo,
    length,
    unit: roll.unit,
    normalValue,
    discountedPrice,
    lossValue,
  };
}

export function buildFabricSaleEntryInput(input: {
  date: string;
  desc: string;
  saleAmount: number;
  costAmount: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const sale = round2(Math.max(0, input.saleAmount));
  const cost = round2(Math.max(0, input.costAmount));
  const lines: EntryInput["lines"] = [
    { acc: "1101", dr: sale, cr: 0, memo: input.desc },
    { acc: "4101", dr: 0, cr: sale, memo: "مبيعات أقمشة بالمتر/الياردة" },
  ];
  if (cost > 0) {
    lines.push({ acc: "5101", dr: cost, cr: 0, memo: "تكلفة القماش المباع" });
    lines.push({ acc: "1131", dr: 0, cr: cost, memo: "صرف من طاقة القماش" });
  }
  return { date: input.date, desc: input.desc, type: "sales", cur: input.cur ?? "YER", rate: input.rate ?? 1, auto: true, lines };
}

// =============================================================================
// 3. Tailoring & Bespoke (محلات الخياطة والتفصيل):
//    Permanent customer measurements, dual tickets (customer + workshop),
//    stages pipeline, WhatsApp ready message, piece-rate tailor wages
// =============================================================================
export type TailoringStage = "cut" | "tailor" | "embroidery" | "ironing" | "ready";

export const TAILORING_STAGE_LABELS: Record<TailoringStage, string> = {
  cut: "تم القص",
  tailor: "عند الخياط",
  embroidery: "عند التطريز",
  ironing: "في الكي",
  ready: "جاهز للاستلام",
};

export const TAILORING_STAGE_ORDER: TailoringStage[] = ["cut", "tailor", "embroidery", "ironing", "ready"];

export interface TailoringMeasurementProfile {
  id: string;
  customerName: string;
  phone: string;
  garmentType: "ثوب رجالي" | "بدلة" | "عباية" | "فستان";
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
  date: string;
  dueDate: string;
  customerName: string;
  phone: string;
  fabricLot: string;
  garmentType: string;
  tailorName: string;
  pieceWage: number;
  totalPrice: number;
  depositPaid: number;
  stage: TailoringStage;
  wageSettled: boolean;
}

export function computeTicketBalance(totalPrice: number, depositPaid: number): number {
  return round2(Math.max(0, totalPrice - depositPaid));
}

export function buildTailoringWhatsAppMessage(ticket: TailoringJobTicket): string {
  const balance = computeTicketBalance(ticket.totalPrice, ticket.depositPaid);
  return `مرحباً ${ticket.customerName}، طلبكم رقم ${ticket.ticketNo} (${ticket.garmentType}) جاهز للاستلام. المتبقي: ${balance.toLocaleString("en-US")}. أهلاً بكم!`;
}

export function sumUnsettledTailorWages(tickets: TailoringJobTicket[]): { tailorName: string; count: number; totalWage: number }[] {
  const map = new Map<string, { count: number; totalWage: number }>();
  for (const t of tickets) {
    if (t.wageSettled || t.stage !== "ready") continue;
    const prev = map.get(t.tailorName) ?? { count: 0, totalWage: 0 };
    map.set(t.tailorName, { count: prev.count + 1, totalWage: round2(prev.totalWage + t.pieceWage) });
  }
  return Array.from(map.entries()).map(([tailorName, v]) => ({ tailorName, ...v }));
}

export function buildTailorWageEntryInput(input: {
  date: string;
  tailorName: string;
  totalWage: number;
  count: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const wage = round2(Math.max(0, input.totalWage));
  return {
    date: input.date,
    desc: `تصفية أجور الخياط ${input.tailorName} (${input.count} قطع)`,
    type: "payment",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "5201", dr: wage, cr: 0, memo: `أجور خياطة بالقطعة - ${input.tailorName}` },
      { acc: "1101", dr: 0, cr: wage, memo: "صرف مستحقات الخياط" },
    ],
  };
}

// =============================================================================
// 4. Perfumes & Cosmetics (محلات العطور ومستحضرات التجميل):
//    Compounding by ml (oil + alcohol + bottle + box), customer blends,
//    original batch/expiry & shade, tester voucher as marketing expense (5205)
// =============================================================================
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
  customerName: string;
  blendName: string;
  sizeMl: number;
  oilPct: number;
  oilName: string;
  salePrice: number;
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
// 5. Gold & Jewelry (محلات الذهب والمجوهرات):
//    Dynamic live karat pricing (24/21/18), piece cards with 3-decimal grams,
//    old gold (scrap) trade-in vault, unified weight report (21k / 24k eq.)
// =============================================================================
export type GoldKarat = 24 | 21 | 18;

export interface GoldPriceBoard {
  updatedAt: string;
  price24: number;
  price21: number;
  price18: number;
}

export interface GoldPieceRecord {
  id: string;
  tagNo: string;
  name: string;
  category: "خاتم" | "طقم" | "غويشة" | "سبيكة" | "سلسال";
  karat: GoldKarat;
  weightGrams: number; // 3-decimal precision
  makingFeeMode: "per_gram" | "flat";
  makingFeeValue: number;
  inStock: boolean;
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
}

export function deriveKaratPricesFrom21k(price21: number): { price24: number; price21: number; price18: number } {
  const base = Math.max(0, price21);
  return {
    price24: round2((base * 24) / 21),
    price21: round2(base),
    price18: round2((base * 18) / 21),
  };
}

export function getKaratUnitPrice(board: GoldPriceBoard, karat: GoldKarat): number {
  return karat === 24 ? board.price24 : karat === 21 ? board.price21 : board.price18;
}

export function computeGoldPieceLivePrice(piece: GoldPieceRecord, board: GoldPriceBoard): {
  metalValue: number;
  makingValue: number;
  totalPrice: number;
} {
  const gramPrice = getKaratUnitPrice(board, piece.karat);
  const metalValue = round2(piece.weightGrams * gramPrice);
  const makingValue = round2(
    piece.makingFeeMode === "per_gram" ? piece.weightGrams * piece.makingFeeValue : piece.makingFeeValue,
  );
  return { metalValue, makingValue, totalPrice: round2(metalValue + makingValue) };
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
  const eq21g = Math.round((pure24 * (24 / 21)) * 1000) / 1000;
  return { pure24g, eq21g };
}

export function buildGoldTradeInEntryInput(input: {
  date: string;
  desc: string;
  newPiecePrice: number;
  scrapValue: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const newPrice = round2(Math.max(0, input.newPiecePrice));
  const scrap = round2(Math.max(0, input.scrapValue));
  const diff = round2(newPrice - scrap);
  const lines: EntryInput["lines"] = [];
  if (scrap > 0) lines.push({ acc: "1131", dr: scrap, cr: 0, memo: "استلام ذهب كسر إلى خزنة التذويب" });
  if (diff > 0) lines.push({ acc: "1101", dr: diff, cr: 0, memo: "فرق استبدال ذهب محصل نقداً" });
  if (diff < 0) lines.push({ acc: "1101", dr: 0, cr: Math.abs(diff), memo: "فرق ذهب كسر مدفوع للعميل" });
  if (newPrice > 0) lines.push({ acc: "4101", dr: 0, cr: newPrice, memo: input.desc });
  return { date: input.date, desc: input.desc, type: "sales", cur: input.cur ?? "YER", rate: input.rate ?? 1, auto: true, lines };
}

// =============================================================================
// 6. Barbershops & Beauty Salons (صالونات الحلاقة والتجميل):
//    Services/packages (no inventory), retail add-ons, multi-staff commission split,
//    appointments with deposits, consumables expense tracking
// =============================================================================
export interface SalonServiceItem {
  id: string;
  name: string;
  kind: "service" | "package" | "product";
  price: number;
  defaultCommissionPct: number; // e.g., 50% for service, 10% for retail
}

export interface SalonInvoiceLine {
  id: string;
  date: string;
  serviceName: string;
  staffName: string;
  price: number;
  commissionPct: number;
  staffShare: number;
  salonShare: number;
  settled: boolean;
}

export interface SalonAppointmentRecord {
  id: string;
  date: string;
  time: string;
  customerName: string;
  serviceLabel: string;
  staffName: string;
  depositAmount: number;
  totalEstimate: number;
  status: "booked" | "completed" | "cancelled";
}

export interface SalonConsumableRecord {
  id: string;
  date: string;
  itemName: string;
  cost: number;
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

export function aggregateSalonStaffDues(lines: SalonInvoiceLine[]): { staffName: string; services: number; staffTotal: number; salonTotal: number }[] {
  const map = new Map<string, { services: number; staffTotal: number; salonTotal: number }>();
  for (const l of lines) {
    if (l.settled) continue;
    const prev = map.get(l.staffName) ?? { services: 0, staffTotal: 0, salonTotal: 0 };
    map.set(l.staffName, {
      services: prev.services + 1,
      staffTotal: round2(prev.staffTotal + l.staffShare),
      salonTotal: round2(prev.salonTotal + l.salonShare),
    });
  }
  return Array.from(map.entries()).map(([staffName, v]) => ({ staffName, ...v }));
}

export function buildSalonInvoiceEntryInput(input: {
  date: string;
  desc: string;
  totalRevenue: number;
  staffShareTotal: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const rev = round2(Math.max(0, input.totalRevenue));
  const comm = round2(Math.max(0, input.staffShareTotal));
  const lines: EntryInput["lines"] = [
    { acc: "1101", dr: rev, cr: 0, memo: input.desc },
    { acc: "4101", dr: 0, cr: rev, memo: "إيراد خدمات وباقات الصالون" },
  ];
  if (comm > 0) {
    lines.push({ acc: "5201", dr: comm, cr: 0, memo: "نسب وعمولات الحلاقين والكادر" });
    lines.push({ acc: "2102", dr: 0, cr: comm, memo: "مستحقات عمولات الكادر" });
  }
  return { date: input.date, desc: input.desc, type: "sales", cur: input.cur ?? "YER", rate: input.rate ?? 1, auto: true, lines };
}

export function buildSalonConsumableEntryInput(input: {
  date: string;
  itemName: string;
  cost: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput {
  const amt = round2(Math.max(0, input.cost));
  return {
    date: input.date,
    desc: `استهلاك مواد تشغيلية للصالون: ${input.itemName}`,
    type: "payment",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "5208", dr: amt, cr: 0, memo: `مستهلكات صالون - ${input.itemName}` },
      { acc: "1101", dr: 0, cr: amt, memo: "صرف نقدي للمستهلكات" },
    ],
  };
}

// =============================================================================
// Per-Company Local Storage State
// =============================================================================
export interface FashionOpsState {
  variants: FashionVariantRecord[];
  exchanges: FashionExchangeRecord[];
  fabricRolls: FabricRollRecord[];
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
  salonServices: SalonServiceItem[];
  salonInvoices: SalonInvoiceLine[];
  salonAppointments: SalonAppointmentRecord[];
  salonConsumables: SalonConsumableRecord[];
}

export const DEFAULT_FASHION_STATE: FashionOpsState = {
  variants: [
    { id: "FV1", modelCode: "JNS-101", modelName: "بنطلون جينز سليم", season: "all_season", size: "M", color: "أزرق غامق", sku: "JNS-101-M-001", barcode: "209JNS100101", qty: 12, soldQty: 19, price: 8500, daysInStock: 14 },
    { id: "FV2", modelCode: "JNS-101", modelName: "بنطلون جينز سليم", season: "all_season", size: "L", color: "أزرق غامق", sku: "JNS-101-L-002", barcode: "209JNS100102", qty: 1, soldQty: 26, price: 8500, daysInStock: 14 },
    { id: "FV3", modelCode: "JNS-101", modelName: "بنطلون جينز سليم", season: "all_season", size: "XL", color: "أسود", sku: "JNS-101-XL-003", barcode: "209JNS100103", qty: 7, soldQty: 11, price: 8500, daysInStock: 14 },
    { id: "FV4", modelCode: "JKT-204", modelName: "جاكيت شتوي مبطن", season: "winter", size: "S", color: "رمادي", sku: "JKT-204-S-004", barcode: "209JKT100104", qty: 9, soldQty: 1, price: 16000, daysInStock: 68 },
  ],
  exchanges: [],
  fabricRolls: [
    { id: "FR1", name: "تترون ياباني فاخر", lotNo: "LOT-26A", color: "أبيض سكري", widthType: "double", origin: "ياباني", material: "بوليستر قطن", unit: "meter", initialLength: 30, remainingLength: 18.75, pricePerUnit: 3500, costPerUnit: 2400 },
    { id: "FR2", name: "كريب كوري ناعم", lotNo: "LOT-44C", color: "أسود فاحم", widthType: "double", origin: "كوري", material: "كريب", unit: "meter", initialLength: 25, remainingLength: 1.25, pricePerUnit: 4200, costPerUnit: 2900 },
  ],
  remnants: [],
  measurements: [
    {
      id: "TM1", customerName: "عبدالرحمن المخلافي", phone: "777123456", garmentType: "ثوب رجالي",
      lengthCm: 148, shoulderCm: 48, sleeveCm: 62, chestCm: 58, neckCm: 41,
      collarType: "قلاب وسط", pocketStyle: "مخفي", cuffType: "كبك مربع", embroideryNotes: "خيط ذهبي خفيف",
    },
  ],
  tailoringTickets: [
    {
      id: "TT1", ticketNo: "TL-401", date: "2026-12-24", dueDate: "2026-12-29",
      customerName: "عبدالرحمن المخلافي", phone: "777123456", fabricLot: "LOT-26A (تترون ياباني)",
      garmentType: "ثوب رجالي", tailorName: "أحمد المقصدار", pieceWage: 3500,
      totalPrice: 24000, depositPaid: 10000, stage: "tailor", wageSettled: false,
    },
    {
      id: "TT2", ticketNo: "TL-402", date: "2026-12-22", dueDate: "2026-12-26",
      customerName: "م. يوسف السقاف", phone: "771223344", fabricLot: "LOT-44C",
      garmentType: "ثوب مطرز", tailorName: "أحمد المقصدار", pieceWage: 5000,
      totalPrice: 32000, depositPaid: 15000, stage: "ready", wageSettled: false,
    },
  ],
  perfumeMaterials: [
    { id: "PM1", name: "زيت عود ملكي مركز", kind: "oil", unit: "ml", qtyOnHand: 850, unitCost: 220 },
    { id: "PM2", name: "كحول طبي عالي النقاء", kind: "alcohol", unit: "ml", qtyOnHand: 4200, unitCost: 12 },
    { id: "PM3", name: "زجاجة كريستال 50 مل", kind: "bottle", unit: "pcs", qtyOnHand: 120, unitCost: 650 },
    { id: "PM4", name: "علبة تغليف فاخرة", kind: "box", unit: "pcs", qtyOnHand: 120, unitCost: 350 },
  ],
  perfumeBlends: [
    { id: "PB1", customerName: "فيصل الحكيمي", blendName: "عود عنبر خاص", sizeMl: 50, oilPct: 30, oilName: "زيت عود ملكي مركز", salePrice: 9500 },
  ],
  cosmeticBatches: [
    { id: "CB1", name: "كريم أساس سائل", brand: "LuxePro", shade: "03 Warm Beige", batchCode: "BCH-9921", expiryDate: "2027-04-15", qty: 18, unitCost: 4200, unitPrice: 6800 },
    { id: "CB2", name: "أحمر شفاه مطفي", brand: "Velvetia", shade: "12 Rose Wood", batchCode: "BCH-4108", expiryDate: "2027-02-01", qty: 11, unitCost: 2100, unitPrice: 3800 },
  ],
  testers: [],
  goldBoard: {
    updatedAt: "2026-12-26",
    price24: 48000,
    price21: 42000,
    price18: 36000,
  },
  goldPieces: [
    { id: "GP1", tagNo: "GLD-881", name: "طقم شبكة بحريني", category: "طقم", karat: 21, weightGrams: 34.55, makingFeeMode: "per_gram", makingFeeValue: 3200, inStock: true },
    { id: "GP2", tagNo: "GLD-882", name: "خاتم سوليتير ناعم", category: "خاتم", karat: 18, weightGrams: 4.285, makingFeeMode: "flat", makingFeeValue: 22000, inStock: true },
    { id: "GP3", tagNo: "GLD-883", name: "سبيكة ذهب صافي", category: "سبيكة", karat: 24, weightGrams: 10.0, makingFeeMode: "per_gram", makingFeeValue: 700, inStock: true },
  ],
  goldScrapVault: [],
  salonServices: [
    { id: "SS1", name: "حلاقة شعر", kind: "service", price: 2500, defaultCommissionPct: 50 },
    { id: "SS2", name: "تهذيب ذقن", kind: "service", price: 1500, defaultCommissionPct: 50 },
    { id: "SS3", name: "تنظيف بشرة + بخار", kind: "service", price: 4500, defaultCommissionPct: 45 },
    { id: "SS4", name: "باقة تجهيز عريس VIP", kind: "package", price: 18000, defaultCommissionPct: 40 },
    { id: "SS5", name: "شامبو أرجان علاجي", kind: "product", price: 5500, defaultCommissionPct: 10 },
  ],
  salonInvoices: [
    { id: "SI1", date: "2026-12-26", serviceName: "حلاقة شعر", staffName: "سامي الحلاق", price: 2500, commissionPct: 50, staffShare: 1250, salonShare: 1250, settled: false },
    { id: "SI2", date: "2026-12-26", serviceName: "تنظيف بشرة + بخار", staffName: "كريم المختص", price: 4500, commissionPct: 45, staffShare: 2025, salonShare: 2475, settled: false },
  ],
  salonAppointments: [
    { id: "SA1", date: "2026-12-27", time: "16:30", customerName: "عمر البريهي", serviceLabel: "باقة تجهيز عريس VIP", staffName: "سامي الحلاق", depositAmount: 8000, totalEstimate: 18000, status: "booked" },
  ],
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
      variants: Array.isArray(p.variants) && p.variants.length > 0 ? p.variants : DEFAULT_FASHION_STATE.variants,
      exchanges: Array.isArray(p.exchanges) ? p.exchanges : [],
      fabricRolls: Array.isArray(p.fabricRolls) && p.fabricRolls.length > 0 ? p.fabricRolls : DEFAULT_FASHION_STATE.fabricRolls,
      remnants: Array.isArray(p.remnants) ? p.remnants : [],
      measurements: Array.isArray(p.measurements) ? p.measurements : DEFAULT_FASHION_STATE.measurements,
      tailoringTickets: Array.isArray(p.tailoringTickets) ? p.tailoringTickets : DEFAULT_FASHION_STATE.tailoringTickets,
      perfumeMaterials: Array.isArray(p.perfumeMaterials) && p.perfumeMaterials.length > 0 ? p.perfumeMaterials : DEFAULT_FASHION_STATE.perfumeMaterials,
      perfumeBlends: Array.isArray(p.perfumeBlends) ? p.perfumeBlends : DEFAULT_FASHION_STATE.perfumeBlends,
      cosmeticBatches: Array.isArray(p.cosmeticBatches) ? p.cosmeticBatches : DEFAULT_FASHION_STATE.cosmeticBatches,
      testers: Array.isArray(p.testers) ? p.testers : [],
      goldBoard: p.goldBoard && typeof p.goldBoard.price21 === "number" ? p.goldBoard : DEFAULT_FASHION_STATE.goldBoard,
      goldPieces: Array.isArray(p.goldPieces) && p.goldPieces.length > 0 ? p.goldPieces : DEFAULT_FASHION_STATE.goldPieces,
      goldScrapVault: Array.isArray(p.goldScrapVault) ? p.goldScrapVault : [],
      salonServices: Array.isArray(p.salonServices) && p.salonServices.length > 0 ? p.salonServices : DEFAULT_FASHION_STATE.salonServices,
      salonInvoices: Array.isArray(p.salonInvoices) ? p.salonInvoices : DEFAULT_FASHION_STATE.salonInvoices,
      salonAppointments: Array.isArray(p.salonAppointments) ? p.salonAppointments : DEFAULT_FASHION_STATE.salonAppointments,
      salonConsumables: Array.isArray(p.salonConsumables) ? p.salonConsumables : [],
    };
  } catch {
    return DEFAULT_FASHION_STATE;
  }
}

export function saveFashionState(companyId: string, state: FashionOpsState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(fashionKey(companyId), JSON.stringify(state));
  } catch {
    // Ignore storage quota.
  }
}
