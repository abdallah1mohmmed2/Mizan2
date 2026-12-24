import test from "node:test";
import assert from "node:assert/strict";
import type { FixedAsset, JEntry } from "../src/lib/demo-data";
import { buildAssetDepreciationSchedule, calculateMonthlyDepreciation } from "../src/lib/operations-erp";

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
