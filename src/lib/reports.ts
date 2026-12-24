import type { Account, Item, JEntry, Party, Warehouse } from "./demo-data";
import { lineBase, natureOf, type Range } from "./accounting";
import { round2, type CurCode } from "./format";
import { itemTotalBalance } from "./inventory";

export interface TrialBalanceRow {
  code: string;
  name: string;
  type: Account["type"];
  nature: "dr" | "cr";
  openingDr: number;
  openingCr: number;
  periodDr: number;
  periodCr: number;
  closingDr: number;
  closingCr: number;
}

export interface TrialBalanceReport {
  rows: TrialBalanceRow[];
  totals: {
    openingDr: number;
    openingCr: number;
    periodDr: number;
    periodCr: number;
    closingDr: number;
    closingCr: number;
  };
  balanced: boolean;
}

const inRange = (date: string, range?: Range) =>
  !range || ((!range.from || date >= range.from) && (!range.to || date <= range.to));

function splitDrCr(signedNet: number): { dr: number; cr: number } {
  const v = round2(signedNet);
  if (Math.abs(v) < 0.005) return { dr: 0, cr: 0 };
  return v > 0 ? { dr: v, cr: 0 } : { dr: 0, cr: Math.abs(v) };
}

/** ميزان المراجعة بالمجاميع والأرصدة (الافتتاحي، حركة الفترة، الختامي) */
export function buildTrialBalance(
  entries: JEntry[],
  accounts: Account[],
  range?: Range,
): TrialBalanceReport {
  const openingNet = new Map<string, number>();
  const periodDrMap = new Map<string, number>();
  const periodCrMap = new Map<string, number>();

  for (const e of entries) {
    if (e.status !== "posted") continue;
    const isBefore = Boolean(range?.from && e.date < range.from);
    const isIn = !isBefore && inRange(e.date, range);
    if (!isBefore && !isIn) continue;

    for (const l of e.lines) {
      const b = lineBase(e, l);
      if (isBefore) {
        openingNet.set(l.acc, round2((openingNet.get(l.acc) ?? 0) + (b.dr - b.cr)));
      } else {
        periodDrMap.set(l.acc, round2((periodDrMap.get(l.acc) ?? 0) + b.dr));
        periodCrMap.set(l.acc, round2((periodCrMap.get(l.acc) ?? 0) + b.cr));
      }
    }
  }

  const rows: TrialBalanceRow[] = [];
  const totals = { openingDr: 0, openingCr: 0, periodDr: 0, periodCr: 0, closingDr: 0, closingCr: 0 };

  for (const acc of accounts) {
    if (!acc.leaf) continue;
    const open = openingNet.get(acc.code) ?? 0;
    const pDr = periodDrMap.get(acc.code) ?? 0;
    const pCr = periodCrMap.get(acc.code) ?? 0;
    const close = round2(open + pDr - pCr);
    if (Math.abs(open) < 0.005 && Math.abs(pDr) < 0.005 && Math.abs(pCr) < 0.005 && Math.abs(close) < 0.005) {
      continue;
    }
    const o = splitDrCr(open);
    const c = splitDrCr(close);
    rows.push({
      code: acc.code,
      name: acc.name,
      type: acc.type,
      nature: natureOf(acc),
      openingDr: o.dr,
      openingCr: o.cr,
      periodDr: pDr,
      periodCr: pCr,
      closingDr: c.dr,
      closingCr: c.cr,
    });
    totals.openingDr = round2(totals.openingDr + o.dr);
    totals.openingCr = round2(totals.openingCr + o.cr);
    totals.periodDr = round2(totals.periodDr + pDr);
    totals.periodCr = round2(totals.periodCr + pCr);
    totals.closingDr = round2(totals.closingDr + c.dr);
    totals.closingCr = round2(totals.closingCr + c.cr);
  }

  rows.sort((a, b) => a.code.localeCompare(b.code));
  const balanced =
    Math.abs(totals.openingDr - totals.openingCr) < 0.05 &&
    Math.abs(totals.periodDr - totals.periodCr) < 0.05 &&
    Math.abs(totals.closingDr - totals.closingCr) < 0.05;

  return { rows, totals, balanced };
}

export interface StatementLine {
  code: string;
  name: string;
  amount: number;
}

export interface IncomeStatementReport {
  sales: StatementLine[];
  returns: StatementLine[];
  otherIncome: StatementLine[];
  cogs: StatementLine[];
  opex: StatementLine[];
  totalSales: number;
  totalReturns: number;
  netSales: number;
  totalCogs: number;
  grossProfit: number;
  grossMarginPct: number;
  totalOpex: number;
  totalOtherIncome: number;
  netProfit: number;
  netMarginPct: number;
}

/** قائمة الدخل التفصيلية للفترة المحددة */
export function buildIncomeStatement(
  entries: JEntry[],
  accounts: Account[],
  range?: Range,
): IncomeStatementReport {
  const netByAcc = new Map<string, number>();
  for (const e of entries) {
    if (e.status !== "posted" || !inRange(e.date, range)) continue;
    for (const l of e.lines) {
      const b = lineBase(e, l);
      netByAcc.set(l.acc, round2((netByAcc.get(l.acc) ?? 0) + (b.dr - b.cr)));
    }
  }

  const sales: StatementLine[] = [];
  const returns: StatementLine[] = [];
  const otherIncome: StatementLine[] = [];
  const cogs: StatementLine[] = [];
  const opex: StatementLine[] = [];

  for (const acc of accounts) {
    if (!acc.leaf) continue;
    const raw = netByAcc.get(acc.code) ?? 0;
    if (Math.abs(raw) < 0.005) continue;

    if (acc.role === "salesReturn" || acc.code === "4102") {
      returns.push({ code: acc.code, name: acc.name, amount: round2(raw) });
    } else if (acc.type === "revenue" && acc.code.startsWith("41")) {
      sales.push({ code: acc.code, name: acc.name, amount: round2(-raw) });
    } else if (acc.type === "revenue") {
      otherIncome.push({ code: acc.code, name: acc.name, amount: round2(-raw) });
    } else if (acc.role === "cogs" || acc.code.startsWith("51")) {
      cogs.push({ code: acc.code, name: acc.name, amount: round2(raw) });
    } else if (acc.type === "expense") {
      opex.push({ code: acc.code, name: acc.name, amount: round2(raw) });
    }
  }

  const sum = (xs: StatementLine[]) => round2(xs.reduce((s, x) => s + x.amount, 0));
  const totalSales = sum(sales);
  const totalReturns = sum(returns);
  const netSales = round2(totalSales - totalReturns);
  const totalCogs = sum(cogs);
  const grossProfit = round2(netSales - totalCogs);
  const totalOpex = sum(opex);
  const totalOtherIncome = sum(otherIncome);
  const netProfit = round2(grossProfit - totalOpex + totalOtherIncome);

  return {
    sales,
    returns,
    otherIncome,
    cogs,
    opex,
    totalSales,
    totalReturns,
    netSales,
    totalCogs,
    grossProfit,
    grossMarginPct: netSales ? round2((grossProfit / netSales) * 100) : 0,
    totalOpex,
    totalOtherIncome,
    netProfit,
    netMarginPct: netSales ? round2((netProfit / netSales) * 100) : 0,
  };
}

export interface BalanceSheetReport {
  assets: StatementLine[];
  liabilities: StatementLine[];
  equity: StatementLine[];
  totalAssets: number;
  totalLiabilities: number;
  totalEquityBeforeProfit: number;
  currentPeriodNetProfit: number;
  totalEquity: number;
  totalLiabilitiesAndEquity: number;
  difference: number;
  balanced: boolean;
}

/** قائمة المركز المالي (الميزانية العمومية) حتى تاريخ معيّن */
export function buildBalanceSheet(
  entries: JEntry[],
  accounts: Account[],
  asOf?: string,
): BalanceSheetReport {
  const netByAcc = new Map<string, number>();
  for (const e of entries) {
    if (e.status !== "posted") continue;
    if (asOf && e.date > asOf) continue;
    for (const l of e.lines) {
      const b = lineBase(e, l);
      netByAcc.set(l.acc, round2((netByAcc.get(l.acc) ?? 0) + (b.dr - b.cr)));
    }
  }

  const assets: StatementLine[] = [];
  const liabilities: StatementLine[] = [];
  const equity: StatementLine[] = [];
  let revenueTotal = 0;
  let expenseTotal = 0;

  for (const acc of accounts) {
    if (!acc.leaf) continue;
    const raw = netByAcc.get(acc.code) ?? 0;
    if (Math.abs(raw) < 0.005) continue;
    if (acc.type === "asset") {
      // Contra-assets like 1209 (accumulated depreciation) have natural cr, so raw is negative → reduces total assets!
      assets.push({ code: acc.code, name: acc.name, amount: round2(raw) });
    } else if (acc.type === "liability") {
      liabilities.push({ code: acc.code, name: acc.name, amount: round2(-raw) });
    } else if (acc.type === "equity") {
      equity.push({ code: acc.code, name: acc.name, amount: round2(-raw) });
    } else if (acc.type === "revenue") {
      revenueTotal = round2(revenueTotal - raw);
    } else if (acc.type === "expense") {
      expenseTotal = round2(expenseTotal + raw);
    }
  }

  const sum = (xs: StatementLine[]) => round2(xs.reduce((s, x) => s + x.amount, 0));
  const totalAssets = sum(assets);
  const totalLiabilities = sum(liabilities);
  const totalEquityBeforeProfit = sum(equity);
  const currentPeriodNetProfit = round2(revenueTotal - expenseTotal);
  const totalEquity = round2(totalEquityBeforeProfit + currentPeriodNetProfit);
  const totalLiabilitiesAndEquity = round2(totalLiabilities + totalEquity);
  const difference = round2(totalAssets - totalLiabilitiesAndEquity);

  return {
    assets,
    liabilities,
    equity,
    totalAssets,
    totalLiabilities,
    totalEquityBeforeProfit,
    currentPeriodNetProfit,
    totalEquity,
    totalLiabilitiesAndEquity,
    difference,
    balanced: Math.abs(difference) < 0.05,
  };
}

export interface GeneralLedgerRow {
  entryId: string;
  no: string;
  date: string;
  desc: string;
  type: JEntry["type"];
  cur: CurCode;
  rate: number;
  origDr: number;
  origCr: number;
  baseDr: number;
  baseCr: number;
  runningBalance: number;
  party?: string;
  user: string;
}

export interface GeneralLedgerReport {
  accountCode: string;
  openingBalance: number;
  rows: GeneralLedgerRow[];
  totalDr: number;
  totalCr: number;
  closingBalance: number;
}

/** دفتر الأستاذ العام التفصيلي لحساب محدد */
export function buildGeneralLedger(
  entries: JEntry[],
  account: Account | undefined,
  range?: Range,
): GeneralLedgerReport {
  if (!account) {
    return { accountCode: "", openingBalance: 0, rows: [], totalDr: 0, totalCr: 0, closingBalance: 0 };
  }
  const sign = natureOf(account) === "cr" ? -1 : 1;
  const sorted = entries
    .filter((e) => e.status === "posted")
    .sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no) || a.id.localeCompare(b.id));

  let opening = 0;
  let totalDr = 0;
  let totalCr = 0;
  const rows: GeneralLedgerRow[] = [];

  for (const e of sorted) {
    for (const l of e.lines) {
      if (l.acc !== account.code) continue;
      const b = lineBase(e, l);
      const delta = round2((b.dr - b.cr) * sign);
      if (range?.from && e.date < range.from) {
        opening = round2(opening + delta);
        continue;
      }
      if (range?.to && e.date > range.to) continue;
      totalDr = round2(totalDr + b.dr);
      totalCr = round2(totalCr + b.cr);
      const prev = rows.length ? rows[rows.length - 1].runningBalance : opening;
      rows.push({
        entryId: e.id,
        no: e.no,
        date: e.date,
        desc: e.desc,
        type: e.type,
        cur: e.cur,
        rate: e.baseRate ?? e.rate,
        origDr: l.dr,
        origCr: l.cr,
        baseDr: b.dr,
        baseCr: b.cr,
        runningBalance: round2(prev + delta),
        party: l.party,
        user: e.user,
      });
    }
  }

  const closingBalance = rows.length ? rows[rows.length - 1].runningBalance : opening;
  return { accountCode: account.code, openingBalance: opening, rows, totalDr, totalCr, closingBalance };
}

export interface AgingRow {
  partyId: string;
  name: string;
  b0_30: number;
  b31_60: number;
  b61_90: number;
  b90plus: number;
  total: number;
  advance: number;
}

/** تقرير أعمار الديون (للعملاء أو الموردين) بطريقة FIFO لتسوية أقدم الأرصدة */
export function buildAgingReport(
  entries: JEntry[],
  parties: Party[],
  kind: "customer" | "supplier",
  asOf: string,
): { rows: AgingRow[]; totals: Omit<AgingRow, "partyId" | "name"> } {
  const controlAcc = kind === "customer" ? "1121" : "2101";
  const asOfMs = Date.parse(`${asOf}T00:00:00Z`);
  const chargesByParty = new Map<string, { date: string; amount: number }[]>();
  const creditsByParty = new Map<string, number>();

  const sorted = entries
    .filter((e) => e.status === "posted" && e.date <= asOf)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  for (const e of sorted) {
    for (const l of e.lines) {
      if (l.acc !== controlAcc || !l.party) continue;
      const b = lineBase(e, l);
      const charge = kind === "customer" ? b.dr : b.cr;
      const settle = kind === "customer" ? b.cr : b.dr;
      if (charge > 0) {
        const list = chargesByParty.get(l.party) ?? [];
        list.push({ date: e.date, amount: charge });
        chargesByParty.set(l.party, list);
      }
      if (settle > 0) {
        creditsByParty.set(l.party, round2((creditsByParty.get(l.party) ?? 0) + settle));
      }
    }
  }

  const rows: AgingRow[] = [];
  const totals = { b0_30: 0, b31_60: 0, b61_90: 0, b90plus: 0, total: 0, advance: 0 };

  for (const p of parties) {
    if (p.kind !== kind) continue;
    const charges = chargesByParty.get(p.id) ?? [];
    let unapplied = creditsByParty.get(p.id) ?? 0;
    let b0_30 = 0;
    let b31_60 = 0;
    let b61_90 = 0;
    let b90plus = 0;

    for (const ch of charges) {
      let open = ch.amount;
      if (unapplied > 0) {
        const applied = Math.min(open, unapplied);
        open = round2(open - applied);
        unapplied = round2(unapplied - applied);
      }
      if (open < 0.005) continue;
      const days = Math.max(0, Math.floor((asOfMs - Date.parse(`${ch.date}T00:00:00Z`)) / 86_400_000));
      if (days <= 30) b0_30 = round2(b0_30 + open);
      else if (days <= 60) b31_60 = round2(b31_60 + open);
      else if (days <= 90) b61_90 = round2(b61_90 + open);
      else b90plus = round2(b90plus + open);
    }

    const total = round2(b0_30 + b31_60 + b61_90 + b90plus);
    const advance = round2(unapplied);
    if (total < 0.005 && advance < 0.005) continue;

    rows.push({ partyId: p.id, name: p.name, b0_30, b31_60, b61_90, b90plus, total, advance });
    totals.b0_30 = round2(totals.b0_30 + b0_30);
    totals.b31_60 = round2(totals.b31_60 + b31_60);
    totals.b61_90 = round2(totals.b61_90 + b61_90);
    totals.b90plus = round2(totals.b90plus + b90plus);
    totals.total = round2(totals.total + total);
    totals.advance = round2(totals.advance + advance);
  }

  rows.sort((a, b) => b.total - a.total);
  return { rows, totals };
}

export interface InventoryValuationRow {
  code: string;
  name: string;
  unit: string;
  qty: number;
  unitCost: number;
  value: number;
}

export function buildInventoryValuation(
  entries: JEntry[],
  items: Item[],
  warehouses: Warehouse[],
): { rows: InventoryValuationRow[]; totalValue: number; glInventoryBalance: number; variance: number } {
  const rows: InventoryValuationRow[] = items.map((item) => {
    const qty = round2(itemTotalBalance(entries, items, warehouses, item.code));
    const value = round2(qty * item.cost);
    return { code: item.code, name: item.name, unit: item.unit, qty, unitCost: item.cost, value };
  });
  const totalValue = round2(rows.reduce((s, r) => s + r.value, 0));
  let glNet = 0;
  for (const e of entries) {
    if (e.status !== "posted") continue;
    for (const l of e.lines) {
      if (l.acc !== "1131") continue;
      const b = lineBase(e, l);
      glNet = round2(glNet + (b.dr - b.cr));
    }
  }
  return {
    rows,
    totalValue,
    glInventoryBalance: glNet,
    variance: round2(totalValue - glNet),
  };
}

export interface FxRevaluationRow {
  accountCode: string;
  accountName: string;
  currency: CurCode;
  originalBalance: number;
  bookBaseBalance: number;
  currentRate: number;
  revaluedBaseBalance: number;
  difference: number; // > 0 = gain (debit cash/bank, credit fxGain 4201), < 0 = loss
}

/** حساب فروق إعادة التقييم غير المحققة للصناديق والبنوك بالعملات الأجنبية */
export function buildFxRevaluation(
  entries: JEntry[],
  accounts: Account[],
  rates: Record<CurCode, number>,
  baseCurrency: CurCode,
): FxRevaluationRow[] {
  const out: FxRevaluationRow[] = [];
  for (const acc of accounts) {
    if (!acc.leaf || (acc.role !== "cash" && acc.role !== "bank")) continue;
    if (!acc.cur || acc.cur === baseCurrency) continue;
    let orig = 0;
    let bookBase = 0;
    for (const e of entries) {
      if (e.status !== "posted") continue;
      for (const l of e.lines) {
        if (l.acc !== acc.code) continue;
        if (e.cur === acc.cur) orig = round2(orig + (l.dr - l.cr));
        const b = lineBase(e, l);
        bookBase = round2(bookBase + (b.dr - b.cr));
      }
    }
    const currentRate = rates[acc.cur];
    const revaluedBaseBalance = round2(orig * currentRate);
    const difference = round2(revaluedBaseBalance - bookBase);
    if (Math.abs(orig) < 0.005 && Math.abs(bookBase) < 0.005) continue;
    out.push({
      accountCode: acc.code,
      accountName: acc.name,
      currency: acc.cur,
      originalBalance: orig,
      bookBaseBalance: bookBase,
      currentRate,
      revaluedBaseBalance,
      difference,
    });
  }
  return out;
}

/** تنزيل ملف CSV بترميز UTF-8 مع BOM لدعم العربية داخل Excel */
export function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]): void {
  const escapeCell = (value: string | number) => {
    const s = String(value ?? "");
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = [
    headers.map(escapeCell).join(","),
    ...rows.map((r) => r.map(escapeCell).join(",")),
  ].join("\r\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export interface VatMovementRow {
  entryId: string;
  no: string;
  date: string;
  desc: string;
  type: JEntry["type"];
  outputVat: number; // دائن 2103 (ضريبة مخرجات / مبيعات)
  inputOrAdjustment: number; // مدين 2103 (مرتجع / تسوية / توريد للهيئة)
  runningBalance: number; // صافي الالتزام التراكمي
}

export interface VatReport {
  defaultRate: number;
  grossSales: number;
  salesReturns: number;
  netSales: number;
  outputVat: number;
  inputOrAdjustment: number;
  netVatPayable: number;
  impliedRatePct: number;
  openingVatBalance: number;
  closingVatBalance: number;
  movements: VatMovementRow[];
}

/** تقرير ضريبة القيمة المضافة والإقرار الضريبي من حساب 2103 وإيرادات المبيعات (4101/4102) */
export function buildVatReport(
  entries: JEntry[],
  accounts: Account[],
  range?: Range,
  defaultRate = 0,
): VatReport {
  const vatAccCode = accounts.find((a) => a.code === "2103")?.code ?? "2103";
  let grossSales = 0;
  let salesReturns = 0;
  let outputVat = 0;
  let inputOrAdjustment = 0;
  let openingVatBalance = 0;

  const sorted = entries
    .filter((e) => e.status === "posted")
    .sort((a, b) => a.date.localeCompare(b.date) || a.no.localeCompare(b.no) || a.id.localeCompare(b.id));

  const movements: VatMovementRow[] = [];

  for (const e of sorted) {
    const before = Boolean(range?.from && e.date < range.from);
    const inPeriod = !before && inRange(e.date, range);

    for (const l of e.lines) {
      const b = lineBase(e, l);
      if (l.acc === vatAccCode) {
        const netLiabilityDelta = round2(b.cr - b.dr);
        if (before) {
          openingVatBalance = round2(openingVatBalance + netLiabilityDelta);
        } else if (inPeriod) {
          outputVat = round2(outputVat + b.cr);
          inputOrAdjustment = round2(inputOrAdjustment + b.dr);
          const prev = movements.length ? movements[movements.length - 1].runningBalance : openingVatBalance;
          movements.push({
            entryId: e.id,
            no: e.no,
            date: e.date,
            desc: e.desc,
            type: e.type,
            outputVat: b.cr,
            inputOrAdjustment: b.dr,
            runningBalance: round2(prev + netLiabilityDelta),
          });
        }
      } else if (inPeriod) {
        if (l.acc === "4101") grossSales = round2(grossSales + (b.cr - b.dr));
        if (l.acc === "4102") salesReturns = round2(salesReturns + (b.dr - b.cr));
      }
    }
  }

  const netSales = round2(grossSales - salesReturns);
  const netVatPayable = round2(outputVat - inputOrAdjustment);
  const closingVatBalance = round2(openingVatBalance + netVatPayable);
  const impliedRatePct = netSales > 0 ? round2((outputVat / netSales) * 100) : 0;

  return {
    defaultRate,
    grossSales,
    salesReturns,
    netSales,
    outputVat,
    inputOrAdjustment,
    netVatPayable,
    impliedRatePct,
    openingVatBalance,
    closingVatBalance,
    movements,
  };
}

