import test from "node:test";
import assert from "node:assert/strict";
import type { FixedAsset, JEntry } from "../src/lib/demo-data";
import { buildAssetDepreciationSchedule, buildCostCenterRollup, calculateMonthlyDepreciation } from "../src/lib/operations-erp";

function decliningAsset(): FixedAsset {
  return {
    id: "FA-1",
    code: "FA-001",
    name: "معدات",
    category: "معدات",
    assetAccount: "1201",
    purchaseDate: "2026-01-01",
    cost: 1200,
    salvageValue: 0,
    usefulLifeMonths: 12,
    method: "decliningBalance",
    accumulatedOpening: 0,
    status: "active",
  };
}

test("declining-balance schedule switches to remaining-life straight line and reaches salvage", () => {
  const schedule = buildAssetDepreciationSchedule(decliningAsset(), [], 12);
  assert.equal(schedule.length, 12);
  assert.equal(schedule[0].amount, 200);
  assert.equal(schedule.reduce((sum, row) => sum + row.amount, 0), 1200);
  assert.equal(schedule[11].nbv, 0);
});

test("declining-balance monthly posting catches up to salvage at the end of useful life", () => {
  const asset = decliningAsset();
  const schedule = buildAssetDepreciationSchedule(asset, [], 12);
  const history = schedule.slice(0, 11);
  const entries: JEntry[] = history.map((row, index) => ({
    id: `DEP-${index + 1}`,
    no: `DEP-${index + 1}`,
    date: `${row.period}-28`,
    desc: "إهلاك اختبار",
    type: "depreciation",
    cur: "YER",
    rate: 1,
    status: "posted",
    auto: true,
    user: "test",
    lines: [],
  }));
  const withHistory: FixedAsset = {
    ...asset,
    depreciationHistory: history.map((row, index) => ({
      period: row.period,
      date: `${row.period}-28`,
      amount: row.amount,
      entryId: `DEP-${index + 1}`,
    })),
  };
  assert.equal(calculateMonthlyDepreciation(withHistory, entries, "2026-12"), schedule[11].amount);
});


test("payroll validation rejects duplicate employees and inconsistent line arithmetic", async () => {
  const { validatePayrollLines } = await import("../src/lib/operations-erp");
  const validLine = {
    employeeId: "EMP-1", code: "E1", name: "موظف",
    baseSalary: 1000, allowances: 100, overtime: 50, bonus: 0,
    gross: 1150, deductions: 150, absenceDeduction: 50, advanceDeduction: 100, net: 1000,
  };
  assert.deepEqual(validatePayrollLines([validLine]), []);
  assert.ok(validatePayrollLines([validLine, validLine]).some((message) => message.includes("مكرر")));
  assert.ok(validatePayrollLines([{ ...validLine, net: 900 }]).some((message) => message.includes("صافي")));
});


test("cost-center parent rollups include all descendant balances without changing child rows", () => {
  const centers = [
    { id: "P", code: "P", name: "رئيسي", budget: 100, active: true },
    { id: "C", code: "C", name: "فرعي", parent: "P", budget: 50, active: true },
  ];
  const rows = [
    { id: "P", code: "P", name: "رئيسي", budget: 100, revenue: 20, expenses: 5, netProfit: 15, variance: 95, usagePct: 5, active: true },
    { id: "C", code: "C", name: "فرعي", budget: 50, revenue: 30, expenses: 10, netProfit: 20, variance: 40, usagePct: 20, active: true },
  ];
  const rolled = buildCostCenterRollup(centers, rows);
  assert.equal(rolled.find((row) => row.id === "P")?.rolledRevenue, 50);
  assert.equal(rolled.find((row) => row.id === "P")?.rolledExpenses, 15);
  assert.equal(rolled.find((row) => row.id === "P")?.childrenCount, 1);
  assert.equal(rolled.find((row) => row.id === "C")?.rolledRevenue, 30);
});


test("depreciation schedule fills a missed month without using later posted depreciation", () => {
  const asset = decliningAsset();
  const fullSchedule = buildAssetDepreciationSchedule(asset, [], 12);
  const postedRows = [fullSchedule[0], fullSchedule[2]];
  const entries: JEntry[] = postedRows.map((row, index) => ({
    id: `HIST-${index + 1}`, no: `HIST-${index + 1}`, date: `${row.period}-28`,
    desc: "إهلاك مرحّل", type: "depreciation", cur: "YER", rate: 1,
    status: "posted", auto: true, user: "test", lines: [],
  }));
  const withHistory: FixedAsset = {
    ...asset,
    depreciationHistory: postedRows.map((row, index) => ({
      period: row.period, date: `${row.period}-28`, amount: row.amount, entryId: `HIST-${index + 1}`,
    })),
  };
  assert.equal(calculateMonthlyDepreciation(withHistory, entries, "2026-02"), fullSchedule[1].amount);
  const remaining = buildAssetDepreciationSchedule(withHistory, entries, 12);
  assert.equal(remaining[0].period, "2026-02");
  assert.equal(remaining[0].amount, fullSchedule[1].amount);
  assert.equal(remaining.reduce((sum, row) => sum + row.amount, 0), 1200 - postedRows.reduce((sum, row) => sum + row.amount, 0));
});
