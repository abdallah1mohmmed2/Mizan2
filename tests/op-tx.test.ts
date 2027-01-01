import test from "node:test";
import assert from "node:assert/strict";
import { buildEntry } from "../src/lib/accounting";
import type { JEntry } from "../src/lib/demo-data";
import {
  executeTwoPhaseOp,
  loadPendingOps,
  makeOpKey,
  reconcilePendingOp,
  type StorageLike,
} from "../src/lib/op-tx";
import { PRO_STORE_STORAGE_KEYS, createEmptySqliteDb, populateSqliteDatabase, runReadOnlyQuery } from "../src/lib/sqlite-db";
import { ACCOUNTS, ITEMS, PARTIES } from "../src/lib/demo-data";

function createMemoryStorage(opts?: { failSetWhen?: (key: string, val: string) => boolean }): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (opts?.failSetWhen?.(k, v)) throw new Error("QuotaExceededError");
      data.set(k, v);
    },
    removeItem: (k: string) => {
      data.delete(k);
    },
  };
}

const sampleEntryInput = {
  date: "2027-01-01",
  desc: "تحصيل طاولة 4",
  type: "sale" as const,
  cur: "YER" as const,
  rate: 1,
  auto: true,
  lines: [
    { acc: "1101", dr: 10000, cr: 0 },
    { acc: "4101", dr: 0, cr: 10000 },
  ],
};

test("buildEntry blocks duplicate journal entry with same opKey", () => {
  const first = buildEntry([], { ...sampleEntryInput, opKey: "op:restaurant:table_settle:T4" }, "post", "admin");
  assert.equal(first.ok, true);
  if (!first.ok) return;
  assert.equal(first.entry.opKey, "op:restaurant:table_settle:T4");

  const dup = buildEntry([first.entry], { ...sampleEntryInput, opKey: "op:restaurant:table_settle:T4" }, "post", "admin");
  assert.equal(dup.ok, false);
  if (!dup.ok) {
    assert.match(dup.errors[0], /التكرار/);
  }
});

test("executeTwoPhaseOp aborts BEFORE posting journal when Phase 1 pending storage fails", () => {
  const storage = createMemoryStorage({ failSetWhen: () => true });
  let journalCalls = 0;

  const res = executeTwoPhaseOp({
    scopeId: "primary",
    opKey: makeOpKey("restaurant", "table_settle", "T4"),
    module: "restaurant",
    kind: "table_settle",
    label: "تحصيل طاولة 4",
    entryInput: sampleEntryInput,
    submitEntry: () => {
      journalCalls += 1;
      return { ok: false, errors: ["should not run"] };
    },
    persistFinal: () => true,
    storage,
  });

  assert.equal(res.ok, false);
  assert.equal(res.phase, "pending_save_failed");
  assert.equal(journalCalls, 0);
});

test("executeTwoPhaseOp rolls back pending state and clears intent when journal posting fails", () => {
  const storage = createMemoryStorage();
  let rolledBack = false;

  const res = executeTwoPhaseOp({
    scopeId: "primary",
    opKey: makeOpKey("stations", "pump_session", "PSN-1"),
    module: "stations",
    kind: "pump_session",
    label: "جلسة ضخ مياه",
    entryInput: sampleEntryInput,
    persistPending: () => true,
    rollbackPending: () => {
      rolledBack = true;
    },
    submitEntry: () => ({ ok: false, errors: ["الفترة مغلقة"] }),
    persistFinal: () => true,
    storage,
  });

  assert.equal(res.ok, false);
  assert.equal(res.phase, "journal_failed");
  assert.equal(rolledBack, true);
  assert.equal(loadPendingOps("primary", storage).length, 0);
});

test("executeTwoPhaseOp retains journal_posted intent on Phase 3 failure and reconciles without double posting", () => {
  const storage = createMemoryStorage();
  const ledger: JEntry[] = [];
  const opKey = makeOpKey("restaurant", "table_settle", "T9");
  let closed = false;

  const failFinal = executeTwoPhaseOp({
    scopeId: "primary",
    opKey,
    module: "restaurant",
    kind: "table_settle",
    label: "تحصيل طاولة 9",
    payload: { tableId: "T9" },
    entryInput: sampleEntryInput,
    entries: ledger,
    submitEntry: (inp, mode) => {
      const built = buildEntry(ledger, inp, mode, "admin");
      if (built.ok) ledger.push(built.entry);
      return built;
    },
    persistFinal: () => false, // Simulate localStorage full on table close
    storage,
  });

  assert.equal(failFinal.ok, false);
  assert.equal(failFinal.phase, "finalize_failed");
  assert.equal(ledger.length, 1);

  const pending = loadPendingOps("primary", storage);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].status, "journal_posted");
  assert.equal(pending[0].opKey, opKey);
  assert.equal(pending[0].entryNo, ledger[0].no);

  // Re-running executeTwoPhaseOp with same opKey reuses existing entry without creating a second one
  const retry = executeTwoPhaseOp({
    scopeId: "primary",
    opKey,
    module: "restaurant",
    kind: "table_settle",
    label: "تحصيل طاولة 9",
    payload: { tableId: "T9" },
    entryInput: sampleEntryInput,
    entries: ledger,
    submitEntry: () => {
      throw new Error("submitEntry must NOT be called when opKey already exists in ledger");
    },
    persistFinal: () => {
      closed = true;
      return true;
    },
    storage,
  });

  assert.equal(retry.ok, true);
  if (retry.ok) assert.equal(retry.reusedExisting, true);
  assert.equal(closed, true);
  assert.equal(ledger.length, 1);
  assert.equal(loadPendingOps("primary", storage).length, 0);
});

test("reconcilePendingOp closes interrupted pending op and matches posted journal entry by opKey", () => {
  const storage = createMemoryStorage();
  const ledger: JEntry[] = [];
  const opKey = makeOpKey("construction", "trip", "TR-55");
  const built = buildEntry([], { ...sampleEntryInput, opKey }, "post", "admin");
  assert.equal(built.ok, true);
  if (!built.ok) return;
  ledger.push(built.entry);

  storage.setItem(
    "mizan-pending-ops:primary",
    JSON.stringify([
      {
        opKey,
        module: "construction",
        kind: "trip",
        label: "نقلة إسمنت",
        createdAt: "2027-01-01T10:00:00Z",
        status: "pending",
      },
    ]),
  );

  const [op] = loadPendingOps("primary", storage);
  let applied = false;
  const rec = reconcilePendingOp({
    scopeId: "primary",
    op,
    entries: ledger,
    applyFinal: (matched) => {
      assert.equal(matched?.id, built.entry.id);
      applied = true;
      return true;
    },
    storage,
  });

  assert.equal(rec.ok, true);
  assert.equal(applied, true);
  assert.equal(loadPendingOps("primary", storage).length, 0);
});

test("PRO_STORE_STORAGE_KEYS explicitly includes all 3 Pro prefixes and SQLite reads activity-scoped Pro keys", async () => {
  assert.equal(PRO_STORE_STORAGE_KEYS.health_medical, "mizan-medical-pro:");
  assert.equal(PRO_STORE_STORAGE_KEYS.stations_energy_water, "mizan-stations-pro:");
  assert.equal(PRO_STORE_STORAGE_KEYS.construction_workshops, "mizan-construction-pro:");

  const db = await createEmptySqliteDb();
  try {
    const scopeId = "primary__act__pharmacy";
    const storageData: Record<string, string> = {
      [`mizan-medical-pro:${scopeId}`]: JSON.stringify({
        controlledDrugs: [{ id: "CD-SCOPED-1", drugName: "مورفين", status: "dispensed" }],
      }),
    };

    populateSqliteDatabase(db, {
      companies: [
        {
          id: scopeId,
          name: "صيدلية الشفاء",
          baseCurrency: "YER",
          createdAt: "2027-01-01T00:00:00Z",
          snapshot: {
            schemaVersion: 9,
            accounts: ACCOUNTS,
            parties: PARTIES,
            items: ITEMS,
            entries: [],
            rates: { YER: 1, SAR: 530, USD: 2000 },
            displayCur: "YER",
            updatedAt: "2027-01-01T00:00:00Z",
          },
        },
      ],
      storage: { getItem: (k: string) => storageData[k] ?? null },
      now: "2027-01-01T00:00:00Z",
    });

    const proRows = runReadOnlyQuery(
      db,
      "SELECT record_key, collection_name FROM ops_records WHERE sector_id = 'health_medical' AND collection_name = 'pro:controlledDrugs'",
    );
    assert.deepEqual(proRows.rows, [["CD-SCOPED-1", "pro:controlledDrugs"]]);
  } finally {
    db.close();
  }
});
