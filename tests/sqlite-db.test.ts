import test from "node:test";
import assert from "node:assert/strict";
import { ALL_BUSINESS_PROFILE_LIST, BUSINESS_SECTOR_LIST } from "../src/lib/business-profiles";
import { ALL_ITEMS } from "../src/lib/nav";
import { SQLITE_TABLES_META } from "../src/lib/sqlite-schema";
import {
  READY_SQL_QUERIES,
  createEmptySqliteDb,
  getDbStatus,
  populateSqliteDatabase,
  queryResultToCsv,
  runReadOnlyQuery,
} from "../src/lib/sqlite-db";
import { ACCOUNTS, ITEMS, PARTIES } from "../src/lib/demo-data";
import { DEFAULT_HEALTH_STATE, saveHealthState } from "../src/lib/healthcare-ops";
import { DEFAULT_HOSPITALITY_STATE, saveHospitalityState } from "../src/lib/hospitality-ops";
import { DEFAULT_CLINIC_EMR_STATE, saveClinicEmrState } from "../src/lib/clinic-emr";
import { DEFAULT_MEDICAL_PRO_STATE, saveMedicalProState } from "../src/lib/medical-pro-suite";
import { DEFAULT_STATIONS_PRO_STATE, saveStationsProState } from "../src/lib/stations-pro-suite";
import { DEFAULT_CONSTRUCTION_PRO_STATE, saveConstructionProState } from "../src/lib/construction-pro-suite";

test("SQLite schema creates exact 48 normalized tables with integrity ok and 3 views", async () => {
  const db = await createEmptySqliteDb();
  try {
    assert.equal(SQLITE_TABLES_META.length, 48);
    const status = getDbStatus(db);
    assert.equal(status.tableCount, 48);
    assert.equal(status.integrity, "ok");

    const views = runReadOnlyQuery(db, "SELECT name FROM sqlite_master WHERE type='view' ORDER BY name");
    assert.deepEqual(
      views.rows.map((r) => String(r[0])),
      ["v_activity_coverage", "v_ops_summary", "v_trial_balance"],
    );
  } finally {
    db.close();
  }
});

test("SQLite hydration covers all 11 sectors, all 52 activities, all ERP modules, and flattened sector ops records", async () => {
  const db = await createEmptySqliteDb();
  try {
    const mockStorageData: Record<string, string> = {
      "mizan-business-profile:primary": JSON.stringify({ profileId: "general_trade", configured: true }),
      "mizan-services-ops:primary": JSON.stringify({
        vanSheets: [{ id: "VS1", sheetNo: "VAN-01", repName: "ماجد", status: "open", currency: "YER", loadDate: "2026-12-26" }],
        leases: [{ id: "RE1", unitName: "شقة 4", status: "overdue", rentAmount: 1200, currency: "SAR", dueDate: "2026-12-01" }],
      }),
      "mizan-agri-ops:primary": JSON.stringify({
        flocks: [{ id: "FL1", cycleName: "دورة 1", status: "active" }],
      }),
      "mizan-quick-actions-9": JSON.stringify(["sale-modal"]),
    };
    const storage = { getItem: (k: string) => mockStorageData[k] ?? null };

    const status = populateSqliteDatabase(db, {
      companies: [
        {
          id: "primary",
          name: "شركة الأمل للتجارة",
          baseCurrency: "YER",
          createdAt: "2026-12-26T00:00:00Z",
          snapshot: {
            schemaVersion: 9,
            accounts: ACCOUNTS,
            parties: PARTIES,
            items: ITEMS,
            entries: [
              {
                id: "E1",
                no: "JV-1",
                date: "2026-12-26",
                desc: "قيد مبيعات نقدية",
                type: "manual",
                cur: "YER",
                rate: 1,
                status: "posted",
                auto: false,
                user: "admin",
                lines: [
                  { acc: "1101", dr: 50000, cr: 0 },
                  { acc: "4101", dr: 0, cr: 50000 },
                ],
              },
            ],
            rates: { YER: 1, SAR: 530, USD: 2000 },
            displayCur: "YER",
            updatedAt: "2026-12-26T00:00:00Z",
          },
        },
      ],
      storage,
      now: "2026-12-26T00:00:00Z",
    });

    assert.equal(status.sectorCount, BUSINESS_SECTOR_LIST.length);
    assert.equal(status.sectorCount, 11);
    assert.equal(status.activityCount, ALL_BUSINESS_PROFILE_LIST.length);
    assert.equal(status.activityCount, 52);
    assert.equal(status.moduleCount, ALL_ITEMS.length);
    assert.equal(status.integrity, "ok");

    const opsCount = runReadOnlyQuery(db, "SELECT COUNT(*) AS c FROM ops_records");
    assert.equal(opsCount.rows[0][0], 3); // VS1, RE1, FL1

    const tb = runReadOnlyQuery(db, "SELECT code, total_dr, total_cr FROM v_trial_balance WHERE code IN ('1101','4101') ORDER BY code");
    assert.equal(tb.rows.length, 2);
    assert.equal(tb.rows[0][1], 50000);
    assert.equal(tb.rows[1][2], 50000);

    const cov = runReadOnlyQuery(db, "SELECT COUNT(*) FROM v_activity_coverage");
    assert.equal(cov.rows[0][0], 52);

    const itemCols = runReadOnlyQuery(db, "PRAGMA table_info(items)");
    assert.ok(itemCols.rows.some((r) => String(r[1]) === "activity_id"));

    const itemIndexes = runReadOnlyQuery(db, "SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='items'");
    assert.ok(itemIndexes.rows.some((r) => String(r[0]) === "idx_items_activity"));

    const csv = queryResultToCsv(tb);
    assert.match(csv, /code,total_dr,total_cr/);
    assert.match(csv, /1101,50000,0/);

    // Verify read-only guard rejects mutating queries
    assert.throws(() => runReadOnlyQuery(db, "DELETE FROM companies"));
    assert.throws(() => runReadOnlyQuery(db, "SELECT 1; DROP TABLE companies"));
  } finally {
    db.close();
  }
});

test("SQLite items hydration records resolved activity_id for explicit, meta-tagged, and legacy items", async () => {
  const db = await createEmptySqliteDb();
  try {
    const storageData: Record<string, string> = {
      "mizan-item-meta:primary": JSON.stringify({
        "AUTO-1": { activityId: "auto_parts", category: "فلاتر" },
      }),
    };
    populateSqliteDatabase(db, {
      companies: [
        {
          id: "primary",
          name: "شركة متعددة الأنشطة",
          baseCurrency: "YER",
          createdAt: "2026-12-26T00:00:00Z",
          snapshot: {
            schemaVersion: 9,
            accounts: ACCOUNTS,
            parties: PARTIES,
            items: [
              { code: "LEG-1", barcode: "1", name: "قديم", unit: "قطعة", cost: 1, price: 2, stock: 3, reorder: 0, sold: 0, prevSold: 0, active: true },
              { code: "PH-1", barcode: "2", name: "دواء", unit: "علبة", cost: 5, price: 8, stock: 10, reorder: 1, sold: 0, prevSold: 0, active: true, activityId: "pharmacy" },
              { code: "AUTO-1", barcode: "3", name: "فلتر", unit: "قطعة", cost: 4, price: 7, stock: 6, reorder: 1, sold: 0, prevSold: 0, active: true },
            ],
            entries: [],
            rates: { YER: 1, SAR: 530, USD: 2000 },
            displayCur: "YER",
            updatedAt: "2026-12-26T00:00:00Z",
          },
        },
      ],
      storage: { getItem: (k: string) => storageData[k] ?? null },
      now: "2026-12-26T00:00:00Z",
    });

    const rows = runReadOnlyQuery(db, "SELECT code, activity_id FROM items ORDER BY code");
    assert.deepEqual(rows.rows, [
      ["AUTO-1", "auto_parts"],
      ["LEG-1", "general_trade"],
      ["PH-1", "pharmacy"],
    ]);
  } finally {
    db.close();
  }
});

test("SQLite hydration includes medical, stations, and construction pro stores in ops_records and state_json.proSuite", async () => {
  const db = await createEmptySqliteDb();
  try {
    const storageData: Record<string, string> = {
      "mizan-health-ops:primary": JSON.stringify({ patients: [{ id: "PT-1", name: "علي", phone: "777000111" }] }),
      "mizan-medical-pro:primary": JSON.stringify({
        controlledDrugs: [{ id: "CD-1", drugName: "ترامادول", status: "dispensed" }],
      }),
      "mizan-stations-ops:primary": JSON.stringify({ stations: [] }),
      "mizan-stations-pro:primary": JSON.stringify({
        tankCalibrations: [{ id: "TC-1", label: "خزان 1", status: "active" }],
      }),
      "mizan-construction-ops:primary": JSON.stringify({ trips: [] }),
      "mizan-construction-pro:primary": JSON.stringify({
        crusherAccounts: [{ id: "CR-1", crusherName: "كسارة جبلية", status: "open" }],
      }),
    };

    populateSqliteDatabase(db, {
      companies: [
        {
          id: "primary",
          name: "شركة اختبار الملاحق",
          baseCurrency: "YER",
          createdAt: "2026-12-26T00:00:00Z",
          snapshot: {
            schemaVersion: 9,
            accounts: ACCOUNTS,
            parties: PARTIES,
            items: ITEMS,
            entries: [],
            rates: { YER: 1, SAR: 530, USD: 2000 },
            displayCur: "YER",
            updatedAt: "2026-12-26T00:00:00Z",
          },
        },
      ],
      storage: { getItem: (k: string) => storageData[k] ?? null },
      now: "2026-12-26T00:00:00Z",
    });

    const proRows = runReadOnlyQuery(
      db,
      "SELECT sector_id, collection_name, record_key FROM ops_records WHERE collection_name LIKE 'pro:%' ORDER BY sector_id, record_key",
    );
    assert.deepEqual(proRows.rows, [
      ["construction_workshops", "pro:crusherAccounts", "CR-1"],
      ["health_medical", "pro:controlledDrugs", "CD-1"],
      ["stations_energy_water", "pro:tankCalibrations", "TC-1"],
    ]);

    for (const [table, proKey] of [
      ["ops_health_medical", "controlledDrugs"],
      ["ops_stations_energy", "tankCalibrations"],
      ["ops_construction", "crusherAccounts"],
    ] as const) {
      const res = runReadOnlyQuery(db, `SELECT state_json FROM ${table} LIMIT 1`);
      assert.equal(res.rows.length, 1);
      const parsed = JSON.parse(String(res.rows[0][0]));
      assert.ok(Array.isArray(parsed.proSuite?.[proKey]), `${table} should contain state_json.proSuite.${proKey}`);
    }
  } finally {
    db.close();
  }
});

test("save*State functions return false on storage quota errors and true on success", () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  const originalWarn = console.warn;
  const store = new Map<string, string>();
  let shouldThrow = false;

  console.warn = () => {};
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (shouldThrow) throw new Error("QuotaExceededError");
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  };

  try {
    assert.equal(saveHealthState("primary", DEFAULT_HEALTH_STATE), true);
    assert.equal(saveHospitalityState("primary", DEFAULT_HOSPITALITY_STATE), true);
    assert.equal(saveClinicEmrState("primary", DEFAULT_CLINIC_EMR_STATE), true);
    assert.equal(saveMedicalProState("primary", DEFAULT_MEDICAL_PRO_STATE), true);
    assert.equal(saveStationsProState("primary", DEFAULT_STATIONS_PRO_STATE), true);
    assert.equal(saveConstructionProState("primary", DEFAULT_CONSTRUCTION_PRO_STATE), true);

    shouldThrow = true;
    assert.equal(saveHealthState("primary", DEFAULT_HEALTH_STATE), false);
    assert.equal(saveHospitalityState("primary", DEFAULT_HOSPITALITY_STATE), false);
    assert.equal(saveClinicEmrState("primary", DEFAULT_CLINIC_EMR_STATE), false);
    assert.equal(saveMedicalProState("primary", DEFAULT_MEDICAL_PRO_STATE), false);
    assert.equal(saveStationsProState("primary", DEFAULT_STATIONS_PRO_STATE), false);
    assert.equal(saveConstructionProState("primary", DEFAULT_CONSTRUCTION_PRO_STATE), false);
  } finally {
    console.warn = originalWarn;
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  }
});

test("SQLite query presets and database nav description consistently report 48 tables", () => {
  const inventory = READY_SQL_QUERIES.find((q) => q.label.includes("جدول"));
  assert.ok(inventory);
  assert.match(inventory.label, /48/);
  assert.doesNotMatch(inventory.label, /46/);

  const dbNav = ALL_ITEMS.find((item) => item.slug === "database");
  assert.ok(dbNav);
  assert.match(dbNav.desc ?? "", /48/);
  assert.doesNotMatch(dbNav.desc ?? "", /46/);
});

