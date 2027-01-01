import test from "node:test";
import assert from "node:assert/strict";
import { buildEntry } from "../src/lib/accounting";
import type { JEntry } from "../src/lib/demo-data";
import {
  canCancelPendingOp,
  cancelPendingOp,
  executeTwoPhaseOp,
  loadCancelledOps,
  loadPendingOps,
  makeOpKey,
  reconcilePendingOp,
  type StorageLike,
} from "../src/lib/op-tx";
import { PRO_STORE_STORAGE_KEYS, createEmptySqliteDb, populateSqliteDatabase, runReadOnlyQuery } from "../src/lib/sqlite-db";
import { ACCOUNTS, ITEMS, PARTIES } from "../src/lib/demo-data";

function createMemoryStorage(opts?: {
  failSetWhen?: (key: string, val: string) => boolean;
  failRemoveWhen?: (key: string) => boolean;
}): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (opts?.failSetWhen?.(k, v)) throw new Error("QuotaExceededError");
      data.set(k, v);
    },
    removeItem: (k: string) => {
      if (opts?.failRemoveWhen?.(k)) throw new Error("RemoveFailedError");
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
  const originalWarn = console.warn;
  console.warn = () => {};
  let journalCalls = 0;

  try {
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
  } finally {
    console.warn = originalWarn;
  }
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

// Case 1: App crashes AFTER saving pending op and BEFORE posting journal entry
test("Case 1: crash after saving pending op and before journal posting recovers safely without losing or duplicating op", () => {
  const storage = createMemoryStorage();
  const ledger: JEntry[] = [];
  const savedRecords: string[] = [];
  const opKey = makeOpKey("stations", "pump_session", "PSN-CRASH-1");

  // Simulate app state right after Phase 1 succeeded and browser crashed before Phase 2 posted
  storage.setItem(
    "mizan-pending-ops:primary",
    JSON.stringify([
      {
        opKey,
        module: "stations",
        kind: "pump_session",
        label: "جلسة ضخ مياه - مزرعة النور",
        amount: 10000,
        createdAt: "2027-01-01T10:00:00Z",
        status: "pending",
        entryInput: { ...sampleEntryInput, opKey },
      },
    ]),
  );

  // Without retrySubmitEntry: MUST halt and NEVER save operational record without a journal entry
  const [pendingNoRetry] = loadPendingOps("primary", storage);
  const halted = reconcilePendingOp({
    scopeId: "primary",
    op: pendingNoRetry,
    entries: ledger,
    applyFinal: () => {
      savedRecords.push("SHOULD_NOT_SAVE");
      return true;
    },
    storage,
  });
  assert.equal(halted.ok, false);
  if (!halted.ok) assert.equal(halted.phase, "needs_manual_action");
  assert.equal(savedRecords.length, 0);
  assert.equal(ledger.length, 0);
  assert.equal(loadPendingOps("primary", storage).length, 1);

  // With retrySubmitEntry: safely posts journal with original opKey, finalizes op, clears pending
  const [pendingOp] = loadPendingOps("primary", storage);
  const recovered = reconcilePendingOp({
    scopeId: "primary",
    op: pendingOp,
    entries: ledger,
    retrySubmitEntry: (inp, mode) => {
      const built = buildEntry(ledger, inp, mode, "admin");
      if (built.ok) ledger.push(built.entry);
      return built;
    },
    applyFinal: () => {
      if (!savedRecords.includes("PSN-CRASH-1")) savedRecords.push("PSN-CRASH-1");
      return true;
    },
    storage,
  });

  assert.equal(recovered.ok, true);
  if (recovered.ok) assert.equal(recovered.reposted, true);
  assert.equal(ledger.length, 1);
  assert.equal(ledger[0].opKey, opKey);
  assert.deepEqual(savedRecords, ["PSN-CRASH-1"]);
  assert.equal(loadPendingOps("primary", storage).length, 0);
});

// Case 2: App crashes AFTER posting journal entry and BEFORE saving operational record
test("Case 2: crash after posting journal and before saving operational record completes without re-posting, and halts if entry missing", () => {
  const storage = createMemoryStorage();
  const ledger: JEntry[] = [];
  const savedRecords: string[] = [];
  const opKey = makeOpKey("restaurant", "table_settle", "T-CRASH-2");

  // Simulate Phase 2 completed in ledger, Phase 3 failed/crashed before table closed
  const failFinal = executeTwoPhaseOp({
    scopeId: "primary",
    opKey,
    module: "restaurant",
    kind: "table_settle",
    label: "تحصيل طاولة 9",
    payload: { tableId: "T-CRASH-2" },
    entryInput: sampleEntryInput,
    entries: ledger,
    submitEntry: (inp, mode) => {
      const built = buildEntry(ledger, inp, mode, "admin");
      if (built.ok) ledger.push(built.entry);
      return built;
    },
    persistFinal: () => false,
    storage,
  });
  assert.equal(failFinal.ok, false);
  assert.equal(failFinal.phase, "finalize_failed");
  assert.equal(ledger.length, 1);

  const [op] = loadPendingOps("primary", storage);
  assert.equal(op.status, "journal_posted");

  // Edge case: if ledger is missing the supposedly posted entry, reconciliation MUST halt
  const missingEntry = reconcilePendingOp({
    scopeId: "primary",
    op,
    entries: [],
    retrySubmitEntry: () => {
      throw new Error("Must NOT blindly re-post when status is journal_posted");
    },
    applyFinal: () => {
      savedRecords.push("MUST_NOT_SAVE");
      return true;
    },
    storage,
  });
  assert.equal(missingEntry.ok, false);
  if (!missingEntry.ok) assert.equal(missingEntry.phase, "missing_journal");
  assert.equal(savedRecords.length, 0);
  assert.equal(loadPendingOps("primary", storage).length, 1);

  // Normal recovery: entry exists -> completes operational record WITHOUT calling retrySubmitEntry
  const recovered = reconcilePendingOp({
    scopeId: "primary",
    op,
    entries: ledger,
    retrySubmitEntry: () => {
      throw new Error("Must NOT re-post when entry already exists");
    },
    applyFinal: () => {
      if (!savedRecords.includes("T-CRASH-2")) savedRecords.push("T-CRASH-2");
      return true;
    },
    storage,
  });
  assert.equal(recovered.ok, true);
  if (recovered.ok) assert.equal(recovered.reposted, false);
  assert.equal(ledger.length, 1);
  assert.deepEqual(savedRecords, ["T-CRASH-2"]);
  assert.equal(loadPendingOps("primary", storage).length, 0);
});

// Case 3: Storage failure when deleting the pending op after operational save succeeded
test("Case 3: storage failure while deleting pending op keeps op visible and retries cleanly without duplicating entry or record", () => {
  let blockRemove = true;
  const storage = createMemoryStorage({ failRemoveWhen: (key) => blockRemove && key.startsWith("mizan-pending-ops:") });
  const originalWarn = console.warn;
  console.warn = () => {};
  const ledger: JEntry[] = [];
  const savedRecords: string[] = [];
  const opKey = makeOpKey("construction", "trip", "TR-CLEANUP-3");

  try {
    const first = executeTwoPhaseOp({
      scopeId: "primary",
      opKey,
      module: "construction",
      kind: "trip",
      label: "نقلة إسمنت",
      entryInput: sampleEntryInput,
      entries: ledger,
      submitEntry: (inp, mode) => {
        const built = buildEntry(ledger, inp, mode, "admin");
        if (built.ok) ledger.push(built.entry);
        return built;
      },
      persistFinal: () => {
        if (!savedRecords.includes("TR-CLEANUP-3")) savedRecords.push("TR-CLEANUP-3");
        return true;
      },
      storage,
    });

    // Entry posted and record saved, BUT cleanup failure MUST be surfaced explicitly
    assert.equal(first.ok, true);
    assert.equal(first.phase, "committed_cleanup_failed");
    assert.equal(ledger.length, 1);
    assert.deepEqual(savedRecords, ["TR-CLEANUP-3"]);
    assert.equal(loadPendingOps("primary", storage).length, 1);

    // Reconcile while delete still fails -> returns cleanup_failed, still NO duplicates
    const [opStillThere] = loadPendingOps("primary", storage);
    const secondFail = reconcilePendingOp({
      scopeId: "primary",
      op: opStillThere,
      entries: ledger,
      retrySubmitEntry: () => {
        throw new Error("Must NOT re-post existing entry");
      },
      applyFinal: () => {
        if (!savedRecords.includes("TR-CLEANUP-3")) savedRecords.push("TR-CLEANUP-3");
        return true;
      },
      storage,
    });
    assert.equal(secondFail.ok, false);
    if (!secondFail.ok) assert.equal(secondFail.phase, "cleanup_failed");
    assert.equal(loadPendingOps("primary", storage).length, 1);
    assert.equal(ledger.length, 1);
    assert.deepEqual(savedRecords, ["TR-CLEANUP-3"]);

    // Storage recovers -> reconcile clears the pending op cleanly with zero duplicates
    blockRemove = false;
    const finalOk = reconcilePendingOp({
      scopeId: "primary",
      op: opStillThere,
      entries: ledger,
      applyFinal: () => {
        if (!savedRecords.includes("TR-CLEANUP-3")) savedRecords.push("TR-CLEANUP-3");
        return true;
      },
      storage,
    });
    assert.equal(finalOk.ok, true);
    assert.equal(loadPendingOps("primary", storage).length, 0);
    assert.equal(ledger.length, 1);
    assert.deepEqual(savedRecords, ["TR-CLEANUP-3"]);
  } finally {
    console.warn = originalWarn;
  }
});

test("canCancelPendingOp and cancelPendingOp protect journal_posted/matched ops and require audit reason for unposted ops", () => {
  const storage = createMemoryStorage();
  const opKeyPosted = makeOpKey("restaurant", "table_settle", "T-LOCKED");
  const built = buildEntry([], { ...sampleEntryInput, opKey: opKeyPosted }, "post", "admin");
  assert.equal(built.ok, true);
  if (!built.ok) return;

  const postedOp = {
    opKey: opKeyPosted,
    module: "restaurant" as const,
    kind: "table_settle",
    label: "طاولة مقفلة",
    createdAt: "2027-01-01T10:00:00Z",
    status: "journal_posted" as const,
    entryId: built.entry.id,
    entryNo: built.entry.no,
  };
  assert.equal(canCancelPendingOp(postedOp, [built.entry]).allowed, false);
  const blocked = cancelPendingOp({ scopeId: "primary", op: postedOp, entries: [built.entry], reason: "خطأ", storage });
  assert.equal(blocked.ok, false);

  const unpostedOp = {
    opKey: makeOpKey("stations", "pump_session", "PSN-UNPOSTED"),
    module: "stations" as const,
    kind: "pump_session",
    label: "جلسة غير مرحّلة",
    createdAt: "2027-01-01T10:00:00Z",
    status: "pending" as const,
  };
  storage.setItem("mizan-pending-ops:primary", JSON.stringify([unpostedOp]));

  // Blank reason rejected
  assert.equal(cancelPendingOp({ scopeId: "primary", op: unpostedOp, entries: [], reason: "   ", storage }).ok, false);
  assert.equal(loadPendingOps("primary", storage).length, 1);

  // Valid documented cancellation writes audit log and clears pending op
  const ok = cancelPendingOp({ scopeId: "primary", op: unpostedOp, entries: [], reason: "إدخال مكرر قبل الترحيل", storage });
  assert.equal(ok.ok, true);
  assert.equal(loadPendingOps("primary", storage).length, 0);
  const audits = loadCancelledOps("primary", storage);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].reason, "إدخال مكرر قبل الترحيل");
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
