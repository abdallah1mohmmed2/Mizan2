import type { Account, Item, JEntry } from "./demo-data";
import { round2 } from "./format";
import type { ItemExtendedMeta } from "./items-pos-store";

export interface WeightedAllocation {
  key: string;
  weight: number;
}

export interface FundAllocationResult {
  key: string;
  amount: number;
}

export interface CategoryFundSummary {
  accountCode: string;
  accountName: string;
  category?: string;
  salesIn: number;
  otherIn: number;
  cashOut: number;
  txCount: number;
}

export interface DailyCashSaleItemRow {
  rowKey: string;
  entryId: string;
  entryNo: string;
  date: string;
  itemCode: string;
  itemName: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  category: string;
  fundCode: string;
  fundName: string;
  partyName: string;
}

/** Builds a standardized Arabic cash fund name for an item category. */
export function defaultFundName(category: string): string {
  const clean = category.trim() || "عام";
  if (clean.startsWith("صندوق")) return clean;
  return `صندوق ${clean}`;
}

/** Picks the next unused numeric leaf cash account code under parent "11" without colliding with 111/1121/1131. */
export function nextCashAccountCode(existingAccounts: Account[]): string {
  const used = new Set(existingAccounts.map((a) => a.code));
  for (let n = 1103; n <= 1109; n++) {
    const code = String(n);
    if (!used.has(code)) return code;
  }
  for (let n = 1141; n <= 1199; n++) {
    const code = String(n);
    if (!used.has(code)) return code;
  }
  for (let n = 11400; n <= 11999; n++) {
    const code = String(n);
    if (!used.has(code)) return code;
  }
  return String(Date.now()).slice(-8);
}

/**
 * Finds an existing active leaf cash account matching a category's linked code
 * or matching its default Arabic fund name (e.g. "صندوق مشروبات").
 */
export function findExistingCategoryFund(
  category: string,
  accounts: Account[],
  categoryFundMap: Record<string, string>,
  baseCurrency?: string,
): Account | undefined {
  const isCash = (a: Account) =>
    a.leaf &&
    a.active !== false &&
    a.role === "cash" &&
    (!baseCurrency || !a.cur || a.cur === baseCurrency);

  const mappedCode = categoryFundMap[category];
  if (mappedCode) {
    const found = accounts.find((a) => a.code === mappedCode && isCash(a));
    if (found) return found;
  }
  const expectedName = defaultFundName(category).toLowerCase();
  return accounts.find((a) => isCash(a) && a.name.trim().toLowerCase() === expectedName);
}

/**
 * Allocates `total` across non-zero weighted keys using largest-remainder rounding
 * so the returned amounts ALWAYS sum to `round2(total)`.
 */
export function allocateAmountByWeights(
  total: number,
  weights: WeightedAllocation[],
): FundAllocationResult[] {
  const targetTotal = round2(total);
  if (targetTotal <= 0) return [];

  const merged = new Map<string, number>();
  for (const w of weights) {
    const val = Number(w.weight) || 0;
    if (!w.key || val <= 0) continue;
    merged.set(w.key, (merged.get(w.key) ?? 0) + val);
  }
  const groups = Array.from(merged.entries()).map(([key, weight]) => ({ key, weight }));
  const totalWeight = groups.reduce((s, g) => s + g.weight, 0);
  if (groups.length === 0 || totalWeight <= 0) return [];
  if (groups.length === 1) return [{ key: groups[0].key, amount: targetTotal }];

  const totalCents = Math.round(targetTotal * 100);
  const raw = groups.map((g, idx) => {
    const exact = (totalCents * g.weight) / totalWeight;
    const floor = Math.floor(exact);
    return { idx, key: g.key, cents: floor, rem: exact - floor };
  });

  let remaining = totalCents - raw.reduce((s, r) => s + r.cents, 0);
  const byRem = [...raw].sort((a, b) => b.rem - a.rem || a.idx - b.idx);
  for (let i = 0; i < byRem.length && remaining > 0; i++, remaining--) {
    byRem[i].cents += 1;
  }

  return raw
    .filter((r) => r.cents > 0)
    .map((r) => ({ key: r.key, amount: round2(r.cents / 100) }));
}

/**
 * Aggregates cash sales item stream and per-fund cash inflows for a given ISO date.
 * Includes posted, non-reversed entries only.
 */
export function buildDailyCashSummary(input: {
  entries: JEntry[];
  date: string;
  accounts: Account[];
  items: Item[];
  itemMeta: Record<string, ItemExtendedMeta>;
  categoryFundMap: Record<string, string>;
  categories?: string[];
  baseCurrency?: string;
}): {
  funds: CategoryFundSummary[];
  rows: DailyCashSaleItemRow[];
  totalSalesIn: number;
  totalCashSaleItems: number;
} {
  const { entries, date, accounts, itemMeta, categoryFundMap, categories = [], baseCurrency } = input;
  const cashAccounts = accounts.filter(
    (a) =>
      a.leaf &&
      a.active !== false &&
      a.role === "cash" &&
      (!baseCurrency || !a.cur || a.cur === baseCurrency),
  );
  const cashCodeSet = new Set(cashAccounts.map((a) => a.code));
  const accountByCode = new Map(accounts.map((a) => [a.code, a]));

  // Reverse lookup: fund code -> primary category name
  const codeToCategory = new Map<string, string>();
  for (const [cat, code] of Object.entries(categoryFundMap)) {
    if (!codeToCategory.has(code)) codeToCategory.set(code, cat);
  }
  for (const cat of categories) {
    const found = findExistingCategoryFund(cat, accounts, categoryFundMap, baseCurrency);
    if (found && !codeToCategory.has(found.code)) {
      codeToCategory.set(found.code, cat);
    }
  }

  const fundMap = new Map<string, CategoryFundSummary>();
  for (const acc of cashAccounts) {
    fundMap.set(acc.code, {
      accountCode: acc.code,
      accountName: acc.name,
      category: codeToCategory.get(acc.code),
      salesIn: 0,
      otherIn: 0,
      cashOut: 0,
      txCount: 0,
    });
  }

  const dayEntries = [...entries]
    .filter((e) => e.status === "posted" && !e.reversedBy && e.date === date)
    .reverse();

  const rows: DailyCashSaleItemRow[] = [];
  let totalSalesIn = 0;

  for (const entry of dayEntries) {
    const isSale = entry.document?.kind === "sale" || entry.type === "sales";
    const entryCashAccs = new Set<string>();

    for (const line of entry.lines) {
      if (!cashCodeSet.has(line.acc)) continue;
      const summary = fundMap.get(line.acc);
      if (!summary) continue;

      if (line.dr > 0) {
        if (isSale) {
          summary.salesIn = round2(summary.salesIn + line.dr);
          totalSalesIn = round2(totalSalesIn + line.dr);
          entryCashAccs.add(line.acc);
        } else {
          summary.otherIn = round2(summary.otherIn + line.dr);
        }
      }
      if (line.cr > 0) {
        summary.cashOut = round2(summary.cashOut + line.cr);
      }
    }

    for (const code of entryCashAccs) {
      const summary = fundMap.get(code);
      if (summary) summary.txCount += 1;
    }

    // Add sold items from pure cash sales to the daily cash items stream
    const doc = entry.document;
    if (doc && doc.kind === "sale" && doc.paidAmount > 0 && doc.dueAmount <= 0.005) {
      const defaultEntryFund =
        doc.settlementAccount && cashCodeSet.has(doc.settlementAccount)
          ? doc.settlementAccount
          : entry.lines.find((l) => l.dr > 0 && cashCodeSet.has(l.acc))?.acc ?? "";

      doc.lines.forEach((line, idx) => {
        const cat = (itemMeta[line.itemCode]?.category ?? "").trim() || "عام";
        const resolvedFund = findExistingCategoryFund(cat, accounts, categoryFundMap, baseCurrency);
        const fundCode = resolvedFund?.code ?? defaultEntryFund;
        const fundName = accountByCode.get(fundCode)?.name ?? defaultFundName(cat);
        const qty = line.displayQty ?? line.quantity;
        const unit = line.displayUnit ?? line.unit;
        const unitPrice = line.unitFactor && line.unitFactor !== 1 ? round2(line.unitPrice * line.unitFactor) : line.unitPrice;
        rows.push({
          rowKey: `${entry.id}-${idx}-${line.itemCode}`,
          entryId: entry.id,
          entryNo: entry.no,
          date: entry.date,
          itemCode: line.itemCode,
          itemName: line.itemName,
          unit,
          quantity: qty,
          unitPrice,
          lineTotal: line.lineTotal,
          category: cat,
          fundCode,
          fundName,
          partyName: doc.partyName || "عميل نقدي",
        });
      });
    }
  }

  // Sort funds: funds with activity first, then linked category funds, then other cash boxes
  const funds = Array.from(fundMap.values()).sort((a, b) => {
    if (b.salesIn !== a.salesIn) return b.salesIn - a.salesIn;
    if (Boolean(b.category) !== Boolean(a.category)) return b.category ? 1 : -1;
    return a.accountCode.localeCompare(b.accountCode);
  });

  return {
    funds,
    rows,
    totalSalesIn,
    totalCashSaleItems: rows.length,
  };
}
