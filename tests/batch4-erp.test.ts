import test from "node:test";
import assert from "node:assert/strict";
import "fake-indexeddb/auto";

import { ACCOUNTS, DEFAULT_RATES, DEFAULT_WAREHOUSES, type JEntry } from "../src/lib/demo-data";
import {
  createIsolatedCompany,
  deleteIsolatedCompany,
  readCompaniesRegistry,
  readLocalSnapshot,
  saveCompaniesRegistry,
  writeLocalSnapshot,
  type LocalSnapshot,
} from "../src/lib/local-store";
import { buildVatReport } from "../src/lib/reports";
import { buildBackupEnvelope, validateBackupJson } from "../src/lib/backup";

function makeBaseSnapshot(companyName: string, baseCurrency: "YER" | "SAR" | "USD", entries: JEntry[]): Omit<LocalSnapshot, "updatedAt"> {
  return {
    schemaVersion: 9,
    company: {
      name: companyName,
      activity: "تجارة عامة",
      phone: "",
      address: "",
      baseCurrency,
      fiscalYearStart: "2026-01-01",
      branch: "الفرع الرئيسي",
      user: "مدير الاختبار",
      role: "محاسب رئيسي",
    },
    branches: [{ id: "BR-01", code: "MAIN", name: "الفرع الرئيسي", city: "صنعاء", phone: "", active: true }],
    accounts: ACCOUNTS,
    parties: [],
    items: [],
    warehouses: DEFAULT_WAREHOUSES,
    entries,
    rates: DEFAULT_RATES,
    displayCur: baseCurrency,
  };
}

test("multi-company IndexedDB storage isolates snapshots and protects active company deletion", async () => {
  const primaryRev = await writeLocalSnapshot(makeBaseSnapshot("شركة ألف", "YER", [
    {
      id: "E1", no: "JV-0001", date: "2026-02-01", desc: "رأس مال ألف", type: "opening", cur: "YER", rate: 1,
      status: "posted", auto: false, user: "اختبار",
      lines: [{ acc: "1101", dr: 50000, cr: 0 }, { acc: "3101", dr: 0, cr: 50000 }],
    },
  ]), null, "primary");
  assert.ok(primaryRev);

  const co2 = { id: "co-test-beta", name: "شركة باء", baseCurrency: "SAR" as const, createdAt: "2026-02-02T00:00:00Z" };
  const { registry } = await createIsolatedCompany(co2, makeBaseSnapshot("شركة باء", "SAR", [
    {
      id: "B1", no: "JV-0001", date: "2026-02-02", desc: "رأس مال باء", type: "opening", cur: "SAR", rate: 1,
      status: "posted", auto: false, user: "اختبار",
      lines: [{ acc: "1101", dr: 1200, cr: 0 }, { acc: "3101", dr: 0, cr: 1200 }],
    },
  ]), { id: "primary", name: "شركة ألف", baseCurrency: "YER", createdAt: "2026-02-01T00:00:00Z" });
  assert.equal(registry.companies.length, 2);

  // Confirm strict isolation between primary and co-test-beta
  const pSnap = await readLocalSnapshot("primary");
  const bSnap = await readLocalSnapshot("co-test-beta");
  assert.equal(pSnap?.company?.name, "شركة ألف");
  assert.equal(pSnap?.entries[0].lines[0].dr, 50000);
  assert.equal(bSnap?.company?.name, "شركة باء");
  assert.equal(bSnap?.entries[0].lines[0].dr, 1200);

  // Switch active company to co-test-beta -> deleting it must fail
  await saveCompaniesRegistry({ ...registry, activeCompanyId: "co-test-beta" });
  await assert.rejects(() => deleteIsolatedCompany("co-test-beta"));

  // Switch back to primary -> deleting co-test-beta succeeds and removes its snapshot
  await saveCompaniesRegistry({ ...registry, activeCompanyId: "primary" });
  const afterDelete = await deleteIsolatedCompany("co-test-beta");
  assert.equal(afterDelete.companies.length, 1);
  assert.equal(await readLocalSnapshot("co-test-beta"), null);
  const loadedReg = await readCompaniesRegistry();
  assert.equal(loadedReg.activeCompanyId, "primary");
});

test("buildVatReport computes output VAT, adjustments, net payable, and opening balance accurately", () => {
  const entries: JEntry[] = [
    {
      id: "E1", no: "SL-0001", date: "2026-01-15", desc: "بيع قبل الفترة", type: "sales", cur: "SAR", rate: 1,
      status: "posted", auto: true, user: "كاشير",
      lines: [{ acc: "1101", dr: 115, cr: 0 }, { acc: "4101", dr: 0, cr: 100 }, { acc: "2103", dr: 0, cr: 15 }],
    },
    {
      id: "E2", no: "SL-0002", date: "2026-02-05", desc: "بيع داخل الفترة", type: "sales", cur: "SAR", rate: 1,
      status: "posted", auto: true, user: "كاشير",
      lines: [{ acc: "1101", dr: 230, cr: 0 }, { acc: "4101", dr: 0, cr: 200 }, { acc: "2103", dr: 0, cr: 30 }],
    },
    {
      id: "E3", no: "SR-0001", date: "2026-02-10", desc: "مرتجع مبيعات مع ضريبة", type: "return", cur: "SAR", rate: 1,
      status: "posted", auto: true, user: "كاشير",
      lines: [{ acc: "4102", dr: 50, cr: 0 }, { acc: "2103", dr: 7.5, cr: 0 }, { acc: "1101", dr: 0, cr: 57.5 }],
    },
    {
      id: "E4", no: "JV-0001", date: "2026-02-20", desc: "مسودة لا تدخل التقرير", type: "manual", cur: "SAR", rate: 1,
      status: "draft", auto: false, user: "محاسب",
      lines: [{ acc: "1101", dr: 100, cr: 0 }, { acc: "2103", dr: 0, cr: 100 }],
    },
  ];

  const report = buildVatReport(entries, ACCOUNTS, { from: "2026-02-01", to: "2026-02-28" }, 15);
  assert.equal(report.openingVatBalance, 15);
  assert.equal(report.grossSales, 200);
  assert.equal(report.salesReturns, 50);
  assert.equal(report.netSales, 150);
  assert.equal(report.outputVat, 30);
  assert.equal(report.inputOrAdjustment, 7.5);
  assert.equal(report.netVatPayable, 22.5);
  assert.equal(report.closingVatBalance, 37.5);
  assert.equal(report.movements.length, 2);
});

test("backup envelope accepts schemaVersion 9 and validates branches uniqueness", async () => {
  const snap = makeBaseSnapshot("شركة الاختبار", "USD", []);
  const env = await buildBackupEnvelope(snap);
  const okRes = await validateBackupJson(JSON.stringify(env));
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.summary.branches, 1);
  }

  const badSnap = {
    ...snap,
    branches: [
      { id: "BR-1", code: "DUP", name: "فرع 1", city: "", phone: "", active: true },
      { id: "BR-2", code: "DUP", name: "فرع 2", city: "", phone: "", active: true },
    ],
  };
  const badEnv = await buildBackupEnvelope(badSnap);
  const badRes = await validateBackupJson(JSON.stringify(badEnv));
  assert.equal(badRes.ok, false);
});
