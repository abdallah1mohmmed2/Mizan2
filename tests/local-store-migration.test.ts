import test from "node:test";
import assert from "node:assert/strict";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import {
  readLocalSnapshot, writeLocalSnapshot, writeCurrencyMigrationAtomically,
  readCurrencyMigrationAudit, readCurrencyMigrationBackups, type LocalSnapshot,
} from "../src/lib/local-store";

const globalWithIdb = globalThis as typeof globalThis & { indexedDB: IDBFactory; IDBKeyRange: typeof IDBKeyRange };
globalWithIdb.indexedDB = new IDBFactory();
globalWithIdb.IDBKeyRange = IDBKeyRange;

const snapshot = (updated: string): Omit<LocalSnapshot, "updatedAt"> => ({
  schemaVersion: 6, entries: [], rates: { YER: 1, SAR: 425, USD: 1600 }, displayCur: "YER",
});

const audit = {
  id: "atomic-test-1", at: "2026-12-22T10:00:00.000Z", from: "YER" as const, to: "SAR" as const,
  approvedBy: "مدير", approvedRate: 425, factor: 1 / 425,
  ratesBefore: { YER: 1, SAR: 425, USD: 1600 },
  ratesAfter: { YER: 1 / 425, SAR: 1, USD: 1600 / 425 },
  entriesCount: 0, itemsCount: 0, partiesCount: 0,
};

test("الترحيل الذري يحفظ النسخة السابقة والسجل والنسخة الجديدة معاً", async () => {
  const revision = await writeLocalSnapshot(snapshot("before"), null);
  const migratedRevision = await writeCurrencyMigrationAtomically({
    expectedSnapshotUpdatedAt: revision, audit,
    snapshot: { ...snapshot("after"), rates: audit.ratesAfter, company: {
      name: "شركة", activity: "تجارة", phone: "", address: "", baseCurrency: "SAR",
      fiscalYearStart: "2026-01-01", branch: "", user: "مدير", role: "مدير",
    } },
  });
  assert.ok(migratedRevision);
  assert.equal((await readLocalSnapshot())?.rates.SAR, 1);
  assert.deepEqual(await readCurrencyMigrationAudit(), [audit]);
  const backups = await readCurrencyMigrationBackups();
  assert.equal(backups.length, 1);
  assert.equal(backups[0].rates.SAR, 425);
});

test("فشل مقارنة الإصدار لا يغير النسخة ولا ينشئ سجل ترحيل", async () => {
  const before = await readLocalSnapshot();
  await assert.rejects(() => writeCurrencyMigrationAtomically({
    expectedSnapshotUpdatedAt: "stale-revision",
    audit: { ...audit, id: "atomic-test-fail" },
    snapshot: snapshot("must-not-save"),
  }));
  assert.deepEqual(await readLocalSnapshot(), before);
  assert.equal((await readCurrencyMigrationAudit()).some((row) => row.id === "atomic-test-fail"), false);
});

test("كتابتان متنافستان على الإصدار نفسه لا تسمحان للكتابة القديمة باستبدال الأحدث", async () => {
  const revision = (await readLocalSnapshot())!.updatedAt;
  const results = await Promise.allSettled([
    writeLocalSnapshot(snapshot("winner-a"), revision),
    writeLocalSnapshot(snapshot("winner-b"), revision),
  ]);
  assert.equal(results.filter((row) => row.status === "fulfilled").length, 1);
  assert.equal(results.filter((row) => row.status === "rejected").length, 1);
});

import { configureManagerPassword, verifyManagerPassword } from "../src/lib/manager-auth";

test("كلمة مرور المدير تتحقق من الصحيحة وترفض الخاطئة ولا تسمح بإعادة الإعداد", async () => {
  await configureManagerPassword("Mizan-Manager-2026!", "Mizan-Manager-2026!");
  assert.equal(await verifyManagerPassword("Mizan-Manager-2026!"), true);
  assert.equal(await verifyManagerPassword("wrong-password"), false);
  await assert.rejects(() => configureManagerPassword("Another-Password-2026!", "Another-Password-2026!"));
});
