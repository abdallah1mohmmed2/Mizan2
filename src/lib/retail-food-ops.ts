import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";

// =============================================================================
// 1. Electronic Scale Barcode (Supermarket / Butchery / Spices)
//    Format (EAN-13): [20|21|22][5-digit PLU][5-digit weight(grams) or price][check]
// =============================================================================
export interface ParsedScaleBarcode {
  prefix: "20" | "21" | "22" | "27" | "28" | "29";
  pluCode: string; // stripped leading zeros also provided
  pluRaw: string;
  mode: "weight" | "price";
  /** Weight in kg when mode === "weight" (3 decimals), or numeric price when mode === "price" */
  value: number;
  rawBarcode: string;
}

export function ean13CheckDigit(first12: string): string {
  const digits = first12.replace(/\D/g, "").slice(0, 12);
  if (digits.length !== 12) return "0";
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const n = Number(digits[i]);
    sum += i % 2 === 0 ? n : n * 3;
  }
  const mod = sum % 10;
  return String(mod === 0 ? 0 : 10 - mod);
}

/** Generates a valid internal EAN-13 barcode (prefix 200) for items without barcode. */
export function generateInternalBarcode(seed: string | number): string {
  const digitsOnly = String(seed).replace(/\D/g, "");
  const body = digitsOnly.length > 0 ? digitsOnly.slice(-9).padStart(9, "0") : "000000001";
  const first12 = `200${body}`;
  return `${first12}${ean13CheckDigit(first12)}`;
}

/** Generates a guaranteed-unique internal EAN-13 barcode against a set of existing barcodes. */
export function generateUniqueInternalBarcode(
  seed: string | number,
  existingBarcodes: Set<string>,
  offset = 0,
): string {
  const digitsOnly = String(seed).replace(/\D/g, "");
  let counter = Number(digitsOnly.slice(-9)) || 1;
  counter = (counter + Math.max(0, offset)) % 999_999_999;
  for (let tries = 0; tries < 5000; tries++) {
    const num = ((counter + tries) % 999_999_999) || 1;
    const candidate = generateInternalBarcode(num);
    if (!existingBarcodes.has(candidate)) {
      return candidate;
    }
  }
  return generateInternalBarcode(`${Date.now()}${offset}`);
}

/** Returns active items missing a valid trimmed barcode. */
export function findItemsMissingBarcode<T extends { active?: boolean; barcode?: string }>(items: T[]): T[] {
  return items.filter((it) => it.active !== false && !(it.barcode ?? "").trim());
}

const SCALE_WEIGHT_PREFIXES = new Set(["20", "22", "27", "28"]);
const SCALE_PRICE_PREFIXES = new Set(["21", "29"]);

/**
 * Parses variable-weight or variable-price EAN-13 scale barcodes:
 * - Prefix "20", "22", "27", or "28": 5-digit weight in grams (e.g. 01500 => 1.500 kg)
 * - Prefix "21" or "29": 5-digit price in base units (e.g. 03000 => 3000)
 */
export function parseScaleBarcode(raw: string): ParsedScaleBarcode | null {
  const code = raw.trim().replace(/\s+/g, "");
  if (!/^\d{13}$/.test(code)) return null;
  if (ean13CheckDigit(code.slice(0, 12)) !== code[12]) return null;
  const prefix = code.slice(0, 2);
  const isWeight = SCALE_WEIGHT_PREFIXES.has(prefix);
  const isPrice = SCALE_PRICE_PREFIXES.has(prefix);
  if (!isWeight && !isPrice) return null;
  const pluRaw = code.slice(2, 7);
  const pluCode = pluRaw.replace(/^0+/, "") || "0";
  const valRaw = Number(code.slice(7, 12));
  if (!Number.isFinite(valRaw) || valRaw <= 0) return null;
  const mode: "weight" | "price" = isPrice ? "price" : "weight";
  const value = mode === "weight" ? Math.round(valRaw) / 1000 : valRaw;
  return {
    prefix: prefix as ParsedScaleBarcode["prefix"],
    pluCode,
    pluRaw,
    mode,
    value,
    rawBarcode: code,
  };
}

// =============================================================================
// 2. Sell-by-Amount ↔ Weight Calculator (Butchery / Produce / Honey-Spices)
// =============================================================================
export function computeWeightFromAmount(amount: number, unitPrice: number): number {
  if (!Number.isFinite(amount) || !Number.isFinite(unitPrice) || amount <= 0 || unitPrice <= 0) {
    return 0;
  }
  return Math.round((amount / unitPrice) * 1000) / 1000;
}

export function computeAmountFromWeight(weight: number, unitPrice: number): number {
  if (!Number.isFinite(weight) || !Number.isFinite(unitPrice) || weight <= 0 || unitPrice <= 0) {
    return 0;
  }
  return round2(weight * unitPrice);
}

// =============================================================================
// 3. Disassembly / Carcass Breakdown (Butchery / Poultry / Fish)
// =============================================================================
export interface DisassemblyCutInput {
  id: string;
  name: string;
  weightKg: number;
  /** Optional relative value weight (e.g. retail price per kg) to allocate cost fairly. */
  valueWeight?: number;
}

export interface DisassemblyCutResult extends DisassemblyCutInput {
  allocatedCostTotal: number;
  unitCostPerKg: number;
  yieldPct: number;
}

export interface DisassemblyPlan {
  ok: boolean;
  error?: string;
  inputWeightKg: number;
  inputTotalCost: number;
  netOutputKg: number;
  wasteKg: number;
  wastePct: number;
  cuts: DisassemblyCutResult[];
}

export function computeDisassemblyPlan(input: {
  inputWeightKg: number;
  inputUnitCost: number;
  cuts: DisassemblyCutInput[];
}): DisassemblyPlan {
  const inputWeightKg = round2(Math.max(0, input.inputWeightKg));
  const inputTotalCost = round2(inputWeightKg * Math.max(0, input.inputUnitCost));
  const validCuts = input.cuts.filter((c) => c.name.trim() && c.weightKg > 0);
  if (inputWeightKg <= 0) {
    return { ok: false, error: "وزن الذبيحة أو الصنف الرئيسي يجب أن يكون أكبر من صفر.", inputWeightKg: 0, inputTotalCost: 0, netOutputKg: 0, wasteKg: 0, wastePct: 0, cuts: [] };
  }
  if (validCuts.length === 0) {
    return { ok: false, error: "أضف قطعة ناتجة واحدة على الأقل (مثل: لحم هبر، عظم، كبدة).", inputWeightKg, inputTotalCost, netOutputKg: 0, wasteKg: inputWeightKg, wastePct: 100, cuts: [] };
  }
  const netOutputKg = Math.round(validCuts.reduce((s, c) => s + c.weightKg, 0) * 1000) / 1000;
  if (netOutputKg > inputWeightKg + 0.001) {
    return { ok: false, error: `إجمالي أوزان القطع (${netOutputKg} كجم) يتجاوز الوزن الأصلي (${inputWeightKg} كجم).`, inputWeightKg, inputTotalCost, netOutputKg, wasteKg: 0, wastePct: 0, cuts: [] };
  }
  const wasteKg = Math.max(0, Math.round((inputWeightKg - netOutputKg) * 1000) / 1000);
  const wastePct = round2((wasteKg / inputWeightKg) * 100);

  // Allocate cost proportionally by (weight * valueWeight) if prices provided, else by pure weight
  const hasValues = validCuts.every((c) => (c.valueWeight ?? 0) > 0);
  const totalBasis = validCuts.reduce(
    (s, c) => s + (hasValues ? c.weightKg * (c.valueWeight ?? 1) : c.weightKg),
    0,
  );

  let remainingCost = inputTotalCost;
  const cuts: DisassemblyCutResult[] = validCuts.map((c, idx) => {
    const basis = hasValues ? c.weightKg * (c.valueWeight ?? 1) : c.weightKg;
    const allocatedCostTotal =
      idx === validCuts.length - 1
        ? round2(remainingCost)
        : round2((basis / totalBasis) * inputTotalCost);
    remainingCost = round2(remainingCost - allocatedCostTotal);
    return {
      ...c,
      allocatedCostTotal,
      unitCostPerKg: round2(allocatedCostTotal / c.weightKg),
      yieldPct: round2((c.weightKg / inputWeightKg) * 100),
    };
  });

  return { ok: true, inputWeightKg, inputTotalCost, netOutputKg, wasteKg, wastePct, cuts };
}

// =============================================================================
// 4. Waste / Spoilage / Stale Returns Ledger Entry Builder
// =============================================================================
export interface WasteLogRecord {
  id: string;
  date: string;
  itemName: string;
  quantity: number;
  unit: string;
  unitCost: number;
  totalCost: number;
  reason: string;
  entryNo?: string;
}

export function buildWasteEntryInput(input: {
  date: string;
  itemName: string;
  quantity: number;
  unit: string;
  unitCost: number;
  reason: string;
  baseCurrency: CurCode;
  /** Optional itemCode + warehouseId attach a stockOut document so real warehouse balance updates atomically. */
  itemCode?: string;
  warehouseId?: string;
}): EntryInput | null {
  const total = round2(Math.max(0, input.quantity) * Math.max(0, input.unitCost));
  if (total <= 0) return null;
  const cleanUnit = input.unit.trim() || "حبة";
  const desc = `سند تالف/هالك: ${input.itemName} (${input.quantity} ${cleanUnit}) — ${input.reason || "تلف يومي"}`;
  const cleanCode = input.itemCode?.trim().toUpperCase();
  const cleanWh = input.warehouseId?.trim();
  return {
    date: input.date,
    type: "adjustment",
    cur: input.baseCurrency,
    rate: 1,
    auto: true,
    desc,
    lines: [
      { acc: "5210", dr: total, cr: 0, memo: desc },
      { acc: "1131", dr: 0, cr: total, memo: desc },
    ],
    ...(cleanCode && cleanWh
      ? {
          document: {
            kind: "stockOut" as const,
            partyId: "",
            partyName: "تسوية تالف وهالك",
            paidAmount: 0,
            dueAmount: 0,
            warehouseId: cleanWh,
            lines: [
              {
                itemCode: cleanCode,
                itemName: input.itemName,
                unit: cleanUnit,
                quantity: round2(Math.max(0, input.quantity)),
                unitPrice: round2(Math.max(0, input.unitCost)),
                lineTotal: total,
                costTotal: total,
              },
            ],
          },
        }
      : {}),
  };
}

// =============================================================================
// 4b. Grocery / Retail Expiry Classification & Price Margin Analysis
// =============================================================================
export type ExpiryStatus = "expired" | "critical" | "soon" | "ok";

export interface ExpiryItemInput {
  code: string;
  name: string;
  unit: string;
  barcode?: string;
  cost: number;
  price: number;
  stock?: number;
  active?: boolean;
}

export interface ExpiryMetaLike {
  expiryDate?: string;
  category?: string;
  shelfLocation?: string;
  batchNo?: string;
}

export interface ExpiryItemRow {
  code: string;
  name: string;
  unit: string;
  barcode: string;
  category: string;
  shelfLocation: string;
  batchNo: string;
  expiryDate: string;
  daysLeft: number;
  status: ExpiryStatus;
  stock: number;
  cost: number;
  price: number;
  stockValue: number;
}

export interface ExpiryClassificationResult {
  expired: ExpiryItemRow[];
  critical: ExpiryItemRow[];
  soon: ExpiryItemRow[];
  ok: ExpiryItemRow[];
  missingExpiry: ExpiryItemInput[];
  expiredValue: number;
  criticalValue: number;
  soonValue: number;
}

export function classifyExpiryItems(
  items: ExpiryItemInput[],
  metaMap: Record<string, ExpiryMetaLike | undefined>,
  todayIso: string,
  options?: {
    criticalDays?: number;
    soonDays?: number;
    balanceMap?: Record<string, number>;
  },
): ExpiryClassificationResult {
  const criticalDays = Math.max(1, options?.criticalDays ?? 7);
  const soonDays = Math.max(criticalDays, options?.soonDays ?? 30);
  const todayMs = Date.parse(`${todayIso.trim()}T00:00:00Z`);
  const expired: ExpiryItemRow[] = [];
  const critical: ExpiryItemRow[] = [];
  const soon: ExpiryItemRow[] = [];
  const ok: ExpiryItemRow[] = [];
  const missingExpiry: ExpiryItemInput[] = [];

  for (const it of items) {
    if (it.active === false) continue;
    const meta = metaMap[it.code];
    const exp = (meta?.expiryDate ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exp)) {
      missingExpiry.push(it);
      continue;
    }
    const expMs = Date.parse(`${exp}T00:00:00Z`);
    if (!Number.isFinite(expMs) || !Number.isFinite(todayMs)) {
      missingExpiry.push(it);
      continue;
    }
    const daysLeft = Math.round((expMs - todayMs) / 86_400_000);
    const rawStock = options?.balanceMap ? (options.balanceMap[it.code] ?? 0) : (it.stock ?? 0);
    const stock = round2(Math.max(0, Number(rawStock) || 0));
    const cost = Math.max(0, Number(it.cost) || 0);
    const price = Math.max(0, Number(it.price) || 0);
    const status: ExpiryStatus =
      daysLeft < 0 ? "expired" : daysLeft <= criticalDays ? "critical" : daysLeft <= soonDays ? "soon" : "ok";
    const row: ExpiryItemRow = {
      code: it.code,
      name: it.name,
      unit: it.unit,
      barcode: it.barcode ?? "",
      category: meta?.category ?? "",
      shelfLocation: meta?.shelfLocation ?? "",
      batchNo: meta?.batchNo ?? "",
      expiryDate: exp,
      daysLeft,
      status,
      stock,
      cost,
      price,
      stockValue: round2(stock * cost),
    };
    if (status === "expired") expired.push(row);
    else if (status === "critical") critical.push(row);
    else if (status === "soon") soon.push(row);
    else ok.push(row);
  }

  const byDays = (a: ExpiryItemRow, b: ExpiryItemRow) => a.daysLeft - b.daysLeft;
  expired.sort(byDays);
  critical.sort(byDays);
  soon.sort(byDays);
  ok.sort(byDays);

  return {
    expired,
    critical,
    soon,
    ok,
    missingExpiry,
    expiredValue: round2(expired.reduce((s, r) => s + r.stockValue, 0)),
    criticalValue: round2(critical.reduce((s, r) => s + r.stockValue, 0)),
    soonValue: round2(soon.reduce((s, r) => s + r.stockValue, 0)),
  };
}

export interface PriceMarginInfo {
  marginAmount: number;
  marginPct: number;
  isLoss: boolean;
}

export function computePriceMargin(cost: number, price: number): PriceMarginInfo {
  const c = Math.max(0, Number(cost) || 0);
  const p = Math.max(0, Number(price) || 0);
  const marginAmount = round2(p - c);
  const marginPct = c > 0 ? round2(((p - c) / c) * 100) : p > 0 ? 100 : 0;
  return { marginAmount, marginPct, isLoss: p < c };
}

// =============================================================================
// 5. Promo / Loyalty Helpers (Supermarket)
// =============================================================================
export function computePromoDiscount(input: {
  quantity: number;
  unitPrice: number;
  promoType: "percent" | "buy_x_get_y";
  percent?: number;
  buyX?: number;
  getY?: number;
}): { gross: number; discount: number; net: number; freeQty: number } {
  const qty = Math.max(0, input.quantity);
  const price = Math.max(0, input.unitPrice);
  const gross = round2(qty * price);
  if (input.promoType === "percent") {
    const pct = Math.min(100, Math.max(0, input.percent ?? 0));
    const discount = round2((gross * pct) / 100);
    return { gross, discount, net: round2(gross - discount), freeQty: 0 };
  }
  const buyX = Math.max(1, Math.floor(input.buyX ?? 2));
  const getY = Math.max(1, Math.floor(input.getY ?? 1));
  const group = buyX + getY;
  const freeQty = Math.floor(qty / group) * getY;
  const discount = round2(freeQty * price);
  return { gross, discount, net: round2(gross - discount), freeQty };
}

export function computeLoyaltyPoints(amount: number, spendPerPoint = 100): number {
  if (!Number.isFinite(amount) || amount <= 0 || spendPerPoint <= 0) return 0;
  return Math.floor(amount / spendPerPoint);
}

// =============================================================================
// 6. Spice / Honey Bundle Mix Calculator
// =============================================================================
export interface BlendIngredient {
  name: string;
  grams: number;
  costPerKg: number;
}

export interface BlendSummary {
  totalGrams: number;
  totalCost: number;
  costPerKg: number;
  costPer100g: number;
}

export function computeBlendSummary(ingredients: BlendIngredient[]): BlendSummary {
  const valid = ingredients.filter((i) => i.name.trim() && i.grams > 0 && i.costPerKg >= 0);
  const totalGrams = round2(valid.reduce((s, i) => s + i.grams, 0));
  const totalCost = round2(valid.reduce((s, i) => s + (i.grams / 1000) * i.costPerKg, 0));
  const costPerKg = totalGrams > 0 ? round2((totalCost / totalGrams) * 1000) : 0;
  const costPer100g = round2(costPerKg / 10);
  return { totalGrams, totalCost, costPerKg, costPer100g };
}

// =============================================================================
// 7. Rep / Distributor Settlement (Bakery & Wholesale)
// =============================================================================
export interface RepSettlementInput {
  dispatchQty: number;
  returnedQty: number; // البايت / المرتجع
  unitPrice: number;
  commissionPct: number;
}

export interface RepSettlementResult {
  soldQty: number;
  grossSales: number;
  returnPct: number;
  commissionAmount: number;
  netDueFromRep: number;
}

export function computeRepSettlement(input: RepSettlementInput): RepSettlementResult {
  const dispatch = Math.max(0, input.dispatchQty);
  const returned = Math.min(dispatch, Math.max(0, input.returnedQty));
  const soldQty = round2(dispatch - returned);
  const grossSales = round2(soldQty * Math.max(0, input.unitPrice));
  const returnPct = dispatch > 0 ? round2((returned / dispatch) * 100) : 0;
  const pct = Math.min(100, Math.max(0, input.commissionPct));
  const commissionAmount = round2((grossSales * pct) / 100);
  const netDueFromRep = round2(grossSales - commissionAmount);
  return { soldQty, grossSales, returnPct, commissionAmount, netDueFromRep };
}

// =============================================================================
// 8. Qat Daily Market Cycle Settlement Engine
//    Supports direct purchase & commission/brokerage (دلالة) + shared expenses
// =============================================================================
export type QatSettlementMode = "commission" | "direct";
export type QatExpenseBearer = "supplier" | "trader";

export interface QatCycleInput {
  date: string;
  supplierName: string;
  mode: QatSettlementMode;
  directPurchaseCost: number;
  commissionType: "percent" | "fixed";
  commissionValue: number; // % when percent, amount when fixed
  cashSales: number;
  creditSales: number;
  expenses: number; // نقل، جمارك/ضريبة، أكياس، أجور عمال
  expenseBearer: QatExpenseBearer;
}

export interface QatCycleResult {
  grossSales: number;
  commissionAmount: number;
  supplierDue: number;
  traderGrossProfit: number;
  traderNetProfit: number;
}

export function computeQatCycleSettlement(input: QatCycleInput): QatCycleResult {
  const cash = Math.max(0, input.cashSales);
  const credit = Math.max(0, input.creditSales);
  const grossSales = round2(cash + credit);
  const expenses = Math.max(0, input.expenses);

  if (input.mode === "commission") {
    const commissionAmount =
      input.commissionType === "percent"
        ? round2((grossSales * Math.min(100, Math.max(0, input.commissionValue))) / 100)
        : round2(Math.max(0, input.commissionValue));
    const deductedExp = input.expenseBearer === "supplier" ? expenses : 0;
    const traderExp = input.expenseBearer === "trader" ? expenses : 0;
    const supplierDue = round2(Math.max(0, grossSales - commissionAmount - deductedExp));
    const traderNetProfit = round2(commissionAmount - traderExp);
    return {
      grossSales,
      commissionAmount,
      supplierDue,
      traderGrossProfit: commissionAmount,
      traderNetProfit,
    };
  }

  // Direct purchase mode
  const cost = Math.max(0, input.directPurchaseCost);
  const supplierDue = round2(cost);
  const traderGrossProfit = round2(grossSales - cost);
  const traderNetProfit = round2(traderGrossProfit - expenses);
  return {
    grossSales,
    commissionAmount: 0,
    supplierDue,
    traderGrossProfit,
    traderNetProfit,
  };
}

export function buildQatCycleEntryInput(
  input: QatCycleInput,
  baseCurrency: CurCode,
): EntryInput | null {
  const res = computeQatCycleSettlement(input);
  if (res.grossSales <= 0) return null;
  const lines: EntryInput["lines"] = [];
  const memo = `تصفية دورة يومية (${input.supplierName || "مورد"}) — ${input.mode === "commission" ? "عمولة" : "شراء مباشر"}`;

  if (input.cashSales > 0) {
    lines.push({ acc: "1101", dr: round2(input.cashSales), cr: 0, memo: `مبيعات نقدية - ${memo}` });
  }
  if (input.creditSales > 0) {
    lines.push({ acc: "1101", dr: round2(input.creditSales), cr: 0, memo: `مبيعات آجلة (قيد التحصيل) - ${memo}` });
  }
  lines.push({ acc: "4101", dr: 0, cr: res.grossSales, memo });

  if (res.supplierDue > 0) {
    lines.push({ acc: "5101", dr: res.supplierDue, cr: 0, memo: `صافي حق المورد - ${input.supplierName}` });
    lines.push({ acc: "2102", dr: 0, cr: res.supplierDue, memo: `مستحق للمورد - ${input.supplierName}` });
  }

  if (input.expenses > 0) {
    const exp = round2(input.expenses);
    if (input.mode === "commission" && input.expenseBearer === "supplier") {
      // Deducted from supplier proceeds (collected from sales cash)
      lines.push({ acc: "5204", dr: exp, cr: 0, memo: `مصاريف دورة محملة على المورد - ${input.supplierName}` });
      lines.push({ acc: "1101", dr: 0, cr: exp, memo: `سداد مصاريف دورة - ${input.supplierName}` });
    } else {
      lines.push({ acc: "5204", dr: exp, cr: 0, memo: `مصاريف يومية مشتركة - ${input.supplierName}` });
      lines.push({ acc: "1101", dr: 0, cr: exp, memo: `سداد مصاريف يومية - ${input.supplierName}` });
    }
  }

  return {
    date: input.date,
    type: "manual",
    cur: baseCurrency,
    rate: 1,
    auto: true,
    desc: memo,
    lines,
  };
}

// =============================================================================
// Per-Company Local Storage for Retail & Food Operational Logs
// =============================================================================
export interface BakeryOrderRecord {
  id: string;
  customerName: string;
  itemDesc: string;
  deliveryDate: string;
  deliveryTime: string;
  totalAmount: number;
  deposit: number;
  status: "pending" | "ready" | "delivered";
}

export interface QualityMetaRecord {
  itemCode: string;
  itemName: string;
  grade: "أولى" | "ثانية" | "ممتازة";
  season: string;
  origin: string;
}

export interface RepLogRecord {
  id: string;
  date: string;
  repName: string;
  dispatchQty: number;
  returnedQty: number;
  soldQty: number;
  netDue: number;
  returnPct: number;
}

export interface DisassemblyRecord {
  id: string;
  date: string;
  sourceName: string;
  inputWeightKg: number;
  netOutputKg: number;
  wasteKg: number;
  wastePct: number;
  totalCost: number;
  cutsSummary: string;
}

export interface QatCycleRecord {
  id: string;
  date: string;
  supplierName: string;
  mode: QatSettlementMode;
  grossSales: number;
  cashSales: number;
  creditSales: number;
  expenses: number;
  commissionAmount: number;
  supplierDue: number;
  traderNetProfit: number;
  entryNo?: string;
}

export interface RetailOpsState {
  quickPinnedCodes: string[];
  wasteLogs: WasteLogRecord[];
  disassemblyLogs: DisassemblyRecord[];
  bakeryOrders: BakeryOrderRecord[];
  repLogs: RepLogRecord[];
  qualityMeta: QualityMetaRecord[];
  qatCycles: QatCycleRecord[];
}

export const EMPTY_RETAIL_STATE: RetailOpsState = {
  quickPinnedCodes: [],
  wasteLogs: [],
  disassemblyLogs: [],
  bakeryOrders: [],
  repLogs: [],
  qualityMeta: [],
  qatCycles: [],
};

function retailKey(companyId: string): string {
  return `mizan-retail-ops:${companyId || "primary"}`;
}

export function loadRetailState(companyId: string): RetailOpsState {
  if (typeof window === "undefined") return EMPTY_RETAIL_STATE;
  try {
    const raw = window.localStorage.getItem(retailKey(companyId));
    if (!raw) return EMPTY_RETAIL_STATE;
    const parsed = JSON.parse(raw) as Partial<RetailOpsState>;
    return {
      quickPinnedCodes: Array.isArray(parsed.quickPinnedCodes) ? parsed.quickPinnedCodes : [],
      wasteLogs: Array.isArray(parsed.wasteLogs) ? parsed.wasteLogs : [],
      disassemblyLogs: Array.isArray(parsed.disassemblyLogs) ? parsed.disassemblyLogs : [],
      bakeryOrders: Array.isArray(parsed.bakeryOrders) ? parsed.bakeryOrders : [],
      repLogs: Array.isArray(parsed.repLogs) ? parsed.repLogs : [],
      qualityMeta: Array.isArray(parsed.qualityMeta) ? parsed.qualityMeta : [],
      qatCycles: Array.isArray(parsed.qatCycles) ? parsed.qatCycles : [],
    };
  } catch {
    return EMPTY_RETAIL_STATE;
  }
}

export function saveRetailState(companyId: string, state: RetailOpsState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(retailKey(companyId), JSON.stringify(state));
    return true;
  } catch (err) {
    console.warn("[mizan] Failed to persist retail-ops state:", err);
    return false;
  }
}
