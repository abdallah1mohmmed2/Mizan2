/**
 * محرك عمليات ERP الإضافية (دوال نقية قابلة للاختبار بدون DOM أو React):
 * - مراكز التكلفة وتحليل الربحية والموازنة
 * - الأصول الثابتة والإهلاك بالقسط الثابت والاستبعاد
 * - الموظفون ومسيّرات الرواتب الشهرية
 */
import type { CostCenter, Employee, FixedAsset, JEntry, JLine, PayrollLine } from "./demo-data";
import { accMap, lineBase, posted, type Range } from "./accounting";
import { round2 } from "./format";

/* ------------------------- مراكز التكلفة ------------------------- */

export interface CostCenterReportRow {
  id: string;
  code: string;
  name: string;
  budget: number;
  revenue: number;
  expenses: number;
  netProfit: number;
  variance: number; // budget - expenses (موجب = ضمن الموازنة)
  usagePct: number; // expenses / budget * 100
  active: boolean;
}

export interface CostCenterReport {
  rows: CostCenterReportRow[];
  unallocatedRevenue: number;
  unallocatedExpenses: number;
  totalRevenue: number;
  totalExpenses: number;
  totalNetProfit: number;
  totalBudget: number;
}

export function buildCostCenterReport(
  entries: JEntry[],
  costCenters: CostCenter[],
  range?: Range,
): CostCenterReport {
  const byId = new Map<string, { rev: number; exp: number }>();
  for (const cc of costCenters) byId.set(cc.id, { rev: 0, exp: 0 });
  let unallocatedRevenue = 0;
  let unallocatedExpenses = 0;

  for (const e of posted(entries)) {
    if (range && (e.date < range.from || e.date > range.to)) continue;
    for (const l of e.lines) {
      const acc = accMap.get(l.acc);
      if (!acc || (acc.type !== "revenue" && acc.type !== "expense")) continue;
      const b = lineBase(e, l);
      const revDelta = acc.type === "revenue" ? b.cr - b.dr : 0;
      const expDelta = acc.type === "expense" ? b.dr - b.cr : 0;
      if (l.costCenter && byId.has(l.costCenter)) {
        const cur = byId.get(l.costCenter)!;
        cur.rev = round2(cur.rev + revDelta);
        cur.exp = round2(cur.exp + expDelta);
      } else {
        unallocatedRevenue = round2(unallocatedRevenue + revDelta);
        unallocatedExpenses = round2(unallocatedExpenses + expDelta);
      }
    }
  }

  const rows: CostCenterReportRow[] = costCenters.map((cc) => {
    const agg = byId.get(cc.id) ?? { rev: 0, exp: 0 };
    const budget = round2(cc.budget ?? 0);
    return {
      id: cc.id,
      code: cc.code,
      name: cc.name,
      budget,
      revenue: agg.rev,
      expenses: agg.exp,
      netProfit: round2(agg.rev - agg.exp),
      variance: round2(budget - agg.exp),
      usagePct: budget > 0 ? round2((agg.exp / budget) * 100) : 0,
      active: cc.active,
    };
  });

  const totalRevenue = round2(rows.reduce((s, r) => s + r.revenue, 0) + unallocatedRevenue);
  const totalExpenses = round2(rows.reduce((s, r) => s + r.expenses, 0) + unallocatedExpenses);
  const totalBudget = round2(rows.reduce((s, r) => s + r.budget, 0));

  return {
    rows,
    unallocatedRevenue,
    unallocatedExpenses,
    totalRevenue,
    totalExpenses,
    totalNetProfit: round2(totalRevenue - totalExpenses),
    totalBudget,
  };
}

export interface CostCenterRollup extends CostCenterReportRow {
  childrenCount: number;
  rolledRevenue: number;
  rolledExpenses: number;
  rolledBudget: number;
  rolledNetProfit: number;
}

export function buildCostCenterRollup(costCenters: CostCenter[], rows: CostCenterReportRow[]): CostCenterRollup[] {
  const rowMap = new Map(rows.map((r) => [r.id, r]));
  const childrenMap = new Map<string, string[]>();
  for (const cc of costCenters) {
    if (cc.parent) {
      const list = childrenMap.get(cc.parent) ?? [];
      list.push(cc.id);
      childrenMap.set(cc.parent, list);
    }
  }
  const sumSubtree = (id: string, visited = new Set<string>()): { rev: number; exp: number; bud: number; count: number } => {
    if (visited.has(id)) return { rev: 0, exp: 0, bud: 0, count: 0 };
    visited.add(id);
    const self = rowMap.get(id);
    let rev = self?.revenue ?? 0;
    let exp = self?.expenses ?? 0;
    let bud = self?.budget ?? 0;
    let count = 0;
    for (const childId of childrenMap.get(id) ?? []) {
      const sub = sumSubtree(childId, visited);
      rev = round2(rev + sub.rev);
      exp = round2(exp + sub.exp);
      bud = round2(bud + sub.bud);
      count += 1 + sub.count;
    }
    return { rev, exp, bud, count };
  };
  return rows.map((r) => {
    const agg = sumSubtree(r.id);
    return {
      ...r,
      childrenCount: agg.count,
      rolledRevenue: agg.rev,
      rolledExpenses: agg.exp,
      rolledBudget: agg.bud,
      rolledNetProfit: round2(agg.rev - agg.exp),
    };
  });
}

/* ------------------------- الأصول الثابتة والإهلاك ------------------------- */

export function assetAccumulatedDepreciation(asset: FixedAsset, entries: JEntry[]): number {
  const activeIds = new Set(posted(entries).filter((e) => !e.reversedBy).map((e) => e.id));
  const historySum = (asset.depreciationHistory ?? []).reduce(
    (s, h) => (activeIds.has(h.entryId) ? s + h.amount : s),
    0,
  );
  return round2(Math.min(Math.max(0, asset.cost - asset.salvageValue), asset.accumulatedOpening + historySum));
}

export function assetNetBookValue(asset: FixedAsset, entries: JEntry[]): number {
  if (asset.status === "disposed") return 0;
  return round2(Math.max(0, asset.cost - assetAccumulatedDepreciation(asset, entries)));
}

export function hasActiveDepreciationForPeriod(asset: FixedAsset, entries: JEntry[], period: string): boolean {
  const activeIds = new Set(posted(entries).filter((e) => !e.reversedBy).map((e) => e.id));
  return (asset.depreciationHistory ?? []).some((h) => h.period === period && activeIds.has(h.entryId));
}

function monthIndex(period: string): number {
  const [year, month] = period.split("-").map(Number);
  return year * 12 + month - 1;
}

function depreciationAmountForPeriod(asset: FixedAsset, accumulated: number, period: string): number {
  const depreciable = round2(asset.cost - asset.salvageValue);
  const remaining = round2(depreciable - accumulated);
  if (remaining <= 0.005 || asset.usefulLifeMonths <= 0) return 0;

  if (asset.method === "decliningBalance") {
    const elapsedMonths = Math.max(1, monthIndex(period) - monthIndex(asset.purchaseDate.slice(0, 7)) + 1);
    const remainingLife = Math.max(1, asset.usefulLifeMonths - elapsedMonths + 1);
    const declining = round2((asset.cost - accumulated) * Math.min(1, 2 / asset.usefulLifeMonths));
    const straightLineRemaining = round2(remaining / remainingLife);
    return round2(Math.min(Math.max(0.01, declining, straightLineRemaining), remaining));
  }

  const monthly = round2(depreciable / asset.usefulLifeMonths);
  return round2(Math.min(monthly, remaining));
}

export function calculateMonthlyDepreciation(asset: FixedAsset, entries: JEntry[], period: string): number {
  if (asset.status !== "active") return 0;
  if (!/^\d{4}-\d{2}$/.test(period)) return 0;
  if (period < asset.purchaseDate.slice(0, 7)) return 0;
  if (hasActiveDepreciationForPeriod(asset, entries, period)) return 0;
  const activeIds = new Set(posted(entries).filter((entry) => !entry.reversedBy).map((entry) => entry.id));
  const accumulatedBeforePeriod = round2(Math.min(
    Math.max(0, asset.cost - asset.salvageValue),
    asset.accumulatedOpening + (asset.depreciationHistory ?? [])
      .filter((history) => history.period < period && activeIds.has(history.entryId))
      .reduce((sum, history) => sum + history.amount, 0),
  ));
  return depreciationAmountForPeriod(asset, accumulatedBeforePeriod, period);
}

export interface AssetScheduleRow {
  monthIndex: number;
  period: string;
  amount: number;
  accumulated: number;
  nbv: number;
}

export function buildAssetDepreciationSchedule(asset: FixedAsset, entries: JEntry[], maxMonths = 120): AssetScheduleRow[] {
  const rows: AssetScheduleRow[] = [];
  const depreciable = round2(asset.cost - asset.salvageValue);
  if (depreciable <= 0 || asset.usefulLifeMonths <= 0) return rows;

  const activeIds = new Set(posted(entries).filter((entry) => !entry.reversedBy).map((entry) => entry.id));
  const postedByPeriod = new Map<string, number>();
  for (const history of asset.depreciationHistory ?? []) {
    if (!activeIds.has(history.entryId)) continue;
    postedByPeriod.set(history.period, round2((postedByPeriod.get(history.period) ?? 0) + history.amount));
  }
  let accum = round2(Math.min(depreciable, Math.max(0, asset.accumulatedOpening)));
  const [startY, startM] = asset.purchaseDate.slice(0, 7).split("-").map(Number);
  const limit = Math.max(0, Math.min(maxMonths, Math.max(asset.usefulLifeMonths, 12)));
  let curY = startY || new Date().getFullYear();
  let curM = startM || 1;

  for (let idx = 0; idx < limit && accum < depreciable - 0.005; idx += 1) {
    const period = `${String(curY).padStart(4, "0")}-${String(curM).padStart(2, "0")}`;
    const alreadyPosted = postedByPeriod.get(period);
    if (alreadyPosted !== undefined) {
      accum = round2(Math.min(depreciable, accum + alreadyPosted));
    } else {
      const amount = depreciationAmountForPeriod(asset, accum, period);
      if (amount > 0) {
        accum = round2(accum + amount);
        rows.push({
          monthIndex: rows.length + 1,
          period,
          amount,
          accumulated: accum,
          nbv: round2(Math.max(asset.salvageValue, asset.cost - accum)),
        });
      }
    }
    curM += 1;
    if (curM > 12) { curM = 1; curY += 1; }
  }
  return rows;
}

export interface DepreciationPlanItem {
  assetId: string;
  code: string;
  name: string;
  amount: number;
  costCenter?: string;
}

export interface DepreciationPlan {
  period: string;
  items: DepreciationPlanItem[];
  total: number;
  lines: JLine[];
}

export function buildDepreciationPlan(assets: FixedAsset[], entries: JEntry[], period: string): DepreciationPlan {
  const items: DepreciationPlanItem[] = [];
  const byCostCenter = new Map<string, number>();
  let total = 0;

  for (const asset of assets) {
    const amount = calculateMonthlyDepreciation(asset, entries, period);
    if (amount <= 0) continue;
    items.push({ assetId: asset.id, code: asset.code, name: asset.name, amount, costCenter: asset.costCenter });
    total = round2(total + amount);
    const key = asset.costCenter ?? "";
    byCostCenter.set(key, round2((byCostCenter.get(key) ?? 0) + amount));
  }

  const lines: JLine[] = [];
  if (total > 0) {
    for (const [cc, amt] of byCostCenter.entries()) {
      if (amt <= 0) continue;
      lines.push({
        acc: "5206",
        dr: amt,
        cr: 0,
        ...(cc ? { costCenter: cc } : {}),
        memo: `مصروف إهلاك فترة ${period}`,
      });
    }
    lines.push({
      acc: "1209",
      dr: 0,
      cr: total,
      memo: `مجمع إهلاك الأصول الثابتة فترة ${period}`,
    });
  }

  return { period, items, total, lines };
}

export interface DisposalPlan {
  cost: number;
  accumulated: number;
  nbv: number;
  proceeds: number;
  gainLoss: number; // موجب = ربح استبعاد، سالب = خسارة استبعاد
  lines: JLine[];
}

export function buildDisposalPlan(
  asset: FixedAsset,
  entries: JEntry[],
  proceeds: number,
  cashAccount?: string,
): DisposalPlan {
  const cost = round2(asset.cost);
  const accumulated = assetAccumulatedDepreciation(asset, entries);
  const nbv = round2(Math.max(0, cost - accumulated));
  const cleanProceeds = round2(Math.max(0, proceeds));
  const gainLoss = round2(cleanProceeds - nbv);

  const lines: JLine[] = [];
  if (cleanProceeds > 0 && cashAccount) {
    lines.push({ acc: cashAccount, dr: cleanProceeds, cr: 0, memo: `متحصلات بيع أصل ${asset.code}` });
  }
  if (accumulated > 0) {
    lines.push({ acc: "1209", dr: accumulated, cr: 0, memo: `إقفال مجمع إهلاك ${asset.code}` });
  }
  if (gainLoss < -0.005) {
    lines.push({
      acc: "5210",
      dr: round2(-gainLoss),
      cr: 0,
      ...(asset.costCenter ? { costCenter: asset.costCenter } : {}),
      memo: `خسارة استبعاد أصل ${asset.code}`,
    });
  }
  lines.push({ acc: asset.assetAccount, dr: 0, cr: cost, memo: `استبعاد تكلفة أصل ${asset.code}` });
  if (gainLoss > 0.005) {
    lines.push({
      acc: "4202",
      dr: 0,
      cr: round2(gainLoss),
      ...(asset.costCenter ? { costCenter: asset.costCenter } : {}),
      memo: `ربح استبعاد أصل ${asset.code}`,
    });
  }

  return { cost, accumulated, nbv, proceeds: cleanProceeds, gainLoss, lines };
}

/* ------------------------- الموظفون والرواتب ------------------------- */

export function computePayrollLine(
  employee: Employee,
  adj?: { overtime?: number; bonus?: number; absenceDeduction?: number; advanceDeduction?: number; note?: string },
): PayrollLine {
  const baseSalary = round2(employee.baseSalary);
  const allowances = round2(employee.allowances);
  const overtime = round2(Math.max(0, adj?.overtime ?? 0));
  const bonus = round2(Math.max(0, adj?.bonus ?? 0));
  const gross = round2(baseSalary + allowances + overtime + bonus);
  const absenceDeduction = round2(Math.max(0, adj?.absenceDeduction ?? 0));
  const advanceDeduction = round2(Math.max(0, adj?.advanceDeduction ?? 0));
  const deductions = round2(employee.deductions + absenceDeduction + advanceDeduction);
  const net = round2(gross - deductions);
  return {
    employeeId: employee.id,
    code: employee.code,
    name: employee.name,
    baseSalary,
    allowances,
    ...(overtime > 0 ? { overtime } : {}),
    ...(bonus > 0 ? { bonus } : {}),
    gross,
    deductions,
    ...(absenceDeduction > 0 ? { absenceDeduction } : {}),
    ...(advanceDeduction > 0 ? { advanceDeduction } : {}),
    net,
    ...(adj?.note?.trim() ? { note: adj.note.trim() } : {}),
    ...(employee.costCenter ? { costCenter: employee.costCenter } : {}),
  };
}

export function validatePayrollLines(lines: PayrollLine[]): string[] {
  const errs: string[] = [];
  if (!lines.length) {
    errs.push("لا يوجد موظفون نشطون لإنشاء مسيّر الرواتب.");
    return errs;
  }
  const seenEmployees = new Set<string>();
  for (const line of lines) {
    if (!line.employeeId || seenEmployees.has(line.employeeId)) {
      errs.push(`الموظف «${line.name}» مكرر في مسيّر الرواتب.`);
      continue;
    }
    seenEmployees.add(line.employeeId);
    const overtime = line.overtime ?? 0;
    const bonus = line.bonus ?? 0;
    const absence = line.absenceDeduction ?? 0;
    const advance = line.advanceDeduction ?? 0;
    const values = [line.baseSalary, line.allowances, overtime, bonus, line.gross, line.deductions, absence, advance, line.net];
    if (values.some((value) => !Number.isFinite(value) || value < 0)) {
      errs.push(`توجد قيمة راتب أو استقطاع غير صالحة للموظف «${line.name}».`);
      continue;
    }
    const expectedGross = round2(line.baseSalary + line.allowances + overtime + bonus);
    if (Math.abs(expectedGross - line.gross) > 0.01) {
      errs.push(`إجمالي المستحقات للموظف «${line.name}» لا يطابق مكوناته.`);
    }
    if (line.deductions + 0.005 < absence + advance) {
      errs.push(`تفاصيل الاستقطاعات للموظف «${line.name}» تتجاوز إجمالي الاستقطاعات.`);
    }
    if (Math.abs(round2(line.gross - line.deductions) - line.net) > 0.01) {
      errs.push(`صافي راتب الموظف «${line.name}» لا يطابق المستحقات بعد الاستقطاعات.`);
    }
  }
  const totalNet = round2(lines.reduce((s, l) => s + l.net, 0));
  if (totalNet <= 0) {
    errs.push("إجمالي صافي مسيّر الرواتب يجب أن يكون أكبر من صفر.");
  }
  return errs;
}

export function buildPayrollAccrualLines(lines: PayrollLine[], period: string): JLine[] {
  const byCc = new Map<string, number>();
  let totalNet = 0;
  for (const line of lines) {
    if (line.net <= 0) continue;
    totalNet = round2(totalNet + line.net);
    const key = line.costCenter ?? "";
    byCc.set(key, round2((byCc.get(key) ?? 0) + line.net));
  }
  const out: JLine[] = [];
  for (const [cc, amt] of byCc.entries()) {
    out.push({
      acc: "5201",
      dr: amt,
      cr: 0,
      ...(cc ? { costCenter: cc } : {}),
      memo: `استحقاق رواتب شهر ${period}`,
    });
  }
  out.push({
    acc: "2102",
    dr: 0,
    cr: totalNet,
    memo: `رواتب مستحقة الدفع – شهر ${period}`,
  });
  return out;
}

export function buildPayrollPaymentLines(totalNet: number, cashAccount: string, period: string): JLine[] {
  const amount = round2(totalNet);
  return [
    { acc: "2102", dr: amount, cr: 0, memo: `سداد رواتب شهر ${period}` },
    { acc: cashAccount, dr: 0, cr: amount, memo: `صرف رواتب شهر ${period}` },
  ];
}
