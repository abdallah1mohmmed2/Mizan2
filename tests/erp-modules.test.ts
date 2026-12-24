import test from "node:test";
import assert from "node:assert/strict";
import { ACCOUNTS, DEFAULT_WAREHOUSES, type CostCenter, type Employee, type FixedAsset, type JEntry } from "../src/lib/demo-data";
import { buildEntry, entryTotals, registerAccounts } from "../src/lib/accounting";
import {
  assetAccumulatedDepreciation,
  assetNetBookValue,
  buildCostCenterReport,
  buildDepreciationPlan,
  buildDisposalPlan,
  buildPayrollAccrualLines,
  buildPayrollPaymentLines,
  calculateMonthlyDepreciation,
  computePayrollLine,
  validatePayrollLines,
} from "../src/lib/operations-erp";
import { buildBackupEnvelope, validateBackupJson } from "../src/lib/backup";
import { buildCurrencyMigration } from "../src/lib/currency-migration";

registerAccounts(ACCOUNTS);

test("Cost Centers: report aggregates allocated and unallocated revenue/expenses accurately", () => {
  const ccs: CostCenter[] = [
    { id: "CC1", code: "CC-01", name: "المبيعات", budget: 1000, active: true },
    { id: "CC2", code: "CC-02", name: "الإدارة", budget: 500, active: true },
  ];
  const entries: JEntry[] = [
    {
      id: "E1", no: "INV-1", date: "2026-05-01", desc: "مبيعات", type: "sales", cur: "YER", rate: 1,
      status: "posted", auto: true, user: "u",
      lines: [
        { acc: "1101", dr: 5000, cr: 0 },
        { acc: "4101", dr: 0, cr: 5000, costCenter: "CC1" },
      ],
    },
    {
      id: "E2", no: "PV-1", date: "2026-05-02", desc: "إعلانات", type: "expense", cur: "YER", rate: 1,
      status: "posted", auto: false, user: "u",
      lines: [
        { acc: "5205", dr: 800, cr: 0, costCenter: "CC1" },
        { acc: "1101", dr: 0, cr: 800 },
      ],
    },
    {
      id: "E3", no: "PV-2", date: "2026-05-03", desc: "إيجار غير مخصص", type: "expense", cur: "YER", rate: 1,
      status: "posted", auto: false, user: "u",
      lines: [
        { acc: "5202", dr: 600, cr: 0 },
        { acc: "1101", dr: 0, cr: 600 },
      ],
    },
  ];

  const report = buildCostCenterReport(entries, ccs, { from: "2026-05-01", to: "2026-05-31" });
  const sales = report.rows.find((r) => r.id === "CC1")!;
  assert.equal(sales.revenue, 5000);
  assert.equal(sales.expenses, 800);
  assert.equal(sales.netProfit, 4200);
  assert.equal(sales.variance, 200);
  assert.equal(sales.usagePct, 80);
  assert.equal(report.unallocatedExpenses, 600);
  assert.equal(report.totalNetProfit, 3600);
});

test("Fixed Assets: straight-line depreciation respects salvage cap and duplicate period guard", () => {
  const asset: FixedAsset = {
    id: "FA1", code: "FA-001", name: "سيارة توصيل", category: "مركبات", assetAccount: "1202",
    purchaseDate: "2026-01-10", cost: 13000, salvageValue: 1000, usefulLifeMonths: 12,
    method: "straightLine", accumulatedOpening: 11500, status: "active", costCenter: "CC1",
    depreciationHistory: [],
  };

  // Remaining depreciable = 13000 - 1000 - 11500 = 500 (< monthly 1000)
  const capAmount = calculateMonthlyDepreciation(asset, [], "2026-05");
  assert.equal(capAmount, 500);

  const plan = buildDepreciationPlan([asset], [], "2026-05");
  assert.equal(plan.total, 500);
  const built = buildEntry([], {
    date: "2026-05-31", desc: "إهلاك", type: "depreciation", cur: "YER", rate: 1,
    lines: plan.lines, auto: true,
  }, "post", "u");
  assert.equal(built.ok, true);
  if (!built.ok) return;
  const totals = entryTotals(built.entry.lines);
  assert.equal(totals.diff, 0);

  const updatedAsset: FixedAsset = {
    ...asset,
    depreciationHistory: [{ period: "2026-05", date: "2026-05-31", amount: 500, entryId: built.entry.id }],
  };
  assert.equal(calculateMonthlyDepreciation(updatedAsset, [built.entry], "2026-05"), 0);
  assert.equal(assetAccumulatedDepreciation(updatedAsset, [built.entry]), 12000);
  assert.equal(assetNetBookValue(updatedAsset, [built.entry]), 1000);

  // Disposal above NBV produces balanced gain entry to 4202
  const disposal = buildDisposalPlan(updatedAsset, [built.entry], 1500, "1101");
  assert.equal(disposal.gainLoss, 500);
  assert.equal(entryTotals(disposal.lines).diff, 0);
  assert.ok(disposal.lines.some((l) => l.acc === "4202" && l.cr === 500));
});

test("Payroll: calculates net, rejects negative net, and creates balanced accrual & payment entries", () => {
  const emp1: Employee = {
    id: "E1", code: "EMP-1", name: "علي", role: "محاسب", department: "المالية",
    hireDate: "2026-01-01", baseSalary: 1000, allowances: 200, deductions: 100, phone: "", costCenter: "CC1", active: true,
  };
  const badEmp: Employee = {
    ...emp1, id: "E2", code: "EMP-2", name: "سالم", baseSalary: 100, allowances: 0, deductions: 250,
  };

  const goodLine = computePayrollLine(emp1);
  assert.equal(goodLine.gross, 1200);
  assert.equal(goodLine.net, 1100);
  assert.equal(validatePayrollLines([goodLine]).length, 0);
  assert.ok(validatePayrollLines([computePayrollLine(badEmp)]).length > 0);

  const accrual = buildPayrollAccrualLines([goodLine], "2026-05");
  assert.equal(entryTotals(accrual).diff, 0);
  assert.ok(accrual.some((l) => l.acc === "5201" && l.dr === 1100 && l.costCenter === "CC1"));
  assert.ok(accrual.some((l) => l.acc === "2102" && l.cr === 1100));

  const payment = buildPayrollPaymentLines(1100, "1101", "2026-05");
  assert.equal(entryTotals(payment).diff, 0);
  assert.ok(payment.some((l) => l.acc === "2102" && l.dr === 1100));
  assert.ok(payment.some((l) => l.acc === "1101" && l.cr === 1100));
});

test("Backup v7 & Currency Migration: preserves and scales cost centers, assets, and employees", async () => {
  const ccs: CostCenter[] = [{ id: "CC1", code: "CC-01", name: "المبيعات", budget: 160000, active: true }];
  const assets: FixedAsset[] = [{
    id: "FA1", code: "FA-01", name: "مكتب", category: "أثاث", assetAccount: "1201",
    purchaseDate: "2026-01-01", cost: 320000, salvageValue: 0, usefulLifeMonths: 60,
    method: "straightLine", accumulatedOpening: 16000, status: "active", depreciationHistory: [],
  }];
  const emps: Employee[] = [{
    id: "EMP1", code: "EMP-01", name: "أحمد", role: "بائع", department: "المبيعات",
    hireDate: "2026-01-01", baseSalary: 160000, allowances: 16000, deductions: 0, phone: "", active: true,
  }];

  const env = await buildBackupEnvelope({
    schemaVersion: 7,
    company: { name: "شركة اختبار", activity: "تجارة", phone: "", address: "", baseCurrency: "YER", fiscalYearStart: "2026-01-01", branch: "رئيسي", user: "مدير", role: "مدير" },
    accounts: ACCOUNTS,
    parties: [],
    items: [],
    warehouses: DEFAULT_WAREHOUSES,
    costCenters: ccs,
    fixedAssets: assets,
    employees: emps,
    payrollRuns: [],
    entries: [],
    rates: { YER: 1, SAR: 425, USD: 1600 },
    displayCur: "YER",
  });

  const validated = await validateBackupJson(JSON.stringify(env));
  assert.equal(validated.ok, true);
  if (!validated.ok) return;
  assert.equal(validated.summary.costCenters, 1);
  assert.equal(validated.summary.fixedAssets, 1);
  assert.equal(validated.summary.employees, 1);

  // Backward compatibility: v6 snapshot without new optional arrays stays valid
  const v6Env = await buildBackupEnvelope({
    schemaVersion: 6,
    company: env.snapshot.company,
    accounts: ACCOUNTS,
    parties: [],
    items: [],
    warehouses: DEFAULT_WAREHOUSES,
    entries: [],
    rates: { YER: 1, SAR: 425, USD: 1600 },
    displayCur: "YER",
  });
  const validatedV6 = await validateBackupJson(JSON.stringify(v6Env));
  assert.equal(validatedV6.ok, true);
  if (validatedV6.ok) assert.equal(validatedV6.summary.costCenters, 0);

  // Currency migration scales new modules' base-currency amounts by factor (1 / 1600)
  const migrated = buildCurrencyMigration({
    company: env.snapshot.company!,
    ledgerBaseCurrency: "YER",
    rates: { YER: 1, SAR: 425, USD: 1600 },
    entries: [],
    items: [],
    parties: [],
    costCenters: ccs,
    fixedAssets: assets,
    employees: emps,
    payrollRuns: [],
    target: "USD",
    approvedBy: "مدير",
    auditId: "A1",
    at: "2026-05-18T00:00:00.000Z",
  });
  assert.equal(migrated.costCenters![0].budget, 100);
  assert.equal(migrated.fixedAssets![0].cost, 200);
  assert.equal(migrated.fixedAssets![0].accumulatedOpening, 10);
  assert.equal(migrated.employees![0].baseSalary, 100);
  assert.equal(migrated.employees![0].allowances, 10);
});
