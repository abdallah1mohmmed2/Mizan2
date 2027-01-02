import { activityStorageKey, resolveItemActivityId } from "./activity-isolation";
import type { Item, ItemAltUnit, JEntry, Warehouse } from "./demo-data";
import { round2 } from "./format";

export type AltUnit = ItemAltUnit;

export const DEFAULT_UNIT_CATALOG: string[] = [
  "قطعة", "حبة", "كرتون", "درزن", "باكت", "صندوق", "كيلو", "جرام",
  "لتر", "مل", "متر", "سم", "علبة", "كيس", "جالون", "طقم", "زوج",
];

export const UNIT_PRESETS: { name: string; factor: number }[] = [
  { name: "درزن", factor: 12 },
  { name: "كرتون", factor: 24 },
  { name: "باكت", factor: 6 },
  { name: "كيس", factor: 10 },
  { name: "صندوق", factor: 48 },
];

export interface ItemExtendedMeta {
  activityId?: string;
  category?: string;
  wholesalePrice?: number;
  minPrice?: number;
  shelfLocation?: string;
  batchNo?: string;
  expiryDate?: string;
  imageDataUrl?: string;
  altUnits?: AltUnit[];
  specs?: Record<string, string>;
}

export interface PosParkedItem {
  itemCode: string;
  name: string;
  unit: string;
  unitFactor: number;
  unitPrice: number;
  quantity: number;
  lineDiscount: number;
  available: number;
}

export interface ParkedCart {
  id: string;
  label: string;
  savedAt: string;
  partyId: string;
  discount: string;
  taxRate: string;
  items: PosParkedItem[];
}

export interface SavedPosReceipt {
  entryId: string;
  entryNo: string;
  date: string;
  timestamp: string;
  customerName: string;
  customerPhone?: string;
  paymentSummary: string;
  subtotal: number;
  discount: number;
  taxAmount: number;
  taxRate: number;
  total: number;
  paidAmount: number;
  changeDue: number;
  cashPaid?: number;
  bankPaid?: number;
  creditAmount?: number;
  tlvQr?: string;
  safetyWarnings?: string[];
  contextSummary?: string;
  orderNote?: string;
  items: { itemCode: string; name: string; unit: string; quantity: number; unitPrice: number; lineTotal: number; serialNo?: string }[];
}

export interface ItemMovementRow {
  entryId: string;
  entryNo: string;
  date: string;
  kind: string;
  label: string;
  warehouseName: string;
  qtyIn: number;
  qtyOut: number;
  runningBalance: number;
  unitPrice: number;
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota warnings.
  }
}

export const DEFAULT_ITEM_CATEGORIES: string[] = [
  "عام",
  "مواد غذائية",
  "مشروبات",
  "منظفات",
  "إلكترونيات",
  "ملابس",
  "أخرى",
];

function emitLocalEvent(name: string, companyId: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(name, { detail: { companyId } }));
}

export const loadAllItemMeta = (companyId: string) =>
  readJson<Record<string, ItemExtendedMeta>>(`mizan-item-meta:${companyId}`, {});

export const saveItemMeta = (companyId: string, itemCode: string, meta: ItemExtendedMeta): Record<string, ItemExtendedMeta> => {
  const all = loadAllItemMeta(companyId);
  all[itemCode.trim().toUpperCase()] = meta;
  writeJson(`mizan-item-meta:${companyId}`, all);
  emitLocalEvent("mizan-item-meta-updated", companyId);
  return all;
};

export const saveItemsMetaBatch = (
  companyId: string,
  patch: Record<string, ItemExtendedMeta>,
): Record<string, ItemExtendedMeta> => {
  const all = loadAllItemMeta(companyId);
  for (const [code, meta] of Object.entries(patch)) {
    all[code.trim().toUpperCase()] = meta;
  }
  writeJson(`mizan-item-meta:${companyId}`, all);
  emitLocalEvent("mizan-item-meta-updated", companyId);
  return all;
};

/** Deduplicates and trims a list of category names while preserving order. */
export function normalizeCategoryList(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const clean = raw.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

/** Validates adding a new category to the restricted category catalog. */
export function validateNewCategory(
  name: string,
  existing: string[],
): { ok: true; clean: string } | { ok: false; error: string } {
  const clean = name.trim();
  if (!clean) return { ok: false, error: "اسم الفئة مطلوب." };
  if (clean.length > 40) return { ok: false, error: "اسم الفئة يجب ألا يتجاوز 40 حرفاً." };
  if (existing.some((c) => c.trim().toLowerCase() === clean.toLowerCase())) {
    return { ok: false, error: `الفئة «${clean}» موجودة بالفعل.` };
  }
  return { ok: true, clean };
}

/** Validates removing a category (keeps at least one category available for items). */
export function validateRemoveCategory(
  name: string,
  existing: string[],
): { ok: true; next: string[] } | { ok: false; error: string } {
  const target = name.trim().toLowerCase();
  const next = existing.filter((c) => c.trim().toLowerCase() !== target);
  if (next.length === 0) {
    return { ok: false, error: "يجب الإبقاء على فئة واحدة على الأقل للأصناف." };
  }
  return { ok: true, next };
}

/** Returns restricted category options plus the current legacy value if editing an older item. */
export function getAllowedCategoryOptions(catalog: string[], currentValue?: string): string[] {
  const base = normalizeCategoryList(catalog);
  const cur = currentValue?.trim();
  if (cur && !base.some((c) => c.toLowerCase() === cur.toLowerCase())) {
    return [...base, cur];
  }
  return base;
}

export const loadCategoryCatalog = (
  companyId: string,
  activityId?: string,
  fallbackCategories?: string[],
): string[] => {
  const defaults = fallbackCategories && fallbackCategories.length > 0
    ? normalizeCategoryList(fallbackCategories)
    : [...DEFAULT_ITEM_CATEGORIES];
  if (typeof window === "undefined") return defaults;
  try {
    const key = activityStorageKey("mizan-item-categories", companyId, activityId);
    const raw = window.localStorage.getItem(key);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return defaults;
    const clean = normalizeCategoryList(parsed.filter((v): v is string => typeof v === "string"));
    return clean.length > 0 ? clean : defaults;
  } catch {
    return defaults;
  }
};

export const saveCategoryCatalog = (
  companyId: string,
  list: string[],
  activityId?: string,
  fallbackCategories?: string[],
): string[] => {
  const defaults = fallbackCategories && fallbackCategories.length > 0
    ? normalizeCategoryList(fallbackCategories)
    : [...DEFAULT_ITEM_CATEGORIES];
  const clean = normalizeCategoryList(list);
  const finalList = clean.length > 0 ? clean : defaults;
  writeJson(activityStorageKey("mizan-item-categories", companyId, activityId), finalList);
  emitLocalEvent("mizan-categories-updated", companyId);
  return finalList;
};

export const addCategoryToCatalog = (
  companyId: string,
  name: string,
  activityId?: string,
  fallbackCategories?: string[],
): { ok: true; list: string[]; added: string } | { ok: false; error: string } => {
  const current = loadCategoryCatalog(companyId, activityId, fallbackCategories);
  const check = validateNewCategory(name, current);
  if (!check.ok) return check;
  const list = saveCategoryCatalog(companyId, [...current, check.clean], activityId, fallbackCategories);
  return { ok: true, list, added: check.clean };
};

export const removeCategoryFromCatalog = (
  companyId: string,
  name: string,
  activityId?: string,
  fallbackCategories?: string[],
): { ok: true; list: string[] } | { ok: false; error: string } => {
  const current = loadCategoryCatalog(companyId, activityId, fallbackCategories);
  const check = validateRemoveCategory(name, current);
  if (!check.ok) return check;
  const list = saveCategoryCatalog(companyId, check.next, activityId, fallbackCategories);
  return { ok: true, list };
};

export const loadCategoryFunds = (companyId: string, activityId?: string): Record<string, string> =>
  readJson<Record<string, string>>(activityStorageKey("mizan-category-funds", companyId, activityId), {});

export const saveCategoryFunds = (
  companyId: string,
  map: Record<string, string>,
  activityId?: string,
): Record<string, string> => {
  writeJson(activityStorageKey("mizan-category-funds", companyId, activityId), map);
  emitLocalEvent("mizan-categories-updated", companyId);
  return map;
};

export const setCategoryFund = (
  companyId: string,
  category: string,
  accountCode: string,
  activityId?: string,
): Record<string, string> => {
  const current = loadCategoryFunds(companyId, activityId);
  const key = category.trim();
  if (!key) return current;
  const next = { ...current };
  if (accountCode.trim()) next[key] = accountCode.trim();
  else delete next[key];
  return saveCategoryFunds(companyId, next, activityId);
};

export const loadParkedCarts = (companyId: string, activityId?: string) =>
  readJson<ParkedCart[]>(activityStorageKey("mizan-pos-parked", companyId, activityId), []);

export const saveParkedCarts = (companyId: string, list: ParkedCart[], activityId?: string) =>
  writeJson(activityStorageKey("mizan-pos-parked", companyId, activityId), list);

export const loadLastPosReceipt = (companyId: string, activityId?: string) =>
  readJson<SavedPosReceipt | null>(activityStorageKey("mizan-pos-last-receipt", companyId, activityId), null);

export const saveLastPosReceipt = (companyId: string, receipt: SavedPosReceipt, activityId?: string) =>
  writeJson(activityStorageKey("mizan-pos-last-receipt", companyId, activityId), receipt);

export const loadUnitCatalog = (
  companyId: string,
  activityId?: string,
  suggestedUnits?: string[],
): string[] => {
  const custom = readJson<string[]>(activityStorageKey("mizan-unit-catalog", companyId, activityId), []);
  const base = suggestedUnits && suggestedUnits.length > 0
    ? suggestedUnits
    : DEFAULT_UNIT_CATALOG;
  return Array.from(new Set([...base, ...custom.map((u) => u.trim()).filter(Boolean)]));
};

export const addUnitToCatalog = (
  companyId: string,
  unitName: string,
  activityId?: string,
  suggestedUnits?: string[],
): string[] => {
  const clean = unitName.trim();
  const current = loadUnitCatalog(companyId, activityId, suggestedUnits);
  if (!clean || current.some((u) => u.toLowerCase() === clean.toLowerCase())) return current;
  const key = activityStorageKey("mizan-unit-catalog", companyId, activityId);
  const custom = readJson<string[]>(key, []);
  writeJson(key, [...custom, clean]);
  return [...current, clean];
};

/** Returns effective alternate units from Item (preferred, synced) falling back to legacy itemMeta. */
export function getEffectiveAltUnits(item: Item | undefined, meta?: ItemExtendedMeta): AltUnit[] {
  if (!item) return [];
  const source = item.altUnits && item.altUnits.length > 0 ? item.altUnits : (meta?.altUnits ?? []);
  return source.filter((u) => u.name.trim() && Number.isFinite(u.factor) && u.factor > 0);
}

/** Validates an alternate unit entry before adding or updating it. */
export function validateAltUnit(
  candidate: AltUnit,
  baseUnit: string,
  existingUnits: AltUnit[],
  otherBarcodes: string[],
  editingIndex?: number,
): { ok: true; clean: AltUnit } | { ok: false; error: string } {
  const name = candidate.name.trim();
  const base = baseUnit.trim();
  if (!name) return { ok: false, error: "اسم الوحدة الإضافية مطلوب." };
  if (base && name.toLowerCase() === base.toLowerCase()) {
    return { ok: false, error: `اسم الوحدة «${name}» يطابق الوحدة الأساسية للصنف.` };
  }
  const dupName = existingUnits.some(
    (u, i) => i !== editingIndex && u.name.trim().toLowerCase() === name.toLowerCase(),
  );
  if (dupName) return { ok: false, error: `الوحدة «${name}» مضافة مسبقاً لهذا الصنف.` };

  const factor = Number(candidate.factor);
  if (!Number.isFinite(factor) || factor <= 0) {
    return { ok: false, error: "معامل التحويل يجب أن يكون رقماً أكبر من صفر." };
  }
  if (Math.abs(factor - 1) < 1e-9) {
    return { ok: false, error: "معامل التحويل (1) يطابق الوحدة الأساسية؛ أدخل عدداً أكبر أو كسراً عشرياً." };
  }

  const price = Number(candidate.price);
  if (!Number.isFinite(price) || price < 0) return { ok: false, error: "سعر البيع للوحدة غير صالح." };

  const optionalNum = (v: number | undefined, label: string): string | null => {
    if (v === undefined || Number.isNaN(v)) return null;
    if (!Number.isFinite(v) || v < 0) return `${label} غير صالح.`;
    return null;
  };
  const costErr = optionalNum(candidate.cost, "سعر الشراء");
  if (costErr) return { ok: false, error: costErr };
  const whErr = optionalNum(candidate.wholesalePrice, "سعر الجملة");
  if (whErr) return { ok: false, error: whErr };
  const minErr = optionalNum(candidate.minPrice, "الحد الأدنى للبيع");
  if (minErr) return { ok: false, error: minErr };

  const barcode = candidate.barcode?.trim() || "";
  if (barcode) {
    const dupInUnits = existingUnits.some((u, i) => i !== editingIndex && (u.barcode?.trim() || "") === barcode);
    if (dupInUnits || otherBarcodes.some((b) => b && b.trim() === barcode)) {
      return { ok: false, error: `الباركود ${barcode} مستخدم مسبقاً لصنف أو وحدة أخرى.` };
    }
  }

  return {
    ok: true,
    clean: {
      name,
      factor: round2(factor * 1000) / 1000,
      price: round2(price),
      ...(barcode ? { barcode } : {}),
      ...(candidate.cost !== undefined && candidate.cost >= 0 ? { cost: round2(candidate.cost) } : {}),
      ...(candidate.wholesalePrice !== undefined && candidate.wholesalePrice >= 0 ? { wholesalePrice: round2(candidate.wholesalePrice) } : {}),
      ...(candidate.minPrice !== undefined && candidate.minPrice >= 0 ? { minPrice: round2(candidate.minPrice) } : {}),
      ...(candidate.isDefaultSale ? { isDefaultSale: true } : {}),
      ...(candidate.isDefaultPurchase ? { isDefaultPurchase: true } : {}),
    },
  };
}

/** Finds an active item (and matching alt unit if an alternate-unit barcode was scanned). */
export function findItemByBarcodeOrUnit(
  items: Item[],
  itemMeta: Record<string, ItemExtendedMeta>,
  rawCode: string,
): { item: Item; altUnit?: AltUnit } | null {
  const code = rawCode.trim();
  if (!code) return null;
  const upper = code.toUpperCase();
  const direct = items.find((i) => i.active !== false && (i.barcode === code || i.code.toUpperCase() === upper));
  if (direct) return { item: direct };
  for (const item of items) {
    if (item.active === false) continue;
    const altUnits = getEffectiveAltUnits(item, itemMeta[item.code]);
    const hit = altUnits.find((u) => u.barcode && u.barcode.trim() === code);
    if (hit) return { item, altUnit: hit };
  }
  return null;
}

/** Formats a base-unit balance in terms of the largest alternate unit (e.g. "2 كرتون + 5 قطعة"). */
export function formatStockInAltUnits(baseQty: number, baseUnit: string, altUnits: AltUnit[]): string {
  const big = [...altUnits].filter((u) => u.factor > 1).sort((a, b) => b.factor - a.factor)[0];
  if (!big || baseQty < big.factor) return `${round2(baseQty)} ${baseUnit}`;
  const whole = Math.floor(baseQty / big.factor);
  const rem = round2(baseQty - whole * big.factor);
  return rem > 0 ? `${whole} ${big.name} + ${rem} ${baseUnit}` : `${whole} ${big.name}`;
}

/** Computes a valid EAN-13 check digit from 12 numeric digits. */
export function ean13CheckDigit(digits12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = Number(digits12[i]) || 0;
    sum += i % 2 === 0 ? d : d * 3;
  }
  const mod = sum % 10;
  return mod === 0 ? "0" : String(10 - mod);
}

/** Generates a unique internal EAN-13 barcode (prefix 200). */
export function generateBarcode(existing: string[], seedNumber?: number): string {
  const set = new Set(existing.filter(Boolean));
  let seq = seedNumber ?? existing.length + 1;
  for (let attempt = 0; attempt < 500; attempt++) {
    const body = `200${String(seq + attempt).padStart(9, "0")}`.slice(0, 12);
    const candidate = `${body}${ean13CheckDigit(body)}`;
    if (!set.has(candidate)) return candidate;
  }
  const fallback = `200${String(Math.floor(Math.random() * 1_000_000_000)).padStart(9, "0")}`.slice(0, 12);
  return `${fallback}${ean13CheckDigit(fallback)}`;
}

const DOC_KIND_LABEL: Record<string, string> = {
  sale: "فاتورة بيع",
  purchase: "فاتورة شراء",
  salesReturn: "مردود مبيعات",
  purchaseReturn: "مردود مشتريات",
  stockIn: "توريد / افتتاحي",
  stockOut: "صرف / تسوية نقص",
  transfer: "تحويل مخزني",
};

/** Computes chronological Stock Movement Card (كارت حركة الصنف) with running balance. */
export function getItemMovements(
  entries: JEntry[],
  item: Item | undefined,
  warehouses: Warehouse[],
  warehouseFilter = "",
): ItemMovementRow[] {
  if (!item) return [];
  const whName = (id?: string) => warehouses.find((w) => w.id === id)?.name ?? id ?? "—";
  const rows: Omit<ItemMovementRow, "runningBalance">[] = [];

  if (item.stock > 0 && (!warehouseFilter || warehouseFilter === warehouses[0]?.id)) {
    rows.push({
      entryId: "",
      entryNo: "OPEN",
      date: "0000-00-00",
      kind: "opening",
      label: "رصيد أول المدة",
      warehouseName: whName(warehouses[0]?.id),
      qtyIn: item.stock,
      qtyOut: 0,
      unitPrice: item.cost,
    });
  }

  const sorted = [...entries]
    .filter((e) => e.status === "posted" && !e.reversedBy && e.document)
    .sort((a, b) => (a.date + a.id).localeCompare(b.date + b.id));

  for (const e of sorted) {
    const doc = e.document!;
    for (const line of doc.lines) {
      if (line.itemCode !== item.code) continue;
      if (doc.kind === "transfer") {
        if ((!warehouseFilter || warehouseFilter === doc.fromWarehouseId)) {
          rows.push({
            entryId: e.id,
            entryNo: e.no,
            date: e.date,
            kind: "transferOut",
            label: `تحويل إلى ${whName(doc.toWarehouseId)}`,
            warehouseName: whName(doc.fromWarehouseId),
            qtyIn: 0,
            qtyOut: line.quantity,
            unitPrice: line.unitPrice,
          });
        }
        if ((!warehouseFilter || warehouseFilter === doc.toWarehouseId)) {
          rows.push({
            entryId: e.id,
            entryNo: e.no,
            date: e.date,
            kind: "transferIn",
            label: `تحويل من ${whName(doc.fromWarehouseId)}`,
            warehouseName: whName(doc.toWarehouseId),
            qtyIn: line.quantity,
            qtyOut: 0,
            unitPrice: line.unitPrice,
          });
        }
        continue;
      }

      if (warehouseFilter && doc.warehouseId !== warehouseFilter) continue;
      const defaultIn = doc.kind === "purchase" || doc.kind === "salesReturn" || doc.kind === "stockIn";
      const defaultOut = doc.kind === "sale" || doc.kind === "purchaseReturn" || doc.kind === "stockOut";
      const isIn = line.direction ? line.direction === "in" : defaultIn;
      const isOut = line.direction ? line.direction === "out" : defaultOut;
      if (!isIn && !isOut) continue;

      rows.push({
        entryId: e.id,
        entryNo: e.no,
        date: e.date,
        kind: doc.kind,
        label: line.direction
          ? `${line.direction === "in" ? "فائض جرد" : "عجز جرد"}${doc.partyName ? ` — ${doc.partyName}` : ""}`
          : `${DOC_KIND_LABEL[doc.kind] ?? doc.kind}${doc.partyName ? ` — ${doc.partyName}` : ""}`,
        warehouseName: whName(doc.warehouseId),
        qtyIn: isIn ? line.quantity : 0,
        qtyOut: isOut ? line.quantity : 0,
        unitPrice: line.unitPrice,
      });
    }
  }

  let running = 0;
  return rows.map((r) => {
    running = round2(running + r.qtyIn - r.qtyOut);
    return { ...r, runningBalance: running };
  });
}

/** Exports items array to CSV with UTF-8 BOM for clean Excel Arabic display. */
export function exportItemsCsv(
  items: Item[],
  meta: Record<string, ItemExtendedMeta>,
  balances: Record<string, number>,
): string {
  const esc = (v: unknown) => {
    const s = String(v ?? "");
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["الرمز", "الباركود", "الاسم", "القسم", "النشاط", "الوحدة", "وحدات إضافية", "التكلفة", "سعر البيع", "سعر الجملة", "الحد الأدنى", "الرف", "الرصيد", "حد الطلب", "مواصفات القسم"];
  const lines = [header.map(esc).join(",")];
  for (const it of items) {
    const m = meta[it.code] ?? {};
    const alts = getEffectiveAltUnits(it, m)
      .map((u) => `${u.name}×${u.factor}@${u.price}${u.barcode ? `[${u.barcode}]` : ""}`)
      .join(" | ");
    const specsText = m.specs
      ? Object.entries(m.specs).filter(([, v]) => v && v.trim()).map(([k, v]) => `${k}: ${v.trim()}`).join(" | ")
      : "";
    lines.push([
      it.code, it.barcode, it.name, m.category ?? "", resolveItemActivityId(it, m), it.unit, alts,
      it.cost, it.price, m.wholesalePrice ?? "", m.minPrice ?? "",
      m.shelfLocation ?? "", balances[it.code] ?? 0, it.reorder, specsText,
    ].map(esc).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}`;
}

export interface SplitPaymentInput {
  cash: number;
  bank: number;
  credit: number;
  cashAccount?: string;
  bankAccount?: string;
  partyId?: string;
}

/** Validates split payment totals match invoice total within rounding tolerance. */
export function validateSplitPayments(total: number, split: SplitPaymentInput): { ok: true } | { ok: false; error: string } {
  const cash = round2(Math.max(0, split.cash));
  const bank = round2(Math.max(0, split.bank));
  const credit = round2(Math.max(0, split.credit));
  const sum = round2(cash + bank + credit);
  if (Math.abs(sum - round2(total)) >= 0.01) {
    return { ok: false, error: `مجموع الدفع المختلط (${sum}) لا يطابق إجمالي الفاتورة (${round2(total)}).` };
  }
  if (cash > 0 && !split.cashAccount) return { ok: false, error: "اختر صندوق النقدية للدفع النقدي." };
  if (bank > 0 && !split.bankAccount) return { ok: false, error: "اختر حساب البنك/الشبكة للدفع الإلكتروني." };
  if (credit > 0 && !split.partyId) return { ok: false, error: "اختر العميل للمبلغ الآجل." };
  return { ok: true };
}
