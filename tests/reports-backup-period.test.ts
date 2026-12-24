import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";

import { ACCOUNTS, DEFAULT_RATES, DEFAULT_WAREHOUSES, type CompanyProfile, type JEntry, type Party, type Item } from "../src/lib/demo-data";
import {
  buildAgingReport,
  buildBalanceSheet,
  buildFxRevaluation,
  buildGeneralLedger,
  buildIncomeStatement,
  buildInventoryValuation,
  buildTrialBalance,
} from "../src/lib/reports";
import { buildBackupEnvelope, validateBackupJson } from "../src/lib/backup";
import { readCurrencyMigrationBackups, readLocalSnapshot, restoreSnapshotAtomically, writeLocalSnapshot } from "../src/lib/local-store";

const sampleCompany: CompanyProfile = {
  name: "شركة اختبار",
  activity: "تجارة عامة",
  phone: "777000000",
  address: "صنعاء",
  baseCurrency: "YER",
  fiscalYearStart: "2026-01-01",
  branch: "الرئيسي",
  user: "المدير",
  role: "محاسب",
};

const sampleParties: Party[] = [
  { id: "C1", name: "عميل 1", kind: "customer", city: "صنعاء", phone: "", limit: 1_000_000, active: true },
  { id: "S1", name: "مورد 1", kind: "supplier", city: "صنعاء", phone: "", active: true },
];

const sampleItems: Item[] = [
  { code: "IT1", name: "صنف تجريبي", barcode: "123", unit: "حبة", cost: 100, price: 150, stock: 0, reorder: 2, sold: 0, prevSold: 0, active: true },
];

const sampleEntries: JEntry[] = [
  {
    id: "E00001", no: "JV-00001", date: "2026-01-01", desc: "رأس مال افتتاحي",
    type: "opening", cur: "YER", rate: 1, status: "posted", auto: false, user: "المدير",
    lines: [{ acc: "1101", dr: 50000, cr: 0 }, { acc: "3101", dr: 0, cr: 50000 }],
  },
  {
    id: "E00002", no: "JV-00002", date: "2026-01-05", desc: "إيداع بنكي دولار",
    type: "manual", cur: "USD", rate: 1500, status: "posted", auto: false, user: "المدير",
    lines: [{ acc: "1113", dr: 10, cr: 0 }, { acc: "3101", dr: 0, cr: 10 }],
  },
  {
    id: "E00003", no: "PUR-00001", date: "2026-02-01", desc: "شراء بضاعة آجل",
    type: "purchase", cur: "YER", rate: 1, status: "posted", auto: true, user: "المدير",
    lines: [{ acc: "1131", dr: 1000, cr: 0 }, { acc: "2101", dr: 0, cr: 1000, party: "S1" }],
    document: { kind: "purchase", partyId: "S1", partyName: "مورد 1", paidAmount: 0, dueAmount: 1000, warehouseId: DEFAULT_WAREHOUSES[0].id, lines: [{ itemCode: "IT1", itemName: "صنف تجريبي", unit: "حبة", quantity: 10, unitPrice: 100, lineTotal: 1000 }] },
  },
  {
    id: "E00004", no: "INV-00001", date: "2026-02-10", desc: "بيع بضاعة آجل",
    type: "sales", cur: "YER", rate: 1, status: "posted", auto: true, user: "المدير",
    lines: [
      { acc: "1121", dr: 600, cr: 0, party: "C1" },
      { acc: "4101", dr: 0, cr: 600 },
      { acc: "5101", dr: 400, cr: 0 },
      { acc: "1131", dr: 0, cr: 400 },
    ],
    document: { kind: "sale", partyId: "C1", partyName: "عميل 1", paidAmount: 0, dueAmount: 600, warehouseId: DEFAULT_WAREHOUSES[0].id, lines: [{ itemCode: "IT1", itemName: "صنف تجريبي", unit: "حبة", quantity: 4, unitPrice: 150, lineTotal: 600, costTotal: 400 }] },
  },
  {
    id: "E00005", no: "PV-00001", date: "2026-03-01", desc: "مصروف إيجار",
    type: "expense", cur: "YER", rate: 1, status: "posted", auto: false, user: "المدير",
    lines: [{ acc: "5202", dr: 100, cr: 0 }, { acc: "1101", dr: 0, cr: 100 }],
  },
  {
    id: "E00006", no: "RV-00001", date: "2026-03-15", desc: "سند قبض جزئي",
    type: "receipt", cur: "YER", rate: 1, status: "posted", auto: true, user: "المدير",
    lines: [{ acc: "1101", dr: 200, cr: 0 }, { acc: "1121", dr: 0, cr: 200, party: "C1" }],
  },
];

test("ميزان المراجعة متوازن ويطابق الافتتاحي وحركة الفترة والختامي", () => {
  const tb = buildTrialBalance(sampleEntries, ACCOUNTS, { from: "2026-02-01", to: "2026-03-31" });
  assert.equal(tb.balanced, true);
  assert.equal(tb.totals.openingDr, 65000);
  assert.equal(tb.totals.openingCr, 65000);
  assert.equal(tb.totals.periodDr, tb.totals.periodCr);
  assert.equal(tb.totals.closingDr, tb.totals.closingCr);
});

test("قائمة الدخل والميزانية العمومية متطابقتان ومتوازنتان", () => {
  const pnl = buildIncomeStatement(sampleEntries, ACCOUNTS, { from: "2026-01-01", to: "2026-12-31" });
  assert.equal(pnl.netSales, 600);
  assert.equal(pnl.totalCogs, 400);
  assert.equal(pnl.grossProfit, 200);
  assert.equal(pnl.totalOpex, 100);
  assert.equal(pnl.netProfit, 100);

  const bs = buildBalanceSheet(sampleEntries, ACCOUNTS, "2026-12-31");
  assert.equal(bs.balanced, true);
  assert.equal(bs.currentPeriodNetProfit, 100);
  assert.equal(bs.totalAssets, bs.totalLiabilitiesAndEquity);
});

test("دفتر الأستاذ العام يحسب الرصيد الجاري ويطابق الميزان", () => {
  const cashAcc = ACCOUNTS.find((a) => a.code === "1101")!;
  const gl = buildGeneralLedger(sampleEntries, cashAcc, { from: "2026-02-01", to: "2026-12-31" });
  assert.equal(gl.openingBalance, 50000);
  assert.equal(gl.closingBalance, 50100);
  assert.equal(gl.rows.length, 2);
});

test("تقرير أعمار الديون يوزع الرصيد المتبقي بعد السداد الجزئي بطريقة FIFO", () => {
  const aging = buildAgingReport(sampleEntries, sampleParties, "customer", "2026-04-20");
  assert.equal(aging.rows.length, 1);
  assert.equal(aging.rows[0].total, 400); // 600 invoice - 200 receipt
  assert.equal(aging.rows[0].b61_90, 400); // 2026-02-10 -> 2026-04-20 = 69 days
});

test("تقييم المخزون يطابق رصيد حساب 1131 في الأستاذ العام", () => {
  const inv = buildInventoryValuation(sampleEntries, sampleItems, DEFAULT_WAREHOUSES);
  assert.equal(inv.rows[0].qty, 6);
  assert.equal(inv.totalValue, 600);
  assert.equal(inv.glInventoryBalance, 600);
  assert.equal(inv.variance, 0);
});

test("إعادة تقييم فروق العملة تحسب الربح غير المحقق للحساب البنكي بالدولار", () => {
  const reval = buildFxRevaluation(sampleEntries, ACCOUNTS, DEFAULT_RATES, "YER");
  const usdRow = reval.find((r) => r.accountCode === "1113")!;
  assert.equal(usdRow.originalBalance, 10);
  assert.equal(usdRow.bookBaseBalance, 15000); // booked at 1500
  assert.equal(usdRow.revaluedBaseBalance, 16000); // current DEFAULT_RATES.USD = 1600
  assert.equal(usdRow.difference, 1000);
});

test("النسخة الاحتياطية تتحقق من بصمة SHA-256 وترفض التلاعب أو القيود غير المتوازنة", async () => {
  const snapshot = {
    schemaVersion: 6 as const,
    company: sampleCompany,
    accounts: ACCOUNTS,
    parties: sampleParties,
    items: sampleItems,
    warehouses: DEFAULT_WAREHOUSES,
    entries: sampleEntries,
    rates: DEFAULT_RATES,
    displayCur: "YER" as const,
  };
  const env = await buildBackupEnvelope(snapshot, "2026-05-01T00:00:00.000Z");
  const ok = await validateBackupJson(JSON.stringify(env));
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.summary.entries, sampleEntries.length);

  // Tamper with data without updating checksum
  const tampered = { ...env, snapshot: { ...env.snapshot, company: { ...sampleCompany, name: "شركة مزورة" } } };
  const bad = await validateBackupJson(JSON.stringify(tampered));
  assert.equal(bad.ok, false);

  // Unbalanced posted entry with valid checksum should still be rejected
  const unbalancedEntries: JEntry[] = [
    { ...sampleEntries[0], lines: [{ acc: "1101", dr: 100, cr: 0 }, { acc: "3101", dr: 0, cr: 50 }] },
  ];
  const badEnv = await buildBackupEnvelope({ ...snapshot, entries: unbalancedEntries });
  const badRes = await validateBackupJson(JSON.stringify(badEnv));
  assert.equal(badRes.ok, false);
});

test("الاستعادة الذرية تحفظ نسخة أمان قبل استبدال اللقطة المحلية", async () => {
  const initial = {
    schemaVersion: 6 as const,
    company: sampleCompany,
    accounts: ACCOUNTS,
    parties: sampleParties,
    items: sampleItems,
    warehouses: DEFAULT_WAREHOUSES,
    entries: sampleEntries,
    rates: DEFAULT_RATES,
    displayCur: "YER" as const,
  };
  await writeLocalSnapshot(initial, null);
  const replacement = { ...initial, company: { ...sampleCompany, name: "الشركة المستعادة" }, entries: sampleEntries.slice(0, 2) };
  await restoreSnapshotAtomically(replacement, "test-pre-restore");

  const current = await readLocalSnapshot();
  assert.equal(current?.company?.name, "الشركة المستعادة");
  assert.equal(current?.entries.length, 2);

  const backups = await readCurrencyMigrationBackups();
  assert.ok(backups.some((b) => b.backupId.startsWith("test-pre-restore-") && b.entries.length === sampleEntries.length));
});
