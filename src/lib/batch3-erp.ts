/**
 * محرك الدفعة الثالثة (دوال نقية قابلة للاختبار بدون DOM أو React):
 * - نقطة البيع السريعة (POS) وإغلاق الورديات والضريبة
 * - التصنيع وقوائم المواد (BOM) وأوامر الإنتاج
 * - استيراد CSV الآمن (تحليل وتحقق من الحسابات والأطراف والأصناف)
 * - مصفوفة الصلاحيات المحلية للأدوار
 */
import type {
  AccType,
  Account,
  BillOfMaterial,
  Item,
  JEntry,
  JLine,
  Party,
  PosShift,
  UserRole,
} from "./demo-data";
import { round2, type CurCode } from "./format";
import { normalizeActivityId, resolveItemActivityId } from "./activity-isolation";
import { itemWarehouseBalance } from "./inventory";

/* ------------------------- POS والضريبة والورديات ------------------------- */

export interface PosCartItem {
  itemCode: string;
  quantity: number;
  unitPrice: number;
  lineDiscount?: number;
  /** Optional bonus free quantity (in base unit) delivered on top of billed quantity. */
  bonusFreeQty?: number;
  /** Optional exact COGS total computed from FEFO batch allocations for the full delivered quantity. */
  exactCostTotal?: number;
  /** Optional FEFO batch allocation breakdown persisted on the invoice document line for return traceability. */
  batchAllocations?: { batchId: string; batchNo: string; qty: number; unitCost: number }[];
  displayUnit?: string;
  unitFactor?: number;
  displayQty?: number;
}

export interface PosSplitPayment {
  cash: number;
  bank: number;
  credit: number;
  bankAccount?: string;
}

export interface PosCheckoutPlan {
  subtotal: number;
  discount: number;
  taxable: number;
  taxAmount: number;
  total: number;
  paidAmount: number;
  dueAmount: number;
  costTotal: number;
  documentLines: {
    itemCode: string;
    itemName: string;
    unit: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    costTotal: number;
    batchAllocations?: { batchId: string; batchNo: string; qty: number; unitCost: number }[];
    displayUnit?: string;
    unitFactor?: number;
    displayQty?: number;
  }[];
  entryLines: JLine[];
}

export function buildPosCheckoutPlan(input: {
  cart: PosCartItem[];
  items: Item[];
  entries: JEntry[];
  warehouses: import("./demo-data").Warehouse[];
  warehouseId: string;
  discount: number;
  taxRate: number; // percentage e.g. 15 for 15%
  paymentMode: "cash" | "credit" | "split";
  settlementAccount?: string;
  paidAmount?: number;
  cashAllocations?: { acc: string; dr: number; memo?: string }[];
  partyId?: string;
  split?: PosSplitPayment;
  /** Allows checkout when warehouse stock is 0 for service/non-stock business profiles. */
  allowZeroStock?: boolean;
}): { ok: true; plan: PosCheckoutPlan } | { ok: false; error: string } {
  if (!input.cart.length) return { ok: false, error: "سلة البيع فارغة." };
  if (!Number.isFinite(input.discount) || input.discount < 0) return { ok: false, error: "الخصم يجب أن يكون صفراً أو أكبر." };
  if (!Number.isFinite(input.taxRate) || input.taxRate < 0 || input.taxRate > 100) return { ok: false, error: "نسبة الضريبة يجب أن تكون بين 0 و 100%." };
  if (input.paymentMode === "cash" && !input.settlementAccount && !(input.cashAllocations && input.cashAllocations.length > 0)) return { ok: false, error: "اختر صندوق أو بنك التحصيل." };
  if (input.paymentMode === "credit" && !input.partyId) return { ok: false, error: "اختر العميل للبيع الآجل." };

  const requestedByCode = new Map<string, number>();
  const documentLines: PosCheckoutPlan["documentLines"] = [];
  let subtotal = 0;
  let lineDiscountsTotal = 0;
  let costTotal = 0;

  for (const row of input.cart) {
    const item = input.items.find((i) => i.code === row.itemCode && i.active !== false);
    if (!item) return { ok: false, error: `الصنف ${row.itemCode} غير موجود أو غير نشط.` };
    if (!Number.isFinite(row.quantity) || row.quantity <= 0) return { ok: false, error: `كمية الصنف «${item.name}» غير صالحة.` };
    if (!Number.isFinite(row.unitPrice) || row.unitPrice < 0) return { ok: false, error: `سعر الصنف «${item.name}» غير صالح.` };
    const factor = row.unitFactor && row.unitFactor > 0 ? row.unitFactor : 1;
    const isAlt = factor !== 1 && row.displayQty !== undefined;
    const displayQty = isAlt ? row.displayQty! : row.quantity;
    const paidBaseQty = isAlt ? round2(displayQty * factor) : row.quantity;
    const bonusFreeQty = round2(Math.max(0, row.bonusFreeQty ?? 0));
    const baseQty = round2(paidBaseQty + bonusFreeQty);
    if (!Number.isFinite(baseQty) || baseQty <= 0) return { ok: false, error: `كمية الصنف «${item.name}» غير صالحة.` };
    const lineDisc = round2(Math.max(0, row.lineDiscount ?? 0));
    const nextQty = round2((requestedByCode.get(item.code) ?? 0) + baseQty);
    requestedByCode.set(item.code, nextQty);
    const available = itemWarehouseBalance(input.entries, input.items, input.warehouses, item.code, input.warehouseId);
    if (!input.allowZeroStock && nextQty > available + 0.0001) {
      return { ok: false, error: `الرصيد المتاح للصنف «${item.name}» في المستودع (${available}) لا يكفي للكمية المطلوبة (${nextQty}${bonusFreeQty > 0 ? ` شاملة ${bonusFreeQty} مجانية` : ""}).` };
    }
    const grossLine = round2(displayQty * row.unitPrice);
    if (lineDisc > grossLine) return { ok: false, error: `خصم السطر للصنف «${item.name}» يتجاوز قيمة السطر.` };
    const lineTotal = round2(grossLine - lineDisc);
    const fallbackCost = input.allowZeroStock && available < nextQty ? 0 : round2(baseQty * item.cost);
    const lineCost =
      row.exactCostTotal !== undefined && Number.isFinite(row.exactCostTotal) && row.exactCostTotal >= 0
        ? round2(row.exactCostTotal)
        : fallbackCost;
    subtotal = round2(subtotal + grossLine);
    lineDiscountsTotal = round2(lineDiscountsTotal + lineDisc);
    costTotal = round2(costTotal + lineCost);
    documentLines.push({
      itemCode: item.code,
      itemName: item.name,
      unit: item.unit,
      quantity: baseQty,
      unitPrice: isAlt ? round2(row.unitPrice / factor) : row.unitPrice,
      lineTotal,
      costTotal: lineCost,
      ...(row.batchAllocations && row.batchAllocations.length > 0 ? { batchAllocations: row.batchAllocations } : {}),
      ...(isAlt ? { displayUnit: row.displayUnit ?? item.unit, unitFactor: factor, displayQty } : {}),
    });
  }

  const totalDiscount = round2(input.discount + lineDiscountsTotal);
  if (totalDiscount > subtotal) return { ok: false, error: "الخصم لا يمكن أن يتجاوز إجمالي الفاتورة." };
  const taxable = round2(subtotal - totalDiscount);
  const taxAmount = input.taxRate > 0 ? round2((taxable * input.taxRate) / 100) : 0;
  const total = round2(taxable + taxAmount);

  const debitLines: JLine[] = [];
  let paidAmount = 0;
  let dueAmount = 0;
  const validAllocs = (input.cashAllocations ?? []).filter((a) => Number.isFinite(a.dr) && a.dr > 0 && a.acc);

  if (input.paymentMode === "split") {
    const cash = round2(Math.max(0, input.split?.cash ?? 0));
    const bank = round2(Math.max(0, input.split?.bank ?? 0));
    const credit = round2(Math.max(0, input.split?.credit ?? 0));
    const sum = round2(cash + bank + credit);
    if (Math.abs(sum - total) >= 0.01) {
      return { ok: false, error: `مجموع الدفع المختلط (${sum}) لا يطابق إجمالي الفاتورة (${total}).` };
    }
    if (cash > 0) {
      if (!input.settlementAccount) return { ok: false, error: "اختر صندوق النقدية للدفع النقدي." };
      debitLines.push({ acc: input.settlementAccount, dr: cash, cr: 0, memo: "تحصيل نقدي – دفع مختلط" });
    }
    if (bank > 0) {
      if (!input.split?.bankAccount) return { ok: false, error: "اختر حساب البنك/الشبكة للدفع الإلكتروني." };
      debitLines.push({ acc: input.split.bankAccount, dr: bank, cr: 0, memo: "تحصيل بنكي/شبكة – دفع مختلط" });
    }
    if (credit > 0) {
      if (!input.partyId) return { ok: false, error: "اختر العميل للمبلغ الآجل." };
      debitLines.push({ acc: "1121", dr: credit, cr: 0, party: input.partyId, memo: "آجل – دفع مختلط" });
    }
    paidAmount = round2(cash + bank);
    dueAmount = credit;
  } else if (input.paymentMode === "cash") {
    paidAmount = total;
    dueAmount = 0;
    if (validAllocs.length > 0 && Math.abs(round2(validAllocs.reduce((s, a) => s + a.dr, 0)) - total) < 0.05) {
      for (const a of validAllocs) {
        debitLines.push({ acc: a.acc, dr: round2(a.dr), cr: 0, memo: a.memo ?? "تحصيل نقطة بيع" });
      }
    } else {
      debitLines.push({ acc: input.settlementAccount!, dr: total, cr: 0, memo: "تحصيل نقطة بيع" });
    }
  } else {
    const partialPaid = round2(Math.min(total, Math.max(0, input.paidAmount ?? 0)));
    paidAmount = partialPaid;
    dueAmount = round2(Math.max(0, total - partialPaid));
    if (partialPaid > 0) {
      if (validAllocs.length > 0 && Math.abs(round2(validAllocs.reduce((s, a) => s + a.dr, 0)) - partialPaid) < 0.05) {
        for (const a of validAllocs) {
          debitLines.push({ acc: a.acc, dr: round2(a.dr), cr: 0, memo: a.memo ?? "دفعة مقدمة نقطة بيع" });
        }
      } else {
        if (!input.settlementAccount) return { ok: false, error: "اختر صندوق التحصيل للدفعة المقدمة." };
        debitLines.push({ acc: input.settlementAccount, dr: partialPaid, cr: 0, memo: "دفعة مقدمة نقطة بيع" });
      }
    }
    if (dueAmount > 0) {
      debitLines.push({ acc: "1121", dr: dueAmount, cr: 0, party: input.partyId, memo: "بيع آجل نقطة بيع" });
    }
  }

  const entryLines: JLine[] = [
    ...debitLines,
    { acc: "4101", dr: 0, cr: taxable, memo: "إيراد مبيعات نقطة بيع" },
  ];
  if (taxAmount > 0) {
    entryLines.push({ acc: "2103", dr: 0, cr: taxAmount, memo: `ضريبة القيمة المضافة (${input.taxRate}%)` });
  }
  if (costTotal > 0) {
    entryLines.push({ acc: "5101", dr: costTotal, cr: 0, memo: "تكلفة بضاعة مباعة – نقطة بيع" });
    entryLines.push({ acc: "1131", dr: 0, cr: costTotal, memo: "صرف مخزون – نقطة بيع" });
  }

  return {
    ok: true,
    plan: { subtotal, discount: totalDiscount, taxable, taxAmount, total, paidAmount, dueAmount, costTotal, documentLines, entryLines },
  };
}

export function buildShiftCloseSummary(shift: PosShift, countedCash: number) {
  const expected = round2(
    shift.openingCash + shift.cashSales + (shift.cashIns ?? 0) - (shift.cashOuts ?? 0) - (shift.cashReturns ?? 0),
  );
  const counted = round2(Math.max(0, countedCash));
  const variance = round2(counted - expected); // + زيادة، - عجز
  const adjustmentLines: JLine[] =
    Math.abs(variance) < 0.005
      ? []
      : variance > 0
        ? [
            { acc: shift.cashAccount, dr: variance, cr: 0, memo: `زيادة نقدية عند إغلاق وردية ${shift.id}` },
            { acc: "4202", dr: 0, cr: variance, memo: `تسوية زيادة صندوق وردية ${shift.id}` },
          ]
        : [
            { acc: "5210", dr: round2(-variance), cr: 0, memo: `عجز نقدي عند إغلاق وردية ${shift.id}` },
            { acc: shift.cashAccount, dr: 0, cr: round2(-variance), memo: `تسوية عجز صندوق وردية ${shift.id}` },
          ];
  return { expected, counted, variance, adjustmentLines };
}

/* ------------------------- التصنيع وقوائم المواد (BOM) ------------------------- */

export interface ProductionPlan {
  rawCost: number;
  overheadCost: number;
  totalFinishedCost: number;
  unitFinishedCost: number;
  issueDocumentLines: { itemCode: string; itemName: string; unit: string; quantity: number; unitPrice: number; lineTotal: number; costTotal: number }[];
  receiptDocumentLines: { itemCode: string; itemName: string; unit: string; quantity: number; unitPrice: number; lineTotal: number; costTotal: number }[];
  issueEntryLines: JLine[];
  receiptEntryLines: JLine[];
}

export function buildProductionPlan(input: {
  bom: BillOfMaterial;
  batches: number;
  items: Item[];
  entries: JEntry[];
  warehouses: import("./demo-data").Warehouse[];
  warehouseId: string;
}): { ok: true; plan: ProductionPlan } | { ok: false; error: string } {
  if (!Number.isFinite(input.batches) || input.batches <= 0) {
    return { ok: false, error: "عدد الدفعات (batches) يجب أن يكون أكبر من صفر." };
  }
  const finished = input.items.find((i) => i.code === input.bom.finishedItemCode);
  if (!finished) return { ok: false, error: "الصنف المنتج النهائي غير موجود." };
  if (!input.bom.components.length) return { ok: false, error: "قائمة المواد (BOM) لا تحتوي على مكونات خام." };

  const outputQty = round2(input.bom.outputQty * input.batches);
  const issueDocumentLines: ProductionPlan["issueDocumentLines"] = [];
  let rawCost = 0;

  for (const comp of input.bom.components) {
    const rawItem = input.items.find((i) => i.code === comp.itemCode);
    if (!rawItem) return { ok: false, error: `المادة الخام ${comp.itemCode} غير موجودة.` };
    const reqQty = round2(comp.quantity * input.batches);
    if (reqQty <= 0) continue;
    const avail = itemWarehouseBalance(input.entries, input.items, input.warehouses, rawItem.code, input.warehouseId);
    if (reqQty > avail + 0.0001) {
      return { ok: false, error: `الرصيد المتاح للمادة الخام «${rawItem.name}» (${avail}) غير كافٍ للكمية المطلوبة (${reqQty}).` };
    }
    const lineCost = round2(reqQty * rawItem.cost);
    rawCost = round2(rawCost + lineCost);
    issueDocumentLines.push({
      itemCode: rawItem.code,
      itemName: rawItem.name,
      unit: rawItem.unit,
      quantity: reqQty,
      unitPrice: rawItem.cost,
      lineTotal: lineCost,
      costTotal: lineCost,
    });
  }

  const overheadCost = round2((input.bom.overheadCost || 0) * input.batches);
  const totalFinishedCost = round2(rawCost + overheadCost);
  const unitFinishedCost = round2(totalFinishedCost / outputQty);

  const issueEntryLines: JLine[] = [
    { acc: "5101", dr: rawCost, cr: 0, memo: `صرف مواد خام للتصنيع – ${finished.code}` },
    { acc: "1131", dr: 0, cr: rawCost, memo: `تخفيض مخزون خام – ${finished.code}` },
  ];

  const receiptEntryLines: JLine[] = [
    { acc: "1131", dr: totalFinishedCost, cr: 0, memo: `إضافة منتج تام – ${finished.code}` },
    { acc: "5101", dr: 0, cr: rawCost, memo: `تحميل تكلفة الخام على الإنتاج – ${finished.code}` },
  ];
  if (overheadCost > 0) {
    receiptEntryLines.push({ acc: "4202", dr: 0, cr: overheadCost, memo: `تحميل مصاريف تصنيع غير مباشرة – ${finished.code}` });
  }

  const receiptDocumentLines: ProductionPlan["receiptDocumentLines"] = [{
    itemCode: finished.code,
    itemName: finished.name,
    unit: finished.unit,
    quantity: outputQty,
    unitPrice: unitFinishedCost,
    lineTotal: totalFinishedCost,
    costTotal: totalFinishedCost,
  }];

  return {
    ok: true,
    plan: { rawCost, overheadCost, totalFinishedCost, unitFinishedCost, issueDocumentLines, receiptDocumentLines, issueEntryLines, receiptEntryLines },
  };
}

/* ------------------------- استيراد CSV الآمن ------------------------- */

/** محلل CSV يدعم علامات الاقتباس وBOM وCRLF دون تبعيات خارجية */
export function parseCsvText(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === "\"") {
        if (text[i + 1] === "\"") {
          field += "\"";
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === "\"") {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field.trim());
      field = "";
      if (row.some((cell) => cell !== "")) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== "")) rows.push(row);
  return rows;
}

export interface CsvImportPreview<T> {
  validRows: T[];
  errors: string[];
}

const VALID_ACC_TYPES: AccType[] = ["asset", "liability", "equity", "revenue", "expense"];
const VALID_CURS: CurCode[] = ["YER", "SAR", "USD"];

export function validateAccountCsv(rawText: string, existingAccounts: Account[]): CsvImportPreview<Account> {
  const rows = parseCsvText(rawText);
  if (rows.length < 2) return { validRows: [], errors: ["ملف CSV فارغ أو يحتوي على صف العناوين فقط."] };
  const validRows: Account[] = [];
  const errors: string[] = [];
  const existingCodes = new Set(existingAccounts.map((a) => a.code));
  const seen = new Set<string>();

  for (let i = 1; i < rows.length; i++) {
    const [code = "", name = "", typeRaw = "", parent = "", curRaw = ""] = rows[i];
    const lineNo = i + 1;
    const type = typeRaw.toLowerCase() as AccType;
    const cur = curRaw ? (curRaw.toUpperCase() as CurCode) : undefined;
    if (!/^\d{1,12}$/.test(code)) { errors.push(`سطر ${lineNo}: رمز الحساب «${code}» يجب أن يكون أرقاماً فقط.`); continue; }
    if (!name) { errors.push(`سطر ${lineNo}: اسم الحساب مطلوب.`); continue; }
    if (!VALID_ACC_TYPES.includes(type)) { errors.push(`سطر ${lineNo}: نوع الحساب «${typeRaw}» غير صالح (asset/liability/equity/revenue/expense).`); continue; }
    if (existingCodes.has(code) || seen.has(code)) { errors.push(`سطر ${lineNo}: رمز الحساب ${code} مكرر أو موجود مسبقاً.`); continue; }
    if (cur && !VALID_CURS.includes(cur)) { errors.push(`سطر ${lineNo}: العملة «${curRaw}» غير مدعومة.`); continue; }
    if (!parent || (!existingAccounts.some((a) => a.code === parent) && !seen.has(parent))) {
      errors.push(`سطر ${lineNo}: الحساب الرئيسي «${parent}» غير موجود.`); continue;
    }
    seen.add(code);
    validRows.push({ code, name, type, parent, leaf: true, ...(cur ? { cur } : {}) });
  }
  return { validRows, errors };
}

export function validatePartyCsv(rawText: string, existingParties: Party[]): CsvImportPreview<Omit<Party, "id">> {
  const rows = parseCsvText(rawText);
  if (rows.length < 2) return { validRows: [], errors: ["ملف CSV فارغ أو يحتوي على صف العناوين فقط."] };
  const validRows: Omit<Party, "id">[] = [];
  const errors: string[] = [];
  const existingNames = new Set(existingParties.map((p) => `${p.kind}:${p.name.trim().toLowerCase()}`));
  const seen = new Set<string>();

  for (let i = 1; i < rows.length; i++) {
    const [name = "", kindRaw = "", city = "", phone = "", limitRaw = "", curRaw = ""] = rows[i];
    const lineNo = i + 1;
    const kind = kindRaw.toLowerCase() === "supplier" || kindRaw === "مورد" ? "supplier" : kindRaw.toLowerCase() === "customer" || kindRaw === "عميل" ? "customer" : "";
    const limit = limitRaw ? Number(limitRaw) : undefined;
    const cur = curRaw ? (curRaw.toUpperCase() as CurCode) : undefined;
    if (!name) { errors.push(`سطر ${lineNo}: اسم العميل/المورد مطلوب.`); continue; }
    if (!kind) { errors.push(`سطر ${lineNo}: النوع غير صالح (customer/supplier أو عميل/مورد).`); continue; }
    if (!city) { errors.push(`سطر ${lineNo}: المدينة مطلوبة.`); continue; }
    if (limit !== undefined && (!Number.isFinite(limit) || limit < 0)) { errors.push(`سطر ${lineNo}: حد الائتمان غير صالح.`); continue; }
    if (cur && !VALID_CURS.includes(cur)) { errors.push(`سطر ${lineNo}: العملة «${curRaw}» غير مدعومة.`); continue; }
    const key = `${kind}:${name.trim().toLowerCase()}`;
    if (existingNames.has(key) || seen.has(key)) { errors.push(`سطر ${lineNo}: الطرف «${name}» مسجل مسبقاً.`); continue; }
    seen.add(key);
    validRows.push({ name, kind, city, phone, ...(limit !== undefined ? { limit } : {}), ...(cur ? { cur } : {}), active: true });
  }
  return { validRows, errors };
}

export interface ValidateItemCsvOptions {
  activeActivityId?: string;
  itemMeta?: Record<string, { activityId?: string } | undefined>;
}

export function validateItemCsv(
  rawText: string,
  existingItems: Item[],
  opts?: ValidateItemCsvOptions,
): CsvImportPreview<Omit<Item, "sold" | "prevSold">> {
  const rows = parseCsvText(rawText);
  if (rows.length < 2) return { validRows: [], errors: ["ملف CSV فارغ أو يحتوي على صف العناوين فقط."] };
  const validRows: Omit<Item, "sold" | "prevSold">[] = [];
  const errors: string[] = [];
  const defaultActivityId = normalizeActivityId(opts?.activeActivityId);
  const existingCodes = new Set(existingItems.map((it) => it.code.toUpperCase()));
  const existingBarcodesByActivity = new Set(
    existingItems
      .filter((it) => Boolean(it.barcode))
      .map((it) => `${resolveItemActivityId(it, opts?.itemMeta?.[it.code])}::${it.barcode}`),
  );
  const seenCodes = new Set<string>();
  const seenBarcodesByActivity = new Set<string>();

  for (let i = 1; i < rows.length; i++) {
    const [
      codeRaw = "",
      name = "",
      unit = "",
      costRaw = "0",
      priceRaw = "0",
      reorderRaw = "0",
      barcode = "",
      activityRaw = "",
    ] = rows[i];
    const lineNo = i + 1;
    const code = codeRaw.toUpperCase();
    const cost = Number(costRaw);
    const price = Number(priceRaw);
    const reorder = Number(reorderRaw);
    const activityId = activityRaw.trim()
      ? normalizeActivityId(activityRaw.trim())
      : defaultActivityId;
    const barcodeKey = `${activityId}::${barcode}`;
    if (!code || !name || !unit) { errors.push(`سطر ${lineNo}: الرمز والاسم ووحدة القياس مطلوبة.`); continue; }
    if (existingCodes.has(code) || seenCodes.has(code)) { errors.push(`سطر ${lineNo}: رمز الصنف ${code} مكرر.`); continue; }
    if (barcode && (existingBarcodesByActivity.has(barcodeKey) || seenBarcodesByActivity.has(barcodeKey))) {
      errors.push(`سطر ${lineNo}: الباركود ${barcode} مكرر ضمن نفس النشاط (${activityId}).`);
      continue;
    }
    if (![cost, price, reorder].every((v) => Number.isFinite(v) && v >= 0)) { errors.push(`سطر ${lineNo}: التكلفة أو السعر أو حد الطلب غير صالح.`); continue; }
    seenCodes.add(code);
    if (barcode) seenBarcodesByActivity.add(barcodeKey);
    validRows.push({ code, name, unit, cost, price, stock: 0, reorder, barcode, activityId, active: true });
  }
  return { validRows, errors };
}

/* ------------------------- الصلاحيات المحلية للأدوار ------------------------- */

export const ROLE_LABEL: Record<UserRole, string> = {
  admin: "مدير النظام",
  accountant: "محاسب",
  sales: "مبيعات ونقطة بيع",
  warehouse: "أمين مستودع",
  viewer: "مراقب / قراءة فقط",
};

export const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  admin: ["لوحة التحكم", "القيود اليومية", "المبيعات ونقطة البيع", "المشتريات والمخزون", "التصنيع والرواتب والأصول", "التقارير وإقفال الفترات", "النسخ الاحتياطي وترحيل العملة", "إدارة المستخدمين"],
  accountant: ["لوحة التحكم", "القيود اليومية", "سندات القبض والصرف", "الصناديق والبنوك", "الرواتب والأصول", "التقارير المالية"],
  sales: ["لوحة التحكم", "العملاء والموردون", "المبيعات ونقطة البيع", "المرتجعات"],
  warehouse: ["الأصناف والباركود", "المخزون والمستودعات", "التصنيع وقوائم المواد"],
  viewer: ["لوحة التحكم (عرض فقط)", "التقارير المالية (عرض فقط)", "سجل التدقيق (عرض فقط)"],
};
