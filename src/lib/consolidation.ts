/**
 * محرك التقرير الموحّد المجمّع (Consolidation) عبر عدة شركات معزولة بعملات مختلفة.
 * لا يعدّل بيانات أي شركة؛ يحوّل الأرقام فقط إلى عملة التقرير المختارة.
 */
import type { LocalSnapshot } from "./local-store";
import { buildBalanceSheet, buildIncomeStatement, buildVatReport } from "./reports";
import { round2, type CurCode } from "./format";
import type { Range } from "./accounting";

export interface ConsolidatedCompanyRow {
  companyId: string;
  companyName: string;
  baseCurrency: CurCode;
  fxToTarget: number;
  entriesCount: number;
  netSales: number;
  cogs: number;
  opex: number;
  netProfit: number;
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  cashBalance: number;
  vatPayable: number;
}

export interface ConsolidationEliminations {
  intercompanySales?: number; // يستبعد من المبيعات والتكلفة
  intercompanyBalances?: number; // يستبعد من الأصول والالتزامات
}

export interface ConsolidatedReport {
  targetCurrency: CurCode;
  rows: ConsolidatedCompanyRow[];
  eliminations: {
    intercompanySales: number;
    intercompanyBalances: number;
  };
  totals: {
    entriesCount: number;
    netSales: number;
    cogs: number;
    opex: number;
    netProfit: number;
    totalAssets: number;
    totalLiabilities: number;
    totalEquity: number;
    cashBalance: number;
    vatPayable: number;
  };
}

export function buildConsolidatedReport(
  inputs: { companyId: string; fallbackName: string; fallbackCurrency: CurCode; snapshot: LocalSnapshot | null }[],
  targetCurrency: CurCode,
  /** قيمة 1 وحدة من العملة الأساسية للشركة بعملة التقرير المستهدفة */
  fxToTarget: Record<CurCode, number>,
  range?: Range,
  eliminations?: ConsolidationEliminations,
): ConsolidatedReport {
  const rows: ConsolidatedCompanyRow[] = [];
  const totals = {
    entriesCount: 0,
    netSales: 0,
    cogs: 0,
    opex: 0,
    netProfit: 0,
    totalAssets: 0,
    totalLiabilities: 0,
    totalEquity: 0,
    cashBalance: 0,
    vatPayable: 0,
  };

  for (const item of inputs) {
    const snap = item.snapshot;
    const baseCur = snap?.company?.baseCurrency ?? item.fallbackCurrency;
    const rate = baseCur === targetCurrency ? 1 : (Number.isFinite(fxToTarget[baseCur]) && fxToTarget[baseCur] > 0 ? fxToTarget[baseCur] : 1);
    const entries = snap?.entries ?? [];
    const accounts = snap?.accounts ?? [];
    const pnl = buildIncomeStatement(entries, accounts, range);
    const bs = buildBalanceSheet(entries, accounts, range?.to);
    const vat = buildVatReport(entries, accounts, range, snap?.company?.defaultTaxRate ?? 0);
    const cashCodes = new Set(accounts.filter((a) => a.role === "cash" || a.role === "bank").map((a) => a.code));
    const cashBase = bs.assets.filter((a) => cashCodes.has(a.code)).reduce((s, a) => s + a.amount, 0);

    const row: ConsolidatedCompanyRow = {
      companyId: item.companyId,
      companyName: snap?.company?.name ?? item.fallbackName,
      baseCurrency: baseCur,
      fxToTarget: rate,
      entriesCount: entries.filter((e) => e.status === "posted").length,
      netSales: round2(pnl.netSales * rate),
      cogs: round2(pnl.totalCogs * rate),
      opex: round2(pnl.totalOpex * rate),
      netProfit: round2(pnl.netProfit * rate),
      totalAssets: round2(bs.totalAssets * rate),
      totalLiabilities: round2(bs.totalLiabilities * rate),
      totalEquity: round2(bs.totalEquity * rate),
      cashBalance: round2(cashBase * rate),
      vatPayable: round2(vat.closingVatBalance * rate),
    };
    rows.push(row);

    totals.entriesCount += row.entriesCount;
    totals.netSales = round2(totals.netSales + row.netSales);
    totals.cogs = round2(totals.cogs + row.cogs);
    totals.opex = round2(totals.opex + row.opex);
    totals.netProfit = round2(totals.netProfit + row.netProfit);
    totals.totalAssets = round2(totals.totalAssets + row.totalAssets);
    totals.totalLiabilities = round2(totals.totalLiabilities + row.totalLiabilities);
    totals.totalEquity = round2(totals.totalEquity + row.totalEquity);
    totals.cashBalance = round2(totals.cashBalance + row.cashBalance);
    totals.vatPayable = round2(totals.vatPayable + row.vatPayable);
  }

  const elimSales = round2(Math.max(0, eliminations?.intercompanySales ?? 0));
  const elimBalances = round2(Math.max(0, eliminations?.intercompanyBalances ?? 0));
  if (elimSales > 0) {
    totals.netSales = round2(Math.max(0, totals.netSales - elimSales));
    totals.cogs = round2(Math.max(0, totals.cogs - elimSales));
  }
  if (elimBalances > 0) {
    totals.totalAssets = round2(Math.max(0, totals.totalAssets - elimBalances));
    totals.totalLiabilities = round2(Math.max(0, totals.totalLiabilities - elimBalances));
  }

  return {
    targetCurrency,
    rows,
    eliminations: { intercompanySales: elimSales, intercompanyBalances: elimBalances },
    totals,
  };
}
