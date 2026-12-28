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

export interface CostCenterRollupRow extends CostCenterReportRow {
  rolledRevenue: number;
  rolledExpenses: number;
  rolledNetProfit: number;
  childrenCount: number;
}

export function buildCostCenterRollup(
  costCenters: CostCenter[],
  rows: CostCenterReportRow[],
): CostCenterRollupRow[] {
  const rowById = new Map(rows.map((r) => [r.id, r]));
  const childrenByParent = new Map<string, string[]>();
  for (const cc of costCenters) {
    if (!cc.parent) continue;
    const list = childrenByParent.get(cc.parent) ?? [];
    list.push(cc.id);
    childrenByParent.set(cc.parent, list);
  }

  const collectDescendants = (id: string, visited = new Set<string>()): string[] => {
    if (visited.has(id)) return [];
    visited.add(id);
    const direct = childrenByParent.get(id) ?? [];
    const out: string[] = [];
    for (const childId of direct) {
      out.push(childId, ...collectDescendants(childId, visited));
    }
    return out;
  };

  return rows.map((row) => {
    const desc = collectDescendants(row.id);
    const descRev = desc.reduce((s, cid) => s + (rowById.get(cid)?.revenue ?? 0), 0);
    const descExp = desc.reduce((s, cid) => s + (rowById.get(cid)?.expenses ?? 0), 0);
    const rolledRevenue = round2(row.revenue + descRev);
    const rolledExpenses = round2(row.expenses + descExp);
    return {
      ...row,
      rolledRevenue,
      rolledExpenses,
      rolledNetProfit: round2(rolledRevenue - rolledExpenses),
      childrenCount: desc.length,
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

function addMonthsToPeriod(period: string, offset: number): string {
  const [y, m] = period.split("-").map(Number);
  const total = (y * 12 + (m - 1)) + offset;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, "0")}`;
}

export interface DepreciationScheduleRow {
  period: string;
  amount: number;
  accumulated: number;
  nbv: number;
}

export function buildAssetDepreciationSchedule(
  asset: FixedAsset,
  entries: JEntry[],
  maxMonths = asset.usefulLifeMonths,
): DepreciationScheduleRow[] {
  if (asset.status !== "active" || asset.usefulLifeMonths <= 0 || maxMonths <= 0) return [];
  const activeIds = new Set(posted(entries).filter((e) => !e.reversedBy).map((e) => e.id));
  const postedByPeriod = new Map<string, number>();
  let totalPostedHistory = 0;
  for (const h of asset.depreciationHistory ?? []) {
    if (!activeIds.has(h.entryId)) continue;
    postedByPeriod.set(h.period, round2((postedByPeriod.get(h.period) ?? 0) + h.amount));
    totalPostedHistory = round2(totalPostedHistory + h.amount);
  }
  const startPeriod = asset.purchaseDate.slice(0, 7);
  const depreciable = round2(Math.max(0, asset.cost - asset.salvageValue));
  if (depreciable <= 0) return [];

  const totalRemainingTarget = round2(Math.max(0, depreciable - (asset.accumulatedOpening + totalPostedHistory)));
  if (totalRemainingTarget <= 0.005) return [];

  const lifePeriods: string[] = [];
  for (let i = 0; i < asset.usefulLifeMonths; i++) {
    lifePeriods.push(addMonthsToPeriod(startPeriod, i));
  }
  const totalUnpostedInLife = lifePeriods.filter((p) => !postedByPeriod.has(p)).length;

  const rows: DepreciationScheduleRow[] = [];
  const slMonthly = round2(depreciable / asset.usefulLifeMonths);
  const ddbRate = asset.usefulLifeMonths > 0 ? 2 / asset.usefulLifeMonths : 0;

  let simulatedAccumulated = round2(Math.min(depreciable, asset.accumulatedOpening));
  let emittedSum = 0;
  let unpostedSeen = 0;

  for (let i = 0; i < lifePeriods.length && rows.length < maxMonths; i++) {
    const period = lifePeriods[i];
    const postedAmt = postedByPeriod.get(period);
    if (postedAmt !== undefined) {
      simulatedAccumulated = round2(Math.min(depreciable, simulatedAccumulated + postedAmt));
      continue;
    }

    const remainingTarget = round2(Math.max(0, totalRemainingTarget - emittedSum));
    if (remainingTarget <= 0.005) break;

    const monthsLeftFromStart = Math.max(1, asset.usefulLifeMonths - i);
    const isLastUnposted = unpostedSeen + 1 >= totalUnpostedInLife;
    let amount = 0;

    if (isLastUnposted) {
      amount = remainingTarget;
    } else if (asset.method === "decliningBalance") {
      const nbvBefore = round2(asset.cost - simulatedAccumulated);
      const ddb = round2(nbvBefore * ddbRate);
      const slRemaining = round2(Math.max(0, depreciable - simulatedAccumulated) / monthsLeftFromStart);
      amount = round2(Math.min(remainingTarget, Math.max(ddb, slRemaining)));
    } else {
      amount = round2(Math.min(remainingTarget, slMonthly));
    }

    simulatedAccumulated = round2(simulatedAccumulated + amount);
    emittedSum = round2(emittedSum + amount);
    unpostedSeen++;
    rows.push({
      period,
      amount,
      accumulated: simulatedAccumulated,
      nbv: round2(Math.max(0, asset.cost - simulatedAccumulated)),
    });
  }
  return rows;
}

export function calculateMonthlyDepreciation(asset: FixedAsset, entries: JEntry[], period: string): number {
  if (asset.status !== "active") return 0;
  if (!/^\d{4}-\d{2}$/.test(period)) return 0;
  if (period < asset.purchaseDate.slice(0, 7)) return 0;
  if (hasActiveDepreciationForPeriod(asset, entries, period)) return 0;
  const depreciable = round2(asset.cost - asset.salvageValue);
  if (depreciable <= 0 || asset.usefulLifeMonths <= 0) return 0;
  const accumulated = assetAccumulatedDepreciation(asset, entries);
  const remaining = round2(depreciable - accumulated);
  if (remaining <= 0.005) return 0;
  if (asset.method === "decliningBalance") {
    const schedule = buildAssetDepreciationSchedule(asset, entries, asset.usefulLifeMonths);
    const hit = schedule.find((row) => row.period === period);
    return hit ? hit.amount : round2(Math.min(remaining, round2((asset.cost - accumulated) * (2 / asset.usefulLifeMonths))));
  }
  const monthly = round2(depreciable / asset.usefulLifeMonths);
  return round2(Math.min(monthly, remaining));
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

export function computePayrollLine(employee: Employee): PayrollLine {
  const baseSalary = round2(employee.baseSalary);
  const allowances = round2(employee.allowances);
  const gross = round2(baseSalary + allowances);
  const deductions = round2(employee.deductions);
  const net = round2(gross - deductions);
  return {
    employeeId: employee.id,
    code: employee.code,
    name: employee.name,
    baseSalary,
    allowances,
    gross,
    deductions,
    net,
    ...(employee.costCenter ? { costCenter: employee.costCenter } : {}),
  };
}

export function validatePayrollLines(lines: PayrollLine[]): string[] {
  const errs: string[] = [];
  if (!lines.length) {
    errs.push("لا يوجد موظفون نشطون لإنشاء مسيّر الرواتب.");
    return errs;
  }
  const seen = new Set<string>();
  for (const line of lines) {
    if (seen.has(line.employeeId)) {
      errs.push(`الموظف «${line.name}» مكرر في مسيّر الرواتب.`);
    }
    seen.add(line.employeeId);
    const expectedGross = round2(
      line.baseSalary + line.allowances + (line.overtime ?? 0) + (line.bonus ?? 0),
    );
    if (Math.abs(round2(line.gross) - expectedGross) > 0.01) {
      errs.push(`إجمالي مستحقات الموظف «${line.name}» غير مطابق لمجموع البنود.`);
    }
    const expectedNet = round2(line.gross - line.deductions);
    if (Math.abs(round2(line.net) - expectedNet) > 0.01) {
      errs.push(`صافي راتب الموظف «${line.name}» غير مطابق لمعادلة (الإجمالي − الاستقطاعات).`);
    }
    if (!Number.isFinite(line.net) || line.net < 0) {
      errs.push(`صافي راتب الموظف «${line.name}» سالب أو غير صالح.`);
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
