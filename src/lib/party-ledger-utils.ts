import type { JEntry, Party, SourceDocument } from "./demo-data";
import { lineBase, TYPE_LABEL } from "./accounting";
import { round2, type CurCode } from "./format";

export type LedgerDatePreset = "all" | "month" | "year" | "custom";
export type LedgerBalanceDir = "debit" | "credit" | "balanced";

export interface LedgerRow {
  key: string;
  entryId: string;
  no: string;
  date: string;
  typeKey: JEntry["type"];
  typeLabel: string;
  description: string;
  debit: number;
  credit: number;
  signed: number;
  runningBalance: number;
  balanceDir: LedgerBalanceDir;
  document?: SourceDocument;
  entryCur: CurCode;
  hasAttachment: boolean;
  isReversed: boolean;
}

export interface LedgerResult {
  rows: LedgerRow[];
  rawCount: number;
  opening: number;
  totalDebit: number;
  totalCredit: number;
  closing: number;
  closingDir: LedgerBalanceDir;
  availableCurrencies: CurCode[];
}

export function classifyLedgerDir(balance: number): LedgerBalanceDir {
  if (Math.abs(balance) < 0.005) return "balanced";
  return balance > 0 ? "debit" : "credit";
}

export function getPresetRange(preset: LedgerDatePreset, todayIso: string): { from: string; to: string } {
  if (preset === "month" && /^\d{4}-\d{2}-\d{2}$/.test(todayIso)) {
    return { from: `${todayIso.slice(0, 7)}-01`, to: todayIso };
  }
  if (preset === "year" && /^\d{4}-\d{2}-\d{2}$/.test(todayIso)) {
    return { from: `${todayIso.slice(0, 4)}-01-01`, to: todayIso };
  }
  return { from: "", to: "" };
}

/**
 * Builds a chronologically sorted, multi-currency-aware party statement
 * using unified Arabic "عليه (debit) / له (credit)" running balance math.
 */
export function buildPartyLedger(
  party: Party | undefined,
  entries: JEntry[],
  opts: {
    currency: "ALL" | CurCode;
    from: string;
    to: string;
    includeOpening: boolean;
    search: string;
  },
): LedgerResult {
  if (!party) {
    return { rows: [], rawCount: 0, opening: 0, totalDebit: 0, totalCredit: 0, closing: 0, closingDir: "balanced", availableCurrencies: [] };
  }

  const account = party.kind === "customer" ? "1121" : "2101";
  const curSet = new Set<CurCode>();

  type RawMove = {
    entry: JEntry;
    index: number;
    debit: number;
    credit: number;
    signed: number;
  };

  const allMovements: RawMove[] = [];

  for (const entry of entries) {
    if (entry.status !== "posted") continue;
    const matchingLines = entry.lines.filter((l) => l.acc === account && l.party === party.id);

    if (matchingLines.length > 0) {
      curSet.add(entry.cur);
      if (opts.currency !== "ALL" && entry.cur !== opts.currency) continue;
      matchingLines.forEach((line, index) => {
        const amt = opts.currency === "ALL" ? lineBase(entry, line) : { dr: line.dr, cr: line.cr };
        allMovements.push({
          entry,
          index,
          debit: round2(amt.dr),
          credit: round2(amt.cr),
          signed: round2(amt.dr - amt.cr),
        });
      });
    } else if (entry.document?.partyId === party.id) {
      // Include fully-paid invoices tied to the party even without open AR/AP line.
      curSet.add(entry.cur);
      if (opts.currency !== "ALL" && entry.cur !== opts.currency) continue;
      allMovements.push({ entry, index: 0, debit: 0, credit: 0, signed: 0 });
    }
  }

  allMovements.sort(
    (a, b) => a.entry.date.localeCompare(b.entry.date) || a.entry.no.localeCompare(b.entry.no) || a.index - b.index,
  );

  const opening = opts.from && opts.includeOpening
    ? round2(allMovements.filter((m) => m.entry.date < opts.from).reduce((s, m) => s + m.signed, 0))
    : 0;

  const inPeriod = allMovements.filter(
    (m) => (!opts.from || m.entry.date >= opts.from) && (!opts.to || m.entry.date <= opts.to),
  );

  let running = opening;
  const computedRows: LedgerRow[] = inPeriod.map((m, i) => {
    running = round2(running + m.signed);
    return {
      key: `${m.entry.id}-${m.index}-${i}`,
      entryId: m.entry.id,
      no: m.entry.no,
      date: m.entry.date,
      typeKey: m.entry.type,
      typeLabel: TYPE_LABEL[m.entry.type] ?? m.entry.type,
      description: m.entry.desc,
      debit: m.debit,
      credit: m.credit,
      signed: m.signed,
      runningBalance: running,
      balanceDir: classifyLedgerDir(running),
      document: m.entry.document,
      entryCur: m.entry.cur,
      hasAttachment: Boolean((m.entry as JEntry & { attachment?: string }).attachment || m.entry.document),
      isReversed: Boolean(m.entry.reversedBy),
    };
  });

  const q = opts.search.trim().toLowerCase();
  const visibleRows = q
    ? computedRows.filter((r) =>
        [
          r.description,
          r.no,
          r.typeLabel,
          r.date,
          String(r.debit),
          String(r.credit),
        ].some((v) => v.toLowerCase().includes(q)),
      )
    : computedRows;

  const totalDebit = round2(visibleRows.reduce((s, r) => s + r.debit, 0));
  const totalCredit = round2(visibleRows.reduce((s, r) => s + r.credit, 0));
  const closing = visibleRows.length > 0 ? running : opening;

  return {
    rows: visibleRows,
    rawCount: computedRows.length,
    opening,
    totalDebit,
    totalCredit,
    closing,
    closingDir: classifyLedgerDir(closing),
    availableCurrencies: Array.from(curSet),
  };
}
