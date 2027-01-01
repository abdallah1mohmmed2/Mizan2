import { round2, type CurCode } from "./format";
import type { EntryInput } from "./accounting";
import type { BillOfMaterial, Item, Party } from "./demo-data";
import type { FashionVariantRecord } from "./fashion-ops";
import type { ItemExtendedMeta, SavedPosReceipt } from "./items-pos-store";
import { validateImei, type MobileDeviceRecord } from "./tech-ops";

// =============================================================================
// Shared currency-safe cash account resolver
// =============================================================================
export function cashAccForCur(cur: CurCode): string {
  if (cur === "SAR") return "1112";
  if (cur === "USD") return "1113";
  return "1101";
}

export function resolveRealItemCost(
  items: Item[],
  nameOrCode: string,
  fallbackUnitCost = 0,
): { item: Item | null; unitCost: number; source: "item" | "manual" } {
  const clean = nameOrCode.trim().toLowerCase();
  if (clean) {
    const exact = items.find(
      (i) =>
        i.code.trim().toLowerCase() === clean ||
        (i.barcode || "").trim().toLowerCase() === clean ||
        i.name.trim().toLowerCase() === clean,
    );
    const matched = exact ?? items.find((i) => i.name.trim().toLowerCase().includes(clean) || clean.includes(i.name.trim().toLowerCase()));
    if (matched && Number(matched.cost) > 0) {
      return { item: matched, unitCost: round2(Number(matched.cost)), source: "item" };
    }
  }
  return { item: null, unitCost: Math.max(0, round2(Number(fallbackUnitCost) || 0)), source: "manual" };
}

export function computeCertificateMaterialTotal(lines: ProgressMaterialLine[]): number {
  return round2(
    lines
      .filter((l) => Number(l.qty) > 0 && Number(l.unitCost) > 0)
      .reduce((s, l) => s + round2(Number(l.qty) * Number(l.unitCost)), 0),
  );
}

// =============================================================================
// 1. Hospitality — Auto BOM/Recipe Deduction + Price-Free Kitchen Ticket (KOT)
// =============================================================================
export interface RecipeIngredientDeduction {
  itemCode: string;
  name: string;
  qty: number;
  unitCost: number;
  totalCost: number;
}

export function computeRecipeIngredientsForSale(
  soldLines: { itemCode: string; quantity: number }[],
  boms: BillOfMaterial[],
  items: Item[],
): RecipeIngredientDeduction[] {
  const activeBoms = boms.filter((b) => b.active !== false);
  if (activeBoms.length === 0) return [];
  const itemMap = new Map(items.map((it) => [it.code, it]));
  const totals = new Map<string, number>();

  for (const line of soldLines) {
    const bom = activeBoms.find((b) => b.finishedItemCode === line.itemCode);
    if (!bom || !bom.components?.length || bom.outputQty <= 0) continue;
    const batches = line.quantity / bom.outputQty;
    for (const comp of bom.components) {
      if (!comp.itemCode || comp.quantity <= 0) continue;
      totals.set(comp.itemCode, round2((totals.get(comp.itemCode) ?? 0) + comp.quantity * batches));
    }
  }

  const out: RecipeIngredientDeduction[] = [];
  for (const [itemCode, qty] of totals.entries()) {
    const it = itemMap.get(itemCode);
    const unitCost = round2(Math.max(0, it?.cost ?? 0));
    out.push({
      itemCode,
      name: it?.name ?? itemCode,
      qty: round2(qty),
      unitCost,
      totalCost: round2(qty * unitCost),
    });
  }
  return out;
}

export function buildRecipeDeductionEntry(input: {
  date: string;
  entryNo: string;
  ingredients: RecipeIngredientDeduction[];
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const valid = input.ingredients.filter((i) => i.qty > 0 && i.totalCost > 0);
  const total = round2(valid.reduce((s, i) => s + i.totalCost, 0));
  if (valid.length === 0 || total <= 0) return null;
  return {
    date: input.date,
    desc: `خصم مكونات وجبات تلقائي — فاتورة ${input.entryNo}`,
    type: "manual",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "5101", dr: total, cr: 0, memo: `تكلفة مكونات وجبات ${input.entryNo}` },
      { acc: "1131", dr: 0, cr: total, memo: valid.map((v) => `${v.name} (${v.qty})`).join("، ").slice(0, 140) },
    ],
  };
}

export interface KitchenTicketPayload {
  ticketNo: string;
  date: string;
  timestamp: string;
  channelAndRef: string;
  note: string;
  items: { name: string; unit: string; quantity: number }[];
}

export function buildKitchenTicketPayload(receipt: SavedPosReceipt): KitchenTicketPayload {
  return {
    ticketNo: `KOT-${receipt.entryNo}`,
    date: receipt.date,
    timestamp: receipt.timestamp,
    channelAndRef: receipt.contextSummary || "صالة / مطبخ",
    note: receipt.orderNote || "",
    items: receipt.items.map((it) => ({
      name: it.name,
      unit: it.unit,
      quantity: it.quantity,
    })),
  };
}

// =============================================================================
// 2. Stations — Direct Inventory Movement Links (Fuel / Gas / Solar)
// =============================================================================
export type StationAdjustmentKind = "fuel_shortage" | "fuel_surplus" | "solar_scrap" | "warranty_replace" | "gas_exchange";

export function buildStationStockAdjustmentEntry(input: {
  kind: StationAdjustmentKind;
  date: string;
  refNo: string;
  label: string;
  qty: number;
  unitCost: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const qty = Math.abs(round2(input.qty));
  const unitCost = Math.max(0, round2(input.unitCost));
  const amount = round2(qty * unitCost);
  if (amount <= 0) return null;
  const cur: CurCode = input.cur ?? "YER";
  const rate = input.rate ?? 1;

  if (input.kind === "solar_scrap") {
    return {
      date: input.date,
      desc: `استلام سكراب/مستعمل للمخزون — ${input.refNo} (${input.label})`,
      type: "manual",
      cur,
      rate,
      auto: true,
      lines: [
        { acc: "1131", dr: amount, cr: 0, memo: `دخول مخزون سكراب (${qty})` },
        { acc: cashAccForCur(cur), dr: 0, cr: amount, memo: `مقابل شراء/استبدال سكراب ${input.refNo}` },
      ],
    };
  }
  if (input.kind === "fuel_surplus") {
    return {
      date: input.date,
      desc: `تسوية فائض مخزون محطة — ${input.refNo} (${input.label})`,
      type: "manual",
      cur,
      rate,
      auto: true,
      lines: [
        { acc: "1131", dr: amount, cr: 0, memo: `إضافة فائض قراءة/معايرة (${qty})` },
        { acc: "5210", dr: 0, cr: amount, memo: `تسوية فائض مخزني ${input.refNo}` },
      ],
    };
  }
  if (input.kind === "gas_exchange") {
    return {
      date: input.date,
      desc: `حركة استبدال أسطوانات غاز — ${input.refNo} (${input.label})`,
      type: "manual",
      cur,
      rate,
      auto: true,
      lines: [
        { acc: "1131", dr: amount, cr: 0, memo: `دخول ممتلئ / تعديل عهدة (${qty})` },
        { acc: "1131", dr: 0, cr: amount, memo: `خروج فارغ / تسليم ${input.refNo}` },
      ],
    };
  }
  // fuel_shortage | warranty_replace
  return {
    date: input.date,
    desc:
      input.kind === "warranty_replace"
        ? `صرف جهاز بديل تحت الضمان من المخزون — ${input.refNo} (${input.label})`
        : `تسوية عجز/تبخر مخزون محطة — ${input.refNo} (${input.label})`,
    type: "manual",
    cur,
    rate,
    auto: true,
    lines: [
      { acc: "5210", dr: amount, cr: 0, memo: `تكلفة ${input.kind === "warranty_replace" ? "بديل ضمان" : "عجز"} ${input.refNo}` },
      { acc: "1131", dr: 0, cr: amount, memo: `خصم مخزون (${qty}) — ${input.label}` },
    ],
  };
}

// =============================================================================
// 3. Construction — Raw Material Deduction from Progress Certificates (المستخلصات)
// =============================================================================
export interface ProgressMaterialLine {
  name: string;
  qty: number;
  unitCost: number;
}

export function buildProgressMaterialDeductionEntry(input: {
  date: string;
  refNo: string;
  projectLabel: string;
  materials: ProgressMaterialLine[];
  cur?: CurCode;
  rate?: number;
}): { entry: EntryInput | null; totalCost: number } {
  const valid = input.materials.filter((m) => m.qty > 0 && m.unitCost > 0);
  const totalCost = round2(valid.reduce((s, m) => s + round2(m.qty * m.unitCost), 0));
  if (valid.length === 0 || totalCost <= 0) return { entry: null, totalCost: 0 };
  return {
    totalCost,
    entry: {
      date: input.date,
      desc: `خصم خامات مستخلص/مشروع ${input.refNo} — ${input.projectLabel}`,
      type: "manual",
      cur: input.cur ?? "YER",
      rate: input.rate ?? 1,
      auto: true,
      lines: [
        { acc: "5101", dr: totalCost, cr: 0, memo: `خامات منصرفة للمستخلص ${input.refNo}` },
        { acc: "1131", dr: 0, cr: totalCost, memo: valid.map((m) => `${m.name} (${m.qty})`).join("، ").slice(0, 140) },
      ],
    },
  };
}

// =============================================================================
// 4. Agriculture — Seasonal Deferred Receipt Vouchers & Expiry/PHI Safety Alerts
// =============================================================================
export function buildSeasonalDeferredReceiptEntry(input: {
  date: string;
  dueDate: string;
  farmerName: string;
  seasonName: string;
  amount: number;
  cur?: CurCode;
  rate?: number;
  partyId?: string;
}): EntryInput | null {
  const amt = round2(Math.max(0, input.amount));
  if (amt <= 0) return null;
  const cur: CurCode = input.cur ?? "YER";
  return {
    date: input.date,
    desc: `سند قبض آجل مجدول لموسم «${input.seasonName}» — ${input.farmerName} (يستحق: ${input.dueDate})`,
    type: "receipt",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: cashAccForCur(cur), dr: amt, cr: 0, memo: `تحصيل دفعة موسم ${input.seasonName} — استحقاق ${input.dueDate}` },
      input.partyId
        ? { acc: "1121", dr: 0, cr: amt, party: input.partyId, memo: `تسوية ذمة موسمية ${input.farmerName}` }
        : { acc: "4101", dr: 0, cr: amt, memo: `إيراد/تحصيل موسمي مجدول ${input.farmerName}` },
    ],
  };
}

export interface AgriSafetyAlert {
  level: "danger" | "warn";
  title: string;
  detail: string;
}

export function getAgriSafetyAlert(meta: ItemExtendedMeta | undefined, todayISO: string): AgriSafetyAlert | null {
  if (!meta) return null;
  const exp = meta.expiryDate || meta.specs?.["تاريخ الانتهاء"] || meta.specs?.["expiry"] || meta.specs?.["انتهاء"];
  if (exp && /^\d{4}-\d{2}-\d{2}$/.test(exp.trim())) {
    const expMs = Date.parse(`${exp.trim()}T00:00:00Z`);
    const nowMs = Date.parse(`${todayISO}T00:00:00Z`);
    if (Number.isFinite(expMs) && Number.isFinite(nowMs)) {
      const days = Math.ceil((expMs - nowMs) / 86_400_000);
      if (days < 0) {
        return { level: "danger", title: "منتهي الصلاحية", detail: `انتهى في ${exp.trim()} (${Math.abs(days)} يوم مضت)` };
      }
      if (days <= 30) {
        return { level: "warn", title: "صلاحية وشيكة", detail: `ينتهي خلال ${days} يوم (${exp.trim()})` };
      }
    }
  }
  const phiRaw = meta.specs?.["فترة الأمان"] || meta.specs?.["PHI"] || meta.specs?.["safetyDays"];
  if (phiRaw && phiRaw.trim().length > 0) {
    return { level: "warn", title: `فترة أمان: ${phiRaw.trim()}`, detail: "نبّه المزارع بالتوقف عن الرش قبل الحصاد." };
  }
  return null;
}

// =============================================================================
// 5. Services / Van Sales — Virtual Van Warehouse & Transfer Linking
// =============================================================================
export function buildVanWarehouseName(repName: string, plate?: string): string {
  const cleanRep = repName.trim() || "مندوب";
  const cleanPlate = plate?.trim();
  return cleanPlate ? `سيارة: ${cleanRep} (${cleanPlate})` : `سيارة: ${cleanRep}`;
}

export function buildVanTransferEntry(input: {
  date: string;
  transferNo: string;
  fromWarehouse: string;
  toWarehouse: string;
  totalCost: number;
  direction: "load" | "return";
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const amt = round2(Math.max(0, input.totalCost));
  if (amt <= 0) return null;
  const label = input.direction === "load" ? "تحميل صباحي للسيارة" : "إرجاع مسائي من السيارة";
  return {
    date: input.date,
    desc: `تحويل مخزني (${label}) ${input.transferNo}: ${input.fromWarehouse} ← ${input.toWarehouse}`,
    type: "manual",
    cur: input.cur ?? "YER",
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "1131", dr: amt, cr: 0, memo: `استلام في ${input.toWarehouse}` },
      { acc: "1131", dr: 0, cr: amt, memo: `صرف من ${input.fromWarehouse}` },
    ],
  };
}

// =============================================================================
// 6. Tech POS — Serial/IMEI Guard + Trade-in Offset
// =============================================================================
export function validateCartSerials(
  rows: { name: string; serialNo?: string; requireSerial?: boolean; requireImei?: boolean }[],
): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    if (!r.requireSerial && !r.requireImei) continue;
    const val = (r.serialNo ?? "").trim().toUpperCase();
    if (!val) {
      errs.push(`الصنف «${r.name}» يتطلب إدخال ${r.requireImei ? "IMEI (15 رقم)" : "الرقم التسلسلي"}.`);
      continue;
    }
    if (r.requireImei && !validateImei(val)) {
      errs.push(`رقم IMEI غير صحيح للصنف «${r.name}» — يجب إدخال 15 رقماً صالحاً.`);
      continue;
    }
    if (!r.requireImei && val.length < 4) {
      errs.push(`الرقم التسلسلي للصنف «${r.name}» قصير جداً (4 أحرف/أرقام على الأقل).`);
      continue;
    }
    if (seen.has(val)) {
      errs.push(`تكرار الرقم التسلسلي/IMEI (${val}) داخل نفس الفاتورة.`);
      continue;
    }
    seen.add(val);
  }
  return errs;
}

export function buildPosTradeInEntry(input: {
  date: string;
  invoiceNo: string;
  deviceLabel: string;
  serialOrImei: string;
  tradeInValue: number;
  cur?: CurCode;
  rate?: number;
}): EntryInput | null {
  const amt = round2(Math.max(0, input.tradeInValue));
  if (amt <= 0) return null;
  const cur: CurCode = input.cur ?? "YER";
  return {
    date: input.date,
    desc: `استبدال جهاز مستعمل (Trade-in) ضمن فاتورة ${input.invoiceNo}: ${input.deviceLabel} [${input.serialOrImei || "بدون سيريال"}]`,
    type: "manual",
    cur,
    rate: input.rate ?? 1,
    auto: true,
    lines: [
      { acc: "1131", dr: amt, cr: 0, memo: `دخول مستعمل ${input.deviceLabel}` },
      { acc: cashAccForCur(cur), dr: 0, cr: amt, memo: `مقاصة استبدال بفاتورة ${input.invoiceNo}` },
    ],
  };
}

// =============================================================================
// 7. Fashion POS — In-Invoice Direct Exchange Net Calculation
// =============================================================================
export function computePosExchangeNet(input: {
  saleSubtotal: number;
  exchangeCredit: number;
  discount: number;
  taxRate: number;
}): { grossSale: number; exchangeCredit: number; taxable: number; taxAmount: number; netDue: number; refundToCustomer: number } {
  const grossSale = round2(Math.max(0, input.saleSubtotal));
  const exchangeCredit = round2(Math.max(0, input.exchangeCredit));
  const disc = round2(Math.max(0, input.discount));
  const afterDisc = round2(grossSale - disc - exchangeCredit);
  const taxable = Math.max(0, afterDisc);
  const taxPct = Math.max(0, Math.min(100, Number(input.taxRate) || 0));
  const taxAmount = taxPct > 0 ? round2((taxable * taxPct) / 100) : 0;
  const signed = round2(afterDisc + taxAmount);
  return {
    grossSale,
    exchangeCredit,
    taxable,
    taxAmount,
    netDue: Math.max(0, signed),
    refundToCustomer: signed < 0 ? round2(Math.abs(signed)) : 0,
  };
}

// =============================================================================
// 8. Sub-Record Sync Helpers (Fashion Variants, Tech Serials/Warranty, Agri AR)
// =============================================================================
export function deductSoldFashionVariants(
  variants: FashionVariantRecord[],
  soldLines: { variantId?: string; variantBarcode?: string; quantity: number }[],
): { nextVariants: FashionVariantRecord[]; deductedCount: number } {
  const byId = new Map<string, number>();
  const byBarcode = new Map<string, number>();
  for (const line of soldLines) {
    const qty = Math.max(0, round2(Number(line.quantity) || 0));
    if (qty <= 0) continue;
    if (line.variantId) byId.set(line.variantId, round2((byId.get(line.variantId) ?? 0) + qty));
    else if (line.variantBarcode) {
      const bc = line.variantBarcode.trim().toUpperCase();
      byBarcode.set(bc, round2((byBarcode.get(bc) ?? 0) + qty));
    }
  }
  if (byId.size === 0 && byBarcode.size === 0) return { nextVariants: variants, deductedCount: 0 };

  let deductedCount = 0;
  const nextVariants = variants.map((v) => {
    const qtyDrop = (byId.get(v.id) ?? 0) + (byBarcode.get((v.barcode || "").trim().toUpperCase()) ?? 0);
    if (qtyDrop <= 0) return v;
    deductedCount += 1;
    return {
      ...v,
      qty: Math.max(0, round2(v.qty - qtyDrop)),
      soldQty: round2((v.soldQty || 0) + qtyDrop),
    };
  });
  return { nextVariants, deductedCount };
}

export function buildSoldTechDeviceRecords(
  soldLines: { itemCode: string; name: string; unitPrice: number; quantity: number; serialNo?: string }[],
  existingDevices: MobileDeviceRecord[],
  ctx: { saleDate: string; entryNo: string; customerName?: string; customerPhone?: string; warrantyLabel?: string },
): MobileDeviceRecord[] {
  const seen = new Set(existingDevices.map((d) => (d.imeiOrBarcode || "").trim().toUpperCase()));
  const created: MobileDeviceRecord[] = [];
  for (const line of soldLines) {
    const serial = (line.serialNo ?? "").trim().toUpperCase();
    if (!serial || seen.has(serial)) continue;
    seen.add(serial);
    created.push({
      id: `POS-DEV-${ctx.entryNo}-${created.length + 1}`,
      kind: "device",
      recordKind: "sold",
      inStock: false,
      model: line.name,
      imeiOrBarcode: serial,
      condition: "new",
      warrantyLabel: ctx.warrantyLabel || `ضمان 12 شهر (فاتورة ${ctx.entryNo} · ${ctx.saleDate})`,
      price: round2(Math.max(0, Number(line.unitPrice) || 0)),
      qty: 0,
      buyerName: ctx.customerName || "عميل نقدي",
      buyerPhone: ctx.customerPhone || undefined,
      soldDate: ctx.saleDate,
      entryNo: ctx.entryNo,
    });
  }
  return created;
}

export function findMatchingCustomerPartyId(parties: Party[], name: string): string {
  const clean = name.trim().toLowerCase();
  if (!clean) return "";
  const customers = parties.filter((p) => p.active !== false && p.kind === "customer");
  const exact = customers.find((c) => c.name.trim().toLowerCase() === clean);
  if (exact) return exact.id;
  const fuzzy = customers.find(
    (c) => c.name.trim().toLowerCase().includes(clean) || clean.includes(c.name.trim().toLowerCase()),
  );
  return fuzzy?.id ?? "";
}
