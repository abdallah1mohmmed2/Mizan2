import test from "node:test";
import assert from "node:assert/strict";
import type { CompanyProfile, JEntry, Item } from "../src/lib/demo-data";
import { periodStats, lineBase } from "../src/lib/accounting";
import { buildCurrencyMigration } from "../src/lib/currency-migration";
import type { CurCode } from "../src/lib/format";

const company: CompanyProfile = {
  name: "شركة تقارير", activity: "تجارة", phone: "", address: "",
  baseCurrency: "YER", fiscalYearStart: "2026-01-01", branch: "الرئيسي", user: "مدير", role: "مدير",
};
const entries: JEntry[] = [
  { id: "E1", no: "INV-00001", date: "2026-06-01", desc: "مبيعات", type: "sales", cur: "YER", rate: 1,
    lines: [{ acc: "1101", dr: 425000, cr: 0 }, { acc: "4101", dr: 0, cr: 425000 }],
    status: "posted", auto: true, user: "اختبار" },
  { id: "E2", no: "JV-00001", date: "2026-06-01", desc: "تكلفة مبيعات", type: "manual", cur: "YER", rate: 1,
    lines: [{ acc: "5101", dr: 212500, cr: 0 }, { acc: "1131", dr: 0, cr: 212500 }],
    status: "posted", auto: true, user: "اختبار" },
];
const items: Item[] = [{ code: "I1", barcode: "", name: "صنف", unit: "قطعة", cost: 850, price: 1000, stock: 3, reorder: 1, sold: 0, prevSold: 0 }];

test("تقارير الأرباح والأستاذ تستخدم baseRate بعد تحويل أساس الدفاتر", () => {
  const range = { from: "2026-06-01", to: "2026-06-30" };
  const before = periodStats(entries, range);
  assert.equal(before.sales, 425000);
  assert.equal(before.cogs, 212500);
  assert.equal(before.netProfit, 212500);

  const migrated = buildCurrencyMigration({
    company, ledgerBaseCurrency: "YER",
    rates: { YER: 1, SAR: 425, USD: 1600 },
    entries, items, parties: [], target: "SAR",
    approvedBy: "مدير موثق", auditId: "AUDIT-REPORT-1", at: "2026-12-22T12:00:00.000Z",
  });
  const after = periodStats(migrated.entries, range);
  assert.equal(after.sales, 1000);
  assert.equal(after.cogs, 500);
  assert.equal(after.netProfit, 500);
  assert.deepEqual(lineBase(migrated.entries[0], migrated.entries[0].lines[0]), { dr: 1000, cr: 0 });
  assert.ok(Math.abs(migrated.items[0].cost - 2) < 1e-10);
  assert.ok(Math.abs(migrated.items[0].price - 1000 / 425) < 1e-10);
  assert.equal(migrated.items[0].stock, 3);
});

test("قيمة الأستاذ للقيد التاريخي تبقى ثابتة عند قراءة السجلات القديمة دون baseRate", () => {
  const legacy = { ...entries[0], rate: 1600, cur: "USD" as CurCode };
  assert.deepEqual(lineBase(legacy, legacy.lines[0]), { dr: 680000000, cr: 0 });
});
