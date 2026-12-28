import type { Item, JEntry, JLine, SourceDocumentLine } from "./demo-data";
import { round2, type CurCode } from "./format";
import { entryTotalBase } from "./accounting";

export type InvoiceKind = "sale" | "purchase";
export type InvoiceMode = "items" | "free";
export type InvoicePayStatus = "paid" | "partial" | "unpaid";

export interface CalcInvoiceLineInput {
  itemCode?: string;
  itemName: string;
  unit: string;
  quantity: number;
  unitFactor: number;
  unitPrice: number; // price per display unit
  discount: number; // flat discount per line in invoice currency
  isFree?: boolean;
  unitCostBase?: number; // base unit cost in company base currency
}

export interface CalcInvoiceResult {
  lineTotals: number[]; // net per line after line discount
  grossSubtotal: number;
  lineDiscounts: number;
  invoiceDiscount: number;
  totalDiscount: number;
  taxableBase: number;
  taxAmount: number;
  extraCharges: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  totalCostCur: number;
  belowCostLines: number[]; // indexes of sale lines priced below cost
}

export function computeInvoiceTotals(opts: {
  kind: InvoiceKind;
  lines: CalcInvoiceLineInput[];
  invoiceDiscountValue: number;
  invoiceDiscountType: "amount" | "percent";
  taxRate: number; // percent e.g. 0 or 15
  extraCharges: number; // purchase landed cost or extra fees
  paidAmount: number;
  rate: number; // invoice currency -> base currency multiplier
}): CalcInvoiceResult {
  const safeRate = Number.isFinite(opts.rate) && opts.rate > 0 ? opts.rate : 1;
  const isSale = opts.kind === "sale";

  let grossSubtotal = 0;
  let lineDiscounts = 0;
  let totalCostCur = 0;
  const lineTotals: number[] = [];
  const belowCostLines: number[] = [];

  opts.lines.forEach((l, idx) => {
    const qty = Number.isFinite(l.quantity) && l.quantity > 0 ? l.quantity : 0;
    const price = Number.isFinite(l.unitPrice) && l.unitPrice > 0 ? l.unitPrice : 0;
    const gross = round2(qty * price);
    const disc = Math.min(gross, Number.isFinite(l.discount) && l.discount > 0 ? l.discount : 0);
    const net = round2(Math.max(0, gross - disc));

    grossSubtotal += gross;
    lineDiscounts += disc;
    lineTotals.push(net);

    if (isSale && !l.isFree && qty > 0 && l.unitCostBase && l.unitCostBase > 0) {
      const factor = l.unitFactor > 0 ? l.unitFactor : 1;
      const lineCostCur = round2((l.unitCostBase * qty * factor) / safeRate);
      totalCostCur += lineCostCur;
      if (net + 0.005 < lineCostCur) belowCostLines.push(idx);
    }
  });

  grossSubtotal = round2(grossSubtotal);
  lineDiscounts = round2(lineDiscounts);
  const afterLineDisc = round2(Math.max(0, grossSubtotal - lineDiscounts));

  const rawInvDisc = Number.isFinite(opts.invoiceDiscountValue) && opts.invoiceDiscountValue > 0
    ? opts.invoiceDiscountValue
    : 0;
  const invoiceDiscount =
    opts.invoiceDiscountType === "percent"
      ? round2(Math.min(afterLineDisc, (afterLineDisc * Math.min(100, rawInvDisc)) / 100))
      : round2(Math.min(afterLineDisc, rawInvDisc));

  const totalDiscount = round2(lineDiscounts + invoiceDiscount);
  const taxableBase = round2(Math.max(0, afterLineDisc - invoiceDiscount));
  const safeTaxRate = Number.isFinite(opts.taxRate) && opts.taxRate > 0 ? opts.taxRate : 0;
  const taxAmount = round2((taxableBase * safeTaxRate) / 100);
  const extraCharges = Number.isFinite(opts.extraCharges) && opts.extraCharges > 0
    ? round2(opts.extraCharges)
    : 0;

  const grandTotal = round2(taxableBase + taxAmount + extraCharges);
  const safePaid = Number.isFinite(opts.paidAmount) && opts.paidAmount > 0 ? round2(opts.paidAmount) : 0;
  const paidAmount = Math.min(grandTotal, safePaid);
  const dueAmount = round2(Math.max(0, grandTotal - paidAmount));

  return {
    lineTotals,
    grossSubtotal,
    lineDiscounts,
    invoiceDiscount,
    totalDiscount,
    taxableBase,
    taxAmount,
    extraCharges,
    grandTotal,
    paidAmount,
    dueAmount,
    totalCostCur: round2(totalCostCur),
    belowCostLines,
  };
}

/**
 * Builds a strictly balanced double-entry journal plan using existing accounts:
 * Cash/Bank, AR (1121), AP (2101), Inventory (1131), COGS (5101), Sales (4101), VAT (2103).
 */
export function buildInvoiceJournalLines(opts: {
  kind: InvoiceKind;
  calc: CalcInvoiceResult;
  partyId?: string;
  settlementAccount?: string;
  includeCogs: boolean;
}): JLine[] {
  const { kind, calc, partyId, settlementAccount, includeCogs } = opts;
  const lines: JLine[] = [];

  if (kind === "sale") {
    if (calc.paidAmount > 0 && settlementAccount) {
      lines.push({ acc: settlementAccount, dr: calc.paidAmount, cr: 0 });
    }
    if (calc.dueAmount > 0) {
      lines.push({ acc: "1121", dr: calc.dueAmount, cr: 0, party: partyId });
    }
    const netRevenue = round2(calc.taxableBase + calc.extraCharges);
    if (netRevenue > 0) {
      lines.push({ acc: "4101", dr: 0, cr: netRevenue });
    }
    if (calc.taxAmount > 0) {
      lines.push({ acc: "2103", dr: 0, cr: calc.taxAmount });
    }
    if (includeCogs && calc.totalCostCur > 0) {
      lines.push({ acc: "5101", dr: calc.totalCostCur, cr: 0 });
      lines.push({ acc: "1131", dr: 0, cr: calc.totalCostCur });
    }
  } else {
    const invDebit = round2(calc.taxableBase + calc.extraCharges);
    if (invDebit > 0) {
      lines.push({ acc: "1131", dr: invDebit, cr: 0 });
    }
    if (calc.taxAmount > 0) {
      lines.push({ acc: "2103", dr: calc.taxAmount, cr: 0 });
    }
    if (calc.paidAmount > 0 && settlementAccount) {
      lines.push({ acc: settlementAccount, dr: 0, cr: calc.paidAmount });
    }
    if (calc.dueAmount > 0) {
      lines.push({ acc: "2101", dr: 0, cr: calc.dueAmount, party: partyId });
    }
  }

  return lines;
}

export function classifyInvoicePayStatus(
  paidAmount: number,
  dueAmount: number,
): InvoicePayStatus {
  if (dueAmount < 0.005) return "paid";
  if (paidAmount > 0.005) return "partial";
  return "unpaid";
}

export function getInvoiceDocTotal(entry: JEntry): number {
  const doc = entry.document;
  if (!doc) return 0;
  if (
    doc.lines.length === 0 ||
    doc.subtotal !== undefined ||
    doc.taxAmount !== undefined ||
    doc.extraCharges !== undefined
  ) {
    return round2(doc.paidAmount + doc.dueAmount);
  }
  return round2(doc.lines.reduce((s, l) => s + l.lineTotal, 0));
}

export interface InvoiceRegisterFilters {
  search: string;
  cur: "ALL" | CurCode;
  payStatus: "ALL" | InvoicePayStatus;
  entryStatus: "ALL" | "posted" | "draft" | "reversed";
  from: string;
  to: string;
}

export function filterInvoiceRegister(
  entries: JEntry[],
  kind: InvoiceKind,
  filters: InvoiceRegisterFilters,
): JEntry[] {
  const q = filters.search.trim().toLowerCase();
  return entries
    .filter((e) => {
      if (e.document?.kind !== kind) return false;
      if (filters.entryStatus === "reversed" && !e.reversedBy) return false;
      if (filters.entryStatus === "posted" && (e.status !== "posted" || Boolean(e.reversedBy))) return false;
      if (filters.entryStatus === "draft" && e.status !== "draft") return false;
      if (filters.cur !== "ALL" && e.cur !== filters.cur) return false;
      if (filters.from && e.date < filters.from) return false;
      if (filters.to && e.date > filters.to) return false;
      if (filters.payStatus !== "ALL") {
        const ps = classifyInvoicePayStatus(e.document.paidAmount, e.document.dueAmount);
        if (ps !== filters.payStatus) return false;
      }
      if (q) {
        const hay = [
          e.no,
          e.desc,
          e.document.partyName,
          e.document.note ?? "",
          ...e.document.lines.map((l) => `${l.itemName} ${l.itemCode}`),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));
}

export interface InvoiceEffectiveAmounts {
  total: number;
  returnedAmount: number;
  initialPaid: number;
  settledAfter: number;
  paidAmount: number;
  dueAmount: number;
  payStatus: InvoicePayStatus;
}

export function getInvoiceEffectiveAmounts(
  allEntries: JEntry[],
  entry: JEntry,
): InvoiceEffectiveAmounts {
  const doc = entry.document;
  if (!doc) {
    return { total: 0, returnedAmount: 0, initialPaid: 0, settledAfter: 0, paidAmount: 0, dueAmount: 0, payStatus: "paid" };
  }
  const total = getInvoiceDocTotal(entry);
  const initialPaid = round2(Math.max(0, doc.paidAmount));
  let returnedAmount = 0;
  let settledAfter = 0;

  if (entry.status === "posted" && !entry.reversedBy) {
    const returnKind = doc.kind === "sale" ? "salesReturn" : doc.kind === "purchase" ? "purchaseReturn" : "";
    for (const candidate of allEntries) {
      if (candidate.status !== "posted" || candidate.reversedBy || !candidate.document) continue;
      if (candidate.document.originalEntryId !== entry.id) continue;
      if (returnKind && candidate.document.kind === returnKind) {
        returnedAmount = round2(returnedAmount + getInvoiceDocTotal(candidate));
      } else if (candidate.document.kind === "receipt" || candidate.document.kind === "payment") {
        settledAfter = round2(settledAfter + Math.max(0, candidate.document.allocatedAmount ?? candidate.document.paidAmount));
      }
    }
  }

  const paidAmount = round2(Math.min(total, initialPaid + settledAfter));
  const dueAmount = round2(Math.max(0, total - returnedAmount - paidAmount));
  const payStatus = classifyInvoicePayStatus(paidAmount, dueAmount);
  return { total, returnedAmount, initialPaid, settledAfter, paidAmount, dueAmount, payStatus };
}

export function isInvoiceOverdue(entry: JEntry, dueAmount: number, today: string): boolean {
  if (entry.status !== "posted" || entry.reversedBy || dueAmount <= 0.005) return false;
  const dueDate = entry.document?.dueDate;
  if (!dueDate) return false;
  return dueDate < today;
}

export function summarizeInvoiceRegister(
  entries: JEntry[],
  allEntries?: JEntry[],
): {
  count: number;
  totalBase: number;
  returnedBase: number;
  paidBase: number;
  dueBase: number;
  draftCount: number;
} {
  let totalBase = 0;
  let returnedBase = 0;
  let paidBase = 0;
  let dueBase = 0;
  let draftCount = 0;
  const refEntries = allEntries ?? entries;

  for (const e of entries) {
    if (e.status === "draft") {
      draftCount++;
      continue;
    }
    if (e.reversedBy) continue;
    const rate = e.baseRate ?? e.rate ?? 1;
    const doc = e.document;
    if (!doc) continue;
    const eff = getInvoiceEffectiveAmounts(refEntries, e);
    totalBase += entryTotalBase(e) > 0 ? round2((doc.paidAmount + doc.dueAmount) * rate) : 0;
    returnedBase += round2(eff.returnedAmount * rate);
    paidBase += round2(eff.paidAmount * rate);
    dueBase += round2(eff.dueAmount * rate);
  }

  return {
    count: entries.length,
    totalBase: round2(totalBase),
    returnedBase: round2(returnedBase),
    paidBase: round2(paidBase),
    dueBase: round2(dueBase),
    draftCount,
  };
}

function csvCell(value: string | number): string {
  const s = String(value ?? "");
  return `"${s.replaceAll('"', '""')}"`;
}

export function exportInvoicesCsv(
  entries: JEntry[],
  allEntries: JEntry[],
  kind: InvoiceKind,
): string {
  const header = [
    "رقم الفاتورة",
    "التاريخ",
    "النوع",
    kind === "sale" ? "العميل" : "المورد",
    "العملة",
    "الإجمالي",
    "المرتجعات",
    kind === "sale" ? "المحصّل" : "المدفوع",
    "المتبقي",
    "الحالة",
    "الاستحقاق",
    "المندوب",
    "مركز التكلفة",
    "ملاحظات",
  ];
  const rows = entries.map((e) => {
    const doc = e.document;
    const eff = getInvoiceEffectiveAmounts(allEntries, e);
    const status = e.reversedBy ? "معكوس" : e.status === "draft" ? "مسودة" : eff.payStatus === "paid" ? "مسدد" : eff.payStatus === "partial" ? "جزئي" : "آجل";
    return [
      e.no,
      e.date,
      kind === "sale" ? "مبيعات" : "مشتريات",
      doc?.partyName ?? "",
      e.cur,
      eff.total,
      eff.returnedAmount,
      eff.paidAmount,
      eff.dueAmount,
      status,
      doc?.dueDate ?? "",
      doc?.salesRep ?? "",
      doc?.costCenter ?? "",
      doc?.note ?? "",
    ].map(csvCell).join(",");
  });
  return "\uFEFF" + [header.map(csvCell).join(","), ...rows].join("\r\n");
}

/**
 * Computes weighted average new unit cost when purchasing items with optional landed charges.
 */
export function computeUpdatedItemCost(
  item: Item,
  purchasedBaseQty: number,
  purchasedLineTotalBase: number,
): number {
  if (purchasedBaseQty <= 0 || purchasedLineTotalBase <= 0) return item.cost;
  return round2(purchasedLineTotalBase / purchasedBaseQty);
}

export function makeInvoiceLineSummary(lines: SourceDocumentLine[]): string {
  return lines.map((l) => `${l.itemName} × ${l.displayQty ?? l.quantity}`).join("، ");
}
