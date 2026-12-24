import { accountOriginalBalance, lineBase } from "./accounting";
import type { JEntry, JLine, SourceDocument } from "./demo-data";
import { round2, type CurCode } from "./format";

export type VoucherKind = "receipt" | "payment";
export type PaymentMethod = NonNullable<SourceDocument["paymentMethod"]>;
export type VoucherTargetMode = "invoice" | "party" | "account";

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "نقدي",
  bank: "تحويل بنكي",
  cheque: "شيك",
  transfer: "حوالة",
};

export interface VoucherPreset {
  partyId?: string;
  invoiceId?: string;
  amount?: number;
  cur?: CurCode;
  rate?: number;
  note?: string;
  editId?: string;
  duplicateFromId?: string;
}

export interface OpenInvoiceInfo {
  entry: JEntry;
  kind: "sale" | "purchase";
  partyId: string;
  partyName: string;
  cur: CurCode;
  rate: number;
  originalDue: number;
  allocated: number;
  remaining: number;
}

export interface VoucherAllocation {
  entryId: string;
  entryNo: string;
  amount: number;
}

export interface VoucherRegisterFilters {
  kind: "all" | VoucherKind;
  status: "all" | "posted" | "draft" | "reversed";
  cur: "all" | CurCode;
  paymentMethod: "all" | PaymentMethod;
  from: string;
  to: string;
  search: string;
}

export interface VoucherSummary {
  totalCount: number;
  postedCount: number;
  draftCount: number;
  reversedCount: number;
  receiptBase: number;
  paymentBase: number;
  netBase: number;
}

/** Cash/bank settlements allocated to an invoice; excludes returns. */
export function getInvoicePaymentAllocatedAmount(entries: JEntry[], invoiceId: string): number {
  let total = 0;
  for (const entry of entries) {
    if (entry.status !== "posted" || entry.reversedBy || !entry.document) continue;
    const doc = entry.document;
    if (doc.kind !== "receipt" && doc.kind !== "payment") continue;
    if (doc.allocations && doc.allocations.length > 0) {
      for (const allocation of doc.allocations) {
        if (allocation.entryId === invoiceId) total += allocation.amount;
      }
    } else if (doc.originalEntryId === invoiceId) {
      total += doc.allocatedAmount ?? doc.paidAmount ?? 0;
    }
  }
  return round2(total);
}

/** Posted returns reduce the invoice's outstanding amount, but are not cash collections. */
export function getInvoiceReturnAmount(entries: JEntry[], invoiceId: string): number {
  let total = 0;
  for (const entry of entries) {
    if (entry.status !== "posted" || entry.reversedBy || !entry.document) continue;
    const doc = entry.document;
    if ((doc.kind === "salesReturn" || doc.kind === "purchaseReturn") && doc.originalEntryId === invoiceId) {
      total += doc.lines.reduce((sum, line) => sum + line.lineTotal, 0);
    }
  }
  return round2(total);
}

/** Total invoice allocations used by FIFO outstanding-balance calculations. */
export function getInvoiceAllocatedAmount(entries: JEntry[], invoiceId: string): number {
  return round2(
    getInvoicePaymentAllocatedAmount(entries, invoiceId) + getInvoiceReturnAmount(entries, invoiceId),
  );
}

/** Returns ONLY posted, non-reversed sales/purchase invoices that still have an open due balance. */
export function getOpenInvoices(
  entries: JEntry[],
  opts?: { voucherKind?: VoucherKind; partyId?: string; cur?: CurCode },
): OpenInvoiceInfo[] {
  const out: OpenInvoiceInfo[] = [];
  for (const entry of entries) {
    if (entry.status !== "posted" || entry.reversedBy || !entry.document) continue;
    const doc = entry.document;
    if (doc.kind !== "sale" && doc.kind !== "purchase") continue;
    if (opts?.voucherKind === "receipt" && doc.kind !== "sale") continue;
    if (opts?.voucherKind === "payment" && doc.kind !== "purchase") continue;
    if (opts?.partyId && doc.partyId !== opts.partyId) continue;
    if (opts?.cur && entry.cur !== opts.cur) continue;
    const allocated = getInvoiceAllocatedAmount(entries, entry.id);
    const remaining = round2(doc.dueAmount - allocated);
    if (remaining <= 0.005) continue;
    out.push({
      entry,
      kind: doc.kind,
      partyId: doc.partyId,
      partyName: doc.partyName,
      cur: entry.cur,
      rate: entry.baseRate ?? entry.rate ?? 1,
      originalDue: doc.dueAmount,
      allocated,
      remaining,
    });
  }
  return out.sort(
    (a, b) =>
      a.entry.date.localeCompare(b.entry.date) ||
      a.entry.no.localeCompare(b.entry.no),
  );
}

/** Distributes an amount across open invoices oldest-first (FIFO). */
export function allocateFifo(
  openInvoices: OpenInvoiceInfo[],
  amount: number,
): { allocations: VoucherAllocation[]; allocatedTotal: number; unallocated: number } {
  let rem = round2(Math.max(0, amount));
  const allocations: VoucherAllocation[] = [];
  for (const inv of openInvoices) {
    if (rem <= 0.005) break;
    const take = round2(Math.min(inv.remaining, rem));
    if (take > 0) {
      allocations.push({
        entryId: inv.entry.id,
        entryNo: inv.entry.no,
        amount: take,
      });
      rem = round2(rem - take);
    }
  }
  const allocatedTotal = round2(allocations.reduce((s, a) => s + a.amount, 0));
  return { allocations, allocatedTotal, unallocated: rem };
}

/** Returns cash/bank account balance strictly in the account's native currency (prevents FX mismatch). */
export function computeCashBalanceInCur(
  entries: JEntry[],
  cashCode: string,
  baseCurrency: CurCode,
): number {
  return accountOriginalBalance(entries, cashCode, baseCurrency);
}

/** Computes a party's balance in both base currency and per original currency. */
export function computePartyBalanceByCurrency(
  entries: JEntry[],
  partyId: string,
  partyKind: "customer" | "supplier",
): { baseBalance: number; byCurrency: Partial<Record<CurCode, number>> } {
  const acc = partyKind === "customer" ? "1121" : "2101";
  let baseBalance = 0;
  const byCurrency: Partial<Record<CurCode, number>> = {};
  for (const e of entries) {
    if (e.status !== "posted") continue;
    for (const l of e.lines) {
      if (l.acc !== acc || l.party !== partyId) continue;
      const b = lineBase(e, l);
      const baseDelta = partyKind === "customer" ? b.dr - b.cr : b.cr - b.dr;
      const origDelta = partyKind === "customer" ? l.dr - l.cr : l.cr - l.dr;
      baseBalance = round2(baseBalance + baseDelta);
      byCurrency[e.cur] = round2((byCurrency[e.cur] ?? 0) + origDelta);
    }
  }
  return { baseBalance, byCurrency };
}

/** Builds strictly balanced 2-line journal lines for a receipt or payment voucher. */
export function buildVoucherJournalLines(input: {
  kind: VoucherKind;
  targetMode: "party" | "account";
  settlementAccount: string;
  partyId?: string;
  counterAccount?: string;
  amount: number;
  memo?: string;
}): JLine[] {
  const amt = round2(input.amount);
  const memo = input.memo?.trim() || undefined;
  const isReceipt = input.kind === "receipt";
  const counterAcc =
    input.targetMode === "party"
      ? isReceipt
        ? "1121"
        : "2101"
      : input.counterAccount ?? "";
  const party = input.targetMode === "party" ? input.partyId : undefined;
  if (isReceipt) {
    return [
      { acc: input.settlementAccount, dr: amt, cr: 0, memo },
      { acc: counterAcc, dr: 0, cr: amt, party, memo },
    ];
  }
  return [
    { acc: counterAcc, dr: amt, cr: 0, party, memo },
    { acc: input.settlementAccount, dr: 0, cr: amt, memo },
  ];
}

/** Gets primary voucher amount in original document currency. */
export function getVoucherAmount(entry: JEntry): number {
  if (entry.document?.paidAmount && entry.document.paidAmount > 0) {
    return round2(entry.document.paidAmount);
  }
  const drTotal = entry.lines.reduce((s, l) => s + l.dr, 0);
  return round2(drTotal);
}

/** Filters voucher entries (receipt / payment) for the register table. */
export function filterVouchers(
  entries: JEntry[],
  filters: VoucherRegisterFilters,
): JEntry[] {
  const q = filters.search.trim().toLowerCase();
  return entries
    .filter((e) => {
      if (e.type !== "receipt" && e.type !== "payment") return false;
      if (filters.kind !== "all" && e.type !== filters.kind) return false;
      if (filters.status === "posted" && (e.status !== "posted" || !!e.reversedBy)) return false;
      if (filters.status === "draft" && e.status !== "draft") return false;
      if (filters.status === "reversed" && !e.reversedBy) return false;
      if (filters.cur !== "all" && e.cur !== filters.cur) return false;
      if (filters.paymentMethod !== "all") {
        const pm = e.document?.paymentMethod ?? "cash";
        if (pm !== filters.paymentMethod) return false;
      }
      if (filters.from && e.date < filters.from) return false;
      if (filters.to && e.date > filters.to) return false;
      if (q) {
        const amountStr = String(getVoucherAmount(e));
        const haystack = [
          e.no,
          e.desc,
          e.refNo ?? "",
          e.document?.partyName ?? "",
          e.document?.targetAccountName ?? "",
          e.document?.note ?? "",
          amountStr,
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));
}

/** Summarizes filtered vouchers in base currency for KPIs & footer bar. */
export function summarizeVouchers(entries: JEntry[]): VoucherSummary {
  let postedCount = 0;
  let draftCount = 0;
  let reversedCount = 0;
  let receiptBase = 0;
  let paymentBase = 0;
  for (const e of entries) {
    if (e.type !== "receipt" && e.type !== "payment") continue;
    if (e.status === "draft") {
      draftCount += 1;
      continue;
    }
    if (e.reversedBy) {
      reversedCount += 1;
      continue;
    }
    postedCount += 1;
    const rate = e.baseRate ?? e.rate ?? 1;
    const amtBase = round2(getVoucherAmount(e) * rate);
    if (e.type === "receipt") receiptBase = round2(receiptBase + amtBase);
    else paymentBase = round2(paymentBase + amtBase);
  }
  return {
    totalCount: entries.filter((e) => e.type === "receipt" || e.type === "payment").length,
    postedCount,
    draftCount,
    reversedCount,
    receiptBase,
    paymentBase,
    netBase: round2(receiptBase - paymentBase),
  };
}
