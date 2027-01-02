import assert from "node:assert/strict";
import test from "node:test";
import { buildEntry } from "@/lib/accounting";
import {
  ACCOUNTS,
  DEFAULT_WAREHOUSES,
  ITEMS,
  PARTIES,
  type JEntry,
} from "@/lib/demo-data";
import { buildWarehouseBalanceMap } from "@/lib/inventory";
import { round2 } from "@/lib/format";
import { parseScaleBarcode } from "@/lib/retail-food-ops";
import {
  allocateFefoBatches,
  applyLoyaltyAfterSale,
  buildCustomerSummaryReport,
  buildItemMovementReport,
  buildItemProfitabilityReport,
  buildPurchaseReturnEntry,
  buildSalesReturnEntry,
  buildSpoilageWriteOffEntry,
  buildStocktakeVarianceEntries,
  buildSupplierPurchasePlan,
  buildSupplierSummaryReport,
  classifyBatchAlerts,
  computeLoyaltyRedemption,
  createEmptyRetailCycleState,
  deductBatchesFefo,
  deductSpecificBatch,
  evaluateCartPromotions,
  exportCorruptRetailPayloads,
  loadRetailCycleStateSafe,
  mergeRetailCycleStates,
  restoreBatchQty,
  restoreRetailCycleFromBackup,
  retailCycleBackupKey,
  retailCycleStorageKey,
  saveRetailCycleStateChecked,
  type RetailCycleState,
  type RetailStorageLike,
} from "@/lib/retail-supply-engine";
import {
  detectSyncConflict,
  extractRetailCycleCounts,
  mergeSnapshotsForRetailSync,
  reassembleChunks,
  serializeSnapshotCanonical,
  sha256Hex,
  splitSnapshotIntoChunks,
  summarizeSnapshot,
} from "@/lib/cloud-sync-utils";
import { buildBackupEnvelope, validateBackupJson } from "@/lib/backup";
import type { LocalSnapshot } from "@/lib/local-store";

function createMemoryStorage(seed: Record<string, string> = {}): RetailStorageLike & { dump(): Record<string, string>; alwaysFailSet: boolean } {
  const map = new Map<string, string>(Object.entries(seed));
  const store = {
    alwaysFailSet: false,
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string) {
      if (store.alwaysFailSet) {
        throw new Error("QuotaExceededError: Storage full");
      }
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    dump() {
      return Object.fromEntries(map.entries());
    },
  };
  return store;
}

function glBalance(entries: JEntry[], acc: string): number {
  let dr = 0;
  let cr = 0;
  for (const e of entries) {
    if (e.status !== "posted" || e.reversedBy || e.reverses) continue;
    const rate = e.rate > 0 ? e.rate : 1;
    for (const l of e.lines) {
      if (l.acc !== acc) continue;
      dr += l.dr * rate;
      cr += l.cr * rate;
    }
  }
  return round2(dr - cr);
}

function assertTrialBalanceZero(entries: JEntry[]) {
  let totalDr = 0;
  let totalCr = 0;
  for (const e of entries) {
    if (e.status !== "posted") continue;
    const rate = e.rate > 0 ? e.rate : 1;
    for (const l of e.lines) {
      totalDr += l.dr * rate;
      totalCr += l.cr * rate;
    }
  }
  assert.ok(Math.abs(totalDr - totalCr) < 0.01, `Trial balance mismatch: dr=${totalDr} cr=${totalCr}`);
}

const makeBaseSnapshot = (entries: JEntry[], retailCycle?: RetailCycleState): Omit<LocalSnapshot, "updatedAt"> => ({
  schemaVersion: 9,
  company: {
    name: "بقالة ميزان النموذجية",
    branch: "الرئيسي",
    phone: "770000000",
    email: "shop@example.com",
    taxNo: "",
    address: "صنعاء",
    baseCurrency: "YER",
    fiscalYearStart: "2026-01-01",
  },
  branches: [{ id: "BR-01", code: "MAIN", name: "الرئيسي", city: "صنعاء", phone: "770000000", active: true }],
  accounts: ACCOUNTS,
  parties: PARTIES,
  items: ITEMS,
  warehouses: DEFAULT_WAREHOUSES,
  costCenters: [],
  fixedAssets: [],
  employees: [],
  payrollRuns: [],
  posShifts: [],
  boms: [],
  productionOrders: [],
  localUsers: [],
  ...(retailCycle ? { retailCycle } : {}),
  entries,
  rates: { YER: 1, SAR: 140, USD: 530 },
  displayCur: "YER",
});

// =============================================================================
// POINT 8 — Corruption quarantine, backup recovery, storage error, concurrency & sync
// =============================================================================

test("Point 8a: corrupt JSON is quarantined, never silently overwritten, and recovers from backup", () => {
  const scope = "comp-retail-1";
  const storage = createMemoryStorage();

  // Save valid rev 1 then rev 2 so rev 1 moves into rolling backup.
  const rev1State: RetailCycleState = {
    ...createEmptyRetailCycleState(),
    promos: [{ id: "PRM-1", name: "عرض قديم", active: true, promoType: "percent", scope: "all", percent: 5 }],
  };
  const s1 = saveRetailCycleStateChecked(scope, rev1State, { storage, deviceId: "DEV-A", nowIso: "2026-06-01T10:00:00Z" });
  assert.equal(s1.ok, true);
  assert.equal(s1.revision, 1);

  const rev2State: RetailCycleState = {
    ...s1.state!,
    promos: [
      ...s1.state!.promos,
      { id: "PRM-2", name: "عرض أحدث", active: true, promoType: "percent", scope: "all", percent: 10 },
    ],
  };
  const s2 = saveRetailCycleStateChecked(scope, rev2State, {
    storage,
    expectedRevision: 1,
    deviceId: "DEV-A",
    nowIso: "2026-06-01T11:00:00Z",
  });
  assert.equal(s2.ok, true);
  assert.equal(s2.revision, 2);
  assert.ok(storage.getItem(retailCycleBackupKey(scope)), "rolling backup must be saved before overwrite");

  // Case 1: Primary corrupted WITH valid backup available -> quarantine + recover backup safely.
  const brokenPayload = "{broken-json-payload:::123";
  storage.setItem(retailCycleStorageKey(scope), brokenPayload);
  const loadedWithBackup = loadRetailCycleStateSafe(scope, storage);
  assert.equal(loadedWithBackup.status, "recovered_backup");
  assert.equal(loadedWithBackup.backupAvailable, true);
  assert.equal(loadedWithBackup.state.promos.length, 1);
  assert.equal(loadedWithBackup.state.promos[0].id, "PRM-1");
  assert.ok(loadedWithBackup.rawCorruptKey, "raw corrupt string must be quarantined under its own key");
  assert.equal(storage.getItem(loadedWithBackup.rawCorruptKey!), brokenPayload);
  // Primary corrupt key MUST NOT be deleted or silently overwritten.
  assert.equal(storage.getItem(retailCycleStorageKey(scope)), brokenPayload);

  // Attempting a normal save while primary is corrupt MUST be blocked!
  const blockedSave = saveRetailCycleStateChecked(scope, createEmptyRetailCycleState(), { storage });
  assert.equal(blockedSave.ok, false);
  assert.equal(blockedSave.reason, "corrupt_blocked");
  assert.equal(storage.getItem(retailCycleStorageKey(scope)), brokenPayload);

  // Exporting corrupt payloads returns both primary corrupt key and quarantined copy.
  const exports = exportCorruptRetailPayloads(scope, storage);
  assert.ok(exports.length >= 2);
  assert.ok(exports.some((e) => e.raw === brokenPayload));

  // Explicit restore from backup succeeds and keeps quarantine intact.
  const restored = restoreRetailCycleFromBackup(scope, storage);
  assert.equal(restored.ok, true);
  const afterRestore = loadRetailCycleStateSafe(scope, storage);
  assert.equal(afterRestore.status, "ok");
  assert.equal(afterRestore.state.promos[0].id, "PRM-1");
  assert.equal(storage.getItem(loadedWithBackup.rawCorruptKey!), brokenPayload);

  // Case 2: Primary corrupted WITHOUT backup -> corrupt_blocked (never pretends empty!).
  const scopeNoBackup = "comp-no-backup";
  storage.setItem(retailCycleStorageKey(scopeNoBackup), "{\"batches\": \"NOT_AN_ARRAY\"}");
  const blocked = loadRetailCycleStateSafe(scopeNoBackup, storage);
  assert.equal(blocked.status, "corrupt_blocked");
  assert.equal(blocked.backupAvailable, false);
  assert.ok(blocked.rawCorruptKey);
  const refusedWrite = saveRetailCycleStateChecked(scopeNoBackup, createEmptyRetailCycleState(), { storage });
  assert.equal(refusedWrite.ok, false);
  assert.equal(refusedWrite.reason, "corrupt_blocked");
});

test("Point 8b: storage quota error returns honest failure without throwing or corrupting primary", () => {
  const scope = "comp-quota";
  const storage = createMemoryStorage();
  const s1 = saveRetailCycleStateChecked(
    scope,
    { ...createEmptyRetailCycleState(), promos: [{ id: "P1", name: "ثابت", active: true, promoType: "percent", scope: "all", percent: 5 }] },
    { storage },
  );
  assert.equal(s1.ok, true);

  storage.alwaysFailSet = true;
  const s2 = saveRetailCycleStateChecked(
    scope,
    { ...s1.state!, promos: [] },
    { storage, expectedRevision: s1.revision },
  );
  storage.alwaysFailSet = false;
  assert.equal(s2.ok, false);
  assert.equal(s2.reason, "storage_error");
  // Old primary promo must remain untouched after quota error.
  const check = loadRetailCycleStateSafe(scope, storage);
  assert.equal(check.status, "ok");
  assert.equal(check.state.promos.length, 1);
  assert.equal(check.state.promos[0].id, "P1");
});

test("Point 8c: optimistic concurrency blocks stale write from overwriting a newer revision", () => {
  const scope = "comp-concurrency";
  const storage = createMemoryStorage();
  const init = saveRetailCycleStateChecked(scope, createEmptyRetailCycleState(), {
    storage,
    deviceId: "DEV-1",
    nowIso: "2026-06-02T09:00:00Z",
  });
  assert.equal(init.revision, 1);

  // Device 2 reads rev 1 and saves rev 2.
  const dev2Save = saveRetailCycleStateChecked(
    scope,
    {
      ...init.state!,
      promos: [{ id: "PRM-DEV2", name: "عرض جهاز 2", active: true, promoType: "percent", scope: "all", percent: 15, updatedAt: "2026-06-02T09:05:00Z" }],
    },
    { storage, expectedRevision: 1, deviceId: "DEV-2", nowIso: "2026-06-02T09:05:00Z" },
  );
  assert.equal(dev2Save.ok, true);
  assert.equal(dev2Save.revision, 2);

  // Device 1 still holds rev 1 and tries to save -> MUST be rejected as conflict!
  const staleSave = saveRetailCycleStateChecked(
    scope,
    {
      ...init.state!,
      promos: [{ id: "PRM-DEV1", name: "عرض جهاز 1", active: true, promoType: "percent", scope: "all", percent: 5, updatedAt: "2026-06-02T09:06:00Z" }],
    },
    { storage, expectedRevision: 1, deviceId: "DEV-1", nowIso: "2026-06-02T09:06:00Z" },
  );
  assert.equal(staleSave.ok, false);
  assert.equal(staleSave.reason, "conflict");
  assert.equal(staleSave.currentRevision, 2);
  assert.equal(staleSave.latestState?.promos[0].id, "PRM-DEV2");
});

test("Point 8d: 3-way & 2-way merge preserves both devices' promos, purchases, loyalty & exact stock deductions", () => {
  const base: RetailCycleState = {
    batches: [
      {
        id: "BAT-1", itemCode: "IT01", warehouseId: "W1", batchNo: "B-100",
        expiryDate: "2027-01-01", receivedDate: "2026-05-01", qtyReceived: 20, qtyRemaining: 20, unitCost: 100,
      },
    ],
    promos: [],
    loyaltyConfig: { enabled: true, spendPerPoint: 100, pointValue: 1, minRedeemPoints: 10 },
    loyaltyAccounts: {
      C01: {
        partyId: "C01", partyName: "أحمد", pointsEarned: 50, pointsRedeemed: 0, pointsBalance: 50,
        history: [{ id: "LYL-BASE", date: "2026-05-01", type: "earn", points: 50, amountValue: 5000 }],
      },
    },
    purchases: [{ id: "PR-0", date: "2026-05-01", supplierId: "S01", supplierName: "مورد 1", warehouseId: "W1", total: 2000, paidAmount: 0, dueAmount: 2000, lineCount: 1, opKey: "OP-0" }],
    revision: 1,
    updatedAt: "2026-06-01T08:00:00Z",
    updatedByDevice: "DEV-BASE",
  };

  // Device A sells 3 units (-3), earns 12 points, adds Promo A & Purchase A.
  const devA: RetailCycleState = {
    ...base,
    batches: [{ ...base.batches[0], qtyRemaining: 17, updatedAt: "2026-06-01T09:00:00Z" }],
    promos: [{ id: "PRM-A", name: "عرض أ", active: true, promoType: "percent", scope: "all", percent: 5, updatedAt: "2026-06-01T09:00:00Z" }],
    loyaltyAccounts: {
      C01: {
        partyId: "C01", partyName: "أحمد", pointsEarned: 62, pointsRedeemed: 0, pointsBalance: 62,
        history: [
          { id: "LYL-A", date: "2026-06-01", type: "earn", points: 12, amountValue: 1200 },
          ...base.loyaltyAccounts.C01.history,
        ],
      },
    },
    purchases: [
      { id: "PR-A", date: "2026-06-01", supplierId: "S01", supplierName: "مورد 1", warehouseId: "W1", total: 500, paidAmount: 500, dueAmount: 0, lineCount: 1, opKey: "OP-A" },
      ...base.purchases,
    ],
    revision: 2,
    updatedAt: "2026-06-01T09:00:00Z",
    updatedByDevice: "DEV-A",
  };

  // Device B sells 4 units (-4), redeems 20 points, adds Promo B & Purchase B.
  const devB: RetailCycleState = {
    ...base,
    batches: [{ ...base.batches[0], qtyRemaining: 16, updatedAt: "2026-06-01T09:05:00Z" }],
    promos: [{ id: "PRM-B", name: "عرض ب", active: true, promoType: "buy_x_get_y", scope: "all", buyX: 2, getY: 1, updatedAt: "2026-06-01T09:05:00Z" }],
    loyaltyAccounts: {
      C01: {
        partyId: "C01", partyName: "أحمد", pointsEarned: 50, pointsRedeemed: 20, pointsBalance: 30,
        history: [
          { id: "LYL-B", date: "2026-06-01", type: "redeem", points: 20, amountValue: 20 },
          ...base.loyaltyAccounts.C01.history,
        ],
      },
    },
    purchases: [
      { id: "PR-B", date: "2026-06-01", supplierId: "S01", supplierName: "مورد 1", warehouseId: "W1", total: 800, paidAmount: 0, dueAmount: 800, lineCount: 1, opKey: "OP-B" },
      ...base.purchases,
    ],
    revision: 2,
    updatedAt: "2026-06-01T09:05:00Z",
    updatedByDevice: "DEV-B",
  };

  // 3-way merge produces exact math: 20 - 3 - 4 = 13 remaining, 50 + 12 - 20 = 42 loyalty points.
  const merged3 = mergeRetailCycleStates(devA, devB, base, { nowIso: "2026-06-01T09:10:00Z", deviceId: "DEV-A" });
  assert.equal(merged3.batches[0].qtyRemaining, 13);
  assert.equal(merged3.promos.length, 2);
  assert.equal(merged3.purchases.length, 3);
  assert.equal(merged3.loyaltyAccounts.C01.pointsEarned, 62);
  assert.equal(merged3.loyaltyAccounts.C01.pointsRedeemed, 20);
  assert.equal(merged3.loyaltyAccounts.C01.pointsBalance, 42);
  assert.equal(merged3.loyaltyAccounts.C01.history.length, 3);

  // 2-way merge (no common base) never resurrects sold stock (takes conservative min: 16).
  const merged2 = mergeRetailCycleStates(devA, devB, null);
  assert.equal(merged2.batches[0].qtyRemaining, 16);
  assert.equal(merged2.promos.length, 2);
  assert.equal(merged2.loyaltyAccounts.C01.pointsBalance, 42);
});

test("Point 8e: cloud sync chunking, SHA-256 hash conflict detection & backup validation round-trip retailCycle", async () => {
  const retailV1: RetailCycleState = {
    batches: [{ id: "BAT-S1", itemCode: "IT01", warehouseId: "W1", batchNo: "B-01", expiryDate: "2026-12-01", receivedDate: "2026-06-01", qtyReceived: 10, qtyRemaining: 10, unitCost: 50 }],
    promos: [{ id: "PRM-S1", name: "خصم صيفي", active: true, promoType: "percent", scope: "all", percent: 10 }],
    loyaltyConfig: { enabled: true, spendPerPoint: 100, pointValue: 1, minRedeemPoints: 10 },
    loyaltyAccounts: { C01: { partyId: "C01", partyName: "أحمد", pointsEarned: 25, pointsRedeemed: 0, pointsBalance: 25, history: [] } },
    purchases: [],
    revision: 1,
    updatedAt: "2026-06-01T10:00:00Z",
  };
  const snap1 = makeBaseSnapshot([], retailV1);
  const raw1 = serializeSnapshotCanonical(snap1);
  const hash1 = await sha256Hex(raw1);
  const chunks = splitSnapshotIntoChunks(raw1);
  const reassembled = reassembleChunks(chunks.map((data, index) => ({ index, data })));
  assert.equal(await sha256Hex(reassembled), hash1);

  const parsed1 = JSON.parse(reassembled) as Omit<LocalSnapshot, "updatedAt">;
  assert.deepEqual(extractRetailCycleCounts(parsed1), {
    batches: 1, promos: 1, loyaltyAccounts: 1, purchases: 0, revision: 1,
  });

  // Firestore summary MUST keep exact 7 keys enforced by firestore.rules.
  const summary = summarizeSnapshot(snap1, { email: "admin@example.com", name: "Admin" });
  assert.deepEqual(
    Object.keys(summary).sort(),
    ["accountsCount", "branchesCount", "entriesCount", "itemsCount", "partiesCount", "updatedByEmail", "updatedByName"],
  );

  // Modifying ONLY retailCycle (loyalty/promo) changes SHA-256 hash and triggers conflict detection!
  const retailLocal: RetailCycleState = {
    ...retailV1,
    promos: [...retailV1.promos, { id: "PRM-LOCAL", name: "محلي", active: true, promoType: "percent", scope: "all", percent: 5 }],
    revision: 2,
  };
  const retailCloud: RetailCycleState = {
    ...retailV1,
    promos: [...retailV1.promos, { id: "PRM-CLOUD", name: "سحابي", active: true, promoType: "percent", scope: "all", percent: 8 }],
    revision: 2,
  };
  const snapLocal = makeBaseSnapshot([], retailLocal);
  const snapCloud = makeBaseSnapshot([], retailCloud);
  const hashLocal = await sha256Hex(serializeSnapshotCanonical(snapLocal));
  const hashCloud = await sha256Hex(serializeSnapshotCanonical(snapCloud));
  assert.notEqual(hashLocal, hashCloud);

  const diff = detectSyncConflict({
    localHash: hashLocal,
    lastSyncedHash: hash1,
    lastSyncedVersion: 1,
    cloudHash: hashCloud,
    cloudVersion: 2,
    localSnapshot: snapLocal,
    cloudSummary: summary,
  });
  assert.equal(diff.status, "conflict");

  // Smart merge snapshot keeps BOTH promos.
  const mergedSnap = mergeSnapshotsForRetailSync(snapLocal, snapCloud, snap1, (l, r, b) => mergeRetailCycleStates(l, r, b));
  assert.equal(mergedSnap.retailCycle?.promos.length, 3);

  // Backup envelope validates cleanly with retailCycle and rejects corrupted retailCycle shape.
  const env = await buildBackupEnvelope(mergedSnap, "2026-06-01T12:00:00Z");
  const validRes = await validateBackupJson(JSON.stringify(env));
  assert.equal(validRes.ok, true);

  const badEnv = await buildBackupEnvelope({ ...mergedSnap, retailCycle: { batches: "bad" as unknown as [] } as unknown as RetailCycleState });
  const badRes = await validateBackupJson(JSON.stringify(badEnv));
  assert.equal(badRes.ok, false);
});

// =============================================================================
// POINT 9 — Full end-to-end real-world grocery day covering Points 1–9 together
// =============================================================================

test("Point 9: full end-to-end grocery workflow reconciles GL, subledgers, warehouse stock, FEFO batches, promos, loyalty & persistence", () => {
  const scope = "comp-e2e-grocery";
  const storage = createMemoryStorage();
  const wh = DEFAULT_WAREHOUSES[0];
  const supplier = PARTIES.find((p) => p.kind === "supplier")!;
  const customer = PARTIES.find((p) => p.kind === "customer")!;
  const item = { ...ITEMS[0], stock: 0, cost: 100, price: 150, unit: "حبة" };
  const testItems = [item];

  // Seed a legacy posted entry WITHOUT opKey/batches to verify legacy balances stay untouched!
  let entries: JEntry[] = [];
  const legacyRes = buildEntry(
    entries,
    {
      date: "2026-05-01",
      type: "receipt",
      cur: "YER",
      rate: 1,
      auto: true,
      desc: "رصيد نقدي افتتاحي قديم",
      lines: [
        { acc: "1101", dr: 50000, cr: 0, memo: "نقدية افتتاحية" },
        { acc: "3101", dr: 0, cr: 50000, memo: "رأس المال" },
      ],
    },
    "post",
    "tester",
  );
  assert.equal(legacyRes.ok, true);
  entries = [legacyRes.entry!];
  const legacySnapshotBefore = JSON.stringify(entries[0]);

  let cycle = createEmptyRetailCycleState();

  // 1. Purchase 2 cartons (factor 12 => 24 pcs) at 1200/carton (100/pc), partial paid 1000, AP due 1400.
  const pur1 = buildSupplierPurchasePlan({
    date: "2026-06-01", supplierId: supplier.id, supplierName: supplier.name, warehouseId: wh.id,
    baseCurrency: "YER", paidAmount: 1000, opKey: "E2E-PUR-1",
    lines: [{ itemCode: item.code, itemName: item.name, unit: "كرتون", unitFactor: 12, quantity: 2, unitCost: 1200, batchNo: "B-SOON", expiryDate: "2026-06-15" }],
  });
  assert.equal(pur1.ok, true);
  assert.equal(pur1.dueAmount, 1400);
  const ePur1 = buildEntry(entries, pur1.entryInput!, "post", "tester");
  assert.equal(ePur1.ok, true);
  entries = [...entries, ePur1.entry!];
  cycle = { ...cycle, batches: [...pur1.batchesToAdd, ...cycle.batches], purchases: [{ ...pur1.logRecord!, entryNo: ePur1.entry!.no }, ...cycle.purchases] };

  // Also add an already-expired batch (5 pcs) + a later valid batch (10 pcs).
  cycle.batches.push(
    { id: "BAT-EXP", itemCode: item.code, warehouseId: wh.id, batchNo: "B-OLD", expiryDate: "2026-05-10", receivedDate: "2026-04-01", qtyReceived: 5, qtyRemaining: 5, unitCost: 100 },
    { id: "BAT-LATER", itemCode: item.code, warehouseId: wh.id, batchNo: "B-LATER", expiryDate: "2026-12-30", receivedDate: "2026-06-02", qtyReceived: 10, qtyRemaining: 10, unitCost: 100 },
  );

  // 2. Expiry alert classification & FEFO allocation (must skip expired lot B-OLD!).
  const alerts = classifyBatchAlerts(cycle.batches, "2026-06-10");
  assert.equal(alerts.expired.length, 1);
  assert.equal(alerts.critical.length, 1);
  const fefo = allocateFefoBatches(cycle.batches, item.code, wh.id, 12, "2026-06-10");
  assert.equal(fefo.ok, true);
  assert.equal(fefo.blockedByExpiry, false);
  assert.equal(fefo.allocations[0].batchNo, "B-SOON");
  assert.equal(fefo.allocations[0].qty, 12);

  // 3. Active promo (10% off) + sale of 12 pcs @ 150 = 1800, promo disc 180 => net 1620, cost 1200.
  cycle.promos = [{ id: "PRM-E2E", name: "خصم 10%", active: true, promoType: "percent", scope: "all", percent: 10 }];
  const promoRes = evaluateCartPromotions([{ itemCode: item.code, quantity: 12, unitPrice: 150 }], cycle.promos, "2026-06-10");
  assert.equal(promoRes.totalDiscount, 180);

  const saleRes = buildEntry(
    entries,
    {
      date: "2026-06-10", type: "sales", cur: "YER", rate: 1, auto: true, opKey: "E2E-SALE-1",
      desc: "بيع كاشير مع عرض وولاء",
      lines: [
        { acc: "1121", dr: 1620, cr: 0, party: customer.id, memo: "ذمة عميل" },
        { acc: "4101", dr: 0, cr: 1620, memo: "مبيعات" },
        { acc: "5101", dr: 1200, cr: 0, memo: "تكلفة مباعة" },
        { acc: "1131", dr: 0, cr: 1200, memo: "تخفيض مخزون" },
      ],
      document: {
        kind: "sale", partyId: customer.id, partyName: customer.name, paidAmount: 0, dueAmount: 1620,
        warehouseId: wh.id, subtotal: 1800, discountTotal: 180,
        lines: [{ itemCode: item.code, itemName: item.name, unit: item.unit, quantity: 12, unitPrice: 150, lineTotal: 1620, costTotal: 1200 }],
      },
    },
    "post",
    "tester",
  );
  assert.equal(saleRes.ok, true);
  entries = [...entries, saleRes.entry!];
  cycle.batches = deductBatchesFefo(cycle.batches, fefo.allocations);
  const lyl1 = applyLoyaltyAfterSale(cycle.loyaltyAccounts, {
    partyId: customer.id, partyName: customer.name, date: "2026-06-10", netSaleAmount: 1620,
    redeemedPoints: 0, redeemedDiscount: 0, entryNo: saleRes.entry!.no, config: cycle.loyaltyConfig,
  });
  assert.equal(lyl1.earnedPoints, 16);
  cycle.loyaltyAccounts = lyl1.nextAccounts;

  // Redeem 10 points on next small check.
  const redCheck = computeLoyaltyRedemption(cycle.loyaltyAccounts[customer.id], 10, 500, cycle.loyaltyConfig);
  assert.equal(redCheck.pointsToRedeem, 10);
  assert.equal(redCheck.discountAmount, 10);

  // 4. Stocktake shortage (1 pc) + spoilage from expired batch (2 pcs) + sales return (2 pcs) + purchase return (4 pcs).
  const stk = buildStocktakeVarianceEntries({
    date: "2026-06-11", warehouseId: wh.id, baseCurrency: "YER", opKeyPrefix: "E2E-STK",
    lines: [{ itemCode: item.code, itemName: item.name, unit: item.unit, systemQty: 12, countedQty: 11, unitCost: 100 }],
  });
  const eStk = buildEntry(entries, stk.shortageEntry!, "post", "tester");
  assert.equal(eStk.ok, true);
  entries = [...entries, eStk.entry!];

  const eSpl = buildEntry(entries, buildSpoilageWriteOffEntry({
    date: "2026-06-11", warehouseId: wh.id, itemCode: item.code, itemName: item.name, unit: item.unit,
    quantity: 2, unitCost: 100, reason: "منتهي الصلاحية", batchNo: "B-OLD", baseCurrency: "YER", opKey: "E2E-SPL",
  })!, "post", "tester");
  assert.equal(eSpl.ok, true);
  entries = [...entries, eSpl.entry!];
  cycle.batches = deductSpecificBatch(cycle.batches, "BAT-EXP", 2);

  const eSrt = buildEntry(entries, buildSalesReturnEntry({
    date: "2026-06-12", warehouseId: wh.id, partyId: customer.id, partyName: customer.name,
    itemCode: item.code, itemName: item.name, unit: item.unit, quantity: 2, unitPrice: 135, unitCost: 100,
    refundMode: "credit", baseCurrency: "YER", opKey: "E2E-SRT",
  })!, "post", "tester");
  assert.equal(eSrt.ok, true);
  entries = [...entries, eSrt.entry!];
  cycle.batches = restoreBatchQty(cycle.batches, { itemCode: item.code, warehouseId: wh.id, qty: 2, unitCost: 100, date: "2026-06-12" });

  const ePrt = buildEntry(entries, buildPurchaseReturnEntry({
    date: "2026-06-12", warehouseId: wh.id, supplierId: supplier.id, supplierName: supplier.name,
    itemCode: item.code, itemName: item.name, unit: item.unit, quantity: 4, unitCost: 100,
    refundMode: "credit", baseCurrency: "YER", opKey: "E2E-PRT",
  })!, "post", "tester");
  assert.equal(ePrt.ok, true);
  entries = [...entries, ePrt.entry!];

  // 5. Scale barcodes (20/22/27/28 weight, 21/29 price) with valid EAN-13 check digits.
  assert.equal(parseScaleBarcode("2001234015004")?.mode, "weight");
  assert.equal(parseScaleBarcode("2201234007508")?.value, 0.75);
  assert.equal(parseScaleBarcode("2701234020007")?.value, 2);
  assert.equal(parseScaleBarcode("2801234012504")?.value, 1.25);
  assert.equal(parseScaleBarcode("2101234050002")?.mode, "price");
  assert.equal(parseScaleBarcode("2901234012006")?.value, 1200);
  assert.equal(parseScaleBarcode("2001234015000"), null);

  // 6. Save cycle state safely & verify round-trip persistence.
  const saved = saveRetailCycleStateChecked(scope, cycle, { storage, deviceId: "DEV-POS" });
  assert.equal(saved.ok, true);
  const reloaded = loadRetailCycleStateSafe(scope, storage);
  assert.equal(reloaded.status, "ok");
  assert.equal(reloaded.state.promos.length, 1);
  assert.equal(reloaded.state.loyaltyAccounts[customer.id].pointsBalance, 16);

  // 7. Reconcile GL, profitability, movement ledger, supplier AP (2101), customer AR (1121), warehouse balance!
  assertTrialBalanceZero(entries);

  const profitRep = buildItemProfitabilityReport(entries, testItems);
  const glNetSales = round2(-glBalance(entries, "4101") - glBalance(entries, "4102"));
  const glCogs = glBalance(entries, "5101");
  assert.equal(profitRep.totalNetRevenue, glNetSales, "Item profitability revenue must equal GL 4101 - 4102");
  assert.equal(profitRep.totalCogs, glCogs, "Item profitability COGS must equal GL 5101");

  const supRep = buildSupplierSummaryReport(entries, PARTIES);
  const glAp = round2(-glBalance(entries, "2101"));
  assert.equal(supRep.totalPayable, glAp, "Supplier report AP must equal GL 2101");

  const custRep = buildCustomerSummaryReport(entries, PARTIES, reloaded.state.loyaltyAccounts);
  const glAr = glBalance(entries, "1121");
  assert.equal(custRep.totalReceivable, glAr, "Customer report AR must equal GL 1121");
  assert.equal(custRep.totalLoyaltyBalance, 16);

  const movRows = buildItemMovementReport(entries, testItems, DEFAULT_WAREHOUSES, item.code, wh.id);
  const whBalMap = buildWarehouseBalanceMap(entries, testItems, DEFAULT_WAREHOUSES, wh.id);
  assert.equal(movRows.at(-1)?.runningBalance, whBalMap.get(item.code) ?? 0);

  // 8. Legacy pre-existing entry is completely untouched.
  assert.equal(JSON.stringify(entries[0]), legacySnapshotBefore);
});
