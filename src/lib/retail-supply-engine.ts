import type { EntryInput } from "./accounting";
import type { Item, JEntry, Party, SourceDocumentLine, Warehouse } from "./demo-data";
import { round2, type CurCode } from "./format";
import { computeLoyaltyPoints, computePromoDiscount } from "./retail-food-ops";

// =============================================================================
// Retail Supply Cycle Engine (Pure, Additive, Legacy-Safe)
// =============================================================================

export const RETAIL_CYCLE_STORAGE_PREFIX = "mizan-retail-cycle:";

export function retailCycleStorageKey(scopeId: string): string {
  return `${RETAIL_CYCLE_STORAGE_PREFIX}${scopeId}`;
}

export interface ItemBatch {
  id: string;
  itemCode: string;
  warehouseId: string;
  batchNo: string;
  expiryDate: string; // YYYY-MM-DD (empty string = non-perishable)
  mfgDate?: string;
  receivedDate: string;
  qtyReceived: number;
  qtyRemaining: number;
  unitCost: number;
  supplierId?: string;
  supplierName?: string;
  entryNo?: string;
  opKey?: string;
}

export interface PromoRule {
  id: string;
  name: string;
  active: boolean;
  promoType: "percent" | "buy_x_get_y";
  scope: "all" | "category" | "item";
  targetCode?: string;
  percent?: number;
  buyX?: number;
  getY?: number;
  startDate?: string;
  endDate?: string;
}

export interface LoyaltyTransaction {
  id: string;
  date: string;
  type: "earn" | "redeem" | "adjust";
  points: number;
  amountValue: number;
  entryNo?: string;
  note?: string;
}

export interface CustomerLoyaltyAccount {
  partyId: string;
  partyName: string;
  pointsEarned: number;
  pointsRedeemed: number;
  pointsBalance: number;
  history: LoyaltyTransaction[];
}

export interface LoyaltyConfig {
  enabled: boolean;
  spendPerPoint: number;
  pointValue: number;
  minRedeemPoints: number;
}

export interface PurchaseReceiptLog {
  id: string;
  date: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  total: number;
  paidAmount: number;
  dueAmount: number;
  lineCount: number;
  entryNo?: string;
  opKey?: string;
}

export interface RetailCycleState {
  batches: ItemBatch[];
  promos: PromoRule[];
  loyaltyConfig: LoyaltyConfig;
  loyaltyAccounts: Record<string, CustomerLoyaltyAccount>;
  purchases: PurchaseReceiptLog[];
}

export const DEFAULT_LOYALTY_CONFIG: LoyaltyConfig = {
  enabled: true,
  spendPerPoint: 100,
  pointValue: 1,
  minRedeemPoints: 10,
};

export function createEmptyRetailCycleState(): RetailCycleState {
  return {
    batches: [],
    promos: [],
    loyaltyConfig: { ...DEFAULT_LOYALTY_CONFIG },
    loyaltyAccounts: {},
    purchases: [],
  };
}

export function loadRetailCycleState(scopeId: string): RetailCycleState {
  const empty = createEmptyRetailCycleState();
  if (typeof window === "undefined") return empty;
  try {
    const raw = window.localStorage.getItem(retailCycleStorageKey(scopeId));
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<RetailCycleState>;
    return {
      batches: Array.isArray(parsed.batches) ? parsed.batches : [],
      promos: Array.isArray(parsed.promos) ? parsed.promos : [],
      loyaltyConfig: { ...DEFAULT_LOYALTY_CONFIG, ...(parsed.loyaltyConfig ?? {}) },
      loyaltyAccounts:
        parsed.loyaltyAccounts && typeof parsed.loyaltyAccounts === "object"
          ? parsed.loyaltyAccounts
          : {},
      purchases: Array.isArray(parsed.purchases) ? parsed.purchases : [],
    };
  } catch (err) {
    console.warn("Failed to read retail cycle state", err);
    return empty;
  }
}

export function saveRetailCycleState(scopeId: string, state: RetailCycleState): boolean {
  if (typeof window === "undefined") return false;
  try {
    window.localStorage.setItem(retailCycleStorageKey(scopeId), JSON.stringify(state));
    window.dispatchEvent(new CustomEvent("mizan-retail-cycle-updated", { detail: { scopeId } }));
    return true;
  } catch (err) {
    console.warn("Failed to persist retail cycle state", err);
    return false;
  }
}

const makeLocalId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

const daysBetweenIso = (fromIso: string, toIso: string): number => {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
};

// 1. Supplier Purchase Cycle
export interface SupplierPurchaseLineInput {
  itemCode: string;
  itemName: string;
  unit: string;
  unitFactor: number;
  quantity: number;
  unitCost: number;
  batchNo?: string;
  expiryDate?: string;
  mfgDate?: string;
}

export interface SupplierPurchasePlanInput {
  date: string;
  supplierId: string;
  supplierName: string;
  warehouseId: string;
  baseCurrency: CurCode;
  rate?: number;
  taxRate?: number;
  discountTotal?: number;
  paidAmount?: number;
  settlementAccount?: string;
  note?: string;
  opKey?: string;
  lines: SupplierPurchaseLineInput[];
}

export interface SupplierPurchasePlan {
  ok: boolean;
  error?: string;
  subtotal: number;
  discountTotal: number;
  taxAmount: number;
  total: number;
  paidAmount: number;
  dueAmount: number;
  entryInput: EntryInput | null;
  batchesToAdd: ItemBatch[];
  logRecord: PurchaseReceiptLog | null;
}

export function buildSupplierPurchasePlan(input: SupplierPurchasePlanInput): SupplierPurchasePlan {
  const fail = (error: string): SupplierPurchasePlan => ({
    ok: false, error, subtotal: 0, discountTotal: 0, taxAmount: 0, total: 0, paidAmount: 0, dueAmount: 0,
    entryInput: null, batchesToAdd: [], logRecord: null,
  });

  if (!input.warehouseId.trim()) return fail("اختر مستودع الاستلام.");
  const validLines = input.lines.filter((l) => l.itemCode.trim() && l.quantity > 0 && l.unitCost >= 0);
  if (validLines.length === 0) return fail("أضف صنفاً واحداً على الأقل بكمية صحيحة.");

  const rawSubtotal = round2(validLines.reduce((s, l) => s + l.quantity * l.unitCost, 0));
  const discountTotal = round2(Math.min(rawSubtotal, Math.max(0, input.discountTotal ?? 0)));
  const netBeforeTax = round2(Math.max(0, rawSubtotal - discountTotal));
  const taxPct = Math.max(0, Math.min(100, input.taxRate ?? 0));
  const taxAmount = round2((netBeforeTax * taxPct) / 100);
  const total = round2(netBeforeTax + taxAmount);
  if (total <= 0) return fail("إجمالي فاتورة الشراء يجب أن يكون أكبر من صفر.");

  const paidAmount = round2(Math.min(total, Math.max(0, input.paidAmount ?? 0)));
  const dueAmount = round2(Math.max(0, total - paidAmount));
  if (dueAmount > 0 && !input.supplierId.trim()) {
    return fail("اختر المورد لتسجيل الرصيد الآجل على حساب الموردين (2101).");
  }

  const settlementAcc = input.settlementAccount?.trim() || "1101";
  const opKey = input.opKey?.trim() || makeLocalId("PUR-OP");
  const docLines: SourceDocumentLine[] = [];
  const batchesToAdd: ItemBatch[] = [];

  let remainingNet = netBeforeTax;
  validLines.forEach((l, idx) => {
    const factor = Number.isFinite(l.unitFactor) && l.unitFactor > 0 ? l.unitFactor : 1;
    const baseQty = round2(l.quantity * factor);
    const lineGross = round2(l.quantity * l.unitCost);
    const lineNet =
      idx === validLines.length - 1
        ? round2(Math.max(0, remainingNet))
        : rawSubtotal > 0
          ? round2((lineGross / rawSubtotal) * netBeforeTax)
          : lineGross;
    remainingNet = round2(remainingNet - lineNet);
    const baseUnitCost = baseQty > 0 ? round2(lineNet / baseQty) : 0;

    docLines.push({
      itemCode: l.itemCode.trim().toUpperCase(),
      itemName: l.itemName.trim() || l.itemCode.trim(),
      unit: l.unit.trim() || "حبة",
      quantity: baseQty,
      unitPrice: baseUnitCost,
      lineTotal: lineNet,
      costTotal: lineNet,
      displayUnit: l.unit.trim() || "حبة",
      unitFactor: factor,
      displayQty: round2(l.quantity),
    });

    batchesToAdd.push({
      id: makeLocalId("BAT"),
      itemCode: l.itemCode.trim().toUpperCase(),
      warehouseId: input.warehouseId.trim(),
      batchNo: (l.batchNo ?? "").trim() || `B-${input.date.replace(/-/g, "")}-${idx + 1}`,
      expiryDate: (l.expiryDate ?? "").trim(),
      ...(l.mfgDate?.trim() ? { mfgDate: l.mfgDate.trim() } : {}),
      receivedDate: input.date,
      qtyReceived: baseQty,
      qtyRemaining: baseQty,
      unitCost: baseUnitCost,
      supplierId: input.supplierId.trim() || undefined,
      supplierName: input.supplierName.trim() || undefined,
      opKey,
    });
  });

  const desc = `فاتورة شراء وتوريد مخزني${input.supplierName ? ` — ${input.supplierName}` : ""}${input.note?.trim() ? ` (${input.note.trim()})` : ""}`;
  const lines: EntryInput["lines"] = [{ acc: "1131", dr: netBeforeTax, cr: 0, memo: desc }];
  if (taxAmount > 0) lines.push({ acc: "2103", dr: taxAmount, cr: 0, memo: `ضريبة مدخلات مشتريات (${taxPct}%)` });
  if (paidAmount > 0) lines.push({ acc: settlementAcc, dr: 0, cr: paidAmount, memo: `سداد نقدي لمشتريات ${input.supplierName || ""}`.trim() });
  if (dueAmount > 0) lines.push({ acc: "2101", dr: 0, cr: dueAmount, party: input.supplierId.trim(), memo: `ذمة مورد — ${input.supplierName || input.supplierId}` });

  const entryInput: EntryInput = {
    date: input.date,
    type: "purchase",
    cur: input.baseCurrency,
    rate: input.rate && input.rate > 0 ? input.rate : 1,
    auto: true,
    opKey,
    desc,
    lines,
    document: {
      kind: "purchase",
      partyId: input.supplierId.trim(),
      partyName: input.supplierName.trim() || "مورد نقدي",
      paidAmount,
      dueAmount,
      settlementAccount: settlementAcc,
      warehouseId: input.warehouseId.trim(),
      subtotal: rawSubtotal,
      discountTotal,
      taxRate: taxPct,
      taxAmount,
      note: input.note?.trim() || undefined,
      lines: docLines,
    },
  };

  const logRecord: PurchaseReceiptLog = {
    id: makeLocalId("PR"),
    date: input.date,
    supplierId: input.supplierId.trim(),
    supplierName: input.supplierName.trim() || "مورد نقدي",
    warehouseId: input.warehouseId.trim(),
    total,
    paidAmount,
    dueAmount,
    lineCount: docLines.length,
    opKey,
  };

  return { ok: true, subtotal: rawSubtotal, discountTotal, taxAmount, total, paidAmount, dueAmount, entryInput, batchesToAdd, logRecord };
}

// 2. Multi-Batch FEFO Allocation & Expiry Alerts
export interface BatchAlertSummary {
  expired: (ItemBatch & { daysLeft: number; costValue: number })[];
  critical: (ItemBatch & { daysLeft: number; costValue: number })[];
  soon: (ItemBatch & { daysLeft: number; costValue: number })[];
  ok: (ItemBatch & { daysLeft: number | null; costValue: number })[];
  expiredValue: number;
  criticalValue: number;
  soonValue: number;
}

export function classifyBatchAlerts(
  batches: ItemBatch[],
  todayIso: string,
  opts?: { criticalDays?: number; soonDays?: number },
): BatchAlertSummary {
  const criticalDays = opts?.criticalDays ?? 7;
  const soonDays = opts?.soonDays ?? 30;
  const expired: BatchAlertSummary["expired"] = [];
  const critical: BatchAlertSummary["critical"] = [];
  const soon: BatchAlertSummary["soon"] = [];
  const ok: BatchAlertSummary["ok"] = [];

  for (const b of batches) {
    if (b.qtyRemaining <= 0.0001) continue;
    const costValue = round2(b.qtyRemaining * b.unitCost);
    if (!b.expiryDate) { ok.push({ ...b, daysLeft: null, costValue }); continue; }
    const daysLeft = daysBetweenIso(todayIso, b.expiryDate);
    if (daysLeft < 0) expired.push({ ...b, daysLeft, costValue });
    else if (daysLeft <= criticalDays) critical.push({ ...b, daysLeft, costValue });
    else if (daysLeft <= soonDays) soon.push({ ...b, daysLeft, costValue });
    else ok.push({ ...b, daysLeft, costValue });
  }

  const byExpiry = (a: { expiryDate: string }, b: { expiryDate: string }) =>
    (a.expiryDate || "9999-12-31").localeCompare(b.expiryDate || "9999-12-31");
  expired.sort(byExpiry); critical.sort(byExpiry); soon.sort(byExpiry); ok.sort(byExpiry);

  return {
    expired, critical, soon, ok,
    expiredValue: round2(expired.reduce((s, x) => s + x.costValue, 0)),
    criticalValue: round2(critical.reduce((s, x) => s + x.costValue, 0)),
    soonValue: round2(soon.reduce((s, x) => s + x.costValue, 0)),
  };
}

export interface FefoAllocationItem {
  batchId: string;
  batchNo: string;
  expiryDate: string;
  qty: number;
  unitCost: number;
  expired: boolean;
}

export interface FefoAllocationResult {
  ok: boolean;
  allocations: FefoAllocationItem[];
  allocatedQty: number;
  untrackedRemainder: number;
  blockedByExpiry: boolean;
  expiredOnlyQty: number;
  earliestExpiry?: string;
}

export function allocateFefoBatches(
  batches: ItemBatch[],
  itemCode: string,
  warehouseId: string,
  qty: number,
  todayIso: string,
  opts?: { allowExpired?: boolean },
): FefoAllocationResult {
  const code = itemCode.trim().toUpperCase();
  const need = round2(Math.max(0, qty));
  if (need <= 0) {
    return { ok: true, allocations: [], allocatedQty: 0, untrackedRemainder: 0, blockedByExpiry: false, expiredOnlyQty: 0 };
  }

  const matching = batches.filter(
    (b) => b.itemCode.trim().toUpperCase() === code && (!warehouseId || b.warehouseId === warehouseId) && b.qtyRemaining > 0.0001,
  );
  if (matching.length === 0) {
    return { ok: true, allocations: [], allocatedQty: 0, untrackedRemainder: need, blockedByExpiry: false, expiredOnlyQty: 0 };
  }

  const isExpired = (b: ItemBatch) => Boolean(b.expiryDate) && b.expiryDate < todayIso;
  const sortFefo = (a: ItemBatch, b: ItemBatch) => {
    const expA = a.expiryDate || "9999-12-31";
    const expB = b.expiryDate || "9999-12-31";
    if (expA !== expB) return expA.localeCompare(expB);
    return a.receivedDate.localeCompare(b.receivedDate);
  };

  const valid = matching.filter((b) => !isExpired(b)).sort(sortFefo);
  const expired = matching.filter((b) => isExpired(b)).sort(sortFefo);
  const expiredOnlyQty = round2(expired.reduce((s, b) => s + b.qtyRemaining, 0));

  const pool = opts?.allowExpired ? [...valid, ...expired] : valid;
  const allocations: FefoAllocationItem[] = [];
  let remaining = need;

  for (const b of pool) {
    if (remaining <= 0.0001) break;
    const take = round2(Math.min(b.qtyRemaining, remaining));
    if (take <= 0) continue;
    allocations.push({ batchId: b.id, batchNo: b.batchNo, expiryDate: b.expiryDate, qty: take, unitCost: b.unitCost, expired: isExpired(b) });
    remaining = round2(remaining - take);
  }

  const allocatedQty = round2(need - remaining);
  const blockedByExpiry = remaining > 0.0001 && expiredOnlyQty > 0.0001 && !opts?.allowExpired;

  return {
    ok: !blockedByExpiry,
    allocations,
    allocatedQty,
    untrackedRemainder: round2(Math.max(0, remaining)),
    blockedByExpiry,
    expiredOnlyQty,
    earliestExpiry: valid[0]?.expiryDate || expired[0]?.expiryDate || undefined,
  };
}

export function deductBatchesFefo(batches: ItemBatch[], allocations: FefoAllocationItem[]): ItemBatch[] {
  if (allocations.length === 0) return batches;
  const dedMap = new Map<string, number>();
  for (const a of allocations) dedMap.set(a.batchId, round2((dedMap.get(a.batchId) ?? 0) + a.qty));
  return batches.map((b) => {
    const d = dedMap.get(b.id);
    return d ? { ...b, qtyRemaining: round2(Math.max(0, b.qtyRemaining - d)) } : b;
  });
}

export function deductSpecificBatch(batches: ItemBatch[], batchId: string, qty: number): ItemBatch[] {
  const cleanQty = round2(Math.max(0, qty));
  if (!batchId || cleanQty <= 0) return batches;
  return batches.map((b) => (b.id === batchId ? { ...b, qtyRemaining: round2(Math.max(0, b.qtyRemaining - cleanQty)) } : b));
}

export function restoreBatchQty(
  batches: ItemBatch[],
  opts: { batchId?: string; itemCode: string; warehouseId: string; qty: number; unitCost: number; date: string; batchNo?: string; expiryDate?: string },
): ItemBatch[] {
  const addQty = round2(Math.max(0, opts.qty));
  if (addQty <= 0) return batches;
  if (opts.batchId && batches.some((b) => b.id === opts.batchId)) {
    return batches.map((b) => (b.id === opts.batchId ? { ...b, qtyRemaining: round2(b.qtyRemaining + addQty) } : b));
  }
  const code = opts.itemCode.trim().toUpperCase();
  const idx = batches.findIndex((b) => b.itemCode.trim().toUpperCase() === code && b.warehouseId === opts.warehouseId);
  if (idx >= 0 && !opts.batchNo && !opts.expiryDate) {
    return batches.map((b, i) => (i === idx ? { ...b, qtyRemaining: round2(b.qtyRemaining + addQty) } : b));
  }
  return [
    {
      id: makeLocalId("BAT"),
      itemCode: code,
      warehouseId: opts.warehouseId,
      batchNo: opts.batchNo?.trim() || `RET-${opts.date.replace(/-/g, "")}`,
      expiryDate: opts.expiryDate?.trim() || "",
      receivedDate: opts.date,
      qtyReceived: addQty,
      qtyRemaining: addQty,
      unitCost: round2(Math.max(0, opts.unitCost)),
    },
    ...batches,
  ];
}

// 3. Live POS Promotions & Customer Loyalty
export interface PromoCartLineInput {
  itemCode: string;
  category?: string;
  quantity: number;
  unitPrice: number;
}

export interface EvaluatedPromoLine {
  itemCode: string;
  promoId: string;
  promoName: string;
  discount: number;
  freeQty: number;
}

export function isPromoActiveOnDate(rule: PromoRule, dateIso: string): boolean {
  if (!rule.active) return false;
  if (rule.startDate && dateIso < rule.startDate) return false;
  if (rule.endDate && dateIso > rule.endDate) return false;
  return true;
}

export function evaluateCartPromotions(
  cartLines: PromoCartLineInput[],
  promos: PromoRule[],
  dateIso: string,
): { totalDiscount: number; appliedLines: EvaluatedPromoLine[] } {
  const activePromos = promos.filter((p) => isPromoActiveOnDate(p, dateIso));
  if (activePromos.length === 0 || cartLines.length === 0) return { totalDiscount: 0, appliedLines: [] };
  const appliedLines: EvaluatedPromoLine[] = [];
  for (const line of cartLines) {
    const code = line.itemCode.trim().toUpperCase();
    const cat = (line.category ?? "").trim().toLowerCase();
    let best: EvaluatedPromoLine | null = null;
    for (const rule of activePromos) {
      const target = (rule.targetCode ?? "").trim();
      const matches =
        rule.scope === "all" ||
        (rule.scope === "item" && target.toUpperCase() === code) ||
        (rule.scope === "category" && cat && target.toLowerCase() === cat);
      if (!matches) continue;
      const res = computePromoDiscount({
        quantity: line.quantity, unitPrice: line.unitPrice, promoType: rule.promoType,
        percent: rule.percent, buyX: rule.buyX, getY: rule.getY,
      });
      if (res.discount > 0 && (!best || res.discount > best.discount)) {
        best = { itemCode: line.itemCode, promoId: rule.id, promoName: rule.name, discount: res.discount, freeQty: res.freeQty };
      }
    }
    if (best) appliedLines.push(best);
  }
  return { totalDiscount: round2(appliedLines.reduce((s, l) => s + l.discount, 0)), appliedLines };
}

export function computeLoyaltyRedemption(
  account: CustomerLoyaltyAccount | undefined,
  requestedPoints: number,
  maxDiscountAllowed: number,
  config: LoyaltyConfig = DEFAULT_LOYALTY_CONFIG,
): { pointsToRedeem: number; discountAmount: number; error?: string } {
  if (!config.enabled || requestedPoints <= 0) return { pointsToRedeem: 0, discountAmount: 0 };
  const req = Math.floor(requestedPoints);
  const avail = Math.floor(account?.pointsBalance ?? 0);
  if (avail < config.minRedeemPoints) {
    return { pointsToRedeem: 0, discountAmount: 0, error: `الرصيد المتاح (${avail}) أقل من الحد الأدنى للاستبدال (${config.minRedeemPoints} نقطة).` };
  }
  if (req > avail) {
    return { pointsToRedeem: 0, discountAmount: 0, error: `النقاط المطلوبة (${req}) تتجاوز رصيد العميل (${avail}).` };
  }
  const pv = config.pointValue > 0 ? config.pointValue : 1;
  const maxPtsByTotal = Math.floor(Math.max(0, maxDiscountAllowed) / pv);
  const pointsToRedeem = Math.max(0, Math.min(req, maxPtsByTotal));
  return { pointsToRedeem, discountAmount: round2(pointsToRedeem * pv) };
}

export function applyLoyaltyAfterSale(
  accounts: Record<string, CustomerLoyaltyAccount>,
  params: {
    partyId: string;
    partyName: string;
    date: string;
    netSaleAmount: number;
    redeemedPoints: number;
    redeemedDiscount: number;
    entryNo?: string;
    config?: LoyaltyConfig;
  },
): { nextAccounts: Record<string, CustomerLoyaltyAccount>; earnedPoints: number } {
  const cfg = params.config ?? DEFAULT_LOYALTY_CONFIG;
  if (!cfg.enabled || !params.partyId.trim()) return { nextAccounts: accounts, earnedPoints: 0 };
  const id = params.partyId.trim();
  const prev: CustomerLoyaltyAccount = accounts[id] ?? {
    partyId: id, partyName: params.partyName.trim() || id, pointsEarned: 0, pointsRedeemed: 0, pointsBalance: 0, history: [],
  };
  const redeemed = Math.max(0, Math.min(prev.pointsBalance, Math.floor(params.redeemedPoints)));
  const earned = computeLoyaltyPoints(params.netSaleAmount, cfg.spendPerPoint);
  const nextHistory = [...prev.history];
  if (redeemed > 0) {
    nextHistory.unshift({ id: makeLocalId("LYL"), date: params.date, type: "redeem", points: redeemed, amountValue: round2(params.redeemedDiscount), entryNo: params.entryNo, note: "استبدال نقاط في فاتورة كاشير" });
  }
  if (earned > 0) {
    nextHistory.unshift({ id: makeLocalId("LYL"), date: params.date, type: "earn", points: earned, amountValue: round2(params.netSaleAmount), entryNo: params.entryNo, note: "مكافأة نقاط عن فاتورة بيع" });
  }
  return {
    nextAccounts: {
      ...accounts,
      [id]: {
        partyId: id,
        partyName: params.partyName.trim() || prev.partyName,
        pointsEarned: prev.pointsEarned + earned,
        pointsRedeemed: prev.pointsRedeemed + redeemed,
        pointsBalance: Math.max(0, prev.pointsBalance - redeemed + earned),
        history: nextHistory.slice(0, 120),
      },
    },
    earnedPoints: earned,
  };
}

// 4. Stocktake Variances, Spoilage, Sales Return & Purchase Return
export interface StocktakeVarianceLine {
  itemCode: string;
  itemName: string;
  unit: string;
  systemQty: number;
  countedQty: number;
  unitCost: number;
}

export function buildStocktakeVarianceEntries(input: {
  date: string;
  warehouseId: string;
  baseCurrency: CurCode;
  note?: string;
  opKeyPrefix?: string;
  lines: StocktakeVarianceLine[];
}): {
  shortageEntry: EntryInput | null;
  surplusEntry: EntryInput | null;
  shortageLines: { itemCode: string; diffQty: number; value: number }[];
  surplusLines: { itemCode: string; diffQty: number; value: number }[];
} {
  const shortageLines: { itemCode: string; itemName: string; unit: string; diffQty: number; unitCost: number; value: number }[] = [];
  const surplusLines: { itemCode: string; itemName: string; unit: string; diffQty: number; unitCost: number; value: number }[] = [];

  for (const l of input.lines) {
    const diff = round2(l.countedQty - l.systemQty);
    if (Math.abs(diff) <= 0.0001) continue;
    const cost = Math.max(0, l.unitCost);
    if (diff < 0) {
      const absQty = round2(Math.abs(diff));
      shortageLines.push({ itemCode: l.itemCode.trim().toUpperCase(), itemName: l.itemName, unit: l.unit || "حبة", diffQty: absQty, unitCost: cost, value: round2(absQty * cost) });
    } else {
      surplusLines.push({ itemCode: l.itemCode.trim().toUpperCase(), itemName: l.itemName, unit: l.unit || "حبة", diffQty: diff, unitCost: cost, value: round2(diff * cost) });
    }
  }

  const prefix = input.opKeyPrefix?.trim() || makeLocalId("STK");
  const noteSuffix = input.note?.trim() ? ` — ${input.note.trim()}` : "";

  let shortageEntry: EntryInput | null = null;
  const shortageTotal = round2(shortageLines.reduce((s, r) => s + r.value, 0));
  if (shortageLines.length > 0 && shortageTotal > 0) {
    const desc = `تسوية عجز جرد مخزني (${shortageLines.length} أصناف)${noteSuffix}`;
    shortageEntry = {
      date: input.date, type: "adjustment", cur: input.baseCurrency, rate: 1, auto: true, opKey: `${prefix}-SHORT`, desc,
      lines: [{ acc: "5210", dr: shortageTotal, cr: 0, memo: desc }, { acc: "1131", dr: 0, cr: shortageTotal, memo: desc }],
      document: {
        kind: "stockOut", partyId: "", partyName: "تسوية عجز جرد", paidAmount: 0, dueAmount: 0, warehouseId: input.warehouseId,
        note: input.note?.trim() || undefined,
        lines: shortageLines.map((r) => ({ itemCode: r.itemCode, itemName: r.itemName, unit: r.unit, quantity: r.diffQty, unitPrice: r.unitCost, lineTotal: r.value, costTotal: r.value })),
      },
    };
  }

  let surplusEntry: EntryInput | null = null;
  const surplusTotal = round2(surplusLines.reduce((s, r) => s + r.value, 0));
  if (surplusLines.length > 0 && surplusTotal > 0) {
    const desc = `تسوية فائض جرد مخزني (${surplusLines.length} أصناف)${noteSuffix}`;
    surplusEntry = {
      date: input.date, type: "adjustment", cur: input.baseCurrency, rate: 1, auto: true, opKey: `${prefix}-SURP`, desc,
      lines: [{ acc: "1131", dr: surplusTotal, cr: 0, memo: desc }, { acc: "4202", dr: 0, cr: surplusTotal, memo: desc }],
      document: {
        kind: "stockIn", partyId: "", partyName: "تسوية فائض جرد", paidAmount: 0, dueAmount: 0, warehouseId: input.warehouseId,
        note: input.note?.trim() || undefined,
        lines: surplusLines.map((r) => ({ itemCode: r.itemCode, itemName: r.itemName, unit: r.unit, quantity: r.diffQty, unitPrice: r.unitCost, lineTotal: r.value, costTotal: r.value })),
      },
    };
  }

  return {
    shortageEntry,
    surplusEntry,
    shortageLines: shortageLines.map(({ itemCode, diffQty, value }) => ({ itemCode, diffQty, value })),
    surplusLines: surplusLines.map(({ itemCode, diffQty, value }) => ({ itemCode, diffQty, value })),
  };
}

export function buildSpoilageWriteOffEntry(input: {
  date: string; warehouseId: string; itemCode: string; itemName: string; unit: string;
  quantity: number; unitCost: number; reason: string; batchNo?: string; baseCurrency: CurCode; opKey?: string;
}): EntryInput | null {
  const qty = round2(Math.max(0, input.quantity));
  const cost = round2(Math.max(0, input.unitCost));
  const total = round2(qty * cost);
  if (total <= 0) return null;
  const code = input.itemCode.trim().toUpperCase();
  const batchHint = input.batchNo?.trim() ? ` [دفعة: ${input.batchNo.trim()}]` : "";
  const desc = `إتلاف وشطب بضاعة: ${input.itemName} (${qty} ${input.unit})${batchHint} — ${input.reason || "تالف / منتهي"}`;
  return {
    date: input.date, type: "adjustment", cur: input.baseCurrency, rate: 1, auto: true,
    opKey: input.opKey?.trim() || makeLocalId("SPL-OP"), desc,
    lines: [{ acc: "5210", dr: total, cr: 0, memo: desc }, { acc: "1131", dr: 0, cr: total, memo: desc }],
    document: {
      kind: "stockOut", partyId: "", partyName: "تسوية تالف ومنتهي الصلاحية", paidAmount: 0, dueAmount: 0, warehouseId: input.warehouseId,
      note: input.reason || undefined,
      lines: [{ itemCode: code, itemName: input.itemName, unit: input.unit || "حبة", quantity: qty, unitPrice: cost, lineTotal: total, costTotal: total }],
    },
  };
}

export function buildSalesReturnEntry(input: {
  date: string; warehouseId: string; partyId?: string; partyName?: string; itemCode: string; itemName: string; unit: string;
  quantity: number; unitPrice: number; unitCost: number; taxRate?: number; refundMode: "cash" | "credit";
  settlementAccount?: string; reason?: string; baseCurrency: CurCode; opKey?: string;
}): EntryInput | null {
  const qty = round2(Math.max(0, input.quantity));
  const price = round2(Math.max(0, input.unitPrice));
  const cost = round2(Math.max(0, input.unitCost));
  const netRevenue = round2(qty * price);
  if (qty <= 0 || netRevenue <= 0) return null;
  const taxPct = Math.max(0, Math.min(100, input.taxRate ?? 0));
  const taxAmount = round2((netRevenue * taxPct) / 100);
  const totalRefund = round2(netRevenue + taxAmount);
  const cogsTotal = round2(qty * cost);
  const settlementAcc = input.settlementAccount?.trim() || "1101";
  const code = input.itemCode.trim().toUpperCase();
  const isCredit = input.refundMode === "credit" && Boolean(input.partyId?.trim());
  const desc = `مرتجع مبيعات: ${input.itemName} (${qty} ${input.unit})${input.partyName ? ` — ${input.partyName}` : ""}`;

  const lines: EntryInput["lines"] = [{ acc: "4102", dr: netRevenue, cr: 0, memo: desc }];
  if (taxAmount > 0) lines.push({ acc: "2103", dr: taxAmount, cr: 0, memo: `عكس ضريبة مبيعات (${taxPct}%)` });
  lines.push(
    isCredit
      ? { acc: "1121", dr: 0, cr: totalRefund, party: input.partyId!.trim(), memo: `تخفيض ذمة عميل — ${input.partyName || input.partyId}` }
      : { acc: settlementAcc, dr: 0, cr: totalRefund, memo: "رد نقدي لمرتجع مبيعات" },
  );
  if (cogsTotal > 0) {
    lines.push({ acc: "1131", dr: cogsTotal, cr: 0, memo: `إرجاع بضاعة للمخزون — ${input.itemName}` });
    lines.push({ acc: "5101", dr: 0, cr: cogsTotal, memo: `عكس تكلفة بضاعة مباعة — ${input.itemName}` });
  }

  return {
    date: input.date, type: "return", cur: input.baseCurrency, rate: 1, auto: true,
    opKey: input.opKey?.trim() || makeLocalId("SRT-OP"), desc, lines,
    document: {
      kind: "salesReturn", partyId: isCredit ? input.partyId!.trim() : (input.partyId?.trim() || ""),
      partyName: input.partyName?.trim() || "عميل نقدي",
      paidAmount: isCredit ? 0 : totalRefund, dueAmount: isCredit ? totalRefund : 0,
      settlementAccount: settlementAcc, warehouseId: input.warehouseId,
      subtotal: netRevenue, taxRate: taxPct, taxAmount, note: input.reason?.trim() || undefined,
      lines: [{ itemCode: code, itemName: input.itemName, unit: input.unit || "حبة", quantity: qty, unitPrice: price, lineTotal: netRevenue, costTotal: cogsTotal }],
    },
  };
}

export function buildPurchaseReturnEntry(input: {
  date: string; warehouseId: string; supplierId?: string; supplierName?: string; itemCode: string; itemName: string; unit: string;
  quantity: number; unitCost: number; taxRate?: number; refundMode: "cash" | "credit";
  settlementAccount?: string; reason?: string; baseCurrency: CurCode; opKey?: string;
}): EntryInput | null {
  const qty = round2(Math.max(0, input.quantity));
  const cost = round2(Math.max(0, input.unitCost));
  const netCost = round2(qty * cost);
  if (qty <= 0 || netCost <= 0) return null;
  const taxPct = Math.max(0, Math.min(100, input.taxRate ?? 0));
  const taxAmount = round2((netCost * taxPct) / 100);
  const totalRefund = round2(netCost + taxAmount);
  const settlementAcc = input.settlementAccount?.trim() || "1101";
  const code = input.itemCode.trim().toUpperCase();
  const isCredit = input.refundMode === "credit" && Boolean(input.supplierId?.trim());
  const desc = `مرتجع مشتريات: ${input.itemName} (${qty} ${input.unit})${input.supplierName ? ` — ${input.supplierName}` : ""}`;

  const lines: EntryInput["lines"] = [
    isCredit
      ? { acc: "2101", dr: totalRefund, cr: 0, party: input.supplierId!.trim(), memo: `تخفيض ذمة مورد — ${input.supplierName || input.supplierId}` }
      : { acc: settlementAcc, dr: totalRefund, cr: 0, memo: "استرداد نقدي من مورد" },
    { acc: "1131", dr: 0, cr: netCost, memo: `إخراج بضاعة مرتجعة للمورد — ${input.itemName}` },
  ];
  if (taxAmount > 0) lines.push({ acc: "2103", dr: 0, cr: taxAmount, memo: `عكس ضريبة مدخلات (${taxPct}%)` });

  return {
    date: input.date, type: "return", cur: input.baseCurrency, rate: 1, auto: true,
    opKey: input.opKey?.trim() || makeLocalId("PRT-OP"), desc, lines,
    document: {
      kind: "purchaseReturn", partyId: input.supplierId?.trim() || "",
      partyName: input.supplierName?.trim() || "مورد",
      paidAmount: isCredit ? 0 : totalRefund, dueAmount: isCredit ? totalRefund : 0,
      settlementAccount: settlementAcc, warehouseId: input.warehouseId,
      subtotal: netCost, taxRate: taxPct, taxAmount, note: input.reason?.trim() || undefined,
      lines: [{ itemCode: code, itemName: input.itemName, unit: input.unit || "حبة", quantity: qty, unitPrice: cost, lineTotal: netCost, costTotal: netCost }],
    },
  };
}

// 5. Real Computed Reports (GL-Reconciled)
const isActivePosted = (e: JEntry) => e.status === "posted" && !e.reversedBy && !e.reverses;

export interface ItemProfitabilityRow {
  itemCode: string; itemName: string; unit: string;
  qtySold: number; qtyReturned: number; netQty: number;
  grossRevenue: number; returnsRevenue: number; netRevenue: number;
  cogs: number; grossProfit: number; marginPct: number;
}

export function buildItemProfitabilityReport(
  entries: JEntry[],
  items: Item[],
  opts?: { fromDate?: string; toDate?: string },
): { rows: ItemProfitabilityRow[]; totalNetRevenue: number; totalCogs: number; totalGrossProfit: number; avgMarginPct: number } {
  const itemMap = new Map(items.map((i) => [i.code.trim().toUpperCase(), i]));
  const acc = new Map<string, ItemProfitabilityRow>();

  const ensure = (code: string, fallbackName: string, fallbackUnit: string): ItemProfitabilityRow => {
    const k = code.trim().toUpperCase();
    let row = acc.get(k);
    if (!row) {
      const it = itemMap.get(k);
      row = {
        itemCode: k, itemName: it?.name ?? fallbackName, unit: it?.unit ?? fallbackUnit,
        qtySold: 0, qtyReturned: 0, netQty: 0, grossRevenue: 0, returnsRevenue: 0, netRevenue: 0, cogs: 0, grossProfit: 0, marginPct: 0,
      };
      acc.set(k, row);
    }
    return row;
  };

  for (const e of entries) {
    if (!isActivePosted(e) || !e.document) continue;
    if (opts?.fromDate && e.date < opts.fromDate) continue;
    if (opts?.toDate && e.date > opts.toDate) continue;
    const rate = e.rate > 0 ? e.rate : 1;
    const kind = e.document.kind;
    if (kind !== "sale" && kind !== "salesReturn") continue;

    // Exclude line-level discounts already baked into lineTotal so netRevenue reconciles exactly with GL 4101 - 4102
    const docLines = e.document.lines;
    const lineGrossSum = docLines.reduce((s, l) => s + Math.max(0, l.lineTotal), 0);
    const docSubtotal = e.document.subtotal ?? lineGrossSum;
    const alreadySubtractedLineDisc = Math.max(0, docSubtotal - lineGrossSum);
    const invoiceLevelDisc = Math.max(0, (e.document.discountTotal ?? 0) - alreadySubtractedLineDisc);
    const effectiveNetDoc = Math.max(0, lineGrossSum - invoiceLevelDisc);
    const discountScale = lineGrossSum > 0 && invoiceLevelDisc > 0 ? Math.min(1, effectiveNetDoc / lineGrossSum) : 1;

    for (const l of docLines) {
      if (!l.itemCode) continue;
      const r = ensure(l.itemCode, l.itemName, l.unit);
      const rev = round2(l.lineTotal * discountScale * rate);
      const item = itemMap.get(l.itemCode.trim().toUpperCase());
      const cogs = round2((l.costTotal !== undefined ? l.costTotal : (item?.cost ?? 0) * l.quantity) * rate);
      if (kind === "sale") {
        r.qtySold = round2(r.qtySold + l.quantity);
        r.grossRevenue = round2(r.grossRevenue + rev);
        r.cogs = round2(r.cogs + cogs);
      } else {
        r.qtyReturned = round2(r.qtyReturned + l.quantity);
        r.returnsRevenue = round2(r.returnsRevenue + rev);
        r.cogs = round2(r.cogs - cogs);
      }
    }
  }

  const rows = Array.from(acc.values())
    .map((r) => {
      const netQty = round2(r.qtySold - r.qtyReturned);
      const netRevenue = round2(r.grossRevenue - r.returnsRevenue);
      const grossProfit = round2(netRevenue - r.cogs);
      const marginPct = netRevenue > 0 ? round2((grossProfit / netRevenue) * 100) : 0;
      return { ...r, netQty, netRevenue, grossProfit, marginPct };
    })
    .sort((a, b) => b.grossProfit - a.grossProfit);

  const totalNetRevenue = round2(rows.reduce((s, r) => s + r.netRevenue, 0));
  const totalCogs = round2(rows.reduce((s, r) => s + r.cogs, 0));
  const totalGrossProfit = round2(totalNetRevenue - totalCogs);
  return { rows, totalNetRevenue, totalCogs, totalGrossProfit, avgMarginPct: totalNetRevenue > 0 ? round2((totalGrossProfit / totalNetRevenue) * 100) : 0 };
}

export interface ItemMovementRow {
  date: string; entryNo: string; kind: string; label: string; partyName: string;
  warehouseId: string; qtyIn: number; qtyOut: number; runningBalance: number; unitPrice: number;
}

const MOVEMENT_LABELS: Record<string, string> = {
  opening: "رصيد افتتاحي", purchase: "شراء وتوريد", sale: "بيع", salesReturn: "مرتجع مبيعات",
  purchaseReturn: "مرتجع مشتريات", stockIn: "إدخال / فائض جرد", stockOut: "إخراج / تالف / عجز جرد", transfer: "تحويل مخزني",
};

export function buildItemMovementReport(
  entries: JEntry[], items: Item[], warehouses: Warehouse[], itemCode: string, warehouseId?: string,
): ItemMovementRow[] {
  const code = itemCode.trim().toUpperCase();
  const it = items.find((i) => i.code.trim().toUpperCase() === code);
  const openingWh = warehouses[0]?.id ?? "";
  const rows: ItemMovementRow[] = [];
  let running = 0;

  if (it && it.stock > 0 && (!warehouseId || warehouseId === openingWh)) {
    running = round2(it.stock);
    rows.push({ date: "—", entryNo: "OPEN", kind: "opening", label: MOVEMENT_LABELS.opening, partyName: "—", warehouseId: openingWh, qtyIn: running, qtyOut: 0, runningBalance: running, unitPrice: it.cost });
  }

  const ordered = entries
    .filter((e) => isActivePosted(e) && Boolean(e.document))
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no));

  for (const e of ordered) {
    const d = e.document!;
    for (const l of d.lines) {
      if (l.itemCode.trim().toUpperCase() !== code) continue;
      if (d.kind === "transfer") {
        if ((!warehouseId || warehouseId === d.fromWarehouseId) && d.fromWarehouseId) {
          running = round2(running - l.quantity);
          rows.push({ date: e.date, entryNo: e.no, kind: "transfer", label: "تحويل صادر", partyName: d.partyName, warehouseId: d.fromWarehouseId, qtyIn: 0, qtyOut: round2(l.quantity), runningBalance: running, unitPrice: l.unitPrice });
        }
        if ((!warehouseId || warehouseId === d.toWarehouseId) && d.toWarehouseId) {
          running = round2(running + l.quantity);
          rows.push({ date: e.date, entryNo: e.no, kind: "transfer", label: "تحويل وارد", partyName: d.partyName, warehouseId: d.toWarehouseId, qtyIn: round2(l.quantity), qtyOut: 0, runningBalance: running, unitPrice: l.unitPrice });
        }
        continue;
      }
      if (warehouseId && d.warehouseId && d.warehouseId !== warehouseId) continue;
      const isIn = d.kind === "purchase" || d.kind === "salesReturn" || d.kind === "stockIn";
      const isOut = d.kind === "sale" || d.kind === "purchaseReturn" || d.kind === "stockOut";
      if (!isIn && !isOut) continue;
      running = round2(running + (isIn ? l.quantity : -l.quantity));
      rows.push({ date: e.date, entryNo: e.no, kind: d.kind, label: MOVEMENT_LABELS[d.kind] ?? d.kind, partyName: d.partyName, warehouseId: d.warehouseId ?? "", qtyIn: isIn ? round2(l.quantity) : 0, qtyOut: isOut ? round2(l.quantity) : 0, runningBalance: running, unitPrice: l.unitPrice });
    }
  }
  return rows;
}

export interface SupplierSummaryRow {
  supplierId: string; supplierName: string; invoiceCount: number; totalPurchased: number;
  totalReturns: number; totalPaid: number; netPayable: number;
}

export function buildSupplierSummaryReport(entries: JEntry[], parties: Party[]): { rows: SupplierSummaryRow[]; totalPurchased: number; totalReturns: number; totalPayable: number } {
  const suppliers = new Map(parties.filter((p) => p.kind === "supplier").map((p) => [p.id, p]));
  const acc = new Map<string, SupplierSummaryRow>();
  const ensure = (id: string, fallbackName: string): SupplierSummaryRow => {
    let row = acc.get(id);
    if (!row) {
      const p = suppliers.get(id);
      row = { supplierId: id, supplierName: p?.name ?? fallbackName ?? id, invoiceCount: 0, totalPurchased: 0, totalReturns: 0, totalPaid: 0, netPayable: 0 };
      acc.set(id, row);
    }
    return row;
  };
  for (const p of suppliers.values()) ensure(p.id, p.name);

  for (const e of entries) {
    if (!isActivePosted(e)) continue;
    const rate = e.rate > 0 ? e.rate : 1;
    for (const l of e.lines) {
      if (l.acc === "2101" && l.party) {
        const r = ensure(l.party, l.party);
        r.netPayable = round2(r.netPayable + (l.cr - l.dr) * rate);
      }
    }
    const d = e.document;
    if (!d || !d.partyId) continue;
    if (d.kind === "purchase") {
      const r = ensure(d.partyId, d.partyName);
      r.invoiceCount += 1;
      r.totalPurchased = round2(r.totalPurchased + (d.paidAmount + d.dueAmount) * rate);
      r.totalPaid = round2(r.totalPaid + d.paidAmount * rate);
    } else if (d.kind === "purchaseReturn") {
      const r = ensure(d.partyId, d.partyName);
      r.totalReturns = round2(r.totalReturns + (d.paidAmount + d.dueAmount) * rate);
    } else if (d.kind === "payment") {
      const r = ensure(d.partyId, d.partyName);
      r.totalPaid = round2(r.totalPaid + d.paidAmount * rate);
    }
  }

  const rows = Array.from(acc.values())
    .filter((r) => r.invoiceCount > 0 || r.totalPurchased > 0 || r.totalReturns > 0 || Math.abs(r.netPayable) > 0.005)
    .sort((a, b) => b.netPayable - a.netPayable || b.totalPurchased - a.totalPurchased);

  return {
    rows,
    totalPurchased: round2(rows.reduce((s, r) => s + r.totalPurchased, 0)),
    totalReturns: round2(rows.reduce((s, r) => s + r.totalReturns, 0)),
    totalPayable: round2(rows.reduce((s, r) => s + r.netPayable, 0)),
  };
}

export interface CustomerSummaryRow {
  customerId: string; customerName: string; invoiceCount: number; totalSales: number;
  totalReturns: number; totalPaid: number; netReceivable: number;
  pointsEarned: number; pointsRedeemed: number; pointsBalance: number;
}

export function buildCustomerSummaryReport(
  entries: JEntry[], parties: Party[], loyaltyAccounts: Record<string, CustomerLoyaltyAccount> = {},
): { rows: CustomerSummaryRow[]; totalSales: number; totalReturns: number; totalReceivable: number; totalLoyaltyBalance: number } {
  const customers = new Map(parties.filter((p) => p.kind === "customer").map((p) => [p.id, p]));
  const acc = new Map<string, CustomerSummaryRow>();
  const ensure = (id: string, fallbackName: string): CustomerSummaryRow => {
    let row = acc.get(id);
    if (!row) {
      const p = customers.get(id);
      const lyl = loyaltyAccounts[id];
      row = {
        customerId: id, customerName: p?.name ?? lyl?.partyName ?? fallbackName ?? id,
        invoiceCount: 0, totalSales: 0, totalReturns: 0, totalPaid: 0, netReceivable: 0,
        pointsEarned: lyl?.pointsEarned ?? 0, pointsRedeemed: lyl?.pointsRedeemed ?? 0, pointsBalance: lyl?.pointsBalance ?? 0,
      };
      acc.set(id, row);
    }
    return row;
  };
  for (const p of customers.values()) ensure(p.id, p.name);
  for (const lyl of Object.values(loyaltyAccounts)) ensure(lyl.partyId, lyl.partyName);

  for (const e of entries) {
    if (!isActivePosted(e)) continue;
    const rate = e.rate > 0 ? e.rate : 1;
    for (const l of e.lines) {
      if (l.acc === "1121" && l.party) {
        const r = ensure(l.party, l.party);
        r.netReceivable = round2(r.netReceivable + (l.dr - l.cr) * rate);
      }
    }
    const d = e.document;
    if (!d || !d.partyId) continue;
    if (d.kind === "sale") {
      const r = ensure(d.partyId, d.partyName);
      r.invoiceCount += 1;
      r.totalSales = round2(r.totalSales + (d.paidAmount + d.dueAmount) * rate);
      r.totalPaid = round2(r.totalPaid + d.paidAmount * rate);
    } else if (d.kind === "salesReturn") {
      const r = ensure(d.partyId, d.partyName);
      r.totalReturns = round2(r.totalReturns + (d.paidAmount + d.dueAmount) * rate);
    } else if (d.kind === "receipt") {
      const r = ensure(d.partyId, d.partyName);
      r.totalPaid = round2(r.totalPaid + d.paidAmount * rate);
    }
  }

  const rows = Array.from(acc.values())
    .filter((r) => r.invoiceCount > 0 || r.totalSales > 0 || r.totalReturns > 0 || Math.abs(r.netReceivable) > 0.005 || r.pointsBalance > 0 || r.pointsEarned > 0)
    .sort((a, b) => b.netReceivable - a.netReceivable || b.totalSales - a.totalSales);

  return {
    rows,
    totalSales: round2(rows.reduce((s, r) => s + r.totalSales, 0)),
    totalReturns: round2(rows.reduce((s, r) => s + r.totalReturns, 0)),
    totalReceivable: round2(rows.reduce((s, r) => s + r.netReceivable, 0)),
    totalLoyaltyBalance: rows.reduce((s, r) => s + r.pointsBalance, 0),
  };
}
